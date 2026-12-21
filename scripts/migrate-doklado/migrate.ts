/*
  Jednorazový presun Doklado → Faktero.

    npx jiti scripts/migrate-doklado/migrate.ts --dry-run --company 12345678
    npx jiti scripts/migrate-doklado/migrate.ts --company 12345678 [--since 2024-01-01]

  Voľby:
    --dry-run               nič nezapíše; vypíše počty, párovanie a ukážku mapovania
    --company <IČO>         len jedna firma (inak všetky, ku ktorým má kľúč prístup)
    --since <RRRR-MM-DD>    len doklady vystavené od dátumu
    --vlastnik <e-mail>     chýbajúcu firmu založí s týmto vlastníkom (inak ju len vypíše)
    --pripojit-k <id>       firmu Tobify/PALIERA pripojí k tejto firme vo Fakteri (len s --company)
    --za-sekundu <n>        strop požiadaviek na Doklado (predvolene 4)
    --vsetko                navyše nespracované doklady (so súbormi) a história zmien dokladov
    --nespracovane / --historia   len jedno z toho

  Doklado účtuje spotrebu (1 € / 1 000 jednotiek): zoznam = 1 jednotka za doklad,
  prílohy 1 za doklad s prílohami, PDF faktúry 1. Detail sa nevolá — zoznam nesie
  celý doklad; dry-run ho volá len pri ukážke (najviac 3 doklady).

  Kľúč berie z DOKLADO_API_KEY (prostredie alebo ecosystem.config.cjs) a nikam
  ho nevypisuje. Popis polí je v MAPPING.md.
*/
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import { DokladoKlient, iso, type DokladAleboFaktura, type FakturaV2 } from "./doklado-klient";
import {
  datum as datumZTextu,
  blocek,
  druhDokladu,
  jeZauctovany,
  klucPartnera,
  krajinaFirmy,
  rozpisDph,
  lenCislice,
  menoSuboru,
  prijata,
  vystavena,
  type Druh,
  type Partner,
} from "./mapovanie";
import {
  rozpoznajRad,
  ukazkaCisla,
  druhPodlaTypuFaktury,
} from "../../src/lib/faktero/ciselne-rady";
import { rozpoznajRadyPoImporte } from "../../src/lib/faktero/ciselne-rady-import.server";
import { druhZNazvuSuboru } from "../../src/lib/faktero/druh-z-nazvu";
import { poradoveCisloZFs } from "../../src/lib/faktero/cislo-blocku-fs.server";
import {
  naPorovnanie,
  popisPrijatej,
  rozlozChybuPrijatej,
  suDuplicitne,
  type DokladNaPorovnanie,
} from "../../src/lib/faktero/duplicita-zauctovania";
import {
  najdiBlocek as najdiBlocekVoFakteri,
  najdiPrijatu as najdiPrijatuVoFakteri,
  type BlocekNaParovanie,
  type PrijataNaParovanie,
  type Zhoda,
} from "./parovanie";

const datumDokladu = (d: DokladAleboFaktura) => datumZTextu(d.issuedAt);

const TU = dirname(fileURLToPath(import.meta.url));
const LOG = join(TU, "migrate.log");
/** Doklady, ktoré prenos nezaložil, lebo vo Fakteri už sú s inou sumou — na ručnú kontrolu. */
const NA_KONTROLU = join(TU, "na-kontrolu.log");

/* ---------------- voľby a prostredie ---------------- */

function volby(argv: string[]) {
  const o: Record<string, string | boolean> = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (!a.startsWith("--")) continue;
    const k = a.slice(2);
    const dalsi = argv[i + 1];
    if (dalsi !== undefined && !dalsi.startsWith("--")) {
      o[k] = dalsi;
      i++;
    } else o[k] = true;
  }
  return {
    dryRun: Boolean(o["dry-run"]),
    company: typeof o.company === "string" ? lenCislice(o.company) : null,
    since: typeof o.since === "string" ? o.since : null,
    vlastnik: typeof o.vlastnik === "string" ? o.vlastnik : null,
    pripojitK: typeof o["pripojit-k"] === "string" ? o["pripojit-k"] : null,
    zaSekundu: Number(o["za-sekundu"]) || 4,
    nespracovane: Boolean(o.vsetko || o.nespracovane),
    historia: Boolean(o.vsetko || o.historia),
    /** Denný beh: len doklady nahraté do Doklada za posledných N dní (šetrí jednotky API). */
    nahrateDni: Number(o["nahrate-dni"]) || 0,
    /** Denný beh od posledného úspešného behu (ISO čas) — Tony 15. 12.: nie zakaždým celé okno. */
    nahrateOd: typeof o["nahrate-od"] === "string" && !Number.isNaN(Date.parse(o["nahrate-od"])) ? o["nahrate-od"] : null,
    /** Číselné rady nechať tak (denný beh ich nesmie meniť). */
    bezRadov: Boolean(o["bez-radov"]),
  };
}

function prostredie() {
  let eco: Record<string, string> = {};
  try {
    eco = createRequire(import.meta.url)("/home/patrik/ecosystem.config.cjs").apps[0].env ?? {};
  } catch {
    /* mimo servera stačí prostredie */
  }
  const z = (k: string) => process.env[k] || eco[k] || "";
  return {
    doklado: z("DOKLADO_API_KEY"),
    url: z("SUPABASE_URL") || z("VITE_SUPABASE_URL"),
    sluzba: z("SUPABASE_SERVICE_ROLE_KEY"),
  };
}

function log(riadok: string, aj = true) {
  appendFileSync(LOG, `${new Date().toISOString()} ${riadok}\n`);
  if (aj) console.log(riadok);
}

/**
 * Doklad z Doklada sa nezaložil, lebo vo Fakteri už je (iná suma, iné číslo
 * bločku). Existujúci doklad sa nemení — človek porovná a rozhodne.
 * „NÁLEZ“ zachytí súhrn denného behu (zhrnutie.log).
 */
let uzZapisane: Set<string> | null = null;
function naKontrolu(firma: string, popis: string, zhoda: Zhoda<{ id: string }>, dokladoId: string) {
  /*
    Každý nález len raz — denný beh číta s hodinovým prekryvom a po
    neúspešnom behu celé okno znova; kľúč „doklado <id> / faktero <id>“
    sa hľadá v doterajšom na-kontrolu.log.
  */
  const kluc = `[doklado ${dokladoId} / faktero ${zhoda.doklad.id}]`;
  if (!uzZapisane) {
    uzZapisane = new Set();
    try {
      if (existsSync(NA_KONTROLU))
        for (const m of readFileSync(NA_KONTROLU, "utf8").matchAll(/\[doklado [^\]]+\]/g)) uzZapisane.add(m[0]);
    } catch {
      /* bez súboru sa zapíše */
    }
  }
  if (uzZapisane.has(kluc)) {
    log(`  ${popis}: na kontrole už je ${kluc}`, false);
    return;
  }
  uzZapisane.add(kluc);
  const riadok = `NÁLEZ na kontrolu: ${firma} — ${popis} z Doklada sa nezaložil, vo Fakteri už je (${zhoda.dovod ?? "iná suma"}) ${kluc}`;
  log(`  ${riadok}`);
  try {
    appendFileSync(NA_KONTROLU, `${new Date().toISOString()} ${riadok}\n`);
  } catch {
    /* protokol stačí */
  }
}

/* ---------------- databáza ---------------- */

type Db = ReturnType<typeof createClient<any>>;

async function vsetko<T>(
  dotaz: (od: number, po: number) => PromiseLike<{ data: T[] | null; error: any }>,
) {
  const von: T[] = [];
  for (let od = 0; ; od += 1000) {
    const { data, error } = await dotaz(od, od + 999);
    if (error) throw new Error(error.message);
    von.push(...(data ?? []));
    if (!data || data.length < 1000) return von;
  }
}

async function maStlpecDokladoId(db: Db): Promise<boolean> {
  for (const t of ["invoices", "purchase_invoices", "expense_documents"]) {
    const { error } = await db.from(t).select("doklado_id").limit(1);
    if (error) return false;
  }
  return true;
}

type Existujuce = {
  faktury: Map<string, { id: string; doklado_id: string | null }>;
  fakturyPodlaDoklado: Set<string>;
  prijate: Map<string, { id: string; doklado_id: string | null }>;
  /** Tá istá faktúra bez IČO (napr. zahraničný dodávateľ z mailu): číslo + suma. */
  prijatePodlaCislaSumy: Map<string, { id: string; doklado_id: string | null; cislo: string }>;
  /** Iné číslo, ten istý doklad: IČO + dátum vystavenia + suma (len keď je jediný taký). */
  prijatePodlaDna: Map<string, { id: string; doklado_id: string | null; cislo: string } | null>;
  prijatePodlaDoklado: Set<string>;
  /*
    Pravidlo duplicity prijatej faktúry (duplicita-zauctovania.ts: číslo bez
    medzier a núl + dodávateľ + suma + rok) — tú istú faktúru zapísanú inak,
    než ju chytia kľúče vyššie, spúšťač v databáze aj tak neuloží.
  */
  prijatePravidlom: Map<
    string,
    { id: string; doklado_id: string | null; d: DokladNaPorovnanie; popis: string }[]
  >;
  blocky: Map<string, { id: string; doklado_id: string | null }>;
  blockyPodlaDoklado: Set<string>;
  /** Prijaté aj zmazané (kôš) — párovanie z parovanie.ts, zmazaná sa nevracia. */
  prijateVsetky: PrijataNaParovanie[];
  /** Bločky aj z koša (kos_dokladov) — zmazaný bloček sa nevracia. */
  blockyVsetky: BlocekNaParovanie[];
  partneri: Map<string, { id: string; odberatel: boolean; dodavatel: boolean }>;
};

