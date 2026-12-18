/**
 * Postavenie firmy k DPH — platiteľ, alebo len registrovaná osoba.
 *
 * Doteraz sa to odvodzovalo z vyplneného IČ DPH a to je nesprávne: osoba
 * registrovaná podľa § 7 (nadobudnutie tovaru z EÚ) alebo § 7a (služby v rámci
 * EÚ) IČ DPH dostane, ale platiteľom nie je — faktúry vystavuje bez dane a daň
 * odvádza len zo svojich nákupov. Z registrov sa pritom ťahá iba IČ DPH, typ
 * registrácie v nich nie je, takže ho musí zadať človek.
 *
 * Preto sú na firme dve polia: `vat_payer` (zaškrtávacie „som platiteľ“) a
 * `vat_scheme` (podľa ktorého paragrafu). Pravdou je schéma — zaškrtnutie je
 * len jej zjednodušenie a vždy sa z nej dá dopočítať.
 */

import {
  historickeSadzby,
  krajinaDane,
  sadzbyKrajiny,
  vatRateOptions,
  type KrajinaDane,
} from "./vat-rates";
import { sadzbyStatu, zakladnaSadzbaStatu } from "./sadzby-eu";

export type SchemaDph =
  | "sk_neplatitel"
  | "sk_4"
  | "sk_4b"
  | "sk_5"
  | "sk_7"
  | "sk_7a"
  | "cz_neplatce"
  | "cz_platce"
  | "cz_identifikovana"
  | "de_regel"
  | "de_kleinunternehmer";

type Zaznam = {
  kod: SchemaDph;
  krajina: KrajinaDane;
  /** Do rozbaľovacieho zoznamu. */
  nazov: string;
  /** Vysvetlenie pod zoznamom — komu tá možnosť patrí. */
  popis: string;
  platitel: boolean;
  /** Registrácii patrí IČ DPH, aj keď firma platiteľom nie je. */
  maIcDph: boolean;
  /** Veta na doklad. Platiteľ ju nemá — na jeho faktúre je daň vyčíslená. */
  textNaDoklad: string | null;
};

