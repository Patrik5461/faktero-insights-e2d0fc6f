/*
  OFFLINE token Sociálnej poisťovne — čisté výpočty bez siete a databázy.

  Firma si token vydá v portáli SP (B2B služby → Správa subjektu). Je to
  Keycloak refresh token typu „Offline“ (JWT). Platí 360 dní od vydania a
  zároveň len 30 dní od posledného použitia — preto ho denný cron „pingne“.
  Podpis JWT tu neoverujeme (kľúč má len SP); z tela berieme iba časy na
  zobrazenie a upozornenia. Či token naozaj funguje, povie až `Overiť pripojenie`.
*/

export const PLATNOST_DNI = 360;
export const NECINNOST_DNI = 30;
/** Upozorniť toľko dní pred koncom platnosti (zvonček + e-mail). */
export const UPOZORNIT_DNI_PRED = 30;

const DEN_MS = 86_400_000;

export type TeloTokenu = {
  iat?: number;
  exp?: number;
  typ?: string;
  sub?: string;
  azp?: string;
  sid?: string;
  preferred_username?: string;
};

/** Telo JWT (bez overenia podpisu). Neplatný tvar → null. */
export function teloTokenu(token: string): TeloTokenu | null {
  const casti = String(token ?? "").trim().split(".");
  if (casti.length !== 3) return null;
  try {
    const b64 = casti[1]!.replace(/-/g, "+").replace(/_/g, "/");
    const doplnene = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
    const json =
      typeof atob === "function"
        ? decodeURIComponent(
            Array.from(atob(doplnene))
              .map((c) => "%" + c.charCodeAt(0).toString(16).padStart(2, "0"))
              .join(""),
          )
        : Buffer.from(doplnene, "base64").toString("utf8");
    const o = JSON.parse(json);
    return o && typeof o === "object" ? (o as TeloTokenu) : null;
  } catch {
    return null;
  }
}

/** Skontroluje vložený text skôr, než ho pošleme do SP — chyby, ktoré vidno hneď. */
export function chybaVlozenehoTokenu(token: string): string | null {
  const t = String(token ?? "").trim();
  if (!t) return "Vložte OFFLINE token z portálu Sociálnej poisťovne.";
  if (/\s/.test(t)) return "Token nesmie obsahovať medzery ani zalomenie riadku — skopírujte ho celý ešte raz.";
  if (t.length < 100) return "Token je príliš krátky — skopírujte ho z portálu celý.";
  const telo = teloTokenu(t);
  if (!telo) return "Toto nevyzerá ako token zo Sociálnej poisťovne (očakáva sa dlhý text s dvoma bodkami).";
  if (telo.typ && !/offline/i.test(telo.typ) && !/refresh/i.test(telo.typ))
    return `Vložený token je typu „${telo.typ}“ — potrebný je OFFLINE token z časti B2B služby → Správa subjektu.`;
  if (telo.azp && telo.azp !== "b2b") return "Token nie je vydaný pre B2B služby (client_id b2b).";
  return null;
}

export type PlatnostTokenu = {
  /** Dátum vydania (ISO), ak ho token nesie. */
  vydanyAt: string | null;
  /** Koniec 360-dňovej platnosti (z `exp`, inak vydanie + 360 dní). */
  platiDo: string | null;
  /** Koniec pri nečinnosti: posledné použitie + 30 dní. */
  necinnostDo: string | null;
};

export function platnostTokenu(
  telo: TeloTokenu | null,
  poslednePouzitie: string | null | undefined,
  vlozeny: string | null | undefined,
): PlatnostTokenu {
  const iat = telo?.iat ? telo.iat * 1000 : null;
  const vydany = iat ?? (vlozeny ? Date.parse(vlozeny) : null);
  const exp = telo?.exp ? telo.exp * 1000 : null;
  const platiDo = exp ?? (vydany != null ? vydany + PLATNOST_DNI * DEN_MS : null);
  const posledne = poslednePouzitie ? Date.parse(poslednePouzitie) : vydany;
  return {
    vydanyAt: vydany != null && Number.isFinite(vydany) ? new Date(vydany).toISOString() : null,
    platiDo: platiDo != null && Number.isFinite(platiDo) ? new Date(platiDo).toISOString() : null,
    necinnostDo:
      posledne != null && Number.isFinite(posledne)
        ? new Date(posledne + NECINNOST_DNI * DEN_MS).toISOString()
        : null,
  };
}

export type StavTokenu = {
  stav: "ok" | "konci" | "vyprsal" | "nefunguje" | "ziadny";
  /** Dní do najbližšieho konca (platnosť alebo nečinnosť). */
  dni: number | null;
  /** Ktorý koniec príde skôr. */
  dovod: "platnost" | "necinnost" | null;
  koniec: string | null;
};

/**
 * Stav na zobrazenie a upozornenia. `nefunguje` = posledné volanie SP token
 * odmietlo (401/invalid_grant) — vtedy treba vydať nový bez ohľadu na dátumy.
 */
export function stavTokenu(
  p: { platiDo: string | null; necinnostDo: string | null; maToken: boolean; odmietnuty?: boolean },
  teraz: Date = new Date(),
): StavTokenu {
  if (!p.maToken) return { stav: "ziadny", dni: null, dovod: null, koniec: null };
  const kandidati = (
    [
      ["platnost", p.platiDo],
      ["necinnost", p.necinnostDo],
    ] as const
  ).filter((k): k is readonly ["platnost" | "necinnost", string] => Boolean(k[1]));
  kandidati.sort((a, b) => Date.parse(a[1]) - Date.parse(b[1]));
  const prvy = kandidati[0] ?? null;
  const dni = prvy ? Math.floor((Date.parse(prvy[1]) - teraz.getTime()) / DEN_MS) : null;
  const zaklad = { dni, dovod: prvy?.[0] ?? null, koniec: prvy?.[1] ?? null };
  if (p.odmietnuty) return { stav: "nefunguje", ...zaklad };
  if (dni != null && Date.parse(prvy![1]) <= teraz.getTime()) return { stav: "vyprsal", ...zaklad };
  // Nečinnosť denný cron rieši sám — upozorňuje sa len na koniec 360-dňovej platnosti.
  const doKonca = p.platiDo ? Math.floor((Date.parse(p.platiDo) - teraz.getTime()) / DEN_MS) : null;
  if (doKonca != null && doKonca <= UPOZORNIT_DNI_PRED)
    return { stav: "konci", dni: doKonca, dovod: "platnost", koniec: p.platiDo };
  return { stav: "ok", ...zaklad };
}

/** Posledné 4 znaky na rozlíšenie tokenov v UI — nič, z čoho by sa dal token zložiť. */
export function koniecTokenu(token: string): string {
  const t = String(token ?? "").trim();
  return t.length > 8 ? t.slice(-4) : "";
}
