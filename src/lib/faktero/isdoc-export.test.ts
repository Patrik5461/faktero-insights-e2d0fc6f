import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { XmlDocument, XsdValidator } from "libxml2-wasm";
import { XMLParser } from "fast-xml-parser";
import { buildIsdoc, uuidDokladu } from "./isdoc-export";
import { jeIsdoc, isdocNaRiadky } from "./isdoc";

const firma = {
  name: "Testovací s.r.o.",
  ico: "25097563",
  dic: "CZ25097563",
  ic_dph: "CZ25097563",
  street: "Dlouhá 12",
  city: "Praha",
  zip: "11000",
  country: "CZ",
  iban: "CZ12 3456 7890 1234 5678 90",
  swift: "GIBACZPX",
  default_currency: "CZK",
};

const faktura = {
  id: "3f2a5c10-1b2c-4d3e-8f90-1234567890ab",
  invoice_number: "2026001",
  type: "regular",
  issue_date: "2026-03-04",
  delivery_date: "2026-03-04",
  due_date: "2026-03-18",
  currency: "CZK",
  variable_symbol: "2026001",
  customer_name: "Odběratel a.s.",
  customer_ico: "12345678",
  customer_ic_dph: "CZ12345678",
  customer_street: "Krátká 1",
  customer_city: "Brno",
  customer_zip: "60200",
  customer_country: "CZ",
};

/** Dve sadzby a nulová — rekapitulácia musí mať tri riadky. */
const polozky = [
  {
    name: "Práce",
    quantity: 10,
    unit: "h",
    unit_price: 100,
    vat_rate: 21,
    subtotal: 1000,
    vat_amount: 210,
  },
  {
    name: "Kniha",
    quantity: 2,
    unit: "ks",
    unit_price: 250,
    vat_rate: 12,
    subtotal: 500,
    vat_amount: 60,
  },
  {
    name: "Poštovné",
    quantity: 1,
    unit: "ks",
    unit_price: 90,
    vat_rate: 0,
    subtotal: 90,
    vat_amount: 0,
  },
];

const XML = buildIsdoc({ invoice: faktura, items: polozky, company: firma });

const validator = (() => {
  const xsd = XmlDocument.fromBuffer(
    readFileSync(new URL("./schemy/isdoc-invoice-6.0.2.xsd", import.meta.url)),
  );
  return XsdValidator.fromDoc(xsd);
})();

const parser = new XMLParser({
  ignoreAttributes: false,
  removeNSPrefix: true,
  parseTagValue: false,
});

