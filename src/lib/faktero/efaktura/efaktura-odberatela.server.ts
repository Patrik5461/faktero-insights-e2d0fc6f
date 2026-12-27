/**
 * Overenie, či odberatelia prijímajú eFaktúru (Peppol), a zápis výsledku na
 * ich kartu. Server-only.
 *
 * Zdroj: ePošták `POST /peppol/participants/batch` (po 50, s `X-Firm-Id`
 * aktívnej firmy). Keď ePošták nie je k dispozícii alebo účastníka nevie
 * zistiť, slovenské 0245 sa skúsi priamo v SMP (`sml.peppol-smp.sk`).
 * Peppol Directory sa nepoužíva — nie je úplný.
 *
 * Volajúci musí prístup k firme overiť sám (`overPristup` / RLS) — zápis ide
 * cez `supabaseAdmin`.
 */
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { vsetkoAkoData } from "../strankovanie";
import {
  DAVKA_EPOSTAK,
  jeNeplatnePeppolId,
  peppolIdNaOverenie,
  stavZVysledku,
  stavZoSmp,
  trebaOverit,
  zostavDavky,
  type OdberatelNaOverenie,
  type ZistenyStav,
} from "./efaktura-odberatela";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Klient = any;

/** Stĺpce na karte odberateľa, ktoré overenie potrebuje. */
export const STLPCE_OVERENIA =
  "id, company_id, dic, ic_dph, country, typ, peppol_id, efaktura_stav, efaktura_poskytovatel, efaktura_overene_at";

/** Chýbajú stĺpce (migrácia ešte nie je) — vtedy sa ticho nič nerobí. */
export function chybaChybajucichStlpcov(e: unknown): boolean {
  const x = (e ?? {}) as { code?: string; message?: string };
  return (
    x.code === "42703" ||
    x.code === "PGRST204" ||
    /efaktura_stav|efaktura_overene_at|efaktura_poskytovatel|peppol_id/.test(String(x.message ?? ""))
  );
}

/**
 * Slovenské SMP — záloha, keď ePošták neodpovie. Len schéma 0245.
 * Výpadok SMP = „neznamy“, nikdy „nie“.
 */
export async function overVSmp(
  id: string,
  fetchFn: typeof fetch = fetch,
): Promise<ZistenyStav> {
  if (!/^0245:\d{9,10}$/.test(id)) return { stav: "neznamy", poskytovatel: null };
  try {
    const r = await fetchFn(`https://sml.peppol-smp.sk/iso6523-actorid-upis::${id}`, {
      headers: { accept: "application/xml" },
      signal: AbortSignal.timeout(10_000),
    });
    const telo = r.status === 200 ? await r.text() : null;
    return stavZoSmp(r.status, telo);
  } catch {
    return { stav: "neznamy", poskytovatel: null };
  }
}

export type Zavislosti = {
  /** Firmy v ePoštákovi na overenie v poradí (prázdne = len SMP). */
  firmy?: () => Promise<string[]>;
  batch?: (
    ucastnici: { scheme: string; identifier: string }[],
    firmId: string,
    timeoutMs: number,
  ) => Promise<import("./efaktura-odberatela").VysledokUcastnika[]>;
  smp?: (id: string) => Promise<ZistenyStav>;
  /** Hodiny (testy). */
  teraz?: () => number;
};

export type Rezim = {
  /**
   * Volanie z prehliadača/appky (nginx reže po 30 s): požiadavka na ePoštáka
   * najviac 8 s, záloha SMP len pri najviac 5 ID a všetko spolu do ~15 s.
   */
  interaktivne?: boolean;
};

/** Strop ePoštáka na jednu dávku a celkový rozpočet interaktívneho overenia. */
export const LIMITY = {
  batchInteraktivne: 8_000,
  batchNocne: 25_000,
  rozpocetInteraktivne: 15_000,
  smpInteraktivneNajviac: 5,
} as const;

