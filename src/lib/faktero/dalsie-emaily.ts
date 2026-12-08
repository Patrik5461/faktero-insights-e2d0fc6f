/*
  Viac e-mailov pri odberateľovi (Timotea, 8. 12. 2026).

  `customers.email` je hlavná adresa — eFaktúra, portál odberateľa a všetko
  ostatné, čo potrebuje jednu adresu, ju používa ďalej. Ďalšie adresy sú
  v `customers.dalsie_emaily` (jsonb pole), každá s voliteľnou poznámkou
  („účtovníctvo“) a príznakom „Uviesť na faktúre“.

  - Na doklade (PDF) je hlavná adresa ako doteraz a za ňou ďalšie označené
    „Uviesť na faktúre“ — z kópie `customer_emaily_na_doklade`, ktorú pri
    vystavení urobí spúšťač v databáze (stará faktúra sa zmenou adresára nemení).
  - Pri odoslaní e-mailom sú predvyplnení hlavná + všetky ďalšie adresy.

  Formát kontroluje aj databáza (`faktero_dalsie_emaily_platne`) — výraz
  `EMAIL_RE` je ten istý.
*/

import { z } from "zod";

export type DalsiEmail = {
  email: string;
  poznamka?: string | null;
  na_fakture: boolean;
};

/** Toľko ďalších adries najviac (rovnaký strop drží CHECK v databáze). */
export const MAX_DALSICH_EMAILOV = 20;
/** Najdlhšia poznámka pri adrese. */
export const MAX_POZNAMKA = 100;
/** Najviac adresátov v jednom odoslaní z okna (strážca má vlastné stropy). */
export const MAX_ADRESATOV = 20;

