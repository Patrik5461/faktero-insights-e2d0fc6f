/**
 * Zoznamy Finančnej správy — stiahnutie, import do `fs_zaznamy` a dotaz.
 *
 * Import ide po zoznamoch: ZIP sa stiahne (s ETagom — nezmenený súbor sa
 * nesťahuje), rozbaľuje sa prúdom po kúskoch a riadky idú do databázy po
 * dávkach s novou verziou. Až keď sú všetky dnu, `fs_import_dokonci` jedným
 * UPDATE prepne aktívnu verziu; staré riadky potom `fs_import_uprac` maže
 * po kúskoch. Dotazy (`fs_partneri`) čítajú len aktívnu verziu.
 *
 * Pamäť: ds_iz_ran má 200 MB XML a ~650 000 položiek — v pamäti nie je nikdy
 * viac než jedna dávka riadkov a rozbalený kúsok XML.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { Unzip, UnzipInflate } from "fflate";
import { datumZoznamu, polozkyXml } from "./platitel-dph";
import {
  adresaSuboruFs,
  PRAZDNY_VYSLEDOK,
  riadokZoznamu,
  type KodZoznamu,
  type RiadokZoznamu,
  type VstupFs,
  type VysledokFs,
} from "./fs-zoznamy";

type Db = SupabaseClient<any>;

/** Poradie behu — malé zoznamy prvé, aby ich nezdržal veľký. */
export const PORADIE_IMPORTU: KodZoznamu[] = [
  "ds_dphz",
  "ds_dsdd",
  "ds_dphv",
  "ds_dph_iban",
  "ds_dphs",
  "ds_iz_ran",
];

const DAVKA = 5000;
/** Riadkov v jednom insert() — pozri komentár pri zápise v importujZoznam. */
const ZAPIS_KUS = 500;
const KUS_ZIP = 256 * 1024;
const CAKANIE_MS = 120_000;

export type SpracovanieZipu = {
  datum: string | null;
  riadkov: number;
};

/**
 * Rozbalí ZIP po kúskoch a riadky posiela do `odosli` po dávkach. Medzi
 * kúskami čaká na odoslanie, takže pamäť drží len jednu dávku.
 */
export async function spracujZip(
  zip: Uint8Array,
  kod: KodZoznamu,
  odosli: (riadky: RiadokZoznamu[]) => Promise<void>,
  davka = DAVKA,
): Promise<SpracovanieZipu> {
  let cakajuce: RiadokZoznamu[] = [];
  let datum: string | null = null;
  let hlavicka = true;
  let zvysok = "";
  let riadkov = 0;
  let chyba: Error | null = null;
  const dekoder = new TextDecoder("utf-8");

  const spracuj = (kus: string) => {
    const buf = zvysok + kus;
    if (hlavicka && buf.length > 200) {
      datum = datumZoznamu(buf.slice(0, 3000));
      hlavicka = false;
    }
    const { polozky, zvysok: z } = polozkyXml(buf);
    zvysok = z;
    for (const p of polozky) {
      const r = riadokZoznamu(kod, p);
      if (r) cakajuce.push(r);
    }
  };

  const uz = new Unzip((subor) => {
    if (!subor.name.toLowerCase().endsWith(".xml")) return;
    subor.ondata = (err, data, posledny) => {
      if (err) {
        chyba = err;
        return;
      }
      spracuj(dekoder.decode(data, { stream: !posledny }));
    };
    subor.start();
  });
  uz.register(UnzipInflate);

  const vyprazdni = async (vsetko: boolean) => {
    while (cakajuce.length >= davka || (vsetko && cakajuce.length)) {
      const kus = cakajuce.slice(0, davka);
      cakajuce = cakajuce.slice(davka);
      await odosli(kus);
      riadkov += kus.length;
    }
  };

  for (let od = 0; od < zip.length; od += KUS_ZIP) {
    const koniec = Math.min(zip.length, od + KUS_ZIP);
    uz.push(zip.subarray(od, koniec), koniec >= zip.length);
    if (chyba) throw chyba;
    await vyprazdni(false);
  }
  if (zip.length === 0) throw new Error(`Zoznam ${kod}: prázdny súbor.`);
  await vyprazdni(true);
  if (!riadkov) throw new Error(`Zoznam ${kod} je prázdny alebo nečitateľný.`);
  return { datum, riadkov };
}

