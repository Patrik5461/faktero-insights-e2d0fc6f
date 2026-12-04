/*
  Odpoveď na prijatú eFaktúru — server (FAK-689). Pravidlá a texty sú
  v `odpoved-efaktury.ts`.

  Postup `odpovedzNaEfakturu`:
   1. práva: oblasť Doklady s úpravou (`overPristup`), dôvod pri odmietnutí,
   2. prijatá eFaktúra firmy (kanál Peppol) a doterajšia odpoveď —
      rovnaký stav, ktorý už odišiel, sa vráti bez volania ePoštáka,
   3. zaevidovaná faktúra: odmietnuť sa nedá zaúčtovanú/odovzdanú,
      zaplatenú hlásiť len uhradenú,
   4. ePošták `documents/{id}/respond` so stabilným `Idempotency-Key`,
   5. zápis odpovede (servisným kľúčom — prehliadač do tabuľky nepíše),
      príznak na prijatej faktúre a audit.

  Zlyhané odoslanie (sieť, 5xx) sa uloží ako `failed` — odmietnutie aj tak
  zablokuje zaúčtovanie a v detaile je „Skúsiť znova“ (ten istý kľúč).
*/
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  KOD_ODPOVEDE,
  NEDA_SA_ODMIETNUT,
  ZAPLATENA_LEN_UHRADENA,
  dorucenieZOdpovede,
  jeOdoslana,
  jeUzZauctovana,
  klucOdpovede,
  overDovod,
  prekazkaZmeny,
  schvalenieZOdpovede,
  schvaleniePriZaevidovani,
  type DorucenieOdpovede,
  type StavOdpovede,
} from "./odpoved-efaktury";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Klient = any;

export const AKCIA_ODPOVED = "efaktura_odpoved";

export type VysledokOdpovede = {
  stav: StavOdpovede;
  dorucenie: DorucenieOdpovede;
  chyba: string | null;
  odoslana_at: string | null;
  /** Odpoveď už odišla skôr — ePošták sa nevolal. */
  idempotentne: boolean;
};

type Vstup = {
  companyId: string;
  /** Id riadku `efaktura_received_documents`. */
  dokumentId: string;
  stav: StavOdpovede;
  dovod?: string | null;
  /** Len pri `accepted`: `false` = schváliť len vo Fakteri, dodávateľovi nič. */
  odoslat?: boolean;
};

function db(): Klient {
  return supabaseAdmin as Klient;
}

/** Id dokladu u ePoštáka: uložené pri príjme, inak dohľadané podľa značky. */
async function epostakIdDokladu(doklad: Record<string, any>, firmId: string): Promise<string> {
  const p = (doklad.parsed_data ?? {}) as Record<string, unknown>;
  if (typeof p.epostakDocumentId === "string" && p.epostakDocumentId) return p.epostakDocumentId;
  const znacka = typeof p.providerMessageId === "string" ? p.providerMessageId : "";
  if (!znacka) throw new Error("Pri tejto eFaktúre chýba označenie dokladu u ePoštáka — odpoveď sa nedá poslať.");
  const { najdiIdPrijatejUEPostaka } = await import("./epostak.server");
  const id = await najdiIdPrijatejUEPostaka(firmId, znacka);
  if (!id) throw new Error("ePošták túto eFaktúru už nemá v zozname prijatých — odpoveď sa nedá poslať.");
  // Nabudúce bez hľadania.
  await db()
    .from("efaktura_received_documents")
    .update({ parsed_data: { ...p, epostakDocumentId: id } })
    .eq("id", doklad.id);
  return id;
}

