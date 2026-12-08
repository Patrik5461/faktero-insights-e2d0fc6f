import { Check, CheckCheck, EyeOff } from "lucide-react";
import { useT } from "@/lib/i18n/useT";
import { lokalJazyka } from "@/lib/i18n/jazyk";
import { cn } from "@/lib/utils";
import type { PoExporte } from "@/hooks/usePoExporte";

/*
  Doklady po exporte do účtovníctva (Timotea 8. 12. 2026): súhrn nad zoznamom
  a štítok s fajkou v riadku. Logika je v `lib/faktero/po-exporte.ts`,
  pamäť v `hooks/usePoExporte.ts`.
*/

function textDokladov(n: number) {
  return n === 1
    ? "Exportovaný {n} doklad"
    : n >= 2 && n <= 4
      ? "Exportované {n} doklady"
      : "Exportovaných {n} dokladov";
}

/** „Exportovaných 12 dokladov — skontrolované 5 z 12“ + Skryť skontrolované. */
export function PoExportePas({ po }: { po: PoExporte }) {
  const { t } = useT();
  const { pocet, skontrolovane, vsetkySkontrolovane } = po.suhrn;
  if (!pocet) return null;
  return (
    <div
      role="status"
      data-po-exporte
      className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200"
    >
      <CheckCheck className="h-4 w-4 shrink-0" aria-hidden />
      <span className="min-w-0 font-medium">
        {t(textDokladov(pocet), { n: pocet })} —{" "}
        {t("skontrolované {k} z {n}", { k: skontrolovane, n: pocet })}
      </span>
      <span className="min-w-0 text-xs text-emerald-800/80 dark:text-emerald-300/80">
        {vsetkySkontrolovane
          ? t("Všetky sú prejdené — skryte ich zo zoznamu.")
          : t("Ostávajú v zozname, kým ich neoznačíte fajkou alebo neotvoríte. Znova exportovať sa nedajú.")}
        {po.lenLokalne ? " " + t("(pamätá si to len tento prehliadač)") : ""}
      </span>
      <button
        type="button"
        onClick={() => void po.skryt()}
        disabled={!skontrolovane}
        className="ml-auto inline-flex items-center gap-1.5 rounded-md border border-emerald-400 bg-white px-2.5 py-1 text-xs font-medium text-emerald-800 hover:bg-emerald-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-emerald-700 dark:bg-emerald-950 dark:text-emerald-200 dark:hover:bg-emerald-900"
      >
        <EyeOff className="h-3.5 w-3.5" aria-hidden />
        {t("Skryť skontrolované")}
      </button>
    </div>
  );
}

/**
 * Zelený štítok „Exportované teraz · 14:32“ a fajka „skontrolované“ v riadku.
 * Doklad, ktorý medzi práve exportovanými nie je, nevykreslí nič.
 */
export function StitokPoExporte({ po, id, className }: { po: PoExporte; id: string; className?: string }) {
  const { t, jazyk } = useT();
  const p = po.polozka(id);
  if (!p) return null;
  const d = new Date(p.kedy);
  const lokal = lokalJazyka(jazyk);
  const dnes = d.toDateString() === new Date().toDateString();
  const cas = dnes
    ? d.toLocaleTimeString(lokal, { hour: "2-digit", minute: "2-digit" })
    : d.toLocaleString(lokal, { day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" });
  const popis = p.skontrolovane
    ? t("Skontrolované po exporte — zruší sa kliknutím")
    : t("Označiť ako skontrolované po exporte");
  return (
    <span
      className={cn("inline-flex shrink-0 items-center gap-1 align-middle", className)}
      // Klik na štítok/fajku nesmie otvoriť doklad (riadok je klikateľný).
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
    >
      <span
        data-po-exporte-stitok
        title={t("Exportované do účtovníctva {kedy}", { kedy: d.toLocaleString(lokal) })}
        className={cn(
          "inline-flex items-center whitespace-nowrap rounded-full px-1.5 py-0.5 text-[11px] font-medium leading-none",
          p.skontrolovane
            ? "bg-emerald-50 text-emerald-700/70 dark:bg-emerald-950/30 dark:text-emerald-300/70"
            : "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-200",
        )}
      >
        {t("Exportované teraz")} · {cas}
      </span>
      <button
        type="button"
        role="checkbox"
        aria-checked={p.skontrolovane}
        aria-label={popis}
        title={popis}
        onClick={() => void po.oznac(id, !p.skontrolovane)}
        className={cn(
          "inline-flex h-5 w-5 items-center justify-center rounded-full border transition-colors",
          p.skontrolovane
            ? "border-emerald-600 bg-emerald-600 text-white dark:border-emerald-500 dark:bg-emerald-500"
            : "border-emerald-400 bg-white text-emerald-300 hover:text-emerald-600 dark:border-emerald-700 dark:bg-transparent dark:text-emerald-800 dark:hover:text-emerald-400",
        )}
      >
        <Check className="h-3.5 w-3.5" aria-hidden />
      </button>
    </span>
  );
}
