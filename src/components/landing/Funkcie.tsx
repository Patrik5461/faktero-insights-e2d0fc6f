/**
 * Funkcie — filter kategórií a mriežka kariet všetkých modulov.
 * Na serveri sa vykreslia všetky funkcie (SEO); filter ich len skrýva
 * atribútom `hidden`, nič sa nedonačítava ani neanimuje.
 */
import * as React from "react";
import {
  FUNKCIE,
  FUNKCIE_NADPIS,
  FUNKCIE_POCET,
  KATEGORIE_FUNKCII,
  type KategoriaFunkcie,
} from "@/content/landing";
import { useT } from "@/lib/i18n/useT";
import { cn } from "@/lib/utils";
import { Section } from "./ui";

/** Počet funkcií v kategórii (0 = všetky). */
const pocetVKategorii = (k: number) =>
  k === 0 ? FUNKCIE.length : FUNKCIE.filter((f) => f.kategoria === k).length;

export function Funkcie() {
  const { t } = useT();
  const [kategoria, setKategoria] = React.useState<KategoriaFunkcie>(0);
  const idMriezky = React.useId();

  return (
    <Section id="funkcie" className="pt-10!">
      <div className="flex flex-wrap items-end justify-between gap-6">
        <div className="flex min-w-0 max-w-[640px] flex-col gap-3">
          <span className="lm-eyebrow">
            {t(FUNKCIE_NADPIS.eyebrow)} · {t(FUNKCIE_POCET, { n: FUNKCIE.length })}
          </span>
          <h2 className="text-balance">{t(FUNKCIE_NADPIS.title)}</h2>
        </div>
        <p className="max-w-[400px] text-base text-lm-muted md:text-lg">
          {t(FUNKCIE_NADPIS.subtitle)}
        </p>
      </div>

      <div className="mt-10 flex flex-wrap gap-2" role="group" aria-label={t(FUNKCIE_NADPIS.eyebrow)}>
        {KATEGORIE_FUNKCII.map((nazov, i) => {
          const zapnuta = kategoria === i;
          return (
            <button
              key={nazov}
              type="button"
              aria-pressed={zapnuta}
              aria-controls={idMriezky}
              onClick={() => setKategoria(i as KategoriaFunkcie)}
              className={cn(
                "min-h-11 cursor-pointer rounded-full border px-4 py-2.5 text-sm font-medium transition-colors",
                zapnuta
                  ? "border-lm-text bg-lm-text text-lm-bg"
                  : "border-white/10 bg-white/[0.03] text-lm-link hover:border-white/20 hover:text-lm-text",
              )}
            >
              {t(nazov)}{" "}
              <span className="lm-mono text-xs opacity-70">{pocetVKategorii(i)}</span>
            </button>
          );
        })}
      </div>

      <ul
        id={idMriezky}
        className="m-0 mt-6 grid list-none gap-3.5 p-0 [grid-template-columns:repeat(auto-fill,minmax(min(100%,300px),1fr))]"
      >
        {FUNKCIE.map((f) => {
          const Ikona = f.ikona;
          return (
            <li
              key={f.nazov}
              hidden={kategoria !== 0 && f.kategoria !== kategoria}
              className="lm-card flex min-w-0 flex-col gap-2.5 rounded-2xl p-6"
            >
              <div className="flex items-center gap-3">
                <span
                  aria-hidden="true"
                  className="grid h-9 w-9 shrink-0 place-items-center rounded-[10px] bg-[rgba(67,224,140,0.12)] text-lm-accent"
                >
                  <Ikona className="h-[18px] w-[18px]" />
                </span>
                <h3 className="min-w-0 text-[17px] tracking-[-0.01em]">{t(f.nazov)}</h3>
              </div>
              <p className="text-sm leading-[1.55] text-lm-muted">{t(f.text)}</p>
            </li>
          );
        })}
      </ul>
    </Section>
  );
}
