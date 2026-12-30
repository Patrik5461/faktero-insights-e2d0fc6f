/**
 * Limity príjmu dokladov e-mailom a odpoveď odosielateľovi, keď ich mail
 * prekročí (Tony 30. 12. 2026) — čisté funkcie, bez DB a siete.
 *
 * - najviac 30 príloh s dokladmi na jeden mail,
 * - jedna príloha najviac 20 MB,
 * - spolu najviac 22 MB na mail (súčet príloh s dokladmi — surovú veľkosť
 *   mailu Resend v metadátach nedáva; logá a podpisy sa nerátajú).
 *
 * Keď mail limit prekročí, spracuje sa, čo sa zmestí (v poradí príloh),
 * odosielateľ dostane jednu odpoveď so zoznamom spracovaného a nespracovaného
 * a keď do 20 hodín nepošle ďalší mail s prílohami, ešte jednu pripomienku.
 */

const MB = 1024 * 1024;

export const MAIL_LIMIT = {
  MAX_PRILOH: 30,
  MAX_PRILOHA_BAJTOV: 20 * MB,
  MAX_MAIL_BAJTOV: 22 * MB,
  /** Po toľkých hodinách bez doplnenia ide pripomienka. */
  PRIPOMIENKA_PO_HODINACH: 20,
  /** Staršie odpovede (cron napr. stál) sa už nepripomínajú. */
  PRIPOMIENKA_NAJNESKOR_HODIN: 72,
  /** Odpovedí o limite jednému odosielateľovi za hodinu (všetky firmy spolu). */
  ODPOVEDI_ODOSIELATELOVI_ZA_HODINU: 3,
  /**
   * Odpovedí o limite z jednej firmy za hodinu. Rátajú sa do stropov strážcu
   * odosielania firmy (nad 30 adresátov za hodinu sa firma pozastaví), tak
   * musia ostať hlboko pod nimi.
   */
  ODPOVEDI_FIRMY_ZA_HODINU: 5,
} as const;

export type PrilohaNaPosudenie = { id: string; meno: string; velkost: number | null };

/** Prečo príloha nešla pre limit. */
export type DovodPreskocenia = "velka" | "pocet" | "celkom";
/** Prečo z prílohy nevznikol doklad — limit alebo niečo iné (do odpovede). */
export type DovodNespracovania = DovodPreskocenia | "stiahnutie" | "duplicita" | "nie_doklad" | "chyba";

export type PreskocenaPriloha = {
  id: string;
  meno: string;
  velkost: number | null;
  dovod: DovodPreskocenia;
};

/** Čo presne mail prekročil; `null` = nič. Hlási sa len limit, ktorý niečo naozaj vylúčil. */
export type PrekrocenyLimit = {
  /** Počet príloh s dokladmi (bez príloh nad 20 MB), keď kvôli nemu niečo vypadlo. */
  pocet: number | null;
  /** Prílohy väčšie než 20 MB. */
  velke: { meno: string; velkost: number }[];
  /** Súčet veľkostí príloh (bez príloh nad 20 MB), keď kvôli nemu niečo vypadlo. */
  celkom: number | null;
};

export type PlanPriloh = {
  /** Všetky posudzované prílohy v pôvodnom poradí (veľkosť po stiahnutí skutočná). */
  prilohy: PrilohaNaPosudenie[];
  /** Id príloh, ktoré sa spracujú (v pôvodnom poradí). */
  spracovat: string[];
  preskocene: PreskocenaPriloha[];
  prekroceny: PrekrocenyLimit | null;
};

function velkostPrilohy(p: { velkost: number | null }): number {
  return Math.max(0, Number(p.velkost) || 0);
}

/** Prekročené limity z toho, čo sa naozaj preskočilo. */
export function prekrocenyPlanu(
  prilohy: PrilohaNaPosudenie[],
  preskocene: PreskocenaPriloha[],
): PrekrocenyLimit | null {
  const velke = preskocene.filter((p) => p.dovod === "velka");
  const ostatne = prilohy.filter((p) => !velke.some((v) => v.id === p.id));
  const pocet = preskocene.some((p) => p.dovod === "pocet") ? ostatne.length : null;
  const celkom = preskocene.some((p) => p.dovod === "celkom")
    ? ostatne.reduce((s, p) => s + velkostPrilohy(p), 0)
    : null;
  if (pocet == null && !velke.length && celkom == null) return null;
  return { pocet, velke: velke.map((p) => ({ meno: p.meno, velkost: velkostPrilohy(p) })), celkom };
}

