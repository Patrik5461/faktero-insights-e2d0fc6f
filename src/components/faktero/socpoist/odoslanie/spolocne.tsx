/*
  Spoločné kúsky odosielania do Sociálnej poisťovne: okno (ručne kreslené,
  Esc ho zavrie), polia formulárov, stavy odoslaného dokumentu a odoslanie
  s opakovaním po neistom výsledku.

  Polia sú vo vzore <label><span>Popis</span><input/></label> — kompaktný
  dizajn z neho spraví popis v rámčeku (styles.css). Nápoveda ide až ZA pole.
*/
import type { ReactNode } from "react";
import { X } from "lucide-react";
import { useZatvorNaEscape } from "@/hooks/useZatvorNaEscape";
import { useT } from "@/lib/i18n/useT";
import { potvrd } from "@/lib/potvrdenie";
import { cn } from "@/lib/utils";
import type { TonStavu } from "@/components/faktero/web/Stav";

export { pole, popis, tlacidlo, tlacidloObrys } from "@/components/faktero/zamestnanci/ui";

export const karta = "rounded-xl border border-border bg-card p-4 sm:p-5";
export const nadpisKarty = "text-sm font-semibold";
export const info =
  "rounded-lg border border-border bg-muted/30 px-3.5 py-2.5 text-sm text-muted-foreground";
export const varovanie =
  "rounded-lg border border-amber-500/40 bg-amber-500/10 px-3.5 py-2.5 text-sm text-amber-900 dark:text-amber-200";
export const chybaBox =
  "rounded-lg border border-destructive/40 bg-destructive/10 px-3.5 py-2.5 text-sm text-destructive";
export const uspechBox =
  "rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2.5 text-sm text-emerald-900 dark:text-emerald-200";

/** Stav riadku `sp_odoslane`. */
export type StavRiadku = "odosiela" | "prijate" | "zamietnute" | "chyba" | "neiste";

export const TON_ODOSLANIA: Record<string, TonStavu> = {
  odosiela: "priebeh",
  prijate: "uspech",
  zamietnute: "chyba",
  chyba: "chyba",
  neiste: "pozor",
};

export const NAZOV_STAVU: Record<string, string> = {
  odosiela: "Odosiela sa",
  prijate: "Prijaté",
  zamietnute: "Zamietnuté",
  chyba: "Neodoslané",
  neiste: "Neisté",
};

export const NAZOV_DRUHU_ODOSLANIA: Record<string, string> = {
  rlfo: "Registračný list",
  mvvpp: "Výkaz poistného",
  eldp: "ELDP",
  up: "Úrazové poistenie",
  pdgp: "Garančné poistenie",
  opln: "Platobná neschopnosť",
  szco: "Register SZČO",
  oznamenie_epn: "Oznámenie k PN",
  oznamenie_nd: "Oznámenie k dávke",
};

/** Odpoveď servera „nie je isté, či SP dokument neprijala“ (DuplicitneOdoslanie pri neistom). */
export const jeNeisteOdmietnutie = (sprava: string) => /nie je isté/i.test(sprava);
/** „Tento dokument už Sociálna poisťovňa prijala…“ / „práve odosiela“. */
export const jeDuplicita = (sprava: string) =>
  /už Sociálna poisťovňa prijala|práve odosiela|už odosiela alebo bol odoslaný/i.test(sprava);

const sprava = (e: unknown) => String((e as Error)?.message ?? e ?? "");

/**
 * Odošle dokument; ak server odmietne kvôli predošlému neistému výsledku,
 * opýta sa a pošle znova s `aj_po_neistom`. Vráti id záznamu alebo `null`
 * (človek opakovanie nepotvrdil). Iné chyby prepadnú volajúcemu.
 */