/** Rovnaké pravidlo ako v databáze — bez medzier, čiarok a zátvoriek, doména s bodkou. */
const EMAIL_RE = /^[^\s@,;<>"()]+@[^\s@,;<>"()]+\.[^\s@,;<>"().]{2,}$/;

export function jePlatnyEmail(v: unknown): boolean {
  const s = String(v ?? "").trim();
  return s.length > 0 && s.length <= 254 && EMAIL_RE.test(s);
}

const kluc = (e: string) => e.trim().toLowerCase();

/**
 * Text s jednou alebo viacerými adresami („a@x.sk; b@x.sk“, „a@x.sk, b@x.sk“,
 * aj po riadkoch) → zoznam adries bez prázdnych a duplicít (poradie ostáva).
 */
export function rozdelEmaily(text: unknown): string[] {
  const out: string[] = [];
  const videne = new Set<string>();
  for (const cast of String(text ?? "").split(/[,;\n\r\t]+|\s+(?=[^\s@]+@)/)) {
    const e = cast.trim().replace(/^<|>$/g, "");
    if (!e || videne.has(kluc(e))) continue;
    videne.add(kluc(e));
    out.push(e);
  }
  return out;
}

/**
 * Ďalšie e-maily z databázy (alebo z API) do bezpečného tvaru: len platné
 * adresy, bez duplicít a bez hlavnej adresy, poznámka orezaná.
 */
export function normalizujDalsieEmaily(raw: unknown, hlavny?: string | null): DalsiEmail[] {
  let pole: unknown = raw;
  if (typeof raw === "string") {
    try {
      pole = JSON.parse(raw);
    } catch {
      pole = [];
    }
  }
  if (!Array.isArray(pole)) return [];
  const videne = new Set<string>(hlavny ? [kluc(hlavny)] : []);
  const out: DalsiEmail[] = [];
  for (const p of pole) {
    const z = typeof p === "string" ? { email: p } : (p as Record<string, unknown> | null);
    if (!z || typeof z !== "object") continue;
    const email = String(z.email ?? "").trim();
    if (!jePlatnyEmail(email) || videne.has(kluc(email))) continue;
    videne.add(kluc(email));
    const poznamka = String(z.poznamka ?? "").trim().slice(0, MAX_POZNAMKA);
    out.push({ email, poznamka: poznamka || null, na_fakture: z.na_fakture === true });
    if (out.length >= MAX_DALSICH_EMAILOV) break;
  }
  return out;
}

/** Chyba jedného riadku vo formulári; `null` = v poriadku (prázdny riadok sa pri uložení vynechá). */
export type ChybaEmailu = "neplatny" | "duplicitny" | "hlavny" | "poznamka" | null;

/**
 * Kontrola riadkov formulára — vráti chybu ku každému riadku (rovnaké poradie).
 * Prázdna adresa nie je chyba, pri uložení sa riadok vynechá.
 */
export function chybyDalsichEmailov(riadky: DalsiEmail[], hlavny?: string | null): ChybaEmailu[] {
  const videne = new Set<string>();
  return riadky.map((r) => {
    const e = String(r.email ?? "").trim();
    if (String(r.poznamka ?? "").trim().length > MAX_POZNAMKA) return "poznamka";
    if (!e) return null;
    if (!jePlatnyEmail(e)) return "neplatny";
    if (hlavny && kluc(hlavny) === kluc(e)) return "hlavny";
    if (videne.has(kluc(e))) return "duplicitny";
    videne.add(kluc(e));
    return null;
  });
}

/** Slovenský text chyby (ide cez t()). */
export function textChybyEmailu(ch: ChybaEmailu): string | null {
  switch (ch) {
    case "neplatny":
      return "Neplatná e-mailová adresa.";
    case "duplicitny":
      return "Táto adresa je už v zozname.";
    case "hlavny":
      return "To je hlavný e-mail — netreba ho pridávať znova.";
    case "poznamka":
      return "Poznámka je príliš dlhá (najviac 100 znakov).";
    default:
      return null;
  }
}

/** Riadky formulára na zápis — prázdne vynechá, inak ako `normalizujDalsieEmaily`. */
export function dalsieEmailyNaZapis(riadky: DalsiEmail[], hlavny?: string | null): DalsiEmail[] {
  return normalizujDalsieEmaily(
    riadky.filter((r) => String(r.email ?? "").trim()),
    hlavny,
  );
}

/**
 * Predvyplnení adresáti odoslania: hlavná adresa a za ňou všetky ďalšie
 * (bez ohľadu na „Uviesť na faktúre“ — to sa týka len PDF).
 */
export function adresatiOdberatela(hlavny: string | null | undefined, dalsie: unknown): string[] {
  const out: string[] = [];
  const videne = new Set<string>();
  const pridaj = (e: string) => {
    const s = e.trim();
    if (!jePlatnyEmail(s) || videne.has(kluc(s))) return;
    videne.add(kluc(s));
    out.push(s);
  };
  for (const e of rozdelEmaily(hlavny)) pridaj(e);
  for (const d of normalizujDalsieEmaily(dalsie)) pridaj(d.email);
  return out.slice(0, MAX_ADRESATOV);
}

/**
 * E-maily v bloku odberateľa na doklade: hlavný (ako doteraz) a za ním kópia
 * adries označených „Uviesť na faktúre“ z chvíle vystavenia.
 */
export function emailyNaDoklade(doklad: {
  customer_email?: string | null;
  customer_emaily_na_doklade?: unknown;
}): string[] {
  const out: string[] = [];
  const videne = new Set<string>();
  const dalsie = Array.isArray(doklad.customer_emaily_na_doklade)
    ? (doklad.customer_emaily_na_doklade as unknown[])
    : [];
  for (const e of [doklad.customer_email, ...dalsie]) {
    const s = String(e ?? "").trim();
    if (!s || videne.has(kluc(s))) continue;
    videne.add(kluc(s));
    out.push(s);
  }
  return out;
}

/**
 * Adresáti z okna odoslania (pole aj text s čiarkami) → overený zoznam.
 * Vyhodí chybu s hláškou, keď nie je nikto alebo je adresa neplatná.
 */
export function overAdresatov(vstup: Array<string | null | undefined>): string[] {
  const adresy = rozdelEmaily(vstup.filter(Boolean).join(","));
  if (!adresy.length) throw new Error("Zadajte adresu príjemcu.");
  const zle = adresy.filter((a) => !jePlatnyEmail(a));
  if (zle.length) throw new Error(`Neplatná e-mailová adresa: ${zle.join(", ")}`);
  if (adresy.length > MAX_ADRESATOV)
    throw new Error(`Najviac ${MAX_ADRESATOV} adresátov v jednom e-maile.`);
  return adresy;
}

/** Hlavná + ďalšie adresy z jedného textového poľa importu („a@x.sk; b@x.sk“). */
export function emailyZImportu(text: unknown): { email: string | null; dalsie_emaily: DalsiEmail[] } {
  const vsetky = rozdelEmaily(text).filter(jePlatnyEmail);
  if (!vsetky.length) {
    // Neplatný jediný text sa nezahadzuje — ostane ako hlavný, ako doteraz.
    const s = String(text ?? "").trim();
    return { email: s || null, dalsie_emaily: [] };
  }
  const [hlavny, ...ostatne] = vsetky;
  return {
    email: hlavny,
    dalsie_emaily: normalizujDalsieEmaily(
      ostatne.map((email) => ({ email, na_fakture: false })),
      hlavny,
    ),
  };
}

/**
 * Adresáti odoslania faktúry či upomienky.
 *
 * - `zadane` — adresy z okna alebo API (pole aj text s čiarkami); keď nie sú,
 *   platí `hlavny` (adresa z faktúry/adresára) ako doteraz,
 * - `sDalsimi` — pridať všetky ďalšie e-maily odberateľa z adresára
 *   (hromadné odoslanie, appka, API bez adresáta, automatické upomienky).
 * Vyhodí chybu, keď nie je komu poslať alebo je adresa neplatná.
 */
export function zostavAdresatov(a: {
  zadane?: Array<string | null | undefined>;
  hlavny?: string | null;
  dalsie?: unknown;
  sDalsimi?: boolean;
}): string[] {
  const zadane = (a.zadane ?? []).filter((s) => String(s ?? "").trim());
  const zaklad = zadane.length ? zadane : [a.hlavny];
  const dalsie = a.sDalsimi ? normalizujDalsieEmaily(a.dalsie).map((d) => d.email) : [];
  return overAdresatov([...zaklad, ...dalsie]);
}

/**
 * Pole `dalsie_emaily` vo verejnom API (customers, import kontaktov). Výstup je
 * už upravený (`normalizujDalsieEmaily`) — duplicity a hlavný e-mail vypadnú.
 */
export const DalsieEmailyApi = z
  .array(
    z.object({
      email: z
        .string()
        .trim()
        .max(254)
        .refine((e) => jePlatnyEmail(e), "Neplatná e-mailová adresa."),
      poznamka: z.string().max(MAX_POZNAMKA).nullish(),
      na_fakture: z.boolean().optional(),
    }),
  )
  .max(MAX_DALSICH_EMAILOV);
