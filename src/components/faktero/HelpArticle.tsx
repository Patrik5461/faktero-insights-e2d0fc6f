import { MarketingShell } from "@/components/faktero/MarketingShell";
import { Link } from "@tanstack/react-router";
import { ReactNode } from "react";
import { Download, Printer } from "lucide-react";
import { useT } from "@/lib/i18n/useT";
import { ButtonAnchor, Callout, PageHero, Prose, TocNav } from "@/components/landing/web";

export type HelpSection = { id: string; title: string; body: ReactNode };

export function HelpArticle({
  category,
  title,
  intro,
  sections,
  pdf,
}: {
  category: string;
  title: string;
  intro?: ReactNode;
  sections: HelpSection[];
  /** Hotové PDF tohto manuálu (/docs/faktero-<pdf>-<jazyk>.pdf). */
  pdf?: string;
}) {
  const { t, jazyk } = useT();
  const j = jazyk === "cs" || jazyk === "de" ? jazyk : "sk";
  return (
    <MarketingShell>
      <div className="pomoc-manual print:max-w-none print:p-0">
        <PageHero
          align="left"
          size="md"
          glow
          className="pb-8! md:pb-10!"
          eyebrow={category}
          title={title}
          lead={intro}
          actions={
            /* PDF: tento manuál (vlastné alebo cez tlač) a všetky manuály naraz. */
            <div className="flex flex-wrap gap-2.5 print:hidden">
              {pdf ? (
                <ButtonAnchor
                  href={`/docs/faktero-${pdf}-${j}.pdf`}
                  download
                  className="min-h-10! px-4! text-sm!"
                >
                  <Download aria-hidden="true" className="h-4 w-4" /> {t("Stiahnuť PDF")}
                </ButtonAnchor>
              ) : null}
              <button
                type="button"
                onClick={() => window.print()}
                className="lm-btn-secondary min-h-10! cursor-pointer px-4! text-sm!"
              >
                <Printer aria-hidden="true" className="h-4 w-4" />{" "}
                {pdf ? t("Tlačiť") : t("Tlačiť alebo uložiť ako PDF")}
              </button>
              <ButtonAnchor
                href={`/docs/faktero-manualy-${j}.pdf`}
                download
                variant="secondary"
                className="min-h-10! px-4! text-sm!"
              >
                <Download aria-hidden="true" className="h-4 w-4" /> {t("Všetky manuály (PDF)")}
              </ButtonAnchor>
            </div>
          }
        />

        <div className="lm-container pb-20 md:pb-[120px]">
          <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_240px] lg:gap-14">
            <article className="min-w-0 max-w-[760px]">
              <div className="flex flex-col gap-12 border-t border-lm-border pt-10">
                {sections.map((s) => (
                  <section key={s.id} id={s.id} className="scroll-mt-28">
                    <h2 className="lm-plain text-[24px] leading-tight tracking-[-0.03em] text-lm-strong md:text-[28px]">
                      {s.title}
                    </h2>
                    <Prose className="mt-4">{s.body}</Prose>
                  </section>
                ))}
              </div>
              <Callout tone="neutral" className="mt-14 print:hidden" title={t("Potrebujete ďalšiu pomoc?")}>
                {t("Napíšte nám na")}{" "}
                <a href="mailto:info@faktero.sk" className="text-lm-accent underline underline-offset-2">
                  info@faktero.sk
                </a>{" "}
                {t("alebo sa vráťte do")}{" "}
                <Link to="/pomoc" className="text-lm-accent underline underline-offset-2">
                  {t("centra pomoci")}
                </Link>
                .
              </Callout>
            </article>
            <aside className="hidden lg:block print:hidden">
              <TocNav
                className="sticky top-28 max-h-[calc(100vh-8rem)] overflow-y-auto"
                title={t("Obsah")}
                items={sections.map((s) => ({ id: s.id, label: s.title }))}
              />
            </aside>
          </div>
        </div>
      </div>
    </MarketingShell>
  );
}