const klucCislaSumy = (cislo: unknown, suma: unknown) =>
  `${String(cislo ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")}|${Math.abs(Number(suma ?? 0)).toFixed(2)}`;

const klucDna = (ico: unknown, datum: unknown, suma: unknown) =>
  `${lenCislice(ico)}|${String(datum ?? "").slice(0, 10)}|${Math.abs(Number(suma ?? 0)).toFixed(2)}`;

/**
 * Existujúca prijatá faktúra: IČO + číslo, inak číslo + suma (dodávateľ bez
 * IČO), inak IČO + deň + suma — ten istý doklad mohol prísť mailom s iným
 * číslom (variabilný symbol namiesto čísla faktúry).
 */
function najdiPrijatu(
  ex: Existujuce,
  ico: unknown,
  cislo: unknown,
  suma: unknown,
  datum?: unknown,
) {
  return (
    (klucPrijatej(ico, cislo, suma) ? ex.prijate.get(klucPrijatej(ico, cislo, suma)) : undefined) ??
    ex.prijatePodlaCislaSumy.get(klucCislaSumy(cislo, suma)) ??
    (lenCislice(ico) && datum
      ? (ex.prijatePodlaDna.get(klucDna(ico, datum, suma)) ?? undefined)
      : undefined)
  );
}

function zapamatajPravidlom(ex: Existujuce, r: Record<string, any>, dokladoId: string | null) {
  const d = naPorovnanie("prijata", { status: "received", ...r });
  if (!d.cislo) return;
  const zoz = ex.prijatePravidlom.get(d.cislo) ?? [];
  zoz.push({ id: String(r.id), doklado_id: dokladoId, d, popis: popisPrijatej(r) });
  ex.prijatePravidlom.set(d.cislo, zoz);
}

/** Tá istá prijatá faktúra podľa pravidla duplicity (null = nová). */
function najdiPravidlom(ex: Existujuce, hlavicka: Record<string, any>) {
  const n = naPorovnanie("prijata", { status: "received", ...hlavicka, id: "nova-z-doklada" });
  if (!n.cislo) return null;
  return (ex.prijatePravidlom.get(n.cislo) ?? []).find((x) => suDuplicitne(n, x.d)) ?? null;
}

/**
 * IČO + číslo + suma. Bez IČO kľúč nie je (""): zahraniční dodávatelia bez
 * IČO s rovnakým číslom (RNS26012268 od dvoch firiem) by sa inak zliali.
 * Suma je v kľúči, lebo rovnaké číslo s inou sumou je iný doklad.
 */
const klucPrijatej = (ico: unknown, cislo: unknown, suma: unknown) =>
  lenCislice(ico)
    ? `${lenCislice(ico)}|${String(cislo ?? "")
        .trim()
        .toLowerCase()}|${Math.abs(Number(suma ?? 0)).toFixed(2)}`
    : "";
const klucBlocku = (ico: unknown, cislo: unknown, datum: unknown, suma: unknown) =>
  `${lenCislice(ico)}|${String(cislo ?? "")
    .trim()
    .toLowerCase()}|${String(datum ?? "").slice(0, 10)}|${Number(suma ?? 0).toFixed(2)}`;

async function nacitajExistujuce(db: Db, companyId: string, sId: boolean): Promise<Existujuce> {
  const d = sId ? ", doklado_id" : "";
  const [faktury, prijateAjZmazane, blocky, partneri, kos] = await Promise.all([
    vsetko<any>((od, po) =>
      db
        .from("invoices")
        .select(`id, invoice_number${d}`)
        .eq("company_id", companyId)
        .is("deleted_at", null)
        .order("id")
        .range(od, po),
    ),
    vsetko<any>((od, po) =>
      db
        .from("purchase_invoices")
        .select(
          `id, supplier_ico, supplier_name, invoice_number, type, status, amount_total, currency, issue_date, opravuje_cislo, opravuje_id, zauctovane_at, exported_at, deleted_at${d}`,
        )
        .eq("company_id", companyId)
        .order("id")
        .range(od, po),
    ),
    vsetko<any>((od, po) =>
      db
        .from("expense_documents")
        .select(`id, supplier_ico, supplier_name, document_number, qr_raw, issue_date, total_amount, exported_at, zauctovane_at${d}`)
        .eq("company_id", companyId)
        .order("id")
        .range(od, po),
    ),
    vsetko<any>((od, po) =>
      db
        .from("customers")
        .select("id, ico, name, odberatel, dodavatel")
        .eq("company_id", companyId)
        .is("deleted_at", null)
        .order("id")
        .range(od, po),
    ),
    // Zmazaný bloček z tabuľky zmizne, kópia ostáva v koši (doklad-kos.server.ts).
    vsetko<any>((od, po) =>
      db
        .from("kos_dokladov")
        .select(
          "id, zaznam_id, doklado_id:zaznam->>doklado_id, supplier_ico:zaznam->>supplier_ico, supplier_name:zaznam->>supplier_name, document_number:zaznam->>document_number, qr_raw:zaznam->>qr_raw, issue_date:zaznam->>issue_date, total_amount:zaznam->>total_amount",
        )
        .eq("company_id", companyId)
        .eq("druh", "doklad")
        .order("id")
        .range(od, po),
    ),
  ]);
  const prijate = prijateAjZmazane.filter((f) => !f.deleted_at);
  const e: Existujuce = {
    faktury: new Map(
      faktury.map((f) => [
        String(f.invoice_number).trim(),
        { id: f.id, doklado_id: f.doklado_id ?? null },
      ]),
    ),
    fakturyPodlaDoklado: new Set(faktury.map((f) => f.doklado_id).filter(Boolean)),
    prijate: new Map(
      prijate
        .filter((f) => klucPrijatej(f.supplier_ico, f.invoice_number, f.amount_total))
        .map((f) => [
          klucPrijatej(f.supplier_ico, f.invoice_number, f.amount_total),
          { id: f.id, doklado_id: f.doklado_id ?? null },
        ]),
    ),
    prijatePodlaDoklado: new Set(prijate.map((f) => f.doklado_id).filter(Boolean)),
    prijatePodlaDna: new Map(),
    prijatePodlaCislaSumy: new Map(
      prijate.map((f) => [
        klucCislaSumy(f.invoice_number, f.amount_total),
        { id: f.id, doklado_id: f.doklado_id ?? null, cislo: f.invoice_number },
      ]),
    ),
    // Bloček sa hľadá podľa čísla aj podľa UID eKasa (prenos bez poradového čísla kľúčuje UID).
    blocky: new Map(
      blocky.flatMap((b) =>
        [b.document_number, b.qr_raw]
          .filter((c, i, v) => c && v.indexOf(c) === i)
          .map((c) => [
            klucBlocku(b.supplier_ico, c, b.issue_date, b.total_amount),
            { id: b.id, doklado_id: b.doklado_id ?? null },
          ] as const),
      ),
    ),
    blockyPodlaDoklado: new Set(blocky.map((b) => b.doklado_id).filter(Boolean)),
    prijatePravidlom: new Map(),
    prijateVsetky: prijateAjZmazane.map((f) => ({ ...f, doklado_id: f.doklado_id ?? null })),
    blockyVsetky: [
      ...blocky.map((b) => ({ ...b, doklado_id: b.doklado_id ?? null })),
      ...kos.map((k) => ({ ...k, id: String(k.zaznam_id), zmazany: true })),
    ],
    partneri: new Map(),
  };
  for (const f of prijate) zapamatajPravidlom(e, f, f.doklado_id ?? null);
  for (const f of prijate) {
    if (!lenCislice(f.supplier_ico)) continue;
    const k = klucDna(f.supplier_ico, f.issue_date, f.amount_total);
    // Viac kandidátov v ten istý deň s tou istou sumou = nehádame.
    e.prijatePodlaDna.set(
      k,
      e.prijatePodlaDna.has(k)
        ? null
        : { id: f.id, doklado_id: f.doklado_id ?? null, cislo: f.invoice_number },
    );
  }
  for (const p of partneri) {
    const k = klucPartnera({ ico: p.ico, name: p.name ?? "" });
    if (!e.partneri.has(k))
      e.partneri.set(k, { id: p.id, odberatel: p.odberatel, dodavatel: p.dodavatel });
  }
  return e;
}

