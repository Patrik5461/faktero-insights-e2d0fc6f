import { describe, expect, it } from "vitest";
import {
  MAX_ID_VO_FILTRI,
  bezPraveExportovanych,
  klucLokalne,
  nacitajLokalne,
  noveExportovane,
  orNeexportovanych,
  ostavaVZozname,
  oznacSkontrolovane,
  pridajExportovane,
  skrySkontrolovane,
  suhrnPoExporte,
  zamknutyVyber,
  type PolozkaPoExporte,
} from "./po-exporte";

const T1 = "2026-12-08T09:00:00.000Z";
const T2 = "2026-12-08T10:30:00.000Z";

describe("noveExportovane — čo sa exportom naozaj označilo", () => {
  it("berie len odoslané, ktorým sa exported_at nastavil alebo zmenil", () => {
    const predtym = new Map<string, string | null>([
      ["a", null],
      ["b", null],
      ["c", T1], // už odovzdaná, server ju vynechal
      ["d", null], // koncept — server ho vynechal
    ]);
    const po = [
      { id: "a", exported_at: T2 },
      { id: "b", exported_at: T2 },
      { id: "c", exported_at: T1 },
      { id: "d", exported_at: null },
      { id: "x", exported_at: T2 }, // neodoslaná
    ];
    expect(noveExportovane(["a", "b", "c", "d"], predtym, po)).toEqual([
      { id: "a", kedy: T2 },
      { id: "b", kedy: T2 },
    ]);
  });
  it("„Exportovať aj už odovzdané“ — nový čas sa počíta", () => {
    expect(noveExportovane(["c"], new Map([["c", T1]]), [{ id: "c", exported_at: T2 }])).toEqual([
      { id: "c", kedy: T2 },
    ]);
  });
});

describe("stav po exporte", () => {
  const zaciatok = pridajExportovane([], [
    { id: "a", kedy: T1 },
    { id: "b", kedy: T1 },
    { id: "c", kedy: T1 },
  ]);

  it("nový export sa pridá, znova exportovaný sa ráta odznova", () => {
    const s = pridajExportovane(oznacSkontrolovane(zaciatok, "a"), [
      { id: "a", kedy: T2 },
      { id: "d", kedy: T2 },
    ]);
    expect(s.map((p) => p.id).sort()).toEqual(["a", "b", "c", "d"]);
    expect(s.find((p) => p.id === "a")).toEqual({ id: "a", kedy: T2, skontrolovane: false });
  });

  it("súhrn: exportovaných 3 — skontrolované 1 z 3", () => {
    const s = oznacSkontrolovane(zaciatok, "b");
    expect(suhrnPoExporte(s)).toEqual({ pocet: 3, skontrolovane: 1, vsetkySkontrolovane: false });
    const vsetky = ["a", "b", "c"].reduce((x, id) => oznacSkontrolovane(x, id), zaciatok);
    expect(suhrnPoExporte(vsetky).vsetkySkontrolovane).toBe(true);
    expect(suhrnPoExporte([])).toEqual({ pocet: 0, skontrolovane: 0, vsetkySkontrolovane: false });
  });

  it("fajka sa dá zrušiť", () => {
    const s = oznacSkontrolovane(oznacSkontrolovane(zaciatok, "a"), "a", false);
    expect(suhrnPoExporte(s).skontrolovane).toBe(0);
  });

  it("Skryť skontrolované nechá len neprejdené", () => {
    const s = skrySkontrolovane(oznacSkontrolovane(oznacSkontrolovane(zaciatok, "a"), "c"));
    expect(s.map((p) => p.id)).toEqual(["b"]);
  });
});

describe("kto ostáva v zozname", () => {
  const stav: PolozkaPoExporte[] = [{ id: "a", kedy: T1, skontrolovane: true }];

  it("pri filtri Neexportované ostane práve exportovaný (aj skontrolovaný, kým sa neskryje)", () => {
    expect(ostavaVZozname({ id: "a", exported_at: T1 }, stav, "nie")).toBe(true);
    expect(ostavaVZozname({ id: "z", exported_at: T1 }, stav, "nie")).toBe(false);
    expect(ostavaVZozname({ id: "n", exported_at: null }, stav, "nie")).toBe(true);
    expect(ostavaVZozname({ id: "a", exported_at: T1 }, skrySkontrolovane(stav), "nie")).toBe(false);
  });
  it("pri inom filtri vyberá databáza — ostáva všetko", () => {
    expect(ostavaVZozname({ id: "z", exported_at: T1 }, stav, "")).toBe(true);
    expect(ostavaVZozname({ id: "z", exported_at: T1 }, stav, "ano")).toBe(true);
  });

  it("podmienka dotazu: id do 100, inak od najstaršieho exportu", () => {
    expect(orNeexportovanych([])).toBeNull();
    expect(orNeexportovanych(stav)).toBe("exported_at.is.null,id.in.(a)");
    const vela = Array.from({ length: MAX_ID_VO_FILTRI + 1 }, (_, i) => ({
      id: `id${i}`,
      kedy: i === 7 ? T1 : T2,
      skontrolovane: false,
    }));
    expect(orNeexportovanych(vela)).toBe(`exported_at.is.null,exported_at.gte."${T1}"`);
  });
});

describe("ochrana pred dvojitým exportom", () => {
  const stav: PolozkaPoExporte[] = [{ id: "a", kedy: T1, skontrolovane: false }];
  it("práve exportovaný a odovzdaný sa vybrať nedá", () => {
    expect(zamknutyVyber({ id: "a", exported_at: T1 }, stav)).toBe(true);
    // Vrátený z Pohody (exported_at zmazaný) sa vybrať dá.
    expect(zamknutyVyber({ id: "a", exported_at: null }, stav)).toBe(false);
    expect(zamknutyVyber({ id: "b", exported_at: T1 }, stav)).toBe(false);
  });
  it("Vybrať všetko vynechá práve exportované", () => {
    const riadky = [
      { id: "a", exported_at: T1 },
      { id: "b", exported_at: null },
    ];
    expect(bezPraveExportovanych(riadky, stav).map((r) => r.id)).toEqual(["b"]);
  });
});

describe("záloha v prehliadači", () => {
  it("kľúč podľa používateľa, firmy a agendy", () => {
    expect(klucLokalne("u", "f", "prijata")).toBe("faktero:po-exporte:u:f:prijata");
  });
  it("poškodené dáta = prázdny stav", () => {
    expect(nacitajLokalne(null)).toEqual([]);
    expect(nacitajLokalne("{zle")).toEqual([]);
    expect(nacitajLokalne('{"a":1}')).toEqual([]);
    expect(nacitajLokalne('[{"id":"a","kedy":"x","skontrolovane":1},{"id":2}]')).toEqual([
      { id: "a", kedy: "x", skontrolovane: true },
    ]);
  });
});
