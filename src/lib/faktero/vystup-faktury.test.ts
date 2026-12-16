import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

/*
  Vydané faktúry po skončení predplatného (16. 12. 2026): stiahnuť sa dá
  všetko (PDF, ISDOC, XRechnung), server stráži len odoslanie — e-mail,
  eFaktúru a žiadosť o schválenie.
*/
const zdroj = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

describe("vydané faktúry bez predplatného", () => {
  it("stiahnutie PDF, ISDOC a XRechnung sa nestráži", () => {
    for (const p of [
      "lib/faktero/pdf.functions.ts",
      "lib/faktero/isdoc.functions.ts",
      "lib/faktero/xrechnung.functions.ts",
    ]) {
      expect(zdroj(p), p).not.toContain("assertOdoslaniePovolene");
      expect(zdroj(p), p).not.toContain("ucel");
    }
  });

  it("odoslanie e-mailom, eFaktúrou a žiadosť o schválenie strážia odoslanie", () => {
    for (const p of [
      "lib/faktero/email.functions.ts",
      "lib/faktero/invoice-approval.functions.ts",
      "lib/faktero/efaktura/epostak.server.ts",
    ])
      expect(zdroj(p), p).toContain("assertOdoslaniePovolene(");
  });
});
