/*
  Ukážkové dáta Sociálnej poisťovne pre lokálny vývoj a vizuálnu kontrolu
  (SOCPOIST_DEMO=1, nikdy v produkcii). Funkcie potom nečítajú databázu,
  nevolajú SP a nič nezapisujú — obrazovky sa dajú preklikať aj bez tokenu
  a bez aplikovanej migrácie. Mená a rodné čísla sú vymyslené.
*/
import { rlfoXml, chybyRlfo, suhrnRlfo } from "./rlfo";
import { vykazXml, vypocitajVykaz, chybyVykazu } from "./vykazy";
import { predvolenyRozsah } from "./formulare";
import { upozorneniaSp } from "./upozornenia";

export function jeDemo(): boolean {
  return process.env.SOCPOIST_DEMO === "1" && process.env.NODE_ENV !== "production";
}

const TERAZ = "2026-12-08T06:05:00.000Z";

export function demoStav() {
  const pripojenie = {
    id: "demo",
    company_id: "demo",
    vs: "1234567890",
    kod_reg_szco: null as string | null,
    token_koniec: "x9Qa",
    token_vydany_at: "2026-01-12T09:00:00.000Z",
    token_plati_do: "2027-01-07T09:00:00.000Z",
    token_pouzity_at: TERAZ,
    token_vlozeny_at: "2026-01-12T09:05:00.000Z",
    stav: "ok" as const,
    posledna_chyba: null as string | null,
    ping_at: TERAZ,
    ping_ok_at: TERAZ,
    auto_sync: true,
    sync_stav: "ok" as const,
    sync_zacate_at: TERAZ,
    sync_at: TERAZ,
    sync_chyba: null as string | null,
    saldo: 412.37,
    saldo_at: TERAZ,
    chyby_pocet: 2,
    created_at: "2026-01-12T09:05:00.000Z",
    updated_at: TERAZ,
  };
  return {
    pripojenie,
    token: { stav: "konci" as const, dni: 29, dovod: "platnost" as const, koniec: pripojenie.token_plati_do },
    necinnostDo: "2027-01-07T06:05:00.000Z",
    upozornenia: upozorneniaSp({ ...pripojenie, maToken: true }, new Date(TERAZ)),
    mozeSpravovat: true,
    mozeOdosielat: true,
    firma: { nazov: "Demo QA 2 s.r.o.", ico: "12345678", dic: "2012345678" },
  };
}

const ZAMESTNANCI = [
  { rc: "9001011234", meno: "Ján", priezvisko: "Novák" },
  { rc: "8556154321", meno: "Mária", priezvisko: "Kováčová" },
  { rc: "0205067777", meno: "Peter", priezvisko: "Horváth" },
];

