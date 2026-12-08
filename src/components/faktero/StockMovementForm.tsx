import { KROK_CENY, formatujCislo, formatujJednotkovuCenu } from "@/lib/faktero/mena";
import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { getActiveCompanyId } from "@/lib/faktero/active-company";
import { createStockMovementDebug } from "@/lib/faktero/stock.functions";
import { PageHeader, PageBody } from "@/components/faktero/AppShell";
import { JobPicker } from "@/components/faktero/JobPicker";
import { toast } from "sonner";
import { potvrd } from "@/lib/potvrdenie";
import { useMenaFirmy } from "@/lib/faktero/krajina-firmy";
import { useT } from "@/lib/i18n/useT";
import { EmptyState } from "@/components/faktero/ListControls";
import {
  InfoKurzuSkladu,
  MENY_SKLADU,
  dnesMiestne,
  useKurzSkladu,
} from "@/components/faktero/KurzSkladu";
import { bankaKurzu, datumKurzu, popisKurzu } from "@/lib/faktero/sklad-mena";

type MovementType = "prijem" | "vydaj" | "oprava";
const SHOW_STOCK_DEBUG =
  import.meta.env.DEV ||
  (typeof window !== "undefined" && window.location.hostname.includes("lovable"));

export function MovementForm({
  type,
  title,
  onDone,
  /*
    Položka predvybraná z odkazu (`?polozka=`). Zo skladovej karty sa sem chodí
    presne preto, aby sa naskladnila tá jedna položka — hľadať ju znovu v
    rozbaľovacom zozname je zbytočný krok, pri stovkách kariet aj otrava.
  */
  polozkaId,
  /** Tlačidlo do hlavičky stránky (napr. sken dodacieho listu pri príjme). */
  action,
}: {
  type: MovementType;
  title: string;
  onDone?: () => void;
  polozkaId?: string;
  action?: React.ReactNode;
}) {
  const { t } = useT();
  const mena = useMenaFirmy();
  const createMovement = useServerFn(createStockMovementDebug);
  const [warehouses, setWarehouses] = useState<any[]>([]);
  const [items, setItems] = useState<any[]>([]);
  const [productMap, setProductMap] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [warehouse, setWarehouse] = useState("");
  const [stockItem, setStockItem] = useState(polozkaId ?? "");
  const [quantity, setQuantity] = useState("1");
  const [price, setPrice] = useState("0");
  const [sideCosts, setSideCosts] = useState("0");
  const [note, setNote] = useState("");
  const [jobId, setJobId] = useState("");
  /* Príjem v cudzej mene — prázdne = mena firmy. Kurz sa stiahne k dátumu dokladu. */
  const [currency, setCurrency] = useState("");
  const [documentDate, setDocumentDate] = useState(dnesMiestne());
  const [busy, setBusy] = useState(false);
  const [debug, setDebug] = useState<any>(null);
  const menaPrijmu = type === "prijem" && currency ? currency : mena.kod;
  const kurzPrijmu = useKurzSkladu(menaPrijmu, documentDate);
  const cudziaMena = type === "prijem" && kurzPrijmu.cudzia;
  const [availability, setAvailability] = useState<{
    on_hand: number;
    reserved: number;
    available: number;
  } | null>(null);

  useEffect(() => {
    const cid = getActiveCompanyId();
    if (!cid) return;
    (async () => {
      setLoading(true);
      /*
        Sklad sa tu nezakladá. Predtým už samotné otvorenie stránky zapísalo
        „Hlavný sklad“ (a čitateľovi bez práva zápisu ukázalo chybu RLS).
        Keď firma sklad nemá, založí ho server pri prvom uložení pohybu
        (`ensureDefaultWarehouse`, názov podľa krajiny firmy) — SA-14.
      */
      const { data: wh } = await supabase
        .from("warehouses")
        .select("id, name")
        .eq("company_id", cid)
        .eq("active", true)
        .order("name");
      const [{ data: si }, { data: prods }] = await Promise.all([
        /*
          Archivovanú kartu ponúkať netreba — firma ten tovar prestala viesť a
          v zozname len zavadzia. Predvybraná položka z odkazu je výnimka: keď
          na ňu niekto klikol z karty, nech si ju nájde aj tak.
        */
        supabase
          .from("stock_items")
          .select("id, sku, product_id, sale_price, purchase_price, archived_at, unit")
          .eq("company_id", cid)
          .order("sku"),
        supabase.from("products").select("id, name").eq("company_id", cid).is("deleted_at", null),
      ]);
      const pm: Record<string, string> = {};
      (prods ?? []).forEach((p: any) => {
        pm[p.id] = p.name;
      });
      setProductMap(pm);
      setWarehouses(wh ?? []);
      setItems((si ?? []).filter((i: any) => !i.archived_at || i.id === polozkaId));
      if ((wh ?? []).length) setWarehouse(wh![0].id);
      /*
        Cenu dopĺňa `onChange` rozbaľovacieho zoznamu, ale predvybraná položka
        cezeň neprejde — príjem by sa potom zaúčtoval za nulu a zrazil by
        priemernú nákupnú cenu na nulu. Preto sa tu dopĺňa rovnako.
      */
      const predvybrana = polozkaId ? (si ?? []).find((i: any) => i.id === polozkaId) : null;
      if (predvybrana) {
        setStockItem(predvybrana.id);
        setPrice(String(type === "prijem" ? predvybrana.purchase_price : predvybrana.sale_price));
      }
      setLoading(false);
    })();
  }, [polozkaId, type]);

  useEffect(() => {
    setAvailability(null);
    const cid = getActiveCompanyId();
    if (!cid || !stockItem || type !== "vydaj") return;
    (async () => {
      const [{ data: lvls }, { data: resv }] = await Promise.all([
        supabase
          .from("stock_levels")
          .select("quantity, warehouse_id")
          .eq("company_id", cid)
          .eq("stock_item_id", stockItem),
        (supabase as any)
          .from("stock_reservations")
          .select("quantity")
          .eq("company_id", cid)
          .eq("stock_item_id", stockItem)
          .eq("status", "active"),
      ]);
      const onHand = (lvls ?? []).reduce((s: number, l: any) => s + Number(l.quantity), 0);
      const reserved = (resv ?? []).reduce((s: number, l: any) => s + Number(l.quantity), 0);
      setAvailability({ on_hand: onHand, reserved, available: onHand - reserved });
    })();
  }, [stockItem, type]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const cid = getActiveCompanyId();
    if (!cid || !stockItem) return toast.error(t("Vyplňte firmu a položku."));
    const qty = Number(quantity);
    if (!Number.isFinite(qty) || qty <= 0) return toast.error(t("Množstvo musí byť kladné."));
    if (type === "vydaj" && availability && qty > availability.available) {
      const ok = await potvrd(
        t(
          "Vydávate {qty} {mj}, ale k dispozícii je len {k_dispozicii} (na sklade {na_sklade}, rezervované {rezervovane}). Pokračovať a porušiť rezervácie?",
          {
            qty: formatujCislo(qty, 0, 3),
            // Jednotka vybranej karty, nie natvrdo „ks“ (SA-15).
            mj: items.find((x) => x.id === stockItem)?.unit || "ks",
            k_dispozicii: formatujCislo(availability.available, 0, 2),
            na_sklade: formatujCislo(availability.on_hand, 0, 2),
            rezervovane: formatujCislo(availability.reserved, 0, 2),
          },
        ),
      );
      if (!ok) return;
    }
    /* Bez kurzu sa cudzia mena prepočítať nedá — server by zápis aj tak odmietol. */
    if (cudziaMena && kurzPrijmu.stav !== "ok")
      return toast.error(
        t("Kurz {mena} k {datum} nie je k dispozícii. Bez kurzu sa príjem nedá uložiť.", {
          mena: menaPrijmu,
          datum: datumKurzu(documentDate),
        }),
      );
    setBusy(true);
    const unitPrice = Number(price) || 0;
    try {
      const result = await createMovement({
        data: {
          company_id: cid,
          warehouse_id: warehouse || null,
          stock_item_id: stockItem,
          type,
          quantity: qty,
          unit_price: unitPrice,
          side_costs_total: type === "prijem" ? Number(sideCosts) || 0 : 0,
          note: note || null,
          job_id: jobId || null,
          ...(cudziaMena ? { currency: menaPrijmu, document_date: documentDate || null } : {}),
        },
      });
      console.info("[sklad-debug:movement:client-result]", result);
      setDebug((result as any).debug ?? result);
      if (!(result as any).ok) {
        const m = (result as any).error ?? "Pohyb sa nepodarilo uložiť.";
        if (m.includes("FAKTERO_STOCK:negative_stock"))
          return toast.error(
            t("Pohyb by spôsobil záporný stav skladu.") + (SHOW_STOCK_DEBUG ? ` (${m})` : ""),
          );
        if (m.includes("FAKTERO_STOCK:zero_quantity"))
          return toast.error(t("Množstvo nemôže byť 0.") + (SHOW_STOCK_DEBUG ? ` (${m})` : ""));
        if (m.includes("FAKTERO_STOCK:cross_company"))
          return toast.error(
            t("Sklad a položka musia patriť tej istej firme.") +
              (SHOW_STOCK_DEBUG ? ` (${m})` : ""),
          );
        if (m.includes("FAKTERO_STOCK:warehouse_inactive"))
          return toast.error(
            t("Sklad je neaktívny — pohyb nie je možný.") + (SHOW_STOCK_DEBUG ? ` (${m})` : ""),
          );
        if (m.includes("FAKTERO_STOCK:movement_immutable"))
          return toast.error(
            t("Skladové pohyby nie je možné upravovať ani mazať. Vytvorte opravný pohyb.") +
              (SHOW_STOCK_DEBUG ? ` (${m})` : ""),
          );
        if (m.includes("FAKTERO_STOCK:invoice_item_locked"))
          return toast.error(
            t("Položky ovplyvňujúce sklad nie je možné meniť po odoslaní faktúry.") +
              (SHOW_STOCK_DEBUG ? ` (${m})` : ""),
          );
        if (m.includes("FAKTERO_PLAN_BLOCK"))
          return toast.error(
            t("Vaše predplatné nie je aktívne. Pre pokračovanie si aktivujte plán.") +
              (SHOW_STOCK_DEBUG ? ` (${m})` : ""),
          );
        return toast.error(SHOW_STOCK_DEBUG ? `Sklad chyba: ${m}` : t(m));
      }
      toast.success(t("Pohyb uložený."));
      onDone?.();
    } catch (error: any) {
      console.error("[sklad-debug:movement:client-exception]", error);
      setDebug({ exact_error: error?.message ?? String(error), exception: error });
      toast.error(t(error?.message ?? "Pohyb sa nepodarilo uložiť."));
    } finally {
      setBusy(false);
    }
  }

  function itemLabel(i: any) {
    const name = i.product_id ? productMap[i.product_id] : null;
    if (name && i.sku) return `${name} (${i.sku})`;
    // Kus identifikátora („d09c0368") nikomu nepovie, o ktorý tovar ide.
    return name ?? i.sku ?? t("(karta bez názvu)");
  }

  return (
    <>
      <PageHeader title={t(title)} description={t("Manuálny skladový pohyb.")} action={action} />
      <PageBody>
        {!loading && items.length === 0 ? (
          <div className="mx-auto max-w-xl rounded-xl border border-border bg-card">
            <EmptyState
              title="Najprv pridajte tovar do skladu."
              action={
                <Link
                  to="/sklad/produkty"
                  className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:opacity-90"
                >
                  {t("Pridať tovar")}
                </Link>
              }
            />
          </div>
        ) : (
          <form
            onSubmit={submit}
            className="mx-auto grid max-w-xl gap-4 rounded-xl border border-border bg-card p-4 sm:p-6"
          >
            <label className="block">
              <span className="text-sm font-semibold">{t("Sklad *")}</span>
              {warehouses.length === 0 ? (
                <p className="mt-1 rounded-md border border-dashed border-border px-3 py-2 text-sm text-muted-foreground">
                  {t("Firma zatiaľ nemá sklad — hlavný sklad sa založí pri uložení pohybu.")}
                </p>
              ) : (
                <select
                  required
                  value={warehouse}
                  onChange={(e) => setWarehouse(e.target.value)}
                  className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                >
                  {warehouses.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
                </select>
              )}
            </label>
            <label className="block">
              <span className="text-sm font-semibold">{t("Tovar / skladová karta *")}</span>
              <select
                required
                value={stockItem}
                onChange={(e) => {
                  setStockItem(e.target.value);
                  const it = items.find((x) => x.id === e.target.value);
                  if (it) setPrice(String(type === "prijem" ? it.purchase_price : it.sale_price));
                }}
                className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              >
                <option value="">{t("— vyberte —")}</option>
                {items.map((i) => (
                  <option key={i.id} value={i.id}>
                    {itemLabel(i)}
                  </option>
                ))}
              </select>
            </label>
            {type === "vydaj" && stockItem && availability && (
              <div
                className={`rounded-md border px-3 py-2 text-xs tabular-nums ${Number(quantity) > availability.available ? "border-[var(--stav-pozor-bod)] bg-[var(--stav-pozor-plocha)] text-[var(--stav-pozor-text)]" : "border-border bg-muted text-muted-foreground"}`}
              >
                {t("Na sklade")} <b>{formatujCislo(availability.on_hand, 0, 2)}</b> ·{" "}
                {t("Rezervované")} <b>{formatujCislo(availability.reserved, 0, 2)}</b> ·{" "}
                {t("K dispozícii")} <b>{formatujCislo(availability.available, 0, 2)}</b>
              </div>
            )}
            <div className="grid grid-cols-2 gap-4">
              <label className="block">
                <span className="text-sm font-semibold">{t("Množstvo *")}</span>
                <input
                  type="number"
                  step="0.001"
                  min="0.001"
                  required
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                />
              </label>
              <label className="block">
                <span className="text-sm font-semibold">
                  {cudziaMena ? t("Jedn. cena v {mena}", { mena: menaPrijmu }) : t("Jedn. cena")}
                </span>
                <input
                  type="number"
                  step={KROK_CENY}
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                  className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                />
              </label>
            </div>
            {type === "prijem" && (
              <>
                <div className="grid grid-cols-2 gap-4">
                  <label className="block">
                    <span className="text-sm font-semibold">{t("Mena")}</span>
                    <select
                      value={menaPrijmu}
                      onChange={(e) => setCurrency(e.target.value === mena.kod ? "" : e.target.value)}
                      className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                    >
                      {Array.from(new Set([mena.kod, ...MENY_SKLADU])).map((m) => (
                        <option key={m} value={m}>
                          {m}
                          {m === mena.kod ? ` — ${t("mena firmy")}` : ""}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block">
                    <span className="text-sm font-semibold">{t("Dátum dokladu")}</span>
                    <input
                      type="date"
                      value={documentDate}
                      onChange={(e) => setDocumentDate(e.target.value)}
                      className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                    />
                  </label>
                </div>
                {cudziaMena && (
                  <>
                    <InfoKurzuSkladu
                      mena={menaPrijmu}
                      den={documentDate}
                      stav={kurzPrijmu.stav}
                      kurz={kurzPrijmu.kurz}
                      menaFirmy={kurzPrijmu.menaFirmy}
                      krajina={kurzPrijmu.krajina}
                    />
                    <div className="rounded-md border border-border bg-muted px-3 py-2 text-sm">
                      <span className="text-xs font-semibold text-muted-foreground">
                        {t("Cena v {mena}", { mena: mena.kod })}
                      </span>
                      <div
                        className="suma mt-0.5"
                        title={
                          kurzPrijmu.kurz
                            ? t("Kurz {banka} k {datum}: {kurz}", {
                                banka: bankaKurzu(kurzPrijmu.krajina),
                                datum: datumKurzu(kurzPrijmu.kurz.den),
                                kurz: popisKurzu(
                                  menaPrijmu,
                                  kurzPrijmu.kurz.kurz,
                                  kurzPrijmu.krajina,
                                ),
                              })
                            : undefined
                        }
                      >
                        {(() => {
                          const c = kurzPrijmu.naDomacu(Number(price) || 0);
                          return c == null ? "—" : formatujJednotkovuCenu(c, mena.kod);
                        })()}
                      </div>
                    </div>
                  </>
                )}
                <label className="block">
                  <span className="text-sm font-semibold">
                    {cudziaMena
                      ? t("Vedľajšie náklady v {mena} (doprava, clo…)", { mena: mena.kod })
                      : t("Vedľajšie náklady (doprava, clo…)")}
                  </span>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={sideCosts}
                    onChange={(e) => setSideCosts(e.target.value)}
                    className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm tabular-nums"
                  />
                  <span className="mt-1 block text-xs text-muted-foreground">
                    {t("Alokujú sa do obstarávacej ceny.")}
                  </span>
                </label>
                <div className="rounded-md border border-border bg-muted px-3 py-2 text-sm">
                  <span className="text-xs font-semibold text-muted-foreground">
                    {t("Obstarávacia cena / MJ")}
                  </span>
                  <div className="suma mt-0.5">
                    {(() => {
                      const q = Number(quantity) || 0;
                      /* Obstarávacia cena je vždy v mene firmy — cudzia sa prepočíta. */
                      const p = kurzPrijmu.naDomacu(Number(price) || 0);
                      if (p == null) return "—";
                      const s = Number(sideCosts) || 0;
                      return formatujJednotkovuCenu(p + (q > 0 ? s / q : 0), mena.kod);
                    })()}
                  </div>
                </div>
              </>
            )}
            {/* Výdaj na zákazku je hlavný zdroj jej materiálových nákladov,
                príjem pripnutý na zákazku znamená vrátenie nespotrebovaného
                materiálu a náklad naopak zníži. */}
            <JobPicker value={jobId} onChange={setJobId} />
            <label className="block">
              <span className="text-sm font-semibold">{t("Poznámka")}</span>
              <input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              />
            </label>
            <div className="flex justify-end">
              <button
                disabled={busy || (cudziaMena && kurzPrijmu.stav !== "ok")}
                className="rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-60"
              >
                {busy ? t("Ukladám…") : t("Uložiť pohyb")}
              </button>
            </div>
            {SHOW_STOCK_DEBUG && debug && (
              <pre className="max-h-56 overflow-auto rounded-md border border-[var(--stav-pozor-bod)] bg-[var(--stav-pozor-plocha)] p-3 text-[11px] text-[var(--stav-pozor-text)]">
                {JSON.stringify(debug, null, 2)}
              </pre>
            )}
          </form>
        )}
      </PageBody>
    </>
  );
}
