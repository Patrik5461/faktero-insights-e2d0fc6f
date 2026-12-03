/**
 * Výber banky na obrazovke Pripojiť banku.
 *
 * Ľudia texty nečítajú — hľadajú názov svojej banky. Kým bola VÚB napísaná
 * len pri e-mailových notifikáciách, konateľ ju tak aj pripojil, hoci mal
 * Tatra banku a s ňou multibanking (zostatok, celá história pohybov). Preto
 * sa najprv vyberá banka a až potom sa ukáže, ako ju pripojiť.
 *
 * Čo ktoré pripojenie naozaj prinesie (overené v kóde, nie odhad):
 *
 * - Tatra banka cez Premium API — pohyby, zostatok aj mesačné výpisy od banky
 *   (`bank-statements.server`).
 * - Iná slovenská banka cez multibanking Tatra banky — pohyby a zostatok áno,
 *   výpis od banky **nie**: TB ho pre účty vedené inde odmietne
 *   (`PRODUCT_UNKNOWN`), Faktero ho zostaví samo z pohybov
 *   (`vypisy-dogenerovanie.server`).
 * - Fio a Wise cez token — pohyby a zostatok; výpis zostaví Faktero.
 * - E-mailové notifikácie — len pohyby; zostatok len vtedy, keď ho banka
 *   v e-maile uvedie (`banka-notifikacie-parsery`), výpis zostaví Faktero.
 *
 * Čisté funkcie a údaje, aby sa dali skúšať.
 */

export type KodBanky =
  | "tatra"
  | "slsp"
  | "vub"
  | "csob"
  | "prima"
  | "365"
  | "unicredit"
  | "fio"
  | "wise"
  | "revolut"
  | "wallester"
  | "cz"
  | "ina";

/** Ako sa dá banka pripojiť. Prvá voľba je odporúčaná. */
export type Sposob = "tb-api" | "tb-multibanking" | "fio" | "wise" | "revolut" | "wallester" | "email";

export type BankaNaVyber = {
  kod: KodBanky;
  /** Vlastné meno — neprekladá sa. Pri `cz` a `ina` je to slovenský text na preklad. */
  nazov: string;
  prekladat?: boolean;
  /** Skratka na dlaždici. */
  skratka: string;
  /** Farebný akcent dlaždice (pozadie skratky, text je biely). */
  farba: string;
  /** Doplnok pod názvom (napr. ktoré české banky). */
  popis?: string;
  sposoby: Sposob[];
};

export const BANKY: BankaNaVyber[] = [
  { kod: "tatra", nazov: "Tatra banka", skratka: "TB", farba: "#1f2937", sposoby: ["tb-api"] },
  {
    kod: "slsp",
    nazov: "Slovenská sporiteľňa",
    skratka: "SLSP",
    farba: "#2563eb",
    sposoby: ["tb-multibanking", "email"],
  },
  { kod: "vub", nazov: "VÚB", skratka: "VÚB", farba: "#0e7490", sposoby: ["tb-multibanking", "email"] },
  { kod: "csob", nazov: "ČSOB", skratka: "ČSOB", farba: "#1e3a8a", sposoby: ["tb-multibanking", "email"] },
  // Prima banka a 365.bank v One bankingTB nie sú (zoznam TB k 12/2026) — len e-mail.
  { kod: "prima", nazov: "Prima banka", skratka: "PB", farba: "#b91c1c", sposoby: ["email"] },
  { kod: "365", nazov: "365.bank", skratka: "365", farba: "#6d28d9", sposoby: ["email"] },
  {
    kod: "unicredit",
    nazov: "UniCredit Bank",
    skratka: "UC",
    farba: "#be123c",
    sposoby: ["tb-multibanking", "email"],
  },
  { kod: "fio", nazov: "Fio banka", skratka: "Fio", farba: "#1d4ed8", sposoby: ["fio", "email"] },
  { kod: "wise", nazov: "Wise", skratka: "W", farba: "#3f6212", sposoby: ["wise"] },
  { kod: "revolut", nazov: "Revolut Business", skratka: "R", farba: "#18181b", sposoby: ["revolut"] },
  { kod: "wallester", nazov: "Wallester", skratka: "WA", farba: "#0f766e", sposoby: ["wallester"] },
  {
    kod: "cz",
    nazov: "Česká banka",
    prekladat: true,
    skratka: "CZ",
    farba: "#475569",
    popis: "Česká spořitelna, KB, ČSOB, Air Bank, UniCredit, Fio",
    // One bankingTB vedie aj tieto české banky (Patrik 3. 12. 2026, zoznam na tatrabanka.sk).
    sposoby: ["tb-multibanking", "email"],
  },
  {
    kod: "ina",
    nazov: "Iná banka",
    prekladat: true,
    skratka: "?",
    farba: "#64748b",
    sposoby: ["email", "tb-multibanking"],
  },
];

