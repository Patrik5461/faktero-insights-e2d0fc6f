/**
 * EN 16931 mapping layer — converts a Faktero invoice (DB row + items + company)
 * into a normalized EN16931 invoice DTO. The XML generator consumes only this
 * DTO, so swapping the source data model (or future supplier invoices) does not
 * affect XML generation.
 */
import type { EN16931Invoice, EN16931Line, EN16931Party, EN16931TaxSubtotal } from "./types";
import { denPlatitelstva, vatPayerKuDnu } from "../dph-rezim";
import { sUctomFaktury } from "../platobny-ucet";
import { percentoZlavy, riadkySoZlavou } from "../zlavy";
import { peppolId } from "./peppol-id";
import { textOdpoctu, type OdpocetZalohy } from "../zalohy-odpocty";
import { upravColnyKod, upravKrajinuPovodu } from "../colny-kod";
import { domacaMena, domacejZaJednotku } from "../kurzy";
import { ublJePrevod, ublKodPlatby } from "../payment-method";

type CompanyRow = {
  id: string;
  name: string;
  ico?: string | null;
  dic?: string | null;
  ic_dph?: string | null;
  street?: string | null;
  city?: string | null;
  zip?: string | null;
  country?: string | null;
  email?: string | null;
  phone?: string | null;
  iban?: string | null;
  swift?: string | null;
  vat_payer?: boolean | null;
  vat_payer_od?: string | null;
  vat_payer_do?: string | null;
};

type ProfileRow = {
  peppol_participant_id?: string | null;
  peppol_scheme?: string | null;
};

type InvoiceRow = {
  id: string;
  invoice_number: string;
  type: "regular" | "credit_note" | "advance" | string;
  issue_date: string;
  due_date: string;
  currency: string;
  variable_symbol?: string | null;
  payment_method?: string | null;
  notes?: string | null;
  subtotal: number;
  vat_total: number;
  total: number;
  customer_name?: string | null;
  customer_ico?: string | null;
  customer_dic?: string | null;
  customer_ic_dph?: string | null;
  customer_street?: string | null;
  customer_city?: string | null;
  customer_zip?: string | null;
  customer_country?: string | null;
  customer_email?: string | null;
  reverse_charge?: boolean | null;
  reverse_charge_type?: string | null;
  customer_peppol_id?: string | null;
  advance_amount?: number | null;
  /** Kurz v zápise banky krajiny firmy (SK „X za 1 €“, CZ „Kč za 1 X“). */
  exchange_rate?: number | null;
  /** DPH v domácej mene firmy (stĺpec sa volá _eur aj pri CZK). */
  vat_total_eur?: number | null;
};

type InvoiceItemRow = {
  id: string;
  position: number;
  name: string;
  description?: string | null;
  quantity: number;
  unit: string;
  unit_price: number;
  vat_rate: number;
  subtotal: number;
  vat_amount: number;
  total: number;
};

/** Unit code translation (Faktero unit string → UN/ECE Rec. 20). */
const UNIT_MAP: Record<string, string> = {
  ks: "C62",
  kus: "C62",
  pc: "H87",
  hod: "HUR",
  h: "HUR",
  hodina: "HUR",
  den: "DAY",
  mes: "MON",
  rok: "ANN",
  km: "KMT",
  kg: "KGM",
  l: "LTR",
  m: "MTR",
  m2: "MTK",
  m3: "MTQ",
};

function mapUnit(unit?: string | null): string {
  if (!unit) return "C62";
  return UNIT_MAP[unit.trim().toLowerCase()] ?? "C62";
}

/** Map Faktero invoice type to UNCL1001 document type code. */
function mapDocType(type: string): EN16931Invoice["documentType"] {
  if (type === "credit_note") return "381";
  // Ťarchopis — opravná faktúra, ktorá základ zvyšuje; nesie väzbu na pôvodnú (BT-25).
  if (type === "debit_note") return "383";
  if (type === "advance") return "386" as any; // advance invoice — kept generic
  return "380";
}

