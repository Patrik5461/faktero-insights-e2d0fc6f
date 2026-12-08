import { createFileRoute } from "@tanstack/react-router";
import { hodnotaPohybu, hraniceDniPohybov, pohybDelta, pohybText } from "@/lib/faktero/stock-pohyb";
import { poDavkach } from "@/lib/faktero/strankovanie";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { getActiveCompanyId } from "@/lib/faktero/active-company";
import { PageHeader, PageBody } from "@/components/faktero/AppShell";
import { Link } from "@tanstack/react-router";
import { KlikatelnyRiadok } from "@/components/faktero/KlikatelnyRiadok";
import {
  Download,
  ChevronDown,
  Plus,
  ArrowDownToLine,
  ArrowUpFromLine,
  ArrowLeftRight,
} from "lucide-react";
import { downloadCsv, downloadXlsx, type ExportRow } from "@/lib/faktero/export-helpers";
import { toast } from "sonner";
import { useMenaFirmy } from "@/lib/faktero/krajina-firmy";
import { formatujJednotkovuCenu, formatujMenu } from "@/lib/faktero/mena";
import { useT } from "@/lib/i18n/useT";
import { StavOdznak } from "@/components/faktero/web/Stav";
import { NacitavanieStav } from "@/components/faktero/web/StavyObsahu";
import { EmptyState } from "@/components/faktero/ListControls";
import { preloz } from "@/lib/i18n/jazyk";
import { CenaVMeneDokladu, majuCudziuMenu } from "@/components/faktero/CenaVMeneDokladu";

import { useListFilters, zoznamSearch, type ListSearch } from "@/hooks/useListFilters";
import { useStrankovanie } from "@/hooks/useStrankovanie";
export const Route = createFileRoute("/_authenticated/sklad/pohyby/")({
  head: ({ match }) => ({
    meta: [{ title: preloz(match.context.jazyk, "Skladové pohyby — Faktero") }],
  }),
  validateSearch: (s: Record<string, unknown>): { stock_item_id?: string } & ListSearch => ({
    ...zoznamSearch(s),
    stock_item_id: typeof s.stock_item_id === "string" ? s.stock_item_id : undefined,
  }),
  component: MovementsPage,
});

/** Zoznam ukáže najviac toľko pohybov; pri dosiahnutí stropu to povie (SA-13b). */
const LIMIT_POHYBOV = 1000;

const TYPE_LABEL: Record<string, string> = {
  prijem: "Príjem",
  vydaj: "Výdaj",
  oprava: "Oprava",
  inventura: "Inventúra",
  faktura: "Faktúra",
  dobropis: "Dobropis",
};

