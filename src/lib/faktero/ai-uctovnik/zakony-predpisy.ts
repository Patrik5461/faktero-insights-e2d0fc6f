/*
  Zoznam predpisov znalostnej bázy AI účtovníka (FAK-691, fáza 1).

  Zdroje sú len úradné a strojovo čitateľné:
    - SK: Slov-Lex (Ministerstvo spravodlivosti SR), statický portál
      https://static.slov-lex.sk/static/SK/ZZ/{rok}/{cislo}/ — zoznam znení je
      v `index.portal` (atribúty data-ucinnostod/do), text znenia v `{yyyymmdd}.html`
      s id prvkov `paragraf-49.odsek-2.pismeno-a`. Ten istý obsah číta aj nový
      portál www.slov-lex.sk (jeho `data-static` ukazuje na static.slov-lex.sk).
    - CZ: e-Sbírka (Ministerstvo vnitra ČR), otvorené dáta — SPARQL endpoint
      https://opendata.eselpoint.gov.cz/sparql nad tými istými údajmi ako denné
      dumpy; portál v llms.txt žiada neprechádzať ho hromadne, REST API chce kľúč.

  Opatrenie MF SR č. 23054/2002-92 (a rámcová účtová osnova v ňom) tu zámerne NIE JE:
  Slov-Lex má jeho konsolidované znenie (oznámenie 740/2002 Z. z.) len do roku 2014,
  hoci ho neskôr menili opatrenia 390/2014, 416/2015, 329/2017, 273/2018, 395/2018,
  409/2020, 37/2024 Z. z. a 22/2024 R. o. Staré znenie by AI citovala ako platné.
*/

export type Krajina = "SK" | "CZ";

export type ZdrojSlovLex = { typ: "slov-lex"; zbierka: "ZZ"; rok: number; cislo: number };
export type ZdrojEsbirka = { typ: "e-sbirka"; sbirka: "sb"; rok: number; cislo: number };

export type Predpis = {
  /** Stabilný kľúč, napr. `sk-222-2004`. */
  id: string;
  krajina: Krajina;
  /** Číslo predpisu tak, ako sa cituje: `222/2004 Z. z.`, `235/2004 Sb.` */
  cislo: string;
  /** Skratka v rámci krajiny (ZDPH, ZDP, ZoU…). */
  skratka: string;
  /** Plný názov. */
  nazov: string;
  /** Časť citácie za číslom: „o DPH“, „Obchodný zákonník“. */
  citacia_nazov: string;
  /** Ďalšie spôsoby, akými ľudia predpis volajú (bez diakritiky, malé písmená). */
  aliasy: string[];
  zdroj: ZdrojSlovLex | ZdrojEsbirka;
};

export const PREDPISY: Predpis[] = [
  {
    id: "sk-222-2004",
    krajina: "SK",
    cislo: "222/2004 Z. z.",
    skratka: "ZDPH",
    nazov: "Zákon o dani z pridanej hodnoty",
    citacia_nazov: "o DPH",
    aliasy: [
      "zdph",
      "zakon o dph",
      "zakona o dph",
      "zakon o dani z pridanej hodnoty",
      "zakona o dani z pridanej hodnoty",
    ],
    zdroj: { typ: "slov-lex", zbierka: "ZZ", rok: 2004, cislo: 222 },
  },
  {
    id: "sk-595-2003",
    krajina: "SK",
    cislo: "595/2003 Z. z.",
    skratka: "ZDP",
    nazov: "Zákon o dani z príjmov",
    citacia_nazov: "o dani z príjmov",
    aliasy: ["zdp", "zakon o dani z prijmov", "zakona o dani z prijmov", "zakon o dani z prijmu"],
    zdroj: { typ: "slov-lex", zbierka: "ZZ", rok: 2003, cislo: 595 },
  },
  {
    id: "sk-431-2002",
    krajina: "SK",
    cislo: "431/2002 Z. z.",
    skratka: "ZoU",
    nazov: "Zákon o účtovníctve",
    citacia_nazov: "o účtovníctve",
    aliasy: ["zou", "zakon o uctovnictve", "zakona o uctovnictve"],
    zdroj: { typ: "slov-lex", zbierka: "ZZ", rok: 2002, cislo: 431 },
  },
  {
    id: "sk-563-2009",
    krajina: "SK",
    cislo: "563/2009 Z. z.",
    skratka: "DP",
    nazov: "Zákon o správe daní (daňový poriadok)",
    citacia_nazov: "o správe daní (daňový poriadok)",
    aliasy: [
      "dp",
      "danovy poriadok",
      "danoveho poriadku",
      "zakon o sprave dani",
      "zakona o sprave dani",
    ],
    zdroj: { typ: "slov-lex", zbierka: "ZZ", rok: 2009, cislo: 563 },
  },
  {
    id: "sk-513-1991",
    krajina: "SK",
    cislo: "513/1991 Zb.",
    skratka: "ObZ",
    nazov: "Obchodný zákonník",
    citacia_nazov: "Obchodný zákonník",
    aliasy: ["obz", "obchz", "obchodny zakonnik", "obchodneho zakonnika"],
    zdroj: { typ: "slov-lex", zbierka: "ZZ", rok: 1991, cislo: 513 },
  },
  {
    id: "cz-235-2004",
    krajina: "CZ",
    cislo: "235/2004 Sb.",
    skratka: "ZDPH",
    nazov: "Zákon o dani z přidané hodnoty",
    citacia_nazov: "o dani z přidané hodnoty",
    aliasy: [
      "zdph",
      "zakon o dph",
      "zakona o dph",
      "zakon o dani z pridane hodnoty",
      "zakona o dani z pridane hodnoty",
    ],
    zdroj: { typ: "e-sbirka", sbirka: "sb", rok: 2004, cislo: 235 },
  },
  {
    id: "cz-586-1992",
    krajina: "CZ",
    cislo: "586/1992 Sb.",
    skratka: "ZDP",
    nazov: "Zákon o daních z příjmů",
    citacia_nazov: "o daních z příjmů",
    aliasy: ["zdp", "zakon o danich z prijmu", "zakona o danich z prijmu"],
    zdroj: { typ: "e-sbirka", sbirka: "sb", rok: 1992, cislo: 586 },
  },
  {
    id: "cz-563-1991",
    krajina: "CZ",
    cislo: "563/1991 Sb.",
    skratka: "ZU",
    nazov: "Zákon o účetnictví",
    citacia_nazov: "o účetnictví",
    aliasy: ["zu", "zou", "zakon o ucetnictvi", "zakona o ucetnictvi"],
    zdroj: { typ: "e-sbirka", sbirka: "sb", rok: 1991, cislo: 563 },
  },
];

export function predpisPodlaId(id: string): Predpis | undefined {
  return PREDPISY.find((p) => p.id === id);
}
