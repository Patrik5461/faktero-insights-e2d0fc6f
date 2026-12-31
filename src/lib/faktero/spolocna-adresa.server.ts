/*
  Načítanie a založenie spoločnej adresy firmy na doklady. Výber je čistá
  funkcia v `spolocna-adresa.ts`; tu sa len číta a lenivo zakladá.
  Volať len po `overPristup` — píše sa servisným kľúčom.

  Kód beží aj pred migráciou `20261231140000_spolocna_adresa_dokladov`
  (stĺpec `je_spolocna` ešte neexistuje) — vtedy sa spoločná vypočíta.
*/
import { zostavLocalPart } from "./mail-prijem";
import { vyberSpolocnuAdresu, type AdresaFirmyRiadok } from "./spolocna-adresa";

export type AdresaFirmy = AdresaFirmyRiadok & { company_id: string; user_id: string | null };

const STLPCE = "id, company_id, user_id, local_part, active, last_received_at, created_at";

/** 42703 / PGRST204 = stĺpec ešte neexistuje (migrácia nie je aplikovaná). */
function chybaStlpca(error: any): boolean {
  return (
    ["42703", "PGRST204"].includes(String(error?.code)) ||
    /je_spolocna/.test(String(error?.message ?? ""))
  );
}

/*
  Či už stĺpec `je_spolocna` existuje. Áno sa pamätá natrvalo; nie len minútu,
  aby sa po aplikovaní migrácie kód prepol bez reštartu.
*/
let maPriznak: boolean | null = null;
let overeneNie = 0;
function skusitPriznak(): boolean {
  return maPriznak !== false || Date.now() - overeneNie > 60_000;
}
function zapamataj(ma: boolean) {
  maPriznak = ma;
  if (!ma) overeneNie = Date.now();
}

async function nacitaj(supabaseAdmin: any, companyId: string): Promise<AdresaFirmy[]> {
  if (skusitPriznak()) {
    const { data, error } = await supabaseAdmin
      .from("inbox_addresses")
      .select(`${STLPCE}, je_spolocna`)
      .eq("company_id", companyId);
    if (!error) {
      zapamataj(true);
      return (data ?? []) as AdresaFirmy[];
    }
    if (!chybaStlpca(error)) throw new Error(error.message);
    zapamataj(false);
  }
  const { data, error } = await supabaseAdmin
    .from("inbox_addresses")
    .select(STLPCE)
    .eq("company_id", companyId);
  if (error) throw new Error(error.message);
  return (data ?? []) as AdresaFirmy[];
}

/** Všetky adresy firmy rozdelené na spoločnú a ďalšie. */
export async function adresyFirmy(
  supabaseAdmin: any,
  companyId: string,
): Promise<{ spolocna: AdresaFirmy | null; dalsie: AdresaFirmy[] }> {
  const vyber = vyberSpolocnuAdresu(await nacitaj(supabaseAdmin, companyId));
  /*
    Po migrácii firma bez príznaku (nemala by byť, ale napr. adresa vznikla
    medzi nasadením a migráciou): vypočítaná sa uloží, nech už nepreskočí.
    Súbeh rieši unikátny index — druhý zápis padne a nič sa nestane.
  */
  if (vyber.spolocna && maPriznak === true && vyber.spolocna.je_spolocna !== true) {
    const { error } = await supabaseAdmin
      .from("inbox_addresses")
      .update({ je_spolocna: true })
      .eq("id", vyber.spolocna.id);
    if (!error) vyber.spolocna = { ...vyber.spolocna, je_spolocna: true };
    // Súbeh: inú adresu medzitým označil niekto iný (unikátny index) — načítať znova.
    else if (String(error.code) === "23505") return vyberSpolocnuAdresu(await nacitaj(supabaseAdmin, companyId));
    else throw new Error(error.message);
  }
  return vyber;
}

