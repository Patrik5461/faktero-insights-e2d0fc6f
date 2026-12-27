import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { VyberZoZoznamu } from "@/components/faktero/VyberZoZoznamu";
import { cn } from "@/lib/utils";
import { vsetkyRiadky } from "@/lib/faktero/strankovanie";
import { CisloDokladuOdznak, MriezkaDokladu, PoleDokladu, VSTUP_DOKLADU, bunka } from "@/components/faktero/PoleDokladu";
import { preloz } from "@/lib/i18n/jazyk";
import { useT } from "@/lib/i18n/useT";
import { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { getActiveCompanyId } from "@/lib/faktero/active-company";
import { PageHeader, PageBody } from "@/components/faktero/AppShell";
import { Trash2, Plus, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { useServerFn } from "@tanstack/react-start";
import { createReservationsFromQuote } from "@/lib/faktero/reservations.functions";
import { nextQuoteNumberFn } from "@/lib/faktero/quote.functions";
import { NewCustomerModal } from "@/components/faktero/NewCustomerModal";
import { JobPicker } from "@/components/faktero/JobPicker";
import { getPriceContext } from "@/lib/faktero/ceny.functions";
import { cenaZPodkladov, type Podklady } from "@/lib/faktero/ceny";
import { MENY, KROK_CENY, formatujMenu } from "@/lib/faktero/mena";
import { VyberRadu } from "@/components/faktero/VyberRadu";
import {
  koeficientZlavy,
  percentoZlavy,
  sumaZlavyDokladu,
  zakladRiadku,
  type TypZlavy,
} from "@/lib/faktero/zlavy";

import { useRezimDph } from "@/lib/faktero/krajina-firmy";
import { JAZYKY_DOKLADU, vyberJazykDokladu } from "@/lib/faktero/faktura-jazyk";
import { useJazykFirmyDokladov } from "@/lib/faktero/jazyk-firmy-dokladov";
import { PoznamkaRezimuDph } from "@/components/faktero/PoznamkaRezimuDph";
import { zakladnaSadzbaRezimu } from "@/lib/faktero/dph-rezim";
import { kontrolaPoloziekPonuky } from "@/lib/faktero/ponuka-polozky";
import { dnesBratislava, posunDni } from "@/lib/faktero/datum-vystavenia";
export const Route = createFileRoute("/_authenticated/ponuky/nova")({
  head: ({ match }) => ({ meta: [{ title: preloz(match.context.jazyk, "Nová cenová ponuka — Faktero") }] }),
  component: NewQuote,
});

type Item = {
  name: string;
  description?: string;
  quantity: number;
  unit: string;
  unit_price: number;
  vat_rate: number;
  /** Zľava riadku v %; jednotková cena ostáva pôvodná. */
  discount_percent?: number;
  /** Väzba na katalóg — z nej žije cenník aj rezervácia tovaru. */
  product_id?: string | null;
  /** Do ceny siahol človek, cenník ju už neprepíše. */
  _cena_rucne?: boolean;
  _dovod?: string;
};
const EMPTY: Item = { name: "", quantity: 1, unit: "ks", unit_price: 0, vat_rate: 23 };

function NewQuote() {
  const { t } = useT();
  const navigate = useNavigate();
  /* Sadzby DPH podľa krajiny registrácie firmy. */
  const rezim = useRezimDph();
  const krajina = rezim.krajina;
  /** Číslo, ktoré ponuka dostane — odznak vedľa číselného radu. */
  const [cisloNahlad, setCisloNahlad] = useState<string | null>(null);
  const [customers, setCustomers] = useState<any[]>([]);
  const [form, setForm] = useState({
    customer_id: "",
    issue_date: dnesBratislava(),
    valid_until: posunDni(dnesBratislava(), 30),
    currency: "EUR",
    notes: "",
    job_id: "",
    /* Zľava na celú ponuku — percento alebo pevná suma bez DPH. */
    discount_type: "" as "" | TypZlavy,
    discount_value: 0,
    /* Číselný rad ponuky; prázdne = predvolený. */
    number_series_id: "",
    /* Jazyk PDF ponuky — predvolí sa z odberateľa, inak z firmy (vyberJazykDokladu). */
    language: "" as string,
  });
  const [items, setItems] = useState<Item[]>([{ ...EMPTY }]);
  /*
    Jazyk ponuky: ručná voľba > odberateľ > jazyk firmy (Vzhľad faktúry) >
    krajina firmy. Ručne zvolený jazyk už výber odberateľa neprepíše.
  */
  const jazykFirmy = useJazykFirmyDokladov();
  const jazykPevnyRef = useRef(false);
  useEffect(() => {
    if (jazykPevnyRef.current) return;
    const odb = customers.find((c) => c.id === form.customer_id) ?? null;
    const novy = vyberJazykDokladu({ odberatel: odb, firma: jazykFirmy.firma });
    setForm((f) => (f.language === novy ? f : { ...f, language: novy }));
  }, [form.customer_id, customers, jazykFirmy.jazyk]);
  useEffect(() => {
    const z = zakladnaSadzbaRezimu(rezim);
    setItems((a) =>
      a.some((it) => it.vat_rate !== z && !it.name)
        ? a.map((it) => (it.name ? it : { ...it, vat_rate: z }))
        : a,
    );
  }, [krajina, rezim.platitel]);
  const novaPolozka = () => ({ ...EMPTY, vat_rate: zakladnaSadzbaRezimu(rezim) });
  const [produkty, setProdukty] = useState<any[]>([]);
  const [podklady, setPodklady] = useState<Podklady | null>(null);
  const nacitajCennik = useServerFn(getPriceContext);
  const cennikPrvyRaz = useRef(true);
  const [newCustOpen, setNewCustOpen] = useState(false);
  const [reserveStock, setReserveStock] = useState(false);
  const reserveFn = useServerFn(createReservationsFromQuote);
  const dalsieCislo = useServerFn(nextQuoteNumberFn);

  useEffect(() => {
    const cid = getActiveCompanyId();
    if (!cid) return;
    supabase
      .from("customers")
      .select("id, name, ico, dic, ic_dph, street, city, zip, country, email, invoice_language")
      .eq("company_id", cid)
      .is("deleted_at", null)
      .eq("odberatel", true)
      .then(({ data }) => setCustomers(data ?? []));
    // Celý katalóg po stránkach — PostgREST vráti najviac 1 000 riadkov a produkt
    // za tisíckou by sa na doklad nedal vybrať (ani by nedostal cenu hladiny).
    vsetkyRiadky((od, po) =>
      supabase
        .from("products")
        .select("id, name, unit, unit_price, vat_rate")
        .eq("company_id", cid)
        .eq("active", true)
        .is("deleted_at", null)
        .order("name")
        .order("id")
        .range(od, po),
    )
      .then((data) => setProdukty(data))
      .catch(() => setProdukty([]));
  }, []);

  /* Cenník sa načíta pre vybraného odberateľa — dohodnuté ceny a akcie
     patria na ponuku rovnako ako na faktúru. */
  useEffect(() => {
    const cid = getActiveCompanyId();
    if (!cid || !form.issue_date) return;
    let zrusene = false;
    nacitajCennik({
      data: { company_id: cid, customer_id: form.customer_id || null, datum: form.issue_date },
    })
      .then((p: any) => {
        if (!zrusene) setPodklady(p);
      })
      .catch(() => {
        if (!zrusene) setPodklady(null);
      });
    return () => {
      zrusene = true;
    };
  }, [form.customer_id, form.issue_date, nacitajCennik]);

  // Po zmene odberateľa sa prepočítajú riadky z katalógu, do ktorých sa nesiahlo.
  useEffect(() => {
    if (!podklady) return;
    if (cennikPrvyRaz.current) {
      cennikPrvyRaz.current = false;
      return;
    }
    setItems((arr) =>
      arr.map((it) => {
        if (!it.product_id || it._cena_rucne) return it;
        const produkt = produkty.find((p) => p.id === it.product_id);
        if (!produkt) return it;
        const r = cenaZPodkladov(
          podklady,
          { id: it.product_id, unit_price: produkt.unit_price },
          Number(it.quantity) || 0,
        );
        return { ...it, unit_price: r.cena, _dovod: r.zdroj === "zakladna" ? undefined : r.dovod };
      }),
    );
  }, [podklady, produkty]);

  /** Vloží položku z katalógu aj s cenou pre tohto odberateľa. */
  function zKatalogu(produktId: string) {
    const p = produkty.find((x) => x.id === produktId);
    if (!p) return;
    const r = podklady ? cenaZPodkladov(podklady, { id: p.id, unit_price: p.unit_price }, 1) : null;
    const novy: Item = {
      name: p.name,
      quantity: 1,
      unit: p.unit ?? "ks",
      unit_price: r ? r.cena : Number(p.unit_price),
      vat_rate: Number(p.vat_rate ?? zakladnaSadzbaRezimu(rezim)),
      product_id: p.id,
      _dovod: r && r.zdroj !== "zakladna" ? r.dovod : undefined,
    };
    setItems((arr) => {
      const posledny = arr[arr.length - 1];
      if (posledny && !posledny.name && !posledny.unit_price) return [...arr.slice(0, -1), novy];
      return [...arr, novy];
    });
  }

  const totals = useMemo(() => {
    let sub = 0,
      vat = 0;
    for (const it of items) {
      const s = zakladRiadku(it.quantity, it.unit_price, it.discount_percent);
      sub += s;
      vat += s * (Number(it.vat_rate) / 100);
    }
    // Zľava na celú ponuku znižuje základ aj daň rovnakým koeficientom.
    const medzisucet = Math.round(sub * 100) / 100;
    const zlava = sumaZlavyDokladu(sub, {
      typ: form.discount_type || null,
      hodnota: Number(form.discount_value),
    });
    const k = koeficientZlavy(sub, zlava);
    sub = sub * k;
    vat = vat * k;
    return { subtotal: sub, vat_total: vat, total: sub + vat, medzisucet, zlava };
  }, [items, form.discount_type, form.discount_value]);

  function setItem(i: number, patch: Partial<Item>) {
    setItems((arr) =>
      arr.map((it, idx) => {
        if (idx !== i) return it;
        const novy = { ...it, ...patch };
        // Množstevná cena sa mení s množstvom — presne ako na faktúre.
        if (patch.quantity != null && novy.product_id && !novy._cena_rucne && podklady) {
          const produkt = produkty.find((p) => p.id === novy.product_id);
          if (produkt) {
            const r = cenaZPodkladov(
              podklady,
              { id: novy.product_id, unit_price: produkt.unit_price },
              Number(novy.quantity) || 0,
            );
            novy.unit_price = r.cena;
            novy._dovod = r.zdroj === "zakladna" ? undefined : r.dovod;
          }
        }
        return novy;
      }),
    );
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const cid = getActiveCompanyId();
    if (!cid) return;
    const cust = customers.find((c) => c.id === form.customer_id);
    if (!cust) return toast.error(t("Vyberte odberateľa"));
    // Položky skontrolovať PRED pridelením čísla — inak číslo prepadne (D-06).
    const kontrola = kontrolaPoloziekPonuky(items);
    if (kontrola.chyba) return toast.error(t(kontrola.chyba));
    const platne = kontrola.riadky;
    const { quote_number, number_series_id } = await dalsieCislo({
      data: { company_id: cid, number_series_id: form.number_series_id || null },
    });
    const { data: q, error } = await supabase
      .from("quotes")
      .insert({
        company_id: cid,
        customer_id: cust.id,
        status: "draft",
        quote_number,
        number_series_id,
        issue_date: form.issue_date,
        valid_until: form.valid_until,
        currency: form.currency,
        // Prázdny jazyk doplní spúšťač v databáze (odberateľ, inak firma).
        language: form.language || null,
        customer_name: cust.name,
        customer_ico: cust.ico,
        customer_dic: cust.dic,
        customer_ic_dph: cust.ic_dph,
        customer_street: cust.street,
        customer_city: cust.city,
        customer_zip: cust.zip,
        customer_country: cust.country,
        customer_email: cust.email,
        subtotal: Number(totals.subtotal.toFixed(2)),
        vat_total: Number(totals.vat_total.toFixed(2)),
        total: Number(totals.total.toFixed(2)),
        discount_type: totals.zlava > 0 ? form.discount_type || "percent" : null,
        discount_value: totals.zlava > 0 ? Number(form.discount_value) : 0,
        discount_total: totals.zlava,
        reserve_stock: reserveStock,
        notes: form.notes,
        job_id: form.job_id || null,
      })
      .select()
      .single();
    if (error || !q) {
      const { friendlyError } = await import("@/lib/faktero/plan-error");
      return toast.error(t(friendlyError(error)));
    }

    const rows = platne.map((it, i) => {
      const s = zakladRiadku(it.quantity, it.unit_price, it.discount_percent);
      const v = s * (Number(it.vat_rate) / 100);
      return {
        quote_id: q.id,
        position: i,
        product_id: it.product_id ?? null,
        name: it.name,
        description: it.description,
        quantity: it.quantity,
        unit: it.unit,
        unit_price: it.unit_price,
        discount_percent: percentoZlavy(it.discount_percent),
        vat_rate: it.vat_rate,
        subtotal: +s.toFixed(2),
        vat_amount: +v.toFixed(2),
        total: +(s + v).toFixed(2),
      };
    });
    const { error: e2 } = await supabase.from("quote_items").insert(rows);
    if (e2) {
      // Hlavička bez položiek by v zozname vyzerala ako hotová ponuka — preč s ňou.
      // Mazať smie len admin (RLS vráti 0 riadkov bez chyby) — inak aspoň do koša.
      const { data: zmazane, error: e3 } = await supabase
        .from("quotes")
        .delete()
        .eq("id", q.id)
        .select("id");
      if (e3 || !zmazane?.length)
        await supabase.from("quotes").update({ deleted_at: new Date().toISOString() }).eq("id", q.id);
      return toast.error(e2.message);
    }
    if (reserveStock) {
      try {
        const r = await reserveFn({ data: { company_id: cid, quote_id: q.id } });
        if ((r as any).created > 0) toast.success(t("Rezervovaných {n} položiek.", { n: (r as any).created }));
        else if ((r as any).reason === "no_warehouse")
          toast.warning(t("Chýba aktívny sklad — rezervácie neboli vytvorené."));
        else toast.info(t("Rezervácia: žiadne položky nebolo možné napárovať na sklad."));
      } catch (err: any) {
        toast.error(t("Rezervácia zlyhala: {chyba}", { chyba: err?.message ?? err }));
      }
    }
    toast.success(t("Ponuka vytvorená"));
    navigate({ to: "/ponuky/$id", params: { id: q.id } });
  }

  return (
    <>
      <PageHeader title={t("Nová cenová ponuka")} description={t("Vyplňte údaje a pridajte položky.")} />
      <PageBody>
        <PoznamkaRezimuDph />
        <form onSubmit={submit} className="space-y-6">
          {/* Tie isté polia a mriežka ako na faktúre (PoleDokladu). */}
          <section className="min-w-0 rounded-xl border border-border bg-card p-5">
            <MriezkaDokladu>
              <PoleDokladu
                label={t("Odberateľ *")}
                htmlFor="odberatel-ponuky"
                className={bunka.cela}
                doplnok={
                  <button
                    type="button"
                    onClick={() => setNewCustOpen(true)}
                    className="inline-flex items-center gap-1 text-[11px] text-primary hover:underline"
                  >
                    <UserPlus className="h-3 w-3" /> {t("Nový")}
                  </button>
                }
              >
                <VyberZoZoznamu
                  id="odberatel-ponuky"
                  ariaLabel={t("Odberateľ")}
                  sPreklepom
                  value={form.customer_id}
                  onChange={(v) => setForm({ ...form, customer_id: v })}
                  className={VSTUP_DOKLADU}
                  moznosti={[
                    { value: "", label: t("Vyberte odberateľa…") },
                    ...customers.map((c) => ({ value: c.id, label: c.name })),
                  ]}
                />
              </PoleDokladu>
              <PoleDokladu label={t("Dátum vystavenia")} htmlFor="datum-vystavenia" className={bunka.datum}>
                <input
                  id="datum-vystavenia"
                  type="date"
                  required
                  value={form.issue_date}
                  onChange={(e) => setForm({ ...form, issue_date: e.target.value })}
                  className={VSTUP_DOKLADU}
                />
              </PoleDokladu>
              <PoleDokladu label={t("Platnosť do")} htmlFor="platnost-ponuky" className={bunka.datum}>
                <input
                  id="platnost-ponuky"
                  type="date"
                  required
                  value={form.valid_until}
                  onChange={(e) => setForm({ ...form, valid_until: e.target.value })}
                  className={VSTUP_DOKLADU}
                />
              </PoleDokladu>
              {/*
                Mena bola voľný text, takže sa do databázy dalo napísať čokoľvek
                — a nezmyselný kód potom zhodil formátovanie na každej stránke,
                kde sa taká ponuka objavila. Rovnaký výber ako na faktúre.
              */}
              <PoleDokladu label={t("Mena")} htmlFor="mena-dokladu" className={bunka.datumPosledny}>
                <select
                  id="mena-dokladu"
                  value={form.currency}
                  onChange={(e) => setForm({ ...form, currency: e.target.value })}
                  className={VSTUP_DOKLADU}
                >
                  {MENY.map((m) => (
                    <option key={m.code} value={m.code}>
                      {m.code} {m.symbol} — {t(m.name)}
                    </option>
                  ))}
                </select>
              </PoleDokladu>
              <VyberRadu
                vzhlad="pole"
                className={bunka.polovica}
                druh="quote"
                hodnota={form.number_series_id}
                onZmena={(id) => setForm({ ...form, number_series_id: id })}
                onNahlad={setCisloNahlad}
                datum={form.issue_date}
              />
              {cisloNahlad && (
                <div className={`${bunka.polovica} flex items-end pb-2.5`}>
                  <CisloDokladuOdznak cislo={cisloNahlad} />
                </div>
              )}
              <PoleDokladu label={t("Jazyk dokladu")} htmlFor="jazyk-ponuky" className={bunka.polovica}>
                <select
                  id="jazyk-ponuky"
                  value={form.language}
                  onChange={(e) => {
                    jazykPevnyRef.current = true;
                    setForm({ ...form, language: e.target.value });
                  }}
                  title={t("Prekladajú sa popisky v PDF, nie názvy položiek a poznámky.")}
                  className={VSTUP_DOKLADU}
                >
                  {JAZYKY_DOKLADU.map((j) => (
                    <option key={j.kod} value={j.kod}>
                      {j.nazov}
                    </option>
                  ))}
                </select>
              </PoleDokladu>
            </MriezkaDokladu>
          </section>
          <div className="@container min-w-0 rounded-xl border border-border bg-card p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-semibold">{t("Položky")}</h2>
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                {produkty.length > 0 && (
                  <VyberZoZoznamu
                    ariaLabel={t("Pridať z katalógu")}
                    value=""
                    onChange={(v) => {
                      if (v) zKatalogu(v);
                    }}
                    className="min-w-0 max-w-full flex-1 rounded-md border border-input bg-background px-3 py-1.5 text-sm sm:max-w-xs"
                    moznosti={[
                      { value: "", label: t("Z katalógu…") },
                      ...produkty.map((p) => ({
                        value: p.id,
                        label: `${p.name} — ${formatujMenu(p.unit_price, form.currency)}`,
                      })),
                    ]}
                  />
                )}
                <button
                  type="button"
                  onClick={() => setItems([...items, novaPolozka()])}
                  className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-input px-3 py-1.5 text-sm hover:bg-secondary"
                >
                  <Plus className="h-3.5 w-3.5" /> {t("Pridať")}
                </button>
              </div>
            </div>
            <div className="space-y-3">
              {items.map((it, idx) => (
                <div
                  key={idx}
                  className="grid grid-cols-6 items-end gap-2 rounded-md border border-border p-3 @min-[860px]:grid-cols-[2fr_70px_70px_100px_80px_80px_120px_auto]"
                >
                  <In className="col-span-5 @min-[860px]:col-span-1" label={t("Názov")} value={it.name} onChange={(v) => setItem(idx, { name: v })} />
                  <In
                    className="col-span-2 @min-[860px]:col-span-1"
                    label={t("Mn.")}
                    type="number"
                    value={String(it.quantity)}
                    onChange={(v) => setItem(idx, { quantity: Number(v) })}
                  />
                  <In className="col-span-2 @min-[860px]:col-span-1" label={t("MJ")} value={it.unit} onChange={(v) => setItem(idx, { unit: v })} />
                  <div className="col-span-2 min-w-0 @min-[860px]:col-span-1">
                    <In
                      label={t("Cena")}
                      type="number"
                      step={KROK_CENY}
                      value={String(it.unit_price)}
                      onChange={(v) => setItem(idx, { unit_price: Number(v), _cena_rucne: true })}
                    />
                    {it._dovod && (
                      <div className="fk-text-uspech mt-1 text-[10px] leading-tight">
                        {it._dovod}
                      </div>
                    )}
                  </div>
                  <In
                    className="col-span-2 @min-[860px]:col-span-1"
                    label={t("Zľava %")}
                    type="number"
                    value={String(it.discount_percent ?? 0)}
                    onChange={(v) => setItem(idx, { discount_percent: percentoZlavy(v) })}
                  />
                  <In
                    className="col-span-2 @min-[860px]:col-span-1"
                    label={t("DPH %")}
                    type="number"
                    value={String(it.vat_rate)}
                    onChange={(v) => setItem(idx, { vat_rate: Number(v) })}
                  />
                  <div className="suma col-span-2 min-w-0 pb-2 text-right text-sm @min-[860px]:col-span-1 @min-[860px]:pb-0">
                    {formatujMenu(
                      zakladRiadku(it.quantity, it.unit_price, it.discount_percent) *
                        (1 + it.vat_rate / 100),
                      form.currency,
                    )}
                  </div>
                  <button aria-label={t("Odstrániť")}
                    type="button"
                    onClick={() => setItems(items.filter((_, i) => i !== idx))}
                    className="col-start-6 row-start-1 justify-self-end rounded p-1.5 text-destructive hover:bg-destructive/10 @min-[860px]:col-auto @min-[860px]:row-auto"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
            <div className="mt-4 space-y-1 text-right text-sm">
              {/* Zľava na celú ponuku — rozpočíta sa pomerne medzi sadzby DPH. */}
              <div className="flex items-center justify-end gap-2 pb-1">
                <span className="text-[13px] font-semibold text-foreground">{t("Zľava na ponuku")}</span>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  inputMode="decimal"
                  value={form.discount_value || ""}
                  placeholder="0"
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setForm((f) => ({
                      ...f,
                      discount_value: v,
                      discount_type: v > 0 ? f.discount_type || "percent" : f.discount_type,
                    }));
                  }}
                  className="w-24 rounded-md border border-input bg-background px-2 py-1.5 text-right text-sm tabular-nums"
                />
                <select aria-label={t("Typ zľavy")}
                  value={form.discount_type || "percent"}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, discount_type: e.target.value as TypZlavy }))
                  }
                  className="rounded-md border border-input bg-background px-2 py-1.5 text-sm"
                >
                  <option value="percent">%</option>
                  <option value="amount">{form.currency}</option>
                </select>
              </div>
              {totals.zlava > 0 && (
                <>
                  <div className="text-muted-foreground">
                    {t("Medzisúčet:")} <span className="suma font-medium">{formatujMenu(totals.medzisucet, form.currency)}</span>
                  </div>
                  <div className="text-muted-foreground">
                    {t("Zľava:")} <span className="suma font-medium">−{formatujMenu(totals.zlava, form.currency)}</span>
                  </div>
                </>
              )}
              <div>
                {t("Bez DPH:")}{" "}
                <span className="suma">{formatujMenu(totals.subtotal, form.currency)}</span>
              </div>
              <div>
                {t("DPH:")}{" "}
                <span className="suma">{formatujMenu(totals.vat_total, form.currency)}</span>
              </div>
              <div className="text-lg font-semibold">
                {t("Spolu:")} <span className="suma">{formatujMenu(totals.total, form.currency)}</span>
              </div>
            </div>
          </div>
          <JobPicker
            className="rounded-xl border border-border bg-card p-5"
            value={form.job_id}
            onChange={(v) => setForm((f) => ({ ...f, job_id: v }))}
            customerId={form.customer_id || null}
            label={t("Zákazka (prenesie sa na faktúru pri premene ponuky)")}
          />
          <label className="block rounded-xl border border-border bg-card p-5">
            <span className="text-sm font-medium">{t("Poznámka")}</span>
            <textarea
              rows={3}
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
            />
          </label>
          <label className="flex items-start gap-3 rounded-xl border border-border bg-card p-4">
            <input
              type="checkbox"
              checked={reserveStock}
              onChange={(e) => setReserveStock(e.target.checked)}
              className="mt-0.5 h-4 w-4"
            />
            <span className="text-sm">
              <div className="font-medium">{t("Rezervovať tovar na sklade")}</div>
              <div className="text-xs text-muted-foreground">
                {t("Vytvorí aktívne rezervácie pre napárované položky. Platnosť sa nastaví podľa dátumu „Platnosť do“.")}
              </div>
            </span>
          </label>
          <div className="flex justify-end">
            <button
              type="submit"
              className="rounded-md bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground hover:opacity-90"
            >
              {t("Vytvoriť ponuku")}
            </button>
          </div>
        </form>
        {newCustOpen && (
          <NewCustomerModal
            onClose={() => setNewCustOpen(false)}
            onCreated={(c) => {
              setCustomers((prev) => [...prev, c]);
              setForm((prev) => ({ ...prev, customer_id: c.id }));
              setNewCustOpen(false);
            }}
          />
        )}
      </PageBody>
    </>
  );
}

function In({
  label,
  value,
  onChange,
  type = "text",
  step,
  required,
  className,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
  step?: string;
  required?: boolean;
  className?: string;
}) {
  return (
    <label className={cn("block min-w-0", className)}>
      <span className="text-[13px] font-semibold text-foreground">{label}</span>
      <input
        type={type}
        step={step}
        required={required}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
      />
    </label>
  );
}
