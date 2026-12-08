/**
 * Zoznamy Finančnej správy SR pre kontrolu partnerov — čistá logika.
 *
 * Zdroje (všetky bez kľúča, denné ZIP s XML na report.financnasprava.sk):
 *   ds_dph_iban — platitelia DPH s číslami účtov na podnikanie (§ 52 ods. 16 DP)
 *   ds_iz_ran   — index daňovej spoľahlivosti (§ 52 ods. 18 DP)
 *   ds_dsdd     — daňoví dlžníci (§ 52 ods. 1 písm. a) DP) — súbor NEMÁ IČO,
 *                 zhoda je len podľa názvu (+ PSČ, keď ho partner má)
 *   ds_dphs     — registrovaní pre DPH (druh registrácie → platiteľ áno/nie)
 *   ds_dphz     — platitelia s dôvodmi na zrušenie registrácie (§ 52 ods. 6)
 *   ds_dphv     — vymazaní platitelia (§ 52 ods. 8)
 * Ten istý obsah ponúka aj API iz.opendata.financnasprava.sk s kľúčom — netreba ho,
 * kým súbory existujú.
 *
 * Import a databáza: `fs-zoznamy.server.ts`, migrácia `*_fs_zoznamy.sql`.
 */
import { datumFs, element, lenCislice, upravIcDph } from "./platitel-dph";

export type KodZoznamu = "ds_dph_iban" | "ds_iz_ran" | "ds_dsdd" | "ds_dphs" | "ds_dphz" | "ds_dphv";

export const ZOZNAMY_FS: {
  kod: KodZoznamu;
  nazov: string;
  paragraf: string;
  licencia: string;
}[] = [
  {
    kod: "ds_dph_iban",
    nazov: "Platitelia DPH s číslami bankových účtov na podnikanie",
    paragraf: "§ 52 ods. 16 daňového poriadku",
    licencia: "CC BY-NC-ND",
  },
  {
    kod: "ds_iz_ran",
    nazov: "Index daňovej spoľahlivosti",
    paragraf: "§ 52 ods. 18 daňového poriadku",
    licencia: "CC0",
  },
  {
    kod: "ds_dsdd",
    nazov: "Daňoví dlžníci",
    paragraf: "§ 52 ods. 1 písm. a) daňového poriadku",
    licencia: "CC0",
  },
  {
    kod: "ds_dphs",
    nazov: "Daňové subjekty registrované pre DPH",
    paragraf: "§ 52 ods. 5 daňového poriadku",
    licencia: "CC0",
  },
  {
    kod: "ds_dphz",
    nazov: "Platitelia, u ktorých nastali dôvody na zrušenie registrácie",
    paragraf: "§ 52 ods. 6 daňového poriadku",
    licencia: "CC0",
  },
  {
    kod: "ds_dphv",
    nazov: "Vymazaní platitelia DPH",
    paragraf: "§ 52 ods. 8 daňového poriadku",
    licencia: "CC0",
  },
];

export const adresaSuboruFs = (kod: KodZoznamu) => `https://report.financnasprava.sk/${kod}.zip`;

/**
 * Stránka FS so zoznamom účtov platiteľov (dá sa v ňom vyhľadať). Účet sa
 * oznamuje tlačivom „Oznámenie o čísle bankového účtu…“ elektronicky cez
 * osobnú internetovú zónu na portáli FS (predvyplnené tlačivo FS posiela do OIZ).
 */
export const ODKAZ_OZNAMENIE_UCTU =
  "https://www.financnasprava.sk/sk/elektronicke-sluzby/verejne-sluzby/zoznamy/zoznam-platitelov-dph-s-cislam";

/**
 * Od kedy sa ručenie za platbu na nezverejnený účet (§ 69 ods. 14 ZDPH) berie do úvahy.
 * Zoznam účtov § 52 ods. 16 DP a s ním spojená domnienka platia od 1. 1. 2022
 * (zákon č. 408/2021 Z. z.). Rozhoduje dátum dodania (inak vystavenia) faktúry.
 */
