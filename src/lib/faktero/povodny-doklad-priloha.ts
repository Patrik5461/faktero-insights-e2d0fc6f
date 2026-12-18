/*
  Pôvodný doklad ako príloha vystavenej faktúry (Tony 18. 12. 2026:
  „pôvodný doklad daj ako prílohu“).

  Faktúra, ktorej položky sa z pôvodného súboru nedali prečítať, má namiesto
  nich „Plnenie podľa dokladu …“ — bez pôvodného súboru by z nej nebolo vidno,
  čo sa vlastne fakturovalo. Tu je rozhodnutie, ktoré súbory k faktúre
  priložiť (doplnenie spätne v `scripts/prilohy-povodnych-dokladov.ts`).

  Pravidlá príloh sú tie isté ako pri nahratí z webu (`faktura-prilohy.ts`):
  15 MB na súbor, 10 súborov na doklad, len povolené typy a obsah, ktorý
  sedí s typom. Pôvodné PDF z Doklada (`…/doklado/<id>/…`) je PDF faktúry —
  faktúra, ktorá ho má, už pôvodný doklad má a nič sa nepridá.
*/
import { MAX_PRILOH, MAX_PRILOHA, POVOLENE_TYPY, chybaObsahuPrilohy, typSuboru } from "./faktura-prilohy";
import { nazovPrilohy } from "./nespracovane-vydana";

/** Text náhradnej položky faktúry bez prečítaných položiek (Nespracované aj prenos z Doklada). */
export const NAHRADNA_POLOZKA = "Plnenie podľa dokladu";

/** Príloha, ktorá už pri faktúre je. */
export type ExistujucaPriloha = { name: string; size: number | null; path: string; hash?: string | null };

/** Súbor pôvodného dokladu, ktorý by sa priložil. */
export type KandidatPrilohy = { nazov: string; mime: string; bajty: Uint8Array; hash: string };

export type DovodPreskocenia =
  | "uz-ma-povodny"
  | "nepodporovany-typ"
  | "prazdny"
  | "nad-15mb"
  | "zly-obsah"
  | "duplicita"
  | "plny";

export type RozhodnutieSuboru =
  | { pridat: true; nazov: string; typ: string; pripona: string; velkost: number }
  | { pridat: false; dovod: DovodPreskocenia; nazov: string; velkost: number };

/** Prenos z Doklada uložil pôvodné PDF faktúry pod `<firma>/doklado/<doklado_id>/`. */
export function jePovodnePdfZDoklada(path: string, companyId: string): boolean {
  return String(path ?? "").startsWith(`${companyId}/doklado/`);
}

/**
 * Ktoré súbory pôvodného dokladu priložiť. Nič sa nepridá dvakrát — súbor
 * s rovnakým odtlačkom (SHA-256) alebo rovnakým názvom a veľkosťou už pri
 * faktúre je, alebo sa v tom istom behu pridáva. Opakovaný beh preto nič
 * nezdvojí.
 */
export function rozhodniPrilohy(args: {
  companyId: string;
  cislo: string;
  existujuce: readonly ExistujucaPriloha[];
  kandidati: readonly KandidatPrilohy[];
}): RozhodnutieSuboru[] {
  const { existujuce, kandidati } = args;
  const maPovodne = existujuce.some((e) => jePovodnePdfZDoklada(e.path, args.companyId));
  const hashe = new Set(existujuce.map((e) => e.hash).filter(Boolean) as string[]);
  const menoVelkost = new Set(existujuce.map((e) => `${e.name.toLowerCase()}|${Number(e.size ?? -1)}`));
  let pocet = existujuce.length;
  const out: RozhodnutieSuboru[] = [];
  for (const k of kandidati) {
    const velkost = k.bajty.length;
    const typ = typSuboru(k.mime, k.nazov);
    const pripona = typ ? (POVOLENE_TYPY[typ] ?? "bin") : "";
    const nazov = typ ? nazovPrilohy(k.nazov, args.cislo, pripona) : k.nazov;
    const nie = (dovod: DovodPreskocenia): RozhodnutieSuboru => ({ pridat: false, dovod, nazov, velkost });
    if (maPovodne) out.push(nie("uz-ma-povodny"));
    else if (!typ) out.push(nie("nepodporovany-typ"));
    else if (!velkost) out.push(nie("prazdny"));
    else if (velkost > MAX_PRILOHA) out.push(nie("nad-15mb"));
    else if (chybaObsahuPrilohy(typ, k.bajty)) out.push(nie("zly-obsah"));
    else if (hashe.has(k.hash) || menoVelkost.has(`${nazov.toLowerCase()}|${velkost}`)) out.push(nie("duplicita"));
    else if (pocet >= MAX_PRILOH) out.push(nie("plny"));
    else {
      out.push({ pridat: true, nazov, typ, pripona, velkost });
      pocet++;
      hashe.add(k.hash);
      menoVelkost.add(`${nazov.toLowerCase()}|${velkost}`);
    }
  }
  return out;
}
