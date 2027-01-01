import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/**
 * Server-side admin functions. Every handler authorizes via
 * is_platform_admin(auth.uid()); non-admins receive 403.
 * Reads use supabaseAdmin (loaded inside the handler) so admins can
 * aggregate across all companies regardless of RLS.
 * Sensitive fields are masked or omitted before returning to the client.
 */

async function getAdmin(context: { userId: string }) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin
    .from("platform_admins")
    .select("role")
    .eq("user_id", context.userId)
    .maybeSingle();
  if (error) throw new Error("Admin check failed");
  if (!data) throw new Error("Forbidden: not a platform admin");
  // Od ADMIN_2FA_POVINNE_OD len s reláciou aal2 (admin-dvojfaktor.ts).
  (await import("@/lib/faktero/admin-dvojfaktor.server")).vyzadujAal2Admina();
  return { supabaseAdmin, role: data.role as "admin" | "superadmin" };
}

/**
 * Zásahy do predplatného a pozastavenie firmy menia peniaze a prístup
 * zákazníkov — smie ich len superadmin. Bežný admin platformy vidí prehľady.
 */
async function getSuperadmin(context: { userId: string }) {
  const a = await getAdmin(context);
  if (a.role !== "superadmin") throw new Error("Túto akciu smie urobiť len superadmin.");
  return a;
}

function mask(value: string | null | undefined, keep = 4): string | null {
  if (!value) return null;
  if (value.length <= keep) return "•".repeat(value.length);
  return "•".repeat(Math.max(4, value.length - keep)) + value.slice(-keep);
}

async function logAudit(
  supabaseAdmin: any,
  adminUserId: string,
  action: string,
  entityType: string | null,
  entityId: string | null,
  metadata: Record<string, any> = {},
) {
  await supabaseAdmin.from("platform_audit_logs").insert({
    admin_user_id: adminUserId,
    action,
    entity_type: entityType,
    entity_id: entityId,
    metadata,
  });
}

// ── Identity ────────────────────────────────────────────────────────────
export const getMyAdminRole = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data } = await context.supabase
      .from("platform_admins")
      .select("role")
      .eq("user_id", context.userId)
      .maybeSingle();
    return { role: (data?.role as string | undefined) ?? null };
  });

// ── Overview ────────────────────────────────────────────────────────────
export const getAdminOverview = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await getAdmin(context);
    const since = new Date();
    since.setUTCDate(1);
    since.setUTCHours(0, 0, 0, 0);
    const monthStart = since.toISOString();

    const [
      companies,
      users,
      activeCompanies,
      invoicesMonth,
      apiMonth,
      emailsMonth,
      failedWebhooks,
    ] = await Promise.all([
      // Testovacie firmy (náhľad) sa do štatistík nerátajú — ani ich doklady.
      supabaseAdmin
        .from("companies")
        .select("id", { count: "exact", head: true })
        .is("testovacia_pre", null),
      supabaseAdmin.from("profiles").select("id", { count: "exact", head: true }),
      supabaseAdmin
        .from("companies")
        .select("id", { count: "exact", head: true })
        .is("suspended_at", null)
        .is("testovacia_pre", null),
      supabaseAdmin
        .from("invoices")
        .select("id, companies!inner(testovacia_pre)", { count: "exact", head: true })
        .gte("created_at", monthStart)
        .is("deleted_at", null)
        .is("companies.testovacia_pre", null),
      supabaseAdmin
        .from("api_logs")
        .select("id", { count: "exact", head: true })
        .gte("created_at", monthStart),
      supabaseAdmin
        .from("invoice_email_logs")
        .select("id", { count: "exact", head: true })
        .gte("created_at", monthStart),
      supabaseAdmin
        .from("webhook_delivery_logs")
        .select("id", { count: "exact", head: true })
        .eq("status", "failed"),
    ]);

    return {
      totalCompanies: companies.count ?? 0,
      totalUsers: users.count ?? 0,
      activeCompanies: activeCompanies.count ?? 0,
      invoicesMonth: invoicesMonth.count ?? 0,
      apiMonth: apiMonth.count ?? 0,
      emailsMonth: emailsMonth.count ?? 0,
      failedWebhooks: failedWebhooks.count ?? 0,
      // Placeholders — GoPay not yet wired
      revenueCents: null as number | null,
      trialAccounts: null as number | null,
    };
  });

// ── Companies ───────────────────────────────────────────────────────────
const ListInput = z.object({
  q: z.string().max(120).optional().default(""),
  page: z.number().int().min(1).max(1000).default(1),
  pageSize: z.number().int().min(10).max(200).default(15),
  suspended: z.enum(["all", "active", "suspended"]).default("all"),
});

type FirmaNaHladanieAdmin = {
  id: string;
  name: string;
  ico: string | null;
  dic: string | null;
  suspended_at: string | null;
};
type FiltrPozastavenia = "all" | "active" | "suspended";

/** Zoznam firiem na hľadanie s preklepom — krátko v pamäti, nech ho nečíta každá klávesa. */
let firmyNaHladanie: { at: number; rows: FirmaNaHladanieAdmin[] } | null = null;
const FIRMY_NA_HLADANIE_MS = 60_000;

async function nacitajFirmyNaHladanie(supabaseAdmin: any): Promise<FirmaNaHladanieAdmin[]> {
  if (firmyNaHladanie && Date.now() - firmyNaHladanie.at < FIRMY_NA_HLADANIE_MS) return firmyNaHladanie.rows;
  const { vsetkyRiadky } = await import("./strankovanie");
  const rows = await vsetkyRiadky<FirmaNaHladanieAdmin>((od, po) =>
    supabaseAdmin
      .from("companies")
      .select("id, name, ico, dic, suspended_at")
      .is("testovacia_pre", null)
      .order("id", { ascending: true })
      .range(od, po),
  );
  firmyNaHladanie = { at: Date.now(), rows };
  return rows;
}

/**
 * Podmienka `or` pre hľadanie firiem v admine: `ilike` nad názvom, IČO a DIČ
 * ako doteraz, plus `id.in.(…)` firiem, ktoré nájde až hľadanie bez
 * diakritiky (vždy) alebo s preklepom (`hladanie-tolerantne.ts`, „paler“ →
 * PALIERA) — preklep len keď `ilike` s rovnakým filtrom pozastavenia nenašiel
 * nič. Kandidáti majú ten istý filter. Keď sa niečo nepodarí, ostane `ilike`.
 */
