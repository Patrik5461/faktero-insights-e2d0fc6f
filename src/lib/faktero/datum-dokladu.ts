/**
 * Dátumy z cudzích dokladov — americký formát mesiac/deň/rok.
 *
 * Timotea (8. 12. 2026): GoDaddy receipt (USA) s „DATE: 11/1/2026“ (= 1. 11.
 * 2026) sa uložil ako 11. 1. 2026 — vystavenie, dodanie, DPH aj splatnosť.
 * Na tom istom PDF je v hlavičke tlače prehliadača „04/12/2026, 10:18“ v tvare
 * deň/mesiac, takže formát sa líši aj v rámci jedného súboru; rozhoduje
 * formát DODÁVATEĽA pri jeho dátumových poliach.
 *
 * AI preto vracia okrem ISO dátumu aj doslovný text z dokladu
 * (`issue_date_text`…) a odhad formátu (`date_format`). Tu sa z textu a
 * krajiny dodávateľa deterministicky určí dátum:
 *
 * 1. Tvar, ktorý je jednoznačný (ISO, názov mesiaca, číslo > 12, bodky),
 *    platí tak, ako je.
 * 2. Nejednoznačný tvar (obe čísla ≤ 12, oddeľovač / alebo -) sa číta podľa
 *    poradia celého dokladu: (a) iný dátum toho istého dokladu, ktorý poradie
 *    prezradí (12/15/2026), (b) krajina dodávateľa — US a územia, Filipíny →
 *    mesiac/deň/rok; Kanada tiež, ale len so slabou istotou; ostatné štáty →
 *    deň/mesiac/rok, (c) zmysluplnosť voči dňu prijatia, (d) slabé náznaky
 *    (mena USD, odhad AI).
 * 3. Keď poradie nevyjde s istotou, doklad dostane vetu na kontrolu
 *    („Dátum 11/1/2026 môže byť 1. 11. alebo 11. 1. — skontrolujte.“).
 *
 * Všetky dátumové polia dokladu sa čítajú jedným poradím.
 *
 * Čistá logika bez I/O.
 */
import { krajinaZIcDph } from "./dph-pravidlo";

export type Poradie = "MDY" | "DMY";
export type FormatDatumu = "MDY" | "DMY" | "YMD" | "text";

/** Štáty, kde sa číselný dátum píše mesiac/deň/rok. */
const KRAJINY_MDY = new Set(["US", "PR", "GU", "VI", "AS", "MP", "UM", "FM", "MH", "PW", "PH"]);
/** Kanada píše oboma spôsobmi (anglická časť zväčša po americky). */
const KRAJINY_MDY_SLABO = new Set(["CA"]);

/** Štáty USA (skratky) — „Tempe, AZ 85284“ v adrese prezradí USA. */
const STATY_USA =
  "AL|AK|AZ|AR|CA|CO|CT|DE|DC|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY";

const MESIACE: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, "mär": 3, apr: 4, may: 5, mai: 5, jun: 6, jul: 7, aug: 8,
  sep: 9, oct: 10, okt: 10, nov: 11, dec: 12, dez: 12,
};

const DEN_MS = 86_400_000;

function iso(y: number, m: number, d: number): string | null {
  if (!(y >= 1900 && y <= 2200 && m >= 1 && m <= 12 && d >= 1 && d <= 31)) return null;
  const s = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  const t = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(t.getTime()) && t.toISOString().slice(0, 10) === s ? s : null;
}

const rok = (r: string) => (r.length === 2 ? 2000 + Number(r) : Number(r));

function mesiacZNazvu(n: string): number | null {
  const k = n.toLowerCase().slice(0, 3);
  return MESIACE[k] ?? null;
}

export type RozborDatumu =
  | { druh: "jednoznacny"; iso: string; format: FormatDatumu }
  /** Číselný tvar s oboma číslami ≤ 12 — `mdy` aj `dmy` sú platné a rôzne. */
  | { druh: "nejednoznacny"; mdy: string; dmy: string };