/**
 * Rozhodne, ktoré prílohy sa spracujú. Ide v poradí: príloha nad 20 MB sa
 * preskočí vždy, po 30 spracovaných sa ďalšie preskočia a príloha, ktorá by
 * súčet posunula nad 22 MB, tiež (menšia za ňou sa ešte zmestiť môže).
 * Neznáma veľkosť (`null`) sa ráta ako 0 — skutočnú stráži stiahnutie
 * (`limitStiahnutia`, `preskocPrilohu`).
 */
export function naplanujPrilohy(prilohy: PrilohaNaPosudenie[]): PlanPriloh {
  const spracovat: string[] = [];
  const preskocene: PreskocenaPriloha[] = [];
  let sucet = 0;
  for (const p of prilohy) {
    const v = velkostPrilohy(p);
    if (v > MAIL_LIMIT.MAX_PRILOHA_BAJTOV) preskocene.push({ ...p, dovod: "velka" });
    else if (spracovat.length >= MAIL_LIMIT.MAX_PRILOH) preskocene.push({ ...p, dovod: "pocet" });
    else if (sucet + v > MAIL_LIMIT.MAX_MAIL_BAJTOV) preskocene.push({ ...p, dovod: "celkom" });
    else {
      spracovat.push(p.id);
      sucet += v;
    }
  }
  return { prilohy, spracovat, preskocene, prekroceny: prekrocenyPlanu(prilohy, preskocene) };
}

/**
 * Najviac koľko bajtov smie mať ďalšia sťahovaná príloha, keď sa už stiahlo
 * `stiahnute` bajtov: menej z 20 MB a zvyšku do 22 MB.
 */
export function limitStiahnutia(stiahnute: number): number {
  return Math.max(0, Math.min(MAIL_LIMIT.MAX_PRILOHA_BAJTOV, MAIL_LIMIT.MAX_MAIL_BAJTOV - stiahnute));
}

/** Prečo príloha pretiekla limit pri sťahovaní (`limit` z `limitStiahnutia`). */
export function dovodPretecenia(limit: number): DovodPreskocenia {
  return limit >= MAIL_LIMIT.MAX_PRILOHA_BAJTOV ? "velka" : "celkom";
}

/** Príloha, ktorá pri stiahnutí pretiekla limit — presunie sa medzi preskočené. */
export function preskocPrilohu(
  plan: PlanPriloh,
  p: { id: string; velkost: number; dovod: DovodPreskocenia },
): PlanPriloh {
  const prilohy = plan.prilohy.map((x) =>
    x.id === p.id ? { ...x, velkost: Math.max(velkostPrilohy(x), p.velkost) } : x,
  );
  const meno = prilohy.find((x) => x.id === p.id)?.meno ?? "príloha";
  const preskocene = [
    ...plan.preskocene.filter((x) => x.id !== p.id),
    { id: p.id, meno, velkost: prilohy.find((x) => x.id === p.id)?.velkost ?? p.velkost, dovod: p.dovod },
  ];
  return {
    prilohy,
    spracovat: plan.spracovat.filter((id) => id !== p.id),
    preskocene,
    prekroceny: prekrocenyPlanu(prilohy, preskocene),
  };
}

/** Skutočná veľkosť stiahnutej prílohy (aby súčet v odpovedi sedel s bajtmi). */
export function nastavVelkost(plan: PlanPriloh, id: string, velkost: number): PlanPriloh {
  const prilohy = plan.prilohy.map((x) => (x.id === id ? { ...x, velkost } : x));
  return { ...plan, prilohy, prekroceny: prekrocenyPlanu(prilohy, plan.preskocene) };
}

/* ---------------------------------------------------------------- adresy */

/** Holá adresa z „Meno <a@b.sk>" (malými písmenami), inak `null`. */
export function adresaOdosielatela(od: string | null | undefined): string | null {
  const s = String(od ?? "");
  const m = s.match(/<([^>]*)>/);
  const a = (m ? m[1] : s).trim().toLowerCase();
  return /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[a-z0-9-]{2,}$/i.test(a) ? a : null;
}

