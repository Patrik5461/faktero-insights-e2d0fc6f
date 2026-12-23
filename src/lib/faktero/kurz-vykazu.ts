/**
 * Kurz pre výkazy k DPH pri doklade v cudzej mene, ktorý nemá uložený
 * prepočet do domácej meny (audit 20. 12. 2026: prenos z Doklada nevyplnil
 * `*_eur`, výkaz potom bral 23 000 Kč ako 23 000 €).
 *
 * Pravidlá kurzu sú tie isté ako pri vystavení: SK kurz ECB zo dňa pred
 * dodaním, CZ kurz ČNB platný v deň plnenia (`kurzPreDoklad`). Kurz uložený
 * na doklade sa použije, len keď sedí s oficiálnym (± 3 %) — Doklado pri
 * neznámom kurze posielalo 1 a pri českej firme kurz v opačnom zápise
 * („USD za 1 Kč“), taký by sumu skreslil stonásobne.
 */
import { domacaMena, domacejZaJednotku, type KrajinaKurzu, type ZdrojKurzu } from "./kurzy";

export type OficialnyKurz = { kurz: number; den: string; zdroj: ZdrojKurzu } | null;

export type KurzVykazu = {
  /** Kurz v zápise banky krajiny firmy (SK „X za 1 €“, CZ „Kč za 1 X“). */
  kurz: number;
  /** Koľko domácej meny je 1 jednotka cudzej. */
  zaJednu: number;
  den: string | null;
  zdroj: ZdrojKurzu | null;
  /** `ulozeny` = kurz z dokladu sedí s oficiálnym; `oficialny` = doplnený. */
  povod: "ulozeny" | "oficialny";
};

/** Odchýlka uloženého kurzu od oficiálneho, ktorá sa ešte berie ako ten istý kurz. */
export const TOLERANCIA_KURZU = 0.03;

/** Mena dokladu je cudzia voči domácej mene firmy (SK EUR, CZ CZK)? */
export function jeCudziaMena(mena: unknown, krajina: KrajinaKurzu): boolean {
  const m = String(mena ?? "")
    .trim()
    .toUpperCase();
  return /^[A-Z]{3}$/.test(m) && m !== domacaMena(krajina);
}

/**
 * Uložený kurz, ktorý môže byť skutočný: kladné číslo a nie zástupná 1
 * (žiadna mena nemá voči euru ani korune kurz presne 1).
 */
export function ulozenyKurzMozny(kurz: unknown): boolean {
  const k = Number(kurz);
  return Number.isFinite(k) && k > 0 && k !== 1;
}

/**
 * Vyberie kurz pre výkaz. Bez oficiálneho kurzu vráti null — doklad sa vtedy
 * do výkazu nezapočíta a ukáže sa ako „bez kurzu“ (lepšie chýbajúci riadok
 * než suma v cudzej mene).
 */
export function vyberKurzVykazu(
  ulozeny: unknown,
  oficialny: OficialnyKurz,
  krajina: KrajinaKurzu,
): KurzVykazu | null {
  if (!oficialny || !(Number(oficialny.kurz) > 0)) return null;
  const country = krajina === "CZ" ? "CZ" : "SK";
  const u = Number(ulozeny);
  if (ulozenyKurzMozny(u) && Math.abs(u / Number(oficialny.kurz) - 1) <= TOLERANCIA_KURZU) {
    return { kurz: u, zaJednu: domacejZaJednotku(u, country), den: null, zdroj: null, povod: "ulozeny" };
  }
  return {
    kurz: Number(oficialny.kurz),
    zaJednu: domacejZaJednotku(oficialny.kurz, country),
    den: oficialny.den,
    zdroj: oficialny.zdroj,
    povod: "oficialny",
  };
}

const r2 = (x: number) => Math.round(x * 100) / 100;

/** Suma v domácej mene (zaokrúhlená na centy). */
export function doDomacej(suma: unknown, zaJednu: number): number {
  return r2(Number(suma ?? 0) * zaJednu);
}

/** Deň, ku ktorému sa hľadá kurz dokladu: dodanie, inak vystavenie. */
export function denKurzuDokladu(r: { delivery_date?: unknown; issue_date?: unknown }): string | null {
  const d = String(r?.delivery_date || r?.issue_date || "").slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : null;
}

