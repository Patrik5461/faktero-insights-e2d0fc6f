/*
  Registračný list fyzickej osoby — hromadné podanie zamestnávateľa (RLZEC).
  Schéma SP: e2e/schemy/socpoist/rlfo/RLZEC-v2026.xsd (namespace
  http://socpoist.sk/xsd/rlzec2026), od 1. 1. 2027 RLZEC-v2027.xsd (nadmnožina,
  pribudli len voliteľné prvky). Testy overujú výstup proti obom XSD.

  Podporené typy: PA prihláška, OD odhláška, ZM zmena, PE prerušenie,
  ZP zrušenie prihlásenia. Poradie prvkov kopíruje xs:sequence v schéme.

  `chybyRlfo` dopĺňa to, čo XSD nevyžaduje, ale kontrola SP áno
  (miesto/druh/rozsah práce pri prihláške, typ právneho vzťahu pri ZEC,
  IBAN pri výplate na účet — oznamy SP 2023 a 2026).
*/
import { atr, cisteRc, datumSp, el, esc } from "./xml";

export type VerziaRlzec = "2026" | "2027";

export const TYPY_RL = {
  PA: "Prihláška",
  OD: "Odhláška",
  ZM: "Zmena",
  PE: "Prerušenie",
  ZP: "Zrušenie prihlásenia",
} as const;
export type TypRl = keyof typeof TYPY_RL;

/** Číselník typu zamestnanca (stránka SP s XSD, „Číselník pre ZamestnanecType“), aktuálne platné. */
export const TYPY_ZEC: { kod: string; nazov: string }[] = [
  { kod: "ZEC", nazov: "Zamestnanec – pravidelný príjem" },
  { kod: "ZECN", nazov: "Zamestnanec – nepravidelný príjem" },
  { kod: "ZECD1", nazov: "Dohoda o vykonaní práce – pravidelný príjem" },
  { kod: "ZECD1N", nazov: "Dohoda o vykonaní práce – nepravidelný príjem" },
  { kod: "ZECD2", nazov: "Dohoda o pracovnej činnosti – pravidelný príjem" },
  { kod: "ZECD2N", nazov: "Dohoda o pracovnej činnosti – nepravidelný príjem" },
  { kod: "ZECD3", nazov: "Dohoda o brigádnickej práci študentov – pravidelný príjem" },
  { kod: "ZECD3N", nazov: "Dohoda o brigádnickej práci študentov – nepravidelný príjem" },
  { kod: "ZECDN", nazov: "Dlhodobo nezamestnaný (UP, GP)" },
  { kod: "ZECNRO", nazov: "Nezamestnaný (NRO)" },
  { kod: "ZECDVSP", nazov: "Zamestnanec – DVSP" },
];

/** Typ právneho vzťahu `zecPomer` (XSD ZecPomerType). */
export const ZEC_POMER = {
  1: "Štátnozamestnanecký pomer",
  2: "Pracovný pomer",
  3: "Zmluva o profesionálnom vykonávaní športu",
  4: "Iný právny vzťah",
} as const;

export type Zamestnavatel = {
  /** Variabilný symbol zamestnávateľa (10 číslic). */
  vs: string;
  ico?: string | null;
  dic?: string | null;
  nazov: string;
  /** Len zamestnávateľ – fyzická osoba. */
  rcFo?: string | null;
};

export type Vystavenie = { zostavil: string; tel: string; mail: string; datum?: string | null };

export type IdentFo = {
  icpv?: string | null;
  rc: string;
  priezvisko: string;
  meno: string;
  datumNarodenia?: string | null;
  cudzinec?: boolean | null;
  telefon?: string | null;
  email?: string | null;
};

export type Adresa = {
  ulica?: string | null;
  supCislo?: string | number | null;
  oCislo?: string | null;
  obec: string;
  psc: string;
  stat: string;
};

export type Ucet = {
  iban?: string | null;
  bic?: string | null;
  /** 0 = na účet, 1 = v hotovosti. */
  sposobVyplaty: "0" | "1";
  nazovPrijemcu?: string | null;
};

export type PracovneUdaje = {
  /** Kód obce (vyhláška ŠÚ 597/2002), 500000 celé SR, 999999 zahraničie, 900000 nedá sa určiť. */
  miestoVykonuPrace?: string | null;
  /** SK ISCO-08 (vyhláška ŠÚ 449/2020), aspoň 4 číslice; 9999999 ak kód neexistuje. */
  druhVykonavanejPrace?: string | null;
  /** Týždenný rozsah v hodinách; 99,99 ak nie je určený (dohoda). */
  rozsahPracovnehoCasu?: number | null;
};

