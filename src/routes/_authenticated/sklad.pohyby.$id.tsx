import { createFileRoute, Link } from "@tanstack/react-router";
import {
  hodnotaPohybu,
  nakladovaCenaPohybu,
  pohybDelta,
  pohybText,
} from "@/lib/faktero/stock-pohyb";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { PageHeader, PageBody } from "@/components/faktero/AppShell";
import { getActiveCompanyId } from "@/lib/faktero/active-company";
import { getMovementDetail } from "@/lib/faktero/stock.functions";
import { useMenaFirmy } from "@/lib/faktero/krajina-firmy";
import { formatujCislo, formatujJednotkovuCenu, formatujMenu } from "@/lib/faktero/mena";
import { TlacidloKopirovat } from "@/components/faktero/Kopirovat";
import { useT } from "@/lib/i18n/useT";
import { NacitavanieStav } from "@/components/faktero/web/StavyObsahu";
import { EmptyState } from "@/components/faktero/ListControls";
import { preloz } from "@/lib/i18n/jazyk";
import { kurzPohybu } from "@/lib/faktero/sklad-mena";

export const Route = createFileRoute("/_authenticated/sklad/pohyby/$id")({
  head: ({ match }) => ({
    meta: [{ title: preloz(match.context.jazyk, "Detail pohybu — Faktero") }],
  }),
  component: MovementDetail,
});

const TYPE_LABEL: Record<string, string> = {
  prijem: "Príjem",
  vydaj: "Výdaj",
  oprava: "Oprava",
  inventura: "Inventúra",
  faktura: "Faktúra",
  dobropis: "Dobropis",
};
/** Nadpis stránky podľa typu pohybu — „Pohyb Príjem“ nie je veta. */
const NADPIS: Record<string, string> = {
  prijem: "Príjem na sklad",
  vydaj: "Výdaj zo skladu",
  oprava: "Oprava stavu skladu",
  inventura: "Inventúrny rozdiel",
  faktura: "Výdaj faktúrou",
  dobropis: "Vrátenie na sklad dobropisom",
};
const SHOW_STOCK_DEBUG =
  import.meta.env.DEV ||
  (typeof window !== "undefined" && window.location.hostname.includes("lovable"));

