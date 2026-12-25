/*
  Content-Security-Policy — od 25. 12. 2026 vynútená (prehliadač blokuje).

  Hlavičku pridáva `src/server.ts` ku každej HTML odpovedi (nasadí sa bez
  roota, nginx sa jej netýka). Porušenia ďalej chodia na `/api/public/csp-report`
  (report-uri aj report-to) a odtiaľ do Admin → Chyby (zdroj „prehliadač“,
  úroveň „varovanie“, správa „CSP: …“).

  Rýchly návrat bez nového kódu: v env procesu `CSP_REZIM=report-only` a
  reštart (`cd /home/patrik && npx pm2 restart ecosystem.config.cjs --update-env`).
  Hlavička je potom zase `Content-Security-Policy-Report-Only` a správy
  „CSP (report-only): …“. Hocijaká iná hodnota alebo žiadna = vynucovať.

  Zoznam zdrojov je zistený z kódu, z produkčného HTML (31. 10. 2026) a
  z obsahu kontajnera GTM-WDT9V5V4 a gtag AW-18407766345 (25. 12. 2026):
  - Supabase (REST, Auth, Storage, Realtime cez wss) — obrázky, PDF, videonávody,
  - Cloudflare Turnstile (registrácia, faktúra zadarmo) — skript + iframe,
  - Google Tag Manager / Analytics / Ads (GTM sa načíta vždy, značky podľa
    súhlasu) — skript, iframe noscript a td.doubleclick, beacony,
  - Zásielkovňa (widget.packeta.com) — skript + iframe výberu výdajného miesta,
  - GoPay — presmerovanie platobnej brány (form-action / frame), logo z cdn.gopay.com,
  - dlaždice OpenStreetMap (mapa jazdy), logá Visa/Mastercard z upload.wikimedia.org
    a partnerské logá — preto img-src povolí všetko cez https:,
  - pdf.js a skener bežia ako workery z vlastného pôvodu alebo z blob:; pdf.js
    dekóduje JBIG2/JPEG 2000 cez WebAssembly (`public/pdfjs/wasm`) — ak by
    worker nenaštartoval a pdf.js prešiel na hlavné vlákno, potrebuje
    `'wasm-unsafe-eval'` (povolí len preklad WebAssembly, nie `eval`).
*/

const SUPABASE_PREDVOLENE = "https://sywcjxydnljkzoepfcaz.supabase.co";

export const CSP_REPORT_CESTA = "/api/public/csp-report";

export type RezimCsp = "vynutit" | "report-only";

/** `CSP_REZIM=report-only` v env vráti len hlásenie; inak sa politika vynucuje. */
export function rezimCsp(): RezimCsp {
  const env = (typeof process !== "undefined" && process.env.CSP_REZIM) || "";
  return env.trim().toLowerCase() === "report-only" ? "report-only" : "vynutit";
}

function supabasePovod(): string {
  const env =
    (typeof process !== "undefined" &&
      (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL)) ||
    "";
  try {
    return env ? new URL(env).origin : SUPABASE_PREDVOLENE;
  } catch {
    return SUPABASE_PREDVOLENE;
  }
}

