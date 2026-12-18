/**
 * Pravidlá zmien stavu faktúry, ktoré appka robí cez server (storno,
 * neuhradená, odoslaná inak, úhrada s dátumom) a zloženie zoznamu faktúr pre
 * appku. Čistá časť — serverové funkcie sú v `mobil-faktura.functions.ts`
 * a `invoice-bulk.functions.ts`.
 *
 * Prechody sú tie isté ako na webe (`smieZmenitStav`, `oznacNeuhradenu` v
 * detaile faktúry); hlášky sú vety pre človeka, appka ich ukáže tak, ako sú.
 */
import { smieZmenitStav } from "./akcie-faktury";
import { jeVZamknutomObdobi } from "./zamok-obdobia";
import { MENY } from "./mena";
import { zostavaPoUhradach } from "./zaloha";

type Faktura = Record<string, any> & {
  status?: string | null;
  deleted_at?: string | null;
};

/** Prekážka storna; `null` = smie sa stornovať. */
export function prekazkaStorna(f: Faktura, zamknuteDo: string | null | undefined): string | null {
  if (f.deleted_at) return "Faktúra je v koši — najprv ju obnovte.";
  if (f.status === "cancelled") return "Faktúra už je stornovaná.";
  if (!smieZmenitStav(f.status, "cancelled"))
    return "V tomto stave faktúry sa táto zmena nedá urobiť.";
  if (jeVZamknutomObdobi("invoices", f, zamknuteDo))
    return "Faktúra patrí do uzavretého obdobia — stornovať sa nedá. Obdobie môže otvoriť správca firmy na webe.";
  return null;
}

/** „Označiť ako neuhradenú“ — len z uhradenej (ako web). */
export function prekazkaNeuhradenej(f: Faktura): string | null {
  if (f.deleted_at) return "Faktúra je v koši — najprv ju obnovte.";
  if (f.status !== "paid") return "Neuhradenou sa dá označiť len uhradená faktúra.";
  return null;
}

/** Stav po „Označiť ako neuhradenú“ — späť medzi otvorené. */
export function stavPoNeuhradenej(f: { sent_at?: string | null }): "sent" | "issued" {
  return f.sent_at ? "sent" : "issued";
}

/** „Odoslaná iným spôsobom“ — len vystavená, ešte neodoslaná (ako web). */
export function prekazkaOdoslanejInak(f: Faktura): string | null {
  if (f.deleted_at) return "Faktúra je v koši — najprv ju obnovte.";
  if (f.status === "draft") return "Koncept najprv vystavte.";
  if (f.status === "cancelled") return "Stornovaná faktúra sa neodosiela.";
  if (!smieZmenitStav(f.status, "sent"))
    return f.status === "sent"
      ? "Faktúra už je označená ako odoslaná."
      : "Odoslanou sa dá označiť len vystavená faktúra.";
  return null;
}

/** Prečo sa faktúra nedá označiť ako uhradená; `null` = dá sa (alebo už je). */
export function prekazkaUhrady(f: Faktura): string | null {
  if (f.status === "draft")
    return "Koncept najprv vystavte, potom ho môžete označiť ako uhradený.";
  if (f.status === "cancelled") return "Stornovanú faktúru nemožno označiť ako uhradenú.";
  return null;
}

/**
 * Dátum úhrady z appky (`RRRR-MM-DD`) na zápis do `paid_at`. Bez dátumu alebo
 * dnes = teraz; iný deň = poludnie UTC toho dňa (ako úhrady z Pohody), nech
 * sa deň neposunie časovým pásmom. Budúci deň sa odmieta.
 */
export function casUhrady(
  den: string | null | undefined,
  dnes: string,
  teraz: Date = new Date(),
): string {
  const d = String(den ?? "").trim();
  if (!d || d === dnes) return teraz.toISOString();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || Number.isNaN(Date.parse(`${d}T12:00:00Z`)))
    throw new Error("Dátum úhrady nie je platný (RRRR-MM-DD).");
  if (d > dnes) throw new Error("Dátum úhrady nemôže byť v budúcnosti.");
  return new Date(`${d}T12:00:00Z`).toISOString();
}

