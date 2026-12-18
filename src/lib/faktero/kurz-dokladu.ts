/**
 * Kurz pri zakladaní dokladu v cudzej mene — čistá časť.
 *
 * Faktúra vystavená vo Fakteri si kurz dopočíta hneď po uložení
 * (`prepocitajFakturuFn`). Importy (SuperFaktúra, Pohoda, prijaté doklady,
 * API) a bločky to nerobili, takže doklad v cudzej mene ostal bez kurzu a
 * exporty ho buď vynechali, alebo poslali s `kurz: null`. Kurz sa preto
 * dopĺňa už do vkladaného riadku — po vložení by úprava prešla spúšťačmi
 * histórie a zámku zbytočne.
 */

import { domacaMena, naDomacu, type KrajinaKurzu, type ZdrojKurzu } from "./kurzy";

export type TabulkaKurzu = "invoices" | "purchase_invoices" | "expense_documents";

type Riadok = Record<string, any>;

/** Mena, deň dodania a sumy dokladu, z ktorých sa kurz počíta. */
export function udajeNaKurz(
  tabulka: TabulkaKurzu,
  r: Riadok,
): { mena: string; datum: string; zaklad: number; dan: number; celkom: number } {
  const mena = String(r?.currency ?? "")
    .trim()
    .toUpperCase();
  if (tabulka === "invoices")
    return {
      mena,
      datum: String(r?.delivery_date || r?.issue_date || ""),
      zaklad: Number(r?.subtotal ?? 0),
      dan: Number(r?.vat_total ?? 0),
      celkom: Number(r?.total ?? 0),
    };
  if (tabulka === "purchase_invoices")
    return {
      mena,
      datum: String(r?.delivery_date || r?.issue_date || ""),
      zaklad: Number(r?.amount_without_vat ?? 0),
      dan: Number(r?.vat_amount ?? 0),
      celkom: Number(r?.amount_total ?? 0),
    };
  // Bloček: deň dodania je deň nákupu.
  return {
    mena,
    datum: String(r?.issue_date || ""),
    zaklad: Number(r?.net_amount ?? 0),
    dan: Number(r?.vat_amount ?? 0),
    celkom: Number(r?.total_amount ?? 0),
  };
}

/** Treba kurz? Len cudzia mena, známy dátum a doklad, ktorý kurz ešte nemá. */
export function potrebujeKurz(tabulka: TabulkaKurzu, r: Riadok, krajina: KrajinaKurzu): boolean {
  if (Number(r?.exchange_rate) > 0) return false;
  const { mena, datum } = udajeNaKurz(tabulka, r);
  return (
    /^[A-Z]{3}$/.test(mena) && mena !== domacaMena(krajina) && /^\d{4}-\d{2}-\d{2}/.test(datum)
  );
}

/** Stĺpce kurzu pre danú tabuľku (každá ich má inak pomenované). */
export function stlpceKurzu(
  tabulka: TabulkaKurzu,
  r: Riadok,
  k: { kurz: number; den: string; zdroj: ZdrojKurzu },
  krajina: KrajinaKurzu,
): Riadok {
  const s = udajeNaKurz(tabulka, r);
  const dom = (x: number) => naDomacu(x, k.kurz, krajina);
  if (tabulka === "invoices")
    return {
      exchange_rate: k.kurz,
      exchange_rate_date: k.den,
      exchange_rate_source: k.zdroj,
      subtotal_eur: dom(s.zaklad),
      vat_total_eur: dom(s.dan),
      total_eur: dom(s.celkom),
    };
  if (tabulka === "purchase_invoices")
    return {
      exchange_rate: k.kurz,
      exchange_rate_source: k.zdroj,
      amount_without_vat_eur: dom(s.zaklad),
      vat_amount_eur: dom(s.dan),
    };
  return { exchange_rate: k.kurz, exchange_rate_date: k.den, exchange_rate_source: k.zdroj };
}

/**
 * Zmenila úprava bločku menu alebo deň nákupu? Vtedy pôvodný kurz neplatí —
 * bloček prepísaný z EUR na CZK by inak ostal bez kurzu a s inou menou či
 * dňom by niesol kurz iného dňa. Kurz zadaný v tej istej úprave má prednosť.
 */
export function kurzTrebaPrepocitat(povodny: Riadok | null | undefined, patch: Riadok): boolean {
  if (!povodny || !patch) return false;
  if ("exchange_rate" in patch) return false;
  const mena = (x: unknown) =>
    String(x ?? "")
      .trim()
      .toUpperCase();
  const den = (x: unknown) => String(x ?? "").slice(0, 10);
  const zmenaMeny = "currency" in patch && mena(patch.currency) !== mena(povodny.currency);
  const zmenaDna = "issue_date" in patch && den(patch.issue_date) !== den(povodny.issue_date);
  return zmenaMeny || zmenaDna;
}

