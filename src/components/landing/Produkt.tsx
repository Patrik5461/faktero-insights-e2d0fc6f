/**
 * Produkt — 4 taby so zjednodušenými obrazovkami aplikácie (prehľad, zoznam
 * faktúr, detail faktúry, eFaktúra). Obsah obrazoviek je 1:1 zo starého
 * `ScreenshotShowcase`, mení sa len vizuál (tmavý návrh).
 */
import * as React from "react";
import { ArrowRight, CheckCircle2, ShieldCheck, X } from "lucide-react";
import { PRODUKT_CTA, PRODUKT_NADPIS, PRODUKT_TABY, type ProduktTab } from "@/content/landing";
import { track } from "@/lib/faktero/track";
import { useT } from "@/lib/i18n/useT";
import { cn } from "@/lib/utils";
import { ButtonLink, Section } from "./ui";

type KlucTabu = ProduktTab["key"];

/* -------------------------------------------------------------------------- */
/* Obrazovky                                                                  */
/* -------------------------------------------------------------------------- */

/** Malá karta vnútri obrazovky (zaoblenie 12 px). */
const MINI_KARTA = "lm-card min-w-0 rounded-xl";
/** Mono nadpis stĺpca/KPI. */
const MINI_STITOK = "lm-mono text-[10px] uppercase tracking-wider text-lm-muted-2";

/** Odstráni úvodnú bodku „· “ z riadkov aktivít (v novom vizuáli sú riadky). */
const bezBodky = (s: string) => s.replace(/^·\s*/, "");

function MiniBarChart() {
  const bars = [38, 52, 44, 68, 60, 76, 64, 88, 72, 96, 82, 110];
  const max = Math.max(...bars);
  return (
    <div aria-hidden="true" className="mt-3 flex h-20 items-end gap-1.5">
      {bars.map((v, i) => {
        const posledny = i === bars.length - 1;
        return (
          <div key={i} className="flex h-full flex-1 flex-col justify-end">
            <div
              className="w-full rounded-[3px]"
              style={{
                height: `${Math.round((v / max) * 100)}%`,
                background: posledny
                  ? "linear-gradient(180deg,#43e08c,#1fae66)"
                  : `rgba(67,224,140,${0.12 + i * 0.03})`,
              }}
            />
          </div>
        );
      })}
    </div>
  );
}

