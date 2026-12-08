/*
  Oznámenia zamestnávateľa k elektronickej PN (ePN) a k nemocenským dávkam
  (POST /b2b/epn/oznamenia, POST /b2b/nd/{typ}/oznamenia) — telá podľa
  OpenAPI (OznamenieVznikDpnDTO, OznamenieNahradnyPrijemDTO,
  OznameniePozVykKdlrDTO, OznamenieVzPocasDavkyDTO).

  Diskriminátor ePN je `typOznamenia` s hodnotami z enumu odpovede
  (POTVR_VZNIK_DPN, POTVR_NAHR_PRIJMU, POZ_VYK_KDLR). Pri ND OpenAPI hodnoty
  diskriminátora `typNd` neuvádza — posielame názov schémy bez „DTO“
  (springdoc ho tak mapuje predvolene); treba overiť pri prvom ostrom podaní.
*/
import type {
  OznamenieNahradnyPrijemDTO,
  OznameniePozVykKdlrDTO,
  OznamenieVzPocasDavkyDTO,
  OznamenieVznikDpnDTO,
} from "./typy";

export const TYPY_OZNAMENI_EPN = {
  POTVR_VZNIK_DPN: "Potvrdenie vzniku PN a údaje na výplatu",
  POTVR_NAHR_PRIJMU: "Potvrdenie o náhrade príjmu (prvých 14 dní)",
  POZ_VYK_KDLR: "Podnet na kontrolu dodržiavania liečebného režimu",
} as const;
export type TypOznameniaEpn = keyof typeof TYPY_OZNAMENI_EPN;

export const TYPY_ND = {
  OS: "Ošetrovné",
  MAT: "Materské",
  TEH: "Tehotenské",
} as const;

/** `typNd` pre oznámenie o príjme počas dávky (pozri hlavičku). */
export const TYP_ND_VZ_POCAS_DAVKY = "OznamenieVzPocasDavky";

export type TeloEpn = OznamenieVznikDpnDTO | OznamenieNahradnyPrijemDTO | OznameniePozVykKdlrDTO;

const DATUM = /^\d{4}-\d{2}-\d{2}$/;

/** Kontroly tela oznámenia pred odoslaním (prázdne pole = v poriadku). */
export function chybyOznamenia(kanal: "epn" | "nd", telo: Record<string, any>): string[] {
  const chyby: string[] = [];
  if (kanal === "epn") {
    const typ = telo?.typOznamenia as string;
    if (!(typ in TYPY_OZNAMENI_EPN)) chyby.push("Vyberte druh oznámenia k PN.");
    if (!telo?.potvrdenieDpn) chyby.push("Chýba číslo potvrdenia o PN (z detailu ePN).");
    if (typ === "POTVR_VZNIK_DPN") {
      if (!telo.poslednyDenPrace || !DATUM.test(telo.poslednyDenPrace)) chyby.push("Vyplňte posledný deň práce.");
      if (!["HOTOVOST", "UCET", "ZAHR_BANKOVY_UCET"].includes(telo.sposobVyplatyMzdy))
        chyby.push("Vyberte spôsob výplaty.");
      if (telo.sposobVyplatyMzdy !== "HOTOVOST" && !telo.ucetVyplaty) chyby.push("Vyplňte účet na výplatu dávky.");
    }
    if (typ === "POTVR_NAHR_PRIJMU") {
      if (!DATUM.test(telo.obdobieOd ?? "") || !DATUM.test(telo.obdobieDo ?? "")) chyby.push("Vyplňte obdobie náhrady príjmu.");
      else if (telo.obdobieDo < telo.obdobieOd) chyby.push("Koniec obdobia je pred začiatkom.");
      if (typeof telo.vyplatenaNahradaPrijmu !== "boolean") chyby.push("Uveďte, či bola náhrada príjmu vyplatená.");
    }
    if (typ === "POZ_VYK_KDLR" && !String(telo.zdovodneniePodnetu ?? "").trim())
      chyby.push("Napíšte zdôvodnenie podnetu na kontrolu.");
  } else {
    if (!telo?.typNd) chyby.push("Chýba druh oznámenia k dávke.");
    if (!telo?.idDokladuND && !telo?.idDavkySp) chyby.push("Vyberte dávku, ku ktorej oznámenie patrí.");
    if (telo?.typNd === TYP_ND_VZ_POCAS_DAVKY) {
      const v = telo as OznamenieVzPocasDavkyDTO;
      if (!v.mesiacRok) chyby.push("Vyberte mesiac.");
      if (!Array.isArray(v.obdobia) || !v.obdobia.length) chyby.push("Pridajte aspoň jedno obdobie.");
    }
  }
  return chyby;
}

/** Mesiac a rok RRRR-MM → číslo MMRRRR (mesiacRok v OznamenieVzPocasDavkyDTO). */
export function mesiacRok(obdobie: string): number {
  const [r, m] = obdobie.split("-");
  return Number(`${m}${r}`);
}
