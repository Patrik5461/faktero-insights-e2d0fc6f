import { describe, expect, it } from "vitest";
import { DOKLAD_NEDOSTUPNY, jeChybaVystupu, stavVystupu, VYSTUP_HLASKA } from "./vystup";

describe("stavVystupu", () => {
  it("kým sa nevie, odoslanie je povolené (tlačidlá neblikajú)", () => {
    expect(stavVystupu(undefined)).toEqual({ povoleny: true, dovod: undefined });
    expect(stavVystupu(null)).toEqual({ povoleny: true, dovod: undefined });
    expect(stavVystupu({})).toEqual({ povoleny: true, dovod: undefined });
  });
  it("aktívne predplatné → povolený bez dôvodu", () => {
    expect(stavVystupu({ povoleny: true })).toEqual({ povoleny: true, dovod: undefined });
  });
  it("skončené predplatné → vypnuté s jednotnou hláškou", () => {
    const s = stavVystupu({ povoleny: false });
    expect(s.povoleny).toBe(false);
    expect(s.dovod).toBe(VYSTUP_HLASKA);
  });
});

describe("jeChybaVystupu", () => {
  it("spozná chybu servera podľa kódu aj textu", () => {
    expect(jeChybaVystupu({ code: "plan_inactive" })).toBe(true);
    expect(jeChybaVystupu({ error: "plan_inactive" })).toBe(true);
    expect(jeChybaVystupu(new Error(VYSTUP_HLASKA))).toBe(true);
    expect(jeChybaVystupu(VYSTUP_HLASKA)).toBe(true);
  });
  it("iné chyby nie", () => {
    expect(jeChybaVystupu(new Error("Faktúra nenájdená"))).toBe(false);
    expect(jeChybaVystupu(null)).toBe(false);
  });
  it("verejná hláška neprezrádza predplatné", () => {
    expect(DOKLAD_NEDOSTUPNY).not.toMatch(/predplat/i);
  });
});