/** Map invoice + rate to EN 16931 category code (UNCL5305). */
function mapVatCategory(
  rate: number,
  invoice?: Pick<InvoiceRow, "reverse_charge" | "reverse_charge_type">,
  neplatitel = false,
): EN16931Line["vatCategory"] {
  // Neplatiteľ DPH daň neuplatňuje vôbec — „Z“ by chcela jeho IČ DPH (BR-Z-02).
  if (neplatitel) return "O";
  if (invoice?.reverse_charge) {
    if (invoice.reverse_charge_type === "eu_b2b") return "K"; // VAT exempt for EEA intra-community supply
    if (invoice.reverse_charge_type === "export") return "G"; // Free export item, tax not charged
    return "AE"; // Reverse charge (domestic §69)
  }
  if (rate === 0) return "Z";
  return "S";
}

const DOVOD_NEPLATITEL = "Dodávateľ nie je platiteľ DPH";

/**
 * Položka v prenesení na inak bežnej faktúre (zmiešaná faktúra) sa správa,
 * akoby mala faktúra tuzemské prenesenie — kategória AE, sadzba 0.
 */
function pravidlaRiadku(it: InvoiceItemRow, invoice: InvoiceRow): InvoiceRow {
  return !invoice.reverse_charge && (it as any).prenesenie
    ? ({ ...invoice, reverse_charge: true, reverse_charge_type: "domestic_69" } as InvoiceRow)
    : invoice;
}

function reverseChargeReason(invoice: Pick<InvoiceRow, "reverse_charge_type">): string {
  if (invoice.reverse_charge_type === "eu_b2b")
    return "Intra-Community supply — reverse charge (§43 zákona o DPH)";
  if (invoice.reverse_charge_type === "export")
    return "Export outside EU — VAT exempt (§47 zákona o DPH)";
  return "Reverse charge — domestic supply (§69 ods. 12 zákona o DPH)";
}

/**
 * Peppol id `schéma:hodnota` rozdelené pre EndpointID. Bez id sa adresa
 * nevymýšľa: e-mail (`EM`) predtým prešiel do XML, ale číselník EAS siete
 * Peppol ho nepozná (PEPPOL-EN16931-CL008) a takú e-faktúru by sieť odmietla.
 */
function endpoint(id: string | null): Pick<EN16931Party, "endpointId" | "endpointScheme"> {
  if (!id) return {};
  const i = id.indexOf(":");
  return { endpointScheme: id.slice(0, i), endpointId: id.slice(i + 1) };
}

function buildSellerParty(company: CompanyRow, profile?: ProfileRow | null): EN16931Party {
  return {
    name: company.name,
    vatId: company.ic_dph || undefined,
    taxId: company.dic || undefined,
    registrationId: company.ico || undefined,
    ...endpoint(
      peppolId({ zadane: profile?.peppol_participant_id, dic: company.dic, icDph: company.ic_dph }),
    ),
    address: {
      street: company.street || undefined,
      city: company.city || undefined,
      postalCode: company.zip || undefined,
      countryCode: (company.country || "SK").toUpperCase(),
    },
    contact: {
      name: company.name,
      email: company.email || undefined,
      phone: company.phone || undefined,
    },
  };
}

function buildBuyerParty(inv: InvoiceRow): EN16931Party {
  return {
    name: inv.customer_name ?? "Unknown",
    vatId: inv.customer_ic_dph || undefined,
    taxId: inv.customer_dic || undefined,
    registrationId: inv.customer_ico || undefined,
    /*
      Adresa ako pri odoslaní cez ePoštáka — `0245:<DIČ>`. Predtým tu bolo
      `9944:<IČ DPH>`, ktoré v sieti nenájde nikoho, a pri dodávateľovi sa
      schéma písala dvakrát (`0245:0245:…`).
    */
    ...endpoint(
      peppolId({ zadane: inv.customer_peppol_id, dic: inv.customer_dic, icDph: inv.customer_ic_dph }),
    ),
    address: {
      street: inv.customer_street || undefined,
      city: inv.customer_city || undefined,
      postalCode: inv.customer_zip || undefined,
      countryCode: (inv.customer_country || "SK").toUpperCase(),
    },
    contact: { name: inv.customer_name || undefined, email: inv.customer_email || undefined },
  };
}

/** Cena na 4 desatinné miesta — BT-146/147/148 nemajú obmedzenie ako sumy (BR-DEC). */
const r4 = (n: number) => Math.round(n * 1e4) / 1e4;

