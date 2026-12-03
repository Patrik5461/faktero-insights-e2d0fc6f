import { createFileRoute } from "@tanstack/react-router";
import {
  Cookie,
  CreditCard,
  FileLock2,
  FileText,
  MessageSquareWarning,
  Repeat,
  ShieldCheck,
  Zap,
} from "lucide-react";
import { MarketingShell } from "@/components/faktero/MarketingShell";
import { useT } from "@/lib/i18n/useT";
import { preloz } from "@/lib/i18n/jazyk";
import { kanonicka } from "@/lib/faktero/kanonicka";
import { CardGrid, LinkCard, PageHero, Section } from "@/components/landing/web";

export const Route = createFileRoute("/pravne/")({
  head: ({ match }) => ({
    links: kanonicka("/pravne"),
    meta: [
      { title: preloz(match.context.jazyk, "Právne dokumenty — Faktero") },
      {
        name: "description",
        content: preloz(
          match.context.jazyk,
          "Obchodné podmienky, GDPR, reklamačný poriadok, GoPay podmienky a cookies pre službu Faktero.",
        ),
      },
    ],
  }),
  component: Page,
});

const ITEMS = [
  {
    to: "/pravne/obchodne-podmienky",
    icon: FileText,
    label: "Obchodné podmienky",
    desc: "Pravidlá používania služby Faktero.",
  },
  {
    to: "/pravne/gdpr",
    icon: ShieldCheck,
    label: "GDPR — Ochrana osobných údajov",
    desc: "Aké údaje spracúvame a prečo.",
  },
  {
    to: "/pravne/spracovanie-udajov",
    icon: FileLock2,
    label: "Zmluva o spracúvaní osobných údajov",
    desc: "Podmienky podľa čl. 28 GDPR a zoznam subdodávateľov.",
  },
  {
    to: "/pravne/reklamacny-poriadok",
    icon: MessageSquareWarning,
    label: "Reklamačný poriadok",
    desc: "Ako podať reklamáciu a lehoty.",
  },
  {
    to: "/pravne/gopay-podmienky",
    icon: CreditCard,
    label: "GoPay podmienky",
    desc: "Ako fungujú online platby cez GoPay.",
  },
  {
    to: "/pravne/cookies",
    icon: Cookie,
    label: "Cookies",
    desc: "Používanie cookies a lokálneho úložiska.",
  },
  {
    to: "/pravne/tesla-podmienky",
    icon: Zap,
    label: "Tesla Fleet API",
    desc: "Podmienky pripojenia Tesla vozidiel.",
  },
  {
    to: "/pravne/opakovane-platby",
    icon: Repeat,
    label: "Opakované platby",
    desc: "Podmienky opakovaných platieb za predplatné.",
  },
] as const;

function Page() {
  const { t } = useT();
  return (
    <MarketingShell>
      <PageHero
        eyebrow={t("Právne")}
        title={t("Právne dokumenty")}
        lead={t("Všetky pravidlá, ktorými sa riadi používanie Faktera.")}
      />
      <Section padding="none" className="pb-20 md:pb-[120px]" containerClassName="max-w-[960px]">
        <CardGrid cols={2} as="ul">
          {ITEMS.map((i) => (
            <LinkCard
              key={i.to}
              as="li"
              href={i.to}
              icon={i.icon}
              headingAs="h2"
              title={t(i.label)}
              summary={t(i.desc)}
            />
          ))}
        </CardGrid>
      </Section>
    </MarketingShell>
  );
}
