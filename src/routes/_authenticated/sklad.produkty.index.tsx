import { KROK_CENY, formatujCislo, formatujJednotkovuCenu } from "@/lib/faktero/mena";
import { createFileRoute, Link } from "@tanstack/react-router";
import { hodnotaZasoby, pohybDelta, pohybNazov, pohybText } from "@/lib/faktero/stock-pohyb";
import { podMinimom } from "@/lib/faktero/stock-doobjednanie";
import { nacitajNaCeste } from "@/lib/faktero/sklad-na-ceste";
import { vsetkyRiadky } from "@/lib/faktero/strankovanie";
import { useStockPermissions } from "@/hooks/useStockPermissions";
import { lokalJazyka } from "@/lib/i18n/jazyk";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { getActiveCompanyId } from "@/lib/faktero/active-company";

/*
  PALIERA (Patrik 15. 12. 2026): položka bez predajnej ceny ukáže v zozname
  skladu nákupnú cenu. Len zobrazenie — uložená predajná cena sa nemení.
*/
const FIRMY_NAKUPNA_NAMIESTO_PREDAJNEJ = new Set(["ee86eb5f-57b7-445a-9b3c-8e6058a905ca"]);
import {
  createStockProductDebug,
  getStockDebugSnapshot,
  zosuladPredajnuCenu,
} from "@/lib/faktero/stock.functions";
import { PageHeader, PageBody } from "@/components/faktero/AppShell";
import { toast } from "sonner";
import { useZatvorNaEscape } from "@/hooks/useZatvorNaEscape";
import { useListFilters, zoznamSearch, type ListSearch } from "@/hooks/useListFilters";
import { useStrankovanie } from "@/hooks/useStrankovanie";
import {
  Plus,
  Pencil,
  FileText,
  AlertTriangle,
  Download,
  History,
  Upload,
  ChevronDown,
  Archive,
  ArchiveRestore,
  Trash2,
  X,
  Check,
  Settings,
  Package,
} from "lucide-react";
import { downloadCsv, downloadXlsx, type ExportRow } from "@/lib/faktero/export-helpers";
import { StockSettingsDialog } from "@/components/faktero/StockSettingsDialog";

import { useRezimDph, useMenaFirmy } from "@/lib/faktero/krajina-firmy";
import { zakladnaSadzbaRezimu } from "@/lib/faktero/dph-rezim";
import { potvrd } from "@/lib/potvrdenie";
import { useT } from "@/lib/i18n/useT";
import { NacitavanieStav } from "@/components/faktero/web/StavyObsahu";
import { KlikatelnyRiadok } from "@/components/faktero/KlikatelnyRiadok";
import { EmptyState } from "@/components/faktero/ListControls";
import { preloz } from "@/lib/i18n/jazyk";
export const Route = createFileRoute("/_authenticated/sklad/produkty/")({
  head: ({ match }) => ({
    meta: [{ title: preloz(match.context.jazyk, "Skladové položky — Faktero") }],
  }),
  validateSearch: (s: Record<string, unknown>): { filter?: "low_stock" } & ListSearch => ({
    ...zoznamSearch(s),
    filter: s.filter === "low_stock" ? ("low_stock" as const) : undefined,
  }),
  component: StockItemsPage,
});

type SI = {
  id?: string;
  product_id?: string | null;
  sku?: string | null;
  barcode?: string | null;
  purchase_price: number;
  sale_price: number;
  vat_rate: number;
  unit: string;
  track_stock: boolean;
  min_stock: number;
  avg_purchase_price?: number;
  last_purchase_price?: number;
  archived_at?: string | null;
};
type NewProduct = {
  name: string;
  sku: string;
  barcode: string;
  unit: string;
  sale_price: number;
  purchase_price: number;
  vat_rate: number;
  track_stock: boolean;
  min_stock: number;
  initial_quantity: number;
  warehouse_id: string;
};
const EMPTY_NEW: NewProduct = {
  name: "",
  sku: "",
  barcode: "",
  unit: "ks",
  sale_price: 0,
  purchase_price: 0,
  vat_rate: 23,
  track_stock: true,
  min_stock: 0,
  initial_quantity: 0,
  warehouse_id: "",
};

const SHOW_STOCK_DEBUG =
  import.meta.env.DEV ||
  (typeof window !== "undefined" && window.location.hostname.includes("lovable"));

