/**
 * Pravidlové čítanie notifikácií bánk, ktorých tvar mailu poznáme zo zdroja.
 *
 * Zdroj tvarov: open-source knižnica `tomaj/bank-mails-parser` (MIT),
 * https://github.com/tomaj/bank-mails-parser — fixtures v `tests/fixtures/`
 * (skutočné maily s anonymizovanými účtami), a produkčné filtre odosielateľov
 * Denníka N v `remp2020/crm-payments-module`
 * (https://github.com/remp2020/crm-payments-module, `src/Commands/*MailConfirmationCommand.php`).
 *
 * - Tatra banka (b-mail, `b-mail@tatrabanka.sk`, predmet „Kredit na ucte"),
 * - ČSOB SK (ČSOB Info 24 – Avízo, `AdminTBS@csob.sk`),
 * - ČSOB CZ (CEB Info / ČSOB Info, `notification@csob.cz`, „CEB Info: Zaúčtování platby"),
 * - Slovenská sporiteľňa (`notifikacie@slsp.sk`, „Notifikacia - Prijata Okamzita platba") —
 *   tvar podľa skutočných mailov klienta z 17. 12. 2026 (P-1038).
 *
 * Ostatné banky (VÚB, Fio, ČS, KB, RB, Air Bank, Moneta, UniCredit,
 * mBank, Prima, 365.bank, Poštová banka, Revolut) doslovný tvar mailu
 * nezverejňujú — tie číta AI (`banka-notifikacie-ai.ts`). Keď príde prvý
 * skutočný mail, pravidlo sa dá doplniť sem.
 *
 * Polia sa berú len zo začiatku riadku („Částka: …"), nie odkiaľkoľvek z
 * textu — inak by platiteľ správou pre príjemcu „Částka: 999" prepísal sumu.
 */
import {
  citajDatum,
  citajSumu,
  citajSumuSoZnamienkom,
  ibanPlatny,
  normIban,
  normMena,
  MENY,
  PRAZDNA_NOTIFIKACIA,
  symbol,
  textPola,
  type Notifikacia,
} from "./banka-notifikacie";

export type VstupPravidla = { predmet: string | null; text: string };

/** Bez diakritiky a malými — banky píšu raz s ňou, raz bez (TB b-mail je bez). */
function bezDiakritiky(s: string): string {
  return s.normalize("NFD").replace(/\p{Diacritic}/gu, "");
}

/** Text na čítanie: jednotné konce riadkov, bez pevných medzier a U+2028. */
function upravText(t: string): string {
  return t.replace(/\r\n?|\u2028|\u2029/g, "\n").replace(/[\u00a0\u202f]/g, " ");
}

/**
 * Hodnota poľa, ktoré začína riadok: „  Variabilní symbol:   123". Menovka sa
 * porovnáva bez diakritiky a veľkosti písmen. Prvý výskyt vyhráva.
 */
export function pole(blok: string, menovky: string[]): string | null {
  const riadky = blok.split("\n");
  const ciele = menovky.map((m) => bezDiakritiky(m).toLowerCase());
  for (const r of riadky) {
    const holy = bezDiakritiky(r).toLowerCase().trimStart();
    for (const c of ciele) {
      if (!holy.startsWith(c)) continue;
      const zvysok = holy.slice(c.length);
      const m = zvysok.match(/^\s*:\s*/);
      if (!m) continue;
      // Hodnota z pôvodného riadku (s diakritikou) — rovnaká dĺžka po NFD neplatí,
      // preto sa hľadá dvojbodka v pôvodnom texte.
      const povodny = r.trimStart();
      const dvojbodka = povodny.indexOf(":");
      const hodnota = povodny.slice(dvojbodka + 1).trim();
      return hodnota || null;
    }
  }
  return null;
}

/**
 * Ako `pole`, ale keď je hodnota za menovkou prázdna, berie sa nasledujúci
 * neprázdny riadok (SLSP: „Protiúčet:" / „Referencia:" a hodnota pod ním).
 * Ďalší riadok sa vezme, len keď vyzerá ako referencia platiteľa („/VS…")
 * alebo je to text bez dvojbodky — nie menovka („Poznámka:"), nadpis SLSP
 * ani dátum. Inak je pole prázdne.
 */
