/*
  Stĺpce zoznamu Nespracovaných dokladov na výber (tlačidlo „Stĺpce“,
  rovnaký výber ako v Prijatých faktúrach a Dokladoch) a sumy riadku
  na zobrazenie — bez DPH, DPH a s DPH.
*/
import type { StlpecZoznamu } from "./nastavenia-zoznamov";
import { sumaNaZobrazenie } from "./dobropis-zobrazenie";

export const STLPCE_NESPRACOVANYCH: StlpecZoznamu[] = [
  { kluc: "druh", nazov: "Druh" },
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
 * Sumy riadku tak, ako ich má vidieť človek. Nespracovaný doklad nesie
 * základ a DPH z rozpisu (`zaklad`, `dph`), bloček zo skenu `netto` a `dph`.
 *
 * Znamienko: starší dobropis mal zápornú sumu pri kladnom rozpise — základ
 * a DPH sa vtedy zarovnajú so sumou, aby riadok sedel. Dobropis sa potom
 * ukazuje kladne ako všade inde (`sumaNaZobrazenie`); že ide o zníženie,
 * hovorí druh „Prijatý dobropis“. Do súčtov ani triedenia sa nič z toho
 * nepremieta — tie berú uložené hodnoty.
 */
export function sumyRiadkuNespracovanych(r: {
  typ?: string | null;
  druh?: string | null;
  suma?: unknown;
  zaklad?: unknown;
  netto?: unknown;
  dph?: unknown;
}): { bezDph: number | null; dph: number | null; sDph: number | null } {
  const sDph = cislo(r.suma);
  let bezDph = cislo(r.typ === "blocek" ? r.netto : r.zaklad);
  let dph = cislo(r.dph);
  if (sDph != null && sDph < 0 && (bezDph ?? 0) >= 0 && (dph ?? 0) >= 0 && ((bezDph ?? 0) > 0 || (dph ?? 0) > 0)) {
    bezDph = bezDph == null ? null : -bezDph;
    dph = dph == null ? null : -dph;
  }
  const doklad = { type: r.druh === "dobropis" ? "credit_note" : null, total: sDph };
  const zobraz = (v: number | null) => (v == null ? null : sumaNaZobrazenie(doklad, v));
  return { bezDph: zobraz(bezDph), dph: zobraz(dph), sDph: zobraz(sDph) };
}
