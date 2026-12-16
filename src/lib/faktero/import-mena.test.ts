import { describe, expect, it } from "vitest";
import { menaZDokladuPriImporte as f } from "./import-mena";

describe("menaZDokladuPriImporte", () => {
  it("prepočítaná suma z Doklada → mena a suma z dokladu", () => {
    expect(f("import", { mena: "EUR", celkom: 115.42 }, { currency: "CZK", amount_total: 2545.1 })).toEqual({
      mena: "CZK",
      celkom: 2545.1,
    });
  });
  it("tá istá suma, len zlá mena → mena z dokladu", () => {
    expect(f("import", { mena: "EUR", celkom: 2545.1 }, { currency: "CZK", amount_total: 2545.1 })).toEqual({
      mena: "CZK",
      celkom: 2545.1,
    });
  });
  it("iný rozdiel sumy sa nemení (AI sa mohla pomýliť)", () => {
    expect(f("import", { mena: "EUR", celkom: 100 }, { currency: "CZK", amount_total: 180 })).toBeNull();
  });
  it("rovnaká mena alebo iný zdroj → nič", () => {
    expect(f("import", { mena: "CZK", celkom: 10 }, { currency: "CZK", amount_total: 10 })).toBeNull();
    expect(f("nahratie", { mena: "EUR", celkom: 10 }, { currency: "CZK", amount_total: 10 })).toBeNull();
    expect(f("import", { mena: "EUR", celkom: 10 }, null)).toBeNull();
  });
});
