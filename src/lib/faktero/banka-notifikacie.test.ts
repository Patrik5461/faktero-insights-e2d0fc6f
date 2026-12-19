/**
 * Párovanie cez e-mailové notifikácie banky — čítanie, validácia, duplicity
 * a rozhodnutie „pohyb hneď" vs. „na kontrolu".
 *
 * Ukážky v `__fixtures__/banka-notifikacie/` sú doslovne prevzaté z knižnice
 * tomaj/bank-mails-parser (MIT), https://github.com/tomaj/bank-mails-parser,
 * `tests/fixtures/<banka>/<názov>.txt` (súbor `<banka>_<názov>.txt`). Sú to
 * skutočné notifikácie s anonymizovanými účtami a menami — preto napr. IBAN
 * Tatra banky „SK9812353347235" nemá platnú dĺžku.
 *
 * Výnimka: `slsp_*.txt` majú skutočný tvar notifikácií Slovenskej sporiteľne
 * z 17. 12. 2026 (P-1038), ako ich uložil `banka_notifikacie_maily`, ale mená,
 * účty, poznámky a zostatky sú anonymizované (nie sú to údaje klienta).
 *
 * Ukážky priamo v tomto súbore (podvrh, ručne preposlaný mail, mail pre AI)
 * sú VYROBENÉ podľa popisu, nie skutočné maily.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  adresaNotifikacii,
  citajDatum,
  citajSumu,
  citajSumuSoZnamienkom,
  dkimPodpisaneDomeny,
  ibanPlatny,
  jeRovnakyPohyb,
  kontrolaUctuSlsp,
  bezPohybovZMailu,
  novyTokenNotifikacii,
  overOdosielatela,
  pohybZNotifikacie,
  povodnyOdosielatelZTela,
  PRAZDNA_NOTIFIKACIA,
  referenciaNotifikacie,
  rozhodni,
  tokenNotifikacii,
  ucetSedi,
  udajeVTexte,
  validujNotifikaciu,
  type Notifikacia,
} from "./banka-notifikacie";
import {
  citajPravidlom,
  citajCsobCz,
  citajCsobSk,
  citajSlsp,
  citajTatrabanku,
  doplnSymbolyPodrobne,
  poleAjNaDalsomRiadku,
  symbolyZReferencie,
  pole,
} from "./banka-notifikacie-parsery";
import { notifikaciaZAi } from "./banka-notifikacie-ai";
import { overVlastnyLocalPart } from "./mail-prijem";

const PRIECINOK = path.resolve(import.meta.dirname, "__fixtures__/banka-notifikacie");
const ukazka = (meno: string) => readFileSync(path.join(PRIECINOK, `${meno}.txt`), "utf8");

const AUTH_OK = (domena: string) => ({
  "Authentication-Results": `mx.resend.com; spf=pass smtp.mailfrom=${domena}; dkim=pass header.d=${domena} header.s=s1; dmarc=pass`,
});

describe("adresa pre notifikácie", () => {
  it("token má 16 znakov a dá sa z adresy späť vytiahnuť", () => {
    const t = novyTokenNotifikacii();
    expect(t).toMatch(/^[a-z0-9]{16}$/);
    const a = adresaNotifikacii(t, "doklady.faktero.sk");
    expect(a).toBe(`banka-${t}@doklady.faktero.sk`);
    expect(tokenNotifikacii(a.split("@")[0])).toBe(t);
  });
  it("cudzia alebo skrátená adresa token nemá", () => {
    expect(tokenNotifikacii("banka-abc")).toBeNull();
    expect(tokenNotifikacii("podpora-0123456789abcdef01")).toBeNull();
    expect(tokenNotifikacii("firma-k7f2p9")).toBeNull();
  });
  it("vlastná adresa na doklady si predponu banka- zabrať nesmie", () => {
    expect(overVlastnyLocalPart("banka-moja").ok).toBe(false);
  });
});

describe("čísla, dátumy, IBAN", () => {
  it("sumy v rôznych zápisoch", () => {
    expect(citajSumu("1 234,56")).toBe(1234.56);
    expect(citajSumu("+1150,00")).toBe(1150);
    expect(citajSumu("1.234,56")).toBe(1234.56);
    expect(citajSumu("1,234.56")).toBe(1234.56);
    expect(citajSumu("12,3")).toBe(12.3);
    expect(citajSumu("150,-")).toBe(150);
    expect(citajSumu("1.234")).toBe(1234);
    expect(citajSumu("abc")).toBeNull();
    expect(citajSumuSoZnamienkom("-12,30")).toBe(-12.3);
  });
  it("dátumy", () => {
    expect(citajDatum("6.9.2019")).toBe("2019-09-06");
    expect(citajDatum("19. 10. 2026")).toBe("2026-10-19");
    expect(citajDatum("2026-10-19")).toBe("2026-10-19");
    expect(citajDatum("19 Oct 2026")).toBe("2026-10-19");
    expect(citajDatum("31.2.2026")).toBeNull();
  });
  it("kontrolná číslica IBAN", () => {
    expect(ibanPlatny("SK31 1200 0000 1987 4263 7541")).toBe(true);
    expect(ibanPlatny("SK32 1200 0000 1987 4263 7541")).toBe(false);
    expect(ibanPlatny("CZ65 0800 0000 1920 0014 5399")).toBe(true);
  });
  it("maskované číslo účtu sa porovná podľa konca", () => {
    expect(ucetSedi("SK31 **** 7541", "SK3112000000198742637541")).toBe(true);
    expect(ucetSedi("SK1375000000004019425381", "SK1375000000004019425381")).toBe(true);
    expect(ucetSedi("xxxx9999", "SK3112000000198742637541")).toBe(false);
    expect(ucetSedi(null, "SK3112000000198742637541")).toBeNull();
  });
});

describe("pole zo začiatku riadku", () => {
  it("menovka bez diakritiky a správna hranica", () => {
    const blok = "Účet: 123, CZK\nÚčet protistrany: 999/0100\nČástka: +1,00 CZK";
    expect(pole(blok, ["Účet"])).toBe("123, CZK");
    expect(pole(blok, ["Účet protistrany"])).toBe("999/0100");
    expect(pole(blok, ["castka"])).toBe("+1,00 CZK");
  });
});

describe("Tatra banka (b-mail)", () => {
  it("prijatá platba", () => {
    const [n] = citajTatrabanku({
      predmet: "Kredit na ucte",
      text: ukazka("tatrabanka_notifikacia"),
    })!;
    expect(n).toMatchObject({
      jePohyb: true,
      smer: "kredit",
      suma: 12.31,
      mena: "EUR",
      datum: "2015-01-16",
      vs: "1234056789",
      ss: null,
      ks: null,
      ibanUctu: "SK9812353347235",
      zostatok: 142.11,
    });
    expect(n!.sprava).toContain("test-sprava");
  });
  it("odchádzajúca platba v inej mene: debet a bez zostatku v EUR", () => {
    const [n] = citajTatrabanku({ predmet: null, text: ukazka("tatrabanka_odchadzajuca-platba") })!;
    expect(n).toMatchObject({
      smer: "debet",
      suma: 1243.29,
      mena: "USD",
      vs: "1234056789",
      ss: "9087654321",
      ks: "5428175648",
      zostatok: null,
    });
  });
  it("VS zo štruktúrovanej SEPA referencie, meno nie je symbol", () => {
    const [n] = citajTatrabanku({ predmet: null, text: ukazka("tatrabanka_vs-v-sprave") })!;
    expect(n!.vs).toBe("1234056789");
    expect(n!.sprava).toContain("Firstname Surname");
  });
  it("na cudzí text nesedí", () => {
    expect(citajTatrabanku({ predmet: null, text: "Dobrý deň, posielam faktúru." })).toBeNull();
  });
});

describe("ČSOB SK (Info 24 – Avízo)", () => {
  it("SEPA platba so všetkými údajmi", () => {
    const [n] = citajCsobSk({
      predmet: "ČSOB Info 24 - Avízo",
      text: ukazka("csob-sk_sepa-platba"),
    })!;
    expect(n).toMatchObject({
      smer: "kredit",
      suma: 1150,
      mena: "EUR",
      datum: "2019-09-06",
      vs: "212049000",
      ss: "964",
      ks: "308",
      protistrana: "NOVAK JOZEF",
      protistranaIban: "SK9175000000003020729058",
      ibanUctu: "SK1375000000004019425381",
      zostatok: 14050.7,
      sprava: "Maroko 2019 rodicia",
    });
  });
  it("viac pohybov v jednom maile, nezmyselný blok sa preskočí", () => {
    const r = citajCsobSk({ predmet: null, text: ukazka("csob-sk_viac-transakcii") })!;
    expect(r.map((n) => [n.suma, n.datum])).toEqual([
      [100, "2019-09-06"],
      [200, "2019-09-07"],
    ]);
  });
});

describe("ČSOB CZ (CEB Info)", () => {
  it("došlá platba", () => {
    const [n] = citajCsobCz({
      predmet: "CEB Info: Zaúčtování platby",
      text: ukazka("csob-cz_dosla-platba"),
    })!;
    expect(n).toMatchObject({
      smer: "kredit",
      suma: 1234.56,
      mena: "CZK",
      datum: "2018-09-25",
      vs: "23456789",
      ks: "3456",
      protistrana: "Capi Hnizdo a.s.",
      protistranaIban: "1122334455/9999",
      ibanUctu: "123456789",
      zostatok: 1234567.89,
    });
  });
  it("okamžitá úhrada", () => {
    const [n] = citajCsobCz({ predmet: null, text: ukazka("csob-cz_okamzita-uhrada") })!;
    expect(n).toMatchObject({ suma: 414, vs: "23456789" });
  });
  it("SEPA prevod: suma v mene účtu, referencia ČSOB", () => {
    const [n] = citajCsobCz({ predmet: null, text: ukazka("csob-cz_zahranicna-platba-sepa") })!;
    expect(n).toMatchObject({
      suma: 3581.7,
      mena: "CZK",
      referencia: "9876543210",
      vs: "23456789",
    });
    expect(n!.protistranaIban).toBe("NL56ABNA1234567890");
  });
  it("dva pohyby v jednom maile", () => {
    const r = citajCsobCz({ predmet: null, text: ukazka("csob-cz_viac-transakcii") })!;
    expect(r.map((n) => [n.suma, n.vs])).toEqual([
      [1234.56, "23456789"],
      [987.65, "78787878"],
    ]);
  });
  it("pravidlo sa vyberá podľa banky; banka bez pravidla vráti null (ide AI)", () => {
    expect(
      citajPravidlom("csob_cz", { predmet: null, text: ukazka("csob-cz_dosla-platba") }),
    ).toHaveLength(1);
    expect(
      citajPravidlom("vub", { predmet: null, text: ukazka("csob-cz_dosla-platba") }),
    ).toBeNull();
    expect(
      citajPravidlom(null, { predmet: null, text: ukazka("csob-cz_dosla-platba") }),
    ).toBeNull();
  });
});

describe("Slovenská sporiteľňa (notifikacie@slsp.sk)", () => {
  const prijata = (meno: string, predmet = "Notifikacia - Prijata Okamzita platba") =>
    citajPravidlom("slsp", { predmet, text: ukazka(meno) });

  it("prijatá okamžitá platba — VS z referencie, protistrana a IBAN z jedného riadku", () => {
    const r = prijata("slsp_prijata")!;
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({
      jePohyb: true,
      smer: "kredit",
      suma: 1217.64,
      mena: "EUR",
      datum: "2026-12-17",
      vs: "1362026",
      ss: null,
      ks: null,
      protistrana: "ODBERATEĽ B, s.r.o.",
      protistranaIban: "SK8975000000000123456789",
      ibanUctu: null,
      zostatok: 1500,
      sprava: null,
      referencia: null,
    });
  });

  it("prijatá s poznámkou — poznámka ide do správy", () => {
    const [n] = prijata("slsp_prijata-s-poznamkou")!;
    expect(n).toMatchObject({
      smer: "kredit",
      suma: 92.25,
      vs: "1412026",
      protistrana: "ODBERATEĽ A, S. R. O.",
      protistranaIban: "SK3112000000198742637541",
      zostatok: 1200,
      sprava: "platba-za-fakturu",
    });
  });

  it("ďalšia prijatá", () => {
    const [n] = prijata("slsp_prijata-2")!;
    expect(n).toMatchObject({
      smer: "kredit",
      suma: 138.87,
      vs: "1212026",
      protistrana: "ODBERATEĽ B, s.r.o.",
      protistranaIban: "SK8975000000000123456789",
      zostatok: 1338.87,
    });
  });

  it("odchádzajúca okamžitá platba — mínus je debet, KS z referencie", () => {
    const [n] = prijata("slsp_odchadzajuca", "Notifikacia - Okamzita platba (elektronicky)")!;
    expect(n).toMatchObject({
      smer: "debet",
      suma: 202.95,
      mena: "EUR",
      datum: "2026-12-17",
      vs: "260617",
      ss: null,
      ks: "8",
      protistrana: "ODBERATEL B S.R.O.",
      protistranaIban: "SK8975000000000123456789",
      zostatok: 1135.92,
    });
    expect(pohybZNotifikacie(n!).amount).toBe(-202.95);
  });

  it("referencia bez lomiek je text správy, nie symbol", () => {
    const text = ukazka("slsp_prijata").replace("/VS1362026/SS/KS", "Faktura 2026136");
    const [n] = citajSlsp({ predmet: null, text })!;
    expect(n!.vs).toBeNull();
    expect(n!.sprava).toBe("Faktura 2026136");
  });

  it("kartová platba a cudzí text nesedia — číta AI", () => {
    const karta = ukazka("slsp_odchadzajuca").replace(
      "Okamžitá platba (elektronicky)",
      "Platba kartou",
    );
    expect(citajSlsp({ predmet: null, text: karta })).toBeNull();
    expect(citajSlsp({ predmet: null, text: "Dobrý deň, posielam faktúru." })).toBeNull();
    // Bez znamienka a bez „Prijatá" sa smer nedá určiť.
    const bezSmeru = ukazka("slsp_odchadzajuca").replace("-202,95 EUR", "202,95 EUR");
    expect(citajSlsp({ predmet: null, text: bezSmeru })).toBeNull();
    // Bez protiúčtu to nie je prevod.
    const bezProti = ukazka("slsp_prijata").replace(/Protiúčet:\n.*\n/, "");
    expect(citajSlsp({ predmet: null, text: bezProti })).toBeNull();
  });

  it("smer: „prijat“ len na začiatku nadpisu, neúspešné platby číta AI", () => {
    const nadpis = (n: string, suma = "1217,64 EUR") =>
      ukazka("slsp_prijata").replace("Prijatá Okamžitá platba", n).replace("1217,64 EUR", suma);
    for (const n of [
      "Neprijatá Okamžitá platba",
      "Zamietnutá Okamžitá platba",
      "Odmietnutá platba",
      "Prijatá Okamžitá platba nebola zaúčtovaná",
      "Okamžitá platba prijatá",
    ])
      expect(citajSlsp({ predmet: null, text: nadpis(n) }), n).toBeNull();
    // So zamietnutím ani mínus nepomôže.
    expect(citajSlsp({ predmet: null, text: nadpis("Zamietnutá Okamžitá platba", "-10,00 EUR") })).toBeNull();
    expect(citajSlsp({ predmet: null, text: nadpis("Prijatá platba") })![0]!.smer).toBe("kredit");
  });

  it("poznámka bez pätičky skončí po 3 riadkoch, na menovke a na HTML kópii", () => {
    const zaklad = ukazka("slsp_prijata-s-poznamkou");
    const bezPaticky = zaklad.replace(/\nInformácie o odosielateľovi[\s\S]*$/, "\nriadok2\nriadok3\nriadok4\nriadok5\n");
    expect(citajSlsp({ predmet: null, text: bezPaticky })![0]!.sprava).toBe(
      "platba-za-fakturu riadok2 riadok3",
    );
    // Text + HTML kópia za ním (tak ich spája server) — poznámka sa nezdvojí.
    const sKopiou = zaklad.replace(/\nInformácie o odosielateľovi[\s\S]*$/, "\n") + "\n" + zaklad;
    expect(citajSlsp({ predmet: null, text: sKopiou })![0]!.sprava).toBe("platba-za-fakturu");
    // Prázdny riadok a známa menovka hneď za poznámkou.
    const sMenovkou = zaklad.replace(/\nInformácie o odosielateľovi[\s\S]*$/, "\nIČO: 00 151 653\n");
    expect(citajSlsp({ predmet: null, text: sMenovkou })![0]!.sprava).toBe("platba-za-fakturu");
  });

  it("referencia s hodnotou na ďalšom riadku", () => {
    const text = ukazka("slsp_prijata").replace("Referencia: /VS1362026/SS/KS", "Referencia:\n/VS1362026/SS/KS");
    expect(citajSlsp({ predmet: null, text })![0]).toMatchObject({ vs: "1362026", sprava: null });
  });

  it("zostatok = disponibilný (bank_accounts.balance), aktuálny len ako náhrada", () => {
    const text = ukazka("slsp_prijata").replace("Disponibilný zostatok: 1500,00 EUR", "Disponibilný zostatok: 1400,00 EUR");
    expect(citajSlsp({ predmet: null, text })![0]!.zostatok).toBe(1400);
    const bezDisp = ukazka("slsp_prijata").replace(/Disponibilný zostatok: .*\n/, "");
    expect(citajSlsp({ predmet: null, text: bezDisp })![0]!.zostatok).toBe(1500);
  });

  it("poznámka sa zastaví na dátume alebo sume s menou", () => {
    const zaklad = ukazka("slsp_prijata-s-poznamkou").replace(/\nInformácie o odosielateľovi[\s\S]*$/, "\n");
    expect(citajSlsp({ predmet: null, text: zaklad + "17.12.2026 15:00:01\nnieco\n" })![0]!.sprava).toBe("platba-za-fakturu");
    expect(citajSlsp({ predmet: null, text: zaklad + "-12,50 EUR\nnieco\n" })![0]!.sprava).toBe("platba-za-fakturu");
  });

  it("IBAN s medzerami: najkratší s dĺžkou krajiny; neplatný sa do mena nedostane", () => {
    const zaklad = ukazka("slsp_prijata-s-poznamkou");
    // Meno začína skupinou, ktorá by sa dala prilepiť — SK má presne 24 znakov.
    const sCislom = zaklad.replace("SK3112000000198742637541 ODBERATEĽ A, S. R. O.", "SK31 1200 0000 1987 4263 7541 12 AB s.r.o.");
    expect(citajSlsp({ predmet: null, text: sCislom })![0]).toMatchObject({
      protistranaIban: "SK3112000000198742637541",
      protistrana: "12 AB s.r.o.",
    });
    // Neplatná kontrolná číslica — IBAN null, skupiny s číslicami nie sú meno.
    const zly = zaklad.replace("SK3112000000198742637541", "SK32 1200 0000 1987 4263 7541");
    expect(citajSlsp({ predmet: null, text: zly })![0]).toMatchObject({
      protistranaIban: null,
      protistrana: "ODBERATEĽ A, S. R. O.",
    });
  });

  it("len známe nadpisy (whitelist), smer podľa nadpisu a znamienka", () => {
    const s = (nadpis: string, suma = "1217,64 EUR") =>
      citajSlsp({
        predmet: null,
        text: ukazka("slsp_prijata").replace("Prijatá Okamžitá platba", nadpis).replace("1217,64 EUR", suma),
      });
    expect(s("Prijatá platba")![0]!.smer).toBe("kredit");
    expect(s("Prijatá úhrada")![0]!.smer).toBe("kredit");
    expect(s("Platba (elektronicky)", "-5,00 EUR")![0]!.smer).toBe("debet");
    expect(s("Odoslaná Okamžitá platba", "-5,00 EUR")![0]!.smer).toBe("debet");
    expect(s("Odchádzajúca platba", "+5,00 EUR")).toBeNull();
    expect(s("Odoslaná platba", "5,00 EUR")).toBeNull();
    for (const n of ["Upozornenie na platbu", "Platba kartou", "Inkaso", "Platba nebola prijatá", "Prijatá platba kartou"])
      expect(s(n), n).toBeNull();
  });

  it("poznámka: suma s neznámou menou nie je zarážka, so skutočnou áno", () => {
    const zaklad = ukazka("slsp_prijata-s-poznamkou").replace(/\nInformácie o odosielateľovi[\s\S]*$/, "\n");
    expect(citajSlsp({ predmet: null, text: zaklad + "12 KUS\n" })![0]!.sprava).toBe("platba-za-fakturu 12 KUS");
    expect(citajSlsp({ predmet: null, text: zaklad + "12 CZK\n" })![0]!.sprava).toBe("platba-za-fakturu");
  });

  it("protiúčet: dvojbodka v mene, menovka na ďalšom riadku", () => {
    const zaklad = ukazka("slsp_prijata");
    const sDvojbodkou = zaklad.replace("Protiúčet:\nSK8975000000000123456789 ODBERATEĽ B, s.r.o.", "Protiúčet: Firma: Obchod s.r.o.");
    expect(citajSlsp({ predmet: null, text: sDvojbodkou })![0]!.protistrana).toBe("Firma: Obchod s.r.o.");
    const bezHodnoty = zaklad.replace("SK8975000000000123456789 ODBERATEĽ B, s.r.o.\n", "");
    expect(citajSlsp({ predmet: null, text: bezHodnoty })).toBeNull();
  });

  it("lokálne číslo účtu protiúčtu sa odreže z mena a ide do správy", () => {
    for (const ucet of ["123456789/0800", "19-123456/0900"]) {
      const text = ukazka("slsp_prijata").replace("SK8975000000000123456789", ucet);
      const [n] = citajSlsp({ predmet: null, text })!;
      expect(n).toMatchObject({ protistrana: "ODBERATEĽ B, s.r.o.", protistranaIban: null, sprava: `Účet ${ucet}` });
    }
  });

  it("názov účtu z mailu ide do notifikácie", () => {
    expect(citajSlsp({ predmet: null, text: ukazka("slsp_prijata") })![0]!.nazovUctu).toBe("Podnikateľský účet");
  });

  it("menovky bez diakritiky, veľkými aj v rozloženom tvare (NFD)", () => {
    const zaklad = ukazka("slsp_prijata-s-poznamkou");
    for (const [proti, pozn] of [
      ["Protiucet:", "Poznamka:"],
      ["PROTIÚČET:", "POZNÁMKA:"],
      ["Protiúčet:".normalize("NFD"), "Poznámka:".normalize("NFD")],
    ]) {
      const text = zaklad.replace("Protiúčet:", proti!).replace("Poznámka:", pozn!);
      expect(citajSlsp({ predmet: null, text })![0], proti).toMatchObject({
        protistranaIban: "SK3112000000198742637541",
        sprava: "platba-za-fakturu",
      });
    }
  });

  it("IBAN protiúčtu aj s medzerami po štvoriciach", () => {
    const text = ukazka("slsp_prijata-s-poznamkou").replace(
      "SK3112000000198742637541",
      "SK31 1200 0000 1987 4263 7541",
    );
    const [n] = citajSlsp({ predmet: null, text })!;
    expect(n).toMatchObject({
      protistranaIban: "SK3112000000198742637541",
      protistrana: "ODBERATEĽ A, S. R. O.",
    });
  });
});

describe("SLSP: viac účtov firmy v SLSP", () => {
  const a = { id: "a", iban: "SK3109000000000123456789", name: "Podnikateľský účet" };
  const b = { id: "b", iban: "SK1209000000000987654321", name: "Sporiaci" };
  const tb = { id: "t", iban: "SK3111000000002612345678", name: "Podnikateľský účet" };

  it("účet bez IBAN sa ráta ako možný účet v SLSP", () => {
    const bezIban = { id: "x", iban: null, name: "Hotovostný" };
    const dovod = /viac účtov v SLSP/;
    expect(kontrolaUctuSlsp({ kodBanky: "slsp", nazovUctu: "Bežný", ucetAdresy: a, uctyFirmy: [a, bezIban] })).toMatch(dovod);
    expect(kontrolaUctuSlsp({ kodBanky: "slsp", nazovUctu: null, ucetAdresy: a, uctyFirmy: [a, bezIban, tb] })).toMatch(dovod);
    // Názov jednoznačne patrí účtu adresy — bez kontroly.
    expect(
      kontrolaUctuSlsp({ kodBanky: "slsp", nazovUctu: "Podnikateľský účet", ucetAdresy: a, uctyFirmy: [a, bezIban] }),
    ).toBeNull();
    // Len jeden možný účet (bez IBAN) a ostatné v iných bankách — bez zmeny.
    expect(kontrolaUctuSlsp({ kodBanky: "slsp", nazovUctu: null, ucetAdresy: bezIban, uctyFirmy: [bezIban, tb] })).toBeNull();
  });

  it("jeden účet v SLSP (aj s účtami v iných bankách) — bez zmeny", () => {
    expect(kontrolaUctuSlsp({ kodBanky: "slsp", nazovUctu: null, ucetAdresy: a, uctyFirmy: [a, tb] })).toBeNull();
  });

  it("iná banka — bez zmeny", () => {
    expect(kontrolaUctuSlsp({ kodBanky: "tatrabanka", nazovUctu: null, ucetAdresy: a, uctyFirmy: [a, b] })).toBeNull();
  });

  it("viac účtov v SLSP — názov jednoznačne zodpovedá účtu adresy", () => {
    expect(
      kontrolaUctuSlsp({ kodBanky: "slsp", nazovUctu: "Podnikatelsky  ucet", ucetAdresy: a, uctyFirmy: [a, b, tb] }),
    ).toBeNull();
  });

  it("viac účtov v SLSP — nejednoznačné alebo iný účet ide na kontrolu", () => {
    const dovod = /viac účtov v SLSP/;
    // Bez názvu.
    expect(kontrolaUctuSlsp({ kodBanky: "slsp", nazovUctu: null, ucetAdresy: a, uctyFirmy: [a, b] })).toMatch(dovod);
    // Názov patrí inému účtu ako adresa.
    expect(kontrolaUctuSlsp({ kodBanky: "slsp", nazovUctu: "Sporiaci", ucetAdresy: a, uctyFirmy: [a, b] })).toMatch(dovod);
    // Neznámy názov.
    expect(kontrolaUctuSlsp({ kodBanky: "slsp", nazovUctu: "Bežný účet", ucetAdresy: a, uctyFirmy: [a, b] })).toMatch(dovod);
    // Dva účty s rovnakým názvom.
    const a2 = { ...b, name: "Podnikateľský účet" };
    expect(
      kontrolaUctuSlsp({ kodBanky: "slsp", nazovUctu: "Podnikateľský účet", ucetAdresy: a, uctyFirmy: [a, a2] }),
    ).toMatch(dovod);
  });
});

describe("poistka: VS/SS/KS z referencie (len SLSP, pravidlo aj AI)", () => {
  const zaklad: Notifikacia = {
    ...PRAZDNA_NOTIFIKACIA,
    jePohyb: true,
    smer: "kredit",
    suma: 1217.64,
    mena: "EUR",
    datum: "2026-12-17",
  };
  const slsp = (n: Notifikacia, text?: string | null) =>
    doplnSymbolyPodrobne(n, { text, kodBanky: "slsp" });

  it("ostatné banky aj AI inej banky — výstup identický s pôvodným (bez poistky)", () => {
    const vstupy: Notifikacia[] = [
      { ...zaklad, referencia: "/VS1362026/SS/KS" },
      { ...zaklad, referencia: "/VS/SS/KS" },
      { ...zaklad, vs: "999", referencia: "ABC-123" },
      ...citajPravidlom("tatrabanka", { predmet: null, text: ukazka("tatrabanka_notifikacia") })!,
    ];
    for (const kod of ["tatrabanka", "csob_sk", "csob_cz", "vub", null]) {
      for (const n of vstupy) {
        const d = doplnSymbolyPodrobne(n, { text: ukazka("slsp_prijata"), kodBanky: kod });
        expect(d.notifikacia).toBe(n);
        expect(d.dovodKontroly).toBeNull();
        expect(referenciaNotifikacie(d.notifikacia)).toBe(referenciaNotifikacie(n));
      }
    }
  });

  it("doplní chýbajúce symboly z referencie AI a referenciu platiteľa zahodí", () => {
    const n = slsp({ ...zaklad, referencia: "/VS1362026/SS/KS" }).notifikacia;
    expect(n).toMatchObject({ vs: "1362026", ss: null, ks: null, referencia: null });
    expect(referenciaNotifikacie(n)).not.toMatch(/^notif:ref:/);
    const m = slsp({ ...zaklad, referencia: "/VS260617/SS12/KS0008" }).notifikacia;
    expect(m).toMatchObject({ vs: "260617", ss: "12", ks: "8", referencia: null });
  });

  it("zahodí každú referenciu platiteľa, aj prázdnu a bez lomky; bankovú nechá", () => {
    for (const ref of ["/VS/SS/KS", "/SS12/KS0308", "/KS0308", "VS123/SS/KS", " vs123"])
      expect(slsp({ ...zaklad, referencia: ref }).notifikacia.referencia, ref).toBeNull();
    expect(slsp({ ...zaklad, referencia: "ABC-123" }).notifikacia.referencia).toBe("ABC-123");
  });

  it("vyplnené neprepíše; SS/KS len zo symbolov s tým istým VS", () => {
    const n = slsp({ ...zaklad, vs: "999", ks: "308", referencia: "/VS1362026/SS5/KS0008" }).notifikacia;
    expect(n).toMatchObject({ vs: "999", ss: null, ks: "308" });
    const m = slsp({ ...zaklad, vs: "01362026", ks: "308", referencia: "/VS1362026/SS5/KS0008" }).notifikacia;
    expect(m).toMatchObject({ vs: "01362026", ss: "5", ks: "308" });
  });

  it("symboly bez /SS alebo /KS („/VS123/KS0308“, „/VS123/SS456“)", () => {
    expect(slsp({ ...zaklad, referencia: "/VS123/KS0308" }).notifikacia).toMatchObject({ vs: "123", ss: null, ks: "308" });
    expect(slsp({ ...zaklad, referencia: "/VS123/SS456" }).notifikacia).toMatchObject({ vs: "123", ss: "456", ks: null });
    const d = slsp(zaklad, "Referencia: /VS4455/KS0558\nPoznámka:");
    expect(d.notifikacia).toMatchObject({ vs: "4455", ks: "558" });
    expect(d.zdroj).toBe("riadok");
  });

  it("bez referencie vezme symboly z prvého riadku „Referencia:“ v maile", () => {
    const d = slsp(zaklad, ukazka("slsp_prijata"));
    expect(d.notifikacia.vs).toBe("1362026");
    expect(d.zdroj).toBe("riadok");
    expect(d.dovodKontroly).toBeNull();
    // Text + HTML kópia s tým istým VS nie je rozpor.
    expect(slsp(zaklad, ukazka("slsp_prijata") + "\n" + ukazka("slsp_prijata")).dovodKontroly).toBeNull();
    // Riadok „Referencia platiteľa:" tiež.
    expect(slsp(zaklad, "Referencia platitela: /VS777/SS/KS0308").notifikacia).toMatchObject({ vs: "777", ks: "308" });
  });

  it("referencia s hodnotou na ďalšom riadku; pod ňou známa menovka = nič", () => {
    expect(slsp(zaklad, "Referencia:\n\n/VS7788/SS/KS\nPoznámka:").notifikacia.vs).toBe("7788");
    expect(slsp(zaklad, "Referencia:\nPoznámka: /VS1/SS/KS").notifikacia.vs).toBeNull();
  });

  it("citovanú / preposlanú staršiu notifikáciu nečíta; iný /VS v maile ide na kontrolu", () => {
    const citovany = "Dobrý deň, posielam.\n> Referencia: /VS999111/SS/KS\nPlatba /VS888222/SS/KS";
    const d = slsp(zaklad, citovany);
    expect(d.notifikacia.vs).toBeNull();
    expect(d.dovodKontroly).toBeNull();
    const zmes = ukazka("slsp_prijata") + "\n\n> Referencia: /VS555000/SS/KS\n";
    // Zdroj riadok.
    const e = slsp(zaklad, zmes);
    expect(e.notifikacia.vs).toBe("1362026");
    expect(e.dovodKontroly).toMatch(/viac rôznych symbolov/);
    // Zdroj referencia od AI.
    const f = slsp({ ...zaklad, referencia: "/VS1362026/SS/KS" }, zmes);
    expect(f.zdroj).toBe("referencia");
    expect(f.dovodKontroly).toMatch(/viac rôznych symbolov/);
    // VS (aj SS/KS) už prečítalo pravidlo, poistka nič nedoplnila — nie na kontrolu.
    const [n] = citajPravidlom("slsp", { predmet: null, text: zmes })!;
    expect(slsp(n!, zmes).dovodKontroly).toBeNull();
    // Poistka doplnila KS (VS už bol) a v maile je iný /VS — na kontrolu.
    const h = slsp({ ...zaklad, vs: "1362026" }, ukazka("slsp_prijata").replace("/VS1362026/SS/KS", "/VS1362026/SS/KS0308") + "\n> Referencia: /VS555000/SS/KS\n");
    expect(h.notifikacia.ks).toBe("308");
    expect(h.dovodKontroly).toMatch(/viac rôznych symbolov/);
  });

  it("správne prečítaná platba s /VS v poznámke nejde na kontrolu", () => {
    const text = ukazka("slsp_prijata-s-poznamkou").replace("platba-za-fakturu", "doplatok k /VS999888/SS/KS");
    const [n] = citajPravidlom("slsp", { predmet: null, text })!;
    expect(n!.vs).toBe("1412026");
    const d = slsp(n!, text);
    expect(d.notifikacia).toMatchObject({ vs: "1412026" });
    expect(d.dovodKontroly).toBeNull();
  });

  it("iný VS v maile aj bez lomky („VS555000“) ide na kontrolu", () => {
    const zmes = ukazka("slsp_prijata") + "\n\n> Referencia: VS555000/SS/KS\n";
    expect(slsp(zaklad, zmes).dovodKontroly).toMatch(/viac rôznych symbolov/);
    // „VSEOBECNE" ani „ABCVS1" nie je VS.
    const ok = ukazka("slsp_prijata") + "\nVSEOBECNE ABCVS555\n";
    expect(slsp(zaklad, ok).dovodKontroly).toBeNull();
  });

  it("VS dlhší ako 10 číslic v referencii — nepreberie nič (ani SS/KS)", () => {
    const d = slsp({ ...zaklad, referencia: "/VS12345678901/SS12/KS0308" });
    expect(d.zdroj).toBeNull();
    expect(d.notifikacia).toMatchObject({ vs: null, ss: null, ks: null });
  });

  it("referencia na ďalšom riadku len keď vyzerá ako referencia", () => {
    const p = (t: string) => poleAjNaDalsomRiadku(t, ["Referencia"]);
    expect(p("Referencia:\n/VS1/SS/KS")).toBe("/VS1/SS/KS");
    expect(p("Referencia:\nFaktura 2026136")).toBe("Faktura 2026136");
    expect(p("Referencia:\nPoznámka:")).toBeNull();
    expect(p("Referencia:\nNieco: ine")).toBeNull();
    expect(p("Referencia:\nPrijatá Okamžitá platba")).toBeNull();
    expect(p("Referencia:\n17.12.2026 14:21:42")).toBeNull();
  });

  it("VS999 v poznámke platiteľa nie je rozpor, aj keď poistka dopĺňa", () => {
    const text = ukazka("slsp_prijata-s-poznamkou").replace("platba-za-fakturu", "VS999 a /VS999888/SS/KS");
    const d = slsp(zaklad, text);
    expect(d.notifikacia.vs).toBe("1412026");
    expect(d.zdroj).toBe("riadok");
    expect(d.dovodKontroly).toBeNull();
  });

  it("úvodné nuly v referencii Tatra banky a ČSOB SK", () => {
    const tb = ukazka("tatrabanka_notifikacia").replace("/VS1234056789/SS/KS", "/VS00001234056789/SS/KS");
    expect(citajPravidlom("tatrabanka", { predmet: null, text: tb })![0]!.vs).toBe("1234056789");
    const tbDlhy = ukazka("tatrabanka_notifikacia").replace("/VS1234056789/SS/KS", "/VS12340567891/SS/KS");
    expect(citajPravidlom("tatrabanka", { predmet: null, text: tbDlhy })![0]!.vs).toBeNull();
    const csob = ukazka("csob-sk_sepa-platba").replace("/VS212049000/SS964/KS0308", "/VS000212049000/SS0964/KS000308");
    expect(citajPravidlom("csob_sk", { predmet: null, text: csob })![0]).toMatchObject({ vs: "212049000", ss: "964", ks: "308" });
  });

  it("úvodné nuly symbolu sa odrežú pred kontrolou dĺžky", () => {
    expect(symbolyZReferencie("/VS000001234567/SS0000000000012/KS0308")).toEqual({ vs: "1234567", ss: "12", ks: "308" });
    expect(symbolyZReferencie("/VS00012345678901")).toEqual({ vs: null, ss: null, ks: null });
    expect(slsp({ ...zaklad, referencia: "/VS000001234567/SS/KS" }).notifikacia.vs).toBe("1234567");
  });

  it("symbol dlhší ako 10 číslic je null, nie orezaný", () => {
    expect(symbolyZReferencie("/VS12345678901/SS/KS0308")).toEqual({ vs: null, ss: null, ks: "308" });
    expect(symbolyZReferencie("/VS1234567890/SS12345678901")).toEqual({ vs: "1234567890", ss: null, ks: null });
    expect(slsp({ ...zaklad, referencia: "/VS12345678901/SS/KS" }).notifikacia.vs).toBeNull();
  });

  it("referencia platiteľa aj bez úvodnej lomky; „SSP2026…“ nie je symbol", () => {
    expect(slsp({ ...zaklad, referencia: "VS123/SS/KS0308" }).notifikacia).toMatchObject({ vs: "123", ks: "308", referencia: null });
    expect(slsp({ ...zaklad, referencia: "VS123 KS0308" }).notifikacia).toMatchObject({ vs: "123", ks: "308", referencia: null });
    expect(slsp({ ...zaklad, referencia: "VS" }).notifikacia.referencia).toBeNull();
    for (const ref of ["SSP2026-0042", "KSZ-12", "VSEOBECNA PLATBA", "ABCVS123"]) {
      const d = slsp({ ...zaklad, referencia: ref });
      expect(d.notifikacia, ref).toMatchObject({ vs: null, ss: null, ks: null, referencia: ref });
    }
    // Pravidlo SLSP: referencia bez lomky je symbol, nie text správy.
    const text = ukazka("slsp_prijata").replace("/VS1362026/SS/KS", "VS1362026/SS/KS");
    expect(citajSlsp({ predmet: null, text })![0]).toMatchObject({ vs: "1362026", sprava: null });
    const ssp = ukazka("slsp_prijata").replace("/VS1362026/SS/KS", "SSP2026-0042");
    expect(citajSlsp({ predmet: null, text: ssp })![0]).toMatchObject({ vs: null, sprava: "SSP2026-0042" });
  });

  it("všetky štyri skutočné odpovede AI z 17. 12. dostanú VS", () => {
    const ai = [
      ["/VS1412026/SS/KS", "1412026"],
      ["/VS260617/SS/KS0008", "260617"],
      ["/VS1212026/SS/KS", "1212026"],
      ["/VS1362026/SS/KS", "1362026"],
    ] as const;
    for (const [ref, vs] of ai) {
      const n = notifikaciaZAi({
        je_pohyb: true,
        smer: "kredit",
        suma: "1217,64",
        mena: "EUR",
        datum: "2026-12-17",
        variabilny_symbol: null,
        referencia: ref,
      })!;
      expect(slsp(n).notifikacia).toMatchObject({ vs, referencia: null });
    }
  });
});

describe("overenie odosielateľa", () => {
  it("DKIM podpis domény banky = overené", () => {
    const o = overOdosielatela({
      from: "b-mail <b-mail@tatrabanka.sk>",
      headers: AUTH_OK("tatrabanka.sk"),
    });
    expect(o.stav).toBe("overene");
    expect(o.banka?.kod).toBe("tatrabanka");
  });
  it("From banky, ale podpis cudzej domény = nepodpísané", () => {
    const o = overOdosielatela({ from: "AdminTBS@csob.sk", headers: AUTH_OK("zly.example") });
    expect(o.stav).toBe("nepodpisane");
  });
  it("bez Authentication-Results = nepodpísané", () => {
    expect(overOdosielatela({ from: "AdminTBS@csob.sk", headers: {} }).stav).toBe("nepodpisane");
  });
  it("podobná doména nie je banka", () => {
    expect(
      overOdosielatela({ from: "x@csob.sk.example.com", headers: AUTH_OK("csob.sk.example.com") })
        .stav,
    ).toBe("nezname");
    expect(overOdosielatela({ from: "x@notcsob.sk", headers: AUTH_OK("notcsob.sk") }).stav).toBe(
      "nezname",
    );
  });
  it("poddoména banky prejde", () => {
    expect(
      overOdosielatela({ from: "info@notify.csob.cz", headers: AUTH_OK("csob.cz") }).stav,
    ).toBe("overene");
  });
  it("podvrhnutá Authentication-Results pod našou sa neberie", () => {
    const headers = {
      "Authentication-Results": [
        "mx.resend.com; spf=fail; dkim=none",
        "mx.resend.com; dkim=pass header.d=csob.sk",
      ],
    };
    expect(overOdosielatela({ from: "AdminTBS@csob.sk", headers }).stav).toBe("nepodpisane");
    const sId = {
      "Authentication-Results": [
        "zly.example; dkim=pass header.d=csob.sk",
        "inbound.resend.com; dkim=fail",
      ],
    };
    expect(
      overOdosielatela({ from: "AdminTBS@csob.sk", headers: sId, authservId: "inbound.resend.com" })
        .stav,
    ).toBe("nepodpisane");
    expect(
      overOdosielatela({
        from: "AdminTBS@csob.sk",
        headers: AUTH_OK("csob.sk"),
        authservId: "mx.resend.com",
      }).stav,
    ).toBe("overene");
  });
  it("DKIM domény z header.i", () => {
    expect(dkimPodpisaneDomeny("dkim=pass header.i=@kb.cz; spf=pass")).toEqual(["kb.cz"]);
  });
  it("ručne preposlaný mail: pôvodný odosielateľ z tela, ale len na výber pravidla", () => {
    // VYROBENÉ: tvar preposlania z Gmailu.
    const text = `Pozri\n\n---------- Forwarded message ---------\nFrom: ČSOB <AdminTBS@csob.sk>\nDate: Mon, 6 Sep 2019\nSubject: ČSOB Info 24 - Avízo\n\n${ukazka("csob-sk_sepa-platba")}`;
    expect(povodnyOdosielatelZTela(text)).toBe("admintbs@csob.sk");
    expect(
      overOdosielatela({ from: "Jana <jana@gmail.com>", headers: AUTH_OK("gmail.com") }).stav,
    ).toBe("nezname");
  });
});

const DNES = "2019-09-10";
/** IBAN v ukážke je anonymizovaný (bez platnej kontrolnej číslice), tak ho nahradíme platným. */
const PLATNY_IBAN = "SK3112000000198742637541";
function zakladna(): Notifikacia {
  return {
    ...citajCsobSk({ predmet: null, text: ukazka("csob-sk_sepa-platba") })![0]!,
    protistranaIban: PLATNY_IBAN,
  };
}

