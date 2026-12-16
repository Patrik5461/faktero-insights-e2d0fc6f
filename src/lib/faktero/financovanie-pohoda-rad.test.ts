import { describe, expect, it } from "vitest";
import {
  radPohodyJePlatny,
  radSplatky,
  rozvinRad,
  xmlSplatokDoPohody,
  type SplatkaPreExport,
  type ZmluvaPreExport,
} from "./financovanie-pohoda";

/** Číselný rad v Pohode po rokoch (Timotea, 16. 12. 2026). */

describe("rozvinRad — zástupný rok", () => {
  it("{RR} a {RRRR} nahradí rokom splatnosti", () => {
    expect(rozvinRad("{RR}ZAV", "2026-12-04")).toBe("26ZAV");
    expect(rozvinRad("{RR}ZAV", "2027-01-04")).toBe("27ZAV");
    expect(rozvinRad("ZAV{RRRR}", "2028-03-01")).toBe("ZAV2028");
    expect(rozvinRad("{rr}zav", "2029-03-01")).toBe("29zav");
  });

  it("rad bez zástupného roka ostáva, prázdny je prázdny", () => {
    expect(rozvinRad("ZavL", "2027-01-01")).toBe("ZavL");
    expect(rozvinRad("  ", "2027-01-01")).toBe("");
    expect(rozvinRad(null, "2027-01-01")).toBe("");
  });

  it("dĺžka radu sa kontroluje po dosadení roka", () => {
    expect(radPohodyJePlatny("{RRRR}ZAVAZ")).toBe(true); // 2026ZAVAZ = 9
    expect(radPohodyJePlatny("{RR}ZAVAZOKY")).toBe(true); // 26ZAVAZOKY = 10
    expect(radPohodyJePlatny("{RRRR}ZAVAZOK")).toBe(false); // 11
    expect(radPohodyJePlatny("")).toBe(true);
  });
});

describe("radSplatky — priorita", () => {
  it("rad splátky → rad kalendára so zástupným rokom → predvolený", () => {
    const zmluva = { pohoda_rad: "{RR}ZAV" };
    expect(radSplatky(zmluva, { due_date: "2027-02-01", pohoda_rad: "X27" })).toBe("X27");
    expect(radSplatky(zmluva, { due_date: "2027-02-01", pohoda_rad: null })).toBe("27ZAV");
    expect(radSplatky(zmluva, { due_date: "2026-12-01", pohoda_rad: "  " })).toBe("26ZAV");
    expect(radSplatky({ pohoda_rad: null }, { due_date: "2026-12-01" })).toBe("");
  });

  it("aj rad splátky môže mať zástupný rok", () => {
    expect(radSplatky({ pohoda_rad: "ZAV" }, { due_date: "2030-01-01", pohoda_rad: "{RR}OZ" })).toBe("30OZ");
  });
});

describe("export — rad podľa roka splatnosti", () => {
  const zmluva: ZmluvaPreExport = {
    id: "z1",
    kind: "uver",
    name: "Úver",
    contract_number: "675448-U",
    vat_rate: 0,
    pohoda_rad: "{RR}ZAV",
  };
  const splatka = (id: string, due_date: string, extra: Partial<SplatkaPreExport> = {}): SplatkaPreExport => ({
    id,
    number: 1,
    due_date,
    amount: 802.67,
    principal_part: 559.56,
    interest_part: 243.11,
    vat_amount: 0,
    ...extra,
  });

  it("splátky cez dva roky idú do dvoch radov, vlastný rad splátky vyhráva", () => {
    const r = xmlSplatokDoPohody({
      zmluva,
      splatky: [
        splatka("a", "2026-12-01"),
        splatka("b", "2027-01-01"),
        splatka("c", "2027-02-01", { pohoda_rad: "VLAST" }),
      ],
    });
    expect(r.xml).toContain("<inv:number><typ:ids>26ZAV</typ:ids></inv:number>");
    expect(r.xml).toContain("<inv:number><typ:ids>27ZAV</typ:ids></inv:number>");
    expect(r.xml).toContain("<inv:number><typ:ids>VLAST</typ:ids></inv:number>");
    expect(r.xml).not.toContain("{RR}");
  });
});
