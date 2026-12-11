/**
 * Overenie bločku vo Finančnej správe (eKasa, `opd/receipt/find`) — čisté
 * funkcie bez siete a databázy, aby sa dali skúšať.
 *
 * Bloček s identifikátorom eKasa (UID „O-…“ v `qr_raw`) sa porovná s tým, čo
 * je pod UID zaevidované vo FS: suma, DPH, dátum a IČO predajcu. Overenie nič
 * v doklade nemení — výsledok je v samostatnej tabuľke `expense_fs_overenie`
 * (stĺpce priamo na bločku by posunuli `updated_at`, podľa ktorého konektor
 * Pohody a história poznajú zmenu dokladu).
 *
 * Stav sa v rozhraní počíta naživo z uloženého snímku FS (`fs`) a aktuálnych
 * hodnôt bločku: kto bloček podľa FS opraví, uvidí zelený štítok hneď, bez
 * ďalšieho dotazu na FS.
 */
import type { FilterDef } from "@/components/faktero/DocumentListToolbar";
import type { EkasaDecoded } from "./ekasa";

/** UID eKasa — rovnaký výraz ako v `cislo-blocku-fs.server.ts`. */
const UID = /\bO-[0-9A-F]{16,}\b/i;

export function uidZQr(qrRaw: string | null | undefined): string | null {
  const m = String(qrRaw ?? "").match(UID);
  return m ? m[0].toUpperCase() : null;
}

/** Uložený stav v databáze. */
export type StavUlozeny = "overene" | "nesedi" | "nenajdene" | "chyba";
/** Stav na zobrazenie (pridáva bloček bez UID a ešte neoverený). */
export type StavOverenia = StavUlozeny | "neoverene" | "bez_uid";

/** Údaje z FS, s ktorými sa bloček porovnáva. */
export type UdajeFs = {
  suma?: number | null;
  dph?: number | null;
  datum?: string | null;
  ico?: string | null;
};

export type PoleOverenia = "suma" | "dph" | "datum" | "ico";
export type Rozdiel = { pole: PoleOverenia; doklad: string | number | null; fs: string | number | null };

/** Riadok tabuľky `expense_fs_overenie` (toľko, koľko potrebuje rozhranie). */
export type VysledokOverenia = {
  expense_id: string;
  uid: string;
  stav: StavUlozeny;
  overene_at: string;
  rozdiel?: Rozdiel[] | null;
  fs?: UdajeFs | null;
  dovod?: string | null;
};

/** Bloček — len polia, ktoré sa porovnávajú. */
export type BlocekNaOverenie = {
  qr_raw?: string | null;
  total_amount?: number | string | null;
  vat_amount?: number | string | null;
  issue_date?: string | null;
  supplier_ico?: string | null;
};

const cislo = (v: unknown): number | null => {
  if (v == null || v === "") return null;
  const n = typeof v === "number" ? v : Number(String(v).replace(",", "."));
  return Number.isFinite(n) ? n : null;
};

/** IČO len číslice, slovenské IČO má 8 miest (vedúce nuly sa niekde strácajú). */
export function normalizujIco(v: unknown): string | null {
  const c = String(v ?? "").replace(/\D/g, "");
  if (!c) return null;
  return c.length < 8 ? c.padStart(8, "0") : c;
}

/** Tolerancia pre sumy — haliere zo zaokrúhlenia sa za rozdiel nepovažujú. */
const TOLERANCIA = 0.011;

/**
 * Porovná bloček s údajmi z FS. Pole, ktoré bloček nemá vyplnené (alebo ho
 * nevydala FS), sa nekontroluje — nie je čo s čím porovnať.
 * DPH: chýbajúca DPH vo FS = 0 (doklad bez DPH, napríklad od neplatiteľa).
 */
