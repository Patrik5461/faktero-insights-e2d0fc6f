import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { PageHeader, PageBody } from "@/components/faktero/AppShell";
import { TabulkaZoznamu } from "@/components/faktero/TabulkaZoznamu";
import { getActiveCompanyId } from "@/lib/faktero/active-company";
import {
  listDeliveryNoteImportsFn,
  getDeliveryNoteSignedUrlFn,
} from "@/lib/faktero/ai-delivery-note.functions";
import { FileText, ExternalLink, ScanLine, SearchX } from "lucide-react";
import { toast } from "sonner";
import { useT } from "@/lib/i18n/useT";
import { preloz } from "@/lib/i18n/jazyk";
import { DocumentListToolbar, type StlpecTriedenia } from "@/components/faktero/DocumentListToolbar";
import { TriedenaHlavicka, useTriedenieZoznamu } from "@/components/faktero/TriedenaHlavicka";
import type { MapaTriedenia } from "@/lib/faktero/triedenie-zoznamu";
import { useListFilters, zoznamSearch } from "@/hooks/useListFilters";
import { useStrankovanie } from "@/hooks/useStrankovanie";
import { NacitavanieStav } from "@/components/faktero/web/StavyObsahu";
import { KlikatelnyRiadok } from "@/components/faktero/KlikatelnyRiadok";
import { useKlikNaRiadok } from "@/hooks/useKlikNaRiadok";
import { cn } from "@/lib/utils";
import { EmptyState } from "@/components/faktero/ListControls";
import { Kopirovatelne, TlacidloKopirovat } from "@/components/faktero/Kopirovat";
import { useMenaFirmy } from "@/lib/faktero/krajina-firmy";
import { formatujMenu } from "@/lib/faktero/mena";
import { kurzPohybu } from "@/lib/faktero/sklad-mena";

/**
 * Hodnota importu: v mene dodacieho listu a pri cudzej mene aj prepočítaná na
 * menu firmy. Staršie importy (pred 12/2026) menu nemajú — boli v mene firmy.
 */
function HodnotaImportu({ m, menaFirmy }: { m: any; menaFirmy: string }) {
  const { t } = useT();
  const polozky: any[] = Array.isArray(m?.items) ? m.items : [];
  const zPoloziek = polozky.reduce(
    (s, it) => s + (Number(it?.quantity) || 0) * (Number(it?.unit_price) || 0),
    0,
  );
  const mena = m?.currency || menaFirmy;
  const domaca = m?.home_currency || menaFirmy;
  const vDoklade = m?.total_currency != null ? Number(m.total_currency) : zPoloziek;
  if (mena === domaca) return <span className="suma">{formatujMenu(vDoklade, domaca)}</span>;
  const k = kurzPohybu(
    {
      currency: mena,
      exchange_rate: m?.exchange_rate,
      exchange_rate_date: m?.exchange_rate_date,
      exchange_rate_source: m?.exchange_rate_source,
    },
    domaca === "CZK" ? "CZ" : "SK",
  );
  return (
    <span className="inline-flex flex-col items-end" title={k ? t("Kurz {banka} k {datum}: {kurz}", k) : undefined}>
      <span className="suma">{formatujMenu(vDoklade, mena)}</span>
      {m?.total_home != null && (
        <span className="suma text-xs text-muted-foreground">
          {formatujMenu(m.total_home, domaca)}
        </span>
      )}
    </span>
  );
}

export const Route = createFileRoute("/_authenticated/sklad/dodacie-listy")({
  head: ({ match }) => ({
    meta: [
      { title: preloz(match.context.jazyk, "História naskenovaných dodacích listov — Faktero") },
    ],
  }),
  validateSearch: (s: Record<string, unknown>) => ({ ...zoznamSearch(s) }),
  component: DeliveryNoteHistoryPage,
});

/**
 * Triedenie hlavičkou (FAK-690). Importy sa načítajú naraz, radí sa teda
 * v prehliadači. Dodávateľ a číslo DL nie sú stĺpce tabuľky, ležia v `metadata`
 * záznamu — kľúč v adrese je ich meno tam. Počty položiek a pohybov ani súbor
 * netriedime: ako poradie nič nehovoria.
 */
const TRIEDENIE_DODACICH_LISTOV: MapaTriedenia = {
  created_at: {},
  supplier: { hodnota: (r) => r.metadata?.supplier },
  delivery_number: { hodnota: (r) => r.metadata?.delivery_number },
};
const STLPCE_TRIEDENIA_DODACICH_LISTOV: StlpecTriedenia[] = [
  { column: "created_at", label: "Dátum" },
  { column: "supplier", label: "Dodávateľ" },
  { column: "delivery_number", label: "Číslo DL" },
];

