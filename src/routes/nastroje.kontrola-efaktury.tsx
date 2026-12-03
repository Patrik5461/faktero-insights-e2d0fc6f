import { createFileRoute } from "@tanstack/react-router";
import { ArrowRight, CheckCircle2, FileCheck2, ShieldCheck } from "lucide-react";
import { MarketingShell } from "@/components/faktero/MarketingShell";
import { ButtonLink, CtaBand, PageHero, Section, SectionHeading } from "@/components/landing/web";
import { KontrolaEfaktury } from "@/components/faktero/KontrolaEfaktury";
import { MAX_VELKOST_VEREJNA } from "@/lib/faktero/efaktura/kontrola";
import { preloz, type Jazyk } from "@/lib/i18n/jazyk";
import { useT } from "@/lib/i18n/useT";

const URL_STRANKY = "https://www.faktero.sk/nastroje/kontrola-efaktury";

/*
  Verejný nástroj bez prihlásenia. Kontrola beží celá v prehliadači — server
  súbor nikdy nedostane, preto netreba captchu ani limity požiadaviek.
*/
export const Route = createFileRoute("/nastroje/kontrola-efaktury")({
  head: ({ match }) => {
    const j = (match.context.jazyk ?? "sk") as Jazyk;
    const titulok = preloz(
      j,
      "Kontrola e-faktúry zadarmo — validátor UBL a Peppol BIS 3.0 | Faktero",
    );
    const popis = preloz(
      j,
      "Overte XML e-faktúry pred odoslaním: povinné údaje, výpočty súm a DPH podľa EN 16931, pravidlá Peppol BIS 3.0 a slovenskej eFaktúry 2027. Zadarmo, bez registrácie, súbor neopustí váš prehliadač.",
    );
    return {
      meta: [
        { title: titulok },
        { name: "description", content: popis },
        { property: "og:title", content: titulok },
        { property: "og:description", content: popis },
        { property: "og:url", content: URL_STRANKY },
        { property: "og:type", content: "website" },
      ],
      links: [{ rel: "canonical", href: URL_STRANKY }],
      scripts: [
        {
          type: "application/ld+json",
          children: JSON.stringify({
            "@context": "https://schema.org",
            "@type": "WebApplication",
            name: preloz(j, "Kontrola e-faktúry"),
            url: URL_STRANKY,
            applicationCategory: "BusinessApplication",
            operatingSystem: "Web",
            inLanguage: j,
            description: popis,
            offers: { "@type": "Offer", price: "0", priceCurrency: "EUR" },
            provider: { "@type": "Organization", name: "Faktero", url: "https://www.faktero.sk" },
          }),
        },
      ],
    };
  },
  component: KontrolaEfakturyVerejna,
});

/*
  `KontrolaEfaktury` zdieľa aj aplikácia (/efaktura/kontrola), preto sa nemení.
  Farby preberá cez most tokenov v `.lm-web`; tvar (pretiahnutie súboru ako
  výrazná karta, tlačidlá ako pilulky, zaoblenie výsledkov) mu tu dodávajú
  triedy na obale cez odvodené selektory.
*/
const OBAL_KONTROLY = [
  // oblasť na pretiahnutie súboru
  "[&_.border-dashed]:rounded-[20px] [&_.border-dashed]:border-lm-mint/35 [&_.border-dashed]:bg-lm-surface-mint",
  "[&_.border-dashed]:px-5 [&_.border-dashed]:py-10 sm:[&_.border-dashed]:py-14",
  "[&_.border-dashed>svg]:h-12 [&_.border-dashed>svg]:w-12 [&_.border-dashed>svg]:text-lm-accent",
  "[&_.border-dashed>p:first-of-type]:text-lg [&_.border-dashed>p:first-of-type]:text-lm-strong",
  // tlačidlá v štýle webu
  "[&_.border-dashed_button]:min-h-[44px] [&_.border-dashed_button]:rounded-full [&_.border-dashed_button]:px-6",
  "[&_.border-dashed_button]:focus-visible:outline-2 [&_.border-dashed_button]:focus-visible:outline-offset-2 [&_.border-dashed_button]:focus-visible:outline-lm-accent",
  "[&>div>div>button]:min-h-[44px] [&>div>div>button]:rounded-full [&>div>div>button]:px-6",
  // vložený text, výsledky a nálezy
  "[&_textarea]:rounded-xl [&_textarea]:border-lm-border-strong [&_textarea]:bg-lm-surface",
  "[&_section]:space-y-4 [&_section_.rounded-xl]:rounded-2xl [&_section_dl]:p-5",
  "[&_[role=tablist]_button]:rounded-full",
].join(" ");

