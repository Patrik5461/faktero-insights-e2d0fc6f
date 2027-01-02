/**
 * ePošták Enterprise API client (Faktero).
 *
 * Implements the four core endpoints required for SK eFaktúra 2027:
 *   - POST /api/v1/auth/token              (JWT, 15 min, cached in memory)
 *   - POST /api/v1/documents/send          (Bearer + X-Firm-Id + Idempotency-Key)
 *   - GET  /api/v1/documents/{id}/status
 *   - GET  /api/v1/inbound/documents
 *   - GET  /api/v1/peppol/participants/resolve
 *
 * Server-only: never import from the client bundle.
 */
import { vsetkoAkoData } from "../strankovanie";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  registerEfakturaProvider,
  type EfakturaProvider,
  type DeliveryRequest,
  type DeliveryResult,
  type LookupResult,
} from "./peppol-provider.server";
import { peppolId, schemaZId } from "./peppol-id";
import { organizaciaZCertifikatu } from "./efaktura-odberatela";
import { sUctomFaktury } from "@/lib/faktero/platobny-ucet";
import { createHash } from "node:crypto";
import { zastavAkTestovacia } from "@/lib/faktero/testovacia-firma.server";
import {
  KLUC_ODPOVEDE_ODBERATELA,
  maOdpovedOdberatela,
  ulozenaOdpoved,
  zmenaDorucenia,
  type OdpovedOdberatelaZaznam,
} from "./odpoved-odberatela";

/** Hláška, keď testovacia firma skúsi poslať eFaktúru (kľúč prekladu = text). */
export const HLASKA_TESTOVACIA_EFAKTURA = "Testovacia firma — eFaktúra sa neodoslala (náhľad).";

// ─── Config ──────────────────────────────────────────────────────────────────

/**
 * Testovacie prostredie ePoštáka (`dev.epostak.sk`) doklad prijme a tvári sa
 * ako odoslaný, ale do skutočnej siete Peppol nikdy nejde. Rozhranie to musí
 * povedať nahlas — inak by človek veril, že odberateľ faktúru dostal.
 */
export function jeTestovaciRezim(): boolean {
  return (process.env.EPOSTAK_ENV ?? "sandbox").toLowerCase() !== "production";
}

/** Adresa API ePoštáka, kam pôjdu volania (nočná kontrola si ju overuje). */
export function epostakBaseUrl(): string {
  return jeTestovaciRezim() ? "https://dev.epostak.sk" : "https://epostak.sk";
}

function getConfig() {
  const env = jeTestovaciRezim() ? "sandbox" : "production";
  const baseUrl = epostakBaseUrl();
  const clientId = process.env.EPOSTAK_CLIENT_ID;
  const clientSecret = process.env.EPOSTAK_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    throw new Error(
      "ePošták nie je nakonfigurovaný — chýba EPOSTAK_CLIENT_ID alebo EPOSTAK_CLIENT_SECRET.",
    );
  }
  return { baseUrl, clientId, clientSecret, env };
}

// ─── Token cache ─────────────────────────────────────────────────────────────

type TokenCache = { token: string; expiresAt: number };
/** JWT podľa `client_id` — hlavný integrátorský kľúč aj kľúče viazané na firmu. */
const tokeny = new Map<string, TokenCache>();
const tokenyBeziace = new Map<string, Promise<string>>();

async function tokenPreKluc(clientId: string, clientSecret: string): Promise<string> {
  const now = Date.now();
  const ulozeny = tokeny.get(clientId);
  if (ulozeny && ulozeny.expiresAt > now + 60_000) return ulozeny.token;
  const bezi = tokenyBeziace.get(clientId);
  if (bezi) return bezi;

  const { baseUrl } = getConfig();
  const beh = (async () => {
    try {
      const res = await fetch(`${baseUrl}/api/v1/auth/token`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          grant_type: "client_credentials",
          client_id: clientId,
          client_secret: clientSecret,
        }),
      });
      if (!res.ok) {
        const body = await res.text().catch(() => "");
        throw new Error(`ePošták auth zlyhal (${res.status}): ${body.slice(0, 300)}`);
      }
      const json = (await res.json()) as {
        access_token?: string;
        token?: string;
        expires_in?: number;
      };
      const token = json.access_token ?? json.token;
      if (!token) throw new Error("ePošták auth: chýbajúci access_token v odpovedi.");
      const ttlSeconds = json.expires_in ?? 15 * 60;
      tokeny.set(clientId, { token, expiresAt: Date.now() + ttlSeconds * 1000 });
      return token;
    } finally {
      tokenyBeziace.delete(clientId);
    }
  })();
  tokenyBeziace.set(clientId, beh);
  return beh;
}

/**
 * Get a valid JWT for the main integrator key. Cached in-memory; refreshes ~60 s before expiry.
 */
export async function getEPostakToken(): Promise<string> {
  const { clientId, clientSecret } = getConfig();
  return tokenPreKluc(clientId, clientSecret);
}

/** Force-invalidate cached token (e.g. after 401). */
export function resetEPostakToken(clientId?: string): void {
  if (clientId) tokeny.delete(clientId);
  else tokeny.clear();
}

// ─── Kľúče viazané na firmu (eFaktúra „len odosielanie“) ────────────────────

/*
  Firma s onboardingom „iba odosielanie“ dostane od ePoštáka vlastný kľúč
  viazaný na ňu (`scopedFirmId`, oprávnenia documents:send a documents:read).
  Volania za takú firmu idú s ním; hlavný kľúč len pre to, čo kľúč firmy
  nesmie (napr. webhooky). Bez kľúča firmy sa ide hlavným kľúčom s
  `X-Firm-Id` ako doteraz.
*/
type KlucFirmy = { clientId: string; secret: string };
const kluceFiriem = new Map<string, { kluc: KlucFirmy | null; platiDo: number }>();

async function klucFirmy(firmId: string): Promise<KlucFirmy | null> {
  const ulozeny = kluceFiriem.get(firmId);
  if (ulozeny && ulozeny.platiDo > Date.now()) return ulozeny.kluc;
  let kluc: KlucFirmy | null = null;
  try {
    const { data } = await (supabaseAdmin as any)
      .from("efaktura_odosielanie_ziadosti")
      .select("kluc_client_id, kluc_sifrovany")
      .eq("epostak_firm_id", firmId)
      .eq("stav", "active")
      .maybeSingle();
    if (data?.kluc_client_id && data?.kluc_sifrovany) {
      const { decryptSecret } = await import("../payment-crypto.server");
      kluc = { clientId: data.kluc_client_id, secret: decryptSecret(data.kluc_sifrovany) };
    }
  } catch {
    kluc = null;
  }
  kluceFiriem.set(firmId, { kluc, platiDo: Date.now() + 5 * 60_000 });
  return kluc;
}

/** Po vytvorení alebo zrušení kľúča firmy — nech sa hneď načíta znova. */
export function zabudniKlucFirmy(firmId?: string): void {
  if (firmId) kluceFiriem.delete(firmId);
  else kluceFiriem.clear();
}

// ─── HTTP helper ─────────────────────────────────────────────────────────────

type FetchOpts = {
  method?: string;
  firmId?: string;
  idempotencyKey?: string;
  body?: unknown;
  query?: Record<string, string | number | undefined>;
  /** Vždy hlavným integrátorským kľúčom, aj keď má firma vlastný kľúč (webhooky, správa). */
  hlavnyKluc?: boolean;
  /**
   * Odpoveď nesie tajomstvo (napr. migračný kód) — pri chybe sa telo odpovede
   * nevypíše do logu ani nepriloží k chybe; ostane len stav a text chyby.
   */
  tajnaOdpoved?: boolean;
  /** Strop na jednu požiadavku (ms) — interaktívne overenia nesmú visieť. */
  timeoutMs?: number;
};

/**
 * Stiahne UBL ako čistý text.
 *
 * `epostakFetch` odpoveď rozoberá ako JSON, čo by na XML spadlo — a odkaz na
 * UBL chodí ako celá adresa, nie ako cesta.
 */
async function epostakFetchText(url: string, firmId: string): Promise<string> {
  const jwt = await getEPostakToken();
  const r = await fetch(url, {
    headers: { authorization: `Bearer ${jwt}`, "X-Firm-Id": firmId },
    signal: AbortSignal.timeout(20_000),
  });
  if (!r.ok) throw new Error(`UBL sa nepodarilo stiahnuť (${r.status}).`);
  return await r.text();
}