export function poleAjNaDalsomRiadku(blok: string, menovky: string[]): string | null {
  const riadky = blok.split("\n");
  const ciele = menovky.map((m) => bezDiakritiky(m).toLowerCase());
  for (let i = 0; i < riadky.length; i++) {
    const holy = bezDiakritiky(riadky[i]!).toLowerCase().trimStart();
    const c = ciele.find((c) => holy.startsWith(c) && /^\s*:/.test(holy.slice(c.length)));
    if (!c) continue;
    const povodny = riadky[i]!.trimStart();
    const hodnota = povodny.slice(povodny.indexOf(":") + 1).trim();
    if (hodnota) return hodnota;
    const dalsi = riadky.slice(i + 1).map((r) => r.trim()).find(Boolean);
    if (!dalsi) return null;
    const holyDalsi = bezDiakritiky(dalsi).toLowerCase();
    if (MENOVKA_SLSP.test(holyDalsi) || NADPIS_SLSP.test(holyDalsi)) return null;
    if (/^\d{1,2}\.\d{1,2}\.\d{4}\b/.test(dalsi)) return null;
    // Referencia platiteľa („/VS1/SS/KS", „VS1 KS0308") alebo text bez dvojbodky.
    if (REF_PLATITELA.test(dalsi)) return dalsi;
    return dalsi.includes(":") ? null : dalsi;
  }
  return null;
}

/**
 * Symboly z „/VS1234/SS56/KS0308" (referencia platiteľa). Úvodné nuly sa
 * odrežú („/VS000001234567" = 1234567); dlhší ako 10 číslic potom je `null`
 * (nie orezaný). `ajBezLomky` (SLSP) prijme aj „VS1234/SS/KS"
 * a „VS1234 KS0308" — symbol musí začínať reťazec, za lomkou alebo za medzerou.
 */
export function symbolyZReferencie(
  s: string | null,
  opts: { ajBezLomky?: boolean } = {},
): {
  vs: string | null;
  ss: string | null;
  ks: string | null;
} {
  const t = String(s ?? "");
  const pred = opts.ajBezLomky ? "(?:^|[\\/\\s])" : "\\/";
  // Celé číslo; dĺžku (najviac 10) overí `symbol` až po odrezaní úvodných núl.
  const najdi = (k: string) => symbol(t.match(new RegExp(`${pred}${k}(\\d+)`, "i"))?.[1]);
  return { vs: najdi("VS"), ss: najdi("SS"), ks: najdi("KS") };
}

/** VS v texte správy: „VS123", „VS: 123", „(Ref)123(/Ref)" (SEPA štruktúrovaná referencia). */
function vsZoSpravy(s: string | null): string | null {
  const t = String(s ?? "");
  return (
    symbol(t.match(/\(Ref\)\s*(\d{1,10})\s*\(\/Ref\)/i)?.[1]) ??
    symbol(t.match(/\bVS\s*:?\s*(\d{1,10})\b/i)?.[1])
  );
}

/** Suma s menou z „+1 234,56 CZK" / „1 243,29 USD". */
function sumaAMena(s: string | null): {
  suma: number | null;
  mena: string | null;
  znamienko: "+" | "-" | null;
} {
  const t = String(s ?? "").trim();
  const m = t.match(/^([+\-\u2212]?)\s*([\d][\d\s.,]*)\s*([A-Za-z]{3}|€|Kč)\.?/);
  if (!m) return { suma: null, mena: null, znamienko: null };
  return {
    suma: citajSumu(m[2]),
    mena: normMena(m[3]),
    znamienko: m[1] === "+" ? "+" : m[1] ? "-" : null,
  };
}

/** Riadky 1:1 ako v maile bez prázdnych okrajov — na `sprava`. */
function spoj(...casti: (string | null | undefined)[]): string | null {
  return textPola(casti.filter((c) => c && c.trim()).join(" · "), 300);
}

/* ---------------- Tatra banka (b-mail) ---------------- */