/* ---------------- súhrn ---------------- */

type Suhrn = {
  firma: string;
  ico: string;
  doklady: number;
  vystavene: number;
  prijate: number;
  blocky: number;
  nove: number;
  sparovane: number;
  preskocene: number;
  partneriNovi: number;
  prilohy: number;
  chyby: number;
};

const novySuhrn = (firma: string, ico: string): Suhrn => ({
  firma,
  ico,
  doklady: 0,
  vystavene: 0,
  prijate: 0,
  blocky: 0,
  nove: 0,
  sparovane: 0,
  preskocene: 0,
  partneriNovi: 0,
  prilohy: 0,
  chyby: 0,
});

function vypisSuhrn(riadky: Suhrn[], dryRun: boolean) {
  const hlav = [
    "firma",
    "IČO",
    "doklady",
    "faktúry (vyst./prij.)",
    "bločky",
    dryRun ? "nové" : "zapísané",
    "už vo Fakteri",
    "partneri noví",
    "prílohy",
    "chyby",
  ];
  const data = riadky.map((r) => [
    r.firma.slice(0, 32),
    r.ico,
    String(r.doklady),
    `${r.vystavene}/${r.prijate}`,
    String(r.blocky),
    String(r.nove),
    String(r.sparovane + r.preskocene),
    String(r.partneriNovi),
    String(r.prilohy),
    String(r.chyby),
  ]);
  const sirky = hlav.map((h, i) => Math.max(h.length, ...data.map((d) => d[i]!.length)));
  const riadok = (b: string[]) => b.map((x, i) => x.padEnd(sirky[i]!)).join(" | ");
  log("");
  log(riadok(hlav));
  log(sirky.map((s) => "-".repeat(s)).join("-|-"));
  for (const d of data) log(riadok(d));
}

/* ---------------- hlavný beh ---------------- */

async function main() {
  const o = volby(process.argv.slice(2));
  const env = prostredie();
  if (!env.doklado) {
    console.error("Chýba DOKLADO_API_KEY. Vložte ho cez ~/vloz-tajomstvo.sh DOKLADO_API_KEY.");
    process.exit(1);
  }
  if (!env.url || !env.sluzba) {
    console.error("Chýba SUPABASE_URL alebo SUPABASE_SERVICE_ROLE_KEY.");
    process.exit(1);
  }
  if (o.pripojitK && !o.company) {
    console.error("--pripojit-k sa dá použiť len s --company.");
    process.exit(1);
  }
  log(`=== migrácia Doklado → Faktero ${o.dryRun ? "(DRY-RUN, nič sa nezapíše)" : "(ZÁPIS)"} ===`);
  log(`firma: ${o.company ?? "všetky"}, od: ${o.since ?? "začiatku"}`);

  const db: Db = createClient(env.url, env.sluzba, { auth: { persistSession: false } });
  const doklado = new DokladoKlient(env.doklado, {
    zaSekundu: o.zaSekundu,
    log: (r) => log(r, false),
  });
  const sId = await maStlpecDokladoId(db);
  if (!sId) {
    if (!o.dryRun) {
      log("Chýba stĺpec doklado_id (migrácia ešte nebola schválená) — zápis bez neho nespustím.");
      process.exit(1);
    }
    log("Pozn.: stĺpec doklado_id ešte neexistuje; dry-run páruje len podľa čísel dokladov.");
  }

  const firmy = await vsetko<any>((od, po) =>
    // Testovacie firmy („Test – …“) sa nemigrujú — ani podľa IČO, ani cez --pripojit-k.
    db
      .from("companies")
      .select("id, name, ico, locked_until, country")
      .is("testovacia_pre", null)
      .order("id")
      .range(od, po),
  );
  const podlaIco = new Map<string, any[]>();
  for (const f of firmy) {
    const k = lenCislice(f.ico);
    if (!k) continue;
    podlaIco.set(k, [...(podlaIco.get(k) ?? []), f]);
  }

  let organizacie = await doklado.organizacie();
  log(`Doklado: ${organizacie.length} organizácií`);
  if (o.company)
    organizacie = organizacie.filter(
      (x) => lenCislice(x.identificationNumber ?? x.organizationId) === o.company,
    );
  if (!organizacie.length) {
    log(
      o.company
        ? `Organizácia s IČO ${o.company} v Doklade nie je (alebo k nej kľúč nemá prístup).`
        : "Žiadne organizácie.",
    );
    process.exit(1);
  }

  const suhrny: Suhrn[] = [];
  const nevyriesene: string[] = [];
  const od = o.nahrateOd
    ? new Date(o.nahrateOd)
    : o.nahrateDni
    ? new Date(Date.now() - o.nahrateDni * 86_400_000)
    : o.since
      ? new Date(`${o.since}T00:00:00Z`)
      : new Date("2000-01-01T00:00:00Z");
  const podla = o.nahrateDni || o.nahrateOd ? ("create" as const) : ("issue" as const);
  const doDna = new Date();
  const teraz = new Date().toISOString();
  const dnes = iso(new Date());

  for (const org of organizacie) {
    const ico = lenCislice(org.identificationNumber ?? org.organizationId);
    const meno = org.name ?? ico;
    const s = novySuhrn(meno, ico);
    suhrny.push(s);
    log(`\n--- ${meno} (IČO ${ico}) ---`);

    // Párovanie s firmou vo Fakteri.
    const kandidati = podlaIco.get(ico) ?? [];
    let firma: any = null;
    const chranena =
      /tobify|paliera/i.test(meno) || kandidati.some((k) => /tobify|paliera/i.test(k.name));
    if (chranena && !o.pripojitK) {
      nevyriesene.push(
        `${meno} (${ico}): Tobify/PALIERA sa nepárujú automaticky — kandidáti: ${kandidati.map((k) => `${k.name} ${k.id}`).join(", ") || "žiadni"}; použite --company ${ico} --pripojit-k <company_id>`,
      );
      log("  nepárujem automaticky (Tobify/PALIERA) — dokladom sa len pozriem na počty");
    } else if (o.pripojitK) {
      firma = firmy.find((f) => f.id === o.pripojitK) ?? null;
      if (!firma) throw new Error(`Firma ${o.pripojitK} vo Fakteri nie je.`);
    } else if (kandidati.length === 1) {
      firma = kandidati[0];
    } else if (kandidati.length > 1) {
      nevyriesene.push(
        `${meno} (${ico}): vo Fakteri je ${kandidati.length}× s tým istým IČO — ${kandidati.map((k) => `${k.name} ${k.id}`).join(", ")}`,
      );
    } else if (o.vlastnik && !o.dryRun) {
      firma = await zalozFirmu(db, org, o.vlastnik);
      log(`  založená firma ${firma.id}`);
    } else {
      nevyriesene.push(
        `${meno} (${ico}): vo Fakteri chýba${o.vlastnik ? " — založí sa pri zápise" : " — založím ju len s --vlastnik <e-mail>"}`,
      );
    }
    if (firma)
      log(
        `  Faktero: ${firma.name} (${firma.id})${firma.locked_until ? `, zamknuté do ${firma.locked_until}` : ""}`,
      );

    // Doklady.
    let doklady: DokladAleboFaktura[];
    let exportovane: Set<string>;
    try {
      // Dva výbery podľa stavu exportu = každý doklad sa prečíta (a zaplatí) raz.
      const uz = await doklado.doklady({ ico, od, do: doDna, exportovane: true, podla });
      const este = await doklado.doklady({ ico, od, do: doDna, exportovane: false, podla });
      exportovane = new Set(uz.map((d) => String(d.documentId)));
      const videne = new Set<string>();
      doklady = [...uz, ...este].filter((d) => {
        const id = String(d.documentId);
        if (videne.has(id)) return false;
        videne.add(id);
        return true;
      });
    } catch (e) {
      s.chyby++;
      log(`  CHYBA pri načítaní dokladov: ${(e as Error).message}`);
      continue;
    }
    const podlaDruhu = new Map<Druh, DokladAleboFaktura[]>();
    const podtypy = new Map<string, number>();
    for (const d of doklady) {
      const dr = druhDokladu(d);
      podlaDruhu.set(dr, [...(podlaDruhu.get(dr) ?? []), d]);
      const k = `${d.type ?? "?"}/${d.subType ?? "-"}`;
      podtypy.set(k, (podtypy.get(k) ?? 0) + 1);
    }
    s.doklady = doklady.length;
    s.vystavene = podlaDruhu.get("vystavena")?.length ?? 0;
    s.prijate = podlaDruhu.get("prijata")?.length ?? 0;
    s.blocky = podlaDruhu.get("blocek")?.length ?? 0;
    log(`  dokladov: ${doklady.length} (exportovaných v Doklade: ${exportovane.size})`);
    log(`  podľa typu: ${[...podtypy].map(([k, v]) => `${k} ${v}`).join(", ")}`);
    const nezname = podlaDruhu.get("nezname") ?? [];
    if (nezname.length) log(`  POZOR: ${nezname.length} dokladov neznámeho druhu sa preskočí`);
    if (doklady.length) {
      const datumy = doklady
        .map((d) => String(d.issuedAt ?? "").slice(0, 10))
        .filter(Boolean)
        .sort();
      log(`  obdobie: ${datumy[0]} – ${datumy[datumy.length - 1]}`);
    }

    const ex = firma ? await nacitajExistujuce(db, firma.id, sId) : null;

    if (o.dryRun) {
      await dryRunFirmy({
        doklado,
        ico,
        podlaDruhu,
        exportovane,
        ex,
        s,
        teraz,
        dnes,
        krajina: krajinaFirmy(firma?.country),
      });
      if (o.nespracovane) {
        const n = await doklado.nespracovane({ ico, od, do: doDna });
        log(`  nespracované v Doklade: ${n.length}`);
      }
      if (o.historia)
        log(`  história zmien: ${doklady.length} dokladov ≈ ${doklady.length} jednotiek API`);
      continue;
    }
    if (!firma || !ex) continue;
    await zapisFirmy({ db, doklado, ico, firma, podlaDruhu, exportovane, ex, s, teraz, dnes });
    if (o.nespracovane) await zapisNespracovane({ db, doklado, ico, cid: firma.id, od, doDna, s });
    if (o.historia) await zapisHistoriu({ db, doklado, cid: firma.id, doklady, s });
    if (!o.bezRadov) try {
      const rady = await rozpoznajRadyPoImporte(db, firma.id);
      for (const r of rady)
        log(
          `  číselný rad ${r.nazov}: ${r.format}, ďalšie ${r.dalsie}${r.nastavene ? " (nastavené)" : " (len návrh — firma má vlastné faktúry)"}`,
        );
    } catch (e) {
      log(`  číselný rad sa nepodarilo rozpoznať: ${(e as Error).message}`);
    }
  }

  vypisSuhrn(suhrny, o.dryRun);
  if (nevyriesene.length) {
    log("\nNevyriešené firmy:");
    for (const n of nevyriesene) log(`  - ${n}`);
  }
  log(`\nVolaní Doklado API: ${doklado.volani}. Protokol: ${LOG}`);
}

