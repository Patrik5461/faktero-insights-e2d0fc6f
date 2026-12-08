/* Spoločné pomôcky pre XML Sociálnej poisťovne (UTF-8, dátumy DD.MM.RRRR, sumy s bodkou). */

export function esc(s: unknown): string {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/** RRRR-MM-DD → DD.MM.RRRR (prázdne ostane prázdne). */
export function datumSp(iso: string | null | undefined): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso ?? ""));
  return m ? `${m[3]}.${m[2]}.${m[1]}` : "";
}

/** DD.MM.RRRR → RRRR-MM-DD. */
export function datumIso(sp: string | null | undefined): string {
  const m = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(String(sp ?? "").trim());
  return m ? `${m[3]}-${m[2]}-${m[1]}` : "";
}

/** Suma na dve desatinné miesta s bodkou. */
export function suma(n: number | null | undefined): string {
  return (Math.round((Number(n) || 0) * 100) / 100).toFixed(2);
}

/** Rodné číslo bez lomky a medzier. */
export function cisteRc(rc: string | null | undefined): string {
  return String(rc ?? "").replace(/[\s/]/g, "");
}

/** Obdobie RRRR-MM → MMRRRR (formát výkazov). */
export function obdobieMmRrrr(obdobie: string): string {
  const m = /^(\d{4})-?(\d{2})$/.exec(String(obdobie).trim());
  if (!m) throw new Error(`Neplatné obdobie ${obdobie} (očakáva sa RRRR-MM).`);
  return `${m[2]}${m[1]}`;
}

/** Elementy s textom — prázdne/undefined sa vynechajú (voliteľné prvky). */
export function el(nazov: string, hodnota: unknown, odsadenie = ""): string {
  if (hodnota === undefined || hodnota === null || hodnota === "") return "";
  return `${odsadenie}<${nazov}>${esc(hodnota)}</${nazov}>\n`;
}

/** Atribúty — prázdne/undefined sa vynechajú. */
export function atr(o: Record<string, unknown>): string {
  return Object.entries(o)
    .filter(([, v]) => v !== undefined && v !== null && v !== "")
    .map(([k, v]) => ` ${k}="${esc(v)}"`)
    .join("");
}

/** Rozdelí „Hlavná 12/A“ na ulicu a orientačné číslo (posledné slovo s číslicou). */
export function rozdelUlicu(ulica: string | null | undefined): { ulica: string; cislo: string } {
  const t = String(ulica ?? "").trim().replace(/\s+/g, " ");
  const m = /^(.*?)[\s,]+(\d[0-9a-zA-Z/ -]{0,9})$/.exec(t);
  if (!m) return { ulica: t, cislo: "" };
  return { ulica: m[1]!.trim(), cislo: m[2]!.trim() };
}

/** Kontrolný súčet obsahu na idempotenciu odoslania (Web Crypto — beží v prehliadači aj na serveri). */
export async function sha256Hex(text: string): Promise<string> {
  const data = new TextEncoder().encode(text);
  const h = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(h))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}
