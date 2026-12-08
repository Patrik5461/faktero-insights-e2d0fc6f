/*
  Klient B2B API Sociálnej poisťovne (esluzby.socpoist.sk/portal).

  Prihlásenie (z popisu API): OFFLINE token vydaný v portáli SP sa vymení na
  IDM za ACCESS token (5 min) a REFRESH token (10 h / 30 min nečinnosti):

    POST https://esluzby.socpoist.sk/idm/auth/realms/b2b/protocol/openid-connect/token
    client_id=b2b, grant_type=refresh_token, refresh_token=<OFFLINE token>

  Ak IDM pri výmene vráti nový token typu „Offline“ (rotácia), oznámi ho
  `naNovyOfflineToken` — volajúci ho uloží namiesto starého.

  Opakovanie: čítanie (GET) pri 408/429/5xx a sieťovej chybe trikrát
  (0,7 / 2 / 5 s), ako pri Tatra banke, ktorá vracia náhodné 500
  (pamäť faktero-tb-nahodne-500). Odoslanie dokumentu (POST) sa opakuje len
  pri 502/503/504/429 a chybe spojenia — pri 500 nevieme, či SP dokument
  neprijala, takže sa neopakuje naslepo (duplicitu stráži aj `sp_odoslane`).

  Server-only. Do SP sa smie volať až po `overPristup` (pamäť
  faktero-bezpecnost-audit-2026-10) — to robí volajúci.
*/
import { SpChyba } from "./chyby";
import { teloTokenu } from "./token";
import type {
  B2bGenericResponseChybyResponseDTO,
  B2bGenericResponseEpnDetailDTO,
  B2bGenericResponseEpnOznamenieDTO,
  B2bGenericResponseEvidListDochodPoisteniaDBDTO,
  B2bGenericResponseExtendedEpnDetailResponseDTO,
  B2bGenericResponseListIcpvItemDTO,
  B2bGenericResponseListKnrErrItemDTO,
  B2bGenericResponseListLightAbstractSPDocDTO,
  B2bGenericResponseListLightCrRolaDTO,
  B2bGenericResponseListOznamenieKratkeDTO,
  B2bGenericResponseListOznamenieNdDTO,
  B2bGenericResponseListPolozkaSaldokontaNGPolozkaDTO,
  B2bGenericResponseListPrehladEldpDTO,
  B2bGenericResponseListPrehladMvVppDTO,
  B2bGenericResponseListPrehladRlfoDTO,
  B2bGenericResponseListRegisterSearchPeriodInfoObjectDTO,
  B2bGenericResponseListRegistracnyListFoDBDTO,
  B2bGenericResponseListString,
  B2bGenericResponseListZamestnanecRegisterDTO,
  B2bGenericResponseMesacnyVykazDBDTO,
  B2bGenericResponseObject,
  B2bGenericResponseOznamenieNdDTO,
  B2bGenericResponseOznamenieResponseDTO,
  B2bGenericResponseVykazPoistnehoPrispevkovDBDTO,
  B2bGenericResponseXmlImportResponseDTO,
  InfoDTO,
  OznamenieDTO,
  OznamenieNdDTO,
  PrehladSzcoDTO,
  SzcoRegDokumentDTO,
  XmlImportResponseDTO,
} from "./typy";

export const SP_API = "https://esluzby.socpoist.sk/portal";
export const SP_IDM =
  "https://esluzby.socpoist.sk/idm/auth/realms/b2b/protocol/openid-connect/token";
export const SP_CLIENT_ID = "b2b";

export type TypNd = "OS" | "MAT" | "TEH";
export type DruhUploadu = "rlfo" | "mvvpp" | "eldp" | "up" | "pdgp" | "opln";

/** Cesta uploadu podľa druhu (OpenAPI „Odvádzateľ poistného“). */
export const CESTY_UPLOADU: Record<DruhUploadu, { cesta: string; multipart: boolean }> = {
  rlfo: { cesta: "uploadDokumentRlfo", multipart: false },
  mvvpp: { cesta: "uploadDokumentMvVpp", multipart: false },
  eldp: { cesta: "uploadDokumentEldp", multipart: false },
  up: { cesta: "uploadDokumentUp", multipart: true },
  pdgp: { cesta: "uploadDokumentPdgp", multipart: true },
  opln: { cesta: "uploadDokumentOpln", multipart: true },
};

