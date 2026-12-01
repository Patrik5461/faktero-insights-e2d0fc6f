import { describe, expect, it } from "vitest";
import { jeVlastnyDodavatel } from "./vlastny-doklad";
import { varovaniaPrijatejPredExportom } from "./export-varovania";

const firma = { ico: "56840438", dic: "2122463651", ic_dph: "SK2122463651", name: "BÝVAJLEPŠIE s. r. o." };

describe("vlastný doklad medzi prijatými (FAK-673)", () => {
  it("spozná firmu podľa IČO, DIČ aj IČ DPH (s medzerami a bez SK)", () => {
    expect(jeVlastnyDodavatel({ ico: "56 840 438" }, firma)).toBe(true);
    expect(jeVlastnyDodavatel({ dic: "2122463651" }, firma)).toBe(true);
    expect(jeVlastnyDodavatel({ ic_dph: "sk 2122463651" }, firma)).toBe(true);
    expect(jeVlastnyDodavatel({ ic_dph: "2122463651" }, { ic_dph: "SK2122463651" })).toBe(true);
  });
  it("cudzí dodávateľ ani prázdne údaje nie sú vlastná firma", () => {
    expect(jeVlastnyDodavatel({ ico: "53297474", dic: "2121372693" }, firma)).toBe(false);
    expect(jeVlastnyDodavatel({ ico: "", dic: "" }, firma)).toBe(false);
    expect(jeVlastnyDodavatel({ ico: "56840438" }, { ico: "" })).toBe(false);
    expect(jeVlastnyDodavatel(null, firma)).toBe(false);
  });
  it("pred exportom do Pohody upozorní na DDP nahratý medzi prijaté", () => {
    const p = {
      type: "advance_payment",
      invoice_number: "DDP20260003",
      supplier_name: "BÝVAJLEPŠIE s. r. o.",
      supplier_ico: "56840438",
      amount_without_vat: 38235.77,
      vat_amount: 8794.23,
      vat_breakdown: [{ sadzba: 23, zaklad: 38235.77, dph: 8794.23 }],
      pohoda_predkontacia: "324000 324000",
      zauctovane_at: "2026-12-01",
    };
    const v = varovaniaPrijatejPredExportom(p, firma);
    expect(v).toHaveLength(1);
    expect(v[0]).toContain("dodávateľom je vaša vlastná firma");
    expect(varovaniaPrijatejPredExportom({ ...p, supplier_ico: "53297474" }, firma)).toEqual([]);
  });
});
