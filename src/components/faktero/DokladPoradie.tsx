import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useT } from "@/lib/i18n/useT";
import {
  nacitajPoradieZoznamu,
  susediaVPoradi,
  type AgendaPoradia,
} from "@/lib/faktero/poradie-zoznamu";

type Tabulka = "purchase_invoices" | "expense_documents" | "invoices";

const AGENDA: Record<Tabulka, AgendaPoradia> = {
  invoices: "faktury",
  purchase_invoices: "prijate",
  expense_documents: "doklady",
};

/**
 * Predošlý / ďalší doklad — šípky ‹ › v hlavičke detailu (ako v Nespracovaných).
 *
 * Poradie je poradie zoznamu, z ktorého sa detail otvoril (filtre, hľadanie,
 * zoradenie, všetky strany — `poradie-zoznamu.ts`). Doklad, ktorý v ňom nie je
 * (otvorený odinakiaľ), ide podľa poradia uloženia v tej istej agende a firme
 * (zoznam je od najnovšieho — „predošlý" je ten nad ním, novší). Bločky len
 * spracované, prijaté len doklady toho istého typu, zmazané nikdy.
 */
export function DokladPoradie({
  tabulka,
  companyId,
  id,
  createdAt,
  onOtvor,
  typ,
}: {
  tabulka: Tabulka;
  companyId: string;
  id: string;
  createdAt: string | null | undefined;
  onOtvor: (id: string) => void;
  /**
   * Typ prijatého dokladu, v rámci ktorého sa listuje bez poradia zoznamu
   * (`purchase_invoices`): predvolene bežné faktúry.
   */
  typ?: string | null;
}) {
  const { t } = useT();
  const [susedia, setSusedia] = useState<{ predosly: string | null; dalsi: string | null }>({
    predosly: null,
    dalsi: null,
  });

  useEffect(() => {
    // Najprv poradie zoznamu, z ktorého prišiel človek.
    const zoZoznamu = susediaVPoradi(nacitajPoradieZoznamu(AGENDA[tabulka], companyId), id);
    if (zoZoznamu) {
      setSusedia(zoZoznamu);
      return;
    }
    setSusedia({ predosly: null, dalsi: null });
    if (!createdAt) return;
    let zive = true;
    const zaklad = () => {
      let q = (supabase.from(tabulka) as any)
        .select("id")
        .eq("company_id", companyId)
        .neq("id", id);
      if (tabulka === "expense_documents") q = q.neq("status", "new");
      else q = q.is("deleted_at", null);
      // Prijaté: v rámci toho istého typu (faktúry, daňové doklady, zálohové).
      if (tabulka === "purchase_invoices") q = q.eq("type", typ || "regular");
      return q;
    };
    Promise.all([
      zaklad().gt("created_at", createdAt).order("created_at", { ascending: true }).limit(1),
      zaklad().lt("created_at", createdAt).order("created_at", { ascending: false }).limit(1),
    ])
      .then(([novsi, starsi]: any[]) => {
        if (!zive) return;
        setSusedia({ predosly: novsi.data?.[0]?.id ?? null, dalsi: starsi.data?.[0]?.id ?? null });
      })
      .catch(() => {
        /* bez šípok sa dá ďalej pracovať */
      });
    return () => {
      zive = false;
    };
  }, [tabulka, companyId, id, createdAt, typ]);

  const tlacidlo =
    "inline-flex h-8 w-8 items-center justify-center rounded-md border border-border bg-card hover:bg-secondary disabled:opacity-40";
  return (
    <span
      className="inline-flex shrink-0 items-center gap-1"
      role="group"
      aria-label={t("Prechod medzi dokladmi")}
      data-doklad-poradie=""
    >
      <button
        type="button"
        className={tlacidlo}
        disabled={!susedia.predosly}
        onClick={() => susedia.predosly && onOtvor(susedia.predosly)}
        title={t("Predošlý doklad")}
        aria-label={t("Predošlý doklad")}
      >
        <ChevronLeft className="h-4 w-4" />
      </button>
      <button
        type="button"
        className={tlacidlo}
        disabled={!susedia.dalsi}
        onClick={() => susedia.dalsi && onOtvor(susedia.dalsi)}
        title={t("Ďalší doklad")}
        aria-label={t("Ďalší doklad")}
      >
        <ChevronRight className="h-4 w-4" />
      </button>
    </span>
  );
}
