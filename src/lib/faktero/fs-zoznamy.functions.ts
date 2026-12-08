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
