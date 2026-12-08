/*
  Rozbor XML, ktoré človek nahrá z mzdového programu (RLFO, MV, VPP, ELDP,
  UP, PDGP, OPLN). Zistí druh podľa koreňa a namespace, VS zamestnávateľa,
  obdobie, počet riadkov a súčty, a porovná súhrn s riadkami. Úplnú kontrolu
  proti XSD robí server (`xsd.server.ts`), ak je knižnica dostupná, a vždy SP
  pri prijatí.
*/
import { XMLParser } from "fast-xml-parser";
import { datumIso } from "./xml";

export type DruhDokumentu = "rlfo" | "mv" | "vpp" | "eldp" | "up" | "pdgp" | "opln" | "szco";

export const NAZVY_DRUHOV: Record<DruhDokumentu, string> = {
  rlfo: "Registračný list FO (prihláška, odhláška, zmena)",
  mv: "Mesačný výkaz poistného a príspevkov",
  vpp: "Výkaz poistného a príspevkov",
  eldp: "Evidenčný list dôchodkového poistenia",
  up: "Oznámenie poistnej udalosti (úrazové poistenie)",
  pdgp: "Potvrdenie na účely dávky garančného poistenia",
  opln: "Oznámenie o vzniku platobnej neschopnosti",
  szco: "Register SZČO",
};

/** Druh uploadu v API (MV aj VPP idú tou istou cestou). */
export function druhUploadu(d: DruhDokumentu): "rlfo" | "mvvpp" | "eldp" | "up" | "pdgp" | "opln" | "szco" {
  return d === "mv" || d === "vpp" ? "mvvpp" : d;
}

export type RozborXml = {
  druh: DruhDokumentu | null;
  koren: string;
  namespace: string;
  vs: string | null;
  obdobie: string | null;
  pocetRiadkov: number;
  /** Typy registračných listov (PA, OD…) pri RLFO. */
  typy: string[];
  spoluPoistne: number | null;
  sucetRiadkov: number | null;
  chyby: string[];
  varovania: string[];
};

const KORENE: Record<string, DruhDokumentu> = {
  spRegListZec: "rlfo",
  mvpp: "mv",
  vpp: "vpp",
  spELDPZec: "eldp",
};

const bezPrefixu = (k: string) => k.replace(/^[^:]+:/, "");

function pole<T>(v: T | T[] | undefined | null): T[] {
  return v == null ? [] : Array.isArray(v) ? v : [v];
}

const cislo = (v: unknown) => {
  const n = Number(String(v ?? "").replace(",", "."));
  return Number.isFinite(n) ? n : 0;
};

/** Najviac 5 MB — väčší výkaz mzdový program rozdelí. */
export const MAX_VELKOST_XML = 5 * 1024 * 1024;