/*
  Vzor (tomaj/bank-mails-parser, tests/fixtures/tatrabanka/notifikacia.txt):
    16.1.2015 12:51 bol zostatok Vasho uctu SK9812353347235 zvyseny o 12,31 EUR.
    aktualny zostatok:                           142,11 EUR
    Popis transakcie: CCINT 1100/000000-261426464
    Referencia platitela: /VS1234056789/SS/KS
    Informacia pre prijemcu: test-sprava
  Debet: „… znizeny o 1 243,29 USD."
*/
export function citajTatrabanku(v: VstupPravidla): Notifikacia[] | null {
  const text = upravText(v.text);
  const holy = bezDiakritiky(text);
  const m = holy.match(
    /(\d{1,2}\.\d{1,2}\.\d{4})(?:\s+\d{1,2}:\d{2})?\s+bol\s+zostatok\s+vasho\s+uctu\s+([A-Za-z0-9 ]+?)\s+(zvyseny|znizeny)\s+o\s+([\d][\d .,]*?)\s*([A-Za-z]{3})\b/i,
  );
  if (!m) return null;
  const referencia = pole(text, ["Referencia platitela"]);
  const info = pole(text, ["Informacia pre prijemcu", "Informácia pre príjemcu"]);
  const popis = pole(text, ["Popis transakcie"]);
  const sym = symbolyZReferencie(referencia);
  // Referencia bez lomiek je pri SEPA meno/odkaz platiteľa, nie symboly.
  const refText = referencia && !referencia.startsWith("/") ? referencia : null;
  const zost = pole(text, ["aktualny zostatok", "aktuálny zostatok"]);
  const zostatokSuma = zost ? sumaAMena(zost) : null;
  return [
    {
      ...PRAZDNA_NOTIFIKACIA,
      jePohyb: true,
      smer: m[3]!.toLowerCase() === "zvyseny" ? "kredit" : "debet",
      suma: citajSumu(m[4]),
      mena: normMena(m[5]),
      datum: citajDatum(m[1]),
      vs: sym.vs ?? vsZoSpravy(info) ?? vsZoSpravy(refText),
      ks: sym.ks,
      ss: sym.ss,
      sprava: spoj(info && !/^\(CdtrRefInf\)/i.test(info) ? info : null, refText, popis),
      ibanUctu: m[2]!.replace(/\s+/g, "").toUpperCase(),
      // Zostatok len v mene pohybu — pri platbe v USD je zostatok účtu v EUR.
      zostatok:
        zostatokSuma && zostatokSuma.mena === normMena(m[5])
          ? citajSumuSoZnamienkom(zost!.replace(/[A-Za-z€]+.*$/, ""))
          : null,
    },
  ];
}

/* ---------------- ČSOB SK (ČSOB Info 24 – Avízo) ---------------- */

/*
  Vzor (tomaj/bank-mails-parser, tests/fixtures/csob-sk/sepa-platba.txt):
    dovoľujeme si Vám oznámiť, že dňa 6.9.2019 bola na účte SK13 7500 0000 0040 1942 5381 PETIT PRESS, A.S. zaúčtovaná suma SEPA platobného príkazu:
    suma:                    +1150,00 EUR
    z účtu:                  SK91 7500 0000 0030 2072 9058
    názov protiúčtu:         NOVAK JOZEF
    referencia platiteľa:    /VS212049000/SS964/KS0308
    informácia pre príjemcu: Maroko 2019 rodicia
    Zostatok na účte po zaúčtovaní sumy platobnej operácie: +14050,70 EUR
  V jednom maile môže byť viac pohybov (viac-transakcii.txt).
*/
const ZACIATOK_CSOB_SK = /(?=d[nň]a\s+\d{1,2}\.\d{1,2}\.\d{4}\s+bola\s+na\s+[uú][cč]te)/i;

export function citajCsobSk(v: VstupPravidla): Notifikacia[] | null {
  const text = upravText(v.text);
  const bloky = text.split(ZACIATOK_CSOB_SK);
  const out: Notifikacia[] = [];
  for (const blok of bloky) {
    const hlava = blok.match(
      /^[dD][nň]a\s+(\d{1,2}\.\d{1,2}\.\d{4})\s+bola\s+na\s+[uú][cč]te\s+([A-Z]{2}\d{2}(?:\s?\d{4}){1,7}(?:\s?\d{1,4})?)(?!\d)/,
    );
    if (!hlava) continue;
    const s = sumaAMena(pole(blok, ["suma"]));
    if (s.suma == null || !s.znamienko) continue;
    const protiucet = pole(blok, ["z účtu", "na účet", "protiúčet"]);
    const sym = symbolyZReferencie(pole(blok, ["referencia platiteľa"]));
    const info = pole(blok, ["informácia pre príjemcu"]);
    const zost = blok.match(
      /Zostatok na [uú][cč]te po za[uú][cč]tovan[ií] sumy platobnej oper[aá]cie:\s*([+\-\u2212]?\s*[\d][\d\s.,]*)/i,
    );
    out.push({
      ...PRAZDNA_NOTIFIKACIA,
      jePohyb: true,
      smer: s.znamienko === "+" ? "kredit" : "debet",
      suma: s.suma,
      mena: s.mena,
      datum: citajDatum(hlava[1]),
      vs: sym.vs ?? vsZoSpravy(info),
      ks: sym.ks,
      ss: sym.ss,
      sprava: textPola(info, 300),
      protistrana: textPola(pole(blok, ["názov protiúčtu"]), 120),
      protistranaIban: protiucet ? normIban(protiucet) : null,
      ibanUctu: normIban(hlava[2]),
      zostatok: zost ? citajSumuSoZnamienkom(zost[1]!.trim()) : null,
    });
  }
  return out.length ? out : null;
}

