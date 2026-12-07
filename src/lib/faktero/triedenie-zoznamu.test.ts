import { describe, expect, it } from "vitest";
import {
  dalsieZoradenie,
  poradieDotazu,
  stavStlpca,
  zoradDotaz,
  zoradRiadky,
  type MapaTriedenia,
} from "./triedenie-zoznamu";

describe("dalsieZoradenie — cyklus kliknutí na hlavičku", () => {
  const predvolene = { column: "issue_date", ascending: false };
  it("neaktívny stĺpec → vzostupne → zostupne → predvolené", () => {
    const a = dalsieZoradenie(predvolene, "total", predvolene);
    expect(a).toEqual({ column: "total", ascending: true });
    const b = dalsieZoradenie(a, "total", predvolene);
    expect(b).toEqual({ column: "total", ascending: false });
    expect(dalsieZoradenie(b, "total", predvolene)).toBeNull();
  });
  it("predvolený stĺpec sa prepína medzi smermi (tretí klik by nič nezmenil)", () => {
    expect(dalsieZoradenie(predvolene, "issue_date", predvolene)).toEqual({
      column: "issue_date",
      ascending: true,
    });
    expect(dalsieZoradenie({ column: "issue_date", ascending: true }, "issue_date", predvolene)).toEqual({
      column: "issue_date",
      ascending: false,
    });
  });
  it("bez predvoleného zoradenia", () => {
    expect(dalsieZoradenie(null, "x", null)).toEqual({ column: "x", ascending: true });
    expect(dalsieZoradenie({ column: "x", ascending: false }, "x", null)).toBeNull();
  });
  it("stavStlpca", () => {
    expect(stavStlpca({ column: "a", ascending: true }, "a")).toBe("asc");
    expect(stavStlpca({ column: "a" }, "a")).toBe("desc");
    expect(stavStlpca({ column: "a" }, "b")).toBeNull();
    expect(stavStlpca(null, "b")).toBeNull();
  });
});

describe("poradieDotazu — poradie v databáze", () => {
  const mapa: MapaTriedenia = { customer_name: { aj: ["issue_date"] }, total: {} };
  it("prázdne vždy na koniec, dotriedenie created_at a id", () => {
    expect(poradieDotazu({ column: "total", ascending: true }, mapa)).toEqual([
      { column: "total", ascending: true, nullsFirst: false },
      { column: "created_at", ascending: false, nullsFirst: false },
      { column: "id", ascending: true, nullsFirst: false },
    ]);
  });
  it("ďalšie stĺpce v tom istom smere", () => {
    expect(poradieDotazu({ column: "customer_name" }, mapa).map((p) => [p.column, p.ascending])).toEqual([
      ["customer_name", false],
      ["issue_date", false],
      ["created_at", false],
      ["id", true],
    ]);
  });
  it("stĺpec dotriedenia sa nezopakuje", () => {
    expect(poradieDotazu({ column: "created_at", ascending: true }).map((p) => p.column)).toEqual([
      "created_at",
      "id",
    ]);
  });
  it("zoradDotaz volá .order v poradí", () => {
    const volania: unknown[] = [];
    const q: any = { order: (c: string, o: any) => (volania.push([c, o.ascending, o.nullsFirst]), q) };
    zoradDotaz(q, { column: "total", ascending: false }, mapa);
    expect(volania).toEqual([
      ["total", false, false],
      ["created_at", false, false],
      ["id", true, false],
    ]);
  });
});

describe("zoradRiadky — celý načítaný zoznam", () => {
  type R = { id: number; cislo?: string | null; suma?: number | string | null; d?: string | null };
  const riadky: R[] = [
    { id: 1, cislo: "FA-10", suma: 50, d: "2026-02-01" },
    { id: 2, cislo: "FA-9", suma: null, d: null },
    { id: 3, cislo: "FA-100", suma: 7.5, d: "2026-01-15" },
    { id: 4, cislo: "", suma: 120, d: "2026-03-01" },
  ];
  const mapa: MapaTriedenia<R> = {
    cislo: {},
    suma: { hodnota: (r) => (r.suma == null ? null : Number(r.suma)) },
    d: {},
  };
  it("čísla prirodzene, prázdne na konci v oboch smeroch", () => {
    expect(zoradRiadky(riadky, { column: "cislo", ascending: true }, mapa).map((r) => r.id)).toEqual([2, 1, 3, 4]);
    expect(zoradRiadky(riadky, { column: "cislo" }, mapa).map((r) => r.id)).toEqual([3, 1, 2, 4]);
  });
  it("sumy ako čísla, nie text", () => {
    expect(zoradRiadky(riadky, { column: "suma", ascending: true }, mapa).map((r) => r.id)).toEqual([3, 1, 4, 2]);
    expect(zoradRiadky(riadky, { column: "suma" }, mapa).map((r) => r.id)).toEqual([4, 1, 3, 2]);
  });
  it("dátumy", () => {
    expect(zoradRiadky(riadky, { column: "d", ascending: true }, mapa).map((r) => r.id)).toEqual([3, 1, 4, 2]);
  });
  it("bez zoradenia alebo s neznámym stĺpcom ostane poradie z databázy", () => {
    expect(zoradRiadky(riadky, null, mapa)).toBe(riadky);
    expect(zoradRiadky(riadky, { column: "neznamy" }, mapa)).toBe(riadky);
  });
  it("text podľa slovenskej abecedy (č za c, ch za h)", () => {
    const r = [{ id: 1, n: "Čierny" }, { id: 2, n: "Chata" }, { id: 3, n: "Cena" }, { id: 4, n: "Hora" }];
    expect(zoradRiadky(r, { column: "n", ascending: true }, { n: {} }).map((x) => x.id)).toEqual([3, 1, 4, 2]);
  });
  it("rovnaké hodnoty držia pôvodné poradie", () => {
    const r = [{ id: 1, s: 5 }, { id: 2, s: 5 }, { id: 3, s: 1 }];
    expect(zoradRiadky(r, { column: "s" }, { s: {} }).map((x) => x.id)).toEqual([1, 2, 3]);
  });
});