const DATA: Record<string, { kluc: string; data: any; stiahnute_at: string }[]> = {
  saldokonto: [
    {
      kluc: "",
      stiahnute_at: TERAZ,
      data: [
        { typPolozky: "PREDPIS", doklad: "MV 102026", druh: "Poistné", priznak: "", datumSplatnostiUhrady: "2026-11-10T00:00:00", suma: 2148.37, obdobieStr: "10/2026" },
        { typPolozky: "ÚHRADA", doklad: "VBU 2026/1187", druh: "Platba", priznak: "", datumSplatnostiUhrady: "2026-11-09T00:00:00", suma: 2148.37, obdobieStr: "10/2026" },
        { typPolozky: "PREDPIS", doklad: "MV 112026", druh: "Poistné", priznak: "", datumSplatnostiUhrady: "2026-12-10T00:00:00", suma: 2160.37, obdobieStr: "11/2026" },
        { typPolozky: "ÚHRADA", doklad: "VBU 2026/1302", druh: "Platba", priznak: "", datumSplatnostiUhrady: "2026-12-05T00:00:00", suma: 1748.0, obdobieStr: "11/2026" },
      ],
    },
  ],
  chyby_registracie: [
    {
      kluc: "",
      stiahnute_at: TERAZ,
      data: [
        { cisloDokumentuEzu: "EZU-2026-0099812", typVykazu: "MV", vykazObdobie: 202610, stavAkceptovania: 1, stavSpracovania: 3, verifyRegisterNumErrors: 1 },
        { cisloDokumentuEzu: "EZU-2026-0101554", typVykazu: "RLFO", vykazObdobie: 202611, stavAkceptovania: 1, stavSpracovania: 3, verifyRegisterNumErrors: 1 },
      ],
    },
  ],
  registracia_zamestnavatela: [
    {
      kluc: "",
      stiahnute_at: TERAZ,
      data: [
        { icpIcz: "1234567890", ico: "12345678", nazov: "Demo QA 2 s.r.o.", pobocka: "Bratislava", typ_roly: "ZEL", formattedDatumZaciatku: "01.03.2019", forma_zamestnavatela_txt: "Právnická osoba" },
      ],
    },
  ],
  pocty_zamestnancov: [
    { kluc: "", stiahnute_at: TERAZ, data: [{ period: "12/2026", numberPP: 2, numberNP: 0, numberD: 1 }, { period: "11/2026", numberPP: 2, numberNP: 0, numberD: 1 }] },
  ],
  register_zamestnancov: [
    {
      kluc: "202612",
      stiahnute_at: TERAZ,
      data: ZAMESTNANCI.map((z, i) => ({
        id: i + 1,
        rc: z.rc,
        meno: z.meno,
        priezvisko: z.priezvisko,
        typRoly: i === 2 ? "ZECD2" : "ZEC",
        icpv: `00012345678${i}`,
        formattedValidFrom: i === 2 ? "01.09.2026" : "01.03.2024",
        formattedValidTo: "",
        adresa: "Hlavná 1, Bratislava",
      })),
    },
  ],
  mv: [
    { kluc: "202611", stiahnute_at: TERAZ, data: [{ cislo_dokumentu_ezu: "EZU-2026-0108841", stav_akceptovania: 1, stav_spracovania: 1, vstup: 3, typ: "R", datum_prijatia_ezu: "2026-12-04T08:11:00", datum_akceptovania: "2026-12-04T08:12:00" }] },
    { kluc: "202610", stiahnute_at: TERAZ, data: [{ cislo_dokumentu_ezu: "EZU-2026-0099812", stav_akceptovania: 1, stav_spracovania: 3, vstup: 3, typ: "R", datum_prijatia_ezu: "2026-11-05T09:00:00", datum_akceptovania: "2026-11-05T09:02:00" }] },
  ],
  vpp: [{ kluc: "202611", stiahnute_at: TERAZ, data: [] }],
  eldp: [
    { kluc: "", stiahnute_at: TERAZ, data: [{ cislo_dokumentu_ezu: "EZU-2026-0077120", datum_vzniku_pp: "2024-03-01T00:00:00", datum_zaniku_pp: "2026-08-31T00:00:00", typ_eldp: "ZEC", rodne_cislo: "7703034444", datum_prijatia_ezu: "2026-09-08T10:00:00", stav_akceptovania: 1, stav_spracovania: 1 }] },
  ],
  epn: [
    {
      kluc: "PN-2026-55501",
      stiahnute_at: TERAZ,
      data: { identifikatorPn: "PN-2026-55501", meno: "Mária", priezvisko: "Kováčová", rodneCislo: "8556154321", icpv: "000123456781", dovodPn: "Choroba", neschopnyPraceOd: "2026-12-01", predpokladaneTrvanieDo: "2026-12-12", stav: "Aktivna", pokracujucaEpn: false, pozitieAlkoholu: false },
    },
    {
      kluc: "PN-2026-48810",
      stiahnute_at: TERAZ,
      data: { identifikatorPn: "PN-2026-48810", meno: "Ján", priezvisko: "Novák", rodneCislo: "9001011234", icpv: "000123456780", dovodPn: "Úraz", neschopnyPraceOd: "2026-11-10", schopnyPraceOd: "2026-11-21", stav: "Ukoncena", pokracujucaEpn: false, pozitieAlkoholu: false },
    },
  ],
  epn_zoznam: [{ kluc: "", stiahnute_at: TERAZ, data: { od: "2026-11-07", do: "2026-12-08", idcka: ["PN-2026-55501", "PN-2026-48810"] } }],
  epn_oznamenia: [{ kluc: "2026-12-08", stiahnute_at: TERAZ, data: [] }],
  nd_OS: [
    { kluc: "ND-OS-7781", stiahnute_at: TERAZ, data: { idDokladuND: "ND-OS-7781", meno: "Peter", priezvisko: "Horváth", druhDavky: "Ošetrovné", obdobieOd: "2026-11-24", obdobieDo: "2026-11-28", stav: "Priznaná" } },
  ],
  nd_MAT: [],
  nd_TEH: [],
  nd_zoznam: [{ kluc: "OS", stiahnute_at: TERAZ, data: { od: "2026-11-07", do: "2026-12-08", idcka: ["ND-OS-7781"] } }],
  szco: [],
};

