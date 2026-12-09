import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { overPristup } from "./over-pristup";

const Partner = z.object({
  k: z.string().min(1).max(200),
  ico: z.string().max(40).nullish(),
  dic: z.string().max(40).nullish(),
  ic_dph: z.string().max(40).nullish(),
  nazov: z.string().max(400).nullish(),
  psc: z.string().max(20).nullish(),
  krajina: z.string().max(40).nullish(),
});

const VstupPartneri = z.object({
  company_id: z.string().uuid(),
  partneri: z.array(Partner).max(1000),
});

/**
 * Partneri vo verejných zoznamoch FS (dlžník, index, dôvody na zrušenie
 * registrácie, zverejnené účty). Číta sa cez `fs_partneri` (security definer)
 * pod prihláseným — po kľúčoch, nikdy celý zoznam. Vráti aj to, či je naša
 * firma platiteľ (ručenie § 69 ods. 14 sa týka len platiteľa).
 */
export const fsPartneriFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => VstupPartneri.parse(input))
  .handler(async ({ data, context }) => {
    await overPristup(context, data.company_id);
    const { vstupPartnera } = await import("./fs-zoznamy");
    const { infoPartnerovFs } = await import("./fs-zoznamy.server");
    const { rezimFirmy } = await import("./dph-rezim");
    const vstupy = data.partneri
      .map((p) => vstupPartnera(p.k, p))
      .filter((v): v is NonNullable<typeof v> => Boolean(v));
    const [vysledok, { data: firma }] = await Promise.all([
      infoPartnerovFs(context.supabase, vstupy),
      context.supabase
        .from("companies")
        .select("country, ic_dph, vat_payer, vat_scheme")
        .eq("id", data.company_id)
        .maybeSingle(),
    ]);
    const r = rezimFirmy(firma as any);
    return {
      vysledok,
      odberatelPlatitel: r.platitel && r.krajina === "SK",
    };
  });

/** Vlastná firma v zoznamoch FS — karta v Prehľade. */
export const fsFirmaFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => z.object({ company_id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    await overPristup(context, data.company_id);
    const { stavFirmyFsZDb } = await import("./fs-zoznamy.server");
    return stavFirmyFsZDb(context.supabase, data.company_id);
  });

/**
 * Komu sú účty zverejnené v zozname FS (ds_dph_iban) — účty firmy v
 * Nastaveniach a výber účtu na faktúre. Vráti stav pre každý IBAN:
 * „firma“ (zverejnený pri nej), „iny“ (pri inom DIČ) alebo „nezverejneny“.
 */
export const fsUctyFirmyFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    z
      .object({
        company_id: z.string().uuid(),
        ibany: z.array(z.string().max(60)).max(50),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    await overPristup(context, data.company_id);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { riadkyUctovFs } = await import("./fs-zoznamy.server");
    const { stavyUctovFs } = await import("./vlastnik-uctu");
    const { rezimFirmy } = await import("./dph-rezim");
    const [{ data: firma }, fs] = await Promise.all([
      context.supabase
        .from("companies")
        .select("country, ico, dic, ic_dph, vat_payer, vat_scheme")
        .eq("id", data.company_id)
        .maybeSingle(),
      riadkyUctovFs(supabaseAdmin as any, data.ibany),
    ]);
    const f = (firma ?? {}) as any;
    const r = rezimFirmy(f);
    return {
      nacitane: fs.nacitane,
      zoznamK: fs.datum,
      /** Slovenský platiteľ — len jemu sa nezverejnený účet vyčíta (ručenie). */
      platitelSk: r.platitel && r.krajina === "SK",
      ucty: fs.nacitane ? stavyUctovFs(f, data.ibany, fs.riadky) : {},
    };
  });
