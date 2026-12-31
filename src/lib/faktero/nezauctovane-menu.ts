/*
  Počty nezaúčtovaných dokladov pri záložkách Fakturácie (Jarmila 15. 12. 2026).

  Odznak pri záložke musí ukázať presne toľko, koľko ukáže tá istá záložka
  s filtrom Zaúčtovanie → Nezaúčtované (`?f[zauct]=nie`). Podmienky sú preto
  odpísané zo zoznamov:

  - vydané (`invoices`, faktury.index.tsx): typ podľa záložky, nezmazané,
    `zauctovane_at is null`, bez konceptov a storien;
  - prijaté (`purchase_invoices`, prijate-faktury.index.tsx): typ podľa
    záložky, nezmazané, `zauctovane_at is null` (pouziFiltrePrijatych —
    filter tam koncept ani storno nevylučuje, tak ani odznak).

  Zálohové faktúry (proforma) sa neúčtujú — ich zoznamy filter Zaúčtovanie
  nemajú, preto ani odznak. Prijaté bločky majú vlastný počet (nespracované).

  Firma s účtovníkom (Patrik 17. 12. 2026, požiadavka Timotey): ak má firma
  aspoň jedného člena s rolou `accountant` (`company_users`), počíta sa doklad,
  kým ho tlačidlom Zaúčtovať nezaúčtuje človek s touto rolou V TEJ firme
  (`zauctoval` ∈ účtovníci firmy). Zaúčtovanie automatom (`zauctoval` null),
  konateľom či adminom ho z čísla nezoberie. Odovzdaný do účtovníctva
  (`exported_at`) sa nepočíta ani tu. Prijaté bločky vtedy ukazujú
  spracované bločky, ktoré účtovník ešte nezaúčtoval (záložka Spracované);
  bez účtovníka ostáva všetko ako doteraz. Odkaz z čísla otvorí filter
  `?f[zauct]=uctovnik` (FILTER_PRE_UCTOVNIKA) — ukáže presne tie isté doklady.

  Klik na názov záložky otvára celý zoznam bez filtra; filter použije len klik
  priamo na číslo v odznaku (samostatný odkaz) — Patrik 31. 12. 2026.
*/
import { typZoznamuPrijatych, FILTER_PRIJATYCH_DANOVYCH } from "./prijaty-danovy-doklad";

export type DruhNezauctovanych =
  | "vydane"
  | "vydane_danove"
  | "dobropisy"
  | "prijate"
  | "prijate_danove"
  | "blocky";

export const DRUHY_NEZAUCTOVANYCH: readonly DruhNezauctovanych[] = [
  "vydane",
  "vydane_danove",
  "dobropisy",
  "prijate",
  "prijate_danove",
  "blocky",
];

export type PoctyNezauctovanych = Record<DruhNezauctovanych, number> & {
  /** Firma má účtovníka — čísla počítajú „nezaúčtované účtovníkom“. */
  preUctovnika?: boolean;
};

export const ZIADNE_NEZAUCTOVANE: PoctyNezauctovanych = {
  vydane: 0,
  vydane_danove: 0,
  dobropisy: 0,
  prijate: 0,
  prijate_danove: 0,
  blocky: 0,
  preUctovnika: false,
};

/** Rola účtovníka v `company_users`. */
export const ROLA_UCTOVNIKA = "accountant";

/** Hodnota filtra Zaúčtovanie: nezaúčtované človekom v roli účtovníka. */
export const FILTER_PRE_UCTOVNIKA = "uctovnik";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Id ľudí v roli účtovníka v danej firme (rola v TEJ firme — účtovník môže
 * byť v inej firme konateľom). Chyba = prázdne pole, teda správanie ako bez
 * účtovníka.
 */
export async function uctovniciFirmy(supabase: any, companyId: string): Promise<string[]> {
  const { data, error } = await supabase
    .from("company_users")
    .select("user_id")
    .eq("company_id", companyId)
    .eq("role", ROLA_UCTOVNIKA);
  if (error) return [];
  return [
    ...new Set(
      ((data ?? []) as { user_id?: string | null }[])
        .map((r) => String(r.user_id ?? ""))
        .filter((id) => UUID.test(id)),
    ),
  ].sort();
}

/**
 * Podmienka PostgREST `or`: doklad nezaúčtoval nikto z účtovníkov firmy
 * (nezaúčtovaný, zaúčtovaný automatom alebo iným človekom). Bez účtovníkov
 * = obyčajné nezaúčtované.
 */
export function orNezauctovanychUctovnikom(uctovnici: readonly string[]): string {
  const ids = uctovnici.filter((id) => UUID.test(id));
  if (!ids.length) return "zauctovane_at.is.null";
  return `zauctovane_at.is.null,zauctoval.is.null,zauctoval.not.in.(${ids.join(",")})`;
}

/** Stavy bločkov záložky Spracované (= Fakturácia → Prijaté bločky). */
const STAVY_SPRACOVANYCH_BLOCKOV = ["processed", "exported"];

/** Typy vydaných dokladov záložky — rovnaké ako `equals` v zozname faktúr. */
const TYPY_VYDANYCH: Record<"vydane" | "vydane_danove" | "dobropisy", string[]> = {
  vydane: ["regular"],
  vydane_danove: ["advance_payment"],
  dobropisy: ["credit_note", "debit_note"],
};

