/*
  Dátum zaúčtovania zadaný v okne exportu (požiadavka účtovníčky 2. 11. 2026):
  faktúra z februára účtovaná 30. 10. 2026 musí mať v Pohode ten deň aj ako
  dátum zápisu (`date`) a dátum odpočtu DPH (`dateTax`), nielen `dateAccounting`.
  Vystavená faktúra dostane len dátum účtovania — dátum vystavenia a DPH podľa
  dodania sa presunúť nesmú. XML sa overuje proti XSD Stormware.
*/
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { XmlDocument, XsdValidator } from "libxml2-wasm";
import { xmlRegisterFsInputProviders } from "libxml2-wasm/lib/nodejs.mjs";
import { buildPohodaExpensesXml, buildPohodaInvoiceXml, datumDphPoOdovzdani } from "./export.server";
import { prijataAkoDoklad } from "./prijate-do-pohody";

xmlRegisterFsInputProviders();

const SCHEMY: Record<string, string> = { inv: "invoice.xsd", vch: "voucher.xsd", int: "intDoc.xsd" };
const validatory = new Map<string, XsdValidator>();
function validator(prefix: string): XsdValidator {
  const v = validatory.get(prefix);
  if (v) return v;
  const url = new URL(`./schemy/pohoda/${SCHEMY[prefix]}`, import.meta.url);
  const novy = XsdValidator.fromDoc(XmlDocument.fromBuffer(readFileSync(url), { url: url.href }));
  validatory.set(prefix, novy);
  return novy;
}
function chybySchemy(xml: string): string[] {
  const ns = [...new Set([...xml.matchAll(/xmlns:(\w+)="([^"]+)"/g)].map((m) => `xmlns:${m[1]}="${m[2]}"`))];
  const chyby: string[] = [];
  const polozky = [...xml.matchAll(/<dat:dataPackItem\b[^>]*>([\s\S]*?)<\/dat:dataPackItem>/g)];
  if (!polozky.length) chyby.push("balík je prázdny");
  for (const m of polozky) {
    const vnutro = m[1].trim();
    const prefix = /^<(\w+):/.exec(vnutro)?.[1] ?? "";
    const doc = XmlDocument.fromString(vnutro.replace(/^<(\w+:\w+)\b/, `<$1 ${ns.join(" ")}`));
    try {
      validator(prefix).validate(doc);
    } catch (e: any) {
      chyby.push(`${prefix}: ${String(e?.message ?? e)} ${JSON.stringify(e?.details ?? "").slice(0, 400)}`);
    } finally {
      doc.dispose();
    }
  }
  return chyby;
}
const hodnota = (xml: string, el: string): string | null =>
  new RegExp(`<${el}(?:\\s[^>]*)?>([^<]*)</${el}>`).exec(xml)?.[1] ?? null;
const doklady = (xml: string) => xml.split("<dat:dataPackItem").slice(1);

const firma: any = {
  id: "c1",
  name: "Test s.r.o.",
  ico: "36123456",
  dic: "2020123456",
  ic_dph: "SK2020123456",
  vat_payer: true,
  country: "SK",
  street: "Hlavná 1",
  city: "Nitra",
  zip: "94901",
};
const zaklad: any = {
  predkontaciaPrijata: "1Fp",
  clenenieDphPrijata: "PD",
  pokladna: "HP",
  blockyPodlaPlatby: true,
};
const PEVNY = "2026-10-30";

const prijata = (o: any = {}) => ({
  id: "pi-feb",
  company_id: "c1",
  type: "regular",
  invoice_number: "2026-0211",
  supplier_name: "Dodávateľ s.r.o.",
  supplier_country: "SK",
  supplier_ico: "44111222",
  supplier_dic: "2022111222",
  supplier_ic_dph: "SK2022111222",
  issue_date: "2026-02-12",
  delivery_date: "2026-02-10",
  received_date: "2026-02-14",
  due_date: "2026-02-26",
  variable_symbol: "20260211",
  currency: "EUR",
  amount_without_vat: 100,
  vat_amount: 23,
  amount_total: 123,
  payment_method: "prevod",
  items: [{ name: "Materiál", quantity: 1, unit: "ks", unit_price: 100, vat_rate: 23, total: 100 }],
  ...o,
});
const blocek = (o: any = {}) => ({
  id: "exp-feb",
  supplier_name: "Benzínka a.s.",
  supplier_ico: "31111111",
  supplier_ic_dph: "SK2020000001",
  document_number: "O-123",
  issue_date: "2026-02-04",
  currency: "EUR",
  total_amount: 61.5,
  vat_breakdown: [{ sadzba: 23, zaklad: 50, dph: 11.5 }],
  category: "pohonne_hmoty",
  payment_method: "hotovost",
  ...o,
});

describe("Pohoda — dátum zaúčtovania z okna exportu", () => {
  it("prijatá faktúra z februára s dátumom zaúčtovania 30. 10.: zápis, odpočet aj účtovanie 2026-10-30", () => {
    const x = buildPohodaExpensesXml({
      company: firma,
      nastavenia: { ...zaklad, datumZauctovaniaPevny: PEVNY },
      doklady: [prijataAkoDoklad(prijata())],
    });
    expect(chybySchemy(x)).toEqual([]);
    expect(hodnota(x, "inv:invoiceType")).toBe("receivedInvoice");
    expect(hodnota(x, "inv:date")).toBe(PEVNY);
    expect(hodnota(x, "inv:dateTax")).toBe(PEVNY);
    expect(hodnota(x, "inv:dateAccounting")).toBe(PEVNY);
    // Skutočný dátum dodania ostáva v samostatnom poli, splatnosť sa nemení.
    expect(hodnota(x, "inv:dateDelivery")).toBe("2026-02-10");
    expect(hodnota(x, "inv:dateDue")).toBe("2026-02-26");
  });

  it("bez dátumu zaúčtovania: zápis = vystavenie, odpočet = neskorší z dodania a prijatia", () => {
    const x = buildPohodaExpensesXml({ company: firma, nastavenia: zaklad, doklady: [prijataAkoDoklad(prijata())] });
    expect(chybySchemy(x)).toEqual([]);
    expect(hodnota(x, "inv:date")).toBe("2026-02-12");
    // Dodanie 10. 2., prijatie 14. 2. (pravidlo od 2. 11. 2026, ako výkazy DPH).
    expect(hodnota(x, "inv:dateTax")).toBe("2026-02-14");
    expect(x).not.toContain("dateAccounting");
  });

  it("ostatný záväzok (predkontácia s agendou záväzky) dostane tie isté dátumy", () => {
    const x = buildPohodaExpensesXml({
      company: firma,
      nastavenia: { ...zaklad, datumZauctovaniaPevny: PEVNY, zavazkovePredkontacie: ["1Zav"] },
      doklady: [prijataAkoDoklad(prijata({ pohoda_predkontacia: "1Zav" }))],
    });
    expect(chybySchemy(x)).toEqual([]);
    expect(hodnota(x, "inv:invoiceType")).toBe("commitment");
    expect(hodnota(x, "inv:date")).toBe(PEVNY);
    expect(hodnota(x, "inv:dateTax")).toBe(PEVNY);
    expect(hodnota(x, "inv:dateAccounting")).toBe(PEVNY);
  });

  it("prijatý dobropis: dátum uplatnenia DPH je dátum zaúčtovania", () => {
    const x = buildPohodaExpensesXml({
      company: firma,
      nastavenia: { ...zaklad, datumZauctovaniaPevny: PEVNY },
      doklady: [
        prijataAkoDoklad(
          prijata({
            id: "pi-d",
            invoice_number: "D-2026-5",
            opravuje_cislo: "2026-0211",
            amount_without_vat: -100,
            vat_amount: -23,
            amount_total: -123,
            items: [{ name: "Vrátenie", quantity: 1, unit_price: -100, vat_rate: 23, total: -100 }],
          }),
        ),
      ],
    });
    expect(chybySchemy(x)).toEqual([]);
    expect(hodnota(x, "inv:date")).toBe(PEVNY);
    expect(hodnota(x, "inv:dateTax")).toBe(PEVNY);
    expect(hodnota(x, "inv:dateApplicationVAT")).toBe(PEVNY);
  });

  it("bločky: interný doklad aj faktúra dostanú zápis a odpočet, pokladňa si dátum platby nechá", () => {
    const x = buildPohodaExpensesXml({
      company: firma,
      nastavenia: { ...zaklad, datumZauctovaniaPevny: PEVNY },
      doklady: [
        blocek(),
        blocek({ id: "exp-2", payment_method: "karta" }),
        blocek({ id: "exp-3", payment_method: "prevod" }),
      ],
    });
    expect(chybySchemy(x)).toEqual([]);
    for (const d of doklady(x)) {
      const p = /<(\w+):(?:voucher|intDoc|invoice) /.exec(d)?.[1] ?? "";
      expect(hodnota(d, `${p}:dateTax`)).toBe(PEVNY);
      if (p === "vch") {
        // Deň pohybu v pokladni sa nemení (voucher.xsd dateAccounting nepozná).
        expect(hodnota(d, "vch:date")).toBe("2026-02-04");
      } else {
        expect(hodnota(d, `${p}:date`)).toBe(PEVNY);
        expect(hodnota(d, `${p}:dateAccounting`)).toBe(PEVNY);
      }
    }
  });

  it("dátum zaúčtovania pred dodaním neposunie odpočet pred dodanie ani prijatie", () => {
    const x = buildPohodaExpensesXml({
      company: firma,
      nastavenia: { ...zaklad, datumZauctovaniaPevny: "2026-01-31" },
      doklady: [prijataAkoDoklad(prijata())],
    });
    expect(chybySchemy(x)).toEqual([]);
    expect(hodnota(x, "inv:date")).toBe("2026-01-31");
    expect(hodnota(x, "inv:dateTax")).toBe("2026-02-14");
  });

  it("vystavená faktúra: len dátum účtovania, vystavenie a DPH podľa dodania ostávajú", () => {
    const x = buildPohodaInvoiceXml({
      company: firma,
      nastavenia: { datumZauctovaniaPevny: PEVNY } as any,
      invoices: [
        {
          invoice: {
            id: "f1",
            type: "regular",
            invoice_number: "FA2026020",
            issue_date: "2026-02-12",
            delivery_date: "2026-02-10",
            due_date: "2026-02-26",
            currency: "EUR",
            customer_name: "Odberateľ a.s.",
            customer_country: "SK",
            customer_ico: "35999888",
            customer_ic_dph: "SK2021999888",
            subtotal: 100,
            vat_total: 23,
            total: 123,
          } as any,
          items: [
            { name: "Služba", quantity: 1, unit_price: 100, vat_rate: 23, subtotal: 100, vat_amount: 23, total: 123 } as any,
          ],
        },
      ],
    } as any);
    expect(chybySchemy(x)).toEqual([]);
    expect(hodnota(x, "inv:date")).toBe("2026-02-12");
    expect(hodnota(x, "inv:dateTax")).toBe("2026-02-10");
    expect(hodnota(x, "inv:dateAccounting")).toBe(PEVNY);
  });
});

/*
  Timotea 8. 12. 2026: faktúra 179345519 (DUZP 15. 10., `datum_dph` 15. 10.,
  prijatá 25. 11.) exportovaná s dátumom zaúčtovania 30. 11. dostala v Pohode
  dátum odpočtu 15. 10. — výslovný `datum_dph` mal prednosť. Dátum zaúčtovania
  teraz ide do zápisu, odpočtu aj účtovného prípadu; dodanie a splatnosť ostávajú.
*/
describe("Pohoda — dátum zaúčtovania prebije datum_dph (8. 12. 2026)", () => {
  const eterno = (o: any = {}) =>
    prijata({
      id: "pi-eterno",
      invoice_number: "179345519",
      issue_date: "2026-10-15",
      delivery_date: "2026-10-15",
      datum_dph: "2026-10-15",
      received_date: "2026-11-25",
      due_date: "2026-10-29",
      ...o,
    });

  it("datum_dph 15. 10. + zaúčtovanie 30. 11.: date, dateTax, dateAccounting 30. 11.; dodanie a splatnosť z faktúry", () => {
    const nastavenia = { ...zaklad, datumZauctovaniaPevny: "2026-11-30" };
    const x = buildPohodaExpensesXml({ company: firma, nastavenia, doklady: [prijataAkoDoklad(eterno())] });
    expect(chybySchemy(x)).toEqual([]);
    expect(hodnota(x, "inv:date")).toBe("2026-11-30");
    expect(hodnota(x, "inv:dateTax")).toBe("2026-11-30");
    expect(hodnota(x, "inv:dateAccounting")).toBe("2026-11-30");
    expect(hodnota(x, "inv:dateDelivery")).toBe("2026-10-15");
    expect(hodnota(x, "inv:dateDue")).toBe("2026-10-29");
    // Faktero si doklad pri odovzdaní presunie do toho istého obdobia DPH.
    expect(datumDphPoOdovzdani(prijataAkoDoklad(eterno()), firma, nastavenia)).toBe("2026-11-30");
  });

  it("bez dátumu zaúčtovania platí datum_dph ako doteraz a Faktero nemení nič", () => {
    const x = buildPohodaExpensesXml({ company: firma, nastavenia: zaklad, doklady: [prijataAkoDoklad(eterno())] });
    expect(hodnota(x, "inv:dateTax")).toBe("2026-10-15");
    expect(datumDphPoOdovzdani(prijataAkoDoklad(eterno()), firma, zaklad)).toBeNull();
  });

  it("zaúčtovanie skôr ako DUZP: odpočet = DUZP (hranica), zápis = dátum zaúčtovania", () => {
    const d = eterno({ datum_dph: "2026-10-15", received_date: "2026-10-16" });
    const nastavenia = { ...zaklad, datumZauctovaniaPevny: "2026-10-01" };
    const x = buildPohodaExpensesXml({ company: firma, nastavenia, doklady: [prijataAkoDoklad(d)] });
    expect(chybySchemy(x)).toEqual([]);
    expect(hodnota(x, "inv:date")).toBe("2026-10-01");
    expect(hodnota(x, "inv:dateTax")).toBe("2026-10-16");
    expect(hodnota(x, "inv:dateDelivery")).toBe("2026-10-15");
    expect(datumDphPoOdovzdani(prijataAkoDoklad(d), firma, nastavenia)).toBe("2026-10-16");
    // Prijatie v ten istý deň ako DUZP: odpočet = DUZP = už uložený datum_dph → bez zmeny.
    const d2 = eterno({ received_date: "2026-10-15" });
    const x2 = buildPohodaExpensesXml({ company: firma, nastavenia, doklady: [prijataAkoDoklad(d2)] });
    expect(hodnota(x2, "inv:dateTax")).toBe("2026-10-15");
    expect(datumDphPoOdovzdani(prijataAkoDoklad(d2), firma, nastavenia)).toBeNull();
  });

  it("CZ: dateKHDPH ide s dátumom zaúčtovania", () => {
    const cz = { ...firma, country: "CZ", ic_dph: "CZ12345678", dic: "CZ12345678", ico: "12345678" };
    const d = eterno({ supplier_country: "CZ", supplier_ic_dph: "CZ87654321", supplier_dic: "CZ87654321", vat_amount: 21, amount_total: 121, items: [{ name: "Materiál", quantity: 1, unit: "ks", unit_price: 100, vat_rate: 21, total: 100 }] });
    const x = buildPohodaExpensesXml({
      company: cz,
      nastavenia: { ...zaklad, ajSPrekazkami: true, datumZauctovaniaPevny: "2026-11-30" },
      doklady: [prijataAkoDoklad(d)],
    });
    expect(chybySchemy(x)).toEqual([]);
    expect(hodnota(x, "inv:dateTax")).toBe("2026-11-30");
    expect(hodnota(x, "inv:dateKHDPH")).toBe("2026-11-30");
  });

  it("samozdanenie: bez zmeny — odpočet ostáva na datum_dph / DUZP, Faktero nič nepresúva", () => {
    const pdp = (o: any = {}) =>
      eterno({
        supplier_country: "DE",
        supplier_ic_dph: "DE123456789",
        supplier_dic: null,
        dph_rezim: "samozdanenie",
        reverse_charge: true,
        vat_amount: 0,
        amount_total: 100,
        pohoda_clenenie_dph: "PDsluz",
        items: [{ name: "Služba", quantity: 1, unit: "ks", unit_price: 100, vat_rate: 0, total: 100 }],
        ...o,
      });
    const nastavenia = { ...zaklad, ajSPrekazkami: true, datumZauctovaniaPevny: "2026-11-30" };
    for (const [d, odpocet] of [
      [pdp(), "2026-10-15"],
      [pdp({ datum_dph: null }), "2026-10-15"],
    ] as const) {
      const x = buildPohodaExpensesXml({ company: firma, nastavenia, doklady: [prijataAkoDoklad(d)] });
      const faktura = doklady(x).find((k) => k.includes("<inv:invoiceType>")) ?? "";
      expect(hodnota(faktura, "inv:date")).toBe("2026-11-30");
      expect(hodnota(faktura, "inv:dateTax")).toBe(odpocet);
      expect(hodnota(faktura, "inv:dateDelivery")).toBe("2026-10-15");
      expect(datumDphPoOdovzdani(prijataAkoDoklad(d), firma, nastavenia)).toBeNull();
    }
  });

  it("prijatý dobropis s datum_dph: dateApplicationVAT = dátum zaúčtovania, Faktero ho zapíše", () => {
    const d = eterno({
      invoice_number: "D-1",
      opravuje_cislo: "179345519",
      amount_without_vat: -100,
      vat_amount: -23,
      amount_total: -123,
      items: [{ name: "Vrátenie", quantity: -1, unit: "ks", unit_price: 100, vat_rate: 23, total: -100 }],
    });
    const nastavenia = { ...zaklad, datumZauctovaniaPevny: "2026-11-30" };
    const x = buildPohodaExpensesXml({ company: firma, nastavenia, doklady: [prijataAkoDoklad(d)] });
    expect(chybySchemy(x)).toEqual([]);
    expect(hodnota(x, "inv:dateApplicationVAT")).toBe("2026-11-30");
    expect(hodnota(x, "inv:dateTax")).toBe("2026-11-30");
    expect(datumDphPoOdovzdani(prijataAkoDoklad(d), firma, nastavenia)).toBe("2026-11-30");
  });

  it("zálohová faktúra a bloček: Faktero datum_dph nemení", () => {
    const nastavenia = { ...zaklad, datumZauctovaniaPevny: "2026-11-30" };
    expect(datumDphPoOdovzdani(prijataAkoDoklad(eterno({ type: "proforma" })), firma, nastavenia)).toBeNull();
    expect(datumDphPoOdovzdani(blocek() as any, firma, nastavenia)).toBeNull();
  });
});