function KontrolaEfakturyVerejna() {
  const { t } = useT();
  const kontroly = [
    "Dobre formovaný XML a správny koreň — UBL 2.1 Invoice alebo CreditNote.",
    "Povinné údaje podľa EN 16931: číslo, dátum, typ dokladu, mena, predávajúci, kupujúci, riadky a sumy.",
    "Výpočty: súčet riadkov, suma bez DPH a s DPH, suma na úhradu a rozpis DPH podľa kategórií (S, Z, E, AE, K, G, O).",
    "Pravidlá Peppol BIS Billing 3.0: elektronická adresa so schémou, formát dátumov, kódy mien, krajín a merných jednotiek.",
    "Slovenská eFaktúra: adresa 0245 s DIČ, tvar IČ DPH a IČO, sadzby DPH a pôvodná faktúra pri dobropise.",
  ];
  return (
    <MarketingShell>
      <PageHero
        icon={FileCheck2}
        title={t("Kontrola e-faktúry")}
        lead={t(
          "Od 1. 1. 2027 posielajú slovenskí platitelia DPH faktúry ako XML cez sieť Peppol. Nahrajte svoj súbor a zistite, či prejde — s vysvetlením každej chyby a odkazom na pravidlo.",
        )}
        className="pb-8 md:pb-12"
      >
        <p className="lm-mono mt-1 inline-flex items-center gap-2 text-xs text-lm-muted">
          <ShieldCheck aria-hidden="true" className="h-4 w-4 shrink-0 text-lm-accent" />
          {t("Zadarmo a bez registrácie. Súbor sa nikam neodosiela ani neukladá.")}
        </p>
      </PageHero>

      <Section padding="none" className="pb-16 md:pb-20" containerClassName="max-w-[880px]">
        <div className={OBAL_KONTROLY}>
          <KontrolaEfaktury maxVelkost={MAX_VELKOST_VEREJNA} />
        </div>
      </Section>

      <Section padding="none" className="pb-16 md:pb-20" containerClassName="max-w-[880px]">
        <SectionHeading
          align="left"
          title={t("Čo kontrolujeme")}
          titleClassName="text-[28px]! md:text-[36px]!"
        />
        <ul className="mt-8 grid gap-2.5">
          {kontroly.map((x) => (
            <li
              key={x}
              className="lm-card flex gap-3 rounded-xl px-4 py-3.5 text-[15px] leading-snug text-lm-soft"
            >
              <CheckCircle2 aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-lm-accent" />
              <span>{t(x)}</span>
            </li>
          ))}
        </ul>
      </Section>

      <Section padding="none" className="pb-20 md:pb-[120px]" containerClassName="max-w-[880px]">
        <CtaBand
          title={t("Nechcete XML riešiť vôbec?")}
          text={t(
            "Faktero vystaví eFaktúru správne samo, odošle ju cez Peppol a prijaté faktúry vám zaeviduje. Kontrola e-faktúry je v aplikácii k dispozícii aj pre väčšie súbory.",
          )}
          actions={
            <ButtonLink to="/registracia">
              {t("Vyskúšať 30 dní zadarmo")} <ArrowRight aria-hidden="true" className="h-4 w-4" />
            </ButtonLink>
          }
        />
      </Section>
    </MarketingShell>
  );
}