export function porovnajSFs(b: BlocekNaOverenie, fs: UdajeFs): Rozdiel[] {
  const out: Rozdiel[] = [];

  const suma = cislo(b.total_amount);
  const fsSuma = cislo(fs.suma);
  if (suma != null && fsSuma != null && Math.abs(suma - fsSuma) > TOLERANCIA)
    out.push({ pole: "suma", doklad: suma, fs: fsSuma });

  const dph = cislo(b.vat_amount);
  const fsDph = cislo(fs.dph) ?? (fsSuma != null ? 0 : null);
  if (dph != null && fsDph != null && Math.abs(dph - fsDph) > TOLERANCIA)
    out.push({ pole: "dph", doklad: dph, fs: fsDph });

  const datum = b.issue_date ? String(b.issue_date).slice(0, 10) : null;
  const fsDatum = fs.datum ? String(fs.datum).slice(0, 10) : null;
  if (datum && fsDatum && datum !== fsDatum) out.push({ pole: "datum", doklad: datum, fs: fsDatum });

  const ico = normalizujIco(b.supplier_ico);
  const fsIco = normalizujIco(fs.ico);
  if (ico && fsIco && ico !== fsIco) out.push({ pole: "ico", doklad: ico, fs: fsIco });

  return out;
}

/** Stav na uloženie po úspešnej odpovedi FS. */
export function stavZPorovnania(rozdiely: Rozdiel[]): StavUlozeny {
  return rozdiely.length ? "nesedi" : "overene";
}

/**
 * Stav bločku na zobrazenie: z aktuálnych údajov bločku a uloženého výsledku.
 * Výsledok k inému UID (QR sa zmenil) neplatí.
 */
export function stavOverenia(
  b: BlocekNaOverenie,
  v: VysledokOverenia | null | undefined,
): { stav: StavOverenia; rozdiely: Rozdiel[] } {
  const uid = uidZQr(b.qr_raw);
  if (!uid) return { stav: "bez_uid", rozdiely: [] };
  if (!v || String(v.uid).toUpperCase() !== uid) return { stav: "neoverene", rozdiely: [] };
  if (v.stav === "chyba") return { stav: "neoverene", rozdiely: [] };
  if (v.stav === "nenajdene") return { stav: "nenajdene", rozdiely: [] };
  if (v.fs) {
    const rozdiely = porovnajSFs(b, v.fs);
    return { stav: stavZPorovnania(rozdiely), rozdiely };
  }
  return { stav: v.stav, rozdiely: Array.isArray(v.rozdiel) ? v.rozdiel : [] };
}

/** Skupina pre filter v zozname bločkov. */
export type FilterOverenia = "overene" | "nesedi" | "neoverene";

export function skupinaFiltra(stav: StavOverenia): FilterOverenia {
  if (stav === "overene") return "overene";
  if (stav === "nesedi" || stav === "nenajdene") return "nesedi";
  return "neoverene";
}

/** Filter v lište zoznamu bločkov (kľúč v adrese `?f[fsOverenie]=…`). */
export function filterOvereniaFs(key = "fsOverenie"): FilterDef {
  return {
    key,
    label: "Overenie vo FS",
    type: "select",
    options: [
      { value: "overene", label: "Overené" },
      { value: "nesedi", label: "Nesedí" },
      { value: "neoverene", label: "Neoverené" },
    ],
  };
}

/** Názov poľa v texte rozdielu. */
export const NAZOV_POLA: Record<PoleOverenia, string> = {
  suma: "Suma",
  dph: "DPH",
  datum: "Dátum",
  ico: "IČO predajcu",
};

/* ---------------- odpoveď Finančnej správy ---------------- */

/** Výsledok jedného dotazu na FS. */
export type OdpovedFs =
  /** `doklad` = celý doklad z FS (dooverenie bločku uloženého bez FS); `fs` = údaje na porovnanie. */
  | { druh: "najdeny"; fs: UdajeFs; doklad?: EkasaDecoded }
  | { druh: "nenajdeny"; dovod: string }
  /** FS obmedzila dotazy (HTTP 739 / errorCode -39) — prestať a pokračovať nabudúce. */
  | { druh: "limit" }
  | { druh: "chyba"; dovod: string };