export type VysledokImportu = {
  zoznam: KodZoznamu;
  stav: "nezmeneny" | "importovany" | "odmietnuty" | "chyba";
  riadkov?: number;
  datum?: string | null;
  zdroj: string;
  chyba?: string;
  trvanieMs: number;
};

async function uprac(db: Db, kod: KodZoznamu) {
  for (let i = 0; i < 100; i++) {
    const { data, error } = await db.rpc("fs_import_uprac", { _zoznam: kod, _limit: 50000 });
    if (error) throw new Error(error.message);
    if (!data) return;
  }
}

/** Stiahne a naimportuje jeden zoznam. `vynutit` ignoruje ETag. */
export async function importujZoznam(
  db: Db,
  kod: KodZoznamu,
  o: { vynutit?: boolean; fetchFn?: typeof fetch } = {},
): Promise<VysledokImportu> {
  const zaciatok = Date.now();
  const zdroj = adresaSuboruFs(kod);
  const f = o.fetchFn ?? fetch;
  const { data: stav } = await db
    .from("fs_zoznamy")
    .select("etag, aktivna_verzia")
    .eq("zoznam", kod)
    .maybeSingle();
  const etag = (stav as any)?.aktivna_verzia && !o.vynutit ? ((stav as any)?.etag ?? null) : null;

  let verzia: number | null = null;
  try {
    const r = await f(zdroj, {
      headers: etag ? { "if-none-match": etag } : {},
      signal: AbortSignal.timeout(CAKANIE_MS),
    });
    if (r.status === 304) {
      await db.rpc("fs_import_bez_zmeny", { _zoznam: kod });
      return { zoznam: kod, stav: "nezmeneny", zdroj, trvanieMs: Date.now() - zaciatok };
    }
    if (!r.ok) throw new Error(`FS vrátila ${r.status} pre ${kod}.`);
    const novyEtag = r.headers.get("etag");
    const zip = new Uint8Array(await r.arrayBuffer());

    const { data: v, error: e1 } = await db.rpc("fs_import_zacni", {
      _zoznam: kod,
      _datum: null,
      _etag: novyEtag,
      _zdroj: zdroj,
    });
    if (e1) throw new Error(e1.message);
    verzia = Number(v);

    const { datum, riadkov } = await spracujZip(zip, kod, async (riadky) => {
      // Po menších kusoch: postgrest-js pri insert() skladá zoznam stĺpcov cez
      // reduce+concat, čo je kvadratické — 5 000 riadkov blokovalo server na
      // stovky ms až sekundy (8. 12. web počas importu nereagoval). 500 riadkov
      // ≈ 2 ms; medzi kusmi sa pustia na rad požiadavky návštevníkov.
      for (let i = 0; i < riadky.length; i += ZAPIS_KUS) {
        const { error } = await db
          .from("fs_zaznamy")
          .insert(riadky.slice(i, i + ZAPIS_KUS).map((x) => ({ zoznam: kod, verzia, ...x })));
        if (error) throw new Error(`Zápis ${kod}: ${error.message}`);
        await new Promise((ok) => setImmediate(ok));
      }
    });

    const { data: hotovo, error: e2 } = await db.rpc("fs_import_dokonci", {
      _zoznam: kod,
      _verzia: verzia,
      _riadkov: riadkov,
      _datum: datum,
      _etag: novyEtag,
      _zdroj: zdroj,
    });
    if (e2) throw new Error(e2.message);
    await uprac(db, kod);
    const prepnute = (hotovo as any)?.prepnute !== false;
    return {
      zoznam: kod,
      stav: prepnute ? "importovany" : "odmietnuty",
      riadkov,
      datum,
      zdroj,
      trvanieMs: Date.now() - zaciatok,
    };
  } catch (e) {
    const sprava = String((e as Error)?.message ?? e);
    await db.rpc("fs_import_chyba", { _zoznam: kod, _verzia: verzia ?? 0, _chyba: sprava });
    // Rozrobená verzia nesmie ostať v tabuľke.
    await uprac(db, kod).catch(() => {});
    return { zoznam: kod, stav: "chyba", zdroj, chyba: sprava, trvanieMs: Date.now() - zaciatok };
  }
}

