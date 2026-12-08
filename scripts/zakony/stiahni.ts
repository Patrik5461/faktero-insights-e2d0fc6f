/*
  Stiahnutie a aktualizácia znalostnej bázy zákonov pre AI účtovníka (FAK-691).

  Čo robí:
    1. pre každý predpis z `src/lib/faktero/ai-uctovnik/zakony-predpisy.ts` zistí
       zoznam znení (Slov-Lex `index.portal`, e-Sbírka SPARQL),
    2. stiahne všetky znenia účinné od `--od` (predvolene 2023-01-01; berie sa aj
       znenie, ktoré v ten deň už platilo) — pomaly, po jednom, s cache na disku,
    3. rozdelí ich na jednotky (odsek / písmeno / paragraf / príloha) a zlúči
       rovnaký text naprieč zneniami do jedného riadku s platnosťou od–do,
    4. zapíše JSON do výstupného priečinka, s `--zapis` aj do DB
       (`zakony_predpisy`, `zakony_paragrafy`; migrácia 20261208120000).

  Je idempotentný: rovnaké znenia dajú rovnaké riadky (id = hash predpisu,
  kľúča jednotky a začiatku platnosti); pri `--zapis` sa riadky, ktoré už
  nevznikli, z DB zmažú.

  Slušný klient: User-Agent bez osobných údajov (`ZAKONY_USER_AGENT` ho prepíše),
  požiadavky po jednej s pauzou (Slov-Lex 2 s, e-Sbírka 1 s — Crawl-delay 1),
  ukončené znenia sa z cache nikdy znova nesťahujú.

  POUŽITIE (z koreňa repa):
    JITI_ALIAS='{"@/":"'$PWD'/src/"}' npx jiti scripts/zakony/stiahni.ts
    ... --predpis sk-222-2004,cz-235-2004   # len vybrané
    ... --od 2023-01-01                      # od kedy znenia
    ... --vystup /cesta                      # JSON (predvolene ~/.claude/jobs/d7c5304b/tmp/ai-uctovnik/zakony)
    ... --len-cache                          # bez siete, len z cache
    ... --zapis                              # aj do DB (service role z prostredia / ecosystem.config.cjs)
*/
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { PREDPISY, type Predpis } from "../../src/lib/faktero/ai-uctovnik/zakony-predpisy";
import {
  jednotkyEsbirka,
  jednotkySlovLex,
  zlucZnenia,
  zneniaSlovLex,
  type FragmentEsbirka,
  type Jednotka,
  type RiadokDb,
  type Znenie,
} from "../../src/lib/faktero/ai-uctovnik/zakony-parsovanie";

const args = process.argv.slice(2);
const arg = (n: string) => {
  const i = args.indexOf(n);
  return i >= 0 ? args[i + 1] : undefined;
};
const OD = arg("--od") ?? "2023-01-01";
const VYSTUP = arg("--vystup") ?? "/home/patrik/.claude/jobs/d7c5304b/tmp/ai-uctovnik/zakony";
const CACHE = join(VYSTUP, "cache");
const LEN_CACHE = args.includes("--len-cache");
const ZAPIS = args.includes("--zapis");
const VYBER = arg("--predpis")
  ?.split(",")
  .map((s) => s.trim());
const UA =
  process.env.ZAKONY_USER_AGENT ?? "zakony-stahovac/1.0 (znalostna baza; sekvencne, s cache)";
const DNES = new Date().toISOString().slice(0, 10);

const SLOVLEX = "https://static.slov-lex.sk/static";
const ESBIRKA_SPARQL = "https://opendata.eselpoint.gov.cz/sparql";
const ESBIRKA_LD = "https://opendata.eselpoint.gov.cz/esel-esb/eli/cz";
const ESBIRKA_WEB = "https://e-sbirka.gov.cz";

mkdirSync(CACHE, { recursive: true });

/* ------------------------------ sieť + cache ------------------------------ */

const posledna = new Map<string, number>();
async function pockaj(host: string, ms: number) {
  const t = posledna.get(host) ?? 0;
  const zostava = t + ms - Date.now();
  if (zostava > 0) await new Promise((r) => setTimeout(r, zostava));
  posledna.set(host, Date.now());
}

