import { CheckCircle2, Info, Loader2 } from "lucide-react";
import type { StavDohladania } from "@/hooks/useDohladaniePartnera";
import { useT } from "@/lib/i18n/useT";

/** Nenápadný riadok o dohľadaní nového partnera podľa IČO / DIČ. */
export function StavDohladaniaPartnera({ s, className }: { s: StavDohladania; className?: string }) {
  const { t } = useT();
  if (s.stav === "nic") return null;
  const obal = `flex items-start gap-1.5 text-xs ${className ?? ""}`;
  if (s.stav === "hladam")
    return (
      <p role="status" className={`${obal} text-muted-foreground`}>
        <Loader2 className="mt-0.5 h-3.5 w-3.5 shrink-0 animate-spin" />
        {t("Hľadám firmu v registri…")}
      </p>
    );
  if (s.stav === "ok")
    return (
      <p role="status" className={`${obal} text-muted-foreground`}>
        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
        {s.ucty > 0
          ? t("Údaje sme doplnili z registra a účet zo zoznamu Finančnej správy. Skontrolujte ich.")
          : t("Údaje sme doplnili z registra. Skontrolujte ich.")}
      </p>
    );
  return (
    <p role="status" className={`${obal} text-muted-foreground`}>
      <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
      {s.stav === "nenajdene"
        ? t("V registri sme firmu nenašli — doplňte názov a adresu ručne.")
        : t("Register teraz neodpovedá — doplňte názov ručne alebo skúste Načítať.")}
    </p>
  );
}
