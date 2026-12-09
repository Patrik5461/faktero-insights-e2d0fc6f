import { describe, expect, it } from "vitest";
import { identifikatoryFirmy, popisVlastnika, stavyUctovFs, vlastnikUctuFs } from "./vlastnik-uctu";

const SK_FIRMA = { country: "SK", ico: "54613124", dic: "2121733614", ic_dph: "SK2121733614" };

describe("vlastník účtu podľa zoznamu FS", () => {
  it("účet zverejnený pri tej istej firme (DIČ aj IČO)", () => {
    expect(vlastnikUctuFs(SK_FIRMA, [{ dic: "2121733614", ico: "54613124" }])).toEqual({ stav: "firma" });
    // Zoznam má len IČO — stačí zhoda IČO pri slovenskej firme.
    expect(vlastnikUctuFs(SK_FIRMA, [{ dic: null, ico: "54613124" }])).toEqual({ stav: "firma" });
  });

  it("nezverejnený účet", () => {
    expect(vlastnikUctuFs(SK_FIRMA, [])).toEqual({ stav: "nezverejneny" });
    expect(vlastnikUctuFs(SK_FIRMA, null)).toEqual({ stav: "nezverejneny" });
  });

  it("CINZIA: česká firma, IBAN zverejnený pri inom DIČ", () => {
    const cinzia = { country: "CZ", ico: "23952415", dic: null, ic_dph: null };
    expect(vlastnikUctuFs(cinzia, [{ dic: "4120892512", ico: null }])).toEqual({
      stav: "iny",
      dic: "4120892512",
      ico: null,
    });
  });

  it("zahraničná firma registrovaná v SK (DIČ 41…, IČ DPH SK41…) je vlastník", () => {
    const cz = { country: "CZ", ico: "23952415", dic: "CZ23952415", ic_dph: "SK4120892512" };
    expect(vlastnikUctuFs(cz, [{ dic: "4120892512", ico: null }])).toEqual({ stav: "firma" });
    const cz2 = { country: "CZ", ico: "23952415", dic: "4120892512", ic_dph: null };
    expect(vlastnikUctuFs(cz2, [{ dic: "4120892512", ico: null }])).toEqual({ stav: "firma" });
  });

  it("zahraničné IČO sa s IČO v zozname neporovnáva", () => {
    const cz = { country: "CZ", ico: "36202762", dic: null, ic_dph: null };
    expect(vlastnikUctuFs(cz, [{ dic: "2020061065", ico: "36202762" }]).stav).toBe("iny");
    expect(identifikatoryFirmy(cz).ico).toBeNull();
  });

  it("české DIČ v poli DIČ nie je slovenské DIČ", () => {
    expect([...identifikatoryFirmy({ country: "CZ", dic: "CZ8001011234" }).dic]).toEqual([]);
  });

  it("iný subjekt pri slovenskej firme", () => {
    const s = vlastnikUctuFs(SK_FIRMA, [{ dic: "2020061065", ico: "36202762" }]);
    expect(s).toEqual({ stav: "iny", dic: "2020061065", ico: "36202762" });
    expect(popisVlastnika(s as any)).toBe("DIČ 2020061065");
  });

  it("stavyUctovFs zoskupí podľa IBAN-u (medzery, malé písmená)", () => {
    const r = stavyUctovFs(
      SK_FIRMA,
      ["sk61 7500 0000 0040 3444 9429", "SK8983300000002003138119"],
      [{ kluc: "SK6175000000004034449429", dic: "2121733614", ico: "54613124" }],
    );
    expect(r).toEqual({
      SK6175000000004034449429: { stav: "firma" },
      SK8983300000002003138119: { stav: "nezverejneny" },
    });
  });
});