let poziadaviek = 0;
async function stiahni(url: string, init: RequestInit = {}, pauzaMs = 2000): Promise<string> {
  const host = new URL(url).host;
  for (let pokus = 1; ; pokus++) {
    await pockaj(host, pauzaMs);
    poziadaviek++;
    try {
      const r = await fetch(url, {
        ...init,
        headers: { "User-Agent": UA, ...(init.headers ?? {}) },
        signal: AbortSignal.timeout(120_000),
      });
      if (r.ok) return await r.text();
      if (r.status < 500 && r.status !== 429) throw new Error(`HTTP ${r.status} ${url}`);
      if (pokus >= 4) throw new Error(`HTTP ${r.status} ${url} (po ${pokus} pokusoch)`);
    } catch (e) {
      if (pokus >= 4 || String(e).includes("HTTP 4")) throw e;
    }
    await new Promise((r) => setTimeout(r, 5000 * pokus));
  }
}

/**
 * Súbor z cache, ak ešte platí: `trvalo` (ukončené znenie) navždy, inak 20 h.
 */
async function sCache(
  kluc: string,
  trvalo: boolean,
  ziskaj: () => Promise<string>,
): Promise<string> {
  const cesta = join(CACHE, kluc);
  if (existsSync(cesta)) {
    const vek = Date.now() - statSync(cesta).mtimeMs;
    if (trvalo || LEN_CACHE || vek < 20 * 3600_000) return readFileSync(cesta, "utf8");
  }
  if (LEN_CACHE) throw new Error(`Nie je v cache: ${kluc}`);
  const obsah = await ziskaj();
  mkdirSync(join(cesta, ".."), { recursive: true });
  writeFileSync(cesta, obsah);
  return obsah;
}

/** Znenie, ktoré skončilo pred viac ako 60 dňami, sa už nemení. */
function ukoncene(z: Znenie): boolean {
  if (!z.do) return false;
  const hranica = new Date(Date.now() - 60 * 86400_000).toISOString().slice(0, 10);
  return z.do < hranica;
}

/** Znenia od `OD`: aj to, ktoré v deň `OD` už platilo. */
function zneniaOd(vsetky: Znenie[]): Znenie[] {
  return vsetky.filter((z) => z.do === null || z.do >= OD);
}

/* -------------------------------- Slov-Lex -------------------------------- */

async function slovLex(
  p: Predpis,
): Promise<{ znenia: Znenie[]; jednotky: { znenie: Znenie; jednotky: Jednotka[] }[] }> {
  if (p.zdroj.typ !== "slov-lex") throw new Error("zly zdroj");
  const cesta = `SK/${p.zdroj.zbierka}/${p.zdroj.rok}/${p.zdroj.cislo}`;
  const zaklad = `${SLOVLEX}/${cesta}/`;
  const index = await sCache(`${cesta}/index.portal`, false, () =>
    stiahni(`${zaklad}index.portal`),
  );
  const znenia = zneniaOd(zneniaSlovLex(index, zaklad));
  if (znenia.length === 0) throw new Error(`${p.cislo}: žiadne znenia v index.portal`);
  const out: { znenie: Znenie; jednotky: Jednotka[] }[] = [];
  for (const z of znenia) {
    const subor = `${z.od.replace(/-/g, "")}.html`;
    const html = await sCache(`${cesta}/${subor}`, ukoncene(z), () => stiahni(z.url));
    const jednotky = jednotkySlovLex(html);
    if (jednotky.length < 20)
      throw new Error(
        `${p.cislo} ${z.od}: podozrivo málo jednotiek (${jednotky.length}) — zmenila sa štruktúra HTML?`,
      );
    out.push({ znenie: z, jednotky });
    console.log(`  ${p.cislo} ${z.od}–${z.do ?? "…"}: ${jednotky.length} jednotiek`);
  }
  return { znenia, jednotky: out };
}

/* -------------------------------- e-Sbírka -------------------------------- */

const S = "PREFIX s: <https://slovník.gov.cz/datový/sbírka/pojem/>\n";

async function sparql(q: string): Promise<Record<string, { value: string }>[]> {
  const body = new URLSearchParams({ query: q }).toString();
  const txt = await stiahni(
    ESBIRKA_SPARQL,
    {
      method: "POST",
      body,
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "application/sparql-results+json",
      },
    },
    1000,
  );
  return JSON.parse(txt).results.bindings;
}

