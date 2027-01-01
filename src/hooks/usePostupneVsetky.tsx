import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type RefObject,
} from "react";
import { ArrowDownToLine, ArrowUpToLine } from "lucide-react";
import { useT } from "@/lib/i18n/useT";
import { VSETKY_NA_STRANU } from "@/lib/faktero/velkosti-strany";

/**
 * Voľba „Všetky“ na stranu — riadky sa nekreslia naraz, ale po dávkach ako
 * v `usePostupneZobrazenie`: 500 riadkov naraz zablokovalo prehliadač na
 * sekundu (PALIERA, 29. 10.). Ďalšia dávka sa dokreslí, keď sa človek doroluje
 * k pätičke zoznamu.
 *
 * Zarážku kreslí pätička stránkovania (`ListPagination` / `Pagination`),
 * nie zoznam — hook preto svoj zvyšok hlási do malého spoločného úložiska
 * a pätička ho dokreslí. Zoznamy tak netreba upravovať po jednom.
 *
 * `reset` je čokoľvek, čo mení obsah zoznamu (filter, zoradenie, strana) —
 * vtedy sa začne znova od prvej dávky. `potrebneId` je riadok, ktorý musí byť
 * nakreslený (naposledy otvorený doklad).
 *
 * Po 50 riadkoch (Tony 1. 1. 2027: „pri rolovaní dole ďalších 50“).
 */
export const KROK_DOKRESLENIA = 50;
/** „Na koniec“ dokresľuje zvyšok po väčších dávkach, medzi nimi pustí prehliadač k slovu. */
const KROK_NA_KONIEC = 250;

type Zaznam = { zostava: number; dalsie: (krok?: number) => void };
const zaznamy = new Map<string, Zaznam>();
const posluchaci = new Set<() => void>();
const PRAZDNA = { zostava: 0 };
let snimka = PRAZDNA;

function oznam() {
  let z = 0;
  for (const v of zaznamy.values()) z += v.zostava;
  snimka = z ? { zostava: z } : PRAZDNA;
  for (const f of posluchaci) f();
}

function dokresliVsetky() {
  for (const v of zaznamy.values()) if (v.zostava > 0) v.dalsie();
}

/**
 * Dokreslí všetko, čo ešte chýba — po dávkach, s prestávkou na vykreslenie,
 * aby sa stránka pri tisícoch riadkov nezasekla. Potom zavolá `hotovo`.
 */
function dokresliDoKonca(hotovo: () => void) {
  let kol = 0;
  const krok = () => {
    if (snimka.zostava <= 0 || kol++ > 200) return hotovo();
    for (const v of zaznamy.values()) if (v.zostava > 0) v.dalsie(KROK_NA_KONIEC);
    setTimeout(() => requestAnimationFrame(krok), 0);
  };
  krok();
}

/** Prvý rolovateľný predok prvku (zoznam môže byť v `main` s vlastným posuvníkom, nie v okne). */
function rolovaciPredok(el: HTMLElement | null): HTMLElement | null {
  for (let p = el?.parentElement ?? null; p; p = p.parentElement) {
    const o = getComputedStyle(p).overflowY;
    if ((o === "auto" || o === "scroll") && p.scrollHeight > p.clientHeight) return p;
  }
  return null;
}

const prihlas = (f: () => void) => {
  posluchaci.add(f);
  return () => {
    posluchaci.delete(f);
  };
};

export function usePostupneVsetky<T extends { id?: unknown }>(
  riadky: T[],
  zapnute: boolean,
  o: { reset?: unknown; potrebneId?: unknown } = {},
) {
  const id = useId();
  const [pocet, setPocet] = useState(KROK_DOKRESLENIA);
  const resetKluc = JSON.stringify(o.reset ?? null);
  const prvy = useRef(true);
  useEffect(() => {
    if (prvy.current) {
      prvy.current = false;
      return;
    }
    setPocet(KROK_DOKRESLENIA);
  }, [resetKluc, zapnute]);

  const index = useMemo(
    () => (!zapnute || o.potrebneId == null ? -1 : riadky.findIndex((r) => r.id === o.potrebneId)),
    [zapnute, riadky, o.potrebneId],
  );
  const n = zapnute
    ? Math.max(pocet, index >= 0 ? Math.ceil((index + 1) / KROK_DOKRESLENIA) * KROK_DOKRESLENIA : 0)
    : Infinity;
  const kreslene = useMemo(() => (riadky.length > n ? riadky.slice(0, n) : riadky), [riadky, n]);
  const zostava = riadky.length - kreslene.length;

  useEffect(() => {
    if (zostava <= 0) {
      if (zaznamy.delete(id)) oznam();
      return;
    }
    zaznamy.set(id, {
      zostava,
      dalsie: (krok = KROK_DOKRESLENIA) => setPocet((p) => Math.max(p, n) + krok),
    });
    oznam();
  }, [id, zostava, n]);
  useEffect(
    () => () => {
      if (zaznamy.delete(id)) oznam();
    },
    [id],
  );

  return { kreslene, zostava };
}

