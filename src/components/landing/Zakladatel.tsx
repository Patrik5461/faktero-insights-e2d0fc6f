/**
 * Citát zakladateľa — „Prečo vzniklo Faktero“.
 */
import { ZAKLADATEL } from "@/content/landing";
import { useT } from "@/lib/i18n/useT";
import { Section } from "./ui";

export function Zakladatel() {
  const { t } = useT();
  return (
    <Section
      id="pribeh"
      className="pt-0 md:pt-0"
      containerClassName="flex max-w-[900px] flex-col items-center gap-6 text-center"
    >
      <span className="lm-eyebrow">{t(ZAKLADATEL.eyebrow)}</span>
      <h2 className="text-balance text-[28px] font-medium leading-[1.15] md:text-[40px]">
        „{t(ZAKLADATEL.quoteA)} <span className="text-lm-accent">{t(ZAKLADATEL.quoteB)}</span>
        {t(ZAKLADATEL.quoteC)}“
      </h2>
      <p className="text-base text-lm-muted md:text-lg">{t(ZAKLADATEL.text)}</p>
      <p className="lm-mono text-[13px] text-lm-accent">{t(ZAKLADATEL.podpis)}</p>
    </Section>
  );
}
