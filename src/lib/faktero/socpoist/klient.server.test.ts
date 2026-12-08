/*
  Klient B2B API Sociálnej poisťovne — výmena tokenov, opakovanie, chyby.
  Všetko proti podvrhnutému `fetch`; ostré SP testy volať nesmú
  (testy-bez-odosielania.ts by to zablokoval).
*/
import { describe, expect, it, vi } from "vitest";
import { SpKlient, SP_IDM } from "./klient.server";
import { jeChybaTokenu, jeSpChyba, popisChybySp } from "./chyby";

function jwt(telo: Record<string, unknown>) {
  const b = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
  return `${b({ alg: "HS256" })}.${b(telo)}.podpis`;
}
const OFFLINE = jwt({ typ: "Offline", iat: 1_760_000_000, azp: "b2b", x: "a".repeat(80) });

type Odpoved = { status?: number; json?: unknown; text?: string };
function podvrh(trasy: (url: string, init: RequestInit) => Odpoved) {
  const volania: { url: string; init: RequestInit }[] = [];
  const f = vi.fn(async (u: any, init: any) => {
    const url = String(u);
    volania.push({ url, init });
    const o = trasy(url, init);
    const telo = o.text ?? JSON.stringify(o.json ?? {});
    return new Response(telo, { status: o.status ?? 200 });
  });
  return { f: f as unknown as typeof fetch, volania };
}

const IDM_OK = (refresh: string | null = "kratky-refresh") => ({
  json: { access_token: "AT-1", expires_in: 300, refresh_token: refresh, refresh_expires_in: 1800 },
});

let n = 0;
const kluc = () => `firma-${++n}`;

describe("SpKlient — tokeny", () => {
  it("OFFLINE token vymení na IDM za ACCESS token (client_id b2b, grant refresh_token) a použije ho v API", async () => {
    const { f, volania } = podvrh((url) =>
      url === SP_IDM ? IDM_OK() : { text: "OK at 2026-12-08T10:00:00" },
    );
    const pouzity = vi.fn();
    const k = new SpKlient({ offlineToken: OFFLINE, kluc: kluc(), fetch: f, spanok: async () => {}, naPouzitieTokenu: pouzity });
    expect(await k.ping()).toContain("OK");
    const idm = volania[0]!;
    expect(idm.url).toBe(SP_IDM);
    const telo = new URLSearchParams(String(idm.init.body));
    expect(telo.get("client_id")).toBe("b2b");
    expect(telo.get("grant_type")).toBe("refresh_token");
    expect(telo.get("refresh_token")).toBe(OFFLINE);
    expect(volania[1]!.url).toBe("https://esluzby.socpoist.sk/portal/b2b/ping");
    expect((volania[1]!.init.headers as any).authorization).toBe("Bearer AT-1");
    expect(pouzity).toHaveBeenCalledTimes(1);
  });

  it("ACCESS token sa drží v pamäti — druhé volanie nejde na IDM", async () => {
    const { f, volania } = podvrh((url) => (url === SP_IDM ? IDM_OK() : { text: "OK" }));
    const k = new SpKlient({ offlineToken: OFFLINE, kluc: kluc(), fetch: f, spanok: async () => {} });
    await k.ping();
    await k.ping();
    expect(volania.filter((v) => v.url === SP_IDM)).toHaveLength(1);
  });

  it("rotovaný OFFLINE token z IDM oznámi na uloženie", async () => {
    const novy = jwt({ typ: "Offline", iat: 1_770_000_000, azp: "b2b" });
    const { f } = podvrh((url) => (url === SP_IDM ? IDM_OK(novy) : { text: "OK" }));
    const ulozit = vi.fn();
    const k = new SpKlient({ offlineToken: OFFLINE, kluc: kluc(), fetch: f, spanok: async () => {}, naNovyOfflineToken: ulozit });
    await k.ping();
    expect(ulozit).toHaveBeenCalledWith(novy);
  });

  it("invalid_grant z IDM = token neplatí (chyba „token“ s návodom na nový)", async () => {
    const { f } = podvrh(() => ({ status: 400, json: { error: "invalid_grant", error_description: "Offline session not active" } }));
    const k = new SpKlient({ offlineToken: OFFLINE, kluc: kluc(), fetch: f, spanok: async () => {} });
    const e = await k.ping().catch((x) => x);
    expect(jeChybaTokenu(e)).toBe(true);
    expect(popisChybySp(e)).toMatch(/Vydajte nový OFFLINE token/);
  });

  it("401 z API: raz si vypýta nový ACCESS token a zopakuje; druhé 401 = chýba oprávnenie", async () => {
    let api = 0;
    const { f, volania } = podvrh((url) => {
      if (url === SP_IDM) return IDM_OK();
      api++;
      return { status: 401, json: { info: { statusKod: 401, errorKod: "b2b.error.unauthorized", errorSprava: "Neauthorizovaný prístup" } } };
    });
    const k = new SpKlient({ offlineToken: OFFLINE, kluc: kluc(), fetch: f, spanok: async () => {} });
    const e = await k.saldokonto("1234567890").catch((x) => x);
    expect(api).toBe(2);
    expect(volania.filter((v) => v.url === SP_IDM)).toHaveLength(2);
    expect(jeSpChyba(e) && e.druh).toBe("opravnenie");
  });
});

