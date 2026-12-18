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

export const vystaveneFakturyFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => Firma.parse(d))
  .handler(async ({ data, context }) => {
    const { data: rows, error } = await context.supabase
      .from("invoices")
      .select(
        `id, invoice_number, customer_name, customer_email, total, total_eur, currency, issue_date, due_date, status, type, paid_at, sent_at, ${VYBER_EFAKTURY_K_FAKTURE}`,
      )
      .eq("company_id", data.company_id)
      .is("deleted_at", null)
      .order("issue_date", { ascending: false })
      .order("invoice_number", { ascending: false })
      .limit(200);
    if (error) throw new Error(error.message);
    /*
      Stav eFaktúry ide v tom istom dotaze (vnorený výber), nie dotazom na
      každú faktúru — a keďže je súčasťou zoznamu, appka ho má aj v pamäti
      pre prácu bez signálu. Do telefónu ide len zhrnutý stav, nie riadky.
    */
    return (rows ?? []).map(({ efaktura_documents, ...f }: any) => ({
      ...f,
      efaktura: stavEfakturyZVyberu(efaktura_documents),
    }));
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