/**
 * Cena riadku podľa Peppol BIS 3: so zľavou riadku (`discount_percent`) ide
 * do `PriceAmount` čistá cena po zľave a hrubá cena so zľavou na jednotku do
 * `Price/AllowanceCharge` (BaseAmount, Amount). Predtým išla hrubá cena, kým
 * `LineExtensionAmount` bol po zľave — sieť to odmietla (PEPPOL-EN16931-R120:
 * LineExtension = množstvo × čistá cena). Čistá cena sa počíta zo základu
 * riadku (`subtotal / množstvo`), takže sedí aj po zaokrúhlení a s rozpočítanou
 * zľavou na doklad; zľava = hrubá − čistá presne (PEPPOL-EN16931-R046).
 */
function cenaRiadku(it: InvoiceItemRow): Pick<EN16931Line, "unitPrice" | "priceDiscount"> {
  const hruba = Number(it.unit_price) || 0;
  const pct = percentoZlavy((it as any).discount_percent);
  const q = Number(it.quantity) || 0;
  if (!(pct > 0) || q === 0) return { unitPrice: hruba };
  const cista = r4(Number(it.subtotal) / q);
  const zaklad = r4(hruba);
  // Čistá cena nad hrubou (nekonzistentný riadok) by dala zápornú zľavu — ide len čistá cena.
  if (cista > zaklad) return { unitPrice: cista };
  return { unitPrice: cista, priceDiscount: { baseAmount: zaklad, amount: r4(zaklad - cista) } };
}

function buildLines(items: InvoiceItemRow[], invoice: InvoiceRow, neplatitel: boolean): EN16931Line[] {
  return items
    .slice()
    .sort((a, b) => a.position - b.position)
    .map((it, idx) => ({
      id: String(idx + 1),
      name: it.name,
      description: it.description || undefined,
      quantity: Number(it.quantity),
      unitCode: mapUnit(it.unit),
      ...cenaRiadku(it),
      lineExtensionAmount: Number(it.subtotal),
      vatCategory: mapVatCategory(Number(it.vat_rate), pravidlaRiadku(it, invoice), neplatitel),
      vatPercent: pravidlaRiadku(it, invoice).reverse_charge || neplatitel ? 0 : Number(it.vat_rate),
      colnyKod: upravColnyKod((it as any).colny_kod) ?? undefined,
      krajinaPovodu: upravKrajinuPovodu((it as any).krajina_povodu) ?? undefined,
    }));
}

function buildTaxSubtotals(
  items: InvoiceItemRow[],
  invoice: InvoiceRow,
  neplatitel: boolean,
): EN16931TaxSubtotal[] {
  const groups = new Map<string, EN16931TaxSubtotal>();
  const reason = invoice.reverse_charge
    ? reverseChargeReason(invoice)
    : neplatitel
      ? DOVOD_NEPLATITEL
      : undefined;
  for (const it of items) {
    const inv = pravidlaRiadku(it, invoice);
    const rate = inv.reverse_charge || neplatitel ? 0 : Number(it.vat_rate);
    const cat = mapVatCategory(rate, inv, neplatitel);
    const key = `${cat}:${rate}`;
    const cur = groups.get(key) ?? {
      taxableAmount: 0,
      taxAmount: 0,
      vatCategory: cat,
      vatPercent: rate,
      exemptionReason: inv.reverse_charge && !invoice.reverse_charge ? reverseChargeReason(inv) : reason,
    };
    cur.taxableAmount += Number(it.subtotal);
    cur.taxAmount += inv.reverse_charge || neplatitel ? 0 : Number(it.vat_amount);
    groups.set(key, cur);
  }
  // UBL 2.1: VAT subtotals sorted by rate ascending (0 → 5 → 19 → 23),
  // aby účtovný softvér zoraďoval sadzby v štandardnom poradí.
  return Array.from(groups.values())
    .map((g) => ({
      ...g,
      taxableAmount: Math.round(g.taxableAmount * 100) / 100,
      taxAmount: Math.round(g.taxAmount * 100) / 100,
    }))
    .sort((a, b) => a.vatPercent - b.vatPercent);
}

