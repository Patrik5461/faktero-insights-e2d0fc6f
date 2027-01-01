import { poDavkach } from "@/lib/faktero/po-davkach";
import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { getActiveCompanyId } from "@/lib/faktero/active-company";
import { useStoredPageSize } from "@/components/faktero/ListControls";
import type { ListFilters } from "@/hooks/useListFilters";
import { usePostupneVsetky } from "@/hooks/usePostupneVsetky";
import { VSETKY_NA_STRANU } from "@/lib/faktero/velkosti-strany";
import { obnovZKosa } from "@/lib/faktero/obnova-z-kosa";
import { zoradDotaz, type MapaTriedenia } from "@/lib/faktero/triedenie-zoznamu";
import { MAX_PORADIA, ulozPoradieZoznamu, type AgendaPoradia } from "@/lib/faktero/poradie-zoznamu";

type SoftDeletable = "invoices" | "quotes" | "recurring_invoices" | "customers" | "products";

export type Zoradenie = { column: string; ascending?: boolean };

export type PagedListOptions = {
  resource: SoftDeletable;
  searchColumns?: string[]; // ilike OR search
  /**
   * Ďalšia podmienka do toho istého `or` ako hľadanie (napr. `id.in.(…)`
   * z tolerantného hľadania s preklepom) pre napísaný text; null = nič.
   * Volá sa pri každom vykreslení — má byť rýchla; dotaz sa zopakuje, keď
   * sa vrátený reťazec zmení. Platí len pri neprázdnom hľadaní.
   */
  hladanieNavyse?: (hladane: string) => string | null;
  /** Predvolené zoradenie. Používateľ si ho môže prestaviť cez `setSort`. */
  orderBy?: Zoradenie;
  /** Kľúč, pod ktorým sa zapamätá voľba zoradenia. Bez neho sa nepamätá. */
  sortKey?: string;
  pageSizeKey?: string; // localStorage key suffix
  /** Pole hodnôt = ktorákoľvek z nich (`in`). */
  equals?: Record<string, string | number | boolean | null | string[]>;
  /**
   * Ďalšie podmienky dotazu (obdobie, len neexportované…). Dotaz sa
   * prepočíta, keď sa zmení `filterKey` — funkcia sama sa porovnávať nedá.
   */
  upravDotaz?: (q: any) => any;
  filterKey?: string;
  /**
   * Stav z adresy (`useListFilters`) — strana, počet na stranu, hľadanie
   * a zoradenie sa potom neriadia vnútorným stavom, ale adresou.
   */
  riadenie?: ListFilters;
  /**
   * Stĺpce pre `select` — predvolene všetky. Zoznam, ktorý číta len časť,
   * si tu povie, čo potrebuje (menšia stránka, rýchlejšie spracovanie).
   */
  stlpce?: string;
  /**
   * Triediteľné stĺpce (hlavičky tabuľky, FAK-690) — ďalšie stĺpce na
   * dotriedenie. Radí vždy databáza, takže poradie platí naprieč stranami.
   */
  triedenie?: MapaTriedenia;
  /**
   * Zoznam dokladov, z ktorého sa otvára detail so šípkami ‹ › — po načítaní
   * sa (na pozadí, len stĺpec `id`) zapíše poradie celého filtra, aby šípky
   * išli po zozname aj cez hranicu strany (`poradie-zoznamu.ts`).
   */
  poradie?: AgendaPoradia;
};

/** Zapamätané zoradenie zoznamu — nech si to klient nemusí prestavovať zakaždým. */
function nacitajZoradenie(kluc: string | undefined, vychodzie: Zoradenie): Zoradenie {
  if (!kluc || typeof window === "undefined") return vychodzie;
  try {
    const ulozene = window.localStorage.getItem(`faktero.sort.${kluc}`);
    if (!ulozene) return vychodzie;
    const p = JSON.parse(ulozene);
    return typeof p?.column === "string"
      ? { column: p.column, ascending: !!p.ascending }
      : vychodzie;
  } catch {
    return vychodzie;
  }
}

/** ID vybraných riadkov, ktoré sú v `rows` (v poradí zoznamu). */
export function vybraneZRiadkov(
  rows: { id: string }[],
  selected: Record<string, boolean>,
): string[] {
  return rows.filter((r) => selected[r.id]).map((r) => r.id);
}

