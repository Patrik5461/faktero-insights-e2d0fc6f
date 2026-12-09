/**
 * Vzhľad dokladov (Nastavenia → Vzhľad faktúry, Tony 9. 12. 2026).
 *
 * Jeden generátor (`pdf-generator.server.ts`) kreslí faktúry, zálohové
 * faktúry, dobropisy, daňové doklady k platbe, cenové ponuky aj faktúry –
 * dodacie listy. Vzhľad mení len farby a hustotu, nie obsah ani poradie
 * blokov — povinné náležitosti sú vo všetkých troch rovnaké.
 *
 *  - klasicky  — čierno-biely, bez farby akcentu; vhodný na tlač,
 *  - moderny   — jemná farba firmy (hlavička tabuľky, rámik súčtu), väčšia
 *                suma na úhradu; to je dnešný vzhľad bez zelenej čiary hore,
 *  - kompaktny — hlavička v jednom pásiku, menšie písmo a riadkovanie
 *                položiek; na doklady s veľa položkami.
 *
 * Existujúce firmy majú v stĺpci NULL a kreslia sa ako „moderny“, aby sa im
 * vzhľad zmenil čo najmenej; nové firmy dostanú z databázy „klasicky“.
 */

export const VZHLADY_FAKTURY = [
  {
    kod: "klasicky",
    nazov: "Klasický",
    popis: "Čierno-biely, bez farieb. Dodávateľ a odberateľ v rámčekoch vedľa seba.",
  },
  {
    kod: "moderny",
    nazov: "Moderný",
    popis: "Jemná farba firmy a väčšia suma na úhradu.",
  },
  {
    kod: "kompaktny",
    nazov: "Kompaktný",
    popis: "Čo najmenej miesta — hlavička v jednom pásiku, menšie písmo položiek. Pre doklady s veľa položkami.",
  },
] as const;

export type VzhladFaktury = (typeof VZHLADY_FAKTURY)[number]["kod"];

/** Stĺpec bez hodnoty (firma spred 9. 12. 2026) = dnešný vzhľad. */
export const VZHLAD_EXISTUJUCICH_FIRIEM: VzhladFaktury = "moderny";
/** Predvolený vzhľad novej firmy (default stĺpca v databáze). */
export const VZHLAD_NOVYCH_FIRIEM: VzhladFaktury = "klasicky";

export function jeVzhladFaktury(v: unknown): v is VzhladFaktury {
  return VZHLADY_FAKTURY.some((x) => x.kod === v);
}

export function vzhladFaktury(v: unknown): VzhladFaktury {
  return jeVzhladFaktury(v) ? v : VZHLAD_EXISTUJUCICH_FIRIEM;
}

export type ParametreVzhladu = {
  vzhlad: VzhladFaktury;
  /** Kreslí sa farbou akcentu firmy; inak čiernou a sivou. */
  farebny: boolean;
  /** Hlavička (logo, nadpis, číslo) v jednom nízkom pásiku. */
  hlavickaVPasiku: boolean;
  /** Rámik „Spolu k úhrade“ — plný farebný, alebo len orámovaný (klasický). */
  sumaPlnyRamik: boolean;
  sumaVelkost: number;
  sumaVyska: number;
  nadpisVelkost: number;
  polozkaNazov: number;
  polozkaPopis: number;
  polozkaCisla: number;
  /** Vnútorný okraj riadku položky zhora a zdola. */
  riadokOdsadenie: number;
  /** Najmenšia výška riadku položky. */
  riadokMin: number;
  hlavickaTabulkyVyska: number;
  metaVyska: number;
  /** Hlavička tabuľky položiek podfarbená farbou akcentu (moderný). */
  tabulkaVoFarbe: boolean;
};

export function parametreVzhladu(v: unknown): ParametreVzhladu {
  const vzhlad = vzhladFaktury(v);
  const zaklad: ParametreVzhladu = {
    vzhlad,
    farebny: true,
    hlavickaVPasiku: false,
    sumaPlnyRamik: true,
    sumaVelkost: 16,
    sumaVyska: 48,
    nadpisVelkost: 26,
    polozkaNazov: 10,
    polozkaPopis: 8.5,
    polozkaCisla: 10,
    riadokOdsadenie: 5.5,
    riadokMin: 23,
    hlavickaTabulkyVyska: 22,
    metaVyska: 40,
    tabulkaVoFarbe: false,
  };
  if (vzhlad === "klasicky") return { ...zaklad, farebny: false, sumaPlnyRamik: false };
  if (vzhlad === "moderny") return { ...zaklad, sumaVelkost: 20, tabulkaVoFarbe: true };
  return {
    ...zaklad,
    hlavickaVPasiku: true,
    sumaVelkost: 13,
    sumaVyska: 34,
    nadpisVelkost: 16,
    polozkaNazov: 8.5,
    polozkaPopis: 7.5,
    polozkaCisla: 8.5,
    riadokOdsadenie: 2,
    riadokMin: 13,
    hlavickaTabulkyVyska: 16,
    metaVyska: 30,
  };
}

/** Farba z loga: najčastejší sýty odtieň (pixely RGBA), alebo null. */
export function farbaZPixelov(data: ArrayLike<number>): string | null {
  const kose = new Map<string, { n: number; r: number; g: number; b: number }>();
  for (let i = 0; i + 3 < data.length; i += 4) {
    const r = data[i],
      g = data[i + 1],
      b = data[i + 2],
      a = data[i + 3];
    if (a < 200) continue;
    const max = Math.max(r, g, b),
      min = Math.min(r, g, b);
    // Biele pozadie, čierny text a sivé tiene farbu firmy neurčujú.
    if (max - min < 40 || max < 50 || min > 230) continue;
    const k = `${r >> 5}-${g >> 5}-${b >> 5}`;
    const kos = kose.get(k) ?? { n: 0, r: 0, g: 0, b: 0 };
    kos.n++;
    kos.r += r;
    kos.g += g;
    kos.b += b;
    kose.set(k, kos);
  }
  let najlepsi: { n: number; r: number; g: number; b: number } | null = null;
  for (const k of kose.values()) if (!najlepsi || k.n > najlepsi.n) najlepsi = k;
  if (!najlepsi || najlepsi.n < 20) return null;
  const hex = (x: number) =>
    Math.round(x / najlepsi!.n)
      .toString(16)
      .padStart(2, "0");
  return `#${hex(najlepsi.r)}${hex(najlepsi.g)}${hex(najlepsi.b)}`.toUpperCase();
}
