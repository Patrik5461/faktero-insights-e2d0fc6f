/*
  Vzory faktúry s vlastným rozložením strany (Tony 11. 12. 2026, šiesty
  „Klasický s prevzatím“ 15. 12. 2026).

  Tony poslal päť predlôh faktúr, na ktoré sú jeho klienti zvyknutí z iných
  programov, a chcel „presne takéto isté vzory“. Kopíruje sa rozloženie —
  rámiky, pásy, poradie blokov, veľkosti písma —, nie cudzie značky: žiadne
  logá, názvy ani texty iných služieb.

  Obsah dokladu (nadpis podľa typu, sumy, rozpis DPH, zálohy, prenesenie,
  vety, pätička) sa nepočíta tu, ale v `pripravDoklad` (pdf-generator.server)
  — rovnaký pre všetky vzhľady. Tu sa len skladá strana:

   - ramikovy       — rámiky Dodávateľ / symboly / Odberateľ / Banka, dátumy
                      v rámčekoch, súčet po sadzbách, Vystavil s QR,
                      Rekapitulácia, dole Prevzal a Pečiatka,
   - minimalisticky — bodkované delenie na dva stĺpce, veľký nadpis, dole
                      tmavý pás IBAN / VS / splatnosť / suma a PAYME,
   - tabulkovy      — veľký rámik s poštovou adresou odberateľa, mriežka
                      dátumov, hrubý rámik s účtom a symbolmi, plná mriežka
                      položiek,
   - farebny        — zvislé popisky sekcií vo farbe firmy, farebný pás
                      s platobnými údajmi a QR, pás „Celkom k úhrade“,
   - pasovy         — farebné pásy: nadpis, IBAN, dlaždice dátumov,
                      hlavička tabuľky a box „K úhrade“ so sumou slovom.
   - prevzatie      — klasická faktúra s logom v strede hlavičky, rámikmi
                      Dodávateľ / Odberateľ, mriežkou dátumov a platby s QR,
                      tmavou hlavičkou tabuľky, pásom „Celkom k úhrade“
                      a dvoma podpismi dole — vyhotovil a prevzal s vetou
                      o prevzatí tovaru / služby (Tony 15. 12. 2026).

  Dlhá faktúra pokračuje na ďalších stranách s hlavičkou tabuľky, súčty sa
  nikdy nerozdelia. Veta o prenesení daňovej povinnosti musí byť na prvej
  strane — keď by vyšla až na druhej, generátor nakreslí doklad znova
  s vetou nad položkami (`prenesenieHore`).
*/
import {
  PDFDocument,
  PDFString,
  degrees,
  rgb,
  type PDFFont,
  type PDFImage,
  type PDFPage,
  type RGB,
} from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import type { DokladPdf, InvoicePdfInput } from "./pdf-generator.server";
import { nakresliVodotlacTest, qrAPayme } from "./pdf-generator.server";
import { jeTestovacia } from "./testovacia-firma";
import {
  ROBOTO_BOLD_BYTES,
  ROBOTO_REGULAR_BYTES,
  ellipsize,
  fmtQty,
  hexToRgb,
  wrapLines,
  zosvetli,
  darken,
} from "./pdf-pomocne";
import { datumNaDoklade, jednotkaNaDoklade, localeDokladu, type JazykDokladu } from "./faktura-jazyk";
import { vsVystavenej } from "@/lib/faktero/variabilny-symbol";
import { popisColnychUdajov } from "./colny-kod";
import { ucetZIbanu } from "./isdoc-export";
import { nazovBanky } from "./banka-z-iban";
import { formatujIban } from "./platobny-ucet";
import { farbaVzoru, type VzorSRozlozenim } from "./vzhlad-faktury";
import { webBezProtokolu } from "./pata-dokladu";
import { sumaSlovom } from "./suma-slovom";
import { druhPlnenia } from "./druh-plnenia";

const A4: [number, number] = [595.28, 841.89];
const SIRKA = A4[0];
const VYSKA = A4[1];
/** Spodok obsahu — pod ním je len pätička (text pätičky, číslo strany). */
const SPODOK = 36;

type Vysledok = { bajty: Uint8Array; prenesenieMimoPrvejStrany: boolean; pocetStran: number };

/* ─────────────────────────── popisky vzorov ─────────────────────────── */

/*
  Popisky, ktoré základný generátor nepotrebuje (konštantný symbol, kód
  banky, rekapitulácia…). Maďarčina berie anglické — doklad v nej je
  zriedkavý a anglické popisky sú zrozumiteľnejšie než chýbajúce.
*/
const PV_SK = {
  dodavatel: "Dodávateľ",
  odberatel: "Odberateľ",
  konecnyPrijemca: "Konečný príjemca",
  postovaAdresa: "Poštová adresa",
  miestoUrcenia: "Miesto určenia",
  ks: "Konštantný symbol",
  ss: "Špecifický symbol",
  vs: "Variabilný symbol",
  objednavka: "Objednávka č.",
  objednavkaCislo: "Objednávka číslo",
  cisloObjednavky: "Číslo objednávky",
  dodaciListCislo: "Dodací list číslo",
  zoDna: "zo dňa",
  banka: "Banka",
  cisloUctu: "Číslo účtu",
  kodBanky: "Kód banky",
  telefon: "Telefón",
  email: "E-mail",
  web: "Web",
  datumVyhotovenia: "Dátum vyhotovenia",
  datumDodaniaPlnenia: "Dátum dodania tovaru/služby",
  datumZdanPlnenia: "Dátum zdan. plnenia",
  oznacenieDodavky: "Označenie dodávky",
  cena: "Cena",
  percentoDph: "%DPH",
  celkom: "Celkom",
  sucet: "Súčet",
  spoluNaUhradu: "SPOLU NA ÚHRADU",
  vystavil: "Vystavil",
  vyhotovil: "Vyhotovil",
  fakturuVyhotovil: "Faktúru vyhotovil",
  prevzal: "Prevzal",
  odovzdal: "Odovzdal",
  peciatka: "Pečiatka",
  podpisAPeciatka: "Podpis a pečiatka",
  rekapitulaciaV: "Rekapitulácia v",
  zakladV: "Základ v",
  dphV: "DPH v",
  spoluSDphV: "Spolu s DPH v",
  sadzba: "Sadzba",
  urok:
    "Dovoľujeme si Vás upozorniť, že v prípade nedodržania termínu splatnosti uvedeného na faktúre Vám môžeme účtovať úrok z omeškania v dohodnutej, resp. zákonnej výške a zmluvnú pokutu (ak bola dohodnutá).",
  nazovAPopis: "Názov a popis položky",
  jednCenaBezDph: ["Jedn. cena", "bez DPH"],
  jednCenaSDph: ["Jedn. cena", "s DPH"],
  celkomSDph: "Celkom s DPH",
  mnozstvo: "Množstvo",
  zakladDph: "Základ DPH",
  vyskaDph: "Výška DPH",
  celkovaSuma: "Celková suma",
  uhradene: "Uhradené",
  sumaNaUhradu: "Suma na úhradu",
  poznamka: "Poznámka",
  fakturaCislo: "číslo",
  sposobDopravy: "Spôsob dopravy",
  sumaKUhrade: "Suma k úhrade",
  dodPlatPodmienky: "Dod. a plat. podmienky",
  pc: "P.č.",
  kodPolozky: ["Kód", "položky"],
  popis: "Popis",
  mj: "MJ",
  cenaZaJBezDph: ["Cena za j.", "bez DPH"],
  cenaZaJSDph: ["Cena za j.", "s DPH"],
  dphPercento: ["DPH", "%"],
  spoluBezDph: ["Spolu", "bez DPH"],
  dph: "DPH",
  celkovaCena: ["Celková", "cena"],
  zakladPreDph: "Základ pre DPH",
  celkovaSumaSDph: "Celková suma s DPH",
  celkovaFakturovanaSuma: "Celková fakturovaná suma k úhrade:",
  identifikacneUdaje: "IDENTIFIKAČNÉ ÚDAJE",
  platobneUdaje: "PLATOBNÉ ÚDAJE",
  fakturujemeVamZvislo: "FAKTURUJEME VÁM",
  rekapitulaciaZvislo: "REKAPITULÁCIA",
  kontaktneUdaje: "Kontaktné údaje",
  bankovyUcet: "Bankový účet",
  symbol: "Symbol",
  variabilny: "variabilný",
  konstantny: "konštantný",
  specificky: "špecifický",
  sposobPlatby: "Spôsob platby",
  kUhrade: "K úhrade",
  danovyDoklad: "daňový doklad",
  pocet: "Počet",
  mjKratko: "m. j.",
  cenaZaMj: "Cena za m. j.",
  bezDph: "Bez DPH",
  sadzbaDph: "Sadzba DPH",
  celkomKUhrade: "Celkom k úhrade:",
  peciatkaAPodpis: "Pečiatka a podpis:",
  vystavilA: "Vystavil(a)",
  popisPolozky: "Popis položky",
  cenaZaMJ: "Cena za MJ",
  celkomBezDph: "Celkom bez DPH",
  spolu: "Spolu",
  celkovaSumaBezDph: "Celková suma bez DPH",
  uhradeneZalohami: "Uhradené zálohami",
  platitelDph: "Platiteľ DPH",
  pdpPoznamka: "Prenesená daňová povinnosť. Daň odvedie zákazník.",
  zaplatitOnline: "Zaplatiť online",
  zlava: "Zľava",
  // Vzor „Klasický s prevzatím“ (15. 12. 2026).
  nazovPolozky: "Názov položky",
  rekapitulaciaDphV: "Rekapitulácia DPH v",
  slovom: "Slovom",
  vyhotovilPodpis: "Vyhotovil / pečiatka a podpis dodávateľa",
  prevzalPodpis: "Prevzal / pečiatka a podpis odberateľa",
  datumPrevzatia: "Dátum prevzatia",
  prevzatieTovar: "Podpisom odberateľ potvrdzuje prevzatie tovaru v požadovanej kvalite.",
  prevzatieSluzba: "Podpisom odberateľ potvrdzuje prevzatie služby v dohodnutej kvalite.",
  prevzatieOboje:
    "Podpisom odberateľ potvrdzuje prevzatie tovaru v požadovanej kvalite a služby v dohodnutej kvalite.",
};
type PopiskyVzorov = typeof PV_SK;

const PV_CS: PopiskyVzorov = {
  ...PV_SK,
  dodavatel: "Dodavatel",
  odberatel: "Odběratel",
  konecnyPrijemca: "Konečný příjemce",
  postovaAdresa: "Poštovní adresa",
  miestoUrcenia: "Místo určení",
  ks: "Konstantní symbol",
  ss: "Specifický symbol",
  vs: "Variabilní symbol",
  objednavka: "Objednávka č.",
  objednavkaCislo: "Objednávka číslo",
  cisloObjednavky: "Číslo objednávky",
  dodaciListCislo: "Dodací list číslo",
  zoDna: "ze dne",
  banka: "Banka",
  cisloUctu: "Číslo účtu",
  kodBanky: "Kód banky",
  telefon: "Telefon",
  datumVyhotovenia: "Datum vystavení",
  datumDodaniaPlnenia: "Datum uskutečnění plnění",
  datumZdanPlnenia: "Datum zdan. plnění",
  oznacenieDodavky: "Označení dodávky",
  sucet: "Součet",
  spoluNaUhradu: "CELKEM K ÚHRADĚ",
  vystavil: "Vystavil",
  vyhotovil: "Vystavil",
  fakturuVyhotovil: "Fakturu vystavil",
  prevzal: "Převzal",
  odovzdal: "Předal",
  peciatka: "Razítko",
  podpisAPeciatka: "Podpis a razítko",
  rekapitulaciaV: "Rekapitulace v",
  zakladV: "Základ v",
  dphV: "DPH v",
  spoluSDphV: "Celkem s DPH v",
  urok:
    "Dovolujeme si Vás upozornit, že v případě nedodržení data splatnosti uvedeného na faktuře Vám můžeme účtovat úrok z prodlení v dohodnuté, resp. zákonné výši a smluvní pokutu (byla-li sjednána).",
  nazovAPopis: "Název a popis položky",
  jednCenaBezDph: ["Jedn. cena", "bez DPH"],
  jednCenaSDph: ["Jedn. cena", "s DPH"],
  celkomSDph: "Celkem s DPH",
  celkom: "Celkem",
  mnozstvo: "Množství",
  vyskaDph: "Výše DPH",
  celkovaSuma: "Celková částka",
  uhradene: "Uhrazeno",
  sumaNaUhradu: "Částka k úhradě",
  poznamka: "Poznámka",
  sposobDopravy: "Způsob dopravy",
  sumaKUhrade: "Částka k úhradě",
  dodPlatPodmienky: "Dod. a plat. podmínky",
  kodPolozky: ["Kód", "položky"],
  cenaZaJBezDph: ["Cena za j.", "bez DPH"],
  cenaZaJSDph: ["Cena za j.", "s DPH"],
  spoluBezDph: ["Celkem", "bez DPH"],
  celkovaCena: ["Celková", "cena"],
  zakladPreDph: "Základ pro DPH",
  celkovaSumaSDph: "Celková částka s DPH",
  celkovaFakturovanaSuma: "Celková fakturovaná částka k úhradě:",
  identifikacneUdaje: "IDENTIFIKAČNÍ ÚDAJE",
  platobneUdaje: "PLATEBNÍ ÚDAJE",
  fakturujemeVamZvislo: "FAKTURUJEME VÁM",
  rekapitulaciaZvislo: "REKAPITULACE",
  kontaktneUdaje: "Kontaktní údaje",
  bankovyUcet: "Bankovní účet",
  variabilny: "variabilní",
  konstantny: "konstantní",
  specificky: "specifický",
  sposobPlatby: "Způsob platby",
  kUhrade: "K úhradě",
  danovyDoklad: "daňový doklad",
  cenaZaMj: "Cena za m. j.",
  celkomKUhrade: "Celkem k úhradě:",
  peciatkaAPodpis: "Razítko a podpis:",
  vystavilA: "Vystavil(a)",
  popisPolozky: "Popis položky",
  celkomBezDph: "Celkem bez DPH",
  spolu: "Celkem",
  celkovaSumaBezDph: "Celková částka bez DPH",
  uhradeneZalohami: "Uhrazeno zálohami",
  platitelDph: "Plátce DPH",
  pdpPoznamka: "Přenesená daňová povinnost. Daň odvede zákazník.",
  zaplatitOnline: "Zaplatit online",
  zlava: "Sleva",
  nazovPolozky: "Název položky",
  rekapitulaciaDphV: "Rekapitulace DPH v",
  slovom: "Slovy",
  vyhotovilPodpis: "Vystavil / razítko a podpis dodavatele",
  prevzalPodpis: "Převzal / razítko a podpis odběratele",
  datumPrevzatia: "Datum převzetí",
  prevzatieTovar: "Podpisem odběratel potvrzuje převzetí zboží v požadované kvalitě.",
  prevzatieSluzba: "Podpisem odběratel potvrzuje převzetí služby v dohodnuté kvalitě.",
  prevzatieOboje:
    "Podpisem odběratel potvrzuje převzetí zboží v požadované kvalitě a služby v dohodnuté kvalitě.",
};

const PV_EN: PopiskyVzorov = {
  ...PV_SK,
  dodavatel: "Supplier",
  odberatel: "Customer",
  konecnyPrijemca: "Final recipient",
  postovaAdresa: "Postal address",
  miestoUrcenia: "Place of delivery",
  ks: "Constant symbol",
  ss: "Specific symbol",
  vs: "Variable symbol",
  objednavka: "Order no.",
  objednavkaCislo: "Order number",
  cisloObjednavky: "Order number",
  dodaciListCislo: "Delivery note no.",
  zoDna: "dated",
  banka: "Bank",
  cisloUctu: "Account no.",
  kodBanky: "Bank code",
  telefon: "Phone",
  datumVyhotovenia: "Date of issue",
  datumDodaniaPlnenia: "Date of supply",
  datumZdanPlnenia: "Date of supply",
  oznacenieDodavky: "Description",
  cena: "Net",
  percentoDph: "VAT %",
  celkom: "Total",
  sucet: "Total",
  spoluNaUhradu: "TOTAL DUE",
  vystavil: "Issued by",
  vyhotovil: "Issued by",
  fakturuVyhotovil: "Invoice issued by",
  prevzal: "Received by",
  odovzdal: "Handed over by",
  peciatka: "Stamp",
  podpisAPeciatka: "Signature and stamp",
  rekapitulaciaV: "VAT summary in",
  zakladV: "Net in",
  dphV: "VAT in",
  spoluSDphV: "Total in",
  sadzba: "Rate",
  urok:
    "Please note that if the due date stated on this invoice is not met, we may charge late payment interest at the agreed or statutory rate and a contractual penalty (if agreed).",
  nazovAPopis: "Item and description",
  jednCenaBezDph: ["Unit price", "excl. VAT"],
  jednCenaSDph: ["Unit price", "incl. VAT"],
  celkomSDph: "Total incl. VAT",
  mnozstvo: "Quantity",
  zakladDph: "VAT base",
  vyskaDph: "VAT amount",
  celkovaSuma: "Total amount",
  uhradene: "Paid",
  sumaNaUhradu: "Amount due",
  poznamka: "Note",
  fakturaCislo: "number",
  sposobDopravy: "Shipping method",
  sumaKUhrade: "Amount due",
  dodPlatPodmienky: "Delivery and payment terms",
  pc: "No.",
  kodPolozky: ["Item", "code"],
  popis: "Description",
  mj: "Unit",
  cenaZaJBezDph: ["Unit price", "excl. VAT"],
  cenaZaJSDph: ["Unit price", "incl. VAT"],
  dphPercento: ["VAT", "%"],
  spoluBezDph: ["Total", "excl. VAT"],
  dph: "VAT",
  celkovaCena: ["Total", "price"],
  zakladPreDph: "VAT base",
  celkovaSumaSDph: "Total incl. VAT",
  celkovaFakturovanaSuma: "Total amount due:",
  identifikacneUdaje: "IDENTIFICATION",
  platobneUdaje: "PAYMENT DETAILS",
  fakturujemeVamZvislo: "INVOICED ITEMS",
  rekapitulaciaZvislo: "SUMMARY",
  kontaktneUdaje: "Contact details",
  bankovyUcet: "Bank account",
  symbol: "Reference",
  variabilny: "variable",
  konstantny: "constant",
  specificky: "specific",
  sposobPlatby: "Payment method",
  kUhrade: "Amount due",
  danovyDoklad: "tax document",
  pocet: "Qty",
  mjKratko: "Unit",
  cenaZaMj: "Unit price",
  bezDph: "Net",
  sadzbaDph: "VAT rate",
  celkomKUhrade: "Total due:",
  peciatkaAPodpis: "Stamp and signature:",
  vystavilA: "Issued by",
  popisPolozky: "Description",
  cenaZaMJ: "Unit price",
  celkomBezDph: "Net total",
  spolu: "Total",
  celkovaSumaBezDph: "Total excl. VAT",
  uhradeneZalohami: "Paid in advance",
  platitelDph: "VAT payer",
  pdpPoznamka: "Reverse charge. VAT to be accounted for by the customer.",
  zaplatitOnline: "Pay online",
  zlava: "Discount",
  nazovPolozky: "Item",
  rekapitulaciaDphV: "VAT summary in",
  slovom: "In words",
  vyhotovilPodpis: "Issued by / supplier's stamp and signature",
  prevzalPodpis: "Received by / customer's stamp and signature",
  datumPrevzatia: "Date of receipt",
  prevzatieTovar: "By signing, the customer confirms receipt of the goods in the required quality.",
  prevzatieSluzba: "By signing, the customer confirms receipt of the service in the agreed quality.",
  prevzatieOboje:
    "By signing, the customer confirms receipt of the goods in the required quality and of the service in the agreed quality.",
};

