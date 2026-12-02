import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { retryWebhookDelivery } from "@/lib/faktero/webhook-delivery.functions";
import { StavOdznak } from "@/components/faktero/web/Stav";
import { StavDoruceniaWebhooku, mozeSaPoslatZnova } from "@/components/faktero/StavDoruceniaWebhooku";
import { PageHeader, PageBody } from "@/components/faktero/AppShell";
import { KlikatelnyRiadok } from "@/components/faktero/KlikatelnyRiadok";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { getActiveCompanyId } from "@/lib/faktero/active-company";
import { toast } from "sonner";
import { useZatvorNaEscape } from "@/hooks/useZatvorNaEscape";
import { Plus, Trash2, Copy, RefreshCw } from "lucide-react";
import { potvrd } from "@/lib/potvrdenie";
import { useT } from "@/lib/i18n/useT";
import { Kopirovatelne } from "@/components/faktero/Kopirovat";
import { preloz } from "@/lib/i18n/jazyk";

export const Route = createFileRoute("/_authenticated/webhooky")({
  head: ({ match }) => ({ meta: [{ title: preloz(match.context.jazyk ?? "sk", "Webhooky — Faktero") }] }),
  component: WebhooksPage,
});

const EVENTS = [
  "invoice.created",
  "invoice.sent",
  "invoice.paid",
  "invoice.cancelled",
  "customer.created",
  "bank_transaction.created",
] as const;

function genSecret() {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return (
    "whsec_" +
    Array.from(bytes)
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("")
  );
}

