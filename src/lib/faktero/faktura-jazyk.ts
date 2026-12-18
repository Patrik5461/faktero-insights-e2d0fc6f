import { krajinaDane, type KrajinaDane } from "./vat-rates";
import { pomenovanieDobropisuVObjekte } from "@/lib/i18n/dobropis-de";

/**
 * Jazyk dokladu.
 *
 * Cudziu menu Faktero vedelo, ale PDF chodilo vždy po slovensky — odberateľ
 * v Rakúsku alebo Česku dostal doklad, ktorému nerozumie, a musel si ho dávať
 * prekladať. Prekladajú sa **popisky**, nie údaje: názvy položiek, poznámky a
 * adresy sú tak, ako ich firma napísala.
 *
 * Právne vety ostávajú s odkazom na slovenský zákon aj v cudzom jazyku —
 * paragraf je to, čo doklad robí platným, prekladá sa len jeho zmysel.
 */
export const JAZYKY_DOKLADU = [
  { kod: "sk", nazov: "Slovenčina" },
  { kod: "cs", nazov: "Čeština" },
  { kod: "en", nazov: "English" },
  { kod: "de", nazov: "Deutsch" },
  { kod: "hu", nazov: "Magyar" },
] as const;

export type JazykDokladu = (typeof JAZYKY_DOKLADU)[number]["kod"];

export const VYCHODZI_JAZYK: JazykDokladu = "sk";

/** Predvyplnený text nad položkami novej faktúry — v jazyku dokladu. */
export const UVOD_FAKTURY: Record<JazykDokladu, string> = {
  sk: "Fakturujeme Vám",
  cs: "Fakturujeme Vám",
  en: "We invoice you for",
  de: "Wir stellen Ihnen in Rechnung",
  hu: "Számlázzuk Önnek",
};

/** Je text nad položkami ešte len predvyplnený (nikto ho nemenil)? */
export function jeUvodFaktury(v: string | null | undefined): boolean {
  const t = String(v ?? "").trim();
  return !t || Object.values(UVOD_FAKTURY).includes(t);
}

export function jeJazykDokladu(v: unknown): v is JazykDokladu {
  return JAZYKY_DOKLADU.some((j) => j.kod === v);
}

/** Z čohokoľvek spraví podporovaný jazyk; neznáme ide na slovenčinu. */
export function jazykDokladu(v: unknown): JazykDokladu {
  return jeJazykDokladu(v) ? v : VYCHODZI_JAZYK;
}

type Popisky = {
  /** Skratka pred číslom dokladu — „č.", „No.", „Nr." */
  cislo: string;
  faktura: string;
  zalohovaFaktura: string;
  dokladKPlatbe: string;
  dobropis: string;
  tarchopis: string;
  /**
   * Dodávateľ z iného štátu EÚ (samofaktúra) — slovenský § 43 sa naňho
   * nevzťahuje, odkazuje sa na smernicu: tovar čl. 138, služba čl. 196.
   */
  prenosEuTovarSmernica: string;
  prenosEuSluzbaSmernica: string;
  /** Opravný doklad musí uviesť číslo faktúry, ktorú opravuje (§ 71 ods. 2). */
  opravujeFakturu: string;
  /** Samofaktúra — znenie podľa čl. 226 bod 10a smernice 2006/112/ES v jazyku dokladu. */
  vyhotovenieOdberatelom: string;
  cenovaPonuka: string;
  /** Hlavička cenovej ponuky — dokedy ponuka platí, mena a stav. */
  platnostDo: string;
  mena: string;
  stav: string;
  /** Stavy cenovej ponuky (`quotes.status`) tak, ako ich číta odberateľ. */
  stavyPonuky: Record<"draft" | "sent" | "accepted" | "rejected" | "expired" | "converted", string>;
  dodavatel: string;
  odberatel: string;
  ico: string;
  dic: string;
  icDph: string;
  datumVystavenia: string;
  datumDodania: string;
  datumSplatnosti: string;
  datumUhrady: string;
  variabilnySymbol: string;
  formaUhrady: string;
  polozka: string;
  mnozstvo: string;
  mj: string;
  cena: string;
  dph: string;
  celkom: string;
  medzisucet: string;
  zakladDane: string;
  /** Súčet DPH pod rozpisom podľa sadzieb. */
  dphSpolu: string;
  /** Hlavička stĺpca v rozpise DPH. */
  sadzba: string;
  zlava: string;
  spolu: string;
  zuctovanaZaloha: string;
  /** Riadok rozpisu DPH: záloha zdanená dokladom k prijatej platbe (číslo dokladu za ním). */
  odpocetZalohy: string;
  uhradene: string;
  spoluKUhrade: string;
  sumaNaUhradu: string;
  peciatkaPodpis: string;
  /** Nadpis faktúry, ktorá slúži zároveň ako dodací list. */
  fakturaDodaciList: string;
  /** Nadpis faktúry platiteľa, ktorá slúži aj ako dodací list (Tony 18. 12. 2026). */
  fakturaDanovyDoklad: string;
  /** Veta pod číslom faktúry s dodacím listom. */
  sluziAkoDodaciList: string;
  /** Podpisové polia dodacieho listu — kto tovar odovzdal a kto ho prevzal. */
  odovzdal: string;
  prevzal: string;
  platobneUdaje: string;
  iban: string;
  swift: string;
  qrPlatba: string;
  /** Tlačidlo PAYME na platobnej karte (otvorí bankovú appku). */
  paymeTlacidlo: string;
  poznamky: string;
  fakturaOnline: string;
  naskenujteKod: string;
  vystaveneCez: string;
  prenosEu: string;
  /** Služba podnikateľovi z iného štátu EÚ — miesto dodania u neho (§ 15 ods. 1), daň prizná on. */
  prenosEuSluzba: string;
  prenosVyvoz: string;
  /** Služba odberateľovi mimo EÚ — miesto dodania mimo tuzemska (§ 15 ods. 1), DPH v SR nepodlieha. */
  prenosMimoEuSluzba: string;
  prenosTuzemsko: string;
  /** Skratka prenesenia daňovej povinnosti v stĺpci DPH („PDP“, „RC“). */
  pdp: string;
  /** Riadok dane v súčtoch pri prenesení („DPH (PDP)“, „USt. (Reverse-Charge)“). */
  dphPdp: string;
  /** Úvod vety, keď sa prenesenie týka len označených položiek. */
  polozkyPdp: string;
  /** Pred dátumom úhrady na zaplatenej faktúre („Uhradené 11. 10. 2026“). */
  uhradeneDna: string;
  /** Nadpis dokladu podľa § 25a (oprava základu pri nevymožiteľnej pohľadávke). */
  opravnyDoklad: string;
  /** Správa pre príjemcu v platobnom QR („Faktura 2026001“) — bez diakritiky kvôli bankám. */
  spravaQr: string;
  /** Spôsoby úhrady — na doklade ich číta odberateľ, nie účtovník. */
  uhradaPrevod: string;
  uhradaKarta: string;
  uhradaHotovost: string;
  uhradaDobierka: string;
  uhradaZapocet: string;
  uhradaOnline: string;
  uhradaZalohou: string;
  /** Riadok dane v súčtoch zálohovej faktúry — nie je daňový doklad, daň je len pre informáciu. */
  dphInformativne: string;
  /** Veta pod súčtami zálohovej faktúry (účtovníčka 3. 12. 2026). */
  zalohovaNieJeDanovyDoklad: string;
};

