import { describe, it, expect } from "vitest";
import { kurzTrebaPrepocitat, potrebujeKurz, stlpceKurzu, udajeNaKurz } from "./kurz-dokladu";
import { blocekNaUctovanie } from "./zauctovanie-export";

describe("kurz pri importe dokladu v cudzej mene", () => {
  it("česká firma s faktúrou v EUR kurz potrebuje, v CZK nie", () => {
    const f = { currency: "EUR", issue_date: "2026-09-10", delivery_date: "2026-09-08" };
    expect(potrebujeKurz("invoices", f, "CZ")).toBe(true);
    expect(potrebujeKurz("invoices", { ...f, currency: "CZK" }, "CZ")).toBe(false);
    // Doklad, ktorý kurz už má, sa neprepisuje.
    expect(potrebujeKurz("invoices", { ...f, exchange_rate: 24.3 }, "CZ")).toBe(false);
    // Bez dátumu sa kurz nedá vybrať.
    expect(potrebujeKurz("invoices", { currency: "EUR" }, "CZ")).toBe(false);
  });

  it("deň kurzu je dodanie, pri bločku deň nákupu", () => {
    expect(
      udajeNaKurz("purchase_invoices", { delivery_date: "2026-09-08", issue_date: "2026-09-10" })
        .datum,
    ).toBe("2026-09-08");
    expect(udajeNaKurz("expense_documents", { issue_date: "2026-09-10" }).datum).toBe("2026-09-10");
  });

  it("faktúra CZ firmy: kurz ČNB násobí (CZK za 1 EUR)", () => {
    const s = stlpceKurzu(
      "invoices",
      { currency: "EUR", subtotal: 100, vat_total: 21, total: 121 },
      { kurz: 24.3, den: "2026-09-08", zdroj: "cnb" },
      "CZ",
    );
    expect(s).toEqual({
      exchange_rate: 24.3,
      exchange_rate_date: "2026-09-08",
      exchange_rate_source: "cnb",
      subtotal_eur: 2430,
      vat_total_eur: 510.3,
      total_eur: 2940.3,
    });
  });

  it("prijatá SK firmy: kurz ECB delí (X za 1 EUR)", () => {
    const s = stlpceKurzu(
      "purchase_invoices",
      { currency: "CZK", amount_without_vat: 2500, vat_amount: 525, amount_total: 3025 },
      { kurz: 25, den: "2026-09-07", zdroj: "ecb" },
      "SK",
    );
    expect(s).toEqual({
      exchange_rate: 25,
      exchange_rate_source: "ecb",
      amount_without_vat_eur: 100,
      vat_amount_eur: 21,
    });
  });

  it("bloček nesie kurz a export ho prevezme", () => {
    const s = stlpceKurzu(
      "expense_documents",
      { currency: "CZK", total_amount: 121 },
      { kurz: 25, den: "2026-09-04", zdroj: "ecb" },
      "SK",
    );
    expect(s).toEqual({
      exchange_rate: 25,
      exchange_rate_date: "2026-09-04",
      exchange_rate_source: "ecb",
    });
    const d = blocekNaUctovanie(
      {
        id: "b1",
        issue_date: "2026-09-05",
        currency: "CZK",
        total_amount: 121,
        vat_breakdown: [{ sadzba: 21, zaklad: 100, dph: 21 }],
        ...s,
      },
      {} as any,
    );
    expect(d.kurz).toBe(25);
    expect(
      blocekNaUctovanie({ id: "b2", issue_date: "2026-09-05", total_amount: 1 }, {} as any).kurz,
    ).toBeNull();
  });
});

describe("kurz po úprave bločku", () => {
  const blocek = { currency: "EUR", issue_date: "2026-10-15", exchange_rate: null };
  it("zmena meny alebo dňa nákupu kurz prepočíta", () => {
    expect(kurzTrebaPrepocitat(blocek, { currency: "USD" })).toBe(true);
    expect(
      kurzTrebaPrepocitat(
        { ...blocek, currency: "CZK", exchange_rate: 24.357 },
        { issue_date: "2026-10-20" },
      ),
    ).toBe(true);
    // Späť na euro — starý kurz treba zmazať.
    expect(
      kurzTrebaPrepocitat(
        { ...blocek, currency: "CZK", exchange_rate: 24.357 },
        { currency: "EUR" },
      ),
    ).toBe(true);
  });
  it("úprava bez zmeny meny a dňa kurz nechá", () => {
    expect(
      kurzTrebaPrepocitat(blocek, { currency: "eur ", issue_date: "2026-10-15", note: "x" }),
    ).toBe(false);
    expect(kurzTrebaPrepocitat(blocek, { supplier_name: "Albert" })).toBe(false);
  });
  it("kurz zadaný v tej istej úprave má prednosť", () => {
    expect(kurzTrebaPrepocitat(blocek, { currency: "USD", exchange_rate: 1.1 })).toBe(false);
  });
});

import {
  denKurzuFaktury,
  kurzPoOprave,
  vycistenieKurzuFaktury,
  zmenyKurzuFaktury,
} from "./kurz-dokladu";