const PV_DE: PopiskyVzorov = {
  ...PV_EN,
  dodavatel: "Lieferant",
  odberatel: "Kunde",
  konecnyPrijemca: "Endempfänger",
  postovaAdresa: "Postanschrift",
  miestoUrcenia: "Lieferort",
  ks: "Konstantsymbol",
  ss: "Spezifisches Symbol",
  vs: "Verwendungszweck",
  objednavka: "Bestellung Nr.",
  objednavkaCislo: "Bestellnummer",
  cisloObjednavky: "Bestellnummer",
  dodaciListCislo: "Lieferschein Nr.",
  zoDna: "vom",
  banka: "Bank",
  cisloUctu: "Kontonummer",
  kodBanky: "Bankleitzahl",
  telefon: "Telefon",
  datumVyhotovenia: "Rechnungsdatum",
  datumDodaniaPlnenia: "Leistungsdatum",
  datumZdanPlnenia: "Leistungsdatum",
  oznacenieDodavky: "Bezeichnung",
  cena: "Netto",
  percentoDph: "USt %",
  celkom: "Gesamt",
  sucet: "Summe",
  spoluNaUhradu: "ZAHLBETRAG",
  vystavil: "Ausgestellt von",
  vyhotovil: "Ausgestellt von",
  fakturuVyhotovil: "Rechnung erstellt von",
  prevzal: "Empfangen",
  odovzdal: "Übergeben",
  peciatka: "Stempel",
  podpisAPeciatka: "Unterschrift und Stempel",
  rekapitulaciaV: "USt-Übersicht in",
  zakladV: "Netto in",
  dphV: "USt in",
  spoluSDphV: "Brutto in",
  sadzba: "Satz",
  urok:
    "Bei Überschreitung des Zahlungsziels können Verzugszinsen in vereinbarter bzw. gesetzlicher Höhe sowie eine Vertragsstrafe (sofern vereinbart) berechnet werden.",
  nazovAPopis: "Bezeichnung",
  jednCenaBezDph: ["Einzelpreis", "netto"],
  jednCenaSDph: ["Einzelpreis", "brutto"],
  celkomSDph: "Gesamt brutto",
  mnozstvo: "Menge",
  zakladDph: "Netto",
  vyskaDph: "USt",
  celkovaSuma: "Gesamtbetrag",
  uhradene: "Bezahlt",
  sumaNaUhradu: "Zahlbetrag",
  poznamka: "Hinweis",
  fakturaCislo: "Nr.",
  sposobDopravy: "Versandart",
  sumaKUhrade: "Zahlbetrag",
  dodPlatPodmienky: "Liefer- und Zahlungsbedingungen",
  pc: "Pos.",
  kodPolozky: ["Art.-", "Nr."],
  popis: "Bezeichnung",
  mj: "Einh.",
  cenaZaJBezDph: ["Einzelpreis", "netto"],
  cenaZaJSDph: ["Einzelpreis", "brutto"],
  dphPercento: ["USt", "%"],
  spoluBezDph: ["Gesamt", "netto"],
  dph: "USt",
  celkovaCena: ["Gesamt", "brutto"],
  zakladPreDph: "Netto",
  celkovaSumaSDph: "Gesamt brutto",
  celkovaFakturovanaSuma: "Zahlbetrag:",
  identifikacneUdaje: "ANGABEN",
  platobneUdaje: "ZAHLUNG",
  fakturujemeVamZvislo: "POSITIONEN",
  rekapitulaciaZvislo: "ÜBERSICHT",
  kontaktneUdaje: "Kontakt",
  bankovyUcet: "Bankkonto",
  symbol: "Referenz",
  variabilny: "Verwendungszweck",
  konstantny: "Konstantsymbol",
  specificky: "Spez. Symbol",
  sposobPlatby: "Zahlungsart",
  kUhrade: "Zahlbetrag",
  danovyDoklad: "Steuerbeleg",
  pocet: "Menge",
  mjKratko: "Einh.",
  cenaZaMj: "Einzelpreis",
  bezDph: "Netto",
  sadzbaDph: "USt-Satz",
  celkomKUhrade: "Zahlbetrag:",
  peciatkaAPodpis: "Stempel und Unterschrift:",
  vystavilA: "Ausgestellt von",
  popisPolozky: "Bezeichnung",
  cenaZaMJ: "Einzelpreis",
  celkomBezDph: "Gesamt netto",
  spolu: "Summe",
  celkovaSumaBezDph: "Gesamt netto",
  uhradeneZalohami: "Anzahlungen",
  platitelDph: "USt-pflichtig",
  pdpPoznamka: "Steuerschuldnerschaft des Leistungsempfängers.",
  zaplatitOnline: "Online bezahlen",
  zlava: "Rabatt",
  nazovPolozky: "Bezeichnung",
  rekapitulaciaDphV: "USt-Übersicht in",
  slovom: "In Worten",
  vyhotovilPodpis: "Ausgestellt von / Stempel und Unterschrift des Lieferanten",
  prevzalPodpis: "Empfangen von / Stempel und Unterschrift des Kunden",
  datumPrevzatia: "Empfangsdatum",
  prevzatieTovar: "Mit seiner Unterschrift bestätigt der Kunde den Empfang der Ware in der geforderten Qualität.",
  prevzatieSluzba: "Mit seiner Unterschrift bestätigt der Kunde die Abnahme der Leistung in der vereinbarten Qualität.",
  prevzatieOboje:
    "Mit seiner Unterschrift bestätigt der Kunde den Empfang der Ware in der geforderten Qualität und die Abnahme der Leistung in der vereinbarten Qualität.",
};

function popiskyVzorov(jazyk: JazykDokladu): PopiskyVzorov {
  if (jazyk === "cs") return PV_CS;
  if (jazyk === "de") return PV_DE;
  if (jazyk === "en" || jazyk === "hu") return PV_EN;
  return PV_SK;
}

/* ─────────────────────────────── plátno ─────────────────────────────── */

type Moznosti = { b?: boolean; c?: RGB; op?: number };

/** Strany dokladu a kurzor `y` (pdf-lib má počiatok vľavo dole). */
class Platno {
  pages: PDFPage[] = [];
  cur!: PDFPage;
  y = 0;
  /** Zavolá sa na začiatku každej ďalšej strany (napr. zvislé popisky). */
  naNovejStrane: (() => void) | null = null;
  constructor(
    readonly doc: PDFDocument,
    readonly font: PDFFont,
    readonly bold: PDFFont,
    /** Horný okraj ďalších strán. */
    readonly hore: number,
    readonly ink: RGB,
  ) {
    this.novaStrana();
  }
  novaStrana() {
    this.cur = this.doc.addPage(A4);
    this.pages.push(this.cur);
    this.y = VYSKA - this.hore;
    if (this.pages.length > 1) this.naNovejStrane?.();
  }
  /** Zmestí sa `n` bodov? Inak nová strana (true). */
  miesto(n: number): boolean {
    if (this.y - n < SPODOK) {
      this.novaStrana();
      return true;
    }
    return false;
  }
  f(b?: boolean) {
    return b ? this.bold : this.font;
  }
  w(s: string, size: number, b?: boolean) {
    return this.f(b).widthOfTextAtSize(s, size);
  }
  t(s: string, x: number, y: number, size: number, o: Moznosti = {}) {
    if (!s) return;
    this.cur.drawText(s, { x, y, size, font: this.f(o.b), color: o.c ?? this.ink, opacity: o.op });
  }
  /** Text zarovnaný doprava k `x`. */
  tr(s: string, x: number, y: number, size: number, o: Moznosti = {}) {
    this.t(s, x - this.w(s, size, o.b), y, size, o);
  }
  /** Text vycentrovaný na `x`. */
  tc(s: string, x: number, y: number, size: number, o: Moznosti = {}) {
    this.t(s, x - this.w(s, size, o.b) / 2, y, size, o);
  }
  /** Text skrátený trojbodkou na `max` bodov. */
  tm(s: string, x: number, y: number, size: number, max: number, o: Moznosti = {}) {
    this.t(ellipsize(s, this.f(o.b), size, max), x, y, size, o);
  }
  /** Najväčšia veľkosť písma do `max`, pri ktorej sa text zmestí do šírky. */
  velkost(s: string, size: number, max: number, b?: boolean, min = 6) {
    let v = size;
    while (v > min && this.w(s, v, b) > max) v -= 0.25;
    return v;
  }
  zalom(s: string, size: number, max: number, b?: boolean) {
    return wrapLines(String(s ?? ""), this.f(b), size, max);
  }
  /** Obdĺžnik — `y` je jeho spodný okraj. */
  r(x: number, y: number, w: number, h: number, o: { fill?: RGB; stroke?: RGB; sw?: number; dash?: number[] } = {}) {
    this.cur.drawRectangle({
      x,
      y,
      width: w,
      height: h,
      color: o.fill,
      borderColor: o.stroke,
      borderWidth: o.stroke ? (o.sw ?? 0.75) : 0,
      borderDashArray: o.dash,
    });
  }
  l(x1: number, y1: number, x2: number, y2: number, o: { c?: RGB; sw?: number; dash?: number[] } = {}) {
    this.cur.drawLine({
      start: { x: x1, y: y1 },
      end: { x: x2, y: y2 },
      color: o.c ?? this.ink,
      thickness: o.sw ?? 0.75,
      dashArray: o.dash,
    });
  }
  /** Zvislý text zdola nahor, vycentrovaný na úsek `dole`–`hore` (alebo zarovnaný hore). */
  zvislo(s: string, x: number, dole: number, hore: number, size: number, o: Moznosti & { hore?: boolean } = {}) {
    const w = this.w(s, size, o.b);
    if (hore - dole < w) return;
    this.cur.drawText(s, {
      x,
      y: o.hore ? hore - w : (dole + hore) / 2 - w / 2,
      size,
      font: this.f(o.b),
      color: o.c ?? this.ink,
      rotate: degrees(90),
    });
  }
  odkaz(x: number, y: number, w: number, h: number, url: string) {
    const annot = this.doc.context.register(
      this.doc.context.obj({
        Type: "Annot",
        Subtype: "Link",
        Rect: [x, y, x + w, y + h],
        Border: [0, 0, 0],
        A: { Type: "Action", S: "URI", URI: PDFString.of(url) },
      }),
    );
    this.cur.node.addAnnot(annot);
  }
  obrazok(img: PDFImage, x: number, y: number, maxW: number, maxH: number, zarovnanie: "l" | "c" | "r" = "l") {
    const k = Math.min(maxW / img.width, maxH / img.height, 1.5);
    const w = img.width * k;
    const h = img.height * k;
    const dx = zarovnanie === "c" ? (maxW - w) / 2 : zarovnanie === "r" ? maxW - w : 0;
    this.cur.drawImage(img, { x: x + dx, y: y + (maxH - h) / 2, width: w, height: h });
    return { w, h };
  }
}

/* ───────────────────────────── kontext ───────────────────────────── */

type Polozka = {
  nazov: string;
  /** Popis, zľava a colné údaje — každý riadok zvlášť. */
  popis: string[];
  mnozstvo: string;
  mj: string;
  cenaBez: string;
  cenaS: string;
  sadzba: string;
  zaklad: string;
  dph: string;
  spolu: string;
  pdp: boolean;
};

type Kontext = {
  pl: Platno;
  m: DokladPdf;
  input: InvoicePdfInput;
  P: PopiskyVzorov;
  jazyk: JazykDokladu;
  mena: string;
  logo: PDFImage | null;
  peciatka: PDFImage | null;
  qr: { png: PDFImage; payme: string | null } | null;
  akcent: RGB;
  sivy: RGB;
  svetly: RGB;
  ciara: RGB;
  biela: RGB;
  /** Suma s menou v jazyku dokladu. */
  s: (n: number) => string;
  /** Číslo bez meny. */
  c: (n: number) => string;
  polozky: Polozka[];
  datumy: { popis: string; hodnota: string; hlavny?: boolean }[];
  /** Platobné údaje (účet, symboly) sa tlačia — nie pri ponuke. */
  platba: boolean;
  banka: { iban: string; swift: string; nazov: string; ucet: string; kod: string };
  vs: string;
  ks: string;
  ss: string;
  objednavka: string;
  forma: string;
  vystavil: string;
  suhrn: Suhrn;
  prenesenieHotove: boolean;
  prenesenieMimo: boolean;
  prenesenieHore: boolean;
  husto: boolean;
};

type Suhrn = {
  /** Základ bez DPH spolu (po zľave a po odpočte zdanených záloh). */
  zaklad: number;
  dph: number;
  sDph: number;
  medzisucet: number;
  zlava: number;
  /** Nezdanená záloha, ktorá sa odpočíta od sumy. */
  zaloha: number;
  naUhradu: number;
  /** Popis sumy na úhradu podľa typu dokladu (UHRADENÉ, CELKOM, …). */
  popisUhrady: string | null;
  uhradeneDna: string | null;
  /** Riadky rozpisu DPH, ktoré majú základ alebo daň (bez nulových sadzieb). */
  sadzby: DokladPdf["rozpisDph"];
};

const r2 = (n: number) => Math.round(n * 100) / 100;

function pripravSuhrn(m: DokladPdf, P: PopiskyVzorov): Suhrn {
  const { invoice, rozpisDph, isPaid, typDokladu, lenOprava, dobropis, t } = m;
  const zaklad = rozpisDph.length ? r2(rozpisDph.reduce((a, r) => a + r.zaklad, 0)) : Number(invoice.subtotal ?? 0);
  const dph = m.rcNaDoklade ? 0 : r2(m.dphNaDoklade);
  return {
    zaklad,
    dph,
    sDph: r2(zaklad + dph),
    medzisucet: Number(invoice.subtotal ?? 0) + m.discount,
    zlava: m.discount,
    zaloha: m.zalohaNezdanena,
    naUhradu: m.naUhradu,
    popisUhrady: isPaid
      ? t.uhradene
      : typDokladu === "advance_payment"
        ? t.sumaNaUhradu
        : lenOprava || dobropis
          ? t.celkom
          : null,
    uhradeneDna: isPaid
      ? `${t.uhradeneDna} ${datumNaDoklade(m.paidDate, m.jazyk)} · ${m.sposobUhrady(invoice.payment_method)}`
      : null,
    sadzby: rozpisDph.filter((r) => r.zaklad || r.dph || r.pdp || r.odpocet),
  };
}

function pripravPolozky(m: DokladPdf, c: (n: number) => string): Polozka[] {
  const { items, jazyk, invoice, rcNaDoklade, stitokPdp, t } = m;
  const cenaJ = (n: number, q: number) => m.fmtCenaJ(n, "", q).replace(/ $/, "");
  return items.map((it: any) => {
    const q = Number(it.quantity);
    const pdp = Boolean(rcNaDoklade || it.prenesenie);
    const sadzba = Number(it.vat_rate ?? 0);
    const popis: string[] = [];
    if (it.description) popis.push(String(it.description));
    const zlava = Number(it.discount_percent ?? 0);
    if (zlava > 0)
      popis.push(`${t.zlava} ${new Intl.NumberFormat(localeDokladu(jazyk), { maximumFractionDigits: 2 }).format(zlava)} %`);
    const colne = popisColnychUdajov(it, POPIS_COLNYCH[jazyk] ?? POPIS_COLNYCH.sk);
    if (colne) popis.push(colne);
    // Jednotková cena s DPH zo sumy riadku — sedí so súčtom aj pri zľave riadku.
    const cenaS = q ? Number(it.total) / q : Number(it.unit_price) * (1 + (pdp ? 0 : sadzba) / 100);
    return {
      nazov: String(it.name ?? ""),
      popis,
      mnozstvo: fmtQty(it.quantity),
      mj: jednotkaNaDoklade(it.unit, jazyk),
      cenaBez: cenaJ(Number(it.unit_price), q),
      cenaS: cenaJ(cenaS, q),
      sadzba: pdp ? stitokPdp : `${String(sadzba).replace(".", ",")} %`,
      zaklad: c(Number(it.subtotal)),
      dph: pdp ? "—" : c(Number(it.vat_amount)),
      spolu: c(Number(it.total)),
      pdp,
    };
  });
  void invoice;
}

const POPIS_COLNYCH: Record<string, { kod: string; povod: string; hmotnost: string }> = {
  sk: { kod: "KN", povod: "pôvod", hmotnost: "hmotnosť" },
  cs: { kod: "KN", povod: "původ", hmotnost: "hmotnost" },
  en: { kod: "CN code", povod: "origin", hmotnost: "net weight" },
  de: { kod: "Zolltarifnr.", povod: "Ursprung", hmotnost: "Gewicht" },
  hu: { kod: "KN", povod: "származás", hmotnost: "tömeg" },
};

/** „FAKTÚRA“ → „Faktúra“ (vzory s nadpisom malými písmenami). */
function nadpisMalymi(s: string, jazyk: JazykDokladu) {
  const loc = localeDokladu(jazyk);
  const male = s.toLocaleLowerCase(loc);
  return male.charAt(0).toLocaleUpperCase(loc) + male.slice(1);
}

/** Číslo dokladu bez predpony „č.“ (vzory, kde je číslo hneď za nadpisom). */
function cisloBezPredpony(m: DokladPdf) {
  const p = `${m.t.cislo} `;
  return m.numberLabel.startsWith(p) ? m.numberLabel.slice(p.length) : m.numberLabel;
}

/* ───────────────────────── spoločné bloky ───────────────────────── */

type Stlpec = {
  w: number;
  hlavicka: string | string[];
  zarovnanie?: "l" | "r" | "c";
  /** Zarovnanie hlavičky, keď sa líši od hodnôt. */
  zarovnanieHlavicky?: "l" | "r" | "c";
  /** Hodnota bunky; stĺpec bez nej je stĺpec názvu (zalamuje názov a popis). */
  h?: (p: Polozka, i: number) => string;
  tucne?: boolean;
  /** Podfarbenie stĺpca (vzor farebný — stĺpec Celkom). */
  podklad?: RGB;
};

type StylTabulky = {
  x: number;
  pismo: number;
  pismoNazvu: number;
  pismoPopisu: number;
  pismoHlavicky: number;
  hlavickaTucne?: boolean;
  hlavickaFarba: RGB;
  hlavickaPodklad?: RGB;
  hlavickaVyska: number;
  farbaNazvu?: RGB;
  nazovTucne?: boolean;
  farbaPopisu: RGB;
  padX: number;
  padY: number;
  minVyska: number;
  /** Čiary okolo každej bunky (plná mriežka). */
  mriezka?: { c: RGB; sw: number };
  /** Hrubší rámik okolo hlavičky a celej tabuľky na strane. */
  ramik?: { c: RGB; sw: number };
  ciaraNadHlavickou?: { c: RGB; sw: number };
  ciaraPodHlavickou?: { c: RGB; sw: number };
  ciaraMedziRiadkami?: { c: RGB; sw: number };
  ciaraNaKonci?: { c: RGB; sw: number };
  zebra?: RGB;
  /** Riadok súčtu pod položkami (rovnaké stĺpce, tučne). */
  sucet?: (string | null)[];
  /** Po každom kuse tabuľky na strane (napr. bočné čiary rámika vzoru). */
  kusHotovy?: (hore: number, dole: number) => void;
  /** Nad hlavičkou tabuľky na ďalšej strane (napr. medzera). */
  pokracovanie?: () => void;
};