export function mapToEN16931(args: {
  company: CompanyRow;
  profile?: ProfileRow | null;
  invoice: InvoiceRow;
  items: InvoiceItemRow[];
  customizationId?: string;
  profileId?: string;
  /** Pôvodná faktúra pri dobropise (BT-25, BT-26). */
  povodnaFaktura?: { cislo: string; vystavena?: string | null } | null;
  /** Odpočty záloh z `invoice_advances` (`nacitajOdpocty`). */
  zalohy?: OdpocetZalohy[] | null;
}): EN16931Invoice {
  const { profile, invoice } = args;
  /* Zľava na doklad sa rozpočíta do riadkov — UBL sumáre vychádzajú z nich. */
  const vlastne = riadkySoZlavou(args.items, (invoice as any).discount_total);
  // K dňu dodania — spätná registrácia (`vat_payer_od`) / zrušenie (`vat_payer_do`).
  const neplatitel = !vatPayerKuDnu(args.company, denPlatitelstva(invoice as any));
  /*
    Záloha zdanená dokladom k prijatej platbe sa odpočíta záporným riadkom v
    jeho sadzbe — vyúčtovanie tak nesie len rozdiel dane, ako vo výkaze k DPH.
    Nezdanená záloha (aj starý stĺpec `advance_amount` bez väzby) len zníži
    sumu na úhradu (BT-113).
  */
  const dobropisDok = invoice.type === "credit_note";
  const zalohy = dobropisDok ? [] : (args.zalohy ?? []);
  const odpocty: InvoiceItemRow[] = zalohy.flatMap((o) =>
    o.doklad && o.riadky.length
      ? o.riadky.map((r) => ({
          id: `odpocet-${o.doklad}-${r.sadzba}`,
          position: Number.MAX_SAFE_INTEGER,
          name: textOdpoctu(o),
          quantity: -1,
          unit: "ks",
          unit_price: r.zaklad,
          vat_rate: r.sadzba,
          subtotal: -r.zaklad,
          vat_amount: -r.dph,
          total: -(r.zaklad + r.dph),
        }))
      : [],
  );
  const items = [...vlastne, ...odpocty];
  const r2 = (n: number) => Math.round(n * 100) / 100;
  const odpZaklad = odpocty.reduce((a, r) => a - r.subtotal, 0);
  const odpDan = odpocty.reduce((a, r) => a - r.vat_amount, 0);
  const nezdanene = dobropisDok
    ? 0
    : args.zalohy?.length
      ? zalohy.filter((o) => !(o.doklad && o.riadky.length)).reduce((a, o) => a + o.suma, 0)
      : Number(invoice.advance_amount ?? 0) || 0;
  // Účet z faktúry, ak si ho zapamätala — inak účet firmy.
  const company = sUctomFaktury(args.company, invoice as any);
  const customizationId =
    args.customizationId ??
    "urn:cen.eu:en16931:2017#compliant#urn:fdc:peppol.eu:2017:poacc:billing:3.0";
  const profileId = args.profileId ?? "urn:fdc:peppol.eu:2017:poacc:billing:01:1.0";

  const buyer = buildBuyerParty(invoice);
  // Mimo rozsahu DPH (O) nesmie doklad niesť IČ DPH ani jednej strany (BR-O-02 až 04).
  if (neplatitel) buyer.vatId = undefined;
  const dto: EN16931Invoice = {
    customizationId,
    profileId,
    precedingInvoice: args.povodnaFaktura
      ? { id: args.povodnaFaktura.cislo, issueDate: args.povodnaFaktura.vystavena ?? null }
      : undefined,
    documentNumber: invoice.invoice_number,
    issueDate: invoice.issue_date,
    dueDate: invoice.due_date,
    documentType: mapDocType(invoice.type),
    currency: invoice.currency || "EUR",
    buyerReference: invoice.variable_symbol || undefined,
    seller: {
      ...buildSellerParty(company, profile ?? undefined),
      ...(neplatitel ? { vatId: undefined } : {}),
    },
    buyer,
    /*
      Spôsob úhrady podľa faktúry (UNCL 4461, `ublKodPlatby`). Prevod (58/30)
      nesie účet príjemcu (BR-61); iný spôsob — hotovosť, karta, brána,
      zápočet, úhrada zálohou — účet nepotrebuje a ide vždy, aj bez IBAN-u.
    */
    paymentMeans: (() => {
      const kod = ublKodPlatby(invoice.payment_method, company.iban);
      if (!ublJePrevod(kod))
        return { code: kod, reference: invoice.variable_symbol || invoice.invoice_number };
      return company.iban || invoice.variable_symbol
        ? {
            code: kod,
            iban: company.iban || undefined,
            bic: company.swift || undefined,
            accountName: company.name,
            reference: invoice.variable_symbol || invoice.invoice_number,
          }
        : undefined;
    })(),
    lines: buildLines(items, invoice, neplatitel),
    taxSubtotals: buildTaxSubtotals(items, invoice, neplatitel),
    totals: (() => {
      const bezDane = r2(Number(invoice.subtotal) - odpZaklad);
      const dan = invoice.reverse_charge || neplatitel ? 0 : r2(Number(invoice.vat_total) - odpDan);
      const sDanou = r2(bezDane + dan);
      return {
        lineExtensionAmount: bezDane,
        taxExclusiveAmount: bezDane,
        taxInclusiveAmount: sDanou,
        taxAmount: dan,
        prepaidAmount: nezdanene > 0 ? r2(Math.min(nezdanene, sDanou)) : undefined,
        payableAmount: r2(sDanou - (nezdanene > 0 ? Math.min(nezdanene, sDanou) : 0)),
      };
    })(),
    note:
      [
        invoice.reverse_charge ? reverseChargeReason(invoice) : null,
        neplatitel ? DOVOD_NEPLATITEL : null,
        invoice.notes || null,
      ]
        .filter(Boolean)
        .join(" | ") || undefined,
  };
  /*
    Faktúra v cudzej mene: daň aj v domácej mene firmy (BT-6, BT-111). Pomer
    berieme z uložených súm faktúry (vat_total_eur / vat_total), aby sedel na
    halier s PDF a výkazmi; bez nich prepočet kurzom faktúry.
  */
  const domaca = domacaMena(args.company.country);
  if (dto.currency.toUpperCase() !== domaca) {
    const dan = dto.totals.taxAmount;
    const ulozenaDan = Number(invoice.vat_total);
    const ulozenaDanDomaca = Number(invoice.vat_total_eur);
    const zaJednotku = domacejZaJednotku(invoice.exchange_rate, args.company.country);
    let danDomaca: number | null = null;
    if (dan === 0) danDomaca = 0;
    else if (invoice.vat_total_eur != null && Number.isFinite(ulozenaDanDomaca) && ulozenaDan)
      danDomaca = r2((dan * ulozenaDanDomaca) / ulozenaDan);
    else if (zaJednotku > 0) danDomaca = r2(dan * zaJednotku);
    if (danDomaca != null) dto.taxCurrency = { code: domaca, taxAmount: danDomaca };
  }
  /*
    Dobropis (381) sa v UBL píše ako CreditNote s kladnými sumami — „mínus“
    nesie typ dokladu. Vo Fakteri má dobropis sumy záporné, tak sa otočia.
  */
  if (dto.documentType === "381") {
    const a = (n: number) => Math.abs(Number(n) || 0);
    dto.lines = dto.lines.map((l) => ({
      ...l,
      quantity: a(l.quantity),
      lineExtensionAmount: a(l.lineExtensionAmount),
      unitPrice: a(l.unitPrice),
      ...(l.priceDiscount
        ? { priceDiscount: { baseAmount: a(l.priceDiscount.baseAmount), amount: a(l.priceDiscount.amount) } }
        : {}),
    }));
    dto.taxSubtotals = dto.taxSubtotals.map((t) => ({
      ...t,
      taxableAmount: a(t.taxableAmount),
      taxAmount: a(t.taxAmount),
    }));
    dto.totals = Object.fromEntries(
      Object.entries(dto.totals).map(([k, v]) => [k, a(v as number)]),
    ) as EN16931Invoice["totals"];
    if (dto.taxCurrency) dto.taxCurrency = { ...dto.taxCurrency, taxAmount: a(dto.taxCurrency.taxAmount) };
  }
  return dto;
}
