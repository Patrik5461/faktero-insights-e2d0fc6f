import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { PageHeader, PageBody } from "@/components/faktero/AppShell";
import { getActiveCompanyId } from "@/lib/faktero/active-company";
import {
  listSuppliers,
  listWarehousesForCompany,
  getLowStockReport,
} from "@/lib/faktero/stock.functions";
import {
  createPurchaseOrder,
  getPurchaseOrder,
  listStockItemsForOrder,
  updatePurchaseOrder,
} from "@/lib/faktero/purchase-orders.functions";
import { navrhDoobjednaniaZPrijatej } from "@/lib/faktero/doobjednanie-z-objednavky.functions";
import { suctyObjednavky } from "@/lib/faktero/objednavky-dodavatel";
import { VyberRadu } from "@/components/faktero/VyberRadu";
import { vatRateOptions, zakladnaSadzba } from "@/lib/faktero/vat-rates";
import { JobPicker } from "@/components/faktero/JobPicker";
import { Plus, Sparkles, Trash2 } from "lucide-react";
import { formatujMenu, KROK_CENY } from "@/lib/faktero/mena";

import { useKrajinaDane, useMenaFirmy } from "@/lib/faktero/krajina-firmy";
import { useT } from "@/lib/i18n/useT";
import { MENY_SKLADU } from "@/components/faktero/KurzSkladu";
import { preloz } from "@/lib/i18n/jazyk";
export const Route = createFileRoute("/_authenticated/sklad/objednavky/nova")({
  head: ({ match }) => ({
    meta: [{ title: preloz(match.context.jazyk, "Nová objednávka — Faktero") }],
  }),
  /*
    `?id=` = úprava rozpracovanej objednávky (F-06).
    `?doobjednat=<prijatá objednávka>&dodavatel=<id | bez>` = predvyplnenie
    tovarom, ktorý chýba na objednávku od odberateľa (DoobjednatZObjednavky).
  */
  validateSearch: (
    s: Record<string, unknown>,
  ): { id?: string; doobjednat?: string; dodavatel?: string } => ({
    id: typeof s.id === "string" && s.id ? s.id : undefined,
    doobjednat: typeof s.doobjednat === "string" && s.doobjednat ? s.doobjednat : undefined,
    dodavatel: typeof s.dodavatel === "string" && s.dodavatel ? s.dodavatel : undefined,
  }),
  component: NewPurchaseOrder,
});

type Riadok = {
  stock_item_id: string | null;
  name: string;
  unit: string;
  quantity: number;
  unit_price: number;
  vat_rate: number;
  /** Sadzbu vybral človek — režim krajiny ju už neprepíše. */
  _dph_rucne?: boolean;
};

const PRAZDNY: Riadok = {
  stock_item_id: null,
  name: "",
  unit: "ks",
  quantity: 1,
  unit_price: 0,
  vat_rate: 23,
};

