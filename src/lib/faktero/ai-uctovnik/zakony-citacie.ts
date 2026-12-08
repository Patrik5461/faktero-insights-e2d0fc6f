/*
  Čisté funkcie znalostnej bázy zákonov (bez DB): rozpoznanie citácie v otázke
  („§ 49 ods. 2 ZDPH“), výber znenia platného k dátumu, formát citácie a dotaz
  pre fulltext. Používa ich `zakony.server.ts` aj skript `scripts/zakony/stiahni.ts`.
*/
import { PREDPISY, type Krajina, type Predpis } from "./zakony-predpisy";

/** Malé písmená bez diakritiky — tak je uložený aj stĺpec `hladaj_text`. */
export function bezDiakritiky(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

export type Citacia = {
  paragraf: string;
  odsek: string | null;
  pismeno: string | null;
  /** `null`, keď sa z textu nedá určiť, ktorého predpisu sa citácia týka. */
  predpis_id: string | null;
};

/** Kľúč jednotky nezávislý od jazyka: `49`, `49|2`, `49|2|a`, `49||d`. */
export function klucJednotky(
  paragraf: string,
  odsek: string | null,
  pismeno: string | null,
): string {
  if (!odsek && !pismeno) return paragraf;
  if (!pismeno) return `${paragraf}|${odsek}`;
  return `${paragraf}|${odsek ?? ""}|${pismeno}`;
}

const RE_PARAGRAF =
  /§\s*(\d+[a-z]{0,3})\b(?:\s*,?\s*(?:ods|odst|odsek[a-z]*|odstav[a-z]*)\.?\s*(\d+[a-z]?)\b)?(?:\s*,?\s*(?:pism|pismen[a-z]*)\.?\s*([a-z]{1,2})\)?)?/g;

function najdiPredpisVTexte(chvost: string, krajina?: Krajina): Predpis | null {
  const kandidati = PREDPISY.filter((p) => !krajina || p.krajina === krajina);
  const cislo = chvost.match(/\b(\d{1,4})\s*\/\s*(\d{4})\b/);
  if (cislo) {
    const hit = kandidati.find(
      (p) => p.zdroj.cislo === Number(cislo[1]) && p.zdroj.rok === Number(cislo[2]),
    );
    if (hit) return hit;
  }
  // Najdlhší alias vyhrá („zakon o dani z prijmov“ pred „zdp“).
  let naj: { p: Predpis; dlzka: number; poz: number } | null = null;
  for (const p of kandidati) {
    for (const a of [p.skratka.toLowerCase(), ...p.aliasy]) {
      const re = new RegExp(
        `(^|[^a-z0-9])${a.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^a-z0-9])`,
      );
      const m = re.exec(chvost);
      if (!m) continue;
      const poz = m.index;
      if (!naj || poz < naj.poz || (poz === naj.poz && a.length > naj.dlzka))
        naj = { p, dlzka: a.length, poz };
    }
  }
  return naj?.p ?? null;
}

/**
 * Nájde v texte citácie paragrafov. Predpis hľadá v texte za značkou § (do
 * ďalšieho §, najviac 80 znakov) — číslom („222/2004“), skratkou alebo názvom.
 * Pri nejednoznačnej skratke (ZDPH je v SK aj CZ) rozhodne `krajina`.
 */
export function parsujCitacie(text: string, krajina?: Krajina): Citacia[] {
  return parsujCitacieSPolohou(text, krajina).map(({ paragraf, odsek, pismeno, predpis_id }) => ({
    paragraf,
    odsek,
    pismeno,
    predpis_id,
  }));
}

export type CitaciaSPolohou = Citacia & {
  /** Poloha značky § v texte (znaky, rovnaké aj po odstránení diakritiky). */
  index: number;
  /** Text za citáciou (do ďalšieho §, najviac 80 znakov), bez diakritiky. */
  chvost: string;
};

/** To isté ako `parsujCitacie`, navyše s polohou a chvostom (kvôli predpisom mimo bázy). */
export function parsujCitacieSPolohou(text: string, krajina?: Krajina): CitaciaSPolohou[] {
  const t = bezDiakritiky(text);
  const out: CitaciaSPolohou[] = [];
  const zhody = [...t.matchAll(RE_PARAGRAF)];
  zhody.forEach((m, i) => {
    const koniec = (m.index ?? 0) + m[0].length;
    const dalsi = zhody[i + 1]?.index ?? t.length;
    const chvost = t.slice(koniec, Math.min(dalsi, koniec + 80));
    const predpis = najdiPredpisVTexte(chvost, krajina);
    out.push({
      paragraf: m[1],
      odsek: m[2] ?? null,
      pismeno: m[3] ?? null,
      predpis_id: predpis?.id ?? null,
      index: m.index ?? 0,
      chvost,
    });
  });
  return out;
}

