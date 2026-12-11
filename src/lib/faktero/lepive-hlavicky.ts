/**
 * Lepivé hlavičky tabuliek — riadok s názvami stĺpcov (thead) ostane pri
 * rolovaní stránky viditeľný hneď pod lepivou hlavičkou aplikácie.
 *
 * Prečo nie obyčajné `position: sticky` na `th`:
 *   Skoro každá tabuľka je v obale s `overflow-x-auto` (široké zoznamy sa
 *   posúvajú do strany, `TabulkaZoznamu`, `ui/table`) alebo `overflow-hidden`
 *   (zaoblený rámik). Taký obal je posuvná oblasť a `sticky` sa lepí k nemu,
 *   nie k oknu — hlavička teda odíde hore spolu s tabuľkou. Posuvné oblasti
 *   v CSS nejdú rozdeliť podľa osí (vodorovne obal, zvisle okno).
 *
 * Zvažované a zamietnuté:
 *   - obal s `max-height: calc(100dvh - …)` a vlastným zvislým posunom —
 *     tabuľka v tabuľke: koliesko myši najprv roluje zoznam a nie stránku,
 *     filtre nad ním ostanú visieť, výška ovládania nad tabuľkou sa na
 *     každej stránke líši a lepivá lišta posuvníka (`TabulkaZoznamu`) by
 *     stratila zmysel;
 *   - `overflow-x: clip` — zruší vodorovný posun širokých zoznamov;
 *   - kópia hlavičky nad tabuľkou — stráca udalosti (triedenie, „Vybrať
 *     všetko“) a šírky stĺpcov by sa museli neustále dorovnávať.
 *
 * Riešenie: thead ostáva v tabuľke a posúva sa `transform: translateY(…)`
 * presne o toľko, o koľko vrch tabuľky zašiel pod hlavičku aplikácie
 * (najviac po spodok posledného riadka). Posun počíta prehliadač sám cez
 * scroll-driven animáciu (`view-timeline` na najbližšom predkovi tabuľky,
 * ktorý už nie je vo vodorovnej posuvnej oblasti) — beží v kompozítore
 * spolu s rolovaním, takže hlavička pri rýchlom posune nekmitá. JS len
 * zmeria výšky (ResizeObserver) a zapíše ich do CSS premenných; keď
 * prehliadač `animation-timeline` nepozná (starší Firefox), posun
 * dopočíta poslucháč rolovania.
 *
 * Posun zostáva v rámci tabuľky, preto nič neorezáva ani nerozširuje
 * posuvnú oblasť obalu; vodorovný posun, lepivé stĺpce (zaškrtávadlo,
 * akcie), stránkovanie a ponuky v riadkoch (portály) fungujú ďalej.
 *
 * Tabuľka si to vypne atribútom `data-bez-lepivej-hlavicky` (na sebe alebo
 * na predkovi). Vzhľad (nepriehľadné pozadie, z-index, tlač) je v
 * `styles.css` pri `table[data-lepiva-hlavicka]`.
 */

/** Atribút, ktorý dostane spravovaná tabuľka (štýly v styles.css). */
export const ATRIBUT_TABULKY = "data-lepiva-hlavicka";
/** Vypína lepivú hlavičku pre tabuľku alebo všetko pod predkom. */
export const ATRIBUT_VYPNUTE = "data-bez-lepivej-hlavicky";
/**
 * Lepivá lišta nad zoznamom (hromadné akcie). Jej výšku manažér zapíše do
 * `--vyska-lepivej-listy` a hlavička tabuľky sa lepí až pod ňu.
 */
export const ATRIBUT_LISTY = "data-lepiva-lista";

/** Odsadenie vrchu pri rolovaní celej stránky (lepivá hlavička aplikácie + lišta výberu). */
const ODSADENIE_OKNA = "calc(var(--vyska-hlavicky, 57px) + var(--vyska-lepivej-listy, 0px))";