function kresliTabulku(k: Kontext, stlpce: Stlpec[], st: StylTabulky) {
  const { pl } = k;
  const sirka = stlpce.reduce((a, s) => a + s.w, 0);
  const xs: number[] = [];
  stlpce.reduce((x, s) => (xs.push(x), x + s.w), st.x);
  let kusHore = pl.y;

  const bunkaX = (i: number, text: string, size: number, b?: boolean, hlavicka = false) => {
    const s = stlpce[i];
    const z = (hlavicka ? s.zarovnanieHlavicky : undefined) ?? s.zarovnanie ?? (s.h ? "r" : "l");
    if (z === "r") return xs[i] + s.w - st.padX - pl.w(text, size, b);
    if (z === "c") return xs[i] + s.w / 2 - pl.w(text, size, b) / 2;
    return xs[i] + st.padX;
  };

  const hlavicka = () => {
    kusHore = pl.y;
    const top = pl.y;
    const h = st.hlavickaVyska;
    if (st.hlavickaPodklad) pl.r(st.x, top - h, sirka, h, { fill: st.hlavickaPodklad });
    if (st.ciaraNadHlavickou) pl.l(st.x, top, st.x + sirka, top, st.ciaraNadHlavickou);
    stlpce.forEach((s, i) => {
      const riadky = Array.isArray(s.hlavicka) ? s.hlavicka : [s.hlavicka];
      const lh = st.pismoHlavicky + 2;
      const y0 = top - h / 2 + ((riadky.length - 1) * lh) / 2 - st.pismoHlavicky * 0.35;
      riadky.forEach((r, j) => {
        const vel = pl.velkost(r, st.pismoHlavicky, s.w - 2, st.hlavickaTucne, 4.5);
        pl.t(r, bunkaX(i, r, vel, st.hlavickaTucne, true), y0 - j * lh, vel, { b: st.hlavickaTucne, c: st.hlavickaFarba });
      });
      if (st.mriezka) pl.r(xs[i], top - h, s.w, h, { stroke: st.mriezka.c, sw: st.mriezka.sw });
    });
    if (st.ramik) pl.r(st.x, top - h, sirka, h, { stroke: st.ramik.c, sw: st.ramik.sw });
    if (st.ciaraPodHlavickou) pl.l(st.x, top - h, st.x + sirka, top - h, st.ciaraPodHlavickou);
    pl.y = top - h;
  };

  const ukonciKus = () => {
    if (st.ramik) pl.r(st.x, pl.y, sirka, kusHore - pl.y, { stroke: st.ramik.c, sw: st.ramik.sw });
    st.kusHotovy?.(kusHore, pl.y);
  };

  const iNazvu = stlpce.findIndex((s) => !s.h);
  const sNazvu = stlpce[iNazvu];
  if (!k.polozky.length) return;
  pl.miesto(st.hlavickaVyska + st.minVyska + 4);
  hlavicka();
  k.polozky.forEach((p, idx) => {
    const sirkaTextu = sNazvu.w - st.padX * 2;
    const nazov = pl.zalom(p.nazov, st.pismoNazvu, sirkaTextu, st.nazovTucne);
    const popis = p.popis.flatMap((r) => pl.zalom(r, st.pismoPopisu, sirkaTextu));
    const textH =
      nazov.length * (st.pismoNazvu + 2) + (popis.length ? 1 + popis.length * (st.pismoPopisu + 1.5) : 0);
    const h = Math.max(st.minVyska, textH + st.padY * 2);
    if (pl.y - h < SPODOK) {
      ukonciKus();
      pl.novaStrana();
      st.pokracovanie?.();
      hlavicka();
    }
    const top = pl.y;
    if (st.zebra && idx % 2 === 1) pl.r(st.x, top - h, sirka, h, { fill: st.zebra });
    stlpce.forEach((s, i) => {
      if (s.podklad) pl.r(xs[i], top - h, s.w, h, { fill: s.podklad });
    });
    const zakl = top - st.padY - st.pismoNazvu * 0.85;
    let ty = zakl;
    for (const r of nazov) {
      pl.t(r, xs[iNazvu] + st.padX, ty, st.pismoNazvu, { b: st.nazovTucne, c: st.farbaNazvu });
      ty -= st.pismoNazvu + 2;
    }
    ty -= 1;
    for (const r of popis) {
      pl.t(r, xs[iNazvu] + st.padX, ty + 1, st.pismoPopisu, { c: st.farbaPopisu });
      ty -= st.pismoPopisu + 1.5;
    }
    stlpce.forEach((s, i) => {
      if (!s.h) return;
      const v = s.h(p, idx);
      const vel = pl.velkost(v, st.pismo, s.w - st.padX * 2 + 1, s.tucne, 5);
      pl.t(v, bunkaX(i, v, vel, s.tucne), zakl, vel, { b: s.tucne });
    });
    if (st.mriezka) stlpce.forEach((s, i) => pl.r(xs[i], top - h, s.w, h, { stroke: st.mriezka!.c, sw: st.mriezka!.sw }));
    pl.y = top - h;
    if (st.ciaraMedziRiadkami && idx < k.polozky.length - 1)
      pl.l(st.x, pl.y, st.x + sirka, pl.y, st.ciaraMedziRiadkami);
  });
  if (st.sucet) {
    const h = st.minVyska;
    if (pl.y - h < SPODOK) {
      ukonciKus();
      pl.novaStrana();
      st.pokracovanie?.();
      hlavicka();
    }
    const top = pl.y;
    if (st.ciaraMedziRiadkami) pl.l(st.x, top, st.x + sirka, top, st.ciaraMedziRiadkami);
    const zakl = top - h / 2 - st.pismo * 0.35;
    st.sucet.forEach((v, i) => {
      if (!v) return;
      const vel = pl.velkost(v, st.pismo, stlpce[i].w - st.padX * 2 + 1, true, 5);
      pl.t(v, bunkaX(i, v, vel, true), zakl, vel, { b: true });
    });
    pl.y = top - h;
  }
  if (st.ciaraNaKonci) pl.l(st.x, pl.y, st.x + sirka, pl.y, st.ciaraNaKonci);
  ukonciKus();
}

/**
 * Veta o prenesení daňovej povinnosti — tučne, cez celú šírku. Keď ju treba
 * mať nad položkami (`prenesenieHore`), kreslí ju vzor pred tabuľkou.
 */
function kresliPrenesenie(k: Kontext, x: number, w: number, size = 8.5) {
  const { pl, m } = k;
  if (!m.textPrenesenia || k.prenesenieHotove) return;
  const riadky = pl.zalom(m.textPrenesenia, size, w, true);
  pl.miesto(riadky.length * (size + 2.5) + 4);
  if (pl.cur !== pl.pages[0]) k.prenesenieMimo = true;
  for (const r of riadky) {
    pl.t(r, x, pl.y - size, size, { b: true });
    pl.y -= size + 2.5;
  }
  pl.y -= 4;
  k.prenesenieHotove = true;
}

/**
 * Vety pod súčtami (osobitné úpravy, zálohová nie je daňový doklad, režim
 * DPH), daň v domácej mene, poznámka a odkaz na platbu online — v tomto
 * poradí, zalamujú sa aj na ďalšiu stranu.
 */
function kresliTexty(
  k: Kontext,
  x: number,
  w: number,
  o: { size?: number; poznamkaPopis?: boolean; bezPoznamky?: boolean } = {},
) {
  const { pl, m, P } = k;
  const size = o.size ?? 8;
  const lh = size + 2.5;
  const blok = (text: string, b: boolean, c?: RGB) => {
    for (const r of pl.zalom(text, size, w, b)) {
      pl.miesto(lh);
      pl.t(r, x, pl.y - size, size, { b, c });
      pl.y -= lh;
    }
    pl.y -= 3;
  };
  if (m.textPrepoctuDph) blok(m.textPrepoctuDph, false, k.sivy);
  for (const v of m.vetyPodSuctami) blok(v, true);
  if (m.textDph) blok(m.textDph, true);
  if (m.invoice.notes && !o.bezPoznamky)
    blok(o.poznamkaPopis === false ? String(m.invoice.notes) : `${P.poznamka}: ${m.invoice.notes}`, false);
  if (m.kresliPlatbu && k.input.paymentLinkUrl) {
    const text = `${P.zaplatitOnline}: ${k.input.paymentLinkUrl}`;
    pl.miesto(lh);
    pl.tm(text, x, pl.y - size, size, w, { c: k.akcent });
    pl.odkaz(x, pl.y - size - 2, Math.min(w, pl.w(text, size)), size + 4, String(k.input.paymentLinkUrl));
    pl.y -= lh + 3;
  }
}

/** Je čo písať v bloku textov? (aby vzor vedel, či mu nechať miesto). */
function maTexty(k: Kontext, bezPoznamky = false) {
  const { m } = k;
  return Boolean(
    m.textPrepoctuDph ||
      m.vetyPodSuctami.length ||
      m.textDph ||
      (m.invoice.notes && !bezPoznamky) ||
      (m.kresliPlatbu && k.input.paymentLinkUrl),
  );
}

/** Tlačidlo PAYME s odkazom (otvorí bankovú aplikáciu s vyplneným príkazom). */
function kresliPayme(k: Kontext, x: number, y: number, w: number | null, h: number, farba: RGB, size = 7) {
  if (!k.qr?.payme) return;
  const { pl } = k;
  const popis = k.m.t.paymeTlacidlo;
  const sirka = w ?? pl.w(popis, size, true) + 14;
  pl.r(x, y, sirka, h, { fill: farba });
  pl.tc(popis, x + sirka / 2, y + h / 2 - size * 0.35, pl.velkost(popis, size, sirka - 6, true, 5), { b: true, c: k.biela });
  pl.odkaz(x, y, sirka, h, k.qr.payme);
}

/** Pätička na každej strane: text pätičky / „Vystavené cez Faktero“, číslo strany. */
function kresliPaty(k: Kontext, o: { vlavo?: string; ciara?: boolean; x?: number; w?: number } = {}) {
  const { pl, m } = k;
  const x = o.x ?? 32;
  const w = o.w ?? SIRKA - 64;
  const spodny = [m.footerText, m.pataDe].filter(Boolean).join(" · ");
  pl.pages.forEach((p, i) => {
    pl.cur = p;
    const strana = `${m.strana} ${i + 1} / ${pl.pages.length}`;
    const sw = pl.w(strana, 7);
    if (o.ciara) pl.l(x, 30, x + w, 30, { c: k.ciara, sw: 0.5 });
    pl.tr(strana, x + w, 20, 7, { c: k.sivy });
    let lx = x;
    if (o.vlavo) {
      pl.t(o.vlavo, x, 20, 7, { c: k.sivy });
      lx = x + pl.w(o.vlavo, 7) + 18;
    }
    if (spodny) {
      const max = x + w - sw - 16 - lx;
      const riadky = pl.zalom(spodny, 6.5, max);
      const dva =
        riadky.length > 2 ? [riadky[0], ellipsize(riadky.slice(1).join(" "), pl.font, 6.5, max)] : riadky;
      const stred = o.vlavo ? lx + max / 2 : 0;
      dva.forEach((r, j) => {
        if (o.vlavo) pl.tc(r, stred, 20 - j * 7.5, 6.5, { c: k.sivy });
        else pl.t(r, lx, 20 - j * 7.5, 6.5, { c: k.sivy });
      });
    }
  });
}

/** QR na platbu v rámčeku s popisom; `y` je spodok rámčeka. */
function kresliQrRamik(
  k: Kontext,
  x: number,
  y: number,
  velkost: number,
  o: { ramik?: RGB; popis?: "pod" | "zvislo" | null; farbaPopisu?: RGB; sw?: number } = {},
) {
  if (!k.qr) return;
  const { pl } = k;
  const pad = 4;
  if (o.ramik) pl.r(x, y, velkost + pad * 2, velkost + pad * 2, { stroke: o.ramik, sw: o.sw ?? 1 });
  pl.cur.drawImage(k.qr.png, { x: x + pad, y: y + pad, width: velkost, height: velkost });
  const popis = k.m.t.qrPlatba;
  if (o.popis === "pod") pl.tc(popis, x + velkost / 2 + pad, y - 8, 6, { b: true, c: o.farbaPopisu ?? k.sivy });
  if (o.popis === "zvislo") pl.zvislo(popis, x - 3, y, y + velkost + pad * 2, 6, { b: true, c: o.farbaPopisu ?? k.sivy });
}

/** Pečiatka do obdĺžnika (x, y = spodok). */
function kresliPeciatku(k: Kontext, x: number, y: number, w: number, h: number, zarovnanie: "l" | "c" | "r" = "c") {
  if (!k.peciatka || h < 20) return;
  k.pl.obrazok(k.peciatka, x, y, w, h, zarovnanie);
}

/** Riadky identifikátorov (IČO, DIČ, IČ DPH) — len vyplnené. */
function identifikatory(m: DokladPdf, d: { ico?: any; dic?: any; ic_dph?: any }): [string, string][] {
  const out: [string, string][] = [];
  if (d.ico) out.push([m.t.ico, String(d.ico)]);
  if (d.dic) out.push([m.t.dic, String(d.dic)]);
  if (d.ic_dph) out.push([m.t.icDph, String(d.ic_dph)]);
  return out;
}

/** Kontakty dodávateľa (telefón, e-mail, web) — len vyplnené. */
function kontakty(k: Kontext): [string, string][] {
  const { company, kontaktPaty } = k.m;
  const out: [string, string][] = [];
  // Telefón a e-mail zmenený na faktúre (`vystavil_*`) má prednosť pred firmou.
  if (kontaktPaty.phone) out.push([k.P.telefon, kontaktPaty.phone]);
  if (kontaktPaty.email) out.push([k.P.email, kontaktPaty.email]);
  if (company.website) out.push([k.P.web, webBezProtokolu(company.website)]);
  return out;
}

/* ───────────────────────────── vstup ───────────────────────────── */

export async function vykresliVzor(
  m: DokladPdf,
  input: InvoicePdfInput,
  prenesenieHore: boolean,
  husto: boolean,
): Promise<Vysledok> {
  const vzor = m.vzhlad as VzorSRozlozenim;
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const font = await doc.embedFont(ROBOTO_REGULAR_BYTES, { subset: true });
  const bold = await doc.embedFont(ROBOTO_BOLD_BYTES, { subset: true });
  const ink = rgb(0.07, 0.07, 0.08);
  const pl = new Platno(doc, font, bold, 36, ink);
  const P = popiskyVzorov(m.jazyk);
  const mena = String(m.invoice.currency ?? "EUR");

  const vlozObrazok = async (bajty?: Uint8Array | null, mime?: string | null) => {
    if (!bajty || !mime) return null;
    try {
      return mime.includes("png") ? await doc.embedPng(bajty) : await doc.embedJpg(bajty);
    } catch {
      return null; /* poškodený obrázok nesmie zabrániť vystaveniu dokladu */
    }
  };
  const logo = m.logoZapnute ? await vlozObrazok(input.logoBytes, input.logoMime) : null;
  const peciatka = m.kresliPeciatku ? await vlozObrazok(input.stampBytes, input.stampMime) : null;
  let qr: Kontext["qr"] = null;
  if (m.kresliPlatbu && m.kresliQr) {
    try {
      const { dataUrl, payme } = await qrAPayme(m);
      qr = { png: await doc.embedPng(dataUrl), payme };
    } catch {
      qr = null;
    }
  }

  const akcent = hexToRgb(farbaVzoru(vzor, m.company.invoice_accent_color)) ?? rgb(0.1, 0.3, 0.6);
  const c = (n: number) => m.fmt(n, "").replace(/ $/, "");
  const iban = String(m.company.iban ?? "").trim();
  const ucet = ucetZIbanu(iban);
  const { invoice, t } = m;
  const datumy: Kontext["datumy"] = input.metaOverride
    ? input.metaOverride.map(([popis, hodnota]) => ({ popis, hodnota: String(hodnota) }))
    : [
        { popis: t.datumVystavenia, hodnota: datumNaDoklade(invoice.issue_date, m.jazyk) },
        { popis: t.datumDodania, hodnota: datumNaDoklade(invoice.delivery_date, m.jazyk) },
        m.isPaid
          ? { popis: t.datumUhrady, hodnota: datumNaDoklade(m.paidDate, m.jazyk), hlavny: true }
          : { popis: t.datumSplatnosti, hodnota: datumNaDoklade(invoice.due_date, m.jazyk), hlavny: true },
      ];

  const k: Kontext = {
    pl,
    m,
    input,
    P,
    jazyk: m.jazyk,
    mena,
    logo,
    peciatka,
    qr,
    akcent,
    sivy: rgb(0.42, 0.45, 0.5),
    svetly: zosvetli(akcent, 0.85),
    ciara: rgb(0.78, 0.8, 0.83),
    biela: rgb(1, 1, 1),
    s: (n: number) => m.fmt(n, mena),
    c,
    polozky: pripravPolozky(m, c),
    datumy,
    platba: !input.hidePayment,
    banka: {
      iban: iban ? formatujIban(iban) : "",
      swift: String(m.company.swift ?? "").trim(),
      nazov: String(invoice.payment_bank_name ?? "").trim() || nazovBanky(iban) || "",
      ucet: ucet ? ucet.cislo : "",
      kod: ucet ? ucet.kodBanky : "",
    },
    vs: input.hidePayment ? "" : vsVystavenej(invoice) || "",
    ks: String(invoice.constant_symbol ?? "").trim(),
    ss: String(invoice.specific_symbol ?? "").trim(),
    objednavka: String(invoice.order_number ?? "").trim(),
    forma: input.hidePayment ? "" : m.sposobUhrady(invoice.payment_method),
    vystavil: m.kontaktPaty.vystavil,
    suhrn: pripravSuhrn(m, P),
    prenesenieHotove: false,
    prenesenieMimo: false,
    prenesenieHore,
    husto,
  };

  if (vzor === "ramikovy") vzorRamikovy(k);
  else if (vzor === "minimalisticky") vzorMinimalisticky(k);
  else if (vzor === "tabulkovy") vzorTabulkovy(k);
  else if (vzor === "farebny") vzorFarebny(k);
  else if (vzor === "prevzatie") vzorPrevzatie(k);
  else vzorPasovy(k);

  if (jeTestovacia(input.company)) nakresliVodotlacTest(pl.pages, bold);
  return { bajty: await doc.save(), prenesenieMimoPrvejStrany: k.prenesenieMimo, pocetStran: pl.pages.length };
}

/* ─────────────────────── 1. Rámikový účtovný ─────────────────────── */