/* ---------------- dry-run ---------------- */

async function dryRunFirmy(a: {
  doklado: DokladoKlient;
  ico: string;
  podlaDruhu: Map<Druh, DokladAleboFaktura[]>;
  exportovane: Set<string>;
  ex: Existujuce | null;
  s: Suhrn;
  teraz: string;
  dnes: string;
  krajina: ReturnType<typeof krajinaFirmy>;
}) {
  const { podlaDruhu, ex, s } = a;
  // Rozpis DPH po sadzbách — čo by sa uložilo a čo nie (sadzba mimo zákonných, nesediace súčty).
  for (const dr of ["prijata", "blocek"] as const) {
    const zoz = podlaDruhu.get(dr) ?? [];
    if (!zoz.length) continue;
    const stavy = new Map<string, number>();
    for (const d of zoz) {
      const r = rozpisDph(d, {
        krajina: a.krajina,
        den:
          datumZTextu((d as any).deliveryDate) ??
          datumZTextu((d as any).taxPointDate) ??
          datumDokladu(d),
        dobropis: dr === "prijata" && String(d.subType ?? "").includes("credit"),
        blocek: dr === "blocek",
      });
      stavy.set(r.stav, (stavy.get(r.stav) ?? 0) + 1);
    }
    log(`  rozpis DPH (${dr}): ${[...stavy].map(([k, v]) => `${k} ${v}`).join(", ")}`);
  }
  // Zaúčtované v Doklade musí prísť zaúčtované — tu je to vidieť po druhoch.
  for (const dr of ["vystavena", "prijata", "blocek"] as const) {
    const zoz = podlaDruhu.get(dr) ?? [];
    if (!zoz.length) continue;
    let zauct = 0;
    let lenExportom = 0;
    for (const d of zoz) {
      const exp = a.exportovane.has(String(d.documentId));
      if (jeZauctovany(d, exp)) zauct++;
      if (exp && !jeZauctovany(d, false)) lenExportom++;
    }
    log(
      `  ${dr}: zaúčtovaných ${zauct}/${zoz.length}` +
        (lenExportom ? ` (z toho ${lenExportom} bez predkontácie, zaúčtované podľa exportu)` : "") +
        (zoz.length - zauct ? `, nezaúčtovaných ${zoz.length - zauct}` : ""),
    );
  }
  const partneri = new Set<string>();
  const noviPartneri = new Set<string>();
  // Doklady, ktoré zápis nezaloží, lebo sú vo Fakteri zmazané alebo idú na kontrolu.
  let dryZmazane = 0;
  let dryNaKontrolu = 0;
  const dryZhoda = (z: Zhoda<unknown> | null) => {
    if (!z) return false;
    if (z.ako === "na_kontrolu") dryNaKontrolu++;
    else if (z.zmazany) dryZmazane++;
    return true;
  };
  for (const dr of ["vystavena", "prijata", "blocek"] as const) {
    for (const d of podlaDruhu.get(dr) ?? []) {
      const id = String(d.documentId);
      let uz = false;
      if (dr === "vystavena")
        uz = Boolean(
          ex &&
          (ex.fakturyPodlaDoklado.has(id) || ex.faktury.has(String(d.invoiceNumber ?? "").trim())),
        );
      if (dr === "vystavena" && uz) log(`  už vo Fakteri: vystavená ${d.invoiceNumber}`);
      if (dr === "prijata")
        uz = Boolean(
          ex &&
          (ex.prijatePodlaDoklado.has(id) ||
            // Hlavička rovnako ako pri zápise (druh, dobropis, sumy) — inak by dry-run párovanie klamalo.
            (() => {
              try {
                const h = prijata(d as FakturaV2, { ...a, exportovany: a.exportovane.has(id) }).hlavicka;
                return dryZhoda(najdiPrijatuVoFakteri({ ...h, id, doklado_id: id }, ex.prijateVsetky));
              } catch {
                return null; // chybu mapovania ukáže zápis; tu len počty
              }
            })() ||
            Boolean(
              najdiPrijatu(ex, d.organizationId, d.invoiceNumber, d.totalPrice, datumDokladu(d)),
            )),
        );
      // Pri veľkom prenose by výpis zaplavil protokol — len do 30 riadkov.
      if (dr === "prijata" && uz && s.sparovane < 30)
        log(
          `  už vo Fakteri: prijatá ${d.invoiceNumber} (${d.organizationName}, ${d.totalPrice} €)`,
        );
      if (dr === "blocek") {
        const b = blocek(d, a);
        uz = Boolean(
          ex &&
          (ex.blockyPodlaDoklado.has(id) ||
            dryZhoda(najdiBlocekVoFakteri({ ...b, id, doklado_id: id }, ex.blockyVsetky)) ||
            ex.blocky.has(
              klucBlocku(b.supplier_ico, b.document_number ?? b.qr_raw, b.issue_date, b.total_amount),
            )),
        );
      }
      if (uz) s.sparovane++;
      else s.nove++;
      if (dr !== "blocek" && d.organizationName) {
        const k = klucPartnera({
          ico: lenCislice(d.organizationId) || null,
          name: d.organizationName,
        });
        partneri.add(k);
        if (!ex?.partneri.has(k)) noviPartneri.add(k);
      }
    }
  }
  s.partneriNovi = noviPartneri.size;
  log(
    `  nové: ${s.nove}, už vo Fakteri (podľa čísla/doklado_id): ${s.sparovane}` +
      ` (z toho zmazané vo Fakteri, nevrátia sa: ${dryZmazane}; na kontrolu, nezaložia sa: ${dryNaKontrolu})`,
  );
  log(`  partneri: ${partneri.size} (noví: ${noviPartneri.size})`);

  // Číselný rad, v ktorom by pokračovali nové faktúry.
  const podlaRadu = new Map<string, { cislo: string | null; datum: string | null }[]>();
  for (const d of podlaDruhu.get("vystavena") ?? []) {
    const m = vystavena(d as FakturaV2, a);
    const druh = druhPodlaTypuFaktury(m.hlavicka.type);
    podlaRadu.set(druh, [
      ...(podlaRadu.get(druh) ?? []),
      { cislo: m.hlavicka.invoice_number, datum: m.hlavicka.issue_date },
    ]);
  }
  for (const [druh, zoznam] of podlaRadu) {
    const r = rozpoznajRad(zoznam);
    log(
      r
        ? `  rad ${druh}: šablóna ${r.format}, posledné ${r.cislo}, ďalšie ${ukazkaCisla(r.format, r.startFrom)}`
        : `  rad ${druh}: nerozpoznaný`,
    );
  }

  // Ukážka mapovania — jeden doklad z každého druhu, s detailom a prílohami.
  for (const dr of ["vystavena", "prijata", "blocek"] as const) {
    const d0 = (podlaDruhu.get(dr) ?? [])[0];
    if (!d0?.documentId) continue;
    let d = d0;
    try {
      d = (await a.doklado.detail(d0.documentId)) ?? d0;
    } catch (e) {
      log(`  detail ${d0.documentId}: ${(e as Error).message}`);
    }
    const ov = { ...a, exportovany: a.exportovane.has(String(d0.documentId)) };
    const mapa =
      dr === "vystavena"
        ? vystavena(d as FakturaV2, ov)
        : dr === "prijata"
          ? prijata(d as FakturaV2, ov)
          : blocek(d, ov);
    let subory = "";
    try {
      if (dr === "vystavena") {
        const pdf = await a.doklado.pdfFaktury(a.ico, d0.documentId);
        subory = pdf ? `PDF ${pdf.bajty.length} B` : "PDF nie je";
      } else {
        const pr = await a.doklado.prilohy(d0.documentId);
        subory = `${pr.length} súborov (${pr.map((p) => `${p.fileType}:${p.fileName}`).join(", ")})`;
      }
    } catch (e) {
      subory = `súbory: ${(e as Error).message}`;
    }
    log(`\n  UKÁŽKA ${dr} ${d0.documentId} — ${subory}`);
    log(`  Doklado: ${JSON.stringify(skrat(d)).slice(0, 2500)}`);
    log(`  Faktero: ${JSON.stringify(mapa).slice(0, 2500)}`);
  }
}

