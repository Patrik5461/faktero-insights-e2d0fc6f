import { describe, expect, it } from "vitest";
import { internaPoznamka } from "./export-nastavenia";

describe("pôvod z e-mailu v internej poznámke", () => {
  it("pripojí sa za internú poznámku", () => {
    const note = "Prišlo e-mailom od x@y.sk, predmet „november 2“.";
    expect(internaPoznamka({ int_poznamka: "", note }, "interna")).toBe(note);
    expect(internaPoznamka({ int_poznamka: "kontrola", note }, "interna")).toBe(`kontrola · ${note}`);
    expect(internaPoznamka({ int_poznamka: "kontrola", note: "poistne" }, "interna")).toBe("kontrola");
  });
});