type Tokeny = {
  access: string;
  accessDo: number;
  refresh: string | null;
  refreshDo: number;
};

/** Tokeny v pamäti procesu — ACCESS žije 5 minút, nemá zmysel ho ukladať do DB. */
const PAMAT = new Map<string, Tokeny>();

export type MoznostiKlienta = {
  offlineToken: string;
  /** Kľúč do pamäte tokenov (napr. id pripojenia). */
  kluc: string;
  fetch?: typeof fetch;
  spanok?: (ms: number) => Promise<void>;
  api?: string;
  idm?: string;
  naNovyOfflineToken?: (token: string) => Promise<void> | void;
  /** Posledné použitie OFFLINE tokenu (každá výmena na IDM). */
  naPouzitieTokenu?: () => Promise<void> | void;
  /** Časový limit jednej požiadavky (ms). */
  limit?: number;
};

const ODSTUPY = [700, 2000, 5000];

function base64Utf8(text: string): string {
  return Buffer.from(text, "utf8").toString("base64");
}

export class SpKlient {
  private o: Required<Omit<MoznostiKlienta, "naNovyOfflineToken" | "naPouzitieTokenu">> &
    Pick<MoznostiKlienta, "naNovyOfflineToken" | "naPouzitieTokenu">;
  private offline: string;