/** Do protokolu bez účtovných nastavení — sú dlhé a nič nehovoria. */
function skrat(d: any) {
  const { accountingSettings, ...zvysok } = d ?? {};
  return {
    ...zvysok,
    items: (zvysok.items ?? []).map(({ accountingSettings: _a, ...p }: any) => p),
    accountingSettings: accountingSettings ? "…" : undefined,
  };
}

/* ---------------- zápis ---------------- */

async function zalozFirmu(db: Db, org: any, vlastnik: string) {
  const { data: u } = await db.auth.admin.listUsers({ perPage: 1000 });
  const user = u?.users.find((x) => x.email?.toLowerCase() === vlastnik.toLowerCase());
  if (!user) throw new Error(`Používateľ ${vlastnik} neexistuje.`);
  const { data: f, error } = await db
    .from("companies")
    .insert({
      name: org.name ?? lenCislice(org.identificationNumber),
      ico: lenCislice(org.identificationNumber) || null,
      dic: org.taxIdentificationNumber ?? null,
      country: ["SK", "CZ"].includes(String(org.countryCode ?? "").toUpperCase())
        ? String(org.countryCode).toUpperCase()
        : "SK",
      created_by: user.id,
    })
    .select("id, name, ico, locked_until")
    .single();
  if (error || !f) throw new Error(`Firma: ${error?.message}`);
  const { error: e2 } = await db
    .from("company_users")
    .insert({ company_id: f.id, user_id: user.id, role: "owner" });
  if (e2) throw new Error(`Vlastník firmy: ${e2.message}`);
  return f;
}

async function partnerId(
  db: Db,
  companyId: string,
  ex: Existujuce,
  p: Partner | null,
  rola: "odberatel" | "dodavatel",
  s: Suhrn,
) {
  if (!p) return null;
  const k = klucPartnera(p);
  const uz = ex.partneri.get(k);
  if (uz) {
    if (!uz[rola]) {
      await db
        .from("customers")
        .update({ [rola]: true })
        .eq("id", uz.id)
        .eq("company_id", companyId);
      uz[rola] = true;
    }
    return uz.id;
  }
  const { data, error } = await db
    .from("customers")
    .insert({
      company_id: companyId,
      name: p.name,
      ico: p.ico,
      dic: p.dic,
      ic_dph: p.ic_dph,
      street: p.street,
      city: p.city,
      zip: p.zip,
      country: p.country,
      iban: rola === "dodavatel" ? p.iban : null,
      odberatel: rola === "odberatel",
      dodavatel: rola === "dodavatel",
    })
    .select("id")
    .single();
  if (error || !data) throw new Error(`Partner ${p.name}: ${error?.message}`);
  ex.partneri.set(k, {
    id: data.id,
    odberatel: rola === "odberatel",
    dodavatel: rola === "dodavatel",
  });
  s.partneriNovi++;
  return data.id as string;
}

async function nahraj(db: Db, kos: string, cesta: string, bajty: Uint8Array, mime: string) {
  const { error } = await db.storage
    .from(kos)
    .upload(cesta, bajty, { contentType: mime, upsert: true });
  if (error) throw new Error(`úložisko ${kos}/${cesta}: ${error.message}`);
}

async function stiahni(url: string) {
  const r = await fetch(url, { signal: AbortSignal.timeout(120_000) });
  if (!r.ok) throw new Error(`stiahnutie súboru: ${r.status}`);
  return {
    bajty: new Uint8Array(await r.arrayBuffer()),
    mime: r.headers.get("content-type") || "application/octet-stream",
  };
}

/**
 * Doklad exportovaný z Doklada je zaúčtovaný — aj ten, čo vo Fakteri už bol
 * (z mailu, z predošlého importu) a teraz sa len spároval. Mení sa len to, čo
 * ešte nastavené nie je; vlastné zaúčtovanie vo Fakteri sa neprepíše.
 */
async function dozauctuj(
  db: Db,
  tabulka: "invoices" | "purchase_invoices" | "expense_documents",
  cid: string,
  kde: { id: string } | { doklado_id: string },
  teraz: string,
) {
  const [stlpec, hodnota] = "id" in kde ? ["id", kde.id] : ["doklado_id", kde.doklado_id];
  const r1 = await db
    .from(tabulka)
    .update({ zauctovane_at: teraz, zauctovanie_zdroj: "manual" })
    .eq("company_id", cid)
    .eq(stlpec, hodnota)
    .is("zauctovane_at", null)
    .select("id");
  if (r1.error) throw new Error(`dozaúčtovanie: ${r1.error.message}`);
  const r2 = await db
    .from(tabulka)
    .update(
      tabulka === "expense_documents"
        ? { exported_at: teraz, status: "exported" }
        : { exported_at: teraz },
    )
    .eq("company_id", cid)
    .eq(stlpec, hodnota)
    .is("exported_at", null)
    .select("id");
  if (r2.error) throw new Error(`označenie exportu: ${r2.error.message}`);
  if (tabulka === "purchase_invoices") {
    const r3 = await db
      .from(tabulka)
      .update({ status: "booked" })
      .eq("company_id", cid)
      .eq(stlpec, hodnota)
      .in("status", ["draft", "received"]);
    if (r3.error) throw new Error(`stav: ${r3.error.message}`);
  }
  return (r1.data?.length ?? 0) + (r2.data?.length ?? 0) > 0;
}

/** Vystavená faktúra je pre konektor Pohody odovzdaná, keď má riadok v export_logs. */
async function zapisOdovzdanie(
  db: Db,
  cid: string,
  jobId: () => Promise<string>,
  faktura: { id: string; cislo: string },
) {
  const { data: uz } = await db
    .from("export_logs")
    .select("id")
    .eq("invoice_id", faktura.id)
    .eq("status", "ok")
    .limit(1);
  if (uz?.length) return false;
  const { error } = await db.from("export_logs").insert({
    company_id: cid,
    export_job_id: await jobId(),
    invoice_id: faktura.id,
    invoice_number: faktura.cislo,
    status: "ok",
  });
  if (error) throw new Error(`export_logs: ${error.message}`);
  return true;
}

