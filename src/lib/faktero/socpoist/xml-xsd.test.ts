/*
  Generované XML pre Sociálnu poisťovňu sa overujú proti oficiálnym XSD
  (e2e/schemy/socpoist, ZDROJ.txt) — RLZEC 2026 a 2027, MVPP 2026, VPP 2026.
  Overuje aj serverová funkcia `overProtiXsd`, ktorú používa odoslanie.
*/
import { describe, expect, it } from "vitest";
import { chybyRlfo, rlfoXml, type RlfoVstup } from "./rlfo";
import { chybyVykazu, cisloVpp, dniPoisteniaVMesiaci, vykazXml, vypocitajVykaz, type VykazVstup } from "./vykazy";
import { predvolenyRozsah } from "./formulare";
import { rozborXml } from "./nahrane-xml";
import { overProtiXsd } from "./xsd.server";

const XML_LIB = "../../../../e2e/lib/xml.mjs";
const SCHEMY = "../../../../e2e/schemy/socpoist/";
async function chybaXsd(xml: string, schema: string): Promise<string | null> {
  const { overXsd } = await import(/* @vite-ignore */ XML_LIB);
  return overXsd(xml, new URL(SCHEMY + schema, import.meta.url).pathname);
}

const zamestnavatel = { vs: "1234567890", ico: "12345678", nazov: "Test & Syn s.r.o." };
const vystavenie = { zostavil: "Mzdárka Testová", tel: "0900000000", mail: "mzdy@test.sk", datum: "2026-12-08" };
const fo = { rc: "900101/1234", priezvisko: "Novák", meno: "Ján", datumNarodenia: "1990-01-01", email: "jan@test.sk" };
const adresa = { ulica: "Hlavná", oCislo: "12/A", obec: "Bratislava", psc: "811 01", stat: "sk" };

const vsetkyTypy: RlfoVstup = {
  zamestnavatel,
  vystavenie,
  listy: [
    {
      typ: "PA",
      fo,
      typZec: "ZEC",
      datVznikPoist: "2026-12-15",
      statP: "SK",
      pohlavie: "1",
      zamSUcastou: false,
      par7ods2: false,
      zecPomer: 2,
      adresa,
      ucet: { iban: "SK31 1200 0000 1987 4263 7541", sposobVyplaty: "0" },
      miestoVykonuPrace: "528595",
      druhVykonavanejPrace: "2512001",
      rozsahPracovnehoCasu: 40,
    },
    {
      typ: "PA",
      fo: { ...fo, rc: "0205067777", meno: "Peter", priezvisko: "Horváth" },
      typZec: "ZECD2",
      datVznikPoist: "2026-12-01",
      datVznikPV: "2026-12-01",
      datZaniku: "2026-12-31",
      zamSUcastou: false,
      par7ods2: false,
      adresa: { supCislo: 145, obec: "Malá Lehota", psc: "96601", stat: "SK" },
      ucet: { sposobVyplaty: "1" },
      miestoVykonuPrace: "500000",
      druhVykonavanejPrace: "9999999",
      rozsahPracovnehoCasu: 99.99,
    },
    { typ: "OD", fo, typZec: "ZEC", druh: "PP", datVzniku: "2024-03-01", datZaniku: "2026-12-31" },
    { typ: "OD", fo, typZec: "ZECN", druh: "NP", datVzniku: "2024-03-01", datZaniku: "2026-12-31" },
    { typ: "OD", fo, typZec: "ZECD1", druh: "D", datZaniku: "2026-12-31", datVznikPV: "2026-11-01" },
    {
      typ: "ZM",
      fo,
      typZec: "ZEC",
      datUplatnenia: "2027-01-01",
      zecPomer: 2,
      adresa,
      korAdresa: { ulica: "Krátka", oCislo: "3", obec: "Košice", psc: "04001", stat: "SK" },
      ucet: { iban: "SK3112000000198742637541", sposobVyplaty: "0" },
      rozsahPracovnehoCasu: 30,
    },
    { typ: "PE", fo, typZec: "ZEC", vznik: { datum: "2026-12-10", dovod: 1 } },
    { typ: "PE", fo, typZec: "ZEC", vznik: { datum: "2026-12-10", dovod: 3 }, zanik: "2026-12-20" },
    { typ: "ZP", fo, typZec: "ZEC", datVznikPoist: "2026-12-15", datZruseniaPoist: "2026-12-15" },
  ],
};

