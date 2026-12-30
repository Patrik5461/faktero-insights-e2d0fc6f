/**
 * Denná automatická synchronizácia bankových účtov a transakcií (Tatra banka).
 * Volané cez pg_cron → /api/public/hooks/bank-sync.
 *
 * Robí to isté, čo tlačidlo "Synchronizovať" v apke, ale pre všetky pripojenia
 * naraz a bez prihláseného používateľa — preto ide cez supabaseAdmin.
 */
import { lenOdDatumu, nastaveniaBanky } from "./export-nastavenia";
import { rozdelPodlaOdtlacku, type Povysenie, type UlozenyPohyb } from "./bank-sync-zhoda";

type SyncResult = {
  connection_id: string;
  company_id: string;
  accounts: number;
  inserted: number;
  /** Účty, ktoré sa nepodarilo stiahnuť — zvyšok pripojenia beží ďalej. */
  failed_accounts?: string[];
  error?: string;
};

/** Prekrytie okna sťahovania. Denný beh, 14 dní kvôli dodatočne zaúčtovaným položkám. */
const DEFAULT_DAYS_BACK = 14;

/**
 * Vráti platný access token. Ak mu do vypršania ostáva menej než 10 minút a máme
 * refresh token, obnoví ho a nový rovno uloží.
 */
async function ensureFreshToken(supabaseAdmin: any, conn: any): Promise<string> {
  const { bankToken, zasifrujBankToken } = await import("./bank-tokens.server");
  const platnyToken = bankToken(conn.access_token);
  const platnyRefresh = bankToken(conn.refresh_token);
  const expiresAt = conn.token_expires_at ? Date.parse(conn.token_expires_at) : 0;
  const staleSoon = expiresAt > 0 && expiresAt - Date.now() < 10 * 60 * 1000;
  if (!staleSoon || !platnyRefresh) return platnyToken ?? "";

  const { refreshAccessToken } = await import("./tatrabanka.server");
  const tokens = await refreshAccessToken(platnyRefresh);
  const newExpiry = new Date(Date.now() + (tokens.expires_in ?? 3600) * 1000).toISOString();
  await supabaseAdmin
    .from("bank_connections")
    .update({
      access_token: zasifrujBankToken(tokens.access_token),
      refresh_token: zasifrujBankToken(tokens.refresh_token ?? platnyRefresh),
      token_expires_at: newExpiry,
    })
    .eq("id", conn.id);
  console.log(`[bank-sync] token obnovený pre pripojenie ${conn.id}`);
  return tokens.access_token;
}

/**
 * Uloží účty pripojenia (vrátane zostatkov) a vráti ich DB riadky.
 *
 * Ide cez `upsertBankAccounts` — tú istú cestu ako návrat z banky: páruje
 * podľa IBAN (po obnove súhlasu sa `accountId` mení), účet inej firmy
 * nepridá a účtu, ktorý banka vydala, zmaže značku nedostupnosti. Účty, ktoré
 * banka nevydala, sa označia ako „nie je v súhlase“ — tie nočný beh preskočí.
 */
async function syncAccounts(supabaseAdmin: any, conn: any, accessToken: string) {
  const { fetchAccounts, upsertBankAccounts, oznacUctyMimoSuhlasu } = await import(
    "./tatrabanka.server"
  );
  const list = await fetchAccounts(accessToken, conn.consent_id ?? null);
  await upsertBankAccounts(conn.company_id, conn.id, list);
  await oznacUctyMimoSuhlasu(supabaseAdmin, conn.id, list);

  const { data: accounts } = await supabaseAdmin
    .from("bank_accounts")
    .select("id, external_account_id, iban, unavailable_since, unavailable_reason, pohyby_ok_at")
    .eq("bank_connection_id", conn.id);
  return { ucty: accounts ?? [], vydanych: list.length };
}

/**
 * Banka nevydala pod súhlasom ani jeden účet (STAUPRA od 29. 10. 2026) —
 * súhlas je preč. Pohyby sa vtedy neťahajú a pri účtoch sa ukáže tento dôvod;
 * „už neplatí“ v ňom spozná e-mailová pripomienka.
 */
export const DOVOD_ZIADNY_UCET =
  "Banka pod súhlasom nevydala žiadny účet — súhlas zrejme už neplatí. Obnovte ho (Obnoviť súhlas).";

