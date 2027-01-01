import { useEffect, useMemo, useState } from "react";
import { podmienkySumy, sumaZHladania } from "@/lib/faktero/hladanie-sumy";
import { supabase } from "@/integrations/supabase/client";
import { getActiveCompanyId } from "@/lib/faktero/active-company";
import { useStoredPageSize } from "@/components/faktero/ListControls";
import { zoradDotaz, type MapaTriedenia } from "@/lib/faktero/triedenie-zoznamu";
import { usePostupneVsetky } from "@/hooks/usePostupneVsetky";
import { VSETKY_NA_STRANU } from "@/lib/faktero/velkosti-strany";

/**
 * Generic read-only paginated query for log/list tables.
 *
 * - Server-side pagination (Supabase `range` + `count: exact`).
 * - Optional case-insensitive OR-search across `searchColumns` (ilike).
 * - Optional equality filters (status, type, provider…).
 * - Optional date range against a single column.
 * - Scopes to the active company unless `companyScoped: false`.
 * - Persists page size in localStorage per `pageSizeKey`.
 *
 * Tables wired here are read-only logs — no soft delete, no selection state.
 */
export type LogFilters = Record<string, string | string[] | null | undefined>;

export type PagedLogsOptions = {
  resource: string;
  /** ilike OR-search across these columns. */
  searchColumns?: string[];
  /** Stĺpec sumy — hľadaný text, ktorý je suma („120,50“), nájde aj pohyby s touto sumou (±). */
  amountColumn?: string;
  /** Equality filters (array = `in`); null/empty values are ignored. */
  filters?: LogFilters;
  /**
   * Nerovnosti — napríklad smer platby (`amount > 0`). Rovnosti na to nestačia
   * a bez toho by sa filtrovalo len v rámci zobrazenej strany.
   */
  compare?: Array<{ column: string; op: "gt" | "gte" | "lt" | "lte"; value: number | string }>;
  /** Column for the date range filter. Defaults to created_at. */
  dateColumn?: string;
  dateFrom?: string | null;
  dateTo?: string | null;
  orderBy?: { column: string; ascending?: boolean };
  /**
   * Triedenie hlavičkou (FAK-690): s mapou ide `orderBy` cez `zoradDotaz` —
   * prázdne hodnoty na koniec a stabilné dotriedenie (`created_at`, `id`), aby
   * sa riadky s rovnakou hodnotou neprehadzovali medzi stranami. Zmena
   * poradia vráti zoznam na prvú stranu. Bez mapy ostáva jednoduché `order`.
   */
  triedenie?: MapaTriedenia;
  pageSizeKey?: string;
  /** Extra column projection. */
  select?: string;
  /** Override company scoping (default true). When the table has no company_id, set false. */
  companyScoped?: boolean;
  /** Optional override for the company column name (default company_id). */
  companyColumn?: string;
  /** Manually scope to an arbitrary equality (e.g. recurring_invoice_id). */
  scope?: { column: string; value: string | null | undefined };
  /** Disable the query (e.g. while a required scope id is unresolved). */
  enabled?: boolean;
};