export async function odosliSOpakovanim(
  odosli: (ajPoNeistom: boolean) => Promise<{ id: string }>,
  t: (s: string, p?: Record<string, string | number>) => string,
): Promise<string | null> {
  try {
    return (await odosli(false)).id;
  } catch (e) {
    const s = sprava(e);
    if (!jeNeisteOdmietnutie(s)) throw e;
    const ano = await potvrd(
      `${t("Odoslať dokument znova?")}\n${t(s)}\n\n${t(
        "Odošlite znova, len ak ste v portáli Sociálnej poisťovne overili, že dokument medzi podaniami nie je. Inak ho SP dostane dvakrát.",
      )}`,
      { potvrdit: t("Odoslať znova") },
    );
    if (!ano) return null;
    return (await odosli(true)).id;
  }
}

/** Ručne kreslené okno: Esc a klik mimo ho zavrú, na mobile je na celú šírku. */
export function Okno({
  nadpis,
  popis: podnadpis,
  zavriet,
  children,
  paticka,
  sirka = "max-w-3xl",
}: {
  nadpis: string;
  popis?: ReactNode;
  zavriet: () => void;
  children: ReactNode;
  paticka?: ReactNode;
  sirka?: string;
}) {
  const { t } = useT();
  useZatvorNaEscape(zavriet);
  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center sm:p-4"
      onClick={zavriet}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={nadpis}
        className={cn(
          "flex max-h-[100dvh] w-full flex-col rounded-t-xl border border-border bg-card sm:max-h-[calc(100dvh-2rem)] sm:rounded-xl",
          sirka,
        )}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start gap-3 border-b border-border px-4 py-3 sm:px-5">
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-semibold">{nadpis}</h2>
            {podnadpis ? (
              <div className="mt-0.5 text-sm text-muted-foreground">{podnadpis}</div>
            ) : null}
          </div>
          <button
            type="button"
            onClick={zavriet}
            className="-mr-1 rounded-md p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground"
            aria-label={t("Zavrieť")}
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4 sm:px-5">{children}</div>
        {paticka ? (
          <div className="flex flex-wrap justify-end gap-2 border-t border-border px-4 py-3 sm:px-5">
            {paticka}
          </div>
        ) : null}
      </div>
    </div>
  );
}

