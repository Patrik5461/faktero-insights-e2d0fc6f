import { useEffect, useMemo, useState } from "react";
import { Mail } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useT } from "@/lib/i18n/useT";

export type OdoslanieEmailom = { kedy: string; komu: string };

/**
 * Posledné úspešné odoslanie faktúry e-mailom pre riadky zoznamu.
 *
 * Číta `invoice_email_logs` (status `sent`), nie `invoices.sent_at` — to sa
 * nastaví aj ručnou zmenou stavu na „Odoslaná“ alebo pri migrácii, hoci žiadny
 * e-mail neodišiel.
 */
export function useOdoslaneEmailom(ids: string[]) {
  const kluc = useMemo(() => [...ids].sort().join(","), [ids]);
  const [mapa, setMapa] = useState<Map<string, OdoslanieEmailom>>(new Map());
  const [nacitane, setNacitane] = useState(false);
  useEffect(() => {
    let zrusene = false;
    if (!kluc) {
      setMapa(new Map());
      setNacitane(true);
      return;
    }
    setNacitane(false);
    void (async () => {
      const { data } = await supabase
        .from("invoice_email_logs")
        .select("invoice_id, sent_at, recipient_email")
        .in("invoice_id", kluc.split(","))
        .eq("status", "sent")
        .order("sent_at", { ascending: true });
      if (zrusene) return;
      const m = new Map<string, OdoslanieEmailom>();
      for (const r of data ?? []) if (r.sent_at) m.set(r.invoice_id, { kedy: r.sent_at, komu: r.recipient_email });
      setMapa(m);
      setNacitane(true);
    })();
    return () => {
      zrusene = true;
    };
  }, [kluc]);
  return { mapa, nacitane };
}

/** Zelená obálka = odoslaná e-mailom, červená = ešte nie. Koncept a stornovaná bez obálky. */
export function ObalkaOdoslania({
  odoslanie,
  nacitane,
  stav,
}: {
  odoslanie: OdoslanieEmailom | undefined;
  nacitane: boolean;
  stav?: string | null;
}) {
  const { t } = useT();
  if (stav === "draft" || stav === "cancelled") return <span className="inline-block w-7" aria-hidden />;
  if (!nacitane) return <span className="inline-block w-7" aria-hidden />;
  const popis = odoslanie
    ? t("Odoslaná e-mailom {kedy} na {komu}", {
        kedy: new Date(odoslanie.kedy).toLocaleString("sk-SK", { dateStyle: "short", timeStyle: "short" }),
        komu: odoslanie.komu,
      })
    : t("Neodoslaná e-mailom");
  return (
    <span
      role="img"
      aria-label={popis}
      title={popis}
      data-odoslana-emailom={odoslanie ? "ano" : "nie"}
      className={`inline-flex rounded p-1.5 ${odoslanie ? "text-emerald-600 dark:text-emerald-400" : "text-red-600 dark:text-red-400"}`}
    >
      <Mail className="h-4 w-4" />
    </span>
  );
}
