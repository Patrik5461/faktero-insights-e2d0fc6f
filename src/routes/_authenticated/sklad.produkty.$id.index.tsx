import { formatujCislo, formatujJednotkovuCenu, formatujMenu } from "@/lib/faktero/mena";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  hodnotaPohybu,
  hodnotaZasoby,
  nakladovaCenaPohybu,
  pohybDelta,
  pohybText,
} from "@/lib/faktero/stock-pohyb";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { PageHeader, PageBody } from "@/components/faktero/AppShell";
import { getActiveCompanyId } from "@/lib/faktero/active-company";
import { getProductStockDetail, recomputeStockAvgCost } from "@/lib/faktero/stock.functions";
import { useStockPermissions } from "@/hooks/useStockPermissions";
import { ReservationsPanel } from "@/components/faktero/ReservationsPanel";
import { Download, FileText, Package, Pencil, Warehouse, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { useMenaFirmy } from "@/lib/faktero/krajina-firmy";
import { CenaVMeneDokladu, majuCudziuMenu } from "@/components/faktero/CenaVMeneDokladu";
import { useT } from "@/lib/i18n/useT";
import { NacitavanieStav } from "@/components/faktero/web/StavyObsahu";
import { KlikatelnyRiadok } from "@/components/faktero/KlikatelnyRiadok";
import { TRIEDA_KLIK_RIADKU, useKlikNaRiadok } from "@/hooks/useKlikNaRiadok";
import { cn } from "@/lib/utils";
import { StavOdznak, TON_DOKLADU } from "@/components/faktero/web/Stav";
import { preloz } from "@/lib/i18n/jazyk";

import { csvBunka } from "@/lib/faktero/export-helpers";
import { Kopirovatelne, TlacidloKopirovat } from "@/components/faktero/Kopirovat";
export const Route = createFileRoute("/_authenticated/sklad/produkty/$id/")({
  head: ({ match }) => ({ meta: [{ title: preloz(match.context.jazyk, "Skladová karta — Faktero") }] }),
  component: ProductStockDetail,
});

const TYPE_LABEL: Record<string, string> = {
  prijem: "Príjem",
  vydaj: "Výdaj",
  oprava: "Oprava",
  inventura: "Inventúra",
  faktura: "Faktúra",
  dobropis: "Dobropis",
};

const STAV_FAKTURY: Record<string, string> = {
  draft: "Koncept",
  issued: "Vystavená",
  sent: "Odoslaná",
  paid: "Uhradená",
  partially_paid: "Čiastočne uhradená",
  overdue: "Po splatnosti",
  cancelled: "Stornovaná",
};

function ProductStockDetail() {
  const { t } = useT();
  const mena = useMenaFirmy();
  const { id } = Route.useParams();
  const fetchDetail = useServerFn(getProductStockDetail);
  const recompute = useServerFn(recomputeStockAvgCost);
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [recomputing, setRecomputing] = useState(false);
  const { canMutate, canManage } = useStockPermissions();
  const klik = useKlikNaRiadok();

  useEffect(() => {
    const cid = getActiveCompanyId();
    if (!cid) {
      setLoading(false);
      return;
    }
    fetchDetail({ data: { company_id: cid, product_id: id } })
      .then((d) => setData(d))
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  }, [id, fetchDetail]);

  async function handleRecompute() {
    const cid = getActiveCompanyId();
    if (!cid || !data?.stockItem?.id) return;
    setRecomputing(true);
    try {
      await recompute({ data: { company_id: cid, stock_item_id: data.stockItem.id } });
      toast.success(t("Priemerná nákupná cena prepočítaná."));
      const d = await fetchDetail({ data: { company_id: cid, product_id: id } });
      setData(d);
    } catch (e: any) {
      toast.error(e?.message ?? t("Prepočet zlyhal."));
    } finally {
      setRecomputing(false);
    }
  }

  function exportMovementsCsv() {
    if (!data?.movements) return;
    const headers = ["Dátum", "Typ", "Množstvo", "Jedn. cena", "Hodnota", "Poznámka"].map((h) => t(h));
    const lines = [headers.join(";")];
    for (const m of data.movements) {
      lines.push(
        [
          new Date(m.created_at).toLocaleString("sk-SK"),
          t(TYPE_LABEL[m.type] ?? m.type),
          String(m.quantity),
          // Nákladová cena ako v tabuľke nižšie; `unit_price` je pri výdaji predajná (SA-06).
          nakladovaCenaPohybu(m).toFixed(5),
          hodnotaPohybu(m).toFixed(2),
          m.note ?? "",
        ]
          .map(csvBunka)
          .join(";"),
      );
    }
    const blob = new Blob(["\uFEFF" + lines.join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `pohyby-${data.product?.code ?? id}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  if (loading)
    return (
      <PageBody>
        <NacitavanieStav className="rounded-xl border border-border bg-card" />
      </PageBody>
    );
  if (!data?.product)
    return (
      <PageBody>
        <div className="rounded-xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">
          {t("Produkt sa nenašiel.")}
        </div>
      </PageBody>
    );

  const p = data.product;
  const si = data.stockItem;
  // Vážená nákupná cena, rovnako ako Prehľad skladu a Hodnota skladu (SA-05).
  const stockValue = si ? hodnotaZasoby(data.totalQuantity, si) : 0;

  return (
    <>
      <PageHeader
        title={p.name}
        description={t("Kód {kod}", { kod: si?.sku ?? p.code ?? "—" })}
        action={
          <div className="flex flex-wrap gap-2">
            {canMutate && (
              <Link
                to="/sklad/produkty/$id/upravit"
                params={{ id: p.id }}
                className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary-hover"
              >
                <Pencil className="h-4 w-4" /> {t("Upraviť kartu")}
              </Link>
            )}
            <button
              onClick={exportMovementsCsv}
              className="inline-flex items-center gap-1.5 rounded-md border border-input bg-card px-3 py-2 text-sm font-semibold hover:bg-accent"
            >
              <Download className="h-4 w-4" /> {t("Export pohybov CSV")}
            </button>
          </div>
        }
      />
      <PageBody>
        {/* Deväť kariet: 3 × 3 na desktope, po dvoch na mobile. */}
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3">
          <Stat
            label="Na sklade"
            value={`${formatujCislo(data.totalQuantity, 0, 2)} ${si?.unit ?? ""}`}
            kopirovat={formatujCislo(data.totalQuantity, 0, 2)}
          />
          <Stat
            label="Rezervované"
            value={`${formatujCislo(data.reservedQuantity ?? 0, 0, 2)} ${si?.unit ?? ""}`}
            kopirovat={formatujCislo(data.reservedQuantity ?? 0, 0, 2)}
          />
          <Stat
            label="K dispozícii"
            value={`${formatujCislo(Number(data.totalQuantity) - Number(data.reservedQuantity ?? 0), 0, 2)} ${si?.unit ?? ""}`}
            kopirovat={formatujCislo(Number(data.totalQuantity) - Number(data.reservedQuantity ?? 0), 0, 2)}
          />
          <Stat
            label="Hodnota skladu"
            value={formatujMenu(stockValue, mena.kod)}
            kopirovat={formatujCislo(stockValue, 2)}
            suma
          />
          <Stat
            label="Minimálny stav"
            value={si ? `${formatujCislo(si.min_stock, 0, 2)} ${si.unit}` : "—"}
            kopirovat={si ? formatujCislo(si.min_stock, 0, 2) : null}
          />
          <Stat
            label="Nákupná cena"
            value={si ? formatujJednotkovuCenu(si.purchase_price, mena.kod) : "—"}
            kopirovat={si ? formatujJednotkovuCenu(si.purchase_price) : null}
            suma
          />
          <Stat
            label="Predajná cena"
            value={si ? formatujJednotkovuCenu(si.sale_price, mena.kod) : "—"}
            kopirovat={si ? formatujJednotkovuCenu(si.sale_price) : null}
            suma
          />
          <Stat
            label="Priemerná nákupná cena"
            value={si ? formatujJednotkovuCenu(si.avg_purchase_price ?? 0, mena.kod) : "—"}
            kopirovat={si ? formatujJednotkovuCenu(si.avg_purchase_price ?? 0) : null}
            suma
          />
          <Stat
            label="Posledná nákupná cena"
            value={
              si?.last_purchase_price != null
                ? formatujJednotkovuCenu(si.last_purchase_price, mena.kod)
                : "—"
            }
            kopirovat={si?.last_purchase_price != null ? formatujJednotkovuCenu(si.last_purchase_price) : null}
            suma
            poznamka={
              si?.last_purchase_currency && si?.last_purchase_price_currency != null
                ? t("pôvodne {cena}", {
                    cena: formatujJednotkovuCenu(
                      si.last_purchase_price_currency,
                      si.last_purchase_currency,
                    ),
                  })
                : undefined
            }
          />
        </div>
        {canManage && si && (
          <div className="mt-3">
            <button
              onClick={handleRecompute}
              disabled={recomputing}
              className="inline-flex items-center gap-2 rounded-md border border-input bg-card px-3 py-2 text-sm font-semibold hover:bg-accent disabled:opacity-60"
            >
              <RefreshCw className={`h-4 w-4 ${recomputing ? "animate-spin" : ""}`} />
              {recomputing ? t("Prepočítavam…") : t("Prepočítať priemernú cenu")}
            </button>
          </div>
        )}

        <div className="mt-6 grid gap-4 md:grid-cols-[220px_1fr]">
          <div className="rounded-xl border border-border bg-card p-4 shadow-sm">
            <div className="mb-3 text-sm font-semibold">
              {t("Fotografia")}
            </div>
            {data.photoSignedUrl ? (
              <img
                src={data.photoSignedUrl}
                alt={p.name}
                className="aspect-square w-full rounded-lg object-cover"
              />
            ) : (
              <div className="flex h-24 w-full items-center justify-center rounded-lg border border-dashed border-border bg-muted/40 text-xs text-muted-foreground md:h-auto md:aspect-square">
                {t("Bez fotografie")}
              </div>
            )}
          </div>
          <div className="min-w-0 rounded-xl border border-border bg-card p-4 shadow-sm sm:p-5">
            <div className="mb-3 flex items-center gap-2 text-base font-semibold">
              <Package className="h-4 w-4 text-primary" /> {t("Detaily produktu")}
            </div>
            <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2 text-sm">
              <Pair label="Názov (SK)" value={p.name} />
              <Pair label="Názov (EN)" value={si?.name_en ?? "—"} />
              <Pair label="Kód" value={p.code ?? "—"} />
              <Pair label="Skladový kód (SKU)" value={si?.sku ?? "—"} />
              <Pair label="Čiarový kód / EAN" value={si?.barcode ?? "—"} />
              <Pair label="Jednotka" value={si?.unit ?? p.unit} />
              <Pair label="DPH" value={`${formatujCislo(si?.vat_rate ?? p.vat_rate, 0, 2)} %`} />
              <Pair label="Kategória" value={data.category?.name ?? "—"} />
              <Pair label="Dodávateľ" value={data.supplier?.name ?? "—"} />
              <Pair label="Lokácia (regál/pozícia)" value={si?.location ?? "—"} />
              <Pair label="Sledovať zásoby" value={si?.track_stock ? t("Áno") : t("Nie")} bezKopirovania />
            </dl>
            {(si?.description || p.description) && (
              <div className="mt-3 border-t border-border pt-3 text-sm">
                <div className="mb-1 text-xs font-medium text-muted-foreground">
                  {t("Popis")}
                </div>
                <div className="group/kop flex items-start gap-2">
                  <p className="min-w-0 flex-1 whitespace-pre-wrap break-words text-foreground">
                    {si?.description ?? p.description}
                  </p>
                  <TlacidloKopirovat hodnota={si?.description ?? p.description} popis={t("Popis")} />
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Bez skladovej karty niet čo rezervovať (SA-09a). */}
        {si && (
          <div className="mt-6">
            <ReservationsPanel
              companyId={si.company_id ?? p.company_id}
              stockItemId={si.id}
              unit={si.unit}
              canMutate={canMutate}
            />
          </div>
        )}

        <div className="mt-6 rounded-xl border border-border bg-card p-4 shadow-sm sm:p-5">
          <div className="mb-3 flex items-center gap-2 text-base font-semibold">
            <Warehouse className="h-4 w-4 text-primary" /> {t("Stav v skladoch")}
          </div>
          {data.levels.length === 0 ? (
            <div className="text-sm text-muted-foreground">{t("Žiadne zaznamenané stavy.")}</div>
          ) : (
            <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-border text-left text-xs text-muted-foreground">
                <tr>
                  <th className="p-2">{t("Sklad")}</th>
                  <th className="p-2 text-right">{t("Množstvo")}</th>
                  <th className="p-2 text-right">{t("Rezervované")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {data.levels.map((l: any) => (
                  <tr key={l.warehouse_id}>
                    <td className="p-2 font-medium">{l.warehouses?.name ?? l.warehouse_id.slice(0, 8)}</td>
                    <td className="p-2 text-right whitespace-nowrap tabular-nums font-medium">
                      {formatujCislo(l.quantity, 0, 2)} {si?.unit ?? ""}
                    </td>
                    <td className="p-2 text-right whitespace-nowrap tabular-nums text-muted-foreground">
                      {formatujCislo(l.reserved_quantity ?? 0, 0, 2)} {si?.unit ?? ""}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          )}
        </div>

        {canMutate && si && (
          <div className="mt-4 flex flex-wrap gap-2">
            <Link
              to="/sklad/prijem"
              search={{ polozka: si.id }}
              className="rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary-hover"
            >
              {t("Príjem")}
            </Link>
            <Link
              to="/sklad/vydaj"
              search={{ polozka: si.id }}
              className="rounded-md border border-input bg-card px-4 py-2 text-sm font-semibold hover:bg-accent"
            >
              {t("Výdaj")}
            </Link>
          </div>
        )}

        <div className="mt-6 rounded-xl border border-border bg-card p-4 shadow-sm sm:p-5">
          <div className="mb-3 flex items-center gap-2 text-base font-semibold">
            <FileText className="h-4 w-4 text-primary" /> {t("Posledných 20 pohybov")}
          </div>
          {data.movements.length === 0 ? (
            <div className="text-sm text-muted-foreground">{t("Žiadne pohyby.")}</div>
          ) : (
            <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-border text-left text-xs text-muted-foreground">
                <tr>
                  <th className="p-2">{t("Dátum")}</th>
                  <th className="p-2">{t("Typ")}</th>
                  <th className="p-2 text-right">{t("Množstvo")}</th>
                  {majuCudziuMenu(data.movements) && (
                    <th className="p-2 text-right">{t("Cena v mene dokladu")}</th>
                  )}
                  <th className="p-2 text-right">
                    {majuCudziuMenu(data.movements)
                      ? t("Cena v {mena}", { mena: mena.kod })
                      : t("Cena/MJ")}
                  </th>
                  <th className="p-2 text-right">{t("Hodnota")}</th>
                  <th className="p-2">{t("Zdroj")}</th>
                  <th className="p-2"><span className="sr-only">{t("Akcie")}</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {data.movements.map((m: any) => (
                  <KlikatelnyRiadok key={m.id} ciel={{ to: "/sklad/pohyby/$id", params: { id: m.id } }}>
                    <td className="p-2 whitespace-nowrap text-muted-foreground">
                      {new Date(m.created_at).toLocaleString("sk-SK")}
                    </td>
                    <td className="p-2 whitespace-nowrap">{t(TYPE_LABEL[m.type] ?? m.type)}</td>
                    <td
                      className={`p-2 text-right whitespace-nowrap tabular-nums font-medium ${pohybDelta(m.type, m.quantity) >= 0 ? "text-primary" : "text-destructive"}`}
                    >
                      {pohybText(m.type, m.quantity)}
                    </td>
                    {majuCudziuMenu(data.movements) && (
                      <td className="p-2 text-right whitespace-nowrap tabular-nums">
                        <CenaVMeneDokladu pohyb={m} />
                      </td>
                    )}
                    <td className="suma p-2 text-right whitespace-nowrap font-normal">
                      {m.unit_cost != null ? formatujJednotkovuCenu(m.unit_cost, mena.kod) : "—"}
                    </td>
                    <td className="suma p-2 text-right whitespace-nowrap">
                      {formatujMenu(hodnotaPohybu(m), mena.kod)}
                    </td>
                    <td className="p-2">
                      <SourceBadge type={m.source_document_type} id={m.source_document_id} />
                    </td>
                    <td className="p-2 text-right">
                      <Link
                        to="/sklad/pohyby/$id"
                        params={{ id: m.id }}
                        className="whitespace-nowrap text-xs font-medium text-primary hover:underline"
                      >
                        {t("Detail")}
                      </Link>
                    </td>
                  </KlikatelnyRiadok>
                ))}
              </tbody>
            </table>
            </div>
          )}
        </div>

        {data.invoiceRefs.length > 0 && (
          <div className="mt-6 rounded-xl border border-border bg-card p-4 shadow-sm sm:p-5">
            <div className="mb-3 text-base font-semibold">{t("Súvisiace faktúry")}</div>
            <ul className="divide-y divide-border text-sm">
              {data.invoiceRefs.map((inv: any) => (
                <li
                  key={inv.id}
                  {...klik({ to: "/faktury/$id", params: { id: inv.id } })}
                  className={cn(
                    TRIEDA_KLIK_RIADKU,
                    "flex flex-wrap items-center justify-between gap-2 py-2",
                  )}
                >
                  <span className="group/kop inline-flex min-w-0 items-center">
                    <Link
                      to="/faktury/$id"
                      params={{ id: inv.id }}
                      className="cislo-dokladu font-medium text-primary hover:underline"
                    >
                      {inv.invoice_number}
                    </Link>
                    <TlacidloKopirovat hodnota={inv.invoice_number} popis={t("Číslo faktúry")} />
                  </span>
                  <span className="inline-flex items-center gap-2 text-xs text-muted-foreground">
                    <StavOdznak ton={TON_DOKLADU[inv.status] ?? "neutralny"} maly>
                      {t(STAV_FAKTURY[inv.status] ?? inv.status)}
                    </StavOdznak>
                    <span aria-hidden>·</span>
                    <span className="suma whitespace-nowrap text-sm text-foreground">
                      {formatujMenu(inv.total ?? 0, mena.kod)}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </PageBody>
    </>
  );
}

function Stat({
  label,
  value,
  suma,
  kopirovat,
  poznamka,
}: {
  label: string;
  value: string;
  suma?: boolean;
  /** Drobný riadok pod hodnotou — napr. pôvodná cena v mene dodacieho listu. */
  poznamka?: string;
  /** Čo sa skopíruje — číslo bez meny a jednotky. */
  kopirovat?: string | null;
}) {
  const { t } = useT();
  return (
    <div className="min-w-0 rounded-xl border border-border bg-card p-4 shadow-sm">
      <div className="text-sm text-muted-foreground">{t(label)}</div>
      <div
        className={`mt-1 break-words text-lg font-semibold tabular-nums sm:text-xl ${suma ? "suma" : ""}`}
      >
        {kopirovat !== undefined ? (
          <Kopirovatelne hodnota={kopirovat} popis={t(label)}>
            {value}
          </Kopirovatelne>
        ) : (
          value
        )}
      </div>
      {poznamka && <div className="mt-0.5 text-xs text-muted-foreground">{poznamka}</div>}
    </div>
  );
}
function SourceBadge({ type, id }: { type: string | null; id: string | null }) {
  const { t } = useT();
  if (!type) return <span className="text-xs text-muted-foreground">—</span>;
  const label: Record<string, string> = {
    invoice: "Faktúra",
    receipt_note: "Príjemka",
    issue_note: "Výdajka",
    manual: "Manuálne",
    inventory: "Inventúra",
    self_billing: "Samofaktúra",
  };
  const cls =
    "inline-flex items-center rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-foreground";
  if (type === "invoice" && id) {
    return (
      <Link to="/faktury/$id" params={{ id }} className={cls + " hover:underline"}>
        {t(label[type])}
      </Link>
    );
  }
  if (type === "self_billing" && id) {
    return (
      <Link to="/prijate-faktury/$id" params={{ id }} className={cls + " hover:underline"}>
        {t(label[type])}
      </Link>
    );
  }
  return <span className={cls}>{t(label[type] ?? type)}</span>;
}
function Pair({ label, value, bezKopirovania }: { label: string; value: string; bezKopirovania?: boolean }) {
  const { t } = useT();
  return (
    <div>
      <dt className="text-xs font-medium text-muted-foreground">{t(label)}</dt>
      <dd className="mt-0.5 break-words">
        {bezKopirovania ? value : <Kopirovatelne hodnota={value} popis={t(label)} />}
      </dd>
    </div>
  );
}