export function demoData(druhy: readonly string[]) {
  const out: Record<string, { kluc: string; data: any; stiahnute_at: string }[]> = {};
  for (const d of druhy) out[d] = DATA[d] ?? [];
  return out;
}

export function demoDetail(druh: string, id: string) {
  if (druh === "chyby")
    return { data: { chyby: ["Riadok 2: rodné číslo 8556154321 — zamestnanec nie je v registri k 01.10.2026."], varovania: ["Počet hodín 999 — overte, či sa nedá určiť."] } };
  if (druh === "knr") return { data: [{ v: 1, r: 2, rc: "8556154321", typZec: "ZEC", obdobie: "102026", poskoncenipart1: "", poskoncenipart2: "" }] };
  if (druh === "epn") return { data: DATA.epn!.find((e) => e.kluc === id)?.data ?? null };
  if (druh === "mv")
    return {
      data: {
        cisloDokumentuEzu: id,
        obdobie: 202611,
        typVykazu: "R",
        poistneSpolu: 2160.37,
        pocetZamNp: 3,
        npZamestnanec: 74.48,
        npZamestnavatel: 74.48,
        spZamestnanec: 212.8,
        spZamestnavatel: 744.8,
        datumPrijatiaSp: "2026-12-04T08:11:00",
        riadokPrilohyMvList: ZAMESTNANCI.map((z, i) => ({ poradoveCislo: i + 1, rodneCislo: z.rc, typZamestnanca: "ZEC", vzNp: 1800, pocetKalDni: 30 })),
      },
    };
  return { data: { cisloDokumentuEzu: id, poznamka: "Ukážkový detail (demo)" } };
}

export function demoObdobie(druh: string, obdobie: string) {
  const kluc = obdobie.replace("-", "");
  const zdroj = druh === "register" ? DATA.register_zamestnancov : DATA[druh];
  return { zoznam: zdroj?.find((x) => x.kluc === kluc)?.data ?? [] };
}

export function demoRlfoZamestnanca() {
  return {
    maRc: true,
    listy: [{ cislo_dokumentu_ezu: "EZU-2024-0012001", cas_prijatia_ezu: "2024-02-28T10:00:00", stav_akceptovania: 1, stav_spracovania: 1, user_prijatia_ezu: "B2B", owner: "1234567890" }],
    icpv: [{ id: 1, typ_roly: "ZEC", datum_zaciatku: "2024-03-01T00:00:00", datum_ukoncenia: null, icpv: "000123456780", rodne_cislo: "9001011234", kurzarbeit: false }],
  };
}

