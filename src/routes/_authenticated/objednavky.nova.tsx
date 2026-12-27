import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { VyberZoZoznamu } from "@/components/faktero/VyberZoZoznamu";
import { vsetkyRiadky } from "@/lib/faktero/strankovanie";
import { CisloDokladuOdznak, MriezkaDokladu, PoleDokladu, VSTUP_DOKLADU, bunka } from "@/components/faktero/PoleDokladu";
import { preloz } from "@/lib/i18n/jazyk";
import { useT } from "@/lib/i18n/useT";
import { NacitavanieStav } from "@/components/faktero/web/StavyObsahu";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader, PageBody } from "@/components/faktero/AppShell";
import { getActiveCompanyId } from "@/lib/faktero/active-company";
import { JobPicker } from "@/components/faktero/JobPicker";
import { VyberRadu } from "@/components/faktero/VyberRadu";
import { getSalesOrder, saveSalesOrder } from "@/lib/faktero/sales-orders.functions";
import { getPriceContext } from "@/lib/faktero/ceny.functions";
import { cenaZPodkladov, type Podklady } from "@/lib/faktero/ceny";
import { suctyObjednavky } from "@/lib/faktero/objednavky-odberatel";
import { Plus, Trash2 } from "lucide-react";
import { KROK_CENY } from "@/lib/faktero/mena";
import { menyNaVyber } from "@/lib/faktero/meny-na-vyber";
import { useFormatMenyFirmy } from "@/components/faktero/SuctyPoMenach";

import { useRezimDph } from "@/lib/faktero/krajina-firmy";
import { sadzbyRezimu, zakladnaSadzbaRezimu } from "@/lib/faktero/dph-rezim";
import { zoradSadzby } from "@/lib/faktero/vat-rates";
export const Route = createFileRoute("/_authenticated/objednavky/nova")({
  head: ({ match }) => ({ meta: [{ title: preloz(match.context.jazyk, "Nová objednávka — Faktero") }] }),
  /**
   * Úprava existujúcej objednávky používa ten istý formulár. Keď parameter
   * nie je, musí sa vrátiť prázdny objekt — inak router vyžaduje `search` pri
   * každom odkaze na „novú objednávku".
   */
  validateSearch: (s: Record<string, unknown>): { id?: string } =>
    typeof s.id === "string" && s.id ? { id: s.id } : {},
  component: NewOrder,
});

type Polozka = {
  /** Id uloženej položky — server ju pri úprave zmení na mieste (väzba z faktúr ostane). */
  id?: string;
  product_id?: string | null;
  /** Skladová karta — bez nej faktúra z objednávky tovar nevydá. Pri úprave sa nesmie stratiť. */
  stock_item_id?: string | null;
  name: string;
  description?: string;
  quantity: number | string;
  unit: string;
  unit_price: number | string;
  vat_rate: number;
  _dovod?: string;
  _cena_rucne?: boolean;
};

/** Prázdny riadok so základnou sadzbou režimu firmy (CZ 21 %, neplatiteľ 0 %), nie pevnou 23 % (D-11). */
const PRAZDNA: Omit<Polozka, "vat_rate"> = {
  name: "",
  quantity: 1,
  unit: "ks",
  unit_price: 0,
};

const pole = "w-full rounded-md border border-input bg-background px-3 py-2 text-sm";
const popis = "mb-1 block text-[13px] font-semibold text-foreground";

