/*
  Kto smie čo v Sociálnej poisťovni (zdieľané klientom aj serverom).

  - čítať (saldokonto, registre, výkazy, PN): ktokoľvek s oblasťou
    „zamestnanci“ (vlastný prístup aspoň „čítať“) — databáza to stráži
    `firmy_s_pravom('zamestnanci', false)`;
  - pripojiť / zmeniť token: len správca firmy (majiteľ, admin, účtovník);
  - odosielať do SP (prihlášky, výkazy, oznámenia): správca firmy alebo
    vlastný prístup s „Upravovať“ v oblasti Zamestnanci. Rola „Používateľ“
    (employee) odosielať nesmie — podanie je právny úkon za firmu.
*/
import { jeAdminRola, uroven } from "../opravnenia";

export function smieSpravovatSp(rola: string | null | undefined): boolean {
  return jeAdminRola(rola);
}

export function smieOdosielatDoSp(rola: string | null | undefined, opravnenia: unknown): boolean {
  if (jeAdminRola(rola)) return true;
  return rola === "custom" && uroven(opravnenia, "zamestnanci") === "edit";
}

export const HLASKA_ODOSIELANIE =
  "Do Sociálnej poisťovne môže odosielať len majiteľ, admin, účtovník alebo člen s vlastným prístupom „Upravovať“ v Zamestnancoch.";
