/**
 * Objednávka u dodávateľa → prijatá faktúra → sklad. Čistá logika (testy
 * v `prijata-z-objednavky.test.ts`), server ju len kŕmi dátami.
 *
 * Väzba faktúry na objednávku je **na položke** (`items[].purchase_order_id`
 * a `purchase_order_item_id`) a navyše v hlavičke (`purchase_order_id`).
 * Položková väzba je tá podstatná — jedna faktúra môže vyúčtovať len časť
 * objednávky a tá istá položka objednávky môže prísť na dvoch faktúrach.
 *
 * **Ochrana proti dvojitému naskladneniu.** Tovar z objednávky mohol prísť
 * na sklad príjemkou z objednávky („Prijať na sklad“, `received_quantity`)
 * skôr, než prišla faktúra. Faktúra preto naskladní len to, čo príjemka
 * ešte nepokryla:
 *
 *   pokryté príjemkou = clamp(prijaté − fakturované inými faktúrami, 0, na faktúre)
 *   naskladniť        = na faktúre − pokryté
 *
 * Fakturované inými = množstvo tej istej položky objednávky na iných platných
 * prijatých faktúrach (nie koncept, nie zrušená, nie zmazaná). Čo faktúra
 * naskladní, pripíše sa do `received_quantity` objednávky — neskoršia príjemka
 * z objednávky to už druhýkrát neprijme a návrh doobjednania to nepočíta ako
 * tovar na ceste. Raz naskladnená faktúra má `naskladnene_at` (ten istý vzor
 * ako samofaktúra) a druhýkrát sa nenaskladní.
 *
 * Cena: sklad sa oceňuje váženou nákupnou cenou z pohybov. Pokrytú časť
 * ocenila príjemka cenou z objednávky — pohyby sú nemenné, takže ak sa cena
 * na faktúre líši, Faktero rozdiel len ukáže (precenenie zostáva na človeku).
 */

import { zostavaPrijat } from "./objednavky-dodavatel";

function cislo(x: unknown): number {
  const n = Number(x);
  return Number.isFinite(n) ? n : 0;
}

/** Množstvá na štyri desatinné miesta (metre, kilá). */
function m4(x: number): number {
  return Math.round(x * 10_000) / 10_000;
}

function r2(x: number): number {
  return Math.round((x + Number.EPSILON) * 100) / 100;
}

/** Stavy prijatej faktúry, ktoré sa nepočítajú ako vyúčtovanie objednávky. */
const NEPLATNE = new Set(["cancelled"]);

export type PolozkaObjednavkyZdroj = {
  id: string;
  stock_item_id: string | null;
  name: string;
  unit: string | null;
  quantity: number;
  received_quantity: number;
  unit_price: number;
  vat_rate: number;
};

/** Položka prijatej faktúry (`purchase_invoices.items`) vzniknutá z objednávky. */
export type PolozkaPrijatejZObjednavky = {
  name: string;
  quantity: number;
  unit: string | null;
  /** Jednotková cena bez DPH v mene faktúry. */
  unit_price: number;
  vat_rate: number;
  /** DPH riadku. */
  vat: number;
  /** Základ riadku (bez DPH). */
  total: number;
  stock_item_id: string | null;
  purchase_order_id: string;
  purchase_order_item_id: string;
};

export type FakturaSPolozkami = {
  id: string;
  status?: string | null;
  deleted_at?: string | null;
  items?: unknown;
};

/** Položky faktúry ako pole — `items` môže byť null alebo čokoľvek z importu. */
function polozkyFaktury(f: { items?: unknown }): any[] {
  return Array.isArray(f.items) ? (f.items as any[]) : [];
}

/**
 * Koľko z každej položky objednávky už je na prijatých faktúrach.
 *
 * `ajKoncepty` — pri zakladaní novej faktúry sa rátajú aj rozpracované
 * (inak by druhé kliknutie vyrobilo druhú faktúru na to isté), pri
 * naskladnení len platné (koncept ešte nie je doklad, tovar nepokrýva).
 */
export function fakturovanePodlaPolozky(
  faktury: FakturaSPolozkami[],
  opts: { vynechatId?: string | null; ajKoncepty?: boolean } = {},
): Map<string, number> {
  const out = new Map<string, number>();
  for (const f of faktury) {
    if (opts.vynechatId && f.id === opts.vynechatId) continue;
    if (f.deleted_at) continue;
    const stav = String(f.status ?? "");
    if (NEPLATNE.has(stav)) continue;
    if (!opts.ajKoncepty && stav === "draft") continue;
    for (const p of polozkyFaktury(f)) {
      const id = p?.purchase_order_item_id;
      if (!id) continue;
      out.set(id, m4((out.get(id) ?? 0) + cislo(p?.quantity)));
    }
  }
  return out;
}