/**
 * Ako ďaleko dozadu sa oplatí pýtať pri účte, na ktorom ešte nič nemáme.
 *
 * Banka pustí pri každom účte inak ďaleko — bežne rok aj viac — a hranicu
 * povie až v chybe. `fetchTransactions` ju z nej prečíta a dopyt zopakuje s
 * dátumom, ktorý banka ponúkla, takže tu môže stáť pokojne viac, než dá.
 */
export const MAX_DAYS_BACK = 500;

/**
 * Referencie pohybov, ktoré na účte už máme, od zadaného dňa.
 *
 * Číta sa po tisíckach: PostgREST vracia bez `range` najviac 1000 riadkov a
 * jeden účet ich za 90 dní pokojne má viac. Neúplný zoznam by znamenal, že sa
 * tie isté pohyby vložia druhý raz — teda tichý duplikát v účtovníctve.
 *
 * Radí sa podľa `id`, nie podľa dňa zaúčtovania. Pri radení podľa dňa má
 * databáza pri rovnakom dni voľnú ruku v poradí a medzi stranami tak riadky
 * vypadávajú — na účte s piatimi tisíckami pohybov to skončilo pokusom vložiť
 * pohyby, ktoré tam už boli.
 */
export async function znameReferencie(
  supabaseAdmin: any,
  accountId: string,
  odDna: string,
): Promise<Set<string>> {
  const seen = new Set<string>();
  for (const r of await ulozenePohybyUctu(supabaseAdmin, accountId, odDna)) {
    if (r.transaction_reference) seen.add(r.transaction_reference);
  }
  return seen;
}

/**
 * Uložené pohyby účtu od zadaného dňa — referencie aj odtlačok (deň, suma,
 * VS, IBAN protistrany), podľa ktorého sa spozná ten istý pohyb pod inou
 * referenciou (pozri `bank-sync-zhoda.ts`). Po tisíckach a podľa `id`, z
 * dôvodov opísaných pri `znameReferencie`.
 */
export async function ulozenePohybyUctu(
  supabaseAdmin: any,
  accountId: string,
  odDna: string,
): Promise<UlozenyPohyb[]> {
  const vsetky: UlozenyPohyb[] = [];
  const KROK = 1000;
  for (let od = 0; ; od += KROK) {
    const { data, error } = await supabaseAdmin
      .from("bank_transactions")
      .select(
        "id, transaction_reference, booking_date, amount, variable_symbol, counterparty_iban, description, created_at",
      )
      .eq("bank_account_id", accountId)
      .gte("booking_date", odDna)
      .order("id", { ascending: true })
      .range(od, od + KROK - 1);
    if (error) throw new Error(`known_failed: ${error.message}`);
    vsetky.push(...(data ?? []));
    if (!data || data.length < KROK) return vsetky;
  }
}

/**
 * Pohyby, ktoré sme už mali pod inou referenciou, dostanú tú novú (a čo im
 * chýbalo — IBAN protistrany, popis). Riadok ostáva ten istý, takže párovanie
 * s dokladmi, vybavenie aj export ostávajú na ňom. Zlyhanie jedného zápisu nič
 * nezhodí — pohyb sa len pri ďalšom sťahovaní spozná znova podľa odtlačku.
 */
async function povysReferencie(supabaseAdmin: any, povysenia: Povysenie[]): Promise<void> {
  for (const p of povysenia) {
    const { error } = await supabaseAdmin
      .from("bank_transactions")
      .update({ transaction_reference: p.transaction_reference, ...p.doplnit })
      .eq("id", p.id);
    if (error)
      console.warn(
        `[bank-sync] referenciu pohybu ${p.id} sa nepodarilo prepísať: ${error.message}`,
      );
  }
}

/**
 * Stiahne transakcie účtu a vloží len tie, ktoré ešte nemáme.
 *
 * Účet, na ktorom zatiaľ nemáme ani jeden pohyb (čerstvo pripojená banka), sa
 * ťahá tak ďaleko, ako banka pustí. Bez toho by novo pripojenému účtu navždy
 * chýbalo všetko staršie než okno denného behu.
 */
