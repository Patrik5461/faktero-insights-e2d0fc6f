import { describe, it, expect } from "vitest";
import { firmyDoXml, firmyDoPdf } from "./admin-export-firiem.server";

const FIRMY = [
  { name: "BÝVAJLEPŠIE s. r. o.", ico: "12345678", dic: "2121212121", country: "SK" },
  { name: "A & B <test>", ico: null, dic: null, country: "CZ" },
];

describe("export firiem z admina", () => {
  it("XML s escapovaním a počtom", () => {
    const x = firmyDoXml(FIRMY, "10. 12. 2026");
    expect(x).toContain('<firmy pocet="2"');
    expect(x).toContain("<nazov>BÝVAJLEPŠIE s. r. o.</nazov>");
    expect(x).toContain("<nazov>A &amp; B &lt;test&gt;</nazov>");
    expect(x).not.toContain("<ico></ico>");
  });
  it("PDF aj pre veľa firiem na viac stranách", async () => {
    const vela = Array.from({ length: 120 }, (_, i) => ({ name: `Firma ${i} s diakritikou ľščťžýáíé`, ico: String(10000000 + i), dic: null, country: "SK" }));
    const pdf = await firmyDoPdf(vela, "10. 12. 2026");
    expect(Buffer.from(pdf.slice(0, 5)).toString()).toBe("%PDF-");
    const { PDFDocument } = await import("pdf-lib");
    expect((await PDFDocument.load(pdf)).getPageCount()).toBeGreaterThan(1);
  });
});