async function zapisFirmy(a: {
  db: Db;
  doklado: DokladoKlient;
  ico: string;
  firma: any;
  podlaDruhu: Map<Druh, DokladAleboFaktura[]>;
  exportovane: Set<string>;
  ex: Existujuce;
  s: Suhrn;
  teraz: string;
  dnes: string;
}) {
  const { db, doklado, firma, ex, s } = a;
  const cid = firma.id as string;
  const o = { teraz: a.teraz, dnes: a.dnes, krajina: krajinaFirmy(firma.country) };
  let dozauctovane = 0;
  // Jeden záznam „Prenos z Doklada“ v histórii exportov — export_logs ho vyžaduje.
  let job: string | null = null;
  const jobId = async () => {
    if (job) return job;
    const { data, error } = await db
      .from("export_jobs")
      .insert({
        company_id: cid,
        format: "doklado-prenos",
        target_system: "pohoda",
        status: "completed",
        file_name: "Prenos z Doklada",
      })
      .select("id")
      .single();
    if (error || !data) throw new Error(`export_jobs: ${error?.message}`);
    job = data.id as string;
    return job;
  };

  // Vystavené faktúry.
  for (const z of a.podlaDruhu.get("vystavena") ?? []) {
    const id = String(z.documentId);
    try {
      if (ex.fakturyPodlaDoklado.has(id)) {
        s.preskocene++;
        if (a.exportovane.has(id)) {
          const { data: f } = await db
            .from("invoices")
            .select("id, invoice_number")
            .eq("company_id", cid)
            .eq("doklado_id", id)
            .maybeSingle();
          if (f) {
            const zmena = await dozauctuj(db, "invoices", cid, { id: f.id }, a.teraz);
            const odovzd = await zapisOdovzdanie(db, cid, jobId, {
              id: f.id,
              cislo: f.invoice_number,
            });
            if (zmena || odovzd) dozauctovane++;
          }
        }
        continue;
      }
      const m = vystavena(z as FakturaV2, { ...o, exportovany: a.exportovane.has(id) });
      const cislo = m.hlavicka.invoice_number;
      const uz = ex.faktury.get(cislo);
      if (uz) {
        // Ten istý doklad z predošlého importu — neprepisuje sa, len sa označí.
        if (!uz.doklado_id)
          await db
            .from("invoices")
            .update({ doklado_id: id })
            .eq("id", uz.id)
            .eq("company_id", cid);
        if (a.exportovane.has(id)) {
          const zmena = await dozauctuj(db, "invoices", cid, { id: uz.id }, a.teraz);
          const odovzd = await zapisOdovzdanie(db, cid, jobId, { id: uz.id, cislo });
          if (zmena || odovzd) dozauctovane++;
        }
        ex.fakturyPodlaDoklado.add(id);
        s.sparovane++;
        continue;
      }
      const customer_id = await partnerId(db, cid, ex, m.partner, "odberatel", s);
      const exportovana = a.exportovane.has(id);
      const { data: f, error } = await db
        .from("invoices")
        .insert({
          ...m.hlavicka,
          company_id: cid,
          customer_id,
          ...(exportovana ? { exported_at: a.teraz } : {}),
        })
        .select("id")
        .single();
      if (error || !f) throw new Error(error?.message ?? "faktúra sa nezapísala");
      if (m.polozky.length) {
        const { error: e2 } = await db
          .from("invoice_items")
          .insert(m.polozky.map((p) => ({ ...p, invoice_id: f.id })));
        if (e2) {
          await db.from("invoices").delete().eq("id", f.id);
          throw new Error(`položky: ${e2.message}`);
        }
      }
      if (exportovana) await zapisOdovzdanie(db, cid, jobId, { id: f.id, cislo });
      ex.faktury.set(cislo, { id: f.id, doklado_id: id });
      ex.fakturyPodlaDoklado.add(id);
      s.nove++;
      // Pôvodné PDF ako príloha — to, čo odberateľ dostal.
      try {
        const pdf = await doklado.pdfFaktury(a.ico, id);
        if (pdf) {
          const cesta = `${cid}/doklado/${id}/${menoSuboru(`${cislo}.pdf`, "faktura.pdf")}`;
          await nahraj(db, "invoice-attachments", cesta, pdf.bajty, pdf.mime);
          await db.from("invoice_attachments").insert({
            company_id: cid,
            invoice_id: f.id,
            path: cesta,
            name: `Faktúra ${cislo} z Doklada.pdf`,
            mime: pdf.mime,
            size: pdf.bajty.length,
          });
          s.prilohy++;
        }
      } catch (e) {
        s.chyby++;
        log(`  PDF faktúry ${cislo}: ${(e as Error).message}`);
      }
    } catch (e) {
      s.chyby++;
      log(`  CHYBA vystavená ${id} ${z.invoiceNumber ?? ""}: ${(e as Error).message}`);
    }
  }

  // Prijaté faktúry.
  for (const z of a.podlaDruhu.get("prijata") ?? []) {
    const id = String(z.documentId);
    try {
      if (ex.prijatePodlaDoklado.has(id)) {
        s.preskocene++;
        if (
          a.exportovane.has(id) &&
          (await dozauctuj(db, "purchase_invoices", cid, { doklado_id: id }, a.teraz))
        )
          dozauctovane++;
        continue;
      }
      const m = prijata(z as FakturaV2, { ...o, exportovany: a.exportovane.has(id) });
      const k = klucPrijatej(
        m.hlavicka.supplier_ico,
        m.hlavicka.invoice_number,
        m.hlavicka.amount_total,
      );
      /*
        Najprv doklado_id, číslo + dodávateľ bez ohľadu na sumu a kôš
        (parovanie.ts) — iná suma vo Fakteri (odpočet zálohy, cent, ručná
        oprava) už nezaloží druhú kópiu a zmazaná sa nevráti.
      */
      const zhoda = najdiPrijatuVoFakteri({ ...m.hlavicka, id, doklado_id: id }, ex.prijateVsetky);
      const popisZ = `prijatá ${z.invoiceNumber ?? id} (${z.organizationName ?? "?"}, ${z.totalPrice} €)`;
      if (zhoda?.zmazany && zhoda.ako !== "na_kontrolu") {
        s.preskocene++;
        log(`  ${popisZ} je vo Fakteri zmazaná (${zhoda.doklad.id}) — nevraciam`);
        continue;
      }
      if (zhoda?.ako === "na_kontrolu") {
        // Aj zmazaná podobná (iná suma) — nevracať potichu ani nezakladať, rozhodne človek.
        s.preskocene++;
        naKontrolu(
          String(firma.name ?? a.ico),
          popisZ,
          zhoda.zmazany ? { ...zhoda, dovod: `${zhoda.dovod ?? "iná suma"}; podobný doklad je vo Fakteri zmazaný` } : zhoda,
          id,
        );
        continue;
      }
      const pravidlom = najdiPravidlom(ex, m.hlavicka);
      const uz =
        (zhoda ? { id: zhoda.doklad.id, doklado_id: zhoda.doklad.doklado_id ?? null } : undefined) ??
        najdiPrijatu(
          ex,
          m.hlavicka.supplier_ico,
          m.hlavicka.invoice_number,
          m.hlavicka.amount_total,
          m.hlavicka.issue_date,
        ) ?? pravidlom;
      if (uz === pravidlom && pravidlom)
        log(
          `  duplicita: prijatá ${z.invoiceNumber} (${z.organizationName}) už je v evidencii — ${pravidlom.popis}; nezakladám`,
        );
      if (uz) {
        if (!uz.doklado_id) {
          await db
            .from("purchase_invoices")
            .update({ doklado_id: id })
            .eq("id", uz.id)
            .eq("company_id", cid)
            .is("doklado_id", null);
          // Aj v pamäti — ďalší doklad Doklada s tým istým číslom ho už nesmie prevziať.
          uz.doklado_id = id;
          if (zhoda) zhoda.doklad.doklado_id = id;
        }
        else if (uz.doklado_id !== id)
          log(
            `  duplicita v Doklade: prijatá ${z.invoiceNumber} (${z.organizationName}, ${z.totalPrice} €) — ${id} = ${uz.doklado_id}, prenesená raz`,
          );
        if (
          uz.id &&
          a.exportovane.has(id) &&
          (await dozauctuj(db, "purchase_invoices", cid, { id: uz.id }, a.teraz))
        )
          dozauctovane++;
        ex.prijatePodlaDoklado.add(id);
        s.sparovane++;
        continue;
      }
      const customer_id = await partnerId(db, cid, ex, m.partner, "dodavatel", s);
      const subory = await suboryDokladu(db, doklado, cid, id, "purchase-invoices", s);
      const { data: nova, error } = await db
        .from("purchase_invoices")
        .insert({
          ...m.hlavicka,
          company_id: cid,
          customer_id,
          ...subory.hlavny,
          int_poznamka: [m.hlavicka.int_poznamka, subory.dalsie].filter(Boolean).join("\n") || null,
          ...(a.exportovane.has(id) ? { exported_at: a.teraz } : {}),
        })
        .select("id")
        .single();
      if (error || !nova) throw new Error(error?.message ?? "prijatá faktúra sa nezapísala");
      if (k) ex.prijate.set(k, { id: nova.id, doklado_id: id });
      zapamatajPravidlom(ex, { ...m.hlavicka, id: nova.id }, id);
      ex.prijatePodlaCislaSumy.set(
        klucCislaSumy(m.hlavicka.invoice_number, m.hlavicka.amount_total),
        {
          id: nova.id,
          doklado_id: id,
          cislo: m.hlavicka.invoice_number,
        },
      );
      ex.prijatePodlaDoklado.add(id);
      ex.prijateVsetky.push({ ...m.hlavicka, id: nova.id, doklado_id: id });
      s.nove++;
    } catch (e) {
      // Spúšťač v databáze našiel tú istú faktúru — preskočená, nie chyba.
      const dup = rozlozChybuPrijatej((e as Error).message);
      if (dup) {
        s.preskocene++;
        log(
          `  duplicita: prijatá ${z.invoiceNumber ?? id} už je v evidencii — ${dup.popis}; nezaložená`,
        );
        continue;
      }
      s.chyby++;
      log(`  CHYBA prijatá ${id} ${z.invoiceNumber ?? ""}: ${(e as Error).message}`);
    }
  }

  // Bločky.
  for (const z of a.podlaDruhu.get("blocek") ?? []) {
    const id = String(z.documentId);
    try {
      if (ex.blockyPodlaDoklado.has(id)) {
        s.preskocene++;
        if (
          a.exportovane.has(id) &&
          (await dozauctuj(db, "expense_documents", cid, { doklado_id: id }, a.teraz))
        )
          dozauctovane++;
        continue;
      }
      const m = blocek(z, { ...o, exportovany: a.exportovane.has(id) });
      // Bez poradového čísla rozlišuje bločky UID eKasa — inak by dva rovnaké tankovania v jeden deň splynuli.
      const k = klucBlocku(m.supplier_ico, m.document_number ?? m.qr_raw, m.issue_date, m.total_amount);
      // UID eKasy, predajca + deň + suma/číslo, kôš (parovanie.ts) — iná suma už nezaloží druhý bloček.
      const zhoda = najdiBlocekVoFakteri({ ...m, id, doklado_id: id }, ex.blockyVsetky);
      const popisZ = `bloček ${m.supplier_name ?? "?"} ${m.issue_date ?? ""} ${m.total_amount} € (${id})`;
      if (zhoda?.zmazany && zhoda.ako !== "na_kontrolu") {
        s.preskocene++;
        log(`  ${popisZ} je vo Fakteri v koši — nevraciam`);
        continue;
      }
      if (zhoda?.ako === "na_kontrolu") {
        // Aj zmazaná podobná (iná suma) — nevracať potichu ani nezakladať, rozhodne človek.
        s.preskocene++;
        naKontrolu(
          String(firma.name ?? a.ico),
          popisZ,
          zhoda.zmazany ? { ...zhoda, dovod: `${zhoda.dovod ?? "iná suma"}; podobný doklad je vo Fakteri zmazaný` } : zhoda,
          id,
        );
        continue;
      }
      const uz = zhoda
        ? { id: zhoda.doklad.id, doklado_id: zhoda.doklad.doklado_id ?? null }
        : ex.blocky.get(k);
      if (uz) {
        if (!uz.doklado_id) {
          await db
            .from("expense_documents")
            .update({ doklado_id: id })
            .eq("id", uz.id)
            .eq("company_id", cid)
            .is("doklado_id", null);
          uz.doklado_id = id;
          if (zhoda) zhoda.doklad.doklado_id = id;
        }
        else if (uz.doklado_id !== id)
          log(`  duplicita v Doklade: bloček ${id} = ${uz.doklado_id}, prenesený raz`);
        if (
          uz.id &&
          a.exportovane.has(id) &&
          (await dozauctuj(db, "expense_documents", cid, { id: uz.id }, a.teraz))
        )
          dozauctovane++;
        ex.blockyPodlaDoklado.add(id);
        s.sparovane++;
        continue;
      }
      /*
        Doklado poradové číslo eKasa bločku nedáva (len UID „O-…“, ktoré číslom
        nie je) — vezme sa z Finančnej správy podľa UID. Nenájde sa = bez čísla.
      */
      if (!m.document_number && m.qr_raw) {
        let fs = await poradoveCisloZFs(m.qr_raw).catch((e) => ({ ok: false as const, dovod: String(e) }));
        // Pri náraze Finančná správa vráti 739 — raz počkať a skúsiť znova.
        if (!fs.ok && /odpovedala/.test(fs.dovod)) {
          await new Promise((r) => setTimeout(r, 15000));
          fs = await poradoveCisloZFs(m.qr_raw).catch((e) => ({ ok: false as const, dovod: String(e) }));
        }
        if (fs.ok && fs.cislo) m.document_number = fs.cislo;
        else if (!fs.ok) log(`  bloček ${id}: poradové číslo z Finančnej správy nie je (${fs.dovod})`, false);
      }
      const subory = await suboryDokladu(db, doklado, cid, id, "expense-receipts", s);
      m.document_number = await cisloSNulami(m.document_number, m.supplier_ico, subory.obsahHlavneho);
      const { data: novy, error } = await db
        .from("expense_documents")
        .insert({
          ...m,
          company_id: cid,
          ...subory.hlavny,
          int_poznamka: [m.int_poznamka, subory.dalsie].filter(Boolean).join("\n") || null,
          ...(a.exportovane.has(id) ? { exported_at: a.teraz } : {}),
        })
        .select("id")
        .single();
      if (error || !novy) throw new Error(error?.message ?? "bloček sa nezapísal");
      ex.blocky.set(k, { id: novy.id, doklado_id: id });
      ex.blockyPodlaDoklado.add(id);
      ex.blockyVsetky.push({ ...m, id: novy.id, doklado_id: id });
      s.nove++;
    } catch (e) {
      s.chyby++;
      log(`  CHYBA bloček ${id}: ${(e as Error).message}`);
    }
  }
  if (dozauctovane)
    log(`  dozaúčtované (exportované v Doklade, vo Fakteri boli nezaúčtované): ${dozauctovane}`);
}

