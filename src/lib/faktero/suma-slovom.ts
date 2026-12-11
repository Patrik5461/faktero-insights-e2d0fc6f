/*
  Suma slovom po slovensky — na faktúre pod sumou na úhradu (vzor „Farebné
  pásy“, ako na predlohe: „dvetisíc päťstoštyridsaťsedem eur“).

  Slovenčina píše číslovky do tisíc spolu („päťstoštyridsaťsedem“), tisíce
  a milióny oddeľuje medzerou. Centy idú zlomkom („… eur 45/100“), tak ako
  sa suma slovom píše na šekoch a zmluvách.
*/

const JEDNOTKY = ["", "jeden", "dva", "tri", "štyri", "päť", "šesť", "sedem", "osem", "deväť"];
const NASTKY = [
  "desať",
  "jedenásť",
  "dvanásť",
  "trinásť",
  "štrnásť",
  "pätnásť",
  "šestnásť",
  "sedemnásť",
  "osemnásť",
  "devätnásť",
];
const DESIATKY = ["", "", "dvadsať", "tridsať", "štyridsať", "päťdesiat", "šesťdesiat", "sedemdesiat", "osemdesiat", "deväťdesiat"];

/** 0–999 slovom; `dve` = tvar pred „sto“, „tisíc“ (dvesto, dvetisíc). */
function doTisic(n: number, dve = false): string {
  const s = Math.floor(n / 100);
  const zv = n % 100;
  let out = "";
  if (s === 1) out += "sto";
  else if (s === 2) out += "dvesto";
  else if (s > 2) out += JEDNOTKY[s] + "sto";
  if (zv >= 10 && zv < 20) out += NASTKY[zv - 10];
  else {
    out += DESIATKY[Math.floor(zv / 10)];
    const j = zv % 10;
    out += j === 2 && dve && zv === 2 && s === 0 ? "dve" : JEDNOTKY[j];
  }
  return out;
}

/** Celé číslo slovom (do miliardy). */
export function cisloSlovom(n: number): string {
  const x = Math.floor(Math.abs(n));
  if (x === 0) return "nula";
  const mil = Math.floor(x / 1_000_000);
  const tis = Math.floor((x % 1_000_000) / 1000);
  const zvysok = x % 1000;
  const casti: string[] = [];
  if (mil) {
    if (mil === 1) casti.push("milión");
    else if (mil >= 2 && mil <= 4) casti.push(`${doTisic(mil)} milióny`);
    else casti.push(`${doTisic(mil)} miliónov`);
  }
  if (tis) casti.push(tis === 1 ? "tisíc" : `${doTisic(tis, true)}tisíc`);
  if (zvysok) casti.push(doTisic(zvysok));
  return casti.join(" ");
}

/** „2 547,00 EUR“ → „dvetisíc päťstoštyridsaťsedem eur“; centy zlomkom. */
export function sumaSlovom(suma: number, mena = "EUR"): string {
  const v = Math.round(Math.abs(Number(suma) || 0) * 100);
  const cele = Math.floor(v / 100);
  const centy = v % 100;
  const nazovMeny = mena === "EUR" ? "eur" : String(mena).toUpperCase();
  return `${cisloSlovom(cele)} ${nazovMeny}${centy ? ` ${String(centy).padStart(2, "0")}/100` : ""}`;
}
