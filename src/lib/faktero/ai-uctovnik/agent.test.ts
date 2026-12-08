import { describe, expect, it, vi } from "vitest";
import type Anthropic from "@anthropic-ai/sdk";
import { povoleneFirmy, smieAiUctovnika, AI_UCTOVNIK_FIRMY_PREDVOLENE } from "./pristup";
import { maPristupAiUctovnika } from "./pristup.server";
import { citacieZOdpovede, type NacitaneUstanovenie } from "./citacie-odpovede";
import { odpovedzAiUctovnik } from "./agent.server";
import { rozsirOtazku } from "./synonyma";
import type { RiadokZakona, ZakonyZdroj } from "./zakony.server";

const PALIERA = "ee86eb5f-57b7-445a-9b3c-8e6058a905ca";
const INA = "6d7e0b9b-3e91-4e88-8899-a12de8b909c4";

describe("prístup — pravidlo", () => {
  it("predvolený zoznam a premenná prostredia", () => {
    expect(povoleneFirmy(undefined)).toEqual([...AI_UCTOVNIK_FIRMY_PREDVOLENE]);
    expect(povoleneFirmy(` ${INA.toUpperCase()}, nezmysel ;${PALIERA}`)).toEqual([INA, PALIERA]);
    expect(povoleneFirmy("")).toEqual([]);
  });
  it("vyžaduje admina platformy aj povolenú firmu aj členstvo", () => {
    const z = { povolene: [PALIERA] };
    expect(
      smieAiUctovnika({ ...z, adminPlatformy: true, clenFirmy: true, companyId: PALIERA }),
    ).toBe(true);
    expect(
      smieAiUctovnika({ ...z, adminPlatformy: false, clenFirmy: true, companyId: PALIERA }),
    ).toBe(false);
    expect(
      smieAiUctovnika({ ...z, adminPlatformy: true, clenFirmy: false, companyId: PALIERA }),
    ).toBe(false);
    expect(smieAiUctovnika({ ...z, adminPlatformy: true, clenFirmy: true, companyId: INA })).toBe(
      false,
    );
    expect(smieAiUctovnika({ ...z, adminPlatformy: true, clenFirmy: true, companyId: null })).toBe(
      false,
    );
  });
});

/** Falošný klient Supabase: vráti riadok len pre vymenované tabuľky. */
function klient(riadky: Record<string, unknown>) {
  const dotazy: string[] = [];
  return {
    dotazy,
    from(t: string) {
      dotazy.push(t);
      const q = {
        select: () => q,
        eq: () => q,
        maybeSingle: async () => ({ data: riadky[t] ?? null, error: null }),
      };
      return q;
    },
  };
}

describe("prístup — server", () => {
  it("admin platformy a člen povolenej firmy smie", async () => {
    const sb = klient({ platform_admins: { role: "admin" }, company_users: { role: "owner" } });
    expect(await maPristupAiUctovnika({ supabase: sb, userId: "u" }, PALIERA)).toBe(true);
  });
  it("bez riadku v platform_admins nesmie (ani majiteľ firmy)", async () => {
    const sb = klient({ company_users: { role: "owner" } });
    expect(await maPristupAiUctovnika({ supabase: sb, userId: "u" }, PALIERA)).toBe(false);
  });
  it("firma mimo zoznamu — do DB sa ani nejde", async () => {
    const sb = klient({
      platform_admins: { role: "superadmin" },
      company_users: { role: "owner" },
    });
    expect(await maPristupAiUctovnika({ supabase: sb, userId: "u" }, INA)).toBe(false);
    expect(sb.dotazy).toEqual([]);
  });
});

const N = (p: Partial<NacitaneUstanovenie>): NacitaneUstanovenie => ({
  predpis_id: "sk-222-2004",
  paragraf: "49",
  odsek: null,
  pismeno: null,
  znenie_od: "2026-01-01",
  url: "https://static.slov-lex.sk/static/SK/ZZ/2004/222/20260101.html#paragraf-49",
  citacia: "",
  ...p,
});

