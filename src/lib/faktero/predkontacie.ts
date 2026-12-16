/*
  Číselník predkontácií a členení DPH — ako v Doklado.

  Kódy patria Pohode účtovníčky: Faktero ich nevymýšľa, len si ich pamätá,
  aby sa dali vyberať (s popisom) namiesto písania naslepo. Naplní sa troma
  cestami — konektorom, XML súborom z Pohody alebo tabuľkou — a dá sa aj
  ručne doplniť.

  Čisté funkcie bez databázy, aby sa dali skúšať.
*/

import { bezZakazanychXml } from "@/lib/bezpecny-text";
export type DruhCiselnika =
  | "predkontacia"
  | "clenenie_dph"
  | "stredisko"
  | "cinnost"
  | "ciselny_rad"
  | "pokladna"
  | "zakazka"
  | "bankovy_ucet"
  /** Členenie kontrolného výkazu DPH z Pohody (A1, A2CN, B1-0 …) — Pohoda ho nevyexportuje, berie sa z obrázka. */
  | "kv_clenenie";

/** Druhy číselníka v poradí záložiek, s názvom pre ľudí. */
export const DRUHY_CISELNIKA: { kod: DruhCiselnika; nazov: string; jednotne: string }[] = [
  { kod: "predkontacia", nazov: "Predkontácie", jednotne: "predkontáciu" },
  { kod: "clenenie_dph", nazov: "Členenie DPH", jednotne: "členenie" },
  { kod: "stredisko", nazov: "Strediská", jednotne: "stredisko" },
  { kod: "cinnost", nazov: "Činnosti", jednotne: "činnosť" },
  { kod: "ciselny_rad", nazov: "Číselné rady", jednotne: "číselný rad" },
  { kod: "pokladna", nazov: "Pokladne", jednotne: "pokladňu" },
  { kod: "zakazka", nazov: "Zákazky", jednotne: "zákazku" },
  { kod: "bankovy_ucet", nazov: "Bankové účty", jednotne: "bankový účet" },
  { kod: "kv_clenenie", nazov: "Členenie KV DPH", jednotne: "členenie KV" },
];

export type ZaznamCiselnika = {
  druh: DruhCiselnika;
  kod: string;
  popis: string | null;
  /** Agenda Pohody (`receivedInvoice`…) alebo typ členenia; prázdne = všade. */
  agenda: string;
  ucet_md: string | null;
  ucet_d: string | null;
  pohoda_id: string | null;
  aktivne: boolean;
};

/** Agendy Pohody, ktoré sa v číselníku ukazujú — v poradí, ako ich pozná účtovníčka. */
export const AGENDY: { kod: string; nazov: string }[] = [
  { kod: "issuedInvoice", nazov: "Vydané faktúry" },
  { kod: "issuedAdvanceInvoice", nazov: "Vydané zálohové faktúry" },
  { kod: "receivedInvoice", nazov: "Prijaté faktúry" },
  { kod: "receivedAdvanceInvoice", nazov: "Prijaté zálohové faktúry" },
  { kod: "cashPaid", nazov: "Pokladňa — výdaj" },
  { kod: "cashReceived", nazov: "Pokladňa — príjem" },
  { kod: "bankIssued", nazov: "Banka — výdaj" },
  { kod: "bankReceived", nazov: "Banka — príjem" },
  { kod: "internalDocument", nazov: "Interné doklady" },
  { kod: "claim", nazov: "Ostatné pohľadávky" },
  { kod: "commitment", nazov: "Ostatné záväzky" },
];

export function nazovAgendy(kod: string | null | undefined): string {
  const k = String(kod ?? "").trim();
  if (!k) return "všetky";
  return AGENDY.find((a) => a.kod === k)?.nazov ?? k;
}

/**
 * Predvolené kódy podľa druhu dokladu — stĺpce na `companies`.
 *
 * `agendy` hovorí, ktoré predkontácie sa pri výbere ponúknu prvé: bloček ide do
 * Pohody ako prijatý doklad, ale účtovníčka ho môže chcieť viesť cez pokladňu.
 */
