/*
  Doklady so zaúčtovaním v jednom tvare pre všetky účtovné programy.

  Pohoda má vlastný export (`export.server.ts`) a kódy predkontácií berie
  priamo. Omega, Money S3, ABRA Flexi a súpiska CSV potrebujú to isté
  rozhodnutie — ktorá predkontácia, aké členenie, ktorá časť dane sa
  odpočíta, kam ide bloček — len ho zapisujú inak. Tu sa preto rozhodne raz:
  vystavená faktúra, prijatá faktúra aj bloček sa prevedú na `DokladUctovania`
  s riadkami zaúčtovania po sadzbách a kódoch.

  Poradie kódov je rovnaké ako pri Pohode: kód na doklade (alebo na položke
  či riadku rozúčtovania), pravidlo automatického účtovania, kategória nákladu, predvolený
  kód druhu dokladu. Čisté funkcie bez databázy.
*/

import { dovodBlokuEfaktury } from "./efaktura/odpoved-efaktury";
import { jeSamozdanenie } from "./datum-prijatia";
import { riadkyDokladu, rozpisBlocku, type OdpocetVozidla, type RozpisSadzby } from "./rozuctovanie";
import { platneRozuctovanieVystavenej } from "./rozuctovanie-vystavenej";
import { vsPrijatej, vsVystavenej } from "@/lib/faktero/variabilny-symbol";
import { odpocetDokladu } from "./vozidlo-odpocet";
import { kodStatu } from "./company-autofill";
import {
  jePrenesenieCele,
  jeSamozdanenieCele,
  polozkyPrijatej,
  rozpisPrijatej,
  sadzbaSamozdanenia,
} from "./prijate-do-pohody";
import {
  maPopisPrijatej,
  nazvyPoloziek,
  popisZPoznamky,
  textPrijatejFaktury,
  textZNazvov,
} from "./text-dokladu";
import { kodPokladneDokladu } from "./pokladne";
import { datumyPrijateho, type DatumOdpoctu, type DatumZapisu } from "./export-nastavenia";
import {
  odpoctyZapisatelne,
  sumaOdpoctov,
  suhrnOdpoctov,
  type OdpocetZalohy,
} from "./zalohy-odpocty";
import { jePrijatyDanovyDoklad, NAZOV_PRIJATEHO_DANOVEHO } from "./prijaty-danovy-doklad";

export type AgendaUctovania = "vystavena" | "prijata" | "doklad";
/** Ako ide doklad do účtovníctva: faktúra, pokladničný doklad alebo interný doklad. */
export type FormaUctovania = "faktura" | "pokladna" | "interny";

export type RiadokUctovania = {
  sadzba: number;
  /** Kladné sumy; dobropis sa pozná podľa `druh`. */
  zaklad: number;
  dph: number;
  predkontacia: string | null;
  clenenie: string | null;
  kv: string | null;
  /** Či si firma z tohto riadku odpočíta DPH (bez odpočtu ide daň do nákladu). */
  odpocet: boolean;
  text: string | null;
};

export type PolozkaUctovania = {
  nazov: string;
  mnozstvo: number;
  mj: string | null;
  /** Jednotková cena bez DPH. */
  cena: number;
  sadzba: number;
  zaklad: number;
  dph: number;
  predkontacia: string | null;
  clenenie: string | null;
};

export type PartnerUctovania = {
  nazov: string;
  ico: string | null;
  dic: string | null;
  icDph: string | null;
  ulica: string | null;
  mesto: string | null;
  psc: string | null;
  stat: string | null;
  iban: string | null;
  email: string | null;
};