/** Posun hlavičky: koľko px vrch tabuľky zašiel pod hranu, najviac `max`. */
export function posunHlavicky(hrana: number, vrchHlavicky: number, max: number): number {
  if (!(max > 0)) return 0;
  return Math.min(Math.max(hrana - vrchHlavicky, 0), max);
}

function jePosuvna(hodnota: string): boolean {
  return hodnota !== "visible" && hodnota !== "clip" && hodnota !== "";
}

/**
 * Nájde, ku čomu sa hlavička lepí:
 * - `posuvnik` — najbližší predok, ktorý naozaj roluje zvisle (okno so
 *   zoznamom, panel s `max-h` a `overflow-y-auto`), alebo `null` = stránka;
 * - `subjekt` — prvok, ktorého poloha v `posuvnik`-u riadi posun: najvyšší
 *   predok pod `posuvnik`-om, ktorý je posuvnou oblasťou len „naoko“
 *   (`overflow-x-auto`, `overflow-hidden`), inak tabuľka sama. Časová os
 *   `view-timeline` hľadá najbližšiu posuvnú oblasť nad subjektom — preto
 *   musí byť nad všetkými takými obalmi.
 */
export function najdiOporu(tabulka: HTMLElement): { subjekt: HTMLElement; posuvnik: HTMLElement | null } {
  let vonkajsi: HTMLElement | null = null;
  let posuvnik: HTMLElement | null = null;
  for (
    let el = tabulka.parentElement;
    el && el !== document.body && el !== document.documentElement;
    el = el.parentElement
  ) {
    const cs = getComputedStyle(el);
    if (!jePosuvna(cs.overflowX) && !jePosuvna(cs.overflowY)) continue;
    if ((cs.overflowY === "auto" || cs.overflowY === "scroll") && el.scrollHeight > el.clientHeight + 1) {
      posuvnik = el;
      break;
    }
    vonkajsi = el;
  }
  return { subjekt: vonkajsi ?? tabulka, posuvnik };
}

function podporujeCasovuOs(): boolean {
  try {
    return typeof CSS !== "undefined" && typeof CSS.supports === "function" && CSS.supports("animation-timeline: view()");
  } catch {
    return false;
  }
}

/** Zvislý posun, ktorý má prvok práve z transformácie (aby sa merala poloha bez nej). */
function aktualnyPosun(el: HTMLElement): number {
  const t = getComputedStyle(el).transform;
  if (!t || t === "none") return 0;
  const m = /matrix(3d)?\(([^)]+)\)/.exec(t);
  if (!m) return 0;
  const cisla = m[2].split(",").map((x) => Number.parseFloat(x));
  return (m[1] ? cisla[13] : cisla[5]) || 0;
}

type Stav = {
  thead: HTMLTableSectionElement;
  subjekt: HTMLElement;
  posuvnik: HTMLElement | null;
  /** Vzdialenosť vrchu thead od vrchu subjektu (bez posunu). */
  od: number;
  max: number;
};

const MENA_OSI = new WeakMap<HTMLElement, string>();
let pocitadloOsi = 0;

const VLASTNOSTI_SUBJEKTU = ["view-timeline-name", "view-timeline-axis", "view-timeline-inset"] as const;
const VLASTNOSTI_THEAD = ["--lh-os", "--lh-od", "--lh-do", "--lh-posun", "transform", "filter"] as const;

/**
 * Spustí správu lepivých hlavičiek pre všetky tabuľky pod `koren` (aj tie,
 * ktoré pribudnú neskôr). Vráti funkciu na upratanie.
 */
