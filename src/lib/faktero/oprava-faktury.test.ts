import { describe, expect, it } from "vitest";
import {
  jePosunSLehotou,
  ponukaPosunuSplatnosti,
  ponukaVs,
  predlzeniePoPosune,
  prehladZmien,
  splatnostPoZmeneVystavenia,
  textPotvrdenia,
  vsNaUlozenieOpravy,
  type UdajePrehladu,
  type VstupPrehladu,
} from "./oprava-faktury";

describe("splatnostPoZmeneVystavenia", () => {
  it("koncept: splatnosť ide s dátumom (doterajšie správanie)", () => {
    expect(
      splatnostPoZmeneVystavenia({ stav: "draft", staryVystavenia: "2026-12-01", novyVystavenia: "2026-12-10", splatnost: "2026-12-15" }),
    ).toBe("2026-12-24");
  });
  it("vystavená, odoslaná aj uhradená: splatnosť sa sama nemení", () => {
    for (const stav of ["issued", "sent", "paid", "overdue"]) {
      expect(
        splatnostPoZmeneVystavenia({ stav, staryVystavenia: "2026-12-01", novyVystavenia: "2026-12-10", splatnost: "2026-12-15" }),
      ).toBe("2026-12-15");
    }
  });
  it("koncept so splatnosťou pred vystavením ju nechá", () => {
    expect(
      splatnostPoZmeneVystavenia({ stav: "draft", staryVystavenia: "2026-12-10", novyVystavenia: "2026-12-20", splatnost: "2026-12-01" }),
    ).toBe("2026-12-01");
  });
});

describe("ponukaPosunuSplatnosti", () => {
  const z = { stav: "sent", povodnyVystavenia: "2026-12-01", povodnaSplatnost: "2026-12-15" };
  it("bez zmeny dátumu nič neponúka", () => {
    expect(ponukaPosunuSplatnosti({ ...z, vystavenia: "2026-12-01", splatnost: "2026-12-15" })).toEqual({ ponuka: null, poSplatnosti: false });
  });
  it("zmena dátumu: ponúkne posun o rovnakú lehotu", () => {
    expect(ponukaPosunuSplatnosti({ ...z, vystavenia: "2026-12-05", splatnost: "2026-12-15" })).toEqual({
      ponuka: { stara: "2026-12-15", nova: "2026-12-19" },
      poSplatnosti: false,
    });
  });
  it("po prijatí ponuky už neponúka", () => {
    expect(ponukaPosunuSplatnosti({ ...z, vystavenia: "2026-12-05", splatnost: "2026-12-19" }).ponuka).toBeNull();
  });
  it("dátum vystavenia po splatnosti zastaví uloženie a ponúkne posun", () => {
    expect(ponukaPosunuSplatnosti({ ...z, vystavenia: "2026-12-20", splatnost: "2026-12-15" })).toEqual({
      ponuka: { stara: "2026-12-15", nova: "2027-01-03" },
      poSplatnosti: true,
    });
  });
  it("splatnosť v deň vystavenia nie je po splatnosti", () => {
    expect(ponukaPosunuSplatnosti({ ...z, vystavenia: "2026-12-15", splatnost: "2026-12-15" }).poSplatnosti).toBe(false);
  });
  it("koncept nič neponúka (splatnosť sa posúva sama)", () => {
    expect(ponukaPosunuSplatnosti({ ...z, stav: "draft", vystavenia: "2026-12-20", splatnost: "2026-12-15" })).toEqual({
      ponuka: null,
      poSplatnosti: false,
    });
  });
  it("rozpísaný (neplatný) dátum nič neponúka", () => {
    expect(ponukaPosunuSplatnosti({ ...z, vystavenia: "", splatnost: "2026-12-15" }).ponuka).toBeNull();
  });
});

describe("jePosunSLehotou", () => {
  const z = { stav: "sent", povodnyVystavenia: "2026-12-01", povodnaSplatnost: "2026-12-15" };
  it("splatnosť posunutá o toľko dní ako vystavenie = posun, nie predĺženie", () => {
    expect(jePosunSLehotou({ ...z, vystavenia: "2026-12-05", splatnost: "2026-12-19" })).toBe(true);
    expect(jePosunSLehotou({ ...z, vystavenia: "2026-11-28", splatnost: "2026-12-12" })).toBe(true);
  });
  it("iná splatnosť = predĺženie (spúšťač ho zapíše)", () => {
    expect(jePosunSLehotou({ ...z, vystavenia: "2026-12-05", splatnost: "2026-12-30" })).toBe(false);
  });
  it("bez zmeny dátumu vystavenia alebo splatnosti nie je posun", () => {
    expect(jePosunSLehotou({ ...z, vystavenia: "2026-12-01", splatnost: "2026-12-20" })).toBe(false);
    expect(jePosunSLehotou({ ...z, vystavenia: "2026-12-05", splatnost: "2026-12-15" })).toBe(false);
  });
  it("koncept nie je posun", () => {
    expect(jePosunSLehotou({ ...z, stav: "draft", vystavenia: "2026-12-05", splatnost: "2026-12-19" })).toBe(false);
  });
});