/** Celá politika ako text hlavičky. */
export function politikaCsp(supabase = supabasePovod()): string {
  const wss = supabase.replace(/^https:/, "wss:");
  const gopay = "https://*.gopay.cz https://*.gopay.com";
  const google =
    "https://www.googletagmanager.com https://*.googletagmanager.com https://*.google-analytics.com https://*.analytics.google.com";
  /*
    Google Ads (konverzná značka AW-… v GTM, len po súhlase s marketingom).
    Hlásenia z 31. 10. 2026: script-src-elem googleads.g.doubleclick.net,
    connect-src www.google.com, ad.doubleclick.net, pagead2.googlesyndication.com.
  */
  const googleAds =
    "https://googleads.g.doubleclick.net https://*.doubleclick.net https://www.googleadservices.com https://pagead2.googlesyndication.com https://www.google.com";
  /*
    Beacony gtag/Ads idú aj na adservice.google.com, ade.googlesyndication.com,
    google.com/ccm a regionálne www.google.<krajina> (podľa návodu Googlu na CSP;
    doménu krajiny nejde zapísať hviezdičkou, preto naše trhy + susedia).
  */
  const googleBeacony =
    "https://*.google.com https://*.googlesyndication.com " +
    ["sk", "cz", "de", "at", "hu", "pl", "co.uk", "it", "fr", "es", "nl", "be", "ch", "ie", "pt", "ro", "bg", "hr", "si", "se", "dk", "no", "fi", "gr", "lt", "lv", "ee", "lu", "com.ua", "rs", "com.cy", "com.mt"]
      .map((t) => `https://www.google.${t}`)
      .join(" ");
  // Widget Zásielkovne načítava zoznam miest a mapu aj z ďalších hostov Packety/Zásielkovne.
  const packeta = "https://widget.packeta.com https://*.packeta.com https://*.zasilkovna.cz";
  const direktivy: [string, string][] = [
    ["default-src", "'self'"],
    [
      "script-src",
      `'self' 'unsafe-inline' 'wasm-unsafe-eval' https://challenges.cloudflare.com https://widget.packeta.com ${google} ${googleAds}`,
    ],
    ["style-src", "'self' 'unsafe-inline' https://fonts.googleapis.com https://widget.packeta.com"],
    ["font-src", "'self' data: https://fonts.gstatic.com"],
    ["img-src", "'self' data: blob: https:"],
    [
      "connect-src",
      `'self' data: blob: ${supabase} ${wss} https://challenges.cloudflare.com ${packeta} ${google} ${googleAds} ${googleBeacony}`,
    ],
    [
      "frame-src",
      `'self' blob: https://challenges.cloudflare.com ${packeta} https://www.googletagmanager.com https://td.doubleclick.net https://*.doubleclick.net ${gopay}`,
    ],
    ["worker-src", "'self' blob:"],
    // data: — hlásenie z /registracia (19. 11.; zdroj neuvedený, zrejme Turnstile); data: médium nič nespúšťa.
    ["media-src", `'self' data: blob: ${supabase}`],
    ["object-src", "'none'"],
    ["base-uri", "'self'"],
    ["form-action", `'self' ${gopay}`],
    ["frame-ancestors", "'self'"],
    ["report-uri", CSP_REPORT_CESTA],
    ["report-to", "csp"],
  ];
  return direktivy.map(([k, v]) => `${k} ${v}`).join("; ");
}

/** Názov hlavičky podľa režimu. */
export function nazovHlavickyCsp(rezim: RezimCsp = rezimCsp()): string {
  return rezim === "report-only"
    ? "content-security-policy-report-only"
    : "content-security-policy";
}

let _hlavicky: [string, string][] | null = null;
/** Hlavičky, ktoré `server.ts` pridá ku každej HTML odpovedi (režim sa číta raz za beh procesu). */
export function hlavickyCsp(): [string, string][] {
  return (_hlavicky ??= [
    [nazovHlavickyCsp(), politikaCsp()],
    ["reporting-endpoints", `csp="${CSP_REPORT_CESTA}"`],
  ]);
}

/* --------------------------------------------------------------- hlásenia */

export type CspHlasenie = {
  direktiva: string;
  /** Pôvod zablokovaného zdroja (bez cesty a parametrov) alebo kľúčové slovo (inline, eval…). */
  blokovane: string;
  /** Cesta stránky, na ktorej sa to stalo (bez parametrov). */
  stranka: string | null;
  /** Súbor, z ktorého porušenie vzišlo (bez parametrov), ak ho prehliadač uviedol. */
  subor: string | null;
};

/** Doplnky prehliadača a interné stránky — nie sú naša vec, nezapisujú sa. */
const SUM =
  /^(chrome|moz|safari|safari-web|ms-browser|edge)-extension:|^(about|chrome|webkit-masked-url|resource|android-webview-video-poster):/i;

function bezParametrov(u: unknown): string | null {
  if (typeof u !== "string" || !u) return null;
  try {
    const url = new URL(u);
    if (url.protocol === "http:" || url.protocol === "https:" || url.protocol === "wss:")
      return url.origin + url.pathname;
    return url.protocol.replace(/:$/, "");
  } catch {
    return u.slice(0, 100);
  }
}

function povodAleboSlovo(u: unknown): string {
  if (typeof u !== "string" || !u) return "?";
  try {
    const url = new URL(u);
    if (url.protocol === "http:" || url.protocol === "https:" || url.protocol === "wss:")
      return url.origin;
    return url.protocol.replace(/:$/, "");
  } catch {
    // „inline“, „eval“, „wasm-eval“, „self“…
    return u.slice(0, 60);
  }
}

/** Direktíva z hlásenia → direktíva, ktorá ju v našej politike riadi. */
function riadiacaDirektiva(d: string): string {
  if (d.startsWith("script-src")) return "script-src";
  if (d.startsWith("style-src")) return "style-src";
  return d;
}

