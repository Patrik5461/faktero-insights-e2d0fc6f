import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { ArrowDownToLine, ArrowUpToLine } from "lucide-react";
import { useT } from "@/lib/i18n/useT";
import { VSETKY_NA_STRANU } from "@/lib/faktero/velkosti-strany";

/**
 * Voľba „Všetky“ na stranu — riadky sa nekreslia naraz, ale po dávkach ako
 * v `usePostupneZobrazenie`: 500 riadkov naraz zablokovalo prehliadač na
 * sekundu (PALIERA, 29. 10.). Ďalšia dávka sa dokreslí, keď sa človek doroluje
 * k pätičke zoznamu.
 *
 * Stav patrí jednému zoznamu: hook vráti `kreslenie` (ovládač) a ten sa podá
 * pätičke stránkovania (`ListPagination` / `Pagination`, prop `kreslenie`),
 * ktorá kreslí zarážku a tlačidlá Na začiatok / Na koniec. Dva zoznamy na
 * jednej stránke si tak počty nemiešajú.
 *
 * `reset` je čokoľvek, čo mení obsah zoznamu (filter, zoradenie, strana) —
 * vtedy sa začne znova od prvej dávky. `potrebneId` je riadok, ktorý musí byť
 * nakreslený (naposledy otvorený doklad). `pripravene: false` (zoznam sa ešte
 * načítava) podrží „Na koniec“, kým neprídu riadky.
 *
 * Po 50 riadkoch (Tony 1. 1. 2027: „pri rolovaní dole ďalších 50“).
 */
export const KROK_DOKRESLENIA = 50;
/** „Na koniec“ dokresľuje zvyšok po väčších dávkach, medzi nimi pustí prehliadač k slovu. */
const KROK_NA_KONIEC = 250;

export type Kreslenie = {
  /** Zapnuté je len pri „Všetky“. */
  zapnute: boolean;
  /** Koľko riadkov ešte nie je nakreslených (pri poslednom vykreslení). */
  zostava: number;
  /** Dokreslí ďalšiu dávku. */
  dalsie: (krok?: number) => void;
  /** Dokreslí všetko po dávkach (s prestávkami) a potom zavolá `hotovo`. */
  dokresliVsetko: (hotovo: () => void) => void;
};

export function usePostupneVsetky<T extends { id?: unknown }>(
  riadky: T[],
  zapnute: boolean,
  o: { reset?: unknown; potrebneId?: unknown; pripravene?: boolean } = {},
) {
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

  // Aktuálny stav pre „Na koniec“ — beží cez viac snímok, ovládač z jedného vykreslenia by bol zastaraný.
  const stav = useRef({ zostava, n, pripravene: o.pripravene !== false, zapnute });
  stav.current = { zostava, n, pripravene: o.pripravene !== false, zapnute };

  const kreslenie = useMemo<Kreslenie>(() => {
    const dalsie = (krok = KROK_DOKRESLENIA) =>
      setPocet((p) => Math.max(p, stav.current.n) + krok);
    return {
      zapnute,
      zostava,
      dalsie,
      dokresliVsetko: (hotovo) => {
        let kol = 0;
        let hotoveKola = 0;
        const krok = () => {
          const s = stav.current;
          if (!s.zapnute || kol++ > 400) return hotovo();
          // Zoznam sa po prepnutí na „Všetky“ ešte načítava — počkať na riadky.
          if (!s.pripravene) return void setTimeout(krok, 100);
          if (s.zostava > 0) {
            hotoveKola = 0;
            dalsie(KROK_NA_KONIEC);
          } else if (++hotoveKola >= 2) return hotovo();
          setTimeout(() => requestAnimationFrame(krok), 0);
        };
        // Prvé kolo až po snímke — stav po práve zmenenej voľbe sa ešte nemusel prepočítať.
        requestAnimationFrame(krok);
      },
    };
  }, [zapnute, zostava]);

  return { kreslene, zostava, kreslenie };
}

