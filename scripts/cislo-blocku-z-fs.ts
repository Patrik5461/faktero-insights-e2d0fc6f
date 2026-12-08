/*
  Poradové číslo bločkov, ktoré majú ako číslo dokladu identifikátor eKasa
  („O-AF01…“) — Timotea 8. 12. 2026.

  Import z Doklada dával do `document_number` `receiptUID`, keď Doklado
  poradové číslo nemalo. UID ostáva v `qr_raw`; podľa neho Finančná správa
  (`opd/receipt/find`) vydá doklad aj s `receiptNumber` = „Poradové číslo
  dokladu“ z papiera.

  Skript do databázy NEPÍŠE. Len číta (bločky z DB alebo zo súboru, doklady
  z Finančnej správy) a vypíše SQL na opravu — len pre NEodovzdané bločky,
  s poistkou, že číslo je stále to UID a doklad medzitým neodišiel do Pohody.

    npx jiti scripts/cislo-blocku-z-fs.ts --vystup /tmp/cislo-blocku.sql
    npx jiti scripts/cislo-blocku-z-fs.ts --vstup bloky.json --vystup /tmp/cislo-blocku.sql

  `--vstup` = JSON pole `[{ "id": "…", "qr_raw": "O-…" }]` (bez prístupu k DB).
  `--firma <uuid>` obmedzí výber na jednu firmu, `--limit N` na N bločkov,
  `--pauza ms` pauzu medzi dotazmi (predvolene 1500; pri 739 skript čaká a skúša znova).
*/
import { createRequire } from "node:module";
import { readFileSync, writeFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { poradoveCisloZFs } from "../src/lib/faktero/cislo-blocku-fs.server";

const arg = (meno: string) => {
  const i = process.argv.indexOf(meno);
  return i >= 0 ? process.argv[i + 1] : undefined;
};

let eco: Record<string, string> = {};
try {
  eco = createRequire(import.meta.url)("/home/patrik/ecosystem.config.cjs").apps[0].env ?? {};
} catch {
  /* mimo servera stačí prostredie */
}
const env = (k: string) => process.env[k] || eco[k] || "";

type Blocek = { id: string; qr_raw: string | null };

async function nacitaj(): Promise<Blocek[]> {
  const vstup = arg("--vstup");
  if (vstup) return JSON.parse(readFileSync(vstup, "utf8")) as Blocek[];
  const db = createClient(env("SUPABASE_URL") || env("VITE_SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), {
    auth: { persistSession: false },
  });
  const firma = arg("--firma");
  const out: Blocek[] = [];
  for (let od = 0; ; od += 1000) {
    let q = db
      .from("expense_documents")
      .select("id, qr_raw")
      .is("exported_at", null)
      .like("document_number", "O-%")
      .order("id")
      .range(od, od + 999);
    if (firma) q = q.eq("company_id", firma);
    const { data, error } = await q;
    if (error) throw new Error(error.message);
    out.push(...((data ?? []) as Blocek[]));
    if (!data || data.length < 1000) break;
  }
  return out;
}

const sql = (s: string) => `'${s.replace(/'/g, "''")}'`;

async function main() {
  const limit = Number(arg("--limit") ?? 0) || Infinity;
  const pauza = Number(arg("--pauza") ?? 1500) || 1500;
  const bloky = (await nacitaj()).slice(0, limit);
  const riadky: string[] = [];
  const bez: string[] = [];
  let i = 0;
  for (const b of bloky) {
    i++;
    // Finančná správa pri náraze odpovedá 739 (priveľa požiadaviek) — počkať a skúsiť znova.
    let r: Awaited<ReturnType<typeof poradoveCisloZFs>> = { ok: false, dovod: "neskúšané" };
    for (let pokus = 0; pokus < 5; pokus++) {
      r = await poradoveCisloZFs(b.qr_raw).catch((e) => ({ ok: false as const, dovod: String(e) }));
      if (r.ok || !/odpovedala|neodpovedala/.test(r.dovod)) break;
      await new Promise((res) => setTimeout(res, 15000 * (pokus + 1)));
    }
    if (r.ok && r.cislo) {
      riadky.push(`(${sql(b.id)}::uuid, ${sql(r.cislo)})`);
    } else {
      bez.push(`-- ${b.id}: ${r.ok ? "Finančná správa poradové číslo nevrátila" : r.dovod}`);
    }
    if (i % 25 === 0) console.error(`  ${i}/${bloky.length} (čísla: ${riadky.length}, bez: ${bez.length})`);
    // Šetrne k rozhraniu Finančnej správy.
    await new Promise((res) => setTimeout(res, pauza));
  }

  const text = [
    `-- Poradové číslo bločkov namiesto identifikátora eKasa (${new Date().toISOString()})`,
    `-- nájdené: ${riadky.length}, bez čísla: ${bez.length}`,
    "begin;",
    riadky.length
      ? [
          "update public.expense_documents e",
          "   set document_number = v.cislo",
          "  from (values",
          "    " + riadky.join(",\n    "),
          "  ) as v(id, cislo)",
          " where e.id = v.id",
          "   and e.exported_at is null",
          "   and e.document_number = e.qr_raw",
          "   and e.document_number ~ '^O-[0-9A-Fa-f]{16,}$';",
        ].join("\n")
      : "-- nič na opravu",
    "commit;",
    "",
    "-- Bločky, pri ktorých Finančná správa číslo nedala (ostávajú, doplniť ručne alebo z fotky):",
    ...bez,
    "",
  ].join("\n");

  const vystup = arg("--vystup");
  if (vystup) {
    writeFileSync(vystup, text);
    console.error(`SQL zapísané do ${vystup} — nájdené ${riadky.length}, bez čísla ${bez.length}.`);
  } else process.stdout.write(text);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
