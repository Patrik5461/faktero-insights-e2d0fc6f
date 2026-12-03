/**
 * Stavebné kúsky podstránok verejného webu v štýle novej úvodnej stránky.
 *
 * Používajú sa vnútri `MarketingShell` (koreň `.lm .lm-web`), ktorý dodá
 * hornú lištu, pätu, motív a písmo. Texty komponenty neprekladajú — dostávajú
 * ich už preložené cez `t("…")`.
 *
 * Kvôli pohodliu sa odtiaľto dá importovať aj všetko z `./ui`
 * (Section, SectionHeading, Card, ButtonLink, ButtonAnchor, Glow, Mono).
 */
import * as React from "react";
import { ChevronRight, Minus, Plus, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { Glow } from "./ui";

export * from "./ui";

/* -------------------------------------------------------------------------- */
/* Omrvinky                                                                   */
/* -------------------------------------------------------------------------- */

export interface Omrvinka {
  label: React.ReactNode;
  /** Bez `href` je položka aktuálna stránka (posledná). */
  href?: string;
}

export function Breadcrumbs({
  items,
  className,
  ariaLabel = "Breadcrumb",
}: {
  items: Omrvinka[];
  className?: string;
  ariaLabel?: string;
}) {
  return (
    <nav aria-label={ariaLabel} className={className}>
      <ol className="flex flex-wrap items-center gap-1.5 text-[13px] text-lm-muted-2">
        {items.map((it, i) => (
          <li key={i} className="inline-flex min-w-0 items-center gap-1.5">
            {i > 0 ? <ChevronRight aria-hidden="true" className="h-3.5 w-3.5 opacity-60" /> : null}
            {it.href ? (
              <a href={it.href} className="rounded transition-colors hover:text-lm-text">
                {it.label}
              </a>
            ) : (
              <span aria-current="page" className="text-lm-link">
                {it.label}
              </span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}

/* -------------------------------------------------------------------------- */
/* IconBadge                                                                  */
/* -------------------------------------------------------------------------- */

export function IconBadge({
  icon: Ikona,
  size = "md",
  tone = "mint",
  className,
}: {
  icon: LucideIcon;
  /** sm 36 px, md 44 px, lg 52 px. */
  size?: "sm" | "md" | "lg";
  tone?: "mint" | "amber" | "neutral";
  className?: string;
}) {
  const rozmer = { sm: "h-9 w-9 rounded-[10px]", md: "h-11 w-11 rounded-xl", lg: "h-[52px] w-[52px] rounded-2xl" }[size];
  const ikona = { sm: "h-[18px] w-[18px]", md: "h-5 w-5", lg: "h-6 w-6" }[size];
  const farba = {
    mint: "bg-lm-mint/[0.12] text-lm-accent",
    amber: "bg-lm-amber/[0.14] text-lm-warn",
    neutral: "bg-lm-ink/[0.06] text-lm-text",
  }[tone];
  return (
    <span aria-hidden="true" className={cn("grid shrink-0 place-items-center", rozmer, farba, className)}>
      <Ikona className={ikona} />
    </span>
  );
}

/* -------------------------------------------------------------------------- */
/* PageHero — úvod podstránky                                                 */
/* -------------------------------------------------------------------------- */

export interface PageHeroProps {
  /** Nadtitulok (mono, mint, veľkými). */
  eyebrow?: React.ReactNode;
  /** H1 s gradientom. */
  title: React.ReactNode;
  /** Perex pod nadpisom (text alebo vlastné odseky). */
  lead?: React.ReactNode;
  /** Tlačidlá (ButtonLink / ButtonAnchor). */
  actions?: React.ReactNode;
  /** Omrvinky nad nadpisom. */
  breadcrumbs?: Omrvinka[];
  /** Ikona vedľa/nad nadpisom (detail funkcie a pod.). */
  icon?: LucideIcon;
  /** Predvolene na stred; `left` pre články a detaily. */
  align?: "center" | "left";
  /** `lg` = 60/38 px nadpis (predvolené), `md` = 44/32 px (články, manuály). */
  size?: "lg" | "md";
  /** Mint žiara za nadpisom (predvolene áno). */
  glow?: boolean;
  /** Obsah pod tlačidlami (napr. odrážky, meta riadok). */
  children?: React.ReactNode;
  /** Triedy vnútorného kontajnera (napr. `max-w-[860px]`). */
  containerClassName?: string;
  className?: string;
  titleId?: string;
}

export function PageHero({
  eyebrow,
  title,
  lead,
  actions,
  breadcrumbs,
  icon,
  align = "center",
  size = "lg",
  glow = true,
  children,
  containerClassName,
  className,
  titleId,
}: PageHeroProps) {
  const stred = align === "center";
  return (
    <section className={cn("relative pt-16 pb-12 md:pt-24 md:pb-16", className)}>
      {glow ? (
        <Glow
          color="rgba(67, 224, 140, 0.22)"
          width={900}
          height={420}
          className={cn("-top-56", stred ? "left-1/2 -translate-x-1/2" : "-left-40")}
        />
      ) : null}
      <div
        className={cn(
          "lm-container relative flex flex-col gap-5",
          stred ? "items-center text-center" : "items-start text-left",
          containerClassName,
        )}
      >
        {breadcrumbs?.length ? <Breadcrumbs items={breadcrumbs} /> : null}
        {icon ? <IconBadge icon={icon} size="lg" /> : null}
        {eyebrow ? <span className="lm-eyebrow">{eyebrow}</span> : null}
        <h1
          id={titleId}
          className={cn(
            "max-w-[880px] text-balance",
            size === "lg"
              ? "lm-h1-sub"
              : "text-[32px] leading-[1.08] tracking-[-0.04em] md:text-[44px]",
          )}
        >
          {title}
        </h1>
        {lead ? (
          // div, nie p: perex môže byť aj vlastný <p> (manuály ho tak posielajú).
          <div className="max-w-[680px] text-pretty text-base text-lm-muted md:text-lg">{lead}</div>
        ) : null}
        {actions ? (
          <div className={cn("mt-2 flex flex-wrap gap-3", stred && "justify-center")}>{actions}</div>
        ) : null}
        {children}
      </div>
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/* CardGrid + LinkCard                                                        */
/* -------------------------------------------------------------------------- */

export interface CardGridProps extends React.HTMLAttributes<HTMLElement> {
  /** Počet stĺpcov od desktopu (mobil 1, tablet 2). */
  cols?: 2 | 3 | 4;
  /** Neúplný posledný riadok na stred (flex) namiesto zarovnania vľavo. */
  center?: boolean;
  /** `ul` pre zoznamy kariet (deti potom `as="li"`). */
  as?: "div" | "ul";
  children?: React.ReactNode;
}

const STLPCE_GRID = {
  2: "sm:grid-cols-2",
  3: "sm:grid-cols-2 lg:grid-cols-3",
  4: "sm:grid-cols-2 lg:grid-cols-4",
} as const;
const STLPCE_FLEX = {
  2: "sm:[&>*]:w-[calc((100%-1rem)/2)]",
  3: "sm:[&>*]:w-[calc((100%-1rem)/2)] lg:[&>*]:w-[calc((100%-2rem)/3)]",
  4: "sm:[&>*]:w-[calc((100%-1rem)/2)] lg:[&>*]:w-[calc((100%-3rem)/4)]",
} as const;

export function CardGrid({ cols = 3, center = false, as: Tag = "div", className, children, ...rest }: CardGridProps) {
  return (
    <Tag
      className={cn(
        "m-0 list-none p-0",
        center
          ? cn("flex flex-wrap justify-center gap-4 [&>*]:w-full", STLPCE_FLEX[cols])
          : cn("grid grid-cols-1 gap-4", STLPCE_GRID[cols]),
        className,
      )}
      {...rest}
    >
      {children}
    </Tag>
  );
}

export interface LinkCardProps {
  href: string;
  title: React.ReactNode;
  /** Krátky popis pod nadpisom. */
  summary?: React.ReactNode;
  icon?: LucideIcon;
  /** Text odkazu dole (napr. t("Zistiť viac")); bez neho sa nezobrazí. */
  cta?: React.ReactNode;
  /** Úroveň nadpisu karty (predvolene h3). */
  headingAs?: "h2" | "h3";
  /** Obal karty — `li` do `<CardGrid as="ul">`. */
  as?: "div" | "li";
  className?: string;
  children?: React.ReactNode;
}

/** Celá karta je jeden odkaz (`<a href>`), s ikonou, nadpisom a popisom. */
export function LinkCard({
  href,
  title,
  summary,
  icon,
  cta,
  headingAs: H = "h3",
  as: Tag = "div",
  className,
  children,
}: LinkCardProps) {
  return (
    <Tag className={cn("flex min-w-0", className)}>
      <a
        href={href}
        className="lm-card group flex w-full flex-col gap-3 rounded-2xl p-6 transition-[border-color,transform] duration-150 hover:-translate-y-0.5 hover:border-lm-mint/40 motion-reduce:transition-none motion-reduce:hover:translate-y-0"
      >
        {icon ? <IconBadge icon={icon} size="sm" /> : null}
        <H className="lm-plain text-[17px] leading-snug tracking-[-0.01em] text-lm-strong">{title}</H>
        {summary ? <p className="text-sm leading-[1.55] text-lm-muted">{summary}</p> : null}
        {children}
        {cta ? (
          <span className="mt-auto inline-flex items-center gap-1 pt-2 text-sm font-medium text-lm-accent">
            {cta}
            <ChevronRight
              aria-hidden="true"
              className="h-4 w-4 transition-transform group-hover:translate-x-0.5"
            />
          </span>
        ) : null}
      </a>
    </Tag>
  );
}

/* -------------------------------------------------------------------------- */
/* Prose — dlhý text                                                          */
/* -------------------------------------------------------------------------- */

export interface ProseProps extends React.HTMLAttributes<HTMLElement> {
  as?: "div" | "article" | "section";
  /** `sm` = 15 px (právne texty, manuály s tabuľkami). */
  size?: "base" | "sm";
  children?: React.ReactNode;
}

/**
 * Typografia dlhého textu (`.lm-prose` v styles.css): nadpisy h1–h4, odseky,
 * zoznamy, tabuľky (posúvajú sa samé), kód, citácie, odkazy, obrázky.
 * Šírku riadku si určí volajúci (odporúčané `max-w-[720px]`).
 */
export function Prose({ as: Tag = "div", size = "base", className, children, ...rest }: ProseProps) {
  return (
    <Tag className={cn("lm-prose", size === "sm" && "lm-prose-sm", className)} {...rest}>
      {children}
    </Tag>
  );
}

/* -------------------------------------------------------------------------- */
/* Callout                                                                    */
/* -------------------------------------------------------------------------- */

export function Callout({
  tone = "mint",
  title,
  icon,
  children,
  className,
}: {
  /** mint = tip/info, amber = upozornenie, neutral = poznámka. */
  tone?: "mint" | "amber" | "neutral";
  title?: React.ReactNode;
  icon?: LucideIcon;
  children?: React.ReactNode;
  className?: string;
}) {
  const ram = {
    mint: "border-lm-mint/25 bg-lm-mint/[0.06]",
    amber: "border-lm-amber/35 bg-lm-amber/[0.08]",
    neutral: "border-lm-border bg-lm-ink/[0.03]",
  }[tone];
  const nadpis = { mint: "text-lm-accent", amber: "text-lm-warn", neutral: "text-lm-strong" }[tone];
  const Ikona = icon;
  return (
    <div className={cn("flex gap-3 rounded-2xl border p-5", ram, className)}>
      {Ikona ? <Ikona aria-hidden="true" className={cn("mt-0.5 h-5 w-5 shrink-0", nadpis)} /> : null}
      <div className="min-w-0">
        {title ? <div className={cn("text-sm font-semibold", nadpis)}>{title}</div> : null}
        <div className={cn("text-[15px] leading-relaxed text-lm-soft", title && "mt-1.5")}>{children}</div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Pill                                                                       */
/* -------------------------------------------------------------------------- */

export function Pill({
  tone = "neutral",
  className,
  children,
}: {
  tone?: "mint" | "amber" | "neutral";
  className?: string;
  children?: React.ReactNode;
}) {
  const farba = {
    mint: "border-lm-mint/30 bg-lm-mint/10 text-lm-accent",
    amber: "border-lm-amber/40 bg-lm-amber/10 text-lm-warn",
    neutral: "border-lm-border-strong bg-lm-ink/[0.03] text-lm-link",
  }[tone];
  return (
    <span
      className={cn(
        "lm-mono inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] uppercase tracking-[0.08em]",
        farba,
        className,
      )}
    >
      {children}
    </span>
  );
}

/* -------------------------------------------------------------------------- */
/* FaqList — akordeón                                                         */
/* -------------------------------------------------------------------------- */

export interface FaqPolozka {
  q: React.ReactNode;
  a: React.ReactNode;
}

/**
 * Otázky a odpovede ako na úvode. Odpovede sú v DOM vždy (zatvorené cez
 * `hidden`), aby ich videli vyhľadávače. Otvorená je najviac jedna.
 */
export function FaqList({
  items,
  headingAs: H = "h3",
  defaultOpen = -1,
  onOpen,
  className,
}: {
  items: FaqPolozka[];
  headingAs?: "h2" | "h3";
  /** Index predvolene otvorenej otázky (-1 = žiadna). */
  defaultOpen?: number;
  onOpen?: (index: number) => void;
  className?: string;
}) {
  const [otvorena, setOtvorena] = React.useState(defaultOpen);
  const prefix = React.useId();
  return (
    <ul className={cn("m-0 flex list-none flex-col gap-2.5 p-0", className)}>
      {items.map((f, i) => {
        const otvorene = otvorena === i;
        const idT = `${prefix}-q-${i}`;
        const idP = `${prefix}-a-${i}`;
        return (
          <li key={i} className="lm-card rounded-2xl px-5 sm:px-[22px]">
            <H className="lm-plain text-base font-semibold tracking-normal">
              <button
                type="button"
                id={idT}
                aria-expanded={otvorene}
                aria-controls={idP}
                onClick={() => {
                  if (!otvorene) onOpen?.(i);
                  setOtvorena(otvorene ? -1 : i);
                }}
                className="flex min-h-11 w-full cursor-pointer items-center justify-between gap-4 rounded-lg py-5 text-left text-base font-semibold text-lm-text"
              >
                <span>{f.q}</span>
                <span
                  aria-hidden="true"
                  className="flex h-7 w-7 flex-none items-center justify-center rounded-full border border-lm-border-strong text-lm-accent"
                >
                  {otvorene ? <Minus className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                </span>
              </button>
            </H>
            <div
              id={idP}
              role="region"
              aria-labelledby={idT}
              hidden={!otvorene}
              className="pb-5 text-[15px] leading-relaxed text-lm-muted sm:pr-10"
            >
              {f.a}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/* -------------------------------------------------------------------------- */
/* CtaBand — záverečný pás s výzvou                                           */
/* -------------------------------------------------------------------------- */

export function CtaBand({
  title,
  text,
  actions,
  bullets,
  className,
  titleAs: H = "h2",
}: {
  title: React.ReactNode;
  text?: React.ReactNode;
  /** Tlačidlá (ButtonLink / ButtonAnchor). */
  actions?: React.ReactNode;
  /** Krátke odrážky pod tlačidlami (mono, s fajkou). */
  bullets?: React.ReactNode[];
  className?: string;
  titleAs?: "h2" | "h3";
}) {
  return (
    <div
      className={cn(
        "relative overflow-hidden rounded-[28px] border border-lm-mint/[0.25] bg-lm-surface-mint px-5 py-14 text-center sm:px-8 md:py-16",
        className,
      )}
    >
      <Glow
        color="rgba(67, 224, 140, 0.4)"
        width={640}
        height={360}
        className="-bottom-[220px] left-1/2 -translate-x-1/2"
      />
      <div className="relative flex flex-col items-center gap-4">
        <H className="lm-h2 max-w-[720px] text-balance text-[30px]! md:text-[40px]!">{title}</H>
        {text ? <p className="max-w-xl text-base text-lm-muted md:text-lg">{text}</p> : null}
        {actions ? <div className="mt-2 flex flex-wrap justify-center gap-3">{actions}</div> : null}
        {bullets?.length ? (
          <ul className="lm-mono mt-1 flex flex-wrap justify-center gap-x-5 gap-y-2 text-xs text-lm-muted-2">
            {bullets.map((b, i) => (
              <li key={i} className="inline-flex items-center gap-1.5">
                <span aria-hidden="true" className="text-lm-accent">
                  ✓
                </span>{" "}
                {b}
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* TocNav — obsah článku v bočnom stĺpci                                      */
/* -------------------------------------------------------------------------- */

export function TocNav({
  title,
  items,
  className,
}: {
  title: React.ReactNode;
  items: { id: string; label: React.ReactNode }[];
  className?: string;
}) {
  return (
    <nav aria-label={typeof title === "string" ? title : undefined} className={cn("lm-card rounded-2xl p-4", className)}>
      <p className="lm-mono text-[11px] uppercase tracking-[0.1em] text-lm-muted-2">{title}</p>
      <ul className="mt-3 flex flex-col gap-0.5 text-sm">
        {items.map((it) => (
          <li key={it.id}>
            <a
              href={`#${it.id}`}
              className="block rounded-lg px-2 py-1.5 text-lm-link transition-colors hover:bg-lm-ink/5 hover:text-lm-text"
            >
              {it.label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