const SK: Popisky = {
  dphInformativne: "DPH (informatívne)",
  zalohovaNieJeDanovyDoklad:
    "DPH je uvedená len informatívne. Tento doklad nie je daňovým dokladom.",
  mj: "MJ",
  pdp: "PDP",
  dphPdp: "DPH (PDP)",
  polozkyPdp: "Položky označené PDP:",
  uhradeneDna: "Uhradené",
  opravnyDoklad: "OPRAVNÝ DOKLAD",
  spravaQr: "Faktura",
  uhradaPrevod: "Bankový prevod",
  uhradaKarta: "Karta",
  uhradaHotovost: "Hotovosť",
  uhradaDobierka: "Dobierka",
  uhradaZapocet: "Zápočet",
  uhradaOnline: "Platba online",
  uhradaZalohou: "Uhradené zálohou",
  cislo: "č.",
  faktura: "FAKTÚRA",
  zalohovaFaktura: "ZÁLOHOVÁ FAKTÚRA",
  dokladKPlatbe: "DAŇOVÝ DOKLAD K PRIJATEJ PLATBE",
  dobropis: "DOBROPIS",
  tarchopis: "ŤARCHOPIS",
  prenosEuTovarSmernica: "Oslobodené dodanie tovaru do iného členského štátu – čl. 138 smernice 2006/112/ES. Daň platí odberateľ.",
  prenosEuSluzbaSmernica: "Prenesenie daňovej povinnosti – čl. 196 smernice 2006/112/ES. Daň platí odberateľ.",
  opravujeFakturu: "Opravuje faktúru č.",
  vyhotovenieOdberatelom: "Vyhotovenie faktúry odberateľom",
  cenovaPonuka: "CENOVÁ PONUKA",
  platnostDo: "Platnosť do",
  mena: "Mena",
  stav: "Stav",
  stavyPonuky: { draft: "Koncept", sent: "Odoslaná", accepted: "Akceptovaná", rejected: "Zamietnutá", expired: "Expirovaná", converted: "Konvertovaná" },
  dodavatel: "DODÁVATEĽ",
  odberatel: "ODBERATEĽ",
  ico: "IČO",
  dic: "DIČ",
  icDph: "IČ DPH",
  datumVystavenia: "Dátum vystavenia",
  datumDodania: "Dátum dodania",
  datumSplatnosti: "Dátum splatnosti",
  datumUhrady: "Dátum úhrady",
  variabilnySymbol: "Variabilný symbol",
  formaUhrady: "Forma úhrady",
  polozka: "POLOŽKA",
  mnozstvo: "MNOŽSTVO",
  cena: "CENA",
  dph: "DPH",
  celkom: "CELKOM",
  medzisucet: "Medzisúčet",
  zakladDane: "Základ dane",
  dphSpolu: "DPH spolu",
  sadzba: "Sadzba",
  zlava: "Zľava",
  spolu: "Spolu",
  zuctovanaZaloha: "Zúčtovaná záloha",
  odpocetZalohy: "Záloha",
  uhradene: "UHRADENÉ",
  spoluKUhrade: "SPOLU K ÚHRADE",
  sumaNaUhradu: "SUMA NA ÚHRADU",
  peciatkaPodpis: "Pečiatka a podpis",
  fakturaDodaciList: "FAKTÚRA – DODACÍ LIST",
  fakturaDanovyDoklad: "FAKTÚRA – DAŇOVÝ DOKLAD",
  sluziAkoDodaciList: "Táto faktúra slúži zároveň ako dodací list v prípade dodania tovaru a ako preberací protokol v prípade dodania služby.",
  odovzdal: "Odovzdal",
  prevzal: "Prevzal",
  platobneUdaje: "PLATOBNÉ ÚDAJE",
  iban: "IBAN",
  swift: "SWIFT/BIC",
  qrPlatba: "QR PLATBA PREVODOM",
  paymeTlacidlo: "PAYME · zaplatiť v mobile",
  poznamky: "POZNÁMKY",
  fakturaOnline: "FAKTÚRA ONLINE",
  naskenujteKod: "Naskenujte kód a faktúra sa otvorí v prehliadači.",
  vystaveneCez: "Vystavené cez Faktero — faktero.sk",
  prenosEu:
    "Intrakomunitárne dodanie tovaru/služby oslobodené od DPH podľa §43 zákona č. 222/2004 Z. z. Daň je povinný priznať odberateľ.",
  prenosEuSluzba:
    "Dodanie služby s miestom dodania v inom členskom štáte podľa §15 ods. 1 zákona č. 222/2004 Z. z. Prenesenie daňovej povinnosti – daň je povinný priznať odberateľ.",
  prenosVyvoz:
    "Vývoz tovaru mimo územia EÚ oslobodený od DPH podľa §47 zákona č. 222/2004 Z. z.",
  prenosMimoEuSluzba:
    "Dodanie služby s miestom dodania mimo územia EÚ podľa §15 ods. 1 zákona č. 222/2004 Z. z. – nepodlieha DPH v Slovenskej republike.",
  prenosTuzemsko:
    "Prenesenie daňovej povinnosti podľa §69 ods. 12 zákona č. 222/2004 Z. z. o DPH. Daň je povinný priznať a odviesť odberateľ.",
};

