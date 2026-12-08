/*
  Odoslanie do SP: žiadne dvojité odoslanie (hash + zámok), mapovanie
  odpovede, neistý výsledok pri 500, synchronizácia do kópie. Databáza aj
  SP sú podvrhnuté (FalosnaDb, SpKlient s falošným fetch).
*/
import { describe, expect, it, vi } from "vitest";
import { FalosnaDb } from "./__testy__/falosna-db";
import { DuplicitneOdoslanie, pripravOdoslanie, stavPoChybe, vykonajOdoslanie, vysledokImportu } from "./odoslanie.server";
import { SpChyba } from "./chyby";
import { SpKlient, SP_IDM } from "./klient.server";
import { synchronizujFirmu } from "./sync.server";

const FIRMA = "11111111-1111-4111-8111-111111111111";
const POUZIVATEL = "22222222-2222-4222-8222-222222222222";

function db() {
  const d = new FalosnaDb();
  d.from("sp_pripojenia");
  d.tabulky.sp_pripojenia!.push({ company_id: FIRMA, vs: "1234567890", kod_reg_szco: null });
  return d;
}

const priprava = (obsah = "<mvpp>1</mvpp>") => ({
  companyId: FIRMA,
  userId: POUZIVATEL,
  druh: "mvvpp" as const,
  obsah,
  nazov: "Mesačný výkaz 2026-11",
  zdroj: "subor" as const,
});

function klient(odpoved: (url: string) => { status?: number; json?: unknown; text?: string }) {
  const f = vi.fn(async (u: any) => {
    const url = String(u);
    if (url === SP_IDM) return new Response(JSON.stringify({ access_token: "AT", expires_in: 300 }), { status: 200 });
    const o = odpoved(url);
    return new Response(o.text ?? JSON.stringify(o.json ?? {}), { status: o.status ?? 200 });
  });
  return {
    k: new SpKlient({ offlineToken: "offline", kluc: `t-${Math.random()}`, fetch: f as any, spanok: async () => {} }),
    f,
  };
}

describe("Idempotencia odoslania", () => {
  it("ten istý obsah sa nedá rozbehnúť dvakrát (dvojklik)", async () => {
    const d = db();
    const prvy = await pripravOdoslanie(priprava(), d);
    expect(prvy.hash).toMatch(/^[0-9a-f]{64}$/);
    await expect(pripravOdoslanie(priprava(), d)).rejects.toThrow(/práve odosiela/);
    // Súbežný pokus, ktorý by prešiel kontrolou, zastaví jedinečný index (23505).
    expect(d.tabulky.sp_odoslane).toHaveLength(1);
    expect(d.obsahy.get(prvy.id)).toBe("<mvpp>1</mvpp>");
  });

  it("prijatý dokument sa druhýkrát neodošle; iný obsah áno", async () => {
    const d = db();
    const { id } = await pripravOdoslanie(priprava(), d);
    const { k } = klient(() => ({ json: { info: { statusKod: 200 }, responseData: { imported: true, cisloDokumentuEzu: "EZU-7", chyby: [], varovania: [] } } }));
    expect(await vykonajOdoslanie(id, { db: d, klient: k })).toEqual({ stav: "prijate" });
    const r = d.tabulky.sp_odoslane![0]!;
    expect(r).toMatchObject({ stav: "prijate", cislo_dokumentu_ezu: "EZU-7", pokusy: 1, chyba: null });
    await expect(pripravOdoslanie(priprava(), d)).rejects.toThrow(/už Sociálna poisťovňa prijala.*EZU-7/);
    await expect(pripravOdoslanie(priprava("<mvpp>2</mvpp>"), d)).resolves.toHaveProperty("id");
  });

  it("zamietnutý dokument (chyby SP) sa dá po oprave odoslať znova", async () => {
    const d = db();
    const { id } = await pripravOdoslanie(priprava(), d);
    const { k } = klient(() => ({ json: { info: { statusKod: 200 }, responseData: { imported: false, pocetChyb: 1, chyby: ["Riadok 2: chýba IČPV"], varovania: [] } } }));
    expect(await vykonajOdoslanie(id, { db: d, klient: k })).toEqual({ stav: "zamietnute" });
    expect(d.tabulky.sp_odoslane![0]!.chyba).toBe("Riadok 2: chýba IČPV");
    await expect(pripravOdoslanie(priprava(), d)).resolves.toHaveProperty("id");
  });

  it("500 pri odoslaní = neisté; opakovanie len s výslovným potvrdením", async () => {
    const d = db();
    const { id } = await pripravOdoslanie(priprava(), d);
    const { k, f } = klient(() => ({ status: 500, json: { info: { statusKod: 500 } } }));
    expect(await vykonajOdoslanie(id, { db: d, klient: k })).toEqual({ stav: "neiste" });
    expect(f.mock.calls.filter((c) => String(c[0]) !== SP_IDM)).toHaveLength(1);
    await expect(pripravOdoslanie(priprava(), d)).rejects.toBeInstanceOf(DuplicitneOdoslanie);
    const znova = await pripravOdoslanie({ ...priprava(), ajPoNeistom: true }, d);
    expect(znova.id).not.toBe(id);
    expect(d.tabulky.sp_odoslane!.find((r) => r.id === id)!.stav).toBe("chyba");
  });

  it("503 aj po opakovaní = chyba (nedoručené, dá sa zopakovať bez potvrdenia)", async () => {
    const d = db();
    const { id } = await pripravOdoslanie(priprava(), d);
    const { k } = klient(() => ({ status: 503, text: "" }));
    expect(await vykonajOdoslanie(id, { db: d, klient: k })).toEqual({ stav: "chyba" });
    await expect(pripravOdoslanie(priprava(), d)).resolves.toHaveProperty("id");
  });

  it("odmietnutý token označí pripojenie stavom „token“", async () => {
    const d = db();
    const { id } = await pripravOdoslanie(priprava(), d);
    const f = vi.fn(async () => new Response(JSON.stringify({ error: "invalid_grant" }), { status: 400 }));
    const k = new SpKlient({ offlineToken: "x", kluc: "tok", fetch: f as any, spanok: async () => {} });
    expect(await vykonajOdoslanie(id, { db: d, klient: k })).toEqual({ stav: "chyba" });
    expect(d.tabulky.sp_pripojenia![0]!.stav).toBe("token");
  });

  it("mapovanie odpovede a chýb", () => {
    expect(vysledokImportu({ responseData: { imported: true, cisloDokumentuEzu: "E" } })).toMatchObject({ stav: "prijate", cislo: "E" });
    // SZČO upload vracia DTO bez obálky.
    expect(vysledokImportu({ imported: false, chyby: ["x"] })).toMatchObject({ stav: "zamietnute", chyby: ["x"] });
    expect(stavPoChybe(new SpChyba("nedostupne", "x", 500))).toBe("neiste");
    expect(stavPoChybe(new SpChyba("nedostupne", "x", 503))).toBe("chyba");
    expect(stavPoChybe(new Error("sieť"))).toBe("chyba");
  });
});

