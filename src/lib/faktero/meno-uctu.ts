/*
  Meno bankového účtu firmy na obrazovke.

  `bank_accounts.account_name` plní banka pri každej synchronizácii (často len
  meno firmy — „Eterno s.r.o.“ pri všetkých účtoch). Meno, ktoré si firma dala
  vo Firma → Bankové účty (`company_bank_accounts.name`), má prednosť; páruje
  sa podľa IBAN v rámci firmy. Bez vlastného mena ostáva meno z banky.

  Do `bank_accounts` sa nič nezapisuje — prepísané meno je len na zobrazenie.
*/

export type UcetFirmyMeno = { iban: string | null; name: string | null };

/** IBAN bez medzier, veľkými písmenami (prázdny reťazec, keď chýba). */
export function normIbanMena(iban: string | null | undefined): string {
  return String(iban ?? "").replace(/\s+/g, "").toUpperCase();
}

/** IBAN → vlastné meno účtu (len účty s neprázdnym menom). */
export function mapaMienUctov(uctyFirmy: UcetFirmyMeno[] | null | undefined): Map<string, string> {
  const m = new Map<string, string>();
  for (const u of uctyFirmy ?? []) {
    const iban = normIbanMena(u.iban);
    const meno = String(u.name ?? "").trim();
    if (iban && meno && !m.has(iban)) m.set(iban, meno);
  }
  return m;
}

/**
 * Meno účtu na zobrazenie: vlastné z `company_bank_accounts`, inak
 * `account_name` z banky (null, keď nie je ani jedno — volajúci si doplní IBAN).
 */
export function menoUctu(
  ucet: { iban?: string | null; account_name?: string | null },
  uctyFirmy: UcetFirmyMeno[] | Map<string, string> | null | undefined,
): string | null {
  const mapa = uctyFirmy instanceof Map ? uctyFirmy : mapaMienUctov(uctyFirmy);
  const iban = normIbanMena(ucet.iban);
  const vlastne = iban ? mapa.get(iban) : undefined;
  if (vlastne) return vlastne;
  const zBanky = String(ucet.account_name ?? "").trim();
  return zBanky || null;
}

/** Kópia účtov s `account_name` nahradeným menom z `menoUctu` (na zobrazenie). */
export function sMenamiUctov<T extends { iban?: string | null; account_name?: string | null }>(
  ucty: T[],
  uctyFirmy: UcetFirmyMeno[] | Map<string, string> | null | undefined,
): T[] {
  const mapa = uctyFirmy instanceof Map ? uctyFirmy : mapaMienUctov(uctyFirmy);
  return ucty.map((u) => {
    const meno = menoUctu(u, mapa);
    return meno === (u.account_name ?? null) ? u : { ...u, account_name: meno };
  });
}

/**
 * Načíta vlastné mená účtov firmy (alebo viacerých firiem). Pri chybe vráti
 * prázdny zoznam — zobrazí sa meno z banky, nič sa nerozbije.
 */
export async function nacitajMenaUctov(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any,
  companyId: string | string[],
): Promise<UcetFirmyMeno[]> {
  const ids = Array.isArray(companyId) ? companyId : [companyId];
  if (ids.length === 0) return [];
  try {
    const { data, error } = await supabase
      .from("company_bank_accounts")
      .select("company_id, iban, name")
      .in("company_id", ids);
    if (error) return [];
    return (data ?? []) as UcetFirmyMeno[];
  } catch {
    return [];
  }
}

/** Ako `nacitajMenaUctov`, ale rozdelené podľa firmy (pre dávky cez viac firiem). */
export async function nacitajMenaUctovPodlaFirmy(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any,
  companyIds: string[],
): Promise<Map<string, Map<string, string>>> {
  const riadky = (await nacitajMenaUctov(supabase, companyIds)) as (UcetFirmyMeno & { company_id: string })[];
  const podla = new Map<string, UcetFirmyMeno[]>();
  for (const r of riadky) {
    const zoz = podla.get(r.company_id) ?? [];
    zoz.push(r);
    podla.set(r.company_id, zoz);
  }
  const out = new Map<string, Map<string, string>>();
  for (const [cid, zoz] of podla) out.set(cid, mapaMienUctov(zoz));
  return out;
}
