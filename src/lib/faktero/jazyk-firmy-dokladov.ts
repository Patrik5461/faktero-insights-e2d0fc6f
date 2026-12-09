import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { getActiveCompanyId } from "./active-company";
import { useKrajinaDane } from "./krajina-firmy";
import { jazykFirmyDokladov, type JazykDokladu } from "./faktura-jazyk";

export type FirmaJazyka = { invoice_language?: string | null; country?: string | null };

/**
 * Predvolený jazyk dokladov aktívnej firmy (Tony 9. 12. 2026): nastavený vo
 * Vzhľade faktúry (`companies.invoice_language`), inak podľa krajiny firmy.
 * Kým sa firma nenačíta, rozhoduje krajina z `useKrajinaDane` — tá je
 * zvyčajne hneď k dispozícii z pamäte.
 *
 * `firma` sa dá podať rovno do `vyberJazykDokladu({ odberatel, firma })`.
 */
export function useJazykFirmyDokladov(): { jazyk: JazykDokladu; firma: FirmaJazyka } {
  const krajina = useKrajinaDane();
  const [nastaveny, setNastaveny] = useState<string | null>(null);

  useEffect(() => {
    const id = getActiveCompanyId();
    if (!id) return;
    let zrusene = false;
    supabase
      .from("companies")
      .select("invoice_language")
      .eq("id", id)
      .maybeSingle()
      .then(({ data }) => {
        if (!zrusene) setNastaveny((data as any)?.invoice_language ?? null);
      });
    return () => {
      zrusene = true;
    };
  }, []);

  const firma: FirmaJazyka = { invoice_language: nastaveny, country: krajina };
  return { jazyk: jazykFirmyDokladov(firma), firma };
}