describe("ISDOC vývoz", () => {
  /*
    Toto je jediný test, ktorý naozaj rozhoduje. Doklad ide štátu a podateľňa
    ho odmietne bez vysvetlenia — schéma musí sedieť do bodky, nie „približne".
  */
  it("prejde oficiálnou schémou ISDOC 6.0.2", () => {
    const doc = XmlDocument.fromString(XML);
    expect(() => validator.validate(doc)).not.toThrow();
    doc.dispose();
  });

  it("dobropis prejde schémou tiež", () => {
    const cn = buildIsdoc({
      invoice: { ...faktura, type: "credit_note" },
      items: polozky,
      company: firma,
    });
    const doc = XmlDocument.fromString(cn);
    expect(() => validator.validate(doc)).not.toThrow();
    doc.dispose();
    expect(cn).toContain("<DocumentType>2</DocumentType>");
    // Dobropis znižuje — sumy musia ísť záporne, inak by zvyšoval základ dane.
    expect(cn).toContain("<TaxExclusiveAmount>-1590.00</TaxExclusiveAmount>");
  });

  it("súčty sedia na položky", () => {
    expect(XML).toContain("<TaxExclusiveAmount>1590.00</TaxExclusiveAmount>");
    expect(XML).toContain("<TaxInclusiveAmount>1860.00</TaxInclusiveAmount>");
    expect(XML).toContain("<PayableAmount>1860.00</PayableAmount>");
    expect(XML).toContain("<TaxAmount>270.00</TaxAmount>");
  });

  it("rekapitulácia má riadok na každú sadzbu vrátane nulovej", () => {
    const d = parser.parse(XML);
    const sub = d.Invoice.TaxTotal.TaxSubTotal;
    expect(sub).toHaveLength(3);
    expect(sub.map((s: any) => s.TaxCategory.Percent)).toEqual(["0.00", "12.00", "21.00"]);
  });

  /*
    UUID identifikuje doklad naprieč systémami. Keby sa menilo pri každom
    vývoze, ten istý doklad by prišiel príjemcovi zakaždým ako nový.
  */
  it("UUID je pre ten istý doklad stále rovnaké", () => {
    expect(uuidDokladu(faktura)).toBe(uuidDokladu(faktura));
    expect(uuidDokladu(faktura)).toBe("3F2A5C10-1B2C-4D3E-8F90-1234567890AB");
    const bezId = { invoice_number: "2026002", issue_date: "2026-03-04" };
    expect(uuidDokladu(bezId)).toBe(uuidDokladu(bezId));
    expect(uuidDokladu(bezId)).not.toBe(uuidDokladu(faktura));
  });

  /* Čo vyvezieme, musíme vedieť aj prečítať — inak sa to nedá ani preveriť. */
  it("vlastný ISDOC prečíta náš vlastný čítač", () => {
    expect(jeIsdoc(XML)).toBe(true);
    const riadky = isdocNaRiadky(parser.parse(XML));
    expect(riadky).toHaveLength(3);
    expect(riadky[0].invoice_number).toBe("2026001");
    expect(riadky[0].customer_name).toBe("Odběratel a.s.");
  });

  /*
    Toto minul prvý beh testov: obe strany mali IČO, takže prázdna
    `PartyIdentification` sa ukázala až na skutočnej faktúre a schéma ju
    odmietla.
  */
  it("odberateľ bez IČO doklad nezneplatní", () => {
    const x = buildIsdoc({
      invoice: { ...faktura, customer_ico: null, customer_ic_dph: null },
      items: polozky,
      company: firma,
      customer: { id: "c-123", name: "Jan Novák", city: "Praha", zip: "11000", country: "CZ" },
    });
    expect(x).toContain("<UserID>c-123</UserID>");
    const doc = XmlDocument.fromString(x);
    expect(() => validator.validate(doc)).not.toThrow();
    doc.dispose();
  });

  it("firma bez IČO to povie zrozumiteľne, nevydá neplatný súbor", () => {
    expect(() =>
      buildIsdoc({ invoice: faktura, items: polozky, company: { ...firma, ico: "" } }),
    ).toThrow(/IČO/);
  });

  it("firma bez IBAN-u vynechá platobné údaje celé, nie čiastočne", () => {
    const x = buildIsdoc({
      invoice: faktura,
      items: polozky,
      company: { ...firma, iban: null },
    });
    expect(x).not.toContain("PaymentMeans");
    const doc = XmlDocument.fromString(x);
    expect(() => validator.validate(doc)).not.toThrow();
    doc.dispose();
  });

  it("každý spôsob úhrady má svoj kód a prejde schémou; iný než prevod je bez bankových údajov", () => {
    const ocakavane: Record<string, string> = {
      bank_transfer: "42",
      card: "48",
      cash: "10",
      cod: "50",
      compensation: "97",
      online: "48",
      paypal: "48",
      advance: "97",
    };
    for (const [kod, isdoc] of Object.entries(ocakavane)) {
      const x = buildIsdoc({
        invoice: { ...faktura, payment_method: kod },
        items: polozky,
        company: { ...firma, iban: "CZ6508000000192000145399" },
      });
      expect(x, kod).toContain(`<PaymentMeansCode>${isdoc}</PaymentMeansCode>`);
      if (isdoc !== "42") expect(x, kod).not.toContain("<Details>");
      const doc = XmlDocument.fromString(x);
      expect(() => validator.validate(doc), kod).not.toThrow();
      doc.dispose();
    }
    // Hotovosť platobné údaje má aj bez IBAN-u firmy.
    const bezIbanu = buildIsdoc({
      invoice: { ...faktura, payment_method: "cash" },
      items: polozky,
      company: { ...firma, iban: null },
    });
    expect(bezIbanu).toContain("<PaymentMeansCode>10</PaymentMeansCode>");
  });

  it("znaky, ktoré by rozbili XML, sú ošetrené", () => {
    const x = buildIsdoc({
      invoice: faktura,
      items: [{ ...polozky[0], name: 'Práce <a> & "b"' }],
      company: firma,
    });
    expect(x).toContain("Práce &lt;a&gt; &amp; &quot;b&quot;");
    const doc = XmlDocument.fromString(x);
    expect(() => validator.validate(doc)).not.toThrow();
    doc.dispose();
  });

  it("doklad v cudzej mene s kurzom: domáca mena, cudzia mena a kurz", () => {
    /* Slovenská firma fakturuje v korunách: sumy bez prípony sú v eurách
       (prepočítané kurzom), sumy v korunách idú v prvkoch …Curr. Bez kurzu
       ostáva mena dokladu s kurzom 1 (isdoc-cudzia-mena.test.ts). */
    const x = buildIsdoc({
      invoice: { ...faktura, currency: "CZK", exchange_rate: 25.3 },
      items: polozky,
      company: { ...firma, country: "SK", default_currency: "EUR" },
    });
    expect(x).toContain("<LocalCurrencyCode>EUR</LocalCurrencyCode>");
    expect(x).toContain("<ForeignCurrencyCode>CZK</ForeignCurrencyCode>");
    expect(x).toContain("<TaxExclusiveAmountCurr>1590.00</TaxExclusiveAmountCurr>");
    const doc = XmlDocument.fromString(x);
    expect(() => validator.validate(doc)).not.toThrow();
    doc.dispose();
  });

  it("faktúru bez položiek odmietne, lebo schéma žiada aspoň jeden riadok", () => {
    /* Doklad, ktorý celý popisuje text nad položkami, ISDOC neunesie.
       Z dávky sa vynechá s hláškou — neplatný súbor by účtovníčke spadol pri importe. */
    expect(() =>
      buildIsdoc({
        invoice: { ...faktura, intro_note: "Paušál za september podľa zmluvy" },
        items: [],
        company: firma,
      }),
    ).toThrow(/nemá položky/);
  });
});

describe("ISDOC — nebezpečný text z dokladu", () => {
  const zly = "A&B <b>x</b> ]]> \"q\" 'a'\u000B\u0001￿";
  it("ostane platný podľa schémy a bez znakov, ktoré XML 1.0 nepovoľuje", () => {
    const x = buildIsdoc({
      invoice: { ...faktura, customer_name: zly, customer_street: zly, notes: zly },
      items: polozky.map((p) => ({ ...p, name: zly })),
      company: { ...firma, name: zly },
    });
    expect(x).not.toMatch(/[\u0001\u000B￿]/);
    expect(x).toContain("A&amp;B &lt;b&gt;");
    const doc = XmlDocument.fromString(x);
    expect(() => validator.validate(doc)).not.toThrow();
    doc.dispose();
  });
});