/**
 * Rozbor doslovného textu dátumu z dokladu. Text môže niesť aj popis
 * („DATE: 11/1/2026“) či čas („04/12/2026, 10:18“) — berie sa prvý dátum.
 * Nič rozpoznateľné → null.
 */
export function rozoberDatum(text: string | null | undefined): RozborDatumu | null {
  const t = String(text ?? "").trim();
  if (!t) return null;

  // ISO a podobné: 2026-11-01, 2026/11/01, 2026.11.01
  let m = t.match(/\b(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})\b/);
  if (m) {
    const v = iso(Number(m[1]), Number(m[2]), Number(m[3]));
    return v ? { druh: "jednoznacny", iso: v, format: "YMD" } : null;
  }

  // „November 1, 2026“, „Nov 1st 2026“
  m = t.match(/\b([A-Za-zÄäÖöÜü]{3,})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})\b/);
  if (m && mesiacZNazvu(m[1]!)) {
    const v = iso(Number(m[3]), mesiacZNazvu(m[1]!)!, Number(m[2]));
    if (v) return { druh: "jednoznacny", iso: v, format: "text" };
  }
  // „1 Nov 2026“, „1. November 2026“, „01-Nov-2026“, „1-Nov-26“
  m = t.match(/\b(\d{1,2})(?:st|nd|rd|th)?\.?[\s-]+([A-Za-zÄäÖöÜü]{3,})\.?,?[\s-]+(\d{4}|\d{2})\b/);
  if (m && mesiacZNazvu(m[2]!)) {
    const v = iso(rok(m[3]!), mesiacZNazvu(m[2]!)!, Number(m[1]));
    if (v) return { druh: "jednoznacny", iso: v, format: "text" };
  }

  // Čísla: 11/1/2026, 11-01-2026, 11.1.2026, 11/1/26
  m = t.match(/\b(\d{1,2})\s?([/.-])\s?(\d{1,2})\s?\2\s?(\d{4}|\d{2})\b/);
  if (!m) return null;
  const a = Number(m[1]);
  const b = Number(m[3]);
  const y = rok(m[4]!);
  const dmy = iso(y, b, a);
  const mdy = iso(y, a, b);
  // Bodky píše len Európa (11.1.2026 = 11. januára).
  if (m[2] === ".") return dmy ? { druh: "jednoznacny", iso: dmy, format: "DMY" } : null;
  if (dmy && mdy && dmy !== mdy) return { druh: "nejednoznacny", mdy, dmy };
  if (dmy) return { druh: "jednoznacny", iso: dmy, format: "DMY" };
  if (mdy) return { druh: "jednoznacny", iso: mdy, format: "MDY" };
  return null;
}

/** Poradie, ktoré jednoznačný číselný text prezradí (15/11 → DMY, 11/15 → MDY). */
function poradieZTextu(text: string | null | undefined): Poradie | null {
  const m = String(text ?? "").match(/\b(\d{1,2})\s?([/-])\s?(\d{1,2})\s?\2\s?(\d{4}|\d{2})\b/);
  if (!m) return null;
  const a = Number(m[1]);
  const b = Number(m[3]);
  if (a > 12 && b <= 12) return "DMY";
  if (b > 12 && a <= 12) return "MDY";
  return null;
}

export type DodavatelDatumu = {
  krajina?: string | null;
  icDph?: string | null;
  adresa?: string | null;
  mena?: string | null;
};

/**
 * Krajina dodávateľa (ISO) pre poradie dátumu: uvedená krajina, prefix IČ
 * DPH (okrem „EU“ — to je registrácia OSS mimoúnijnej firmy), adresa.
 */
