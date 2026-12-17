/**
 * Prečítanie prijatej objednávky (PDF, fotka) cez AI.
 *
 * Zadanie modelu a volanie sú tu; upratovanie odpovede je v čistom
 * `normalizujAiObjednavku`. Spotreba sa zapisuje do `ai_pouzitie` pod účelom
 * „objednavka-import“ (Admin → AI a kredity).
 */
import { odpovedNaJson } from "./json-odpoved";
import { normalizujAiObjednavku, type NavrhObjednavky } from "./objednavka-import";

export function pokynObjednavky(nasaFirma: { name?: string | null; ico?: string | null }): string {
  const my = [nasaFirma.name, nasaFirma.ico ? `IČO ${nasaFirma.ico}` : null]
    .filter(Boolean)
    .join(", ");
  return `Si asistent slovenskej firmy${my ? ` (${my})` : ""}. Dostaneš objednávku, ktorú tejto firme poslal jej odberateľ (zákazník).
Vytiahni z nej údaje pre prijatú objednávku.

Pravidlá:
- odberatel = firma alebo osoba, ktorá objednáva (kupujúci, objednávateľ, „Odberateľ“, „Objednávateľ“, „Fakturačná adresa“). NIKDY nie naša firma${my ? ` (${my})` : ""} — tá je dodávateľ.
- cislo_objednavky = číslo objednávky u odberateľa (Objednávka č., Order No., PO).
- datum = dátum objednávky, termin_dodania = požadovaný termín dodania. Formát YYYY-MM-DD.
- polozky = každý objednaný riadok tovaru alebo služby, v poradí ako v dokumente. Medzisúčty, dopravu len ak je to samostatný objednaný riadok, inak nie.
  - kod = kód / katalógové číslo / EAN položky, ako je v dokumente (nie poradové číslo riadku).
  - mnozstvo ako číslo („1 234,5“ → 1234.5), jednotka (ks, m, kg, bal…).
  - cena_bez_dph = jednotková cena bez DPH. Ak je uvedená len cena s DPH, daj ju do cena_s_dph a cena_bez_dph null. Ak cena nie je vôbec, null.
  - dph = sadzba DPH v percentách, ak je pri položke alebo pre celú objednávku uvedená.
  - poznamka = poznámka k položke (farba, rozmer, „dodať spolu…“), inak null.
- poznamka = celková poznámka objednávky (miesto dodania, kontaktná osoba, podmienky), stručne.
- mena = kód meny (EUR, CZK…).
- Čo v dokumente nie je alebo sa nedá prečítať, daj null. Nič si nevymýšľaj.

Vráť VÝHRADNE JSON:
{"odberatel":{"nazov":string|null,"ico":string|null,"dic":string|null,"ic_dph":string|null,"ulica":string|null,"mesto":string|null,"psc":string|null,"krajina":string|null,"email":string|null}|null,"cislo_objednavky":string|null,"datum":"YYYY-MM-DD"|null,"termin_dodania":"YYYY-MM-DD"|null,"mena":string|null,"poznamka":string|null,"polozky":[{"kod":string|null,"nazov":string,"mnozstvo":number,"jednotka":string|null,"cena_bez_dph":number|null,"cena_s_dph":number|null,"dph":number|null,"poznamka":string|null}]}`;
}

export async function precitajObjednavku(
  base64: string,
  mimeType: string,
  firma: { id: string; name?: string | null; ico?: string | null },
): Promise<NavrhObjednavky> {
  const { aiVision } = await import("./ai.server");
  const odpoved = await aiVision(base64, mimeType, pokynObjednavky(firma), {
    ucel: "objednavka-import",
    firma: firma.id,
    json: true,
    maxOutputTokens: 16000,
    // Vyšší model — dlhé tabuľky položiek čítal bežný model s chybami v kódoch.
    vytazenie: true,
  });
  const parsed = odpovedNaJson<any>(odpoved);
  if (!parsed) throw new Error("Z objednávky sa nepodarilo prečítať nič.");
  return normalizujAiObjednavku(parsed);
}
