/*
  Upozornenia Sociálnej poisťovne — jedna čistá funkcia pre zvonček aj denný
  e-mail (ako pri zamestnancoch), aby sa nikdy nerozišli.

  - token: 30 dní pred koncom 360-dňovej platnosti, po jej konci a keď SP
    token odmietla (stav pripojenia „token“);
  - nedoplatok podľa saldokonta (odhad, pozri saldokonto.ts);
  - chyby na podaných dokumentoch (prehľad chýb registrácie).
*/
import { stavTokenu } from "./token";

export type PripojenieSp = {
  company_id: string;
  stav: string;
  maToken: boolean;
  token_plati_do: string | null;
  token_pouzity_at: string | null;
  token_vydany_at: string | null;
  saldo: number | null;
  saldo_at: string | null;
  chyby_pocet: number | null;
};

export type UpozornenieSp = {
  /** Kľúč prečítania v zvončeku (stabilný, s dátumom — keď sa vec zmení, ozve sa znova). */
  kluc: string;
  /** Druh a termín pre denník e-mailov (raz na druh a termín). */
  druh: "token_konci" | "token_vyprsal" | "token_nefunguje" | "nedoplatok" | "chyby";
  termin: string;
  zavaznost: "info" | "warning" | "danger";
  nadpis: string;
  text: string;
  params: Record<string, string | number>;
  to: string;
  datum: string;
};

export const CESTA_NASTAVENI = "/nastavenia/socialna-poistovna";
export const CESTA_SP = "/socialna-poistovna";

const dd = (iso: string) => {
  const [r, m, d] = iso.slice(0, 10).split("-");
  return `${Number(d)}. ${Number(m)}. ${r}`;
};
const eur = (n: number) =>
  new Intl.NumberFormat("sk-SK", { style: "currency", currency: "EUR" }).format(n);

export function upozorneniaSp(p: PripojenieSp | null | undefined, teraz: Date = new Date()): UpozornenieSp[] {
  if (!p || !p.maToken) return [];
  const out: UpozornenieSp[] = [];
  const dnes = teraz.toISOString().slice(0, 10);
  const necinnostDo = p.token_pouzity_at
    ? new Date(Date.parse(p.token_pouzity_at) + 30 * 86_400_000).toISOString()
    : null;
  const s = stavTokenu(
    { platiDo: p.token_plati_do, necinnostDo, maToken: true, odmietnuty: p.stav === "token" },
    teraz,
  );
  if (s.stav === "nefunguje") {
    const den = (p.token_pouzity_at ?? dnes).slice(0, 10);
    out.push({
      kluc: `sp_token_nefunguje:${p.company_id}:${den}`,
      druh: "token_nefunguje",
      termin: den,
      zavaznost: "danger",
      nadpis: "Sociálna poisťovňa odmietla prístup",
      text: "Token na B2B služby SP už nefunguje — vydajte nový v portáli SP a vložte ho v Nastaveniach.",
      params: {},
      to: CESTA_NASTAVENI,
      datum: dnes,
    });
  } else if (s.stav === "vyprsal" && s.koniec) {
    out.push({
      kluc: `sp_token_vyprsal:${p.company_id}:${s.koniec.slice(0, 10)}`,
      druh: "token_vyprsal",
      termin: s.koniec.slice(0, 10),
      zavaznost: "danger",
      nadpis: "Token Sociálnej poisťovne vypršal",
      text: "Platnosť skončila {datum} — vydajte nový token v portáli SP.",
      params: { datum: dd(s.koniec) },
      to: CESTA_NASTAVENI,
      datum: s.koniec.slice(0, 10),
    });
  } else if (s.stav === "konci" && s.koniec) {
    out.push({
      kluc: `sp_token_konci:${p.company_id}:${s.koniec.slice(0, 10)}`,
      druh: "token_konci",
      termin: s.koniec.slice(0, 10),
      zavaznost: "warning",
      nadpis: "Token Sociálnej poisťovne čoskoro vyprší",
      text: "Platí do {datum} (o {dni} dní). Vydajte nový v portáli SP a vložte ho v Nastaveniach.",
      params: { datum: dd(s.koniec), dni: Math.max(0, s.dni ?? 0) },
      to: CESTA_NASTAVENI,
      datum: dnes,
    });
  }
  if (p.saldo != null && p.saldo > 0.009 && p.saldo_at) {
    const den = p.saldo_at.slice(0, 10);
    out.push({
      kluc: `sp_nedoplatok:${p.company_id}:${den}:${p.saldo.toFixed(2)}`,
      druh: "nedoplatok",
      termin: `${den}:${p.saldo.toFixed(2)}`,
      zavaznost: "danger",
      nadpis: "Nedoplatok v Sociálnej poisťovni",
      text: "Saldokonto ukazuje nedoplatok {suma} (stav k {datum}).",
      params: { suma: eur(p.saldo), datum: dd(p.saldo_at) },
      to: CESTA_SP,
      datum: den,
    });
  }
  if ((p.chyby_pocet ?? 0) > 0) {
    const den = (p.saldo_at ?? dnes).slice(0, 10);
    out.push({
      kluc: `sp_chyby:${p.company_id}:${p.chyby_pocet}`,
      druh: "chyby",
      termin: String(p.chyby_pocet),
      zavaznost: "warning",
      nadpis: "Chyby na dokumentoch v Sociálnej poisťovni",
      text: "SP eviduje chyby na {pocet} podaných dokumentoch — pozrite, čo opraviť.",
      params: { pocet: p.chyby_pocet ?? 0 },
      to: CESTA_SP,
      datum: den,
    });
  }
  return out;
}
