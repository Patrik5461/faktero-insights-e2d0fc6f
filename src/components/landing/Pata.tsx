/**
 * Pätička landingu: pás bezpečnosti (obsah ako `PasBezpecnosti`), stĺpce
 * odkazov, právne odkazy s Telegramom a WhatsAppom a logá platobných brán.
 */
import { Shield } from "lucide-react";
import { useT } from "@/lib/i18n/useT";
import { PATA, PATA_STLPCE } from "@/content/landing";
import { TELEGRAM_PODPORA_BOT, odkazNaTelegram } from "@/lib/faktero/telegram-podpora";
import { WhatsAppVerejnyOdkaz } from "@/components/faktero/WhatsAppOdkaz";

const ODKAZ = "text-lm-link transition-colors hover:text-lm-text";

/*
  Právne dokumenty, ktoré mala stará pätička podstránok a v PATA.pravne
  chýbajú — reklamačný poriadok a podmienky platieb vyžaduje platobná brána
  (GoPay) na každej stránke webu.
*/
const PRAVNE_NAVYSE = [
  { label: "Reklamačný poriadok", href: "/pravne/reklamacny-poriadok" },
  { label: "GoPay podmienky", href: "/pravne/gopay-podmienky" },
  { label: "Opakované platby", href: "/pravne/opakovane-platby" },
  { label: "Cookies", href: "/pravne/cookies" },
] as const;

export function Pata() {
  const { t } = useT();
  return (
    <footer className="pb-9 text-sm text-lm-muted-2">
      <div className="lm-container">
        {/* Pás bezpečnosti — rovnaké texty ako PasBezpecnosti, nový vzhľad. */}
        <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-t border-lm-border py-5 text-center text-sm text-lm-muted">
          <Shield className="h-4 w-4 shrink-0 text-lm-accent" aria-hidden="true" />
          <span>{t("Hosting s certifikáciou ISO/IEC 27001 · Dáta v EÚ · GDPR")}</span>
          <a href="/bezpecnost" className="font-medium text-lm-accent hover:underline">
            {t("Viac o bezpečnosti →")}
          </a>
        </div>

        <div className="grid grid-cols-2 gap-8 border-t border-lm-border pt-12 md:grid-cols-[1.6fr_repeat(4,minmax(0,1fr))]">
          <div className="col-span-2 flex max-w-xs flex-col gap-2.5 md:col-span-1">
            <div className="text-xl font-bold tracking-[-0.02em] text-lm-strong">{t(PATA.nazov)}</div>
            <p>{t(PATA.popis)}</p>
          </div>
          {PATA_STLPCE.map((stlpec) => (
            <nav key={stlpec.title} aria-label={t(stlpec.title)} className="min-w-0">
              <div className="lm-mono mb-3 text-[11px] uppercase tracking-[0.1em] text-lm-muted-2">
                {t(stlpec.title)}
              </div>
              <ul className="flex flex-col gap-2">
                {stlpec.links.map((l) => (
                  <li key={l.href}>
                    <a href={l.href} className={ODKAZ}>
                      {t(l.label)}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>

        <div className="mt-12 flex flex-col gap-3 border-t border-lm-border pt-[22px] text-xs md:flex-row md:items-start md:justify-between md:gap-6">
          <p className="order-2 md:order-1">{t(PATA.copyright)}</p>
          <div className="order-1 flex flex-wrap items-center gap-x-4 gap-y-2 md:order-2">
            {[...PATA.pravne, ...PRAVNE_NAVYSE].map((l) => (
              <a key={l.href} href={l.href} className={ODKAZ}>
                {t(l.label)}
              </a>
            ))}
            {/* Úvodná stránka má vlastnú pätičku — Telegram musí byť aj tu, nielen v MarketingShell. */}
            <a
              href={odkazNaTelegram()}
              target="_blank"
              rel="noopener noreferrer"
              data-telegram-pata=""
              className={ODKAZ}
            >
              Telegram @{TELEGRAM_PODPORA_BOT}
            </a>
            <WhatsAppVerejnyOdkaz
              className={`inline-flex items-center gap-1 ${ODKAZ}`}
              ikona="h-3.5 w-3.5"
            />
          </div>
        </div>

        <div
          className="mt-4 flex flex-wrap items-center gap-3"
          aria-label={t(PATA.platby.ariaLabel)}
        >
          <span className="lm-mono text-[11px] text-lm-muted-2">{t(PATA.platby.label)}</span>
          {/* Logá majú tmavé farby — svetlý podklad, aby boli čitateľné na tmavom pozadí. */}
          <span className="inline-flex items-center gap-3 rounded-full bg-white/90 px-3 py-1.5 ring-1 ring-[var(--lm-pill-ring)]">
            {PATA.platby.loga.map((l) => (
              <img
                key={l.src}
                src={l.src}
                alt={t(l.alt)}
                width={l.width}
                height={l.height}
                loading="lazy"
                className={l.className}
              />
            ))}
          </span>
          <span className="text-[11px] text-lm-muted-2">
            3-D Secure · {t("Údaje karty spracúva výhradne GoPay.")}
          </span>
        </div>
      </div>
    </footer>
  );
}
