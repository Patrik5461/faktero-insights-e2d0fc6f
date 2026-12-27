/*
  Hľadanie v hlavičke — dotazy do databázy klientom prihláseného (RLS).

  Každá skupina je jeden dotaz s `or` podmienkami, limitom a presným počtom;
  bežia súbežne. Skupiny, ktoré človek s vlastným prístupom nevidí, sa vôbec
  nepýtajú. Chyba jednej skupiny (napr. RLS) ostatné nezhodí — skupina je
  prázdna.
*/
import {
  DEF_SKUPIN,
  NACITAT_NA_SKUPINU,
  MIN_DLZKA,
  filterSkupiny,
  mapujRiadok,
  rozoberDotaz,
  skupinyPreClena,
  zoskupVysledky,
  type SkupinaHladania,
  type SkupinaVysledkov,
} from "./globalne-hladanie";
import { normalizuj } from "./hladanie-text";
import { dotazPripustaPreklep, hladajTolerantne, poliaFirmy } from "./hladanie-tolerantne";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Klient = any;

export type VysledokGlobalnehoHladania = {
  dotaz: string;
  skupiny: SkupinaVysledkov[];
  /** Skupiny, v ktorých sa hľadalo (bez tých, ktoré človek nevidí). */
  prehladane: SkupinaHladania[];
};

/** Rola a oprávnenia prihláseného v danej firme; null = nie je členom. */
export async function clenstvo(
  sb: Klient,
  companyId: string,
  userId: string,
): Promise<{ rola: string; opravnenia: Record<string, unknown> } | null> {
  const { data } = await sb
    .from("company_users")
    .select("role, permissions")
    .eq("company_id", companyId)
    .eq("user_id", userId)
    .maybeSingle();
  if (!data) return null;
  return { rola: String(data.role), opravnenia: (data.permissions ?? {}) as Record<string, unknown> };
}

export async function hladajSkupinu(
  sb: Klient,
  companyId: string,
  s: SkupinaHladania,
  filter: string,
): Promise<{ pocet: number; riadky: Record<string, unknown>[] }> {
  const d = DEF_SKUPIN[s];
  let q = sb.from(d.tabulka).select(d.stlpce, { count: "exact" }).eq("company_id", companyId);
  if (d.kos) q = q.is("deleted_at", null);
  q = q.or(filter);
  const { data, error, count } = await q
    .order(d.poradie.stlpec, { ascending: !!d.poradie.vzostupne, nullsFirst: false })
    .order("id", { ascending: true })
    .limit(NACITAT_NA_SKUPINU);
  if (error) {
    console.warn(`[globalne-hladanie] ${s}: ${error.message}`);
    return { pocet: 0, riadky: [] };
  }
  return { pocet: count ?? (data ?? []).length, riadky: data ?? [] };
}

/** Najviac toľko kontaktov sa pri hľadaní s preklepom načíta. */
const KONTAKTY_S_PREKLEPOM_MAX = 2000;

/**
 * Kontakty s preklepom („paler“ → PALIERA) — len keď nenašla nič žiadna
 * skupina (`hladajGlobalne`). Firma má najviac pár stoviek kontaktov, takže sa načítajú (klientom
 * prihláseného, RLS platí) a porovnajú v `hladanie-tolerantne.ts`. Rozšírenie
 * pg_trgm netreba; pri chybe ostane skupina prázdna ako doteraz.
 */
export async function kontaktySPreklepom(
  sb: Klient,
  companyId: string,
  dotaz: string,
): Promise<{ pocet: number; riadky: Record<string, unknown>[] }> {
  if (!dotazPripustaPreklep(dotaz)) return { pocet: 0, riadky: [] };
  try {
    // Najviac dve strany (2 000 kontaktov) — firma ich má pár stoviek.
    const vsetky: Record<string, any>[] = [];
    for (let od = 0; od < KONTAKTY_S_PREKLEPOM_MAX; od += 1000) {
      const { data, error } = await sb
        .from("customers")
        .select(`${DEF_SKUPIN.kontakty.stlpce}, dic, ic_dph`)
        .eq("company_id", companyId)
        .is("deleted_at", null)
        // Rovnaké poradie ako skupina kontaktov (podľa názvu), id drží stránky stabilné.
        .order("name", { ascending: true })
        .order("id", { ascending: true })
        .range(od, Math.min(od + 999, KONTAKTY_S_PREKLEPOM_MAX - 1));
      if (error) throw new Error(error.message);
      vsetky.push(...(data ?? []));
      if ((data ?? []).length < 1000) break;
    }
    const najdene = hladajTolerantne(vsetky, dotaz, poliaFirmy);
    return { pocet: najdene.length, riadky: najdene.slice(0, NACITAT_NA_SKUPINU) };
  } catch (e) {
    console.warn(`[globalne-hladanie] kontakty s preklepom: ${(e as Error).message}`);
    return { pocet: 0, riadky: [] };
  }
}

export async function hladajGlobalne(
  sb: Klient,
  p: { companyId: string; userId: string; dotaz: string; dnes: string },
): Promise<VysledokGlobalnehoHladania> {
  const clen = await clenstvo(sb, p.companyId, p.userId);
  if (!clen) throw new Error("K tejto firme nemáte prístup.");
  const rozbor = rozoberDotaz(p.dotaz);
  const prehladane = skupinyPreClena(clen.rola, clen.opravnenia);
  if (normalizuj(rozbor.text).replace(/ /g, "").length < MIN_DLZKA && rozbor.suma == null)
    return { dotaz: rozbor.text, skupiny: [], prehladane };
  const vysledky = await Promise.all(
    prehladane.map(async (s) => {
      const filter = filterSkupiny(s, rozbor);
      if (!filter) return { skupina: s, pocet: 0, riadky: [] };
      const { pocet, riadky } = await hladajSkupinu(sb, p.companyId, s, filter);
      return { skupina: s, pocet, riadky: riadky.map((r) => mapujRiadok(s, r, p.dnes)) };
    }),
  );
  /*
    Kontakty s preklepom („paler“ → PALIERA) — len keď nič nenašla žiadna
    skupina a dotaz je len meno: nie e-mail, suma, číslo či IČO.
  */
  const nicNenaslo = vysledky.every((v) => !v.riadky.length);
  if (
    nicNenaslo &&
    prehladane.includes("kontakty") &&
    rozbor.nazov &&
    !rozbor.email &&
    rozbor.suma == null &&
    !rozbor.cifry &&
    !rozbor.icDph &&
    !rozbor.iban
  ) {
    const k = await kontaktySPreklepom(sb, p.companyId, rozbor.text);
    if (k.riadky.length) {
      const g = vysledky.find((v) => v.skupina === "kontakty");
      const riadky = k.riadky.map((r) => mapujRiadok("kontakty", r, p.dnes));
      if (g) Object.assign(g, { pocet: k.pocet, riadky });
    }
  }
  return { dotaz: rozbor.text, skupiny: zoskupVysledky(vysledky, rozbor.text), prehladane };
}