describe("kurz vystavenej faktúry po oprave (prepocitajFakturuFn)", () => {
  const ulozeny = { exchange_rate: 1.05, exchange_rate_date: "2026-11-09", exchange_rate_source: "ecb" };

  it("rovnaký deň kurzu → ostáva kurz z vystavenia", () => {
    expect(kurzPoOprave(ulozeny, { kurz: 1.07, den: "2026-11-09", zdroj: "ecb" })).toEqual({
      kurz: 1.05,
      den: "2026-11-09",
      zdroj: "ecb",
    });
  });
  it("iný deň dodania → nový kurz; ECB nedostupná → uložený", () => {
    const cerstvy = { kurz: 1.08, den: "2026-11-20", zdroj: "ecb" as const };
    expect(kurzPoOprave(ulozeny, cerstvy)).toEqual(cerstvy);
    expect(kurzPoOprave(ulozeny, null)?.kurz).toBe(1.05);
  });
  it("kurz z importu bez dňa sa nemení, predbežný sa nahradí", () => {
    const cerstvy = { kurz: 1.08, den: "2026-11-20", zdroj: "ecb" as const };
    expect(kurzPoOprave({ exchange_rate: 1.05 }, cerstvy)?.kurz).toBe(1.05);
    expect(
      kurzPoOprave({ ...ulozeny, exchange_rate_source: "ecb_predbezne" }, cerstvy)?.kurz,
    ).toBe(1.08);
  });
  it("dátumy faktúry bez zmeny → uložený kurz, aj keď čerstvý vyšiel k inému dňu", () => {
    // ECB kurz k dňu dodania pri vystavení ešte nemala, teraz áno — deň dodania je ten istý.
    const cerstvy = { kurz: 1.07, den: "2026-11-10", zdroj: "ecb" as const };
    expect(kurzPoOprave(ulozeny, cerstvy, false)).toEqual({
      kurz: 1.05,
      den: "2026-11-09",
      zdroj: "ecb",
    });
    // Zmenený deň dodania → nový kurz, aj keby vyšiel k rovnakému dňu.
    const tenIstyDen = { kurz: 1.07, den: "2026-11-09", zdroj: "ecb" as const };
    expect(kurzPoOprave(ulozeny, tenIstyDen, true)).toEqual(tenIstyDen);
    // Kurz z importu bez dňa sa pri zmene dňa nahradí, bez zmeny ostane.
    expect(kurzPoOprave({ exchange_rate: 1.05 }, cerstvy, true)?.kurz).toBe(1.07);
    expect(kurzPoOprave({ exchange_rate: 1.05 }, cerstvy, false)?.kurz).toBe(1.05);
    // Predbežný sa nahradí vždy.
    expect(
      kurzPoOprave({ ...ulozeny, exchange_rate_source: "ecb_predbezne" }, cerstvy, false)?.kurz,
    ).toBe(1.07);
  });
  it("deň kurzu faktúry: dodanie, inak vystavenie", () => {
    expect(denKurzuFaktury({ delivery_date: "2026-11-09", issue_date: "2026-11-12" })).toBe("2026-11-09");
    expect(denKurzuFaktury({ delivery_date: null, issue_date: "2026-11-12" })).toBe("2026-11-12");
  });
  it("faktúra bez kurzu (nová) dostane čerstvý", () => {
    const cerstvy = { kurz: 1.08, den: "2026-11-20", zdroj: "ecb" as const };
    expect(kurzPoOprave({}, cerstvy)).toEqual(cerstvy);
  });

  it("po oprave súm sa zapíšu len zmenené *_eur", () => {
    const f = {
      currency: "USD",
      subtotal: 210,
      vat_total: 48.3,
      total: 258.3,
      ...ulozeny,
      subtotal_eur: 100,
      vat_total_eur: 23,
      total_eur: 123,
    };
    const z = zmenyKurzuFaktury(f, { kurz: 1.05, den: "2026-11-09", zdroj: "ecb" }, "SK");
    expect(z).toEqual({ subtotal_eur: 200, vat_total_eur: 46, total_eur: 246 });
    // Nič sa nezmenilo → prázdny zápis (zámok obdobia ani história sa nespustia).
    const rovnake = { ...f, subtotal_eur: 200, vat_total_eur: 46, total_eur: 246 };
    expect(zmenyKurzuFaktury(rovnake, { kurz: 1.05, den: "2026-11-09", zdroj: "ecb" }, "SK")).toEqual({});
  });
  it("CZ firma násobí kurzom ČNB", () => {
    const f = { currency: "EUR", subtotal: 100, vat_total: 21, total: 121 };
    expect(zmenyKurzuFaktury(f, { kurz: 24.3, den: "2026-11-09", zdroj: "cnb" }, "CZ")).toMatchObject({
      subtotal_eur: 2430,
      vat_total_eur: 510.3,
      total_eur: 2940.3,
    });
  });
  it("po zmene na domácu menu sa kurz a *_eur zmažú", () => {
    expect(vycistenieKurzuFaktury({ exchange_rate: 1.05, total_eur: 10, subtotal_eur: null })).toEqual({
      exchange_rate: null,
      total_eur: null,
    });
  });
});
