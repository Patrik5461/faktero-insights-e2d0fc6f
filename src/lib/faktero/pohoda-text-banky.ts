/**
 * Text bankového pohybu pre POHODU (`bnk:text`).
 *
 * Banky (VÚB, …) posielajú v texte často len „IBAN SK60…", „SEPA Okamzita
 * platba" či „Platba 8180/…" — v zozname bankových dokladov v POHODE potom
 * nevidno, komu alebo od koho platba bola (Jarmila, BÝVAJLEPŠIE, 10. 12. 2026).
 * Preto: názov protistrany vždy na začiatok, za ním účel platby bez
 * bankových šablón; keď nie je ani jedno, aspoň protiúčet a VS.
 */

const MAX = 96;

/** Bankové šablóny, ktoré nič nehovoria o tom, čo je to za platbu. */
const PRAZDNE: RegExp[] = [
  /\bIBAN\s*:?\s*[A-Z]{2}\d{2}[A-Z0-9 ]{8,}/gi,
  /\bIBAN\b\s*:?/gi,
  /\bSEPA\s+(?:okam[zž]it[aá]\s+platba|platba|prevod|inkaso)\b/gi,
  /\b(?:okam[zž]it[aá]\s+platba|tuzemsk[aá]\s+platba|zahrani[cč]n[aá]\s+platba)\b/gi,
  /\bplatba\s+\d{4}\/\d{6}-\d{4,10}\b/gi,
  /\bplatba\s+\d{4}\/\d{4,10}\b/gi,
  /\b(?:prijat[aá]|odoslan[aá])\s+platba\b/gi,
  /\b(?:platba|úhrada|uhrada|prevod)\s+z\s+[úu][čc]tu\b/gi,
  /\b(?:platba|prevod)\s+na\s+[úu][čc]et\b/gi,
];

function cisti(s: unknown): string {
  return String(s ?? "")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/\s{2,}/g, " ")
    .trim();
}

/** Popis banky bez šablón, ktoré nič nehovoria. */
export function ucelZPopisu(popis: unknown): string {
  let s = cisti(popis);
  for (const r of PRAZDNE) s = s.replace(r, " ");
  return s
    .replace(/\s*[·•|]\s*/g, " · ")
    .replace(/^[\s·,;:–—-]+|[\s·,;:–—-]+$/g, "")
    .replace(/(?:\s·\s){2,}/g, " · ")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function bezDiakritiky(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

export function textPohybuPrePohodu(p: {
  smer: "prijem" | "vydaj";
  popis?: string | null;
  protistrana?: string | null;
  protiucet?: string | null;
  vs?: string | null;
}): string {
  const meno = cisti(p.protistrana);
  let ucel = ucelZPopisu(p.popis);
  // Názov protistrany už v účele je (banka ho tam dala) — neopakovať.
  if (meno && ucel && bezDiakritiky(ucel).includes(bezDiakritiky(meno))) {
    ucel = ucel.replace(new RegExp(meno.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"), " ");
    ucel = ucelZPopisu(ucel);
  }
  const vs = cisti(p.vs);
  const sVs = vs && !ucel.includes(vs) ? ` (VS ${vs})` : "";
  let text: string;
  if (meno && ucel) text = `${meno} – ${ucel}`;
  else if (meno) text = `${meno}${sVs}`;
  else if (ucel) text = `${ucel}${sVs}`;
  else {
    const ucet = cisti(p.protiucet).replace(/\s+/g, "");
    const zaklad = p.smer === "prijem" ? "Príjem na účet" : "Platba z účtu";
    text = ucet
      ? `${p.smer === "prijem" ? "Príjem z účtu" : "Platba na účet"} ${ucet}${sVs}`
      : `${zaklad}${sVs}`;
  }
  return text.length > MAX ? `${text.slice(0, MAX - 1).trimEnd()}…` : text;
}
