/**
 * Bloček z dokladu Finančnej správy (eKasa `opd/receipt/find`) — jedno
 * mapovanie pre skenovanie QR (`nacitajBlocekFn`) aj pre dooverenie bločku,
 * ktorý sa pri skenovaní uložil bez FS (`overenie-fs.server.ts`).
 *
 * Dooverenie (`doplnenieZFs`) len dopĺňa: pole, ktoré má bloček vyplnené, sa
 * nemení, položky len keď bloček nemá žiadne. Bloček odovzdaný do POHODY,
 * zamknutý alebo v uzavretom období sa nemení vôbec — výsledok overenia sa
 * zapíše aj tak (samostatná tabuľka `expense_fs_overenie`).
 *
 * Bez siete a databázy, aby sa dalo skúšať.
 */
import type { EkasaDecoded } from "./ekasa";
import { cisloBlocku } from "./cislo-blocku";
import { zaokruhlenieZPoloziek } from "./zaokruhlenie-blocku";
import { rozdelAdresu } from "./blocek-pohoda";
import { jeVZamknutomObdobi } from "./zamok-obdobia";
import { zdrojSaZachova } from "./zdroj-vydavku";

export type PolozkaZFs = {
  name: string;
  quantity: number;
  unit_price: number;
  vat_rate: number;
  total?: number;
};

export type RozpisZFs = { sadzba: number; zaklad: number; dph: number };

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/**
 * Prevažujúca sadzba — do hlavičky dokladu treba jednu, aj keď doklad nesie
 * viac sadzieb. Váži sa sumou riadku, nie počtom riadkov: jeden drahý tovar
 * v základnej sadzbe rozhoduje o doklade viac než tri drobnosti v zníženej.
 */
