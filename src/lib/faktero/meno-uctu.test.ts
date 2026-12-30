import { describe, expect, it, vi } from "vitest";
import {
  mapaMienUctov,
  menoUctu,
  nacitajMenaUctov,
  nacitajMenaUctovPodlaFirmy,
  podlaMena,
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

describe("menové podúčty", () => {
  it("pri jedinom riadku s IBAN ostáva vlastné meno bez meny", () => {
    const m = mapaMienUctov([{ iban: "LT123", name: "Hlavný účet" }], [{ iban: "LT123" }]);
    expect(menoUctu({ iban: "LT123", account_name: "Wise", currency: "EUR" }, m)).toBe("Hlavný účet");
  });

  it("pri viacerých riadkoch s tým istým IBAN pridá menu", () => {
    const m = mapaMienUctov([{ iban: "LT123", name: "Hlavný účet" }], [{ iban: "LT123" }, { iban: "lt 123" }]);
    expect(menoUctu({ iban: "LT123", account_name: "Wise USD", currency: "usd" }, m)).toBe("Hlavný účet (USD)");
    expect(menoUctu({ iban: "LT123", account_name: "Wise", currency: null }, m)).toBe("Hlavný účet");
  });
});

describe("podlaMena", () => {
  it("zoradí podľa zobrazeného mena", () => {
    expect(podlaMena([{ m: "Účet" }, { m: "Banka" }, { m: null }], (x) => x.m).map((x) => x.m)).toEqual([
      null,
      "Banka",
      "Účet",
    ]);
  });
});

describe("nacitajMenaUctov", () => {
  /** Falošný klient: tabuľka → riadky; filtre eq/in sa vyhodnotia nad company_id. */
  const klient = (tabulky: Record<string, unknown[] | { chyba: string }>) => ({
    from: (t: string) => {
      const zdroj = tabulky[t] ?? [];
      let filter: (r: any) => boolean = () => true;
      let rozsah: [number, number] | null = null;
      const vysledok = () => {
        if (!Array.isArray(zdroj)) return { data: null, error: { message: zdroj.chyba } };
        const r = zdroj.filter(filter);
        return { data: rozsah ? r.slice(rozsah[0], rozsah[1] + 1) : r, error: null };
      };
      const q: any = {
        select: () => q,
        eq: (_s: string, v: string) => ((filter = (r) => r.company_id === v), q),
        in: (_s: string, v: string[]) => ((filter = (r) => v.includes(r.company_id)), q),
        order: () => q,
        range: (od: number, po: number) => ((rozsah = [od, po]), q),
        then: (ok: (x: unknown) => unknown, zle?: (e: unknown) => unknown) => Promise.resolve(vysledok()).then(ok, zle),
      };
      return q;
    },
  });

  it("načíta mená aj počty podúčtov firmy", async () => {
    const m = await nacitajMenaUctov(
      klient({
        company_bank_accounts: [{ company_id: "f1", iban: "LT123", name: "Hlavný" }],
        bank_accounts: [
          { company_id: "f1", iban: "LT123" },
          { company_id: "f1", iban: "LT123" },
          { company_id: "f2", iban: "LT123" },
        ],
      }),
      "f1",
    );
    expect(m.get("LT123")).toEqual({ meno: "Hlavný", pocet: 2 });
  });

  it("pri chybe vráti prázdnu mapu a zaloguje", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await nacitajMenaUctov(klient({ company_bank_accounts: { chyba: "x" } }), "f1")).size).toBe(0);
    expect(
      (
        await nacitajMenaUctov(
          {
            from: () => {
              throw new Error("x");
            },
          },
          "f1",
        )
      ).size,
    ).toBe(0);
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });

  it("rozdelí mená podľa firmy — rovnaký IBAN v inej firme sa nemieša", async () => {
    const m = await nacitajMenaUctovPodlaFirmy(
      klient({
        company_bank_accounts: [
          { company_id: "f1", iban: "SK1411000000002942307072", name: "TB prvej" },
          { company_id: "f2", iban: "SK1411000000002942307072", name: "TB druhej" },
        ],
        bank_accounts: [],
      }),
      ["f1", "f2"],
    );
    expect(menoUctu({ iban: "SK1411000000002942307072", account_name: "z banky" }, m.get("f1"))).toBe("TB prvej");
    expect(menoUctu({ iban: "SK1411000000002942307072", account_name: "z banky" }, m.get("f2"))).toBe("TB druhej");
    expect(menoUctu({ iban: "SK1411000000002942307072", account_name: "z banky" }, m.get("f3"))).toBe("z banky");
    expect((await nacitajMenaUctovPodlaFirmy(klient({}), [])).size).toBe(0);
  });
});
