/*
  Pôvodný doklad ako príloha vystavených faktúr s náhradnou položkou
  „Plnenie podľa dokladu …“ (Tony 18. 12. 2026: „pôvodný doklad daj ako prílohu“).

  Odkiaľ sa súbor berie:
  - prenos z Doklada (`doklado_id`): faktúra vytvorená v Doklade má pôvodné PDF
    už priložené (`<firma>/doklado/<id>/…`, je to aj PDF faktúry) — nič sa
    nepridá. Faktúra nahratá do Doklada ako sken PDF z Doklada nemá
    (`APP_DOCUMENT_DOES_NOT_EXISTS`); jej súbory vydá `/v2/documents/attachments/get`
    (len čítanie, Doklado účtuje najviac 1 jednotku za doklad, 1 € / 1 000).
  - Nespracované (`import_source = 'nespracovane'`): súbor sa priložil už pri
    vytvorení faktúry a nespracovaný doklad sa potom zmazal aj so súborom —
    keď príloha chýba, súbor už nie je odkiaľ vziať (vypíše sa).

  Príloha ide do `invoice-attachments` pod `<firma>/<faktura>/<uuid>.<pripona>`
  (rovnako ako nahratie z webu), pôvodný názov v DB. Cesta úmyselne NIE JE
  `…/doklado/…` — tú berie PDF faktúry (`invoice-pdf.server.ts`) a PDF faktúry
  sa tu meniť nemá. Prílohy nejdú do Pohody ani do eFaktúry samy; do mailu
  len s voľbou „Odoslať aj prílohy dokladu“.

  Spustenie (z koreňa repozitára):
    npx jiti scripts/prilohy-povodnych-dokladov.ts --skusobne     # nič nezapíše, len počty
    npx jiti scripts/prilohy-povodnych-dokladov.ts --naostro      # priloží
  Voľby: --firma <uuid>, --bez-doklada (skúšobne bez volania Doklada).
  Ostrý beh zapíše zoznam pridaných príloh do ~/prilohy-povodnych-dokladov/
  (id riadkov a cesty — na prípadné vrátenie).
*/
import { createRequire } from "node:module";
import { appendFileSync, mkdirSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { ChybaDoklada, DokladoKlient } from "./migrate-doklado/doklado-klient";
import { cestaPrilohy } from "../src/lib/faktero/faktura-prilohy";
import { odtlacokSuboru } from "../src/lib/faktero/duplicita-suboru.server";
import {
  NAHRADNA_POLOZKA,
  jePovodnePdfZDoklada,
  rozhodniPrilohy,
  type ExistujucaPriloha,
  type KandidatPrilohy,
} from "../src/lib/faktero/povodny-doklad-priloha";

const args = process.argv.slice(2);
const arg = (m: string) => {
  const i = args.indexOf(m);
  return i >= 0 ? args[i + 1] : undefined;
};
const naostro = args.includes("--naostro");
const skusobne = args.includes("--skusobne");
if (naostro === skusobne) {
  console.error("Zadajte práve jedno z --skusobne / --naostro.");
  process.exit(2);
}
const bezDoklada = args.includes("--bez-doklada");
if (naostro && bezDoklada) {
  console.error("--bez-doklada sa dá len so --skusobne.");
  process.exit(2);
}
const firmaArg = arg("--firma");

let eco: Record<string, string> = {};
try {
  eco = createRequire(import.meta.url)("/home/patrik/ecosystem.config.cjs").apps[0].env ?? {};
} catch {
  /* mimo servera stačí prostredie */
}
const env = (k: string) => process.env[k] || eco[k] || "";
const db = createClient(env("SUPABASE_URL") || env("VITE_SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), {
  auth: { persistSession: false },
});
const doklado = bezDoklada ? null : new DokladoKlient(env("DOKLADO_API_KEY"), { log: () => {} });

const KOS = "invoice-attachments";
const DEN = new Date().toISOString().slice(0, 10);
const VYSTUP = `${process.env.HOME}/prilohy-povodnych-dokladov`;
if (naostro) mkdirSync(VYSTUP, { recursive: true });
const zaznam = (r: Record<string, unknown>) =>
  appendFileSync(`${VYSTUP}/${DEN}.jsonl`, JSON.stringify({ cas: new Date().toISOString(), ...r }) + "\n");

async function vsetko<T>(q: () => any): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; ; i += 1000) {
    const { data, error } = await q().range(i, i + 999);
    if (error) throw new Error(error.message);
    out.push(...data);
    if (data.length < 1000) return out;
  }
}
async function poKusoch<T>(ids: string[], f: (kus: string[]) => Promise<T[]>): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; i < ids.length; i += 150) out.push(...(await f(ids.slice(i, i + 150))));
  return out;
}
async function stiahni(url: string) {
  const r = await fetch(url, { signal: AbortSignal.timeout(120_000) });
  if (!r.ok) throw new Error(`stiahnutie súboru: ${r.status}`);
  return { bajty: new Uint8Array(await r.arrayBuffer()), mime: r.headers.get("content-type") || "" };
}

