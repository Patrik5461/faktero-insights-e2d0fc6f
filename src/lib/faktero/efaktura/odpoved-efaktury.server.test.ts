/*
  Odpoveď dodávateľovi na prijatú eFaktúru (FAK-689) — server. ePošták je len
  mock fetchu, naostro sa nevolá nič; databáza je pamäťová.
*/
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Riadok = Record<string, any>;
const tabulky: Record<string, Riadok[]> = {};

function dotaz(tabulka: string) {
  const filtre: ((r: Riadok) => boolean)[] = [];
  let akcia: { druh: "insert" | "update" | "upsert"; data: Riadok; onConflict?: string } | null = null;
  let jeden = false;
  const riadky = () => (tabulky[tabulka] ??= []);
  const b: any = {
    select: () => b,
    eq: (k: string, v: unknown) => (filtre.push((r) => r[k] === v), b),
    is: (k: string, v: unknown) => (filtre.push((r) => (r[k] ?? null) === v), b),
    in: (k: string, v: unknown[]) => (filtre.push((r) => v.includes(r[k])), b),
    order: () => b,
    limit: () => b,
    maybeSingle: () => ((jeden = true), b),
    single: () => ((jeden = true), b),
    insert: (data: Riadok) => ((akcia = { druh: "insert", data }), b),
    update: (data: Riadok) => ((akcia = { druh: "update", data }), b),
    upsert: (data: Riadok, o?: { onConflict?: string }) => (
      (akcia = { druh: "upsert", data, onConflict: o?.onConflict }), b
    ),
    then: (ok: (v: any) => void) => {
      if (akcia?.druh === "insert") {
        riadky().push({ ...akcia.data });
        return ok({ data: [akcia.data], error: null });
      }
      if (akcia?.druh === "upsert") {
        const k = akcia.onConflict!;
        const i = riadky().findIndex((r) => r[k] === akcia!.data[k]);
        if (i >= 0) riadky()[i] = { ...riadky()[i], ...akcia.data };
        else riadky().push({ ...akcia.data });
        return ok({ data: null, error: null });
      }
      const vyber = riadky().filter((r) => filtre.every((f) => f(r)));
      if (akcia?.druh === "update") {
        for (const r of vyber) Object.assign(r, akcia.data);
        return ok({ data: vyber, error: null });
      }
      ok({ data: jeden ? (vyber[0] ?? null) : vyber, error: null });
    },
  };
  return b;
}

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { from: (t: string) => dotaz(t) },
}));

const FIRMA = "5ec8ebf0-53ab-4eb5-904d-62b860778aa6";
const INA_FIRMA = "6ec8ebf0-53ab-4eb5-904d-62b860778aa6";
const EF = "11111111-1111-4111-8111-111111111111";
const PRIJATA = "22222222-2222-4222-8222-222222222222";
const EPOSTAK_DOC = "33333333-3333-4333-8333-333333333333";
const FIRM_ID = "44444444-4444-4444-8444-444444444444";
const POUZIVATEL = "55555555-5555-4555-8555-555555555555";

type Odpoved = { status: number; telo: unknown };
let odpovede: Record<string, Odpoved> = {};
let volania: { url: string; metoda: string; hlavicky: Record<string, string>; telo: any }[] = [];
let siet = true;

/** Klient prihláseného — len na kontrolu prístupu (`overPristup`). */
function pouzivatel(firmy: string[] = [FIRMA], rola = "accountant") {
  return {
    from: () => ({
      select: () => ({
        eq: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { role: rola } }) }) }),
      }),
    }),
    rpc: async () => ({ data: firmy }),
  };
}

const respond = () => volania.filter((v) => v.url.includes("/respond"));

