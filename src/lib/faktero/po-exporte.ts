/**
 * Doklady po exporte do účtovníctva (Timotea, schválené Patrikom 8. 12. 2026).
 *
 * Pri filtri „Neexportované“ doklady po exporte hneď zmizli a nedalo sa
 * skontrolovať, čo odišlo. Teraz ostanú v zozname so štítkom „Exportované
 * teraz“, kým ich používateľ neprejde: fajka v riadku alebo otvorenie detailu
 * ich označí ako skontrolované, „Skryť skontrolované“ ich zo zoznamu odstráni.
 * Znova vybrať na export sa nedajú (ochrana pred dvojitým exportom).
 *
 * Tu je len logika bez Reactu a databázy (testy v po-exporte.test.ts).
 */

/** Agenda zoznamu — rovnaké hodnoty ako `druh` v tabuľke `exporty_na_kontrolu`. */
export type DruhPoExporte = "vystavena" | "prijata" | "doklad";

export type PolozkaPoExporte = {
  id: string;
  /** Čas exportu (ISO) — `exported_at` dokladu. */
  kedy: string;
  skontrolovane: boolean;
};

/**
 * Ktoré z odoslaných dokladov sa exportom naozaj označili: `exported_at`
 * po exporte je nastavený a líši sa od stavu pred exportom. Vynechané
 * (koncept, storno, už odovzdané, čaká na schválenie…) sa nezmenia.
 */
export function noveExportovane(
  odoslane: readonly string[],
  predtym: ReadonlyMap<string, string | null | undefined>,
  poExporte: readonly { id: string; exported_at: string | null }[],
): { id: string; kedy: string }[] {
  const poslane = new Set(odoslane);
  const out: { id: string; kedy: string }[] = [];
  for (const r of poExporte) {
    if (!poslane.has(r.id) || !r.exported_at) continue;
    if ((predtym.get(r.id) ?? null) === r.exported_at) continue;
    out.push({ id: r.id, kedy: r.exported_at });
  }
  return out;
}

/** Pridá nový export k doterajšiemu — znova exportovaný doklad sa ráta odznova. */
export function pridajExportovane(
  stav: readonly PolozkaPoExporte[],
  nove: readonly { id: string; kedy: string }[],
): PolozkaPoExporte[] {
  if (!nove.length) return [...stav];
  const noveIds = new Set(nove.map((n) => n.id));
  return [
    ...stav.filter((p) => !noveIds.has(p.id)),
    ...nove.map((n) => ({ id: n.id, kedy: n.kedy, skontrolovane: false })),
  ];
}

export function oznacSkontrolovane(
  stav: readonly PolozkaPoExporte[],
  id: string,
  skontrolovane = true,
): PolozkaPoExporte[] {
  return stav.map((p) => (p.id === id ? { ...p, skontrolovane } : p));
}

/** „Skryť skontrolované“ — v zozname ostanú len tie, ktoré ešte nikto neprešiel. */
export function skrySkontrolovane(stav: readonly PolozkaPoExporte[]): PolozkaPoExporte[] {
  return stav.filter((p) => !p.skontrolovane);
}

/** Súhrn nad zoznamom: „Exportovaných 12 dokladov — skontrolované 5 z 12“. */
export function suhrnPoExporte(stav: readonly PolozkaPoExporte[]) {
  const skontrolovane = stav.filter((p) => p.skontrolovane).length;
  return { pocet: stav.length, skontrolovane, vsetkySkontrolovane: stav.length > 0 && skontrolovane === stav.length };
}

/** Do `.in("id", …)` v adrese sa zmestí len obmedzený počet UUID. */
export const MAX_ID_VO_FILTRI = 100;

/**
 * Podmienka PostgREST `.or()` pre filter „Neexportované“, ktorá v zozname
 * nechá aj práve exportované doklady. Pri veľkom exporte (stovky id by
 * pretiahli adresu) sa vezmú všetky odovzdané od najstaršieho exportu
 * a prebytočné odfiltruje `ostavaVZozname` v prehliadači. Bez exportu `null`.
 */
export function orNeexportovanych(stav: readonly PolozkaPoExporte[]): string | null {
  if (!stav.length) return null;
  if (stav.length <= MAX_ID_VO_FILTRI) return `exported_at.is.null,id.in.(${stav.map((p) => p.id).join(",")})`;
  const najstarsi = stav.reduce((m, p) => (p.kedy < m ? p.kedy : m), stav[0].kedy);
  return `exported_at.is.null,exported_at.gte."${najstarsi}"`;
}

/**
 * Či riadok zo servera patrí do zoznamu pri filtri „Neexportované“:
 * neodovzdaný áno, odovzdaný len vtedy, keď je medzi práve exportovanými.
 * Pri inom filtri databáza vyberá sama, tak ostáva všetko.
 */
export function ostavaVZozname(
  r: { id: string; exported_at?: string | null },
  stav: readonly PolozkaPoExporte[],
  filterExportu: string,
): boolean {
  if (filterExportu !== "nie" || !r.exported_at) return true;
  return stav.some((p) => p.id === r.id);
}

/** Práve exportovaný doklad, ktorý je v Pohode — výber na ďalší export je pre neho vypnutý. */
export function zamknutyVyber(
  r: { id: string; exported_at?: string | null },
  stav: readonly PolozkaPoExporte[],
): boolean {
  return !!r.exported_at && stav.some((p) => p.id === r.id);
}

/** Z výberu vyhodí práve exportované (napr. po „Vybrať všetko“). */
export function bezPraveExportovanych<T extends { id: string; exported_at?: string | null }>(
  riadky: readonly T[],
  stav: readonly PolozkaPoExporte[],
): T[] {
  if (!stav.length) return [...riadky];
  return riadky.filter((r) => !zamknutyVyber(r, stav));
}

/** Kľúč v prehliadači, keď tabuľka na serveri ešte nie je (migrácia neaplikovaná). */
export function klucLokalne(userId: string, companyId: string, druh: DruhPoExporte) {
  return `faktero:po-exporte:${userId}:${companyId}:${druh}`;
}

/** Bezpečné čítanie uloženého stavu (poškodené dáta = prázdny stav). */
export function nacitajLokalne(text: string | null | undefined): PolozkaPoExporte[] {
  if (!text) return [];
  try {
    const d = JSON.parse(text);
    if (!Array.isArray(d)) return [];
    return d
      .filter((p) => p && typeof p.id === "string" && typeof p.kedy === "string")
      .map((p) => ({ id: p.id, kedy: p.kedy, skontrolovane: !!p.skontrolovane }));
  } catch {
    return [];
  }
}
