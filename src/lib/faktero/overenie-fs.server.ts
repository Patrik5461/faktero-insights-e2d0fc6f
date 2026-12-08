/**
 * Overenie bločkov vo Finančnej správe — sieť a databáza.
 *
 * Číta len verejné rozhranie FS (`opd/receipt/find`, to isté ako ich aplikácia
 * „Overenie pokladničného dokladu“) a zapisuje len do `expense_fs_overenie`.
 * Doklad sám sa nemení, ani keď s FS nesedí.
 *
 * Šetrnosť k FS (limit je spoločný pre celý server a potrebujú ho najmä
 * používatelia pri skenovaní QR): jeden dotaz naraz, 3 s pauza. Pri 739
 * („priveľa požiadaviek“) sa beh zastaví a čas sa zapíše do `fs_ekasa_limit`;
 * cron aj okamžité overenie potom 15 minút po akomkoľvek 739 (aj zo
 * skenovania QR) nebežia. Ručné „Overiť znova“ sa skúsi vždy.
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

const FS_API = "https://ekasa.financnasprava.sk/mdu/api/v1/opd/receipt/find";
const PAUZA_MS = 3000;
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

/** Uloží výsledok jedného bločku (bločok sa načíta čerstvý, porovnáva sa s aktuálnymi údajmi). */
export async function ulozVysledok(
  sb: any,
  p: PolozkaDavky,
  o: Exclude<OdpovedFs, { druh: "limit" }>,
) {
  const [{ data: b }, { data: pred }] = await Promise.all([
    sb
      .from("expense_documents")
      .select("id, qr_raw, total_amount, vat_amount, issue_date, supplier_ico")
      .eq("id", p.id)
      .maybeSingle(),
    sb.from("expense_fs_overenie").select("uid, pokusy").eq("expense_id", p.id).maybeSingle(),
  ]);
  if (!b) return null; // medzitým zmazaný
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
          const kus = stav.fronta.splice(0, 30);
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