/*
  ePošták vracia chybu ako `{ error: { code, message, message_sk } }`. Čítali sme
  len `message` na vrchu, takže z každej chyby ostalo holé „HTTP 422" a nedalo sa
  zistiť, čo mu prekáža.
*/
export function chybaEPostaka(parsed: unknown, status: number): string {
  if (typeof parsed === "string" && parsed.trim()) return parsed.slice(0, 300);
  const p = (parsed && typeof parsed === "object" ? parsed : {}) as any;
  const e = p.error && typeof p.error === "object" ? p.error : p;
  if (e.code === "DUPLICATE_INVOICE_NUMBER") {
    return "ePošták už má odoslanú faktúru s týmto číslom. Odoslanú faktúru nemožno poslať znova pod tým istým číslom — vystavte opravný doklad alebo faktúru s novým číslom.";
  }
  const text = e.message_sk || e.message || (typeof p.error === "string" ? p.error : "");
  if (text) return e.code ? `${text} (${e.code})` : text;
  return `HTTP ${status}`;
}

async function epostakFetch<T>(path: string, opts: FetchOpts = {}): Promise<T> {
  const { baseUrl } = getConfig();
  const url = new URL(`${baseUrl}${path}`);
  if (opts.query) {
    for (const [k, v] of Object.entries(opts.query)) {
      if (v !== undefined && v !== null) url.searchParams.set(k, String(v));
    }
  }

  const doRequest = async (token: string) => {
    const headers: Record<string, string> = {
      Authorization: `Bearer ${token}`,
      Accept: "application/json",
    };
    if (opts.firmId) headers["X-Firm-Id"] = opts.firmId;
    if (opts.idempotencyKey) headers["Idempotency-Key"] = opts.idempotencyKey;
    if (opts.body !== undefined) headers["Content-Type"] = "application/json";

    return fetch(url.toString(), {
      method: opts.method ?? "GET",
      headers,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      ...(opts.timeoutMs ? { signal: AbortSignal.timeout(opts.timeoutMs) } : {}),
    });
  };

  const kluc = opts.firmId && !opts.hlavnyKluc ? await klucFirmy(opts.firmId) : null;
  const ziskaj = () => (kluc ? tokenPreKluc(kluc.clientId, kluc.secret) : getEPostakToken());
  let token = await ziskaj();
  let res = await doRequest(token);
  if (res.status === 401) {
    resetEPostakToken(kluc?.clientId ?? getConfig().clientId);
    token = await ziskaj();
    res = await doRequest(token);
  }
  /*
    Kľúč firmy má len documents:send a documents:read. Čo pod ne nespadá
    (napr. overenie príjemcu mimo /documents), skúsi sa raz hlavným kľúčom.
  */
  if (kluc && (res.status === 401 || res.status === 403) && !path.startsWith("/api/v1/documents")) {
    res = await doRequest(await getEPostakToken());
  }

  const text = await res.text();
  let parsed: unknown = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = text;
    }
  }

  if (!res.ok) {
    // Pri tajnej odpovedi ani surový text (nie JSON) nejde do správy chyby.
    const msg =
      opts.tajnaOdpoved && typeof parsed === "string"
        ? `HTTP ${res.status}`
        : chybaEPostaka(parsed, res.status);
    // Firma a druh kľúča do logu — pri opakovanom 401 inak nevedno, čí kľúč neplatí.
    console.error(
      `[epostak] ${opts.method ?? "GET"} ${path} → ${res.status} (firma ${opts.firmId ?? "—"}, kľúč ${kluc ? "firmy" : "hlavný"})`,
      opts.tajnaOdpoved ? "(telo odpovede sa nevypisuje)" : text.slice(0, 1000),
    );
    const err = new Error(`ePošták ${path} zlyhal: ${msg}`) as Error & {
      status?: number;
      response?: unknown;
      kod?: string;
    };
    err.status = res.status;
    if (!opts.tajnaOdpoved) err.response = parsed;
    const kodChyby = (parsed as any)?.error?.code;
    if (typeof kodChyby === "string") err.kod = kodChyby;
    throw err;
  }

  return parsed as T;
}

// ─── Public API ──────────────────────────────────────────────────────────────

export type SendEfakturaResult = {
  documentId: string;
  status: string;
  providerResponse: unknown;
  /** Varovania kontroly pred odoslaním — odoslaniu nebránili. */
  varovania?: import("./kontrola-odoslania").NalezOdoslania[];
};

/**
 * Send an invoice as eFaktúra via ePošták.
 * Persists progress to `efaktura_documents` + `efaktura_deliveries`.
 */
