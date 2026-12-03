/**
 * Stav bankových účtov pre upozornenie na Prehľade.
 *
 * Pravidlá sú tie isté ako v databázovej funkcii `prehlad_firiem_stav`
 * (Správa firiem) a na stránke Bankové účty:
 * - účty sa počítajú podľa IBAN-u (bez IBAN-u podľa id), jeden IBAN v dvoch
 *   pripojeniach je jeden účet a má problém, keď ho má hociktoré pripojenie;
 * - problém = pripojenie nie je `connected`, banka účet nepozná
 *   (`unavailable_since`), alebo pohyby nechodia dlhšie než 48 h
 *   (`pohybyZastarane`);
 * - súhlas = banka účet nepozná alebo chyba pohybov je chyba súhlasu
 *   (`jeChybaSuhlasu`). K nemu patrí ešte stav pripojenia „Súhlas vypršal /
 *   zrušený“ (`expired`, `revoked`) — to je len slovo pre človeka, problém
 *   je to už podľa prvého pravidla.
 *
 * Účet z e-mailových notifikácií je pripojený, keď pripojenie beží — pohyby
 * mu chodia z e-mailov banky.
 *
 * Čistá funkcia, nech sa dá skúšať bez databázy.
 */
import { jeChybaSuhlasu, pohybyZastarane } from "./bank-stav-pohybov";
import { nazovBanky } from "./banka-z-iban";
import { PROVIDER_EMAIL } from "./pripojit-banku";

export type UcetPrehladuBanky = {
  id: string;
  iban: string | null;
  account_name: string | null;
  bank_connection_id?: string | null;
  last_synced_at?: string | null;
  unavailable_since?: string | null;
  pohyby_ok_at?: string | null;
  pohyby_chyba?: string | null;
  /** Pripojenie — `null`, keď ho RLS nedá (nie správca firmy). */
  bank_connections?: {
    id?: string | null;
    provider?: string | null;
    status?: string | null;
    last_synced_at?: string | null;
  } | null;
};

/** Prečo účet nefunguje — od najhoršieho. */
export type DovodBanky = "odpojene" | "suhlas" | "nepozna" | "meskaju";

export type ProblemUctuBanky = {
  kluc: string;
  nazov: string;
  iban: string | null;
  banka: string | null;
  provider: string | null;
  connectionId: string | null;
  dovod: DovodBanky;
  /** `chyba` = bez človeka sa to neopraví (červené), `pozor` = pohyby meškajú (žlté). */
  zavaznost: "chyba" | "pozor";
  /** Odkedy pohyby nechodia (pri `meskaju`). */
  od: string | null;
  /** Súhlas sa dá obnoviť priamo (Tatra banka a jej multibanking). */
  obnovitSuhlas: boolean;
};

export type StavBankyPrehladu =
  | { stav: "ziadna" }
  | {
      stav: "ok";
      spolu: number;
      cezEmail: number;
      posledna: string | null;
    }
  | {
      stav: "problem";
      spolu: number;
      cezEmail: number;
      posledna: string | null;
      zavaznost: "chyba" | "pozor";
      ucty: ProblemUctuBanky[];
    };

const PORADIE: Record<DovodBanky, number> = { odpojene: 0, suhlas: 1, nepozna: 2, meskaju: 3 };

function klucUctu(u: UcetPrehladuBanky): string {
  const iban = String(u.iban ?? "")
    .replace(/\s/g, "")
    .toUpperCase();
  return iban || `ID:${u.id}`;
}

/** Dôvod problému jedného riadku, alebo `null`, keď je v poriadku. */
export function dovodProblemu(u: UcetPrehladuBanky, teraz: Date = new Date()): DovodBanky | null {
  const status = u.bank_connections?.status ?? null;
  if (status && status !== "connected") {
    return status === "expired" || status === "revoked" ? "suhlas" : "odpojene";
  }
  if (u.unavailable_since) return "nepozna";
  if (pohybyZastarane(u, teraz)) return jeChybaSuhlasu(u.pohyby_chyba ?? "") ? "suhlas" : "meskaju";
  return null;
}