export function demoPredvyplnRlfo(employeeId: string, typ: string) {
  const fo = { rc: "", priezvisko: "Novák", meno: "Ján", datumNarodenia: "1990-01-01", email: "jan.novak@example.sk", telefon: null };
  const spolocne = { employee_id: employeeId, fo, typZec: "ZEC" };
  const adresa = { ulica: "Hlavná", oCislo: "1", supCislo: null, obec: "Bratislava", psc: "81101", stat: "SK" };
  const list =
    typ === "OD"
      ? { ...spolocne, typ: "OD", druh: "PP", datVzniku: "2024-03-01", datZaniku: "2026-12-31", datVznikPV: null }
      : typ === "ZM"
        ? { ...spolocne, typ: "ZM", datUplatnenia: "", adresa, ucet: { iban: "SK3112000000198742637541", sposobVyplaty: "0" } }
        : typ === "PE"
          ? { ...spolocne, typ: "PE", vznik: { datum: "", dovod: 1 }, zanik: null }
          : typ === "ZP"
            ? { ...spolocne, typ: "ZP", datVznikPoist: "2026-12-15", datZruseniaPoist: "2026-12-15" }
            : {
                ...spolocne,
                typ: "PA",
                datVznikPoist: "2026-12-15",
                datVznikPV: null,
                statP: "SK",
                miestoNarodenia: "Bratislava",
                pohlavie: "1",
                zamSUcastou: false,
                par7ods2: false,
                zecPomer: 2,
                adresa,
                ucet: { iban: "SK3112000000198742637541", sposobVyplaty: "0" },
                miestoVykonuPrace: "528595",
                druhVykonavanejPrace: "2512001",
                rozsahPracovnehoCasu: 40,
              };
  return {
    list,
    maRc: true,
    vystavenie: { zostavil: "QA Demo", tel: "0900000000", mail: "qa-demo-2@faktero.sk", datum: "2026-12-08" },
    zamestnanec: { meno: "Ján Novák" },
  };
}

const ZAMESTNAVATEL = { vs: "1234567890", ico: "12345678", dic: null, nazov: "Demo QA 2 s.r.o." };

export function demoNahladRlfo(formular: any) {
  const vstup = {
    zamestnavatel: ZAMESTNAVATEL,
    listy: (formular?.listy ?? []).map((l: any, i: number) => {
      const { employee_id: _e, ...bez } = l;
      return { ...bez, fo: { ...(l.fo ?? {}), rc: ZAMESTNANCI[i % 3]!.rc } };
    }),
    vystavenie: formular?.vystavenie ?? { zostavil: "", tel: "", mail: "" },
  };
  const chyby = chybyRlfo(vstup as any);
  let xml = "";
  try {
    xml = rlfoXml(vstup as any);
  } catch (e) {
    chyby.push((e as Error).message);
  }
  return { xml, chyby, xsd: { overene: false, chyby: [], dovod: "Ukážka (demo) — XSD overujú testy." }, suhrn: suhrnRlfo(vstup as any) };
}

export function demoPredvyplnVykaz(druh: "MV" | "VPP", obdobie: string) {
  return {
    formular: {
      druh,
      obdobie,
      denVyplaty: `${obdobie}-10`,
      typVykazu: "R" as const,
      fOsoba: { priezvisko: "Demo", meno: "QA", tel: "0900000000", mail: "qa-demo-2@faktero.sk" },
      zostavil: "QA Demo",
      datum: "2026-12-08",
      iban: "SK3112000000198742637541",
      riadky: ZAMESTNANCI.map((z, i) => ({
        employee_id: `00000000-0000-4000-8000-00000000010${i}`,
        meno: `${z.meno} ${z.priezvisko}`,
        typZec: i === 2 ? "ZECD2" : "ZEC",
        pocDni: 31,
        vz: [1800, 2350.5, 420][i]!,
        rozsah: predvolenyRozsah(i === 2 ? "ZECD2" : "ZEC"),
        pocetHodin: i === 2 ? 40 : 168,
        obdobie: druh === "VPP" ? obdobie : null,
        maRc: true,
      })),
    },
  };
}

