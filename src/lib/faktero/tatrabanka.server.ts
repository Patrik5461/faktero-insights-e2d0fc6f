import { createHash } from "node:crypto";

/**
 * Tatra banka Premium API — Accounts v3.2.1
 * Read-only integration. OAuth2 confidential client + PKCE.
 *
 * Flow (overené priamo proti TB 2026-08-06):
 *   1. client_credentials token so scope=PREMIUM_AIS
 *   2. POST /v3/consents s tým tokenom → consentId
 *   3. redirect používateľa na /auth/oauth/v2/authorize so scope=PREMIUM_AIS:<consentId> + PKCE
 *   4. authorization_code + code_verifier → používateľský access_token
 *   5. GET /v3/accounts, GET /v5/accounts/<id>/transactions
 *
 * Pozor: base MUSÍ obsahovať /premium/. Cesta api.tatrabanka.sk/auth/oauth/v2
 * je PSD2 gateway — vyžaduje mTLS a Premium klienta nepozná.
 */

// TB_ENV=sandbox (default) → https://api.tatrabanka.sk/premium/sandbox
// TB_ENV=production        → https://api.tatrabanka.sk/premium/production
export function tbBase(): string {
  const env = (process.env.TB_ENV ?? "sandbox").toLowerCase();
  return env === "production" || env === "prod"
    ? "https://api.tatrabanka.sk/premium/production"
    : "https://api.tatrabanka.sk/premium/sandbox";
}
export function authBase(): string {
  return `${tbBase()}/auth/oauth/v2`;
}
// Verzia je súčasťou cesty zdroja (/v3/accounts, /v5/.../transactions),
// nie spoločným prefixom — preto tu žiadne /api/v1.
function apiBase(): string {
  return tbBase();
}

// AIS scope je pevný reťazec, NIE TB_SCOPE z env. TB má klientovi registrované
// PREMIUM_AIS, PREMIUM_PIS aj PREMIUM_PIS_CANC, ale authorize prijme naraz len
// jeden a pri AIS ho chce v tvare "PREMIUM_AIS:<consentId>" — čokoľvek iné
// (vrátane holého "PREMIUM_AIS") padne na invalid_scope.
const AIS_SCOPE = "PREMIUM_AIS";

export function isTatraConfigured(): boolean {
  return !!process.env.TB_CLIENT_ID && !!process.env.TB_CLIENT_SECRET;
}

/**
 * Canonical OAuth redirect_uri. MUST be byte-for-byte identical between
 * buildAuthorizeUrl() and exchangeCodeForToken() — TB rejects any mismatch
 * with 400 invalid_redirect_uri.
 * Priority:
 *   1. TB_REDIRECT_URI       (explicit override, wins over everything)
 *   2. APP_PUBLIC_URL        (canonical public origin of the app)
 *   3. `origin` fallback     (only used when neither env is set)
 */
export function getRedirectUri(origin?: string): string {
  const explicit = process.env.TB_REDIRECT_URI?.trim();
  if (explicit) return explicit;
  const base = process.env.APP_PUBLIC_URL?.replace(/\/$/, "") ?? origin?.replace(/\/$/, "");
  if (!base) throw new Error("APP_PUBLIC_URL not configured");
  return `${base}/api/public/tatrabanka/callback`;
}

/** PKCE pár. Verifier si musí volajúci odložiť — spotrebuje sa až pri výmene kódu. */
export function createPkcePair(): { verifier: string; challenge: string } {
  const verifier = base64Url(crypto.getRandomValues(new Uint8Array(32)));
  const digest = createHash("sha256").update(verifier).digest();
  return { verifier, challenge: base64Url(digest) };
}

function base64Url(buf: Uint8Array | Buffer): string {
  return Buffer.from(buf).toString("base64url");
}

/**
 * Servisný token (grant_type=client_credentials). Neslúži na čítanie dát —
 * /v3/accounts ho odmietne s TOKEN_INVALID — iba na správu consentov.
 */
export async function getClientCredentialsToken(): Promise<string> {
  const res = await fetch(`${authBase()}/token`, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Authorization: basicAuth(),
      Accept: "application/json",
    },
    body: new URLSearchParams({ grant_type: "client_credentials", scope: AIS_SCOPE }),
  });
  const txt = await res.text();
  if (!res.ok) throw new Error(`tb_client_credentials_failed: ${res.status} ${txt.slice(0, 300)}`);
  return JSON.parse(txt).access_token as string;
}

