/*
  Chyby z B2B API Sociálnej poisťovne a ich ľudský text. Zdieľané klientom
  aj serverom — bez sieťového kódu.
*/

export type DruhChybySp =
  /** Token neplatí (invalid_grant, 401 z IDM) — treba vydať nový v portáli SP. */
  | "token"
  /** Token platí, ale subjekt nemá oprávnenie na VS / službu (401/403 z API). */
  | "opravnenie"
  /** SP nedostupná / 5xx aj po opakovaní. */
  | "nedostupne"
  /** 404 — záznam neexistuje. */
  | "nenajdene"
  /** Iná chyba (4xx s chybovým kódom SP). */
  | "ina";

export class SpChyba extends Error {
  druh: DruhChybySp;
  status: number | null;
  kod: string | null;
  constructor(druh: DruhChybySp, sprava: string, status: number | null = null, kod: string | null = null) {
    super(sprava);
    this.name = "SpChyba";
    this.druh = druh;
    this.status = status;
    this.kod = kod;
  }
}

export function jeSpChyba(e: unknown): e is SpChyba {
  return e instanceof Error && (e as SpChyba).name === "SpChyba" && "druh" in (e as object);
}

/** Text pre človeka — bez technických detailov, s tým, čo má urobiť. */
export function popisChybySp(e: unknown): string {
  if (!jeSpChyba(e)) return String((e as Error)?.message ?? e ?? "Neznáma chyba");
  switch (e.druh) {
    case "token":
      return "Sociálna poisťovňa token neprijala — vypršal alebo bol zrušený. Vydajte nový OFFLINE token v portáli SP (B2B služby → Správa subjektu) a vložte ho v Nastaveniach.";
    case "opravnenie":
      return "Sociálna poisťovňa odmietla prístup — používateľ, ktorý token vydal, nemá oprávnenie pre tento variabilný symbol alebo službu. Skontrolujte VS a oprávnenia v portáli SP.";
    case "nedostupne":
      return "Sociálna poisťovňa práve neodpovedá. Skúsime to znova neskôr.";
    case "nenajdene":
      return "Sociálna poisťovňa záznam nenašla.";
    default:
      return e.message || "Sociálna poisťovňa vrátila chybu.";
  }
}

/** Je to chyba, pri ktorej token zjavne prestal fungovať (označiť pripojenie). */
export function jeChybaTokenu(e: unknown): boolean {
  return jeSpChyba(e) && e.druh === "token";
}