export async function sendEfaktura(
  invoiceId: string,
  firmEpostakId: string,
  /**
   * Prílohy (BG-24). Bez volieb ide PDF faktúry vždy — aj z automatických
   * ciest; vlastné prílohy dokladu len vybrané v okne odoslania.
   */
  volbyPriloh: import("./prilohy-efaktury.server").VolbyPriloh = {},
  /** Odoslať so starším dátumom vystavenia — len keď sa zmeniť nedá (zámok obdobia, export). */
  volby: {
    potvrdenyStaryDatum?: boolean;
    /**
     * Nový pokus po chybe, ktorú ePošták drží pod rovnakým kľúčom (rovnaké telo
     * = rovnaký Idempotency-Key = vráti uloženú chybu). Pridá sa ku kľúču.
     */
    novyPokus?: string;
  } = {},
): Promise<SendEfakturaResult> {
  // 1) Load invoice + items + company
  const { data: invoiceRow, error: invErr } = await supabaseAdmin
    .from("invoices")
    .select("*")
    .eq("id", invoiceId)
    .maybeSingle();
  if (invErr) throw invErr;
  if (!invoiceRow) throw new Error("Faktúra nenájdená.");
  // Ručné Peppol ID z karty odberateľa (`customers.peppol_id`) má prednosť pred DIČ.
  const invoice = await (
    await import("./peppol-odberatela.server")
  ).sPeppolIdOdberatela(invoiceRow as typeof invoiceRow & { customer_peppol_id?: string | null });
  // Testovacia firma nikdy neposiela do siete Peppol (pokrýva web, appku, API aj cron).
  await zastavAkTestovacia(invoice.company_id, HLASKA_TESTOVACIA_EFAKTURA);
  // Po skončení predplatného sa eFaktúra neodošle — rovnako pre web, appku, API aj cron.
  await (await import("../active-check.server")).assertOdoslaniePovolene(invoice.company_id);
  // Schvaľovanie: odoslať až po schválení, ak si to firma zapla.
  await (await import("../schvalovanie.server")).overOdoslanie(invoice.company_id, invoiceId);
  // Prvé odoslanie len s dnešným dátumom vystavenia (rovnako ako e-mailom).
  await (
    await import("../datum-vystavenia.server")
  ).overDatumPredOdoslanim(invoiceId, invoice.company_id, volby.potvrdenyStaryDatum);

  const [{ data: items, error: itemsErr }, { data: company, error: compErr }, { data: profile }] =
    await Promise.all([
      supabaseAdmin
        .from("invoice_items")
        .select("*")
        .eq("invoice_id", invoiceId)
        .order("position", { ascending: true }),
      supabaseAdmin.from("companies").select("*").eq("id", invoice.company_id).maybeSingle(),
      supabaseAdmin
        .from("efaktura_profiles")
        .select("*")
        .eq("company_id", invoice.company_id)
        .maybeSingle(),
    ]);
  if (itemsErr) throw itemsErr;
  if (compErr) throw compErr;
  if (!company) throw new Error("Firma nenájdená.");

  /*
    Adresovanie príjemcu. Predtým sa skladalo `9944:<IČ DPH>` — overené proti
    ePoštákovi to nenájde nikoho (`not_registered`), zatiaľ čo `0245:<DIČ>` je
    `sendable`. Chybné adresovanie by sa pritom prejavilo až tým, že faktúra
    nikam nedorazí, tak je výpočet na jednom mieste a otestovaný.
  */
  const receiverPeppolId = peppolId({
    zadane: (invoice as any).customer_peppol_id,
    dic: (invoice as any).customer_dic,
    icDph: (invoice as any).customer_ic_dph,
  });
  if (!receiverPeppolId) {
    throw new Error("Odberateľ nemá DIČ ani IČ DPH — bez nich sa eFaktúra nemá kam poslať.");
  }

  // 2) Send to ePošták
  /*
    Povinné polia podľa EN 16931, overené proti sandboxu ePoštáka — bez nich
    vráti 422 a faktúra neodíde:

      receiverName    BT-44, pravidlo BR-06
      buyerReference  BT-10 (alebo objednávka BT-13), PEPPOL-EN16931-R003

    Ako referenciu berieme číslo objednávky odberateľa, keď ho na faktúre má;
    inak variabilný symbol a nakoniec číslo faktúry. Prázdna byť nesmie.
  */
  const buyerReference =
    (invoice as any).order_number || (invoice as any).variable_symbol || invoice.invoice_number;

  /*
    Dobropis potrebuje číslo pôvodnej faktúry (BT-25) — vo faktúre je len
    odkaz, číslo sa dočíta. Bez neho by ePošták dobropis odmietol a predtým
    odišiel ako obyčajná faktúra so zápornými sumami.
  */
  const { druhZFaktury, teloOdoslania, zlavaNaPercento } = await import("./epostak-telo");
  const druh = druhZFaktury((invoice as any).type, Number((invoice as any).total ?? 0));
  let povodneCislo: string | null = null;
  let povodnaVystavena: string | null = null;
  if ((invoice as any).opravuje_fakturu_id) {
    const { data: povodna } = await supabaseAdmin
      .from("invoices")
      .select("invoice_number, issue_date")
      .eq("id", (invoice as any).opravuje_fakturu_id)
      .maybeSingle();
    povodneCislo = povodna?.invoice_number ?? null;
    povodnaVystavena = povodna?.issue_date ?? null;
  }
  const zakladPredZlavou = (items ?? []).reduce(
    (s: number, it: any) => s + Number(it.subtotal ?? 0),
    0,
  );
  const { nacitajOdpocty } = await import("../zalohy-odpocty.server");
  const zalohy =
    (await nacitajOdpocty(supabaseAdmin, invoice.company_id, [invoiceId]))[invoiceId] ?? null;

  /*
    Kontrola pred odoslaním — vlastné UBL z tých istých údajov a pravidlá
    EN 16931 / Peppol BIS. Chyba odoslanie zastaví (ePošták by doklad aj tak
    odmietol, alebo by odišiel chybný), varovania sa vrátia. Keby padla sama
    kontrola, odoslanie nezastaví — rozhodne ePošták.
  */
  const { skontrolujFakturuPredOdoslanim } = await import("./kontrola-odoslania.server");
  const { ChybaKontrolyEfaktury } = await import("./kontrola-odoslania");
  let kontrola: import("./kontrola-odoslania").KontrolaPredOdoslanim | null = null;
  try {
    kontrola = skontrolujFakturuPredOdoslanim({
      company: company as any,
      profile,
      invoice: invoice as any,
      items: (items ?? []) as any,
      povodnaFaktura: povodneCislo ? { cislo: povodneCislo, vystavena: povodnaVystavena } : null,
      zalohy,
    });
  } catch (e) {
    console.warn("[efaktura] kontrola pred odoslaním zlyhala:", String((e as Error)?.message ?? e));
  }
  if (kontrola && !kontrola.mozno) throw new ChybaKontrolyEfaktury(kontrola);
  const { pripravPrilohyEfaktury, odtlacokTela } = await import("./prilohy-efaktury.server");
  const prilohy = await pripravPrilohyEfaktury(invoice as any, company as any, volbyPriloh);

  const body = teloOdoslania({
    druh,
    cislo: invoice.invoice_number,
    vystavena: invoice.issue_date,
    splatnost: invoice.due_date ?? null,
    dodanie: (invoice as any).delivery_date ?? null,
    mena: invoice.currency ?? "EUR",
    vs: (invoice as any).variable_symbol ?? null,
    iban: sUctomFaktury(company as any, invoice as any).iban ?? null,
    poznamka: (invoice as any).notes ?? null,
    buyerReference,
    protistranaPeppolId: receiverPeppolId,
    protistranaNazov: (invoice as any).customer_name ?? "",
    protistranaIcDph: (invoice as any).customer_ic_dph ?? null,
    povodneCislo,
    prenesenie: (invoice as any).reverse_charge
      ? ((invoice as any).reverse_charge_type ?? "domestic_69")
      : null,
    zlavaDokladuPercent: zlavaNaPercento(
      (invoice as any).discount_type,
      (invoice as any).discount_value,
      zakladPredZlavou,
    ),
    zaplatenaZaloha: Number((invoice as any).advance_amount ?? 0) || null,
    zalohy,
    polozky: (items ?? []).map((it: any) => ({
      name: it.name,
      description: it.description,
      quantity: Number(it.quantity),
      unit_price: Number(it.unit_price),
      vat_rate: Number(it.vat_rate),
      discount_percent: it.discount_percent,
      colny_kod: it.colny_kod ?? null,
      prenesenie: Boolean(it.prenesenie),
    })),
    prilohy,
  });

  const response = await epostakFetch<{
    id?: string;
    documentId?: string;
    status?: string;
    transport_status?: string;
  }>("/api/v1/documents/send", {
    method: "POST",
    firmId: firmEpostakId,
    /*
      Kľúč chráni pred dvojitým odoslaním tej istej faktúry (dvojklik, opakovanie
      po výpadku). Číslo faktúry naň nestačilo: ePošták ho viaže na svoju firmu,
      kde mu ho mohla zabrať iná firma s tými istými údajmi, a kľúč po zlyhanej
      požiadavke ostal „v spracovaní" — opravenú faktúru už nepustil. Preto ID
      faktúry a odtlačok obsahu: rovnaká požiadavka má rovnaký kľúč, opravená nový.
      Prílohy vstupujú do odtlačku hashom obsahu — iný výber príloh je iná požiadavka.
    */
    idempotencyKey: `${invoice.id}:${odtlacokTela(body)}${volby.novyPokus ? `:${volby.novyPokus}` : ""}`,
    body,
  });

  const providerMessageId = response.documentId ?? response.id ?? null;
  const transportStatus = response.transport_status ?? response.status ?? "pending";

  // 3) Persist
  const { data: doc, error: docErr } = await supabaseAdmin
    .from("efaktura_documents")
    .upsert(
      {
        company_id: invoice.company_id,
        invoice_id: invoiceId,
        profile_id: profile?.id ?? null,
        document_number: invoice.invoice_number,
        issue_date: invoice.issue_date,
        currency: invoice.currency ?? "EUR",
        total: invoice.total,
        status: "generated",
        format: "peppol_bis_3" as any,
        schema_version: "1.0",
        generated_at: new Date().toISOString(),
      } as any,
      { onConflict: "invoice_id" },
    )
    .select()
    .single();
  /*
    Faktúra je v tejto chvíli **už u odberateľa** — zlyhal len náš zápis. Holá
    databázová chyba tu tvrdila, že odoslanie zlyhalo, a človek to skúšal znova.
    (Duplikát u odberateľa nevznikne — ePošták odmietne zopakované číslo faktúry, ale
    hlásenie aj tak klamalo.)
  */
  if (docErr)
    throw new Error(
      `Faktúra bola odoslaná odberateľovi, ale nepodarilo sa ju zapísať do evidencie: ${docErr.message}. Neodosielajte ju znova — nahláste to, prosím, na servis@faktero.sk.`,
    );

  await supabaseAdmin.from("efaktura_deliveries").insert({
    company_id: invoice.company_id,
    document_id: doc.id,
    channel: "peppol" as any,
    provider: "epostak",
    provider_message_id: providerMessageId,
    recipient_participant_id: receiverPeppolId,
    recipient_scheme: schemaZId(receiverPeppolId),
    status: mapTransportStatus(transportStatus),
    sent_at: new Date().toISOString(),
    raw_response: response as any,
    attempt_count: 1,
  } as any);

  /*
    Odoslaná eFaktúra = odoslaná faktúra (SFC 9. 12.: 266600003 a 004 ostali
    „Vystavená“, lebo stav menilo len odoslanie e-mailom). Len z vystavenej —
    uhradenú ani stornovanú to neprepíše.
  */
  await supabaseAdmin
    .from("invoices")
    .update({ status: "sent", sent_at: new Date().toISOString() } as any)
    .eq("id", invoice.id)
    .eq("status", "issued");

  return {
    documentId: providerMessageId ?? doc.id,
    status: transportStatus,
    providerResponse: response,
    varovania: kontrola?.varovania ?? [],
  };
}

export type EfakturaStatusResult = {
  documentId: string;
  transport_status: string;
  raw: unknown;
  /** Odpoveď odberateľa (kód, dôvod, čas), ak nejaká prišla. */
  odpoved: OdpovedOdberatelaZaznam | null;
};

