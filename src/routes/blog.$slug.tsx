import { createFileRoute, notFound } from "@tanstack/react-router";
import { ArrowRight, Clock } from "lucide-react";
import {
  ButtonAnchor,
  ButtonLink,
  CardGrid,
  CtaBand,
  LinkCard,
  PageHero,
  TocNav,
} from "@/components/landing/web";
import { ZAVER_CTA } from "@/content/landing";
import { MarketingShell } from "@/components/faktero/MarketingShell";
import { BlogBlock } from "@/components/faktero/MarketingSectionPage";
import { getPost, postsByDate } from "@/lib/faktero/blog-content";
import type { ContentBlock } from "@/lib/faktero/marketing-content";
import { BlogCover } from "@/components/faktero/BlogCover";
import { preloz, type Jazyk, lokalJazyka } from "@/lib/i18n/jazyk";
import { useT } from "@/lib/i18n/useT";
import { kanonicka } from "@/lib/faktero/kanonicka";

export const Route = createFileRoute("/blog/$slug")({
  head: ({ match, params }) => {
    const j = match.context.jazyk;
    const p = getPost(params.slug);
    if (!p) return { meta: [{ title: preloz(j, "Článok — Faktero") }] };
    return {
      links: kanonicka(`/blog/${params.slug}`),
      meta: [
        { title: `${preloz(j, p.title)} — Faktero` },
        { name: "description", content: preloz(j, p.excerpt) },
        { property: "og:type", content: "article" },
        { property: "og:title", content: preloz(j, p.title) },
        { property: "og:description", content: preloz(j, p.excerpt) },
        { property: "article:published_time", content: p.date },
      ],
    };
  },
  loader: ({ params }) => {
    if (!getPost(params.slug)) throw notFound();
  },
  component: ClanokPage,
});

function datum(iso: string, jazyk: Jazyk): string {
  return new Date(iso).toLocaleDateString(lokalJazyka(jazyk), {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

/** Kotva z nadpisu (slovenský text, aby bola rovnaká vo všetkých jazykoch). */
function kotva(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

function nadpisBloku(b: ContentBlock): string | undefined {
  if (b.type === "section") return b.title;
  if (b.type === "bullets") return b.title;
  return undefined;
}

/** Obsah článku sa ukáže až od toľkých nadpisov — krátky článok ho nepotrebuje. */
const OBSAH_OD = 4;

function ClanokPage() {
  const { t, jazyk } = useT();
  const { slug } = Route.useParams();
  const clanok = getPost(slug);
  if (!clanok) return null;
  const dalsie = postsByDate()
    .filter((p) => p.slug !== slug)
    .slice(0, 3);

  const pouzite = new Set<string>();
  const kotvy = clanok.blocks.map((b) => {
    const n = nadpisBloku(b);
    if (!n) return undefined;
    let id = kotva(n) || "cast";
    for (let k = 2; pouzite.has(id); k++) id = `${kotva(n)}-${k}`;
    pouzite.add(id);
    return id;
  });
  const obsah = clanok.blocks.flatMap((b, i) => {
    const n = nadpisBloku(b);
    const id = kotvy[i];
    return n && id ? [{ id, label: t(n) }] : [];
  });
  const sObsahom = obsah.length >= OBSAH_OD;

  return (
    <MarketingShell>
      <PageHero
        align="left"
        size="md"
        containerClassName="max-w-[1040px]"
        breadcrumbs={[{ label: "Blog", href: "/blog" }, { label: t(clanok.title) }]}
        eyebrow={
          <>
            Blog · <time dateTime={clanok.date}>{datum(clanok.date, jazyk)}</time>
          </>
        }
        title={t(clanok.title)}
        lead={t(clanok.excerpt)}
      >
        <p className="lm-mono inline-flex items-center gap-1.5 text-xs text-lm-muted-2">
          <Clock aria-hidden="true" className="h-3.5 w-3.5" />
          {t("{n} min čítania", { n: clanok.minuty })}
        </p>
      </PageHero>

      <div className="lm-container max-w-[1040px] pb-20 md:pb-[120px]">
        <div
          className={
            sObsahom ? "lg:grid lg:grid-cols-[minmax(0,720px)_240px] lg:gap-14" : undefined
          }
        >
          <article className="min-w-0 max-w-[720px]">
            <div className="lm-card overflow-hidden rounded-2xl">
              <BlogCover icon={clanok.ikona} odtien={clanok.odtien} vysoka />
            </div>

            {sObsahom ? (
              <TocNav className="mt-8 lg:hidden" title={t("Obsah")} items={obsah} />
            ) : null}

            <div className="mt-10 flex flex-col gap-10">
              {clanok.blocks.map((b, i) => (
                <div key={i} id={kotvy[i]} className={kotvy[i] ? "scroll-mt-28" : undefined}>
                  <BlogBlock block={b} />
                </div>
              ))}
            </div>
          </article>

          {sObsahom ? (
            <aside className="hidden lg:block">
              <TocNav
                className="sticky top-28 max-h-[calc(100vh-8rem)] overflow-y-auto"
                title={t("Obsah")}
                items={obsah}
              />
            </aside>
          ) : null}
        </div>

        {dalsie.length > 0 && (
          <section
            aria-labelledby="citajte-dalej"
            className="mt-20 border-t border-lm-border pt-12"
          >
            <div className="flex flex-wrap items-end justify-between gap-4">
              <h2
                id="citajte-dalej"
                className="lm-plain text-[24px] leading-tight tracking-[-0.03em] text-lm-strong md:text-[28px]"
              >
                {t("Čítajte ďalej")}
              </h2>
              <ButtonAnchor href="/blog" variant="secondary" className="min-h-10! px-4! text-sm!">
                {t("Ďalšie články")}
              </ButtonAnchor>
            </div>
            <CardGrid cols={3} as="ul" className="mt-6">
              {dalsie.map((p) => (
                <LinkCard
                  key={p.slug}
                  as="li"
                  href={`/blog/${p.slug}`}
                  icon={p.ikona}
                  title={t(p.title)}
                  summary={t(p.excerpt)}
                  cta={t("Čítať článok")}
                >
                  <p className="lm-mono text-xs text-lm-muted-2">
                    <time dateTime={p.date}>{datum(p.date, jazyk)}</time>
                  </p>
                </LinkCard>
              ))}
            </CardGrid>
          </section>
        )}

        <CtaBand
          className="mt-20"
          title={
            <>
              {t(ZAVER_CTA.titleA)} <span className="text-lm-accent">{t(ZAVER_CTA.titleB)}</span>.
            </>
          }
          text={t(ZAVER_CTA.text)}
          actions={
            <>
              <ButtonLink to={ZAVER_CTA.primary.to}>
                {t(ZAVER_CTA.primary.label)} <ArrowRight aria-hidden="true" className="h-4 w-4" />
              </ButtonLink>
              <ButtonAnchor href={ZAVER_CTA.secondary.href} variant="secondary">
                {t(ZAVER_CTA.secondary.label)}
              </ButtonAnchor>
            </>
          }
          bullets={ZAVER_CTA.odrazky.map((x) => t(x))}
        />
      </div>
    </MarketingShell>
  );
}
