/**
 * Účty po obnove súhlasu Tatra banky (bager expres 12.–30. 12. 2026).
 *
 * Značka `unavailable_since` (NO_ACCOUNT) sa po obnove súhlasu nikdy nezmazala
 * a nočný beh účty so značkou preskakoval — VÚB aj ČSOB banka v súhlase
 * vydávala (pohyby fungovali), vo Fakteri boli dva týždne „odpojené“.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  DOVOD_CUDZI_UCET,
  DOVOD_MIMO_SUHLASU,
  DOVOD_ZDVOJENY,
  jeDovodCudziUcet,
  najdiUlozenyUcet,
  zdvojeneUcty,
  normIban,
  oznacUctyMimoSuhlasu,
  uctyMimoSuhlasu,
} from "./tatrabanka.server";

const nase = [
  { id: "tb", iban: "SK5811000000002946309470", external_account_id: "8e64b4f6" },
  { id: "vub", iban: "SK6802000000007311308151", external_account_id: "18283" },
  { id: "karta", iban: null, external_account_id: "k1" },
];

describe("párovanie účtu z banky s uloženým", () => {
  it("podľa IBAN aj pri novom accountId a medzerách", () => {
    expect(
      najdiUlozenyUcet(nase, { iban: "sk68 0200 0000 0073 1130 8151", external_account_id: "99999" })?.id,
    ).toBe("vub");
  });
  it("bez IBAN-u podľa external_account_id", () => {
    expect(najdiUlozenyUcet(nase, { iban: null, external_account_id: "k1" })?.id).toBe("karta");
  });
  it("nový účet → nič", () => {
    expect(najdiUlozenyUcet(nase, { iban: "SK27", external_account_id: "18588" })).toBeUndefined();
  });
  it("normIban", () => expect(normIban(" sk58 1100 ")).toBe("SK581100"));
});

describe("účty mimo súhlasu", () => {
  it("TB účet, ktorý súhlas nevydal (bager 28. 12.), je mimo; vydané nie", () => {
    const mimo = uctyMimoSuhlasu(nase, [
      { iban: "SK6802000000007311308151", external_account_id: "18283" },
    ]);
    // Karta bez IBAN-u sa neoznačuje, ani keď v zozname chýba.
    expect(mimo.map((u) => u.id)).toEqual(["tb"]);
  });
  it("zdvojený IBAN: druhý a ďalší (v poradí od najstaršieho)", () => {
    const r = [
      { id: "a", iban: "SK11" },
      { id: "b", iban: "sk 11" },
      { id: "c", iban: null },
      { id: "d", iban: "SK22" },
      { id: "e", iban: "SK11" },
    ];
    expect(zdvojeneUcty(r).map((u) => u.id)).toEqual(["b", "e"]);
  });
  it("dôvod cudzieho účtu sa spozná", () => {
    expect(jeDovodCudziUcet(DOVOD_CUDZI_UCET)).toBe(true);
    expect(jeDovodCudziUcet(DOVOD_MIMO_SUHLASU)).toBe(false);
    expect(jeDovodCudziUcet(null)).toBe(false);
  });
  it("prázdny zoznam z banky neoznačí nič", () => {
    expect(uctyMimoSuhlasu(nase, [])).toEqual([]);
  });
  it("dôvod obsahuje „nepozná“ — podľa neho ho spozná e-mailová pripomienka", () => {
    expect(DOVOD_MIMO_SUHLASU).toMatch(/nepozná/);
  });

  it("označí len chýbajúce, pôvodný dátum značky ponechá, hotové nepreznačuje", async () => {
    const zapisy: { id: unknown; data: any }[] = [];
    const riadky = [
      { id: "tb", iban: "SK5811000000002946309470", external_account_id: "x", unavailable_since: "2026-12-12T06:30:20Z", unavailable_reason: "Banka účet nepozná (NO_ACCOUNT)." },
      { id: "csob", iban: "SK2775002000020009163447", external_account_id: "y", unavailable_since: null, unavailable_reason: null },
      { id: "hotovy", iban: "SK0000000000000000000001", external_account_id: "z", unavailable_since: "2026-12-01T00:00:00Z", unavailable_reason: DOVOD_MIMO_SUHLASU },
      { id: "vub", iban: "SK6802000000007311308151", external_account_id: "18283", unavailable_since: null, unavailable_reason: null },
      { id: "cudzi", iban: "SK9900000000000000000009", external_account_id: "w", unavailable_since: "2026-12-30T00:00:00Z", unavailable_reason: DOVOD_CUDZI_UCET },
      { id: "vub2", iban: "SK6802000000007311308151", external_account_id: "old", unavailable_since: null, unavailable_reason: null },
      { id: "karta", iban: null, external_account_id: "k9", unavailable_since: null, unavailable_reason: null },
    ];
    const zoradene = { data: riadky };
    const db: any = {
      from: () => ({
        select: () => ({ eq: () => ({ order: () => ({ order: async () => zoradene }) }) }),
        update: (data: any) => ({ eq: async (_k: string, id: unknown) => (zapisy.push({ id, data }), { error: null }) }),
      }),
    };
    const konce = await oznacUctyMimoSuhlasu(db, "c1", [
      { iban: "SK6802000000007311308151", external_account_id: "18283" },
    ]);
    expect(konce).toEqual(["9470", "3447", "0001", "0009"]);
    // cudzí si dôvod nechá, hotový sa nepreznačuje, karta nie, zdvojený VÚB áno
    expect(zapisy.map((z) => z.id)).toEqual(["tb", "csob", "vub2"]);
    expect(zapisy[2].data.unavailable_reason).toBe(DOVOD_ZDVOJENY);
    expect(zapisy[0].data).toEqual({ unavailable_since: "2026-12-12T06:30:20Z", unavailable_reason: DOVOD_MIMO_SUHLASU });
    expect(zapisy[1].data.unavailable_since).toBeTruthy();
  });
});

describe("napojenie v kóde (statická kontrola)", () => {
  const src = (p: string) => readFileSync(join(__dirname, p), "utf8");

  it("vydaný účet stratí značku nedostupnosti, okrem účtu inej firmy", () => {
    const s = src("tatrabanka.server.ts");
    expect(s).toMatch(/: \{ unavailable_since: null, unavailable_reason: null \}\)/);
    expect(s).toMatch(/const cudzi =\s*jeDovodCudziUcet\(match\.unavailable_reason\) \|\|\s*\(await ibanMaInaFirma\(supabaseAdmin, companyId, iban\)\)/);
    expect(s).toMatch(/const iban = a\.iban \?\? match\.iban \?\? null;/);
  });
  it("prázdny zoznam účtov z banky: pohyby sa neťahajú", () => {
    expect(src("bank-sync.server.ts")).toMatch(/if \(vydanych === 0\) \{[\s\S]{0,600}?return \{ \.\.\.base/);
  });
  it("nočný beh ide cez upsertBankAccounts + oznacUctyMimoSuhlasu a pri NO_ACCOUNT účet natrvalo neoznačí", () => {
    const s = src("bank-sync.server.ts");
    expect(s).toMatch(/await upsertBankAccounts\(conn\.company_id, conn\.id, list\)/);
    expect(s).toMatch(/await oznacUctyMimoSuhlasu\(supabaseAdmin, conn\.id, list\)/);
    expect(s).not.toMatch(/oznacNedostupny/);
  });
  it("návrat z banky aj ručné načítanie účtov označia účty mimo súhlasu", () => {
    expect(src("../../routes/api/public/tatrabanka/callback.ts")).toMatch(/oznacUctyMimoSuhlasu\(/);
    expect(src("tatrabanka.functions.ts")).toMatch(/oznacUctyMimoSuhlasu\(/);
  });
});
