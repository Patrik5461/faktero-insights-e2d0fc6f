import { createFileRoute, Link } from "@tanstack/react-router";
import { AlertTriangle, Download, MapPin, RefreshCw, ShieldCheck, Smartphone } from "lucide-react";
import { MarketingShell } from "@/components/faktero/MarketingShell";
import {
  ButtonAnchor,
  Callout,
  Card,
  CardGrid,
  IconBadge,
  PageHero,
  Section,
} from "@/components/landing/web";
import {
  ANDROID_FAKTERO,
  ANDROID_KNIHA_JAZD,
  GOOGLE_PLAY_FAKTERO,
  GOOGLE_PLAY_ODZNAK,
  GOOGLE_PLAY_KNIHA_JAZD,
  ANDROID_PODPIS_SHA256,
  type AndroidApk,
} from "@/lib/faktero/obchody";
import { useT } from "@/lib/i18n/useT";
import { preloz } from "@/lib/i18n/jazyk";

/*
  Android zatiaľ nie je v Google Play, tak sa appka sťahuje odtiaľto ako APK.
  Inštalácia mimo obchodu chce jedno povolenie navyše — bez návodu by človek
  pri hláške „Z bezpečnostných dôvodov…“ skončil, preto je návod hneď pod
  tlačidlom.
*/
export const Route = createFileRoute("/android")({
  head: ({ match }) => {
    const j = match.context.jazyk;
    return {
      meta: [
        { title: preloz(j, "Faktero pre Android — Google Play") },
        {
          name: "description",
          content: preloz(
            j,
            "Faktero aj Kniha jázd pre Android sú v Google Play. Pre telefóny bez Google Play je tu aj priame stiahnutie (APK).",
          ),
        },
        { property: "og:title", content: preloz(j, "Faktero pre Android") },
        { property: "og:url", content: "https://www.faktero.sk/android" },
      ],
      links: [{ rel: "canonical", href: "https://www.faktero.sk/android" }],
    };
  },
  component: AndroidPage,
});

function Appka({
  a,
  ikona,
  popis,
  googlePlay,
}: {
  a: AndroidApk;
  ikona: string;
  popis: string;
  /** Appka už je v Google Play — hlavné tlačidlo vedie do obchodu, APK ostáva ako záloha. */
  googlePlay?: string;
}) {
  const { t } = useT();
  return (
    <Card className="flex min-w-0 flex-col gap-4 rounded-2xl p-6">
      <div className="flex items-center gap-4">
        <img src={ikona} alt="" className="h-14 w-14 shrink-0 rounded-[22%]" />
        <div className="min-w-0">
          <h2 className="lm-plain text-lg leading-snug tracking-[-0.01em] text-lm-strong">{t(a.nazov)}</h2>
          <div className="lm-mono mt-0.5 text-xs text-lm-muted-2">
            {t("Verzia {verzia} · {mb} MB · Android 7 a novší", { verzia: a.verzia, mb: a.mb })}
          </div>
        </div>
      </div>
      <p className="flex-1 text-sm leading-[1.6] text-lm-muted">{popis}</p>
      {googlePlay ? (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          {/* Oficiálny odznak obchodu ako na úvode (obrázok sa podľa pravidiel nemení). */}
          <a
            href={googlePlay}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={t("Stiahnuť {nazov} v Google Play", { nazov: t(a.nazov) })}
            className="inline-block rounded-lg transition hover:opacity-90"
          >
            <img src={GOOGLE_PLAY_ODZNAK} alt={t("Get it on Google Play")} className="h-10 w-auto" />
          </a>
          <a
            href={a.url}
            download={a.subor}
            className="text-[13px] text-lm-muted underline underline-offset-2 hover:text-lm-text"
          >
            {t("alebo stiahnuť APK priamo")}
          </a>
        </div>
      ) : (
        <ButtonAnchor href={a.url} download={a.subor} className="self-start">
          <Download aria-hidden="true" className="h-4 w-4" /> {t("Stiahnuť {nazov} (APK)", { nazov: t(a.nazov) })}
        </ButtonAnchor>
      )}
      <div className="lm-mono break-all text-[11px] leading-relaxed text-lm-muted-2">
        {t("SHA-256:")} {a.sha256}
      </div>
    </Card>
  );
}