function vzorRamikovy(k: Kontext) {
  const { pl, m, P, suhrn } = k;
  const { t, invoice } = m;
  const L = 32;
  const R = SIRKA - 32;
  const W = R - L;
  const lw = Math.round(W * 0.54);
  const navy = rgb(0.1, 0.14, 0.5);
  const sw = 0.8;
  const hrube = 1.6;

  // ── nadpis: názov firmy vľavo, „FAKTÚRA č. …“ vpravo ──
  let y = VYSKA - 30;
  let xNazvu = L;
  let vyskaLoga = 0;
  if (k.logo) {
    const r = pl.obrazok(k.logo, L, y - 26, 90, 26, "l");
    xNazvu = L + r.w + 10;
    vyskaLoga = 26;
  }
  const nazovFirmy = String(m.company.name ?? "");
  const nadpis = `${m.docLabel} ${m.numberLabel}`.trim();
  const velN = pl.velkost(nadpis, 13, W * 0.55, true, 8);
  const zakl = y - (vyskaLoga ? 17 : 11);
  pl.tm(nazovFirmy, xNazvu, zakl, 12, R - pl.w(nadpis, velN, true) - 16 - xNazvu, { b: true });
  pl.tr(nadpis, R, zakl, velN, { b: true, c: navy });
  let podY = zakl - 11;
  for (const r of m.podCislom) {
    pl.tr(r, R, podY, 7.5, { b: true, c: k.sivy });
    podY -= 9;
  }
  y = Math.min(zakl - 6, podY + 3);

  // ── A: dodávateľ | symboly, banka | odberateľ ──
  const dod = m.kartaDodavatela;
  const odb = m.kartaOdberatela;
  const pad = 8;
  const dRiadky: { s: string; size: number; b?: boolean; c?: RGB; gap?: number }[] = [];
  dRiadky.push({ s: `${P.dodavatel}:`, size: 7.5, c: navy });
  for (const r of pl.zalom(String(dod.name ?? ""), 10, lw - pad * 2, true)) dRiadky.push({ s: r, size: 10, b: true });
  for (const l of dod.lines) for (const r of pl.zalom(l, 9.5, lw - pad * 2, true)) dRiadky.push({ s: r, size: 9.5, b: true });
  dRiadky.push({ s: "", size: 4 });
  for (const [a, b] of identifikatory(m, dod)) dRiadky.push({ s: `${a}: ${b}`, size: 8.5, c: navy });
  for (const [a, b] of kontakty(k)) dRiadky.push({ s: `${a}: ${b}`, size: 8.5 });
  const hD = 10 + dRiadky.reduce((a, r) => a + r.size + 2, 0) + 4;

  const bankaRiadky: [string, string][] = k.platba && (k.banka.iban || k.banka.nazov)
    ? [
        [P.banka, k.banka.nazov],
        [t.swift, k.banka.swift],
        [t.iban, k.banka.iban],
        [P.cisloUctu, k.banka.ucet],
      ]
    : [];
  const hB = bankaRiadky.length ? bankaRiadky.length * 11 + 10 : 0;

  const symboly: [string, string][] = [];
  if (k.platba) {
    symboly.push([P.vs, k.vs]);
    symboly.push([P.ks, k.ks]);
    if (k.ss) symboly.push([P.ss, k.ss]);
  }
  symboly.push([P.objednavka, k.objednavka]);
  const hS = symboly.length * 11.5 + 8;

  const odbIds = identifikatory(m, odb);
  const odbMeno = pl.zalom(String(odb.name ?? ""), 10.5, W - lw - 40, true);
  const odbAdresa = odb.lines.flatMap((l) => pl.zalom(l, 10, W - lw - 40, true));
  const emaily = (odb.emaily ?? []).filter(Boolean);
  const hO =
    10 + Math.max(1, odbIds.length) * 10 + 6 + odbMeno.length * 12.5 + odbAdresa.length * 12.5 + emaily.length * 10 + 12;
  const hA = Math.max(hD + hB, hS + hO, 150);

  const top = y;
  pl.r(L, top - hA, W, hA, { stroke: ink(k), sw });
  pl.l(L + lw, top, L + lw, top - hA, { sw });
  let cy = top - 10;
  for (const r of dRiadky) {
    if (r.s) pl.tm(r.s, L + pad, cy - r.size * 0.8, r.size, lw - pad * 2, { b: r.b, c: r.c });
    cy -= r.size + 2;
  }
  if (hB) {
    pl.r(L, top - hA, lw, hB, { stroke: ink(k), sw: hrube });
    let by = top - hA + hB - 12;
    bankaRiadky.forEach(([a, b], i) => {
      pl.t(a, L + pad, by, 7.5);
      pl.tm(b, L + 78, by, 9.5, i === 3 && k.banka.kod ? lw - 170 : lw - 86);
      if (i === 3 && k.banka.kod) {
        pl.t(`${P.kodBanky}:`, L + lw - 90, by, 7.5);
        pl.tr(k.banka.kod, L + lw - pad, by, 9.5);
      }
      by -= 11;
    });
  }
  let sy = top - 12;
  for (const [a, b] of symboly) {
    pl.t(a + (a.endsWith(".") ? "" : ":"), L + lw + pad, sy, 8.5);
    if (a === P.objednavka) {
      pl.tm(b, L + lw + 95, sy, 8.5, 90);
      pl.t(`${P.zoDna}:`, L + lw + 190, sy, 8.5);
    } else pl.tr(b, R - 20, sy, 8.5);
    sy -= 11.5;
  }
  // Odberateľ — hrubý rámik od symbolov po spodok.
  const oTop = top - hS;
  pl.r(L + lw, top - hA, W - lw, hA - hS, { stroke: ink(k), sw: hrube });
  pl.t(`${P.odberatel}:`, L + lw + pad, oTop - 11, 7.5, { c: navy });
  let iy = oTop - 11;
  for (const [a, b] of odbIds) {
    pl.t(`${a}:`, L + lw + 85, iy, 8.5);
    pl.tr(b, R - 20, iy, 8.5);
    iy -= 10;
  }
  let oy = Math.min(iy, oTop - 21) - 4;
  for (const r of odbMeno) {
    pl.t(r, L + lw + 30, oy - 9, 10.5, { b: true });
    oy -= 12.5;
  }
  for (const r of odbAdresa) {
    pl.t(r, L + lw + 30, oy - 9, 10, { b: true });
    oy -= 12.5;
  }
  for (const e of emaily) {
    pl.tm(e, L + lw + 30, oy - 8, 8, W - lw - 40, { c: k.sivy });
    oy -= 10;
  }
  pl.y = top - hA;

  // ── B: dátumy v rámčekoch | konečný príjemca ──
  // Poradie ako v predlohe: vyhotovenia, splatnosti, dodania (modrou).
  const dat = k.input.metaOverride
    ? k.datumy
    : [
        { ...k.datumy[0], popis: P.datumVyhotovenia },
        k.datumy[2],
        { ...k.datumy[1], popis: P.datumDodaniaPlnenia, dodanie: true },
      ];
  const hDat = dat.length * 13.5 + 10 + (k.forma ? 16 : 0);
  const bTop = pl.y;
  pl.r(L, bTop - hDat, W, hDat, { stroke: ink(k), sw });
  pl.l(L + lw, bTop, L + lw, bTop - hDat, { sw });
  dat.forEach((d, i) => {
    const ry = bTop - 8 - i * 13.5;
    const druhy = Boolean((d as { dodanie?: boolean }).dodanie);
    pl.tm(`${d.popis}:`, L + 20, ry - 9.5, 9.5, lw - 140, { c: druhy ? navy : undefined });
    pl.r(L + lw - 112, ry - 12.5, 104, 12, { stroke: ink(k), sw: 0.6 });
    pl.tr(d.hodnota, L + lw - 12, ry - 9.5, 9.5, { c: druhy ? navy : undefined, b: d.hlavny });
  });
  if (k.forma) {
    const fy = bTop - hDat + 8;
    pl.t(`${t.formaUhrady}:`, L + 20, fy, 9.5);
    pl.tr(k.forma, L + lw - 12, fy, 9.5);
  }
  pl.t(`${P.konecnyPrijemca}:`, L + lw + pad, bTop - 13, 7.5, { c: navy });
  pl.y = bTop - hDat;

  // ── C: položky (Označenie dodávky | Cena | %DPH | DPH | Celkom) ──
  if (k.prenesenieHore) {
    pl.y -= 4;
    kresliPrenesenie(k, L + 8, W - 16, 8);
  }
  const xCena = L + 365;
  const xSadzba = L + 395;
  const xDph = L + 455;
  const xSpolu = R - 22;
  const bocne = (hore: number, dole: number) => {
    pl.l(L, hore, L, dole, { sw });
    pl.l(R, hore, R, dole, { sw });
  };
  // Detail pod názvom: množstvo × jednotková cena bez DPH (povinný údaj), za ním popis.
  const polozky = k.polozky.map((p) => ({
    ...p,
    popis: [
      `${p.mnozstvo} ${p.mj} × ${p.cenaBez} ${k.mena}${p.popis[0] ? `  ·  ${p.popis[0]}` : ""}`,
      ...p.popis.slice(1),
    ],
  }));
  const kk: Kontext = { ...k, polozky };
  const stlpce: Stlpec[] = [
    { w: 20, hlavicka: "", h: () => "" },
    { w: 300, hlavicka: P.oznacenieDodavky },
    { w: xCena - L - 320, hlavicka: P.cena, h: (p) => p.zaklad },
    { w: xSadzba - xCena, hlavicka: P.percentoDph, h: (p) => p.sadzba.replace(" ", "") },
    { w: xDph - xSadzba, hlavicka: P.dph, h: (p) => p.dph },
    { w: xSpolu - xDph, hlavicka: `${k.mena} ${P.celkom}`, h: (p) => p.spolu },
    { w: R - xSpolu, hlavicka: "", h: () => "" },
  ];
  if (k.polozky.length) {
    kresliTabulku(kk, stlpce, {
      x: L,
      pismo: 8,
      pismoNazvu: 9,
      pismoPopisu: 7,
      pismoHlavicky: 7.5,
      hlavickaFarba: ink(k),
      hlavickaVyska: 16,
      farbaNazvu: navy,
      farbaPopisu: k.sivy,
      padX: 0,
      padY: k.husto ? 1.5 : 3,
      minVyska: k.husto ? 11 : 14,
      ciaraNadHlavickou: { c: ink(k), sw },
      ciaraPodHlavickou: { c: ink(k), sw },
      kusHotovy: bocne,
    });
  }
  // Súhrn po sadzbách v stĺpcoch položiek + súčet + spolu na úhradu.
  const riadkySadzieb = suhrn.sadzby;
  const hSucty =
    8 + riadkySadzieb.length * 10 + 6 + 14 + (suhrn.zlava ? 12 : 0) + (suhrn.zaloha ? 12 : 0) + 22 + (suhrn.uhradeneDna ? 11 : 0);
  if (pl.miesto(hSucty)) pl.l(L, pl.y, R, pl.y, { sw });
  const sTop = pl.y;
  let ty = sTop - 12;
  for (const r of riadkySadzieb) {
    if (r.odpocet) {
      pl.t(`${t.odpocetZalohy} ${r.odpocet}`, L + 20, ty, 7.5, { c: k.sivy });
    }
    pl.tr(k.c(r.zaklad), xCena, ty, 7.5);
    pl.tr(r.pdp ? m.stitokPdp : `${String(r.sadzba).replace(".", ",")}%`, xSadzba, ty, 7.5);
    pl.tr(r.pdp ? "—" : k.c(r.dph), xDph, ty, 7.5);
    pl.tr(k.c(r.zaklad + (r.pdp ? 0 : r.dph)), xSpolu, ty, 7.5);
    ty -= 10;
  }
  if (riadkySadzieb.length) {
    ty -= 2;
    pl.l(L, ty + 6, R, ty + 6, { sw });
    ty -= 8;
  } else ty += 2;
  if (suhrn.zlava) {
    pl.t(t.medzisucet, L + 20, ty, 7.5);
    pl.tr(k.c(suhrn.medzisucet), xCena, ty, 7.5);
    ty -= 12;
    pl.t(t.zlava, L + 20, ty, 7.5);
    pl.tr(`− ${k.c(suhrn.zlava)}`, xCena, ty, 7.5);
    ty -= 12;
  }
  pl.t(P.sucet, L + 20, ty, 7.5);
  pl.tr(k.c(suhrn.zaklad), xCena, ty, 8);
  pl.tr(m.rcNaDoklade ? "—" : k.c(suhrn.dph), xDph, ty, 8);
  pl.tr(k.c(suhrn.sDph), xSpolu, ty, 8);
  ty -= 12;
  if (suhrn.zaloha) {
    pl.t(t.zuctovanaZaloha, L + 20, ty, 7.5);
    pl.tr(`− ${k.c(suhrn.zaloha)}`, xSpolu, ty, 8);
    ty -= 12;
  }
  ty -= 6;
  pl.t(suhrn.popisUhrady ?? P.spoluNaUhradu, L + 20, ty, 10, { b: true });
  pl.tr(k.c(suhrn.naUhradu), xSpolu, ty, 11, { b: true });
  ty -= 8;
  if (suhrn.uhradeneDna) {
    pl.tr(suhrn.uhradeneDna, xSpolu, ty - 4, 7.5, { b: true, c: k.sivy });
    ty -= 11;
  }
  pl.y = ty;
  pl.r(L, pl.y, W, sTop - pl.y, { stroke: ink(k), sw });

  // Prenesenie, vety a poznámka — riadok v rámiku pod súčtami.
  if ((m.textPrenesenia && !k.prenesenieHotove) || maTexty(k)) {
    const tTop = pl.y;
    pl.y -= 6;
    kresliPrenesenie(k, L + 20, W - 40, 8);
    kresliTexty(k, L + 20, W - 40, { size: 7.5 });
    const dole = pl.y;
    if (pl.cur === pl.pages[pl.pages.length - 1] && tTop > dole) pl.r(L, dole, W, tTop - dole, { stroke: ink(k), sw });
  }

  // ── D: Vystavil + QR, zápis v OR, upozornenie na úrok ──
  const zapis = String(m.zapisFirmy ?? "").trim();
  const urok = pl.zalom(P.urok, 6.5, W - 150);
  const zapisR = zapis ? pl.zalom(zapis, 6.5, W - 150) : [];
  const qrVel = k.husto ? 56 : 64;
  const hVys = Math.max(k.qr ? qrVel + 18 + (k.qr.payme ? 12 : 0) : 56, 26 + (zapisR.length + urok.length) * 8 + 26);
  pl.miesto(hVys);
  const vTop = pl.y;
  pl.r(L, vTop - hVys, W, hVys, { stroke: ink(k), sw });
  pl.t(`${P.vystavil}:`, L + 20, vTop - 20, 9.5);
  pl.tm(k.vystavil, L + 80, vTop - 20, 9.5, 200);
  if (k.qr) {
    kresliQrRamik(k, R - qrVel - 28, vTop - qrVel - 12, qrVel, { ramik: ink(k), popis: "zvislo", sw: 1.2 });
    kresliPayme(k, R - qrVel - 28, vTop - qrVel - 24, qrVel + 8, 10, navy, 5.5);
  }
  let zy = vTop - hVys + 8 + (urok.length - 1) * 8;
  const pis = (riadky: string[]) => {
    for (const r of riadky) {
      pl.t(r, L + 12, zy, 6.5);
      zy -= 8;
    }
  };
  zy = vTop - hVys + 10 + (urok.length + zapisR.length) * 8 + (zapisR.length ? 6 : 0);
  pis(zapisR);
  if (zapisR.length) zy -= 6;
  pis(urok);
  pl.y = vTop - hVys;

  // ── E: Rekapitulácia v mene ──
  if (m.rozpisDph.length) {
    const rows = m.rozpisDph;
    const hR = 22 + rows.length * 10 + rows.filter((r) => r.odpocet).length * 10 + 6;
    pl.miesto(hR);
    const rTop = pl.y;
    pl.r(L, rTop - hR, W, hR, { stroke: ink(k), sw });
    const xZ = L + 318;
    const xS = L + 365;
    const xD = L + 433;
    const xC = R - 14;
    let ry = rTop - 13;
    pl.t(`${P.rekapitulaciaV} ${k.mena}:`, L + 140, ry, 7.5);
    pl.tr(`${P.zakladV} ${k.mena}`, xZ, ry, 7.5);
    pl.tr(P.sadzba, xS, ry, 7.5);
    pl.tr(`${P.dphV} ${k.mena}`, xD, ry, 7.5);
    pl.tr(`${P.spoluSDphV} ${k.mena}`, xC, ry, 7.5);
    ry -= 11;
    for (const r of rows) {
      if (r.odpocet) {
        pl.t(`${t.odpocetZalohy} ${r.odpocet}`, L + 140, ry, 7.5, { c: k.sivy });
        ry -= 10;
      }
      pl.tr(k.c(r.zaklad), xZ, ry, 8.5);
      pl.tr(r.pdp ? m.stitokPdp : `${String(r.sadzba).replace(".", ",")}%`, xS, ry, 8.5);
      pl.tr(r.pdp && !m.oslobodenieDe ? "—" : k.c(r.dph), xD, ry, 8.5);
      pl.tr(k.c(r.zaklad + (r.pdp ? 0 : r.dph)), xC, ry, 8.5);
      ry -= 10;
    }
    pl.y = rTop - hR;
  }

  // ── F: Prevzal | Pečiatka (pri dodacom liste aj Odovzdal) ──
  const hF = k.husto ? 40 : 48;
  pl.miesto(hF);
  const fTop = pl.y;
  pl.r(L, fTop - hF, W, hF, { stroke: ink(k), sw });
  if (m.dodaciList) {
    pl.t(`${P.odovzdal}:`, L + 20, fTop - 18, 8.5);
    pl.t(`${P.prevzal}:`, L + W * 0.33, fTop - 18, 8.5);
  } else pl.t(`${P.prevzal}:`, L + 20, fTop - 18, 8.5);
  pl.t(`${P.peciatka} :`, L + lw + 8, fTop - 18, 8.5);
  kresliPeciatku(k, L + lw + 60, fTop - hF + 4, W - lw - 70, hF - 10, "l");
  pl.y = fTop - hF;

  kresliPaty(k);
  void invoice;
}

function ink(k: Kontext) {
  return k.pl.ink;
}

/* ─────────────────── 2. Minimalistický s pásom ─────────────────── */