describe("validácia", () => {
  it("platný pohyb prejde", () => {
    expect(
      validujNotifikaciu(zakladna(), {
        dnes: DNES,
        menaUctu: "EUR",
        ibanUctu: "SK1375000000004019425381",
      }),
    ).toEqual({ ok: true, problemy: [] });
  });
  it("zlá mena účtu, starý dátum, iný účet, zlý IBAN protistrany", () => {
    const n = { ...zakladna(), protistranaIban: "SK9275000000003020729058" }; // neplatná kontrolná číslica
    const v = validujNotifikaciu(n, {
      dnes: "2020-01-01",
      menaUctu: "CZK",
      ibanUctu: "SK3112000000198742637541",
    });
    expect(v.ok).toBe(false);
    expect(v.problemy.join(" | ")).toMatch(/mena EUR nesedí/);
    expect(v.problemy.join(" | ")).toMatch(/starší než dva mesiace/);
    expect(v.problemy.join(" | ")).toMatch(/inému účtu/);
    expect(v.problemy.join(" | ")).toMatch(/kontrolnú číslicu/);
  });
  it("nulová suma a chýbajúci smer", () => {
    const v = validujNotifikaciu({ ...zakladna(), suma: 0, smer: null }, { dnes: DNES });
    expect(v.problemy).toEqual(
      expect.arrayContaining([
        "chýba suma alebo nie je kladná",
        "nedá sa určiť, či peniaze prišli alebo odišli",
      ]),
    );
  });
  it("dátum v budúcnosti", () => {
    expect(validujNotifikaciu({ ...zakladna(), datum: "2019-09-20" }, { dnes: DNES }).ok).toBe(
      false,
    );
  });
});

