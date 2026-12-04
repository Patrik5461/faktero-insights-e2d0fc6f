/*
  Upratanie Nespracovaných po dennom dotiahnutí z Doklada (Patrik 3. 12. 2026).

  Denné dotiahnutie (`~/doklado-synchro.sh`) nespracované doklady len pridáva.
  Keď ich účtovník potom spracuje v Doklade, vo Fakteri ostanú visieť
  v Nespracovaných (Eterno 22, Zavar 16). Tento skript ich presunie do koša
  (`kos_dokladov`, dajú sa vrátiť) — ale len keď platí oboje:

  1. doklad už NIE JE medzi nespracovanými v Doklade (podľa `doklado_id`),
  2. vo Fakteri má svoju prijatú faktúru alebo bloček (zhoda čísla dokladu,
     alebo sumy a IČO dodávateľa).

  Firma, pri ktorej Doklado zoznam nevráti (chyba API), sa preskočí — prázdny
  zoznam z chyby nesmie znamenať „všetko spracované“.
  Z Doklada sa len číta.

    npx jiti scripts/migrate-doklado/upratat-nespracovane.ts [--dry-run]
*/
import { createRequire } from "node:module";
import { createClient } from "@supabase/supabase-js";
import { DokladoKlient } from "./doklado-klient";

// Cron nemá prostredie appky — prístupy ako migrate.ts: prostredie, inak ecosystem.config.cjs.
let eco: Record<string, string> = {};
try {
  eco = createRequire(import.meta.url)("/home/patrik/ecosystem.config.cjs").apps[0].env ?? {};
} catch {
  /* mimo servera stačí prostredie */
}
const z = (k: string) => process.env[k] || eco[k] || "";

const dryRun = process.argv.includes("--dry-run");
const db = createClient(z("SUPABASE_URL") || z("VITE_SUPABASE_URL"), z("SUPABASE_SERVICE_ROLE_KEY"), {
  auth: { persistSession: false },
});
const doklado = new DokladoKlient(z("DOKLADO_API_KEY"), { log: () => {} });

type Riadok = { id: string; company_id: string; doklado_id: string; udaje: any; file_name: string | null };

const { data: riadky, error } = await db
  .from("nespracovane_doklady")
  .select("id, company_id, doklado_id, udaje, file_name")
  .not("doklado_id", "is", null)
  .limit(5000);
if (error) throw new Error(`nespracovane_doklady: ${error.message}`);

const poFirmach = new Map<string, Riadok[]>();
for (const r of (riadky ?? []) as Riadok[]) {
  const l = poFirmach.get(r.company_id) ?? [];
  l.push(r);
  poFirmach.set(r.company_id, l);
}

let spolu = 0;
for (const [cid, zoznam] of poFirmach) {
  const { data: firma } = await db.from("companies").select("name, ico").eq("id", cid).maybeSingle();
  const ico = String(firma?.ico ?? "").trim();
  if (!ico) continue;

  let vDoklade: Set<string>;
  try {
    const v = await doklado.nespracovane({ ico, od: new Date("2015-01-01"), do: new Date() });
    vDoklade = new Set(v.map((x: any) => String(x.documentId ?? x.id)));
  } catch (e: any) {
    console.log(`${firma?.name} (${ico}): Doklado zoznam nevrátil, preskakujem — ${e?.message ?? e}`);
    continue;
  }

  const kandidati = zoznam.filter((r) => !vDoklade.has(r.doklado_id));
  if (!kandidati.length) continue;

  const [pi, ed] = await Promise.all([
    db.from("purchase_invoices").select("invoice_number, supplier_ico, amount_total").eq("company_id", cid).is("deleted_at", null).limit(20000),
    db.from("expense_documents").select("document_number, supplier_ico, total_amount").eq("company_id", cid).limit(20000),
  ]);
  if (pi.error || ed.error) {
    console.log(`${firma?.name}: chyba čítania dokladov, preskakujem`);
    continue;
  }
  const doklady = [
    ...(pi.data ?? []).map((x: any) => ({ cislo: x.invoice_number, ico: x.supplier_ico, suma: Number(x.amount_total) })),
    ...(ed.data ?? []).map((x: any) => ({ cislo: x.document_number, ico: x.supplier_ico, suma: Number(x.total_amount) })),
  ];

  let presunute = 0;
  for (const n of kandidati) {
    const u = n.udaje ?? {};
    const suma = Number(u.celkom ?? u.suma ?? 0);
    const cislo = String(u.cislo ?? "").trim();
    const icoDod = String(u.dodavatel?.ico ?? "").trim();
    const zhoda = doklady.some(
      (x) =>
        (cislo && x.cislo && String(x.cislo).trim() === cislo) ||
        (suma > 0 && Math.abs(x.suma - suma) < 0.01 && (!icoDod || x.ico === icoDod)),
    );
    if (!zhoda) continue;
    if (dryRun) {
      presunute++;
      continue;
    }
    const { data: cely } = await db.from("nespracovane_doklady").select("*").eq("id", n.id).single();
    if (!cely) continue;
    const popis = [u.dodavatel?.nazov, cislo].filter(Boolean).join(" · ") || n.file_name || "Nespracovaný doklad";
    const { error: e1 } = await db
      .from("kos_dokladov")
      .insert({ company_id: cid, druh: "nespracovany", zaznam_id: n.id, zaznam: cely, vazby: {}, popis });
    if (e1) {
      console.log(`${firma?.name}: CHYBA koš ${n.id}: ${e1.message}`);
      continue;
    }
    const { error: e2 } = await db.from("nespracovane_doklady").delete().eq("id", n.id);
    if (e2) {
      console.log(`${firma?.name}: CHYBA mazanie ${n.id}: ${e2.message}`);
      continue;
    }
    presunute++;
  }
  if (presunute) {
    spolu += presunute;
    console.log(`${firma?.name} (${ico}): ${dryRun ? "na presun" : "presunuté do koša"} ${presunute} (spracované v Doklade)`);
  }
}
console.log(`nespracované upratané: ${spolu}${dryRun ? " (skúška, nič sa nezapísalo)" : ""}`);
