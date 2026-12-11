/**
 * Plávajúca navigácia novej úvodnej stránky (pill, sticky 14 px od vrchu).
 *
 * Odkazy, prepínač jazyka, prepínač motívu, prihlásenie a „Vyskúšať zdarma“
 * sú rovnaké ako v `MarketingNav` (tú používajú ostatné stránky, preto sa
 * nemení). Zoznam odkazov je tu kópiou, lebo MarketingNav ho neexportuje —
 * pri zmene menu treba upraviť oba súbory.
 */
import { useEffect, useId, useState } from "react";
import { Link } from "@tanstack/react-router";
import { ChevronDown, Menu, X } from "lucide-react";
import { PrepinacJazyka } from "@/components/faktero/PrepinacJazyka";
import { TlacidloMotivu } from "@/components/faktero/TlacidloMotivu";
import { VianocnaCiapka, jeVianocneObdobie } from "@/components/faktero/VianocnaCiapka";
import { useT } from "@/lib/i18n/useT";
import { cn } from "@/lib/utils";

type Polozka = { label: string; href: string };
type Skupina = { label: string; href: string; items: Polozka[] };

// Poradie podľa Patrika (4. 12. 2026): Funkcie, Účtovníci, eFaktúra, API, Cenník, Blog, Kontakt.
const SKUPINY: Skupina[] = [
  {
    label: "Funkcie",
    href: "/funkcie",
    items: [
      { label: "Začíname s Fakterom", href: "/zaciname" },
      { label: "Faktúry", href: "/funkcie/faktury" },
      { label: "Cenové ponuky", href: "/funkcie/cenove-ponuky" },
      { label: "Opakované faktúry", href: "/funkcie/opakovane-faktury" },
      { label: "Pohoda export", href: "/funkcie/pohoda-export" },
      { label: "Prechod z iného systému", href: "/funkcie/importy" },
      { label: "Multi-company", href: "/funkcie/multi-company" },
    ],
  },
  {
    label: "Účtovníci",
    href: "/uctovnici",
    items: [
      { label: "Pohoda export", href: "/uctovnici/pohoda-export" },
      { label: "Mesačné podklady", href: "/uctovnici/mesacne-podklady" },
      { label: "Automatické účtovanie", href: "/uctovnici/pravidla-uctovania" },
      { label: "Integrácie", href: "/uctovnici/integracie" },
    ],
  },
  {
    label: "eFaktúra",
    href: "/efakturacia",
    items: [
      { label: "Prehľad", href: "/efakturacia/prehlad" },
      { label: "Peppol", href: "/efakturacia/peppol" },
      { label: "Digitálny poštár", href: "/efakturacia/digitalny-postar" },
      { label: "Kontrola e-faktúry", href: "/nastroje/kontrola-efaktury" },
    ],
  },
  {
    label: "API",
    href: "/vyvojari",
    items: [
      { label: "Prehľad API", href: "/vyvojari" },
      { label: "Dokumentácia", href: "/docs/api" },
      { label: "Webhooky", href: "/vyvojari/webhooky" },
      { label: "API Playground", href: "/vyvojari/playground" },
    ],
  },
];

// Rovnaké ako `simpleLinks` v MarketingNav.tsx.
const ODKAZY: Polozka[] = [
  { label: "Cenník", href: "/cennik" },
  { label: "Blog", href: "/blog" },
  { label: "Kontakt", href: "/kontakt" },
];

/** Logo podľa režimu: svetlá verzia na tmavom landingu, tmavá na svetlom. */
function LogoLanding() {
  const ciapka = jeVianocneObdobie();
  return (
    <span className="relative inline-flex shrink-0">
      {ciapka && <VianocnaCiapka velkost="logo" />}
      <img
        src="/faktero-logo-full-svetle.png"
        srcSet="/faktero-logo-full-svetle-480.png 480w, /faktero-logo-full-svetle.png 1600w"
        sizes="120px"
        alt="Faktero"
        width={480}
        height={114}
        decoding="async"
        className="hidden h-6 w-auto object-contain sm:h-7 dark:block"
      />
      <img
        src="/faktero-logo-full.png"
        srcSet="/faktero-logo-full-480.png 480w, /faktero-logo-full.png 1600w"
        sizes="120px"
        alt="Faktero"
        width={480}
        height={114}
        decoding="async"
        className="h-6 w-auto object-contain sm:h-7 dark:hidden"
      />
    </span>
  );
}

