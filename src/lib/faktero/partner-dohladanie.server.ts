// Dohľadanie nového partnera podľa IČO / DIČ / IČ DPH (výber odberateľa na
// faktúre, Adresár). Register (FinStat / ARES) dá názov, adresu a daňové
// čísla; zoznam Finančnej správy ds_dph_iban zverejnené čísla účtov.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { NormalizedCompany } from "./company-registry.server";

export type DohladaniePartnera = {
  status: "ok" | "not_found" | "error";
  data: NormalizedCompany | null;
  alternativa: NormalizedCompany | null;
  zdroj: "ares" | "finstat" | null;
  /** Verejné údaje navyše — len to, čo register / FS naozaj zverejnili. */
  doplnky: { email: string | null; phone: string | null; iban: string | null; ucty: string[] };
  sprava?: string;
  /** IČO dohľadané podľa DIČ / IČ DPH (keď ho človek nezadal). */
  icoZDic?: string | null;
};

type Vstup = { ico?: string | null; dic?: string | null; ic_dph?: string | null; krajina?: "SK" | "CZ" | null };

const ZOZNAMY_S_ICO = ["ds_dphs", "ds_iz_ran", "ds_dph_iban"] as const;

/**
 * IČO k slovenskému DIČ zo zoznamov FS (registrovaní pre DPH, index
 * spoľahlivosti, účty). Číta sa po jednom kľúči — verejné dáta, nikdy celý zoznam.
 */
async function icoPodlaDic(admin: SupabaseClient<any>, dic: string): Promise<string | null> {
  const { data: zoznamy } = await admin
    .from("fs_zoznamy")
    .select("zoznam, aktivna_verzia")
    .in("zoznam", ZOZNAMY_S_ICO as unknown as string[]);
  for (const kod of ZOZNAMY_S_ICO) {
    const v = (zoznamy ?? []).find((z: any) => z.zoznam === kod)?.aktivna_verzia;
    if (v == null) continue;
    const { data } = await admin
      .from("fs_zaznamy")
      .select("ico")
      .eq("zoznam", kod)
      .eq("verzia", v)
      .eq("dic", dic)
      .not("ico", "is", null)
      .limit(1);
    const ico = (data?.[0] as any)?.ico;
    if (ico) return String(ico);
  }
  return null;
}

export async function dohladajPartnera(
  ctx: { supabase: SupabaseClient<any>; userId: string },
  vstup: Vstup,
): Promise<DohladaniePartnera> {
  const { dicPartnera, icoNa8, vstupPartnera, normalizujIban } = await import("./fs-zoznamy");
  const prazdne: DohladaniePartnera["doplnky"] = { email: null, phone: null, iban: null, ucty: [] };
  const cislice = (v: string | null | undefined) => String(v ?? "").replace(/\D+/g, "");

  let ico = cislice(vstup.ico);
  if (!/^\d{6,8}$/.test(ico)) ico = "";
  const dicSk = dicPartnera(vstup.dic, vstup.ic_dph);
  const dicCz = /^CZ\d{8}$/i.test(String(vstup.dic ?? "").replace(/\s+/g, ""))
    ? cislice(vstup.dic)
    : "";
  if (!ico && dicCz) ico = dicCz;
  if (!ico && dicSk) {
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      ico = (await icoPodlaDic(supabaseAdmin as any, dicSk)) ?? "";
    } catch (e) {
      console.warn("[dohladanie-partnera] IČO podľa DIČ:", String((e as Error)?.message ?? e));
    }
  }

  let data: NormalizedCompany | null = null;
  let alternativa: NormalizedCompany | null = null;
  let zdroj: DohladaniePartnera["zdroj"] = null;
  let status: DohladaniePartnera["status"] = "not_found";
  let sprava: string | undefined;
  const doplnky = { ...prazdne };

  if (ico) {
    const { lookupCompanyByIco } = await import("./company-lookup.server");
    const krajina = vstup.krajina ?? (dicCz ? "CZ" : null);
    const res = await lookupCompanyByIco(ico, { supabase: ctx.supabase, userId: ctx.userId, krajina });
    if (res.status === "ok") {
      status = "ok";
      data = res.data;
      alternativa = res.alternativa ?? null;
      zdroj = res.zdroj;
      doplnky.email = res.kontakty?.email ?? null;
      doplnky.phone = res.kontakty?.phone ?? null;
      doplnky.iban = res.kontakty?.iban ?? null;
    } else if (res.status === "error") {
      status = "error";
      sprava = res.message;
    }
  }

  // Zverejnené účty platiteľa DPH (ds_dph_iban) — len slovenský subjekt.
  const jeCz = /^(CZ|ČESK|CESK)/i.test(String(data?.country ?? (dicCz ? "CZ" : "")));
  if (!jeCz) {
    const v = vstupPartnera("p", {
      ico: data?.ico ?? (ico || null),
      dic: data?.dic ?? vstup.dic ?? null,
      ic_dph: data?.ic_dph ?? vstup.ic_dph ?? null,
      krajina: "SK",
    });
    if (v) {
      try {
        const { data: fs, error } = await ctx.supabase.rpc("fs_partneri", { _p: [{ ...v, nazov: null }] });
        if (error) throw new Error(error.message);
        const ucty = (((fs as any)?.partneri?.[0]?.ucty ?? []) as string[])
          .map((u) => normalizujIban(u))
          .filter((u): u is string => Boolean(u));
        doplnky.ucty = ucty;
        // Účet z FS má prednosť pred kópiou vo FinState — tá môže byť staršia.
        if (ucty.length) doplnky.iban = doplnky.iban && ucty.includes(doplnky.iban) ? doplnky.iban : ucty[0];
      } catch (e) {
        console.warn("[dohladanie-partnera] zoznam FS:", String((e as Error)?.message ?? e));
      }
    }
  }

  return {
    status,
    data,
    alternativa,
    zdroj,
    doplnky,
    ...(sprava ? { sprava } : {}),
    // Aj keď register firmu nevrátil, IČO nájdené podľa DIČ sa do formulára hodí.
    icoZDic: ico && !cislice(vstup.ico) ? icoNa8(ico) : null,
  };
}
