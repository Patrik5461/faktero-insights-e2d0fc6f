/*
  PDF a e-mail objednávok — čistá logika (objednavky-doklad.ts) a hotové PDF
  z toho istého generátora ako faktúra (text sa číta cez pdf.js).
*/
import { describe, expect, it } from "vitest";
import {
  cestaPdfObjednavky,
  druhMailuObjednavky,
  hlavickaPdfObjednavky,
  jazykObjednavky,
  nazovSuboruObjednavky,
  objednavkaAkoDoklad,
  predvolenyMailObjednavky,
  riadkyObjednavkyNaDoklad,
  suctyRiadkov,
} from "./objednavky-doklad";
import { generateInvoicePdfBytes } from "./pdf-generator.server";
import { predlohyRadu } from "./ciselne-rady";

const firma = { name: "Tobify s. r. o.", country: "SK", ico: "12345678", iban: "SK3112000000198742637541" };

describe("riadky a súčty", () => {
  it("základ riadku na centy, DPH zo základu, poradie podľa position", () => {
    const r = riadkyObjednavkyNaDoklad([
      { name: "B", quantity: 3, unit_price: 0.333, vat_rate: 23, position: 2 },
      { name: "A", quantity: 2, unit_price: 10, vat_rate: 19, position: 1 },
    ]);
    expect(r.map((x) => x.name)).toEqual(["A", "B"]);
    expect(r[0]).toMatchObject({ subtotal: 20, vat_amount: 3.8, total: 23.8 });
    expect(r[1]).toMatchObject({ subtotal: 1, vat_amount: 0.23, total: 1.23 });
    expect(suctyRiadkov(r)).toEqual({ subtotal: 21, vat_total: 4.03, total: 25.03 });
  });

  it("prázdna objednávka má nulové súčty", () => {
    expect(suctyRiadkov(riadkyObjednavkyNaDoklad([]))).toEqual({ subtotal: 0, vat_total: 0, total: 0 });
  });
});

describe("hlavička PDF", () => {
  it("prijatá: Potvrdenie objednávky, číslo odberateľa a termín; strany ako na faktúre", () => {
    const h = hlavickaPdfObjednavky(
      "prijata",
      {
        order_number: "OP20260001",
        order_date: "2026-12-17",
        requested_date: "2026-12-24",
        customer_order_number: "PO-77",
        currency: "EUR",
      },
      firma,
      "sk",
    );
    expect(h.documentLabel).toBe("POTVRDENIE OBJEDNÁVKY");
    expect(h.numberLabel).toBe("č. OP20260001");
    expect(h.metaOverride).toEqual([
      ["Dátum objednávky", "17. 12. 2026"],
      ["Vaša objednávka", "PO-77"],
      ["Požadovaný termín", "24. 12. 2026"],
      ["Mena", "EUR"],
    ]);
    expect(h.popiskyStran).toBeNull();
  });

  it("vydaná: Objednávka, termín dodania a strany naopak (firma je odberateľ)", () => {
    const h = hlavickaPdfObjednavky(
      "vydana",
      { order_number: "OV20260001", order_date: "2026-12-17", expected_date: "2027-01-05", currency: "CZK" },
      firma,
      "sk",
    );
    expect(h.documentLabel).toBe("OBJEDNÁVKA");
    expect(h.metaOverride).toContainEqual(["Termín dodania", "5. 1. 2027"]);
    expect(h.metaOverride).toContainEqual(["Mena", "CZK"]);
    expect(h.popiskyStran).toEqual({ dodavatel: "ODBERATEĽ", odberatel: "DODÁVATEĽ" });
  });

  it("jazyk partnera z adresára má prednosť, inak jazyk firmy", () => {
    expect(jazykObjednavky({ invoice_language: "de" }, firma)).toBe("de");
    expect(jazykObjednavky(null, firma)).toBe("sk");
    expect(jazykObjednavky(null, { country: "CZ" })).toBe("cs");
    const h = hlavickaPdfObjednavky("prijata", { order_number: "X1", order_date: "2026-12-17" }, firma, "de");
    expect(h.documentLabel).toBe("AUFTRAGSBESTÄTIGUNG");
  });
});

