/**
 * Spätná registrácia za platiteľa DPH — prehľad dokladov na nápravu.
 *
 * Firma sa stala platiteľom so spätnou účinnosťou (`companies.vat_payer_od`
 * v minulosti). Doklady s DUZP od toho dňa vznikli ešte v režime neplatiteľa:
 *  - vydané faktúry bez DPH treba opraviť (opravný doklad / oprava faktúry),
 *  - z prijatých faktúr a bločkov s DPH sa odpočet neuplatnil (neplatiteľ ho
 *    nemal) — teraz sa uplatniť dá.
 * Nič sa nemení samo; prehľad len ukáže, čo treba urobiť (Patrik + Tony 18. 12. 2026).
 *
 * Rozhodujúci deň dokladu je DUZP, inak dátum vystavenia (`denPlatitelstva`).
 */
import { denPlatitelstva } from "./dph-rezim";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Riadok = Record<string, any>;

export type DokladNapravy = {
  id: string;
  druh: "vystavena" | "prijata" | "blocek";
  cislo: string;
  partner: string | null;
  den: string;
  mena: string;
  zaklad: number;
  dph: number;
};

export type SucetNapravy = { pocet: number; zaklad: number; dph: number; mena: string };

export type PrehladSpatnejRegistracie = {
  /** Vydané faktúry s DUZP ≥ „platiteľ od“ bez DPH — treba opraviť. */
  naOpravu: DokladNapravy[];
  /** Prijaté faktúry a bločky s DPH, z ktorých sa neodpočítalo. */
  naOdpocet: DokladNapravy[];
  /** Súčty po menách (sumy v rôznych menách sa nesčítavajú). */
  suctyOpravy: SucetNapravy[];
  suctyOdpoctu: SucetNapravy[];
};

const r2 = (n: number) => Math.round(n * 100) / 100;
const cislo = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const NEPLATNE = new Set(["draft", "cancelled"]);
/** Vydané typy, ktoré sú daňovým dokladom (zálohová faktúra ním nie je). */
const TYPY_VYDANYCH = new Set(["regular", "credit_note", "debit_note", "advance_payment"]);
/** Prijaté typy s DPH na odpočet (`TYPY_PRIJATYCH_S_DPH`). */
const TYPY_PRIJATYCH = new Set(["regular", "advance_payment"]);

/** Je deň dokladu v období spätnej registrácie (od „platiteľ od“ do dnešného dňa)? */
function vObdobi(den: string | null, od: string, dnes: string): den is string {
  return Boolean(den && den >= od && den <= dnes);
}

function sucty(zoznam: DokladNapravy[]): SucetNapravy[] {
  const m = new Map<string, SucetNapravy>();
  for (const d of zoznam) {
    const s = m.get(d.mena) ?? { pocet: 0, zaklad: 0, dph: 0, mena: d.mena };
    s.pocet += 1;
    s.zaklad = r2(s.zaklad + d.zaklad);
    s.dph = r2(s.dph + d.dph);
    m.set(d.mena, s);
  }
  return [...m.values()];
}

/**
 * Výber dokladov na nápravu — čistá logika (testy, obrazovka).
 *
 * @param od    `vat_payer_od` (RRRR-MM-DD)
 * @param dnes  dnešný deň — doklady s DUZP v budúcnosti sa nepočítajú
 * @param mena  domáca mena firmy (doklad bez meny)
 */
export function prehladSpatnejRegistracie(
  od: string,
  dnes: string,
  doklady: { vystavene: Riadok[]; prijate: Riadok[]; blocky: Riadok[] },
  mena = "EUR",
): PrehladSpatnejRegistracie {
  const naOpravu: DokladNapravy[] = [];
  const naOdpocet: DokladNapravy[] = [];

  for (const f of doklady.vystavene) {
    if (f.deleted_at || NEPLATNE.has(String(f.status))) continue;
    if (!TYPY_VYDANYCH.has(String(f.type ?? "regular"))) continue;
    const den = denPlatitelstva(f);
    if (!vObdobi(den, od, dnes)) continue;
    // Faktúra už DPH nesie — v poriadku.
    if (Math.abs(cislo(f.vat_total)) >= 0.005) continue;
    // Prenesenie (tuzemské, do EÚ, vývoz) a OSS sú bez tuzemskej DPH aj u platiteľa.
    if (f.reverse_charge || f.oss) continue;
    // Prázdna faktúra (nulový základ) opravu nepotrebuje.
    if (Math.abs(cislo(f.subtotal)) < 0.005) continue;
    naOpravu.push({
      id: String(f.id),
      druh: "vystavena",
      cislo: String(f.invoice_number ?? ""),
      partner: f.customer_name ?? null,
      den,
      mena: String(f.currency || mena).toUpperCase(),
      zaklad: r2(cislo(f.subtotal)),
      dph: 0,
    });
  }

  for (const p of doklady.prijate) {
    if (p.deleted_at || NEPLATNE.has(String(p.status))) continue;
    if (!TYPY_PRIJATYCH.has(String(p.type ?? "regular"))) continue;
    const den = denPlatitelstva(p);
    if (!vObdobi(den, od, dnes)) continue;
    const dph = cislo(p.vat_amount);
    if (Math.abs(dph) < 0.005) continue;
    // Odpočet je už uplatnený.
    if (p.odpocet !== false) continue;
    // Samozdanenie (prenesenie) — daň a odpočet ide iným riadkom, nie odpočtom neplatiteľa.
    if (p.reverse_charge || p.dph_rezim === "samozdanenie" || p.dph_rezim === "nadobudnutie") continue;
    naOdpocet.push({
      id: String(p.id),
      druh: "prijata",
      cislo: String(p.invoice_number ?? ""),
      partner: p.supplier_name ?? null,
      den,
      mena: String(p.currency || mena).toUpperCase(),
      zaklad: r2(cislo(p.amount_without_vat)),
      dph: r2(dph),
    });
  }

  for (const b of doklady.blocky) {
    if (b.deleted_at) continue;
    // Nespracovaný bloček ešte nikto neskontroloval — príde na rad po spracovaní.
    if (b.status === "new") continue;
    const den = denPlatitelstva(b);
    if (!vObdobi(den, od, dnes)) continue;
    const dph = cislo(b.vat_amount);
    if (Math.abs(dph) < 0.005) continue;
    if (b.odpocet !== false) continue;
    naOdpocet.push({
      id: String(b.id),
      druh: "blocek",
      cislo: String(b.document_number ?? ""),
      partner: b.supplier_name ?? null,
      den,
      mena: String(b.currency || mena).toUpperCase(),
      zaklad: r2(cislo(b.net_amount)),
      dph: r2(dph),
    });
  }

  const podlaDna = (a: DokladNapravy, b: DokladNapravy) => a.den.localeCompare(b.den) || a.cislo.localeCompare(b.cislo);
  naOpravu.sort(podlaDna);
  naOdpocet.sort(podlaDna);
  return { naOpravu, naOdpocet, suctyOpravy: sucty(naOpravu), suctyOdpoctu: sucty(naOdpocet) };
}

/** Má sa panel ukázať? Platiteľ s „platiteľ od“ v minulosti (alebo dnes). */
export function ukazatPanelSpatnejRegistracie(
  firma: { vat_payer?: boolean | null; vat_payer_od?: string | null } | null | undefined,
  dnes: string,
): boolean {
  const od = String(firma?.vat_payer_od ?? "").slice(0, 10);
  return Boolean(firma?.vat_payer) && /^\d{4}-\d{2}-\d{2}$/.test(od) && od <= dnes;
}
