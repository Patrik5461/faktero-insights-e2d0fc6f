/*
  Nahratie prijatej objednávky od odberateľa — čistá logika bez databázy.

  Objednávka príde ako PDF/fotka (číta ju AI) alebo ako vyplnený vzor v Exceli
  či CSV. Z oboch vznikne ten istý `NavrhObjednavky`, ktorý sa potom spáruje
  s adresárom (odberateľ podľa IČO) a s katalógom (položka podľa kódu, potom
  podľa názvu). Výsledok je len návrh — uloží sa ako koncept (`draft`) až po
  potvrdení človekom a ten ho ešte skontroluje vo formulári objednávky.

  Tu nie je nič, čo by siahalo na DPH výkazy ani na Pohodu: objednávka nie je
  daňový doklad a z návrhu nevzniká faktúra.
*/
import { normalizuj, parsujCislo, parsujCsv, vytvorCsv } from "./cennik-import";
import { kodStatu } from "./company-autofill";

// ─── typy ─────────────────────────────────────────────────────────────────────

export type OdberatelNavrhu = {
  name: string | null;
  ico: string | null;
  dic: string | null;
  ic_dph: string | null;
  street: string | null;
  city: string | null;
  zip: string | null;
  country: string | null;
  email: string | null;
};

export type RiadokNavrhu = {
  kod: string | null;
  nazov: string;
  mnozstvo: number;
  jednotka: string | null;
  /** Jednotková cena bez DPH; `null` = v objednávke nebola (doplní cenník). */
  cena: number | null;
  /** Sadzba DPH v %, ak ju objednávka uvádza. */
  dph: number | null;
  poznamka: string | null;
};

export type NavrhObjednavky = {
  odberatel: OdberatelNavrhu | null;
  cislo_objednavky: string | null;
  datum: string | null;
  termin_dodania: string | null;
  mena: string | null;
  poznamka: string | null;
  polozky: RiadokNavrhu[];
};

/** Ako sa položka spárovala s katalógom. */
export type ZhodaPolozky = "kod" | "nazov" | null;

export type SparovanyRiadok = RiadokNavrhu & {
  product_id: string | null;
  stock_item_id: string | null;
  zhoda: ZhodaPolozky;
  /** Odkiaľ je cena: z objednávky, z katalógu (cenník ju ešte môže upraviť), alebo žiadna. */
  zdroj_ceny: "objednavka" | "katalog" | "ziadna";
  /** Upozornenie pre človeka (nespárované, chýba cena…). */
  upozornenie: string | null;
};

export type ProduktKatalogu = {
  id: string;
  name: string;
  code: string | null;
  unit: string | null;
  unit_price: number | string | null;
  vat_rate: number | string | null;
};

export type KartaSkladu = {
  id: string;
  product_id: string | null;
  sku: string | null;
  barcode: string | null;
  archived_at?: string | null;
};

export type KontaktAdresara = {
  id: string;
  name: string;
  ico: string | null;
  ic_dph?: string | null;
  odberatel?: boolean | null;
};

// ─── vzor (Excel/CSV) ─────────────────────────────────────────────────────────

export type PoleVzoru = "kod" | "nazov" | "mnozstvo" | "jednotka" | "cena" | "dph" | "poznamka";

export const STLPCE_VZORU: { pole: PoleVzoru; nazov: string; vzor: string | number }[] = [
  { pole: "kod", nazov: "Kód", vzor: "A-1001" },
  { pole: "nazov", nazov: "Názov", vzor: "Skrutka M8 × 40, pozinkovaná" },
  { pole: "mnozstvo", nazov: "Množstvo", vzor: 100 },
  { pole: "jednotka", nazov: "Jednotka", vzor: "ks" },
  { pole: "cena", nazov: "Cena bez DPH", vzor: 0.35 },
  { pole: "dph", nazov: "DPH %", vzor: 23 },
  { pole: "poznamka", nazov: "Poznámka", vzor: "dodať spolu s maticami" },
];

/** Hlavička a jeden vzorový riadok (pre `aoa_to_sheet` aj CSV). */
export function sablonaVzoru(): (string | number)[][] {
  return [STLPCE_VZORU.map((s) => s.nazov), STLPCE_VZORU.map((s) => s.vzor)];
}