export async function stiahniTransakcieUctu(
  supabaseAdmin: any,
  conn: any,
  accessToken: string,
  account: any,
  daysBack: number,
): Promise<{ inserted: number; total: number }> {
  const { count } = await supabaseAdmin
    .from("bank_transactions")
    .select("id", { count: "exact", head: true })
    .eq("bank_account_id", account.id);
  /*
    Po výpadku (vypršaný súhlas, chyba banky) treba dobehnúť celé obdobie od
    posledného úspešného stiahnutia — 14-dňové okno by mesačnú dieru nezaplnilo.
  */
  const odPoslednych = account.pohyby_ok_at
    ? Math.ceil((Date.now() - Date.parse(account.pohyby_ok_at)) / 86400_000) + 2
    : 0;
  const okno =
    (count ?? 0) === 0 ? MAX_DAYS_BACK : Math.min(MAX_DAYS_BACK, Math.max(daysBack, odPoslednych));

  const { fetchTransactions } = await import("./tatrabanka.server");
  const txs = await fetchTransactions(
    accessToken,
    account.external_account_id ?? account.iban ?? "",
    conn.consent_id ?? null,
    okno,
  );

  // Pohyby prišli — prípadná stará chyba (napr. vypršaný súhlas) už neplatí.
  await supabaseAdmin
    .from("bank_accounts")
    .update({
      pohyby_ok_at: new Date().toISOString(),
      pohyby_chyba: null,
      pohyby_chyba_suhlas: null,
    })
    .eq("id", account.id);

  const odDna = new Date(Date.now() - okno * 86400_000).toISOString().slice(0, 10);
  const ulozene = await ulozenePohybyUctu(supabaseAdmin, account.id, odDna);
  const seen = new Set<string>();
  for (const r of ulozene) if (r.transaction_reference) seen.add(r.transaction_reference);

  // Sem sa dostaneme len keď banka účet vydala — prípadná stará značka
  // o nedostupnosti tým prestáva platiť.
  if (account.unavailable_since) {
    await supabaseAdmin
      .from("bank_accounts")
      .update({ unavailable_since: null, unavailable_reason: null })
      .eq("id", account.id);
  }

  const neznameRef = txs.filter(
    (t) => !t.transaction_reference || !seen.has(t.transaction_reference),
  );
  if (neznameRef.length === 0) return { inserted: 0, total: txs.length };

  /*
    Referencia nestačí: po obnove súhlasu môže banka vrátiť tie isté pohyby pod
    novým id (Tobify 19. 11. 2026 — 82 platieb dvakrát). Čo už na účte leží pod
    inou referenciou, sa nevloží, len si starý riadok prevezme novú referenciu.
  */
  const refZBanky = new Set(txs.map((t) => t.transaction_reference).filter(Boolean) as string[]);
  const { nove: fresh, povysenia } = rozdelPodlaOdtlacku(neznameRef, ulozene, refZBanky);
  if (povysenia.length) {
    console.log(
      `[bank-sync] účet ${account.id}: ${povysenia.length} pohybov už bolo pod inou referenciou — nevkladám`,
    );
    await povysReferencie(supabaseAdmin, povysenia);
  }
  if (fresh.length === 0) return { inserted: 0, total: txs.length };

  const riadky = fresh.map((t) => ({
    company_id: conn.company_id,
    bank_account_id: account.id,
    booking_date: t.booking_date,
    amount: t.amount,
    currency: t.currency,
    variable_symbol: t.variable_symbol,
    counterparty: t.counterparty,
    counterparty_iban: t.counterparty_iban ?? null,
    description: t.description,
    transaction_reference: t.transaction_reference,
  }));
  const odFirmy = await synchronizovatOd(supabaseAdmin, conn.company_id);
  return {
    inserted: await vlozPohyby(supabaseAdmin, lenOdDatumu(riadky, odFirmy)),
    total: txs.length,
  };
}

/**
 * Od ktorého dňa sa pohyby ukladajú (Bankové účty → Nastavenia banky →
 * „Synchronizovať banku od"). Bez nastavenia `null` = všetko, ako doteraz.
 */