function vzorMinimalisticky(k: Kontext) {
  const { pl, m, P, suhrn } = k;
  const { t } = m;
  const L = 46;
  const R = SIRKA - 44;
  const W = R - L;
  const xS = L + 245; // stred — bodkovaná zvislá čiara
  const bod = { c: rgb(0.35, 0.37, 0.4), sw: 0.7, dash: [1, 2] };
  const sivaCiara = rgb(0.72, 0.74, 0.77);

  // ── ľavý stĺpec: DODÁVATEĽ + logo ──
  const top = VYSKA - 26;
  let ly = top - 8;
  const sirkaL = xS - L - 12;
  let logoW = 0;
  if (k.logo) {
    const r = pl.obrazok(k.logo, xS - 12 - 112, top - 46, 112, 42, "r");
    logoW = r.w + 10;
  }
  pl.t(`${m.t.dodavatel}:`, L + 12, ly, 7.5, { b: true });
  ly -= 13;
  const dod = m.kartaDodavatela;
  for (const r of pl.zalom(String(dod.name ?? ""), 10, sirkaL - 12 - logoW)) {
    pl.t(r, L + 12, ly, 10);
    ly -= 12;
  }
  for (const l of dod.lines)
    for (const r of pl.zalom(l, 9.5, sirkaL - 12 - (ly > top - 50 ? logoW : 0))) {
      pl.t(r, L + 12, ly, 9.5);
      ly -= 11.5;
    }
  ly -= 9;
  for (const [a, b] of identifikatory(m, dod)) {
    pl.t(`${a}: ${b}`, L + 12, ly, 8.5);
    ly -= 10.5;
  }
  const zapis = String(dod.zapis ?? "").trim();
  if (zapis) {
    ly -= 4;
    for (const r of pl.zalom(zapis, 6.5, sirkaL - 12)) {
      pl.t(r, L + 12, ly, 6.5);
      ly -= 8;
    }
  }
  for (const [a, b] of kontakty(k)) {
    pl.tm(`${a}: ${b}`, L + 12, ly, 7.5, sirkaL - 12, { c: k.sivy });
    ly -= 9;
  }

  // ── pravý stĺpec: veľký nadpis ──
  const nadpis = `${nadpisMalymi(m.docLabel, m.jazyk)} ${cisloBezPredpony(m)}`.trim();
  const velN = pl.velkost(nadpis, 21, R - xS - 24, false, 11);
  pl.t(nadpis, xS + 35, top - 22, velN);
  let py = top - 32;
  for (const r of m.podCislom) {
    pl.tm(r, xS + 35, py, 7.5, R - xS - 40, { b: true, c: k.sivy });
    py -= 9;
  }
  const ciara1 = Math.min(top - 46, py - 2, ly + 4) ;
  const yOdb = Math.min(top - 46, py - 2);
  pl.l(xS, yOdb, R, yOdb, bod);

  // ODBERATEĽ
  const odb = m.kartaOdberatela;
  let oy = yOdb - 18;
  pl.t(`${m.t.odberatel}:`, xS + 35, oy, 7.5, { b: true });
  oy -= 18;
  for (const r of pl.zalom(String(odb.name ?? ""), 10.5, R - xS - 40)) {
    pl.t(r, xS + 35, oy, 10.5);
    oy -= 13;
  }
  oy -= 4;
  for (const l of odb.lines)
    for (const r of pl.zalom(l, 9.5, R - xS - 40)) {
      pl.t(r, xS + 35, oy, 9.5);
      oy -= 11.5;
    }
  for (const e of (odb.emaily ?? []).filter(Boolean)) {
    pl.tm(e, xS + 35, oy, 8.5, R - xS - 40);
    oy -= 11;
  }

  // Ľavý stĺpec dole: účet, symboly, forma úhrady.
  const lCiara = Math.min(ly + 2, ciara1) - 6;
  const bankRiadky: string[] = [];
  if (k.platba && k.banka.iban) {
    const ucet = k.banka.ucet ? `${k.banka.ucet}/${k.banka.kod}` : "";
    if (k.banka.nazov || ucet) bankRiadky.push([k.banka.nazov, ucet].filter(Boolean).join(": "));
    bankRiadky.push(`${t.iban} / ${t.swift}: ${k.banka.iban}${k.banka.swift ? ` / ${k.banka.swift}` : ""}`);
  }
  const symR: string[] = [];
  if (k.vs) symR.push(`${P.vs}: ${k.vs}`);
  if (k.ks) symR.push(`${P.ks}: ${k.ks}`);
  if (k.ss) symR.push(`${P.ss}: ${k.ss}`);
  if (k.objednavka) symR.push(`${P.cisloObjednavky}: ${k.objednavka}`);
  if (k.forma) symR.push(`${t.formaUhrady}: ${k.forma}`);

  // Pravý stĺpec dole: IČO/DIČ odberateľa vľavo, dátumy vpravo.
  const ids = identifikatory(m, odb);
  const hLava = 12 + bankRiadky.length * 10.5 + (bankRiadky.length ? 3 : 0) + symR.length * 10.5 + 8;
  const hPrava = 12 + Math.max(ids.length * 10.5, k.datumy.length * 10.5) + 8;
  const rCiara = oy - 8;
  const dno = Math.min(lCiara - hLava, rCiara - hPrava);
  // bodkované čiary
  pl.l(L, lCiara, xS, lCiara, bod);
  pl.l(xS, rCiara, R, rCiara, bod);
  let by = lCiara - 15;
  for (const r of bankRiadky) {
    pl.t(r, L + 12, by, pl.velkost(r, 8.5, sirkaL - 12, false, 6));
    by -= 10.5;
  }
  if (bankRiadky.length) by -= 3;
  for (const r of symR) {
    pl.tm(r, L + 12, by, 8.5, sirkaL);
    by -= 10.5;
  }
  let iy = rCiara - 15;
  for (const [a, b] of ids) {
    pl.t(`${a}: ${b}`, xS + 35, iy, 8);
    iy -= 10.5;
  }
  // Dátumy zarovnané na dvojbodku, hodnoty vpravo.
  const sirkaHodnot = Math.max(...k.datumy.map((d) => pl.w(d.hodnota, 8)));
  let dy = rCiara - 15;
  for (const d of k.datumy) {
    pl.tr(d.hodnota, R - 10, dy, 8);
    pl.tr(`${d.popis}:`, R - 14 - sirkaHodnot, dy, 8);
    dy -= 10.5;
  }
  pl.l(xS, top + 18, xS, dno, bod);
  pl.l(L, dno, R, dno, bod);
  pl.y = dno - 14;

  // ── položky ──
  if (k.prenesenieHore) kresliPrenesenie(k, L + 12, W - 24, 8);
  const stlpce: Stlpec[] = [
    { w: 190, hlavicka: P.nazovAPopis },
    { w: 55, hlavicka: P.mnozstvo, h: (p) => `${p.mnozstvo} ${p.mj}` },
    { w: 70, hlavicka: P.jednCenaBezDph, h: (p) => `${p.cenaBez} ${k.mena === "EUR" ? "€" : k.mena}` },
    { w: 40, hlavicka: P.dph, h: (p) => p.sadzba.replace(" ", ""), zarovnanie: "c" },
    { w: 67, hlavicka: P.jednCenaSDph, h: (p) => `${p.cenaS} ${k.mena === "EUR" ? "€" : k.mena}` },
    { w: W - 422, hlavicka: P.celkomSDph, h: (p) => `${p.spolu} ${k.mena === "EUR" ? "€" : k.mena}` },
  ];
  kresliTabulku(k, stlpce, {
    x: L,
    pismo: 8.5,
    pismoNazvu: 8.5,
    pismoPopisu: 7.5,
    pismoHlavicky: 8,
    hlavickaFarba: ink(k),
    hlavickaVyska: 26,
    farbaPopisu: k.sivy,
    padX: 8,
    padY: 9,
    minVyska: 28,
    ciaraPodHlavickou: { c: ink(k), sw: 1.4 },
    ciaraMedziRiadkami: { c: sivaCiara, sw: 0.6 },
    ciaraNaKonci: { c: ink(k), sw: 1.4 },
  });
  pl.y -= 4;

  // ── pod tabuľkou: poznámka vľavo | rekapitulácia a súčty vpravo ──
  const sadzby = suhrn.sadzby;
  const hPrav =
    20 + sadzby.length * 13 + 8 + 18 + (suhrn.zlava ? 15 : 0) + 15 + 18 + (suhrn.uhradeneDna ? 12 : 0) + 8;
  const mena = (n: number) => `${k.c(n)} ${k.mena === "EUR" ? "€" : k.mena}`;
  const hPodpis = m.dodaciList ? 88 : 70;
  const qrVel = 74;
  pl.miesto(Math.max(hPrav + hPodpis, qrVel + 30));
  const blokTop = pl.y;
  // pravý stĺpec — rekapitulácia
  let ry = blokTop - 18;
  const xZ = R - 80;
  const xV = R - 14;
  const xPop = R - 150;
  if (sadzby.length) {
    pl.tr(P.zakladDph, xZ, ry, 8.5);
    pl.tr(P.vyskaDph, xV, ry, 8.5);
    ry -= 6;
    pl.l(xPop - 50, ry, R - 6, ry, { c: k.sivy, sw: 0.5 });
    ry -= 11;
    for (const r of sadzby) {
      const pop = r.odpocet
        ? `${t.odpocetZalohy} ${r.odpocet}`
        : r.pdp
          ? `${P.dph} ${m.stitokPdp}`
          : `${P.dph} ${String(r.sadzba).replace(".", ",")}%`;
      pl.tr(pop, xPop, ry, pl.velkost(pop, 8.5, xPop - xS - 10));
      pl.tr(mena(r.zaklad), xZ, ry, 8.5);
      pl.tr(r.pdp && !m.oslobodenieDe ? "—" : mena(r.dph), xV, ry, 8.5);
      ry -= 13;
    }
    pl.l(xPop - 50, ry + 9, R - 6, ry + 9, { c: k.sivy, sw: 0.5 });
  }
  ry -= 12;
  if (suhrn.zlava) {
    pl.tr(`${t.zlava}:`, xZ - 20, ry, 9.5);
    pl.tr(`− ${mena(suhrn.zlava)}`, xV, ry, 9.5);
    ry -= 15;
  }
  pl.tr(`${P.celkovaSuma}:`, xZ - 20, ry, 11, { b: true });
  pl.tr(mena(suhrn.sDph), xV, ry, 11, { b: true });
  ry -= 16;
  const uhradene = r2(suhrn.zaloha + (m.isPaid ? suhrn.naUhradu : 0));
  const dobro = m.dobropis || m.lenOprava;
  if (!dobro) {
    pl.tr(`${P.uhradene}:`, xZ - 20, ry, 9.5);
    pl.tr(mena(uhradene), xV, ry, 9.5);
    ry -= 16;
    pl.tr(`${m.typDokladu === "advance_payment" ? nadpisMalymi(t.sumaNaUhradu, m.jazyk) : P.sumaNaUhradu}:`, xZ - 20, ry, 11, { b: true });
    pl.tr(mena(m.isPaid ? 0 : suhrn.naUhradu), xV, ry, 11, { b: true });
    ry -= 12;
  }
  if (suhrn.uhradeneDna) {
    pl.tr(suhrn.uhradeneDna, xV, ry, 7.5, { b: true, c: k.sivy });
    ry -= 12;
  }
  // podpis a pečiatka
  const podpisTop = ry - 4;
  pl.l(xS, podpisTop, R, podpisTop, bod);
  pl.t(`${P.podpisAPeciatka}:`, xS + 12, podpisTop - 18, 6.5);
  kresliPeciatku(k, xS + 50, podpisTop - hPodpis + (m.dodaciList ? 20 : 2), R - xS - 60, hPodpis - (m.dodaciList ? 42 : 24), "c");
  if (m.dodaciList) {
    // Dodací list: podpisy odovzdania a prevzatia pod pečiatkou.
    const yP = podpisTop - hPodpis + 4;
    const sirka = (R - xS - 36) / 2;
    [P.odovzdal, P.prevzal].forEach((popis, i) => {
      const x = xS + 12 + i * (sirka + 12);
      pl.l(x, yP + 8, x + sirka, yP + 8, { c: k.sivy, sw: 0.5 });
      pl.t(popis, x, yP, 6.5, { c: k.sivy });
    });
  }
  const pravyDole = podpisTop - hPodpis;

  // ľavý stĺpec — poznámka, vety, prenesenie, QR dole
  const pBak = pl.y;
  pl.y = blokTop - 10;
  kresliPrenesenie(k, L + 12, xS - L - 24, 7.5);
  kresliTexty(k, L + 12, xS - L - 24, { size: 7 });
  const lavyText = pl.y;
  const lavyDole = Math.min(lavyText - (k.qr ? qrVel + 14 : 0), pravyDole);
  if (k.qr) kresliQrRamik(k, L + 12, lavyDole + 2, qrVel, { ramik: rgb(0.75, 0.77, 0.8), popis: "zvislo", sw: 1 });
  const dole = Math.min(lavyDole, pravyDole);
  pl.l(xS, blokTop + 4, xS, dole, bod);
  pl.y = Math.min(dole, pBak) - 8;

  // ── tmavý pás: IBAN | VS | splatnosť | suma + PAYME ──
  if (k.platba && !dobro && !m.lenOprava) {
    const hP = 32;
    pl.miesto(hP + 4);
    const pTop = pl.y;
    const paymeW = k.qr?.payme ? 92 : 0;
    const pasW = W - (paymeW ? paymeW + 8 : 0);
    pl.r(L, pTop - hP, pasW, hP, { fill: k.akcent });
    const segmenty: [string, string][] = [
      [t.iban, k.banka.iban || "—"],
      [P.vs, k.vs || "—"],
      [m.isPaid ? t.datumUhrady : t.datumSplatnosti, m.isPaid ? datumNaDoklade(m.paidDate, m.jazyk) : datumNaDoklade(m.invoice.due_date, m.jazyk)],
      [P.sumaNaUhradu, mena(m.isPaid ? 0 : suhrn.naUhradu)],
    ];
    const sirky = [0.46, 0.18, 0.18, 0.18].map((x) => x * pasW);
    let sx = L;
    segmenty.forEach(([a, b], i) => {
      pl.t(a, sx + 9, pTop - 11, 6.5, { c: k.biela });
      const vel = pl.velkost(b, 10.5, sirky[i] - 16, true, 6);
      pl.t(b, sx + 9, pTop - 25, vel, { b: true, c: k.biela });
      sx += sirky[i];
      if (i < segmenty.length - 1) {
        // šípkový predel
        pl.cur.drawSvgPath(`M 0 0 L 5 ${hP / 2} L 0 ${hP}`, {
          x: sx - 3,
          y: pTop,
          borderColor: k.biela,
          borderWidth: 2.2,
        });
      }
    });
    if (paymeW) kresliPayme(k, R - paymeW, pTop - hP + 6, paymeW, hP - 12, rgb(0.05, 0.4, 0.96), 7);
    pl.y = pTop - hP - 6;
  }

  kresliPaty(k, { x: L, w: W });
}

/* ───────────────────── 3. Tabuľkový rámikový ───────────────────── */