export function krajinaPreDatum(d: DodavatelDatumu): string | null {
  const k = String(d.krajina ?? "").trim();
  if (k) {
    const u = k.toUpperCase();
    if (/^[A-Z]{2}$/.test(u)) return u === "EL" ? "GR" : u === "UK" ? "GB" : u;
    if (/^(USA|U\.S\.A?\.?|UNITED STATES.*|AMERICA|SPOJEN[EÉ] [SŠ]T[AÁ]TY.*)$/i.test(k)) return "US";
    if (/^(CANADA|KANADA)$/i.test(k)) return "CA";
    if (/^(UNITED KINGDOM|GREAT BRITAIN|ENGLAND|VE[LĽ]K[AÁ] BRIT[AÁ]NIA)$/i.test(k)) return "GB";
  }
  const zIc = krajinaZIcDph(d.icDph);
  if (zIc && zIc !== "EU") return zIc;
  const a = String(d.adresa ?? "");
  if (a) {
    if (/\b(USA|U\.S\.A\.|United States)\b/i.test(a)) return "US";
    if (/\bCanada\b/i.test(a)) return "CA";
    if (new RegExp(`\\b(${STATY_USA})\\s+\\d{5}(-\\d{4})?\\b`).test(a)) return "US";
    if (/\b(United Kingdom|England|Great Britain)\b/i.test(a)) return "GB";
  }
  return null;
}

type Navrh = { poradie: Poradie; silne: boolean; dovod: string };

function poradieKrajiny(d: DodavatelDatumu): Navrh | null {
  const k = krajinaPreDatum(d);
  if (k) {
    if (KRAJINY_MDY.has(k)) return { poradie: "MDY", silne: true, dovod: `dodávateľ z krajiny ${k}` };
    if (KRAJINY_MDY_SLABO.has(k)) return { poradie: "MDY", silne: false, dovod: `dodávateľ z krajiny ${k}` };
    return { poradie: "DMY", silne: true, dovod: `dodávateľ z krajiny ${k}` };
  }
  return null;
}

