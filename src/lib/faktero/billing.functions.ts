import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { getCompanyPlan } from "@/lib/faktero/plan-enforcement";

const CompanyInput = z.object({ companyId: z.string().uuid() });
const CheckoutInput = z.object({
  companyId: z.string().uuid(),
  planSlug: z.enum(["starter", "premium", "enterprise"]),
});

async function assertCompanyAdmin(supabase: any, companyId: string, userId: string) {
  const { data } = await supabase
    .from("company_users")
    .select("role")
    .eq("company_id", companyId)
    .eq("user_id", userId)
    .maybeSingle();
  if (!data || !["owner", "admin", "accountant"].includes(data.role)) {
    throw new Error("Forbidden");
  }
}

function publicBaseUrl(): string {
  const env = process.env.APP_PUBLIC_URL?.replace(/\/$/, "");
  if (env) return env;
  return "https://faktero.sk";
}

/**
 * Adresa, na ktorú GoPay hlási zmenu stavu platby.
 *
 * Tajomstvo sa berie z nastavenia brány, nie z premennej prostredia — odkedy
 * sa údaje brány zadávajú v admine, býva v prostredí prázdne a notifikácie by
 * chodili bez overenia.
 */
async function gopayNotifyUrl(): Promise<string> {
  const base = publicBaseUrl();
  let secret = process.env.GOPAY_WEBHOOK_SECRET ?? "";
  try {
    const { loadPlatformGopayConfig } = await import("@/lib/faktero/gopay.server");
    secret = (await loadPlatformGopayConfig()).webhookSecret ?? secret;
  } catch {
    // Bez nastavenia brány sa aj tak nedá platiť; adresa ostane bez tajomstva.
  }
  return secret
    ? `${base}/api/webhooks/gopay?secret=${encodeURIComponent(secret)}`
    : `${base}/api/webhooks/gopay`;
}

function monthStartIso(): string {
  const d = new Date();
  d.setUTCDate(1);
  d.setUTCHours(0, 0, 0, 0);
  return d.toISOString();
}

// ── List plans (public) ─────────────────────────────────────────────────
export const listPlans = createServerFn({ method: "GET" }).handler(async () => {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin
    .from("subscription_plans")
    .select("*")
    .eq("active", true)
    .order("sort_order", { ascending: true });
  if (error) throw error;
  return data ?? [];
});

// ── Current billing snapshot ────────────────────────────────────────────
export const getMyBilling = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input) => CompanyInput.parse(input))
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    // Membership check via RLS happens automatically; explicit guard for clarity.
    const { data: member } = await supabase
      .from("company_users")
      .select("role")
      .eq("company_id", data.companyId)
      .eq("user_id", context.userId)
      .maybeSingle();
    if (!member) throw new Error("Not a member of this company");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const plan = await getCompanyPlan(supabaseAdmin, data.companyId);

    const [invoicesMonth, usersCount] = await Promise.all([
      supabaseAdmin
        .from("invoices")
        .select("id", { count: "exact", head: true })
        .eq("company_id", data.companyId)
        .gte("created_at", monthStartIso())
        .is("deleted_at", null),
      supabaseAdmin
        .from("company_users")
        .select("user_id", { count: "exact", head: true })
        .eq("company_id", data.companyId)
        // Účtovník sa do limitu používateľov nepočíta (Patrik 16. 12. 2026).
        .neq("role", "accountant"),
    ]);

    return {
      plan,
      usage: {
        invoices_this_month: invoicesMonth.count ?? 0,
        users_count: usersCount.count ?? 0,
      },
      role: member.role as string,
    };
  });

// ── Payment history ─────────────────────────────────────────────────────
export const getPaymentHistory = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input) => CompanyInput.parse(input))
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    const { data: rows, error } = await supabase
      .from("billing_payments")
      .select(
        "id, amount_cents, currency, status, provider, provider_payment_id, paid_at, created_at, plan_slug",
      )
      .eq("company_id", data.companyId)
      .order("created_at", { ascending: false })
      .limit(50);
    if (error) throw error;
    return rows ?? [];
  });

