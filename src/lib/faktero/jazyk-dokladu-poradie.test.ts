import { describe, expect, it } from "vitest";
import { jazykFirmyDokladov, popisky, vyberJazykDokladu } from "./faktura-jazyk";
import { jazykFaktury } from "./email-jazyk";
import { hlavickaPdfPonuky, jazykPonuky, predvolenyMailPonuky } from "./ponuka-jazyk";

/*
  Predvolený jazyk dokladov (Tony 9. 12. 2026): ručná voľba > odberateľ >
  firma (Vzhľad faktúry) > krajina firmy.
*/
describe("vyberJazykDokladu — poradie", () => {
  const firma = { invoice_language: "en", country: "SK" };

  it("ručná voľba prebíja odberateľa aj firmu", () => {
    expect(vyberJazykDokladu({ rucne: "hu", odberatel: { invoice_language: "de" }, firma })).toBe("hu");
  });

  it("odberateľ prebíja firmu", () => {
    expect(vyberJazykDokladu({ odberatel: { invoice_language: "de" }, firma })).toBe("de");
  });

  it("bez odberateľa platí jazyk firmy", () => {
    expect(vyberJazykDokladu({ odberatel: { invoice_language: null }, firma })).toBe("en");
    expect(vyberJazykDokladu({ firma })).toBe("en");
  });

  it("bez jazyka firmy rozhoduje krajina firmy", () => {
    expect(vyberJazykDokladu({ firma: { country: "DE" } })).toBe("de");
    expect(vyberJazykDokladu({ firma: { country: "CZ" } })).toBe("cs");
    expect(vyberJazykDokladu({ firma: { country: "SK" } })).toBe("sk");
    expect(vyberJazykDokladu({})).toBe("sk");
  });

  it("neplatné hodnoty sa preskočia", () => {
    expect(
      vyberJazykDokladu({
        rucne: "xx",
        odberatel: { invoice_language: "" },
        firma: { invoice_language: "fr", country: "CZ" },
      }),
    ).toBe("cs");
    expect(vyberJazykDokladu({ rucne: "", odberatel: { invoice_language: "pl" }, firma })).toBe("en");
  });
});

describe("jazykFirmyDokladov", () => {
  it("nastavený jazyk firmy má prednosť pred krajinou", () => {
    expect(jazykFirmyDokladov({ invoice_language: "en", country: "DE" })).toBe("en");
  });
  it("bez nastavenia podľa krajiny", () => {
    expect(jazykFirmyDokladov({ invoice_language: null, country: "DE" })).toBe("de");
    expect(jazykFirmyDokladov({ country: "CZ" })).toBe("cs");
    expect(jazykFirmyDokladov(null)).toBe("sk");
  });
  it("neplatný jazyk firmy sa ignoruje", () => {
    expect(jazykFirmyDokladov({ invoice_language: "fr", country: "SK" })).toBe("sk");
  });
});

describe("jazykFaktury (mail) — jazyk firmy", () => {
  it("faktúra bez jazyka dostane jazyk firmy", () => {
    expect(jazykFaktury({ language: null }, { country: "SK", invoice_language: "de" })).toBe("de");
  });
  it("jazyk faktúry prebíja jazyk firmy", () => {
    expect(jazykFaktury({ language: "cs" }, { country: "SK", invoice_language: "de" })).toBe("cs");
  });
  it("bez jazyka firmy ostáva krajina", () => {
    expect(jazykFaktury({ language: null }, { country: "DE", invoice_language: null })).toBe("de");
  });
});

describe("cenová ponuka v jazyku ponuky", () => {
  const ponuka = {
    quote_number: "CP-2026-0007",
    issue_date: "2026-12-09",
    valid_until: "2027-01-08",
    currency: "EUR",
    status: "sent",
  };

  it("jazyk ponuky > jazyk firmy > krajina", () => {
    expect(jazykPonuky({ language: "hu" }, { invoice_language: "de", country: "SK" })).toBe("hu");
    expect(jazykPonuky({ language: null }, { invoice_language: "de", country: "SK" })).toBe("de");
    expect(jazykPonuky({}, { country: "CZ" })).toBe("cs");
  });

  it("po anglicky", () => {
    const h = hlavickaPdfPonuky({ ...ponuka, language: "en" }, { country: "SK" });
    expect(h.jazyk).toBe("en");
    expect(h.documentLabel).toBe("QUOTATION");
    expect(h.numberLabel).toBe("No. CP-2026-0007");
    expect(h.metaOverride).toEqual([
      ["Issue date", "09/12/2026"],
      ["Valid until", "08/01/2027"],
      ["Currency", "EUR"],
      ["Status", "Sent"],
    ]);
  });

  it("po nemecky", () => {
    const h = hlavickaPdfPonuky({ ...ponuka, language: "de", status: "accepted" }, { country: "SK" });
    expect(h.documentLabel).toBe("ANGEBOT");
    expect(h.numberLabel).toBe("Nr. CP-2026-0007");
    expect(h.metaOverride.map((r) => r[0])).toEqual([
      popisky("de").datumVystavenia,
      "Gültig bis",
      "Währung",
      "Status",
    ]);
    expect(h.metaOverride[1][1]).toBe("08.01.2027");
    expect(h.metaOverride[3][1]).toBe("Angenommen");
  });

  it("slovenská ponuka ostáva, ako bola", () => {
    const h = hlavickaPdfPonuky(ponuka, { country: "SK" });
    expect(h.documentLabel).toBe("CENOVÁ PONUKA");
    expect(h.numberLabel).toBe("č. CP-2026-0007");
    expect(h.metaOverride).toEqual([
      ["Dátum vystavenia", "9. 12. 2026"],
      ["Platnosť do", "8. 1. 2027"],
      ["Mena", "EUR"],
      ["Stav", "Odoslaná"],
    ]);
  });

  it("každý jazyk má preložené popisky ponuky", () => {
    for (const j of ["sk", "cs", "en", "de", "hu"]) {
      const p = popisky(j);
      expect(p.platnostDo).toBeTruthy();
      expect(p.mena).toBeTruthy();
      expect(p.stav).toBeTruthy();
      expect(Object.keys(p.stavyPonuky).sort()).toEqual(
        ["accepted", "converted", "draft", "expired", "rejected", "sent"],
      );
    }
    expect(popisky("cs").platnostDo).toBe("Platnost do");
    expect(popisky("hu").stavyPonuky.sent).toBe("Elküldve");
  });

  it("predvolený mail ponuky v jazyku ponuky", () => {
    expect(predvolenyMailPonuky("sk").predmet).toBe("Cenová ponuka {quote_number}");
    expect(predvolenyMailPonuky("de").predmet).toBe("Angebot {quote_number}");
    expect(predvolenyMailPonuky("en").text).toContain("{quote_number}");
  });
});