async function hladanieFiriemAdmin(
  supabaseAdmin: any,
  dotaz: string,
  pozastavene: FiltrPozastavenia,
): Promise<string> {
  const term = dotaz.trim().replace(/[%_,]/g, "");
  const ilike = `name.ilike.%${term}%,ico.ilike.%${term}%,dic.ilike.%${term}%`;
  try {
    const { idNavyseKIlike } = await import("./hladanie-tolerantne");
    let pocet = supabaseAdmin
      .from("companies")
      .select("id", { count: "exact", head: true })
      .is("testovacia_pre", null)
      .or(ilike);
    if (pozastavene === "active") pocet = pocet.is("suspended_at", null);
    if (pozastavene === "suspended") pocet = pocet.not("suspended_at", "is", null);
    const [{ count, error }, vsetky] = await Promise.all([pocet, nacitajFirmyNaHladanie(supabaseAdmin)]);
    if (error) throw error;
    const firmy = vsetky.filter((f) =>
      pozastavene === "active" ? !f.suspended_at : pozastavene === "suspended" ? !!f.suspended_at : true,
    );
    const ids = idNavyseKIlike(
      firmy,
      dotaz,
      (f) => ({ nazov: f.name, identifikatory: [f.ico, f.dic] }),
      (f) => [f.name, f.ico, f.dic],
      100,
      { ilikeNaslo: (count ?? 0) > 0 },
    );
    return ids.length ? `${ilike},id.in.(${ids.join(",")})` : ilike;
  } catch {
    return ilike;
  }
}

export const listAdminCompanies = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input) => ListInput.parse(input))
  .handler(async ({ context, data }) => {
    const { supabaseAdmin } = await getAdmin(context);
    const from = (data.page - 1) * data.pageSize;
    const to = from + data.pageSize - 1;
    let q = supabaseAdmin
      .from("companies")
      .select("id, name, ico, dic, country, created_at, suspended_at, created_by", {
        count: "exact",
      })
      // Testovacie firmy (náhľad) sa v zozname ani v počte neukazujú — sú to
      // kópie skutočných firiem, ktoré sa nerátajú nikam.
      .is("testovacia_pre", null)
      .order("created_at", { ascending: false })
      .range(from, to);
    if (data.q.trim()) q = q.or(await hladanieFiriemAdmin(supabaseAdmin, data.q, data.suspended));
    if (data.suspended === "active") q = q.is("suspended_at", null);
    if (data.suspended === "suspended") q = q.not("suspended_at", "is", null);
    const { data: rows, count, error } = await q;
    if (error) throw error;

    const ids = (rows ?? []).map((r) => r.id);
    const ownerIds = (rows ?? []).map((r) => r.created_by).filter(Boolean) as string[];

    const [profiles, userCounts, invoiceCounts, subs] = await Promise.all([
      ownerIds.length
        ? supabaseAdmin.from("profiles").select("id, email, full_name").in("id", ownerIds)
        : Promise.resolve({ data: [] as any[] }),
      ids.length
        ? supabaseAdmin
            .from("company_users")
            .select("company_id")
            .in("company_id", ids)
            .then(({ data }) => {
              const m = new Map<string, number>();
              (data ?? []).forEach((r: any) => m.set(r.company_id, (m.get(r.company_id) ?? 0) + 1));
              return m;
            })
        : Promise.resolve(new Map<string, number>()),
      ids.length
        ? supabaseAdmin
            .from("invoices")
            .select("company_id")
            .in("company_id", ids)
            .is("deleted_at", null)
            .then(({ data }) => {
              const m = new Map<string, number>();
              (data ?? []).forEach((r: any) => m.set(r.company_id, (m.get(r.company_id) ?? 0) + 1));
              return m;
            })
        : Promise.resolve(new Map<string, number>()),
      ids.length
        ? supabaseAdmin
            .from("subscriptions")
            .select("company_id, plan, status")
            .in("company_id", ids)
        : Promise.resolve({ data: [] as any[] }),
    ]);
    const profileMap = new Map<string, any>(
      ((profiles as any).data ?? []).map((p: any) => [p.id, p]),
    );
    const subMap = new Map<string, any>(
      ((subs as any).data ?? []).map((s: any) => [s.company_id, s]),
    );

    return {
      rows: (rows ?? []).map((r) => {
        const owner = r.created_by ? profileMap.get(r.created_by) : null;
        const sub = subMap.get(r.id);
        return {
          id: r.id,
          name: r.name,
          ico: r.ico,
          dic: r.dic,
          country: r.country,
          created_at: r.created_at,
          suspended_at: r.suspended_at,
          owner_email: owner?.email ?? null,
          owner_name: owner?.full_name ?? null,
          users_count: (userCounts as Map<string, number>).get(r.id) ?? 0,
          invoices_count: (invoiceCounts as Map<string, number>).get(r.id) ?? 0,
          plan: sub?.plan ?? "free",
          status: sub?.status ?? "trialing",
        };
      }),
      total: count ?? 0,
    };
  });

/**
 * Export zoznamu firiem (Admin → Firmy) do XML alebo PDF — ten istý výber
 * ako zoznam (hľadanie, filter), ale všetky strany naraz.
 */
