/*
  Odpoveď na prijatú eFaktúru (FAK-689) — Schváliť / Odmietnuť s dôvodom /
  Označiť ako zaplatenú u dodávateľa. Odpoveď odchádza dodávateľovi cez
  Peppol ako obchodná odpoveď (Invoice Response, UNCL4343) cez ePošták:

    POST /api/v1/documents/{documentId}/respond   (Bearer + X-Firm-Id)
    { status: "AP" | "RE" | "PD", note?: string (max 500) }

  200 = odoslaná do Peppolu (`dispatchStatus: "sent"`), 202 = odoslanie
  zlyhalo a ePošták ju skúša znova sám (`dispatchStatus: "failed_queued"`).
  Po konečnom stave (AP/RE/PD) ePošták ďalšiu zmenu odmietne — preto
  Schváliť vie aj „len vo Fakteri“ (bez odoslania), aby sa neskôr dalo
  poslať Zaplatená.

  Príznak `purchase_invoices.efaktura_schvalenie`:
    - `caka`        — firma má zapnuté „Prijaté eFaktúry najprv schváliť“,
    - `schvalena`   — niekto ju schválil,
    - `odmietnuta`  — odmietnutá dodávateľovi.
  `caka` a `odmietnuta` blokujú zaúčtovanie (aj autopilot), export do
  účtovníctva a hromadný príkaz na úhradu.

  Čisté funkcie — testy v `odpoved-efaktury.test.ts`.
*/

export type StavOdpovede = "accepted" | "rejected" | "paid";
export type DorucenieOdpovede = "sent" | "queued" | "failed" | "neodoslane";
export type SchvalenieEfaktury = "caka" | "schvalena" | "odmietnuta";

export const STAVY_ODPOVEDE: readonly StavOdpovede[] = ["accepted", "rejected", "paid"];

/** Kód UNCL4343 pre `documents.respond` (firemné API ePoštáka `/api/v1`). */
export const KOD_ODPOVEDE: Record<StavOdpovede, "AP" | "RE" | "PD"> = {
  accepted: "AP",
  rejected: "RE",
  paid: "PD",
};

/** Limit poznámky v ePoštáku (`note`, max 500 znakov). */
export const MAX_DOVOD = 500;
export const MIN_DOVOD = 5;

/** Rýchle voľby dôvodu v okne Odmietnuť (posledná = vlastný text). */
export const RYCHLE_DOVODY = [
  "Tovar/služba nebola objednaná",
  "Nesprávna suma",
  "Nesprávne údaje odberateľa",
  "Duplicitná faktúra",
] as const;

export const DOVOD_EFAKTURA_CAKA = "eFaktúra čaká na schválenie — najprv ju schváľte";
export const DOVOD_EFAKTURA_ODMIETNUTA =
  "eFaktúra je odmietnutá dodávateľovi — nezaúčtuje sa, čakajte na dobropis";
export const NEDA_SA_ODMIETNUT =
  "Faktúra je už zaúčtovaná alebo odovzdaná do Pohody — odmietnuť ju už nejde. Požiadajte dodávateľa o dobropis.";
export const ZAPLATENA_LEN_UHRADENA =
  "Ako zaplatenú môžete dodávateľovi oznámiť len faktúru, ktorá je u vás uhradená.";

/** Normalizuje dôvod; pri odmietnutí je povinný (5–500 znakov). Vyhodí chybu. */
export function overDovod(stav: StavOdpovede, dovod: unknown): string | null {
  const d = typeof dovod === "string" ? dovod.replace(/\s+/g, " ").trim() : "";
  // Texty bez dosadzovania — prehliadač ich prekladá ako celok (MAX_DOVOD = 500, MIN_DOVOD = 5).
  if (d.length > MAX_DOVOD) throw new Error("Dôvod môže mať najviac 500 znakov.");
  if (stav === "rejected" && d.length < MIN_DOVOD)
    throw new Error("Napíšte dôvod odmietnutia (aspoň 5 znakov) — dodávateľ ho dostane.");
  return d || null;
}

/** Stabilný `Idempotency-Key` na doklad a stav — opakovanie nepošle druhú odpoveď. */
export function klucOdpovede(receivedId: string, stav: StavOdpovede): string {
  return `faktero-odpoved:${receivedId}:${stav}`;
}

/** Odpoveď už dodávateľovi odišla (alebo je vo fronte ePoštáka) — je konečná. */
export function jeOdoslana(o: { dorucenie?: string | null } | null | undefined): boolean {
  return o?.dorucenie === "sent" || o?.dorucenie === "queued";
}

/** Príznak, ktorý blokuje zaúčtovanie a export (`null` = neblokuje). */
export function blokEfaktury(
  row: { efaktura_schvalenie?: unknown } | null | undefined,
): "caka" | "odmietnuta" | null {
  const s = row?.efaktura_schvalenie;
  return s === "caka" || s === "odmietnuta" ? s : null;
}

/** Text prekážky pre zaúčtovanie/export (`null` = neblokuje). */
export function dovodBlokuEfaktury(
  row: { efaktura_schvalenie?: unknown } | null | undefined,
): string | null {
  const b = blokEfaktury(row);
  return b === "caka" ? DOVOD_EFAKTURA_CAKA : b === "odmietnuta" ? DOVOD_EFAKTURA_ODMIETNUTA : null;
}

/*
  Krátke texty pre rozhranie — tlačidlá Zaúčtovať a Odovzdať do Pohody sú pri
  blokovanej eFaktúre zakázané už v prehliadači (server ju odmietne aj tak).
*/
export const HINT_EFAKTURA_CAKA = "Najprv eFaktúru schváľte";
export const HINT_EFAKTURA_ODMIETNUTA = "eFaktúra je odmietnutá dodávateľovi — čakajte na dobropis";

