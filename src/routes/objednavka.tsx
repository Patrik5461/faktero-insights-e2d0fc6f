import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { MarketingShell } from "@/components/faktero/MarketingShell";
import {
  Check,
  Crown,
  Zap,
  ArrowRight,
  RefreshCw,
  CreditCard,
  Info,
  ShieldCheck,
  Lock,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { LEGAL_COMPANY } from "@/components/faktero/LegalShell";
import { useT } from "@/lib/i18n/useT";
import { preloz } from "@/lib/i18n/jazyk";
import { kanonicka } from "@/lib/faktero/kanonicka";
import { MastercardZnacka } from "@/components/faktero/MastercardZnacka";
import { cn } from "@/lib/utils";
import { Callout, Card, IconBadge, Mono, PageHero, Pill, Section } from "@/components/landing/web";

export const Route = createFileRoute("/objednavka")({
  head: ({ match }) => {
    const j = match.context.jazyk;
    return {
      links: kanonicka("/objednavka"),
      meta: [
        { title: preloz(j, "Objednávka — Faktero") },
        {
          name: "description",
          content: preloz(
            j,
            "Aktivujte si predplatné Faktero. Starter 9 €/mes alebo Premium 19 €/mes. Bezpečná platba cez GoPay.",
          ),
        },
        { property: "og:title", content: preloz(j, "Objednávka Faktero") },
        {
          property: "og:description",
          content: preloz(
            j,
            "Aktivujte si predplatné Faktero. Starter 9 €/mes alebo Premium 19 €/mes. Bezpečná platba cez GoPay.",
          ),
        },
      ],
    };
  },
  component: ObjednavkaPage,
});

const PLANS = [
  {
    slug: "starter",
    name: "Starter",
    price: "9 €",
    priceVat: "11,07 €",
    period: "/ mesiac",
    tagline: "Pre živnostníkov a malé firmy — všetko podstatné bez limitu.",
    features: [
      "eFaktúra zadarmo (Peppol)",
      "Neobmedzené faktúry",
      "2 používatelia + 1 účtovník",
      "1 firma",
      "Opakované faktúry",
      "Bankové párovanie",
      "PDF s QR platbou",
      "Pohoda export",
      "E-mail podpora",
    ],
    featured: false,
    icon: Zap,
  },
  {
    slug: "premium",
    name: "Premium",
    price: "19 €",
    priceVat: "23,37 €",
    period: "/ mesiac",
    tagline: "Pre rastúce tímy bez stropov — API, webhooky a import.",
    features: [
      "eFaktúra zadarmo (Peppol)",
      "Všetko zo Starter",
      "Neobmedzení používatelia",
      "Neobmedzené firmy",
      "API + Webhooky",
      "Prechod z iného systému",
      "Záznam zmien",
      "Prioritná podpora",
    ],
    featured: true,
    icon: Crown,
  },
];

function useAuthSession() {
  const [session, setSession] = useState<{ user?: { id: string } } | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let mounted = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      setSession(data.session ? { user: data.session.user } : null);
      setLoading(false);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, s) => {
      if (!mounted) return;
      setSession(s ? { user: s.user } : null);
    });
    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  return { session, loading };
}