export const PREDVOLENE: {
  kluc: string;
  nazov: string;
  predkontacia: string;
  clenenie?: string;
  /** Stĺpec predvoleného členenia KV DPH (kv-clenenie.ts → KV_PREDVOLENE). */
  kv?: string;
  agendy: string[];
  /** Členenie DPH sa ponúkne pre prijaté či vydané plnenia. */
  smer: "vstup" | "vystup";
}[] = [
  {
    kluc: "faktura",
    nazov: "Vydaná faktúra",
    predkontacia: "pohoda_predkontacia",
    clenenie: "pohoda_clenenie_dph",
    kv: "kv_clenenie_faktura",
    agendy: ["issuedInvoice"],
    smer: "vystup",
  },
  {
    kluc: "pdp",
    nazov: "Vydaná faktúra — prenesenie daňovej povinnosti",
    predkontacia: "",
    clenenie: "pohoda_clenenie_dph_pdp",
    agendy: ["issuedInvoice"],
    smer: "vystup",
  },
  {
    kluc: "zaloha",
    /*
      Stĺpec slúži daňovému dokladu k prijatej platbe (`advance_payment`) —
      zálohová faktúra (proforma) sa neúčtuje. Do Pohody ide ako interný
      doklad (nastavenie exportu „ako vydané faktúry“ ako faktúra).
    */
    nazov: "Predkontácia – daňový doklad k platbe (záloha)",
    predkontacia: "pohoda_predkontacia_zaloha",
    agendy: ["internalDocument", "issuedInvoice"],
    smer: "vystup",
  },
  {
    kluc: "dobropis",
    nazov: "Dobropis",
    predkontacia: "pohoda_predkontacia_dobropis",
    agendy: ["issuedInvoice"],
    smer: "vystup",
  },
  {
    kluc: "prijata",
    nazov: "Prijatá faktúra",
    predkontacia: "pohoda_predkontacia_prijata",
    clenenie: "pohoda_clenenie_dph_prijata",
    kv: "kv_clenenie_prijata",
    agendy: ["receivedInvoice"],
    smer: "vstup",
  },
  {
    kluc: "prijata_pdp",
    nazov: "Prijatá faktúra — prenesenie daňovej povinnosti",
    predkontacia: "",
    clenenie: "pohoda_clenenie_dph_prijata_pdp",
    agendy: ["receivedInvoice"],
    smer: "vstup",
  },
  /*
    Samozdanenie prijatej faktúry (prenesenie § 69 ods. 12, služba zo
    zahraničia § 69 ods. 3, tovar z EÚ): faktúra ide do Pohody bez DPH a daň
    sa prizná a odpočíta dvoma internými dokladmi — každý s vlastnou
    predkontáciou (napr. aInt / bInt). Členenie DPH a KV dávajú doklady samy
    (DDsluz/DDsl§69/DDnadEU, PDsluz/PDnadEU, KV B1).
  */
  {
    kluc: "samozdanenie_dan",
    nazov: "Samozdanenie — interný doklad Priznanie DPH",
    predkontacia: "pohoda_predkontacia_samozdanenie_dan",
    agendy: ["internalDocument"],
    smer: "vstup",
  },
  {
    kluc: "samozdanenie_odpocet",
    nazov: "Samozdanenie — interný doklad Odpočet DPH",
    predkontacia: "pohoda_predkontacia_samozdanenie_odpocet",
    agendy: ["internalDocument"],
    smer: "vstup",
  },
  {
    kluc: "doklady",
    nazov: "Bloček a výdavkový doklad",
    predkontacia: "pohoda_predkontacia_doklady",
    clenenie: "pohoda_clenenie_dph_doklady",
    kv: "kv_clenenie_doklady",
    // Bloček kartou ide do Ostatných záväzkov, hotovosť do pokladne, prevod ako prijatá faktúra.
    agendy: ["receivedInvoice", "cashPaid", "commitment", "internalDocument"],
    smer: "vstup",
  },
  {
    kluc: "pokladna",
    nazov: "Pokladničný doklad",
    predkontacia: "pohoda_predkontacia_pokladna",
    agendy: ["cashPaid", "cashReceived"],
    smer: "vstup",
  },
  {
    kluc: "banka",
    nazov: "Bankový doklad",
    predkontacia: "pohoda_predkontacia_banka",
    agendy: ["bankIssued", "bankReceived"],
    smer: "vstup",
  },
];

/**
 * Zaokrúhlenie zvlášť pre kladný a záporný rozdiel (napr. 548100 / 648100)
 * s členením DPH a KV. Spoločné `pohoda_predkontacia_zaokruhlenie` ostáva
 * predvolené, keď konkrétne nie je vyplnené.
 */
export const STLPCE_ZAOKRUHLENIA = [
  "pohoda_predkontacia_zaokruhlenie_plus",
  "pohoda_predkontacia_zaokruhlenie_minus",
  "pohoda_clenenie_dph_zaokruhlenie_plus",
  "pohoda_clenenie_dph_zaokruhlenie_minus",
  "kv_clenenie_zaokruhlenie_plus",
  "kv_clenenie_zaokruhlenie_minus",
] as const;

export type KodyZaokruhlenia = { predkontacia: string | null; clenenie: string | null; kv: string | null };

/** Kódy pre položku zaokrúhlenia podľa znamienka rozdielu (kladný = doklad je vyšší než položky). */
export function kodyZaokruhlenia(
  firma: Record<string, unknown> | null | undefined,
  rozdiel: number,
): KodyZaokruhlenia {
  const t = (v: unknown) => String(v ?? "").trim() || null;
  const z = rozdiel < 0 ? "minus" : "plus";
  return {
    predkontacia: t(firma?.[`pohoda_predkontacia_zaokruhlenie_${z}`]) ?? t(firma?.pohoda_predkontacia_zaokruhlenie),
    clenenie: t(firma?.[`pohoda_clenenie_dph_zaokruhlenie_${z}`]),
    kv: t(firma?.[`kv_clenenie_zaokruhlenie_${z}`]),
  };
}

/** Stĺpce na `companies`, ktoré stránka predkontácií ukladá. */
export const STLPCE_PREDVOLENYCH = [
  ...PREDVOLENE.flatMap((p) =>
    [p.predkontacia, p.clenenie, p.kv].filter((x): x is string => !!x),
  ),
  // Hlavička rozúčtovaného dokladu v Pohode (prázdne = kód prvej položky, CZ „Rozúčtovat“).
  "pohoda_predkontacia_rozuctovat",
  // Číselné rady Pohody (predpony) a predvolené stredisko.
  "pohoda_rad_prijate",
  "pohoda_rad_doklady",
  "pohoda_rad_pokladna",
  "pohoda_rad_interne",
  "pohoda_rad_samozdanenie",
  "pohoda_stredisko",
  ...STLPCE_ZAOKRUHLENIA,
];

