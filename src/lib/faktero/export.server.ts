// Server-only helpers for accounting exports.
// Format strategies are pluggable so we can add Omega/Money/Alfa Plus later.
import { textPohybuPrePohodu } from "./pohoda-text-banky";
import { dokladBezDphNeplatitela } from "./neplatitel-export";
import { bezZakazanychXml } from "@/lib/bezpecny-text";
import { intNoteSEfakturou } from "./efaktura-odoslana";
import { vsVystavenej } from "@/lib/faktero/variabilny-symbol";
import { icoPrePohodu } from "./ico-z-mena";
import { sAdresamiPartnerov, zaciatokAdresyPartnera } from "./pohoda-adresa";
import { kodStatu } from "./company-autofill";
// Forma úhrady (aj ISDOC/UBL) je v payment-method.ts — nový spôsob úhrady len s ekvivalentom vo všetkých exportoch.
import { pohodaFormaUhrady } from "./payment-method";
import { VETA_25A_POHODA } from "./pohoda-citanie";

/**
 * Množstvo najviac na štyri desatinné miesta. POHODA od verzie Jeseň 2026
 * dlhšie číslo pri importe zaokrúhli a doklad prepočíta — sumy by sa potom
 * líšili od Faktera (množstvá z AI čítania dokladov mávajú aj viac miest).
 */
export function mnozstvoPohody(n: number): number {
  const r = Math.round((Number(n) || 0) * 10_000) / 10_000;
  return Object.is(r, -0) ? 0 : r;
}
import {
  chybaRozuctovania,
  jeRozuctovane,
  nacitajPomer,
  nacitajRozuctovanie,
  riadkyDokladu,
  rozpisBlocku,
  rozuctovaniePodlaPomeru,
  type OdpocetVozidla,
} from "./rozuctovanie";
import { odpocetDokladu } from "./vozidlo-odpocet";
import { kodyZaokruhlenia } from "./predkontacie";
import { jePolozkaZaokruhlenia } from "./zaokruhlenie-blocku";
import { nazovOznacenia, type KodOznacenia } from "./vypis-oznacenie";
import { idPohybovVypisu } from "./banka-pohoda-id";
import { nazovKategorie } from "@/lib/mobile/kategorie-vydavkov";
import { statEu } from "./sadzby-eu";

import { sadzbyKuDnu as sadzbyKrajinyKuDnu, krajinaDane, type KrajinaDane } from "./vat-rates";
import { riadkySoZlavou } from "./zlavy";
import { priehradkySadzieb, sadzbaVHladine } from "./rozpis-dph-exportu";
import {
  platneRozuctovanieVystavenej,
  znamienkoPoloziekVystavenej,
} from "./rozuctovanie-vystavenej";
import { polozkyOdpoctu, prekazkaOdpoctu, prekazkaOdpoctuPohody, sumaOdpoctov } from "./zalohy-odpocty";
import { buildFlexiXml, buildUniverzalCsv } from "./export-dalsie";
import {
  clenenieprijatejPdp,
  clenenieHlavickyVydanej,
  clenenieRiadkuVydanej,
  clenenieVydanejPdp,
  idDokladuPohody,
  jeTuzemskePdp,
  prekazkaDokladu,
  prekazkaStavuDokladu,
  prekazkaVydanej,
} from "./pohoda-kontrola";
import { domacaMena, domacejZaJednotku, kurzZaMnozstvo } from "./kurzy";
import { kvPolozkyPrePohodu, kvPrijatehoPrePohodu, kvVystavenehoPrePohodu } from "./pohoda-kv";
import { kvPodkodPrenesenia, pismenoPreneseniaKv } from "./ciselnik-obrazok";
import { predkontacieNaSkratky, type MapaPredkontaciiPohody } from "./pohoda-predkontacia";
import { isAccountingDocument } from "./uctovny-doklad";
import { jeNeplatitel, jeNezahrnovat } from "./uctovanie-agenda";
import { denPlatitelstva } from "./dph-rezim";
import { clenenieRezimuPrijatej } from "./clenenie-prijatych";
import { kodPokladneDokladu, menaPokladneDokladu } from "./pokladne";
import { nakladovaCenaPohybu } from "./stock-pohyb";
import {
  datumyPrijateho,
  internaPoznamka,
  poznamkaBezPovodu,
  nastaveniaExportu,
  nazovPolozkyOdpoctu,
  partnerACislo,
  type NastaveniaExportu,
} from "./export-nastavenia";
import { dnesBratislava } from "@/lib/faktero/datum-vystavenia";
import { polozkyPrijatej, sadzbaSamozdanenia, type PolozkaPrijatej } from "./prijate-do-pohody";
import { TYP_POHODY_PRIJATY_DANOVY } from "./prijaty-danovy-doklad";
import {
  KV_FAKTURY_SAMOZDANIA,
  KV_INTERNYCH_SAMOZDANIA,
  cleneniaSamozdania,
  druhSamozdania,
  jeSamozdanenyRiadok,
  riadkySamozdania,
  textySamozdania,
  poznamkaVazbySamozdania,
  type DruhSamozdania,
  type RiadokSamozdania,
} from "./samozdanenie-pohoda";
import {
  clenenieBlockuPodlaZakona,
  jeHotovostnyBlocek,
  kodyPolozkyBlocku,
  sAdresouDodavatela,
  sDoplnenymDodavatelom,
  type AdresaDodavatela,
} from "./blocek-pohoda";
import { textBlockuNaExport } from "./text-dokladu";
import type { KodCiselnika } from "./auto-uctovanie";
type InvoiceRow = any;
type ItemRow = any;
type CompanyRow = any;
/** Prijatý doklad (`expense_documents`) — rovnaký zvyk ako pri riadkoch vyššie. */
type DokladRow = any;

