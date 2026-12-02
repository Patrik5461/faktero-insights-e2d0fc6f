/**
 * FAQ — accordion. Všetky odpovede sú v DOM už zo servera (zatvorené cez
 * `hidden`), aby ich videli vyhľadávače; otvára sa vždy najviac jedna.
 */
import { useId, useState } from "react";
import { ArrowRight, Minus, Plus, Send } from "lucide-react";
import { useT } from "@/lib/i18n/useT";
import { track } from "@/lib/faktero/track";
import { FAQ, FAQ_CTA, FAQ_NADPIS } from "@/content/landing";
import { ButtonAnchor, ButtonLink, Section, SectionHeading } from "./ui";

export function Faq() {
  const { t } = useT();
  const [otvorena, setOtvorena] = useState<number>(-1);
  const prefix = useId();

  return (
    <Section id="faq" className="pt-0 md:pt-0" containerClassName="max-w-[860px]">
      <SectionHeading
        eyebrow={t(FAQ_NADPIS.eyebrow)}
        title={t(FAQ_NADPIS.title)}
        subtitle={t(FAQ_NADPIS.subtitle)}
      />

      <ul className="mt-10 flex flex-col gap-2.5">
        {FAQ.map((f, i) => {
          const otvorene = otvorena === i;
          const idTlacidla = `${prefix}-q-${i}`;
          const idPanela = `${prefix}-a-${i}`;
          return (
            <li key={f.q} className="lm-card rounded-2xl px-5 sm:px-[22px]">
              <h3 className="text-base font-semibold tracking-normal">
                <button
                  type="button"
                  id={idTlacidla}
                  aria-expanded={otvorene}
                  aria-controls={idPanela}
                  onClick={() => {
                    if (!otvorene) track("faq_open", { question: f.q });
                    setOtvorena(otvorene ? -1 : i);
                  }}
                  className="flex min-h-11 w-full cursor-pointer items-center justify-between gap-4 rounded-lg py-5 text-left text-base font-semibold text-lm-text"
                >
                  <span>{t(f.q)}</span>
                  <span
                    aria-hidden="true"
                    className="flex h-7 w-7 flex-none items-center justify-center rounded-full border border-lm-border-strong text-lm-accent"
                  >
                    {otvorene ? <Minus className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                  </span>
                </button>
              </h3>
              <div
                id={idPanela}
                role="region"
                aria-labelledby={idTlacidla}
                hidden={!otvorene}
                className="pb-5 pr-0 text-[15px] leading-relaxed text-lm-muted sm:pr-10"
              >
                <p>{t(f.a)}</p>
              </div>
            </li>
          );
        })}
      </ul>

      <div className="mt-10 flex flex-wrap justify-center gap-3">
        <ButtonLink
          to={FAQ_CTA.primary.to}
          onClick={() => track("registration_click", { source: "faq" })}
        >
          {t(FAQ_CTA.primary.label)} <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </ButtonLink>
        <ButtonAnchor
          variant="secondary"
          href={FAQ_CTA.secondary.href}
          onClick={() => track("contact_click", { source: "faq" })}
        >
          <Send className="h-4 w-4" aria-hidden="true" /> {t(FAQ_CTA.secondary.label)}
        </ButtonAnchor>
      </div>
    </Section>
  );
}
