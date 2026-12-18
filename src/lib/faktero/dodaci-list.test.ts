import { describe, it, expect } from "vitest";
import {
  cestaPdfDodaciehoListu,
  hlavickaPdfDodaciehoListu,
  nazovSuboruDodaciehoListu,
  overVyberDodaciehoListu,
  polozkyNaDodaciList,
  stavVydania,
  zostavaRezervovat,
  zostavaVydat,
} from "./dodaci-list";

describe("zostavaVydat / zostavaRezervovat", () => {
  it("vydať ostáva objednané − vydané, nikdy záporné", () => {
    expect(zostavaVydat({ quantity: 10, delivered_quantity: 3 })).toBe(7);
    expect(zostavaVydat({ quantity: 10, delivered_quantity: 12 })).toBe(0);
    expect(zostavaVydat({ quantity: "2.5", delivered_quantity: null })).toBe(2.5);
  });
  it("rezervácia = objednané − max(vyfakturované, vydané) — scenáre z databázy", () => {
    expect(zostavaRezervovat({ quantity: 10 })).toBe(10);
    expect(zostavaRezervovat({ quantity: 10, invoiced_quantity: 4 })).toBe(6);
    expect(zostavaRezervovat({ quantity: 10, delivered_quantity: 3 })).toBe(7);
    // faktúra 10 ks po dodacom liste 3 ks: vydané 10, vyfakturované 10
    expect(zostavaRezervovat({ quantity: 10, invoiced_quantity: 10, delivered_quantity: 10 })).toBe(0);
    // vyfakturované bez výdaja (faktúra ešte len vystavená) — rezervácia aj tak klesne
    expect(zostavaRezervovat({ quantity: 10, invoiced_quantity: 6, delivered_quantity: 3 })).toBe(4);
  });
});

describe("stavVydania", () => {
  it("nevydané, čiastočne, vydané", () => {
    expect(stavVydania([{ quantity: 10, delivered_quantity: 0 }])).toBe("nevydane");
    expect(stavVydania([{ quantity: 10, delivered_quantity: 3 }])).toBe("ciastocne");
    expect(
      stavVydania([
        { quantity: 10, delivered_quantity: 10 },
        { quantity: 1, delivered_quantity: 0 },
      ]),
    ).toBe("ciastocne");
    expect(stavVydania([{ quantity: 10, delivered_quantity: 10 }])).toBe("vydane");
    expect(stavVydania([])).toBe("nevydane");
  });
});

describe("polozkyNaDodaciList", () => {
  it("predvolene zvyšok nevydaného, vydané položky vynechá", () => {
    const r = polozkyNaDodaciList([
      { id: "a", name: "Skrutka", unit: "ks", quantity: 10, delivered_quantity: 3 },
      { id: "b", name: "Hotové", unit: "m", quantity: 2, delivered_quantity: 2 },
      { id: "c", name: "Bez jednotky", quantity: 1 },
    ]);
    expect(r).toEqual([
      { sales_order_item_id: "a", name: "Skrutka", unit: "ks", zostava: 7, quantity: 7 },
      { sales_order_item_id: "c", name: "Bez jednotky", unit: "ks", zostava: 1, quantity: 1 },
    ]);
  });
});

describe("overVyberDodaciehoListu", () => {
  const z = (quantity: unknown) => [{ sales_order_item_id: "a", name: "Skrutka", zostava: 7, quantity }];
  it("pustí množstvo do zvyšku a nulové vynechá", () => {
    expect(
      overVyberDodaciehoListu([...z(3), { sales_order_item_id: "b", name: "X", zostava: 2, quantity: 0 }]),
    ).toEqual({ polozky: [{ sales_order_item_id: "a", quantity: 3 }] });
  });
  it("viac než zvyšok, záporné alebo nič odmietne", () => {
    expect(overVyberDodaciehoListu(z(8))).toMatchObject({ chyba: expect.any(String), nazov: "Skrutka" });
    expect(overVyberDodaciehoListu(z(-1))).toMatchObject({ chyba: expect.any(String) });
    expect(overVyberDodaciehoListu(z(0))).toMatchObject({ chyba: expect.any(String) });
  });
});

describe("hlavičkaPdfDodaciehoListu", () => {
  it("nadpis, číslo, dátum dodania a objednávka; mena len s cenami", () => {
    const h = hlavickaPdfDodaciehoListu(
      { delivery_note_number: "DL20260001", issue_date: "2026-12-18" },
      { order_number: "OP20260003", customer_order_number: "PO-77", currency: "EUR" },
      { country: "SK" },
      "sk",
      false,
    );
    expect(h.documentLabel).toBe("DODACÍ LIST");
    expect(h.numberLabel).toContain("DL20260001");
    expect(h.metaOverride.map((m) => m[0])).toEqual(["Dátum dodania", "Objednávka", "Vaša objednávka"]);
    const s = hlavickaPdfDodaciehoListu({ delivery_note_number: "DL1" }, { currency: "CZK" }, { country: "SK" }, "de", true);
    expect(s.documentLabel).toBe("LIEFERSCHEIN");
    expect(s.metaOverride.at(-1)?.[1]).toBe("CZK");
  });
  it("súbor a cesta", () => {
    expect(nazovSuboruDodaciehoListu("DL 2026/1")).toBe("DL_2026_1.pdf");
    expect(cestaPdfDodaciehoListu("f", "d")).toBe("f/delivery-notes/d.pdf");
  });
});

import { polozkySDodacimListom, tabulkaChyba } from "./dodaci-list";
describe("odstránenie položky s dodacím listom (aj stornovaným)", () => {
  const polozky = [
    { id: "a", name: "Skrutka" },
    { id: "b", name: "Montáž" },
  ];
  it("vráti názvy odstraňovaných položiek, na ktoré ukazuje dodací list", () => {
    expect(polozkySDodacimListom(["a", "b"], [{ sales_order_item_id: "b" }, { sales_order_item_id: "b" }], polozky)).toEqual([
      "Montáž",
    ]);
  });
  it("bez odkazov nič", () => {
    expect(polozkySDodacimListom(["a"], [], polozky)).toEqual([]);
    expect(polozkySDodacimListom([], [{ sales_order_item_id: "a" }], polozky)).toEqual([]);
  });
  it("chýbajúca tabuľka pred migráciou sa rozpozná", () => {
    expect(tabulkaChyba({ code: "PGRST205" })).toBe(true);
    expect(tabulkaChyba({ code: "42P01" })).toBe(true);
    expect(tabulkaChyba({ code: "23503", message: "violates foreign key" })).toBe(false);
  });
});
