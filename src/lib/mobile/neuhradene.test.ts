import { describe, expect, it } from "vitest";
import { nacitavaPrehlad, sucetPoMenach, type FakturaNaSucet } from "./neuhradene";
import { spocitajMesiac } from "./cisla-mesiaca";

const fa = (z: Partial<FakturaNaSucet>): FakturaNaSucet => ({
  type: "regular",
  status: "sent",
  currency: "EUR",
  total: 100,
  ...z,
});

describe("neuhradené na Prehľade appky", () => {
  it("CZ firma s faktúrou v EUR: súčet v CZK z prepočtu, pôvodná suma v eurách zvlášť (CINZIA)", () => {
    const f = fa({ total: 95916.8, total_eur: 2349002.43 });
    const s = sucetPoMenach([f], "CZK");
    expect(s.vDomacej).toBe(2349002.43);
    expect(s.cudzie).toEqual([{ mena: "EUR", suma: 95916.8 }]);
    expect(s.poMenach).toEqual([{ mena: "EUR", suma: 95916.8 }]);
  });

  it("zhoduje sa s Neuhradené v karte mesiaca (ten istý prepočet)", () => {
    const f = {
      type: "regular",
      status: "sent",
      currency: "EUR",
      total: 95916.8,
      subtotal: 85640,
      vat_total: 10276.8,
      total_eur: 2349002.43,
      subtotal_eur: 2097323.6,
      vat_total_eur: 251678.83,
    };
    const mesiac = spocitajMesiac({ faktury: [f], prijate: [], blocky: [], domaca: "CZK", platitelDph: true });
    expect(sucetPoMenach([f], "CZK").vDomacej).toBe(mesiac.neuhradene);
  });

  it("domáca a cudzia mena: domáca sa nesčíta s cudzou bez prepočtu", () => {
    const s = sucetPoMenach(
      [fa({ currency: "CZK", total: 1000 }), fa({ total: 100, total_eur: 2450 })],
      "CZK",
    );
    expect(s.vDomacej).toBe(3450);
    expect(s.poMenach).toEqual([
      { mena: "CZK", suma: 1000 },
      { mena: "EUR", suma: 100 },
    ]);
    expect(s.cudzie).toEqual([{ mena: "EUR", suma: 100 }]);
  });

  it("chýba prepočet (stará pamäť) → nič v domácej mene, len po menách", () => {
    const s = sucetPoMenach([fa({ currency: "CZK", total: 1000 }), fa({ total: 100 })], "CZK");
    expect(s.vDomacej).toBeNull();
    expect(s.poMenach).toEqual([
      { mena: "CZK", suma: 1000 },
      { mena: "EUR", suma: 100 },
    ]);
  });

  it("neznáma domáca mena → len po menách", () => {
    const s = sucetPoMenach([fa({ total: 100, total_eur: 2450 })], null);
    expect(s.vDomacej).toBeNull();
    expect(s.poMenach).toEqual([{ mena: "EUR", suma: 100 }]);
  });

  it("slovenská firma len v eurách: obyčajný súčet, nič cudzie", () => {
    const s = sucetPoMenach([fa({ total: 100 }), fa({ total: 23.45 })], "EUR");
    expect(s.vDomacej).toBe(123.45);
    expect(s.cudzie).toEqual([]);
  });

  it("koncept, storno a zálohová sa nepočítajú, prázdny zoznam je nula", () => {
    const s = sucetPoMenach(
      [fa({ status: "draft" }), fa({ status: "cancelled" }), fa({ type: "proforma" })],
      "EUR",
    );
    expect(s.vDomacej).toBe(0);
    expect(s.poMenach).toEqual([]);
  });
});

describe("Prehľad nečaká na domácu menu", () => {
  it("s faktúrami a dokladmi sa už nenačítava, aj keď domáca mena ešte nie je známa", () => {
    expect(nacitavaPrehlad({ faktury: [], doklady: [] })).toBe(false);
    expect(nacitavaPrehlad({ faktury: null, doklady: [] })).toBe(true);
    expect(nacitavaPrehlad({ faktury: [], doklady: null })).toBe(true);
    expect(nacitavaPrehlad({ faktury: [], doklady: [], bezSiete: { nezname: true } })).toBe(true);
  });
  it("bez domácej meny je súčet po menách, nie prepočet", () => {
    const s = sucetPoMenach(
      [fa({ currency: "EUR", total: 100 }), fa({ currency: "CZK", total: 2000 })],
      null,
    );
    expect(s.vDomacej).toBeNull();
    expect(s.poMenach).toEqual([
      { mena: "CZK", suma: 2000 },
      { mena: "EUR", suma: 100 },
    ]);
  });
});