export function prevazujucaSadzba(items: PolozkaZFs[]): number | undefined {
  if (!items.length) return undefined;
  const podla = new Map<number, number>();
  for (const p of items) {
    const vaha = p.total ?? p.quantity * p.unit_price;
    podla.set(p.vat_rate, (podla.get(p.vat_rate) ?? 0) + vaha);
  }
  return [...podla.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
}

/** Položky bločku z dokladu FS. */
export function polozkyZFs(d: EkasaDecoded): PolozkaZFs[] {
  return (d.polozky ?? []).map((p) => ({
    name: p.name,
    quantity: p.quantity,
    unit_price: p.unit_price,
    vat_rate: p.vat_rate,
    total: p.total,
  }));
}

/** Základ, sadzba do hlavičky a rozpis DPH z dokladu FS. */
export function danZFs(
  d: EkasaDecoded,
  items: PolozkaZFs[] = polozkyZFs(d),
): { net_amount?: number; vat_rate?: number; vat_breakdown?: RozpisZFs[] } {
  return {
    // Základ bez zaokrúhlenia — to je samostatná položka bločku.
    net_amount:
      d.zaklad ??
      (d.suma != null && d.dph != null ? round2(d.suma - d.dph - zaokruhlenieZPoloziek(items)) : undefined),
    // Do hlavičky ide sadzba s najvyšším základom; celý rozpis ide vedľa,
    // lebo bloček býva zmiešaný a jedna sadzba ho nepopíše.
    vat_rate: d.sadzby?.length ? [...d.sadzby].sort((a, b) => b.zaklad - a.zaklad)[0]!.sadzba : prevazujucaSadzba(items),
    vat_breakdown: d.sadzby?.length ? d.sadzby : undefined,
  };
}

/* ---------------- dooverenie uloženého bločku ---------------- */

/** Bloček, ako je uložený (stĺpce, ktoré dooverenie číta). */
export type BlocekNaDoplnenie = {
  status?: string | null;
  source?: string | null;
  exported_at?: string | null;
  locked_at?: string | null;
  rucne_upravene_at?: string | null;
  issue_date?: string | null;
  document_number?: string | null;
  supplier_name?: string | null;
  supplier_ico?: string | null;
  supplier_dic?: string | null;
  supplier_ic_dph?: string | null;
  supplier_street?: string | null;
  supplier_city?: string | null;
  supplier_zip?: string | null;
  supplier_country?: string | null;
  total_amount?: number | string | null;
  net_amount?: number | string | null;
  vat_amount?: number | string | null;
  vat_rate?: number | string | null;
  vat_breakdown?: unknown;
  items?: unknown;
};

export type Doplnenie =
  | { zmena: Record<string, unknown> }
  | { zmena: null; dovod: "odovzdany" | "zamknuty" | "obdobie" | "import" | "nic" };

const prazdne = (v: unknown) => v == null || (typeof v === "string" && !v.trim());
const prazdnyZoznam = (v: unknown) => v == null || (Array.isArray(v) && v.length === 0);
const cislo = (v: unknown): number | null => {
  if (v == null || v === "") return null;
  const n = typeof v === "number" ? v : Number(String(v).replace(",", "."));
  return Number.isFinite(n) ? n : null;
};

/**
 * Čo z dokladu FS doplniť do uloženého bločku. Len prázdne polia:
 *  - predajca (názov, IČO, DIČ, IČ DPH, adresa ak nie je žiadna jej časť,
 *    krajina SK), číslo dokladu, dátum, suma;
 *  - daň (základ, DPH, sadzba, rozpis) ako celok — len keď nič z nej
 *    vyplnené nie je, inak by hlavička a rozpis mohli tvrdiť každý iné;
 *  - položky len keď bloček nemá žiadne.
 * Daň a položky sa nedopĺňajú, keď človek bloček ručne upravil
 * (`rucne_upravene_at`) alebo keď jeho suma nesedí so sumou vo FS — vtedy
 * nesedí aj overenie a rozhodne človek.
 *
 * `zamknuteDo` = `companies.locked_until`.
 */
export function doplnenieZFs(
  b: BlocekNaDoplnenie,
  d: EkasaDecoded,
  zamknuteDo?: string | null,
): Doplnenie {
  if (b.exported_at) return { zmena: null, dovod: "odovzdany" };
  if (b.locked_at) return { zmena: null, dovod: "zamknuty" };
  // Import (Doklado, API) — nie bloček zo skenovania.
  if (zdrojSaZachova(b.source)) return { zmena: null, dovod: "import" };

  const z: Record<string, unknown> = {};
  const dopln = (pole: keyof BlocekNaDoplnenie, hodnota: unknown) => {
    if (prazdne(b[pole]) && !prazdne(hodnota)) z[pole] = hodnota;
  };

  dopln("supplier_name", d.dodavatel?.trim());
  dopln("supplier_ico", d.ico);
  dopln("supplier_dic", d.dic);
  dopln("supplier_ic_dph", d.ic_dph);
  if (prazdne(b.supplier_street) && prazdne(b.supplier_city) && prazdne(b.supplier_zip) && d.adresa) {
    const a = rozdelAdresu(d.adresa);
    if (a.street) z.supplier_street = a.street;
    if (a.city) z.supplier_city = a.city;
    if (a.zip) z.supplier_zip = a.zip;
  }
  // eKasa je slovenská pokladnica.
  dopln("supplier_country", "SK");
  dopln("document_number", cisloBlocku(d.cisloDokladu));
  dopln("issue_date", d.datum);
  dopln("total_amount", d.suma);

  const suma = cislo(b.total_amount);
  const sumaSedi = suma == null || d.suma == null || Math.abs(suma - d.suma) <= 0.011;
  const smieDanAPolozky = sumaSedi && !b.rucne_upravene_at;
  const items = polozkyZFs(d);

  if (
    smieDanAPolozky &&
    prazdne(b.net_amount) &&
    prazdne(b.vat_amount) &&
    prazdnyZoznam(b.vat_breakdown) &&
    d.dph != null
  ) {
    const dan = danZFs(d, items);
    z.vat_amount = d.dph;
    if (dan.net_amount != null) z.net_amount = dan.net_amount;
    if (dan.vat_breakdown?.length) z.vat_breakdown = dan.vat_breakdown;
    if (prazdne(b.vat_rate) && dan.vat_rate != null) z.vat_rate = dan.vat_rate;
  }
  if (smieDanAPolozky && prazdnyZoznam(b.items) && items.length) z.items = items;

  if (!Object.keys(z).length) return { zmena: null, dovod: "nic" };

  /*
    Uzavreté obdobie: bloček v účtovníctve s dňom v zámku (pred aj po
    doplnení — doplnený dátum ho tam môže presunúť) sa nemení. Spúšťač
    `guard_locked_period_dokladu` by zápis aj tak odmietol.
  */
  if (jeVZamknutomObdobi("expense_documents", b, zamknuteDo) || jeVZamknutomObdobi("expense_documents", { ...b, ...z }, zamknuteDo))
    return { zmena: null, dovod: "obdobie" };

  return { zmena: z };
}
