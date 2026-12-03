/**
 * Spoločné stavebné prvky novej úvodnej stránky (landing-modern).
 *
 * Štýly sú v `src/styles.css` v bloku `/* landing-modern *\/` a platia len
 * vnútri koreňového elementu s triedou `.lm`. Komponenty texty neprekladajú —
 * dostávajú ich už preložené cez `t("…")` z volajúceho.
 *
 * Kúsky pre podstránky webu (PageHero, CardGrid, LinkCard, Prose, FaqList,
 * CtaBand, Callout, Pill, TocNav, Breadcrumbs, IconBadge) sú v `./web`,
 * ktorý zároveň re-exportuje všetko odtiaľto.
 */
import * as React from "react";
import { createLink } from "@tanstack/react-router";
import { cn } from "@/lib/utils";

/* -------------------------------------------------------------------------- */
/* Section                                                                    */
/* -------------------------------------------------------------------------- */

export type SectionPadding = "default" | "tight" | "none";

const PADDING: Record<SectionPadding, string> = {
  default: "py-20 md:py-[120px]",
  tight: "py-12 md:py-[60px]",
  none: "",
};

export interface SectionProps extends React.HTMLAttributes<HTMLElement> {
  /** Kotva sekcie (napr. "funkcie", "cennik"). */
  id?: string;
  /** Zvislé odsadenie: default 80/120 px, tight 48/60 px, none. */
  padding?: SectionPadding;
  /** Triedy vnútorného kontajnera (max. 1200 px, bočné okraje 28/18 px). */
  containerClassName?: string;
  children?: React.ReactNode;
}

/** Sekcia landingu: `<section>` + centrovaný kontajner `.lm-container`. */
export function Section({
  id,
  padding = "default",
  className,
  containerClassName,
  children,
  ...rest
}: SectionProps) {
  return (
    <section id={id} className={cn("relative", PADDING[padding], className)} {...rest}>
      <div className={cn("lm-container relative", containerClassName)}>{children}</div>
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/* SectionHeading                                                             */
/* -------------------------------------------------------------------------- */

export interface SectionHeadingProps {
  /** Nadtitulok — mono, mint, veľkými písmenami (ako v návrhu). */
  eyebrow?: React.ReactNode;
  /** Titulok (H2 s gradientom). */
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  /** Zarovnanie; predvolene na stred. */
  align?: "center" | "left";
  /** Úroveň nadpisu; predvolene h2. */
  as?: "h1" | "h2" | "h3";
  /** id nadpisu (pre `aria-labelledby` sekcie). */
  titleId?: string;
  className?: string;
  titleClassName?: string;
}

/** Hlavička sekcie: eyebrow, gradientový titulok a podtitulok. */
export function SectionHeading({
  eyebrow,
  title,
  subtitle,
  align = "center",
  as: Tag = "h2",
  titleId,
  className,
  titleClassName,
}: SectionHeadingProps) {
  const stred = align === "center";
  return (
    <div
      className={cn(
        "flex flex-col gap-3.5",
        stred ? "items-center text-center" : "items-start text-left",
        className,
      )}
    >
      {eyebrow ? <span className="lm-eyebrow">{eyebrow}</span> : null}
      <Tag
        id={titleId}
        className={cn(
          "max-w-[760px] text-balance",
          // h3 nemá gradient z base štýlov — veľkosť aj gradient dostane triedami.
          Tag === "h3" && "lm-h2 lm-grad",
          titleClassName,
        )}
      >
        {title}
      </Tag>
      {subtitle ? (
        <p className="max-w-[640px] text-base text-lm-muted md:text-lg">{subtitle}</p>
      ) : null}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Card                                                                       */
/* -------------------------------------------------------------------------- */

export interface CardProps extends React.HTMLAttributes<HTMLElement> {
  /** HTML element karty; predvolene div. */
  as?: "div" | "li" | "article";
  children?: React.ReactNode;
}

/** Karta: jemný gradient, 1px rámik, zaoblenie 20 px (`.lm-card`). */
export function Card({ as: Tag = "div", className, children, ...rest }: CardProps) {
  return (
    <Tag className={cn("lm-card", className)} {...rest}>
      {children}
    </Tag>
  );
}

/* -------------------------------------------------------------------------- */
/* Tlačidlá                                                                   */
/* -------------------------------------------------------------------------- */

export type ButtonVariant = "primary" | "secondary";

export interface ButtonAnchorProps extends React.AnchorHTMLAttributes<HTMLAnchorElement> {
  /** primary = mint pill so žiarou, secondary = obrysová pill. */
  variant?: ButtonVariant;
  ref?: React.Ref<HTMLAnchorElement>;
}

/**
 * Tlačidlo ako obyčajný `<a href>` — pre kotvy (#api), mailto: a stránky,
 * ktoré súčasný web otvára cez `<a>` (napr. /docs/api, /efakturacia).
 */
export function ButtonAnchor({ variant = "primary", className, ref, ...rest }: ButtonAnchorProps) {
  return (
    <a
      ref={ref}
      className={cn(variant === "primary" ? "lm-btn-primary" : "lm-btn-secondary", className)}
      {...rest}
    />
  );
}

/**
 * Tlačidlo pre interné routy — `Link` z TanStack Routeru so štýlom tlačidla.
 * Typovo kontroluje `to`, `search` aj `params` ako `<Link>`:
 * `<ButtonLink to="/registracia" search={{ typ: "uctovnik" }} variant="secondary">`.
 */
export const ButtonLink = createLink(ButtonAnchor);

/* -------------------------------------------------------------------------- */
/* Glow                                                                       */
/* -------------------------------------------------------------------------- */

export interface GlowProps {
  /** Farba stredu žiary (CSS farba); predvolene mint. */
  color?: string;
  /** Šírka a výška (CSS dĺžka alebo px). */
  width?: number | string;
  height?: number | string;
  /** Poloha — triedy (napr. "left-1/2 -top-36 -translate-x-1/2") alebo `style`. */
  className?: string;
  style?: React.CSSProperties;
}

/**
 * Dekoratívna žiara: absolútny div s radial-gradient a blur(90px).
 * Rodič musí mať `position: relative` (Section ho má). Vždy aria-hidden.
 */
export function Glow({
  color = "rgba(67, 224, 140, 0.32)",
  width = 900,
  height = 520,
  className,
  style,
}: GlowProps) {
  return (
    <div
      aria-hidden="true"
      className={cn("lm-glow", className)}
      style={{
        width,
        height,
        background: `radial-gradient(closest-side, ${color}, transparent)`,
        ...style,
      }}
    />
  );
}

/* -------------------------------------------------------------------------- */
/* Mono                                                                       */
/* -------------------------------------------------------------------------- */

export interface MonoProps extends React.HTMLAttributes<HTMLSpanElement> {
  children?: React.ReactNode;
}

/** Text v Geist Mono s tabuľkovými číslicami (sumy, čísla dokladov, kód). */
export function Mono({ className, children, ...rest }: MonoProps) {
  return (
    <span className={cn("lm-mono", className)} {...rest}>
      {children}
    </span>
  );
}