function AndroidPage() {
  const { t } = useT();
  const kroky: React.ReactNode[] = [
    <>
      {t("Otvorte túto stránku")} <strong>{t("v telefóne")}</strong>{" "}
      {t(
        "a ťuknite na Stiahnuť. Chrome sa môže opýtať, či súbor naozaj chcete stiahnuť — potvrďte",
      )}{" "}
      <em>{t("Stiahnuť aj tak")}</em>.
    </>,
    <>
      {t("Po stiahnutí ťuknite na")} <em>{t("Otvoriť")}</em>{" "}
      {t("(alebo na súbor v Stiahnutých súboroch).")}
    </>,
    <>
      {t(
        "Pri prvej inštalácii mimo Google Play telefón napíše, že inštalácia z tohto zdroja nie je povolená. Ťuknite na",
      )}{" "}
      <em>{t("Nastavenia")}</em>
      {t(", zapnite")} <em>{t("Povoliť z tohto zdroja")}</em> {t("a vráťte sa späť.")}
    </>,
    <>
      {t("Ťuknite na")} <em>{t("Inštalovať")}</em>
      {t(". Ak sa objaví Play Protect, zvoľte")} <em>{t("Napriek tomu inštalovať")}</em>{" "}
      {t("— appku Google zatiaľ nepozná, lebo nie je v obchode.")}
    </>,
    <>{t("Otvorte appku a prihláste sa rovnakým e-mailom a heslom ako na webe.")}</>,
  ];
  return (
    <MarketingShell>
      <PageHero
        eyebrow={t("Android")}
        icon={Smartphone}
        title={t("Faktero pre Android")}
        lead={t(
          "Faktero aj Kniha jázd sú v Google Play. Prihlásite sa rovnakým účtom ako na webe. Priame stiahnutie (APK) je len pre telefóny bez Google Play.",
        )}
      />

      <Section padding="none" className="pb-20 md:pb-[120px]" containerClassName="max-w-[960px]">
        <Callout tone="amber" icon={AlertTriangle} title={t("Máte Faktero nainštalované z tejto stránky (APK)?")}>
          {t(
            "Aktualizácie z Google Play mu neprídu — appka z obchodu je podpísaná iným kľúčom. Počkajte, kým appka odošle všetky doklady (nič nečaká vo fronte), odinštalujte ju a nainštalujte Faktero z Google Play. Údaje sú na serveri, len sa znova prihlásite.",
          )}
        </Callout>

        <CardGrid cols={2} className="mt-8">
          <Appka
            a={ANDROID_FAKTERO}
            googlePlay={GOOGLE_PLAY_FAKTERO}
            ikona="/faktero-icon-168.png"
            popis={t(
              "Faktúry, skenovanie bločkov a dokladov aj bez signálu, banka a automatická kniha jázd.",
            )}
          />
          <Appka
            a={ANDROID_KNIHA_JAZD}
            googlePlay={GOOGLE_PLAY_KNIHA_JAZD}
            ikona="/kniha-jazd-icon-168.png"
            popis={t(
              "Samostatná appka len na jazdy — pre vodičov, ktorí s faktúrami nerobia. Jazdu rozpozná a zapíše sama.",
            )}
          />
        </CardGrid>

        <Card className="mt-12 rounded-2xl p-4 sm:p-6 md:p-8">
          <h2
            id="instalacia-apk"
            className="lm-plain text-[22px] leading-tight tracking-[-0.025em] text-lm-strong md:text-[26px]"
          >
            {t("Inštalácia APK (len bez Google Play)")}
          </h2>
          {/* Výrazné tlačidlá priamo pri návode — kto sem došiel, appku z obchodu mať nemôže. */}
          <div className="mt-5 flex flex-wrap gap-3">
            {[ANDROID_FAKTERO, ANDROID_KNIHA_JAZD].map((a) => (
              <ButtonAnchor key={a.subor} href={a.url} download={a.subor}>
                <Download aria-hidden="true" className="h-4 w-4" />
                {t("Stiahnuť {nazov} (APK)", { nazov: t(a.nazov) })}
              </ButtonAnchor>
            ))}
          </div>
          <ol className="mt-7 flex flex-col gap-3">
            {kroky.map((k, i) => (
              <li key={i} className="flex gap-3 rounded-xl border border-lm-border bg-lm-ink/[0.02] p-3 sm:gap-4 sm:p-4">
                <span
                  aria-hidden="true"
                  className="lm-mono grid h-8 w-8 shrink-0 place-items-center rounded-full border border-lm-mint/35 bg-lm-mint/[0.12] text-sm font-medium text-lm-accent"
                >
                  {i + 1}
                </span>
                <div className="min-w-0 self-center text-[15px] leading-relaxed text-lm-soft [&_em]:not-italic [&_em]:font-medium [&_em]:text-lm-text [&_strong]:text-lm-text">
                  <span className="sr-only">{i + 1}. </span>
                  {k}
                </div>
              </li>
            ))}
          </ol>
          <Callout tone="neutral" icon={MapPin} className="mt-5">
            {t("Kniha jázd potrebuje polohu")} <strong className="text-lm-text">{t("„Povoliť vždy“")}</strong>{" "}
            {t(
              "a na telefónoch Xiaomi, Samsung či Huawei aj vypnuté šetrenie batérie pre appku — inak systém meranie na pozadí zastaví. Appka vás k tomu po spustení navedie.",
            )}
          </Callout>
        </Card>

        <CardGrid cols={2} className="mt-6">
          <Card className="flex min-w-0 flex-col gap-3 rounded-2xl p-6">
            <div className="flex items-center gap-3">
              <IconBadge icon={ShieldCheck} size="sm" />
              <h2 className="lm-plain text-[17px] leading-snug tracking-[-0.01em] text-lm-strong">
                {t("Je to bezpečné?")}
              </h2>
            </div>
            <p className="text-sm leading-[1.6] text-lm-muted">
              {t(
                "APK je podpísané certifikátom Tobify s. r. o. Každá ďalšia verzia musí mať ten istý podpis, inak ju telefón odmietne nainštalovať cez starú. Odtlačok certifikátu:",
              )}
            </p>
            <div className="lm-mono break-all rounded-lg border border-lm-border bg-lm-ink/[0.03] px-3 py-2 text-[11px] leading-relaxed text-lm-muted">
              {ANDROID_PODPIS_SHA256}
            </div>
          </Card>
          <Card className="flex min-w-0 flex-col gap-3 rounded-2xl p-6">
            <div className="flex items-center gap-3">
              <IconBadge icon={RefreshCw} size="sm" />
              <h2 className="lm-plain text-[17px] leading-snug tracking-[-0.01em] text-lm-strong">
                {t("Aktualizácie")}
              </h2>
            </div>
            <p className="text-sm leading-[1.6] text-lm-muted">
              {t(
                "Appka sa sama neaktualizuje. Keď je tu novšia verzia, Faktero to po spustení ukáže a pošle vás sem — stiahnite ju a nainštalujte cez pôvodnú, údaje ostanú.",
              )}
            </p>
            <p className="text-sm leading-[1.6] text-lm-muted">
              {t("Máte iPhone? Appky sú v")}{" "}
              <Link to="/pomoc/apka" className="text-lm-accent underline underline-offset-2 hover:text-lm-text">
                {t("App Store")}
              </Link>
              .
            </p>
          </Card>
        </CardGrid>
      </Section>
    </MarketingShell>
  );
}
