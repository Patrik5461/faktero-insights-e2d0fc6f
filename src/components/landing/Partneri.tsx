/**
 * Pás pod úvodom: riadok dôvery (TRUST) a posuvný pás partnerov.
 *
 * Partneri prichádzajú z loadera úvodnej stránky (`Route.useLoaderData()`),
 * spravuje ich admin v Admin → Partneri. Logika je rovnaká ako v
 * `PartneriPas` (zdvojenie pre plynulý posun, len http(s) odkazy, prázdny
 * zoznam = pás sa nevykreslí); animáciu robí CSS `.faktero-pas` zo styles.css.
 */
import type { Partner } from "@/lib/partneri.functions";
import { TRUST, TRUST_NADPIS } from "@/content/landing";
import { useT } from "@/lib/i18n/useT";
import {
  formatDokladov,
  formatFiriem,
  formatObjemu,
  suCislaPlatne,
  type VerejneCisla,
} from "@/lib/faktero/verejne-cisla";

/** Koľko sekúnd trvá jeden prechod na jedného partnera. */
const SEKUND_NA_PARTNERA = 5;

/** Koľko položiek musí mať jeden prechod, nech pás pokryje aj širokú obrazovku. */
const NAJMENEJ_POLOZIEK = 8;

function Polozka({ partner, kopia = false }: { partner: Partner; kopia?: boolean }) {
  // Logá bývajú tmavé na priehľadnom pozadí — svetlá podložka ich zviditeľní na tmavom webe.
  const obsah = partner.logo_url ? (
    <span className="flex h-11 items-center rounded-xl bg-white/90 px-3.5 ring-1 ring-[var(--lm-pill-ring)] py-1.5 opacity-90 transition group-hover:opacity-100">
      <img
        src={partner.logo_url}
        alt={partner.name}
        loading="lazy"
        className="h-8 w-auto max-w-[140px] object-contain"
      />
    </span>
  ) : (
    <span className="whitespace-nowrap text-[17px] font-semibold tracking-[-0.01em] text-lm-muted-2 transition group-hover:text-lm-text">
      {partner.name}
    </span>
  );

  // Len http(s) — `javascript:` z administrácie by sa spustil na úvodnej stránke.
  if (!partner.website || !/^https?:\/\//i.test(partner.website.trim())) {
    return <div className="group flex h-14 shrink-0 items-center px-[22px]">{obsah}</div>;
  }
  return (
    <a
      href={partner.website}
      target="_blank"
      rel="noopener noreferrer"
      className="group flex h-14 shrink-0 items-center rounded-lg px-[22px]"
      aria-label={partner.name}
      // Kópia je aria-hidden — nesmie byť ani v poradí Tab.
      tabIndex={kopia ? -1 : undefined}
    >
      {obsah}
    </a>
  );
}

export interface PartneriProps {
  /** Partneri z loadera úvodnej stránky (`zoznamPartnerovPublic()`). */
  partneri: Partner[];
  /** Živé čísla (`verejneCislaPublic()`); null = načítanie zlyhalo a pás s číslami sa skryje. */
  cisla?: VerejneCisla | null;
}

/** „Faktero už používa N firiem · spracovaných D+ dokladov · M mil. € vo faktúrach“. */
function ZiveCisla({ cisla }: { cisla: VerejneCisla }) {
  const { t, jazyk } = useT();
  const objem = formatObjemu(cisla.objemEur, jazyk);
  const casti = [
    t("Faktero už používa {n} firiem", { n: formatFiriem(cisla.firmy, jazyk) }),
    t("spracovaných {d} dokladov", { d: formatDokladov(cisla.doklady, jazyk) }),
    ...(objem ? [t("{m} vo faktúrach", { m: objem })] : []),
  ];
  return (
    <ul className="lm-mono flex flex-wrap justify-center gap-x-3 gap-y-1.5 text-center text-[12px] tracking-[0.02em] text-lm-muted-2 md:text-[13px]">
      {casti.map((c, i) => (
        <li key={i} className="inline-flex items-center gap-3">
          {i > 0 && (
            <span aria-hidden="true" className="text-lm-faint">
              ·
            </span>
          )}
          <span>{c}</span>
        </li>
      ))}
    </ul>
  );
}

export function Partneri({ partneri, cisla }: PartneriProps) {
  const { t } = useT();

  // Pri pár partneroch sa zoznam najprv zopakuje, inak by posun odhalil prázdno.
  const nasobok = partneri.length ? Math.max(1, Math.ceil(NAJMENEJ_POLOZIEK / partneri.length)) : 0;
  const jedenPrechod = Array.from({ length: nasobok }, () => partneri).flat();
  const trvanie = `${jedenPrechod.length * SEKUND_NA_PARTNERA}s`;

  return (
    <section id="partneri" aria-label={t(TRUST_NADPIS)} className="relative pt-10 pb-12 md:pt-14 md:pb-[60px]">
      <div className="lm-container flex flex-col items-center gap-[18px]">
        {/* Riadok dôvery (dnešný TrustRow) */}
        <ul className="flex flex-wrap justify-center gap-x-8 gap-y-3 md:gap-x-11">
          {TRUST.map(({ label, ikona: Ikona }) => (
            <li
              key={label}
              className="inline-flex items-center gap-2 text-[15px] font-semibold tracking-[-0.01em] text-lm-muted md:text-[17px]"
            >
              <Ikona aria-hidden="true" className="h-4 w-4 shrink-0 text-lm-accent" />
              {t(label)}
            </li>
          ))}
        </ul>

        {suCislaPlatne(cisla) && <ZiveCisla cisla={cisla} />}

        {partneri.length > 0 && (
          <>
            <p className="lm-mono mt-8 text-[11px] tracking-[0.14em] text-lm-faint uppercase">
              {t(TRUST_NADPIS)}
            </p>
            <div
              className="faktero-pas-obal relative w-full overflow-hidden"
              // Okraje sa vytrácajú, nech pás nezačína useknutým logom.
              style={{
                maskImage:
                  "linear-gradient(to right, transparent, black 8%, black 92%, transparent)",
                WebkitMaskImage:
                  "linear-gradient(to right, transparent, black 8%, black 92%, transparent)",
              }}
            >
              <div className="faktero-pas flex w-max" style={{ "--pas-trvanie": trvanie } as never}>
                {jedenPrechod.map((p, i) => (
                  <Polozka key={`${p.id}-${i}`} partner={p} />
                ))}
                {/* Druhá kópia len pre plynulé napojenie — čítačke skrytá. */}
                <div className="flex" aria-hidden="true">
                  {jedenPrechod.map((p, i) => (
                    <Polozka key={`kopia-${p.id}-${i}`} partner={p} kopia />
                  ))}
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
