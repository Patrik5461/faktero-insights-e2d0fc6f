/*
  Tolerantné hľadanie firiem a partnerov — nájde aj s preklepom
  (Patrik 27. 12. 2026: „píšem paliera, ale napíšem paler, nech to nájde“).

  Porovnáva sa bez diakritiky a veľkosti písmen, bez právnej formy
  („s.r.o.“, „a.s.“, „spol.“ — `PRAZDNE_SLOVA`) a interpunkcie. Každé slovo
  dotazu musí sedieť jedným z troch spôsobov (od najlepšieho):

  0. začiatok — názov od niektorého slova začína slovom dotazu
     („byvaj“, aj „byvajlepsie“ pre „Bývaj Lepšie“),
  1. časť — slovo dotazu je kdekoľvek v názve, v IČO/DIČ/IČ DPH (bez medzier)
     alebo v ďalších poliach (e-mail, mesto),
  2. preklep — Damerau-Levenshtein (aj prehodené susedné písmená) voči
     začiatku niektorého slova názvu: ≤ 1 pre slovo s 3–5 znakmi, ≤ 2 od
     6 znakov. Pri 3–4 znakoch musí sedieť prvé písmeno — inak by „nov“
     našlo aj „Kováč“. Slová s číslicou (IČO, číslo) a slová kratšie ako 3
     znaky sa s preklepom neporovnávajú.

  Výplňové slová („s.r.o.“, „pre“, „od“) sa vyhodia, len keď v dotaze ostane
  aj iné slovo. Dotaz len z nich sa hľadá bez preklepu — „pre“ nájde
  „Prešov“, „sro“ nájde „SRO Group“, ale „s.r.o.“ nevráti každú s.r.o.

  Výkon: stovky položiek na klávesu sú v poriadku — porovnáva sa len pár
  krátkych reťazcov na položku.
*/
import { normalizuj, PRAZDNE_SLOVA } from "./hladanie-text";

export type PoliaTolerantne = {
  /** Názov firmy / partnera — tu platí aj preklep. */
  nazov: string | null | undefined;
  /** IČO, DIČ, IČ DPH, IBAN — porovnáva sa bez medzier, časť stačí. */
  identifikatory?: (string | null | undefined)[];
  /** E-mail, mesto… — bez diakritiky, časť stačí, bez preklepu. */
  dalsie?: (string | null | undefined)[];
};

/** 0 = začiatok slova, 1 = časť, 2 = preklep. */
export type UrovenZhody = 0 | 1 | 2;

export type ZhodaTolerantna = { uroven: UrovenZhody; vzdialenost: number };

export type PripravenyDotaz = {
  /** Slová dotazu bez právnej formy (alebo výplňové slová, keď `vyplnove`). */
  slova: string[];
  /** Dotaz mal len výplňové slová („pre“, „od“, „spol“, „sro“) — hľadá sa bez preklepu. */
  vyplnove: boolean;
};

/**
 * Rozloží dotaz raz — pri filtrovaní stoviek položiek sa nerobí zakaždým.
 * Výplňové slová (`PRAZDNE_SLOVA`) sa vyhodia len vtedy, keď ostane aj iné
 * slovo. Dotaz len z nich („pre“, „od“, „spol“) sa hľadá normálne (začiatok
 * slova, časť), len bez preklepu; samostatné písmená sa zlepia („s.r.o.“ →
 * „sro“, „a.s.“ → „as“), aby nesedelo „s“, „r“, „o“ každej s.r.o.
 */
export function pripravDotaz(dotaz: string | null | undefined): PripravenyDotaz {
  const vsetky = normalizuj(dotaz).split(" ").filter(Boolean);
  const slova = vsetky.filter((s) => !PRAZDNE_SLOVA.has(s));
  if (slova.length) return { slova, vyplnove: false };
  const zlepene: string[] = [];
  let zPismen = false; // posledné slovo vzniklo zo samostatných písmen
  for (const w of vsetky) {
    if (w.length === 1 && zPismen) zlepene[zlepene.length - 1] += w;
    else zlepene.push(w);
    zPismen = w.length === 1;
  }
  return { slova: zlepene, vyplnove: true };
}

