/*
  Sadzby poistného zamestnanca a zamestnávateľa a výpočet poistného za
  mesiac. Hodnoty sú prepísané z oficiálnej tabuľky Sociálnej poisťovne
  (stiahnuté 2026-12-08) — pri zmene zákona pribudne ďalší riadok s novým
  `platnostOd`, starý ostáva (opravné výkazy za minulé obdobia).

  Pravidlá výpočtu (tá istá tabuľka, Vysvetlivky):
  - vymeriavací základ (VZ) je pre každý fond najviac maximálny VZ, okrem
    úrazového poistenia (neobmedzený);
  - poistné na každý druh poistenia sa určuje z VZ samostatne a zaokrúhľuje
    sa na najbližší eurocent NADOL;
  - minimálny VZ pre zamestnanca neexistuje (platí len pre SZČO a dobrovoľne
    poistenú osobu).
  Faktero mzdy nepočíta — VZ zadáva človek (alebo ich prinesie XML z mzdového
  programu). Odvodové výnimky (dôchodca, študent) a osobný rozsah poistenia
  sa riešia rozsahom fondov pri riadku, nie tu.
*/

export type Fond = "np" | "sp" | "ip" | "pvn" | "up" | "gp" | "rfs" | "pfp" | "osp";

export const FONDY: { kluc: Fond; nazov: string; skratka: string }[] = [
  { kluc: "np", nazov: "Nemocenské poistenie", skratka: "NP" },
  { kluc: "sp", nazov: "Starobné poistenie (vrátane II. piliera)", skratka: "SP" },
  { kluc: "ip", nazov: "Invalidné poistenie", skratka: "IP" },
  { kluc: "pvn", nazov: "Poistenie v nezamestnanosti", skratka: "PvN" },
  { kluc: "up", nazov: "Úrazové poistenie", skratka: "UP" },
  { kluc: "gp", nazov: "Garančné poistenie", skratka: "GP" },
  { kluc: "rfs", nazov: "Rezervný fond solidarity", skratka: "RFS" },
  { kluc: "pfp", nazov: "Financovanie podpory v čase skrátenej práce", skratka: "PFP" },
  { kluc: "osp", nazov: "Osobitné sociálne poistenie (obecný policajt)", skratka: "OSP" },
];

export type Sadzby = {
  platnostOd: string;
  zdroj: string;
  /** Maximálny mesačný VZ (všetky fondy okrem UP). */
  maxVz: number;
  /** Percentá. */
  zamestnanec: Partial<Record<Fond, number>>;
  zamestnavatel: Partial<Record<Fond, number>>;
  /** PvN zamestnávateľa, keď za zamestnanca neplatí PFP (1 % namiesto 0,5 %). */
  pvnZamestnavatelBezPfp: number;
};

export const SADZBY: Sadzby[] = [
  {
    platnostOd: "2026-01-01",
    zdroj:
      "https://www.socpoist.sk/socialne-poistenie/platenie-poistneho/tabulky-platenia-poistneho/tabulky-platenia-poistneho-od-1-6",
    maxVz: 16764,
    zamestnanec: { np: 1.4, sp: 4, ip: 3, pvn: 1, osp: 3 },
    zamestnavatel: { np: 1.4, sp: 14, ip: 3, pvn: 0.5, pfp: 0.5, gp: 0.25, up: 0.8, rfs: 4.75 },
    pvnZamestnavatelBezPfp: 1,
  },
];

/** Sadzby platné v mesiaci `obdobie` (RRRR-MM alebo RRRRMM). */
export function sadzbyPre(obdobie: string): Sadzby {
  const o = String(obdobie).replace(/\D/g, "");
  const datum = `${o.slice(0, 4)}-${o.slice(4, 6)}-01`;
  const platne = SADZBY.filter((s) => s.platnostOd <= datum).sort((a, b) =>
    b.platnostOd.localeCompare(a.platnostOd),
  );
  if (!platne[0])
    throw new Error(`Sadzby poistného pre obdobie ${obdobie} Faktero nepozná (najstaršie od ${SADZBY.at(-1)?.platnostOd}).`);
  return platne[0];
}

/** Na eurocent nadol (s ochranou pred binárnou chybou 0,1 + 0,2). */
export function nadolNaCent(n: number): number {
  return Math.floor(Math.round(n * 1e6) / 1e4) / 100;
}

/** Poistné z VZ a sadzby v percentách, zaokrúhlené nadol. */
export function poistneZVz(vz: number, percent: number): number {
  return nadolNaCent((vz * percent) / 100);
}

export type RozsahFondov = Record<Exclude<Fond, "osp">, boolean> & { osp?: boolean };

export const VSETKY_FONDY: RozsahFondov = {
  np: true,
  sp: true,
  ip: true,
  pvn: true,
  up: true,
  gp: true,
  rfs: true,
  pfp: true,
  osp: false,
};

export type VypocetRiadka = {
  /** VZ zamestnávateľa po fondoch (po strope). */
  vz: Record<Fond, number>;
  zamestnanec: Record<Fond, number>;
  zamestnavatel: Record<Fond, number>;
  spoluZamestnanec: number;
  spoluZamestnavatel: number;
  /** Bol VZ obmedzený maximom? */
  nadMaximom: boolean;
};

/**
 * Poistné jedného zamestnanca za mesiac. `vz` = vymeriavací základ (spravidla
 * hrubý príjem zúčtovaný za mesiac), `rozsah` = fondy, do ktorých sa platí.
 */
export function vypocitajRiadok(vstupVz: number, rozsah: RozsahFondov, s: Sadzby): VypocetRiadka {
  const vzZaklad = nadolNaCent(Math.max(0, Number(vstupVz) || 0));
  const strop = Math.min(vzZaklad, s.maxVz);
  const vz = {} as Record<Fond, number>;
  const zamestnanec = {} as Record<Fond, number>;
  const zamestnavatel = {} as Record<Fond, number>;
  for (const f of FONDY) {
    const k = f.kluc;
    const plati = Boolean(rozsah[k as keyof RozsahFondov]);
    vz[k] = plati ? (k === "up" ? vzZaklad : strop) : 0;
    zamestnanec[k] = plati && s.zamestnanec[k] ? poistneZVz(vz[k], s.zamestnanec[k]!) : 0;
    let sadzbaZel = s.zamestnavatel[k] ?? 0;
    if (k === "pvn" && plati && !rozsah.pfp) sadzbaZel = s.pvnZamestnavatelBezPfp;
    zamestnavatel[k] = plati && sadzbaZel ? poistneZVz(vz[k], sadzbaZel) : 0;
  }
  const r2 = (n: number) => Math.round(n * 100) / 100;
  return {
    vz,
    zamestnanec,
    zamestnavatel,
    spoluZamestnanec: r2(Object.values(zamestnanec).reduce((a, b) => a + b, 0)),
    spoluZamestnavatel: r2(Object.values(zamestnavatel).reduce((a, b) => a + b, 0)),
    nadMaximom: vzZaklad > s.maxVz,
  };
}
