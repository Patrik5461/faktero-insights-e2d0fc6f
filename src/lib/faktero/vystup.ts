/**
 * Odoslanie dokladov po skončení predplatného (Tony + Patrik 16. 12. 2026).
 *
 * Zapisovať aj sťahovať (PDF, ISDOC, XML, ZIP, exporty) sa dá ďalej, ale
 * odoslať nie: e-mail odberateľovi, eFaktúra, upomienky, žiadosť o
 * schválenie, odovzdanie mailom, zdieľanie z appky a verejný odkaz. Server to
 * stráži cez `assertOdoslaniePovolene` (active-check.server.ts); tento súbor
 * nesie len spoločné texty a čistú logiku, ktorú smie použiť aj prehliadač a
 * appka. (Názov „výstup“ ostáva z DB druhu 'vystup' = odoslanie.)
 */

/** Rovnaké znenie ako `PlanInactiveError` v active-check.server.ts. */
export const VYSTUP_HLASKA =
  "Predplatné firmy skončilo — doklady môžete ďalej vystavovať, upravovať a sťahovať, ale odoslať ich pôjde až po obnovení predplatného.";

/** Verejný odkaz odberateľa — neutrálne, bez zmienky o predplatnom. */
export const DOKLAD_NEDOSTUPNY = "Doklad momentálne nie je dostupný. Kontaktujte vystaviteľa.";

/** Kód chyby v API (HTTP 402), rovnaký ako pri `invoices/{id}/send`. */
export const VYSTUP_KOD_API = "plan_inactive";

/** Je chyba zo servera práve zákaz odoslania? (aby UI ukázalo zrozumiteľnú hlášku) */
export function jeChybaVystupu(e: unknown): boolean {
  if (!e) return false;
  const any = e as { code?: unknown; message?: unknown; error?: unknown };
  if (any.code === VYSTUP_KOD_API || any.error === VYSTUP_KOD_API) return true;
  const sprava = typeof any.message === "string" ? any.message : typeof e === "string" ? e : "";
  return sprava.includes("Predplatné firmy skončilo");
}

export type StavVystupu = {
  /** Smie sa doklad odoslať? (stiahnuť sa smie vždy) */
  povoleny: boolean;
  /** Vysvetlenie do tooltipu / hlášky, keď povolený nie je. */
  dovod: string | undefined;
};

/**
 * Stav z odpovede servera. Kým sa nevie (načítava sa, chyba siete, bez firmy),
 * tlačidlá ostanú zapnuté — server odoslanie aj tak odmietne a UI by inak
 * zbytočne blikalo vypnutými tlačidlami.
 */
export function stavVystupu(odpoved: { povoleny?: boolean } | null | undefined): StavVystupu {
  const povoleny = odpoved?.povoleny !== false;
  return { povoleny, dovod: povoleny ? undefined : VYSTUP_HLASKA };
}
