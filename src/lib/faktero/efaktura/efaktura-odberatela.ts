/**
 * Prijíma odberateľ eFaktúru (Peppol)? — spoločné pravidlá pre server, nočný
 * beh, adresár, výber odberateľa aj okno odoslania.
 *
 * Výsledok sa ukladá na kartu odberateľa (`customers.efaktura_stav`,
 * `efaktura_poskytovatel`, `efaktura_overene_at`). Ručne zadané Peppol ID
 * (`customers.peppol_id`) má prednosť pred odvodeným z DIČ / IČ DPH.
 *
 * Zásada: chyba overenia nikdy nie je „nie“. Keď ePošták ani SMP neodpovie,
 * stav je „neznamy“ — inak by sme človeku tvrdili, že odberateľ eFaktúru
 * neprijíma, hoci sme to len nezistili.
 */
import { SCHEMA_SK, dicZUdajov, peppolIdZDph } from "./peppol-id";

export type EfakturaStav = "ano" | "nie" | "neznamy" | "chyba";

export const EFAKTURA_STAVY: readonly EfakturaStav[] = ["ano", "nie", "neznamy", "chyba"];

/** Najviac účastníkov v jednej požiadavke na ePoštáka (ich limit je 50). */
export const DAVKA_EPOSTAK = 50;

/** Údaje odberateľa, z ktorých sa skladá Peppol ID a rozhoduje o odznaku. */
export type OdberatelNaOverenie = {
  id: string;
  dic?: string | null;
  ic_dph?: string | null;
  country?: string | null;
  peppol_id?: string | null;
  typ?: string | null;
};

/** Krajiny, ktorých odberateľov overujeme (SK vždy, CZ/DE len s IČ DPH). */
const ZAHRANICNE = new Set(["CZ", "DE"]);

function krajina(c: { country?: string | null }): string {
  return (c.country ?? "SK").trim().toUpperCase() || "SK";
}

/**
 * Ručne zadané Peppol ID v tvare `schéma:identifikátor`. Bez schémy sa
 * doplní slovenská 0245. Neplatný tvar vráti `null` (stav „chyba“).
 */
export function normalizujPeppolId(hodnota: string | null | undefined): string | null {
  const v = String(hodnota ?? "").replace(/\s/g, "");
  if (!v) return null;
  const s = v.includes(":") ? v : `${SCHEMA_SK}:${v}`;
  const m = s.match(/^(\d{4}):([A-Za-z0-9.\-_:]{1,100})$/);
  return m ? `${m[1]}:${m[2]}` : null;
}

/**
 * Peppol ID, pod ktorým sa odberateľ overuje — alebo `null`, keď sa neoveruje
 * (fyzická osoba, chýba DIČ, iná krajina než SK/CZ/DE).
 */
export function peppolIdNaOverenie(c: OdberatelNaOverenie): string | null {
  if ((c.typ ?? "firma") === "fyzicka") return null;
  if (c.peppol_id && String(c.peppol_id).trim()) return normalizujPeppolId(c.peppol_id);
  const k = krajina(c);
  if (k === "SK") {
    const dic = dicZUdajov(c.dic, c.ic_dph);
    return dic ? `${SCHEMA_SK}:${dic}` : null;
  }
  if (ZAHRANICNE.has(k)) {
    const id = peppolIdZDph(c.ic_dph);
    // IČ DPH musí patriť krajine odberateľa — CZ firma s „DE…“ je preklep.
    return id && id.split(":")[1].startsWith(k) ? id : null;
  }
  return null;
}

/** Má ručne zadané Peppol ID neplatný tvar? (stav „chyba“ bez volania von) */
export function jeNeplatnePeppolId(c: OdberatelNaOverenie): boolean {
  return Boolean(c.peppol_id && String(c.peppol_id).trim() && !normalizujPeppolId(c.peppol_id));
}

/**
 * Zoskupí odberateľov podľa Peppol ID (rovnaké DIČ v rôznych firmách sa
 * overí raz) a rozdelí na dávky po `velkost`.
 */
export function zostavDavky<T extends OdberatelNaOverenie>(
  odberatelia: T[],
  velkost = DAVKA_EPOSTAK,
): { davky: { id: string; scheme: string; identifier: string; odberatelia: string[] }[][]; bezId: T[]; neplatne: T[] } {
  const podlaId = new Map<string, string[]>();
  const bezId: T[] = [];
  const neplatne: T[] = [];
  for (const o of odberatelia) {
    if (jeNeplatnePeppolId(o)) {
      neplatne.push(o);
      continue;
    }
    const id = peppolIdNaOverenie(o);
    if (!id) {
      bezId.push(o);
      continue;
    }
    const zoznam = podlaId.get(id);
    if (zoznam) zoznam.push(o.id);
    else podlaId.set(id, [o.id]);
  }
  const polozky = [...podlaId.entries()].map(([id, ids]) => {
    const i = id.indexOf(":");
    return { id, scheme: id.slice(0, i), identifier: id.slice(i + 1), odberatelia: ids };
  });
  const davky: (typeof polozky)[] = [];
  const n = Math.max(1, Math.min(velkost, DAVKA_EPOSTAK));
  for (let i = 0; i < polozky.length; i += n) davky.push(polozky.slice(i, i + n));
  return { davky, bezId, neplatne };
}

/**
 * `O=` z predmetu certifikátu prístupového bodu. ePošták ho posiela po
 * riadkoch („C=SK\nO=Kaja Solutions s.r.o.\nOU=…“), iné zdroje s čiarkami
 * („CN=POP000123, O=Doklado s.r.o., C=SK“).
 */
