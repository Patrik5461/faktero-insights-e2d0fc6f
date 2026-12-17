import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { PageHeader, PageBody } from "@/components/faktero/AppShell";
import { TabulkaZoznamu } from "@/components/faktero/TabulkaZoznamu";
import { getActiveCompanyId } from "@/lib/faktero/active-company";
import { listPurchaseOrders } from "@/lib/faktero/purchase-orders.functions";
import { STAV_POPIS, type StavObjednavky } from "@/lib/faktero/objednavky-dodavatel";
import { Plus, SearchX, Truck } from "lucide-react";
import { formatovacMeny } from "@/lib/faktero/mena";
import { OdkazNaRady } from "@/components/faktero/OdkazNaRady";
import { ExportObjednavokPohoda } from "@/components/faktero/ExportObjednavokPohoda";
import { datumNaDoklade } from "@/lib/faktero/faktura-jazyk";
import { datumKurzu } from "@/lib/faktero/sklad-mena";
import { useT } from "@/lib/i18n/useT";
import { preloz } from "@/lib/i18n/jazyk";
import { DocumentListToolbar, type StlpecTriedenia } from "@/components/faktero/DocumentListToolbar";
import { TriedenaHlavicka, useTriedenieZoznamu } from "@/components/faktero/TriedenaHlavicka";
import { cisloAleboNic, type MapaTriedenia } from "@/lib/faktero/triedenie-zoznamu";
import { useListFilters, zoznamSearch } from "@/hooks/useListFilters";
import { useStrankovanie } from "@/hooks/useStrankovanie";
import { StavOdznak, tonStavu, type TonStavu } from "@/components/faktero/web/Stav";
import { NacitavanieStav } from "@/components/faktero/web/StavyObsahu";
import { KlikatelnyRiadok } from "@/components/faktero/KlikatelnyRiadok";
import { EmptyState } from "@/components/faktero/ListControls";

export const Route = createFileRoute("/_authenticated/sklad/objednavky/")({
  head: ({ match }) => ({
    meta: [{ title: preloz(match.context.jazyk, "Objednávky u dodávateľov — Faktero") }],
  }),
  validateSearch: (s: Record<string, unknown>) => ({ ...zoznamSearch(s) }),
  component: PurchaseOrdersPage,
});

/** Tón stavu objednávky (texty ostávajú zo `STAV_POPIS`). */
const TON_OBJEDNAVKY: Record<StavObjednavky, TonStavu> = {
  draft: "neutralny",
  sent: "priebeh",
  partially_received: "pozor",
  received: "uspech",
  cancelled: "zruseny",
};

/**
 * Triedenie hlavičkou (FAK-690). Zoznam sa načíta celý naraz, radí sa teda
 * v prehliadači. „Spolu“ nemá stĺpec v databáze (sčíta ho server z položiek),
 * ale na riadku je, takže sa podľa neho triediť dá. Počet položiek netriedime —
 * ako poradie nič nehovorí.
 */
const TRIEDENIE_OBJEDNAVOK: MapaTriedenia = {
  order_number: {},
  supplier_name: {},
  order_date: {},
  expected_date: {},
  /* Cudzia mena sa radí podľa sumy v mene firmy — 100 EUR nie je menej než 500 Kč. */
  total: { hodnota: (o) => cisloAleboNic(o.total_home ?? o.total) },
  status: {},
};
const STLPCE_TRIEDENIA_OBJEDNAVOK: StlpecTriedenia[] = [
  { column: "order_number", label: "Číslo" },
  { column: "supplier_name", label: "Dodávateľ" },
  { column: "order_date", label: "Vystavená" },
  { column: "expected_date", label: "Očakávaná" },
  { column: "total", label: "Spolu" },
  { column: "status", label: "Stav" },
];

function suma(n: number, mena: string) {
  return formatovacMeny(mena || "EUR", "sk-SK")(n || 0);
}

