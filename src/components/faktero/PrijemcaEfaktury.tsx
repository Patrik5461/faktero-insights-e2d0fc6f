import { AlertTriangle, BadgeCheck, Loader2 } from "lucide-react";
import { useT } from "@/lib/i18n/useT";
import type { EfakturaStav } from "@/lib/faktero/efaktura/efaktura-odberatela";

/** Výsledok `overPrijemcuFakturyFn` v okne odoslania. */
export type StavPrijemcu =
  | { druh: "nacitavam" }
  | { druh: "zlyhalo" }
  | {
      druh: "hotovo";
      test: boolean;
      peppolId: string | null;
      stav: EfakturaStav | null;
      poskytovatel: string | null;
    };

/**
 * Prijme odberateľ eFaktúru? — riadok v okne odoslania (web aj appka).
 * Pri „nie“ jasné upozornenie a zaškrtnutie „Napriek tomu odoslať“ (overenie
 * môže byť staršie než registrácia odberateľa). Výpadok overenia odoslanie
 * neblokuje — ePošták príjemcu overí pri odoslaní znova.
 */
export function PrijemcaEfaktury({
  stav,
  napriekTomu,
  onNapriekTomu,
  zaneprazdnene,
}: {
  stav: StavPrijemcu;
  napriekTomu: boolean;
  onNapriekTomu: (v: boolean) => void;
  zaneprazdnene?: boolean;
}) {
  const { t } = useT();
  if (stav.druh === "nacitavam") {
    return (
      <p className="inline-flex items-center gap-1.5 text-xs text-muted-foreground" data-prijemca="nacitavam">
        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
        {t("Overujem, či odberateľ prijíma eFaktúru…")}
      </p>
    );
  }
  if (stav.druh === "zlyhalo" || stav.test || !stav.stav) return null;
  if (stav.stav === "ano") {
    return (
      <p
        className="flex min-w-0 flex-wrap items-center gap-1.5 text-xs text-emerald-700 dark:text-emerald-400"
        data-prijemca="ano"
      >
        <BadgeCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span className="min-w-0 break-words">
          {stav.poskytovatel
            ? t("Odberateľ prijíma eFaktúru (poskytovateľ {p}).", { p: stav.poskytovatel })
            : t("Odberateľ prijíma eFaktúru.")}
        </span>
      </p>
    );
  }
  if (stav.stav === "nie") {
    return (
      <div
        role="alert"
        data-prijemca="nie"
        className="space-y-2 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm"
      >
        <p className="flex items-start gap-2 text-destructive">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="min-w-0 break-words">
            {t(
              "Odberateľ nie je v sieti Peppol ({id}) — eFaktúra sa mu nedoručí. Pošlite mu faktúru e-mailom.",
              { id: stav.peppolId ?? "—" },
            )}
          </span>
        </p>
        <label className="flex items-start gap-2 text-xs">
          <input
            type="checkbox"
            className="mt-0.5"
            checked={napriekTomu}
            disabled={zaneprazdnene}
            onChange={(e) => onNapriekTomu(e.target.checked)}
          />
          <span>{t("Napriek tomu odoslať eFaktúrou (odberateľ sa práve zaregistroval)")}</span>
        </label>
      </div>
    );
  }
  return (
    <p className="text-xs text-muted-foreground" data-prijemca={stav.stav}>
      {t("Nepodarilo sa overiť, či odberateľ prijíma eFaktúru — overí sa ešte pri odoslaní.")}
    </p>
  );
}