// 1. Faktúry s náhradnou položkou.
const polozky = await vsetko<{ invoice_id: string }>(() =>
  db.from("invoice_items").select("invoice_id").ilike("name", `${NAHRADNA_POLOZKA}%`).order("id"),
);
const idFaktur = [...new Set(polozky.map((p) => p.invoice_id))];
type Faktura = {
  id: string;
  company_id: string;
  invoice_number: string;
  import_source: string | null;
  doklado_id: string | null;
  deleted_at: string | null;
};
let faktury = await poKusoch<Faktura>(idFaktur, async (kus) => {
  const { data, error } = await db
    .from("invoices")
    .select("id, company_id, invoice_number, import_source, doklado_id, deleted_at")
    .in("id", kus);
  if (error) throw new Error(error.message);
  return data as Faktura[];
});
const zmazanych = faktury.filter((f) => f.deleted_at).length;
faktury = faktury.filter((f) => !f.deleted_at && (!firmaArg || f.company_id === firmaArg));

const prilohy = await poKusoch<ExistujucaPriloha & { invoice_id: string }>(
  faktury.map((f) => f.id),
  async (kus) => {
    const { data, error } = await db.from("invoice_attachments").select("invoice_id, name, size, path").in("invoice_id", kus);
    if (error) throw new Error(error.message);
    return data as any;
  },
);
const prilohyFaktury = new Map<string, ExistujucaPriloha[]>();
for (const p of prilohy) prilohyFaktury.set(p.invoice_id, [...(prilohyFaktury.get(p.invoice_id) ?? []), p]);

const firmyIds = [...new Set(faktury.map((f) => f.company_id))];
const { data: firmy } = await db.from("companies").select("id, name").in("id", firmyIds);
const menoFirmy = new Map((firmy ?? []).map((c: any) => [c.id, c.name as string]));

// 2. Rozhodnutie po faktúrach.
type Pocty = Record<string, number>;
const spolu: Pocty = {};
const poFirmach = new Map<string, Pocty>();
const pripocitaj = (cid: string, k: string, n = 1) => {
  spolu[k] = (spolu[k] ?? 0) + n;
  const p = poFirmach.get(cid) ?? {};
  p[k] = (p[k] ?? 0) + n;
  poFirmach.set(cid, p);
};
let bajtovNaPridanie = 0;
const vacsie: string[] = [];
let dokladoVolani = 0;

