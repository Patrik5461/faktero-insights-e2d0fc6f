/*
  Stav odoslanej eFaktúry — `getEfakturaStatus` a nočná synchronizácia:
  dôvod odmietnutia od odberateľa sa uloží, čas doručenia sa nestratí.
  ePošták je len mock fetchu, databáza pamäťová.
*/
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Riadok = Record<string, any>;
const tabulky: Record<string, Riadok[]> = {};

function dotaz(tabulka: string) {
  const filtre: ((r: Riadok) => boolean)[] = [];
  let zmena: Riadok | null = null;
  let jeden = false;
  const riadky = () => (tabulky[tabulka] ??= []);
  const b: any = {
    select: () => b,
    eq: (k: string, v: unknown) => (filtre.push((r) => r[k] === v), b),
    not: (k: string, _op: string, v: unknown) => (filtre.push((r) => (r[k] ?? null) !== v), b),
    order: () => b,
    limit: () => b,
    in: (k: string, v: unknown[]) => (filtre.push((r) => v.includes(r[k])), b),
    is: (k: string, v: unknown) => (filtre.push((r) => (r[k] ?? null) === v), b),
    maybeSingle: () => ((jeden = true), b),
    single: () => ((jeden = true), b),
    update: (data: Riadok) => ((zmena = data), b),
    then: (ok: (v: any) => void) => {
      const vyber = riadky().filter((r) => filtre.every((f) => f(r)));
      if (zmena) for (const r of vyber) Object.assign(r, zmena);
      // Aliasy výberu (`odpoved:raw_response->…`) databáza počíta sama — tu ručne.
      const data = vyber.map((r) => ({
        ...r,
        odpoved: r.raw_response?.faktero_odpoved ?? r.raw_response?.invoiceResponseStatus ?? null,
      }));
      ok({ data: jeden ? (data[0] ?? null) : data, error: null });
    },
  };
  return b;
}

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { from: (t: string) => dotaz(t) },
}));

const FIRMA = "5ec8ebf0-53ab-4eb5-904d-62b860778aa6";
const FIRM_ID = "44444444-4444-4444-8444-444444444444";
const DOC = "658a68dc-e7fd-45a6-9f22-8bf0def7238e";
const DORUCENA = "2026-12-04T19:15:41.594Z";

let odpovede: Record<string, unknown> = {};
let volania: string[] = [];

/** Stav dokumentu tak, ako ho ePošták vrátil po odmietnutí (pieskovisko 4. 12. 2026). */
const STAV_RE = {
  id: DOC,
  status: "rejected",
  deliveredAt: DORUCENA,
  acknowledgedAt: "2026-12-04T19:19:40.701Z",
  invoiceResponseStatus: "RE",
  statusHistory: [
    { status: "delivered", detail: "MLS AP received", timestamp: DORUCENA },
    {
      status: "invoice_response_rejected_received",
      detail: "InvoiceResponse RE mirrored from local buyer: Tovar/služba nebola objednaná",
      timestamp: "2026-12-04T19:19:40.701Z",
    },
  ],
};