export function usePagedLogs(opts: PagedLogsOptions) {
  const {
    resource,
    searchColumns = [],
    amountColumn,
    filters,
    compare,
    dateColumn = "created_at",
    dateFrom,
    dateTo,
    orderBy,
    triedenie,
    pageSizeKey,
    select = "*",
    companyScoped = true,
    companyColumn = "company_id",
    scope,
    enabled = true,
  } = opts;

  const [pageSize, setPageSize] = useStoredPageSize(pageSizeKey ?? resource);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [rows, setRows] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [nonce, setNonce] = useState(0);

  const filterSignature = useMemo(
    () => JSON.stringify({ f: filters ?? {}, c: compare ?? [] }),
    [filters, compare],
  );

  // Reset to page 1 when filters change.
  useEffect(() => {
    setPage(1);
  }, [
    search,
    pageSize,
    filterSignature,
    dateFrom,
    dateTo,
    scope?.value,
    // Pri triedení hlavičkou by po zmene poradia ostala zobrazená napr. 5. strana.
    triedenie ? orderBy?.column : null,
    triedenie ? orderBy?.ascending : null,
  ]);

  useEffect(() => {
    if (!enabled) {
      setLoading(false);
      setRows([]);
      setTotal(0);
      return;
    }
    let cancelled = false;
    (async () => {
      const cid = companyScoped ? getActiveCompanyId() : null;
      if (companyScoped && !cid) {
        setLoading(false);
        setRows([]);
        setTotal(0);
        return;
      }
      if (scope && !scope.value) {
        setLoading(false);
        setRows([]);
        setTotal(0);
        return;
      }
      setLoading(true);
      const from = (page - 1) * pageSize;
      const to = from + pageSize - 1;
      const dotaz = (pocitat: boolean) => {
        let q = supabase
          .from(resource as any)
          .select(select, pocitat ? { count: "exact" } : undefined);
        if (companyScoped && cid) q = q.eq(companyColumn, cid);
        if (scope?.value) q = q.eq(scope.column, scope.value);
        if (filters) {
          for (const [k, v] of Object.entries(filters)) {
            if (v == null || v === "" || v === "all") continue;
            // Pole = ktorákoľvek z hodnôt (napr. nový kľúč zdroja aj jeho starý text).
            q = Array.isArray(v) ? (v.length ? q.in(k, v) : q) : q.eq(k, v);
          }
        }
        for (const c of compare ?? []) {
          q = (q as any)[c.op](c.column, c.value);
        }
        if (dateFrom) q = q.gte(dateColumn, dateFrom);
        if (dateTo) {
          // inclusive end-of-day
          const isDateOnly = /^\d{4}-\d{2}-\d{2}$/.test(dateTo);
          q = q.lte(dateColumn, isDateOnly ? `${dateTo}T23:59:59` : dateTo);
        }
        const term = search.trim().replace(/[%_,()]/g, "");
        if (term && searchColumns.length) {
          const suma = amountColumn ? sumaZHladania(search) : null;
          q = q.or(
            [
              ...searchColumns.map((c) => `${c}.ilike.%${term}%`),
              ...(suma != null && amountColumn ? podmienkySumy(amountColumn, suma) : []),
            ].join(","),
          );
        }
        const ord = orderBy ?? { column: "created_at", ascending: false };
        if (triedenie) q = zoradDotaz(q as any, ord, triedenie) as typeof q;
        else {
          q = q.order(ord.column, { ascending: !!ord.ascending });
          // Po dávkach musí byť poradie stabilné, inak by sa riadky na hranici dávky zdvojili či stratili.
          if (pageSize > 1000 && ord.column !== "id") q = q.order("id", { ascending: true });
        }
        return q;
      };
      /*
        Po tisícke — PostgREST vráti naraz najviac 1 000 riadkov, pri „Všetky“
        (5 000 na stranu) by zvyšok ticho chýbal. Počet len s prvou dávkou.
      */
      const nacitane: any[] = [];
      let pocet = 0;
      let chyba: { message: string } | null = null;
      for (let zac = from; zac <= to; zac += 1000) {
        const po = Math.min(to, zac + 999);
        const { data, error, count } = await dotaz(zac === from).range(zac, po);
        if (cancelled) return;
        if (error) {
          chyba = error;
          break;
        }
        if (zac === from) pocet = count ?? 0;
        nacitane.push(...((data as any[]) ?? []));
        if (!data || data.length < po - zac + 1) break;
      }
      if (chyba) {
        // Don't spam console with expected RLS / empty company scenarios.
        console.warn(`[usePagedLogs:${resource}]`, chyba.message);
        setRows([]);
        setTotal(0);
      } else {
        setRows(nacitane);
        setTotal(pocet);
      }
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [
    enabled,
    resource,
    select,
    page,
    pageSize,
    search,
    filterSignature,
    dateFrom,
    dateTo,
    dateColumn,
    orderBy?.column,
    orderBy?.ascending,
    searchColumns.join(","),
    companyScoped,
    companyColumn,
    scope?.column,
    scope?.value,
    nonce,
  ]);

  const reload = () => setNonce((n) => n + 1);
  // Pri „Všetky“ sa kreslí postupne; `rows` ostáva celá strana.
  const { kreslene, kreslenie } = usePostupneVsetky(rows, pageSize === VSETKY_NA_STRANU, {
    reset: [
      page,
      pageSize,
      search,
      filterSignature,
      dateFrom,
      dateTo,
      scope?.value,
      orderBy?.column,
      orderBy?.ascending,
    ],
    pripravene: !loading,
  });

  return {
    /** Celá strana (pri „Všetky“ až 5 000 riadkov). */
    rows,
    /** Riadky na nakreslenie — pri „Všetky“ postupne po 50. */
    kreslene,
    /** Ovládač postupného kreslenia — podať pätičke (`ListPagination kreslenie={…}`). */
    kreslenie,
    total,
    loading,
    page,
    setPage,
    pageSize,
    setPageSize,
    search,
    setSearch,
    reload,
  };
}