describe("SpKlient — opakovanie pri 5xx", () => {
  it("čítanie (GET) pri náhodnom 500 zopakuje s odstupom 0,7 / 2 / 5 s", async () => {
    let api = 0;
    const odstupy: number[] = [];
    const { f } = podvrh((url) => {
      if (url === SP_IDM) return IDM_OK();
      api++;
      return api < 3
        ? { status: 500, json: { info: { statusKod: 500, errorKod: "b2b.error.extcallfail" } } }
        : { json: { info: { statusKod: 200 }, responseData: [{ typPolozky: "PREDPIS", suma: 10 }] } };
    });
    const k = new SpKlient({ offlineToken: OFFLINE, kluc: kluc(), fetch: f, spanok: async (ms) => void odstupy.push(ms) });
    const r = await k.saldokonto("1234567890");
    expect(r.responseData).toHaveLength(1);
    expect(odstupy).toEqual([700, 2000]);
  });

  it("chybový kód v obálke `info.statusKod` sa berie aj pri HTTP 200", async () => {
    const { f } = podvrh((url) =>
      url === SP_IDM ? IDM_OK() : { status: 200, json: { info: { statusKod: 404, errorSprava: "ND nenájdená" } } },
    );
    const k = new SpKlient({ offlineToken: OFFLINE, kluc: kluc(), fetch: f, spanok: async () => {} });
    const e = await k.detailNd("OS", "404", "1234567890").catch((x) => x);
    expect(jeSpChyba(e) && e.druh).toBe("nenajdene");
  });

  it("odoslanie (POST) pri 500 NEopakuje — SP mohla dokument prijať", async () => {
    let api = 0;
    const { f } = podvrh((url) => {
      if (url === SP_IDM) return IDM_OK();
      api++;
      return { status: 500, json: { info: { statusKod: 500 } } };
    });
    const k = new SpKlient({ offlineToken: OFFLINE, kluc: kluc(), fetch: f, spanok: async () => {} });
    const e = await k.nahrajDokument("mvvpp", "1234567890", "<mvpp/>").catch((x) => x);
    expect(api).toBe(1);
    expect(jeSpChyba(e) && e.status).toBe(500);
  });

  it("odoslanie pri 503 zopakuje a pošle XML ako base64 v requestData", async () => {
    let api = 0;
    const { f, volania } = podvrh((url) => {
      if (url === SP_IDM) return IDM_OK();
      api++;
      return api === 1
        ? { status: 503, text: "" }
        : { json: { info: { statusKod: 200 }, responseData: { imported: true, cisloDokumentuEzu: "EZU-1", chyby: [], varovania: [] } } };
    });
    const k = new SpKlient({ offlineToken: OFFLINE, kluc: kluc(), fetch: f, spanok: async () => {} });
    const r = await k.nahrajDokument("rlfo", "1234567890", "<spRegListZec>Ľ</spRegListZec>");
    expect(r.responseData?.cisloDokumentuEzu).toBe("EZU-1");
    const posledne = volania.at(-1)!;
    expect(posledne.url).toBe("https://esluzby.socpoist.sk/portal/b2b/ekp/odv/uploadDokumentRlfo/1234567890");
    const telo = JSON.parse(String(posledne.init.body));
    expect(Buffer.from(telo.requestData, "base64").toString("utf8")).toBe("<spRegListZec>Ľ</spRegListZec>");
  });

  it("UP, PDGP a OPLN idú ako multipart súbor", async () => {
    const { f, volania } = podvrh((url) =>
      url === SP_IDM ? IDM_OK() : { json: { info: { statusKod: 200 }, responseData: { imported: true } } },
    );
    const k = new SpKlient({ offlineToken: OFFLINE, kluc: kluc(), fetch: f, spanok: async () => {} });
    await k.nahrajDokument("opln", "1234567890", "<x/>");
    const posledne = volania.at(-1)!;
    expect(posledne.url).toContain("/uploadDokumentOpln/1234567890");
    expect(posledne.init.body).toBeInstanceOf(FormData);
    expect((posledne.init.body as FormData).get("file")).toBeTruthy();
  });

  it("ND a ePN posielajú VS ako authValue", async () => {
    const { f, volania } = podvrh((url) => (url === SP_IDM ? IDM_OK() : { json: { info: { statusKod: 200 }, responseData: [] } }));
    const k = new SpKlient({ offlineToken: OFFLINE, kluc: kluc(), fetch: f, spanok: async () => {} });
    await k.zoznamEpnZaObdobie("2026-11-01", "2026-12-01", "1234567890");
    const u = new URL(volania.at(-1)!.url);
    expect(u.pathname).toBe("/portal/b2b/epn/epnInRange");
    expect(u.searchParams.get("authValue")).toBe("1234567890");
    expect(u.searchParams.get("dateFrom")).toBe("2026-11-01");
  });
});
