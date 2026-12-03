import { describe, expect, it } from "vitest";
import { jeTrvalaChyba } from "./bank-statements.server";

/**
 * Rozhodnutie, či sa o výpis oplatí pýtať znova.
 *
 * Účet MaxiTicketu vracal `403 NO_ACCOUNT` a pretože to bolo vedené ako bežné
 * zlyhanie, nočný beh ho skúšal každý deň znova — dvakrát denne 403 do
 * chybového logu. Tu sa rozhoduje, čo je trvalé; ak sa to pokazí, buď sa log
 * znova zaplní, alebo (horšie) sa výpis prestane sťahovať pri dočasnom výpadku.
 */
describe("jeTrvalaChyba", () => {
  it("PRODUCT_UNKNOWN je účet mimo Tatra banky", () => {
    expect(jeTrvalaChyba("tb_statement_task_failed: 422 PRODUCT_UNKNOWN")).toBe("mimo-tb");
  });

  it("NO_ACCOUNT znamená, že banka účet nepozná", () => {
    const skutocna = 'tb_statement_task_failed: 403 {"errorCode": "NO_ACCOUNT"}';
    expect(jeTrvalaChyba(skutocna)).toBe("nepozna");
  });

  it("rozpozná aj slovný popis od banky", () => {
    expect(jeTrvalaChyba('403 {"errorDescription": "Account does not exist"}')).toBe("nepozna");
  });

  it("výpis starší, než banka uchováva, je trvalý (BÝVAJLEPŠIE 10/2025)", () => {
    const skutocna =
      'tb_statement_task_failed: 400 {\r\n"errorCode": "INVALID_PARAMETER",\r\n"errorDescription": "Invalid dateFromStatements. Earliest allowed value is 2025-10-30"\r\n}';
    expect(jeTrvalaChyba(skutocna)).toBe("mimo-historie");
  });

  it("obdobie pred otvorením účtu je trvalé (každú noc to isté 400)", () => {
    const skutocna =
      'tb_statement_task_failed: 400 {\r\n"errorCode": "DATE_F_ACC_NOT_OPEN",\r\n"errorDescription": "DateFrom precedes account opening date."\r\n}';
    expect(jeTrvalaChyba(skutocna)).toBe("pred-otvorenim");
  });

  it("výpadok ani vypršaný token trvalé nie sú — na tie sa beh vráti", () => {
    expect(jeTrvalaChyba("tb_statement_task_failed: 500 Internal Server Error")).toBeNull();
    expect(jeTrvalaChyba("401 Unauthorized")).toBeNull();
    expect(jeTrvalaChyba("fetch failed")).toBeNull();
    expect(jeTrvalaChyba("")).toBeNull();
  });

  it('samotné slovo „account" na trvalé zlyhanie nestačí', () => {
    // Inak by hociktorá veta o účte navždy zastavila sťahovanie výpisu.
    expect(jeTrvalaChyba("Account is temporarily blocked")).toBeNull();
  });
});