export type DokladUctovania = {
  id: string;
  agenda: AgendaUctovania;
  druh: "faktura" | "zaloha" | "dobropis";
  forma: FormaUctovania;
  /** Číslo vo Fakteri (vystavená) alebo číslo dodávateľa (prijatá, bloček). */
  cislo: string;
  vs: string | null;
  ks: string | null;
  ss: string | null;
  /** Pri dobropise číslo opravovanej faktúry. */
  opravuje: string | null;
  datumVystavenia: string | null;
  datumDodania: string | null;
  datumSplatnosti: string | null;
  datumPrijatia: string | null;
  /**
   * Dátum odpočtu DPH prijatého dokladu (prijatá faktúra, bloček) podľa voľby
   * „Dátum odpočtu" v nastaveniach exportu — rovnako ako `dateTax` v Pohode.
   * Z uzamknutého obdobia ide na deň po uzávierke. Vystavená faktúra null.
   */
  datumOdpoctu?: string | null;
  /**
   * Výslovný dátum daňovej povinnosti z dokladu (`datum_dph`, prijatá aj
   * vystavená). Ak je, programy ho dostanú ako dátum DPH namiesto DUZP;
   * prázdny = doterajšie pravidlo.
   */
  datumDph?: string | null;
  /** Dátum zaúčtovania, keď doklad patrí do uzamknutého obdobia; inak null. */
  datumZauctovania: string | null;
  mena: string;
  kurz: number | null;
  platba: string | null;
  partner: PartnerUctovania;
  zaklad: number;
  dph: number;
  celkom: number;
  /** Zaokrúhlenie: rozdiel celkovej sumy a súčtu riadkov. */
  zaokruhlenie: number;
  riadky: RiadokUctovania[];
  /** Riadky majú rôzne kódy (ručné rozúčtovanie, pomer alebo kódy po položkách). */
  rozuctovany: boolean;
  predkontacia: string | null;
  clenenie: string | null;
  kv: string | null;
  stredisko: string | null;
  cinnost: string | null;
  zakazka: string | null;
  rad: string | null;
  pokladna: string | null;
  /**
   * Text dokladu (`text-dokladu.ts`). Prijatá faktúra: predmet → položky →
   * „Faktúra č.“. Bloček: názvy položiek → dodávateľ s číslom; pred ne patrí
   * `popis` a názov účtovnej položky, ktorý pozná až builder s číselníkom.
   */
  text: string;
  /** Popis dokladu od človeka (poznámka bez systémových viet) — len bloček. */
  popis?: string | null;
  poznamka: string | null;
  intPoznamka: string | null;
  prenesenieDph: boolean;
  /** Odpočet zaplatenej zálohy na vyúčtovacej faktúre (kladná suma s DPH). */
  odpocetZalohy: number;
  /**
   * Daňový doklad k prijatej platbe (záloha). Nie je to tržba — účtuje sa
   * len daň zo zálohy (MD 324 / D 343), tržbu prinesie až vyúčtovacia faktúra.
   */
  dokladKPlatbe?: boolean;
  /** Odpočet zdanenej zálohy je zapísaný ako záporné riadky (so zálohovou predkontáciou). */
  odpocetVRiadkoch?: boolean;
  /**
   * Druh prenesenia na vystavenej faktúre (`domestic_69`, `eu_b2b`, `export`)
   * a čo sa do EÚ dodáva (tovar, služba, trojstranný obchod). DATEV podľa
   * toho volí výnosový účet — dodanie tovaru a služba do EÚ majú iný.
   */
  prenosTyp?: string | null;
  euPlnenie?: string | null;
  /** Predaj spotrebiteľovi v EÚ s daňou cez OSS. */
  oss?: boolean;
  /**
   * Režim DPH prijatej faktúry z formulára (`tuzemsko`, `samozdanenie`,
   * `nadobudnutie`, `dovoz`, `bez_dane`) — nadobudnutie tovaru z EÚ sa
   * v DATEV účtuje inak než služba v prenesení.
   */
  dphRezim?: string | null;
  polozky: PolozkaUctovania[];
  /** Prijatá faktúra nepatrí firme (iný odberateľ) — do účtovníctva nejde. */
  odberatelNesedi?: boolean;
  /** eFaktúra čaká na schválenie alebo je odmietnutá dodávateľovi (FAK-689) — text prekážky. */
  efakturaBlok?: string | null;
};

/** Kód predkontácie s účtami (MD/Dal) z číselníka firmy. */
export type KodUctovania = {
  kod: string;
  /** Agenda Pohody z číselníka („“ = všetky); kód sa hľadá podľa agendy dokladu (`kodPreDoklad`). */
  agenda?: string;
  popis: string | null;
  ucetMd: string | null;
  ucetD: string | null;
};

export type NastaveniaUctovania = {
  predkontacia?: string | null;
  predkontaciaZaloha?: string | null;
  predkontaciaDobropis?: string | null;
  clenenieDph?: string | null;
  clenenieDphPdp?: string | null;
  predkontaciaPrijata?: string | null;
  clenenieDphPrijata?: string | null;
  /** Členenie DPH prijatej faktúry v prenesení daňovej povinnosti. */
  clenenieDphPrijataPdp?: string | null;
  predkontaciaDoklady?: string | null;
  clenenieDphDoklady?: string | null;
  predkontaciaPokladna?: string | null;
  podlaKategorie?: Record<string, { predkontacia?: string | null; clenenie?: string | null }>;
  pomeryPredkontacii?: Record<string, unknown>;
  /** Vozidlo → krátený odpočet DPH (zmiešané použitie 50 %), pre doklady s `vehicle_id`. */
  odpocetVozidiel?: Record<string, OdpocetVozidla>;
  blockyPodlaPlatby?: boolean;
  stredisko?: string | null;
  radPrijate?: string | null;
  radDoklady?: string | null;
  radPokladna?: string | null;
  radInterne?: string | null;
  pokladna?: string | null;
  /** id pokladne → skratka (viac pokladní); doklad nesie `pokladna_id`. */
  pokladneKody?: Record<string, string>;
  pokladneMeny?: Record<string, string>;
  zamknuteDo?: string | null;
  /** Voľby „Dátum zápisu" a „Dátum odpočtu" z nastavení exportu (predvolene vyhotovenie a dodanie). */
  datumZapisu?: DatumZapisu;
  datumOdpoctu?: DatumOdpoctu;
  zakazkyDokladov?: Record<string, string>;
  /** Krajina firmy (`companies.country`) — základná sadzba samozdanenia. */
  krajina?: string | null;
};