  constructor(o: MoznostiKlienta) {
    this.offline = o.offlineToken.trim();
    this.o = {
      ...o,
      fetch: o.fetch ?? ((...a: Parameters<typeof fetch>) => fetch(...a)),
      spanok: o.spanok ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms))),
      api: o.api ?? SP_API,
      idm: o.idm ?? SP_IDM,
      limit: o.limit ?? 20_000,
      offlineToken: this.offline,
    };
  }

  /** Zahodí tokeny v pamäti (po zmene OFFLINE tokenu alebo po 401). */
  static zabudni(kluc: string) {
    PAMAT.delete(kluc);
  }

  private async volajIdm(refreshToken: string): Promise<Tokeny> {
    const telo = new URLSearchParams({
      client_id: SP_CLIENT_ID,
      grant_type: "refresh_token",
      refresh_token: refreshToken,
    });
    let res: Response | null = null;
    let posledna: unknown = null;
    for (let pokus = 0; pokus <= ODSTUPY.length; pokus++) {
      try {
        res = await this.o.fetch(this.o.idm, {
          method: "POST",
          headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
          body: telo.toString(),
          signal: AbortSignal.timeout(this.o.limit),
        });
        if (res.status >= 500 || res.status === 429 || res.status === 408) {
          posledna = new SpChyba("nedostupne", `IDM ${res.status}`, res.status);
          res = null;
        } else break;
      } catch (e) {
        posledna = e;
        res = null;
      }
      if (pokus < ODSTUPY.length) await this.o.spanok(ODSTUPY[pokus]!);
    }
    if (!res) throw posledna instanceof SpChyba ? posledna : new SpChyba("nedostupne", "Prihlásenie do SP neodpovedá.");
    const json: any = await res.json().catch(() => ({}));
    if (!res.ok || !json?.access_token) {
      const kod = String(json?.error ?? "");
      // invalid_grant = token neplatí (vypršal, zrušený, nečinnosť > 30 dní).
      if (res.status === 400 || res.status === 401 || kod === "invalid_grant" || kod === "unauthorized_client")
        throw new SpChyba("token", json?.error_description || kod || "Token neplatí.", res.status, kod || null);
      throw new SpChyba("ina", json?.error_description || `IDM ${res.status}`, res.status, kod || null);
    }
    const teraz = Date.now();
    return {
      access: String(json.access_token),
      accessDo: teraz + Math.max(30, Number(json.expires_in ?? 300) - 30) * 1000,
      refresh: json.refresh_token ? String(json.refresh_token) : null,
      refreshDo: teraz + Math.max(0, Number(json.refresh_expires_in ?? 0) - 60) * 1000,
    };
  }

  /** Platný ACCESS token: z pamäte, z REFRESH tokenu, inak z OFFLINE tokenu. */
  async accessToken(): Promise<string> {
    const p = PAMAT.get(this.o.kluc);
    const teraz = Date.now();
    if (p && p.accessDo > teraz) return p.access;
    if (p?.refresh && p.refreshDo > teraz && p.refresh !== this.offline) {
      try {
        const nove = await this.volajIdm(p.refresh);
        PAMAT.set(this.o.kluc, nove);
        return nove.access;
      } catch {
        // Krátky REFRESH token mohol prepadnúť (30 min nečinnosti) — ide sa cez OFFLINE.
      }
    }
    const nove = await this.volajIdm(this.offline);
    await this.o.naPouzitieTokenu?.();
    if (nove.refresh && nove.refresh !== this.offline) {
      const typ = teloTokenu(nove.refresh)?.typ ?? "";
      if (/offline/i.test(typ)) {
        // IDM vydal nový OFFLINE token (rotácia) — od teraz platí ten.
        this.offline = nove.refresh;
        await this.o.naNovyOfflineToken?.(nove.refresh);
        nove.refresh = null;
      }
    }
    PAMAT.set(this.o.kluc, nove);
    return nove.access;
  }

  /**
   * Jedna požiadavka na API. `opakovat`: "citanie" = aj pri 500, "odoslanie"
   * = len pri 502/503/504/429 a chybe spojenia.
   */
  async poziadavka<T>(
    metoda: "GET" | "POST",
    cesta: string,
    o: {
      query?: Record<string, string | number | null | undefined>;
      json?: unknown;
      form?: FormData;
      opakovat?: "citanie" | "odoslanie";
      text?: boolean;
    } = {},
  ): Promise<T> {
    const url = new URL(this.o.api.replace(/\/$/, "") + cesta);
    for (const [k, v] of Object.entries(o.query ?? {}))
      if (v !== null && v !== undefined && v !== "") url.searchParams.set(k, String(v));
    const opakovat = o.opakovat ?? (metoda === "GET" ? "citanie" : "odoslanie");
    let znovaPo401 = true;
    let posledna: unknown = null;
    for (let pokus = 0; pokus <= ODSTUPY.length; pokus++) {
      const token = await this.accessToken();
      let res: Response;
      try {
        res = await this.o.fetch(url.toString(), {
          method: metoda,
          headers: {
            authorization: `Bearer ${token}`,
            accept: o.text ? "text/plain, application/json" : "application/json",
            ...(o.json !== undefined ? { "content-type": "application/json" } : {}),
          },
          body: o.form ?? (o.json !== undefined ? JSON.stringify(o.json) : undefined),
          signal: AbortSignal.timeout(this.o.limit),
        });
      } catch (e) {
        posledna = new SpChyba("nedostupne", `Spojenie so SP zlyhalo: ${String((e as Error)?.message ?? e)}`);
        if (pokus < ODSTUPY.length) await this.o.spanok(ODSTUPY[pokus]!);
        continue;
      }
      const surove = await res.text();
      let json: any = null;
      try {
        json = surove ? JSON.parse(surove) : null;
      } catch {
        json = null;
      }
      const info: InfoDTO | undefined = json?.info;
      const status = info?.statusKod && info.statusKod !== 200 ? info.statusKod : res.status;
      if (res.status === 401 && znovaPo401) {
        // ACCESS token mohol vypršať medzi kontrolou a volaním — raz nanovo.
        znovaPo401 = false;
        SpKlient.zabudni(this.o.kluc);
        pokus--;
        continue;
      }
      const opakovatelna =
        status === 429 ||
        status === 408 ||
        status === 502 ||
        status === 503 ||
        status === 504 ||
        (opakovat === "citanie" && status >= 500);
      if (opakovatelna && pokus < ODSTUPY.length) {
        posledna = new SpChyba("nedostupne", info?.errorSprava || `SP ${status}`, status, info?.errorKod ?? null);
        await this.o.spanok(ODSTUPY[pokus]!);
        continue;
      }
      if (status >= 200 && status < 300) {
        if (o.text) return (json ?? surove) as T;
        return json as T;
      }
      const sprava = info?.errorSprava || json?.message || json?.error || `SP vrátila ${status}`;
      if (status === 401 || status === 403)
        throw new SpChyba("opravnenie", sprava, status, info?.errorKod ?? null);
      if (status === 404) throw new SpChyba("nenajdene", sprava, status, info?.errorKod ?? null);
      if (status >= 500) throw new SpChyba("nedostupne", sprava, status, info?.errorKod ?? null);
      throw new SpChyba("ina", sprava, status, info?.errorKod ?? null);
    }
    throw posledna instanceof SpChyba ? posledna : new SpChyba("nedostupne", "SP neodpovedá.");
  }

  /* ── Spoločné ─────────────────────────────────────────────────────────── */

  /** Overenie prepojenia — 200 text/plain. */
  async ping(): Promise<string> {
    const r = await this.poziadavka<unknown>("GET", "/b2b/ping", { text: true });
    return typeof r === "string" ? r : JSON.stringify(r);
  }

  /* ── Odvádzateľ poistného: prehľady a detaily ─────────────────────────── */

  private vs(vs: string) {
    return encodeURIComponent(vs);
  }

  saldokonto(vs: string) {
    return this.poziadavka<B2bGenericResponseListPolozkaSaldokontaNGPolozkaDTO>(
      "GET",
      `/b2b/ekp/odv/detail/saldokonto/${this.vs(vs)}`,
    );
  }
  registraciaZamestnavatela(vs: string) {
    return this.poziadavka<B2bGenericResponseListLightCrRolaDTO>(
      "GET",
      `/b2b/ekp/odv/prehlad/regzamestnavatel/${this.vs(vs)}`,
    );
  }
  pocetZamestnancov(vs: string) {
    return this.poziadavka<B2bGenericResponseListRegisterSearchPeriodInfoObjectDTO>(
      "GET",
      `/b2b/ekp/odv/prehlad/regzamestnanec/${this.vs(vs)}`,
    );
  }
  /** Register zamestnancov za obdobie RRRRMM (stránkované). */
  registerZamestnancov(vs: string, obdobie: number, page?: number) {
    return this.poziadavka<B2bGenericResponseListZamestnanecRegisterDTO>(
      "GET",
      `/b2b/ekp/odv/detail/regzamestnanec/${this.vs(vs)}`,
      { query: { obdobie, page } },
    );
  }
  zoznamRlfo(vs: string, rc: string) {
    return this.poziadavka<B2bGenericResponseListPrehladRlfoDTO>(
      "GET",
      `/b2b/ekp/odv/prehlad/reglistfo/${this.vs(vs)}`,
      { query: { rc } },
    );
  }
  detailRlfo(vs: string, cisloDokumentu: string) {
    return this.poziadavka<B2bGenericResponseListRegistracnyListFoDBDTO>(
      "GET",
      `/b2b/ekp/odv/detail/reglistfo/${this.vs(vs)}`,
      { query: { cisloDokumentu } },
    );
  }
  zoznamMv(vs: string, obdobie: number) {
    return this.poziadavka<B2bGenericResponseListPrehladMvVppDTO>(
      "GET",
      `/b2b/ekp/odv/prehlad/mesacnyvykaz/${this.vs(vs)}`,
      { query: { obdobie } },
    );
  }
  detailMv(vs: string, cisloDokumentu: string) {
    return this.poziadavka<B2bGenericResponseMesacnyVykazDBDTO>(
      "GET",
      `/b2b/ekp/odv/detail/mesacnyvykaz/${this.vs(vs)}`,
      { query: { cisloDokumentu } },
    );
  }
  zoznamVpp(vs: string, obdobie: number) {
    return this.poziadavka<B2bGenericResponseListPrehladMvVppDTO>(
      "GET",
      `/b2b/ekp/odv/prehlad/vykazpoistnehoaprispevkov/${this.vs(vs)}`,
      { query: { obdobie } },
    );
  }
  detailVpp(vs: string, cisloDokumentu: string) {
    return this.poziadavka<B2bGenericResponseVykazPoistnehoPrispevkovDBDTO>(
      "GET",
      `/b2b/ekp/odv/detail/vykazpoistnehoaprispevkov/${this.vs(vs)}`,
      { query: { cisloDokumentu } },
    );
  }
  zoznamEldp(
    vs: string,
    f: { rc?: string; datumVzniku?: string; datumZaniku?: string; stavSpracovania?: number } = {},
  ) {
    return this.poziadavka<B2bGenericResponseListPrehladEldpDTO>(
      "GET",
      `/b2b/ekp/odv/prehlad/eldp/${this.vs(vs)}`,
      { query: f },
    );
  }
  detailEldp(vs: string, cisloDokumentu: string) {
    return this.poziadavka<B2bGenericResponseEvidListDochodPoisteniaDBDTO>(
      "GET",
      `/b2b/ekp/odv/detail/eldp/${this.vs(vs)}`,
      { query: { cisloDokumentu } },
    );
  }
  chybyRegistracie(vs: string, page?: number) {
    return this.poziadavka<B2bGenericResponseListLightAbstractSPDocDTO>(
      "GET",
      `/b2b/ekp/odv/prehlad/chybyRegistracie/${this.vs(vs)}`,
      { query: { page } },
    );
  }
  chybyDokumentu(vs: string, cisloDokumentu: string) {
    return this.poziadavka<B2bGenericResponseChybyResponseDTO>(
      "GET",
      `/b2b/ekp/odv/detail/chyby/${this.vs(vs)}`,
      { query: { cisloDokumentu } },
    );
  }
  chybyKnr(vs: string, cisloDokumentu: string) {
    return this.poziadavka<B2bGenericResponseListKnrErrItemDTO>(
      "GET",
      `/b2b/ekp/odv/detail/chybyKNR/${this.vs(vs)}`,
      { query: { cisloDokumentu } },
    );
  }
  icpvPodlaRc(vs: string, rc: string) {
    return this.poziadavka<B2bGenericResponseListIcpvItemDTO>(
      "GET",
      `/b2b/ekp/odv/prehlad/icpvRc/${this.vs(vs)}`,
      { query: { rc } },
    );
  }
  /** Obdobie vo formáte MMRRRR (tak to API chce). */
  icpvZaObdobie(vs: string, obdobieMmRrrr: string) {
    return this.poziadavka<B2bGenericResponseListIcpvItemDTO>(
      "GET",
      `/b2b/ekp/odv/prehlad/icpvObdobie/${this.vs(vs)}`,
      { query: { obdobie: obdobieMmRrrr } },
    );
  }

  /* ── Odoslanie dokumentov ────────────────────────────────────────────── */

  /** Upload XML. RLFO, MV/VPP a ELDP idú ako JSON s base64, UP/PDGP/OPLN ako súbor. */
  async nahrajDokument(
    druh: DruhUploadu,
    vs: string,
    xml: string,
    nazovSuboru = "dokument.xml",
  ): Promise<B2bGenericResponseXmlImportResponseDTO> {
    const c = CESTY_UPLOADU[druh];
    const cesta = `/b2b/ekp/odv/${c.cesta}/${this.vs(vs)}`;
    if (c.multipart) {
      const form = new FormData();
      form.append("file", new Blob([xml], { type: "application/xml" }), nazovSuboru);
      return this.poziadavka("POST", cesta, { form, opakovat: "odoslanie" });
    }
    return this.poziadavka("POST", cesta, {
      json: { requestData: base64Utf8(xml) },
      opakovat: "odoslanie",
    });
  }

  /* ── Register SZČO ───────────────────────────────────────────────────── */

  zoznamSzco(kodReg: string) {
    return this.poziadavka<PrehladSzcoDTO[]>("GET", `/b2b/ekp/regszco/prehlad/szco/${encodeURIComponent(kodReg)}`);
  }
  detailSzco(kodReg: string, cisloDokumentu: string) {
    return this.poziadavka<SzcoRegDokumentDTO>(
      "GET",
      `/b2b/ekp/regszco/detail/szco/${encodeURIComponent(kodReg)}`,
      { query: { cisloDokumentu } },
    );
  }
  /** SZČO upload odpovedá priamo `XmlImportResponseDTO` (bez obálky info). */
  nahrajSzco(kodReg: string, xml: string) {
    return this.poziadavka<XmlImportResponseDTO | B2bGenericResponseXmlImportResponseDTO>(
      "POST",
      `/b2b/ekp/regszco/upload/szco/${encodeURIComponent(kodReg)}`,
      { json: { requestData: base64Utf8(xml) }, opakovat: "odoslanie" },
    );
  }

  /* ── Nemocenské dávky ────────────────────────────────────────────────── */

  /** `authValue` je hodnota, ku ktorej má subjekt privilégium — u zamestnávateľa jeho VS (IČZ). */
  zoznamNd(typ: TypNd, datum: string, authValue: string) {
    return this.poziadavka<B2bGenericResponseListString>("GET", `/b2b/nd/${typ}`, {
      query: { date: datum, authValue },
    });
  }
  zoznamNdZaObdobie(typ: TypNd, od: string, doD: string, authValue: string) {
    return this.poziadavka<B2bGenericResponseListString>("GET", `/b2b/nd/ndInRange/${typ}`, {
      query: { dateFrom: od, dateTo: doD, authValue },
    });
  }
  detailNd(typ: TypNd, id: string, authValue: string, rozsireny = false) {
    return this.poziadavka<B2bGenericResponseObject>(
      "GET",
      rozsireny ? `/b2b/nd/extended/${typ}/${encodeURIComponent(id)}` : `/b2b/nd/${typ}/${encodeURIComponent(id)}`,
      { query: { authValue } },
    );
  }
  oznameniaNd(typ: TypNd, datum: string, authValue: string) {
    return this.poziadavka<B2bGenericResponseListOznamenieNdDTO>("GET", `/b2b/nd/${typ}/oznamenia`, {
      query: { date: datum, authValue },
    });
  }
  detailOznameniaNd(typ: TypNd, id: string, authValue: string) {
    return this.poziadavka<B2bGenericResponseOznamenieNdDTO>(
      "GET",
      `/b2b/nd/oznamenia/${typ}/${encodeURIComponent(id)}`,
      { query: { authValue } },
    );
  }
  podajOznamenieNd(typ: TypNd, telo: OznamenieNdDTO, authValue: string) {
    return this.poziadavka<B2bGenericResponseObject>("POST", `/b2b/nd/${typ}/oznamenia`, {
      query: { authValue },
      json: telo,
      opakovat: "odoslanie",
    });
  }

  /* ── Elektronická PN ─────────────────────────────────────────────────── */

  zoznamEpn(datum: string, authValue: string) {
    return this.poziadavka<B2bGenericResponseListString>("GET", `/b2b/epn/epn`, {
      query: { date: datum, authValue },
    });
  }
  zoznamEpnZaObdobie(od: string, doD: string, authValue: string) {
    return this.poziadavka<B2bGenericResponseListString>("GET", `/b2b/epn/epnInRange`, {
      query: { dateFrom: od, dateTo: doD, authValue },
    });
  }
  detailEpn(id: string, authValue: string) {
    return this.poziadavka<B2bGenericResponseEpnDetailDTO>("GET", `/b2b/epn/epn/${encodeURIComponent(id)}`, {
      query: { authValue },
    });
  }
  detailEpnRozsireny(id: string, authValue: string) {
    return this.poziadavka<B2bGenericResponseExtendedEpnDetailResponseDTO>(
      "GET",
      `/b2b/epn/epn/extended/${encodeURIComponent(id)}`,
      { query: { authValue } },
    );
  }
  oznameniaEpn(datum: string, authValue: string) {
    return this.poziadavka<B2bGenericResponseListOznamenieKratkeDTO>("GET", `/b2b/epn/oznamenia`, {
      query: { date: datum, authValue },
    });
  }
  detailOznameniaEpn(id: string, authValue: string) {
    return this.poziadavka<B2bGenericResponseOznamenieResponseDTO>(
      "GET",
      `/b2b/epn/oznamenia/${encodeURIComponent(id)}`,
      { query: { authValue } },
    );
  }
  podajOznamenieEpn(telo: OznamenieDTO, authValue: string) {
    return this.poziadavka<B2bGenericResponseEpnOznamenieDTO>("POST", `/b2b/epn/oznamenia`, {
      query: { authValue },
      json: telo,
      opakovat: "odoslanie",
    });
  }
}