export const RUCENIE_IBAN_OD = "2022-01-01";

// ── Normalizácia ─────────────────────────────────────────────────────────

/** IBAN bez medzier a veľkými písmenami; prázdny → null. */
export function normalizujIban(v: string | null | undefined): string | null {
  const s = String(v ?? "")
    .replace(/[\s-]+/g, "")
    .toUpperCase();
  return s ? s : null;
}

/** IBAN v čitateľnom tvare po štyroch znakoch. */
export function ibanNaCitanie(v: string | null | undefined): string {
  const s = normalizujIban(v) ?? "";
  return s.replace(/(.{4})/g, "$1 ").trim();
}

/** IČO na 8 číslic (staršie IČO má 6 číslic a dopĺňa sa nulami). Iné → null. */
export function icoNa8(v: string | null | undefined): string | null {
  const s = lenCislice(v);
  if (s.length < 6 || s.length > 8) return null;
  return s.padStart(8, "0");
}

/**
 * DIČ (10 číslic) z DIČ alebo zo slovenského IČ DPH. Zahraničné IČ DPH
 * (CZ…, DE…) slovenské DIČ nie je → null.
 */
export function dicPartnera(
  dic: string | null | undefined,
  icDph: string | null | undefined,
): string | null {
  const ds = String(dic ?? "")
    .trim()
    .toUpperCase();
  const d = lenCislice(ds);
  // „CZ12345678“ v poli DIČ nie je slovenské DIČ.
  if (d.length === 10 && !/^(?!SK)[A-Z]{2}/.test(ds)) return d;
  const ic = upravIcDph(icDph);
  if (/^SK\d{10}$/.test(ic)) return ic.slice(2);
  return null;
}

/**
 * Kľúč názvu pre zhodu so zoznamom dlžníkov (ten IČO nemá): malé písmená,
 * bez diakritiky, úvodzoviek a interpunkcie, právna forma zjednotená
 * („spol. s r. o.“ = „s.r.o.“ = „s. r. o.“).
 */
