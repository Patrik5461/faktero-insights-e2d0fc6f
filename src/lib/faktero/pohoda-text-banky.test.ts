import { describe, it, expect } from "vitest";
import { textPohybuPrePohodu, ucelZPopisu } from "./pohoda-text-banky";

describe("text bankového pohybu pre POHODU", () => {
  it("holé IBAN nahradí protiúčtom", () => {
    expect(textPohybuPrePohodu({ smer: "vydaj", popis: "IBAN SK6009000000000460250828" })).toBe(
      "Platba z účtu",
    );
    expect(
      textPohybuPrePohodu({ smer: "vydaj", popis: "IBAN", protiucet: "SK6009000000000460250828", vs: "123" }),
    ).toBe("Platba na účet SK6009000000000460250828 (VS 123)");
  });
  it("protistrana na začiatku, bankové šablóny preč", () => {
    expect(
      textPohybuPrePohodu({ smer: "vydaj", popis: "SEPA Okamzita platba", protistrana: "Socialna poistovna", vs: "1005249443" }),
    ).toBe("Socialna poistovna (VS 1005249443)");
    expect(
      textPohybuPrePohodu({ smer: "vydaj", popis: "Uhrada faktury: 20260012 · IBAN LT453250014213145807", protistrana: "Dodavatel s.r.o." }),
    ).toBe("Dodavatel s.r.o. – Uhrada faktury: 20260012");
    expect(
      textPohybuPrePohodu({ smer: "vydaj", popis: "Platba 8180/000000-7000155733", protistrana: "DÔVERA zdravotná poisťovňa, a.s.", vs: "5684043800" }),
    ).toBe("DÔVERA zdravotná poisťovňa, a.s. (VS 5684043800)");
  });
  it("názov už v popise sa neopakuje", () => {
    expect(
      textPohybuPrePohodu({ smer: "prijem", popis: "BYVAJLEPSIE s. r. o. Trzby za poskytnute sluzby", protistrana: "BYVAJLEPSIE s. r. o." }),
    ).toBe("BYVAJLEPSIE s. r. o. – Trzby za poskytnute sluzby");
  });
  it("zmysluplný popis bez protistrany ostane", () => {
    expect(textPohybuPrePohodu({ smer: "vydaj", popis: "Poplatok za balík" })).toBe("Poplatok za balík");
    expect(ucelZPopisu("SEPA Okamzita platba")).toBe("");
  });
  it("skráti na 96 znakov", () => {
    expect(textPohybuPrePohodu({ smer: "vydaj", popis: "x".repeat(200), protistrana: "Firma" }).length).toBe(96);
  });
});
