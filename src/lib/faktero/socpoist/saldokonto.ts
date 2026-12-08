/*
  Saldokonto zamestnávateľa zo SP (`/b2b/ekp/odv/detail/saldokonto/{vs}`) →
  súhrn nedoplatok / preplatok.

  OpenAPI opisuje len tvar položky (typPolozky, doklad, druh, priznak,
  datumSplatnostiUhrady, suma, obdobieStr) — číselníky typov SP nezverejňuje.
  Preto: položka, ktorej typ alebo druh hovorí o úhrade/platbe/preplatku, je
  na strane „dal“ (zníži dlh), ostatné (predpis poistného, penále, pokuta…)
  na strane „má dať“. Záporná suma sa berie ako opačná strana. Výsledok je
  označený ako odhad a obrazovka ukazuje aj jednotlivé položky — po prvom
  ostrom stiahnutí treba overiť proti portálu SP (pozri pamäť
  faktero-socialna-poistovna).
*/
import type { PolozkaSaldokontaNGPolozkaDTO } from "./typy";

export type PolozkaSalda = {
  typ: string;
  doklad: string;
  druh: string;
  priznak: string;
  splatnost: string | null;
  obdobie: string;
  suma: number;
  /** +1 = zvyšuje dlh (predpis), −1 = znižuje (úhrada). */
  strana: 1 | -1;
};

export type SuhrnSalda = {
  /** Kladné = nedoplatok, záporné = preplatok, 0 = vyrovnané. */
  saldo: number;
  nedoplatok: number;
  preplatok: number;
  /** Predpisy so splatnosťou pred dneškom, ktoré úhrady nepokryli (FIFO odhad). */
  poSplatnosti: number;
  polozky: PolozkaSalda[];
  odhad: true;
};

const DAL = /úhrad|uhrad|platb|zaplat|prepl|dobropis|kredit|vratenie\s+platby/i;

const r2 = (n: number) => Math.round(n * 100) / 100;

export function polozkySalda(vstup: PolozkaSaldokontaNGPolozkaDTO[] | null | undefined): PolozkaSalda[] {
  return (vstup ?? []).map((p) => {
    const typ = String(p.typPolozky ?? "");
    const druh = String(p.druh ?? "");
    const suma = Number(p.suma ?? 0) || 0;
    let strana: 1 | -1 = DAL.test(`${typ} ${druh}`) ? -1 : 1;
    if (suma < 0) strana = strana === 1 ? -1 : 1;
    return {
      typ,
      doklad: String(p.doklad ?? ""),
      druh,
      priznak: String(p.priznak ?? ""),
      splatnost: p.datumSplatnostiUhrady ? String(p.datumSplatnostiUhrady).slice(0, 10) : null,
      obdobie: String(p.obdobieStr ?? ""),
      suma: Math.abs(suma),
      strana,
    };
  });
}

export function suhrnSalda(
  vstup: PolozkaSaldokontaNGPolozkaDTO[] | null | undefined,
  dnes: string,
): SuhrnSalda {
  const polozky = polozkySalda(vstup);
  const ma = polozky.filter((p) => p.strana === 1);
  const dal = polozky.filter((p) => p.strana === -1);
  const saldo = r2(ma.reduce((s, p) => s + p.suma, 0) - dal.reduce((s, p) => s + p.suma, 0));
  // Úhrady pokrývajú najstaršie predpisy (FIFO); čo ostane po splatnosti, je dlh po splatnosti.
  let uhrady = dal.reduce((s, p) => s + p.suma, 0);
  let poSplatnosti = 0;
  for (const p of [...ma].sort((a, b) => String(a.splatnost ?? "9999").localeCompare(String(b.splatnost ?? "9999")))) {
    const pokryte = Math.min(uhrady, p.suma);
    uhrady -= pokryte;
    const zvysok = p.suma - pokryte;
    if (zvysok > 0 && p.splatnost && p.splatnost < dnes) poSplatnosti += zvysok;
  }
  return {
    saldo,
    nedoplatok: saldo > 0 ? saldo : 0,
    preplatok: saldo < 0 ? -saldo : 0,
    poSplatnosti: r2(poSplatnosti),
    polozky,
    odhad: true,
  };
}
