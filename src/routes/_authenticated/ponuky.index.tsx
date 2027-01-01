import { formatujMenu } from "@/lib/faktero/mena";
import { preloz } from "@/lib/i18n/jazyk";
import { useT } from "@/lib/i18n/useT";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { PageHeader, PageBody } from "@/components/faktero/AppShell";
import { TabulkaZoznamu } from "@/components/faktero/TabulkaZoznamu";
import { Plus, Trash2, RotateCcw, Hash } from "lucide-react";
import { toast } from "sonner";
import { usePagedList } from "@/hooks/usePagedList";
import { ListPagination, ConfirmDialog, BulkBar } from "@/components/faktero/ListControls";
import { DocumentListToolbar, HlavickaViac, type StlpecTriedenia } from "@/components/faktero/DocumentListToolbar";
import { TriedenaHlavicka } from "@/components/faktero/TriedenaHlavicka";
import type { MapaTriedenia } from "@/lib/faktero/triedenie-zoznamu";
import { useListFilters, zoznamSearch } from "@/hooks/useListFilters";
import { filtrujObdobie } from "@/lib/faktero/obdobie-filter";
import { datumNaDoklade } from "@/lib/faktero/faktura-jazyk";
import { ResponsiveTable, MobileListCard } from "@/components/faktero/ResponsiveTable";
import { KlikatelnyRiadok } from "@/components/faktero/KlikatelnyRiadok";
import { StavOdznak, tonStavu, type TonStavu } from "@/components/faktero/web/Stav";

export const Route = createFileRoute("/_authenticated/ponuky/")({
  head: ({ match }) => ({ meta: [{ title: preloz(match.context.jazyk, "Cenové ponuky — Faktero") }] }),
  validateSearch: (s: Record<string, unknown>) => ({ ...zoznamSearch(s) }),
  component: QuotesPage,
});

const STATUS_LABEL: Record<string, string> = {
  draft: "Koncept",
  sent: "Odoslaná",
  accepted: "Akceptovaná",
  rejected: "Zamietnutá",
  expired: "Expirovaná",
  converted: "Konvertovaná",
};
/* Tón odznaku stavu ponuky (Stav.tsx nemá mapu pre ponuky). */
const TON_PONUKY: Record<string, TonStavu> = {
  draft: "neutralny",
  sent: "priebeh",
  accepted: "uspech",
  rejected: "chyba",
  expired: "neutralny",
  converted: "uspech",
};

/**
 * Stĺpce triediteľné hlavičkou tabuľky (FAK-690). Radí databáza (stránkovaný
 * zoznam), stav podľa kódu `status`.
 */
const TRIEDENIE_PONUK: MapaTriedenia = {
  quote_number: {},
  customer_name: { aj: ["issue_date"] },
  issue_date: {},
  valid_until: {},
  total: {},
  status: { aj: ["issue_date"] },
};
const STLPCE_TRIEDENIA_PONUK: StlpecTriedenia[] = [
  { column: "quote_number", label: "Číslo" },
  { column: "customer_name", label: "Odberateľ" },
  { column: "issue_date", label: "Vystavená" },
  { column: "valid_until", label: "Platnosť do" },
  { column: "total", label: "Suma" },
  { column: "status", label: "Stav" },
];

