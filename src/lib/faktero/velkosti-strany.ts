/**
 * Počet riadkov na stranu v zoznamoch — spoločné voľby pre všetky zoznamy
 * (Tony 1. 1. 2027: „15, 50, 200, všetky“; predtým 10/20/50/100).
 *
 * „Všetky“ je v adrese a v pamäti prehliadača uložené ako `VSETKY_NA_STRANU`
 * — veľké číslo, s ktorým stránkovanie počíta ako s ktoroukoľvek inou
 * veľkosťou strany. Zoznam s viac riadkami ukáže ďalšie na druhej strane:
 * zoznamy stránkované na serveri by inak pri desaťtisícoch pohybov ťahali do
 * prehliadača desiatky MB naraz. Kreslí sa postupne (`usePostupneVsetky`).
 */
export const VSETKY_NA_STRANU = 5000;

export const VELKOSTI_STRANY = [15, 50, 200, VSETKY_NA_STRANU] as const;

export const PREDVOLENA_VELKOST_STRANY = 15;

/**
 * Uložená voľba zo starších volieb → najbližšia platná. 10 a 20 → 15,
 * 100 → 50 (nie 200: naraz nakreslených 200 riadkov s odznakmi je na
 * pomalšom notebooku citeľné; kto chce viac, zvolí si 200 alebo Všetky).
 * Čokoľvek iné (prázdne, nezmysel) → `fallback`.
 */
export function platnaVelkostStrany(
  n: unknown,
  fallback: number = PREDVOLENA_VELKOST_STRANY,
): number {
  const c = typeof n === "number" ? n : Number(n);
  if ((VELKOSTI_STRANY as readonly number[]).includes(c)) return c;
  if (c === 10 || c === 20) return 15;
  if (c === 100) return 50;
  return fallback;
}