async function synchronizovatOd(
  supabaseAdmin: any,
  companyId: string | null | undefined,
): Promise<string | null> {
  if (!companyId) return null;
  // Nastavenie, ktoré sa nedá prečítať, sťahovanie nezastaví — uloží sa všetko.
  try {
    const { data } = await supabaseAdmin
      .from("companies")
      .select("uctovanie_nastavenia")
      .eq("id", companyId)
      .maybeSingle();
    return nastaveniaBanky(data?.uctovanie_nastavenia).synchronizovatOd;
  } catch {
    return null;
  }
}

/**
 * Vloží pohyby a nedá sa zhodiť jedným, ktorý tam už je.
 *
 * Zoznam známych referencií je prvá obrana proti duplicitám, jedinečný index
 * druhá. Keď zaberie tá druhá, Postgres zhodí celý zápis — a účet, ktorý mal
 * pribudnúť o rok histórie, neuloží nič. Preto sa píše po dávkach a dávka,
 * ktorá narazí na duplicitu, sa zopakuje po riadkoch.
 *
 * `upsert` sa použiť nedá: index je čiastočný (`where transaction_reference is
 * not null`) a taký sa ako cieľ `on conflict` cez PostgREST vybrať nedá.
 */
export async function vlozPohyby(supabaseAdmin: any, riadky: any[]): Promise<number> {
  const DAVKA = 500;
  let vlozenych = 0;
  for (let od = 0; od < riadky.length; od += DAVKA) {
    const cast = riadky.slice(od, od + DAVKA);
    const { error, data } = await supabaseAdmin.from("bank_transactions").insert(cast).select("id");
    if (!error) {
      vlozenych += data?.length ?? 0;
      continue;
    }
    if (!/duplicate key|23505/.test(error.message ?? "")) {
      throw new Error(`insert_failed: ${error.message}`);
    }
    for (const r of cast) {
      const { error: e1 } = await supabaseAdmin.from("bank_transactions").insert(r);
      if (!e1) vlozenych += 1;
      else if (!/duplicate key|23505/.test(e1.message ?? "")) {
        throw new Error(`insert_failed: ${e1.message}`);
      }
    }
  }
  return vlozenych;
}

/**
 * Stiahne pohyby všetkých účtov jedného pripojenia pre banky, ktoré nejdú cez
 * Tatra banku (Wise, Revolut, Wallester).
 *
 * Tie tri sa líšia len tým, ako sa k pohybom dostanú — zvyšok (čo už poznáme,
 * vkladanie, poradie, znášanie chyby jedného účtu) bol trikrát ten istý kód.
 * Teraz je na jednom mieste a volá ho aj tlačidlo v appke aj nočný beh.
 *
 * Chyba jedného účtu nezhodí ostatné: keď Wise pri jednej mene odmietne
 * podpis, zvyšné meny sa aj tak stiahnu a povie sa, čo neprešlo.
 */
export async function stiahniPohybyPripojenia(
  supabaseAdmin: any,
  companyId: string,
  connectionId: string,
  nacitajPohybyUctu: (ucet: {
    id: string;
    external_account_id: string;
    currency: string;
  }) => Promise<any[]>,
): Promise<{ vlozenych: number; problemy: string[] }> {
  const { data: ucty } = await supabaseAdmin
    .from("bank_accounts")
    .select("id, external_account_id, currency")
    .eq("bank_connection_id", connectionId);

  const odDna = new Date(Date.now() - 366 * 86400_000).toISOString().slice(0, 10);
  const odFirmy = await synchronizovatOd(supabaseAdmin, companyId);
  let vlozenych = 0;
  const problemy: string[] = [];
  const uctySNovymi: string[] = [];

  for (const u of (ucty as any[]) ?? []) {
    if (!u.external_account_id) continue;
    try {
      const pohyby = await nacitajPohybyUctu(u);
      const zname = await znameReferencie(supabaseAdmin, u.id, odDna);
      const nove = pohyby.filter((p) => !zname.has(p.external_id));
      if (!nove.length) continue;
      const pribudlo = await vlozPohyby(
        supabaseAdmin,
        lenOdDatumu(
          nove.map((p) => ({
            company_id: companyId,
            bank_account_id: u.id,
            booking_date: p.booking_date,
            amount: p.amount,
            currency: p.currency,
            variable_symbol: p.variable_symbol,
            counterparty: p.counterparty,
            counterparty_iban: p.counterparty_iban ?? null,
            description: p.description,
            transaction_reference: p.external_id,
          })),
          odFirmy,
        ),
      );
      vlozenych += pribudlo;
      if (pribudlo > 0) uctySNovymi.push(u.id);
    } catch (e: any) {
      problemy.push(`${u.currency}: ${e?.message ?? "nepodarilo sa"}`);
    }
  }

  await supabaseAdmin
    .from("bank_connections")
    .update({ last_synced_at: new Date().toISOString() })
    .eq("id", connectionId);

  if (uctySNovymi.length) spustitDogenerovanie(companyId, uctySNovymi, "nove-pohyby");

  return { vlozenych, problemy };
}