export async function odpovedzNaEfakturu(
  ctx: { supabase: Klient; userId: string },
  a: Vstup,
): Promise<VysledokOdpovede> {
  const { overPristup } = await import("../over-pristup");
  await overPristup(ctx, a.companyId, { oblast: "doklady", zapis: true });
  const dovod = overDovod(a.stav, a.dovod);
  const odoslat = a.stav === "accepted" ? a.odoslat !== false : true;

  const { data: doklad, error } = await db()
    .from("efaktura_received_documents")
    .select("id, company_id, channel, parsed_data, matched_supplier_invoice_id, nespracovany_id, document_number")
    .eq("id", a.dokumentId)
    .eq("company_id", a.companyId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!doklad) throw new Error("Prijatá eFaktúra sa nenašla.");
  if (doklad.channel !== "peppol")
    throw new Error("Odpoveď dodávateľovi sa dá poslať len na eFaktúru prijatú cez Peppol.");

  const { data: stara } = await db()
    .from("efaktura_odpovede")
    .select("*")
    .eq("received_id", doklad.id)
    .maybeSingle();
  const prekazka = prekazkaZmeny(stara, a.stav);
  if (prekazka) throw new Error(prekazka);
  if (stara && jeOdoslana(stara) && stara.stav === a.stav) {
    return {
      stav: a.stav,
      dorucenie: stara.dorucenie,
      chyba: stara.chyba ?? null,
      odoslana_at: stara.odoslana_at ?? null,
      idempotentne: true,
    };
  }

  // Zaevidovaná prijatá faktúra.
  let prijata: Record<string, any> | null = null;
  if (doklad.matched_supplier_invoice_id) {
    const { data } = await db()
      .from("purchase_invoices")
      .select("id, company_id, status, zauctovane_at, exported_at, locked_at, deleted_at, efaktura_schvalenie")
      .eq("id", doklad.matched_supplier_invoice_id)
      .eq("company_id", a.companyId)
      .maybeSingle();
    prijata = data && !data.deleted_at ? data : null;
  }
  if (a.stav === "rejected" && jeUzZauctovana(prijata)) throw new Error(NEDA_SA_ODMIETNUT);
  if (a.stav === "paid" && prijata?.status !== "paid") throw new Error(ZAPLATENA_LEN_UHRADENA);

  // Odoslanie cez ePošták.
  let dorucenie: DorucenieOdpovede = "neodoslane";
  let chyba: string | null = null;
  let peppolId: string | null = null;
  let epostakId: string | null = stara?.epostak_document_id ?? null;
  let odoslanaAt: string | null = null;
  if (odoslat) {
    const { zastavAkTestovacia } = await import("@/lib/faktero/testovacia-firma.server");
    await zastavAkTestovacia(
      a.companyId,
      "Testovacia firma — odpoveď dodávateľovi sa neodoslala (náhľad).",
      db(),
    );
    const { data: profil } = await db()
      .from("efaktura_profiles")
      .select("epostak_firm_id")
      .eq("company_id", a.companyId)
      .maybeSingle();
    if (!profil?.epostak_firm_id)
      throw new Error("Firma nie je spárovaná s ePoštákom — odpoveď dodávateľovi sa nedá poslať.");
    try {
      epostakId = epostakId ?? (await epostakIdDokladu(doklad, profil.epostak_firm_id));
      const { odpovedzNaPrijatuUEPostaka } = await import("./epostak.server");
      const r = await odpovedzNaPrijatuUEPostaka(
        epostakId,
        profil.epostak_firm_id,
        { status: KOD_ODPOVEDE[a.stav], ...(dovod ? { note: dovod } : {}) },
        klucOdpovede(doklad.id, a.stav),
      );
      dorucenie = dorucenieZOdpovede(r);
      chyba = r?.dispatchError ? String(r.dispatchError).slice(0, 500) : null;
      peppolId = r?.peppolMessageId ?? null;
      odoslanaAt = r?.respondedAt ?? new Date().toISOString();
    } catch (e) {
      dorucenie = "failed";
      chyba = String((e as Error)?.message ?? e).slice(0, 500);
    }
  }

  const teraz = new Date().toISOString();
  const zaznam = {
    stav: a.stav,
    dovod,
    dorucenie,
    chyba,
    kto: ctx.userId,
    kedy: teraz,
  };
  const historia = [...(Array.isArray(stara?.historia) ? stara.historia : []), zaznam].slice(-50);
  const { error: chybaZapisu } = await db()
    .from("efaktura_odpovede")
    .upsert(
      {
        company_id: a.companyId,
        received_id: doklad.id,
        purchase_invoice_id: prijata?.id ?? null,
        stav: a.stav,
        dovod,
        odoslat,
        dorucenie,
        chyba,
        peppol_message_id: peppolId,
        epostak_document_id: epostakId,
        odoslana_at: odoslanaAt,
        odpovedal: ctx.userId,
        historia,
        updated_at: teraz,
      },
      { onConflict: "received_id" },
    );
  if (chybaZapisu) throw new Error(chybaZapisu.message);

  // Príznak na prijatej faktúre (blokovanie zaúčtovania).
  if (prijata) {
    const nove = schvalenieZOdpovede(a.stav, prijata.efaktura_schvalenie);
    if (nove !== undefined && nove !== prijata.efaktura_schvalenie) {
      const zmena: Record<string, unknown> = { efaktura_schvalenie: nove };
      // Schválená sa vráti do fronty automatického zaúčtovania.
      if (nove === "schvalena") zmena.auto_uctovanie_at = null;
      let q = db().from("purchase_invoices").update(zmena).eq("id", prijata.id);
      // Odmietnuť len nezaúčtovanú — medzitým ju mohol zaúčtovať automat.
      if (nove === "odmietnuta") q = q.is("zauctovane_at", null).is("exported_at", null);
      const { error: e } = await q;
      if (e) console.warn("[efaktura-odpoved] príznak faktúry:", e.message);
    }
  }

  const { error: chybaAuditu } = await db().from("platform_audit_logs").insert({
    admin_user_id: ctx.userId,
    action: AKCIA_ODPOVED,
    entity_type: "efaktura_received_documents",
    entity_id: doklad.id,
    metadata: {
      company_id: a.companyId,
      stav: a.stav,
      dorucenie,
      odoslat,
      purchase_invoice_id: prijata?.id ?? null,
      chyba,
    },
  });
  if (chybaAuditu) console.warn("[efaktura-odpoved] audit:", chybaAuditu.message);

  return { stav: a.stav, dorucenie, chyba, odoslana_at: odoslanaAt, idempotentne: false };
}