export const exportAdminCompanies = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input) =>
    z
      .object({
        q: z.string().max(120).optional().default(""),
        suspended: z.enum(["all", "active", "suspended"]).default("all"),
        format: z.enum(["xml", "pdf"]),
        /** Označené firmy — keď sú, exportujú sa len ony (hľadanie a filter sa ignorujú). */
        ids: z.array(z.string().uuid()).max(5000).optional(),
      })
      .parse(input),
  )
  .handler(async ({ context, data }) => {
    const { supabaseAdmin } = await getAdmin(context);
    const { vsetkoAkoData } = await import("./strankovanie");
    let r: any;
    if (data.ids?.length) {
      const riadky: any[] = [];
      for (let i = 0; i < data.ids.length; i += 200) {
        const { data: d, error } = await supabaseAdmin
          .from("companies")
          .select("name, ico, dic, country")
          .in("id", data.ids.slice(i, i + 200));
        if (error) throw error;
        riadky.push(...(d ?? []));
      }
      r = { data: riadky, error: null };
    } else {
      // Označené firmy hľadanie ignorujú — podmienka sa skladá len tu.
      const hladanie = data.q.trim() ? await hladanieFiriemAdmin(supabaseAdmin, data.q, data.suspended) : null;
      r = await vsetkoAkoData((zac: number, kon: number) => {
        let q = supabaseAdmin
          .from("companies")
          .select("name, ico, dic, country")
          .is("testovacia_pre", null)
          .order("name", { ascending: true })
          .range(zac, kon);
        if (hladanie) q = q.or(hladanie);
        if (data.suspended === "active") q = q.is("suspended_at", null);
        if (data.suspended === "suspended") q = q.not("suspended_at", "is", null);
        return q;
      });
    }
    if ((r as any).error) throw (r as any).error;
    const firmy = (((r as any).data ?? []) as any[]).sort((a, b) =>
      String(a.name ?? "").localeCompare(String(b.name ?? ""), "sk"),
    );
    const { firmyDoXml, firmyDoPdf } = await import("./admin-export-firiem.server");
    const teraz = new Date();
    const vytvorene = teraz.toLocaleString("sk-SK", { timeZone: "Europe/Bratislava" });
    const den = teraz.toISOString().slice(0, 10);
    if (data.format === "xml") {
      return {
        nazov: `firmy-${den}.xml`,
        mime: "application/xml",
        base64: Buffer.from(firmyDoXml(firmy, vytvorene), "utf8").toString("base64"),
        pocet: firmy.length,
      };
    }
    const pdf = await firmyDoPdf(firmy, vytvorene);
    return {
      nazov: `firmy-${den}.pdf`,
      mime: "application/pdf",
      base64: Buffer.from(pdf).toString("base64"),
      pocet: firmy.length,
    };
  });

export const getAdminCompany = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: { id: string }) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }) => {
    const { supabaseAdmin } = await getAdmin(context);
    const { data: c, error } = await supabaseAdmin
      .from("companies")
      .select("*")
      .eq("id", data.id)
      .single();
    if (error || !c) throw new Error("Company not found");

    const [users, invoices, sub, lastInvoice, lastApi] = await Promise.all([
      supabaseAdmin
        .from("company_users")
        .select("user_id, role, created_at")
        .eq("company_id", data.id),
      supabaseAdmin
        .from("invoices")
        .select("id", { count: "exact", head: true })
        .eq("company_id", data.id)
        .is("deleted_at", null),
      supabaseAdmin.from("subscriptions").select("*").eq("company_id", data.id).maybeSingle(),
      supabaseAdmin
        // aj-zmazane: posledná aktivita firmy — vznik dokladu sa počíta, aj keď ho potom zmazali
        .from("invoices")
        .select("created_at")
        .eq("company_id", data.id)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabaseAdmin
        .from("api_logs")
        .select("created_at")
        .eq("company_id", data.id)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);

    const userIds = (users.data ?? []).map((u: any) => u.user_id);
    const { data: profs } = userIds.length
      ? await supabaseAdmin.from("profiles").select("id, email, full_name").in("id", userIds)
      : { data: [] as any[] };
    const profMap = new Map<string, any>(((profs as any) ?? []).map((p: any) => [p.id, p]));

    await logAudit(supabaseAdmin, context.userId, "view_company", "company", data.id, {
      name: c.name,
    });

    // Mask sensitive fields. Drop bank tokens/secrets entirely.
    return {
      company: {
        id: c.id,
        name: c.name,
        ico: c.ico,
        dic: c.dic,
        ic_dph: c.ic_dph,
        street: c.street,
        city: c.city,
        zip: c.zip,
        country: c.country,
        email: c.email,
        phone: c.phone,
        iban: mask(c.iban, 4),
        default_currency: c.default_currency,
        created_at: c.created_at,
        suspended_at: c.suspended_at,
        suspended_reason: c.suspended_reason,
        odosielanie_overene: !!c.odosielanie_overene,
        odosielanie_pozastavene: !!c.odosielanie_pozastavene,
        odosielanie_pozastavene_at: c.odosielanie_pozastavene_at ?? null,
        odosielanie_pozastavene_dovod: c.odosielanie_pozastavene_dovod ?? null,
      },
      subscription: sub.data
        ? {
            plan: sub.data.plan,
            status: sub.data.status,
            trial_ends_at: sub.data.trial_ends_at,
            current_period_end: sub.data.current_period_end,
            next_billing_at: sub.data.next_billing_at,
            monthly_price_cents: sub.data.monthly_price_cents,
            payment_provider: sub.data.payment_provider,
            external_subscription_id: mask(sub.data.external_subscription_id, 4),
          }
        : null,
      users: (users.data ?? []).map((u: any) => ({
        user_id: u.user_id,
        role: u.role,
        created_at: u.created_at,
        email: profMap.get(u.user_id)?.email ?? null,
        full_name: profMap.get(u.user_id)?.full_name ?? null,
      })),
      invoicesCount: invoices.count ?? 0,
      lastInvoiceAt: (lastInvoice.data as any)?.created_at ?? null,
      lastApiAt: (lastApi.data as any)?.created_at ?? null,
    };
  });

export const suspendCompany = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: { id: string; reason: string }) =>
    z.object({ id: z.string().uuid(), reason: z.string().min(1).max(500) }).parse(input),
  )
  .handler(async ({ context, data }) => {
    const { supabaseAdmin } = await getSuperadmin(context);
    const { error } = await supabaseAdmin
      .from("companies")
      .update({ suspended_at: new Date().toISOString(), suspended_reason: data.reason })
      .eq("id", data.id);
    if (error) throw error;
    await logAudit(supabaseAdmin, context.userId, "suspend_company", "company", data.id, {
      reason: data.reason,
    });
    return { ok: true };
  });

export const reactivateCompany = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: { id: string }) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }) => {
    const { supabaseAdmin } = await getSuperadmin(context);
    const { error } = await supabaseAdmin
      .from("companies")
      .update({ suspended_at: null, suspended_reason: null })
      .eq("id", data.id);
    if (error) throw error;
    await logAudit(supabaseAdmin, context.userId, "reactivate_company", "company", data.id, {});
    return { ok: true };
  });