export function klucNazvu(v: string | null | undefined): string | null {
  let s = String(v ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");
  if (!s) return null;
  s = s
    .replace(/spolocnostsrucenimobmedzenym/g, "sro")
    .replace(/spolsro/g, "sro")
    .replace(/akciovaspolocnost/g, "as")
    .replace(/komanditnaspolocnost/g, "ks")
    .replace(/verejnaobchodnaspolocnost/g, "vos");
  return s.length >= 3 ? s : null;
}

export function pscNorm(v: string | null | undefined): string | null {
  const s = String(v ?? "").replace(/\s+/g, "");
  return s ? s.toUpperCase() : null;
}

// ── Parsovanie položiek XML ──────────────────────────────────────────────

export type IndexSpolahlivosti = "vysoko" | "spolahlivy" | "menej" | "nespolahlivy";

/** Text indexu zo súboru („vysoko spoľahlivý“, „menej spoľahlivý“…) → kód. */
export function indexZTextu(v: string | null | undefined): IndexSpolahlivosti | null {
  const s = String(v ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();
  if (!s) return null;
  if (s.startsWith("vysoko")) return "vysoko";
  if (s.startsWith("menej")) return "menej";
  if (s.startsWith("nespolahliv")) return "nespolahlivy";
  if (s.startsWith("spolahliv")) return "spolahlivy";
  return null;
}

/** Riadok tabuľky `fs_zaznamy` (bez zoznamu a verzie). */
export type RiadokZoznamu = {
  ico: string | null;
  dic: string | null;
  kluc: string | null;
  hodnota: string | null;
  suma: number | null;
  datum: string | null;
  nazov: string | null;
  obec: string | null;
};

const prazdny: RiadokZoznamu = {
  ico: null,
  dic: null,
  kluc: null,
  hodnota: null,
  suma: null,
  datum: null,
  nazov: null,
  obec: null,
};

function sumaFs(v: string | null): number | null {
  if (!v) return null;
  const n = Number(v.replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
}

/** Jedna `<ITEM>` položka → riadok databázy. Nepoužiteľná položka → null. */
export function riadokZoznamu(kod: KodZoznamu, item: string): RiadokZoznamu | null {
  const ico = icoNa8(element(item, "ICO"));
  switch (kod) {
    case "ds_dph_iban": {
      const iban = normalizujIban(element(item, "IBAN"));
      const dic = dicPartnera(null, element(item, "IC_DPH"));
      if (!iban || (!dic && !ico)) return null;
      return { ...prazdny, ico, dic, kluc: iban };
    }
    case "ds_iz_ran": {
      const ids = indexZTextu(element(item, "IDS"));
      const dic = dicPartnera(element(item, "DIC"), null);
      if (!ids || (!dic && !ico)) return null;
      return { ...prazdny, ico, dic, hodnota: ids };
    }
    case "ds_dsdd": {
      const nazov = element(item, "NAZOV_SUBJEKTU");
      const kluc = klucNazvu(nazov);
      if (!kluc) return null;
      return {
        ...prazdny,
        kluc,
        nazov: nazov!.trim(),
        hodnota: pscNorm(element(item, "PSC")),
        suma: sumaFs(element(item, "CIASTKA")),
        obec: element(item, "OBEC"),
      };
    }
    case "ds_dphs": {
      const dic = dicPartnera(null, element(item, "IC_DPH"));
      if (!dic) return null;
      return {
        ...prazdny,
        ico,
        dic,
        hodnota: (element(item, "DRUH_REG_DPH") ?? "").replace(/\s+/g, "") || null,
        datum: datumFs(element(item, "PLAT_DPH_OD")),
      };
    }
    case "ds_dphz": {
      const dic = dicPartnera(null, element(item, "IC_DPH"));
      if (!dic) return null;
      return {
        ...prazdny,
        ico,
        dic,
        hodnota: element(item, "ROK_PORUSENIA"),
        datum: datumFs(element(item, "DAT_ZVEREJNENIA")),
      };
    }
    case "ds_dphv": {
      const dic = dicPartnera(null, element(item, "IC_DPH"));
      if (!dic) return null;
      return { ...prazdny, ico, dic, datum: datumFs(element(item, "DAT_VYMAZU")) };
    }
  }
}

// ── Dotaz a výsledok (RPC fs_partneri) ───────────────────────────────────

export type PartnerNaKontrolu = {
  ico?: string | null;
  dic?: string | null;
  ic_dph?: string | null;
  nazov?: string | null;
  psc?: string | null;
  krajina?: string | null;
};

export type VstupFs = { k: string; ico: string | null; dic: string | null; nazov: string | null; psc: string | null };

/**
 * Partner → vstup do `fs_partneri`. Zahraničný partner (krajina ≠ SK a bez
 * slovenského IČ DPH) sa nekontroluje — zoznamy FS sú o slovenských subjektoch.
 */
export function vstupPartnera(k: string, p: PartnerNaKontrolu): VstupFs | null {
  const krajina = String(p.krajina ?? "").trim().toUpperCase();
  const dic = dicPartnera(p.dic, p.ic_dph);
  const zahranicny = krajina && krajina !== "SK" && krajina !== "SVK" && krajina !== "SLOVENSKO";
  if (zahranicny && !dic) return null;
  const ico = zahranicny ? null : icoNa8(p.ico);
  const nazov = klucNazvu(p.nazov);
  if (!ico && !dic && !nazov) return null;
  return { k, ico, dic, nazov, psc: pscNorm(p.psc) };
}

export type DlznikFs = { nazov: string; suma: number | null; obec: string | null; psc: string | null };

export type InfoPartnera = {
  k: string;
  dph: { druh: string | null; od: string | null; ic_dph: string } | null;
  ucty: string[];
  ids: IndexSpolahlivosti | null;
  dlznik: DlznikFs[] | null;
  zrusenie: { rok: string | null; zverejnene: string | null } | null;
  vymazany: string | null;
};

export type StavZoznamu = {
  datum: string | null;
  riadkov: number | null;
  aktivny: boolean;
  skontrolovane_at: string | null;
  chyba: string | null;
};

export type VysledokFs = {
  zoznamy: Partial<Record<KodZoznamu, StavZoznamu>>;
  partneri: InfoPartnera[];
};

export const PRAZDNY_VYSLEDOK: VysledokFs = { zoznamy: {}, partneri: [] };

/** Druhy registrácie, pri ktorých je subjekt platiteľom (nie § 7 / § 7a). */
const DRUHY_PLATITELA = new Set(["§4", "§4b", "§5", "§4a"]);

export function jePlatitelFs(info: InfoPartnera | null | undefined): boolean {
  const druh = String(info?.dph?.druh ?? "").replace(/\s+/g, "").toLowerCase();
  return [...DRUHY_PLATITELA].some((d) => d.toLowerCase() === druh);
}

export function zoznamAktivny(v: VysledokFs | null | undefined, kod: KodZoznamu): boolean {
  return Boolean(v?.zoznamy?.[kod]?.aktivny);
}

// ── Kontrola účtu dodávateľa (§ 69 ods. 14 ZDPH) ─────────────────────────

export type KontrolaIbanu =
  | { stav: "ok"; iban: string }
  | { stav: "nezverejneny"; iban: string; icDph: string; ucty: string[] }
  | { stav: "bez_uctov"; iban: string; icDph: string };

/**
 * Rozhodnutie o upozornení pri platbe dodávateľovi. `null` = nič nehovoriť:
 *   - odberateľ (naša firma) nie je platiteľ — ručenie sa ho netýka,
 *   - faktúra pred `RUCENIE_IBAN_OD`, bez IBAN-u alebo zoznam ešte nie je načítaný,
 *   - dodávateľ nie je slovenský platiteľ DPH (podľa ds_dphs).
 */
export function kontrolaIbanu(a: {
  info: InfoPartnera | null | undefined;
  vysledok: VysledokFs | null | undefined;
  iban: string | null | undefined;
  datum: string | null | undefined;
  odberatelPlatitel: boolean;
}): KontrolaIbanu | null {
  if (!a.odberatelPlatitel) return null;
  const iban = normalizujIban(a.iban);
  if (!iban || !a.info) return null;
  if (a.datum && a.datum.slice(0, 10) < RUCENIE_IBAN_OD) return null;
  if (!zoznamAktivny(a.vysledok, "ds_dph_iban") || !zoznamAktivny(a.vysledok, "ds_dphs"))
    return null;
  if (!jePlatitelFs(a.info)) return null;
  const icDph = a.info.dph!.ic_dph;
  const ucty = (a.info.ucty ?? []).map((u) => normalizujIban(u)).filter(Boolean) as string[];
  if (!ucty.length) return { stav: "bez_uctov", iban, icDph };
  if (ucty.includes(iban)) return { stav: "ok", iban };
  return { stav: "nezverejneny", iban, icDph, ucty };
}

// ── Rizikový partner ─────────────────────────────────────────────────────

export type RizikoPartnera =
  | { typ: "dlznik"; suma: number | null; nazov: string; lenNazov: boolean }
  | { typ: "index"; index: "menej" | "nespolahlivy" }
  | { typ: "zrusenie"; rok: string | null; zverejnene: string | null; dodavatel: boolean }
  | { typ: "vymazany"; datum: string };

/**
 * Riziká partnera zo zoznamov. `pscPartnera` rozhoduje, či zhoda s dlžníkom
 * je aj podľa adresy, alebo len podľa názvu (dlžníci IČO nemajú).
 */
export function rizikaPartnera(
  info: InfoPartnera | null | undefined,
  o: { dodavatel?: boolean; pscPartnera?: string | null } = {},
): RizikoPartnera[] {
  if (!info) return [];
  const out: RizikoPartnera[] = [];
  if (info.dlznik?.length) {
    const suma = info.dlznik.reduce<number | null>(
      (s, d) => (d.suma == null ? s : (s ?? 0) + Number(d.suma)),
      null,
    );
    out.push({
      typ: "dlznik",
      suma: suma == null ? null : Math.round(suma * 100) / 100,
      nazov: info.dlznik[0].nazov,
      lenNazov: !pscNorm(o.pscPartnera),
    });
  }
  if (info.ids === "menej" || info.ids === "nespolahlivy") out.push({ typ: "index", index: info.ids });
  if (info.zrusenie)
    out.push({
      typ: "zrusenie",
      rok: info.zrusenie.rok,
      zverejnene: info.zrusenie.zverejnene,
      dodavatel: Boolean(o.dodavatel),
    });
  if (!info.dph && info.vymazany) out.push({ typ: "vymazany", datum: info.vymazany });
  return out;
}

/** Najvážnejšie riziko — pre farbu ikonky v zozname. */
export function zavaznostRizik(r: RizikoPartnera[]): "vysoka" | "stredna" | null {
  if (!r.length) return null;
  if (r.some((x) => x.typ === "dlznik" || x.typ === "zrusenie" || (x.typ === "index" && x.index === "nespolahlivy")))
    return "vysoka";
  return "stredna";
}

// ── Vlastná firma (Prehľad) ──────────────────────────────────────────────

export type StavUctuFirmy = { iban: string; zverejneny: boolean };

export type StavFirmyFs = {
  platitel: boolean;
  ucty: StavUctuFirmy[];
  index: IndexSpolahlivosti | null;
  dlznik: DlznikFs[] | null;
  zrusenie: InfoPartnera["zrusenie"];
  zoznamK: string | null;
  nacitane: boolean;
};

/**
 * Stav vlastnej firmy. Účty sa kontrolujú len slovenskému platiteľovi —
 * neplatiteľ do zoznamu § 52 ods. 16 nepatrí.
 */
export function stavFirmyFs(
  info: InfoPartnera | null | undefined,
  vysledok: VysledokFs | null | undefined,
  ibanyFirmy: (string | null | undefined)[],
): StavFirmyFs {
  const platitel = jePlatitelFs(info);
  const zverejnene = new Set((info?.ucty ?? []).map((u) => normalizujIban(u)));
  const ibany = [...new Set(ibanyFirmy.map(normalizujIban).filter(Boolean) as string[])];
  return {
    platitel,
    ucty:
      platitel && zoznamAktivny(vysledok, "ds_dph_iban")
        ? ibany.map((iban) => ({ iban, zverejneny: zverejnene.has(iban) }))
        : [],
    index: info?.ids ?? null,
    dlznik: info?.dlznik?.length ? info.dlznik : null,
    zrusenie: info?.zrusenie ?? null,
    zoznamK: vysledok?.zoznamy?.ds_iz_ran?.datum ?? vysledok?.zoznamy?.ds_dph_iban?.datum ?? null,
    nacitane: zoznamAktivny(vysledok, "ds_iz_ran") || zoznamAktivny(vysledok, "ds_dph_iban"),
  };
}

/** Signály do zvončeka pre vlastnú firmu (kľúč notifikácie musí byť stabilný). */
export function upozorneniaFirmyFs(s: StavFirmyFs): { kluc: string; typ: "ucet" | "dlznik" | "index" | "zrusenie"; iban?: string }[] {
  const out: { kluc: string; typ: "ucet" | "dlznik" | "index" | "zrusenie"; iban?: string }[] = [];
  for (const u of s.ucty)
    if (!u.zverejneny) out.push({ kluc: `fs_ucet:${u.iban}`, typ: "ucet", iban: u.iban });
  if (s.dlznik) out.push({ kluc: "fs_dlznik", typ: "dlznik" });
  if (s.index === "menej" || s.index === "nespolahlivy") out.push({ kluc: `fs_index:${s.index}`, typ: "index" });
  if (s.zrusenie) out.push({ kluc: `fs_zrusenie:${s.zrusenie.zverejnene ?? ""}`, typ: "zrusenie" });
  return out;
}
