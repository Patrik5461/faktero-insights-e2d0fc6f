/**
 * PDF a e-mail objednávok (ako v POHODE) — čistá logika bez databázy.
 *
 * - Prijatá objednávka od odberateľa → PDF „Potvrdenie objednávky“, ide
 *   odberateľovi. Strany ako na faktúre: firma je DODÁVATEĽ, odberateľ vpravo.
 * - Objednávka dodávateľovi → PDF „Objednávka“, ide dodávateľovi. Strany sú
 *   naopak: firma vľavo ako ODBERATEĽ, dodávateľ vpravo ako DODÁVATEĽ.
 *
 * Kreslí ich ten istý generátor ako faktúry a ponuky (`generateInvoicePdfBytes`)
 * — rovnaká hlavička firmy, logo, pečiatka aj vzhľad. Objednávka nemá platobné
 * údaje ani QR (nie je to výzva na platbu).
 *
 * Ceny na objednávkach sú bez DPH (`unit_price`), sumy riadkov sa tu dopočítajú
 * tak, ako ich počíta faktúra: základ riadku na centy, DPH zo základu na centy.
 */
import { datumNaDoklade, jazykDokladu, jazykFirmyDokladov, popisky, type JazykDokladu } from "./faktura-jazyk";
import { krajinaDane } from "./vat-rates";

export type DruhObjednavky = "prijata" | "vydana";

export type RiadokObjednavky = {
  name?: unknown;
  description?: unknown;
  quantity?: unknown;
  unit?: unknown;
  unit_price?: unknown;
  vat_rate?: unknown;
  position?: unknown;
  stock_item_id?: unknown;
};

const cislo = (x: unknown) => {
  const n = Number(x);
  return Number.isFinite(n) ? n : 0;
};
export const naCenty = (x: number) => Math.round((cislo(x) + Number.EPSILON) * 100) / 100;

/** Riadky objednávky so sumami, ako ich čaká generátor PDF aj export do Pohody. */
export function riadkyObjednavkyNaDoklad<T extends RiadokObjednavky>(
  polozky: T[],
): (T & { subtotal: number; vat_amount: number; total: number })[] {
  return [...(polozky ?? [])]
    .sort((a, b) => cislo(a.position) - cislo(b.position))
    .map((p) => {
      const subtotal = naCenty(cislo(p.quantity) * cislo(p.unit_price));
      const vat_amount = naCenty((subtotal * cislo(p.vat_rate)) / 100);
      return { ...p, subtotal, vat_amount, total: naCenty(subtotal + vat_amount) };
    });
}

/** Súčty z riadkov (súčet zaokrúhlených riadkov — rovnako ako na faktúre). */
export function suctyRiadkov(riadky: { subtotal: number; vat_amount: number }[]) {
  const subtotal = naCenty(riadky.reduce((s, r) => s + r.subtotal, 0));
  const vat_total = naCenty(riadky.reduce((s, r) => s + r.vat_amount, 0));
  return { subtotal, vat_total, total: naCenty(subtotal + vat_total) };
}

/** Popisky, ktoré faktúra nemá — v piatich jazykoch dokladov. */
const POPISKY_OBJEDNAVKY: Record<
  JazykDokladu,
  {
    potvrdenie: string;
    objednavka: string;
    datumObjednavky: string;
    pozadovanyTermin: string;
    terminDodania: string;
    vasaObjednavka: string;
    spolu: string;
  }
> = {
  sk: {
    potvrdenie: "POTVRDENIE OBJEDNÁVKY",
    objednavka: "OBJEDNÁVKA",
    datumObjednavky: "Dátum objednávky",
    pozadovanyTermin: "Požadovaný termín",
    terminDodania: "Termín dodania",
    vasaObjednavka: "Vaša objednávka",
    spolu: "SPOLU",
  },
  cs: {
    potvrdenie: "POTVRZENÍ OBJEDNÁVKY",
    objednavka: "OBJEDNÁVKA",
    datumObjednavky: "Datum objednávky",
    pozadovanyTermin: "Požadovaný termín",
    terminDodania: "Termín dodání",
    vasaObjednavka: "Vaše objednávka",
    spolu: "CELKEM",
  },
  en: {
    potvrdenie: "ORDER CONFIRMATION",
    objednavka: "PURCHASE ORDER",
    datumObjednavky: "Order date",
    pozadovanyTermin: "Requested date",
    terminDodania: "Delivery date",
    vasaObjednavka: "Your order",
    spolu: "TOTAL",
  },
  de: {
    potvrdenie: "AUFTRAGSBESTÄTIGUNG",
    objednavka: "BESTELLUNG",
    datumObjednavky: "Bestelldatum",
    pozadovanyTermin: "Wunschtermin",
    terminDodania: "Liefertermin",
    vasaObjednavka: "Ihre Bestellung",
    spolu: "GESAMT",
  },
  hu: {
    potvrdenie: "RENDELÉS VISSZAIGAZOLÁSA",
    objednavka: "MEGRENDELÉS",
    datumObjednavky: "Rendelés dátuma",
    pozadovanyTermin: "Kért határidő",
    terminDodania: "Szállítási határidő",
    vasaObjednavka: "Az Ön rendelése",
    spolu: "ÖSSZESEN",
  },
};

