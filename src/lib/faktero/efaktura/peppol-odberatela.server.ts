/**
 * Ručne zadané Peppol ID odberateľa (`customers.peppol_id`) pre faktúru.
 *
 * Faktúra stĺpec `customer_peppol_id` nemá — odoslanie, kontrola aj XML ho
 * čítali, a teda vždy dostali `undefined`. Teraz sa doplní z karty
 * odberateľa, rovnako pre odoslanie, kontrolu, XML, BIS export aj živé
 * overenie príjemcu.
 *
 * Prístup k faktúre musí overiť volajúci. Karta sa číta admin klientom, ale
 * len v tej istej firme ako faktúra (`company_id`). Neplatné ručné ID
 * (`normalizujPeppolId` ho neprijme) sa nepoužije — adresa sa odvodí z DIČ
 * ako doteraz a karta ukáže „neplatné“. Keď stĺpec ešte neexistuje (pred
 * migráciou) alebo odberateľ nie je, faktúra ostane bez zmeny.
 */
import { normalizujPeppolId } from "./efaktura-odberatela";

type FakturaSOdberatelom = {
  company_id?: string | null;
  customer_id?: string | null;
  customer_peppol_id?: string | null;
};

/** Vráti tú istú faktúru doplnenú o `customer_peppol_id` (nemení vstup). */
export async function sPeppolIdOdberatela<T extends FakturaSOdberatelom>(faktura: T): Promise<T> {
  const [v] = await sPeppolIdOdberatelov([faktura]);
  return v;
}

/** To isté pre viac faktúr naraz (export). Faktúry bez `company_id` sa nedopĺňajú. */
export async function sPeppolIdOdberatelov<T extends FakturaSOdberatelom>(faktury: T[]): Promise<T[]> {
  const podlaFirmy = new Map<string, Set<string>>();
  for (const f of faktury) {
    if (!f || f.customer_peppol_id || !f.customer_id || !f.company_id) continue;
    const m = podlaFirmy.get(f.company_id) ?? new Set<string>();
    m.add(f.customer_id);
    podlaFirmy.set(f.company_id, m);
  }
  if (!podlaFirmy.size) return faktury;
  const mapa = new Map<string, string>(); // `${firma}:${odberateľ}` → Peppol ID
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    for (const [firma, mnozina] of podlaFirmy) {
      const ids = [...mnozina];
      for (let i = 0; i < ids.length; i += 200) {
        const { data, error } = await (supabaseAdmin as any)
          // aj-zmazane: adresa pre doklad zmazaného odberateľa platí ďalej
          .from("customers")
          .select("id, peppol_id")
          .eq("company_id", firma)
          .in("id", ids.slice(i, i + 200));
        if (error) return faktury; // napr. stĺpec ešte nie je
        for (const r of (data ?? []) as { id: string; peppol_id?: string | null }[]) {
          if (!String(r.peppol_id ?? "").trim()) continue;
          const p = normalizujPeppolId(r.peppol_id);
          if (p) mapa.set(`${firma}:${r.id}`, p);
          else console.warn(`[peppol-odberatela] neplatné Peppol ID na karte ${r.id} — použije sa DIČ`);
        }
      }
    }
  } catch {
    return faktury;
  }
  if (!mapa.size) return faktury;
  return faktury.map((f) => {
    const k = f?.company_id && f.customer_id ? `${f.company_id}:${f.customer_id}` : null;
    return f && !f.customer_peppol_id && k && mapa.has(k) ? { ...f, customer_peppol_id: mapa.get(k)! } : f;
  });
}
