/**
 * Nový partner z textu, ktorý človek napísal do hľadania (výber odberateľa na
 * faktúre, hľadanie v Adresári).
 *
 * Zákazník napísal IČO, v adresári sa nenašlo a „Vytvoriť nového“ mu ho
 * vložilo do názvu. Číslo, ktoré vyzerá ako IČO, DIČ alebo IČ DPH, patrí do
 * svojho poľa — a podľa neho sa potom firma dohľadá v registri.
 */

export type IdentifikatorPartnera = {
  ico?: string;
  dic?: string;
  ic_dph?: string;
  country?: "SK" | "CZ";
};

/** Popis pred číslom, ktorý ľudia občas napíšu („IČO: 36 421 928“). */
const POPIS = /^(i[čc]\s*dph|i[čc]o|di[čc]|i[čc])\s*[:.]?\s*/i;

/**
 * Rozpozná IČO / DIČ / IČ DPH v zadanom texte. Medzery (aj nezlomiteľné)
 * sa ignorujú. Iný text (názov, e-mail) → null.
 *
 * - 6–8 číslic → IČO (slovenské aj české, staršie má 6 číslic)
 * - 10 číslic → slovenské DIČ
 * - SK + 10 číslic → IČ DPH (a z neho DIČ)
 * - CZ + 8–10 číslic → české DIČ; pri 8 číslach je to zároveň IČO
 */
export function rozpoznajIdentifikator(text: string | null | undefined): IdentifikatorPartnera | null {
  const s = String(text ?? "")
    .trim()
    .replace(POPIS, "")
    .replace(/[\s ]+/g, "")
    .toUpperCase();
  if (!s) return null;
  if (/^\d{6,8}$/.test(s)) return { ico: s };
  if (/^\d{10}$/.test(s)) return { dic: s, country: "SK" };
  const sk = /^SK(\d{10})$/.exec(s);
  if (sk) return { ic_dph: s, dic: sk[1], country: "SK" };
  const cz = /^CZ(\d{8,10})$/.exec(s);
  if (cz) return { dic: s, ...(cz[1].length === 8 ? { ico: cz[1] } : {}), country: "CZ" };
  return null;
}

/**
 * Počiatočné polia nového partnera z hľadaného textu: identifikátor do jeho
 * poľa, inak (ak `nazov`) text do názvu.
 */
export function predvyplnZVstupu(
  text: string | null | undefined,
  opts: { nazov?: boolean } = {},
): IdentifikatorPartnera & { name?: string } {
  const id = rozpoznajIdentifikator(text);
  if (id) return id;
  const t = String(text ?? "").trim();
  return opts.nazov && t ? { name: t } : {};
}

function prazdne(v: unknown): boolean {
  return v === null || v === undefined || String(v).trim() === "";
}

/**
 * Doplní len polia, ktoré sú vo formulári prázdne — čo človek napísal, ostáva.
 * Prázdne hodnoty z `doplnok` sa ignorujú.
 */
export function doplnPrazdne<T extends object>(prev: T, doplnok: Partial<Record<keyof T, unknown>>): T {
  let zmena = false;
  const out: Record<string, unknown> = { ...(prev as Record<string, unknown>) };
  for (const [k, v] of Object.entries(doplnok)) {
    if (prazdne(v)) continue;
    if (!prazdne(out[k])) continue;
    out[k] = v;
    zmena = true;
  }
  return zmena ? (out as T) : prev;
}

export type KontaktyZRegistra = {
  email: string | null;
  phone: string | null;
  web: string | null;
  /** Účet zverejnený Finančnou správou (FinStat ho preberá ako `AccountNumber`). */
  iban: string | null;
};

function hodnota(raw: Record<string, unknown>, kluce: string[]): string | null {
  const mapa = new Map(Object.keys(raw).map((k) => [k.toLowerCase(), k]));
  for (const k of kluce) {
    const kluc = mapa.get(k.toLowerCase());
    if (!kluc) continue;
    const v = raw[kluc];
    const s = Array.isArray(v) ? v.find((x) => typeof x === "string" && x.trim()) : v;
    if (typeof s === "string" && s.trim()) return s.trim();
  }
  return null;
}

/**
 * Verejné kontakty z odpovede registra (FinStat). Berie sa len to, čo odpoveď
 * naozaj obsahuje — nič sa nedopočítava. Bežné API FinStatu e-mail ani
 * telefón nedáva; keď ich niekedy pošle (vyšší balík), doplnia sa.
 */
export function kontaktyZRaw(raw: unknown): KontaktyZRegistra {
  const prazdny: KontaktyZRegistra = { email: null, phone: null, web: null, iban: null };
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return prazdny;
  const r = raw as Record<string, unknown>;
  const email = hodnota(r, ["Email", "EMail", "E-mail", "Mail", "EmailAddress"]);
  const phone = hodnota(r, ["Phone", "PhoneNumber", "Telephone", "Tel", "Telefon", "Mobile"]);
  const web = hodnota(r, ["Web", "Www", "WebPage", "Website", "WebUrl"]);
  const ucet = hodnota(r, ["AccountNumber", "Iban", "IBAN"]);
  const iban = ucet ? ucet.replace(/[\s-]+/g, "").toUpperCase() : null;
  return {
    email: email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null,
    phone: phone && /\d{6,}/.test(phone.replace(/[\s()/-]+/g, "")) ? phone : null,
    web,
    iban: iban && /^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(iban) ? iban : null,
  };
}
