/**
 * Poradové číslo bločku z Finančnej správy podľa UID eKasa („O-…“).
 *
 * Finančná správa (`opd/receipt/find`) vydá pod UID celý doklad a jeho
 * `receiptNumber` je „Poradové číslo dokladu“ z papiera. Používa ho prenos
 * z Doklada (Doklado poradové číslo nedáva, len `receiptUID`) aj skript na
 * opravu starých bločkov.
 *
 * Zámerne bez importov cez `@/…` (a teda bez `ekasa-decoder.server`): prenos
 * z Doklada beží cez `npx jiti` mimo Vite a alias `@` tam nefunguje. Hlavičky
 * sú tie isté ako v `najdiDokladVEkase` — bez nich ochrana vráti „Request
 * Rejected“ namiesto JSON.
 */
import { cisloBlocku } from "./cislo-blocku";

const FS_API = "https://ekasa.financnasprava.sk/mdu/api/v1/opd/receipt/find";
const UID = /\bO-[0-9A-F]{16,}\b/i;

export async function poradoveCisloZFs(
  qrRaw: string | null | undefined,
): Promise<{ ok: true; cislo: string | null } | { ok: false; dovod: string }> {
  const uid = String(qrRaw ?? "").match(UID)?.[0];
  if (!uid) return { ok: false, dovod: "v QR nie je UID eKasa" };
  const controller = new AbortController();
  const casovac = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(FS_API, {
      method: "POST",
      headers: {
        "Content-Type": "application/json;charset=utf-8",
        Accept: "application/json, text/plain, */*",
        Origin: "https://opd.financnasprava.sk",
        Referer: "https://opd.financnasprava.sk/",
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36",
      },
      body: JSON.stringify({ receiptId: uid }),
      signal: controller.signal,
    });
    if (!res.ok) return { ok: false, dovod: `Finančná správa odpovedala ${res.status}` };
    const json: any = await res.json().catch(() => null);
    if (!json) return { ok: false, dovod: "Finančná správa vrátila neplatnú odpoveď" };
    if (!json.receipt) return { ok: false, dovod: String(json.notification ?? "doklad sa nenašiel") };
    const cislo = json.receipt.receiptNumber;
    return { ok: true, cislo: cisloBlocku(cislo == null ? null : String(cislo)) };
  } catch (e) {
    return { ok: false, dovod: (e as Error).name === "AbortError" ? "Finančná správa neodpovedala" : String(e) };
  } finally {
    clearTimeout(casovac);
  }
}
