/**
 * Overenie bločkov vo Finančnej správe — sieť a databáza.
 *
 * Číta len verejné rozhranie FS (`opd/receipt/find`, to isté ako ich aplikácia
 * „Overenie pokladničného dokladu“) a výsledok zapisuje do `expense_fs_overenie`.
 * Doklad sa neprepisuje, ani keď s FS nesedí.
 *
 * Dooverenie: bloček uložený bez údajov z FS (FS bola pri skenovaní
 * nedostupná — 739, timeout) dostane po nájdení vo FS doplnené PRÁZDNE polia
 * (predajca, číslo, dátum, suma, daň, položky) rovnakým mapovaním ako pri
 * skenovaní (`blocek-z-fs.ts`). Bloček odovzdaný do POHODY, zamknutý alebo
 * v uzavretom období sa nemení — zapíše sa len výsledok overenia.
 *
 * Šetrnosť k FS (limit je spoločný pre celý server a potrebujú ho najmä
 * používatelia pri skenovaní QR): jeden dotaz naraz, 5 s pauza. Pri 739
 * („priveľa požiadaviek“) sa beh zastaví a čas sa zapíše do `fs_ekasa_limit`;
 * cron aj okamžité overenie potom `PAUZA_PO_739_MS` (30 min) po akomkoľvek
 * 739 (aj zo skenovania QR) nebežia.
 */
import { mapujFsDoklad } from "./ekasa";
import {
  overDavku,
  riadokVysledku,
  vyhodnotOdpovedFs,
  type OdpovedFs,
  type PolozkaDavky,
} from "./overenie-fs";
import { nedavny739, PAUZA_PO_739_MS, zaznamenaj739 } from "./fs-limit.server";
import { doplnenieZFs, type Doplnenie } from "./blocek-z-fs";

const FS_API = "https://ekasa.financnasprava.sk/mdu/api/v1/opd/receipt/find";
/*
  5 s medzi dotazmi (predtým 3 s) a 10 bločkov z fronty naraz (predtým 30):
  beh na pozadí nech nechá limit FS ľuďom pri skenovaní QR. Bločky uložené
  bez FS idú v dávke prvé (`blocky_na_overenie_fs`), takže sa dooveria aj
  pri menšej dávke.
*/
const PAUZA_MS = 5000;
const KUS_FRONTY = 10;
const BLOKADA_PO_LIMITE_MS = PAUZA_PO_739_MS;
/** Najviac bločkov vo fronte z okamžitého overenia (hromadný import nech dorobí cron). */
const MAX_FRONTA = 300;

/** Spoločný stav procesu — hook aj ručné „Overiť znova“ bežia v tom istom serveri. */
const stav = {
  bezi: false,
  blokovaneDo: 0,
  fronta: [] as string[],
  posledny: null as null | { at: string; overenych: number; limit: boolean; zvysok: number },
};

export function stavOvereniaFs() {
  return {
    bezi: stav.bezi,
    fronta: stav.fronta.length,
    blokovane_do: stav.blokovaneDo > Date.now() ? new Date(stav.blokovaneDo).toISOString() : null,
    posledny: stav.posledny,
  };
}

export function jeBlokovane(): boolean {
  return stav.blokovaneDo > Date.now();
}

/** Jeden dotaz na FS podľa UID. */
export async function dotazFs(uid: string): Promise<OdpovedFs> {
  if (jeBlokovane()) return { druh: "limit" };
  const controller = new AbortController();
  const casovac = setTimeout(() => controller.abort(), 15000);
  try {
    // Bez hlavičiek prehliadača vráti ochrana stránku „Request Rejected“, nie JSON.
    const res = await fetch(FS_API, {
      method: "POST",
      headers: {
        "Content-Type": "application/json;charset=utf-8",
        Accept: "application/json, text/plain, */*",
        Origin: "https://opd.financnasprava.sk",
        Referer: "https://opd.financnasprava.sk/",
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36",
      },
      body: JSON.stringify({ receiptId: uid }),
      signal: controller.signal,
    });
    const json: any = await res.json().catch(() => null);
    const o = vyhodnotOdpovedFs(res.status, json, mapujFsDoklad);
    if (o.druh === "limit") {
      stav.blokovaneDo = Date.now() + BLOKADA_PO_LIMITE_MS;
      await zaznamenaj739();
    }
    // Celý doklad pre dooverenie bločku uloženého bez FS.
    if (o.druh === "najdeny") return { ...o, doklad: mapujFsDoklad(json.receipt) };
    return o;
  } catch (e) {
    return {
      druh: "chyba",
      dovod: (e as Error)?.name === "AbortError" ? "Finančná správa neodpovedala" : "Spojenie zlyhalo",
    };
  } finally {
    clearTimeout(casovac);
  }
}

/** Stĺpce bločku pre porovnanie s FS aj dooverenie. */
const STLPCE_BLOCKU =
  "id, company_id, qr_raw, status, source, exported_at, locked_at, rucne_upravene_at, issue_date, " +
  "document_number, supplier_name, supplier_ico, supplier_dic, supplier_ic_dph, supplier_street, " +
  "supplier_city, supplier_zip, supplier_country, total_amount, net_amount, vat_amount, vat_rate, " +
  "vat_breakdown, items";

/**
 * Čo by dooverenie do bločku doplnilo (bez zápisu) — pre `ulozVysledok` aj
 * jednorazový skript nanečisto. `null` = FS doklad nevydala alebo bloček už
 * neexistuje.
 */