/** Predvolené číselné rady Pohody — stĺpec na firme a pre ktorú agendu. */
export const RADY_POHODY: { stlpec: string; nazov: string; agenda: string }[] = [
  { stlpec: "pohoda_rad_prijate", nazov: "Prijaté faktúry", agenda: "prijate_faktury" },
  { stlpec: "pohoda_rad_doklady", nazov: "Bločky ako prijaté faktúry", agenda: "prijate_faktury" },
  { stlpec: "pohoda_rad_pokladna", nazov: "Pokladňa (hotovostné bločky)", agenda: "pokladna" },
  {
    stlpec: "pohoda_rad_interne",
    nazov: "Interné doklady (bločky kartou)",
    agenda: "interni_doklady",
  },
  {
    stlpec: "pohoda_rad_samozdanenie",
    nazov: "Interné doklady samozdanenia (Priznanie a Odpočet DPH)",
    agenda: "interni_doklady",
  },
];

/* ---------------------------------------------------------------- Pohoda */

/** Identifikátory položiek žiadosti — odpoveď sa podľa nich nemýli s dokladmi. */
export const ID_CISELNIKOV = [
  "CIS-PREDKONTACIE",
  "CIS-PREDKONTACIE-JU",
  "CIS-CLENENIE",
  "CIS-STREDISKA",
  "CIS-CINNOSTI",
  "CIS-RADY",
] as const;

export function jeIdCiselnika(id: string | null | undefined): boolean {
  return String(id ?? "").startsWith("CIS-");
}

/**
 * Položky dávky, ktorými sa Pohoda pýta na svoje predkontácie a členenia.
 *
 * Podvojné aj jednoduché účtovníctvo naraz — Pohoda odpovie na to, ktoré
 * firma vedie, a na druhé vráti chybu „nepoužíva sa pri zvolenom type
 * účtovníctva“. Overené proti list.xsd aj naostro (POHODA SK 14404.8,
 * 15. 11. 2026): predkontácie, strediská a činnosti Pohoda prijme len vo
 * verzii 1.1 — s 2.0 odpovie „Podporované verzie: 1.0, 1.1“ a nevráti nič.
 */
export function polozkyZiadosti(odsadenie = "  "): string {
  const o = odsadenie;
  return `
${o}<dat:dataPackItem id="CIS-PREDKONTACIE" version="2.0">
${o}  <lst:listAccountingDoubleEntryRequest version="1.1"/>
${o}</dat:dataPackItem>
${o}<dat:dataPackItem id="CIS-PREDKONTACIE-JU" version="2.0">
${o}  <lst:listAccountingSingleEntryRequest version="1.1"/>
${o}</dat:dataPackItem>
${o}<dat:dataPackItem id="CIS-CLENENIE" version="2.0">
${o}  <lst:listClassificationVATRequest version="2.0" classificationVATVersion="2.0">
${o}    <lst:requestClassificationVAT/>
${o}  </lst:listClassificationVATRequest>
${o}</dat:dataPackItem>
${o}<dat:dataPackItem id="CIS-STREDISKA" version="2.0">
${o}  <lst:listCentreRequest version="1.1"/>
${o}</dat:dataPackItem>
${o}<dat:dataPackItem id="CIS-CINNOSTI" version="2.0">
${o}  <lst:listActivityRequest version="1.1"/>
${o}</dat:dataPackItem>
${o}<dat:dataPackItem id="CIS-RADY" version="2.0">
${o}  <lst:listNumericalSeriesRequest version="2.0" numericalSeriesVersion="2.0">
${o}    <lst:requestNumericalSeries/>
${o}  </lst:listNumericalSeriesRequest>
${o}</dat:dataPackItem>
${o}<dat:dataPackItem id="CIS-BANKOVE-UCTY" version="2.0">
${o}  <lst:listBankAccountRequest version="2.0" bankAccountVersion="2.0">
${o}    <lst:requestBankAccount/>
${o}  </lst:listBankAccountRequest>
${o}</dat:dataPackItem>
${o}<dat:dataPackItem id="CIS-ZAKAZKY" version="2.0">
${o}  <lCon:listContractRequest xmlns:lCon="http://www.stormware.cz/schema/version_2/list_contract.xsd" version="2.0" contractVersion="2.0">
${o}    <lCon:requestContract/>
${o}  </lCon:listContractRequest>
${o}</dat:dataPackItem>`;
}

const xmlEsc = (s: string) =>
  bezZakazanychXml(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const LST = 'xmlns:lst="http://www.stormware.cz/schema/version_2/list.xsd"';

/** Samostatný súbor na ručný import do Pohody (Súbor → Dátová komunikácia → XML import). */
export function ziadostCiselnikov(ico: string | null | undefined): string {
  return `<?xml version="1.0" encoding="utf-8"?>
<dat:dataPack id="FAKTERO-CISELNIKY" ico="${xmlEsc(String(ico ?? ""))}" application="Faktero" version="2.0" note="Predkontácie a členenia DPH pre Faktero"
  xmlns:dat="http://www.stormware.cz/schema/version_2/data.xsd"
  ${LST}
  xmlns:typ="http://www.stormware.cz/schema/version_2/type.xsd">${polozkyZiadosti()}
</dat:dataPack>
`;
}

/**
 * Pridá žiadosť do hotovej dávky konektora. Prázdna dávka (`""`) dostane
 * vlastnú obálku — konektor sa vtedy pýta len na číselníky.
 */
export function pridajZiadost(xml: string, ico: string | null | undefined): string {
  if (!xml.trim()) return ziadostCiselnikov(ico);
  let s = xml;
  if (!s.includes(LST)) s = s.replace(/(<dat:dataPack\b[^>]*?)(>)/, `$1\n  ${LST}$2`);
  return s.replace(/<\/dat:dataPack>\s*$/, `${polozkyZiadosti()}\n</dat:dataPack>\n`);
}

function odEsc(s: string): string {
  return s
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&amp;/g, "&");
}