/** Koľko preklepov sa toleruje pri slove danej dĺžky. */
export function povolenePreklepy(dlzka: number): number {
  if (dlzka < 3) return 0;
  if (dlzka <= 5) return 1;
  return 2;
}

/**
 * Najmenšia vzdialenosť (Damerau-Levenshtein, optimálne zarovnanie reťazcov)
 * medzi `w` a niektorým začiatkom `s` dĺžky |w|-k … |w|+k. Viac ako `k` → k+1.
 */
export function vzdialenostOdZaciatku(w: string, s: string, k: number): number {
  const m = w.length;
  const n = Math.min(s.length, m + k);
  if (n < m - k) return k + 1;
  // d[i][j] = vzdialenosť w[0..i) a s[0..j)
  const d: number[][] = [];
  for (let i = 0; i <= m; i++) {
    d.push(new Array(n + 1).fill(0));
    d[i][0] = i;
  }
  for (let j = 0; j <= n; j++) d[0][j] = j;
  let minPredch = 0;
  for (let i = 1; i <= m; i++) {
    let minRiadku = d[i][0];
    for (let j = 1; j <= n; j++) {
      const cena = w[i - 1] === s[j - 1] ? 0 : 1;
      let v = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cena);
      if (i > 1 && j > 1 && w[i - 1] === s[j - 2] && w[i - 2] === s[j - 1])
        v = Math.min(v, d[i - 2][j - 2] + 1);
      d[i][j] = v;
      if (v < minRiadku) minRiadku = v;
    }
    // Dva riadky za sebou nad k — ďalej to už len rastie (prehodenie siaha o dva riadky späť).
    if (minRiadku > k && minPredch > k) return k + 1;
    minPredch = minRiadku;
  }
  let best = k + 1;
  for (let j = Math.max(0, m - k); j <= n; j++) best = Math.min(best, d[m][j]);
  return best;
}

/** Dá sa `w` dostať z `s` len vynechaním písmen? */
function jePodpostupnost(w: string, s: string): boolean {
  let i = 0;
  for (let j = 0; j < s.length && i < w.length; j++) if (s[j] === w[i]) i++;
  return i === w.length;
}

type PripravenyNazov = {
  /** Názov po slovách (bez právnej formy), zlepené od každého slova ďalej. */
  odSlova: string[];
  /** Názov bez právnej formy a medzier. */
  spolu: string;
  /** Slová celého názvu aj s právnou formou. */
  slovaDoslova: string[];
  /** Identifikátory bez medzier, malými písmenami. */
  identifikatory: string[];
  dalsie: string[];
};

function pripravNazov(p: PoliaTolerantne): PripravenyNazov {
  const doslova = normalizuj(p.nazov);
  const slova = doslova.split(" ").filter((x) => x && !PRAZDNE_SLOVA.has(x));
  const odSlova = slova.map((_, i) => slova.slice(i).join(""));
  return {
    odSlova,
    spolu: odSlova[0] ?? "",
    slovaDoslova: doslova.split(" ").filter(Boolean),
    identifikatory: (p.identifikatory ?? [])
      .map((v) => String(v ?? "").replace(/\s/g, "").toLowerCase())
      .filter(Boolean),
    dalsie: (p.dalsie ?? []).map((v) => normalizuj(v)).filter(Boolean),
  };
}