/* ---------------- ČSOB CZ (CEB Info / ČSOB Info) ---------------- */

/*
  Vzor (tomaj/bank-mails-parser, tests/fixtures/csob-cz/dosla-platba.txt):
    Dne 25.9.2018 byla na účtu 123456789 zaúčtovaná transakce typu: Došlá platba.
    Účet: 123456789, CZK, CRM INTERNATION
    Částka: +1 234,56 CZK
    Účet protistrany: 1122334455/9999
    Název protistrany: Capi Hnizdo a.s.
    Variabilní symbol: 23456789
    Konstantní symbol: 3456
    Zůstatek na účtu po zaúčtování transakce: +1 234 567,89 CZK.
  Ďalej „Příchozí úhrada", „Příchozí úhrada okamžitá" (VS aj v „Zpráva
  příjemci: VS…"), „transakce platební kartou", „SEPA převod" (Identifikace,
  Účel platby). Viac pohybov v jednom maile.
*/
const ZACIATOK_CSOB_CZ = /(?=Dne\s+\d{1,2}\.\d{1,2}\.\d{4}\s+byl[ao]?\s+na\s+[uú][cč]tu)/i;

export function citajCsobCz(v: VstupPravidla): Notifikacia[] | null {
  const text = upravText(v.text);
  const bloky = text.split(ZACIATOK_CSOB_CZ);
  const out: Notifikacia[] = [];
  for (const blok of bloky) {
    const hlava = blok.match(
      /^Dne\s+(\d{1,2}\.\d{1,2}\.\d{4})\s+byl[ao]?\s+na\s+[uú][cč]tu\s+([\d\-/]+)/i,
    );
    if (!hlava) continue;
    const s = sumaAMena(pole(blok, ["Částka"]));
    if (s.suma == null || !s.znamienko) continue;
    const zprava = pole(blok, ["Zpráva příjemci", "Zpráva pro příjemce"]);
    const ucel = pole(blok, ["Účel platby"]);
    const vs =
      symbol(pole(blok, ["Variabilní symbol"])) ??
      vsZoSpravy(zprava) ??
      symbol(pole(blok, ["Identifikace"])?.match(/^\d{1,10}$/)?.[0]);
    const protiucet = pole(blok, ["Účet protistrany", "Z účtu", "Na účet"]);
    const zost = blok.match(
      /Z[uů]statek na [uú][cč]tu po za[uú][cč]tov[aá]n[ií] transakce:\s*([+\-\u2212]?\s*[\d][\d\s.,]*)/i,
    );
    out.push({
      ...PRAZDNA_NOTIFIKACIA,
      jePohyb: true,
      smer: s.znamienko === "+" ? "kredit" : "debet",
      suma: s.suma,
      mena: s.mena,
      datum: citajDatum(hlava[1]),
      vs,
      ks: symbol(pole(blok, ["Konstantní symbol"])),
      ss: symbol(pole(blok, ["Specifický symbol"])),
      sprava: spoj(zprava, ucel),
      protistrana: textPola(pole(blok, ["Název protistrany"]), 120),
      protistranaIban: protiucet && /\d/.test(protiucet) ? normIban(protiucet) : null,
      ibanUctu: hlava[2]!,
      zostatok: zost ? citajSumuSoZnamienkom(zost[1]!.replace(/\.$/, "").trim()) : null,
      referencia: textPola(pole(blok, ["Číslo transakce ČSOB"]), 80),
    });
  }
  return out.length ? out : null;
}

/* ---------------- Slovenská sporiteľňa (notifikacie@slsp.sk) ---------------- */

/** Menovky v maile SLSP (bez diakritiky, malými) — na nich končí poznámka. */
const MENOVKA_SLSP =
  /^(informacie o odosielatel|ico\s*:|oddiel\s*:|ucet\s*:|protiucet\s*:|referencia(\s+platitela)?\s*:|poznamka\s*:|disponibilny zostatok|aktualny zostatok|vlastne zdroje)/;

/**
 * Známe nadpisy prevodov SLSP (bez diakritiky, malými): „Prijatá Okamžitá
 * platba", „Okamžitá platba (elektronicky)", „Prijatá platba",
 * „Platba (elektronicky)", „Úhrada…", „Odoslaná/Odchádzajúca … platba".
 * Skupina 1 = prijata | odoslana | odchadzajuca.
 */
const NADPIS_SLSP =
  /^(?:(prijata|odoslana|odchadzajuca)\s+)?(?:(?:okamzita|sepa|tuzemska|zahranicna|europska|trvala)\s+)?(?:platba|uhrada|prevod)(?:\s*\(elektronicky\))?$/;

