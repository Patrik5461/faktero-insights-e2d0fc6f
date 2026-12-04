/*
  Odpoveď odberateľa na odoslanú eFaktúru (Invoice Response, UNCL4343) —
  čo sa z nej uloží pri doručení a ako sa pri synchronizácii stavu nikdy
  nestratí čas doručenia.

  Kód odpovede (AP/RE/PD/…) ePošták vracia v stave dokumentu
  (`GET /documents/{id}/status` → `invoiceResponseStatus`), ale **dôvod**
  odmietnutia len v zozname odpovedí:

    GET /api/v1/documents/{id}/responses
    { documentId, responses: [{ id, responseCode: "RE", note: "…",
      senderPeppolId: "0245:…", createdAt: "…" }] }

  Záložne ho nesie aj história stavu (`statusHistory[].detail`, napr.
  „InvoiceResponse RE mirrored from local buyer: Tovar/služba nebola
  objednaná“).

  Uloží sa do `efaktura_deliveries.raw_response` pod kľúč `faktero_odpoved`
  (vedľa stavu z ePoštáka, ktorý sa pri každej synchronizácii prepíše celý) —
  zoznamy ho čítajú cez `raw_response->faktero_odpoved` (`STLPCE_DORUCENIA`).

  Čisté funkcie — testy v `odpoved-odberatela.test.ts`.
*/

/** Kľúč v `raw_response`, pod ktorým Faktero drží odpoveď odberateľa. */
export const KLUC_ODPOVEDE_ODBERATELA = "faktero_odpoved";

export type OdpovedOdberatelaZaznam = {
  /** UNCL4343: AB, IP, UQ, CA, RE, AP, PD. */
  kod: string;
  /** Dôvod/poznámka odberateľa (pri RE povinná). */
  poznamka: string | null;
  /** Kedy odpoveď prišla (ISO). */
  kedy: string | null;
};

/** Odpovede, po ktorých sa stav odoslanej eFaktúry už nezmení. */
export const KONECNE_ODPOVEDE = new Set(["RE", "PD"]);

const KOD = /^[A-Z]{2}$/;

function text(v: unknown): string | null {
  return typeof v === "string" && v.trim() ? v.trim() : null;
}

function cas(v: unknown): string | null {
  const t = text(v);
  return t && Number.isFinite(Date.parse(t)) ? t : null;
}

function kod(v: unknown): string | null {
  const k = text(v)?.toUpperCase() ?? null;
  return k && KOD.test(k) ? k : null;
}

function poradie(z: OdpovedOdberatelaZaznam): number {
  const t = Date.parse(z.kedy ?? "");
  return Number.isFinite(t) ? t : 0;
}

function najnovsia(zoznam: OdpovedOdberatelaZaznam[]): OdpovedOdberatelaZaznam | null {
  if (!zoznam.length) return null;
  return zoznam.reduce((a, b) => (poradie(b) >= poradie(a) ? b : a));
}

/** Posledná odpoveď z `GET /documents/{id}/responses` (`null` = žiadna). */
export function odpovedZoZoznamu(telo: unknown): OdpovedOdberatelaZaznam | null {
  const o = (telo && typeof telo === "object" ? telo : {}) as Record<string, unknown>;
  const pole = Array.isArray(telo) ? telo : Array.isArray(o.responses) ? o.responses : Array.isArray(o.items) ? o.items : [];
  const zoznam: OdpovedOdberatelaZaznam[] = [];
  for (const r of pole as Record<string, unknown>[]) {
    if (!r || typeof r !== "object") continue;
    const k = kod(r.responseCode ?? r.status ?? r.code);
    if (!k) continue;
    zoznam.push({
      kod: k,
      poznamka: text(r.note ?? r.reason ?? r.poznamka)?.slice(0, 500) ?? null,
      kedy: cas(r.createdAt ?? r.created_at ?? r.receivedAt),
    });
  }
  return najnovsia(zoznam);
}

const DETAIL_ODPOVEDE = /^InvoiceResponse\s+([A-Z]{2})\b[^:]*(?::\s*([\s\S]+))?$/;

/**
 * Odpoveď zo stavu dokumentu — z histórie (`statusHistory`), inak aspoň kód
 * z `invoiceResponseStatus` s časom `acknowledgedAt`. Použije sa, keď zoznam
 * odpovedí nie je k dispozícii.
 */
