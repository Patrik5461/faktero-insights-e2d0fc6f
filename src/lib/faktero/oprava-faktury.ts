/*
  Oprava vystavenej faktúry — nech sa nič nemení samo (Patrik 31. 12. 2026, FAK-787).

  - Splatnosť sa pri zmene dátumu vystavenia neposúva sama; formulár ponúkne
    posun o rovnakú lehotu a uloženie zastaví, keď by bol dátum vystavenia po
    splatnosti. Koncept sa správa po starom (splatnosť ide s dátumom).
  - Posun o rovnakú lehotu nie je predĺženie splatnosti (rovnako ako zmena
    dátumu pri odoslaní, `datum-vystavenia.server.ts`).
  - VS sa pri zmene čísla mení len na výslovnú voľbu; prázdny sa doplní z čísla.
  - Pred uložením prehľad zmien „staré → nové“ a toho, čo sa prepočíta.

  Čisté funkcie bez prístupu k databáze — testy vedľa.
*/
import { posunOLehotu } from "./datum-vystavenia";
import { datumPoDnoch, dniMedzi } from "./splatnost-dni";
import { vsNaUlozenie, vsZCislaDokladu } from "./variabilny-symbol";
import { formatujMenu } from "./mena";

const DATUM = /^\d{4}-\d{2}-\d{2}$/;
const den = (v: unknown): string => {
  const s = String(v ?? "").slice(0, 10);
  return DATUM.test(s) ? s : "";
};
const text = (v: unknown): string => (v == null ? "" : String(v).trim());

type ZmenaVystavenia = {
  /** Stav faktúry v databáze (`draft` = koncept). */
  stav: string | null | undefined;
  /** Dátum vystavenia a splatnosť uložené vo faktúre (pred opravou). */
  povodnyVystavenia: string | null | undefined;
  povodnaSplatnost: string | null | undefined;
  /** Hodnoty vo formulári. */
  vystavenia: string | null | undefined;
  splatnost: string | null | undefined;
};

/**
 * Splatnosť vo formulári po zmene dátumu vystavenia. Koncept: splatnosť
 * „o 14 dní“ ostáva o 14 dní aj od nového dátumu (doterajšie správanie).
 * Vystavená faktúra: splatnosť sa nemení — posun len cez ponuku.
 */
export function splatnostPoZmeneVystavenia(a: {
  stav: string | null | undefined;
  staryVystavenia: string;
  novyVystavenia: string;
  splatnost: string;
}): string {
  if (a.stav !== "draft") return a.splatnost;
  const dni = dniMedzi(a.staryVystavenia, a.splatnost);
  return a.novyVystavenia && dni != null && dni >= 0 ? datumPoDnoch(a.novyVystavenia, dni) : a.splatnost;
}

export type PonukaPosunu = {
  /** Ponuka „Splatnosť ostáva {stara}. Posunúť o rovnakú lehotu na {nova}?“; null = netreba. */
  ponuka: { stara: string; nova: string } | null;
  /** Nový dátum vystavenia je po splatnosti — uloženie sa zastaví. */
  poSplatnosti: boolean;
};

/** Ponuka posunu splatnosti pod dátumom vystavenia (len vystavená faktúra). */
export function ponukaPosunuSplatnosti(a: ZmenaVystavenia): PonukaPosunu {
  const nic: PonukaPosunu = { ponuka: null, poSplatnosti: false };
  if (a.stav === "draft") return nic;
  const stary = den(a.povodnyVystavenia);
  const novy = den(a.vystavenia);
  if (!novy || novy === stary) return nic;
  const splatnost = den(a.splatnost);
  const povodna = den(a.povodnaSplatnost);
  const nova = stary && povodna ? posunOLehotu(povodna, stary, novy) : null;
  return {
    ponuka: nova && nova !== splatnost ? { stara: splatnost || text(a.splatnost), nova } : null,
    poSplatnosti: Boolean(splatnost) && novy > splatnost,
  };
}

/**
 * Je splatnosť vo formulári pôvodná splatnosť posunutá presne o toľko dní ako
 * dátum vystavenia? Taká zmena nie je predĺženie — lehota ostáva rovnaká.
 * Rovnakú podmienku overuje spúšťač `zapamataj_povodnu_splatnost` pri príznaku.
 */
export function jePosunSLehotou(a: ZmenaVystavenia): boolean {
  if (a.stav === "draft") return false;
  const stary = den(a.povodnyVystavenia);
  const novy = den(a.vystavenia);
  const povodna = den(a.povodnaSplatnost);
  const splatnost = den(a.splatnost);
  if (!stary || !novy || !povodna || !splatnost || stary === novy || splatnost === povodna) return false;
  return posunOLehotu(povodna, stary, novy) === splatnost;
}

/**
 * Stav predĺženia po posune s dátumom vystavenia — rovnako ako druhý zápis
 * v `zmenDatumNaDnes`: bez predĺženia prázdny, pri skoršom predĺžení
 * pôvodná splatnosť posunutá o tú istú lehotu, kto a kedy predĺžil ostáva.
 */