describe("citácie z odpovede", () => {
  it("plná citácia s odsekom — overená s URL a znením", () => {
    const c = citacieZOdpovede(
      "Odpočítať môžete (§ 49 ods. 2 zákona č. 222/2004 Z. z. o DPH (znenie účinné od 1. 1. 2026)).",
      "SK",
      [N({ odsek: "2", url: "u#paragraf-49.odsek-2" })],
    );
    expect(c).toEqual([
      expect.objectContaining({
        predpis_id: "sk-222-2004",
        predpis: "222/2004 Z. z.",
        oznacenie: "§ 49 ods. 2",
        znenie_od: "2026-01-01",
        url: "u#paragraf-49.odsek-2",
        overena: true,
        mimo_bazy: false,
      }),
    ]);
  });
  it("predpis za poslednou citáciou vo výpočte platí pre všetky", () => {
    const c = citacieZOdpovede(
      "Podľa § 19 ods. 4 a § 27 ods. 5 zákona č. 222/2004 Z. z. o DPH sa daň…",
      "SK",
      [N({ paragraf: "19", odsek: "4" })],
    );
    expect(c.map((x) => [x.predpis_id, x.oznacenie, x.overena])).toEqual([
      ["sk-222-2004", "§ 19 ods. 4", true],
      ["sk-222-2004", "§ 27 ods. 5", false],
    ]);
  });
  it("opatrenie MF SR je mimo bázy — nepripíše sa ZDPH ani pri rovnakom čísle §", () => {
    const c = citacieZOdpovede(
      "Účtuje sa podľa § 43 ods. 4 opatrenia MF SR č. 23054/2002-92.",
      "SK",
      [N({ paragraf: "43" })],
    );
    expect(c[0]).toMatchObject({ predpis_id: null, mimo_bazy: true, overena: false, url: null });
  });
  it("neoverená citácia (nenačítaná) a odstránenie duplicít", () => {
    const c = citacieZOdpovede("§ 85n zákona o DPH … a znova § 85n zákona o DPH", "SK", []);
    expect(c).toHaveLength(1);
    expect(c[0]).toMatchObject({ paragraf: "85n", overena: false, url: null });
  });
  it("české znění a odst.", () => {
    const c = citacieZOdpovede("§ 47 odst. 1 zákona č. 235/2004 Sb.", "CZ", [
      N({ predpis_id: "cz-235-2004", paragraf: "47", odsek: "1", url: "cz" }),
    ]);
    expect(c[0]).toMatchObject({ predpis: "235/2004 Sb.", oznacenie: "§ 47 odst. 1", url: "cz" });
  });
});

describe("synonymá", () => {
  it("auto → motorové vozidlo, ale nie „automaticky“", () => {
    expect(rozsirOtazku("odpočet DPH z auta", "SK")).toContain("motorové vozidlo");
    expect(rozsirOtazku("automaticky", "SK")).toBe("automaticky");
  });
});

/* ------------------------- slučka agenta (bez siete) ------------------------- */

const R49: RiadokZakona = {
  id: "1",
  predpis_id: "sk-222-2004",
  paragraf: "49",
  odsek: "2",
  pismeno: null,
  uroven: "odsek",
  nadpis: "Odpočítanie dane",
  uvod: null,
  text: "Platiteľ môže odpočítať od dane, ktorú je povinný platiť, daň…",
  platne_od: "2025-01-01",
  platne_do: null,
  kotva: "paragraf-49.odsek-2",
  zdroj_url: "https://static.slov-lex.sk/static/SK/ZZ/2004/222/",
};

const zdroj: ZakonyZdroj = {
  znenia: async () => ({
    "sk-222-2004": [
      {
        od: "2025-01-01",
        do: null,
        url: "https://static.slov-lex.sk/static/SK/ZZ/2004/222/20250101.html",
      },
    ] as never,
  }),
  paragraf: async (_p, par) => (par === "49" ? [R49] : []),
  fulltext: async () => [],
};

function sprava(content: unknown[], stop: Anthropic.Message["stop_reason"]): Anthropic.Message {
  return {
    id: "m",
    type: "message",
    role: "assistant",
    model: "claude-opus-5-5",
    content,
    stop_reason: stop,
    stop_sequence: null,
    usage: {
      input_tokens: 100,
      output_tokens: 20,
      cache_read_input_tokens: 50,
      cache_creation_input_tokens: 0,
    },
  } as unknown as Anthropic.Message;
}

