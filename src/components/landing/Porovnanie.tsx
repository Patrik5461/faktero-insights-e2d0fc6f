/**
 * Sekcia Porovnanie — tabuľka Faktero × iné systémy × manuálna fakturácia.
 * Dátum v poznámke sa dopĺňa až po hydratácii (server by mal iný mesiac/jazyk).
 */
import { useEffect, useState } from "react";
import { Check, X } from "lucide-react";
import {
  POROVNANIE,
  POROVNANIE_NADPIS,
  POROVNANIE_POZNAMKA,
  POROVNANIE_STLPCE,
  type BunkaPorovnania,
} from "@/content/landing";
import { lokalJazyka } from "@/lib/i18n/jazyk";
import { useT } from "@/lib/i18n/useT";
import { cn } from "@/lib/utils";
import { Section, SectionHeading } from "./ui";

type T = ReturnType<typeof useT>["t"];

/** Bunka: true = ✓, false = ✕ (s textom pre čítačky), text = poznámka. */
function Bunka({ v, t, faktero }: { v: BunkaPorovnania; t: T; faktero?: boolean }) {
  if (v === true) {
    return (
      <>
        <span
          aria-hidden="true"
          className={cn(
            "mx-auto grid h-5 w-5 place-items-center rounded-full border-2",
            faktero ? "border-lm-accent text-lm-accent" : "border-lm-muted-2 text-lm-muted-2",
          )}
        >
          <Check className="h-3 w-3" strokeWidth={3} />
        </span>
        <span className="sr-only">{t("Áno")}</span>
      </>
    );
  }
  if (v === false) {
    return (
      <>
        <X aria-hidden="true" className="mx-auto h-[18px] w-[18px] text-[#4a5550]" />
        <span className="sr-only">{t("Nie")}</span>
      </>
    );
  }
  return <span>{t(v)}</span>;
}

export function Porovnanie() {
  const { t, jazyk } = useT();
  // Mesiac a rok až na klientovi — rovnaký zdroj ako dnes (aktuálny dátum v jazyku stránky).
  const [datum, setDatum] = useState<string | null>(null);
  useEffect(() => {
    setDatum(new Date().toLocaleDateString(lokalJazyka(jazyk), { month: "long", year: "numeric" }));
  }, [jazyk]);

  const [stlpecFunkcia, stlpecFaktero, stlpecIne, stlpecManual] = POROVNANIE_STLPCE;
  const th = "px-[22px] py-[18px] font-medium";
  // Prvý stĺpec: na mobile užší a prilepený vľavo s nepriehľadným pozadím.
  const prvy =
    "sticky left-0 z-[1] w-[150px] min-w-[150px] max-w-[150px] bg-lm-surface-2 md:w-auto md:max-w-none !px-4 shadow-[1px_0_0_rgba(255,255,255,0.08)] sm:!px-[22px] md:static md:shadow-none";

  return (
    <Section id="porovnanie" className="pt-0 md:pt-0">
      <SectionHeading
        eyebrow={t(POROVNANIE_NADPIS.eyebrow)}
        title={t(POROVNANIE_NADPIS.title)}
        subtitle={t(POROVNANIE_NADPIS.subtitle)}
        titleClassName="lg:max-w-[1100px]"
      />
      {/* Na úzkych šírkach: prvý stĺpec ostáva pri posune viditeľný a tieň vpravo naznačuje posun. */}
      <div className="relative mt-10">
        <div className="overflow-x-auto rounded-[20px] border border-lm-border bg-lm-surface-2">
          <table className="w-full min-w-[520px] border-collapse text-[13px] md:min-w-[680px] md:text-[15px]">
            <caption className="sr-only">{t(POROVNANIE_NADPIS.title)}</caption>
            <thead>
              <tr className="lm-mono text-left text-[11px] uppercase tracking-[0.08em] text-lm-muted-2">
                <th scope="col" className={cn(th, prvy)}>
                  {t(stlpecFunkcia)}
                </th>
                <th
                  scope="col"
                  className={cn(
                    th,
                    "w-[18%] bg-lm-accent/[0.07] text-center font-semibold text-lm-accent",
                  )}
                >
                  {t(stlpecFaktero)}
                </th>
                <th scope="col" className={cn(th, "w-[22%] text-center")}>
                  {t(stlpecIne)}
                </th>
                <th scope="col" className={cn(th, "w-[18%] text-center")}>
                  {t(stlpecManual)}
                </th>
              </tr>
            </thead>
            <tbody>
              {POROVNANIE.map((r) => (
                <tr key={r.label} className="border-t border-white/[0.06]">
                  <th
                    scope="row"
                    className={cn("py-3.5 text-left font-normal text-[#d6ded8]", prvy)}
                  >
                    {t(r.label)}
                  </th>
                  <td className="bg-lm-accent/[0.07] px-2 py-3.5 md:px-[22px] text-center text-sm font-semibold text-lm-accent">
                    <Bunka v={r.faktero} t={t} faktero />
                  </td>
                  <td className="px-2 py-3.5 text-center text-sm text-lm-muted-2 md:px-[22px]">
                    <Bunka v={r.ine} t={t} />
                  </td>
                  <td className="px-2 py-3.5 text-center text-sm text-lm-muted-2 md:px-[22px]">
                    <Bunka v={r.manual} t={t} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-px right-px w-12 rounded-r-[20px] bg-gradient-to-l from-lm-surface-2 to-transparent md:hidden"
        />
      </div>
      {/* Do hydratácie prázdny riadok rovnakej výšky — bez skoku rozloženia. */}
      <p className="lm-mono mt-3.5 min-h-[1.5em] text-center text-xs text-lm-muted-2">
        {datum ? t(POROVNANIE_POZNAMKA, { datum }) : " "}
      </p>
    </Section>
  );
}