const CS: Popisky = {
  ...SK,
  dphInformativne: "DPH (informativně)",
  zalohovaNieJeDanovyDoklad:
    "DPH je uvedena pouze informativně. Tento doklad není daňovým dokladem.",
  vystaveneCez: "Vystaveno ve Faktero — faktero.sk",
  dphPdp: "DPH (PDP)",
  polozkyPdp: "Položky označené PDP:",
  uhradeneDna: "Uhrazeno",
  opravnyDoklad: "OPRAVNÝ DAŇOVÝ DOKLAD",
  uhradaPrevod: "Bankovní převod",
  uhradaHotovost: "Hotovost",
  uhradaDobierka: "Dobírka",
  uhradaZapocet: "Zápočet",
  uhradaOnline: "Platba online",
  uhradaZalohou: "Uhrazeno zálohou",
  faktura: "FAKTURA",
  zalohovaFaktura: "ZÁLOHOVÁ FAKTURA",
  dokladKPlatbe: "DAŇOVÝ DOKLAD K PŘIJATÉ PLATBĚ",
  dobropis: "DOBROPIS",
  tarchopis: "VRUBOPIS",
  prenosEuTovarSmernica: "Osvobozené dodání zboží do jiného členského státu – čl. 138 směrnice 2006/112/ES. Daň odvede zákazník.",
  prenosEuSluzbaSmernica: "Přenesení daňové povinnosti – čl. 196 směrnice 2006/112/ES. Daň odvede zákazník.",
  opravujeFakturu: "Opravuje fakturu č.",
  vyhotovenieOdberatelom: "Vystaveno zákazníkem",
  cenovaPonuka: "CENOVÁ NABÍDKA",
  platnostDo: "Platnost do",
  mena: "Měna",
  stav: "Stav",
  stavyPonuky: { draft: "Koncept", sent: "Odeslaná", accepted: "Přijatá", rejected: "Zamítnutá", expired: "Prošlá", converted: "Převedená na fakturu" },
  dodavatel: "DODAVATEL",
  odberatel: "ODBĚRATEL",
  icDph: "DIČ (DPH)",
  datumVystavenia: "Datum vystavení",
  datumDodania: "Datum zdanitelného plnění",
  datumSplatnosti: "Datum splatnosti",
  datumUhrady: "Datum úhrady",
  variabilnySymbol: "Variabilní symbol",
  formaUhrady: "Forma úhrady",
  polozka: "POLOŽKA",
  mnozstvo: "MNOŽSTVÍ",
  cena: "CENA",
  celkom: "CELKEM",
  medzisucet: "Mezisoučet",
  zakladDane: "Základ daně",
  dphSpolu: "DPH celkem",
  sadzba: "Sazba",
  zlava: "Sleva",
  spolu: "Celkem",
  zuctovanaZaloha: "Zúčtovaná záloha",
  odpocetZalohy: "Záloha",
  uhradene: "UHRAZENO",
  spoluKUhrade: "CELKEM K ÚHRADĚ",
  sumaNaUhradu: "ČÁSTKA K ÚHRADĚ",
  peciatkaPodpis: "Razítko a podpis",
  fakturaDodaciList: "FAKTURA – DODACÍ LIST",
  fakturaDanovyDoklad: "FAKTURA – DAŇOVÝ DOKLAD",
  sluziAkoDodaciList: "Tato faktura slouží zároveň jako dodací list v případě dodání zboží a jako předávací protokol v případě poskytnutí služby.",
  odovzdal: "Předal",
  prevzal: "Převzal",
  platobneUdaje: "PLATEBNÍ ÚDAJE",
  qrPlatba: "QR PLATBA PŘEVODEM",
  paymeTlacidlo: "PAYME · zaplatit v mobilu",
  poznamky: "POZNÁMKY",
  fakturaOnline: "FAKTURA ONLINE",
  naskenujteKod: "Naskenujte kód a faktura se otevře v prohlížeči.",
  prenosEu:
    "Intrakomunitární dodání zboží/služby osvobozené od DPH podle §43 slovenského zákona č. 222/2004 Z. z. Daň je povinen přiznat odběratel.",
  prenosEuSluzba:
    "Poskytnutí služby s místem plnění v jiném členském státě podle §15 odst. 1 slovenského zákona č. 222/2004 Z. z. Přenesení daňové povinnosti – daň je povinen přiznat odběratel.",
  prenosVyvoz: "Vývoz zboží mimo území EU osvobozený od DPH podle §47 zákona č. 222/2004 Z. z.",
  prenosMimoEuSluzba:
    "Poskytnutí služby s místem plnění mimo území EU podle §15 odst. 1 slovenského zákona č. 222/2004 Z. z. – nepodléhá DPH na Slovensku.",
  prenosTuzemsko:
    "Přenesení daňové povinnosti podle §69 odst. 12 slovenského zákona č. 222/2004 Z. z. Daň je povinen přiznat a odvést odběratel.",
};

