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

import { poznamkaBezPovodu } from "./export-nastavenia";
describe("poznámka bez pôvodu", () => {
  it("vynechá vetu o e-maile", () => {
    expect(poznamkaBezPovodu("Prišlo e-mailom od x@y.sk")).toBe("");
    expect(poznamkaBezPovodu("poistne\nPrišlo e-mailom od x@y.sk")).toBe("poistne");
  });
});

describe("Prenesené z Doklada do Pohody nejde", () => {
  it("vypadne z poznámky", () => {
    expect(poznamkaBezPovodu("Prenesené z Doklada.")).toBe("");
    expect(poznamkaBezPovodu("poistne\nPrenesené z Doklada.")).toBe("poistne");
  });
});
