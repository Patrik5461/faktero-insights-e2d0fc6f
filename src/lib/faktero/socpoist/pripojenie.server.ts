/*
  Pripojenie firmy k SP: načítanie tokenu (dešifruje DB funkcia, len servisná
  rola), klient s ukladaním rotovaného tokenu a času použitia, zápis stavu.
  Volá sa až po overPristup (robí volajúci). Testovacia firma sa do SP
  nepripája — nič nejde von.
*/
import { SpKlient } from "./klient.server";
import { jeChybaTokenu, popisChybySp } from "./chyby";
import { koniecTokenu, platnostTokenu, teloTokenu } from "./token";

/** Stĺpce pripojenia, ktoré smie vidieť prehliadač (token_enc medzi nimi nie je). */
export const STLPCE_PRIPOJENIA =
  "id, company_id, vs, kod_reg_szco, token_koniec, token_vydany_at, token_plati_do, token_pouzity_at, token_vlozeny_at, stav, posledna_chyba, ping_at, ping_ok_at, auto_sync, sync_stav, sync_zacate_at, sync_at, sync_chyba, saldo, saldo_at, chyby_pocet, created_at, updated_at";

export type RiadokPripojenia = {
  id: string;
  company_id: string;
  vs: string | null;
  kod_reg_szco: string | null;
  token_koniec: string | null;
  token_vydany_at: string | null;
  token_plati_do: string | null;
  token_pouzity_at: string | null;
  token_vlozeny_at: string | null;
  stav: "nove" | "ok" | "chyba" | "token";
  posledna_chyba: string | null;
  ping_at: string | null;
  ping_ok_at: string | null;
  auto_sync: boolean;
  sync_stav: "necinne" | "prebieha" | "ok" | "chyba" | "ciastocne";
  sync_zacate_at: string | null;
  sync_at: string | null;
  sync_chyba: string | null;
  saldo: number | null;
  saldo_at: string | null;
  chyby_pocet: number;
  created_at: string;
  updated_at: string;
};

/** Adresy SP — v produkcii vždy ostré; pre lokálne skúšky sa dajú presmerovať na podvrh (nie v produkcii). */
function adresy(): { api?: string; idm?: string } {
  if (process.env.NODE_ENV === "production") return {};
  return {
    api: process.env.SOCPOIST_API_URL || undefined,
    idm: process.env.SOCPOIST_IDM_URL || undefined,
  };
}

export async function admin(): Promise<any> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  // Tabuľky sp_* ešte nie sú vo vygenerovaných typoch (migrácia 20261208220000).
  return supabaseAdmin as any;
}

export async function nacitajPripojenie(db: any, companyId: string): Promise<RiadokPripojenia | null> {
  const { data, error } = await db
    .from("sp_pripojenia")
    .select(STLPCE_PRIPOJENIA)
    .eq("company_id", companyId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return (data as RiadokPripojenia | null) ?? null;
}

export async function zastavTestovaciu(companyId: string) {
  const { zastavAkTestovacia } = await import("../testovacia-firma.server");
  await zastavAkTestovacia(
    companyId,
    "Testovacia firma — do Sociálnej poisťovne sa z testovacej firmy nič neposiela.",
  );
}

/** Uloží (zašifruje) nový OFFLINE token a údaje o jeho platnosti. */
export async function ulozToken(db: any, companyId: string, token: string, userId: string | null) {
  const telo = teloTokenu(token);
  const p = platnostTokenu(telo, null, new Date().toISOString());
  const { error } = await db.from("sp_pripojenia").upsert(
    {
      company_id: companyId,
      token_koniec: koniecTokenu(token),
      token_vydany_at: p.vydanyAt,
      token_plati_do: p.platiDo,
      token_pouzity_at: null,
      token_vlozeny_at: new Date().toISOString(),
      token_vlozil: userId,
      stav: "nove",
      posledna_chyba: null,
      ...(userId ? { created_by: userId } : {}),
    },
    { onConflict: "company_id" },
  );
  if (error) throw new Error(error.message);
  const { error: e2 } = await db.rpc("sp_uloz_token", { _company_id: companyId, _token: token });
  if (e2) throw new Error(e2.message);
}

/** Klient SP pre firmu. Bez tokenu vyhodí zrozumiteľnú chybu. */
export async function klientFirmy(db: any, companyId: string, moznosti: { fetch?: typeof fetch } = {}) {
  const { data: token, error } = await db.rpc("sp_token", { _company_id: companyId });
  if (error) throw new Error(error.message);
  if (!token) throw new Error("Firma nemá pripojenú Sociálnu poisťovňu — vložte OFFLINE token v Nastaveniach.");
  return new SpKlient({
    offlineToken: String(token),
    kluc: companyId,
    fetch: moznosti.fetch,
    ...adresy(),
    naPouzitieTokenu: async () => {
      await db
        .from("sp_pripojenia")
        .update({ token_pouzity_at: new Date().toISOString() })
        .eq("company_id", companyId);
    },
    naNovyOfflineToken: async (novy) => {
      // Rotovaný token — od teraz platí ten (starý môže IDM zneplatniť).
      const p = platnostTokenu(teloTokenu(novy), new Date().toISOString(), null);
      await db.rpc("sp_uloz_token", { _company_id: companyId, _token: novy });
      await db
        .from("sp_pripojenia")
        .update({
          token_koniec: koniecTokenu(novy),
          ...(p.platiDo ? { token_plati_do: p.platiDo } : {}),
        })
        .eq("company_id", companyId);
    },
  });
}

/** Zapíše výsledok volania do stavu pripojenia (token odmietnutý → stav „token“). */
export async function zapisStav(db: any, companyId: string, chyba: unknown | null, ping = false) {
  const teraz = new Date().toISOString();
  const zmena: Record<string, unknown> = chyba
    ? { stav: jeChybaTokenu(chyba) ? "token" : "chyba", posledna_chyba: popisChybySp(chyba).slice(0, 500) }
    : { stav: "ok", posledna_chyba: null };
  if (ping) {
    zmena.ping_at = teraz;
    if (!chyba) zmena.ping_ok_at = teraz;
  }
  await db.from("sp_pripojenia").update(zmena).eq("company_id", companyId);
}

/** Overenie pripojenia (ping) so zápisom stavu. */
export async function overPripojenie(db: any, companyId: string, moznosti: { fetch?: typeof fetch } = {}) {
  try {
    const klient = await klientFirmy(db, companyId, moznosti);
    const odpoved = await klient.ping();
    await zapisStav(db, companyId, null, true);
    return { ok: true as const, odpoved };
  } catch (e) {
    await zapisStav(db, companyId, e, true);
    return { ok: false as const, chyba: popisChybySp(e), token: jeChybaTokenu(e) };
  }
}