/* ---------------- nespracované doklady a história ---------------- */

/**
 * Nespracované doklady z Doklada → Nespracované doklady vo Fakteri. Doklado
 * k nim dáva len dodávateľa, sumu a dátum; zvyšok doplní človek (alebo AI
 * tlačidlom vo Fakteri). Súbor ide do koša `nespracovane`.
 */
async function zapisNespracovane(a: {
  db: Db;
  doklado: DokladoKlient;
  ico: string;
  cid: string;
  od: Date;
  doDna: Date;
  s: Suhrn;
}) {
  const { db, doklado, cid, s } = a;
  const zoznam = await doklado.nespracovane({ ico: a.ico, od: a.od, do: a.doDna });
  const { data: uz } = await db
    .from("nespracovane_doklady")
    .select("doklado_id")
    .eq("company_id", cid)
    .not("doklado_id", "is", null);
  const existuju = new Set((uz ?? []).map((r: any) => r.doklado_id));
  let nove = 0;
  /** Nové riadky so súborom — prečíta ich AI ako nahratie (`vytazNespracovany`). */
  const naVytazenie: string[] = [];
  for (const n of zoznam) {
    const id = String(n.documentId);
    if (existuju.has(id)) continue;
    try {
      let prilohy: Awaited<ReturnType<DokladoKlient["prilohyNespracovaneho"]>> = [];
      try {
        prilohy = await doklado.prilohyNespracovaneho(id);
      } catch (e) {
        s.chyby++;
        log(`  prílohy nespracovaného ${id}: ${(e as Error).message}`);
      }
      const subory: { cesta: string; meno: string; mime: string; velkost: number }[] = [];
      /*
        Duplicita (Timotea 16. 12. 2026): ten istý súbor už vo firme je —
        nahratý ručne, spracovaný do Bločkov/prijatých, v iných dokladoch či
        v koši. Taký sa z Doklada nepreberie znova.
      */
      let hashHlavneho: string | null = null;
      let duplicitny = false;
      for (const [i, p] of prilohy.entries()) {
        if (!p.downloadUrl) continue;
        const sub = await stiahni(p.downloadUrl);
        if (!subory.length && !hashHlavneho) {
          const { odtlacokSuboru, najdiRovnakySubor } = await import("../../src/lib/faktero/duplicita-suboru.server");
          hashHlavneho = odtlacokSuboru(sub.bajty);
          const rovnaky: any = await najdiRovnakySubor(db as any, cid, hashHlavneho).catch(() => null);
          if (rovnaky && (rovnaky.duplicita || rovnaky.vKosi)) {
            duplicitny = true;
            log(`  nespracovaný ${id}: rovnaký súbor už vo firme je — nepreberám (${JSON.stringify(rovnaky).slice(0, 160)})`);
            break;
          }
        }
        const meno = p.fileName || `doklad-${i}`;
        const cesta = `${cid}/doklado/${id}/${i}-${menoSuboru(meno, `subor-${i}`)}`;
        await nahraj(db, "nespracovane", cesta, sub.bajty, sub.mime);
        subory.push({ cesta, meno, mime: sub.mime, velkost: sub.bajty.length });
        s.prilohy++;
      }
      if (duplicitny) continue;
      const hlavny = subory[0];
      const poznamka = [
        "Prenesené z Doklada (sekcia Nespracované).",
        n.note ? `Poznámka: ${n.note}` : null,
        n.comment ? `Komentár: ${n.comment}` : null,
        n.createdBy ? `Nahral: ${n.createdBy}` : null,
        subory.length > 1
          ? `Ďalšie súbory: ${subory
              .slice(1)
              .map((x) => x.cesta)
              .join(", ")}`
          : null,
      ]
        .filter(Boolean)
        .join("\n");
      const novyId = crypto.randomUUID();
      const { error } = await db.from("nespracovane_doklady").insert({
        id: novyId,
        company_id: cid,
        doklado_id: id,
        ...(hashHlavneho ? { subor_hash: hashHlavneho } : {}),
        zdroj: "import",
        stav: "vytazene",
        // Bez čítania AI — druh len z názvu súboru („…invoice…“ = prijatá faktúra).
        druh: druhZNazvuSuboru(hlavny?.meno),
        file_path: hlavny?.cesta ?? null,
        file_name: hlavny?.meno ?? null,
        file_mime: hlavny?.mime ?? null,
        file_size: hlavny?.velkost ?? null,
        udaje: {
          dodavatel: { nazov: n.organizationName ?? "" },
          celkom: n.totalPrice ?? null,
          mena: n.currency || "EUR",
          datumDodania: datumZTextu(n.deliveryDate) ?? "",
          poznamka,
        },
        created_at: n.createdAt ?? undefined,
      });
      if (error) throw new Error(error.message);
      if (hlavny) naVytazenie.push(novyId);
      nove++;
    } catch (e) {
      s.chyby++;
      log(`  CHYBA nespracovaný ${id}: ${(e as Error).message}`);
    }
  }
  log(`  nespracované doklady: ${zoznam.length} v Doklade, nových vo Fakteri ${nove}`);
  /*
    Doklado dáva k nespracovanému len dodávateľa, sumu a dátum — bez čítania
    by sa vo Fakteri nerozpoznal druh (bloček / faktúra / …) ani nič ďalšie.
    Doplnia sa len prázdne polia; údaje z Doklada ostanú (2026-11-16).
  */
  if (naVytazenie.length) {
    try {
      const { vytazNespracovanePoRade } = await import("../vytazit-nespracovane");
      const v = await vytazNespracovanePoRade(naVytazenie, 2, (t) => log(t, false));
      log(`  nespracované prečítané AI: ${v.filter((x) => x.ok).length} z ${v.length}`);
    } catch (e) {
      log(
        `  nespracované sa nepodarilo prečítať (${(e as Error).message}) — spusti scripts/vytazit-nespracovane.ts --apply --firma ${cid}`,
      );
    }
  }
}

