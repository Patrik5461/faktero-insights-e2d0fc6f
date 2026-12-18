/**
 * Hardvérové tlačidlo Späť na Androide.
 *
 * Appka nemá smerovač s históriou — obrazovky prepína `MobilApp` (krok) a
 * vnorené pohľady (detail faktúry v zozname) si drží každá obrazovka sama.
 * Späť preto ide najprv k **najvnútornejšej** obrazovke, ktorá sa zaregistrovala
 * (`zaregistrujSpat`), a až keď žiadna nič nevybaví, rozhodne `cielSpat`
 * podľa kroku appky. Na Domove appka ustúpi do pozadia, ako je na Androide
 * zvykom.
 */
import type { Krok } from "@/components/faktero/mobil/MobilApp";

type Obsluha = () => boolean;
const zasobnik: Obsluha[] = [];

/** Zaregistruje obsluhu Späť; vráti funkciu na odregistrovanie. Posledná registrovaná má prednosť. */
export function zaregistrujSpat(obsluha: Obsluha): () => void {
  zasobnik.push(obsluha);
  return () => {
    const i = zasobnik.lastIndexOf(obsluha);
    if (i >= 0) zasobnik.splice(i, 1);
  };
}

/** Skúsi Späť vybaviť vnútri obrazovky. `true` = vybavené, appka už nič nerobí. */
export function vybavSpatVObrazovke(): boolean {
  for (let i = zasobnik.length - 1; i >= 0; i--) {
    if (zasobnik[i]()) return true;
  }
  return false;
}

export type CielSpat =
  | { akcia: "minimalizuj" }
  | { akcia: "nic" }
  | { akcia: "prejdi"; krok: Krok; opytatSa: boolean };

/** Obrazovky s rozpísaným formulárom — pred odchodom sa appka spýta. */
const ROZPISANE = new Set<Krok>(["novaFaktura", "upravaFaktury", "novaPonuka"]);

/**
 * Kam ide Späť z kroku appky (keď ho nevybavila obrazovka sama).
 *
 * Kroky sú tie isté, kam vedie šípka späť v hlavičke danej obrazovky.
 */
export function cielSpat(krok: Krok, domov: Krok): CielSpat {
  if (krok === domov || krok === "domov" || krok === "prihlasenie") return { akcia: "minimalizuj" };
  // Štart a overenie kódu — späť sa nemá kam ísť, ale ani appku zhadzovať.
  if (krok === "nacitavam" || krok === "overenie") return { akcia: "nic" };
  const ciel: Partial<Record<Krok, Krok>> = {
    upravaFaktury: "faktury",
    novaPonuka: "ponuky",
    registracia: "prihlasenie",
    novaFirma: "firma",
  };
  return { akcia: "prejdi", krok: ciel[krok] ?? domov, opytatSa: ROZPISANE.has(krok) };
}