function atributy(znacka: string): Record<string, string> {
  const out: Record<string, string> = {};
  const re = /([A-Za-z_][\w.-]*)\s*=\s*("([^"]*)"|'([^']*)')/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(znacka))) out[m[1]] = odEsc(m[3] ?? m[4] ?? "");
  return out;
}

function prvok(xml: string, nazov: string): string | null {
  const m = new RegExp(
    `<(?:[\\w.-]+:)?${nazov}\\b[^>]*>([\\s\\S]*?)</(?:[\\w.-]+:)?${nazov}>`,
    "i",
  ).exec(xml);
  if (!m) return null;
  const t = odEsc(
    m[1]
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim(),
  );
  return t || null;
}

const orez = (s: string | null | undefined, n: number) => {
  const t = String(s ?? "").trim();
  return t ? t.slice(0, n) : null;
};

/**
 * Predkontácie a členenia z odpovede Pohody (`responsePack`).
 *
 * Podvojné: `itemAccounting` s `code`, `accounting` (text), `agenda`, `debit`,
 * `credit`. Jednoduché: bez účtov, s `accountingType`. Členenie DPH je celý
 * záznam `classificationVAT` so skratkou, názvom a typom; neplatné k dnešku sa
 * uložia ako neaktívne, nech ich výber neponúka.
 */
export function rozoberCiselnikyPohody(xml: string, dnes = new Date()): ZaznamCiselnika[] {
  const out: ZaznamCiselnika[] = [];
  const den = dnes.toISOString().slice(0, 10);

  const reItem = /<(?:[\w.-]+:)?itemAccounting\b([^>]*?)\/?>/gi;
  let m: RegExpExecArray | null;
  while ((m = reItem.exec(xml))) {
    const a = atributy(m[1]);
    const kod = orez(a.code, 30);
    if (!kod) continue;
    out.push({
      druh: "predkontacia",
      kod,
      popis: orez(a.accounting, 200),
      agenda: orez(a.agenda, 40) ?? "",
      ucet_md: orez(a.debit, 20),
      ucet_d: orez(a.credit, 20),
      pohoda_id: orez(a.id, 20),
      aktivne: true,
    });
  }

  const reVat =
    /<(?:[\w.-]+:)?classificationVAT\b[^>]*>([\s\S]*?)<\/(?:[\w.-]+:)?classificationVAT>/gi;
  while ((m = reVat.exec(xml))) {
    const telo = m[1];
    const hlavicka =
      /<(?:[\w.-]+:)?classificationVATHeader\b[^>]*>([\s\S]*?)<\/(?:[\w.-]+:)?classificationVATHeader>/i.exec(
        telo,
      )?.[1] ?? telo;
    const kod = orez(prvok(hlavicka, "code"), 30);
    if (!kod) continue;
    const platiDo = prvok(hlavicka, "validTill");
    const platiOd = prvok(hlavicka, "validFrom");
    const ponuka = prvok(hlavicka, "offer");
    const aktivne =
      (!platiDo || platiDo >= den) && (!platiOd || platiOd <= den) && ponuka !== "false";
    out.push({
      druh: "clenenie_dph",
      kod,
      popis: orez(prvok(hlavicka, "name"), 200),
      agenda: orez(prvok(hlavicka, "VATType"), 40) ?? "",
      ucet_md: null,
      ucet_d: null,
      pohoda_id: orez(prvok(hlavicka, "id"), 20),
      aktivne,
    });
  }
  /*
    Strediská a činnosti: `itemCentre` / `itemActivity` s atribútmi code a
    name. Číselné rady: celý záznam `numericalSeries` s predponou, názvom,
    agendou a rokom — na doklad sa zadáva predpona.
  */
  const reMeno = /<(?:[\w.-]+:)?item(Centre|Activity)\b([^>]*?)\/?>/gi;
  while ((m = reMeno.exec(xml))) {
    const a = atributy(m[2]);
    const kod = orez(a.code, 30);
    if (!kod) continue;
    out.push({
      druh: m[1].toLowerCase() === "centre" ? "stredisko" : "cinnost",
      kod,
      popis: orez(a.name, 200),
      agenda: "",
      ucet_md: null,
      ucet_d: null,
      pohoda_id: orez(a.id, 20),
      aktivne: true,
    });
  }
  const reRad = /<(?:[\w.-]+:)?numericalSeries\b[^>]*>([\s\S]*?)<\/(?:[\w.-]+:)?numericalSeries>/gi;
  while ((m = reRad.exec(xml))) {
    const telo = m[1];
    const kod = orez(prvok(telo, "prefix"), 30);
    if (!kod) continue;
    const rok = prvok(telo, "year");
    const typ = prvok(telo, "typeOfDocument");
    out.push({
      druh: "ciselny_rad",
      kod,
      popis: orez([prvok(telo, "name"), rok].filter(Boolean).join(" · "), 200),
      agenda: orez([prvok(telo, "agenda"), typ].filter(Boolean).join(":"), 40) ?? "",
      ucet_md: null,
      ucet_d: null,
      pohoda_id: orez(prvok(telo, "id"), 20),
      aktivne: !rok || Number(rok) >= dnes.getFullYear() - 1,
    });
  }
  /*
    Zákazky: zoznam `itemContract` (code, name) alebo celé zákazky
    `contractDesc` s číslom a textom. Bankové účty: `bankAccountHeader`
    so skratkou (ids), ktorou sa účet zadáva na doklad, a IBAN-om.
  */
  const reZak = /<(?:[\w.-]+:)?itemContract\b([^>]*?)\/?>/gi;
  while ((m = reZak.exec(xml))) {
    const a = atributy(m[1]);
    const kod = orez(a.code, 30);
    if (!kod) continue;
    out.push({ druh: "zakazka", kod, popis: orez(a.name, 200), agenda: "", ucet_md: null, ucet_d: null, pohoda_id: orez(a.id, 20), aktivne: true });
  }
  const reZakDesc = /<(?:[\w.-]+:)?contractDesc\b[^>]*>([\s\S]*?)<\/(?:[\w.-]+:)?contractDesc>/gi;
  while ((m = reZakDesc.exec(xml))) {
    const telo = m[1];
    const cislo = /<(?:[\w.-]+:)?number\b[^>]*>([\s\S]*?)<\/(?:[\w.-]+:)?number>/i.exec(telo)?.[1] ?? "";
    const kod = orez(prvok(cislo, "numberRequested") || prvok(cislo, "ids") || cislo.replace(/<[^>]+>/g, "").trim(), 30);
    if (!kod) continue;
    out.push({ druh: "zakazka", kod, popis: orez(prvok(telo, "text"), 200), agenda: "", ucet_md: null, ucet_d: null, pohoda_id: orez(prvok(telo, "id"), 20), aktivne: true });
  }
  const reBka = /<(?:[\w.-]+:)?bankAccountHeader\b[^>]*>([\s\S]*?)<\/(?:[\w.-]+:)?bankAccountHeader>/gi;
  while ((m = reBka.exec(xml))) {
    const telo = m[1];
    const kod = orez(prvok(telo, "ids"), 30);
    if (!kod) continue;
    const ucet = prvok(telo, "IBAN") || [prvok(telo, "numberAccount"), prvok(telo, "codeBank")].filter(Boolean).join("/");
    out.push({
      druh: "bankovy_ucet",
      kod,
      popis: orez([ucet, prvok(telo, "nameBank"), prvok(telo, "currencyBankAccount")].filter(Boolean).join(" · "), 200),
      agenda: "",
      ucet_md: orez(prvok(telo, "analyticAccount"), 20),
      ucet_d: null,
      pohoda_id: orez(prvok(telo, "id"), 20),
      aktivne: prvok(telo, "cancelled") !== "true",
    });
  }
  return bezDuplicit(out);
}

