/**
 * Mena faktúry v telefóne a zálohy, ktoré k nej patria.
 *
 * Čisté funkcie bez siete — obrazovka `NovaFaktura` ich len volá, aby sa dali
 * otestovať bez telefónu.
 */
import { MENY } from "@/lib/faktero/mena";

/** Meny, ktoré ponúka aj web (`MENY`); mena firmy ide vždy prvá. */
export function menyNaVyber(menaFirmy: string): string[] {
  const kody = MENY.map((m) => m.code);
  const firmy = String(menaFirmy || "EUR").toUpperCase();
  return [firmy, ...kody.filter((k) => k !== firmy)];
}

function rovnakaMena(a: string | null | undefined, b: string | null | undefined): boolean {
  return String(a ?? "").toUpperCase() === String(b ?? "").toUpperCase();
}

/**
 * Smie sa záloha odpočítať od faktúry v tejto mene? Ako na webe: len záloha
 * v mene faktúry. Starší doklad bez meny sa berie v mene firmy.
 */
export function zalohaVMeneFaktury(
  menaZalohy: string | null | undefined,
  menaFaktury: string,
  menaFirmy: string,
): boolean {
  return rovnakaMena(menaZalohy || menaFirmy, menaFaktury);
}

/**
 * Sú na faktúre položky z cenníka, hoci faktúra je v inej mene než firma?
 * Cenník je v mene firmy a web ho neprepočítava — telefón preto len upozorní.
 */
export function cennikVInejMene(
  riadky: { product_id: string | null }[],
  menaFaktury: string,
  menaFirmy: string,
): boolean {
  return !rovnakaMena(menaFaktury, menaFirmy) && riadky.some((r) => !!r.product_id);
}

export type ZalohaFaktury = { id: string; invoice_number: string; total: number };

/**
 * Zúčtovaná záloha opravovanej faktúry na zobrazenie v Kontrole.
 *
 * Suma je `advance_amount` z hlavičky (súčet všetkých odpočtov — ten sa pri
 * oprave nemení). Čísla záloh sú z `invoice_advances`; staršia faktúra má
 * len `advance_invoice_id`, vtedy sa číslo dohľadá z neho.
 */
export function zalohaZOpravy(
  hlavicka: { advance_invoice_id?: string | null; advance_amount?: number | string | null },
  odpocty: { advance_invoice_id: string; invoice_number?: string | null }[],
): ZalohaFaktury | null {
  const suma = Number(hlavicka.advance_amount);
  if (!Number.isFinite(suma) || suma <= 0) return null;
  const cisla = odpocty.map((o) => o.invoice_number).filter((c): c is string => !!c);
  const id = hlavicka.advance_invoice_id ?? odpocty[0]?.advance_invoice_id ?? "";
  return { id, invoice_number: cisla.join(", ") || "—", total: Math.round(suma * 100) / 100 };
}
