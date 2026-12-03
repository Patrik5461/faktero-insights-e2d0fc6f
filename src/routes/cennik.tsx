import type * as React from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Check, ArrowRight, FileText, Car, RefreshCw, ShieldCheck, Mail, Lock } from "lucide-react";
import { MarketingShell } from "@/components/faktero/MarketingShell";
import { useT } from "@/lib/i18n/useT";
import { cn } from "@/lib/utils";
import {
  ButtonLink,
  Card,
  FaqList,
  IconBadge,
  Mono,
  PageHero,
  Pill,
  Section,
} from "@/components/landing/web";
import { preloz } from "@/lib/i18n/jazyk";
import { kanonicka } from "@/lib/faktero/kanonicka";

const INVOICING_PLANS = [
  {
    name: "Starter",
    price: "9 €",
    period: "/ mesiac",
    tagline: "Pre živnostníkov a malé firmy — všetko podstatné bez limitu.",
    features: [
      "eFaktúra zadarmo (Peppol)",
      "Neobmedzené faktúry",
      "2 používatelia + 1 účtovník (čítanie/export)",
      "1 firma",
      "Opakované faktúry",
      "Bankové párovanie",
      "PDF s QR platbou",
      "Pohoda export",
      "E-mail podpora",
    ],
    featured: false,
  },
  {
    name: "Premium",
    price: "19 €",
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
  },
  {
    name: "Enterprise",
    price: "Individuálne",
    period: "",
    tagline: "Pre väčšie firmy s vlastným onboardingom a SLA.",
    features: [
      "eFaktúra zadarmo (Peppol)",
      "Všetko z Premium",
      "SLA zmluva",
      "Vlastný kontaktný človek",
      "Vlastný onboarding",
    ],
    featured: false,
  },
];

const LOGBOOK_PLANS = [
  {
    name: "Kniha jázd Mini",
    price: "5 €",
    period: "/ mesiac",
    tagline: "Pre živnostníkov s jedným či dvoma vozidlami.",
    features: [
      "Do 2 vozidiel",
      "Manuálne aj GPS jazdy",
      "Mesačné prehľady a exporty",
      "PDF kniha jázd",
      "E-mail podpora",
    ],
    featured: false,
  },
  {
    name: "Kniha jázd Pro",
    price: "9 €",
    period: "/ mesiac",
    tagline: "Pre firmy s flotilou a GPS integráciami.",
    features: [
      "Neobmedzený počet vozidiel",
      "Commander GPS integrácia",
      "Tesla Fleet API",
      "Automatické importy jázd",
      "Pokročilé reporty",
      "Prioritná podpora",
    ],
    featured: true,
  },
];

const FAQ = [
  {
    q: "Koľko stojí odoslanie eFaktúry?",
    a: "Nič extra — eFaktúra cez Peppol je zahrnutá v cene každého plánu Faktero a nikdy si za odoslanú faktúru nepripočítame poplatok. Odosielanie cez Peppol beží naostro od októbra 2026, pred povinnosťou od 1.1.2027.",
  },
  {
    q: "Je naozaj 30 dní zdarma bez karty?",
    a: "Áno. Začnete bez platobnej karty a po skúšobnej dobe sa rozhodnete, či si vyberiete platený plán.",
  },
  {
    q: "Môžem kedykoľvek zmeniť plán?",
    a: "Áno, plán meníte v sekcii Predplatné. Zmena sa prejaví od najbližšieho zúčtovacieho obdobia — rozdiel za rozbehnutý mesiac nedoúčtovávame.",
  },
  {
    q: "Môžem mať fakturáciu aj knihu jázd súčasne?",
    a: "Áno — sú to dva samostatné produkty, ale viete ich kombinovať v jednom účte.",
  },
  { q: "Sú platby bezpečné?", a: "Áno, platby spracúva GoPay. Faktero nevidí údaje vašej karty." },
];

export const Route = createFileRoute("/cennik")({
  head: ({ match }) => {
    const j = match.context.jazyk;
    return {
      links: kanonicka("/cennik"),
      meta: [
        { title: preloz(j, "Cenník — Faktero") },
        {
          name: "description",
          content: preloz(
            j,
            "Fakturačný systém od 9 €/mes a Kniha jázd od 5 €/mes. 30 dní zdarma bez karty.",
          ),
        },
        { property: "og:title", content: preloz(j, "Cenník Faktero") },
        {
          property: "og:description",
          content: preloz(
            j,
            "Dva samostatné produkty: Fakturačný systém a Kniha jázd. Vyberte si jeden alebo oba.",
          ),
        },
      ],
    };
  },
  component: CennikPage,
});

