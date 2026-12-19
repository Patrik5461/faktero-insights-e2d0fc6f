/**
 * SCHVÁLENÉ — Patrik, 19. 12. 2026 (pôvodne 16. 12. 2026, commit 171210ef;
 * účet BÝVAJLEPŠIE sa objavil v bager expres).
 *
 * Pri pripojení / obnove súhlasu banky sa účet, ktorého IBAN už má vo Fakteri
 * INÁ firma, do firmy NEPRIDÁ. IBAN sa porovnáva bez medzier a veľkými
 * písmenami; účet bez IBAN-u (karta) stráž neblokuje; pri chybe dotazu sa
 * účet pridá ako doteraz (radšej chýbajúca stráž než chýbajúci účet).
 *
 * `ibanMaInaFirma` sa testuje priamo s falošným klientom DB (žiadna sieť).
 * Že ju `upsertBankAccounts` naozaj volá a účet preskočí, sa overuje
 * čítaním zdrojového kódu — funkcia inak potrebuje živú DB.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ibanMaInaFirma } from "@/lib/faktero/tatrabanka.server";

function falosnaDb(riadky: unknown[] | null, error: unknown = null) {
  const volania: { from?: string; eq?: unknown[]; neq?: unknown[]; pocet: number } = { pocet: 0 };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const q: any = {
    from: (t: string) => ((volania.from = t), (volania.pocet += 1), q),
    select: () => q,
    eq: (k: string, v: unknown) => ((volania.eq = [k, v]), q),
    neq: (k: string, v: unknown) => ((volania.neq = [k, v]), q),
    limit: async () => ({ data: riadky, error }),
  };
  return { q, volania };
}

describe("cudzí IBAN sa do firmy nepridá", () => {
  it("IBAN má iná firma → true; hľadá sa v bank_accounts mimo vlastnej firmy", async () => {
    const { q, volania } = falosnaDb([{ company_id: "byvaj" }]);
    expect(await ibanMaInaFirma(q, "bager", "sk42 0200 0000 0073 1129 1353")).toBe(true);
    expect(volania.from).toBe("bank_accounts");
    expect(volania.eq).toEqual(["iban", "SK4202000000007311291353"]);
    expect(volania.neq).toEqual(["company_id", "bager"]);
  });

  it("IBAN nemá nikto iný (alebo len vlastná firma) → false", async () => {
    expect(await ibanMaInaFirma(falosnaDb([]).q, "byvaj", "SK4202000000007311291353")).toBe(false);
    expect(await ibanMaInaFirma(falosnaDb(null).q, "byvaj", "SK4202000000007311291353")).toBe(false);
  });

  it("bez IBAN-u (karta, prázdny, len medzery) → false a bez dotazu", async () => {
    for (const iban of [null, "", "   "]) {
      const { q, volania } = falosnaDb([{ company_id: "ina" }]);
      expect(await ibanMaInaFirma(q, "x", iban)).toBe(false);
      expect(volania.pocet).toBe(0);
    }
  });

  it("chyba dotazu → false (účet sa pridá ako doteraz)", async () => {
    expect(await ibanMaInaFirma(falosnaDb(null, { message: "x" }).q, "x", "SK42")).toBe(false);
  });

  it("upsertBankAccounts účet s cudzím IBAN-om preskočí (statická kontrola)", () => {
    const src = readFileSync(join(__dirname, "..", "lib", "faktero", "tatrabanka.server.ts"), "utf8");
    expect(src).toMatch(
      /if\s*\(\s*await\s+ibanMaInaFirma\(\s*supabaseAdmin\s*,\s*companyId\s*,\s*a\.iban\s*\)\s*\)\s*\{[\s\S]{0,400}?skipped\+\+;\s*continue;/,
    );
  });
});
