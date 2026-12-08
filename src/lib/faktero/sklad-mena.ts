/*
  Cudzia mena na sklade.

  Dodací list môže byť v inej mene, než vedie firma sklad (česká firma dostane
  dodák v eurách, slovenská v korunách). Sklad sa oceňuje váženou nákupnou
  cenou v domácej mene firmy — do `unit_price`/`unit_cost` pohybu preto ide
  prepočítaná cena a pôvodná ostáva vedľa (`currency`, `unit_price_currency`,
  `exchange_rate`…), aby sa dalo ukázať, z čoho vznikla.

  Kurz je ten istý ako na dokladoch (`kurzy.ts`): česká firma kurz ČNB platný
  v deň dodania („CZK za 1 X“ → násobí sa), slovenská kurz ECB z predošlého
  dňa („X za 1 EUR“ → delí sa). Smer prepočtu rieši `domacejZaJednotku`.

  Čisté funkcie — server si kurz vypýta sám a sem len podá výsledok.
*/

import {
  denKurzu,
  domacaMena,
  domacejZaJednotku,
  krajinaKurzu,
  type KrajinaKurzu,
} from "./kurzy";

/** Presnosť jednotkovej ceny — rovnaká ako stĺpce `numeric(…,5)` skladu. */
const MIESTA_JEDNOTKOVEJ = 5;

const KOD_MENY = /^[A-Z]{3}$/;

/** Kód meny z dokladu: „eur“, „ €“, „Kč“ → ISO 4217; čo sa nedá rozoznať, je null. */
export function normalizujMenu(mena: unknown): string | null {
  const s = String(mena ?? "")
    .trim()
    .toUpperCase();
  if (!s) return null;
  if (s === "€") return "EUR";
  if (s === "KČ" || s === "KC" || s === ",-KČ") return "CZK";
  if (s === "$" || s === "US$") return "USD";
  if (s === "£") return "GBP";
  if (s === "ZŁ" || s === "ZL") return "PLN";
  if (s === "FT") return "HUF";
  return KOD_MENY.test(s) ? s : null;
}

export type KurzSkladu = {
  /** Kurz v zápise banky krajiny firmy (SK „X za 1 EUR“, CZ „CZK za 1 X“). */
  kurz: number;
  /** Deň, ku ktorému banka kurz vyhlásila. */
  den: string;
  /** ecb / cnb / bmf … — odkiaľ kurz je. */
  zdroj: string;
};

/** Treba prepočítavať? Prázdna mena dokladu = mena firmy. */
export function trebaPrepocetSkladu(
  menaDokladu: string | null | undefined,
  country: string | null | undefined,
): boolean {
  const m = normalizujMenu(menaDokladu);
  return Boolean(m) && m !== domacaMena(country);
}

/** Jednotková cena v cudzej mene → v domácej mene firmy. */
export function cenaVDomacej(
  cena: number,
  kurz: number,
  country: string | null | undefined,
): number {
  const zaJednotku = domacejZaJednotku(kurz, country);
  if (!(zaJednotku > 0)) throw new Error("Neplatný kurz.");
  const n = Number(cena) * zaJednotku;
  const k = 10 ** MIESTA_JEDNOTKOVEJ;
  return Math.round(n * k) / k;
}

export type PrepocetPolozky = {
  /** Cena v domácej mene — ide do `unit_price`/`unit_cost` a do oceňovania. */
  unit_price: number | null;
  /** Mena dokladu; null, keď je v mene firmy. */
  currency: string | null;
  unit_price_currency: number | null;
  exchange_rate: number | null;
  exchange_rate_date: string | null;
  exchange_rate_source: string | null;
};

/**
 * Prepočet ceny jednej položky dodacieho listu. Bez kurzu pri cudzej mene
 * radšej chyba než suma v nesprávnej mene — presne to sa stalo, keď sa
 * eurový dodák zapísal ako koruny.
 */
export function prepocitajCenuPolozky(
  cena: number | null | undefined,
  menaDokladu: string | null | undefined,
  country: string | null | undefined,
  kurz: KurzSkladu | null,
): PrepocetPolozky {
  const bez: PrepocetPolozky = {
    unit_price: cena == null ? null : Number(cena),
    currency: null,
    unit_price_currency: null,
    exchange_rate: null,
    exchange_rate_date: null,
    exchange_rate_source: null,
  };
  if (!trebaPrepocetSkladu(menaDokladu, country)) return bez;
  const mena = normalizujMenu(menaDokladu)!;
  if (!kurz || !(kurz.kurz > 0)) throw new ChybaKurzuSkladu(mena, domacaMena(country));
  return {
    unit_price: cena == null ? null : cenaVDomacej(Number(cena), kurz.kurz, country),
    currency: mena,
    unit_price_currency: cena == null ? null : Number(cena),
    exchange_rate: kurz.kurz,
    exchange_rate_date: kurz.den,
    exchange_rate_source: kurz.zdroj,
  };
}