/**
 * Založí nový consent a vráti jeho id. Consent ide do scope authorize URL.
 *
 * combinedServiceIndicator sa dá nastaviť LEN pri vzniku súhlasu a TB ho
 * odporúča zapnúť, ak sa plánujú platby z účtov v iných bankách. Doplniť ho
 * neskôr by znamenalo, že každý zákazník musí súhlas udeliť odznova, preto ho
 * dávame rovno — PREMIUM_PIS máme od banky zaregistrované.
 */
export async function createConsent(): Promise<string> {
  const token = await getClientCredentialsToken();
  const res = await fetch(`${apiBase()}/v3/consents`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      Accept: "application/json",
      "X-Request-ID": crypto.randomUUID(),
    },
    body: JSON.stringify({ combinedServiceIndicator: true }),
  });
  const txt = await res.text();
  if (!res.ok) throw new Error(`tb_consent_failed: ${res.status} ${txt.slice(0, 300)}`);
  const consentId = JSON.parse(txt).consentId;
  if (!consentId) throw new Error(`tb_consent_missing_id: ${txt.slice(0, 200)}`);
  return consentId as string;
}

export function buildAuthorizeUrl(opts: {
  state: string;
  redirectUri: string;
  consentId: string;
  codeChallenge: string;
}): string {
  const params = new URLSearchParams({
    response_type: "code",
    client_id: process.env.TB_CLIENT_ID!,
    redirect_uri: opts.redirectUri,
    state: opts.state,
    // Bez consentId vráti TB invalid_scope, bez PKCE invalid_request.
    scope: `${AIS_SCOPE}:${opts.consentId}`,
    code_challenge: opts.codeChallenge,
    code_challenge_method: "S256",
  });
  return `${authBase()}/authorize?${params.toString()}`;
}

export type TokenResponse = {
  access_token: string;
  refresh_token?: string;
  expires_in: number;
  token_type: string;
  consent_id?: string;
};

export function basicAuth(): string {
  const id = process.env.TB_CLIENT_ID!;
  const secret = process.env.TB_CLIENT_SECRET!;
  return "Basic " + Buffer.from(`${id}:${secret}`).toString("base64");
}

export async function exchangeCodeForToken(
  code: string,
  redirectUri?: string,
  codeVerifier?: string,
): Promise<TokenResponse> {
  // ALWAYS use the canonical redirect_uri from env — must match buildAuthorizeUrl()
  // exactly (byte-for-byte), otherwise TB returns 400 invalid_redirect_uri.
  const canonical = getRedirectUri(redirectUri);
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    code,
    redirect_uri: canonical,
  });
  // PKCE: authorize prebehol s code_challenge, token teda musí niesť verifier.
  if (codeVerifier) body.set("code_verifier", codeVerifier);
  const res = await fetch(`${authBase()}/token`, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Authorization: basicAuth(),
      Accept: "application/json",
    },
    body,
  });
  const txt = await res.text();
  if (!res.ok) throw new Error(`token_exchange_failed: ${res.status} ${txt}`);
  return JSON.parse(txt);
}

export async function refreshAccessToken(refreshToken: string): Promise<TokenResponse> {
  const body = new URLSearchParams({
    grant_type: "refresh_token",
    refresh_token: refreshToken,
  });
  const res = await fetch(`${authBase()}/token`, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Authorization: basicAuth(),
      Accept: "application/json",
    },
    body,
  });
  const txt = await res.text();
  if (!res.ok) throw new Error(`token_refresh_failed: ${res.status} ${txt}`);
  return JSON.parse(txt);
}

/**
 * TB vracia na čítacích endpointoch občas 500 INTERNAL_ERROR aj vtedy, keď je
 * súhlas platný — overené na produkcii 2026-08-07, kde sa /v3/accounts striedavo
 * podarilo a nepodarilo pri nezmenenom tokene. Ten istý dotaz o chvíľu prejde,
 * takže dočasné chyby banky opakujeme, namiesto toho, aby ich videl používateľ.
 */
