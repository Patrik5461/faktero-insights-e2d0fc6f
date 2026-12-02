/* Bez importov — používa ho aj skript prenosu z Doklada (jiti nevie aliasy @/). */
/**
 * Druh dokladu len podľa názvu súboru — pre doklad, ktorý AI nečítala
 * (prenos z Doklada, zaheslované PDF…). „Invoice“ v názve = prijatá faktúra
 * (Patrik 2. 12. 2026). Súbory vlastných vystavených dokladov z Doklada
 * (`fa_<Firma>_<číslo>`, `dob_…`) sa tu neurčujú — tie rieši návrh vydanej.
 */
export function druhZNazvuSuboru(nazov: string | null | undefined): "faktura" | null {
  const n = String(nazov ?? "").split("/").pop() ?? "";
  if (/^(\d+-)?(fa|fv|vf|dob|zf|ddp)_/i.test(n)) return null;
  return /invoice/i.test(n) ? "faktura" : null;
}