type FirmaJazyka = { invoice_language?: string | null; country?: string | null } | null | undefined;

/** Jazyk objednávky: jazyk partnera z adresára, inak jazyk dokladov firmy. */
export function jazykObjednavky(
  partner: { invoice_language?: string | null } | null | undefined,
  company: FirmaJazyka,
): JazykDokladu {
  return jazykDokladu(partner?.invoice_language || jazykFirmyDokladov(company));
}

export type ObjednavkaPreHlavicku = {
  order_number?: string | null;
  order_date?: string | null;
  /** Prijatá: požadovaný termín odberateľa. */
  requested_date?: string | null;
  /** Vydaná: očakávaný termín dodania. */
  expected_date?: string | null;
  /** Prijatá: číslo objednávky u odberateľa. */
  customer_order_number?: string | null;
  currency?: string | null;
};

/** Nadpis, číslo, hlavička a strany PDF objednávky (pre `generateInvoicePdfBytes`). */
export function hlavickaPdfObjednavky(
  druh: DruhObjednavky,
  o: ObjednavkaPreHlavicku,
  company: FirmaJazyka,
  jazyk: JazykDokladu,
): {
  jazyk: JazykDokladu;
  documentLabel: string;
  numberLabel: string;
  metaOverride: [string, string][];
  popiskyStran: { dodavatel: string; odberatel: string } | null;
  sumaPopis: string;
} {
  const p = popisky(jazyk, krajinaDane(company?.country));
  const po = POPISKY_OBJEDNAVKY[jazyk] ?? POPISKY_OBJEDNAVKY.sk;
  const meta: [string, string][] = [[po.datumObjednavky, datumNaDoklade(o.order_date, jazyk)]];
  if (druh === "prijata") {
    if (o.customer_order_number) meta.push([po.vasaObjednavka, String(o.customer_order_number)]);
    if (o.requested_date) meta.push([po.pozadovanyTermin, datumNaDoklade(o.requested_date, jazyk)]);
  } else if (o.expected_date) {
    meta.push([po.terminDodania, datumNaDoklade(o.expected_date, jazyk)]);
  }
  meta.push([p.mena, String(o.currency || "EUR")]);
  return {
    jazyk,
    documentLabel: druh === "prijata" ? po.potvrdenie : po.objednavka,
    numberLabel: `${p.cislo} ${o.order_number ?? ""}`.trim(),
    metaOverride: meta,
    // Objednávka dodávateľovi: firma objednáva (odberateľ), partner dodáva.
    popiskyStran: druh === "vydana" ? { dodavatel: p.odberatel, odberatel: p.dodavatel } : null,
    sumaPopis: po.spolu,
  };
}

export type PartnerObjednavky = {
  name?: string | null;
  street?: string | null;
  city?: string | null;
  zip?: string | null;
  country?: string | null;
  ico?: string | null;
  dic?: string | null;
  ic_dph?: string | null;
  email?: string | null;
};

/**
 * Objednávka ako „doklad“ pre generátor PDF — strana partnera ide do polí
 * `customer_*` (generátor ich kreslí v pravom rámiku). Údaje uložené na
 * objednávke (meno, IČO, e-mail) majú prednosť pred kartou v adresári.
 */
export function objednavkaAkoDoklad(
  o: Record<string, any>,
  partner: PartnerObjednavky | null | undefined,
  sucty: { subtotal: number; vat_total: number; total: number },
  jazyk: JazykDokladu,
): Record<string, any> {
  const pa = partner ?? {};
  return {
    id: o.id,
    company_id: o.company_id,
    created_by: o.created_by ?? null,
    language: jazyk,
    invoice_number: o.order_number,
    issue_date: o.order_date,
    currency: o.currency || "EUR",
    status: "draft",
    type: "regular",
    notes: o.note ?? null,
    customer_name: o.customer_name || o.supplier_name || pa.name || null,
    customer_street: pa.street ?? null,
    customer_city: pa.city ?? null,
    customer_zip: pa.zip ?? null,
    customer_country: pa.country ?? null,
    customer_ico: o.customer_ico || pa.ico || null,
    customer_dic: pa.dic ?? null,
    customer_ic_dph: pa.ic_dph ?? null,
    customer_email: o.customer_email || pa.email || null,
    subtotal: sucty.subtotal,
    vat_total: sucty.vat_total,
    total: sucty.total,
  };
}

