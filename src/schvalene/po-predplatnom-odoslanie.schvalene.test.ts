/**
 * SCHVÁLENÉ — Patrik, 19. 12. 2026 (rozhodnutie Tony + Patrik 16. 12. 2026, commit 6b2de07f).
 *
 * Po skončení predplatného: zapisovať a sťahovať ÁNO, odosielať NIE
 * (e-mail, eFaktúra, upomienky, schválenie, samofaktúra, odovzdanie mailom,
 * verejný odkaz, zdieľanie v appke). Appka slovo „predplatné“ nespomína
 * (App Store 3.1.1) — ukazuje neutrálnu vetu `vystup.zakazany`.
 *
 * Čisté časti (`vystup.ts`, `mobile/vystup.ts`, preklady) sa testujú priamo.
 * Samotná stráž je v SQL (`faktero_can_write`, druh 'vystup') a v serverových
 * funkciách, ktoré volajú databázu — tie sa tu kontrolujú čítaním zdrojového
 * kódu (bez siete a DB), aby nikto nevrátil stav predplatného do zápisov ani
 * nevyhodil stráž z odosielania.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, beforeEach } from "vitest";
import {
  DOKLAD_NEDOSTUPNY,
  VYSTUP_HLASKA,
  VYSTUP_KOD_API,
  jeChybaVystupu,
  stavVystupu,
} from "@/lib/faktero/vystup";
import { hlaskaChyby, zabudniVystupy, zapamataj, zapamatanyStav } from "@/lib/mobile/vystup";
import { prelozit } from "@/lib/mobile/preklady";

const KOREN = join(__dirname, "..", "..");
const citaj = (cesta: string) => readFileSync(join(KOREN, cesta), "utf8");

/** Posledná migrácia, ktorá (pre)definuje danú SQL funkciu — tá platí v DB. */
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

describe("web: stav odoslania a hláška", () => {
  it("kým sa stav nevie, tlačidlá ostanú zapnuté (rozhodne server)", () => {
    for (const o of [undefined, null, {}]) {
      expect(stavVystupu(o as never)).toEqual({ povoleny: true, dovod: undefined });
    }
  });
  it("aktívne predplatné → odoslanie povolené", () => {
    expect(stavVystupu({ povoleny: true })).toEqual({ povoleny: true, dovod: undefined });
  });
  it("skončené predplatné → odoslanie vypnuté s jednotnou hláškou", () => {
    expect(stavVystupu({ povoleny: false })).toEqual({ povoleny: false, dovod: VYSTUP_HLASKA });
  });
  it("hláška hovorí, že vystavovať, upravovať a sťahovať sa dá, odoslať nie", () => {
    expect(VYSTUP_HLASKA).toMatch(/vystavovať/);
    expect(VYSTUP_HLASKA).toMatch(/upravovať/);
    expect(VYSTUP_HLASKA).toMatch(/sťahovať/);
    expect(VYSTUP_HLASKA).toMatch(/odoslať ich pôjde až po obnovení predplatného/);
  });
  it("chyba zo servera sa spozná podľa kódu plan_inactive aj podľa textu", () => {
    expect(VYSTUP_KOD_API).toBe("plan_inactive");
    expect(jeChybaVystupu({ code: "plan_inactive" })).toBe(true);
    expect(jeChybaVystupu({ error: "plan_inactive" })).toBe(true);
    expect(jeChybaVystupu(new Error(VYSTUP_HLASKA))).toBe(true);
    expect(jeChybaVystupu(VYSTUP_HLASKA)).toBe(true);
    expect(jeChybaVystupu(new Error("Faktúra nenájdená"))).toBe(false);
    expect(jeChybaVystupu(undefined)).toBe(false);
    expect(jeChybaVystupu(null)).toBe(false);
  });
  it("verejný odkaz pre odberateľa predplatné neprezrádza", () => {
    expect(DOKLAD_NEDOSTUPNY).not.toMatch(/predplat/i);
  });
});

describe("server: hláška PlanInactiveError sa zhoduje s webom (statická kontrola)", () => {
  it("active-check.server.ts nesie rovnaké znenie a kód plan_inactive", () => {
    const src = citaj("src/lib/faktero/active-check.server.ts");
    expect(src).toContain(VYSTUP_HLASKA);
    expect(src).toMatch(/code\s*=\s*"plan_inactive"/);
  });
  it("odoslanie stráži druh 'vystup', zápis druh 'invoice_mutate' (nie stav predplatného)", () => {
    const src = citaj("src/lib/faktero/active-check.server.ts");
    expect(src).toMatch(/assertOdoslaniePovolene[\s\S]*?moze\(companyId,\s*"vystup"\)/);
    expect(src).toMatch(/jeOdoslaniePovolene[\s\S]*?moze\(companyId,\s*"vystup"\)/);
    expect(src).toMatch(/assertCompanyActive[\s\S]*?moze\(companyId,\s*"invoice_mutate"\)/);
  });
  it("každá cesta odosielania volá stráž odoslania", () => {
    // Ak sa niektorá z týchto ciest prepíše, stráž v nej musí ostať.
    const cesty = [
      "src/lib/faktero/email.functions.ts",
      "src/lib/faktero/efaktura/efaktura.functions.ts",
      "src/lib/faktero/efaktura/epostak.server.ts",
      "src/lib/faktero/reminders.server.ts",
      "src/lib/faktero/reminders.functions.ts",
      "src/lib/faktero/invoice-approval.functions.ts",
      "src/lib/faktero/samofakturacia.functions.ts",
      "src/lib/faktero/odovzdanie.functions.ts",
      "src/lib/faktero/odovzdanie-cron.server.ts",
      "src/lib/faktero/quote-email.functions.ts",
      "src/lib/faktero/prilohy-odkaz.functions.ts",
      "src/lib/faktero/vystup.functions.ts",
      "src/routes/api/v1/invoices.$id.send.ts",
      "src/routes/api/public/faktura.$token.ts",
      "src/routes/api/public/doklad.$token.ts",
    ];
    for (const c of cesty) {
      expect(citaj(c), c).toMatch(/assertOdoslaniePovolene|jeOdoslaniePovolene/);
    }
  });
});

