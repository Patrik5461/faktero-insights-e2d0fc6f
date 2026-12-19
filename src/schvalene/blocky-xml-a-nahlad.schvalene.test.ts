/**
 * SCHVÁLENÉ — Patrik, 19. 12. 2026 (Jarmila, bager expres a nuu).
 *
 * 1. Bločky → „XML pre Pohodu“: políčko „Označiť ako odovzdané“ je predvolene
 *    ZAPNUTÉ, keď je vybrané obdobie, záložka bez mesiaca alebo vybrané bločky.
 *    Inak si Faktero export nezapamätá a bloček ostane ako neodovzdaný
 *    (19. 12. 2026: 12 bločkov bager expres bolo v Pohode, vo Fakteri nie).
 *    Bez výberu a bez obdobia ostane VYPNUTÉ — inak by sa označili všetky
 *    bločky zo všetkých mesiacov (rovnaká poistka ako „Odovzdať účtovníkovi“).
 * 2. Detail bločku v kompaktnom rozložení: sken dokladu je pri otvorení bločku
 *    vždy viditeľný. Zdieľaná voľba „Skryť náhľad“ z detailu faktúr
 *    (`useNahladVDetaile`) tu neplatí; skryť sa dá len pre práve otvorený bloček
 *    (pri inom bločku sa náhľad znova ukáže).
 *
 * Ide o vzhľad a vlastnosť okna, preto statická kontrola zdrojového kódu.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const zdroj = (p: string) => readFileSync(join(process.cwd(), p), "utf8");
const bezKomentarov = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

describe("Bločky — XML pre Pohodu označí odovzdanie", () => {
  const s = bezKomentarov(zdroj("src/routes/_authenticated/doklady.index.tsx"));

  it("okno exportu má predvolené označenie podľa obdobia / výberu, nie podľa formátu", () => {
    expect(s).toMatch(/predvoleneOznacit=\{Boolean\(vObdobi \|\| bezMesiaca \|\| selected\.size\)\}/);
    expect(s).not.toMatch(/predvoleneOznacit=\{volbyExportu !== "xml"\}/);
  });

  it("okno exportu má bez vlastnosti označenie zapnuté", () => {
    const okno = zdroj("src/components/faktero/VolbyExportuOkno.tsx");
    expect(okno).toMatch(/predvoleneOznacit = true/);
  });

  it("server označí bločky (exported_at, status exported) pri mark_exported", () => {
    const f = zdroj("src/lib/faktero/expenses.functions.ts");
    expect(f).toMatch(/if \(data\.mark_exported\)/);
    expect(f).toMatch(/status: "exported", exported_at:/);
  });
});

describe("Detail bločku — sken viditeľný pri otvorení", () => {
  const s = bezKomentarov(zdroj("src/routes/_authenticated/doklady.novy.tsx"));

  it("nepoužíva zdieľanú voľbu Skryť náhľad z faktúr", () => {
    expect(s).not.toMatch(/useNahladVDetaile/);
  });

  it("skrytie platí len pre otvorený bloček — pri inom sa vráti", () => {
    expect(s).toMatch(/useState\(false\)/);
    expect(s).toMatch(/useEffect\(\(\) => setSkenSkryty\(false\), \[search\.id\]\)/);
    expect(s).toMatch(/zapnuty: !skenSkryty/);
  });
});
