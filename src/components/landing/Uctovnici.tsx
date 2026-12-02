/**
 * Sekcia „Pre účtovníkov“ — nadpis, text, výzva k registrácii, partnerský
 * program a 16 funkcií pre účtovné kancelárie.
 */
import { Link } from "@tanstack/react-router";
import { ArrowRight, Handshake } from "lucide-react";
import { useT } from "@/lib/i18n/useT";
import { UCTOVNICI, UCTOVNICI_POLOZKY } from "@/content/landing";
import { ButtonLink, Section } from "./ui";

export function Uctovnici() {
  const { t } = useT();
  return (
    <Section id="uctovnici" className="pt-0 md:pt-0">
      <div className="rounded-[28px] border border-lm-border bg-lm-surface p-6 sm:p-10 lg:p-14">
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,420px),1fr))] items-start gap-8">
          <div className="flex flex-col gap-3">
            <span className="lm-eyebrow">{t(UCTOVNICI.eyebrow)}</span>
            <h2 className="text-balance md:text-[48px]">
              {t(UCTOVNICI.titleA)} {t(UCTOVNICI.titleB)}.
            </h2>
          </div>
          <div className="flex flex-col gap-4">
            <p className="text-[17px] text-lm-muted">{t(UCTOVNICI.text)}</p>
            <div className="flex flex-wrap items-center gap-2.5">
              <ButtonLink
                to={UCTOVNICI.cta.to}
                search={{ typ: UCTOVNICI.cta.search.typ }}
                className="whitespace-normal text-center"
              >
                {t(UCTOVNICI.cta.label)} <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
              </ButtonLink>
              {/* Partnerský program — provízia pre kancelárie, ktoré privedú klientov. */}
              <Link
                to={UCTOVNICI.partnerskyProgram.to}
                params={{ slug: UCTOVNICI.partnerskyProgram.params.slug }}
                className="inline-flex items-center gap-2 rounded-full border border-[rgba(245,177,76,0.25)] bg-[rgba(245,177,76,0.08)] px-3.5 py-2 text-[13px] font-semibold text-lm-warn transition-colors hover:bg-[rgba(245,177,76,0.14)] hover:text-lm-warn"
              >
                <Handshake className="h-4 w-4 shrink-0" aria-hidden="true" />
                {t(UCTOVNICI.partnerskyProgram.label)}
              </Link>
            </div>
          </div>
        </div>

        <ul className="mt-10 grid grid-cols-[repeat(auto-fill,minmax(min(100%,250px),1fr))] border-t border-white/[0.07]">
          {UCTOVNICI_POLOZKY.map((p) => (
            <li
              key={p.nazov}
              className="flex flex-col gap-1.5 border-b border-white/[0.07] py-[22px] pr-5"
            >
              <h3 className="flex items-center gap-2 text-[15px] tracking-[-0.01em] text-white">
                <p.ikona className="h-4 w-4 shrink-0 text-lm-accent" aria-hidden="true" />
                {t(p.nazov)}
              </h3>
              <p className="text-[13px] leading-normal text-lm-muted-2">{t(p.text)}</p>
            </li>
          ))}
        </ul>
      </div>
    </Section>
  );
}
