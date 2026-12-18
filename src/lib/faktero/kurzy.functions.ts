import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/**
 * Prepočet dokladu v cudzej mene na eurá.
 *
 * Volá sa hneď po vystavení faktúry a po každej oprave (web aj appka). Keby
 * sa počítal až pri tlači, doklad by v databáze ostal bez eurových súm a
 * výkazy k DPH by ho museli preskočiť.
 *
 * Po oprave ostáva kurz, s ktorým sa faktúra vystavila, kým sa nezmení deň
 * dodania (`kurzPoOprave`); prepočítajú sa len sumy. Zapisuje sa len to, čo
 * sa naozaj líši — oprava poznámky na faktúre v uzamknutom období tak
 * nenarazí na zámok kvôli rovnakým číslam.
 */
export const prepocitajFakturuFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    z
      .object({
        invoice_id: z.string().uuid(),
        /**
         * Po oprave: deň kurzu pred ňou (`delivery_date || issue_date`) a mena.
         * Rovnaké ako po oprave = kurz ostáva ten z vystavenia.
         */
        povodny_den: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}/)
          .nullish(),
        povodna_mena: z.string().max(3).nullish(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { prepocitajKurzFaktury } = await import("./kurz-faktury.server");
    return prepocitajKurzFaktury(context.supabase, data.invoice_id, {
      den: data.povodny_den,
      mena: data.povodna_mena,
    });
  });

/** To isté pre prijatú faktúru — do priznania vstupuje v eurách. */
export const prepocitajPrijatuFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { data: f } = await context.supabase
      .from("purchase_invoices")
      .select(
        "id, company_id, currency, issue_date, delivery_date, amount_without_vat, vat_amount, amount_total",
      )
      .eq("id", data.id)
      .maybeSingle();
    if (!f) throw new Error("Faktúra sa nenašla.");
    const { prepocitajDoklad, pravidloKurzuFirmy } = await import("./kurzy.server");
    const { domacaMena } = await import("./kurzy");
    // Nemecká firma: mesačný kurz BMF alebo denný ECB podľa nastavenia (§ 16 Abs. 6 UStG).
    const { krajina, nastavenieDe } = await pravidloKurzuFirmy(f.company_id);
    if (!f.currency || f.currency === domacaMena(krajina)) return { prepocitane: false as const };

    const p = await prepocitajDoklad(
      f.currency,
      String(f.delivery_date || f.issue_date),
      {
        zaklad: Number(f.amount_without_vat ?? 0),
        dan: Number(f.vat_amount ?? 0),
        celkom: Number(f.amount_total ?? 0),
      },
      krajina,
      nastavenieDe,
    );
    if (!p) return { prepocitane: false as const };

    await context.supabase
      .from("purchase_invoices")
      .update({
        exchange_rate: p.kurz,
        exchange_rate_source: p.zdroj,
        amount_without_vat_eur: p.zaklad,
        vat_amount_eur: p.dan,
      })
      .eq("id", f.id);
    return { prepocitane: true as const, kurz: p.kurz, den: p.den, danEur: p.dan };
  });

/** Kurz na obrazovku — pri vystavovaní faktúry v cudzej mene. */
export const kurzKuDnuFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    z
      .object({
        mena: z.string().min(3).max(3),
        den: z.string(),
        company_id: z.string().uuid().optional(),
      })
      .parse(input),
  )
  .handler(async ({ data }) => {
    const { kurzPreDoklad, pravidloKurzuFirmy } = await import("./kurzy.server");
    const pravidlo = data.company_id
      ? await pravidloKurzuFirmy(data.company_id)
      : { krajina: "SK" as const, nastavenieDe: null };
    return (
      (await kurzPreDoklad(data.mena, data.den, pravidlo.krajina, pravidlo.nastavenieDe)) ?? null
    );
  });
