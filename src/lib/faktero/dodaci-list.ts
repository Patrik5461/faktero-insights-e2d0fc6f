/**
 * Dodací list (výdajka) z prijatej objednávky — ako v POHODE.
 * Čistá logika bez databázy (výdaj, limity a storno stráži databáza:
 * `vystav_dodaci_list`, `stornuj_dodaci_list`).
 *
 * - „Vydané“ na položke objednávky (`delivered_quantity`) počíta databáza:
 *   aktívne dodacie listy + výdaj faktúr s väzbou na položku + riadky
 *   ostrých faktúr bez väzby (párované podľa produktu a názvu, faktúra ich
 *   vydá celé). Vydať sa dá najviac
 *   objednané − vydané; tovar vydaný faktúrou dodací list nevydá znova a
 *   faktúra nevydá znova to, čo vydal dodací list.
 * - Stav objednávky (Potvrdená / Čiastočne vybavená / Vybavená) sa riadi
 *   fakturáciou ako doteraz; vydanie je samostatná informácia (`stavVydania`).
 * - Dodací list je predvolene BEZ CIEN: preberá ho vodič či sklad odberateľa
 *   a jeho úlohou je potvrdiť, čo a koľko sa odovzdalo. Ceny sú na faktúre;
 *   na dodacom liste by sa pri čiastočnom dodaní alebo zľave na faktúre
 *   rozchádzali s faktúrou a ukázali by ich každému, kto tovar preberá.
 *   Firma si ceny zapne voľbou (companies.dodaci_list_s_cenami).
 */
import { datumNaDoklade, popisky, type JazykDokladu } from "./faktura-jazyk";
import { krajinaDane } from "./vat-rates";
import { cislo, m4 } from "./objednavky-odberatel";

export type PolozkaNaVydanie = {
  id: string;
  name: string;
  unit?: string | null;
  quantity?: unknown;
  invoiced_quantity?: unknown;
  delivered_quantity?: unknown;
};

/**
 * Položky na odstránenie, na ktoré ukazuje dodací list (aj stornovaný —
 * cudzí kľúč delivery_note_items je ON DELETE RESTRICT). Vráti ich názvy.
 */
export function polozkySDodacimListom(
  zmazat: string[],
  odkazy: { sales_order_item_id?: string | null }[],
  polozky: { id: string; name?: string | null }[],
): string[] {
  const s = new Set((odkazy ?? []).map((o) => o.sales_order_item_id).filter(Boolean));
  return (zmazat ?? [])
    .filter((id) => s.has(id))
    .map((id) => polozky.find((p) => p.id === id)?.name || id);
}

/** Chyba „tabuľka neexistuje“ (pred migráciou) z PostgREST alebo Postgresu. */
export function tabulkaChyba(e: { code?: string; message?: string } | null | undefined): boolean {
  return (
    e?.code === "42P01" ||
    e?.code === "PGRST205" ||
    /could not find the table|relation .* does not exist/i.test(String(e?.message ?? ""))
  );
}

/** Koľko z položky ešte nie je vydané zo skladu. */
export function zostavaVydat(p: { quantity?: unknown; delivered_quantity?: unknown }): number {
  return m4(Math.max(0, cislo(p.quantity) - cislo(p.delivered_quantity)));
}

/** Rezervované na objednávke: objednané − max(vyfakturované, vydané). */
export function zostavaRezervovat(p: {
  quantity?: unknown;
  invoiced_quantity?: unknown;
  delivered_quantity?: unknown;
}): number {
  return m4(
    Math.max(0, cislo(p.quantity) - Math.max(cislo(p.invoiced_quantity), cislo(p.delivered_quantity))),
  );
}

export type StavVydania = "nevydane" | "ciastocne" | "vydane";

export const VYDANIE_POPIS: Record<StavVydania, string> = {
  nevydane: "Tovar nevydaný",
  ciastocne: "Tovar vydaný čiastočne",
  vydane: "Tovar vydaný",
};

export function stavVydania(polozky: { quantity?: unknown; delivered_quantity?: unknown }[]): StavVydania {
  const s = polozky ?? [];
  if (!s.some((p) => cislo(p.delivered_quantity) > 0)) return "nevydane";
  return s.some((p) => zostavaVydat(p) > 0) ? "ciastocne" : "vydane";
}