// ── Odosielanie e-mailov (strážca) ──────────────────────────────────────
/**
 * Pozastavené firmy, zastavené pokusy a výstrahy strážcu odosielania
 * (ochrana-odosielania.server.ts). Vidí každý admin platformy.
 */
export const listOdosielanieAdmin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: { lenVystrahy?: boolean } | undefined) =>
    z.object({ lenVystrahy: z.boolean().optional() }).parse(input ?? {}),
  )
  .handler(async ({ context, data }) => {
    const { supabaseAdmin, role } = await getAdmin(context);
    const [pozastavene, overene, pokusy] = await Promise.all([
      supabaseAdmin
        .from("companies")
        .select(
          "id, name, ico, created_at, odosielanie_pozastavene_at, odosielanie_pozastavene_dovod",
        )
        .eq("odosielanie_pozastavene", true)
        .order("odosielanie_pozastavene_at", { ascending: false })
        .limit(200),
      supabaseAdmin
        .from("companies")
        .select("id, name, ico")
        .eq("odosielanie_overene", true)
        .order("name")
        .limit(500),
      supabaseAdmin
        .from("odosielanie_zablokovane")
        .select(
          "id, company_id, user_id, druh, dovod, detail, predmet, adresati_pocet, ukazka, len_vystraha, created_at",
        )
        .eq("len_vystraha", !!data.lenVystrahy)
        .order("created_at", { ascending: false })
        .limit(300),
    ]);
    if (pozastavene.error) throw new Error(pozastavene.error.message);
    if (pokusy.error) throw new Error(pokusy.error.message);
    const idFiriem = [...new Set((pokusy.data ?? []).map((p: any) => p.company_id))];
    const { data: mena } = idFiriem.length
      ? await supabaseAdmin.from("companies").select("id, name, ico").in("id", idFiriem)
      : { data: [] as any[] };
    const menoFirmy = new Map<string, any>(((mena as any) ?? []).map((c: any) => [c.id, c]));
    return {
      smieMenit: role === "superadmin",
      pozastavene: pozastavene.data ?? [],
      overene: overene.data ?? [],
      pokusy: (pokusy.data ?? []).map((p: any) => ({
        ...p,
        firma: menoFirmy.get(p.company_id)?.name ?? null,
        ico: menoFirmy.get(p.company_id)?.ico ?? null,
      })),
    };
  });

/** Overenie / pozastavenie odosielania firmy — len superadmin, zapisuje sa do auditu. */
export const adminNastavOdosielanie = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: { id: string; akcia: string; dovod?: string }) =>
    z
      .object({
        id: z.string().uuid(),
        akcia: z.enum(["overit", "zrusit_overenie", "pozastavit", "obnovit"]),
        dovod: z.string().max(500).optional(),
      })
      .parse(input),
  )
  .handler(async ({ context, data }) => {
    const { supabaseAdmin } = await getSuperadmin(context);
    const teraz = new Date().toISOString();
    const zmena =
      data.akcia === "overit"
        ? { odosielanie_overene: true }
        : data.akcia === "zrusit_overenie"
          ? { odosielanie_overene: false }
          : data.akcia === "pozastavit"
            ? {
                odosielanie_pozastavene: true,
                odosielanie_pozastavene_at: teraz,
                odosielanie_pozastavene_dovod: `Admin: ${data.dovod?.trim() || "—"}`,
              }
            : {
                odosielanie_pozastavene: false,
                odosielanie_pozastavene_at: null,
                odosielanie_pozastavene_dovod: null,
              };
    const { error } = await supabaseAdmin.from("companies").update(zmena).eq("id", data.id);
    if (error) throw new Error(error.message);
    await logAudit(supabaseAdmin, context.userId, `odosielanie_${data.akcia}`, "company", data.id, {
      dovod: data.dovod ?? null,
    });
    return { ok: true };
  });

// ── Users ───────────────────────────────────────────────────────────────
export const listAdminUsers = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input) => ListInput.parse(input))
  .handler(async ({ context, data }) => {
    const { supabaseAdmin } = await getAdmin(context);
    const from = (data.page - 1) * data.pageSize;
    const to = from + data.pageSize - 1;
    let q = supabaseAdmin
      .from("profiles")
      .select("id, email, full_name, created_at, updated_at, deletion_scheduled_for", {
        count: "exact",
      })
      .order("created_at", { ascending: false })
      .range(from, to);
    if (data.q.trim()) {
      const term = data.q.trim().replace(/[%_,]/g, "");
      q = q.or(`email.ilike.%${term}%,full_name.ilike.%${term}%`);
    }
    const { data: rows, count, error } = await q;
    if (error) throw error;
    const ids = (rows ?? []).map((r: any) => r.id);
    const { data: memberships } = ids.length
      ? await supabaseAdmin
          .from("company_users")
          .select("user_id, role, companies!inner(id, name, testovacia_pre)")
          .in("user_id", ids)
          // Členstvo v testovacej firme zrkadlí rodiča — v zozname by sa len zdvojilo.
          .is("companies.testovacia_pre", null)
      : { data: [] as any[] };
    const membershipMap = new Map<string, any[]>();
    ((memberships as any) ?? []).forEach((m: any) => {
      const list = membershipMap.get(m.user_id) ?? [];
      list.push({ company_id: m.companies?.id, name: m.companies?.name, role: m.role });
      membershipMap.set(m.user_id, list);
    });

    /*
     * Posledné prihlásenie a zákaz prihlásenia sú v schéme `auth`, do ktorej
     * PostgREST nevidí — preto cez funkciu, ktorú smie volať len servisná rola.
     * Stránka to dovtedy nevedela a čestne to priznávala poznámkou pod tabuľkou.
     */
    const { data: stavy } = ids.length
      ? await (supabaseAdmin as any).rpc("faktero_stav_prihlaseni", { _ids: ids })
      : { data: [] as any[] };
    const stavMap = new Map<string, any>(((stavy as any[]) ?? []).map((s) => [s.id, s]));

    const teraz = Date.now();
    return {
      rows: (rows ?? []).map((r: any) => {
        const s = stavMap.get(r.id) ?? {};
        return {
          ...r,
          companies: membershipMap.get(r.id) ?? [],
          posledne_prihlasenie: s.last_sign_in_at ?? null,
          email_potvrdeny: !!s.email_confirmed_at,
          zakazane: !!s.banned_until && new Date(s.banned_until).getTime() > teraz,
        };
      }),
      total: count ?? 0,
    };
  });