export function demoNahladVykazu(f: any) {
  const vstup = {
    ...f,
    zamestnavatel: ZAMESTNAVATEL,
    riadky: (f?.riadky ?? []).map((r: any, i: number) => {
      const { employee_id: _e, maRc: _m, ...bez } = r;
      return { ...bez, rc: ZAMESTNANCI[i % 3]!.rc, vz: Number(bez.vz) || 0, pocDni: Number(bez.pocDni) || 0 };
    }),
  };
  const chyby = chybyVykazu(vstup);
  let xml = "";
  let vypocet: any = null;
  try {
    vypocet = vypocitajVykaz(vstup);
    xml = vykazXml(vstup, vypocet);
  } catch (e) {
    chyby.push((e as Error).message);
  }
  return {
    xml,
    chyby,
    xsd: { overene: false, chyby: [], dovod: "Ukážka (demo) — XSD overujú testy." },
    sumy: vypocet
      ? {
          poistne: vypocet.poistne,
          spolu: vypocet.spolu,
          spoluZamestnanec: vypocet.spoluZamestnanec,
          spoluZamestnavatel: vypocet.spoluZamestnavatel,
          sadzbyOd: vypocet.sadzbyOd,
          riadky: vypocet.riadky.map((r: any) => ({ vypocet: r.vypocet })),
        }
      : null,
  };
}

const ODOSLANE = [
  { id: "00000000-0000-4000-8000-000000000001", druh: "rlfo", nazov: "Prihláška: Ján Novák", stav: "prijate", cislo_dokumentu_ezu: "EZU-2026-0112001", odoslane_at: "2026-12-07T14:02:00Z", dokoncene_at: "2026-12-07T14:02:03Z", pokusy: 1, zdroj: "formular", suhrn: { pocet: 1, typy: ["PA"] }, chyba: null, odpoved: { responseData: { imported: true, cisloDokumentuEzu: "EZU-2026-0112001", chyby: [], varovania: [] } }, odoslal_meno: "QA Demo", obdobie: "2026-12", stav_sp: null, stav_sp_at: null },
  { id: "00000000-0000-4000-8000-000000000002", druh: "mvvpp", nazov: "Mesačný výkaz 2026-11", stav: "zamietnute", cislo_dokumentu_ezu: null, odoslane_at: "2026-12-04T08:10:00Z", dokoncene_at: "2026-12-04T08:10:05Z", pokusy: 1, zdroj: "subor", suhrn: { pocet: 3, spolu: 2160.37 }, chyba: "Riadok 2: chýba IČPV.", odpoved: { responseData: { imported: false, chyby: ["Riadok 2: chýba IČPV."], varovania: [] } }, odoslal_meno: "QA Demo", obdobie: "2026-11", stav_sp: null, stav_sp_at: null },
  { id: "00000000-0000-4000-8000-000000000003", druh: "mvvpp", nazov: "Mesačný výkaz 2026-10", stav: "neiste", cislo_dokumentu_ezu: null, odoslane_at: "2026-11-05T08:58:00Z", dokoncene_at: "2026-11-05T08:58:20Z", pokusy: 1, zdroj: "formular", suhrn: { pocet: 3, spolu: 2148.37 }, chyba: "Sociálna poisťovňa práve neodpovedá.", odpoved: { status: 500 }, odoslal_meno: "QA Demo", obdobie: "2026-10", stav_sp: null, stav_sp_at: null },
];

export function demoOdoslane() {
  return ODOSLANE.map((o) => ({ ...o, company_id: "demo", employee_id: null, hash: "0".repeat(64), velkost: 2048, odoslal: null, created_at: o.odoslane_at, updated_at: o.dokoncene_at }));
}

export function demoStavOdoslania(id: string) {
  const r = demoOdoslane().find((o) => o.id === id) ?? demoOdoslane()[0]!;
  return r;
}
