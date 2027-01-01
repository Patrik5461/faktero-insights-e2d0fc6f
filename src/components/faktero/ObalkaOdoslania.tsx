import { useEffect, useMemo, useState } from "react";
import { poDavkach } from "@/lib/faktero/po-davkach";
import { Mail } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useT } from "@/lib/i18n/useT";

export type OdoslanieEmailom = { kedy: string; komu: string; pocet: number; vsetky: { kedy: string; komu: string }[] };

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
      // Po dávkach — pri „Všetky“ na stranu je id stovky až tisíce a dlhá adresa končí chybou 400.
      const data = (
        await poDavkach(kluc.split(","), async (davka) => {
          const { data } = await supabase
            .from("invoice_email_logs")
            .select("invoice_id, sent_at, recipient_email")
            .in("invoice_id", davka)
            .eq("status", "sent")
            .order("sent_at", { ascending: true });
          return data ?? [];
        })
      ).flat();
      if (zrusene) return;
      // Zoradené od najstaršieho — posledný zápis je posledné odoslanie.
      const m = new Map<string, OdoslanieEmailom>();
      for (const r of data ?? []) {
        if (!r.sent_at) continue;
        const pred = m.get(r.invoice_id);
        const vsetky = [...(pred?.vsetky ?? []), { kedy: r.sent_at, komu: r.recipient_email }];
        m.set(r.invoice_id, { kedy: r.sent_at, komu: r.recipient_email, pocet: vsetky.length, vsetky });
      }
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
  const cas = (k: string) => new Date(k).toLocaleString("sk-SK", { dateStyle: "short", timeStyle: "short" });
  const popis = !odoslanie
    ? t("Neodoslaná e-mailom")
    : odoslanie.pocet > 1
      ? t("Odoslaná e-mailom {n}×:", { n: odoslanie.pocet }) +
        "\n" +
        // Najviac 10 posledných — inak by popis zaplnil obrazovku.
        odoslanie.vsetky
          .slice(-10)
          .reverse()
          .map((o) => `• ${cas(o.kedy)} – ${o.komu}`)
          .join("\n") +
        (odoslanie.pocet > 10 ? `\n${t("… a ďalšie ({n})", { n: odoslanie.pocet - 10 })}` : "")
      : t("Odoslaná e-mailom {kedy} na {komu}", { kedy: cas(odoslanie.kedy), komu: odoslanie.komu });
  return (
    <span
      role="img"
      aria-label={popis}
      title={popis}
      data-odoslana-emailom={odoslanie ? "ano" : "nie"}
      className={`relative inline-flex rounded p-1.5 ${odoslanie ? "text-emerald-600 dark:text-emerald-400" : "text-red-600 dark:text-red-400"}`}
    >
      <Mail className="h-4 w-4" />
      {odoslanie && odoslanie.pocet > 1 ? (
        <span className="absolute -right-0.5 -top-0.5 min-w-[1rem] rounded-full bg-emerald-600 px-1 text-center text-[10px] font-semibold leading-4 text-white dark:bg-emerald-500">
          {odoslanie.pocet > 99 ? "99+" : odoslanie.pocet}
        </span>
      ) : null}
    </span>
  );
}