export function organizaciaZCertifikatu(subject: unknown): string | null {
  if (typeof subject !== "string") return null;
  const m = subject.match(/(?:^|[,/\n]\s*)O\s*=\s*("(?:[^"\\]|\\.)*"|(?:[^,/\\\n]|\\.)+)/);
  if (!m) return null;
  const o = m[1].trim().replace(/^"|"$/g, "").replace(/\\(.)/g, "$1").trim();
  return o ? o.slice(0, 200) : null;
}

/** Výsledok jedného účastníka z `POST /peppol/participants/batch`. */
export type VysledokUcastnika = {
  participant?: { id?: string; scheme?: string; identifier?: string } | null;
  found?: boolean;
  accepts?: boolean;
  routingStatus?: string | null;
  certificate?: { subject?: string | null } | null;
  supportedDocumentTypes?: string[] | null;
  temporaryFailure?: boolean;
  lookupFailed?: boolean;
  error?: string | null;
};

export type ZistenyStav = { stav: EfakturaStav; poskytovatel: string | null };

/** Typ dokumentu faktúry Peppol BIS Billing 3.0. */
export const INVOICE_BIS3 =
  "urn:oasis:names:specification:ubl:schema:xsd:Invoice-2::Invoice##urn:cen.eu:en16931:2017#compliant#urn:fdc:peppol.eu:2017:poacc:billing:3.0";

/**
 * found + accepts → „ano“, found:false → „nie“, výpadok aj chyba položky →
 * „neznamy“. „chyba“ dáva len neplatné ručné Peppol ID (bez volania von,
 * `jeNeplatnePeppolId`). Pri chybe nikdy „nie“.
 */
export function stavZVysledku(r: VysledokUcastnika | null | undefined): ZistenyStav {
  if (!r || typeof r !== "object") return { stav: "neznamy", poskytovatel: null };
  if (r.temporaryFailure || r.lookupFailed || r.routingStatus === "lookup_failed") {
    return { stav: "neznamy", poskytovatel: null };
  }
  if (r.error) return { stav: "neznamy", poskytovatel: null };
  if (r.found === true) {
    const poskytovatel = organizaciaZCertifikatu(r.certificate?.subject);
    if (r.accepts === true) return { stav: "ano", poskytovatel };
    if (r.accepts === false) return { stav: "nie", poskytovatel };
    // Staršia odpoveď bez `accepts` — rozhodne zoznam podporovaných dokladov.
    if (Array.isArray(r.supportedDocumentTypes)) {
      return {
        stav: r.supportedDocumentTypes.some((d) => String(d).startsWith(INVOICE_BIS3)) ? "ano" : "nie",
        poskytovatel,
      };
    }
    return { stav: "neznamy", poskytovatel };
  }
  if (r.found === false) return { stav: "nie", poskytovatel: null };
  return { stav: "neznamy", poskytovatel: null };
}

/**
 * Odpoveď SMP (`GET https://sml.peppol-smp.sk/iso6523-actorid-upis::0245:<DIČ>`):
 * len 200 so ServiceGroup, ktorá odkazuje na Invoice BIS 3 → „ano“. Všetko
 * ostatné (aj 404) → „neznamy“: účastník môže byť zapísaný v inom SMP, takže
 * 404 z tohto jedného nie je dôkaz, že eFaktúru neprijíma.
 */
export function stavZoSmp(status: number, telo: string | null | undefined): ZistenyStav {
  if (status !== 200 || !telo || !/ServiceGroup/.test(telo)) {
    return { stav: "neznamy", poskytovatel: null };
  }
  let text = telo;
  try {
    text = decodeURIComponent(telo.replace(/%(?![0-9A-Fa-f]{2})/g, "%25"));
  } catch {
    /* necháme pôvodný text */
  }
  return { stav: text.includes(INVOICE_BIS3) ? "ano" : "neznamy", poskytovatel: null };
}

/** Do 31. 1. 2027 (štart povinnej eFaktúry) sa overuje týždenne, potom raz za 30 dní. */
export function dniPlatnostiOverenia(teraz: Date = new Date()): number {
  return teraz.getTime() < Date.UTC(2027, 1, 1) ? 7 : 30;
}

/** Treba odberateľa overiť znova? (nikdy neoverený alebo starý výsledok) */
export function trebaOverit(overeneAt: string | null | undefined, teraz: Date = new Date()): boolean {
  if (!overeneAt) return true;
  const t = Date.parse(overeneAt);
  if (!Number.isFinite(t)) return true;
  return teraz.getTime() - t > dniPlatnostiOverenia(teraz) * 86_400_000;
}

/** Čo ukázať v adresári a pri výbere odberateľa. */
export type Odznak = "ano" | "nie" | "neoverene" | null;

/**
 * Pri slovenskom odberateľovi (alebo s ručným Peppol ID) všetky tri stavy;
 * pri CZ/DE len „áno“ — tam eFaktúra povinná nie je a „bez eFaktúry“ by
 * bolo zbytočné strašenie. Fyzická osoba ani odberateľ bez DIČ nič.
 */
export function odznakOdberatela(
  c: OdberatelNaOverenie & {
    efaktura_stav?: string | null;
    efaktura_overene_at?: string | null;
  },
): Odznak {
  // Pred migráciou stĺpec chýba — nič neukazovať.
  if (!("efaktura_stav" in c)) return null;
  if ((c.typ ?? "firma") === "fyzicka") return null;
  const maId = Boolean(peppolIdNaOverenie(c)) || jeNeplatnePeppolId(c);
  if (!maId) return null;
  const stav = c.efaktura_stav ?? null;
  const domaci = krajina(c) === "SK" || Boolean(c.peppol_id && String(c.peppol_id).trim());
  if (stav === "ano") return "ano";
  if (!domaci) return null;
  if (stav === "nie") return "nie";
  return "neoverene";
}