/**
 * Doplní stav odoslanej eFaktúry z ePoštáka do `efaktura_deliveries`.
 *
 * Keď už odberateľ odpovedal (schválil/odmietol/zaplatil), stiahne aj zoznam
 * odpovedí — len v ňom je dôvod odmietnutia. Čas doručenia sa nikdy
 * neprepíše na `null` (pravidlá v `zmenaDorucenia`).
 */
export async function getEfakturaStatus(
  documentId: string,
  firmEpostakId: string,
): Promise<EfakturaStatusResult> {
  const res = await epostakFetch<Record<string, unknown>>(
    `/api/v1/documents/${encodeURIComponent(documentId)}/status`,
    { firmId: firmEpostakId },
  );
  const transportStatus = String(res.transport_status ?? res.status ?? "unknown");

  let odpovede: unknown = undefined;
  if (maOdpovedOdberatela(res)) {
    try {
      odpovede = await epostakFetch<unknown>(
        `/api/v1/documents/${encodeURIComponent(documentId)}/responses`,
        { firmId: firmEpostakId },
      );
    } catch (e: any) {
      // Bez zoznamu ostane kód (a dôvod z histórie stavu) — stav sa uloží aj tak.
      console.warn("[efaktura] odpovede odberateľa:", String(e?.message ?? e).slice(0, 200));
    }
  }

  const { data: povodne } = await (supabaseAdmin as any)
    .from("efaktura_deliveries")
    .select(`id, delivered_at, odpoved:raw_response->${KLUC_ODPOVEDE_ODBERATELA}`)
    .eq("provider_message_id", documentId);

  let odpoved: OdpovedOdberatelaZaznam | null = null;
  for (const p of ((povodne ?? []) as { id: string; delivered_at: string | null; odpoved: unknown }[])) {
    const zmena = zmenaDorucenia({
      stav: res,
      status: mapTransportStatus(transportStatus),
      odpovede,
      povodne: p,
    });
    odpoved = ulozenaOdpoved(zmena.raw_response[KLUC_ODPOVEDE_ODBERATELA]);
    await supabaseAdmin
      .from("efaktura_deliveries")
      .update(zmena as any)
      .eq("id", p.id);
  }

  return { documentId, transport_status: transportStatus, raw: res, odpoved };
}

export type InboundDocument = {
  id: string;
  senderPeppolId?: string;
  receivedAt?: string;
  invoiceNumber?: string;
  xml?: string;
  [k: string]: unknown;
};

export async function pollInbound(
  firmEpostakId: string,
  cursor?: string,
): Promise<{ documents: InboundDocument[]; nextCursor: string | null }> {
  const res = await epostakFetch<{
    documents?: InboundDocument[];
    items?: InboundDocument[];
    nextCursor?: string | null;
    next_cursor?: string | null;
  }>("/api/v1/inbound/documents", {
    firmId: firmEpostakId,
    query: { cursor },
  });
  return {
    documents: res.documents ?? res.items ?? [],
    nextCursor: res.nextCursor ?? res.next_cursor ?? null,
  };
}

export type ParticipantLookup = {
  exists: boolean;
  peppolId: string;
  supportedDocuments?: string[];
  raw: unknown;
};

const SANDBOX_PARTICIPANTS = new Set([
  "0245:5843291067", // Tobify sandbox 2
  "0245:4286179504", // Tobify sandbox 1
]);

