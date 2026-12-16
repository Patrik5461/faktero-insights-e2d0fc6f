/**
 * Číslo dokladu bločku = **poradové číslo dokladu** vytlačené na bločku
 * („Poradové číslo dokladu/účtu: 1237“, „Č. dokladu“, „Doklad č.“).
 *
 * Identifikátory pokladnice eKasa číslom dokladu nie sú (Timotea 8. 12.):
 *  - unikátny identifikátor dokladu (UID) `O-AF01…` — 32 znakov za „O-“,
 *  - overovací kód podnikateľa (OKP) — päť osemznakových skupín,
 *  - kód pokladnice (ORP/DKP) — 17 číslic.
 * Import z Doklada dával do čísla `receiptUID`, keď poradové číslo nemal; do
 * Pohody tak išlo „O-…“ namiesto 1237. UID ostáva len v `qr_raw` (podľa neho
 * sa bloček overuje vo Finančnej správe a hľadajú duplicity).
 */

/** Unikátny identifikátor dokladu eKasa (`O-` + hex, bežne 32 znakov). */
const UID_EKASA = /^O-[0-9A-F]{16,}$/i;
/** OKP — päť osemznakových hex skupín oddelených pomlčkou. */
const OKP = /^[0-9A-F]{8}(?:-[0-9A-F]{8}){4}$/i;
/** Kód pokladnice eKasa — 17 číslic. */
const KOD_POKLADNICE = /^\d{17}$/;

/** Je hodnota identifikátor z pokladnice (UID, OKP, kód pokladnice), nie poradové číslo? */
export function jeIdentifikatorKasy(hodnota: unknown): boolean {
  const t = String(hodnota ?? "").replace(/\s+/g, "").trim();
  if (!t) return false;
  return UID_EKASA.test(t) || OKP.test(t) || KOD_POKLADNICE.test(t);
}

/**
 * Prvé použiteľné číslo dokladu z kandidátov (v poradí dôvery) — prázdne
 * hodnoty a identifikátory pokladnice sa preskočia. Nič použiteľné = `null`.
 */
export function cisloBlocku(...kandidati: unknown[]): string | null {
  for (const k of kandidati) {
    if (k == null) continue;
    const t = String(k).trim();
    if (!t || jeIdentifikatorKasy(t)) continue;
    return t;
  }
  return null;
}

/** Hláška pri ručne zadanom identifikátore z pokladnice. */
export const HLASKA_ID_KASY =
  "Identifikátor z pokladnice eKasa nie je číslo dokladu — zadajte poradové číslo dokladu z bločku.";

/**
 * Kontrola ručne zadaného čísla bločku. Prázdne číslo je dovolené (bloček
 * číslo mať nemusí), ľubovoľný text tiež — odmietne sa len identifikátor kasy.
 */
export function chybaCislaBlocku(hodnota: unknown): string | null {
  return jeIdentifikatorKasy(hodnota) ? HLASKA_ID_KASY : null;
}

/** Čo je číslo dokladu bločku — pokyn pre AI bez úvodu (pole sa volá v každom čítaní inak). */
export const POKYN_CISLA_BLOCKU_TELO =
  // Jarmila 16. 12. 2026: jednotne číslo z eKasy — rovnaké, aké dáva QR kód (Finančná správa).
  "číslo dokladu v eKase („Číslo dokladu v eKasa“, „Č. dokladu eKasa“), keď je na bločku vytlačené — má prednosť " +
  "pred poradovým číslom pokladnice; inak poradové číslo dokladu tak, ako je vytlačené, aj s nulami na začiatku (03000 ostáva 03000) " +
  "(„Poradové číslo dokladu“, „Poradové číslo účtu“, „Číslo dokladu“, „Č. dokladu“, „Doklad č.“, " +
  "napr. 1237). NIKDY tam nedávaj identifikátor z pokladnice eKasa: ID/UID dokladu „O-…“ " +
  "(32 znakov), OKP (overovací kód podnikateľa), kód pokladnice (17 číslic) ani DKP. " +
  "Keď poradové číslo na bločku nie je, daj null.";

/** Pokyn pre AI — ako číta číslo dokladu z bločku (fotka). */
export const POKYN_CISLA_BLOCKU = `Pri pokladničnom bločku je číslo dokladu ${POKYN_CISLA_BLOCKU_TELO}`;
