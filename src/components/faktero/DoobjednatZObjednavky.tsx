import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, PackagePlus, Truck } from "lucide-react";
import { ResponsiveDialog } from "@/components/faktero/ResponsiveDialog";
import { SekundarnaAkcia } from "@/components/faktero/DocumentDetailHeader";
import { navrhDoobjednaniaZPrijatej } from "@/lib/faktero/doobjednanie-z-objednavky.functions";
import { formatujCislo } from "@/lib/faktero/mena";
import { useT } from "@/lib/i18n/useT";

/** Hodnota `?dodavatel=` pre karty bez dodávateľa. */
export const BEZ_DODAVATELA = "bez";

/**
 * Doobjednanie tovaru, ktorý chýba na prijatú objednávku od odberateľa.
 *
 * Tlačidlo do `secondaryActions` hlavičky detailu objednávky; otvorí návrh
 * rozdelený podľa dodávateľa skladovej karty (objednané − disponibilné na
 * sklade − už objednané u dodávateľa). Pri každom dodávateľovi vedie
 * „Vytvoriť objednávku“ na formulár novej objednávky dodávateľovi
 * s predvyplnenými položkami — nič sa neuloží bez človeka.
 */
export function DoobjednatZObjednavky({
  companyId,
  salesOrderId,
}: {
  companyId: string;
  salesOrderId: string;
}) {
  const { t } = useT();
  const nav = useNavigate();
  const nacitaj = useServerFn(navrhDoobjednaniaZPrijatej);
  const [otvorene, setOtvorene] = useState(false);
  const [navrh, setNavrh] = useState<any>(null);
  const [chyba, setChyba] = useState<string | null>(null);
  const [nacitavam, setNacitavam] = useState(false);

  async function otvor() {
    setOtvorene(true);
    setNacitavam(true);
    setChyba(null);
    try {
      setNavrh(await nacitaj({ data: { company_id: companyId, sales_order_id: salesOrderId } }));
    } catch (e: any) {
      setChyba(e?.message ?? t("Návrh sa nepodarilo načítať"));
    } finally {
      setNacitavam(false);
    }
  }

  const skupiny: any[] = navrh?.skupiny ?? [];

  return (
    <>
      <SekundarnaAkcia
        ikona={PackagePlus}
        label={t("Doobjednať chýbajúci tovar")}
        title={t("Návrh objednávok u dodávateľov na tovar, ktorý na túto objednávku chýba")}
        onClick={otvor}
      />
      <ResponsiveDialog
        open={otvorene}
        onOpenChange={setOtvorene}
        title={t("Doobjednať chýbajúci tovar")}
        description={t(
          "Chýba = objednané − disponibilné na sklade (bez rezervácií pre iné doklady) − už objednané u dodávateľa.",
        )}
        className="sm:max-w-2xl"
      >
        {nacitavam ? (
          <div className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> {t("Načítavam…")}
          </div>
        ) : chyba ? (
          <p className="py-4 text-sm text-destructive">{chyba}</p>
        ) : skupiny.length === 0 ? (
          <p className="py-4 text-sm text-muted-foreground">
            {t("Všetok tovar z objednávky je na sklade alebo už objednaný — nie je čo doobjednať.")}
          </p>
        ) : (
          <div className="space-y-5">
            {skupiny.map((s) => (
              <section key={s.supplier_id ?? BEZ_DODAVATELA} className="rounded-lg border border-border">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-3 py-2">
                  <h3 className="min-w-0 text-sm font-semibold [overflow-wrap:anywhere]">
                    <Truck className="mr-1.5 inline h-4 w-4 align-[-3px] text-muted-foreground" />
                    {s.supplier_name ?? t("Bez dodávateľa na skladovej karte")}
                  </h3>
                  <button
                    type="button"
                    onClick={() =>
                      nav({
                        to: "/sklad/objednavky/nova",
                        search: {
                          doobjednat: salesOrderId,
                          dodavatel: s.supplier_id ?? BEZ_DODAVATELA,
                        },
                      })
                    }
                    className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-sm font-semibold text-primary-foreground hover:bg-primary-hover"
                  >
                    {t("Vytvoriť objednávku")}
                  </button>
                </div>
                <div className="overflow-x-auto px-3 py-1">
                  <table className="w-full min-w-[24rem] text-left text-sm">
                    <thead className="text-xs text-muted-foreground">
                      <tr>
                        <th className="py-1 pr-2 font-semibold">{t("Položka")}</th>
                        <th className="py-1 pr-2 text-right font-semibold">{t("Treba")}</th>
                        <th className="py-1 pr-2 text-right font-semibold">{t("Disponibilné")}</th>
                        <th className="py-1 text-right font-semibold">{t("Objednať")}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {s.polozky.map((p: any) => (
                        <tr key={p.stock_item_id}>
                          <td className="py-1.5 pr-2 [overflow-wrap:anywhere]">
                            {p.sku ? `${p.sku} — ` : ""}
                            {p.nazov}
                          </td>
                          <td className="py-1.5 pr-2 text-right tabular-nums">
                            {formatujCislo(p.treba, 0, 4)} {p.unit ?? ""}
                          </td>
                          <td className="py-1.5 pr-2 text-right tabular-nums text-muted-foreground">
                            {formatujCislo(p.disponibilne, 0, 4)}
                          </td>
                          <td className="py-1.5 text-right font-semibold tabular-nums">
                            {formatujCislo(p.objednat, 0, 4)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            ))}
          </div>
        )}
      </ResponsiveDialog>
    </>
  );
}
