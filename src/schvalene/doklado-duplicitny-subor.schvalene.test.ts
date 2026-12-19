/**
 * SCHVÁLENÉ — Patrik, 19. 12. 2026 (pôvodne Timotea 16. 12. 2026, commit af6dbd76).
 *
 * Prenos nespracovaných dokladov z Doklada neprenesie súbor, ktorý už vo
 * firme je — podľa odtlačku súboru (SHA-256, `subor_hash`): nahratý ručne,
 * v Nespracovaných, spracovaný do prijatých faktúr / Bločkov / Ostatných
 * dokladov, aj keď je len v koši. Prenesený doklad si odtlačok uloží, aby
 * ho ďalšie nahratie spoznalo.
 *
 * `odtlacokSuboru` a `najdiRovnakySubor` sa testujú priamo (falošný klient
 * DB, bez siete). Rozhodnutie „nepreberám“ je v skripte
 * `scripts/migrate-doklado/migrate.ts`, ktorý beží proti živej DB a Doklado
 * API — preto sa tam kľúčová podmienka overuje čítaním zdrojového kódu.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { najdiRovnakySubor, odtlacokSuboru } from "@/lib/faktero/duplicita-suboru.server";

type Riadky = Record<string, Record<string, unknown>[]>;

/** Falošný klient: vráti riadky podľa tabuľky a zapamätá si filtre. */
function falosnaDb(riadky: Riadky) {
  const filtre: Record<string, [string, unknown][]> = {};
  const klient = {
    from(tabulka: string) {
      filtre[tabulka] = [];
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const q: any = {
        select: () => q,
        eq: (k: string, v: unknown) => (filtre[tabulka]!.push([k, v]), q),
        limit: async () => ({ data: riadky[tabulka] ?? [], error: null }),
      };
      return q;
    },
  };
  return { klient, filtre };
}

describe("odtlačok súboru", () => {
  it("je SHA-256 obsahu (hex), rovnaký obsah = rovnaký odtlačok", () => {
    const a = new TextEncoder().encode("faktura OMV");
    expect(odtlacokSuboru(a)).toBe(createHash("sha256").update(a).digest("hex"));
    expect(odtlacokSuboru(new TextEncoder().encode("faktura OMV"))).toBe(odtlacokSuboru(a));
    expect(odtlacokSuboru(new TextEncoder().encode("faktura OMV "))).not.toBe(odtlacokSuboru(a));
  });
});

describe("rovnaký súbor vo firme", () => {
  const H = "abc";

  it("hľadá vo všetkých agendách aj v koši, vždy len vo vlastnej firme", async () => {
    const { klient, filtre } = falosnaDb({});
    const r = await najdiRovnakySubor(klient, "firma-1", H);
    expect(r).toEqual({ duplicita: null, vKosi: false });
    for (const t of ["nespracovane_doklady", "purchase_invoices", "expense_documents", "other_documents"]) {
      expect(filtre[t], t).toEqual([
        ["company_id", "firma-1"],
        ["subor_hash", H],
      ]);
    }
    expect(filtre.kos_dokladov).toEqual([
      ["company_id", "firma-1"],
      ["zaznam->>subor_hash", H],
    ]);
  });

  it("spracovaný doklad (prijatá faktúra, bloček, ostatný) je duplicita", async () => {
    for (const [tabulka, agenda] of [
      ["purchase_invoices", "prijata"],
      ["expense_documents", "blocek"],
      ["other_documents", "ostatny"],
      ["nespracovane_doklady", "nespracovany"],
    ] as const) {
      const { klient } = falosnaDb({ [tabulka]: [{ id: "d1", created_at: "2026-12-01" }] });
      const r = await najdiRovnakySubor(klient, "f", H);
      expect(r.duplicita?.agenda, tabulka).toBe(agenda);
      expect(r.duplicita?.id).toBe("d1");
    }
  });

  it("súbor len v koši → vKosi (nie živá duplicita)", async () => {
    const zKosa = await najdiRovnakySubor(falosnaDb({ kos_dokladov: [{ id: "k1" }] }).klient, "f", H);
    expect(zKosa).toEqual({ duplicita: null, vKosi: true });
    const zmazanaPrijata = await najdiRovnakySubor(
      falosnaDb({ purchase_invoices: [{ id: "p1", deleted_at: "2026-12-02" }] }).klient,
      "f",
      H,
    );
    expect(zmazanaPrijata).toEqual({ duplicita: null, vKosi: true });
  });

  it("chyba dotazu nič nezablokuje", async () => {
    const klient = {
      from: () => {
        throw new Error("stĺpec subor_hash neexistuje");
      },
    };
    expect(await najdiRovnakySubor(klient, "f", H)).toEqual({ duplicita: null, vKosi: false });
  });
});

describe("prenos z Doklada (statická kontrola skriptu)", () => {
  const src = readFileSync(join(__dirname, "..", "..", "scripts", "migrate-doklado", "migrate.ts"), "utf8");

  it("rovnaký súbor (živý aj v koši) sa nepreberá", () => {
    expect(src).toMatch(/hashHlavneho\s*=\s*odtlacokSuboru\(/);
    expect(src).toMatch(/najdiRovnakySubor\([^)]*hashHlavneho\)/);
    expect(src).toMatch(
      /if\s*\(\s*rovnaky\s*&&\s*\(\s*rovnaky\.duplicita\s*\|\|\s*rovnaky\.vKosi\s*\)\s*\)\s*\{\s*duplicitny\s*=\s*true;/,
    );
    expect(src).toMatch(/if\s*\(\s*duplicitny\s*\)\s*continue;/);
  });

  it("prenesený doklad si uloží odtlačok súboru", () => {
    expect(src).toMatch(/\.\.\.\(\s*hashHlavneho\s*\?\s*\{\s*subor_hash:\s*hashHlavneho\s*\}\s*:\s*\{\}\s*\)/);
  });
});