function vzorTabulkovy(k: Kontext) {
  const { pl, m, P, suhrn } = k;
  const { t } = m;
  const L = 32;
  const R = SIRKA - 38;
  const W = R - L;
  const xM = L + Math.round(W * 0.5);
  const sw = 0.8;
  const hrube = 1.8;
  const top = VYSKA - 28;
  const pis = (s: string, x: number, y: number, size: number, o: Moznosti = {}) => pl.t(s, x, y, size, o);
  const podciarkni = (s: string, x: number, y: number, size: number) => {
    pis(s, x, y, size, { b: true });
    pl.l(x, y - 2.5, x + pl.w(s, size, true), y - 2.5, { sw: 0.9 });
  };

  // ── ľavá polovica: Dodávateľ, banka, vyhotovil, Odberateľ ──
  const dod = m.kartaDodavatela;
  const odb = m.kartaOdberatela;
  const xT = L + 15;
  const sirkaL = xM - xT - 12;
  let ly = top - 30;
  if (k.logo) {
    pl.obrazok(k.logo, xM - 130, top - 50, 120, 40, "r");
  }
  podciarkni(`${P.dodavatel} :`, L + 10, ly, 11);
  ly -= 14;
  for (const r of pl.zalom(String(dod.name ?? ""), 9.5, sirkaL)) {
    pis(r, xT, ly, 9.5);
    ly -= 11.5;
  }
  ly -= 14;
  for (const l of dod.lines)
    for (const r of pl.zalom(l, 9, sirkaL)) {
      pis(r, xT, ly, 9);
      ly -= 11;
    }
  const idL = (ids: [string, string][], y0: number) => {
    let y = y0;
    // IČO a DIČ vedľa seba, IČ DPH pod DIČ — ako v predlohe.
    const ico = ids.find(([a]) => a === t.ico);
    const ost = ids.filter(([a]) => a !== t.ico);
    if (ico) {
      pis(`${ico[0]}: `, xT, y, 9);
      pis(ico[1], xT + pl.w(`${ico[0]}: `, 9), y, 9, { b: true });
    }
    ost.forEach(([a, b], i) => {
      const x2 = xT + 92;
      const yy = y - i * 11;
      pis(`${a}: `, x2, yy, 9);
      pis(b, x2 + pl.w(`${a}: `, 9), yy, 9, { b: true });
    });
    y -= Math.max(1, ost.length) * 11;
    return y;
  };
  ly = idL(identifikatory(m, dod), ly);
  const zapis = String(dod.zapis ?? "").trim();
  for (const r of zapis ? pl.zalom(zapis, 8, sirkaL) : []) {
    pis(r, xT, ly, 8);
    ly -= 10;
  }
  ly -= 10;
  if (k.platba && (k.banka.nazov || k.banka.swift)) {
    const odsad = Math.max(48, pl.w(`${t.swift} :`, 9) + 8);
    if (k.banka.nazov) {
      pis(`${P.banka} :`, xT, ly, 9);
      pl.tm(k.banka.nazov, xT + odsad, ly, 9, sirkaL - odsad);
      ly -= 11;
    }
    if (k.banka.swift) {
      pis(`${t.swift} :`, xT, ly, 9);
      pis(k.banka.swift, xT + odsad, ly, 9);
      ly -= 11;
    }
    ly -= 8;
  }
  for (const [a, b] of kontakty(k)) {
    pis(`${a} :`, xT, ly, 8.5);
    pl.tm(b, xT + 48, ly, 8.5, sirkaL - 48);
    ly -= 10.5;
  }
  ly -= 6;
  pis(`${P.fakturuVyhotovil} :`, xT, ly, 9);
  pl.tm(k.vystavil, xT + 130, ly, 9, sirkaL - 130);
  ly -= 22;
  podciarkni(`${P.odberatel} :`, L + 10, ly, 11);
  ly -= 13;
  for (const r of pl.zalom(String(odb.name ?? ""), 9, sirkaL)) {
    pis(r, xT, ly, 9);
    ly -= 11;
  }
  for (const l of odb.lines)
    for (const r of pl.zalom(l, 9, sirkaL)) {
      pis(r, xT, ly, 9);
      ly -= 11;
    }
  ly -= 14;
  ly = idL(identifikatory(m, odb), ly);
  ly -= 6;
  const lavyDole = ly;

  // ── pravá polovica ──
  const nadpis = `${nadpisMalymi(m.docLabel, m.jazyk)} ${P.fakturaCislo} :`;
  const cislo = cisloBezPredpony(m);
  const velC = pl.velkost(cislo, 17, (R - xM) * 0.55, true, 9);
  const velN = pl.velkost(nadpis, 12.5, R - xM - 10 - pl.w(cislo, velC, true) - 12, true, 7);
  pis(nadpis, xM + 5, top - 24, velN, { b: true });
  pl.tr(cislo, R - 4, top - 24, velC, { b: true });
  let pc = top - 36;
  for (const r of m.podCislom) {
    pl.tr(r, R - 4, pc, 7, { b: true, c: k.sivy });
    pc -= 8.5;
  }
  const yObj = Math.min(top - 32, pc + 4);
  pl.l(xM, yObj, R, yObj, { sw });
  pis(`${P.objednavkaCislo} : ${k.objednavka}`, xM + 3, yObj - 9, 6.5);
  pis(`${P.dodaciListCislo} :`, xM + (R - xM) * 0.5, yObj - 9, 6.5);
  const yPost = yObj - 12;
  pl.l(xM, yPost, R, yPost, { sw });

  // Poštová adresa — rámik presahuje stred doľava ako v predlohe.
  const xP = xM - 22;
  const postMeno = pl.zalom(String(odb.name ?? ""), 11, R - xP - 60, true);
  const postAdr = odb.lines.flatMap((l) => pl.zalom(l, 10.5, R - xP - 60));
  const emaily = (odb.emaily ?? []).filter(Boolean);
  const hPost = Math.max(150, 60 + postMeno.length * 13 + postAdr.length * 13 + emaily.length * 11 + 30);

  // dátumy, forma úhrady, doprava, platobný rámik, podmienky
  const datumy = k.datumy.slice(0, 4);
  const hDatHlav = 20;
  const hDatHod = 22;
  const hRiadok = 13;
  const platobne: [string, string][] = k.platba
    ? [
        [P.cisloUctu, k.banka.ucet ? `${k.banka.ucet}/${k.banka.kod}` : ""],
        [t.iban, k.banka.iban],
        // Dobropis a oprava podľa § 25a sa neuhrádzajú — bez riadku so sumou.
        ...(m.dobropis || m.lenOprava ? [] : ([[P.sumaKUhrade, k.c(m.isPaid ? 0 : suhrn.naUhradu)]] as [string, string][])),
      ]
    : [];
  const hPlat = platobne.length ? platobne.length * hRiadok + 26 : 0;
  const hPrava = 12 + hPost + hDatHlav + hDatHod + (k.forma ? hRiadok : 0) + hRiadok + hPlat + hRiadok;
  const bottom = Math.min(top - hPrava, lavyDole - 22);
  // veľký rámik
  pl.r(L, bottom, W, top - bottom, { stroke: ink(k), sw });
  pl.l(xM, top, xM, yPost, { sw });

  const postTop = yPost;
  const postDole = postTop - hPost;
  pl.r(xP, postDole, R - xP, hPost, { stroke: ink(k), sw });
  podciarkni(`${P.postovaAdresa}:`, xP + 4, postTop - 14, 10);
  let py2 = postTop - 50;
  for (const r of postMeno) {
    pis(r, xP + 38, py2, 11, { b: true });
    py2 -= 13;
  }
  for (const r of postAdr) {
    pis(r, xP + 38, py2, 10.5);
    py2 -= 13;
  }
  for (const e of emaily) {
    pl.tm(e, xP + 38, py2, 8.5, R - xP - 44, { c: k.sivy });
    py2 -= 11;
  }

  // mriežka dátumov
  let gy = postDole;
  const n = Math.max(1, datumy.length);
  const bw = (R - xM) / n;
  datumy.forEach((d, i) => {
    const x = xM + i * bw;
    pl.r(x, gy - hDatHlav, bw, hDatHlav, { stroke: ink(k), sw });
    pl.r(x, gy - hDatHlav - hDatHod, bw, hDatHod, { stroke: ink(k), sw });
    pl.tc(d.popis, x + bw / 2, gy - 9, pl.velkost(d.popis, 6.5, bw - 6, d.hlavny), { b: d.hlavny });
    pl.tc(d.hodnota, x + bw / 2, gy - hDatHlav - 16, d.hlavny ? 12 : 11, { b: d.hlavny });
  });
  gy -= hDatHlav + hDatHod;
  const riadok = (popis: string, hodnota: string, size = 10, b = false) => {
    pl.r(xM, gy - hRiadok, R - xM, hRiadok, { stroke: ink(k), sw });
    pl.tr(`${popis} :`, xM + (R - xM) * 0.42, gy - 9.5, 6.5);
    pl.tm(hodnota, xM + (R - xM) * 0.44, gy - 10, size, (R - xM) * 0.54, { b });
    gy -= hRiadok;
  };
  if (k.forma) riadok(t.formaUhrady, k.forma);
  riadok(P.sposobDopravy, String(m.invoice.delivery_method ?? ""), 9);
  if (platobne.length) {
    const pTop = gy;
    for (const [a, b] of platobne) {
      pl.l(xM, gy - hRiadok, R, gy - hRiadok, { sw: 0.5 });
      pl.tr(`${a} :`, xM + (R - xM) * 0.42, gy - 9.5, 6.5);
      pl.t(b, xM + (R - xM) * 0.44, gy - 10, pl.velkost(b, 9.5, (R - xM) * 0.55, true), { b: true });
      gy -= hRiadok;
    }
    const sym: [string, string][] = [
      [P.vs, k.vs],
      [P.ks, k.ks],
      [P.ss, k.ss],
    ];
    const sw3 = (R - xM) / 3;
    sym.forEach(([a, b], i) => {
      const x = xM + i * sw3;
      pl.r(x, gy - 13, sw3, 13, { stroke: ink(k), sw: 0.5 });
      pl.r(x, gy - 26, sw3, 13, { stroke: ink(k), sw: 0.5 });
      pl.tc(a, x + sw3 / 2, gy - 9, pl.velkost(a, 6.5, sw3 - 4));
      pl.tc(b, x + sw3 / 2, gy - 22.5, 9.5, { b: true });
    });
    gy -= 26;
    pl.r(xM + 1, gy, R - xM - 2, pTop - gy, { stroke: ink(k), sw: hrube });
  }
  pl.l(xM, gy - hRiadok, R, gy - hRiadok, { sw: 0.5 });
  pis(`${P.dodPlatPodmienky} :`, xM + 3, gy - 9.5, 6.5);
  pl.l(xM, postDole, xM, bottom, { sw });
  // Konečný príjemca, Miesto určenia — vľavo dole v rámiku
  pis(`${P.konecnyPrijemca} :`, L + 10, bottom + 20, 9);
  pis(`${P.miestoUrcenia} :`, L + 10, bottom + 7, 9);
  pl.y = bottom - 16;

  // ── Fakturujeme Vám ──
  if (k.prenesenieHore) kresliPrenesenie(k, L, W, 8);
  const uvod = String(m.invoice.intro_note ?? "").trim();
  if (uvod) {
    for (const r of pl.zalom(uvod, 11, W, true)) {
      pl.miesto(14);
      pis(r, L, pl.y - 6, 11, { b: true });
      pl.y -= 14;
    }
    pl.y -= 2;
  }

  // ── tabuľka s plnou mriežkou ──
  const st: Stlpec[] = [
    { w: 15, hlavicka: P.pc, h: (_p, i) => String(i + 1), zarovnanie: "c" },
    { w: 36, hlavicka: P.kodPolozky, h: () => "" },
    { w: 120, hlavicka: P.popis },
    { w: 38, hlavicka: P.mnozstvo, h: (p) => p.mnozstvo },
    { w: 20, hlavicka: P.mj, h: (p) => p.mj, zarovnanie: "c" },
    { w: 50, hlavicka: P.cenaZaJBezDph, h: (p) => p.cenaBez },
    { w: 50, hlavicka: P.cenaZaJSDph, h: (p) => p.cenaS },
    { w: 18, hlavicka: P.dphPercento, h: (p) => (p.pdp ? m.stitokPdp : p.sadzba.replace(/ %/, "")), zarovnanie: "c" },
    { w: 52, hlavicka: P.spoluBezDph, h: (p) => p.zaklad },
    { w: 48, hlavicka: P.dph, h: (p) => p.dph },
    { w: W - 447, hlavicka: P.celkovaCena, h: (p) => p.spolu },
  ];
  kresliTabulku(k, st, {
    x: L,
    pismo: 7,
    pismoNazvu: 7.5,
    pismoPopisu: 6.5,
    pismoHlavicky: 6.5,
    hlavickaFarba: ink(k),
    hlavickaVyska: 24,
    farbaPopisu: k.sivy,
    padX: 2.5,
    padY: 3,
    minVyska: 13,
    mriezka: { c: ink(k), sw: 0.5 },
    ramik: { c: ink(k), sw: 1.6 },
  });

  // ── súčty vpravo ──
  const sadzby = suhrn.sadzby;
  const xL = L + W * 0.43;
  const hSuct = sadzby.length * 26 + (suhrn.zlava ? 26 : 0) + (suhrn.zaloha ? 13 : 0) + 22 + 24 + (suhrn.uhradeneDna ? 12 : 0) + 8;
  pl.miesto(hSuct);
  let sy = pl.y - 13;
  if (suhrn.zlava) {
    pl.tr(`${t.medzisucet} :`, R - 75, sy, 10);
    pl.tr(k.c(suhrn.medzisucet), R - 4, sy, 9);
    sy -= 13;
    pl.tr(`${t.zlava} :`, R - 75, sy, 10);
    pl.tr(`− ${k.c(suhrn.zlava)}`, R - 4, sy, 9);
    sy -= 13;
  }
  for (const r of sadzby) {
    const sad = r.pdp ? m.stitokPdp : `${String(r.sadzba).replace(".", ",")} %`;
    const pred = r.odpocet ? `${t.odpocetZalohy} ${r.odpocet} · ` : "";
    pl.tr(`${pred}${P.zakladPreDph}  ${sad} :`, R - 75, sy, 10);
    pl.tr(k.c(r.zaklad), R - 4, sy, 9);
    sy -= 13;
    pl.tr(`${P.dph}  ${sad} :`, R - 75, sy, 10);
    pl.tr(r.pdp && !m.oslobodenieDe ? "—" : k.c(r.dph), R - 4, sy, 9);
    sy -= 13;
  }
  sy -= 2;
  pl.l(xL, sy + 9, R, sy + 9, { sw: 0.8 });
  sy -= 5;
  pis(P.celkovaSumaSDph, xL, sy, 10, { b: true });
  pl.tr(k.c(suhrn.sDph), R - 4, sy, 10, { b: true });
  sy -= 9;
  if (suhrn.zaloha) {
    sy -= 4;
    pis(t.zuctovanaZaloha, xL, sy, 9.5);
    pl.tr(`− ${k.c(suhrn.zaloha)}`, R - 4, sy, 9.5);
    sy -= 9;
  }
  pl.l(xL, sy, R, sy, { sw: 0.8 });
  sy -= 15;
  pis(
    suhrn.popisUhrady ? `${suhrn.popisUhrady}: ${k.mena}` : `${P.celkovaFakturovanaSuma} ${k.mena}`,
    xL,
    sy,
    10,
    { b: true },
  );
  pl.tr(k.c(suhrn.naUhradu), R - 4, sy, 10, { b: true });
  sy -= 6;
  if (suhrn.uhradeneDna) {
    pl.tr(suhrn.uhradeneDna, R - 4, sy - 6, 7.5, { b: true, c: k.sivy });
    sy -= 12;
  }
  pl.y = sy - 10;

  kresliPrenesenie(k, L, W, 8);
  kresliTexty(k, L, W, { size: 8 });

  // ── podpis a pečiatka + QR (pri spodku poslednej strany) ──
  const qrVel = 78;
  const hBlok = Math.max(k.qr ? qrVel + 22 : 0, 80);
  pl.miesto(hBlok + 10);
  const bTop = Math.min(pl.y - 10, SPODOK + hBlok + 52);
  pis(`${P.podpisAPeciatka} :`, L + W * 0.52, bTop - 4, 9.5, { b: true });
  kresliPeciatku(k, L + W * 0.45, bTop - hBlok + 4, W * 0.4, hBlok - 20, "c");
  if (k.qr) {
    kresliQrRamik(k, L, bTop - qrVel - 26, qrVel, { ramik: rgb(0.36, 0.55, 0.8), popis: "pod", sw: 1.6, farbaPopisu: rgb(0.36, 0.55, 0.8) });
    kresliPayme(k, L + qrVel + 16, bTop - qrVel - 26, null, 12, rgb(0.36, 0.55, 0.8), 6.5);
  }
  if (m.dodaciList) {
    const y2 = bTop - hBlok + 4;
    pl.l(L + W * 0.45, y2, L + W * 0.7, y2, { sw: 0.5, c: k.sivy });
    pl.l(L + W * 0.75, y2, R, y2, { sw: 0.5, c: k.sivy });
    pis(P.odovzdal, L + W * 0.45, y2 - 9, 7.5, { c: k.sivy });
    pis(P.prevzal, L + W * 0.75, y2 - 9, 7.5, { c: k.sivy });
  }
  pl.y = bTop - hBlok;

  kresliPaty(k, { x: L, w: W });
}

/* ─────────────────── 4. Farebný s bočnými popismi ─────────────────── */

function vzorFarebny(k: Kontext) {
  const { pl, m, P, suhrn } = k;
  const { t } = m;
  const L = 45;
  const R = SIRKA - 33;
  const W = R - L;
  const xZ = 17; // os zvislých popisov
  const xR = L + 290; // pravý stĺpec hlavičky
  const svetloSiva = rgb(0.86, 0.87, 0.88);
  const top = VYSKA - 26;

  // Zvislý popis sekcie vľavo od obsahu.
  const sekcia = (popis: string, hore: number, dole: number, farba = k.akcent) =>
    pl.zvislo(popis, xZ + 6, dole, hore - 4, 7, { b: true, c: farba, hore: true });

  // ── identifikačné údaje ──
  const dod = m.kartaDodavatela;
  const odb = m.kartaOdberatela;
  let ly = top - 12;
  pl.t(nadpisMalymi(m.t.dodavatel, m.jazyk), L, ly, 8.5, { b: true });
  ly -= 11;
  for (const r of pl.zalom(String(dod.name ?? ""), 8.5, xR - L - 40, true)) {
    pl.t(r, L, ly, 8.5, { b: true });
    ly -= 10.5;
  }
  for (const l of dod.lines)
    for (const r of pl.zalom(l, 8, xR - L - 40)) {
      pl.t(r, L, ly, 8);
      ly -= 10.5;
    }
  const ids = identifikatory(m, dod);
  if (ids.length) {
    let x = L;
    for (const [a, b] of ids) {
      const s = `${a}: ${b}`;
      pl.t(s, x, ly, 8);
      x += pl.w(s, 8) + 14;
    }
    ly -= 10.5;
  }
  if (k.logo) pl.obrazok(k.logo, xR - 130, top - 52, 115, 44, "r");
  // pravý horný roh: nadpis a číslo v rámčeku
  // Bežná faktúra je daňový doklad — predloha to píše priamo do nadpisu.
  const nadpis =
    m.docLabel === t.faktura && (m.typDokladu === "regular" || !m.typDokladu) && !k.input.documentLabel
      ? `${nadpisMalymi(m.docLabel, m.jazyk)} - ${P.danovyDoklad}`
      : nadpisMalymi(m.docLabel, m.jazyk);
  const cislo = cisloBezPredpony(m);
  const ramW = Math.max(96, pl.w(cislo, 10.5, true) + 20);
  const velN = pl.velkost(nadpis, 10.5, R - xR - ramW - 40, true, 7);
  pl.tr(nadpis, R - ramW - 12, top - 16, velN, { b: true });
  pl.r(R - ramW, top - 24, ramW, 20, { stroke: rgb(0.55, 0.57, 0.6), sw: 0.8 });
  pl.tc(cislo, R - ramW / 2, top - 17.5, 10.5, { b: true });
  let pc = top - 34;
  for (const r of m.podCislom) {
    pl.tr(r, R, pc, 7, { b: true, c: k.sivy });
    pc -= 8.5;
  }
  pl.l(xR, top, xR, top - 100, { c: svetloSiva, sw: 0.8 });

  // kontaktné údaje
  ly -= 22;
  const kont = kontakty(k);
  if (kont.length) {
    pl.t(P.kontaktneUdaje, L, ly, 8, { b: true });
    ly -= 11;
    for (const [a, b] of kont) {
      pl.t(`${a}:`, L, ly, 8);
      pl.tm(b, L + 50, ly, 8, xR - L - 60);
      ly -= 10.5;
    }
  }
  const zapis = String(dod.zapis ?? "").trim();
  if (zapis) {
    ly -= 3;
    for (const r of pl.zalom(zapis, 6.5, xR - L - 30)) {
      pl.t(r, L, ly, 6.5);
      ly -= 8;
    }
  }
  // odberateľ vpravo
  let oy = Math.min(top - 120, pc - 70);
  pl.t(nadpisMalymi(m.t.odberatel, m.jazyk), xR + 30, oy, 8.5, { b: true });
  oy -= 11;
  for (const r of pl.zalom(String(odb.name ?? ""), 8.5, R - xR - 32, true)) {
    pl.t(r, xR + 30, oy, 8.5, { b: true });
    oy -= 10.5;
  }
  for (const l of odb.lines)
    for (const r of pl.zalom(l, 8, R - xR - 32)) {
      pl.t(r, xR + 30, oy, 8);
      oy -= 10.5;
    }
  const oids = identifikatory(m, odb);
  if (oids.length) {
    let x = xR + 30;
    for (const [a, b] of oids) {
      const s = `${a}: ${b}`;
      if (x + pl.w(s, 8) > R) {
        x = xR + 30;
        oy -= 10.5;
      }
      pl.t(s, x, oy, 8);
      x += pl.w(s, 8) + 12;
    }
    oy -= 10.5;
  }
  for (const e of (odb.emaily ?? []).filter(Boolean)) {
    pl.tm(e, xR + 30, oy, 7.5, R - xR - 32, { c: k.sivy });
    oy -= 9.5;
  }
  // dátumy v jednom riadku
  let dy = Math.min(ly, oy) - 22;
  let dx = L;
  for (const d of k.datumy) {
    const a = `${d.popis}:`;
    pl.t(a, dx, dy, 8);
    dx += pl.w(a, 8) + 5;
    pl.t(d.hodnota, dx, dy, 8, { b: true });
    dx += pl.w(d.hodnota, 8, true) + 20;
  }
  sekcia(P.identifikacneUdaje, top, dy - 4);
  pl.y = dy - 16;

  // ── farebný pás s platobnými údajmi + QR ──
  const qrVel = 74;
  if (k.platba) {
    const hP = 84;
    const pTop = pl.y;
    const pasR = k.qr ? R - qrVel - 16 : R;
    pl.r(0, pTop - hP, pasR, hP, { fill: k.akcent });
    pl.zvislo(P.platobneUdaje, xZ + 6, pTop - hP, pTop, 7, { b: true, c: k.biela });
    const slaby = { c: k.biela, op: 0.72 };
    const x1 = L;
    const x2 = L + (pasR - L) * 0.42;
    pl.t(P.bankovyUcet, x1, pTop - 18, 8, slaby);
    let by = pTop - 33;
    if (k.banka.ucet) {
      pl.t(`${k.banka.ucet}/${k.banka.kod}`, x1, by, 8, { c: k.biela });
      by -= 12;
    }
    pl.tm(`${t.iban}: ${k.banka.iban}`, x1, by, 8, x2 - x1 - 8, { c: k.biela });
    by -= 12;
    if (k.banka.swift) pl.t(`${t.swift}: ${k.banka.swift}`, x1, by, 8, { c: k.biela });
    pl.t(P.symbol, x2, pTop - 18, 8, slaby);
    let sy = pTop - 33;
    for (const [a, b] of [
      [P.variabilny, k.vs],
      [P.konstantny, k.ks],
      [P.specificky, k.ss],
    ] as [string, string][]) {
      if (!b && a !== P.variabilny) continue;
      pl.t(`${a}:`, x2, sy, 8, { c: k.biela, op: 0.85 });
      pl.t(b, x2 + 58, sy, 8, { c: k.biela });
      sy -= 12;
    }
    if (k.forma) pl.tr(`${P.sposobPlatby}: ${k.forma}`, pasR - 12, pTop - 18, 8, { c: k.biela, op: 0.85 });
    if (!m.dobropis && !m.lenOprava) {
      pl.tr(suhrn.popisUhrady ? nadpisMalymi(suhrn.popisUhrady, m.jazyk) : P.kUhrade, pasR - 12, pTop - 50, 8, slaby);
      pl.tr(k.s(suhrn.naUhradu), pasR - 12, pTop - 64, 10.5, { b: true, c: k.biela });
    }
    if (k.qr) {
      kresliQrRamik(k, R - qrVel - 4, pTop - qrVel - 4, qrVel - 4, { ramik: ink(k), popis: "pod", sw: 1, farbaPopisu: ink(k) });
      kresliPayme(k, R - qrVel - 4, pTop - hP - 22, qrVel + 4, 11, k.akcent, 6);
    }
    pl.y = pTop - hP - (k.qr?.payme ? 30 : 18);
  }

  // ── fakturujeme Vám ──
  const fTop = pl.y + 6;
  if (k.prenesenieHore) kresliPrenesenie(k, L, W, 8);
  const uvod = String(m.invoice.intro_note ?? "").trim();
  if (uvod) {
    for (const r of pl.zalom(uvod.endsWith(":") ? uvod : `${uvod}:`, 8, W)) {
      pl.t(r, L, pl.y - 8, 8);
      pl.y -= 11;
    }
    pl.y -= 8;
  }
  const svetle = rgb(0.85, 0.86, 0.87);
  const stlpce: Stlpec[] = [
    { w: 182, hlavicka: P.oznacenieDodavky },
    { w: 40, hlavicka: P.pocet, h: (p) => p.mnozstvo },
    { w: 30, hlavicka: P.mjKratko, h: (p) => p.mj, zarovnanie: "l" },
    { w: 60, hlavicka: P.cenaZaMj, h: (p) => p.cenaBez },
    { w: 40, hlavicka: `${P.dph} %`, h: (p) => (p.pdp ? m.stitokPdp : p.sadzba.replace(/ %/, "")), zarovnanie: "c" },
    { w: 60, hlavicka: P.bezDph, h: (p) => p.zaklad },
    { w: 50, hlavicka: P.dph, h: (p) => p.dph },
    { w: W - 462, hlavicka: P.celkom, h: (p) => p.spolu, tucne: true, podklad: rgb(0.88, 0.88, 0.89) },
  ];
  const zvisleTabulky: [number, number, PDFPage][] = [];
  kresliTabulku(k, stlpce, {
    x: L,
    pismo: 8,
    pismoNazvu: 8,
    pismoPopisu: 7,
    pismoHlavicky: 7.5,
    hlavickaTucne: true,
    hlavickaFarba: ink(k),
    hlavickaVyska: 18,
    farbaPopisu: k.sivy,
    padX: 4,
    padY: 4,
    minVyska: 15,
    ciaraPodHlavickou: { c: svetle, sw: 2 },
    ciaraMedziRiadkami: { c: svetle, sw: 1.2 },
    ciaraNaKonci: { c: svetle, sw: 1.2 },
    kusHotovy: (hore, dole) => zvisleTabulky.push([hore, dole, pl.cur]),
  });
  // Zvislý popis pri každom kuse tabuľky (aj na ďalších stranách).
  const terajsia = pl.cur;
  zvisleTabulky.forEach(([h, d, strana], i) => {
    pl.cur = strana;
    sekcia(P.fakturujemeVamZvislo, i === 0 ? fTop : h, d);
  });
  pl.cur = terajsia;
  pl.y -= 14;
  kresliPrenesenie(k, L, W, 8);
  const tTop = pl.y;
  kresliTexty(k, L, W, { size: 8, poznamkaPopis: false });
  if (pl.y !== tTop) pl.y -= 8;

  // ── rekapitulácia: pečiatka vľavo, tabuľka sadzieb vpravo, pás Celkom k úhrade ──
  const sadzby = suhrn.sadzby;
  const hRek = 30 + Math.max(sadzby.length + 1, 2) * 17 + (suhrn.zlava ? 15 : 0) + (suhrn.zaloha ? 15 : 0) + 18 + 30 + (suhrn.uhradeneDna ? 12 : 0);
  pl.miesto(hRek);
  const rTop = pl.y;
  pl.t(P.peciatkaAPodpis, L, rTop - 10, 8);
  const xT = L + W * 0.47;
  const kol = [xT + 8, xT + (R - xT) * 0.55, xT + (R - xT) * 0.78, R - 4];
  let ry = rTop - 20;
  pl.t(P.sadzbaDph, kol[0], ry, 7.5, { b: true });
  pl.tr(t.zakladDane, kol[1], ry, 7.5, { b: true });
  pl.tr(P.vyskaDph, kol[2], ry, 7.5, { b: true });
  pl.tr(P.celkom, kol[3], ry, 7.5, { b: true });
  ry -= 7;
  pl.l(xT, ry, R, ry, { c: svetle, sw: 1.2 });
  for (const r of sadzby) {
    ry -= 12;
    const pop = r.odpocet ? `${t.odpocetZalohy} ${r.odpocet}` : r.pdp ? m.stitokPdp : `${String(r.sadzba).replace(".", ",")} %`;
    pl.tm(pop, kol[0], ry, 8, kol[1] - kol[0] - 50);
    pl.tr(k.c(r.zaklad), kol[1], ry, 8);
    pl.tr(r.pdp && !m.oslobodenieDe ? "—" : k.c(r.dph), kol[2], ry, 8);
    pl.tr(k.c(r.zaklad + (r.pdp ? 0 : r.dph)), kol[3], ry, 8, { b: true });
    ry -= 6;
    pl.l(xT, ry, R, ry, { c: svetle, sw: 1.2 });
  }
  ry -= 12;
  pl.t(P.celkom, kol[0], ry, 8);
  pl.tr(k.c(suhrn.zaklad), kol[1], ry, 8);
  pl.tr(m.rcNaDoklade ? "—" : k.c(suhrn.dph), kol[2], ry, 8);
  pl.tr(k.c(suhrn.sDph), kol[3], ry, 8, { b: true });
  ry -= 6;
  pl.l(xT, ry, R, ry, { c: svetle, sw: 1.2 });
  if (m.proformaNieDanovy) {
    ry -= 9;
    pl.tr(t.dphInformativne, R - 4, ry, 6.5, { c: k.sivy });
  }
  if (suhrn.zlava) {
    ry -= 13;
    pl.t(t.zlava, kol[0], ry, 8);
    pl.tr(`− ${k.c(suhrn.zlava)}`, kol[3], ry, 8);
  }
  if (suhrn.zaloha) {
    ry -= 13;
    pl.t(t.zuctovanaZaloha, kol[0], ry, 8);
    pl.tr(`− ${k.c(suhrn.zaloha)}`, kol[3], ry, 8);
  }
  ry -= 22;
  const pasX = xT - 20;
  pl.r(pasX, ry - 10, R - pasX, 26, { fill: k.akcent });
  pl.t(suhrn.popisUhrady ? `${nadpisMalymi(suhrn.popisUhrady, m.jazyk)}:` : P.celkomKUhrade, pasX + 70, ry, 9, { c: k.biela });
  pl.tr(k.s(suhrn.naUhradu), R - 10, ry, 10.5, { b: true, c: k.biela });
  ry -= 14;
  if (suhrn.uhradeneDna) {
    ry -= 10;
    pl.tr(suhrn.uhradeneDna, R - 4, ry, 7.5, { b: true, c: k.sivy });
  }
  kresliPeciatku(k, L, ry + 4, W * 0.4, rTop - 18 - (ry + 4), "l");
  if (m.dodaciList) {
    pl.l(L, ry - 14, L + W * 0.2, ry - 14, { sw: 0.5, c: k.sivy });
    pl.l(L + W * 0.24, ry - 14, L + W * 0.44, ry - 14, { sw: 0.5, c: k.sivy });
    pl.t(P.odovzdal, L, ry - 23, 7.5, { c: k.sivy });
    pl.t(P.prevzal, L + W * 0.24, ry - 23, 7.5, { c: k.sivy });
    ry -= 24;
  }
  sekcia(P.rekapitulaciaZvislo, rTop, ry);
  pl.y = ry - 10;

  kresliPaty(k, { vlavo: `${P.vystavilA}: ${k.vystavil}`, ciara: true, x: L - 10, w: W + 10 });
}