/** Predvolený výber do dodacieho listu: zvyšok nevydaného z každej položky. */
export function polozkyNaDodaciList(polozky: PolozkaNaVydanie[]): {
  sales_order_item_id: string;
  name: string;
  unit: string;
  zostava: number;
  quantity: number;
}[] {
  return (polozky ?? [])
    .map((p) => {
      const zostava = zostavaVydat(p);
      return { sales_order_item_id: p.id, name: p.name, unit: p.unit || "ks", zostava, quantity: zostava };
    })
    .filter((p) => p.zostava > 0);
}

/**
 * Overí výber pred odoslaním: len kladné množstvá, najviac zvyšok.
 * Vráti chybu (text na preklad) alebo položky pre RPC.
 */
export function overVyberDodaciehoListu(
  vyber: { sales_order_item_id: string; name: string; zostava: number; quantity: unknown }[],
): { chyba: string; nazov?: string } | { polozky: { sales_order_item_id: string; quantity: number }[] } {
  const polozky: { sales_order_item_id: string; quantity: number }[] = [];
  for (const v of vyber ?? []) {
    const q = m4(cislo(v.quantity));
    if (q < 0) return { chyba: "Množstvo nemôže byť záporné.", nazov: v.name };
    if (q > v.zostava + 0.00005) return { chyba: "Vydať sa dá najviac to, čo ešte nie je vydané.", nazov: v.name };
    if (q > 0) polozky.push({ sales_order_item_id: v.sales_order_item_id, quantity: q });
  }
  if (!polozky.length) return { chyba: "Zadajte aspoň jednu položku s množstvom." };
  return { polozky };
}

const POPISKY_DL: Record<
  JazykDokladu,
  { dodaciList: string; datumDodania: string; objednavka: string; vasaObjednavka: string; spolu: string }
> = {
  sk: { dodaciList: "DODACÍ LIST", datumDodania: "Dátum dodania", objednavka: "Objednávka", vasaObjednavka: "Vaša objednávka", spolu: "SPOLU" },
  cs: { dodaciList: "DODACÍ LIST", datumDodania: "Datum dodání", objednavka: "Objednávka", vasaObjednavka: "Vaše objednávka", spolu: "CELKEM" },
  en: { dodaciList: "DELIVERY NOTE", datumDodania: "Delivery date", objednavka: "Order", vasaObjednavka: "Your order", spolu: "TOTAL" },
  de: { dodaciList: "LIEFERSCHEIN", datumDodania: "Lieferdatum", objednavka: "Auftrag", vasaObjednavka: "Ihre Bestellung", spolu: "GESAMT" },
  hu: { dodaciList: "SZÁLLÍTÓLEVÉL", datumDodania: "Szállítás dátuma", objednavka: "Rendelés", vasaObjednavka: "Az Ön rendelése", spolu: "ÖSSZESEN" },
};

/** Nadpis, číslo a hlavička PDF dodacieho listu (pre `generateInvoicePdfBytes`). */
export function hlavickaPdfDodaciehoListu(
  dl: { delivery_note_number?: string | null; issue_date?: string | null },
  objednavka: { order_number?: string | null; customer_order_number?: string | null; currency?: string | null },
  company: { country?: string | null } | null | undefined,
  jazyk: JazykDokladu,
  sCenami: boolean,
): { documentLabel: string; numberLabel: string; metaOverride: [string, string][]; sumaPopis: string } {
  const p = popisky(jazyk, krajinaDane(company?.country));
  const po = POPISKY_DL[jazyk] ?? POPISKY_DL.sk;
  const meta: [string, string][] = [[po.datumDodania, datumNaDoklade(dl.issue_date, jazyk)]];
  if (objednavka.order_number) meta.push([po.objednavka, String(objednavka.order_number)]);
  if (objednavka.customer_order_number) meta.push([po.vasaObjednavka, String(objednavka.customer_order_number)]);
  if (sCenami) meta.push([p.mena, String(objednavka.currency || "EUR")]);
  return {
    documentLabel: po.dodaciList,
    numberLabel: `${p.cislo} ${dl.delivery_note_number ?? ""}`.trim(),
    metaOverride: meta,
    sumaPopis: po.spolu,
  };
}

/** Meno súboru PDF dodacieho listu. */
export function nazovSuboruDodaciehoListu(cisloDl: unknown): string {
  return `${String(cisloDl || "dodaci-list").replace(/[^A-Za-z0-9._-]+/g, "_")}.pdf`;
}

/** Cesta PDF v úložisku `invoice-pdfs` — v priečinku firmy. */
export function cestaPdfDodaciehoListu(companyId: string, id: string): string {
  return `${companyId}/delivery-notes/${id}.pdf`;
}
