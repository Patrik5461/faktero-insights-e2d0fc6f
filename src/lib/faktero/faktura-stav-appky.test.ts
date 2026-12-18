import { describe, expect, it } from "vitest";
import {
  casUhrady,
  prekazkaDatumuUhrady,
  menaZalohySedi,
  platnaMena,
  prekazkaNeuhradenej,
  prekazkaOdoslanejInak,
  prekazkaStorna,
  prekazkaUhrady,
  stavPoNeuhradenej,
  zlucZoznamFaktur,
  zostavaNaUhradu,
} from "./faktura-stav-appky";

describe("storno z appky (ako web)", () => {
  const f = { status: "sent", issue_date: "2026-11-10", delivery_date: "2026-11-10", datum_dph: "2026-11-10" };
  it("odoslanú, uhradenú aj koncept stornovať smie", () => {
    expect(prekazkaStorna(f, null)).toBeNull();
    expect(prekazkaStorna({ ...f, status: "paid" }, null)).toBeNull();
    expect(prekazkaStorna({ ...f, status: "draft" }, "2026-11-30")).toBeNull();
  });
  it("odmietne stornovanú, zmazanú a uzavreté obdobie", () => {
    expect(prekazkaStorna({ ...f, status: "cancelled" }, null)).toMatch(/už je stornovaná/);
    expect(prekazkaStorna({ ...f, deleted_at: "2026-12-01" }, null)).toMatch(/v koši/);
    expect(prekazkaStorna(f, "2026-11-30")).toMatch(/uzavretého obdobia/);
    expect(prekazkaStorna(f, "2026-10-31")).toBeNull();
  });
});

describe("neuhradená a odoslaná inak", () => {
  it("neuhradená len z uhradenej; vráti odoslanú/vystavenú podľa sent_at", () => {
    expect(prekazkaNeuhradenej({ status: "paid" })).toBeNull();
    expect(prekazkaNeuhradenej({ status: "sent" })).toMatch(/len uhradená/);
    expect(prekazkaNeuhradenej({ status: "paid", deleted_at: "x" })).toMatch(/v koši/);
    expect(stavPoNeuhradenej({ sent_at: "2026-12-01T10:00:00Z" })).toBe("sent");
    expect(stavPoNeuhradenej({ sent_at: null })).toBe("issued");
  });
  it("odoslaná inak len z vystavenej", () => {
    expect(prekazkaOdoslanejInak({ status: "issued" })).toBeNull();
    expect(prekazkaOdoslanejInak({ status: "sent" })).toMatch(/už je označená/);
    expect(prekazkaOdoslanejInak({ status: "draft" })).toMatch(/Koncept/);
    expect(prekazkaOdoslanejInak({ status: "cancelled" })).toMatch(/Stornovaná/);
    expect(prekazkaOdoslanejInak({ status: "paid" })).toMatch(/len vystavená/);
  });
});

describe("úhrada z appky", () => {
  it("koncept a storno odmietne zrozumiteľne", () => {
    expect(prekazkaUhrady({ status: "draft" })).toMatch(/Koncept najprv vystavte/);
    expect(prekazkaUhrady({ status: "cancelled" })).toMatch(/Stornovanú/);
    expect(prekazkaUhrady({ status: "issued" })).toBeNull();
  });
  it("dátum úhrady: dnes = teraz, minulý deň = poludnie UTC, budúci odmietne", () => {
    const teraz = new Date("2026-12-18T09:15:00Z");
    expect(casUhrady(undefined, "2026-12-18", teraz)).toBe(teraz.toISOString());
    expect(casUhrady("2026-12-18", "2026-12-18", teraz)).toBe(teraz.toISOString());
    expect(casUhrady("2026-12-10", "2026-12-18", teraz)).toBe("2026-12-10T12:00:00.000Z");
    expect(() => casUhrady("2026-12-19", "2026-12-18", teraz)).toThrow(/budúcnosti/);
    expect(() => casUhrady("18.12.2026", "2026-12-18", teraz)).toThrow(/platný/);
  });
});

