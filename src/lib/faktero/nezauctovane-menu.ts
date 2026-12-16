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
*/
import { typZoznamuPrijatych, FILTER_PRIJATYCH_DANOVYCH } from "./prijaty-danovy-doklad";

export type DruhNezauctovanych =
  | "vydane"
  | "vydane_danove"
  | "dobropisy"
  | "prijate"
  | "prijate_danove";

export const DRUHY_NEZAUCTOVANYCH: readonly DruhNezauctovanych[] = [
  "vydane",
  "vydane_danove",
  "dobropisy",
  "prijate",
  "prijate_danove",
];

export type PoctyNezauctovanych = Record<DruhNezauctovanych, number>;

export const ZIADNE_NEZAUCTOVANE: PoctyNezauctovanych = {
  vydane: 0,
  vydane_danove: 0,
  dobropisy: 0,
  prijate: 0,
  prijate_danove: 0,
};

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
export function dotazNezauctovanych(supabase: any, companyId: string, druh: DruhNezauctovanych) {
  if (druh === "prijate" || druh === "prijate_danove") {
    return supabase
      .from("purchase_invoices")
      .select("id", { count: "exact", head: true })
      .eq("company_id", companyId)
      .eq("type", typZoznamuPrijatych(druh === "prijate_danove" ? FILTER_PRIJATYCH_DANOVYCH : undefined))
      .is("deleted_at", null)
      .is("zauctovane_at", null)
      .is("exported_at", null);
  }
  return supabase
    .from("invoices")
    .select("id", { count: "exact", head: true })
    .eq("company_id", companyId)
    .in("type", TYPY_VYDANYCH[druh])
    .is("deleted_at", null)
    .is("zauctovane_at", null)
    // Odovzdaný do účtovníctva = zaúčtovaný (Jarmila 16. 12. 2026).
    .is("exported_at", null)
    .not("status", "in", "(draft,cancelled)");
}

/** Všetky počty naraz; chyba jedného dotazu (napr. bez práva na agendu) = 0. */
export async function poctyNezauctovanych(supabase: any, companyId: string): Promise<PoctyNezauctovanych> {
  const vysledky = await Promise.all(
    DRUHY_NEZAUCTOVANYCH.map((d) => dotazNezauctovanych(supabase, companyId, d)),
  );
  const out = { ...ZIADNE_NEZAUCTOVANE };
  DRUHY_NEZAUCTOVANYCH.forEach((d, i) => {
    const r = vysledky[i] as { count?: number | null; error?: unknown };
    out[d] = r?.error ? 0 : (r?.count ?? 0);
  });
  return out;
}

/** Filter zoznamu, ktorý ukáže práve to, čo odznak počíta. */
export const FILTER_NEZAUCTOVANYCH = { zauct: "nie" } as const;

/**
 * Parametre odkazu záložky: s odznakom rovno s filtrom Nezaúčtované, bez
 * odznaku tak, ako je záložka v menu (ostatné filtre z `search` ostávajú).
 */
export function searchSOdznakom(
  search: Record<string, unknown> | undefined,
  pocet: number | undefined,
): Record<string, unknown> | undefined {
  if (!pocet) return search;
  return { ...(search ?? {}), f: { ...FILTER_NEZAUCTOVANYCH } };
}