const RETRY_STATUSES = new Set([408, 429, 500, 502, 503, 504]);
const RETRY_DELAYS_MS = [700, 2000, 5000];

async function apiGet(path: string, accessToken: string, _consentId?: string | null) {
  // TB Premium API grants consent implicitly via the OAuth access_token.
  // Do NOT send Consent-ID — it's a PSD2 XS2A header and returns 404 here.
  // `path` môže byť aj absolútna URL (odkaz na ďalšiu stranu z _links.next).
  const url = path.startsWith("http") ? path : `${apiBase()}${path}`;

  for (let attempt = 0; ; attempt++) {
    // Nový X-Request-ID pri každom pokuse — banka ho berie ako identifikátor
    // požiadavky, opakovanie s tým istým by mohla vyhodnotiť ako duplicitu.
    const requestId = crypto.randomUUID();
    console.log(`[tatrabanka] GET ${url} (X-Request-ID=${requestId})`);
    const res = await fetch(url, {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: "application/json",
        "X-Request-ID": requestId,
      },
    });
    const txt = await res.text();
    if (res.ok) return JSON.parse(txt);

    const retriable = RETRY_STATUSES.has(res.status) && attempt < RETRY_DELAYS_MS.length;
    /*
     * „Earliest allowed dateFrom" nie je porucha — je to odpoveď na otázku, ako
     * ďaleko dozadu banka pustí, a volajúci sa hneď spýta znova s dátumom, ktorý
     * mu banka ponúkla. V chybovom logu to len robilo poplach, ktorý sa nedal
     * odlíšiť od skutočných zlyhaní.
     */
    const ocakavane = /Earliest allowed dateFrom/.test(txt);
    const sprava =
      `[tatrabanka] ${res.status} ${res.statusText} for ${url} — body: ${txt.slice(0, 300)}` +
      (retriable ? ` (pokus ${attempt + 1}, skúšam znova)` : "");
    if (ocakavane) console.log(sprava + " (očakávané, opakujem s dátumom od banky)");
    else console.error(sprava);
    if (!retriable) throw new Error(`tb_api_error: ${res.status} ${url} ${txt.slice(0, 500)}`);
    await new Promise((r) => setTimeout(r, RETRY_DELAYS_MS[attempt]));
  }
}

/**
 * Zruší súhlas na strane banky. Volá sa pri odpojení účtu — bez toho zostáva
 * súhlas v TB naďalej platný, aj keď ho v aplikácii už nemáme.
 * Autorizuje sa servisným (client_credentials) tokenom, nie tokenom používateľa.
 */
export async function revokeConsent(consentId: string): Promise<void> {
  const token = await getClientCredentialsToken();
  const res = await fetch(`${apiBase()}/v1/consents/${encodeURIComponent(consentId)}`, {
    method: "DELETE",
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/json",
      "X-Request-ID": crypto.randomUUID(),
    },
  });
  // 204 = zrušené. 404 znamená, že už neexistuje — pre nás rovnako dobré.
  if (!res.ok && res.status !== 404) {
    throw new Error(`tb_consent_revoke_failed: ${res.status} ${(await res.text()).slice(0, 200)}`);
  }
}

/**
 * Vynúti obnovu dát pre účty vedené mimo TB. Účty v TB sú vždy aktuálne, ostatné
 * banka obnovuje sama 4× denne (7-9, 13-15, 17-19, 22-24).
 *
 * Beží asynchrónne — vráti taskId a dáta doraz o chvíľu, takže hneď nasledujúce
 * čítanie ešte môže vrátiť staré hodnoty. Volať najviac raz za 30 s, častejšie
 * požiadavky banka ignoruje. PSU-IP-Address je povinná, user agent a OS sú
 * povinné pre VÚB, ČSOB a RBSK — preto to má zmysel len pri akcii používateľa.
 */