/** Rovnaký kód v rovnakej agende len raz — posledný vyhráva, ako pri upserte. */
export function bezDuplicit(z: ZaznamCiselnika[]): ZaznamCiselnika[] {
  const m = new Map<string, ZaznamCiselnika>();
  for (const x of z) m.set(`${x.druh}|${x.kod}|${x.agenda}`, x);
  return [...m.values()];
}

/* --------------------------------------------------------------- tabuľka */

const bezDiakritiky = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

const STLPCE: Record<string, string[]> = {
  kod: ["kod", "skratka", "zkratka", "code", "predkontacia", "predkontace", "oznacenie"],
  popis: ["popis", "nazov", "nazev", "text", "name", "accounting", "poznamka"],
  agenda: ["agenda", "typ dokladu", "druh dokladu", "doklad"],
  ucet_md: ["md", "ma dat", "debit", "ucet md", "strana md"],
  ucet_d: ["d", "dal", "dati", "credit", "ucet d", "ucet dal", "strana d"],
  druh: ["druh", "ciselnik", "typ"],
};

/** Česko-slovenské názvy agend z tabuľky na kódy Pohody. */
function agendaZTextu(t: string): string {
  const s = bezDiakritiky(t);
  if (!s) return "";
  const priamo = AGENDY.find((a) => a.kod.toLowerCase() === s.replace(/\s/g, "").toLowerCase());
  if (priamo) return priamo.kod;
  const zal = /zaloh/.test(s);
  if (/prij|doslo|dosl/.test(s) && /fakt/.test(s))
    return zal ? "receivedAdvanceInvoice" : "receivedInvoice";
  if (/vyd|vyst/.test(s) && /fakt/.test(s)) return zal ? "issuedAdvanceInvoice" : "issuedInvoice";
  if (/poklad/.test(s)) return /prij/.test(s) ? "cashReceived" : "cashPaid";
  if (/bank/.test(s)) return /prij/.test(s) ? "bankReceived" : "bankIssued";
  if (/intern/.test(s)) return "internalDocument";
  if (/pohlad|pohled/.test(s)) return "claim";
  if (/zavaz|zavaz/.test(s)) return "commitment";
  return t.trim().slice(0, 40);
}

/**
 * Riadky tabuľky (CSV/XLSX už rozbité na bunky) na záznamy číselníka.
 *
 * Hlavička sa hľadá v prvých piatich riadkoch — export z Pohody aj ručne
 * písaná tabuľka mávajú nad ňou nadpis. Bez rozpoznaného stĺpca s kódom sa
 * nedá nič, a to sa povie.
 */