/** 401/403 — táto firma overenie nesmie, má zmysel skúsiť ďalšiu. */
function jeOdmietnutiePristupu(e: unknown): boolean {
  const st = (e as { status?: number })?.status;
  return st === 401 || st === 403;
}

/**
 * Zistí stav pre zoznam Peppol ID. Výsledok podľa id; chýbajúce id = výpadok.
 * `companyId` — overuje sa prednostne pod vlastnou firmou; pri 401/403 sa
 * skúsi ďalšia aktívna firma.
 */
export async function zistiStavy(
  polozky: { id: string; scheme: string; identifier: string }[],
  companyId?: string | null,
  z: Zavislosti = {},
  rezim: Rezim = {},
): Promise<Map<string, ZistenyStav>> {
  const ep = z.firmy && z.batch ? null : await import("./epostak.server");
  const firmyFn = z.firmy ?? (() => ep!.firmyNaOverenieVSieti(companyId));
  const batch = z.batch ?? ep!.overUcastnikovUEPostaka;
  const smp = z.smp ?? ((id: string) => overVSmp(id));
  const hodiny = z.teraz ?? Date.now;
  const koniec = rezim.interaktivne ? hodiny() + LIMITY.rozpocetInteraktivne : Infinity;
  const timeoutBatch = rezim.interaktivne ? LIMITY.batchInteraktivne : LIMITY.batchNocne;
  const vysledok = new Map<string, ZistenyStav>();
  let firmy: string[] = [];
  try {
    firmy = await firmyFn();
  } catch {
    firmy = [];
  }
  let kFirma = 0;
  const smpPovolene = !rezim.interaktivne || polozky.length <= LIMITY.smpInteraktivneNajviac;
  for (let i = 0; i < polozky.length; i += DAVKA_EPOSTAK) {
    const davka = polozky.slice(i, i + DAVKA_EPOSTAK);
    let odpovede: import("./efaktura-odberatela").VysledokUcastnika[] | null = null;
    while (!odpovede && kFirma < firmy.length && hodiny() < koniec) {
      try {
        odpovede = await batch(davka, firmy[kFirma], timeoutBatch);
      } catch (e) {
        if (jeOdmietnutiePristupu(e)) {
          kFirma += 1; // táto firma overenie nesmie — ďalšia
          continue;
        }
        console.warn("[efaktura-odberatela] ePošták batch zlyhal:", (e as Error)?.message);
        break;
      }
    }
    // Záloha cez SMP po menších skupinách; interaktívne len pri pár ID a v rozpočte.
    const naSmp: string[] = [];
    davka.forEach((p, j) => {
      const s = odpovede ? stavZVysledku(odpovede[j]) : { stav: "neznamy" as const, poskytovatel: null };
      vysledok.set(p.id, s);
      if (smpPovolene && s.stav === "neznamy" && p.scheme === "0245") naSmp.push(p.id);
    });
    for (let k = 0; k < naSmp.length && hodiny() < koniec; k += 5) {
      const skupina = naSmp.slice(k, k + 5);
      const zoSmp = await Promise.all(skupina.map((id) => smp(id).catch(() => null)));
      skupina.forEach((id, j) => {
        const s = zoSmp[j];
        if (s && s.stav !== "neznamy") {
          // SMP poskytovateľa nepovie — ak ho vieme z ePoštáka, ponecháme.
          vysledok.set(id, { stav: s.stav, poskytovatel: vysledok.get(id)?.poskytovatel ?? null });
        }
      });
    }
  }
  return vysledok;
}

export type ZapisanyStav = {
  stav: ZistenyStav["stav"];
  poskytovatel: string | null;
  overene_at: string | null;
};

/**
 * Zapíše výsledky na karty odberateľov. „neznamy“ neprepíše známy stav ani
 * dátum — výpadok nemá zmazať, že odberateľ eFaktúru prijíma; neoverený
 * odberateľ dostane „neznamy“ bez dátumu (skúsi sa znova ďalšiu noc).
 * Počet zapísaných je z vrátených riadkov, nie z počtu id.
 */
