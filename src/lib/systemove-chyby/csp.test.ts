import { afterEach, describe, expect, it, vi } from "vitest";
import {
  hlavickyCsp,
  nazovHlavickyCsp,
  politikaCsp,
  povolenePolitikou,
  rezimCsp,
  rozoberCspHlasenia,
  spravaCsp,
} from "./csp";

const smerom = (p: string) => (d: string) => p.split("; ").find((x) => x.startsWith(`${d} `)) ?? "";

describe("politikaCsp", () => {
  it("obsahuje Supabase vrátane wss a hlásenie na náš endpoint", () => {
    const p = politikaCsp("https://abc.supabase.co");
    expect(p).toContain(
      "connect-src 'self' data: blob: https://abc.supabase.co wss://abc.supabase.co",
    );
    expect(p).toContain("https://challenges.cloudflare.com");
    expect(p).toContain("report-uri /api/public/csp-report");
    expect(p).toContain("object-src 'none'");
  });
  it("povolí Google Ads z GTM (hlásenia z 31. 10. 2026)", () => {
    const p = politikaCsp("https://abc.supabase.co");
    const smer = (d: string) => p.split("; ").find((x) => x.startsWith(`${d} `)) ?? "";
    expect(smer("script-src")).toContain("https://googleads.g.doubleclick.net");
    for (const povod of [
      "https://www.google.com",
      "https://*.doubleclick.net",
      "https://pagead2.googlesyndication.com",
    ])
      expect(smer("connect-src")).toContain(povod);
  });
  it("pokryje GTM, GA4, Ads, Turnstile, Packetu, GoPay, pdf.js a médiá", () => {
    const smer = smerom(politikaCsp("https://abc.supabase.co"));
    for (const z of [
      "'self'",
      "'unsafe-inline'",
      "'wasm-unsafe-eval'",
      "https://www.googletagmanager.com",
      "https://www.googleadservices.com",
      "https://www.google.com",
      "https://challenges.cloudflare.com",
      "https://widget.packeta.com",
    ])
      expect(smer("script-src").split(" ")).toContain(z);
    expect(smer("script-src")).not.toContain("'unsafe-eval'");
    expect(smer("script-src")).not.toContain("'strict-dynamic'");
    for (const z of [
      "https://*.google-analytics.com",
      "https://*.analytics.google.com",
      "https://*.googletagmanager.com",
      "https://*.google.com",
      "https://www.google.sk",
      "https://*.googlesyndication.com",
      "wss://abc.supabase.co",
    ])
      expect(smer("connect-src").split(" ")).toContain(z);
    for (const z of [
      "https://td.doubleclick.net",
      "https://*.gopay.cz",
      "https://www.googletagmanager.com",
      "blob:",
    ])
      expect(smer("frame-src").split(" ")).toContain(z);
    expect(smer("worker-src")).toBe("worker-src 'self' blob:");
    expect(smer("media-src")).toBe("media-src 'self' data: blob: https://abc.supabase.co");
    expect(smer("img-src")).toBe("img-src 'self' data: blob: https:");
    expect(smer("form-action")).toContain("https://*.gopay.com");
    expect(smer("report-to")).toBe("report-to csp");
  });
});

describe("režim", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("predvolene vynucuje — hlavička Content-Security-Policy s hlásením", () => {
    vi.stubEnv("CSP_REZIM", "");
    expect(rezimCsp()).toBe("vynutit");
    const h = Object.fromEntries(hlavickyCsp());
    expect(h["content-security-policy"]).toContain("report-uri /api/public/csp-report");
    expect(h["content-security-policy-report-only"]).toBeUndefined();
    expect(h["reporting-endpoints"]).toBe('csp="/api/public/csp-report"');
  });

  it("CSP_REZIM=report-only vráti len hlásenie", () => {
    vi.stubEnv("CSP_REZIM", " Report-Only ");
    expect(rezimCsp()).toBe("report-only");
    expect(nazovHlavickyCsp()).toBe("content-security-policy-report-only");
    vi.stubEnv("CSP_REZIM", "nieco-ine");
    expect(nazovHlavickyCsp()).toBe("content-security-policy");
  });

  it("správa podľa režimu", () => {
    const h = {
      direktiva: "connect-src",
      blokovane: "https://x.example",
      stranka: null,
      subor: null,
    };
    expect(spravaCsp(h, "vynutit")).toBe("CSP: connect-src zablokovalo https://x.example");
    expect(spravaCsp(h, "report-only")).toBe(
      "CSP (report-only): connect-src zablokovalo https://x.example",
    );
  });
});