type Spolocne = { fo: IdentFo; typZec: string };

export type RlPrihlaska = Spolocne &
  PracovneUdaje & {
    typ: "PA";
    datVznikPoist: string;
    datVznikPV?: string | null;
    /** Súčasne oznamovaný zánik (krátky pomer). */
    datZaniku?: string | null;
    datOznUplatnOop?: string | null;
    rodPriezvisko?: string | null;
    miestoNarodenia?: string | null;
    statP?: string | null;
    statNarodenia?: string | null;
    pohlavie?: "0" | "1" | "2" | null;
    zamSUcastou: boolean;
    par7ods2: boolean;
    obecPolicajt?: boolean | null;
    zecPomer?: 1 | 2 | 3 | 4 | null;
    trener?: boolean | null;
    adresa?: Adresa | null;
    korAdresa?: Adresa | null;
    ucet?: Ucet | null;
  };

export type RlOdhlaska = Spolocne & {
  typ: "OD";
  /** PP = pravidelný príjem, NP = pracovný pomer s nepravidelným príjmom, D = dohoda. */
  druh: "PP" | "NP" | "D";
  datVzniku?: string | null;
  datZaniku: string;
  datVznikPV?: string | null;
};

export type RlZmena = Spolocne &
  PracovneUdaje & {
    typ: "ZM";
    datUplatnenia: string;
    statP?: string | null;
    zecPomer?: 1 | 2 | 3 | 4 | null;
    adresa?: Adresa | null;
    korAdresa?: Adresa | null;
    ucet?: Ucet | null;
  };

export type RlPrerusenie = Spolocne & {
  typ: "PE";
  vznik?: { datum: string; dovod: number } | null;
  zanik?: string | null;
};

export type RlZrusenie = Spolocne & {
  typ: "ZP";
  datVznikPoist?: string | null;
  datZruseniaPoist: string;
  datVznikPV?: string | null;
};

export type RegList = RlPrihlaska | RlOdhlaska | RlZmena | RlPrerusenie | RlZrusenie;

export type RlfoVstup = {
  zamestnavatel: Zamestnavatel;
  listy: RegList[];
  vystavenie: Vystavenie;
  verzia?: VerziaRlzec;
};

/** Verzia schémy podľa dátumu podania — od 1. 1. 2027 platí RLZEC 2027. */
export function verziaRlzec(dnes: string): VerziaRlzec {
  return dnes >= "2027-01-01" ? "2027" : "2026";
}

const b = (v: boolean | null | undefined) => (v ? "true" : "false");

function adresaXml(a: Adresa, od: string): string {
  const s = od + "  ";
  if (a.ulica && a.oCislo) {
    return (
      el("ulica", a.ulica.slice(0, 30), s) +
      el("supCislo", a.supCislo ? String(a.supCislo) : "", s) +
      el("oCislo", a.oCislo.slice(0, 5), s) +
      el("obec", a.obec.slice(0, 50), s) +
      el("psc", a.psc.replace(/\s/g, ""), s) +
      el("stat", a.stat.toUpperCase(), s)
    );
  }
  return (
    el("supCislo", String(a.supCislo ?? ""), s) +
    el("obec", a.obec.slice(0, 50), s) +
    el("psc", a.psc.replace(/\s/g, ""), s) +
    el("stat", a.stat.toUpperCase(), s)
  );
}

function ucetXml(u: Ucet, od: string): string {
  const s = od + "  ";
  return (
    `${od}<ucet>\n` +
    el("iban", u.iban ? u.iban.replace(/\s/g, "").toUpperCase() : "", s) +
    el("bic", u.bic ?? "", s) +
    el("sposobVyplaty", u.sposobVyplaty, s) +
    el("nazovPrijemcu", u.nazovPrijemcu ?? "", s) +
    `${od}</ucet>\n`
  );
}

function pracaXml(p: PracovneUdaje, od: string): string {
  return (
    el("miestoVykonuPrace", p.miestoVykonuPrace ?? "", od) +
    el("druhVykonavanejPrace", p.druhVykonavanejPrace ?? "", od) +
    el(
      "rozsahPracovnehoCasu",
      p.rozsahPracovnehoCasu == null ? "" : Number(p.rozsahPracovnehoCasu).toFixed(2),
      od,
    )
  );
}