export async function zapisStavy(
  sb: Klient,
  stavyOdberatelov: Map<string, ZistenyStav>,
  teraz: string = new Date().toISOString(),
): Promise<{ zapisanych: number; chybaStlpcov?: boolean }> {
  const skupiny = new Map<string, { s: ZistenyStav; ids: string[] }>();
  for (const [cid, s] of stavyOdberatelov) {
    const k = `${s.stav}|${s.poskytovatel ?? ""}`;
    const g = skupiny.get(k);
    if (g) g.ids.push(cid);
    else skupiny.set(k, { s, ids: [cid] });
  }
  let zapisanych = 0;
  for (const { s, ids } of skupiny.values()) {
    for (let i = 0; i < ids.length; i += 200) {
      const cast = ids.slice(i, i + 200);
      const q =
        s.stav === "neznamy"
          ? sb
              .from("customers")
              .update({ efaktura_stav: "neznamy" })
              .in("id", cast)
              .is("efaktura_stav", null)
              .select("id")
          : sb
              .from("customers")
              .update({
                efaktura_stav: s.stav,
                efaktura_poskytovatel: s.poskytovatel,
                efaktura_overene_at: teraz,
              })
              .in("id", cast)
              .select("id");
      const { data, error } = await q;
      if (error) {
        if (chybaChybajucichStlpcov(error)) return { zapisanych, chybaStlpcov: true };
        throw error;
      }
      zapisanych += (data ?? []).length;
    }
  }
  return { zapisanych };
}

/**
 * Overí odberateľov (riadky so `STLPCE_OVERENIA`) a zapíše výsledok.
 * Odberateľ s neplatným ručným Peppol ID dostane „chyba“ bez volania von.
 */
export async function overAZapisOdberatelov(
  sb: Klient,
  riadky: OdberatelNaOverenie[],
  companyId?: string | null,
  z: Zavislosti = {},
  rezim: Rezim = {},
): Promise<{
  overenych: number;
  ano: number;
  nie: number;
  neznamy: number;
  chyba: number;
  chybaStlpcov?: boolean;
  stavy: Map<string, ZistenyStav>;
}> {
  const { davky, neplatne } = zostavDavky(riadky);
  const polozky = davky.flat();
  const podlaId = await zistiStavy(polozky, companyId, z, rezim);
  const stavy = new Map<string, ZistenyStav>();
  for (const p of polozky) {
    const s = podlaId.get(p.id) ?? { stav: "neznamy" as const, poskytovatel: null };
    for (const cid of p.odberatelia) stavy.set(cid, s);
  }
  for (const o of neplatne) stavy.set(o.id, { stav: "chyba", poskytovatel: null });
  const z1 = await zapisStavy(sb, stavy);
  const pocty = { ano: 0, nie: 0, neznamy: 0, chyba: 0 };
  for (const s of stavy.values()) pocty[s.stav] += 1;
  return { overenych: stavy.size, ...pocty, chybaStlpcov: z1.chybaStlpcov, stavy };
}

/** Odberatelia na nočné overenie: bez overenia alebo so starým výsledkom. */
export async function odberateliaNaOverenie(
  sb: Klient,
  teraz: Date = new Date(),
): Promise<{ riadky: OdberatelNaOverenie[]; chybaStlpcov?: boolean }> {
  let data: unknown[] = [];
  try {
    ({ data } = await vsetkoAkoData((zac, kon) =>
      sb
        .from("customers")
        .select(STLPCE_OVERENIA)
        .eq("odberatel", true)
        .is("deleted_at", null)
        .order("efaktura_overene_at", { ascending: true, nullsFirst: true })
        .order("id")
        .range(zac, kon),
    ));
  } catch (error) {
    if (chybaChybajucichStlpcov(error)) return { riadky: [], chybaStlpcov: true };
    throw error;
  }
  const riadky = ((data ?? []) as (OdberatelNaOverenie & { efaktura_overene_at?: string | null })[]).filter(
    (r) =>
      (Boolean(peppolIdNaOverenie(r)) || jeNeplatnePeppolId(r)) &&
      trebaOverit(r.efaktura_overene_at, teraz),
  );
  return { riadky };
}