function WebhooksPage() {
  const { t } = useT();
  const [hooks, setHooks] = useState<any[]>([]);
  const [logs, setLogs] = useState<any[]>([]);
  const [editing, setEditing] = useState<any | null>(null);
  const [posielam, setPosielam] = useState<string | null>(null);
  const posliZnova = useServerFn(retryWebhookDelivery);
  useZatvorNaEscape(editing ? () => setEditing(null) : null);

  async function reload() {
    const cid = getActiveCompanyId();
    if (!cid) return;
    const [{ data: h }, { data: l }] = await Promise.all([
      supabase
        .from("webhooks")
        .select("*")
        .eq("company_id", cid)
        .order("created_at", { ascending: false }),
      supabase
        .from("webhook_delivery_logs")
        .select("*")
        .eq("company_id", cid)
        .order("created_at", { ascending: false })
        .limit(20),
    ]);
    setHooks(h ?? []);
    setLogs(l ?? []);
  }
  useEffect(() => {
    reload();
  }, []);

  async function save(w: any) {
    const cid = getActiveCompanyId();
    if (!cid) return;
    if (!w.url?.startsWith("https://")) return toast.error(t("URL musí začínať https://"));
    const payload = {
      company_id: cid,
      url: w.url,
      secret: w.secret || genSecret(),
      events: w.events?.length ? w.events : ["*"],
      active: w.active ?? true,
    };
    const op = w.id
      ? supabase.from("webhooks").update(payload).eq("id", w.id)
      : supabase.from("webhooks").insert(payload);
    const { error } = await op;
    if (error) {
      const { friendlyError } = await import("@/lib/faktero/plan-error");
      return toast.error(friendlyError(error));
    }
    toast.success(t("Uložené"));
    setEditing(null);
    reload();
  }
  async function znova(id: string) {
    setPosielam(id);
    try {
      const r = await posliZnova({ data: { id } });
      if (r.ok) toast.success(t("Doručené ({http})", { http: r.response_status ?? "—" }));
      else toast.error(t("Zlyhalo ({http})", { http: r.response_status ?? "—" }));
    } catch (e: any) {
      toast.error(e?.message ? t(e.message) : t("Chyba pri opakovaní"));
    } finally {
      setPosielam(null);
      reload();
    }
  }
  async function remove(id: string) {
    if (!(await potvrd(t("Zmazať webhook?")))) return;
    const { error } = await supabase.from("webhooks").delete().eq("id", id);
    if (error) return toast.error(error.message);
    reload();
  }

  return (
    <>
      <PageHeader
        title={t("Webhooky")}
        description={t("Koncové body (HTTPS adresy), ktoré zavoláme pri udalostiach.")}
        action={
          <button
            onClick={() =>
              setEditing({ url: "", events: [...EVENTS], active: true, secret: genSecret() })
            }
            className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary-hover"
          >
            <Plus className="h-4 w-4" /> {t("Nový webhook")}
          </button>
        }
      />
      <PageBody>
        <div className="space-y-6">
          <div className="overflow-x-auto rounded-xl border border-border bg-card">
            <table className="w-full text-sm">
              <thead className="bg-muted/40 text-left text-xs font-semibold text-muted-foreground">
                <tr>
                  <th className="p-3">URL</th>
                  <th className="p-3">{t("Udalosti")}</th>
                  <th className="p-3">{t("Aktívny")}</th>
                  <th className="p-3 text-right">{t("Akcie")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {hooks.length === 0 && (
                  <tr>
                    <td colSpan={4} className="p-6 text-center text-muted-foreground">
                      {t("Žiadne webhooky.")}
                    </td>
                  </tr>
                )}
                {hooks.map((w) => (
                  <KlikatelnyRiadok key={w.id} naKlik={() => setEditing(w)}>
                    <td className="max-w-[360px] break-all p-3 font-mono text-xs">
                      <Kopirovatelne hodnota={w.url} popis="URL" />
                    </td>
                    <td className="p-3 text-xs">{(w.events ?? []).join(", ")}</td>
                    <td className="p-3">
                      <StavOdznak ton={w.active ? "uspech" : "neutralny"} maly>
                        {w.active ? t("áno") : t("nie")}
                      </StavOdznak>
                    </td>
                    <td className="whitespace-nowrap p-3 text-right">
                      <button
                        onClick={() => setEditing(w)}
                        className="mr-2 rounded-md border border-input px-2.5 py-1 text-xs font-semibold hover:bg-accent"
                      >
                        {t("Upraviť")}
                      </button>
                      <button
                        onClick={() => remove(w.id)}
                        aria-label={t("Zmazať")}
                        className="rounded-md p-1 align-middle text-destructive hover:bg-destructive/10"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </td>
                  </KlikatelnyRiadok>
                ))}
              </tbody>
            </table>
          </div>

          <div>
            <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="text-base font-semibold">{t("Posledné doručenia")}</h3>
              <Link to="/webhooky-logy" className="text-sm font-medium text-primary hover:text-primary-hover hover:underline">
                {t("Celá história doručení")}
              </Link>
            </div>
            <p className="mb-3 max-w-[75ch] text-xs text-muted-foreground">
              {t(
                "Neúspešné doručenie skúšame znova po 1 min, 5 min, 30 min, 2 h, 6 h, 12 h a 24 h. Potom ho vzdáme a upozorníme vás v zvončeku. Každé doručenie nesie hlavičku Idempotency-Key — pri opakovaní je rovnaká.",
              )}
            </p>
            <div className="overflow-x-auto rounded-xl border border-border bg-card">
              <table className="w-full text-sm" data-testid="webhook-historia">
                <thead className="bg-muted/40 text-left text-xs font-semibold text-muted-foreground">
                  <tr>
                    <th className="p-3">{t("Čas")}</th>
                    <th className="p-3">{t("Udalosť")}</th>
                    <th className="p-3">{t("Stav")}</th>
                    <th className="p-3">HTTP</th>
                    <th className="p-3">{t("Pokusy")}</th>
                    <th className="p-3">{t("Ďalší pokus")}</th>
                    <th className="p-3 text-right">{t("Akcie")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {logs.length === 0 && (
                    <tr>
                      <td colSpan={7} className="p-6 text-center text-muted-foreground">
                        {t("Žiadne doručenia.")}
                      </td>
                    </tr>
                  )}
                  {logs.map((l) => (
                    <tr key={l.id} data-dorucenie={l.id}>
                      <td className="whitespace-nowrap p-3 text-xs tabular-nums">
                        {new Date(l.created_at).toLocaleString("sk-SK")}
                      </td>
                      <td className="p-3 font-mono text-xs">
                        <Kopirovatelne hodnota={l.event_type} popis={t("Udalosť")} />
                      </td>
                      <td className="p-3">
                        <StavDoruceniaWebhooku status={l.status} />
                        {l.error_message && l.status !== "success" && (
                          <div
                            className="mt-1 max-w-[260px] truncate text-xs text-muted-foreground"
                            title={l.error_message}
                          >
                            {l.error_message}
                          </div>
                        )}
                      </td>
                      <td className="p-3 tabular-nums">{l.response_status ?? "—"}</td>
                      <td className="p-3 tabular-nums">{l.attempt_count}</td>
                      <td className="whitespace-nowrap p-3 text-xs tabular-nums">
                        {l.status === "retrying" && l.next_attempt_at
                          ? new Date(l.next_attempt_at).toLocaleString("sk-SK")
                          : "—"}
                      </td>
                      <td className="p-3 text-right">
                        {mozeSaPoslatZnova(l.status) && (
                          <button
                            onClick={() => znova(l.id)}
                            disabled={posielam === l.id}
                            className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-input px-2.5 py-1 text-xs font-semibold hover:bg-accent disabled:opacity-50"
                          >
                            <RefreshCw
                              className={`h-3.5 w-3.5 ${posielam === l.id ? "animate-spin" : ""}`}
                            />
                            {t("Poslať znova")}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {editing && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--w-prekrytie)] p-4 backdrop-blur-[2px]"
            onClick={() => setEditing(null)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Webhook"
              className="w-full max-w-lg space-y-4 rounded-2xl border border-border bg-card p-6 shadow-2xl max-h-[calc(100dvh-2rem)] overflow-y-auto"
              onClick={(e) => e.stopPropagation()}
            >
              <h3 className="text-lg font-semibold">
                {editing.id ? t("Upraviť webhook") : t("Nový webhook")}
              </h3>
              <label className="block text-sm">
                <span className="font-semibold">URL</span>
                <input
                  value={editing.url}
                  onChange={(e) => setEditing({ ...editing, url: e.target.value })}
                  placeholder="https://..."
                  className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                />
              </label>
              <div className="text-sm">
                <span className="font-semibold">{t("Udalosti")}</span>
                <div className="mt-1.5 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                  {EVENTS.map((ev) => {
                    const checked = editing.events?.includes(ev) || editing.events?.includes("*");
                    return (
                      <label key={ev} className="flex items-center gap-2 text-xs">
                        <input
                          type="checkbox"
                          checked={!!checked}
                          onChange={(e) => {
                            const set = new Set<string>(
                              (editing.events ?? []).filter((x: string) => x !== "*"),
                            );
                            if (e.target.checked) set.add(ev);
                            else set.delete(ev);
                            setEditing({ ...editing, events: Array.from(set) });
                          }}
                        />
                        <span className="font-mono">{ev}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={editing.active ?? true}
                  onChange={(e) => setEditing({ ...editing, active: e.target.checked })}
                />{" "}
                {t("Aktívny")}
              </label>
              <div>
                <span className="text-sm font-semibold">{t("Podpisový tajný kľúč")}</span>
                <div className="mt-1 flex gap-2">
                  <input
                    readOnly
                    value={editing.secret ?? ""}
                    className="min-w-0 flex-1 rounded-md border border-input bg-muted px-3 py-2 font-mono text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(editing.secret ?? "");
                      toast.success(t("Skopírované"));
                    }}
                    aria-label={t("Kopírovať")}
                    className="rounded-md border border-input px-2.5 hover:bg-accent"
                  >
                    <Copy className="h-4 w-4" />
                  </button>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  {t("Hlavička")}{" "}
                  <Kopirovatelne hodnota="X-Faktero-Signature" popis={t("Hlavička")} className="align-middle">
                    <code>X-Faktero-Signature</code>
                  </Kopirovatelne>{" "}
                  = HMAC-SHA256(secret, body).
                </p>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  onClick={() => setEditing(null)}
                  className="rounded-md border border-input px-4 py-2 text-sm font-semibold hover:bg-accent"
                >
                  {t("Zrušiť")}
                </button>
                <button
                  onClick={() => save(editing)}
                  className="rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary-hover"
                >
                  {t("Uložiť")}
                </button>
              </div>
            </div>
          </div>
        )}
      </PageBody>
    </>
  );
}