const r2 = (n: number) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
const t = (v: unknown) => {
  const s = String(v ?? "").trim();
  return s || null;
};

/** Dátum zaúčtovania pre doklad z uzamknutého obdobia (deň po uzávierke). */
export function datumPoUzavierke(datum: unknown, zamknuteDo: unknown): string | null {
  const d = String(datum ?? "").slice(0, 10);
  const z = String(zamknuteDo ?? "").slice(0, 10);
  if (!d || !z || d > z) return null;
  const n = new Date(`${z}T00:00:00Z`);
  n.setUTCDate(n.getUTCDate() + 1);
  return n.toISOString().slice(0, 10);
}

/**
 * Dátum odpočtu DPH prijatého dokladu podľa nastavenia exportu (ako Pohoda
 * `dateTax`); do uzamknutého obdobia sa nezapíše — posunie sa za uzávierku.
 */
export function datumOdpoctuPrijateho(
  d: { vystavenie: unknown; dodanie: unknown; dorucenie: unknown; prijatie?: unknown; samozdanenie?: boolean },
  nast: NastaveniaUctovania,
): string | null {
  const n = {
    datumZapisu: nast.datumZapisu ?? "vyhotovenie",
    datumOdpoctu: nast.datumOdpoctu ?? "dodanie",
  } as const;
  const zapis = datumyPrijateho(d, n).zapis;
  const odpocet = datumyPrijateho(
    { ...d, zauctovanie: datumPoUzavierke(zapis, nast.zamknuteDo) },
    n,
  ).odpocet;
  if (!odpocet) return null;
  return datumPoUzavierke(odpocet, nast.zamknuteDo) ?? odpocet;
}

/**
 * Doklad, ktorého súčet riadkov sa s celkovou sumou rozchádza o viac než
 * euro, by v programe dostal vymyslené zaokrúhlenie — taký sa nevyvezie.
 * Odpočet zálohy mimo riadkov rieši každý program sám (ručné zúčtovanie).
 */
export function prekazkaZaokruhlenia(d: DokladUctovania): string | null {
  /*
    Prijatá zálohová faktúra bez dane (BÝVAJLEPŠIE 20260037: základ 0, DPH 0,
    spolu 900) nemá čo zaúčtovať — nie je daňový doklad. Hláška o rozpise DPH
    by človeka poslala opravovať niečo, čo je v poriadku.
  */
  if (d.druh === "zaloha" && d.agenda === "prijata" && !d.riadky.length && d.celkom)
    return `${d.cislo || d.partner.nazov || d.id} — zálohová faktúra bez DPH nie je daňový doklad, do účtovníctva ide až úhrada alebo daňový doklad k prijatej platbe`;
  if (d.odpocetZalohy > 0 && !d.odpocetVRiadkoch) return null;
  if (Math.abs(d.zaokruhlenie) <= 1) return null;
  return `${d.cislo || d.partner.nazov || d.id} — súčet riadkov (${r2(d.zaklad + d.dph)}) nesedí s celkovou sumou (${d.celkom}), skontrolujte rozpis DPH`;
}

/** Znamienko celého dokladu: záporne uložený (dobropis) sa otočí, riadky si svoje znamienko nechajú. */
const znamienkoCelku = (celkom: unknown, riadky: { zaklad: number; dph: number }[]): 1 | -1 => {
  const c = Number(celkom ?? 0) || riadky.reduce((a, r) => a + r.zaklad + r.dph, 0);
  return c < 0 ? -1 : 1;
};

/** Zlúči riadky s rovnakou sadzbou a kódmi — do účtovníctva ide súhrn, nie položky. */
/**
 * Text zlúčeného riadku: časti pomeru s tým istým kódom („OMV Diesel · 30 %“
 * a „OMV Diesel · 20 %“) dajú „OMV Diesel · 50 %“; iné texty žiadny (platí text dokladu).
 */
