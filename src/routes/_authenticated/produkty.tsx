import { KROK_CENY, formatujCislo, formatujJednotkovuCenu } from "@/lib/faktero/mena";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { getActiveCompanyId } from "@/lib/faktero/active-company";
import { PageHeader, PageBody } from "@/components/faktero/AppShell";
import { Plus, Pencil, Trash2, RotateCcw, Package, Download, Upload } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { CennikImportOkno } from "@/components/faktero/CennikImportOkno";
import { exportCennika, exportDoCsv, exportDoXlsx } from "@/lib/faktero/cennik-import";
import { MIME_CSV, MIME_XLSX, nacitajCennikFirmy, stiahniBajty } from "@/lib/faktero/cennik-data";
import { toast } from "sonner";
import { useZatvorNaEscape } from "@/hooks/useZatvorNaEscape";
import { usePagedList } from "@/hooks/usePagedList";
import {
  Pagination,
  PageSizeSelect,
  ConfirmDialog,
  BulkBar,
  DeletedToggle,
  EmptyState,
} from "@/components/faktero/ListControls";
import { NacitavanieStav } from "@/components/faktero/web/StavyObsahu";
import { KlikatelnyRiadok } from "@/components/faktero/KlikatelnyRiadok";
import { useEffect } from "react";
import { useServerFn } from "@tanstack/react-start";
import { setProductStockTracking, zosuladPredajnuCenu } from "@/lib/faktero/stock.functions";

import { useRezimDph, useMenaFirmy } from "@/lib/faktero/krajina-firmy";
import { moznostiSadziebRezimu, zakladnaSadzbaRezimu } from "@/lib/faktero/dph-rezim";
import { colneUdajeNaZapis, jePlatnyColnyKod } from "@/lib/faktero/colny-kod";
import { VyberColnehoKodu } from "@/components/faktero/VyberColnehoKodu";
import { useT } from "@/lib/i18n/useT";
import { preloz } from "@/lib/i18n/jazyk";
export const Route = createFileRoute("/_authenticated/produkty")({
  head: ({ match }) => ({
    meta: [{ title: preloz(match.context.jazyk, "Produkty a služby — Faktero") }],
  }),
  /** `?new=1` z menu („Nový produkt“) rovno otvorí formulár. */
  validateSearch: (s: Record<string, unknown>): { new?: "1" } => ({
    new: s.new === "1" || s.new === 1 ? "1" : undefined,
  }),
  component: ProductsPage,
});

type Product = {
  id?: string;
  name: string;
  code?: string;
  description?: string;
  unit: string;
  unit_price: number;
  vat_rate: number;
  active: boolean;
  track_stock?: boolean; // virtual — mirrors stock_items.track_stock
  /** Colný kód (KN), krajina pôvodu a hmotnosť — prenesú sa do položky faktúry. */
  colny_kod?: string | null;
  krajina_povodu?: string | null;
  hmotnost_kg?: string | number | null;
};
const EMPTY: Product = {
  name: "",
  unit: "ks",
  unit_price: 0,
  vat_rate: 23,
  active: true,
  track_stock: false,
};

