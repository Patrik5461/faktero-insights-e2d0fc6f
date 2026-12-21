/*
  Duplicity z prenosu Doklado → Faktero (Patrik 21. 12. 2026 — „oprav duplicity z Doklada“).

  Denný prenos zakladal druhú kópiu prijatej faktúry / bločku, keď sa suma
  vo Fakteri líšila od Doklada (odpočet zálohy, cent, ručná oprava) alebo
  doklad vo Fakteri vznikol inak (nahratý, mailom) — príčina a oprava
  prenosu v scripts/migrate-doklado/parovanie.ts.

  Skript nájde páry v tej istej firme (živé, nezmazané), kde jeden doklad má
  doklado_id (z prenosu) a druhý nie, a sú to tie isté doklady podľa
  parovanie.ts (číslo + dodávateľ bez ohľadu na sumu; bloček UID / predajca +
  deň + suma alebo číslo). Navyše vypíše:
    - „aj v Doklade“ — oba majú rôzne doklado_id (Doklado má dva doklady),
      len na informáciu, nič sa s nimi nerobí,
    - „možné“ — iné číslo, ale ten istý dodávateľ, deň a suma.

  Originál = doklad s úhradou / párovaním v banke, inak ručne upravený, inak
  starší. Duplikát ide do koša (s --naostro) len keď:
    - nemá úhradu, párovanie v banke, príkaz na úhradu,
    - nie je ručne upravený ani „uložený aj tak“ (duplicita_potvrdena),
    - oba doklady sú odovzdané do Pohody (exported_at) — v Pohode sú potom
      oba a jeden treba zmazať ručne podľa zoznamu pre účtovníčky,
    - je to jasná zhoda (nie „možné“, nie „aj v Doklade“).
  Ostatné len vypíše na ručné rozhodnutie.

  Do koša ako v UI: prijatá faktúra `deleted_at = now()` (mäkké mazanie),
  bloček záznam do `kos_dokladov` + zmazanie riadku (doklad-kos.server.ts).
  Nič sa nemaže fyzicky okrem bločku, ktorého celá kópia je v koši.

  Pred --naostro MUSÍ existovať záloha (SQL v duplicity-doklado.md):
    zaloha_duplicity_doklado_20261221 — skript bez nej nezapíše nič.

  POUŽITIE (z koreňa repa):
    npx tsx --tsconfig tsconfig.json scripts/oprava-duplicit-doklado.ts              # len výpis
    npx tsx --tsconfig tsconfig.json scripts/oprava-duplicit-doklado.ts --naostro    # duplikáty do koša
      --vystup <adresár>   kam zapísať duplicity-doklado.json a .md
      --firma <uuid>       len jedna firma
      --id <uuid>          s --naostro len tento duplikát (dá sa opakovať čiarkou)

  Kľúče z prostredia, ~/ecosystem.config.cjs alebo ~/faktero-secrets.env; nevypisujú sa.
*/
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { homedir } from "node:os";
import { join } from "node:path";
import { createClient } from "@supabase/supabase-js";
import {
  najdiBlocek,
  najdiPrijatu,
  rovnakyDodavatel,
  type BlocekNaParovanie,
  type PrijataNaParovanie,
} from "./migrate-doklado/parovanie";
import { vyberOriginal, mozeDoKosa, type DokladPara } from "./oprava-duplicit-doklado-pravidla";

const arg = (n: string) => {
  const i = process.argv.indexOf(n);
  return i > 0 ? process.argv[i + 1] : undefined;
};
const NAOSTRO = process.argv.includes("--naostro");
const FIRMA = arg("--firma");
const LEN_ID = new Set((arg("--id") ?? "").split(",").filter(Boolean));
const VYSTUP = arg("--vystup") ?? "/home/patrik/.claude/jobs/d7c5304b/tmp";
const ZALOHA = "zaloha_duplicity_doklado_20261221";