export function predlzeniePoPosune(
  f: { povodna_splatnost?: string | null; predlzene_at?: string | null; predlzil?: string | null },
  staryVystavenia: string,
  novyVystavenia: string,
): { povodna_splatnost: string | null; predlzene_at: string | null; predlzil: string | null } {
  return {
    povodna_splatnost: posunOLehotu(den(f.povodna_splatnost) || null, staryVystavenia, novyVystavenia),
    predlzene_at: f.predlzene_at ?? null,
    predlzil: f.predlzil ?? null,
  };
}

export type PonukaVs = {
  /** Číslo sa zmenilo a VS je vyplnený — zaškrtávacie „Zmeniť aj VS na {zmenaNa}?“. */
  zmenaNa: string | null;
  /** VS je prázdny — pri uložení sa doplní z čísla (hodnota). */
  doplniSa: string | null;
};

/** Čo povedať pri variabilnom symbole opravovanej faktúry. */
export function ponukaVs(a: { vs: string | null | undefined; povodneCislo: unknown; noveCislo: unknown }): PonukaVs {
  const vs = text(a.vs);
  const zCisla = vsZCislaDokladu(a.noveCislo);
  if (!vs) return { zmenaNa: null, doplniSa: zCisla || null };
  const ineCislo = text(a.noveCislo) !== text(a.povodneCislo);
  return { zmenaNa: ineCislo && zCisla && zCisla !== vs ? zCisla : null, doplniSa: null };
}

/** VS na uloženie opravy: zadaný, pri zaškrtnutej voľbe z nového čísla, prázdny z čísla. */
export function vsNaUlozenieOpravy(a: {
  vs: string | null | undefined;
  povodneCislo: unknown;
  noveCislo: unknown;
  zmenitVs: boolean;
}): string | null {
  const p = ponukaVs(a);
  if (a.zmenitVs && p.zmenaNa) return p.zmenaNa;
  return vsNaUlozenie(a.vs, a.noveCislo);
}

/** Riadok prehľadu — kľúč na preklad (`t`) a parametre. */
export type RiadokPrehladu = { kluc: string; parametre?: Record<string, string> };

export type UdajePrehladu = {
  cislo: string;
  vystavenia: string;
  dodania: string;
  datumDph: string;
  splatnost: string;
  vs: string;
  mena: string;
  odberatel: string;
  odberatelIco: string;
  zaklad: number;
  dph: number;
  spolu: number;
};

export type VstupPrehladu = {
  povodne: UdajePrehladu;
  nove: UdajePrehladu;
  /** Mení sa niečo z údajov odberateľa (aj adresa, e-mail). */
  odberatelZmeneny: boolean;
  /** Splatnosť sa posúva o rovnakú lehotu ako dátum vystavenia. */
  posunSLehotou: boolean;
  /** EUR (SK) alebo CZK (CZ). */
  domacaMena: string;
  /**
   * Kurz k novému dňu dodania dopočíta databáza (`uloz_upravu_faktury`) —
   * len pri kurze ECB/ČNB (alebo bez zdroja) a nie pri nemeckej firme.
   */
  kurzAutomaticky: boolean;
  /** Existujúce upozornenia pri zmene odberateľa: kód z `kodyUpozorneni` a text z `upozorneniaZmeny`. */
  upozorneniaOdberatela: { kod: string; text: string }[];
  efakturaOdoslana: boolean;
};

export type PrehladZmien = { zmeny: RiadokPrehladu[]; odvodene: RiadokPrehladu[] };

/** Dátum ako na doklade (31. 12. 2026); prázdny „—“. */
export function datumPrehladu(v: unknown): string {
  const d = den(v);
  if (!d) return text(v) || "—";
  const [r, m, dd] = d.split("-");
  return `${Number(dd)}. ${Number(m)}. ${r}`;
}

const sumaRovna = (a: number, b: number) => Math.round(Number(a) * 100) === Math.round(Number(b) * 100);

/**
 * Prehľad zmien pred uložením opravy: zmenené polia „staré → nové“ a čo sa
 * pri uložení prepočíta. Prázdne `zmeny` = nič zo sledovaných polí sa
 * nemení, uloží sa bez okna.
 */
