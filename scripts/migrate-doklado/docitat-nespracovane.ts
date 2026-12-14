/*
  Dočítanie nespracovaných dokladov prenesených z Doklada (Jarmila, Timotea
  14. 12. 2026). Z Doklada prídu len so súborom, dodávateľom a sumou — Faktero
  ich prečíta ako novo nahraté (druh, číslo, VS, dátumy, sumy, DPH, IČO).
  Rovnaké ako tlačidlo „Dočítať z dokladu“; vyplnené údaje neprepíše.

  Potrebuje alias `@`:
    JITI_ALIAS='{"@/":"'$PWD'/src/"}' npx jiti scripts/migrate-doklado/docitat-nespracovane.ts [--firma <uuid>] [--dni N] [--limit N]

  Bez `--firma` všetky firmy; `--dni N` len doklady prenesené za posledných N dní.
*/
import { createRequire } from "node:module";
import { createClient } from "@supabase/supabase-js";

const arg = (m: string) => {
  const i = process.argv.indexOf(m);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
let eco: Record<string, string> = {};
try {
  eco = createRequire(import.meta.url)("/home/patrik/ecosystem.config.cjs").apps[0].env ?? {};
} catch {
  /* mimo servera stačí prostredie */
}
for (const [k, v] of Object.entries(eco)) if (!process.env[k]) process.env[k] = String(v);

const { vytazNespracovany } = await import("../../src/lib/faktero/nespracovane.server");
const sb = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
let q = sb
  .from("nespracovane_doklady")
  .select("id, company_id, file_name")
  .eq("zdroj", "import")
  .is("ai", null)
  .not("file_path", "is", null)
  .order("created_at", { ascending: false })
  .limit(Number(arg("--limit")) || 1000);
if (arg("--firma")) q = q.eq("company_id", arg("--firma")!);
if (arg("--dni")) q = q.gte("created_at", new Date(Date.now() - Number(arg("--dni")) * 86_400_000).toISOString());
const { data: rows, error } = await q;
if (error) throw error;
console.log(`na dočítanie: ${rows!.length}`);
let ok = 0;
for (const r of rows!) {
  await sb.from("nespracovane_doklady").update({ stav: "cita", chyba: null }).eq("id", r.id);
  try {
    await vytazNespracovany(r.id);
  } catch (e) {
    console.log(`  ${r.file_name}: ${(e as Error).message}`);
  }
  const { data: po } = await sb
    .from("nespracovane_doklady")
    .select("stav, typ:ai->>document_type")
    .eq("id", r.id)
    .single();
  if (po?.typ) ok++;
  else console.log(`  ${r.file_name?.slice(0, 50)} → ${po?.stav} bez druhu`);
}
console.log(`dočítané s druhom: ${ok} / ${rows!.length}`);
process.exit(0);