function esc(s: any): string {
  if (s === null || s === undefined) return "";
  return bezZakazanychXml(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

function fixed2(n: any) {
  return Number(n ?? 0).toFixed(2);
}

/**
 * Jednotková cena na štyri desatinné miesta. Pri prepočte na domácu menu
 * vyjde cena ako 3,9526 € a zaokrúhlená na haliere by sa základ položky
 * rozišiel so základom dokladu — vzorový export z Money ju má tiež na štyri.
 */
function fixed4(n: any) {
  return Number(n ?? 0).toFixed(4);
}

/**
 * Pohoda XML — dátový balík `dataPack` pre XML import v programe POHODA
 * (Súbor → Dátová komunikácia → XML import/export).
 *
 * Schéma: `invoice.xsd` a `type.xsd` z www.stormware.cz/xml/schema/version_2.
 * Prázdne elementy sa nezapisujú vôbec — Pohoda ich pri niektorých poliach
 * odmieta a v ostatných prípadoch len zbytočne šumia v protokole importu.
 */

/** Sadzba DPH, ktorú Pohoda pozná pod daným kódom, podľa dňa plnenia. */
type Priehradka = "none" | "low" | "high" | "third";
type KodSadzby = Priehradka | "historyLow" | "historyHigh" | "historyThird";

/**
 * Pohoda neukladá percento, ale **priehradku** (základná, znížená, tretia) a
 * percento si k nej domyslí podľa dátumu plnenia. Preto sa tu percentá musia
 * prekladať tou istou tabuľkou, akú má program pre daný deň — inak by sa
 * doklad z roku 2024 s 20 % zaúčtoval na 23 %.
 */
/*
  Priehradky berie Pohoda podľa krajiny firmy, nie natvrdo slovenské. České
  21 % by pri slovenskej tabuľke spadlo do priehradky „historyHigh" a doklad by
  sa zaúčtoval do cudzieho riadku — ticho, bez hlásenia.
*/
function sadzbyKuDnu(
  den: string,
  krajina: KrajinaDane = "SK",
): { high: number; low: number; third: number | null } {
  return sadzbyKrajinyKuDnu(krajina, String(den ?? ""));
}

function kodSadzby(sadzba: number, tab: ReturnType<typeof sadzbyKuDnu>): KodSadzby {
  const n = Number(sadzba) || 0;
  if (n === 0) return "none";
  if (n === tab.high) return "high";
  if (n === tab.low) return "low";
  if (tab.third != null && n === tab.third) return "third";
  // Sadzba, ktorá v ten deň neplatila — opravný doklad k staršej faktúre.
  if (n > tab.low) return "historyHigh";
  if (tab.third != null && n <= tab.third) return "historyThird";
  return "historyLow";
}

/** Do ktorej priehradky súhrnu položka spadne. História ide k svojej sadzbe. */
function priehradka(kod: KodSadzby): Priehradka {
  if (kod === "historyHigh") return "high";
  if (kod === "historyLow") return "low";
  if (kod === "historyThird") return "third";
  return kod;
}

/**
 * Dátum zaúčtovania pre doklad z uzamknutého obdobia: prvý deň po uzávierke.
 * Pohoda by doklad do uzavretého obdobia nezaúčtovala; inak `null` (zaúčtuje
 * sa k dátumu dokladu).
 */
/**
 * Rozdelí doklady podľa roka (dátum dodania, inak vystavenia). Pohoda
 * importuje do účtovnej jednotky jedného roka — doklady z prelomu treba
 * naimportovať zvlášť do starého a do nového roka.
 */
export function podlaRoka<T>(doklady: T[], den: (d: T) => unknown): { rok: string; doklady: T[] }[] {
  const m = new Map<string, T[]>();
  for (const d of doklady) {
    const rok = String(den(d) ?? "").slice(0, 4) || "bez-datumu";
    m.set(rok, [...(m.get(rok) ?? []), d]);
  }
  return [...m.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([rok, doklady]) => ({ rok, doklady }));
}

export function datumZauctovania(datum: unknown, zamknuteDo: unknown): string | null {
  const d = String(datum ?? "");
  const z = String(zamknuteDo ?? "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || !/^\d{4}-\d{2}-\d{2}$/.test(z) || d > z) return null;
  const dalsi = new Date(`${z}T12:00:00Z`);
  dalsi.setUTCDate(dalsi.getUTCDate() + 1);
  return dalsi.toISOString().slice(0, 10);
}

/** Typ dokladu. Zálohová faktúra **nie je** bežná faktúra — nesmie sa zaúčtovať ako výnos. */
const TYPY_DOKLADU: Record<string, string> = {
  regular: "issuedInvoice",
  credit_note: "issuedCreditNotice",
  debit_note: "issuedDebitNote",
  proforma: "issuedAdvanceInvoice",
};

/** Element, ktorý sa zapíše len keď má obsah. */
function el(nazov: string, hodnota: unknown, odsadenie: string): string {
  const v = hodnota == null ? "" : String(hodnota).trim();
  return v ? `\n${odsadenie}<${nazov}>${esc(v)}</${nazov}>` : "";
}

/** Peňažný element — nula je platná hodnota, takže sa zapisuje vždy. */
function elSuma(nazov: string, hodnota: unknown, odsadenie: string): string {
  return `\n${odsadenie}<${nazov}>${fixed2(hodnota)}</${nazov}>`;
}

/** Text s obmedzenou dĺžkou; Pohoda dlhší reťazec pri importe odmietne. */
function skrat(v: unknown, max: number): string {
  return String(v ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

/**
 * Predvolené KV firmy. „X" (nezahŕňať) sa posiela ďalej: `kv-urcenie.ts` z neho
 * urobí prázdne členenie (doklad do KV nevstúpi), rovnako ako výkaz Faktera.
 * Predtým sa „X" zahodilo a doklad dostal automatické B.2/A.1.
 */
function kvZPredvoleneho(kod: string | null | undefined): string {
  return String(kod ?? "").trim();
}

/** Predkontácia a členenie DPH — kódy z Pohody účtovníka, ak si ich vyplnil. */
export type PohodaNastavenia = {
  /**
   * Ručný export po potvrdení „Exportovať aj tak“ — obsahové prekážky
   * (`pohodaPrekazka`, `prekazkaDokladu`) doklad nevyradia, ide do súboru.
   * Prekážky stavu (cudzia firma, duplicita) platia ďalej. Konektor ho nikdy
   * nezapína.
   */
  ajSPrekazkami?: boolean;
  /** Predkontácia pre bežnú faktúru, napr. `3Fv`. */
  predkontacia?: string | null;
  /** Predkontácia pre zálohovú faktúru. */
  predkontaciaZaloha?: string | null;
  /** Predkontácia pre dobropis. */
  predkontaciaDobropis?: string | null;
  /** Členenie DPH, napr. `UD` alebo `UDpdp`. */
  clenenieDph?: string | null;
  /** Členenie DPH pri prenesení daňovej povinnosti. */
  clenenieDphPdp?: string | null;
  /** Predkontácia pre prijatý doklad — náklady sa účtujú inam než výnosy. */
  predkontaciaPrijata?: string | null;
  /** Členenie DPH pre prijatý doklad. */
  clenenieDphPrijata?: string | null;
  /** Členenie DPH pre prijaté plnenie v prenesení daňovej povinnosti. */
  clenenieDphPdpPrijata?: string | null;
  /** Predkontácia pre bloček a výdavkový doklad; prázdna = ako prijatá faktúra. */
  predkontaciaDoklady?: string | null;
  /** Členenie DPH pre bloček a výdavkový doklad; prázdne = ako prijatá faktúra. */
  clenenieDphDoklady?: string | null;
  /** Predvolené členenie KV DPH bežného dokladu (len SK; prenesenie a opravný doklad nie). */
  kvFaktura?: string | null;
  kvPrijata?: string | null;
  kvDoklady?: string | null;
  /**
   * Predkontácia hlavičky rozúčtovaného dokladu (POHODA SK „Rozúčtovať“ nemá);
   * kódy potom nesú položky. Prázdne = podľa krajiny firmy.
   */
  predkontaciaRozuctovat?: string | null;
  /** Kódy podľa kategórie nákladu (Predkontácie → kategória), keď doklad nemá vlastné. */
  podlaKategorie?: Record<string, { predkontacia?: string | null; clenenie?: string | null }>;
  /**
   * Bločky podľa platby: hotovosť ako pokladničný doklad, karta do Ostatných
   * záväzkov (faktúra `commitment`), prevod ako prijatá faktúra. Bez toho
   * idú všetky ako prijaté faktúry.
   */
  blockyPodlaPlatby?: boolean;
  /** Predvolené stredisko Pohody pre všetky doklady. */
  stredisko?: string | null;
  /** Predpona číselného radu Pohody — prijaté faktúry, bločky ako faktúry, pokladňa, interné doklady. */
  radPrijate?: string | null;
  radDoklady?: string | null;
  radPokladna?: string | null;
  radInterne?: string | null;
  /**
   * Samozdanenie prijatej faktúry (prenesenie, služba zo zahraničia, tovar
   * z EÚ): predkontácie interných dokladov „Priznanie DPH“ a „Odpočet DPH“
   * a predpona ich radu. Prázdne = doklad bez predkontácie / predvolený rad.
   */
  predkontaciaSamozdanenieDan?: string | null;
  predkontaciaSamozdanenieOdpocet?: string | null;
  radSamozdanenie?: string | null;
  /** Evidenčné číslo zákazky podľa `job_id` prijatých dokladov. */
  zakazkyDokladov?: Record<string, string>;
  /** Odkaz na sken podľa id prijatého dokladu (záložka Dokumenty v Pohode). */
  odkazyDokladov?: Record<string, string>;
  /** Uzávierka obdobia (`companies.locked_until`) — doklady z neho dostanú dátum zaúčtovania. */
  zamknuteDo?: string | null;
  /** Dátum zaúčtovania zvolený pri exporte — prebije dátum dokladu aj uzávierku. */
  datumZauctovaniaPevny?: string | null;
  /** Čo ide do párovacieho symbolu: VS (predvolené), číslo dodacieho listu, číslo dokladu. */
  parovaciSymbol?: "vs" | "dodaci_list" | "cislo" | null;
  /** Predkontácia pre zaokrúhlenie — rozdiel ide ako položka namiesto zaokrúhlenia dokladu. */
  predkontaciaZaokruhlenie?: string | null;
  /**
   * Stĺpce firmy so zaokrúhlením zvlášť pre kladné a záporné (predkontácia,
   * členenie DPH, KV) — vyberie sa podľa znamienka rozdielu; bez nich platí
   * `predkontaciaZaokruhlenie`.
   */
  zaokruhlenieFirmy?: Record<string, unknown> | null;
  /** Predkontácie s agendou „Ostatné záväzky" — faktúra s nimi ide ako záväzok. */
  zavazkovePredkontacie?: string[];
  /** Predkontácie, ktoré Pohoda v agende Prijaté faktúry pozná (prázdne = číselník nenačítaný). */
  predkontaciePrijatych?: string[];
  /**
   * Bločky aj s položkami (inak len súhrn po sadzbách). Položky idú s textom,
   * množstvom, jednotkovou cenou bez DPH, sadzbou, predkontáciou a členením
   * DPH — len keď sedia s rozpisom DPH dokladu na cent.
   */
  polozkyBlockov?: boolean;
  /** Účtovanie pomerom podľa kódu predkontácie (napr. auto 50/50). */
  pomeryPredkontacii?: Record<string, unknown>;
  /** Vozidlo → krátený odpočet DPH (zmiešané použitie 50 %), pre doklady s `vehicle_id`. */
  odpocetVozidiel?: Record<string, OdpocetVozidla>;
  /**
   * Skratka pokladne v Pohode pre pohyb bez vlastnej pokladne (predvolená
   * pokladňa, inak doterajšie nastavenie firmy).
   */
  pokladna?: string | null;
  /** id pokladne Faktera → skratka v Pohode (viac pokladní, `pokladne.ts`). */
  pokladneKody?: Record<string, string>;
  /** id pokladne Faktera → mena pokladne (pohyby v nej sú v tejto mene). */
  pokladneMeny?: Record<string, string>;
  /** Predkontácia pre pokladničný doklad. */
  predkontaciaPokladna?: string | null;
  /** Členenie skladu v Pohode (`storage`); bez neho sa skladová karta nezaloží. */
  sklad?: string | null;
  /**
   * Cenová skupina skladovej karty v Pohode (`stk:typePrice`) — stock.xsd:
   * „Tento element je vyžadován při vytvoření dokladu“. Bez nej sa karty ani
   * pohyby neposielajú (audit 14. 11. 2026, V16).
   */
  cenovaSkupina?: string | null;
  /**
   * Skratka bankového účtu v Pohode — do ktorého účtu pohyby z výpisu patria
   * a na ktorý má odberateľ platiť vystavenú faktúru.
   */
  banka?: string | null;
  /** Predkontácia pre bankový doklad. */
  predkontaciaBanka?: string | null;
  /**
   * Predkontácia podľa označenia platby — poplatok, daň a úhrada faktúry sa
   * účtujú každé inam. Čo tu nie je, dostane `predkontaciaBanka`.
   */
  predkontacieOznaceni?: Partial<Record<KodOznacenia, string | null>> | null;
  /**
   * Nastavenia exportu firmy (`uctovanie_nastavenia.export`) — dátumy, texty,
   * partneri, daňový doklad k platbe. Bez nich sa čítajú z `company`; obe
   * chýbajú = správanie ako doteraz.
   */
  export?: Partial<NastaveniaExportu> | Record<string, unknown> | null;
  /** Popis predkontácie podľa kódu (číselník) — pre text „účtovná položka". */
  popisyPredkontacii?: Record<string, string>;
  /**
   * Popis predkontácie pre vydané faktúry (agenda `issuedInvoice`, inak kód
   * bez agendy) — text hlavičky vydanej faktúry v Pohode. Ten istý kód
   * (napr. „1“) má v Pohode v každej agende iný význam, preto vlastná mapa.
   * Načíta `doplnkyExportu`.
   */
  popisyPredkontaciiVydanych?: Record<string, string>;
  /**
   * Partneri (`customers.id`), ktorých karta už je v adresári Pohody alebo ide
   * v tej istej dávke — doklad sa s nimi spáruje cez `extId`.
   */
  partneriVPohode?: string[];
  /**
   * Partnera dokladu, ktorý v Adresári POHODY podľa IČO (inak DIČ) nie je,
   * tam založiť — existujúcu adresu neprepisovať (`pohoda-adresa.ts`).
   * Produkcia ho má vždy zapnuté (`doplnkyExportu`).
   */
  zalozitPartnerov?: boolean;
  /** Skratka bankového účtu v Pohode podľa id účtu firmy alebo IBAN-u (bez medzier). */
  bankaPodlaUctu?: Record<string, string>;
  /** Adresa dodávateľa hotovostného bločku podľa IČO (`blocek-pohoda.server.ts`). */
  adresyDodavatelov?: Record<string, AdresaDodavatela>;
  /** Doplnenie dodávateľa prijatej faktúry podľa id dokladu (`dodavateliaPrijatych`). */
  dodavateliaPrijatych?: Record<string, Parameters<typeof sDoplnenymDodavatelom>[1]>;
  /** Číselník členení DPH firmy (z Pohody) — pre členenie bločku podľa zákona. */
  cleneniaDph?: KodCiselnika[];
  /**
   * Členenia DPH vypnuté v Pohode (nie sú v ponuke) — POHODA by ich pri
   * importe zmenila na tuzemské UD; vydanú faktúru s nimi zastaví kontrola
   * (`prekazkaVypnutehoClenenia`). Načíta `doplnkyExportu`.
   */
  vypnuteClenenia?: string[];
  /**
   * Preklad predkontácií na skratky Pohody (`pohoda-predkontacia.ts`) —
   * dvojica účtov „501000 325000“ → skratka z číselníka Pohody alebo
   * z nastavení exportu. Bez mapy ide kód tak, ako je.
   */
  mapaPredkontacii?: MapaPredkontaciiPohody | null;
};

/** Nastavenia exportu pre builder — z `nastavenia.export`, inak z firmy. */
function exportFirmy(company: CompanyRow, nastavenia?: PohodaNastavenia): NastaveniaExportu {
  return nastaveniaExportu(nastavenia?.export ?? (company as any)?.uctovanie_nastavenia);
}

/** Skratka účtu v Pohode pre faktúru — účet faktúry, inak spoločná skratka firmy. */
export function bankaFaktury(invoice: InvoiceRow, nastavenia?: PohodaNastavenia): string | null {
  const m = nastavenia?.bankaPodlaUctu ?? {};
  const iban = String((invoice as any)?.payment_iban ?? "").replace(/\s/g, "").toUpperCase();
  return (
    m[String((invoice as any)?.payment_account_id ?? "")] ||
    (iban ? m[iban] : "") ||
    String(nastavenia?.banka ?? "").trim() ||
    null
  );
}

/** Partner dokladu spárovaný s kartou adresára Pohody (`extId`), keď to firma chce. */
function extIdPartnera(ex: NastaveniaExportu, nastavenia: PohodaNastavenia | undefined, customerId: unknown): string {
  const id = String(customerId ?? "");
  if (ex.partneri !== "parovat" || !id || !nastavenia?.partneriVPohode?.includes(id)) return "";
  return extId("typ", id, "          ");
}

/** Domáca mena podľa krajiny firmy (SK → EUR, CZ → CZK), nie podľa predvolenej meny faktúr. */
function domacaMenaFirmy(company: CompanyRow): string {
  return domacaMena((company as any)?.country);
}

/**
 * Identifikátor dávky. **Zámerne stály.**
 *
 * Pohoda kontroluje duplicitu importovaného dokladu podľa dvojice `id` balíka
 * a `id` položky (data.xsd). Keby sa balík volal zakaždým inak, ten istý doklad
 * by prešiel druhýkrát — a to je presne to, čo pri dennom konektore aj pri
 * ručnom importe toho istého súboru hrozí najviac. S touto konštantou a s
 * identifikátorom dokladu v položke Pohoda druhý pokus odmietne sama.
 */
const ID_BALIKA = "FAKTERO";

const SCHEMY: Record<string, string> = {
  inv: "invoice.xsd",
  bnk: "bank.xsd",
  vch: "voucher.xsd",
  int: "intDoc.xsd",
  adb: "addressbook.xsd",
  stk: "stock.xsd",
  con: "contract.xsd",
  pri: "prijemka.xsd",
  vyd: "vydejka.xsd",
  ftr: "filter.xsd",
  lqd: "automaticLiquidation.xsd",
  ord: "order.xsd",
};

/** Obálka `dataPack` okolo hotových položiek. */
function obalka(opts: {
  ico: unknown;
  note: string;
  prefixy: string[];
  entries: string;
  /** Nastavenia s mapou predkontácií — dvojice účtov sa preložia na skratky Pohody. */
  nastavenia?: PohodaNastavenia | null;
  /** Prebije `nastavenia.zalozitPartnerov` (obálka bez nastavení). */
  zalozitPartnerov?: boolean;
}): string {
  const prelozene = predkontacieNaSkratky(opts.entries, opts.nastavenia?.mapaPredkontacii);
  // Chýbajúci partner dokladu sa v Adresári POHODY založí (bez prepisovania existujúceho).
  const entries =
    (opts.zalozitPartnerov ?? opts.nastavenia?.zalozitPartnerov) ? sAdresamiPartnerov(prelozene) : prelozene;
  const prefixy = entries.includes("<adb:addressbook")
    ? [...new Set([...opts.prefixy, "adb", "ftr"])]
    : opts.prefixy;
  const xmlns = prefixy
    .map((p) => `\n  xmlns:${p}="http://www.stormware.cz/schema/version_2/${SCHEMY[p]}"`)
    .join("");
  return `<?xml version="1.0" encoding="utf-8"?>
<dat:dataPack id="${ID_BALIKA}" ico="${esc(opts.ico ?? "")}" application="Faktero" version="2.0" note="${esc(opts.note)}"
  xmlns:dat="http://www.stormware.cz/schema/version_2/data.xsd"${xmlns}
  xmlns:typ="http://www.stormware.cz/schema/version_2/type.xsd">${entries}
</dat:dataPack>`;
}

/**
 * Odkaz na doklad v záložke Dokumenty.
 *
 * Účtovníčka tak má papier na jedno kliknutie z Pohody a nemusí ho hľadať v
 * prílohe mailu. Schéma dovolí `typ:urlAddress` (názov a adresa, obidve do 255
 * znakov) — vložiť samotný súbor sa pri importe nedá, `typ:file` je len na
 * export.
 */
function prilohaOdkaz(nazov: string, url: unknown, odsadenie: string, predpona = "inv"): string {
  const u = String(url ?? "").trim();
  if (!u || u.length > 255) return "";
  return `
${odsadenie}<${predpona}:attachments>
${odsadenie}  <typ:urlAddress>
${odsadenie}    <typ:name>${esc(skrat(nazov, 255))}</typ:name>
${odsadenie}    <typ:url>${esc(u)}</typ:url>
${odsadenie}  </typ:urlAddress>
${odsadenie}</${predpona}:attachments>`;
}

/** `<x:ids>` odkaz na číselník Pohody (stredisko, činnosť, zákazka…), prázdny = nič. */
function odkazIds(element: string, kod: unknown, odsadenie: string): string {
  const k = String(kod ?? "").trim();
  return k ? `\n${odsadenie}<${element}><typ:ids>${esc(skrat(k, 19))}</typ:ids></${element}>` : "";
}

/**
 * Prečo sa doklad do Pohody vyviezť nedá, alebo `null`, keď sa dá.
 *
 * Doklad v cudzej mene ide so sumami v mene a s kurzom (`foreignCurrency` na
 * položkách aj v súhrne); domáce sumy si Pohoda prepočíta sama — tuzemskú
 * časť pri cudzej mene podľa schémy pri importe ignoruje. Bez kurzu by ich
 * nemala z čoho spočítať a odhad by bol tichou chybou v priznaní, preto sa
 * taký doklad vynechá a povie sa to.
 */
export function pohodaPrekazka(
  invoice: InvoiceRow,
  company: CompanyRow,
  /**
   * Položky a nastavenia firmy — s nimi aj kontrola pred odovzdaním
   * (prenesenie bez IČ DPH, DPH nesediaca so základom, zaúčtovanie bez kódov),
   * pozri `pohoda-kontrola.ts`.
   */
  kontrola?: { items: ItemRow[]; nastavenia?: PohodaNastavenia | null },
): string | null {
  const domaca = domacaMenaFirmy(company);
  const mena = String(invoice?.currency ?? domaca).toUpperCase() || domaca;
  if (mena !== domaca && !(Number((invoice as any)?.exchange_rate) > 0))
    return `${invoice?.invoice_number ?? "?"} — faktúra v mene ${mena} nemá kurz — bez kurzu pôjde do Pohody s kurzom 0 a sumy v domácej mene nebudú sedieť`;
  /*
    Odpočet zálohy, ktorý sa do Pohody nedá zapísať (alebo starý odpočet bez
    väzby na zálohovú faktúru) — faktúra by odišla bez neho a v Pohode by
    ostala pohľadávka aj daň zo zálohy druhýkrát (K2). Len keď volajúci
    odpočty načítal (`_odpocty`).
  */
  {
    const dovod = prekazkaOdpoctuPohody(invoice as any);
    if (dovod) return dovod;
  }
  if (kontrola) return prekazkaVydanej(invoice as any, kontrola.items as any[], company as any, kontrola.nastavenia as any);
  return null;
}

/**
 * Kurz pre Pohodu v zápise kurzového lístka tej verzie Pohody, do ktorej
 * doklad ide.
 *
 *  - **SK Pohoda** má kurzy tak, ako ich vyhlasuje ECB: koľko cudzej meny
 *    za 1 €. Vzor Stormware len pre SK verziu („Faktúra s položkou Odpočet
 *    zálohy v cudzej mene“, `invoice_05_v2.0_CM.xml` na
 *    https://www.stormware.sk/pohoda/xml/dokladyimport/) má pri CZK
 *    `<typ:rate>25.346</typ:rate>` a `<typ:amount>1</typ:amount>` — 86,93 €
 *    proti 2 193 Kč. Na doklade je ten istý kurz ECB, ide teda bez prevodu.
 *  - **CZ Pohoda** chce koruny za `amount` jednotiek cudzej meny (kurzový
 *    lístok ČNB, vzor `invoice_03_v2.0.xml`: EUR 21,232 za 1); prevod robí
 *    `kurzZaMnozstvo`.
 *
 * Predtým išiel aj do SK Pohody český zápis (napr. 4,0816 € za 100 Kč) a SK
 * Pohoda by ho prečítala ako 4,08 Kč za 1 € — faktúra by v eurách vyšla
 * viac ako šesťkrát vyššia.
 */
export function kurzPrePohodu(
  kurzDokladu: number,
  country: string | null | undefined = "SK",
): { rate: number; amount: number } {
  if (krajinaDane(country) !== "CZ") {
    const k = Number(kurzDokladu);
    return { rate: Number.isFinite(k) && k > 0 ? Math.round(k * 1e6) / 1e6 : 0, amount: 1 };
  }
  const { kurz, mnozstvo } = kurzZaMnozstvo(kurzDokladu, country);
  return { rate: kurz, amount: mnozstvo };
}

/** Blok `foreignCurrency` do súhrnu dokladu. */
export function cudziaMenaSuhrn(
  mena: string,
  kurzDokladu: number,
  spolu: number,
  zaokruhlenie: number,
  odsadenie: string,
  country: string | null | undefined = "SK",
): string {
  const { rate, amount } = kurzPrePohodu(kurzDokladu, country);
  const o = odsadenie;
  return `
${o}<inv:foreignCurrency>
${o}  <typ:currency><typ:ids>${esc(mena)}</typ:ids></typ:currency>
${o}  <typ:rate>${rate}</typ:rate>
${o}  <typ:amount>${amount}</typ:amount>
${o}  <typ:priceSum>${fixed2(spolu)}</typ:priceSum>${
    zaokruhlenie ? `\n${o}  <typ:round><typ:priceRound>${fixed2(zaokruhlenie)}</typ:priceRound></typ:round>` : ""
  }
${o}</inv:foreignCurrency>`;
}

/**
 * Zúčtovanie zálohy na konečnej faktúre.
 *
 * Rozpad na základ a daň sa berie zo **zálohovej faktúry**, nie z konečnej —
 * záloha má vlastnú sadzbu a dopočítať ju z jednej sumy by znamenalo hádať.
 */
export type OdpocetZalohy = {
  /** Číslo zálohovej faktúry v Pohode; bez neho ide „ručný odpočet". */
  cislo?: string | null;
  /**
   * Zálohová faktúra v Pohode nie je — bez `sourceDocument` (POHODA by inak
   * odmietla celý doklad), číslo ostane len v názve položky.
   */
  bezOdkazu?: boolean;
  /** Id zálohovej faktúry — keď je v tom istom balíku, ale vypadla (prekážka), odkaz sa zruší. */
  zalohaId?: string | null;
  zaklad: number;
  dph: number;
  sadzba: number;
};

/**
 * Storno už odovzdaného dokladu.
 *
 * Pohoda k pôvodnému dokladu vyrobí stornujúci — pôvodný ostáva v evidencii,
 * ako to účtovníctvo vyžaduje. Nájde si ho **podľa čísla**, preto sa storno dá
 * poslať až vtedy, keď vieme, aké číslo doklad v Pohode dostal.
 */
export function polozkyStorna(opts: {
  storna: { id: string; cislo: string; typ?: string | null; cz?: boolean }[];
}): string {
  return opts.storna
    .map((s) => {
      /*
        Typ dokladu v hlavičke ako vo vzore Stormware (`invoiceStorno.xml` na
        https://www.stormware.sk/pohoda/xml/dokladyimport/) — Vydané faktúry
        a Vydané zálohové faktúry sú v Pohode rôzne agendy a storno sa hľadá
        v tej, ktorú určí typ. Text navrhuje príručka POHODA („Storno vydanej
        faktúry č. …“). Daňový doklad k platbe (interný doklad) typ faktúry nemá.
      */
      const typ = String(s.typ ?? "");
      const typPohody =
        typ === "advance_payment" || !typ
          ? ""
          : s.cz && (typ === "credit_note" || typ === "debit_note")
            ? "issuedCorrectiveTax"
            : (TYPY_DOKLADU[typ] ?? "issuedInvoice");
      const hlavicka = typPohody
        ? `
      <inv:invoiceHeader>
        <inv:invoiceType>${typPohody}</inv:invoiceType>
        <inv:text>${esc(skrat(`Storno dokladu č. ${s.cislo}`, 240))}</inv:text>
      </inv:invoiceHeader>`
        : "";
      return `
  <dat:dataPackItem id="${esc(s.id)}-storno" version="2.0">
    <inv:invoice version="2.0">
      <inv:cancelDocument>
        <typ:sourceDocument>
          <typ:number>${esc(skrat(s.cislo, 32))}</typ:number>
        </typ:sourceDocument>
      </inv:cancelDocument>${hlavicka}
    </inv:invoice>
  </dat:dataPackItem>`;
    })
    .join("");
}

/**
 * Balík faktúr pre XML import do Pohody.
 *
 * Znamienko opravných dokladov sa líši podľa verzie Pohody:
 *  - **SK** pozná Dobropis a Vrubopis — idú vždy s kladnými sumami, o smere
 *    rozhoduje typ (`issuedCreditNotice` / `issuedDebitNote`);
 *  - **CZ** pozná len Opravný daňový doklad (`issuedCorrectiveTax`, invoice.xsd
 *    „jen CZ verze") — zníženie má záporné sumy, zvýšenie kladné.
 * V databáze je dobropis záporný (staršie importy kladné), ťarchopis kladný.
 *
 * Doklady, ktoré Pohoda takto prijať nevie, sa preskočia — dôvod povie
 * {@link pohodaPrekazka}.
 */
export function buildPohodaInvoiceXml(opts: {
  company: CompanyRow;
  invoices: { invoice: InvoiceRow; items: ItemRow[] }[];
  nastavenia?: PohodaNastavenia;
  odkazy?: Record<string, string>;
  zakazky?: Record<string, string>;
  zalohy?: Record<string, OdpocetZalohy | OdpocetZalohy[]>;
  opravovane?: Record<string, string>;
  povodneCisla?: Record<string, string>;
}): string {
  return obalka({
    nastavenia: opts.nastavenia,
    ico: opts.company?.ico,
    note: "Export z Faktero",
    prefixy: opts.invoices.some(({ invoice }) => String(invoice.type) === "advance_payment") ? ["inv", "int"] : ["inv"],
    entries: polozkyFaktur(opts),
  });
}

/** Položky `dataPackItem` s faktúrami — bez obálky, aby sa dali zliať do dávky. */
/**
 * Text vystavenej faktúry v Pohode podľa nastavenia firmy. Predvolene „text
 * nad položkami" (to, čo sa fakturuje), inak poznámka, inak „Faktúra …".
 */
function textVystavenej(invoice: InvoiceRow, ex: NastaveniaExportu, cz = false): string {
  const inv = invoice as any;
  const cislo = textCislaVystavenej(invoice, cz);
  const auto = String(inv.intro_note ?? "").trim() || String(inv.notes ?? "").trim() || cislo;
  if (ex.textVystavene === "poznamka") return String(inv.notes ?? "").trim() || auto;
  if (ex.textVystavene === "odberatel_cislo")
    return partnerACislo(inv.customer_name, inv.invoice_number) || auto;
  if (ex.textVystavene === "cislo") return cislo;
  return auto;
}

/** Náhradný text vystavenej faktúry — len druh dokladu a číslo. */
function textCislaVystavenej(invoice: InvoiceRow, cz = false): string {
  const inv = invoice as any;
  // Česká Pohoda dostane český text, nie slovenský.
  return inv.type === "advance_payment"
    ? `${cz ? "Daňový doklad k přijaté platbě" : "Daňový doklad k prijatej platbe"} ${inv.invoice_number ?? ""}`.trim()
    : `${cz ? "Faktura" : "Faktúra"} ${inv.invoice_number}`;
}

/**
 * Text predkontácie hlavičky vydanej faktúry z číselníka firmy
 * (`predkontacie.popis`) — prázdny, keď kód popis nemá.
 */
export function popisPredkontacieVydanej(
  nastavenia: PohodaNastavenia | null | undefined,
  kod: string | null | undefined,
): string {
  const k = String(kod ?? "").trim();
  if (!k) return "";
  return skrat(nastavenia?.popisyPredkontaciiVydanych?.[k], 240);
}

/**
 * Položky vydanej zálohovej faktúry bez DPH: suma na úhradu (s daňou) ako
 * základ v nulovej sadzbe. Jednotková cena je cena za jednotku s daňou; keď
 * sa ňou množstvo nedá vyjadriť na cent, ide riadok ako 1 × celá suma
 * (množstvo ostane v texte), aby Pohoda neprepočítala inú sumu.
 */
export function polozkyZalohyBezDph(items: ItemRow[]): ItemRow[] {
  const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
  return items.map((it) => {
    const spolu = r2(Number(it.total ?? 0));
    const q = Number(it.quantity ?? 0);
    const jednotkova = q ? r2(spolu / q) : spolu;
    const sedi = q && Math.abs(jednotkova * q - spolu) < 0.005;
    return {
      ...it,
      quantity: sedi ? q : 1,
      name: sedi ? it.name : `${it.name ?? ""} (${q} ${it.unit ?? "ks"})`.trim(),
      unit_price: sedi ? jednotkova : spolu,
      // Hmotnosť je za jednotku; riadok 1 × celá suma nesie hmotnosť celého riadku.
      ...(!sedi && Number((it as any).hmotnost_kg) > 0
        ? { hmotnost_kg: Math.round(Number((it as any).hmotnost_kg) * Math.abs(q || 1) * 1000) / 1000 }
        : {}),
      discount_percent: 0,
      vat_rate: 0,
      subtotal: spolu,
      vat_amount: 0,
      total: spolu,
      prenesenie: false,
      /*
        Položka v prenesení si príznak nesie ďalej: Pohoda pri vydanej
        zálohovej faktúre pozná `PDP` aj `CodePDP` (kód tovaru, invoice.xsd)
        — inak by zálohová prišla bez kódu, ktorý faktúra s tou istou
        položkou má. Sadzba ostáva `none`, DPH na zálohe nie je.
      */
      _pdp_zalohy: Boolean((it as any).prenesenie),
    } as ItemRow;
  });
}

/**
 * Poznámka položky vydanej faktúry s colnými údajmi. POHODA SK 14404.8
 * `intrastatItem` na neskladovej položke ignoruje („Hodnota sa nepoužíva vo
 * zvolenom type záznamu“, overené 15. 11. 2026) a kód KN by sa stratil —
 * preto ide aj do poznámky (`inv:note`, string90), napr. „KN 85171300,
 * pôvod CN, 0,4 kg“. Popis položky sa skráti tak, aby colné údaje ostali celé.
 */
export function poznamkaSColnymKodom(
  popis: unknown,
  colne: { kn: string; povod: string; hmotnost: number },
): string {
  const text = String(popis ?? "").trim();
  if (!colne.kn) return skrat(text, 90);
  const casti = [`KN ${colne.kn}`];
  if (/^[A-Z]{2}$/.test(colne.povod)) casti.push(`pôvod ${colne.povod}`);
  if (colne.hmotnost > 0) casti.push(`${String(colne.hmotnost).replace(".", ",")} kg`);
  const colny = casti.join(", ");
  if (!text) return skrat(colny, 90);
  const miesto = 90 - colny.length - 3;
  if (miesto < 1) return skrat(colny, 90);
  return `${skrat(text, miesto).trim()} · ${colny}`;
}

export function polozkyFaktur(opts: {
  company: CompanyRow;
  invoices: { invoice: InvoiceRow; items: ItemRow[] }[];
  nastavenia?: PohodaNastavenia;
  odkazy?: Record<string, string>;
  /** Evidenčné číslo zákazky podľa `invoices.job_id`. */
  zakazky?: Record<string, string>;
  /** Odpočet zálohy podľa `invoices.id`. */
  zalohy?: Record<string, OdpocetZalohy | OdpocetZalohy[]>;
  /** Číslo faktúry, ktorú dobropis opravuje, podľa `invoices.id`. */
  opravovane?: Record<string, string>;
  /**
   * Číslo opravovanej faktúry pre SK `originalDocumentNumber` — aj keď v Pohode
   * ešte nie je (vtedy `opravovane` chýba a väzba sa nedá urobiť).
   */
  povodneCisla?: Record<string, string>;
}): string {
  const { company, nastavenia } = opts;
  const cz = krajinaDane(company?.country) === "CZ";
  // Po potvrdení ručného exportu idú aj faktúry s prekážkou (`ajSPrekazkami`).
  const vsetky = nastavenia?.ajSPrekazkami
    ? opts.invoices
    : opts.invoices.filter(({ invoice, items }) => !pohodaPrekazka(invoice, company, { items, nastavenia }));
  /*
    Daňový doklad k prijatej platbe Pohoda SK vedie medzi internými dokladmi
    (typ faktúry preň schéma nemá) — ide preto cez agendu Interné doklady.
  */
  /*
    Firma si môže zvoliť evidenciu medzi vydanými faktúrami (Predkontácie →
    Export) — vtedy ide ako bežná vydaná faktúra s predkontáciou zálohy.
  */
  const ex = exportFirmy(company, nastavenia);
  /*
    Odkaz na doklad z toho istého balíka (dobropis → pôvodná faktúra, odpočet
    → zálohová), ktorý kontrola vyradila: v Pohode nebude a POHODA by
    odkazujúci doklad odmietla celý („Nebol nájdený odkazovaný záznam“) —
    odkaz sa vynechá. Na doklady mimo balíka rozhodol volajúci (`exported_at`).
  */
  const vstupIds = new Set(opts.invoices.map(({ invoice }) => String(invoice?.id ?? "")).filter(Boolean));
  const ponechaneIds = new Set(vsetky.map(({ invoice }) => String(invoice?.id ?? "")).filter(Boolean));
  const odkazVypadol = (id: unknown) => {
    const k = String(id ?? "");
    return !!k && vstupIds.has(k) && !ponechaneIds.has(k);
  };
  const kPlatbeInterne = ex.dokladKPlatbe === "interne";
  const kPlatbe = vsetky.filter(
    ({ invoice }) => kPlatbeInterne && String(invoice.type) === "advance_payment",
  );
  const invoices = vsetky.filter(
    ({ invoice }) => !kPlatbeInterne || String(invoice.type) !== "advance_payment",
  );
  const interne = kPlatbe.length
    ? polozkyDokladov({
        company,
        doklady: kPlatbe.map(({ invoice, items }) => dokladKPlatbeAkoDoklad(invoice, items, nastavenia, cz)),
        nastavenia: { ...nastavenia, radInterne: nastavenia?.radInterne },
      })
    : "";

  return interne + invoices
    .map(({ invoice, items: povodneRiadky }, idx) => {
      /*
        Zľava na doklad žije v hlavičke, ale Pohoda skladá rekapituláciu DPH
        z položiek. Bez rozpočítania by riadky dali vyššiu sumu než doklad a
        import by spadol na nesúlade.
      */
      const typ = String(invoice.type ?? "regular");
      /*
        Zálohová faktúra nie je daňový doklad — do Pohody ide celá BEZ DPH
        (rovnako ako prijatá zálohová, `zalohovaAkoDoklad`): položky v sadzbe
        `none` so sumou na úhradu, súhrn v `priceNone`. DPH prinesie až daňový
        doklad k prijatej platbe (alebo vyúčtovacia faktúra).
      */
      const items =
        typ === "proforma"
          ? polozkyZalohyBezDph(riadkySoZlavou(povodneRiadky, (invoice as any).discount_total))
          : riadkySoZlavou(povodneRiadky, (invoice as any).discount_total);
      const opravny = typ === "credit_note" || typ === "debit_note";
      /*
        Opravný doklad podľa § 25a (`oprava_25a`) je v DB `credit_note`, ale
        býva aj kladný (vrátenie zníženia po zaplatení). Ten v SK Pohode daň
        zvyšuje — ide preto ako vrubopis, nie ako dobropis.
      */
      const zvysenie25a =
        typ === "credit_note" && Boolean((invoice as any).oprava_25a) && Number(invoice.total ?? 0) > 0;
      const invoiceType = cz
        ? opravny
          ? "issuedCorrectiveTax"
          : (TYPY_DOKLADU[typ] ?? "issuedInvoice")
        : zvysenie25a
          ? "issuedDebitNote"
          : (TYPY_DOKLADU[typ] ?? "issuedInvoice");
      /*
        SK: dobropis vždy s kladnými sumami — o tom, že znižuje, rozhoduje typ
        (issuedCreditNotice); so zápornými by ho Pohoda zaúčtovala zle. V DB je
        dobropis z formulára záporný, starší kladný — otáča sa množstvo, nie
        jednotková cena. CZ: opravný daňový doklad nesie smer znamienkom, takže
        zníženie musí byť záporné — starší kladný dobropis sa otočí.
      */
      const zn = cz
        ? typ === "credit_note" && !(invoice as any).oprava_25a && Number(invoice.total ?? 0) > 0
          ? -1
          : 1
        : typ === "credit_note" && Number(invoice.total ?? 0) < 0
          ? -1
          : 1;
      // Zálohová faktúra nemá členenie DPH (invoice.xsd: „Nepoužívá se u typů
      // Proforma a Zálohová faktura") a do kontrolného výkazu nepatrí.
      const zalohova = typ === "proforma";
      // Neúčtovný doklad (zálohová faktúra) ide bez predkontácie, členenia DPH, KV aj rozúčtovania.
      const uctovny = isAccountingDocument(typ);

      const denPlnenia = String(invoice.delivery_date ?? invoice.issue_date ?? "");
      /*
        OSS (predaj spotrebiteľom v EÚ): sadzby sú štátu spotreby, nie firmy.
        Pohoda doklad v režime OSS pozná podľa `MOSS` a priehradky (základná,
        znížená, druhá znížená) berie zo sadzieb toho štátu — preto sa aj
        priehradky prekladajú jeho tabuľkou, inak by nemecká 19 % spadla do
        slovenskej zníženej.
      */
      const statOss = (invoice as any).oss ? statEu((invoice as any).oss_country) : null;
      const tab = statOss
        ? { high: statOss.zakladna, low: statOss.znizene[0] ?? -1, third: statOss.znizene[1] ?? null }
        : sadzbyKuDnu(denPlnenia, krajinaDane(company.country));

      const kody = items.map((it) => kodSadzby(Number(it.vat_rate), tab));
      /*
        OSS: POHODA SK berie „high/low“ ako slovenské sadzby (nemecká 19 % → 23 %,
        7 % → 19 % — overené naostro 16. 11. 2026). Sadzba štátu spotreby ide
        ako historická priehradka s výslovným percentom (vzor Stormware
        „DPH v režime OSS“: historyHigh + percentVAT).
      */
      /*
        OSS: druh dodania je na položke povinný (bez neho POHODA faktúru
        odmietne: „Vyberte druh dodania“). Podľa príručky POHODY „pre tovar
        len GD – Tovar, všetko ostatné je služba“; pre služby kód zo vzoru
        Stormware „SB“. Tovar = skladová položka, colný kód alebo faktúra
        označená ako dodanie tovaru. Pri 0 % sa nevyžaduje.
      */
      const druhDodaniaOss = (it: any) => {
        if (!statOss || Number(it?.vat_rate ?? 0) === 0) return "";
        const tovar =
          Boolean(it?.stock_item_id || String(it?.colny_kod ?? "").trim()) ||
          String((invoice as any).eu_plnenie ?? "") === "tovar";
        return `\n          <inv:typeServiceMOSS><typ:ids>${tovar ? "GD" : "SB"}</typ:ids></inv:typeServiceMOSS>`;
      };
      const sadzbaPolozkyXml = (kod: string, sadzba: unknown) => {
        if (!statOss || kod === "none") return `<inv:rateVAT>${kod}</inv:rateVAT>`;
        const hist = kod.startsWith("history") ? kod : `history${kod.charAt(0).toUpperCase()}${kod.slice(1)}`;
        return `<inv:rateVAT>${hist}</inv:rateVAT>\n          <inv:percentVAT>${Number(sadzba ?? 0)}</inv:percentVAT>`;
      };
      const kosik = (p: Priehradka) => items.filter((_, i) => priehradka(kody[i]) === p);
      const zaklad = (arr: ItemRow[]) => arr.reduce((a, it) => a + Number(it.subtotal ?? 0), 0);
      const dan = (arr: ItemRow[]) => arr.reduce((a, it) => a + Number(it.vat_amount ?? 0), 0);

      const s0 = kosik("none");
      const s3 = kosik("third");
      const sLow = kosik("low");
      const sHigh = kosik("high");

      // Odpočet zálohy. Náš `total` je celá cena dodávky a záloha sa odčítava
      // až pri platení — Pohoda to má rovnako, len ten odpočet chce ako
      // samostatnú položku dokladu.
      /*
        Odpočet môže mať viac položiek — po jednej na sadzbu dokladu k platbe
        a na každú zálohovú faktúru (`zalohyPrePohodu`). Každá sa odčíta z
        priehradky svojej sadzby (audit 14. 11. 2026, K2/V1).
      */
      const zalohaVstup = opts.zalohy?.[String(invoice.id ?? "")];
      const zalohyFaktury: OdpocetZalohy[] = !zalohaVstup
        ? []
        : Array.isArray(zalohaVstup)
          ? zalohaVstup
          : [zalohaVstup];
      const zalohaZaklad = zalohyFaktury.reduce((a, z) => a + Number(z.zaklad || 0), 0);
      const zalohaDan = zalohyFaktury.reduce((a, z) => a + Number(z.dph || 0), 0);
      const uber = (p: Priehradka, co: "zaklad" | "dph") =>
        zalohyFaktury
          .filter((z) => priehradka(kodSadzby(z.sadzba, tab)) === p)
          .reduce((a, z) => a + Number(z[co] || 0), 0);

      // Zaokrúhlenie je rozdiel medzi hlavičkou dokladu a súčtom položiek. Bez
      // neho by Pohoda hlásila nesúlad o cent a doklad by sa nedal zlikvidovať
      // úhradou na presnú sumu.
      const zPoloziek =
        zaklad(s0) + zaklad(s3) + zaklad(sLow) + zaklad(sHigh) + dan(s3) + dan(sLow) + dan(sHigh);
      const celkom = Number(invoice.total ?? 0) || zPoloziek;
      // Záloha sa odčíta od položiek aj od celkovej sumy rovnako, takže rozdiel
      // medzi hlavičkou a položkami ostáva ten istý.
      const zaokruhlenie = Math.round((celkom - zPoloziek) * 100) / 100;

      /*
        Kódy zo zaúčtovania faktúry prebíjajú predvolené pre druh dokladu.
        Keď má niektorá položka vlastnú predkontáciu (účtovné nastavenia
        položky), hlavička dostane kód z `hlavickaRozuctovania` a kódy nesú položky.
      */
      const predkontaciaJedna = !uctovny
        ? ""
        : String((invoice as any).pohoda_predkontacia ?? "").trim() ||
          (typ === "advance_payment"
            ? nastavenia?.predkontaciaZaloha
            : typ === "credit_note"
              ? nastavenia?.predkontaciaDobropis
              : nastavenia?.predkontacia);
      /*
        Tuzemské prenesenie (§ 69 ods. 12): členenie pre prenesenie firmy,
        inak predvolené SK Pohody — bez neho by Pohoda faktúru zaúčtovala ako
        bežné plnenie a do KV A.2 by nešla. Dodanie do EÚ a vývoz (tiež
        `reverse_charge`) predvolené tuzemské prenesenie nedostanú.
      */
      const tuzemskePdp = jeTuzemskePdp(invoice as any, company as any);
      /*
        Členenie hlavičky — vlastné, kód režimu mimo tuzemska (OSS, EÚ, vývoz),
        prenesenie, inak predvolené firmy. Ten istý výpočet použije kontrola
        vypnutých členení (`clenenieHlavickyVydanej` v pohoda-kontrola.ts).
      */
      const clenenieJedno = clenenieHlavickyVydanej(invoice, company, nastavenia);
      /*
        Rozúčtovanie sumy faktúry (`invoices.rozuctovanie`): namiesto položiek
        idú do Pohody riadky rozúčtovania, každý so svojimi kódmi. Súčty po
        sadzbách sedia s položkami (inak sa rozúčtovanie nepoužije a kontrola
        pred exportom faktúru zastaví), takže súhrn DPH ostáva z položiek.
      */
      const rozRiadky = uctovny ? platneRozuctovanieVystavenej(invoice as any, povodneRiadky as any[]) : [];
      // Riadky sú uložené kladne — smer dostanú rovnako ako položky (`zn` × znamienko položiek v DB).
      const smerRiadkov = zn * znamienkoPoloziekVystavenej(povodneRiadky as any[]);
      const zdrojeKodov: ItemRow[] = rozRiadky.length
        ? rozRiadky.map(
            (r) =>
              ({
                pohoda_predkontacia: r.predkontacia,
                pohoda_clenenie_dph: r.clenenie,
                kv_clenenie: r.kv,
                stredisko: r.stredisko,
                cinnost: r.cinnost,
              }) as any,
          )
        : items;
      /*
        Stredisko a činnosť: položka (riadok) má vlastné, inak platí faktúra a
        potom predvolené stredisko firmy.
      */
      const strediskoFaktury = String((invoice as any).stredisko ?? "").trim() || String(nastavenia?.stredisko ?? "").trim();
      const cinnostFaktury = String((invoice as any).cinnost ?? "").trim();
      const strediskoPolozky = (it: ItemRow) => String((it as any).stredisko ?? "").trim() || strediskoFaktury;
      const cinnostPolozky = (it: ItemRow) => String((it as any).cinnost ?? "").trim() || cinnostFaktury;
      // Rozúčtovať treba, len keď položky naozaj vedú na rôzne predkontácie,
      // strediská alebo činnosti — keď majú všetky to isté, patrí to do hlavičky.
      const pkPolozky = (it: ItemRow) =>
        (uctovny ? String((it as any).pohoda_predkontacia ?? "").trim() : "") || predkontaciaJedna || "";
      const kodyPoloziek = new Set(
        zdrojeKodov.map((it) => `${pkPolozky(it)}|${strediskoPolozky(it)}|${cinnostPolozky(it)}`),
      );
      const poPolozkach = uctovny && kodyPoloziek.size > 1;
      const prvy = zdrojeKodov[0];
      const predkontacia = poPolozkach
        ? hlavickaRozuctovania(
            company.country,
            nastavenia?.predkontaciaRozuctovat,
            zdrojeKodov.map((it) => pkPolozky(it)),
            predkontaciaJedna,
          )
        : (prvy ? pkPolozky(prvy) : "") || predkontaciaJedna;
      const strediskoHlavicky = !poPolozkach && prvy ? strediskoPolozky(prvy) : strediskoFaktury;
      const cinnostHlavicky = !poPolozkach && prvy ? cinnostPolozky(prvy) : cinnostFaktury;
      const clenenie = zalohova ? "" : clenenieJedno;
      /*
        Členenie KV DPH (len SK verzia). Bez neho by doklad v Pohode do
        kontrolného výkazu nevstúpil vôbec — pozri `pohoda-kv.ts`.
      */
      /*
        Podkód KV pre prenesenie: číselník KV Pohody všeobecné „A2“ nemá (len
        A2CN, A2IO, A2MT, A2SP), opravná faktúra C1CN, C1IO, C1MT. Písmeno
        § 69 ods. 12 z druhu prenesenia na faktúre, inak z colných kódov
        položiek (ako veta o prenesení). Bez neho kontrola A2 zastaví.
      */
      const pismenoPdp = cz
        ? null
        : pismenoPreneseniaKv(
            (invoice as any).pdp_druh,
            invoice.reverse_charge ? items : items.filter((it) => (it as any).prenesenie),
          );
      const podkodKv = (k: string, pismeno: string | null, pdp: boolean) => {
        if (cz || !k) return k;
        const v = kvPodkodPrenesenia(k, pismeno, pdp) ?? k;
        // Písmená a) až e) dodávateľ do KV neuvádza (len odberateľ v B.1).
        return v === "X" ? "" : v;
      };
      const kvHlavicka = podkodKv(kvVystavenehoPrePohodu({
        cz,
        typ,
        kvDokladu: (invoice as any).kv_clenenie,
        predvolene: typ === "regular" || typ === "advance_payment" ? kvZPredvoleneho(nastavenia?.kvFaktura) : null,
        reverseCharge: Boolean(invoice.reverse_charge),
        tuzemskePdp,
        maDph: items.some((it) => Math.abs(Number(it.vat_amount ?? 0)) >= 0.005),
        icDphOdberatela: invoice.customer_ic_dph,
        icoOdberatela: invoice.customer_ico,
        dicOdberatela: invoice.customer_dic,
        clenenieDph: clenenie,
      }), pismenoPdp, tuzemskePdp);
      /*
        Colné údaje položky do Pohody: blok `intrastatItem` (kód tovaru KN,
        krajina pôvodu, krajina určenia, vlastná hmotnosť riadku). Hmotnosť
        na položke je za jednotku (ako pri produkte), Intrastat chce riadok.
      */
      const krajinaUrcenia = String(invoice.customer_country ?? "").trim().toUpperCase();
      const colnePolozky = (it: ItemRow) => {
        const kn = String((it as any).colny_kod ?? "").replace(/\D/g, "").slice(0, 8);
        const povod = String((it as any).krajina_povodu ?? "").trim().toUpperCase();
        const kg = Number((it as any).hmotnost_kg ?? 0);
        const hmotnost = kg > 0 ? Math.round(kg * Math.abs(Number(it.quantity ?? 1) || 1) * 1000) / 1000 : 0;
        return { kn, povod, hmotnost };
      };
      const intrastatPolozky = (it: ItemRow) => {
        const { kn, povod, hmotnost } = colnePolozky(it);
        if (!kn) return "";
        return (
          `\n          <inv:intrastatItem>` +
          `\n            <inv:goodsCode>${kn}</inv:goodsCode>` +
          (/^[A-Z]{2}$/.test(povod) ? `\n            <inv:countryOfOrigin>${povod}</inv:countryOfOrigin>` : "") +
          (/^[A-Z]{2}$/.test(krajinaUrcenia)
            ? `\n            <inv:countryOfDestination>${krajinaUrcenia}</inv:countryOfDestination>`
            : "") +
          (hmotnost > 0 ? `\n            <inv:ownWeight>${hmotnost}</inv:ownWeight>` : "") +
          `\n          </inv:intrastatItem>`
        );
      };
      const kodyPolozky = (it: ItemRow, dphRiadku: unknown = (it as any).vat_amount) => {
        /*
          Predkontácia na každej položke účtovného dokladu — vlastná, inak
          dokladu („ako doklad“ ide výslovne, Pohoda ju z hlavičky do položiek
          nedoplní). Zálohová faktúra je bez predkontácie.
        */
        const pk = uctovny ? pkPolozky(it) : "";
        // Položka v prenesení na inak bežnej faktúre: členenie DPH pre prenesenie
        // a riadok kontrolného výkazu (SK A.2) / hlášení (CZ A.1) priamo na položke.
        const pdpRiadok = !invoice.reverse_charge && Boolean((it as any).prenesenie);
        /*
          Členenie DPH na každej položke — vlastné, položka v prenesení
          dostane členenie pre prenesenie, inak členenie dokladu (ručné alebo
          automatické z `zauctovanieNaExport`/predvolené). Pohoda ho z hlavičky
          do položiek sama nedoplní (checklist účtovníčky A1.1).
        */
        const cl = zalohova ? "" : clenenieRiadkuVydanej(it, invoice, company, nastavenia, clenenie);
        /*
          KV DPH na každej položke (len SK; CZ verzia element nemá — kontrolné
          hlásenie si Pohoda odvodí z členenia DPH): vlastné, položka
          v prenesení A.2, inak členenie KV faktúry. Výnimky (UN, oslobodené,
          nedaňová položka) pri `kvPolozkyPrePohodu`.
        */
        // Položka v prenesení: písmeno z jej colného kódu, inak z faktúry.
        const pismenoPolozky =
          (it as any).prenesenie || tuzemskePdp
            ? (pismenoPreneseniaKv((invoice as any).pdp_druh, [it as any]) ?? pismenoPdp)
            : null;
        const kvp = podkodKv(kvPolozkyPrePohodu({
          cz: cz || zalohova,
          vlastne: (it as any).kv_clenenie,
          rucneDokladu: (invoice as any).kv_clenenie,
          pdp: pdpRiadok ? "A2" : null,
          clenenie: cl || clenenie,
          dph: dphRiadku,
          zdedene: kvHlavicka,
        }), pismenoPolozky, tuzemskePdp || pdpRiadok);
        /*
          Príznak prenesenia a kód tovaru na položke (invoice.xsd: `PDP` —
          „Příznak Přenesení daňové povinnosti (pouze pro Vydané faktury, Vydané
          zálohové faktury a Ostatní pohledávky)“, `CodePDP` — „Kód zboží (…
          v SK verzi)“). Kód tovaru chce KV A.2 pri tovaroch § 69 ods. 12
          písm. f) až i) ako 4-miestny kód colného sadzobníka (stĺpec TK);
          pri stavebných prácach sa nevypĺňa, preto len keď ho položka má.
        */
        /*
          Zálohová ide bez DPH, ale príznak prenesenia a kód tovaru schéma pri
          vydanej zálohovej faktúre pozná — položka v prenesení (alebo celá
          zálohová v tuzemskom prenesení) ich dostane ako na faktúre.
        */
        const pdpPolozka = zalohova
          ? tuzemskePdp || (!invoice.reverse_charge && Boolean((it as any)._pdp_zalohy))
          : tuzemskePdp || pdpRiadok;
        const kodTovaru = String((it as any).colny_kod ?? "").replace(/\D/g, "").slice(0, 4);
        // Stredisko a činnosť položky (invoice.xsd: po CodePDP, pred intrastatItem) — len pri rozúčtovaní.
        const centre = poPolozkach ? odkazIds("inv:centre", strediskoPolozky(it), "          ") : "";
        const activity = poPolozkach ? odkazIds("inv:activity", cinnostPolozky(it), "          ") : "";
        return `${pk ? `\n          <inv:accounting><typ:ids>${esc(pk)}</typ:ids></inv:accounting>` : ""}${
          cl ? `\n          <inv:classificationVAT><typ:ids>${esc(cl)}</typ:ids></inv:classificationVAT>` : ""
        }${
          kvp
            ? `\n          <inv:classificationKVDPH><typ:ids>${esc(kvp)}</typ:ids></inv:classificationKVDPH>`
            : ""
        }${pdpPolozka ? `\n          <inv:PDP>true</inv:PDP>` : ""}${
          pdpPolozka && !cz && kodTovaru.length === 4 ? `\n          <inv:CodePDP>${kodTovaru}</inv:CodePDP>` : ""
        }${centre}${activity}`;
      };

      const forma = pohodaFormaUhrady(invoice.payment_method);

      // Faktúra v cudzej mene: sumy položiek idú v mene, súhrn s kurzom.
      const domacaMena = domacaMenaFirmy(company);
      const menaFaktury = String(invoice.currency ?? domacaMena).toUpperCase() || domacaMena;
      const cudzia = menaFaktury !== domacaMena;
      const menaBlok = cudzia ? "foreignCurrency" : "homeCurrency";

      const textRozuctovania = skrat(textVystavenej(invoice, ex, cz), 90) || `Faktúra ${invoice.invoice_number ?? ""}`.trim();
      /*
        Text hlavičky = text predkontácie hlavičky z číselníka firmy (napr.
        „Tržby za služby“), ako ho dáva POHODA pri ručnom zápise. Vlastný text
        faktúry („Fakturujeme vám…“) do položiek nejde — ani ako textový
        riadok (Patrik 20. 11. 2026). Bez popisu predkontácie alebo bez
        položiek ostáva text faktúry v hlavičke ako doteraz.
      */
      const textFaktury = textVystavenej(invoice, ex, cz);
      const maDetail = rozRiadky.length > 0 || items.length > 0;
      const popisHlavicky = maDetail ? popisPredkontacieVydanej(nastavenia, predkontacia) : "";
      /*
        Jarmila 9. 12. 2026: do poľa Text v POHODE patrí text faktúry
        („Fakturujeme vám: …“), ako 12. 11. — text predkontácie len vtedy,
        keď faktúra žiadny vlastný text nemá. Do položiek text nejde.
      */
      const vlastnyText = String((invoice as any).intro_note ?? "").trim() || String((invoice as any).notes ?? "").trim();
      const textHlavicky = vlastnyText ? skrat(textFaktury, 240) : popisHlavicky || skrat(textFaktury, 240);
      const itemRows = rozRiadky.length
        ? rozRiadky
            .map((r, i) => {
              const na2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
              const z = smerRiadkov * na2(Number(r.zaklad) || 0);
              const d = smerRiadkov * na2(Number(r.dph) || 0);
              return `
        <inv:invoiceItem>${el("inv:text", skrat(r.text, 90) || textRozuctovania, "          ")}
          <inv:quantity>${smerRiadkov}</inv:quantity>
          <inv:payVAT>false</inv:payVAT>
          ${sadzbaPolozkyXml(kodSadzby(Number(r.sadzba), tab), r.sadzba)}
          <inv:${menaBlok}>${elSuma("typ:unitPrice", Math.abs(Number(r.zaklad) || 0), "            ")}${elSuma(
            "typ:price",
            z,
            "            ",
          )}${elSuma("typ:priceVAT", d, "            ")}${elSuma("typ:priceSum", na2(z + d), "            ")}
          </inv:${menaBlok}>${kodyPolozky(zdrojeKodov[i], r.dph)}
        </inv:invoiceItem>`;
            })
            .join("")
        : items
        .map((it, i) => {
          const kod = kody[i];
          const mnozstvo = zn * Number(it.quantity ?? 0);
          return `
        <inv:invoiceItem>${el("inv:text", skrat(it.name, 90), "          ")}
          <inv:quantity>${mnozstvoPohody(mnozstvo)}</inv:quantity>${el("inv:unit", skrat(it.unit ?? "ks", 10), "          ")}
          <inv:payVAT>false</inv:payVAT>
          ${sadzbaPolozkyXml(kod, it.vat_rate)}${
            // Zľava riadku: jednotková cena je pred zľavou, Pohoda si cenu
            // položky prepočíta sama — bez percenta by vyšla vyššia suma.
            Number((it as any).discount_percent ?? 0) > 0
              ? `\n          <inv:discountPercentage>${Number((it as any).discount_percent)}</inv:discountPercentage>`
              : ""
          }${el("inv:note", poznamkaSColnymKodom((it as any).description, colnePolozky(it)), "          ")}
          <inv:${menaBlok}>${elSuma("typ:unitPrice", it.unit_price, "            ")}${elSuma(
            "typ:price",
            zn * Number(it.subtotal ?? 0),
            "            ",
          )}${elSuma("typ:priceVAT", zn * Number(it.vat_amount ?? 0), "            ")}${elSuma(
            "typ:priceSum",
            zn * Number(it.total ?? 0),
            "            ",
          )}
          </inv:${menaBlok}>${druhDodaniaOss(it)}${kodyPolozky(it)}${intrastatPolozky(it)}
        </inv:invoiceItem>`;
        })
        .join("");

      // Odpočet zálohy je vlastný druh položky, nie záporná bežná položka —
      // Pohoda ho tak vie spárovať so zálohovou faktúrou a nezaúčtuje ho ako
      // ďalšie plnenie. Bez čísla zálohovej faktúry ostane „ručný odpočet" —
      // aj keď zálohová v Pohode (zatiaľ) nie je (`bezOdkazu`, 15. 11. 2026).
      const zalohaRiadok = zalohyFaktury
        .map(
          (zaloha) => `
        <inv:invoiceAdvancePaymentItem>${
          zaloha.cislo && !zaloha.bezOdkazu && !odkazVypadol(zaloha.zalohaId)
            ? `
          <inv:sourceDocument>
            <typ:number>${esc(skrat(zaloha.cislo, 32))}</typ:number>
          </inv:sourceDocument>`
            : ""
        }
          <inv:quantity>1</inv:quantity>
          <inv:payVAT>false</inv:payVAT>
          <inv:rateVAT>${kodSadzby(zaloha.sadzba, tab)}</inv:rateVAT>
          <inv:${menaBlok}>${elSuma("typ:unitPrice", -zaloha.zaklad, "            ")}${elSuma(
            "typ:price",
            -zaloha.zaklad,
            "            ",
          )}${elSuma("typ:priceVAT", -zaloha.dph, "            ")}
          </inv:${menaBlok}>${
            // Názov položky odpočtu podľa nastavenia firmy; predvolene bez poznámky.
            ex.nazovOdpoctu !== "doklad"
              ? el(
                  "inv:note",
                  skrat(
                    nazovPolozkyOdpoctu(
                      zaloha.cislo ? `Odpočet zálohy ${zaloha.cislo}` : "Odpočet zálohy",
                      zaloha.sadzba,
                      ex.nazovOdpoctu,
                    ),
                    90,
                  ),
                  "          ",
                )
              : ""
          }
        </inv:invoiceAdvancePaymentItem>`,
        )
        .join("");

      const adresa = [
        el("typ:company", skrat(invoice.customer_name, 96), "            "),
        el("typ:street", skrat(invoice.customer_street, 64), "            "),
        el("typ:city", skrat(invoice.customer_city, 45), "            "),
        el("typ:zip", skrat(invoice.customer_zip, 15), "            "),
        kodStatu(invoice.customer_country)
          ? `\n            <typ:country><typ:ids>${kodStatu(invoice.customer_country)}</typ:ids></typ:country>`
          : "",
        el("typ:ico", skrat(icoPrePohodu(invoice.customer_ico, invoice.customer_name, invoice.customer_country, (company as any)?.pohoda_ico_z_mena), 15), "            "),
        el("typ:dic", skrat(invoice.customer_dic, 18), "            "),
        el("typ:icDph", skrat(invoice.customer_ic_dph, 18), "            "),
        el("typ:email", skrat(invoice.customer_email, 98), "            "),
      ].join("");

      // Poznámka pre účtovníka. Prenesenie daňovej povinnosti sa z holých čísel
      // nedá spoznať — na doklade sú nulové sadzby ako pri oslobodení.
      const poznamky = [
        invoice.reverse_charge
          ? "Prenesenie daňovej povinnosti"
          : items.some((x: any) => x.prenesenie)
            ? "Prenesenie daňovej povinnosti pri položkách PDP"
            : "",
        statOss ? `OSS — štát spotreby ${statOss.kod}` : "",
        /*
          Opravný doklad podľa § 25a ide do Pohody ako dobropis (zníženie) alebo
          vrubopis (vrátenie po zaplatení). Veta v poznámke ho pri importe
          z Pohody vráti ako opravu § 25a, nie ako obyčajný dobropis/ťarchopis.
        */
        (invoice as any).oprava_25a ? VETA_25A_POHODA : "",
        skrat(invoice.notes, 200),
      ]
        .filter(Boolean)
        .join(" · ");

      // Dobropis naviazaný na pôvodnú faktúru. Pohoda ho potom vedie ako
      // opravný doklad k nej, nie ako samostatný záporný doklad — vďaka tomu
      // sedí párovanie aj kontrolný výkaz. `itemTransfer="false"`, lebo položky
      // nesieme vlastné: dobropis býva čiastočný.
      const opravovana = opravny ? opts.opravovane?.[String(invoice.id ?? "")] : null;
      // SK „Pôvodné číslo dokladu" dobropisu/vrubopisu — kontrolný výkaz (C.1)
      // ho chce aj vtedy, keď pôvodná faktúra v Pohode nie je.
      const povodneCislo =
        opravny && !cz
          ? String(
              opts.povodneCisla?.[String(invoice.id ?? "")] ||
                (invoice as any)._opravujeCislo ||
                opravovana ||
                "",
            ).trim()
          : "";
      /*
        Vrubopis (aj kladná oprava § 25a) väzbu `correctiveDocument` nesmie
        mať: POHODA SK 14404.8 ho s ňou odmietne celý („Nebol nájdený
        odkazovaný záznam“), hoci pôvodná faktúra v nej je — overené naostro
        15. 11. 2026; dobropis s tou istou väzbou prejde. Pôvodné číslo pre
        KV ide ďalej v `originalDocumentNumber`.
      */
      const vazba = opravovana && invoiceType !== "issuedDebitNote" && !odkazVypadol((invoice as any).opravuje_fakturu_id)
        ? `
      <inv:correctiveDocument itemTransfer="false">
        <typ:sourceDocument>
          <typ:number>${esc(skrat(opravovana, 32))}</typ:number>
        </typ:sourceDocument>
      </inv:correctiveDocument>`
        : "";

      return `
  <dat:dataPackItem id="${esc(invoice.id ? idDokladuPohody(invoice.id, (invoice as any).pohoda_verzia) : `INV${idx + 1}`)}" version="2.0">
    <inv:invoice version="2.0">${vazba}
      <inv:invoiceHeader>
        <inv:invoiceType>${invoiceType}</inv:invoiceType>
        <inv:number><typ:numberRequested>${esc(invoice.invoice_number)}</typ:numberRequested></inv:number>${el(
          "inv:symVar",
          // VS je číselný; bez vlastného sa berú číslice z čísla faktúry (tak to
          // robí aj Pohoda) — „FA2026/01" by inak párovanie z banky nenašlo.
          skrat(
            vsVystavenej(invoice),
            20,
          ),
          "        ",
        )}${el("inv:symConst", skrat(invoice.constant_symbol, 4), "        ")}${el(
          "inv:symSpec",
          skrat(invoice.specific_symbol, 16),
          "        ",
        )}${el("inv:originalDocumentNumber", skrat(povodneCislo, 32), "        ")}
        <inv:date>${esc(invoice.issue_date)}</inv:date>${el(
          "inv:dateTax",
          // Výslovný dátum daňovej povinnosti (`datum_dph`) má prednosť pred DUZP.
          (invoice as any).datum_dph || (invoice.delivery_date ?? invoice.issue_date),
          "        ",
        )}${
          // CZ opravný daňový doklad: dátum pre kontrolné hlásenie (inak ostane prázdny).
          cz && opravny
            ? el("inv:dateKHDPH", (invoice as any).datum_dph || (invoice.delivery_date ?? invoice.issue_date), "        ")
            : ""
        }${
          /*
            Dátum uplatnenia DPH dobropisu/vrubopisu (CZ opravného daňového
            dokladu) — podľa neho Pohoda zaradí opravu do priznania (invoice.xsd,
            `dateApplicationVAT`: „Datum pro zařazení dobropisu, resp. opravného
            daňového dokladu do přiznání k DPH“). Oprava patrí do obdobia, v
            ktorom bola vyhotovená (§ 25 ods. 1) — rovnako ako vo výkazoch Faktera.
            Bez neho by sa riadila dátumom dodania pôvodného plnenia.
          */
          opravny
            ? el("inv:dateApplicationVAT", (invoice as any).datum_dph || (invoice.issue_date ?? invoice.delivery_date), "        ")
            : ""
        }${el("inv:dateDue", invoice.due_date, "        ")}${el(
          "inv:dateAccounting",
          nastavenia?.datumZauctovaniaPevny || datumZauctovania(invoice.issue_date, nastavenia?.zamknuteDo),
          "        ",
        )}${el(
          "inv:text",
          // Text predkontácie, inak „text nad položkami" (to, čo sa fakturuje).
          // Poznámka ide do poznámky.
          textHlavicky,
          "        ",
        )}${el("inv:note", poznamky, "        ")}${
          predkontacia
            ? `\n        <inv:accounting><typ:ids>${esc(predkontacia)}</typ:ids></inv:accounting>`
            : ""
        }${
          clenenie
            ? `\n        <inv:classificationVAT><typ:ids>${esc(clenenie)}</typ:ids></inv:classificationVAT>`
            : ""
        }${
          kvHlavicka
            ? `\n        <inv:classificationKVDPH><typ:ids>${esc(kvHlavicka)}</typ:ids></inv:classificationKVDPH>`
            : ""
        }${
          odkazIds("inv:centre", strediskoHlavicky, "        ") +
          odkazIds("inv:activity", cinnostHlavicky, "        ") +
          // Už odoslaná eFaktúra: účtovníčka ju v Pohode nesmie poslať cez Peppol druhýkrát.
          el(
            "inv:intNote",
            skrat(intNoteSEfakturou((invoice as any).int_poznamka, (invoice as any)._efakturaOdoslana), 240),
            "        ",
          )
        }${
          opts.zakazky?.[String(invoice.job_id ?? "")]
            ? `\n        <inv:contract><typ:ids>${esc(
                opts.zakazky[String(invoice.job_id)],
              )}</typ:ids></inv:contract>`
            : ""
        }${
          invoice.order_number
            ? `\n        <inv:numberOrder>${esc(skrat(invoice.order_number, 32))}</inv:numberOrder>`
            : ""
        }${statOss ? `\n        <inv:MOSS><typ:ids>${esc(statOss.kod)}</typ:ids></inv:MOSS>` : ""}
        <inv:partnerIdentity>${extIdPartnera(ex, nastavenia, (invoice as any).customer_id)}
          ${zaciatokAdresyPartnera(adresa)}${adresa}
          </typ:address>
        </inv:partnerIdentity>
        <inv:paymentType><typ:paymentType>${forma}</typ:paymentType></inv:paymentType>${
          /*
            Účet sa v Pohode vyberá skratkou jej bankového účtu (vzor
            Stormware: <typ:ids>KB</typ:ids>). IBAN bez kódu banky Pohoda
            nenájde a doklad odmietne; bez skratky použije účet z nastavenia.
          */
          bankaFaktury(invoice, nastavenia)
            ? `\n        <inv:account><typ:ids>${esc(bankaFaktury(invoice, nastavenia))}</typ:ids></inv:account>`
            : ""
        }
      </inv:invoiceHeader>
      <inv:invoiceDetail>${itemRows}${zalohaRiadok}
      </inv:invoiceDetail>
      <inv:invoiceSummary>${
        /*
          Sumy aj zaokrúhlenie prichádzajú hotové z Faktera — Pohoda ich nemá
          prerátať podľa svojho globálneho nastavenia. Doklad bez zaokrúhlenia
          sa nezaokrúhľuje; so zaokrúhlením rozhodne `priceRound`.
        */
        zaokruhlenie ? "" : "\n        <inv:roundingDocument>none</inv:roundingDocument>"
      }
        <inv:roundingVAT>none</inv:roundingVAT>${cudzia ? "" : `
        <inv:homeCurrency>${elSuma(

          "typ:priceNone",
          zn * (zaklad(s0) - uber("none", "zaklad")),
          "          ",
        )}${elSuma("typ:price3", zn * (zaklad(s3) - uber("third", "zaklad")), "          ")}${elSuma(
          "typ:price3VAT",
          zn * (dan(s3) - uber("third", "dph")),
          "          ",
        )}${elSuma(
          "typ:priceLow",
          zn * (zaklad(sLow) - uber("low", "zaklad")),
          "          ",
        )}${elSuma(
          "typ:priceLowVAT",
          zn * (dan(sLow) - uber("low", "dph")),
          "          ",
        )}${elSuma(
          "typ:priceHigh",
          zn * (zaklad(sHigh) - uber("high", "zaklad")),
          "          ",
        )}${elSuma("typ:priceHighVAT", zn * (dan(sHigh) - uber("high", "dph")), "          ")}
          <typ:round><typ:priceRound>${fixed2(zn * zaokruhlenie)}</typ:priceRound></typ:round>
        </inv:homeCurrency>`}${
          cudzia
            ? cudziaMenaSuhrn(
                menaFaktury,
                Number((invoice as any).exchange_rate),
                // Súčet dokladu je po odpočte zálohy (položka odpočtu je záporná) —
                // inak Pohoda hlási nesúlad súčtu s položkami.
                zn * (celkom - zalohaZaklad - zalohaDan),
                zn * zaokruhlenie,
                "        ",
                (company as any)?.country,
              )
            : ""
        }
      </inv:invoiceSummary>${prilohaOdkaz(
        `Faktúra ${invoice.invoice_number ?? ""} (PDF)`,
        opts.odkazy?.[String(invoice.id ?? "")],
        "      ",
      )}
    </inv:invoice>
  </dat:dataPackItem>`;
    })
    .join("");
}

/**
 * Pokladničné doklady ako agenda `voucher` (príjmový a výdavkový doklad).
 *
 * **Bez rozpisu DPH.** Pohyb v pokladni u nás nemá sadzbu — evidujú sa ním
 * vklady, výbery a drobné výdavky, kým doklady s DPH sú prijaté doklady a
 * faktúry. Zapisovať vymyslenú sadzbu by znamenalo tichú chybu v priznaní,
 * takže celá suma ide do nulovej priehradky a DPH priradí účtovník, ak nejaká
 * na doklad patrí.
 *
 * Číslo dokladu si Pohoda pridelí z vlastnej rady; naše číslo je v texte, aby
 * sa dal pohyb spätne nájsť.
 */
export function buildPohodaCashXml(opts: {
  company: CompanyRow;
  pohyby: DokladRow[];
  nastavenia?: PohodaNastavenia;
}): string {
  return obalka({
    nastavenia: opts.nastavenia,
    ico: opts.company?.ico,
    note: "Pokladňa z Faktero",
    prefixy: ["vch"],
    entries: polozkyPokladne(opts),
  });
}

/**
 * Pohyby, ktoré do Pohody ísť nemôžu, lebo ich pokladňa (ani predvolená)
 * nemá skratku pokladne v Pohode.
 */
export function pohybyBezPokladne<T>(pohyby: readonly T[], nastavenia?: PohodaNastavenia | null): T[] {
  return (pohyby ?? []).filter((p) => !kodPokladneDokladu(p as any, nastavenia));
}

/** Položky `dataPackItem` s pokladničnými dokladmi — bez obálky. */
export function polozkyPokladne(opts: {
  company: CompanyRow;
  pohyby: DokladRow[];
  nastavenia?: PohodaNastavenia;
}): string {
  const { pohyby, nastavenia } = opts;
  const domaca = domacaMenaFirmy(opts.company);

  return pohyby
    .map((p, idx) => {
      /*
        Skratka podľa pokladne pohybu (viac pokladní), inak predvolená. Bez
        skratky Pohoda doklad nezaloží (voucher.xsd: `cashAccount` je
        „vyžadován při vytvoření dokladu“) — pohyb sa vynechá, volajúci to
        ohlási (`pohybyBezPokladne`).
      */
      const kod = kodPokladneDokladu(p as any, nastavenia);
      if (!kod) return "";
      const mena = String(menaPokladneDokladu(p as any, nastavenia) ?? domaca).toUpperCase();
      // `prijem` = príjmový doklad, čokoľvek iné je výdavok.
      const druh = String(p?.type ?? "") === "prijem" ? "receipt" : "expense";
      const suma = Math.abs(Number(p?.amount ?? 0));
      const popis = skrat(
        [p?.entry_number, p?.description, p?.category].filter(Boolean).join(" — "),
        240,
      );

      return `
  <dat:dataPackItem id="${esc(p?.id ? idDokladuPohody(p.id, (p as any).pohoda_verzia) : `POK${idx + 1}`)}" version="2.0">
    <vch:voucher version="2.0">
      <vch:voucherHeader>
        <vch:voucherType>${druh}</vch:voucherType>
        <vch:cashAccount><typ:ids>${esc(kod)}</typ:ids></vch:cashAccount>
        <vch:date>${esc(p?.entry_date ?? "")}</vch:date>
        <vch:dateTax>${esc(p?.entry_date ?? "")}</vch:dateTax>${
          nastavenia?.predkontaciaPokladna
            ? `\n        <vch:accounting><typ:ids>${esc(nastavenia.predkontaciaPokladna)}</typ:ids></vch:accounting>`
            : ""
        }${
          /*
            Pohyb pokladne je vždy bez DPH (priceNone). Bez členenia mu
            POHODA dosadí tuzemské UD/PD (overené naostro 15. 11. 2026) —
            preto výslovne „nezahŕňať do DPH“, rovnako ako banka (S13).
          */
          `\n        <vch:classificationVAT><typ:classificationVATType>nonSubsume</typ:classificationVATType></vch:classificationVAT>`
        }${el("vch:text", popis || "Pokladničný doklad", "        ")}${el(
          "vch:note",
          skrat(p?.note, 200),
          "        ",
        )}
      </vch:voucherHeader>
      <vch:voucherSummary>${
        mena !== domaca
          ? /*
              Valutová pokladňa: suma je v mene pokladne. Kurz Faktero pri
              pohybe nemá — Pohoda ho doplní z kurzového lístka ku dňu
              dokladu (`typ:rate` je v typeCurrencyForeign nepovinný).
            */
            `
        <vch:foreignCurrency>
          <typ:currency><typ:ids>${esc(mena)}</typ:ids></typ:currency>
          <typ:priceSum>${fixed2(suma)}</typ:priceSum>
        </vch:foreignCurrency>`
          : `
        <vch:homeCurrency>
          <typ:priceNone>${fixed2(suma)}</typ:priceNone>
          <typ:round><typ:priceRound>0.00</typ:priceRound></typ:round>
        </vch:homeCurrency>`
      }
      </vch:voucherSummary>
    </vch:voucher>
  </dat:dataPackItem>`;
    })
    .join("");
}

/**
 * Predkontácia hlavičky dokladu rozúčtovaného po položkách.
 *
 * Vlastná z nastavení firmy má prednosť. Inak SK: kód prvej položky — POHODA
 * SK predkontáciu „Rozúčtovať“ nemá (pevné sú len Ručne, Neviem, Bez); s ňou
 * dala hlavičke „Neviem“ a doklad ostal nezaúčtovaný. Overené naostro
 * 15. 11. 2026: rozúčtované doklady PALIERY majú v hlavičke bežný kód
 * a položky vlastné, ktoré POHODA ponechá. CZ ostáva „Rozúčtovat“ (neoverené).
 */
export function hlavickaRozuctovania(
  krajina: string | null | undefined,
  vlastna: string | null | undefined,
  kodyPoloziek: readonly (string | null | undefined)[],
  predvolena?: string | null,
): string {
  const v = String(vlastna ?? "").trim();
  if (v) return v;
  if (krajinaDane(krajina) === "CZ") return "Rozúčtovat";
  return kodyPoloziek.map((k) => String(k ?? "").trim()).find(Boolean) || String(predvolena ?? "").trim();
}

/* ---------------- Bankový výpis ---------------- */

/**
 * Jeden pohyb z bankového výpisu — tak, ako ho človek potvrdí na obrazovke.
 *
 * Suma je vždy **kladná**; o smere hovorí `smer`, rovnako ako v pokladni.
 * Záporná suma s `receipt` by v Pohode urobila príjem mínus, čo je tichá chyba.
 */
export type VypisPohyb = {
  /** Dátum pripísania/odpísania, `YYYY-MM-DD`. */
  datum: string;
  suma: number;
  smer: "prijem" | "vydaj";
  popis?: string | null;
  /** Názov protistrany, ak ho výpis uvádza. */
  protistrana?: string | null;
  /** Protiúčet — IBAN alebo číslo účtu. */
  protiucet?: string | null;
  /** Zostatok na účte po tomto pohybe. Do Pohody nejde, slúži na kontrolu. */
  zostatok?: number | null;
  vs?: string | null;
  ks?: string | null;
  ss?: string | null;
  /** Čím ten pohyb je — poplatok, daň, úhrada faktúry… Viď `vypis-oznacenie.ts`. */
  oznacenie?: KodOznacenia | null;
  /** Predkontácia z pravidla automatického účtovania pre banku — má prednosť pred všetkým. */
  predkontacia?: string | null;
  /**
   * Id pohybu vo Fakteri (`bank_transactions.id`) — z neho je `dataPackItem@id`,
   * aby POHODA ten istý pohyb pri opakovanom importe odmietla (V7).
   */
  id?: string | null;
  /**
   * Kurz pohybu v cudzej mene v zápise banky krajiny firmy (SK: mena za 1 €
   * podľa ECB, CZ: Kč za 1 jednotku podľa ČNB). Bez neho si ho POHODA doplní
   * z kurzového lístka.
   */
  kurz?: number | null;
  /**
   * Poradie pohybu vo výpise (`numberMovement`). Konektor posiela pohyby
   * mesiaca po častiach — poradie v mesačnom výpise účtu mu dá to isté číslo,
   * aké má pohyb v ručnom „XML pre POHODU“ za ten mesiac. Bez neho poradie v zozname.
   */
  poradie?: number | null;
};

/**
 * Protiúčet rozdelený na číslo a kód banky.
 *
 * Pohoda ich chce oddelene a **obidve naraz** (`typ:myGroupOfAccount`), takže
 * keď sa kód banky nedá zistiť, protiúčet sa nezapíše vôbec — polovičný by celý
 * import zhodil. Zo slovenského IBAN je kód banky na 5.–8. znaku, český má
 * kód za lomkou.
 */
export function rozdelUcet(ucet: unknown): { cislo: string; kodBanky: string } | null {
  const s = String(ucet ?? "")
    .replace(/\s+/g, "")
    .toUpperCase();
  if (!s) return null;

  const lomka = /^([0-9-]{1,20})\/([0-9]{4})$/.exec(s);
  if (lomka) return { cislo: lomka[1], kodBanky: lomka[2] };

  const iban = /^(SK|CZ)\d{2}(\d{4})[0-9A-Z]{6,20}$/.exec(s);
  if (iban) return { cislo: s, kodBanky: iban[2] };

  return null;
}

/**
 * Bankový výpis do Pohody.
 *
 * Pohoda drží pohyby ako saminé doklady, nie ako jeden výpis, takže sa
 * vyváža riadok po riadku. Číslo výpisu a poradie pohybu idú do
 * `statementNumber` — podľa nich účtovník pozná, z ktorého výpisu doklad je,
 * a spolu smú mať najviac desať znakov.
 */
export function buildPohodaBankXml(opts: {
  company: CompanyRow;
  pohyby: VypisPohyb[];
  /** Číslo výpisu z papiera, napr. `8` alebo `2026001`. */
  cisloVypisu?: string | null;
  /** Dátum výpisu; keď chýba, berie sa dátum posledného pohybu. */
  datumVypisu?: string | null;
  nastavenia?: PohodaNastavenia;
  /** IBAN účtu výpisu — súčasť id pohybu, ktorý nemá vlastné id. */
  ucet?: string | null;
  /** Mena účtu; iná než domáca ide ako `foreignCurrency` (V10). */
  mena?: string | null;
  /** Poradie pohybu na štyri číslice (`0001`) — nový formát výpisu (banka-pohoda.ts). */
  zarovnatPoradie?: boolean;
  /**
   * Hotové položky automatickej likvidácie ({@link polozkyAutomatickejLikvidacie})
   * za pohybmi — ako v dávke konektora; XML import pohyby s faktúrami sám nespáruje.
   */
  likvidacia?: string;
}): string {
  return obalka({
    nastavenia: opts.nastavenia,
    ico: opts.company?.ico,
    note: "Bankový výpis z Faktero",
    prefixy: ["bnk", ...(opts.likvidacia ? ["lqd", "ftr"] : [])],
    entries: polozkyBankovehoVypisu(opts) + (opts.likvidacia ?? ""),
  });
}

/**
 * Automatická likvidácia (párovanie) bankových pohybov s dokladmi v POHODE.
 *
 * XML import bankové doklady s faktúrami sám nespáruje — overené v POHODE SK
 * 14404.8 (kópia PALIERY, 16. 11. 2026): pohyby prešli, faktúry ostali
 * neuhradené, kým sa nespustila automatická likvidácia. Filter dátumu je na
 * **dátum bankového dokladu** (dátum výpisu — u nás koniec mesiaca, najviac
 * dnes), nie na dátum platby; s dňom platby POHODA nespárovala nič.
 *
 * Pravidlo párovania sa odkazuje cez `typ:id` — 1 je v POHODE predvolene
 * „Výpisy“ (zoznam vráti `lst:listRulesPairingRequest`).
 */
export function polozkyAutomatickejLikvidacie(
  ucty: { id: string; skratka: string; od: string; do: string }[],
  pravidloId: number,
): string {
  return ucty
    .map(
      (u) => `
  <dat:dataPackItem id="${esc(u.id)}" version="2.0">
    <lqd:automaticLiquidation version="2.0">
      <lqd:record>
        <ftr:filter>
          <ftr:bankAccount><typ:ids>${esc(skrat(u.skratka, 19))}</typ:ids></ftr:bankAccount>
          <ftr:dateFrom>${esc(u.od)}</ftr:dateFrom>
          <ftr:dateTill>${esc(u.do)}</ftr:dateTill>
        </ftr:filter>
      </lqd:record>
      <lqd:ruleOfPairing><typ:id>${Math.trunc(pravidloId)}</typ:id></lqd:ruleOfPairing>
    </lqd:automaticLiquidation>
  </dat:dataPackItem>`,
    )
    .join("");
}

/**
 * Obálka bankového výpisu okolo hotových položiek (viac účtov či mesiacov v
 * jednom súbore — `pohoda-banka.xml` v mesačnom balíku). Tá istá ako pri
 * {@link buildPohodaBankXml}; predkontácie sa neprekladajú, rovnako ako tam.
 */
export function obalkaBankovehoVypisu(company: CompanyRow, entries: string): string {
  return obalka({ ico: company?.ico, note: "Bankový výpis z Faktero", prefixy: ["bnk"], entries });
}

/** Položky `dataPackItem` s pohybmi z výpisu — bez obálky. */
export function polozkyBankovehoVypisu(opts: {
  company: CompanyRow;
  pohyby: VypisPohyb[];
  cisloVypisu?: string | null;
  datumVypisu?: string | null;
  nastavenia?: PohodaNastavenia;
  ucet?: string | null;
  mena?: string | null;
  /** Poradie pohybu na štyri číslice (`0001`) — nový formát výpisu. */
  zarovnatPoradie?: boolean;
}): string {
  const { pohyby, nastavenia } = opts;
  const cislo = skrat(opts.cisloVypisu, 10);
  const datumVypisu = String(opts.datumVypisu ?? "").trim();
  /*
    Id pohybu jedinečné naprieč účtami a mesiacmi a stále pre ten istý pohyb
    (banka-pohoda-id.ts). Predtým `VYPIS-1`, `VYPIS-2`… v každom výpise —
    POHODA s kontrolou duplicity by druhý mesiac odmietla.
  */
  const idPohybov = idPohybovVypisu(pohyby, opts.ucet || nastavenia?.banka || "");
  /*
    Účet v cudzej mene (V10): suma ide ako `foreignCurrency` s menou a kurzom,
    domácu sumu si POHODA prepočíta. Predtým išlo vždy `homeCurrency`, takže
    1 000 Kč sa nahralo ako 1 000 €.
  */
  const domaca = domacaMenaFirmy(opts.company);
  const menaUctu = String(opts.mena ?? "").trim().toUpperCase() || domaca;
  const cudzia = menaUctu !== domaca;

  return pohyby
    .map((p, idx) => {
      const druh = p.smer === "prijem" ? "receipt" : "expense";
      const suma = Math.abs(Number(p.suma ?? 0));
      const poradieCislo = String(p.poradie ?? idx + 1);
      const poradie = opts.zarovnatPoradie ? poradieCislo.padStart(4, "0") : poradieCislo;
      const ucet = rozdelUcet(p.protiucet);

      // Číslo výpisu a poradie pohybu sa spolu musia zmestiť do desiatich
      // znakov; keď je číslo výpisu dlhé, poradie sa vynechá.
      const cisloVypisuXml =
        cislo || poradie
          ? `
        <bnk:statementNumber>${el("bnk:statementNumber", cislo, "          ")}${
          cislo.length + poradie.length <= 10 ? el("bnk:numberMovement", poradie, "          ") : ""
        }
        </bnk:statementNumber>`
          : "";

      const popis = skrat(p.popis, 96);

      /*
        Predkontácia podľa označenia platby má prednosť pred spoločnou —
        kvôli tomu sa označenie pýta. Prázdna hodnota v číselníku nie je
        predkontácia, tak sa berie tá spoločná.
      */
      const podlaOznacenia = p.oznacenie
        ? (nastavenia?.predkontacieOznaceni?.[p.oznacenie] ?? "")
        : "";
      const predkontacia = String(
        p.predkontacia || podlaOznacenia || nastavenia?.predkontaciaBanka || "",
      ).trim();

      return `
  <dat:dataPackItem id="${esc(idPohybov[idx])}" version="2.0">
    <bnk:bank version="2.0">
      <bnk:bankHeader>
        <bnk:bankType>${druh}</bnk:bankType>${
          nastavenia?.banka
            ? `\n        <bnk:account><typ:ids>${esc(nastavenia.banka)}</typ:ids></bnk:account>`
            : ""
        }${cisloVypisuXml}${el("bnk:symVar", skrat(p.vs, 20), "        ")}${el(
          "bnk:dateStatement",
          datumVypisu,
          "        ",
        )}
        <bnk:datePayment>${esc(p.datum)}</bnk:datePayment>${
          predkontacia
            ? `\n        <bnk:accounting><typ:ids>${esc(predkontacia)}</typ:ids></bnk:accounting>`
            : ""
        }${
          /*
            Úhrada, poplatok či úrok z banky do priznania DPH nepatria (S13) —
            bez členenia by POHODA predvolila tuzemské plnenie (bank.xsd:
            „přednastavená hodnota je inland“).
          */
          `\n        <bnk:classificationVAT><typ:classificationVATType>nonSubsume</typ:classificationVATType></bnk:classificationVAT>`
        }${el("bnk:text", textPohybuPrePohodu({ ...p, popis }), "        ")}${
          p.protistrana
            ? `
        <bnk:partnerIdentity>
          <typ:address>
            <typ:company>${esc(skrat(p.protistrana, 96))}</typ:company>
          </typ:address>
        </bnk:partnerIdentity>`
            : ""
        }${
          ucet
            ? `
        <bnk:paymentAccount>
          <typ:accountNo>${esc(ucet.cislo)}</typ:accountNo>
          <typ:bankCode>${esc(ucet.kodBanky)}</typ:bankCode>
        </bnk:paymentAccount>`
            : ""
        }${el("bnk:symConst", skrat(p.ks, 4), "        ")}${el("bnk:symSpec", skrat(p.ss, 16), "        ")}${el(
          "bnk:note",
          nazovOznacenia(p.oznacenie) ?? "",
          "        ",
        )}${
          /*
            Protiúčet, ktorý sa do `paymentAccount` nezmestí (zahraničný IBAN —
            POHODA chce k nemu SWIFT, ktorý nemáme), sa nestratí: ide do
            internej poznámky (N7).
          */
          !ucet && String(p.protiucet ?? "").trim()
            ? el("bnk:intNote", `Protiúčet: ${String(p.protiucet).replace(/\s+/g, "")}`, "        ")
            : ""
        }${
          /*
            Bez tohto POHODA každý načítaný pohyb označí v stĺpci „X“
            (bank.xsd: predvolene „označený záznam“) — Timotea 21. 12. 2026.
          */
          "\n        <bnk:markRecord>false</bnk:markRecord>"
        }
      </bnk:bankHeader>
      <bnk:bankSummary>${
        cudzia
          ? (() => {
              const k = Number(p.kurz);
              const kurz = k > 0 ? kurzPrePohodu(k, (opts.company as any)?.country) : null;
              return `
        <bnk:foreignCurrency>
          <typ:currency><typ:ids>${esc(menaUctu)}</typ:ids></typ:currency>${
            kurz && kurz.rate > 0
              ? `\n          <typ:rate>${kurz.rate}</typ:rate>\n          <typ:amount>${kurz.amount}</typ:amount>`
              : ""
          }
          <typ:priceSum>${fixed2(suma)}</typ:priceSum>
        </bnk:foreignCurrency>`;
            })()
          : `
        <bnk:homeCurrency>
          <typ:priceNone>${fixed2(suma)}</typ:priceNone>
        </bnk:homeCurrency>`
      }
      </bnk:bankSummary>
    </bnk:bank>
  </dat:dataPackItem>`;
    })
    .join("");
}

/** Riadok rozpisu DPH tak, ako ho ukladá rozpoznávanie dokladov. */
type RozpisDph = { sadzba: number; zaklad: number; dph: number };

function rozpisDokladu(doklad: DokladRow): RozpisDph[] {
  return rozpisBlocku(doklad);
}

/**
 * Prijaté doklady (bločky, prijaté faktúry) ako `receivedInvoice`.
 *
 * Zapisuje sa **len súhrn po sadzbách, nie položky**. Doklad z bločku má
 * položky v cenách s daňou a býva ich aj dvadsať („Záloh plech"); do
 * účtovníctva z nich nie je nič, kým rozpis DPH — ktorý pri rozpoznávaní
 * ukladáme — je presne to, čo účtovník potrebuje, a sedí na halier.
 *
 * Číslo dokladu si Pohoda pridelí z vlastnej rady; číslo od dodávateľa ide do
 * variabilného symbolu, tak ako sa prijaté faktúry zadávajú ručne.
 */
export function buildPohodaExpensesXml(opts: {
  company: CompanyRow;
  doklady: DokladRow[];
  nastavenia?: PohodaNastavenia;
}): string {
  const entries = polozkyDokladov(opts);
  // Prázdny dataPack schéma Pohody nepripúšťa (chce aspoň jeden dataPackItem);
  // keď neprejde žiadny doklad, súbor nevznikne a volajúci to povie.
  if (!entries.trim()) return "";
  return obalka({
    nastavenia: opts.nastavenia,
    ico: opts.company?.ico,
    note: "Prijaté doklady z Faktero",
    prefixy: ["inv", "vch", "int"],
    entries,
  });
}

/**
 * Kurz prijatého dokladu v cudzej mene: prijatá faktúra ho nesie ako `_kurz`,
 * bloček vo vlastnom stĺpci `exchange_rate` (ECB/ČNB k dňu nákupu).
 */
function kurzDokladu(d: any): number {
  const k = Number(d?._kurz);
  return k > 0 ? k : Number(d?.exchange_rate) || 0;
}

/** Daňový doklad k prijatej platbe ako interný doklad pre {@link polozkyDokladov}. */
function dokladKPlatbeAkoDoklad(
  invoice: InvoiceRow,
  items: ItemRow[],
  nastavenia?: PohodaNastavenia,
  cz = false,
): DokladRow {
  const po = new Map<number, { sadzba: number; zaklad: number; dph: number }>();
  for (const it of items) {
    const sz = Number(it.vat_rate ?? 0);
    const r = po.get(sz) ?? { sadzba: sz, zaklad: 0, dph: 0 };
    r.zaklad = Math.round((r.zaklad + Number(it.subtotal ?? 0)) * 100) / 100;
    r.dph = Math.round((r.dph + Number(it.vat_amount ?? 0)) * 100) / 100;
    po.set(sz, r);
  }
  const inv = invoice as any;
  return {
    id: inv.id,
    company_id: inv.company_id,
    supplier_name: inv.customer_name,
    supplier_ico: inv.customer_ico,
    supplier_dic: inv.customer_dic,
    supplier_ic_dph: inv.customer_ic_dph,
    supplier_street: inv.customer_street,
    supplier_city: inv.customer_city,
    supplier_zip: inv.customer_zip,
    document_number: inv.invoice_number,
    issue_date: inv.issue_date,
    currency: inv.currency,
    /*
      Kurz dokladu v cudzej mene — bez neho ho `polozkyDokladov` vyradil,
      hoci faktúra prešla kontrolou a export ju zapísal ako odovzdanú
      (audit 14. 11. 2026, V3). Doklad bez kurzu zastaví `pohodaPrekazka`.
    */
    _kurz: Number(inv.exchange_rate) || 0,
    total_amount: Number(inv.total ?? 0),
    vat_breakdown: [...po.values()],
    pohoda_predkontacia: inv.pohoda_predkontacia || nastavenia?.predkontaciaZaloha || null,
    pohoda_clenenie_dph: inv.pohoda_clenenie_dph || nastavenia?.clenenieDph || null,
    kv_clenenie: inv.kv_clenenie ?? null,
    stredisko: inv.stredisko,
    cinnost: inv.cinnost,
    int_poznamka: inv.int_poznamka,
    job_id: inv.job_id,
    pohoda_verzia: inv.pohoda_verzia,
    _agenda: "int",
    _typPohody: "danovyDokladKPlatbe",
    _povodneCislo: inv.invoice_number,
    _symVar: vsVystavenej(inv),
    // Dátum dodania = deň prijatia platby (§ 19 ods. 4) — `delivery_date`, inak zaplatenie, inak vystavenie.
    _datumDph: inv.delivery_date || String(inv.paid_at ?? "").slice(0, 10) || inv.issue_date,
    // Výslovný dátum daňovej povinnosti (dateTax, dateKVDPH) — prázdny = deň platby.
    _datumDphVyslovny: inv.datum_dph || null,
    _text: `${cz ? "Daňový doklad k přijaté platbě" : "Daňový doklad k prijatej platbe"} ${inv.invoice_number ?? ""}`.trim(),
  } as DokladRow;
}

/** Prijatý dobropis s kladnými sumami (súhrn, rozpis, položky aj rozúčtovanie). */
function kladnyDobropis(d: DokladRow): DokladRow {
  const a = (x: unknown) => (x == null ? x : Math.abs(Number(x)));
  const riadky = (arr: unknown) =>
    Array.isArray(arr)
      ? arr.map((r: any) => ({ ...r, zaklad: a(r?.zaklad), dph: a(r?.dph), cena: r?.cena == null ? r?.cena : a(r.cena) }))
      : arr;
  return {
    ...d,
    total_amount: a(d?.total_amount),
    net_amount: a(d?.net_amount),
    vat_amount: a(d?.vat_amount),
    vat_breakdown: riadky(d?.vat_breakdown),
    rozuctovanie: riadky(d?.rozuctovanie),
    _polozkyPrijatej: riadky(d?._polozkyPrijatej),
  } as DokladRow;
}

/**
 * Interný doklad samozdanenia prijatej faktúry — „Priznanie DPH“ (`dan`)
 * alebo „Odpočet DPH“ (`odp`) tak, ako ho zadáva účtovníčka PALIERY
 * (`samozdanenie-pohoda.ts`): dátumy = deň vzniku daňovej povinnosti, VS
 * a číslo faktúry dodávateľa, dodávateľ ako partner, jedna položka na
 * sadzbu (základ, daň), členenie DPH a KV B1 v hlavičke aj v položke.
 * Faktúra v cudzej mene: položky aj v mene faktúry s jej kurzom.
 */
function internyDokladSamozdania(o: {
  id: string;
  rad: string | null | undefined;
  symVar: string;
  /** Párovací symbol faktúry — ten istý ako na faktúre, nech sa doklady v POHODE spárujú. */
  symPar: string;
  povodne: string;
  /** Interná poznámka s odkazom na faktúru (väzbu importom vytvoriť nejde). */
  poznamka: string;
  /** Deň vzniku daňovej povinnosti (dateTax prijatej faktúry). */
  den: string;
  datumUctovania: string;
  datumDodania: string;
  text: string;
  textPolozky: string;
  adresa: string;
  partnerExt: string;
  stredisko: unknown;
  clenenie: string;
  predkontacia: string | null | undefined;
  riadky: RiadokSamozdania[];
  /** Mena faktúry, keď nie je domáca. */
  mena: string | null;
  kurz: number;
  krajina: string | null | undefined;
}): string {
  const tab = sadzbyKuDnu(o.den, krajinaDane(o.krajina));
  const pk = String(o.predkontacia ?? "").trim();
  const rad = skrat(o.rad, 10);
  const kv = KV_INTERNYCH_SAMOZDANIA;
  const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
  // Domáca mena: v cudzej mene prepočet kurzom faktúry (SK: jednotky meny za 1 €).
  const doma = (r: RiadokSamozdania) => {
    if (!o.mena) return { zaklad: r.zaklad, dph: r.dph };
    const zaklad = o.kurz > 0 ? r2(r.zaklad / o.kurz) : 0;
    return { zaklad, dph: r2((zaklad * r.sadzba) / 100) };
  };
  const polozky = o.riadky
    .map((r) => {
      const h = doma(r);
      return `
        <int:intDocItem>${el("int:text", skrat(o.textPolozky, 90), "          ")}
          <int:quantity>1</int:quantity>
          <int:payVAT>false</int:payVAT>
          <int:rateVAT>${kodSadzby(r.sadzba, tab)}</int:rateVAT>
          <int:homeCurrency>${elSuma("typ:unitPrice", h.zaklad, "            ")}${elSuma("typ:price", h.zaklad, "            ")}${elSuma("typ:priceVAT", h.dph, "            ")}${elSuma("typ:priceSum", h.zaklad + h.dph, "            ")}
          </int:homeCurrency>${
            o.mena
              ? `
          <int:foreignCurrency>${elSuma("typ:unitPrice", r.zaklad, "            ")}${elSuma("typ:price", r.zaklad, "            ")}${elSuma("typ:priceVAT", r.dph, "            ")}${elSuma("typ:priceSum", r.zaklad + r.dph, "            ")}
          </int:foreignCurrency>`
              : ""
          }${pk ? `\n          <int:accounting><typ:ids>${esc(pk)}</typ:ids></int:accounting>` : ""}
          <int:classificationVAT><typ:ids>${esc(o.clenenie)}</typ:ids></int:classificationVAT>
          <int:classificationKVDPH><typ:ids>${kv}</typ:ids></int:classificationKVDPH>
        </int:intDocItem>`;
    })
    .join("");
  const vPriehradke = (pr: Priehradka) =>
    o.riadky.filter((r) => priehradka(kodSadzby(r.sadzba, tab)) === pr).map(doma);
  const zaklad = (pr: Priehradka) => vPriehradke(pr).reduce((a, x) => a + x.zaklad, 0);
  const dan = (pr: Priehradka) => vPriehradke(pr).reduce((a, x) => a + x.dph, 0);
  const spoluMena = o.riadky.reduce((a, r) => a + r.zaklad + r.dph, 0);
  const suhrn = o.mena
    ? cudziaMenaSuhrn(o.mena, o.kurz, spoluMena, 0, "        ", o.krajina).replace(/inv:foreignCurrency/g, "int:foreignCurrency")
    : `
        <int:homeCurrency>${elSuma("typ:priceNone", 0, "          ")}${elSuma("typ:price3", zaklad("third"), "          ")}${elSuma("typ:price3VAT", dan("third"), "          ")}${elSuma("typ:priceLow", zaklad("low"), "          ")}${elSuma("typ:priceLowVAT", dan("low"), "          ")}${elSuma("typ:priceHigh", zaklad("high"), "          ")}${elSuma("typ:priceHighVAT", dan("high"), "          ")}
        </int:homeCurrency>`;
  return `
  <dat:dataPackItem id="${esc(o.id)}" version="2.0">
    <int:intDoc version="2.0">
      <int:intDocHeader>${rad ? `\n        <int:number><typ:ids>${esc(rad)}</typ:ids></int:number>` : ""}${el("int:symVar", o.symVar, "        ")}${el(
        "int:symPar",
        o.symPar,
        "        ",
      )}${el(
        "int:originalDocumentNumber",
        o.povodne,
        "        ",
      )}
        <int:date>${esc(o.den)}</int:date>
        <int:dateTax>${esc(o.den)}</int:dateTax>${el("int:dateAccounting", o.datumUctovania, "        ")}${el(
          "int:dateDelivery",
          o.datumDodania,
          "        ",
        )}${el("int:dateKVDPH", o.den, "        ")}${el("int:text", skrat(o.text, 240), "        ")}${
          o.adresa
            ? `
        <int:partnerIdentity>${o.partnerExt}
          ${zaciatokAdresyPartnera(o.adresa)}${o.adresa}
          </typ:address>
        </int:partnerIdentity>`
            : ""
        }${odkazIds("int:centre", o.stredisko, "        ")}${pk ? `\n        <int:accounting><typ:ids>${esc(pk)}</typ:ids></int:accounting>` : ""}
        <int:classificationVAT><typ:ids>${esc(o.clenenie)}</typ:ids></int:classificationVAT>
        <int:classificationKVDPH><typ:ids>${kv}</typ:ids></int:classificationKVDPH>${el(
          "int:intNote",
          skrat(o.poznamka, 240),
          "        ",
        )}
      </int:intDocHeader>
      <int:intDocDetail>${polozky}
      </int:intDocDetail>
      <int:intDocSummary>
        <int:roundingDocument>none</int:roundingDocument>
        <int:roundingVAT>none</int:roundingVAT>${suhrn}
      </int:intDocSummary>
    </int:intDoc>
  </dat:dataPackItem>`;
}

/** Položky `dataPackItem` s prijatými dokladmi — bez obálky. */
export function polozkyDokladov(opts: {
  company: CompanyRow;
  doklady: DokladRow[];
  nastavenia?: PohodaNastavenia;
}): string {
  const { company, nastavenia } = opts;
  const domaca = domacaMenaFirmy(company);
  const cz = krajinaDane(company?.country) === "CZ";
  const ex = exportFirmy(company, nastavenia);
  /*
    Cudzia mena ide len pri prijatej faktúre s kurzom — sumy v mene, kurz
    v súhrne, domáce sumy si Pohoda prepočíta. Bloček kurz nemá, ten ostáva
    vynechaný.
  */
  /*
    Doklad, ktorý by Pohoda zaúčtovala zle (prenesenie bez členenia, DPH
    nesediaca so sadzbou, zaúčtovaný bez kódov, hotovosť bez pokladne), do
    súboru nejde — volajúci ho podľa `prekazkaDokladu` neoznačí ako odovzdaný.
    Daňový doklad k platbe je náš vystavený; prešiel kontrolou faktúr.
  */
  // Po potvrdení ručného exportu (`ajSPrekazkami`) zastaví len prekážka stavu (cudzia firma, duplicita).
  const doklady = opts.doklady.filter((d) =>
    nastavenia?.ajSPrekazkami
      ? !prekazkaStavuDokladu(d as any)
      : d?._typPohody === "danovyDokladKPlatbe"
        ? (String(d?.currency ?? domaca).toUpperCase() || domaca) === domaca || Number(d?._kurz) > 0
        : !prekazkaDokladu(d as any, company as any, nastavenia as any),
  );

  return doklady
    .map((dPovodny, idx) => {
      /*
        Neplatiteľ DPH: prijatý doklad bez rozpisu DPH — celá suma v nulovej
        sadzbe (priceNone), členenie PN, bez KV (`neplatitel-export.ts`).
        Prenesenie (samozdanenie) ostáva. Prekážky sa kontrolovali vyššie na
        doklade tak, ako je uložený.
      */
      const d0 = dokladBezDphNeplatitela(dPovodny, company as any, [
        nastavenia?.podlaKategorie?.[String(dPovodny?.category ?? "")]?.clenenie,
        !dPovodny?._typPohody ? nastavenia?.clenenieDphDoklady : null,
        nastavenia?.clenenieDphPrijata,
      ]);
      /*
        SK: prijatý dobropis vždy s kladnými sumami — záporný by Pohoda
        zaúčtovala zle. CZ Pohoda dobropis nepozná, len prijatý opravný daňový
        doklad (`receivedCorrectiveTax`), a ten nesie zníženie so znamienkom
        mínus — sumy ostávajú tak, ako sú v DB.
      */
      const dobropisPrijaty = d0?._typPohody === "receivedCreditNotice";
      const d1 = dobropisPrijaty && !cz ? kladnyDobropis(d0) : d0;
      // Hotovostný bloček: adresa, DIČ a IČ DPH dodávateľa, ktoré bloček v DB nemá.
      const hotovostnyBlocek = jeHotovostnyBlocek(d1);
      // Prijatá faktúra: IČO, DIČ, adresa a e-mail dodávateľa, ktoré doklad nemá (eFaktúra, import, OCR).
      const d = hotovostnyBlocek
        ? sAdresouDodavatela(d1, nastavenia?.adresyDodavatelov)
        : d1?._typPohody && d1._typPohody !== "danovyDokladKPlatbe"
          ? sDoplnenymDodavatelom(d1, nastavenia?.dodavateliaPrijatych?.[String(d1?.id ?? "")])
          : d1;
      const tab = sadzbyKuDnu(String(d?.issue_date ?? ""), krajinaDane(company.country));
      /*
        Samozdanenie (prenesenie § 69 ods. 12, nadobudnutie z EÚ): riadok bez
        sadzby dostane základnú sadzbu k dňu dodania — Pohoda ho tak zaúčtuje
        v `priceHigh` s daňou 0 a členením pre prenesenie a daň samozdaní.
        V `priceNone` by samozdanenie chýbalo (QA-C-PF2, 13. 11. 2026).
      */
      /*
        Slovenská prijatá faktúra so samozdanením (prenesenie § 69 ods. 12,
        služba zo zahraničia § 69 ods. 3, tovar z EÚ) — model overený naostro
        v POHODE SK 14404.8 (PALIERA, 15. 11. 2026, `samozdanenie-pohoda.ts`):
        samozdanené riadky idú do `priceNone` bez sadzby (v `priceHigh` si
        POHODA dopočítala 23 % a dodávateľovi by bolo na úhradu o daň viac)
        a daň sa prizná a odpočíta dvoma internými dokladmi s KV B1.

        Prijatý dobropis k takej faktúre ide rovnako (kladné sumy, typ
        `receivedCreditNotice` rozhoduje): samozdanené riadky v `priceNone`
        s PDsluz/PDnadEU a KV „KN“, interné doklady Oprava priznania a Oprava
        odpočtu DPH so ZÁPORNÝM základom a daňou (KV B1 so zápornými sumami).
        Inak by si POHODA k riadku v `priceHigh` dopočítala 23 % a B1 na
        dobropise odmietla ako na faktúre.
      */
      const modelSamozdania =
        krajinaDane(company?.country) === "SK" &&
        (d?._typPohody === "receivedInvoice" || d?._typPohody === "receivedCreditNotice");
      const celeSamoz = Boolean(d?._samozdanenieCele);
      const samozdanenie = <T extends { sadzba: number; dph?: number; pdp?: boolean; vat_category?: string | null }>(
        riadky: T[],
      ): (T & { _samoz?: boolean })[] =>
        modelSamozdania
          ? riadky.map((r) => (jeSamozdanenyRiadok(r, celeSamoz) ? { ...r, sadzba: 0, dph: 0, _samoz: true } : r))
          : sadzbaSamozdanenia(riadky, {
              cele: celeSamoz,
              krajina: company?.country,
              den: String(d?._datumDph || d?.issue_date || ""),
            });
      const rozpisPred = rozpisDokladu(d) as (RozpisDph & { pdp?: boolean; vat_category?: string })[];
      const rozpis = samozdanenie(rozpisPred);
      // Riadky interných dokladov Priznanie / Odpočet DPH (po sadzbách, v mene faktúry).
      const riadkySamoz = modelSamozdania
        ? riadkySamozdania(rozpisPred, {
            cele: celeSamoz,
            krajina: company?.country,
            den: String(d?._datumDph || d?.issue_date || ""),
          })
        : [];
      // Celá faktúra sa samozdaňuje (hlavička KN a členenie samozdanenia), inak len časť.
      const fakturaSamoz =
        riadkySamoz.length > 0 &&
        rozpis.every(
          (r) => r._samoz || !(r.zaklad || r.dph) || ["exempt", "out_of_scope"].includes(String(r.vat_category ?? "")),
        );
      const zaSadzbu = (p: Priehradka) =>
        rozpis.filter((x) => priehradka(kodSadzby(x.sadzba, tab)) === p);
      const zaklad = (arr: RozpisDph[]) => arr.reduce((a, x) => a + x.zaklad, 0);
      const dan = (arr: RozpisDph[]) => arr.reduce((a, x) => a + x.dph, 0);

      const s0 = zaSadzbu("none");
      const s3 = zaSadzbu("third");
      const sLow = zaSadzbu("low");
      const sHigh = zaSadzbu("high");

      const zRozpisu =
        zaklad(s0) + zaklad(s3) + zaklad(sLow) + zaklad(sHigh) + dan(s3) + dan(sLow) + dan(sHigh);
      const celkom = Number(d?.total_amount ?? 0) || zRozpisu;
      const rozdielSuctu = Math.round((celkom - zRozpisu) * 100) / 100;
      /*
        Rozdiel medzi sumou dokladu a rozpisom DPH nad pol eura nie je
        zaokrúhlenie, ale časť bez DPH (doklad bez rozpisu — len suma spolu,
        poplatok či prepitné mimo DPH). Ide ako základ v nulovej sadzbe
        (`priceNone`, pri položkách vlastná položka), nie do `priceRound` —
        tam by Pohoda zaúčtovala celú sumu ako zaokrúhlenie bez základu.
      */
      const bezDph = Math.abs(rozdielSuctu) > 0.5 ? rozdielSuctu : 0;
      const zaokruhlenie = bezDph ? 0 : rozdielSuctu;

      // Variabilný symbol je číselný; z čísla dokladu sa berú len číslice.
      // Prijatá faktúra má vlastný VS od dodávateľa — ten má prednosť.
      const symVar = String(d?._symVar || d?.document_number || "")
        .replace(/\D/g, "")
        .slice(0, 20);
      /*
        Prijatá faktúra (nie bloček) nesie navyše číslo dokladu dodávateľa,
        dátum dodania (rozhoduje o období DPH) a splatnosť; dobropis ide ako
        prijatý dobropis so zápornými sumami.
      */
      const typPohody = cz && dobropisPrijaty ? "receivedCorrectiveTax" : String(d?._typPohody || "receivedInvoice");
      // Prijatý doklad (nie daňový doklad k platbe, ktorý je náš vystavený).
      const prijatyDoklad = d?._typPohody !== "danovyDokladKPlatbe";
      const datumDph = String(d?._datumDph || d?.issue_date || "");
      /*
        Dátum zápisu, odpočtu a uplatnenia dobropisu — jedno miesto
        (`datumyOdpoctuPrijateho`), aby označenie odovzdania zapísalo do
        Faktera (`datum_dph`) presne ten deň, ktorý dostala Pohoda.
      */
      const zamknutieZ = (den: unknown) =>
        nastavenia?.datumZauctovaniaPevny || datumZauctovania(den, nastavenia?.zamknuteDo);
      const { pevny, datumZapisu, datumOdpoctu, datumUplatneniaDobropisu } = datumyOdpoctuPrijateho(
        d,
        ex,
        nastavenia,
      );
      const popis = skrat(
        [
          d?.supplier_name,
          d?.document_number ? `č. ${d.document_number}` : "",
          nazovKategorie(d?.category),
        ]
          .filter(Boolean)
          .join(" "),
        240,
      );

      /*
        Vlastná predkontácia a členenie dokladu (doplní ich pravidlo automatického účtovania
        alebo človek) prebíjajú nastavenie firmy pre všetky prijaté doklady.
      */
      // Prijatá faktúra nesie `_typPohody`; bez neho je to bloček či výdavkový
      // doklad a ten má vlastné predvolené kódy (Predkontácie → Bloček).
      const blocek = !d?._typPohody;
      /*
        Prijatá zálohová faktúra sa neúčtuje a do DPH nevstupuje: bez
        predkontácie, členenia DPH a KV — invoice.xsd: členenie „Nepoužívá se
        u typů … Zálohová faktura“ (`isAccountingDocument`).
      */
      const zalohovaPrijata = !isAccountingDocument(d?._typPohody);
      /*
        Daňový doklad k prijatej platbe je náš vystavený doklad — predkontácia
        a členenie sú jeho vlastné (`dokladKPlatbeAkoDoklad`: doklad, inak
        predkontácia zálohy). Náhrada pre prijaté doklady (náklad, PD) by ho
        zaúčtovala ako nákup; bez predkontácie ide radšej bez nej a kontrola
        pred exportom upozorní.
      */
      const kPlatbe = d?._typPohody === "danovyDokladKPlatbe";
      /*
        Prijatý daňový doklad k platbe (od dodávateľa, interný doklad): len
        vlastná predkontácia — náhrada prijatých dokladov je nákladová (518/321),
        doklad sa však účtuje ako daň zo zálohy (napr. 343/314). Bez vlastnej
        ide bez predkontácie, kontrola upozorní (`varovaniePrijatehoDanoveho`).
        Členenie a KV ako prijatá faktúra (PD, B.2).
      */
      const kPlatbePrijaty = d?._typPohody === TYP_POHODY_PRIJATY_DANOVY;
      const podlaKat =
        zalohovaPrijata || kPlatbe || kPlatbePrijaty ? null : nastavenia?.podlaKategorie?.[String(d?.category ?? "")];
      const predkontaciaJedna = zalohovaPrijata
        ? null
        : kPlatbe || kPlatbePrijaty
          ? String(d?.pohoda_predkontacia ?? "").trim() || null
          : String(d?.pohoda_predkontacia ?? "").trim() ||
          podlaKat?.predkontacia ||
          (blocek ? nastavenia?.predkontaciaDoklady : null) ||
          nastavenia?.predkontaciaPrijata;
      const clenenieRezimu =
        zalohovaPrijata || kPlatbe
          ? null
          : clenenieRezimuPrijatej(
              d as any,
              { krajina: company?.country, platitel: !jeNeplatitel(company as any, denPlatitelstva(d as any)) },
              nastavenia?.cleneniaDph,
            );
      // Nadobudnutie tovaru z EÚ — samozdanenie cez PDnadEU, nie cez členenie prenesenia.
      const nadobudnutieEu = Boolean(clenenieRezimu) && String(d?._rezim ?? "") === "nadobudnutie";
      // Samozdanenie (model SK): druh a členenia faktúry a oboch interných dokladov.
      const druhSamoz: DruhSamozdania | null = riadkySamoz.length ? druhSamozdania(d, company?.country) : null;
      const cleneniaSamoz = druhSamoz
        ? cleneniaSamozdania(druhSamoz, {
            odpocet: d?.odpocet,
            clenenieFirmy: nastavenia?.clenenieDphPdpPrijata,
            clenenieNadobudnutia: nadobudnutieEu ? clenenieRezimu : null,
          })
        : null;
      const clenenieJedno = zalohovaPrijata
        ? null
        : kPlatbe
          ? String(d?.pohoda_clenenie_dph ?? "").trim() || null
          : String(d?.pohoda_clenenie_dph ?? "").trim() ||
          // Celá faktúra so samozdanením (PDsluz, PDnadEU, bez nároku PB…).
          (fakturaSamoz ? cleneniaSamoz?.faktura : null) ||
          // Nadobudnutie z EÚ (PDnadEU) a bez nároku na odpočet (PB) — pred predvolenými firmy (V5, V6).
          clenenieRezimu ||
          podlaKat?.clenenie ||
          (blocek ? nastavenia?.clenenieDphDoklady : null) ||
          nastavenia?.clenenieDphPrijata ||
          // Bloček bez kódu: členenie podľa zákona (bez neho nie je v priznaní ani v KV).
          (hotovostnyBlocek
            ? clenenieBlockuPodlaZakona({ company, doklad: d, dph: dan(rozpis), ciselnik: nastavenia?.cleneniaDph })
            : null);

      /*
        Rozúčtovaný doklad: každý riadok ide ako položka s vlastnou
        predkontáciou a členením, hlavička nesie kód z `hlavickaRozuctovania`. Riadky, ktoré
        so súčtami dokladu nesedia, sa nepoužijú — radšej jeden kód než iná daň.
      */
      /*
        Ručné rozúčtovanie má prednosť; inak, keď má predkontácia dokladu
        nastavený pomer (napr. auto 50/50), rozúčtuje sa podľa neho sama.
      */
      /*
        Ako v Doklado: ručné rozúčtovanie, inak predkontácie pri položkách
        (napr. nafta s pomerom, bageta bez), inak kód hlavičky; predkontácia
        s pomerom sa rozvinie na celý doklad aj na jednotlivú položku.
      */
      const rozuct = riadkyDokladu(
        d,
        rozpis,
        predkontaciaJedna ?? null,
        clenenieJedno ?? null,
        nastavenia?.pomeryPredkontacii,
        odpocetDokladu(d, nastavenia?.odpocetVozidiel),
      );
      const rozuctovany = jeRozuctovane(rozuct);
      /*
        Prijatá faktúra s položkami, ktoré sedia so súčtami, ide do Pohody
        po položkách — so sadzbou DPH pri každej a prenesené položky
        (§ 69 ods. 12) s vlastným členením DPH a KV B1.
      */
      /*
        Bloček s voľbou „Posielať aj položky dokladu“ ide tou istou cestou ako
        prijatá faktúra: položky prepočítané na základ a daň, ktoré sedia
        s rozpisom DPH na cent (inak súhrn ako doteraz).
      */
      const polozkyFaktury: any[] = rozuctovany
        ? []
        : Array.isArray(d?._polozkyPrijatej)
          ? samozdanenie(d._polozkyPrijatej as PolozkaPrijatej[])
          : blocek && nastavenia?.polozkyBlockov
            ? polozkyBlockuPrePohodu(d, rozpis, predkontaciaJedna ?? null, clenenieJedno ?? null)
            : [];
      const kodPolozky = (x: any) => x.predkontacia || predkontaciaJedna || "";
      const rozuctovanePolozky =
        polozkyFaktury.length > 0 && new Set(polozkyFaktury.map(kodPolozky)).size > 1;
      const predkontacia =
        rozuctovany || rozuctovanePolozky
          ? hlavickaRozuctovania(
              company.country,
              nastavenia?.predkontaciaRozuctovat,
              rozuctovany ? rozuct.map((r) => r.predkontacia || predkontaciaJedna || "") : polozkyFaktury.map(kodPolozky),
              predkontaciaJedna,
            )
          : predkontaciaJedna;
      /*
        Celá prijatá faktúra v prenesení daňovej povinnosti: bez vlastného
        členenia dokladu ide s členením firmy pre prenesenie, inak by ju Pohoda
        zaúčtovala ako bežný nákup a samozdanenie (r. 15/19, KV B.1) by chýbalo.
      */
      /*
        Rozúčtovaný doklad: hlavička nesie členenie DPH, keď ho majú všetky
        časti rovnaké — inak si Pohoda do hlavičky doplní svoje predvolené
        (PD) a doklad s PN/KN vyzerá ako s odpočtom (Timotea 16. 12. 2026,
        Ayvens 80/20 v Eterno).
      */
      const clenenieCasti = rozuctovany
        ? [...new Set(rozuct.map((r) => String(r.clenenie || clenenieJedno || "").trim()))]
        : [];
      const clenenie = rozuctovany
        ? clenenieCasti.length === 1 && clenenieCasti[0]
          ? clenenieCasti[0]
          : null
        : d?._pdp && !String(d?.pohoda_clenenie_dph ?? "").trim() && !nadobudnutieEu && !modelSamozdania
          ? clenenieprijatejPdp(nastavenia, cz) || clenenieJedno
          : clenenieJedno;

      /*
        Agenda v Pohode. Prijatá faktúra ide vždy ako faktúra. Bloček podľa
        platby: hotovosť ako pokladničný doklad (výdaj z pokladne), karta do
        Ostatných záväzkov, prevod ako prijatá faktúra — ak si to firma
        zapla; inak ako doteraz prijatá faktúra.
      */
      const platba = String(d?.payment_method ?? "");
      /*
        Bloček zaplatený kartou ide do Ostatných záväzkov (faktúra typu
        `commitment`), nie do Interných dokladov — tak ho chce účtovníčka
        (2. 11. 2026); úhradu z banky v Pohode spáruje na záväzok.
      */
      const blocekKartou =
        blocek &&
        Boolean(nastavenia?.blockyPodlaPlatby) &&
        !d?.vyuctovanie_id &&
        d?._agenda !== "int" &&
        platba === "karta";
      const p: "inv" | "vch" | "int" =
        d?._agenda === "int"
          ? "int"
          : /*
              Bloček z vyúčtovania výdavkov zaplatil zamestnanec — nie je to
              výdaj z firemnej pokladne, ale záväzok voči nemu (interný doklad).
            */
            blocek && nastavenia?.blockyPodlaPlatby && d?.vyuctovanie_id
            ? "int"
            : blocek && nastavenia?.blockyPodlaPlatby
          ? platba === "hotovost"
            ? // Pokladničný doklad bez pokladne Pohoda nezaloží — kým firma
              // skratku pokladne nevyplní, ide bloček ako prijatá faktúra.
              kodPokladneDokladu(d, nastavenia)
              ? "vch"
              : "inv"
            : "inv"
          : "inv";
      const koren = p === "inv" ? "invoice" : p === "vch" ? "voucher" : "intDoc";
      /*
        Text dokladu v Pohode. Predvolene ako vždy (popis plnenia, inak
        dodávateľ s číslom a kategóriou); firma si môže zvoliť názov účtovnej
        položky (predkontácie), poznámku alebo dodávateľa s číslom dokladu.
      */
      /*
        Bloček: popis dokladu (poznámka bez systémových viet) → názov účtovnej
        položky z číselníka → názvy položiek → dodávateľ s číslom
        (`text-dokladu.ts`, rovnako ako Omega).
      */
      const textAuto =
        skrat(
          // Prijatý daňový doklad k platbe v českej Pohode česky.
          (kPlatbePrijaty && cz
            ? String(d?._text ?? "").replace("Daňový doklad k prijatej platbe", "Daňový doklad k přijaté platbě")
            : d?._text) ||
            (blocek
              ? textBlockuNaExport({
                  poznamka: d?.note,
                  kategoria: d?.category,
                  uctovnaPolozka: nastavenia?.popisyPredkontacii?.[String(predkontaciaJedna ?? "")],
                  polozky: hotovostnyBlocek ? d?.items : null,
                })
              : ""),
          240,
        ) ||
        popis ||
        "Prijatý doklad";
      const textDokladu =
        (prijatyDoklad && ex.textPrijate !== "auto"
          ? skrat(
              ex.textPrijate === "polozka"
                ? nastavenia?.popisyPredkontacii?.[String(predkontaciaJedna ?? "")]
                : ex.textPrijate === "poznamka"
                  ? d?.note
                  : partnerACislo(d?.supplier_name, d?.document_number),
              240,
            )
          : "") || textAuto;
      const menaDokladu = String(d?.currency ?? domaca).toUpperCase() || domaca;
      const cudziaD = menaDokladu !== domaca;
      const mb = cudziaD ? "foreignCurrency" : "homeCurrency";
      const kv = (r?: string | null) => {
        // Členenie KV DPH je len v SK verzii Pohody.
        if (cz) return "";
        const k = String(r ?? "").trim() || String(d?.kv_clenenie ?? "").trim();
        // „Nezahŕňať" nemá v Pohode skratku — doklad ostane bez členenia KV.
        return k && k !== "X" ? k : "";
      };
      // „Nezahŕňať" (X) si človek zvolil vedome — prenesenie ho neprepíše.
      // Účet dodávateľa na príkaz na úhradu; bez kódu banky sa nezapíše vôbec.
      const ucetDodavatela = d?._ucetDodavatela ? rozdelUcet(d._ucetDodavatela) : null;
      /*
        Členenie KV DPH dokladu (len SK). Prázdne pole Pohoda nečíta ako
        „automaticky“, ale ako „do KV nepatrí“ (pozri `pohoda-kv.ts`) — preto
        sa odvodí to isté, čo dávajú výkazy Faktera. Daňový doklad k platbe je
        náš vystavený (A.1/D.2).
      */
      const maDphDokladu = rozpis.some((x) => Math.abs(Number(x.dph ?? 0)) >= 0.005);
      /*
        Celá faktúra so samozdanením: KV „KN“ (nevstupuje do KV) — do KV B.1
        ide cez interné doklady Priznanie a Odpočet DPH. KV B1 na prijatej
        faktúre POHODA SK odmietne („Neznáma hodnota“, 15. 11. 2026).
      */
      const kvAuto = fakturaSamoz
        ? KV_FAKTURY_SAMOZDANIA
        : prijatyDoklad
        ? kvPrijatehoPrePohodu({
            cz,
            kvDokladu: d?.kv_clenenie,
            predvolene:
              blocek || typPohody === "receivedInvoice" || kPlatbePrijaty
                ? kvZPredvoleneho(blocek ? nastavenia?.kvDoklady : nastavenia?.kvPrijata)
                : null,
            blocek,
            dobropis: dobropisPrijaty,
            pdp: Boolean(d?._pdp),
            rezim: d?._rezim,
            maDph: maDphDokladu,
            odpocet: d?.odpocet,
            clenenieDph: clenenie,
          })
        : kvVystavenehoPrePohodu({
            cz,
            typ: "advance_payment",
            kvDokladu: d?.kv_clenenie,
            predvolene: kvZPredvoleneho(nastavenia?.kvFaktura),
            maDph: maDphDokladu,
            icDphOdberatela: d?.supplier_ic_dph,
            icoOdberatela: d?.supplier_ico,
            dicOdberatela: d?.supplier_dic,
            clenenieDph: clenenie,
          });
      /*
        Členenie KV DPH položky (len SK, nie zálohová). Pohoda ho z hlavičky do
        položiek nevezme, tak ho nesie KAŽDÁ položka — aj s členením DPH PN
        (neodpočítateľná časť PHM 50/30/20 % patrí do B.3 s celým dokladom):
        ručne zvolené na položke > „X“ zvolené na doklade > prenesenie (B1) >
        členenie dokladu (ručné, inak predvolené či podľa zákona — B2, B3,
        C2…). Výnimky sú opísané pri `kvPolozkyPrePohodu` (pohoda-kv.ts).
      */
      const rucneDokladu = String(d?.kv_clenenie ?? "").trim();
      /*
        Rozúčtovaný doklad, ktorého žiadny riadok s daňou nemá odpočet
        (všetky „nezahŕňať do priznania“), do B.2/B.3 nepatrí rovnako ako
        doklad s PN v hlavičke (`kvPrijatehoDokladu`).
      */
      const riadkySDanou = rozuctovany ? rozuct.filter((r) => Math.abs(Number(r.dph ?? 0)) >= 0.005) : [];
      const bezOdpoctuVsetko =
        riadkySDanou.length > 0 &&
        riadkySDanou.every((r) => jeNezahrnovat(r.clenenie || clenenieJedno) && !String(r.kv ?? "").trim());
      const kvDokladuPrePolozky = bezOdpoctuVsetko ? "" : kvAuto;
      const kvPolozky = (
        x: { kv?: unknown; pdp?: unknown; dph?: unknown; _samoz?: unknown },
        cl: string | null | undefined,
      ): string => {
        if (cz || zalohovaPrijata) return "";
        // Samozdanená položka (model SK) do KV nejde — B.1 nesú interné doklady.
        if (riadkySamoz.length && (fakturaSamoz || x?._samoz)) return KV_FAKTURY_SAMOZDANIA;
        return kvPolozkyPrePohodu({
          cz,
          vlastne: x?.kv,
          rucneDokladu,
          pdp: x?.pdp ? "B1" : null,
          clenenie: cl,
          dph: x?.dph,
          zdedene: kvDokladuPrePolozky,
        });
      };
      /*
        Rozúčtovaný doklad: hlavička nesie členenie KV, keď ho majú všetky
        riadky s daňou rovnaké (inak by hlavička klamala — rozhodujú riadky).
      */
      const kvRiadkovRozuct = rozuctovany
        ? [
            ...new Set(
              rozuct
                .map((r) => kvPolozky(r, r.clenenie || clenenieJedno))
                .filter(Boolean),
            ),
          ]
        : [];
      const kvHlavicka =
        cz || zalohovaPrijata
          ? ""
          : rozuctovany
            ? kvRiadkovRozuct.length === 1
              ? kvRiadkovRozuct[0]
              : // Žiadna časť nemá vlastné KV (napr. všetko PN bez dane) — platí KV dokladu (KN).
                kvRiadkovRozuct.length === 0
                ? kvAuto
                : ""
            : kvAuto;

      const xmlPolozkyFaktury = polozkyFaktury.length
        ? `
      <${p}:${koren}Detail>${polozkyFaktury
        .map((x: any) => {
          /*
            Členenie DPH položky: vlastné, prenesená položka členenie pre
            prenesenie, inak členenie dokladu (zaúčtovanie, predvolené firmy
            či podľa zákona) — Pohoda ho z hlavičky do položiek nedoplní.
          */
          // Nadobudnutie z EÚ: položky nesú PDnadEU dokladu, nie členenie prenesenia (V6).
          // Samozdanená položka (model SK): PDsluz / PDnadEU — pri celej faktúre členenie dokladu.
          /*
            Prijatá zálohová (Timotea 17. 12. 2026): položky bez DPH, bez
            predkontácie, členenia DPH a KV — zálohová sa neúčtuje (invoice.xsd).
          */
          const zalohovaPol = zalohovaPrijata || Boolean(d?._zalohova);
          const cl = zalohovaPol
            ? null
            : x._samoz && cleneniaSamoz
            ? (fakturaSamoz ? clenenie : null) || cleneniaSamoz.faktura
            : x.pdp && !nadobudnutieEu
            ? clenenieprijatejPdp(nastavenia, cz) || x.clenenie
            : x.clenenie || clenenie;
          // KV na položke s DPH — Pohoda ho z hlavičky do položiek nevezme (aj prijatá faktúra).
          const kvx = zalohovaPol ? null : kvPolozky(x, cl);
          // Položka „ako doklad“ dostane predkontáciu dokladu výslovne — Pohoda ju do položiek sama nedoplní.
          const pk = zalohovaPol ? "" : kodPolozky(x);
          /*
            POHODA si cenu položky prepočíta ako množstvo × jednotková cena
            (na 2 desatinné miesta). Keď to so základom nesedí (14 × 31,0143 =
            434,20, ale 14 × 31,01 = 434,14 — overené naostro 15. 11. 2026),
            položka ide ako 1 × základ a množstvo ostane v texte.
          */
          const mn = Number(x.mnozstvo ?? 1) || 1;
          const nesedi = Math.abs(Math.round(mn * Math.round(Number(x.cena ?? 0) * 100)) / 100 - Number(x.zaklad ?? 0)) > 0.005;
          const textPolozky = nesedi
            ? `${x.nazov ?? ""} (${String(mn).replace(".", ",")}${x.mj ? ` ${x.mj}` : ""})`
            : x.nazov;
          return `
        <${p}:${koren}Item>${el(`${p}:text`, skrat(textPolozky, 90), "          ")}
          <${p}:quantity>${nesedi ? "1" : mnozstvoPohody(x.mnozstvo)}</${p}:quantity>${nesedi ? "" : el(`${p}:unit`, skrat(x.mj, 10), "          ")}
          <${p}:payVAT>false</${p}:payVAT>
          <${p}:rateVAT>${kodSadzby(x.sadzba, tab)}</${p}:rateVAT>
          <${p}:${mb}>${elSuma("typ:unitPrice", nesedi ? x.zaklad : x.cena, "            ")}${elSuma(
            "typ:price",
            x.zaklad,
            "            ",
          )}${elSuma("typ:priceVAT", x.dph, "            ")}${elSuma(
            "typ:priceSum",
            x.zaklad + x.dph,
            "            ",
          )}
          </${p}:${mb}>${
            pk ? `\n          <${p}:accounting><typ:ids>${esc(pk)}</typ:ids></${p}:accounting>` : ""
          }${
            cl
              ? `\n          <${p}:classificationVAT><typ:ids>${esc(cl)}</typ:ids></${p}:classificationVAT>`
              : ""
          }${
            kvx
              ? `\n          <${p}:classificationKVDPH><typ:ids>${esc(kvx)}</typ:ids></${p}:classificationKVDPH>`
              : ""
          }
        </${p}:${koren}Item>`;
        })
        .join("")}
      </${p}:${koren}Detail>`
        : "";
      const polozkyRozuct = rozuctovany
        ? `
      <${p}:${koren}Detail>${rozuct
        .map((r) => {
          const pk = r.predkontacia || predkontaciaJedna;
          const cl = r.clenenie || clenenieJedno;
          // Riadok bez vlastného KV dostane členenie dokladu.
          const kvr = kvPolozky(r, cl);
          return `
        <${p}:${koren}Item>${el(`${p}:text`, skrat(r.text || popis || "Prijatý doklad", 90), "          ")}
          <${p}:quantity>1</${p}:quantity>
          <${p}:payVAT>false</${p}:payVAT>
          <${p}:rateVAT>${kodSadzby(r.sadzba, tab)}</${p}:rateVAT>
          <${p}:${mb}>${elSuma("typ:unitPrice", r.zaklad, "            ")}${elSuma(
            "typ:price",
            r.zaklad,
            "            ",
          )}${elSuma("typ:priceVAT", r.dph, "            ")}${elSuma(
            "typ:priceSum",
            r.zaklad + r.dph,
            "            ",
          )}
          </${p}:${mb}>${
            pk ? `\n          <${p}:accounting><typ:ids>${esc(pk)}</typ:ids></${p}:accounting>` : ""
          }${
            cl
              ? `\n          <${p}:classificationVAT><typ:ids>${esc(cl)}</typ:ids></${p}:classificationVAT>`
              : ""
          }${
            kvr
              ? `\n          <${p}:classificationKVDPH><typ:ids>${esc(kvr)}</typ:ids></${p}:classificationKVDPH>`
              : ""
          }
        </${p}:${koren}Item>`;
        })
        .join("")}
      </${p}:${koren}Detail>`
        : "";

      /*
        Faktúra v cudzej mene bez položiek: súhrn v cudzej mene nesie len
        celkovú sumu, sadzby by Pohoda nepoznala — položky sa vyrobia
        z rozpisu DPH, po jednej na sadzbu.
      */
      const polozkyZRozpisu = (mena: "foreignCurrency" | "homeCurrency") =>
        `
      <${p}:${koren}Detail>${rozpis
        .map((r: RozpisDph & { pdp?: boolean; _samoz?: boolean }) => {
          /*
            Prenesená sadzba nesie členenie pre prenesenie a KV B.1 ako položka
            prijatej faktúry — v domácej aj v cudzej mene. POHODA počíta DPH
            z položiek: s bežným členením (PD) v cudzej mene samozdanenie
            chýbalo, hoci hlavička mala PDpdp a KV B.1 (nález K4).
            Nadobudnutie z EÚ má vlastné členenie (PDnadEU) v `clenenie`.
          */
          const prenesena = Boolean(r.pdp || (d?._pdp && !Number(r.dph ?? 0)));
          const cl =
            r._samoz && cleneniaSamoz
              ? (fakturaSamoz ? clenenie : null) || cleneniaSamoz.faktura
              : prenesena && !nadobudnutieEu
                ? clenenieprijatejPdp(nastavenia, cz) || clenenie
                : clenenie;
          // Členenie KV aj v cudzej mene — inak by doklad v Pohode z KV vypadol.
          const kvr = kvPolozky(r, cl);
          return `
        <${p}:${koren}Item>${el(`${p}:text`, skrat(popis || "Prijatý doklad", 90), "          ")}
          <${p}:quantity>1</${p}:quantity>
          <${p}:payVAT>false</${p}:payVAT>
          <${p}:rateVAT>${kodSadzby(r.sadzba, tab)}</${p}:rateVAT>
          <${p}:${mena}>${elSuma("typ:unitPrice", r.zaklad, "            ")}${elSuma(
            "typ:price",
            r.zaklad,
            "            ",
          )}${elSuma("typ:priceVAT", r.dph, "            ")}${elSuma("typ:priceSum", r.zaklad + r.dph, "            ")}
          </${p}:${mena}>${
            predkontaciaJedna ? `\n          <${p}:accounting><typ:ids>${esc(predkontaciaJedna)}</typ:ids></${p}:accounting>` : ""
          }${cl ? `\n          <${p}:classificationVAT><typ:ids>${esc(cl)}</typ:ids></${p}:classificationVAT>` : ""}${
            kvr ? `\n          <${p}:classificationKVDPH><typ:ids>${esc(kvr)}</typ:ids></${p}:classificationKVDPH>` : ""
          }
        </${p}:${koren}Item>`;
        })
        .join("")}
      </${p}:${koren}Detail>`;
      /*
        Položky z rozpisu DPH: v cudzej mene vždy (súhrn sadzby nenesie), inak
        len keď si to firma zapla a doklad iné položky nemá.

        Zmiešaná faktúra (23 % + prenesenie) ide po riadkoch rozpisu vždy: po
        samozdanení sú obe časti v sadzbe 23 % a súhrn by ich zlial do
        `priceHigh` s jedným členením dokladu — prenesená časť potrebuje
        členenie pre prenesenie a KV B.1, tuzemská členenie dokladu.
      */
      const zmiesanePrenesenie =
        prijatyDoklad &&
        rozpis.some((r) => (r as { pdp?: boolean }).pdp) &&
        rozpis.some((r) => !(r as { pdp?: boolean }).pdp);
      /*
        Odpočet nezdanenej zálohy na prijatej faktúre (`advance_amount`,
        pozri `odpocet-zalohy-vytazenie.ts`): DPH faktúry ostáva celá, len
        suma na úhradu je nižšia. Predtým sa do Pohody neposielal vôbec a
        faktúra tam bola s celou sumou na úhradu (audit 14. 11. 2026, S4).
        Ide ako „ruční odpočet zálohy“ (invoiceAdvancePaymentItem bez
        `sourceDocument` — číslo prijatej zálohovej v Pohode nepoznáme) bez
        DPH. Pohoda pri doklade s položkami skladá súhrn z položiek, preto
        taký doklad ide vždy s položkami (inak z rozpisu DPH).
      */
      const odpocetZalohyPrijatej =
        p === "inv" &&
        prijatyDoklad &&
        typPohody === "receivedInvoice" &&
        !blocekKartou &&
        !(predkontaciaJedna && nastavenia?.zavazkovePredkontacie?.includes(String(predkontaciaJedna)))
          ? Math.round(Math.max(0, Number(d?._odpocetZalohy ?? 0)) * 100) / 100
          : 0;
      /*
        Zaokrúhlenie bločku (hotovosť na 5 centov) ide do Pohody ako položka
        „Centové zaokrúhlenie“ bez DPH (nepodlieha DPH, KV nezahŕňať) — tak
        ho zapisuje účtovníčka. Zo súhrnu (`priceRound`) ho Pohoda pri doklade
        nechala na vlastnom zaokrúhlení „na 5 centov“ a v doklade ho nebolo
        vidieť (skúška 16. 11. 2026). Bloček bez položiek preto dostane
        položky z rozpisu DPH.
      */
      const zaokrBlocku = blocek && Boolean(zaokruhlenie) && !cudziaD;
      const xmlZRozpisu =
        xmlPolozkyFaktury || polozkyRozuct
          ? ""
          : cudziaD && rozpis.length
            ? polozkyZRozpisu("foreignCurrency")
            : (ex.polozkyZRozpisu || zmiesanePrenesenie || odpocetZalohyPrijatej > 0 || zaokrBlocku) && prijatyDoklad && rozpis.length
              ? polozkyZRozpisu("homeCurrency")
              : "";

      /*
        Zaokrúhlenie ako položka s vlastnou predkontáciou (nastavenie firmy) —
        len keď doklad ide s položkami; súhrn potom zaokrúhlenie nenesie.
      */
      const kodyZaokr = kodyZaokruhlenia(
        {
          pohoda_predkontacia_zaokruhlenie: nastavenia?.predkontaciaZaokruhlenie,
          ...(nastavenia?.zaokruhlenieFirmy ?? {}),
        },
        zaokruhlenie,
      );
      const pkZaokr = kodyZaokr.predkontacia ?? "";
      const clZaokr = kodyZaokr.clenenie;
      // KV len v slovenskej Pohode a „X“ (nezahŕňať) sa neposiela.
      const kvZaokr = !cz && kodyZaokr.kv && kodyZaokr.kv !== "X" ? kodyZaokr.kv : null;
      const zaokrPolozkou = Boolean(
        (pkZaokr || zaokrBlocku) && zaokruhlenie && !cudziaD && (xmlPolozkyFaktury || polozkyRozuct || xmlZRozpisu),
      );
      /*
        Časť bez DPH (pozri `bezDph`) ako vlastná položka v nulovej sadzbe —
        pri doklade s položkami by ju inak súhrn mal a položky nie. Cudzia mena
        bez položiek dostane detail len s ňou (súhrn v cudzej mene sadzby nemá).
      */
      const polozkaBezDph = bezDph
        ? `
        <${p}:${koren}Item>
          <${p}:text>Bez DPH</${p}:text>
          <${p}:quantity>1</${p}:quantity>
          <${p}:payVAT>false</${p}:payVAT>
          <${p}:rateVAT>none</${p}:rateVAT>
          <${p}:${mb}>${elSuma("typ:unitPrice", bezDph, "            ")}${elSuma("typ:price", bezDph, "            ")}${elSuma("typ:priceSum", bezDph, "            ")}
          </${p}:${mb}>${
            predkontaciaJedna ? `\n          <${p}:accounting><typ:ids>${esc(predkontaciaJedna)}</typ:ids></${p}:accounting>` : ""
          }
        </${p}:${koren}Item>`
        : "";
      const vlozBezDph = (detail: string) =>
        !polozkaBezDph
          ? detail
          : detail
            ? detail.replace(`\n      </${p}:${koren}Detail>`, `${polozkaBezDph}\n      </${p}:${koren}Detail>`)
            : cudziaD
              ? `\n      <${p}:${koren}Detail>${polozkaBezDph}\n      </${p}:${koren}Detail>`
              : "";
      // Položka odpočtu zálohy prijatej faktúry (S4) — len do dokladu s položkami.
      const odpocetDoSuhrnu = odpocetZalohyPrijatej > 0 && (xmlPolozkyFaktury || polozkyRozuct || xmlZRozpisu) ? odpocetZalohyPrijatej : 0;
      const vlozOdpocetZalohy = (detail: string) =>
        odpocetDoSuhrnu
          ? detail.replace(
              `\n      </${p}:${koren}Detail>`,
              `
        <inv:invoiceAdvancePaymentItem>
          <inv:quantity>1</inv:quantity>
          <inv:payVAT>false</inv:payVAT>
          <inv:rateVAT>none</inv:rateVAT>
          <inv:${mb}>${elSuma("typ:unitPrice", -odpocetDoSuhrnu, "            ")}${elSuma("typ:price", -odpocetDoSuhrnu, "            ")}${elSuma("typ:priceVAT", 0, "            ")}
          </inv:${mb}>
          <inv:note>Odpočet zálohy</inv:note>
        </inv:invoiceAdvancePaymentItem>
      </${p}:${koren}Detail>`,
            )
          : detail;
      const vlozZaokruhlenie = (detail: string) =>
        zaokrPolozkou
          ? detail.replace(
              `\n      </${p}:${koren}Detail>`,
              `
        <${p}:${koren}Item>
          <${p}:text>${pkZaokr ? "Zaokrúhlenie" : "Centové zaokrúhlenie"}</${p}:text>
          <${p}:quantity>1</${p}:quantity>
          <${p}:payVAT>false</${p}:payVAT>
          <${p}:rateVAT>none</${p}:rateVAT>
          <${p}:homeCurrency>${elSuma("typ:unitPrice", zaokruhlenie, "            ")}${elSuma("typ:price", zaokruhlenie, "            ")}
          </${p}:homeCurrency>${
            pkZaokr ? `\n          <${p}:accounting><typ:ids>${esc(pkZaokr)}</typ:ids></${p}:accounting>` : ""
          }${
            clZaokr
              ? `\n          <${p}:classificationVAT><typ:ids>${esc(clZaokr)}</typ:ids></${p}:classificationVAT>`
              : !pkZaokr
                ? `\n          <${p}:classificationVAT><typ:classificationVATType>nonSubsume</typ:classificationVATType></${p}:classificationVAT>`
                : ""
          }${
            kvZaokr
              ? `\n          <${p}:classificationKVDPH><typ:ids>${esc(kvZaokr)}</typ:ids></${p}:classificationKVDPH>`
              : !cz && !pkZaokr && kvHlavicka
                ? `\n          <${p}:classificationKVDPH><typ:ids>KN</typ:ids></${p}:classificationKVDPH>`
                : ""
          }
        </${p}:${koren}Item>
      </${p}:${koren}Detail>`,
            )
          : detail;



      // Poradie prvkov podľa typ:addressType: firma, mesto, ulica, PSČ, IČO, DIČ, IČ DPH.
      const adresa = [
        el("typ:company", skrat(d?.supplier_name, 96), "            "),
        el("typ:city", skrat(d?.supplier_city, 45), "            "),
        el("typ:street", skrat(d?.supplier_street, 64), "            "),
        el("typ:zip", skrat(d?.supplier_zip, 15), "            "),
        // Krajina dodávateľa — podľa nej Pohoda pozná nákup z EÚ a z tretích krajín.
        /^[A-Z]{2}$/.test(String(d?.supplier_country ?? "").trim().toUpperCase())
          ? `\n            <typ:country><typ:ids>${String(d.supplier_country).trim().toUpperCase()}</typ:ids></typ:country>`
          : "",
        el("typ:ico", skrat(icoPrePohodu(d?.supplier_ico, d?.supplier_name, d?.supplier_country, (company as any)?.pohoda_ico_z_mena), 15), "            "),
        el("typ:dic", skrat(d?.supplier_dic, 18), "            "),
        el("typ:icDph", skrat(d?.supplier_ic_dph, 18), "            "),
        // E-mail dodávateľa — type.xsd ho v adrese pripúšťa pri prijatých faktúrach len v SK verzii.
        p === "inv" && !cz && !blocek && /^received(Invoice|CreditNotice)$/.test(typPohody)
          ? el("typ:email", skrat(d?.supplier_email, 98), "            ")
          : "",
      ].join("");

      // Číslo dokladu od dodávateľa: prijatá faktúra ho má vždy, bloček
      // v pokladni či internom doklade ho nesie tiež, nech sa dá dohľadať.
      /*
        Číslo dokladu od dodávateľa. Aj bloček zaplatený prevodom (ide ako
        prijatá faktúra) ho potrebuje — bez neho sa v Pohode nedá dohľadať a
        import z Pohody by ho poznal len podľa VS (číslice z čísla bločku).
      */
      const povodne = skrat(d?._povodneCislo || d?.document_number || "", 32);
      /*
        SK prijatý dobropis: „Pôvodné číslo dokladu" je číslo faktúry, ktorú
        opravuje — kontrolný výkaz (C.2) ho chce. Interný doklad ho má obsadené
        číslom od dodávateľa, takže tam nejde.
      */
      const opravujeCislo =
        !cz && dobropisPrijaty && p === "inv" ? skrat(String(d?._opravujeCislo ?? "").trim(), 32) : "";
      // Dátumy, ktoré pozná len jedna verzia: SK dátum dodania tovaru (prijaté
      // faktúry, interné doklady), CZ dátum pre kontrolné hlásenie.
      // Bloček v agende faktúr (ostatný záväzok, prijatá faktúra): dátum dodania = deň predaja.
      const datumDodania = String(d?._datumDph || (blocek ? d?.issue_date : "") || "").trim();
      const datumyVerzie =
        (!prijatyDoklad
          ? /*
              Daňový doklad k prijatej platbe (interný doklad, intDoc.xsd):
              SK dátum dodania (`dateDelivery`) a dátum KV DPH (`dateKVDPH`),
              CZ dátum KH DPH (`dateKHDPH`) — všetky deň prijatia platby.
              Bez nich ich Pohoda nechá prázdne (PALIERA 260800002).
            */
            p === "int" && kPlatbe
            ? cz
              ? el("int:dateKHDPH", datumDph, "        ")
              : el("int:dateDelivery", datumDph, "        ") + el("int:dateKVDPH", datumDph, "        ")
            : ""
          : cz
            ? // Obdobie kontrolného hlásenia = obdobie odpočtu (neskorší z DUZP a prijatia).
              el(`${p}:dateKHDPH`, datumOdpoctu, "        ")
            : (p !== "vch" && d?._typPohody && !zalohovaPrijata) || (p === "inv" && blocek)
              ? el(`${p}:dateDelivery`, datumDodania, "        ") +
                /*
                  Prijatý daňový doklad k platbe (interný doklad): obdobie KV
                  DPH = obdobie odpočtu (neskorší z DUZP a prijatia), ako
                  `dateTax` — bez neho by ho Pohoda nechala prázdne.
                */
                (p === "int" && kPlatbePrijaty ? el("int:dateKVDPH", datumOdpoctu, "        ") : "")
              : "") +
        /*
          Prijatý dobropis (CZ opravný daňový doklad): dátum uplatnenia DPH —
          oprava odpočtu patrí do obdobia, v ktorom firma dobropis dostala
          (invoice.xsd `dateApplicationVAT`, § 53 ods. 2), ako vo výkazoch Faktera.
        */
        (dobropisPrijaty && p === "inv" ? el("inv:dateApplicationVAT", datumUplatneniaDobropisu, "        ") : "");
      // Bez nároku na odpočet (Faktero ho nezapočíta do DPH): Pohoda to z čísel
      // nespozná — členenie si účtovník musí vybrať, poznámka ho na to upozorní.
      const bezOdpoctu = d?.odpocet === false && prijatyDoklad;
      // Pôvod z e-mailu („Prišlo e-mailom od …“) do Poznámky nepatrí — ide do internej (Tony 15. 12.).
      const poznamkaDokladu = [bezOdpoctu ? "Bez nároku na odpočet DPH" : "", skrat(poznamkaBezPovodu(d?.note), 200)]
        .filter(Boolean)
        .join(" · ");
      // Predkontácia s agendou „Ostatné záväzky" → doklad ide ako záväzok.
      const typFaktury = blocekKartou
        ? "commitment"
        : typPohody === "receivedInvoice" &&
        predkontaciaJedna &&
        nastavenia?.zavazkovePredkontacie?.includes(String(predkontaciaJedna))
          ? "commitment"
          : typPohody;
      const typ =
        p === "inv"
          ? `\n        <inv:invoiceType>${esc(typFaktury)}</inv:invoiceType>`
          : p === "vch"
            ? `\n        <vch:voucherType>expense</vch:voucherType>${odkazIds(
                "vch:cashAccount",
                kodPokladneDokladu(d, nastavenia),
                "        ",
              )}`
            : "";

      /*
        Číselný rad Pohody (predpona) — doklad sa očísluje v správnom rade
        namiesto predvoleného. Vlastný rad dokladu má prednosť.
      */
      // Zálohové faktúry majú v Pohode vlastný číselný rad — rad prijatých faktúr by nesedel.
      const rad =
        String(d?.pohoda_rad ?? "").trim() ||
        /*
          Rad prijatých faktúr v Ostatných záväzkoch Pohoda nepozná — bloček
          kartou dostane predvolený rad agendy, kým nemá vlastný.
        */
        (zalohovaPrijata || blocekKartou
          ? ""
          : p === "vch"
          ? nastavenia?.radPokladna
          : p === "int"
            ? nastavenia?.radInterne
            : blocek
              ? nastavenia?.radDoklady || nastavenia?.radPrijate
              : nastavenia?.radPrijate) ||
        "";
      const zakazka = d?.job_id ? nastavenia?.zakazkyDokladov?.[String(d.job_id)] : null;
      const symPar =
        (nastavenia?.parovaciSymbol === "dodaci_list"
          ? skrat(String(d?._dodaciList ?? "").trim(), 20)
          : nastavenia?.parovaciSymbol === "cislo"
            ? skrat(String(d?.document_number ?? "").trim(), 20)
            : "") || symVar;
      const doplnky = `${odkazIds(`${p}:centre`, d?.stredisko || nastavenia?.stredisko, "        ")}${odkazIds(
        `${p}:activity`,
        d?.cinnost,
        "        ",
      )}${odkazIds(`${p}:contract`, zakazka, "        ")}${el(
        `${p}:intNote`,
        skrat(
          prijatyDoklad
            ? internaPoznamka(d ?? {}, blocek ? ex.intPoznamkaBlocky : ex.intPoznamkaPrijate)
            : d?.int_poznamka,
          240,
        ),
        "        ",
      )}${
        // Párovací symbol: Pohoda podľa neho páruje úhradu z banky.
        symPar ? el(`${p}:symPar`, symPar, "        ") : ""
      }${
        p === "inv"
          ? el("inv:symConst", skrat(String(d?._symConst ?? "").replace(/\D/g, ""), 4), "        ") +
            el("inv:symSpec", skrat(String(d?._symSpec ?? "").replace(/\D/g, ""), 16), "        ") +
            el("inv:numberOrder", skrat(d?._objednavka, 32), "        ")
          : ""
      }`;

      const idPolozky = d?.id ? idDokladuPohody(d.id, d?.pohoda_verzia) : `DOK${idx + 1}`;
      /*
        Samozdanenie (model SK): za faktúrou dva interné doklady — Priznanie
        DPH (DDsluz / DDsl§69 / DDnadEU) a Odpočet DPH (PDsluz / PDnadEU, bez
        nároku PB…), oba KV B1, len za samozdanenú časť faktúry. Id položky
        `<id faktúry>-sam-dan` / `-sam-odp` (s verziou opravy ako faktúra) —
        konektor ich páruje k faktúre podľa uuid na začiatku.
      */
      const interneSamoz =
        druhSamoz && cleneniaSamoz && riadkySamoz.length
          ? (() => {
              const texty = textySamozdania(druhSamoz, symVar, { dobropis: dobropisPrijaty });
              /*
                Dobropis: oprava dane aj odpočtu v období, keď ho firma
                dostala — ten istý deň ako jeho `dateApplicationVAT` (výkazy
                Faktera, `denOdpoctu`). Sumy záporné: znižujú daň aj odpočet.
              */
              const den = dobropisPrijaty ? datumUplatneniaDobropisu : datumOdpoctu;
              const spolocne = {
                rad: nastavenia?.radSamozdanenie,
                symVar,
                /*
                  Väzbu na faktúru (záložka „Väzby“) POHODA importom nevytvorí
                  (samozdanenie-pohoda.ts, poznamkaVazbySamozdania) — interný
                  doklad preto nesie párovací symbol faktúry a poznámku s jej
                  číslom a dodávateľom.
                */
                symPar: symPar || symVar,
                povodne,
                poznamka: poznamkaVazbySamozdania({
                  cislo: povodne,
                  dodavatel: d?.supplier_name,
                  vs: symVar,
                  symPar,
                  dobropis: dobropisPrijaty,
                }),
                den,
                datumUctovania: zamknutieZ(den) || den,
                datumDodania: datumDodania || den,
                textPolozky: textDokladu,
                adresa: adresa.replace(/\n\s*<typ:email>[^<]*<\/typ:email>/, ""),
                partnerExt: extIdPartnera(ex, nastavenia, d?.customer_id),
                stredisko: d?.stredisko || nastavenia?.stredisko,
                riadky: dobropisPrijaty
                  ? riadkySamoz.map((r) => ({ ...r, zaklad: -r.zaklad, dph: -r.dph }))
                  : riadkySamoz,
                mena: cudziaD ? menaDokladu : null,
                kurz: kurzDokladu(d),
                krajina: company?.country,
              };
              return (
                internyDokladSamozdania({
                  ...spolocne,
                  id: `${idPolozky}-sam-dan`,
                  text: texty.priznanie,
                  clenenie: cleneniaSamoz.priznanie,
                  predkontacia: nastavenia?.predkontaciaSamozdanenieDan,
                }) +
                // Bez nároku na odpočet sa daň len prizná — Odpočet DPH nejde.
                (cleneniaSamoz.odpocet
                  ? internyDokladSamozdania({
                      ...spolocne,
                      id: `${idPolozky}-sam-odp`,
                      text: texty.odpocet,
                      clenenie: cleneniaSamoz.odpocet,
                      predkontacia: nastavenia?.predkontaciaSamozdanenieOdpocet,
                    })
                  : "")
              );
            })()
          : "";
      return `
  <dat:dataPackItem id="${esc(idPolozky)}" version="2.0">
    <${p}:${koren} version="2.0">
      <${p}:${koren}Header>${typ}${
        rad ? `\n        <${p}:number><typ:ids>${esc(skrat(rad, 10))}</typ:ids></${p}:number>` : ""
      }${p !== "vch" ? el(`${p}:symVar`, symVar, "        ") : ""}${doplnky}${el(
          p === "int" ? "int:originalDocumentNumber" : `${p}:originalDocument`,
          povodne,
          "        ",
        )}${el(`${p}:originalDocumentNumber`, opravujeCislo, "        ")}
        <${p}:date>${esc(pevny && p !== "vch" ? pevny : datumZapisu)}</${p}:date>
        <${p}:dateTax>${esc(datumOdpoctu)}</${p}:dateTax>${datumyVerzie}${
          p === "inv" ? el("inv:dateDue", d?._splatnost, "        ") : ""
        }${
          p !== "vch"
            ? el(
                `${p}:dateAccounting`,
                // Daňový doklad k platbe: dátum účtovného prípadu vždy (inak ho Pohoda nechá prázdny).
                zamknutieZ(datumZapisu) || (kPlatbe || kPlatbePrijaty ? datumZapisu : null),
                "        ",
              )
            : ""
        }${el(`${p}:text`, textDokladu, "        ")}${el(
          `${p}:note`,
          poznamkaDokladu,
          "        ",
        )}${
          predkontacia
            ? `\n        <${p}:accounting><typ:ids>${esc(predkontacia)}</typ:ids></${p}:accounting>`
            : ""
        }${
          clenenie
            ? `\n        <${p}:classificationVAT><typ:ids>${esc(clenenie)}</typ:ids></${p}:classificationVAT>`
            : ""
        }${
          kvHlavicka
            ? `\n        <${p}:classificationKVDPH><typ:ids>${esc(kvHlavicka)}</typ:ids></${p}:classificationKVDPH>`
            : ""
        }${
          adresa
            ? `
        <${p}:partnerIdentity>${extIdPartnera(ex, nastavenia, d?.customer_id)}
          ${zaciatokAdresyPartnera(adresa)}${adresa}
          </typ:address>
        </${p}:partnerIdentity>`
            : ""
        }${
          p === "inv"
            ? `\n        <inv:paymentType><typ:paymentType>${
                pohodaFormaUhrady(platba)
              }</typ:paymentType></inv:paymentType>`
            : ""
        }${
          p === "inv" && ucetDodavatela
            ? `\n        <inv:paymentAccount><typ:accountNo>${esc(ucetDodavatela.cislo)}</typ:accountNo><typ:bankCode>${esc(ucetDodavatela.kodBanky)}</typ:bankCode></inv:paymentAccount>`
            : ""
        }
      </${p}:${koren}Header>${vlozOdpocetZalohy(vlozZaokruhlenie(vlozBezDph(xmlPolozkyFaktury || polozkyRozuct || xmlZRozpisu)))}
      <${p}:${koren}Summary>${
        zaokruhlenie && !zaokrPolozkou ? "" : `\n        <${p}:roundingDocument>none</${p}:roundingDocument>`
      }
        <${p}:roundingVAT>none</${p}:roundingVAT>${cudziaD ? cudziaMenaSuhrn(
menaDokladu, kurzDokladu(d), celkom - odpocetDoSuhrnu, zaokruhlenie, "        ", (company as any)?.country).replace(/inv:foreignCurrency/g, `${p}:foreignCurrency`) : `
        <${p}:homeCurrency>${elSuma("typ:priceNone", zaklad(s0) + bezDph - odpocetDoSuhrnu, "          ")}${elSuma(
          "typ:price3",
          zaklad(s3),
          "          ",
        )}${elSuma("typ:price3VAT", dan(s3), "          ")}${elSuma(
          "typ:priceLow",
          zaklad(sLow),
          "          ",
        )}${elSuma("typ:priceLowVAT", dan(sLow), "          ")}${elSuma(
          "typ:priceHigh",
          zaklad(sHigh),
          "          ",
        )}${elSuma("typ:priceHighVAT", dan(sHigh), "          ")}
          <typ:round><typ:priceRound>${fixed2(zaokrPolozkou ? 0 : zaokruhlenie)}</typ:priceRound></typ:round>
        </${p}:homeCurrency>`}
      </${p}:${koren}Summary>${
        // Interný doklad prílohy nemá; faktúra a pokladňa áno.
        p !== "int"
          ? prilohaOdkaz(
              `Sken dokladu ${skrat(d?.document_number ?? "", 40)}`.trim(),
              nastavenia?.odkazyDokladov?.[String(d?.id ?? "")],
              "      ",
              p,
            )
          : ""
      }
    </${p}:${koren}>
  </dat:dataPackItem>${interneSamoz}`;
    })
    .join("");
}

/**
 * Vlož alebo aktualizuj podľa nášho identifikátora.
 *
 * Pohoda si popri svojom zázname drží odkaz do cudzej databázy (`extId`), takže
 * pri druhom poslaní tej istej karty neurobí druhú, ale prepíše prvú. Bez toho
 * by sa každá zmena kontaktu prejavila ako nový riadok v adresári.
 *
 * `add="true" update="true"`: keď sa záznam nenájde, vloží sa; keď sa nájde,
 * aktualizuje sa.
 */
function vlozAleboUprav(predpona: string, id: unknown, odsadenie: string): string {
  return `
${odsadenie}<${predpona}:actionType>
${odsadenie}  <${predpona}:add add="true" update="true">
${odsadenie}    <ftr:filter>
${odsadenie}      <ftr:extId>
${odsadenie}        <typ:ids>${esc(id)}</typ:ids>
${odsadenie}        <typ:exSystemName>Faktero</typ:exSystemName>
${odsadenie}      </ftr:extId>
${odsadenie}    </ftr:filter>
${odsadenie}  </${predpona}:add>
${odsadenie}</${predpona}:actionType>`;
}

/**
 * Odkaz na náš záznam. Predpona nie je vždy `typ:` — element je vyhlásený tam,
 * kde sa používa (v adresári v `type.xsd`, na skladovej karte v `stock.xsd`),
 * a schéma je na to citlivá, hoci obsah je rovnaký.
 */
function extId(predpona: string, id: unknown, odsadenie: string): string {
  return `
${odsadenie}<${predpona}:extId>
${odsadenie}  <typ:ids>${esc(id)}</typ:ids>
${odsadenie}  <typ:exSystemName>Faktero</typ:exSystemName>
${odsadenie}</${predpona}:extId>`;
}

/**
 * Číselník sa neposiela podľa dátumu, ale podľa zmeny — a keď sa zmení, musí
 * prejsť znova. Preto je v identifikátore položky aj verzia záznamu: inak by ho
 * kontrola duplicity v Pohode odmietla ako ten istý, čo už raz prišiel.
 */
function idSVerziou(id: unknown, verzia: unknown): string {
  const v = String(verzia ?? "")
    .replace(/\D/g, "")
    .slice(0, 14);
  return `${String(id ?? "")}${v ? `-${v}` : ""}`.slice(0, 64);
}

/**
 * Adresár (`addressbook`) — odberatelia.
 *
 * Pohoda si adresu z faktúry zakladá aj sama, ale len tú, ktorá na faktúre bola.
 * Tu ide celá karta vrátane kontaktu, telefónu a e-mailu, takže účtovníčka má
 * odberateľa aj vtedy, keď mu tento mesiac nič nefakturujeme.
 */
export function polozkyAdresara(opts: { zakaznici: DokladRow[]; company?: CompanyRow }): string {
  return opts.zakaznici
    .map((z) => {
      const adresa = [
        el("typ:company", skrat(z?.name, 96), "              "),
        el("typ:name", skrat(z?.contact_person, 64), "              "),
        el("typ:street", skrat(z?.street, 64), "              "),
        el("typ:city", skrat(z?.city, 45), "              "),
        el("typ:zip", skrat(z?.zip, 15), "              "),
        kodStatu(z?.country)
          ? `\n              <typ:country><typ:ids>${kodStatu(z?.country)}</typ:ids></typ:country>`
          : "",
        el("typ:ico", skrat(icoPrePohodu(z?.ico, z?.name, z?.country, (opts.company as any)?.pohoda_ico_z_mena), 15), "              "),
        el("typ:dic", skrat(z?.dic, 18), "              "),
        el("typ:icDph", skrat(z?.ic_dph, 18), "              "),
      ].join("");

      return `
  <dat:dataPackItem id="${esc(idSVerziou(z?.id, z?.updated_at))}" version="2.0">
    <adb:addressbook version="2.0">${vlozAleboUprav("adb", z?.id, "      ")}
      <adb:addressbookHeader>
        <adb:identity>${extId("typ", z?.id, "          ")}
          <typ:address>${adresa}
          </typ:address>
        </adb:identity>${el("adb:phone", skrat(z?.phone, 40), "        ")}${el(
          "adb:email",
          skrat(z?.email, 98),
          "        ",
        )}${
          // Kľúče adresára: P1 = dodávateľ, P2 = odberateľ (addressbook.xsd).
          typeof z?.dodavatel === "boolean" ? `\n        <adb:p1>${z.dodavatel}</adb:p1>` : ""
        }${typeof z?.odberatel === "boolean" ? `\n        <adb:p2>${z.odberatel}</adb:p2>` : ""}
      </adb:addressbookHeader>
    </adb:addressbook>
  </dat:dataPackItem>`;
    })
    .join("");
}

/**
 * Skladové karty (`stock`) — číselník zásob, **nie stav skladu**.
 *
 * Množstvo sa zámerne neposiela: schéma ho pripúšťa len pri exporte z Pohody
 * („Stav zásoby (jen pro export)") a je to tak správne — stav v Pohode vzniká
 * príjemkami a výdajkami, takže dosadené číslo by sa rozišlo s pohybmi a
 * účtovníčka by mala sklad, ktorý nesedí na doklady.
 *
 * Bez členenia skladu (`storage`) sa karta založiť nedá — schéma to hovorí
 * priamo („Tento element je vyžadován při vytvoření dokladu“), preto sa bez
 * vyplnenej skratky karty neposielajú vôbec.
 */
export function polozkySkladu(opts: {
  zasoby: DokladRow[];
  nastavenia?: PohodaNastavenia;
  /** Krajina firmy — určuje priehradky sadzieb. Bez nej slovenské, ako doteraz. */
  krajina?: KrajinaDane;
}): string {
  const sklad = opts.nastavenia?.sklad;
  const cenovaSkupina = String(opts.nastavenia?.cenovaSkupina ?? "").trim();
  // Bez cenovej skupiny Pohoda kartu nezaloží (stock.xsd `typePrice`) — V16.
  if (!sklad || !cenovaSkupina) return "";

  return opts.zasoby
    .map((s) => {
      const nazov = skrat(s?.nazov ?? s?.name, 90);
      if (!nazov) return "";
      const tab = sadzbyKuDnu(dnesBratislava(), opts.krajina ?? "SK");
      const sadzba = kodSadzby(Number(s?.vat_rate ?? 0), tab);

      return `
  <dat:dataPackItem id="${esc(idSVerziou(s?.id, s?.updated_at))}" version="2.0">
    <stk:stock version="2.0">${vlozAleboUprav("stk", s?.id, "      ")}
      <stk:stockHeader>${extId("stk", s?.id, "        ")}
        <stk:stockType>card</stk:stockType>${el("stk:code", skrat(s?.sku, 20), "        ")}${el(
          "stk:EAN",
          skrat(s?.barcode, 20),
          "        ",
        )}
        <stk:purchasingRateVAT>${sadzba}</stk:purchasingRateVAT>
        <stk:sellingRateVAT>${sadzba}</stk:sellingRateVAT>
        <stk:name>${esc(nazov)}</stk:name>${el("stk:unit", skrat(s?.unit ?? "ks", 10), "        ")}
        <stk:storage><typ:ids>${esc(sklad)}</typ:ids></stk:storage>
        <stk:typePrice><typ:ids>${esc(skrat(cenovaSkupina, 19))}</typ:ids></stk:typePrice>
        <stk:purchasingPrice>${fixed2(s?.purchase_price)}</stk:purchasingPrice>
        <stk:sellingPrice payVAT="false">${fixed2(s?.sale_price)}</stk:sellingPrice>${
          Number(s?.min_stock ?? 0)
            ? `\n        <stk:limitMin>${Number(s.min_stock)}</stk:limitMin>`
            : ""
        }${el("stk:description", skrat(s?.description, 240), "        ")}
      </stk:stockHeader>
    </stk:stock>
  </dat:dataPackItem>`;
    })
    .join("");
}

/**
 * Zákazky (`contract`).
 *
 * **Ide každá práve raz.** Schéma tejto agendy nemá `actionType` ani `extId`,
 * takže zákazku sa dá len založiť, nie prepísať — druhé poslanie by v Pohode
 * vyrobilo druhú zákazku. Bráni tomu identifikátor položky (bez verzie, na
 * rozdiel od adresára a skladu) aj `checkDuplicity` na evidenčnom čísle.
 *
 * Stav zákazky sa neposiela: v Pohode je to odkaz do vlastného zoznamu stavov
 * účtovníčky a naše `active`/`closed` v ňom nemusí existovať.
 */
export function polozkyZakaziek(opts: { zakazky: DokladRow[] }): string {
  return opts.zakazky
    .map((z) => {
      const popis = skrat(z?.name, 90);
      if (!popis) return "";
      const cislo = skrat(z?.job_number, 12);

      return `
  <dat:dataPackItem id="${esc(z?.id ?? "")}" version="2.0">
    <con:contract version="2.0">
      <con:contractDesc>${
        cislo
          ? `\n        <con:number><typ:numberRequested checkDuplicity="true">${esc(cislo)}</typ:numberRequested></con:number>`
          : ""
      }${el("con:dateStart", z?.start_date, "        ")}${el(
        "con:datePlanDelivery",
        z?.end_date,
        "        ",
      )}
        <con:text>${esc(popis)}</con:text>${
          z?.customer_name
            ? `
        <con:partnerIdentity>
          <typ:address>${el("typ:company", skrat(z.customer_name, 96), "            ")}
          </typ:address>
        </con:partnerIdentity>`
            : ""
        }${el("con:note", skrat(z?.note, 240), "        ")}
      </con:contractDesc>
    </con:contract>
  </dat:dataPackItem>`;
    })
    .join("");
}

/** Adresár samostatne — na ručný import bez konektora. */
export function buildPohodaAddressbookXml(opts: {
  company: CompanyRow;
  zakaznici: DokladRow[];
}): string {
  return obalka({
    ico: opts.company?.ico,
    note: "Adresár z Faktero",
    prefixy: ["adb", "ftr"],
    entries: polozkyAdresara(opts),
  });
}

/** Skupina pohybov, z ktorej vznikne jedna príjemka alebo výdajka. */
export type SkupinaPohybov = {
  /** Identifikátor dokladu — id prvého pohybu v skupine. */
  id: string;
  smer: "prijem" | "vydaj";
  datum: string;
  pohyby: DokladRow[];
};

/**
 * Ako sa jednotlivé pohyby zliewajú do dokladov.
 *
 * Jeden pohyb = jeden doklad by znamenal, že z jedného importu 300 kariet vznikne
 * 300 príjemiek. Preto sa zlievajú podľa **smeru, dňa a zdrojového dokladu** —
 * čo prišlo na jednu dodávku, ostane spolu.
 *
 * Smer sa berie z typu pohybu; pri inventúre a oprave ho typ nepovie, tam
 * rozhoduje **znamienko množstva** (prebytok hore, manko dole).
 */
export function zoskupPohyby(pohyby: DokladRow[]): SkupinaPohybov[] {
  const DO_PRIJMU = new Set(["prijem", "dobropis"]);
  const DO_VYDAJA = new Set(["vydaj", "faktura"]);

  const skupiny = new Map<string, SkupinaPohybov>();
  for (const p of pohyby) {
    const mnozstvo = Number(p?.quantity ?? 0);
    if (!mnozstvo) continue;

    const typ = String(p?.type ?? "");
    const smer: "prijem" | "vydaj" = DO_PRIJMU.has(typ)
      ? "prijem"
      : DO_VYDAJA.has(typ)
        ? "vydaj"
        : mnozstvo > 0
          ? "prijem"
          : "vydaj";

    // Deň pohybu v Bratislave — pohyb 1. 11. o 00:30 je v UTC ešte 31. 10. (S15).
    const vznik = new Date(String(p?.created_at ?? ""));
    const datum = Number.isNaN(vznik.getTime())
      ? String(p?.created_at ?? "").slice(0, 10)
      : dnesBratislava(vznik);
    const doklad = String(p?.source_document_id ?? p?.reference_id ?? "");
    const kluc = `${smer}|${datum}|${doklad}`;

    const skupina = skupiny.get(kluc);
    if (skupina) skupina.pohyby.push(p);
    else skupiny.set(kluc, { id: String(p?.id ?? kluc), smer, datum, pohyby: [p] });
  }
  return [...skupiny.values()];
}

/**
 * Príjemky a výdajky — aby v Pohode sedeli **stavy** skladu, nielen karty.
 *
 * **Príjemka ide s príznakom `notPost`** — pohne skladom, ale nezaúčtuje sa.
 * Náklad je už na prijatom doklade a v režime skladov A by ho príjemka zaúčtovala
 * druhýkrát. Výdajka taký príznak v schéme nemá a nepotrebuje ho: v režime A
 * zaúčtuje úbytok zásob, kým výnos je na faktúre, takže sa nič nezdvojí.
 *
 * Položka sa na skladovú kartu odvoláva **naším identifikátorom**, nie kódom —
 * kód sa dá v Pohode prepísať, identifikátor nie. Preto sa pohyby posielajú až
 * po kartách.
 */
export function polozkySkladovychPohybov(opts: {
  skupiny: SkupinaPohybov[];
  nastavenia?: PohodaNastavenia;
  /** Krajina firmy — určuje priehradky sadzieb. Bez nej slovenské, ako doteraz. */
  krajina?: KrajinaDane;
}): string {
  const sklad = opts.nastavenia?.sklad;
  // Pohyby sa odvolávajú na karty — bez cenovej skupiny karty nevzniknú (V16).
  if (!sklad || !String(opts.nastavenia?.cenovaSkupina ?? "").trim()) return "";

  return opts.skupiny
    .map((s) => {
      const prijem = s.smer === "prijem";
      const p = prijem ? "pri" : "vyd";
      const agenda = prijem ? "prijemka" : "vydejka";
      const tab = sadzbyKuDnu(s.datum, opts.krajina ?? "SK");

      const polozky = s.pohyby
        .map((m) => {
          const nazov = skrat(m?.nazov ?? m?.name, 90) || "Skladová položka";
          /*
            Príjemka v obstarávacej cene (`unit_cost` = nákupná + vedľajšie
            náklady na kus), inak nákupná; výdajka v cene pohybu (S15).
          */
          const cena = prijem ? nakladovaCenaPohybu(m ?? {}) : (m?.unit_price ?? m?.unit_cost);
          return `
        <${p}:${agenda}Item>
          <${p}:text>${esc(nazov)}</${p}:text>
          <${p}:quantity>${mnozstvoPohody(Math.abs(Number(m?.quantity ?? 0)))}</${p}:quantity>${el(
            `${p}:unit`,
            skrat(m?.unit ?? "ks", 10),
            "          ",
          )}
          <${p}:rateVAT>${kodSadzby(Number(m?.vat_rate ?? 0), tab)}</${p}:rateVAT>
          <${p}:homeCurrency>${elSuma("typ:unitPrice", cena, "            ")}
          </${p}:homeCurrency>${el(`${p}:code`, skrat(m?.sku, 20), "          ")}
          <${p}:stockItem>
            <typ:store><typ:ids>${esc(sklad)}</typ:ids></typ:store>
            <typ:stockItem>${extId("typ", m?.stock_item_id, "              ")}
            </typ:stockItem>
          </${p}:stockItem>
        </${p}:${agenda}Item>`;
        })
        .join("");

      return `
  <dat:dataPackItem id="${esc(s.id)}" version="2.0">
    <${p}:${agenda} version="2.0">
      <${p}:${agenda}Header>
        <${p}:date>${esc(s.datum)}</${p}:date>
        <${p}:text>${prijem ? "Príjem na sklad" : "Výdaj zo skladu"} — Faktero</${p}:text>${
          prijem ? "\n        <pri:notPost>true</pri:notPost>" : ""
        }
      </${p}:${agenda}Header>
      <${p}:${agenda}Detail>${polozky}
      </${p}:${agenda}Detail>
    </${p}:${agenda}>
  </dat:dataPackItem>`;
    })
    .join("");
}

/** Skladové pohyby samostatne. */
export function buildPohodaMovementsXml(opts: {
  company: CompanyRow;
  skupiny: SkupinaPohybov[];
  nastavenia?: PohodaNastavenia;
}): string {
  return obalka({
    nastavenia: opts.nastavenia,
    ico: opts.company?.ico,
    note: "Skladové pohyby z Faktero",
    prefixy: ["pri", "vyd"],
    entries: polozkySkladovychPohybov({ ...opts, krajina: krajinaDane(opts.company?.country) }),
  });
}

/** Storná samostatne — na ručný import bez konektora. */
export function buildPohodaStornaXml(opts: {
  company: CompanyRow;
  storna: { id: string; cislo: string; typ?: string | null }[];
}): string {
  const cz = krajinaDane(opts.company?.country) === "CZ";
  return obalka({
    ico: opts.company?.ico,
    note: "Storná z Faktero",
    prefixy: ["inv"],
    entries: polozkyStorna({ storna: opts.storna.map((s) => ({ ...s, cz })) }),
  });
}

/** Zákazky samostatne. */
export function buildPohodaContractsXml(opts: {
  company: CompanyRow;
  zakazky: DokladRow[];
}): string {
  return obalka({
    ico: opts.company?.ico,
    note: "Zákazky z Faktero",
    prefixy: ["con"],
    entries: polozkyZakaziek(opts),
  });
}

/** Skladové karty samostatne. */
export function buildPohodaStockXml(opts: {
  company: CompanyRow;
  zasoby: DokladRow[];
  nastavenia?: PohodaNastavenia;
}): string {
  return obalka({
    nastavenia: opts.nastavenia,
    ico: opts.company?.ico,
    note: "Skladové karty z Faktero",
    prefixy: ["stk", "ftr"],
    entries: polozkySkladu({ ...opts, krajina: krajinaDane(opts.company?.country) }),
  });
}

/**
 * Jedna dávka pre konektor — faktúry, prijaté doklady aj pokladňa naraz.
 *
 * Pohoda zvládne v jednom balíku viac agend, takže konektor sťahuje jeden súbor
 * a nemusí riešiť poradie ani to, čo robiť, keď mu druhý súbor nedôjde.
 */
export function buildPohodaDavkaXml(opts: {
  company: CompanyRow;
  invoices: { invoice: InvoiceRow; items: ItemRow[] }[];
  doklady: DokladRow[];
  pohyby: DokladRow[];
  zakaznici?: DokladRow[];
  zasoby?: DokladRow[];
  zakazkyNove?: DokladRow[];
  skupinyPohybov?: SkupinaPohybov[];
  storna?: { id: string; cislo: string; typ?: string | null }[];
  nastavenia?: PohodaNastavenia;
  odkazy?: Record<string, string>;
  zakazky?: Record<string, string>;
  zalohy?: Record<string, OdpocetZalohy | OdpocetZalohy[]>;
  opravovane?: Record<string, string>;
  povodneCisla?: Record<string, string>;
  /**
   * Hotové položky bankových pohybov (`polozkyBankovehoVypisu`) — idú za
   * faktúrami, prijatými a pokladňou, nech POHODA pri pohybe už pozná doklad,
   * ktorý platba uhrádza. Predkontácie sa v nich neprekladajú, aby boli
   * zhodné s ručným „XML pre POHODU“.
   */
  banka?: string;
  /** Automatická likvidácia bankových pohybov (len konektor) — ide až za nimi. */
  likvidacia?: string;
}): string {
  // Číselníky idú prvé, nech je odberateľ v adresári a zákazka v zozname skôr,
  // než sa na ne odvolá faktúra.
  const entries = [
    opts.zakaznici?.length ? polozkyAdresara({ zakaznici: opts.zakaznici, company: opts.company }) : "",
    opts.zasoby?.length
      ? polozkySkladu({
          zasoby: opts.zasoby,
          nastavenia: opts.nastavenia,
          krajina: krajinaDane(opts.company?.country),
        })
      : "",
    opts.zakazkyNove?.length ? polozkyZakaziek({ zakazky: opts.zakazkyNove }) : "",
    // Pohyby až po kartách — položka sa na kartu odvoláva a tá musí existovať.
    opts.skupinyPohybov?.length
      ? polozkySkladovychPohybov({
          skupiny: opts.skupinyPohybov,
          nastavenia: opts.nastavenia,
          krajina: krajinaDane(opts.company?.country),
        })
      : "",
    polozkyFaktur(opts),
    polozkyDokladov(opts),
    polozkyPokladne(opts),
  ].join("");
  // Storno až nakoniec — ruší doklad, ktorý v Pohode už je.
  const storna = opts.storna?.length
    ? polozkyStorna({
        storna: opts.storna.map((s) => ({ ...s, cz: krajinaDane(opts.company?.country) === "CZ" })),
      })
    : "";
  const prefixy = ["inv", "vch", "int", "adb", "stk", "con", "pri", "vyd", "ftr"];
  if (!opts.banka && !opts.likvidacia) {
    return obalka({
      nastavenia: opts.nastavenia,
      ico: opts.company?.ico,
      note: "Dávka z Faktero",
      prefixy,
      entries: entries + storna,
    });
  }
  // Bankové pohyby bez prekladu predkontácií — ostatné preložené vopred, obálka už nič neprekladá.
  return obalka({
    ico: opts.company?.ico,
    note: "Dávka z Faktero",
    zalozitPartnerov: opts.nastavenia?.zalozitPartnerov,
    prefixy: [...prefixy, "bnk", ...(opts.likvidacia ? ["lqd"] : [])],
    entries:
      predkontacieNaSkratky(entries, opts.nastavenia?.mapaPredkontacii) +
      (opts.banka ?? "") +
      (opts.likvidacia ?? "") +
      predkontacieNaSkratky(storna, opts.nastavenia?.mapaPredkontacii),
  });
}

export type ExportFormat =
  | "pohoda_xml"
  | "omega_txt"
  | "money_s3_xml"
  | "isdoc_zip"
  | "bis_zip"
  | "flexi_xml"
  | "mrp_xml"
  | "csv_univerzal";

export interface ExportStrategy {
  format: ExportFormat;
  target_system: "pohoda" | "omega" | "money" | "alfa_plus" | "other";
  /** Názov do rozhrania a do histórie exportov. */
  label: string;
  /** Komu ešte súbor sadne — Omegu číta aj ALFA plus. */
  note?: string;
  /**
   * Kódovanie súboru. Omega vyžaduje Windows-1250; obsah sa všade nesie ako
   * bežný reťazec a prevedie sa až pri stiahnutí.
   */
  encoding: "utf-8" | "windows-1250" | "base64";
  /** Typ súboru — potrebný aj pri sťahovaní z histórie, bez prestavania obsahu. */
  mime: string;
  build(input: {
    company: CompanyRow;
    invoices: { invoice: InvoiceRow; items: ItemRow[] }[];
    /** Kódy z Pohody účtovníka; ostatné formáty ich ignorujú. */
    nastavenia?: PohodaNastavenia;
    /** Väzby na doklady, ktoré v Pohode už sú; ostatné formáty ich ignorujú. */
    zalohy?: Record<string, OdpocetZalohy | OdpocetZalohy[]>;
    opravovane?: Record<string, string>;
    /** Číslo opravovanej faktúry podľa id dobropisu/ťarchopisu (SK „Pôvodné číslo dokladu"). */
    povodneCisla?: Record<string, string>;
    zakazky?: Record<string, string>;
  }):
    | {
        content: string;
        fileName: string;
        mime: string;
        /** Doklady, ktoré do súboru neprešli, aj s dôvodom. */
        preskocene?: string[];
      }
    | Promise<{
        content: string;
        fileName: string;
        mime: string;
        preskocene?: string[];
      }>;
}

export const POHODA_XML: ExportStrategy = {
  format: "pohoda_xml",
  target_system: "pohoda",
  label: "Pohoda XML",
  encoding: "utf-8",
  mime: "application/xml",
  build({ company, invoices, nastavenia, zalohy, opravovane, povodneCisla, zakazky }) {
    // Po potvrdení ručného exportu (`ajSPrekazkami`) nevypadne nič.
    const preskocene = nastavenia?.ajSPrekazkami
      ? []
      : invoices
          .map(({ invoice, items }) => pohodaPrekazka(invoice, company, { items, nastavenia }))
          .filter((d): d is string => !!d);
    // Prázdny balík schéma Pohody nepripúšťa a účtovníčke by prišiel súbor,
    // ktorý sa tvári ako export, ale nie je v ňom nič.
    if (preskocene.length === invoices.length) {
      throw new Error(`Do Pohody sa nedá vyviezť nič z vybraného: ${preskocene.join(", ")}`);
    }
    const content = buildPohodaInvoiceXml({
      company,
      invoices,
      nastavenia,
      zalohy,
      opravovane,
      povodneCisla,
      zakazky,
    });
    const stamp = dnesBratislava();
    const fileName = `pohoda-faktury-${stamp}.xml`;
    return { content, fileName, mime: "application/xml", preskocene };
  },
};

export const OMEGA_TXT: ExportStrategy = {
  format: "omega_txt",
  target_system: "omega",
  label: "KROS Omega (TXT)",
  note: "Ten istý súbor číta aj ALFA plus — Evidencie → Pohľadávky → Import faktúr z Omegy.",
  // Špecifikácia KROSu: „Kodovanie slovenskej diakritiky - Windows ANSI".
  encoding: "windows-1250",
  mime: "text/plain",
  build({ company, invoices }) {
    const preskocene: string[] = [];
    const content = buildOmegaTxt({ company, invoices, preskocene });
    if (preskocene.length === invoices.length) {
      throw new Error(`Do Omegy sa nedá vyviezť nič z vybraného: ${preskocene.join(", ")}`);
    }
    const stamp = dnesBratislava();
    return { content, fileName: `omega-faktury-${stamp}.txt`, mime: "text/plain", preskocene };
  },
};

export const MONEY_S3_XML: ExportStrategy = {
  format: "money_s3_xml",
  target_system: "money",
  label: "Money S3 XML",
  encoding: "utf-8",
  mime: "application/xml",
  build({ company, invoices, nastavenia }) {
    const { xml, preskocene } = buildMoneyS3Xml({
      company,
      invoices,
      clenenieDphPdp: nastavenia?.clenenieDphPdp ?? null,
    });
    if (preskocene.length === invoices.length) {
      throw new Error(`Do Money S3 sa nedá vyviezť nič z vybraného: ${preskocene.join(", ")}`);
    }
    const stamp = dnesBratislava();
    return {
      content: xml,
      fileName: `money-s3-faktury-${stamp}.xml`,
      mime: "application/xml",
      preskocene,
    };
  },
};

/**
 * ISDOC — český štandard, ktorý číta Pohoda, Money, ABRA, Helios, Premier aj
 * iDoklad. Každý doklad je vlastný súbor, tak ide dávka ako ZIP; obsah sa
 * nesie v base64, lebo história exportov drží text.
 */
export const ISDOC_ZIP: ExportStrategy = {
  format: "isdoc_zip",
  target_system: "other",
  label: "ISDOC (ZIP)",
  note: "Univerzálny formát — načíta ho Pohoda, Money, ABRA, Helios aj Premier. Jeden súbor .isdoc na doklad.",
  encoding: "base64",
  mime: "application/zip",
  async build({ company, invoices }) {
    const { buildIsdoc } = await import("./isdoc-export");
    const JSZip = (await import("jszip")).default;
    const zip = new JSZip();
    const preskocene: string[] = [];

    for (const { invoice, items } of invoices) {
      // Zdanená záloha ide do TaxedDeposits; nezdanenú ISDOC bez väzby neunesie.
      const prekazka = prekazkaOdpoctu(invoice as any, "programe príjemcu");
      if (prekazka) {
        preskocene.push(prekazka);
        continue;
      }
      try {
        zip.file(
          `${String(invoice.invoice_number).replace(/[^\w.-]+/g, "-")}.isdoc`,
          buildIsdoc({ invoice, items, company }),
        );
      } catch (e: any) {
        // Doklad, ktorý ISDOC neunesie (chýba IČO dodávateľa), nesmie zhodiť celú dávku.
        preskocene.push(`${invoice.invoice_number} — ${e?.message ?? "nepodarilo sa vytvoriť"}`);
      }
    }
    if (preskocene.length === invoices.length) {
      throw new Error(`Do ISDOC-u sa nedá vyviezť nič z vybraného: ${preskocene.join(", ")}`);
    }

    const content = await zip.generateAsync({ type: "base64", compression: "DEFLATE" });
    const stamp = dnesBratislava();
    return { content, fileName: `isdoc-faktury-${stamp}.zip`, mime: "application/zip", preskocene };
  },
};

/**
 * Peppol BIS 3.0 (UBL) — ten istý formát ako eFaktúra. POHODA ho od verzie
 * Jeseň 2026 (rel. 14400) načíta povelom „Import z BIS“ hromadne a výsledok
 * zapíše do BIS logu. Štandardný formát je menej krehký než vlastné XML
 * Pohody; jeden súbor .xml na doklad, dávka v ZIP-e.
 */
export const BIS_ZIP: ExportStrategy = {
  format: "bis_zip",
  target_system: "pohoda",
  label: "Peppol BIS XML (ZIP)",
  note: "Formát eFaktúry (UBL). Pohoda od verzie Jeseň 2026: Súbor → Dátová komunikácia → Import z BIS. Načíta ho aj väčšina programov s podporou eFaktúr.",
  encoding: "base64",
  mime: "application/zip",
  async build({ company, invoices }) {
    // Volá sa až po overení členstva vo firme (`exportInvoicesFn`).
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { mapToEN16931 } = await import("./efaktura/en16931.server");
    const { generatePeppolBisXml } = await import("./efaktura/xml.server");
    const { nacitajOdpocty } = await import("./zalohy-odpocty.server");
    const JSZip = (await import("jszip")).default;
    const companyId = (company as any).id as string;
    const ids = invoices.map(({ invoice }) => invoice.id as string);
    const opravovaneIds = invoices
      .map(({ invoice }) => (invoice as any).opravuje_fakturu_id as string | null)
      .filter((x): x is string => !!x);
    const [{ data: profil }, { data: povodne }, odpocty] = await Promise.all([
      supabaseAdmin.from("efaktura_profiles").select("*").eq("company_id", companyId).maybeSingle(),
      opravovaneIds.length
        ? supabaseAdmin
            .from("invoices")
            .select("id, invoice_number, issue_date")
            .eq("company_id", companyId)
            .in("id", opravovaneIds)
        : Promise.resolve({ data: [] as any[] }),
      nacitajOdpocty(supabaseAdmin as any, companyId, ids),
    ]);
    const zip = new JSZip();
    const preskocene: string[] = [];
    // Ručné Peppol ID z karty odberateľa (adresa príjemcu v BIS XML).
    const { sPeppolIdOdberatelov } = await import("./efaktura/peppol-odberatela.server");
    const sPeppol = await sPeppolIdOdberatelov(
      supabaseAdmin as any,
      invoices.map(({ invoice }) => invoice as any),
    );
    for (const [poradie, { items }] of invoices.entries()) {
      const invoice = sPeppol[poradie];
      const p = (povodne ?? []).find((x: any) => x.id === (invoice as any).opravuje_fakturu_id);
      try {
        const dto = mapToEN16931({
          company: company as any,
          profile: profil as any,
          invoice: invoice as any,
          items: items as any,
          povodnaFaktura: p ? { cislo: p.invoice_number, vystavena: p.issue_date } : null,
          zalohy: (odpocty as any)[invoice.id as string] ?? null,
        });
        const r = generatePeppolBisXml(dto);
        // Doklad, ktorý by neprešiel ani ako eFaktúra, Pohoda tiež odmietne — radšej to povedať hneď.
        if (r.validationErrors?.length) {
          preskocene.push(
            `${invoice.invoice_number} — ${r.validationErrors.map((e: any) => e.message).slice(0, 2).join("; ")}`,
          );
          continue;
        }
        zip.file(`${String(invoice.invoice_number).replace(/[^\w.-]+/g, "-")}.xml`, r.xml);
      } catch (e: any) {
        preskocene.push(`${invoice.invoice_number} — ${e?.message ?? "nepodarilo sa vytvoriť"}`);
      }
    }
    if (preskocene.length === invoices.length) {
      throw new Error(`Do BIS XML sa nedá vyviezť nič z vybraného: ${preskocene.join(", ")}`);
    }
    const content = await zip.generateAsync({ type: "base64", compression: "DEFLATE" });
    const stamp = dnesBratislava();
    return { content, fileName: `bis-faktury-${stamp}.zip`, mime: "application/zip", preskocene };
  },
};

/** ABRA Flexi (winstrom) — dávka vydaných faktúr v jednom XML. */
export const FLEXI_XML: ExportStrategy = {
  format: "flexi_xml",
  target_system: "other",
  label: "ABRA Flexi XML",
  note: "Import v ABRA Flexi: Nástroje → Import → XML.",
  encoding: "utf-8",
  mime: "application/xml",
  build({ invoices, company, nastavenia }) {
    const { xml, preskocene } = buildFlexiXml({
      invoices: invoices as never,
      krajina: (company as any)?.country,
      clenenieDphPdp: nastavenia?.clenenieDphPdp ?? null,
    });
    if (preskocene.length === invoices.length) {
      throw new Error(`Do ABRA Flexi sa nedá vyviezť nič z vybraného: ${preskocene.join(", ")}`);
    }
    const stamp = dnesBratislava();
    return {
      content: xml,
      fileName: `flexi-faktury-${stamp}.xml`,
      mime: "application/xml",
      preskocene,
    };
  },
};

/**
 * MRP-K/S (aj MRP Autonómny podnik) — vystavené faktúry v XML MRP-K/S 2.0.
 * Ten istý zápis ako zaúčtované doklady (`export-mrp-uctovanie.ts`): typy DPH
 * a verzia programu z nastavení exportu do MRP, predkontácie z firmy.
 */
export const MRP_XML: ExportStrategy = {
  format: "mrp_xml",
  target_system: "other",
  label: "MRP-K/S XML",
  note: "Import v MRP-K/S: Faktury vydané → Funkce → Import ze souboru XML MRP-K/S 2.0.",
  encoding: "utf-8",
  mime: "application/xml",
  async build({ invoices, company, nastavenia }) {
    const { vystavenaNaUctovanie } = await import("./zauctovanie-export");
    const { buildMrpUctovanie } = await import("./export-mrp-uctovanie");
    const { prekazkaUctovania } = await import("./uctovanie-agenda");
    const vynechane: string[] = [];
    // Členenie z prijatej strany či DPH u neplatiteľa — doklad sa vynechá s dôvodom.
    const doklady = invoices
      .map(({ invoice, items }) => vystavenaNaUctovanie(invoice, items, (nastavenia ?? {}) as never))
      .filter((d) => {
        const dovod = prekazkaUctovania(d, company as never);
        if (dovod) vynechane.push(dovod);
        return !dovod;
      });
    // Upozornenia (nečíselná predkontácia) tu nehlásime — doklad v súbore je a vynechaný by sa rátal ako neodovzdaný.
    const { xml, preskocene: zMrp } = buildMrpUctovanie({
      firma: company as Record<string, any>,
      doklady,
      nastavenia: ((company as any)?.uctovanie_nastavenia ?? {})?.mrp ?? {},
    });
    const preskocene = [...vynechane, ...zMrp];
    if (preskocene.length === invoices.length) {
      throw new Error(`Do MRP sa nedá vyviezť nič z vybraného: ${preskocene.join(", ")}`);
    }
    const stamp = dnesBratislava();
    return {
      content: xml,
      fileName: `mrp-faktury-${stamp}.xml`,
      mime: "application/xml",
      preskocene,
    };
  },
};

/** Súpiska pre všetko ostatné — Premier, Helios aj obyčajný Excel. */
export const CSV_UNIVERZAL: ExportStrategy = {
  format: "csv_univerzal",
  target_system: "other",
  label: "Súpiska CSV (Excel, Premier, Helios…)",
  note: "Jeden riadok na doklad s rozpisom po sadzbách DPH. Oddeľovač je bodkočiarka a kódovanie Windows-1250, aby sa v Exceli otvorila správne.",
  encoding: "windows-1250",
  mime: "text/csv",
  build({ invoices, company }) {
    const content = buildUniverzalCsv({
      invoices: invoices as never,
      krajina: (company as any)?.country,
    });
    const stamp = dnesBratislava();
    return { content, fileName: `faktury-${stamp}.csv`, mime: "text/csv" };
  },
};

export const EXPORT_STRATEGIES: Record<ExportFormat, ExportStrategy> = {
  pohoda_xml: POHODA_XML,
  omega_txt: OMEGA_TXT,
  money_s3_xml: MONEY_S3_XML,
  isdoc_zip: ISDOC_ZIP,
  bis_zip: BIS_ZIP,
  flexi_xml: FLEXI_XML,
  mrp_xml: MRP_XML,
  csv_univerzal: CSV_UNIVERZAL,
};

// =========================================================
// Spoločné pomôcky pre formáty s rozpisom po sadzbách DPH
// =========================================================

/**
 * Sadzby DPH použité na doklade, od najvyššej. Slovenská faktúra ich má
 * najviac tri (23 / 19 / 5) plus nulovú; účtovné programy majú presne toľko
 * priehradok, tak sa priradzujú v tomto poradí.
 */
function sadzbyDokladu(items: ItemRow[]): number[] {
  return [...new Set(items.map((it) => Number(it.vat_rate) || 0))]
    .filter((r) => r > 0)
    .sort((a, b) => b - a);
}

function zaSadzbu(items: ItemRow[], sadzba: number | undefined) {
  if (sadzba == null) return { zaklad: 0, dan: 0 };
  const vybrane = items.filter((it) => (Number(it.vat_rate) || 0) === sadzba);
  return {
    zaklad: vybrane.reduce((a, it) => a + Number(it.subtotal ?? 0), 0),
    dan: vybrane.reduce((a, it) => a + Number(it.vat_amount ?? 0), 0),
  };
}

/**
 * Celková suma dokladu. Keď ju hlavička nenesie, spočíta sa z položiek — bez
 * toho by export zapísal nulu a účtovníčke by prišla faktúra na 0 €.
 */
function celkomDokladu(invoice: InvoiceRow, items: ItemRow[]): number {
  const z = Number(invoice?.total ?? 0);
  if (z) return z;
  return items.reduce((a, it) => a + Number(it.total ?? 0), 0);
}

/** `2025-03-04` → `04.03.2025`. Omega číta dátumy v slovenskom tvare. */
function datumSk(iso: any): string {
  const s = String(iso ?? "");
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  return m ? `${m[3]}.${m[2]}.${m[1]}` : s;
}

/**
 * Desatinná čiarka. KROS uvádza, že importný súbor sa vyrába uložením hárku
 * z Excelu ako „text oddelený tabulátormi" — slovenský Excel píše čiarku a
 * rovnako je v slovenskom tvare aj dátum. Hodnoty sú oddelené tabulátorom,
 * takže čiarka rozdelenie stĺpcov neohrozí.
 */
function cislaSk(n: any): string {
  const v = Number(n ?? 0);
  return (Math.round((v + Number.EPSILON) * 100) / 100).toFixed(2).replace(".", ",");
}

/** Text do stĺpca s obmedzenou dĺžkou; tabulátor a nový riadok by rozbili riadok. */
function pole(v: any, max = 0): string {
  const s = String(v ?? "")
    .replace(/[\t\r\n]+/g, " ")
    .trim();
  return max > 0 ? s.slice(0, max) : s;
}

/**
 * Doklady, ktoré formát bez väzby na zálohy nezapíše správne.
 *
 * Daňový doklad k prijatej platbe nie je tržba (účtuje sa len daň zo zálohy).
 * Vyúčtovacia faktúra sa zapíše s odpočtom ako zápornými položkami — len
 * nezdanenú zálohu (bez dokladu k platbe) treba zúčtovať ručne.
 */
function prekazkaBezZaloh(invoice: InvoiceRow, program: string): string | null {
  const inv = invoice as any;
  if (inv.type === "advance_payment")
    return `${inv.invoice_number} — daňový doklad k prijatej platbe zaúčtujte v ${program} ručne (len DPH zo zálohy)`;
  return prekazkaOdpoctu(inv, program);
}

/** Položky faktúry so zľavou na doklad rozpočítanou a s odpočtom zálohy na konci. */
function polozkySOdpoctom(invoice: InvoiceRow, items: ItemRow[], company?: CompanyRow): ItemRow[] {
  const inv = invoice as any;
  // Názov položky odpočtu podľa nastavenia firmy (predvolene číslo dokladu).
  const format = nastaveniaExportu((company as any)?.uctovanie_nastavenia).nazovOdpoctu;
  return [
    ...riadkySoZlavou(items, inv.discount_total),
    ...(polozkyOdpoctu(
      inv._odpocty,
      format === "doklad" ? undefined : (text, sadzba) => nazovPolozkyOdpoctu(text, sadzba, format),
    ) as unknown as ItemRow[]),
  ];
}

/** Celková suma po odpočte zálohy — to, čo ostáva uhradiť. */
function celkomPoOdpocte(invoice: InvoiceRow, items: ItemRow[]): number {
  const inv = invoice as any;
  return Math.round((celkomDokladu(invoice, items) - sumaOdpoctov(inv._odpocty)) * 100) / 100;
}

// =========================================================
// KROS Omega — textový súbor R00/R01/R02
// =========================================================

/**
 * Export do KROS Omegy podľa oficiálnej štruktúry (ImportExport_28_00_2025.xls):
 * riadky `R00` (typ údajov), `R01` (hlavička dokladu) a `R02` (položka),
 * hodnoty oddelené tabulátorom, riadky ukončené CRLF.
 *
 * **Ten istý súbor číta aj ALFA plus** — v nej sa import volá
 * „Import faktúr z Omegy", takže sa nemusí robiť zvlášť.
 *
 * Súbor sa musí uložiť v kódovaní Windows-1250; prevod robí až sťahovanie,
 * tu ostáva bežný reťazec.
 */
export function buildOmegaTxt(opts: {
  company: CompanyRow;
  invoices: { invoice: InvoiceRow; items: ItemRow[] }[];
  /** Sem sa zapíšu doklady, ktoré do súboru nešli, aj s dôvodom. */
  preskocene?: string[];
}): string {
  const { company, invoices } = opts;
  const preskocene = opts.preskocene ?? [];
  const riadky: string[] = [];

  // R00 — typ údajov a hlavička súboru: T01 = fakturácia.
  riadky.push(
    [
      "R00",
      "T01",
      "",
      pole(company?.name),
      pole(company?.ico, 12),
      pole(company?.street, 40),
      pole(company?.zip, 6),
      pole(company?.city, 40),
    ].join("\t"),
  );

  for (const { invoice, items: povodne } of invoices) {
    const prekazka = prekazkaBezZaloh(invoice, "Omege");
    if (prekazka) {
      preskocene.push(prekazka);
      continue;
    }
    // Zľava na doklad je len v hlavičke a odpočet zálohy ide ako záporné položky.
    const items = polozkySOdpoctom(invoice, povodne, opts.company);
    // Priehradky podľa sadzieb krajiny ku dňu plnenia (23 vyššia, 19 nižšia, 5 znížená 2),
    // nie podľa poradia na doklade — inak by bloček len s 19 % išiel ako „vyššia“.
    const hladiny = priehradkySadzieb(
      sadzbyDokladu(items),
      (company as any)?.country,
      invoice.delivery_date ?? invoice.issue_date,
    );
    const vyssia = sadzbaVHladine(hladiny, "zakladna");
    const nizsia = sadzbaVHladine(hladiny, "znizena");
    const znizena2 = sadzbaVHladine(hladiny, "znizena2");

    const cudzia = (invoice.currency ?? domacaMenaFirmy(company)) !== domacaMenaFirmy(company);
    /*
      Sumy hlavičky sú v eurách (tuzemská mena, DPH sa priznáva v eurách),
      položky v mene dokladu. `exchange_rate` je počet jednotiek meny za 1 €.
    */
    const kurz = Number(invoice.exchange_rate ?? 0) || 0;
    if (cudzia && !kurz) {
      preskocene.push(`${invoice.invoice_number} — faktúra v mene ${invoice.currency} nemá kurz`);
      continue;
    }
    const zaJednu = domacejZaJednotku(kurz, (company as any)?.country);
    const tm = (x: number) => (cudzia ? x * zaJednu : x);
    const v = zaSadzbu(items, vyssia);
    const n = zaSadzbu(items, nizsia);
    const z2 = zaSadzbu(items, znizena2);
    /*
      Tuzemské prenesenie (§ 69 ods. 12) — celá faktúra alebo len niektoré
      položky. Nie je to oslobodené plnenie (sadzba 0), ale plnenie bez DPH
      u dodávateľa: Omega ho čaká ako „neobsahuje“ (X) s oddielom KV A.2.
    */
    const tuzemskePdpCela =
      Boolean(invoice.reverse_charge) &&
      !/^(eu|export)/i.test(String((invoice as any).reverse_charge_type ?? ""));
    const jePdp = (it: ItemRow) => tuzemskePdpCela || Boolean((it as any).prenesenie);
    const nulova = items
      .filter((it) => (Number(it.vat_rate) || 0) === 0 && !jePdp(it))
      .reduce((a, it) => a + Number(it.subtotal ?? 0), 0);
    const zakladPdp = items.filter(jePdp).reduce((a, it) => a + Number(it.subtotal ?? 0), 0);

    // 0 = odberateľská faktúra, 1 = preddavková, 4 = odoslaný dobropis.
    const typDokladu =
      invoice.type === "credit_note" ? "4" : invoice.type === "proforma" ? "1" : "0";

    const icDph = pole(invoice.customer_ic_dph);
    const kodIcDph = /^[A-Z]{2}/i.test(icDph) ? icDph.slice(0, 2).toUpperCase() : "";

    // Stĺpce podľa špecifikácie, číslované od 1. Prázdne sa vyplnia tabulátormi.
    const r01: string[] = new Array(97).fill("");
    const set = (stlpec: number, hodnota: string) => {
      r01[stlpec - 1] = hodnota;
    };
    set(1, "R01");
    set(2, pole(invoice.invoice_number, 20));
    set(3, pole(invoice.customer_name, 75));
    set(4, pole(invoice.customer_ico, 12));
    set(5, datumSk(invoice.issue_date));
    set(6, datumSk(invoice.due_date));
    set(7, datumSk(invoice.delivery_date ?? invoice.issue_date));
    set(8, cislaSk(tm(n.zaklad)));
    set(9, cislaSk(tm(v.zaklad)));
    set(10, cislaSk(tm(nulova)));
    set(11, cislaSk(tm(zakladPdp)));
    set(12, nizsia != null ? String(nizsia) : "");
    set(13, vyssia != null ? String(vyssia) : "");
    set(14, cislaSk(tm(n.dan)));
    set(15, cislaSk(tm(v.dan)));
    set(16, cislaSk(0));
    // Suma spolu v cudzej mene (CM).
    set(17, cudzia ? cislaSk(celkomPoOdpocte(invoice, povodne)) : "");
    set(18, typDokladu);
    set(25, pole(invoice.customer_street, 40));
    set(26, pole(invoice.customer_zip, 6));
    set(27, pole(invoice.customer_city, 40));
    set(28, pole(invoice.customer_dic, 12));
    set(31, pole((invoice as any).intro_note));
    set(34, pole((invoice as any).order_number, 20));
    set(36, pole((invoice as any).constant_symbol, 5));
    set(37, pole((invoice as any).specific_symbol, 12));
    set(40, pole(invoice.currency ?? "EUR", 5));
    /*
      Podľa špecifikácie KROS: st. 41 je množstvo jednotky (1 = kurz k 1 €),
      st. 42 kurz a st. 43 suma spolu v tuzemskej mene. Kurz v st. 41 by z
      10 000 Kč spravil nezmysel a suma v eurách by chýbala.
    */
    set(41, "1");
    set(42, cudzia ? String(kurz).replace(".", ",") : "1");
    set(43, cislaSk(tm(celkomPoOdpocte(invoice, povodne))));
    set(45, pole(invoice.notes));
    set(47, pole(invoice.customer_country ?? "SK", 30));
    set(48, kodIcDph);
    set(49, icDph);
    set(57, pole((invoice as any).payment_iban, 50));
    set(71, pole(vsVystavenej(invoice), 20));
    set(84, pole(invoice.customer_phone, 25));
    if (znizena2 != null) {
      set(95, String(znizena2));
      set(96, cislaSk(tm(z2.zaklad)));
      set(97, cislaSk(tm(z2.dan)));
    }
    riadky.push(r01.join("\t").replace(/\t+$/, ""));

    for (const it of items) {
      const sadzba = Number(it.vat_rate) || 0;
      const pdp = jePdp(it);
      // 0 nulová, N nižšia, Y znížená 2, V vyššia, X neobsahuje.
      const kod = pdp
        ? "X"
        : sadzba === 0
          ? "0"
          : sadzba === vyssia
            ? "V"
            : sadzba === nizsia
              ? "N"
              : "Y";
      const kn = String((it as any).colny_kod ?? "").replace(/\D/g, "").slice(0, 10);
      // Stĺpce R02 podľa špecifikácie KROS, číslované od 1.
      const r02: string[] = new Array(56).fill("");
      const dajR02 = (stlpec: number, hodnota: string) => {
        r02[stlpec - 1] = hodnota;
      };
      dajR02(1, "R02");
      dajR02(2, pole(it.name));
      dajR02(3, String(Number(it.quantity ?? 0)));
      dajR02(4, pole(it.unit ?? "ks", 5));
      dajR02(5, cislaSk(it.unit_price));
      dajR02(6, kod);
      // K = skladová karta, S = služba, V = voľná položka.
      dajR02(10, "V");
      dajR02(16, kn); // colný sadzobník
      if (pdp) {
        dajR02(54, "A2"); // oddiel kontrolného výkazu DPH
        dajR02(56, kn); // kód tovaru pre KV DPH
      }
      riadky.push(r02.join("\t").replace(/\t+$/, ""));
    }
  }

  return riadky.join("\r\n") + "\r\n";
}

// =========================================================
// Money S3 — dátový balík MoneyData
// =========================================================

/**
 * IČO do Money — schéma pustí najviac 10 znakov. Zahraničné registračné čísla
 * (napr. maďarské 01-09-863583) sa radšej vynechajú, než by zhodili import.
 */
function icoPreMoney(ico: unknown): string {
  const v = String(ico ?? "").trim();
  return v.length <= 10 ? v : "";
}

/** Poznámka položky pre Money: celý názov, keď sa do 50 znakov nevojde, a poznámka k položke. */
function poznamkaPolozky(it: ItemRow): string {
  const nazov = String((it as any).name ?? "").trim();
  const popis = String((it as any).description ?? "").trim();
  return [nazov.length > 50 ? nazov : "", popis].filter(Boolean).join("\n");
}

/**
 * Export do Money S3 podľa oficiálnej schémy (`__Faktura.xsd`, `__Comtypes.xsd`):
 * `MoneyData / SeznamFaktVyd / FaktVyd`.
 *
 * Money S3 má v hlavičke len dve sadzby — zníženú (`SazbaDPH1`) a základnú
 * (`SazbaDPH2`). Slovenská druhá znížená sadzba (5 %) sa preto zapisuje do
 * `SeznamDalsiSazby`, na to je tá časť schémy určená.
 *
 * **Cudzia mena.** `SouhrnDPH` a `Celkem` v hlavičke sú vždy v domácej mene
 * agendy; skutočné sumy dokladu idú do bloku `Valuty` spolu s kurzom
 * (`Valuty/Mena/{Kod,Mnozstvi,Kurs}`) a na položkách do `SouhrnDPH/Valuty`.
 * Tak to má aj vzorový export z Money, podľa ktorého Faktero tieto súbory číta
 * — a `MojeFirma/MenaKod` je mena agendy, nie mena faktúry.
 */
export function buildMoneyS3Xml(opts: {
  company: CompanyRow;
  invoices: { invoice: InvoiceRow; items: ItemRow[] }[];
  /** Členenie DPH pre tuzemské prenesenie (nastavenie firmy) — do `KodDPH` položky. */
  clenenieDphPdp?: string | null;
}): { xml: string; preskocene: string[] } {
  const { company, invoices } = opts;
  const domaca = domacaMenaFirmy(company);
  const preskocene: string[] = [];

  const doklady: string[] = [];
  for (const { invoice, items: povodne } of invoices) {
    const inv = invoice as any;
    // Money vedie daňový doklad k platbe ako vlastný druh (D); odpočet zálohy
    // na vyúčtovacej faktúre ale bez väzby na zálohu v Money nezapíšeme.
    const prekazka = prekazkaOdpoctu(inv, "Money");
    if (prekazka) {
      preskocene.push(prekazka);
      continue;
    }
    // Schéma Money pripúšťa číslo dokladu najviac na 10 znakov — dlhšie by zhodilo celý import.
    if (String(invoice.invoice_number ?? "").length > 10) {
      preskocene.push(`${invoice.invoice_number} — číslo faktúry má viac ako 10 znakov, Money ho neprijme`);
      continue;
    }
    // Zľava na doklad je len v hlavičke; Money ju chce mať v cenách položiek.
    // Odpočet zálohy ide ako záporné položky s príznakom zdanenej zálohy.
    const items = polozkySOdpoctom(invoice, povodne, opts.company);
    const mena = String(invoice.currency ?? domaca).toUpperCase() || domaca;
    const cudzia = mena !== domaca;
    /*
     * Kurz je jediná cesta, ako dostať sumy do domácej meny. Bez neho by sme
     * museli hádať — a zaúčtovaná faktúra s vymysleným kurzom je horšia než
     * faktúra, ktorá sa menovite vynechá.
     */
    const kurz = Number(invoice.exchange_rate ?? 0) || 0;
    if (cudzia && !kurz) {
      preskocene.push(`${invoice.invoice_number} — faktúra v mene ${mena} nemá kurz`);
      continue;
    }
    // Kurz na doklade je v zápise banky krajiny firmy (SK ECB, CZ ČNB).
    const zaJednu = domacejZaJednotku(kurz, (company as any)?.country);
    const naDomacu = (x: unknown) => (cudzia ? Number(x ?? 0) * zaJednu : Number(x ?? 0));

    // SazbaDPH2 = základná, SazbaDPH1 = znížená, druhá znížená (SK 5 %) do
    // SeznamDalsiSazby — podľa sadzieb krajiny, nie podľa poradia na doklade.
    const hladiny = priehradkySadzieb(
      sadzbyDokladu(items),
      (company as any)?.country,
      invoice.delivery_date ?? invoice.issue_date,
    );
    const vyssia = sadzbaVHladine(hladiny, "zakladna");
    const nizsia = sadzbaVHladine(hladiny, "znizena");
    const dalsie = sadzbyDokladu(items).filter((s) => s !== vyssia && s !== nizsia);

    const v = zaSadzbu(items, vyssia);
    const n = zaSadzbu(items, nizsia);
    const nulova = items
      .filter((it) => (Number(it.vat_rate) || 0) === 0)
      .reduce((a, it) => a + Number(it.subtotal ?? 0), 0);
    const celkom = celkomPoOdpocte(invoice, povodne);

    const dalsieSadzby = (prepocet: (x: unknown) => number) =>
      dalsie
        .map((sd) => {
          const x = zaSadzbu(items, sd);
          return `
            <DalsiSazba>
              <Popis>Znížená sadzba ${sd} %</Popis>
              <HladinaDPH>1</HladinaDPH>
              <Sazba>${sd}</Sazba>
              <Zaklad>${fixed2(prepocet(x.zaklad))}</Zaklad>
              <DPH>${fixed2(prepocet(x.dan))}</DPH>
            </DalsiSazba>`;
        })
        .join("");

    const souhrn = (prepocet: (x: unknown) => number, odsadenie: string) =>
      `<SouhrnDPH>
${odsadenie}  <Zaklad0>${fixed2(prepocet(nulova))}</Zaklad0>
${odsadenie}  <Zaklad5>${fixed2(prepocet(n.zaklad))}</Zaklad5>
${odsadenie}  <Zaklad22>${fixed2(prepocet(v.zaklad))}</Zaklad22>
${odsadenie}  <DPH5>${fixed2(prepocet(n.dan))}</DPH5>
${odsadenie}  <DPH22>${fixed2(prepocet(v.dan))}</DPH22>${
        dalsieSadzby(prepocet)
          ? `\n${odsadenie}  <SeznamDalsiSazby>${dalsieSadzby(prepocet)}\n${odsadenie}  </SeznamDalsiSazby>`
          : ""
      }
${odsadenie}</SouhrnDPH>`;

    /*
     * Kurz sa udáva ako „koľko domácej meny stojí `Mnozstvi` jednotiek cudzej".
     * Pri slabšej mene (koruny, forinty) je to zvykom za sto jednotiek, inak by
     * kurz vyšiel ako 0,0395 a v Money by sa zaokrúhlil na nulu.
     */
    const { kurz: kursMoney, mnozstvo } = kurzZaMnozstvo(kurz, (company as any)?.country);
    const valuty = cudzia
      ? `
      <Valuty>
        <Mena>
          <Kod>${esc(mena)}</Kod>
          <Mnozstvi>${mnozstvo}</Mnozstvi>
          <Kurs>${kursMoney.toFixed(4)}</Kurs>
        </Mena>
        ${souhrn((x) => Number(x ?? 0), "        ")}
        <Celkem>${fixed2(celkom)}</Celkem>
      </Valuty>`
      : "";

    const pdpCela =
      Boolean(invoice.reverse_charge) &&
      !/^(eu|export)/i.test(String((invoice as any).reverse_charge_type ?? ""));
    const kodPdp = String(opts.clenenieDphPdp ?? "").trim().slice(0, 10);
    /** Neskladová časť položky: odpočet zálohy a hmotnosť (za MJ). */
    const neskladova = (it: ItemRow) => {
      const casti: string[] = [];
      if ((it as any)._odpocet) {
        // Odpočet zdanenej zálohy; Protizapis 0 = suma je už záporná.
        casti.push("<Zaloha>1</Zaloha>", "<ZdanZaloha>1</ZdanZaloha>");
      }
      const kg = Number((it as any).hmotnost_kg ?? 0);
      if (kg > 0) casti.push(`<Hmotnost>${kg}</Hmotnost>`);
      // Protizapis je v neskladovej položke povinný (schéma Money).
      if (casti.length) casti.push("<Protizapis>0</Protizapis>");
      return casti.length
        ? `\n          <NesklPolozka>${casti.map((c) => `\n            ${c}`).join("")}\n          </NesklPolozka>`
        : "";
    };
    const polozky = items
      .map(
        (it) => `
        <Polozka>
          <Popis>${esc(skrat(it.name, 50))}</Popis>${
            // Tuzemské prenesenie: členenie DPH z nastavenia firmy, inak by
            // Money položku s 0 % zaúčtovalo ako oslobodené plnenie.
            kodPdp && (pdpCela || (it as any).prenesenie) ? `\n          <KodDPH>${esc(kodPdp)}</KodDPH>` : ""
          }${
            // Popis má v Money najviac 50 znakov — celý názov ide do poznámky
            // spolu s poznámkou k položke, nech sa nič nestratí.
            poznamkaPolozky(it)
              ? `\n          <Poznamka>${esc(poznamkaPolozky(it))}</Poznamka>`
              : ""
          }
          <PocetMJ>${Number(it.quantity ?? 0)}</PocetMJ>
          <SazbaDPH>${Number(it.vat_rate ?? 0)}</SazbaDPH>
          <Cena>${fixed4(naDomacu(it.unit_price))}</Cena>
          <SouhrnDPH>
            <Zaklad>${fixed2(naDomacu(it.subtotal))}</Zaklad>
            <DPH>${fixed2(naDomacu(it.vat_amount))}</DPH>${
              cudzia
                ? `
            <Valuty>
              <Zaklad>${fixed2(it.subtotal)}</Zaklad>
              <DPH>${fixed2(it.vat_amount)}</DPH>
            </Valuty>`
                : ""
            }
          </SouhrnDPH>${cudzia ? `\n          <Valuty>${fixed4(it.unit_price)}</Valuty>` : ""}${neskladova(it)}
        </Polozka>`,
      )
      .join("");

    doklady.push(`
    <FaktVyd>
      <Doklad>${esc(invoice.invoice_number)}</Doklad>
      <Popis>${esc(skrat(invoice.notes || invoice.intro_note || `Faktúra ${invoice.invoice_number}`, 50))}</Popis>
      <Vystaveno>${esc(invoice.issue_date)}</Vystaveno>
      <PlnenoDPH>${esc(invoice.delivery_date ?? invoice.issue_date)}</PlnenoDPH>
      <Splatno>${esc(invoice.due_date)}</Splatno>
      <VarSymbol>${esc(skrat(vsVystavenej(invoice), 20))}</VarSymbol>${
        String(inv.constant_symbol ?? "").trim()
          ? `\n      <KonstSym>${esc(String(inv.constant_symbol).trim().slice(0, 4))}</KonstSym>`
          : ""
      }${
        String(inv.specific_symbol ?? "").trim()
          ? `\n      <SpecSymbol>${esc(String(inv.specific_symbol).trim().slice(0, 20))}</SpecSymbol>`
          : ""
      }${
        // Pôvodná faktúra pri dobropise a ťarchopise.
        String(inv._opravujeCislo ?? "").trim()
          ? `\n      <PuvDoklad>${esc(String(inv._opravujeCislo).trim().slice(0, 50))}</PuvDoklad>`
          : ""
      }${
        String(inv.order_number ?? "").trim()
          ? `\n      <CObjednavk>${esc(String(inv.order_number).trim().slice(0, 50))}</CObjednavk>`
          : ""
      }
      <Druh>${inv.type === "proforma" ? "L" : inv.type === "advance_payment" ? "D" : "N"}</Druh>
      <Dobropis>${invoice.type === "credit_note" ? 1 : 0}</Dobropis>
      ${nizsia != null ? `<SazbaDPH1>${nizsia}</SazbaDPH1>` : ""}
      ${vyssia != null ? `<SazbaDPH2>${vyssia}</SazbaDPH2>` : ""}
      ${souhrn(naDomacu, "      ")}
      <Celkem>${fixed2(naDomacu(celkom))}</Celkem>${valuty}
      <DodOdb>
        <ObchNazev>${esc(invoice.customer_name)}</ObchNazev>
        <Adresa>
          <Ulice>${esc(skrat(invoice.customer_street, 50))}</Ulice>
          <Misto>${esc(skrat(invoice.customer_city, 40))}</Misto>
          <PSC>${esc(skrat(invoice.customer_zip, 10))}</PSC>${
            // „Slovensko" namiesto kódu by Money odmietlo (KodStatu má presne 2 znaky).
            kodStatu(invoice.customer_country ?? "SK")
              ? `\n          <KodStatu>${kodStatu(invoice.customer_country ?? "SK")}</KodStatu>`
              : ""
          }
        </Adresa>
        <ICO>${esc(icoPreMoney(invoice.customer_ico))}</ICO>
        <DIC>${esc(skrat(invoice.customer_ic_dph || invoice.customer_dic, 20))}</DIC>
        <EMail>${esc(skrat(invoice.customer_email, 50))}</EMail>
      </DodOdb>
      <SeznamPolozek>${polozky}
      </SeznamPolozek>
      <MojeFirma>
        <Nazev>${esc(company?.name ?? "")}</Nazev>
        <ICO>${esc(icoPreMoney(company?.ico))}</ICO>
        <DIC>${esc(skrat(company?.ic_dph || company?.dic, 20))}</DIC>
        <MenaKod>${esc(domaca)}</MenaKod>
      </MojeFirma>
    </FaktVyd>`);
  }

  const xml = `<?xml version="1.0" encoding="utf-8"?>
<MoneyData ICAgendy="${esc(company?.ico ?? "")}" JazykVerze="${krajinaDane(company?.country) === "CZ" ? "CZ" : "SK"}">
  <SeznamFaktVyd>${doklady.join("")}
  </SeznamFaktVyd>
</MoneyData>`;
  return { xml, preskocene };
}

/**
 * Dátumy prijatého dokladu pre Pohodu: dátum zápisu (`date` bez pevného
 * dátumu), dátum odpočtu (`dateTax`, CZ `dateKHDPH`, `dateKVDPH` interného
 * dokladu) a deň uplatnenia prijatého dobropisu (`dateApplicationVAT`).
 *
 * - Bez dátumu zaúčtovania z exportu: výslovný `datum_dph` dokladu, inak
 *   pravidlo firmy (`datumyPrijateho`).
 * - S dátumom zaúčtovania (Timotea 8. 12. 2026): ten deň ide do zápisu,
 *   odpočtu aj účtovného prípadu, aj keď má doklad vyplnený `datum_dph`
 *   (faktúra 179345519: DUZP 15. 10., zaúčtovaná 30. 11. — Pohoda dostala
 *   odpočet 15. 10.). Odpočet nikdy nepredbehne hranicu (DUZP a prijatie),
 *   dátum dodania a splatnosti ostávajú z dokladu.
 * - Samozdanenie (prenesenie, nadobudnutie): bez zmeny — odpočet ostáva na
 *   `datum_dph`, inak na dni dodania; dátum zaúčtovania ho neposúva.
 */
export function datumyOdpoctuPrijateho(
  d: DokladRow,
  ex: NastaveniaExportu,
  nastavenia: PohodaNastavenia | undefined,
): {
  /** Dátum zaúčtovania z exportu (len prijatý doklad), inak `null`. */
  pevny: string | null;
  datumZapisu: string;
  datumOdpoctu: string;
  datumUplatneniaDobropisu: string;
  /** Dátum zaúčtovania posunul odpočet (prijatý doklad, nie samozdanenie). */
  pevnyPreOdpocet: boolean;
} {
  // Prijatý doklad (nie daňový doklad k platbe, ktorý je náš vystavený).
  const prijatyDoklad = d?._typPohody !== "danovyDokladKPlatbe";
  const datumDph = String(d?._datumDph || d?.issue_date || "");
  const zamknutieZ = (den: unknown) =>
    nastavenia?.datumZauctovaniaPevny || datumZauctovania(den, nastavenia?.zamknuteDo);
  const pevny = pevnyDatumPrijateho(prijatyDoklad, nastavenia?.datumZauctovaniaPevny);
  const dorucenie = d?._datumDorucenia || d?.received_date || String(d?.created_at ?? "").slice(0, 10);
  /*
    Dátum zápisu podľa nastavenia firmy (Predkontácie → Export). Predvolené
    je dátum vystavenia. Daňového dokladu k platbe (náš vystavený) sa voľba
    netýka.
  */
  const datumZapisu =
    prijatyDoklad && ex.datumZapisu !== "vyhotovenie"
      ? datumyPrijateho({ vystavenie: d?.issue_date, dodanie: d?._datumDph, dorucenie }, ex).zapis ||
        String(d?.issue_date ?? "")
      : String(d?.issue_date ?? "");
  /*
    Hranica odpočtu prijatého dokladu: nikdy nie skôr než neskorší z DUZP
    a dátumu prijatia faktúry — ako výkazy DPH vo Fakteri (`denOdpoctu`).
    Samozdanenie ostáva na DUZP.
  */
  const zakladOdpoctu = prijatyDoklad
    ? datumyPrijateho(
        {
          vystavenie: d?.issue_date,
          dodanie: d?._datumDph,
          dorucenie,
          zauctovanie: zamknutieZ(datumZapisu),
          prijatie: d?._datumPrijatia,
          samozdanenie: Boolean(d?._samozdanenie),
        },
        ex,
      ).odpocet || datumDph
    : datumDph;
  // Výslovný dátum daňovej povinnosti z dokladu (`datum_dph`, 18. 11. 2026).
  const vyslovnyDph = /^\d{4}-\d{2}-\d{2}$/.test(String(d?._datumDphVyslovny ?? "").slice(0, 10))
    ? String(d?._datumDphVyslovny).slice(0, 10)
    : "";
  /*
    Dátum zaúčtovania zadaný pri exporte prebíja aj `datum_dph` — Pohoda ho
    dostane do zápisu, odpočtu aj účtovného prípadu a Faktero si doklad
    pri odovzdaní presunie do toho istého obdobia DPH (`datum_dph`).
    Samozdanenie (nález V4) a daňový doklad k platbe ostávajú bez zmeny.
  */
  const pevnyPreOdpocet = Boolean(pevny && prijatyDoklad && !d?._samozdanenie);
  const datumOdpoctu = pevnyPreOdpocet
    ? (pevny as string) >= zakladOdpoctu
      ? (pevny as string)
      : zakladOdpoctu
    : vyslovnyDph || zakladOdpoctu;
  // Prijatý dobropis: deň uplatnenia DPH (aj interných dokladov samozdanenia).
  const datumUplatneniaDobropisu = String(
    (pevnyPreOdpocet && datumOdpoctu === pevny ? pevny : "") ||
      vyslovnyDph ||
      d?._datumUplatnenia ||
      d?.issue_date ||
      "",
  );
  return { pevny, datumZapisu, datumOdpoctu, datumUplatneniaDobropisu, pevnyPreOdpocet };
}

/**
 * `datum_dph`, ktorý má prijatá faktúra dostať vo Fakteri pri odovzdaní do
 * Pohody s dátumom zaúčtovania — ten istý deň ako `dateTax` (dobropis
 * `dateApplicationVAT`), aby výkazy DPH Faktera sedeli s Pohodou. `null` =
 * nič sa nemení (bez dátumu zaúčtovania, samozdanenie, zálohová faktúra,
 * dátum už sedí).
 */
export function datumDphPoOdovzdani(
  d: DokladRow,
  company: CompanyRow,
  nastavenia: PohodaNastavenia | undefined,
): string | null {
  // Bloček `datum_dph` nemá; daňový doklad k platbe a zálohová faktúra sa nepresúvajú.
  const typ = d?._typPohody;
  if (!typ || typ === "danovyDokladKPlatbe" || typ === TYP_POHODY_PRIJATY_DANOVY || d?._zalohova) return null;
  const r = datumyOdpoctuPrijateho(d, exportFirmy(company, nastavenia), nastavenia);
  if (!r.pevnyPreOdpocet) return null;
  const novy = d._typPohody === "receivedCreditNotice" ? r.datumUplatneniaDobropisu : r.datumOdpoctu;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(novy)) return null;
  return String(d?._datumDphVyslovny ?? "").slice(0, 10) === novy ? null : novy;
}

/**
 * Pevný dátum zaúčtovania z okna exportu pre prijatý doklad — ten istý deň
 * ide do dátumu zápisu, odpočtu aj účtovania. Pre vystavený doklad (daňový
 * doklad k platbe) a neplatný dátum `null`: tam ostáva len `dateAccounting`.
 */
export function pevnyDatumPrijateho(prijatyDoklad: boolean, datum: unknown): string | null {
  const d = String(datum ?? "").trim();
  return prijatyDoklad && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : null;
}

/**
 * Položky bločku pre Pohodu v tvare položiek prijatej faktúry: základ, daň
 * a jednotková cena bez DPH, ktoré po sadzbách sedia s rozpisom DPH dokladu
 * na cent. Riadok zaokrúhlenia z bločku sa vynechá (zaokrúhlenie nesie súhrn
 * alebo vlastná položka). Položka bez vlastného kódu dostane predkontáciu
 * a členenie DPH dokladu — Pohoda ich do položiek z hlavičky sama nedoplní.
 * Keď položky s rozpisom nesedia, vráti prázdne pole a doklad ide súhrnom.
 */
export function polozkyBlockuPrePohodu(
  d: any,
  rozpis: RozpisDph[],
  predkontacia: string | null,
  clenenie: string | null,
): PolozkaPrijatej[] {
  const jedinaSadzba = rozpis.length === 1 ? Number(rozpis[0].sadzba) : null;
  const items = (Array.isArray(d?.items) ? d.items : [])
    .filter((x: any) => String(x?.name ?? "").trim() && !jePolozkaZaokruhlenia(x) && !/^\s*zaokr[uú]hl/i.test(String(x.name)))
    .map((x: any) =>
      // Bloček s jedinou sadzbou: položka bez sadzby má sadzbu dokladu.
      (x?.vat_rate === null || x?.vat_rate === undefined || x?.vat_rate === "") && jedinaSadzba !== null
        ? { ...x, vat_rate: jedinaSadzba }
        : x,
    );
  if (!items.length || !rozpis.length) return [];
  const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
  const zaklad = r2(rozpis.reduce((a, x) => a + Number(x.zaklad ?? 0), 0));
  const dph = r2(rozpis.reduce((a, x) => a + Number(x.dph ?? 0), 0));
  const polozky = polozkyPrijatej({
    items,
    amount_without_vat: zaklad,
    vat_amount: dph,
    amount_total: r2(zaklad + dph),
  });
  if (!polozky?.length) return [];
  // Po sadzbách musia sedieť s rozpisom — inak by Pohoda zaúčtovala inú daň.
  const sadzby = new Set([...rozpis.map((x) => Number(x.sadzba)), ...polozky.map((x) => x.sadzba)]);
  for (const s of sadzby) {
    const r = rozpis.filter((x) => Number(x.sadzba) === s);
    const p = polozky.filter((x) => x.sadzba === s);
    if (
      Math.abs(r.reduce((a, x) => a + Number(x.zaklad ?? 0), 0) - p.reduce((a, x) => a + x.zaklad, 0)) > 0.005 ||
      Math.abs(r.reduce((a, x) => a + Number(x.dph ?? 0), 0) - p.reduce((a, x) => a + x.dph, 0)) > 0.005
    )
      return [];
  }
  return polozky.map((x) => ({
    ...x,
    predkontacia: x.predkontacia || predkontacia,
    clenenie: x.clenenie || clenenie,
  }));
}

/**
 * Predkontácia, členenie DPH a KV na položke hotovostného bločku — Pohoda
 * si ich z hlavičky dokladu s položkami nevezme (pozri `blocek-pohoda.ts`).
 */
function kodyPolozkyBlockuXml(
  p: string,
  polozka: any,
  predkontacia: string | null | undefined,
  clenenie: string | null | undefined,
  kv: string,
): string {
  const k = kodyPolozkyBlocku({ polozka, predkontacia, clenenie, kv });
  return (
    (k.predkontacia ? `\n          <${p}:accounting><typ:ids>${esc(k.predkontacia)}</typ:ids></${p}:accounting>` : "") +
    (k.clenenie ? `\n          <${p}:classificationVAT><typ:ids>${esc(k.clenenie)}</typ:ids></${p}:classificationVAT>` : "") +
    (k.kv ? `\n          <${p}:classificationKVDPH><typ:ids>${esc(k.kv)}</typ:ids></${p}:classificationKVDPH>` : "")
  );
}

/* ───────────────────────── Objednávky (ord:order) ───────────────────────── */

/**
 * Objednávka pre export do Pohody — prijatá od odberateľa (`receivedOrder`,
 * agenda Prijaté objednávky) alebo vydaná dodávateľovi (`issuedOrder`,
 * Vydané objednávky). Ceny položiek sú bez DPH (`unit_price`).
 */
export type ObjednavkaPrePohodu = {
  druh: "prijata" | "vydana";
  objednavka: Record<string, any>;
  /** Položky; `sku` je kód skladovej karty (ak má položka kartu). */
  polozky: Record<string, any>[];
  /** Karta partnera z adresára (odberateľ / dodávateľ). */
  partner?: Record<string, any> | null;
};

/** Predpona položky dávky — Pohoda podľa nej (s id balíka) odmietne druhý import. */
export function idObjednavkyPohody(druh: "prijata" | "vydana", id: unknown): string {
  return `${druh === "prijata" ? "OP" : "OV"}-${String(id ?? "")}`.slice(0, 64);
}

/**
 * Položky dávky pre objednávky.
 *
 * Položka so skladovou kartou ide ako zásoba (`stockItem`), keď má firma
 * v Pohode nastavený sklad (`nastavenia.sklad`): karty, ktoré Faktero do
 * Pohody posiela (`skladKartyZFaktera`), sa nájdu podľa `extId`, inak podľa
 * kódu zásoby (`sku`). Karta bez kódu, ktorú Faktero neposiela, ani položka
 * bez karty ide ako textová položka (kód zásoby len v `code`).
 * Sumy a sadzby DPH ako pri faktúre: priehradka podľa krajiny firmy a dňa
 * objednávky, sumy riadkov zaokrúhlené na centy, súhrn zo súčtu riadkov.
 */
export function polozkyObjednavok(opts: {
  company: CompanyRow;
  objednavky: ObjednavkaPrePohodu[];
  nastavenia?: PohodaNastavenia;
  /** Skladové karty idú do Pohody z Faktera (`pohoda_posielat_sklad`) — odkaz cez extId. */
  skladKartyZFaktera?: boolean;
}): string {
  const { company, nastavenia } = opts;
  const ex = exportFirmy(company, nastavenia);
  const sklad = String(nastavenia?.sklad ?? "").trim();
  const domaca = domacaMenaFirmy(company);
  const na2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

  return opts.objednavky
    .map(({ druh, objednavka: o, polozky, partner }) => {
      const p = partner ?? {};
      const den = String(o.order_date ?? "");
      const tab = sadzbyKuDnu(den, krajinaDane(company?.country));
      const mena = String(o.currency ?? domaca).toUpperCase() || domaca;
      const cudzia = mena !== domaca;
      const menaBlok = cudzia ? "foreignCurrency" : "homeCurrency";

      const riadky = [...(polozky ?? [])]
        .sort((a, b) => Number(a?.position ?? 0) - Number(b?.position ?? 0))
        .map((it) => {
          const zaklad = na2(Number(it?.quantity ?? 0) * Number(it?.unit_price ?? 0));
          const dph = na2((zaklad * Number(it?.vat_rate ?? 0)) / 100);
          return { it, kod: kodSadzby(Number(it?.vat_rate ?? 0), tab), zaklad, dph };
        });

      const polozkyXml = riadky
        .map(({ it, kod, zaklad, dph }) => {
          const sku = skrat(it?.sku, 64);
          const kartou = Boolean(sklad && it?.stock_item_id && (opts.skladKartyZFaktera || sku));
          const zasoba = kartou
            ? `
          <ord:stockItem>
            <typ:store><typ:ids>${esc(sklad)}</typ:ids></typ:store>
            <typ:stockItem>${
              opts.skladKartyZFaktera
                ? extId("typ", it.stock_item_id, "              ")
                : `\n              <typ:ids>${esc(sku)}</typ:ids>`
            }
            </typ:stockItem>
          </ord:stockItem>`
            : "";
          return `
        <ord:orderItem>
          <ord:text>${esc(skrat(it?.name, 90) || "Položka")}</ord:text>
          <ord:quantity>${mnozstvoPohody(Number(it?.quantity ?? 0))}</ord:quantity>${el(
            "ord:unit",
            skrat(it?.unit ?? "ks", 10),
            "          ",
          )}
          <ord:payVAT>false</ord:payVAT>
          <ord:rateVAT>${kod}</ord:rateVAT>
          <ord:${menaBlok}>${elSuma("typ:unitPrice", it?.unit_price, "            ")}${elSuma(
            "typ:price",
            zaklad,
            "            ",
          )}${elSuma("typ:priceVAT", dph, "            ")}${elSuma("typ:priceSum", na2(zaklad + dph), "            ")}
          </ord:${menaBlok}>${el("ord:note", skrat(it?.description, 90), "          ")}${
            kartou ? "" : el("ord:code", sku, "          ")
          }${zasoba}
        </ord:orderItem>`;
        })
        .join("");

      const kosik = (pr: Priehradka) => riadky.filter((r) => priehradka(r.kod) === pr);
      const zakl = (arr: typeof riadky) => arr.reduce((a, r) => a + r.zaklad, 0);
      const dan = (arr: typeof riadky) => arr.reduce((a, r) => a + r.dph, 0);
      const spolu = na2(zakl(riadky) + dan(riadky));

      const adresa = [
        el("typ:company", skrat(o.customer_name || o.supplier_name || p.name, 96), "            "),
        el("typ:street", skrat(p.street, 64), "            "),
        el("typ:city", skrat(p.city, 45), "            "),
        el("typ:zip", skrat(p.zip, 15), "            "),
        kodStatu(p.country) ? `\n            <typ:country><typ:ids>${kodStatu(p.country)}</typ:ids></typ:country>` : "",
        el(
          "typ:ico",
          skrat(
            icoPrePohodu(o.customer_ico || p.ico, o.customer_name || o.supplier_name || p.name, p.country, (company as any)?.pohoda_ico_z_mena),
            15,
          ),
          "            ",
        ),
        el("typ:dic", skrat(p.dic, 18), "            "),
        el("typ:icDph", skrat(p.ic_dph, 18), "            "),
        el("typ:email", skrat(o.customer_email || p.email, 98), "            "),
      ].join("");
      const partnerId = druh === "prijata" ? o.customer_id : o.supplier_id;
      const partnerXml = adresa
        ? `
        <ord:partnerIdentity>${extIdPartnera(ex, nastavenia, partnerId)}
          ${zaciatokAdresyPartnera(adresa)}${adresa}
          </typ:address>
        </ord:partnerIdentity>`
        : "";

      const termin = druh === "prijata" ? o.requested_date : o.expected_date;
      const text =
        druh === "prijata"
          ? `Prijatá objednávka ${o.order_number ?? ""}${o.customer_order_number ? ` (obj. odberateľa ${o.customer_order_number})` : ""}`
          : `Objednávka ${o.order_number ?? ""}`;

      return `
  <dat:dataPackItem id="${esc(idObjednavkyPohody(druh, o.id))}" version="2.0">
    <ord:order version="2.0">
      <ord:orderHeader>
        <ord:orderType>${druh === "prijata" ? "receivedOrder" : "issuedOrder"}</ord:orderType>
        <ord:number><typ:numberRequested>${esc(skrat(o.order_number, 32))}</typ:numberRequested></ord:number>${
          druh === "prijata" ? el("ord:numberOrder", skrat(o.customer_order_number, 32), "        ") : ""
        }
        <ord:date>${esc(den)}</ord:date>${el("ord:dateDelivery", termin, "        ")}
        <ord:text>${esc(skrat(text.trim(), 240))}</ord:text>${partnerXml}${el("ord:note", o.note, "        ")}
      </ord:orderHeader>
      <ord:orderDetail>${polozkyXml}
      </ord:orderDetail>
      <ord:orderSummary>
        <ord:roundingDocument>none</ord:roundingDocument>
        <ord:roundingVAT>none</ord:roundingVAT>${
          cudzia
            ? `
        <ord:foreignCurrency>
          <typ:currency><typ:ids>${esc(mena)}</typ:ids></typ:currency>
          <typ:priceSum>${fixed2(spolu)}</typ:priceSum>
        </ord:foreignCurrency>`
            : `
        <ord:homeCurrency>${elSuma("typ:priceNone", zakl(kosik("none")), "          ")}${elSuma(
              "typ:priceLow",
              zakl(kosik("low")),
              "          ",
            )}${elSuma("typ:priceLowVAT", dan(kosik("low")), "          ")}${elSuma(
              "typ:priceHigh",
              zakl(kosik("high")),
              "          ",
            )}${elSuma("typ:priceHighVAT", dan(kosik("high")), "          ")}${elSuma(
              "typ:price3",
              zakl(kosik("third")),
              "          ",
            )}${elSuma("typ:price3VAT", dan(kosik("third")), "          ")}
        </ord:homeCurrency>`
        }
      </ord:orderSummary>
    </ord:order>
  </dat:dataPackItem>`;
    })
    .join("");
}

/** Objednávky samostatne — ručný import (Súbor → Dátová komunikácia → XML import). */
export function buildPohodaOrdersXml(opts: {
  company: CompanyRow;
  objednavky: ObjednavkaPrePohodu[];
  nastavenia?: PohodaNastavenia;
  skladKartyZFaktera?: boolean;
}): string {
  const prijate = opts.objednavky.every((o) => o.druh === "prijata");
  const vydane = opts.objednavky.every((o) => o.druh === "vydana");
  return obalka({
    nastavenia: opts.nastavenia,
    ico: opts.company?.ico,
    note: prijate ? "Prijaté objednávky z Faktero" : vydane ? "Vydané objednávky z Faktero" : "Objednávky z Faktero",
    prefixy: ["ord"],
    entries: polozkyObjednavok(opts),
  });
}
