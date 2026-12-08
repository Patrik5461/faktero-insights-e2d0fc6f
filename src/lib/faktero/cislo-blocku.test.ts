import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  chybaCislaBlocku,
  cisloBlocku,
  HLASKA_ID_KASY,
  jeIdentifikatorKasy,
  POKYN_CISLA_BLOCKU,
  POKYN_CISLA_BLOCKU_TELO,
} from "./cislo-blocku";

/*
  Timotea 8. 12.: bloček Jánošík - NEA (3. 11. 2026, 120,10 €) mal ako číslo
  dokladu „O-AF01025FD0A2497481025FD0A2197409“ namiesto „Poradové číslo
  dokladu/účtu: 1237“. Identifikátor z kasy číslom nie je.
*/
const UID = "O-AF01025FD0A2497481025FD0A2197409";

describe("číslo bločku", () => {
  it("identifikátor z pokladnice (UID, OKP, kód pokladnice) sa ako číslo neprijme", () => {
    expect(jeIdentifikatorKasy(UID)).toBe(true);
    expect(jeIdentifikatorKasy(` ${UID.toLowerCase()} `)).toBe(true);
    expect(jeIdentifikatorKasy("A1B2C3D4-0F0F0F0F-12345678-ABCDEF01-99887766")).toBe(true);
    expect(jeIdentifikatorKasy("88812345678901234")).toBe(true);
    expect(cisloBlocku(UID)).toBeNull();
    expect(cisloBlocku("88812345678901234")).toBeNull();
  });

  it("poradové číslo dokladu sa prijme, aj s písmenami či lomkou", () => {
    for (const c of ["1237", "0001237", "2026/1237", "PD-15", "O-15", "Obj 12"]) {
      expect(jeIdentifikatorKasy(c)).toBe(false);
      expect(cisloBlocku(c)).toBe(c);
    }
  });

  it("berie prvého použiteľného kandidáta; prázdne a UID preskočí", () => {
    expect(cisloBlocku(UID, "1237")).toBe("1237");
    expect(cisloBlocku(null, "  ", undefined, " 1237 ")).toBe("1237");
    expect(cisloBlocku(null, "", UID)).toBeNull();
    expect(cisloBlocku()).toBeNull();
  });

  it("ručná úprava: hocijaké číslo aj prázdne je dovolené, len UID kasy nie", () => {
    expect(chybaCislaBlocku("1237")).toBeNull();
    expect(chybaCislaBlocku("")).toBeNull();
    expect(chybaCislaBlocku(null)).toBeNull();
    expect(chybaCislaBlocku(UID)).toBe(HLASKA_ID_KASY);
  });

  it("pokyn pre AI hovorí o poradovom čísle a zakazuje ID „O-…“, OKP aj kód pokladnice", () => {
    for (const p of [POKYN_CISLA_BLOCKU, POKYN_CISLA_BLOCKU_TELO]) {
      expect(p).toContain("oradové číslo dokladu");
      expect(p).toContain("„O-…“");
      expect(p).toContain("OKP");
      expect(p).toContain("kód pokladnice");
    }
  });

  it("pokyn je v čítaní bločku z fotky aj v čítaní dokladu z mailu", () => {
    const zdroj = (f: string) => readFileSync(path.join(__dirname, f), "utf8");
    expect(zdroj("blocek-ocr.server.ts")).toContain('"document_number" je ${POKYN_CISLA_BLOCKU_TELO}');
    expect(zdroj("blocek-ocr.server.ts")).toContain("out.document_number = cisloBlocku(out.document_number)");
    expect(zdroj("mail-prijem.server.ts")).toContain('Pri bločku je "invoice_number" ${POKYN_CISLA_BLOCKU_TELO}');
    // QR eKasa: číslo je `receiptNumber` z Finančnej správy, nikdy UID.
    const qr = zdroj("blocek.functions.ts");
    expect(qr).not.toMatch(/document_number:\s*d\.uid/);
    expect(qr.match(/document_number: cisloBlocku\(/g)?.length).toBe(3);
  });
});