describe("rozoberCspHlasenia", () => {
  it("starý formát report-uri — pôvod bez cesty, stránka bez parametrov", () => {
    const r = rozoberCspHlasenia(
      JSON.stringify({
        "csp-report": {
          "document-uri": "https://www.faktero.sk/faktury?token=tajne",
          "violated-directive": "script-src-elem",
          "effective-directive": "script-src-elem",
          "blocked-uri": "https://evil.example/x.js?a=1",
          "source-file": "https://www.faktero.sk/assets/a.js?v=2",
        },
      }),
    );
    expect(r).toEqual([
      {
        direktiva: "script-src-elem",
        blokovane: "https://evil.example",
        stranka: "/faktury",
        subor: "https://www.faktero.sk/assets/a.js",
      },
    ]);
    expect(spravaCsp(r[0], "report-only")).toBe(
      "CSP (report-only): script-src-elem zablokovalo https://evil.example",
    );
  });

  it("Reporting API (pole) aj inline", () => {
    const r = rozoberCspHlasenia(
      JSON.stringify([
        {
          type: "csp-violation",
          body: {
            documentURL: "https://www.faktero.sk/",
            effectiveDirective: "script-src-elem",
            blockedURL: "inline",
          },
        },
        { type: "deprecation", body: { id: "x" } },
      ]),
    );
    expect(r).toHaveLength(1);
    expect(r[0].blokovane).toBe("inline");
  });

  it("doplnky prehliadača a nezmysly zahodí", () => {
    expect(
      rozoberCspHlasenia(
        JSON.stringify({ "csp-report": { "blocked-uri": "chrome-extension://abc/x.js" } }),
      ),
    ).toEqual([]);
    expect(
      rozoberCspHlasenia(
        JSON.stringify({
          "csp-report": { "blocked-uri": "inline", "source-file": "moz-extension://x" },
        }),
      ),
    ).toEqual([]);
    expect(rozoberCspHlasenia("nie je json")).toEqual([]);
  });

  it("povolený zdroj (presmerovanie GTM ochranou Firefoxu) a prázdne hlásenie nezapíše", () => {
    const gtm = {
      "csp-report": {
        "document-uri": "https://www.faktero.sk/bankove-ucty/transakcie",
        "effective-directive": "script-src-elem",
        "blocked-uri": "https://www.googletagmanager.com/gtag/js?id=AW-1",
      },
    };
    expect(rozoberCspHlasenia(JSON.stringify(gtm))).toEqual([]);
    expect(rozoberCspHlasenia(JSON.stringify({ "csp-report": {} }))).toEqual([]);
    // Nepovolený zdroj ostáva.
    gtm["csp-report"]["blocked-uri"] = "https://www.googletagmanager.com.evil.example/x.js";
    expect(rozoberCspHlasenia(JSON.stringify(gtm))).toHaveLength(1);
  });
});

describe("povolenePolitikou", () => {
  const p = politikaCsp("https://abc.supabase.co");
  it("presný pôvod aj hviezdička, len pre svoju direktívu", () => {
    expect(povolenePolitikou("script-src-elem", "https://www.googletagmanager.com", p)).toBe(true);
    expect(povolenePolitikou("connect-src", "https://region1.google-analytics.com", p)).toBe(true);
    expect(povolenePolitikou("connect-src", "https://google-analytics.com", p)).toBe(false);
    expect(povolenePolitikou("frame-src", "https://www.googleadservices.com", p)).toBe(false);
    expect(povolenePolitikou("script-src-elem", "inline", p)).toBe(false);
    expect(povolenePolitikou("script-src-elem", "https://evil.example", p)).toBe(false);
  });
});