export async function lookupParticipant(peppolId: string): Promise<ParticipantLookup> {
  const [scheme, identifier] = peppolId.includes(":") ? peppolId.split(":", 2) : ["0245", peppolId];
  const full = `${scheme}:${identifier}`;
  const { env } = getConfig();

  // 1) Try company/lookup/{ico} — works for SK companies regardless of SMP presence.
  try {
    const res = await epostakFetch<any>(`/api/v1/company/lookup/${encodeURIComponent(identifier)}`);
    return {
      exists: true,
      peppolId: full,
      supportedDocuments: res?.supportedDocuments ?? res?.documentTypes,
      raw: res,
    };
  } catch (e: any) {
    // Fall through to SMP lookup / sandbox stub.
    if (e?.status && ![400, 404].includes(e.status)) throw e;
  }

  // 2) Sandbox stub: sandbox SMP is not publicly resolvable. Simulate success
  //    for the documented sandbox firms so transport tests can proceed.
  if (env !== "production" && SANDBOX_PARTICIPANTS.has(full)) {
    return {
      exists: true,
      peppolId: full,
      supportedDocuments: ["peppol_bis_3"],
      raw: {
        simulated: true,
        note: "Sandbox Peppol lookup simulated — real SMP lookup runs in production.",
      },
    };
  }

  // 3) Last resort: real SMP path lookup (works in production).
  try {
    const res = await epostakFetch<any>(
      `/api/v1/peppol/participants/${encodeURIComponent(scheme)}/${encodeURIComponent(identifier)}`,
    );
    return {
      exists: true,
      peppolId: full,
      supportedDocuments: res?.supportedDocuments ?? res?.documentTypes,
      raw: res,
    };
  } catch (e: any) {
    if (e?.status === 404 || e?.status === 400)
      return { exists: false, peppolId: full, raw: e.response };
    throw e;
  }
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function mapTransportStatus(
  s: string,
): "pending" | "sent" | "accepted" | "delivered" | "failed" | "rejected" {
  const v = s.toLowerCase();
  if (["delivered", "received"].includes(v)) return "delivered";
  if (["accepted", "ok"].includes(v)) return "accepted";
  if (["sent", "in_transit", "processing"].includes(v)) return "sent";
  if (["failed", "error"].includes(v)) return "failed";
  if (["rejected", "denied"].includes(v)) return "rejected";
  return "pending";
}

// ─── Provider registration ───────────────────────────────────────────────────

export const ePostakProvider: EfakturaProvider = {
  key: "epostak",
  supportedChannels: ["peppol"],
  supportedFormats: ["peppol_bis_3", "ubl_2_1"],
  async lookupParticipant(participantId, scheme) {
    const full = participantId.includes(":") ? participantId : `${scheme}:${participantId}`;
    const r = await lookupParticipant(full);
    if (!r.exists) return null;
    return {
      participantId,
      scheme,
      supportedFormats: ["peppol_bis_3"],
      certificateValid: true,
    } satisfies LookupResult;
  },
  async sendDocument(req: DeliveryRequest): Promise<DeliveryResult> {
    const firmId = req.metadata?.firmEpostakId;
    if (!firmId) {
      return {
        status: "failed",
        errorCode: "missing_firm_id",
        errorMessage: "Chýba firmEpostakId v metadata.",
      };
    }
    const invoiceId = req.metadata?.invoiceId ?? req.documentId;
    try {
      const r = await sendEfaktura(invoiceId, firmId);
      return {
        status: mapTransportStatus(r.status),
        providerMessageId: r.documentId,
        acceptedAt: new Date().toISOString(),
        raw: r.providerResponse,
      };
    } catch (e: any) {
      return {
        status: "failed",
        errorCode: e?.status ? String(e.status) : "send_error",
        errorMessage: e?.message ?? "Odoslanie zlyhalo.",
        raw: e?.response,
      };
    }
  },
};

registerEfakturaProvider(ePostakProvider);

/** Firma tak, ako ju vedie ePošták. */
export type EPostakFirma = {
  id: string;
  name: string;
  ico: string | null;
  peppolId: string | null;
  peppolStatus: string | null;
};

/**
 * Firmy zaregistrované pod naším integrátorským kľúčom.
 *
 * Bez tohto zoznamu sa nedá odoslať nič — ich API chce `X-Firm-Id` pri každom
 * volaní viazanom na firmu a to id nemal kto zistiť.
 */
export async function nacitajEPostakFirmy(): Promise<EPostakFirma[]> {
  const odpoved = await epostakFetch<{ firms?: EPostakFirma[] }>("/api/v1/firms", {
    method: "GET",
  });
  return odpoved.firms ?? [];
}

/**
 * Overí, či sa príjemcovi dá doručiť.
 *
 * ePošták vracia `nextAction`: `sendable` znamená, že je v Peppole a prijme
 * doklad. Čokoľvek iné je dôvod neodosielať — faktúra by odišla do prázdna.
 */
export async function overPrijemcuUEPostaka(
  id: string,
  firmEpostakId: string,
): Promise<{ id: string; dostupny: boolean; dovod?: string; stav?: string }> {
  try {
    const r = await epostakFetch<{ nextAction?: string; participant?: { peppolId?: string } }>(
      `/api/v1/peppol/participants/resolve?peppolId=${encodeURIComponent(id)}`,
      { method: "GET", firmId: firmEpostakId },
    );
    const stav = r.nextAction ?? "unknown";
    return stav === "sendable"
      ? { id, dostupny: true, stav }
      : { id, dostupny: false, stav, dovod: "Odberateľ nie je zaregistrovaný v Peppole." };
  } catch (e: any) {
    return { id, dostupny: false, dovod: e?.message ?? "Overenie zlyhalo." };
  }
}

/**
 * Hromadné overenie účastníkov Peppolu (`POST /peppol/participants/batch`,
 * najviac 50 naraz). Vracia surové výsledky v poradí požiadavky — význam im
 * dáva `stavZVysledku` v `efaktura-odberatela.ts`. Pri chybe celej
 * požiadavky vyhodí výnimku (volajúci z nej spraví „neznamy“, nie „nie“).
 */
export async function overUcastnikovUEPostaka(
  ucastnici: { scheme: string; identifier: string }[],
  firmEpostakId: string,
  timeoutMs = 25_000,
): Promise<import("./efaktura-odberatela").VysledokUcastnika[]> {
  if (!ucastnici.length) return [];
  if (ucastnici.length > 50) throw new Error("ePošták overí najviac 50 účastníkov naraz.");
  const r = await epostakFetch<{ results?: (import("./efaktura-odberatela").VysledokUcastnika & { index?: number })[] }>(
    "/api/v1/peppol/participants/batch",
    {
      method: "POST",
      firmId: firmEpostakId,
      timeoutMs,
      body: { participants: ucastnici.map((u) => ({ scheme: u.scheme, identifier: u.identifier })) },
    },
  );
  const vysledky = r?.results ?? [];
  // Podľa `index`, ak ho pošlú; inak v poradí.
  return ucastnici.map((_, i) => vysledky.find((v) => v.index === i) ?? vysledky[i] ?? {});
}

/**
 * Firmy v ePoštákovi, pod ktorými sa smie robiť overenie v sieti, v poradí:
 * vlastná firma (aktívna, nie testovacia), potom najstaršie aktívne firmy —
 * ako `zistiPoskytovatelaVSmp`. Volajúci pri 401/403 skúsi ďalšiu.
 * V testovacom režime ePoštáka žiadna (pieskovisko skutočných odberateľov nepozná).
 */
export async function firmyNaOverenieVSieti(companyId?: string | null): Promise<string[]> {
  if (jeTestovaciRezim()) return [];
  const out: string[] = [];
  try {
    if (companyId) {
      const { data } = await (supabaseAdmin as any)
        .from("efaktura_profiles")
        .select("epostak_firm_id, enabled, test_mode")
        .eq("company_id", companyId)
        .maybeSingle();
      if (data?.epostak_firm_id && data.enabled && !data.test_mode) out.push(data.epostak_firm_id);
    }
    const { data } = await (supabaseAdmin as any)
      .from("efaktura_profiles")
      .select("epostak_firm_id")
      .eq("enabled", true)
      .eq("test_mode", false)
      .not("epostak_firm_id", "is", null)
      .order("activated_at", { ascending: true })
      .limit(3);
    for (const r of data ?? []) if (r.epostak_firm_id && !out.includes(r.epostak_firm_id)) out.push(r.epostak_firm_id);
  } catch {
    /* bez firmy ostane len záloha SMP */
  }
  return out;
}

/** Nájde firmu podľa IČO. Porovnáva sa bez medzier — inak sa „12 345 678" nikdy netrafí. */
export function najdiFirmuPodlaIco(
  firmy: EPostakFirma[],
  ico: string | null | undefined,
): EPostakFirma | null {
  const hladane = (ico ?? "").replace(/\s/g, "");
  if (!hladane) return null;
  return firmy.find((f) => (f.ico ?? "").replace(/\s/g, "") === hladane) ?? null;
}

/* ─── Prijímanie ─────────────────────────────────────────────────────────── */

type PrijatyDokument = {
  id: string;
  received_at?: string;
  peppol_message_id?: string;
  sender?: { peppol_id?: string; name?: string };
  ubl_url?: string;
  metadata?: { invoice_number?: string };
};

/**
 * Stiahne eFaktúry doručené firme a uloží ich.
 *
 * Ich API vracia zoznam s metadátami a odkazom na UBL; samotné XML sa doťahuje
 * zvlášť. Parsovanie a zápis rieši `ingestIncoming` — tu ide len o prenos.
 *
 * Doklad, ktorý už uložený je, sa preskočí. Poznáva sa podľa
 * `peppol_message_id`: ich `id` je id doručenia, ale to isté podanie môže
 * doraziť znova a v prijatých faktúrach by potom bola tá istá faktúra dvakrát.
 */
export async function stiahniPrijate(
  companyId: string,
  firmEpostakId: string,
): Promise<{
  novych: number;
  preskocenych: number;
  problemy: string[];
  lenOdosielanie?: boolean;
  /** Koľko z nových sa samo zaevidovalo (nastavenie eFaktúra → Príjem). */
  zaevidovanych?: number;
}> {
  /*
    Firma „len odosielanie“ prijíma u iného poskytovateľa — ePošták pre ňu
    príjem cez toto napojenie zakazuje, a doklady tu ani nie sú.
  */
  if (await jeLenOdosielanie(companyId)) {
    return { novych: 0, preskocenych: 0, problemy: [], lenOdosielanie: true };
  }
  const odpoved = await epostakFetch<{ documents?: PrijatyDokument[] }>(
    "/api/v1/inbound/documents",
    { method: "GET", firmId: firmEpostakId },
  );
  const dokumenty = odpoved.documents ?? [];
  if (!dokumenty.length) return { novych: 0, preskocenych: 0, problemy: [] };

  const znacky = dokumenty.map((d) => d.peppol_message_id ?? d.id).filter(Boolean) as string[];
  // Všetky prijaté — orezaný zoznam by starší doklad naimportoval druhýkrát.
  const { data: uzMame } = await vsetkoAkoData((zac, kon) =>
    supabaseAdmin
      .from("efaktura_received_documents")
      .select("parsed_data")
      .eq("company_id", companyId)
      .order("id")
      .range(zac, kon),
  );
  const znameZnacky = new Set(
    ((uzMame ?? []) as any[])
      .map((r) => r?.parsed_data?.providerMessageId)
      .filter(Boolean) as string[],
  );

  const { ingestIncoming } = await import("./inbound.server");
  let novych = 0;
  let preskocenych = 0;
  const problemy: string[] = [];
  const noveIds: string[] = [];

  for (const d of dokumenty) {
    const znacka = d.peppol_message_id ?? d.id;
    if (znacka && znameZnacky.has(znacka)) {
      preskocenych += 1;
      continue;
    }
    if (!d.ubl_url) {
      problemy.push(`${d.metadata?.invoice_number ?? d.id}: chýba odkaz na UBL`);
      continue;
    }
    try {
      const xml = await epostakFetchText(d.ubl_url, firmEpostakId);
      const ulozeny = await ingestIncoming(
        {
          companyId,
          channel: "peppol",
          xml,
          providerMessageId: znacka,
          sender: {
            participantId: d.sender?.peppol_id,
            scheme: d.sender?.peppol_id?.split(":")[0],
          },
          receivedAt: d.received_at,
        },
        async (row) => {
          const { data, error } = await supabaseAdmin
            .from("efaktura_received_documents")
            .insert({
              ...row,
              // Značka podania sa ukladá k rozobratým údajom — vlastný stĺpec
              // na ňu tabuľka nemá a bez nej by sa doklad natiahol znova.
              parsed_data: {
                ...row.parsed_data,
                providerMessageId: znacka,
                // Id dokladu u ePoštáka — naň ide odpoveď dodávateľovi (`/documents/{id}/respond`).
                epostakDocumentId: d.id,
              } as any,
            } as any)
            .select("id")
            .single();
          if (error) {
            // Ten istý doklad práve uložilo súbežné stiahnutie (jedinečný index).
            if ((error as any).code === "23505") throw new UzUlozeny();
            throw new Error(error.message);
          }
          return { id: data.id };
        },
      );
      novych += 1;
      noveIds.push(ulozeny.id);
    } catch (e: any) {
      if (e instanceof UzUlozeny) {
        preskocenych += 1;
        continue;
      }
      problemy.push(`${d.metadata?.invoice_number ?? d.id}: ${e?.message ?? "nepodarilo sa"}`);
    }
  }
  /*
    Automatické zaevidovanie podľa nastavenia firmy (eFaktúra → Príjem).
    Chyba príjem nezhodí — eFaktúra ostane v zozname na ručné zaevidovanie.
  */
  let zaevidovanych = 0;
  if (noveIds.length) {
    try {
      const { zaevidujAutomaticky } = await import("./zaevidovanie-efaktury.server");
      const z = await zaevidujAutomaticky(supabaseAdmin, companyId, noveIds);
      zaevidovanych = z.zaevidovanych;
      if (z.problemy.length)
        console.warn("[efaktura-zaevidovanie]", z.problemy.join(" · ").slice(0, 500));
    } catch (e: any) {
      console.warn("[efaktura-zaevidovanie]", String(e?.message ?? e).slice(0, 300));
    }
  }
  /*
    E-mail firme o nových eFaktúrach — jeden za celé stiahnutie. Zlyhanie
    e-mailu stiahnutie nezhodí; zvonček a menu ich ukážu aj tak.
  */
  if (noveIds.length) {
    try {
      const { upozorniFirmuNaPrijateEfaktury } = await import("./upozornenie-prijatej.server");
      await upozorniFirmuNaPrijateEfaktury(companyId, noveIds);
    } catch (e: any) {
      console.warn("[efaktura-prijata]", String(e?.message ?? e).slice(0, 300));
    }
  }
  return { novych, preskocenych, problemy, zaevidovanych };
}

/** Doklad už uložilo iné, súbežné stiahnutie — nie je to chyba príjmu. */
class UzUlozeny extends Error {}

// ─── Odpoveď dodávateľovi (Peppol Invoice Response) ─────────────────────────

/** Odpoveď `POST /api/v1/documents/{id}/respond` (SDK `InvoiceRespondResponse`). */
export type OdpovedNaPrijatu = {
  documentId?: string;
  responseStatus?: string;
  respondedAt?: string;
  peppolMessageId?: string | null;
  /** `sent` = HTTP 200, `failed_queued` = HTTP 202 (ePošták to skúsi znova sám). */
  dispatchStatus?: "sent" | "failed_queued";
  dispatchError?: string;
};

/**
 * Pošle dodávateľovi obchodnú odpoveď na prijatý doklad (UNCL4343 AP/RE/PD,
 * poznámka max. 500 znakov). Firemné API (`X-Firm-Id`), nie Connector —
 * Faktero prijaté doklady ťahá cez `/api/v1/inbound/documents`.
 */
export async function odpovedzNaPrijatuUEPostaka(
  documentId: string,
  firmEpostakId: string,
  telo: { status: "AP" | "RE" | "PD"; note?: string },
  idempotencyKey: string,
): Promise<OdpovedNaPrijatu> {
  return await epostakFetch<OdpovedNaPrijatu>(
    `/api/v1/documents/${encodeURIComponent(documentId)}/respond`,
    {
      method: "POST",
      firmId: firmEpostakId,
      idempotencyKey,
      body: telo.note ? { status: telo.status, note: telo.note } : { status: telo.status },
    },
  );
}

/**
 * Id dokladu u ePoštáka pre staršie prijaté eFaktúry, ktoré ho nemajú
 * uložené (do 12/2026 sa ukladala len značka `peppol_message_id ?? id`).
 */
export async function najdiIdPrijatejUEPostaka(
  firmEpostakId: string,
  znacka: string,
): Promise<string | null> {
  const odpoved = await epostakFetch<{ documents?: PrijatyDokument[] }>(
    "/api/v1/inbound/documents",
    { method: "GET", firmId: firmEpostakId },
  );
  const d = (odpoved.documents ?? []).find(
    (x) => x.id === znacka || (x.peppol_message_id && x.peppol_message_id === znacka),
  );
  return d?.id ?? null;
}

// ─── White Label: registrácia firmy z webhooku Finančnej správy ─────────────

export type WhiteLabelOperacia = {
  id: string;
  status: "processing" | "smp_succeeded" | "succeeded" | "rejected" | "manual_review" | "released";
  firmId: string | null;
  participantId: string | null;
  peppolId: string | null;
  legalName: string | null;
  reviewRequired: boolean;
  error: unknown;
};

/**
 * Zaregistruje firmu do SMP z `verification_token`, ktorý nám poslala FS.
 *
 * `Idempotency-Key` musí ostať rovnaký pri každom opakovaní tej istej žiadosti,
 * kým nepríde konečný výsledok — ePošták inak nevie, či SMP už zápis spravil.
 * Token sa nikam nezapisuje (ani do logu pri chybe — telo požiadavky sa
 * nevypisuje, len odpoveď).
 */
export async function registrujWhiteLabel(v: {
  customerRef: string;
  dic: string;
  companyEmail: string;
  verificationToken: string;
  idempotencyKey: string;
}): Promise<WhiteLabelOperacia> {
  return epostakFetch<WhiteLabelOperacia>("/api/v1/white-label/participants/registrations", {
    method: "POST",
    idempotencyKey: v.idempotencyKey,
    body: {
      customerRef: v.customerRef,
      dic: v.dic,
      companyEmail: v.companyEmail,
      verificationToken: v.verificationToken,
      publishInPeppolDirectory: true,
    },
  });
}

/**
 * Prevezme firmu, ktorú v SMP drží iný poskytovateľ, migračným kódom od neho.
 *
 * Kód je tajný: ide len v tele požiadavky (`epostakFetch` pri chybe vypisuje
 * odpoveď, nie telo) a do `Idempotency-Key` sa dáva len jeho hash. Odpoveď je
 * rovnaká operácia ako pri registrácii — 202 sa dopytuje cez `stavWhiteLabel`.
 */
export async function migrujWhiteLabel(v: {
  customerRef: string;
  dic: string;
  companyEmail: string;
  migrationCode: string;
  idempotencyKey: string;
}): Promise<WhiteLabelOperacia> {
  return epostakFetch<WhiteLabelOperacia>("/api/v1/white-label/participants/migrations", {
    method: "POST",
    idempotencyKey: v.idempotencyKey,
    body: {
      customerRef: v.customerRef,
      dic: v.dic,
      companyEmail: v.companyEmail,
      migrationCode: v.migrationCode,
    },
  });
}

/** Kľúč opakovania migrácie: rovnaký pre ten istý kód, nový pre nový kód. Kód sám v ňom nie je. */
export function klucMigracie(ziadostId: string, kod: string): string {
  const hash = createHash("sha256").update(`faktero-migracia:${kod}`).digest("hex").slice(0, 32);
  return `faktero-pds-migracia:${ziadostId}:${hash}`;
}

/** `O=` z predmetu certifikátu (riadky aj čiarky) — spoločné s overením odberateľa. */
export { organizaciaZCertifikatu };

/**
 * Kto firmu v Peppole drží — podľa certifikátu prístupového bodu v SMP.
 *
 * SMP lookup chce `X-Firm-Id` firmy, ktorá je u nás aktívna v produkcii
 * (testovacie firmy vracajú 401). V pieskovisku sa nepýta vôbec. Keď to
 * nevyjde, vráti null — je to len doplnková informácia pre admina.
 */
export async function zistiPoskytovatelaVSmp(dic: string): Promise<string | null> {
  if (jeTestovaciRezim() || !/^[0-9]{10}$/.test(dic)) return null;
  try {
    const { data } = await (supabaseAdmin as any)
      .from("efaktura_profiles")
      .select("epostak_firm_id")
      .eq("enabled", true)
      .eq("test_mode", false)
      .not("epostak_firm_id", "is", null)
      .order("activated_at", { ascending: true })
      .limit(3);
    for (const p of data ?? []) {
      try {
        const r = await epostakFetch<any>(`/api/v1/peppol/participants/0245/${dic}`, {
          firmId: p.epostak_firm_id,
        });
        return organizaciaZCertifikatu(r?.certificate?.subject);
      } catch (e: any) {
        // 401/403 = táto firma lookup nesmie, skúsi sa ďalšia; iné nemá zmysel opakovať.
        if (e?.status !== 401 && e?.status !== 403) return null;
      }
    }
  } catch {
    /* doplnková informácia — nič sa nedeje */
  }
  return null;
}

/** Odpoveď na žiadosť o migračný kód (prechod firmy k inému poskytovateľovi). */
export type WhiteLabelMigracnyKod = {
  operation: WhiteLabelOperacia & { operationType?: string };
  /** Len kým ho SMP sprístupní. Tajné — nikdy do logu, DB ani auditu. */
  migrationCode: string | null;
};

/**
 * Požiada ePošták o migračný kód pre firmu, ktorú v SMP spravujeme my — firma
 * ním prejde k inému poskytovateľovi. Rovnaký `Idempotency-Key` vráti tú istú
 * operáciu (dopytovanie pri `processing` = to isté volanie znova). Kód je
 * v ODPOVEDI, preto `tajnaOdpoved` — pri chybe sa telo nevypisuje.
 */
export async function poziadajOMigracnyKod(
  participantId: string,
  idempotencyKey: string,
): Promise<WhiteLabelMigracnyKod> {
  return epostakFetch<WhiteLabelMigracnyKod>(
    `/api/v1/white-label/participants/${encodeURIComponent(participantId)}/migration-code`,
    { method: "POST", idempotencyKey, tajnaOdpoved: true },
  );
}

/**
 * Zruší rozbehnutú migráciu účastníka k inému poskytovateľovi (žiadosť
 * o migračný kód vzniknutú omylom). Účastník sa vráti do zverejneného stavu
 * v SMP s pôvodnými typmi dokladov (ePošták, 9. 12. 2026 — Pohostinstvo Zavar).
 */
export async function zrusMigraciuWhiteLabel(participantId: string): Promise<unknown> {
  return epostakFetch<unknown>(
    `/api/v1/white-label/participants/${encodeURIComponent(participantId)}/migration-code`,
    { method: "DELETE" },
  );
}

type WhiteLabelUcastnik = {
  id: string;
  firmId?: string | null;
  operationId?: string | null;
  peppolId?: string | null;
};

/**
 * ID účastníka v SMP (participantId) — Faktero si ho neukladá. Najprv z
 * operácie registrácie/migrácie, keď ho nemá, zo zoznamu účastníkov podľa
 * operácie, firmy ePoštáka alebo Peppol ID.
 */
export async function najdiWhiteLabelUcastnika(v: {
  operaciaId: string | null;
  firmId: string | null;
  peppolId: string | null;
}): Promise<string | null> {
  if (v.operaciaId) {
    try {
      const op = await stavWhiteLabel(v.operaciaId);
      if (op?.participantId) return op.participantId;
    } catch (e: any) {
      if (e?.status !== 404) throw e;
    }
  }
  const peppol = v.peppolId?.trim().toLowerCase() || null;
  let cursor: string | null = null;
  for (let strana = 0; strana < 50; strana++) {
    const r: { participants?: WhiteLabelUcastnik[]; nextCursor?: string | null } =
      await epostakFetch("/api/v1/white-label/participants", {
        query: { limit: 100, cursor: cursor ?? undefined },
      });
    const najdeny = (r?.participants ?? []).find(
      (p) =>
        (v.operaciaId && p.operationId === v.operaciaId) ||
        (v.firmId && p.firmId === v.firmId) ||
        (peppol && String(p.peppolId ?? "").toLowerCase() === peppol),
    );
    if (najdeny?.id) return najdeny.id;
    cursor = r?.nextCursor ?? null;
    if (!cursor) break;
  }
  return null;
}

/** Stav rozbehnutej registrácie (odpoveď 202 → dopytuje sa neskôr). */
export async function stavWhiteLabel(operaciaId: string): Promise<WhiteLabelOperacia> {
  return epostakFetch<WhiteLabelOperacia>(
    `/api/v1/white-label/operations/${encodeURIComponent(operaciaId)}`,
  );
}

// ─── Webhooky ePoštáka pre firmu ────────────────────────────────────────────

/**
 * Prihlási odber udalostí o dokladoch firmy na našu adresu. Tajomstvo (HMAC)
 * vráti ePošták len teraz — volajúci ho musí hneď uložiť.
 */
/** Udalosti o dokladoch pre firmu s plným režimom (odosielanie aj príjem cez Faktero). */
export const UDALOSTI_PLNY = [
  "document.sent",
  "document.received",
  "document.delivered",
  "document.delivery_failed",
  "document.rejected",
  "document.response_received",
] as const;

/**
 * Firma „len odosielanie“: len stavy odoslaných. Prijaté doklady aj odpovede
 * odberateľov (Invoice Response) chodia jej poskytovateľovi príjmu, nie nám.
 */
export const UDALOSTI_LEN_ODOSIELANIE = [
  "document.sent",
  "document.delivered",
  "document.delivery_failed",
  "document.rejected",
] as const;

export async function vytvorWebhookFirmy(
  firmId: string,
  url: string,
  udalosti: readonly string[] = UDALOSTI_PLNY,
): Promise<{ id: string; secret: string }> {
  const r = await epostakFetch<any>("/api/v1/webhooks", {
    method: "POST",
    firmId,
    // Kľúč firmy „len odosielanie“ webhooky zakladať nesmie.
    hlavnyKluc: true,
    body: { url, events: [...udalosti] },
  });
  const w = r?.webhook ?? r?.data ?? r;
  const id = String(w?.id ?? r?.id ?? "");
  const secret = String(r?.secret ?? w?.secret ?? "");
  if (!id || !secret) throw new Error("ePošták nevrátil id alebo tajomstvo webhooku.");
  return { id, secret };
}

// ─── Samofaktúra cez eFaktúru (Peppol self_billing) ─────────────────────────

/**
 * Odošle odsúhlasenú samofaktúru (alebo jej dobropis) dodávateľovi cez Peppol.
 * Odosielateľ je naša firma ako odberateľ; adresát je dodávateľ podľa DIČ.
 */
export async function sendSamofakturaEfaktura(
  samofakturaId: string,
  firmEpostakId: string,
): Promise<SendEfakturaResult> {
  const { data: sf } = await (supabaseAdmin as any)
    .from("purchase_invoices")
    .select("*")
    .eq("id", samofakturaId)
    .maybeSingle();
  if (!sf?.samofakturacia) throw new Error("Samofaktúra sa nenašla.");
  await zastavAkTestovacia(sf.company_id, HLASKA_TESTOVACIA_EFAKTURA);
  await (await import("../active-check.server")).assertOdoslaniePovolene(sf.company_id);
  if (sf.samofakturacia_stav !== "odsuhlasena") {
    throw new Error("Cez eFaktúru sa posiela až samofaktúra odsúhlasená dodávateľom.");
  }
  const supplierPeppolId = peppolId({ dic: sf.supplier_dic, icDph: sf.supplier_ic_dph });
  if (!supplierPeppolId) {
    throw new Error("Dodávateľ nemá DIČ ani IČ DPH — bez nich sa eFaktúra nemá kam poslať.");
  }

  const { teloOdoslania } = await import("./epostak-telo");
  const { dodavatelPlatitel, prepocitajPolozku } = await import("../samofakturacia");
  const platitel = dodavatelPlatitel(sf.supplier_ic_dph);
  const polozky = (Array.isArray(sf.items) ? sf.items : []).map((p: any) =>
    prepocitajPolozku(p, platitel),
  );
  const zakladPredZlavou = polozky.reduce((s: number, p: any) => s + p.total, 0);
  const dobropis = Boolean(sf.opravuje_cislo);

  /*
    Kontrola pred odoslaním. Samofaktúra (Peppol BIS Self-Billing 3.0) nemá
    vlastný generátor UBL — skladá sa z mapovania bežnej faktúry s vymenenými
    stranami, preto je len orientačná a nálezy vráti ako varovania.
  */
  let kontrola: import("./kontrola-odoslania").KontrolaPredOdoslanim | null = null;
  try {
    const { data: firma } = await supabaseAdmin
      .from("companies")
      .select("*")
      .eq("id", sf.company_id)
      .maybeSingle();
    if (firma) {
      const { skontrolujSamofakturuPredOdoslanim } = await import("./kontrola-odoslania.server");
      kontrola = skontrolujSamofakturuPredOdoslanim(sf, firma as any, polozky);
    }
  } catch (e) {
    console.warn("[efaktura] kontrola samofaktúry zlyhala:", String((e as Error)?.message ?? e));
  }

  const body = teloOdoslania({
    druh: dobropis ? "self_billing_credit_note" : "self_billing",
    cislo: sf.invoice_number,
    vystavena: sf.issue_date,
    splatnost: sf.due_date ?? null,
    dodanie: sf.delivery_date ?? null,
    mena: sf.currency ?? "EUR",
    vs: sf.variable_symbol ?? null,
    iban: sf.supplier_iban ?? null,
    poznamka: [sf.intro_note, sf.note].filter(Boolean).join(" — ") || null,
    buyerReference: sf.variable_symbol || sf.invoice_number,
    protistranaPeppolId: supplierPeppolId,
    protistranaNazov: sf.supplier_name,
    povodneCislo: sf.opravuje_cislo ?? null,
    prenesenie: sf.reverse_charge ? (sf.reverse_charge_type ?? "domestic_69") : null,
    zlavaDokladuPercent:
      Number(sf.discount_total ?? 0) > 0 && zakladPredZlavou > 0
        ? (Number(sf.discount_total) / zakladPredZlavou) * 100
        : null,
    zaplatenaZaloha: Number(sf.advance_amount ?? 0) || null,
    polozky: polozky.map((p: any) => ({
      name: p.name,
      description: p.description,
      quantity: p.quantity,
      unit_price: p.unit_price,
      vat_rate: p.vat_rate,
      discount_percent: p.discount_percent,
    })),
  });

  const response = await epostakFetch<{
    id?: string;
    documentId?: string;
    status?: string;
    transport_status?: string;
  }>("/api/v1/documents/send", {
    method: "POST",
    firmId: firmEpostakId,
    idempotencyKey: `${sf.id}:${createHash("sha256").update(JSON.stringify(body)).digest("hex").slice(0, 16)}`,
    body,
  });
  const providerMessageId = response.documentId ?? response.id ?? null;
  const transportStatus = response.transport_status ?? response.status ?? "pending";

  const { data: doc, error: docErr } = await (supabaseAdmin as any)
    .from("efaktura_documents")
    .upsert(
      {
        company_id: sf.company_id,
        purchase_invoice_id: sf.id,
        document_number: sf.invoice_number,
        issue_date: sf.issue_date,
        currency: sf.currency ?? "EUR",
        total: sf.amount_total,
        status: "generated",
        format: "peppol_bis_3",
        schema_version: "1.0",
        generated_at: new Date().toISOString(),
      },
      { onConflict: "purchase_invoice_id" },
    )
    .select()
    .single();
  if (docErr) {
    throw new Error(
      `Samofaktúra bola odoslaná, ale nepodarilo sa ju zapísať do evidencie: ${docErr.message}. Neodosielajte ju znova — nahláste to, prosím, na servis@faktero.sk.`,
    );
  }
  await supabaseAdmin.from("efaktura_deliveries").insert({
    company_id: sf.company_id,
    document_id: doc.id,
    channel: "peppol" as any,
    provider: "epostak",
    provider_message_id: providerMessageId,
    recipient_participant_id: supplierPeppolId,
    recipient_scheme: schemaZId(supplierPeppolId),
    status: mapTransportStatus(transportStatus),
    sent_at: new Date().toISOString(),
    raw_response: response as any,
    attempt_count: 1,
  } as any);

  return {
    documentId: providerMessageId ?? doc.id,
    status: transportStatus,
    providerResponse: response,
    varovania: kontrola?.varovania ?? [],
  };
}

// ─── Onboarding „iba odosielanie“ (Enterprise API, controlled preview) ──────

/** Či firma prijíma eFaktúry inde a cez Faktero len odosiela. */
export async function jeLenOdosielanie(companyId: string): Promise<boolean> {
  const { data } = await (supabaseAdmin as any)
    .from("efaktura_profiles")
    .select("rezim")
    .eq("company_id", companyId)
    .maybeSingle();
  return data?.rezim === "len_odosielanie";
}

export type OnboardingOdpoved = {
  id: string;
  customerRef: string;
  serviceMode: "send_only";
  /** awaiting_pfs | action_required | activating | active | blocked | revoked | expired | (neznámy = konečný) */
  status: string;
  firmId: string | null;
  nextAction: string | null;
  relationshipMode: "technical_delegation" | "managed_service";
  payerMode: "firm_billed" | "integrator_billed" | string;
  keyCreation: {
    method: "POST";
    path: string;
    scopedFirmId: string;
    scopes: string[];
  } | null;
  clientMessage: { sk: string; en: string } | null;
};

/**
 * `POST /api/v1/onboarding-requests` — partnerským (hlavným) kľúčom s
 * `firms:manage`, **bez** `X-Firm-Id`. `Idempotency-Key` musí ostať rovnaký
 * pri každom opakovaní tej istej žiadosti; iné telo s tým istým kľúčom alebo
 * `customerRef` vráti 409 ONBOARDING_CONFLICT.
 */
export async function vytvorOnboardingRequest(v: {
  customerRef: string;
  dic: string;
  contactEmail: string;
  relationshipMode: "technical_delegation" | "managed_service";
  idempotencyKey: string;
}): Promise<OnboardingOdpoved> {
  return epostakFetch<OnboardingOdpoved>("/api/v1/onboarding-requests", {
    method: "POST",
    idempotencyKey: v.idempotencyKey,
    body: {
      serviceMode: "send_only",
      relationshipMode: v.relationshipMode,
      customerRef: v.customerRef,
      dic: v.dic,
      contactEmail: v.contactEmail,
    },
  });
}

/** `GET /api/v1/onboarding-requests/{id}` — stav vlastnej žiadosti. */
export async function stavOnboardingRequest(id: string): Promise<OnboardingOdpoved> {
  return epostakFetch<OnboardingOdpoved>(`/api/v1/onboarding-requests/${encodeURIComponent(id)}`);
}

/**
 * `POST /api/v1/integrator/keys` so `scopedFirmId` — kľúč viazaný na jednu
 * firmu. Hlavný kľúč potrebuje `keys:manage`, vydávanie musí mať ePošták
 * zapnuté (inak 403 FIRM_KEY_ISSUANCE_DISABLED). Tajomstvo vráti len raz a
 * POST nie je idempotentný.
 */
export async function vytvorKlucFirmy(v: {
  firmId: string;
  nazov: string;
  scopes?: string[];
}): Promise<{ id: string; clientId: string; key: string; scopes: string[] }> {
  const r = await epostakFetch<any>("/api/v1/integrator/keys", {
    method: "POST",
    body: {
      name: v.nazov.slice(0, 80),
      scopes: v.scopes ?? ["documents:send", "documents:read"],
      scopedFirmId: v.firmId,
    },
  });
  const key = String(r?.key ?? "");
  const clientId = String(r?.clientId ?? r?.keyPrefix ?? "");
  if (!key || !clientId) throw new Error("ePošták nevrátil kľúč firmy (key/clientId).");
  return {
    id: String(r?.id ?? ""),
    clientId,
    key,
    scopes: Array.isArray(r?.scopes) ? r.scopes : [],
  };
}

/** Udalosti partnerského onboarding webhooku, ktoré Faktero spracúva. */
export const UDALOSTI_ONBOARDINGU = [
  "onboarding.pfs_received",
  "onboarding.signed",
  "onboarding.review_required",
  "onboarding.active",
  "onboarding.expired",
  "onboarding.revoked",
  "webhook.disabled",
] as const;

export type OnboardingWebhook = { url: string | null; events: string[]; isActive: boolean } | null;

/** `GET /api/v1/onboarding-requests/webhook` — tajomstvo sa tu nikdy nevracia. */
export async function citajOnboardingWebhook(): Promise<OnboardingWebhook> {
  const r = await epostakFetch<{ webhook: OnboardingWebhook }>(
    "/api/v1/onboarding-requests/webhook",
  );
  return r?.webhook ?? null;
}

/**
 * `PUT /api/v1/onboarding-requests/webhook`. Tajomstvo (64 hex) príde len
 * pri vytvorení (201); pri úprave existujúceho (200) ostáva pôvodné.
 */
export async function nastavOnboardingWebhook(
  url: string,
  udalosti: readonly string[] = UDALOSTI_ONBOARDINGU,
): Promise<{ webhook: OnboardingWebhook; secret: string | null }> {
  const r = await epostakFetch<any>("/api/v1/onboarding-requests/webhook", {
    method: "PUT",
    body: { url, events: [...udalosti] },
  });
  const secret = typeof r?.secret === "string" && r.secret ? r.secret : null;
  return { webhook: r?.webhook ?? null, secret };
}

/** `DELETE /api/v1/onboarding-requests/webhook` — po ňom PUT vytvorí nové tajomstvo. */
export async function zmazOnboardingWebhook(): Promise<void> {
  await epostakFetch<unknown>("/api/v1/onboarding-requests/webhook", { method: "DELETE" });
}