beforeEach(() => {
  for (const k of Object.keys(tabulky)) delete tabulky[k];
  odpovede = {};
  volania = [];
  process.env.EPOSTAK_CLIENT_ID = "id";
  process.env.EPOSTAK_CLIENT_SECRET = "secret";
  process.env.EPOSTAK_ENV = "sandbox";
  for (const m of ["warn", "error"] as const) vi.spyOn(console, m).mockImplementation(() => {});
  vi.stubGlobal("fetch", async (u: string | URL) => {
    const url = String(u);
    volania.push(url);
    if (url.endsWith("/api/v1/auth/token"))
      return new Response(JSON.stringify({ access_token: "jwt", expires_in: 900 }), { status: 200 });
    const cesta = Object.keys(odpovede).find((c) => url.endsWith(c));
    if (!cesta) return new Response(JSON.stringify({ error: { code: "NOT_MOCKED" } }), { status: 404 });
    return new Response(JSON.stringify(odpovede[cesta]), { status: 200 });
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("getEfakturaStatus — odpoveď odberateľa", () => {
  it("odmietnutie: uloží kód, dôvod a čas zo zoznamu odpovedí", async () => {
    tabulky.efaktura_deliveries = [
      { id: "d1", company_id: FIRMA, provider_message_id: DOC, status: "delivered", delivered_at: DORUCENA },
    ];
    odpovede[`/api/v1/documents/${DOC}/status`] = STAV_RE;
    odpovede[`/api/v1/documents/${DOC}/responses`] = {
      documentId: DOC,
      responses: [
        {
          id: "r1",
          responseCode: "RE",
          note: "Tovar/služba nebola objednaná",
          senderPeppolId: "0245:5843291067",
          createdAt: "2026-12-04T19:19:40.701Z",
        },
      ],
    };
    const { getEfakturaStatus } = await import("./epostak.server");
    const r = await getEfakturaStatus(DOC, FIRM_ID);

    expect(r.odpoved).toEqual({
      kod: "RE",
      poznamka: "Tovar/služba nebola objednaná",
      kedy: "2026-12-04T19:19:40.701Z",
    });
    const d = tabulky.efaktura_deliveries[0];
    expect(d.status).toBe("rejected");
    expect(d.raw_response.faktero_odpoved).toEqual(r.odpoved);
    expect(d.raw_response.invoiceResponseStatus).toBe("RE");
    expect(volania.some((u) => u.endsWith(`/documents/${DOC}/responses`))).toBe(true);
  });

  it("C: rejected od ePoštáka neprepíše vyplnený delivered_at na null", async () => {
    tabulky.efaktura_deliveries = [
      { id: "d1", company_id: FIRMA, provider_message_id: DOC, status: "delivered", delivered_at: "2026-12-04T19:16:00Z" },
    ];
    odpovede[`/api/v1/documents/${DOC}/status`] = { ...STAV_RE, deliveredAt: undefined };
    odpovede[`/api/v1/documents/${DOC}/responses`] = { responses: [] };
    const { getEfakturaStatus } = await import("./epostak.server");
    await getEfakturaStatus(DOC, FIRM_ID);
    expect(tabulky.efaktura_deliveries[0].delivered_at).toBe("2026-12-04T19:16:00Z");
    expect(tabulky.efaktura_deliveries[0].status).toBe("rejected");
  });

  it("C: prázdny delivered_at doplní z deliveredAt ePoštáka aj pri rejected", async () => {
    tabulky.efaktura_deliveries = [
      { id: "d1", company_id: FIRMA, provider_message_id: DOC, status: "sent", delivered_at: null },
    ];
    odpovede[`/api/v1/documents/${DOC}/status`] = STAV_RE;
    const { getEfakturaStatus } = await import("./epostak.server");
    await getEfakturaStatus(DOC, FIRM_ID);
    expect(tabulky.efaktura_deliveries[0].delivered_at).toBe(DORUCENA);
  });

  it("zlyhaný zoznam odpovedí: dôvod sa vezme z histórie stavu", async () => {
    tabulky.efaktura_deliveries = [
      { id: "d1", company_id: FIRMA, provider_message_id: DOC, status: "delivered", delivered_at: DORUCENA },
    ];
    odpovede[`/api/v1/documents/${DOC}/status`] = STAV_RE;
    const { getEfakturaStatus } = await import("./epostak.server");
    const r = await getEfakturaStatus(DOC, FIRM_ID);
    expect(r.odpoved).toMatchObject({ kod: "RE", poznamka: "Tovar/služba nebola objednaná" });
  });

  it("bez odpovede odberateľa sa zoznam odpovedí nepýta", async () => {
    tabulky.efaktura_deliveries = [
      { id: "d1", company_id: FIRMA, provider_message_id: DOC, status: "sent", delivered_at: null },
    ];
    odpovede[`/api/v1/documents/${DOC}/status`] = { status: "delivered", deliveredAt: DORUCENA, statusHistory: [] };
    const { getEfakturaStatus } = await import("./epostak.server");
    const r = await getEfakturaStatus(DOC, FIRM_ID);
    expect(r.odpoved).toBeNull();
    expect(volania.some((u) => u.includes("/responses"))).toBe(false);
    expect(tabulky.efaktura_deliveries[0]).toMatchObject({ status: "delivered", delivered_at: DORUCENA });
    expect(tabulky.efaktura_deliveries[0].raw_response.faktero_odpoved).toBeUndefined();
  });
});

describe("nočná synchronizácia — doručené sa doťahujú, kým neodpovie odberateľ", () => {
  it("doručenú bez odpovede sa pýta, odmietnutú a zaplatenú nie", async () => {
    const teraz = new Date().toISOString();
    tabulky.efaktura_deliveries = [
      { id: "a", company_id: FIRMA, provider_message_id: "doc-a", status: "delivered", sent_at: teraz },
      { id: "b", company_id: FIRMA, provider_message_id: "doc-b", status: "rejected", sent_at: teraz },
      { id: "c", company_id: FIRMA, provider_message_id: "doc-c", status: "accepted", sent_at: teraz, raw_response: { invoiceResponseStatus: "PD" } },
      { id: "d", company_id: FIRMA, provider_message_id: "doc-d", status: "delivered", sent_at: "2026-01-01T00:00:00Z" },
    ];
    tabulky.efaktura_received_documents = [];
    for (const x of ["a", "b", "c", "d"]) odpovede[`/api/v1/documents/doc-${x}/status`] = { status: "delivered" };
    odpovede["/api/v1/inbound/documents"] = { documents: [] };
    const { synchronizujFirmu } = await import("./nocna-uloha.server");
    const v = await synchronizujFirmu(FIRMA, FIRM_ID);
    expect(v.chyba).toBeUndefined();
    expect(v.obnovenychStavov).toBe(1);
    expect(volania.filter((u) => u.includes("/status")).map((u) => u.split("/")[6])).toEqual(["doc-a"]);
  });
});