export function LandingNav() {
  const { t } = useT();
  const [otvorene, setOtvorene] = useState(false);
  const [rozbalena, setRozbalena] = useState<string | null>(null);
  const panelId = useId();

  // Escape zavrie mobilné menu.
  useEffect(() => {
    if (!otvorene) return;
    const naKlaves = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOtvorene(false);
    };
    window.addEventListener("keydown", naKlaves);
    return () => window.removeEventListener("keydown", naKlaves);
  }, [otvorene]);

  const zavri = () => setOtvorene(false);

  return (
    <header className="sticky top-[14px] z-40 px-3 sm:px-4 print:hidden">
      <div className="mx-auto flex max-w-[1100px] items-center gap-2 rounded-full border border-lm-ink/[0.09] bg-lm-nav py-1.5 pr-1.5 pl-3 backdrop-blur-[14px] sm:gap-6 sm:py-2 sm:pr-2 sm:pl-5">
        <Link to="/" className="flex shrink-0 items-center rounded-full" aria-label="Faktero">
          <LogoLanding />
        </Link>

        {/* Odkazy — od 1080 px; užšie sa s prihlásením a CTA do pilulky nezmestia. */}
        <nav
          aria-label={t("Hlavné menu")}
          className="hidden flex-1 items-center justify-center gap-0.5 text-sm min-[1080px]:flex"
        >
          {SKUPINY.map((s) => (
            <div key={s.label} className="group relative">
              <Link
                to={s.href}
                className="inline-flex items-center gap-1 whitespace-nowrap rounded-full px-3 py-2 text-lm-link transition-colors hover:bg-lm-ink/5 hover:text-lm-text"
              >
                {t(s.label)}
                <ChevronDown
                  aria-hidden="true"
                  className="h-3.5 w-3.5 opacity-60 transition-transform group-hover:rotate-180"
                />
              </Link>
              {/* Podmenu: myšou aj klávesnicou (focus-within). */}
              <div className="invisible absolute top-full left-0 z-50 translate-y-1 pt-2 opacity-0 transition-all group-focus-within:visible group-focus-within:translate-y-0 group-focus-within:opacity-100 group-hover:visible group-hover:translate-y-0 group-hover:opacity-100">
                <div className="min-w-[240px] rounded-2xl border border-lm-border bg-lm-surface p-2 shadow-[0_20px_60px_var(--lm-shadow-50)]">
                  <Link
                    to={s.href}
                    className="block rounded-xl px-3 py-2 text-sm font-semibold text-lm-accent hover:bg-lm-ink/5"
                  >
                    {t("Prehľad — {nazov}", { nazov: t(s.label) })}
                  </Link>
                  <div className="my-1 h-px bg-lm-border" />
                  {s.items.map((it) => (
                    <Link
                      key={it.href + it.label}
                      to={it.href}
                      className="block rounded-xl px-3 py-2 text-sm text-lm-link hover:bg-lm-ink/5 hover:text-lm-text"
                    >
                      {t(it.label)}
                    </Link>
                  ))}
                </div>
              </div>
            </div>
          ))}
          {ODKAZY.map((o) => (
            <Link
              key={o.href}
              to={o.href}
              className="whitespace-nowrap rounded-full px-3 py-2 text-lm-link transition-colors hover:bg-lm-ink/5 hover:text-lm-text"
            >
              {t(o.label)}
            </Link>
          ))}
        </nav>

        <div className="ml-auto flex shrink-0 items-center gap-1 text-sm sm:gap-1.5">
          {/* Jazyk a motív — v pilulke od 1200 px, užšie sú v rozbaľovacom menu. */}
          <div className="hidden items-center gap-1.5 min-[1200px]:flex">
            <PrepinacJazyka className="h-9! rounded-full! border-lm-border-strong! font-lm-mono text-lm-muted! hover:text-lm-text!" />
            <TlacidloMotivu className="rounded-full! border-lm-border-strong! text-lm-muted! hover:bg-lm-ink/5! hover:text-lm-text!" />
          </div>
          {/* Prihlásenie je viditeľné vždy, aj na telefóne. */}
          <Link
            to="/prihlasenie"
            className="inline-flex min-h-[40px] items-center whitespace-nowrap rounded-full px-2 text-lm-text transition-colors hover:bg-lm-ink/5 sm:min-h-[44px] sm:px-3.5"
          >
            <span className="sm:hidden">{t("Prihlásiť sa")}</span>
            <span className="hidden sm:inline">{t("Prihlásenie")}</span>
          </Link>
          {/* Pod 380 px sa CTA nezmestí — je v menu aj v úvode stránky. */}
          <Link
            to="/registracia"
            className="lm-btn-primary min-h-[40px]! px-3! text-sm! shadow-none! max-[379px]:hidden sm:min-h-[44px]! sm:px-[18px]!"
          >
            <span className="sm:hidden">{t("Vyskúšať")}</span>
            <span className="hidden sm:inline">{t("Vyskúšať zdarma")}</span>
          </Link>
          <button
            type="button"
            onClick={() => setOtvorene((v) => !v)}
            aria-expanded={otvorene}
            aria-controls={panelId}
            aria-label={t("Otvoriť menu")}
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-lm-border-strong text-lm-text transition-colors hover:bg-lm-ink/5 min-[1200px]:hidden"
          >
            {otvorene ? (
              <X aria-hidden="true" className="h-4 w-4" />
            ) : (
              <Menu aria-hidden="true" className="h-4 w-4" />
            )}
          </button>
        </div>
      </div>

      {/* Rozbaľovací panel (pod 1200 px) */}
      <div
        id={panelId}
        hidden={!otvorene}
        className="mx-auto mt-2 max-h-[calc(100dvh-90px)] max-w-[1100px] overflow-y-auto rounded-3xl border border-lm-border bg-lm-surface/95 p-3 shadow-[0_30px_80px_var(--lm-shadow-60)] backdrop-blur-[14px] min-[1200px]:hidden"
      >
        <div className="mb-2 flex items-center justify-end gap-2">
          <PrepinacJazyka className="h-9! rounded-full! border-lm-border-strong! font-lm-mono text-lm-muted! hover:text-lm-text!" />
          <TlacidloMotivu className="rounded-full! border-lm-border-strong! text-lm-muted! hover:bg-lm-ink/5! hover:text-lm-text!" />
        </div>
        <Link to="/registracia" onClick={zavri} className="lm-btn-primary mb-2 w-full shadow-none!">
          {t("Vyskúšať zdarma")}
        </Link>
        <ul>
          {SKUPINY.map((s) => {
            const otvorena = rozbalena === s.label;
            const podId = `${panelId}-${s.href.replace(/\W/g, "")}`;
            return (
              <li key={s.label} className="border-b border-lm-border">
                <div className="flex items-center">
                  <Link
                    to={s.href}
                    onClick={zavri}
                    className="flex-1 rounded-lg px-2 py-3 text-[15px] font-medium text-lm-text"
                  >
                    {t(s.label)}
                  </Link>
                  <button
                    type="button"
                    onClick={() => setRozbalena(otvorena ? null : s.label)}
                    aria-expanded={otvorena}
                    aria-controls={podId}
                    aria-label={`${t("Rozbaliť")}: ${t(s.label)}`}
                    className="inline-flex h-10 w-10 items-center justify-center rounded-full text-lm-muted hover:bg-lm-ink/5"
                  >
                    <ChevronDown
                      aria-hidden="true"
                      className={cn("h-4 w-4 transition-transform", otvorena && "rotate-180")}
                    />
                  </button>
                </div>
                <div id={podId} hidden={!otvorena} className="pb-3 pl-3">
                  {s.items.map((it) => (
                    <Link
                      key={it.href + it.label}
                      to={it.href}
                      onClick={zavri}
                      className="block rounded-lg px-3 py-2 text-sm text-lm-muted hover:bg-lm-ink/5 hover:text-lm-text"
                    >
                      {t(it.label)}
                    </Link>
                  ))}
                </div>
              </li>
            );
          })}
          {ODKAZY.map((o) => (
            <li key={o.href} className="border-b border-lm-border last:border-0">
              <Link
                to={o.href}
                onClick={zavri}
                className="block rounded-lg px-2 py-3 text-[15px] font-medium text-lm-text"
              >
                {t(o.label)}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </header>
  );
}