function domenaAdresy(a: string): string {
  return a.slice(a.lastIndexOf("@") + 1);
}

function patriPodDomenu(domena: string, nasa: string): boolean {
  const n = nasa.trim().toLowerCase().replace(/^@/, "");
  return !!n && (domena === n || domena.endsWith(`.${n}`));
}

/** Systémové schránky, na ktoré sa neodpovedá (odpoveď by sa odrazila alebo nikto nečíta). */
const SYSTEMOVE_SCHRANKY =
  /^(no-?reply|do-?not-?reply|donotreply|mailer-daemon|postmaster|bounces?|auto-?reply|autoresponder|daemon)([+._-].*)?$/i;

/* ------------------------------------------------------------- hlavičky */

function hodnotyHlavicky(hlavicky: Record<string, unknown>, nazov: string): string[] {
  const out: string[] = [];
  for (const [k, v] of Object.entries(hlavicky)) {
    if (k.toLowerCase() !== nazov) continue;
    if (Array.isArray(v)) out.push(...v.map((x) => String(x ?? "")));
    else if (v != null) out.push(String(v));
  }
  return out.map((x) => x.trim());
}

/**
 * Mail je automatický (RFC 3834 a zvyklosti): odpoveď by mohla spustiť
 * slučku alebo ísť do hromadnej schránky. Neodpovedá sa naň.
 */
export function jeAutomatickyMail(hlavicky: Record<string, unknown>): boolean {
  const h = (n: string) => hodnotyHlavicky(hlavicky, n);
  if (h("auto-submitted").some((v) => v && v.toLowerCase() !== "no")) return true;
  if (h("precedence").some((v) => /^(bulk|junk|list|auto_reply)\b/i.test(v))) return true;
  if (h("x-auto-response-suppress").some((v) => /\b(all|autoreply|oof|dr|rn|nrn)\b/i.test(v)))
    return true;
  for (const n of ["x-autoreply", "x-autorespond", "x-autogenerated", "x-auto-reply", "list-id", "list-unsubscribe"])
    if (h(n).length) return true;
  // Prázdna obálka „<>" = správa o nedoručení.
  if (h("return-path").some((v) => v === "<>" || v === "")) return true;
  return false;
}

/**
 * Odosielateľ je overený: odpoveď nesmie ísť na podvrhnutú adresu (spätný
 * rozptyl — útočník by cez nás posielal maily cudzím ľuďom). Stačí DMARC
 * pass, alebo DKIM / SPF pass pre doménu z hlavičky From (alebo jej nadradenú).
 * `riadok` = prvá hlavička Authentication-Results nášho servera.
 */
export function odosielatelOvereny(riadok: string, adresa: string): boolean {
  const r = riadok.toLowerCase();
  if (!r) return false;
  if (/\bdmarc=pass\b/.test(r)) return true;
  const domena = domenaAdresy(adresa);
  const sedi = (d: string) => {
    const x = d.replace(/^@/, "").replace(/[;\s)]+$/, "");
    return !!x && (domena === x || domena.endsWith(`.${x}`));
  };
  for (const cast of r.split(";")) {
    const c = cast.trim();
    if (/^dkim=pass\b/.test(c)) {
      const d = c.match(/header\.(?:d|i)=([^\s;]+)/)?.[1] ?? "";
      if (sedi(d.includes("@") ? d.slice(d.indexOf("@") + 1) : d)) return true;
    }
    if (/^spf=pass\b/.test(c)) {
      const m = c.match(/smtp\.mailfrom=([^\s;]+)/)?.[1] ?? "";
      if (sedi(m.includes("@") ? m.slice(m.lastIndexOf("@") + 1) : m)) return true;
    }
  }
  return false;
}

/* ------------------------------------------------------------ rozhodnutie */

export type DovodBezOdpovede =
  | "bez_adresy"
  | "vlastna_adresa"
  | "systemova_adresa"
  | "bez_hlaviciek"
  | "automaticky"
  | "neovereny"
  | "uz_odpovedane"
  | "limit_odosielatel"
  | "limit_firma";

export type RozhodnutieOdpovede = { ok: true; adresa: string } | { ok: false; dovod: DovodBezOdpovede };