// ── Create GoPay checkout ───────────────────────────────────────────────
export const createCheckout = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input) => CheckoutInput.parse(input))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await assertCompanyAdmin(supabaseAdmin, data.companyId, context.userId);
    // Testovacia firma má predplatné zadarmo navždy — GoPay sa pre ňu nikdy nevolá.
    const { zastavAkTestovacia } = await import("./testovacia-firma.server");
    await zastavAkTestovacia(
      data.companyId,
      "Testovacia firma má predplatné zadarmo — platí sa len za skutočnú firmu.",
      supabaseAdmin,
    );

    const { data: plan, error: planErr } = await supabaseAdmin
      .from("subscription_plans")
      .select("id, slug, name, price_monthly_cents, active")
      .eq("slug", data.planSlug)
      .single();
    if (planErr || !plan || !plan.active || plan.price_monthly_cents == null) {
      throw new Error("Plán nie je dostupný");
    }

    const { data: company } = await supabaseAdmin
      .from("companies")
      .select("id, name, email")
      .eq("id", data.companyId)
      .single();
    const { data: profile } = await supabaseAdmin
      .from("profiles")
      .select("email, full_name")
      .eq("id", context.userId)
      .maybeSingle();
    const payerEmail = company?.email ?? profile?.email;
    if (!payerEmail) throw new Error("Chýba email pre platbu");

    const orderNumber = `FK-${data.companyId.slice(0, 8)}-${Date.now()}`;
    const base = publicBaseUrl();
    /*
      Ceny v pláne sú bez DPH, tak ako ich uvádza cenník. Z karty musí odísť
      suma s daňou, inak zákazník zaplatí menej, než čo mu web sľúbil, a doklad
      by na tú istú sumu vykázal nižší základ.
    */
    // Platiteľ DPH z iného štátu EÚ (overený vo VIES) platí bez DPH — prenesenie.
    const { sumaNaUhradu } = await import("@/lib/faktero/predplatne-cena");
    const { prenesenieDphPredplatneho } = await import("@/lib/faktero/predplatne-dph.server");
    const prenesenieDph = await prenesenieDphPredplatneho(data.companyId);
    const naUhradu = sumaNaUhradu(plan.price_monthly_cents, prenesenieDph);
    const { gopayCreatePayment, OPAKOVANIE_NEPOVOLENE } =
      await import("@/lib/faktero/gopay.server");
    const poziadavka = {
      amountCents: naUhradu,
      currency: "EUR",
      orderNumber,
      orderDescription: `Faktero ${plan.name} — mesačné predplatné`,
      returnUrl: `${base}/predplatne?payment=return`,
      notifyUrl: await gopayNotifyUrl(),
      payerEmail,
      payerFullName: profile?.full_name ?? undefined,
      lang: "SK" as const,
    };

    /*
      Keď GoPay na účte nemá zapnutú službu opakovaných platieb, odmietne celú
      platbu — nie len súhlas. Zákazník by potom nezaplatil ani prvý mesiac,
      hoci s bránou je inak všetko v poriadku. Vtedy sa platba pošle znovu ako
      jednorazová a do udalostí sa zapíše, že sa tá služba má u GoPay vyžiadať.
    */
    let payment;
    let jednorazova = false;
    try {
      payment = await gopayCreatePayment({ ...poziadavka, opakovane: true });
    } catch (e: any) {
      if (e?.code !== OPAKOVANIE_NEPOVOLENE) throw e;
      jednorazova = true;
      await supabaseAdmin.from("billing_events").insert({
        company_id: data.companyId,
        event_type: "gopay_recurrence_not_enabled",
        payload: { error: String(e?.message ?? e).slice(0, 300) },
      });
      payment = await gopayCreatePayment({ ...poziadavka, opakovane: false });
    }

    // Pre-create pending billing_payments row
    await supabaseAdmin.from("billing_payments").upsert(
      {
        company_id: data.companyId,
        plan_slug: plan.slug,
        amount_cents: naUhradu,
        currency: "EUR",
        prenesenie_dph: prenesenieDph,
        status: String(payment.state ?? "CREATED"),
        provider: "gopay",
        provider_payment_id: String(payment.id),
      },
      { onConflict: "provider,provider_payment_id" },
    );

    await supabaseAdmin.from("billing_events").insert({
      company_id: data.companyId,
      event_type: "checkout_created",
      payload: {
        payment_id: String(payment.id),
        plan: plan.slug,
        order_number: orderNumber,
        amount_cents: naUhradu,
        /*
          Či brána prijala súhlas s mesačným opakovaním. Keď tu bude `false`,
          ďalšie mesiace sa nemajú z čoho strhnúť — a bez záznamu by sa na to
          prišlo až o mesiac, keď platba nepríde.
        */
        recurrence: Boolean((payment as any)?.recurrence),
        jednorazova,
      },
    });

    if (!payment.gw_url) throw new Error("GoPay nevrátil URL platobnej brány");
    return { gw_url: payment.gw_url, payment_id: String(payment.id) };
  });