function NewPurchaseOrder() {
  const { t } = useT();
  const nav = useNavigate();
  const fetchSuppliers = useServerFn(listSuppliers);
  const fetchWarehouses = useServerFn(listWarehousesForCompany);
  const fetchLow = useServerFn(getLowStockReport);
  const doCreate = useServerFn(createPurchaseOrder);
  const doUpdate = useServerFn(updatePurchaseOrder);
  const fetchOrder = useServerFn(getPurchaseOrder);
  const { id: upravaId, doobjednat, dodavatel } = Route.useSearch();
  const fetchDoobjednanie = useServerFn(navrhDoobjednaniaZPrijatej);
  const [cisloObjednavky, setCisloObjednavky] = useState<string | null>(null);
  const fetchZasoby = useServerFn(listStockItemsForOrder);

  /* Sadzby DPH vyplývajú z krajiny registrácie firmy, nenastavujú sa ručne. */

  const krajina = useKrajinaDane();
  /*
    Objednávka sa predvolene vedie v mene firmy (česká firma v korunách), dá sa
    však objednať aj v cudzej mene — ceny položiek sú potom v nej a na sklad sa
    prepočítajú až pri prijatí kurzom k dátumu prijatia.
  */
  const mena = useMenaFirmy();
  const [currency, setCurrency] = useState("");
  const menaObjednavky = currency || mena.kod;
  const suma = (n: number) => formatujMenu(n || 0, menaObjednavky);

  const [suppliers, setSuppliers] = useState<any[]>([]);
  const [warehouses, setWarehouses] = useState<any[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [naplnam, setNaplnam] = useState(false);
  const [zasoby, setZasoby] = useState<any[]>([]);

  const [supplierId, setSupplierId] = useState("");
  const [warehouseId, setWarehouseId] = useState("");
  const [expectedDate, setExpectedDate] = useState("");
  const [jobId, setJobId] = useState("");
  const [note, setNote] = useState("");
  /* Číselný rad objednávky; prázdne = predvolený. */
  const [seriesId, setSeriesId] = useState("");
  const [items, setItems] = useState<Riadok[]>([{ ...PRAZDNY }]);
  /*
    Krajina firmy dobehne až po načítaní, takže prvé vykreslenie nesie
    slovenskú predvolenú sadzbu. Českej firme tak v zozname prebliklo 23 % —
    sadzba, ktorú vôbec neuplatňuje. Ručne vybranú sadzbu to neprepisuje.
  */
  useEffect(() => {
    const zakl = zakladnaSadzba(krajina);
    setItems((arr) =>
      arr.some((it) => !it._dph_rucne && it.vat_rate !== zakl)
        ? arr.map((it) => (it._dph_rucne ? it : { ...it, vat_rate: zakl }))
        : arr,
    );
  }, [krajina]);

  const cid = useMemo(() => getActiveCompanyId(), []);

  useEffect(() => {
    if (!cid) return;
    fetchSuppliers({ data: { company_id: cid } }).then((s: any) => setSuppliers(s ?? []));
    fetchWarehouses({ data: { company_id: cid } }).then((w: any) => {
      setWarehouses(w ?? []);
      if (w?.length === 1) setWarehouseId(w[0].id);
    });
    fetchZasoby({ data: { company_id: cid } }).then((z: any) => setZasoby(z ?? []));
  }, [cid, fetchSuppliers, fetchWarehouses, fetchZasoby]);

  /* Úprava: načíta hlavičku a položky rozpracovanej objednávky. */
  useEffect(() => {
    if (!cid || !upravaId) return;
    fetchOrder({ data: { company_id: cid, id: upravaId } })
      .then((d: any) => {
        const o = d.order;
        if (o.status !== "draft") {
          setError(t("Upraviť sa dá len rozpracovaná objednávka."));
          return;
        }
        setCisloObjednavky(o.order_number ?? null);
        setSupplierId(o.supplier_id ?? "");
        setWarehouseId(o.warehouse_id ?? "");
        setJobId(o.job_id ?? "");
        setExpectedDate(o.expected_date ?? "");
        setNote(o.note ?? "");
        setCurrency(o.currency ?? "");
        setItems(
          (d.items ?? []).map((it: any) => ({
            stock_item_id: it.stock_item_id ?? null,
            name: it.name ?? "",
            unit: it.unit ?? "ks",
            quantity: Number(it.quantity) || 0,
            unit_price: Number(it.unit_price) || 0,
            vat_rate: Number(it.vat_rate) || 0,
            _dph_rucne: true,
          })),
        );
      })
      .catch((e: any) => setError(e?.message ?? t("Objednávka nenájdená.")));
  }, [cid, upravaId, fetchOrder]);

  /*
    Doobjednanie z prijatej objednávky: položky, ktoré u tohto dodávateľa
    chýbajú. Návrh sa prepočíta tu (nie z odkazu), takže je vždy aktuálny.
  */
  useEffect(() => {
    if (!cid || upravaId || !doobjednat) return;
    let zive = true;
    fetchDoobjednanie({ data: { company_id: cid, sales_order_id: doobjednat } })
      .then((n: any) => {
        if (!zive) return;
        const skupina = (n?.skupiny ?? []).find((s: any) =>
          dodavatel === "bez" ? !s.supplier_id : s.supplier_id === dodavatel,
        );
        if (!skupina) {
          setError(t("Pre tohto dodávateľa už nie je čo doobjednať."));
          return;
        }
        if (skupina.supplier_id) setSupplierId(skupina.supplier_id);
        setNote((x) => x || t("Doobjednanie k objednávke {cislo}", { cislo: n.order_number }));
        setItems(
          skupina.polozky.map((p: any) => ({
            stock_item_id: p.stock_item_id,
            name: p.nazov,
            unit: p.unit ?? "ks",
            quantity: p.objednat,
            // Nákupná cena karty je v mene firmy (objednávka začína v mene firmy).
            unit_price: p.purchase_price ?? 0,
            vat_rate: p.vat_rate ?? zakladnaSadzba(krajina),
            _dph_rucne: p.vat_rate != null,
          })),
        );
      })
      .catch((e: any) => zive && setError(e?.message ?? t("Návrh sa nepodarilo načítať")));
    return () => {
      zive = false;
    };
  }, [cid, upravaId, doobjednat, dodavatel, fetchDoobjednanie]);

  /**
   * Popis v zozname je zároveň kľúč. Bez väzby na skladovú kartu sa objednávka
   * nedá naskladniť, takže keď sa napísaný text trafí do zoznamu, doplní sa
   * väzba aj merná jednotka a nákupná cena.
   */
  const zasobaPodlaPopisu = useMemo(() => {
    const m = new Map<string, any>();
    zasoby.forEach((z) => m.set(z.sku ? `${z.sku} — ${z.name}` : z.name, z));
    return m;
  }, [zasoby]);

  const sucty = useMemo(
    () => suctyObjednavky(items.map((it) => ({ ...it, received_quantity: 0 }))),
    [items],
  );

  /** Prenesie návrh z prehľadu „Pod minimom" — presne tie množstvá, ktoré chýbajú. */
  async function naplnPodlaMinima() {
    if (!cid) return;
    setNaplnam(true);
    setError(null);
    try {
      const d: any = await fetchLow({ data: { company_id: cid } });
      const rows = (d?.rows ?? []).filter((r: any) => r.order_qty > 0);
      if (rows.length === 0) {
        setError(t("Žiadna položka nie je pod minimom — nie je čo objednať."));
        return;
      }
      // Cenu berieme z karty, nech netreba prepisovať každý riadok ručne.
      const podlaId = new Map(zasoby.map((z) => [z.id, z] as const));
      setItems(
        rows.map((r: any) => {
          const z = podlaId.get(r.stock_item_id);
          return {
            stock_item_id: r.stock_item_id,
            name: r.name,
            unit: r.unit ?? z?.unit ?? "ks",
            quantity: r.order_qty,
            /* Nákupná cena karty je v mene firmy — do objednávky v cudzej mene nepatrí. */
            unit_price: menaObjednavky === mena.kod ? (z?.purchase_price ?? 0) : 0,
            vat_rate: z?.vat_rate ?? zakladnaSadzba(krajina),
            _dph_rucne: z?.vat_rate != null,
          };
        }),
      );
    } catch (e: any) {
      setError(e?.message ?? t("Návrh sa nepodarilo načítať"));
    } finally {
      setNaplnam(false);
    }
  }

  function uprav(i: number, patch: Partial<Riadok>) {
    setItems((arr) => arr.map((it, idx) => (idx === i ? { ...it, ...patch } : it)));
  }

  async function uloz(e: React.FormEvent) {
    e.preventDefault();
    if (!cid) return;
    const platne = items.filter((it) => it.name.trim() && it.quantity > 0);
    if (platne.length === 0) {
      setError(t("Objednávka musí mať aspoň jednu položku s názvom a množstvom."));
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const hlavicka = {
        company_id: cid,
        supplier_id: supplierId || null,
        warehouse_id: warehouseId || null,
        job_id: jobId || null,
        expected_date: expectedDate || null,
        note: note || null,
        currency: menaObjednavky,
        items: platne.map(({ _dph_rucne: _r, ...it }) => it),
      };
      const res: any = upravaId
        ? await doUpdate({ data: { ...hlavicka, id: upravaId } })
        : await doCreate({ data: { ...hlavicka, number_series_id: seriesId || null } });
      nav({ to: "/sklad/objednavky/$id", params: { id: res.id } });
    } catch (err: any) {
      setError(err?.message ?? t("Uloženie zlyhalo"));
      setSaving(false);
    }
  }

  return (
    <>
      <PageHeader
        title={
          upravaId
            ? t("Upraviť objednávku {cislo}", { cislo: cisloObjednavky ?? "" })
            : t("Nová objednávka u dodávateľa")
        }
        description={t(
          "Objednávka sa uloží ako rozpracovaná. Do návrhu doobjednania sa započíta až po odoslaní.",
        )}
      />
      <PageBody>
        <form onSubmit={uloz} className="space-y-6">
          {error && (
            <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
              {error}
            </div>
          )}

          <div className="grid gap-4 rounded-xl border border-border bg-card p-4 sm:grid-cols-2 sm:p-5 lg:grid-cols-4">
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-muted-foreground">{t("Dodávateľ")}</span>
              <select
                value={supplierId}
                onChange={(e) => setSupplierId(e.target.value)}
                className="input w-full"
              >
                <option value="">{t("— nevybraný —")}</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-muted-foreground">
                {t("Prijať do skladu")}
              </span>
              <select
                value={warehouseId}
                onChange={(e) => setWarehouseId(e.target.value)}
                className="input w-full"
              >
                <option value="">{t("— nevybraný —")}</option>
                {warehouses.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-muted-foreground">
                {t("Očakávané dodanie")}
              </span>
              <input
                type="date"
                value={expectedDate}
                onChange={(e) => setExpectedDate(e.target.value)}
                className="input w-full"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-muted-foreground">
                {t("Mena")}
              </span>
              <select
                value={menaObjednavky}
                onChange={(e) => setCurrency(e.target.value)}
                className="input w-full"
              >
                {Array.from(new Set([mena.kod, ...MENY_SKLADU, menaObjednavky])).map((m) => (
                  <option key={m} value={m}>
                    {m}
                    {m === mena.kod ? ` — ${t("mena firmy")}` : ""}
                  </option>
                ))}
              </select>
              {menaObjednavky !== mena.kod && (
                <span className="mt-1 block text-xs text-muted-foreground">
                  {t(
                    "Ceny sú v {mena}. Na sklad sa prepočítajú na {domaca} kurzom k dátumu prijatia.",
                    { mena: menaObjednavky, domaca: mena.kod },
                  )}
                </span>
              )}
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-muted-foreground">{t("Poznámka")}</span>
              <input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                className="input w-full"
                placeholder={t("napr. dodať na stavbu")}
              />
            </label>
            {!upravaId && (
              <VyberRadu
                druh="purchase_order"
                hodnota={seriesId}
                onZmena={setSeriesId}
                className="min-w-0 sm:col-span-2"
              />
            )}
            {/* Zákazka je tu informatívna: naskladnenie ešte nie je náklad,
                ten vznikne až výdajom tovaru na stavbu. */}
            <JobPicker value={jobId} onChange={setJobId} label={t("Zákazka")} />
          </div>

          <div className="rounded-xl border border-border bg-card p-4 sm:p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold">{t("Položky")}</h2>
              <button
                type="button"
                onClick={naplnPodlaMinima}
                disabled={naplnam}
                className="inline-flex items-center gap-1.5 rounded-md border border-input bg-card px-3 py-1.5 text-xs font-semibold hover:bg-muted disabled:opacity-50"
              >
                <Sparkles className="h-3.5 w-3.5 text-primary" />
                {naplnam ? t("Načítavam…") : t("Doplniť podľa minima")}
              </button>
            </div>

            <datalist id="faktero-zasoby">
              {zasoby.map((z) => (
                <option key={z.id} value={z.sku ? `${z.sku} — ${z.name}` : z.name} />
              ))}
            </datalist>

            <div className="space-y-2">
              <div className="hidden gap-2 text-xs font-semibold text-muted-foreground sm:grid sm:grid-cols-[1fr_80px_90px_100px_90px_36px]">
                <span>{t("Položka")}</span>
                <span>{t("MJ")}</span>
                <span className="text-right">{t("Množstvo")}</span>
                <span className="text-right">
                  {menaObjednavky !== mena.kod
                    ? t("Cena/MJ bez DPH v {mena}", { mena: menaObjednavky })
                    : t("Cena/MJ bez DPH")}
                </span>
                <span>{t("DPH")}</span>
                <span />
              </div>
              {items.map((it, i) => (
                <div
                  key={i}
                  className="grid grid-cols-2 gap-2 rounded-lg border border-border bg-muted/20 p-3 sm:rounded-none sm:bg-transparent sm:border-0 sm:p-0 sm:grid-cols-[1fr_80px_90px_100px_90px_36px]"
                >
                  <label className="col-span-2 block min-w-0 sm:col-span-1">
                    <span className="mb-1 block text-xs font-semibold text-muted-foreground sm:hidden">
                      {t("Položka")}
                    </span>
                    <input
                      value={it.name}
                      list="faktero-zasoby"
                      onChange={(e) => {
                        const hodnota = e.target.value;
                        const z = zasobaPodlaPopisu.get(hodnota);
                        uprav(
                          i,
                          z
                            ? {
                                name: hodnota,
                                stock_item_id: z.id,
                                unit: z.unit,
                                unit_price:
                                  menaObjednavky === mena.kod ? z.purchase_price : it.unit_price,
                                vat_rate: z.vat_rate,
                              }
                            : { name: hodnota, stock_item_id: null },
                        );
                      }}
                      className="input w-full"
                      placeholder={t("Začnite písať názov zásoby…")}
                    />
                  </label>
                  <label className="block min-w-0">
                    <span className="mb-1 block text-xs font-semibold text-muted-foreground sm:hidden">
                      {t("MJ")}
                    </span>
                    <input
                      value={it.unit}
                      onChange={(e) => uprav(i, { unit: e.target.value })}
                      className="input w-full"
                      placeholder="ks"
                      aria-label={t("Merná jednotka")}
                    />
                  </label>
                  <label className="block min-w-0">
                    <span className="mb-1 block text-xs font-semibold text-muted-foreground sm:hidden">
                      {t("Množstvo")}
                    </span>
                    <input
                      type="number"
                      step="any"
                      min="0"
                      value={it.quantity}
                      onChange={(e) => uprav(i, { quantity: Number(e.target.value) })}
                      className="input w-full text-right"
                      aria-label={t("Množstvo")}
                    />
                  </label>
                  <label className="block min-w-0">
                    <span className="mb-1 block text-xs font-semibold text-muted-foreground sm:hidden">
                      {t("Cena/MJ bez DPH")}
                    </span>
                    <input
                      type="number"
                      step={KROK_CENY}
                      min="0"
                      value={it.unit_price}
                      onChange={(e) => uprav(i, { unit_price: Number(e.target.value) })}
                      className="input w-full text-right"
                      aria-label={t("Cena za MJ bez DPH")}
                    />
                  </label>
                  <label className="block min-w-0">
                    <span className="mb-1 block text-xs font-semibold text-muted-foreground sm:hidden">
                      {t("DPH")}
                    </span>
                    <select
                      value={it.vat_rate}
                      onChange={(e) =>
                        uprav(i, { vat_rate: Number(e.target.value), _dph_rucne: true })
                      }
                      className="input w-full"
                      aria-label={t("Sadzba DPH")}
                    >
                      {vatRateOptions(krajina, it.vat_rate).map((r) => (
                        <option key={r} value={r}>
                          {r} %
                        </option>
                      ))}
                    </select>
                  </label>
                  <button
                    type="button"
                    onClick={() => setItems((arr) => arr.filter((_, idx) => idx !== i))}
                    className="col-span-2 grid h-9 w-9 place-items-center justify-self-end rounded-md border border-input text-destructive hover:bg-destructive/10 sm:col-span-1 sm:h-auto sm:w-auto sm:justify-self-stretch"
                    aria-label={t("Odstrániť položku")}
                    title={t("Odstrániť položku")}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setItems((arr) => [...arr, { ...PRAZDNY }])}
              className="mt-3 inline-flex items-center gap-1.5 rounded-md border border-input bg-card px-3 py-1.5 text-xs font-semibold hover:bg-muted"
            >
              <Plus className="h-3.5 w-3.5" /> {t("Pridať riadok")}
            </button>

            <div className="mt-4 border-t border-border pt-3">
              <div className="ml-auto grid max-w-xs gap-1 text-sm sm:flex sm:max-w-none sm:justify-end sm:gap-6">
                <div className="flex justify-between gap-4 text-muted-foreground">
                  {t("Základ")} <span className="suma font-medium text-foreground">{suma(sucty.subtotal)}</span>
                </div>
                <div className="flex justify-between gap-4 text-muted-foreground">
                  {t("DPH")} <span className="suma font-medium text-foreground">{suma(sucty.vat_total)}</span>
                </div>
                <div className="flex justify-between gap-4 text-base font-semibold">
                  {t("Spolu")} <span className="suma">{suma(sucty.total)}</span>
                </div>
              </div>
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary-hover disabled:opacity-50"
            >
              {saving ? t("Ukladám…") : t("Uložiť objednávku")}
            </button>
          </div>
        </form>
      </PageBody>
    </>
  );
}