describe("predlzeniePoPosune", () => {
  it("bez predĺženia ostane prázdne", () => {
    expect(predlzeniePoPosune({}, "2026-12-01", "2026-12-05")).toEqual({ povodna_splatnost: null, predlzene_at: null, predlzil: null });
  });
  it("skoršie predĺženie: pôvodná splatnosť sa posunie, kto a kedy ostáva", () => {
    expect(
      predlzeniePoPosune(
        { povodna_splatnost: "2026-12-15", predlzene_at: "2026-12-10T08:00:00+00:00", predlzil: "u1" },
        "2026-12-01",
        "2026-12-05",
      ),
    ).toEqual({ povodna_splatnost: "2026-12-19", predlzene_at: "2026-12-10T08:00:00+00:00", predlzil: "u1" });
  });
});

describe("variabilný symbol pri oprave", () => {
  it("zmena čísla s vyplneným VS ponúkne zmenu, predvolene sa nemení", () => {
    const a = { vs: "20260001", povodneCislo: "2026-0001", noveCislo: "2026-0002" };
    expect(ponukaVs(a)).toEqual({ zmenaNa: "20260002", doplniSa: null });
    expect(vsNaUlozenieOpravy({ ...a, zmenitVs: false })).toBe("20260001");
    expect(vsNaUlozenieOpravy({ ...a, zmenitVs: true })).toBe("20260002");
  });
  it("prázdny VS sa doplní z čísla a formulár to povie", () => {
    const a = { vs: "  ", povodneCislo: "2026-0001", noveCislo: "2026-0002" };
    expect(ponukaVs(a)).toEqual({ zmenaNa: null, doplniSa: "20260002" });
    expect(vsNaUlozenieOpravy({ ...a, zmenitVs: false })).toBe("20260002");
  });
  it("bez zmeny čísla nič neponúka", () => {
    expect(ponukaVs({ vs: "123", povodneCislo: "2026-0001", noveCislo: "2026-0001" })).toEqual({ zmenaNa: null, doplniSa: null });
  });
  it("VS už sedí s novým číslom — nič neponúka", () => {
    expect(ponukaVs({ vs: "20260002", povodneCislo: "2026-0001", noveCislo: "2026-0002" }).zmenaNa).toBeNull();
  });
  it("číslo bez číslic — nie je čo ponúknuť, zaškrtnutie nič nezmení", () => {
    const a = { vs: "555", povodneCislo: "A", noveCislo: "B" };
    expect(ponukaVs(a).zmenaNa).toBeNull();
    expect(vsNaUlozenieOpravy({ ...a, zmenitVs: true })).toBe("555");
  });
});