describe("RLFO (RLZEC) proti XSD Sociálnej poisťovne", () => {
  it("všetky typy listov (PA, OD×3, ZM, PE×2, ZP) prejdú schémou 2026", async () => {
    const xml = rlfoXml(vsetkyTypy);
    expect(xml).toContain('xmlns="http://socpoist.sk/xsd/rlzec2026"');
    expect(xml).toContain("<rc>9001011234</rc>");
    expect(xml).toContain("<datVznikPoist>15.12.2026</datVznikPoist>");
    expect(xml).toContain("&amp; Syn");
    expect(await chybaXsd(xml, "rlfo/RLZEC-v2026.xsd")).toBeNull();
  });

  it("verzia 2027 (od 1. 1. 2027) prejde schémou 2027", async () => {
    const xml = rlfoXml({ ...vsetkyTypy, verzia: "2027" });
    expect(xml).toContain("rlzec2027");
    expect(await chybaXsd(xml, "rlfo/RLZEC-v2027.xsd")).toBeNull();
  });

  it("serverová kontrola `overProtiXsd` (pri odoslaní) nájde schému podľa namespace", async () => {
    const xml = rlfoXml(vsetkyTypy);
    const r = await overProtiXsd(xml, "http://socpoist.sk/xsd/rlzec2026");
    expect(r).toMatchObject({ overene: true, chyby: [] });
    const zle = await overProtiXsd(xml.replace('typRL="OD"', 'typRL="XX"'), "http://socpoist.sk/xsd/rlzec2026");
    expect(zle.overene).toBe(true);
    expect(zle.chyby.length).toBeGreaterThan(0);
    expect((await overProtiXsd("<x/>", "urn:nieco")).overene).toBe(false);
  });

  it("kontroly SP nad rámec XSD: miesto/druh/rozsah práce, IBAN, typ vzťahu", () => {
    expect(chybyRlfo(vsetkyTypy)).toEqual([]);
    const zly: RlfoVstup = {
      zamestnavatel: { ...zamestnavatel, vs: "123" },
      vystavenie,
      listy: [
        {
          typ: "PA",
          fo,
          typZec: "ZEC",
          datVznikPoist: "2026-12-15",
          zamSUcastou: false,
          par7ods2: false,
          adresa,
          ucet: { iban: "zly", sposobVyplaty: "0" },
        },
      ],
    };
    const ch = chybyRlfo(zly).join(" | ");
    expect(ch).toMatch(/10 číslic/);
    expect(ch).toMatch(/miesto výkonu práce/);
    expect(ch).toMatch(/druh vykonávanej práce/);
    expect(ch).toMatch(/rozsah pracovného času/);
    expect(ch).toMatch(/typ právneho vzťahu/);
    expect(ch).toMatch(/IBAN/);
  });
});

const riadok = (i: number, vz: number, typZec = "ZEC") => ({
  rc: ["9001011234", "8556154321", "0205067777"][i]!,
  meno: `Z${i}`,
  typZec,
  pocDni: 31,
  vz,
  rozsah: predvolenyRozsah(typZec),
  pocetHodin: 168,
  obdobie: "2026-11",
});

const mv: VykazVstup = {
  druh: "MV",
  obdobie: "2026-11",
  denVyplaty: "2026-12-10",
  typVykazu: "R",
  zamestnavatel: { ...zamestnavatel, iban: "SK3112000000198742637541" },
  fOsoba: { priezvisko: "Testová", meno: "Mzdárka", tel: "0900000000", mail: "mzdy@test.sk" },
  zostavil: "Mzdárka Testová",
  datum: "2026-12-08",
  riadky: [riadok(0, 1800), riadok(1, 20000), riadok(2, 420.555, "ZECD2")],
};