/** Riadok s platnosťou (jednotka alebo znenie). Dátumy sú `YYYY-MM-DD`. */
export type SPlatnostou = { platne_od: string; platne_do: string | null };

export function platiKDatumu(r: SPlatnostou, datum: string): boolean {
  return r.platne_od <= datum && (r.platne_do === null || r.platne_do >= datum);
}

/** Zo všetkých riadkov jednej jednotky vyberie ten, ktorý platí k dátumu. */
export function vyberPlatny<T extends SPlatnostou>(riadky: T[], datum: string): T | null {
  const platne = riadky.filter((r) => platiKDatumu(r, datum));
  if (platne.length === 0) return null;
  // Pri prekryve (nemá nastať) vyhrá neskorší začiatok — novšie znenie.
  return platne.sort((a, b) => (a.platne_od < b.platne_od ? 1 : -1))[0];
}

/** `2025-01-01` → `1. 1. 2025` */
export function datumSk(iso: string): string {
  const [r, m, d] = iso.slice(0, 10).split("-").map(Number);
  return `${d}. ${m}. ${r}`;
}

export function oznacenieUstanovenia(
  krajina: Krajina,
  paragraf: string,
  odsek: string | null,
  pismeno: string | null,
): string {
  const ods = krajina === "CZ" ? "odst." : "ods.";
  let s = `§ ${paragraf}`;
  if (odsek) s += ` ${ods} ${odsek}`;
  if (pismeno) s += ` písm. ${pismeno})`;
  return s;
}

/**
 * „§ 49 ods. 2 zákona č. 222/2004 Z. z. o DPH (znenie účinné od 1. 1. 2025)“.
 * `znenieOd` je začiatok účinnosti znenia predpisu, z ktorého sa cituje.
 */
export function formatujCitaciu(p: {
  predpis: Predpis;
  paragraf: string;
  odsek?: string | null;
  pismeno?: string | null;
  znenieOd: string;
}): string {
  const u = oznacenieUstanovenia(p.predpis.krajina, p.paragraf, p.odsek ?? null, p.pismeno ?? null);
  if (p.predpis.krajina === "CZ") {
    return `${u} zákona č. ${p.predpis.cislo}, ${p.predpis.citacia_nazov} (znění účinné od ${datumSk(p.znenieOd)})`;
  }
  return `${u} zákona č. ${p.predpis.cislo} ${p.predpis.citacia_nazov} (znenie účinné od ${datumSk(p.znenieOd)})`;
}

const STOP = new Set(
  (
    "ako ale ani aby ale alebo ani asi az bez bol bola bolo by co ci do este ich ja je jeho jej ked kde kedy kto ktora ktore ktory ku ma mam mat mi mozem moze na nad nie od po pod podla pre pri sa si so su ta tak tam to tu uz v vo za ze aj " +
    "jak jako neni nebo kdyz ktery ktera ktere muze muzu pro pri jsou byl byla bylo jsem tedy take tento tato toto zakon zakona zakonu paragraf ods odst pism"
  ).split(" "),
);

/**
 * Prevedie otázku na `to_tsquery('simple', …)`: slová bez diakritiky, dlhšie
 * skrátené o dve písmená a hľadané ako predpona (skloňovanie: „odpočítanie“ →
 * `odpocitan:*`), spojené cez OR — poradie potom určí `ts_rank`.
 */
export function tsQueryZOtazky(otazka: string, max = 12): string | null {
  const slova = bezDiakritiky(otazka)
    .replace(/§\s*\d+[a-z]*/g, " ")
    .split(/[^a-z0-9]+/)
    .filter((s) => s.length >= 3 && !STOP.has(s) && !/^\d+$/.test(s));
  const kmene: string[] = [];
  for (const s of slova) {
    const k = s.length >= 6 ? s.slice(0, -2) : s;
    if (!kmene.includes(k)) kmene.push(k);
    if (kmene.length >= max) break;
  }
  if (kmene.length === 0) return null;
  return kmene.map((k) => `${k}:*`).join(" | ");
}