/** Lokálny tvar účtu „123456789/0800", „19-123456/0900" na začiatku protiúčtu. */
const LOKALNY_UCET = /^((?:\d{1,6}-)?\d{2,10}\/\d{4})(?:\s+(.*))?$/;

/** Dĺžka IBAN podľa krajiny (SEPA a okolie). Iné krajiny: 15–34 znakov. */
const DLZKA_IBAN: Record<string, number> = {
  AD: 24, AT: 20, BE: 16, BG: 22, CH: 21, CY: 28, CZ: 24, DE: 22, DK: 18, EE: 20,
  ES: 24, FI: 18, FR: 27, GB: 22, GI: 23, GR: 27, HR: 21, HU: 28, IE: 22, IS: 26,
  IT: 27, LI: 21, LT: 20, LU: 20, LV: 21, MC: 27, MT: 31, NL: 18, NO: 15, PL: 28,
  PT: 25, RO: 24, SE: 24, SI: 19, SK: 24, SM: 27, UA: 29, VA: 22,
};

/**
 * IBAN na začiatku riadku protiúčtu — spolu („SK89750…") aj po štvoriciach
 * („SK89 7500 0000 …"). Pri medzerách sa skúša od najkratšieho kandidáta
 * a musí sedieť dĺžka podľa krajiny aj kontrolná číslica, aby sa do IBAN
 * nezlepil začiatok mena. Neplatný IBAN s medzerami sa do mena nedostane
 * (iban null, úvodné skupiny sa odrežú).
 */
function ibanNaZaciatku(riadok: string): { iban: string | null; zvysok: string | null } {
  const casti = riadok.trim().split(/\s+/);
  const prvy = casti[0] ?? "";
  if (/^[A-Z]{2}\d{2}$/.test(prvy)) {
    const dlzka = DLZKA_IBAN[prvy.slice(0, 2)];
    let kandidat = prvy;
    let k = 1;
    for (; k < casti.length && k < 10; k++) {
      if (!/^[A-Z0-9]{1,4}$/.test(casti[k]!)) break;
      kandidat += casti[k];
      const ok = dlzka ? kandidat.length === dlzka : kandidat.length >= 15 && kandidat.length <= 34;
      if (ok && ibanPlatny(kandidat))
        return { iban: kandidat, zvysok: casti.slice(k + 1).join(" ") || null };
      if (kandidat.length >= (dlzka ?? 34)) {
        k++;
        break;
      }
    }
    // Neplatný IBAN s medzerami: skupiny, ktoré vyzerajú ako IBAN, nie sú meno.
    let j = 1;
    while (j < k && /\d/.test(casti[j]!)) j++;
    return { iban: null, zvysok: casti.slice(j).join(" ") || null };
  }
  const m = riadok.trim().match(/^([A-Z]{2}\d{2}[A-Z0-9]{11,30})(?:\s+(.*))?$/);
  if (m) return { iban: normIban(m[1]), zvysok: m[2] ?? null };
  return { iban: null, zvysok: riadok };
}