const EN: Popisky = {
  dphInformativne: "VAT (for information only)",
  zalohovaNieJeDanovyDoklad:
    "VAT is stated for information only. This document is not a tax document.",
  mj: "UNIT",
  pdp: "RC",
  dphPdp: "VAT (reverse charge)",
  polozkyPdp: "Items marked RC:",
  uhradeneDna: "Paid on",
  opravnyDoklad: "CORRECTIVE TAX DOCUMENT",
  spravaQr: "Invoice",
  uhradaPrevod: "Bank transfer",
  uhradaKarta: "Card",
  uhradaHotovost: "Cash",
  uhradaDobierka: "Cash on delivery",
  uhradaZapocet: "Offset",
  uhradaOnline: "Online payment",
  uhradaZalohou: "Paid by advance payment",
  cislo: "No.",
  faktura: "INVOICE",
  zalohovaFaktura: "PROFORMA INVOICE",
  dokladKPlatbe: "TAX DOCUMENT FOR PAYMENT RECEIVED",
  dobropis: "CREDIT NOTE",
  tarchopis: "DEBIT NOTE",
  prenosEuTovarSmernica: "Exempt intra-Community supply of goods – Article 138 of Directive 2006/112/EC. VAT is due from the customer.",
  prenosEuSluzbaSmernica: "Reverse charge – Article 196 of Directive 2006/112/EC. VAT is due from the customer.",
  opravujeFakturu: "Corrects invoice No.",
  vyhotovenieOdberatelom: "Self-billing",
  cenovaPonuka: "QUOTATION",
  platnostDo: "Valid until",
  mena: "Currency",
  stav: "Status",
  stavyPonuky: { draft: "Draft", sent: "Sent", accepted: "Accepted", rejected: "Rejected", expired: "Expired", converted: "Invoiced" },
  dodavatel: "SUPPLIER",
  odberatel: "CUSTOMER",
  ico: "Company ID",
  dic: "Tax ID",
  icDph: "VAT ID",
  datumVystavenia: "Issue date",
  datumDodania: "Date of supply",
  datumSplatnosti: "Due date",
  datumUhrady: "Payment date",
  variabilnySymbol: "Payment reference",
  formaUhrady: "Payment method",
  polozka: "ITEM",
  mnozstvo: "QUANTITY",
  cena: "PRICE",
  dph: "VAT",
  celkom: "TOTAL",
  medzisucet: "Subtotal",
  zakladDane: "Taxable amount",
  dphSpolu: "VAT total",
  sadzba: "Rate",
  zlava: "Discount",
  spolu: "Total",
  zuctovanaZaloha: "Advance settled",
  odpocetZalohy: "Advance",
  uhradene: "PAID",
  spoluKUhrade: "TOTAL DUE",
  sumaNaUhradu: "AMOUNT DUE",
  peciatkaPodpis: "Stamp and signature",
  fakturaDodaciList: "INVOICE – DELIVERY NOTE",
  fakturaDanovyDoklad: "INVOICE – TAX DOCUMENT",
  sluziAkoDodaciList: "This invoice also serves as a delivery note for goods and as an acceptance protocol for services.",
  odovzdal: "Delivered by",
  prevzal: "Received by",
  platobneUdaje: "PAYMENT DETAILS",
  iban: "IBAN",
  swift: "SWIFT/BIC",
  qrPlatba: "QR BANK TRANSFER",
  paymeTlacidlo: "PAYME · pay on mobile",
  poznamky: "NOTES",
  fakturaOnline: "INVOICE ONLINE",
  naskenujteKod: "Scan the code to open the invoice in your browser.",
  vystaveneCez: "Issued with Faktero — faktero.sk",
  prenosEu:
    "Intra-Community supply of goods/services exempt from VAT under §43 of Slovak Act No. 222/2004 Coll. VAT is payable by the customer.",
  prenosEuSluzba:
    "Supply of services with the place of supply in another Member State under §15(1) of Slovak Act No. 222/2004 Coll. Reverse charge – VAT is payable by the customer.",
  prenosVyvoz:
    "Export of goods outside the EU exempt from VAT under §47 of Slovak Act No. 222/2004 Coll.",
  prenosMimoEuSluzba:
    "Supply of services with the place of supply outside the EU under §15(1) of Slovak Act No. 222/2004 Coll. – not subject to Slovak VAT.",
  prenosTuzemsko:
    "Reverse charge under §69(12) of Slovak Act No. 222/2004 Coll. VAT is to be reported and paid by the customer.",
};

const DE: Popisky = {
  dphInformativne: "USt. (nur zur Information)",
  zalohovaNieJeDanovyDoklad:
    "Die Umsatzsteuer ist nur zur Information angegeben. Dieses Dokument ist kein Steuerbeleg.",
  mj: "EINHEIT",
  pdp: "RC",
  dphPdp: "USt. (Reverse-Charge)",
  polozkyPdp: "Mit RC gekennzeichnete Positionen:",
  uhradeneDna: "Bezahlt am",
  opravnyDoklad: "BERICHTIGUNGSBELEG",
  spravaQr: "Rechnung",
  uhradaPrevod: "Überweisung",
  uhradaKarta: "Karte",
  uhradaHotovost: "Bar",
  uhradaDobierka: "Nachnahme",
  uhradaZapocet: "Verrechnung",
  uhradaOnline: "Online-Zahlung",
  uhradaZalohou: "Durch Anzahlung beglichen",
  cislo: "Nr.",
  faktura: "RECHNUNG",
  zalohovaFaktura: "ANZAHLUNGSRECHNUNG",
  dokladKPlatbe: "STEUERBELEG ÜBER DIE ERHALTENE ZAHLUNG",
  dobropis: "RECHNUNGSKORREKTUR",
  tarchopis: "LASTSCHRIFT",
  prenosEuTovarSmernica: "Steuerfreie innergemeinschaftliche Lieferung – Art. 138 Richtlinie 2006/112/EG. Die Steuer schuldet der Leistungsempfänger.",
  prenosEuSluzbaSmernica: "Steuerschuldnerschaft des Leistungsempfängers – Art. 196 Richtlinie 2006/112/EG.",
  opravujeFakturu: "Berichtigt Rechnung Nr.",
  vyhotovenieOdberatelom: "Gutschrift",
  cenovaPonuka: "ANGEBOT",
  platnostDo: "Gültig bis",
  mena: "Währung",
  stav: "Status",
  stavyPonuky: { draft: "Entwurf", sent: "Versendet", accepted: "Angenommen", rejected: "Abgelehnt", expired: "Abgelaufen", converted: "In Rechnung gestellt" },
  dodavatel: "LIEFERANT",
  odberatel: "KUNDE",
  ico: "Firmenbuchnummer",
  dic: "Steuernummer",
  icDph: "USt-IdNr.",
  datumVystavenia: "Rechnungsdatum",
  datumDodania: "Lieferdatum",
  datumSplatnosti: "Fällig am",
  datumUhrady: "Zahlungsdatum",
  variabilnySymbol: "Verwendungszweck",
  formaUhrady: "Zahlungsart",
  polozka: "POSITION",
  mnozstvo: "MENGE",
  cena: "PREIS",
  dph: "USt.",
  celkom: "GESAMT",
  medzisucet: "Zwischensumme",
  zakladDane: "Nettobetrag",
  dphSpolu: "USt. gesamt",
  sadzba: "Satz",
  zlava: "Rabatt",
  spolu: "Summe",
  zuctovanaZaloha: "Verrechnete Anzahlung",
  odpocetZalohy: "Anzahlung",
  uhradene: "BEZAHLT",
  spoluKUhrade: "ZAHLBETRAG",
  sumaNaUhradu: "ZU ZAHLEN",
  peciatkaPodpis: "Stempel und Unterschrift",
  fakturaDodaciList: "RECHNUNG – LIEFERSCHEIN",
  fakturaDanovyDoklad: "RECHNUNG",
  sluziAkoDodaciList: "Diese Rechnung dient zugleich als Lieferschein bei Warenlieferungen und als Abnahmeprotokoll bei Dienstleistungen.",
  odovzdal: "Übergeben",
  prevzal: "Empfangen",
  platobneUdaje: "ZAHLUNGSDATEN",
  iban: "IBAN",
  swift: "SWIFT/BIC",
  qrPlatba: "QR-ÜBERWEISUNG",
  paymeTlacidlo: "PAYME · mobil bezahlen",
  poznamky: "ANMERKUNGEN",
  fakturaOnline: "RECHNUNG ONLINE",
  naskenujteKod: "Scannen Sie den Code, die Rechnung öffnet sich im Browser.",
  vystaveneCez: "Erstellt mit Faktero — faktero.sk",
  prenosEu:
    "Innergemeinschaftliche Lieferung/Leistung, steuerfrei nach §43 des slowakischen Gesetzes Nr. 222/2004 Slg. Die Steuer schuldet der Leistungsempfänger.",
  prenosEuSluzba:
    "Sonstige Leistung mit Leistungsort in einem anderen Mitgliedstaat nach §15 Abs. 1 des slowakischen Gesetzes Nr. 222/2004 Slg. Steuerschuldnerschaft des Leistungsempfängers.",
  prenosVyvoz:
    "Ausfuhrlieferung in ein Drittland, steuerfrei nach §47 des slowakischen Gesetzes Nr. 222/2004 Slg.",
  prenosMimoEuSluzba:
    "Sonstige Leistung mit Leistungsort außerhalb der EU nach §15 Abs. 1 des slowakischen Gesetzes Nr. 222/2004 Slg. – in der Slowakei nicht steuerbar.",
  prenosTuzemsko:
    "Übergang der Steuerschuld nach §69 Abs. 12 des slowakischen Gesetzes Nr. 222/2004 Slg. Die Steuer schuldet der Leistungsempfänger.",
};