function MovementsPage() {
  const { t } = useT();
  const mena = useMenaFirmy();
  const { stock_item_id } = Route.useSearch();
  const [rows, setRows] = useState<any[]>([]);
  const [items, setItems] = useState<Record<string, any>>({});
  const [warehouses, setWarehouses] = useState<Record<string, string>>({});
  const [allWarehouses, setAllWarehouses] = useState<Array<{ id: string; name: string }>>([]);
  const [products, setProducts] = useState<Record<string, { name: string }>>({});
  const [profiles, setProfiles] = useState<Record<string, string>>({});
  const [invoices, setInvoices] = useState<Record<string, { id: string; number: string }>>({});
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<string>("");
  const [warehouseFilter, setWarehouseFilter] = useState<string>("");
  const [dateFrom, setDateFrom] = useState<string>("");
  const [dateTo, setDateTo] = useState<string>("");
  const [productSearch, setProductSearch] = useState<string>("");
  const [exportOpen, setExportOpen] = useState(false);
  const [newOpen, setNewOpen] = useState(false);

  useEffect(() => {
    const cid = getActiveCompanyId();
    if (!cid) return;
    setLoading(true);
    (async () => {
      let q = supabase
        .from("stock_movements")
        .select("*")
        .eq("company_id", cid)
        .order("created_at", { ascending: false })
        .limit(LIMIT_POHYBOV);
      if (filter) q = q.eq("type", filter as any);
      if (stock_item_id) q = q.eq("stock_item_id", stock_item_id);
      if (warehouseFilter) q = q.eq("warehouse_id", warehouseFilter);
      const hranice = hraniceDniPohybov(dateFrom, dateTo);
      if (hranice.od) q = q.gte("created_at", hranice.od);
      if (hranice.po) q = q.lte("created_at", hranice.po);
      const { data } = await q;
      setRows(data ?? []);
      const ids = Array.from(new Set((data ?? []).map((r: any) => r.stock_item_id)));
      if (ids.length) {
        // Po dávkach — tisíc id v jednom `.in()` je na URL pridlhé.
        const si = await poDavkach<any>(ids as string[], (kus) =>
          supabase.from("stock_items").select("id, sku, product_id").in("id", kus),
        ).catch(() => [] as any[]);
        const m: Record<string, any> = {};
        (si ?? []).forEach((x: any) => {
          m[x.id] = x;
        });
        setItems(m);
        const prodIds = Array.from(
          new Set((si ?? []).map((x: any) => x.product_id).filter(Boolean)),
        );
        if (prodIds.length) {
          const pr = await poDavkach<any>(prodIds as string[], (kus) =>
            supabase.from("products").select("id, name").in("id", kus),
          ).catch(() => [] as any[]);
          const pm: Record<string, { name: string }> = {};
          (pr ?? []).forEach((p: any) => {
            pm[p.id] = { name: p.name };
          });
          setProducts(pm);
        } else setProducts({});
      } else {
        setItems({});
        setProducts({});
      }
      const { data: whAll } = await supabase
        .from("warehouses")
        .select("id, name")
        .eq("company_id", cid)
        .order("created_at");
      setAllWarehouses(whAll ?? []);
      const wm: Record<string, string> = {};
      (whAll ?? []).forEach((w: any) => {
        wm[w.id] = w.name;
      });
      setWarehouses(wm);
      const userIds = Array.from(
        new Set((data ?? []).map((r: any) => r.created_by).filter(Boolean)),
      );
      if (userIds.length) {
        const { data: profs } = await supabase
          .from("profiles")
          .select("id, full_name, email")
          .in("id", userIds);
        const pm: Record<string, string> = {};
        (profs ?? []).forEach((p: any) => {
          pm[p.id] = p.full_name || p.email || "";
        });
        setProfiles(pm);
      }
      const invIds = Array.from(
        new Set(
          (data ?? [])
            .filter((r: any) => r.reference_type === "invoice" && r.reference_id)
            .map((r: any) => r.reference_id),
        ),
      );
      if (invIds.length) {
        const { data: inv } = await supabase
          .from("invoices")
          .select("id, invoice_number")
          .in("id", invIds);
        const im: Record<string, { id: string; number: string }> = {};
        (inv ?? []).forEach((i: any) => {
          im[i.id] = { id: i.id, number: i.invoice_number };
        });
        setInvoices(im);
      } else setInvoices({});
      setLoading(false);
    })();
  }, [filter, stock_item_id, warehouseFilter, dateFrom, dateTo]);

  /** Názov tovaru ku karte; bez názvu aspoň kód. */
  function nazovPolozky(id: string): string | null {
    const si = items[id];
    if (!si) return null;
    return (si.product_id ? products[si.product_id]?.name : null) ?? si.sku ?? null;
  }

  const visibleRows = rows.filter((m) => {
    if (!productSearch) return true;
    const q = productSearch.toLowerCase();
    const si = items[m.stock_item_id];
    const prodName = si?.product_id ? (products[si.product_id]?.name ?? "") : "";
    return (si?.sku ?? "").toLowerCase().includes(q) || prodName.toLowerCase().includes(q);
  });
  const lf = useListFilters({ pageSizeKey: "sklad-pohyby" });
  const { viditelne, stranky } = useStrankovanie(visibleRows, lf, {
    reset: [filter, stock_item_id, warehouseFilter, dateFrom, dateTo, productSearch],
  });
  /* Stĺpec „Cena v mene dokladu“ len vtedy, keď je čo ukázať (dodací list v cudzej mene). */
  const sCudzouMenou = majuCudziuMenu(viditelne);
  const stlpcov = sCudzouMenou ? 9 : 8;

  async function exportMovements(format: "csv" | "xlsx") {
    setExportOpen(false);
    if (!visibleRows.length) return toast.error(t("Žiadne dáta na export."));
    const headers = [
      "Dátum",
      "Typ pohybu",
      "Produkt",
      "SKU",
      "Sklad",
      "Množstvo",
      "Jednotková cena",
      "Celková hodnota",
      "Mena dokladu",
      "Cena v mene dokladu",
      "Kurz",
      "Referencia",
      "Poznámka",
      "Vytvoril",
    ].map((h) => t(h));
    const data: ExportRow[] = visibleRows.map((m) => {
      const si = items[m.stock_item_id];
      const prodName = si?.product_id ? (products[si.product_id]?.name ?? "") : "";
      const refLabel =
        m.reference_type === "invoice" && invoices[m.reference_id]
          ? t("Faktúra {cislo}", { cislo: invoices[m.reference_id].number })
          : (m.reference_type ?? "");
      return {
        [t("Dátum")]: new Date(m.created_at).toLocaleString("sk-SK"),
        [t("Typ pohybu")]: t(TYPE_LABEL[m.type] ?? m.type),
        [t("Produkt")]: prodName,
        [t("SKU")]: si?.sku ?? "",
        [t("Sklad")]: warehouses[m.warehouse_id] ?? "",
        // Do exportu ide množstvo so znamienkom — inak sa výdaj a príjem
        // v tabuľkovom procesore sčítajú ako dva prírastky.
        [t("Množstvo")]: pohybDelta(m.type, m.quantity),
        [t("Jednotková cena")]: Number(m.unit_cost ?? m.unit_price),
        [t("Celková hodnota")]: hodnotaPohybu(m),
        [t("Mena dokladu")]: m.currency ?? "",
        [t("Cena v mene dokladu")]:
          m.currency && m.unit_price_currency != null ? Number(m.unit_price_currency) : "",
        [t("Kurz")]: m.currency && m.exchange_rate != null ? Number(m.exchange_rate) : "",
        [t("Referencia")]: refLabel,
        [t("Poznámka")]: m.note ?? "",
        [t("Vytvoril")]: profiles[m.created_by] ?? "",
      };
    });
    const base = `pohyby-${new Date().toISOString().slice(0, 10)}`;
    if (format === "csv") downloadCsv(base, headers, data);
    else await downloadXlsx(base, headers, data, t("Pohyby"));
    toast.success(t("Exportované {n} riadkov.", { n: data.length }));
  }

  return (
    <>
      <PageHeader
        title={t("Skladové pohyby")}
        description={t("História všetkých pohybov skladu.")}
        action={
          <div className="flex flex-wrap gap-2">
            <div className="relative">
              <button
                onClick={() => setExportOpen((o) => !o)}
                aria-haspopup="menu"
                aria-expanded={exportOpen}
                className="inline-flex items-center gap-2 rounded-md border border-input bg-card px-3 py-2 text-sm font-semibold hover:bg-secondary"
              >
                <Download className="h-4 w-4" /> {t("Export pohybov")}{" "}
                <ChevronDown className="h-3 w-3" />
              </button>
              {exportOpen && (
                <div
                  role="menu"
                  className="absolute right-0 z-20 mt-1 w-44 rounded-lg border border-border bg-popover p-1 shadow-lg"
                >
                  <button
                    onClick={() => exportMovements("csv")}
                    className="block w-full rounded px-3 py-2 text-left text-sm hover:bg-muted"
                  >
                    CSV (.csv)
                  </button>
                  <button
                    onClick={() => exportMovements("xlsx")}
                    className="block w-full rounded px-3 py-2 text-left text-sm hover:bg-muted"
                  >
                    Excel (.xlsx)
                  </button>
                </div>
              )}
            </div>
            <div className="relative">
              <button
                onClick={() => setNewOpen((o) => !o)}
                aria-haspopup="menu"
                aria-expanded={newOpen}
                className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:opacity-90"
              >
                <Plus className="h-4 w-4" /> {t("Nový pohyb")} <ChevronDown className="h-3 w-3" />
              </button>
              {newOpen && (
                <div
                  role="menu"
                  className="absolute right-0 z-20 mt-1 w-48 rounded-lg border border-border bg-popover p-1 shadow-lg"
                >
                  <Link
                    to="/sklad/prijem"
                    onClick={() => setNewOpen(false)}
                    className="flex items-center gap-2 rounded px-3 py-2 text-left text-sm hover:bg-muted"
                  >
                    <ArrowDownToLine className="h-4 w-4 text-[var(--stav-uspech-text)]" />{" "}
                    {t("Príjem")}
                  </Link>
                  <Link
                    to="/sklad/vydaj"
                    onClick={() => setNewOpen(false)}
                    className="flex items-center gap-2 rounded px-3 py-2 text-left text-sm hover:bg-muted"
                  >
                    <ArrowUpFromLine className="h-4 w-4 text-destructive" /> {t("Výdaj")}
                  </Link>
                  <Link
                    to="/sklad/presuny/nova"
                    onClick={() => setNewOpen(false)}
                    className="flex items-center gap-2 rounded px-3 py-2 text-left text-sm hover:bg-muted"
                  >
                    <ArrowLeftRight className="h-4 w-4 text-primary" /> {t("Presun")}
                  </Link>
                </div>
              )}
            </div>
          </div>
        }
      />
      <PageBody>
        {rows.length >= LIMIT_POHYBOV && (
          <div
            role="status"
            className="mb-3 rounded-md border border-warning/30 bg-warning/10 px-3 py-2 text-xs text-foreground"
          >
            {t(
              "Zobrazených je prvých {n} pohybov. Staršie nájdete po zúžení filtra (dátum, typ, sklad).",
              {
                n: LIMIT_POHYBOV,
              },
            )}
          </div>
        )}
        <div className="mb-4 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center sm:gap-3">
          <select
            aria-label={t("Typ pohybu")}
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm sm:w-auto"
          >
            <option value="">{t("Všetky typy")}</option>
            {Object.entries(TYPE_LABEL).map(([k, v]) => (
              <option key={k} value={k}>
                {t(v)}
              </option>
            ))}
          </select>
          <select
            aria-label={t("Sklad")}
            value={warehouseFilter}
            onChange={(e) => setWarehouseFilter(e.target.value)}
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm sm:w-auto"
          >
            <option value="">{t("Všetky sklady")}</option>
            {allWarehouses.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </select>
          <label className="flex min-w-0 items-center gap-2 text-sm font-medium text-muted-foreground">
            {t("Od")}{" "}
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="min-w-0 flex-1 rounded-md border border-input bg-background px-2 py-2 text-sm sm:flex-none"
            />
          </label>
          <label className="flex min-w-0 items-center gap-2 text-sm font-medium text-muted-foreground">
            {t("Do")}{" "}
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="min-w-0 flex-1 rounded-md border border-input bg-background px-2 py-2 text-sm sm:flex-none"
            />
          </label>
          <input
            value={productSearch}
            onChange={(e) => setProductSearch(e.target.value)}
            placeholder={t("Hľadať názov alebo kód…")}
            className="col-span-2 w-full rounded-md border border-input bg-background px-3 py-2 text-sm sm:w-56"
          />
          {stock_item_id && (
            <div className="col-span-2 inline-flex min-w-0 flex-wrap items-center gap-2 rounded-md border border-primary/30 bg-primary/10 px-3 py-1.5 text-xs font-medium">
              {t("Filter: skladová karta")}{" "}
              {nazovPolozky(stock_item_id) ?? `${stock_item_id.slice(0, 8)}…`}
              <Link to="/sklad/pohyby" className="font-semibold text-primary hover:underline">
                × {t("zrušiť")}
              </Link>
            </div>
          )}
        </div>
        {/* Desktop table */}
        <div className="hidden md:block overflow-x-auto rounded-xl border border-border bg-card">
          <table className="w-full text-sm">
            <thead className="bg-muted/40 text-left text-xs font-semibold text-muted-foreground">
              <tr>
                <th className="p-3">{t("Dátum")}</th>
                <th className="p-3">{t("Typ")}</th>
                <th className="p-3">{t("Položka")}</th>
                <th className="p-3">{t("Sklad")}</th>
                <th className="p-3 text-right">{t("Množstvo")}</th>
                {sCudzouMenou && (
                  <th className="p-3 text-right">{t("Cena v mene dokladu")}</th>
                )}
                <th className="p-3 text-right">
                  {sCudzouMenou ? t("Cena v {mena}", { mena: mena.kod }) : t("Cena/MJ")}
                </th>
                <th className="p-3 text-right">{t("Hodnota")}</th>
                <th className="p-3">{t("Zdroj")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {loading && (
                <tr>
                  <td colSpan={stlpcov} className="p-0">
                    <NacitavanieStav />
                  </td>
                </tr>
              )}
              {!loading && visibleRows.length === 0 && (
                <tr>
                  <td colSpan={stlpcov} className="p-0">
                    <EmptyState title="Žiadne pohyby." />
                  </td>
                </tr>
              )}
              {viditelne.map((m) => (
                <KlikatelnyRiadok key={m.id} ciel={{ to: "/sklad/pohyby/$id", params: { id: m.id } }}>
                  <td className="p-3 whitespace-nowrap tabular-nums text-muted-foreground">
                    {new Date(m.created_at).toLocaleString("sk-SK")}
                  </td>
                  <td className="p-3 whitespace-nowrap font-medium">
                    {t(TYPE_LABEL[m.type] ?? m.type)}
                  </td>
                  <td className="p-3 min-w-0 max-w-[22rem]">
                    <div className="truncate font-medium">
                      {nazovPolozky(m.stock_item_id) ?? m.stock_item_id.slice(0, 8)}
                    </div>
                    {items[m.stock_item_id]?.sku &&
                      nazovPolozky(m.stock_item_id) !== items[m.stock_item_id]?.sku && (
                        <div className="whitespace-nowrap text-xs text-muted-foreground">
                          {items[m.stock_item_id].sku}
                        </div>
                      )}
                  </td>
                  <td className="p-3 text-muted-foreground">{warehouses[m.warehouse_id] ?? "—"}</td>
                  <td
                    className={`p-3 text-right suma ${pohybDelta(m.type, m.quantity) >= 0 ? "text-[var(--stav-uspech-text)]" : "text-destructive"}`}
                  >
                    {pohybText(m.type, m.quantity)}
                  </td>
                  {sCudzouMenou && (
                    <td className="p-3 text-right tabular-nums whitespace-nowrap">
                      <CenaVMeneDokladu pohyb={m} />
                    </td>
                  )}
                  <td className="p-3 text-right tabular-nums whitespace-nowrap">
                    {m.unit_cost != null ? formatujJednotkovuCenu(m.unit_cost, mena.kod) : "—"}
                  </td>
                  <td className="p-3 text-right suma">
                    {formatujMenu(hodnotaPohybu(m), mena.kod)}
                  </td>
                  <td className="p-3 max-w-[16rem] text-xs">
                    {(m.source_document_type === "invoice" || m.reference_type === "invoice") &&
                    (m.source_document_id || m.reference_id) &&
                    invoices[m.source_document_id ?? m.reference_id] ? (
                      <Link
                        to="/faktury/$id"
                        params={{ id: invoices[m.source_document_id ?? m.reference_id].id }}
                        className="stav stav-maly hover:underline"
                      >
                        {t("Faktúra {cislo}", {
                          cislo: invoices[m.source_document_id ?? m.reference_id].number,
                        })}
                      </Link>
                    ) : m.source_document_type === "self_billing" && m.source_document_id ? (
                      <Link
                        to="/prijate-faktury/$id"
                        params={{ id: m.source_document_id }}
                        className="stav stav-maly hover:underline"
                      >
                        {t("Samofaktúra")}
                      </Link>
                    ) : m.source_document_type ? (
                      <span className="stav stav-maly">
                        {t(
                          (
                            {
                              receipt_note: "Príjemka",
                              issue_note: "Výdajka",
                              manual: "Manuálne",
                              inventory: "Inventúra",
                            } as Record<string, string>
                          )[m.source_document_type] ?? m.source_document_type,
                        )}
                      </span>
                    ) : m.note ? null : (
                      <span className="text-muted-foreground">—</span>
                    )}
                    {m.note && <div className="mt-1 truncate text-muted-foreground">{m.note}</div>}
                  </td>
                </KlikatelnyRiadok>
              ))}
            </tbody>
          </table>
        </div>

        {/* Mobile cards */}
        <div className="md:hidden space-y-2">
          {loading && (
            <div className="rounded-xl border border-border bg-card">
              <NacitavanieStav />
            </div>
          )}
          {!loading && visibleRows.length === 0 && (
            <div className="rounded-xl border border-border bg-card">
              <EmptyState title="Žiadne pohyby." />
            </div>
          )}
          {viditelne.map((m) => (
            <Link
              key={m.id}
              to="/sklad/pohyby/$id"
              params={{ id: m.id }}
              className="block rounded-xl border border-border bg-card p-4 hover:bg-muted/30"
            >
              <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                <span className="whitespace-nowrap tabular-nums">
                  {new Date(m.created_at).toLocaleString("sk-SK")}
                </span>
                <StavOdznak ton="neutralny" maly>
                  {t(TYPE_LABEL[m.type] ?? m.type)}
                </StavOdznak>
              </div>
              <div className="mt-2 flex items-center justify-between gap-3">
                <div className="min-w-0 break-words font-medium">
                  {nazovPolozky(m.stock_item_id) ?? m.stock_item_id.slice(0, 8)}
                  {items[m.stock_item_id]?.sku &&
                    nazovPolozky(m.stock_item_id) !== items[m.stock_item_id]?.sku && (
                      <span className="ml-1 whitespace-nowrap text-xs font-normal text-muted-foreground">
                        {items[m.stock_item_id].sku}
                      </span>
                    )}
                </div>
                <div
                  className={
                    pohybDelta(m.type, m.quantity) >= 0
                      ? "suma shrink-0 text-[var(--stav-uspech-text)]"
                      : "suma shrink-0 text-destructive"
                  }
                >
                  {pohybText(m.type, m.quantity)}
                </div>
              </div>
              <div className="mt-1 flex items-center justify-between gap-3 text-xs text-muted-foreground">
                <span className="min-w-0 truncate">{warehouses[m.warehouse_id] ?? "—"}</span>
                <span className="suma text-foreground">
                  {formatujMenu(hodnotaPohybu(m), mena.kod)}
                </span>
              </div>
              {m.currency && m.unit_price_currency != null && (
                <div className="mt-1 flex items-center justify-between gap-3 text-xs text-muted-foreground">
                  <span>{t("Cena v mene dokladu")}</span>
                  <span className="tabular-nums">
                    <CenaVMeneDokladu pohyb={m} /> →{" "}
                    {formatujJednotkovuCenu(m.unit_cost ?? m.unit_price, mena.kod)}
                  </span>
                </div>
              )}
              {m.note && (
                <div className="mt-1 break-words text-xs text-muted-foreground">{m.note}</div>
              )}
            </Link>
          ))}
        </div>
        {stranky()}
      </PageBody>
    </>
  );
}
