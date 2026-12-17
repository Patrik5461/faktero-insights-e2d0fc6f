import { describe, expect, it } from "vitest";
import {
  cenaNaSklad,
  fakturovanePodlaPolozky,
  koeficientZlavyDokladu,
  planNaskladnenia,
  polozkyPrijatejZObjednavky,
  prijemNadObjednane,
  rozdielneCeny,
  sumyPrijatejZPoloziek,
} from "./prijata-z-objednavky";

const PO = "po-1";
const polozka = (id: string, quantity: number, received_quantity = 0, extra: any = {}) => ({
  id,
  stock_item_id: `karta-${id}`,
  name: `Tovar ${id}`,
  unit: "ks",
  quantity,
  received_quantity,
  unit_price: 10,
  vat_rate: 23,
  ...extra,
});
const riadokFaktury = (poItem: string, quantity: number, extra: any = {}) => ({
  name: `Tovar ${poItem}`,
  quantity,
  unit: "ks",
  unit_price: 10,
  vat_rate: 23,
  stock_item_id: `karta-${poItem}`,
  purchase_order_id: PO,
  purchase_order_item_id: poItem,
  ...extra,
});

describe("fakturovanePodlaPolozky", () => {
  const faktury = [
    { id: "a", status: "received", items: [riadokFaktury("x", 3), riadokFaktury("y", 1)] },
    { id: "b", status: "draft", items: [riadokFaktury("x", 2)] },
    { id: "c", status: "cancelled", items: [riadokFaktury("x", 100)] },
    { id: "d", status: "paid", deleted_at: "2026-12-01", items: [riadokFaktury("x", 100)] },
    { id: "e", status: "received", items: null },
  ];

  it("zrušené a zmazané sa nerátajú, koncept len na požiadanie", () => {
    expect(fakturovanePodlaPolozky(faktury).get("x")).toBe(3);
    expect(fakturovanePodlaPolozky(faktury, { ajKoncepty: true }).get("x")).toBe(5);
    expect(fakturovanePodlaPolozky(faktury).get("y")).toBe(1);
  });

  it("vynechá samu seba", () => {
    expect(fakturovanePodlaPolozky(faktury, { vynechatId: "a" }).get("x")).toBeUndefined();
  });
});

describe("polozkyPrijatejZObjednavky", () => {
  it("predvyplní, čo ešte nikto nevyfakturoval", () => {
    const p = polozkyPrijatejZObjednavky(
      PO,
      [polozka("x", 10, 4), polozka("y", 5, 5)],
      new Map([["y", 5]]),
    );
    expect(p).toHaveLength(1);
    expect(p[0]).toMatchObject({
      quantity: 10,
      unit_price: 10,
      total: 100,
      vat: 23,
      stock_item_id: "karta-x",
      purchase_order_id: PO,
      purchase_order_item_id: "x",
    });
  });

  it("dodané nad objednané sa fakturuje celé", () => {
    const p = polozkyPrijatejZObjednavky(PO, [polozka("x", 10, 12)], new Map([["x", 10]]));
    expect(p[0].quantity).toBe(2);
  });

  it("všetko vyfakturované = žiadne položky", () => {
    expect(polozkyPrijatejZObjednavky(PO, [polozka("x", 10)], new Map([["x", 10]]))).toEqual([]);
  });
});

describe("sumyPrijatejZPoloziek", () => {
  it("DPH zo základu po sadzbách", () => {
    const s = sumyPrijatejZPoloziek([
      { total: 10.01, vat_rate: 23 },
      { total: 10.01, vat_rate: 23 },
      { total: 50, vat_rate: 5 },
    ]);
    expect(s.vat_breakdown).toEqual([
      { sadzba: 23, zaklad: 20.02, dph: 4.6 },
      { sadzba: 5, zaklad: 50, dph: 2.5 },
    ]);
    expect(s).toMatchObject({ amount_without_vat: 70.02, vat_amount: 7.1, amount_total: 77.12 });
  });
});