describe("prehladZmien", () => {
  const p: UdajePrehladu = {
    cislo: "2026-0001",
    vystavenia: "2026-12-01",
    dodania: "2026-12-01",
    datumDph: "2026-12-01",
    splatnost: "2026-12-15",
    vs: "20260001",
    mena: "EUR",
    odberatel: "Alfa s.r.o.",
    odberatelIco: "12345678",
    zaklad: 100,
    dph: 23,
    spolu: 123,
  };
  const vstup = (n: Partial<UdajePrehladu>, x: Partial<VstupPrehladu> = {}): VstupPrehladu => ({
    povodne: p,
    nove: { ...p, ...n },
    odberatelZmeneny: false,
    posunSLehotou: false,
    domacaMena: "EUR",
    kurzAutomaticky: true,
    upozorneniaOdberatela: [],
    efakturaOdoslana: false,
    ...x,
  });

  it("bez zmeny je prehľad prázdny (uloží sa bez okna)", () => {
    expect(prehladZmien(vstup({}))).toEqual({ zmeny: [], odvodene: [] });
  });
  it("sumy sa porovnávajú na centy", () => {
    expect(prehladZmien(vstup({ spolu: 123.004 })).zmeny).toEqual([]);
  });
  it("vymenuje zmenené polia staré → nové", () => {
    const r = prehladZmien(
      vstup({ cislo: "2026-0002", vystavenia: "2026-12-05", splatnost: "2026-12-19", vs: "20260002" }, { posunSLehotou: true }),
    );
    expect(r.zmeny).toEqual([
      { kluc: "Číslo faktúry: {stary} → {novy}", parametre: { stary: "2026-0001", novy: "2026-0002" } },
      { kluc: "Dátum vystavenia: {stary} → {novy}", parametre: { stary: "1. 12. 2026", novy: "5. 12. 2026" } },
      { kluc: "Splatnosť: {stara} → {nova} (lehota ostáva rovnaká)", parametre: { stara: "15. 12. 2026", nova: "19. 12. 2026" } },
      { kluc: "Variabilný symbol: {stary} → {novy}", parametre: { stary: "20260001", novy: "20260002" } },
    ]);
    expect(r.odvodene.map((o) => o.kluc)).toEqual([
      "PDF faktúry sa vytvorí znova — odberateľovi pošlite nové.",
      "Automatické členenie DPH, KV a predkontácia sa prepočítajú (ručne zadané ostanú).",
    ]);
  });
  it("cudzia mena a nový DUZP: upozorní na prepočet kurzu", () => {
    const pp = { ...p, mena: "USD" };
    const r = prehladZmien({ ...vstup({}), povodne: pp, nove: { ...pp, dodania: "2026-12-10" } });
    expect(r.zmeny[0].kluc).toBe("Dátum dodania: {stary} → {novy}");
    expect(r.odvodene[0]).toEqual({
      kluc: "Kurz {mena} sa prepočíta k novému dňu dodania {den} (kurz ECB/ČNB) a s ním aj sumy v {domaca}.",
      parametre: { mena: "USD", den: "10. 12. 2026", domaca: "EUR" },
    });
  });
  it("kurz z importu alebo nemecká firma: len výzva skontrolovať kurz", () => {
    const pp = { ...p, mena: "USD" };
    const r = prehladZmien({ ...vstup({}, { kurzAutomaticky: false }), povodne: pp, nove: { ...pp, dodania: "2026-12-10" } });
    expect(r.odvodene[0].kluc).toBe("Skontrolujte kurz {mena} k novému dňu dodania {den} — sumy v {domaca} sa prepočítajú.");
  });
  it("cudzia mena a iné sumy pri rovnakom dni: prepočet pôvodným kurzom", () => {
    const pp = { ...p, mena: "USD" };
    const r = prehladZmien({ ...vstup({}), povodne: pp, nove: { ...pp, spolu: 150, dph: 28.05, zaklad: 121.95 } });
    expect(r.zmeny.map((z) => z.kluc)).toEqual(["Spolu s DPH: {stara} → {nova}", "DPH: {stara} → {nova}"]);
    expect(r.odvodene[0].kluc).toBe("Sumy v {domaca} sa prepočítajú pôvodným kurzom.");
  });
  it("zmena meny: kurz sa načíta nanovo", () => {
    const r = prehladZmien(vstup({ mena: "CZK" }));
    expect(r.zmeny.map((z) => z.kluc)).toEqual(["Mena: {stara} → {nova}", "Spolu s DPH: {stara} → {nova}"]);
    expect(r.odvodene[0].kluc).toBe("Kurz {mena} sa načíta nanovo a prepočítajú sa sumy v {domaca}.");
  });
  it("česká firma v CZK kurz nerieši", () => {
    const pp = { ...p, mena: "CZK" };
    const r = prehladZmien({ ...vstup({}, { domacaMena: "CZK" }), povodne: pp, nove: { ...pp, dodania: "2026-12-10" } });
    expect(r.odvodene.some((o) => o.kluc.startsWith("Kurz"))).toBe(false);
  });
  it("iný odberateľ a jeho upozornenia; eFaktúra sa neopakuje", () => {
    const ef = "Faktúra už odišla cez eFaktúru pôvodnému odberateľovi — v jeho systéme ostane. Správne je vystaviť dobropis a novú faktúru.";
    const r = prehladZmien(
      vstup(
        { odberatel: "Beta a.s.", odberatelIco: "" },
        { odberatelZmeneny: true, upozorneniaOdberatela: [{ kod: "efaktura", text: ef }], efakturaOdoslana: true },
      ),
    );
    expect(r.zmeny).toEqual([
      { kluc: "Odberateľ: {stary} → {novy}", parametre: { stary: "Alfa s.r.o. (IČO 12345678)", novy: "Beta a.s." } },
    ]);
    expect(r.odvodene.filter((o) => o.kluc.includes("eFaktúr"))).toEqual([{ kluc: ef }]);
  });
  it("odoslaná eFaktúra pri inej zmene upozorní tiež", () => {
    const r = prehladZmien(vstup({ splatnost: "2026-12-31" }, { efakturaOdoslana: true }));
    expect(r.zmeny[0].kluc).toBe("Splatnosť: {stara} → {nova}");
    expect(r.odvodene.at(-1)?.kluc).toContain("ako eFaktúra");
  });
  it("oprava adresy toho istého odberateľa", () => {
    const r = prehladZmien(vstup({}, { odberatelZmeneny: true }));
    expect(r.zmeny).toEqual([{ kluc: "Opravia sa údaje odberateľa {nazov} (adresa, kontakt).", parametre: { nazov: "Alfa s.r.o." } }]);
  });
  it("text okna: nadpis a odrážky", () => {
    const r = prehladZmien(vstup({ splatnost: "2026-12-31" }));
    const t = (k: string, par?: Record<string, string>) => k.replace(/\{(\w+)\}/g, (_, x) => par?.[x] ?? "");
    const s = textPotvrdenia(r, "2026-0001", t).split("\n");
    expect(s[0]).toBe("Uložiť zmeny faktúry 2026-0001?");
    expect(s[1]).toBe("Mení sa:");
    expect(s[2]).toBe("• Splatnosť: 15. 12. 2026 → 31. 12. 2026");
    expect(s[3]).toBe("Pri uložení sa tiež:");
  });
});