const ZAZNAMY: Zaznam[] = [
  {
    kod: "sk_4",
    krajina: "SK",
    nazov: "Platiteľ DPH podľa § 4",
    popis: "Bežná registrácia tuzemskej firmy — faktúry sa vystavujú s DPH.",
    platitel: true,
    maIcDph: true,
    textNaDoklad: null,
  },
  {
    kod: "sk_4b",
    krajina: "SK",
    nazov: "Platiteľ DPH – skupinová registrácia podľa § 4b",
    popis: "Viac firiem registrovaných ako jeden platiteľ so spoločným IČ DPH.",
    platitel: true,
    maIcDph: true,
    textNaDoklad: null,
  },
  {
    kod: "sk_5",
    krajina: "SK",
    nazov: "Platiteľ DPH podľa § 5 (zahraničná osoba)",
    popis: "Zahraničná osoba registrovaná na Slovensku.",
    platitel: true,
    maIcDph: true,
    textNaDoklad: null,
  },
  {
    kod: "sk_7",
    krajina: "SK",
    nazov: "Registrovaná osoba podľa § 7 (nadobudnutie tovaru z EÚ)",
    popis:
      "IČ DPH má, platiteľom nie je — faktúry vystavuje bez dane, daň platí z tovaru nadobudnutého z EÚ.",
    platitel: false,
    maIcDph: true,
    textNaDoklad:
      "Dodávateľ nie je platiteľom DPH, je registrovaný podľa § 7 zákona č. 222/2004 Z. z. o DPH.",
  },
  {
    kod: "sk_7a",
    krajina: "SK",
    nazov: "Registrovaná osoba podľa § 7a (služby v rámci EÚ)",
    popis: "IČ DPH pre služby prijaté z EÚ alebo dodané do EÚ. Faktúry sa vystavujú bez dane.",
    platitel: false,
    maIcDph: true,
    textNaDoklad:
      "Dodávateľ nie je platiteľom DPH, je registrovaný podľa § 7a zákona č. 222/2004 Z. z. o DPH.",
  },
  {
    kod: "sk_neplatitel",
    krajina: "SK",
    nazov: "Neplatiteľ DPH",
    popis: "Bez registrácie. Faktúry sa vystavujú bez dane.",
    platitel: false,
    maIcDph: false,
    textNaDoklad: "Dodávateľ nie je platiteľom DPH.",
  },
  {
    kod: "cz_platce",
    krajina: "CZ",
    nazov: "Plátce DPH (§ 6 zákona o DPH)",
    popis: "Bežná registrácia — faktury se vystavují s DPH.",
    platitel: true,
    maIcDph: true,
    textNaDoklad: null,
  },
  {
    kod: "cz_identifikovana",
    krajina: "CZ",
    nazov: "Identifikovaná osoba (§ 6g–6l)",
    popis: "DIČ pro plnění z EU má, plátcem není — faktury se vystavují bez daně.",
    platitel: false,
    maIcDph: true,
    textNaDoklad: "Dodavatel není plátcem DPH, je identifikovanou osobou podle zákona o DPH.",
  },
  {
    kod: "cz_neplatce",
    krajina: "CZ",
    nazov: "Neplátce DPH",
    popis: "Bez registrace. Faktury se vystavují bez daně.",
    platitel: false,
    maIcDph: false,
    textNaDoklad: "Dodavatel není plátcem DPH.",
  },
  /*
    Nemecko rozlišuje len dve postavenia. USt-IdNr. pri nich nie je znakom
    platiteľa: Regelbesteuerung sa môže zaobísť len so Steuernummer a
    Kleinunternehmer ju môže mať kvôli nákupom z EÚ — preto `maIcDph: false`
    a upozornenia na chýbajúce IČ DPH sa pre DE nezobrazujú.
  */
  {
    kod: "de_regel",
    krajina: "DE",
    nazov: "Regelbesteuerung (platiteľ USt)",
    popis: "Bežné zdaňovanie podľa UStG — faktúry sa vystavujú s DPH (USt) 19 % alebo 7 %.",
    platitel: true,
    maIcDph: false,
    textNaDoklad: null,
  },
  {
    kod: "de_kleinunternehmer",
    krajina: "DE",
    nazov: "Kleinunternehmer (§ 19 UStG)",
    popis:
      "Malý podnikateľ podľa § 19 UStG — faktúry sa vystavujú bez DPH a s povinnou vetou o oslobodení.",
    platitel: false,
    maIcDph: false,
    textNaDoklad: "Gemäß § 19 UStG wird keine Umsatzsteuer berechnet.",
  },
];

const PODLA_KODU = new Map<SchemaDph, Zaznam>(ZAZNAMY.map((z) => [z.kod, z]));

export function jeSchemaDph(kod: unknown): kod is SchemaDph {
  return typeof kod === "string" && PODLA_KODU.has(kod as SchemaDph);
}

/** Možnosti do výberu: pre danú krajinu a podľa toho, či je zaškrtnuté „platiteľ“. */
export function schemyKrajiny(krajina: KrajinaDane, platitel: boolean): Zaznam[] {
  return ZAZNAMY.filter((z) => z.krajina === krajina && z.platitel === platitel);
}

export function schema(kod: SchemaDph): Zaznam {
  return PODLA_KODU.get(kod)!;
}

export function nazovSchemy(kod: SchemaDph): string {
  return schema(kod).nazov;
}

export function jePlatitel(kod: SchemaDph): boolean {
  return schema(kod).platitel;
}

/** Prvá možnosť pre krajinu a zaškrtnutie — predvolí sa pri prepnutí. */
export function predvolenaSchema(krajina: KrajinaDane, platitel: boolean): SchemaDph {
  const moznosti = schemyKrajiny(krajina, platitel);
  // Neplatiteľ je najčastejšie bez registrácie. Prvá v zozname je registrácia
  // s IČ DPH (§ 7 / identifikovaná osoba) — tá sa predvoliť nesmie, inak by
  // obyčajný neplatiteľ mal na faktúrach vetu o registrácii, ktorú nemá.
  if (!platitel) return (moznosti.find((m) => !m.maIcDph) ?? moznosti[0]).kod;
  return moznosti[0].kod;
}

/**
 * Schéma, ktorá po zmene krajiny alebo zaškrtnutia stále dáva zmysel.
 *
 * Pri prepnutí z Česka na Slovensko by inak ostalo `cz_platce` a firma by mala
 * uložený režim, ktorý pre ňu vôbec neplatí.
 */