function prostredie() {
  const z: Record<string, string> = {};
  try {
    Object.assign(z, createRequire(import.meta.url)(join(homedir(), "ecosystem.config.cjs")).apps[0].env ?? {});
  } catch {
    /* mimo servera */
  }
  const subor = join(homedir(), "faktero-secrets.env");
  if (existsSync(subor))
    for (const r of readFileSync(subor, "utf8").split("\n")) {
      const m = r.match(/^([A-Z_]+)=(.*)$/);
      if (m && !z[m[1]!]) z[m[1]!] = m[2]!.replace(/^["']|["']$/g, "");
    }
  const v = (k: string) => process.env[k] || z[k] || "";
  return { url: v("SUPABASE_URL") || v("VITE_SUPABASE_URL"), kluc: v("SUPABASE_SERVICE_ROLE_KEY") };
}

const env = prostredie();
if (!env.url || !env.kluc) {
  console.error("Chýba SUPABASE_URL alebo SUPABASE_SERVICE_ROLE_KEY.");
  process.exit(1);
}
const db = createClient<any>(env.url, env.kluc, { auth: { persistSession: false } });

async function vsetko<T = any>(tabulka: string, stlpce: string, filtre?: (q: any) => any): Promise<T[]> {
  const von: T[] = [];
  for (let od = 0; ; od += 1000) {
    let q = db.from(tabulka).select(stlpce).order("id").range(od, od + 999);
    if (filtre) q = filtre(q);
    const { data, error } = await q;
    if (error) throw new Error(`${tabulka}: ${error.message}`);
    von.push(...((data ?? []) as T[]));
    if (!data || data.length < 1000) return von;
  }
}

async function podlaId<T = any>(tabulka: string, stlpce: string, stlpec: string, ids: string[]): Promise<T[]> {
  const von: T[] = [];
  for (let i = 0; i < ids.length; i += 100) {
    const { data, error } = await db.from(tabulka).select(stlpce).in(stlpec, ids.slice(i, i + 100));
    if (error) throw new Error(`${tabulka}: ${error.message}`);
    von.push(...((data ?? []) as T[]));
  }
  return von;
}

const STLPCE_PRIJATE =
  "id, company_id, supplier_ico, supplier_name, invoice_number, type, status, amount_total, vat_amount, advance_amount, currency, issue_date, opravuje_cislo, opravuje_id, created_at, source, doklado_id, exported_at, export_job_id, pocet_exportov, pohoda_cislo, zauctovane_at, rucne_upravene_at, deleted_at, locked_at, file_path";
const STLPCE_BLOCKY =
  "id, company_id, supplier_ico, supplier_name, document_number, qr_raw, issue_date, total_amount, vat_amount, status, created_at, source, doklado_id, exported_at, export_job_id, pocet_exportov, pohoda_cislo, zauctovane_at, rucne_upravene_at, duplicita_potvrdena, locked_at, file_path";

type Par = {
  kategoria: "duplicita" | "aj_v_doklade" | "mozne" | "vratena_po_zmazani";
  druh: "prijata" | "blocek";
  firma: string;
  company_id: string;
  cislo: string;
  dodavatel: string;
  dovod_zhody: string;
  original: DokladPara;
  duplikat: DokladPara;
  prečo_original: string;
  akcia: "do_kosa" | "rucne" | "nic";
  dovod_akcie: string;
  pohoda: string;
};

async function main() {
  console.log(`=== duplicity z prenosu Doklado ${NAOSTRO ? "(NAOSTRO — duplikáty do koša)" : "(len výpis)"} ===`);
  const firmy = new Map((await vsetko<any>("companies", "id, name, ico")).map((f) => [f.id, f]));
  const fil = (q: any) => (FIRMA ? q.eq("company_id", FIRMA) : q);
  const prijate = await vsetko<any>("purchase_invoices", STLPCE_PRIJATE, (q) => fil(q).is("deleted_at", null));
  const blocky = await vsetko<any>("expense_documents", STLPCE_BLOCKY, fil);
  const zmazane = await vsetko<any>("purchase_invoices", STLPCE_PRIJATE, (q) => fil(q).not("deleted_at", "is", null));
  console.log(`prijaté: ${prijate.length}, bločky: ${blocky.length}`);

  const pary: Par[] = [];
  const videne = new Set<string>();
  const pridaj = (druh: Par["druh"], kat: Par["kategoria"], a: any, b: any, dovod: string) => {
    const k = [druh, ...[a.id, b.id].sort()].join("|");
    if (videne.has(k)) return;
    videne.add(k);
    pary.push({
      kategoria: kat,
      druh,
      firma: firmy.get(a.company_id)?.name ?? a.company_id,
      company_id: a.company_id,
      cislo: String((druh === "prijata" ? a.invoice_number : a.document_number) ?? b.document_number ?? ""),
      dodavatel: String(a.supplier_name ?? b.supplier_name ?? ""),
      dovod_zhody: dovod,
      original: a,
      duplikat: b,
      prečo_original: "",
      akcia: "nic",
      dovod_akcie: "",
      pohoda: "",
    });
  };

  const poFirmach = <T extends { company_id: string }>(z: T[]) => {
    const m = new Map<string, T[]>();
    for (const r of z) m.set(r.company_id, [...(m.get(r.company_id) ?? []), r]);
    return m;
  };

  for (const [, zoz] of poFirmach(prijate)) {
    const zPrenosu = zoz.filter((r) => r.doklado_id);
    for (const p of zPrenosu) {
      const ostatne = zoz.filter((r) => r.id !== p.id) as (PrijataNaParovanie & any)[];
      // Proti dokladom bez doklado_id (nahraté, mailom) — pravidlo prenosu.
      const z = najdiPrijatu(p, ostatne.filter((r) => !r.doklado_id));
      if (z) pridaj("prijata", "duplicita", p, z.doklad, z.ako === "rovnaky" ? "číslo + dodávateľ, rovnaká suma" : `číslo + dodávateľ, ${z.dovod}`);
      // Proti iným dokladom Doklada.
      const zd = najdiPrijatu({ ...p, doklado_id: null }, ostatne.filter((r) => r.doklado_id));
      if (zd && zd.ako !== "doklado_id") pridaj("prijata", "aj_v_doklade", p, zd.doklad, "číslo + dodávateľ, rovnaká suma a rok — oba z Doklada");
      // Iné číslo, ten istý dodávateľ, deň a suma.
      for (const r of ostatne) {
        if (r.doklado_id || !p.issue_date || r.issue_date !== p.issue_date) continue;
        if (Number(r.amount_total) !== Number(p.amount_total) || !Number(p.amount_total)) continue;
        if (!rovnakyDodavatel(p, r)) continue;
        pridaj("prijata", "mozne", p, r, "iné číslo, ten istý dodávateľ + deň + suma");
      }
    }
  }
  // Prenos vrátil doklad, ktorý ľudia predtým zmazali (zmazaná kópia bez doklado_id, kópia z prenosu založená až po zmazaní).
  const zmazanePoFirmach = poFirmach(zmazane);
  for (const [cid, zoz] of poFirmach(prijate)) {
    for (const p of zoz.filter((r) => r.doklado_id)) {
      const z = najdiPrijatu({ ...p, doklado_id: null }, (zmazanePoFirmach.get(cid) ?? []).filter((r) => !r.doklado_id));
      if (z && String(z.doklad.deleted_at) < String(p.created_at))
        pridaj("prijata", "vratena_po_zmazani", z.doklad, p, `zmazaná ${String(z.doklad.deleted_at).slice(0, 10)}, prenos ju založil ${String(p.created_at).slice(0, 10)}`);
    }
  }
  for (const [, zoz] of poFirmach(blocky)) {
    for (const p of zoz.filter((r) => r.doklado_id)) {
      const ostatne = zoz.filter((r) => r.id !== p.id) as (BlocekNaParovanie & any)[];
      const z = najdiBlocek(p, ostatne.filter((r) => !r.doklado_id));
      if (z) pridaj("blocek", "duplicita", p, z.doklad, z.ako === "rovnaky" ? "predajca + deň + suma / kód eKasy" : (z.dovod ?? "iná suma"));
      const zd = najdiBlocek({ ...p, doklado_id: null }, ostatne.filter((r) => r.doklado_id));
      if (zd && zd.ako !== "doklado_id") pridaj("blocek", "aj_v_doklade", p, zd.doklad, "predajca + deň + suma — oba z Doklada");
    }
  }

  // Úhrady, banka, príkazy, prílohy.
  const idsP = [...new Set(pary.filter((p) => p.druh === "prijata").flatMap((p) => [p.original.id, p.duplikat.id]))];
  const idsB = [...new Set(pary.filter((p) => p.druh === "blocek").flatMap((p) => [p.original.id, p.duplikat.id]))];
  const uhrady = await podlaId<any>("purchase_invoice_payments", "purchase_invoice_id, amount, paid_at, zdroj, bank_transaction_id", "purchase_invoice_id", idsP);
  const bankaP = await podlaId<any>("bank_transactions", "id, matched_purchase_invoice_id, amount, booking_date", "matched_purchase_invoice_id", idsP);
  const bankaB = await podlaId<any>("bank_transactions", "id, matched_expense_id, amount, booking_date", "matched_expense_id", idsB);
  const prikazy = await podlaId<any>("bank_payments", "id, purchase_invoice_id", "purchase_invoice_id", idsP);
  const prilohyP = await podlaId<any>("prilohy_dokladov", "id, purchase_invoice_id", "purchase_invoice_id", idsP);
  const prilohyB = await podlaId<any>("prilohy_dokladov", "id, expense_document_id", "expense_document_id", idsB);
  const doplň = (d: any, druh: Par["druh"]) => {
    const u = druh === "prijata" ? uhrady.filter((x) => x.purchase_invoice_id === d.id) : [];
    d.uhrady = u.map((x) => ({ suma: x.amount, kedy: x.paid_at, zdroj: x.zdroj }));
    d.banka = (druh === "prijata" ? bankaP.filter((x) => x.matched_purchase_invoice_id === d.id) : bankaB.filter((x) => x.matched_expense_id === d.id)).map((x) => ({ id: x.id, suma: x.amount, den: x.booking_date }));
    d.prikazy = druh === "prijata" ? prikazy.filter((x) => x.purchase_invoice_id === d.id).length : 0;
    d.prilohy = (druh === "prijata" ? prilohyP.filter((x) => x.purchase_invoice_id === d.id) : prilohyB.filter((x) => x.expense_document_id === d.id)).length + (d.file_path ? 1 : 0);
    d.suma = druh === "prijata" ? d.amount_total : d.total_amount;
    d.dph = d.vat_amount;
    d.cislo = druh === "prijata" ? d.invoice_number : d.document_number;
    d.odovzdany_fakterom = Boolean(d.exported_at && d.export_job_id && d.source !== "import");
  };
  for (const p of pary) {
    doplň(p.original, p.druh);
    doplň(p.duplikat, p.druh);
    if (p.kategoria === "vratena_po_zmazani") {
      p.prečo_original = "zmazaná kópia (originál) — ľudia ju zmazali, prenos doklad vrátil";
      p.akcia = "rucne";
      p.dovod_akcie = "posúdiť, či vrátený doklad z Doklada patrí do evidencie (ľudia ho predtým zmazali)";
    } else {
      const v = vyberOriginal(p.original, p.duplikat);
      p.original = v.original;
      p.duplikat = v.duplikat;
      p.prečo_original = v.preco;
    }
    if (p.kategoria === "vratena_po_zmazani") {
      /* vyššie */
    } else if (p.kategoria === "aj_v_doklade") {
      p.akcia = "nic";
      p.dovod_akcie = "Doklado má dva samostatné doklady — posúdiť v Doklade/Pohode, Faktero zrkadlí Doklado";
    } else if (p.kategoria === "mozne") {
      p.akcia = "rucne";
      p.dovod_akcie = "iné číslo dokladu — možno iný doklad";
    } else {
      const m = mozeDoKosa(p.original, p.duplikat);
      p.akcia = m.ok ? "do_kosa" : "rucne";
      p.dovod_akcie = m.dovod;
    }
    p.pohoda =
      p.original.exported_at && p.duplikat.exported_at
        ? `obe odovzdané — v Pohode zmazať kópiu ${p.duplikat.source === "import" ? "z Doklada" : "z Faktera"} (${p.duplikat.cislo ?? "bez čísla"}, ${p.duplikat.suma} €, DPH ${p.duplikat.dph} €)`
        : p.duplikat.exported_at
          ? "v Pohode je len duplikát — originál ešte neodovzdaný; po odovzdaní by boli dva"
          : p.original.exported_at
            ? "v Pohode len originál"
            : "nič v Pohode";
  }

  const dup = pary.filter((p) => p.kategoria === "duplicita");
  const suhrn = new Map<string, { pocet: number; dph: number; doKosa: number; rucne: number; vPohode2x: number }>();
  for (const p of dup) {
    const s = suhrn.get(p.firma) ?? { pocet: 0, dph: 0, doKosa: 0, rucne: 0, vPohode2x: 0 };
    s.pocet++;
    s.dph += Number(p.duplikat.dph ?? 0);
    if (p.akcia === "do_kosa") s.doKosa++;
    else s.rucne++;
    if (p.original.exported_at && p.duplikat.exported_at) s.vPohode2x++;
    suhrn.set(p.firma, s);
  }
  console.log("\nduplicity (jeden z prenosu, druhý nie):");
  for (const [f, s] of suhrn)
    console.log(`  ${f}: ${s.pocet} (DPH duplikátov ${s.dph.toFixed(2)} €; do koša ${s.doKosa}, ručne ${s.rucne}; v Pohode 2× ${s.vPohode2x})`);
  for (const p of dup)
    console.log(`  [${p.akcia}] ${p.firma} | ${p.druh} ${p.cislo} ${p.dodavatel} | originál ${p.original.id} ${p.original.suma} € | duplikát ${p.duplikat.id} ${p.duplikat.suma} € DPH ${p.duplikat.dph} | ${p.dovod_akcie}`);
  console.log(`možné (iné číslo): ${pary.filter((p) => p.kategoria === "mozne").length}, aj v Doklade dva: ${pary.filter((p) => p.kategoria === "aj_v_doklade").length}, vrátené po zmazaní: ${pary.filter((p) => p.kategoria === "vratena_po_zmazani").length}`);
  for (const p of pary.filter((x) => x.kategoria !== "duplicita" && x.kategoria !== "aj_v_doklade"))
    console.log(`  [${p.kategoria}] ${p.firma} | ${p.druh} ${p.cislo} ${p.dodavatel} | ${p.original.id} ${p.original.suma} € / ${p.duplikat.id} ${p.duplikat.suma} € | ${p.dovod_zhody}`);

  mkdirSync(VYSTUP, { recursive: true });
  writeFileSync(
    join(VYSTUP, "duplicity-doklado.json"),
    JSON.stringify({ vytvorene: new Date().toISOString(), suhrn: Object.fromEntries(suhrn), pary }, null, 1),
  );
  console.log(`\nzapísané: ${join(VYSTUP, "duplicity-doklado.json")}`);

  if (!NAOSTRO) return;

  // Záloha musí existovať (vytvorí ju hlavný agent SQL-kom z duplicity-doklado.md).
  const { error: chybaZalohy } = await db.from(ZALOHA).select("id").limit(1);
  if (chybaZalohy) {
    console.error(`Chýba záloha ${ZALOHA} (${chybaZalohy.message}) — nič nezapisujem.`);
    process.exit(1);
  }
  let ok = 0;
  let chyby = 0;
  for (const p of dup.filter((x) => x.akcia === "do_kosa" && (!LEN_ID.size || LEN_ID.has(x.duplikat.id)))) {
    const d = p.duplikat;
    try {
      // Stav pred zmenou znova z databázy — medzi výpisom a zápisom mohol niekto doklad zmeniť.
      if (p.druh === "prijata") {
        const { data: teraz } = await db.from("purchase_invoices").select(STLPCE_PRIJATE).eq("id", d.id).single();
        const u = await podlaId<any>("purchase_invoice_payments", "id", "purchase_invoice_id", [d.id]);
        const b = await podlaId<any>("bank_transactions", "id", "matched_purchase_invoice_id", [d.id]);
        if (!teraz || (teraz as any).deleted_at || u.length || b.length || (teraz as any).rucne_upravene_at)
          throw new Error("medzitým zmenený, zmazaný alebo uhradený — preskočené");
        const { data, error } = await db
          .from("purchase_invoices")
          .update({ deleted_at: new Date().toISOString() })
          .eq("id", d.id)
          .eq("company_id", p.company_id)
          .is("deleted_at", null)
          .select("id");
        if (error || !data?.length) throw new Error(error?.message ?? "nezmazané (0 riadkov)");
      } else {
        const { data: cely } = await db.from("expense_documents").select("*").eq("id", d.id).single();
        const b = await podlaId<any>("bank_transactions", "id", "matched_expense_id", [d.id]);
        if (!cely || b.length || (cely as any).rucne_upravene_at)
          throw new Error("medzitým zmenený, zmazaný alebo spárovaný — preskočené");
        const { data: vKosi, error: ek } = await db
          .from("kos_dokladov")
          .insert({
            company_id: p.company_id,
            druh: "doklad",
            zaznam_id: d.id,
            zaznam: cely,
            vazby: { banka: [] },
            popis: `Duplicita z prenosu Doklado (originál ${p.original.id}) · ${[cely.supplier_name, cely.document_number].filter(Boolean).join(" · ")}`,
            zmazal: null,
          })
          .select("id")
          .single();
        if (ek || !vKosi) throw new Error(ek?.message ?? "kôš sa nezapísal");
        const { data, error } = await db.from("expense_documents").delete().eq("id", d.id).select("id");
        if (error || !data?.length) {
          await db.from("kos_dokladov").delete().eq("id", vKosi.id);
          throw new Error(error?.message ?? "nezmazané (0 riadkov)");
        }
      }
      ok++;
      console.log(`  do koša: ${p.firma} ${p.druh} ${p.cislo} (${d.id})`);
    } catch (e) {
      chyby++;
      console.log(`  CHYBA ${p.firma} ${p.druh} ${p.cislo} (${d.id}): ${(e as Error).message}`);
    }
  }
  console.log(`\npresunuté do koša: ${ok}, chyby/preskočené: ${chyby}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