/** Chýbajúci kurz — sklad sa nenaskladní, aby nevznikla suma v nesprávnej mene. */
export class ChybaKurzuSkladu extends Error {
  constructor(
    public mena: string,
    public domaca: string,
  ) {
    super(
      `Kurz ${mena} → ${domaca} k dátumu dodacieho listu nie je k dispozícii. Dodací list sa nenaskladnil — skúste to o chvíľu znova alebo zmeňte dátum či menu.`,
    );
    this.name = "ChybaKurzuSkladu";
  }
}

/** Ktorá banka kurz dáva — pre popis v UI. */
export function bankaKurzu(country: string | null | undefined): "ČNB" | "ECB" {
  return krajinaKurzu(country) === "CZ" ? "ČNB" : "ECB";
}

/**
 * Kurz v zápise banky, ktorá ho vyhlásila — tak, ako ho človek nájde na jej
 * stránke: ČNB „1 EUR = 24,39 CZK“ (pri lacných menách za 100 jednotiek),
 * ECB „1 EUR = 24,33 CZK“ (vždy za 1 euro).
 */
export function popisKurzu(
  mena: string,
  kurz: number,
  country: string | null | undefined,
  locale = "sk-SK",
): string {
  if (!(Number(kurz) > 0)) return "";
  const domaca = domacaMena(country);
  if (krajinaKurzu(country) === "SK") {
    return `1 ${domaca} = ${Number(kurz).toLocaleString(locale, { maximumFractionDigits: 6 })} ${mena}`;
  }
  const mnozstvo = kurz < 0.1 ? 100 : 1;
  const hodnota = Math.round(kurz * mnozstvo * 1e6) / 1e6;
  return `${mnozstvo} ${mena} = ${hodnota.toLocaleString(locale, { maximumFractionDigits: 6 })} ${domaca}`;
}

/** Dátum kurzu na obrazovku: „7. 12. 2026“. */
export function datumKurzu(den: string | null | undefined): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(den ?? ""));
  return m ? `${Number(m[3])}. ${Number(m[2])}. ${m[1]}` : "";
}

/**
 * Ktorý kurz sa na sklad použije: česká firma ČNB k dátumu dodacieho listu,
 * slovenská ECB z predošlého dňa (`denKurzu`, rovnako ako na faktúrach).
 * Server podľa toho volá `kurzPreDoklad`; tu je pravidlo, aby sa dalo otestovať.
 */
export function pravidloKurzuSkladu(
  country: string | null | undefined,
  datumDodacieho: string,
): { krajina: KrajinaKurzu; banka: "ČNB" | "ECB"; hranica: string } {
  const krajina = krajinaKurzu(country);
  return { krajina, banka: bankaKurzu(country), hranica: denKurzu(datumDodacieho, krajina) };
}

/** Názov banky podľa zdroja kurzu uloženého na pohybe. */
export function bankaZoZdroja(zdroj: string | null | undefined): string {
  const z = String(zdroj ?? "").toLowerCase();
  if (z === "cnb") return "ČNB";
  if (z === "bmf") return "BMF";
  return "ECB";
}

/**
 * Časti bubliny ku pohybu v cudzej mene — banka, deň a kurz; text vetou
 * „Kurz {banka} k {datum}: {kurz}“ skladá volajúci cez t(). Null pri pohybe
 * v mene firmy.
 */
export function kurzPohybu(
  p: {
    currency?: string | null;
    exchange_rate?: unknown;
    exchange_rate_date?: string | null;
    exchange_rate_source?: string | null;
  },
  country: string | null | undefined,
): { banka: string; datum: string; kurz: string } | null {
  const kurz = Number(p.exchange_rate);
  if (!p.currency || !(kurz > 0)) return null;
  return {
    banka: bankaZoZdroja(p.exchange_rate_source),
    datum: datumKurzu(p.exchange_rate_date),
    kurz: popisKurzu(p.currency, kurz, country),
  };
}