function QuotesPage() {
  const { t } = useT();
  // Hľadanie, filtre, strana a počet na stranu sú v adrese.
  const lf = useListFilters({
    pageSizeKey: "quotes",
    defaultSort: { column: "issue_date", ascending: false },
  });
  // Ponuka má dátum vystavenia a platnosť do (`valid_until`) — iné dátumy nemá.
  const podla = lf.filter("podla") === "platnost" ? "platnost" : "vystavenie";
  const { od: obdobieOd, do: obdobieDo } = lf.rozsah("obdobie");
  const upravDotaz = useCallback(
    (dotaz: any) => {
      if (podla === "vystavenie")
        return filtrujObdobie(dotaz, "vystavenie", obdobieOd || null, obdobieDo || null);
      let d = dotaz;
      if (obdobieOd) d = d.gte("valid_until", obdobieOd);
      if (obdobieDo) d = d.lte("valid_until", obdobieDo);
      return d;
    },
    [podla, obdobieOd, obdobieDo],
  );
  const list = usePagedList({
    resource: "quotes",
    searchColumns: ["quote_number", "customer_name"],
    // Od najnovšej — `created_at` je pri importe čas importu, nie dátum dokladu.
    orderBy: { column: "issue_date", ascending: false },
    upravDotaz,
    riadenie: lf,
    triedenie: TRIEDENIE_PONUK,
    filterKey: `${podla}|${obdobieOd}|${obdobieDo}`,
  });
  // „Zobraziť vymazané“ je filter v adrese, kôš však prepína zoznam.
  const ajVymazane = lf.zapnute("vymazane");
  const setShowDeleted = list.setShowDeleted;
  useEffect(() => setShowDeleted(ajVymazane), [ajVymazane, setShowDeleted]);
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

  async function confirmRow() {
    if (!rowDelete) return;
    try {
      await list.softDelete([rowDelete.id]);
      toast.success(t("Ponuka vymazaná"));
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
        title={t("Cenové ponuky")}
        description={t("Vytvárajte a posielajte cenové ponuky odberateľom.")}
        action={
          <div className="flex flex-wrap gap-2">
            <HlavickaViac akcie={[{ label: "Číselné rady", icon: Hash, to: "/ciselne-rady" }]} />
            <Link
              to="/ponuky/nova"
              className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90"
            >
              <Plus className="h-4 w-4" /> {t("Nová ponuka")}
            </Link>
          </div>
        }
      />
      <PageBody>
        <DocumentListToolbar
          lf={lf}
          searchPlaceholder="Hľadať číslo, odberateľa…"
          sortColumns={STLPCE_TRIEDENIA_PONUK}
          filters={[
            {
              key: "obdobie",
              label: "Obdobie",
              type: "dateRange",
              dateFieldOptions: [
                { value: "vystavenie", label: "dátumu vystavenia" },
                { value: "platnost", label: "dátumu platnosti" },
              ],
            },
            { key: "vymazane", label: "Zobraziť vymazané", type: "checkbox" },
          ]}
        />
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
        <ResponsiveTable
          className="mt-3"
          items={list.kreslene}
          loading={list.loading}
          emptyText={list.showDeleted ? t("Žiadne vymazané ponuky.") : t("Žiadne cenové ponuky.")}
          mobileCard={(q: any) => (
            <MobileListCard
              ciel={{ to: "/ponuky/$id", params: { id: q.id } }}
              vybrane={!!list.selected[q.id]}
              onVyber={(zapnut) => list.toggleSelect(q.id, zapnut)}
              vyberPopis={t("Vybrať riadok")}
              title={q.quote_number}
              subtitle={q.customer_name ?? "—"}
              status={
                <StavOdznak ton={tonStavu(TON_PONUKY, q.status)}>
                  {STATUS_LABEL[q.status] ? t(STATUS_LABEL[q.status]) : q.status}
                </StavOdznak>
              }
              meta={`${datumNaDoklade(q.issue_date)}${q.valid_until ? ` · ${t("Platnosť do")} ${datumNaDoklade(q.valid_until)}` : ""}`}
              amount={formatujMenu(q.total, q.currency)}
              actions={
                list.showDeleted ? (
                  <button
                    aria-label={t("Obnoviť")}
                    title={t("Obnoviť")}
                    onClick={async () => {
                      try {
                        await list.restore([q.id]);
                        toast.success(t("Obnovené"));
                      } catch (e: any) {
                        toast.error(e?.message ?? t("Chyba"));
                      }
                    }}
                    className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs text-primary-hover hover:bg-primary/10"
                  >
                    <RotateCcw className="h-3.5 w-3.5" /> {t("Obnoviť")}
                  </button>
                ) : (
                  <button
                    onClick={() => setRowDelete(q)}
                    className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs text-destructive hover:bg-destructive/10"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> {t("Zmazať")}
                  </button>
                )
              }
            />
          )}
          desktop={
            <TabulkaZoznamu>
              <table className="w-full text-sm">
                <thead className="bg-muted/40 text-left text-xs font-semibold text-muted-foreground [&_th]:whitespace-nowrap">
                  <tr>
                    <th className="w-10 p-3">
                      <input
                        type="checkbox"
                        aria-label={t("Vybrať všetko")}
                        checked={list.allOnPageSelected}
                        onChange={(e) => list.toggleAllOnPage(e.target.checked)}
                      />
                      <span className="sr-only">{t("Výber")}</span>
                    </th>
                    <TriedenaHlavicka lf={lf} stlpec="quote_number" className="p-3">{t("Číslo")}</TriedenaHlavicka>
                    <TriedenaHlavicka lf={lf} stlpec="customer_name" className="p-3">{t("Odberateľ")}</TriedenaHlavicka>
                    <TriedenaHlavicka lf={lf} stlpec="issue_date" className="p-3">{t("Vystavená")}</TriedenaHlavicka>
                    <TriedenaHlavicka lf={lf} stlpec="valid_until" className="p-3">{t("Platnosť do")}</TriedenaHlavicka>
                    <TriedenaHlavicka lf={lf} stlpec="total" className="p-3 text-right" zarovnanie="right">{t("Suma")}</TriedenaHlavicka>
                    <TriedenaHlavicka lf={lf} stlpec="status" className="p-3">{t("Stav")}</TriedenaHlavicka>
                    <th><span className="sr-only">{t("Akcie")}</span></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {list.loading && (
                    <tr>
                      <td colSpan={8} className="p-8 text-center text-muted-foreground">
                        {t("Načítavam…")}
                      </td>
                    </tr>
                  )}
                  {!list.loading && list.rows.length === 0 && (
                    <tr>
                      <td colSpan={8} className="p-8 text-center text-muted-foreground">
                        {list.showDeleted ? t("Žiadne vymazané ponuky.") : t("Žiadne cenové ponuky.")}
                      </td>
                    </tr>
                  )}
                  {list.kreslene.map((q) => (
                    /*
                      Detail otvárali jednotlivé bunky a robili to cez
                      `window.location`, teda celým znovunačítaním stránky. Stav
                      ani akcie na ťuknutie nereagovali. Preklikateľný je po novom
                      celý riadok a ide to cez router — rovnako ako inde.
                    */
                    <KlikatelnyRiadok key={q.id} ciel={{ to: "/ponuky/$id", params: { id: q.id } }}>
                      <td className="p-3" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          aria-label={t("Vybrať riadok")}
                          checked={!!list.selected[q.id]}
                          onChange={(e) => list.toggleSelect(q.id, e.target.checked)}
                        />
                      </td>
                      <td className="whitespace-nowrap p-3 font-medium">
                        <Link
                          to="/ponuky/$id"
                          params={{ id: q.id }}
                          className="cislo-dokladu text-inherit no-underline"
                        >
                          {q.quote_number}
                        </Link>
                      </td>
                      <td className="p-3">
                        <span className="block max-w-[260px] truncate" title={q.customer_name ?? undefined}>
                          {q.customer_name ?? "—"}
                        </span>
                      </td>
                      <td className="whitespace-nowrap p-3">{datumNaDoklade(q.issue_date)}</td>
                      <td className="whitespace-nowrap p-3">{q.valid_until ? datumNaDoklade(q.valid_until) : "—"}</td>
                      <td className="suma whitespace-nowrap p-3 text-right">{formatujMenu(q.total, q.currency)}</td>
                      <td className="whitespace-nowrap p-3">
                        <StavOdznak ton={tonStavu(TON_PONUKY, q.status)}>
                          {STATUS_LABEL[q.status] ? t(STATUS_LABEL[q.status]) : q.status}
                        </StavOdznak>
                      </td>
                      <td className="p-3 text-right" onClick={(e) => e.stopPropagation()}>
                        {list.showDeleted ? (
                          <button
                            aria-label={t("Obnoviť")}
                            title={t("Obnoviť")}
                            onClick={async () => {
                              try {
                                await list.restore([q.id]);
                                toast.success(t("Obnovené"));
                              } catch (e: any) {
                                toast.error(e?.message ?? t("Chyba"));
                              }
                            }}
                            className="rounded p-1.5 text-primary hover:bg-primary/10"
                          >
                            <RotateCcw className="h-4 w-4" />
                          </button>
                        ) : (
                          <button aria-label={t("Zmazať")}
                            onClick={() => setRowDelete(q)}
                            className="rounded p-1.5 text-destructive hover:bg-destructive/10"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </td>
                    </KlikatelnyRiadok>
                  ))}
                </tbody>
              </table>
            </TabulkaZoznamu>
          }
        />
        {/* Prázdny zoznam už má hlášku v tabuľke — „Žiadne výsledky“ zo stránkovania by ju len zopakovalo. */}
        {list.total > 0 && (
          <ListPagination
            kreslenie={list.kreslenie}
            page={list.page}
            pageSize={list.pageSize}
            total={list.total}
            onPageChange={list.setPage}
            onPageSizeChange={list.setPageSize}
          />
        )}
      </PageBody>
      <ConfirmDialog
        open={!!rowDelete}
        title={t("Naozaj chcete vymazať túto ponuku?")}
        message={rowDelete ? t("Ponuka {cislo} bude skrytá z rozhrania.", { cislo: rowDelete.quote_number }) : ""}
        warning={
          rowDelete && (rowDelete.status === "sent" || rowDelete.status === "accepted")
            ? t("Ponuka už bola odoslaná alebo akceptovaná.")
            : undefined
        }
        onCancel={() => setRowDelete(null)}
        onConfirm={confirmRow}
      />
      <ConfirmDialog
        open={bulkDelete}
        title={t("Vymazať {n} ponúk?", { n: list.selectedIds.length })}
        message={t("Vybraté ponuky budú skryté z rozhrania.")}
        onCancel={() => setBulkDelete(false)}
        onConfirm={confirmBulk}
      />
      <ConfirmDialog
        open={bulkHardDelete}
        title={t("Natrvalo vymazať {n} ponúk?", { n: list.selectedIds.length })}
        message={t("Ponuky sa odstránia aj s položkami. Toto sa už nedá vrátiť.")}
        confirmLabel={t("Vymazať natrvalo")}
        onCancel={() => setBulkHardDelete(false)}
        onConfirm={confirmBulkHardDelete}
      />
    </>
  );
}