/**
 * Pôvod, ktorý politika pre danú direktívu výslovne povoľuje (presne alebo cez
 * `https://*.domena`). Také „porušenie“ nie je naša chyba: Firefox ho hlási,
 * keď (najpravdepodobnejšie) ochrana pred sledovaním (SmartBlock) alebo blokovač reklám presmeruje
 * povolený skript GTM na vlastnú náhradu (`moz-extension:`) — v hlásení je
 * potom pôvodná adresa. Takto vzniklo 157× „script-src-elem zablokovalo
 * https://www.googletagmanager.com“ (všetko z Firefoxu na Windows, bez
 * source-file). Overené v Playwright (Firefox aj Chromium): povolený
 * gtag/js presmerovaný inam dá presne takéto hlásenie s pôvodnou adresou.
 * Zápis by len zahlcoval Admin → Chyby.
 */
export function povolenePolitikou(
  direktiva: string,
  povod: string,
  politika = politikaCsp(),
): boolean {
  if (!/^(https|wss):\/\//.test(povod)) return false;
  const meno = riadiacaDirektiva(direktiva);
  const riadok = politika.split("; ").find((x) => x.startsWith(`${meno} `));
  if (!riadok) return false;
  let host: string;
  let schema: string;
  let portUrl = "";
  try {
    const u = new URL(povod);
    host = u.hostname;
    schema = u.protocol;
    portUrl = u.port;
  } catch {
    return false;
  }
  return riadok
    .split(" ")
    .slice(1)
    .some((zdroj) => {
      if (zdroj === povod) return true;
      const m = /^(https|wss):\/\/\*\.(.+)$/.exec(zdroj);
      return !!m && `${m[1]}:` === schema && !portUrl && host.endsWith(`.${m[2]}`);
    });
}

/**
 * Rozoberie telo hlásenia — starý formát (`{"csp-report": {...}}`, report-uri)
 * aj Reporting API (pole `[{type:"csp-violation", body:{...}}]`, report-to).
 * Vráti len hlásenia, ktoré stoja za zápis (bez doplnkov prehliadača).
 */
export function rozoberCspHlasenia(text: string): CspHlasenie[] {
  let j: unknown;
  try {
    j = JSON.parse(text);
  } catch {
    return [];
  }
  const tela: any[] = Array.isArray(j)
    ? j.filter((x) => x && (x.type === "csp-violation" || !x.type)).map((x) => x.body ?? x)
    : [(j as any)?.["csp-report"] ?? j];
  const vysledok: CspHlasenie[] = [];
  for (const r of tela.slice(0, 20)) {
    if (!r || typeof r !== "object") continue;
    const blokovaneUri = r["blocked-uri"] ?? r.blockedURL ?? "";
    const subor = r["source-file"] ?? r.sourceFile ?? "";
    if (SUM.test(String(blokovaneUri)) || SUM.test(String(subor))) continue;
    const direktiva = String(
      r["effective-directive"] || r.effectiveDirective || r["violated-directive"] || "?",
    )
      .split(" ")[0]
      .slice(0, 40);
    let stranka: string | null = null;
    try {
      stranka = new URL(String(r["document-uri"] ?? r.documentURL ?? "")).pathname;
    } catch {
      stranka = null;
    }
    const blokovane = povodAleboSlovo(blokovaneUri);
    // Prázdne hlásenie (in-app prehliadač Facebooku na iOS) — nedá sa s ním nič robiť.
    if (direktiva === "?" && blokovane === "?") continue;
    /*
      Povolený zdroj = presmerovanie doplnkom / ochranou prehliadača, viď vyššie —
      len pri skripte bez source-file (podpis SmartBlock/blokovača). Iné hlásenie
      s povoleným pôvodom môže byť skutočné presmerovanie na nepovolenú doménu
      (napr. beacon Ads → google.<krajina>), to sa zapíše.
    */
    if (direktiva.startsWith("script-src") && !String(subor).trim() && povolenePolitikou(direktiva, blokovane)) continue;
    vysledok.push({
      direktiva,
      blokovane,
      stranka,
      subor: bezParametrov(subor),
    });
  }
  return vysledok;
}

/** Text do Admin → Chyby — bez stránky, aby sa rovnaké porušenie zlúčilo do jedného riadku. */
export function spravaCsp(h: CspHlasenie, rezim: RezimCsp = rezimCsp()): string {
  const predpona = rezim === "report-only" ? "CSP (report-only)" : "CSP";
  return `${predpona}: ${h.direktiva} zablokovalo ${h.blokovane}`;
}
