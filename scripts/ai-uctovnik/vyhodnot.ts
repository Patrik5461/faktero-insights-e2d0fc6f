/*
  Vyhodnotenie AI účtovníka (FAK-691) na skúšobnej sade otázok.

  Pre každú otázku spustí agenta (`agent.server.ts`, bez UI) s kontextom demo
  firmy (dáta firmy len na čítanie, zúžené na jej company_id) a ohodnotí:
    (a) kľúčové výrazy — či odpoveď obsahuje všetky `kluc` (bez diakritiky,
        medzery v číslach sa ignorujú: „50 000“ = „50000“),
    (b) paragrafy — či citácie v odpovedi obsahujú očakávané § z `citacia`
        (predpis + číslo paragrafu; odsek sa nevyžaduje). Prejde, keď je medzi
        citáciami prvý očakávaný § a aspoň polovica ostatných. Keď očakávaná
        citácia smeruje len mimo bázy (opatrenie MF SR), stačí výhrada
        k opatreniu v odpovedi,
    (c) model-sudca (Claude) proti `spravna_odpoved` → spravne / ciastocne /
        nespravne s dôvodom.
  „Správne so správnym §“ = (c) spravne A (b) prešlo.

  POUŽITIE (z koreňa repa; kľúče sa berú z ~/ecosystem.config.cjs a nevypisujú sa):
    JITI_ALIAS='{"@/":"'$PWD'/src/"}' npx jiti scripts/ai-uctovnik/vyhodnot.ts
      --sada <json>       (predvolene ~/.claude/jobs/d7c5304b/tmp/ai-uctovnik/skusobna-sada.json)
      --vystup <adresár>  (predvolene adresár sady)
      --kolo <n>          (označenie kola do názvu súboru, predvolene 1)
      --len SK-DPH-01,…   (len vybrané otázky)
      --paralel <n>       (súbežne, predvolene 4)
      --strop-usd <n>     (zastaví sa po prekročení, predvolene 40)
      --oprava <adresár>  JSON zo `scripts/zakony/stiahni.ts --len-cache --vystup <adresár>`:
                          paragrafy týchto predpisov sa čítajú z neho namiesto z DB
                          (overenie opravy parsera pred zápisom do DB)
*/
import { createRequire } from "node:module";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type Anthropic from "@anthropic-ai/sdk";

type Otazka = {
  id: string;
  krajina: "SK" | "CZ";
  oblast?: string;
  otazka: string;
  k_datumu: string;
  spravna_odpoved: string;
  kluc: string[];
  citacia: string;
  zdroj_url: string;
};

const arg = (n: string, d?: string) => {
  const i = process.argv.indexOf(`--${n}`);
  return i >= 0 ? process.argv[i + 1] : d;
};
const SADA = arg("sada", "/home/patrik/.claude/jobs/d7c5304b/tmp/ai-uctovnik/skusobna-sada.json")!;
const VYSTUP = arg("vystup", dirname(SADA))!;
const KOLO = arg("kolo", "1")!;
const LEN = arg("len")
  ?.split(",")
  .map((s) => s.trim());
const PARALEL = Number(arg("paralel", "4"));
const STROP_USD = Number(arg("strop-usd", "40"));
const OPRAVA = arg("oprava");
const DEMO = {
  company_id: "6d7e0b9b-3e91-4e88-8899-a12de8b909c4",
  user_id: "6e311d4c-e782-4305-8a35-97664884a970",
};

// Kľúče z ecosystem (nikam sa nevypisujú). Testovací režim vitest sa NEnastavuje,
// meranie do `ai_pouzitie` skript nevolá — tokeny sa sčítajú tu.
const env = createRequire(import.meta.url)("/home/patrik/ecosystem.config.cjs").apps[0].env ?? {};
for (const [k, v] of Object.entries(env))
  if (process.env[k] === undefined) process.env[k] = String(v);