/**
 * Mesačné výpisy dotknutých účtov sa po nových pohyboch dogenerujú na pozadí
 * (`vypisy-dogenerovanie.server`) — sťahovanie na ne nečaká a ich chyba ho
 * nezhodí.
 */
function spustitDogenerovanie(companyId: string, bankAccountIds: string[], dovod: string) {
  void import("./vypisy-dogenerovanie.server")
    .then((m) => m.spustiDogenerovanie({ companyId, bankAccountIds, dovod }))
    .catch((e) => console.error("[bank-sync] dogenerovanie výpisov:", e?.message ?? e));
}

/**
 * `NO_ACCOUNT` pri sťahovaní pohybov. Účet, ktorý by banka nepoznala, by sem
 * vôbec nedošiel — `syncAccounts` ho tesne predtým nenašla v zozname účtov
 * súhlasu a označila. Banka ho teda v súhlase uvádza a odmieta len pohyby
 * (bager expres 15. 12. 2026 hneď po obnove súhlasu). Natrvalo ho preto
 * neoznačíme, len zapíšeme dôvod a skúsi sa znova pri ďalšom behu.
 */
export const DOVOD_NO_ACCOUNT_V_SUHLASE =
  "Banka účet v súhlase uvádza, ale pohyby zatiaľ nevydala (NO_ACCOUNT). Skúsime to znova pri ďalšom sťahovaní; ak to trvá viac dní, obnovte súhlas.";

function bankaUcetNepozna(chyba: any): boolean {
  const t = String(chyba?.message ?? chyba ?? "");
  return /NO_ACCOUNT|Account does not exist/i.test(t);
}

/**
 * Zosynchronizuje jedno pripojenie: účty, transakcie, párovanie aj upozornenia.
 *
 * Vydelené z denného behu preto, že notifikácia z banky sa týka konkrétneho
 * súhlasu — sťahovať kvôli nej všetky firmy by bolo zbytočné.
 */
