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