// ── Subscriptions ───────────────────────────────────────────────────────
export const listAdminSubscriptions = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input) => ListInput.parse(input))
  .handler(async ({ context, data }) => {
    const { supabaseAdmin } = await getAdmin(context);
    const from = (data.page - 1) * data.pageSize;
    const to = from + data.pageSize - 1;
    const {
      data: rows,
      count,
      error,
    } = await supabaseAdmin
      .from("subscriptions")
      .select(
        "id, company_id, plan, status, trial_ends_at, current_period_start, current_period_end, next_billing_at, monthly_price_cents, payment_provider, gopay_payment_id, cancel_at_period_end, companies!inner(name, ico)",
        { count: "exact" },
      )
      // Predplatné testovacej firmy (zadarmo) do prehľadu predplatných nepatrí.
      .is("companies.testovacia_pre", null)
      .order("created_at", { ascending: false })
      .range(from, to);
    if (error) throw error;
    // last payment per company
    const ids = (rows ?? []).map((r: any) => r.company_id);
    const lastPaymentByCompany = new Map<string, any>();
    if (ids.length) {
      const { data: pays } = await supabaseAdmin
        .from("billing_payments")
        .select("company_id, status, amount_cents, paid_at, created_at")
        .in("company_id", ids)
        .order("created_at", { ascending: false });
      (pays ?? []).forEach((p: any) => {
        if (!lastPaymentByCompany.has(p.company_id)) lastPaymentByCompany.set(p.company_id, p);
      });
    }
    return {
      rows: (rows ?? []).map((r: any) => ({
        ...r,
        last_payment: lastPaymentByCompany.get(r.company_id) ?? null,
      })),
      total: count ?? 0,
    };
  });

// Admin actions on subscriptions
export const adminSetCompanyPlan = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input) =>
    z
      .object({
        companyId: z.string().uuid(),
        planSlug: z.enum(["starter", "premium", "enterprise"]),
      })
      .parse(input),
  )
  .handler(async ({ context, data }) => {
    const { supabaseAdmin } = await getSuperadmin(context);
    const { data: plan } = await supabaseAdmin
      .from("subscription_plans")
      .select("id, price_monthly_cents")
      .eq("slug", data.planSlug)
      .single();
    const { error } = await supabaseAdmin
      .from("subscriptions")
      .update({
        plan: data.planSlug,
        plan_id: plan?.id ?? null,
        monthly_price_cents: plan?.price_monthly_cents ?? null,
        status: "active",
      })
      .eq("company_id", data.companyId);
    if (error) throw error;
    await logAudit(supabaseAdmin, context.userId, "admin_set_plan", "company", data.companyId, {
      plan: data.planSlug,
    });
    return { ok: true };
  });

export const adminExtendTrial = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input) =>
    z.object({ companyId: z.string().uuid(), days: z.number().int().min(1).max(365) }).parse(input),
  )
  .handler(async ({ context, data }) => {
    const { supabaseAdmin } = await getSuperadmin(context);
    const { data: sub } = await supabaseAdmin
      .from("subscriptions")
      .select("trial_ends_at")
      .eq("company_id", data.companyId)
      .maybeSingle();
    const base = sub?.trial_ends_at ? new Date(sub.trial_ends_at) : new Date();
    base.setUTCDate(base.getUTCDate() + data.days);
    const { error } = await supabaseAdmin
      .from("subscriptions")
      .update({ trial_ends_at: base.toISOString(), status: "trialing" })
      .eq("company_id", data.companyId);
    if (error) throw error;
    await logAudit(supabaseAdmin, context.userId, "admin_extend_trial", "company", data.companyId, {
      days: data.days,
    });
    return { ok: true, trial_ends_at: base.toISOString() };
  });

export const adminCancelSubscription = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input) => z.object({ companyId: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }) => {
    const { supabaseAdmin } = await getSuperadmin(context);
    const { error } = await supabaseAdmin
      .from("subscriptions")
      .update({ status: "cancelled", cancel_at_period_end: true })
      .eq("company_id", data.companyId);
    if (error) throw error;
    await logAudit(
      supabaseAdmin,
      context.userId,
      "admin_cancel_subscription",
      "company",
      data.companyId,
      {},
    );
    return { ok: true };
  });

export const adminReactivateSubscription = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input) => z.object({ companyId: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }) => {
    const { supabaseAdmin } = await getSuperadmin(context);
    const { error } = await supabaseAdmin
      .from("subscriptions")
      .update({ status: "active", cancel_at_period_end: false, billing_suspended: false })
      .eq("company_id", data.companyId);
    if (error) throw error;
    await logAudit(
      supabaseAdmin,
      context.userId,
      "admin_reactivate_subscription",
      "company",
      data.companyId,
      {},
    );
    return { ok: true };
  });

// ── Mark subscription active manually (admin override) ──────────────────
export const adminMarkActive = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input) =>
    z
      .object({
        companyId: z.string().uuid(),
        days: z.number().int().min(1).max(3650).default(30),
      })
      .parse(input),
  )
  .handler(async ({ context, data }) => {
    const { supabaseAdmin } = await getSuperadmin(context);
    const now = new Date();
    const end = new Date(now);
    end.setUTCDate(end.getUTCDate() + data.days);
    const { error } = await supabaseAdmin
      .from("subscriptions")
      .update({
        status: "active",
        billing_suspended: false,
        cancel_at_period_end: false,
        current_period_start: now.toISOString(),
        current_period_end: end.toISOString(),
        next_billing_at: end.toISOString(),
      })
      .eq("company_id", data.companyId);
    if (error) throw error;
    await logAudit(supabaseAdmin, context.userId, "admin_mark_active", "company", data.companyId, {
      days: data.days,
    });
    return { ok: true, current_period_end: end.toISOString() };
  });