function zlucText(a: string | null, b: string | null): string | null {
  const m = (x: string | null) => /^(.*?)(?:\s·\s)?(\d+(?:[.,]\d+)?) %$/.exec(String(x ?? ""));
  const ma = m(a);
  const mb = m(b);
  if (!ma || !mb || ma[1] !== mb[1]) return null;
  const spolu = r2(Number(ma[2].replace(",", ".")) + Number(mb[2].replace(",", ".")));
  return [ma[1], `${String(spolu).replace(".", ",")} %`].filter(Boolean).join(" · ");
}

export function zlucRiadky(riadky: RiadokUctovania[]): RiadokUctovania[] {
  const out: RiadokUctovania[] = [];
  for (const r of riadky) {
    const k = out.find(
      (x) =>
        x.sadzba === r.sadzba &&
        x.predkontacia === r.predkontacia &&
        x.clenenie === r.clenenie &&
        x.kv === r.kv &&
        x.odpocet === r.odpocet,
    );
    if (k) {
      k.zaklad = r2(k.zaklad + r.zaklad);
      k.dph = r2(k.dph + r.dph);
      if (k.text !== r.text) k.text = zlucText(k.text, r.text);
    } else out.push({ ...r, zaklad: r2(r.zaklad), dph: r2(r.dph) });
  }
  return out.filter((r) => r.zaklad || r.dph);
}

function rozdielneKody(riadky: RiadokUctovania[]): boolean {
  return new Set(riadky.map((r) => `${r.predkontacia}|${r.clenenie}|${r.odpocet}`)).size > 1;
}

/**
 * Riadky z rozpisu po sadzbách s kódmi dokladu — ručné rozúčtovanie, inak
 * predkontácie pri položkách, inak hlavička; predkontácia s pomerom sa
 * rozvinie na celý doklad aj na položku (ako v Doklado).
 */
function riadkyPrijatehoDokladu(
  rozpis: RozpisSadzby[],
  doklad: { rozuctovanie?: unknown; items?: unknown; vehicle_id?: unknown },
  predkontacia: string | null,
  clenenie: string | null,
  kv: string | null,
  odpocet: boolean,
  nast: NastaveniaUctovania,
): RiadokUctovania[] {
  return riadkyDokladu(
    { ...doklad, odpocet },
    rozpis,
    predkontacia,
    clenenie,
    nast.pomeryPredkontacii,
    odpocetDokladu(doklad, nast.odpocetVozidiel),
  ).map((r) => ({
    sadzba: Number(r.sadzba) || 0,
    zaklad: r2(r.zaklad),
    dph: r2(r.dph),
    predkontacia: t(r.predkontacia) ?? predkontacia,
    clenenie: t(r.clenenie) ?? clenenie,
    kv: t(r.kv) ?? kv,
    odpocet: odpocet && r.odpocet !== false,
    text: t(r.text),
  }));
}

function partnerZDodavatela(r: any): PartnerUctovania {
  return {
    nazov: String(r?.supplier_name ?? "").trim() || "Neurčený dodávateľ",
    ico: t(r?.supplier_ico),
    dic: t(r?.supplier_dic),
    icDph: t(r?.supplier_ic_dph),
    ulica: t(r?.supplier_street),
    mesto: t(r?.supplier_city),
    psc: t(r?.supplier_zip),
    stat: kodStatu(r?.supplier_country),
    iban: t(r?.supplier_iban),
    email: t(r?.supplier_email),
  };
}

