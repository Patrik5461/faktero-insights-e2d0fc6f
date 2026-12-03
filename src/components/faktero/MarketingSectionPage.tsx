import { ArrowRight, BookOpen } from "lucide-react";
import { MarketingShell } from "./MarketingShell";
import type { HubContent, DetailItem, ContentBlock } from "@/lib/faktero/marketing-content";
import { useT } from "@/lib/i18n/useT";
import {
  ButtonAnchor,
  ButtonLink,
  Callout,
  CardGrid,
  LinkCard,
  PageHero,
  Section,
} from "@/components/landing/web";

/* -------------------------------------------------------------------------- */
/* Hub page                                                                   */
/* -------------------------------------------------------------------------- */

export function HubPage({ hub }: { hub: HubContent }) {
  const { t } = useT();
  return (
    <MarketingShell>
      <PageHero
        eyebrow={t(hub.hubTitle)}
        title={t(hub.hubHeadline ?? hub.hubDescription)}
        lead={t(hub.hubHeadline ? hub.hubDescription : hub.hubLead)}
        actions={
          <>
            <ButtonLink to="/registracia">
              {t("Vyskúšať 30 dní zdarma")} <ArrowRight aria-hidden="true" className="h-4 w-4" />
            </ButtonLink>
            <ButtonLink to="/cennik" variant="secondary">
              {t("Pozrieť cenník")}
            </ButtonLink>
          </>
        }
      />

      <Section padding="none" className="pb-20 md:pb-[120px]">
        {/* Neúplný posledný riadok (5 alebo 7 položiek) na stred, nie vľavo. */}
        <CardGrid cols={3} center as="ul">
          {hub.items.map((item) => (
            <LinkCard
              key={item.slug}
              as="li"
              href={`/${hub.hubSlug}/${item.slug}`}
              icon={item.icon}
              headingAs="h2"
              title={t(item.label)}
              summary={t(item.summary)}
              cta={t("Zistiť viac")}
            />
          ))}
        </CardGrid>
      </Section>
    </MarketingShell>
  );
}

/* -------------------------------------------------------------------------- */
/* Detail page                                                                */
/* -------------------------------------------------------------------------- */

export function DetailPage({ hub, item }: { hub: HubContent; item: DetailItem }) {
  const { t } = useT();
  return (
    <MarketingShell>
      <PageHero
        align="left"
        size="md"
        containerClassName="max-w-[880px]"
        breadcrumbs={[{ label: t(hub.hubTitle), href: `/${hub.hubSlug}` }, { label: t(item.label) }]}
        icon={item.icon}
        title={t(item.label)}
        lead={t(item.summary)}
      />

      <Section padding="none" className="pb-20 md:pb-[120px]" containerClassName="max-w-[880px]">
        <div className="flex flex-col gap-10">
          {item.blocks.map((b, i) => (
            <Block key={i} block={b} />
          ))}
        </div>

        <div className="mt-14 flex flex-wrap gap-3 border-t border-lm-border pt-8">
          <ButtonLink to="/registracia">
            {t("Začať zdarma")} <ArrowRight aria-hidden="true" className="h-4 w-4" />
          </ButtonLink>
          {item.manual && (
            <ButtonAnchor href={item.manual} variant="secondary">
              <BookOpen aria-hidden="true" className="h-4 w-4" /> {t("Manuál")}
            </ButtonAnchor>
          )}
          <ButtonAnchor href={`/${hub.hubSlug}`} variant="secondary">
            {t("Späť na {nazov}", { nazov: t(hub.hubTitle) })}
          </ButtonAnchor>
        </div>
      </Section>
    </MarketingShell>
  );
}

/** Ten istý vzhľad blokov používa aj blog — nech sa web nerozpadne na dva štýly. */
export function BlogBlock({ block }: { block: ContentBlock }) {
  return <Block block={block} />;
}

function Block({ block }: { block: ContentBlock }) {
  const { t } = useT();
  if (block.type === "lead") {
    return <p className="text-lg leading-relaxed text-lm-soft md:text-xl">{t(block.text)}</p>;
  }
  if (block.type === "section") {
    return (
      <div>
        <h2 className="lm-plain text-[22px] leading-tight tracking-[-0.025em] text-lm-strong md:text-[26px]">
          {t(block.title)}
        </h2>
        <p className="mt-3 text-base leading-relaxed text-lm-muted md:text-[17px]">{t(block.body)}</p>
      </div>
    );
  }
  if (block.type === "bullets") {
    return (
      <div>
        {block.title && (
          <h2 className="lm-plain mb-4 text-[22px] leading-tight tracking-[-0.025em] text-lm-strong md:text-[26px]">
            {t(block.title)}
          </h2>
        )}
        <ul className="grid gap-2.5 sm:grid-cols-2">
          {block.items.map((it) => (
            <li
              key={it}
              className="lm-card flex gap-3 rounded-xl px-4 py-3 text-[15px] leading-snug text-lm-soft"
            >
              <span
                aria-hidden="true"
                className="mt-[7px] inline-block h-1.5 w-1.5 shrink-0 rounded-full bg-lm-mint"
              />
              <span>{t(it)}</span>
            </li>
          ))}
        </ul>
      </div>
    );
  }
  return <Callout title={t(block.title)}>{t(block.body)}</Callout>;
}