export async function syncPripojenie(
  supabaseAdmin: any,
  conn: any,
  daysBack = DEFAULT_DAYS_BACK,
  /**
   * Skúsiť aj účty, ktorým vypršal súhlas. Denný beh áno (raz za deň), notifikácie nie.
   * Súhlas k účtu v inej banke (SLSP cez multibanking TB) sa dá obnoviť aj priamo
   * v aplikácii Tatra banky — `consent_id` sa pritom nezmení, takže bez tohto
   * pokusu by sme sa o obnovení nikdy nedozvedeli a účet by ostal stáť navždy.
   */
  {
    skusitVyprsane = false,
    lenUcty = [],
    dogenerovat = true,
  }: {
    skusitVyprsane?: boolean;
    /**
     * Po nových pohyboch dogenerovať mesačné výpisy dotknutých účtov (na
     * pozadí). Návrat z banky ho vypína, lebo spúšťa dogenerovanie celej firmy sám.
     */
    dogenerovat?: boolean;
    /**
     * Stiahnuť pohyby len týchto účtov (`external_account_id`). Keď žiaden
     * nesedí (napr. účet, ktorý sme ešte nepoznali), ťahajú sa všetky.
     */
    lenUcty?: string[];
  } = {},
): Promise<SyncResult> {
  const base = { connection_id: conn.id, company_id: conn.company_id, accounts: 0, inserted: 0 };
  try {
    if (!conn.access_token) throw new Error("chýba access_token");
    const accessToken = await ensureFreshToken(supabaseAdmin, conn);
    const { ucty: vsetkyUcty, vydanych } = await syncAccounts(supabaseAdmin, conn, accessToken);
    if (vydanych === 0) {
      const ids = vsetkyUcty.filter((a: any) => !a.unavailable_since).map((a: any) => a.id);
      if (ids.length)
        await supabaseAdmin
          .from("bank_accounts")
          .update({ pohyby_chyba: DOVOD_ZIADNY_UCET })
          .in("id", ids);
      console.error(`[bank-sync] pripojenie ${conn.id}: banka nevydala žiadny účet — pohyby neťahám`);
      await supabaseAdmin
        .from("bank_connections")
        .update({ last_synced_at: new Date().toISOString() })
        .eq("id", conn.id);
      return { ...base, accounts: 0, inserted: 0, error: "banka nevydala žiadny účet" };
    }
    const vybrane = lenUcty.length
      ? vsetkyUcty.filter((a: any) => lenUcty.includes(a.external_account_id))
      : [];
    const accounts = vybrane.length ? vybrane : vsetkyUcty;
    /*
     * Účty sa ťahajú každý zvlášť a chyba jedného nesmie zhodiť ostatné.
     * Firmy majú v jednom pripojení aj účty vedené v iných bankách (TB ich
     * sprístupňuje cez multibanking) a tie sa správajú inak — keby na nich
     * sťahovanie padlo, o zvyšné účty by firma prišla celkom.
     */
    let inserted = 0;
    const uctySNovymi: string[] = [];
    const chybneUcty: string[] = [];
    // Účty s vypršaným súhlasom pri tom istom consent_id — banka vráti tú istú chybu.
    const { data: stavy } = await supabaseAdmin
      .from("bank_accounts")
      .select("id, pohyby_chyba_suhlas")
      .in(
        "id",
        accounts.map((a: any) => a.id),
      );
    const zlySuhlas = new Map(((stavy ?? []) as any[]).map((x) => [x.id, x.pohyby_chyba_suhlas]));
    for (const acc of accounts) {
      if (!skusitVyprsane && conn.consent_id && zlySuhlas.get(acc.id) === conn.consent_id) {
        console.log(
          `[bank-sync] účet ${acc.iban ?? acc.id} preskočený — súhlas vypršal, čaká na obnovenie`,
        );
        continue;
      }
      if (acc.unavailable_since) {
        console.log(
          `[bank-sync] účet ${acc.iban ?? acc.id} preskočený — ${acc.unavailable_reason ?? "banka ho nepozná"}`,
        );
        continue;
      }
      try {
        const r = await stiahniTransakcieUctu(supabaseAdmin, conn, accessToken, acc, daysBack);
        inserted += r.inserted;
        if (r.inserted > 0) uctySNovymi.push(acc.id);
      } catch (e: any) {
        chybneUcty.push(acc.iban ?? acc.id);
        if (bankaUcetNepozna(e)) {
          await supabaseAdmin
            .from("bank_accounts")
            .update({ pohyby_chyba: DOVOD_NO_ACCOUNT_V_SUHLASE })
            .eq("id", acc.id);
          console.error(
            `[bank-sync] účet ${acc.iban ?? acc.id}: NO_ACCOUNT, hoci ho banka v súhlase uvádza — skúsim znova nabudúce`,
          );
        } else {
          console.error(`[bank-sync] účet ${acc.iban ?? acc.id} zlyhal:`, e?.message ?? e);
          // Dôvod k účtu — po 48 h bez úspechu ho uvidí človek pri účte aj vo zvončeku.
          const { popisChybyPohybov, jeChybaSuhlasu } = await import("./bank-stav-pohybov");
          const sprava = String(e?.message ?? e);
          await supabaseAdmin
            .from("bank_accounts")
            .update({
              pohyby_chyba: popisChybyPohybov(sprava),
              // Pri vypršanom súhlase sa ďalšie pokusy vynechajú, kým ho človek neobnoví.
              ...(jeChybaSuhlasu(sprava) && conn.consent_id
                ? { pohyby_chyba_suhlas: conn.consent_id }
                : {}),
            })
            .eq("id", acc.id);
        }
      }
    }
    if (chybneUcty.length) {
      console.error(
        `[bank-sync] pripojenie ${conn.id}: nepodarilo sa ${chybneUcty.length} účtov (${chybneUcty.join(", ")})`,
      );
    }
    await supabaseAdmin
      .from("bank_connections")
      .update({ last_synced_at: new Date().toISOString() })
      .eq("id", conn.id);

    /*
     * Nové pohyby hneď spárujeme (faktúry, splátky, kontokorent) — to isté
     * beží aj po nahratí výpisu, pozri `parovanie-po-pohyboch.server.ts`.
     */
    if (inserted > 0 && conn.company_id) {
      const { sparujNovePohybyFirmy } = await import("./parovanie-po-pohyboch.server");
      await sparujNovePohybyFirmy(conn.company_id, "bank-sync");
    }
    if (dogenerovat && uctySNovymi.length && conn.company_id) {
      spustitDogenerovanie(conn.company_id, uctySNovymi, "nove-pohyby-tb");
    }

    return {
      ...base,
      accounts: accounts.length,
      inserted,
      ...(chybneUcty.length ? { failed_accounts: chybneUcty } : {}),
    };
  } catch (e: any) {
    const error = e?.message ?? "sync_failed";
    console.error(`[bank-sync] pripojenie ${conn.id} zlyhalo:`, error);
    return { ...base, error };
  }
}