export async function refreshExternalBanks(
  accessToken: string,
  psu: { ip?: string | null; userAgent?: string | null; deviceOs?: string | null },
): Promise<string | null> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${accessToken}`,
    Accept: "application/json",
    "X-Request-ID": crypto.randomUUID(),
  };
  if (psu.ip) headers["PSU-IP-Address"] = psu.ip;
  if (psu.userAgent) headers["PSU-User-Agent"] = psu.userAgent;
  if (psu.deviceOs) headers["PSU-Device-OS"] = psu.deviceOs;

  const res = await fetch(`${apiBase()}/v3/refresh`, { method: "PUT", headers });
  const txt = await res.text();
  if (!res.ok) {
    // Obnova je len vylepšenie — keď zlyhá, synchronizácia musí bežať ďalej.
    console.error(`[tatrabanka] refresh zlyhal: ${res.status} ${txt.slice(0, 200)}`);
    return null;
  }
  try {
    return JSON.parse(txt).taskId ?? null;
  } catch {
    return null;
  }
}

export type TbAccount = {
  external_account_id: string;
  iban: string | null;
  account_name: string | null;
  currency: string;
  /** Disponibilný zostatok — číslo, ktoré klient vidí v banke. */
  balance: number;
  /** Zaúčtovaný zostatok; null, keď ho banka pri účte neposlala. */
  booked_balance: number | null;
};

/**
 * Poradie, v akom sa zo zoznamu zostatkov vyberá ten disponibilný a ten
 * zaúčtovaný. Banka posiela pole a **jeho poradie nie je záväzné** — pôvodné
 * „vezmi prvý, čo sa podobá" preto pri účte v ČSOB vybralo `interimBooked`
 * (4 593,78 €), hoci v banke svieti `interimAvailable` (204 575,08 €).
 */
const DISPONIBILNE = ["interimAvailable", "expected", "forwardAvailable", "closingAvailable"];
const ZAUCTOVANE = ["interimBooked", "closingBooked", "openingBooked"];

function podlaTypu(balances: any[], typy: string[]): any | null {
  for (const typ of typy) {
    const najdene = balances.find(
      (b) => String(b?.balanceType ?? "").toLowerCase() === typ.toLowerCase(),
    );
    if (najdene) return najdene;
  }
  return null;
}

function suma(b: any | null): number | null {
  if (!b) return null;
  const raw = b.balanceAmount?.amount ?? b.amount;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

/** Z poľa zostatkov vyberie disponibilný, zaúčtovaný a menu. */
export function vyberZostatky(balances: any[]): {
  balance: number;
  booked_balance: number | null;
  currency: string | null;
} {
  const zoznam = Array.isArray(balances) ? balances : [];
  const disponibilny = podlaTypu(zoznam, DISPONIBILNE);
  const zauctovany = podlaTypu(zoznam, ZAUCTOVANE);
  // Keď banka pošle typ, ktorý nepoznáme, radšej ho použijeme, než ukázať nulu.
  const nahradny = disponibilny ?? zauctovany ?? zoznam[0] ?? null;
  const disp = suma(disponibilny) ?? suma(nahradny) ?? 0;
  const book = suma(zauctovany);
  const zdroj = disponibilny ?? nahradny ?? zauctovany;
  return {
    balance: disp,
    booked_balance: book,
    currency: zdroj?.balanceAmount?.currency ?? zdroj?.currency ?? null,
  };
}

export async function fetchAccounts(
  accessToken: string,
  consentId?: string | null,
): Promise<TbAccount[]> {
  // withBalance=true — bez neho nie je zaručené, že TB zostatky vôbec pošle.
  const json = await apiGet("/v3/accounts?withBalance=true", accessToken, consentId);
  const accounts: any[] = json.accounts ?? json.Accounts ?? [];
  return accounts.map((a: any) => {
    const zostatky = vyberZostatky(a.balances ?? []);
    // Accounts v3 nesie IBAN a menu v accountReference, nie na koreni objektu.
    const ref = a.accountReference ?? {};
    return {
      external_account_id: a.accountId ?? a.resourceId ?? a.id ?? ref.iban ?? a.iban,
      iban: ref.iban ?? a.iban ?? null,
      account_name: a.displayName ?? a.name ?? a.product ?? a.ownerName ?? null,
      currency: ref.currency ?? a.currency ?? zostatky.currency ?? "EUR",
      balance: zostatky.balance,
      booked_balance: zostatky.booked_balance,
    };
  });
}

export type TbTransaction = {
  transaction_reference: string | null;
  booking_date: string; // YYYY-MM-DD
  amount: number;
  currency: string;
  variable_symbol: string | null;
  counterparty: string | null;
  /** IBAN protistrany — pri výdaji príjemca, pri príjme platiteľ. */
  counterparty_iban: string | null;
  description: string | null;
};

export async function fetchTransactions(
  accessToken: string,
  externalAccountId: string,
  consentId?: string | null,
  daysBack = 90,
): Promise<TbTransaction[]> {
  const dateFrom = new Date();
  dateFrom.setDate(dateFrom.getDate() - daysBack);
  const fromStr = dateFrom.toISOString().slice(0, 10);

  // Transakcie sú v5 (účty v3). `dateTo` sa pri dopyte na aktuálne transakcie
  // podľa dokumentácie nevypĺňa. `page` funguje len pre účty mimo TB, preto ho
  // neposielame — stránkuje sa nasledovaním odkazu _links.next, ktorý si už
  // správnu formu (page alebo entryReferenceFrom) nesie sám.
  let next: string | null =
    `/v5/accounts/${encodeURIComponent(externalAccountId)}/transactions?dateFrom=${fromStr}&pageSize=200`;

  const booked: any[] = [];
  /*
   * Poistka proti nekonečnej slučke, keby banka vracala next donekonečna.
   * Pri 25 stranách sa rušný účet zastavil presne na 5 000 pohyboch a chýbal
   * mu pol rok histórie — a nikde to nebolo vidieť, lebo orezaná odpoveď
   * vyzerá presne ako úplná.
   */
  for (let page = 0; next && page < 100; page++) {
    const json: any = await apiGet(next, accessToken, consentId).catch((e: any) => {
      /*
       * Ako ďaleko dozadu banka pustí, sa dopredu nedá zistiť — pri každom účte
       * je to inak a povie to až v chybe ("Earliest allowed dateFrom is …").
       * Namiesto hádania sa teda pýtame smelo a keď nás odbije, zopakujeme to
       * s dátumom, ktorý sama ponúkla.
       */
      const m = /Earliest allowed dateFrom is (\d{4}-\d{2}-\d{2})/.exec(String(e?.message ?? ""));
      if (page > 0 || !m) throw e;
      return apiGet(
        next!.replace(/dateFrom=\d{4}-\d{2}-\d{2}/, `dateFrom=${m[1]}`),
        accessToken,
        consentId,
      );
    });
    const batch: any[] = json.transactions?.booked ?? json.booked ?? json.transactions ?? [];
    booked.push(...batch);
    const href = json._links?.next?.href;
    next =
      href && batch.length > 0
        ? String(href)
            .replace(/&&/g, "&")
            .replace(/['"]+$/, "")
        : null;
  }
  // Nezaúčtované transakcie sa v čase ešte menia (aj ich id), takže by sme si
  // nimi zaniesli duplicity. Berieme len BOOKED; ak stav nepríde, berieme tiež.
  const settled = booked.filter(
    (t: any) => !t.transactionState || /booked/i.test(t.transactionState),
  );

  return settled.map((t: any) => {
    const amt = Number(t.transactionAmount?.amount ?? t.amount ?? 0);
    const cur = t.transactionAmount?.currency ?? t.currency ?? "EUR";
    const vs =
      t.remittanceInformationStructured?.variableSymbol ??
      t.variableSymbol ??
      extractVS(t.remittanceInformationUnstructured ?? "");
    /*
      Protistrana je pri platbe von príjemca (creditor), pri platbe dnu platiteľ
      (debtor). Predtým sa bral vždy najprv creditor — pri príchodzej platbe je
      to vlastná firma (Jarmila 16. 12. 2026: PALIERA namiesto MaxiTicket).
    */
    const counter =
      (amt < 0 ? (t.creditorName ?? t.debtorName) : (t.debtorName ?? t.creditorName)) ??
      t.counterPartyName ??
      null;
    const protiucet =
      (amt < 0
        ? (t.creditorAccount?.iban ?? t.debtorAccount?.iban)
        : (t.debtorAccount?.iban ?? t.creditorAccount?.iban)) ?? null;
    return {
      transaction_reference: t.transactionId ?? t.entryReference ?? null,
      booking_date: (t.bookingDate ?? t.valueDate ?? new Date().toISOString()).slice(0, 10),
      amount: amt,
      currency: cur,
      variable_symbol: vs ? String(vs) : null,
      counterparty: counter,
      counterparty_iban: protiucet ? String(protiucet).replace(/\s+/g, "").toUpperCase() : null,
      description: t.remittanceInformationUnstructured ?? t.additionalInformation ?? null,
    };
  });
}

function extractVS(text: string): string | null {
  const m = /VS[:\s]*([0-9]{1,10})/i.exec(text);
  return m ? m[1] : null;
}

/**
 * Suggest matching invoice for a transaction.
 * Rules (in order, do NOT auto-apply): variable symbol match, invoice number match, amount match.
 * Returns invoice id or null. Caller decides whether to persist.
 */
export function suggestMatch(
  tx: { amount: number; variable_symbol: string | null; description: string | null },
  invoices: Array<{
    id: string;
    invoice_number: string;
    total: number;
    variable_symbol?: string | null;
  }>,
): string | null {
  if (tx.variable_symbol) {
    const byVs = invoices.find(
      (i) => i.variable_symbol && i.variable_symbol === tx.variable_symbol,
    );
    if (byVs) return byVs.id;
  }
  const desc = tx.description ?? "";
  const byNum = invoices.find((i) => i.invoice_number && desc.includes(i.invoice_number));
  if (byNum) return byNum.id;
  const byAmt = invoices.find((i) => Math.abs(Number(i.total) - tx.amount) < 0.005);
  if (byAmt) return byAmt.id;
  return null;
}

/**
 * Zapíše účty z banky k pripojeniu bez toho, aby vznikli duplikáty.
 *
 * Páruje sa **podľa IBAN**, nie podľa `external_account_id`: identita účtu je
 * IBAN, kým `accountId` je viazané na súhlas a po jeho obnove sa môže zmeniť.
 * Keby sa páralo podľa neho, po obnove súhlasu by vznikli druhé kópie účtov
 * a transakcie aj výpisy by ostali visieť na tých starých.
 *
 * Účet, ktorý banka v zozname vydala, banka pozná — prípadná značka
 * `unavailable_since` (NO_ACCOUNT, „nie je v súhlase“) sa tým maže. Bez toho
 * ostal účet po obnove súhlasu odpojený navždy, lebo nočný beh účty so
 * značkou preskakuje (bager expres 12.–30. 12. 2026: VÚB aj ČSOB banka
 * vydávala, pohyby sa ale nesťahovali).
 */
export async function upsertBankAccounts(
  companyId: string,
  connectionId: string,
  accounts: Array<{
    external_account_id: string;
    iban: string | null;
    account_name: string | null;
    currency: string;
    balance: number;
    booked_balance?: number | null;
  }>,
): Promise<{ updated: number; inserted: number; skipped: number }> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  /*
    Poradie je pevné (najstarší účet prvý), aby pri dvoch uložených účtoch s tým
    istým IBAN-om vyhral vždy ten istý — a druhý sa nikdy neprepojil na to isté
    `external_account_id` (pohyby by sa sťahovali dvakrát). Ten druhý označí
    `oznacUctyMimoSuhlasu` ako zdvojený.
  */
  const { data: known } = await supabaseAdmin
    .from("bank_accounts")
    .select("id, iban, external_account_id, unavailable_reason, created_at")
    .eq("bank_connection_id", connectionId)
    .order("created_at", { ascending: true })
    .order("id", { ascending: true });

  let updated = 0;
  let inserted = 0;
  let skipped = 0;
  const pouzite = new Set<string>();
  for (const a of accounts) {
    const match = najdiUlozenyUcet(
      ((known ?? []) as any[]).filter((k) => !pouzite.has(k.id)),
      a,
    ) as any;
    const values = {
      external_account_id: a.external_account_id,
      iban: a.iban,
      account_name: a.account_name,
      currency: a.currency,
      balance: a.balance,
      booked_balance: a.booked_balance ?? null,
      last_synced_at: new Date().toISOString(),
    };
    if (match) {
      pouzite.add(match.id);
      /*
        Účet, ktorý banka vydala, banka pozná — značka nedostupnosti padá.
        Okrem účtu inej firmy: ten ostane označený, inak by sa do tejto firmy
        sťahovali cudzie pohyby (ČSOB …3447 v bager expres).
      */
      const iban = a.iban ?? match.iban ?? null;
      const cudzi =
        jeDovodCudziUcet(match.unavailable_reason) ||
        (await ibanMaInaFirma(supabaseAdmin, companyId, iban));
      const { error } = await supabaseAdmin
        .from("bank_accounts")
        .update({
          ...values,
          iban,
          ...(cudzi
            ? jeDovodCudziUcet(match.unavailable_reason)
              ? {}
              : { unavailable_since: new Date().toISOString(), unavailable_reason: DOVOD_CUDZI_UCET }
            : { unavailable_since: null, unavailable_reason: null }),
        })
        .eq("id", match.id);
      if (error)
        console.error(`[bank] účet …${String(iban ?? "").slice(-4)} sa nepodarilo uložiť: ${error.message}`);
      else updated++;
    } else {
      /*
        Súhlas banky (multibanking TB) nesie všetky účty osoby, ktorá ho dala —
        aj účty iných jej firiem. Účet, ktorého IBAN už má vo Fakteri iná
        (nezmazaná) firma, sa nepridá (16. 12. 2026: účet BÝVAJLEPŠIE sa
        objavil v bager expres a jej účtovníčky videli cudzie pohyby).
      */
      if (await ibanMaInaFirma(supabaseAdmin, companyId, a.iban)) {
        console.warn(
          `[bank] účet …${String(a.iban).slice(-4)} patrí inej firme vo Fakteri — do firmy ${companyId} sa nepridáva`,
        );
        skipped++;
        continue;
      }
      const { error } = await supabaseAdmin
        .from("bank_accounts")
        .insert({ company_id: companyId, bank_connection_id: connectionId, ...values });
      if (error)
        console.error(`[bank] účet …${String(a.iban ?? "").slice(-4)} sa nepodarilo pridať: ${error.message}`);
      else inserted++;
    }
  }
  return { updated, inserted, skipped };
}

/** IBAN bez medzier a veľkými písmenami — tak ho porovnávame všade. */
export function normIban(iban: string | null | undefined): string {
  return String(iban ?? "").replace(/\s+/g, "").toUpperCase();
}

/**
 * Uložený účet pripojenia, ktorý zodpovedá účtu z banky: najprv podľa IBAN
 * (bez medzier, veľkými), až potom podľa `external_account_id` (karta bez
 * IBAN-u). Podľa IBAN preto, že `accountId` sa po obnove súhlasu môže zmeniť.
 */
export function najdiUlozenyUcet<T extends { iban: string | null; external_account_id: string | null }>(
  known: T[],
  a: { iban: string | null; external_account_id: string },
): T | undefined {
  const iban = normIban(a.iban);
  return (
    (iban ? known.find((k) => normIban(k.iban) === iban) : undefined) ??
    known.find((k) => k.external_account_id === a.external_account_id)
  );
}

/**
 * Dôvod pri účte, ktorý súhlas banky nevydal. Ukazuje sa pri účte a ide do
 * e-mailovej pripomienky — tá ho spozná podľa slova „nepozná“.
 */
export const DOVOD_MIMO_SUHLASU =
  "Banka účet nepozná — nie je v súhlase. Kliknite na Obnoviť súhlas a pri prihlásení do Tatra banky tento účet zaškrtnite.";

/**
 * Účet, ktorý nepatrí tejto firme (IBAN má vo Fakteri iná firma, alebo ho tak
 * ručne označil admin). Načítanie účtov z banky mu značku nezmaže.
 */
export const DOVOD_CUDZI_UCET =
  "Účet nepatrí tejto firme — pohyby sa sem nesťahujú. Ak je to omyl, napíšte nám.";
export function jeDovodCudziUcet(dovod: string | null | undefined): boolean {
  return /^Účet nepatrí tejto firme/.test(String(dovod ?? ""));
}

/** Druhý uložený účet s tým istým IBAN-om v tom istom pripojení. */
export const DOVOD_ZDVOJENY =
  "Zdvojený účet — ten istý IBAN je v tomto pripojení ešte raz, pohyby sa sťahujú do staršieho z nich.";

/**
 * Uložené účty pripojenia, ktoré banka v zozname účtov nevydala. Keď banka
 * nevydala nič (prázdny zoznam — súhlas je preč alebo banka zakopla), nevraciame
 * nič: radšej neoznačiť, než označiť všetko naraz.
 */
export function uctyMimoSuhlasu<T extends { iban: string | null; external_account_id: string | null }>(
  nase: T[],
  vydane: { iban: string | null; external_account_id: string }[],
): T[] {
  if (!vydane.length) return [];
  const iban = new Set(vydane.map((a) => normIban(a.iban)).filter(Boolean));
  // Účet bez IBAN-u (karta) sa neoznačuje — podľa id sa spoľahlivo spárovať nedá.
  return nase.filter((u) => normIban(u.iban) && !iban.has(normIban(u.iban)));
}

/**
 * Ďalšie uložené účty s IBAN-om, ktorý už má v pripojení starší účet (poradie
 * `nase` musí byť od najstaršieho, ako v `upsertBankAccounts`).
 */
export function zdvojeneUcty<T extends { iban: string | null }>(nase: T[]): T[] {
  const videne = new Set<string>();
  return nase.filter((u) => {
    const i = normIban(u.iban);
    if (!i) return false;
    if (videne.has(i)) return true;
    videne.add(i);
    return false;
  });
}

/**
 * Účty pripojenia, ktoré súhlas banky nevydal, označí ako nedostupné s jasným
 * dôvodom (pôvodný dátum značky ostáva). Vracia posledné 4 číslice IBAN pre
 * hlášku na obrazovke.
 */
export async function oznacUctyMimoSuhlasu(
  db: any,
  connectionId: string,
  vydane: { iban: string | null; external_account_id: string }[],
): Promise<string[]> {
  const { data: nase } = await db
    .from("bank_accounts")
    .select("id, iban, external_account_id, unavailable_since, unavailable_reason, created_at")
    .eq("bank_connection_id", connectionId)
    .order("created_at", { ascending: true })
    .order("id", { ascending: true });
  const riadky = (nase ?? []) as {
    id: string;
    iban: string | null;
    external_account_id: string | null;
    unavailable_since: string | null;
    unavailable_reason: string | null;
  }[];
  const mimo = uctyMimoSuhlasu(riadky, vydane);
  const zdvojene = vydane.length ? zdvojeneUcty(riadky).filter((u) => !mimo.includes(u)) : [];
  const oznac = async (u: (typeof riadky)[number], dovod: string) => {
    // Účet inej firmy si svoj dôvod nechá; hotové sa nepreznačuje.
    if (jeDovodCudziUcet(u.unavailable_reason)) return;
    if (u.unavailable_since && u.unavailable_reason === dovod) return;
    const { error } = await db
      .from("bank_accounts")
      .update({ unavailable_since: u.unavailable_since ?? new Date().toISOString(), unavailable_reason: dovod })
      .eq("id", u.id);
    if (error) console.error(`[bank] účet …${normIban(u.iban).slice(-4)} sa nepodarilo označiť: ${error.message}`);
  };
  for (const u of mimo) await oznac(u, DOVOD_MIMO_SUHLASU);
  for (const u of zdvojene) await oznac(u, DOVOD_ZDVOJENY);
  return mimo.map((u) => normIban(u.iban).slice(-4)).filter(Boolean);
}

/**
 * Má IBAN vo Fakteri iná firma? (Bez IBAN-u — napr. karta — nie.) Zmazaná
 * firma sa maže aj s účtami, takže sa jej účty nepočítajú. Pri chybe dotazu
 * sa účet pridá ako doteraz (radšej chýbajúca stráž než chýbajúci účet).
 */
export async function ibanMaInaFirma(db: any, companyId: string, iban: string | null): Promise<boolean> {
  const cisty = String(iban ?? "").replace(/\s+/g, "").toUpperCase();
  if (!cisty) return false;
  const { data, error } = await db
    .from("bank_accounts")
    .select("company_id")
    .eq("iban", cisty)
    .neq("company_id", companyId)
    .limit(1);
  if (error) {
    console.warn(`[bank] kontrola IBAN …${cisty.slice(-4)} zlyhala: ${error.message}`);
    return false;
  }
  return Boolean(data?.length);
}