type Plan = (typeof INVOICING_PLANS)[number];

/** Karta plánu — rovnaký vzhľad ako sekcia Cenník na úvodnej stránke. */
function KartaPlanu({ p, naVyziadanie }: { p: Plan; naVyziadanie?: boolean }) {
  const { t } = useT();
  const nazovId = `plan-${p.name.toLowerCase().replace(/\s+/g, "-")}`;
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
              {t("Najobľúbenejšie")}
            </Mono>
          )}
        </div>
        <p className="mt-1.5 text-sm text-lm-muted-2">{t(p.tagline)}</p>
      </div>
      <div>
        <div className="flex flex-wrap items-baseline gap-x-2">
          {jeSuma ? (
            <Mono className="text-[48px] font-semibold leading-none tracking-[-0.04em] md:text-[56px]">
              {t(p.price)}
            </Mono>
          ) : (
            <span className="text-[36px] font-semibold leading-none tracking-[-0.04em] md:text-[44px]">
              {t(p.price)}
            </span>
          )}
          {p.period && <span className="text-lm-muted-2">{t(p.period)}</span>}
        </div>
        {jeSuma ? (
          <p className="mt-2 text-xs text-lm-muted-2">
            {t("Ceny sú uvedené bez DPH. S DPH 23 %:")}{" "}
            <Mono className="font-medium text-lm-text">
              {(parseFloat(p.price.replace(/[^\d.]/g, "")) * 1.23).toFixed(2).replace(".", ",")} €
            </Mono>
          </p>
        ) : (
          <p className="mt-2 text-xs text-lm-muted-2">{t("Cena podľa rozsahu, bez DPH.")}</p>
        )}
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
        to={naVyziadanie ? "/kontakt" : "/registracia"}
        variant={p.featured ? "primary" : "secondary"}
        className="w-full"
      >
        {t(naVyziadanie ? "Napíšte nám" : "Vyskúšať zdarma")}{" "}
        <ArrowRight aria-hidden="true" className="h-4 w-4" />
      </ButtonLink>
    </article>
  );
}

/** Premium s gradientovým rámikom ako na úvode, ostatné plány ako obyčajné karty. */
function MriezkaPlanov({ plany, naVyziadanie }: { plany: Plan[]; naVyziadanie?: boolean }) {
  return (
    <div
      className={cn(
        "grid items-stretch gap-4 [grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr))]",
        plany.length === 2 && "mx-auto max-w-[820px]",
      )}
    >
      {plany.map((p) =>
        p.featured ? (
          <div
            key={p.name}
            className="relative rounded-3xl p-px shadow-[0_20px_80px_rgba(67,224,140,0.18)]"
            style={{
              background:
                "linear-gradient(180deg, var(--lm-mint), color-mix(in srgb, var(--lm-mint) 10%, transparent))",
            }}
          >
            <KartaPlanu p={p} naVyziadanie={naVyziadanie} />
          </div>
        ) : (
          <KartaPlanu key={p.name} p={p} naVyziadanie={naVyziadanie} />
        ),
      )}
    </div>
  );
}

function HlavickaProduktu({
  icon,
  title,
  children,
}: {
  icon: typeof FileText;
  title: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="mb-10 flex flex-col items-center gap-4 text-center">
      <IconBadge icon={icon} size="lg" />
      <h2 className="lm-h2 lm-grad max-w-[760px] text-balance">{title}</h2>
      <div className="max-w-[640px] text-base text-lm-muted md:text-lg">{children}</div>
    </div>
  );
}