export function rozborXml(text: string, zvolenyDruh?: DruhDokumentu | null, vsFirmy?: string | null): RozborXml {
  const vysledok: RozborXml = {
    druh: null,
    koren: "",
    namespace: "",
    vs: null,
    obdobie: null,
    pocetRiadkov: 0,
    typy: [],
    spoluPoistne: null,
    sucetRiadkov: null,
    chyby: [],
    varovania: [],
  };
  const t = String(text ?? "").replace(/^﻿/, "");
  if (!t.trim()) {
    vysledok.chyby.push("Súbor je prázdny.");
    return vysledok;
  }
  if (t.length > MAX_VELKOST_XML) {
    vysledok.chyby.push("Súbor je väčší ako 5 MB.");
    return vysledok;
  }
  const kodovanie = /<\?xml[^>]*encoding=["']([^"']+)["']/i.exec(t)?.[1];
  if (kodovanie && !/^utf-?8$/i.test(kodovanie))
    vysledok.varovania.push(`Súbor deklaruje kódovanie ${kodovanie} — Sociálna poisťovňa očakáva UTF-8. Uložte ho v mzdovom programe ako UTF-8.`);
  let doc: any;
  try {
    doc = new XMLParser({
      ignoreAttributes: false,
      attributeNamePrefix: "@",
      parseTagValue: false,
      parseAttributeValue: false,
      removeNSPrefix: true,
    }).parse(t, true);
  } catch (e) {
    vysledok.chyby.push(`Súbor nie je platné XML: ${String((e as Error)?.message ?? e).slice(0, 200)}`);
    return vysledok;
  }
  const koren = Object.keys(doc).find((k) => !k.startsWith("?"));
  if (!koren) {
    vysledok.chyby.push("XML nemá koreňový prvok.");
    return vysledok;
  }
  vysledok.koren = bezPrefixu(koren);
  const k = doc[koren] ?? {};
  // removeNSPrefix zahodí aj atribúty xmlns — namespace koreňa sa číta priamo z textu.
  const otvorenie = new RegExp(`<(?:[\\w.-]+:)?${vysledok.koren}\\b[^>]*>`).exec(t)?.[0] ?? "";
  vysledok.namespace = /\sxmlns(?::[\w.-]+)?=["']([^"']+)["']/.exec(otvorenie)?.[1] ?? "";
  const zistene = KORENE[vysledok.koren] ?? null;
  vysledok.druh = zistene ?? zvolenyDruh ?? null;
  if (zistene && zvolenyDruh && zistene !== zvolenyDruh && !(zvolenyDruh === "mv" && zistene === "vpp"))
    vysledok.chyby.push(`Súbor je ${NAZVY_DRUHOV[zistene].toLowerCase()}, nie ${NAZVY_DRUHOV[zvolenyDruh].toLowerCase()}.`);
  if (!zistene && !zvolenyDruh)
    vysledok.chyby.push(`Neznámy druh dokumentu (koreň <${vysledok.koren}>). Vyberte, o aký dokument ide.`);

  if (zistene === "rlfo") {
    if (!/rlzec202[6-9]/.test(vysledok.namespace))
      vysledok.chyby.push(`Registračný list je v starej verzii (${vysledok.namespace || "bez namespace"}) — SP od 29. 10. 2025 prijíma len verziu 2026.`);
    vysledok.vs = String(k?.zamestnavatel?.identifikacia?.variabilnySymbol ?? "") || null;
    const listy = pole(k?.zoznamRLZec?.regListyZec?.regListZec);
    vysledok.pocetRiadkov = listy.length;
    vysledok.typy = [...new Set(listy.map((l: any) => String(l?.["@typRL"] ?? "")).filter(Boolean))];
    const datumy = listy.map((l: any) => {
      const p = l?.typRegListuFO?.prihlaska?.typPoistPrihl?.zecPrihl?.datVznikPoist;
      return p ? datumIso(String(p)) : "";
    });
    vysledok.obdobie = datumy.filter(Boolean).sort()[0]?.slice(0, 7) ?? null;
  } else if (zistene === "mv" || zistene === "vpp") {
    if (!/(mvpp|vpp)202[6-9]/.test(vysledok.namespace))
      vysledok.varovania.push(`Výkaz je vo verzii ${vysledok.namespace || "bez namespace"} — pre obdobia od 01/2026 platí verzia 2026.`);
    vysledok.vs = String(k?.zamestnavatel?.identifikacia?.variabilnySymbol ?? "") || null;
    const mmrrrr = String(zistene === "mv" ? (k?.obdobie ?? "") : (k?.obdobieVyplPrijmov ?? ""));
    vysledok.obdobie = /^\d{6}$/.test(mmrrrr) ? `${mmrrrr.slice(2)}-${mmrrrr.slice(0, 2)}` : null;
    const riadky = pole(k?.priloha?.poistneZamestnancov?.poistneZamestnanca);
    vysledok.pocetRiadkov = riadky.length;
    vysledok.spoluPoistne = k?.poistne?.spoluPoistne != null ? cislo(k.poistne.spoluPoistne) : null;
    const atributy = [
      "npZamtel", "npZamnec", "spZamtel", "spZamnec", "ipZamtel", "ipZamnec", "pvnZamtel", "pvnZamnec",
      "upZamtel", "gpZamtel", "rfsZamtel", "ospZamnec", "pfpZamtel",
    ];
    const sucet = riadky.reduce(
      (s: number, r: any) => s + atributy.reduce((a, n) => a + cislo(r?.[`@${n}`]), 0),
      0,
    );
    vysledok.sucetRiadkov = Math.round(sucet * 100) / 100;
    if (vysledok.spoluPoistne != null && Math.abs(vysledok.spoluPoistne - vysledok.sucetRiadkov) > 0.005)
      vysledok.varovania.push(
        `Poistné spolu v hlavičke (${vysledok.spoluPoistne.toFixed(2)} €) nesedí so súčtom riadkov (${vysledok.sucetRiadkov.toFixed(2)} €).`,
      );
    if (!riadky.length) vysledok.chyby.push("Výkaz nemá žiadneho zamestnanca.");
  } else if (zistene === "eldp") {
    vysledok.vs = String(k?.zamestnavatel?.identifikacia?.icz ?? "") || null;
    vysledok.pocetRiadkov = pole(k?.zoznamELDPZec?.eldpZec).length;
  }

  if (vsFirmy && vysledok.vs && vysledok.vs !== vsFirmy)
    vysledok.chyby.push(`Variabilný symbol v súbore (${vysledok.vs}) nie je VS tejto firmy (${vsFirmy}).`);
  return vysledok;
}