/** Vzor ako CSV pre Excel (UTF-8 s BOM, „;“, desatinná čiarka). */
export function vzorDoCsv(): string {
  const [h, r] = sablonaVzoru();
  return vytvorCsv([h, r.map((v) => (typeof v === "number" ? String(v).replace(".", ",") : v))]);
}

const HLAVICKY_VZORU: [PoleVzoru, RegExp][] = [
  [
    "kod",
    /^(kod|kod polozky|kod produktu|kod tovaru|katalogove cislo|kat\.? ?cislo|objednavacie cislo|obj\.? ?cislo|cislo polozky|sku|ean|code|item ?code|product ?code|artikel ?nr\.?|artikelnummer)$/,
  ],
  [
    "nazov",
    /^(nazov|nazev|nazov polozky|nazev polozky|nazov tovaru|nazov produktu|polozka|tovar|produkt|popis|text|name|description|item|bezeichnung|artikel)$/,
  ],
  ["mnozstvo", /^(mnozstvo|mnozstvi|pocet|ks|qty|quantity|menge|anzahl)$/],
  ["jednotka", /^(jednotka|mj|m\.? ?j\.?|merna jednotka|unit|einheit|me)$/],
  [
    "cena",
    /^(cena|cena bez dph|jednotkova cena|jednotkova cena bez dph|cena\/mj|cena za mj|cena za jednotku|j\.? ?cena|price|unit ?price|preis|einzelpreis|netto ?preis)$/,
  ],
  ["dph", /^(dph|dph ?%|dph \(%\)|sadzba dph|sazba dph|sadzba|vat|vat ?%|vat ?rate|mwst\.?|ust)$/],
  ["poznamka", /^(poznamka|poznamka k polozke|pozn\.?|note|notes|comment|bemerkung)$/],
];

/** Stĺpec → pole podľa hlavičky. Každé pole najviac raz (prvý stĺpec vyhráva). */
export function navrhniMapovanieVzoru(hlavicka: string[]): Record<number, PoleVzoru> {
  const out: Record<number, PoleVzoru> = {};
  const pouzite = new Set<PoleVzoru>();
  hlavicka.forEach((h, i) => {
    const n = normalizuj(String(h ?? "").replace(/^﻿/, "")).replace(/\s*\*$/, "");
    if (!n) return;
    for (const [pole, re] of HLAVICKY_VZORU) {
      if (!pouzite.has(pole) && re.test(n)) {
        out[i] = pole;
        pouzite.add(pole);
        break;
      }
    }
  });
  return out;
}

/** Riadok hlavičky = prvý z prvých 20, v ktorom sa rozpoznali aspoň dva stĺpce. */
export function najdiHlavickuVzoru(riadky: string[][]): number {
  const i = riadky
    .slice(0, 20)
    .findIndex((r) => Object.keys(navrhniMapovanieVzoru(r)).length >= 2);
  return i;
}

export type ChybaVzoru = { riadok: number; chyba: string };

/** Text bunky, prázdny = null. */
const text = (v: unknown): string | null => {
  const s = String(v ?? "").trim();
  return s ? s : null;
};

/**
 * Položky z tabuľky (riadky už rozparsované z CSV alebo Excelu). Riadok bez
 * názvu aj kódu sa preskočí (prázdny alebo súčet pod tabuľkou). Zlé množstvo
 * alebo cena je chyba riadku — radšej to povedať, než si domyslieť nulu.
 */
