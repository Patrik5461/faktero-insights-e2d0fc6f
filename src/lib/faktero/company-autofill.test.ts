import { describe, expect, it } from "vitest";
import { kodKrajiny, mergeCompanyAutofill } from "./company-autofill";

describe("kodKrajiny", () => {
  it("názov z registra preloží na kód", () => {
    expect(kodKrajiny("Česká republika")).toBe("CZ");
    expect(kodKrajiny("Slovenská republika")).toBe("SK");
    expect(kodKrajiny("CZ")).toBe("CZ");
    expect(kodKrajiny("DE")).toBe("DE");
    expect(kodKrajiny("")).toBeNull();
  });
  it("autofill uloží kód krajiny", () => {
    const r = mergeCompanyAutofill(
      { name: "", country: "SK" } as any,
      { name: "ABRA Software s.r.o.", country: "Česká republika" } as any,
      { mode: "overwrite" },
    );
    expect((r as any).country).toBe("CZ");
  });
  it("režim DPH sa prispôsobí krajine z registra", () => {
    const r = mergeCompanyAutofill(
      { name: "", country: "SK", vat_payer: false, vat_scheme: "sk_neplatitel" } as any,
      { name: "ABRA Software s.r.o.", country: "Česká republika" } as any,
      { mode: "overwrite" },
    );
    expect((r as any).vat_scheme).toBe("cz_neplatce");
  });
  it("česká firma, ktorú ARES hlási ako platiteľa, sa zaškrtne ako platiteľ", () => {
    const r = mergeCompanyAutofill(
      { name: "", country: "SK", vat_payer: false, vat_scheme: "sk_neplatitel", ic_dph: "" } as any,
      {
        name: "ABRA Software s.r.o.",
        country: "CZ",
        ic_dph: "CZ25097563",
        vatStatus: "Áno",
      } as any,
      { mode: "overwrite" },
    );
    expect((r as any).vat_payer).toBe(true);
    expect((r as any).vat_scheme).toBe("cz_platce");
  });
});

describe("režim DPH z registra (FS SR / Registr plátců DPH)", () => {
  const zRegistra = (vatScheme: string) =>
    ({
      ico: "56607016",
      name: "Tobify s. r. o.",
      country: "SK",
      ic_dph: "SK2122358579",
      vatScheme,
    }) as any;

  it("prebije predvoleného neplatiteľa aj pri automatickom vyhľadaní", () => {
    const r = mergeCompanyAutofill(
      { name: "", country: "SK", vat_payer: false, vat_scheme: "sk_neplatitel", ic_dph: "" } as any,
      zRegistra("sk_7"),
      { mode: "fill-empty" },
    );
    expect(r).toMatchObject({ vat_payer: false, vat_scheme: "sk_7", ic_dph: "SK2122358579" });
  });

  it("§ 4 zaškrtne platiteľa", () => {
    const r = mergeCompanyAutofill(
      { name: "", country: "SK", vat_payer: false, vat_scheme: "sk_neplatitel" } as any,
      zRegistra("sk_4"),
      { mode: "fill-empty" },
    );
    expect(r).toMatchObject({ vat_payer: true, vat_scheme: "sk_4" });
  });

  it("vlastnú voľbu pri automatickom vyhľadaní neprepíše, výslovné áno", () => {
    const prev = { name: "", country: "SK", vat_payer: true, vat_scheme: "sk_4" } as any;
    expect(mergeCompanyAutofill(prev, zRegistra("sk_7a"), { mode: "fill-empty" })).toMatchObject({
      vat_scheme: "sk_4",
    });
    expect(mergeCompanyAutofill(prev, zRegistra("sk_7a"), { mode: "overwrite" })).toMatchObject({
      vat_payer: false,
      vat_scheme: "sk_7a",
    });
  });

  it("režim inej krajiny sa nepoužije", () => {
    const r = mergeCompanyAutofill(
      { name: "", country: "SK", vat_payer: false, vat_scheme: "sk_neplatitel" } as any,
      { ...zRegistra("cz_platce"), country: "SK" },
      { mode: "overwrite" },
    );
    expect((r as any).vat_scheme).not.toBe("cz_platce");
  });
});

