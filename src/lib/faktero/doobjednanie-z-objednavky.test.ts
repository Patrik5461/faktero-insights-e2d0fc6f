import { describe, expect, it } from "vitest";
import {
  navrhDoobjednaniaZObjednavky,
  type KartaNaDoobjednanie,
} from "./doobjednanie-z-objednavky";

const karta = (id: string, extra: Partial<KartaNaDoobjednanie> = {}): KartaNaDoobjednanie => ({
  stock_item_id: id,
  nazov: `Karta ${id}`,
  sku: id.toUpperCase(),
  unit: "ks",
  supplier_id: "dod-1",
  supplier_name: "Dodávateľ 1",
  purchase_price: 5,
  vat_rate: 23,
  on_hand: 0,
  reserved_total: 0,
  reserved_own: 0,
  incoming: 0,
  ...extra,
});

describe("navrhDoobjednaniaZObjednavky", () => {
  it("objedná, čo chýba: objednané − na sklade − na ceste", () => {
    const n = navrhDoobjednaniaZObjednavky(
      [{ stock_item_id: "a", quantity: 10, invoiced_quantity: 0 }],
      [karta("a", { on_hand: 3, incoming: 2 })],
    );
    expect(n).toHaveLength(1);
    expect(n[0].polozky[0]).toMatchObject({ treba: 10, disponibilne: 5, objednat: 5 });
  });

  it("vlastná rezervácia neuberá, cudzia áno", () => {
    const n = navrhDoobjednaniaZObjednavky(
      [{ stock_item_id: "a", quantity: 10, invoiced_quantity: 0 }],
      [karta("a", { on_hand: 10, reserved_total: 14, reserved_own: 10 })],
    );
    // Iným je rezervovaných 4 → disponibilné 6 → chýba 4.
    expect(n[0].polozky[0].objednat).toBe(4);
  });

  it("vyfakturované sa už nedodáva, dosť na sklade = nič", () => {
    expect(
      navrhDoobjednaniaZObjednavky(
        [{ stock_item_id: "a", quantity: 10, invoiced_quantity: 8 }],
        [karta("a", { on_hand: 2 })],
      ),
    ).toEqual([]);
  });

  it("záporné disponibilné neobjednáva viac, než objednávka potrebuje", () => {
    const n = navrhDoobjednaniaZObjednavky(
      [{ stock_item_id: "a", quantity: 3, invoiced_quantity: 0 }],
      [karta("a", { on_hand: 0, reserved_total: 50 })],
    );
    expect(n[0].polozky[0].objednat).toBe(3);
  });

  it("delí podľa dodávateľa, bez dodávateľa na koniec, rovnaká karta sa sčíta", () => {
    const n = navrhDoobjednaniaZObjednavky(
      [
        { stock_item_id: "a", quantity: 1, invoiced_quantity: 0 },
        { stock_item_id: "a", quantity: 2, invoiced_quantity: 0 },
        { stock_item_id: "b", quantity: 1, invoiced_quantity: 0 },
        { stock_item_id: "c", quantity: 1, invoiced_quantity: 0 },
        { stock_item_id: null, quantity: 5, invoiced_quantity: 0 },
      ],
      [
        karta("a", { supplier_id: "z", supplier_name: "Zeta" }),
        karta("b", { supplier_id: null, supplier_name: null }),
        karta("c", { supplier_id: "x", supplier_name: "Alfa" }),
      ],
    );
    expect(n.map((s) => s.supplier_name)).toEqual(["Alfa", "Zeta", null]);
    expect(n[1].polozky[0].objednat).toBe(3);
  });
});