/**
 * Rozlíši odpoveď FS. `mapuj` prevedie `receipt` na naše údaje
 * (`mapujFsDoklad` z `ekasa.ts`), tu sa len rozhoduje.
 *
 * Pri náraze FS odpovedá HTTP 739 a telom
 * `{"returnValue":-1,"errorCode":"-39","errorDescription":"Overovanie dokladu je pre Vás momentálne zablokované…"}`.
 */
export function vyhodnotOdpovedFs(
  status: number,
  json: any,
  mapuj: (receipt: any) => UdajeFs,
): OdpovedFs {
  if (status === 739 || String(json?.errorCode ?? "") === "-39" || status === 429) return { druh: "limit" };
  if (status < 200 || status >= 300) return { druh: "chyba", dovod: `Finančná správa odpovedala ${status}` };
  if (!json || typeof json !== "object") return { druh: "chyba", dovod: "Finančná správa vrátila neplatnú odpoveď" };
  if (json.receipt) {
    const d = mapuj(json.receipt);
    return {
      druh: "najdeny",
      fs: {
        suma: d.suma ?? null,
        dph: d.dph ?? null,
        datum: d.datum ?? null,
        ico: d.ico ?? null,
      },
    };
  }
  if (json.errorCode != null && String(json.errorCode) !== "0")
    return { druh: "chyba", dovod: String(json.errorDescription ?? `chyba ${json.errorCode}`) };
  return { druh: "nenajdeny", dovod: String(json.notification ?? "Doklad sa vo Finančnej správe nenašiel") };
}

/* ---------------- dávka ---------------- */

export type PolozkaDavky = { id: string; company_id: string; uid: string };

/**
 * Overí dávku bločkov jeden po druhom s pauzou. Pri obmedzení zo strany FS
 * (739) okamžite prestane — zvyšok ostane neoverený a vezme ho ďalší beh.
 */
export async function overDavku(
  polozky: PolozkaDavky[],
  zavislosti: {
    dotaz: (uid: string) => Promise<OdpovedFs>;
    uloz: (p: PolozkaDavky, o: Exclude<OdpovedFs, { druh: "limit" }>) => Promise<void>;
    pauza: (ms: number) => Promise<void>;
    pauzaMs?: number;
  },
): Promise<{ overenych: number; limit: boolean; zvysok: number }> {
  let overenych = 0;
  for (let i = 0; i < polozky.length; i++) {
    const p = polozky[i]!;
    if (i > 0) await zavislosti.pauza(zavislosti.pauzaMs ?? 3000);
    const o = await zavislosti.dotaz(p.uid);
    if (o.druh === "limit") return { overenych, limit: true, zvysok: polozky.length - i };
    await zavislosti.uloz(p, o);
    overenych++;
  }
  return { overenych, limit: false, zvysok: 0 };
}

/** Riadok na uloženie do `expense_fs_overenie`. */
export function riadokVysledku(
  p: PolozkaDavky,
  o: Exclude<OdpovedFs, { druh: "limit" }>,
  b: BlocekNaOverenie | null,
  predosly: { uid: string; pokusy: number } | null,
  teraz = new Date(),
) {
  const pokusy = predosly && predosly.uid === p.uid ? (predosly.pokusy ?? 0) + 1 : 1;
  const zaklad = {
    expense_id: p.id,
    company_id: p.company_id,
    uid: p.uid,
    overene_at: teraz.toISOString(),
    pokusy,
  };
  if (o.druh === "najdeny") {
    const rozdiel = b ? porovnajSFs(b, o.fs) : [];
    return { ...zaklad, stav: stavZPorovnania(rozdiel), rozdiel, fs: o.fs, dovod: null };
  }
  if (o.druh === "nenajdeny")
    return { ...zaklad, stav: "nenajdene" as const, rozdiel: null, fs: null, dovod: o.dovod.slice(0, 500) };
  return { ...zaklad, stav: "chyba" as const, rozdiel: null, fs: null, dovod: o.dovod.slice(0, 500) };
}