function neskorsi(a: string | null, b: string | null | undefined): string | null {
  if (!b) return a;
  if (!a) return b;
  return Date.parse(b) > Date.parse(a) ? b : a;
}

export function stavBankyPrehladu(
  riadky: readonly UcetPrehladuBanky[],
  teraz: Date = new Date(),
): StavBankyPrehladu {
  if (!riadky.length) return { stav: "ziadna" };

  const skupiny = new Map<string, UcetPrehladuBanky[]>();
  for (const r of riadky) {
    const k = klucUctu(r);
    skupiny.set(k, [...(skupiny.get(k) ?? []), r]);
  }

  let posledna: string | null = null;
  let cezEmail = 0;
  const ucty: ProblemUctuBanky[] = [];
  for (const [kluc, rs] of skupiny) {
    for (const r of rs) {
      posledna = neskorsi(posledna, r.last_synced_at);
      posledna = neskorsi(posledna, r.pohyby_ok_at);
      posledna = neskorsi(posledna, r.bank_connections?.last_synced_at);
    }
    if (rs.every((r) => r.bank_connections?.provider === PROVIDER_EMAIL)) cezEmail++;

    // Najhorší riadok účtu rozhodne o dôvode.
    let najhorsi: { r: UcetPrehladuBanky; d: DovodBanky } | null = null;
    for (const r of rs) {
      const d = dovodProblemu(r, teraz);
      if (d && (!najhorsi || PORADIE[d] < PORADIE[najhorsi.d])) najhorsi = { r, d };
    }
    if (!najhorsi) continue;
    const { r, d } = najhorsi;
    const provider = r.bank_connections?.provider ?? null;
    ucty.push({
      kluc,
      nazov: r.account_name || r.iban || "",
      iban: r.iban ?? null,
      banka: nazovBanky(r.iban, provider),
      provider,
      connectionId: r.bank_connections?.id ?? r.bank_connection_id ?? null,
      dovod: d,
      zavaznost: d === "meskaju" ? "pozor" : "chyba",
      od: d === "meskaju" ? (r.pohyby_ok_at ?? null) : null,
      // „Obnoviť súhlas“ vie len Tatra banka (aj multibanking) — tak ako na Bankových účtoch.
      obnovitSuhlas: d !== "meskaju" && d !== "odpojene" && provider === "tatrabanka",
    });
  }

  const spolu = skupiny.size;
  if (!ucty.length) return { stav: "ok", spolu, cezEmail, posledna };
  ucty.sort((a, b) => PORADIE[a.dovod] - PORADIE[b.dovod] || a.nazov.localeCompare(b.nazov));
  return {
    stav: "problem",
    spolu,
    cezEmail,
    posledna,
    zavaznost: ucty.some((u) => u.zavaznost === "chyba") ? "chyba" : "pozor",
    ucty,
  };
}

/** IBAN skrátene na telefón: „SK31 … 5678“. */
export function skratenyIban(iban: string | null | undefined): string {
  const i = String(iban ?? "")
    .replace(/\s/g, "")
    .toUpperCase();
  if (i.length <= 8) return i;
  return `${i.slice(0, 4)} … ${i.slice(-4)}`;
}

/** „pred chvíľou“, „pred 12 min“, „pred 3 h“, „pred 2 dňami“ — kľúč pre t() a jeho číslo. */
export function casOdSynchronizacie(
  kedy: string | null,
  teraz: Date = new Date(),
): { kluc: string; n: number } | null {
  if (!kedy) return null;
  const ms = teraz.getTime() - Date.parse(kedy);
  if (!Number.isFinite(ms)) return null;
  const min = Math.floor(ms / 60_000);
  if (min < 1) return { kluc: "pred chvíľou", n: 0 };
  if (min < 60) return { kluc: "pred {n} min", n: min };
  const h = Math.floor(min / 60);
  if (h < 24) return { kluc: "pred {n} h", n: h };
  const d = Math.floor(h / 24);
  return { kluc: d === 1 ? "pred 1 dňom" : "pred {n} dňami", n: d };
}

/** Kľúč localStorage pre zavretú výzvu „Pripojte banku“ — po firme. */
export function klucVyzvyBanky(companyId: string): string {
  return `faktero.prehlad.vyzva-banka.${companyId}`;
}