function zhodaSlova(w: string, n: PripravenyNazov, vyplnove: boolean): ZhodaTolerantna | null {
  if (vyplnove) {
    // „pre“, „od“, „spol“, „sro“ — začiatok celého slova názvu (aj právnej
    // formy, „SRO Group“, „Kováč, spol.“) alebo časť názvu bez právnej formy.
    if (n.slovaDoslova.some((s) => s.startsWith(w))) return { uroven: 0, vzdialenost: 0 };
  }
  if (n.odSlova.some((s) => s.startsWith(w))) return { uroven: 0, vzdialenost: 0 };
  if (n.spolu.includes(w)) return { uroven: 1, vzdialenost: 0 };
  if (n.identifikatory.some((v) => v.includes(w))) return { uroven: 1, vzdialenost: 0 };
  if (n.dalsie.some((v) => v.includes(w) || v.replace(/ /g, "").includes(w)))
    return { uroven: 1, vzdialenost: 0 };
  if (vyplnove || /[0-9]/.test(w)) return null;
  const k = povolenePreklepy(w.length);
  if (!k) return null;
  /*
    Pri rovnakom počte preklepov ide skôr názov, z ktorého človek len vynechal
    písmená („paler“ ⊂ „paliera“) — pri rýchlom písaní najčastejší preklep —
    pred zámenou písmena („paler“ ~ „paleta“): tá dostane +0,5.
  */
  let best = Infinity;
  for (const s of n.odSlova) {
    if (w.length <= 4 && s[0] !== w[0]) continue;
    const d = vzdialenostOdZaciatku(w, s, k);
    if (d > k) continue;
    const v = jePodpostupnost(w, s.slice(0, w.length + k)) ? d : d + 0.5;
    if (v < best) best = v;
  }
  return best <= k + 0.5 ? { uroven: 2, vzdialenost: best } : null;
}

/** Zhoda jednej položky s dotazom; null = nesedí. Prázdny dotaz sedí vždy. */
export function zhodaTolerantna(
  dotaz: string | PripravenyDotaz,
  polia: PoliaTolerantne,
): ZhodaTolerantna | null {
  const q = typeof dotaz === "string" ? pripravDotaz(dotaz) : dotaz;
  if (!q.slova.length) return { uroven: 0, vzdialenost: 0 };
  const n = pripravNazov(polia);
  let uroven: UrovenZhody = 0;
  let vzdialenost = 0;
  for (const w of q.slova) {
    const z = zhodaSlova(w, n, q.vyplnove);
    if (!z) return null;
    if (z.uroven > uroven) uroven = z.uroven;
    vzdialenost += z.vzdialenost;
  }
  return { uroven, vzdialenost };
}

/**
 * Položky zodpovedajúce dotazu, zoradené: začiatok slova, potom časť, potom
 * preklep (menej preklepov skôr). V rámci rovnakej zhody ostane pôvodné
 * poradie (napr. abecedné z databázy). Prázdny dotaz = všetko v pôvodnom
 * poradí; dotaz bez písmen a číslic („-“, „&“) = nič.
 *
 * `bezPreklepov` — len zhody 0 a 1 (napr. keď sa preklepy majú ukázať, až keď
 * nič iné nesedí).
 */
export function hladajTolerantne<T>(
  polozky: readonly T[],
  dotaz: string | null | undefined,
  polia: (t: T) => PoliaTolerantne,
  volby: { bezPreklepov?: boolean; zlucitPresne?: boolean } = {},
): T[] {
  return hladajSUrovnou(polozky, dotaz, polia, volby).map((x) => x.t);
}