describe("duplicity", () => {
  it("rovnaký pohyb dá rovnakú referenciu, iná suma inú", () => {
    const a = zakladna();
    expect(referenciaNotifikacie(a)).toBe(referenciaNotifikacie({ ...a }));
    expect(referenciaNotifikacie(a)).not.toBe(referenciaNotifikacie({ ...a, suma: 1150.01 }));
    expect(referenciaNotifikacie({ ...a, referencia: "9876" })).toBe("notif:ref:9876");
  });
  it("ten istý pohyb z výpisu (deň ± 1, suma, VS)", () => {
    const n = zakladna();
    expect(
      jeRovnakyPohyb(n, {
        booking_date: "2019-09-07",
        amount: 1150,
        variable_symbol: "0212049000",
        counterparty: null,
      }),
    ).toBe(true);
    expect(
      jeRovnakyPohyb(n, {
        booking_date: "2019-09-06",
        amount: 1150,
        variable_symbol: "111",
        counterparty: null,
      }),
    ).toBe(false);
    expect(
      jeRovnakyPohyb(n, {
        booking_date: "2019-09-09",
        amount: 1150,
        variable_symbol: "212049000",
        counterparty: null,
      }),
    ).toBe(false);
    expect(
      jeRovnakyPohyb(n, {
        booking_date: "2019-09-06",
        amount: -1150,
        variable_symbol: "212049000",
        counterparty: null,
      }),
    ).toBe(false);
  });
  it("nahratý výpis preskočí pohyby, ktoré už prišli z e-mailu — každý len raz", () => {
    const vypis = [
      {
        booking_date: "2019-09-06",
        amount: 1150,
        variable_symbol: "212049000",
        counterparty: "NOVAK JOZEF",
        ref: "a",
      },
      {
        booking_date: "2019-09-06",
        amount: 1150,
        variable_symbol: "212049000",
        counterparty: "NOVAK JOZEF",
        ref: "b",
      },
      {
        booking_date: "2019-09-06",
        amount: 20,
        variable_symbol: null,
        counterparty: "Iný",
        ref: "c",
      },
    ];
    const zMailu = [
      {
        booking_date: "2019-09-05",
        amount: 1150,
        variable_symbol: "212049000",
        counterparty: null,
      },
    ];
    expect(bezPohybovZMailu(vypis, zMailu).map((r) => r.ref)).toEqual(["b", "c"]);
  });
  it("riadok pohybu: znamienko podľa smeru, zdroj email", () => {
    const p = pohybZNotifikacie({ ...zakladna(), smer: "debet" });
    expect(p).toMatchObject({
      amount: -1150,
      currency: "EUR",
      variable_symbol: "212049000",
      counterparty: "NOVAK JOZEF",
      zdroj: "email",
    });
    expect(p.description).toContain(`IBAN ${PLATNY_IBAN}`);
    expect(p.transaction_reference.startsWith("notif:")).toBe(true);
  });
});