/** Deň importu v miestnom čase — `created_at` je v UTC a po polnoci by patril včerajšku. */
function denImportu(ts: string): string {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function DeliveryNoteHistoryPage() {
  const { t } = useT();
  const listFn = useServerFn(listDeliveryNoteImportsFn);
  const menaFirmy = useMenaFirmy();
  const signFn = useServerFn(getDeliveryNoteSignedUrlFn);
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const lf = useListFilters({
    pageSizeKey: "dodacie-listy-importy",
    // Server vracia najnovšie importy navrchu — šípka pri „Dátum“.
    defaultSort: { column: "created_at", ascending: false },
  });
  const klik = useKlikNaRiadok();
  const { od: obdobieOd, do: obdobieDo } = lf.rozsah("obdobie");

  useEffect(() => {
    const cid = getActiveCompanyId();
    if (!cid) {
      setLoading(false);
      return;
    }
    listFn({ data: { company_id: cid } })
      .then((r) => setRows(r.rows))
      .catch((e) => toast.error(e?.message ?? t("Nepodarilo sa načítať.")))
      .finally(() => setLoading(false));
  }, [listFn]);

  // Hľadanie a obdobie len prechádzajú načítané importy.
  const hladane = lf.q.trim().toLowerCase();
  const zobrazene = useMemo(
    () =>
      rows.filter((r) => {
        const den = r.created_at ? denImportu(r.created_at) : "";
        if (obdobieOd && (!den || den < obdobieOd)) return false;
        if (obdobieDo && (!den || den > obdobieDo)) return false;
        if (!hladane) return true;
        const m = r.metadata ?? {};
        return [m.supplier, m.delivery_number, m.source_filename]
          .filter(Boolean)
          .some((v) => String(v).toLowerCase().includes(hladane));
      }),
    [rows, hladane, obdobieOd, obdobieDo],
  );
  // Zoradiť celý výber skôr, než ho stránkovanie rozkrája na strany.
  const zoradene = useTriedenieZoznamu(zobrazene, lf, TRIEDENIE_DODACICH_LISTOV);
  const strankovanie = useStrankovanie(zoradene, lf);

  async function openDoc(path: string) {
    /*
      Okno sa otvára hneď po kliknutí — Safari zablokuje `window.open` volaný
      až po `await` (už to nepovažuje za akciu používateľa). Adresa sa doplní
      po podpísaní (F-09).
    */
    const okno = window.open("", "_blank");
    try {
      const { url } = await signFn({ data: { storage_path: path } });
      if (okno) okno.location.href = url;
      else window.open(url, "_blank");
    } catch (e: any) {
      okno?.close();
      toast.error(e?.message ?? t("Nepodarilo sa otvoriť dokument."));
    }
  }

  return (
    <>
      <PageHeader
        title={t("História dodacích listov")}
        description={t("Prehľad AI importov zo naskenovaných dokumentov.")}
        action={
          <Link
            to="/sklad/dodaci-list"
            className="inline-flex items-center gap-2 rounded-md bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary-hover"
          >
            <ScanLine className="h-4 w-4" /> {t("Nový sken")}
          </Link>
        }
      />
      <PageBody>
        <DocumentListToolbar
          lf={lf}
          searchPlaceholder="Hľadať dodávateľa alebo číslo"
          filters={[{ key: "obdobie", label: "Obdobie", type: "dateRange" }]}
          sortColumns={STLPCE_TRIEDENIA_DODACICH_LISTOV}
        />
        {loading ? (
          <NacitavanieStav />
        ) : rows.length === 0 ? (
          <div className="rounded-xl border border-border bg-card">
            <EmptyState icon={ScanLine} title="Zatiaľ žiadne AI importy dodacích listov." />
          </div>
        ) : zobrazene.length === 0 ? (
          <div className="rounded-xl border border-border bg-card">
            <EmptyState icon={SearchX} title="Nič nevyhovuje filtru." />
          </div>
        ) : (
          <>
            {/* Mobil: karty — šesť stĺpcov sa na úzky displej nezmestí. */}
            <div className="space-y-2 md:hidden">
              {strankovanie.viditelne.map((r) => {
                const m = r.metadata ?? {};
                const c = m.counts ?? {};
                const items = Array.isArray(m.items) ? m.items.length : 0;
                const pk = klik(null, {
                  naKlik: m.storage_path ? () => openDoc(m.storage_path) : undefined,
                  klavesnica: false,
                });
                return (
                  <div
                    key={r.id}
                    {...pk}
                    className={cn(pk.className, "rounded-xl border border-border bg-card p-4 text-sm")}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="break-words font-semibold">
                          <Kopirovatelne hodnota={m.supplier ?? "—"} popis={t("Dodávateľ")} />
                        </div>
                        <div className="text-xs tabular-nums text-muted-foreground">
                          {new Date(r.created_at).toLocaleString("sk-SK")}
                        </div>
                      </div>
                      <Kopirovatelne hodnota={m.delivery_number ?? "—"} popis={t("Číslo DL")} className="shrink-0">
                        <span className="cislo-dokladu whitespace-nowrap text-xs">{m.delivery_number ?? "—"}</span>
                      </Kopirovatelne>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                      <span>
                        {t("Položiek {n} · pohybov {p}", { n: items, p: c.movements ?? "—" })}
                      </span>
                      <HodnotaImportu m={m} menaFirmy={menaFirmy.kod} />
                      {m.storage_path && (
                        <button
                          onClick={() => openDoc(m.storage_path)}
                          className="inline-flex min-w-0 items-center gap-1 font-semibold text-primary hover:underline"
                        >
                          <FileText className="h-3.5 w-3.5 shrink-0" />
                          <span className="truncate">{m.source_filename ?? t("otvoriť")}</span>
                          <ExternalLink className="h-3 w-3 shrink-0" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
            <TabulkaZoznamu className="hidden md:block">
              <table className="w-full text-sm">
                <thead className="bg-muted/40 text-xs text-muted-foreground">
                  <tr>
                    <TriedenaHlavicka lf={lf} stlpec="created_at" className="p-3 text-left">{t("Dátum")}</TriedenaHlavicka>
                    <TriedenaHlavicka lf={lf} stlpec="supplier" className="p-3 text-left">{t("Dodávateľ")}</TriedenaHlavicka>
                    <TriedenaHlavicka lf={lf} stlpec="delivery_number" className="p-3 text-left">{t("Číslo DL")}</TriedenaHlavicka>
                    <th className="p-3 text-right">{t("Položiek")}</th>
                    <th className="p-3 text-right">{t("sklad::Pohybov")}</th>
                    <th className="p-3 text-right">{t("Hodnota")}</th>
                    <th className="p-3 text-left">{t("Dokument")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {strankovanie.viditelne.map((r) => {
                    const m = r.metadata ?? {};
                    const c = m.counts ?? {};
                    const items = Array.isArray(m.items) ? m.items.length : 0;
                    return (
                      <KlikatelnyRiadok
                        key={r.id}
                        naKlik={m.storage_path ? () => openDoc(m.storage_path) : undefined}
                      >
                        <td className="whitespace-nowrap p-3 tabular-nums text-muted-foreground">
                          {new Date(r.created_at).toLocaleString("sk-SK")}
                        </td>
                        <td className="max-w-[18rem] break-words p-3 font-medium">
                          <Kopirovatelne hodnota={m.supplier ?? "—"} popis={t("Dodávateľ")} />
                        </td>
                        <td className="whitespace-nowrap p-3">
                          <Kopirovatelne hodnota={m.delivery_number ?? "—"} popis={t("Číslo DL")}>
                            <span className="cislo-dokladu">{m.delivery_number ?? "—"}</span>
                          </Kopirovatelne>
                        </td>
                        <td className="p-3 text-right tabular-nums">{items}</td>
                        <td className="p-3 text-right tabular-nums">{c.movements ?? "—"}</td>
                        <td className="whitespace-nowrap p-3 text-right">
                          <HodnotaImportu m={m} menaFirmy={menaFirmy.kod} />
                        </td>
                        <td className="max-w-[16rem] p-3">
                          {m.storage_path ? (
                            <button
                              onClick={() => openDoc(m.storage_path)}
                              className="inline-flex max-w-full items-center gap-1 text-primary hover:underline"
                              title={m.source_filename ?? undefined}
                            >
                              <FileText className="h-3.5 w-3.5 shrink-0" />{" "}
                              <span className="truncate">{m.source_filename ?? t("otvoriť")}</span>{" "}
                              <ExternalLink className="h-3 w-3 shrink-0" />
                            </button>
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </td>
                      </KlikatelnyRiadok>
                    );
                  })}
                </tbody>
              </table>
            </TabulkaZoznamu>
            {strankovanie.stranky()}
          </>
        )}
      </PageBody>
    </>
  );
}