for (const f of faktury) {
  const existujuce = prilohyFaktury.get(f.id) ?? [];
  pripocitaj(f.company_id, "faktur");
  if (existujuce.some((e) => jePovodnePdfZDoklada(e.path, f.company_id))) {
    pripocitaj(f.company_id, "uz ma pdf z Doklada");
    continue;
  }
  if (!f.doklado_id) {
    // Z Nespracovaných: súbor sa priložil pri vytvorení, nespracovaný doklad je zmazaný.
    pripocitaj(f.company_id, existujuce.length ? "nespracovane: uz ma prilohu" : "nespracovane: subor uz nie je");
    continue;
  }
  if (!doklado) {
    pripocitaj(f.company_id, "doklado: na overenie (bez volania)");
    continue;
  }
  // 3. Súbory dokladu v Doklade (sken, ktorý doň firma nahrala).
  let zoznam: Awaited<ReturnType<DokladoKlient["prilohy"]>> = [];
  try {
    dokladoVolani++;
    zoznam = await doklado.prilohy(f.doklado_id);
  } catch (e) {
    if (e instanceof ChybaDoklada && e.kod === "LIMIT") throw e;
    pripocitaj(f.company_id, "doklado: chyba");
    console.log(`  ${menoFirmy.get(f.company_id)} ${f.invoice_number}: ${(e as Error).message}`);
    continue;
  }
  zoznam = zoznam
    .filter((p) => p.downloadUrl)
    .sort((a, b) => (a.fileType === "primary" ? 0 : 1) - (b.fileType === "primary" ? 0 : 1));
  if (!zoznam.length) {
    pripocitaj(f.company_id, "doklado: subor nie je");
    continue;
  }
  const kandidati: KandidatPrilohy[] = [];
  for (const p of zoznam) {
    try {
      const s = await stiahni(p.downloadUrl!);
      kandidati.push({ nazov: p.fileName || "", mime: s.mime, bajty: s.bajty, hash: odtlacokSuboru(s.bajty) });
    } catch (e) {
      pripocitaj(f.company_id, "doklado: subor sa nestiahol");
      console.log(`  ${menoFirmy.get(f.company_id)} ${f.invoice_number}: ${(e as Error).message}`);
    }
  }
  // Odtlačky príloh, ktoré už pri faktúre sú (ručne nahraté) — proti duplicite.
  for (const e of existujuce) {
    const { data } = await db.storage.from(KOS).download(e.path);
    if (data) e.hash = odtlacokSuboru(new Uint8Array(await data.arrayBuffer()));
  }
  const rozh = rozhodniPrilohy({ companyId: f.company_id, cislo: f.invoice_number, existujuce, kandidati });
  let pridane = 0;
  for (const [i, r] of rozh.entries()) {
    if (!r.pridat) {
      pripocitaj(f.company_id, `subor preskoceny: ${r.dovod}`);
      if (r.dovod === "nad-15mb") vacsie.push(`${menoFirmy.get(f.company_id)} ${f.invoice_number} ${r.nazov} ${r.velkost} B`);
      continue;
    }
    bajtovNaPridanie += r.velkost;
    if (!naostro) {
      pripocitaj(f.company_id, "subor na pridanie");
      pridane++;
      continue;
    }
    const cesta = cestaPrilohy(f.company_id, f.id, r.typ);
    const up = await db.storage.from(KOS).upload(cesta, kandidati[i]!.bajty, { contentType: r.typ, upsert: false });
    if (up.error) {
      pripocitaj(f.company_id, "chyba uloženia");
      console.log(`  ${f.invoice_number}: úložisko ${up.error.message}`);
      continue;
    }
    const { data: riadok, error } = await db
      .from("invoice_attachments")
      .insert({
        company_id: f.company_id,
        invoice_id: f.id,
        path: cesta,
        name: r.nazov,
        mime: r.typ,
        size: r.velkost,
        created_by: null,
      })
      .select("id")
      .single();
    if (error || !riadok) {
      await db.storage.from(KOS).remove([cesta]);
      pripocitaj(f.company_id, "chyba zápisu");
      console.log(`  ${f.invoice_number}: ${error?.message}`);
      continue;
    }
    zaznam({ priloha_id: riadok.id, cesta, faktura_id: f.id, cislo: f.invoice_number, firma: f.company_id, nazov: r.nazov, velkost: r.velkost });
    pripocitaj(f.company_id, "subor pridany");
    pridane++;
  }
  pripocitaj(f.company_id, pridane ? "faktur s pridanou prilohou" : "faktur bez pridania");
}

// 4. Súhrn.
const mb = (b: number) => `${(b / 1024 / 1024).toFixed(1)} MB`;
console.log(`\n${naostro ? "NAOSTRO" : "SKÚŠOBNE (nič sa nezapísalo)"} — ${DEN}`);
console.log(`položiek „${NAHRADNA_POLOZKA}…“: ${polozky.length}, faktúr: ${idFaktur.length} (zmazaných ${zmazanych} vynechaných)`);
console.log(`volaní Doklada (attachments/get): ${dokladoVolani}`);
console.log(`spolu:`, spolu);
console.log(`veľkosť ${naostro ? "pridaných" : "na pridanie"}: ${mb(bajtovNaPridanie)}`);
if (vacsie.length) console.log(`nad 15 MB:\n  ${vacsie.join("\n  ")}`);
console.log(`\npo firmách:`);
for (const [cid, p] of [...poFirmach.entries()].sort((a, b) => (b[1].faktur ?? 0) - (a[1].faktur ?? 0)))
  console.log(`  ${menoFirmy.get(cid) ?? cid}: ${Object.entries(p).map(([k, v]) => `${k} ${v}`).join(", ")}`);
process.exit(0);