/**
 * Smie sa odosielateľovi odpovedať? Pri pochybnosti nie — chýbajúce hlavičky
 * znamenajú „nevieme, či to nie je automat", takže sa mlčí.
 */
export function smieOdpovedat(v: {
  odosielatel: string | null | undefined;
  /** Hlavičky prijatého mailu; `null` = nepodarilo sa ich načítať. */
  hlavicky: Record<string, unknown> | null;
  /** Prvá Authentication-Results nášho servera (pozri `prvaAuthResults`). */
  authResults: string;
  /** Domény, z ktorých sa neodpovedá (faktero.sk, doména príjmu…). */
  naseDomeny: string[];
  uzOdpovedane: boolean;
  odpovediOdosielateloviZaHodinu: number;
  odpovediFirmyZaHodinu: number;
}): RozhodnutieOdpovede {
  const adresa = adresaOdosielatela(v.odosielatel);
  if (!adresa) return { ok: false, dovod: "bez_adresy" };
  const domena = domenaAdresy(adresa);
  if (v.naseDomeny.some((d) => patriPodDomenu(domena, d))) return { ok: false, dovod: "vlastna_adresa" };
  if (SYSTEMOVE_SCHRANKY.test(adresa.slice(0, adresa.lastIndexOf("@"))))
    return { ok: false, dovod: "systemova_adresa" };
  if (!v.hlavicky) return { ok: false, dovod: "bez_hlaviciek" };
  if (jeAutomatickyMail(v.hlavicky)) return { ok: false, dovod: "automaticky" };
  if (!odosielatelOvereny(v.authResults, adresa)) return { ok: false, dovod: "neovereny" };
  if (v.uzOdpovedane) return { ok: false, dovod: "uz_odpovedane" };
  if (v.odpovediOdosielateloviZaHodinu >= MAIL_LIMIT.ODPOVEDI_ODOSIELATELOVI_ZA_HODINU)
    return { ok: false, dovod: "limit_odosielatel" };
  if (v.odpovediFirmyZaHodinu >= MAIL_LIMIT.ODPOVEDI_FIRMY_ZA_HODINU)
    return { ok: false, dovod: "limit_firma" };
  return { ok: true, adresa };
}

/** Poslal odosielateľ po odpovedi ďalší mail s prílohami na tú istú adresu? */
export function doplnilOdosielatel(
  povodny: { odosielatel: string | null; prijate: string; providerEmailId?: string | null },
  dalsie: {
    from_email: string | null;
    received_at: string | null;
    attachment_count: number | null;
    provider_email_id?: string | null;
  }[],
): boolean {
  const kto = adresaOdosielatela(povodny.odosielatel);
  if (!kto) return false;
  const od = Date.parse(povodny.prijate);
  return dalsie.some(
    (m) =>
      // Ten istý mail doručený znova (opakovaný webhook) nie je doplnenie.
      !(povodny.providerEmailId && m.provider_email_id === povodny.providerEmailId) &&
      (m.attachment_count ?? 0) > 0 &&
      adresaOdosielatela(m.from_email) === kto &&
      Date.parse(String(m.received_at ?? "")) > od,
  );
}

export type StavPripomienky = "pockat" | "poslat" | "nepotrebna" | "neskoro" | "hotovo";

/** Čo s pripomienkou k jednému mailu nad limit. */
export function stavPripomienky(v: {
  odpovedAt: string | null;
  pripomienkaAt: string | null;
  doplnene: boolean;
  teraz: number;
}): StavPripomienky {
  if (v.pripomienkaAt) return "hotovo";
  const t = Date.parse(String(v.odpovedAt ?? ""));
  if (!Number.isFinite(t)) return "hotovo";
  if (v.doplnene) return "nepotrebna";
  const hodin = (v.teraz - t) / 3_600_000;
  if (hodin < MAIL_LIMIT.PRIPOMIENKA_PO_HODINACH) return "pockat";
  if (hodin > MAIL_LIMIT.PRIPOMIENKA_NAJNESKOR_HODIN) return "neskoro";
  return "poslat";
}

/* ------------------------------------------------------------------ text */

export type JazykOdpovede = "sk" | "cs" | "de" | "en";

export function jazykOdpovede(j: string | null | undefined): JazykOdpovede {
  return j === "cs" || j === "de" || j === "en" ? j : "sk";
}

