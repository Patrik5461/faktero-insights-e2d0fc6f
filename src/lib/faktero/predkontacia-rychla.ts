/*
  Rýchle pridanie predkontácie priamo z výberu pri doklade („+ Pridať
  predkontáciu“) — keď ju účtovníčka v číselníku ešte nemá.

  Čisté funkcie bez Reactu: čo z napísaného textu predvyplniť a do ktorej
  agendy Pohody novú predkontáciu zaradiť.
*/

import { AGENDY } from "./predkontacie";

export type PredvyplnenieZTextu = { popis: string; ucet_md: string; ucet_d: string };

/**
 * Napísaný text vo výbere → polia novej predkontácie. Dva účty
 * („518000 321000“, „518/321“, „518 / 321“, „518-321“) idú do MD a D,
 * čokoľvek iné do názvu (popisu). Kód sa nevymýšľa — musí sedieť s Pohodou.
 */
export function predvyplnZTextu(text: string | null | undefined): PredvyplnenieZTextu {
  const s = String(text ?? "").trim();
  const m = /^(\d{3,6})\s*(?:[/\-–,;]|\s)\s*(\d{3,6})$/.exec(s);
  if (m) return { popis: "", ucet_md: m[1], ucet_d: m[2] };
  return { popis: s.slice(0, 200), ucet_md: "", ucet_d: "" };
}

/** Agenda novej predkontácie — len známa agenda Pohody, inak prázdne („všetky“). */
export function agendaNovej(agenda: string | null | undefined): string {
  const a = String(agenda ?? "").trim();
  return AGENDY.some((x) => x.kod === a) ? a : "";
}

/**
 * Ponuka doplnená o predkontácie, ktoré človek práve pridal — ukážu sa hneď,
 * hoci ponuka (načítaná pri otvorení dokladu) o nich ešte nevie. Kód, ktorý
 * ponuka už má z číselníka, sa nezdvojí; kód „mimo číselníka“ nahradí.
 */
export function spojSNovymi<T extends { kod: string; mimoCiselnika?: boolean }>(
  moznosti: T[],
  nove: T[],
): T[] {
  if (!nove.length) return moznosti;
  const zCiselnika = new Set(moznosti.filter((m) => !m.mimoCiselnika).map((m) => m.kod));
  const pridat = nove.filter((n) => !zCiselnika.has(n.kod));
  if (!pridat.length) return moznosti;
  const noveKody = new Set(pridat.map((n) => n.kod));
  return [...pridat, ...moznosti.filter((m) => !noveKody.has(m.kod))];
}