function PurchaseOrdersPage() {
  const { t } = useT();
  const fetchOrders = useServerFn(listPurchaseOrders);
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const lf = useListFilters({
    pageSizeKey: "objednavky-dodavatelom",
    // Rovnaké poradie, ako vracia `listPurchaseOrders` — šípka pri „Vystavená“.
    defaultSort: { column: "order_date", ascending: false },
  });
  // Predvolene len otvorené; „Všetky“ si načíta zo servera aj prijaté a zrušené.
  const filter: "vsetky" | "otvorene" = lf.filter("stav") === "vsetky" ? "vsetky" : "otvorene";
  const { od: obdobieOd, do: obdobieDo } = lf.rozsah("obdobie");

  const nacitaj = useCallback(() => {
    const cid = getActiveCompanyId();
    if (!cid) {
      setLoading(false);
      return;
    }
    setLoading(true);
    fetchOrders({ data: { company_id: cid, only_open: filter === "otvorene" } })
      .then((d: any) => setRows(d ?? []))
      .finally(() => setLoading(false));
  }, [fetchOrders, filter]);

  useEffect(nacitaj, [nacitaj]);

  // Hľadanie a obdobie len prechádzajú načítané objednávky.
  const hladane = lf.q.trim().toLowerCase();
  const zobrazene = useMemo(
    () =>
      rows.filter((o) => {
        if (obdobieOd && (!o.order_date || o.order_date < obdobieOd)) return false;
        if (obdobieDo && (!o.order_date || o.order_date > obdobieDo)) return false;
        if (!hladane) return true;
        return [o.order_number, o.supplier_name]
          .filter(Boolean)
          .some((v) => String(v).toLowerCase().includes(hladane));
      }),
    [rows, hladane, obdobieOd, obdobieDo],
  );
  // Zoradiť celý výber skôr, než ho stránkovanie rozkrája na strany.
  const zoradene = useTriedenieZoznamu(zobrazene, lf, TRIEDENIE_OBJEDNAVOK);
  const strankovanie = useStrankovanie(zoradene, lf);

  return (
    <>
      <PageHeader
        title={t("Objednávky u dodávateľov")}
        description={t(
          "Čo je objednané a ešte neprišlo. Otvorené objednávky sa odpočítavajú od návrhu doobjednania.",
        )}
        action={
          <div className="flex flex-wrap gap-2">
            <OdkazNaRady />
            <ExportObjednavokPohoda companyId={getActiveCompanyId()} druh="vydana" />
            <Link
              to="/sklad/objednavky/nova"
              className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary-hover"
            >
              <Plus className="h-4 w-4" /> {t("Nová objednávka")}
            </Link>
          </div>
        }
      />
      <PageBody>
        <DocumentListToolbar
          lf={lf}
          searchPlaceholder="Hľadať dodávateľa alebo číslo"
          filters={[
            {
              key: "stav",
              label: "Stav",
              type: "select",
              allLabel: "Otvorené",
              options: [{ value: "vsetky", label: "Všetky" }],
            },
            { key: "obdobie", label: "Obdobie", type: "dateRange" },
          ]}
          sortColumns={STLPCE_TRIEDENIA_OBJEDNAVOK}
        />

        {loading ? (
          <NacitavanieStav />
        ) : rows.length > 0 && zobrazene.length === 0 ? (
          <div className="rounded-xl border border-border bg-card">
            <EmptyState icon={SearchX} title="Nič nevyhovuje filtru." />
          </div>
        ) : rows.length === 0 ? (
          <div className="rounded-xl border border-border bg-card">
            <EmptyState
              icon={Truck}
              title={
                filter === "otvorene"
                  ? "Žiadna otvorená objednávka."
                  : "Zatiaľ ste nevystavili žiadnu objednávku."
              }
              action={
                <Link
                  to="/sklad/minimum"
                  className="inline-block text-sm font-semibold text-primary hover:underline"
                >
                  {t("Pozrieť, čo je pod minimom →")}
                </Link>
              }
            />
          </div>
        ) : (
          <TabulkaZoznamu>
            <table className="w-full min-w-[720px] text-sm">
              <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
                <tr>
                  <TriedenaHlavicka lf={lf} stlpec="order_number" className="p-3">{t("Číslo")}</TriedenaHlavicka>
                  <TriedenaHlavicka lf={lf} stlpec="supplier_name" className="p-3">{t("Dodávateľ")}</TriedenaHlavicka>
                  <TriedenaHlavicka lf={lf} stlpec="order_date" className="p-3">{t("Vystavená")}</TriedenaHlavicka>
                  <TriedenaHlavicka lf={lf} stlpec="expected_date" className="p-3">{t("Očakávaná")}</TriedenaHlavicka>
                  <th className="p-3 text-right">{t("Položiek")}</th>
                  <TriedenaHlavicka lf={lf} stlpec="total" className="p-3 text-right" zarovnanie="right">
                    {t("Spolu")}
                  </TriedenaHlavicka>
                  <TriedenaHlavicka lf={lf} stlpec="status" className="p-3">{t("Stav")}</TriedenaHlavicka>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {strankovanie.viditelne.map((o) => (
                  <KlikatelnyRiadok key={o.id} ciel={{ to: "/sklad/objednavky/$id", params: { id: o.id } }}>
                    <td className="whitespace-nowrap p-3">
                      <Link
                        to="/sklad/objednavky/$id"
                        params={{ id: o.id }}
                        className="cislo-dokladu text-primary hover:underline"
                      >
                        {o.order_number}
                      </Link>
                    </td>
                    <td className="max-w-[16rem] truncate p-3" title={o.supplier_name ?? undefined}>
                      {o.supplier_name ?? "—"}
                    </td>
                    <td className="whitespace-nowrap p-3 text-muted-foreground">{datumNaDoklade(o.order_date)}</td>
                    <td className="whitespace-nowrap p-3 text-muted-foreground">
                      {o.expected_date ? datumNaDoklade(o.expected_date) : "—"}
                    </td>
                    <td className="p-3 text-right tabular-nums">{o.items_count}</td>
                    <td className="p-3 text-right">
                      <span className="suma">{suma(o.total, o.currency)}</span>
                      {o.total_home != null && o.home_rate && (
                        <span
                          className="block whitespace-nowrap text-xs text-muted-foreground"
                          title={t("Informatívne podľa kurzu k {datum}", {
                            datum: datumKurzu(o.home_rate.den),
                          })}
                        >
                          ≈ {suma(o.total_home, o.home_currency)}
                        </span>
                      )}
                    </td>
                    <td className="p-3">
                      <StavOdznak ton={tonStavu(TON_OBJEDNAVKY, o.status)}>
                        {t(STAV_POPIS[o.status as StavObjednavky] ?? o.status)}
                      </StavOdznak>
                    </td>
                  </KlikatelnyRiadok>
                ))}
              </tbody>
            </table>
          </TabulkaZoznamu>
        )}
        {!loading && strankovanie.stranky()}
      </PageBody>
    </>
  );
}
