/**
 * Živé čísla do pásu dôvery na úvodnej stránke
 * („Faktero už používa N firiem · spracovaných D+ dokladov · M mil. € vo faktúrach“).
 *
 * Tu sú len čisté pravidlá (ktorá firma sa ráta, zaokrúhlenie, formát) — dáta
 * číta `verejne-cisla.server.ts`. Všetko sa zaokrúhľuje NADOL: verejný web
 * nesmie sľúbiť viac, než je pravda.
 */
import { lokalJazyka, type Jazyk } from "@/lib/i18n/jazyk";

/** To, čo verejný endpoint vracia — len tri agregované čísla, nič iné. */
export type VerejneCisla = {
  /** Počet skutočných firiem (bez testovacích kópií, demo a QA firiem, bez pozastavených). */
  firmy: number;
  /** Vydané faktúry + prijaté faktúry + bločky + bankové pohyby. */
  doklady: number;
  /** Súčet vydaných faktúr v EUR (dobropisy odpočítané, zálohové bez). */
  objemEur: number;
};

/*
  Demo a QA firmy nemajú v databáze príznak (testovacie kópie áno —
  `testovacia_pre`), poznať ich len podľa názvu: „Demo QA 2 s.r.o.“,
  „QA Česká s.r.o.“, „Faktero Demo s.r.o.“, „Test“, „test2“, „Testovacia firma“,
  „Test Zmazanie s.r.o.“. Slovo musí stáť na začiatku samostatne, nech
  „Testa s.r.o.“ alebo „Qatar Trade“ ostanú skutočnými firmami.
*/
const DEMO_NAZOV = /^(test|demo|qa)(\d*)(?![\p{L}])|faktero demo|testovacia firma/iu;

/** Firma, ktorá sa do verejných čísel nepočíta (testovacia kópia alebo demo/QA). */
export function jeNeskutocnaFirma(f: { name?: string | null; testovacia_pre?: string | null }): boolean {
  if (f.testovacia_pre) return true;
  return DEMO_NAZOV.test((f.name ?? "").trim());
}

/** Suma vydanej faktúry v EUR: `total_eur`, pri EUR `total`, inak `total / kurz` (kurz = mena za 1 €). */
export function sumaVEur(f: {
  total?: number | string | null;
  total_eur?: number | string | null;
  currency?: string | null;
  exchange_rate?: number | string | null;
}): number {
  if (f.total_eur != null && f.total_eur !== "") return Number(f.total_eur) || 0;
  const total = Number(f.total ?? 0) || 0;
  if (!f.currency || f.currency === "EUR") return total;
  const kurz = Number(f.exchange_rate ?? 0);
  return kurz > 0 ? total / kurz : 0;
}

const nadol = (n: number, krok: number) => Math.floor(Math.max(0, n) / krok) * krok;

function cislo(n: number, jazyk: Jazyk): string {
  return new Intl.NumberFormat(lokalJazyka(jazyk), { maximumFractionDigits: 0 }).format(n);
}

/** Počet firiem v jazyku stránky (35 → „35“, 1 250 → „1 250“). */
export function formatFiriem(n: number, jazyk: Jazyk): string {
  return cislo(Math.max(0, Math.floor(n)), jazyk);
}

/**
 * Doklady nadol na tisíce s „+“ (34 805 → „34 000+“). Pod tisíc nadol na
 * stovky (870 → „800+“), pod sto presne — nech pás neukáže „0+“.
 */
export function formatDokladov(n: number, jazyk: Jazyk): string {
  const v = n >= 1000 ? nadol(n, 1000) : n >= 100 ? nadol(n, 100) : Math.max(0, Math.floor(n));
  return n >= 100 ? `${cislo(v, jazyk)}+` : cislo(v, jazyk);
}

const MILION = { sk: "mil.", cs: "mil.", de: "Mio." } as const;
const TISIC = { sk: "tis.", cs: "tis.", de: "Tsd." } as const;

/**
 * Objem faktúr nadol na celé milióny („11 mil. €“, nemecky „11 Mio. €“),
 * pod milión nadol na tisíce („980 tis. €“). Pod tisíc eur vráti null —
 * takú časť pásu je lepšie vynechať.
 */
export function formatObjemu(eur: number, jazyk: Jazyk): string | null {
  if (!Number.isFinite(eur) || eur < 1000) return null;
  // Medzera pred jednotkou nezalomiteľná — „11 mil. €“ sa nemá rozdeliť na dva riadky.
  if (eur >= 1_000_000) return `${cislo(Math.floor(eur / 1_000_000), jazyk)} ${MILION[jazyk]} €`;
  return `${cislo(Math.floor(eur / 1000), jazyk)} ${TISIC[jazyk]} €`;
}

/** Odpoveď endpointu je použiteľná, len keď sú všetky čísla rozumné — inak sa pás skryje. */
export function suCislaPlatne(c: VerejneCisla | null | undefined): c is VerejneCisla {
  return (
    !!c &&
    Number.isFinite(c.firmy) &&
    Number.isFinite(c.doklady) &&
    Number.isFinite(c.objemEur) &&
    c.firmy > 0 &&
    c.doklady > 0
  );
}