/*
  Vzor (tvar skutočných mailov, P-1038, 17. 12. 2026; mená, účty, sumy
  a zostatky sú anonymizované):
    Prijatá Okamžitá platba
    Účet: Podnikateľský účet
    17.12.2026 14:21:42

    150,00 EUR

    Disponibilný zostatok: 1000,00 EUR

    Aktuálny zostatok: 1000,00 EUR
    Vlastné zdroje:
    1000,00 EUR
    Protiúčet:
    SK8975000000000123456789 ODBERATEĽ B, s.r.o.

    Referencia: /VS1234567/SS/KS
    Poznámka:

    platba-za-fakturu

    Informácie o odosielateľovi: Slovenská sporiteľňa, a.s., …
  Odchádzajúca: „Okamžitá platba (elektronicky)" a suma „-50,00 EUR".
  Protiúčet môže byť aj s medzerami („SK89 7500 0000 …").
  Iné typy (platba kartou, …) tu nesedia — vráti sa `null` a číta AI.
*/
export function citajSlsp(v: VstupPravidla): Notifikacia[] | null {
  const text = upravText(v.text);
  const riadky = text.split("\n").map((r) => r.trim());
  const neprazdne = riadky.filter(Boolean);
  const nadpis = neprazdne[0] ?? "";
  const holyNadpis = bezDiakritiky(nadpis).toLowerCase();
  // Len známe nadpisy prevodov (whitelist); kartové, neúspešné, zamietnuté
  // a všetko ostatné nechá AI.
  const typ = holyNadpis.match(NADPIS_SLSP);
  if (!typ) return null;
  const odoslana = Boolean(typ[1] && typ[1] !== "prijata");
  if (!/^ucet\s*:/i.test(bezDiakritiky(neprazdne[1] ?? ""))) return null;
  // Názov účtu („Podnikateľský účet") — IBAN mail nenesie; server podľa neho
  // pri viacerých účtoch v SLSP rozhodne, či účet adresy sedí.
  const nazovUctu = textPola(neprazdne[1]!.replace(/^[^:]*:/, ""), 120);
  // Menovky sa hľadajú bez diakritiky (NFD) a veľkosti písmen.
  const holeRiadky = riadky.map((r) => bezDiakritiky(r).toLowerCase());

  const datumRiadok = neprazdne.find((r) => /^\d{1,2}\.\d{1,2}\.\d{4}(\s+\d{1,2}:\d{2}(:\d{2})?)?$/.test(r));
  // Suma pohybu je samostatný riadok hneď za dátumom (zostatky majú menovku).
  const iDatum = datumRiadok ? neprazdne.indexOf(datumRiadok) : -1;
  const sumaRiadok = iDatum >= 0 ? neprazdne[iDatum + 1] : undefined;
  if (!datumRiadok || !sumaRiadok || !/^[+\-\u2212]?\s*\d[\d\s.,]*\s*[A-Za-z]{3}$/.test(sumaRiadok))
    return null;
  const s = sumaAMena(sumaRiadok);
  if (s.suma == null || !s.mena) return null;

  // Smer: mínus = odišlo; bez znamienka len pri „Prijatá …". Rozpor
  // (Prijatá s mínusom, Odoslaná s plusom) = nechá AI.
  const prijata = typ[1] === "prijata";
  let smer: "kredit" | "debet" | null = null;
  if (s.znamienko === "-") smer = prijata ? null : "debet";
  else if (s.znamienko === "+") smer = odoslana ? null : "kredit";
  else smer = prijata ? "kredit" : null;
  if (!smer) return null;

  // Protiúčet: hodnota na tom istom riadku alebo na nasledujúcom neprázdnom.
  const iProti = holeRiadky.findIndex((r) => /^protiucet\s*:/.test(r));
  if (iProti < 0) return null;
  let proti = riadky[iProti]!.replace(/^[^:]*:/, "").trim();
  if (!proti) {
    // Hodnota na ďalšom riadku — ak je ním ďalšia menovka, protiúčet chýba.
    // (Dvojbodka v mene „Firma: s.r.o." menovkou nie je.)
    proti = riadky.slice(iProti + 1).find(Boolean) ?? "";
    if (MENOVKA_SLSP.test(bezDiakritiky(proti).toLowerCase())) return null;
  }
  if (!proti) return null;
  const { iban: protistranaIban, zvysok: poIbane } = ibanNaZaciatku(proti);
  // Lokálne číslo účtu („19-123456/0900 Meno") nie je IBAN — ide do správy, nie do mena.
  const lokalny = protistranaIban ? null : (poIbane ?? "").match(LOKALNY_UCET);
  const cisloUctu = lokalny ? lokalny[1]! : null;
  const protistrana = textPola(lokalny ? (lokalny[2] ?? null) : poIbane, 120);

  const referencia = poleAjNaDalsomRiadku(text, ["Referencia"]);
  const sym = symbolyZReferencie(referencia, { ajBezLomky: true });
  const refText = referencia && !REF_PLATITELA.test(referencia) ? referencia : null;

  // Poznámka: na tom istom riadku alebo v ďalších riadkoch. Zastaví sa na
  // známej menovke (pätička banky, ďalšie pole), na začiatku HTML kópie mailu
  // (opäť nadpis) a najneskôr po 3 riadkoch — aj keď pätička chýba.
  let poznamka: string | null = null;
  const iPozn = holeRiadky.findIndex((r) => /^poznamka\s*:/.test(r));
  if (iPozn >= 0) {
    const naRiadku = riadky[iPozn]!.replace(/^[^:]*:/, "").trim();
    if (naRiadku) poznamka = naRiadku;
    else {
      const dalej: string[] = [];
      for (const r of riadky.slice(iPozn + 1)) {
        if (!r) continue;
        if (MENOVKA_SLSP.test(bezDiakritiky(r).toLowerCase())) break;
        if (r === nadpis) break;
        // Dátum/čas alebo samotná suma s menou = začiatok ďalšej notifikácie.
        if (/^\d{1,2}\.\d{1,2}\.\d{4}(\s+\d{1,2}:\d{2}(:\d{2})?)?$/.test(r)) break;
        const sumaMena = r.match(/^[+\-\u2212]?\s*\d[\d\s.,]*\s*([A-Za-z]{3}|€)$/);
        if (sumaMena && MENY.has(normMena(sumaMena[1]) ?? "")) break;
        dalej.push(r);
        if (dalej.length >= 3) break;
      }
      poznamka = dalej.join(" ") || null;
    }
  }

  // `bank_accounts.balance` = disponibilný zostatok (to, čo klient vidí v banke
  // a aplikácia ukazuje). Pozn.: `zalozPohyb` ho zapisuje aj do `booked_balance`
  // (zaúčtovaný = „Aktuálny zostatok") — notifikácia nesie len jeden zostatok.
  const zost = pole(text, ["Disponibilný zostatok"]) ?? pole(text, ["Aktuálny zostatok"]);
  const zostatokSuma = zost ? sumaAMena(zost) : null;

  return [
    {
      ...PRAZDNA_NOTIFIKACIA,
      jePohyb: true,
      smer,
      suma: s.suma,
      mena: s.mena,
      datum: citajDatum(datumRiadok),
      vs: sym.vs ?? vsZoSpravy(poznamka) ?? vsZoSpravy(refText),
      ks: sym.ks,
      ss: sym.ss,
      sprava: spoj(poznamka, refText, cisloUctu ? `Účet ${cisloUctu}` : null),
      protistrana,
      protistranaIban,
      // Mail nesie len názov účtu („Podnikateľský účet"), nie IBAN.
      ibanUctu: null,
      nazovUctu,
      zostatok:
        zostatokSuma && zostatokSuma.mena === s.mena
          ? citajSumuSoZnamienkom(zost!.replace(/[A-Za-z€]+.*$/, ""))
          : null,
      // Referencia platiteľa nie je jedinečné číslo pohybu — do `referencia` nejde.
    },
  ];
}