describe("Denná synchronizácia do kópie", () => {
  it("ping, saldokonto so súhrnom, chyby, výkazy a ePN; chyba jedného kroku nezastaví ostatné", async () => {
    const d = db();
    const { k } = klient((url) => {
      const u = new URL(url);
      if (u.pathname.endsWith("/b2b/ping")) return { text: "OK" };
      if (u.pathname.includes("/saldokonto/"))
        return { json: { info: { statusKod: 200 }, responseData: [{ typPolozky: "PREDPIS", suma: 100, datumSplatnostiUhrady: "2026-11-10T00:00:00" }] } };
      if (u.pathname.includes("/chybyRegistracie/"))
        return { json: { info: { statusKod: 200 }, responseData: [{ cisloDokumentuEzu: "E1" }, { cisloDokumentuEzu: "E2" }] } };
      if (u.pathname.includes("/regzamestnavatel/")) return { status: 500, json: { info: { statusKod: 500 } } };
      if (u.pathname.endsWith("/epn/epnInRange")) return { json: { info: { statusKod: 200 }, responseData: ["PN-1"] } };
      if (u.pathname.endsWith("/epn/epn/PN-1"))
        return { json: { info: { statusKod: 200 }, responseData: { identifikatorPn: "PN-1", stav: "Aktivna" } } };
      return { json: { info: { statusKod: 200 }, responseData: [] } };
    });
    const r = await synchronizujFirmu(FIRMA, { db: d, klient: k, dnes: "2026-12-08", casDo: Date.now() + 20_000 });
    expect(r.ok).toBe(false);
    expect(r.kroky.find((x) => x.krok === "registracia_zamestnavatela")?.ok).toBe(false);
    expect(r.kroky.filter((x) => x.ok).length).toBeGreaterThan(10);
    const p = d.tabulky.sp_pripojenia![0]!;
    expect(p).toMatchObject({ saldo: 100, chyby_pocet: 2, sync_stav: "ciastocne", stav: "ok" });
    const cache = d.tabulky.sp_cache!;
    expect(cache.find((c) => c.druh === "epn" && c.kluc === "PN-1")?.data).toMatchObject({ stav: "Aktivna" });
    expect(cache.find((c) => c.druh === "mv" && c.kluc === "202612")).toBeTruthy();
  });

  it("odmietnutý token zastaví synchronizáciu a označí pripojenie", async () => {
    const d = db();
    const f = vi.fn(async () => new Response(JSON.stringify({ error: "invalid_grant" }), { status: 400 }));
    const k = new SpKlient({ offlineToken: "x", kluc: "sync-tok", fetch: f as any, spanok: async () => {} });
    const r = await synchronizujFirmu(FIRMA, { db: d, klient: k, dnes: "2026-12-08" });
    expect(r.kroky).toHaveLength(1);
    expect(d.tabulky.sp_pripojenia![0]).toMatchObject({ stav: "token", sync_stav: "chyba" });
  });
});