/**
 * Dátum úhrady pred dňom vystavenia faktúry je preklep — odmietne sa.
 * Kontroluje sa len deň zadaný človekom (`RRRR-MM-DD`); bez neho = dnes,
 * a to sa nekontroluje (faktúra s dátumom vystavenia vopred sa uhradiť dá).
 * `null` = v poriadku.
 */
export function prekazkaDatumuUhrady(
  den: string | null | undefined,
  vystavena: string | null | undefined,
): string | null {
  const d = String(den ?? "").trim().slice(0, 10);
  const v = String(vystavena ?? "").trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  if (d >= v) return null;
  const sk = (x: string) => {
    const [r, m, dd] = x.split("-");
    return `${Number(dd)}. ${Number(m)}. ${r}`;
  };
  return `Dátum úhrady (${sk(d)}) nemôže byť pred dátumom vystavenia faktúry (${sk(v)}).`;
}

/** Kódy mien, ktoré Faktero pozná (`MENY`). */
export const KODY_MIEN = MENY.map((m) => m.code);

/** Kódy ISO 4217, ktoré pozná prostredie (`Intl`); bez podpory `null` = stačí tvar. */
function kodyIso(): Set<string> | null {
  try {
    const f = (Intl as any)?.supportedValuesOf;
    return typeof f === "function" ? new Set<string>(f("currency")) : null;
  } catch {
    return null;
  }
}

/**
 * Mena faktúry — platný trojpísmenový kód ISO 4217, veľkými. Nielen meny zo
 * zoznamu `MENY` (tie sú len ponuka na výber): faktúra v NOK či AUD je
 * platná. Neexistujúci kód (XYZ) alebo iný tvar je chyba.
 */
export function platnaMena(m: unknown): string {
  const kod = String(m ?? "")
    .trim()
    .toUpperCase();
  const iso = kodyIso();
  if (!/^[A-Z]{3}$/.test(kod) || (!KODY_MIEN.includes(kod) && iso && !iso.has(kod)))
    throw new Error(
      `Neznáma mena „${String(m ?? "")}“. Zadajte trojpísmenový kód ISO 4217 (napr. ${KODY_MIEN.slice(0, 4).join(", ")}).`,
    );
  return kod;
}

/**
 * Sedí mena zálohy s menou faktúry? Záloha bez meny je v mene firmy.
 * Meny sa nesčítavajú — odpočet zálohy v inej mene by znížil sumu o
 * nezmyselné číslo.
 */
export function menaZalohySedi(
  menaZalohy: string | null | undefined,
  menaFaktury: string,
  menaFirmy: string,
): boolean {
  const z = String(menaZalohy ?? "").trim().toUpperCase() || menaFirmy.toUpperCase();
  return z === menaFaktury.toUpperCase();
}

/**
 * Zoznam pre appku: všetky otvorené + najnovšie, bez duplicít, zoradené ako
 * predtým (vystavenie, potom číslo — zostupne).
 */
export function zlucZoznamFaktur<T extends { id: string; issue_date?: string | null; invoice_number?: string | null }>(
  otvorene: T[],
  najnovsie: T[],
): T[] {
  const podlaId = new Map<string, T>();
  for (const f of [...najnovsie, ...otvorene]) if (!podlaId.has(f.id)) podlaId.set(f.id, f);
  return [...podlaId.values()].sort((a, b) => {
    const d = String(b.issue_date ?? "").localeCompare(String(a.issue_date ?? ""));
    if (d) return d;
    return String(b.invoice_number ?? "").localeCompare(String(a.invoice_number ?? ""));
  });
}

/**
 * „Zostáva k úhrade“ ako karta súčtu v detaile faktúry na webe: celok po
 * odpočte zálohy a po čiastočných úhradách (`payments`).
 */
export function zostavaNaUhradu(
  f: { total?: unknown; advance_amount?: unknown },
  uhradene: number,
): number {
  return zostavaPoUhradach(f.total, f.advance_amount, uhradene);
}