describe("ručne zvolený režim DPH ostáva (Tony 18. 12. 2026)", () => {
  it("CZ plátce zvolený ručne, ARES hlási neplátcu — pri dopĺňaní ostane plátce", () => {
    const prev: any = { name: "CINZIA s.r.o.", country: "CZ", vat_payer: true, vat_scheme: "cz_platce", ic_dph: "CZ23952415" };
    const d: any = { ico: "23952415", name: "CINZIA s.r.o.", country: "CZ", vatStatus: "Nie", vatScheme: "cz_neplatce" };
    expect(mergeCompanyAutofill(prev, d, { mode: "fill-empty" })).toMatchObject({ vat_payer: true, vat_scheme: "cz_platce", ic_dph: "CZ23952415" });
  });
});

describe("IČO a prázdne hodnoty z registra (Tony 29. 12. 2026)", () => {
  const zlozka: any = {
    ico: "57376964",
    name: "CINZIA s.r.o., organizačná zložka",
    dic: "",
    ic_dph: null,
    street: "",
    city: "Bratislava",
    zip: null,
    country: "SK",
  };
  const prev: any = {
    name: "CINZIA s.r.o., organizačná zložka",
    ico: "57376964",
    dic: "2120000000",
    ic_dph: "SK4120892512",
    street: "Hlavná 1",
    city: "",
    zip: "81101",
    country: "SK",
  };

  it("prázdny výsledok registra neprepíše vyplnené polia ani po výslovnom výbere", () => {
    for (const mode of ["overwrite", "fill-empty"] as const) {
      const r = mergeCompanyAutofill(prev, zlozka, { mode });
      expect(r).toMatchObject({
        ico: "57376964",
        dic: "2120000000",
        ic_dph: "SK4120892512",
        street: "Hlavná 1",
        zip: "81101",
        city: "Bratislava",
      });
    }
  });

  it("register bez IČO zadané IČO nezmaže", () => {
    const r = mergeCompanyAutofill({ ...prev, ico: "12345678" }, { ...zlozka, ico: "" }, { mode: "overwrite" });
    expect(r.ico).toBe("12345678");
  });

  it("výslovný výber inej firmy nahradí IČO a vyčistí polia, ktoré register nevrátil", () => {
    const materska: any = { ico: "23952415", name: "CINZIA s.r.o.", country: "CZ", dic: null, ic_dph: "", street: "Varšavská 715/36", city: "Praha", zip: "12000" };
    const r = mergeCompanyAutofill(
      { ...prev, vat_payer: true, vat_scheme: "sk_4", registracia_text: "OR OS BA I" },
      materska,
      { mode: "overwrite" },
    );
    expect(r).toMatchObject({ ico: "23952415", name: "CINZIA s.r.o.", dic: null, ic_dph: null, street: "Varšavská 715/36", country: "CZ" });
    expect((r as any).registracia_text).toBeNull();
    // Platiteľ sa neodvodí z IČ DPH predošlej firmy.
    expect((r as any).vat_payer).toBe(false);
  });

  it("dopĺňanie (aj výber podľa názvu) vyplnené IČO nemení", () => {
    const materska: any = { ico: "23952415", name: "CINZIA s.r.o.", country: "CZ" };
    const r = mergeCompanyAutofill({ ...prev, ico: "57376964" }, materska, { mode: "fill-empty" });
    expect(r.ico).toBe("57376964");
  });

  it("tá istá firma s IČO bez núl na začiatku sa nepovažuje za inú", () => {
    const r = mergeCompanyAutofill({ ...prev, ico: "123456" }, { ...zlozka, ico: "00123456" }, { mode: "overwrite" });
    expect(r).toMatchObject({ ico: "123456", dic: "2120000000", ic_dph: "SK4120892512" });
  });

  it("prázdne IČO register doplní", () => {
    const r = mergeCompanyAutofill({ ...prev, ico: "" }, zlozka, { mode: "fill-empty" });
    expect(r.ico).toBe("57376964");
  });

  it("neprázdne hodnoty po výslovnom prevzatí prepíše ako doteraz", () => {
    const r = mergeCompanyAutofill(prev, { ...zlozka, street: "Nová 5", dic: "2129999999" }, { mode: "overwrite" });
    expect(r).toMatchObject({ street: "Nová 5", dic: "2129999999" });
  });
});