describe("planNaskladnenia — ochrana proti dvojitému naskladneniu", () => {
  const plan = (items: any[], prijate: Record<string, number>, ini: Record<string, number> = {}) =>
    planNaskladnenia({
      items,
      prijatePodlaPolozky: new Map(Object.entries(prijate)),
      fakturovaneInymi: new Map(Object.entries(ini)),
    });

  it("tovar už prišiel príjemkou — faktúra nenaskladní nič", () => {
    const p = plan([riadokFaktury("x", 10)], { x: 10 });
    expect(p[0]).toMatchObject({ na_fakture: 10, pokryte_prijemkou: 10, naskladnit: 0 });
  });

  it("časť prišla príjemkou — naskladní sa len zvyšok", () => {
    const p = plan([riadokFaktury("x", 10)], { x: 4 });
    expect(p[0]).toMatchObject({ pokryte_prijemkou: 4, naskladnit: 6 });
  });

  it("príjemka pokryla prvú faktúru — druhá naskladní svoje", () => {
    // Objednané 10, príjemkou prišlo 5 a tie vyúčtovala faktúra A.
    const p = plan([riadokFaktury("x", 5)], { x: 5 }, { x: 5 });
    expect(p[0]).toMatchObject({ pokryte_prijemkou: 0, naskladnit: 5 });
  });

  it("dve faktúry bez príjemky — každá naskladní svoje a spolu nie viac", () => {
    // A naskladní 5 → received 5; B vidí A ako inú faktúru.
    const a = plan([riadokFaktury("x", 5)], { x: 0 }, { x: 5 });
    expect(a[0].naskladnit).toBe(5);
    const b = plan([riadokFaktury("x", 5)], { x: 5 }, { x: 5 });
    expect(b[0].naskladnit).toBe(5);
  });

  it("príjemka po naskladnení faktúry nič nezdvojí (received sa zvýšil)", () => {
    const p = plan([riadokFaktury("x", 5)], { x: 10 }, { x: 5 });
    expect(p[0].naskladnit).toBe(0);
  });

  it("tá istá položka dvakrát na jednej faktúre", () => {
    const p = plan([riadokFaktury("x", 3), riadokFaktury("x", 3)], { x: 4 });
    expect(p.map((r) => r.naskladnit)).toEqual([0, 2]);
  });

  it("položka bez objednávky sa naskladní celá, bez karty a dobropis vôbec", () => {
    const p = plan(
      [
        { name: "voľná", quantity: 2, unit_price: 3, stock_item_id: "k" },
        { name: "služba", quantity: 1, unit_price: 50 },
        { name: "vrátené", quantity: -1, unit_price: 3, stock_item_id: "k" },
      ],
      {},
    );
    expect(p).toHaveLength(1);
    expect(p[0]).toMatchObject({ index: 0, naskladnit: 2, purchase_order_item_id: null });
  });

  it("odkaz na neznámu položku objednávky (cudzia/zmazaná) nič nepokrýva", () => {
    const p = plan([riadokFaktury("z", 2)], {});
    expect(p[0].naskladnit).toBe(2);
  });
});

describe("cena na sklad", () => {
  it("zľava riadku, zľava na doklad a DPH bez odpočtu", () => {
    expect(cenaNaSklad({ unit_price: 10, discount_percent: 10 })).toBe(9);
    expect(cenaNaSklad({ unit_price: 10 }, { koeficientZlavy: 0.5 })).toBe(5);
    expect(cenaNaSklad({ unit_price: 10, vat_rate: 23 }, { sDph: true })).toBe(12.3);
  });

  it("koeficient zľavy na doklad", () => {
    expect(koeficientZlavyDokladu([{ quantity: 2, unit_price: 50 }], 10)).toBe(0.9);
    expect(koeficientZlavyDokladu([{ quantity: 2, unit_price: 50 }], 0)).toBe(1);
    expect(koeficientZlavyDokladu([], 10)).toBe(1);
  });

  it("rozdiel ceny oproti príjemke len pri pokrytej časti a rovnakej mene", () => {
    const p = planNaskladnenia({
      items: [riadokFaktury("x", 10, { unit_price: 11 }), riadokFaktury("y", 1)],
      prijatePodlaPolozky: new Map([
        ["x", 10],
        ["y", 0],
      ]),
      cenaObjednavky: new Map([
        ["x", 10],
        ["y", 7],
      ]),
      fakturovaneInymi: new Map(),
    });
    expect(rozdielneCeny(p, true).map((r) => r.purchase_order_item_id)).toEqual(["x"]);
    expect(rozdielneCeny(p, false)).toEqual([]);
  });
});

describe("prijemNadObjednane", () => {
  it("nájde riadky nad zvyšok", () => {
    const r = prijemNadObjednane(
      [
        { id: "a", name: "A", quantity: 10, received_quantity: 4 },
        { id: "b", name: "B", quantity: 5, received_quantity: 0 },
      ],
      [
        { item_id: "a", quantity: 8 },
        { item_id: "b", quantity: 5 },
      ],
    );
    expect(r).toEqual([{ item_id: "a", name: "A", zostava: 6, prijat: 8, navyse: 2 }]);
  });
});
