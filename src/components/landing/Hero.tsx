/**
 * Úvod landingu: odznak, H1, podtitulok, dve CTA, odrážky a pod tým okno
 * aplikácie s KPI a grafom cashflow. Čísla ukážky sú zo súčasného webu
 * (DashboardMockup, KpiCard, MiniBarChart).
 */
import { useEffect, useId, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowRight, Check, Code2 } from "lucide-react";
import { EFAKTURA_DATUM, HERO } from "@/content/landing";
import { track } from "@/lib/faktero/track";
import { useT } from "@/lib/i18n/useT";
import { ButtonAnchor, ButtonLink, Glow, Mono } from "./ui";

export function Hero() {
  const { t } = useT();
  return (
    <section className="relative overflow-x-clip pt-16 pb-10 md:pt-24">
      <Glow width={900} height={520} className="-top-[140px] left-1/2 -translate-x-1/2" />

      <div className="lm-container relative flex flex-col items-center gap-[26px] text-center">
        {/* Odznak — vedie na stránku o eFaktúre (pás nad pôvodnou navigáciou). */}
        <Link
          to="/efaktura"
          className="inline-flex max-w-full items-center gap-2.5 rounded-full border border-white/[0.12] bg-white/[0.04] py-1.5 pr-3.5 pl-1.5 text-[13px] text-[#d6ded8] transition-colors hover:border-white/20 hover:text-lm-text"
        >
          <span className="shrink-0 rounded-full bg-[rgba(67,224,140,0.16)] px-2.5 py-[3px] font-semibold text-lm-accent">
            {t(HERO.badgeNove)}
          </span>
          <span className="min-w-0 truncate">{t(HERO.badge)}</span>
          <ArrowRight aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
        </Link>

        <h1 className="max-w-[980px] text-balance">
          {t(HERO.titleA)} {t(HERO.titleB)}
        </h1>

        <p className="max-w-[600px] text-lg text-lm-muted md:text-xl">
          {t(HERO.subtitleA)} <span className="text-lm-text">{t(HERO.subtitleB)}</span>.
        </p>

        <div className="flex flex-wrap justify-center gap-3">
          <ButtonLink
            to={HERO.ctaPrimary.to}
            onClick={() => {
              track("registration_click", { source: "hero" });
              track("trial_start", { source: "hero" });
            }}
            className="group px-[26px]! py-[15px]!"
          >
            {t(HERO.ctaPrimary.label)}
            <ArrowRight
              aria-hidden="true"
              className="h-4 w-4 transition-transform group-hover:translate-x-0.5"
            />
          </ButtonLink>
          <ButtonAnchor
            variant="secondary"
            href={HERO.ctaSecondary.href}
            onClick={() => track("api_docs_click", { source: "hero" })}
            className="px-[26px]! py-[15px]!"
          >
            <Code2 aria-hidden="true" className="h-4 w-4" />
            {t(HERO.ctaSecondary.label)}
          </ButtonAnchor>
        </div>

        <p className="text-sm text-lm-muted">
          {t(HERO.jednaFaktura.otazka)}{" "}
          <Link
            to={HERO.jednaFaktura.to}
            onClick={() => track("faktura_zadarmo_click", { source: "hero" })}
            className="font-medium text-lm-accent hover:text-[#7aeeb0] hover:underline"
          >
            {t(HERO.jednaFaktura.label)} →
          </Link>
        </p>

        <ul className="lm-mono flex flex-wrap justify-center gap-x-[22px] gap-y-2 text-[13px] text-lm-muted-2">
          {HERO.odrazky.map((x) => (
            <li key={x} className="inline-flex items-center gap-1.5">
              <Check aria-hidden="true" className="h-3.5 w-3.5 text-lm-accent" />
              {t(x)}
            </li>
          ))}
        </ul>
      </div>

      <div className="lm-container relative mt-12 md:mt-16">
        <Glow
          width="80%"
          height={300}
          color="rgba(67, 224, 140, 0.22)"
          className="top-10 left-[10%]"
        />
        <AppWindow />
      </div>
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/* Okno aplikácie                                                             */
/* -------------------------------------------------------------------------- */

/** Stĺpce grafu cashflow (12 týždňov) — rovnaké ako MiniBarChart. */
const STLPCE = [38, 52, 44, 68, 60, 76, 64, 88, 72, 96, 82, 110];

/** Dni do eFaktúry; na serveri null (žiadny hydration mismatch), číslo až po hydratácii. */
function useDniDoEfaktury() {
  const [dni, setDni] = useState<number | null>(null);
  useEffect(() => {
    const ciel = new Date(EFAKTURA_DATUM).getTime();
    const tik = () => setDni(Math.floor(Math.max(0, ciel - Date.now()) / 86_400_000));
    tik();
    const id = setInterval(tik, 60_000);
    return () => clearInterval(id);
  }, []);
  return dni;
}

function KpiKarta({
  label,
  hodnota,
  farba = "text-white",
  pod,
}: {
  label: string;
  hodnota: ReactNode;
  farba?: string;
  pod: ReactNode;
}) {
  return (
    <div className="lm-card min-w-0 rounded-[14px]! p-3 sm:p-[18px]">
      <div className="lm-mono text-[10px] leading-snug tracking-[0.02em] break-words text-lm-muted-2 uppercase sm:text-[11px] sm:tracking-[0.04em]">
        {label}
      </div>
      <div className={`lm-mono mt-1.5 text-[19px] leading-tight whitespace-nowrap sm:mt-2 sm:text-[26px] md:text-[30px] ${farba}`}>
        {hodnota}
      </div>
      <div className="mt-1 text-[11px] text-lm-muted-2 sm:text-xs">{pod}</div>
    </div>
  );
}

/** Graf cashflow v čistom SVG; posledný týždeň zvýraznený mint gradientom. */
function GrafCashflow() {
  const gradId = useId();
  const max = Math.max(...STLPCE);
  const W = 1200;
  const H = 240;
  const medzera = 16;
  const sirka = (W - medzera * (STLPCE.length - 1)) / STLPCE.length;
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      preserveAspectRatio="none"
      aria-hidden="true"
      className="mt-4 block h-[120px] w-full"
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#43e08c" />
          <stop offset="100%" stopColor="#1fae66" />
        </linearGradient>
      </defs>
      {[0.25, 0.5, 0.75].map((p) => (
        <line
          key={p}
          x1="0"
          x2={W}
          y1={H * p}
          y2={H * p}
          stroke="rgba(255,255,255,0.05)"
          strokeWidth="2"
          vectorEffect="non-scaling-stroke"
        />
      ))}
      {STLPCE.map((v, i) => {
        const h = Math.round((v / max) * (H - 4));
        const posledny = i === STLPCE.length - 1;
        return (
          <rect
            key={i}
            x={i * (sirka + medzera)}
            y={H - h}
            width={sirka}
            height={h}
            rx="10"
            fill={posledny ? `url(#${gradId})` : `rgba(67,224,140,${(0.12 + i * 0.03).toFixed(2)})`}
          />
        );
      })}
    </svg>
  );
}

/** Okno aplikácie s KPI kartami, grafom cashflow a poslednou platbou. */
export function AppWindow() {
  const { t } = useT();
  const dni = useDniDoEfaktury();
  return (
    <div className="relative rounded-[22px] bg-[linear-gradient(180deg,rgba(255,255,255,0.14),rgba(255,255,255,0.03))] p-2 shadow-[0_40px_120px_rgba(0,0,0,0.6)]">
      <div className="overflow-hidden rounded-2xl bg-lm-surface-2 text-left">
        {/* Lišta okna */}
        <div className="flex items-center gap-2 border-b border-white/[0.07] px-4 py-3">
          <span aria-hidden="true" className="flex shrink-0 gap-2">
            <span className="h-2.5 w-2.5 rounded-full bg-[#2a332d]" />
            <span className="h-2.5 w-2.5 rounded-full bg-[#2a332d]" />
            <span className="h-2.5 w-2.5 rounded-full bg-[#2a332d]" />
          </span>
          <Mono className="mx-auto min-w-0 truncate rounded-md bg-white/[0.04] px-3.5 py-1 text-xs text-lm-muted-2">
            {t("app.faktero.sk / prehlad")}
          </Mono>
          <span className="flex shrink-0 items-center gap-1.5 text-[11px] font-semibold text-lm-accent">
            <span
              aria-hidden="true"
              className="h-[7px] w-[7px] rounded-full bg-lm-accent shadow-[0_0_10px_#43e08c]"
            />
            {t("Live")}
          </span>
        </div>

        {/* KPI — na mobile 2×2, nech okno nie je zbytočne vysoké. */}
        <div className="grid grid-cols-2 gap-2 p-3 sm:gap-3 sm:p-4 lg:grid-cols-4">
          <KpiKarta
            label={t("Neuhradené faktúry")}
            hodnota="4 218 €"
            pod={
              <>
                <span className="text-lm-accent">+8,4 %</span> · {t("12 faktúr")}
              </>
            }
          />
          <KpiKarta
            label={t("Cashflow (30 dní)")}
            hodnota="+14 920 €"
            farba="text-lm-accent"
            pod={
              <>
                <span className="text-lm-accent">+12,1 %</span> · {t("46 platieb")}
              </>
            }
          />
          <KpiKarta
            label={t("eFaktúra 2027")}
            farba="text-lm-warn"
            hodnota={
              <>
                {dni ?? "—"} <span className="text-[13px] uppercase">{t("dní")}</span>
              </>
            }
            pod={
              <>
                <span aria-hidden="true" className="mb-1.5 block h-1 w-full overflow-hidden rounded-full bg-white/[0.06]">
                  <span className="block h-full w-[62%] rounded-full bg-lm-warn" />
                </span>
                {t("Pripravenosť integrácie")}
              </>
            }
          />
          <KpiKarta
            label={t("API status")}
            hodnota={t("OK")}
            pod={<Mono>142 {t("ms · p95")}</Mono>}
          />
        </div>

        {/* Graf + posledná platba */}
        <div className="grid gap-3 px-3 pb-3 sm:px-4 sm:pb-4 lg:grid-cols-[2fr_1fr]">
          <div className="lm-card min-w-0 rounded-[14px]! p-[18px]">
            <div className="flex items-baseline justify-between gap-3 text-[13px]">
              <span className="min-w-0">
                {t("Cashflow")}{" "}
                <span className="text-lm-muted-2">· {t("Posledných 12 týždňov")}</span>
              </span>
              <Mono className="shrink-0 text-lm-accent">+18,3 %</Mono>
            </div>
            <GrafCashflow />
          </div>

          <div className="lm-card flex min-w-0 flex-col gap-2.5 rounded-[14px]! p-[18px]">
            <div className="lm-mono text-[11px] tracking-[0.04em] text-lm-muted-2 uppercase">
              {t("Posledná prijatá platba")}
            </div>
            <div className="truncate text-sm">
              {t("Acme s.r.o.")} <Mono className="text-lm-muted">{t("· FA2026-0042")}</Mono>
            </div>
            <Mono className="text-[28px] leading-tight whitespace-nowrap text-lm-accent">
              +1 698,60 €
            </Mono>
            <div className="text-xs text-lm-muted-2">{t("pred 4 min · bankový prevod")}</div>
            <div className="mt-auto flex items-center justify-between gap-2 rounded-[10px] bg-[rgba(67,224,140,0.08)] px-3 py-2.5 text-[13px]">
              <Mono className="min-w-0 truncate">{t("FA2026-0042")}</Mono>
              <span className="shrink-0 font-semibold text-lm-accent">{t("Uhradená")}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
