/**
 * Sekcia eFaktúra 2027 — text, živé odpočítavanie do štartu, výhody a odkazy.
 */
import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowRight, Check } from "lucide-react";
import { useT } from "@/lib/i18n/useT";
import { EFAKTURA, EFAKTURA_DATUM } from "@/content/landing";
import { ButtonAnchor, ButtonLink, Glow, Section } from "./ui";

export function EfakturaSekcia() {
  const { t } = useT();
  return (
    <Section id="efaktura-2027" className="pt-0 md:pt-0">
      <Glow
        color="rgba(245, 177, 76, 0.14)"
        width="min(800px, 100%)"
        height={500}
        className="left-1/2 top-0 -translate-x-1/2"
      />
      <div className="relative flex flex-col items-center gap-5 text-center">
        <span className="lm-mono rounded-full border border-lm-amber/[0.3] px-3.5 py-1.5 text-xs uppercase tracking-[0.12em] text-lm-warn">
          {t(EFAKTURA.eyebrow)}
        </span>
        <h2 className="max-w-[900px] text-balance">
          {t(EFAKTURA.titleA)} {t(EFAKTURA.titleB)} {t(EFAKTURA.titleC)}
        </h2>
        <p className="max-w-[720px] text-base text-lm-muted md:text-lg">
          {t(EFAKTURA.textA)}{" "}
          <span className="font-medium text-lm-text">{t(EFAKTURA.textB)}</span>
          {t(EFAKTURA.textC)}
        </p>

        <div className="mt-5 flex w-full flex-col items-center gap-3.5">
          <div className="lm-mono text-xs uppercase tracking-[0.12em] text-lm-muted-2">
            {t(EFAKTURA.odpocet.nadpis)} · {t(EFAKTURA.odpocet.datum)} ·{" "}
            <span className="text-lm-warn">{t(EFAKTURA.odpocet.stitok)}</span>
          </div>
          <Odpocet />
          <ul className="lm-mono flex flex-wrap justify-center gap-2">
            {EFAKTURA.stitky.map((s) => (
              <li
                key={s}
                className="rounded-full border border-lm-ink/10 px-2.5 py-1 text-xs text-lm-link"
              >
                {s}
              </li>
            ))}
          </ul>
        </div>

        <ul className="mt-7 grid w-full grid-cols-[repeat(auto-fit,minmax(min(100%,250px),1fr))] gap-3 text-left">
          {EFAKTURA.odrazky.map((o) => (
            <li key={o} className="lm-card flex items-start gap-2.5 rounded-[14px] p-5 text-[15px]">
              <Check className="mt-1 h-4 w-4 shrink-0 text-lm-accent" aria-hidden="true" />
              <span>{t(o)}</span>
            </li>
          ))}
        </ul>

        <div className="mt-3 flex flex-wrap items-center justify-center gap-2.5">
          <ButtonLink to={EFAKTURA.ctaPrimary.to}>
            {t(EFAKTURA.ctaPrimary.label)} <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </ButtonLink>
          <ButtonAnchor href={EFAKTURA.ctaZistit.href} variant="secondary">
            {t(EFAKTURA.ctaZistit.label)}
          </ButtonAnchor>
          <Link
            to={EFAKTURA.ctaKontrola.to}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full px-3 py-3 text-[15px] font-semibold text-lm-accent hover:text-lm-accent-hover"
          >
            {t(EFAKTURA.ctaKontrola.label)} <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </Section>
  );
}

interface Zostatok {
  d: number;
  h: number;
  m: number;
  s: number;
}

/** Zostávajúci čas do štartu eFaktúry; po dátume samé nuly. */
function spocitajZostatok(ciel: number, teraz: number): Zostatok {
  const diff = Math.max(0, ciel - teraz);
  return {
    d: Math.floor(diff / 86_400_000),
    h: Math.floor((diff % 86_400_000) / 3_600_000),
    m: Math.floor((diff % 3_600_000) / 60_000),
    s: Math.floor((diff % 60_000) / 1000),
  };
}

/**
 * Živé odpočítavanie do `EFAKTURA_DATUM`. Server (aj prvý render v prehliadači)
 * kreslí „—“, skutočné hodnoty prídu až po hydratácii v useEffect — žiadny
 * hydration mismatch. Čítačke sa každá sekunda neohlasuje (`aria-live="off"`).
 */
export function Odpocet() {
  const { t } = useT();
  const [zost, setZost] = useState<Zostatok | null>(null);

  useEffect(() => {
    const ciel = new Date(EFAKTURA_DATUM).getTime();
    const tik = () => setZost(spocitajZostatok(ciel, Date.now()));
    tik();
    const id = window.setInterval(tik, 1000);
    return () => window.clearInterval(id);
  }, []);

  const hodnoty = zost ? [zost.d, zost.h, zost.m, zost.s] : null;
  const [jDni, jHodin, jMinut, jSekund] = EFAKTURA.odpocet.jednotky;
  const policka = [jDni, jHodin, jMinut, jSekund].map((jednotka, i) => ({
    jednotka,
    hodnota: hodnoty ? String(hodnoty[i]).padStart(2, "0") : "—",
    // Sekundy v teplej farbe ako v návrhu.
    farba: i === 3 ? "text-lm-warn" : "text-lm-strong",
  }));

  return (
    <div
      role="timer"
      aria-live="off"
      className="grid w-full max-w-[636px] grid-cols-4 gap-2 sm:gap-3"
    >
      {policka.map((p) => (
        <div key={p.jednotka} className="lm-card rounded-[18px] px-1 py-4 sm:px-2.5 sm:py-[22px]">
          <div
            className={`lm-mono text-[30px] leading-none min-[420px]:text-[38px] sm:text-[64px] ${p.farba}`}
          >
            {p.hodnota}
          </div>
          <div className="lm-mono mt-2 text-[10px] uppercase tracking-[0.06em] text-lm-muted-2 sm:text-[11px]">
            {t(p.jednotka)}
          </div>
        </div>
      ))}
    </div>
  );
}
