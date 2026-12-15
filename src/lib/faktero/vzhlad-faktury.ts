/**
 * Vzhľad dokladov (Nastavenia → Vzhľad faktúry, Tony 9. 12. 2026).
 *
 * Jeden generátor (`pdf-generator.server.ts`) kreslí faktúry, zálohové
 * faktúry, dobropisy, daňové doklady k platbe, cenové ponuky aj faktúry –
 * dodacie listy. Vzhľad mení farby, hustotu a rozloženie, nie obsah —
 * povinné náležitosti sú vo všetkých vzhľadoch rovnaké (pripravDoklad).
 *
 *  - klasicky  — čierno-biely, bez farby akcentu; vhodný na tlač,
 *  - moderny   — jemná farba firmy (hlavička tabuľky, rámik súčtu), väčšia
 *                suma na úhradu; to je dnešný vzhľad bez zelenej čiary hore,
 *  - kompaktny — hlavička v jednom pásiku, menšie písmo a riadkovanie
 *                položiek; na doklady s veľa položkami.
 *
 * Päť vzorov s vlastným rozložením (Tony 11. 12. 2026, podľa predlôh, ktoré
 * poslal) kreslí `pdf-vzory.server.ts`:
 *
 *  - ramikovy      — rámiky dodávateľ / symboly / odberateľ / banka, dátumy
 *                    v rámčekoch, rekapitulácia, dole Prevzal a Pečiatka,
 *  - minimalisticky — bodkované delenie, veľký nadpis, dole pás s IBAN, VS,
 *                    splatnosťou a sumou,
 *  - tabulkovy     — veľký rámik s poštovou adresou, mriežka dátumov,
 *                    zvýraznený platobný rámik, tabuľka s plnou mriežkou,
 *  - farebny       — zvislé popisky sekcií vo farbe firmy, farebné pásy
 *                    s platobnými údajmi a sumou k úhrade,
 *  - pasovy        — farebné pásy: nadpis, IBAN, tri dlaždice dátumov,
 *                    hlavička tabuľky a box „K úhrade“ so sumou slovom.
 *  - prevzatie     — klasická faktúra s logom v strede, rámikmi Dodávateľ /
 *                    Odberateľ, QR pri platobných údajoch, pásom „Celkom
 *                    k úhrade“ a podpismi vyhotovil / prevzal s vetou
 *                    o prevzatí tovaru či služby (Tony 15. 12. 2026).
 *
 * Kopírujú rozloženie, nie značky — žiadne cudzie logá ani texty.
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
  {
    kod: "ramikovy",
    nazov: "Rámikový účtovný",
    popis: "Klasická účtovná faktúra v rámikoch — dodávateľ, symboly, odberateľ, banka, dátumy v rámčekoch, rekapitulácia DPH a miesto na prevzatie a pečiatku.",
  },
  {
    kod: "minimalisticky",
    nazov: "Minimalistický s pásom",
    popis: "Vzdušný, bodkované delenie, veľký nadpis. Dole tmavý pás s IBAN, variabilným symbolom, splatnosťou a sumou na úhradu.",
  },
  {
    kod: "tabulkovy",
    nazov: "Tabuľkový rámikový",
    popis: "Veľký rámik s poštovou adresou, mriežka dátumov, zvýraznený rámik s účtom a symbolmi, položky v plnej mriežke.",
  },
  {
    kod: "farebny",
    nazov: "Farebný s bočnými popismi",
    popis: "Zvislé popisky sekcií vo farbe firmy, farebný pás s platobnými údajmi a QR, zvýraznený súčet k úhrade.",
  },
  {
    kod: "pasovy",
    nazov: "Farebné pásy",
    popis: "Nadpis, IBAN, dátumy a hlavička tabuľky vo farebných pásoch, box „K úhrade“ so sumou slovom.",
  },
  {
    kod: "prevzatie",
    nazov: "Klasický s prevzatím",
    popis: "Logo v strede hlavičky, dodávateľ a odberateľ v rámikoch, QR pri platobných údajoch, pás „Celkom k úhrade“ a dole podpisy dodávateľa aj odberateľa s dátumom prevzatia.",
  },
] as const;

export type VzhladFaktury = (typeof VZHLADY_FAKTURY)[number]["kod"];

/** Stĺpec bez hodnoty (firma spred 9. 12. 2026) = dnešný vzhľad. */
export const VZHLAD_EXISTUJUCICH_FIRIEM: VzhladFaktury = "moderny";
/** Predvolený vzhľad novej firmy (default stĺpca v databáze). */
export const VZHLAD_NOVYCH_FIRIEM: VzhladFaktury = "klasicky";

/** Vzory s vlastným rozložením strany (`pdf-vzory.server.ts`). */
export const VZORY_S_ROZLOZENIM = ["ramikovy", "minimalisticky", "tabulkovy", "farebny", "pasovy", "prevzatie"] as const;
export type VzorSRozlozenim = (typeof VZORY_S_ROZLOZENIM)[number];

export function jeVzorSRozlozenim(v: unknown): v is VzorSRozlozenim {
  return (VZORY_S_ROZLOZENIM as readonly unknown[]).includes(v);
}

/** Predvolená farba akcentu v stĺpci `companies.invoice_accent_color`. */
export const PREDVOLENA_FARBA_AKCENTU = "#0F7A4D";

/*
  Farba vzoru, keď si firma farbu nezmenila (má predvolenú zelenú): farebný
  vzor tyrkysovú, pásový modrú, s prevzatím tmavomodrú — ako predlohy. Vlastná farba firmy má vždy
  prednosť.
*/
const FARBA_VZORU: Partial<Record<VzhladFaktury, string>> = {
  minimalisticky: "#0B2A8A",
  farebny: "#19A7D6",
  pasovy: "#4F86CF",
  prevzatie: "#1F3A5F",
};

export function farbaVzoru(vzhlad: VzhladFaktury, farbaFirmy: string | null | undefined): string {
  const f = String(farbaFirmy ?? "").trim();
  const vlastna = /^#?[0-9a-f]{6}$/i.test(f) && f.replace("#", "").toUpperCase() !== PREDVOLENA_FARBA_AKCENTU.slice(1);
  if (vlastna) return f.startsWith("#") ? f : `#${f}`;
  return FARBA_VZORU[vzhlad] ?? (/^#?[0-9a-f]{6}$/i.test(f) ? (f.startsWith("#") ? f : `#${f}`) : PREDVOLENA_FARBA_AKCENTU);
}

/** Vzhľady, ktoré farbu akcentu nepoužívajú (čierno-biele). */
export function vzhladBezFarby(v: VzhladFaktury): boolean {
  return v === "klasicky" || v === "ramikovy" || v === "tabulkovy";
}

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
  // Vzory s vlastným rozložením majú parametre v pdf-vzory.server.ts; tu len farba.
  if (jeVzorSRozlozenim(vzhlad)) return { ...zaklad, farebny: !vzhladBezFarby(vzhlad) };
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
