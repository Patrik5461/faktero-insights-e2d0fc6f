import { describe, expect, it } from "vitest";
import { generateInvoicePdfBytes } from "./pdf-generator.server";

async function text(b: Uint8Array): Promise<string> {
  const pdfjs: any = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const doc = await pdfjs.getDocument({ data: b }).promise;
  let out = "";
  for (let i = 1; i <= doc.numPages; i++) {
    const c = await (await doc.getPage(i)).getTextContent();
    out += c.items.map((x: any) => x.str).join(" ") + " ";
  }
  return out.replace(/\s+/g, " ");
}

function pdf(doklad: Record<string, unknown>) {
  return generateInvoicePdfBytes({
    company: {
      name: "Test s.r.o.",
      country: "SK",
      street: "Hlavná 1",
      city: "Bratislava",
      zip: "81101",
      ico: "12345678",
      iban: "SK3112000000198742637541",
      vat_payer: false,
    },
    invoice: {
      invoice_number: "FA-2026-12",
      type: "regular",
      status: "issued",
      language: "sk",
      issue_date: "2026-12-08",
      delivery_date: "2026-12-08",
      due_date: "2026-12-22",
      currency: "EUR",
      variable_symbol: "202612",
      subtotal: 100,
      vat_total: 0,
      total: 100,
      customer_name: "Odberateľ s.r.o.",
      customer_country: "SK",
      customer_email: "fakturacia@odberatel.sk",
      ...doklad,
    },
    items: [
      { name: "Služba", quantity: 1, unit: "ks", unit_price: 100, vat_rate: 0, subtotal: 100, vat_amount: 0, total: 100 },
    ],
  } as any).then(text);
}

describe("PDF — blok odberateľa s viacerými e-mailmi", () => {
  it("hlavný e-mail ostáva, ďalšie z kópie „Uviesť na faktúre“ pribudnú", async () => {
    const s = await pdf({ customer_emaily_na_doklade: ["uctaren@odberatel.sk", "sklad@odberatel.sk"] });
    expect(s).toMatch(/fakturacia@odberatel\.sk/);
    expect(s).toMatch(/uctaren@odberatel\.sk/);
    expect(s).toMatch(/sklad@odberatel\.sk/);
    expect(s.indexOf("fakturacia@")).toBeLessThan(s.indexOf("uctaren@"));
  });

  it("stará faktúra bez kópie: len hlavný e-mail ako doteraz", async () => {
    const s = await pdf({});
    expect(s).toMatch(/fakturacia@odberatel\.sk/);
    expect(s).not.toMatch(/uctaren@/);
  });
});
