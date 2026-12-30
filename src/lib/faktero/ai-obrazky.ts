/**
 * Obrázky vložené do okna Faktero AI (Ctrl+V, pretiahnutie, výber súboru).
 *
 * Prehliadač obrázok pred odoslaním zmenší a prevedie na JPEG (`ai-obrazky-klient.ts`),
 * takže na server chodí najviac `MAX_OBRAZKOV` × pár stoviek kB. Do histórie
 * rozhovoru (`ai_messages.metadata.obrazky`) sa ukladá len malá miniatúra —
 * celý obrázok dostane model a nikde sa neuchováva.
 */

export const MAX_OBRAZKOV = 5;
/** Strop pôvodného súboru, ktorý používateľ vloží. */
export const MAX_VELKOST_SUBORU = 10 * 1024 * 1024;
/** Dlhšia strana obrázka, ktorý ide modelu (Claude väčší aj tak zmenší). */
export const MAX_STRANA_PRE_MODEL = 1568;
/** Dlhšia strana miniatúry v histórii. */
export const MAX_STRANA_NAHLADU = 240;

/** Strop base64 jedného obrázka pre model na serveri (~3 MB dát). */
export const MAX_BASE64_PRE_MODEL = 4_000_000;
/** Strop miniatúry (data URL) uloženej v histórii. */
export const MAX_NAHLAD_DLZKA = 80_000;

const TYPY = /^image\/(png|jpe?g|webp|heic|heif)$/i;
const PRIPONY = /\.(png|jpe?g|webp|heic|heif)$/i;

/** Typy, ktoré model dostane — prehliadač všetko prevedie na JPEG. */
const TYPY_PRE_MODEL = /^image\/(jpeg|png|webp)$/i;

export type ObrazokPreAi = {
  /** Čistý base64 (bez `data:` predpony). */
  base64: string;
  mimeType: string;
  /** Miniatúra ako data URL (`data:image/jpeg;base64,…`). */
  nahlad: string;
};

/** Je súbor obrázok, ktorý berieme? HEIC z Windows/Chrome chodí často bez typu. */
export function jePovolenyObrazok(subor: { type?: string; name?: string }): boolean {
  const typ = subor.type ?? "";
  if (typ) return TYPY.test(typ);
  return PRIPONY.test(subor.name ?? "");
}

/**
 * Kontrola pred spracovaním v prehliadači. Vráti text chyby alebo null.
 * `uzVlozenych` — koľko obrázkov už čaká nad poľom.
 */
export function chybaSuboru(
  subor: { type?: string; name?: string; size: number },
  uzVlozenych: number,
): string | null {
  if (uzVlozenych >= MAX_OBRAZKOV) return `Naraz sa dá vložiť najviac ${MAX_OBRAZKOV} obrázkov.`;
  if (!jePovolenyObrazok(subor)) return "Vložiť sa dá len obrázok PNG, JPG, WEBP alebo HEIC.";
  if (subor.size > MAX_VELKOST_SUBORU) return "Obrázok je väčší ako 10 MB.";
  return null;
}

/**
 * Kontrola na serveri — nič, čo neprišlo z nášho prehliadača, k modelu nejde.
 * Vráti očistený zoznam alebo vyhodí chybu.
 */
export function overObrazkyServer(vstup: unknown): ObrazokPreAi[] {
  if (vstup == null) return [];
  if (!Array.isArray(vstup)) throw new Error("Neplatné obrázky.");
  if (vstup.length > MAX_OBRAZKOV)
    throw new Error(`Naraz sa dá poslať najviac ${MAX_OBRAZKOV} obrázkov.`);
  return vstup.map((o: any) => {
    const mimeType = String(o?.mimeType ?? "");
    const base64 = String(o?.base64 ?? "").replace(/\s+/g, "");
    const nahlad = String(o?.nahlad ?? "");
    if (!TYPY_PRE_MODEL.test(mimeType)) throw new Error("Nepodporovaný typ obrázka.");
    if (!base64 || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) throw new Error("Poškodený obrázok.");
    if (base64.length > MAX_BASE64_PRE_MODEL) throw new Error("Obrázok je príliš veľký.");
    if (
      nahlad.length > MAX_NAHLAD_DLZKA ||
      !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(nahlad)
    )
      throw new Error("Poškodený náhľad obrázka.");
    return { base64, mimeType: mimeType.toLowerCase(), nahlad };
  });
}

/** Miniatúry uložené pri správe v histórii (`ai_messages.metadata`). */
export function nahladyZMetadat(metadata: unknown): string[] {
  const o = (metadata as { obrazky?: unknown } | null)?.obrazky;
  if (!Array.isArray(o)) return [];
  return o.filter(
    (x): x is string => typeof x === "string" && /^data:image\/(jpeg|png|webp);base64,/.test(x),
  );
}

/** Otázka, keď používateľ pošle obrázok bez textu — v jazyku aplikácie. */
export function predvolenaOtazka(jazyk?: string | null): string {
  const j = String(jazyk ?? "").toLowerCase();
  if (j === "cs") return "Co je na obrázku?";
  if (j === "de") return "Was ist auf dem Bild?";
  return "Čo je na obrázku?";
}

/**
 * Celý reťazec poskytovateľov pri otázke s obrázkami musí stihnúť nginx (30 s,
 * potom požiadavku pretne). Claude 15 s, Gemini 10 s, OpenAI zvyšok — spolu < 27 s.
 */
export const LIMIT_OBRAZKY_CELKOM_MS = 25_000;
export const LIMIT_OBRAZKY_CLAUDE_MS = 15_000;
export const LIMIT_OBRAZKY_GEMINI_MS = 10_000;

/** Koľko času dostane ďalší krok: svoj limit, najviac však zvyšok do konca. */
export function zvysokLimitu(koniec: number, limitKroku: number, teraz = Date.now()): number {
  return Math.max(0, Math.min(limitKroku, koniec - teraz));
}
