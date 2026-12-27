/**
 * Serverové funkcie: prijíma odberateľ eFaktúru (Peppol)?
 *
 * Prístup: `overPristup` (oblasť kontakty / faktúry) a čítanie odberateľa či
 * faktúry klientom s RLS. Až potom sa výsledok zapíše cez `supabaseAdmin`
 * (je to odvodený údaj, nie úprava karty — zapíše sa aj pri práve len čítať).
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { EfakturaStav } from "./efaktura-odberatela";

export type VysledokOverenia = {
  /** Peppol ID, pod ktorým sa overovalo (null = odberateľ sa neoveruje). */
  peppolId: string | null;
  stav: EfakturaStav | null;
  poskytovatel: string | null;
  overene_at: string | null;
  /** Výsledok sa uložil na kartu odberateľa. */
  ulozene: boolean;
};

type Ctx = { supabase: any; userId: string }; // eslint-disable-line @typescript-eslint/no-explicit-any

/**
 * Overí jedného odberateľa. S `customer_id` sa číta uložená karta a výsledok
 * sa na ňu zapíše. Údaje z ešte neuloženého formulára (`dic`, `ic_dph`,
 * `country`, `peppol_id`) sa len overia — zapíše sa až po uložení karty.
 */
export const overEfakturuOdberatelaFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    z
      .object({
        company_id: z.string().uuid(),
        customer_id: z.string().uuid().nullable().optional(),
        dic: z.string().max(32).nullable().optional(),
        ic_dph: z.string().max(32).nullable().optional(),
        country: z.string().max(8).nullable().optional(),
        peppol_id: z.string().max(120).nullable().optional(),
        typ: z.string().max(20).nullable().optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }): Promise<VysledokOverenia> => {
    const ctx = context as Ctx;
    const { overPristup } = await import("../over-pristup");
    await overPristup(ctx, data.company_id, { oblast: "kontakty" });
    const m = await import("./efaktura-odberatela");
    const s = await import("./efaktura-odberatela.server");

    let karta: any = null; // eslint-disable-line @typescript-eslint/no-explicit-any
    if (data.customer_id) {
      const { data: r, error } = await ctx.supabase
        .from("customers")
        .select(s.STLPCE_OVERENIA)
        .eq("id", data.customer_id)
        .eq("company_id", data.company_id)
        .maybeSingle();
      if (error) {
        // Pred migráciou stĺpce chýbajú — overíme z údajov formulára, bez zápisu.
        if (!s.chybaChybajucichStlpcov(error)) throw error;
      } else if (!r) {
        throw new Error("Odberateľ nepatrí tejto firme.");
      } else karta = r;
    }

    // Formulár sa líši od uloženej karty → len overiť, nezapisovať.
    const zFormulara = {
      id: data.customer_id ?? "novy",
      dic: data.dic,
      ic_dph: data.ic_dph,
      country: data.country,
      peppol_id: data.peppol_id,
      typ: data.typ,
    };
    const maFormular = "dic" in data || "ic_dph" in data || "peppol_id" in data;
    const zdroj = karta && !maFormular ? karta : zFormulara;
    // Na kartu len keď formulár vedie na to isté Peppol ID ako uložená karta.
    const zapisat =
      Boolean(karta) &&
      (!maFormular ||
        (m.peppolIdNaOverenie(zFormulara) === m.peppolIdNaOverenie(karta) &&
          m.jeNeplatnePeppolId(zFormulara) === m.jeNeplatnePeppolId(karta)));

    if (m.jeNeplatnePeppolId(zdroj)) {
      if (zapisat) {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        await s.zapisStavy(supabaseAdmin, new Map([[karta.id, { stav: "chyba" as const, poskytovatel: null }]]));
      }
      return { peppolId: null, stav: "chyba", poskytovatel: null, overene_at: null, ulozene: zapisat };
    }
    const peppolId = m.peppolIdNaOverenie(zdroj);
    if (!peppolId) {
      return { peppolId: null, stav: null, poskytovatel: null, overene_at: null, ulozene: false };
    }
    const i = peppolId.indexOf(":");
    const stavy = await s.zistiStavy(
      [{ id: peppolId, scheme: peppolId.slice(0, i), identifier: peppolId.slice(i + 1) }],
      data.company_id,
    );
    const v = stavy.get(peppolId) ?? { stav: "neznamy" as const, poskytovatel: null };
    const teraz = new Date().toISOString();
    let ulozene = false;
    if (zapisat && karta) {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const r = await s.zapisStavy(supabaseAdmin, new Map([[karta.id as string, v]]), teraz);
      ulozene = !r.chybaStlpcov;
    }
    return {
      peppolId,
      stav: v.stav,
      poskytovatel: v.poskytovatel,
      overene_at: v.stav === "neznamy" ? (karta?.efaktura_overene_at ?? null) : teraz,
      ulozene,
    };
  });