function ProductsPage() {
  const { t } = useT();
  const mena = useMenaFirmy();
  const list = usePagedList({ resource: "products", searchColumns: ["name", "code"] });
  /* Sadzby DPH podľa krajiny registrácie firmy. */
  const rezim = useRezimDph();
  const [editing, setEditing] = useState<Product | null>(null);
  useZatvorNaEscape(editing ? () => setEditing(null) : null);
  const [rowDelete, setRowDelete] = useState<any | null>(null);
  const [bulkDelete, setBulkDelete] = useState(false);
  const [bulkHardDelete, setBulkHardDelete] = useState(false);
  async function confirmBulkHardDelete() {
    const pocet = list.selectedIds.length;
    try {
      await list.hardDelete(list.selectedIds);
      toast.success(t("Natrvalo vymazaných: {n}", { n: pocet }));
      list.clearSelection();
    } catch (e: any) {
      toast.error(e?.message ?? t("Chyba"));
    } finally {
      setBulkHardDelete(false);
    }
  }
  const [importCennika, setImportCennika] = useState(false);
  const [exportujem, setExportujem] = useState(false);

  /** Cenník so základnou cenou a cenami všetkých živých hladín — dá sa nahrať späť bez úprav. */
  async function exportujCennik(format: "xlsx" | "csv") {
    const cid = getActiveCompanyId();
    if (!cid) return;
    setExportujem(true);
    try {
      const c = await nacitajCennikFirmy(cid);
      const e = exportCennika(c.produkty, c.hladiny, c.ceny);
      const meno = `cennik-${new Date().toISOString().slice(0, 10)}`;
      if (format === "csv") stiahniBajty(`${meno}.csv`, exportDoCsv(e), MIME_CSV);
      else stiahniBajty(`${meno}.xlsx`, (await exportDoXlsx(e)) as BlobPart, MIME_XLSX);
      toast.success(t("Cenník exportovaný ({n} produktov)", { n: e.riadky.length }));
    } catch (err: any) {
      toast.error(t("Cenník sa nepodarilo exportovať: {chyba}", { chyba: err?.message ?? "" }));
    } finally {
      setExportujem(false);
    }
  }

  const trackFn = useServerFn(setProductStockTracking);
  const zosuladFn = useServerFn(zosuladPredajnuCenu);

  // Príchod z menu cez `?new=1`. Parameter hneď odstránime, aby sa formulár
  // po zavretí neotvoril znova pri obnovení stránky alebo návrate späť.
  const { new: openNew } = Route.useSearch();
  const navigate = useNavigate();
  useEffect(() => {
    if (!openNew) return;
    setEditing({ ...EMPTY, vat_rate: zakladnaSadzbaRezimu(rezim) });
    navigate({ to: "/produkty", search: {} as any, replace: true });
  }, [openNew, navigate]);

  // When opening editor for an existing product, load its current stock-tracking flag.
  useEffect(() => {
    if (!editing?.id) return;
    (async () => {
      const { data } = await supabase
        .from("stock_items")
        .select("track_stock")
        .eq("product_id", editing.id!)
        .maybeSingle();
      setEditing((e) =>
        e && e.id === editing.id ? { ...e, track_stock: !!data?.track_stock } : e,
      );
    })();
  }, [editing?.id]);

  async function save(p: Product) {
    const cid = getActiveCompanyId();
    if (!cid) return;
    const { track_stock, ...rest } = p;
    const payload = {
      ...rest,
      company_id: cid,
      unit_price: Number(p.unit_price),
      vat_rate: Number(p.vat_rate),
      ...colneUdajeNaZapis(p),
    };
    if (!jePlatnyColnyKod(p.colny_kod))
      return toast.error(t("Colný kód má mať 6 až 10 číslic (napr. 8517 13 00)."));
    const op = p.id
      ? supabase.from("products").update(payload).eq("id", p.id)
      : supabase.from("products").insert(payload);
    const { data: saved, error } = await op.select().single();
    if (error) return toast.error(error.message);
    try {
      await trackFn({
        data: { company_id: cid, product_id: saved!.id, track_stock: !!track_stock },
      });
      /*
        Tovar má tú istú cenu ešte raz na skladovej karte. Bez tohto by karta
        ukazovala starú cenu, hoci faktúra ide už za novú.
      */
      await zosuladFn({
        data: {
          company_id: cid,
          product_id: saved!.id,
          sale_price: Number(p.unit_price),
          vat_rate: Number(p.vat_rate),
          unit: p.unit || "ks",
        },
      });
    } catch (e: any) {
      toast.error(e?.message ?? t("Chyba pri synchronizácii skladu."));
    }
    toast.success(t("Uložené"));
    setEditing(null);
    list.reload();
  }

  async function confirmRow() {
    if (!rowDelete) return;
    try {
      await list.softDelete([rowDelete.id]);
      toast.success(t("Položka vymazaná"));
    } catch (e: any) {
      toast.error(e?.message ?? t("Chyba"));
    } finally {
      setRowDelete(null);
    }
  }
  async function confirmBulk() {
    try {
      await list.softDelete(list.selectedIds);
      toast.success(t("Vymazaných {n}", { n: list.selectedIds.length }));
      list.clearSelection();
    } catch (e: any) {
      toast.error(e?.message ?? t("Chyba"));
    } finally {
      setBulkDelete(false);
    }
  }

  return (
    <>
      <PageHeader
        title={t("Produkty a služby")}
        description={t(
          "Cenník na faktúry — tovar aj služby. Pri tovare zapnite „Sledovať sklad“ a Faktero mu založí skladovú kartu.",
        )}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  disabled={exportujem}
                  className="inline-flex items-center gap-2 rounded-md border border-input bg-card px-4 py-2 text-sm font-semibold hover:bg-secondary disabled:opacity-50"
                >
                  <Download className="h-4 w-4" />{" "}
                  {exportujem ? t("Exportujem…") : t("Exportovať cenník")}
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => exportujCennik("xlsx")}>
                  {t("Excel (.xlsx)")}
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => exportujCennik("csv")}>
                  {t("CSV (.csv, oddeľovač ;)")}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <button
              onClick={() => setImportCennika(true)}
              className="inline-flex items-center gap-2 rounded-md border border-input bg-card px-4 py-2 text-sm font-semibold hover:bg-secondary"
            >
              <Upload className="h-4 w-4" /> {t("Importovať cenník")}
            </button>
            <button
              onClick={() => setEditing({ ...EMPTY, vat_rate: zakladnaSadzbaRezimu(rezim) })}
              className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary-hover"
            >
              <Plus className="h-4 w-4" /> {t("Nová položka")}
            </button>
          </div>
        }
      />
      <PageBody>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <input
            value={list.search}
            onChange={(e) => list.setSearch(e.target.value)}
            placeholder={t("Hľadať názov, kód…")}
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm sm:w-64"
          />
          <div className="flex flex-wrap items-center gap-3 sm:gap-4">
            <DeletedToggle value={list.showDeleted} onChange={list.setShowDeleted} />
            <PageSizeSelect value={list.pageSize} onChange={list.setPageSize} />
          </div>
        </div>
        <BulkBar
          onHardDelete={() => setBulkHardDelete(true)}
          count={list.selectedIds.length}
          showDeleted={list.showDeleted}
          onDelete={() => setBulkDelete(true)}
          onRestore={async () => {
            try {
              await list.restore(list.selectedIds);
              toast.success(t("Obnovené"));
              list.clearSelection();
            } catch (e: any) {
              toast.error(e?.message ?? t("Chyba"));
            }
          }}
          onClear={list.clearSelection}
        />
        <div className="mt-3 overflow-x-auto rounded-xl border border-border bg-card">
          <table className="w-full text-sm">
            <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
              <tr>
                <th className="w-10 p-3">
                  <input
                    type="checkbox"
                    checked={list.allOnPageSelected}
                    onChange={(e) => list.toggleAllOnPage(e.target.checked)}
                    aria-label={t("Vybrať všetky")}
                  />
                  <span className="sr-only">{t("Výber")}</span>
                </th>
                <th className="p-3">{t("Názov")}</th>
                {/* Na mobile sú kód, MJ a DPH pod názvom — inak sa riadok
                    lámal po písmenách a ikony úprav ostali mimo obrazovky. */}
                <th className="hidden p-3 sm:table-cell">{t("Kód")}</th>
                <th className="hidden p-3 sm:table-cell">{t("MJ")}</th>
                <th className="p-3 text-right">{t("Cena")}</th>
                <th className="hidden p-3 text-right sm:table-cell">{t("DPH")}</th>
                <th>
                  <span className="sr-only">{t("Akcie")}</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {list.loading && (
                <tr>
                  <td colSpan={7} className="p-0">
                    <NacitavanieStav />
                  </td>
                </tr>
              )}
              {!list.loading && list.rows.length === 0 && (
                <tr>
                  <td colSpan={7} className="p-0">
                    <EmptyState
                      icon={Package}
                      title={list.showDeleted ? "Žiadne vymazané položky." : "Žiadne položky."}
                    />
                  </td>
                </tr>
              )}
              {list.kreslene.map((p) => (
                <KlikatelnyRiadok
                  key={p.id}
                  naKlik={() => setEditing(p)}
                  vypnute={list.showDeleted}
                >
                  <td className="p-3" onClick={(e) => e.stopPropagation()}>
                    <input
                      type="checkbox"
                      aria-label={t("Vybrať riadok")}
                      checked={!!list.selected[p.id]}
                      onChange={(e) => list.toggleSelect(p.id, e.target.checked)}
                    />
                  </td>
                  <td className="min-w-0 max-w-[16rem] break-words p-3 font-medium sm:max-w-md">
                    {p.name}
                    <div className="mt-0.5 text-xs font-normal text-muted-foreground sm:hidden">
                      {[
                        p.code,
                        p.unit,
                        t("DPH {sadzba} %", { sadzba: formatujCislo(p.vat_rate, 0, 2) }),
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </div>
                  </td>
                  <td className="hidden whitespace-nowrap p-3 text-muted-foreground sm:table-cell">
                    {p.code ?? "—"}
                  </td>
                  <td className="hidden p-3 sm:table-cell">{p.unit}</td>
                  <td className="suma whitespace-nowrap p-3 text-right">
                    {formatujJednotkovuCenu(p.unit_price, mena.kod)}
                  </td>
                  <td className="hidden whitespace-nowrap p-3 text-right tabular-nums text-muted-foreground sm:table-cell">
                    {formatujCislo(p.vat_rate, 0, 2)} %
                  </td>
                  <td className="whitespace-nowrap p-3 text-right">
                    {!list.showDeleted && (
                      <button
                        aria-label={t("Upraviť")}
                        title={t("Upraviť")}
                        onClick={() => setEditing(p)}
                        className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                    )}
                    {list.showDeleted ? (
                      <button
                        aria-label={t("Obnoviť")}
                        title={t("Obnoviť")}
                        onClick={async () => {
                          try {
                            await list.restore([p.id]);
                            toast.success(t("Obnovené"));
                          } catch (e: any) {
                            toast.error(e?.message ?? t("Chyba"));
                          }
                        }}
                        className="rounded-md p-1.5 text-primary hover:bg-primary/10"
                      >
                        <RotateCcw className="h-4 w-4" />
                      </button>
                    ) : (
                      <button
                        aria-label={t("Zmazať")}
                        title={t("Zmazať")}
                        onClick={() => setRowDelete(p)}
                        className="rounded-md p-1.5 text-destructive hover:bg-destructive/10"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </td>
                </KlikatelnyRiadok>
              ))}
            </tbody>
          </table>
          <Pagination
            kreslenie={list.kreslenie}
            page={list.page}
            pageSize={list.pageSize}
            total={list.total}
            onPageChange={list.setPage}
          />
        </div>
      </PageBody>

      {editing && (
        <div
          data-slot="dialog-overlay"
          className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4"
          onClick={() => setEditing(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={t("Produkt")}
            data-slot="dialog-content"
            className="w-full max-w-lg rounded-xl border border-border bg-card p-5 sm:p-6 max-h-[calc(100dvh-2rem)] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-lg font-semibold">
              {editing.id ? t("Upraviť položku") : t("Nová položka")}
            </h2>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                save(editing);
              }}
              className="mt-4 grid gap-4 sm:grid-cols-2"
            >
              <In
                full
                label="Názov *"
                value={editing.name}
                onChange={(v) => setEditing({ ...editing, name: v })}
                required
              />
              <In
                label="Kód"
                value={editing.code ?? ""}
                onChange={(v) => setEditing({ ...editing, code: v })}
              />
              <In
                label="MJ"
                value={editing.unit}
                onChange={(v) => setEditing({ ...editing, unit: v })}
              />
              <In
                label="Jedn. cena"
                type="number"
                step={KROK_CENY}
                value={String(editing.unit_price)}
                onChange={(v) => setEditing({ ...editing, unit_price: Number(v) })}
              />
              {/* Sadzby krajiny firmy (a režimu platiteľa), nie voľné číslo (F-10).
                  Sadzba, ktorú produkt už nesie, ostáva v zozname. */}
              <label className="block">
                <span className="text-sm font-medium">{t("DPH %")}</span>
                <select
                  value={String(editing.vat_rate)}
                  onChange={(e) => setEditing({ ...editing, vat_rate: Number(e.target.value) })}
                  className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                >
                  {moznostiSadziebRezimu(rezim, editing.vat_rate).map((r) => (
                    <option key={r} value={String(r)}>
                      {formatujCislo(r, 0, 2)} %
                    </option>
                  ))}
                </select>
              </label>
              <label className="sm:col-span-2 block">
                <span className="text-sm font-semibold">{t("Popis")}</span>
                <textarea
                  rows={2}
                  value={editing.description ?? ""}
                  onChange={(e) => setEditing({ ...editing, description: e.target.value })}
                  className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                />
              </label>
              {/* Colné údaje — len pri tovare, ktorý sa vyváža alebo hlási do Intrastatu. */}
              <label className="block">
                <span className="text-sm font-semibold">{t("Colný kód (KN)")}</span>
                <div className="mt-1">
                  <VyberColnehoKodu
                    value={editing.colny_kod}
                    onChange={(kod) => setEditing({ ...editing, colny_kod: kod })}
                    className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  />
                </div>
              </label>
              <div className="grid grid-cols-2 gap-3">
                <In
                  label="Krajina pôvodu"
                  value={editing.krajina_povodu ?? ""}
                  onChange={(v) =>
                    setEditing({ ...editing, krajina_povodu: v.toUpperCase().slice(0, 2) })
                  }
                />
                <In
                  label="Hmotnosť (kg)"
                  value={editing.hmotnost_kg == null ? "" : String(editing.hmotnost_kg)}
                  onChange={(v) => setEditing({ ...editing, hmotnost_kg: v })}
                />
              </div>
              <label className="sm:col-span-2 inline-flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={editing.active}
                  onChange={(e) => setEditing({ ...editing, active: e.target.checked })}
                />
                {t("Aktívna")}
              </label>
              <label className="sm:col-span-2 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm">
                <input
                  type="checkbox"
                  checked={!!editing.track_stock}
                  onChange={(e) => setEditing({ ...editing, track_stock: e.target.checked })}
                />
                {t("Sledovať sklad")}
                <span className="text-xs text-muted-foreground">
                  {t("— automaticky vytvorí skladovú kartu a prepojí ju s faktúrami.")}
                </span>
              </label>
              <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditing(null)}
                  className="rounded-md border border-input bg-card px-4 py-2 text-sm font-semibold hover:bg-muted"
                >
                  {t("Zrušiť")}
                </button>
                <button
                  type="submit"
                  className="rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary-hover"
                >
                  {t("Uložiť")}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      <ConfirmDialog
        open={!!rowDelete}
        title={t("Naozaj chcete vymazať túto položku?")}
        message={rowDelete ? t("{nazov} bude skrytá z rozhrania.", { nazov: rowDelete.name }) : ""}
        onCancel={() => setRowDelete(null)}
        onConfirm={confirmRow}
      />
      <ConfirmDialog
        open={bulkDelete}
        title={t("Vymazať {n} položiek?", { n: list.selectedIds.length })}
        message={t("Vybraté položky budú skryté z rozhrania.")}
        onCancel={() => setBulkDelete(false)}
        onConfirm={confirmBulk}
      />
      <ConfirmDialog
        open={bulkHardDelete}
        title={t("Natrvalo vymazať {n} položiek?", { n: list.selectedIds.length })}
        message={t("Položky cenníka sa odstránia natrvalo. Na už vystavených faktúrach ostanú.")}
        confirmLabel={t("Vymazať natrvalo")}
        onCancel={() => setBulkHardDelete(false)}
        onConfirm={confirmBulkHardDelete}
      />
      {importCennika && getActiveCompanyId() && (
        <CennikImportOkno
          companyId={getActiveCompanyId()!}
          predvolenaSadzba={zakladnaSadzbaRezimu(rezim)}
          mena={mena.kod}
          onClose={() => setImportCennika(false)}
          onHotovo={() => list.reload()}
        />
      )}
    </>
  );
}

function In({
  label,
  value,
  onChange,
  type = "text",
  step,
  required,
  full,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
  step?: string;
  required?: boolean;
  full?: boolean;
}) {
  const { t } = useT();
  return (
    <label className={`block ${full ? "sm:col-span-2" : ""}`}>
      <span className="text-sm font-semibold">{t(label)}</span>
      <input
        type={type}
        step={step}
        required={required}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
      />
    </label>
  );
}