/** Denný beh: všetky zoznamy postupne. Chyba jedného nezastaví ostatné. */
export async function behZoznamovFs(
  db: Db,
  o: { zoznamy?: KodZoznamu[]; vynutit?: boolean } = {},
): Promise<VysledokImportu[]> {
  const out: VysledokImportu[] = [];
  for (const kod of o.zoznamy?.length ? o.zoznamy : PORADIE_IMPORTU) {
    const r = await importujZoznam(db, kod, { vynutit: o.vynutit });
    console.log(
      `[fs-zoznamy] ${kod}: ${r.stav}${r.riadkov ? ` ${r.riadkov} riadkov` : ""}${r.datum ? ` k ${r.datum}` : ""} (${Math.round(r.trvanieMs / 1000)} s, ${r.zdroj})${r.chyba ? ` — ${r.chyba}` : ""}`,
    );
    out.push(r);
  }
  return out;
}

/** Dotaz na partnerov — po 500 (strop funkcie). */
export async function infoPartnerovFs(db: Db, vstupy: VstupFs[]): Promise<VysledokFs> {
  if (!vstupy.length) {
    const { data, error } = await db.rpc("fs_partneri", { _p: [] });
    if (error) throw new Error(error.message);
    return { ...PRAZDNY_VYSLEDOK, zoznamy: (data as any)?.zoznamy ?? {} };
  }
  const out: VysledokFs = { zoznamy: {}, partneri: [] };
  for (let i = 0; i < vstupy.length; i += 500) {
    const { data, error } = await db.rpc("fs_partneri", { _p: vstupy.slice(i, i + 500) });
    if (error) throw new Error(error.message);
    out.zoznamy = (data as any)?.zoznamy ?? out.zoznamy;
    out.partneri.push(...(((data as any)?.partneri ?? []) as VysledokFs["partneri"]));
  }
  return out;
}

/**
 * Stav vlastnej firmy v zoznamoch FS: účty firmy (bankové účty aj IBAN na
 * firme) vs. zverejnené, index, dlžník, dôvody na zrušenie. Slovenská firma
 * len — inej vráti `null`.
 */
export async function stavFirmyFsZDb(db: Db, companyId: string) {
  const { stavFirmyFs, vstupPartnera } = await import("./fs-zoznamy");
  const [{ data: firma }, { data: ucty }] = await Promise.all([
    db
      .from("companies")
      .select("name, country, ico, dic, ic_dph, zip, iban")
      .eq("id", companyId)
      .maybeSingle(),
    db.from("company_bank_accounts").select("iban").eq("company_id", companyId),
  ]);
  const f = firma as any;
  if (!f) return null;
  const krajina = String(f.country ?? "SK").toUpperCase();
  if (krajina && krajina !== "SK") return null;
  const vstup = vstupPartnera("firma", {
    ico: f.ico,
    dic: f.dic,
    ic_dph: f.ic_dph,
    nazov: f.name,
    psc: f.zip,
    krajina: "SK",
  });
  if (!vstup) return null;
  const v = await infoPartnerovFs(db, [vstup]);
  const info = v.partneri[0] ?? null;
  return {
    ...stavFirmyFs(info, v, [f.iban, ...((ucty ?? []) as any[]).map((u) => u.iban)]),
    icDph: info?.dph?.ic_dph ?? null,
    pscFirmy: f.zip ?? null,
  };
}