/**
 * Zarážka pod zoznamom pri voľbe „Všetky“: keď sa k nej človek priblíži
 * (800 px vopred), dokreslí ďalšiu dávku; tlačidlo pre istotu aj ručne.
 * Nič nekreslí, keď je všetko nakreslené.
 */
export function ZarazkaDokreslenia() {
  const { t } = useT();
  const { zostava } = useSyncExternalStore(
    prihlas,
    () => snimka,
    () => PRAZDNA,
  );
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || zostava <= 0 || typeof IntersectionObserver === "undefined") return;
    const pozorovatel = new IntersectionObserver(
      (z) => {
        if (z.some((x) => x.isIntersecting)) dokresliVsetky();
      },
      { rootMargin: "800px 0px" },
    );
    pozorovatel.observe(el);
    return () => pozorovatel.disconnect();
  }, [zostava]);
  if (zostava <= 0) return null;
  return (
    <div ref={ref} className="w-full basis-full py-1 text-center">
      <button
        type="button"
        onClick={dokresliVsetky}
        className="text-sm font-medium text-primary hover:underline"
      >
        {t("Zobraziť ďalšie ({n})", { n: zostava })}
      </button>
    </div>
  );
}

/**
 * Strana zoznamu načítaného celého (stránky, ktoré si strany rátajú samé):
 * výsek strany a pri „Všetky“ postupné kreslenie.
 */
export function useStranaZoznamu<T>(riadky: T[], strana: number, naStranu: number): T[] {
  const vysek = useMemo(
    () => riadky.slice((strana - 1) * naStranu, strana * naStranu),
    [riadky, strana, naStranu],
  );
  return usePostupneVsetky(vysek as (T & { id?: unknown })[], naStranu === VSETKY_NA_STRANU, {
    reset: [strana, naStranu],
  }).kreslene;
}

/**
 * Tlačidlá „Na začiatok“ a „Na koniec“ pri dlhom zozname s voľbou „Všetky“
 * (Tony 1. 1. 2027) — plávajú v rohu, aby boli po ruke kdekoľvek v zozname.
 * „Na koniec“ najprv dokreslí zvyšok (po dávkach) a potom skočí na pätičku.
 */
export function SkokZoznamu({ kotva }: { kotva: RefObject<HTMLElement | null> }) {
  const { t } = useT();
  const [kreslim, setKreslim] = useState(false);
  const hore = () => {
    const p = rolovaciPredok(kotva.current);
    if (p) p.scrollTo({ top: 0, behavior: "smooth" });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const dole = () => {
    setKreslim(true);
    dokresliDoKonca(() => {
      setKreslim(false);
      requestAnimationFrame(() =>
        kotva.current?.scrollIntoView({ block: "end", behavior: "smooth" }),
      );
    });
  };
  const trieda =
    "inline-flex h-9 w-9 items-center justify-center rounded-full border border-border bg-card text-foreground shadow-md hover:bg-secondary disabled:opacity-50";
  return (
    <div className="fixed bottom-20 right-3 z-30 flex flex-col gap-1.5 sm:bottom-4 print:hidden">
      <button
        type="button"
        onClick={hore}
        className={trieda}
        title={t("Na začiatok")}
        aria-label={t("Na začiatok")}
      >
        <ArrowUpToLine className="h-4 w-4" />
      </button>
      <button
        type="button"
        onClick={dole}
        disabled={kreslim}
        className={trieda}
        title={t("Na koniec")}
        aria-label={t("Na koniec")}
      >
        <ArrowDownToLine className={`h-4 w-4 ${kreslim ? "animate-pulse" : ""}`} />
      </button>
    </div>
  );
}