/**
 * Položky novej prijatej faktúry z objednávky: čo ešte nikto nevyfakturoval.
 * Základom je objednané množstvo, a keď prišlo viac (príjem nad objednané),
 * tak prijaté — dodávateľ vyfakturuje to, čo dodal.
 */
export function polozkyPrijatejZObjednavky(
  objednavkaId: string,
  polozky: PolozkaObjednavkyZdroj[],
  fakturovane: Map<string, number>,
): PolozkaPrijatejZObjednavky[] {
  const out: PolozkaPrijatejZObjednavky[] = [];
  for (const p of polozky) {
    const zaklad = Math.max(cislo(p.quantity), cislo(p.received_quantity));
    const mnozstvo = m4(zaklad - (fakturovane.get(p.id) ?? 0));
    if (mnozstvo <= 0) continue;
    const cena = cislo(p.unit_price);
    const sadzba = cislo(p.vat_rate);
    const total = r2(mnozstvo * cena);
    out.push({
      name: p.name,
      quantity: mnozstvo,
      unit: p.unit ?? null,
      unit_price: cena,
      vat_rate: sadzba,
      vat: r2((total * sadzba) / 100),
      total,
      stock_item_id: p.stock_item_id ?? null,
      purchase_order_id: objednavkaId,
      purchase_order_item_id: p.id,
    });
  }
  return out;
}

export type SumyPrijatej = {
  amount_without_vat: number;
  vat_amount: number;
  amount_total: number;
  /** Rozpis po sadzbách v tvare `purchase_invoices.vat_breakdown`. */
  vat_breakdown: { sadzba: number; zaklad: number; dph: number }[];
};

/**
 * Sumy a rozpis DPH. Daň sa počíta zo základu za sadzbu (nie súčtom DPH
 * riadkov) — tak, ako ju kontroluje spúšťač zákonných sadzieb.
 */
export function sumyPrijatejZPoloziek(polozky: { total: number; vat_rate: number }[]): SumyPrijatej {
  const podlaSadzby = new Map<number, number>();
  for (const p of polozky) {
    const s = cislo(p.vat_rate);
    podlaSadzby.set(s, r2((podlaSadzby.get(s) ?? 0) + cislo(p.total)));
  }
  const vat_breakdown = [...podlaSadzby.entries()]
    .sort((a, b) => b[0] - a[0])
    .map(([sadzba, zaklad]) => ({ sadzba, zaklad, dph: r2((zaklad * sadzba) / 100) }));
  const zaklad = r2(vat_breakdown.reduce((s, r) => s + r.zaklad, 0));
  const dph = r2(vat_breakdown.reduce((s, r) => s + r.dph, 0));
  return { amount_without_vat: zaklad, vat_amount: dph, amount_total: r2(zaklad + dph), vat_breakdown };
}

export type RiadokNaskladnenia = {
  /** Poradie položky na faktúre. */
  index: number;
  name: string;
  unit: string | null;
  stock_item_id: string;
  purchase_order_item_id: string | null;
  purchase_order_id: string | null;
  /** Množstvo na faktúre. */
  na_fakture: number;
  /** Koľko z toho už prišlo príjemkou z objednávky. */
  pokryte_prijemkou: number;
  /** Koľko faktúra naskladní. */
  naskladnit: number;
  /** Jednotková obstarávacia cena v mene faktúry (bez DPH, po zľave). */
  cena: number;
  /** Cena z objednávky (mena objednávky), ak je položka z objednávky. */
  cena_objednavky: number | null;
};

/**
 * Jednotková obstarávacia cena položky faktúry v mene faktúry.
 *
 * - zľava riadku (`discount_percent`) je v cene,
 * - zľava na doklad sa rozpočíta pomerom (ako pri samofaktúre),
 * - bez nároku na odpočet (neplatiteľ, `odpocet = false`) je DPH súčasťou
 *   obstarávacej ceny — tak to vedie aj Pohoda.
 */
export function cenaNaSklad(
  p: { quantity?: unknown; unit_price?: unknown; discount_percent?: unknown; vat_rate?: unknown },
  opts: { koeficientZlavy?: number; sDph?: boolean } = {},
): number {
  const zlava = Math.min(Math.max(cislo(p.discount_percent), 0), 100);
  let c = cislo(p.unit_price) * (1 - zlava / 100) * (opts.koeficientZlavy ?? 1);
  if (opts.sDph) c *= 1 + cislo(p.vat_rate) / 100;
  return Math.round(c * 100_000) / 100_000;
}

/**
 * Koeficient zľavy na doklad: (základ − zľava) / základ. Bez zľavy 1.
 */