describe("mena faktúry a zálohy", () => {
  it("mena len zo zoznamu, malé písmená prejdú", () => {
    expect(platnaMena("usd")).toBe("USD");
    expect(platnaMena("EUR")).toBe("EUR");
    // Platný ISO kód mimo ponuky MENY sa prijme.
    expect(platnaMena(" nok ")).toBe("NOK");
    expect(platnaMena("AUD")).toBe("AUD");
    expect(() => platnaMena("E1R")).toThrow(/Neznáma mena/);
    expect(() => platnaMena("XYZ")).toThrow(/Neznáma mena/);
    expect(() => platnaMena("EURO")).toThrow(/Neznáma mena/);
  });
  it("záloha bez meny je v mene firmy", () => {
    expect(menaZalohySedi(null, "EUR", "EUR")).toBe(true);
    expect(menaZalohySedi(null, "CZK", "EUR")).toBe(false);
    expect(menaZalohySedi("czk", "CZK", "EUR")).toBe(true);
    expect(menaZalohySedi("USD", "EUR", "EUR")).toBe(false);
  });
});

describe("zoznam faktúr pre appku", () => {
  it("otvorené + najnovšie bez duplicít, zoradené od najnovšej", () => {
    const najnovsie = [
      { id: "c", issue_date: "2026-12-10", invoice_number: "3" },
      { id: "b", issue_date: "2026-12-01", invoice_number: "2" },
    ];
    const otvorene = [
      { id: "b", issue_date: "2026-12-01", invoice_number: "2" },
      { id: "a", issue_date: "2025-01-05", invoice_number: "1" },
    ];
    expect(zlucZoznamFaktur(otvorene, najnovsie).map((f) => f.id)).toEqual(["c", "b", "a"]);
  });
  it("zostáva k úhrade po zálohe aj čiastočnej úhrade", () => {
    expect(zostavaNaUhradu({ total: 1000, advance_amount: 300 }, 0)).toBe(700);
    expect(zostavaNaUhradu({ total: 1000, advance_amount: 300 }, 200)).toBe(500);
    expect(zostavaNaUhradu({ total: 100, advance_amount: null }, 150)).toBe(0);
  });
});

describe("prekazkaDatumuUhrady", () => {
  it("odmietne deň úhrady pred dňom vystavenia", () => {
    expect(prekazkaDatumuUhrady("2026-12-05", "2026-12-10")).toBe(
      "Dátum úhrady (5. 12. 2026) nemôže byť pred dátumom vystavenia faktúry (10. 12. 2026).",
    );
  });
  it("ten istý alebo neskorší deň, prípadne bez dátumu, prejde", () => {
    expect(prekazkaDatumuUhrady("2026-12-10", "2026-12-10")).toBeNull();
    expect(prekazkaDatumuUhrady("2026-12-11", "2026-12-10")).toBeNull();
    expect(prekazkaDatumuUhrady(null, "2026-12-10")).toBeNull();
    expect(prekazkaDatumuUhrady("2026-12-05", null)).toBeNull();
  });
});

describe("záloha bez meny pri vystavení (vystavFakturuFn)", () => {
  it("je v domácej mene podľa krajiny firmy, nie v default_currency", async () => {
    const { readFileSync } = await import("node:fs");
    const s = readFileSync(new URL("./faktura-vystavenie.functions.ts", import.meta.url), "utf8");
    expect(s).toContain("const menaFirmy = domacaMena(firma?.country);");
    expect(s).not.toMatch(/menaFirmy = [^;]*default_currency/);
    // CZ firma s predvolenou menou EUR: záloha bez meny je v CZK → na faktúru v EUR nesedí.
    const { domacaMena } = await import("./kurzy");
    expect(menaZalohySedi(null, "EUR", domacaMena("CZ"))).toBe(false);
    expect(menaZalohySedi(null, "CZK", domacaMena("CZ"))).toBe(true);
  });
});