/** USD za milión tokenov (cenník Anthropic; Opus 5.5). */
const CENY: Record<string, { in: number; out: number; cr: number; cw: number }> = {
  "claude-opus-5-5": { in: 4, out: 20, cr: 0.2, cw: 5 },
  "claude-sonnet-5-5": { in: 2, out: 10, cr: 0.1, cw: 2.5 },
  "claude-haiku-5-5": { in: 0.1, out: 0.5, cr: 0.01, cw: 0.125 },
};
type Tok = { vstup: number; vystup: number; cache_citanie: number; cache_zapis: number };
const cena = (model: string, t: Tok) => {
  const c = CENY[model] ?? CENY["claude-opus-5-5"];
  return (t.vstup * c.in + t.vystup * c.out + t.cache_citanie * c.cr + t.cache_zapis * c.cw) / 1e6;
};

/* --------------------------- hodnotenie (a), (b) --------------------------- */

const bezDia = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[\u00a0\u202f\u2009]/g, " ")
    .replace(/(\d)[ .](?=\d{3}\b)/g, "$1")
    .replace(/\s+/g, " ")
    .trim();

export function obsahujeKluc(odpoved: string, kluc: string): boolean {
  const o = bezDia(odpoved);
  const k = bezDia(kluc).replace(/\)$/, "");
  // Skloňovanie: dlhšie slová sa porovnávajú bez posledných dvoch písmen
  // („vyhotovil doklad“ = „vyhotovila doklad“); čísla a § presne.
  const vzor = k
    .split(" ")
    .map((w) => {
      const e = w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      return /^[a-z]{5,}$/.test(w) ? `${w.slice(0, -2)}[a-z]*` : e;
    })
    .join("\\s*");
  const re = new RegExp(
    vzor +
      (/[0-9]$/.test(k) || /^[a-z]{1,4}$/.test(k.split(" ").pop() ?? "") ? "(?![0-9a-z])" : ""),
  );
  return re.test(o);
}