/**
 * Zvonček: účet firmy nie je zverejnený, firma je dlžník, má horší index
 * alebo dôvody na zrušenie registrácie. Počíta sa z aktuálnych zoznamov —
 * keď sa stav napraví, upozornenie zmizne samo.
 */
export async function notifikacieFsFirmy(db: Db, companyId: string) {
  const s = await stavFirmyFsZDb(db, companyId);
  if (!s || !s.nacitane) return [];
  const { upozorneniaFirmyFs, ibanNaCitanie } = await import("./fs-zoznamy");
  const dnes = new Date().toISOString().slice(0, 10);
  const datum = s.zoznamK ?? dnes;
  return upozorneniaFirmyFs(s).map((u) => {
    const zaklad = { key: u.kluc, to: "/dashboard", date: datum };
    switch (u.typ) {
      case "ucet":
        return {
          ...zaklad,
          severity: "warning" as const,
          title: "Účet {iban} nie je v zozname Finančnej správy",
          detail:
            "Odberatelia, ktorí naň platia, ručia za vašu DPH. Oznámte účet Finančnej správe.",
          params: { iban: ibanNaCitanie(u.iban) },
        };
      case "dlznik":
        return {
          ...zaklad,
          severity: "warning" as const,
          title: "Firma je v zozname daňových dlžníkov",
          detail: "Podľa zoznamu Finančnej správy. Zhoda podľa názvu a PSČ.",
        };
      case "index":
        return {
          ...zaklad,
          severity: "info" as const,
          title:
            s.index === "nespolahlivy"
              ? "Index daňovej spoľahlivosti firmy: nespoľahlivý"
              : "Index daňovej spoľahlivosti firmy: menej spoľahlivý",
          detail: "Podľa zoznamu Finančnej správy.",
        };
      case "zrusenie":
        return {
          ...zaklad,
          severity: "warning" as const,
          title: "Firma je v zozname platiteľov s dôvodmi na zrušenie registrácie DPH",
          detail: "Odberatelia za vašu DPH ručia. Skontrolujte podania DPH.",
        };
    }
  });
}

/**
 * Riadky zoznamu ds_dph_iban pre zadané IBAN-y — komu je účet zverejnený.
 * Len podľa kľúča (najviac 50 IBAN-ov), nikdy celý zoznam. `db` musí vedieť
 * čítať `fs_zaznamy` (service_role) — volá sa až po `overPristup`.
 */
export async function riadkyUctovFs(db: Db, ibany: string[]) {
  const { normalizujIban } = await import("./fs-zoznamy");
  const kluce = [...new Set(ibany.map(normalizujIban).filter(Boolean) as string[])].slice(0, 50);
  const { data: stav } = await db
    .from("fs_zoznamy")
    .select("aktivna_verzia, datum_zoznamu")
    .eq("zoznam", "ds_dph_iban")
    .maybeSingle();
  const verzia = (stav as any)?.aktivna_verzia ?? null;
  if (!verzia) return { nacitane: false, datum: null as string | null, riadky: [] };
  if (!kluce.length) return { nacitane: true, datum: (stav as any)?.datum_zoznamu ?? null, riadky: [] };
  const { data, error } = await db
    .from("fs_zaznamy")
    .select("kluc, ico, dic")
    .eq("zoznam", "ds_dph_iban")
    .eq("verzia", verzia)
    .in("kluc", kluce);
  if (error) throw new Error(error.message);
  return {
    nacitane: true,
    datum: ((stav as any)?.datum_zoznamu ?? null) as string | null,
    riadky: (data ?? []) as { kluc: string | null; ico: string | null; dic: string | null }[],
  };
}
