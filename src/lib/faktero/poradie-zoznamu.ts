/*
  Poradie zoznamu, z ktorého sa otvoril detail dokladu — šípky ‹ › v detaile
  (Timotea 15. 12.: „nech sa dá normálne presúvať medzi dokladmi“) idú po
  dokladoch tak, ako ich človek videl: s filtrami, hľadaním a zoradením
  zoznamu, aj cez hranicu strany.

  Zoznam po každom načítaní zapíše id všetkých riadkov filtra v poradí
  (sessionStorage — patrí k jednej karte prehliadača, do databázy nie).
  Detail, ktorého doklad v uloženom poradí nie je (otvorený z Prehľadu, banky,
  odkazu…), použije náhradné poradie podľa uloženia (`DokladPoradie`).
  Úložisko môže zlyhať (súkromné okno) — všetko v try/catch.
*/

/** Agenda = detail, do ktorého zoznam otvára (vydané, prijaté, bločky). */
export type AgendaPoradia = "faktury" | "prijate" | "doklady";

type Uloziste = Pick<Storage, "getItem" | "setItem">;

/** Viac id sa neukladá — zoznamy majú pár tisíc dokladov najviac. */
export const MAX_PORADIA = 10000;

export function klucPoradia(agenda: AgendaPoradia, companyId: string | null | undefined): string {
  return `faktero:poradie-zoznamu:${agenda}:${companyId || "-"}`;
}

function uloziste(u?: Uloziste | null): Uloziste | null {
  if (u !== undefined) return u;
  try {
    return typeof window !== "undefined" ? window.sessionStorage : null;
  } catch {
    return null;
  }
}

/** Zapíše poradie zoznamu (id v poradí riadkov, všetky strany). */
export function ulozPoradieZoznamu(
  agenda: AgendaPoradia,
  companyId: string | null | undefined,
  ids: readonly string[],
  u?: Uloziste | null,
): void {
  const s = uloziste(u);
  if (!s || !companyId) return;
  try {
    s.setItem(klucPoradia(agenda, companyId), JSON.stringify(ids.slice(0, MAX_PORADIA)));
  } catch {
    /* plné či zablokované úložisko — šípky použijú náhradné poradie */
  }
}

export function nacitajPoradieZoznamu(
  agenda: AgendaPoradia,
  companyId: string | null | undefined,
  u?: Uloziste | null,
): string[] | null {
  const s = uloziste(u);
  if (!s || !companyId) return null;
  try {
    const v = s.getItem(klucPoradia(agenda, companyId));
    if (!v) return null;
    const p = JSON.parse(v);
    return Array.isArray(p) ? p.filter((x): x is string => typeof x === "string") : null;
  } catch {
    return null;
  }
}

export type Susedia = { predosly: string | null; dalsi: string | null };

/**
 * Susedia dokladu v uloženom poradí; null = doklad v ňom nie je (detail
 * neotvoril tento zoznam) a treba náhradné poradie.
 */
export function susediaVPoradi(poradie: readonly string[] | null, id: string): Susedia | null {
  if (!poradie) return null;
  const i = poradie.indexOf(id);
  if (i < 0) return null;
  return { predosly: poradie[i - 1] ?? null, dalsi: poradie[i + 1] ?? null };
}