/**
 * História zmien z Doklada → karta História pri doklade. Autor z Doklada
 * vo Fakteri používateľom byť nemusí, preto je jeho e-mail v názve poľa a
 * `kto` ostáva prázdny. Doklad, ktorý už históriu z Doklada má, sa preskočí.
 */
async function zapisHistoriu(a: {
  db: Db;
  doklado: DokladoKlient;
  cid: string;
  doklady: DokladAleboFaktura[];
  s: Suhrn;
}) {
  const { db, doklado, cid, s } = a;
  const mapa = new Map<string, { agenda: string; id: string }>();
  for (const [tabulka, agenda] of [
    ["invoices", "faktura"],
    ["purchase_invoices", "prijata"],
    ["expense_documents", "doklad"],
  ] as const) {
    const riadky = await vsetko<any>((od, po) =>
      db
        .from(tabulka)
        .select("id, doklado_id")
        .eq("company_id", cid)
        .not("doklado_id", "is", null)
        .order("id")
        .range(od, po),
    );
    for (const r of riadky) mapa.set(r.doklado_id, { agenda, id: r.id });
  }
  const uzMaju = new Set(
    (
      await vsetko<any>((od, po) =>
        db
          .from("historia_dokladov")
          .select("doklad_id")
          .eq("company_id", cid)
          .like("pole", "Doklado%")
          .order("id")
          .range(od, po),
      )
    ).map((r) => r.doklad_id),
  );
  const naCitanie = a.doklady
    .map((d) => String(d.documentId))
    .filter((id) => mapa.has(id) && !uzMaju.has(mapa.get(id)!.id));
  let zaznamov = 0;
  for (let i = 0; i < naCitanie.length; i += 10) {
    const davka = naCitanie.slice(i, i + 10);
    let zmeny: Map<string, any[]>;
    try {
      zmeny = await doklado.zmeny(davka);
    } catch (e) {
      s.chyby++;
      log(`  história ${davka[0]}…: ${(e as Error).message}`);
      continue;
    }
    const riadky: Record<string, unknown>[] = [];
    for (const [docId, zoznam] of zmeny) {
      const ciel = mapa.get(docId);
      if (!ciel) continue;
      for (const z of zoznam) {
        const kto = z.createdBy?.email ? ` (${z.createdBy.email})` : "";
        for (const f of z.changedFields ?? []) {
          riadky.push({
            company_id: cid,
            agenda: ciel.agenda,
            doklad_id: ciel.id,
            pole: `Doklado${kto} · ${f.field ?? "?"}`,
            pred: f.before ?? null,
            po: f.after ?? null,
            kto: null,
            kedy: z.createdAt ?? new Date().toISOString(),
          });
        }
      }
    }
    if (riadky.length) {
      const { error } = await db.from("historia_dokladov").insert(riadky);
      if (error) {
        s.chyby++;
        log(`  história zápis: ${error.message}`);
      } else zaznamov += riadky.length;
    }
  }
  log(`  história zmien: ${naCitanie.length} dokladov prečítaných, ${zaznamov} záznamov`);
}

/** Súbory prijatého dokladu: hlavný do `file_path`, ďalšie vedľa a ich zoznam do poznámky. */
async function suboryDokladu(
  db: Db,
  doklado: DokladoKlient,
  cid: string,
  id: string,
  kos: string,
  s: Suhrn,
) {
  const hlavny: Record<string, unknown> = {};
  const dalsie: { file_path: string; file_mime: string; file_size: number }[] = [];
  let obsahHlavneho: { bajty: Uint8Array; mime: string } | null = null;
  let prilohy: Awaited<ReturnType<DokladoKlient["prilohy"]>> = [];
  try {
    prilohy = await doklado.prilohy(id);
  } catch (e) {
    s.chyby++;
    log(`  prílohy ${id}: ${(e as Error).message}`);
  }
  for (const [i, p] of prilohy.entries()) {
    if (!p.downloadUrl) continue;
    try {
      const sub = await stiahni(p.downloadUrl);
      const cesta = `${cid}/doklado/${id}/${i}-${menoSuboru(p.fileName, `subor-${i}`)}`;
      await nahraj(db, kos, cesta, sub.bajty, sub.mime);
      s.prilohy++;
      if (!obsahHlavneho && (p.fileType !== "secondary" || !prilohy.some((x) => x.fileType !== "secondary")))
        obsahHlavneho = { bajty: sub.bajty, mime: sub.mime };
      if (p.fileType !== "secondary" && !hlavny.file_path) {
        Object.assign(hlavny, {
          file_path: cesta,
          file_mime: sub.mime,
          file_size: sub.bajty.length,
        });
      } else dalsie.push({ file_path: cesta, file_mime: sub.mime, file_size: sub.bajty.length });
    } catch (e) {
      s.chyby++;
      log(`  súbor ${p.fileName} (${id}): ${(e as Error).message}`);
    }
  }
  // Staré bločky majú v Doklade fotku len ako „secondary“ — bez hlavnej je ona súborom dokladu.
  if (!hlavny.file_path && dalsie.length) Object.assign(hlavny, dalsie.shift());
  return {
    hlavny,
    obsahHlavneho,
    dalsie: dalsie.length
      ? `Ďalšie súbory z Doklada (${kos}): ${dalsie.map((d) => d.file_path).join(", ")}`
      : null,
  };
}

main().catch((e) => {
  log(`ZLYHANIE: ${(e as Error).stack ?? e}`);
  process.exit(1);
});

/*
  Nuly na začiatku poradového čísla bločku (Timotea 14. 12.: „03000“ prišlo ako
  „3000“). Doklado aj Finančná správa majú číslo ako číslo a nulu nepoznajú;
  vytlačený tvar vie len čítanie fotky. Pokladnica jedného predajcu tlačí
  číslo vždy v rovnakej šírke, preto sa z fotky prečíta len prvý bloček
  predajcu (IČO) a ďalším sa nuly doplnia do tej istej šírky.
  Čítanie potrebuje alias `@` — prenos spúšťať s JITI_ALIAS; bez neho sa krok
  preskočí a číslo ostane ako doteraz.
*/
const sirkaCislaPredajcu = new Map<string, number>();
let citanieFotkyNejde = false;
async function cisloSNulami(
  cislo: unknown,
  ico: unknown,
  obsah: { bajty: Uint8Array; mime: string } | null,
): Promise<any> {
  const c = String(cislo ?? "").trim();
  if (!/^\d{1,9}$/.test(c)) return cislo;
  const kluc = String(ico ?? "").replace(/\s/g, "");
  if (kluc && sirkaCislaPredajcu.has(kluc)) {
    const sirka = sirkaCislaPredajcu.get(kluc)!;
    return sirka > c.length ? c.padStart(sirka, "0") : c;
  }
  if (!obsah || citanieFotkyNejde || !/^(image\/|application\/pdf)/.test(obsah.mime)) return cislo;
  try {
    const { ocrBlocek } = await import("../../src/lib/faktero/blocek-ocr.server");
    const ocr = await ocrBlocek(`data:${obsah.mime};base64,${Buffer.from(obsah.bajty).toString("base64")}`);
    const z = String(ocr?.document_number ?? "").replace(/\s/g, "");
    const sirka = /^0+\d+$/.test(z) && Number(z) === Number(c) ? z.length : 0;
    if (kluc) sirkaCislaPredajcu.set(kluc, sirka);
    return sirka > c.length ? c.padStart(sirka, "0") : c;
  } catch (e) {
    citanieFotkyNejde = true;
    log(`  čítanie čísla bločku z fotky preskočené (${(e as Error).message}) — spustite prenos s JITI_ALIAS`, false);
    return cislo;
  }
}