/* ─── Nočný beh (na pozadí, nginx reže spojenie po 30 s) ─────────────────── */

export type StavBehu = {
  bezi: boolean;
  zacaty_at: string | null;
  skonceny_at: string | null;
  naOverenie: number;
  overenych: number;
  ano: number;
  nie: number;
  neznamy: number;
  chyba: number;
  chybaStlpcov?: boolean;
  zastavenyCasom?: boolean;
  chybaBehu?: string | null;
};

let behStav: StavBehu = {
  bezi: false,
  zacaty_at: null,
  skonceny_at: null,
  naOverenie: 0,
  overenych: 0,
  ano: 0,
  nie: 0,
  neznamy: 0,
  chyba: 0,
};

export function stavNocnehoBehu(): StavBehu {
  return { ...behStav };
}

/** Koľko odberateľov sa overí a koľko je na to unikátnych Peppol ID (bez volaní von). */
export async function navrhNocnehoBehu(sb: Klient = supabaseAdmin) {
  const { riadky, chybaStlpcov } = await odberateliaNaOverenie(sb);
  const { davky, neplatne } = zostavDavky(riadky);
  const podlaKrajiny: Record<string, number> = {};
  for (const r of riadky) {
    const k = (r.country ?? "SK").toUpperCase() || "SK";
    podlaKrajiny[k] = (podlaKrajiny[k] ?? 0) + 1;
  }
  return {
    chybaStlpcov: chybaStlpcov ?? false,
    odberatelov: riadky.length,
    unikatnychId: davky.reduce((s, d) => s + d.length, 0),
    davok: davky.length,
    neplatnychRucnych: neplatne.length,
    podlaKrajiny,
  };
}

/**
 * Spustí nočné overenie na pozadí (ak už nebeží). `limit` = najviac
 * odberateľov v tomto behu; `maxMs` = časový strop, zvyšok dorobí ďalší beh.
 */
export function spustiNocnyBeh(v: { limit?: number; maxMs?: number } = {}): {
  spustene: boolean;
  stav: StavBehu;
} {
  if (behStav.bezi) return { spustene: false, stav: stavNocnehoBehu() };
  behStav = {
    bezi: true,
    zacaty_at: new Date().toISOString(),
    skonceny_at: null,
    naOverenie: 0,
    overenych: 0,
    ano: 0,
    nie: 0,
    neznamy: 0,
    chyba: 0,
    chybaBehu: null,
  };
  void (async () => {
    const koniec = Date.now() + (v.maxMs ?? 20 * 60_000);
    try {
      const { riadky, chybaStlpcov } = await odberateliaNaOverenie(supabaseAdmin);
      if (chybaStlpcov) {
        behStav.chybaStlpcov = true;
        return;
      }
      const naRad = v.limit ? riadky.slice(0, v.limit) : riadky;
      behStav.naOverenie = naRad.length;
      // Po dávkach podľa unikátnych Peppol ID; medzi dávkami kontrola času.
      const { davky } = zostavDavky(naRad);
      const neplatne = naRad.filter((r) => jeNeplatnePeppolId(r));
      const poDavkach: OdberatelNaOverenie[][] = davky.map((d) => {
        const ids = new Set(d.flatMap((p) => p.odberatelia));
        return naRad.filter((r) => ids.has(r.id));
      });
      if (neplatne.length) poDavkach.push(neplatne);
      for (const cast of poDavkach) {
        if (Date.now() > koniec) {
          behStav.zastavenyCasom = true;
          break;
        }
        const r = await overAZapisOdberatelov(supabaseAdmin, cast, null);
        if (r.chybaStlpcov) {
          behStav.chybaStlpcov = true;
          break;
        }
        behStav.overenych += r.overenych;
        behStav.ano += r.ano;
        behStav.nie += r.nie;
        behStav.neznamy += r.neznamy;
        behStav.chyba += r.chyba;
      }
    } catch (e) {
      behStav.chybaBehu = (e as Error)?.message ?? String(e);
      console.error("[efaktura-odberatela] nočný beh zlyhal:", behStav.chybaBehu);
    } finally {
      behStav.bezi = false;
      behStav.skonceny_at = new Date().toISOString();
    }
  })();
  return { spustene: true, stav: stavNocnehoBehu() };
}

