/**
 * Platiaci zákazník — firma s aktívnym plateným predplatným (Tony 9. 12. 2026).
 *
 * Platiacim sa na dokladoch nezobrazuje značka „Vystavené cez Faktero —
 * faktero.sk“ (PDF, verejná stránka faktúry a ponuky). Verzia zadarmo ju má
 * ďalej. Platiaci je len ten, kto za plán naozaj platí:
 *  - stav `active` alebo `past_due` (pri `past_due` sa ešte len opakuje
 *    strhnutie platby — predplatné stále beží),
 *  - plán Premium alebo Enterprise (Starter je zadarmo),
 *  - nie `is_post_trial_free` (po skúšobnej dobe spadol na Starter),
 *  - `free_forever` (plán pridelený zadarmo adminom) sa počíta ako platiaci —
 *    Patrik 9. 12. 2026 (voľba „a“),
 *  - skúšobná doba (`trialing`) sa za platenie nepočíta.
 */
export type PredplatneNaZnacku = {
  status?: string | null;
  plan?: string | null;
  is_post_trial_free?: boolean | null;
  free_forever?: boolean | null;
} | null | undefined;

const PLATENE_PLANY = new Set(["premium", "enterprise"]);

export function jePlatiaci(sub: PredplatneNaZnacku): boolean {
  if (!sub) return false;
  const stav = String(sub.status ?? "");
  if (stav !== "active" && stav !== "past_due") return false;
  if (!PLATENE_PLANY.has(String(sub.plan ?? "").toLowerCase())) return false;
  if (sub.is_post_trial_free) return false;
  return true;
}
