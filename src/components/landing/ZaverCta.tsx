/** Záverečné CTA — tmavý box s mint rámikom a žiarou zdola. */
import { ArrowRight, Check } from "lucide-react";
import { useT } from "@/lib/i18n/useT";
import { ZAVER_CTA } from "@/content/landing";
import { ButtonAnchor, ButtonLink, Glow, Section } from "./ui";

export function ZaverCta() {
  const { t } = useT();
  return (
    <Section padding="none" className="pb-20 md:pb-[100px]" aria-labelledby="zaver-cta-nadpis">
      <div className="relative overflow-hidden rounded-[28px] border border-[rgba(67,224,140,0.25)] bg-[#0b140f] px-5 py-16 text-center sm:px-8 md:rounded-[32px] md:py-[88px]">
        <Glow
          color="rgba(67, 224, 140, 0.45)"
          width={700}
          height={400}
          className="-bottom-[220px] left-1/2 -translate-x-1/2"
        />
        <div className="relative flex flex-col items-center gap-[18px]">
          <h2 id="zaver-cta-nadpis" className="max-w-[760px] text-balance">
            {t(ZAVER_CTA.titleA)} <span className="text-lm-accent">{t(ZAVER_CTA.titleB)}</span>.
          </h2>
          <p className="max-w-xl text-base text-lm-muted md:text-lg">{t(ZAVER_CTA.text)}</p>
          <div className="mt-2 flex flex-wrap justify-center gap-3">
            <ButtonLink to={ZAVER_CTA.primary.to}>
              {t(ZAVER_CTA.primary.label)} <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </ButtonLink>
            <ButtonAnchor variant="secondary" href={ZAVER_CTA.secondary.href}>
              {t(ZAVER_CTA.secondary.label)}
            </ButtonAnchor>
          </div>
          <ul className="lm-mono mt-2 flex flex-wrap justify-center gap-x-5 gap-y-2 text-xs text-lm-muted-2">
            {ZAVER_CTA.odrazky.map((x) => (
              <li key={x} className="inline-flex items-center gap-1.5">
                <Check className="h-3.5 w-3.5 text-lm-accent" aria-hidden="true" /> {t(x)}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </Section>
  );
}