/* ─── Príjemca konkrétnej faktúry (okno odoslania, appka) ────────────────── */

export type PrijemcaFaktury = {
  test: boolean;
  peppolId: string | null;
  stav: ZistenyStav["stav"] | null;
  poskytovatel: string | null;
};

/**
 * Živé overenie príjemcu faktúry. `sb` je klient s RLS — prístup k firme
 * (oblasť faktúry) overí volajúci. Výsledok sa zapíše aj na kartu
 * odberateľa, keď karta vedie na to isté Peppol ID. V testovacom režime
 * ePoštáka sa nepýta (pieskovisko skutočných odberateľov nepozná).
 */
export async function overPrijemcuFaktury(
  sb: Klient,
  companyId: string,
  invoiceId: string,
): Promise<PrijemcaFaktury> {
  const { data: f } = await sb
    .from("invoices")
    .select("id, company_id, customer_id, customer_dic, customer_ic_dph")
    .eq("id", invoiceId)
    .eq("company_id", companyId)
    .maybeSingle();
  if (!f) throw new Error("Faktúra nepatrí tejto firme.");
  const { jeTestovaciRezim } = await import("./epostak.server");
  if (jeTestovaciRezim()) return { test: true, peppolId: null, stav: null, poskytovatel: null };
  // Ručné Peppol ID rovnako ako pri odoslaní (admin klient, len karta tej istej firmy).
  const { sPeppolIdOdberatela } = await import("./peppol-odberatela.server");
  const sId = (await sPeppolIdOdberatela(f)) as typeof f & { customer_peppol_id?: string | null };
  const { peppolId: zlozId } = await import("./peppol-id");
  // Rovnaké adresovanie ako `sendEfaktura`.
  const peppolId = zlozId({
    zadane: sId.customer_peppol_id,
    dic: f.customer_dic,
    icDph: f.customer_ic_dph,
  });
  if (!peppolId || !/^\d{4}:./.test(peppolId)) {
    return { test: false, peppolId: null, stav: null, poskytovatel: null };
  }
  const i = peppolId.indexOf(":");
  const stavy = await zistiStavy(
    [{ id: peppolId, scheme: peppolId.slice(0, i), identifier: peppolId.slice(i + 1) }],
    companyId,
    {},
    { interaktivne: true },
  );
  const v = stavy.get(peppolId) ?? { stav: "neznamy" as const, poskytovatel: null };
  if (f.customer_id) {
    try {
      const { data: karta } = await sb
        .from("customers")
        .select(STLPCE_OVERENIA)
        .eq("id", f.customer_id)
        .eq("company_id", companyId)
        .maybeSingle();
      // Na kartu len keď vedie na to isté Peppol ID (DIČ sa mohlo odvtedy zmeniť).
      if (karta && peppolIdNaOverenie(karta) === peppolId) {
        await zapisStavy(supabaseAdmin, new Map([[karta.id as string, v]]));
      }
    } catch {
      /* zápis je len doplnok — overenie platí aj bez neho */
    }
  }
  return { test: false, peppolId, stav: v.stav, poskytovatel: v.poskytovatel };
}
