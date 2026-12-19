/**
 * SCHVÁLENÉ — Patrik, 19. 12. 2026 (pôvodne Patrik 16. 12. 2026, commit c40c944b).
 *
 * Účtovník sa NEPOČÍTA do limitu používateľov tarify — ani v databáze
 * (pridanie člena firmy), ani v prehľade predplatného. Stav predplatného
 * (pozastavenie, skončená skúšobná doba…) sa pre neho rieši rovnako ako
 * pre ostatných.
 *
 * Celá logika je v SQL spúšťači (`faktero_enforce_write` →
 * `faktero_can_write`) a v serverovej funkcii, ktorá číta DB
 * (`getMyBilling`). Čistá časť neexistuje, preto test číta poslednú
 * migráciu, ktorá funkciu definuje, a zdrojový kód servera.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const KOREN = join(__dirname, "..", "..");

function poslednaDefinicia(funkcia: string): { subor: string; telo: string } {
  const adr = join(KOREN, "supabase", "migrations");
  const subory = readdirSync(adr)
    .filter((f) => f.endsWith(".sql"))
    .sort();
  const re = new RegExp(`create\\s+or\\s+replace\\s+function\\s+public\\.${funkcia}\\s*\\(`, "i");
  let posledny: { subor: string; telo: string } | null = null;
  for (const f of subory) {
    const obsah = readFileSync(join(adr, f), "utf8");
    const m = re.exec(obsah);
    if (!m) continue;
    const zvysok = obsah.slice(m.index);
    const koniec = zvysok.search(/\$function\$\s*;/);
    posledny = { subor: f, telo: koniec > 0 ? zvysok.slice(0, koniec) : zvysok };
  }
  if (!posledny) throw new Error(`Funkcia ${funkcia} sa v migráciách nenašla`);
  return posledny;
}

describe("účtovník mimo limitu používateľov", () => {
  it("spúšťač: pridanie účtovníka do company_users ide ako druh bez limitu (user_uctovnik)", () => {
    const { subor, telo } = poslednaDefinicia("faktero_enforce_write");
    expect(telo, subor).toMatch(
      /if\s+kind\s*=\s*'user'\s+and\s+TG_TABLE_NAME\s*=\s*'company_users'\s+then\s+if\s+\(\s*to_jsonb\(NEW\)\s*->>\s*'role'\s*\)\s*=\s*'accountant'\s+then\s+kind\s*:=\s*'user_uctovnik'/i,
    );
    // Pozor (16. 12. 2026): NEW.role v jednom IF s AND zhodí spúšťač na
    // faktúrach („record new has no field role“) — rola sa číta cez to_jsonb.
    expect(telo.replace(/--.*$/gm, ""), subor).not.toMatch(/NEW\.role/i);
    // Aj účtovník ide cez faktero_can_write (stav predplatného sa ho týka).
    expect(telo, subor).toMatch(/faktero_can_write\(\s*cid\s*,\s*kind\s*\)/i);
  });

  it("faktero_can_write: limit sa ráta len pre druh 'user' a bez účtovníkov", () => {
    const { subor, telo } = poslednaDefinicia("faktero_can_write");
    const blok = /if\s+_kind\s*=\s*'user'\s+and\s+p\.user_limit\s+is\s+not\s+null\s+then([\s\S]*?)end\s+if;\s*end\s+if;/i.exec(
      telo,
    );
    expect(blok, `${subor}: chýba blok limitu používateľov`).not.toBeNull();
    expect(blok![1]).toMatch(/from\s+public\.company_users/i);
    expect(blok![1]).toMatch(/role::text\s*<>\s*'accountant'/i);
    // Druh user_uctovnik nemá v can_write žiadny limit.
    expect(telo).not.toMatch(/'user_uctovnik'/i);
  });

  it("prehľad predplatného (getMyBilling) nepočíta účtovníka medzi používateľov", () => {
    const src = readFileSync(join(KOREN, "src/lib/faktero/billing.functions.ts"), "utf8");
    expect(src).toMatch(
      /\.from\("company_users"\)\s*\.select\("user_id",\s*\{\s*count:\s*"exact",\s*head:\s*true\s*\}\)\s*\.eq\("company_id",\s*data\.companyId\)[\s\S]{0,200}?\.neq\("role",\s*"accountant"\)/,
    );
  });
});
