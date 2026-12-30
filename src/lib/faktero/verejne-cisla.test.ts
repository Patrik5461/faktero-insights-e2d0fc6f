import { describe, expect, it } from "vitest";
import {
  formatDokladov,
  formatFiriem,
  formatObjemu,
  jeNeskutocnaFirma,
  sumaVEur,
  suCislaPlatne,
} from "./verejne-cisla";

// Intl dáva medzi tisíce nezalomiteľnú (úzku) medzeru — porovnáva sa s obyčajnou.
const m = (s: string | null) => (s == null ? s : s.replace(/[  ]/g, " "));

describe("doklady — nadol na tisíce s +", () => {
  it("zaokrúhľuje nadol, nie matematicky", () => {
    expect(m(formatDokladov(34_805, "sk"))).toBe("34 000+");
    expect(m(formatDokladov(34_999, "sk"))).toBe("34 000+");
    expect(m(formatDokladov(35_000, "sk"))).toBe("35 000+");
    expect(m(formatDokladov(1_000, "sk"))).toBe("1 000+");
  });
  it("formát podľa jazyka", () => {
    expect(m(formatDokladov(34_805, "cs"))).toBe("34 000+");
    expect(formatDokladov(34_805, "de")).toBe("34.000+");
  });
  it("malé čísla neukážu 0+", () => {
    expect(formatDokladov(870, "sk")).toBe("800+");
    expect(formatDokladov(42, "sk")).toBe("42");
  });
});

describe("objem — nadol na milióny, pod milión na tisíce", () => {
  it("milióny", () => {
    expect(m(formatObjemu(11_006_727.98, "sk"))).toBe("11 mil. €");
    expect(m(formatObjemu(11_999_999, "cs"))).toBe("11 mil. €");
    expect(m(formatObjemu(11_006_727, "de"))).toBe("11 Mio. €");
    expect(m(formatObjemu(1_000_000, "sk"))).toBe("1 mil. €");
    expect(m(formatObjemu(1_250_000_000, "sk"))).toBe("1 250 mil. €");
    expect(m(formatObjemu(1_250_000_000, "de"))).toBe("1.250 Mio. €");
  });
  it("pod milión v tisícoch nadol", () => {
    expect(m(formatObjemu(999_999, "sk"))).toBe("999 tis. €");
    expect(m(formatObjemu(980_400, "de"))).toBe("980 Tsd. €");
  });
  it("pod tisíc alebo nezmysel → časť sa vynechá", () => {
    expect(formatObjemu(999, "sk")).toBeNull();
    expect(formatObjemu(Number.NaN, "sk")).toBeNull();
    expect(formatObjemu(-5_000_000, "sk")).toBeNull();
  });
  it("jednotka sa nezalomí", () => {
    expect(formatObjemu(11_000_000, "sk")).toBe("11 mil. €");
  });
});

describe("firmy", () => {
  it("počet v jazyku", () => {
    expect(formatFiriem(150, "sk")).toBe("150");
    expect(formatFiriem(1250, "de")).toBe("1.250");
  });
  it("testovacie kópie, demo a QA firmy sa nerátajú", () => {
    expect(jeNeskutocnaFirma({ name: "Test – Sama s.r.o.", testovacia_pre: "x" })).toBe(true);
    for (const n of [
      "Demo QA 2 s.r.o.",
      "QA Česká s.r.o.",
      "Faktero Demo s.r.o.",
      "Test",
      "test2",
      "Testovacia firma",
      "Test Zmazanie s.r.o.",
    ])
      expect(jeNeskutocnaFirma({ name: n }), n).toBe(true);
  });
  it("skutočné firmy s podobným názvom ostanú", () => {
    for (const n of ["Testa s.r.o.", "Qatar Trade s.r.o.", "Demolex a.s.", "Tobify s.r.o.", "Atest s.r.o."])
      expect(jeNeskutocnaFirma({ name: n }), n).toBe(false);
  });
});

describe("suma v EUR", () => {
  it("total_eur má prednosť, EUR berie total, iná mena delí kurzom", () => {
    expect(sumaVEur({ total: 100, total_eur: 4, currency: "CZK" })).toBe(4);
    expect(sumaVEur({ total: "123.40", currency: "EUR" })).toBeCloseTo(123.4);
    expect(sumaVEur({ total: 2440, currency: "CZK", exchange_rate: 24.4 })).toBeCloseTo(100);
    expect(sumaVEur({ total: 2440, currency: "CZK", exchange_rate: null })).toBe(0);
  });
});

describe("platnosť odpovede", () => {
  it("chyba alebo nuly → pás sa skryje", () => {
    expect(suCislaPlatne(null)).toBe(false);
    expect(suCislaPlatne({ firmy: 0, doklady: 0, objemEur: 0 })).toBe(false);
    expect(suCislaPlatne({ firmy: 150, doklady: 34_805, objemEur: 11e6 })).toBe(true);
  });
});