function identFoXml(f: IdentFo): string {
  const s = "        ";
  return (
    `      <identFO>\n` +
    el("icpv", f.icpv ?? "", s) +
    el("rc", cisteRc(f.rc), s) +
    el("priezvisko", f.priezvisko.trim().slice(0, 36), s) +
    el("meno", f.meno.trim().slice(0, 24), s) +
    el("datumNarodenia", datumSp(f.datumNarodenia), s) +
    (f.cudzinec == null ? "" : el("priznakCudzinec", b(f.cudzinec), s)) +
    el("telefon", f.telefon ?? "", s) +
    el("email", f.email ?? "", s) +
    `      </identFO>\n`
  );
}

function listXml(l: RegList): string {
  const o = "          ";
  let telo = "";
  switch (l.typ) {
    case "PA": {
      const s = o + "  ";
      telo =
        `${o}<prihlaska>\n` +
        `${s}<identFODopl>\n` +
        el("rodPriezvisko", l.rodPriezvisko ?? "", s + "  ") +
        el("miestoNarodenia", l.miestoNarodenia ?? "", s + "  ") +
        el("statP", l.statP?.toUpperCase() ?? "", s + "  ") +
        el("statNarodenia", l.statNarodenia?.toUpperCase() ?? "", s + "  ") +
        el("pohlavie", l.pohlavie ?? "", s + "  ") +
        el("zamSUcastou", b(l.zamSUcastou), s + "  ") +
        el("par7ods2", b(l.par7ods2), s + "  ") +
        (l.obecPolicajt == null ? "" : el("obecPolicajt", b(l.obecPolicajt), s + "  ")) +
        el("zecPomer", l.zecPomer ?? "", s + "  ") +
        (l.trener == null ? "" : el("trener", b(l.trener), s + "  ")) +
        `${s}</identFODopl>\n` +
        (l.adresa ? `${s}<adresa>\n${adresaXml(l.adresa, s)}${s}</adresa>\n` : "") +
        (l.korAdresa
          ? `${s}<korAdresa>\n${s}  <adresa>\n${adresaXml(l.korAdresa, s + "  ")}${s}  </adresa>\n${s}</korAdresa>\n`
          : "") +
        `${s}<typPoistPrihl>\n` +
        `${s}  <zecPrihl${atr({ typZec: l.typZec })}>\n` +
        (l.ucet ? ucetXml(l.ucet, s + "    ") : "") +
        el("datVznikPoist", datumSp(l.datVznikPoist), s + "    ") +
        el("datVznikPV", datumSp(l.datVznikPV), s + "    ") +
        (l.datZaniku ? `${s}    <zanik${atr({ datZaniku: datumSp(l.datZaniku) })}/>\n` : "") +
        el("datOznUplatnOop", datumSp(l.datOznUplatnOop), s + "    ") +
        pracaXml(l, s + "    ") +
        `${s}  </zecPrihl>\n` +
        `${s}</typPoistPrihl>\n` +
        `${o}</prihlaska>\n`;
      break;
    }
    case "OD": {
      const s = o + "    ";
      const zanik = `${s}  <zanik${atr({ datVzniku: datumSp(l.datVzniku), datZaniku: datumSp(l.datZaniku) })}/>\n`;
      const vnutro =
        l.druh === "PP"
          ? `${s}<zecPPOdhl${atr({ typZec: l.typZec })}>\n${zanik}${s}</zecPPOdhl>\n`
          : l.druh === "NP"
            ? `${s}<zecNPOdhl>\n${zanik}${s}</zecNPOdhl>\n`
            : `${s}<zecDOdhl${atr({ typZec: l.typZec })}>\n${zanik}${el("datVznikPV", datumSp(l.datVznikPV), s + "  ")}${s}</zecDOdhl>\n`;
      telo = `${o}<odhlaska>\n${o}  <typPoistOdhl>\n${vnutro}${o}  </typPoistOdhl>\n${o}</odhlaska>\n`;
      break;
    }
    case "ZM": {
      const s = o + "  ";
      const dopl =
        l.statP || l.zecPomer
          ? `${s}<identFODoplZmena>\n` +
            el("statP", l.statP?.toUpperCase() ?? "", s + "  ") +
            el("zecPomer", l.zecPomer ?? "", s + "  ") +
            `${s}</identFODoplZmena>\n`
          : "";
      telo =
        `${o}<zmena${atr({ datUplatnenia: datumSp(l.datUplatnenia) })}>\n` +
        dopl +
        (l.adresa ? `${s}<adresa>\n${adresaXml(l.adresa, s)}${s}</adresa>\n` : "") +
        (l.korAdresa
          ? `${s}<korAdresa>\n${s}  <adresa>\n${adresaXml(l.korAdresa, s + "  ")}${s}  </adresa>\n${s}</korAdresa>\n`
          : "") +
        `${s}<typPoistZmena>\n` +
        `${s}  <zecZmena${atr({ typZec: l.typZec })}>\n` +
        (l.ucet ? ucetXml(l.ucet, s + "    ") : "") +
        pracaXml(l, s + "    ") +
        `${s}  </zecZmena>\n` +
        `${s}</typPoistZmena>\n` +
        `${o}</zmena>\n`;
      break;
    }
    case "PE": {
      const s = o + "    ";
      const vznik = l.vznik
        ? `<vznikPrerus${atr({ datVzniku: datumSp(l.vznik.datum), dovod: l.vznik.dovod })}/>`
        : "";
      const zanik = l.zanik ? `<zanikPrerus${atr({ datZaniku: datumSp(l.zanik) })}/>` : "";
      const vnutro = vznik && zanik ? `<vznik_zanikPrerus>${vznik}${zanik}</vznik_zanikPrerus>` : vznik || zanik;
      telo =
        `${o}<prerusenie>\n${o}  <typPoistPrerus>\n` +
        `${s}<zecPrerus${atr({ typZec: l.typZec })}>${vnutro}</zecPrerus>\n` +
        `${o}  </typPoistPrerus>\n${o}</prerusenie>\n`;
      break;
    }
    case "ZP": {
      const s = o + "    ";
      telo =
        `${o}<zruseniePrihlasky>\n${o}  <typPoistZrus>\n` +
        `${s}<zecZrus${atr({ typZec: l.typZec })}>\n${s}  <poistenie>\n` +
        el("datVznikPoist", datumSp(l.datVznikPoist), s + "    ") +
        el("datZruseniaPoist", datumSp(l.datZruseniaPoist), s + "    ") +
        el("datVznikPV", datumSp(l.datVznikPV), s + "    ") +
        `${s}  </poistenie>\n${s}</zecZrus>\n` +
        `${o}  </typPoistZrus>\n${o}</zruseniePrihlasky>\n`;
      break;
    }
  }
  return (
    `    <regListZec${atr({ typRL: l.typ })}>\n` +
    identFoXml(l.fo) +
    `      <typRegListuFO>\n${telo}      </typRegListuFO>\n` +
    `    </regListZec>\n`
  );
}