// ── Suspend billing (no writes allowed; read-only mode) ─────────────────
export const adminSuspendBilling = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input) =>
    z.object({ companyId: z.string().uuid(), suspend: z.boolean() }).parse(input),
  )
  .handler(async ({ context, data }) => {
    const { supabaseAdmin } = await getSuperadmin(context);
    const { error } = await supabaseAdmin
      .from("subscriptions")
      .update({ billing_suspended: data.suspend })
      .eq("company_id", data.companyId);
    if (error) throw error;
    await logAudit(
      supabaseAdmin,
      context.userId,
      data.suspend ? "admin_suspend_billing" : "admin_unsuspend_billing",
      "company",
      data.companyId,
      {},
    );
    return { ok: true };
  });

// ── GoPay diagnostics ───────────────────────────────────────────────────
export const listGopayEvents = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input) =>
    z
      .object({
        limit: z.number().int().min(10).max(200).default(50),
        page: z.number().int().min(1).default(1),
      })
      .parse(input),
  )
  .handler(async ({ context, data }) => {
    const { supabaseAdmin } = await getAdmin(context);
    const from = (data.page - 1) * data.limit;
    const to = from + data.limit - 1;
    const [{ data: events, count: eventsCount }, { data: failedPayments }] = await Promise.all([
      supabaseAdmin
        .from("billing_events")
        .select("id, company_id, event_type, payload, created_at", { count: "exact" })
        .like("event_type", "gopay_%")
        .order("created_at", { ascending: false })
        .range(from, to),
      supabaseAdmin
        .from("billing_payments")
        .select("id, company_id, plan_slug, amount_cents, status, provider_payment_id, created_at")
        .eq("provider", "gopay")
        .not("status", "in", '("PAID","CREATED")')
        .order("created_at", { ascending: false })
        .limit(data.limit),
    ]);
    return {
      events: events ?? [],
      eventsTotal: eventsCount ?? 0,
      page: data.page,
      pageSize: data.limit,
      failedPayments: failedPayments ?? [],
    };
  });

// ── Runtime config diagnostics (masked) ─────────────────────────────────
export const getBillingDiagnostics = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await getAdmin(context);
    const appUrl = process.env.APP_PUBLIC_URL ?? null;
    const webhookSecret = process.env.GOPAY_WEBHOOK_SECRET ?? null;
    const gopayEnv = process.env.GOPAY_ENV?.trim() || null;

    function maskUrl(u: string | null): string | null {
      if (!u) return null;
      try {
        const x = new URL(u);
        return `${x.protocol}//${x.host}`;
      } catch {
        return u;
      }
    }
    function maskSecret(s: string | null): string | null {
      if (!s) return null;
      if (s.length <= 6) return "•".repeat(s.length);
      return s.slice(0, 2) + "•".repeat(Math.max(4, s.length - 4)) + s.slice(-2);
    }

    const warnings: string[] = [];
    if (!appUrl)
      warnings.push(
        "APP_PUBLIC_URL nie je nastavené — GoPay return/notify URL používa fallback https://faktero.sk.",
      );
    if (!webhookSecret)
      warnings.push("GOPAY_WEBHOOK_SECRET chýba — webhook bude odmietať volania s 401.");
    if (appUrl && /\.lovable\.app/i.test(appUrl) === false && gopayEnv === "sandbox") {
      // ok
    }
    return {
      app_public_url: maskUrl(appUrl),
      app_public_url_set: !!appUrl,
      gopay_env: gopayEnv,
      webhook_secret_set: !!webhookSecret,
      webhook_secret_preview: maskSecret(webhookSecret),
      webhook_notify_url: appUrl
        ? `${appUrl.replace(/\/$/, "")}/api/webhooks/gopay?secret=•••••`
        : null,
      warnings,
    };
  });

export const adminSyncPayment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input) => z.object({ providerPaymentId: z.string().min(1).max(64) }).parse(input))
  .handler(async ({ context, data }) => {
    const { supabaseAdmin } = await getAdmin(context);
    const { syncGopayPaymentById } = await import("@/lib/faktero/billing-sync.server");
    const res = await syncGopayPaymentById(data.providerPaymentId);
    await logAudit(
      supabaseAdmin,
      context.userId,
      "admin_sync_gopay_payment",
      "payment",
      data.providerPaymentId,
      { state: res.state },
    );
    return res;
  });

// ── Beta readiness checklist: env/secret presence only (no values) ─────
export const getBetaChecklistStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await getAdmin(context);

    // Diagnostic counts + most-recent rows (no PII beyond IDs/timestamps)
    const [bp, bpLatest, be, apiCount, apiLatest, hookCount, hookLatest] = await Promise.all([
      supabaseAdmin.from("billing_payments").select("id", { count: "exact", head: true }),
      supabaseAdmin
        .from("billing_payments")
        .select("id, provider_payment_id, status, amount_cents, currency, created_at")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabaseAdmin
        .from("billing_events")
        .select("id, event_type, created_at")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabaseAdmin.from("api_logs").select("id", { count: "exact", head: true }),
      supabaseAdmin
        .from("api_logs")
        .select("id, method, path, status, created_at")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabaseAdmin.from("webhook_delivery_logs").select("id", { count: "exact", head: true }),
      supabaseAdmin
        .from("webhook_delivery_logs")
        .select("id, event_type, status, response_status, created_at")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);

    return {
      gopay_webhook_secret: !!process.env.GOPAY_WEBHOOK_SECRET,
      app_public_url: !!process.env.APP_PUBLIC_URL,
      gopay_client_id: !!process.env.GOPAY_CLIENT_ID,
      gopay_client_secret: !!process.env.GOPAY_CLIENT_SECRET,
      gopay_goid: !!process.env.GOPAY_GOID,
      gopay_env: process.env.GOPAY_ENV?.trim() || null,
      finstat_public_key: !!process.env.FINSTAT_PUBLIC_KEY,
      finstat_private_key: !!process.env.FINSTAT_PRIVATE_KEY,
      resend_api_key: !!process.env.RESEND_API_KEY,
      openai_api_key: !!process.env.OPENAI_API_KEY,
      billing: {
        payments_count: bp.count ?? 0,
        latest_payment: (bpLatest as any).data ?? null,
        latest_event: (be as any).data ?? null,
      },
      api: {
        logs_count: apiCount.count ?? 0,
        latest: (apiLatest as any).data ?? null,
      },
      webhooks: {
        deliveries_count: hookCount.count ?? 0,
        latest: (hookLatest as any).data ?? null,
      },
    };
  });

