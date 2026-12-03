import { Link } from "@tanstack/react-router";
import { MarketingShell } from "./MarketingShell";
import { useT } from "@/lib/i18n/useT";
import { Prose } from "@/components/landing/web";

const LINKS = [
  { to: "/pravne/obchodne-podmienky", label: "Obchodné podmienky" },
  { to: "/pravne/gdpr", label: "GDPR" },
  { to: "/pravne/spracovanie-udajov", label: "Spracúvanie údajov (čl. 28)" },
  { to: "/pravne/reklamacny-poriadok", label: "Reklamačný poriadok" },
  { to: "/pravne/gopay-podmienky", label: "GoPay podmienky" },
  { to: "/pravne/opakovane-platby", label: "Opakované platby" },
  { to: "/pravne/cookies", label: "Cookies" },
  { to: "/pravne/tesla-podmienky", label: "Tesla Fleet API" },
] as const;

export function LegalShell({
  title,
  updated,
  version,
  children,
}: {
  title: string;
  updated: string;
  version: string;
  children: React.ReactNode;
}) {
  const { t } = useT();
  return (
    <MarketingShell>
      <div className="lm-container grid gap-10 pt-14 pb-20 md:grid-cols-[220px_minmax(0,1fr)] md:gap-14 md:pt-20 md:pb-[120px]">
        <aside className="md:sticky md:top-28 md:self-start">
          <p className="lm-eyebrow">{t("Právne")}</p>
          <nav aria-label={t("Právne")} className="mt-3">
            <ul className="flex flex-col gap-0.5 text-sm">
              {LINKS.map((l) => (
                <li key={l.to}>
                  <Link
                    to={l.to}
                    className="block rounded-xl px-3 py-2 text-lm-link transition-colors hover:bg-lm-ink/5 hover:text-lm-text"
                    activeProps={{
                      "aria-current": "page",
                      className:
                        "block rounded-xl px-3 py-2 bg-lm-mint/10 font-medium text-lm-accent! ring-1 ring-lm-mint/25",
                    }}
                  >
                    {t(l.label)}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </aside>
        <article className="min-w-0 max-w-[780px]">
          <h1 className="text-balance text-[32px] leading-[1.08] tracking-[-0.04em] md:text-[44px]">
            {title}
          </h1>
          <p className="lm-mono mt-4 text-xs text-lm-muted-2">
            {t("Posledná aktualizácia: {updated} · Verzia {version}", { updated, version })}
          </p>
          <Prose size="sm" className="mt-10 border-t border-lm-border pt-8">
            {children}
          </Prose>
        </article>
      </div>
    </MarketingShell>
  );
}

/** Upozornenie na začiatku každej nemeckej verzie právneho dokumentu. */
export function DeUpozornenie() {
  return (
    <p className="rounded-xl border border-lm-amber/40 bg-lm-amber/10 px-4 py-3 text-sm text-lm-text">
      <strong>
        Diese Übersetzung dient nur zur Information. Rechtsverbindlich ist die slowakische Fassung.
      </strong>
    </p>
  );
}

/**
 * Česká verzia právnych textov nie je — návštevník s češtinou dostane
 * slovenské znenie (Čech mu rozumie) s touto poznámkou nad ním.
 */
export function CsUpozornenie() {
  return (
    <p
      lang="cs"
      className="rounded-xl border border-lm-amber/40 bg-lm-amber/10 px-4 py-3 text-sm text-lm-text"
    >
      <strong>
        Tento dokument je k dispozici pouze ve slovenském jazyce. Závazné znění je ve slovenském
        jazyce.
      </strong>
    </p>
  );
}

export { LEGAL_VERSION } from "@/lib/faktero/legal-verzia";
export const LEGAL_UPDATED = "13.06.2026";
export const LEGAL_COMPANY = {
  name: "Tobify s. r. o.",
  ico: "56607016",
  dic: "2122358579",
  icDph: "SK2122358579",
  address: "Športová 707/43, 919 26 Zavar, Slovenská republika",
  email: "info@faktero.sk",
  /* Jedno miesto pravdy pre kontaktné číslo. Zobrazuje sa s medzerami,
     do odkazu `tel:` ide cez `LEGAL_PHONE_TEL` bez nich. */
  phone: "+421 902 101 967",
  web: "https://www.faktero.sk",
  statutar: "Patrik Henček",
  incorporated: "31. októbra 2024",
};
export const LEGAL_PHONE_TEL = LEGAL_COMPANY.phone.replace(/\s/g, "");