export function rozoberTabulku(
  riadky: unknown[][],
  predvolenyDruh: DruhCiselnika = "predkontacia",
): { zaznamy: ZaznamCiselnika[]; chyba: string | null } {
  const bunka = (v: unknown) => String(v ?? "").trim();
  let hlavicka = -1;
  let mapa: Record<string, number> = {};
  for (let i = 0; i < Math.min(riadky.length, 5); i++) {
    const nazvy = (riadky[i] ?? []).map((v) => bezDiakritiky(bunka(v)));
    const m: Record<string, number> = {};
    for (const [pole, mena] of Object.entries(STLPCE)) {
      const j = nazvy.findIndex((n) => mena.includes(n));
      if (j >= 0) m[pole] = j;
    }
    if (m.kod !== undefined) {
      hlavicka = i;
      mapa = m;
      break;
    }
  }
  if (hlavicka < 0) {
    return {
      zaznamy: [],
      chyba: "V tabuľke chýba stĺpec s kódom (Kód, Skratka alebo Predkontácia).",
    };
  }
  const out: ZaznamCiselnika[] = [];
  for (const r of riadky.slice(hlavicka + 1)) {
    const v = (pole: string) => (mapa[pole] === undefined ? "" : bunka(r?.[mapa[pole]]));
    const kod = v("kod").slice(0, 30);
    if (!kod) continue;
    const druh = druhZTextu(v("druh"), predvolenyDruh);
    out.push({
      druh,
      kod,
      popis: orez(v("popis"), 200),
      agenda: agendaZTextu(v("agenda")),
      ucet_md: orez(v("ucet_md"), 20),
      ucet_d: orez(v("ucet_d"), 20),
      pohoda_id: null,
      aktivne: true,
    });
  }
  return {
    zaznamy: bezDuplicit(out),
    chyba: out.length ? null : "Tabuľka nemá pod hlavičkou žiadny riadok s kódom.",
  };
}

/**
 * Druh číselníka zo stĺpca „Druh“ tabuľky (E-31). Predtým sa rozoznali len
 * predkontácie a členenia — strediská, činnosti, rady či pokladne skončili
 * ako predkontácie. Prázdny alebo neznámy text = `predvoleny` (záložka, ktorú
 * má človek otvorenú).
 */
export function druhZTextu(text: string, predvoleny: DruhCiselnika = "predkontacia"): DruhCiselnika {
  const s = bezDiakritiky(text);
  if (!s) return predvoleny;
  if (/clen|dph|vat/.test(s)) return "clenenie_dph";
  if (/predkont/.test(s)) return "predkontacia";
  if (/stredis|centr/.test(s)) return "stredisko";
  if (/cinnost|activit/.test(s)) return "cinnost";
  if (/poklad|cash/.test(s)) return "pokladna";
  if (/zakaz|contract|projekt/.test(s)) return "zakazka";
  if (/bank|ucet|account/.test(s)) return "bankovy_ucet";
  if (/\brad|series/.test(s)) return "ciselny_rad";
  return predvoleny;
}

/** Jednoduché CSV (aj s bodkočiarkou a úvodzovkami) na bunky. */
export function rozdelCsv(text: string): string[][] {
  const t = text.replace(/^﻿/, "");
  const prvy = t.split(/\r?\n/, 1)[0] ?? "";
  const odd = (prvy.match(/;/g)?.length ?? 0) >= (prvy.match(/,/g)?.length ?? 0) ? ";" : ",";
  const out: string[][] = [];
  let riadok: string[] = [];
  let pole = "";
  let vUvodzovkach = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (vUvodzovkach) {
      if (c === '"' && t[i + 1] === '"') {
        pole += '"';
        i++;
      } else if (c === '"') vUvodzovkach = false;
      else pole += c;
    } else if (c === '"') vUvodzovkach = true;
    else if (c === odd) {
      riadok.push(pole);
      pole = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && t[i + 1] === "\n") i++;
      riadok.push(pole);
      out.push(riadok);
      riadok = [];
      pole = "";
    } else pole += c;
  }
  if (pole || riadok.length) {
    riadok.push(pole);
    out.push(riadok);
  }
  return out.filter((r) => r.some((x) => x.trim()));
}

/* ----------------------------------------------------------------- výber */

export type MoznostKodu = {
  kod: string;
  popis: string | null;
  agenda: string;
  ucty: string | null;
  /** Účtovná položka len pre faktúru či bloček (prázdne = všetky). */
  typDokladu?: TypDokladuPolozky | null;
  /** Účtovná položka len pre tento typ platby (prázdne = všetky). */
  typPlatby?: TypPlatbyPolozky | null;
  /** Kód použitý na dokladoch, ktorý v číselníku firmy nie je — ponúka sa až na konci. */
  mimoCiselnika?: boolean;
};

/** Druhý riadok voľby pre kód mimo číselníka (preložiť cez t()). */
export const TEXT_MIMO_CISELNIKA = "použité na dokladoch – nie je v číselníku";

/**
 * Voľba pre kód, ktorý firma použila na dokladoch, no v číselníku ho nemá.
 * Účty sa odvodia z kódu v tvare „MD D“ (napr. „211000 331000“ → 211000/331000).
 */
export function moznostMimoCiselnika(kod: string): MoznostKodu {
  const m = /^(\d{3,6})\s+(\d{3,6})$/.exec(String(kod ?? "").trim());
  return { kod, popis: null, agenda: "", ucty: m ? `${m[1]}/${m[2]}` : null, mimoCiselnika: true };
}