/**
 * Spoločná adresa firmy; keď firma ešte žiadnu nemá, založí sa (ako pri
 * prvom otvorení stránky). `user_id` je ten, kto ju založil (pred migráciou
 * je stĺpec povinný) — autorom dokladov z nej však nie je (`autorDokladuZAdresy`).
 */
export async function spolocnaAdresaFirmy(
  supabaseAdmin: any,
  companyId: string,
  zakladatelId: string,
): Promise<{ spolocna: AdresaFirmy; dalsie: AdresaFirmy[] }> {
  const prve = await adresyFirmy(supabaseAdmin, companyId);
  if (prve.spolocna) return prve as { spolocna: AdresaFirmy; dalsie: AdresaFirmy[] };

  const { data: firma } = await supabaseAdmin
    .from("companies")
    .select("name")
    .eq("id", companyId)
    .maybeSingle();

  // Chvost je náhodný, takže zhoda je nepravdepodobná — ale nie nemožná.
  let posledna: any = null;
  let mojeId: string | null = null;
  for (let pokus = 0; pokus < 5; pokus++) {
    const riadok: Record<string, unknown> = {
      company_id: companyId,
      user_id: zakladatelId,
      local_part: zostavLocalPart(firma?.name ?? "firma"),
    };
    if (maPriznak === true) riadok.je_spolocna = true;
    const { data, error } = await supabaseAdmin
      .from("inbox_addresses")
      .insert(riadok)
      .select("id")
      .single();
    if (!error) {
      mojeId = data?.id ?? null;
      break;
    }
    posledna = error;
    if (chybaStlpca(error)) {
      zapamataj(false);
      continue;
    }
    // Súbeh: spoločnú medzitým založil niekto iný (unikátny index po migrácii)
    // alebo ten istý človek v druhej karte (company_id, user_id).
    if (/23505|duplicate key/.test(`${error.code} ${error.message}`) && !/local_part/.test(error.message ?? ""))
      break;
  }

  let druhe = await adresyFirmy(supabaseAdmin, companyId);
  if (!druhe.spolocna) throw new Error(posledna?.message ?? "Adresu sa nepodarilo založiť.");

  /*
    Pred migráciou súbeh dvoch ľudí nič nezastaví — vzniknú dve adresy.
    Prehratú (moju, ak nie je spoločná) zmažem, pokiaľ na ňu ešte nič neprišlo.
  */
  if (mojeId && druhe.spolocna.id !== mojeId) {
    const { count, error } = await supabaseAdmin
      .from("inbox_messages")
      .select("id", { count: "exact", head: true })
      .eq("address_id", mojeId);
    // Pri chybe dotazu radšej nemazať — dve fungujúce adresy nič nepokazia.
    if (!error && count === 0) {
      await supabaseAdmin.from("inbox_addresses").delete().eq("id", mojeId).is("last_received_at", null);
      druhe = await adresyFirmy(supabaseAdmin, companyId);
    }
  }
  return druhe as { spolocna: AdresaFirmy; dalsie: AdresaFirmy[] };
}

/**
 * Kto je autorom dokladu, ktorý prišiel mailom na adresu firmy:
 * - spoločná adresa patrí firme, nie človeku → nikto (systém),
 * - staršia osobná adresa → jej vlastník, ale len kým je stále členom firmy.
 */
export async function autorDokladuZAdresy(
  supabaseAdmin: any,
  adresa: { id: string; company_id: string; user_id: string | null },
): Promise<string | null> {
  if (!adresa.user_id) return null;
  const { spolocna } = await adresyFirmy(supabaseAdmin, adresa.company_id);
  if (!spolocna || spolocna.id === adresa.id) return null;
  const { data } = await supabaseAdmin
    .from("company_users")
    .select("user_id")
    .eq("company_id", adresa.company_id)
    .eq("user_id", adresa.user_id)
    .maybeSingle();
  return data ? adresa.user_id : null;
}
