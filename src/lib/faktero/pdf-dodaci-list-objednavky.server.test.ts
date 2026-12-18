/**
 * Samostatný dodací list z prijatej objednávky (generateInvoicePdfBytes s
 * bezCien / podpisyPrevzatia / nieDanovyDoklad). Text sa číta z PDF cez pdf.js.
 */
import { describe, expect, it } from "vitest";
import { generateInvoicePdfBytes } from "./pdf-generator.server";
import { hlavickaPdfDodaciehoListu } from "./dodaci-list";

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

const firma = {
  name: "Tobify s. r. o.",
  country: "SK",
  iban: "SK3112000000198742637541",
  dan_z_prijatej_platby: true,
  invoice_vzhlad: "moderny",
};
const doklad = {
  invoice_number: "DL20260001",
  type: "regular",
  status: "draft",
  issue_date: "2026-12-18",
  currency: "EUR",
  subtotal: 0,
  vat_total: 0,
  total: 0,
  customer_name: "Odberateľ s. r. o.",
};
const polozky = [
  { name: "Skrutka M8", quantity: 3, unit: "ks", unit_price: 12.5, vat_rate: 23, subtotal: 37.5, vat_amount: 8.63, total: 46.13 },
];

async function dl(sCenami: boolean) {
  const h = hlavickaPdfDodaciehoListu(
    { delivery_note_number: "DL20260001", issue_date: "2026-12-18" },
    { order_number: "OP20260007", currency: "EUR" },
    firma,
    "sk",
    sCenami,
  );
  const bytes = await generateInvoicePdfBytes({
    company: firma,
    invoice: sCenami ? { ...doklad, subtotal: 37.5, vat_total: 8.63, total: 46.13 } : doklad,
    items: polozky,
    documentLabel: h.documentLabel,
    numberLabel: h.numberLabel,
    metaOverride: h.metaOverride,
    sumaPopis: h.sumaPopis,
    hidePayment: true,
    bezCien: !sCenami,
    podpisyPrevzatia: true,
    nieDanovyDoklad: true,
  });
  return textPdf(bytes);
}

describe("PDF dodacieho listu z objednávky", () => {
  it("bez cien: nadpis, množstvo, podpisy; žiadne ceny, súčty ani vety o dani či faktúre", async () => {
    const t = await dl(false);
    expect(t).toContain("DODACÍ LIST");
    expect(t).toContain("DL20260001");
    expect(t).toContain("OP20260007");
    expect(t).toContain("Skrutka M8");
    expect(t).toMatch(/Odovzdal/i);
    expect(t).toMatch(/Prevzal/i);
    expect(t).not.toMatch(/12,50/);
    expect(t).not.toMatch(/46,13/);
    expect(t).not.toMatch(/SPOLU/);
    expect(t).not.toMatch(/prijatej platby/i);
    expect(t).not.toMatch(/slúži zároveň ako dodací list/i);
    expect(t).not.toMatch(/DAŇOVÝ DOKLAD/);
  });
  it("s cenami: ceny a súčet bez výzvy na platbu", async () => {
    const t = await dl(true);
    expect(t).toContain("DODACÍ LIST");
    expect(t).toMatch(/12,50/);
    expect(t).toMatch(/46,13/);
    expect(t).not.toMatch(/IBAN/);
    expect(t).not.toMatch(/prijatej platby/i);
  });
});
