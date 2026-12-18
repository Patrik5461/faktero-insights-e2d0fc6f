/**
 * Súčet neuhradených faktúr na Prehľade appky (zelená karta a riadok „po splatnosti").
 *
 * Meny sa nesčítavajú „koruna za euro". Kde to ide, súčet je v domácej mene
 * firmy — tým istým prepočtom (`total_eur` = suma v domácej mene kurzom
 * z faktúry) ako riadok čísel za mesiac (`cisla-mesiaca`), takže si karty
 * neprotirečia. Keď prepočet chýba (stará pamäť bez signálu, neznáma krajina
 * firmy), ostane súčet po menách.
 */
import { jeZapocitatelny, znamienkoDokladu } from "@/lib/faktero/faktury-sumy";
import { vDomacej } from "./cisla-mesiaca";

export type FakturaNaSucet = {
  type?: string | null;
  status?: string | null;
  deleted_at?: string | null;
  currency: string | null;
  total: number | string | null;
  /** Suma v domácej mene firmy (stĺpec sa volá `_eur` z čias, keď boli len slovenské firmy). */
  total_eur?: number | string | null;
};

export type SumaVMene = { mena: string; suma: number };

export type SucetPoMenach = {
  /** Súčet v domácej mene, `null` keď sa nedá spočítať presne. */
  vDomacej: number | null;
  /** Pôvodné sumy dokladov po menách — domáca mena prvá, potom podľa abecedy. */
  poMenach: SumaVMene[];
  /** Pôvodné sumy v cudzích menách — „z toho 95 916,80 €" pod súčtom v domácej. */
  cudzie: SumaVMene[];
};

const r2 = (n: number) => Math.round(n * 100) / 100;

/**
 * @param faktury už vybrané faktúry (napr. `jeOtvorena`); nezapočítateľné sa preskočia
 * @param domaca domáca mena firmy, `null` = nevieme (vtedy len po menách)
 */
export function sucetPoMenach(faktury: FakturaNaSucet[], domaca: string | null): SucetPoMenach {
  const mapa = new Map<string, number>();
  let spolu: number | null = domaca ? 0 : null;
  for (const f of faktury) {
    if (!jeZapocitatelny(f)) continue;
    const z = znamienkoDokladu(f.type, f.total);
    const mena = f.currency || domaca || "EUR";
    mapa.set(mena, (mapa.get(mena) ?? 0) + z * (Number(f.total ?? 0) || 0));
    if (spolu !== null && domaca) {
      const v = vDomacej(f.currency, domaca, f.total, f.total_eur);
      spolu = v === undefined ? null : spolu + z * v;
    }
  }
  const poMenach = [...mapa.entries()]
    .map(([mena, suma]) => ({ mena, suma: r2(suma) }))
    .sort((a, b) => (a.mena === domaca ? -1 : b.mena === domaca ? 1 : a.mena.localeCompare(b.mena)));
  return {
    vDomacej: spolu === null ? null : r2(spolu),
    poMenach,
    cudzie: poMenach.filter((m) => m.mena !== domaca),
  };
}

/**
 * Načítava sa ešte Prehľad (namiesto súčtu „—“)? Len kým chýbajú faktúry
 * alebo doklady, prípadne pamäť bez signálu nevie, či je aktuálna. Na domácu
 * menu firmy sa nečaká — kým nie je známa (alebo sa nedá zistiť), ukáže sa
 * súčet po menách (`sucetPoMenach(…, null)`).
 */
export function nacitavaPrehlad(v: {
  faktury: unknown[] | null;
  doklady: unknown[] | null;
  bezSiete?: { nezname?: boolean } | null;
}): boolean {
  return v.faktury === null || v.doklady === null || !!v.bezSiete?.nezname;
}