function CennikPage() {
  const { t } = useT();
  return (
    <MarketingShell>
      <PageHero
        eyebrow={t("Cenník")}
        title={t("Dva produkty. Jeden účet.")}
        lead={t(
          "Vyberte si Fakturačný systém, Knihu jázd alebo oboje. 30 dní zdarma bez platobnej karty.",
        )}
      />

      <Section padding="none" className="pb-16 md:pb-24">
        <Card className="rounded-3xl p-6 md:p-8">
          <div className="flex flex-col gap-8 md:flex-row md:items-start md:justify-between">
            <div className="flex-1 space-y-4">
              <Pill tone="amber">
                <RefreshCw aria-hidden="true" className="h-3.5 w-3.5" />
                {t("Opakované platby — automatické obnovovanie")}
              </Pill>
              <p className="max-w-2xl text-base leading-relaxed text-lm-soft md:text-lg">
                {t(
                  "Predplatné Faktero sa automaticky obnovuje každý mesiac. Platba je strhnutá z vašej platobnej karty cez bezpečnú bránu GoPay (Visa / Mastercard / 3D Secure).",
                )}
              </p>
              <ul className="space-y-2 text-[15px] text-lm-muted">
                <li className="flex items-start gap-2">
                  <ShieldCheck aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-lm-accent" />
                  <span>
                    {t(
                      "Zrušiť môžete kedykoľvek — bez poplatkov, okamžite v nastaveniach vášho účtu",
                    )}
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <Mail aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-lm-accent" />
                  <span>{t("Pred každou obnovou vám pošleme emailové upozornenie")}</span>
                </li>
                <li className="flex items-start gap-2">
                  <Lock aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-lm-accent" />
                  <span>{t("Plná kontrola nad predplatným kedykoľvek")}</span>
                </li>
              </ul>
              <ButtonLink to="/pravne/opakovane-platby" variant="secondary">
                {t("Podmienky opakovaných platieb")}{" "}
                <ArrowRight aria-hidden="true" className="h-4 w-4" />
              </ButtonLink>
            </div>
            <div className="flex flex-col items-start gap-3 md:items-end md:pt-2">
              <div className="flex flex-wrap items-center gap-2 md:justify-end">
                <Pill>{t("GoPay")}</Pill>
                <Pill>{t("VISA")}</Pill>
                <Pill>{t("Mastercard")}</Pill>
                <Pill tone="mint">
                  <ShieldCheck aria-hidden="true" className="h-3.5 w-3.5" /> {t("3D Secure")}
                </Pill>
              </div>
              <p className="text-xs text-lm-muted-2">
                {t("Bezpečné platby cez certifikovanú platobnú bránu.")}
              </p>
            </div>
          </div>
        </Card>
      </Section>

      <Section padding="none" className="pb-16 md:pb-24">
        <HlavickaProduktu icon={FileText} title={t("Fakturačný systém")}>
          <p>{t("Faktúry, eFaktúra, API, bankové párovanie, sklad.")}</p>
        </HlavickaProduktu>
        <MriezkaPlanov plany={INVOICING_PLANS} />
      </Section>

      <Section padding="none" className="pb-16 md:pb-24">
        <HlavickaProduktu icon={Car} title={t("Kniha jázd")}>
          <p>{t("Jazdy, vozidlá, Commander GPS a Tesla Fleet API.")}</p>
          {/* V aplikácii sa tieto plány aktivujú na vyžiadanie, nie samoobslužne.
              Kým to platí, musí to byť vidieť aj tu — inak si človek vyberie plán
              a zistí to až po registrácii. */}
          <p className="mt-2 text-sm text-lm-muted-2">
            {t("Tieto plány zatiaľ aktivujeme na vyžiadanie — napíšte nám a zapneme vám ich.")}
          </p>
        </HlavickaProduktu>
        <MriezkaPlanov plany={LOGBOOK_PLANS} naVyziadanie />
      </Section>

      <Section padding="none" className="pb-20 md:pb-[120px]" containerClassName="max-w-[820px]">
        <h2 className="lm-h2 lm-grad mb-8 text-center">{t("Časté otázky")}</h2>
        <FaqList items={FAQ.map((f) => ({ q: t(f.q), a: t(f.a) }))} />
        <Card className="mt-8 space-y-2 rounded-2xl p-5 text-sm leading-relaxed text-lm-muted">
          <p>
            <strong className="text-lm-strong">{t("Ceny a DPH:")}</strong>{" "}
            {t(
              "Všetky ceny sú uvedené bez DPH. Platná sadzba DPH v SR je 23 %. Predplatné sa účtuje mesačne a automaticky sa obnovuje, kým ho nezrušíte v sekcii Predplatné.",
            )}
          </p>
          <p>
            <strong className="text-lm-strong">{t("Platba:")}</strong>{" "}
            {t(
              "Bezpečne cez GoPay — platobnou kartou (Visa, Mastercard) alebo okamžitým bankovým prevodom. Údaje karty spracúva výhradne GoPay.",
            )}
          </p>
          <p>
            {t("Podrobnosti:")}{" "}
            <a href="/pravne/obchodne-podmienky" className="text-lm-accent underline underline-offset-2">
              {t("Obchodné podmienky")}
            </a>{" "}
            ·{" "}
            <a href="/pravne/gopay-podmienky" className="text-lm-accent underline underline-offset-2">
              {t("GoPay podmienky")}
            </a>
            .
          </p>
        </Card>
      </Section>
    </MarketingShell>
  );
}