async function esbirka(
  p: Predpis,
): Promise<{ znenia: Znenie[]; jednotky: { znenie: Znenie; jednotky: Jednotka[] }[] }> {
  if (p.zdroj.typ !== "e-sbirka") throw new Error("zly zdroj");
  const akt = `${ESBIRKA_LD}/${p.zdroj.sbirka}/${p.zdroj.rok}/${p.zdroj.cislo}`;
  const cesta = `CZ/${p.zdroj.sbirka}/${p.zdroj.rok}/${p.zdroj.cislo}`;
  const zoznam = await sCache(`${cesta}/znenia.json`, false, async () =>
    JSON.stringify(
      await sparql(
        `${S}SELECT ?z ?od ?do ?typ WHERE { <${akt}> s:má-znění ?z . ?z s:účinnost-znění-od ?od .
           OPTIONAL { ?z s:účinnost-znění-do ?do } OPTIONAL { ?z s:má-typ-znění-právního-aktu ?typ } } ORDER BY ?od`,
      ),
    ),
  );
  const vsetky: Znenie[] = (JSON.parse(zoznam) as Record<string, { value: string }>[])
    .filter((b) => (b.typ?.value ?? "").endsWith("/KONSOL"))
    .map((b) => ({
      od: b.od.value.slice(0, 10),
      do: b.do?.value?.slice(0, 10) ?? null,
      url: `${ESBIRKA_WEB}/${p.zdroj.typ === "e-sbirka" ? p.zdroj.sbirka : ""}/${p.zdroj.rok}/${p.zdroj.cislo}/${b.od.value.slice(0, 10)}`,
    }))
    .sort((a, b) => (a.od < b.od ? -1 : 1));
  const znenia = zneniaOd(vsetky);
  if (znenia.length === 0) throw new Error(`${p.cislo}: žiadne konsolidované znenia`);

  const out: { znenie: Znenie; jednotky: Jednotka[] }[] = [];
  for (const z of znenia) {
    const iri = `${akt}/${z.od}`;
    const surove = await sCache(`${cesta}/${z.od}.json`, ukoncene(z), async () => {
      const vsetko: Record<string, { value: string }>[] = [];
      const STRANA = 5000;
      for (let offset = 0; ; offset += STRANA) {
        const strana = await sparql(
          `${S}SELECT ?f ?parent ?cit ?por ?typ ?text ?url WHERE {
             <${iri}> s:má-fragment-znění ?f .
             ?f s:obsahuje-fragment ?fr .
             OPTIONAL { ?f s:má-předka ?parent }
             OPTIONAL { ?f s:citace-označení-fragmentu-znění-právního-aktu ?cit }
             OPTIONAL { ?f s:pořadí-fragmentu-znění-právního-aktu ?por }
             OPTIONAL { ?f s:url-fragmentu-znění ?url }
             OPTIONAL { ?fr s:text-fragmentu ?text }
             OPTIONAL { ?fr s:má-typ-fragmentu ?typ }
           } ORDER BY ?f LIMIT ${STRANA} OFFSET ${offset}`,
        );
        vsetko.push(...strana);
        if (strana.length < STRANA) break;
      }
      return JSON.stringify(vsetko);
    });
    const fragmenty: FragmentEsbirka[] = (
      JSON.parse(surove) as Record<string, { value: string }>[]
    ).map((b) => ({
      f: b.f.value,
      rodic: b.parent?.value ?? null,
      citacia: b.cit?.value ?? null,
      poradie: b.por?.value ?? "",
      typ: (b.typ?.value ?? "").split("/").pop() ?? "",
      html: b.text?.value ?? "",
      url: b.url?.value ?? null,
    }));
    const jednotky = jednotkyEsbirka(fragmenty);
    if (jednotky.length < 20)
      throw new Error(`${p.cislo} ${z.od}: podozrivo málo jednotiek (${jednotky.length})`);
    out.push({ znenie: z, jednotky });
    console.log(
      `  ${p.cislo} ${z.od}–${z.do ?? "…"}: ${fragmenty.length} fragmentov → ${jednotky.length} jednotiek`,
    );
  }
  return { znenia, jednotky: out };
}

/* ---------------------------------- DB ----------------------------------- */

