import { describe, it, expect } from "vitest";
import { cennikVInejMene, menyNaVyber, zalohaVMeneFaktury, zalohaZOpravy } from "./faktura-mena";

describe("mena faktúry v telefóne", () => {
  it("ponúka meny webu, mena firmy prvá a bez duplicity", () => {
    const cz = menyNaVyber("CZK");
    expect(cz[0]).toBe("CZK");
    expect(cz).toContain("EUR");
    expect(cz.filter((m) => m === "CZK")).toHaveLength(1);
    expect(menyNaVyber("eur")[0]).toBe("EUR");
    expect(menyNaVyber("")[0]).toBe("EUR");
  });

  it("záloha sa odpočíta len v mene faktúry; bez meny = mena firmy", () => {
    expect(zalohaVMeneFaktury("EUR", "EUR", "CZK")).toBe(true);
    expect(zalohaVMeneFaktury("CZK", "EUR", "CZK")).toBe(false);
    expect(zalohaVMeneFaktury(null, "CZK", "CZK")).toBe(true);
    expect(zalohaVMeneFaktury(null, "EUR", "CZK")).toBe(false);
    expect(zalohaVMeneFaktury("eur", "EUR", "EUR")).toBe(true);
  });

  it("upozorní na cenník len pri inej mene a položke z cenníka", () => {
    const zCennika = [{ product_id: "p1" }];
    const vlastne = [{ product_id: null }];
    expect(cennikVInejMene(zCennika, "EUR", "CZK")).toBe(true);
    expect(cennikVInejMene(zCennika, "CZK", "CZK")).toBe(false);
    expect(cennikVInejMene(vlastne, "EUR", "CZK")).toBe(false);
  });
});

describe("záloha opravovanej faktúry", () => {
  it("bez odpočtu nič", () => {
    expect(zalohaZOpravy({ advance_amount: null }, [])).toBeNull();
    expect(zalohaZOpravy({ advance_amount: 0 }, [])).toBeNull();
  });

  it("suma z hlavičky, čísla zo zoznamu odpočtov", () => {
    expect(
      zalohaZOpravy({ advance_invoice_id: "a", advance_amount: "150.5" }, [
        { advance_invoice_id: "a", invoice_number: "ZF2026001" },
        { advance_invoice_id: "b", invoice_number: "ZF2026002" },
      ]),
    ).toEqual({ id: "a", invoice_number: "ZF2026001, ZF2026002", total: 150.5 });
  });

  it("číslo nedohľadané — riadok aj tak ostane", () => {
    expect(zalohaZOpravy({ advance_invoice_id: "a", advance_amount: 20 }, [])).toEqual({
      id: "a",
      invoice_number: "—",
      total: 20,
    });
  });
});
