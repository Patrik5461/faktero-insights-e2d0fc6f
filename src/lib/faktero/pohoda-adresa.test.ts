import { describe, expect, it } from "vitest";
import { zaciatokAdresyPartnera } from "./pohoda-adresa";

describe("väzba adresy dokladu na Adresár POHODY (linkToAddress)", () => {
  it("s IČO, DIČ alebo IČ DPH sa adresa prepojí", () => {
    for (const a of ["<typ:ico>36421928</typ:ico>", "<typ:dic>2020000000</typ:dic>", "<typ:icDph>SK2020000000</typ:icDph>"])
      expect(zaciatokAdresyPartnera(`<typ:company>Firma</typ:company>${a}`)).toBe('<typ:address linkToAddress="true">');
  });
  it("len s názvom sa neprepája — podľa názvu by sa mohol chytiť nesprávny partner", () => {
    expect(zaciatokAdresyPartnera("<typ:company>Firma</typ:company><typ:city>Nitra</typ:city>")).toBe("<typ:address>");
    expect(zaciatokAdresyPartnera("")).toBe("<typ:address>");
  });
});
