import { describe, expect, it } from "vitest";
import {
  doplnPrazdne,
  kontaktyZRaw,
  predvyplnZVstupu,
  rozpoznajIdentifikator,
} from "./partner-zo-vstupu";

describe("rozpoznajIdentifikator", () => {
  it("8 číslic aj s medzerami je IČO", () => {
    expect(rozpoznajIdentifikator("36421928")).toEqual({ ico: "36421928" });
    expect(rozpoznajIdentifikator(" 36 421 928 ")).toEqual({ ico: "36421928" });
    expect(rozpoznajIdentifikator("36 421 928")).toEqual({ ico: "36421928" });
    expect(rozpoznajIdentifikator("IČO: 36 421 928")).toEqual({ ico: "36421928" });
  });
  it("staršie 6-miestne IČO", () => {
    expect(rozpoznajIdentifikator("151 653")).toEqual({ ico: "151653" });
  });
  it("10 číslic je slovenské DIČ", () => {
    expect(rozpoznajIdentifikator("2020 1234 56")).toEqual({ dic: "2020123456", country: "SK" });
  });
  it("SK + 10 číslic je IČ DPH aj DIČ", () => {
    expect(rozpoznajIdentifikator("sk 2020123456")).toEqual({
      ic_dph: "SK2020123456",
      dic: "2020123456",
      country: "SK",
    });
  });
  it("CZ DIČ s 8 číslicami nesie aj IČO", () => {
    expect(rozpoznajIdentifikator("CZ45274649")).toEqual({
      dic: "CZ45274649",
      ico: "45274649",
      country: "CZ",
    });
    expect(rozpoznajIdentifikator("CZ7801011234")).toEqual({ dic: "CZ7801011234", country: "CZ" });
  });
  it("názov, e-mail, krátke či dlhé číslo nie sú identifikátor", () => {
    for (const t of ["Alza.cz a.s.", "info@firma.sk", "12345", "123456789", "12345678901", "", "SK123", "DE123456789"])
      expect(rozpoznajIdentifikator(t)).toBeNull();
  });
});

describe("predvyplnZVstupu", () => {
  it("IČO ide do IČO, nie do názvu", () => {
    expect(predvyplnZVstupu("36 421 928", { nazov: true })).toEqual({ ico: "36421928" });
  });
  it("text ide do názvu len keď sa to chce", () => {
    expect(predvyplnZVstupu("  Gamma s.r.o. ", { nazov: true })).toEqual({ name: "Gamma s.r.o." });
    expect(predvyplnZVstupu("Gamma s.r.o.")).toEqual({});
    expect(predvyplnZVstupu("", { nazov: true })).toEqual({});
  });
});

describe("doplnPrazdne", () => {
  it("doplní len prázdne polia a nič neprepíše", () => {
    const prev = { name: "Moja", email: "", phone: "  ", iban: null as string | null, city: "Nitra" };
    const out = doplnPrazdne(prev, {
      name: "Z registra",
      email: "info@x.sk",
      phone: "+421 900 000 000",
      iban: "SK3112000000198742637541",
      city: "Bratislava",
    });
    expect(out).toEqual({
      name: "Moja",
      email: "info@x.sk",
      phone: "+421 900 000 000",
      iban: "SK3112000000198742637541",
      city: "Nitra",
    });
  });
  it("prázdne hodnoty doplnku ignoruje a bez zmeny vráti ten istý objekt", () => {
    const prev = { email: "", phone: "" };
    expect(doplnPrazdne(prev, { email: null, phone: "" })).toBe(prev);
  });
});

describe("kontaktyZRaw", () => {
  it("berie len to, čo odpoveď naozaj má", () => {
    expect(kontaktyZRaw({ Ico: "36421928", Name: "X" })).toEqual({
      email: null,
      phone: null,
      web: null,
      iban: null,
    });
    expect(
      kontaktyZRaw({ Email: "info@x.sk", Phone: "+421 2 123 456", AccountNumber: "SK10 0200 0000 0029 1256 7551" }),
    ).toEqual({ email: "info@x.sk", phone: "+421 2 123 456", web: null, iban: "SK1002000000002912567551" });
  });
  it("neplatné hodnoty zahodí", () => {
    expect(kontaktyZRaw({ Email: "nie-je-email", Phone: "123", AccountNumber: "29125675/0200" })).toEqual({
      email: null,
      phone: null,
      web: null,
      iban: null,
    });
    expect(kontaktyZRaw(null).email).toBeNull();
  });
});