/**
 * Strana zoznamu načítaného celého (stránky, ktoré si strany rátajú samé):
 * výsek strany a pri „Všetky“ postupné kreslenie. Nová dávka dát (iný počet
 * riadkov alebo iný prvý riadok, napr. po zmene filtra) začne od prvých 50.
 */
export function useStranaZoznamu<T>(
  riadky: T[],
  strana: number,
  naStranu: number,
  reset?: unknown,
): { kreslene: T[]; kreslenie: Kreslenie } {
  const vysek = useMemo(
    () => riadky.slice((strana - 1) * naStranu, strana * naStranu),
    [riadky, strana, naStranu],
  );
  const prvy = riadky[0] as { id?: unknown } | undefined;
  const { kreslene, kreslenie } = usePostupneVsetky(
    vysek as (T & { id?: unknown })[],
    naStranu === VSETKY_NA_STRANU,
    { reset: [strana, naStranu, riadky.length, prvy?.id ?? null, reset ?? null] },
  );
  return { kreslene: kreslene as T[], kreslenie };
}

/** Prvý rolovateľný predok prvku (zoznam môže byť v `main` s vlastným posuvníkom, nie v okne). */
function rolovaciPredok(el: HTMLElement | null): HTMLElement | null {
  for (let p = el?.parentElement ?? null; p; p = p.parentElement) {
    const o = getComputedStyle(p).overflowY;
    if ((o === "auto" || o === "scroll") && p.scrollHeight > p.clientHeight) return p;
  }
  return null;
}

/**
 * Zarážka pod zoznamom pri voľbe „Všetky“: keď sa k nej človek priblíži
 * (800 px vopred), dokreslí ďalšiu dávku; tlačidlo pre istotu aj ručne.
 * Nič nekreslí, keď je všetko nakreslené.
 */
export function ZarazkaDokreslenia({ kreslenie }: { kreslenie: Kreslenie }) {
  const { t } = useT();
  const { zostava, dalsie } = kreslenie;
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || zostava <= 0 || typeof IntersectionObserver === "undefined") return;
    const pozorovatel = new IntersectionObserver(
      (z) => {
        if (z.some((x) => x.isIntersecting)) dalsie();
      },
      { rootMargin: "800px 0px" },
    );
    pozorovatel.observe(el);
    return () => pozorovatel.disconnect();
  }, [zostava, dalsie]);
  if (!kreslenie.zapnute || zostava <= 0) return null;
  return (
    <div ref={ref} className="w-full basis-full py-1 text-center">
      <button
        type="button"
        onClick={() => dalsie()}
        className="text-sm font-medium text-primary hover:underline"
      >
        {t("Zobraziť ďalšie ({n})", { n: zostava })}
      </button>
    </div>
  );
}

/**
 * Tlačidlá „Na začiatok“ a „Na koniec“ pri dlhom zozname s voľbou „Všetky“
 * (Tony 1. 1. 2027) — plávajú v rohu, aby boli po ruke kdekoľvek v zozname.
 * „Na koniec“ najprv dokreslí zvyšok (po dávkach) a potom skočí na pätičku.
 */
export function SkokZoznamu({
  kotva,
  kreslenie,
}: {
  kotva: RefObject<HTMLElement | null>;
  kreslenie?: Kreslenie;
}) {
  const { t } = useT();
  const [kreslim, setKreslim] = useState(false);
  const hore = () => {
    const p = rolovaciPredok(kotva.current);
    if (p) p.scrollTo({ top: 0, behavior: "smooth" });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const skoc = () =>
    requestAnimationFrame(() => kotva.current?.scrollIntoView({ block: "end", behavior: "smooth" }));
  const dole = () => {
    if (!kreslenie) return skoc();
    setKreslim(true);
    kreslenie.dokresliVsetko(() => {
      setKreslim(false);
      skoc();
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
