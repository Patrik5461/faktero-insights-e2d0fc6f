import { describe, expect, it } from "vitest";
import { prejdeFiltrom, stav, zostavaKUhrade } from "./VystaveneFaktury";
import { hlavickaMesiaca } from "@/lib/mobile/akcie-faktury-appky";
import { sucetMesiacaDokladov } from "./PrijateDoklady";

/*
  Zoznam faktúr v appke (test 30. 10. 2026): súčet mesiaca sčítaval všetko
  vrátane zálohových faktúr a daňových dokladov k platbe a dobropis svietil
  červeným „Po splatnosti". Prehľad pritom počítal podľa typu dokladu.
*/
const VCERA = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);

const f = (o: Record<string, unknown>) =>
  ({
    status: "issued",
    type: "regular",
    total: 100,
    currency: "EUR",
    due_date: VCERA,
    ...o,
  }) as any;

describe("súčet mesiaca v zozname faktúr", () => {
  it("záloha a doklad k platbe sa nepripočítajú, dobropis odpočíta", () => {
    const s = hlavickaMesiaca([
      f({ total: 123 }),
      f({ type: "proforma", total: 123 }),
      f({ type: "advance_payment", total: 123 }),
      f({ type: "credit_note", total: -23 }),
      f({ status: "cancelled", total: 50 }),
      f({ status: "draft", total: 70 }),
    ]);
    // „N ד = len sčítané (faktúra + dobropis), zvyšok „mimo súčtu“ (#18).
    expect(s).toEqual({ pocet: 2, spolu: 100, mena: "EUR", mimo: 4 });
  });

  it("rôzne meny sa nesčítajú, počet ostane", () => {
    expect(hlavickaMesiaca([f({}), f({ currency: "CZK" })])).toEqual({
      pocet: 2,
      spolu: null,
      mena: null,
      mimo: 0,
    });
  });

  it("mena zálohovej mimo súčtu súčet nerozbije", () => {
    expect(hlavickaMesiaca([f({}), f({ type: "proforma", currency: "CZK" })]).spolu).toBe(100);
  });
});

describe("dobropis v zozname", () => {
  it("nie je po splatnosti ani neuhradený", () => {
    const d = f({ type: "credit_note", total: -12.3 });
    expect(stav(d).kluc).toBe("faktury.stav.dobropis");
    expect(prejdeFiltrom(d, "neuhradene")).toBe(false);
    expect(prejdeFiltrom(d, "poSplatnosti")).toBe(false);
    expect(prejdeFiltrom(d, "vsetky")).toBe(true);
  });

  it("bežná faktúra po splatnosti ostáva po splatnosti", () => {
    expect(stav(f({})).kluc).toBe("faktury.stav.poSplatnosti");
    expect(prejdeFiltrom(f({}), "poSplatnosti")).toBe(true);
  });
});

/* Kontrola appky 18. 12. 2026 (#7, #18): typ dokladu v zozname. */
describe("zálohová a daňový doklad k platbe v zozname", () => {
  it("daňový doklad k platbe nie je pohľadávka — nie je po splatnosti ani neuhradený", () => {
    const d = f({ type: "advance_payment" });
    expect(stav(d).ton).not.toBe("cervena");
    expect(prejdeFiltrom(d, "neuhradene")).toBe(false);
    expect(prejdeFiltrom(d, "poSplatnosti")).toBe(false);
  });

  it("neuhradená zálohová ostáva v Neuhradených aj po splatnosti", () => {
    const z = f({ type: "proforma" });
    expect(prejdeFiltrom(z, "neuhradene")).toBe(true);
    expect(prejdeFiltrom(z, "poSplatnosti")).toBe(true);
    expect(prejdeFiltrom(f({ type: "proforma", status: "paid" }), "neuhradene")).toBe(false);
  });

  it("koncept a storno nie sú neuhradené", () => {
    expect(prejdeFiltrom(f({ status: "draft" }), "neuhradene")).toBe(false);
    expect(prejdeFiltrom(f({ status: "cancelled" }), "neuhradene")).toBe(false);
  });
});

describe("zostáva k úhrade v detaile (#8)", () => {
  it("berie číslo zo servera, inak odpočíta zálohu", () => {
    expect(zostavaKUhrade({ total: 100, zostava_uhradit: 40 })).toBe(40);
    expect(zostavaKUhrade({ total: 100, advance_amount: 30 })).toBe(70);
    expect(zostavaKUhrade({ total: 100 })).toBe(100);
  });
});

describe("súčet mesiaca prijatých dokladov (#6)", () => {
  it("jedna mena sa sčíta, viac mien nie", () => {
    expect(
      sucetMesiacaDokladov([
        { total_amount: 10.1, currency: "EUR" },
        { total_amount: "5.2", currency: null },
      ]),
    ).toEqual({ spolu: 15.3, mena: "EUR" });
    expect(
      sucetMesiacaDokladov([
        { total_amount: 10, currency: "EUR" },
        { total_amount: 250, currency: "CZK" },
      ]),
    ).toBeNull();
  });
});
