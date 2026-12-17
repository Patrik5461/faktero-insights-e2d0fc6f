/**
 * Doobjednanie tovaru, ktorý chýba na prijatú objednávku od odberateľa.
 *
 * Pre každú skladovú kartu na objednávke:
 *
 *   treba      = objednané − už vyfakturované (čo ešte treba dodať)
 *   disponibilné = stav − rezervované pre iné doklady + na ceste od dodávateľa
 *   objednať   = treba − disponibilné (ak je kladné)
 *
 * Rezervácia samotnej objednávky sa od rezervovaného odpočíta — tovar,
 * ktorý si objednávka už drží, jej chýbať nemôže. Disponibilné počíta
 * `disponibilne()` zo `stock-doobjednanie.ts` (to isté pravidlo ako návrh
 * doobjednania z minima).
 *
 * Návrh sa delí podľa dodávateľa skladovej karty; karta bez dodávateľa
 * ide do skupiny „bez dodávateľa“ (doplní sa v objednávke).
 */

import { disponibilne } from "./stock-doobjednanie";

function cislo(x: unknown): number {
  const n = Number(x);
  return Number.isFinite(n) ? n : 0;
}

function m4(x: number): number {
  return Math.round(x * 10_000) / 10_000;
}

export type PolozkaPrijatejObjednavky = {
  stock_item_id: string | null;
  quantity: number;
  invoiced_quantity: number;
};

export type KartaNaDoobjednanie = {
  stock_item_id: string;
  nazov: string;
  sku: string | null;
  unit: string | null;
  supplier_id: string | null;
  supplier_name: string | null;
  purchase_price: number;
  vat_rate: number;
  /** Stav na všetkých skladoch. */
  on_hand: number;
  /** Rezervované spolu (aj touto objednávkou). */
  reserved_total: number;
  /** Rezervované touto objednávkou. */
  reserved_own: number;
  /** Objednané u dodávateľov a ešte neprijaté. */
  incoming: number;
};

export type RiadokDoobjednania = {
  stock_item_id: string;
  nazov: string;
  sku: string | null;
  unit: string | null;
  treba: number;
  disponibilne: number;
  na_ceste: number;
  objednat: number;
  purchase_price: number;
  vat_rate: number;
};

export type SkupinaDodavatela = {
  /** null = karta nemá dodávateľa. */
  supplier_id: string | null;
  supplier_name: string | null;
  polozky: RiadokDoobjednania[];
};

export function navrhDoobjednaniaZObjednavky(
  polozky: PolozkaPrijatejObjednavky[],
  karty: KartaNaDoobjednanie[],
): SkupinaDodavatela[] {
  // Tá istá karta viackrát na objednávke sa sčíta.
  const treba = new Map<string, number>();
  for (const p of polozky) {
    if (!p.stock_item_id) continue;
    const zostava = Math.max(0, cislo(p.quantity) - cislo(p.invoiced_quantity));
    if (zostava <= 0) continue;
    treba.set(p.stock_item_id, m4((treba.get(p.stock_item_id) ?? 0) + zostava));
  }

  const skupiny = new Map<string, SkupinaDodavatela>();
  for (const k of karty) {
    const t = treba.get(k.stock_item_id);
    if (!t) continue;
    const rezervovaneInymi = Math.max(0, cislo(k.reserved_total) - cislo(k.reserved_own));
    const disp = m4(
      disponibilne({ on_hand: k.on_hand, reserved: rezervovaneInymi, incoming: k.incoming }),
    );
    const objednat = m4(t - Math.max(0, disp));
    if (objednat <= 0) continue;
    const kluc = k.supplier_id ?? "";
    const sk = skupiny.get(kluc) ?? {
      supplier_id: k.supplier_id,
      supplier_name: k.supplier_name,
      polozky: [],
    };
    sk.polozky.push({
      stock_item_id: k.stock_item_id,
      nazov: k.nazov,
      sku: k.sku,
      unit: k.unit,
      treba: t,
      disponibilne: disp,
      na_ceste: cislo(k.incoming),
      objednat,
      purchase_price: cislo(k.purchase_price),
      vat_rate: cislo(k.vat_rate),
    });
    skupiny.set(kluc, sk);
  }
  // Dodávatelia podľa mena, „bez dodávateľa“ na koniec.
  return [...skupiny.values()].sort((a, b) => {
    if (!a.supplier_id) return 1;
    if (!b.supplier_id) return -1;
    return String(a.supplier_name ?? "").localeCompare(String(b.supplier_name ?? ""), "sk");
  });
}