export function koeficientZlavyDokladu(items: unknown, zlavaDokladu: unknown): number {
  const zlava = Math.abs(cislo(zlavaDokladu));
  if (!zlava) return 1;
  const zaklad = (Array.isArray(items) ? items : []).reduce((s: number, p: any) => {
    const z = Math.min(Math.max(cislo(p?.discount_percent), 0), 100);
    return s + cislo(p?.quantity) * cislo(p?.unit_price) * (1 - z / 100);
  }, 0);
  if (!(zaklad > 0)) return 1;
  return Math.max(0, (zaklad - zlava) / zaklad);
}

/**
 * Plán naskladnenia prijatej faktúry. Položka bez skladovej karty alebo
 * s nekladným množstvom (dobropis) sa preskočí.
 *
 * @param prijatePodlaPolozky `received_quantity` položiek objednávok
 * @param fakturovaneInymi   z `fakturovanePodlaPolozky(…, { vynechatId: táto })`
 */
export function planNaskladnenia(v: {
  items: unknown;
  prijatePodlaPolozky: Map<string, number>;
  cenaObjednavky?: Map<string, number>;
  fakturovaneInymi: Map<string, number>;
  koeficientZlavy?: number;
  sDph?: boolean;
}): RiadokNaskladnenia[] {
  const polozky = Array.isArray(v.items) ? (v.items as any[]) : [];
  // Tá istá položka objednávky dvakrát na jednej faktúre: druhý riadok vidí,
  // čo pokryl prvý.
  const pouzite = new Map<string, number>();
  const out: RiadokNaskladnenia[] = [];
  polozky.forEach((p, index) => {
    const kartaId = p?.stock_item_id ? String(p.stock_item_id) : null;
    const q = m4(cislo(p?.quantity));
    if (!kartaId || q <= 0) return;
    const poId = p?.purchase_order_item_id ? String(p.purchase_order_item_id) : null;
    let pokryte = 0;
    if (poId && v.prijatePodlaPolozky.has(poId)) {
      const prijate = v.prijatePodlaPolozky.get(poId) ?? 0;
      const ini = (v.fakturovaneInymi.get(poId) ?? 0) + (pouzite.get(poId) ?? 0);
      pokryte = m4(Math.min(q, Math.max(0, prijate - ini)));
      pouzite.set(poId, m4((pouzite.get(poId) ?? 0) + q));
    }
    out.push({
      index,
      name: String(p?.name ?? "").trim() || "—",
      unit: p?.unit ?? null,
      stock_item_id: kartaId,
      purchase_order_item_id: poId,
      purchase_order_id: p?.purchase_order_id ? String(p.purchase_order_id) : null,
      na_fakture: q,
      pokryte_prijemkou: pokryte,
      naskladnit: m4(q - pokryte),
      cena: cenaNaSklad(p, { koeficientZlavy: v.koeficientZlavy, sDph: v.sDph }),
      cena_objednavky: poId && v.cenaObjednavky?.has(poId) ? v.cenaObjednavky.get(poId)! : null,
    });
  });
  return out;
}

/**
 * Riadky, kde príjemka ocenila sklad inou cenou, než je na faktúre (len pri
 * rovnakej mene — inak by sa porovnávali hrušky s jablkami). Tolerancia pol
 * centa na kus.
 */
export function rozdielneCeny(
  plan: RiadokNaskladnenia[],
  rovnakaMena: boolean,
): RiadokNaskladnenia[] {
  if (!rovnakaMena) return [];
  return plan.filter(
    (r) =>
      r.pokryte_prijemkou > 0 &&
      r.cena_objednavky != null &&
      Math.abs(r.cena - r.cena_objednavky) > 0.005,
  );
}

/**
 * Príjem z objednávky nad objednané množstvo. Vráti riadky, ktoré by
 * prekročili zvyšok — tie sa prijmú len po výslovnom potvrdení.
 */
export function prijemNadObjednane(
  polozky: { id: string; name: string; quantity: number; received_quantity: number }[],
  riadky: { item_id: string; quantity: number }[],
): { item_id: string; name: string; zostava: number; prijat: number; navyse: number }[] {
  const podlaId = new Map(polozky.map((p) => [p.id, p] as const));
  const out: { item_id: string; name: string; zostava: number; prijat: number; navyse: number }[] =
    [];
  for (const r of riadky) {
    const p = podlaId.get(r.item_id);
    if (!p) continue;
    const zostava = zostavaPrijat(p);
    const prijat = m4(cislo(r.quantity));
    if (prijat > zostava) {
      out.push({ item_id: r.item_id, name: p.name, zostava, prijat, navyse: m4(prijat - zostava) });
    }
  }
  return out;
}
