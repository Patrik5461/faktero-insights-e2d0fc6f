/**
 * Sekcia Cenník — tri plány, Premium zvýraznený gradientovým rámikom a štítkom.
 */
import { ArrowRight, Check } from "lucide-react";
import { CENNIK_NADPIS, CENNIK_POZNAMKA, CENNIK_STITOK, PLANY } from "@/content/landing";
import { track } from "@/lib/faktero/track";
import { useT } from "@/lib/i18n/useT";
import { cn } from "@/lib/utils";
import { ButtonLink, Mono, Section, SectionHeading } from "./ui";

type Plan = (typeof PLANY)[number];

function KartaPlanu({ p }: { p: Plan }) {
  const { t } = useT();
  const nazovId = `plan-${p.name.toLowerCase()}`;
  // Sumy (9 €, 19 €) v Geist Mono; „Na mieru“ ostáva v bežnom písme.
  const jeSuma = /\d/.test(p.price);
  return (
    <article
      aria-labelledby={nazovId}
      className={cn(
        "flex h-full flex-col gap-[22px] rounded-[23px] p-8",
        p.featured ? "bg-lm-surface-mint" : "lm-card rounded-3xl",
      )}
    >
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 id={nazovId} className="text-xl">
            {t(p.name)}
          </h3>
          {p.featured && (
            <Mono className="rounded-full bg-lm-mint/[0.14] px-2.5 py-[5px] text-[11px] uppercase tracking-[0.06em] text-lm-accent">
              {t(CENNIK_STITOK)}
            </Mono>
          )}
        </div>
        <p className="mt-1.5 text-sm text-lm-muted-2">{t(p.tagline)}</p>
      </div>
      <div className="flex flex-wrap items-baseline gap-x-2">
        {jeSuma ? (
          <Mono className="text-[48px] font-semibold leading-none tracking-[-0.04em] md:text-[56px]">
            {t(p.price)}
          </Mono>
        ) : (
          <span className="text-[44px] font-semibold leading-none tracking-[-0.04em] md:text-[52px]">
            {t(p.price)}
          </span>
        )}
        {p.period && <span className="text-lm-muted-2">{t(p.period)}</span>}
      </div>
      <ul className="flex flex-grow flex-col gap-[11px] text-[15px] text-lm-soft">
        {p.features.map((f) => (
          <li key={f} className="flex items-start gap-2">
            <Check aria-hidden="true" className="mt-[3px] h-4 w-4 shrink-0 text-lm-accent" />
            <span>{t(f)}</span>
          </li>
        ))}
      </ul>
      <ButtonLink
        to={p.ctaTo}
        variant={p.featured ? "primary" : "secondary"}
        className="w-full"
        onClick={() => track("pricing_click", { plan: p.name, featured: p.featured })}
      >
        {t(p.cta)} <ArrowRight aria-hidden="true" className="h-4 w-4" />
      </ButtonLink>
    </article>
  );
}

export function Cennik() {
  const { t } = useT();
  return (
    <Section id="cennik" className="pt-0 md:pt-0">
      <SectionHeading
        eyebrow={t(CENNIK_NADPIS.eyebrow)}
        title={t(CENNIK_NADPIS.title)}
        subtitle={t(CENNIK_NADPIS.subtitle)}
      />
      <div className="mt-14 grid items-stretch gap-4 [grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr))]">
        {PLANY.map((p) =>
          p.featured ? (
            // Gradientový rámik: 1px obal s mint → priehľadná, karta vnútri.
            <div
              key={p.name}
              className="relative rounded-3xl p-px shadow-[0_20px_80px_rgba(67,224,140,0.18)]"
              style={{ background: "linear-gradient(180deg, var(--lm-mint), color-mix(in srgb, var(--lm-mint) 10%, transparent))" }}
            >
              <KartaPlanu p={p} />
            </div>
          ) : (
            <KartaPlanu key={p.name} p={p} />
          ),
        )}
      </div>
      <p className="mt-6 text-center text-sm text-lm-muted-2">{t(CENNIK_POZNAMKA)}</p>
    </Section>
  );
}