export function polozkyZTabulky(riadky: string[][]): {
  polozky: RiadokNavrhu[];
  chyby: ChybaVzoru[];
  chybaHlavicky: boolean;
} {
  const h = najdiHlavickuVzoru(riadky);
  if (h < 0) return { polozky: [], chyby: [], chybaHlavicky: true };
  const map = navrhniMapovanieVzoru(riadky[h]!);
  const stlpec = (pole: PoleVzoru) => {
    const e = Object.entries(map).find(([, p]) => p === pole);
    return e ? Number(e[0]) : -1;
  };
  const ix = Object.fromEntries(STLPCE_VZORU.map((s) => [s.pole, stlpec(s.pole)])) as Record<
    PoleVzoru,
    number
  >;
  if (ix.nazov < 0 && ix.kod < 0) return { polozky: [], chyby: [], chybaHlavicky: true };

  const polozky: RiadokNavrhu[] = [];
  const chyby: ChybaVzoru[] = [];
  const bunka = (r: string[], pole: PoleVzoru) => (ix[pole] >= 0 ? r[ix[pole]] : undefined);

  for (let i = h + 1; i < riadky.length; i++) {
    const r = riadky[i] ?? [];
    const kod = text(bunka(r, "kod"));
    const nazov = text(bunka(r, "nazov"));
    if (!kod && !nazov) continue;
    // Vzorový riadok zo šablóny nikto nechce objednať.
    if (kod === STLPCE_VZORU[0].vzor && nazov === STLPCE_VZORU[1].vzor) continue;

    const c = (pole: PoleVzoru) => parsujCislo(bunka(r, pole));
    const mnozstvo = c("mnozstvo");
    const cena = c("cena");
    const dph = c("dph");
    const cisloRiadku = i + 1;
    if (mnozstvo == null || Number.isNaN(mnozstvo) || mnozstvo <= 0) {
      chyby.push({ riadok: cisloRiadku, chyba: "Chýba alebo nesedí množstvo." });
      continue;
    }
    if (cena != null && (Number.isNaN(cena) || cena < 0)) {
      chyby.push({ riadok: cisloRiadku, chyba: "Cena nie je číslo." });
      continue;
    }
    polozky.push({
      kod,
      nazov: nazov ?? kod!,
      mnozstvo,
      jednotka: text(bunka(r, "jednotka")),
      cena: cena ?? null,
      dph: dph != null && !Number.isNaN(dph) && dph >= 0 && dph <= 100 ? dph : null,
      poznamka: text(bunka(r, "poznamka")),
    });
  }
  return { polozky, chyby, chybaHlavicky: false };
}

/**
 * CSV text → riadky. Oddeľovač („;“, „,“ alebo tabulátor) sa zisťuje z prvých
 * riadkov spolu — nad hlavičkou býva nadpis bez oddeľovača („Objednávka č. 5“)
 * a `parsujCsv` by sám pozeral len naň. Zistený sa mu podá cez „sep=“.
 */
export function riadkyZCsv(t: string): string[][] {
  const text = t.replace(/^\uFEFF/, "");
  if (/^sep=.\r?\n/i.test(text)) return parsujCsv(text);
  const pocty: Record<string, number> = { ";": 0, ",": 0, "\t": 0 };
  let vUvodzovkach = false;
  let riadkov = 0;
  for (const ch of text) {
    if (ch === '"') vUvodzovkach = !vUvodzovkach;
    else if (!vUvodzovkach && ch === "\n" && ++riadkov >= 10) break;
    else if (!vUvodzovkach && ch in pocty) pocty[ch] += 1;
  }
  const [sep, pocet] = Object.entries(pocty).sort((a, b) => b[1] - a[1])[0]!;
  return pocet > 0 ? parsujCsv(`sep=${sep}\n${text}`) : parsujCsv(text);
}

// ─── odpoveď AI ───────────────────────────────────────────────────────────────