type Texty = {
  predmet: string;
  predmetPripomienky: string;
  oslovenie: string;
  uvod: (firma: string, predmet: string) => string;
  uvodPripomienky: (firma: string, predmet: string) => string;
  pocet: (n: number) => string;
  velka: (meno: string, mb: string) => string;
  celkom: (mb: string) => string;
  spracovane: string;
  nespracovane: string;
  ziadne: string;
  dovod: Record<DovodNespracovania, string>;
  vyzva: (adresa: string) => string;
  paticka: string;
};

const TEXTY: Record<JazykOdpovede, Texty> = {
  sk: {
    predmet: "Prílohy nad limit",
    predmetPripomienky: "Pripomienka: pošlite zvyšné prílohy",
    oslovenie: "Dobrý deň,",
    uvod: (f, p) => `váš e-mail${p} pre ${f} prekročil limit príjmu dokladov:`,
    uvodPripomienky: (f, p) =>
      `pripomíname, že z vášho e-mailu${p} pre ${f} sme pre limit nespracovali všetky prílohy a zvyšok sme zatiaľ nedostali:`,
    pocet: (n) => `mal ${n} príloh, najviac sa spracuje ${MAIL_LIMIT.MAX_PRILOH}`,
    velka: (m, mb) => `príloha ${m} má ${mb}, jedna príloha môže mať najviac 20 MB`,
    celkom: (mb) => `prílohy mali spolu ${mb}, jeden e-mail môže mať najviac 22 MB`,
    spracovane: "Spracovali sme",
    nespracovane: "Nespracovali sme",
    ziadne: "žiadnu prílohu",
    dovod: {
      velka: "nad 20 MB",
      pocet: `nad ${MAIL_LIMIT.MAX_PRILOH} príloh`,
      celkom: "nad 22 MB spolu",
      stiahnutie: "nepodarilo sa ju stiahnuť",
      duplicita: "už je vo Fakteri",
      nie_doklad: "nevyzerá ako doklad",
      chyba: "chyba pri spracovaní",
    },
    vyzva: (a) =>
      `Prílohy nespracované pre limit pošlite, prosím, znova na ${a} — najviac ${MAIL_LIMIT.MAX_PRILOH} príloh a 22 MB v jednom e-maile (prílohu nad 20 MB zmenšite alebo rozdeľte).`,
    paticka: "Táto správa bola odoslaná automaticky systémom Faktero, neodpovedajte na ňu.",
  },
  cs: {
    predmet: "Přílohy nad limit",
    predmetPripomienky: "Připomínka: pošlete zbývající přílohy",
    oslovenie: "Dobrý den,",
    uvod: (f, p) => `váš e-mail${p} pro ${f} překročil limit příjmu dokladů:`,
    uvodPripomienky: (f, p) =>
      `připomínáme, že z vašeho e-mailu${p} pro ${f} jsme kvůli limitu nezpracovali všechny přílohy a zbytek jsme zatím nedostali:`,
    pocet: (n) => `měl ${n} příloh, zpracuje se nejvýše ${MAIL_LIMIT.MAX_PRILOH}`,
    velka: (m, mb) => `příloha ${m} má ${mb}, jedna příloha smí mít nejvýše 20 MB`,
    celkom: (mb) => `přílohy měly celkem ${mb}, jeden e-mail smí mít nejvýše 22 MB`,
    spracovane: "Zpracovali jsme",
    nespracovane: "Nezpracovali jsme",
    ziadne: "žádnou přílohu",
    dovod: {
      velka: "nad 20 MB",
      pocet: `nad ${MAIL_LIMIT.MAX_PRILOH} příloh`,
      celkom: "nad 22 MB celkem",
      stiahnutie: "nepodařilo se ji stáhnout",
      duplicita: "už je ve Fakteru",
      nie_doklad: "nevypadá jako doklad",
      chyba: "chyba při zpracování",
    },
    vyzva: (a) =>
      `Přílohy nezpracované kvůli limitu pošlete prosím znovu na ${a} — nejvýše ${MAIL_LIMIT.MAX_PRILOH} příloh a 22 MB v jednom e-mailu (přílohu nad 20 MB zmenšete nebo rozdělte).`,
    paticka: "Tato zpráva byla odeslána automaticky systémem Faktero, neodpovídejte na ni.",
  },
  de: {
    predmet: "Anhänge über dem Limit",
    predmetPripomienky: "Erinnerung: restliche Anhänge senden",
    oslovenie: "Guten Tag,",
    uvod: (f, p) => `Ihre E-Mail${p} an ${f} hat das Limit für den Belegempfang überschritten:`,
    uvodPripomienky: (f, p) =>
      `wir erinnern daran, dass wir aus Ihrer E-Mail${p} an ${f} wegen des Limits nicht alle Anhänge verarbeitet haben und den Rest noch nicht erhalten haben:`,
    pocet: (n) => `sie hatte ${n} Anhänge, verarbeitet werden höchstens ${MAIL_LIMIT.MAX_PRILOH}`,
    velka: (m, mb) => `der Anhang ${m} hat ${mb}, ein Anhang darf höchstens 20 MB groß sein`,
    celkom: (mb) => `die Anhänge hatten zusammen ${mb}, eine E-Mail darf höchstens 22 MB groß sein`,
    spracovane: "Verarbeitet",
    nespracovane: "Nicht verarbeitet",
    ziadne: "kein Anhang",
    dovod: {
      velka: "über 20 MB",
      pocet: `über ${MAIL_LIMIT.MAX_PRILOH} Anhänge`,
      celkom: "über 22 MB gesamt",
      stiahnutie: "konnte nicht heruntergeladen werden",
      duplicita: "bereits in Faktero",
      nie_doklad: "sieht nicht wie ein Beleg aus",
      chyba: "Fehler bei der Verarbeitung",
    },
    vyzva: (a) =>
      `Bitte senden Sie die wegen des Limits nicht verarbeiteten Anhänge erneut an ${a} — höchstens ${MAIL_LIMIT.MAX_PRILOH} Anhänge und 22 MB pro E-Mail (einen Anhang über 20 MB bitte verkleinern oder aufteilen).`,
    paticka: "Diese Nachricht wurde automatisch von Faktero gesendet, bitte nicht antworten.",
  },
  en: {
    predmet: "Attachments over the limit",
    predmetPripomienky: "Reminder: please send the remaining attachments",
    oslovenie: "Hello,",
    uvod: (f, p) => `your e-mail${p} to ${f} exceeded the document intake limit:`,
    uvodPripomienky: (f, p) =>
      `this is a reminder that, because of the limit, we did not process all attachments of your e-mail${p} to ${f} and have not received the rest yet:`,
    pocet: (n) => `it had ${n} attachments, at most ${MAIL_LIMIT.MAX_PRILOH} are processed`,
    velka: (m, mb) => `attachment ${m} has ${mb}, one attachment may have at most 20 MB`,
    celkom: (mb) => `the attachments had ${mb} in total, one e-mail may have at most 22 MB`,
    spracovane: "Processed",
    nespracovane: "Not processed",
    ziadne: "no attachment",
    dovod: {
      velka: "over 20 MB",
      pocet: `over ${MAIL_LIMIT.MAX_PRILOH} attachments`,
      celkom: "over 22 MB in total",
      stiahnutie: "could not be downloaded",
      duplicita: "already in Faktero",
      nie_doklad: "does not look like a document",
      chyba: "processing error",
    },
    vyzva: (a) =>
      `Please send the attachments not processed because of the limit again to ${a} — at most ${MAIL_LIMIT.MAX_PRILOH} attachments and 22 MB per e-mail (shrink or split an attachment over 20 MB).`,
    paticka: "This message was sent automatically by Faktero, please do not reply.",
  },
};