beforeEach(() => {
  for (const k of Object.keys(tabulky)) delete tabulky[k];
  tabulky.efaktura_received_documents = [
    {
      id: EF,
      company_id: FIRMA,
      channel: "peppol",
      document_number: "FA-2026-1",
      matched_supplier_invoice_id: PRIJATA,
      nespracovany_id: null,
      parsed_data: { providerMessageId: "msg-1", epostakDocumentId: EPOSTAK_DOC },
    },
  ];
  tabulky.purchase_invoices = [
    {
      id: PRIJATA,
      company_id: FIRMA,
      status: "received",
      zauctovane_at: null,
      exported_at: null,
      locked_at: null,
      deleted_at: null,
      efaktura_schvalenie: null,
      auto_uctovanie_at: "2026-12-04T10:00:00Z",
    },
  ];
  tabulky.efaktura_profiles = [{ company_id: FIRMA, epostak_firm_id: FIRM_ID, prijem_schvalit: false }];
  tabulky.companies = [{ id: FIRMA, testovacia_pre: null }];
  odpovede = {};
  volania = [];
  siet = true;
  process.env.EPOSTAK_CLIENT_ID = "id";
  process.env.EPOSTAK_CLIENT_SECRET = "secret";
  process.env.EPOSTAK_ENV = "sandbox";
  for (const m of ["warn", "error"] as const) vi.spyOn(console, m).mockImplementation(() => {});
  vi.stubGlobal("fetch", async (u: string | URL, o: any = {}) => {
    const url = String(u);
    volania.push({ url, metoda: o.method ?? "GET", hlavicky: o.headers ?? {}, telo: o.body ? JSON.parse(o.body) : null });
    if (url.endsWith("/api/v1/auth/token"))
      return new Response(JSON.stringify({ access_token: "jwt", expires_in: 900 }), { status: 200 });
    if (!siet) throw new TypeError("fetch failed");
    const cesta = Object.keys(odpovede).find((c) => url.includes(c));
    if (!cesta) return new Response(JSON.stringify({ error: { code: "NOT_MOCKED" } }), { status: 500 });
    return new Response(JSON.stringify(odpovede[cesta].telo), { status: odpovede[cesta].status });
  });
  odpovede[`/api/v1/documents/${EPOSTAK_DOC}/respond`] = {
    status: 200,
    telo: {
      documentId: EPOSTAK_DOC,
      responseStatus: "RE",
      respondedAt: "2026-12-04T12:00:00Z",
      peppolMessageId: "peppol-msg-9",
      dispatchStatus: "sent",
    },
  };
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function odpovedz(v: Partial<{ stav: "accepted" | "rejected" | "paid"; dovod: string | null; odoslat: boolean }>, ctx = pouzivatel()) {
  const { odpovedzNaEfakturu } = await import("./odpoved-efaktury.server");
  return odpovedzNaEfakturu(
    { supabase: ctx, userId: POUZIVATEL },
    { companyId: FIRMA, dokumentId: EF, stav: v.stav ?? "rejected", dovod: v.dovod, odoslat: v.odoslat },
  );
}

describe("odmietnutie eFaktúry", () => {
  it("pošle RE s dôvodom na /api/v1/documents/{id}/respond, uloží stav a zablokuje faktúru", async () => {
    const r = await odpovedz({ stav: "rejected", dovod: "Nesprávna suma — chýba zľava" });
    expect(r).toMatchObject({ stav: "rejected", dorucenie: "sent", idempotentne: false });

    const [v] = respond();
    expect(v.metoda).toBe("POST");
    expect(v.url).toBe(`https://dev.epostak.sk/api/v1/documents/${EPOSTAK_DOC}/respond`);
    expect(v.telo).toEqual({ status: "RE", note: "Nesprávna suma — chýba zľava" });
    expect(v.hlavicky["X-Firm-Id"]).toBe(FIRM_ID);
    expect(v.hlavicky["Idempotency-Key"]).toBe(`faktero-odpoved:${EF}:rejected`);

    expect(tabulky.efaktura_odpovede[0]).toMatchObject({
      received_id: EF,
      purchase_invoice_id: PRIJATA,
      stav: "rejected",
      dorucenie: "sent",
      dovod: "Nesprávna suma — chýba zľava",
      peppol_message_id: "peppol-msg-9",
      odpovedal: POUZIVATEL,
    });
    expect(tabulky.purchase_invoices[0].efaktura_schvalenie).toBe("odmietnuta");
    expect(tabulky.platform_audit_logs[0]).toMatchObject({ action: "efaktura_odpoved", entity_id: EF });
  });

  it("bez dôvodu sa nič nepošle", async () => {
    await expect(odpovedz({ stav: "rejected", dovod: "" })).rejects.toThrow(/dôvod odmietnutia/);
    await expect(odpovedz({ stav: "rejected", dovod: "zle" })).rejects.toThrow(/aspoň 5/);
    expect(respond()).toHaveLength(0);
    expect(tabulky.efaktura_odpovede ?? []).toHaveLength(0);
  });

  it("zaúčtovanú alebo odovzdanú do Pohody odmietnuť nejde (treba dobropis)", async () => {
    tabulky.purchase_invoices[0].zauctovane_at = "2026-12-01T10:00:00Z";
    await expect(odpovedz({ dovod: "Nesprávna suma" })).rejects.toThrow(/dobropis/);
    tabulky.purchase_invoices[0].zauctovane_at = null;
    tabulky.purchase_invoices[0].exported_at = "2026-12-01T10:00:00Z";
    await expect(odpovedz({ dovod: "Nesprávna suma" })).rejects.toThrow(/Pohody/);
    expect(respond()).toHaveLength(0);
  });

  it("opakovanie toho istého stavu ePoštáka znova nevolá, iný stav Peppol nedovolí", async () => {
    await odpovedz({ dovod: "Duplicitná faktúra" });
    const druhy = await odpovedz({ dovod: "Duplicitná faktúra" });
    expect(druhy.idempotentne).toBe(true);
    expect(respond()).toHaveLength(1);
    await expect(odpovedz({ stav: "accepted" })).rejects.toThrow(/nedovolí/);
    expect(respond()).toHaveLength(1);
  });

  it("202 (failed_queued) = vo fronte ePoštáka", async () => {
    odpovede[`/api/v1/documents/${EPOSTAK_DOC}/respond`] = {
      status: 202,
      telo: { documentId: EPOSTAK_DOC, responseStatus: "RE", dispatchStatus: "failed_queued", dispatchError: "AP timeout", peppolMessageId: null },
    };
    const r = await odpovedz({ dovod: "Nesprávne údaje odberateľa" });
    expect(r.dorucenie).toBe("queued");
    expect(r.chyba).toBe("AP timeout");
  });

  it("výpadok siete: uloží sa ako chyba, faktúra je aj tak zablokovaná a dá sa skúsiť znova tým istým kľúčom", async () => {
    siet = false;
    const r = await odpovedz({ dovod: "Tovar nebol objednaný" });
    expect(r.dorucenie).toBe("failed");
    expect(tabulky.purchase_invoices[0].efaktura_schvalenie).toBe("odmietnuta");
    siet = true;
    const znova = await odpovedz({ dovod: "Tovar nebol objednaný" });
    expect(znova.dorucenie).toBe("sent");
    const kluce = respond().map((v) => v.hlavicky["Idempotency-Key"]);
    expect(new Set(kluce).size).toBe(1);
    expect(tabulky.efaktura_odpovede[0].historia).toHaveLength(2);
  });

  it("staršia eFaktúra bez uloženého id ePoštáka sa dohľadá v zozname prijatých", async () => {
    tabulky.efaktura_received_documents[0].parsed_data = { providerMessageId: "msg-1" };
    odpovede["/api/v1/inbound/documents"] = {
      status: 200,
      telo: { documents: [{ id: EPOSTAK_DOC, peppol_message_id: "msg-1" }] },
    };
    const r = await odpovedz({ dovod: "Nesprávna suma" });
    expect(r.dorucenie).toBe("sent");
    expect(tabulky.efaktura_received_documents[0].parsed_data.epostakDocumentId).toBe(EPOSTAK_DOC);
  });
});

describe("schválenie a zaplatenie", () => {
  it("schválenie zruší blok „čaká na schválenie“ a vráti faktúru do fronty zaúčtovania", async () => {
    tabulky.purchase_invoices[0].efaktura_schvalenie = "caka";
    odpovede[`/api/v1/documents/${EPOSTAK_DOC}/respond`] = {
      status: 200,
      telo: { documentId: EPOSTAK_DOC, responseStatus: "AP", dispatchStatus: "sent", peppolMessageId: "m" },
    };
    const r = await odpovedz({ stav: "accepted" });
    expect(r.dorucenie).toBe("sent");
    expect(respond()[0].telo).toEqual({ status: "AP" });
    expect(tabulky.purchase_invoices[0].efaktura_schvalenie).toBe("schvalena");
    expect(tabulky.purchase_invoices[0].auto_uctovanie_at).toBeNull();
  });

  it("schválenie len vo Fakteri nič nepošle a neskôr ide poslať Zaplatená", async () => {
    tabulky.purchase_invoices[0].efaktura_schvalenie = "caka";
    const r = await odpovedz({ stav: "accepted", odoslat: false });
    expect(r.dorucenie).toBe("neodoslane");
    expect(respond()).toHaveLength(0);
    expect(tabulky.purchase_invoices[0].efaktura_schvalenie).toBe("schvalena");

    await expect(odpovedz({ stav: "paid" })).rejects.toThrow(/uhradená/);
    tabulky.purchase_invoices[0].status = "paid";
    const z = await odpovedz({ stav: "paid" });
    expect(z.dorucenie).toBe("sent");
    expect(respond()[0].telo).toEqual({ status: "PD" });
  });
});

describe("práva a firma", () => {
  it("bez práva upravovať doklady sa nič nepošle", async () => {
    await expect(odpovedz({ dovod: "Nesprávna suma" }, pouzivatel([INA_FIRMA], "custom"))).rejects.toThrow(
      /oprávnenie/,
    );
    expect(respond()).toHaveLength(0);
  });

  it("eFaktúra inej firmy sa nenájde", async () => {
    tabulky.efaktura_received_documents[0].company_id = INA_FIRMA;
    await expect(odpovedz({ dovod: "Nesprávna suma" })).rejects.toThrow(/nenašla/);
  });

  it("testovacia firma nič neodošle", async () => {
    tabulky.companies[0].testovacia_pre = "x";
    await expect(odpovedz({ dovod: "Nesprávna suma" })).rejects.toThrow(/Testovacia firma/);
    expect(respond()).toHaveLength(0);
  });
});

describe("po zaevidovaní", () => {
  it("odmietnutá ešte v zozname eFaktúr sa zaeviduje zablokovaná, inak podľa nastavenia", async () => {
    const { oznacPoZaevidovani } = await import("./odpoved-efaktury.server");
    tabulky.efaktura_odpovede = [{ received_id: EF, stav: "rejected" }];
    await oznacPoZaevidovani(FIRMA, EF, PRIJATA);
    expect(tabulky.purchase_invoices[0].efaktura_schvalenie).toBe("odmietnuta");
    expect(tabulky.efaktura_odpovede[0].purchase_invoice_id).toBe(PRIJATA);

    tabulky.efaktura_odpovede = [];
    tabulky.purchase_invoices[0].efaktura_schvalenie = null;
    tabulky.efaktura_profiles[0].prijem_schvalit = true;
    await oznacPoZaevidovani(FIRMA, EF, PRIJATA);
    expect(tabulky.purchase_invoices[0].efaktura_schvalenie).toBe("caka");
  });

  it("zaúčtovanú faktúru (pripojenie) nemení", async () => {
    const { oznacPoZaevidovani } = await import("./odpoved-efaktury.server");
    tabulky.efaktura_profiles[0].prijem_schvalit = true;
    tabulky.purchase_invoices[0].zauctovane_at = "2026-12-01T10:00:00Z";
    await oznacPoZaevidovani(FIRMA, EF, PRIJATA);
    expect(tabulky.purchase_invoices[0].efaktura_schvalenie).toBeNull();
  });
});
