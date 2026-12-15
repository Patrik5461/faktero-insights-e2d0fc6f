import { describe, expect, it } from "vitest";
import { popisZPoznamky, textBlockuNaExport } from "./text-dokladu";

describe("pôvod z e-mailu nie je text dokladu", () => {
  it("„Prišlo e-mailom od …, predmet …“ sa preskočí", () => {
    expect(popisZPoznamky("Prišlo e-mailom od tomas@firma.sk, predmet „november 2“.")).toBeNull();
    expect(
      textBlockuNaExport({ poznamka: "Prišlo e-mailom od x@y.sk", uctovnaPolozka: "Nakúpené ostatné služby" }),
    ).toBe("Nakúpené ostatné služby");
  });
});

describe("kategória nákladu pred predkontáciou", () => {
  it("text bločku = kategória, inak predkontácia", () => {
    expect(textBlockuNaExport({ kategoria: "palivo", uctovnaPolozka: "Nákup ostatných služieb" })).toBe("Nákup PHM");
    expect(textBlockuNaExport({ kategoria: "", uctovnaPolozka: "Nákup ostatných služieb" })).toBe("Nákup ostatných služieb");
  });
});