export function zosuladSchemu(
  kod: SchemaDph | null | undefined,
  krajina: KrajinaDane,
  platitel: boolean,
): SchemaDph {
  if (kod && jeSchemaDph(kod)) {
    const z = schema(kod);
    if (z.krajina === krajina && z.platitel === platitel) return kod;
  }
  return predvolenaSchema(krajina, platitel);
}

export type FirmaDph = {
  country?: string | null;
  ic_dph?: string | null;
  vat_payer?: boolean | null;
  vat_scheme?: string | null;
  /** Prvý deň platiteľstva (registrácia, aj spätná). Prázdne = odjakživa. */
  vat_payer_od?: string | null;
  /** Posledný deň platiteľstva (zrušenie registrácie). Prázdne = doteraz. */
  vat_payer_do?: string | null;
};

export type RezimDph = {
  krajina: KrajinaDane;
  schema: SchemaDph;
  platitel: boolean;
  /** Veta, ktorá musí ísť na doklad; platiteľ ju nemá. */
  textNaDoklad: string | null;
  /** `companies.vat_payer_od` — od tohto dňa (DUZP) je firma platiteľ. */
  platitelOd?: string | null;
  /** `companies.vat_payer_do` — do tohto dňa (DUZP) vrátane bola firma platiteľ. */
  platitelDo?: string | null;
};

/**
 * Režim z riadku firmy.
 *
 * Firmy založené pred zavedením tejto voľby nemajú `vat_scheme` vyplnené, a tie
 * musia ostať pri starom správaní: kto má IČ DPH, ten fakturuje s daňou.
 */
export function rezimFirmy(firma: FirmaDph | null | undefined): RezimDph {
  const krajina = krajinaDane(firma?.country);
  const platitelPodlaPola = firma?.vat_payer ?? Boolean(String(firma?.ic_dph ?? "").trim());
  const kod = jeSchemaDph(firma?.vat_scheme)
    ? (firma!.vat_scheme as SchemaDph)
    : predvolenaSchema(krajina, platitelPodlaPola);
  const z = schema(kod);
  return {
    krajina,
    schema: kod,
    platitel: z.platitel,
    textNaDoklad: z.textNaDoklad,
    platitelOd: den10(firma?.vat_payer_od),
    platitelDo: den10(firma?.vat_payer_do),
  };
}

function den10(d: string | null | undefined): string | null {
  const s = String(d ?? "").slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
}

/**
 * Deň, podľa ktorého sa rozhoduje platiteľstvo pri konkrétnom doklade:
 * dátum dodania (DUZP), a keď chýba, dátum vystavenia.
 */
export function denPlatitelstva(doklad: {
  delivery_date?: string | null;
  issue_date?: string | null;
}): string | null {
  return den10(doklad.delivery_date) ?? den10(doklad.issue_date);
}

/**
 * Bola firma k danému dňu platiteľ DPH?
 *
 * Dnešné postavenie (`vat_payer` / `vat_scheme`) platí pre celé obdobie,
 * pokiaľ nie sú vyplnené hranice:
 *  - platiteľ s `vat_payer_od` (aj spätná registrácia) — pred týmto dňom bol
 *    neplatiteľ;
 *  - neplatiteľ s `vat_payer_do` (zrušená registrácia) — do tohto dňa vrátane
 *    bol platiteľ (a ak má aj `vat_payer_od`, tak len v rozpätí od–do).
 * Bez dňa (doklad ešte nemá dátum) rozhoduje dnešné postavenie.
 * Prázdne hranice = presne doterajšie správanie.
 */
export function platitelKuDnu(
  firma: FirmaDph | RezimDph | null | undefined,
  den: string | null | undefined,
): boolean {
  return rezimKuDnu(jeRezim(firma) ? firma : rezimFirmy(firma), den).platitel;
}

/** Má firma vyplnené „platiteľ od“ alebo „platiteľ do“? Bez nich sa nič nemení. */
export function maHranicePlatitelstva(firma: FirmaDph | RezimDph | null | undefined): boolean {
  if (!firma) return false;
  if (jeRezim(firma)) return Boolean(firma.platitelOd || firma.platitelDo);
  return Boolean(den10(firma.vat_payer_od) || den10(firma.vat_payer_do));
}