const HU: Popisky = {
  ...EN,
  dphInformativne: "ÁFA (tájékoztató jellegű)",
  zalohovaNieJeDanovyDoklad:
    "Az ÁFA csak tájékoztató jelleggel szerepel. Ez a bizonylat nem adóügyi bizonylat.",
  vystaveneCez: "Kiállítva a Faktero rendszerrel — faktero.sk",
  mj: "M.E.",
  pdp: "FAD",
  dphPdp: "ÁFA (fordított adózás)",
  polozkyPdp: "A FAD jelölésű tételek:",
  uhradeneDna: "Kifizetve:",
  opravnyDoklad: "HELYESBÍTŐ BIZONYLAT",
  spravaQr: "Szamla",
  uhradaPrevod: "Banki átutalás",
  uhradaKarta: "Kártya",
  uhradaHotovost: "Készpénz",
  uhradaDobierka: "Utánvét",
  uhradaZapocet: "Beszámítás",
  uhradaOnline: "Online fizetés",
  uhradaZalohou: "Előleggel kiegyenlítve",
  cislo: "sz.",
  faktura: "SZÁMLA",
  zalohovaFaktura: "ELŐLEGSZÁMLA",
  dokladKPlatbe: "ADÓÜGYI BIZONYLAT A KAPOTT FIZETÉSRŐL",
  dobropis: "JÓVÁÍRÁS",
  tarchopis: "TERHELÉSI ÉRTESÍTŐ",
  prenosEuTovarSmernica: "Adómentes Közösségen belüli termékértékesítés – 2006/112/EK irányelv 138. cikk. Az adót a vevő fizeti.",
  prenosEuSluzbaSmernica: "Fordított adózás – 2006/112/EK irányelv 196. cikk. Az adót a vevő fizeti.",
  opravujeFakturu: "Helyesbíti a számlát, sz.",
  vyhotovenieOdberatelom: "Önszámlázás",
  cenovaPonuka: "ÁRAJÁNLAT",
  platnostDo: "Érvényes eddig",
  mena: "Pénznem",
  stav: "Állapot",
  stavyPonuky: { draft: "Piszkozat", sent: "Elküldve", accepted: "Elfogadva", rejected: "Elutasítva", expired: "Lejárt", converted: "Számlázva" },
  dodavatel: "SZÁLLÍTÓ",
  odberatel: "VEVŐ",
  ico: "Cégjegyzékszám",
  dic: "Adószám",
  icDph: "Közösségi adószám",
  datumVystavenia: "Kiállítás dátuma",
  datumDodania: "Teljesítés dátuma",
  datumSplatnosti: "Fizetési határidő",
  datumUhrady: "Fizetés dátuma",
  variabilnySymbol: "Közlemény",
  formaUhrady: "Fizetési mód",
  polozka: "TÉTEL",
  mnozstvo: "MENNYISÉG",
  cena: "ÁR",
  dph: "ÁFA",
  celkom: "ÖSSZESEN",
  medzisucet: "Részösszeg",
  zakladDane: "Adóalap",
  dphSpolu: "ÁFA összesen",
  sadzba: "Kulcs",
  zlava: "Kedvezmény",
  spolu: "Összesen",
  zuctovanaZaloha: "Beszámított előleg",
  odpocetZalohy: "Előleg",
  uhradene: "KIFIZETVE",
  spoluKUhrade: "FIZETENDŐ",
  sumaNaUhradu: "FIZETENDŐ ÖSSZEG",
  peciatkaPodpis: "Bélyegző és aláírás",
  fakturaDodaciList: "SZÁMLA – SZÁLLÍTÓLEVÉL",
  fakturaDanovyDoklad: "SZÁMLA – ADÓÜGYI BIZONYLAT",
  sluziAkoDodaciList: "Ez a számla áruszállítás esetén szállítólevélként, szolgáltatás esetén átvételi jegyzőkönyvként is szolgál.",
  odovzdal: "Átadta",
  prevzal: "Átvette",
  platobneUdaje: "FIZETÉSI ADATOK",
  qrPlatba: "QR ÁTUTALÁS",
  paymeTlacidlo: "PAYME · fizetés mobilon",
  poznamky: "MEGJEGYZÉSEK",
  fakturaOnline: "SZÁMLA ONLINE",
  naskenujteKod: "Olvassa be a kódot, a számla megnyílik a böngészőben.",
};

const SLOVNIKY: Record<JazykDokladu, Popisky> = { sk: SK, cs: CS, en: EN, de: DE, hu: HU };

/**
 * Popisky dokladu v jazyku. `krajina` = daňová krajina vystavujúcej firmy:
 * nemecký nadpis dobropisu „RECHNUNGSKORREKTUR“ platí len pre firmu z Nemecka,
 * slovenská či česká firma má na nemeckom doklade „GUTSCHRIFT“
 * (`dobropis-de.ts`). Bez krajiny ostáva nemecké názvoslovie.
 */
export function popisky(jazyk: unknown, krajina?: KrajinaDane | null): Popisky {
  return pomenovanieDobropisuVObjekte(SLOVNIKY[jazykDokladu(jazyk)], krajina);
}