function ShotDashboard() {
  const { t } = useT();
  const kpi = [
    { l: "Neuhradené", v: "4 218 €", farba: "" },
    { l: "Cashflow 30 d", v: "+14 920 €", farba: "text-lm-accent" },
    { l: "Po splatnosti", v: "612 €", farba: "text-lm-warn" },
  ];
  const aktivity = [
    "· FA2026-0042 · Acme s.r.o. · +1 698,60 € · prevod",
    "· FA2026-0041 · Beta s.r.o. · odoslaná e-mailom",
    "· Nový odberateľ: Gamma s.r.o.",
  ];
  return (
    <div className="flex flex-col gap-3">
      {/* Na mobile 2 stĺpce (tretia karta cez celú šírku), nech sa popisky zmestia celé. */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-2.5">
        {kpi.map((k, i) => {
          const varovanie = k.farba === "text-lm-warn";
          return (
            <div
              key={k.l}
              className={cn(
                "min-w-0 rounded-xl p-2.5 sm:p-3.5",
                i === kpi.length - 1 && "col-span-2 sm:col-span-1",
                varovanie ? "border border-[rgba(245,177,76,0.25)] bg-[rgba(245,177,76,0.08)]" : "lm-card",
              )}
            >
              <div className={cn(MINI_STITOK, "break-words", varovanie && "text-lm-warn")}>
                {t(k.l)}
              </div>
              <div
                className={cn(
                  "lm-mono mt-1 whitespace-nowrap text-base sm:text-[22px]",
                  k.farba,
                )}
              >
                {k.v}
              </div>
            </div>
          );
        })}
      </div>
      <div className={cn(MINI_KARTA, "p-3.5")}>
        <div className={MINI_STITOK}>{t("Cashflow")}</div>
        <MiniBarChart />
      </div>
      <div className={cn(MINI_KARTA, "text-xs sm:text-sm")}>
        <div className="border-b border-white/[0.06] px-4 py-3 font-semibold">
          {t("Najnovšie aktivity")}
        </div>
        <ul className="m-0 list-none p-0">
          {aktivity.map((a) => (
            <li
              key={a}
              className="border-b border-white/5 px-4 py-3 text-lm-muted last:border-b-0"
            >
              {bezBodky(t(a))}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

type FarbaStavu = "uhradena" | "odoslana" | "po-splatnosti" | "koncept";

const FARBA_STAVU: Record<FarbaStavu, string> = {
  uhradena: "bg-[rgba(67,224,140,0.14)] text-lm-accent",
  odoslana: "bg-white/[0.08] text-lm-text",
  "po-splatnosti": "bg-[rgba(245,177,76,0.14)] text-lm-warn",
  koncept: "bg-white/[0.04] text-lm-muted",
};

function Stav({ text, farba }: { text: string; farba: FarbaStavu }) {
  return (
    <span
      className={cn(
        "inline-block max-w-full truncate rounded-full px-2 py-0.5 align-middle text-[10px] font-semibold",
        FARBA_STAVU[farba],
      )}
    >
      {text}
    </span>
  );
}

function ShotInvoiceList() {
  const { t } = useT();
  const rows: { n: string; c: string; s: string; sum: string; farba: FarbaStavu }[] = [
    { n: "FA2026-0042", c: "Acme s.r.o.", s: "Uhradená", sum: "1 698,60 €", farba: "uhradena" },
    { n: "FA2026-0041", c: "Beta s.r.o.", s: "Odoslaná", sum: "920,00 €", farba: "odoslana" },
    {
      n: "FA2026-0040",
      c: "Gamma s.r.o.",
      s: "Po splatnosti",
      sum: "612,00 €",
      farba: "po-splatnosti",
    },
    { n: "FA2026-0039", c: "Delta s.r.o.", s: "Koncept", sum: "240,00 €", farba: "koncept" },
    { n: "FA2026-0038", c: "Epsilon s.r.o.", s: "Uhradená", sum: "3 600,00 €", farba: "uhradena" },
  ];
  const mriezka = "grid grid-cols-[1.2fr_1.6fr_1fr_1fr] gap-2 px-3 sm:gap-3 sm:px-4";
  return (
    <div className={cn(MINI_KARTA, "overflow-hidden")}>
      <div className={cn(mriezka, MINI_STITOK, "border-b border-white/[0.06] bg-black/30 py-2.5")}>
        <span className="truncate">{t("Číslo")}</span>
        <span className="truncate">{t("Odberateľ")}</span>
        <span className="truncate">{t("Stav")}</span>
        <span className="truncate text-right">{t("Suma")}</span>
      </div>
      {rows.map((r) => (
        <div
          key={r.n}
          className={cn(mriezka, "items-center border-b border-white/5 py-3 text-xs last:border-b-0")}
        >
          <span className="lm-mono truncate">{r.n}</span>
          <span className="truncate text-lm-muted">{r.c}</span>
          <span className="min-w-0">
            <Stav text={t(r.s)} farba={r.farba} />
          </span>
          <span className="lm-mono truncate text-right">{r.sum}</span>
        </div>
      ))}
    </div>
  );
}

function ShotInvoiceDetail() {
  const { t } = useT();
  const udaje: [string, string, boolean][] = [
    ["Dodávateľ", "Faktero s.r.o.", false],
    ["Odberateľ", "Acme s.r.o.", false],
    ["Splatnosť", "14. jún 2026", false],
    ["IBAN", "SK12 1100…", true],
  ];
  return (
    <div className="grid gap-3 sm:grid-cols-[1.4fr_1fr] [&>*]:min-w-0">
      <div className={cn(MINI_KARTA, "p-4 text-xs")}>
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className={MINI_STITOK}>{t("Faktúra")}</div>
            <div className="lm-mono text-base">{t("FA2026-0042")}</div>
          </div>
          <Stav text={t("Uhradená")} farba="uhradena" />
        </div>
        <dl className="m-0 mt-3 grid grid-cols-2 gap-2 text-[11px]">
          {udaje.map(([l, v, mono]) => (
            <div key={l} className="min-w-0">
              <dt className="text-lm-muted-2">{t(l)}</dt>
              <dd className={cn("m-0", mono ? "lm-mono break-all" : "break-words font-semibold")}>
                {t(v)}
              </dd>
            </div>
          ))}
        </dl>
        <div className="mt-3 border-t border-white/[0.06] pt-2 text-[11px]">
          <div className="flex justify-between gap-2 py-1">
            <span className="text-lm-muted">{t("Web design")}</span>
            <span className="lm-mono">1 200,00 €</span>
          </div>
          <div className="flex justify-between gap-2 py-1">
            <span className="text-lm-muted">{t("Hosting 12 m")}</span>
            <span className="lm-mono">180,00 €</span>
          </div>
          <div className="flex justify-between gap-2 border-t border-white/[0.06] pt-1.5 font-semibold">
            <span>{t("Spolu s DPH")}</span>
            <span className="lm-mono text-lm-accent">1 698,60 €</span>
          </div>
        </div>
      </div>
      <div className="flex flex-col gap-3">
        <div className={cn(MINI_KARTA, "p-3 text-center text-[11px]")}>
          <div className="font-semibold">{t("QR platba")}</div>
          {/* Dekoratívny „QR kód“ — nie je skutočný. */}
          <div
            aria-hidden="true"
            className="mx-auto mt-2 grid h-20 w-20 grid-cols-8 grid-rows-8 gap-px rounded bg-white p-1"
          >
            {Array.from({ length: 64 }).map((_, i) => (
              <div key={i} className={(i * 7) % 3 === 0 ? "bg-lm-bg" : "bg-transparent"} />
            ))}
          </div>
        </div>
        <div className={cn(MINI_KARTA, "p-3 text-[11px]")}>
          <div className="font-semibold">{t("Časová os")}</div>
          <ul className="m-0 mt-2 flex list-none flex-col gap-1 p-0 text-lm-muted">
            <li>{t("· Vytvorená")}</li>
            <li>{t("· Odoslaná e-mailom")}</li>
            <li className="text-lm-accent">{t("· Uhradená — spárované s bankou")}</li>
          </ul>
        </div>
      </div>
    </div>
  );
}

function ShotEfaktura() {
  const { t } = useT();
  const kontroly: [string, boolean][] = [
    ["IČO a IČ DPH overené", true],
    ["Bankové údaje (IBAN)", true],
    ["XML schéma UBL 2.1", true],
    ["Peppol identifikátor", false],
  ];
  return (
    <div className="flex flex-col gap-3">
      <div className="rounded-xl border border-[rgba(67,224,140,0.3)] bg-[rgba(67,224,140,0.06)] p-4">
        <div className="flex items-center gap-2 text-sm font-semibold text-lm-accent">
          <ShieldCheck aria-hidden="true" className="h-4 w-4 shrink-0" />
          {t("Vaša firma je pripravená na eFaktúru")}
        </div>
        <div aria-hidden="true" className="mt-3 h-2 w-full overflow-hidden rounded-full bg-[rgba(67,224,140,0.15)]">
          <div className="h-full w-[88%] rounded-full bg-lm-accent" />
        </div>
        <div className="lm-mono mt-1.5 text-[11px] text-lm-muted">{t("Pripravenosť 88 %")}</div>
      </div>
      <ul className="m-0 grid list-none grid-cols-1 gap-3 p-0 text-xs min-[420px]:grid-cols-2">
        {kontroly.map(([l, ok]) => (
          <li key={l} className={cn(MINI_KARTA, "flex items-center gap-2 p-2.5")}>
            {ok ? (
              <CheckCircle2 aria-hidden="true" className="h-4 w-4 shrink-0 text-lm-accent" />
            ) : (
              <X aria-hidden="true" className="h-4 w-4 shrink-0 text-lm-muted" />
            )}
            <span className="min-w-0">{t(l)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

const OBRAZOVKY: Record<KlucTabu, () => React.ReactElement> = {
  dashboard: ShotDashboard,
  list: ShotInvoiceList,
  detail: ShotInvoiceDetail,
  efaktura: ShotEfaktura,
};

/* -------------------------------------------------------------------------- */
/* Sekcia                                                                     */
/* -------------------------------------------------------------------------- */

export function Produkt() {
  const { t } = useT();
  const [aktivny, setAktivny] = React.useState(0);
  const tabRefs = React.useRef<(HTMLButtonElement | null)[]>([]);
  const prvyRender = React.useRef(true);
  const idBase = React.useId();

  // Aktívny tab posunie do viditeľnej časti lišty (na mobile sa lišta posúva vodorovne).
  // Pri prvom renderi nie — stránka by poskočila k sekcii.
  React.useEffect(() => {
    if (prvyRender.current) {
      prvyRender.current = false;
      return;
    }
    tabRefs.current[aktivny]?.scrollIntoView({ inline: "nearest", block: "nearest" });
  }, [aktivny]);

  /** Šípky vľavo/vpravo (a Home/End) prepínajú taby a presunú na ne fokus. */
  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const pocet = PRODUKT_TABY.length;
    let novy: number | null = null;
    if (e.key === "ArrowRight") novy = (aktivny + 1) % pocet;
    else if (e.key === "ArrowLeft") novy = (aktivny - 1 + pocet) % pocet;
    else if (e.key === "Home") novy = 0;
    else if (e.key === "End") novy = pocet - 1;
    if (novy === null) return;
    e.preventDefault();
    setAktivny(novy);
    tabRefs.current[novy]?.focus();
  };

  return (
    <Section id="ukazky" className="pt-[60px]!">
      <div className="lm-card rounded-[28px] p-2 sm:p-3">
        <div className="flex flex-wrap items-center justify-between gap-5 px-3 pb-5 pt-5 sm:px-6 sm:pt-6">
          <div className="min-w-0">
            <span className="lm-eyebrow">{t(PRODUKT_NADPIS.eyebrow)}</span>
            <h2 className="mt-2.5 text-[34px]! leading-[1.05] md:text-[40px]!">
              {t(PRODUKT_NADPIS.title)}
            </h2>
            <p className="mt-2 text-lm-muted">{t(PRODUKT_NADPIS.subtitle)}</p>
          </div>
          {/* Jeden riadok; na úzkej obrazovke sa lišta posúva vodorovne (bez viditeľného posuvníka). */}
          <div
            role="tablist"
            aria-label={t(PRODUKT_NADPIS.eyebrow)}
            onKeyDown={onKeyDown}
            className="flex max-w-full snap-x snap-mandatory flex-nowrap gap-1 overflow-x-auto rounded-[22px] border border-white/[0.07] bg-black/40 p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {PRODUKT_TABY.map((tb, i) => {
              const vybrany = i === aktivny;
              return (
                <button
                  key={tb.key}
                  ref={(el) => {
                    tabRefs.current[i] = el;
                  }}
                  type="button"
                  role="tab"
                  id={`${idBase}-tab-${tb.key}`}
                  aria-selected={vybrany}
                  aria-controls={`${idBase}-panel-${tb.key}`}
                  tabIndex={vybrany ? 0 : -1}
                  onClick={() => setAktivny(i)}
                  className={cn(
                    "min-h-11 shrink-0 cursor-pointer snap-start whitespace-nowrap rounded-full px-4 py-2.5 text-[13px] font-medium transition-colors",
                    vybrany
                      ? "bg-lm-text text-lm-bg"
                      : "bg-transparent text-lm-muted hover:text-lm-text",
                  )}
                >
                  {t(tb.title)}
                </button>
              );
            })}
          </div>
        </div>

        {/* Všetky panely v jednej bunke mriežky — výška je vždy podľa najvyššieho,
            obsah pod sekciou pri prepnutí neposkočí. Neaktívne sú skryté aj pre čítačky a Tab. */}
        <div className="grid">
          {PRODUKT_TABY.map((tb, i) => {
            const vybrany = i === aktivny;
            const Obrazovka = OBRAZOVKY[tb.key];
            return (
              <div
                key={tb.key}
                role="tabpanel"
                id={`${idBase}-panel-${tb.key}`}
                aria-labelledby={`${idBase}-tab-${tb.key}`}
                aria-hidden={vybrany ? undefined : true}
                inert={!vybrany}
                className={cn(
                  "grid min-w-0 overflow-hidden rounded-[20px] border border-white/[0.06] bg-lm-surface-2 [grid-area:1/1] lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]",
                  !vybrany && "invisible",
                )}
              >
                <div className="flex min-w-0 flex-col gap-3.5 border-b border-white/[0.06] p-6 sm:p-9 lg:border-b-0 lg:border-r">
                  <h3 className="text-[26px]">{t(tb.title)}</h3>
                  <p className="text-lm-muted">{t(tb.desc)}</p>
                  <ButtonLink
                    to={PRODUKT_CTA.to}
                    onClick={() => track("registration_click", { source: "screenshots" })}
                    className="mt-2.5 self-start"
                  >
                    {t(PRODUKT_CTA.label)} <ArrowRight aria-hidden="true" className="h-4 w-4" />
                  </ButtonLink>
                </div>
                <div className="flex min-w-0 flex-col gap-3.5 p-4 sm:p-7">
                  <div className="lm-mono text-xs text-lm-faint" aria-hidden="true">
                    {t("app.faktero.sk")}
                  </div>
                  <Obrazovka />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </Section>
  );
}