describe("Mesačný výkaz a VPP proti XSD", () => {
  it("MV prejde schémou MVPP 2026 a súhrn = súčet riadkov", async () => {
    const v = vypocitajVykaz(mv);
    const xml = vykazXml(mv, v);
    expect(chybyVykazu(mv)).toEqual([]);
    expect(await chybaXsd(xml, "mv/MVPP-v2026.xsd")).toBeNull();
    expect(xml).toContain("<obdobie>112026</obdobie>");
    expect(xml).toContain("<pfp><pfpZamtel>");
    const r = rozborXml(xml, "mv", "1234567890");
    expect(r).toMatchObject({ druh: "mv", vs: "1234567890", obdobie: "2026-11", pocetRiadkov: 3, chyby: [], varovania: [] });
    expect(r.spoluPoistne).toBe(v.spolu);
    expect(r.sucetRiadkov).toBe(v.spolu);
  });

  it("VPP prejde schémou VPP 2026 (číslo výkazu MM99RRRR, obdobie pri riadku)", async () => {
    const vpp: VykazVstup = { ...mv, druh: "VPP", denVyplaty: null };
    const xml = vykazXml(vpp);
    expect(cisloVpp("2026-11")).toBe("11992026");
    expect(xml).toContain("<cisloVykazu>11992026</cisloVykazu>");
    expect(xml).toContain('obdobie="112026"');
    expect(await chybaXsd(xml, "vpp/VPP-v2026.xsd")).toBeNull();
    expect((await overProtiXsd(xml, "http://socpoist.sk/xsd/vpp2026")).chyby).toEqual([]);
  });

  it("bez PFP a OSP sa elementy pfp/osp vynechajú (XSD: „neuvádzať vôbec“)", async () => {
    const bez: VykazVstup = { ...mv, riadky: [{ ...riadok(0, 1000), rozsah: { ...predvolenyRozsah("ZEC"), pfp: false } }] };
    const xml = vykazXml(bez);
    expect(xml).not.toContain("<pfp>");
    expect(xml).not.toContain("<osp>");
    expect(await chybaXsd(xml, "mv/MVPP-v2026.xsd")).toBeNull();
  });

  it("počet dní poistenia v mesiaci podľa nástupu a skončenia", () => {
    expect(dniPoisteniaVMesiaci("2026-11", null, null)).toBe(30);
    expect(dniPoisteniaVMesiaci("2026-11", "2026-11-16", null)).toBe(15);
    expect(dniPoisteniaVMesiaci("2026-02", "2025-01-01", "2026-02-10")).toBe(10);
    expect(dniPoisteniaVMesiaci("2026-11", "2026-12-01", null)).toBe(0);
  });
});

describe("Nahraté XML z mzdového programu", () => {
  it("odhalí iný VS, staré kódovanie a nesúhlasný súčet", () => {
    const xml = vykazXml(mv)
      .replace('encoding="UTF-8"', 'encoding="windows-1250"')
      .replace("<spoluPoistne>", "<spoluPoistne>1");
    const r = rozborXml(xml, "mv", "9999999999");
    expect(r.chyby.join(" ")).toMatch(/nie je VS tejto firmy/);
    expect(r.varovania.join(" ")).toMatch(/windows-1250/);
    expect(r.varovania.join(" ")).toMatch(/nesedí so súčtom riadkov/);
  });

  it("nesprávny druh a poškodené XML", () => {
    expect(rozborXml(rlfoXml(vsetkyTypy), "mv").chyby.join(" ")).toMatch(/Registračný list/i);
    expect(rozborXml("<mvpp><nezatvorene>", "mv").chyby[0]).toMatch(/platné XML/);
    const rl = rozborXml(rlfoXml(vsetkyTypy), null, "1234567890");
    expect(rl).toMatchObject({ druh: "rlfo", pocetRiadkov: 9, chyby: [] });
    expect(rl.typy.sort()).toEqual(["OD", "PA", "PE", "ZM", "ZP"]);
  });
});