export function odpovedZoStavu(stav: unknown): OdpovedOdberatelaZaznam | null {
  const s = (stav && typeof stav === "object" ? stav : {}) as Record<string, unknown>;
  const zoznam: OdpovedOdberatelaZaznam[] = [];
  for (const h of (Array.isArray(s.statusHistory) ? s.statusHistory : []) as Record<string, unknown>[]) {
    if (!h || typeof h !== "object") continue;
    if (!/^invoice_response/i.test(text(h.status) ?? "")) continue;
    const m = DETAIL_ODPOVEDE.exec(text(h.detail) ?? "");
    if (!m) continue;
    zoznam.push({ kod: m[1], poznamka: text(m[2])?.slice(0, 500) ?? null, kedy: cas(h.timestamp) });
  }
  const zHistorie = najnovsia(zoznam);
  const kodStavu = kod(s.invoiceResponseStatus);
  if (zHistorie && (!kodStavu || zHistorie.kod === kodStavu)) return zHistorie;
  if (kodStavu) return { kod: kodStavu, poznamka: null, kedy: cas(s.acknowledgedAt) ?? cas(s.updatedAt) };
  return zHistorie;
}

/** Stav dokumentu hovorí o odpovedi odberateľa — oplatí sa pýtať zoznam odpovedí. */
export function maOdpovedOdberatela(stav: unknown): boolean {
  return odpovedZoStavu(stav) !== null;
}

/** Odpoveď uložená v `raw_response.faktero_odpoved` (alebo vybraná cez `->`). */
export function ulozenaOdpoved(v: unknown): OdpovedOdberatelaZaznam | null {
  const o = (v && typeof v === "object" ? v : null) as Record<string, unknown> | null;
  if (!o) return null;
  const k = kod(o.kod);
  if (!k) return null;
  return { kod: k, poznamka: text(o.poznamka), kedy: cas(o.kedy) };
}

/**
 * Zmena riadku `efaktura_deliveries` po zistení stavu u ePoštáka.
 *
 * - `delivered_at`: vyplnený čas sa **nikdy** neprepíše (ani na `null`, keď
 *   ePošták po odmietnutí vráti `rejected`); prázdny sa doplní z
 *   `deliveredAt` ePoštáka, inak pri doručení teraz.
 * - odpoveď odberateľa: zo zoznamu odpovedí, inak zo stavu; keď sa nedá
 *   zistiť nič, ostane pôvodne uložená.
 */
export function zmenaDorucenia(a: {
  /** Telo `GET /documents/{id}/status`. */
  stav: Record<string, unknown>;
  /** Stĺpec `status` (už preložený `mapTransportStatus`). */
  status: string;
  /** Výsledok `GET /documents/{id}/responses` (`undefined` = nepýtali sme sa / zlyhalo). */
  odpovede?: unknown;
  povodne?: { delivered_at?: string | null; odpoved?: unknown } | null;
  teraz?: string;
}): { status: string; delivered_at: string | null; raw_response: Record<string, unknown> } {
  const teraz = a.teraz ?? new Date().toISOString();
  const dorucenaTeraz = a.status === "delivered" || a.status === "accepted";
  const delivered_at =
    text(a.povodne?.delivered_at) ?? cas(a.stav.deliveredAt) ?? (dorucenaTeraz ? teraz : null);

  const zoZoznamu = a.odpovede === undefined ? null : odpovedZoZoznamu(a.odpovede);
  const zoStavu = odpovedZoStavu(a.stav);
  const povodna = ulozenaOdpoved(a.povodne?.odpoved);
  // Zoznam odpovedí má dôvod; keď ho niet, poznámku doplní história stavu alebo
  // to, čo už bolo uložené k tomu istému kódu.
  let odpoved = zoZoznamu ?? zoStavu ?? povodna;
  if (odpoved && !odpoved.poznamka) {
    const doplnok = [zoStavu, povodna].find((z) => z && z.kod === odpoved!.kod && z.poznamka);
    if (doplnok) odpoved = { ...odpoved, poznamka: doplnok.poznamka };
  }

  const raw_response: Record<string, unknown> = { ...a.stav };
  if (odpoved) raw_response[KLUC_ODPOVEDE_ODBERATELA] = odpoved;
  return { status: a.status, delivered_at, raw_response };
}

/**
 * Či sa má stav doručenia ešte doťahovať. Konečné: zlyhané, odmietnuté
 * (technicky aj odberateľom) a zaplatené. Doručené a prijaté sa doťahujú
 * `dniSledovania` dní od odoslania — odberateľ odpovedá až po doručení.
 */
export function trebaDotiahnut(
  d: { status?: string | null; odpoved?: string | null; sent_at?: string | null; created_at?: string | null },
  teraz = Date.now(),
  dniSledovania = 30,
): boolean {
  if (d.status === "failed" || d.status === "rejected") return false;
  if (KONECNE_ODPOVEDE.has((text(d.odpoved) ?? "").toUpperCase())) return false;
  if (d.status === "delivered" || d.status === "accepted") {
    const t = Date.parse(d.sent_at ?? d.created_at ?? "");
    if (Number.isFinite(t) && teraz - t > dniSledovania * 86_400_000) return false;
  }
  return true;
}
