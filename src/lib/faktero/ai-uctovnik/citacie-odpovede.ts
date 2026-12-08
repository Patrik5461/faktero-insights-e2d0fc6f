/*
  Citácie z odpovede AI účtovníka (FAK-691) — čisté funkcie bez DB.

  Model píše citácie priamo do textu vo formáte z `zakony-citacie.ts`
  („§ 49 ods. 2 zákona č. 222/2004 Z. z. o DPH (znenie účinné od 1. 1. 2025)“).
  Tu sa z textu vytiahnu a spárujú s ustanoveniami, ktoré agent naozaj načítal
  nástrojmi (hľadanie, citácia). Citácia bez načítaného ustanovenia je
  `overena: false` — tú UI ukáže ako neoverenú (možná halucinácia).
*/
import { parsujCitacieSPolohou, oznacenieUstanovenia } from "./zakony-citacie";
import { predpisPodlaId, type Krajina } from "./zakony-predpisy";

/** Ustanovenie, ktoré agent načítal nástrojom (podmnožina `NajdenaJednotka`). */
export type NacitaneUstanovenie = {
  predpis_id: string;
  paragraf: string;
  odsek: string | null;
  pismeno: string | null;
  znenie_od: string;
  url: string;
  citacia: string;
};

export type CitaciaOdpovede = {
  /** `sk-222-2004`; `null` pri predpise mimo bázy (napr. opatrenie MF SR). */
  predpis_id: string | null;
  /** Číslo predpisu na zobrazenie („222/2004 Z. z.“) alebo popis predpisu mimo bázy. */
  predpis: string;
  paragraf: string;
  odsek: string | null;
  pismeno: string | null;
  /** Označenie „§ 49 ods. 2“. */
  oznacenie: string;
  /** Začiatok účinnosti citovaného znenia; `null`, keď sa nenačítalo. */
  znenie_od: string | null;
  /** Úradné znenie (Slov-Lex / e-Sbírka) s kotvou; `null`, keď sa nenačítalo. */
  url: string | null;
  /** Ustanovenie agent naozaj načítal z bázy. */
  overena: boolean;
  /** Citácia smeruje mimo bázy (opatrenie, vyhláška…). */
  mimo_bazy: boolean;
};

/** Predpisy, ktoré v báze nie sú — citácia na ne sa nepripisuje zákonu z bázy. */
const MIMO_BAZY = /^[^§]{0,40}?\b(opatren|postup[a-z]* uctovan|vyhlask|nariaden|narizen)/;

function mimoBazy(chvost: string): string | null {
  const m = MIMO_BAZY.exec(chvost);
  if (!m) return null;
  const k = m[1];
  if (k.startsWith("opatren") || k.startsWith("postup"))
    return "opatrenie MF SR (postupy účtovania)";
  if (k.startsWith("vyhl")) return "vyhláška";
  return "nariadenie";
}

function rovnake(a: string | null, b: string | null) {
  return (a ?? null) === (b ?? null);
}

/** Najlepšia zhoda: presne → bez písmena → celý paragraf (ľubovoľný odsek). */
function najdiNacitane(
  nacitane: NacitaneUstanovenie[],
  predpisId: string,
  paragraf: string,
  odsek: string | null,
  pismeno: string | null,
): NacitaneUstanovenie | null {
  const v = nacitane.filter((n) => n.predpis_id === predpisId && n.paragraf === paragraf);
  if (v.length === 0) return null;
  return (
    v.find((n) => rovnake(n.odsek, odsek) && rovnake(n.pismeno, pismeno)) ??
    v.find((n) => rovnake(n.odsek, odsek) && !n.pismeno) ??
    v.find((n) => rovnake(n.odsek, odsek)) ??
    v.find((n) => !n.odsek && !n.pismeno) ??
    v[0]
  );
}

/**
 * Citácie v texte odpovede → štruktúrovaný zoznam (bez duplicít, v poradí výskytu).
 * Predpis chýba („§ 19 ods. 4 a § 27 ods. 5 zákona o DPH“) → vezme sa z najbližšej
 * nasledujúcej citácie v tej istej vete, inak z načítaných ustanovení, ak je jednoznačný.
 */
export function citacieZOdpovede(
  text: string,
  krajina: Krajina,
  nacitane: NacitaneUstanovenie[],
): CitaciaOdpovede[] {
  const najdene = parsujCitacieSPolohou(text, krajina);
  const out: CitaciaOdpovede[] = [];
  const videne = new Set<string>();

  najdene.forEach((c, i) => {
    let predpisId = c.predpis_id;
    let mimo = predpisId ? null : mimoBazy(c.chvost);
    if (!predpisId && !mimo) {
      // Výpočet „§ 19 ods. 4, § 27 ods. 5 a § 73 zákona č. 222/2004“ — predpis je pri poslednom.
      for (let j = i + 1; j < najdene.length; j++) {
        const d = najdene[j];
        const medzi = text.slice(c.index, d.index);
        if (/[.;!?\n]/.test(medzi.replace(/\b(ods|odst|pism|č|c|Z|z|Sb|Zb)\./g, ""))) break;
        if (d.predpis_id) {
          predpisId = d.predpis_id;
          break;
        }
        const m = mimoBazy(d.chvost);
        if (m) {
          mimo = m;
          break;
        }
      }
    }
    if (!predpisId && !mimo) {
      const kandidati = new Set(
        nacitane.filter((n) => n.paragraf === c.paragraf).map((n) => n.predpis_id),
      );
      if (kandidati.size === 1) predpisId = [...kandidati][0];
    }

    if (!predpisId && !mimo) {
      // Ostatné citácie v odpovedi idú na jediný predpis → aj táto (napr. § 68cb v texte o DPH).
      const ostatne = new Set(najdene.map((d) => d.predpis_id).filter(Boolean));
      if (ostatne.size === 1) predpisId = [...ostatne][0];
    }

    const kluc = `${predpisId ?? mimo ?? "?"}|${c.paragraf}|${c.odsek ?? ""}|${c.pismeno ?? ""}`;
    if (videne.has(kluc)) return;
    videne.add(kluc);

    const predpis = predpisId ? predpisPodlaId(predpisId) : undefined;
    const hit = predpisId
      ? najdiNacitane(nacitane, predpisId, c.paragraf, c.odsek, c.pismeno)
      : null;
    out.push({
      predpis_id: predpis?.id ?? null,
      predpis: predpis?.cislo ?? mimo ?? "neurčený predpis",
      paragraf: c.paragraf,
      odsek: c.odsek,
      pismeno: c.pismeno,
      oznacenie: oznacenieUstanovenia(predpis?.krajina ?? krajina, c.paragraf, c.odsek, c.pismeno),
      znenie_od: hit?.znenie_od ?? null,
      url: hit?.url ?? null,
      overena: Boolean(hit),
      mimo_bazy: Boolean(mimo) && !predpis,
    });
  });
  return out;
}
