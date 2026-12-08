import { describe, expect, it } from "vitest";
import {
  ChybaKurzuSkladu,
  kurzPohybu,
  cenaVDomacej,
  normalizujMenu,
  popisKurzu,
  prepocitajCenuPolozky,
  pravidloKurzuSkladu,
  trebaPrepocetSkladu,
} from "./sklad-mena";

describe("sklad — dodací list v cudzej mene", () => {
  it("česká firma: EUR × kurz ČNB (CZK za 1 EUR)", () => {
    // CINZIA: 1 280 EUR pri kurze 24,39 = 31 219,20 CZK, nie 1 280 CZK.
    expect(cenaVDomacej(1280, 24.39, "CZ")).toBe(31219.2);
  });

  it("slovenská firma: CZK ÷ kurz ECB (CZK za 1 EUR)", () => {
    expect(cenaVDomacej(254, 25.4, "SK")).toBe(10);
  });

  it("jednotková cena drží 5 desatinných miest", () => {
    expect(cenaVDomacej(0.013, 24.39, "CZ")).toBe(0.31707);
  });

  it("výber kurzu podľa krajiny: CZ ČNB v deň dodania, SK ECB deň predtým", () => {
    expect(pravidloKurzuSkladu("CZ", "2026-12-08")).toEqual({
      krajina: "CZ",
      banka: "ČNB",
      hranica: "2026-12-08",
    });
    expect(pravidloKurzuSkladu("SK", "2026-12-08")).toEqual({
      krajina: "SK",
      banka: "ECB",
      hranica: "2026-12-07",
    });
    // Nemecká firma je v eurách ako slovenská.
    expect(pravidloKurzuSkladu("DE", "2026-12-01").banka).toBe("ECB");
  });

  it("rovnaká mena = bez prepočtu a bez stĺpcov cudzej meny", () => {
    expect(trebaPrepocetSkladu("CZK", "CZ")).toBe(false);
    expect(trebaPrepocetSkladu(null, "CZ")).toBe(false);
    expect(trebaPrepocetSkladu("EUR", "SK")).toBe(false);
    expect(trebaPrepocetSkladu("EUR", "CZ")).toBe(true);
    const p = prepocitajCenuPolozky(1280, "CZK", "CZ", null);
    expect(p).toEqual({
      unit_price: 1280,
      currency: null,
      unit_price_currency: null,
      exchange_rate: null,
      exchange_rate_date: null,
      exchange_rate_source: null,
    });
  });

  it("cudzia mena: prepočítaná cena + pôvodná cena a kurz", () => {
    const p = prepocitajCenuPolozky(12.5, "eur", "CZ", {
      kurz: 24.39,
      den: "2026-12-07",
      zdroj: "cnb",
    });
    expect(p).toEqual({
      unit_price: 304.875,
      currency: "EUR",
      unit_price_currency: 12.5,
      exchange_rate: 24.39,
      exchange_rate_date: "2026-12-07",
      exchange_rate_source: "cnb",
    });
  });

  it("položka bez ceny ostane bez ceny, ale s menou", () => {
    const p = prepocitajCenuPolozky(null, "EUR", "CZ", { kurz: 24.39, den: "2026-12-07", zdroj: "cnb" });
    expect(p.unit_price).toBeNull();
    expect(p.currency).toBe("EUR");
  });

  it("chýbajúci kurz = chyba, nie suma v nesprávnej mene", () => {
    expect(() => prepocitajCenuPolozky(1280, "EUR", "CZ", null)).toThrow(ChybaKurzuSkladu);
    expect(() =>
      prepocitajCenuPolozky(1280, "EUR", "CZ", { kurz: 0, den: "2026-12-07", zdroj: "cnb" }),
    ).toThrow(/nie je k dispozícii/);
  });

  it("mena z dokladu: symboly aj malé písmená", () => {
    expect(normalizujMenu("€")).toBe("EUR");
    expect(normalizujMenu("Kč")).toBe("CZK");
    expect(normalizujMenu(" usd ")).toBe("USD");
    expect(normalizujMenu("euro")).toBeNull();
    expect(normalizujMenu(null)).toBeNull();
  });

  it("popis kurzu v zápise banky: ČNB za 1 (100) jednotiek, ECB za 1 euro", () => {
    expect(popisKurzu("EUR", 24.39, "CZ")).toBe("1 EUR = 24,39 CZK");
    expect(popisKurzu("HUF", 0.06321, "CZ")).toBe("100 HUF = 6,321 CZK");
    expect(popisKurzu("CZK", 24.33, "SK")).toBe("1 EUR = 24,33 CZK");
    expect(popisKurzu("USD", 1.25, "SK")).toBe("1 EUR = 1,25 USD");
  });

  it("bublina pohybu: banka, deň a kurz; pohyb v mene firmy nič", () => {
    expect(
      kurzPohybu(
        {
          currency: "EUR",
          exchange_rate: 24.39,
          exchange_rate_date: "2026-12-07",
          exchange_rate_source: "cnb",
        },
        "CZ",
      ),
    ).toEqual({ banka: "ČNB", datum: "7. 12. 2026", kurz: "1 EUR = 24,39 CZK" });
    expect(kurzPohybu({ currency: null }, "CZ")).toBeNull();
  });
});