/**
 * Náhrada za staré `firma.vat_payer !== false` pri konkrétnom doklade: bez
 * vyplnených hraníc presne to isté (prázdne `vat_payer` = platiteľ), s nimi
 * postavenie k dňu dokladu (`platitelKuDnu`).
 */
export function vatPayerKuDnu(firma: FirmaDph | null | undefined, den: string | null | undefined): boolean {
  return maHranicePlatitelstva(firma) ? platitelKuDnu(firma, den) : firma?.vat_payer !== false;
}

/**
 * Doklad z obdobia, keď firma (s vyplnenými hranicami) platiteľom nebola —
 * do priznania, KV ani odpočtu nepatrí. Bez hraníc vždy `false`, aby sa
 * správanie firiem bez dátumu nezmenilo (ani neplatiteľov, ktorí výkazy
 * používajú pre § 7 / § 7a).
 */
export function mimoObdobiaPlatitelstva(
  firma: FirmaDph | null | undefined,
  den: string | null | undefined,
): boolean {
  return maHranicePlatitelstva(firma) && Boolean(den10(den)) && !platitelKuDnu(firma, den);
}

function jeRezim(x: unknown): x is RezimDph {
  return Boolean(x && typeof x === "object" && "schema" in (x as object) && "krajina" in (x as object));
}

/**
 * Režim, ktorý platil k dňu dokladu. Mimo obdobia platiteľstva dostane doklad
 * vetu neplatiteľa krajiny (bez registrácie); v období, keď bol dnešný
 * neplatiteľ ešte platiteľom, sa správa ako bežný platiteľ krajiny.
 */
export function rezimKuDnu(rezim: RezimDph, den: string | null | undefined): RezimDph {
  const d = den10(den);
  const od = rezim.platitelOd ?? null;
  const doDna = rezim.platitelDo ?? null;
  if (!d || (!od && !doDna)) return rezim;
  const poOd = !od || d >= od;
  const platitel = rezim.platitel ? poOd : Boolean(doDna && d <= doDna && poOd);
  if (platitel === rezim.platitel) return rezim;
  const z = schema(predvolenaSchema(rezim.krajina, platitel));
  return { ...rezim, schema: z.kod, platitel, textNaDoklad: z.textNaDoklad };
}

/** Vysvetlenie pod výberom — aby sa nemuselo hľadať v zákone. */
export function popisSchemy(kod: SchemaDph): string {
  return schema(kod).popis;
}

/** Registrácia, ku ktorej patrí IČ DPH. Neplatiteľ bez registrácie ho nemá. */
export function maMatIcDph(kod: SchemaDph): boolean {
  return schema(kod).maIcDph;
}

/*
  Sadzby na doklade, ktorý firma vystavuje.

  Neplatiteľ daň nevyčísľuje vôbec — ani registrovaná osoba podľa § 7 či § 7a,
  hoci IČ DPH má. Ponúkať mu 23 % by znamenalo tichú výzvu vystaviť faktúru,
  ktorú by musel opravovať.
*/
export function sadzbyRezimu(rezim: RezimDph, den?: string | null): number[] {
  return rezim.platitel ? sadzbyKrajiny(rezim.krajina, den) : [0];
}

export function zakladnaSadzbaRezimu(rezim: RezimDph, den?: string | null): number {
  return sadzbyRezimu(rezim, den)[0];
}

/**
 * Sadzby do rozbaľovacieho zoznamu pri úprave.
 * Sadzba, ktorú položka už nesie, ostáva v ponuke aj u neplatiteľa — inak by sa
 * pri otvorení staršieho dokladu ticho prepla na nulu.
 */
export function moznostiSadziebRezimu(
  rezim: RezimDph,
  aktualna?: number | null,
  den?: string | null,
): number[] {
  if (rezim.platitel) return vatRateOptions(rezim.krajina, aktualna, den);
  const a = aktualna == null ? null : Number(aktualna);
  return a && a > 0 ? [0, a] : [0];
}

/**
 * Sadzby do rozbaľovacieho zoznamu rozdelené na platné a historické.
 *
 * Faktúra k starej zálohovej faktúre alebo oprava dokladu spred zmeny zákona
 * nesie sadzbu, ktorá vtedy platila — bez nej sa taký doklad nedá vystaviť
 * správne. Historické sadzby sú v zozname zvlášť, aby si ich nikto nevybral
 * omylom namiesto dnešných.
 */