/**
 * Hromadné overenie odberateľov firmy (tlačidlo v adresári). Najviac `limit`
 * odberateľov na jedno volanie — rozhranie volá znova, kým `zostava` > 0
 * (dlhé volanie by nginx po 30 s prerušil).
 */
export const overEfakturuOdberatelovFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    z
      .object({
        company_id: z.string().uuid(),
        /** Aj tých, čo boli overení nedávno (prvé spustenie tlačidlom). */
        vsetkych: z.boolean().optional(),
        /** Id odberateľov, ktorí sa v tomto kole už overili (aby sa necyklilo). */
        preskocit: z.array(z.string().uuid()).max(5000).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const ctx = context as Ctx;
    const { overPristup } = await import("../over-pristup");
    await overPristup(ctx, data.company_id, { oblast: "kontakty" });
    const m = await import("./efaktura-odberatela");
    const s = await import("./efaktura-odberatela.server");
    const { vsetkyRiadky } = await import("../strankovanie");
    let riadky: any[] = []; // eslint-disable-line @typescript-eslint/no-explicit-any
    try {
      riadky = await vsetkyRiadky((od, po) =>
        ctx.supabase
          .from("customers")
          .select(s.STLPCE_OVERENIA)
          .eq("company_id", data.company_id)
          .eq("odberatel", true)
          .is("deleted_at", null)
          .order("id")
          .range(od, po),
      );
    } catch (e) {
      if (s.chybaChybajucichStlpcov(e)) return { chybaStlpcov: true as const, overenych: 0, zostava: 0, ano: 0, nie: 0, neznamy: 0, chyba: 0, ids: [] as string[] };
      throw e;
    }
    const preskocit = new Set(data.preskocit ?? []);
    const naRad = riadky.filter(
      (r) =>
        !preskocit.has(r.id) &&
        (Boolean(m.peppolIdNaOverenie(r)) || m.jeNeplatnePeppolId(r)) &&
        (data.vsetkych || m.trebaOverit(r.efaktura_overene_at)),
    );
    // Do ~20 s: 200 odberateľov = najviac 4 dávky ePoštáka.
    const teraz = naRad.slice(0, 200);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const r = await s.overAZapisOdberatelov(supabaseAdmin, teraz, data.company_id);
    return {
      chybaStlpcov: r.chybaStlpcov ?? false,
      overenych: r.overenych,
      zostava: naRad.length - teraz.length,
      ano: r.ano,
      nie: r.nie,
      neznamy: r.neznamy,
      chyba: r.chyba,
      ids: teraz.map((x) => x.id as string),
    };
  });

/**
 * Živé overenie príjemcu faktúry pred odoslaním eFaktúrou (okno odoslania
 * na webe aj v appke). Výsledok sa zapíše aj na kartu odberateľa.
 * V testovacom režime ePoštáka sa nepýta (pieskovisko skutočných
 * odberateľov nepozná) — vráti `test: true`.
 */
export const overPrijemcuFakturyFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    z.object({ company_id: z.string().uuid(), invoice_id: z.string().uuid() }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const ctx = context as Ctx;
    const { overPristup } = await import("../over-pristup");
    await overPristup(ctx, data.company_id, { oblast: "faktury" });
    const s = await import("./efaktura-odberatela.server");
    return await s.overPrijemcuFaktury(ctx.supabase, data.company_id, data.invoice_id);
  });