// ── Cancel / reactivate (period-end) ────────────────────────────────────
export const cancelSubscription = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input) => CompanyInput.parse(input))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await assertCompanyAdmin(supabaseAdmin, data.companyId, context.userId);
    const { data: sub } = await supabaseAdmin
      .from("subscriptions")
      .select("gopay_subscription_id")
      .eq("company_id", data.companyId)
      .maybeSingle();

    const { error } = await supabaseAdmin
      .from("subscriptions")
      .update({ cancel_at_period_end: true })
      .eq("company_id", data.companyId);
    if (error) throw error;

    /*
      Súhlas s opakovanou platbou treba odvolať aj v bráne. Keby ostal visieť,
      zákazník má u seba v prehľade platieb aktívne povolenie na strhávanie,
      hoci sme predplatné zrušili — a to je presne to, čo ľudí na opakovaných
      platbách desí. Zlyhanie u brány nesmie zhodiť zrušenie u nás.
    */
    if (sub?.gopay_subscription_id) {
      try {
        const { gopayVoidRecurrence } = await import("@/lib/faktero/gopay.server");
        await gopayVoidRecurrence(sub.gopay_subscription_id);
      } catch (e: any) {
        await supabaseAdmin.from("billing_events").insert({
          company_id: data.companyId,
          event_type: "gopay_void_recurrence_failed",
          payload: { error: String(e?.message ?? e) },
        });
      }
    }

    await supabaseAdmin.from("billing_events").insert({
      company_id: data.companyId,
      event_type: "subscription_cancel_scheduled",
      payload: { recurrence_voided: Boolean(sub?.gopay_subscription_id) },
    });
    return { ok: true };
  });

export const reactivateSubscription = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input) => CompanyInput.parse(input))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await assertCompanyAdmin(supabaseAdmin, data.companyId, context.userId);
    const { error } = await supabaseAdmin
      .from("subscriptions")
      .update({ cancel_at_period_end: false })
      .eq("company_id", data.companyId);
    if (error) throw error;
    await supabaseAdmin.from("billing_events").insert({
      company_id: data.companyId,
      event_type: "subscription_reactivated",
      payload: {},
    });
    return { ok: true };
  });

// ── Sync latest GoPay payment status ────────────────────────────────────
export const syncMyLatestPayment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input) => CompanyInput.parse(input))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await assertCompanyAdmin(supabaseAdmin, data.companyId, context.userId);
    const { data: latest } = await supabaseAdmin
      .from("billing_payments")
      .select("id, provider_payment_id, plan_slug, company_id, status")
      .eq("company_id", data.companyId)
      .eq("provider", "gopay")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (!latest) return { ok: false, reason: "no_payment" };
    if (!latest.provider_payment_id) {
      return {
        ok: false,
        reason: "missing_payment_id",
        error: "Posledná platba nemá GoPay ID — skúste znova vytvoriť platbu.",
      };
    }
    const { syncGopayPaymentById } = await import("@/lib/faktero/billing-sync.server");
    const res = await syncGopayPaymentById(latest.provider_payment_id);
    return { ok: true, state: res.state };
  });