// ── Usage ───────────────────────────────────────────────────────────────
export const getAdminUsage = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await getAdmin(context);
    const since = new Date();
    since.setUTCDate(1);
    since.setUTCHours(0, 0, 0, 0);
    const monthStart = since.toISOString();

    const [invoicesByCompany, apiByCompany, emailsByCompany, webhooksByCompany] = await Promise.all(
      [
        supabaseAdmin
          .from("invoices")
          .select("company_id")
          .gte("created_at", monthStart)
          .is("deleted_at", null),
        supabaseAdmin.from("api_logs").select("company_id").gte("created_at", monthStart),
        supabaseAdmin.from("invoice_email_logs").select("company_id").gte("created_at", monthStart),
        supabaseAdmin
          .from("webhook_delivery_logs")
          .select("company_id")
          .gte("created_at", monthStart),
      ],
    );

    function group(list: any[]): Map<string, number> {
      const m = new Map<string, number>();
      (list ?? []).forEach((r: any) => m.set(r.company_id, (m.get(r.company_id) ?? 0) + 1));
      return m;
    }
    const inv = group((invoicesByCompany as any).data ?? []);
    const api = group((apiByCompany as any).data ?? []);
    const emails = group((emailsByCompany as any).data ?? []);
    const hooks = group((webhooksByCompany as any).data ?? []);

    const vsetky = new Set([...inv.keys(), ...api.keys(), ...emails.keys(), ...hooks.keys()]);
    const { data: companies } = vsetky.size
      ? await supabaseAdmin
          .from("companies")
          .select("id, name, testovacia_pre")
          .in("id", Array.from(vsetky))
      : { data: [] as any[] };
    // Testovacie firmy (náhľad) sa do využitia nerátajú.
    const testovacie = new Set<string>(
      ((companies as any) ?? []).filter((c: any) => c.testovacia_pre).map((c: any) => c.id),
    );
    const ids = new Set([...vsetky].filter((id) => !testovacie.has(id)));
    const nameMap = new Map<string, string>(
      ((companies as any) ?? []).map((c: any) => [c.id, c.name]),
    );

    const rows = Array.from(ids).map((id) => ({
      company_id: id,
      name: nameMap.get(id) ?? "—",
      invoices: inv.get(id) ?? 0,
      api_calls: api.get(id) ?? 0,
      emails: emails.get(id) ?? 0,
      webhooks: hooks.get(id) ?? 0,
      pdfs: inv.get(id) ?? 0, // PDFs generated ≈ invoices issued (no separate counter)
      storage_mb: null as number | null, // not measured yet
    }));
    rows.sort((a, b) => b.api_calls + b.invoices * 10 - (a.api_calls + a.invoices * 10));
    return { rows };
  });

// ── Errors ──────────────────────────────────────────────────────────────
const ErrorSource = z.enum(["all", "api", "webhook", "email", "finstat", "efaktura"]);
export const listAdminErrors = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input) =>
    z
      .object({
        source: ErrorSource.default("all"),
        limit: z.number().int().min(10).max(200).default(50),
      })
      .parse(input),
  )
  .handler(async ({ context, data }) => {
    const { supabaseAdmin } = await getAdmin(context);
    const limit = data.limit;

    type Row = {
      source: string;
      company_id: string | null;
      created_at: string;
      summary: string;
      detail: string | null;
      status: string | number | null;
    };
    const rows: Row[] = [];

    if (data.source === "all" || data.source === "api") {
      const { data: r } = await supabaseAdmin
        .from("api_logs")
        .select("company_id, method, path, status, created_at")
        .gte("status", 400)
        .order("created_at", { ascending: false })
        .limit(limit);
      (r ?? []).forEach((x: any) =>
        rows.push({
          source: "api",
          company_id: x.company_id,
          created_at: x.created_at,
          summary: `${x.method} ${x.path}`,
          detail: null,
          status: x.status,
        }),
      );
    }
    if (data.source === "all" || data.source === "webhook") {
      const { data: r } = await supabaseAdmin
        .from("webhook_delivery_logs")
        .select("company_id, event_type, status, error_message, response_status, created_at")
        .eq("status", "failed")
        .order("created_at", { ascending: false })
        .limit(limit);
      (r ?? []).forEach((x: any) =>
        rows.push({
          source: "webhook",
          company_id: x.company_id,
          created_at: x.created_at,
          summary: x.event_type,
          detail: x.error_message,
          status: x.response_status,
        }),
      );
    }
    if (data.source === "all" || data.source === "email") {
      const { data: r } = await supabaseAdmin
        .from("invoice_email_logs")
        .select("company_id, recipient_email, status, error_message, created_at")
        .eq("status", "failed")
        .order("created_at", { ascending: false })
        .limit(limit);
      (r ?? []).forEach((x: any) =>
        rows.push({
          source: "email",
          company_id: x.company_id,
          created_at: x.created_at,
          summary: `to ${x.recipient_email}`,
          detail: x.error_message,
          status: x.status,
        }),
      );
    }
    if (data.source === "all" || data.source === "finstat") {
      const { data: r } = await supabaseAdmin
        .from("company_lookup_logs")
        .select("company_id, ico, provider, status, error_message, created_at")
        .eq("status", "error")
        .order("created_at", { ascending: false })
        .limit(limit);
      (r ?? []).forEach((x: any) =>
        rows.push({
          source: "finstat",
          company_id: x.company_id,
          created_at: x.created_at,
          summary: `${x.provider} · IČO ${x.ico}`,
          detail: x.error_message,
          status: x.status,
        }),
      );
    }
    if (data.source === "all" || data.source === "efaktura") {
      const { data: r } = await supabaseAdmin
        .from("efaktura_documents")
        .select("company_id, document_number, status, validation_errors, created_at")
        .eq("status", "invalid")
        .order("created_at", { ascending: false })
        .limit(limit);
      (r ?? []).forEach((x: any) =>
        rows.push({
          source: "efaktura",
          company_id: x.company_id,
          created_at: x.created_at,
          summary: `Doc ${x.document_number ?? "—"}`,
          detail: JSON.stringify(x.validation_errors ?? null),
          status: x.status,
        }),
      );
    }
    rows.sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
    return { rows: rows.slice(0, limit) };
  });

