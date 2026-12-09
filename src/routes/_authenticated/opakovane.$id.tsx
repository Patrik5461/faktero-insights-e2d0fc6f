import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useKlikNaRiadok } from "@/hooks/useKlikNaRiadok";
import { cn } from "@/lib/utils";
import { MriezkaDokladu, PoleDokladu, VSTUP_DOKLADU, bunka } from "@/components/faktero/PoleDokladu";
import { preloz } from "@/lib/i18n/jazyk";
import { useT } from "@/lib/i18n/useT";
import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { PageBody } from "@/components/faktero/AppShell";
import {
  DocumentDetailHeader,
  MenuAkcia,
  MenuSkupina,
  PrimarnaAkcia,
  SekundarnaAkcia,
} from "@/components/faktero/DocumentDetailHeader";
import { StavOdznak, type TonStavu } from "@/components/faktero/web/Stav";
import { NacitavanieStav } from "@/components/faktero/web/StavyObsahu";
import { useServerFn } from "@tanstack/react-start";
import { runRecurringNow, toggleRecurring } from "@/lib/faktero/recurring.functions";
import { Play, Save, Power, PowerOff, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { useRezimDph } from "@/lib/faktero/krajina-firmy";
import { zakladnaSadzbaRezimu } from "@/lib/faktero/dph-rezim";
import { MENY, KROK_CENY, formatujCislo, formatujMenu } from "@/lib/faktero/mena";
import { TlacidloKopirovat } from "@/components/faktero/Kopirovat";

import { JAZYKY_DOKLADU, datumNaDoklade, vyberJazykDokladu } from "@/lib/faktero/faktura-jazyk";
import { useJazykFirmyDokladov } from "@/lib/faktero/jazyk-firmy-dokladov";
import { getActiveCompanyId } from "@/lib/faktero/active-company";
import { platnePolozkySablony } from "@/lib/faktero/polozky-sablony";
/** Suma do schránky ako na doklade, bez meny (FAK-677). */
const sumaKopia = (n: unknown) => formatujCislo(n, 2).replace(/[\u00a0\u202f]/g, " ");
export const Route = createFileRoute("/_authenticated/opakovane/$id")({
  head: ({ match }) => ({ meta: [{ title: preloz(match.context.jazyk, "Opakovaná faktúra — Faktero") }] }),
  component: RecurringDetail,
});

/* Tón odznaku šablóny a behu (Stav.tsx nemá mapu pre opakované faktúry). */
const TON_OPAKOVANEJ: Record<"aktivna" | "pozastavena", TonStavu> = {
  aktivna: "uspech",
  pozastavena: "neutralny",
};
const TON_BEHU: Record<string, TonStavu> = { success: "uspech" };

const FREQ_LABEL: Record<string, string> = {
  weekly: "Týždenne",
  monthly: "Mesačne",
  quarterly: "Štvrťročne",
  yearly: "Ročne",
};

type Item = {
  name: string;
  description?: string;
  quantity: number;
  unit: string;
  unit_price: number;
  vat_rate: number;
};

function RecurringDetail() {
  const { t } = useT();
  const klik = useKlikNaRiadok();
  const { id } = Route.useParams();
  const navigate = useNavigate();
  /* Sadzby DPH podľa krajiny registrácie firmy. */
  const rezim = useRezimDph();
  const [rec, setRec] = useState<any>(null);
  // Bez tohto ostala na neexistujúcej šablóne navždy hláška „Načítavam…".
  const [nenajdene, setNenajdene] = useState(false);
  const [items, setItems] = useState<Item[]>([]);
  const [logs, setLogs] = useState<any[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const runFn = useServerFn(runRecurringNow);
  const toggleFn = useServerFn(toggleRecurring);
  /*
    Jazyk vystavených faktúr. Šablóna bez jazyka (staršie) dostane pri
    vystavení jazyk odberateľa, inak firmy — ten sa tu ukáže ako predvolený.
  */
  const jazykFirmy = useJazykFirmyDokladov();
  const [jazykOdberatela, setJazykOdberatela] = useState<string | null>(null);
  useEffect(() => {
    const cust = rec?.customer_id;
    if (!cust) return setJazykOdberatela(null);
    let zrusene = false;
    supabase
      .from("customers")
      .select("invoice_language")
      .eq("id", cust)
      .maybeSingle()
      .then(({ data }) => !zrusene && setJazykOdberatela(data?.invoice_language ?? null));
    return () => {
      zrusene = true;
    };
  }, [rec?.customer_id]);
  const jazykSablony = vyberJazykDokladu({
    rucne: rec?.language,
    odberatel: { invoice_language: jazykOdberatela },
    firma: jazykFirmy.firma,
  });

  async function load() {
    /* Len šablóna aktívnej firmy — inak by sa dala upravovať šablóna inej vlastnej firmy. */
    const cid = getActiveCompanyId();
    if (!cid) return;
    const { data } = await supabase
      .from("recurring_invoices")
      .select("*")
      .eq("id", id)
      .eq("company_id", cid)
      .maybeSingle();
    setNenajdene(!data);
    setRec(data);
    setItems((data?.items as any[]) ?? []);
    const { data: lg } = await (supabase as any)
      .from("recurring_invoice_logs")
      .select("*")
      .eq("recurring_invoice_id", id)
      .order("created_at", { ascending: false })
      .limit(20);
    setLogs(lg ?? []);
  }
  useEffect(() => {
    load();
  }, [id]);

  const totals = useMemo(() => {
    let sub = 0,
      vat = 0;
    for (const it of items) {
      const s = Number(it.quantity) * Number(it.unit_price);
      sub += s;
      vat += s * (Number(it.vat_rate) / 100);
    }
    return {
      subtotal: +sub.toFixed(2),
      vat_total: +vat.toFixed(2),
      total: +(sub + vat).toFixed(2),
    };
  }, [items]);

  function setItem(i: number, patch: Partial<Item>) {
    setItems((arr) => arr.map((it, idx) => (idx === i ? { ...it, ...patch } : it)));
  }

  async function save() {
    // Text nad položkami je povinný ako pri novej šablóne a faktúre.
    if (!String(rec?.intro_note ?? "").trim()) {
      return toast.error(t("Vyplňte text nad položkami — hovorí, čo sa fakturuje."));
    }
    const { riadky, chyba } = platnePolozkySablony(items);
    if (chyba) return toast.error(t(chyba));
    const cid = getActiveCompanyId();
    if (!cid || rec?.company_id !== cid) return toast.error(t("Táto opakovaná faktúra v aktívnej firme neexistuje."));
    setBusy("save");
    try {
      const { error } = await supabase
        .from("recurring_invoices")
        .update({
          name: rec.name,
          frequency: rec.frequency,
          next_run: rec.next_run,
          currency: rec.currency,
          due_days: rec.due_days,
          // Bez ručnej voľby ostáva prázdny — rozhodne odberateľ, inak firma.
          language: rec.language || null,
          notes: rec.notes,
          intro_note: (rec.intro_note ?? "").trim() || null,
          items: riadky as any,
          subtotal: totals.subtotal,
          vat_total: totals.vat_total,
          total: totals.total,
        })
        .eq("id", id)
        .eq("company_id", cid);
      if (error) throw error;
      toast.success(t("Uložené"));
      load();
    } catch (e: any) {
      toast.error(e?.message ?? t("Chyba"));
    } finally {
      setBusy(null);
    }
  }

  async function runNow() {
    setBusy("run");
    try {
      const r: any = await runFn({ data: { id } });
      if (r?.skipped) toast.message(t("Preskočené: {dovod}", { dovod: r.reason }));
      else {
        toast.success(t("Faktúra vytvorená"));
        navigate({ to: "/faktury/$id", params: { id: r.invoice_id } });
      }
    } catch (e: any) {
      toast.error(e?.message ?? t("Chyba"));
    } finally {
      setBusy(null);
    }
  }

  async function toggle() {
    try {
      await toggleFn({ data: { id, active: !rec.active } });
      toast.success(!rec.active ? t("Aktivované") : t("Pozastavené"));
      load();
    } catch (e: any) {
      toast.error(e?.message ?? t("Chyba"));
    }
  }

  if (nenajdene)
    return (
      <PageBody>
        <div className="rounded-xl border border-border bg-card p-8 text-center text-sm">
          <p>{t("Táto opakovaná faktúra v aktívnej firme neexistuje.")}</p>
          <p className="mt-1 text-muted-foreground">
            {t("Ak patrí inej vašej firme, prepnite sa na ňu hore v lište.")}
          </p>
          <Link to="/opakovane" className="mt-4 inline-block text-primary underline">
            {t("Späť na opakované faktúry")}
          </Link>
        </div>
      </PageBody>
    );
  if (!rec)
    return (
      <PageBody>
        <NacitavanieStav />
      </PageBody>
    );

  return (
    <>
      <DocumentDetailHeader
        title={rec.name}
        status={
          <StavOdznak ton={TON_OPAKOVANEJ[rec.active ? "aktivna" : "pozastavena"]}>
            {rec.active ? t("Aktívna") : t("Pozastavená")}
          </StavOdznak>
        }
        meta={t("{frekvencia} · Odberateľ: {odberatel} · Ďalší beh {datum}", { frekvencia: t(FREQ_LABEL[rec.frequency] ?? rec.frequency), odberatel: rec.customer_name ?? "—", datum: datumNaDoklade(rec.next_run) })}
        primaryAction={
          <PrimarnaAkcia onClick={runNow} disabled={!rec.active || busy === "run"}>
            <Play /> {busy === "run" ? t("Spúšťam…") : t("Spustiť teraz")}
          </PrimarnaAkcia>
        }
        secondaryActions={
          <SekundarnaAkcia
            ikona={Save}
            label={busy === "save" ? t("Ukladám…") : t("Uložiť")}
            onClick={save}
            disabled={busy === "save"}
          />
        }
        menuActions={
          <MenuSkupina>
            <MenuAkcia ikona={rec.active ? PowerOff : Power} onClick={toggle}>
              {rec.active ? t("Pozastaviť") : t("Aktivovať")}
            </MenuAkcia>
          </MenuSkupina>
        }
      />
      <PageBody>
        <div className="space-y-6">
          {/* Tie isté polia a mriežka ako na faktúre (PoleDokladu). */}
          <section className="min-w-0 rounded-xl border border-border bg-card p-5">
            <MriezkaDokladu>
              <PoleDokladu label={t("Názov")} htmlFor="nazov-sablony" className={bunka.cela}>
                <input
                  id="nazov-sablony"
                  value={rec.name}
                  onChange={(e) => setRec({ ...rec, name: e.target.value })}
                  className={VSTUP_DOKLADU}
                />
              </PoleDokladu>
              <PoleDokladu label={t("Frekvencia")} htmlFor="frekvencia" className={bunka.polovica}>
                <select
                  id="frekvencia"
                  value={rec.frequency}
                  onChange={(e) => setRec({ ...rec, frequency: e.target.value })}
                  className={VSTUP_DOKLADU}
                >
                  <option value="weekly">{t("Týždenne")}</option>
                  <option value="monthly">{t("Mesačne")}</option>
                  <option value="quarterly">{t("Štvrťročne")}</option>
                  <option value="yearly">{t("Ročne")}</option>
                </select>
              </PoleDokladu>
              <PoleDokladu label={t("Ďalší beh")} htmlFor="dalsi-beh" className={bunka.polovica}>
                <input
                  id="dalsi-beh"
                  type="date"
                  value={rec.next_run}
                  onChange={(e) => setRec({ ...rec, next_run: e.target.value })}
                  className={VSTUP_DOKLADU}
                />
              </PoleDokladu>
              <PoleDokladu label={t("Splatnosť (dni)")} htmlFor="splatnost-dni" className={bunka.polovica}>
                <input
                  id="splatnost-dni"
                  type="number"
                  value={rec.due_days}
                  onChange={(e) => setRec({ ...rec, due_days: Number(e.target.value) })}
                  className={VSTUP_DOKLADU}
                />
              </PoleDokladu>
              <PoleDokladu label={t("Mena")} htmlFor="mena-dokladu" className={bunka.polovica}>
                <select
                  id="mena-dokladu"
                  value={rec.currency}
                  onChange={(e) => setRec({ ...rec, currency: e.target.value })}
                  className={VSTUP_DOKLADU}
                >
                  {MENY.map((m) => (
                    <option key={m.code} value={m.code}>
                      {m.code} {m.symbol} — {t(m.name)}
                    </option>
                  ))}
                </select>
              </PoleDokladu>
              <PoleDokladu label={t("Jazyk dokladu")} htmlFor="jazyk-dokladu" className={bunka.polovica}>
                <select
                  id="jazyk-dokladu"
                  value={jazykSablony}
                  onChange={(e) => setRec({ ...rec, language: e.target.value })}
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

          {/*
            Text nad položkami dostane každá faktúra z tejto šablóny — na
            faktúre je povinný, takže sa musí dať upraviť aj tu.
          */}
          <label className="block rounded-xl border border-border bg-card p-5">
            <span className="text-[13px] font-semibold text-foreground">
              {t("Text nad položkami")} <span className="text-destructive">*</span>
            </span>
            <textarea
              rows={2}
              value={rec.intro_note ?? ""}
              onChange={(e) => setRec({ ...rec, intro_note: e.target.value })}
              placeholder={t("Napríklad: Fakturujeme vám mesačný paušál za správu serverov.")}
              className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
            />
          </label>

          <div className="@container min-w-0 rounded-xl border border-border bg-card p-5">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-base font-semibold">{t("Položky")}</h3>
              <button
                type="button"
                onClick={() =>
                  setItems([
                    ...items,
                    {
                      name: "",
                      quantity: 1,
                      unit: "ks",
                      unit_price: 0,
                      vat_rate: zakladnaSadzbaRezimu(rezim),
                    },
                  ])
                }
                className="inline-flex items-center gap-1 rounded-md border border-input px-3 py-1.5 text-sm hover:bg-secondary"
              >
                <Plus className="h-3.5 w-3.5" /> {t("Pridať")}
              </button>
            </div>
            <div className="space-y-3">
              {items.length === 0 && (
                <div className="rounded-md border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
                  {t("Žiadne položky.")}
                </div>
              )}
              {items.map((it, idx) => (
                <div
                  key={idx}
                  className="grid grid-cols-6 items-end gap-2 rounded-md border border-border p-3 @min-[860px]:grid-cols-[2fr_80px_80px_100px_80px_120px_auto]"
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
                  <In
                    className="col-span-2 @min-[860px]:col-span-1"
                    label={t("Cena")}
                    type="number"
                    step={KROK_CENY}
                    value={String(it.unit_price)}
                    onChange={(v) => setItem(idx, { unit_price: Number(v) })}
                  />
                  <In
                    className="col-span-3 @min-[860px]:col-span-1"
                    label={t("DPH %")}
                    type="number"
                    value={String(it.vat_rate)}
                    onChange={(v) => setItem(idx, { vat_rate: Number(v) })}
                  />
                  <div className="suma col-span-3 min-w-0 pb-2 text-right text-sm @min-[860px]:col-span-1 @min-[860px]:pb-0">
                    {formatujMenu(
                      it.quantity * it.unit_price * (1 + it.vat_rate / 100),
                      rec.currency,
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
            {/* Súčty zarovnané vpravo — ikona kopírovania je vľavo od popisu, nech sumy ostanú pod sebou (FAK-677). */}
            <div className="mt-4 space-y-1 text-right text-sm">
              <div className="group/kop flex items-center justify-end">
                <TlacidloKopirovat hodnota={sumaKopia(totals.subtotal)} popis={t("Bez DPH")} className="ml-0 mr-1" />
                {t("Bez DPH:")}{"\u00a0"}
                <span className="suma">{formatujMenu(totals.subtotal, rec.currency)}</span>
              </div>
              <div className="group/kop flex items-center justify-end">
                <TlacidloKopirovat hodnota={sumaKopia(totals.vat_total)} popis={t("DPH")} className="ml-0 mr-1" />
                {t("DPH:")}{"\u00a0"}
                <span className="suma">{formatujMenu(totals.vat_total, rec.currency)}</span>
              </div>
              <div className="group/kop flex items-center justify-end text-lg font-semibold">
                <TlacidloKopirovat hodnota={sumaKopia(totals.total)} popis={t("Spolu")} className="ml-0 mr-1" />
                {t("Spolu:")}{"\u00a0"}
                <span className="suma">{formatujMenu(totals.total, rec.currency)}</span>
              </div>
            </div>
          </div>

          {rec.last_invoice_id && (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card p-5 text-sm">
              <span className="min-w-0">
                {t("Posledná vygenerovaná faktúra:")}{" "}
                {rec.last_run_at ? new Date(rec.last_run_at).toLocaleString("sk-SK") : "—"}
              </span>
              <Link
                to="/faktury/$id"
                params={{ id: rec.last_invoice_id }}
                className="shrink-0 whitespace-nowrap text-primary hover:underline"
              >
                {/* Šípka za textom preč; kľúč prekladu ostáva rovnaký. */}
                {t("Otvoriť →").replace(/\s*→$/, "")}
              </Link>
            </div>
          )}

          <div className="rounded-xl border border-border bg-card p-5">
            <h3 className="mb-3 text-base font-semibold">{t("História behov")}</h3>
            {logs.length === 0 ? (
              <div className="rounded-md border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
                {t("Zatiaľ žiadne behy.")}
              </div>
            ) : (
              <div className="divide-y divide-border text-sm">
                {logs.map((l) => {
                  // Beh bez faktúry (chyba) nemá kam viesť.
                  const p = klik(
                    l.invoice_id ? { to: "/faktury/$id", params: { id: l.invoice_id } } : null,
                    { klavesnica: false },
                  );
                  return (
                  <div key={l.id} {...p} className={cn("flex items-center justify-between gap-3 py-2", p.className)}>
                    <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
                      <StavOdznak ton={TON_BEHU[l.status] ?? "chyba"}>
                        {l.status === "success" ? t("Úspech") : t("Chyba")}
                      </StavOdznak>
                      <span className="text-muted-foreground">
                        {l.run_type === "manual" ? t("Manuálny") : t("Automatický")}
                      </span>
                      <span className="whitespace-nowrap text-muted-foreground tabular-nums">
                        {new Date(l.created_at).toLocaleString("sk-SK")}
                      </span>
                      {l.error_message && (
                        <span className="min-w-0 break-words text-destructive">{l.error_message}</span>
                      )}
                    </div>
                    {l.invoice_id && (
                      <Link
                        to="/faktury/$id"
                        params={{ id: l.invoice_id }}
                        className="shrink-0 whitespace-nowrap text-primary hover:underline"
                      >
                        {t("Faktúra →").replace(/\s*→$/, "")}
                      </Link>
                    )}
                  </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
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
  className,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
  step?: string;
  className?: string;
}) {
  return (
    <label className={cn("block min-w-0", className)}>
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
      <input
        type={type}
        step={step}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
      />
    </label>
  );
}