describe("databáza: faktero_can_write (statická kontrola poslednej migrácie)", () => {
  // Logika je v SQL — bez DB sa dá overiť len text funkcie, ktorá platí naposledy.
  const { subor, telo } = poslednaDefinicia("faktero_can_write");
  const vystupBlok = /if\s+_kind\s*=\s*'vystup'\s+then([\s\S]*?)return\s+true;\s*end\s+if;/i.exec(telo);

  it(`druh 'vystup' kontroluje stav predplatného (${subor})`, () => {
    expect(vystupBlok, "chýba blok _kind = 'vystup'").not.toBeNull();
    const b = vystupBlok![1];
    expect(b).toMatch(/if\s+not\s+found\s+then\s+return\s+false/i);
    expect(b).toMatch(/billing_suspended[\s\S]*?return\s+false/i);
    expect(b).toMatch(/s\.status\s+not\s+in\s*\(\s*'trialing'\s*,\s*'active'\s*,\s*'past_due'\s*\)/i);
    expect(b).toMatch(/trial_ends_at\s*<\s*now\(\)/i);
  });

  it("ostatné druhy (zápis) stav predplatného nekontrolujú — len limity tarify", () => {
    const poVystupe = telo.slice(vystupBlok!.index + vystupBlok![0].length);
    expect(poVystupe).not.toMatch(/s\.status\s+not\s+in/i);
    expect(poVystupe).not.toMatch(/billing_suspended/i);
    expect(poVystupe).not.toMatch(/trial_ends_at/i);
    // Bez predplatného (riadok chýba) sa zapisovať smie.
    expect(poVystupe).toMatch(/if\s+not\s+found\s+then\s+return\s+true/i);
  });
});

describe("appka: zákaz odoslania bez slova „predplatné“", () => {
  beforeEach(() => zabudniVystupy());

  const ZAKAZANE = /predplat|předplat|subscription|abonnement|abo\b|előfizet|plan_inactive/i;

  it("veta vystup.zakazany v žiadnom jazyku nespomína predplatné", () => {
    for (const j of ["sk", "cs", "en", "de", "hu"] as const) {
      const text = prelozit(j as never, "vystup.zakazany");
      expect(text, j).toBeTruthy();
      expect(text, j).not.toBe("vystup.zakazany");
      expect(text, j).not.toMatch(ZAKAZANE);
    }
  });

  it("chyba servera o zákaze sa nahradí preloženou vetou, nie textom servera", () => {
    const preklad = prelozit("sk" as never, "vystup.zakazany");
    expect(hlaskaChyby(new Error(VYSTUP_HLASKA), preklad)).toBe(preklad);
    expect(hlaskaChyby({ code: "plan_inactive", message: VYSTUP_HLASKA }, preklad)).toBe(preklad);
    expect(hlaskaChyby(new Error(VYSTUP_HLASKA), preklad)).not.toMatch(ZAKAZANE);
  });

  it("iná chyba ostane, ako prišla; bez správy náhradný text", () => {
    expect(hlaskaChyby(new Error("Bez signálu"), "P")).toBe("Bez signálu");
    expect(hlaskaChyby({}, "P", "Nepodarilo sa")).toBe("Nepodarilo sa");
  });

  it("stav sa pamätá minútu pre firmu; neznámy/zastaraný = nevie sa", () => {
    expect(zapamatanyStav("f1", 1000)).toBeUndefined();
    expect(zapamatanyStav(null)).toBeUndefined();
    zapamataj("f1", false, 1000);
    expect(zapamatanyStav("f1", 1000 + 60_000)).toBe(false);
    expect(zapamatanyStav("f1", 1000 + 60_001)).toBeUndefined();
    expect(zapamatanyStav("f2", 1000)).toBeUndefined();
  });

  it("hook appky ukazuje preklad vystup.zakazany, nie webovú hlášku (statická kontrola)", () => {
    const src = citaj("src/lib/mobile/vystup.ts");
    expect(src).toMatch(/t\("vystup\.zakazany"\)/);
    expect(src).not.toMatch(/VYSTUP_HLASKA/);
  });

  it("obrazovky appky nepoužívajú webovú hlášku ani webový hook", () => {
    const obrazovky = [
      "src/components/faktero/mobil/VystaveneFaktury.tsx",
      "src/components/faktero/mobil/NovaFaktura.tsx",
      "src/components/faktero/mobil/Ponuky.tsx",
      "src/components/faktero/mobil/PrijateEfaktury.tsx",
      "src/components/faktero/mobil/OdoslanieEfaktury.tsx",
      "src/components/faktero/mobil/PoznamkaVystupu.tsx",
    ];
    for (const o of obrazovky) {
      const src = citaj(o);
      expect(src, o).not.toMatch(/VYSTUP_HLASKA|useVystupPovoleny|Predplatné firmy skončilo/);
      // Mimo komentárov sa v kóde obrazovky slovo „predplatné“ neobjaví.
      const bezKomentarov = src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
      expect(bezKomentarov, o).not.toMatch(/predplat/i);
    }
  });
});