/** Vysvetlenie zakázaného zaúčtovania/exportu (`null` = nič neblokuje). */
export function hintBlokuEfaktury(
  row: { efaktura_schvalenie?: unknown } | null | undefined,
): string | null {
  const b = blokEfaktury(row);
  return b === "caka" ? HINT_EFAKTURA_CAKA : b === "odmietnuta" ? HINT_EFAKTURA_ODMIETNUTA : null;
}

/**
 * Hromadná akcia nad vybranými prijatými faktúrami: koľko z nich blokuje
 * eFaktúra (čaká na schválenie / odmietnutá) a či ostane vôbec niečo.
 */
export function blokovaneEfakturou<T extends { efaktura_schvalenie?: unknown }>(
  riadky: readonly T[],
): { blokovane: T[]; povolene: T[]; caka: number; odmietnuta: number } {
  const blokovane: T[] = [];
  const povolene: T[] = [];
  let caka = 0;
  let odmietnuta = 0;
  for (const r of riadky) {
    const b = blokEfaktury(r);
    if (b) {
      blokovane.push(r);
      if (b === "caka") caka += 1;
      else odmietnuta += 1;
    } else povolene.push(r);
  }
  return { blokovane, povolene, caka, odmietnuta };
}

export const HROMADNE_PRESKOCI_EFAKTURY =
  "Preskočí sa {n}: eFaktúra čaká na schválenie alebo je odmietnutá dodávateľovi.";
export const HROMADNE_LEN_BLOKOVANE_EFAKTURY =
  "Vybrané faktúry sa nedajú zaúčtovať ani odovzdať ({n}): eFaktúra čaká na schválenie alebo je odmietnutá dodávateľovi.";

/** Text pre hromadnú akciu (kľúč `t()` s `{n}`), `null` = nič sa nepreskočí. */
export function popisPreskocenychEfaktur(v: {
  blokovane: readonly unknown[];
  povolene: readonly unknown[];
}): { kluc: string; n: number; vsetky: boolean } | null {
  const n = v.blokovane.length;
  if (!n) return null;
  const vsetky = v.povolene.length === 0;
  return { kluc: vsetky ? HROMADNE_LEN_BLOKOVANE_EFAKTURY : HROMADNE_PRESKOCI_EFAKTURY, n, vsetky };
}

/** Prijatá faktúra je zaúčtovaná/odovzdaná/zamknutá — odmietnutie už nedáva zmysel. */
export function jeUzZauctovana(
  p: { zauctovane_at?: unknown; exported_at?: unknown; locked_at?: unknown } | null | undefined,
): boolean {
  return Boolean(p?.zauctovane_at || p?.exported_at || p?.locked_at);
}

/**
 * Či sa smie odoslať odpoveď `nova`, keď už existuje `stara`. Vráti text
 * chyby alebo `null`. Rovnaký stav, ktorý už odišiel, je opakovanie (idempotentné
 * — volajúci vráti uložený výsledok bez volania ePoštáka).
 */
export function prekazkaZmeny(
  stara: { stav?: string | null; dorucenie?: string | null } | null | undefined,
  nova: StavOdpovede,
): string | null {
  if (!stara || !jeOdoslana(stara)) return null;
  if (stara.stav === nova) return null;
  return stara.stav === "rejected"
    ? "Dodávateľovi už odišlo odmietnutie — sieť Peppol ďalšiu zmenu nedovolí."
    : stara.stav === "paid"
      ? "Dodávateľovi už odišla odpoveď „Zaplatená“ — sieť Peppol ďalšiu zmenu nedovolí."
      : "Dodávateľovi už odišlo schválenie — sieť Peppol ďalšiu zmenu nedovolí.";
}

export const NAZOV_STAVU: Record<StavOdpovede, string> = {
  accepted: "Schválená",
  rejected: "Odmietnutá",
  paid: "Zaplatená",
};

export const NAZOV_DORUCENIA: Record<DorucenieOdpovede, string> = {
  sent: "odoslané dodávateľovi",
  queued: "vo fronte — ePošták ju odošle sám",
  failed: "neodoslané — chyba",
  neodoslane: "len vo Fakteri (dodávateľovi neodoslané)",
};

/** Príznak na prijatej faktúre po odpovedi (`undefined` = nemeniť). */
export function schvalenieZOdpovede(
  stav: StavOdpovede,
  doteraz: unknown,
): SchvalenieEfaktury | undefined {
  if (stav === "rejected") return "odmietnuta";
  if (stav === "accepted") return "schvalena";
  // Zaplatená: čakajúca sa tým schvaľuje, inak sa nič nemení.
  return doteraz === "caka" ? "schvalena" : undefined;
}

/**
 * Príznak pre novo zaevidovanú prijatú faktúru: podľa odpovede, ktorá už
 * existuje (odmietnutá ešte v zozname eFaktúr), inak podľa nastavenia firmy.
 */
export function schvaleniePriZaevidovani(
  odpoved: { stav?: string | null } | null | undefined,
  schvalit: boolean,
): SchvalenieEfaktury | null {
  if (odpoved?.stav === "rejected") return "odmietnuta";
  if (odpoved?.stav === "accepted" || odpoved?.stav === "paid") return "schvalena";
  return schvalit ? "caka" : null;
}

/** Výsledok `respond` z ePoštáka → doručenie. */
export function dorucenieZOdpovede(
  r: { dispatchStatus?: unknown; peppolMessageId?: unknown } | null | undefined,
): "sent" | "queued" {
  if (r?.dispatchStatus === "sent") return "sent";
  if (r?.dispatchStatus === "failed_queued") return "queued";
  // Bez `dispatchStatus` rozhodne id správy v Peppole.
  return r?.peppolMessageId ? "sent" : "queued";
}
