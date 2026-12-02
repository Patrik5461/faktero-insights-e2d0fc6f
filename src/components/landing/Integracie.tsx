/**
 * Sekcia Integrácie — karty so značkou, názvom a krátkym popisom.
 */
import { useT } from "@/lib/i18n/useT";
import { INTEGRACIE, INTEGRACIE_NADPIS } from "@/content/landing";
import { Section, SectionHeading } from "./ui";

export function Integracie() {
  const { t } = useT();
  return (
    <Section id="integracie" className="pt-0 md:pt-0">
      <SectionHeading
        eyebrow={t(INTEGRACIE_NADPIS.eyebrow)}
        title={t(INTEGRACIE_NADPIS.title)}
        subtitle={t(INTEGRACIE_NADPIS.subtitle)}
        titleClassName="md:text-[48px]"
      />
      <ul className="mt-12 grid grid-cols-[repeat(auto-fit,minmax(min(100%,340px),1fr))] gap-3.5">
        {INTEGRACIE.map((i) => (
          <li key={i.nazov} className="lm-card flex items-start gap-4 rounded-2xl p-[22px]">
            {/* Dvojpísmenová značka je len dekorácia, názov nesie text vedľa. */}
            <span
              aria-hidden="true"
              className="lm-mono flex h-12 w-12 flex-none items-center justify-center rounded-[14px] border border-white/10 bg-[#121b16] text-[15px] font-bold text-lm-accent"
            >
              {i.skratka}
            </span>
            <div className="min-w-0">
              <h3 className="text-[17px] font-semibold tracking-[-0.01em] text-lm-text">
                {t(i.nazov)}
              </h3>
              <p className="mt-1 text-sm text-lm-muted">{t(i.text)}</p>
            </div>
          </li>
        ))}
      </ul>
    </Section>
  );
}