/** Ako `hladajTolerantne`, aj s úrovňou zhody každej položky. */
export function hladajSUrovnou<T>(
  polozky: readonly T[],
  dotaz: string | null | undefined,
  polia: (t: T) => PoliaTolerantne,
  volby: { bezPreklepov?: boolean; zlucitPresne?: boolean } = {},
): { t: T; uroven: UrovenZhody }[] {
  const q = pripravDotaz(dotaz);
  if (!q.slova.length) {
    // Prázdny dotaz = všetko; dotaz bez písmen a číslic („-“, „&“) = nič.
    return String(dotaz ?? "").trim() ? [] : polozky.map((t) => ({ t, uroven: 0 as UrovenZhody }));
  }
  const out: { t: T; i: number; u: number; v: number; uroven: UrovenZhody }[] = [];
  polozky.forEach((t, i) => {
    const z = zhodaTolerantna(q, polia(t));
    if (!z) return;
    if (volby.bezPreklepov && z.uroven === 2) return;
    // `zlucitPresne`: začiatok a časť sa neradia medzi sebou (ostane pôvodné poradie).
    const u = volby.zlucitPresne && z.uroven < 2 ? 0 : z.uroven;
    out.push({ t, i, u, v: z.vzdialenost, uroven: z.uroven });
  });
  return out
    .sort((a, b) => a.u - b.u || a.v - b.v || a.i - b.i)
    .map((x) => ({ t: x.t, uroven: x.uroven }));
}

/** Bežné polia firmy / kontaktu. */
export function poliaFirmy(f: {
  name?: string | null;
  ico?: string | null;
  dic?: string | null;
  ic_dph?: string | null;
}): PoliaTolerantne {
  return { nazov: f.name, identifikatory: [f.ico, f.dic, f.ic_dph] };
}

/** Má dotaz aspoň jedno slovo, pri ktorom sa dá hľadať s preklepom? */
export function dotazPripustaPreklep(dotaz: string | null | undefined): boolean {
  const q = pripravDotaz(dotaz);
  return !q.vyplnove && q.slova.some((w) => !/[0-9]/.test(w) && povolenePreklepy(w.length) > 0);
}

/**
 * Doplnok k hľadaniu v databáze (`ilike` nad stĺpcami): ID položiek, ktoré
 * `ilike '%dotaz%'` nenájde. Ide do toho istého `or` ako `id.in.(…)`, takže
 * stránkovanie, počet aj zoradenie robí ďalej databáza.
 *
 * - Bez preklepu (diakritika „novak“ → „Novák“, zlepené slová) sa doplní vždy.
 * - S preklepom („paler“ → PALIERA) len vtedy, keď nič iné nesedí — ani
 *   `ilike` (napodobnený nad načítanými položkami), ani zhoda bez preklepu.
 *   Preklepy sa nemiešajú medzi presné zhody.
 *
 * `polozky` musia byť len kandidáti s rovnakými filtrami ako zoznam (rola,
 * filter FS, pozastavené…) — inak by „nič presné“ rátalo aj s tým, čo zoznam
 * neukazuje. Najviac `strop` ID — adresa dotazu má obmedzenú dĺžku; najlepšie
 * zhody prvé.
 */
export function idNavyseKIlike<T extends { id: string }>(
  polozky: readonly T[],
  dotaz: string | null | undefined,
  polia: (t: T) => PoliaTolerantne,
  ilikeHodnoty: (t: T) => (string | null | undefined)[],
  strop = 100,
  volby: {
    /**
     * Našiel databázový `ilike` niečo? Keď to volajúci vie (zistil počtom),
     * neodhaduje sa to z `polozky`. Preklepy sa potom nepridajú.
     */
    ilikeNaslo?: boolean;
  } = {},
): string[] {
  const term = String(dotaz ?? "").trim().replace(/[%_,]/g, "").toLowerCase();
  if (!term || !pripravDotaz(dotaz).slova.length) return [];
  const ilike = (t: T) => ilikeHodnoty(t).some((v) => String(v ?? "").toLowerCase().includes(term));
  const najdene = hladajSUrovnou(polozky, dotaz, polia);
  const presne = najdene.filter((x) => x.uroven < 2);
  const ilikeNaslo = volby.ilikeNaslo ?? polozky.some(ilike);
  const nicPresne = !presne.length && !ilikeNaslo;
  return (nicPresne ? najdene : presne)
    .filter((x) => !ilike(x.t))
    .slice(0, strop)
    .map((x) => x.t.id);
}
