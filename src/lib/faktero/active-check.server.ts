/**
 * Server-only kontrola predplatného.
 *
 * Od 16. 12. 2026 (Tony + Patrik): po skončení predplatného sa dá zapisovať
 * vo všetkých agendách a stiahnuť sa dá všetko (PDF, ISDOC, XML, ZIP, exporty
 * do účtovníctva, konektor Pohody). Zablokované je len ODOSIELANIE dokladov —
 * e-mail odberateľovi, eFaktúra, upomienky, žiadosť o schválenie, odovzdanie
 * účtovníkovi mailom, zdieľanie z appky a verejný odkaz pre odberateľa.
 * Odoslanie strážia `assertOdoslaniePovolene` / `jeOdoslaniePovolene`
 * (druh 'vystup' v `faktero_can_write`). `assertCompanyActive` ostáva pre
 * zápisy a stav predplatného už nekontroluje (limity tarify stráži databáza).
 */
import { supabaseAdmin } from "@/integrations/supabase/client.server";

export class PlanInactiveError extends Error {
  code = "plan_inactive" as const;
  constructor(
    sprava = "Predplatné firmy skončilo — doklady môžete ďalej vystavovať, upravovať a sťahovať, ale odoslať ich pôjde až po obnovení predplatného.",
  ) {
    super(sprava);
  }
}

async function moze(companyId: string, kind: string): Promise<boolean> {
  const { data, error } = await supabaseAdmin.rpc("faktero_can_write", {
    _company_id: companyId,
    _kind: kind,
  });
  if (error) throw error;
  return data === true;
}

/** Zápis (vystavenie, úprava, úhrada…) — po 16. 12. 2026 povolený aj bez predplatného. */
export async function assertCompanyActive(companyId: string): Promise<void> {
  if (!(await moze(companyId, "invoice_mutate"))) throw new PlanInactiveError();
}

export async function isCompanyActive(companyId: string): Promise<boolean> {
  return moze(companyId, "invoice_mutate");
}

/** Odoslanie dokladu (e-mail, eFaktúra, upomienka, verejný odkaz…). Stiahnutie sa nestráži. */
export async function assertOdoslaniePovolene(companyId: string): Promise<void> {
  if (!(await moze(companyId, "vystup"))) throw new PlanInactiveError();
}

export async function jeOdoslaniePovolene(companyId: string): Promise<boolean> {
  return moze(companyId, "vystup");
}