/**
 * Locale na formátovanie čísel.
 *
 * Nemec číta „1.234,56", Angličan „1,234.56" — s jedným formátom by si jeden
 * z nich prečítal sumu o tri rády vedľa.
 */
export function localeDokladu(jazyk: unknown): string {
  return { sk: "sk-SK", cs: "cs-CZ", en: "en-GB", de: "de-DE", hu: "hu-HU" }[jazykDokladu(jazyk)];
}

/** Kódy, ktoré používa DPH (Grécko „EL“) alebo bežná reč („UK“), nie ISO 3166. */
const KOD_KRAJINY_ISO: Record<string, string> = { EL: "GR", UK: "GB" };

/**
 * Krajina v adrese na doklade — celý názov v jazyku dokladu („SK“ → „Slovensko“,
 * po anglicky „Slovakia“). Účtovníčka 3. 12. 2026: holý kód na doklade nepatrí.
 * Ak je v poli už názov (nie dvojpísmenový kód) alebo kód nepoznáme, ostane,
 * ako je.
 */
export function nazovKrajinyNaDoklade(krajina: unknown, jazyk: unknown): string {
  const text = String(krajina ?? "").trim();
  if (!/^[A-Za-z]{2}$/.test(text)) return text;
  const kod = text.toUpperCase();
  try {
    const nazov = new Intl.DisplayNames([jazykDokladu(jazyk)], { type: "region" }).of(
      KOD_KRAJINY_ISO[kod] ?? kod,
    );
    return nazov && nazov.toUpperCase() !== kod && nazov.toUpperCase() !== (KOD_KRAJINY_ISO[kod] ?? kod)
      ? nazov
      : text;
  } catch {
    return text;
  }
}

/**
 * Zákonné vety k preneseniu a oslobodeniu, keď faktúru vystavuje **česká**
 * firma. Slovník vyššie cituje slovenský zákon 222/2004 — českej firme platí
 * zákon č. 235/2004 Sb.: tuzemské prenesenie § 92a, dodanie tovaru do EÚ § 64,
 * služba s miestom plnenia v inom štáte § 9 odst. 1 a vývoz § 66. Pri
 * prenesení musí na doklade byť „daň odvede zákazník“ (§ 29 odst. 2).
 */
export type VetyPreneseniaCz = {
  euTovar: string;
  euSluzba: string;
  /**
   * Služba s miestom plnenia mimo EÚ (§ 9 odst. 1) — nie je predmetom českej
   * dane; veta o službe „v jiném členském státě“ by tu klamala.
   */
  mimoEuSluzba: string;
  /** Prostredná osoba v trojstrannom obchode (§ 17 odst. 6) — daň priznáva posledný odberateľ. */
  trojstranny: string;
  vyvoz: string;
  tuzemsko: string;
};

const VETY_CZ: Record<JazykDokladu, VetyPreneseniaCz> = {
  cs: {
    euTovar: "Dodání zboží do jiného členského státu osvobozené od daně podle § 64 zákona č. 235/2004 Sb., o DPH.",
    euSluzba:
      "Poskytnutí služby s místem plnění v jiném členském státě podle § 9 odst. 1 zákona č. 235/2004 Sb., o DPH. Daň odvede zákazník.",
    mimoEuSluzba:
      "Poskytnutí služby s místem plnění mimo Evropskou unii podle § 9 odst. 1 zákona č. 235/2004 Sb., o DPH — plnění není předmětem daně v tuzemsku.",
    trojstranny:
      "Zjednodušený postup při dodání zboží formou třístranného obchodu podle § 17 zákona č. 235/2004 Sb., o DPH. Daň odvede zákazník (osoba povinná přiznat daň).",
    vyvoz: "Vývoz zboží osvobozený od daně podle § 66 zákona č. 235/2004 Sb., o DPH.",
    tuzemsko: "Přenesení daňové povinnosti podle § 92a zákona č. 235/2004 Sb., o DPH. Daň odvede zákazník.",
  },
  sk: {
    euTovar: "Dodanie tovaru do iného členského štátu oslobodené od dane podľa § 64 českého zákona č. 235/2004 Sb. o DPH.",
    euSluzba:
      "Služba s miestom plnenia v inom členskom štáte podľa § 9 ods. 1 českého zákona č. 235/2004 Sb. o DPH. Daň odvedie zákazník.",
    mimoEuSluzba:
      "Služba s miestom plnenia mimo Európskej únie podľa § 9 ods. 1 českého zákona č. 235/2004 Sb. o DPH — plnenie nie je predmetom dane v Českej republike.",
    trojstranny:
      "Zjednodušený postup pri trojstrannom obchode podľa § 17 českého zákona č. 235/2004 Sb. o DPH. Daň odvedie zákazník.",
    vyvoz: "Vývoz tovaru oslobodený od dane podľa § 66 českého zákona č. 235/2004 Sb. o DPH.",
    tuzemsko: "Prenesenie daňovej povinnosti podľa § 92a českého zákona č. 235/2004 Sb. o DPH. Daň odvedie zákazník.",
  },
  en: {
    euTovar: "Exempt intra-Community supply of goods under Section 64 of Czech VAT Act No. 235/2004 Coll.",
    euSluzba:
      "Supply of services with place of supply in another Member State under Section 9(1) of Czech VAT Act No. 235/2004 Coll. Reverse charge — VAT to be paid by the customer.",
    mimoEuSluzba:
      "Supply of services with place of supply outside the European Union under Section 9(1) of Czech VAT Act No. 235/2004 Coll. — not subject to Czech VAT.",
    trojstranny:
      "Triangular transaction — simplified procedure under Section 17 of Czech VAT Act No. 235/2004 Coll. VAT to be paid by the customer.",
    vyvoz: "Export of goods exempt from VAT under Section 66 of Czech VAT Act No. 235/2004 Coll.",
    tuzemsko: "Reverse charge under Section 92a of Czech VAT Act No. 235/2004 Coll. VAT to be paid by the customer.",
  },
  de: {
    euTovar: "Steuerfreie innergemeinschaftliche Lieferung nach § 64 des tschechischen Gesetzes Nr. 235/2004 Slg. über die MwSt.",
    euSluzba:
      "Leistung mit Leistungsort in einem anderen Mitgliedstaat nach § 9 Abs. 1 des tschechischen Gesetzes Nr. 235/2004 Slg. Die Steuer schuldet der Leistungsempfänger.",
    mimoEuSluzba:
      "Leistung mit Leistungsort außerhalb der Europäischen Union nach § 9 Abs. 1 des tschechischen Gesetzes Nr. 235/2004 Slg. — in Tschechien nicht steuerbar.",
    trojstranny:
      "Innergemeinschaftliches Dreiecksgeschäft – vereinfachtes Verfahren nach § 17 des tschechischen Gesetzes Nr. 235/2004 Slg. Die Steuer schuldet der Leistungsempfänger.",
    vyvoz: "Steuerfreie Ausfuhrlieferung nach § 66 des tschechischen Gesetzes Nr. 235/2004 Slg. über die MwSt.",
    tuzemsko:
      "Übergang der Steuerschuld nach § 92a des tschechischen Gesetzes Nr. 235/2004 Slg. Die Steuer schuldet der Leistungsempfänger.",
  },
  hu: {
    euTovar: "Adómentes Közösségen belüli termékértékesítés a 235/2004. sz. cseh áfatörvény 64. §-a alapján.",
    euSluzba:
      "Szolgáltatás, amelynek teljesítési helye másik tagállam, a 235/2004. sz. cseh áfatörvény 9. § (1) bekezdése alapján. Az adót a vevő fizeti.",
    mimoEuSluzba:
      "Szolgáltatás, amelynek teljesítési helye az Európai Unión kívül van, a 235/2004. sz. cseh áfatörvény 9. § (1) bekezdése alapján — Csehországban nem tárgya az adónak.",
    trojstranny:
      "Háromszögügylet — egyszerűsített eljárás a 235/2004. sz. cseh áfatörvény 17. §-a alapján. Az adót a vevő fizeti.",
    vyvoz: "Adómentes termékexport a 235/2004. sz. cseh áfatörvény 66. §-a alapján.",
    tuzemsko: "Fordított adózás a 235/2004. sz. cseh áfatörvény 92a. §-a alapján. Az adót a vevő fizeti.",
  },
};

