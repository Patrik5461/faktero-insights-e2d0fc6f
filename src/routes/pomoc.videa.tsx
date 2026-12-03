import { createFileRoute } from "@tanstack/react-router";
import { BookOpen, Clock, Mail } from "lucide-react";
import { preloz } from "@/lib/i18n/jazyk";
import { MarketingShell } from "@/components/faktero/MarketingShell";
import { useT } from "@/lib/i18n/useT";
import {
  VIDEO_NAVODY,
  formatDuration,
  videoJsonLd,
  type VideoNavod,
} from "@/lib/faktero/video-navody";
import { ButtonAnchor, CardGrid, CtaBand, PageHero, Section } from "@/components/landing/web";

export const Route = createFileRoute("/pomoc/videa")({
  head: ({ match }) => ({
    meta: [
      { title: preloz(match.context.jazyk, "Video návody — Pomoc — Faktero") },
      {
        name: "description",
        content: preloz(
          match.context.jazyk,
          "Krátke video návody k Fakteru so slovenským komentárom — krok za krokom priamo v aplikácii.",
        ),
      },
      { property: "og:title", content: preloz(match.context.jazyk, "Video návody — Faktero") },
      { property: "og:url", content: "https://www.faktero.sk/pomoc/videa" },
      ...(VIDEO_NAVODY[0] ? [{ property: "og:image", content: VIDEO_NAVODY[0].posterUrl }] : []),
    ],
    links: [{ rel: "canonical", href: "https://www.faktero.sk/pomoc/videa" }],
    scripts: VIDEO_NAVODY.map((v) => ({
      type: "application/ld+json",
      children: JSON.stringify(videoJsonLd(v)),
    })),
  }),
  component: Page,
});

/**
 * Karta videa v štýle webu. Prehrávač je ten istý ako `VideoNavodPlayer`
 * (natívne ovládanie, sťahuje sa až po prehratí), len zabalený do `.lm-card`.
 */
function VideoKarta({ video }: { video: VideoNavod }) {
  const { t } = useT();
  return (
    <li id={video.slug} className="lm-card flex min-w-0 scroll-mt-24 flex-col overflow-hidden rounded-2xl">
      <video
        controls
        preload="none"
        playsInline
        poster={video.posterUrl}
        className="aspect-video w-full bg-black"
        aria-label={t("Video návod: {nazov}", { nazov: t(video.title) })}
      >
        <source src={video.videoUrl} type="video/mp4" />
        {t("Váš prehliadač nevie prehrať video.")}{" "}
        <a href={video.videoUrl}>{t("Stiahnuť video")}</a>.
      </video>
      <div className="flex flex-1 flex-col gap-2.5 p-5 sm:p-6">
        <div className="flex items-start gap-3">
          <h2 className="lm-plain min-w-0 flex-1 text-[17px] leading-snug tracking-[-0.01em] text-lm-strong">
            {t(video.title)}
          </h2>
          <span className="lm-mono inline-flex shrink-0 items-center gap-1 pt-0.5 text-xs text-lm-muted">
            <Clock aria-hidden="true" className="h-3.5 w-3.5" />
            {formatDuration(video.durationSeconds)}
          </span>
        </div>
        <p className="text-sm leading-[1.55] text-lm-muted">{t(video.description)}</p>
        <p className="mt-auto pt-1 text-sm text-lm-muted">
          {t("Podrobný písaný návod nájdete v časti")}{" "}
          <a
            href={video.helpPath}
            className="inline-flex items-center gap-1 font-medium text-lm-accent underline-offset-2 hover:underline"
          >
            <BookOpen aria-hidden="true" className="h-3.5 w-3.5" />
            {t(video.helpLabel)}
          </a>
          .
        </p>
      </div>
    </li>
  );
}

function Page() {
  const { t } = useT();
  return (
    <MarketingShell>
      <PageHero
        breadcrumbs={[{ label: t("Pomoc"), href: "/pomoc" }, { label: t("Video návody") }]}
        eyebrow={t("Pomoc")}
        title={t("Video návody")}
        lead={t(
          "Krátke videá, v ktorých vám krok za krokom ukážeme, ako vo Faktere urobiť bežné veci. Každé má slovenský komentár aj titulky.",
        )}
      />

      <Section padding="none">
        <CardGrid cols={2} as="ul">
          {VIDEO_NAVODY.map((v) => (
            <VideoKarta key={v.slug} video={v} />
          ))}
        </CardGrid>
      </Section>

      <Section padding="tight" className="pb-20 md:pb-[120px]">
        <CtaBand
          title={t("Chýba vám návod?")}
          text={
            <>
              {t("Napíšte nám na")} info@faktero.sk
              {t(", k čomu by sa vám video hodilo. Nové pribúdajú postupne.")}
            </>
          }
          actions={
            <ButtonAnchor href="mailto:info@faktero.sk">
              <Mail aria-hidden="true" className="h-4 w-4" /> info@faktero.sk
            </ButtonAnchor>
          }
        />
      </Section>
    </MarketingShell>
  );
}