/** Bloček či výdavkový doklad (`expense_documents`). */
export function blocekNaUctovanie(d: any, nast: NastaveniaUctovania): DokladUctovania {
  const kat = nast.podlaKategorie?.[String(d?.category ?? "")];
  const predkontacia =
    t(d?.pohoda_predkontacia) ??
    t(kat?.predkontacia) ??
    t(nast.predkontaciaDoklady) ??
    t(nast.predkontaciaPrijata);
  const clenenie =
    t(d?.pohoda_clenenie_dph) ??
    t(kat?.clenenie) ??
    t(nast.clenenieDphDoklady) ??
    t(nast.clenenieDphPrijata);
  const kv = t(d?.kv_clenenie);
  const odpocet = d?.odpocet !== false && kv !== "X";
  const rozpis = rozpisBlocku(d);
  const riadky = zlucRiadky(
    riadkyPrijatehoDokladu(rozpis, d, predkontacia, clenenie, kv, odpocet, nast),
  );
  const platba = t(d?.payment_method);
  const forma: FormaUctovania = nast.blockyPodlaPlatby
    ? platba === "hotovost"
      ? "pokladna"
      : platba === "karta"
        ? "interny"
        : "faktura"
    : "faktura";
  const zaklad = r2(riadky.reduce((a, r) => a + r.zaklad, 0));
  const dph = r2(riadky.reduce((a, r) => a + r.dph, 0));
  const celkom = r2(Number(d?.total_amount ?? 0) || zaklad + dph);
  const datum = t(d?.issue_date);
  return {
    id: String(d.id),
    agenda: "doklad",
    druh: "faktura",
    forma,
    cislo: t(d?.document_number) ?? "",
    vs: t(
      String(d?.document_number ?? "")
        .replace(/\D/g, "")
        .slice(0, 10),
    ),
    ks: null,
    ss: null,
    opravuje: null,
    datumVystavenia: datum,
    datumDodania: datum,
    datumSplatnosti: datum,
    // Bloček nemá dátum doručenia — prijatý je dňom vystavenia (dátum uloženia nie je dátum dokladu).
    datumPrijatia: datum,
    datumOdpoctu: datumOdpoctuPrijateho(
      {
        vystavenie: datum,
        dodanie: datum,
        dorucenie: t(String(d?.created_at ?? "").slice(0, 10)) ?? datum,
      },
      nast,
    ),
    datumZauctovania: datumPoUzavierke(datum, nast.zamknuteDo),
    mena: String(d?.currency ?? "EUR").toUpperCase(),
    // Kurz si bloček ukladá pri založení (kurz-dokladu.server.ts); staršie ho nemajú.
    kurz: Number(d?.exchange_rate) || null,
    platba,
    partner: partnerZDodavatela(d),
    zaklad,
    dph,
    celkom,
    zaokruhlenie: r2(celkom - zaklad - dph),
    riadky,
    rozuctovany: rozdielneKody(riadky),
    predkontacia,
    clenenie,
    kv,
    stredisko: t(d?.stredisko) ?? t(nast.stredisko),
    cinnost: t(d?.cinnost),
    zakazka: d?.job_id ? (nast.zakazkyDokladov?.[String(d.job_id)] ?? null) : null,
    rad:
      t(d?.pohoda_rad) ??
      (forma === "pokladna"
        ? t(nast.radPokladna)
        : forma === "interny"
          ? t(nast.radInterne)
          : t(nast.radDoklady)),
    // Ručne zvolená na doklade → pokladňa dokladu → predvolená (pokladne.ts).
    pokladna: forma === "pokladna" ? (kodPokladneDokladu(d, nast) || null) : null,
    popis: popisZPoznamky(d?.note),
    text:
      textZNazvov(nazvyPoloziek(d?.items)) ||
      [t(d?.supplier_name), t(d?.document_number) ? `č. ${d.document_number}` : null]
        .filter(Boolean)
        .join(" ")
        .slice(0, 240) ||
      "Prijatý doklad",
    poznamka: t(d?.note),
    intPoznamka: t(d?.int_poznamka),
    prenesenieDph: false,
    odpocetZalohy: 0,
    dokladKPlatbe: false,
    polozky: [],
  };
}

