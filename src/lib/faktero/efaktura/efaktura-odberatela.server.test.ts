import { describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: {} }));
vi.mock("./epostak.server", () => ({
  firmyNaOverenieVSieti: async () => [],
  overUcastnikovUEPostaka: async () => [],
  jeTestovaciRezim: () => false,
}));

const { overVSmp, zistiStavy, zapisStavy, overAZapisOdberatelov, chybaChybajucichStlpcov } =
  await import("./efaktura-odberatela.server");

const p = (dic: string) => ({ id: `0245:${dic}`, scheme: "0245", identifier: dic });

describe("overVSmp (mock fetch)", () => {
  it("200 so ServiceGroup a Invoice BIS 3 → áno; 404 (môže byť v inom SMP) aj výpadok → neznámy", async () => {
    const telo =
      "<smp:ServiceGroup>busdox-docid-qns%3A%3Aurn%3Aoasis%3Anames%3Aspecification%3Aubl%3Aschema%3Axsd%3AInvoice-2%3A%3AInvoice%23%23urn%3Acen.eu%3Aen16931%3A2017%23compliant%23urn%3Afdc%3Apeppol.eu%3A2017%3Apoacc%3Abilling%3A3.0%3A%3A2.1</smp:ServiceGroup>";
    const f200 = vi.fn(async () => new Response(telo, { status: 200 }));
    expect((await overVSmp("0245:2121733614", f200 as any)).stav).toBe("ano");
    expect(f200).toHaveBeenCalledWith(
      "https://sml.peppol-smp.sk/iso6523-actorid-upis::0245:2121733614",
      expect.anything(),
    );
    const f404 = vi.fn(async () => new Response("", { status: 404 }));
    expect((await overVSmp("0245:1234567890", f404 as any)).stav).toBe("neznamy");
    const padne = vi.fn(async () => {
      throw new Error("timeout");
    });
    expect((await overVSmp("0245:1234567890", padne as any)).stav).toBe("neznamy");
    // Iná schéma než 0245 sa v slovenskom SMP nehľadá.
    const nevola = vi.fn();
    expect((await overVSmp("9929:CZ12345678", nevola as any)).stav).toBe("neznamy");
    expect(nevola).not.toHaveBeenCalled();
  });
});

describe("zistiStavy", () => {
  it("ePošták: výsledky v poradí, dávky po 50", async () => {
    const batch = vi.fn(async (u: { identifier: string }[], _firma?: string, _t?: number) =>
      u.map((x) => ({ found: x.identifier.endsWith("0"), accepts: x.identifier.endsWith("0") })),
    );
    const polozky = Array.from({ length: 75 }, (_, i) => p(String(2020000000 + i)));
    const r = await zistiStavy(polozky, null, {
      firmy: async () => ["firma-1"],
      batch,
      smp: async () => ({ stav: "neznamy", poskytovatel: null }),
    });
    expect(batch).toHaveBeenCalledTimes(2);
    expect(batch.mock.calls[0][0]).toHaveLength(50);
    expect(batch.mock.calls[1][0]).toHaveLength(25);
    expect(batch.mock.calls[0][1]).toBe("firma-1");
    expect(r.get("0245:2020000000")?.stav).toBe("ano");
    expect(r.get("0245:2020000001")?.stav).toBe("nie");
  });

  it("ePošták zlyhá → záloha SMP; keď ani SMP nevie, ostane neznámy (nikdy nie)", async () => {
    const smp = vi.fn(async (id: string) =>
      id.endsWith("1") ? { stav: "ano" as const, poskytovatel: null } : { stav: "neznamy" as const, poskytovatel: null },
    );
    const r = await zistiStavy([p("2020000001"), p("2020000002")], null, {
      firmy: async () => ["firma-1"],
      batch: async () => {
        throw new Error("503");
      },
      smp,
    });
    expect(smp).toHaveBeenCalledTimes(2);
    expect(r.get("0245:2020000001")?.stav).toBe("ano");
    expect(r.get("0245:2020000002")?.stav).toBe("neznamy");
  });

  it("bez firmy v ePoštákovi (testovací režim) len SMP", async () => {
    const batch = vi.fn();
    const r = await zistiStavy([p("2020000003")], null, {
      firmy: async () => [],
      batch: batch as any,
      smp: async () => ({ stav: "ano", poskytovatel: null }),
    });
    expect(batch).not.toHaveBeenCalled();
    expect(r.get("0245:2020000003")?.stav).toBe("ano");
  });
});

