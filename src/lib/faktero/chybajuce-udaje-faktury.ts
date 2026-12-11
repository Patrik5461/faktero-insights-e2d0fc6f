/**
 * Údaje firmy, ktoré na faktúre chýbajú (Nastavenia → Vzhľad faktúry,
 * Tony 10. 12. 2026). Len upozorňuje — doklad sa dá vystaviť aj bez nich.
 *
 * Každá položka hovorí, kde sa údaj dopĺňa: väčšina v Údajoch firmy
 * (`/firma`), bankové účty v ich sekcii a logo s pečiatkou priamo na
 * stránke Vzhľad faktúry.
 */
import { chybaZapisVRegistri, type FirmaZapis } from "./zapis-v-registri";
import { krajinaDane } from "./vat-rates";

export type ChybajuciUdaj = {
  kod: "ico" | "dic" | "ic_dph" | "zapis" | "adresa" | "ucet" | "kontakt" | "logo" | "peciatka";
  /** Čo chýba — slovenský text (prekladá sa cez t()). */
  nazov: string;
  /** Kde sa dopĺňa: trasa a kotva, alebo kotva na tejto stránke. */
  kde: { to: "/firma"; hash?: string } | { kotva: string };
  /** Text odkazu. */
  odkaz: string;
};

type Firma = FirmaZapis & {
  ico?: string | null;
  dic?: string | null;
  ic_dph?: string | null;
  vat_payer?: boolean | null;
  street?: string | null;
  city?: string | null;
  zip?: string | null;
  iban?: string | null;
  email?: string | null;
  phone?: string | null;
  logo_url?: string | null;
  stamp_url?: string | null;
};

const prazdne = (v: unknown) => !String(v ?? "").trim();

export function chybajuceUdajeFaktury(
  firma: Firma | null | undefined,
  /** Má firma aspoň jeden účet v `company_bank_accounts`? */
  maBankovyUcet = false,
): ChybajuciUdaj[] {
  if (!firma) return [];
  const out: ChybajuciUdaj[] = [];
  const krajina = krajinaDane(firma.country);
  const firmaOdkaz = { to: "/firma" as const };
  const doplnitVoFirme = "Doplniť v údajoch firmy";
  if (prazdne(firma.ico) && krajina !== "DE")
    out.push({ kod: "ico", nazov: "IČO", kde: firmaOdkaz, odkaz: doplnitVoFirme });
  // Slovenská firma má DIČ vždy; česká a nemecká ho majú len ako platitelia.
  if (prazdne(firma.dic) && (krajina === "SK" || firma.vat_payer))
    out.push({ kod: "dic", nazov: "DIČ", kde: firmaOdkaz, odkaz: doplnitVoFirme });
  if (prazdne(firma.ic_dph) && firma.vat_payer && krajina !== "CZ")
    out.push({ kod: "ic_dph", nazov: "IČ DPH (firma je platiteľ DPH)", kde: firmaOdkaz, odkaz: doplnitVoFirme });
  // Kým stĺpec v databáze nie je, `select("*")` ho nevráti — vtedy mlčať (ako pri vystavení).
  if ("registracia_text" in firma && chybaZapisVRegistri(firma))
    out.push({ kod: "zapis", nazov: "Zápis v obchodnom registri", kde: firmaOdkaz, odkaz: doplnitVoFirme });
  if (prazdne(firma.street) || prazdne(firma.city) || prazdne(firma.zip))
    out.push({ kod: "adresa", nazov: "Adresa sídla (ulica, mesto, PSČ)", kde: firmaOdkaz, odkaz: doplnitVoFirme });
  if (prazdne(firma.iban) && !maBankovyUcet)
    out.push({
      kod: "ucet",
      nazov: "Bankový účet (IBAN)",
      kde: { to: "/firma", hash: "bankove-ucty" },
      odkaz: "Pridať bankový účet",
    });
  if (prazdne(firma.email) && prazdne(firma.phone))
    out.push({ kod: "kontakt", nazov: "E-mail alebo telefón", kde: firmaOdkaz, odkaz: doplnitVoFirme });
  if (prazdne(firma.logo_url))
    out.push({ kod: "logo", nazov: "Logo firmy", kde: { kotva: "logo-firmy" }, odkaz: "Nahrať logo" });
  if (prazdne(firma.stamp_url))
    out.push({ kod: "peciatka", nazov: "Pečiatka a podpis", kde: { kotva: "peciatka-firmy" }, odkaz: "Nahrať pečiatku" });
  return out;
}
