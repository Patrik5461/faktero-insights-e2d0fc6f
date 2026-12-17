import { describe, it, expect } from "vitest";
import {
  kartyPodlaProduktu,
  planPoloziek,
  riadkyZalohyZObjednavky,
  zadanieZalohy,
} from "./objednavky-odberatel";

describe("kartyPodlaProduktu", () => {
  it("vezme nearchivovanú kartu pred archivovanou a najstaršiu z platných", () => {
    const m = kartyPodlaProduktu([
      { id: "arch", product_id: "p1", archived_at: "2026-01-01", created_at: "2025-01-01" },
      { id: "nova", product_id: "p1", archived_at: null, created_at: "2026-05-01" },
      { id: "stara", product_id: "p1", archived_at: null, created_at: "2026-02-01" },
      { id: "x", product_id: "p2", created_at: "2026-02-01" },
    ]);
    expect(m.get("p1")).toBe("stara");
    expect(m.get("p2")).toBe("x");
  });
  it("kartu bez produktu ignoruje", () => {
    expect(kartyPodlaProduktu([{ id: "a", product_id: null }]).size).toBe(0);
  });
});

describe("planPoloziek", () => {
  const ulozene = [
    { id: "a", name: "Skrutka", product_id: "p1", invoiced_quantity: 4 },
    { id: "b", name: "Montáž", product_id: null, invoiced_quantity: 0 },
  ];

  it("položku s id upraví na mieste — id ostáva, väzba z faktúr sa nestratí", () => {
    const plan = planPoloziek(ulozene, [
      { id: "a", name: "Skrutka M8", product_id: "p1" },
      { id: "b", name: "Montáž", product_id: null },
    ]);
    expect(plan.upravit.map((p) => [p.id, p.position, p.name])).toEqual([
      ["a", 0, "Skrutka M8"],
      ["b", 1, "Montáž"],
    ]);
    expect(plan.pridat).toEqual([]);
    expect(plan.zmazat).toEqual([]);
  });

  it("bez id spáruje podľa produktu a názvu (staršia karta formulára)", () => {
    const plan = planPoloziek(ulozene, [
      { name: "Montáž", product_id: null },
      { name: "Skrutka", product_id: "p1" },
    ]);
    expect(plan.upravit.map((p) => p.id)).toEqual(["b", "a"]);
  });

  it("novú položku pridá, nevyfakturovanú odstránenú zmaže", () => {
    const plan = planPoloziek(ulozene, [
      { id: "a", name: "Skrutka", product_id: "p1" },
      { name: "Doprava", product_id: null },
    ]);
    expect(plan.pridat.map((p) => [p.name, p.position])).toEqual([["Doprava", 1]]);
    expect(plan.zmazat).toEqual(["b"]);
    expect(plan.vyfakturovaneOdstranene).toEqual([]);
  });

  it("odstránenie vyfakturovanej položky nahlási", () => {
    const plan = planPoloziek(ulozene, [{ id: "b", name: "Montáž", product_id: null }]);
    expect(plan.vyfakturovaneOdstranene).toEqual(["Skrutka"]);
  });

  it("cudzie id (z inej objednávky) neprevezme — vloží novú položku bez id", () => {
    const plan = planPoloziek(ulozene, [
      { id: "cudzie", name: "Skrutka", product_id: "p1" },
      { id: "a", name: "Skrutka", product_id: "p1" },
      { id: "b", name: "Montáž", product_id: null },
    ]);
    expect(plan.pridat).toHaveLength(1);
    expect("id" in plan.pridat[0]).toBe(false);
  });
});

describe("zadanieZalohy", () => {
  it("percento so znakom %", () => {
    expect(zadanieZalohy("30 %")).toEqual({ percento: 30 });
    expect(zadanieZalohy("12,5%")).toEqual({ percento: 12.5 });
  });
  it("suma s desatinnou čiarkou", () => {
    expect(zadanieZalohy("500,50")).toEqual({ suma: 500.5 });
    expect(zadanieZalohy("1 000")).toEqual({ suma: 1000 });
  });
  it("neplatné, nulové a viac ako 100 % odmietne", () => {
    expect(zadanieZalohy("")).toBeNull();
    expect(zadanieZalohy("abc")).toBeNull();
    expect(zadanieZalohy("0")).toBeNull();
    expect(zadanieZalohy("-5")).toBeNull();
    expect(zadanieZalohy("150 %")).toBeNull();
  });
});

describe("riadkyZalohyZObjednavky", () => {
  const polozky = [
    { quantity: 10, invoiced_quantity: 0, unit_price: 100, vat_rate: 23 },
    { quantity: 2, invoiced_quantity: 1, unit_price: 50, vat_rate: 5 },
  ];

  it("percento zo základu, riadok na každú sadzbu, zo zostatku objednávky", () => {
    const r = riadkyZalohyZObjednavky(polozky, { percento: 30 }, "OBJ20260001");
    expect(r).toEqual([
      { name: "Záloha 30 % k objednávke OBJ20260001 (DPH 23 %)", quantity: 1, unit: "ks", unit_price: 300, vat_rate: 23 },
      { name: "Záloha 30 % k objednávke OBJ20260001 (DPH 5 %)", quantity: 1, unit: "ks", unit_price: 15, vat_rate: 5 },
    ]);
  });

  it("suma s DPH sa rozdelí v pomere sadzieb a súčet s DPH sedí", () => {
    const r = riadkyZalohyZObjednavky([{ quantity: 1, unit_price: 1000, vat_rate: 23 }], { suma: 500 }, "OBJ1");
    expect(r).toHaveLength(1);
    expect(r[0].name).toBe("Záloha k objednávke OBJ1");
    const zaklad = Math.round(r[0].unit_price * 100) / 100;
    const dph = Math.round(zaklad * 0.23 * 100) / 100;
    expect(zaklad + dph).toBeCloseTo(500, 2);
  });

  it("suma vyššia ako zostatok sa obmedzí na celý zostatok", () => {
    const r = riadkyZalohyZObjednavky([{ quantity: 1, unit_price: 100, vat_rate: 20 }], { suma: 9999 }, "X");
    expect(r[0].unit_price).toBe(100);
  });

  it("celá vyfakturovaná objednávka → žiadne riadky", () => {
    expect(
      riadkyZalohyZObjednavky([{ quantity: 2, invoiced_quantity: 2, unit_price: 10, vat_rate: 23 }], { percento: 50 }, "X"),
    ).toEqual([]);
  });

  it("vlastný text riadku (preklad)", () => {
    const r = riadkyZalohyZObjednavky([{ quantity: 1, unit_price: 10, vat_rate: 21 }], { percento: 50 }, "X", "Záloha 50 % k objednávce X");
    expect(r[0].name).toBe("Záloha 50 % k objednávce X");
  });
});