export function velkostMb(bajty: number, jazyk: JazykOdpovede = "sk"): string {
  const x = Math.round((bajty / MB) * 10) / 10;
  const s = jazyk === "en" ? x.toFixed(1) : x.toFixed(1).replace(".", ",");
  return `${s} MB`;
}

/** Text z cudzieho mailu do našej správy: bez riadiacich znakov a skrátený. */
function bezpecnyText(s: string | null | undefined, max: number): string {
  const t = String(s ?? "")
    .replace(/[\p{Cc}\p{Zl}\p{Zp}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
}

/** Čo sa uloží k mailu (`inbox_messages.limit_prekroceny`) — z toho sa skladá aj pripomienka. */
export type ZaznamLimitu = {
  odosielatel: string | null;
  prekroceny: PrekrocenyLimit;
  /** Prílohy, z ktorých naozaj vznikol doklad. */
  spracovane: string[];
  nespracovane: { meno: string; velkost: number | null; dovod: DovodNespracovania }[];
  odpoved_stav?: "odoslana" | "neodoslana" | "zlyhala";
  odpoved_dovod?: string | null;
  pripomienka_stav?: "odoslana" | "nepotrebna" | "zlyhala" | "neodoslana";
  pripomienka_dovod?: string | null;
};

/** Výsledok jednej prílohy zo spracovania: vznikol doklad, alebo prečo nie. */
export type VysledokPrilohy = "vytvoreny" | Exclude<DovodNespracovania, DovodPreskocenia>;

export function zaznamLimitu(
  plan: PlanPriloh,
  odosielatel: string | null | undefined,
  vysledky: Map<string, VysledokPrilohy>,
): ZaznamLimitu | null {
  if (!plan.prekroceny) return null;
  const spracovane: string[] = [];
  const nespracovane: ZaznamLimitu["nespracovane"] = [];
  for (const p of plan.prilohy) {
    const preskocena = plan.preskocene.find((x) => x.id === p.id);
    const v = vysledky.get(p.id);
    if (preskocena) nespracovane.push({ meno: p.meno, velkost: p.velkost, dovod: preskocena.dovod });
    else if (v === "vytvoreny") spracovane.push(p.meno);
    else nespracovane.push({ meno: p.meno, velkost: p.velkost, dovod: v ?? "chyba" });
  }
  return { odosielatel: adresaOdosielatela(odosielatel), prekroceny: plan.prekroceny, spracovane, nespracovane };
}

/** Odpoveď (alebo pripomienka) odosielateľovi — predmet a čistý text. */
export function textOdpovedeLimitu(v: {
  jazyk: JazykOdpovede;
  firma: string;
  predmetMailu: string | null;
  adresaPrijmu: string;
  zaznam: ZaznamLimitu;
  pripomienka: boolean;
}): { predmet: string; text: string } {
  const T = TEXTY[v.jazyk];
  const povodny = bezpecnyText(v.predmetMailu, 120);
  const firma = bezpecnyText(v.firma, 120) || "Faktero";
  const vUvodzovkach = v.jazyk === "de" || v.jazyk === "en" ? `“${povodny}”` : `„${povodny}“`;
  const pre = povodny ? ` ${vUvodzovkach}` : "";
  const p = v.zaznam.prekroceny;
  const body: string[] = [];
  if (p.pocet != null) body.push(T.pocet(p.pocet));
  for (const x of p.velke) body.push(T.velka(bezpecnyText(x.meno, 80), velkostMb(x.velkost, v.jazyk)));
  if (p.celkom != null) body.push(T.celkom(velkostMb(p.celkom, v.jazyk)));

  const zoznam = (mena: string[]) =>
    mena.length ? mena.map((m) => `  - ${m}`).join("\n") : `  - ${T.ziadne}`;
  const spracovane = v.zaznam.spracovane.map((m) => bezpecnyText(m, 80));
  const nespracovane = v.zaznam.nespracovane.map(
    (x) => `${bezpecnyText(x.meno, 80)} (${T.dovod[x.dovod]})`,
  );

  const riadky = [
    T.oslovenie,
    "",
    v.pripomienka ? T.uvodPripomienky(firma, pre) : T.uvod(firma, pre),
    ...body.map((b) => `  - ${b}`),
    "",
    `${T.spracovane} (${spracovane.length}):`,
    zoznam(spracovane),
    "",
    `${T.nespracovane} (${nespracovane.length}):`,
    zoznam(nespracovane),
    "",
    T.vyzva(v.adresaPrijmu),
    "",
    "Faktero",
    "",
    T.paticka,
  ];
  const zaklad = v.pripomienka ? T.predmetPripomienky : T.predmet;
  /*
    Predmet pôvodného mailu ide len do tela. Predmet našej správy kontroluje
    strážca odosielania (ochrana-obsahu) a tri zastavené pokusy za hodinu
    firmu pozastavia — cudzí predmet „ako phishing" by tak cez nás vedel
    zablokovať odosielanie faktúr firmy.
  */
  return {
    predmet: `${zaklad} – ${firma}`,
    text: riadky.join("\n"),
  };
}