/* ─────────────────────────── 5. Farebné pásy ─────────────────────────── */

function vzorPasovy(k: Kontext) {
  const { pl, m, P, suhrn } = k;
  const { t } = m;
  const L = 26;
  const R = SIRKA - 26;
  const W = R - L;
  const svetla = zosvetli(k.akcent, 0.7);
  const tmavsi = darken(k.akcent, 0.05);
  const top = VYSKA - 36;

  // ── pás s nadpisom ──
  const hN = 26;
  pl.r(L, top - hN, W, hN, { fill: k.akcent });
  const cislo = cisloBezPredpony(m);
  const velC = pl.velkost(cislo, 14, W * 0.45, true, 9);
  const velN = pl.velkost(m.docLabel, 14, W - pl.w(cislo, velC, true) - 30, true, 8);
  pl.t(m.docLabel, L + 8, top - hN / 2 - velN * 0.35, velN, { b: true, c: k.biela });
  pl.tr(cislo, R - 8, top - hN / 2 - velC * 0.35, velC, { b: true, c: k.biela });
  let y0 = top - hN - 4;
  for (const r of m.podCislom) {
    pl.tr(r, R, y0 - 7, 7, { b: true, c: k.sivy });
    y0 -= 8.5;
  }

  // ── ľavý stĺpec: dodávateľ ──
  const dod = m.kartaDodavatela;
  const odb = m.kartaOdberatela;
  const xL = L + 10;
  const xH = L + 106; // hodnoty identifikátorov
  const sirkaL = W * 0.45;
  let ly = top - hN - 20;
  let logoW = 0;
  if (k.logo) {
    const r = pl.obrazok(k.logo, L + sirkaL - 70, top - hN - 80, 72, 72, "c");
    logoW = r.w + 6;
  }
  for (const r of pl.zalom(String(dod.name ?? ""), 13, sirkaL - logoW - 12)) {
    pl.t(r, xL, ly, 13);
    ly -= 16;
  }
  ly -= 2;
  for (const l of dod.lines)
    for (const r of pl.zalom(l, 10.5, sirkaL - logoW - 12)) {
      pl.t(r, xL, ly, 10.5);
      ly -= 12.5;
    }
  const zapis = String(dod.zapis ?? "").trim();
  if (zapis) {
    ly -= 6;
    for (const r of pl.zalom(zapis, 8.5, sirkaL - 10)) {
      pl.t(r, xL, ly, 8.5);
      ly -= 10;
    }
  }
  ly -= 5;
  for (const [a, b] of identifikatory(m, dod)) {
    pl.t(a.replace(/\s/g, ""), xL, ly, 10.5);
    pl.t(b, xH, ly, 10.5);
    ly -= 12.5;
  }
  if (m.company.vat_payer !== false && m.company.ic_dph) {
    pl.t(P.platitelDph, xL, ly, 10);
    ly -= 12.5;
  }
  ly -= 4;
  for (const [a, b] of kontakty(k)) {
    pl.t(a.toLocaleUpperCase(localeDokladu(m.jazyk)) + ":", xL, ly, 7.5);
    pl.tm(b, xH, ly, 7.5, sirkaL - (xH - L));
    ly -= 9.5;
  }
  if (k.platba && k.banka.iban) {
    ly -= 4;
    pl.r(L, ly - 3.5, sirkaL + 15, 11, { fill: k.akcent });
    pl.t(`${t.iban}:`, xL, ly, 7.5, { c: k.biela });
    pl.t(k.banka.iban.replace(/\s/g, ""), xH, ly, 7.5, { b: true, c: k.biela });
    ly -= 11;
    const ostatne: [string, string, boolean][] = [
      [t.swift, k.banka.swift, false],
      [P.banka, k.banka.nazov, false],
      [P.cisloUctu, k.banka.ucet ? `${k.banka.ucet}/${k.banka.kod}` : "", true],
    ];
    for (const [a, b, tucne] of ostatne) {
      if (!b) continue;
      pl.t(`${a.toLocaleUpperCase(localeDokladu(m.jazyk))}:`, xL, ly, 7.5);
      pl.t(b, xH, ly, 7.5, { b: tucne });
      ly -= 9.5;
    }
  }

  // ── pravý stĺpec: forma úhrady, VS, objednávka, odberateľ ──
  const xP = L + W * 0.5 + 8;
  let ry = top - hN - 14 - m.podCislom.length * 8.5;
  const par = (a: string, b: string, x: number, y: number, wPop = 68) => {
    pl.t(`${a}:`, x, y, 6.5, { b: true });
    pl.tm(b, x + wPop, y, 6.5, 80);
  };
  if (k.forma) par(t.formaUhrady, k.forma, xP, ry);
  if (k.vs) par(P.vs, k.vs, xP + 145, ry, 72);
  ry -= 13;
  if (k.objednavka) {
    par(P.cisloObjednavky, k.objednavka, xP, ry);
    ry -= 13;
  }
  if (k.ks || k.ss) {
    if (k.ks) par(P.ks, k.ks, xP, ry);
    if (k.ss) par(P.ss, k.ss, xP + 145, ry, 72);
    ry -= 13;
  }
  ry -= 10;
  pl.t(nadpisMalymi(m.t.odberatel, m.jazyk), xP, ry, 6.5);
  ry -= 30;
  const xO = xP + 27;
  for (const r of pl.zalom(String(odb.name ?? ""), 12.5, R - xO)) {
    pl.t(r, xO, ry, 12.5);
    ry -= 15;
  }
  for (const l of odb.lines)
    for (const r of pl.zalom(l, 10.5, R - xO)) {
      pl.t(r, xO, ry, 10.5);
      ry -= 12.5;
    }
  ry -= 6;
  for (const [a, b] of identifikatory(m, odb)) {
    pl.t(a.replace(/\s/g, ""), xO, ry, 8.5);
    pl.t(b, xO + 77, ry, 8.5);
    ry -= 9.5;
  }
  for (const e of (odb.emaily ?? []).filter(Boolean)) {
    pl.tm(e, xO, ry, 8, R - xO, { c: k.sivy });
    ry -= 10;
  }

  // ── dlaždice dátumov ──
  let y = Math.min(ly, ry) - 12;
  const hD = 32;
  const n = Math.max(1, k.datumy.length);
  const medzera = 5;
  const dw = (W - medzera * (n - 1)) / n;
  k.datumy.forEach((d, i) => {
    const x = L + i * (dw + medzera);
    pl.r(x, y - hD, dw, hD, { fill: k.akcent });
    pl.tm(d.popis, x + 7, y - 11, 9, dw - 12, { c: k.biela, b: d.hlavny });
    pl.tr(d.hodnota, x + dw - 8, y - hD + 7, 11, { c: k.biela, b: d.hlavny });
  });
  pl.y = y - hD - 12;

  // ── tabuľka ──
  if (k.prenesenieHore) kresliPrenesenie(k, L + 8, W - 16, 8.5);
  const pdpPolozky = k.polozky.some((p) => p.pdp);
  const stlpce: Stlpec[] = [
    { w: 222, hlavicka: P.popisPolozky, zarovnanie: "l", zarovnanieHlavicky: "c" },
    { w: 44, hlavicka: P.mnozstvo, h: (p) => p.mnozstvo },
    { w: 26, hlavicka: P.mj, h: (p) => p.mj, zarovnanie: "c" },
    { w: 50, hlavicka: P.cenaZaMJ, h: (p) => p.cenaBez },
    { w: 64, hlavicka: P.celkomBezDph, h: (p) => p.zaklad },
    { w: 46, hlavicka: P.dph, h: (p) => (p.pdp ? "*" : p.dph) },
    { w: W - 12 - 452, hlavicka: P.celkomSDph, h: (p) => p.spolu },
  ];
  kresliTabulku(k, stlpce, {
    x: L + 6,
    pismo: 7,
    pismoNazvu: 7,
    pismoPopisu: 6.5,
    pismoHlavicky: 7,
    hlavickaTucne: true,
    hlavickaFarba: k.biela,
    hlavickaPodklad: k.akcent,
    hlavickaVyska: 14,
    farbaPopisu: k.sivy,
    padX: 3,
    padY: 3.5,
    minVyska: 14.5,
    ciaraMedziRiadkami: { c: svetla, sw: 0.6 },
    ciaraNaKonci: { c: svetla, sw: 0.6 },
    sucet: [null, null, null, `${P.spolu}:`, k.c(suhrn.zaklad), m.rcNaDoklade ? k.c(0) : k.c(suhrn.dph), k.c(suhrn.sDph)],
  });
  pl.y -= 8;
  kresliPrenesenie(k, L + 8, W - 16, 8.5);

  // Rozpis po sadzbách, keď je sadzieb viac (alebo odpočet zálohy) — inak stačí tabuľka.
  const sadzby = suhrn.sadzby;
  if (sadzby.length > 1 || sadzby.some((r) => r.odpocet)) {
    const hR = 14 + sadzby.length * 10 + 6;
    pl.miesto(hR);
    const xs = [L + 8, L + 150, L + 220, L + 290];
    pl.t(P.sadzbaDph, xs[0], pl.y - 8, 7, { b: true });
    pl.tr(P.zakladDph, xs[1], pl.y - 8, 7, { b: true });
    pl.tr(P.dph, xs[2], pl.y - 8, 7, { b: true });
    pl.tr(P.celkomSDph, xs[3], pl.y - 8, 7, { b: true });
    pl.y -= 12;
    pl.l(xs[0], pl.y + 1, xs[3], pl.y + 1, { c: svetla, sw: 0.6 });
    for (const r of sadzby) {
      pl.y -= 9;
      const pop = r.odpocet ? `${t.odpocetZalohy} ${r.odpocet}` : r.pdp ? m.stitokPdp : `${String(r.sadzba).replace(".", ",")} %`;
      pl.t(pop, xs[0], pl.y, 7);
      pl.tr(k.c(r.zaklad), xs[1], pl.y, 7);
      pl.tr(r.pdp && !m.oslobodenieDe ? "—" : k.c(r.dph), xs[2], pl.y, 7);
      pl.tr(k.c(r.zaklad + (r.pdp ? 0 : r.dph)), xs[3], pl.y, 7);
    }
    pl.y -= 10;
  }
  kresliTexty(k, L + 8, W - 16, { size: 8 });

  // ── QR ──
  const qrVel = 86;
  const hSpodok = 118 + (suhrn.zlava ? 13 : 0) + (m.proformaNieDanovy ? 9 : 0);
  if (k.qr) {
    pl.miesto(qrVel + 26 + (pdpPolozky ? 14 : 0) + hSpodok);
    const qy = pl.y - qrVel - 26;
    kresliQrRamik(k, L + 32, qy + 4, qrVel, { ramik: svetla, popis: "pod", sw: 1.6, farbaPopisu: k.akcent });
    kresliPayme(k, L + 32 + qrVel + 18, qy + 4, null, 13, k.akcent, 7);
    pl.y = qy - 12;
  }
  if (pdpPolozky) {
    pl.miesto(12);
    pl.t(`* ${P.pdpPoznamka}`, L + 30, pl.y - 6, 6.5);
    pl.y -= 12;
  }

  // ── spodný blok: Vyhotovil | Prevzal | súhrn s boxom K úhrade ──
  pl.miesto(hSpodok);
  const bTop = Math.min(pl.y, SPODOK + hSpodok + 20);
  const x2 = L + W * 0.31;
  const x3 = L + W * 0.635;
  pl.l(L, bTop, R, bTop, { c: svetla, sw: 0.8 });
  pl.l(x2, bTop, x2, bTop - hSpodok, { c: svetla, sw: 0.8 });
  pl.l(x3, bTop, x3, bTop - hSpodok, { c: svetla, sw: 0.8 });
  pl.t(`${P.vyhotovil}:`, L + 14, bTop - 10, 7.5);
  pl.t(`${m.dodaciList ? P.prevzal : P.prevzal}:`, x2 + 6, bTop - 10, 7.5);
  kresliPeciatku(k, L + 20, bTop - hSpodok + 22, x2 - L - 34, hSpodok - 40, "c");
  pl.tm(k.vystavil, L + 14, bTop - hSpodok + 8, 7.5, x2 - L - 20);
  // súhrn
  const riadky: [string, string][] = [];
  if (suhrn.zlava) riadky.push([`${t.zlava}:`, `− ${k.s(suhrn.zlava)}`]);
  riadky.push([`${P.celkovaSumaBezDph}:`, k.s(suhrn.zaklad)]);
  riadky.push([`${m.proformaNieDanovy ? t.dphInformativne : P.dph}${pdpPolozky ? "*" : ""}:`, k.s(suhrn.dph)]);
  riadky.push([`${P.celkovaSumaSDph}:`, k.s(suhrn.sDph)]);
  riadky.push([`${P.uhradeneZalohami}:`, k.s(suhrn.zaloha)]);
  let sy = bTop;
  for (const [a, b] of riadky) {
    pl.t(a, x3 + 6, sy - 9.5, 7.5);
    pl.tr(b, R - 4, sy - 9.5, 7.5);
    sy -= 13;
    pl.l(x3, sy, R, sy, { c: svetla, sw: 0.6 });
  }
  const boxH = sy - (bTop - hSpodok);
  pl.r(x3, bTop - hSpodok, R - x3, boxH, { fill: tmavsi });
  const popisUhrady = suhrn.popisUhrady ? nadpisMalymi(suhrn.popisUhrady, m.jazyk) : P.kUhrade;
  pl.t(`${popisUhrady}:`, x3 + 6, sy - 11, 8.5, { b: true, c: k.biela });
  const suma = k.s(suhrn.naUhradu);
  pl.tr(suma, R - 6, sy - 34, pl.velkost(suma, 15, R - x3 - 12, true, 9), { b: true, c: k.biela });
  const slovom = m.jazyk === "sk" ? sumaSlovom(suhrn.naUhradu, k.mena) : null;
  if (slovom) pl.tr(slovom, R - 6, sy - 46, pl.velkost(slovom, 6, R - x3 - 12, false, 4.5), { c: k.biela });
  if (suhrn.uhradeneDna) pl.tm(suhrn.uhradeneDna, x2 + 6, bTop - hSpodok + 8, 7, x3 - x2 - 12, { b: true, c: k.sivy });
  if (m.dodaciList) pl.t(`${P.odovzdal}: ${k.vystavil}`, x2 + 6, bTop - 24, 7, { c: k.sivy });
  pl.y = bTop - hSpodok;

  kresliPaty(k, { x: L, w: W });
}

