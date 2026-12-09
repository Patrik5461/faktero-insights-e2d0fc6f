/**
 * Komu je bankový účet zverejnený v zozname Finančnej správy (ds_dph_iban,
 * § 52 ods. 16 DP) — kontrola pri účtoch vlastnej firmy.
 *
 * Prípad, pre ktorý to vzniklo: česká firma mala v účtoch slovenský IBAN,
 * ktorý FS eviduje pri inom DIČ. Odberatelia by platili na účet cudzieho
 * subjektu (alebo je číslo preklepnuté), takže pred uložením treba varovať.
 *
 * Porovnáva sa podľa DIČ (10 číslic, aj z IČ DPH SK…) a pri slovenskej firme
 * aj podľa IČO. Zahraničná firma registrovaná v SK má DIČ 41xxxxxxxx a IČ DPH
 * SK41… — ak ich má vo Fakteri vyplnené, zhoda sa nájde. Zahraničné IČO sa
 * s IČO v zozname neporovnáva: české IČO môže náhodou patriť slovenskej firme.
 *
 * Čisté funkcie, aby sa dali skúšať.
 */
import { icoNa8, normalizujIban } from "./fs-zoznamy";
import { lenCislice, upravIcDph } from "./platitel-dph";

/** Riadok zo zoznamu ds_dph_iban pre jeden IBAN. */
export type ZaznamUctuFs = { ico: string | null; dic: string | null };

export type FirmaNaPorovnanie = {
  country?: string | null;
  ico?: string | null;
  dic?: string | null;
  ic_dph?: string | null;
};

export type StavUctuVoFs =
  /** Zverejnený pri tejto firme. */
  | { stav: "firma" }
  /** Zverejnený, ale pri inom DIČ/IČO. */
  | { stav: "iny"; dic: string | null; ico: string | null }
  /** V zozname nie je vôbec. */
  | { stav: "nezverejneny" };

/** DIČ (10 číslic) a IČO firmy, podľa ktorých sa hľadá zhoda v zozname FS. */
export function identifikatoryFirmy(f: FirmaNaPorovnanie): { dic: Set<string>; ico: string | null } {
  const dic = new Set<string>();
  const ds = String(f.dic ?? "")
    .trim()
    .toUpperCase();
  const d = lenCislice(ds);
  // „CZ12345678“ v poli DIČ slovenské DIČ nie je; „SK2020…“ áno.
  if (d.length === 10 && !/^(?!SK)[A-Z]{2}/.test(ds)) dic.add(d);
  const ic = upravIcDph(f.ic_dph);
  if (/^SK\d{10}$/.test(ic)) dic.add(ic.slice(2));
  const krajina = String(f.country ?? "SK").toUpperCase() || "SK";
  const ico = krajina === "SK" ? icoNa8(f.ico) : null;
  return { dic, ico };
}

/** Stav jedného účtu podľa riadkov zoznamu, ktoré k jeho IBAN-u patria. */
export function vlastnikUctuFs(
  firma: FirmaNaPorovnanie,
  zaznamy: ZaznamUctuFs[] | null | undefined,
): StavUctuVoFs {
  const riadky = (zaznamy ?? []).filter((z) => z && (z.dic || z.ico));
  if (!riadky.length) return { stav: "nezverejneny" };
  const { dic, ico } = identifikatoryFirmy(firma);
  const nasa = riadky.some((z) => (z.dic && dic.has(z.dic)) || (ico && z.ico && z.ico === ico));
  if (nasa) return { stav: "firma" };
  const prvy = riadky.find((z) => z.dic) ?? riadky[0];
  return { stav: "iny", dic: prvy.dic ?? null, ico: prvy.ico ?? null };
}

/** Riadky zoznamu zoskupené podľa IBAN → stav každého účtu. */
export function stavyUctovFs(
  firma: FirmaNaPorovnanie,
  ibany: (string | null | undefined)[],
  riadky: (ZaznamUctuFs & { kluc: string | null })[],
): Record<string, StavUctuVoFs> {
  const podlaIbanu = new Map<string, ZaznamUctuFs[]>();
  for (const r of riadky) {
    const k = normalizujIban(r.kluc);
    if (!k) continue;
    podlaIbanu.set(k, [...(podlaIbanu.get(k) ?? []), { ico: r.ico, dic: r.dic }]);
  }
  const out: Record<string, StavUctuVoFs> = {};
  for (const i of ibany) {
    const k = normalizujIban(i);
    if (k) out[k] = vlastnikUctuFs(firma, podlaIbanu.get(k));
  }
  return out;
}

/** Pre zobrazenie: „DIČ 4120892512“ alebo „IČO 12345678“. */
export function popisVlastnika(s: { dic: string | null; ico: string | null }): string {
  if (s.dic) return `DIČ ${s.dic}`;
  if (s.ico) return `IČO ${s.ico}`;
  return "?";
}
