/**
 * Ručne zadané Peppol ID odberateľa (`customers.peppol_id`) pre faktúru.
 *
 * Faktúra stĺpec `customer_peppol_id` nemá — odoslanie, kontrola aj XML ho
 * čítali, a teda vždy dostali `undefined`. Teraz sa doplní z karty
 * odberateľa. Keď stĺpec ešte neexistuje (pred migráciou) alebo odberateľ
 * nie je, faktúra ostane bez zmeny a adresa sa odvodí z DIČ ako doteraz.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Klient = any;

type FakturaSOdberatelom = { customer_id?: string | null; customer_peppol_id?: string | null };

/** Vráti tú istú faktúru doplnenú o `customer_peppol_id` (nemení vstup). */
export async function sPeppolIdOdberatela<T extends FakturaSOdberatelom>(
  sb: Klient,
  faktura: T,
): Promise<T> {
  const [v] = await sPeppolIdOdberatelov(sb, [faktura]);
  return v;
}

/** To isté pre viac faktúr naraz (export). */
export async function sPeppolIdOdberatelov<T extends FakturaSOdberatelom>(
  sb: Klient,
  faktury: T[],
): Promise<T[]> {
  const ids = [
    ...new Set(
      faktury
        .filter((f) => f && !f.customer_peppol_id && f.customer_id)
        .map((f) => f.customer_id as string),
    ),
  ];
  if (!ids.length) return faktury;
  const mapa = new Map<string, string>();
  try {
    for (let i = 0; i < ids.length; i += 200) {
      const { data, error } = await sb
        // aj-zmazane: adresa pre doklad zmazaného odberateľa platí ďalej
        .from("customers")
        .select("id, peppol_id")
        .in("id", ids.slice(i, i + 200));
      if (error) return faktury; // napr. stĺpec ešte nie je
      for (const r of (data ?? []) as { id: string; peppol_id?: string | null }[]) {
        const p = String(r.peppol_id ?? "").trim();
        if (p) mapa.set(r.id, p);
      }
    }
  } catch {
    return faktury;
  }
  if (!mapa.size) return faktury;
  return faktury.map((f) =>
    f && !f.customer_peppol_id && f.customer_id && mapa.has(f.customer_id)
      ? { ...f, customer_peppol_id: mapa.get(f.customer_id)! }
      : f,
  );
}