/**
 * Ponuka zoradená podľa poradia agend (prvá agenda prvá, kódy pre všetky
 * agendy a z iných agend za nimi); inak sa poradie nemení. Daňový doklad
 * k platbe má vo výbere interné doklady pred vydanými faktúrami.
 */
export function podlaPoradiaAgend<T extends { agenda: string }>(m: T[], agendy: string[]): T[] {
  const skore = (x: T) => {
    const i = agendy.indexOf(x.agenda);
    return i >= 0 ? i : agendy.length;
  };
  return m
    .map((x, i) => ({ x, i }))
    .sort((a, b) => skore(a.x) - skore(b.x) || a.i - b.i)
    .map((y) => y.x);
}

/** Agenda Pohody kódu na zobrazenie vo výbere („Interné doklady“), alebo null. */
export function agendaVoVybere(agenda: string | null | undefined): string | null {
  const k = String(agenda ?? "").trim();
  return AGENDY.find((a) => a.kod === k)?.nazov ?? null;
}

/** Kódy mimo číselníka na koniec ponuky — poradie ostatných sa nemení. */
export function mimoCiselnikaNaKoniec<T extends { mimoCiselnika?: boolean }>(m: T[]): T[] {
  return [...m.filter((x) => !x.mimoCiselnika), ...m.filter((x) => x.mimoCiselnika)];
}

export type TypDokladuPolozky = "faktura" | "blocek";
export type TypPlatbyPolozky = "hotovost" | "karta" | "prevod";

export const TYPY_DOKLADU_POLOZKY: { kod: TypDokladuPolozky; nazov: string }[] = [
  { kod: "faktura", nazov: "Faktúra" },
  { kod: "blocek", nazov: "Bloček" },
];
export const TYPY_PLATBY_POLOZKY: { kod: TypPlatbyPolozky; nazov: string }[] = [
  { kod: "hotovost", nazov: "Hotovosť" },
  { kod: "karta", nazov: "Karta" },
  { kod: "prevod", nazov: "Prevod" },
];

/**
 * Ponuka zoradená pre konkrétny doklad (ako účtovné položky v Doklado):
 * najprv položky presne pre tento typ dokladu a platby, potom všeobecné,
 * nakoniec tie pre iný doklad či platbu. Inak poradie ostáva.
 */
export function zoradPodlaDokladu(
  moznosti: MoznostKodu[],
  doklad: { typ?: TypDokladuPolozky | null; platba?: string | null },
): MoznostKodu[] {
  const skore = (m: MoznostKodu) => {
    if (m.mimoCiselnika) return 4;
    const ineTyp = Boolean(m.typDokladu && doklad.typ && m.typDokladu !== doklad.typ);
    const inaPlatba = Boolean(m.typPlatby && doklad.platba && m.typPlatby !== doklad.platba);
    if (ineTyp || inaPlatba) return 3;
    const zhody = Number(Boolean(m.typDokladu && m.typDokladu === doklad.typ)) +
      Number(Boolean(m.typPlatby && m.typPlatby === doklad.platba));
    return 2 - zhody;
  };
  return moznosti
    .map((m, i) => ({ m, i, s: skore(m) }))
    .sort((a, b) => a.s - b.s || a.i - b.i)
    .map((x) => x.m);
}

/** Text voľby: názov (popis) ako hlavný, potom kód a účty — „Nákup PHM – karta · 1Fk · 501200/325100". */
export function textMoznosti(m: Pick<MoznostKodu, "kod" | "popis" | "ucty">): string {
  const popis = String(m.popis ?? "").trim();
  if (!popis) return m.ucty ? `${m.kod} (${m.ucty})` : m.kod;
  return [popis, m.kod, m.ucty].filter(Boolean).join(" · ");
}

/**
 * Základné členenia DPH slovenskej Pohody — náhradná ponuka, keď firma
 * v číselníku nemá žiadne aktívne členenie (česká firma, všetko skryté).
 * Slovenská firma má od B1-1 celý systémový číselník
 * (`predkontacie-systemove.ts`), ktorý sa ponúka namiesto tohto.
 */
export const ZAKLADNE_CLENENIA_DPH: { kod: string; popis: string; smer: "vydane" | "prijate" }[] = [
  { kod: "UD", popis: "Tuzemské plnenie", smer: "vydane" },
  { kod: "UDpdp", popis: "Prenesenie daňovej povinnosti § 69 ods. 12", smer: "vydane" },
  {
    kod: "UKpdp",
    popis: "Prenesenie daňovej povinnosti § 69 ods. 12 – nezapočítať do koeficientu",
    smer: "vydane",
  },
  { kod: "UNoslob", popis: "Oslobodené plnenie § 65 ods. 7 a § 67 ods. 3", smer: "vydane" },
  { kod: "UN", popis: "Nezahrnovať do priznania DPH", smer: "vydane" },
  { kod: "PD", popis: "Tuzemské plnenie s nárokom na odpočet", smer: "prijate" },
  { kod: "PN", popis: "Nezahrnovať do priznania DPH (bez nároku na odpočet)", smer: "prijate" },
];

/** Druhy dokladov, ktoré sú výstupom (vydané); ostatné sú prijaté. */
const VYDANE_DRUHY = ["faktura", "pdp", "zaloha", "dobropis"];
const PRIJATE_DRUHY = ["prijata", "prijata_pdp", "doklady"];

/** Smer dokladu podľa kľúča z PREDVOLENE (pokladňa, banka a neznáme = bez smeru). */
export function smerDokladu(preDoklad?: string | null): "vydane" | "prijate" | null {
  if (!preDoklad) return null;
  if (VYDANE_DRUHY.includes(preDoklad)) return "vydane";
  if (PRIJATE_DRUHY.includes(preDoklad)) return "prijate";
  return null;
}

