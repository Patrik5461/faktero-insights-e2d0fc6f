/**
 * Overenie camt.053 proti oficiálnej schéme ISO 20022.
 *
 * Ostatné testy kontrolujú obsah — že v súbore je tá suma a ten IBAN. Toto
 * kontroluje niečo iné: či súbor vôbec zodpovedá schéme. POHODA ho totiž pri
 * načítaní výpisov validuje a keď nesedí čokoľvek, odpovie jedinou vetou
 * („súbor nezodpovedá stanovenej štruktúre formátu SEPA XML") a nepovie, čo.
 *
 * Presne takto sa našlo, že `MsgId` mal 39 znakov, kým schéma pripúšťa 35 —
 * súbor sa roky tváril v poriadku a žiadny test to nechytil.
 *
 * Schéma je v `schemy/camt.053.001.02.xsd` (z www.iso20022.org, jeden súbor
 * bez ďalších odkazov, takže netreba prístup na disk pre wasm).
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { XmlDocument, XsdValidator } from "libxml2-wasm";
import { buildCamt053, type OwnStatementInput } from "./bank-statements-own.server";

const SCHEMA = new URL("./schemy/camt.053.001.02.xsd", import.meta.url);

function overSchemou(xml: string): string | null {
  const xsd = XmlDocument.fromBuffer(readFileSync(SCHEMA));
  const validator = XsdValidator.fromDoc(xsd);
  const doc = XmlDocument.fromBuffer(Buffer.from(xml, "utf8"));
  try {
    validator.validate(doc);
    return null;
  } catch (e) {
    return String((e as Error)?.message ?? e);
  } finally {
    doc.dispose();
    validator.dispose();
    xsd.dispose();
  }
}

const vstup = (zmeny: Partial<OwnStatementInput> = {}): OwnStatementInput => ({
  company: {
    name: "Ukážková firma s.r.o.",
    ico: "12345678",
    street: "Športová 707/43",
    zip: "919 26",
    city: "Zavar",
    country: "SK",
  },
  account: { iban: "SK0375000000004032809427", account_name: "Bežný účet", currency: "EUR" },
  periodStart: "2026-07-01",
  periodEnd: "2026-07-31",
  opening: 21831.98,
  closing: 33.54,
  createdAt: "2026-08-01T09:21:15.000Z",
  transactions: [
    {
      booking_date: "2026-07-01",
      amount: -1000,
      currency: "EUR",
      variable_symbol: "9999",
      counterparty: "MaxiTicket s.r.o.",
      description: "Odoslaná okamžitá platba /VS9999",
      transaction_reference: null,
    },
    {
      booking_date: "2026-07-24",
      amount: 10000,
      currency: "EUR",
      variable_symbol: null,
      counterparty: "PALIERA s.r.o.",
      description: "Prijatá platba",
      transaction_reference: null,
    },
  ],
  ...zmeny,
});

describe("camt.053 proti schéme", () => {
  it("bežný výpis schéme zodpovedá", () => {
    expect(overSchemou(buildCamt053(vstup()))).toBeNull();
  });

  it("dlhý IBAN identifikátory nepretiahne", () => {
    // Maltský IBAN má 31 znakov — s predponou a obdobím by `MsgId` prerástol 35.
    const i = vstup();
    const xml = buildCamt053({
      ...i,
      account: { ...i.account, iban: "MT84MALT011000012345MTLCAST001S" },
    });
    expect(overSchemou(xml)).toBeNull();
  });

  it("dlhý popis a názov protistrany prejdú tiež", () => {
    const i = vstup();
    const xml = buildCamt053({
      ...i,
      transactions: [
        {
          ...i.transactions[0],
          description: "Platba kartou ".repeat(30),
          counterparty: "Veľmi dlhý názov protistrany ".repeat(10),
        },
      ],
    });
    expect(overSchemou(xml)).toBeNull();
  });

  it("krajina zapísaná slovom sa nahradí kódom", () => {
    const i = vstup();
    const xml = buildCamt053({ ...i, company: { ...i.company, country: "Slovensko" } });
    expect(xml).toContain("<Ctry>SK</Ctry>");
    expect(overSchemou(xml)).toBeNull();
  });

  it("účel platby prejde ako kód aj ako vlastné označenie", () => {
    const i = vstup();
    const xml = buildCamt053({
      ...i,
      transactions: [
        { ...i.transactions[0], purpose: { cd: "SUPP" } },
        { ...i.transactions[1], purpose: { prtry: "POPLATOK" } },
      ],
    });

    expect(xml).toContain("<Purp><Cd>SUPP</Cd></Purp>");
    expect(xml).toContain("<Purp><Prtry>POPLATOK</Prtry></Purp>");
    // `Purp` stojí v schéme medzi stranami platby a textom — inak je to chyba.
    expect(xml.indexOf("<Purp>")).toBeGreaterThan(xml.indexOf("<RltdPties>"));
    expect(xml.indexOf("<Purp>")).toBeLessThan(xml.indexOf("<RmtInf>"));
    expect(overSchemou(xml)).toBeNull();
  });

  it("účet platobnej brány (bez IBAN-u) ide ako iný identifikátor", () => {
    const i = vstup();
    const xml = buildCamt053({
      ...i,
      account: { ...i.account, iban: "Stripe", account_name: "Stripe" },
    });
    expect(overSchemou(xml)).toBeNull();
    expect(xml).toContain("<Othr><Id>STRIPE</Id></Othr>");
  });

  it("výpis bez pohybov a bez IBAN-u ostáva platný", () => {
    const i = vstup();
    const xml = buildCamt053({
      ...i,
      account: { ...i.account, iban: null },
      transactions: [],
      opening: 0,
      closing: 0,
    });
    expect(overSchemou(xml)).toBeNull();
  });
});

describe("camt.053 v tvare Tatra banky (POHODA)", () => {
  it("má LglSeqNb, PRCD, posun času, protistranu a VS v tvare /VS…/SS/KS a prejde schémou", () => {
    const xml = buildCamt053(
      vstup({
        periodStart: "2026-10-01",
        periodEnd: "2026-10-31",
        opening: 100,
        closing: 150,
        transactions: [
          {
            booking_date: "2026-10-05",
            amount: 50,
            currency: "EUR",
            variable_symbol: "2026001",
            counterparty: "Odberateľ s.r.o.",
            description: "Faktúra 2026001 · IBAN SK1975002000020008264692",
            transaction_reference: "notif:2026-10-05:50.00:EUR:1",
          },
        ],
      }),
    );
    expect(overSchemou(xml)).toBeNull();
    expect(xml).toContain("<LglSeqNb>0</LglSeqNb>");
    expect(xml).toContain("<Cd>PRCD</Cd>");
    expect(xml).toContain("<FrDtTm>2026-10-01T00:00:00.0+02:00</FrDtTm>");
    expect(xml).toContain("<ToDtTm>2026-10-31T00:00:00.0+01:00</ToDtTm>");
    expect(xml).toContain("<EndToEndId>/VS2026001/SS/KS</EndToEndId>");
    expect(xml).toContain("<DbtrAcct><Id><IBAN>SK1975002000020008264692</IBAN></Id></DbtrAcct>");
    expect(xml).toContain("<Ustrd>Odberateľ s.r.o. – Faktúra 2026001</Ustrd>");
    expect(xml).toContain('<Cd>OPBD</Cd></CdOrPrtry></Tp><Amt Ccy="EUR">100.00</Amt>');
    expect(xml).toContain('<Cd>CLBD</Cd></CdOrPrtry></Tp><Amt Ccy="EUR">150.00</Amt>');
    expect(xml).not.toMatch(/<NtryRef>[^<]*:/);
    // Dátum platby pre POHODU — inak dá všetkým pohybom koniec obdobia.
    expect(xml).toContain("<RltdDts><TxDtTm>2026-10-05T12:00:00.0+02:00</TxDtTm></RltdDts>");
  });
});