export function vetyPreneseniaCz(jazyk: unknown): VetyPreneseniaCz {
  return VETY_CZ[jazykDokladu(jazyk)];
}

/**
 * Veta k preneseniu / oslobodeniu na doklade českej firmy podľa druhu
 * prenesenia a plnenia faktúry. Služba odberateľovi mimo EÚ nie je „služba
 * v jiném členském státě“ a trojstranný obchod potrebuje vetu podľa § 17
 * (inak by doklad prostrednej osoby nemal náležitosť z § 17 odst. 6).
 */
export function vetaPreneseniaCz(
  typ: string | null | undefined,
  plnenie: string | null | undefined,
  jazyk: unknown,
): string {
  const v = vetyPreneseniaCz(jazyk);
  if (typ === "eu_b2b")
    return plnenie === "sluzba" ? v.euSluzba : plnenie === "trojstranny" ? v.trojstranny : v.euTovar;
  if (typ === "export") return plnenie === "sluzba" ? v.mimoEuSluzba : v.vyvoz;
  return v.tuzemsko;
}

/**
 * Zákonné vety, keď faktúru vystavuje **nemecká** firma (UStG).
 *
 * - `kleinunternehmer` — § 19 UStG, faktúra bez dane;
 * - `tuzemsko` — tuzemské prenesenie (Reverse-Charge, § 13b UStG);
 * - `euTovar` — oslobodené intrakomunitárne dodanie tovaru (§ 4 Nr. 1b
 *   v spojení s § 6a UStG), na doklade musí byť aj USt-IdNr. odberateľa;
 * - `euSluzba` — služba podnikateľovi z EÚ s miestom plnenia u neho
 *   (§ 3a Abs. 2 UStG), daň platí odberateľ (§ 14a Abs. 1 UStG);
 * - `vyvoz` — vývoz mimo EÚ (§ 4 Nr. 1a v spojení s § 6 UStG).
 *
 * Znenie je nemecké aj na doklade v inom jazyku okrem angličtiny: nemecký
 * Finanzamt číta nemecký text a § 14a UStG vyžaduje práve tieto formulácie.
 */
export type VetyDe = {
  kleinunternehmer: string;
  /** § 25b UStG — prostredná osoba v trojstrannom obchode, daň platí posledný odberateľ. */
  trojstranny: string;
  tuzemsko: string;
  euTovar: string;
  euSluzba: string;
  vyvoz: string;
};

const VETY_DE_DE: VetyDe = {
  kleinunternehmer: "Gemäß § 19 UStG wird keine Umsatzsteuer berechnet.",
  trojstranny:
    "Innergemeinschaftliches Dreiecksgeschäft gemäß § 25b UStG. Die Steuer schuldet der letzte Abnehmer.",
  tuzemsko: "Steuerschuldnerschaft des Leistungsempfängers (§ 13b UStG).",
  euTovar: "Steuerfreie innergemeinschaftliche Lieferung gemäß § 4 Nr. 1b UStG.",
  euSluzba: "Nicht im Inland steuerbare Leistung – Steuerschuldnerschaft des Leistungsempfängers.",
  vyvoz: "Steuerfreie Ausfuhrlieferung gemäß § 4 Nr. 1a UStG.",
};

/* Angličtina s nemeckým znením v zátvorke — zákonná formulácia nesmie chýbať. */
const VETY_DE_EN: VetyDe = {
  kleinunternehmer:
    "No VAT is charged under the small business scheme (Gemäß § 19 UStG wird keine Umsatzsteuer berechnet).",
  trojstranny:
    "Intra-Community triangular transaction – VAT is due from the final customer (Innergemeinschaftliches Dreiecksgeschäft gemäß § 25b UStG. Die Steuer schuldet der letzte Abnehmer).",
  tuzemsko: "Reverse charge – VAT liability of the recipient (Steuerschuldnerschaft des Leistungsempfängers, § 13b UStG).",
  euTovar: "Tax-exempt intra-Community supply of goods (Steuerfreie innergemeinschaftliche Lieferung gemäß § 4 Nr. 1b UStG).",
  euSluzba:
    "Reverse charge – service not taxable in Germany (Nicht im Inland steuerbare Leistung – Steuerschuldnerschaft des Leistungsempfängers).",
  vyvoz: "Tax-exempt export delivery (Steuerfreie Ausfuhrlieferung gemäß § 4 Nr. 1a UStG).",
};

export function vetyDe(jazyk: unknown = "de"): VetyDe {
  return jazykDokladu(jazyk) === "en" ? VETY_DE_EN : VETY_DE_DE;
}