/** Meno súboru PDF — bez neho by sa stiahlo pod UUID. */
export function nazovSuboruObjednavky(cisloObjednavky: unknown): string {
  return `${String(cisloObjednavky || "objednavka").replace(/[^A-Za-z0-9._-]+/g, "_")}.pdf`;
}

/** Cesta PDF v úložisku `invoice-pdfs` — v priečinku firmy. */
export function cestaPdfObjednavky(druh: DruhObjednavky, companyId: string, id: string): string {
  return `${companyId}/${druh === "prijata" ? "sales-orders" : "purchase-orders"}/${id}.pdf`;
}

/*
  Predvolený mail, keď ho človek neprepíše. Premenná {cislo} = číslo objednávky.
*/
const MAILY: Record<DruhObjednavky, Record<JazykDokladu, { predmet: string; text: string }>> = {
  prijata: {
    sk: {
      predmet: "Potvrdenie objednávky {cislo}",
      text: "Dobrý deň,\n\nďakujeme za objednávku. V prílohe Vám posielame potvrdenie objednávky {cislo}.\n\nS pozdravom",
    },
    cs: {
      predmet: "Potvrzení objednávky {cislo}",
      text: "Dobrý den,\n\nděkujeme za objednávku. V příloze Vám zasíláme potvrzení objednávky {cislo}.\n\nS pozdravem",
    },
    en: {
      predmet: "Order confirmation {cislo}",
      text: "Hello,\n\nthank you for your order. Please find attached the order confirmation {cislo}.\n\nKind regards",
    },
    de: {
      predmet: "Auftragsbestätigung {cislo}",
      text: "Guten Tag,\n\nvielen Dank für Ihre Bestellung. Anbei erhalten Sie die Auftragsbestätigung {cislo}.\n\nMit freundlichen Grüßen",
    },
    hu: {
      predmet: "Rendelés visszaigazolása {cislo}",
      text: "Jó napot!\n\nKöszönjük a rendelést. Mellékelten küldjük a(z) {cislo} számú rendelés visszaigazolását.\n\nÜdvözlettel",
    },
  },
  vydana: {
    sk: {
      predmet: "Objednávka {cislo}",
      text: "Dobrý deň,\n\nv prílohe Vám posielame objednávku {cislo}. Prosíme o jej potvrdenie.\n\nS pozdravom",
    },
    cs: {
      predmet: "Objednávka {cislo}",
      text: "Dobrý den,\n\nv příloze Vám zasíláme objednávku {cislo}. Prosíme o její potvrzení.\n\nS pozdravem",
    },
    en: {
      predmet: "Purchase order {cislo}",
      text: "Hello,\n\nplease find attached our purchase order {cislo}. Kindly confirm it.\n\nKind regards",
    },
    de: {
      predmet: "Bestellung {cislo}",
      text: "Guten Tag,\n\nanbei erhalten Sie unsere Bestellung {cislo}. Bitte bestätigen Sie diese.\n\nMit freundlichen Grüßen",
    },
    hu: {
      predmet: "Megrendelés {cislo}",
      text: "Jó napot!\n\nMellékelten küldjük a(z) {cislo} számú megrendelésünket. Kérjük, igazolja vissza.\n\nÜdvözlettel",
    },
  },
};

export function predvolenyMailObjednavky(
  druh: DruhObjednavky,
  jazyk: unknown,
  cisloObjednavky: string,
): { predmet: string; text: string } {
  const m = MAILY[druh][jazykDokladu(jazyk)];
  return {
    predmet: m.predmet.replaceAll("{cislo}", cisloObjednavky),
    text: m.text.replaceAll("{cislo}", cisloObjednavky),
  };
}

/** Druh e-mailu pre strážcu odosielania a súhrn Odoslané e-maily. */
export function druhMailuObjednavky(druh: DruhObjednavky): "objednavka_prijata" | "objednavka_vydana" {
  return druh === "prijata" ? "objednavka_prijata" : "objednavka_vydana";
}
