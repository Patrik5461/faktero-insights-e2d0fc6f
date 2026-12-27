import { describe, expect, it } from "vitest";
import { filtrujFirmy } from "./hladanie-firiem";

const firmy = [
  { id: "1", name: "Žilinská stavebná a.s.", ico: "12345678" },
  { id: "2", name: "Novák s.r.o., Bratislava", ico: "87654321" },
  { id: "3", name: "Alfa Consulting", ico: null },
];

describe("hľadanie firiem", () => {
  it("bez diakritiky, viac slov, IČO", () => {
    expect(filtrujFirmy(firmy, "zilinska").map((f) => f.id)).toEqual(["1"]);
    expect(filtrujFirmy(firmy, "novak bra").map((f) => f.id)).toEqual(["2"]);
    expect(filtrujFirmy(firmy, "8765").map((f) => f.id)).toEqual(["2"]);
    expect(filtrujFirmy(firmy, "xyz")).toEqual([]);
  });
  it("abecedne po slovensky, aktívna prvá", () => {
    expect(filtrujFirmy(firmy, "").map((f) => f.id)).toEqual(["3", "2", "1"]);
    expect(filtrujFirmy(firmy, "", "1").map((f) => f.id)).toEqual(["1", "3", "2"]);
  });
});

describe("hľadanie firiem s preklepom", () => {
  const f = [
    { id: "p", name: "PALIERA s.r.o.", ico: "53123456" },
    { id: "b", name: "BÝVAJLEPŠIE s.r.o.", ico: null },
    { id: "a", name: "Paleta a.s.", ico: null },
  ];
  it("paler → PALIERA, bavajlepsie → BÝVAJLEPŠIE", () => {
    // Paleta je tiež jeden preklep (r→t), ale vynechané „i“ v PALIERA ide prvé
    expect(filtrujFirmy(f, "paler").map((x) => x.id)).toEqual(["p", "a"]);
    expect(filtrujFirmy(f, "bavajlepsie").map((x) => x.id)).toEqual(["b"]);
  });
  it("presné zhody abecedne pred preklepom, aktívna prvá medzi presnými", () => {
    expect(filtrujFirmy(f, "pal").map((x) => x.id)).toEqual(["a", "p"]);
    expect(filtrujFirmy(f, "pal", "p").map((x) => x.id)).toEqual(["p", "a"]);
    // „pale“ = začiatok Palety, PALIERA len s preklepom — aj keď je aktívna
    expect(filtrujFirmy(f, "pale", "p").map((x) => x.id)).toEqual(["a", "p"]);
    expect(filtrujFirmy(f, "pale", null, { bezPreklepov: true }).map((x) => x.id)).toEqual(["a"]);
  });
});
