/*
  Spôsob úhrady v eFaktúre (BT-81, UNCL 4461) podľa faktúry — predtým išlo
  vždy 58 (SEPA prevod), aj pri hotovosti. Účet príjemcu len pri prevode.
*/
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { XmlDocument, XsdValidator } from "libxml2-wasm";
import { xmlRegisterFsInputProviders } from "libxml2-wasm/lib/nodejs.mjs";
import { mapToEN16931 } from "./en16931.server";
import { generatePeppolBisXml } from "./xml.server";
import { skontrolujEfakturu } from "./kontrola";

xmlRegisterFsInputProviders();
function validator(cesta: string) {
  const url = new URL(cesta, import.meta.url);
  return XsdValidator.fromDoc(XmlDocument.fromBuffer(readFileSync(url), { url: url.href }));
}
const UBL_INVOICE = validator("../schemy/ubl-2.1/maindoc/UBL-Invoice-2.1.xsd");
function chybaXsd(v: XsdValidator, xml: string): string | null {
  const doc = XmlDocument.fromString(xml);
  try {
    v.validate(doc);
    return null;
  } catch (e) {
    return String((e as Error).message);
  } finally {
    doc.dispose();
  }
}

const firma: any = {
  name: "Dodávateľ s.r.o.",
  ico: "86179504",
  dic: "4286179504",
  ic_dph: "SK4286179504",
  street: "Hlavná 1",
  city: "Bratislava",
  zip: "81101",
  country: "SK",
  iban: "SK3112000000198742637541",
  vat_payer: true,
};
const hlavicka = (o: any = {}): any => ({
  invoice_number: "2026036",
  type: "regular",
  issue_date: "2026-10-12",
  due_date: "2026-10-26",
  delivery_date: "2026-10-12",
  currency: "EUR",
  variable_symbol: "2026036",
  customer_name: "Odberateľ s.r.o.",
  customer_ico: "43291067",
  customer_dic: "5843291067",
  customer_ic_dph: "SK5843291067",
  customer_street: "Dlhá 2",
  customer_city: "Košice",
  customer_zip: "04001",
  customer_country: "SK",
  ...o,
});
const riadok = (q: number, cena: number, pct: number, sadzba = 23, poz = 1): any => {
  const zaklad = Math.round(q * cena * (1 - pct / 100) * 100) / 100;
  const dph = Math.round(zaklad * sadzba) / 100;
  return {
    position: poz,
    name: `Položka ${poz}`,
    quantity: q,
    unit: "ks",
    unit_price: cena,
    discount_percent: pct,
    vat_rate: sadzba,
    subtotal: zaklad,
    vat_amount: dph,
    total: Math.round((zaklad + dph) * 100) / 100,
  };
};
const sucty = (items: any[], znamienko = 1) => {
  const s = items.reduce((a, r) => a + r.subtotal, 0);
  const d = items.reduce((a, r) => a + r.vat_amount, 0);
  return {
    subtotal: (znamienko * Math.round(s * 100)) / 100,
    vat_total: (znamienko * Math.round(d * 100)) / 100,
    total: (znamienko * Math.round((s + d) * 100)) / 100,
  };
};
const chyby = (xml: string) =>
  skontrolujEfakturu(xml)
    .nalezy.filter((n) => n.zavaznost === "chyba")
    .map((n) => n.kod);

describe("eFaktúra — spôsob úhrady", () => {
  const items = [riadok(2, 50, 0)];
  const ocakavane: Record<string, string> = {
    bank_transfer: "58",
    card: "48",
    cash: "10",
    cod: "10",
    compensation: "97",
    online: "68",
    paypal: "68",
    advance: "97",
  };
  it.each(Object.entries(ocakavane))("%s → %s, prejde pravidlami aj XSD", (kod, uncl) => {
    const xml = generatePeppolBisXml(
      mapToEN16931({
        company: firma,
        invoice: hlavicka({ ...sucty(items), payment_method: kod }),
        items,
      }),
    ).xml;
    expect(xml).toContain(`<cbc:PaymentMeansCode>${uncl}</cbc:PaymentMeansCode>`);
    expect(xml.includes("<cac:PayeeFinancialAccount>")).toBe(uncl === "58");
    expect(chyby(xml)).toEqual([]);
    expect(chybaXsd(UBL_INVOICE, xml)).toBeNull();
  });

  it("iný spôsob než prevod ide aj bez IBAN-u firmy", () => {
    const xml = generatePeppolBisXml(
      mapToEN16931({
        company: { ...firma, iban: null },
        invoice: hlavicka({ ...sucty(items), payment_method: "cash", variable_symbol: null }),
        items,
      }),
    ).xml;
    expect(xml).toContain("<cbc:PaymentMeansCode>10</cbc:PaymentMeansCode>");
  });
});