/**
 * Členenia na výber: z číselníka firmy, a keď ho firma nemá, základné
 * členenia podľa smeru dokladu — aby sa po kliknutí vždy niečo ukázalo.
 */
export function ponukaClenenia(zoCiselnika: MoznostKodu[], preDoklad?: string): MoznostKodu[] {
  if (zoCiselnika.length) return zoCiselnika;
  const smer = preDoklad ? (VYDANE_DRUHY.includes(preDoklad) ? "vydane" : "prijate") : null;
  return ZAKLADNE_CLENENIA_DPH.filter((c) => !smer || c.smer === smer).map((c) => ({
    kod: c.kod,
    popis: c.popis,
    agenda: "",
    ucty: null,
  }));
}

/**
 * Ponuka kódov pre jedno pole: najprv tie z vhodných agend, potom ostatné.
 * Neaktívne sa neponúkajú. Členenie sa filtruje podľa smeru (vstup/výstup),
 * keď ho Pohoda poslala; inak sa ukáže celé.
 */
export function ponuka(
  zaznamy: (Pick<ZaznamCiselnika, "kod" | "popis" | "agenda" | "ucet_md" | "ucet_d"> & {
    druh: string;
    aktivne?: boolean;
    druhy_dokladov?: string[] | null;
    typ_dokladu?: string | null;
    typ_platby?: string | null;
  })[],
  druh: DruhCiselnika,
  agendy: string[] = [],
  /** Kľúč druhu dokladu z PREDVOLENE — kód obmedzený na iné druhy sa neponúkne. */
  preDoklad?: string,
): MoznostKodu[] {
  const vhodne = (z: { agenda: string }) => {
    if (!z.agenda) return 1;
    if (druh === "predkontacia") return agendy.includes(z.agenda) ? 0 : 2;
    return 1;
  };
  const videne = new Set<string>();
  /*
    Členenie DPH a KV so smerom (systémový číselník: U… vydané, P…/D…
    prijaté) sa dokladu opačného smeru neponúkne — UD do prijatej faktúry
    nepatrí. Kód bez smeru (z Pohody, ručný) sa ponúka všade ako doteraz.
  */
  const smer = druh === "clenenie_dph" || druh === "kv_clenenie" ? smerDokladu(preDoklad) : null;
  /*
    Predkontácia z agendy opačného smeru sa dokladu neponúkne: vydanej faktúre
    nepatrí „Spotreba materiálu“ z Prijatých faktúr a naopak (Tony 12. 12. —
    výber vydanej faktúry ponúkal predkontácie prijatých). Kód bez agendy a
    agendy bez smeru (interné doklady, banka) ostávajú.
  */
  const smerPredkontacie = druh === "predkontacia" ? smerDokladu(preDoklad) : null;
  const jeFaktura = druh === "predkontacia" && !!preDoklad && preDoklad !== "doklady" && smerPredkontacie != null;
  const NAKLADOVE = ["receivedInvoice", "receivedAdvanceInvoice", "commitment", "cashPaid", "bankIssued"];
  const VYNOSOVE = ["issuedInvoice", "issuedAdvanceInvoice", "claim", "cashReceived", "bankReceived"];
  const opacnaAgenda = (agenda: string | null | undefined) =>
    !!agenda &&
    ((smerPredkontacie === "vydane" && NAKLADOVE.includes(agenda)) ||
      (smerPredkontacie === "prijate" && VYNOSOVE.includes(agenda)) ||
      /*
        Bankové predkontácie (poplatky za vedenie účtu…) faktúre ani bločku
        nepatria — Timotea 15. 12. 2026 (4V „Úhrada poplatkov za vedenie BÚ“
        v ponuke bločku).
      */
      (smerPredkontacie != null && /^bank/i.test(agenda)) ||
      /*
        Faktúre len predkontácie faktúr — pokladňa (cashPaid/cashReceived) patrí
        bločkom a pokladničným dokladom (Timotea 16. 12. 2026: „pri prijatej
        faktúre len predkontácie prijatej faktúry“). Ostatné záväzky
        (commitment) ostávajú — podľa nich ide prijatá faktúra ako záväzok.
      */
      (jeFaktura && /^cash/i.test(agenda)));
  return zaznamy
    .filter((z) => z.druh === druh && z.aktivne !== false)
    .filter((z) => !opacnaAgenda(z.agenda))
    .filter((z) => !preDoklad || !z.druhy_dokladov?.length || z.druhy_dokladov.includes(preDoklad))
    .filter((z) => !smer || !(z.typ_dokladu === "vydane" || z.typ_dokladu === "prijate") || z.typ_dokladu === smer)
    .sort((a, b) => vhodne(a) - vhodne(b) || a.kod.localeCompare(b.kod, "sk"))
    .filter((z) => (videne.has(z.kod) ? false : (videne.add(z.kod), true)))
    .map((z) => ({
      kod: z.kod,
      popis: z.popis,
      agenda: z.agenda,
      ucty: z.ucet_md || z.ucet_d ? `${z.ucet_md ?? "—"}/${z.ucet_d ?? "—"}` : null,
      ...(z.typ_dokladu ? { typDokladu: z.typ_dokladu as TypDokladuPolozky } : {}),
      ...(z.typ_platby ? { typPlatby: z.typ_platby as TypPlatbyPolozky } : {}),
    }));
}
