import { describe, expect, it } from "vitest";
import { ibanMaInaFirma } from "./tatrabanka.server";

function db(riadky: unknown[] | null, error: unknown = null) {
  const volania: Record<string, unknown[]> = {};
  const q: any = {
    from: (t: string) => ((volania.from = [t]), q),
    select: () => q,
    eq: (k: string, v: unknown) => ((volania.eq = [k, v]), q),
    neq: (k: string, v: unknown) => ((volania.neq = [k, v]), q),
    limit: async () => ({ data: riadky, error }),
  };
  return { q, volania };
}

describe("ibanMaInaFirma — účet inej firmy sa do firmy nepridá", () => {
  it("IBAN má iná firma → true (účet BÝVAJLEPŠIE v bager expres)", async () => {
    const { q, volania } = db([{ company_id: "byvaj" }]);
    expect(await ibanMaInaFirma(q, "bager", "sk42 0200 0000 0073 1129 1353")).toBe(true);
    expect(volania.eq).toEqual(["iban", "SK4202000000007311291353"]);
    expect(volania.neq).toEqual(["company_id", "bager"]);
  });
  it("IBAN nemá nikto iný → false", async () => {
    expect(await ibanMaInaFirma(db([]).q, "byvaj", "SK4202000000007311291353")).toBe(false);
  });
  it("bez IBAN-u (karta) → false bez dotazu", async () => {
    expect(await ibanMaInaFirma(db(null).q, "x", null)).toBe(false);
    expect(await ibanMaInaFirma(db(null).q, "x", "  ")).toBe(false);
  });
  it("chyba dotazu → false (účet sa pridá ako doteraz)", async () => {
    expect(await ibanMaInaFirma(db(null, { message: "x" }).q, "x", "SK42")).toBe(false);
  });
});