function StockItemsPage() {
  const { t, jazyk } = useT();
  const nakupnaNamiestoPredajnej = FIRMY_NAKUPNA_NAMIESTO_PREDAJNEJ.has(getActiveCompanyId() ?? "");
  // Upravovať, archivovať a naskladňovať smie, komu to dovolí RLS (právo zápisu do skladu).
  const { canMutate } = useStockPermissions();
  /** Hlavičky a kľúče riadkov exportu v jazyku používateľa. */
  const prelozExport = (headers: string[], data: ExportRow[]) => ({
    headers: headers.map((h) => t(h)),
    rows: data.map(
      (r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [t(k), v])) as ExportRow,
    ),
  });
  const mena = useMenaFirmy();
  const { filter: urlFilter } = Route.useSearch();
  const createProductWithDebug = useServerFn(createStockProductDebug);
  const fetchDebugSnapshot = useServerFn(getStockDebugSnapshot);
  const zosuladFn = useServerFn(zosuladPredajnuCenu);
  /* Sadzby DPH podľa krajiny registrácie firmy. */
  const rezim = useRezimDph();
  const [rows, setRows] = useState<any[]>([]);
  const [levels, setLevels] = useState<Record<string, number>>({});
  const [products, setProducts] = useState<any[]>([]);
  const [editing, setEditing] = useState<SI | null>(null);
  useZatvorNaEscape(editing ? () => setEditing(null) : null);
  const [creating, setCreating] = useState<NewProduct | null>(null);
  const [warehouses, setWarehouses] = useState<any[]>([]);
  const [saving, setSaving] = useState(false);
  useZatvorNaEscape(creating && !saving ? () => setCreating(null) : null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [warehouseFilter, setWarehouseFilter] = useState<string>("");
  const [categoryFilter, setCategoryFilter] = useState<string>("");
  const [categories, setCategories] = useState<
    Array<{ id: string; name: string; color: string | null }>
  >([]);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [recentMovements, setRecentMovements] = useState<any[]>([]);
  const [debug, setDebug] = useState<any>(null);
  const [levelsByItemWh, setLevelsByItemWh] = useState<
    Record<string, Array<{ warehouse_id: string; quantity: number; reserved: number }>>
  >({});
  const [reservedByItem, setReservedByItem] = useState<Record<string, number>>({});
  const [naCeste, setNaCeste] = useState<Record<string, number>>({});
  /** Jedno pravidlo „pod minimom“ pre filter, tabuľku, Prehľad aj stránku Pod minimom. */
  const jePodMinimom = (r: any) =>
    !!r.track_stock &&
    podMinimom({
      on_hand: levels[r.id] ?? 0,
      reserved: reservedByItem[r.id] ?? 0,
      incoming: naCeste[r.id] ?? 0,
      min_stock: r.min_stock,
      optimal_stock: r.optimal_stock,
    });
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [showArchived, setShowArchived] = useState(false);
  const [editingNameId, setEditingNameId] = useState<string | null>(null);
  const [editingNameValue, setEditingNameValue] = useState("");
  const [bulkBusy, setBulkBusy] = useState(false);

  async function load() {
    const cid = getActiveCompanyId();
    if (!cid) return;
    setLoading(true);
    const [items, lvl, prods, { data: wh }, { data: cats }, naCesteMapa, snapshot] =
      await Promise.all([
        // Po stránkach — PostgREST vráti najviac 1 000 riadkov (SA-13a).
        vsetkyRiadky<any>((od, po) =>
          showArchived
            ? supabase
                .from("stock_items")
                .select("*")
                .eq("company_id", cid)
                .not("archived_at", "is", null)
                .order("archived_at", { ascending: false })
                .order("id")
                .range(od, po)
            : supabase
                .from("stock_items")
                .select("*")
                .eq("company_id", cid)
                .is("archived_at", null)
                .order("created_at", { ascending: false })
                .order("id")
                .range(od, po),
        ).catch(() => [] as any[]),
        vsetkyRiadky<any>((od, po) =>
          supabase
            .from("stock_levels")
            .select("id, stock_item_id, warehouse_id, quantity, reserved_quantity")
            .eq("company_id", cid)
            .order("id")
            .range(od, po),
        ).catch(() => [] as any[]),
        vsetkyRiadky<any>((od, po) =>
          supabase
            .from("products")
            .select("id, name, code, unit_price, vat_rate, unit")
            .eq("company_id", cid)
            .is("deleted_at", null)
            .order("id")
            .range(od, po),
        ).catch(() => [] as any[]),
        supabase
          .from("warehouses")
          .select("id, name")
          .eq("company_id", cid)
          .eq("active", true)
          .order("created_at"),
        supabase
          .from("stock_categories")
          .select("id, name, color")
          .eq("company_id", cid)
          .order("name"),
        nacitajNaCeste(supabase, cid).catch(() => new Map<string, number>()),
        SHOW_STOCK_DEBUG
          ? fetchDebugSnapshot({ data: { company_id: cid } }).catch((e) => ({
              errors: [{ message: e?.message ?? String(e) }],
            }))
          : Promise.resolve(null),
      ]);
    setRows(items ?? []);
    const m: Record<string, number> = {};
    const perWh: Record<
      string,
      Array<{ warehouse_id: string; quantity: number; reserved: number }>
    > = {};
    (lvl ?? []).forEach((l: any) => {
      m[l.stock_item_id] = (m[l.stock_item_id] ?? 0) + Number(l.quantity);
      (perWh[l.stock_item_id] ||= []).push({
        warehouse_id: l.warehouse_id,
        quantity: Number(l.quantity),
        reserved: Number(l.reserved_quantity ?? 0),
      });
    });
    // Rezervované z `stock_levels.reserved_quantity` — ten istý zdroj ako
    // Prehľad skladu a stránka Pod minimom.
    const rm: Record<string, number> = {};
    (lvl ?? []).forEach((l: any) => {
      rm[l.stock_item_id] = (rm[l.stock_item_id] ?? 0) + Number(l.reserved_quantity ?? 0);
    });
    setNaCeste(Object.fromEntries(naCesteMapa));
    setLevels(m);
    setLevelsByItemWh(perWh);
    setReservedByItem(rm);
    setProducts(prods ?? []);
    setWarehouses(wh ?? []);
    setCategories((cats ?? []) as any);
    if (SHOW_STOCK_DEBUG && snapshot)
      setDebug((prev: any) => ({
        ...(snapshot as any),
        last_stock_error: prev?.last_stock_error ?? (snapshot as any)?.errors?.[0]?.message ?? null,
        last_created_product_id: prev?.last_created_product_id ?? null,
        last_created_stock_item_id: prev?.last_created_stock_item_id ?? null,
        last_movement_id: prev?.last_movement_id ?? null,
        last_raw_debug: prev?.last_raw_debug ?? null,
      }));
    setLoading(false);
  }
  useEffect(() => {
    load();
  }, [showArchived]);

  // Load recent movements for the currently edited item
  useEffect(() => {
    if (!editing?.id) {
      setRecentMovements([]);
      return;
    }
    (async () => {
      const { data } = await supabase
        .from("stock_movements")
        .select("id, type, quantity, created_at, note")
        .eq("stock_item_id", editing.id!)
        .order("created_at", { ascending: false })
        .limit(5);
      setRecentMovements(data ?? []);
    })();
  }, [editing?.id]);

  async function save(s: SI) {
    const cid = getActiveCompanyId();
    if (!cid) return;
    // Dialóg vždy upravuje existujúcu kartu — novú zakladá „Pridať tovar“.
    if (!s.id) return;
    const payload = { ...s, company_id: cid };
    const { data: ulozene, error } = await supabase
      .from("stock_items")
      .update(payload)
      .eq("id", s.id)
      .select("id");
    if (error) return toast.error(error.message);
    if (!ulozene?.length) return toast.error(t("Na úpravu skladu nemáte oprávnenie."));
    /*
      Cena, za ktorú sa fakturuje, je v cenníku (`products`). Bez tohto kroku
      by sa tu dala prepísať predajná cena a faktúra by aj tak išla za starú.
    */
    if (s.product_id) {
      try {
        await zosuladFn({
          data: {
            company_id: cid,
            product_id: s.product_id,
            sale_price: Number(s.sale_price),
            vat_rate: Number(s.vat_rate),
            unit: s.unit || "ks",
          },
        });
      } catch (e: any) {
        toast.error(e?.message ?? t("Cenu sa nepodarilo prepísať do cenníka."));
      }
    }
    toast.success(t("Uložené"));
    setEditing(null);
    load();
  }

  async function openCreate() {
    const cid = getActiveCompanyId();
    if (!cid) return toast.error(t("Vyberte firmu."));
    setCreating({
      ...EMPTY_NEW,
      vat_rate: zakladnaSadzbaRezimu(rezim),
      warehouse_id: warehouses[0]?.id ?? "",
    });
  }

  async function createProduct(n: NewProduct) {
    const cid = getActiveCompanyId();
    if (!cid) return;
    if (!n.name.trim()) return toast.error(t("Zadajte názov tovaru."));
    setSaving(true);
    try {
      const result = await createProductWithDebug({
        data: { company_id: cid, ...n, warehouse_id: n.warehouse_id || null },
      });
      const rawDebug = (result as any).debug;
      console.info("[sklad-debug:add-goods:client-result]", result);
      setDebug((prev: any) => ({
        ...(prev ?? {}),
        ...(rawDebug ?? {}),
        last_stock_error: (result as any).ok
          ? null
          : ((result as any).error ?? rawDebug?.exact_error?.message ?? "Neznáma chyba"),
        last_created_product_id:
          (result as any).product?.id ??
          rawDebug?.product_insert_result?.data?.id ??
          prev?.last_created_product_id ??
          null,
        last_created_stock_item_id:
          (result as any).stockItem?.id ??
          rawDebug?.stock_item_insert_result?.data?.id ??
          prev?.last_created_stock_item_id ??
          null,
        last_movement_id:
          (result as any).movement?.id ??
          rawDebug?.stock_movement_insert_result?.data?.id ??
          prev?.last_movement_id ??
          null,
        last_raw_debug: rawDebug ?? result,
      }));
      if (!(result as any).ok) {
        const message = (result as any).error ?? t("Chyba pri ukladaní.");
        toast.error(SHOW_STOCK_DEBUG ? `Sklad chyba: ${message}` : message);
        return;
      }
      toast.success(
        t('Tovar "{nazov}" pridaný.', { nazov: (result as any).product?.name ?? n.name }),
      );
      setCreating(null);
      load();
    } catch (e: any) {
      console.error("[sklad-debug:add-goods:client-exception]", e);
      setDebug((prev: any) => ({
        ...(prev ?? {}),
        last_stock_error: e?.message ?? String(e),
        last_raw_debug: e,
      }));
      toast.error(e?.message ?? t("Chyba pri ukladaní."));
    } finally {
      setSaving(false);
    }
  }

  const hladane = search.trim().toLowerCase();
  const produktPodlaId = new Map(products.map((p) => [p.id, p] as const));
  const filtered = rows.filter((r) => {
    if (hladane) {
      // Placeholder sľubuje aj názov — hľadá sa v názve a kóde produktu.
      const prod = r.product_id ? produktPodlaId.get(r.product_id) : null;
      const kde = [r.sku, r.barcode, prod?.name, prod?.code]
        .map((x) => String(x ?? "").toLowerCase())
        .join("\n");
      if (!kde.includes(hladane)) return false;
    }
    if (urlFilter === "low_stock" && !jePodMinimom(r)) return false;
    if (warehouseFilter) {
      const hasInWh = (levelsByItemWh[r.id] ?? []).some((l) => l.warehouse_id === warehouseFilter);
      if (!hasInWh) return false;
    }
    if (categoryFilter) {
      if (categoryFilter === "__none__") {
        if (r.category_id) return false;
      } else if (r.category_id !== categoryFilter) return false;
    }
    return true;
  });
  const lf = useListFilters({ pageSizeKey: "sklad-produkty" });
  const { viditelne, stranky } = useStrankovanie(filtered, lf, {
    reset: [search, warehouseFilter, categoryFilter, urlFilter, showArchived],
  });

  const selectedIds = Object.entries(selected)
    .filter(([, v]) => v)
    .map(([k]) => k);
  const allOnPageSelected = filtered.length > 0 && filtered.every((r) => selected[r.id]);
  function toggleSelect(id: string) {
    setSelected((p) => ({ ...p, [id]: !p[id] }));
  }
  function toggleSelectAll(on: boolean) {
    if (on)
      setSelected((p) => ({ ...p, ...Object.fromEntries(filtered.map((r) => [r.id, true])) }));
    else setSelected({});
  }
  function clearSelection() {
    setSelected({});
  }

  async function bulkArchive() {
    const cid = getActiveCompanyId();
    if (!cid || !selectedIds.length) return;
    setBulkBusy(true);
    const { error } = await supabase
      .from("stock_items")
      .update({ archived_at: new Date().toISOString() })
      .in("id", selectedIds)
      .eq("company_id", cid);
    setBulkBusy(false);
    if (error) return toast.error(error.message);
    toast.success(t("Archivované: {n}", { n: selectedIds.length }));
    clearSelection();
    load();
  }
  /**
   * Archív bola doteraz jednosmerka — karta založená omylom v ňom ostala
   * navždy. Zmazať sa dá, kým na nej nevisí pohyb ani inventúra; tie drží
   * databáza s RESTRICT, tu ide o zrozumiteľnú hlášku namiesto chyby Postgresu.
   */
  async function zmazKartu(s: any) {
    const cid = getActiveCompanyId();
    if (!cid) return;
    const [{ count: pohyby }, { count: inventury }] = await Promise.all([
      supabase
        .from("stock_movements")
        .select("id", { count: "exact", head: true })
        .eq("stock_item_id", s.id),
      supabase
        .from("inventory_count_items")
        .select("id", { count: "exact", head: true })
        .eq("stock_item_id", s.id),
    ]);
    if (pohyby || inventury) {
      const drzi = [
        pohyby && t("pohyby ({n})", { n: pohyby }),
        inventury && t("inventúry ({n})", { n: inventury }),
      ]
        .filter(Boolean)
        .join(t(" a "));
      return toast.error(
        t("Kartu sa nedá zmazať, sú na nej {co}. V archíve ale prekážať nebude.", { co: drzi }),
      );
    }
    if (!(await potvrd(t("Zmazať skladovú kartu natrvalo? Vrátiť sa to nedá.")))) return;
    const { error } = await supabase
      .from("stock_items")
      .delete()
      .eq("id", s.id)
      .eq("company_id", cid);
    if (error) return toast.error(error.message);
    toast.success(t("Karta zmazaná"));
    load();
  }

  async function bulkRestore() {
    const cid = getActiveCompanyId();
    if (!cid || !selectedIds.length) return;
    setBulkBusy(true);
    const { error } = await supabase
      .from("stock_items")
      .update({ archived_at: null })
      .in("id", selectedIds)
      .eq("company_id", cid);
    setBulkBusy(false);
    if (error) return toast.error(error.message);
    toast.success(t("Obnovené: {n}", { n: selectedIds.length }));
    clearSelection();
    load();
  }
  function bulkExportCsv() {
    const items = rows.filter((r) => selected[r.id]);
    if (!items.length) return toast.error(t("Nič nie je vybraté."));
    const headers = [
      "SKU",
      "Názov",
      "Čiarový kód",
      "Jednotka",
      "Stav",
      "Min",
      "Nákup",
      "Predaj",
      "DPH %",
    ];
    const data: ExportRow[] = items.map((s) => {
      const prod = products.find((p) => p.id === s.product_id);
      return {
        SKU: s.sku ?? "",
        Názov: prod?.name ?? "",
        "Čiarový kód": s.barcode ?? "",
        Jednotka: s.unit ?? "ks",
        Stav: levels[s.id] ?? 0,
        Min: Number(s.min_stock),
        Nákup: Number(s.purchase_price),
        Predaj: Number(s.sale_price),
        "DPH %": Number(s.vat_rate),
      };
    });
    const ex = prelozExport(headers, data);
    downloadCsv(`sklad-vyber-${new Date().toISOString().slice(0, 10)}`, ex.headers, ex.rows);
    toast.success(t("Exportované {n} riadkov.", { n: data.length }));
  }

  async function commitInlineName(item: any) {
    const cid = getActiveCompanyId();
    if (!cid) return;
    const v = editingNameValue.trim();
    setEditingNameId(null);
    if (!v) return;
    if (item.product_id) {
      const prod = products.find((p) => p.id === item.product_id);
      if (prod?.name === v) return;
      const { error } = await supabase
        .from("products")
        .update({ name: v })
        .eq("id", item.product_id)
        .eq("company_id", cid);
      if (error) return toast.error(error.message);
    } else {
      if (item.sku === v) return;
      const { error } = await supabase
        .from("stock_items")
        .update({ sku: v })
        .eq("id", item.id)
        .eq("company_id", cid);
      if (error) return toast.error(error.message);
    }
    toast.success(t("Uložené"));
    load();
  }

  function buildExportRows(): { headers: string[]; rows: ExportRow[] } {
    const headers = [
      "SKU",
      "Názov produktu",
      "Čiarový kód",
      "Jednotka",
      "Sklad",
      "Aktuálny stav",
      "Rezervované množstvo",
      "Minimálny stav",
      "Nákupná cena",
      "Predajná cena",
      "DPH %",
      "Hodnota skladu",
      "Sledovanie skladu",
    ];
    const whName = (id: string) => warehouses.find((w) => w.id === id)?.name ?? "—";
    const out: ExportRow[] = [];
    for (const s of filtered) {
      const prod = products.find((p) => p.id === s.product_id);
      const perWh = levelsByItemWh[s.id] ?? [];
      const sources = warehouseFilter
        ? perWh.filter((l) => l.warehouse_id === warehouseFilter)
        : perWh;
      if (sources.length === 0) {
        out.push({
          SKU: s.sku ?? "",
          "Názov produktu": prod?.name ?? "",
          "Čiarový kód": s.barcode ?? "",
          Jednotka: s.unit ?? "ks",
          Sklad: "—",
          "Aktuálny stav": 0,
          "Rezervované množstvo": 0,
          "Minimálny stav": Number(s.min_stock),
          "Nákupná cena": Number(s.purchase_price),
          "Predajná cena": Number(s.sale_price),
          "DPH %": Number(s.vat_rate),
          "Hodnota skladu": 0,
          "Sledovanie skladu": s.track_stock ? t("áno") : t("nie"),
        });
        continue;
      }
      for (const l of sources) {
        out.push({
          SKU: s.sku ?? "",
          "Názov produktu": prod?.name ?? "",
          "Čiarový kód": s.barcode ?? "",
          Jednotka: s.unit ?? "ks",
          Sklad: whName(l.warehouse_id),
          "Aktuálny stav": l.quantity,
          "Rezervované množstvo": l.reserved,
          "Minimálny stav": Number(s.min_stock),
          "Nákupná cena": Number(s.purchase_price),
          "Predajná cena": Number(s.sale_price),
          "DPH %": Number(s.vat_rate),
          // Vážená nákupná cena ako na Prehľade a v Hodnote skladu (SA-05).
          "Hodnota skladu": Number(hodnotaZasoby(l.quantity, s).toFixed(2)),
          "Sledovanie skladu": s.track_stock ? t("áno") : t("nie"),
        });
      }
    }
    return { headers, rows: out };
  }

  async function exportStock(format: "csv" | "xlsx") {
    setExportOpen(false);
    const { headers, rows: data } = buildExportRows();
    if (!data.length) return toast.error(t("Žiadne dáta na export."));
    const base = `sklad-${new Date().toISOString().slice(0, 10)}`;
    const ex = prelozExport(headers, data);
    if (format === "csv") downloadCsv(base, ex.headers, ex.rows);
    else await downloadXlsx(base, ex.headers, ex.rows, t("Sklad"));
    toast.success(t("Exportované {n} riadkov.", { n: data.length }));
  }

  return (
    <>
      <PageHeader
        title={t("Skladové položky")}
        description={t(
          "Karty tovaru, ktorý sa počíta na sklade — stav, pohyby, nákupná cena a minimum. Služby kartu nemajú, tie sú len v Produktoch a službách.",
        )}
        action={
          <div className="flex flex-wrap gap-2">
            <div className="relative">
              <button
                onClick={() => setExportOpen((o) => !o)}
                aria-haspopup="menu"
                aria-expanded={exportOpen}
                className="inline-flex items-center gap-2 rounded-md border border-input bg-card px-3 py-2 text-sm font-semibold hover:bg-accent"
              >
                <Download className="h-4 w-4" /> {t("Export skladu")}{" "}
                <ChevronDown className="h-3 w-3" />
              </button>
              {exportOpen && (
                <div
                  role="menu"
                  className="absolute right-0 z-20 mt-1 w-44 rounded-lg border border-border bg-popover p-1 shadow-lg"
                >
                  <button
                    onClick={() => exportStock("csv")}
                    className="block w-full rounded-md px-3 py-2 text-left text-sm hover:bg-accent"
                  >
                    CSV (.csv)
                  </button>
                  <button
                    onClick={() => exportStock("xlsx")}
                    className="block w-full rounded-md px-3 py-2 text-left text-sm hover:bg-accent"
                  >
                    Excel (.xlsx)
                  </button>
                </div>
              )}
            </div>
            {canMutate && (
              <>
                <Link
                  to="/sklad/import"
                  className="inline-flex items-center gap-2 rounded-md border border-input bg-card px-3 py-2 text-sm font-semibold hover:bg-accent"
                >
                  <Upload className="h-4 w-4" /> {t("Import skladu")}
                </Link>
                <button
                  onClick={openCreate}
                  className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary-hover"
                >
                  <Plus className="h-4 w-4" /> {t("Pridať tovar")}
                </button>
              </>
            )}
            <button
              onClick={() => setSettingsOpen(true)}
              className="inline-flex items-center justify-center rounded-md border border-input bg-card p-2 hover:bg-accent"
              title={t("Nastavenia skladu (kategórie, sklady)")}
              aria-label={t("Nastavenia skladu")}
            >
              <Settings className="h-4 w-4" />
            </button>
          </div>
        }
      />
      <PageBody>
        {SHOW_STOCK_DEBUG && (
          <div className="mb-4 rounded-xl border border-warning/30 bg-warning/10 p-3 text-xs text-foreground">
            <div className="mb-2 font-semibold">Sklad diagnostika</div>
            <div className="grid gap-1 sm:grid-cols-2 lg:grid-cols-4">
              <DebugLine
                label="active company_id"
                value={debug?.company_id ?? getActiveCompanyId() ?? "—"}
              />
              <DebugLine
                label="warehouses count"
                value={debug?.warehouses_count ?? warehouses.length}
              />
              <DebugLine
                label="stock_items count"
                value={debug?.stock_items_count ?? rows.length}
              />
              <DebugLine
                label="stock_movements count"
                value={debug?.stock_movements_count ?? "—"}
              />
              <DebugLine
                label="last stock error"
                value={debug?.last_stock_error ?? debug?.exact_error?.message ?? "—"}
              />
              <DebugLine
                label="last created product id"
                value={
                  debug?.last_created_product_id ?? debug?.product_insert_result?.data?.id ?? "—"
                }
              />
              <DebugLine
                label="last created stock item id"
                value={
                  debug?.last_created_stock_item_id ??
                  debug?.stock_item_insert_result?.data?.id ??
                  "—"
                }
              />
              <DebugLine
                label="last movement id"
                value={
                  debug?.last_movement_id ?? debug?.stock_movement_insert_result?.data?.id ?? "—"
                }
              />
            </div>
            {debug?.last_raw_debug && (
              <pre className="mt-2 max-h-48 overflow-auto rounded bg-background/70 p-2 text-[11px]">
                {JSON.stringify(debug.last_raw_debug, null, 2)}
              </pre>
            )}
          </div>
        )}
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 flex-wrap items-center gap-2 sm:gap-3">
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t("Hľadať názov, kód, čiarový kód…")}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm sm:w-64"
            />
            <select
              value={warehouseFilter}
              onChange={(e) => setWarehouseFilter(e.target.value)}
              aria-label={t("Filtrovať podľa skladu")}
              className="max-w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
            >
              <option value="">{t("Všetky sklady")}</option>
              {warehouses.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              aria-label={t("Filtrovať podľa kategórie")}
              className="max-w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
            >
              <option value="">{t("Všetky kategórie")}</option>
              <option value="__none__">{t("Bez kategórie")}</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            {urlFilter === "low_stock" && (
              <div className="inline-flex items-center gap-2 rounded-md border border-warning/30 bg-warning/10 px-3 py-1.5 text-xs font-medium text-foreground">
                <AlertTriangle className="h-3.5 w-3.5 text-warning" /> {t("Filter: pod minimom")}
                <Link to="/sklad/produkty" className="text-primary hover:underline">
                  × {t("zrušiť")}
                </Link>
              </div>
            )}
            <label className="inline-flex cursor-pointer items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="accent-primary"
                checked={showArchived}
                onChange={(e) => {
                  setShowArchived(e.target.checked);
                  clearSelection();
                }}
              />
              {t("Archivované")}
            </label>
          </div>
          <Link to="/produkty" className="text-sm font-medium text-primary hover:underline">
            {t("Spravovať produkty →")}
          </Link>
        </div>

        {selectedIds.length > 0 && (
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/30 bg-primary/5 px-3 py-2">
            <div className="text-sm">
              <span className="font-semibold tabular-nums">{selectedIds.length}</span> {t("vybraných")}
              <button
                onClick={clearSelection}
                className="ml-3 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
              >
                <X className="h-3 w-3" /> {t("zrušiť výber")}
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                disabled={bulkBusy}
                onClick={bulkExportCsv}
                className="inline-flex items-center gap-2 rounded-md border border-input bg-card px-3 py-1.5 text-xs font-semibold hover:bg-accent disabled:opacity-60"
              >
                <Download className="h-3.5 w-3.5" /> {t("Export CSV")}
              </button>
              {!canMutate ? null : showArchived ? (
                <button
                  disabled={bulkBusy}
                  onClick={bulkRestore}
                  className="inline-flex items-center gap-2 rounded-md border border-input bg-card px-3 py-1.5 text-xs font-semibold hover:bg-accent disabled:opacity-60"
                >
                  <ArchiveRestore className="h-3.5 w-3.5" /> {t("Obnoviť z archívu")}
                </button>
              ) : (
                <button
                  disabled={bulkBusy}
                  onClick={bulkArchive}
                  className="inline-flex items-center gap-2 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-1.5 text-xs font-semibold text-destructive hover:bg-destructive/20 disabled:opacity-60"
                >
                  <Archive className="h-3.5 w-3.5" /> {t("Archivovať vybrané")}
                </button>
              )}
            </div>
          </div>
        )}

        <p className="mb-2 text-xs text-muted-foreground md:hidden">
          {t("Tabuľka má viac stĺpcov — posuňte ju prstom do strany.")}
        </p>
        <div className="overflow-x-auto rounded-xl border border-border bg-card shadow-sm">
          <table className="w-full text-sm">
            <thead className="border-b border-border bg-muted/50 text-left text-xs text-muted-foreground">
              <tr className="whitespace-nowrap">
                <th className="p-3 w-10">
                  <input
                    type="checkbox"
                    className="accent-primary"
                    checked={allOnPageSelected}
                    onChange={(e) => toggleSelectAll(e.target.checked)}
                    aria-label={t("Vybrať všetky")}
                  />
                  <span className="sr-only">{t("Výber")}</span>
                </th>
                <th className="p-3">{t("Kód")}</th>
                <th className="p-3">{t("Produkt")}</th>
                <th className="p-3 text-right">{t("Na sklade")}</th>
                <th className="p-3 text-right">{t("Rezerv.")}</th>
                <th className="p-3 text-right">{t("K dispozícii")}</th>
                <th className="p-3 text-right">{t("Min")}</th>
                <th className="p-3 text-right">{t("Nákupná")}</th>
                <th className="p-3 text-right">{t("Priem. NC")}</th>
                <th className="p-3 text-right">{t("Predajná")}</th>
                <th>
                  <span className="sr-only">{t("Akcie")}</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {loading && (
                <tr>
                  <td colSpan={11} className="p-0">
                    <NacitavanieStav />
                  </td>
                </tr>
              )}
              {!loading && filtered.length === 0 && (
                <tr>
                  <td colSpan={11} className="p-0">
                    <EmptyState
                      icon={showArchived ? Archive : Package}
                      title={showArchived ? "Žiadne archivované karty." : "Žiadne skladové karty."}
                    />
                  </td>
                </tr>
              )}
              {viditelne.map((s) => {
                const qty = levels[s.id] ?? 0;
                const reserved = reservedByItem[s.id] ?? 0;
                const available = qty - reserved;
                const belowAvail = available < 0 || jePodMinimom(s);
                const prod = products.find((p) => p.id === s.product_id);
                const isEditingName = editingNameId === s.id;
                const displayName = prod?.name ?? s.sku ?? "—";
                const isArchived = !!s.archived_at;
                return (
                  <KlikatelnyRiadok
                    key={s.id}
                    ciel={
                      s.product_id
                        ? { to: "/sklad/produkty/$id", params: { id: s.product_id } }
                        : null
                    }
                    vypnute={isArchived}
                    className={`hover:bg-muted/30 ${isArchived ? "opacity-60" : ""} ${selected[s.id] ? "bg-primary/5" : ""}`}
                  >
                    <td className="p-3">
                      <input
                        type="checkbox"
                        className="accent-primary"
                        checked={!!selected[s.id]}
                        onChange={() => toggleSelect(s.id)}
                        aria-label={t("Vybrať {kod}", { kod: s.sku ?? "" })}
                      />
                    </td>
                    <td className="p-3 whitespace-nowrap font-medium tabular-nums">{s.sku ?? "—"}</td>
                    <td
                      className="min-w-[10rem] max-w-[22rem] break-words p-3 text-foreground"
                      // Dvojklik premenuje — prvý klik nesmie odísť na kartu.
                      data-neotvarat={!isArchived && canMutate ? "" : undefined}
                      onDoubleClick={() => {
                        if (isArchived || !canMutate) return;
                        setEditingNameId(s.id);
                        setEditingNameValue(displayName);
                      }}
                      title={t("Dvojklik pre úpravu názvu")}
                    >
                      {isEditingName ? (
                        <div className="flex items-center gap-1">
                          <input
                            autoFocus
                            value={editingNameValue}
                            onChange={(e) => setEditingNameValue(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") commitInlineName(s);
                              if (e.key === "Escape") setEditingNameId(null);
                            }}
                            onBlur={() => commitInlineName(s)}
                            className="w-full rounded-md border border-input bg-background px-2 py-1 text-sm"
                          />
                          <button
                            aria-label={t("Uložiť")}
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => commitInlineName(s)}
                            className="rounded-md p-1 hover:bg-accent"
                          >
                            <Check className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ) : (
                        displayName
                      )}
                    </td>
                    <td className="p-3 text-right tabular-nums whitespace-nowrap">
                      {formatujCislo(qty, 0, 2)}
                    </td>
                    <td className="p-3 text-right tabular-nums whitespace-nowrap text-muted-foreground">
                      {reserved > 0 ? formatujCislo(reserved, 0, 2) : "—"}
                    </td>
                    <td
                      className={`p-3 text-right tabular-nums whitespace-nowrap ${belowAvail ? "font-semibold text-warning" : ""}`}
                    >
                      {belowAvail && <AlertTriangle className="mr-1 inline h-3.5 w-3.5 align-[-2px]" />}
                      {formatujCislo(available, 0, 2)}
                    </td>
                    <td className="p-3 text-right tabular-nums whitespace-nowrap">
                      {formatujCislo(s.min_stock, 0, 2)}
                    </td>
                    <td className="suma p-3 text-right whitespace-nowrap">
                      {formatujJednotkovuCenu(s.purchase_price, mena.kod)}
                    </td>
                    <td className="suma p-3 text-right font-normal whitespace-nowrap text-muted-foreground">
                      {s.avg_purchase_price != null
                        ? formatujJednotkovuCenu(s.avg_purchase_price, mena.kod)
                        : "—"}
                    </td>
                    <td className="suma p-3 text-right whitespace-nowrap">
                      {nakupnaNamiestoPredajnej && !(Number(s.sale_price) > 0) && Number(s.purchase_price) > 0 ? (
                        <span
                          className="text-muted-foreground"
                          title={t("Predajná cena nie je zadaná — zobrazená je nákupná")}
                        >
                          {formatujJednotkovuCenu(s.purchase_price, mena.kod)} {t("(nákupná)")}
                        </span>
                      ) : (
                        formatujJednotkovuCenu(s.sale_price, mena.kod)
                      )}
                    </td>
                    <td className="p-2 text-right">
                      <div className="inline-flex items-center gap-0.5">
                        {isArchived ? (
                          canMutate && (
                            <>
                              <button
                                onClick={async () => {
                                  const cid = getActiveCompanyId();
                                  if (!cid) return;
                                  const { error } = await supabase
                                    .from("stock_items")
                                    .update({ archived_at: null })
                                    .eq("id", s.id)
                                    .eq("company_id", cid);
                                  if (error) return toast.error(error.message);
                                  toast.success(t("Obnovené"));
                                  load();
                                }}
                                className="rounded-md p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground"
                                title={t("Obnoviť z archívu")}
                              >
                                <ArchiveRestore className="h-4 w-4" />
                              </button>
                              <button
                                onClick={() => zmazKartu(s)}
                                className="rounded-md p-1.5 text-destructive hover:bg-destructive/10"
                                title={t("Zmazať natrvalo")}
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </>
                          )
                        ) : (
                          <>
                            {/* Skladová karta (pohyby, rezervácie, priemerná
                                nákupná cena) sa dala doteraz otvoriť len z
                                detailu pohybu alebo zo zoznamu pod minimom —
                                z tohto zoznamu na ňu neviedlo nič. */}
                            {s.product_id && (
                              <Link
                                to="/sklad/produkty/$id"
                                params={{ id: s.product_id }}
                                className="rounded-md p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground"
                                title={t("Skladová karta")}
                              >
                                <FileText className="h-4 w-4" />
                              </Link>
                            )}
                            {canMutate && (
                              <>
                                <Link
                                  to="/sklad/prijem"
                                  search={{ polozka: s.id }}
                                  className="rounded-md p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground"
                                  title={t("Naskladniť")}
                                >
                                  <Plus className="h-4 w-4" />
                                </Link>
                                <button
                                  onClick={() => setEditing(s)}
                                  className="rounded-md p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground"
                                  title={t("Upraviť")}
                                >
                                  <Pencil className="h-4 w-4" />
                                </button>
                                <button
                                  onClick={async () => {
                                    const cid = getActiveCompanyId();
                                    if (!cid) return;
                                    if (!(await potvrd(t("Archivovať túto skladovú kartu?"))))
                                      return;
                                    const { error } = await supabase
                                      .from("stock_items")
                                      .update({ archived_at: new Date().toISOString() })
                                      .eq("id", s.id)
                                      .eq("company_id", cid);
                                    if (error) return toast.error(error.message);
                                    toast.success(t("Archivované"));
                                    load();
                                  }}
                                  className="rounded-md p-1.5 text-destructive hover:bg-destructive/10"
                                  title={t("Archivovať")}
                                >
                                  <Archive className="h-4 w-4" />
                                </button>
                              </>
                            )}
                          </>
                        )}
                      </div>
                    </td>
                  </KlikatelnyRiadok>
                );
              })}
            </tbody>
          </table>
        </div>
        {stranky()}
      </PageBody>

      {editing && (
        <div
          className={`fixed inset-0 z-50 grid place-items-center p-4 bg-[var(--w-prekrytie,rgb(0_0_0/0.4))] backdrop-blur-[2px]`}
          onClick={() => setEditing(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={t("Skladová karta")}
            className="w-full max-w-2xl rounded-2xl border border-border bg-popover p-5 shadow-2xl sm:p-6 max-h-[calc(100dvh-2rem)] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-lg font-semibold">{t("Upraviť skladovú kartu")}</h2>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                save(editing);
              }}
              className="mt-4 grid gap-3 sm:grid-cols-2"
            >
              <label className="block sm:col-span-2">
                <span className="text-sm font-semibold">{t("Produkt")}</span>
                <select
                  value={editing.product_id ?? ""}
                  onChange={(e) => setEditing({ ...editing, product_id: e.target.value || null })}
                  className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                >
                  <option value="">{t("— bez napojenia —")}</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
              <In
                label="Skladový kód (SKU)"
                value={editing.sku ?? ""}
                onChange={(v) => setEditing({ ...editing, sku: v })}
              />
              <In
                label="Čiarový kód"
                value={editing.barcode ?? ""}
                onChange={(v) => setEditing({ ...editing, barcode: v })}
              />
              <In
                label="Nákupná cena"
                type="number"
                step={KROK_CENY}
                value={String(editing.purchase_price)}
                onChange={(v) => setEditing({ ...editing, purchase_price: Number(v) })}
              />
              <In
                label="Predajná cena (aj v cenníku)"
                type="number"
                step={KROK_CENY}
                value={String(editing.sale_price)}
                onChange={(v) => setEditing({ ...editing, sale_price: Number(v) })}
              />
              <In
                label="DPH %"
                type="number"
                value={String(editing.vat_rate)}
                onChange={(v) => setEditing({ ...editing, vat_rate: Number(v) })}
              />
              <In
                label="MJ"
                value={editing.unit}
                onChange={(v) => setEditing({ ...editing, unit: v })}
              />
              <In
                label="Minimálny stav"
                type="number"
                value={String(editing.min_stock)}
                onChange={(v) => setEditing({ ...editing, min_stock: Number(v) })}
              />
              {editing.id && (
                /*
                  Stav sa tu nedá prepísať zámerne — počíta sa z pohybov, inak
                  by sa rozišiel s hodnotou skladu a v pohyboch by chýbal
                  riadok, ktorý ho zmenil. Doteraz to ale nikde nebolo povedané
                  a z tohto okna neviedla na naskladnenie žiadna cesta.
                */
                <div className="sm:col-span-2 rounded-xl border border-border bg-muted/40 p-3 sm:p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-sm text-muted-foreground">
                        {t("Stav na sklade")}
                      </div>
                      <div className="text-lg font-semibold tabular-nums">
                        {(levels[editing.id] ?? 0).toLocaleString("sk-SK")} {editing.unit}
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Link
                        to="/sklad/prijem"
                        search={{ polozka: editing.id }}
                        className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-sm font-semibold text-primary-foreground hover:bg-primary-hover"
                      >
                        <Plus className="h-4 w-4" /> {t("Naskladniť")}
                      </Link>
                      <Link
                        to="/sklad/vydaj"
                        search={{ polozka: editing.id }}
                        className="inline-flex items-center gap-1.5 rounded-md border border-input bg-card px-3 py-1.5 text-sm font-semibold hover:bg-accent"
                      >
                        {t("Vydať")}
                      </Link>
                    </div>
                  </div>
                  <p className="mt-2 text-xs text-muted-foreground">
                    {t(
                      "Stav sa počíta z pohybov, preto sa nedá prepísať ručne. Tovar pridáte príjmom, uberiete výdajom a rozdiel oproti skutočnosti zrovnáte",
                    )}{" "}
                    <Link to="/sklad/inventura" className="text-primary hover:underline">
                      {t("inventúrou")}
                    </Link>
                    .
                  </p>
                </div>
              )}
              <label className="sm:col-span-2 inline-flex cursor-pointer items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  className="accent-primary"
                  checked={editing.track_stock}
                  onChange={(e) => setEditing({ ...editing, track_stock: e.target.checked })}
                />
                {t("Sledovať sklad")}
              </label>
              <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditing(null)}
                  className="rounded-md border border-input bg-card px-4 py-2 text-sm font-semibold hover:bg-accent"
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
            {editing.id && (
              <div className="mt-5 rounded-xl border border-border bg-muted/40 p-4">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex items-center gap-2 text-sm font-semibold">
                    <History className="h-4 w-4" /> {t("Posledné pohyby")}
                  </div>
                  <Link
                    to="/sklad/pohyby"
                    search={{ stock_item_id: editing.id }}
                    className="text-xs text-primary hover:underline"
                  >
                    {t("Všetky pohyby →")}
                  </Link>
                </div>
                {recentMovements.length === 0 ? (
                  <div className="text-xs text-muted-foreground">{t("Žiadne pohyby.")}</div>
                ) : (
                  <ul className="space-y-1 text-xs">
                    {recentMovements.map((m) => (
                      <li key={m.id} className="flex items-center justify-between gap-3">
                        <span className="whitespace-nowrap tabular-nums text-muted-foreground">
                          {new Date(m.created_at).toLocaleString(lokalJazyka(jazyk))}
                        </span>
                        <span className="font-medium">{t(pohybNazov(m.type))}</span>
                        <span
                          className={
                            pohybDelta(m.type, m.quantity) >= 0
                              ? "font-medium text-primary tabular-nums"
                              : "font-medium text-destructive tabular-nums"
                          }
                        >
                          {pohybText(m.type, m.quantity)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {creating && (
        <div
          className={`fixed inset-0 z-50 grid place-items-center p-4 overflow-y-auto bg-[var(--w-prekrytie,rgb(0_0_0/0.4))] backdrop-blur-[2px]`}
          onClick={() => !saving && setCreating(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={t("Nová položka na sklad")}
            className="w-full max-w-2xl rounded-2xl border border-border bg-popover p-5 shadow-2xl sm:p-6 my-8 max-h-[calc(100dvh-2rem)] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-lg font-semibold">{t("Pridať tovar")}</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              {t(
                "Vytvorí produkt a skladovú kartu. Ak zadáte počiatočný stav, vytvorí sa aj príjem.",
              )}
            </p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                createProduct(creating);
              }}
              className="mt-4 grid gap-3 sm:grid-cols-2"
            >
              <label className="block sm:col-span-2">
                <span className="text-sm font-semibold">{t("Názov *")}</span>
                <input
                  required
                  autoFocus
                  value={creating.name}
                  onChange={(e) => setCreating({ ...creating, name: e.target.value })}
                  className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                />
              </label>
              <In
                label="Skladový kód (SKU)"
                value={creating.sku}
                onChange={(v) => setCreating({ ...creating, sku: v })}
              />
              <In
                label="Čiarový kód"
                value={creating.barcode}
                onChange={(v) => setCreating({ ...creating, barcode: v })}
              />
              <In
                label="Jednotka"
                value={creating.unit}
                onChange={(v) => setCreating({ ...creating, unit: v })}
              />
              <In
                label="DPH %"
                type="number"
                value={String(creating.vat_rate)}
                onChange={(v) => setCreating({ ...creating, vat_rate: Number(v) || 0 })}
              />
              <In
                label="Predajná cena"
                type="number"
                step={KROK_CENY}
                value={String(creating.sale_price)}
                onChange={(v) => setCreating({ ...creating, sale_price: Number(v) || 0 })}
              />
              <In
                label="Nákupná cena"
                type="number"
                step={KROK_CENY}
                value={String(creating.purchase_price)}
                onChange={(v) => setCreating({ ...creating, purchase_price: Number(v) || 0 })}
              />
              <In
                label="Minimálny stav"
                type="number"
                value={String(creating.min_stock)}
                onChange={(v) => setCreating({ ...creating, min_stock: Number(v) || 0 })}
              />
              <label className="sm:col-span-2 inline-flex cursor-pointer items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  className="accent-primary"
                  checked={creating.track_stock}
                  onChange={(e) => setCreating({ ...creating, track_stock: e.target.checked })}
                />
                {t("Sledovať sklad")}
              </label>
              <div className="sm:col-span-2 mt-2 rounded-xl border border-border bg-muted/40 p-3 sm:p-4">
                <div className="mb-2 text-sm font-semibold">
                  {t("Počiatočný stav (voliteľné)")}
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block">
                    <span className="text-sm font-semibold">{t("Sklad")}</span>
                    <select
                      value={creating.warehouse_id}
                      onChange={(e) => setCreating({ ...creating, warehouse_id: e.target.value })}
                      className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                    >
                      {warehouses.map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <In
                    label="Počiatočné množstvo"
                    type="number"
                    value={String(creating.initial_quantity)}
                    onChange={(v) => setCreating({ ...creating, initial_quantity: Number(v) || 0 })}
                  />
                </div>
              </div>
              <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setCreating(null)}
                  className="rounded-md border border-input bg-card px-4 py-2 text-sm font-semibold hover:bg-accent disabled:opacity-60"
                >
                  {t("Zrušiť")}
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary-hover disabled:opacity-60"
                >
                  {saving ? t("Ukladám…") : t("Pridať tovar")}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <StockSettingsDialog open={settingsOpen} onOpenChange={setSettingsOpen} onChanged={load} />
    </>
  );
}

function In({
  label,
  value,
  onChange,
  type = "text",
  step,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
  step?: string;
}) {
  const { t } = useT();
  return (
    <label className="block">
      <span className="text-sm font-semibold">{t(label)}</span>
      <input
        type={type}
        step={step}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
      />
    </label>
  );
}

function DebugLine({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <span className="font-medium">{label}:</span> <span className="break-all">{value}</span>
    </div>
  );
}
