/*
  Je doklad z Doklada už vo Fakteri? (Patrik 21. 12. 2026 — „oprav duplicity z Doklada“)

  Doteraz sa prijatá faktúra hľadala len kľúčmi so sumou (IČO + číslo + suma,
  číslo + suma, IČO + deň + suma) a bloček kľúčom IČO + číslo/UID + deň + suma.
  Keď sa suma vo Fakteri líšila od Doklada — odpočet zálohy (BÝVAJLEPŠIE,
  Tempus-Car 74 900 vs 59 920), cent zaokrúhlenia (Alza 41,96 vs 41,95), ručne
  opravený doklad — alebo bloček nemal ani číslo, ani UID, alebo sa číslo z
  fotky prečítalo inak (Shell 3430779 vs 1347857), prenos založil druhý doklad.
  Obe kópie potom išli do Pohody (odpočet DPH 2×). Zmazané doklady (kôš) sa
  vôbec nehľadali — zmazaný doklad prenos vrátil.

  Pravidlá (čisté funkcie, testy v parovanie.test.ts):

  Prijatá faktúra
  1. Rovnaké doklado_id (aj zmazaná) = ten istý doklad.
  2. Rovnaké číslo dokladu (bez medzier, pomlčiek, vedúcich núl), ten istý
     dodávateľ (IČO len číslice, keď ho majú oba, inak názov), rovnaký druh
     (dobropis / zálohová / bežná):
     - doklad vo Fakteri BEZ doklado_id (nahratý ručne, mailom, eFaktúrou)
       s rokom nanajvýš o 1 vedľa (Alza, fixný nájom opakujú čísla) je ten
       istý doklad bez ohľadu na sumu; pri inej sume či mene sa nič
       nezakladá ani neprepisuje, len sa zapíše na kontrolu;
     - doklad s INÝM doklado_id je v Doklade samostatný doklad — ten istý je
       len pri rovnakej sume a roku (Doklado ich má dva, prenesie sa raz).
  3. Zmazaný doklad (deleted_at) podľa 1–2 sa nevracia.

  Bloček
  1. Rovnaké doklado_id (aj v koši) = ten istý.
  2. Rovnaký kód eKasy (UID/OKP) = ten istý bez ohľadu na sumu; dva rôzne
     kódy = dva nákupy.
  3. Ten istý predajca a deň a k tomu rovnaká suma alebo rovnaké číslo:
     - bloček BEZ doklado_id: rovnaké číslo a suma = ten istý; rovnaké číslo,
       iná suma = na kontrolu; iné číslo (bez kódu eKasy na oboch) = iný nákup,
       založí sa (migrácia 20261109081005 — dva parkovacie lístky); bez čísla
       na porovnanie = naslepo nezlučovať, len na kontrolu (spúšťač v DB by
       taký bloček aj tak neuložil);
     - bloček s iným doklado_id = ten istý len pri rovnakej sume a rovnakom
       čísle/UID (ako doteraz — Doklado ich má dva).
*/
import { normCislo, normNazov } from "../../src/lib/faktero/prijate-duplicity";

export type PrijataNaParovanie = {
  id: string;
  doklado_id?: string | null;
  supplier_ico?: string | null;
  supplier_name?: string | null;
  invoice_number?: string | null;
  type?: string | null;
  amount_total?: number | string | null;
  currency?: string | null;
  issue_date?: string | null;
  opravuje_cislo?: string | null;
  opravuje_id?: string | null;
  deleted_at?: string | null;
  exported_at?: string | null;
  zauctovane_at?: string | null;
};

export type BlocekNaParovanie = {
  id: string;
  doklado_id?: string | null;
  supplier_ico?: string | null;
  supplier_name?: string | null;
  document_number?: string | null;
  qr_raw?: string | null;
  issue_date?: string | null;
  total_amount?: number | string | null;
  /** V koši (kos_dokladov) — bloček sa maže naozaj, kôš drží jeho kópiu. */
  zmazany?: boolean;
  exported_at?: string | null;
  zauctovane_at?: string | null;
};