function ObjednavkaPage() {
  const { t } = useT();
  const navigate = useNavigate();
  const { session, loading: authLoading } = useAuthSession();
  const [selectedSlug, setSelectedSlug] = useState<string>("premium");
  const [busy, setBusy] = useState(false);

  const selectedPlan = PLANS.find((p) => p.slug === selectedSlug) ?? PLANS[1];

  function activate() {
    setBusy(true);
    if (session?.user) {
      navigate({ to: "/predplatne", search: { plan: selectedSlug } });
    } else {
      // Kam ísť po registrácii rieši onboarding — bez firmy sa platiť nedá.
      navigate({ to: "/registracia", search: { plan: selectedSlug } });
    }
  }

  return (
    <MarketingShell>
      <PageHero
        eyebrow={t("Objednávka")}
        title={t("Aktivujte si Faktero")}
        lead={t("Vyberte si plán a začnite fakturovať. Platba cez GoPay — bezpečne a okamžite.")}
      />

      <Section padding="none" className="pb-20 md:pb-[120px]" containerClassName="max-w-[900px]">
        {/* Výber plánu — vybraný má gradientový rámik ako zvýraznený plán na úvode */}
        <div className="grid items-stretch gap-4 md:grid-cols-2">
          {PLANS.map((p) => {
            const Icon = p.icon;
            const isSelected = selectedSlug === p.slug;
            return (
              <div
                key={p.slug}
                className={cn(
                  "rounded-3xl p-px transition-shadow",
                  isSelected && "shadow-[0_20px_80px_rgba(67,224,140,0.18)]",
                )}
                style={{
                  background: isSelected
                    ? "linear-gradient(180deg, var(--lm-mint), color-mix(in srgb, var(--lm-mint) 10%, transparent))"
                    : "transparent",
                }}
              >
                <article
                  className={cn(
                    "flex h-full cursor-pointer flex-col gap-[22px] p-7 transition-colors md:p-8",
                    isSelected
                      ? "rounded-[23px] bg-lm-surface-mint"
                      : "lm-card rounded-3xl hover:border-lm-mint/40",
                  )}
                  onClick={() => setSelectedSlug(p.slug)}
                >
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <IconBadge icon={Icon} size="sm" />
                        <h2 className="lm-plain text-xl text-lm-strong">{t(p.name)}</h2>
                      </div>
                      {p.featured && (
                        <Mono className="rounded-full bg-lm-mint/[0.14] px-2.5 py-[5px] text-[11px] uppercase tracking-[0.06em] text-lm-accent">
                          {t("Najobľúbenejšie")}
                        </Mono>
                      )}
                    </div>
                    <p className="mt-2 text-sm text-lm-muted-2">{t(p.tagline)}</p>
                  </div>
                  <div>
                    <div className="flex flex-wrap items-baseline gap-x-2">
                      <Mono className="text-[44px] font-semibold leading-none tracking-[-0.04em] md:text-[52px]">
                        {p.price}
                      </Mono>
                      <span className="text-lm-muted-2">{t(p.period)}</span>
                    </div>
                    <p className="mt-2 text-xs text-lm-muted-2">
                      {t("S DPH 23 %:")}{" "}
                      <Mono className="font-medium text-lm-text">{p.priceVat}</Mono>
                    </p>
                  </div>
                  <ul className="flex flex-col gap-[11px] text-[15px] text-lm-soft">
                    {p.features.map((f) => (
                      <li key={f} className="flex items-start gap-2">
                        <Check aria-hidden="true" className="mt-[3px] h-4 w-4 shrink-0 text-lm-accent" />
                        <span>{t(f)}</span>
                      </li>
                    ))}
                  </ul>
                  {/* mt-auto: tlačidlá oboch kariet stoja na rovnakej výške */}
                  <div className="mt-auto">
                    <button
                      type="button"
                      aria-pressed={isSelected}
                      className={cn("w-full", isSelected ? "lm-btn-primary" : "lm-btn-secondary")}
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedSlug(p.slug);
                      }}
                    >
                      {isSelected ? <Check aria-hidden="true" className="h-4 w-4" /> : null}
                      {t(isSelected ? "Vybraté" : "Vybrať tento plán")}
                    </button>
                  </div>
                </article>
              </div>
            );
          })}
        </div>

        {/* Súhrn objednávky + CTA */}
        <section
          aria-labelledby="suhrn-objednavky"
          className="relative mt-8 overflow-hidden rounded-3xl border border-lm-mint/25 bg-lm-surface-mint p-6 md:p-8"
        >
          <div className="flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
            <div className="min-w-0">
              <h2
                id="suhrn-objednavky"
                className="lm-plain text-xl leading-tight tracking-[-0.02em] text-lm-strong md:text-2xl"
              >
                {t("Vybratý plán:")} {t(selectedPlan.name)}
              </h2>
              <p className="mt-1.5 text-sm text-lm-muted">
                {t("{cena} / mesiac ({sDph} s DPH)", {
                  cena: selectedPlan.price,
                  sDph: selectedPlan.priceVat,
                })}
              </p>
            </div>
            <button
              type="button"
              className="lm-btn-primary w-full disabled:cursor-not-allowed disabled:opacity-60 md:w-auto"
              onClick={activate}
              disabled={busy || authLoading}
            >
              {authLoading ? (
                <RefreshCw aria-hidden="true" className="h-4 w-4 animate-spin" />
              ) : (
                <>
                  {t("Aktivovať plán")} <ArrowRight aria-hidden="true" className="h-4 w-4" />
                </>
              )}
            </button>
          </div>
        </section>

        {/* Opakované platby */}
        <Callout className="mt-6" tone="mint" icon={Info} title={t("Opakované platby")}>
          {t(
            "Predplatné sa automaticky obnovuje každý mesiac. Platba je spracovaná cez GoPay (Visa/Mastercard). Zrušiť môžete kedykoľvek v nastaveniach účtu alebo emailom na",
          )}{" "}
          <a
            href={`mailto:${LEGAL_COMPANY.email}`}
            className="text-lm-accent underline underline-offset-2"
          >
            {LEGAL_COMPANY.email}
          </a>
          .
        </Callout>

        {/* Platobné značky */}
        <div className="mt-8 flex flex-wrap items-center justify-center gap-2">
          <Pill>
            <CreditCard aria-hidden="true" className="h-3.5 w-3.5" /> {t("GoPay")}
          </Pill>
          <Pill>{t("VISA")}</Pill>
          <Pill className="normal-case tracking-normal">
            <MastercardZnacka />
          </Pill>
          <Pill>
            <Lock aria-hidden="true" className="h-3.5 w-3.5" /> {t("3-D Secure")}
          </Pill>
          <Pill tone="mint">
            <ShieldCheck aria-hidden="true" className="h-3.5 w-3.5" /> {t("Údaje karty spracúva GoPay")}
          </Pill>
        </div>

        {/* Právne odkazy */}
        <Card className="mt-8 space-y-2 rounded-2xl p-5 text-sm leading-relaxed text-lm-muted">
          <p>
            <strong className="text-lm-strong">{t("Ceny a DPH:")}</strong>{" "}
            {t("Uvedené ceny sú bez DPH. Prevádzkovateľ je platca DPH; k cene sa uplatňuje sadzba")}{" "}
            <strong className="text-lm-strong">23 %</strong>{" "}
            {t("(Starter 9 € → 11,07 € s DPH; Premium 19 € → 23,37 € s DPH).")}
          </p>
          <p>
            <strong className="text-lm-strong">{t("Automatické obnovenie:")}</strong>{" "}
            {t(
              "Predplatné sa po skončení obdobia automaticky obnovuje, kým ho nezrušíte. Zrušiť môžete kedykoľvek — prístup ostáva do konca zaplateného obdobia.",
            )}
          </p>
          <p>
            {t("Kliknutím na „Aktivovať plán“ potvrdzujete súhlas s")}{" "}
            <Link
              to="/pravne/obchodne-podmienky"
              target="_blank"
              className="text-lm-accent underline underline-offset-2"
            >
              {t("Obchodnými podmienkami")}
            </Link>
            ,{" "}
            <Link
              to="/pravne/opakovane-platby"
              target="_blank"
              className="text-lm-accent underline underline-offset-2"
            >
              {t("podmienkami opakovaných platieb")}
            </Link>{" "}
            {t("a")}{" "}
            <Link
              to="/pravne/gopay-podmienky"
              target="_blank"
              className="text-lm-accent underline underline-offset-2"
            >
              {t("GoPay podmienkami")}
            </Link>
            .
          </p>
        </Card>

        <p className="mt-6 text-center text-sm text-lm-muted">
          {t("Máte otázky?")}{" "}
          <Link to="/kontakt" className="text-lm-accent underline underline-offset-2">
            {t("Kontaktujte nás")}
          </Link>
          .
        </p>
      </Section>
    </MarketingShell>
  );
}