/**
 * Veta k preneseniu / oslobodeniu na doklade nemeckej firmy podľa situácie,
 * ktorú rozlišuje faktúra (`reverse_charge_type` + `eu_plnenie`). Trojstranný
 * obchod má vlastnú vetu podľa § 25b Abs. 4 UStG — bez nej by daň za
 * posledného odberateľa neprešla. Bez prenesenia `null`.
 */
export function vetaPreneseniaDe(
  typ: string | null | undefined,
  euPlnenie: string | null | undefined,
  jazyk: unknown = "de",
): string | null {
  const v = vetyDe(jazyk);
  if (typ === "eu_b2b")
    return euPlnenie === "sluzba" ? v.euSluzba : euPlnenie === "trojstranny" ? v.trojstranny : v.euTovar;
  // Služba odberateľovi mimo EÚ nie je vývoz tovaru — v tuzemsku nie je zdaniteľná.
  if (typ === "export") return euPlnenie === "sluzba" ? v.euSluzba : v.vyvoz;
  if (typ === "domestic_69") return v.tuzemsko;
  return null;
}

/**
 * Predvolený jazyk dokladu podľa krajiny firmy, keď ho nedá faktúra ani
 * odberateľ. Nemecká firma fakturuje po nemecky, česká po česky (inak jej
 * faktúra vyšla celá po slovensky — „FAKTÚRA“, „Bankový prevod“, „Vystavené
 * cez Faktero“); ostatné ostávajú pri slovenčine.
 */
export function predvolenyJazykFirmy(country: string | null | undefined): JazykDokladu {
  const k = krajinaDane(country);
  return k === "DE" ? "de" : k === "CZ" ? "cs" : VYCHODZI_JAZYK;
}

/**
 * Predvolený jazyk všetkých dokladov firmy: nastavený vo Vzhľade faktúry
 * (`companies.invoice_language`), inak podľa krajiny firmy.
 */
export function jazykFirmyDokladov(
  company: { invoice_language?: string | null; country?: string | null } | null | undefined,
): JazykDokladu {
  const v = company?.invoice_language;
  return jeJazykDokladu(v) ? v : predvolenyJazykFirmy(company?.country);
}

/**
 * Jazyk nového dokladu (Tony 9. 12. 2026). Poradie: ručná voľba na doklade
 * > jazyk odberateľa (`customers.invoice_language`) > jazyk firmy
 * (`companies.invoice_language`) > krajina firmy (DE → de, CZ → cs, inak sk).
 * Neplatná hodnota na ktoromkoľvek stupni sa preskočí.
 */
export function vyberJazykDokladu(v: {
  rucne?: string | null;
  odberatel?: { invoice_language?: string | null } | null;
  firma?: { invoice_language?: string | null; country?: string | null } | null;
}): JazykDokladu {
  if (jeJazykDokladu(v.rucne)) return v.rucne;
  const o = v.odberatel?.invoice_language;
  if (jeJazykDokladu(o)) return o;
  return jazykFirmyDokladov(v.firma);
}

/**
 * Dátum na doklade — deň, mesiac, rok (nie „2026-10-11“). Po slovensky,
 * česky a maďarsky „11. 10. 2026“, po nemecky „11.10.2026“, po anglicky
 * „11/10/2026“. Prázdny alebo nečitateľný dátum vráti, ako prišiel.
 */
export function datumNaDoklade(v: unknown, jazyk: unknown = "sk"): string {
  const s = String(v ?? "").trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (!m) return s || "—";
  const [, r, mes, d] = m;
  const j = jazykDokladu(jazyk);
  if (j === "de") return `${d}.${mes}.${r}`;
  if (j === "en") return `${d}/${mes}/${r}`;
  return `${Number(d)}. ${Number(mes)}. ${r}`;
}

/*
  Merná jednotka na doklade. Formulár dáva predvolene slovenské „ks“ a
  „hod“ — na nemeckej faktúre z toho bolo „3 ks“. Bežné skratky sa preložia
  do jazyka dokladu, čokoľvek iné (m, kg, vlastný text) ostáva, ako je.
*/
const JEDNOTKY: Record<string, Partial<Record<JazykDokladu, string>>> = {
  ks: { de: "Stk.", en: "pcs", hu: "db" },
  kus: { de: "Stk.", en: "pcs", hu: "db" },
  hod: { de: "Std.", en: "h", hu: "óra" },
  hodina: { de: "Std.", en: "h", hu: "óra" },
  "deň": { de: "Tag", en: "day", hu: "nap", cs: "den" },
  den: { de: "Tag", en: "day", hu: "nap" },
  mes: { de: "Monat", en: "month", hu: "hó", cs: "měs." },
  "mesiac": { de: "Monat", en: "month", hu: "hónap", cs: "měsíc" },
  rok: { de: "Jahr", en: "year", hu: "év" },
};

export function jednotkaNaDoklade(unit: unknown, jazyk: unknown = "sk"): string {
  const s = String(unit ?? "").trim();
  const j = jazykDokladu(jazyk);
  return JEDNOTKY[s.toLowerCase()]?.[j] ?? s;
}

/**
 * Úvod opravného dokladu nad položkami („Dobropis k faktúre č. …“) v jazyku
 * dokladu. Predtým bol vždy po slovensky — nemecká Rechnungskorrektur niesla
 * „Dobropis k faktúre č. 20260001“. Nemecká firma volá dobropis
 * „Rechnungskorrektur“, ostatné v nemčine „Gutschrift“ (`dobropis-de.ts`).
 */
export function uvodOpravnehoDokladu(
  druh: "credit_note" | "debit_note",
  cislo: string,
  jazyk: unknown = "sk",
  krajina?: KrajinaDane | null,
): string {
  const tarchopis = druh === "debit_note";
  switch (jazykDokladu(jazyk)) {
    case "de":
      return tarchopis
        ? `Belastungsanzeige zur Rechnung Nr. ${cislo}`
        : `${krajina && krajina !== "DE" ? "Gutschrift" : "Rechnungskorrektur"} zur Rechnung Nr. ${cislo}`;
    case "en":
      return `${tarchopis ? "Debit note" : "Credit note"} for invoice No. ${cislo}`;
    case "cs":
      return `${tarchopis ? "Vrubopis" : "Dobropis"} k faktuře č. ${cislo}`;
    case "hu":
      return `${tarchopis ? "Terhelési értesítő" : "Jóváírás"} a(z) ${cislo} számú számlához`;
    default:
      return `${tarchopis ? "Ťarchopis" : "Dobropis"} k faktúre č. ${cislo}`;
  }
}