/**
 * Dotaz na počet (bez riadkov — `head: true`, strop 1 000 riadkov sa ho
 * netýka). Volá sa prihláseným klientom, takže platí RLS aj vlastný prístup.
 */
export function dotazNezauctovanych(
  supabase: any,
  companyId: string,
  druh: DruhNezauctovanych,
  uctovnici: readonly string[] = [],
) {
  // S účtovníkom: nezaúčtované účtovníkom; bez neho ako doteraz.
  const nezauct = (q: any) =>
    uctovnici.length ? q.or(orNezauctovanychUctovnikom(uctovnici)) : q.is("zauctovane_at", null);
  if (druh === "blocky") {
    return nezauct(
      supabase
        .from("expense_documents")
        .select("id", { count: "exact", head: true })
        .eq("company_id", companyId)
        .in("status", STAVY_SPRACOVANYCH_BLOCKOV),
    ).is("exported_at", null);
  }
  if (druh === "prijate" || druh === "prijate_danove") {
    return nezauct(
      supabase
        .from("purchase_invoices")
        .select("id", { count: "exact", head: true })
        .eq("company_id", companyId)
        .eq("type", typZoznamuPrijatych(druh === "prijate_danove" ? FILTER_PRIJATYCH_DANOVYCH : undefined))
        .is("deleted_at", null),
    ).is("exported_at", null);
  }
  return (
    nezauct(
      supabase
        .from("invoices")
        .select("id", { count: "exact", head: true })
        .eq("company_id", companyId)
        .in("type", TYPY_VYDANYCH[druh])
        .is("deleted_at", null),
    )
      // Odovzdaný do účtovníctva = zaúčtovaný (Jarmila 16. 12. 2026).
      .is("exported_at", null)
      .not("status", "in", "(draft,cancelled)")
  );
}

/**
 * Všetky počty naraz; chyba jedného dotazu (napr. bez práva na agendu) = 0.
 * Bločky sa rátajú len vo firme s účtovníkom — bez neho majú Prijaté bločky
 * svoj doterajší počet (nespracované).
 */
export async function poctyNezauctovanych(supabase: any, companyId: string): Promise<PoctyNezauctovanych> {
  const uctovnici = await uctovniciFirmy(supabase, companyId);
  const preUctovnika = uctovnici.length > 0;
  const druhy = DRUHY_NEZAUCTOVANYCH.filter((d) => d !== "blocky" || preUctovnika);
  const vysledky = await Promise.all(druhy.map((d) => dotazNezauctovanych(supabase, companyId, d, uctovnici)));
  const out: PoctyNezauctovanych = { ...ZIADNE_NEZAUCTOVANE, preUctovnika };
  druhy.forEach((d, i) => {
    const r = vysledky[i] as { count?: number | null; error?: unknown };
    out[d] = r?.error ? 0 : (r?.count ?? 0);
  });
  return out;
}

/** Filter zoznamu, ktorý ukáže práve to, čo odznak počíta (firma bez účtovníka). */
export const FILTER_NEZAUCTOVANYCH = { zauct: "nie" } as const;

export type FilterOdznaku = "nie" | typeof FILTER_PRE_UCTOVNIKA;

/**
 * Akým filtrom Zaúčtovanie otvoriť záložku s odznakom — `null` = záložka
 * odznak nezaúčtovaných nemá (Prijaté bločky vo firme bez účtovníka ukazujú
 * nespracované, ako doteraz).
 */
/** Text pri čísle (bublina, čítačka): vo firme s účtovníkom „Nové pre účtovníka“ (Patrik 17. 12. 2026). */
export function popisOdznakuKluc(f: FilterOdznaku): "Nové pre účtovníka: {n}" | "Nezaúčtované: {n}" {
  return f === FILTER_PRE_UCTOVNIKA ? "Nové pre účtovníka: {n}" : "Nezaúčtované: {n}";
}

/** Bublina čísla v menu — číslo je odkaz na filter (Patrik 31. 12. 2026). */
export function popisOdkazuOdznakuKluc(f: FilterOdznaku): "Zobraziť nové pre účtovníka" | "Zobraziť nezaúčtované" {
  return f === FILTER_PRE_UCTOVNIKA ? "Zobraziť nové pre účtovníka" : "Zobraziť nezaúčtované";
}

export function filterOdznaku(
  druh: DruhNezauctovanych | undefined,
  pocty: Pick<PoctyNezauctovanych, "preUctovnika"> | undefined,
): FilterOdznaku | null {
  if (!druh) return null;
  if (pocty?.preUctovnika) return FILTER_PRE_UCTOVNIKA;
  return druh === "blocky" ? null : "nie";
}

/**
 * Parametre odkazu ČÍSLA v odznaku: filter Nezaúčtované (vo firme s účtovníkom
 * „nezaúčtované účtovníkom“), ostatné parametre z `search` ostávajú. Názov
 * záložky otvára zoznam bez filtra — po zrušení filtra sa pri ďalšom otvorení
 * z menu nevracal (Tony; Patrik 31. 12. 2026). Bez počtu = `search` ako je.
 */
export function searchSOdznakom(
  search: Record<string, unknown> | undefined,
  pocet: number | undefined,
  filter: FilterOdznaku = "nie",
): Record<string, unknown> | undefined {
  if (!pocet) return search;
  return { ...(search ?? {}), f: { zauct: filter } };
}