/* ─── Kurz vystavenej faktúry po oprave ───────────────────────────────── */

type KurzDokladu = { kurz: number; den: string; zdroj: ZdrojKurzu };

/**
 * Ktorý kurz má faktúra po oprave. Platí ten, s ktorým bola vystavená, kým sa
 * nezmenil deň, ku ktorému sa kurz hľadá (dátum dodania / vystavenia).
 *
 * `denSaZmenil` povie volajúci porovnaním uložených dátumov faktúry pred
 * opravou a po nej. Deň čerstvo nájdeného kurzu na to nestačí: pri tom istom
 * dni dodania môže vyjsť iný (ECB kurz k hranici ešte nezverejnila, neskôr
 * áno) a faktúra by po oprave poznámky dostala iný kurz. Keď volajúci
 * nevie (`undefined`), rozhodne sa podľa dňa kurzu ako doteraz.
 *
 * Kurz z importu bez dňa (Pohoda, SuperFaktúra) sa bez zmeny dňa nemení —
 * nevieme, ku ktorému dňu patril. Predbežný kurz (DE, `ecb_predbezne`) sa
 * nahrádza vždy, keď je k dispozícii iný.
 */
export function kurzPoOprave(
  ulozeny: {
    exchange_rate?: unknown;
    exchange_rate_date?: unknown;
    exchange_rate_source?: unknown;
  },
  cerstvy: KurzDokladu | null,
  denSaZmenil?: boolean,
): KurzDokladu | null {
  const kurz = Number(ulozeny?.exchange_rate);
  const den = ulozeny?.exchange_rate_date ? String(ulozeny.exchange_rate_date).slice(0, 10) : "";
  const zdroj = (ulozeny?.exchange_rate_source ?? null) as ZdrojKurzu | null;
  const maUlozeny = Number.isFinite(kurz) && kurz > 0;
  if (!maUlozeny) return cerstvy;
  const ulozenyKurz: KurzDokladu = { kurz, den, zdroj: (zdroj ?? "ecb") as ZdrojKurzu };
  if (!cerstvy) return ulozenyKurz;
  if (zdroj === "ecb_predbezne") return cerstvy;
  if (denSaZmenil !== undefined) return denSaZmenil ? cerstvy : ulozenyKurz;
  if (!den || den === cerstvy.den) return ulozenyKurz;
  return cerstvy;
}

/** Deň, ku ktorému sa hľadá kurz faktúry: dodanie, inak vystavenie (`RRRR-MM-DD`). */
export function denKurzuFaktury(f: {
  delivery_date?: unknown;
  issue_date?: unknown;
}): string {
  return String(f?.delivery_date || f?.issue_date || "").slice(0, 10);
}

/**
 * Zmeny stĺpcov kurzu vystavenej faktúry — len tie, ktoré sa naozaj líšia.
 * Prázdny výsledok = nič nezapisovať (zámok obdobia ani história sa
 * zbytočne nespustia). Zdroj kurzu sa pri uloženom kurze z importu nedopĺňa.
 */
export function zmenyKurzuFaktury(
  r: Riadok,
  k: KurzDokladu,
  krajina: KrajinaKurzu,
): Riadok {
  const nove = stlpceKurzu("invoices", r, k, krajina);
  if (!k.den) delete nove.exchange_rate_date;
  if (Number(r?.exchange_rate) === k.kurz && (r?.exchange_rate_source ?? null) == null)
    delete nove.exchange_rate_source;
  const out: Riadok = {};
  for (const [kluc, hodnota] of Object.entries(nove)) {
    const stara = r?.[kluc];
    const rovnake =
      stara != null &&
      stara !== "" &&
      (typeof hodnota === "number"
        ? Math.abs(Number(stara) - hodnota) < 0.0000005
        : String(stara).slice(0, 10) === String(hodnota).slice(0, 10));
    if (!rovnake) out[kluc] = hodnota;
  }
  return out;
}

/** Doklad v domácej mene nemá niesť kurz ani sumy `*_eur` (po zmene meny na domácu). */
export function vycistenieKurzuFaktury(r: Riadok): Riadok {
  const out: Riadok = {};
  for (const k of [
    "exchange_rate",
    "exchange_rate_date",
    "exchange_rate_source",
    "subtotal_eur",
    "vat_total_eur",
    "total_eur",
  ])
    if (r?.[k] != null) out[k] = null;
  return out;
}
