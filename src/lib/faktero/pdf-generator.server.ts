import { PDFDocument, PDFString, degrees, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { emailyNaDoklade } from "./dalsie-emaily";
import { jeTestovacia } from "./testovacia-firma";
import { vsVystavenej } from "@/lib/faktero/variabilny-symbol";
import { riadkySoZlavou } from "./zlavy";
import { textPreneseniaDokladu } from "./veta-prenesenia";
import fontkit from "@pdf-lib/fontkit";
import QRCode from "qrcode";
import { paymeOdkaz, textQrPlatby } from "./qr-platba";
import { RobotoRegularBase64 } from "./fonts/Roboto-Regular";
import { RobotoBoldBase64 } from "./fonts/Roboto-Bold";
import { paymentMethodLabel, platbaNaUcetQrom } from "./payment-method";
import { maZuctovanuZalohu, zostavaUhradit } from "./zaloha";
import type { OdpocetZalohy } from "./zalohy-odpocty";
import { rezimFirmy, type FirmaDph } from "./dph-rezim";
import { domacaMena, krajinaKurzu, textPrepoctu, trebaPrepocet } from "./kurzy";
import { vetyNaDoklad } from "./faktura-nalezitosti";
import { VETA_25A } from "./dph-nezaplatene";
import {
  jazykDokladu,
  localeDokladu,
  popisky,
  datumNaDoklade,
  vetyDe,
  jazykFirmyDokladov,
  jednotkaNaDoklade,
  type JazykDokladu,
  nazovKrajinyNaDoklade,
} from "./faktura-jazyk";
import { pataFirmyDe } from "./firma-de";
import { textZapisuVRegistri } from "./zapis-v-registri";
import { polozkyPaty, vlastnyTextPaty, menoVystavitela } from "./pata-dokladu";
import { parametreVzhladu } from "./vzhlad-faktury";
import { krajinaDane, sadzbyKrajiny, porovnajSadzby } from "./vat-rates";
import { popisColnychUdajov } from "./colny-kod";


/** Popisky colných údajov pod položkou v jazyku dokladu. */
const POPIS_COLNYCH: Record<string, { kod: string; povod: string; hmotnost: string }> = {
  sk: { kod: "KN", povod: "pôvod", hmotnost: "hmotnosť" },
  cs: { kod: "KN", povod: "původ", hmotnost: "hmotnost" },
  en: { kod: "CN code", povod: "origin", hmotnost: "net weight" },
  de: { kod: "Zolltarifnr.", povod: "Ursprung", hmotnost: "Gewicht" },
  hu: { kod: "KN", povod: "származás", hmotnost: "tömeg" },
};
import { sUctomFaktury } from "./platobny-ucet";
import { dokladNaZobrazenie, jeDobropisNaZobrazenie, polozkaNaZobrazenie } from "./dobropis-zobrazenie";

function b64ToBytes(b64: string): Uint8Array {
  const bin =
    typeof atob === "function" ? atob(b64) : Buffer.from(b64, "base64").toString("binary");
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
const ROBOTO_REGULAR_BYTES = b64ToBytes(RobotoRegularBase64);
const ROBOTO_BOLD_BYTES = b64ToBytes(RobotoBoldBase64);

/** "#0F7A4D" | "0F7A4D" -> pdf-lib rgb(); null on invalid input. */
function hexToRgb(hex?: string | null) {
  if (!hex) return null;
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex).trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}

function darken(c: ReturnType<typeof rgb>, amount = 0.25) {
  const k = 1 - amount;
  return rgb(c.red * k, c.green * k, c.blue * k);
}

/** Farba zmiešaná s bielou — `podiel` 0,9 = 90 % bielej (jemný podklad). */
function zosvetli(c: ReturnType<typeof rgb>, podiel = 0.9) {
  return rgb(
    c.red + (1 - c.red) * podiel,
    c.green + (1 - c.green) * podiel,
    c.blue + (1 - c.blue) * podiel,
  );
}

export type InvoicePdfInput = {
  company: any;
  invoice: any;
  items: any[];
  logoBytes?: Uint8Array | null;
  logoMime?: string | null;
  /** Pečiatka (a podpis) firmy — kreslí sa vpravo dole nad pätičkou. */
  stampBytes?: Uint8Array | null;
  stampMime?: string | null;
  /** Document title shown top-right, e.g. "FAKTÚRA" or "CENOVÁ PONUKA". Defaults to FAKTÚRA. */
  documentLabel?: string;
  /** Override the meta-strip rows (label/value pairs). */
  metaOverride?: [string, string][] | null;
  /** When true, omits the payment block and QR code (useful for quotes). */
  hidePayment?: boolean;
  /** Override number-prefix shown under the title (default: "č. {invoice_number}"). */
  numberLabel?: string;
  /** Optional public URL where the customer can pay this invoice online (e.g. GoPay). */
  paymentLinkUrl?: string | null;
  /**
   * Odpočty záloh vyúčtovacej faktúry (`nacitajOdpocty`). Záloha zdanená
   * dokladom k prijatej platbe sa odpočíta v rozpise DPH po sadzbách — daň
   * z nej je už priznaná a odberateľ si ju už odpočítal.
   */
  zalohy?: OdpocetZalohy[] | null;
  /**
   * Meno do pätičky „Vystavil“ (profil autora dokladu). Bez neho — doklad
   * z API, z opakovanej faktúry bez autora — sa vytlačí meno firmy.
   */
  vystavil?: string | null;
  /**
   * Firma platí za predplatné (`jeFirmaPlatiaca`) — pod pätičkou sa
   * nevytlačí „Vystavené cez Faktero — faktero.sk“.
   */
  bezZnackyFaktero?: boolean;
};

/**
 * Suma na doklade v jazyku dokladu.
 *
 * Nemec číta „1.234,56", Angličan „1,234.56" — s jedným formátom by si jeden
 * z nich prečítal sumu o tri rády vedľa. Oddeľovač tisícov je pevná medzera,
 * aby sa číslo nikdy nezlomilo na dva riadky.
 */
function sumaVJazyku(n: number, currency = "EUR", jazyk: JazykDokladu = "sk") {
  const v = Number.isFinite(n) ? n : 0;
  const cislo = new Intl.NumberFormat(localeDokladu(jazyk), {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
    .format(Math.abs(v))
    .replace(/\u202F|\s/g, "\u00A0");
  return `${v < 0 ? "-" : ""}${cislo}\u00A0${currency}`;
}

/**
 * Jednotková cena na doklade.
 *
 * Suma sa zaokrúhľuje na centy, jednotková cena nie — kto predáva po kusoch za
 * zlomky centa, má v cenníku päť desatinných miest a na faktúre by potom
 * „0,13 × 1 000 = 125,00" vyzeralo ako chyba v počítaní. Zobrazia sa len
 * miesta, ktoré cena naozaj má.
 */
function cenaVJazyku(n: number, currency = "EUR", jazyk: JazykDokladu = "sk", mnozstvo?: number) {
  const v0 = Number.isFinite(n) ? n : 0;
  /*
    Zvyšok po spätnom výpočte zo sumy s DPH (246 / 1,23 = 200,00001) nie je
    cena v zlomkoch centa — od celých centov sa líši menej než o 0,00002.
  */
  const v = Math.abs(v0 - Math.round(v0 * 100) / 100) < 0.00002 ? Math.round(v0 * 100) / 100 : v0;
  /*
    Na doklade dve desatinné miesta (účtovníčka 3. 12. 2026: cena dopočítaná
    zo sumy s DPH sa tlačila ako „6 504,06504“). Viac miest — najviac päť —
    len vtedy, keď by s dvoma nesedel súčet riadku: 0,12345 € × 1 000 ks je
    123,45 €, kým 0,12 × 1 000 by bolo 120,00.
  */
  const miest = najmenejMiestCeny(Math.abs(v), mnozstvo);
  const cislo = new Intl.NumberFormat(localeDokladu(jazyk), {
    minimumFractionDigits: Math.max(2, miest),
    maximumFractionDigits: Math.max(2, miest),
  })
    .format(Math.abs(v))
    .replace(/\u202F|\s/g, "\u00A0");
  return `${v < 0 ? "-" : ""}${cislo}\u00A0${currency}`;
}

/**
 * Koľko desatinných miest (2 až 5) treba jednotkovej cene, aby s množstvom
 * dala tú istú sumu riadku na centy ako cena uložená v databáze. Bez
 * množstva sa berie 1 ks.
 */
export function najmenejMiestCeny(cena: number, mnozstvo?: number): number {
  const q = Math.abs(Number.isFinite(Number(mnozstvo)) && Number(mnozstvo) ? Number(mnozstvo) : 1);
  const centy = (x: number) => Math.round(Number((x * 100).toFixed(6)));
  const ciel = centy(cena * q);
  for (let d = 2; d < 5; d++) {
    const zaokr = Math.round(cena * 10 ** d) / 10 ** d;
    if (centy(zaokr * q) === ciel) return d;
  }
  return 5;
}

// Unicode-safe — Roboto TTF embedded via fontkit supports full Slovak/Czech diacritics.
function san(s: any): string {
  if (s == null) return "";
  return String(s);
}

export async function generateInvoicePdfBytes(input: InvoicePdfInput): Promise<Uint8Array> {
  /*
    Veta o prenesení daňovej povinnosti musí byť na prvej strane. Najprv sa
    skúsi bežné umiestnenie (vedľa súčtov alebo pod nimi); keď by veta
    skončila až na ďalšej strane, doklad sa nakreslí znova s vetou hore nad
    položkami. Krátka faktúra tak ostane na jednej strane.
  */
  const prvy = await vykresliFakturu(input, false);
  const zaklad = prvy.prenesenieMimoPrvejStrany ? await vykresliFakturu(input, true) : prvy;
  /*
    Krátka faktúra, ktorej len chvost (vety o DPH, poznámka, podpisy dodacieho
    listu) pretiekol na ďalšiu stranu, sa nakreslí ešte raz hustejšie — nižšie
    riadky položiek a menšie medzery (Patrik 22. 11., faktúra 262400001).
    Použije sa, len keď má naozaj menej strán.
  */
  if (zaklad.pocetStran > 1) {
    const husta = await vykresliFakturu(input, prvy.prenesenieMimoPrvejStrany, true);
    if (husta.pocetStran < zaklad.pocetStran && !husta.prenesenieMimoPrvejStrany) return husta.bajty;
  }
  return zaklad.bajty;
}

async function vykresliFakturu(
  input: InvoicePdfInput,
  prenesenieHore: boolean,
  husto = false,
): Promise<{ bajty: Uint8Array; prenesenieMimoPrvejStrany: boolean; pocetStran: number }> {
  /*
    Dobropis je v databáze záporný; na doklade sa sumy píšu bez mínusu, že ide
    o zníženie, hovorí nadpis DOBROPIS a odkaz na opravovanú faktúru. Kreslí
    sa z kópií — `input.invoice` potom ešte číta ZUGFeRD (invoice-pdf.server),
    ktorý potrebuje znamienka podľa EN 16931.
  */
  const invoice = dokladNaZobrazenie(input.invoice);
  const items = (input.items ?? []).map((it) => polozkaNaZobrazenie(input.invoice, it));
  const dobropis = jeDobropisNaZobrazenie(input.invoice);
  // Účet, na ktorý majú prísť peniaze, je ten z faktúry (ak ho má).
  const company = sUctomFaktury(input.company, invoice);
  /*
    Nadpis podľa typu dokladu. Zálohová faktúra a doklad k prijatej platbe sa
    doteraz tlačili ako „FAKTÚRA" — na zálohovej je to mätúce (nie je daňový
    doklad) a na doklade k platbe priam nesprávne, lebo z názvu musí byť
    jasné, čoho sa daň týka.
  */
  /*
    Jazyk dokladu. Berie sa z faktúry, inak z odberateľa — prekladajú sa len
    popisky, nie údaje; názvy položiek a poznámky ostávajú tak, ako ich firma
    napísala.
  */
  /* Bez jazyka na doklade rozhoduje jazyk firmy (Vzhľad faktúry), inak krajina — nemecká fakturuje po nemecky. */
  const jazyk = jazykDokladu(
    (invoice as any).language || (input as any).language || jazykFirmyDokladov(company),
  );
  // Nemecké „RECHNUNGSKORREKTUR“ len pre firmu z Nemecka, inak „GUTSCHRIFT“ (dobropis-de.ts).
  const t = popisky(jazyk, krajinaDane(company.country));
  /*
    Kleinunternehmer (§ 19 UStG) prenesenie neuplatňuje — ani § 13b, ani
    oslobodené dodanie do EÚ. Faktúra označená ako prenesenie sa preto
    netlačí s „RC“; výnimkou je služba podnikateľovi v EÚ, kde daň platí
    odberateľ v svojom štáte.
  */
  const kuFirma =
    krajinaDane(company.country) === "DE" &&
    rezimFirmy(company as FirmaDph).schema === "de_kleinunternehmer";
  const rcNaDoklade =
    Boolean(invoice.reverse_charge) &&
    (!kuFirma || (invoice.reverse_charge_type === "eu_b2b" && invoice.eu_plnenie === "sluzba"));
  /*
    Nemecká firma: dodanie tovaru do EÚ a vývoz sú oslobodené (§ 4 Nr. 1a/1b
    UStG), nie prenesenie daňovej povinnosti — „RC“ a „USt. (Reverse-Charge)“
    by odberateľa mýlili. Sadzba sa vytlačí ako 0 % a daň ako USt. 0,00;
    zákonný dôvod nesie veta pod súčtami. Pri službe ostáva „RC“, tam daň
    naozaj platí odberateľ (§ 13b UStG v jeho štáte).
  */
  const oslobodenieDe =
    rcNaDoklade &&
    krajinaDane(company.country) === "DE" &&
    (invoice.reverse_charge_type === "export" ||
      (invoice.reverse_charge_type === "eu_b2b" && invoice.eu_plnenie !== "sluzba"));
  const stitokPdp = oslobodenieDe ? "0\u00A0%" : t.pdp;
  const fmt = (n: number, currency = "EUR") => sumaVJazyku(n, currency, jazyk);
  const fmtCenaJ = (n: number, currency = "EUR", mnozstvo?: number) =>
    cenaVJazyku(n, currency, jazyk, mnozstvo);
  /*
    Zálohová faktúra nie je daňový doklad (§ 71 zákona o DPH) — daň na nej je
    len pre informáciu a pod súčtami to musí byť povedané. Nie pri firme
    z Nemecka: tam je Anzahlungsrechnung s USt riadnou faktúrou (§ 14 Abs. 5 UStG).
  */
  const proformaNieDanovy =
    String((invoice as any).type ?? "") === "proforma" && krajinaDane(company.country) !== "DE";
  /* Spôsob úhrady číta odberateľ, nie účtovník — preto v jeho jazyku. */
  const sposobUhrady = (kod?: string | null) => {
    const k = String(kod ?? "").toLowerCase();
    if (!k) return "—";
    if (["bank_transfer", "transfer", "prevod"].includes(k)) return t.uhradaPrevod;
    if (["card", "karta", "credit_card"].includes(k)) return t.uhradaKarta;
    if (["cash", "hotovost"].includes(k)) return t.uhradaHotovost;
    if (["cod", "dobierka"].includes(k)) return t.uhradaDobierka;
    if (["compensation", "zapocet", "offset"].includes(k)) return t.uhradaZapocet;
    if (["online", "gopay"].includes(k)) return t.uhradaOnline;
    if (k === "paypal") return "PayPal";
    if (["advance", "zaloha"].includes(k)) return t.uhradaZalohou;
    return paymentMethodLabel(kod);
  };

  const podlaTypu: Record<string, string> = {
    proforma: t.zalohovaFaktura,
    advance_payment: t.dokladKPlatbe,
    /*
      Oprava samofaktúry je po nemecky Gutschrift ako samofaktúra sama
      (§ 14 Abs. 2 S. 2 UStG) — nie Rechnungskorrektur, ktorú vystavuje dodávateľ.
    */
    credit_note:
      invoice.samofakturacia && jazyk === "de" ? t.vyhotovenieOdberatelom.toUpperCase() : t.dobropis,
    debit_note: t.tarchopis,
  };
  // Doklad podľa § 25a nie je opravná faktúra (§ 71 ods. 2) — vlastný nadpis.
  /*
    Faktúra, ktorá slúži zároveň ako dodací list (len bežná faktúra) — nadpis
    to povie hneď a dole pribudnú podpisy odovzdania a prevzatia.
  */
  const dodaciList =
    !input.documentLabel && Boolean((invoice as any).dodaci_list) && String((invoice as any).type ?? "regular") === "regular";
  const docLabel =
    input.documentLabel ??
    (dodaciList ? t.fakturaDodaciList : undefined) ??
    ((invoice as any).oprava_25a ? t.opravnyDoklad : undefined) ??
    podlaTypu[String((invoice as any).type ?? "")] ??
    t.faktura;
  const numberLabel =
    input.numberLabel ?? `${t.cislo} ${invoice.invoice_number ?? invoice.quote_number ?? ""}`;
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const page = doc.addPage([595.28, 841.89]); // A4
  const font = await doc.embedFont(ROBOTO_REGULAR_BYTES, { subset: true });
  const bold = await doc.embedFont(ROBOTO_BOLD_BYTES, { subset: true });
  const { width, height } = page.getSize();
  const margin = 44;
  const innerW = width - margin * 2;

  /*
    Vzhľad dokladu (vzhlad-faktury.ts): klasický je čierno-biely, moderný
    s jemnou farbou firmy, kompaktný šetrí miesto. Farba akcentu sa
    nastavuje vo Vzhľade faktúry.
  */
  const V = parametreVzhladu((company as any).invoice_vzhlad);
  const ink = rgb(0.067, 0.094, 0.118);
  const accent = V.farebny
    ? (hexToRgb((company as any).invoice_accent_color) ?? rgb(0.071, 0.451, 0.318))
    : ink;
  const primary = accent;
  const primaryDark = V.farebny ? darken(accent, 0.25) : rgb(0, 0, 0);

  const sub = rgb(0.31, 0.36, 0.42);
  const muted = rgb(0.49, 0.54, 0.6);
  const hairline = rgb(0.88, 0.9, 0.92);
  const surface = rgb(0.972, 0.98, 0.976);
  const surfaceAlt = rgb(0.985, 0.989, 0.987);
  const white = rgb(1, 1, 1);

  // Prvá strana začína o 8 bodov vyššie než ďalšie — pri desiatich položkách
  // s platobnými údajmi rozhodovali o jednej strane práve tieto body.
  let y = height - margin + 8;

  /*
    Hlavička: logo vľavo, nadpis a číslo vpravo. Zelená čiara nad hlavičkou
    a názov firmy namiesto loga sú preč (Tony 9. 12. 2026) — názov je
    v rámiku Dodávateľ a dvakrát pod sebou pôsobil ako chyba. Firma bez loga
    má vľavo hore prázdno.
  */
  y -= 8;
  const logoZapnute = Boolean(input.logoBytes && input.logoMime) && (company as any).invoice_show_logo !== false;
  const vlozLogo = async () => {
    if (!logoZapnute) return null;
    try {
      return input.logoMime!.includes("png")
        ? await doc.embedPng(input.logoBytes!)
        : await doc.embedJpg(input.logoBytes!);
    } catch {
      return null; /* poškodené logo nesmie zabrániť vystaveniu dokladu */
    }
  };
  const logo = await vlozLogo();

  /*
    Pod číslom ide veta o vyhotovení odberateľom (samofaktúra) a číslo
    opravovanej faktúry (dobropis, § 71 ods. 2). Dole pod súčtami by pri dlhšej
    faktúre odpadli na druhú stranu. Jeden riadok sa zmestí do medzery nad
    rámikmi; každý ďalší hlavičku zvýši — vyššia hlavička by platobné údaje
    dvojpoložkovej faktúry odsunula na druhú stranu, preto čo najmenej.
  */
  const podCislom: string[] = [];
  if (invoice.samofakturacia && docLabel !== t.vyhotovenieOdberatelom.toUpperCase())
    podCislom.push(t.vyhotovenieOdberatelom);
  if (invoice.opravuje_cislo) podCislom.push(`${t.opravujeFakturu} ${invoice.opravuje_cislo}`);
  // § 25a ods. 9 — presné znenie, po slovensky bez ohľadu na jazyk dokladu.
  if (invoice.oprava_25a) podCislom.push(VETA_25A);

  if (V.hlavickaVPasiku) {
    /*
      Kompaktný: jeden nízky pásik — logo (najviac 26 bodov vysoké) vľavo,
      „FAKTÚRA  č. 2026001“ na jednom riadku vpravo, vety pod číslom drobne
      pod ním. Šetrí okolo 30 bodov oproti bežnej hlavičke.
    */
    const PASIK = 26;
    let logoW = 0;
    if (logo) {
      const mierka = Math.min(90 / logo.width, PASIK / logo.height);
      logoW = logo.width * mierka;
      const lh = logo.height * mierka;
      page.drawImage(logo, { x: margin, y: y - PASIK + (PASIK - lh) / 2, width: logoW, height: lh });
    }
    const cislo = san(numberLabel);
    const cisloW = font.widthOfTextAtSize(cislo, 10);
    const miesto = innerW - (logoW ? logoW + 16 : 0) - cisloW - 10;
    const titleSize = Math.min(
      V.nadpisVelkost,
      miesto / Math.max(1, bold.widthOfTextAtSize(san(docLabel), 1)),
    );
    const titleW = bold.widthOfTextAtSize(san(docLabel), titleSize);
    const zakladna = y - PASIK / 2 - titleSize * 0.35;
    page.drawText(cislo, { x: width - margin - cisloW, y: zakladna, size: 10, font, color: sub });
    page.drawText(san(docLabel), {
      x: width - margin - cisloW - 10 - titleW,
      y: zakladna,
      size: titleSize,
      font: bold,
      color: ink,
    });
    podCislom.forEach((riadok, i) => {
      const w = bold.widthOfTextAtSize(san(riadok), 8);
      page.drawText(san(riadok), {
        x: width - margin - w,
        y: y - PASIK - 8 - i * 10,
        size: 8,
        font: bold,
        color: sub,
      });
    });
    y -= PASIK + (podCislom.length ? podCislom.length * 10 + 4 : 0) + 8;
  } else {
    // Logo
    let headerLogoBottom = y;
    if (logo) {
      const w = 96;
      const h = (logo.height / logo.width) * w;
      page.drawImage(logo, { x: margin, y: y - h, width: w, height: h });
      headerLogoBottom = y - h;
    }

    // Title block, right aligned
    // Dlhý nadpis („RECHNUNG – LIEFERSCHEIN“) sa zmenší, nech nevojde do loga.
    const titleSize = Math.min(
      V.nadpisVelkost,
      (innerW - 130) / Math.max(1, bold.widthOfTextAtSize(san(docLabel), 1)),
    );
    const titleW = bold.widthOfTextAtSize(san(docLabel), titleSize);
    page.drawText(san(docLabel), {
      x: width - margin - titleW,
      y: y - 8,
      size: titleSize,
      font: bold,
      color: ink,
    });
    const numW = font.widthOfTextAtSize(san(numberLabel), 12);
    page.drawText(san(numberLabel), {
      x: width - margin - numW,
      y: y - 30,
      size: 12,
      font,
      color: sub,
    });
    podCislom.forEach((riadok, i) => {
      const w = bold.widthOfTextAtSize(san(riadok), 9);
      page.drawText(san(riadok), {
        x: width - margin - w,
        y: y - 44 - i * 11,
        size: 9,
        font: bold,
        color: sub,
      });
    });
    const navyse = Math.max(0, podCislom.length - 1) * 11;

    // Medzery v hlavičke sú úsporné (2026-11-06) — každý bod chýbal pri desiatich
    // položkách na jednej strane.
    y = Math.min(headerLogoBottom, y - 40 - (podCislom.length ? 8 : 0) - navyse) - 12;
  }

  // ── Parties: side-by-side cards ──
  const gap = 16;
  const colW = (innerW - gap) / 2;
  /*
    Dodávateľ a odberateľ majú rámik rovnako vysoký. Najprv sa obidva len
    zmerajú (dlhý názov sa zalomí na viac riadkov), potom sa nakreslia
    s výškou vyššieho z nich.
  */
  const farbyKarty = { ink, sub, muted, hairline, primary, surface };
  const popisKarty = { ico: t.ico, dic: t.dic, icDph: t.icDph };
  const kartaDodavatela = {
    name: company.name,
    lines: addressLines(
      company.street,
      company.zip,
      company.city,
      nazovKrajinyNaDoklade(company.country, jazyk),
    ),
    ico: company.ico,
    dic: company.dic,
    ic_dph: company.ic_dph,
    // E-mail a telefón dodávateľa sú od 2026-11 v pätičke, zápis v OR tu.
    zapis: textZapisuVRegistri(company),
  };
  const kartaOdberatela = {
    name: invoice.customer_name,
    lines: addressLines(
      invoice.customer_street,
      invoice.customer_zip,
      invoice.customer_city,
      nazovKrajinyNaDoklade(invoice.customer_country, jazyk),
    ),
    ico: invoice.customer_ico,
    dic: invoice.customer_dic,
    ic_dph: invoice.customer_ic_dph,
    // Hlavný e-mail ako doteraz a za ním kópia adries „Uviesť na faktúre“ z vystavenia.
    emaily: emailyNaDoklade(invoice),
  };
  const karta = (vlavo: boolean, rezim: { kresli: boolean; vyska?: number; husto?: boolean }) =>
    drawPartyCard(
      page,
      font,
      bold,
      vlavo ? margin : margin + colW + gap,
      y,
      colW,
      vlavo ? t.dodavatel : t.odberatel,
      vlavo ? kartaDodavatela : kartaOdberatela,
      farbyKarty,
      popisKarty,
      rezim,
    );
  const hustoKarty = V.hlavickaVPasiku;
  const vyskaKariet = Math.max(
    karta(true, { kresli: false, husto: hustoKarty }),
    karta(false, { kresli: false, husto: hustoKarty }),
  );
  const partyH = karta(true, { kresli: true, vyska: vyskaKariet, husto: hustoKarty });
  const partyH2 = karta(false, { kresli: true, vyska: vyskaKariet, husto: hustoKarty });
  // Medzery medzi blokmi sú úsporné — o pár bodov viac posielalo platobné
  // údaje bežnej faktúry s textom nad položkami na druhú stranu.
  y -= Math.max(partyH, partyH2) + 12;

  // ── Meta strip (compact, divided) ──
  // A paid invoice must not look like a payment request (double-payment risk):
  // due date / variable symbol are replaced by the settlement details.
  /*
    Zálohová faktúra ostáva výzvou na platbu aj po zaplatení (Patrik 3. 12. 2026):
    bez boxu „UHRADENÉ“, s dátumom splatnosti a platobnými údajmi ako neuhradená.
    Úhradu potvrdzuje až daňový doklad k prijatej platbe.
  */
  // Zálohová faktúra je výzva na platbu a daňový doklad k prijatej platbe ukazuje sumu na úhradu
  // po zúčtovaní zálohy (0,00) — ani jeden nekreslí box „UHRADENÉ“ ani riadok o úhrade (Jarmila 8. 12. 2026).
  const typDokladu = String((invoice as any).type ?? "");
  const isPaid = invoice.status === "paid" && typDokladu !== "proforma" && typDokladu !== "advance_payment";
  const paidDate = invoice.paid_at ? String(invoice.paid_at).slice(0, 10) : null;
  const meta: [string, string][] =
    input.metaOverride ??
    (isPaid
      ? [
          [t.datumVystavenia, datumNaDoklade(invoice.issue_date, jazyk)],
          [t.datumDodania, datumNaDoklade(invoice.delivery_date, jazyk)],
          [t.datumUhrady, datumNaDoklade(paidDate, jazyk)],
          [t.formaUhrady, sposobUhrady(invoice.payment_method)],
        ]
      : [
          [t.datumVystavenia, datumNaDoklade(invoice.issue_date, jazyk)],
          [t.datumDodania, datumNaDoklade(invoice.delivery_date, jazyk)],
          [t.datumSplatnosti, datumNaDoklade(invoice.due_date, jazyk)],
          [t.variabilnySymbol, vsVystavenej(invoice) || "—"],
          [t.formaUhrady, sposobUhrady(invoice.payment_method)],
        ]);
  const metaBoxH = V.metaVyska;
  page.drawRectangle({
    x: margin,
    y: y - metaBoxH,
    width: innerW,
    height: metaBoxH,
    color: surfaceAlt,
    borderColor: hairline,
    borderWidth: 0.5,
  });
  const metaW = innerW / meta.length;
  meta.forEach(([k, v], i) => {
    const x = margin + i * metaW + 12;
    const husto = V.hlavickaVPasiku;
    page.drawText(san(k.toUpperCase()), { x, y: y - (husto ? 11 : 13), size: husto ? 6.5 : 7, font: bold, color: muted });
    page.drawText(san(String(v)), { x, y: y - (husto ? 23 : 27), size: husto ? 9 : 10.5, font: bold, color: ink });
    if (i > 0) {
      page.drawLine({
        start: { x: margin + i * metaW, y: y - 8 },
        end: { x: margin + i * metaW, y: y - metaBoxH + 8 },
        color: hairline,
        thickness: 0.5,
      });
    }
  });
  y -= metaBoxH + 12;

  // ── Items table ──
  // Fixed column widths (sum = innerW = 507.28pt). Right-aligned numeric.
  const cols = computeCols(innerW);
  const PAD = 8;
  const FOOTER_RESERVE = 60; // pätička (čiara na 55) + medzera nad ňou
  const BOTTOM_LIMIT = FOOTER_RESERVE;
  const NAME_SIZE = V.polozkaNazov,
    DESC_SIZE = V.polozkaPopis,
    NUM_SIZE = V.polozkaCisla;
  const ROW_PAD_Y = husto ? Math.min(2.5, V.riadokOdsadenie) : V.riadokOdsadenie;

  const pages: PDFPage[] = [page];
  let cur = page;

  const newDocPage = (): PDFPage => {
    const p = doc.addPage([595.28, 841.89]);
    pages.push(p);
    return p;
  };

  const drawTableHeader = (p: PDFPage, top: number): number => {
    const headerH = V.hlavickaTabulkyVyska;
    // Moderný: hlavička tabuľky jemne vo farbe firmy; klasický a kompaktný sivá.
    p.drawRectangle({
      x: margin,
      y: top - headerH,
      width: innerW,
      height: headerH,
      color: V.tabulkaVoFarbe ? zosvetli(accent, 0.9) : rgb(0.96, 0.97, 0.965),
    });
    const vel = V.hlavickaVPasiku ? 7.5 : 8.5;
    const farba = V.tabulkaVoFarbe ? primaryDark : sub;
    const baseY = top - headerH / 2 - vel * 0.35;
    p.drawText(t.polozka, { x: cols.name.x + PAD, y: baseY, size: vel, font: bold, color: farba });
    drawAligned(p, bold, t.mnozstvo, cols.qty.x + cols.qty.w - PAD, baseY, vel, farba, "right");
    p.drawText(t.mj, { x: cols.unit.x + PAD, y: baseY, size: vel, font: bold, color: farba });
    drawAligned(p, bold, t.cena, cols.price.x + cols.price.w - PAD, baseY, vel, farba, "right");
    drawAligned(p, bold, t.dph, cols.vat.x + cols.vat.w - PAD, baseY, vel, farba, "right");
    drawAligned(p, bold, t.celkom, cols.tot.x + cols.tot.w - PAD, baseY, vel, farba, "right");
    return top - headerH;
  };

  // Vystavovateľ mimo Slovenska (samofaktúra za dodávateľa z EÚ): odkaz na smernicu.
  const cudziVystavovatel =
    Boolean(invoice.samofakturacia) && String(company.country ?? "SK").toUpperCase() !== "SK";
  // Veta o prenesení / oslobodení — spoločná s verejným odkazom (veta-prenesenia.ts).
  const textPrenesenia = textPreneseniaDokladu({ invoice, company, items, jazyk });

  /*
    Veta o prenesení daňovej povinnosti musí byť na prvej strane — pri dlhšej
    faktúre sa predtým dostala až pod položky na druhú stranu. Kreslí sa
    preto hneď nad položkami, kde je vždy na prvej strane.
  */
  let prenesenieHotove = false;
  let prenesenieMimoPrvejStrany = false;
  if (textPrenesenia && prenesenieHore) {
    const rcLines = wrapLines(textPrenesenia, bold, 9.5, innerW - 16);
    const vyska = rcLines.length * 12 + 14;
    cur.drawRectangle({
      x: margin,
      y: y - vyska,
      width: innerW,
      height: vyska,
      color: rgb(0.98, 0.94, 0.84),
      borderColor: rgb(0.85, 0.7, 0.3),
      borderWidth: 0.7,
    });
    let ry = y - 12;
    for (const ln of rcLines) {
      cur.drawText(ln, { x: margin + 8, y: ry, size: 9.5, font: bold, color: rgb(0.4, 0.28, 0.05) });
      ry -= 12;
    }
    y -= vyska + 12;
    prenesenieHotove = true;
  }

  /*
    Text nad položkami. Kreslí sa tesne pred hlavičkou tabuľky, takže sa naň
    vzťahuje to isté zalamovanie strán — dlhý text posunie tabuľku, nie ju
    prekryje. `notes` ostáva pod položkami, tieto dva texty sa nemiešajú.
  */
  if (invoice.intro_note) {
    const introLines = wrapLines(String(invoice.intro_note), font, 9.5, innerW);
    // Zalomenie rieši rovnako ako riadky položiek — `ensureSpace` je definované
    // až nižšie a hlavička tabuľky sa musí kresliť až po tomto texte.
    if (y - (introLines.length * 12 + 10) - 40 < BOTTOM_LIMIT) {
      cur = newDocPage();
      y = height - margin;
    }
    introLines.forEach((ln) => {
      cur.drawText(ln, { x: margin, y, size: 9.5, font, color: sub });
      y -= 12;
    });
    y -= 8;
  }

  /*
    Doklad bez položiek (napríklad nájomné popísané textom) nemá čo dať do
    tabuľky. Prázdna hlavička s čiarami vyzerá ako chyba tlače, tak sa
    nekreslí vôbec.
  */
  if (items.length) y = drawTableHeader(cur, y);

  // Pre-wrap name + description per item to compute row height
  for (let idx = 0; idx < items.length; idx++) {
    const it = items[idx];
    const nameLines = wrapLines(String(it.name ?? ""), bold, NAME_SIZE, cols.name.w - PAD * 2);
    const descLines = it.description
      ? wrapLines(String(it.description), font, DESC_SIZE, cols.name.w - PAD * 2)
      : [];
    /*
      Zľava riadku ide pod názov, nie do vlastného stĺpca — tabuľka má šírky
      vyladené na sumy a ďalší stĺpec by ich stlačil. Jednotková cena ostáva
      pôvodná, takže bez tohto riadku by odberateľ nevedel, prečo je súčet nižší.
    */
    const zlavaRiadku = Number((it as any).discount_percent ?? 0);
    if (zlavaRiadku > 0) {
      descLines.push(
        `${t.zlava} ${new Intl.NumberFormat(localeDokladu(jazyk), { maximumFractionDigits: 2 }).format(zlavaRiadku)} %`,
      );
    }
    /* Colný kód, krajina pôvodu a hmotnosť — pre vývoz mimo EÚ; len keď sú vyplnené. */
    const colne = popisColnychUdajov(it as any, POPIS_COLNYCH[jazyk] ?? POPIS_COLNYCH.sk);
    if (colne) descLines.push(colne);
    const textH =
      nameLines.length * (NAME_SIZE + 2) +
      (descLines.length ? 2 + descLines.length * (DESC_SIZE + 2) : 0);
    const rowH = Math.max(husto ? Math.min(16, V.riadokMin) : V.riadokMin, textH + ROW_PAD_Y * 2);

    // Page break if row would overflow the safe area
    if (y - rowH < BOTTOM_LIMIT) {
      cur = newDocPage();
      y = height - margin;
      y = drawTableHeader(cur, y);
    }

    if (idx % 2 === 1) {
      cur.drawRectangle({ x: margin, y: y - rowH, width: innerW, height: rowH, color: surface });
    }

    // Name + description (top-aligned inside cell)
    let ty2 = y - ROW_PAD_Y - NAME_SIZE;
    nameLines.forEach((ln) => {
      cur.drawText(ln, { x: cols.name.x + PAD, y: ty2, size: NAME_SIZE, font: bold, color: ink });
      ty2 -= NAME_SIZE + 2;
    });
    if (descLines.length) {
      ty2 -= 2;
      descLines.forEach((ln) => {
        cur.drawText(ln, { x: cols.name.x + PAD, y: ty2, size: DESC_SIZE, font, color: muted });
        ty2 -= DESC_SIZE + 2;
      });
    }

    // Numeric columns — vertically centered on first text line
    const numBaseline = y - ROW_PAD_Y - NAME_SIZE;
    drawAligned(
      cur,
      font,
      fmtQty(it.quantity),
      cols.qty.x + cols.qty.w - PAD,
      numBaseline,
      NUM_SIZE,
      ink,
      "right",
    );
    cur.drawText(jednotkaNaDoklade(it.unit, jazyk), {
      x: cols.unit.x + PAD,
      y: numBaseline,
      size: NUM_SIZE,
      font,
      color: ink,
    });
    drawAligned(
      cur,
      font,
      fmtCenaJ(Number(it.unit_price), invoice.currency, Number(it.quantity)),
      cols.price.x + cols.price.w - PAD,
      numBaseline,
      NUM_SIZE,
      ink,
      "right",
    );
    drawAligned(
      cur,
      font,
      rcNaDoklade || (it as any).prenesenie ? stitokPdp : `${Number(it.vat_rate)}%`,
      cols.vat.x + cols.vat.w - PAD,
      numBaseline,
      NUM_SIZE,
      ink,
      "right",
    );
    drawAligned(
      cur,
      bold,
      fmt(Number(it.total), invoice.currency),
      cols.tot.x + cols.tot.w - PAD,
      numBaseline,
      NUM_SIZE,
      ink,
      "right",
    );

    y -= rowH;
    cur.drawLine({
      start: { x: margin, y },
      end: { x: width - margin, y },
      color: hairline,
      thickness: 0.5,
    });
  }

  y -= 12;

  // ── Totals (right-aligned block, full width below table) ──
  const totalsBlockW = 260;
  const totalsX = width - margin - totalsBlockW;
  const discount = Number(invoice.discount_total ?? invoice.discount ?? 0);

  const ensureSpace = (need: number) => {
    if (y - need < BOTTOM_LIMIT) {
      cur = newDocPage();
      y = height - margin;
    }
  };

  /*
    Rozpis DPH podľa sadzieb — povinný, keď je na faktúre viac sadzieb alebo
    sa miešajú položky s DPH a bez nej (PDP, 0 %). Zľava na doklad sa do
    sadzieb rozpočíta rovnako ako do exportov.
  */
  // Dobropis zálohy neodpočítava; nezdanená záloha ostáva len riadkom „Zúčtovaná záloha“.
  const zdaneneZalohy = dobropis
    ? []
    : (input.zalohy ?? []).filter((o) => o.doklad && o.riadky.length);
  const sumaZdanenych = zdaneneZalohy.reduce((a, o) => a + Number(o.suma || 0), 0);
  let rozpisDph = (() => {
    const skupiny = new Map<
      string,
      { label: string; zaklad: number; dph: number; pdp: boolean; sadzba: number; odpocet?: string }
    >();
    for (const it of riadkySoZlavou(items as any[], discount)) {
      const pdp = Boolean(rcNaDoklade || (it as any).prenesenie);
      const sadzba = pdp ? 0 : Number(it.vat_rate ?? 0);
      const kluc = pdp ? "pdp" : String(sadzba);
      const s0 = skupiny.get(kluc) ?? { label: "", zaklad: 0, dph: 0, pdp, sadzba };
      s0.zaklad += Number(it.subtotal ?? 0);
      s0.dph += pdp ? 0 : Number(it.vat_amount ?? 0);
      skupiny.set(kluc, s0);
    }
    // Rozpis ide na faktúru vždy, aj pri jedinej sadzbe — účtovník ho hľadá
    // na jednom mieste (základ dane a DPH podľa sadzby, § 74 ods. 1).
    // Zálohová faktúra nie je daňový doklad, tam stačí rozpis až pri viacerých sadzbách.
    if (!skupiny.size || ((invoice as any).type === "proforma" && skupiny.size < 2)) return [];
    /*
      Všetky sadzby krajiny firmy (SK 23/19/5/0 %), aj s nulovými riadkami —
      tak, ako ich účtovník pozná z Pohody a rozpisu DPH. Neplatiteľ DPH a
      zálohová faktúra dostanú len sadzby, ktoré na doklade naozaj sú, rovnako
      faktúra s prenesením daňovej povinnosti na celom doklade.
    */
    const platitel = (company as any).vat_payer !== false;
    // Pri prenesení na celom doklade DPH nie je žiadna — nulové sadzby by len mýlili.
    if (platitel && !rcNaDoklade && (invoice as any).type !== "proforma") {
      const den = String((invoice as any).delivery_date || invoice.issue_date || "").slice(0, 10) || null;
      for (const sadzba of sadzbyKrajiny(krajinaDane(company.country), den)) {
        const kluc = String(sadzba);
        if (!skupiny.has(kluc)) skupiny.set(kluc, { label: "", zaklad: 0, dph: 0, pdp: false, sadzba });
      }
    }
    const zoradene = [...skupiny.values()].sort(
      (a, b) => Number(a.pdp) - Number(b.pdp) || porovnajSadzby(a.sadzba, b.sadzba),
    );
    /*
      Záloha zdanená dokladom k prijatej platbe: jej základ a daň sa v rozpise
      odpočítajú zápornými riadkami (QA 30. 10.: vyúčtovanie NK20260046 ukazovalo
      plnú DPH 69 €, hoci 23 € už bolo priznaných dokladom DDP20260003 —
      odberateľ by si ich odpočítal dvakrát). eFaktúra a výkaz DPH to robili už predtým.
    */
    const odpocty = zdaneneZalohy.flatMap((o) =>
      o.riadky.map((r) => ({
        label: "",
        zaklad: -Number(r.zaklad),
        dph: -Number(r.dph),
        pdp: false,
        sadzba: Number(r.sadzba),
        odpocet: o.doklad ?? o.zaloha,
      })),
    );
    return [...zoradene, ...odpocty];
  })();

  // Estimate totals block height
  // Zúčtovaná záloha: zdanená je v rozpise, riadky „Spolu“ a „Zúčtovaná záloha“ nesú len nezdanenú časť.
  const zalohaSpolu = maZuctovanuZalohu((invoice as any).advance_amount)
    ? Number((invoice as any).advance_amount)
    : 0;
  const zalohaNezdanena = Math.round(Math.max(0, zalohaSpolu - sumaZdanenych) * 100) / 100;
  const totalsRows =
    (rozpisDph.length ? 1 : 2) + (discount > 0 ? 2 : 0) + (zalohaNezdanena > 0 ? 2 : 0);
  // Každý odpočet zálohy má nad sebou riadok s číslom dokladu k platbe.
  /*
    Presne podľa kreslenia nižšie (2026-11-06): hlavička rozpisu 11, sadzba
    11,5, súčtový riadok „Spolu“ 17,5, čiara 4, rámik „k úhrade“ HERO_H a pri
    uhradenej faktúre veta o úhrade pod ním. Odhad s rezervou 12 bodov
    posielal blok súčtov na ďalšiu stranu, hoci sa zmestil.
  */
  const HERO_H = V.sumaVyska;
  const vyskaSuctov = (riadkovRozpisu: number) =>
    totalsRows * 18 +
    (riadkovRozpisu ? 11 + riadkovRozpisu * 11.5 + 17.5 : 0) +
    rozpisDph.filter((r) => r.odpocet).length * 11.5 +
    4 +
    HERO_H +
    (isPaid ? 20 : 2);
  /*
    Nulové sadzby (19 % a 0 % bez základu) sú v rozpise len pre prehľad. Keď
    by kvôli nim blok súčtov odišiel na novú stranu, vynechajú sa — doklad na
    jednej strane je dôležitejší (QA 30. 10.: tri položky, zľava a päť riadkov
    textu skončili na dvoch stranách o 8 bodov).
  */
  /*
    Doklad podľa § 25a je len daňová oprava — nič sa podľa neho neplatí
    (zníženie) alebo sa už zaplatilo (vrátenie). Bez „k úhrade“ a bez
    platobných údajov, inak by odberateľa naviedol zaplatiť ešte raz.
  */
  const lenOprava = Boolean((invoice as any).oprava_25a);
  const naUhradu = zostavaUhradit(invoice.total, zalohaSpolu);
  // Platobné údaje (karta vľavo vedľa súčtov) a ich QR.
  // Zaplatená zálohová sa tlačí ako výzva (bez boxu UHRADENÉ), ale bez QR a platobných údajov — inak by ju odberateľ mohol zaplatiť znova.
  const kresliPlatbu = !input.hidePayment && !isPaid && !lenOprava && invoice.status !== "paid";
  // Dobropis QR nemá nikdy (ani starší, kladne uložený) — pozri nižšie.
  // Ani pri dobierke, zápočte, úhrade zálohou, bráne či PayPale — QR by navádzal platiť druhýkrát.
  const kresliQr =
    Boolean(company.iban) && naUhradu > 0 && !dobropis && platbaNaUcetQrom(invoice.payment_method);
  /*
    Platobné údaje s QR sú vždy v karte vľavo vedľa súčtov (od 2026-11-06).
    Pod súčtami zaberala karta celú šírku a 150 bodov výšky — faktúra s
    jednou položkou, prenesením a pečiatkou alebo s desiatimi položkami tak
    poslala QR samotný na druhú stranu. Súčty a karta sú jeden blok: na
    stranu sa zmestia spolu, alebo spolu idú na ďalšiu.
  */
  const PLATBA_VYSKA = 110;
  const vyskaBloku = (riadkovRozpisu: number) =>
    Math.max(vyskaSuctov(riadkovRozpisu), kresliPlatbu ? PLATBA_VYSKA - 2 : 0);
  const bezNulovych = rozpisDph.filter((r) => r.zaklad || r.dph || r.pdp);
  if (
    bezNulovych.length &&
    bezNulovych.length < rozpisDph.length &&
    y - vyskaBloku(rozpisDph.length) < BOTTOM_LIMIT &&
    y - vyskaBloku(bezNulovych.length) >= BOTTOM_LIMIT
  )
    rozpisDph = bezNulovych;
  ensureSpace(vyskaBloku(rozpisDph.length));

  const totalsTop = y;
  let ty = y;
  /*
    So zľavou na doklad sa najprv ukáže, z čoho sa zľavovalo, potom zľava a až
    potom základ dane. Sumy v `invoice` už zľavu obsahujú, preto sa medzisúčet
    dopočítava naspäť.
  */
  // Bez zľavy je súčet bez DPH priamo základom dane — a ten už ukazuje rozpis
  // po sadzbách, takže riadok navyše je len pri zľave alebo bez rozpisu.
  if (discount > 0 || !rozpisDph.length) {
    drawTotalRow(
      cur,
      font,
      discount > 0 ? t.medzisucet : t.zakladDane,
      fmt(Number(invoice.subtotal) + discount, invoice.currency),
      totalsX,
      ty,
      totalsBlockW,
      ink,
      sub,
    );
    ty -= 18;
  }
  if (discount > 0) {
    drawTotalRow(
      cur,
      font,
      t.zlava,
      `− ${fmt(discount, invoice.currency)}`,
      totalsX,
      ty,
      totalsBlockW,
      ink,
      sub,
    );
    ty -= 18;
    if (!rozpisDph.length) {
      drawTotalRow(
        cur,
        font,
        t.zakladDane,
        fmt(Number(invoice.subtotal), invoice.currency),
        totalsX,
        ty,
        totalsBlockW,
        ink,
        sub,
      );
      ty -= 18;
    }
  }
  // Rozpis ako malá tabuľka Sadzba | Základ | DPH — po riadku na sadzbu, aby
  // faktúra zbytočne nenarástla o stranu.
  if (rozpisDph.length) {
    // Sadzba | Základ dane | DPH | Spolu — ako sumár v detaile faktúry.
    const stlpecZaklad = totalsX + totalsBlockW * 0.47;
    const stlpecDph = totalsX + totalsBlockW * 0.72;
    const pravy = totalsX + totalsBlockW;
    cur.drawText(san(t.sadzba), { x: totalsX, y: ty, size: 8, font, color: sub });
    drawAligned(cur, font, san(t.zakladDane), stlpecZaklad, ty, 8, sub, "right");
    drawAligned(cur, font, san(t.dph), stlpecDph, ty, 8, sub, "right");
    drawAligned(cur, font, san(t.spolu), pravy, ty, 8, sub, "right");
    ty -= 11;
    for (const r of rozpisDph) {
      if (r.odpocet) {
        cur.drawText(san(`${t.odpocetZalohy} ${r.odpocet}`), { x: totalsX, y: ty, size: 8, font, color: sub });
        ty -= 11.5;
      }
      const nazov = r.pdp ? stitokPdp : `${String(r.sadzba).replace(".", ",")}\u00A0%`;
      const prazdny = !r.zaklad && !r.dph;
      const farba = prazdny ? sub : ink;
      cur.drawText(san(nazov), { x: totalsX, y: ty, size: 9, font, color: sub });
      drawAligned(cur, font, san(fmt(r.zaklad, invoice.currency)), stlpecZaklad, ty, 8.5, farba, "right");
      drawAligned(
        cur,
        font,
        san(r.pdp && !oslobodenieDe ? "—" : fmt(r.dph, invoice.currency)),
        stlpecDph,
        ty,
        8.5,
        farba,
        "right",
      );
      drawAligned(cur, font, san(fmt(r.zaklad + (r.pdp ? 0 : r.dph), invoice.currency)), pravy, ty, 8.5, farba, "right");
      ty -= 11.5;
    }
    /*
      Súčtový riadok rekapitulácie — základy, DPH a spolu v tých istých
      stĺpcoch ako sadzby (checklist účtovníčky B2-6). Odpočty záloh sú
      v súčte so svojím znamienkom, takže sedí so sumou dokladu.
    */
    const r2 = (n: number) => Math.round(n * 100) / 100;
    const spoluZaklad = r2(rozpisDph.reduce((a, r) => a + r.zaklad, 0));
    const spoluDph = r2(rozpisDph.reduce((a, r) => a + (r.pdp ? 0 : r.dph), 0));
    cur.drawLine({
      start: { x: totalsX, y: ty + 6 },
      end: { x: pravy, y: ty + 6 },
      thickness: 0.5,
      color: sub,
    });
    ty -= 4;
    cur.drawText(san(t.spolu), { x: totalsX, y: ty, size: 9, font: bold, color: ink });
    drawAligned(cur, bold, san(fmt(spoluZaklad, invoice.currency)), stlpecZaklad, ty, 8.5, ink, "right");
    drawAligned(
      cur,
      bold,
      san(rcNaDoklade && !oslobodenieDe ? "—" : fmt(spoluDph, invoice.currency)),
      stlpecDph,
      ty,
      8.5,
      ink,
      "right",
    );
    drawAligned(cur, bold, san(fmt(r2(spoluZaklad + spoluDph), invoice.currency)), pravy, ty, 8.5, ink, "right");
    ty -= 11.5;
    ty -= 2;
  }
  // Celková suma dane patrí na faktúru vždy (§ 74 ods. 1), aj pod rozpis.
  if (!rcNaDoklade) {
    drawTotalRow(
      cur,
      font,
      proformaNieDanovy
        ? t.dphInformativne
        : rozpisDph.filter((r) => r.dph).length > 1
          ? t.dphSpolu
          : t.dph,
      // Bez dane zo zdanených záloh — tá je priznaná dokladom k platbe.
      fmt(
        Number(invoice.vat_total) -
          zdaneneZalohy.reduce((a, o) => a + o.riadky.reduce((b, r) => b + Number(r.dph), 0), 0),
        invoice.currency,
      ),
      totalsX,
      ty,
      totalsBlockW,
      ink,
      sub,
    );
    ty -= 18;
  } else if (rcNaDoklade) {
    drawTotalRow(
      cur,
      font,
      oslobodenieDe ? t.dph : t.dphPdp,
      fmt(0, invoice.currency),
      totalsX,
      ty,
      totalsBlockW,
      ink,
      sub,
    );
    ty -= 18;
  }
  if (zalohaNezdanena > 0) {
    drawTotalRow(
      cur,
      font,
      t.spolu,
      fmt(Number(invoice.total) - sumaZdanenych, invoice.currency),
      totalsX,
      ty,
      totalsBlockW,
      ink,
      sub,
    );
    ty -= 18;
    drawTotalRow(
      cur,
      font,
      t.zuctovanaZaloha,
      `− ${fmt(zalohaNezdanena, invoice.currency)}`,
      totalsX,
      ty,
      totalsBlockW,
      ink,
      sub,
    );
    ty -= 18;
  }
  cur.drawLine({
    start: { x: totalsX, y: ty + 6 },
    end: { x: totalsX + totalsBlockW, y: ty + 6 },
    color: hairline,
    thickness: 0.5,
  });
  ty -= 4;

  const heroH = HERO_H;
  /*
    Rámik sumy na úhradu: moderný a kompaktný plný vo farbe firmy, klasický
    len orámovaný čiernou — čierno-biely doklad bez plochy tlačiarenskej farby.
  */
  if (V.sumaPlnyRamik) {
    cur.drawRectangle({
      x: totalsX,
      y: ty - heroH,
      width: totalsBlockW,
      height: heroH,
      color: primary,
    });
    cur.drawRectangle({ x: totalsX, y: ty - heroH, width: 4, height: heroH, color: primaryDark });
  } else {
    cur.drawRectangle({
      x: totalsX,
      y: ty - heroH,
      width: totalsBlockW,
      height: heroH,
      color: white,
      borderColor: ink,
      borderWidth: 1,
    });
  }
  const heroPopis = V.sumaPlnyRamik ? rgb(0.85, 0.95, 0.9) : sub;
  const heroSuma = V.sumaPlnyRamik ? white : ink;
  // Dobropis sa neuhrádza — kladná suma pod „K úhrade“ by vyzerala ako výzva zaplatiť.
  const heroText = isPaid ? t.uhradene : typDokladu === "advance_payment" ? t.sumaNaUhradu : lenOprava || dobropis ? t.celkom : t.spoluKUhrade;
  if (V.hlavickaVPasiku) {
    // Kompaktný: popis a suma na jednom riadku.
    const zakl = ty - heroH / 2 - V.sumaVelkost * 0.35;
    cur.drawText(heroText, { x: totalsX + 12, y: ty - heroH / 2 - 3, size: 8.5, font: bold, color: heroPopis });
    drawAligned(cur, bold, fmt(naUhradu, invoice.currency), totalsX + totalsBlockW - 12, zakl, V.sumaVelkost, heroSuma, "right");
  } else {
    cur.drawText(heroText, {
      x: totalsX + 16,
      y: ty - 18,
      size: 9,
      font: bold,
      color: heroPopis,
    });
    drawAligned(
      cur,
      bold,
      fmt(naUhradu, invoice.currency),
      totalsX + totalsBlockW - 16,
      ty - heroH + 11,
      V.sumaVelkost,
      heroSuma,
      "right",
    );
  }
  if (isPaid) {
    const paidNote = `${t.uhradeneDna} ${datumNaDoklade(paidDate, jazyk)} · ${sposobUhrady(invoice.payment_method)}`;
    cur.drawText(san(paidNote), {
      x: totalsX,
      y: ty - heroH - 14,
      size: 9,
      font: bold,
      color: primaryDark,
    });
  }

  /* Faktúra si môže pečiatku zapnúť či vypnúť sama; bez voľby rozhoduje nastavenie firmy. */
  const peciatkaZapnuta =
    typeof (invoice as any).zobrazit_peciatku === "boolean"
      ? (invoice as any).zobrazit_peciatku
      : (company as any).invoice_show_stamp !== false;
  const kresliPeciatku = Boolean(input.stampBytes && input.stampMime && peciatkaZapnuta);
  /*
    Pečiatka firmy s čiarou a popisom „Pečiatka a podpis“. Obrázok stojí na
    `spodok + 16` a je vysoký najviac `maxH`, široký najviac 150 bodov; pomer
    strán obrázka ostane zachovaný.
  */
  const kresliObrazokPeciatky = async (spodok: number, maxH: number) => {
    if (!input.stampBytes || !input.stampMime) return;
    try {
      const img = input.stampMime.includes("png")
        ? await doc.embedPng(input.stampBytes)
        : await doc.embedJpg(input.stampBytes);
      const maxW = Math.min(150, totalsX - margin - 24);
      const mierka = Math.min(maxW / img.width, maxH / img.height, 1);
      const sw = img.width * mierka;
      const sh = img.height * mierka;
      const popis = t.peciatkaPodpis;
      const pw = font.widthOfTextAtSize(popis, 7.5);
      const sirka = Math.max(sw, pw);
      const stredX = margin + 12 + sirka / 2;
      cur.drawImage(img, { x: stredX - sw / 2, y: spodok + 16, width: sw, height: sh });
      cur.drawLine({
        start: { x: stredX - sirka / 2, y: spodok + 12 },
        end: { x: stredX + sirka / 2, y: spodok + 12 },
        color: hairline,
        thickness: 0.5,
      });
      cur.drawText(popis, { x: stredX - pw / 2, y: spodok + 2, size: 7.5, font, color: muted });
    } catch {
      /* poškodený obrázok pečiatky nesmie zabrániť vystaveniu dokladu */
    }
  };

  /*
    QR na platbu a odkaz PAYME. Formát QR podľa krajiny firmy: slovenská
    banka číta PAY by square, česká SPD. Dovtedy sa aj slovenským firmám
    kreslil český SPD, takže QR vyzeral funkčne a banka ho prečítať nemusela.
    PAYME v mobile otvorí bankovú aplikáciu s vyplneným príkazom (Tatra
    banka, Slovenská sporiteľňa) — len slovenské firmy a eurá.
  */
  const pripravQr = async () => {
    const qr = await textQrPlatby(
      {
        iban: company.iban,
        suma: naUhradu,
        mena: invoice.currency,
        vs: vsVystavenej(invoice) || null,
        sprava: `${t.spravaQr} ${invoice.invoice_number}`,
        splatnost: invoice.due_date,
        prijemca: company.name,
        bic: company.swift,
      },
      company.country,
    );
    if (!qr) throw new Error("bez QR");
    const dataUrl = await QRCode.toDataURL(qr.text, { margin: 0, width: 240 });
    const png = await doc.embedPng(dataUrl);
    const payme =
      krajinaDane(company.country) === "SK"
        ? paymeOdkaz({
            iban: company.iban,
            suma: naUhradu,
            mena: invoice.currency,
            vs: vsVystavenej(invoice) || null,
            sprava: `${t.spravaQr} ${invoice.invoice_number}`,
            splatnost: invoice.due_date,
            prijemca: company.name,
          })
        : null;
    return { png, payme };
  };
  const PAYME_POPIS = t.paymeTlacidlo;
  const kresliPayme = (bx: number, by: number, odkaz: string) => {
    const bw = bold.widthOfTextAtSize(PAYME_POPIS, 7.5) + 14;
    cur.drawRectangle({ x: bx, y: by, width: bw, height: 13, color: primary });
    cur.drawText(PAYME_POPIS, { x: bx + 7, y: by + 3.8, size: 7.5, font: bold, color: white });
    const annot = doc.context.register(
      doc.context.obj({
        Type: "Annot",
        Subtype: "Link",
        Rect: [bx, by, bx + bw, by + 13],
        Border: [0, 0, 0],
        A: { Type: "Action", S: "URI", URI: PDFString.of(odkaz) },
      }),
    );
    cur.node.addAnnot(annot);
  };

  /*
    Ľavý stĺpec vedľa súčtov. Zhora ho berie platobná karta (údaje pod sebou,
    QR vpravo), pod ňou ostáva voľné miesto pre pečiatku, prenesenie alebo
    vety a poznámky. Karta sa kreslí na tej istej strane ako súčty — QR tak
    nikdy neostane sám na ďalšej strane.
  */
  const spodokSuctov = ty - heroH;
  const lavaSirka = totalsX - margin - 20;
  let lavyHore = totalsTop + 4;
  let platbaSpodok = Number.POSITIVE_INFINITY;
  const riadkyPlatby: [string, string][] = [
    [t.iban, company.iban ?? "—"],
    [t.swift, company.swift ?? "—"],
    [t.variabilnySymbol, vsVystavenej(invoice) || "—"],
    [t.datumSplatnosti, datumNaDoklade(invoice.due_date, jazyk)],
  ];
  if (kresliPlatbu) {
    const vX = margin;
    const vW = lavaSirka;
    const vQr = 68;
    const vH = PLATBA_VYSKA;
    const vHore = totalsTop + 4;
    cur.drawRectangle({
      x: vX,
      y: vHore - vH,
      width: vW,
      height: vH,
      color: white,
      borderColor: hairline,
      borderWidth: 0.7,
    });
    cur.drawRectangle({ x: vX, y: vHore - vH, width: 3, height: vH, color: primary });
    cur.drawText(t.platobneUdaje, { x: vX + 12, y: vHore - 16, size: 8, font: bold, color: muted });
    const stlpecW = vW - 12 - (kresliQr ? vQr + 18 : 12);
    riadkyPlatby.forEach(([k, v], i) => {
      const ry = vHore - 28 - i * 20;
      cur.drawText(String(k), { x: vX + 12, y: ry, size: 7, font, color: muted });
      // IBAN sa nesmie skrátiť — radšej menšie písmo.
      let vel = 9;
      while (vel > 7 && bold.widthOfTextAtSize(String(v), vel) > stlpecW) vel -= 0.25;
      cur.drawText(ellipsize(String(v), bold, vel, stlpecW), { x: vX + 12, y: ry - 9.5, size: vel, font: bold, color: ink });
    });
    /*
      QR na platbu len keď je čo platiť: dobropis vracia peniaze opačným smerom
      a QR na IBAN vystavovateľa by odberateľa naviedol poslať ich ešte raz.
    */
    if (kresliQr) {
      try {
        const { png, payme } = await pripravQr();
        const qrX = vX + vW - vQr - 10;
        const qrY = vHore - 20 - vQr;
        const qrPopisW = bold.widthOfTextAtSize(t.qrPlatba, 7);
        cur.drawText(t.qrPlatba, { x: vX + vW - 8 - qrPopisW, y: vHore - 16, size: 7, font: bold, color: muted });
        cur.drawImage(png, { x: qrX, y: qrY, width: vQr, height: vQr });
        if (payme) {
          const bw = bold.widthOfTextAtSize(PAYME_POPIS, 7.5) + 14;
          kresliPayme(Math.min(qrX, vX + vW - bw - 6), vHore - vH + 5, payme);
        }
      } catch {
        /* ignore */
      }
    }
    platbaSpodok = vHore - vH;
    lavyHore = platbaSpodok - 10;
  }
  /** Výška voľného miesta vľavo pod kartou (alebo vedľa celých súčtov). */
  const lavoDostupne = lavyHore - 4 - spodokSuctov;
  let lavyObsadeny = false;

  /*
    Pečiatka do voľného miesta vľavo od súčtov — tam sa na papierovej faktúre
    pečiatkuje a podpisuje. Keď je miesto pod platobnou kartou príliš nízke,
    pečiatka ide pod celý blok (nižšie, `peciatkaNaKonci`).
  */
  let peciatkaNaKonci = false;
  if (kresliPeciatku) {
    const maxH = lavyHore - spodokSuctov - 16;
    if (!kresliPlatbu || maxH >= 40) {
      await kresliObrazokPeciatky(spodokSuctov, maxH);
      lavyObsadeny = true;
    } else peciatkaNaKonci = true;
  }

  /*
    Prenesenie daňovej povinnosti vľavo vedľa súčtov, kde je inak prázdno
    (ak tam nesedí pečiatka). Pod platobnými údajmi rámik pridával vlastný
    riadok výšky a faktúra s textom nad položkami kvôli nemu mala dve strany.
  */
  if (textPrenesenia && !lavyObsadeny && !prenesenieHotove) {
    const sirka = lavaSirka;
    const riadky = wrapLines(textPrenesenia, bold, 9, sirka - 16);
    const vyska = riadky.length * 11.5 + 14;
    if (sirka >= 160 && vyska <= lavoDostupne) {
      const hore = lavyHore;
      cur.drawRectangle({
        x: margin,
        y: hore - vyska,
        width: sirka,
        height: vyska,
        color: rgb(0.98, 0.94, 0.84),
        borderColor: rgb(0.85, 0.7, 0.3),
        borderWidth: 0.7,
      });
      let ry = hore - 13;
      for (const ln of riadky) {
        cur.drawText(ln, { x: margin + 8, y: ry, size: 9, font: bold, color: rgb(0.4, 0.28, 0.05) });
        ry -= 11.5;
      }
      prenesenieHotove = true;
      lavyObsadeny = true;
      if (cur !== page) prenesenieMimoPrvejStrany = true;
    }
  }

  /*
    Vety pod súčtami (§ 68d/§ 65/§ 66, režim DPH) a poznámky do voľného
    miesta vľavo vedľa súčtov, keď sa tam zmestia; inak idú pod blok súčtov.
  */
  const vetyPodSuctami = [
    ...vetyNaDoklad({
      danZPrijatejPlatby: (company as any).dan_z_prijatej_platby,
      osobitnaUprava: invoice.osobitna_uprava,
      // Nemecká firma: § 14a Abs. 6 (Differenzbesteuerung) a § 14 Abs. 4 Nr. 9 UStG.
      krajina: cudziVystavovatel ? null : krajinaDane(company.country),
      upozornenieUschova: (invoice as any).de_hinweis_aufbewahrung,
    }),
    // Zálohová faktúra nie je daňový doklad — veta pod súčtami (účtovníčka 3. 12. 2026).
    ...(proformaNieDanovy ? [t.zalohovaNieJeDanovyDoklad] : []),
  ];
  const rezimVystavovatela = rezimFirmy(company as FirmaDph);
  const textDph =
    Number(invoice.vat_total ?? 0) > 0
      ? null
      : rezimVystavovatela.schema === "de_kleinunternehmer"
        ? vetyDe(jazyk).kleinunternehmer
        : rezimVystavovatela.textNaDoklad;
  let poznamkyHotove = false;
  if (!lavyObsadeny) {
    const sirka = lavaSirka;
    const tucne = [...vetyPodSuctami, ...(textDph ? [textDph] : [])].flatMap((v) =>
      wrapLines(v, bold, 9, sirka),
    );
    const pozn = invoice.notes ? wrapLines(String(invoice.notes), font, 9, sirka) : [];
    const vyska =
      tucne.length * 11 + (tucne.length && pozn.length ? 6 : 0) + (pozn.length ? 13 + pozn.length * 11 : 0);
    if (sirka >= 160 && vyska > 0 && vyska <= lavoDostupne) {
      let ly = lavyHore - 6;
      for (const ln of tucne) {
        cur.drawText(ln, { x: margin, y: ly, size: 9, font: bold, color: sub });
        ly -= 11;
      }
      if (pozn.length) {
        if (tucne.length) ly -= 6;
        cur.drawText(t.poznamky, { x: margin, y: ly, size: 8, font: bold, color: muted });
        ly -= 13;
        for (const ln of pozn) {
          cur.drawText(ln, { x: margin, y: ly, size: 9, font, color: sub });
          ly -= 11;
        }
      }
      poznamkyHotove = true;
    }
  }

  /*
    Faktúra v cudzej mene musí mať daň vyčíslenú aj v domácej mene firmy
    (vysvetlenie pri kreslení nižšie).
  */
  const riadkyPrepoctu =
    trebaPrepocet(invoice.currency, domacaMena(company.country)) &&
    invoice.exchange_rate &&
    invoice.vat_total_eur != null &&
    Number(invoice.vat_total ?? 0) !== 0
      ? wrapLines(
          textPrepoctu(
            String(invoice.currency),
            Number(invoice.exchange_rate),
            String(invoice.exchange_rate_date ?? invoice.delivery_date ?? invoice.issue_date),
            Number(invoice.vat_total_eur),
            krajinaDane(company.country) === "CZ" ? "cz" : krajinaDane(company.country) === "DE" ? "de" : "sk",
            krajinaKurzu(company.country),
            (invoice as any).exchange_rate_source,
          ),
          font,
          9,
          innerW,
        )
      : [];

  y = Math.min(ty - heroH - (isPaid ? 38 : 18), platbaSpodok - 18);

  /*
    Faktúra v cudzej mene musí mať daň vyčíslenú aj v domácej mene firmy:
    slovenská v eurách kurzom ECB zo dňa pred dodaním (§ 26 ods. 1 zákona o
    DPH), česká v korunách kurzom ČNB ke dni plnění (§ 4 odst. 5 ZDPH).
    Bez tejto vety je doklad neúplný, hoci sumy v nej sedia. Stojí hneď pod
    súčtami (ku ktorým patrí).
  */
  if (riadkyPrepoctu.length) {
    const lines = riadkyPrepoctu;
    ensureSpace(14 + lines.length * 11 + 8);
    lines.forEach((ln) => {
      cur.drawText(ln, { x: margin, y, size: 9, font, color: sub });
      y -= 11;
    });
    y -= 8;
  }

  if (kresliPlatbu) {
    // ── GoPay online payment card (only when a payment link is available) ──
    if (input.paymentLinkUrl) {
      const gpH = 130;
      ensureSpace(gpH + 12);
      const gpX = margin;
      const gpY = y;
      const gpW = innerW;
      const gpQR = 96;

      cur.drawRectangle({
        x: gpX,
        y: gpY - gpH,
        width: gpW,
        height: gpH,
        color: white,
        borderColor: hairline,
        borderWidth: 0.7,
      });
      cur.drawRectangle({ x: gpX, y: gpY - gpH, width: 3, height: gpH, color: primary });
      cur.drawText("ONLINE PLATBA GOPAY", {
        x: gpX + 16,
        y: gpY - 20,
        size: 8,
        font: bold,
        color: muted,
      });

      // Pseudo "button" — emerald rounded-ish rect with white label
      const btnLabel = "Zaplatiť online";
      const btnPadX = 14;
      const btnH = 26;
      const btnW = bold.widthOfTextAtSize(btnLabel, 11) + btnPadX * 2;
      const btnX = gpX + 16;
      const btnY = gpY - 50;
      cur.drawRectangle({ x: btnX, y: btnY - btnH, width: btnW, height: btnH, color: primary });
      cur.drawText(btnLabel, {
        x: btnX + btnPadX,
        y: btnY - btnH + 8,
        size: 11,
        font: bold,
        color: white,
      });

      cur.drawText("Naskenujte QR kód alebo otvorte odkaz:", {
        x: gpX + 16,
        y: btnY - btnH - 16,
        size: 8.5,
        font,
        color: muted,
      });
      const linkStr = ellipsize(String(input.paymentLinkUrl), font, 9, gpW - gpQR - 64);
      cur.drawText(linkStr, {
        x: gpX + 16,
        y: btnY - btnH - 30,
        size: 9,
        font: bold,
        color: primaryDark,
      });

      try {
        const dataUrl = await QRCode.toDataURL(String(input.paymentLinkUrl), {
          margin: 0,
          width: 240,
        });
        const png = await doc.embedPng(dataUrl);
        const qrX = gpX + gpW - gpQR - 16;
        const qrY = gpY - gpH + (gpH - gpQR) / 2;
        cur.drawImage(png, { x: qrX, y: qrY, width: gpQR, height: gpQR });
        cur.drawText("ONLINE PLATBA GOPAY", {
          x: qrX - 8,
          y: qrY + gpQR + 6,
          size: 7,
          font: bold,
          color: muted,
        });
      } catch {
        /* ignore */
      }

      y = gpY - gpH - 24;
    }
  }

  // ── Reverse charge legal text (keď sa nezmestil vedľa súčtov) ──
  if (textPrenesenia && !prenesenieHotove) {
    const rcText = textPrenesenia;
    const rcLines = wrapLines(rcText, bold, 9.5, innerW - 16);
    const needed = rcLines.length * 12 + 16;
    if (cur !== page || y - needed < BOTTOM_LIMIT) prenesenieMimoPrvejStrany = true;
    ensureSpace(needed);
    cur.drawRectangle({
      x: margin,
      y: y - (rcLines.length * 12 + 14),
      width: innerW,
      height: rcLines.length * 12 + 14,
      color: rgb(0.98, 0.94, 0.84),
      borderColor: rgb(0.85, 0.7, 0.3),
      borderWidth: 0.7,
    });
    let ry = y - 12;
    rcLines.forEach((ln) => {
      cur.drawText(ln, {
        x: margin + 8,
        y: ry,
        size: 9.5,
        font: bold,
        color: rgb(0.4, 0.28, 0.05),
      });
      ry -= 12;
    });
    y -= rcLines.length * 12 + 22;
  }

  /*
    Vety osobitných úprav (§ 68d, § 65, § 66). Bez nich je doklad neúplný, aj
    keď sumy na ňom sedia — na rozdiel od prenesenia daňovej povinnosti nemajú
    vlastný rámik, sú to riadky pod súčtami.
  */
  for (const veta of poznamkyHotove ? [] : vetyPodSuctami) {
    const lines = wrapLines(veta, bold, 9.5, innerW);
    ensureSpace(lines.length * 12);
    lines.forEach((ln) => {
      cur.drawText(ln, { x: margin, y, size: 9.5, font: bold, color: sub });
      y -= 12;
    });
    y -= 6;
  }

  /*
    Neplatiteľ musí na doklade povedať, prečo na ňom nie je daň — a osoba
    registrovaná podľa § 7 alebo § 7a aj to, že IČ DPH na doklade z nej
    platiteľa nerobí.

    Doklad, na ktorom daň vyčíslená je, vetu nedostane ani vtedy, keď je firma
    dnes vedená ako neplatiteľ: faktúra má niesť stav spred zmeny, nie dnešný.
  */
  if (textDph && !poznamkyHotove) {
    const lines = wrapLines(textDph, bold, 9.5, innerW);
    ensureSpace(lines.length * 12);
    lines.forEach((ln) => {
      cur.drawText(ln, { x: margin, y, size: 9.5, font: bold, color: sub });
      y -= 12;
    });
    y -= husto ? 4 : 10;
  }

  if (invoice.notes && !poznamkyHotove) {
    const noteLines = wrapLines(String(invoice.notes), font, 9.5, innerW);
    /*
      Poznámka je obyčajný text — dlhá sa zalomí na ďalšiu stranu po riadkoch.
      Celá naraz by pre pár riadkov posunula na novú stranu aj krátky začiatok.
      Nadpis ostáva aspoň s dvoma riadkami.
    */
    ensureSpace(14 + Math.min(2, noteLines.length) * 12);
    cur.drawText(t.poznamky, { x: margin, y, size: 8, font: bold, color: muted });
    y -= 14;
    noteLines.forEach((ln) => {
      ensureSpace(12);
      cur.drawText(ln, { x: margin, y, size: 9.5, font, color: sub });
      y -= 12;
    });
    y -= 12;
  }

  /*
    Pečiatka, ktorá sa nezmestila pod platobnú kartu vedľa súčtov, ide pod
    celý blok vľavo — tak ako podpis na konci papierovej faktúry. Na
    poslednej strane sa radšej zmenší (do 40 bodov), než aby kvôli nej
    vznikla nová strana.
  */
  if (peciatkaNaKonci) {
    const PECIATKA_MAX = 72;
    const PECIATKA_MIN = 40;
    let vyska = Math.min(PECIATKA_MAX, y - 20 - BOTTOM_LIMIT);
    if (vyska < PECIATKA_MIN) {
      ensureSpace(PECIATKA_MAX + 20);
      vyska = PECIATKA_MAX;
    }
    const spodok = y - 20 - vyska;
    await kresliObrazokPeciatky(spodok, vyska);
    y = spodok - 8;
  }

  /*
    Dodací list: podpisy toho, kto tovar odovzdal, a toho, kto ho prevzal.
    Dve čiary vedľa seba na konci dokladu, pod všetkými údajmi.
  */
  if (dodaciList) {
    ensureSpace(husto ? 26 : 58);
    y -= husto ? 10 : 30;
    const sirkaPola = (innerW - 40) / 2;
    [t.odovzdal, t.prevzal].forEach((popis, i) => {
      const x = margin + i * (sirkaPola + 40);
      cur.drawLine({
        start: { x, y },
        end: { x: x + sirkaPola, y },
        color: muted,
        thickness: 0.6,
      });
      cur.drawText(san(popis), { x, y: y - 12, size: 8.5, font, color: muted });
    });
    y -= husto ? 18 : 24;
  }

  // ── Footer on every page ──
  /*
    Pätička (od 2026-11): tenká čiara v akcentovej farbe, pod ňou v jednom
    riadku Vystavil · Telefón · E-mail · Web — každý so sivým popisom nad
    hodnotou, prázdne sa vynechajú a zvyšné sa rozdelia rovnomerne. Dlhá
    hodnota sa zalomí (e-mail pred „@“), nikdy nepretečie do suseda.
    Najspodnejší riadok: text pätičky z Vzhľadu faktúry (bez zopakovaného
    zápisu v OR, ten je v rámiku dodávateľa), inak „Vystavené cez Faktero“,
    a číslo strany vpravo. Všetko sa zmestí do FOOTER_RESERVE.
  */
  const zapisFirmy = textZapisuVRegistri(company);
  const pataZNastaveni = String(company.invoice_footer ?? "").trim();
  /*
    Platiacej firme sa „Vystavené cez Faktero — faktero.sk“ netlačí (Tony
    9. 12. 2026); verzia zadarmo ho má, kým nemá vlastný text pätičky.
  */
  const footerText = pataZNastaveni
    ? vlastnyTextPaty(pataZNastaveni, zapisFirmy)
    : input.bezZnackyFaktero
      ? ""
      : t.vystaveneCez;
  /*
    Nemecká firma: Registergericht, HRB a Geschäftsführer patria na obchodné
    listy (§ 35a GmbHG, § 37a HGB) — v spodnom riadku, keď sú vyplnené.
  */
  const pataDe = krajinaDane(company.country) === "DE" ? pataFirmyDe(company as any) : null;
  const strana = ({ sk: "Strana", cs: "Strana", en: "Page", de: "Seite", hu: "Oldal" } as Record<string, string>)[jazyk] ?? "Strana";
  const polozkyPata = polozkyPaty(
    {
      vystavil: input.vystavil?.trim() || menoVystavitela(null, company),
      phone: company.phone,
      email: company.email,
      website: company.website,
    },
    jazyk,
  );
  const PATA_CIARA_Y = 55;
  const PATA_POPIS_Y = 46;
  const PATA_HODNOTA_Y = 36.5;
  const PATA_RIADOK = 8.5;
  const PATA_VELKOST = 8;
  const stlpecW = polozkyPata.length ? innerW / polozkyPata.length : innerW;
  const stlpce = polozkyPata.map((pol, i) => ({
    ...pol,
    x: margin + i * stlpecW,
    riadky: zalomHodnotuPaty(san(pol.hodnota), font, PATA_VELKOST, stlpecW - 10, 3),
  }));
  const najviacRiadkov = Math.max(1, ...stlpce.map((s) => s.riadky.length));
  const spodnyY = Math.min(16, PATA_HODNOTA_Y - najviacRiadkov * PATA_RIADOK - 4);
  const spodnyText = [footerText, pataDe].filter(Boolean).join(" · ");
  pages.forEach((p, i) => {
    p.drawLine({
      start: { x: margin, y: PATA_CIARA_Y },
      end: { x: width - margin, y: PATA_CIARA_Y },
      color: V.farebny ? primary : hairline,
      thickness: V.farebny ? 1 : 0.7,
    });
    stlpce.forEach((s) => {
      p.drawText(san(s.popis), { x: s.x, y: PATA_POPIS_Y, size: 6.5, font, color: muted });
      s.riadky.forEach((riadok, r) => {
        p.drawText(riadok, {
          x: s.x,
          y: PATA_HODNOTA_Y - r * PATA_RIADOK,
          size: PATA_VELKOST,
          font,
          color: ink,
        });
      });
      if (s.odkaz) {
        const sirka = Math.max(...s.riadky.map((r) => font.widthOfTextAtSize(r, PATA_VELKOST)));
        const annot = doc.context.register(
          doc.context.obj({
            Type: "Annot",
            Subtype: "Link",
            Rect: [
              s.x,
              PATA_HODNOTA_Y - (s.riadky.length - 1) * PATA_RIADOK - 2,
              s.x + sirka,
              PATA_HODNOTA_Y + PATA_VELKOST,
            ],
            Border: [0, 0, 0],
            A: { Type: "Action", S: "URI", URI: PDFString.of(s.odkaz) },
          }),
        );
        p.node.addAnnot(annot);
      }
    });
    const pageLabel = `${strana} ${i + 1} / ${pages.length}`;
    const plw = font.widthOfTextAtSize(pageLabel, 7);
    p.drawText(pageLabel, { x: width - margin - plw, y: spodnyY, size: 7, font, color: muted });
    if (spodnyText) {
      const riadky = wrapLines(san(spodnyText), font, 6.5, innerW - plw - 16);
      const dva = riadky.length > 2 ? [riadky[0], ellipsize(riadky.slice(1).join(" "), font, 6.5, innerW - plw - 16)] : riadky;
      dva.forEach((riadok, r) => {
        p.drawText(riadok, { x: margin, y: spodnyY - r * 7.5, size: 6.5, font, color: muted });
      });
    }
  });

  // Doklad testovacej firmy nesmie vyzerať ako skutočný (testovacia-firma.ts).
  if (jeTestovacia(input.company)) nakresliVodotlacTest(doc.getPages(), bold);

  return { bajty: await doc.save(), prenesenieMimoPrvejStrany, pocetStran: pages.length };
}

/** Text vodotlače na dokladoch testovacej firmy. */
export const VODOTLAC_TEST = "TEST";

/**
 * Šikmá vodotlač „TEST“ cez stred každej strany. Kreslí sa len pre testovaciu
 * firmu — PDF skutočných firiem sa nemení (preto ani VERZIA_SABLONY_PDF).
 */
export function nakresliVodotlacTest(strany: PDFPage[], pismo: PDFFont): void {
  const velkost = 150;
  const sirka = pismo.widthOfTextAtSize(VODOTLAC_TEST, velkost);
  const uhol = 45;
  const rad = (uhol * Math.PI) / 180;
  for (const p of strany) {
    const { width, height } = p.getSize();
    // Stred textu do stredu strany: posun začiatku o polovicu šírky po uhle.
    const x = width / 2 - (Math.cos(rad) * sirka) / 2 + (Math.sin(rad) * velkost * 0.35);
    const y = height / 2 - (Math.sin(rad) * sirka) / 2 - (Math.cos(rad) * velkost * 0.35);
    p.drawText(VODOTLAC_TEST, {
      x,
      y,
      size: velkost,
      font: pismo,
      color: rgb(0.85, 0.15, 0.15),
      opacity: 0.13,
      rotate: degrees(uhol),
    });
  }
}

// Column layout — fixed widths inside innerW (sum = innerW).
function computeCols(innerW: number) {
  // Tuned so numeric columns fit "16 666,67 EUR" / "20 000,00 EUR" at 10pt
  // (Roboto) without colliding. innerW ≈ 507pt on A4 with 44pt margins.
  const name = 178;
  const qty = 48;
  const unit = 28;
  const price = 100;
  const vat = 42;
  const tot = innerW - (name + qty + unit + price + vat);
  const x0 = 44; // margin
  return {
    name: { x: x0, w: name },
    qty: { x: x0 + name, w: qty },
    unit: { x: x0 + name + qty, w: unit },
    price: { x: x0 + name + qty + unit, w: price },
    vat: { x: x0 + name + qty + unit + price, w: vat },
    tot: { x: x0 + name + qty + unit + price + vat, w: tot },
  };
}

// Word-wrap with hard break for tokens longer than the column.
function wrapLines(text: string, f: PDFFont, size: number, maxW: number): string[] {
  if (!text) return [];
  // Riadky, ktoré človek zalomil sám (rozpis položky, text nad položkami), ostávajú zalomené.
  if (/\r?\n/.test(String(text)))
    return String(text)
      .split(/\r?\n/)
      .flatMap((odstavec) => (odstavec.trim() ? wrapLines(odstavec, f, size, maxW) : [""]));
  const words = String(text).split(/\s+/).filter(Boolean);
  const out: string[] = [];
  let line = "";
  const widthOf = (s: string) => f.widthOfTextAtSize(s, size);
  const hardSplit = (w: string): string[] => {
    const parts: string[] = [];
    let cur = "";
    for (const ch of w) {
      if (widthOf(cur + ch) > maxW && cur) {
        parts.push(cur);
        cur = ch;
      } else cur += ch;
    }
    if (cur) parts.push(cur);
    return parts;
  };
  for (const w of words) {
    if (widthOf(w) > maxW) {
      if (line) {
        out.push(line);
        line = "";
      }
      const chunks = hardSplit(w);
      for (let i = 0; i < chunks.length - 1; i++) out.push(chunks[i]);
      line = chunks[chunks.length - 1];
      continue;
    }
    const trial = line ? `${line} ${w}` : w;
    if (widthOf(trial) > maxW) {
      out.push(line);
      line = w;
    } else line = trial;
  }
  if (line) out.push(line);
  return out;
}

/**
 * Hodnota v stĺpci pätičky: zalomí sa na prirodzenom mieste (pred „@“, za
 * bodkou, pomlčkou, lomkou, medzerou), inak tvrdo podľa šírky. Viac riadkov,
 * než sa zmestí, sa skráti trojbodkou — do suseda nikdy nepretečie.
 */
function zalomHodnotuPaty(text: string, f: PDFFont, size: number, maxW: number, maxRiadkov: number): string[] {
  const out: string[] = [];
  let zvysok = text.trim();
  const sirka = (s: string) => f.widthOfTextAtSize(s, size);
  while (zvysok && out.length < maxRiadkov) {
    if (sirka(zvysok) <= maxW) {
      out.push(zvysok);
      zvysok = "";
      break;
    }
    if (out.length === maxRiadkov - 1) {
      out.push(ellipsize(zvysok, f, size, maxW));
      zvysok = "";
      break;
    }
    let najdlhsi = 0;
    for (let i = 1; i < zvysok.length; i++) {
      if (sirka(zvysok.slice(0, i)) > maxW) break;
      najdlhsi = i;
    }
    // E-mail sa najradšej láme pred „@“ (meno / doména), keď to nenechá riadok poloprázdny.
    const zavinac = zvysok.indexOf("@");
    let zlom = zavinac > najdlhsi / 3 && zavinac <= najdlhsi ? zavinac : 0;
    for (let i = najdlhsi; i > 0 && !zlom; i--) {
      const ch = zvysok[i];
      const pred = zvysok[i - 1];
      if (ch === "@" || ch === " " || /[.\-/_]/.test(pred)) {
        zlom = i;
        break;
      }
    }
    // Zlom príliš na začiatku by nechal pol riadka prázdneho — radšej podľa šírky.
    if (zlom < najdlhsi / 2) zlom = Math.max(1, najdlhsi);
    out.push(zvysok.slice(0, zlom).trimEnd());
    zvysok = zvysok.slice(zlom).trimStart();
  }
  return out;
}

function ellipsize(text: string, f: PDFFont, size: number, maxW: number): string {
  if (f.widthOfTextAtSize(text, size) <= maxW) return text;
  const ell = "…";
  let lo = 0,
    hi = text.length;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (f.widthOfTextAtSize(text.slice(0, mid) + ell, size) <= maxW) lo = mid;
    else hi = mid - 1;
  }
  return text.slice(0, lo) + ell;
}

function drawAligned(
  page: PDFPage,
  font: PDFFont,
  text: string,
  x: number,
  y: number,
  size: number,
  color: any,
  align: "left" | "right",
) {
  const w = font.widthOfTextAtSize(text, size);
  page.drawText(text, { x: align === "right" ? x - w : x, y, size, font, color });
}

function drawTotalRow(
  page: PDFPage,
  font: PDFFont,
  label: string,
  value: string,
  x: number,
  y: number,
  w: number,
  ink: any,
  muted: any,
) {
  page.drawText(san(label), { x, y, size: 10, font, color: muted });
  drawAligned(page, font, san(value), x + w, y, 10.5, ink, "right");
}

function addressLines(street?: string, zip?: string, city?: string, country?: string): string[] {
  const lines: string[] = [];
  if (street) lines.push(String(street));
  const cityLine = [zip, city].filter(Boolean).join(" ");
  if (cityLine) lines.push(cityLine);
  if (country) lines.push(String(country));
  return lines;
}

function fmtQty(q: any): string {
  const n = Number(q);
  return Number.isInteger(n) ? String(n) : n.toFixed(2);
}

function drawPartyCard(
  page: PDFPage,
  font: PDFFont,
  bold: PDFFont,
  x: number,
  y: number,
  w: number,
  label: string,
  p: {
    name?: string;
    lines: string[];
    ico?: string;
    dic?: string;
    ic_dph?: string;
    email?: string;
    /** Viac e-mailov (odberateľ: hlavný + „Uviesť na faktúre“) — každý na vlastnom riadku. */
    emaily?: string[];
    phone?: string;
    /** Zápis v obchodnom registri — pod identifikátormi, menším sivým písmom. */
    zapis?: string | null;
  },
  c: { ink: any; sub: any; muted: any; hairline: any; primary: any; surface: any },
  /* Popisky identifikátorov v jazyku dokladu — „IČO" Nemcovi nič nepovie. */
  popis: { ico: string; dic: string; icDph: string },
  /*
    kresli: false karta sa len zmeria (nič nenakreslí) — kvôli rovnakej výške
    oboch rámikov. vyska: najmenšia výška rámika.
  */
  rezim: { kresli: boolean; vyska?: number; husto?: boolean } = { kresli: true },
): number {
  // Kompaktný vzhľad: menšie okraje, písmo a riadkovanie rámika.
  const H = Boolean(rezim.husto);
  const padX = H ? 10 : 16;
  const sirkaTextu = w - padX * 2;
  const pis: PDFPage["drawText"] = (text, o) => {
    if (rezim.kresli) page.drawText(text, o);
  };
  const padTop = H ? 9 : 14;
  let cy = y - padTop;

  // Label
  pis(san(label), { x: x + padX, y: cy - 4, size: H ? 7 : 8, font: bold, color: c.primary });
  cy -= H ? 12 : 16;

  /*
    Názov sa zalomí podľa skutočnej šírky písma, nikdy nepretečie za rámik ani
    za okraj strany (napr. „Domov sociálnych služieb pre dospelých v Zavare").
    Dlhý názov (> 40 znakov) má písmo o ~15 % menšie. Prvý riadok sedí presne
    tam, kde doteraz, ďalšie riadky majú riadkovanie 1,25.
  */
  const nazov = san(String(p.name ?? "").trim());
  if (nazov) {
    const velkost = H ? (nazov.length > 40 ? 9.5 : 11) : nazov.length > 40 ? 11 : 13;
    const riadkovanie = velkost * 1.25;
    const riadky = wrapLines(nazov, bold, velkost, sirkaTextu);
    riadky.forEach((riadok, i) => {
      pis(riadok, {
        x: x + padX,
        y: cy - (velkost * 12) / 13 - i * riadkovanie,
        size: velkost,
        font: bold,
        color: c.ink,
      });
    });
    cy -= (H ? 14 : 18) + (riadky.length - 1) * riadkovanie;
  }

  // Adresa — dlhá ulica sa zalomí do šírky rámika.
  p.lines
    .flatMap((l) => wrapLines(san(l), font, H ? 8.5 : 9.5, sirkaTextu))
    .forEach((l) => {
      pis(l, { x: x + padX, y: cy - (H ? 9 : 10), size: H ? 8.5 : 9.5, font, color: c.sub });
      cy -= H ? 10.5 : 12.5;
    });

  // Tax IDs (compact)
  const ids: [string, string][] = [];
  if (p.ico) ids.push([popis.ico, String(p.ico)]);
  if (p.dic) ids.push([popis.dic, String(p.dic)]);
  if (p.ic_dph) ids.push([popis.icDph, String(p.ic_dph)]);
  if (ids.length) {
    cy -= H ? 3 : 5;
    if (rezim.kresli)
      page.drawLine({
        start: { x: x + padX, y: cy },
        end: { x: x + w - padX, y: cy },
        color: c.hairline,
        thickness: 0.5,
      });
    cy -= 3;
    ids.forEach(([k, v]) => {
      pis(san(k), { x: x + padX, y: cy - (H ? 9 : 10), size: H ? 7.5 : 8.5, font, color: c.muted });
      /*
        Hodnota začína až za popiskom, nie na pevnej pozícii — nemecké
        „Firmenbuchnummer" je dlhšie než „IČO" a číslo sa naň lepilo bez
        medzery.
      */
      const sirkaPopisku = font.widthOfTextAtSize(san(k), 8.5);
      const odsadenie = Math.max(48, sirkaPopisku + 8);
      pis(ellipsize(san(v), bold, 9.5, sirkaTextu - odsadenie), {
        x: x + padX + odsadenie,
        y: cy - (H ? 9 : 10),
        size: H ? 8.5 : 9.5,
        font: bold,
        color: c.ink,
      });
      cy -= H ? 10.5 : 12.5;
    });
  }

  /*
    Zápis v obchodnom registri (§ 3a ObZ, § 435 OZ) — celý text, aj na dva
    riadky; nikdy sa neskracuje, je to povinný údaj.
  */
  const zapis = san(String(p.zapis ?? "").trim());
  if (zapis) {
    cy -= 2;
    wrapLines(zapis, font, 7.5, sirkaTextu).forEach((riadok) => {
      pis(riadok, { x: x + padX, y: cy - 8, size: 7.5, font, color: c.muted });
      cy -= 9;
    });
  }

  // Dlhý e-mail sa zalomí na prirodzenom mieste (pred „@", za bodkou), najviac na 3 riadky.
  const emaily = (p.emaily ?? [p.email ?? ""])
    .map((e) => san(String(e ?? "").trim()))
    .filter(Boolean);
  if (emaily.length) cy -= 2;
  for (const email of emaily) {
    zalomHodnotuPaty(email, font, 9, sirkaTextu, 3).forEach((riadok) => {
      pis(riadok, { x: x + padX, y: cy - 10, size: 9, font, color: c.muted });
      cy -= 12;
    });
  }

  const cardH = Math.max(y - cy + (H ? 6 : 10), rezim.vyska ?? 0);
  if (!rezim.kresli) return cardH;
  // Background card (draw behind by overlay-rect with low cover? pdf-lib draws in z-order; we draw rect now ON TOP — workaround: draw lighter alt fill by using border only)
  page.drawRectangle({
    x,
    y: y - cardH,
    width: w,
    height: cardH,
    borderColor: c.hairline,
    borderWidth: 0.7,
  });
  return cardH;
}