/* ───────────────────── 6. Klasický s prevzatím ───────────────────── */

/*
  Podľa predlohy, ktorú Tony poslal 15. 12. 2026, s jeho doplnkami: logo
  v strede hlavičky (bez loga sa miesto nekreslí), kontakty dodávateľa pod
  adresou, QR pri platobných údajoch a dole dva podpisy — dodávateľa
  a odberateľa s dátumom prevzatia a vetou, čo podpisom potvrdzuje.
*/
function vzorPrevzatie(k: Kontext) {
  const { pl, m, P, suhrn } = k;
  const { t } = m;
  const L = 42;
  const R = SIRKA - 42;
  const W = R - L;
  const akcent = k.akcent;
  const svetly = zosvetli(akcent, 0.93);
  const ramik = rgb(0.7, 0.73, 0.77);
  const mriezka = rgb(0.8, 0.83, 0.87);
  const top = VYSKA - 34;

  // ── hlavička: firma vľavo, logo v strede, nadpis a číslo vpravo ──
  const logoW = 150;
  const logoH = 46;
  const sirkaL = k.logo ? SIRKA / 2 - logoW / 2 - 10 - L : W * 0.56;
  const xP = k.logo ? SIRKA / 2 + logoW / 2 + 10 : L + W * 0.56 + 10;
  if (k.logo) pl.obrazok(k.logo, SIRKA / 2 - logoW / 2, top - logoH + 4, logoW, logoH, "c");

  const dod = m.kartaDodavatela;
  const odb = m.kartaOdberatela;
  let ly = top - 12;
  const nazov = String(dod.name ?? "");
  const velF = pl.velkost(nazov, 15, sirkaL, true, 10);
  for (const r of pl.zalom(nazov, velF, sirkaL, true).slice(0, 2)) {
    pl.t(r, L, ly, velF, { b: true, c: akcent });
    ly -= velF + 3;
  }
  ly -= 3;
  for (const r of pl.zalom(dod.lines.join(", "), 8.5, sirkaL)) {
    pl.t(r, L, ly, 8.5);
    ly -= 11;
  }
  const kont = kontakty(k).map(([a, b]) => `${a}: ${b}`);
  for (const r of poCastiach(k, kont, "  ·  ", 7.5, sirkaL)) {
    pl.tm(r, L, ly, 7.5, sirkaL, { c: k.sivy });
    ly -= 9.5;
  }

  const nadpis = m.docLabel;
  const sirkaP = R - xP;
  const velN = pl.velkost(nadpis, 14, sirkaP, true, 8);
  pl.tr(nadpis, R, top - 12, velN, { b: true, c: akcent });
  const cislo = cisloBezPredpony(m);
  const velC = pl.velkost(cislo, 11.5, sirkaP * 0.7, true, 8);
  pl.tr(cislo, R, top - 32, velC, { b: true });
  pl.tr(`${P.fakturaCislo}:`, R - pl.w(cislo, velC, true) - 5, top - 32, 9);
  let py = top - 44;
  for (const r of m.podCislom) {
    pl.tm(r, R - Math.min(sirkaP, pl.w(r, 7, true)), py, 7, sirkaP, { b: true, c: k.sivy });
    py -= 8.5;
  }
  let y = Math.min(ly + 4, py + 4, k.logo ? top - logoH : top) - 6;
  pl.l(L, y, R, y, { c: akcent, sw: 1.3 });
  y -= 12;

  // ── rámiky Dodávateľ | Odberateľ ──
  const medzera = 24;
  const bw = (W - medzera) / 2;
  const pad = 9;
  type Riadok = { s: string; size: number; b?: boolean; c?: RGB; hodnotaB?: string };
  const obsah = (
    popis: string,
    d: { name?: unknown; lines: string[]; ico?: unknown; dic?: unknown; ic_dph?: unknown; emaily?: string[]; zapis?: unknown },
  ) => {
    const out: Riadok[] = [{ s: popis.toLocaleUpperCase(localeDokladu(m.jazyk)), size: 6.5, b: true, c: akcent }];
    for (const r of pl.zalom(String(d.name ?? ""), 9, bw - pad * 2, true)) out.push({ s: r, size: 9, b: true });
    for (const l of d.lines) for (const r of pl.zalom(l, 8.5, bw - pad * 2)) out.push({ s: r, size: 8.5 });
    for (const [a, b] of identifikatory(m, d)) out.push({ s: `${a}: `, size: 8.5, hodnotaB: b });
    const zapis = String(d.zapis ?? "").trim();
    if (zapis) for (const r of pl.zalom(zapis, 6.5, bw - pad * 2)) out.push({ s: r, size: 6.5, c: k.sivy });
    for (const e of (d.emaily ?? []).filter(Boolean)) out.push({ s: e, size: 7, c: k.sivy });
    return out;
  };
  const rD = obsah(m.t.dodavatel, dod);
  const rO = obsah(m.t.odberatel, odb);
  const vyskaRiadkov = (rr: Riadok[]) => rr.reduce((a, r) => a + r.size + 3, 0);
  const hB = Math.max(vyskaRiadkov(rD), vyskaRiadkov(rO)) + pad * 2 - 2;
  const kresliRamik = (x: number, rr: Riadok[], fill?: RGB) => {
    pl.r(x, y - hB, bw, hB, { stroke: ramik, sw: 0.8, fill });
    let ry = y - pad;
    for (const r of rr) {
      ry -= r.size;
      if (r.hodnotaB !== undefined) {
        pl.t(r.s, x + pad, ry, r.size);
        // IČ DPH tučne ako na predlohe; IČO a DIČ obyčajne.
        const tucne = r.s.startsWith(m.t.icDph);
        pl.tm(r.hodnotaB, x + pad + pl.w(r.s, r.size), ry, r.size, bw - pad * 2 - pl.w(r.s, r.size), { b: tucne });
      } else pl.tm(r.s, x + pad, ry, r.size, bw - pad * 2, { b: r.b, c: r.c });
      ry -= 3;
    }
  };
  kresliRamik(L, rD);
  kresliRamik(L + bw + medzera, rO, svetly);
  y -= hB + 10;

  // ── mriežka dátumov | platobné údaje s QR ──
  const vlavo: { a: string; b: string; tucne?: boolean }[] = k.datumy.map((d) => ({
    a: d.popis,
    b: d.hodnota,
    tucne: d.hlavny,
  }));
  if (k.objednavka) vlavo.push({ a: P.objednavka.replace(/ č\.$/, ""), b: k.objednavka });
  const vpravo: { a: string; b: string }[] = [];
  if (k.platba) {
    if (k.forma) vpravo.push({ a: t.formaUhrady, b: k.forma });
    if (k.banka.iban) vpravo.push({ a: t.iban, b: k.banka.iban });
    if (k.banka.swift) vpravo.push({ a: t.swift, b: k.banka.swift });
    if (k.vs) vpravo.push({ a: P.vs, b: k.vs });
    if (k.ks) vpravo.push({ a: P.ks, b: k.ks });
    if (k.ss) vpravo.push({ a: P.ss, b: k.ss });
  }
  const qrVel = 60;
  const sQr = Boolean(k.qr);
  const lr = 12.5;
  const hG = Math.max(
    Math.max(vlavo.length, vpravo.length) * lr + 8,
    sQr ? qrVel + 14 + (k.qr?.payme ? 14 : 0) : 0,
  );
  pl.l(L, y, R, y, { c: ramik, sw: 0.6 });
  pl.l(L, y - hG, R, y - hG, { c: ramik, sw: 0.6 });
  const xV = L + 4;
  const xVh = L + 98;
  const xP2 = L + W * 0.4;
  const xP2h = xP2 + 84;
  const kPrava = sQr ? R - qrVel - 18 : R;
  vlavo.forEach((r, i) => {
    const ry = y - 12 - i * lr;
    pl.tm(`${r.a}:`, xV, ry, 8, xVh - xV - 6, { b: true });
    pl.tm(r.b, xVh, ry, 8, xP2 - xVh - 10, { b: r.tucne });
  });
  vpravo.forEach((r, i) => {
    const ry = y - 12 - i * lr;
    pl.tm(`${r.a}:`, xP2, ry, 8, xP2h - xP2 - 6, { b: true });
    const vel = pl.velkost(r.b, 8, kPrava - xP2h - 4, false, 6.5);
    pl.tm(r.b, xP2h, ry, vel, kPrava - xP2h - 4);
  });
  if (k.qr) {
    kresliQrRamik(k, R - qrVel - 8, y - qrVel - 13, qrVel, { popis: k.qr.payme ? null : "pod" });
    kresliPayme(k, R - qrVel - 4, y - hG + 3, qrVel, 10, akcent, 5.5);
  }
  pl.y = y - hG - 12;

  // ── úvodný text a položky ──
  const uvod = String(m.invoice.intro_note ?? "").trim();
  if (uvod) {
    for (const r of pl.zalom(uvod, 8.5, W - 16)) {
      pl.miesto(11);
      pl.t(r, L + 8, pl.y - 8.5, 8.5);
      pl.y -= 11;
    }
    pl.y -= 7;
  }
  if (k.prenesenieHore) kresliPrenesenie(k, L, W, 8.5);
  const stlpce: Stlpec[] = [
    { w: 26, hlavicka: P.pc, h: (_p, i) => String(i + 1), zarovnanie: "c" },
    { w: W - 26 - 36 - 50 - 62 - 40 - 72, hlavicka: P.nazovPolozky, zarovnanieHlavicky: "c" },
    { w: 36, hlavicka: P.mj, h: (p) => p.mj, zarovnanie: "c" },
    { w: 50, hlavicka: P.mnozstvo, h: (p) => p.mnozstvo, zarovnanieHlavicky: "c" },
    { w: 62, hlavicka: P.jednCenaBezDph, h: (p) => p.cenaBez, zarovnanieHlavicky: "c" },
    { w: 40, hlavicka: P.dphPercento, h: (p) => p.sadzba, zarovnanie: "c" },
    { w: 72, hlavicka: P.spoluBezDph, h: (p) => p.zaklad, zarovnanieHlavicky: "c" },
  ];
  kresliTabulku(k, stlpce, {
    x: L,
    pismo: 8,
    pismoNazvu: 8,
    pismoPopisu: 7,
    pismoHlavicky: 7.5,
    hlavickaTucne: true,
    hlavickaFarba: k.biela,
    hlavickaPodklad: akcent,
    hlavickaVyska: 22,
    farbaPopisu: k.sivy,
    padX: 4,
    padY: k.husto ? 2 : 3,
    minVyska: k.husto ? 11.5 : 13.5,
    mriezka: { c: mriezka, sw: 0.5 },
    zebra: svetly,
  });
  pl.y -= 10;
  kresliPrenesenie(k, L, W, 8.5);

  // ── rekapitulácia DPH + pás Celkom k úhrade (spolu, nerozdelia sa) ──
  const sadzby = suhrn.sadzby;
  const rh = 15;
  const sRek = sadzby.length > 0;
  const hRek =
    (sRek ? 20 + (sadzby.length + 1) * rh : 0) +
    (suhrn.zlava ? rh : 0) +
    (suhrn.zaloha ? rh : 0) +
    (m.proformaNieDanovy && sRek ? 11 : 0) +
    12 +
    32 +
    (suhrn.uhradeneDna ? 13 : 0);
  pl.miesto(hRek);
  const kx = [L, L + W * 0.4, L + W * 0.6, L + W * 0.8, R];
  const bunka = (s: string, i: number, ry: number, o: Moznosti = {}) => {
    if (i === 0) pl.tm(s, kx[0] + 6, ry, 8, kx[1] - kx[0] - 10, o);
    else pl.tr(s, kx[i + 1] - 6, ry, 8, o);
  };
  let ry = pl.y;
  if (sRek) {
    pl.r(L, ry - 20, W, 20, { fill: akcent });
    const hl = [`${P.rekapitulaciaDphV} ${k.mena}`, t.zakladDane, P.vyskaDph, P.celkomSDph];
    hl.forEach((s, i) => {
      const vel = pl.velkost(s, 7.5, kx[i + 1] - kx[i] - 8, true, 5);
      pl.tc(s, (kx[i] + kx[i + 1]) / 2, ry - 13, vel, { b: true, c: k.biela });
    });
    ry -= 20;
    const riadok = (bunky: string[], o: Moznosti = {}, fill?: RGB) => {
      if (fill) pl.r(L, ry - rh, W, rh, { fill });
      bunky.forEach((s, i) => bunka(s, i, ry - 10.5, o));
      for (let i = 0; i < 4; i++) pl.r(kx[i], ry - rh, kx[i + 1] - kx[i], rh, { stroke: mriezka, sw: 0.5 });
      ry -= rh;
    };
    for (const r of sadzby) {
      const pop = r.odpocet
        ? `${t.odpocetZalohy} ${r.odpocet}`
        : r.pdp
          ? m.stitokPdp
          : `${P.sadzbaDph} ${String(r.sadzba).replace(".", ",")} %`;
      riadok([
        pop,
        k.c(r.zaklad),
        r.pdp && !m.oslobodenieDe ? "—" : k.c(r.dph),
        k.c(r.zaklad + (r.pdp ? 0 : r.dph)),
      ]);
    }
    riadok([P.spolu, k.c(suhrn.zaklad), m.rcNaDoklade ? "—" : k.c(suhrn.dph), k.c(suhrn.sDph)], { b: true }, svetly);
  }
  const doplnok = (popis: string, suma: string) => {
    pl.t(popis, kx[0] + 6, ry - 10.5, 8);
    pl.tr(suma, R - 6, ry - 10.5, 8);
    pl.l(L, ry - rh, R, ry - rh, { c: mriezka, sw: 0.5 });
    ry -= rh;
  };
  if (suhrn.zlava) doplnok(t.zlava, `− ${k.c(suhrn.zlava)}`);
  if (suhrn.zaloha) doplnok(t.zuctovanaZaloha, `− ${k.c(suhrn.zaloha)}`);
  if (m.proformaNieDanovy && sRek) {
    pl.tr(t.dphInformativne, R - 6, ry - 8, 6.5, { c: k.sivy });
    ry -= 11;
  }
  ry -= 12;
  const hPas = 32;
  pl.r(L, ry - hPas, W, hPas, { fill: akcent });
  const popisUhrady = (suhrn.popisUhrady ?? P.celkomKUhrade.replace(/:$/, "")).toLocaleUpperCase(localeDokladu(m.jazyk));
  const suma = k.s(suhrn.naUhradu);
  const velS = pl.velkost(suma, 15, W * 0.45, true, 9);
  pl.tm(`${popisUhrady}:`, L + 12, ry - hPas / 2 - 4.5, 12.5, W - pl.w(suma, velS, true) - 40, { b: true, c: k.biela });
  pl.tr(suma, R - 12, ry - hPas / 2 - velS * 0.35, velS, { b: true, c: k.biela });
  ry -= hPas;
  if (suhrn.uhradeneDna) {
    pl.tr(suhrn.uhradeneDna, R, ry - 10, 7.5, { b: true, c: k.sivy });
    ry -= 13;
  }
  pl.y = ry - 12;

  // ── suma slovom, vety a poznámka ──
  const slovom = m.jazyk === "sk" && suhrn.naUhradu > 0 ? sumaSlovom(suhrn.naUhradu, k.mena) : null;
  if (slovom) {
    pl.miesto(11);
    pl.tm(`${P.slovom}: ${slovom}`, L, pl.y - 7.5, 7.5, W);
    pl.y -= 14;
  }
  kresliTexty(k, L, W, { size: 7.5 });

  // ── podpisy: vyhotovil (dodávateľ) | prevzal (odberateľ) ──
  const cw = (W - 30) / 2;
  const xR2 = L + cw + 30;
  // Veta o prevzatí len pri faktúre (nie pri zálohovej, dobropise, ponuke).
  const typ = String(m.typDokladu || "regular");
  const sVetou = !k.input.documentLabel && (typ === "regular" || m.dodaciList);
  const druh = sVetou ? druhPlnenia(m.items as { stock_item_id?: unknown; unit?: unknown }[]) : null;
  const veta = druh === "tovar" ? P.prevzatieTovar : druh === "sluzba" ? P.prevzatieSluzba : druh ? P.prevzatieOboje : "";
  const vetaR = veta ? pl.zalom(veta, 7.5, cw) : [];
  const hVety = vetaR.length ? vetaR.length * 9.5 + 6 : 0;
  const hPodpis = 16 + hVety + 10 + 66;
  pl.miesto(hPodpis + 4);
  const sTop = pl.y - 6;
  let vy = sTop;
  for (const r of vetaR) {
    pl.t(r, xR2, vy - 7.5, 7.5);
    vy -= 9.5;
  }
  const yLab = sTop - hVety - 9;
  const yCiara = yLab - 60;
  const bodky = { c: k.sivy, sw: 0.6, dash: [1, 2] };
  pl.tm(`${P.vyhotovilPodpis}:`, L, yLab, 8, cw);
  pl.tm(k.vystavil, L, yLab - 12, 8, cw, { c: k.sivy });
  kresliPeciatku(k, L, yCiara + 3, cw, yLab - 18 - (yCiara + 3), "c");
  pl.l(L, yCiara, L + cw, yCiara, bodky);
  pl.tm(`${P.prevzalPodpis}:`, xR2, yLab, 8, cw);
  const dp = `${P.datumPrevzatia}:`;
  pl.t(dp, xR2, yLab - 16, 8);
  pl.l(xR2 + pl.w(dp, 8) + 6, yLab - 17, R, yLab - 17, bodky);
  pl.l(xR2, yCiara, R, yCiara, bodky);
  pl.y = yCiara - 6;

  // ── pätička: údaje firmy, kontakty, text pätičky a číslo strany ──
  const zapis = String(m.zapisFirmy ?? "").trim();
  // Údaje firmy a kontakty na dva riadky, delené len medzi údajmi.
  const udaje = poCastiach(
    k,
    [nazov, dod.lines.join(", "), ...identifikatory(m, dod).map(([a, b]) => `${a} ${b}`), zapis, ...kont].filter(Boolean),
    "  •  ",
    6.5,
    W,
  );
  const dvaRiadky = udaje.length > 2 ? [udaje[0], udaje.slice(1).join("  •  ")] : udaje;
  const spodny = [m.footerText, m.pataDe].filter(Boolean).join(" · ");
  pl.pages.forEach((p, i) => {
    pl.cur = p;
    pl.l(L, 32, R, 32, { c: ramik, sw: 0.5 });
    const strana = `${m.strana} ${i + 1} / ${pl.pages.length}`;
    const vpravoPata = `${nadpisMalymi(m.docLabel, m.jazyk)} ${cislo}  •  ${strana}`;
    const wP = pl.w(vpravoPata, 6.5);
    pl.tr(vpravoPata, R, 8, 6.5, { c: k.sivy });
    dvaRiadky.forEach((r, j) => pl.tm(r, L, 24 - j * 8, 6.5, W, { c: k.sivy }));
    if (spodny) pl.tm(spodny, L, 8, 6.5, W - wP - 16, { c: k.sivy });
  });
}

/** Časti (kontakty, údaje firmy) do riadkov so šírkou `max` — riadok sa láme len medzi časťami. */
function poCastiach(k: Kontext, casti: string[], oddelovac: string, size: number, max: number): string[] {
  const out: string[] = [];
  let r = "";
  for (const c of casti) {
    const skus = r ? `${r}${oddelovac}${c}` : c;
    if (r && k.pl.w(skus, size) > max) {
      out.push(r);
      r = c;
    } else r = skus;
  }
  if (r) out.push(r);
  return out;
}