/** XML hromadného registračného listu (UTF-8). */
export function rlfoXml(v: RlfoVstup): string {
  if (!v.listy.length) throw new Error("Registračný list musí obsahovať aspoň jedného zamestnanca.");
  if (v.listy.length > 300) throw new Error("Jedno podanie môže mať najviac 300 registračných listov.");
  const verzia = v.verzia ?? "2026";
  const z = v.zamestnavatel;
  const ident = z.ico
    ? `      <identifikator><ico>${esc(z.ico.replace(/\s/g, ""))}</ico></identifikator>\n`
    : z.dic
      ? `      <identifikator><dic>${esc(z.dic.replace(/\s/g, ""))}</dic></identifikator>\n`
      : "";
  return (
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<spRegListZec xmlns="http://socpoist.sk/xsd/rlzec${verzia}">\n` +
    `  <typDoc>RLZEC0001</typDoc>\n` +
    `  <zamestnavatel>\n    <identifikacia>\n` +
    el("variabilnySymbol", z.vs, "      ") +
    ident +
    el("nazov", z.nazov.trim().slice(0, 144), "      ") +
    `    </identifikacia>\n` +
    (z.rcFo ? `    <fOsoba><rc>${esc(cisteRc(z.rcFo))}</rc></fOsoba>\n` : "") +
    `  </zamestnavatel>\n` +
    `  <zoznamRLZec>\n  <regListyZec>\n` +
    v.listy.map(listXml).join("") +
    `  </regListyZec>\n  </zoznamRLZec>\n` +
    `  <vystavenie>\n` +
    el("zostavil", v.vystavenie.zostavil.trim().slice(0, 30), "    ") +
    el("tel", v.vystavenie.tel, "    ") +
    el("mail", v.vystavenie.mail, "    ") +
    el("datumVyst", datumSp(v.vystavenie.datum), "    ") +
    `  </vystavenie>\n` +
    `</spRegListZec>\n`
  );
}

const IBAN = /^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/;

/** Kontroly nad rámec XSD — čo SP pri spracovaní vráti ako chybu. Prázdne pole = v poriadku. */
export function chybyRlfo(v: RlfoVstup): string[] {
  const chyby: string[] = [];
  const z = v.zamestnavatel;
  if (!/^\d{10}$/.test(z.vs ?? "")) chyby.push("Variabilný symbol zamestnávateľa musí mať 10 číslic (nastavíte ho v Nastaveniach → Sociálna poisťovňa).");
  if (!z.ico && !z.dic) chyby.push("Chýba IČO alebo DIČ zamestnávateľa.");
  if (!z.nazov?.trim()) chyby.push("Chýba názov zamestnávateľa.");
  if (!v.vystavenie.zostavil?.trim() || !v.vystavenie.tel?.trim() || !v.vystavenie.mail?.trim())
    chyby.push("Vyplňte, kto formulár zostavil, telefón a e-mail.");
  for (const l of v.listy) {
    const kto = `${l.fo.meno} ${l.fo.priezvisko}`.trim() || "zamestnanec";
    if (!/^\d{9,10}$/.test(cisteRc(l.fo.rc))) chyby.push(`${kto}: chýba alebo je neplatné rodné číslo.`);
    if (!l.fo.priezvisko?.trim() || !l.fo.meno?.trim()) chyby.push(`${kto}: chýba meno alebo priezvisko.`);
    if (!l.typZec && l.typ !== "OD") chyby.push(`${kto}: vyberte typ zamestnanca.`);
    if (l.typ === "PA") {
      if (!l.datVznikPoist) chyby.push(`${kto}: chýba dátum vzniku poistenia.`);
      if (!l.miestoVykonuPrace) chyby.push(`${kto}: chýba miesto výkonu práce (kód obce).`);
      else if (!/^\d{6}$/.test(l.miestoVykonuPrace)) chyby.push(`${kto}: miesto výkonu práce je 6-miestny kód obce.`);
      if (!l.druhVykonavanejPrace) chyby.push(`${kto}: chýba druh vykonávanej práce (kód SK ISCO).`);
      else if (!/^\d{4,7}$/.test(l.druhVykonavanejPrace)) chyby.push(`${kto}: druh práce je kód SK ISCO s 4 až 7 číslicami.`);
      if (l.rozsahPracovnehoCasu == null || !(Number(l.rozsahPracovnehoCasu) > 0))
        chyby.push(`${kto}: chýba týždenný rozsah pracovného času (pri dohode bez určeného rozsahu 99,99).`);
      if (l.typZec === "ZEC" && !l.zecPomer) chyby.push(`${kto}: pri type ZEC vyberte typ právneho vzťahu.`);
      if (l.ucet?.sposobVyplaty === "0") {
        const iban = (l.ucet.iban ?? "").replace(/\s/g, "").toUpperCase();
        if (!IBAN.test(iban)) chyby.push(`${kto}: pri výplate na účet uveďte platný IBAN.`);
      }
      if (!l.adresa) chyby.push(`${kto}: chýba adresa trvalého pobytu.`);
      else if (!l.adresa.obec || !l.adresa.psc || !l.adresa.stat || !(l.adresa.oCislo || l.adresa.supCislo))
        chyby.push(`${kto}: adresa musí mať obec, PSČ, štát a číslo domu.`);
    }
    if (l.typ === "OD") {
      if (!l.datZaniku) chyby.push(`${kto}: chýba dátum zániku poistenia.`);
      if (l.druh !== "D" && !l.datVzniku) chyby.push(`${kto}: pri odhláške uveďte aj dátum vzniku poistenia.`);
      if (l.datVzniku && l.datZaniku && l.datZaniku < l.datVzniku)
        chyby.push(`${kto}: dátum zániku je pred dátumom vzniku.`);
    }
    if (l.typ === "ZM" && !l.datUplatnenia) chyby.push(`${kto}: chýba dátum, od ktorého zmena platí.`);
    if (l.typ === "PE" && !l.vznik && !l.zanik) chyby.push(`${kto}: zadajte začiatok alebo koniec prerušenia.`);
    if (l.typ === "ZP" && !l.datZruseniaPoist) chyby.push(`${kto}: chýba dátum zrušenia prihlásenia.`);
  }
  return chyby;
}

/** Čitateľný súhrn bez rodných čísel (do auditu a zoznamu odoslaných). */
export function suhrnRlfo(v: RlfoVstup): { pocet: number; typy: string[]; mena: string[] } {
  return {
    pocet: v.listy.length,
    typy: [...new Set(v.listy.map((l) => l.typ))],
    mena: v.listy.map((l) => `${l.fo.meno} ${l.fo.priezvisko}`.trim()),
  };
}