describe("rozhodnutie: pohyb hneď alebo na kontrolu", () => {
  const overene = overOdosielatela({ from: "AdminTBS@csob.sk", headers: AUTH_OK("csob.sk") });
  const text = ukazka("csob-sk_sepa-platba");
  const ok = { ok: true, problemy: [] };

  it("overená banka + pravidlo + validné = pohyb", () => {
    expect(
      rozhodni({
        overenie: overene,
        sposob: "pravidlo",
        notifikacia: zakladna(),
        validacia: ok,
        text,
      }).akcia,
    ).toBe("pohyb");
  });
  it("podvrh z neznámej domény ide na kontrolu, aj keď sedí všetko", () => {
    // VYROBENÉ: podvrhnutý mail s textom ČSOB z cudzej domény.
    const podvrh = overOdosielatela({
      from: "AdminTBS@csob-sk.com",
      headers: AUTH_OK("csob-sk.com"),
    });
    const r = rozhodni({
      overenie: podvrh,
      sposob: "pravidlo",
      notifikacia: zakladna(),
      validacia: ok,
      text,
    });
    expect(r.akcia).toBe("kontrola");
  });
  it("From banky bez podpisu ide na kontrolu", () => {
    const bez = overOdosielatela({ from: "AdminTBS@csob.sk", headers: {} });
    expect(
      rozhodni({ overenie: bez, sposob: "pravidlo", notifikacia: zakladna(), validacia: ok, text })
        .akcia,
    ).toBe("kontrola");
  });
  it("nevalidné ide na kontrolu s dôvodom", () => {
    const r = rozhodni({
      overenie: overene,
      sposob: "pravidlo",
      notifikacia: zakladna(),
      validacia: { ok: false, problemy: ["chýba mena"] },
      text,
    });
    expect(r).toEqual({ akcia: "kontrola", dovod: "chýba mena" });
  });
  it("AI so sumou, ktorá v texte nie je, ide na kontrolu", () => {
    const r = rozhodni({
      overenie: overene,
      sposob: "ai",
      notifikacia: { ...zakladna(), suma: 1105 },
      validacia: ok,
      text,
    });
    expect(r.akcia).toBe("kontrola");
    expect(
      rozhodni({ overenie: overene, sposob: "ai", notifikacia: zakladna(), validacia: ok, text })
        .akcia,
    ).toBe("pohyb");
  });
  it("mail od banky, ktorý nie je o pohybe", () => {
    const r = rozhodni({
      overenie: overene,
      sposob: "ai",
      notifikacia: { ...PRAZDNA_NOTIFIKACIA },
      validacia: null,
      text: "Nová aplikácia",
    });
    expect(r.akcia).toBe("nie_pohyb");
  });
  it("neprečítaný mail ide na kontrolu", () => {
    expect(
      rozhodni({ overenie: overene, sposob: null, notifikacia: null, validacia: null, text: "" })
        .akcia,
    ).toBe("kontrola");
  });
  it("suma a VS doslovne v texte", () => {
    expect(udajeVTexte(zakladna(), text)).toBe(true);
    expect(udajeVTexte({ ...zakladna(), vs: "999" }, text)).toBe(false);
    expect(
      udajeVTexte({ ...zakladna(), suma: 1234567.89, vs: null }, "Částka: +1 234 567,89 CZK"),
    ).toBe(true);
  });
});