export async function pripravDoplnenie(
  sb: any,
  p: PolozkaDavky,
  o: Exclude<OdpovedFs, { druh: "limit" }>,
): Promise<{ b: any; doplnenie: Doplnenie | null } | null> {
  const { data: b } = await sb.from("expense_documents").select(STLPCE_BLOCKU).eq("id", p.id).maybeSingle();
  if (!b) return null; // medzitým zmazaný
  if (o.druh !== "najdeny" || !o.doklad) return { b, doplnenie: null };
  const { data: firma } = await sb.from("companies").select("locked_until").eq("id", b.company_id).maybeSingle();
  return { b, doplnenie: doplnenieZFs(b, o.doklad, firma?.locked_until ?? null) };
}

/**
 * Uloží výsledok jedného bločku (bloček sa načíta čerstvý, porovnáva sa
 * s aktuálnymi údajmi). Nájdený doklad najprv doplní prázdne polia bločku —
 * porovnanie potom berie doplnené hodnoty. Zlyhaný zápis doplnenia (napr.
 * zámok obdobia, ktorý medzitým pribudol) overenie nezastaví.
 */
export async function ulozVysledok(
  sb: any,
  p: PolozkaDavky,
  o: Exclude<OdpovedFs, { druh: "limit" }>,
) {
  const [pripravene, { data: pred }] = await Promise.all([
    pripravDoplnenie(sb, p, o),
    sb.from("expense_fs_overenie").select("uid, pokusy").eq("expense_id", p.id).maybeSingle(),
  ]);
  if (!pripravene) return null; // medzitým zmazaný
  let b = pripravene.b;
  const zmena = pripravene.doplnenie?.zmena;
  if (zmena) {
    const { error: eD } = await sb
      .from("expense_documents")
      .update(zmena)
      .eq("id", p.id)
      // Poistka: medzi čítaním a zápisom mohol bloček odísť do Pohody.
      .is("exported_at", null);
    if (eD) console.warn(`[overenie-fs] doplnenie bločku ${p.id} z FS zlyhalo:`, eD.message);
    else {
      b = { ...b, ...zmena };
      console.log(`[overenie-fs] bloček ${p.id} doplnený z FS: ${Object.keys(zmena).join(", ")}`);
    }
  }
  const riadok = riadokVysledku(p, o, b, pred ?? null);
  const { error } = await sb.from("expense_fs_overenie").upsert(riadok, { onConflict: "expense_id" });
  if (error) throw new Error(error.message);
  return riadok;
}

async function spusti(sb: any, polozky: PolozkaDavky[]) {
  const r = await overDavku(polozky, {
    dotaz: dotazFs,
    uloz: async (p, o) => {
      await ulozVysledok(sb, p, o);
    },
    pauza: (ms) => new Promise((res) => setTimeout(res, ms)),
    pauzaMs: PAUZA_MS,
  });
  stav.posledny = { at: new Date().toISOString(), ...r };
  if (r.limit) {
    stav.fronta = []; // okamžité overenia dorobí cron
    console.warn(`[overenie-fs] FS obmedzila dotazy (739) — overených ${r.overenych}, zvyšok ${r.zvysok} nabudúce`);
  } else if (r.overenych) console.log(`[overenie-fs] overených ${r.overenych}`);
  return r;
}

/** Bločky s UID na rade (nové, zmenené UID, opakovanie chýb) — RPC len pre service_role. */
async function naRade(sb: any, limit: number, ids?: string[]): Promise<PolozkaDavky[]> {
  const { data, error } = await sb.rpc("blocky_na_overenie_fs", {
    p_limit: limit,
    p_ids: ids && ids.length ? ids : null,
  });
  if (error) throw new Error(error.message);
  return ((data ?? []) as any[]).map((r) => ({ id: r.id, company_id: r.company_id, uid: r.uid }));
}

/**
 * Beh na pozadí: najprv fronta okamžitých overení (z novo vložených bločkov),
 * potom — ak ide o beh cronu — dávka starších. Volajúci nečaká.
 */
export function spustiNaPozadi(sb: any, o: { ids?: string[]; davka?: number }) {
  if (o.ids?.length) {
    const v = new Set(stav.fronta);
    for (const id of o.ids) if (v.size < MAX_FRONTA) v.add(id);
    stav.fronta = [...v];
  }
  if (stav.bezi) return { spustene: false, uz_bezi: true };
  if (jeBlokovane()) return { spustene: false, blokovane: true };
  stav.bezi = true;
  void (async () => {
    try {
      // Nedávny 739 z ktoréhokoľvek volania (skenovanie QR, iný proces) — ustúpiť.
      if (await nedavny739()) {
        stav.fronta = [];
        console.log("[overenie-fs] nedávny 739 z FS — beh preskočený");
        return;
      }
      let davka = o.davka ?? 0;
      // Fronta môže počas dávky cronu narásť (nové bločky) — preto slučka.
      while (!jeBlokovane() && (stav.fronta.length || davka)) {
        if (stav.fronta.length) {
          const kus = stav.fronta.splice(0, KUS_FRONTY);
          const polozky = await naRade(sb, kus.length, kus);
          if (polozky.length && (await spusti(sb, polozky)).limit) return;
          continue;
        }
        const polozky = await naRade(sb, davka);
        davka = 0;
        if (polozky.length) await spusti(sb, polozky);
      }
    } catch (e: any) {
      console.error("[overenie-fs] beh zlyhal:", e?.message ?? e);
    } finally {
      stav.bezi = false;
    }
  })();
  return { spustene: true };
}
