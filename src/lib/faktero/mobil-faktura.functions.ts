import { createServerFn } from "@tanstack/react-start";
import { rezimFirmy } from "./dph-rezim";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { stavEfakturyZVyberu, VYBER_EFAKTURY_K_FAKTURE } from "./efaktura/stav-efaktury";

/**
 * Čítanie pre mobilnú aplikáciu — podklady do formulára a zoznam faktúr.
 *
 * Samotné vystavenie je v [faktura-vystavenie.functions.ts], lebo ho používa
 * aj rýchla faktúra na webe.
 */

const Firma = z.object({ company_id: z.string().uuid() });

/* ------------------------- Podklady pre formulár ------------------------- */

/**
 * Všetko, čo formulár potrebuje, na jednu obrátku — na mobilnej sieti je každý
 * ďalší dotaz vidieť.
 */
export const podkladyFakturyFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => Firma.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase } = context;

    const [firma, odberatelia, produkty] = await Promise.all([
      supabase
        .from("companies")
        .select("id, name, ic_dph, country, vat_payer, vat_scheme, default_currency, iban")
        .eq("id", data.company_id)
        .maybeSingle(),
      supabase
        .from("customers")
        .select(
          "id, name, email, ico, dic, ic_dph, street, city, zip, country, discount_percent, price_group_id",
        )
        .eq("company_id", data.company_id)
        .eq("odberatel", true)
        .is("deleted_at", null)
        .order("name")
        .limit(1000),
      supabase
        .from("products")
        .select("id, name, unit, unit_price, vat_rate")
        .eq("company_id", data.company_id)
        .eq("active", true)
        .is("deleted_at", null)
        .order("name")
        .limit(500),
    ]);

    if (!firma.data) throw new Error("Firma sa nenašla.");

    return {
      firma: {
        id: firma.data.id,
        name: firma.data.name,
        // Neplatiteľ DPH nesmie daň fakturovať — formulár podľa toho schová
        // sadzby a počíta s nulou. Samotné IČ DPH na to nestačí: osoba
        // registrovaná podľa § 7 alebo § 7a ho má a platiteľom nie je.
        platcaDph: rezimFirmy(firma.data).platitel,
        mena: firma.data.default_currency || "EUR",
        maIban: Boolean(firma.data.iban),
      },
      odberatelia: odberatelia.data ?? [],
      produkty: produkty.data ?? [],
    };
  });

/* ------------------------- Zoznam vystavených faktúr ------------------------- */

/**
 * Zoznam pre appku: **všetky otvorené** faktúry (vystavené, odoslané, po
 * splatnosti) + 200 najnovších, bez duplicít. Predtým len 200 najnovších —
 * staršia neuhradená faktúra v telefóne chýbala a nedala sa ani označiť
 * ako uhradená. Otvorených môže byť viac než strop PostgRESTu (1 000), preto
 * po stránkach (`vsetkyRiadkySubezne`).
 *
 * K riadku sa pribalí, čo appka potrebuje na rozhodnutie o akciách bez
 * ďalšieho dotazu: odovzdanie do účtovníctva (`exported_at`), uzavreté
 * obdobie firmy (`locked_until`), dni dodania a DPH, odpočet zálohy a
 * „Zostáva k úhrade“ (po zálohe aj čiastočných úhradách, ako web).
 */
