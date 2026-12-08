/*
  Hovorové slová → termíny zo zákona (FAK-691). Fulltext v `zakony_hladaj`
  hľadá len slová, ktoré v texte zákona naozaj sú: „auto“ v ZDPH nie je,
  je tam „motorové vozidlo“. K dotazu sa termín PRIDÁ (OR v `tsQueryZOtazky`),
  pôvodné slovo ostáva.
*/
import { bezDiakritiky } from "./zakony-citacie";
import type { Krajina } from "./zakony-predpisy";

type Pravidlo = { slova: RegExp; pridaj: string };

const SK: Pravidlo[] = [
  { slova: /\b(aut(o|a|om|u|e|ach)?\b|osobak)/, pridaj: "motorové vozidlo osobné" },
  { slova: /\bzaloh/, pridaj: "platba prijatá pred dodaním preddavok" },
  { slova: /\bdobropis/, pridaj: "oprava základu dane opravná faktúra" },
  { slova: /\b(odpocet|odpocit)/, pridaj: "odpočítanie dane" },
  { slova: /\bkontroln[ey] vykaz/, pridaj: "kontrolný výkaz" },
  { slova: /\bsuhrnn[ey] vykaz/, pridaj: "súhrnný výkaz" },
  { slova: /\b(registrac|platitel)/, pridaj: "registrácia platiteľ obrat" },
  { slova: /\b(stavebn)/, pridaj: "prenesenie daňovej povinnosti stavebné práce" },
  { slova: /\b(e-?shop|zasielkov|na dialku)/, pridaj: "predaj tovaru na diaľku" },
  { slova: /\b(osobn[uo] spotreb|pre seba|sukromn)/, pridaj: "osobnú spotrebu použitie" },
  { slova: /\b(odpis|odpisuj)/, pridaj: "odpisovanie odpisová skupina" },
  { slova: /\b(notebook|pocitac|majetok)/, pridaj: "hmotný majetok vstupná cena" },
  { slova: /\b(obed|pohosten|reprezent)/, pridaj: "reprezentácia pohostenie" },
  { slova: /\b(pausal|pausaln)/, pridaj: "paušálne výdavky" },
  { slova: /\b(preddavk)/, pridaj: "preddavky na daň" },
  { slova: /\b(minimaln[aeu] da)/, pridaj: "daňová licencia minimálna daň" },
  { slova: /\b(archiv|uchovav)/, pridaj: "úschova účtovných záznamov" },
  { slova: /\b(zaokruhl)/, pridaj: "zaokrúhľovanie" },
  { slova: /\b(nezaplaten|neuhraden)/, pridaj: "neuhradenie záväzku" },
  { slova: /\b(uzavierk|zavierk)/, pridaj: "účtovná závierka" },
  { slova: /\b(kurz|mena|usd|cudzej men)/, pridaj: "cudzia mena referenčný výmenný kurz" },
  { slova: /\b(sadzb)/, pridaj: "sadzba dane" },
  { slova: /\b(bankov[ye] ucet|ucet zverejnen)/, pridaj: "zoznam bankových účtov ručenie" },
];

const CZ: Pravidlo[] = [
  { slova: /\b(aut(o|a|em|u|e|ech)?\b)/, pridaj: "silniční motorové vozidlo" },
  { slova: /\bzaloh/, pridaj: "úplata přijatá přede dnem uskutečnění plnění" },
  { slova: /\bdobropis/, pridaj: "oprava základu daně opravný daňový doklad" },
  { slova: /\b(odpocet|odpocit)/, pridaj: "nárok na odpočet daně" },
  { slova: /\bkontroln[ie] hlasen/, pridaj: "kontrolní hlášení" },
  { slova: /\b(registrac|platce|platcem)/, pridaj: "plátce obrat" },
  { slova: /\b(stavebn)/, pridaj: "přenesení daňové povinnosti stavební práce" },
  { slova: /\b(sazb)/, pridaj: "sazba daně" },
  { slova: /\b(danovy doklad|faktur)/, pridaj: "daňový doklad vystavení" },
];

/** Dotaz doplnený o termíny zo zákona (pôvodný text ostáva na začiatku). */
export function rozsirOtazku(otazka: string, krajina: Krajina): string {
  const t = bezDiakritiky(otazka);
  const pridane = (krajina === "CZ" ? CZ : SK).filter((p) => p.slova.test(t)).map((p) => p.pridaj);
  return pridane.length ? `${otazka} ${pridane.join(" ")}` : otazka;
}
