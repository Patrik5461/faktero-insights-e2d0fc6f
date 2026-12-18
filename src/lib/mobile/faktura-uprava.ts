/**
 * Oprava a zmazanie vystavenej faktúry v telefóne.
 *
 * Pravidlá sú tie isté ako na webe — appka nesmie dovoliť viac než počítač:
 *
 * - **stornovaná faktúra sa už neopravuje**, tá sa len archivuje;
 * - **zmazanie je mäkké** (`deleted_at`), doklad nezmizne z histórie, ale číslo
 *   sa uvoľní — generátor ho pridelí ďalšej faktúre (diery sa zapĺňajú);
 * - položky, ktoré hýbu **skladom**, sa v telefóne neopravujú. Web pri nich
 *   dopočítava rozdiel v zásobách; robiť to isté na malej obrazovke by bola
 *   najistejšia cesta k rozhádzanému skladu, tak takú faktúru appka pošle na
 *   počítač.
 */

import { sumyFormulara, sumyNaZapis } from "@/lib/faktero/faktura-formular-sumy";
import type { Kluc } from "./preklady";

export type RiadokFaktury = {
  name: string;
  quantity: number;
  unit: string | null;
  unit_price: number;
  vat_rate: number;
  product_id?: string | null;
  stock_item_id?: string | null;
  /** Podrobnejší rozpis pod názvom položky. */
  description?: string | null;
};

export type SuctyFaktury = { subtotal: number; vat_total: number; total: number };

/** Na dve desatinné miesta — v databáze aj na papieri je suma peniaz, nie zlomok. */
function nadva(n: number): number {
  return Number(n.toFixed(2));
}

/** Nastavenia faktúry, od ktorých závisia súčty — prečítané z opravovanej faktúry. */
export type NastaveniaSuctov = {
  /** `per_document` (predvolené), `per_item` alebo `retail` (hotovosť na 0,05 € / celé Kč). */
  rounding_mode?: string | null;
  /** Prenesenie daňovej povinnosti na celej faktúre — daň sa nevyčísľuje. */
  reverse_charge?: boolean | null;
  /** Mena faktúry — hotovosť v korunách sa zaokrúhľuje na celé Kč. */
  mena?: string | null;
};

function rezimZaokruhlenia(v: string | null | undefined): "per_item" | "per_document" | "retail" {
  return v === "per_item" || v === "retail" ? v : "per_document";
}

/**
 * Súčty počítané rovnako ako na webe (`sumyFormulara` — tá istá funkcia, nie
 * kópia): spôsob zaokrúhlenia faktúry a prenesenie na celej faktúre. Inak by
 * oprava z telefónu uložila iný `total`, než aký faktúra mala pri vystavení.
 */
export function suctyFaktury(riadky: RiadokFaktury[], n: NastaveniaSuctov = {}): SuctyFaktury {
  const s = sumyFormulara(
    riadky
      .map((r) => ({
        quantity: Number(r.quantity),
        unit_price: Number(r.unit_price),
        vat_rate: Number(r.vat_rate),
      }))
      .filter((r) => Number.isFinite(r.quantity * r.unit_price)),
    {
      rounding_mode: rezimZaokruhlenia(n.rounding_mode),
      reverse_charge: !!n.reverse_charge,
      discount_type: null,
      discount_value: 0,
      mena: n.mena ?? null,
    },
  );
  return sumyNaZapis(s);
}

/**
 * Riadky, ktoré sa naozaj uložia: s názvom a nenulovým množstvom (záporné je
 * platné — vrátenie, odpočet). Súčty na obrazovke opravy sa počítajú z tých
 * istých riadkov, inak by prázdny riadok s cenou zvýšil zobrazenú sumu, ktorá
 * sa potom neuloží. Množstvo z telefónu môže mať desatinnú čiarku.
 */
export function pouzitelneRiadky<T extends { name: string; quantity: string }>(riadky: T[]): T[] {
  return riadky.filter((r) => {
    const q = Number(String(r.quantity).replace(",", ".").trim());
    return r.name.trim() !== "" && Number.isFinite(q) && q !== 0;
  });
}

/** Riadky pripravené na zápis — poradie aj sumy si počíta appka, nie databáza. */
export function riadkyNaZapis(invoiceId: string, riadky: RiadokFaktury[]) {
  return riadky.map((r, i) => {
    const s = Number(r.quantity) * Number(r.unit_price);
    const d = s * (Number(r.vat_rate) / 100);
    return {
      invoice_id: invoiceId,
      position: i + 1,
      name: r.name.trim(),
      description: r.description?.trim() || null,
      quantity: Number(r.quantity),
      unit: r.unit || "ks",
      unit_price: Number(r.unit_price),
      vat_rate: Number(r.vat_rate),
      product_id: r.product_id ?? null,
      stock_item_id: r.stock_item_id ?? null,
      subtotal: nadva(s),
      vat_amount: nadva(d),
      total: nadva(s + d),
    };
  });
}

/**
 * Odmietla databáza opravu preto, že faktúru medzitým zmenil niekto iný?
 * (`uloz_upravu_faktury` vtedy vráti PT409 — HTTP 409 — s nápovedou
 * `faktura_zmenena` a textom FAKTERO_SUBEH.)
 */
export function jeKonfliktOpravy(
  chyba: { code?: string; hint?: string | null; message?: string } | null,
): boolean {
  return (
    !!chyba &&
    (chyba.hint === "faktura_zmenena" ||
      chyba.code === "PT409" ||
      /FAKTERO_SUBEH/.test(chyba.message ?? ""))
  );
}

export type MoznostUpravy = { ok: true } | { ok: false; dovod: Kluc };

/**
 * Smie sa táto faktúra v telefóne opraviť?
 *
 * Dôvod je kľúč prekladu (`faktury.dovod.*`) — vypíše sa na obrazovke v jazyku
 * appky, tak nech je z neho jasné, čo má človek robiť ďalej.
 *
 * Odovzdaná do Pohody (`exported_at`) a faktúra v uzavretom období
 * (`companies.locked_until`) sa neopravujú ani na webe — prvú treba najprv
 * vrátiť z exportu (to appka nevie, len web v Exportoch), druhú nezmení nikto,
 * kým sa obdobie neotvorí.
 */
export function moznoUpravit(f: {
  status: string | null;
  maSkladovePolozky?: boolean;
  /** Zľava na riadku či doklade alebo prenesenie po položkách — formulár v telefóne ich nepozná. */
  maZlavuAleboPrenesenie?: boolean;
  /** Kedy bola faktúra odovzdaná do účtovného programu. */
  exported_at?: string | null;
  /** Je v uzavretom období (`jeZamknuta` z `akcie-faktury-appky`)? */
  zamknuta?: boolean;
}): MoznostUpravy {
  if (f.status === "cancelled") return { ok: false, dovod: "faktury.dovod.stornovana" };
  if (f.zamknuta) return { ok: false, dovod: "faktury.dovod.zamknute" };
  if (f.exported_at) return { ok: false, dovod: "faktury.dovod.exportovana" };
  if (f.maSkladovePolozky) return { ok: false, dovod: "faktury.dovod.sklad" };
  if (f.maZlavuAleboPrenesenie) return { ok: false, dovod: "faktury.dovod.zlava" };
  return { ok: true };
}

/** Zmazať sa dá čokoľvek okrem už zmazaného; je to mäkké mazanie ako na webe. */
export function moznoZmazat(f: { deleted_at?: string | null }): boolean {
  return !f.deleted_at;
}
