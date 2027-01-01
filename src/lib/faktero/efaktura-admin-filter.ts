/*
  Hľadanie a filtre na stránke Admin → eFaktúra. Čisté funkcie bez DB —
  riadky načíta `adminEfakturaPrehladFn` (len platform admin) a tu sa len
  preosejú. Dát je málo (desiatky firiem, server berie najviac 300/100 riadkov
  na tabuľku), preto sa filtruje v prehliadači; stav filtra je v adrese (`q`, `f`).
*/
import type {
  OdmietnutaFsAdmin,
  OdosielanieAdmin,
  WebhookAdmin,
  ZiadostFsAdmin,
} from "./efaktura-admin.functions";

/**
 * Koľko riadkov server na tabuľku najviac pošle (najnovšie). Keď ich príde
 * toľko, staršie záznamy hľadanie v prehliadači nevidí — stránka to povie.
 */
export const STROP_EFAKTURY = {
  ziadosti: 300,
  odosielanie: 300,
  odmietnute: 100,
  webhooky: 300,
} as const;

export type SekciaEfaktury = "ziadosti" | "odosielanie" | "odmietnute" | "webhooky";

export const SEKCIE_EFAKTURY: ReadonlyArray<{ value: SekciaEfaktury; label: string }> = [
  { value: "ziadosti", label: "Žiadosti z Portálu FS" },
  { value: "odosielanie", label: "Len odosielanie" },
  { value: "odmietnute", label: "Odmietnuté žiadosti" },
  { value: "webhooky", label: "Webhooky ePoštáka" },
];

export type FilterEfaktury = {
  q: string;
  /** Prázdne = všetky sekcie. */
  sekcia: string;
  /** Stav žiadosti z FS (`efaktura_pds_ziadosti.stav`). */
  stav: string;
  /** `ano` = žiadosť je priradená k firme vo Fakteri, `nie` = nie je. */
  priradenie: string;
  /** `aktivny` / `chyba` — stav odberu webhookov. */
  webhook: string;
  /** YYYY-MM-DD, vrátane. */
  od: string;
  do: string;
};