function MovementDetail() {
  const { t } = useT();
  const mena = useMenaFirmy();
  const { id } = Route.useParams();
  const fetchDetail = useServerFn(getMovementDetail);
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const cid = getActiveCompanyId();
    if (!cid) {
      setLoading(false);
      return;
    }
    fetchDetail({ data: { company_id: cid, movement_id: id } })
      .then((d) => {
        if (SHOW_STOCK_DEBUG)
          console.info("[sklad-debug:movement-detail:success]", {
            company_id: cid,
            movement_id: id,
            result: d,
          });
        setData(d);
        setError(null);
      })
      .catch((e) => {
        if (SHOW_STOCK_DEBUG)
          console.error("[sklad-debug:movement-detail:error]", {
            company_id: cid,
            movement_id: id,
            error: e,
          });
        setError(e?.message ?? String(e));
        setData(null);
      })
      .finally(() => setLoading(false));
  }, [id, fetchDetail]);

  if (loading)
    return (
      <PageBody>
        <NacitavanieStav />
      </PageBody>
    );
  if (!data?.movement)
    return (
      <PageBody>
        <div className="rounded-xl border border-border bg-card">
          <EmptyState title="Pohyb sa nenašiel." />
        </div>
        {SHOW_STOCK_DEBUG && error && (
          <pre className="mt-3 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
            {error}
          </pre>
        )}
      </PageBody>
    );

  const m = data.movement;
  return (
    <>
      <PageHeader
        title={
          NADPIS[m.type]
            ? t(NADPIS[m.type])
            : t("Skladový pohyb — {typ}", { typ: t(TYPE_LABEL[m.type] ?? m.type) })
        }
        description={new Date(m.created_at).toLocaleString("sk-SK")}
      />
      <PageBody>
        <div className="grid max-w-5xl gap-4 md:grid-cols-2 md:gap-6">
          <div className="rounded-xl border border-border bg-card p-4 sm:p-5">
            <dl className="grid gap-4 text-sm">
              <Pair label="Typ pohybu" value={t(TYPE_LABEL[m.type] ?? m.type)} />
              <Pair
                label="Množstvo"
                value={pohybText(m.type, m.quantity)}
                kopirovat={pohybText(m.type, m.quantity)}
                accent={
                  pohybDelta(m.type, m.quantity) >= 0
                    ? "suma text-[var(--stav-uspech-text)]"
                    : "suma text-destructive"
                }
              />
              {/* Nákladová cena ako v zozname pohybov; pri výdaji je `unit_price`
                  predajná a ukáže sa zvlášť (SA-06). */}
              {/* Dodací list v cudzej mene: pôvodná cena a kurz, z ktorého vznikla
                  cena v mene firmy (tá ide do oceňovania skladu). */}
              {m.currency && m.unit_price_currency != null && (
                <>
                  <Pair
                    label="Cena v mene dokladu"
                    value={formatujJednotkovuCenu(m.unit_price_currency, m.currency)}
                    kopirovat={formatujJednotkovuCenu(m.unit_price_currency)}
                    accent="suma"
                  />
                  <Pair
                    label="Kurz"
                    value={(() => {
                      const k = kurzPohybu(m, mena.kod === "CZK" ? "CZ" : "SK");
                      return k ? t("Kurz {banka} k {datum}: {kurz}", k) : "—";
                    })()}
                    kopirovat={String(m.exchange_rate ?? "")}
                    accent="tabular-nums"
                  />
                </>
              )}
              <Pair
                label={m.currency ? t("Cena v {mena}", { mena: mena.kod }) : "Jednotková cena"}
                value={formatujJednotkovuCenu(nakladovaCenaPohybu(m), mena.kod)}
                kopirovat={formatujJednotkovuCenu(nakladovaCenaPohybu(m))}
                accent="suma"
              />
              <Pair
                label="Celková hodnota"
                value={formatujMenu(hodnotaPohybu(m), mena.kod)}
                kopirovat={formatujCislo(hodnotaPohybu(m), 2)}
                accent="suma"
              />
              {(m.type === "vydaj" || m.type === "faktura") &&
                Number(m.unit_cost) > 0 &&
                Number(m.unit_price) > 0 &&
                Math.abs(Number(m.unit_price) - Number(m.unit_cost)) > 1e-9 && (
                  <Pair
                    label="Predajná cena"
                    value={formatujJednotkovuCenu(m.unit_price, mena.kod)}
                    kopirovat={formatujJednotkovuCenu(m.unit_price)}
                    accent="suma"
                  />
                )}
              <Pair label="Sklad" value={data.warehouse?.name ?? "—"} kopirovat={data.warehouse?.name} />
              <Pair
                label="Skladová karta"
                value={
                  data.product ? (
                    <Link
                      to="/sklad/produkty/$id"
                      params={{ id: data.product.id }}
                      className="font-medium text-primary hover:underline"
                    >
                      {data.product.name}
                    </Link>
                  ) : (
                    (data.stockItem?.sku ?? "—")
                  )
                }
                kopirovat={data.product ? data.product.name : data.stockItem?.sku}
              />
            </dl>
          </div>
          <div className="rounded-xl border border-border bg-card p-4 sm:p-5">
            <dl className="grid gap-4 text-sm">
              <Pair
                label="Vytvoril"
                value={data.createdByEmail ?? "—"}
                accent="break-words"
                kopirovat={data.createdByEmail}
              />
              <Pair
                label="Dátum vytvorenia"
                value={new Date(m.created_at).toLocaleString("sk-SK")}
                accent="whitespace-nowrap tabular-nums"
                kopirovat={new Date(m.created_at).toLocaleString("sk-SK")}
              />
              <Pair
                label="Referencia"
                value={
                  data.invoice ? (
                    <Link
                      to="/faktury/$id"
                      params={{ id: data.invoice.id }}
                      className="cislo-dokladu text-primary hover:underline"
                    >
                      {t("Faktúra {cislo}", { cislo: data.invoice.invoice_number })}
                    </Link>
                  ) : (
                    (m.reference_type ?? "—")
                  )
                }
                kopirovat={data.invoice ? data.invoice.invoice_number : null}
              />
              <Pair
                label="Poznámka"
                value={m.note ?? "—"}
                accent="whitespace-pre-line break-words"
                kopirovat={m.note}
              />
            </dl>
          </div>
        </div>
      </PageBody>
    </>
  );
}

function Pair({
  label,
  value,
  accent,
  kopirovat,
}: {
  label: string;
  value: React.ReactNode;
  accent?: string;
  /** Text do schránky; ikona sa ukáže vedľa hodnoty (pri odkaze mimo neho). */
  kopirovat?: string | null;
}) {
  const { t } = useT();
  return (
    <div className="group/kop">
      <dt className="text-xs font-semibold text-muted-foreground">{t(label)}</dt>
      <dd className={`mt-1 min-w-0 text-foreground ${kopirovat !== undefined ? "flex items-start" : ""}`}>
        <span className={`min-w-0 ${accent ?? ""}`}>{value}</span>
        {kopirovat !== undefined && <TlacidloKopirovat hodnota={kopirovat} popis={t(label)} className="-mt-0.5" />}
      </dd>
    </div>
  );
}