/** Dnešok v miestnom čase — `toISOString()` by po polnoci vrátil včerajšok. */
function dnesLokalne(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function NewOrder() {
  const { t } = useT();
  const nav = useNavigate();
  const { id } = Route.useSearch();
  const uloz = useServerFn(saveSalesOrder);
  const nacitajObjednavku = useServerFn(getSalesOrder);
  const nacitajCennik = useServerFn(getPriceContext);

  /* Sadzby DPH vyplývajú z krajiny registrácie firmy, nenastavujú sa ručne. */

  const rezim = useRezimDph();
  const novaPolozka = (): Polozka => ({ ...PRAZDNA, vat_rate: zakladnaSadzbaRezimu(rezim) });
  const menyFirmy = useFormatMenyFirmy();

  const [customers, setCustomers] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [podklady, setPodklady] = useState<Podklady | null>(null);
  const [saving, setSaving] = useState(false);
  const [chyba, setChyba] = useState<string | null>(null);
  const [nacitava, setNacitava] = useState(!!id);

  /** Číslo, ktoré objednávka dostane — odznak vedľa číselného radu. */
  const [cisloNahlad, setCisloNahlad] = useState<string | null>(null);
  const [form, setForm] = useState({
    customer_id: "",
    customer_order_number: "",
    order_date: dnesLokalne(),
    requested_date: "",
    job_id: "",
    reserve_stock: false,
    note: "",
    /* Číselný rad objednávky; prázdne = predvolený. */
    number_series_id: "",
    /* Mena objednávky; prázdne = mena firmy (CZ firma CZK). */
    currency: "",
  });
  const [polozky, setPolozky] = useState<Polozka[]>(() => [novaPolozka()]);
  const mena = form.currency || menyFirmy.domaca;
  const suma = (n: unknown) => menyFirmy.suma(Number(n) || 0, mena);

  // Režim DPH sa načíta neskôr — prázdne riadky dostanú jeho základnú sadzbu.
  useEffect(() => {
    const z = zakladnaSadzbaRezimu(rezim);
    setPolozky((a) =>
      a.some((p) => p.vat_rate !== z && !p.name)
        ? a.map((p) => (p.name ? p : { ...p, vat_rate: z }))
        : a,
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rezim.krajina, rezim.platitel]);

  const cid = useMemo(() => getActiveCompanyId(), []);

  useEffect(() => {
    if (!cid) return;
    supabase
      .from("customers")
      .select("id, name")
      .eq("company_id", cid)
      .eq("odberatel", true)
      .is("deleted_at", null)
      .order("name")
      .then(({ data }) => setCustomers(data ?? []));
    // Celý katalóg po stránkach — PostgREST vráti najviac 1 000 riadkov a produkt
    // za tisíckou by sa na doklad nedal vybrať (ani by nedostal cenu hladiny).
    vsetkyRiadky((od, po) =>
      supabase
        .from("products")
        .select("id, name, unit, unit_price, vat_rate, description")
        .eq("company_id", cid)
        .is("deleted_at", null)
        .eq("active", true)
        .order("name")
        .order("id")
        .range(od, po),
    )
      .then((data) => setProducts(data))
      .catch(() => setProducts([]));
  }, [cid]);

  // Úprava existujúcej objednávky
  useEffect(() => {
    if (!cid || !id) return;
    nacitajObjednavku({ data: { company_id: cid, id } })
      .then((o: any) => {
        setForm({
          customer_id: o.customer_id ?? "",
          customer_order_number: o.customer_order_number ?? "",
          order_date: o.order_date,
          requested_date: o.requested_date ?? "",
          job_id: o.job_id ?? "",
          number_series_id: o.number_series_id ?? "",
          reserve_stock: !!o.reserve_stock,
          note: o.note ?? "",
          currency: o.currency ?? "",
        });
        setPolozky(
          (o.sales_order_items ?? []).map((p: any) => ({
            id: p.id,
            product_id: p.product_id,
            stock_item_id: p.stock_item_id ?? null,
            name: p.name,
            description: p.description ?? "",
            quantity: Number(p.quantity),
            unit: p.unit,
            unit_price: Number(p.unit_price),
            vat_rate: Number(p.vat_rate),
            // Ceny už raz dohodnuté sa cenníkom neprepisujú.
            _cena_rucne: true,
          })),
        );
      })
      .catch((e: any) => setChyba(e?.message ?? t("Objednávku sa nepodarilo načítať")))
      .finally(() => setNacitava(false));
  }, [cid, id, nacitajObjednavku]);

  // Podklady cenníka pre odberateľa a dátum objednávky
  useEffect(() => {
    if (!cid || !form.order_date) return;
    let zrusene = false;
    nacitajCennik({
      data: { company_id: cid, customer_id: form.customer_id || null, datum: form.order_date },
    })
      .then((p: any) => !zrusene && setPodklady(p))
      .catch(() => !zrusene && setPodklady(null));
    return () => {
      zrusene = true;
    };
  }, [cid, form.customer_id, form.order_date, nacitajCennik]);

  const cenaProduktu = useCallback(
    (productId: string, mnozstvo: number | string) => {
      const produkt = products.find((p) => p.id === productId);
      if (!produkt) return null;
      if (!podklady)
        return { cena: Number(produkt.unit_price ?? 0), dovod: undefined as string | undefined };
      const r = cenaZPodkladov(
        podklady,
        { id: productId, unit_price: produkt.unit_price },
        mnozstvo,
      );
      return { cena: r.cena, dovod: r.zdroj === "zakladna" ? undefined : r.dovod };
    },
    [podklady, products],
  );

  function nastavPolozku(i: number, patch: Partial<Polozka>) {
    setPolozky((arr) =>
      arr.map((p, j) => {
        if (i !== j) return p;
        const novy = { ...p, ...patch };
        // Zmena množstva môže preklopiť riadok do inej množstevnej ceny.
        if (
          patch.quantity !== undefined &&
          patch.unit_price === undefined &&
          novy.product_id &&
          !novy._cena_rucne
        ) {
          const c = cenaProduktu(novy.product_id, patch.quantity);
          if (c) return { ...novy, unit_price: c.cena, _dovod: c.dovod };
        }
        return novy;
      }),
    );
  }

  function pridajProdukt(productId: string) {
    const produkt = products.find((p) => p.id === productId);
    if (!produkt) return;
    const c = cenaProduktu(productId, 1);
    const nova: Polozka = {
      product_id: produkt.id,
      name: produkt.name,
      description: produkt.description ?? "",
      quantity: 1,
      unit: produkt.unit ?? "ks",
      unit_price: c?.cena ?? Number(produkt.unit_price ?? 0),
      vat_rate: Number(produkt.vat_rate ?? zakladnaSadzbaRezimu(rezim)),
      _dovod: c?.dovod,
    };
    setPolozky((arr) => {
      const posl = arr[arr.length - 1];
      if (posl && !posl.name && !Number(posl.unit_price)) return [...arr.slice(0, -1), nova];
      return [...arr, nova];
    });
  }

  const sucty = useMemo(() => suctyObjednavky(polozky as any), [polozky]);

  async function odosli(e: React.FormEvent) {
    e.preventDefault();
    if (!cid) return;
    setChyba(null);
    const platne = polozky.filter((p) => p.name.trim() && Number(p.quantity) > 0);
    if (!platne.length) {
      setChyba(t("Objednávka musí mať aspoň jednu položku s názvom a množstvom."));
      return;
    }
    setSaving(true);
    try {
      const r: any = await uloz({
        data: {
          company_id: cid,
          id: id || undefined,
          customer_id: form.customer_id || null,
          customer_order_number: form.customer_order_number || null,
          order_date: form.order_date,
          requested_date: form.requested_date || null,
          job_id: form.job_id || null,
          reserve_stock: form.reserve_stock,
          note: form.note || null,
          number_series_id: form.number_series_id || null,
          // Mena vždy — server pri úprave bez nej ponechá uloženú; väzbu na
          // ponuku formulár neposiela, takže ostane (D-04).
          currency: mena,
          polozky: platne.map((p) => ({
            id: p.id || null,
            product_id: p.product_id ?? null,
            stock_item_id: p.stock_item_id ?? null,
            name: p.name.trim(),
            description: p.description || null,
            quantity: p.quantity,
            unit: p.unit || "ks",
            unit_price: p.unit_price === "" ? 0 : p.unit_price,
            vat_rate: p.vat_rate,
          })),
        },
      });
      nav({ to: "/objednavky/$id", params: { id: r.id } });
    } catch (err: any) {
      setChyba(err?.message ?? t("Objednávku sa nepodarilo uložiť"));
    } finally {
      setSaving(false);
    }
  }

  if (nacitava) {
    return (
      <PageBody>
        <NacitavanieStav />
      </PageBody>
    );
  }

  return (
    <>
      <PageHeader
        title={id ? t("Upraviť objednávku") : t("Nová prijatá objednávka")}
        description={t("Číslo pridelí Faktero. Objednávku vybavíte faktúrou — aj po častiach.")}
      />
      <PageBody>
        <form onSubmit={odosli} className="space-y-4">
          {chyba && (
            <div className="fk-oznam fk-oznam-chyba rounded-lg px-3 py-2 text-sm">
              {chyba}
            </div>
          )}

          {/* Tie isté polia a mriežka ako na faktúre (PoleDokladu). */}
          <section className="min-w-0 rounded-xl border border-border bg-card p-4">
            <MriezkaDokladu>
              <PoleDokladu label={t("Odberateľ")} htmlFor="odberatel-objednavky" className={bunka.polovica}>
                <VyberZoZoznamu
                  id="odberatel-objednavky"
                  ariaLabel={t("Odberateľ")}
                  sPreklepom
                  className={VSTUP_DOKLADU}
                  value={form.customer_id}
                  onChange={(v) => setForm({ ...form, customer_id: v })}
                  moznosti={[
                    { value: "", label: t("— bez odberateľa —") },
                    ...customers.map((c) => ({ value: c.id, label: c.name })),
                  ]}
                />
              </PoleDokladu>
              <PoleDokladu
                label={t("Číslo objednávky u odberateľa")}
                htmlFor="cislo-u-odberatela"
                className={bunka.polovica}
              >
                <input
                  id="cislo-u-odberatela"
                  className={VSTUP_DOKLADU}
                  value={form.customer_order_number}
                  onChange={(e) => setForm({ ...form, customer_order_number: e.target.value })}
                  placeholder={t("Napíše sa na faktúru")}
                />
              </PoleDokladu>
              <PoleDokladu label={t("Dátum objednávky")} htmlFor="datum-objednavky" className={bunka.polovica}>
                <input
                  id="datum-objednavky"
                  type="date"
                  required
                  className={VSTUP_DOKLADU}
                  value={form.order_date}
                  onChange={(e) => setForm({ ...form, order_date: e.target.value })}
                />
              </PoleDokladu>
              <PoleDokladu
                label={t("Požadovaný termín dodania")}
                htmlFor="termin-dodania"
                className={bunka.polovica}
              >
                <input
                  id="termin-dodania"
                  type="date"
                  min={form.order_date}
                  className={VSTUP_DOKLADU}
                  value={form.requested_date}
                  onChange={(e) => setForm({ ...form, requested_date: e.target.value })}
                />
              </PoleDokladu>
              <PoleDokladu label={t("Mena")} htmlFor="mena-objednavky" className={bunka.polovica}>
                <select
                  id="mena-objednavky"
                  className={VSTUP_DOKLADU}
                  value={mena}
                  onChange={(e) => setForm({ ...form, currency: e.target.value })}
                >
                  {menyNaVyber(mena).map((m) => (
                    <option key={m.code} value={m.code}>
                      {m.code} {m.symbol} — {t(m.name)}
                    </option>
                  ))}
                </select>
              </PoleDokladu>
              <VyberRadu
                vzhlad="pole"
                className={bunka.polovica}
                druh="sales_order"
                hodnota={form.number_series_id}
                onZmena={(idRadu) => setForm({ ...form, number_series_id: idRadu })}
                onNahlad={setCisloNahlad}
                datum={form.order_date}
              />
              {cisloNahlad && (
                <div className={`${bunka.polovica} flex items-end pb-2.5`}>
                  <CisloDokladuOdznak cislo={cisloNahlad} />
                </div>
              )}
              <JobPicker
                className={`${bunka.cela} [&>span]:text-[13px] [&>span]:font-semibold [&>select]:h-10 [&>select]:py-0`}
                label={t("Zákazka")}
                value={form.job_id}
                onChange={(v) => setForm({ ...form, job_id: v || "" })}
              />
            </MriezkaDokladu>
          </section>

          <div className="@container min-w-0 rounded-xl border border-border bg-card p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="text-sm font-semibold">{t("Položky")}</div>
              {products.length > 0 && (
                <VyberZoZoznamu
                  ariaLabel={t("+ pridať z katalógu")}
                  className="min-w-0 max-w-full rounded-md border border-input bg-background px-2 py-1.5 text-sm"
                  value=""
                  onChange={(v) => {
                    if (v) pridajProdukt(v);
                  }}
                  moznosti={[
                    { value: "", label: t("+ pridať z katalógu") },
                    ...products.map((p) => ({
                      value: p.id,
                      label: `${p.name} — ${suma(p.unit_price)}`,
                    })),
                  ]}
                />
              )}
            </div>

            {/* Na mobile sa šesť stĺpcov nezmestí — položky sú karty s popiskami polí pod sebou. */}
            <div className="space-y-3 @min-[860px]:hidden">
              {polozky.map((p, i) => (
                <div key={i} className="space-y-2 rounded-md border border-border p-3">
                  <div className="flex items-start gap-2">
                    <label className="min-w-0 flex-1 text-xs text-muted-foreground">
                      {t("Názov")}
                      <input
                        className="mt-1 w-full rounded-md border border-input bg-background px-2 py-1.5 text-sm text-foreground"
                        value={p.name}
                        onChange={(e) => nastavPolozku(i, { name: e.target.value })}
                        placeholder={t("Názov položky")}
                      />
                      <input
                        aria-label={t("Poznámka k položke")}
                        className="mt-1 w-full rounded-md border border-input bg-background px-2 py-1 text-xs text-foreground"
                        value={p.description ?? ""}
                        onChange={(e) => nastavPolozku(i, { description: e.target.value })}
                        placeholder={t("Poznámka")}
                      />
                    </label>
                    <button
                      type="button"
                      aria-label={t("Odobrať položku")}
                      onClick={() => setPolozky(polozky.filter((_, j) => j !== i))}
                      className="mt-5 shrink-0 rounded p-1.5 text-muted-foreground hover:bg-muted"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="min-w-0 text-xs text-muted-foreground">
                      {t("Množstvo")}
                      <input
                        type="number"
                        step="0.001"
                        min="0"
                        inputMode="decimal"
                        className="mt-1 w-full rounded-md border border-input bg-background px-2 py-1.5 text-right text-sm text-foreground"
                        value={p.quantity}
                        onChange={(e) => nastavPolozku(i, { quantity: e.target.value })}
                      />
                    </label>
                    <label className="min-w-0 text-xs text-muted-foreground">
                      {t("MJ")}
                      <input
                        className="mt-1 w-full rounded-md border border-input bg-background px-2 py-1.5 text-sm text-foreground"
                        value={p.unit}
                        onChange={(e) => nastavPolozku(i, { unit: e.target.value })}
                      />
                    </label>
                    <label className="min-w-0 text-xs text-muted-foreground">
                      {t("Cena bez DPH")}
                      <input
                        type="number"
                        step={KROK_CENY}
                        min="0"
                        inputMode="decimal"
                        className="mt-1 w-full rounded-md border border-input bg-background px-2 py-1.5 text-right text-sm text-foreground"
                        value={p.unit_price}
                        onChange={(e) =>
                          nastavPolozku(i, { unit_price: e.target.value, _cena_rucne: true })
                        }
                      />
                      {p._dovod && (
                        <span className="fk-text-uspech mt-0.5 block text-[10px] leading-tight">
                          {p._dovod}
                        </span>
                      )}
                    </label>
                    <label className="min-w-0 text-xs text-muted-foreground">
                      {t("DPH")}
                      <select
                        className="mt-1 w-full rounded-md border border-input bg-background px-2 py-1.5 text-sm text-foreground"
                        value={p.vat_rate}
                        onChange={(e) => nastavPolozku(i, { vat_rate: Number(e.target.value) })}
                      >
                        {zoradSadzby(sadzbyRezimu(rezim)).map((r) => (
                          <option key={r} value={r}>
                            {r} %
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground">{t("Spolu")}</span>
                    <span className="suma">
                      {suma(Number(p.quantity) * Number(p.unit_price))}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            <div className="hidden @min-[860px]:block">
              <table className="w-full text-sm">
                <thead className="text-xs text-muted-foreground [&_th]:whitespace-nowrap">
                  <tr className="border-b border-border">
                    <th className="py-2 text-left font-semibold">{t("Názov")}</th>
                    <th className="py-2 pl-3 text-left font-semibold">{t("Množstvo")}</th>
                    <th className="py-2 pl-3 text-left font-semibold">{t("MJ")}</th>
                    <th className="py-2 pl-3 text-right font-semibold">{t("Cena bez DPH")}</th>
                    <th className="py-2 pl-3 text-left font-semibold">{t("DPH")}</th>
                    <th className="py-2 pl-3 text-right font-semibold">{t("Spolu")}</th>
                    <th><span className="sr-only">{t("Akcie")}</span></th>
                  </tr>
                </thead>
                <tbody>
                  {polozky.map((p, i) => (
                    <tr key={i} className="border-b border-border last:border-0">
                      <td className="py-2">
                        <input
                          className="w-full min-w-40 rounded-md border border-input bg-background px-2 py-1.5 hover:border-primary/50 focus:border-primary focus:outline-none focus:ring-2 focus:ring-ring/20"
                          value={p.name}
                          onChange={(e) => nastavPolozku(i, { name: e.target.value })}
                          placeholder={t("Názov položky")}
                        />
                        <input
                          aria-label={t("Poznámka k položke")}
                          className="mt-1 w-full min-w-40 rounded-md border border-input bg-background px-2 py-1 text-xs text-muted-foreground hover:border-primary/50 focus:border-primary focus:outline-none focus:ring-2 focus:ring-ring/20"
                          value={p.description ?? ""}
                          onChange={(e) => nastavPolozku(i, { description: e.target.value })}
                          placeholder={t("Poznámka")}
                        />
                      </td>
                      <td className="py-2 pl-3">
                        <input
                          type="number"
                          step="0.001"
                          min="0"
                          className="w-20 rounded-md border border-input bg-background px-2 py-1.5 text-right hover:border-primary/50 focus:border-primary focus:outline-none focus:ring-2 focus:ring-ring/20"
                          value={p.quantity}
                          onChange={(e) => nastavPolozku(i, { quantity: e.target.value })}
                        />
                      </td>
                      <td className="py-2 pl-3">
                        <input
                          className="w-14 rounded-md border border-input bg-background px-2 py-1.5 hover:border-primary/50 focus:border-primary focus:outline-none focus:ring-2 focus:ring-ring/20"
                          value={p.unit}
                          onChange={(e) => nastavPolozku(i, { unit: e.target.value })}
                        />
                      </td>
                      <td className="py-2 pl-3 text-right">
                        <input
                          type="number"
                          step={KROK_CENY}
                          min="0"
                          className="w-24 rounded-md border border-input bg-background px-2 py-1.5 text-right hover:border-primary/50 focus:border-primary focus:outline-none focus:ring-2 focus:ring-ring/20"
                          value={p.unit_price}
                          onChange={(e) =>
                            nastavPolozku(i, { unit_price: e.target.value, _cena_rucne: true })
                          }
                        />
                        {p._dovod && (
                          <div className="fk-text-uspech pr-2 text-right text-[10px] leading-tight">
                            {p._dovod}
                          </div>
                        )}
                      </td>
                      <td className="py-2 pl-3">
                        <select
                          className="rounded-md border border-input bg-background px-2 py-1.5 hover:border-primary/50 focus:border-primary focus:outline-none focus:ring-2 focus:ring-ring/20"
                          value={p.vat_rate}
                          onChange={(e) => nastavPolozku(i, { vat_rate: Number(e.target.value) })}
                        >
                          {zoradSadzby(sadzbyRezimu(rezim)).map((r) => (
                            <option key={r} value={r}>
                              {r} %
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="suma py-2 pl-3 text-right">
                        {suma(Number(p.quantity) * Number(p.unit_price))}
                      </td>
                      <td className="py-2 pl-2 text-right">
                        <button
                          type="button"
                          aria-label={t("Odobrať položku")}
                          onClick={() => setPolozky(polozky.filter((_, j) => j !== i))}
                          className="rounded p-1.5 text-muted-foreground hover:bg-muted"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <button
              type="button"
              onClick={() => setPolozky([...polozky, novaPolozka()])}
              className="mt-3 inline-flex items-center gap-1 rounded-md border border-input px-3 py-1.5 text-sm hover:bg-muted"
            >
              <Plus className="h-4 w-4" /> {t("Pridať riadok")}
            </button>

            <div className="mt-4 flex justify-end">
              <div className="w-full space-y-1 text-sm sm:w-64">
                <div className="flex justify-between text-muted-foreground">
                  <span>{t("Základ")}</span>
                  <span className="suma font-medium">{suma(sucty.subtotal)}</span>
                </div>
                <div className="flex justify-between text-muted-foreground">
                  <span>{t("DPH")}</span>
                  <span className="suma font-medium">{suma(sucty.vat_total)}</span>
                </div>
                <div className="flex justify-between border-t border-border pt-1 font-medium">
                  <span>{t("Spolu")}</span>
                  <span className="suma">{suma(sucty.total)}</span>
                </div>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-border bg-card p-4">
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={form.reserve_stock}
                onChange={(e) => setForm({ ...form, reserve_stock: e.target.checked })}
              />
              {t("Po potvrdení rezervovať tovar na sklade")}
            </label>
            <label className={`${popis} mt-4`}>{t("Poznámka")}</label>
            <textarea aria-label={t("Poznámka")}
              className={`${pole} min-h-20`}
              value={form.note}
              onChange={(e) => setForm({ ...form, note: e.target.value })}
            />
          </div>

          <button
            type="submit"
            disabled={saving}
            className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50"
          >
            {saving ? t("Ukladám…") : id ? t("Uložiť zmeny") : t("Založiť objednávku")}
          </button>
        </form>
      </PageBody>
    </>
  );
}
