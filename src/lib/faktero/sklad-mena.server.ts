/*
  Kurz pre príjem na sklad v cudzej mene (ručný príjem, prijatie objednávky).

  Rovnaké pravidlo ako pri dodacom liste (`importDeliveryNoteFn`): česká firma
  kurz ČNB platný v deň dokladu, slovenská ECB z predošlého dňa, nemecká podľa
  svojho nastavenia — všetko cez `kurzPreDoklad`. Kurz sa vždy stiahne, ručne
  sa zadať nedá; keď nie je, príjem sa neuloží (`ChybaKurzuSkladu`).
*/

import { dnesBratislava } from "./datum-vystavenia";
import { domacaMena } from "./kurzy";
import {
  ChybaKurzuSkladu,
  normalizujMenu,
  trebaPrepocetSkladu,
  type KurzSkladu,
  type ZdrojPrijmu,
} from "./sklad-mena";

export type KurzPrijmu = {
  menaFirmy: string;
  menaDokladu: string;
  /** Deň dokladu (RRRR-MM-DD), ku ktorému sa kurz hľadal. */
  datum: string;
  /** Null pri príjme v mene firmy. */
  kurz: KurzSkladu | null;
};

export async function kurzPrijmuNaSklad(v: {
  companyId: string;
  country: string | null | undefined;
  mena: string | null | undefined;
  datum: string | null | undefined;
  zdroj: ZdrojPrijmu;
}): Promise<KurzPrijmu> {
  const menaFirmy = domacaMena(v.country);
  const menaDokladu = normalizujMenu(v.mena) ?? menaFirmy;
  const datum = v.datum || dnesBratislava();
  if (!trebaPrepocetSkladu(menaDokladu, v.country)) {
    return { menaFirmy, menaDokladu, datum, kurz: null };
  }
  const { kurzPreDoklad, pravidloKurzuFirmy } = await import("./kurzy.server");
  const pravidlo = await pravidloKurzuFirmy(v.companyId);
  const k = await kurzPreDoklad(menaDokladu, datum, pravidlo.krajina, pravidlo.nastavenieDe);
  if (!k || !(Number(k.kurz) > 0)) throw new ChybaKurzuSkladu(menaDokladu, menaFirmy, v.zdroj);
  return {
    menaFirmy,
    menaDokladu,
    datum,
    kurz: { kurz: Number(k.kurz), den: String(k.den), zdroj: String(k.zdroj) },
  };
}

/**
 * Informatívny kurz k dnešku pre súčet objednávky v mene firmy. Chyba ani
 * chýbajúci kurz nič nezastavia — vráti sa null a súčet sa neukáže.
 */
export async function aktualnyKurzPreMenu(
  companyId: string,
  country: string | null | undefined,
  mena: string,
): Promise<KurzSkladu | null> {
  try {
    const r = await kurzPrijmuNaSklad({
      companyId,
      country,
      mena,
      datum: dnesBratislava(),
      zdroj: "objednavka",
    });
    return r.kurz;
  } catch {
    return null;
  }
}
