/**
 * Čítanie výsledkov kampaní z Google Ads API (účet Faktero).
 *
 * Prístup: OAuth Desktop klient + refresh token (GOOGLE_ADS_* v ecosystem).
 * Developer token od verzie v23 netreba. Len čítanie — žiadne zmeny kampaní.
 */
const VERZIA_API = "v26";

export type RiadokKampane = {
  id: string;
  nazov: string;
  stav: string;
  primarnyStav: string | null;
  strategia: string | null;
  rozpocetDenny: number;
  zobrazenia: number;
  kliky: number;
  cena: number;
  konverzie: number;
};

export type DenGoogleAds = { datum: string; zobrazenia: number; kliky: number; cena: number; konverzie: number };

export type PrehladGoogleAds =
  | { nastavene: false; chyba?: string }
  | {
      nastavene: true;
      ucet: { id: string; nazov: string; mena: string };
      od: string;
      do: string;
      spolu: { zobrazenia: number; kliky: number; cena: number; konverzie: number; cenaCelkovo: number };
      kampane: RiadokKampane[];
      dni: DenGoogleAds[];
      hladaneVyrazy: { vyraz: string; zobrazenia: number; kliky: number; cena: number }[];
    };

async function accessToken(): Promise<string> {
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_ADS_CLIENT_ID!,
      client_secret: process.env.GOOGLE_ADS_CLIENT_SECRET!,
      refresh_token: process.env.GOOGLE_ADS_REFRESH_TOKEN!,
      grant_type: "refresh_token",
    }),
  });
  const j = (await r.json()) as { access_token?: string; error_description?: string; error?: string };
  if (!j.access_token) throw new Error(`Google prihlásenie zlyhalo: ${j.error_description ?? j.error ?? r.status}`);
  return j.access_token;
}

async function hladaj(token: string, ucet: string, query: string): Promise<any[]> {
  const out: any[] = [];
  let pageToken: string | undefined;
  do {
    const r = await fetch(`https://googleads.googleapis.com/${VERZIA_API}/customers/${ucet}/googleAds:search`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ query, ...(pageToken ? { pageToken } : {}) }),
    });
    const j = (await r.json()) as any;
    if (j.error) {
      const e = j.error.details?.[0]?.errors?.[0];
      throw new Error(`Google Ads: ${e?.message ?? j.error.message}`);
    }
    out.push(...(j.results ?? []));
    pageToken = j.nextPageToken;
  } while (pageToken);
  return out;
}

const eur = (micros: unknown) => Math.round(Number(micros ?? 0) / 10_000) / 100;
const cislo = (v: unknown) => Number(v ?? 0);
const datumOk = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d);

export async function nacitajPrehladGoogleAds(od: string, do_: string): Promise<PrehladGoogleAds> {
  const ucet = process.env.GOOGLE_ADS_CUSTOMER_ID;
  if (!ucet || !process.env.GOOGLE_ADS_REFRESH_TOKEN || !process.env.GOOGLE_ADS_CLIENT_ID) return { nastavene: false };
  if (!datumOk(od) || !datumOk(do_)) throw new Error("Neplatný dátum.");
  const token = await accessToken();
  const obdobie = `segments.date BETWEEN '${od}' AND '${do_}'`;

  const [info, kampane, metriky, dni, vyrazy, celkovo] = await Promise.all([
    hladaj(token, ucet, "SELECT customer.id, customer.descriptive_name, customer.currency_code FROM customer"),
    hladaj(
      token,
      ucet,
      "SELECT campaign.id, campaign.name, campaign.status, campaign.primary_status, campaign.bidding_strategy_type, campaign_budget.amount_micros FROM campaign WHERE campaign.status != 'REMOVED'",
    ),
    hladaj(
      token,
      ucet,
      `SELECT campaign.id, metrics.impressions, metrics.clicks, metrics.cost_micros, metrics.conversions FROM campaign WHERE ${obdobie}`,
    ),
    hladaj(
      token,
      ucet,
      `SELECT segments.date, metrics.impressions, metrics.clicks, metrics.cost_micros, metrics.conversions FROM customer WHERE ${obdobie}`,
    ),
    hladaj(
      token,
      ucet,
      `SELECT search_term_view.search_term, metrics.impressions, metrics.clicks, metrics.cost_micros FROM search_term_view WHERE ${obdobie} ORDER BY metrics.clicks DESC LIMIT 25`,
    ),
    // Celková cena od začiatku účtu (metriky, nie fakturované sumy — tie Google dopĺňa s oneskorením).
    hladaj(token, ucet, `SELECT metrics.cost_micros FROM customer WHERE segments.date BETWEEN '2020-01-01' AND '${do_}'`),
  ]);

  const podlaKampane = new Map<string, { zobrazenia: number; kliky: number; cena: number; konverzie: number }>();
  for (const r of metriky) {
    const id = String(r.campaign.id);
    const a = podlaKampane.get(id) ?? { zobrazenia: 0, kliky: 0, cena: 0, konverzie: 0 };
    a.zobrazenia += cislo(r.metrics.impressions);
    a.kliky += cislo(r.metrics.clicks);
    a.cena += Number(r.metrics.costMicros ?? 0);
    a.konverzie += cislo(r.metrics.conversions);
    podlaKampane.set(id, a);
  }

  const riadky: RiadokKampane[] = kampane.map((r) => {
    const m = podlaKampane.get(String(r.campaign.id)) ?? { zobrazenia: 0, kliky: 0, cena: 0, konverzie: 0 };
    return {
      id: String(r.campaign.id),
      nazov: r.campaign.name,
      stav: r.campaign.status,
      primarnyStav: r.campaign.primaryStatus ?? null,
      strategia: r.campaign.biddingStrategyType ?? null,
      rozpocetDenny: eur(r.campaignBudget?.amountMicros),
      zobrazenia: m.zobrazenia,
      kliky: m.kliky,
      cena: eur(m.cena),
      konverzie: Math.round(m.konverzie * 100) / 100,
    };
  });

  const den: DenGoogleAds[] = dni
    .map((r) => ({
      datum: r.segments.date as string,
      zobrazenia: cislo(r.metrics.impressions),
      kliky: cislo(r.metrics.clicks),
      cena: eur(r.metrics.costMicros),
      konverzie: Math.round(cislo(r.metrics.conversions) * 100) / 100,
    }))
    .sort((a, b) => a.datum.localeCompare(b.datum));

  const spolu = den.reduce(
    (s, d) => ({
      zobrazenia: s.zobrazenia + d.zobrazenia,
      kliky: s.kliky + d.kliky,
      cena: Math.round((s.cena + d.cena) * 100) / 100,
      konverzie: Math.round((s.konverzie + d.konverzie) * 100) / 100,
    }),
    { zobrazenia: 0, kliky: 0, cena: 0, konverzie: 0 },
  );
  const cenaCelkovo = eur(celkovo.reduce((s, r) => s + Number(r.metrics?.costMicros ?? 0), 0));

  return {
    nastavene: true,
    ucet: {
      id: String(info[0]?.customer?.id ?? ucet),
      nazov: info[0]?.customer?.descriptiveName ?? "Google Ads",
      mena: info[0]?.customer?.currencyCode ?? "EUR",
    },
    od,
    do: do_,
    spolu: { ...spolu, cenaCelkovo },
    kampane: riadky,
    dni: den,
    hladaneVyrazy: vyrazy.map((r) => ({
      vyraz: r.searchTermView.searchTerm,
      zobrazenia: cislo(r.metrics.impressions),
      kliky: cislo(r.metrics.clicks),
      cena: eur(r.metrics.costMicros),
    })),
  };
}
