/*
  Stĺpce zoznamu Nespracovaných dokladov na výber (tlačidlo „Stĺpce“,
  rovnaký výber ako v Prijatých faktúrach a Dokladoch) a sumy riadku
  na zobrazenie — bez DPH, DPH a s DPH.
*/
import type { StlpecZoznamu } from "./nastavenia-zoznamov";

export const STLPCE_NESPRACOVANYCH: StlpecZoznamu[] = [
  { kluc: "druh", nazov: "Druh", povinny: true },
  { kluc: "dodavatel", nazov: "Dodávateľ", povinny: true },
  { kluc: "cislo", nazov: "Číslo" },
  { kluc: "datum", nazov: "Dátum" },
  { kluc: "datumDph", nazov: "Dát. daň. povinnosti" },
  { kluc: "zaklad", nazov: "Suma bez DPH", predvoleny: false },
  { kluc: "dph", nazov: "DPH", predvoleny: false },
  { kluc: "suma", nazov: "Suma s DPH" },
  { kluc: "nahral", nazov: "Nahral" },
  { kluc: "stav", nazov: "Stav", povinny: true },
];

function cislo(v: unknown): number | null {
  if (v == null || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/**
 * Sumy riadku do voliteľných stĺpcov — uložené hodnoty, bez otáčania
 * znamienka dobropisu (tak ako doterajší stĺpec Suma). Nespracovaný doklad
 * nesie základ a DPH z rozpisu (`zaklad`, `dph`), bloček zo skenu `netto`
 * a `dph`.
 *
 * Výnimka: starší dobropis má zápornú sumu pri kladnom rozpise. Základ
 * a DPH sa otočia len vtedy, keď bez otočenia nesedia so sumou a s otočením
 * áno — inak sa ukazujú presne, ako sú uložené.
 */
export function sumyRiadkuNespracovanych(r: {
  typ?: string | null;
  suma?: unknown;
  zaklad?: unknown;
  netto?: unknown;
  dph?: unknown;
}): { bezDph: number | null; dph: number | null; sDph: number | null } {
  const sDph = cislo(r.suma);
  let bezDph = cislo(r.typ === "blocek" ? r.netto : r.zaklad);
  let dph = cislo(r.dph);
  if (sDph != null && (bezDph != null || dph != null)) {
    const spolu = (bezDph ?? 0) + (dph ?? 0);
    const sedi = (x: number) => Math.abs(x - sDph) < 0.015;
    if (spolu !== 0 && !sedi(spolu) && sedi(-spolu)) {
      bezDph = bezDph == null ? null : -bezDph || 0;
      dph = dph == null ? null : -dph || 0;
    }
  }
  return { bezDph, dph, sDph };
}