export function usePagedList({
  resource,
  searchColumns = [],
  hladanieNavyse,
  orderBy,
  sortKey,
  pageSizeKey,
  equals,
  upravDotaz,
  filterKey,
  riadenie,
  stlpce = "*",
  triedenie,
  poradie,
}: PagedListOptions) {
  const [pageSize, setPageSize] = useStoredPageSize(pageSizeKey ?? resource);
  const vychodzieZoradenie = orderBy ?? { column: "created_at", ascending: false };
  const [sort, setSortStav] = useState<Zoradenie>(() =>
    nacitajZoradenie(sortKey, vychodzieZoradenie),
  );
  const setSort = useCallback(
    (z: Zoradenie) => {
      setSortStav(z);
      setPage(1);
      if (sortKey && typeof window !== "undefined") {
        try {
          window.localStorage.setItem(`faktero.sort.${sortKey}`, JSON.stringify(z));
        } catch {
          /* súkromný režim prehliadača — voľba sa jednoducho nezapamätá */
        }
      }
    },
    [sortKey],
  );
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [showDeleted, setShowDeleted] = useState(false);
  const [rows, setRows] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  /*
    „Označiť všetkých N podľa filtra" — riadky celého filtra naprieč
    stránkami. Načítajú sa po tisícke (strop PostgREST), každá dávka je nový
    dotaz so stabilným poradím. Zmena filtra, hľadania či koša výber zruší;
    prechod na inú stranu nie — výber patrí filtru, nie stránke.
  */
  const [vsetkyFiltra, setVsetkyFiltra] = useState<any[] | null>(null);
  const [nacitavamVsetky, setNacitavamVsetky] = useState(false);
  const [nonce, setNonce] = useState(0);

  // Riadené adresou: hodnoty a nastavovače idú z `useListFilters`.
  const r = riadenie;
  const pageV = r ? r.page : page;
  const setPageV = r ? r.setPage : setPage;
  const pageSizeV = r ? r.size : pageSize;
  const setPageSizeV = r ? r.setSize : setPageSize;
  const searchV = r ? r.q : search;
  const setSearchV = r ? r.setQ : setSearch;
  const sortV = r ? (r.sort ?? vychodzieZoradenie) : sort;
  const navyseV = hladanieNavyse && searchV.trim() ? hladanieNavyse(searchV) : null;
  const setSortV = r ? r.setSort : setSort;

  // Reset to page 1 when filters change
  // Riadený zoznam vracia na prvú stranu sám `useListFilters` — tu by pri
  // načítaní stránky zahodil stranu z adresy.
  useEffect(() => {
    if (!r) setPage(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search, showDeleted, pageSize, filterKey]);
  // Clear selection when page / filter / deleted toggle changes
  useEffect(() => {
    setSelected({});
  }, [pageV, pageSizeV, searchV, navyseV, showDeleted, nonce, filterKey]);
  // Výber celého filtra prežije len prechod medzi stranami.
  useEffect(() => {
    setVsetkyFiltra(null);
  }, [searchV, navyseV, showDeleted, nonce, filterKey, JSON.stringify(equals ?? {})]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Ten istý dotaz ako zoznam (filter, hľadanie, kôš) — bez zoradenia a stránky. */
  function zostavDotaz(cid: string, select: string, pocitat = false) {
    let q = supabase
      .from(resource as any)
      .select(select, pocitat ? { count: "exact" } : undefined)
      .eq("company_id", cid);
    if (equals) {
      for (const [k, v] of Object.entries(equals)) {
        q = v === null ? q.is(k, null) : Array.isArray(v) ? q.in(k, v) : q.eq(k, v);
      }
    }
    q = showDeleted ? q.not("deleted_at", "is", null) : q.is("deleted_at", null);
    if (upravDotaz) q = upravDotaz(q);
    if (searchV.trim() && searchColumns.length) {
      const term = searchV.trim().replace(/[%_,]/g, "");
      const casti = searchColumns.map((c) => `${c}.ilike.%${term}%`);
      if (navyseV) casti.push(navyseV);
      q = q.or(casti.join(","));
    }
    return q;
  }

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const cid = getActiveCompanyId();
      if (!cid) {
        setLoading(false);
        setRows([]);
        setTotal(0);
        return;
      }
      setLoading(true);
      const from = (pageV - 1) * pageSizeV;
      const to = from + pageSizeV - 1;
      /*
        Strana po tisícke — PostgREST vráti naraz najviac 1 000 riadkov, pri
        „Všetky“ (5 000 na stranu) by zvyšok ticho chýbal. Každá dávka je nový
        dotaz s tým istým stabilným poradím; počet sa pýta len s prvou.
      */
      const nacitane: any[] = [];
      let pocet = 0;
      let chyba: unknown = null;
      for (let zac = from; zac <= to; zac += 1000) {
        const po = Math.min(to, zac + 999);
        // Prázdne hodnoty (napr. faktúra bez dátumu dodania) vždy na koniec.
        // Dotriedenie `created_at` a `id` drží poradie stabilné, keď má viac
        // dokladov rovnakú hodnotu — inak by riadky preskakovali medzi stranami.
        const { data, error, count } = await zoradDotaz(
          zostavDotaz(cid, stlpce, zac === from),
          sortV,
          triedenie,
        ).range(zac, po);
        if (cancelled) return;
        if (error) {
          chyba = error;
          break;
        }
        if (zac === from) pocet = count ?? 0;
        nacitane.push(...(data ?? []));
        if (!data || data.length < po - zac + 1) break;
      }
      if (chyba) {
        console.error(`[usePagedList:${resource}]`, chyba);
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
    resource,
    stlpce,
    pageV,
    pageSizeV,
    searchV,
    showDeleted,
    nonce,
    sortV.column,
    sortV.ascending,
    searchColumns.join(","),
    navyseV,
    JSON.stringify(equals ?? {}),
    filterKey,
  ]);

  const reload = useCallback(() => setNonce((n) => n + 1), []);
  /*
    Pri „Všetky“ sa riadky strany kreslia postupne — `rows` ostáva celá strana
    (výber, doťahovanie odznakov), zoznam kreslí `kreslene`. Prenačítanie po
    úprave (nonce) nekreslenie nezačína odznova.
  */
  const { kreslene, kreslenie } = usePostupneVsetky(rows, pageSizeV === VSETKY_NA_STRANU, {
    reset: [
      pageV,
      pageSizeV,
      searchV,
      navyseV,
      showDeleted,
      sortV.column,
      sortV.ascending,
      filterKey,
      equals ?? null,
    ],
    pripravene: !loading,
  });
  /*
    Poradie celého filtra pre šípky v detaile — len id, po tisícke, s tým
    istým zoradením ako zoznam. Nezávisí od strany, takže prechod medzi
    stranami ho nenačítava znova.
  */
  useEffect(() => {
    if (!poradie) return;
    let cancelled = false;
    const casovac = setTimeout(async () => {
      const cid = getActiveCompanyId();
      if (!cid) return;
      const ids: string[] = [];
      try {
        for (let zac = 0; zac < MAX_PORADIA; zac += 1000) {
          const { data, error } = await zoradDotaz(zostavDotaz(cid, "id"), sortV, triedenie).range(
            zac,
            zac + 999,
          );
          if (cancelled || error) return;
          ids.push(...(data ?? []).map((r: any) => String(r.id)));
          if (!data || data.length < 1000) break;
        }
      } catch {
        return; // bez poradia idú šípky podľa uloženia
      }
      if (!cancelled) ulozPoradieZoznamu(poradie, cid, ids);
    }, 400);
    return () => {
      cancelled = true;
      clearTimeout(casovac);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    poradie,
    resource,
    searchV,
    showDeleted,
    nonce,
    sortV.column,
    sortV.ascending,
    searchColumns.join(","),
    navyseV,
    JSON.stringify(equals ?? {}),
    filterKey,
  ]);


  /*
    Vybrané sú len riadky, ktoré sú práve v zozname. Hromadná akcia nesmie
    zasiahnuť doklad, ktorý človek nevidí — po prenačítaní so zmeneným
    filtrom by inak v `selected` ostali skryté ID.
  */
  const naStrane = useMemo(() => rows.filter((r) => selected[r.id]), [rows, selected]);
  const selectedRows: any[] = vsetkyFiltra ?? naStrane;
  const selectedIds = useMemo(
    () => (vsetkyFiltra ? vsetkyFiltra.map((r) => r.id as string) : vybraneZRiadkov(rows, selected)),
    [vsetkyFiltra, rows, selected],
  );
  // Pri výbere celého filtra je označený každý riadok, aj na stranách, kam sa človek ešte len preklikne.
  const selectedOut = useMemo(
    () => (vsetkyFiltra ? Object.fromEntries(vsetkyFiltra.map((r) => [r.id as string, true])) : selected),
    [vsetkyFiltra, selected],
  );
  const allOnPageSelected = !!vsetkyFiltra || (rows.length > 0 && rows.every((r) => selected[r.id]));

  function toggleSelect(id: string, on?: boolean) {
    // Klik na riadok vo výbere celého filtra ho zúži na označené riadky tejto strany.
    if (vsetkyFiltra) {
      setVsetkyFiltra(null);
      setSelected({ ...Object.fromEntries(rows.map((r) => [r.id, true])), [id]: on ?? false });
      return;
    }
    setSelected((prev) => ({ ...prev, [id]: on ?? !prev[id] }));
  }
  /** „Vybrať všetko“ — zobrazené riadky stránky; `ids` obmedzí výber na tie, ktoré zoznam naozaj kreslí. */
  function toggleAllOnPage(on: boolean, ids?: string[]) {
    setVsetkyFiltra(null);
    if (on) {
      const viditelne = ids ?? rows.map((r) => r.id as string);
      setSelected(Object.fromEntries(viditelne.map((id) => [id, true])));
    } else setSelected({});
  }
  function clearSelection() {
    setVsetkyFiltra(null);
    setSelected({});
  }
  /** Označí všetky riadky aktuálneho filtra (aj na ďalších stranách) — po tisícke, stabilne podľa id. */
  async function selectAllMatching() {
    const cid = getActiveCompanyId();
    if (!cid) return;
    setNacitavamVsetky(true);
    try {
      const vsetky: any[] = [];
      for (let strana = 0; strana < 100; strana++) {
        const zac = strana * 1000;
        const { data, error } = await zostavDotaz(cid, stlpce)
          .order("id", { ascending: true })
          .range(zac, zac + 999);
        if (error) throw error;
        vsetky.push(...(data ?? []));
        if (!data || data.length < 1000) break;
      }
      setVsetkyFiltra(vsetky);
    } finally {
      setNacitavamVsetky(false);
    }
  }

  async function softDelete(ids: string[]) {
    if (!ids.length) return;
    const cid = getActiveCompanyId();
    if (!cid) return;
    const kedy = new Date().toISOString();
    // Po dávkach — stovky id v jednom `.in()` pretiahnu URL (400).
    await poDavkach(ids, async (davka) => {
      const { error } = await supabase
        .from(resource as any)
        .update({ deleted_at: kedy } as any)
        .in("id", davka)
        .eq("company_id", cid);
      if (error) throw error;
    });
    reload();
  }
  /**
   * Nenávratné zmazanie z koša. Položky dokladu, upomienky a e-mailové záznamy
   * odídu s ním (cudzie kľúče majú kaskádu), väzby z bankových transakcií a
   * exportov sa uvoľnia.
   */
  async function hardDelete(ids: string[]) {
    if (!ids.length) return;
    const cid = getActiveCompanyId();
    if (!cid) return;
    await poDavkach(ids, async (davka) => {
      const { error } = await supabase
        .from(resource as any)
        .delete()
        .in("id", davka)
        .eq("company_id", cid)
        // Poistka: natrvalo sa maže len to, čo už je v koši.
        .not("deleted_at", "is", null);
      if (error) throw error;
    });
    reload();
  }

  async function restore(ids: string[]) {
    if (!ids.length) return;
    const cid = getActiveCompanyId();
    if (!cid) return;
    await obnovZKosa(resource, ids, cid);
    reload();
  }

  return {
    /** Celá strana (pri „Všetky“ až 5 000 riadkov) — na výber a doťahovanie údajov. */
    rows,
    /** Riadky na nakreslenie — pri „Všetky“ postupne po 50, inak celá strana. */
    kreslene,
    /** Ovládač postupného kreslenia — podať pätičke (`ListPagination kreslenie={…}`). */
    kreslenie,
    total,
    loading,
    page: pageV,
    setPage: setPageV,
    pageSize: pageSizeV,
    setPageSize: setPageSizeV,
    search: searchV,
    setSearch: setSearchV,
    sort: sortV,
    setSort: setSortV,
    showDeleted,
    setShowDeleted,
    selected: selectedOut as Record<string, boolean>,
    selectedIds,
    selectedRows,
    allOnPageSelected,
    /** Označené sú všetky riadky filtra naprieč stránkami. */
    allMatchingSelected: !!vsetkyFiltra,
    selectAllMatching,
    loadingAllMatching: nacitavamVsetky,
    toggleSelect,
    toggleAllOnPage,
    clearSelection,
    reload,
    softDelete,
    hardDelete,
    restore,
  };
}
