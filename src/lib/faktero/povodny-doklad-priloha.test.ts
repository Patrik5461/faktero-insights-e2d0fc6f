import { describe, expect, it } from "vitest";
import { jePovodnePdfZDoklada, rozhodniPrilohy, type KandidatPrilohy } from "./povodny-doklad-priloha";

const CID = "11111111-1111-1111-1111-111111111111";
const pdf = (n = 100) => {
  const b = new Uint8Array(n);
  b.set(new TextEncoder().encode("%PDF-1.4"));
  return b;
};
const k = (nazov: string, bajty: Uint8Array, hash = nazov, mime = "application/pdf"): KandidatPrilohy => ({
  nazov,
  mime,
  bajty,
  hash,
});

describe("pôvodný doklad ako príloha", () => {
  it("pôvodné PDF z Doklada spozná podľa cesty", () => {
    expect(jePovodnePdfZDoklada(`${CID}/doklado/abc/2025007.pdf`, CID)).toBe(true);
    expect(jePovodnePdfZDoklada(`${CID}/inv/abc.pdf`, CID)).toBe(false);
    expect(jePovodnePdfZDoklada(`iná/doklado/abc.pdf`, CID)).toBe(false);
  });

  it("priloží súbor s pôvodným názvom", () => {
    const r = rozhodniPrilohy({ companyId: CID, cislo: "2022260", existujuce: [], kandidati: [k("sken.pdf", pdf())] });
    expect(r).toEqual([{ pridat: true, nazov: "sken.pdf", typ: "application/pdf", pripona: "pdf", velkost: 100 }]);
  });

  it("doplní príponu podľa typu a názov z čísla, keď chýba", () => {
    const r = rozhodniPrilohy({ companyId: CID, cislo: "7", existujuce: [], kandidati: [k("", pdf(), "h")] });
    expect(r[0]).toMatchObject({ pridat: true, nazov: "Doklad 7.pdf" });
  });

  it("faktúra s PDF z Doklada už pôvodný doklad má", () => {
    const r = rozhodniPrilohy({
      companyId: CID,
      cislo: "1",
      existujuce: [{ name: "Faktúra 1 z Doklada.pdf", size: 5, path: `${CID}/doklado/x/1.pdf` }],
      kandidati: [k("sken.pdf", pdf())],
    });
    expect(r[0]).toMatchObject({ pridat: false, dovod: "uz-ma-povodny" });
  });

  it("nepridá dvakrát — rovnaký odtlačok, rovnaký názov a veľkosť, aj v tom istom behu", () => {
    const r = rozhodniPrilohy({
      companyId: CID,
      cislo: "1",
      existujuce: [
        { name: "a.pdf", size: 1, path: `${CID}/f/u.pdf`, hash: "H1" },
        { name: "b.pdf", size: 100, path: `${CID}/f/v.pdf` },
      ],
      kandidati: [k("iny.pdf", pdf(), "H1"), k("B.pdf", pdf(), "H2"), k("c.pdf", pdf(), "H3"), k("c2.pdf", pdf(), "H3")],
    });
    expect(r.map((x) => (x.pridat ? "ok" : x.dovod))).toEqual(["duplicita", "duplicita", "ok", "duplicita"]);
  });

  it("dodrží limity príloh: typ, prázdny, 15 MB, obsah, 10 na doklad", () => {
    const existujuce = Array.from({ length: 9 }, (_, i) => ({ name: `${i}.pdf`, size: i, path: `${CID}/f/${i}.pdf` }));
    const r = rozhodniPrilohy({
      companyId: CID,
      cislo: "1",
      existujuce,
      kandidati: [
        k("program.exe", pdf(), "e", "application/octet-stream"),
        k("prazdny.pdf", new Uint8Array(0), "p"),
        k("velky.pdf", pdf(15_000_001), "v"),
        k("falosny.pdf", new Uint8Array([0x4d, 0x5a, 0, 0]), "f"),
        k("ok.pdf", pdf(), "o"),
        k("navyse.pdf", pdf(), "n"),
      ],
    });
    expect(r.map((x) => (x.pridat ? "ok" : x.dovod))).toEqual([
      "nepodporovany-typ",
      "prazdny",
      "nad-15mb",
      "zly-obsah",
      "ok",
      "plny",
    ]);
  });

  it("obrázok dostane typ z prípony, keď server pošle octet-stream", () => {
    const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2]);
    const r = rozhodniPrilohy({ companyId: CID, cislo: "1", existujuce: [], kandidati: [k("sken.JPG", jpg, "j", "application/octet-stream")] });
    expect(r[0]).toMatchObject({ pridat: true, typ: "image/jpeg", nazov: "sken.JPG" });
  });
});