export const vystaveneFakturyFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => Firma.parse(d))
  .handler(async ({ data, context }) => {
    const { vsetkyRiadkySubezne } = await import("./strankovanie");
    const { zlucZoznamFaktur, zostavaNaUhradu } = await import("./faktura-stav-appky");
    const STLPCE = `id, invoice_number, customer_name, customer_email, total, total_eur, currency, issue_date, delivery_date, datum_dph, due_date, status, type, paid_at, sent_at, exported_at, advance_amount, payments(amount), ${VYBER_EFAKTURY_K_FAKTURE}`;
    const zaklad = () =>
      context.supabase
        .from("invoices")
        .select(STLPCE as any)
        .eq("company_id", data.company_id)
        .is("deleted_at", null);

    const [najnovsie, otvorene, firma] = await Promise.all([
      zaklad()
        .order("issue_date", { ascending: false })
        .order("invoice_number", { ascending: false })
        .limit(200),
      vsetkyRiadkySubezne<any>((od, po, spocitaj) =>
        context.supabase
          .from("invoices")
          .select(STLPCE as any, spocitaj ? { count: "exact" } : undefined)
          .eq("company_id", data.company_id)
          .is("deleted_at", null)
          .in("status", ["issued", "sent", "overdue"])
          .order("issue_date", { ascending: false })
          .order("id", { ascending: true })
          .range(od, po) as any,
      ),
      context.supabase
        .from("companies")
        .select("locked_until")
        .eq("id", data.company_id)
        .maybeSingle(),
    ]);
    if (najnovsie.error) throw new Error(najnovsie.error.message);
    const lockedUntil = (firma.data as any)?.locked_until ?? null;

    /*
      Stav eFaktúry ide v tom istom dotaze (vnorený výber), nie dotazom na
      každú faktúru — a keďže je súčasťou zoznamu, appka ho má aj v pamäti
      pre prácu bez signálu. Do telefónu ide len zhrnutý stav, nie riadky.
    */
    return zlucZoznamFaktur<any>(otvorene, (najnovsie.data ?? []) as any[]).map(
      ({ efaktura_documents, payments, ...f }: any) => {
        const uhradene = (payments ?? []).reduce(
          (a: number, p: any) => a + (Number(p?.amount) || 0),
          0,
        );
        return {
          ...f,
          locked_until: lockedUntil,
          zostava_uhradit: zostavaNaUhradu(f, uhradene),
          efaktura: stavEfakturyZVyberu(efaktura_documents),
        };
      },
    );
  });

/* ------------------------- Zmeny stavu z appky ------------------------- */

const IdFaktury = z.object({ invoiceId: z.string().uuid() });

/** Faktúra cez RLS prihláseného — cudzia sa nenájde. */
async function nacitajFakturu(context: any, invoiceId: string) {
  const { data: f, error } = await context.supabase
    .from("invoices")
    .select("*")
    .eq("id", invoiceId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!f) throw new Error("Faktúra sa nenašla.");
  return f as any;
}

async function zapisStav(context: any, f: any, patch: Record<string, unknown>) {
  const { friendlyError } = await import("./plan-error");
  const { data, error } = await context.supabase
    .from("invoices")
    .update(patch)
    .eq("id", f.id)
    // Súbežná zmena (web, iný telefón): zapíše sa len zo stavu, ktorý sme overili.
    .eq("status", f.status)
    .select("id");
  if (error) throw new Error(friendlyError(error, error.message));
  if (!data?.length)
    throw new Error("Faktúru medzitým zmenil niekto iný alebo ju nemôžete upravovať. Načítajte ju znova.");
}

/**
 * Storno ako na webe (detail faktúry → Stornovať): `status = cancelled`,
 * `cancelled_at = teraz`. Sklad vráti spúšťač, webhook `invoice.cancelled`
 * zapíše fronta webhookov v databáze. Odovzdaná faktúra sa stornovať smie
 * (Pohoda storno prijme); uzavreté obdobie nie.
 */
export const stornujFakturuAppkyFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => IdFaktury.parse(d))
  .handler(async ({ data, context }) => {
    const f = await nacitajFakturu(context, data.invoiceId);
    const { overPristup } = await import("./over-pristup");
    await overPristup(context, f.company_id, { oblast: "faktury", zapis: true });
    const { data: firma } = await context.supabase
      .from("companies")
      .select("locked_until")
      .eq("id", f.company_id)
      .maybeSingle();
    const { prekazkaStorna } = await import("./faktura-stav-appky");
    const prekazka = prekazkaStorna(f, (firma as any)?.locked_until ?? null);
    if (prekazka) throw new Error(prekazka);
    await zapisStav(context, f, { status: "cancelled", cancelled_at: new Date().toISOString() });
    return { ok: true as const, status: "cancelled" as const };
  });

/**
 * „Označiť ako neuhradenú“ ako na webe: späť na odoslanú (ak odišla) alebo
 * vystavenú, `paid_at = null`. Úhrady v `payments` (párovanie s bankou) sa
 * nemažú — rovnako ako na webe; zrušiť párovanie sa dá v Banke.
 */
export const oznacNeuhradenuAppkyFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => IdFaktury.parse(d))
  .handler(async ({ data, context }) => {
    const f = await nacitajFakturu(context, data.invoiceId);
    const { overPristup } = await import("./over-pristup");
    await overPristup(context, f.company_id, { oblast: "faktury", zapis: true });
    const { prekazkaNeuhradenej, stavPoNeuhradenej } = await import("./faktura-stav-appky");
    const prekazka = prekazkaNeuhradenej(f);
    if (prekazka) throw new Error(prekazka);
    const status = stavPoNeuhradenej(f);
    await zapisStav(context, f, { status, paid_at: null });
    return { ok: true as const, status };
  });

/**
 * „Odoslaná iným spôsobom“ (osobne, poštou) ako na webe: `status = sent`,
 * `sent_at = teraz` a webhook `invoice.sent`. Nie je to odoslanie e-mailom,
 * preto ho neblokuje skončené predplatné (zápis áno, odosielanie nie) —
 * web túto akciu tiež nestráži.
 */
export const oznacOdoslanuInakAppkyFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => IdFaktury.parse(d))
  .handler(async ({ data, context }) => {
    const f = await nacitajFakturu(context, data.invoiceId);
    const { overPristup } = await import("./over-pristup");
    await overPristup(context, f.company_id, { oblast: "faktury", zapis: true });
    const { prekazkaOdoslanejInak } = await import("./faktura-stav-appky");
    const prekazka = prekazkaOdoslanejInak(f);
    if (prekazka) throw new Error(prekazka);
    const sentAt = new Date().toISOString();
    await zapisStav(context, f, { status: "sent", sent_at: sentAt });

    // Webhook ako `triggerEventFn` z webu: len raz za doklad, doplnok — chyba nezhodí zmenu.
    try {
      const { prekazkaUdalosti } = await import("./webhook-udalost-klienta");
      const riadok = { ...f, status: "sent", sent_at: sentAt };
      if (!prekazkaUdalosti("invoice.sent", riadok)) {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { count } = await (supabaseAdmin as any)
          .from("webhook_delivery_logs")
          .select("id", { count: "exact", head: true })
          .eq("company_id", f.company_id)
          .eq("event_type", "invoice.sent")
          .eq("payload->data->>invoice_id", f.id);
        if (!((count ?? 0) > 0)) {
          const { triggerEvent, invoicePayload } = await import("./webhook-trigger.server");
          await triggerEvent({
            company_id: f.company_id,
            event: "invoice.sent",
            data: invoicePayload(riadok),
          });
        }
      }
    } catch (e) {
      console.warn("[webhook] invoice.sent z appky zlyhal", e);
    }
    return { ok: true as const, status: "sent" as const };
  });

/* ------------------------- Posledná faktúra odberateľa ------------------------- */

/**
 * Položky z poslednej faktúry toho istého odberateľa.
 *
 * Pri paušáloch a opakovaných dodávkach je ďalšia faktúra takmer vždy kópiou
 * predošlej. Na telefóne je prepisovanie tých istých riadkov to najotravnejšie,
 * čo appka pýta — takto sú na jedno ťuknutie.
 *
 * Zálohové faktúry a dobropisy sa nepreberajú: kopírovať sa má bežné plnenie,
 * nie výzva na preddavok ani oprava.
 */
export const poslednaFakturaFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => Firma.extend({ customer_id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: faktura } = await context.supabase
      .from("invoices")
      .select("id, invoice_number, issue_date, total, currency")
      .eq("company_id", data.company_id)
      .eq("customer_id", data.customer_id)
      .eq("type", "regular")
      .is("deleted_at", null)
      .neq("status", "cancelled")
      .order("issue_date", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (!faktura) return null;

    const { data: polozky } = await context.supabase
      .from("invoice_items")
      .select("name, quantity, unit, unit_price, vat_rate, product_id")
      .eq("invoice_id", faktura.id)
      .order("position");

    return {
      invoice_number: faktura.invoice_number,
      issue_date: faktura.issue_date,
      total: Number(faktura.total),
      currency: faktura.currency,
      polozky: polozky ?? [],
    };
  });