// ── Audit log ───────────────────────────────────────────────────────────
export const listAuditLogs = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input) =>
    z
      .object({
        page: z.number().int().min(1).max(1000).default(1),
        pageSize: z.number().int().min(10).max(200).default(15),
      })
      .parse(input),
  )
  .handler(async ({ context, data }) => {
    const { supabaseAdmin } = await getAdmin(context);
    const from = (data.page - 1) * data.pageSize;
    const to = from + data.pageSize - 1;
    const {
      data: rows,
      count,
      error,
    } = await supabaseAdmin
      .from("platform_audit_logs")
      .select("id, admin_user_id, action, entity_type, entity_id, metadata, created_at", {
        count: "exact",
      })
      .order("created_at", { ascending: false })
      .range(from, to);
    if (error) throw error;
    const ids = Array.from(new Set((rows ?? []).map((r: any) => r.admin_user_id).filter(Boolean)));
    const { data: profs } = ids.length
      ? await supabaseAdmin.from("profiles").select("id, email, full_name").in("id", ids)
      : { data: [] as any[] };
    const profMap = new Map<string, any>(((profs as any) ?? []).map((p: any) => [p.id, p]));
    return {
      rows: (rows ?? []).map((r: any) => ({
        ...r,
        admin_email: profMap.get(r.admin_user_id)?.email ?? null,
        admin_name: profMap.get(r.admin_user_id)?.full_name ?? null,
      })),
      total: count ?? 0,
    };
  });

// ── Využitie AI ─────────────────────────────────────────────────────────
/**
 * Prehľad spotreby modelov.
 *
 * Zostatok kreditu sa u Gemini ani u OpenAI cez rozhranie vyčítať nedá, preto
 * sa ukazuje vlastné meranie: koľko volaní, koľko tokenov a čo to podľa
 * cenníka stálo. Umlčanie Gemini po vyčerpanom kredite si server drží v pamäti,
 * takže sa berie priamo z neho.
 */
export const getAdminAiUsage = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await getAdmin(context);
    const od = new Date();
    od.setDate(od.getDate() - 29);
    od.setHours(0, 0, 0, 0);

    const [suhrn, chyby] = await Promise.all([
      supabaseAdmin.rpc("ai_pouzitie_suhrn", { _od: od.toISOString() }),
      supabaseAdmin
        .from("ai_pouzitie")
        .select("created_at, poskytovatel, model, ucel, chyba, nahrada")
        .eq("ok", false)
        .gte("created_at", od.toISOString())
        .order("created_at", { ascending: false })
        .limit(10),
    ]);
    if (suhrn.error) throw suhrn.error;

    const { stavAi } = await import("@/lib/faktero/ai.server");
    return {
      riadky: (suhrn.data ?? []).map((r: any) => ({
        den: String(r.den),
        poskytovatel: String(r.poskytovatel),
        model: String(r.model),
        ucel: String(r.ucel),
        ok: Boolean(r.ok),
        volani: Number(r.volani ?? 0),
        vstup: Number(r.vstup ?? 0),
        vystup: Number(r.vystup ?? 0),
        trvanie: Number(r.trvanie ?? 0),
      })),
      chyby: (chyby.data ?? []) as {
        created_at: string;
        poskytovatel: string;
        model: string;
        ucel: string;
        chyba: string | null;
        nahrada: boolean;
      }[],
      stav: stavAi(),
    };
  });

/**
 * Kto používa knihu jázd — vozidlá a jazdy po firmách. Súčty počíta
 * databáza (`admin_kniha_jazd_prehlad`), jázd sú tisíce a PostgREST
 * by ich vrátil najviac tisíc.
 */
export const getAdminKnihaJazd = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await getAdmin(context);
    const { data: suhrn, error } = await (supabaseAdmin as any).rpc("admin_kniha_jazd_prehlad");
    if (error) throw new Error(error.message);
    const ids = ((suhrn ?? []) as any[]).map((r) => r.company_id);
    const [{ data: firmy }, { data: vozidla }] = await Promise.all([
      ids.length
        ? supabaseAdmin.from("companies").select("id, name, ico, testovacia_pre").in("id", ids)
        : Promise.resolve({ data: [] as any[] }),
      ids.length
        ? supabaseAdmin
            .from("vehicles")
            .select("company_id, name, license_plate, active")
            .in("company_id", ids)
            .order("name")
        : Promise.resolve({ data: [] as any[] }),
    ]);
    const firma = new Map<string, any>(((firmy as any[]) ?? []).map((f) => [f.id, f]));
    const rows = ((suhrn ?? []) as any[])
      // Testovacia firma (náhľad) do prehľadu nepatrí.
      .filter((r) => !firma.get(r.company_id)?.testovacia_pre)
      .map((r) => ({
        company_id: r.company_id as string,
        name: (firma.get(r.company_id)?.name as string) ?? "—",
        ico: (firma.get(r.company_id)?.ico as string | null) ?? null,
        vozidiel: Number(r.vozidiel),
        aktivnych: Number(r.aktivnych),
        jazd: Number(r.jazd),
        jazd_30_dni: Number(r.jazd_30_dni),
        km_30_dni: Math.round(Number(r.km_30_dni)),
        posledna_jazda: (r.posledna_jazda as string | null) ?? null,
        z_commanderu: Number(r.z_commanderu),
        z_appky: Number(r.z_appky),
        rucne: Number(r.rucne),
        vozidla: ((vozidla as any[]) ?? [])
          .filter((v) => v.company_id === r.company_id)
          .map((v) => ({
            nazov: v.license_plate ? `${v.name} (${v.license_plate})` : v.name,
            aktivne: !!v.active,
          })),
      }))
      .sort((a, b) => b.jazd_30_dni - a.jazd_30_dni || b.jazd - a.jazd);
    return { rows };
  });
