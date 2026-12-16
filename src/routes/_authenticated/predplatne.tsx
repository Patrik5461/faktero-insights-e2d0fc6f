import { createFileRoute, Link } from "@tanstack/react-router";
import { nahlasZaplatenePlatby } from "@/lib/faktero/track";
import { useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { toast } from "sonner";
import {
  Check,
  CreditCard,
  Crown,
  ShieldCheck,
  Zap,
  Loader2,
  Info,
  FileText,
  Car,
} from "lucide-react";
import { getActiveCompanyId, fetchMyCompanies } from "@/lib/faktero/active-company";
import {
  listPlans,
  getMyBilling,
  getPaymentHistory,
  createCheckout,
  cancelSubscription,
  reactivateSubscription,
  syncMyLatestPayment,
} from "@/lib/faktero/billing.functions";
import { plDni } from "@/lib/faktero/plan-enforcement";
import { sumaSDph } from "@/lib/faktero/predplatne-cena";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { getActiveProduct } from "@/lib/faktero/active-product";
import { potvrd } from "@/lib/potvrdenie";
import { mozePrenesenieDph, vetaObnovy } from "@/lib/faktero/predplatne-cena";
import { formatujMenu } from "@/lib/faktero/mena";
import { preloz, type Jazyk, lokalJazyka } from "@/lib/i18n/jazyk";
import { useT } from "@/lib/i18n/useT";
import { PageHeader, PageBody } from "@/components/faktero/AppShell";
import { StavOdznak, triedaStavu } from "@/components/faktero/web/Stav";
import { NacitavanieStav } from "@/components/faktero/web/StavyObsahu";
import { jeAdminRola } from "@/lib/faktero/opravnenia";

type ProductMode = "invoicing" | "logbook" | "both";
type ProductTab = "invoicing" | "logbook";

const LOGBOOK_PLANS = [
  {
    slug: "logbook_mini",
    name: "Kniha jázd Mini",
    price: "5 €",
    tagline: "Pre živnostníkov s jedným či dvoma vozidlami.",
    features: [
      "Do 2 vozidiel",
      "Manuálne aj GPS jazdy",
      "Mesačné prehľady a exporty",
      "PDF kniha jázd",
      "E-mail podpora",
    ],
    featured: false,
  },
  {
    slug: "logbook_pro",
    name: "Kniha jázd Pro",
    price: "9 €",
    tagline: "Pre firmy s flotilou a GPS integráciami.",
    features: [
      "Neobmedzene vozidiel",
      "Commander GPS integrácia",
      "Tesla Fleet API",
      "Automatické importy jázd",
      "Pokročilé reporty",
      "Prioritná podpora",
    ],
    featured: true,
  },
];

export const Route = createFileRoute("/_authenticated/predplatne")({
  head: ({ match }) => ({
    meta: [{ title: preloz(match.context.jazyk ?? "sk", "Predplatné — Faktero") }],
  }),
  /** `?plan=` nesie voľbu z objednávkovej stránky — zvýrazníme ten plán. */
  validateSearch: (s: Record<string, unknown>): { plan?: string } => ({
    plan: typeof s.plan === "string" && s.plan ? s.plan : undefined,
  }),
  errorComponent: ChybaPredplatneho,
  notFoundComponent: NenajdenePredplatne,
  component: PredplatnePage,
});

function fmtEur(cents: number | null | undefined) {
  if (cents == null) return "—";
  return formatujMenu(cents / 100, "EUR");
}
function ChybaPredplatneho({ error }: { error: unknown }) {
  const { t } = useT();
  return (
    <div className="p-6 text-sm text-destructive">
      {t("Chyba: {sprava}", { sprava: error instanceof Error ? error.message : String(error) })}
    </div>
  );
}

function NenajdenePredplatne() {
  const { t } = useT();
  return <div className="p-6 text-sm">{t("Nenájdené")}</div>;
}

function fmtDate(s: string | null | undefined, jazyk: Jazyk = "sk") {
  if (!s) return "—";
  try {
    return new Date(s).toLocaleDateString(lokalJazyka(jazyk));
  } catch {
    return "—";
  }
}

const STATUS_LABEL: Record<string, string> = {
  trialing: "Skúšobná verzia",
  active: "Aktívne",
  past_due: "Po splatnosti",
  cancelled: "Zrušené",
  expired: "Neaktívne",
};

function PredplatnePage() {
  const { t, jazyk } = useT();
  const fetchBilling = useServerFn(getMyBilling);
  const fetchPlans = useServerFn(listPlans);
  const fetchHistory = useServerFn(getPaymentHistory);
  const checkoutFn = useServerFn(createCheckout);
  const cancelFn = useServerFn(cancelSubscription);
  const reactivateFn = useServerFn(reactivateSubscription);
  const syncFn = useServerFn(syncMyLatestPayment);
  const queryClient = useQueryClient();

  const [companyId, setCompanyId] = useState<string | null>(null);
  /** Návrat z GoPay — čaká sa na potvrdenie platby kvôli konverzii `purchase`. */
  const [cakamNaPlatbu, setCakamNaPlatbu] = useState(false);
  const [billing, setBilling] = useState<any>(null);
  /** Platiteľ DPH z iného štátu EÚ — predplatné bez DPH s prenesením (overí sa vo VIES pri platbe). */
  const [bezDph, setBezDph] = useState(false);
  const [plans, setPlans] = useState<any[]>([]);
  const [history, setHistory] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [busySlug, setBusySlug] = useState<string | null>(null);
  const [productMode, setProductMode] = useState<ProductMode>("invoicing");
  const [tab, setTab] = useState<ProductTab>(() => getActiveProduct() ?? "invoicing");

  useEffect(() => {
    // Detect ?payment=return
    const params = new URLSearchParams(window.location.search);
    const p = params.get("payment");
    if (p === "return") {
      toast.info(t("Spracúvame výsledok platby. Stav sa aktualizuje po potvrdení z GoPay."));
      window.history.replaceState({}, "", window.location.pathname);
      setCakamNaPlatbu(true);
    }
  }, []);

  /*
    Konverzia „Objednávka predplatného“: po návrate z GoPay sa histórie platieb
    pýtame niekoľkokrát (potvrdenie z brány príde s oneskorením) a `purchase`
    sa pošle len za platbu, ktorá je naozaj PAID. Zrušená platba sa vracia na
    tú istú adresu, preto nestačí samotný návrat.
  */
  useEffect(() => {
    if (!cakamNaPlatbu || !companyId) return;
    let pokus = 0;
    let zrusene = false;
    const over = async () => {
      if (zrusene) return;
      try {
        const h = (await fetchHistory({ data: { companyId } })) as any[];
        if (nahlasZaplatenePlatby(h) > 0) {
          setHistory(h);
          return setCakamNaPlatbu(false);
        }
      } catch {
        /* skúsi sa znova */
      }
      if (++pokus < 12) setTimeout(over, 5000);
      else setCakamNaPlatbu(false);
    };
    void over();
    return () => {
      zrusene = true;
    };
  }, [cakamNaPlatbu, companyId, fetchHistory]);

  // Príchod z objednávky s vybraným plánom. Kartu zvýrazníme a zrolujeme na ňu;
  // platbu nespúšťame sami, potvrdiť ju musí používateľ kliknutím.
  const { plan: wantedPlan } = Route.useSearch();
  useEffect(() => {
    if (!wantedPlan) return;
    const el = document.getElementById(`plan-${wantedPlan}`);
    el?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [wantedPlan]);

  // Load user's product_mode from profile
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data } = await supabase.auth.getUser();
      if (!data.user || cancelled) return;
      const { data: p } = await supabase
        .from("profiles")
        .select("product_mode")
        .eq("id", data.user.id)
        .maybeSingle();
      if (cancelled) return;
      const mode = (p?.product_mode ?? "invoicing") as ProductMode;
      setProductMode(mode);
      // If user only has logbook access, default tab to logbook
      if (mode === "logbook") setTab("logbook");
      else if (mode === "invoicing") setTab("invoicing");
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        let cid = getActiveCompanyId();
        if (!cid) {
          const list = await fetchMyCompanies();
          cid = list[0]?.id ?? null;
        }
        if (!cid) {
          if (!cancelled) setLoading(false);
          return;
        }
        const [b, p, h, f] = await Promise.all([
          fetchBilling({ data: { companyId: cid } }),
          fetchPlans(),
          fetchHistory({ data: { companyId: cid } }),
          supabase.from("companies").select("ic_dph").eq("id", cid).maybeSingle(),
        ]);
        if (!cancelled) {
          setBezDph(mozePrenesenieDph(f.data));
          setCompanyId(cid);
          setBilling(b);
          setPlans(p as any[]);
          setHistory(h as any[]);
        }
      } catch (e: any) {
        toast.error(e?.message ?? t("Nepodarilo sa načítať predplatné"));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [fetchBilling, fetchPlans, fetchHistory]);

  async function refresh() {
    if (!companyId) return;
    const [b, h] = await Promise.all([
      fetchBilling({ data: { companyId } }),
      fetchHistory({ data: { companyId } }),
    ]);
    setBilling(b);
    setHistory(h as any[]);
  }

  async function selectPlan(slug: string) {
    if (!companyId) return;
    if (slug === "enterprise") {
      window.location.href = "mailto:obchod@faktero.sk?subject=Záujem o Enterprise plán";
      return;
    }
    setBusySlug(slug);
    try {
      const res = await checkoutFn({ data: { companyId, planSlug: slug as any } });
      window.location.href = (res as any).gw_url;
    } catch (e: any) {
      toast.error(e?.message ?? t("Nepodarilo sa spustiť platbu"));
    } finally {
      setBusySlug(null);
    }
  }

  async function doCancel() {
    if (!companyId) return;
    if (!(await potvrd(t("Naozaj zrušiť predplatné na konci aktuálneho obdobia?")))) return;
    try {
      await cancelFn({ data: { companyId } });
      toast.success(t("Predplatné bude zrušené na konci obdobia"));
      await refresh();
    } catch (e: any) {
      toast.error(e?.message ?? t("Chyba"));
    }
  }
  async function doReactivate() {
    if (!companyId) return;
    try {
      await reactivateFn({ data: { companyId } });
      toast.success(t("Predplatné obnovené"));
      await refresh();
    } catch (e: any) {
      toast.error(e?.message ?? t("Chyba"));
    }
  }
  const [syncing, setSyncing] = useState(false);
  async function doSync() {
    if (!companyId) return;
    setSyncing(true);
    try {
      const r: any = await syncFn({ data: { companyId } });
      if (r?.reason === "no_payment") toast.info(t("Žiadna platba na synchronizáciu."));
      else if (r?.reason === "missing_payment_id")
        toast.error(r.error ?? t("Posledná platba nemá GoPay ID."));
      else toast.success(t("Stav platby: {stav}", { stav: r?.state ?? "—" }));
      await refresh();
      queryClient.invalidateQueries({ queryKey: ["plan-gate-billing"] });
    } catch (e: any) {
      toast.error(e?.message ?? t("Synchronizácia zlyhala"));
    } finally {
      setSyncing(false);
    }
  }

  const planUsageInvoices = useMemo(() => {
    const used = billing?.usage?.invoices_this_month ?? 0;
    const limit = billing?.plan?.invoice_limit;
    if (limit == null) return { used, limit: null, pct: 0 };
    return { used, limit, pct: Math.min(100, Math.round((used / limit) * 100)) };
  }, [billing]);

  const planUsageUsers = useMemo(() => {
    const used = billing?.usage?.users_count ?? 0;
    const limit = billing?.plan?.user_limit;
    if (limit == null) return { used, limit: null, pct: 0 };
    return { used, limit, pct: Math.min(100, Math.round((used / limit) * 100)) };
  }, [billing]);

  if (loading) {
    return (
      <>
        <PageHeader
          title={t("Predplatné")}
          description={t("Spravujte plán a fakturáciu vašej firmy.")}
        />
        <PageBody>
          <NacitavanieStav className="min-h-[50vh]" />
        </PageBody>
      </>
    );
  }

  const plan = billing?.plan;
  const isAdminLike = jeAdminRola(billing?.role);

  return (
    <>
      {/* Redizajn: rovnaká hlavička ako ostatné stránky nastavení. Odkaz
          „Manuál“ (/pomoc/predplatne, nové okno) pridáva `PageHeader` sám
          podľa mapy MANUALY — predtým ho tu dopĺňala vlastná hlavička. */}
      <PageHeader
        title={t("Predplatné")}
        description={t("Spravujte plán a fakturáciu vašej firmy.")}
      />
      <PageBody>
        <div className="max-w-6xl space-y-6">
          {/* Current plan card */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-4 space-y-0">
              <div>
                <CardTitle className="text-base">{t("Aktuálny plán")}</CardTitle>
                {/* `div`, nie `p` — S-23 (hydratácia). */}
                <div className="mt-1 text-sm text-muted-foreground">
                  {plan?.plan_name ?? "—"} ·{" "}
                  <StavOdznak ton={plan?.is_active ? "uspech" : "chyba"} className="ml-1">
                    {t(STATUS_LABEL[plan?.status ?? ""] ?? plan?.status ?? "—")}
                  </StavOdznak>
                </div>
              </div>
              <div className="text-right">
                <div className="suma text-2xl font-bold">
                  {plan?.plan_slug === "enterprise"
                    ? "—"
                    : fmtEur(planPriceFromSlug(plans, plan?.plan_slug))}
                </div>
                <div className="text-xs text-muted-foreground">{t("/ mesiac")}</div>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              {plan?.is_trialing && plan.trial_days_left != null && (
                <div className="rounded-lg border border-primary/30 bg-primary/10 p-3 text-sm">
                  <strong>{t("Skúšobná verzia končí")}</strong>{" "}
                  {t(
                    plDni(plan.trial_days_left) === "deň"
                      ? "o {n} deň"
                      : plDni(plan.trial_days_left) === "dni"
                        ? "o {n} dni"
                        : "o {n} dní",
                    { n: plan.trial_days_left },
                  )}{" "}
                  · {fmtDate(plan.trial_ends_at, jazyk)}
                </div>
              )}
              {!plan?.is_active && (
                <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
                  {t(
                    "Predplatné firmy skončilo — doklady môžete ďalej vystavovať, upravovať a sťahovať, ale odoslať ich pôjde až po obnovení predplatného.",
                  )}
                </div>
              )}

              {plan?.is_active && (
                /*
              Konkrétny dátum a suma, nie len veta o tom, že sa niečo obnovuje.
              Podmienky sľubujú upozornenie 7 dní vopred; kto sem príde skôr,
              má to vidieť rovno tu.
            */
                <div className="flex items-start gap-3 rounded-lg border border-border bg-muted/50 p-3 text-sm text-foreground">
                  <Info className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                  <div className="space-y-1">
                    {vetaObnovy(plan) === "zdarma" ? (
                      /* Pridelený plán sa neúčtuje — veta o mesačnej obnove by tu
                     len strašila. */
                      <p>
                        {t("Tento plán máte pridelený")} <strong>{t("zadarmo a natrvalo")}</strong>.{" "}
                        {t("Nič sa neúčtuje a nič netreba obnovovať.")}
                      </p>
                    ) : vetaObnovy(plan) === "zrusene" ? (
                      <p>
                        {t("Predplatné je zrušené k")}{" "}
                        <strong>
                          {fmtDate(plan.current_period_end ?? plan.next_billing_at, jazyk)}
                        </strong>
                        . {t("Do toho dňa funguje všetko ako doteraz a nič sa už nestrhne.")}
                      </p>
                    ) : vetaObnovy(plan) === "karta" ? (
                      <p>
                        {t("Najbližšia platba")}{" "}
                        <strong>{fmtDate(plan.next_billing_at, jazyk)}</strong> —{" "}
                        <strong>{fmtEurSDph(planPriceFromSlug(plans, plan?.plan_slug))}</strong>{" "}
                        {t(
                          "s DPH z uloženej karty cez GoPay. Upozornenie pošleme 7 dní vopred, zrušiť môžete kedykoľvek.",
                        )}
                      </p>
                    ) : vetaObnovy(plan) === "skusobna" ? (
                      /* Skúšobná verzia bez karty: nič sa nestrhne a tlačidlo
                     „Zrušiť predplatné“ sa tu ani neukazuje — veta o mesačnej
                     obnove by sľubovala niečo, čo neexistuje. */
                      <p>
                        {t(
                          "Skúšobná verzia je zadarmo a karta nie je uložená, takže sa nič samo nestrhne. Ak chcete pokračovať aj po jej skončení, aktivujte plán nižšie.",
                        )}
                      </p>
                    ) : (
                      <p>
                        {t(
                          "Predplatné sa obnovuje každý mesiac. Platba je spracovaná cez GoPay (Visa/Mastercard). Zrušiť môžete kedykoľvek kliknutím na „Zrušiť predplatné“.",
                        )}
                      </p>
                    )}
                    {(plan.renewal_attempts ?? 0) > 0 && (
                      <p className="text-destructive">
                        {t(
                          "Posledné strhnutie neprešlo ({n}.\u00a0pokus). Skúsime to znovu zajtra — ak kartu medzitým vymeníte, zaplatiť sa dá aj hneď nižšie.",
                          { n: plan.renewal_attempts },
                        )}
                      </p>
                    )}
                  </div>
                </div>
              )}

              <div className="grid gap-4 sm:grid-cols-2">
                <UsageRow
                  label={t("Faktúry tento mesiac")}
                  used={planUsageInvoices.used}
                  limit={planUsageInvoices.limit}
                  pct={planUsageInvoices.pct}
                />
                <UsageRow
                  label={t("Používatelia")}
                  used={planUsageUsers.used}
                  limit={planUsageUsers.limit}
                  pct={planUsageUsers.pct}
                />
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-2 text-xs">
                <FeaturePill enabled={plan?.api_enabled} label="API" />
                <FeaturePill enabled={plan?.webhooks_enabled} label={t("Webhooky")} />
                <FeaturePill enabled={plan?.recurring_enabled} label={t("Opakované faktúry")} />
                <FeaturePill enabled={plan?.efaktura_enabled} label={t("eFaktúra")} />
                <FeaturePill enabled={plan?.bank_matching_enabled} label={t("Bankové párovanie")} />
              </div>

              {isAdminLike && plan?.status === "active" && !plan?.zdarma && (
                <div className="flex flex-wrap gap-2 pt-3">
                  <Button variant="outline" size="sm" onClick={doCancel}>
                    {t("Zrušiť predplatné")}
                  </Button>
                </div>
              )}
              {isAdminLike && plan?.status === "cancelled" && (
                <Button variant="outline" size="sm" onClick={doReactivate}>
                  {t("Obnoviť predplatné")}
                </Button>
              )}
              {isAdminLike && (
                <div className="flex flex-wrap gap-2 pt-3">
                  <Button variant="secondary" size="sm" onClick={doSync} disabled={syncing}>
                    {syncing ? <Loader2 className="mr-1 h-3 w-3 animate-spin" /> : null}
                    {t("Synchronizovať stav platby")}
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Plans grid */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-lg font-semibold">{t("Zmeniť plán")}</h2>
              {productMode === "both" && (
                <div className="inline-flex rounded-lg border border-border bg-muted p-1 text-sm">
                  <button
                    type="button"
                    onClick={() => setTab("invoicing")}
                    className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 transition ${tab === "invoicing" ? "bg-card font-semibold shadow-md" : "text-muted-foreground hover:text-foreground"}`}
                  >
                    <FileText className="h-3.5 w-3.5" /> {t("Fakturačný systém")}
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab("logbook")}
                    className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 transition ${tab === "logbook" ? "bg-card font-semibold shadow-md" : "text-muted-foreground hover:text-foreground"}`}
                  >
                    <Car className="h-3.5 w-3.5" /> {t("Kniha jázd")}
                  </button>
                </div>
              )}
            </div>

            {tab === "invoicing" ? (
              <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
                {plans.map((p) => (
                  <PlanCard
                    key={p.slug}
                    p={p}
                    current={p.slug === plan?.plan_slug}
                    wanted={p.slug === wantedPlan}
                    loading={busySlug === p.slug}
                    disabled={!isAdminLike || busySlug !== null}
                    onSelect={() => selectPlan(p.slug)}
                    bezDph={bezDph}
                  />
                ))}
              </div>
            ) : (
              <LogbookPlans isAdminLike={isAdminLike} />
            )}

            {!isAdminLike && (
              <p className="text-xs text-muted-foreground">
                {t("Plán môže meniť iba majiteľ alebo administrátor firmy.")}
              </p>
            )}
          </section>

          {/* Payment history */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base">{t("História platieb")}</CardTitle>
            </CardHeader>
            <CardContent>
              {history.length === 0 ? (
                <p className="text-sm text-muted-foreground">{t("Zatiaľ žiadne platby.")}</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
                      <tr>
                        <th className="px-3 py-2">{t("Dátum")}</th>
                        <th className="px-3 py-2">{t("Plán")}</th>
                        <th className="px-3 py-2 text-right">{t("Suma")}</th>
                        <th className="px-3 py-2">{t("Stav")}</th>
                        <th className="px-3 py-2">GoPay ID</th>
                      </tr>
                    </thead>
                    <tbody>
                      {history.map((h) => (
                        <tr key={h.id} className="border-t border-border">
                          <td className="whitespace-nowrap px-3 py-2">
                            {fmtDate(h.paid_at ?? h.created_at, jazyk)}
                          </td>
                          <td className="px-3 py-2">{h.plan_slug ?? "—"}</td>
                          <td className="whitespace-nowrap px-3 py-2 text-right">
                            <span className="suma">{fmtEur(h.amount_cents)}</span>
                          </td>
                          <td className="px-3 py-2">
                            <StavOdznak ton={h.status === "PAID" ? "uspech" : "neutralny"}>
                              {h.status}
                            </StavOdznak>
                          </td>
                          <td className="px-3 py-2 font-mono text-xs">{h.provider_payment_id}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>

          <div className="space-y-1.5 rounded-xl border border-border bg-card p-4 text-xs leading-relaxed text-muted-foreground">
            <p>
              <strong className="text-foreground">{t("Ceny a DPH:")}</strong>{" "}
              {t(
                "Uvedené ceny sú bez DPH. Prevádzkovateľ je platca DPH; k cene sa uplatňuje sadzba",
              )}{" "}
              <strong>23 %</strong>{" "}
              {t("(Starter 9 € → 11,07 € s DPH; Premium 19 € → 23,37 € s DPH).")}
            </p>
            {bezDph && (
              <p>
                <strong className="text-foreground">{t("Platiteľ DPH z inej krajiny EÚ:")}</strong>{" "}
                {t(
                  "vaša firma má zahraničné IČ DPH, takže predplatné sa fakturuje bez DPH s prenesením daňovej povinnosti — daň priznáte vy. IČ DPH sa pri platbe overí v registri VIES; ak by nebolo platné, účtuje sa s DPH 23 %.",
                )}
              </p>
            )}
            <p>
              <strong className="text-foreground">{t("Automatické obnovenie:")}</strong>{" "}
              {t(
                "Predplatné sa po skončení obdobia automaticky obnovuje, kým ho nezrušíte. Zrušiť môžete kedykoľvek — prístup ostáva do konca zaplateného obdobia.",
              )}
            </p>
            <p>
              <strong className="text-foreground">{t("Platba:")}</strong>{" "}
              {t(
                "Bezpečne cez GoPay (Visa, Mastercard, 3-D Secure, bankový prevod). Údaje karty spracúva výhradne GoPay.",
              )}
            </p>
            <p>
              {t("Kliknutím na „Aktivovať plán“ potvrdzujete súhlas s")}{" "}
              <a
                href="/pravne/obchodne-podmienky"
                target="_blank"
                rel="noopener"
                className="font-medium text-primary underline hover:text-primary-hover"
              >
                {t("Obchodnými podmienkami")}
              </a>{" "}
              {t("a")}{" "}
              <a
                href="/pravne/gopay-podmienky"
                target="_blank"
                rel="noopener"
                className="font-medium text-primary underline hover:text-primary-hover"
              >
                {t("GoPay podmienkami")}
              </a>
              .
            </p>
          </div>

          <p className="pt-2 text-center text-xs text-muted-foreground">
            {t("Platby spracováva GoPay.")}{" "}
            <Link
              to={"/" as any}
              className="font-medium text-primary underline hover:text-primary-hover"
            >
              {t("Späť na úvod")}
            </Link>
          </p>
        </div>
      </PageBody>
    </>
  );
}

/** Suma, ktorá naozaj odíde z karty — ceny plánov sú bez DPH. */
function fmtEurSDph(centyBezDph: number | null) {
  if (centyBezDph == null) return "—";
  return fmtEur(sumaSDph(centyBezDph));
}

function planPriceFromSlug(plans: any[], slug: string | undefined) {
  return plans.find((p) => p.slug === slug)?.price_monthly_cents ?? null;
}

function UsageRow({
  label,
  used,
  limit,
  pct,
}: {
  label: string;
  used: number;
  limit: number | null;
  pct: number;
}) {
  const { t } = useT();
  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between text-sm">
        <span className="text-muted-foreground">{label}</span>
        <span className="font-semibold tabular-nums">
          {used}
          {limit != null && <span className="text-muted-foreground"> / {limit}</span>}
          {limit == null && <span className="text-muted-foreground"> · {t("neobmedzené")}</span>}
        </span>
      </div>
      {limit != null && <Progress value={pct} className="h-1.5" />}
    </div>
  );
}

function FeaturePill({ enabled, label }: { enabled: boolean | undefined; label: string }) {
  return (
    <span className={enabled ? triedaStavu("uspech") : `${triedaStavu("neutralny")} line-through`}>
      <Check className="h-3 w-3" /> {label}
    </span>
  );
}

function PlanCard({
  p,
  current,
  wanted,
  loading,
  disabled,
  onSelect,
  bezDph = false,
}: {
  p: any;
  /** Platiteľ DPH z iného štátu EÚ — cena bez DPH, prenesenie daňovej povinnosti. */
  bezDph?: boolean;
  current: boolean;
  /** Plán vybraný na objednávkovej stránke — zvýraznený, aby ho bolo hneď vidieť. */
  wanted?: boolean;
  loading: boolean;
  disabled: boolean;
  onSelect: () => void;
}) {
  const { t } = useT();
  const icon =
    p.slug === "premium" ? (
      <Crown className="h-4 w-4" />
    ) : p.slug === "enterprise" ? (
      <ShieldCheck className="h-4 w-4" />
    ) : p.slug === "starter" ? (
      <Zap className="h-4 w-4" />
    ) : (
      <CreditCard className="h-4 w-4" />
    );

  const features: string[] = [];
  if (p.invoice_limit == null) features.push(t("Neobmedzené faktúry"));
  else features.push(t("{n} faktúr / mesiac", { n: p.invoice_limit }));
  if (p.user_limit == null) features.push(t("Neobmedzene používateľov"));
  else
    features.push(
      t(p.user_limit === 1 ? "{n} používateľ" : "{n} používateľia", { n: p.user_limit }),
    );
  if (p.api_enabled) features.push("API");
  if (p.webhooks_enabled) features.push(t("Webhooky"));
  if (p.recurring_enabled) features.push(t("Opakované faktúry"));
  if (p.efaktura_enabled) features.push(t("eFaktúra"));
  if (p.bank_matching_enabled) features.push(t("Bankové párovanie"));
  if (p.priority_support) features.push(t("Prioritná podpora"));

  return (
    <Card
      id={`plan-${p.slug}`}
      className={
        current
          ? "border-primary ring-1 ring-primary/30"
          : wanted
            ? "border-primary ring-2 ring-primary/40"
            : ""
      }
    >
      <CardHeader>
        <div className="flex items-center gap-2 text-sm font-semibold">
          {icon} {p.name}
          {wanted && !current && (
            <span className="ml-auto rounded-sm bg-primary/10 px-1.5 py-0.5 text-[11px] font-semibold text-primary-hover">
              {t("Vami vybraný")}
            </span>
          )}
        </div>
        <div className="pt-2">
          {p.price_monthly_cents == null ? (
            <div className="text-2xl font-semibold">{t("Individuálne")}</div>
          ) : (
            <>
              <span className="suma text-3xl font-bold">{fmtEur(p.price_monthly_cents)}</span>
              <span className="text-sm text-muted-foreground"> {t("/ mes.")}</span>
            </>
          )}
        </div>
        {p.price_monthly_cents != null &&
          (bezDph ? (
            <p className="text-xs text-muted-foreground">
              {t("bez DPH — prenesenie daňovej povinnosti (reverse charge)")}
            </p>
          ) : (
            <p className="text-xs text-muted-foreground">
              {t("s DPH 23 %:")}{" "}
              <span className="suma font-semibold text-foreground">
                {((p.price_monthly_cents * 1.23) / 100).toFixed(2).replace(".", ",")} €
              </span>
            </p>
          ))}
      </CardHeader>
      <CardContent className="space-y-3">
        <ul className="space-y-1.5 text-sm">
          {features.map((f) => (
            <li key={f} className="flex items-start gap-2">
              <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
              <span>{f}</span>
            </li>
          ))}
        </ul>
        <Button
          className="w-full"
          variant={current ? "secondary" : "default"}
          disabled={disabled || current}
          onClick={onSelect}
        >
          {loading ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : current ? (
            t("Aktuálny plán")
          ) : p.slug === "enterprise" ? (
            t("Kontaktovať obchod")
          ) : (
            t("Aktivovať plán")
          )}
        </Button>
      </CardContent>
    </Card>
  );
}

function LogbookPlans({ isAdminLike }: { isAdminLike: boolean }) {
  const { t } = useT();
  return (
    <div className="space-y-4">
      <div className="flex items-start gap-3 rounded-lg border border-warning/30 bg-warning/10 p-3 text-sm">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
        <p>
          {t("Predplatné pre")} <strong>{t("Knihu jázd")}</strong>{" "}
          {t("je zatiaľ dostupné na vyžiadanie. Napíšte nám a aktivujeme vám vybraný plán.")}
        </p>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        {LOGBOOK_PLANS.map((p) => (
          <Card key={p.slug} className={p.featured ? "border-primary ring-1 ring-primary/30" : ""}>
            <CardHeader>
              <div className="flex items-center gap-2 text-sm font-semibold">
                <Car className="h-4 w-4" /> {t(p.name)}
              </div>
              <div className="pt-2">
                <span className="suma text-3xl font-bold">{p.price}</span>
                <span className="text-sm text-muted-foreground"> {t("/ mes.")}</span>
              </div>
              <p className="pt-1 text-xs text-muted-foreground">{t(p.tagline)}</p>
            </CardHeader>
            <CardContent className="space-y-3">
              <ul className="space-y-1.5 text-sm">
                {p.features.map((f) => (
                  <li key={f} className="flex items-start gap-2">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                    <span>{t(f)}</span>
                  </li>
                ))}
              </ul>
              <Button
                asChild
                className="w-full"
                variant={p.featured ? "default" : "secondary"}
                disabled={!isAdminLike}
              >
                <a href={`mailto:info@faktero.sk?subject=Aktivácia plánu ${p.name}`}>
                  {t("Kontaktovať pre aktiváciu")}
                </a>
              </Button>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