describe("e-mail a súbor", () => {
  it("predvolený predmet a text podľa druhu a jazyka", () => {
    expect(predvolenyMailObjednavky("prijata", "sk", "OP1").predmet).toBe("Potvrdenie objednávky OP1");
    expect(predvolenyMailObjednavky("vydana", "sk", "OV1").predmet).toBe("Objednávka OV1");
    expect(predvolenyMailObjednavky("vydana", "cs", "OV1").text).toContain("objednávku OV1");
    expect(predvolenyMailObjednavky("prijata", "xx", "A").predmet).toBe("Potvrdenie objednávky A");
  });

  it("druh mailu pre strážcu, meno a cesta súboru v priečinku firmy", () => {
    expect(druhMailuObjednavky("prijata")).toBe("objednavka_prijata");
    expect(druhMailuObjednavky("vydana")).toBe("objednavka_vydana");
    expect(nazovSuboruObjednavky("OV/2026 01")).toBe("OV_2026_01.pdf");
    expect(nazovSuboruObjednavky(null)).toBe("objednavka.pdf");
    expect(cestaPdfObjednavky("prijata", "f1", "o1")).toBe("f1/sales-orders/o1.pdf");
    expect(cestaPdfObjednavky("vydana", "f1", "o1")).toBe("f1/purchase-orders/o1.pdf");
  });

  it("údaje na objednávke majú prednosť pred kartou v adresári", () => {
    const d = objednavkaAkoDoklad(
      { id: "o", order_number: "OP1", order_date: "2026-12-17", customer_name: "Na objednávke", customer_email: "obj@x.sk" },
      { name: "V adresári", street: "Hlavná 1", city: "Nitra", zip: "94901", email: "adr@x.sk", dic: "2020" },
      { subtotal: 10, vat_total: 2.3, total: 12.3 },
      "sk",
    );
    expect(d).toMatchObject({
      invoice_number: "OP1",
      issue_date: "2026-12-17",
      customer_name: "Na objednávke",
      customer_email: "obj@x.sk",
      customer_street: "Hlavná 1",
      customer_dic: "2020",
      total: 12.3,
    });
  });
});

describe("číselné rady", () => {
  it("nové rady objednávok majú vlastné predpony OP / OV", () => {
    expect(predlohyRadu("sales_order")[0].format).toBe("OP{YYYY}{NNNN}");
    expect(predlohyRadu("purchase_order")[0].format).toBe("OV{YYYY}{NNNN}");
  });
});

async function textPdf(b: Uint8Array): Promise<string> {
  const pdfjs: any = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const doc = await pdfjs.getDocument({ data: b }).promise;
  let text = "";
  for (let i = 1; i <= doc.numPages; i++) {
    const c = await (await doc.getPage(i)).getTextContent();
    text += c.items.map((x: any) => x.str).join(" ") + "\n";
  }
  return text.replace(/\s+/g, " ");
}

describe("PDF z generátora faktúr", () => {
  const riadky = riadkyObjednavkyNaDoklad([{ name: "Skrutka M8", quantity: 100, unit: "ks", unit_price: 0.12, vat_rate: 23 }]);
  const sucty = suctyRiadkov(riadky);

  it("objednávka dodávateľovi: nadpis, strany naopak, bez platobných údajov", async () => {
    const h = hlavickaPdfObjednavky("vydana", { order_number: "OV20260001", order_date: "2026-12-17" }, firma, "sk");
    const bytes = await generateInvoicePdfBytes({
      company: firma,
      invoice: objednavkaAkoDoklad(
        { order_number: "OV20260001", order_date: "2026-12-17", supplier_name: "Dodávateľ a. s." },
        null,
        sucty,
        "sk",
      ),
      items: riadky,
      documentLabel: h.documentLabel,
      numberLabel: h.numberLabel,
      metaOverride: h.metaOverride,
      popiskyStran: h.popiskyStran,
      sumaPopis: h.sumaPopis,
      hidePayment: true,
    });
    const text = await textPdf(bytes);
    expect(text).toContain("OBJEDNÁVKA");
    expect(text).toContain("OV20260001");
    expect(text).toContain("Dodávateľ a. s.");
    expect(text).toContain("Skrutka M8");
    expect(text).toContain("SPOLU");
    // Firma je vľavo ako ODBERATEĽ — nadpis ODBERATEĽ ide pred DODÁVATEĽ.
    expect(text.indexOf("ODBERATEĽ")).toBeLessThan(text.indexOf("DODÁVATEĽ"));
    expect(text).not.toContain(firma.iban);
    expect(text).not.toContain("Spolu k úhrade");
  });

  it("potvrdenie prijatej objednávky: nadpis a číslo objednávky odberateľa", async () => {
    const o = {
      order_number: "OP20260001",
      order_date: "2026-12-17",
      customer_order_number: "PO-77",
      customer_name: "Odberateľ s. r. o.",
    };
    const h = hlavickaPdfObjednavky("prijata", o, firma, "sk");
    const text = await textPdf(
      await generateInvoicePdfBytes({
        company: firma,
        invoice: objednavkaAkoDoklad(o, null, sucty, "sk"),
        items: riadky,
        documentLabel: h.documentLabel,
        numberLabel: h.numberLabel,
        metaOverride: h.metaOverride,
        popiskyStran: h.popiskyStran,
        sumaPopis: h.sumaPopis,
        hidePayment: true,
      }),
    );
    expect(text).toContain("POTVRDENIE OBJEDNÁVKY");
    expect(text).toContain("PO-77");
    expect(text).toContain("Odberateľ s. r. o.");
    expect(text.indexOf("DODÁVATEĽ")).toBeLessThan(text.indexOf("ODBERATEĽ"));
  });
});
