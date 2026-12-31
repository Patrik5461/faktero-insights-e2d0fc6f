/*
  Načítanie a založenie spoločnej adresy firmy na doklady. Výber je čistá
  funkcia v `spolocna-adresa.ts`; tu sa len číta a lenivo zakladá.
  Volať len po `overPristup` — píše sa servisným kľúčom.
*/
import { zostavLocalPart } from "./mail-prijem";
import { vyberSpolocnuAdresu, type AdresaFirmyRiadok } from "./spolocna-adresa";

export type AdresaFirmy = AdresaFirmyRiadok & { company_id: string; user_id: string };

const STLPCE = "id, company_id, user_id, local_part, active, last_received_at, created_at";

/** Všetky adresy firmy rozdelené na spoločnú a ďalšie. */
export async function adresyFirmy(
  supabaseAdmin: any,
  companyId: string,
): Promise<{ spolocna: AdresaFirmy | null; dalsie: AdresaFirmy[] }> {
  const { data, error } = await supabaseAdmin
    .from("inbox_addresses")
    .select(STLPCE)
    .eq("company_id", companyId);
  if (error) throw new Error(error.message);
  return vyberSpolocnuAdresu((data ?? []) as AdresaFirmy[]);
}

/**
 * Spoločná adresa firmy; keď firma ešte žiadnu nemá, založí sa (ako pri
 * prvom otvorení stránky). Riadok je technicky na mene toho, kto ju založil
 * (`user_id` je povinný), ale patrí firme — vidia ju všetci.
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
  for (let pokus = 0; pokus < 5; pokus++) {
    const { error } = await supabaseAdmin.from("inbox_addresses").insert({
      company_id: companyId,
      user_id: zakladatelId,
      local_part: zostavLocalPart(firma?.name ?? "firma"),
    });
    if (!error) break;
    posledna = error;
    // Súbežné otvorenie tým istým človekom: riadok už medzitým vznikol.
    if (/inbox_addresses_company_id_user_id_key/.test(error.message ?? "")) break;
  }

  // Znova načítať: keď stránku otvorili dvaja naraz, môžu vzniknúť dve
  // adresy — obe fungujú a spoločnou je vždy tá istá (staršia).
  const druhe = await adresyFirmy(supabaseAdmin, companyId);
  if (!druhe.spolocna) throw new Error(posledna?.message ?? "Adresu sa nepodarilo založiť.");
  return druhe as { spolocna: AdresaFirmy; dalsie: AdresaFirmy[] };
}