describe("zistiStavy — firmy a rozpočet", () => {
  it("401/403 → skúsi ďalšiu firmu; iná chyba → záloha", async () => {
    const batch = vi.fn(async (u: unknown[], firma: string, _t: number) => {
      if (firma === "zla") throw Object.assign(new Error("401"), { status: 401 });
      return u.map(() => ({ found: true, accepts: true }));
    });
    const r = await zistiStavy([p("2020000001")], null, {
      firmy: async () => ["zla", "dobra"],
      batch,
      smp: async () => ({ stav: "neznamy", poskytovatel: null }),
    });
    expect(batch.mock.calls.map((c) => c[1])).toEqual(["zla", "dobra"]);
    expect(r.get("0245:2020000001")?.stav).toBe("ano");
  });

  it("interaktívne: 8 s na ePoštáka, bez SMP pri viac než 5 ID", async () => {
    const batch = vi.fn(async (_u: unknown[], _f: string, _t: number) => {
      throw new Error("timeout");
    });
    const smp = vi.fn(async () => ({ stav: "ano" as const, poskytovatel: null }));
    const polozky = Array.from({ length: 6 }, (_, i) => p(String(2020000000 + i)));
    const r = await zistiStavy(polozky, null, { firmy: async () => ["f"], batch, smp }, { interaktivne: true });
    expect(batch.mock.calls[0][2]).toBe(8000);
    expect(smp).not.toHaveBeenCalled();
    expect([...r.values()].every((v) => v.stav === "neznamy")).toBe(true);
  });

  it("interaktívne: po vyčerpaní rozpočtu sa SMP už nevolá", async () => {
    let cas = 0;
    const smp = vi.fn(async () => {
      cas += 20_000;
      return { stav: "neznamy" as const, poskytovatel: null };
    });
    await zistiStavy(
      Array.from({ length: 5 }, (_, i) => p(String(2020000000 + i))),
      null,
      { firmy: async () => [], batch: vi.fn(), smp, teraz: () => cas },
      { interaktivne: true },
    );
    // Prvá skupina (5 ID) ide naraz, potom je rozpočet preč.
    expect(smp).toHaveBeenCalledTimes(5);
  });
});

/** Falošný klient: zaznamená update(...).in(...).is(...). */
function falosnyKlient(chyba: unknown = null) {
  const volania: { zmena: any; ids: string[]; lenPrazdne: boolean }[] = [];
  return {
    volania,
    from: () => ({
      update: (zmena: any) => {
        const v = { zmena, ids: [] as string[], lenPrazdne: false };
        volania.push(v);
        const q: any = {
          in: (_s: string, ids: string[]) => {
            v.ids = ids;
            return q;
          },
          is: () => {
            v.lenPrazdne = true;
            return q;
          },
          select: () => q,
          then: (res: any) => res({ data: chyba ? null : v.ids.map((id) => ({ id })), error: chyba }),
        };
        return q;
      },
    }),
  };
}

describe("zapisStavy", () => {
  it("áno/nie s dátumom; neznámy neprepíše známy stav ani dátum", async () => {
    const sb = falosnyKlient();
    const r = await zapisStavy(
      sb,
      new Map([
        ["c1", { stav: "ano", poskytovatel: "Kaja" }],
        ["c2", { stav: "ano", poskytovatel: "Kaja" }],
        ["c3", { stav: "neznamy", poskytovatel: null }],
      ]),
      "2026-12-27T03:00:00.000Z",
    );
    expect(r.zapisanych).toBe(3);
    const ano = sb.volania.find((v) => v.zmena.efaktura_stav === "ano")!;
    expect(ano.ids).toEqual(["c1", "c2"]);
    expect(ano.zmena).toEqual({
      efaktura_stav: "ano",
      efaktura_poskytovatel: "Kaja",
      efaktura_overene_at: "2026-12-27T03:00:00.000Z",
    });
    const nez = sb.volania.find((v) => v.zmena.efaktura_stav === "neznamy")!;
    expect(nez.zmena).toEqual({ efaktura_stav: "neznamy" });
    expect(nez.lenPrazdne).toBe(true);
  });

  it("chýbajúci stĺpec (pred migráciou) ticho skončí", async () => {
    const sb = falosnyKlient({ code: "42703", message: 'column "efaktura_stav" does not exist' });
    const r = await zapisStavy(sb, new Map([["c1", { stav: "nie", poskytovatel: null }]]));
    expect(r.chybaStlpcov).toBe(true);
    expect(chybaChybajucichStlpcov({ code: "PGRST204" })).toBe(true);
    expect(chybaChybajucichStlpcov({ code: "23505" })).toBe(false);
  });
});

describe("overAZapisOdberatelov", () => {
  it("rovnaké DIČ jedným dotazom pre všetkých odberateľov; neplatné ručné ID = chyba bez volania", async () => {
    const sb = falosnyKlient();
    const batch = vi.fn(async (u: unknown[], _f?: string, _t?: number) => u.map(() => ({ found: true, accepts: true })));
    const r = await overAZapisOdberatelov(
      sb,
      [
        { id: "c1", dic: "2121733614" },
        { id: "c2", ic_dph: "SK2121733614" },
        { id: "c3", peppol_id: "zle/id!" },
      ],
      null,
      { firmy: async () => ["f"], batch, smp: async () => ({ stav: "neznamy", poskytovatel: null }) },
    );
    expect(batch).toHaveBeenCalledTimes(1);
    expect(batch.mock.calls[0][0]).toHaveLength(1);
    expect(r.ano).toBe(2);
    expect(r.chyba).toBe(1);
  });
});