/** Malé písmená bez diakritiky. */
function norm(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

/** Dopyt, ktorý môže byť UUID alebo jeho začiatok (aspoň 8 hex znakov). */
const UUID_ZACIATOK = /^[0-9a-f]{8}(-?[0-9a-f]{0,4}){0,6}$/;

/**
 * Zhoda hľadaného textu s ktorýmkoľvek poľom. Porovnáva sa bez diakritiky a
 * veľkosti písmen; navyše aj bez medzier, aby „SK 2020 123 456“ našlo DIČ
 * „SK2020123456“ a „0245:2020…“ Peppol ID.
 *
 * `idcka` (UUID) sa neporovnávajú ako podreťazec — „12“ by inak našlo takmer
 * všetko. Zhodujú sa len s dopytom, ktorý vyzerá ako UUID alebo jeho začiatok
 * (≥ 8 hex znakov), a to od začiatku.
 */
export function zhodaHladania(
  q: string,
  polia: ReadonlyArray<string | null | undefined>,
  idcka: ReadonlyArray<string | null | undefined> = [],
): boolean {
  const dotaz = norm(q.trim());
  if (!dotaz) return true;
  const text = norm(polia.filter(Boolean).join(" \u0001 "));
  if (text.includes(dotaz)) return true;
  const bezMedzier = dotaz.replace(/\s+/g, "");
  if (bezMedzier.length > 0 && text.replace(/\s+/g, "").includes(bezMedzier)) return true;
  if (!UUID_ZACIATOK.test(bezMedzier)) return false;
  return idcka.some((id) => Boolean(id) && id!.toLowerCase().startsWith(bezMedzier));
}

/** Dátum (YYYY-MM-DD) okamihu v slovenskom čase. */
export function denVBratislave(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString("sv-SE", { timeZone: "Europe/Bratislava" });
}

function vObdobi(iso: string | null | undefined, od: string, doDna: string): boolean {
  if (!od && !doDna) return true;
  const den = denVBratislave(iso);
  if (!den) return false;
  if (od && den < od) return false;
  if (doDna && den > doDna) return false;
  return true;
}

/** Neznáma hodnota sekcie z adresy = všetky sekcie. */
export const sekciaViditelna = (f: FilterEfaktury, s: SekciaEfaktury) =>
  !SEKCIE_EFAKTURY.some((x) => x.value === f.sekcia) || f.sekcia === s;

/** Je zapnuté čokoľvek, čo zužuje riadky (okrem výberu sekcie)? */
export const filtrujeSa = (f: FilterEfaktury) =>
  Boolean(f.q.trim() || f.stav || f.priradenie || f.webhook || f.od || f.do);

/**
 * Zužuje zapnutý filter práve túto tabuľku? Stav žiadosti a priradenie platia
 * len pre žiadosti z FS, stav webhooku len pre webhooky.
 */
export function zuzujeSekciu(f: FilterEfaktury, s: SekciaEfaktury): boolean {
  if (f.q.trim() || f.od || f.do) return true;
  if (s === "ziadosti") return Boolean(f.stav || f.priradenie);
  if (s === "webhooky") return Boolean(f.webhook);
  return false;
}

export function filtrujZiadosti(
  riadky: ZiadostFsAdmin[],
  f: FilterEfaktury,
  stavText: (stav: string) => string = (s) => s,
): ZiadostFsAdmin[] {
  return riadky.filter(
    (z) =>
      (!f.stav || z.stav === f.stav) &&
      (f.priradenie !== "ano" || Boolean(z.company_id)) &&
      (f.priradenie !== "nie" || !z.company_id) &&
      vObdobi(z.prijate_at, f.od, f.do) &&
      zhodaHladania(
        f.q,
        [
          z.nazov,
          z.firma,
          z.ico,
          z.dic,
          z.email,
          z.telefon,
          z.peppol_id,
          z.cudzi_poskytovatel,
          z.chyba,
          stavText(z.stav),
        ],
        [z.id, z.company_id],
      ),
  );
}

/** Stav žiadosti a priradenie sa týkajú len žiadostí z FS — tu ich netreba. */
export function filtrujOdosielanie(
  riadky: OdosielanieAdmin[],
  f: FilterEfaktury,
): OdosielanieAdmin[] {
  return riadky.filter(
    (o) =>
      vObdobi(o.vytvorene_at, f.od, f.do) &&
      zhodaHladania(
        f.q,
        [
          o.firma,
          o.ico,
          o.dic,
          o.contact_email,
          o.prijem_poskytovatel,
          o.epostak_firm_id,
          o.client_message_sk,
          o.chyba,
        ],
        [o.company_id, o.pds_ziadost_id],
      ),
  );
}

export function filtrujOdmietnute(
  riadky: OdmietnutaFsAdmin[],
  f: FilterEfaktury,
  dovodText: (dovod: string) => string = (d) => d,
): OdmietnutaFsAdmin[] {
  return riadky.filter(
    (o) =>
      vObdobi(o.prijate_at, f.od, f.do) &&
      zhodaHladania(
        f.q,
        [
          ...o.firmy.flatMap((x) => [x.nazov, x.dic, x.email, x.telefon]),
          o.ip,
          o.chyba,
          dovodText(o.dovod),
        ],
        [o.id],
      ),
  );
}

/** Obdobie pri webhookoch = posledná udalosť (ak ešte žiadna, vznik odberu). */
export function filtrujWebhooky(riadky: WebhookAdmin[], f: FilterEfaktury): WebhookAdmin[] {
  return riadky.filter(
    (w) =>
      (!f.webhook || (f.webhook === "aktivny" ? w.stav === "aktivny" : w.stav !== "aktivny")) &&
      vObdobi(w.posledna_udalost_at ?? w.vytvorene_at, f.od, f.do) &&
      zhodaHladania(
        f.q,
        [w.firma, w.ico, w.dic, w.epostak_firm_id, w.webhook_id, w.chyba],
        [w.company_id],
      ),
  );
}