function idRiadku(r: RiadokDb): string {
  const h = createHash("sha256").update(`${r.predpis_id}|${r.kluc}|${r.platne_od}`).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

function nacitajProstredie() {
  try {
    const eco =
      createRequire(import.meta.url)("/home/patrik/ecosystem.config.cjs").apps[0].env ?? {};
    for (const [k, v] of Object.entries(eco))
      if (process.env[k] === undefined) process.env[k] = String(v);
  } catch {
    /* mimo servera stačí prostredie */
  }
}

async function zapisDoDb(p: Predpis, znenia: Znenie[], riadky: RiadokDb[]) {
  nacitajProstredie();
  const { createClient } = await import("@supabase/supabase-js");
  const url = process.env.SUPABASE_URL;
  const kluc =
    process.env.FAKTERO_SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !kluc) throw new Error("Chýba SUPABASE_URL alebo service role kľúč");
  const db = createClient(url, kluc, { auth: { persistSession: false, autoRefreshToken: false } });

  const { error: e1 } = await db.from("zakony_predpisy").upsert({
    id: p.id,
    krajina: p.krajina,
    cislo: p.cislo,
    skratka: p.skratka,
    nazov: p.nazov,
    citacia_nazov: p.citacia_nazov,
    zdroj: p.zdroj.typ,
    znenia,
    stiahnute_od: OD,
    posledne_stiahnutie: new Date().toISOString(),
  });
  if (e1) throw new Error(`zakony_predpisy: ${e1.message}`);

  const nove = riadky.map((r) => ({ id: idRiadku(r), ...r }));
  for (let i = 0; i < nove.length; i += 500) {
    const { error } = await db
      .from("zakony_paragrafy")
      .upsert(nove.slice(i, i + 500), { onConflict: "id" });
    if (error) throw new Error(`zakony_paragrafy: ${error.message}`);
  }
  // Riadky, ktoré už nevznikli (zmena textu v poslednom znení, posun --od), zmazať.
  const ponechat = new Set(nove.map((r) => r.id));
  const stare: string[] = [];
  for (let od = 0; ; od += 1000) {
    const { data, error } = await db
      .from("zakony_paragrafy")
      .select("id")
      .eq("predpis_id", p.id)
      .range(od, od + 999);
    if (error) throw new Error(`zakony_paragrafy select: ${error.message}`);
    for (const r of data ?? []) if (!ponechat.has(r.id as string)) stare.push(r.id as string);
    if (!data || data.length < 1000) break;
  }
  for (let i = 0; i < stare.length; i += 200) {
    const { error } = await db
      .from("zakony_paragrafy")
      .delete()
      .in("id", stare.slice(i, i + 200));
    if (error) throw new Error(`zakony_paragrafy delete: ${error.message}`);
  }
  console.log(`  DB: ${nove.length} riadkov zapísaných, ${stare.length} zmazaných`);
}

/* --------------------------------- beh ----------------------------------- */

async function main() {
  const predpisy = PREDPISY.filter((p) => !VYBER || VYBER.includes(p.id));
  const suhrn: Record<string, unknown>[] = [];
  let chyby = 0;
  for (const p of predpisy) {
    console.log(`${p.krajina} ${p.cislo} (${p.skratka})`);
    try {
      const { znenia, jednotky } = p.zdroj.typ === "slov-lex" ? await slovLex(p) : await esbirka(p);
      const riadky = zlucZnenia(p, jednotky);
      const spolu = jednotky.reduce((s, j) => s + j.jednotky.length, 0);
      writeFileSync(
        join(VYSTUP, `${p.id}.json`),
        JSON.stringify(
          { predpis: p, stiahnute: new Date().toISOString(), od: OD, znenia, riadky },
          null,
          1,
        ),
      );
      const zaznam = {
        predpis: p.id,
        cislo: p.cislo,
        znenia: znenia.length,
        prve: znenia[0]?.od,
        posledne: znenia[znenia.length - 1]?.od,
        jednotiek_spolu: spolu,
        riadkov_po_zluceni: riadky.length,
        platnych_dnes: riadky.filter(
          (r) => r.platne_od <= DNES && (r.platne_do === null || r.platne_do >= DNES),
        ).length,
      };
      suhrn.push(zaznam);
      console.log(`  → ${znenia.length} znení, ${spolu} jednotiek → ${riadky.length} riadkov`);
      if (ZAPIS) await zapisDoDb(p, znenia, riadky);
    } catch (e) {
      chyby++;
      suhrn.push({ predpis: p.id, cislo: p.cislo, chyba: String(e) });
      console.error(`  CHYBA: ${String(e)}`);
    }
  }
  writeFileSync(
    join(VYSTUP, "suhrn.json"),
    JSON.stringify(
      { kedy: new Date().toISOString(), od: OD, poziadaviek, predpisy: suhrn },
      null,
      1,
    ),
  );
  console.log(`Hotovo, ${poziadaviek} požiadaviek na sieť, chýb: ${chyby}. Výstup: ${VYSTUP}`);
  if (chyby) process.exitCode = 1;
}

void main();