/* ---------------- Výber pravidla ---------------- */

const PRAVIDLA: Record<string, (v: VstupPravidla) => Notifikacia[] | null> = {
  tatrabanka: citajTatrabanku,
  csob_sk: citajCsobSk,
  csob_cz: citajCsobCz,
  slsp: citajSlsp,
};

/** Banky, ktoré majú pravidlové čítanie. */
export const BANKY_S_PRAVIDLOM = Object.keys(PRAVIDLA);

/**
 * Prečíta mail pravidlom vybranej banky. Keď banka pravidlo nemá alebo naň
 * mail nesedí, `null` — vtedy ide na rad AI.
 */
export function citajPravidlom(kodBanky: string | null, v: VstupPravidla): Notifikacia[] | null {
  const pravidlo = kodBanky ? PRAVIDLA[kodBanky] : null;
  if (!pravidlo) return null;
  const r = pravidlo(v);
  if (!r || !r.length) return null;
  return r.map((n) => ({
    ...n,
    protistranaIban:
      n.protistranaIban && ibanPlatny(n.protistranaIban)
        ? normIban(n.protistranaIban)
        : n.protistranaIban,
  }));
}

/**
 * Referencia platiteľa „/VS…", „VS…", „/SS…", „/KS…" (aj prázdna „/VS/SS/KS").
 * Za písmenami musí byť číslica, lomka, medzera alebo koniec — „SSP2026…"
 * ani „KSZ-12" referenciou platiteľa nie sú.
 */
export const REF_PLATITELA = /^\s*\/?(VS|SS|KS)(\d|\/|\s|$)/i;

/** Referencia platiteľa s VS: „/VS123", „VS123/SS/KS", „/VS123/KS0308"… */
const MA_VS = /(?:^|[\/\s])VS\d/i;

/** Výsledok poistky — doplnená notifikácia a prečo ju prípadne poslať na kontrolu. */
export type DoplnenieSymbolov = {
  notifikacia: Notifikacia;
  /** Odkiaľ prišli doplnené symboly: pole `referencia` výsledku, riadok „Referencia:" v maile, nikde. */
  zdroj: "referencia" | "riadok" | null;
  /** Nenull = pohyb nezakladať automaticky, mail ide na kontrolu. */
  dovodKontroly: string | null;
};

/** Hodnoty všetkých riadkov „Referencia:" v maile, aj citovaných („> …"). */
function referencieVMaile(text: string): string[] {
  const out: string[] = [];
  for (const r of upravText(text).split("\n")) {
    const bezCitacie = r.replace(/^[\s>]+/, "");
    const v = pole(bezCitacie, ["Referencia platiteľa", "Referencia"]);
    if (v) out.push(v);
  }
  return out;
}