describe("odpoveď AI", () => {
  it("prevod a čistenie", () => {
    const n = notifikaciaZAi({
      je_pohyb: true,
      smer: "kredit",
      suma: "1 234,50",
      mena: "eur",
      datum: "2026-10-18",
      variabilny_symbol: "VS 0042",
      protistrana_meno: "  Novák  s.r.o. ",
      protistrana_iban: "sk31 1200 0000 1987 4263 7541",
      zostatok: "-10,00",
    })!;
    expect(n).toMatchObject({
      jePohyb: true,
      smer: "kredit",
      suma: 1234.5,
      mena: "EUR",
      vs: "42",
      protistrana: "Novák s.r.o.",
      protistranaIban: "SK3112000000198742637541",
      zostatok: -10,
    });
  });
  it("nezmysel = žiadny pohyb", () => {
    const n = notifikaciaZAi({ smer: "hore", suma: "veľa" })!;
    expect(n.jePohyb).toBe(false);
    expect(n.smer).toBeNull();
    expect(n.suma).toBeNull();
    expect(notifikaciaZAi(null)).toBeNull();
  });
});

describe("overOdosielatela — hlavičky ako JSON zoznam od Resendu (P-1038, Gmail preposielanie)", () => {
  const ar = JSON.stringify([
    "amazonses.com; spf=pass (spfCheck: domain of _spf.google.com designates 209.85.218.48 as permitted sender); dkim=pass header.i=@slsp.sk; dmarc=pass header.from=slsp.sk;",
    "mx.google.com; dkim=pass header.i=@slsp.sk header.s=default; spf=pass",
  ]);
  it("prvá hlavička zo zoznamu je naša a podpis SLSP prejde", () => {
    const o = overOdosielatela({ from: "notifikacie@slsp.sk", headers: { "authentication-results": ar }, authservId: "amazonses.com" });
    expect(o.stav).toBe("overene");
  });
  it("podvrhnutá hlavička na druhom mieste nepomôže, keď naša podpis nemá", () => {
    const podvrh = JSON.stringify(["amazonses.com; spf=pass; dkim=fail", "amazonses.com; dkim=pass header.i=@slsp.sk"]);
    const o = overOdosielatela({ from: "notifikacie@slsp.sk", headers: { "authentication-results": podvrh }, authservId: "amazonses.com" });
    expect(o.stav).not.toBe("overene");
  });
  it("text, ktorý nie je JSON, sa berie ako jedna hlavička", () => {
    const o = overOdosielatela({ from: "nonstopbanking@vub.sk", headers: { "authentication-results": "amazonses.com; dkim=pass header.i=@vub.sk;" }, authservId: "amazonses.com" });
    expect(o.stav).toBe("overene");
  });
});