describe("agent", () => {
  it("načíta paragraf nástrojom a vráti overenú citáciu; dáta firmy bez nástrojov", async () => {
    const volania: Anthropic.MessageCreateParamsNonStreaming[] = [];
    const volajModel = vi.fn(async (p: Anthropic.MessageCreateParamsNonStreaming) => {
      volania.push(structuredClone(p));
      if (volania.length === 1)
        return sprava(
          [
            {
              type: "tool_use",
              id: "t1",
              name: "cituj_paragraf",
              input: {
                predpis: "sk-222-2004",
                paragraf: "49",
                odsek: "2",
                pismeno: null,
                k_datumu: "2026-05-10",
              },
            },
          ],
          "tool_use",
        );
      return sprava(
        [
          {
            type: "text",
            text: "Áno (§ 49 ods. 2 zákona č. 222/2004 Z. z. o DPH (znenie účinné od 1. 1. 2025)).",
          },
        ],
        "end_turn",
      );
    });
    const o = await odpovedzAiUctovnik(
      { volajModel, model: "claude-opus-5-5", zakony: zdroj, data: null, dnes: "2026-12-08" },
      { otazka: "Kedy si môžem odpočítať DPH?", krajina: "SK", k_datumu: "2026-05-10" },
    );
    expect(volania[0].tools?.map((t) => (t as Anthropic.Tool).name)).toEqual([
      "hladaj_zakon",
      "cituj_paragraf",
      "prechodne_ustanovenia",
    ]);
    expect(o.kola).toBe(2);
    expect(o.nastroje[0]).toMatchObject({ nazov: "cituj_paragraf", chyba: false });
    expect(o.citacie).toEqual([
      expect.objectContaining({
        oznacenie: "§ 49 ods. 2",
        overena: true,
        znenie_od: "2025-01-01",
        url: "https://static.slov-lex.sk/static/SK/ZZ/2004/222/20250101.html#paragraf-49.odsek-2",
      }),
    ]);
    expect(o.tokeny).toEqual({ vstup: 200, vystup: 40, cache_citanie: 100, cache_zapis: 0 });
  });

  it("strop kôl: posledné kolo už bez nástrojov", async () => {
    const volajModel = vi.fn(async (p: Anthropic.MessageCreateParamsNonStreaming) =>
      p.tool_choice?.type === "none"
        ? sprava([{ type: "text", text: "Nenašiel som oporu." }], "end_turn")
        : sprava(
            [
              {
                type: "tool_use",
                id: `t${Math.random()}`,
                name: "hladaj_zakon",
                input: { otazka: "x y z", krajina: "SK", k_datumu: "2026-01-01", predpis: null },
              },
            ],
            "tool_use",
          ),
    );
    const o = await odpovedzAiUctovnik(
      { volajModel, model: "m", zakony: zdroj, data: null, dnes: "2026-12-08", maxKol: 2 },
      { otazka: "?", krajina: "SK", k_datumu: "2026-01-01" },
    );
    expect(volajModel).toHaveBeenCalledTimes(3);
    expect(o.text).toBe("Nenašiel som oporu.");
  });

  it("nástroj nad dátami bez dát firmy vráti chybu modelu, nezhodí odpoveď", async () => {
    let n = 0;
    const volajModel = vi.fn(async () =>
      n++ === 0
        ? sprava(
            [{ type: "tool_use", id: "a", name: "sumar_dph", input: { rok: 2026, mesiac: 1 } }],
            "tool_use",
          )
        : sprava([{ type: "text", text: "ok" }], "end_turn"),
    );
    const o = await odpovedzAiUctovnik(
      { volajModel, model: "m", zakony: zdroj, data: null, dnes: "2026-12-08" },
      { otazka: "DPH za január?", krajina: "SK", k_datumu: "2026-01-31" },
    );
    expect(o.nastroje[0]).toMatchObject({ nazov: "sumar_dph", chyba: true });
    expect(o.text).toBe("ok");
  });
});