/** Zoznam chýb / varovaní z kontroly alebo zo SP. */
export function ZoznamHlasok({
  nadpis,
  hlasky,
  druh,
}: {
  nadpis: string;
  hlasky: string[] | null | undefined;
  druh: "chyba" | "varovanie" | "info";
}) {
  const { t } = useT();
  if (!hlasky?.length) return null;
  return (
    <div
      className={druh === "chyba" ? chybaBox : druh === "varovanie" ? varovanie : info}
      role={druh === "chyba" ? "alert" : undefined}
    >
      <div className="font-semibold">{t(nadpis)}</div>
      <ul className="mt-1 list-disc space-y-0.5 pl-5">
        {hlasky.map((h, i) => (
          <li key={i} className="break-words">
            {t(h)}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Výsledok kontroly proti XSD (server). */
export function VysledokXsd({
  xsd,
}: {
  xsd: { overene: boolean; chyby: string[]; dovod?: string } | null | undefined;
}) {
  const { t } = useT();
  if (!xsd)
    return (
      <p className={info}>
        {t("Kontrola proti schéme SP neprebehla — XML sa nepodarilo zostaviť.")}
      </p>
    );
  if (!xsd.overene)
    return (
      <p className={info}>
        {t("Proti schéme (XSD) neoverené")}
        {xsd.dovod ? `: ${t(xsd.dovod)}` : "."}{" "}
        {t("Úplnú kontrolu urobí Sociálna poisťovňa pri prijatí.")}
      </p>
    );
  if (xsd.chyby.length)
    return (
      <ZoznamHlasok nadpis="XML nezodpovedá schéme SP (XSD)" hlasky={xsd.chyby} druh="chyba" />
    );
  return <p className={uspechBox}>{t("XML zodpovedá schéme Sociálnej poisťovne (XSD).")}</p>;
}

/** Riadok „popis: hodnota“ v súhrnoch. */
export function Udaj({ nazov, children }: { nazov: string; children: ReactNode }) {
  const { t } = useT();
  return (
    <div className="flex min-w-0 flex-wrap justify-between gap-x-3 gap-y-0.5 py-1 text-sm">
      <span className="text-muted-foreground">{t(nazov)}</span>
      <span className="min-w-0 break-words text-right font-medium">{children}</span>
    </div>
  );
}

/** Textové / dátumové / číselné pole vo vzore, ktorý kompaktný dizajn pozná. */
export function Pole({
  nazov,
  hodnota,
  zmen,
  typ = "text",
  napoveda,
  povinne,
  className,
  ...ine
}: {
  nazov: string;
  hodnota: string | number | null | undefined;
  zmen: (v: string) => void;
  typ?: "text" | "date" | "number" | "email" | "tel" | "month";
  napoveda?: ReactNode;
  povinne?: boolean;
  className?: string;
  placeholder?: string;
  inputMode?: "numeric" | "decimal" | "text" | "email" | "tel";
  maxLength?: number;
  step?: string;
  min?: string | number;
  max?: string | number;
  disabled?: boolean;
  list?: string;
}) {
  const { t } = useT();
  return (
    <label className={cn("block min-w-0", className)}>
      <span className="mb-1.5 block text-xs font-semibold text-muted-foreground">
        {t(nazov)}
        {povinne ? <span className="text-destructive"> *</span> : null}
      </span>
      <input
        type={typ}
        value={hodnota ?? ""}
        onChange={(e) => zmen(e.target.value)}
        className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:opacity-60"
        {...ine}
        placeholder={ine.placeholder ? t(ine.placeholder) : undefined}
      />
      {napoveda ? (
        <span className="mt-1 block text-xs text-muted-foreground">{napoveda}</span>
      ) : null}
    </label>
  );
}

export function Vyber({
  nazov,
  hodnota,
  zmen,
  moznosti,
  napoveda,
  povinne,
  className,
  prazdna,
}: {
  nazov: string;
  hodnota: string | number | null | undefined;
  zmen: (v: string) => void;
  moznosti: { kod: string | number; nazov: string; bezPrekladu?: boolean }[];
  napoveda?: ReactNode;
  povinne?: boolean;
  className?: string;
  /** Text prázdnej možnosti (bez nej sa prázdna neponúka). */
  prazdna?: string;
}) {
  const { t } = useT();
  return (
    <label className={cn("block min-w-0", className)}>
      <span className="mb-1.5 block text-xs font-semibold text-muted-foreground">
        {t(nazov)}
        {povinne ? <span className="text-destructive"> *</span> : null}
      </span>
      <select
        value={hodnota == null ? "" : String(hodnota)}
        onChange={(e) => zmen(e.target.value)}
        className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
      >
        {prazdna !== undefined ? <option value="">{t(prazdna)}</option> : null}
        {moznosti.map((m) => (
          <option key={String(m.kod)} value={String(m.kod)}>
            {m.bezPrekladu ? m.nazov : t(m.nazov)}
          </option>
        ))}
      </select>
      {napoveda ? (
        <span className="mt-1 block text-xs text-muted-foreground">{napoveda}</span>
      ) : null}
    </label>
  );
}

export function Zaskrtavacie({
  nazov,
  hodnota,
  zmen,
  napoveda,
}: {
  nazov: string;
  hodnota: boolean | null | undefined;
  zmen: (v: boolean) => void;
  napoveda?: ReactNode;
}) {
  const { t } = useT();
  return (
    <label className="flex min-w-0 items-start gap-2 text-sm">
      <input
        type="checkbox"
        checked={Boolean(hodnota)}
        onChange={(e) => zmen(e.target.checked)}
        className="mt-0.5 h-4 w-4 shrink-0 rounded border-input"
      />
      <span className="min-w-0">
        {t(nazov)}
        {napoveda ? <span className="block text-xs text-muted-foreground">{napoveda}</span> : null}
      </span>
    </label>
  );
}

/** Formát sumy v eurách podľa jazyka. */
export function eur(n: number | null | undefined, lokal: string): string {
  return new Intl.NumberFormat(lokal, { style: "currency", currency: "EUR" }).format(
    Number(n) || 0,
  );
}