/** Prijatá faktúra (`purchase_invoices`). */
export function prijataNaUctovanie(p: any, nast: NastaveniaUctovania): DokladUctovania {
  /*
    Prijatý daňový doklad k platbe (k našej zaplatenej zálohe): odpočet DPH
    ako prijatá faktúra, ale nie náklad — predkontácia len vlastná (napr.
    343/314), nákladová náhrada prijatých faktúr sa nepoužije.
  */
  const danovyKPlatbe = jePrijatyDanovyDoklad(p);
  const kat = danovyKPlatbe ? undefined : nast.podlaKategorie?.[String(p?.category ?? "")];
  const predkontacia = danovyKPlatbe
    ? t(p?.pohoda_predkontacia)
    : t(p?.pohoda_predkontacia) ?? t(kat?.predkontacia) ?? t(nast.predkontaciaPrijata);
  /*
    Prenesenie daňovej povinnosti (§ 69): formulár ukladá `dph_rezim:
    "samozdanenie"`, čítanie dokladu `reverse_charge`. Takú faktúru treba
    zaúčtovať s členením pre prenesenie a v KV v B.1 — inak by odišla ako
    bežný nákup a samozdanenie by v priznaní chýbalo.
  */
  const prenesenie =
    Boolean(p?.reverse_charge) || p?.dph_rezim === "samozdanenie" || jePrenesenieCele(p);
  const clenenie =
    t(p?.pohoda_clenenie_dph) ??
    t(kat?.clenenie) ??
    (prenesenie ? t(nast.clenenieDphPrijataPdp) : null) ??
    t(nast.clenenieDphPrijata);
  const kv = t(p?.kv_clenenie) ?? (prenesenie ? "B1" : null);
  const odpocet = p?.odpocet !== false && kv !== "X";
  const spolu = Number(p?.amount_total ?? 0);
  const dobropis = spolu < 0 || Boolean(p?.opravuje_cislo);
  /*
    Sumy dokladu sú kladné, dobropis nesie `druh` — otáča sa ale znamienko
    celého dokladu, nie riadkov: zľava či odpočet zálohy sú záporné riadky
    a absolútna hodnota by ich pripočítala.
  */
  /*
    Prenesený riadok bez sadzby (rozpis `{ sadzba: 0, pdp: true }`) dostane
    základnú sadzbu — Money by ho inak dal do `Zaklad0`, Flexi do `sumOsv`,
    CSV do nulovej sadzby a samozdanenie by chýbalo (QA-C-PF2, 13. 11. 2026).
  */
  const samozdanenie = <T extends { sadzba: number; dph?: number; pdp?: boolean; vat_category?: string | null }>(
    r: T[],
  ) =>
    sadzbaSamozdanenia(r, {
      cele: jeSamozdanenieCele(p),
      krajina: nast.krajina,
      den: t(p?.delivery_date) ?? t(p?.issue_date),
    });
  const rozpis0 = samozdanenie(rozpisPrijatej(p));
  const zn = znamienkoCelku(spolu, rozpis0);
  const rozpis = rozpis0.map((x) => ({
    sadzba: x.sadzba,
    zaklad: zn * x.zaklad,
    dph: zn * x.dph,
  }));
  const riadky = zlucRiadky(
    riadkyPrijatehoDokladu(rozpis, p, predkontacia, clenenie, kv, odpocet, nast),
  );
  const zaklad = r2(riadky.reduce((a, r) => a + r.zaklad, 0));
  const dph = r2(riadky.reduce((a, r) => a + r.dph, 0));
  const celkom = r2(zn * spolu || zaklad + dph);
  const dodanie = t(p?.delivery_date) ?? t(p?.issue_date);
  return {
    ...(p?.odberatel_nesedi ? { odberatelNesedi: true } : {}),
    ...(dovodBlokuEfaktury(p) ? { efakturaBlok: dovodBlokuEfaktury(p) } : {}),
    id: String(p.id),
    agenda: "prijata",
    druh: dobropis ? "dobropis" : p?.type === "proforma" ? "zaloha" : "faktura",
    forma: "faktura",
    cislo: t(p?.invoice_number) ?? "",
    vs: t(vsPrijatej(p)),
    ks: t(p?.constant_symbol),
    ss: t(p?.specific_symbol),
    opravuje: t(p?.opravuje_cislo),
    datumVystavenia: t(p?.issue_date),
    datumDodania: dodanie,
    datumSplatnosti: t(p?.due_date),
    datumPrijatia: t(p?.received_date) ?? t(p?.issue_date),
    datumDph: t(p?.datum_dph),
    // Výslovný dátum daňovej povinnosti má prednosť pred voľbou „Dátum odpočtu“.
    datumOdpoctu: t(p?.datum_dph) ?? datumOdpoctuPrijateho(
      {
        vystavenie: p?.issue_date,
        dodanie,
        dorucenie: p?.received_date,
        prijatie: p?.received_date,
        samozdanenie: jeSamozdanenie(p ?? {}),
      },
      nast,
    ),
    datumZauctovania: datumPoUzavierke(dodanie, nast.zamknuteDo),
    mena: String(p?.currency ?? "EUR").toUpperCase(),
    kurz: Number(p?.exchange_rate) || null,
    platba: t(p?.payment_method),
    partner: partnerZDodavatela(p),
    zaklad,
    dph,
    celkom,
    zaokruhlenie: r2(celkom - zaklad - dph),
    riadky,
    rozuctovany: rozdielneKody(riadky),
    predkontacia,
    clenenie,
    kv,
    stredisko: t(p?.stredisko) ?? t(nast.stredisko),
    cinnost: t(p?.cinnost),
    zakazka: p?.job_id ? (nast.zakazkyDokladov?.[String(p.job_id)] ?? null) : null,
    rad: t(p?.pohoda_rad) ?? t(nast.radPrijate),
    pokladna: null,
    // Predmet → položky (aj z eFaktúry, keď doklad vlastné nemá) → „Faktúra č.“.
    text: danovyKPlatbe
      ? `${NAZOV_PRIJATEHO_DANOVEHO} ${t(p?.invoice_number) ?? ""}`.trim()
      : (!maPopisPrijatej(p) && Array.isArray(p?._nazvyPoloziekZdroja)
        ? textZNazvov(p._nazvyPoloziekZdroja)
        : "") || textPrijatejFaktury(p),
    poznamka: t(p?.note),
    intPoznamka: t(p?.int_poznamka),
    prenesenieDph: prenesenie,
    // Daňový doklad k platbe zálohu neodpočítava — sám je daňou zo zálohy.
    odpocetZalohy: danovyKPlatbe ? 0 : Math.abs(Number(p?.advance_amount ?? 0)),
    // Money S3: druh „D“ (daňový doklad k platbe) aj pri prijatej faktúre.
    dokladKPlatbe: danovyKPlatbe,
    dphRezim: t(p?.dph_rezim),
    /*
      Položky prepočítané na základ a daň (`polozkyPrijatej`) — z čítania
      dokladu majú často len `total` s DPH, ktorý by inak išiel celý ako
      základ s nulovou daňou. Keď nesedia so súčtami faktúry, žiadne.
    */
    polozky: samozdanenie(polozkyPrijatej(p) ?? []).map((x) => ({
      nazov: x.nazov,
      mnozstvo: x.mnozstvo,
      mj: x.mj,
      cena: r2(zn * x.cena),
      sadzba: x.sadzba,
      zaklad: r2(zn * x.zaklad),
      dph: r2(zn * x.dph),
      predkontacia: null,
      clenenie: null,
    })),
  };
}

