import { describe, expect, it } from "vitest";
import { akcieFakturyAppky, nazovSuboruPdf, typDokladu, type FakturaAppky } from "./akcie-faktury-appky";
import { cielSpat } from "./spat-android";

/*
  Kontrola appky 18. 12. 2026 (Patrik): odoslaná, uhradená a odovzdaná
  faktúra sa stornuje, nie maže; zmazať len koncept a vystavenú neodoslanú.
*/
const DNES = "2026-12-18";
const f = (o: Partial<FakturaAppky> = {}): FakturaAppky => ({
  status: "issued",
  type: "regular",
  issue_date: "2026-12-10",
  due_date: "2026-12-24",
  ...o,
});

describe("akcie faktúry v appke podľa stavu", () => {
  it("koncept: zmazať, nie storno, nie úhrada, e-mail áno", () => {
    const a = akcieFakturyAppky(f({ status: "draft" }), DNES);
    expect(a).toMatchObject({ zmazat: true, stornovat: false, uhradena: false, odoslaneInak: false, email: true });
  });

  it("vystavená neodoslaná: zmazať, odoslané inak, uhradená", () => {
    const a = akcieFakturyAppky(f(), DNES);
    expect(a).toMatchObject({ zmazat: true, stornovat: false, uhradena: true, odoslaneInak: true, neuhradena: false });
  });

  it("odoslaná e-mailom: storno namiesto zmazania", () => {
    const a = akcieFakturyAppky(f({ status: "sent", sent_at: "2026-12-11T08:00:00Z" }), DNES);
    expect(a).toMatchObject({ zmazat: false, stornovat: true, odoslaneInak: false, uhradena: true });
  });

  it("po eFaktúre storno; zlyhaná eFaktúra sa za odoslanie nepočíta", () => {
    const ef = (stav: any) => ({ stav, kedy: null, odoslana: null, kanal: null, pokusov: 1 });
    expect(akcieFakturyAppky(f({ efaktura: ef("dorucena") }), DNES)).toMatchObject({ zmazat: false, stornovat: true });
    expect(akcieFakturyAppky(f({ efaktura: ef("zlyhala") }), DNES)).toMatchObject({ zmazat: true, stornovat: false });
  });

  it("uhradená: storno a neuhradená, nie úhrada ani zmazanie", () => {
    const a = akcieFakturyAppky(f({ status: "paid", paid_at: "2026-12-12T00:00:00Z" }), DNES);
    expect(a).toMatchObject({ zmazat: false, stornovat: true, uhradena: false, neuhradena: true });
  });

  it("stornovaná: nič okrem čítania, ani e-mail (#13), ani úhrada (#14)", () => {
    const a = akcieFakturyAppky(f({ status: "cancelled" }), DNES);
    expect(a).toEqual({
      zmazat: false,
      stornovat: false,
      uhradena: false,
      neuhradena: false,
      odoslaneInak: false,
      email: false,
      upomienka: false,
    });
  });

  it("odovzdaná do Pohody sa nemaže, len stornuje", () => {
    const a = akcieFakturyAppky(f({ exported_at: "2026-12-15T10:00:00Z" }), DNES);
    expect(a).toMatchObject({ zmazat: false, stornovat: true });
  });

  it("v uzavretom období ani zmazať, ani stornovať — úhrada áno", () => {
    const a = akcieFakturyAppky(f({ status: "sent", locked_until: "2026-11-30", issue_date: "2026-11-20" }), DNES);
    expect(a).toMatchObject({ zmazat: false, stornovat: false, uhradena: true });
    // Faktúra po uzávierke je voľná.
    expect(akcieFakturyAppky(f({ locked_until: "2026-11-30" }), DNES).zmazat).toBe(true);
  });

  it("upomienka po splatnosti, nie pri daňovom doklade k platbe ani dobropise", () => {
    expect(akcieFakturyAppky(f({ due_date: "2026-12-01" }), DNES).upomienka).toBe(true);
    expect(akcieFakturyAppky(f({ due_date: "2026-12-01", type: "advance_payment" }), DNES).upomienka).toBe(false);
    expect(akcieFakturyAppky(f({ due_date: "2026-12-01", type: "credit_note" }), DNES).upomienka).toBe(false);
    expect(akcieFakturyAppky(f({ due_date: "2026-12-24" }), DNES).upomienka).toBe(false);
  });

  it("zmazaná faktúra nemá žiadnu akciu", () => {
    const a = akcieFakturyAppky(f({ deleted_at: "2026-12-12T00:00:00Z" }), DNES);
    expect(Object.values(a).every((v) => v === false)).toBe(true);
  });
});

describe("odznak typu dokladu", () => {
  it("zálohová, doklad k platbe a dobropis majú odznak, bežná nie", () => {
    expect(typDokladu("proforma")).toBe("faktury.typ.zalohova");
    expect(typDokladu("advance_payment")).toBe("faktury.typ.dokladKPlatbe");
    expect(typDokladu("credit_note")).toBe("faktury.typ.dobropis");
    expect(typDokladu("regular")).toBeNull();
  });
});

describe("názov súboru PDF (#12)", () => {
  it("lomku a nepovolené znaky nahradí", () => {
    expect(nazovSuboruPdf("2026/001")).toBe("2026-001.pdf");
    expect(nazovSuboruPdf('FA:12*?"<>|x')).toBe("FA-12-x.pdf");
    expect(nazovSuboruPdf("  ")).toBe("doklad.pdf");
    expect(nazovSuboruPdf(null, "faktura")).toBe("faktura.pdf");
    expect(nazovSuboruPdf("20260015")).toBe("20260015.pdf");
  });
});

describe("Android Späť (#11)", () => {
  it("na Domove minimalizuje, z opravy ide do zoznamu a pýta sa", () => {
    expect(cielSpat("prehlad", "prehlad")).toEqual({ akcia: "minimalizuj" });
    expect(cielSpat("upravaFaktury", "prehlad")).toEqual({ akcia: "prejdi", krok: "faktury", opytatSa: true });
    expect(cielSpat("novaFaktura", "prehlad")).toEqual({ akcia: "prejdi", krok: "prehlad", opytatSa: true });
    expect(cielSpat("faktury", "prehlad")).toEqual({ akcia: "prejdi", krok: "prehlad", opytatSa: false });
    expect(cielSpat("nacitavam", "prehlad")).toEqual({ akcia: "nic" });
  });
});
