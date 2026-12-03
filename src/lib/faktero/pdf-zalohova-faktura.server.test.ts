/*
  Pripomienky účtovníčky k zálohovej faktúre (3. 12. 2026): krajina v adrese
  celým názvom v jazyku dokladu, jednotková cena na dve desatinné miesta
  (6 504,06504 → 6 504,07) a zálohová faktúra s DPH „informatívne“ a vetou,
  že nie je daňový doklad.
*/
import { describe, expect, it } from "vitest";
import { generateInvoicePdfBytes, najmenejMiestCeny } from "./pdf-generator.server";
import { nazovKrajinyNaDoklade } from "./faktura-jazyk";

async function textPdf(b: Uint8Array): Promise<string> {
  const pdfjs: any = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const doc = await pdfjs.getDocument({ data: b }).promise;
  let text = "";
  for (let i = 1; i <= doc.numPages; i++) {
    const c = await (await doc.getPage(i)).getTextContent();
    text += c.items.map((x: any) => x.str).join(" ") + "\n";
  }
  return text.replace(/\s+/g, " ").replace(/ /g, " ");
}

const vstup = (typ: string, jazyk = "sk", stav = "sent") =>
  ({
    company: {
      name: "Testovacia firma s. r. o.",
      ico: "12345678",
      dic: "2012345678",
      ic_dph: "SK2012345678",
      street: "Testovacia 1",
      city: "Bratislava",
      zip: "81101",
      country: "SK",
      iban: "SK3112000000198742637541",
      vat_payer: true,
    },
    invoice: {
      invoice_number: "ZF20260001",
      type: typ,
      status: stav,
      language: jazyk,
      issue_date: "2026-10-20",
      delivery_date: "2026-10-20",
      due_date: "2026-11-03",
      paid_at: stav === "paid" ? "2026-10-20" : null,
      payment_method: "bank_transfer",
      currency: "EUR",
      subtotal: 6504.07,
      vat_total: 1495.93,
      total: 8000,
      customer_name: "Odberateľ Test s. r. o.",
      customer_street: "Skúšobná 2",
      customer_city: "Praha",
      customer_zip: "11000",
      customer_country: "CZ",
    },
    items: [
      {
        name: "Záloha na dodávku",
        quantity: 1,
        unit: "ks",
        unit_price: 6504.06504,
        vat_rate: 23,
        subtotal: 6504.07,
        vat_amount: 1495.93,
        total: 8000,
      },
    ],
  }) as any;

describe("krajina na doklade", () => {
  it("kód sa vypíše názvom v jazyku dokladu", () => {
    expect(nazovKrajinyNaDoklade("SK", "sk")).toBe("Slovensko");
    expect(nazovKrajinyNaDoklade("cz", "sk")).toBe("Česko");
    expect(nazovKrajinyNaDoklade("DE", "sk")).toBe("Nemecko");
    expect(nazovKrajinyNaDoklade("DE", "cs")).toBe("Německo");
    expect(nazovKrajinyNaDoklade("SK", "en")).toBe("Slovakia");
    expect(nazovKrajinyNaDoklade("SK", "de")).toBe("Slowakei");
    expect(nazovKrajinyNaDoklade("EL", "sk")).toBe("Grécko");
  });
  it("názov a neznámy kód ostanú, ako sú", () => {
    expect(nazovKrajinyNaDoklade("Slovenská republika", "sk")).toBe("Slovenská republika");
    expect(nazovKrajinyNaDoklade("QQ", "sk")).toBe("QQ");
    expect(nazovKrajinyNaDoklade(null, "sk")).toBe("");
  });
});

describe("desatinné miesta jednotkovej ceny", () => {
  it("dve, keď súčet riadku sedí", () => {
    expect(najmenejMiestCeny(6504.06504, 1)).toBe(2);
    expect(najmenejMiestCeny(200.00001, 1)).toBe(2);
    expect(najmenejMiestCeny(12.5, 3)).toBe(2);
  });
  it("viac len vtedy, keď by s dvoma nesedel súčet riadku", () => {
    expect(najmenejMiestCeny(0.12345, 1000)).toBe(5);
    expect(najmenejMiestCeny(0.125, 1000)).toBe(3);
  });
});

describe("zálohová faktúra v PDF", () => {
  it("SK: DPH informatívne, veta o daňovom doklade, krajiny názvom, cena na centy", async () => {
    const text = await textPdf(await generateInvoicePdfBytes(vstup("proforma")));
    expect(text).toContain("ZÁLOHOVÁ FAKTÚRA");
    expect(text).toContain("DPH (informatívne)");
    expect(text).toContain("DPH je uvedená len informatívne. Tento doklad nie je daňovým dokladom.");
    expect(text.match(/nie je daňovým dokladom/g)?.length).toBe(1);
    expect(text).toContain("Slovensko");
    expect(text).toContain("Česko");
    expect(text).toContain("6 504,07 EUR");
    expect(text).not.toContain("6504065");
    expect(text).not.toContain("6 504,06504");
  });

  it("anglická zálohová faktúra má texty po anglicky", async () => {
    const text = await textPdf(await generateInvoicePdfBytes(vstup("proforma", "en")));
    expect(text).toContain("VAT (for information only)");
    expect(text).toContain("VAT is stated for information only. This document is not a tax document.");
    expect(text).toContain("Slovakia");
    expect(text).toContain("Czechia");
  });

  it("bežná faktúra vetu ani „informatívne“ nemá", async () => {
    const text = await textPdf(await generateInvoicePdfBytes(vstup("regular")));
    expect(text).not.toContain("informatívne");
    expect(text).not.toContain("nie je daňovým dokladom");
    expect(text).toContain("Slovensko");
  });

  it("uhradená zálohová faktúra má vetu tiež", async () => {
    const text = await textPdf(await generateInvoicePdfBytes(vstup("proforma", "sk", "paid")));
    expect(text).toContain("DPH (informatívne)");
    expect(text).toContain("nie je daňovým dokladom");
  });

  it("uhradená zálohová faktúra ostáva výzvou na platbu — bez UHRADENÉ, so splatnosťou", async () => {
    const text = await textPdf(await generateInvoicePdfBytes(vstup("proforma", "sk", "paid")));
    expect(text).not.toContain("UHRADENÉ");
    expect(text).not.toMatch(/Uhradené \d/);
    expect(text).not.toContain("DÁTUM ÚHRADY");
    expect(text).toContain("DÁTUM SPLATNOSTI");
    expect(text).toContain("3. 11. 2026");
    expect(text).toContain("SPOLU K ÚHRADE");
  });

  it("uhradená bežná faktúra má UHRADENÉ a dátum úhrady ako doteraz", async () => {
    const text = await textPdf(await generateInvoicePdfBytes(vstup("regular", "sk", "paid")));
    expect(text).toContain("UHRADENÉ");
    expect(text).toContain("DÁTUM ÚHRADY");
    expect(text).not.toContain("DÁTUM SPLATNOSTI");
    expect(text).toMatch(/Uhradené 20\. 10\. 2026/);
  });
});