export const KODY_BANK = BANKY.map((b) => b.kod);

export function bankaPodlaKodu(kod: string | null | undefined): BankaNaVyber | null {
  return BANKY.find((b) => b.kod === kod) ?? null;
}

/** Zo `search` adresy — neznámy kód sa ignoruje. */
export function kodZoSearch(v: unknown): KodBanky | undefined {
  return typeof v === "string" && (KODY_BANK as string[]).includes(v) ? (v as KodBanky) : undefined;
}

/** Českej firme ide Fio a česká banka dopredu. */
export function poradieBank(ceska: boolean): BankaNaVyber[] {
  if (!ceska) return BANKY;
  const dopredu: KodBanky[] = ["fio", "cz"];
  return [
    ...dopredu.map((k) => bankaPodlaKodu(k)!),
    ...BANKY.filter((b) => !dopredu.includes(b.kod)),
  ];
}

/** Kódy slovenských bánk v IBAN (pozície 5–8) → dlaždica. */
const SK_KODY: Record<string, KodBanky> = {
  "1100": "tatra",
  "0900": "slsp",
  "0200": "vub",
  "7500": "csob",
  "5600": "prima",
  "6500": "365",
  "3100": "365",
  "1111": "unicredit",
  "8330": "fio",
};

/** Ktorú dlaždicu predvybrať pre účet podľa IBAN (ponuka prepnutia z e-mailu). */
export function kodBankyZIban(iban: string | null | undefined): KodBanky {
  const i = String(iban ?? "")
    .replace(/\s/g, "")
    .toUpperCase();
  if (i.startsWith("SK")) return SK_KODY[i.slice(4, 8)] ?? "ina";
  if (i.startsWith("CZ")) return i.slice(4, 8) === "2010" ? "fio" : "cz";
  return "ina";
}

/** true = áno, false = nie, "cast" = len niekedy (vysvetlí `poznamka`). */
export type Hodnota = true | false | "cast";

export type Schopnosti = {
  pohyby: Hodnota;
  zostatok: Hodnota;
  vypisyOdBanky: Hodnota;
  /** Výpis zostaví Faktero z pohybov (keď ho banka nevydá). */
  vypisZostaviFaktero: boolean;
};

export const SCHOPNOSTI: Record<Sposob, Schopnosti> = {
  "tb-api": { pohyby: true, zostatok: true, vypisyOdBanky: true, vypisZostaviFaktero: false },
  "tb-multibanking": { pohyby: true, zostatok: true, vypisyOdBanky: false, vypisZostaviFaktero: true },
  fio: { pohyby: true, zostatok: true, vypisyOdBanky: false, vypisZostaviFaktero: true },
  wise: { pohyby: true, zostatok: true, vypisyOdBanky: false, vypisZostaviFaktero: true },
  revolut: { pohyby: true, zostatok: true, vypisyOdBanky: false, vypisZostaviFaktero: true },
  wallester: { pohyby: true, zostatok: true, vypisyOdBanky: false, vypisZostaviFaktero: true },
  email: { pohyby: true, zostatok: "cast", vypisyOdBanky: false, vypisZostaviFaktero: true },
};

/** Účty z e-mailových notifikácií — `bank_connections.provider`. */
export const PROVIDER_EMAIL = "email";

/**
 * Koľko napojených účtov firmy chodí len cez e-mail (podľa IBAN, ako počíta
 * `prehlad_firiem_stav`). Vstup = riadky `bank_accounts` s pripojením.
 */
export function pocetCezEmailPodlaFirmy(
  riadky: Array<{
    company_id: string;
    id: string;
    iban: string | null;
    unavailable_since?: string | null;
    bank_connections: { provider: string | null; status: string | null } | null;
  }>,
): Map<string, number> {
  const mnoziny = new Map<string, Set<string>>();
  for (const r of riadky) {
    const k = r.bank_connections;
    if (!k || k.provider !== PROVIDER_EMAIL || k.status !== "connected" || r.unavailable_since) continue;
    const iban = String(r.iban ?? "")
      .replace(/\s/g, "")
      .toUpperCase();
    const kluc = iban || `ID:${r.id}`;
    if (!mnoziny.has(r.company_id)) mnoziny.set(r.company_id, new Set());
    mnoziny.get(r.company_id)!.add(kluc);
  }
  return new Map([...mnoziny].map(([firma, s]) => [firma, s.size]));
}
