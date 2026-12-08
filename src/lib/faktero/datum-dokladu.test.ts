import { describe, expect, it } from "vitest";
import {
  kontrolaDatumuZAi,
  opravDatumyVAi,
  pokynDatumov,
  poznamkaKDatumu,
  poznamkyDatumovZAi,
  rozoberDatum,
  urciDatumyDokladu,
} from "./datum-dokladu";
import { upozorneniaUdajov } from "./kontrola-udajov-dokladu";

describe("rozoberDatum", () => {
  it("nejednoznačný tvar vráti obe poradia", () => {
    expect(rozoberDatum("DATE: 11/1/2026")).toEqual({ druh: "nejednoznacny", mdy: "2026-11-01", dmy: "2026-01-11" });
  });
  it("21/11/2026 je jednoznačný deň/mesiac/rok", () => {
    expect(rozoberDatum("21/11/2026")).toEqual({ druh: "jednoznacny", iso: "2026-11-21", format: "DMY" });
  });
  it("11/21/2026 je jednoznačný mesiac/deň/rok", () => {
    expect(rozoberDatum("11/21/2026")).toEqual({ druh: "jednoznacny", iso: "2026-11-21", format: "MDY" });
  });
  it("mesiac slovom", () => {
    expect(rozoberDatum("Nov 1, 2026")).toMatchObject({ druh: "jednoznacny", iso: "2026-11-01" });
    expect(rozoberDatum("November 1, 2026")).toMatchObject({ iso: "2026-11-01" });
    expect(rozoberDatum("1 Nov 2026")).toMatchObject({ iso: "2026-11-01" });
    expect(rozoberDatum("01-Nov-2026")).toMatchObject({ iso: "2026-11-01" });
    expect(rozoberDatum("1. Dezember 2026")).toMatchObject({ iso: "2026-12-01" });
  });
  it("ISO a bodky sú jednoznačné", () => {
    expect(rozoberDatum("2026-11-01")).toMatchObject({ iso: "2026-11-01", format: "YMD" });
    expect(rozoberDatum("11.1.2026")).toMatchObject({ iso: "2026-01-11", format: "DMY" });
  });
  it("čas za dátumom neprekáža, nezmysel je null", () => {
    expect(rozoberDatum("04/12/2026, 10:18")).toMatchObject({ druh: "nejednoznacny", dmy: "2026-12-04" });
    expect(rozoberDatum("bez dátumu")).toBeNull();
    expect(rozoberDatum("31/02/2026")).toBeNull();
  });
});

const godaddy = (prijate: string | null) =>
  urciDatumyDokladu({
    polia: [
      { pole: "issue_date", iso: "2026-01-11", text: "11/1/2026", minulost: true },
      { pole: "due_date", iso: "2026-01-11", text: "11/1/2026" },
    ],
    dodavatel: { krajina: "US", adresa: "2155 E GoDaddy Way, Tempe, AZ 85284, USA", mena: "EUR" },
    prijate,
  });

describe("urciDatumyDokladu", () => {
  it("GoDaddy (USA) 11/1/2026 → 1. 11. 2026 vo všetkých poliach", () => {
    const v = godaddy("2026-12-04");
    expect(v.poradie).toBe("MDY");
    expect(v.polia.issue_date!.iso).toBe("2026-11-01");
    expect(v.polia.due_date!.iso).toBe("2026-11-01");
    expect(v.kontrola).toBeNull();
    // Aj bez dňa prijatia — rozhodne krajina.
    expect(godaddy(null).polia.issue_date!.iso).toBe("2026-11-01");
  });

  it("krajina z adresy (štát a ZIP) aj bez supplier_country", () => {
    const v = urciDatumyDokladu({
      polia: [{ pole: "issue_date", iso: "2026-01-11", text: "11/1/2026", minulost: true }],
      dodavatel: { adresa: "14455 N Hayden Rd, Scottsdale, AZ 85260" },
    });
    expect(v.polia.issue_date!.iso).toBe("2026-11-01");
  });

  it("UK 11/1/2026 → 11. 1. 2026", () => {
    const v = urciDatumyDokladu({
      polia: [{ pole: "issue_date", iso: "2026-11-01", text: "11/1/2026", minulost: true }],
      dodavatel: { krajina: "GB" },
      prijate: "2026-01-15",
    });
    expect(v.poradie).toBe("DMY");
    expect(v.polia.issue_date!.iso).toBe("2026-01-11");
    expect(v.kontrola).toBeNull();
  });

  it("UK, ale dátum by bol 11 mesiacov starý → zmysluplný, a na kontrolu", () => {
    const v = urciDatumyDokladu({
      polia: [{ pole: "issue_date", iso: "2026-01-11", text: "11/1/2026", minulost: true }],
      dodavatel: { krajina: "GB" },
      prijate: "2026-12-04",
    });
    expect(v.polia.issue_date!.iso).toBe("2026-11-01");
    expect(v.kontrola).toBe("Dátum 11/1/2026 môže byť 1. 11. alebo 11. 1. — skontrolujte.");
  });

  it("nejednoznačný bez krajiny a bez rozhodnutia zmyslom → na kontrolu, dátum od AI ostane", () => {
    const v = urciDatumyDokladu({
      polia: [{ pole: "issue_date", iso: "2026-11-05", text: "11/5/2026", minulost: true }],
      dodavatel: {},
      prijate: "2026-11-20",
    });
    expect(v.poradie).toBeNull();
    expect(v.polia.issue_date!.iso).toBe("2026-11-05");
    expect(v.kontrola).toBe("Dátum 11/5/2026 môže byť 5. 11. alebo 11. 5. — skontrolujte.");
  });

  it("bez krajiny rozhodne zmysel voči prijatiu", () => {
    const v = urciDatumyDokladu({
      polia: [{ pole: "issue_date", iso: "2026-01-11", text: "11/1/2026", minulost: true }],
      dodavatel: {},
      prijate: "2026-11-20",
    });
    expect(v.polia.issue_date!.iso).toBe("2026-11-01");
    expect(v.kontrola).toBeNull();
  });

  it("iný dátum dokladu prezradí poradie (splatnosť 11/15/2026)", () => {
    const v = urciDatumyDokladu({
      polia: [
        { pole: "issue_date", iso: "2026-01-11", text: "11/1/2026", minulost: true },
        { pole: "due_date", iso: "2026-11-15", text: "11/15/2026" },
      ],
      dodavatel: { krajina: "DE" },
    });
    expect(v.poradie).toBe("MDY");
    expect(v.polia.issue_date!.iso).toBe("2026-11-01");
  });

  it("jednoznačný text opraví chybný ISO od AI", () => {
    const v = urciDatumyDokladu({
      polia: [{ pole: "issue_date", iso: "2026-01-11", text: "Nov 1, 2026", minulost: true }],
      dodavatel: {},
    });
    expect(v.polia.issue_date!.iso).toBe("2026-11-01");
    expect(v.kontrola).toBeNull();
  });

  it("21/11/2026 je jednoznačné aj pri dodávateľovi z USA", () => {
    const v = urciDatumyDokladu({
      polia: [{ pole: "issue_date", iso: "2026-11-21", text: "21/11/2026", minulost: true }],
      dodavatel: { krajina: "US" },
    });
    expect(v.polia.issue_date!.iso).toBe("2026-11-21");
  });
});