export function prehladZmien(v: VstupPrehladu): PrehladZmien {
  const { povodne: p, nove: n } = v;
  const zmeny: RiadokPrehladu[] = [];
  const datum = (kluc: string, a: string, b: string) => {
    if (den(a) !== den(b)) zmeny.push({ kluc, parametre: { stary: datumPrehladu(a), novy: datumPrehladu(b) } });
  };

  if (text(p.cislo) !== text(n.cislo))
    zmeny.push({ kluc: "Číslo faktúry: {stary} → {novy}", parametre: { stary: text(p.cislo) || "—", novy: text(n.cislo) || "—" } });
  datum("Dátum vystavenia: {stary} → {novy}", p.vystavenia, n.vystavenia);
  datum("Dátum dodania: {stary} → {novy}", p.dodania, n.dodania);
  datum("Dátum daňovej povinnosti: {stary} → {novy}", p.datumDph, n.datumDph);
  if (den(p.splatnost) !== den(n.splatnost)) {
    zmeny.push({
      kluc: v.posunSLehotou
        ? "Splatnosť: {stara} → {nova} (lehota ostáva rovnaká)"
        : "Splatnosť: {stara} → {nova}",
      parametre: { stara: datumPrehladu(p.splatnost), nova: datumPrehladu(n.splatnost) },
    });
  }
  if (text(p.vs) !== text(n.vs))
    zmeny.push({ kluc: "Variabilný symbol: {stary} → {novy}", parametre: { stary: text(p.vs) || "—", novy: text(n.vs) || "—" } });
  if (text(p.odberatel) !== text(n.odberatel) || text(p.odberatelIco) !== text(n.odberatelIco)) {
    const meno = (o: UdajePrehladu) =>
      (text(o.odberatel) || "—") + (text(o.odberatelIco) ? ` (IČO ${text(o.odberatelIco)})` : "");
    zmeny.push({ kluc: "Odberateľ: {stary} → {novy}", parametre: { stary: meno(p), novy: meno(n) } });
  } else if (v.odberatelZmeneny) {
    zmeny.push({ kluc: "Opravia sa údaje odberateľa {nazov} (adresa, kontakt).", parametre: { nazov: text(n.odberatel) || "—" } });
  }
  const inaMena = text(p.mena).toUpperCase() !== text(n.mena).toUpperCase();
  if (inaMena) zmeny.push({ kluc: "Mena: {stara} → {nova}", parametre: { stara: text(p.mena) || "—", nova: text(n.mena) || "—" } });
  const ineSumy = !sumaRovna(p.spolu, n.spolu) || !sumaRovna(p.dph, n.dph) || !sumaRovna(p.zaklad, n.zaklad);
  if (!sumaRovna(p.spolu, n.spolu) || inaMena)
    zmeny.push({
      kluc: "Spolu s DPH: {stara} → {nova}",
      parametre: { stara: formatujMenu(p.spolu, p.mena), nova: formatujMenu(n.spolu, n.mena) },
    });
  if (!sumaRovna(p.dph, n.dph))
    zmeny.push({
      kluc: "DPH: {stara} → {nova}",
      parametre: { stara: formatujMenu(p.dph, p.mena), nova: formatujMenu(n.dph, n.mena) },
    });

  if (!zmeny.length) return { zmeny, odvodene: [] };

  const odvodene: RiadokPrehladu[] = [];
  const mena = text(n.mena).toUpperCase();
  const domaca = text(v.domacaMena).toUpperCase() || "EUR";
  if (mena && mena !== domaca) {
    const staryDen = den(p.dodania) || den(p.vystavenia);
    const novyDen = den(n.dodania) || den(n.vystavenia);
    if (inaMena) {
      odvodene.push({ kluc: "Kurz {mena} sa načíta nanovo a prepočítajú sa sumy v {domaca}.", parametre: { mena, domaca } });
    } else if (staryDen !== novyDen) {
      odvodene.push(
        v.kurzAutomaticky
          ? {
              kluc: "Kurz {mena} sa prepočíta k novému dňu dodania {den} (kurz ECB/ČNB) a s ním aj sumy v {domaca}.",
              parametre: { mena, den: datumPrehladu(novyDen), domaca },
            }
          : {
              kluc: "Skontrolujte kurz {mena} k novému dňu dodania {den} — sumy v {domaca} sa prepočítajú.",
              parametre: { mena, den: datumPrehladu(novyDen), domaca },
            },
      );
    } else if (ineSumy) {
      odvodene.push({ kluc: "Sumy v {domaca} sa prepočítajú pôvodným kurzom.", parametre: { domaca } });
    }
  }
  odvodene.push({ kluc: "PDF faktúry sa vytvorí znova — odberateľovi pošlite nové." });
  odvodene.push({ kluc: "Automatické členenie DPH, KV a predkontácia sa prepočítajú (ručne zadané ostanú)." });
  for (const u of v.upozorneniaOdberatela) odvodene.push({ kluc: u.text });
  if (v.efakturaOdoslana && !v.upozorneniaOdberatela.some((u) => u.kod === "efaktura"))
    odvodene.push({ kluc: "Faktúra už odišla ako eFaktúra — u odberateľa ostane pôvodná verzia, oprava sa k nemu sama nedostane." });
  return { zmeny, odvodene };
}

/** Text pre `potvrd()`: prvý riadok nadpis, ďalšie popis. */
export function textPotvrdenia(
  prehlad: PrehladZmien,
  cislo: string,
  t: (kluc: string, parametre?: Record<string, string>) => string,
): string {
  const riadky = [t("Uložiť zmeny faktúry {cislo}?", { cislo }), t("Mení sa:")];
  for (const r of prehlad.zmeny) riadky.push(`• ${t(r.kluc, r.parametre)}`);
  if (prehlad.odvodene.length) {
    riadky.push(t("Pri uložení sa tiež:"));
    for (const r of prehlad.odvodene) riadky.push(`• ${t(r.kluc, r.parametre)}`);
  }
  return riadky.join("\n");
}
