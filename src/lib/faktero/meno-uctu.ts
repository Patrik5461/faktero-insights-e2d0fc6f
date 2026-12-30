/*
  Meno bankového účtu firmy na obrazovke.

  `bank_accounts.account_name` plní banka pri každej synchronizácii (často len
  meno firmy — „Eterno s.r.o.“ pri všetkých účtoch). Meno, ktoré si firma dala
  vo Firma → Bankové účty (`company_bank_accounts.name`), má prednosť; páruje
  sa podľa IBAN v rámci firmy. Bez vlastného mena ostáva meno z banky.

  Jeden IBAN môže mať v `bank_accounts` viac riadkov (menové podúčty — Wise,
  Revolut, viacmenový účet). Vlastné meno je pre IBAN jedno, preto sa vtedy
  doplní mena: „Hlavný účet (USD)“, aby sa podúčty dali rozlíšiť.

  Do `bank_accounts` sa nič nezapisuje — prepísané meno je len na zobrazenie.
  Vlastné výpisy (PDF/camt, `bank-statements-own.server.ts`) ho zámerne
  nepoužívajú: tam patrí meno z banky (majiteľ účtu), tak ho číta aj Pohoda.
*/
import { poDavkach, vsetkyRiadky } from "./strankovanie";

export type UcetFirmyMeno = { iban: string | null; name: string | null };
export type UcetSMenom = { iban?: string | null; account_name?: string | null; currency?: string | null };
/** IBAN → vlastné meno a počet riadkov `bank_accounts` s týmto IBAN. */
export type MenaUctov = Map<string, { meno: string; pocet: number }>;

/** IBAN bez medzier, veľkými písmenami (prázdny reťazec, keď chýba). */
export function normIbanMena(iban: string | null | undefined): string {
  return String(iban ?? "").replace(/\s+/g, "").toUpperCase();
}

/**
 * Mapa vlastných mien. `bankoveUcty` sú všetky riadky `bank_accounts` firmy —
 * podľa nich sa pozná, či IBAN má viac menových podúčtov.
 */
export function mapaMienUctov(
  uctyFirmy: UcetFirmyMeno[] | null | undefined,
  bankoveUcty?: { iban?: string | null }[] | null,
): MenaUctov {
  const pocty = new Map<string, number>();
  for (const b of bankoveUcty ?? []) {
    const iban = normIbanMena(b.iban);
    if (iban) pocty.set(iban, (pocty.get(iban) ?? 0) + 1);
  }
  const m: MenaUctov = new Map();
  for (const u of uctyFirmy ?? []) {
    const iban = normIbanMena(u.iban);
    const meno = String(u.name ?? "").trim();
    if (iban && meno && !m.has(iban)) m.set(iban, { meno, pocet: pocty.get(iban) ?? 1 });
  }
  return m;
}

function akoMapa(mena: MenaUctov | UcetFirmyMeno[] | null | undefined): MenaUctov {
  return mena instanceof Map ? mena : mapaMienUctov(mena);
}

/**
 * Meno účtu na zobrazenie: vlastné z `company_bank_accounts` (pri viacerých
 * podúčtoch s menou), inak `account_name` z banky. Null, keď nie je ani jedno —
 * volajúci si doplní IBAN.
 */
export function menoUctu(ucet: UcetSMenom, mena: MenaUctov | UcetFirmyMeno[] | null | undefined): string | null {
  const iban = normIbanMena(ucet.iban);
  const vlastne = iban ? akoMapa(mena).get(iban) : undefined;
  if (vlastne) {
    const mna = String(ucet.currency ?? "").trim().toUpperCase();
    return vlastne.pocet > 1 && mna ? `${vlastne.meno} (${mna})` : vlastne.meno;
  }
  const zBanky = String(ucet.account_name ?? "").trim();
  return zBanky || null;
}

/** Kópia účtov s `account_name` nahradeným menom z `menoUctu` (na zobrazenie). */
export function sMenamiUctov<T extends UcetSMenom>(
  ucty: T[],
  mena: MenaUctov | UcetFirmyMeno[] | null | undefined,
): T[] {
  const mapa = akoMapa(mena);
  return ucty.map((u) => {
    const meno = menoUctu(u, mapa);
    return meno === (u.account_name ?? null) ? u : { ...u, account_name: meno };
  });
}

/** Zoradenie podľa zobrazeného mena (ako predtým `.order("account_name")`). */
export function podlaMena<T>(ucty: T[], meno: (u: T) => string | null | undefined): T[] {
  return [...ucty].sort((a, b) => String(meno(a) ?? "").localeCompare(String(meno(b) ?? ""), "sk"));
}

/**
 * Načíta vlastné mená účtov firmy aj počty podúčtov. Pri chybe zaloguje a
 * vráti prázdnu mapu — zobrazí sa meno z banky, nič sa nerozbije.
 */
export async function nacitajMenaUctov(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any,
  companyId: string,
): Promise<MenaUctov> {
  try {
    const [vlastne, banka] = await Promise.all([
      supabase.from("company_bank_accounts").select("iban, name").eq("company_id", companyId),
      supabase.from("bank_accounts").select("iban").eq("company_id", companyId),
    ]);
    if (vlastne.error) {
      console.error("[meno-uctu] company_bank_accounts:", vlastne.error.message);
      return new Map();
    }
    if (banka.error) console.error("[meno-uctu] bank_accounts:", banka.error.message);
    return mapaMienUctov(vlastne.data ?? [], banka.error ? null : (banka.data ?? []));
  } catch (e) {
    console.error("[meno-uctu] načítanie mien účtov zlyhalo:", e);
    return new Map();
  }
}

/** Ako `nacitajMenaUctov` pre viac firiem naraz (dávky firiem, stránkovanie riadkov). */
export async function nacitajMenaUctovPodlaFirmy(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any,
  companyIds: string[],
): Promise<Map<string, MenaUctov>> {
  const out = new Map<string, MenaUctov>();
  if (companyIds.length === 0) return out;
  const nacitaj = <T>(tabulka: string, stlpce: string) =>
    poDavkach<T>(
      companyIds,
      async (kus) => {
        try {
          const data = await vsetkyRiadky<T>((od, po) =>
            supabase.from(tabulka).select(stlpce).in("company_id", kus).order("id").range(od, po),
          );
          return { data, error: null };
        } catch (e) {
          return { data: null, error: { message: e instanceof Error ? e.message : String(e) } };
        }
      },
      50,
    );
  try {
    type Riadok = { company_id: string; iban: string | null };
    const [vlastne, banka] = await Promise.all([
      nacitaj<Riadok & { name: string | null }>("company_bank_accounts", "id, company_id, iban, name"),
      nacitaj<Riadok>("bank_accounts", "id, company_id, iban").catch((e) => {
        console.error("[meno-uctu] bank_accounts:", e);
        return [] as Riadok[];
      }),
    ]);
    const skupina = <T extends { company_id: string }>(r: T[]) => {
      const m = new Map<string, T[]>();
      for (const x of r) m.set(x.company_id, [...(m.get(x.company_id) ?? []), x]);
      return m;
    };
    const bankaPodla = skupina(banka);
    for (const [cid, zoz] of skupina(vlastne)) out.set(cid, mapaMienUctov(zoz, bankaPodla.get(cid)));
  } catch (e) {
    console.error("[meno-uctu] načítanie mien účtov zlyhalo:", e);
  }
  return out;
}
