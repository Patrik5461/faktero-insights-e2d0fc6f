/**
 * Kam s plávajúcim tlačidlom AI, aby nič neprekrývalo. Na širokej obrazovke
 * platí to isté (zdvih nad lepiacu lištu, rezerva na spodku `main`), len
 * s rozmermi `DESKTOP` a bez rezervy vpravo a bez skrývania pri písaní.
 *
 * Tlačidlo je na telefóne úzka záložka prilepená k pravému okraju (`SIRKA` × `VYSKA`,
 * `ODSTUP` od spodku). Na okraj stránky (16 px) a vnútorný okraj karty sa spoliehať
 * nedá — karty zoznamov majú `p-3` (12 px) + rámček, takže suma, „Vymazať“ či ikona
 * koša končia na 361 px a záložka (od 358 px) ich kryla. Preto `main` dostane na
 * telefóne vpravo rezervu `REZERVA_VPRAVO` (CSS premenná `--ai-rezerva-vpravo`,
 * `html[data-ai-tlacidlo]` v styles.css): obsah stránky končí pred záložkou, nech
 * má karta akýkoľvek vnútorný okraj, a pri rolovaní pod ňu nič nezapadne. Obsah stránky
 * pod neho nikdy nezapadne natrvalo — `main` má na telefóne rezervu na spodku
 * (`html[data-ai-tlacidlo]` v styles.css), takže posledné tlačidlo stránky sa
 * dá vždy odrolovať nad neho. Čo sa odrolovať nedá, sú pevné (`fixed`) alebo
 * prilepené (`sticky`) lišty pri spodku obrazovky — pätička s Uložiť/Zaúčtovať,
 * súčtová lista výberu… Nad takú lištu sa tlačidlo zdvihne.
 */
export const SIRKA = 32;
export const VYSKA = 44;
/** Odstup od spodku obrazovky. Od pravého okraja nie je žiadny. */
export const ODSTUP = 16;
/** Medzera medzi lištou a zdvihnutým tlačidlom. */
export const MEDZERA = 8;
/** Bočný okraj stránok na telefóne (`PageBody` px-4). */
export const OKRAJ_STRANKY = 16;
/** Voľné miesto medzi obsahom stránky a záložkou. */
export const MEDZERA_VPRAVO = 4;
/**
 * Pravý vnútorný okraj `main` na telefóne: spolu s okrajom stránky obsah
 * (aj rámček karty) skončí `MEDZERA_VPRAVO` pred záložkou.
 */
export const REZERVA_VPRAVO = SIRKA + MEDZERA_VPRAVO - OKRAJ_STRANKY;

/** Pravý okraj obsahu stránky (rámček karty) pri šírke okna `sirka`. */
export function pravyOkrajObsahu(sirka: number, okrajStranky = OKRAJ_STRANKY): number {
  return sirka - REZERVA_VPRAVO - okrajStranky;
}

export type Prekazka = { top: number; bottom: number; left: number; right: number };

/** Rozmery a odstupy tlačidla v px: od spodku (`odstup`) a od pravého okraja (`vpravo`). */
export type RozmeryTlacidla = { sirka: number; vyska: number; odstup: number; vpravo: number };

/** Telefón: úzka záložka pri pravom okraji. */
export const TELEFON: RozmeryTlacidla = { sirka: SIRKA, vyska: VYSKA, odstup: ODSTUP, vpravo: 0 };

/**
 * Široká obrazovka: okrúhla ikona 40 px, 24 px od spodku a pravého okraja
 * (`h-10 w-10`, `sm:bottom-6 sm:right-6` vo FloatingAIButton). Predtým bolo
 * 69 × 46 px s nápisom „AI“ a dotýkalo sa „Vystaviť faktúru“ na lepiacej lište.
 */
export const DESKTOP: RozmeryTlacidla = { sirka: 40, vyska: 40, odstup: 24, vpravo: 24 };

/**
 * O koľko pixelov zdvihnúť tlačidlo (0 = ostáva dole), keď sa jeho pôvodné
 * miesto kryje s pevnými/prilepenými lištami `prekazky` (súradnice okna).
 * Berú sa len lišty v spodnej polovici obrazovky — hornú hlavičku nie.
 * Výsledok je obmedzený tak, aby tlačidlo ostalo na obrazovke.
 */
export function zdvihTlacidla(
  prekazky: Prekazka[],
  okno: { sirka: number; vyska: number },
  rozmery: RozmeryTlacidla = TELEFON,
): number {
  const { sirka, vyska, odstup, vpravo } = rozmery;
  const tlacidlo = {
    left: okno.sirka - vpravo - sirka,
    right: okno.sirka - vpravo,
    top: okno.vyska - odstup - vyska,
    bottom: okno.vyska - odstup,
  };
  let najvyssie = Infinity;
  for (const p of prekazky) {
    if (p.top < okno.vyska / 2) continue;
    const x = Math.min(p.right, tlacidlo.right) - Math.max(p.left, tlacidlo.left);
    const y = Math.min(p.bottom, tlacidlo.bottom) - Math.max(p.top, tlacidlo.top);
    if (x > 0 && y > 0) najvyssie = Math.min(najvyssie, p.top);
  }
  if (najvyssie === Infinity) return 0;
  const zdvih = tlacidlo.bottom - najvyssie + MEDZERA;
  return Math.max(0, Math.min(zdvih, okno.vyska - vyska - 2 * odstup - 56));
}

/** Je fokus v poli, nad ktorým sa na telefóne otvára klávesnica? */
export function pisaciePole(el: Element | null): boolean {
  if (!el) return false;
  const tag = el.tagName;
  if (tag === "TEXTAREA" || tag === "SELECT") return true;
  if ((el as HTMLElement).isContentEditable) return true;
  if (tag !== "INPUT") return false;
  const typ = (el as HTMLInputElement).type;
  return ![
    "checkbox",
    "radio",
    "button",
    "submit",
    "reset",
    "file",
    "range",
    "color",
    "image",
  ].includes(typ);
}
