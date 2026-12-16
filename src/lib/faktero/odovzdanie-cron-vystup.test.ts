import { describe, expect, it, vi } from "vitest";

/*
  Mesačné odovzdanie účtovníkovi je odoslanie (16. 12. 2026): firmu bez
  predplatného cron potichu preskočí — nič nezostaví, neodošle ani neoznačí —
  a ostatné firmy spracuje ďalej.
*/
const firmy = [
  { id: "aktivna", name: "Aktívna s.r.o.", uctovnik_email: "a@x.sk" },
  { id: "bez", name: "Bez predplatného s.r.o.", uctovnik_email: "b@x.sk" },
];
vi.mock("@/integrations/supabase/client.server", () => {
  const q: any = {
    select: () => q,
    eq: () => q,
    not: () => q,
    is: () => q,
    in: () => q,
    order: () => q,
    range: async () => ({ data: [], error: null }),
    then: (ok: any) => Promise.resolve({ data: firmy, error: null }).then(ok),
  };
  return { supabaseAdmin: { from: () => q } };
});
vi.mock("./active-check.server", () => ({
  jeOdoslaniePovolene: async (id: string) => id !== "bez",
}));
const zostavBalik = vi.fn(async () => ({
  balik: { fakturyIds: [], pocetFaktur: 1, pocetDokladov: 0, pocetPokladnicnych: 0 },
  company: {},
}));
const posliBalikMailom = vi.fn(async () => undefined);
const oznacOdovzdane = vi.fn(async () => "job");
vi.mock("./odovzdanie.server", () => ({
  zostavBalik,
  posliBalikMailom,
  oznacOdovzdane,
  STROP_PRILOH_MAILOM: 1,
}));
vi.mock("./strankovanie", () => ({ riadkyPreIds: async () => [] }));

describe("mesačné odovzdanie bez predplatného", () => {
  it("firmu bez predplatného preskočí, ostatné pošle", async () => {
    const { runMesacneOdovzdanie } = await import("./odovzdanie-cron.server");
    const r = await runMesacneOdovzdanie({ mesiac: "2026-11" });
    expect(r.bezPredplatneho).toBe(1);
    expect(r.odoslanych).toBe(1);
    expect(r.chyb).toBe(0);
    expect(zostavBalik).toHaveBeenCalledTimes(1);
    expect((zostavBalik.mock.calls[0] as any[])[1]).toMatchObject({ companyId: "aktivna" });
    expect(posliBalikMailom).toHaveBeenCalledTimes(1);
    expect(oznacOdovzdane).toHaveBeenCalledTimes(1);
    expect(r.vysledky.find((v) => v.companyId === "bez")?.stav).toBe("bez-predplatneho");
  });
});