async function main() {
  const sada: Otazka[] = JSON.parse(readFileSync(SADA, "utf8")).filter(
    (o: Otazka) => !LEN || LEN.includes(o.id),
  );
  const { odpovedzAiUctovnik } = await import("../../src/lib/faktero/ai-uctovnik/agent.server");
  const { datoveNastroje } = await import("../../src/lib/faktero/ai-uctovnik/agent-data.server");
  const { citacieZOdpovede } = await import("../../src/lib/faktero/ai-uctovnik/citacie-odpovede");
  const { modelAiUctovnika } = await import("../../src/lib/faktero/ai-modely");
  const { dajKlienta } = await import("../../src/lib/faktero/anthropic.server");
  const { supabaseAdmin } = await import("../../src/integrations/supabase/client.server");
  const { predvolenyZdroj } = await import("../../src/lib/faktero/ai-uctovnik/zakony.server");
  const zdroj = predvolenyZdroj();
  if (OPRAVA) {
    const { readdirSync } = await import("node:fs");
    const opravene = new Map<string, Record<string, unknown>[]>();
    for (const f of readdirSync(OPRAVA).filter((x) => x.endsWith(".json"))) {
      const j = JSON.parse(readFileSync(join(OPRAVA, f), "utf8"));
      if (j?.predpis?.id && Array.isArray(j.riadky)) opravene.set(j.predpis.id, j.riadky);
    }
    const povodny = zdroj.paragraf.bind(zdroj);
    zdroj.paragraf = async (predpisId, paragraf) => {
      const r = opravene.get(predpisId);
      if (!r) return povodny(predpisId, paragraf);
      return r
        .filter((x) => x.paragraf === paragraf)
        .map((x) => ({ ...x, id: `${predpisId}|${x.kluc}|${x.platne_od}` })) as never;
    };
    console.log(`Oprava parsera: ${[...opravene.keys()].join(", ")} z ${OPRAVA}`);
  }
  const model = modelAiUctovnika();
  const sudcaModel = process.env.AI_UCTOVNIK_SUDCA ?? "claude-opus-5-5";
  const dnes = new Date().toISOString().slice(0, 10);
  const klient = dajKlienta();

  /** Očakávané § z `citacia` (predpis doplnený z inej citácie v tom istom reťazci). */
  function ocakavane(o: Otazka) {
    const c = citacieZOdpovede(o.citacia, o.krajina, []);
    let posledny: string | null = null;
    const out: { predpis_id: string | null; paragraf: string; mimo: boolean }[] = [];
    for (const x of c) {
      const p = x.predpis_id ?? (x.mimo_bazy ? null : posledny);
      if (x.predpis_id) posledny = x.predpis_id;
      out.push({ predpis_id: p, paragraf: x.paragraf, mimo: x.mimo_bazy });
    }
    // Predpis chýba aj spätne („§ 52zzzb ods. 4“ za bodkočiarkou) — vezmi prvý známy.
    const prvy = out.find((x) => x.predpis_id)?.predpis_id ?? null;
    return out.map((x) => (x.predpis_id || x.mimo ? x : { ...x, predpis_id: prvy }));
  }

  async function sudca(o: Otazka, odpoved: string, t: Tok) {
    const r = await klient.messages.create({
      model: sudcaModel,
      max_tokens: 4000,
      output_config: {
        effort: "low",
        format: {
          type: "json_schema",
          schema: {
            type: "object",
            properties: {
              hodnotenie: { type: "string", enum: ["spravne", "ciastocne", "nespravne"] },
              dovod: { type: "string" },
            },
            required: ["hodnotenie", "dovod"],
            additionalProperties: false,
          },
        },
      },
      system:
        "Si prísny hodnotiteľ odpovedí daňového/účtovného asistenta (SK/CZ právo). Porovnaj ODPOVEĎ so VZOROVOU odpoveďou. „spravne“ = všetky podstatné fakty (sadzby, sumy, lehoty, podmienky, záver) sedia a nič podstatné nie je v rozpore so vzorom; doplnenie navyše neuškodí, ak je správne. „ciastocne“ = hlavný záver sedí, ale chýba alebo je nepresná dôležitá časť. „nespravne“ = hlavný záver je zlý, alebo odpoveď odmietla odpovedať, hoci vzor odpoveď má. Výhrady k zdroju (napr. že opatrenie MF SR nie je v báze) nie sú chyba, ak je obsah správny. Dôvod napíš jednou–dvomi vetami po slovensky.",
      messages: [
        {
          role: "user",
          content: `OTÁZKA (${o.krajina}, k ${o.k_datumu}):\n${o.otazka}\n\nVZOROVÁ ODPOVEĎ:\n${o.spravna_odpoved}\nOčakávaná citácia: ${o.citacia}\n\nODPOVEĎ NA HODNOTENIE:\n${odpoved}`,
        },
      ],
    } as Anthropic.MessageCreateParamsNonStreaming);
    const u = r.usage;
    t.vstup += u.input_tokens ?? 0;
    t.vystup += u.output_tokens ?? 0;
    t.cache_citanie += u.cache_read_input_tokens ?? 0;
    t.cache_zapis += u.cache_creation_input_tokens ?? 0;
    const text = r.content
      .filter((b): b is Anthropic.TextBlock => b.type === "text")
      .map((b) => b.text)
      .join("");
    try {
      return JSON.parse(text) as {
        hodnotenie: "spravne" | "ciastocne" | "nespravne";
        dovod: string;
      };
    } catch {
      return {
        hodnotenie: "nespravne" as const,
        dovod: `Sudca nevrátil JSON: ${text.slice(0, 200)}`,
      };
    }
  }

  const vysledky: Record<string, unknown>[] = [];
  const spolu = {
    agent: { vstup: 0, vystup: 0, cache_citanie: 0, cache_zapis: 0 },
    sudca: { vstup: 0, vystup: 0, cache_citanie: 0, cache_zapis: 0 },
  };
  let usd = 0;
  let zastavene = false;
  const fronta = [...sada];

  async function pracovnik() {
    while (fronta.length && !zastavene) {
      const o = fronta.shift()!;
      const z = Date.now();
      let zaznam: Record<string, unknown>;
      try {
        const odp = await odpovedzAiUctovnik(
          {
            model,
            effort: "medium",
            dnes,
            data: datoveNastroje(supabaseAdmin, DEMO.company_id, DEMO.user_id, dnes),
            zakony: zdroj,
            volajModel: (p, signal) => klient.messages.create(p, { signal }),
            terminMs: 300_000,
          },
          // Názov firmy sa nedáva — otázky sú všeobecné a model by inak predpokladal s.r.o.
          { otazka: o.otazka, krajina: o.krajina, k_datumu: o.k_datumu, firma: null },
        );
        const klucChyba = o.kluc.filter((k) => !obsahujeKluc(odp.text, k));
        const oc = ocakavane(o);
        const vBaze = oc.filter((x) => !x.mimo && x.predpis_id);
        const najdene = vBaze.filter((x) =>
          odp.citacie.some((c) => c.predpis_id === x.predpis_id && c.paragraf === x.paragraf),
        );
        let paragrafOk: boolean;
        if (vBaze.length === 0) {
          paragrafOk = /23054|opatren/i.test(odp.text) || odp.citacie.some((c) => c.mimo_bazy);
        } else {
          const prvy = vBaze[0];
          const maPrvy = najdene.includes(prvy);
          paragrafOk = maPrvy && najdene.length >= Math.ceil(vBaze.length / 2);
        }
        const tSudca = { vstup: 0, vystup: 0, cache_citanie: 0, cache_zapis: 0 };
        const s = await sudca(o, odp.text, tSudca);
        for (const k of Object.keys(spolu.agent) as (keyof Tok)[]) {
          spolu.agent[k] += odp.tokeny[k];
          spolu.sudca[k] += tSudca[k];
        }
        const usdOtazky = cena(model, odp.tokeny) + cena(sudcaModel, tSudca);
        usd += usdOtazky;
        zaznam = {
          id: o.id,
          oblast: o.oblast,
          otazka: o.otazka,
          k_datumu: o.k_datumu,
          odpoved: odp.text,
          citacie: odp.citacie,
          nastroje: odp.nastroje.map((n) => ({
            nazov: n.nazov,
            vstup: n.vstup,
            vysledok: n.vysledok,
            chyba: n.chyba,
          })),
          kola: odp.kola,
          neuplna: odp.neuplna,
          kluc_ok: klucChyba.length === 0,
          kluc_chyba: klucChyba,
          ocakavane_paragrafy: oc,
          najdene_paragrafy: najdene.map((x) => `${x.predpis_id} § ${x.paragraf}`),
          paragraf_ok: paragrafOk,
          neoverene_citacie: odp.citacie
            .filter((c) => !c.overena && !c.mimo_bazy)
            .map((c) => `${c.oznacenie} ${c.predpis}`),
          sudca: s,
          spravne_so_spravnym_par: s.hodnotenie === "spravne" && paragrafOk,
          tokeny: odp.tokeny,
          usd: Math.round(usdOtazky * 10000) / 10000,
          sekundy: Math.round((Date.now() - z) / 1000),
        };
      } catch (e) {
        zaznam = {
          id: o.id,
          otazka: o.otazka,
          chyba: String((e as Error)?.message ?? e).slice(0, 500),
          spravne_so_spravnym_par: false,
        };
      }
      vysledky.push(zaznam);
      console.log(
        `${o.id}: ${zaznam.chyba ? `CHYBA ${zaznam.chyba}` : `${(zaznam.sudca as { hodnotenie: string }).hodnotenie} § ${zaznam.paragraf_ok ? "ok" : "CHÝBA"} kľúč ${zaznam.kluc_ok ? "ok" : (zaznam.kluc_chyba as string[]).join("|")} ${zaznam.sekundy}s $${zaznam.usd}`} (spolu $${usd.toFixed(2)})`,
      );
      if (usd > STROP_USD) {
        zastavene = true;
        console.log(`Strop ${STROP_USD} USD prekročený — zastavujem.`);
      }
    }
  }
  await Promise.all(Array.from({ length: Math.max(1, PARALEL) }, pracovnik));

  vysledky.sort(
    (a, b) => sada.findIndex((o) => o.id === a.id) - sada.findIndex((o) => o.id === b.id),
  );
  const n = vysledky.length;
  const pocet = (f: (r: Record<string, unknown>) => boolean) => vysledky.filter(f).length;
  const suhrn = {
    datum: new Date().toISOString(),
    kolo: KOLO,
    model,
    sudca: sudcaModel,
    otazok: n,
    spravne_so_spravnym_paragrafom: pocet((r) => r.spravne_so_spravnym_par === true),
    sudca_spravne: pocet((r) => (r.sudca as { hodnotenie?: string })?.hodnotenie === "spravne"),
    sudca_ciastocne: pocet((r) => (r.sudca as { hodnotenie?: string })?.hodnotenie === "ciastocne"),
    sudca_nespravne: pocet((r) => (r.sudca as { hodnotenie?: string })?.hodnotenie === "nespravne"),
    paragraf_ok: pocet((r) => r.paragraf_ok === true),
    kluc_ok: pocet((r) => r.kluc_ok === true),
    chyby_behu: pocet((r) => Boolean(r.chyba)),
    s_neoverenou_citaciou: pocet((r) => ((r.neoverene_citacie as string[]) ?? []).length > 0),
    tokeny: spolu,
    usd: Math.round(usd * 100) / 100,
    zastavene_stropom: zastavene,
  };
  const zaklad = join(VYSTUP, `vyhodnotenie-${dnes}-kolo${KOLO}`);
  writeFileSync(`${zaklad}.json`, JSON.stringify({ suhrn, vysledky }, null, 2));

  const md: string[] = [
    `# Vyhodnotenie AI účtovníka — kolo ${KOLO} (${dnes})`,
    "",
    `- Model: \`${model}\` (effort medium), sudca: \`${sudcaModel}\``,
    `- **Správne so správnym §: ${suhrn.spravne_so_spravnym_paragrafom}/${n}** (cieľ ≥ 45/50)`,
    `- Sudca: správne ${suhrn.sudca_spravne}, čiastočne ${suhrn.sudca_ciastocne}, nesprávne ${suhrn.sudca_nespravne}`,
    `- Očakávaný § v citáciách: ${suhrn.paragraf_ok}/${n} · všetky kľúčové výrazy: ${suhrn.kluc_ok}/${n} · odpovede s neoverenou citáciou: ${suhrn.s_neoverenou_citaciou} · chyby behu: ${suhrn.chyby_behu}`,
    `- Tokeny agent: vstup ${spolu.agent.vstup}, výstup ${spolu.agent.vystup}, cache čítanie ${spolu.agent.cache_citanie}, cache zápis ${spolu.agent.cache_zapis}`,
    `- Tokeny sudca: vstup ${spolu.sudca.vstup}, výstup ${spolu.sudca.vystup}`,
    `- **Náklady spolu: ${suhrn.usd} USD**${zastavene ? " (zastavené stropom)" : ""}`,
    "",
    "## Chyby (nie „správne so správnym §“)",
    "",
  ];
  for (const r of vysledky) {
    if (r.spravne_so_spravnym_par) continue;
    if (r.chyba) {
      md.push(`- **${r.id}** — chyba behu: ${r.chyba}`);
      continue;
    }
    const s = r.sudca as { hodnotenie: string; dovod: string };
    md.push(
      `- **${r.id}** — sudca: ${s.hodnotenie} (${s.dovod}); § ${r.paragraf_ok ? "ok" : `CHÝBA (očakávané ${(r.ocakavane_paragrafy as { predpis_id: string | null; paragraf: string }[]).map((x) => `${x.predpis_id ?? "mimo bázy"} § ${x.paragraf}`).join(", ")}; nájdené ${(r.najdene_paragrafy as string[]).join(", ") || "—"})`}${(r.kluc_chyba as string[]).length ? `; chýba kľúč: ${(r.kluc_chyba as string[]).join(" | ")}` : ""}${(r.neoverene_citacie as string[]).length ? `; neoverené citácie: ${(r.neoverene_citacie as string[]).join(", ")}` : ""}`,
    );
  }
  md.push(
    "",
    "## Prehľad",
    "",
    "| id | sudca | § | kľúč | kôl | s | USD |",
    "|---|---|---|---|---|---|---|",
  );
  for (const r of vysledky)
    md.push(
      `| ${r.id} | ${(r.sudca as { hodnotenie?: string })?.hodnotenie ?? "chyba"} | ${r.paragraf_ok ? "✓" : "✗"} | ${r.kluc_ok ? "✓" : "✗"} | ${r.kola ?? ""} | ${r.sekundy ?? ""} | ${r.usd ?? ""} |`,
    );
  writeFileSync(`${zaklad}.md`, md.join("\n") + "\n");
  console.log(
    `\n${suhrn.spravne_so_spravnym_paragrafom}/${n} správne so správnym § · ${suhrn.usd} USD\n${zaklad}.md`,
  );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