export function spustiLepiveHlavicky(koren: HTMLElement): () => void {
  if (typeof window === "undefined" || typeof ResizeObserver === "undefined") return () => {};
  const casovaOs = podporujeCasovuOs();
  const stavy = new Map<HTMLTableElement, Stav>();
  const subjekty = new Set<HTMLElement>();
  let lista: HTMLElement | null = null;
  let ramec = 0;
  let zastavene = false;

  const naplanuj = () => {
    if (zastavene || ramec) return;
    ramec = requestAnimationFrame(() => {
      ramec = 0;
      prepocitaj();
    });
  };
  const ro = new ResizeObserver(naplanuj);
  const mo = new MutationObserver(naplanuj);
  mo.observe(koren, { childList: true, subtree: true });

  function uvolniThead(thead: HTMLTableSectionElement) {
    for (const v of VLASTNOSTI_THEAD) thead.style.removeProperty(v);
  }

  function uvolni(tabulka: HTMLTableElement) {
    const s = stavy.get(tabulka);
    tabulka.removeAttribute(ATRIBUT_TABULKY);
    if (s) {
      uvolniThead(s.thead);
      ro.unobserve(s.thead);
    }
    ro.unobserve(tabulka);
    stavy.delete(tabulka);
  }

  function nastavSubjekt(subjekt: HTMLElement, posuvnik: HTMLElement | null): string {
    let meno = MENA_OSI.get(subjekt);
    if (!meno) {
      meno = `--lepiva-hlavicka-${++pocitadloOsi}`;
      MENA_OSI.set(subjekt, meno);
    }
    if (casovaOs) {
      subjekt.style.setProperty("view-timeline-name", meno);
      subjekt.style.setProperty("view-timeline-axis", "block");
      subjekt.style.setProperty("view-timeline-inset", `${posuvnik ? "0px" : ODSADENIE_OKNA} 0px`);
    }
    if (!subjekty.has(subjekt)) {
      subjekty.add(subjekt);
      ro.observe(subjekt);
    }
    return meno;
  }

  function vhodne(tabulka: HTMLTableElement): HTMLTableSectionElement | null {
    if (tabulka.closest(`[${ATRIBUT_VYPNUTE}]`)) return null;
    // Vnorená tabuľka sa lepí spolu s vonkajšou, nie sama.
    if (tabulka.parentElement?.closest("table")) return null;
    const thead = tabulka.tHead;
    if (!thead || thead.rows.length === 0 || tabulka.tBodies.length === 0) return null;
    return thead;
  }

  function prepocitaj() {
    if (zastavene) return;

    // Lepivá lišta hromadných akcií — hlavička sa lepí až pod ňu.
    const novaLista = koren.querySelector<HTMLElement>(`[${ATRIBUT_LISTY}]`);
    if (novaLista !== lista) {
      if (lista) ro.unobserve(lista);
      lista = novaLista;
      if (lista) ro.observe(lista);
    }
    const vyskaListy = lista ? Math.round(lista.getBoundingClientRect().height) : 0;
    if (vyskaListy > 0) document.documentElement.style.setProperty("--vyska-lepivej-listy", `${vyskaListy}px`);
    else document.documentElement.style.removeProperty("--vyska-lepivej-listy");

    const najdene = new Set<HTMLTableElement>();
    for (const tabulka of Array.from(koren.querySelectorAll("table"))) {
      const thead = vhodne(tabulka);
      if (!thead) continue;
      najdene.add(tabulka);

      const stary = stavy.get(tabulka);
      if (stary && stary.thead !== thead) {
        uvolniThead(stary.thead);
        ro.unobserve(stary.thead);
      }
      if (!stary || stary.thead !== thead) {
        ro.observe(tabulka);
        ro.observe(thead);
      }

      const vyskaHlavicky = thead.offsetHeight;
      if (vyskaHlavicky === 0) {
        // Skrytá (napr. karty na telefóne) — nič nepočítať, ResizeObserver ju zobudí.
        tabulka.removeAttribute(ATRIBUT_TABULKY);
        uvolniThead(thead);
        stavy.set(tabulka, { thead, subjekt: tabulka, posuvnik: null, od: 0, max: 0 });
        continue;
      }

      const { subjekt, posuvnik } = najdiOporu(tabulka);
      const vrchHlavicky = thead.getBoundingClientRect().top - aktualnyPosun(thead);
      const tfoot = tabulka.tFoot;
      const spodok = tfoot && tfoot.offsetHeight > 0 ? tfoot.getBoundingClientRect().top - aktualnyPosun(tfoot) : tabulka.getBoundingClientRect().bottom;
      const od = Math.round(vrchHlavicky - subjekt.getBoundingClientRect().top);
      const max = Math.floor(spodok - (vrchHlavicky + vyskaHlavicky));

      if (max <= 0) {
        tabulka.removeAttribute(ATRIBUT_TABULKY);
        uvolniThead(thead);
        stavy.set(tabulka, { thead, subjekt, posuvnik, od, max: 0 });
        continue;
      }

      const meno = nastavSubjekt(subjekt, posuvnik);
      tabulka.setAttribute(ATRIBUT_TABULKY, casovaOs ? "os" : "js");
      if (casovaOs) {
        thead.style.setProperty("--lh-os", meno);
        thead.style.setProperty("--lh-od", `${od}px`);
        thead.style.setProperty("--lh-do", `${od + max}px`);
        thead.style.setProperty("--lh-posun", `${max}px`);
      }
      stavy.set(tabulka, { thead, subjekt, posuvnik, od, max });
    }

    for (const tabulka of Array.from(stavy.keys())) {
      if (!najdene.has(tabulka) || !tabulka.isConnected) uvolni(tabulka);
    }
    // Subjekty, ktoré už nepatria žiadnej tabuľke.
    const pouzite = new Set(Array.from(stavy.values()).map((s) => s.subjekt));
    for (const s of Array.from(subjekty)) {
      if (pouzite.has(s)) continue;
      for (const v of VLASTNOSTI_SUBJEKTU) s.style.removeProperty(v);
      ro.unobserve(s);
      subjekty.delete(s);
    }

    if (!casovaOs) posunJs();
  }

  // Náhradný posun pre prehliadače bez scroll-driven animácií.
  let ramecPosunu = 0;
  function posunJs() {
    const vyskaListy = lista ? lista.getBoundingClientRect().height : 0;
    for (const s of stavy.values()) {
      if (s.max <= 0) continue;
      // Premennú číta zo subjektu — AdminShell ju prepisuje na svojom obsahu.
      const vyskaHlavicky = Number.parseFloat(getComputedStyle(s.subjekt).getPropertyValue("--vyska-hlavicky"));
      const okraj = s.posuvnik
        ? s.posuvnik.getBoundingClientRect().top
        : (Number.isFinite(vyskaHlavicky) ? vyskaHlavicky : 57) + vyskaListy;
      const posun = posunHlavicky(okraj, s.subjekt.getBoundingClientRect().top + s.od, s.max);
      s.thead.style.transform = posun > 0 ? `translateY(${posun}px)` : "";
      s.thead.style.filter = posun > 0 ? "drop-shadow(0 1px 0 var(--border))" : "";
    }
  }
  const priRolovani = () => {
    if (ramecPosunu) return;
    ramecPosunu = requestAnimationFrame(() => {
      ramecPosunu = 0;
      posunJs();
    });
  };
  if (!casovaOs) window.addEventListener("scroll", priRolovani, { capture: true, passive: true });

  naplanuj();

  return () => {
    zastavene = true;
    if (ramec) cancelAnimationFrame(ramec);
    if (ramecPosunu) cancelAnimationFrame(ramecPosunu);
    if (!casovaOs) window.removeEventListener("scroll", priRolovani, { capture: true });
    mo.disconnect();
    ro.disconnect();
    for (const tabulka of Array.from(stavy.keys())) uvolni(tabulka);
    for (const s of Array.from(subjekty)) for (const v of VLASTNOSTI_SUBJEKTU) s.style.removeProperty(v);
    document.documentElement.style.removeProperty("--vyska-lepivej-listy");
  };
}