const den = (s: string | null | undefined): number | null => {
  const v = String(s ?? "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  const t = Date.parse(`${v}T00:00:00Z`);
  return Number.isFinite(t) ? t : null;
};

/** Dátum vystavenia/dodania sedí: nanajvýš 3 dni po prijatí a najviac ~60 dní pred ním. */
const sedi = (t: number, prijate: number) => t <= prijate + 3 * DEN_MS && t >= prijate - 60 * DEN_MS;
/** Nezmysel: v budúcnosti alebo viac ako ~10 mesiacov pred prijatím. */
const nesedi = (t: number, prijate: number) => t > prijate + 3 * DEN_MS || t < prijate - 300 * DEN_MS;

export type PoleDatumu = {
  /** Kľúč poľa (issue_date, due_date…). */
  pole: string;
  /** Dátum od AI (YYYY-MM-DD). */
  iso: string | null | undefined;
  /** Doslovný text z dokladu („11/1/2026“). */
  text: string | null | undefined;
  /** Dá sa podľa poľa posudzovať zmysluplnosť (vystavenie, dodanie — nie splatnosť). */
  minulost?: boolean;
};

export type DatumPola = {
  iso: string | null;
  text: string | null;
  /** Dátum, ktorý vrátila AI (pred kontrolou). */
  aiIso: string | null;
  /** Ako je dátum na doklade zapísaný; `null` = text chýba / nečitateľný. */
  format: FormatDatumu | null;
  /** Text pripúšťal obe poradia. */
  nejednoznacny: boolean;
};

export type VysledokDatumov = {
  poradie: Poradie | null;
  /** Prečo práve toto poradie (pre log a poznámku). */
  dovod: string | null;
  polia: Record<string, DatumPola>;
  /** Veta na kontrolu, keď poradie nie je isté; inak null. */
  kontrola: string | null;
};

const kratko = (s: string) => {
  const [, m, d] = s.split("-");
  return `${Number(d)}. ${Number(m)}.`;
};

/**
 * Určí dátumy dokladu z doslovných textov. `prijate` = deň prijatia /
 * nahratia (YYYY-MM-DD), podľa neho sa posudzuje zmysluplnosť. `formatAi` =
 * odhad formátu od AI (MDY/DMY/…), len slabý náznak.
 */
export function urciDatumyDokladu(vstup: {
  polia: PoleDatumu[];
  dodavatel: DodavatelDatumu;
  formatAi?: string | null;
  prijate?: string | null;
}): VysledokDatumov {
  const rozbory = vstup.polia.map((p) => ({ p, r: rozoberDatum(p.text) }));
  const nejasne = rozbory.filter((x) => x.r?.druh === "nejednoznacny");

  let poradie: Poradie | null = null;
  let dovod: string | null = null;
  let kontrola = false;

  // (a) Iný dátum toho istého dokladu poradie prezradí.
  const zTextu = [...new Set(vstup.polia.map((p) => poradieZTextu(p.text)).filter(Boolean))] as Poradie[];
  const dokaz = zTextu.length === 1 ? zTextu[0]! : null;

  // (c) Zmysluplnosť voči dňu prijatia — prvé pole s minulým dátumom, ktoré rozhodne.
  const prijate = den(vstup.prijate);
  let zmysel: Poradie | null = null;
  if (prijate != null) {
    for (const { p, r } of nejasne) {
      if (!p.minulost || r?.druh !== "nejednoznacny") continue;
      const mdy = den(r.mdy)!;
      const dmy = den(r.dmy)!;
      if (sedi(mdy, prijate) && nesedi(dmy, prijate)) zmysel = "MDY";
      else if (sedi(dmy, prijate) && nesedi(mdy, prijate)) zmysel = "DMY";
      if (zmysel) break;
    }
  }

  const krajina = poradieKrajiny(vstup.dodavatel);
  const fAi = String(vstup.formatAi ?? "").toUpperCase();
  const slabe: Navrh | null =
    krajina && !krajina.silne
      ? krajina
      : !krajina && String(vstup.dodavatel.mena ?? "").toUpperCase() === "USD"
        ? { poradie: "MDY", silne: false, dovod: "mena USD" }
        : !krajina && (fAi === "MDY" || fAi === "DMY")
          ? { poradie: fAi as Poradie, silne: false, dovod: "odhad AI" }
          : null;

  if (dokaz) {
    poradie = dokaz;
    dovod = "iný dátum na doklade";
  } else if (krajina?.silne) {
    if (zmysel && zmysel !== krajina.poradie) {
      // Krajina hovorí jedno, dátum by potom nedával zmysel — berie sa ten zmysluplný, ale na kontrolu.
      poradie = zmysel;
      dovod = `zmysluplnosť dátumu (${krajina.dovod} by dal iný dátum)`;
      kontrola = true;
    } else {
      poradie = krajina.poradie;
      dovod = krajina.dovod;
    }
  } else if (zmysel) {
    poradie = zmysel;
    dovod = "zmysluplnosť voči dňu prijatia";
  } else if (slabe) {
    poradie = slabe.poradie;
    dovod = slabe.dovod;
    kontrola = true;
  } else {
    kontrola = true;
  }
  if (!nejasne.length) kontrola = false;

  const polia: Record<string, DatumPola> = {};
  for (const { p, r } of rozbory) {
    const aiIso = den(p.iso) != null ? String(p.iso).slice(0, 10) : null;
    const text = String(p.text ?? "").trim() || null;
    if (!r) {
      polia[p.pole] = { iso: aiIso, text, aiIso, format: null, nejednoznacny: false };
      continue;
    }
    if (r.druh === "jednoznacny") {
      polia[p.pole] = { iso: r.iso, text, aiIso, format: r.format, nejednoznacny: false };
      continue;
    }
    const vyber = poradie === "MDY" ? r.mdy : poradie === "DMY" ? r.dmy : aiIso === r.mdy ? r.mdy : r.dmy;
    polia[p.pole] = {
      iso: vyber,
      text,
      aiIso,
      format: vyber === r.mdy ? "MDY" : "DMY",
      nejednoznacny: true,
    };
  }

  let veta: string | null = null;
  if (kontrola) {
    const prvy = nejasne[0]!;
    const r = prvy.r as Extract<RozborDatumu, { druh: "nejednoznacny" }>;
    veta = `Dátum ${String(prvy.p.text).trim()} môže byť ${kratko(r.mdy)} alebo ${kratko(r.dmy)} — skontrolujte.`;
  }
  return { poradie, dovod, polia, kontrola: veta };
}

/* ── Výsledok čítania AI ─────────────────────────────────────────────── */

/** Dátumové polia výsledku `precitajDoklad`; `true` = dátum v minulosti (dá sa posúdiť zmysluplnosť). */
export const POLIA_DATUMOV_DOKLADU: [string, boolean][] = [
  ["issue_date", true],
  ["delivery_date", true],
  ["tax_point_date", true],
  ["payment_date", true],
  ["due_date", false],
  ["other_due_date", false],
];

/** Záznam o dátumoch uložený v `ai.datumy_z_dokladu`. */
export type DatumyZDokladu = {
  poradie: Poradie | null;
  dovod: string | null;
  kontrola: string | null;
  polia: Record<string, { text: string | null; format: FormatDatumu | null; aiIso: string | null; nejednoznacny: boolean }>;
};

/**
 * Opraví dátumy vo výsledku čítania podľa doslovných textov (`<pole>_text`)
 * a krajiny dodávateľa. Výsledok bez textov (XML, staré čítanie) vráti
 * nezmenený. Zapíše `datumy_z_dokladu` (pre poznámku vo formulári a
 * upozornenie na kontrolu).
 */
export function opravDatumyVAi(
  ai: Record<string, unknown>,
  kontext: {
    prijate?: string | null;
    polia?: [string, boolean][];
    /** Kľúče dodávateľa v `ai` (bloček má `ic_dph`, `supplier_address`). */
    kluce?: { krajina?: string; icDph?: string; adresa?: string; mena?: string };
  } = {},
): { ai: Record<string, unknown>; zmeny: string[] } {
  const zoznam = kontext.polia ?? POLIA_DATUMOV_DOKLADU;
  const polia: PoleDatumu[] = zoznam
    .filter(([k]) => typeof ai[`${k}_text`] === "string" && String(ai[`${k}_text`]).trim())
    .map(([k, minulost]) => ({ pole: k, iso: ai[k] as string | null, text: ai[`${k}_text`] as string, minulost }));
  if (!polia.length) return { ai, zmeny: [] };

  const kl = kontext.kluce ?? {};
  const s = (v: unknown) => (typeof v === "string" ? v : null);
  const adresa =
    s(ai[kl.adresa ?? "supplier_address"]) ??
    ([ai.supplier_street, ai.supplier_city, ai.supplier_zip].filter((x) => typeof x === "string" && x).join(", ") || null);
  const v = urciDatumyDokladu({
    polia,
    dodavatel: {
      krajina: s(ai[kl.krajina ?? "supplier_country"]),
      icDph: s(ai[kl.icDph ?? "supplier_ic_dph"]),
      adresa,
      mena: s(ai[kl.mena ?? "currency"]),
    },
    formatAi: s(ai.date_format),
    prijate: kontext.prijate ?? null,
  });

  const out: Record<string, unknown> = { ...ai };
  const zmeny: string[] = [];
  const zaznam: DatumyZDokladu = { poradie: v.poradie, dovod: v.dovod, kontrola: v.kontrola, polia: {} };
  for (const [k, p] of Object.entries(v.polia)) {
    if (p.iso && p.iso !== p.aiIso) {
      zmeny.push(`${k}: ${p.aiIso ?? "—"} → ${p.iso} („${p.text}“)`);
      out[k] = p.iso;
    }
    zaznam.polia[k] = { text: p.text, format: p.format, aiIso: p.aiIso, nejednoznacny: p.nejednoznacny };
  }
  out.datumy_z_dokladu = zaznam;
  return { ai: out, zmeny };
}

/**
 * Poznámka k dátumu vo formulári, keď je na doklade v cudzom alebo
 * nejednoznačnom tvare: „Na doklade: 11/1/2026 (americký formát mesiac/deň/rok)“.
 */
export function poznamkaKDatumu(
  p: { text: string | null; format: FormatDatumu | null; nejednoznacny?: boolean } | null | undefined,
): string | null {
  if (!p?.text) return null;
  if (p.format === "MDY") return `Na doklade: ${p.text} (americký formát mesiac/deň/rok)`;
  if (p.format === "DMY" && p.nejednoznacny) return `Na doklade: ${p.text} (formát deň/mesiac/rok)`;
  return null;
}

/** Pole výsledku AI → pole údajov Nespracovaného dokladu. */
const POLE_UDAJOV: Record<string, string> = {
  issue_date: "datumVystavenia",
  delivery_date: "datumDodania",
  tax_point_date: "datumDph",
  due_date: "splatnost",
  other_due_date: "splatnost",
};

/** Poznámky k dátumom pre formulár Nespracovaného dokladu (kľúč = pole údajov). */
export function poznamkyDatumovZAi(ai: unknown): Record<string, string> {
  const z = (ai as { datumy_z_dokladu?: DatumyZDokladu } | null)?.datumy_z_dokladu;
  const out: Record<string, string> = {};
  if (!z?.polia) return out;
  for (const [k, p] of Object.entries(z.polia)) {
    const cie = POLE_UDAJOV[k];
    const veta = poznamkaKDatumu(p);
    if (cie && veta && !out[cie]) out[cie] = veta;
  }
  // DUZP bez vlastného dátumu = dátum vystavenia.
  if (!out.datumDodania && out.datumVystavenia && !z.polia.delivery_date) out.datumDodania = out.datumVystavenia;
  return out;
}

/** Veta na kontrolu dátumu z výsledku čítania, ak poradie nebolo isté. */
export function kontrolaDatumuZAi(ai: unknown): string | null {
  const z = (ai as { datumy_z_dokladu?: DatumyZDokladu } | null)?.datumy_z_dokladu;
  return z?.kontrola ?? null;
}

/**
 * Pokyn pre AI — doplnok promptov čítania dokladov. `kluce` = názvy polí
 * s dátumom v JSON odpovedi (k nim sa pýta `<kľúč>_text`).
 */
export function pokynDatumov(kluce: string[]): string {
  const textove = kluce.map((k) => `"${k}_text"`).join(", ");
  return `
DÁTUMY Z CUDZÍCH DOKLADOV: ku každému dátumu pridaj aj jeho DOSLOVNÝ text z dokladu presne tak,
ako je vytlačený (${textove}, napr. "11/1/2026", "November 1, 2026", "01.11.2026"; keď dátum nie je, null)
a do "date_format" odhad, ako dodávateľ píše dátumy: "MDY" (mesiac/deň/rok), "DMY" (deň/mesiac/rok),
"YMD" (ISO) alebo "text" (mesiac slovom). Dodávateľ z USA (adresa v USA, štát a ZIP kód, mena USD,
„Receipt/Invoice Date“ v americkom štýle) a anglicky píšuci kanadský dodávateľ píšu MESIAC/DEŇ/ROK —
„11/1/2026“ je 1. novembra 2026, nie 11. januára. Európa, Veľká Británia a Austrália píšu DEŇ/MESIAC/ROK.
„November 1, 2026“ a „1 Nov 2026“ sú jednoznačné. Dátum tlače z hlavičky či pätičky prehliadača
(napr. „04/12/2026, 10:18“ vedľa názvu stránky alebo adresy URL) NIE JE dátum dokladu — ignoruj ho
a neodvodzuj z neho ani formát. ISO dátum ("YYYY-MM-DD") vráť podľa formátu dodávateľa.`;
}
