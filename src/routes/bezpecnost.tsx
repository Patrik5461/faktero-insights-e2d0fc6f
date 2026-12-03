import { createFileRoute } from "@tanstack/react-router";
import {
  DatabaseBackup,
  ExternalLink,
  FileCheck,
  Fingerprint,
  Globe2,
  Lock,
  Mail,
  Server,
  ShieldCheck,
  Users,
  type LucideIcon,
} from "lucide-react";
import { MarketingShell } from "@/components/faktero/MarketingShell";
import {
  Callout,
  Card,
  CardGrid,
  IconBadge,
  PageHero,
  Prose,
  Section,
  SectionHeading,
} from "@/components/landing/web";
import { LEGAL_COMPANY } from "@/components/faktero/LegalShell";
import { kanonicka } from "@/lib/faktero/kanonicka";
import { preloz } from "@/lib/i18n/jazyk";
import { useT } from "@/lib/i18n/useT";

/*
  Bezpečnosť a hosting (verejná stránka).

  Pravidlo: certifikáty ISO/IEC 27001 patria poskytovateľom infraštruktúry
  (Hetzner, Supabase), NIE Fakteru ani Tobify s.r.o. — žiadne logo ISO,
  žiadny odznak „ISO certified“ a žiadna veta, ktorá by naznačovala opak.

  Overené 21. 11. 2026:
  - Supabase projekt sywcjxydnljkzoepfcaz je v regióne eu-central-1 (Frankfurt).
  - RLS je zapnuté na tabuľkách firiem (is_company_admin / firmy_s_pravom).
  - Biometria v appke: src/lib/mobile/biometric.ts (Face ID / Touch ID / odtlačok).
  - Zálohy: denný pg_dump o 2:15 a zrkadlo súborov o 3:15 (crontab servera).
*/
// TODO: overiť, že server je v FSN/NBG/HEL (Hetzner Falkenstein / Norimberg / Helsinki)

export const Route = createFileRoute("/bezpecnost")({
  head: ({ match }) => {
    const j = match.context.jazyk;
    const title = preloz(j, "Bezpečnosť a ochrana dát — Faktero");
    const description = preloz(
      j,
      "Ako Faktero chráni vaše dáta: infraštruktúra poskytovateľov certifikovaných podľa ISO/IEC 27001:2022, dáta uložené v EÚ, šifrovaný prenos, oddelený prístup pre každú firmu a pravidelné zálohy.",
    );
    return {
      links: kanonicka("/bezpecnost"),
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:url", content: "https://www.faktero.sk/bezpecnost" },
      ],
    };
  },
  component: BezpecnostPage,
});

type Poskytovatel = { nazov: string; popis: string; odkaz: string; odkazText: string; ikona: LucideIcon };

const POSKYTOVATELIA: Poskytovatel[] = [
  {
    nazov: "Hetzner Online GmbH",
    popis: "Dátové centrá v Nemecku a Fínsku, certifikácia ISO/IEC 27001:2022.",
    odkaz: "https://www.hetzner.com/unternehmen/zertifizierung",
    odkazText: "Certifikácia Hetzner",
    ikona: Server,
  },
  {
    nazov: "Supabase",
    popis: "Databáza a autentifikácia, certifikácia ISO/IEC 27001:2022 a SOC 2 Type 2.",
    odkaz: "https://supabase.com/security",
    odkazText: "Bezpečnosť Supabase",
    ikona: DatabaseBackup,
  },
];

/* Len to, čo v kóde a infraštruktúre naozaj existuje (pozri komentár hore). */
const OCHRANA: { ikona: LucideIcon; nazov: string; popis: string }[] = [
  {
    ikona: Lock,
    nazov: "Šifrovaný prenos (HTTPS/TLS)",
    popis: "Všetka komunikácia medzi vaším prehliadačom či aplikáciou a Fakterom ide šifrovane.",
  },
  {
    ikona: Users,
    nazov: "Prístup oddelený pre každú firmu",
    popis: "Databáza pustí každého len k údajom firiem, v ktorých je členom (row-level security).",
  },
  {
    ikona: DatabaseBackup,
    nazov: "Pravidelné zálohy",
    popis: "Databáza aj nahraté súbory sa zálohujú každý deň.",
  },
  {
    ikona: Fingerprint,
    nazov: "Prihlásenie s biometriou v mobilnej aplikácii",
    popis: "V appke sa prihlásite cez Face ID, Touch ID alebo odtlačok prsta.",
  },
  {
    ikona: FileCheck,
    nazov: "Spracovanie osobných údajov v súlade s GDPR",
    popis: "Zásady ochrany súkromia aj zmluvu o spracúvaní údajov nájdete v časti Právne.",
  },
  {
    ikona: Globe2,
    nazov: "Dáta uložené v EÚ",
    popis: "Databáza aj nahraté súbory sú v dátovom centre vo Frankfurte (Nemecko).",
  },
];