describe("JSON zoznam hlavičiek — ochrana proti podvrhu", () => {
  it("jedna hlavička „[…]“ od odosielateľa neprejde", () => {
    const o = overOdosielatela({ from: "notifikacie@slsp.sk", headers: { "authentication-results": JSON.stringify(["amazonses.com; dkim=pass header.i=@slsp.sk"]) }, authservId: "amazonses.com" });
    expect(o.stav).not.toBe("overene");
  });
  it("zoznam, ktorého prvá položka nie je od nášho servera, neprejde", () => {
    const o = overOdosielatela({ from: "notifikacie@slsp.sk", headers: { "authentication-results": JSON.stringify(["mx.google.com; dkim=pass header.i=@slsp.sk", "amazonses.com; dkim=pass header.i=@slsp.sk"]) }, authservId: "amazonses.com" });
    expect(o.stav).not.toBe("overene");
  });
});

describe("authserv-id musí byť celé slovo", () => {
  it("amazonses.com.utocnik.sk neprejde ako náš server", () => {
    const o = overOdosielatela({ from: "notifikacie@slsp.sk", headers: { "authentication-results": "amazonses.com.utocnik.sk; dkim=pass header.i=@slsp.sk" }, authservId: "amazonses.com" });
    expect(o.stav).not.toBe("overene");
  });
});
