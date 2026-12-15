import { describe, expect, it } from "vitest";
import { jeZahranicnyDodavatel, kontrolaRozpisuUdajov } from "./nespracovane";

/* Timotea 15. 12. 2026: rakúsky bloček (20 % MwSt) účtovaný celý s 0 % — DPH sa neodpočítava. */
const zaklad = {
  kontrolaDph: { bezDph: 143.41, dph: 28.68 },
  rozpisPotvrdeny: false,
  datumDodania: "2026-10-30",
  datumVystavenia: "2026-10-30",
} as any;

describe("zahraničný bloček s 0 %", () => {
  it("rakúsky dodávateľ: celá suma s 0 % prejde", () => {
    const u = { ...zaklad, dodavatel: { icDph: "ATU71178325" }, rozpis: [{ sadzba: 0, zaklad: 172.09, dph: 0 }] };
    expect(kontrolaRozpisuUdajov(u, "SK").ok).toBe(true);
  });
  it("0 % so zlou sumou neprejde", () => {
    const u = { ...zaklad, dodavatel: { icDph: "ATU71178325" }, rozpis: [{ sadzba: 0, zaklad: 150, dph: 0 }] };
    expect(kontrolaRozpisuUdajov(u, "SK").ok).toBe(false);
  });
  it("slovenský dodávateľ s 0 % namiesto 20 % neprejde", () => {
    const u = { ...zaklad, dodavatel: { icDph: "SK2020123456", krajina: "SK" }, rozpis: [{ sadzba: 0, zaklad: 172.09, dph: 0 }] };
    expect(kontrolaRozpisuUdajov(u, "SK").ok).toBe(false);
  });
  it("rozpoznanie zahraničného dodávateľa", () => {
    expect(jeZahranicnyDodavatel({ icDph: "ATU1" }, "SK")).toBe(true);
    expect(jeZahranicnyDodavatel({ krajina: "HU" }, "SK")).toBe(true);
    expect(jeZahranicnyDodavatel({ icDph: "SK123", krajina: "SK" }, "SK")).toBe(false);
    expect(jeZahranicnyDodavatel({}, "SK")).toBe(false);
  });
});

describe("tuzemský doklad s 0 % bez dôvodu", () => {
  it("prejde, keď aj doklad uvádza nulovú DPH", () => {
    const v = kontrolaRozpisuUdajov(
      {
        rozpis: [{ sadzba: 0, zaklad: 200, dph: 0 }],
        datumDodania: "2026-11-05",
        dodavatel: { krajina: "SK", icDph: "SK2020000000" },
      } as any,
      "SK",
    );
    expect(v.ok).toBe(true);
  });
  it("neprejde, keď doklad uvádza nenulovú DPH", () => {
    const v = kontrolaRozpisuUdajov(
      {
        rozpis: [{ sadzba: 0, zaklad: 200, dph: 0 }],
        kontrolaDph: { bezDph: 200, dph: 46, dovod: "" },
        datumDodania: "2026-11-05",
        dodavatel: { krajina: "SK" },
      } as any,
      "SK",
    );
    expect(v.ok).toBe(false);
  });
});

import { kontrolaSadziebPrijatej } from "./rozpis-dph-kontrola";
describe("prijatá faktúra s 0 % bez dôvodu", () => {
  it("sa uloží (GoDaddy, Eterno)", () => {
    const { kontrola } = kontrolaSadziebPrijatej(
      {
        vat_breakdown: [{ sadzba: 0, zaklad: 27.26, dph: 0 }],
        amount_without_vat: 27.26,
        vat_amount: 0,
        amount_total: 27.26,
        issue_date: "2026-12-01",
        supplier_ic_dph: "EU372022452",
        type: "regular",
      },
      "SK",
    );
    expect(kontrola.ok).toBe(true);
  });
});
