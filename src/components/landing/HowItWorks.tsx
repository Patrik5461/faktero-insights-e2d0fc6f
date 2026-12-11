/**
 * Ako to funguje — tri karty s krokmi (návrh: číslo v mint štvorčeku,
 * názov, text a mono ukážka výsledku kroku).
 */
import { ArrowRight } from "lucide-react";
import { KROKY, KROKY_NADPIS } from "@/content/landing";
import { useT } from "@/lib/i18n/useT";
import { Card, Section, SectionHeading } from "./ui";

/**
 * Mono ukážka kroku: posledný úsek za „→“ alebo „·“ (výsledok) je v mint farbe,
 * ako v návrhu („… → ✓“, „… · Uhradená“). Text sa prekladá celý jedným kľúčom.
 */
function Ukazka({ text }: { text: string }) {
  const i = Math.max(text.lastIndexOf("→"), text.lastIndexOf("·"));
  const zaciatok = i >= 0 ? text.slice(0, i + 1) : "";
  const vysledok = i >= 0 ? text.slice(i + 1) : text;
  return (
    <div className="lm-mono mt-1.5 break-words rounded-[10px] border border-lm-ink/[0.06] bg-lm-sink/35 p-3 text-[13px] text-lm-muted-2">
      {zaciatok}
      <span className="text-lm-accent">{vysledok}</span>
    </div>
  );
}

export function HowItWorks() {
  const { t } = useT();
  return (
    <Section id="ako-to-funguje" className="pb-[60px]!">
      <SectionHeading
        eyebrow={t(KROKY_NADPIS.eyebrow)}
        title={t(KROKY_NADPIS.title)}
        subtitle={t(KROKY_NADPIS.subtitle)}
      />
      <ol className="mt-14 grid list-none gap-4 p-0 [grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr))]">
        {KROKY.map((k) => (
          <Card as="li" key={k.n} className="flex min-w-0 flex-col gap-3.5 p-7">
            <span
              aria-hidden="true"
              className="lm-mono flex h-10 w-10 items-center justify-center rounded-xl bg-lm-mint/[0.12] text-sm text-lm-accent"
            >
              {k.n}
            </span>
            <h3 className="text-[22px]">{t(k.nazov)}</h3>
            <p className="text-lm-muted">{t(k.text)}</p>
            <Ukazka text={t(k.ukazka)} />
          </Card>
        ))}
      </ol>
      {/* Podrobný návod pre nového používateľa (/zaciname). */}
      <p className="mt-8 text-center">
        <a
          href="/zaciname"
          className="inline-flex items-center gap-1.5 rounded-full px-1 text-[15px] font-medium text-lm-accent underline-offset-4 hover:underline"
        >
          {t("Celý návod krok za krokom: Začíname s Fakterom")}
          <ArrowRight aria-hidden="true" className="h-4 w-4" />
        </a>
      </p>
    </Section>
  );
}
