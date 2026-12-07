/*
  Triedenie zoznamov dokladov kliknutím na hlavičku stĺpca (FAK-690).

  Jeden stav pre hlavičky aj rozbaľovací výber „Zoradenie“: `?sort=stlpec:asc`
  v adrese (`useListFilters`). Kľúč stĺpca je meno stĺpca v databáze — rovnaké,
  aké už používali možnosti rozbaľovacieho výberu, takže staré odkazy platia.

  Dva druhy zoznamov:
  - stránkované v databáze (`usePagedList` — vydané faktúry, zálohové, ponuky,
    opakované): poradie ide do dotazu (`poradieDotazu`), inak by sa zoradila
    len načítaná strana;
  - načítané celé po tisícke (`vsetkyRiadky…` + `useStrankovanie`): zoradí sa
    celý načítaný zoznam (`zoradRiadky`) a až potom sa krája na strany — platí
    teda pre všetky strany a prekliknutie hlavičky netiahne tisíce riadkov znova.

  Prázdne hodnoty (faktúra bez dátumu dodania, bloček bez čísla) sú vždy na
  konci, v oboch smeroch.
*/

export type Zoradenie = { column: string; ascending?: boolean };
export type HodnotaTriedenia = string | number | null | undefined;

export type DefStlpcaTriedenia<T = any> = {
  /**
   * Ďalšie stĺpce databázy, podľa ktorých sa dotriedi v tom istom smere
   * (napr. odberateľ → potom dátum vystavenia).
   */
  aj?: string[];
  /** Hodnota pre triedenie v prehliadači; predvolene `riadok[kluc]`. */
  hodnota?: (r: T) => HodnotaTriedenia;
};

/** Stĺpec v adrese → ako sa podľa neho triedi. Čo tu nie je, nie je triediteľné. */
export type MapaTriedenia<T = any> = Record<string, DefStlpcaTriedenia<T>>;

export type SmerTriedenia = "asc" | "desc";

/**
 * Stav stĺpca v hlavičke: aktívne zoradenie je to z adresy, a keď tam nič nie
 * je, predvolené zoradenie zoznamu.
 */
export function stavStlpca(
  aktualne: Zoradenie | null | undefined,
  stlpec: string,
): SmerTriedenia | null {
  if (!aktualne || aktualne.column !== stlpec) return null;
  return aktualne.ascending ? "asc" : "desc";
}

/**
 * Čo spraví klik na hlavičku: neaktívny stĺpec → vzostupne, vzostupne →
 * zostupne, zostupne → späť na predvolené (`null` = parameter z adresy preč).
 * Ak je stĺpec sám predvolený, tretí klik by nič nezmenil — prepne teda
 * znova na vzostupne.
 */
export function dalsieZoradenie(
  aktualne: Zoradenie | null | undefined,
  stlpec: string,
  predvolene: Zoradenie | null | undefined,
): Zoradenie | null {
  const stav = stavStlpca(aktualne, stlpec);
  if (stav === null) return { column: stlpec, ascending: true };
  if (stav === "asc") return { column: stlpec, ascending: false };
  if (predvolene && predvolene.column === stlpec) return { column: stlpec, ascending: true };
  return null;
}

export type PoradieDotazu = { column: string; ascending: boolean; nullsFirst: false };

/**
 * Poradie pre Supabase dotaz: zvolený stĺpec (+ jeho `aj`), potom stabilné
 * dotriedenie, aby sa riadky s rovnakou hodnotou neprehadzovali medzi
 * stranami (`created_at` zostupne a nakoniec `id`).
 */
export function poradieDotazu(
  z: Zoradenie,
  mapa?: MapaTriedenia,
  dotriedenie: { column: string; ascending: boolean }[] = [
    { column: "created_at", ascending: false },
    { column: "id", ascending: true },
  ],
): PoradieDotazu[] {
  const smer = !!z.ascending;
  const out: PoradieDotazu[] = [{ column: z.column, ascending: smer, nullsFirst: false }];
  for (const c of mapa?.[z.column]?.aj ?? []) out.push({ column: c, ascending: smer, nullsFirst: false });
  for (const d of dotriedenie) {
    if (out.some((o) => o.column === d.column)) continue;
    out.push({ column: d.column, ascending: d.ascending, nullsFirst: false });
  }
  return out;
}

/** Použije `poradieDotazu` na Supabase dotaz. */
export function zoradDotaz<Q extends { order: (c: string, o: any) => Q }>(
  q: Q,
  z: Zoradenie,
  mapa?: MapaTriedenia,
  dotriedenie?: { column: string; ascending: boolean }[],
): Q {
  let d = q;
  for (const p of poradieDotazu(z, mapa, dotriedenie)) {
    d = d.order(p.column, { ascending: p.ascending, nullsFirst: p.nullsFirst });
  }
  return d;
}

const prazdna = (v: HodnotaTriedenia) => v == null || v === "" || (typeof v === "number" && Number.isNaN(v));

/** Porovnanie dvoch hodnôt: čísla ako čísla, text podľa slovenskej abecedy s prirodzenými číslami. */
export function porovnajHodnoty(x: HodnotaTriedenia, y: HodnotaTriedenia): number {
  if (typeof x === "number" && typeof y === "number") return x - y;
  return String(x).localeCompare(String(y), "sk", { numeric: true, sensitivity: "base" });
}

/**
 * Zoradí celý načítaný zoznam. Bez zoradenia v adrese, alebo podľa stĺpca,
 * ktorý mapa nepozná, vráti riadky v poradí z databázy.
 */
export function zoradRiadky<T>(
  riadky: T[],
  z: Zoradenie | null | undefined,
  mapa: MapaTriedenia<T>,
): T[] {
  if (!z) return riadky;
  const def = mapa[z.column];
  if (!def) return riadky;
  const hodnota = def.hodnota ?? ((r: T) => (r as any)?.[z.column] as HodnotaTriedenia);
  const smer = z.ascending ? 1 : -1;
  const s = riadky.map((r, i) => ({ r, i, h: hodnota(r) }));
  s.sort((a, b) => {
    const pa = prazdna(a.h);
    const pb = prazdna(b.h);
    if (pa || pb) return pa === pb ? a.i - b.i : pa ? 1 : -1;
    const v = porovnajHodnoty(a.h, b.h);
    return v ? v * smer : a.i - b.i;
  });
  return s.map((x) => x.r);
}

/** Číselná hodnota sumy (`numeric` príde z PostgREST ako číslo aj reťazec). */
export const cisloAleboNic = (v: unknown): number | null => {
  if (v == null || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