describe("opravDatumyVAi", () => {
  const ai = {
    supplier_name: "GoDaddy.com, LLC",
    supplier_country: "US",
    supplier_city: "Tempe",
    currency: "EUR",
    issue_date: "2026-01-11",
    issue_date_text: "11/1/2026",
    delivery_date: "2026-01-11",
    delivery_date_text: "11/1/2026",
    tax_point_date: null,
    due_date: "2026-01-11",
    due_date_text: "11/1/2026",
    date_format: "DMY", // AI sa nechala zmiasť hlavičkou tlače „04/12/2026, 10:18“
  };

  it("hlavička tlače neprebije formát dodávateľa — opraví všetky polia", () => {
    const { ai: out, zmeny } = opravDatumyVAi(ai, { prijate: "2026-12-04" });
    expect(out.issue_date).toBe("2026-11-01");
    expect(out.delivery_date).toBe("2026-11-01");
    expect(out.due_date).toBe("2026-11-01");
    expect(zmeny).toHaveLength(3);
    expect(kontrolaDatumuZAi(out)).toBeNull();
    expect(poznamkyDatumovZAi(out)).toEqual({
      datumVystavenia: "Na doklade: 11/1/2026 (americký formát mesiac/deň/rok)",
      datumDodania: "Na doklade: 11/1/2026 (americký formát mesiac/deň/rok)",
      splatnost: "Na doklade: 11/1/2026 (americký formát mesiac/deň/rok)",
    });
  });

  it("výsledok bez textov (XML, staré čítanie) ostane nezmenený", () => {
    const x = { issue_date: "2026-01-11", supplier_country: "US" };
    expect(opravDatumyVAi(x)).toEqual({ ai: x, zmeny: [] });
  });

  it("nejasný dátum sa ukáže v upozorneniach Nespracovaného, kým ho človek nezmení", () => {
    const { ai: out } = opravDatumyVAi(
      { issue_date: "2026-11-05", issue_date_text: "11/5/2026", currency: "EUR" },
      { prijate: "2026-11-20" },
    );
    const veta = "Dátum 11/5/2026 môže byť 5. 11. alebo 11. 5. — skontrolujte.";
    expect(upozorneniaUdajov({ datumVystavenia: "2026-11-05" }, { dnes: "2026-11-20", ai: out })).toContain(veta);
    expect(upozorneniaUdajov({ datumVystavenia: "2026-05-11" }, { dnes: "2026-11-20", ai: out })).not.toContain(veta);
  });

  it("bloček: kľúče predajcu ic_dph a supplier_address", () => {
    const { ai: out } = opravDatumyVAi(
      { date: "2026-01-11", date_text: "11/1/2026", supplier_address: "Seattle, WA 98109" },
      { polia: [["date", true]], kluce: { icDph: "ic_dph", adresa: "supplier_address" } },
    );
    expect(out.date).toBe("2026-11-01");
  });
});

describe("poznámka a pokyn", () => {
  it("poznámka len pri cudzom či nejednoznačnom tvare", () => {
    expect(poznamkaKDatumu({ text: "11/1/2026", format: "MDY" })).toBe(
      "Na doklade: 11/1/2026 (americký formát mesiac/deň/rok)",
    );
    expect(poznamkaKDatumu({ text: "11/1/2026", format: "DMY", nejednoznacny: true })).toBe(
      "Na doklade: 11/1/2026 (formát deň/mesiac/rok)",
    );
    expect(poznamkaKDatumu({ text: "11.1.2026", format: "DMY" })).toBeNull();
  });
  it("pokyn pýta doslovný text a varuje pred dátumom tlače", () => {
    const p = pokynDatumov(["issue_date", "due_date"]);
    expect(p).toContain('"issue_date_text"');
    expect(p).toContain('"date_format"');
    expect(p).toMatch(/hlavičky či pätičky prehliadača/);
    expect(p).toMatch(/MESIAC\/DEŇ\/ROK/);
  });
});
