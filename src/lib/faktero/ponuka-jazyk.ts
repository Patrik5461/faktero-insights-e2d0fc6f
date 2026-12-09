/**
 * Jazyk cenovej ponuky (Tony 9. 12. 2026).
 *
 * PDF ponuky malo natvrdo slovenský nadpis „CENOVÁ PONUKA“, „č.“ a hlavičku
 * (Dátum vystavenia, Platnosť do, Mena, Stav) — aj keď ponuka išla do
 * Nemecka. Jazyk ponuky = `quotes.language`, inak jazyk dokladov firmy
 * (`companies.invoice_language`), inak krajina firmy. Odberateľa už do
 * `quotes.language` doplní formulár alebo spúšťač v databáze pri založení.
 */
import {
  datumNaDoklade,
  jazykDokladu,
  jazykFirmyDokladov,
  popisky,
  type JazykDokladu,
} from "./faktura-jazyk";
import { krajinaDane } from "./vat-rates";

type FirmaJazyka = { invoice_language?: string | null; country?: string | null } | null | undefined;

export function jazykPonuky(
  quote: { language?: string | null } | null | undefined,
  company: FirmaJazyka,
): JazykDokladu {
  return jazykDokladu(quote?.language || jazykFirmyDokladov(company));
}

/** Nadpis, číslo a hlavička PDF ponuky v jazyku ponuky (pre `generateInvoicePdfBytes`). */
export function hlavickaPdfPonuky(
  quote: {
    language?: string | null;
    quote_number?: string | null;
    issue_date?: string | null;
    valid_until?: string | null;
    currency?: string | null;
    status?: string | null;
  },
  company: FirmaJazyka,
): {
  jazyk: JazykDokladu;
  documentLabel: string;
  numberLabel: string;
  metaOverride: [string, string][];
} {
  const jazyk = jazykPonuky(quote, company);
  const p = popisky(jazyk, krajinaDane(company?.country));
  const stav = String(quote.status ?? "");
  return {
    jazyk,
    documentLabel: p.cenovaPonuka,
    numberLabel: `${p.cislo} ${quote.quote_number ?? ""}`.trim(),
    metaOverride: [
      [p.datumVystavenia, datumNaDoklade(quote.issue_date, jazyk)],
      [p.platnostDo, datumNaDoklade(quote.valid_until, jazyk)],
      [p.mena, quote.currency ?? "EUR"],
      [p.stav, (p.stavyPonuky as Record<string, string>)[stav] ?? stav],
    ],
  };
}

/*
  Predvolený mail s ponukou, keď ho človek nenapísal a firma nemá šablónu
  „Cenová ponuka“. Slovenčina ostáva presne taká, aká bola.
  Premenná: {quote_number}.
*/
const MAILY_PONUKY: Record<JazykDokladu, { predmet: string; text: string }> = {
  sk: {
    predmet: "Cenová ponuka {quote_number}",
    text: "V prílohe Vám posielame cenovú ponuku {quote_number}.",
  },
  cs: {
    predmet: "Cenová nabídka {quote_number}",
    text: "V příloze Vám zasíláme cenovou nabídku {quote_number}.",
  },
  en: {
    predmet: "Quotation {quote_number}",
    text: "Please find attached our quotation {quote_number}.",
  },
  de: {
    predmet: "Angebot {quote_number}",
    text: "Anbei erhalten Sie unser Angebot {quote_number}.",
  },
  hu: {
    predmet: "Árajánlat {quote_number}",
    text: "Mellékelten küldjük a(z) {quote_number} számú árajánlatot.",
  },
};

export function predvolenyMailPonuky(jazyk: unknown): { predmet: string; text: string } {
  return MAILY_PONUKY[jazykDokladu(jazyk)];
}
