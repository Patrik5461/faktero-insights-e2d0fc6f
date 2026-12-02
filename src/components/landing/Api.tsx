/**
 * Sekcia „Pre vývojárov“ — text o REST API a karta s ukážkou požiadavky.
 */
import * as React from "react";
import { ArrowRight } from "lucide-react";
import { useT } from "@/lib/i18n/useT";
import { API_SEKCIA, API_UKAZKA_KODU } from "@/content/landing";
import { ButtonAnchor, Glow, Section } from "./ui";

export function ApiSekcia() {
  const { t } = useT();
  return (
    <Section id="api" className="pt-0 md:pt-0">
      <div className="lm-card relative grid grid-cols-[repeat(auto-fit,minmax(min(100%,420px),1fr))] items-center gap-10 overflow-hidden rounded-[28px] p-6 sm:p-10 md:gap-12 lg:p-14">
        <Glow
          color="rgba(67, 224, 140, 0.18)"
          width={500}
          height={400}
          className="-right-[120px] -top-[120px]"
        />
        <div className="relative flex min-w-0 flex-col gap-5">
          <span className="lm-eyebrow">{t(API_SEKCIA.eyebrow)}</span>
          <h2 className="text-balance break-words md:text-[48px]">
            {t(API_SEKCIA.titleA)} {t(API_SEKCIA.titleB)}.
          </h2>
          <p className="text-[17px] text-lm-muted">{t(API_SEKCIA.text)}</p>
          <ul className="grid grid-cols-1 gap-x-6 gap-y-4 text-sm min-[420px]:grid-cols-2">
            {API_SEKCIA.body.map((b) => (
              <li key={b.t} className="min-w-0">
                <div className="font-semibold text-lm-text">{t(b.t)}</div>
                <div className="text-lm-muted-2">{t(b.d)}</div>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-2.5">
            <ButtonAnchor href={API_SEKCIA.ctaPrimary.href}>
              {t(API_SEKCIA.ctaPrimary.label)} <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </ButtonAnchor>
            <ButtonAnchor href={API_SEKCIA.ctaSecondary.href} variant="secondary">
              {t(API_SEKCIA.ctaSecondary.label)}
            </ButtonAnchor>
          </div>
        </div>

        <KodKarta />
      </div>
    </Section>
  );
}

/** Karta s kódom — vodorovne sa posúva len jej obsah, nie stránka. */
function KodKarta() {
  const { t } = useT();
  const nazovId = "api-ukazka-nazov";
  const preRef = React.useRef<HTMLPreElement>(null);
  // Tieň vpravo len keď kód pretečie a nie je doscrollovaný na koniec (na serveri vždy bez tieňa).
  const [tien, setTien] = React.useState(false);

  React.useEffect(() => {
    const el = preRef.current;
    if (!el) return;
    const zmeraj = () => setTien(el.scrollLeft + el.clientWidth < el.scrollWidth - 2);
    zmeraj();
    el.addEventListener("scroll", zmeraj, { passive: true });
    const ro = new ResizeObserver(zmeraj);
    ro.observe(el);
    return () => {
      el.removeEventListener("scroll", zmeraj);
      ro.disconnect();
    };
  }, []);
  return (
    <div className="relative w-full min-w-0 max-w-full lm-tmave overflow-hidden rounded-2xl border border-lm-border bg-[var(--lm-code-bg)]">
      <div className="lm-mono flex items-center justify-between gap-3 border-b border-lm-ink/[0.07] px-[18px] py-3 text-xs">
        <span id={nazovId} className="truncate text-lm-link">
          {t(API_SEKCIA.kodNazov)}
        </span>
        <span className="shrink-0 text-lm-accent">
          <span aria-hidden="true">● </span>
          {t(API_SEKCIA.kodStav)}
        </span>
      </div>
      <div className="relative">
        <pre
          ref={preRef}
          tabIndex={0}
          aria-labelledby={nazovId}
          className="lm-mono m-0 w-full max-w-full overflow-x-auto whitespace-pre p-5 text-[12.5px] leading-[1.75] text-lm-link sm:p-[22px] sm:text-[13px]"
        >
          <code>{zvyrazniKod(API_UKAZKA_KODU)}</code>
        </pre>
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-y-0 right-0 w-12 bg-gradient-to-l from-[var(--lm-code-bg)] to-transparent transition-opacity duration-200 ${tien ? "opacity-100" : "opacity-0"}`}
        />
      </div>
    </div>
  );
}

/* Farby zvýraznenia podľa návrhu. */
const FARBA_KLUC = "text-[var(--lm-code-key)]";
const FARBA_RETAZEC = "text-[var(--lm-code-str)]";
const FARBA_HODNOTA = "text-[var(--lm-code-val)]";
const FARBA_HLAVICKA = "text-lm-muted-2";

/** Reťazec, číslo alebo true/false/null v JSON riadku. */
const TOKEN_JSON = /("(?:[^"\\]|\\.)*")(\s*:)?|\b(-?\d+(?:\.\d+)?|true|false|null)\b/g;

/** Zvýrazní JSON časť riadku: kľúče, reťazce, čísla a booleany. */
function zvyrazniJson(riadok: string, kluc: string): React.ReactNode[] {
  const out: React.ReactNode[] = [];
  let posledny = 0;
  let i = 0;
  for (const m of riadok.matchAll(TOKEN_JSON)) {
    const zaciatok = m.index ?? 0;
    if (zaciatok > posledny) out.push(riadok.slice(posledny, zaciatok));
    if (m[1] !== undefined) {
      out.push(
        <span key={`${kluc}-${i++}`} className={m[2] ? FARBA_KLUC : FARBA_RETAZEC}>
          {m[1]}
        </span>,
      );
      if (m[2]) out.push(m[2]);
    } else {
      out.push(
        <span key={`${kluc}-${i++}`} className={FARBA_HODNOTA}>
          {m[3]}
        </span>,
      );
    }
    posledny = zaciatok + m[0].length;
  }
  if (posledny < riadok.length) out.push(riadok.slice(posledny));
  return out;
}

/** Ľahké zvýraznenie syntaxe bez knižnice: HTTP riadok, hlavičky, JSON telo. */
function zvyrazniKod(src: string): React.ReactNode[] {
  return src.split("\n").map((riadok, idx) => {
    const kluc = `r${idx}`;
    // Riadok požiadavky: POST /api/v1/…
    const metoda = riadok.match(/^(POST|GET|PUT|DELETE|PATCH)(\s.*)$/);
    if (metoda) {
      return (
        <span key={kluc}>
          <span className={`${FARBA_HODNOTA} font-medium`}>{metoda[1]}</span>
          <span className="text-lm-text">{metoda[2]}</span>
          {"\n"}
        </span>
      );
    }
    // HTTP hlavička: Názov: hodnota
    const hlavicka = riadok.match(/^([A-Z][A-Za-z-]+:)(.*)$/);
    if (hlavicka) {
      return (
        <span key={kluc}>
          <span className={FARBA_HLAVICKA}>{hlavicka[1]}</span>
          {hlavicka[2]}
          {"\n"}
        </span>
      );
    }
    return (
      <span key={kluc}>
        {zvyrazniJson(riadok, kluc)}
        {"\n"}
      </span>
    );
  });
}
