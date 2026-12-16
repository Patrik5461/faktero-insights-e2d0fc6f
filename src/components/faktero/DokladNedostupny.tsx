import { useEffect } from "react";
import { vynutSvetlyMotiv } from "@/lib/faktero/motiv";
import { DOKLAD_NEDOSTUPNY } from "@/lib/faktero/vystup";
import { useT } from "@/lib/i18n/useT";

/**
 * Verejný odkaz (faktúra, ponuka, samofaktúra, prílohy) firmy, ktorá nemá
 * povolené odosielanie dokladov. Návštevník nesmie zistiť nič o doklade ani o
 * predplatnom vystaviteľa — len neutrálnu vetu.
 */
export function DokladNedostupny() {
  const { t } = useT();
  useEffect(() => vynutSvetlyMotiv(), []);
  return (
    <div className="min-h-screen bg-muted/30 px-4 py-10">
      <div className="mx-auto max-w-xl rounded-2xl border border-border bg-card p-6 shadow-sm sm:p-8">
        <h1 className="text-xl font-semibold">{t("Doklad nie je dostupný")}</h1>
        <p className="mt-2 text-sm text-muted-foreground">{t(DOKLAD_NEDOSTUPNY)}</p>
      </div>
    </div>
  );
}