export function sadzbyDoVyberu(
  rezim: RezimDph,
  aktualna?: number | null,
  den?: string | null,
): { platne: number[]; historicke: { sadzba: number; doRoku: number }[] } {
  const platne = moznostiSadziebRezimu(rezim, aktualna, den);
  if (!rezim.platitel) return { platne, historicke: [] };
  const historicke = historickeSadzby(rezim.krajina, den).filter((h) => !platne.includes(h.sadzba));
  return { platne, historicke };
}

/**
 * Sadzba riadku, ktorý do dokladu práve pribudol — prázdny riadok, produkt
 * z cenníka, riadok od AI či z kópie iného dokladu.
 *
 * Neplatiteľ dostane vždy 0 % — sadzba produktu (u platiteľa 23 %) by mu
 * inak prešla do faktúry. Pri OSS rozhoduje štát spotreby: sadzba produktu
 * ostane, len ak v tom štáte existuje, inak základná sadzba štátu. Platiteľ
 * si nechá sadzbu produktu, ak v jeho krajine k danému dňu platí, inak
 * dostane základnú.
 */
export function sadzbaNovehoRiadku(
  rezim: RezimDph,
  moznosti: {
    ossKrajina?: string | null;
    sadzbaProduktu?: number | string | null;
    den?: string | null;
    /** Prenesenie daňovej povinnosti na celom doklade — daň sa nevyčísľuje. */
    reverseCharge?: boolean;
  } = {},
): number {
  if (!rezim.platitel || moznosti.reverseCharge) return 0;
  const p =
    moznosti.sadzbaProduktu === null ||
    moznosti.sadzbaProduktu === undefined ||
    moznosti.sadzbaProduktu === ""
      ? null
      : Number(moznosti.sadzbaProduktu);
  const platna = (zoznam: number[]) =>
    p !== null && Number.isFinite(p) && zoznam.some((x) => Math.abs(x - p) < 0.001);
  if (moznosti.ossKrajina) {
    const zoznam = sadzbyStatu(moznosti.ossKrajina);
    return platna(zoznam) ? (p as number) : zakladnaSadzbaStatu(moznosti.ossKrajina);
  }
  const zoznam = sadzbyRezimu(rezim, moznosti.den);
  return platna(zoznam) ? (p as number) : zoznam[0];
}

/**
 * Riadky s DPH na doklade neplatiteľa — odoslanie ich musí zastaviť skôr,
 * než narazia na poistku v databáze. Prenesenie (riadok aj doklad) daň
 * nevyčísľuje, tam sa sadzba neráta.
 */
export function riadkySDphNeplatitela<
  T extends { vat_rate?: number | string | null; prenesenie?: boolean },
>(rezim: RezimDph, riadky: T[], reverseCharge = false): T[] {
  if (rezim.platitel || reverseCharge) return [];
  return riadky.filter((r) => !r.prenesenie && Number(r.vat_rate ?? 0) !== 0);
}

/** Predpona IČ DPH krajiny (Grécko má v IČ DPH „EL“, nie „GR“). */
export function predponaIcDph(krajina: string): string {
  const k = String(krajina ?? "").toUpperCase();
  return k === "GR" ? "EL" : k;
}

/**
 * Prečo IČ DPH odberateľa nestačí na dodanie do iného štátu EÚ (eu_b2b),
 * alebo `null`, keď je v poriadku. Tuzemské je IČ DPH krajiny firmy — pre
 * českú firmu teda CZ, nie SK (slovenský odberateľ je pre ňu iný štát EÚ).
 */
export function chybaIcDphPreDodanieDoEu(
  icDph: string | null | undefined,
  krajinaFirmy: string,
): null | "chyba" | "format" | "tuzemske" {
  const v = String(icDph ?? "")
    .trim()
    .replace(/\s+/g, "");
  if (!v) return "chyba";
  if (!/^[A-Z]{2}[A-Z0-9]{2,}$/i.test(v)) return "format";
  if (v.slice(0, 2).toUpperCase() === predponaIcDph(krajinaFirmy)) return "tuzemske";
  return null;
}
