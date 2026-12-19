/**
 * SCHVÁLENÉ — Patrik, 19. 12. 2026 (pôvodne Tony, Jarmila, Timotea 15. 12. 2026,
 * commity c4938129, 9d446da3, cd58a1a0).
 *
 * Export do Pohody:
 *  - „Prenesené z Doklada.“ nejde do Pohody VÔBEC — ani do Poznámky (note),
 *    ani do Textu, ani do internej poznámky (intNote).
 *  - „Prišlo e-mailom od …“ nejde do Poznámky ani do Textu; dohodnuté je,
 *    že ide LEN do internej poznámky (pri predvolenom formáte „interna“).
 *
 * Čisté funkcie (`poznamkaBezPovodu`, `internaPoznamka`, `popisZPoznamky`)
 * sa testujú priamo; že ich export.server.ts naozaj použije pre `note`
 * a `intNote`, overuje statická kontrola zdrojového kódu (export inak
 * potrebuje DB).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { internaPoznamka, poznamkaBezPovodu } from "@/lib/faktero/export-nastavenia";
import { popisZPoznamky } from "@/lib/faktero/text-dokladu";

const DOKLADO = "Prenesené z Doklada.";
const MAIL = "Prišlo e-mailom od x@y.sk, predmet „november 2“.";

describe("Poznámka (note) do Pohody", () => {
  it("„Prenesené z Doklada.“ vypadne — samostatne, v riadku aj za bodkou vo vete", () => {
    expect(poznamkaBezPovodu(DOKLADO)).toBe("");
    expect(poznamkaBezPovodu("Prenesené z Doklada")).toBe("");
    expect(poznamkaBezPovodu("poistne\nPrenesené z Doklada.")).toBe("poistne");
    expect(poznamkaBezPovodu("poistne. Prenesené z Doklada.")).toBe("poistne.");
    expect(poznamkaBezPovodu("Prenesené z Doklada.\r\nnájom")).toBe("nájom");
  });

  it("„Prišlo e-mailom …“ vypadne", () => {
    expect(poznamkaBezPovodu("Prišlo e-mailom")).toBe("");
    expect(poznamkaBezPovodu(MAIL)).toBe("");
    expect(poznamkaBezPovodu(`poistne\n${MAIL}`)).toBe("poistne");
    expect(poznamkaBezPovodu(`${MAIL}\n${DOKLADO}`)).toBe("");
  });

  it("vlastný text ostane; prázdne vstupy dajú prázdny reťazec", () => {
    expect(poznamkaBezPovodu("poistne za 12/2026")).toBe("poistne za 12/2026");
    expect(poznamkaBezPovodu(null)).toBe("");
    expect(poznamkaBezPovodu(undefined)).toBe("");
  });
});

describe("Text dokladu do Pohody", () => {
  it("systémové vety nie sú popisom dokladu", () => {
    expect(popisZPoznamky(DOKLADO)).toBeNull();
    expect(popisZPoznamky(MAIL)).toBeNull();
    expect(popisZPoznamky(`${MAIL}\n${DOKLADO}`)).toBeNull();
    expect(popisZPoznamky(`poistne\n${DOKLADO}`)).toBe("poistne");
    expect(popisZPoznamky(`poistne\n${MAIL}`)).toBe("poistne");
  });
});

describe("Interná poznámka (intNote) do Pohody", () => {
  it("predvolený formát: pôvod z e-mailu áno, „Prenesené z Doklada.“ nie", () => {
    expect(internaPoznamka({ int_poznamka: "", note: MAIL }, "interna")).toBe(MAIL);
    expect(internaPoznamka({ int_poznamka: "kontrola", note: MAIL }, "interna")).toBe(`kontrola · ${MAIL}`);
    expect(internaPoznamka({ int_poznamka: "", note: DOKLADO }, "interna")).toBe("");
    expect(internaPoznamka({ int_poznamka: "kontrola", note: `poistne\n${DOKLADO}` }, "interna")).toBe("kontrola");
    expect(internaPoznamka({ int_poznamka: "", note: `${DOKLADO}\n${MAIL}` }, "interna")).toBe(MAIL);
  });
});

describe("export.server.ts použije čisté funkcie (statická kontrola)", () => {
  const src = readFileSync(join(__dirname, "..", "lib", "faktero", "export.server.ts"), "utf8");

  it("Poznámka dokladu ide cez poznamkaBezPovodu", () => {
    expect(src).toMatch(/const\s+poznamkaDokladu\s*=\s*\[[^\]]*skrat\(\s*poznamkaBezPovodu\(\s*d\?\.note\s*\)/);
  });

  it("intNote prijatého dokladu ide cez internaPoznamka", () => {
    expect(src).toMatch(/`\$\{p\}:intNote`,\s*skrat\(\s*prijatyDoklad\s*\?\s*internaPoznamka\(/);
  });

  it("surová poznámka d.note nejde do Pohody bez očistenia", () => {
    expect(src).not.toMatch(/el\(\s*`\$\{p\}:note`\s*,\s*(skrat\()?\s*d\?\.note/);
  });
});
