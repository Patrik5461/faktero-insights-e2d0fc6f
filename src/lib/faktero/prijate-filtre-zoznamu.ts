/*
  Filtre Zaúčtovanie a Úhrada pre zoznamy prijatých faktúr a prijatých
  zálohových faktúr (`purchase_invoices`) — idú priamo do dotazu, nie len
  v pamäti (strop 1 000 riadkov na požiadavku).

  V adrese:
    ?f[zauct]=ano|nie|uctovnik        — zaúčtované (`zauctovane_at`); uctovnik = nezaúčtované účtovníkom
    ?f[uhrada]=hotovost|karta|prevod  — spôsob úhrady (`payment_method`)

  Prijatá faktúra má kódy z formulára (prevod, hotovost, karta, dobierka,
  inkaso, zaloha, zapocet); z API a starších importov prídu aj anglické
  (bank_transfer, cash, card). Bez spôsobu úhrady sa platí prevodom.
*/

import { FILTER_PRE_UCTOVNIKA, orNezauctovanychUctovnikom } from "./nezauctovane-menu";

export type FilterUhrady = "hotovost" | "karta" | "prevod";

export const KODY_UHRADY: Record<FilterUhrady, string[]> = {
  hotovost: ["hotovost", "cash"],
  karta: ["karta", "card", "credit_card"],
  prevod: ["prevod", "bank_transfer", "transfer"],
};

export function jeFilterUhrady(v: unknown): v is FilterUhrady {
  return v === "hotovost" || v === "karta" || v === "prevod";
}

/** Podmienka PostgREST `or` pre spôsob úhrady (prevod berie aj prázdny). */
export function podmienkaUhrady(uhrada: FilterUhrady): string {
  const kody = `payment_method.in.(${KODY_UHRADY[uhrada].join(",")})`;
  return uhrada === "prevod" ? `payment_method.is.null,${kody}` : kody;
}

/**
 * Premietne Zaúčtovanie a Úhradu do dotazu Supabase. `uctovnik` = nezaúčtované
 * človekom v roli účtovníka (odznak v menu vo firme s účtovníkom,
 * nezauctovane-menu.ts); `uctovnici` sú id účtovníkov firmy.
 */
export function pouziFiltrePrijatych<Q>(
  q: Q,
  f: { zauct?: string | null; uhrada?: string | null; uctovnici?: readonly string[] | null },
): Q {
  let d: any = q;
  // Odovzdaný do účtovníctva = zaúčtovaný (jednotný stav „Zaúčtované“, Jarmila 16. 12. 2026).
  if (f.zauct === "ano") d = d.or("zauctovane_at.not.is.null,exported_at.not.is.null");
  else if (f.zauct === "nie") d = d.is("zauctovane_at", null).is("exported_at", null);
  else if (f.zauct === FILTER_PRE_UCTOVNIKA)
    d = d.or(orNezauctovanychUctovnikom(f.uctovnici ?? [])).is("exported_at", null);
  if (jeFilterUhrady(f.uhrada)) d = d.or(podmienkaUhrady(f.uhrada));
  return d as Q;
}
