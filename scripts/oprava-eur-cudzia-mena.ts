/*
  Doplní chýbajúci prepočet do domácej meny firmy (`*_eur`) dokladom v cudzej
  mene — audit 20. 12. 2026. Prenos z Doklada `*_eur` nevyplnil (a pri českej
  firme bral kurz len pri mene ≠ EUR, kurz z Doklada je pri nej navyše v
  opačnom zápise), takže výkaz DPH počítal sumu v cudzej mene ako eurá/koruny
  (MaxiTicket F202600011: 23 000 Kč DPH ako 23 000 €).

  Čo robí:
    - prijaté faktúry (`purchase_invoices`) v cudzej mene bez `*_eur`:
      doplní `amount_without_vat_eur`, `vat_amount_eur`; keď kurz na doklade
      chýba / je zástupná 1 / nesedí s oficiálnym o viac ako 3 %, aj
      `exchange_rate` + `exchange_rate_source`,
    - vystavené faktúry (`invoices`) v cudzej mene bez platného kurzu alebo
      z prenosu bez `*_eur`: `exchange_rate`, `exchange_rate_date`,
      `exchange_rate_source`, `subtotal_eur`, `vat_total_eur`, `total_eur`,
    - bločky (`expense_documents`) len VYPÍŠE (nemajú stĺpce `*_eur`; výkaz
      ich prepočíta kurzom bločku), vrátane bločkov českých firiem z Doklada
      s menou EUR (Doklado dáva sumu bločku v domácej mene — pravdepodobne Kč).

  Kurz podľa pravidiel (`kurz-vykazu.ts`): SK kurz ECB zo dňa pred dodaním,
  CZ kurz ČNB platný v deň plnenia — LEN Z PAMÄTE (`exchange_rates`,
  `kurzy_cnb`), nič sa nesťahuje ani neukladá. Kurz uložený na doklade platí,
  keď sedí s oficiálnym (± 3 %).

  NEMENÍ (len vypíše):
    - doklad v uzamknutom období firmy (`locked_until`),
    - doklad odovzdaný do účtovníctva (`exported_at`) — bez `--aj-exportovane`;
      aj s ním sa pri prijatej mení len `*_eur` (kurz hlída zámok Pohody) a
      vystavená odovzdaná sa nemení nikdy (zámok chráni aj `*_eur`),
    - nemeckú firmu (kurz BMF), doklad bez dátumu a bez kurzu v pamäti.

  POUŽITIE (z koreňa repa):
    npx tsx --tsconfig tsconfig.json scripts/oprava-eur-cudzia-mena.ts                # len výpis
    npx tsx --tsconfig tsconfig.json scripts/oprava-eur-cudzia-mena.ts --naostro      # zápis
      --firma <uuid>        len jedna firma
      --aj-exportovane      doplniť `*_eur` aj odovzdaným prijatým faktúram
      --obdobie-od RRRR-MM  súhrn „ide do priznania teraz“ od tohto mesiaca (predvolene 2026-11)
      --json <súbor>        zoznam dokladov aj do JSON
      --env <cesta>         SUPABASE_URL a SUPABASE_SERVICE_ROLE_KEY (predvolene ~/faktero-secrets.env)

  `--naostro` vyžaduje zálohu `public.zaloha_eur_20261221` (SQL v
  ~/.claude/jobs/d7c5304b/tmp/dph-cudzia-mena.md) a zapisuje po jednom
  doklade s poistkou, že `*_eur` je stále prázdne.
*/

import { readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { denKurzu, domacaMena, krajinaKurzu, type KrajinaKurzu, type ZdrojKurzu } from "../src/lib/faktero/kurzy";
import { krajinaDane } from "../src/lib/faktero/vat-rates";
import {
  denKurzuDokladu,
  doDomacej,
  jeCudziaMena,
  ulozenyKurzMozny,
  vyberKurzVykazu,
  type OficialnyKurz,
} from "../src/lib/faktero/kurz-vykazu";

const arg = (n: string) => {
  const i = process.argv.indexOf(n);
  return i > 0 ? process.argv[i + 1] : undefined;
};
const ma = (n: string) => process.argv.includes(n);
/** Koncept a stornovaný doklad do výkazu nepatria — ako `NEPLATNE_STAVY` v dph-vykazy.server.ts. */
const NEPLATNE_STAVY = ["draft", "cancelled"];

function nacitajEnv(cesta: string) {
  try {
    for (const r of readFileSync(cesta, "utf8").split("\n")) {
      const m = r.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (m && !process.env[m[1]!]) process.env[m[1]!] = m[2]!.replace(/^["']|["']$/g, "");
    }
  } catch {
    /* bez súboru stačí prostredie */
  }
}

async function vsetko<T = any>(
  db: SupabaseClient,
  tabulka: string,
  stlpce: string,
  filtre: (q: any) => any = (q) => q,
): Promise<T[]> {
  const von: T[] = [];
  for (let od = 0; ; od += 1000) {
    const { data, error } = await filtre(db.from(tabulka).select(stlpce)).order("id").range(od, od + 999);
    if (error) throw new Error(`${tabulka}: ${error.message}`);
    von.push(...((data ?? []) as T[]));
    if (!data || data.length < 1000) break;
  }
  return von;
}

const rozdielDni = (a: string, b: string) =>
  Math.abs((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

/** Kurz z pamäte (nič nesťahuje): SK ECB k dňu pred dodaním, CZ ČNB k dňu plnenia. */
function hladacKurzov(db: SupabaseClient) {
  const pamat = new Map<string, Promise<OficialnyKurz>>();
  return (mena: string, datum: string, krajina: KrajinaKurzu): Promise<OficialnyKurz> => {
    const k = `${krajina}|${mena}|${datum}`;
    if (!pamat.has(k))
      pamat.set(
        k,
        (async () => {
          const tab = krajina === "CZ" ? "kurzy_cnb" : "exchange_rates";
          const hranica = denKurzu(datum, krajina);
          const { data, error } = await db
            .from(tab)
            .select("den, kurz")
            .eq("mena", mena)
            .lte("den", hranica)
            .order("den", { ascending: false })
            .limit(1);
          if (error) throw new Error(`${tab}: ${error.message}`);
          const r = (data ?? [])[0] as any;
          // Najdlhšia medzera zverejnenia (Veľká noc) je 5 dní — starší kurz by bol iného dňa.
          if (!r || rozdielDni(String(r.den), hranica) > 5) return null;
          return { kurz: Number(r.kurz), den: String(r.den), zdroj: (krajina === "CZ" ? "cnb" : "ecb") as ZdrojKurzu };
        })(),
      );
    return pamat.get(k)!;
  };
}

type Zaznam = {
  tabulka: "purchase_invoices" | "invoices" | "expense_documents";
  id: string;
  firma: string;
  firmaId: string;
  testovacia: boolean;
  krajina: KrajinaKurzu;
  cislo: string;
  stav: string;
  mena: string;
  denDane: string | null;
  obdobie: string | null;
  zaklad: number;
  dan: number;
  kurzPovodny: number | null;
  kurz: number | null;
  denKurzu: string | null;
  povod: string | null;
  zakladDomaca: number | null;
  danDomaca: number | null;
  zmena: Record<string, unknown> | null;
  akcia: "doplni" | "vypis";
  dovod: string;
};

async function main() {
  const naostro = ma("--naostro");
  const ajExportovane = ma("--aj-exportovane");
  const lenFirma = arg("--firma");
  const obdobieOd = arg("--obdobie-od") ?? "2026-11";
  nacitajEnv(arg("--env") ?? `${homedir()}/faktero-secrets.env`);
  const url = process.env.SUPABASE_URL;
  const kluc = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !kluc) throw new Error("Chýba SUPABASE_URL alebo SUPABASE_SERVICE_ROLE_KEY.");
  const db = createClient(url, kluc, { auth: { persistSession: false } });
  const kurzOficialny = hladacKurzov(db);

  const firmy = await vsetko<any>(db, "companies", "id, name, country, locked_until, testovacia_pre", (q) =>
    lenFirma ? q.eq("id", lenFirma) : q,
  );
  const F = new Map(firmy.map((f) => [f.id, f]));
  const filtr = (q: any) => {
    let x = q.not("currency", "is", null);
    if (lenFirma) x = x.eq("company_id", lenFirma);
    return x;
  };
  const [prijate, vystavene, bloky] = await Promise.all([
    vsetko<any>(
      db,
      "purchase_invoices",
      "id, company_id, invoice_number, status, currency, exchange_rate, exchange_rate_source, amount_without_vat, vat_amount, amount_total, amount_without_vat_eur, vat_amount_eur, delivery_date, issue_date, received_date, datum_dph, exported_at, deleted_at, source",
      (q) => filtr(q).is("deleted_at", null),
    ),
    vsetko<any>(
      db,
      "invoices",
      "id, company_id, invoice_number, status, type, currency, exchange_rate, exchange_rate_date, exchange_rate_source, subtotal, vat_total, total, subtotal_eur, vat_total_eur, total_eur, delivery_date, issue_date, datum_dph, exported_at, deleted_at, import_source",
      (q) => filtr(q).is("deleted_at", null),
    ),
    vsetko<any>(
      db,
      "expense_documents",
      "id, company_id, document_number, status, currency, exchange_rate, exchange_rate_source, net_amount, vat_amount, total_amount, issue_date, exported_at, doklado_id, supplier_name",
      filtr,
    ),
  ]);

  const zaznamy: Zaznam[] = [];
  const zaklad = (t: Zaznam["tabulka"], r: any, f: any, krajina: KrajinaKurzu, denDane: string | null): Zaznam => ({
    tabulka: t,
    id: r.id,
    firma: f?.name ?? r.company_id,
    firmaId: r.company_id,
    testovacia: Boolean(f?.testovacia_pre),
    krajina,
    cislo: String(r.invoice_number ?? r.document_number ?? r.supplier_name ?? "?"),
    stav: String(r.status ?? ""),
    mena: String(r.currency).toUpperCase(),
    denDane,
    obdobie: denDane ? denDane.slice(0, 7) : null,
    zaklad: Number(r.amount_without_vat ?? r.subtotal ?? r.net_amount ?? 0),
    dan: Number(r.vat_amount ?? r.vat_total ?? 0),
    kurzPovodny: r.exchange_rate == null ? null : Number(r.exchange_rate),
    kurz: null,
    denKurzu: null,
    povod: null,
    zakladDomaca: null,
    danDomaca: null,
    zmena: null,
    akcia: "vypis",
    dovod: "",
  });

  const spolocne = async (z: Zaznam, r: any, f: any, krajina: KrajinaKurzu, datumKurzu: string | null) => {
    if (krajinaDane(f?.country) === "DE") {
      z.dovod = "nemecká firma (kurz BMF) — ručne";
      return null;
    }
    if (!datumKurzu) {
      z.dovod = "doklad bez dátumu — ručne";
      return null;
    }
    const k = vyberKurzVykazu(r.exchange_rate, await kurzOficialny(z.mena, datumKurzu, krajina), krajina);
    if (!k) {
      z.dovod = `kurz ${z.mena} k ${datumKurzu} nie je v pamäti kurzov — ručne`;
      return null;
    }
    z.kurz = k.kurz;
    z.denKurzu = k.den;
    z.povod = k.povod;
    return k;
  };
  const zamknute = (f: any, den: string | null) => Boolean(f?.locked_until && den && den <= String(f.locked_until));

  for (const p of prijate) {
    const f = F.get(p.company_id);
    if (!f) continue;
    const krajina = krajinaKurzu(f.country);
    if (!jeCudziaMena(p.currency, krajina)) continue;
    // Koncept a stornovaná do výkazu nepatria (NEPLATNE_STAVY v dph-vykazy.server.ts).
    if (NEPLATNE_STAVY.includes(String(p.status))) continue;
    if (p.vat_amount_eur != null || p.amount_without_vat_eur != null) continue;
    // Obdobie odpočtu: neskorší z DUZP a prijatia (`denOdpoctu`), výslovný dátum DPH má prednosť.
    const duzp = String(p.datum_dph || p.delivery_date || p.issue_date || "").slice(0, 10) || null;
    const prijatie = String(p.received_date || "").slice(0, 10) || null;
    const denDane = p.datum_dph ? duzp : [duzp, prijatie].filter(Boolean).sort().pop() ?? null;
    const z = zaklad("purchase_invoices", p, f, krajina, denDane);
    zaznamy.push(z);
    const k = await spolocne(z, p, f, krajina, denKurzuDokladu(p));
    if (!k) continue;
    z.zakladDomaca = doDomacej(p.amount_without_vat, k.zaJednu);
    z.danDomaca = doDomacej(p.vat_amount, k.zaJednu);
    const menitKurz = k.povod === "oficialny";
    z.zmena = {
      amount_without_vat_eur: z.zakladDomaca,
      vat_amount_eur: z.danDomaca,
      ...(menitKurz ? { exchange_rate: k.kurz, exchange_rate_source: k.zdroj } : {}),
    };
    if (zamknute(f, denDane)) z.dovod = `uzamknuté obdobie (do ${f.locked_until})`;
    else if (p.exported_at && !ajExportovane) z.dovod = "odovzdaná do účtovníctva — len s --aj-exportovane";
    else if (p.exported_at && menitKurz)
      z.dovod = `odovzdaná a kurz na doklade (${p.exchange_rate ?? "—"}) nesedí s oficiálnym — vrátiť z Pohody a opraviť ručne`;
    else {
      z.akcia = "doplni";
      z.dovod = menitKurz ? "doplní kurz aj prepočet" : "doplní prepočet kurzom z dokladu";
    }
  }

  for (const v of vystavene) {
    const f = F.get(v.company_id);
    if (!f) continue;
    const krajina = krajinaKurzu(f.country);
    if (!jeCudziaMena(v.currency, krajina)) continue;
    if (NEPLATNE_STAVY.includes(String(v.status))) continue;
    const bezPrepoctu = v.subtotal_eur == null && v.vat_total_eur == null;
    if (ulozenyKurzMozny(v.exchange_rate) && !(v.import_source && bezPrepoctu)) continue;
    const denDane = String(v.datum_dph || v.delivery_date || v.issue_date || "").slice(0, 10) || null;
    const z = zaklad("invoices", v, f, krajina, denDane);
    zaznamy.push(z);
    const k = await spolocne(z, v, f, krajina, denKurzuDokladu(v));
    if (!k) continue;
    z.zakladDomaca = doDomacej(v.subtotal, k.zaJednu);
    z.danDomaca = doDomacej(v.vat_total, k.zaJednu);
    z.zmena = {
      exchange_rate: k.kurz,
      ...(k.povod === "oficialny" ? { exchange_rate_date: k.den, exchange_rate_source: k.zdroj } : {}),
      subtotal_eur: z.zakladDomaca,
      vat_total_eur: z.danDomaca,
      total_eur: doDomacej(v.total, k.zaJednu),
    };
    if (zamknute(f, denDane)) z.dovod = `uzamknuté obdobie (do ${f.locked_until})`;
    else if (!bezPrepoctu)
      z.dovod = "má prepočet (*_eur), ale neplatný kurz — skript prepočet neprepíše; skontrolovať ručne";
    else if (v.exported_at) z.dovod = "odovzdaná do účtovníctva — zámok Pohody chráni kurz aj *_eur; vrátiť z Pohody a opraviť";
    else {
      z.akcia = "doplni";
      z.dovod = "doplní kurz a prepočet";
    }
  }

  for (const d of bloky) {
    if (String(d.status ?? "") === "new") continue;
    const f = F.get(d.company_id);
    if (!f) continue;
    const krajina = krajinaKurzu(f.country);
    if (!jeCudziaMena(d.currency, krajina)) continue;
    const z = zaklad("expense_documents", d, f, krajina, String(d.issue_date ?? "").slice(0, 10) || null);
    if (ulozenyKurzMozny(d.exchange_rate) && d.exchange_rate_source) continue;
    zaznamy.push(z);
    const k = await spolocne(z, d, f, krajina, z.denDane);
    if (k) {
      z.zakladDomaca = doDomacej(d.net_amount, k.zaJednu);
      z.danDomaca = doDomacej(d.vat_amount, k.zaJednu);
    }
    z.dovod =
      krajina === "CZ" && d.doklado_id && z.mena === "EUR"
        ? "bloček českej firmy z Doklada s menou EUR — Doklado dáva sumu v domácej mene, pravdepodobne Kč; skontrolovať a menu opraviť ručne"
        : `bloček bez kurzu — výkaz ho ${k ? "prepočíta kurzom " + k.kurz : "vynechá"}; kurz doplniť ručne (otvoriť a uložiť)`;
  }

  // ── výpis ─────────────────────────────────────────────────────────────
  const fmt = (x: number | null) => (x == null ? "—" : x.toLocaleString("sk-SK", { maximumFractionDigits: 2 }));
  zaznamy.sort((a, b) => (a.firma + a.obdobie + a.cislo).localeCompare(b.firma + b.obdobie + b.cislo));
  console.log(
    ["akcia", "tabuľka", "firma", "obdobie", "číslo", "mena", "základ", "DPH", "kurz pôvodný→nový", "deň kurzu", "základ dom.", "DPH dom.", "dôvod"].join("\t"),
  );
  for (const z of zaznamy) {
    console.log(
      [
        z.akcia === "doplni" ? "DOPLNÍ" : "výpis",
        z.tabulka,
        z.firma + (z.testovacia ? " [test]" : ""),
        z.obdobie ?? "—",
        z.cislo,
        z.mena,
        fmt(z.zaklad),
        fmt(z.dan),
        `${z.kurzPovodny ?? "—"}→${z.kurz ?? "—"}`,
        z.denKurzu ?? (z.povod === "ulozeny" ? "z dokladu" : "—"),
        fmt(z.zakladDomaca),
        fmt(z.danDomaca),
        z.dovod,
      ].join("\t"),
    );
  }

  // Súhrn: firma × obdobie — DPH, ktorú výkaz počítal (suma v cudzej mene), a správna.
  const suhrn = new Map<string, { n: number; doplni: number; danCudzia: number; danDomaca: number; bezKurzu: number }>();
  for (const z of zaznamy) {
    if (z.tabulka === "expense_documents") continue;
    const k = `${z.firma}${z.testovacia ? " [test]" : ""} (${domacaMena(z.krajina)})\t${z.tabulka === "invoices" ? "vystavené" : "prijaté"}\t${z.obdobie ?? "—"}`;
    const s = suhrn.get(k) ?? { n: 0, doplni: 0, danCudzia: 0, danDomaca: 0, bezKurzu: 0 };
    s.n++;
    if (z.akcia === "doplni") s.doplni++;
    s.danCudzia += z.dan;
    if (z.danDomaca == null) s.bezKurzu++;
    else s.danDomaca += z.danDomaca;
    suhrn.set(k, s);
  }
  console.log("\n# SÚHRN firma / druh / obdobie: dokladov, doplní, DPH v cudzej mene (ako ju bral výkaz), DPH v domácej mene, bez kurzu, teraz do priznania");
  for (const [k, s] of [...suhrn.entries()].sort()) {
    const obd = k.split("\t")[2] ?? "";
    console.log(
      `${k}\t${s.n}\t${s.doplni}\t${fmt(s.danCudzia)}\t${fmt(s.danDomaca)}\t${s.bezKurzu}\t${obd >= obdobieOd ? "TERAZ" : "podané/staršie"}`,
    );
  }
  const doplni = zaznamy.filter((z) => z.akcia === "doplni");
  console.log(
    `\nSpolu ${zaznamy.length} dokladov, doplní ${doplni.length} (prijaté ${doplni.filter((z) => z.tabulka === "purchase_invoices").length}, vystavené ${doplni.filter((z) => z.tabulka === "invoices").length}), len výpis ${zaznamy.length - doplni.length}.`,
  );
  const jsonCesta = arg("--json");
  if (jsonCesta) writeFileSync(jsonCesta, JSON.stringify(zaznamy, null, 2));

  if (!naostro) {
    console.log("\nLen výpis — nič sa nezapísalo. Zápis: --naostro (po zálohe).");
    return;
  }

  // ── zápis ─────────────────────────────────────────────────────────────
  const { count, error: chybaZalohy } = await db
    .from("zaloha_eur_20261221" as any)
    .select("id", { count: "exact", head: true });
  if (chybaZalohy || !count) {
    console.error("Záloha public.zaloha_eur_20261221 chýba alebo je prázdna — najprv ju vytvor (SQL v dph-cudzia-mena.md).");
    process.exit(3);
  }
  let ok = 0;
  const chyby: string[] = [];
  for (const z of doplni) {
    /*
      Poistka podľa prečítaných hodnôt: prepočet je stále prázdny a kurz je
      ten istý, aký skript videl (inak sa doklad medzitým zmenil).
    */
    const prazdne = z.tabulka === "purchase_invoices" ? ["vat_amount_eur", "amount_without_vat_eur"] : ["subtotal_eur", "vat_total_eur"];
    let q: any = db.from(z.tabulka).update(z.zmena as any).eq("id", z.id);
    for (const c of prazdne) q = q.is(c, null);
    q = z.kurzPovodny == null ? q.is("exchange_rate", null) : q.eq("exchange_rate", z.kurzPovodny);
    const { data, error } = await q.select("id");
    if (error) chyby.push(`${z.firma} ${z.cislo}: ${error.message}`);
    else if (!data?.length) chyby.push(`${z.firma} ${z.cislo}: medzitým zmenený (prepočet alebo kurz) — preskočené`);
    else ok++;
  }
  console.log(`\nZapísané ${ok} z ${doplni.length}.`);
  for (const c of chyby) console.log("  ! " + c);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
