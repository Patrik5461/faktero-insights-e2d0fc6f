/*
  Tvary formulárov, ktoré posiela prehliadač na server (RLFO a výkazy).
  Rodné číslo prehliadač nikdy neposiela ani nedostane — server ho doplní
  podľa `employee_id` zo šifrovanej karty zamestnanca (employee_get_pii_service,
  zapíše sa do auditu). Zamestnávateľa (VS, IČO, názov) doplní server z firmy.
*/
import type { RegList, Vystavenie, VerziaRlzec } from "./rlfo";
import type { RiadokVykazu } from "./vykazy";
import type { RozsahFondov } from "./sadzby";

/** Registračný list z formulára — `fo.rc` je prázdne, server ho doplní podľa `employee_id`. */
export type RegListFormulara = RegList & { employee_id: string };

export type RlfoFormular = {
  listy: RegListFormulara[];
  vystavenie: Vystavenie;
  verzia?: VerziaRlzec;
};

export type RiadokFormulara = Omit<RiadokVykazu, "rc"> & {
  employee_id?: string | null;
  /** Len riadok bez karty zamestnanca (ručne pridaný) — inak server RČ doplní sám. */
  rc?: string | null;
  /** Či má zamestnanec v karte rodné číslo (len na zobrazenie). */
  maRc?: boolean;
};

export type VykazFormular = {
  druh: "MV" | "VPP";
  obdobie: string;
  denVyplaty?: string | null;
  typVykazu: "R" | "O";
  cisloVykazu?: string | null;
  fOsoba: { priezvisko: string; meno: string; tel: string; mail: string };
  zostavil: string;
  datum?: string | null;
  iban?: string | null;
  riadky: RiadokFormulara[];
};

/** Typ zamestnanca podľa druhu zmluvy v module Zamestnanci (návrh, človek ho môže zmeniť). */
export function typZecZoZmluvy(kind: string | null | undefined): { typZec: string; zecPomer: 1 | 2 | 3 | 4 | null } {
  switch (kind) {
    case "dovp":
      return { typZec: "ZECD1", zecPomer: null };
    case "dopc":
      return { typZec: "ZECD2", zecPomer: null };
    case "brigadnicka":
      return { typZec: "ZECD3", zecPomer: null };
    case "ina":
      return { typZec: "ZEC", zecPomer: 4 };
    default:
      return { typZec: "ZEC", zecPomer: 2 };
  }
}

/** Pohlavie z rodného čísla (žena má k mesiacu pripočítaných 50). */
export function pohlavieZRc(rc: string | null | undefined): "1" | "2" | "0" {
  const c = String(rc ?? "").replace(/\D/g, "");
  if (c.length < 4) return "0";
  const mm = Number(c.slice(2, 4));
  return mm > 50 ? "2" : "1";
}

/** Návrh rozsahu fondov podľa typu zamestnanca (človek ho pri odvodovej výnimke upraví). */
export function predvolenyRozsah(typZec: string): RozsahFondov {
  const vsetko: RozsahFondov = { np: true, sp: true, ip: true, pvn: true, up: true, gp: true, rfs: true, pfp: true, osp: false };
  // Dlhodobo nezamestnaný (ZECDN): platí sa len úrazové a garančné poistenie.
  if (typZec === "ZECDN") return { ...vsetko, np: false, sp: false, ip: false, pvn: false, rfs: false, pfp: false };
  return vsetko;
}