/**
 * Po zaevidovaní prijatej eFaktúry (aj cez Nespracované): nastaví príznak
 * schválenia podľa už odoslanej odpovede alebo nastavenia firmy „najprv
 * schváliť“. Zaúčtovanú či odovzdanú faktúru (pripojenie k existujúcej)
 * nemení. Chyba zaevidovanie nezhodí.
 */
export async function oznacPoZaevidovani(
  companyId: string,
  receivedId: string,
  purchaseInvoiceId: string,
): Promise<void> {
  try {
    const [{ data: odpoved }, { data: profil }, { data: prijata }] = await Promise.all([
      db().from("efaktura_odpovede").select("stav").eq("received_id", receivedId).maybeSingle(),
      db().from("efaktura_profiles").select("prijem_schvalit").eq("company_id", companyId).maybeSingle(),
      db()
        .from("purchase_invoices")
        .select("id, zauctovane_at, exported_at, locked_at, efaktura_schvalenie")
        .eq("id", purchaseInvoiceId)
        .eq("company_id", companyId)
        .maybeSingle(),
    ]);
    if (!prijata || jeUzZauctovana(prijata) || prijata.efaktura_schvalenie) return;
    const nove = schvaleniePriZaevidovani(odpoved, profil?.prijem_schvalit === true);
    if (!nove) return;
    await db()
      .from("purchase_invoices")
      .update({ efaktura_schvalenie: nove })
      .eq("id", purchaseInvoiceId)
      .is("zauctovane_at", null)
      .is("exported_at", null);
    if (odpoved) {
      await db()
        .from("efaktura_odpovede")
        .update({ purchase_invoice_id: purchaseInvoiceId })
        .eq("received_id", receivedId);
    }
  } catch (e) {
    console.warn("[efaktura-odpoved] po zaevidovaní:", String((e as Error)?.message ?? e).slice(0, 300));
  }
}