function zhrnutie(results: SyncResult[]) {
  const inserted = results.reduce((s, r) => s + r.inserted, 0);
  const failed = results.filter((r) => r.error).length;
  return { connections: results.length, inserted, failed, results };
}

/**
 * Prejde pripojenia Tatra banky a natiahne účty aj transakcie.
 * Chyba na jednom pripojení nezhodí ostatné — zapíše sa do výsledku.
 *
 * Ostatné banky (Wise, Revolut, Wallester) sťahuje `bank-sync-ostatne.server`.
 * Oddelené sú zámerne: ten modul siaha na šifrované tajomstvá cez
 * `*.functions`, a tento súbor je cez `import-vypisu.functions` dosiahnuteľný
 * z prehliadačového balíka — spojiť ich znamená ťahať serverové šifrovanie do
 * prehliadača a build spadne.
 */
export async function runDailyBankSync(daysBack = DEFAULT_DAYS_BACK) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: connections } = await supabaseAdmin
    .from("bank_connections")
    .select("*")
    .eq("provider", "tatrabanka")
    .eq("status", "connected");

  // Testovacie firmy sa do banky nepýtajú (pripojenie im ani nevznikne).
  const skutocne = await (
    await import("./testovacia-firma-banka.server")
  ).bezTestovacichFiriem(connections ?? [], "bank-sync");
  const results: SyncResult[] = [];
  for (const conn of skutocne) {
    results.push(await syncPripojenie(supabaseAdmin, conn, daysBack, { skusitVyprsane: true }));
  }

  const r = zhrnutie(results);
  console.log(
    `[bank-sync] hotovo: ${r.connections} pripojení, ${r.inserted} nových transakcií, ${r.failed} chýb`,
  );
  return r;
}

/**
 * Sťahovanie vyvolané notifikáciou banky — len pre súhlasy, ktoré v nej prišli.
 *
 * Neznámy `consentId` sa ticho preskočí: banka posiela aj súhlasy, ktoré už
 * nemáme (staré, odvolané), a nie je to chyba.
 */
export async function syncPodlaSuhlasov(
  consentIds: string[],
  daysBack = DEFAULT_DAYS_BACK,
  /** Účty (external_account_id) podľa súhlasu — keď ich notifikácia menuje, ťahajú sa len ony. */
  uctyPodlaSuhlasu?: Map<string, string[]>,
) {
  if (!consentIds.length) return zhrnutie([]);
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: connections } = await supabaseAdmin
    .from("bank_connections")
    .select("*")
    .eq("provider", "tatrabanka")
    .eq("status", "connected")
    .in("consent_id", consentIds);

  const skutocne = await (
    await import("./testovacia-firma-banka.server")
  ).bezTestovacichFiriem(connections ?? [], "bank-sync");
  const results: SyncResult[] = [];
  for (const conn of skutocne) {
    const lenUcty = uctyPodlaSuhlasu?.get(conn.consent_id ?? "") ?? [];
    results.push(await syncPripojenie(supabaseAdmin, conn, daysBack, { lenUcty }));
  }

  const r = zhrnutie(results);
  console.log(
    `[bank-sync] z notifikácie: ${r.connections} pripojení, ${r.inserted} nových transakcií, ${r.failed} chýb`,
  );
  return r;
}