/** Text výtky pre doklad, ktorému výkaz prepočet doplnil sám. */
export function textDoplnenehoKurzu(mena: string, k: KurzVykazu, krajina: KrajinaKurzu): string {
  const banka = krajina === "CZ" ? "ČNB" : "ECB";
  const kurzText = k.kurz.toLocaleString("sk-SK", { maximumFractionDigits: 6 });
  const odkial =
    k.povod === "ulozeny" ? "kurzom uloženým na doklade" : `kurzom ${banka}${k.den ? ` z ${k.den}` : ""}`;
  return `Doklad je v mene ${mena} a nemá uložený prepočet do ${domacaMena(krajina)} — do výkazu ho Faktero prepočítalo ${odkial} (${kurzText}). Skontrolujte ho a prepočet na doklade doplňte.`;
}

/** Text výtky pre doklad v cudzej mene bez kurzu — do výkazu nevošiel. */
/**
 * Prečo výkaz kurz nemá: `chyba` = kurzy sa nepodarilo načítať, `nestiahnuty`
 * = kurz k dňu nie je stiahnutý vo Fakteri (sťahuje sa na pozadí),
 * `nezverejneny` = banka kurz k tomuto dňu ešte nezverejnila.
 */
export type DovodBezKurzu = "chyba" | "nestiahnuty" | "nezverejneny" | null;

export function textBezKurzu(mena: string, krajina: KrajinaKurzu, dovod: DovodBezKurzu = null): string {
  const banka = krajina === "CZ" ? "ČNB" : "ECB";
  if (dovod === "chyba")
    return `Kurzy ${mena} sa nepodarilo načítať — doklad do výkazu nevošiel. Otvorte výkaz znova o chvíľu.`;
  const preco =
    dovod === "nestiahnuty"
      ? `kurz ${banka} k jeho dňu nie je stiahnutý vo Fakteri (sťahuje sa — otvorte výkaz znova o chvíľu)`
      : dovod === "nezverejneny"
        ? `${banka} kurz k jeho dňu ešte nezverejnila`
        : "nemá kurz";
  return `Doklad je v mene ${mena} bez kurzu — skontrolovať: ${preco}. Do výkazu nevošiel (suma v ${mena} by výkaz skreslila); doplňte kurz a prepočet do ${domacaMena(krajina)}.`;
}

const dniMedzi = (a: string, b: string) => (Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000;

/**
 * Kurz k hranici z uložených riadkov jednej meny (ECB/ČNB). Starší kurz sa
 * použije len cez víkend (piatkový) alebo cez sviatok — sviatok je dokázaný
 * tým, že po hranici už ďalší kurz v pamäti je. Hranica dnes alebo neskôr
 * bez presného kurzu = kurz ešte nie je zverejnený (nie potichu včerajší);
 * staršia hranica bez kurzu = kurz nie je stiahnutý.
 */
export function kurzZRiadkov(
  riadky: { den: string; kurz: number }[],
  hranica: string,
  dnes: string,
): { kurz: number; den: string } | { dovod: Exclude<DovodBezKurzu, "chyba" | null> } {
  let najdeny: { den: string; kurz: number } | null = null;
  let neskorsi = false;
  for (const r of riadky) {
    if (!(Number(r.kurz) > 0)) continue;
    if (r.den <= hranica) {
      if (!najdeny || r.den > najdeny.den) najdeny = r;
    } else neskorsi = true;
  }
  const bez = { dovod: hranica >= dnes ? ("nezverejneny" as const) : ("nestiahnuty" as const) };
  if (!najdeny) return bez;
  if (najdeny.den === hranica) return { kurz: Number(najdeny.kurz), den: najdeny.den };
  const medzera = dniMedzi(najdeny.den, hranica);
  const denTyzdna = new Date(`${hranica}T00:00:00Z`).getUTCDay();
  const vikend = (denTyzdna === 6 && medzera <= 1) || (denTyzdna === 0 && medzera <= 2);
  const sviatok = neskorsi && medzera <= 5;
  return vikend || sviatok ? { kurz: Number(najdeny.kurz), den: najdeny.den } : bez;
}
