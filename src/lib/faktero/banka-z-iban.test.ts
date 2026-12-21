import { describe, expect, it } from "vitest";
import { kratkyNazovBanky, nazovBanky } from "./banka-z-iban";

describe("nazovBanky", () => {
  it("podľa kódu v IBAN, aj keď je účet pripojený cez inú banku", () => {
    expect(nazovBanky("SK20 7500 0000 0040 3444 9488", "tatrabanka")).toBe(
      "Československá obchodná banka, a.s.",
    );
    expect(nazovBanky("SK3111000000002612345678", "tatrabanka")).toBe("Tatra banka, a.s.");
    expect(nazovBanky("CZ0420100000002600000000", "tatrabanka")).toBe("Fio banka, a.s.");
  });
  it("bez IBAN podľa poskytovateľa, inak null", () => {
    expect(nazovBanky(null, "wise")).toBe("Wise");
    expect(nazovBanky("DE89370400440532013000", null)).toBeNull();
  });
});

describe("kratkyNazovBanky", () => {
  it("krátky názov podľa kódu banky v SK aj CZ IBAN-e", () => {
    expect(kratkyNazovBanky("SK14 1100 0000 0029 1234 5678")).toBe("Tatra banka");
    expect(kratkyNazovBanky("SK18 1111 0000 0012 3456 7890")).toBe("UniCredit Bank");
    expect(kratkyNazovBanky("sk3102000000001234567890")).toBe("VÚB banka");
    expect(kratkyNazovBanky("SK8975000000000012345671")).toBe("ČSOB");
    expect(kratkyNazovBanky("SK0559000000001234567890")).toBe("Prvá stavebná sporiteľňa");
    expect(kratkyNazovBanky("CZ6508000000192000145399")).toBe("Česká spořitelna");
    expect(kratkyNazovBanky("CZ0420100000002600000000")).toBe("Fio banka");
  });
  it("pri SK/CZ IBAN-e rozhoduje kód, nie sprostredkovateľ pripojenia", () => {
    expect(kratkyNazovBanky("SK2075000000004034449488", "tatrabanka")).toBe("ČSOB");
    expect(kratkyNazovBanky("SK2099990000004034449488", "tatrabanka")).toBeNull();
  });
  it("cudzí IBAN alebo bez IBAN podľa poskytovateľa, inak null", () => {
    expect(kratkyNazovBanky("BE68539007547034", "wise")).toBe("Wise");
    expect(kratkyNazovBanky("LT121000011101001000", "revolut")).toBe("Revolut");
    expect(kratkyNazovBanky(null, "wallester")).toBe("Wallester");
    expect(kratkyNazovBanky("DE89370400440532013000", null)).toBeNull();
    expect(kratkyNazovBanky("DE89370400440532013000", "email")).toBeNull();
    expect(kratkyNazovBanky("", null)).toBeNull();
  });
});