/** Vystavená faktúra (`invoices`) s položkami (`invoice_items`). */
export function vystavenaNaUctovanie(
  inv: any,
  items: any[],
  nast: NastaveniaUctovania,
): DokladUctovania {
  const druh: DokladUctovania["druh"] =
    inv?.type === "credit_note" ? "dobropis" : inv?.type === "proforma" ? "zaloha" : "faktura";
  // Daňový doklad k prijatej platbe — `advance_amount` je na ňom zaplatená
  // suma, nie odpočet; predvolene sa účtuje predkontáciou zálohy (ako v Pohode).
  const kPlatbe = inv?.type === "advance_payment";
  const prenesenie = Boolean(inv?.reverse_charge);
  const predkontacia =
    t(inv?.pohoda_predkontacia) ??
    (druh === "zaloha" || kPlatbe
      ? t(nast.predkontaciaZaloha)
      : druh === "dobropis"
        ? t(nast.predkontaciaDobropis)
        : null) ??
    t(nast.predkontacia);
  const clenenie =
    t(inv?.pohoda_clenenie_dph) ??
    (prenesenie ? t(nast.clenenieDphPdp) : null) ??
    t(nast.clenenieDph);
  const kv = t(inv?.kv_clenenie);
  /*
    Znamienko sa otáča celému dokladu (záporne uložený dobropis), nie
    riadkom — riadok „Zľava" je záporný a musí odpočítať.
  */
  const surove = (items ?? []).map((it) => ({
    zaklad: Number(it?.subtotal ?? 0),
    dph: Number(it?.vat_amount ?? 0),
  }));
  // Položky podľa ich vlastného súčtu (starší import mal hlavičku kladnú a položky záporné), hlavička podľa sumy.
  const zn = znamienkoCelku(null, surove.length ? surove : [{ zaklad: Number(inv?.total ?? 0), dph: 0 }]);
  const znHlavicky = znamienkoCelku(inv?.total, surove);
  const polozky: PolozkaUctovania[] = (items ?? []).map((it) => {
    const zaklad = r2(zn * Number(it?.subtotal ?? 0));
    return {
      nazov: String(it?.name ?? it?.description ?? "").trim() || "Položka",
      mnozstvo: Math.abs(Number(it?.quantity ?? 1)) || 1,
      mj: t(it?.unit),
      // Množstvo je kladné, znamienko riadku nesie cena.
      cena: (zaklad < 0 ? -1 : 1) * Math.abs(Number(it?.unit_price ?? 0)),
      sadzba: Number(it?.vat_rate ?? 0) || 0,
      zaklad,
      dph: r2(zn * Number(it?.vat_amount ?? 0)),
      predkontacia: t(it?.pohoda_predkontacia),
      clenenie: t(it?.pohoda_clenenie_dph),
    };
  });
  // Zľava na doklad (v hlavičke) zníži základ aj daň po sadzbách pomerne.
  const zlava = Math.abs(Number(inv?.discount_total ?? 0));
  const spoluPolozky = polozky.reduce((a, p) => a + p.zaklad, 0);
  const koef = zlava && spoluPolozky ? Math.max(0, (spoluPolozky - zlava) / spoluPolozky) : 1;
  /*
    Rozúčtovanie sumy faktúry (`invoices.rozuctovanie`, kladné sumy) má
    prednosť pred kódmi položiek; KV položky prebíja KV faktúry.
  */
  const rozuctovanie = platneRozuctovanieVystavenej(inv, items);
  const riadky = zlucRiadky(
    rozuctovanie.length
      ? rozuctovanie.map((r) => ({
          sadzba: Number(r.sadzba) || 0,
          zaklad: r2(r.zaklad),
          dph: r2(r.dph),
          predkontacia: t(r.predkontacia) ?? predkontacia,
          clenenie: t(r.clenenie) ?? clenenie,
          kv: t(r.kv) ?? kv,
          odpocet: true,
          text: t(r.text),
        }))
      : polozky.map((p, i) => ({
          sadzba: p.sadzba,
          zaklad: r2(p.zaklad * koef),
          dph: r2(p.dph * koef),
          predkontacia: p.predkontacia ?? predkontacia,
          clenenie: p.clenenie ?? clenenie,
          kv: t(items?.[i]?.kv_clenenie) ?? kv,
          odpocet: true,
          text: null,
        })),
  );
  /*
    Odpočet zdanenej zálohy: záporné riadky v sadzbách dokladu k platbe so
    zálohovou predkontáciou (napr. 311/324) — vyrovná sa záloha aj daň z nej,
    na faktúre ostane rozdiel. Nezdanenú zálohu nechávame na ručné zúčtovanie.
  */
  const odpocty = !kPlatbe && druh === "faktura" && odpoctyZapisatelne(inv?._odpocty) ? inv._odpocty : null;
  if (odpocty) {
    const pk = t(nast.predkontaciaZaloha) ?? predkontacia;
    for (const o of suhrnOdpoctov(odpocty))
      riadky.push({
        sadzba: o.sadzba,
        zaklad: -o.zaklad,
        dph: -o.dph,
        predkontacia: pk,
        clenenie,
        kv,
        odpocet: true,
        text: `Odpočet zálohy ${odpocty.map((x: OdpocetZalohy) => x.doklad ?? x.zaloha).join(", ")}`.slice(0, 240),
      });
  }
  const zaklad = r2(riadky.reduce((a, r) => a + r.zaklad, 0));
  const dph = r2(riadky.reduce((a, r) => a + r.dph, 0));
  const celkom = r2(
    (znHlavicky * Number(inv?.total ?? 0) || zaklad + dph) - (odpocty ? sumaOdpoctov(odpocty) : 0),
  );
  const dodanie = t(inv?.delivery_date) ?? t(inv?.issue_date);
  return {
    id: String(inv.id),
    agenda: "vystavena",
    druh,
    forma: "faktura",
    cislo: t(inv?.invoice_number) ?? "",
    vs: t(vsVystavenej(inv)),
    ks: t(inv?.constant_symbol),
    ss: t(inv?.specific_symbol),
    opravuje: t(inv?._opravujeCislo),
    datumVystavenia: t(inv?.issue_date),
    datumDodania: dodanie,
    datumSplatnosti: t(inv?.due_date),
    datumPrijatia: null,
    datumDph: t(inv?.datum_dph),
    datumZauctovania: datumPoUzavierke(dodanie, nast.zamknuteDo),
    mena: String(inv?.currency ?? "EUR").toUpperCase(),
    kurz: Number(inv?.exchange_rate) || null,
    platba: t(inv?.payment_method),
    partner: {
      nazov: String(inv?.customer_name ?? "").trim() || "Odberateľ",
      ico: t(inv?.customer_ico),
      dic: t(inv?.customer_dic),
      icDph: t(inv?.customer_ic_dph),
      ulica: t(inv?.customer_street),
      mesto: t(inv?.customer_city),
      psc: t(inv?.customer_zip),
      stat: kodStatu(inv?.customer_country),
      iban: null,
      email: t(inv?.customer_email),
    },
    zaklad,
    dph,
    celkom,
    zaokruhlenie: r2(celkom - zaklad - dph),
    riadky,
    rozuctovany: rozdielneKody(riadky),
    predkontacia,
    clenenie,
    kv,
    stredisko: t(inv?.stredisko) ?? t(nast.stredisko),
    cinnost: t(inv?.cinnost),
    zakazka: inv?.job_id ? (nast.zakazkyDokladov?.[String(inv.job_id)] ?? null) : null,
    rad: null,
    pokladna: null,
    text: (t(inv?.intro_note) ?? `Faktúra ${inv?.invoice_number ?? ""}`).slice(0, 240),
    poznamka: t(inv?.notes),
    intPoznamka: t(inv?.int_poznamka),
    prenesenieDph: prenesenie,
    odpocetZalohy: kPlatbe ? 0 : Math.abs(Number(inv?.advance_amount ?? 0)),
    dokladKPlatbe: kPlatbe,
    odpocetVRiadkoch: Boolean(odpocty),
    prenosTyp: t(inv?.reverse_charge_type),
    euPlnenie: t(inv?.eu_plnenie),
    oss: Boolean(inv?.oss),
    polozky,
  };
}

/** Rozdelí účet z číselníka („501", „501100", „501.100") na syntetiku a analytiku. */
export function rozdelUcet(ucet: unknown): { synteticky: string; analyticky: string } | null {
  const s = String(ucet ?? "").replace(/\s/g, "");
  const m = s.match(/^(\d{3})[.\-/]?(\d{0,6})$/);
  if (!m) return null;
  return { synteticky: m[1]!, analyticky: m[2] ?? "" };
}
