/*
  Spoločné pomôcky na kreslenie dokladov v PDF (pdf-lib) — sumy, ceny,
  zalamovanie textu, farby. Používa ich základný generátor
  (`pdf-generator.server.ts`) aj vzory s vlastným rozložením
  (`pdf-vzory.server.ts`).
*/
import { rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { localeDokladu, type JazykDokladu } from "./faktura-jazyk";
import { RobotoRegularBase64 } from "./fonts/Roboto-Regular";
import { RobotoBoldBase64 } from "./fonts/Roboto-Bold";

export function b64ToBytes(b64: string): Uint8Array {
  const bin =
    typeof atob === "function" ? atob(b64) : Buffer.from(b64, "base64").toString("binary");
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** "#0F7A4D" | "0F7A4D" -> pdf-lib rgb(); null on invalid input. */
export function hexToRgb(hex?: string | null) {
  if (!hex) return null;
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex).trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}

export function darken(c: ReturnType<typeof rgb>, amount = 0.25) {
  const k = 1 - amount;
  return rgb(c.red * k, c.green * k, c.blue * k);
}

/** Farba zmiešaná s bielou — `podiel` 0,9 = 90 % bielej (jemný podklad). */
export function zosvetli(c: ReturnType<typeof rgb>, podiel = 0.9) {
  return rgb(
    c.red + (1 - c.red) * podiel,
    c.green + (1 - c.green) * podiel,
    c.blue + (1 - c.blue) * podiel,
  );
}

/**
 * Suma na doklade v jazyku dokladu.
 *
 * Nemec číta „1.234,56", Angličan „1,234.56" — s jedným formátom by si jeden
 * z nich prečítal sumu o tri rády vedľa. Oddeľovač tisícov je pevná medzera,
 * aby sa číslo nikdy nezlomilo na dva riadky.
 */
export function sumaVJazyku(n: number, currency = "EUR", jazyk: JazykDokladu = "sk") {
  const v = Number.isFinite(n) ? n : 0;
  const cislo = new Intl.NumberFormat(localeDokladu(jazyk), {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
    .format(Math.abs(v))
    .replace(/\u202F|\s/g, "\u00A0");
  return `${v < 0 ? "-" : ""}${cislo}\u00A0${currency}`;
}

/**
 * Jednotková cena na doklade.
 *
 * Suma sa zaokrúhľuje na centy, jednotková cena nie — kto predáva po kusoch za
 * zlomky centa, má v cenníku päť desatinných miest a na faktúre by potom
 * „0,13 × 1 000 = 125,00" vyzeralo ako chyba v počítaní. Zobrazia sa len
 * miesta, ktoré cena naozaj má.
 */
export function cenaVJazyku(n: number, currency = "EUR", jazyk: JazykDokladu = "sk", mnozstvo?: number) {
  const v0 = Number.isFinite(n) ? n : 0;
  /*
    Zvyšok po spätnom výpočte zo sumy s DPH (246 / 1,23 = 200,00001) nie je
    cena v zlomkoch centa — od celých centov sa líši menej než o 0,00002.
  */
  const v = Math.abs(v0 - Math.round(v0 * 100) / 100) < 0.00002 ? Math.round(v0 * 100) / 100 : v0;
  /*
    Na doklade dve desatinné miesta (účtovníčka 3. 12. 2026: cena dopočítaná
    zo sumy s DPH sa tlačila ako „6 504,06504“). Viac miest — najviac päť —
    len vtedy, keď by s dvoma nesedel súčet riadku: 0,12345 € × 1 000 ks je
    123,45 €, kým 0,12 × 1 000 by bolo 120,00.
  */
  const miest = najmenejMiestCeny(Math.abs(v), mnozstvo);
  const cislo = new Intl.NumberFormat(localeDokladu(jazyk), {
    minimumFractionDigits: Math.max(2, miest),
    maximumFractionDigits: Math.max(2, miest),
  })
    .format(Math.abs(v))
    .replace(/\u202F|\s/g, "\u00A0");
  return `${v < 0 ? "-" : ""}${cislo}\u00A0${currency}`;
}

/**
 * Koľko desatinných miest (2 až 5) treba jednotkovej cene, aby s množstvom
 * dala tú istú sumu riadku na centy ako cena uložená v databáze. Bez
 * množstva sa berie 1 ks.
 */
export function najmenejMiestCeny(cena: number, mnozstvo?: number): number {
  const q = Math.abs(Number.isFinite(Number(mnozstvo)) && Number(mnozstvo) ? Number(mnozstvo) : 1);
  const centy = (x: number) => Math.round(Number((x * 100).toFixed(6)));
  const ciel = centy(cena * q);
  for (let d = 2; d < 5; d++) {
    const zaokr = Math.round(cena * 10 ** d) / 10 ** d;
    if (centy(zaokr * q) === ciel) return d;
  }
  return 5;
}

// Unicode-safe — Roboto TTF embedded via fontkit supports full Slovak/Czech diacritics.
export function san(s: any): string {
  if (s == null) return "";
  return String(s);
}

// Word-wrap with hard break for tokens longer than the column.
export function wrapLines(text: string, f: PDFFont, size: number, maxW: number): string[] {
  if (!text) return [];
  // Riadky, ktoré človek zalomil sám (rozpis položky, text nad položkami), ostávajú zalomené.
  if (/\r?\n/.test(String(text)))
    return String(text)
      .split(/\r?\n/)
      .flatMap((odstavec) => (odstavec.trim() ? wrapLines(odstavec, f, size, maxW) : [""]));
  const words = String(text).split(/\s+/).filter(Boolean);
  const out: string[] = [];
  let line = "";
  const widthOf = (s: string) => f.widthOfTextAtSize(s, size);
  const hardSplit = (w: string): string[] => {
    const parts: string[] = [];
    let cur = "";
    for (const ch of w) {
      if (widthOf(cur + ch) > maxW && cur) {
        parts.push(cur);
        cur = ch;
      } else cur += ch;
    }
    if (cur) parts.push(cur);
    return parts;
  };
  for (const w of words) {
    if (widthOf(w) > maxW) {
      if (line) {
        out.push(line);
        line = "";
      }
      const chunks = hardSplit(w);
      for (let i = 0; i < chunks.length - 1; i++) out.push(chunks[i]);
      line = chunks[chunks.length - 1];
      continue;
    }
    const trial = line ? `${line} ${w}` : w;
    if (widthOf(trial) > maxW) {
      out.push(line);
      line = w;
    } else line = trial;
  }
  if (line) out.push(line);
  return out;
}

/**
 * Hodnota v stĺpci pätičky: zalomí sa na prirodzenom mieste (pred „@“, za
 * bodkou, pomlčkou, lomkou, medzerou), inak tvrdo podľa šírky. Viac riadkov,
 * než sa zmestí, sa skráti trojbodkou — do suseda nikdy nepretečie.
 */
export function zalomHodnotuPaty(text: string, f: PDFFont, size: number, maxW: number, maxRiadkov: number): string[] {
  const out: string[] = [];
  let zvysok = text.trim();
  const sirka = (s: string) => f.widthOfTextAtSize(s, size);
  while (zvysok && out.length < maxRiadkov) {
    if (sirka(zvysok) <= maxW) {
      out.push(zvysok);
      zvysok = "";
      break;
    }
    if (out.length === maxRiadkov - 1) {
      out.push(ellipsize(zvysok, f, size, maxW));
      zvysok = "";
      break;
    }
    let najdlhsi = 0;
    for (let i = 1; i < zvysok.length; i++) {
      if (sirka(zvysok.slice(0, i)) > maxW) break;
      najdlhsi = i;
    }
    // E-mail sa najradšej láme pred „@“ (meno / doména), keď to nenechá riadok poloprázdny.
    const zavinac = zvysok.indexOf("@");
    let zlom = zavinac > najdlhsi / 3 && zavinac <= najdlhsi ? zavinac : 0;
    for (let i = najdlhsi; i > 0 && !zlom; i--) {
      const ch = zvysok[i];
      const pred = zvysok[i - 1];
      if (ch === "@" || ch === " " || /[.\-/_]/.test(pred)) {
        zlom = i;
        break;
      }
    }
    // Zlom príliš na začiatku by nechal pol riadka prázdneho — radšej podľa šírky.
    if (zlom < najdlhsi / 2) zlom = Math.max(1, najdlhsi);
    out.push(zvysok.slice(0, zlom).trimEnd());
    zvysok = zvysok.slice(zlom).trimStart();
  }
  return out;
}

export function ellipsize(text: string, f: PDFFont, size: number, maxW: number): string {
  if (f.widthOfTextAtSize(text, size) <= maxW) return text;
  const ell = "…";
  let lo = 0,
    hi = text.length;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (f.widthOfTextAtSize(text.slice(0, mid) + ell, size) <= maxW) lo = mid;
    else hi = mid - 1;
  }
  return text.slice(0, lo) + ell;
}

export function drawAligned(
  page: PDFPage,
  font: PDFFont,
  text: string,
  x: number,
  y: number,
  size: number,
  color: any,
  align: "left" | "right",
) {
  const w = font.widthOfTextAtSize(text, size);
  page.drawText(text, { x: align === "right" ? x - w : x, y, size, font, color });
}

export function addressLines(street?: string, zip?: string, city?: string, country?: string): string[] {
  const lines: string[] = [];
  if (street) lines.push(String(street));
  const cityLine = [zip, city].filter(Boolean).join(" ");
  if (cityLine) lines.push(cityLine);
  if (country) lines.push(String(country));
  return lines;
}

export function fmtQty(q: any): string {
  const n = Number(q);
  return Number.isInteger(n) ? String(n) : n.toFixed(2);
}

export const ROBOTO_REGULAR_BYTES = b64ToBytes(RobotoRegularBase64);
export const ROBOTO_BOLD_BYTES = b64ToBytes(RobotoBoldBase64);
