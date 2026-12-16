/*
  Prenos z Doklada posiela sumu dokladu v cudzej mene prepočítanú na eurá
  (Jarmila 16. 12. 2026, OMV 2 545,10 Kč vs. 115,42 €) alebo s menou EUR pri
  korunovej sume (Patrik 16. 12. 2026). Keď AI z obrázka vidí inú menu a suma
  je buď zjavne prepočítaná (aspoň 10×), alebo tá istá, platí mena a suma
  z dokladu; kurz si Faktero doplní samo. Iné rozdiely sa nemenia.
*/
export function menaZDokladuPriImporte(
  zdroj: unknown,
  udaje: { mena?: unknown; celkom?: unknown },
  ai: unknown,
): { mena: string; celkom: number } | null {
  if (zdroj !== "import") return null;
  const aiMena = String((ai as any)?.currency ?? "").toUpperCase();
  const aiSuma = Number((ai as any)?.amount_total);
  const nasaSuma = Number(udaje?.celkom);
  if (!aiMena || aiMena === String(udaje?.mena ?? "EUR").toUpperCase()) return null;
  if (!(Number.isFinite(aiSuma) && aiSuma > 0 && Number.isFinite(nasaSuma) && nasaSuma > 0)) return null;
  const prepocitana = aiSuma >= nasaSuma * 10;
  const rovnaka = Math.abs(aiSuma - nasaSuma) <= Math.max(0.02, nasaSuma * 0.005);
  return prepocitana || rovnaka ? { mena: aiMena, celkom: aiSuma } : null;
}