function BezpecnostPage() {
  const { t } = useT();
  return (
    <MarketingShell>
      <PageHero
        eyebrow={t("Bezpečnosť")}
        title={t("Bezpečnosť a ochrana dát")}
        lead={t(
          "Faktero využíva infraštruktúru poskytovateľov certifikovaných podľa ISO/IEC 27001:2022 (Hetzner Online GmbH, Supabase). Dáta sú uložené v EÚ.",
        )}
      />

      <Section padding="none" className="pb-16 md:pb-20" aria-labelledby="infrastruktura">
        <SectionHeading align="left" titleId="infrastruktura" titleClassName="text-[28px]! md:text-[36px]!" title={t("Infraštruktúra")} />
        <CardGrid cols={2} className="mt-8">
          {POSKYTOVATELIA.map((p) => (
            <Card key={p.nazov} className="flex min-w-0 flex-col gap-3 rounded-2xl p-6">
              <div className="flex items-center gap-3">
                <IconBadge icon={p.ikona} />
                <h3 className="lm-plain text-[17px] leading-snug tracking-[-0.01em] text-lm-strong">
                  {p.nazov}
                </h3>
              </div>
              <p className="text-sm leading-[1.6] text-lm-muted">{t(p.popis)}</p>
              <a
                href={p.odkaz}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-auto inline-flex items-center gap-1.5 self-start pt-1 text-sm font-medium text-lm-accent hover:underline"
              >
                {t(p.odkazText)}
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            </Card>
          ))}
        </CardGrid>
      </Section>

      <Section padding="none" className="pb-16 md:pb-20" aria-labelledby="ochrana">
        <SectionHeading align="left" titleId="ochrana" titleClassName="text-[28px]! md:text-[36px]!" title={t("Ako chránime vaše dáta")} />
        <CardGrid cols={3} className="mt-8">
          {OCHRANA.map((o) => (
            <Card key={o.nazov} className="flex min-w-0 flex-col gap-3 rounded-2xl p-6">
              <IconBadge icon={o.ikona} size="sm" />
              <h3 className="lm-plain text-[16px] leading-snug tracking-[-0.01em] text-lm-strong">
                {t(o.nazov)}
              </h3>
              <p className="text-sm leading-[1.6] text-lm-muted">{t(o.popis)}</p>
            </Card>
          ))}
        </CardGrid>
        <Prose size="sm" className="mt-6 max-w-[720px]">
          <p>
            {t(
              "Certifikáty ISO/IEC 27001 sa vzťahujú na uvedených poskytovateľov infraštruktúry, nie na spoločnosť Tobify s.r.o.",
            )}
          </p>
        </Prose>
      </Section>

      <Section padding="none" className="pb-20 md:pb-[120px]" aria-labelledby="hlasenie">
        <Callout tone="mint" icon={ShieldCheck} className="p-6">
          <h2 id="hlasenie" className="lm-plain text-[17px] leading-snug tracking-[-0.01em] text-lm-strong">
            {t("Bezpečnostný problém?")}
          </h2>
          <p className="mt-1.5">
            {t("Napíšte nám na")}{" "}
            <a
              href={`mailto:${LEGAL_COMPANY.email}`}
              className="inline-flex items-center gap-1 font-medium text-lm-accent hover:underline"
            >
              <Mail className="h-3.5 w-3.5" aria-hidden="true" />
              {LEGAL_COMPANY.email}
            </a>
          </p>
        </Callout>
      </Section>
    </MarketingShell>
  );
}
