import { createFileRoute, Link } from "@tanstack/react-router";
import { MarketingShell } from "@/components/faktero/MarketingShell";
import { Calendar, ChevronRight, Clock } from "lucide-react";
import { CardGrid, PageHero, Section } from "@/components/landing/web";
import { postsByDate } from "@/lib/faktero/blog-content";
import { BlogCover } from "@/components/faktero/BlogCover";
import { preloz, lokalJazyka } from "@/lib/i18n/jazyk";
import { useT } from "@/lib/i18n/useT";
import { kanonicka } from "@/lib/faktero/kanonicka";

export const Route = createFileRoute("/blog/")({
  head: ({ match }) => {
    const j = match.context.jazyk;
    return {
      links: kanonicka("/blog"),
      meta: [
        { title: "Blog — Faktero" },
        {
          name: "description",
          content: preloz(
            j,
            "Návody, prípadové štúdie a novinky o fakturácii, eFaktúre 2027 a automatizácii pre slovenské firmy.",
          ),
        },
        { property: "og:title", content: "Faktero Blog" },
        {
          property: "og:description",
          content: preloz(j, "Návody, prípadové štúdie a novinky o fakturácii."),
        },
      ],
    };
  },
  component: BlogPage,
});

function BlogPage() {
  const { t, jazyk } = useT();
  return (
    <MarketingShell>
      <PageHero
        eyebrow="Blog"
        title={t("Návody, novinky a tipy o fakturácii")}
        lead={t(
          "eFaktúra 2027, Pohoda export, REST API a praktické príklady zo života účtovníkov a SaaS firiem.",
        )}
      />
      <Section padding="none" className="pb-20 md:pb-[120px]">
        <CardGrid cols={3} as="ul">
          {postsByDate().map((p) => (
            <li key={p.slug} className="flex min-w-0">
              <Link
                to="/blog/$slug"
                params={{ slug: p.slug }}
                className="lm-card group flex w-full flex-col overflow-hidden rounded-2xl transition-[border-color,transform] duration-150 hover:-translate-y-0.5 hover:border-lm-mint/40 motion-reduce:transition-none motion-reduce:hover:translate-y-0"
              >
                <BlogCover icon={p.ikona} odtien={p.odtien} />
                <div className="flex flex-1 flex-col gap-3 p-6">
                  <div className="lm-mono flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-lm-muted-2">
                    <span className="inline-flex items-center gap-1.5">
                      <Calendar aria-hidden="true" className="h-3.5 w-3.5" />
                      <time dateTime={p.date}>
                        {new Date(p.date).toLocaleDateString(lokalJazyka(jazyk), {
                          day: "numeric",
                          month: "long",
                          year: "numeric",
                        })}
                      </time>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <Clock aria-hidden="true" className="h-3.5 w-3.5" />
                      {t("{n} min čítania", { n: p.minuty })}
                    </span>
                  </div>
                  <h2 className="lm-plain text-[18px] leading-snug tracking-[-0.015em] text-lm-strong">
                    {t(p.title)}
                  </h2>
                  <p className="text-sm leading-[1.6] text-lm-muted">{t(p.excerpt)}</p>
                  <span className="mt-auto inline-flex items-center gap-1 pt-2 text-sm font-medium text-lm-accent">
                    {t("Čítať článok")}
                    <ChevronRight
                      aria-hidden="true"
                      className="h-4 w-4 transition-transform group-hover:translate-x-0.5"
                    />
                  </span>
                </div>
              </Link>
            </li>
          ))}
        </CardGrid>
      </Section>
    </MarketingShell>
  );
}