const DATUM = /^\d{4}-\d{2}-\d{2}$/;
const datum = (v: unknown): string | null => {
  const s = text(v);
  if (!s || !DATUM.test(s)) return null;
  const d = new Date(`${s}T12:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s ? null : s;
};
const cislo = (v: unknown): number | null => {
  const n = parsujCislo(v);
  return n == null || Number.isNaN(n) ? null : n;
};
/** IČO/DIČ len zo znakov, ktoré tam patria. */
const identifikator = (v: unknown): string | null => {
  const s = text(v)?.replace(/[\s.\-/]/g, "").toUpperCase() ?? null;
  return s && /^[A-Z0-9]{2,20}$/.test(s) ? s : null;
};

/**
 * Upratanie odpovede modelu. Nič sa nedopočítava okrem ceny bez DPH, keď
 * objednávka uvádza len cenu s DPH a sadzbu. Riadky bez názvu a množstva
 * sa zahodia.
 */
export function normalizujAiObjednavku(raw: any): NavrhObjednavky {
  const o = raw && typeof raw === "object" ? raw : {};
  const od = o.odberatel && typeof o.odberatel === "object" ? o.odberatel : null;
  const odberatel: OdberatelNavrhu | null = od
    ? {
        name: text(od.nazov ?? od.name),
        ico: identifikator(od.ico),
        dic: identifikator(od.dic),
        ic_dph: identifikator(od.ic_dph),
        street: text(od.ulica ?? od.street),
        city: text(od.mesto ?? od.city),
        zip: text(od.psc ?? od.zip),
        // „Slovensko" → SK; čo sa na kód previesť nedá, ostane prázdne (nie „SL").
        country: kodStatu(od.krajina ?? od.country),
        email: text(od.email)?.toLowerCase() ?? null,
      }
    : null;

  const polozky: RiadokNavrhu[] = [];
  for (const p of Array.isArray(o.polozky) ? o.polozky : []) {
    if (!p || typeof p !== "object") continue;
    const nazov = text(p.nazov);
    const kod = text(p.kod);
    const mnozstvo = cislo(p.mnozstvo);
    if ((!nazov && !kod) || mnozstvo == null || mnozstvo <= 0) continue;
    const dphRaw = cislo(p.dph);
    const dph = dphRaw != null && dphRaw >= 0 && dphRaw <= 100 ? dphRaw : null;
    let cena = cislo(p.cena_bez_dph);
    const sDph = cislo(p.cena_s_dph);
    if (cena == null && sDph != null && dph != null) {
      cena = Math.round((sDph / (1 + dph / 100)) * 10000) / 10000;
    }
    polozky.push({
      kod,
      nazov: nazov ?? kod!,
      mnozstvo,
      jednotka: text(p.jednotka),
      cena: cena != null && cena >= 0 ? cena : null,
      dph,
      poznamka: text(p.poznamka),
    });
  }

  const mena = text(o.mena)?.toUpperCase() ?? null;
  return {
    odberatel: odberatel && (odberatel.name || odberatel.ico) ? odberatel : null,
    cislo_objednavky: text(o.cislo_objednavky),
    datum: datum(o.datum),
    termin_dodania: datum(o.termin_dodania),
    mena: mena && /^[A-Z]{3}$/.test(mena) ? mena : null,
    poznamka: text(o.poznamka),
    polozky,
  };
}

// ─── párovanie ────────────────────────────────────────────────────────────────

/** Kód na porovnanie: bez medzier, pomlčiek a veľkosti písmen („a-1001“ = „A 1001“). */
export const normKod = (s: string | null | undefined) =>
  String(s ?? "")
    .replace(/[\s\-_./]/g, "")
    .toUpperCase();

/** IČO bez medzier a bez úvodných núl (SK 8 číslic, CZ tiež 8 — občas bez nuly). */
export const normIco = (s: string | null | undefined) =>
  String(s ?? "")
    .replace(/\D/g, "")
    .replace(/^0+/, "");

/**
 * Odberateľ z adresára: IČO, potom IČ DPH, potom presný názov (bez diakritiky).
 * Ak má objednávka IČO a v adresári je firma s rovnakým názvom ale iným IČO,
 * je to iná firma — nespáruje sa.
 */
export function sparujOdberatela(
  od: OdberatelNavrhu | null,
  kontakty: KontaktAdresara[],
): { kontakt: KontaktAdresara | null; podla: "ico" | "ic_dph" | "nazov" | null } {
  if (!od) return { kontakt: null, podla: null };
  const ico = normIco(od.ico);
  if (ico) {
    const k = kontakty.find((c) => normIco(c.ico) === ico);
    if (k) return { kontakt: k, podla: "ico" };
  }
  const icDph = normKod(od.ic_dph);
  if (icDph) {
    const k = kontakty.find((c) => normKod(c.ic_dph) === icDph);
    if (k) return { kontakt: k, podla: "ic_dph" };
  }
  const nazov = normalizuj(od.name ?? "");
  if (nazov) {
    const k = kontakty.find(
      (c) => normalizuj(c.name) === nazov && (!ico || !normIco(c.ico)),
    );
    if (k) return { kontakt: k, podla: "nazov" };
  }
  return { kontakt: null, podla: null };
}

/**
 * Položky s katalógom: najprv kód (kód produktu, SKU alebo EAN skladovej
 * karty), potom presný názov bez diakritiky. Dva produkty s tým istým
 * názvom = nejednoznačné, nespáruje sa (radšej upozorniť ako trafiť vedľa).
 * Cena: z objednávky; keď chýba, z katalógu — formulár ju ešte prepočíta
 * cenníkom odberateľa (pozri `doplnCenyZCennika`).
 */
export function sparujPolozky(
  polozky: RiadokNavrhu[],
  produkty: ProduktKatalogu[],
  karty: KartaSkladu[],
): SparovanyRiadok[] {
  const podlaKodu = new Map<string, ProduktKatalogu[]>();
  const pridaj = (k: string, p: ProduktKatalogu) => {
    if (!k) return;
    const a = podlaKodu.get(k) ?? [];
    if (!a.includes(p)) a.push(p);
    podlaKodu.set(k, a);
  };
  const podlaId = new Map(produkty.map((p) => [p.id, p]));
  for (const p of produkty) pridaj(normKod(p.code), p);
  for (const k of karty) {
    const p = k.product_id ? podlaId.get(k.product_id) : undefined;
    if (!p) continue;
    pridaj(normKod(k.sku), p);
    pridaj(normKod(k.barcode), p);
  }
  const podlaNazvu = new Map<string, ProduktKatalogu[]>();
  for (const p of produkty) {
    const n = normalizuj(p.name);
    if (!n) continue;
    podlaNazvu.set(n, [...(podlaNazvu.get(n) ?? []), p]);
  }
  /* Aktívna karta má prednosť pred archivovanou. */
  const kartaProduktu = new Map<string, KartaSkladu>();
  for (const k of karty) {
    if (!k.product_id) continue;
    const doteraz = kartaProduktu.get(k.product_id);
    if (!doteraz || (doteraz.archived_at && !k.archived_at)) kartaProduktu.set(k.product_id, k);
  }

  return polozky.map((r) => {
    let produkt: ProduktKatalogu | null = null;
    let zhoda: ZhodaPolozky = null;
    let upozornenie: string | null = null;
    const kod = normKod(r.kod);
    if (kod) {
      const a = podlaKodu.get(kod) ?? [];
      if (a.length === 1) {
        produkt = a[0]!;
        zhoda = "kod";
      } else if (a.length > 1) upozornenie = "Kód má v katalógu viac produktov — vyberte ručne.";
    }
    if (!produkt) {
      const a = podlaNazvu.get(normalizuj(r.nazov)) ?? [];
      if (a.length === 1) {
        produkt = a[0]!;
        zhoda = "nazov";
      } else if (a.length > 1 && !upozornenie)
        upozornenie = "Názov má v katalógu viac produktov — vyberte ručne.";
    }
    if (!produkt && !upozornenie) upozornenie = "Nespárované s katalógom — ostane ako text.";

    let cena = r.cena;
    let zdroj_ceny: SparovanyRiadok["zdroj_ceny"] = "objednavka";
    if (cena == null) {
      if (produkt) {
        cena = Number(produkt.unit_price ?? 0) || 0;
        zdroj_ceny = "katalog";
      } else {
        cena = null;
        zdroj_ceny = "ziadna";
      }
    }
    const karta = produkt ? kartaProduktu.get(produkt.id) : undefined;
    return {
      ...r,
      // Spárovaná položka nesie názov z katalógu, nech sa na faktúre nemnožia varianty.
      nazov: produkt ? produkt.name : r.nazov,
      jednotka: r.jednotka ?? produkt?.unit ?? null,
      dph: r.dph ?? (produkt?.vat_rate != null ? Number(produkt.vat_rate) : null),
      cena,
      product_id: produkt?.id ?? null,
      stock_item_id: karta?.id ?? null,
      zhoda,
      zdroj_ceny,
      upozornenie,
    };
  });
}

/**
 * Cena z cenníka odberateľa (dohodnutá, skupina, zľava, akcia) pre položky,
 * ktorých cena prišla z katalógu. Cenu uvedenú v objednávke nemení — tú
 * odberateľ napísal a s ňou sa má človek najprv vyrovnať.
 * `cenaPodla` je `cenaZPodkladov` s podkladmi z `getPriceContext`.
 */
export function doplnCenyZCennika(
  riadky: SparovanyRiadok[],
  produkty: ProduktKatalogu[],
  cenaPodla: (produkt: { id: string; unit_price: number }, mnozstvo: number) => number,
): SparovanyRiadok[] {
  const podlaId = new Map(produkty.map((p) => [p.id, p]));
  return riadky.map((r) => {
    if (r.zdroj_ceny !== "katalog" || !r.product_id) return r;
    const p = podlaId.get(r.product_id);
    if (!p) return r;
    return { ...r, cena: cenaPodla({ id: p.id, unit_price: Number(p.unit_price ?? 0) }, r.mnozstvo) };
  });
}

// ─── na uloženie ──────────────────────────────────────────────────────────────

/**
 * Sadzba DPH riadku: z objednávky alebo katalógu, ale len zákonná sadzba
 * firmy — inak základná. Neplatiteľ má vždy 0.
 */
export function sadzbaRiadku(dph: number | null, sadzby: number[], zakladna: number): number {
  if (dph != null && sadzby.some((s) => Math.abs(s - dph) < 0.001)) return dph;
  return zakladna;
}

/** Popis položky: nespárovaný kód (aby sa nestratil) a poznámka z objednávky. */
export function popisRiadku(r: SparovanyRiadok): string | null {
  const casti: string[] = [];
  if (r.kod && !r.product_id) casti.push(`Kód: ${r.kod}`);
  if (r.poznamka) casti.push(r.poznamka);
  return casti.length ? casti.join(" · ") : null;
}

export type PolozkaNaUlozenie = {
  product_id: string | null;
  stock_item_id: string | null;
  name: string;
  description: string | null;
  quantity: number;
  unit: string;
  unit_price: number;
  vat_rate: number;
};

/**
 * Dáta pre `saveSalesOrder` (koncept). Termín dodania skôr ako dátum
 * objednávky server odmietne — taký sa radšej vynechá a povie sa to.
 */
export function navrhNaUlozenie(
  n: {
    datum: string | null;
    termin_dodania: string | null;
    cislo_objednavky: string | null;
    poznamka: string | null;
    mena: string | null;
  },
  riadky: SparovanyRiadok[],
  dph: { sadzby: number[]; zakladna: number },
  dnes: string,
): {
  order_date: string;
  requested_date: string | null;
  customer_order_number: string | null;
  note: string | null;
  currency: string | null;
  polozky: PolozkaNaUlozenie[];
} {
  const order_date = n.datum ?? dnes;
  const requested_date =
    n.termin_dodania && n.termin_dodania >= order_date ? n.termin_dodania : null;
  return {
    order_date,
    requested_date,
    customer_order_number: n.cislo_objednavky,
    note: n.poznamka,
    currency: n.mena,
    polozky: riadky.map((r) => ({
      product_id: r.product_id,
      stock_item_id: r.stock_item_id,
      name: r.nazov.slice(0, 500),
      description: popisRiadku(r),
      quantity: r.mnozstvo,
      unit: (r.jednotka ?? "ks").slice(0, 20),
      unit_price: r.cena ?? 0,
      vat_rate: sadzbaRiadku(r.dph, dph.sadzby, dph.zakladna),
    })),
  };
}

// ─── súbor ────────────────────────────────────────────────────────────────────

/** 15 MB ako pri prílohách (`MAX_PRILOHA`). */
export const MAX_SUBOR_OBJEDNAVKY = 15_000_000;

export type DruhSuboru = "ai" | "tabulka" | null;

/** Čo sa so súborom dá urobiť: PDF/fotku prečíta AI, Excel/CSV sa číta ako vzor. */
export function druhSuboru(nazov: string, mime: string): DruhSuboru {
  const p = nazov.toLowerCase().split(".").pop() ?? "";
  const m = (mime || "").toLowerCase();
  if (["pdf", "png", "jpg", "jpeg", "webp", "heic"].includes(p)) return "ai";
  if (/^(application\/pdf|image\/(png|jpe?g|webp|heic))$/.test(m)) return "ai";
  if (["xlsx", "xls", "ods", "csv", "txt", "tsv"].includes(p)) return "tabulka";
  return null;
}

/** MIME pre AI podľa prípony — prehliadač pri .heic posiela octet-stream. */
export function mimePreAi(nazov: string, mime: string): string {
  const m = (mime || "").toLowerCase().split(";")[0]!.trim();
  if (/^(application\/pdf|image\/(png|jpeg|webp|heic))$/.test(m)) return m;
  const p = nazov.toLowerCase().split(".").pop() ?? "";
  return (
    { pdf: "application/pdf", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", heic: "image/heic" } as Record<string, string>
  )[p] ?? "application/pdf";
}