/**
 * Ako sa doklad našiel:
 * - `doklado_id` — ten istý doklad Doklada,
 * - `rovnaky` — ten istý doklad s rovnakou sumou,
 * - `na_kontrolu` — ten istý doklad, ale suma (pri bločku aj číslo) sa líši —
 *   nezakladať, nič neprepisovať, len zapísať na kontrolu (`dovod`).
 */
export type Zhoda<T> = {
  doklad: T;
  ako: "doklado_id" | "rovnaky" | "na_kontrolu";
  zmazany: boolean;
  dovod?: string;
};

export const icoCislice = (v: unknown) => String(v ?? "").replace(/\D/g, "");

const centy = (v: unknown): number | null => {
  if (v == null || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? Math.round(Math.abs(n) * 100) : null;
};

/** „bez čísla“ dosadí vytvorenie z Nespracovaných — také číslo nič nespája. */
export const cisloPrijatej = (v: unknown) =>
  String(v ?? "").trim().toLowerCase() === "bez čísla" ? "" : normCislo(v);

/** Ten istý dodávateľ: IČO (len číslice — „HRB6089“ = „6089“), keď ho majú oba, inak názov. */
export function rovnakyDodavatel(
  a: { supplier_ico?: string | null; supplier_name?: string | null },
  b: { supplier_ico?: string | null; supplier_name?: string | null },
): boolean {
  const ia = icoCislice(a.supplier_ico);
  const ib = icoCislice(b.supplier_ico);
  if (ia && ib) return ia === ib;
  const na = normNazov(a.supplier_name);
  return Boolean(na) && na === normNazov(b.supplier_name);
}

const druhPrijatej = (r: PrijataNaParovanie) => {
  const suma = Number(r.amount_total);
  if ((Number.isFinite(suma) && suma < 0) || r.opravuje_cislo || r.opravuje_id) return "dobropis";
  return r.type === "proforma" ? "zalohova" : "bezna";
};

const rok = (d: unknown) => Number(String(d ?? "").slice(0, 4)) || null;
const mena = (v: unknown) => String(v ?? "").trim().toUpperCase();

/** Tá istá prijatá faktúra vo Fakteri (živé aj zmazané) — null = nová. Živá má prednosť. */
export function najdiPrijatu<T extends PrijataNaParovanie>(
  nova: PrijataNaParovanie,
  existujuce: readonly T[],
): Zhoda<T> | null {
  const id = nova.doklado_id ? String(nova.doklado_id) : "";
  const cislo = cisloPrijatej(nova.invoice_number);
  const druh = druhPrijatej(nova);
  const suma = centy(nova.amount_total);
  const r = rok(nova.issue_date);
  const mn = mena(nova.currency);
  const zhody: Zhoda<T>[] = [];
  for (const e of existujuce) {
    const zmazany = Boolean(e.deleted_at);
    if (id && e.doklado_id && String(e.doklado_id) === id) {
      zhody.push({ doklad: e, ako: "doklado_id", zmazany });
      continue;
    }
    if (!cislo || cisloPrijatej(e.invoice_number) !== cislo) continue;
    if (druhPrijatej(e) !== druh || !rovnakyDodavatel(nova, e)) continue;
    const se = centy(e.amount_total);
    const me = mena(e.currency);
    const rovnakaMena = !mn || !me || mn === me;
    const rovnakaSuma = rovnakaMena && (suma == null || se == null || suma === se);
    const re = rok(e.issue_date);
    if (e.doklado_id) {
      // Iný doklad Doklada s tým istým číslom — ten istý len pri rovnakej sume, mene a roku.
      if (rovnakaSuma && (!r || !re || r === re)) zhody.push({ doklad: e, ako: "rovnaky", zmazany });
      continue;
    }
    // Rok nanajvýš o 1 vedľa aj pri rovnakej sume — Alza aj fixný nájom opakujú čísla po rokoch.
    if (r && re && Math.abs(r - re) > 1) continue;
    if (rovnakaSuma) zhody.push({ doklad: e, ako: "rovnaky", zmazany });
    else
      zhody.push({ doklad: e, ako: "na_kontrolu", zmazany, dovod: rovnakaMena ? "iná suma" : "iná mena" });
  }
  return vyber(zhody);
}

const kodEkasy = (v: unknown) => String(v ?? "").trim().toLowerCase();

/** Ten istý bloček vo Fakteri (živé aj v koši) — null = nový. */
export function najdiBlocek<T extends BlocekNaParovanie>(
  novy: BlocekNaParovanie,
  existujuce: readonly T[],
): Zhoda<T> | null {
  const id = novy.doklado_id ? String(novy.doklado_id) : "";
  const qr = kodEkasy(novy.qr_raw);
  const cislo = normCislo(novy.document_number);
  const suma = centy(novy.total_amount);
  const den = String(novy.issue_date ?? "").slice(0, 10);
  const zhody: Zhoda<T>[] = [];
  for (const e of existujuce) {
    const zmazany = Boolean(e.zmazany);
    if (id && e.doklado_id && String(e.doklado_id) === id) {
      zhody.push({ doklad: e, ako: "doklado_id", zmazany });
      continue;
    }
    const qe = kodEkasy(e.qr_raw);
    const rovnakaSuma = suma != null && suma === centy(e.total_amount);
    if (qr && qe) {
      if (qr !== qe) continue;
      // UID eKasy je jednoznačné — ten istý nákup aj pri inej sume.
      zhody.push(
        rovnakaSuma
          ? { doklad: e, ako: "rovnaky", zmazany }
          : { doklad: e, ako: "na_kontrolu", zmazany, dovod: "iná suma pri tom istom kóde eKasy" },
      );
      continue;
    }
    if (!den || String(e.issue_date ?? "").slice(0, 10) !== den) continue;
    if (!rovnakyDodavatel(novy, e)) continue;
    const ce = normCislo(e.document_number);
    const rovnakeCislo = Boolean(cislo) && cislo === ce;
    if (e.doklado_id) {
      /*
        Iný doklad Doklada — ten istý len ako doteraz (kľúč IČO + číslo/UID +
        deň + suma): Doklado ich má dva, prenesie sa raz. Bez čísla aj UID sa
        nespája — dva lístky MHD po 1,09 € v ten istý deň sú dva nákupy.
      */
      const idNoveho = cislo || normCislo(novy.qr_raw);
      if (rovnakaSuma && idNoveho && [ce, normCislo(e.qr_raw)].includes(idNoveho))
        zhody.push({ doklad: e, ako: "rovnaky", zmazany });
      continue;
    }
    if (!rovnakaSuma) {
      if (rovnakeCislo) zhody.push({ doklad: e, ako: "na_kontrolu", zmazany, dovod: "iná suma pri tom istom čísle" });
      continue;
    }
    // Bez kódu eKasy na oboch: iné číslo = iný nákup (dva parkovacie lístky) — založí sa ako nový.
    if (!qr && !qe && cislo && ce && !rovnakeCislo) continue;
    if (rovnakeCislo) zhody.push({ doklad: e, ako: "rovnaky", zmazany });
    else
      /*
        Bez čísla (alebo s kódom eKasy len na jednej strane) sa ten istý
        predajca, deň a suma naslepo nezlučuje — nezaloží sa ani nespojí, len
        nález na kontrolu. Založiť by ho nedovolil ani spúšťač v databáze
        (faktero_najdi_duplicitny_blocek, 20261109081005).
      */
      zhody.push({ doklad: e, ako: "na_kontrolu", zmazany, dovod: "rovnaký predajca, deň a suma bez čísla na porovnanie" });
  }
  return vyber(zhody);
}

/** Najprv doklado_id, potom živý doklad pred zmazaným, potom rovnaká suma pred inou. */
function vyber<T>(zhody: Zhoda<T>[]): Zhoda<T> | null {
  const poradie = (z: Zhoda<T>) =>
    (z.ako === "doklado_id" ? 0 : 4) + (z.zmazany ? 2 : 0) + (z.ako === "na_kontrolu" ? 1 : 0);
  return [...zhody].sort((a, b) => poradie(a) - poradie(b))[0] ?? null;
}
