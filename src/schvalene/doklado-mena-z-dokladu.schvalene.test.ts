/**
 * SCHVÁLENÉ — Patrik, 19. 12. 2026 (pôvodne Jarmila a Patrik 16. 12. 2026,
 * commity 48f238c4 a b5d49458; OMV 2 545,10 Kč).
 *
 * Pri prenose z Doklada (zdroj „import“) platí mena a suma z DOKLADU (ako ju
 * vidí AI), keď Doklado poslalo inú menu a suma je:
 *  - zjavne prepočítaná na eurá (AI suma aspoň 10× väčšia), alebo
 *  - tá istá suma, len s menou EUR (tolerancia max(0,02; 0,5 %)).
 * Iné rozdiely sa nemenia (AI sa mohla pomýliť); iný zdroj ako import sa
 * nemení nikdy. Kurz si Faktero doplní samo.
 *
 * Čistá funkcia `menaZDokladuPriImporte` sa testuje priamo; že ju server
 * pri spracovaní naozaj použije, overuje statická kontrola
 * `nespracovane.server.ts`.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { menaZDokladuPriImporte as f } from "@/lib/faktero/import-mena";

const ai = (currency: unknown, amount_total: unknown) => ({ currency, amount_total });

describe("mena z dokladu pri prenose z Doklada", () => {
  it("suma prepočítaná na eurá → mena a suma z dokladu (OMV 115,42 € vs. 2 545,10 Kč)", () => {
    expect(f("import", { mena: "EUR", celkom: 115.42 }, ai("CZK", 2545.1))).toEqual({ mena: "CZK", celkom: 2545.1 });
  });

  it("hranica 10×: presne 10× áno, tesne pod nie", () => {
    expect(f("import", { mena: "EUR", celkom: 100 }, ai("CZK", 1000))).toEqual({ mena: "CZK", celkom: 1000 });
    expect(f("import", { mena: "EUR", celkom: 100 }, ai("CZK", 999.99))).toBeNull();
  });

  it("tá istá suma s menou EUR → mena z dokladu (aj v tolerancii)", () => {
    expect(f("import", { mena: "EUR", celkom: 2545.1 }, ai("CZK", 2545.1))).toEqual({ mena: "CZK", celkom: 2545.1 });
    // 0,02 pri malej sume
    expect(f("import", { mena: "EUR", celkom: 1 }, ai("CZK", 1.01))).toEqual({ mena: "CZK", celkom: 1.01 });
    expect(f("import", { mena: "EUR", celkom: 1 }, ai("CZK", 1.03))).toBeNull();
    // 0,5 % pri veľkej sume
    expect(f("import", { mena: "EUR", celkom: 1000 }, ai("CZK", 1005))).toEqual({ mena: "CZK", celkom: 1005 });
    expect(f("import", { mena: "EUR", celkom: 1000 }, ai("CZK", 1006))).toBeNull();
  });

  it("chýbajúca mena v údajoch sa berie ako EUR; mena AI bez ohľadu na veľkosť písmen", () => {
    expect(f("import", { celkom: 50 }, ai("czk", 50))).toEqual({ mena: "CZK", celkom: 50 });
    expect(f("import", { mena: "eur", celkom: 50 }, ai("EUR", 500))).toBeNull();
  });

  it("iný rozdiel sumy sa nemení", () => {
    expect(f("import", { mena: "EUR", celkom: 100 }, ai("CZK", 180))).toBeNull();
  });

  it("rovnaká mena, iný zdroj, chýbajúca AI alebo nezmyselné sumy → nič", () => {
    expect(f("import", { mena: "CZK", celkom: 10 }, ai("CZK", 10))).toBeNull();
    expect(f("nahratie", { mena: "EUR", celkom: 10 }, ai("CZK", 10))).toBeNull();
    expect(f("email", { mena: "EUR", celkom: 10 }, ai("CZK", 100))).toBeNull();
    expect(f("import", { mena: "EUR", celkom: 10 }, null)).toBeNull();
    expect(f("import", { mena: "EUR", celkom: 10 }, ai("", 100))).toBeNull();
    expect(f("import", { mena: "EUR", celkom: 0 }, ai("CZK", 100))).toBeNull();
    expect(f("import", { mena: "EUR", celkom: 10 }, ai("CZK", 0))).toBeNull();
    expect(f("import", { mena: "EUR", celkom: 10 }, ai("CZK", "abc"))).toBeNull();
    expect(f("import", { mena: "EUR", celkom: -10 }, ai("CZK", -100))).toBeNull();
  });

  it("server pri spracovaní nespracovaného dokladu opravu použije (statická kontrola)", () => {
    const src = readFileSync(join(__dirname, "..", "lib", "faktero", "nespracovane.server.ts"), "utf8");
    expect(src).toMatch(
      /const\s+oprava\s*=\s*menaZDokladuPriImporte\(\s*r\.zdroj\s*,\s*udaje\s*,\s*ai\s*\);\s*if\s*\(\s*oprava\s*\)\s*udaje\s*=\s*\{\s*\.\.\.udaje\s*,\s*\.\.\.oprava\s*\}/,
    );
  });
});
