import { describe, expect, it } from "vitest";
import {
  mapaMienUctov,
  menoUctu,
  nacitajMenaUctov,
  nacitajMenaUctovPodlaFirmy,
  sMenamiUctov,
} from "./meno-uctu";

const uctyFirmy = [
  { iban: "SK14 1100 0000 0029 4230 7072", name: "Tatra banka, a.s. …7072" },
  { iban: "SK1811110000001588856006", name: "  " },
];

describe("menoUctu", () => {
  it("vlastné meno z Firma → Bankové účty má prednosť pred menom z banky", () => {
    expect(menoUctu({ iban: "SK1411000000002942307072", account_name: "Eterno s.r.o." }, uctyFirmy)).toBe(
      "Tatra banka, a.s. …7072",
    );
  });

  it("IBAN sa porovnáva bez medzier a bez ohľadu na veľkosť písmen", () => {
    expect(menoUctu({ iban: "sk14 1100 0000 0029 4230 7072", account_name: "X" }, uctyFirmy)).toBe(
      "Tatra banka, a.s. …7072",
    );
  });

  it("bez vlastného mena (prázdne alebo iný IBAN) ostáva meno z banky", () => {
    expect(menoUctu({ iban: "SK1811110000001588856006", account_name: "U KONTO BUSINESS" }, uctyFirmy)).toBe(
      "U KONTO BUSINESS",
    );
    expect(menoUctu({ iban: "CZ6508000000192000145399", account_name: "Účet CZ" }, uctyFirmy)).toBe("Účet CZ");
  });

  it("bez IBAN sa nepáruje; bez mien vráti null", () => {
    expect(menoUctu({ iban: null, account_name: "Wallester" }, uctyFirmy)).toBe("Wallester");
    expect(menoUctu({ iban: null, account_name: null }, uctyFirmy)).toBeNull();
    expect(menoUctu({ iban: "SK1811110000001588856006", account_name: " " }, null)).toBeNull();
  });

  it("prijme aj hotovú mapu", () => {
    const m = mapaMienUctov(uctyFirmy);
    expect(m.size).toBe(1);
    expect(menoUctu({ iban: "SK1411000000002942307072", account_name: null }, m)).toBe("Tatra banka, a.s. …7072");
  });
});

describe("sMenamiUctov", () => {
  it("prepíše len account_name, ostatné polia a pôvodné pole nechá", () => {
    const vstup = [
      { id: "a", iban: "SK1411000000002942307072", account_name: "Eterno s.r.o.", balance: -145.67 },
      { id: "b", iban: "SK1811110000001588856006", account_name: "U KONTO BUSINESS", balance: 1 },
    ];
    const out = sMenamiUctov(vstup, uctyFirmy);
    expect(out[0]).toEqual({ id: "a", iban: "SK1411000000002942307072", account_name: "Tatra banka, a.s. …7072", balance: -145.67 });
    expect(out[1]).toBe(vstup[1]);
    expect(vstup[0].account_name).toBe("Eterno s.r.o.");
  });
});

describe("nacitajMenaUctov", () => {
  const klient = (vysledok: unknown) => ({
    from: (t: string) => ({
      select: () => ({
        in: (_s: string, ids: string[]) => {
          expect(t).toBe("company_bank_accounts");
          return Promise.resolve(typeof vysledok === "function" ? (vysledok as (i: string[]) => unknown)(ids) : vysledok);
        },
      }),
    }),
  });

  it("vráti riadky a pri chybe prázdny zoznam", async () => {
    expect(await nacitajMenaUctov(klient({ data: [{ iban: "X", name: "Y" }], error: null }), "f1")).toEqual([
      { iban: "X", name: "Y" },
    ]);
    expect(await nacitajMenaUctov(klient({ data: null, error: { message: "x" } }), "f1")).toEqual([]);
    expect(await nacitajMenaUctov({ from: () => { throw new Error("x"); } }, "f1")).toEqual([]);
    expect(await nacitajMenaUctov(klient({ data: [], error: null }), [])).toEqual([]);
  });

  it("rozdelí mená podľa firmy — rovnaký IBAN v inej firme sa nemieša", async () => {
    const m = await nacitajMenaUctovPodlaFirmy(
      klient({
        data: [
          { company_id: "f1", iban: "SK1411000000002942307072", name: "TB prvej" },
          { company_id: "f2", iban: "SK1411000000002942307072", name: "TB druhej" },
        ],
        error: null,
      }),
      ["f1", "f2"],
    );
    expect(menoUctu({ iban: "SK1411000000002942307072", account_name: "z banky" }, m.get("f1"))).toBe("TB prvej");
    expect(menoUctu({ iban: "SK1411000000002942307072", account_name: "z banky" }, m.get("f2"))).toBe("TB druhej");
    expect(menoUctu({ iban: "SK1411000000002942307072", account_name: "z banky" }, m.get("f3"))).toBe("z banky");
  });
});