/**
 * Prvý riadok mailu, ktorý ZAČÍNA „Referencia:" / „Referencia platiteľa:"
 * (bez diakritiky aj s ňou); hodnota aj na nasledujúcom riadku. Citované
 * riadky („> Referencia: …") a text kdekoľvek inde sa neberú; pri
 * preposlanom/citovanom maile vyhrá prvý výskyt.
 */
function riadokReferencie(text: string): string | null {
  return poleAjNaDalsomRiadku(upravText(text), ["Referencia platiteľa", "Referencia"]);
}

/**
 * Poistka LEN pre Slovenskú sporiteľňu (P-1038) — pravidlo aj AI. Ostatné
 * banky dostanú notifikáciu nezmenenú (kľúč duplicity ani `zhodnyPohyb` sa im
 * nemení).
 *
 * Keď výsledok nemá VS/SS/KS, doplnia sa zo symbolov platiteľa
 * „/VS1362026/SS/KS" (SS a KS môžu chýbať) — prednostne z poľa `referencia`
 * výsledku, inak (len pri mailoch s jediným pohybom, `text`) z PRVÉHO riadku
 * „Referencia:" v maile. Nikdy nie z celého textu: citovaná alebo preposlaná
 * staršia notifikácia by podstrčila cudzí VS. Keď mail nesie ešte iný /VS…,
 * než aký nesie použitý zdroj, pohyb sa automaticky nezaloží
 * (`dovodKontroly`). Vyplnené sa nikdy neprepíše; SS/KS sa doplnia len zo
 * symbolov s tým istým VS (alebo keď VS chýba).
 *
 * Referencia platiteľa (aj prázdna „/VS/SS/KS") nie je jedinečné číslo
 * pohybu — ako `referencia` by z nej vznikol kľúč `notif:ref:…` a druhá platba
 * s tým istým VS by sa zastavila ako duplicita. Preto sa zahodí a kľúč skladá
 * `referenciaNotifikacie` z dňa, sumy, VS a protistrany.
 */
export function doplnSymbolyPodrobne(
  n: Notifikacia,
  opts: { text?: string | null; kodBanky?: string | null } = {},
): DoplnenieSymbolov {
  if (opts.kodBanky !== "slsp") return { notifikacia: n, zdroj: null, dovodKontroly: null };
  const out: Notifikacia = { ...n };
  let zdroj: DoplnenieSymbolov["zdroj"] = null;
  let dovodKontroly: string | null = null;
  const riadok = opts.text ? riadokReferencie(opts.text) : null;

  let zdrojText: string | null = null;
  if (!n.vs || !n.ss || !n.ks) {
    if (n.referencia && MA_VS.test(n.referencia)) {
      zdrojText = n.referencia;
      zdroj = "referencia";
    } else if (riadok && MA_VS.test(riadok)) {
      zdrojText = riadok;
      zdroj = "riadok";
    }
  }
  if (zdrojText) {
    const sym = symbolyZReferencie(zdrojText, { ajBezLomky: true });
    // SS/KS patria k VS — z cudzej štruktúry (iný VS) sa nepreberajú.
    // MA_VS sedí, ale VS je neplatný (dlhší ako 10 číslic) — nepreberá sa nič.
    const tenIstyVs = sym.vs != null && (!n.vs || symbol(n.vs) === sym.vs);
    if (tenIstyVs) {
      out.vs = n.vs ?? sym.vs;
      out.ss = n.ss ?? sym.ss;
      out.ks = n.ks ?? sym.ks;
    } else zdroj = null;
    // Iný /VS v maile (citovaná/preposlaná notifikácia) — len keď poistka naozaj
    // niečo doplnila; správne prečítaná platba (VS z pravidla) na kontrolu nejde.
    const doplnila = out.vs !== n.vs || out.ss !== n.ss || out.ks !== n.ks;
    if (zdroj && doplnila && opts.text) {
      // Len ostatné riadky „Referencia:" / „Referencia platiteľa:" (aj citované
      // „> Referencia: …") — VS v poznámke platiteľa rozpor nie je.
      const ine = referencieVMaile(opts.text).some((r) => {
        const vs = symbolyZReferencie(r, { ajBezLomky: true }).vs;
        return vs != null && vs !== symbol(out.vs);
      });
      if (ine)
        dovodKontroly =
          "v maile je viac rôznych symbolov /VS… (citovaná alebo preposlaná správa?) — VS over ručne";
    }
  }

  if (n.referencia && REF_PLATITELA.test(n.referencia)) out.referencia = null;
  return { notifikacia: out, zdroj, dovodKontroly };
}
