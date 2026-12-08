/**
 * Zoznamy FS — parsovanie položiek (vzorky zo skutočných súborov
 * report.financnasprava.sk zo 7.–8. 12. 2026), normalizácia a rozhodnutia.
 */
import { describe, expect, it } from "vitest";
import {
  dicPartnera,
  icoNa8,
  ibanNaCitanie,
  indexZTextu,
  jePlatitelFs,
  klucNazvu,
  kontrolaIbanu,
  normalizujIban,
  riadokZoznamu,
  rizikaPartnera,
  stavFirmyFs,
  upozorneniaFirmyFs,
  vstupPartnera,
  zavaznostRizik,
  type InfoPartnera,
  type VysledokFs,
} from "./fs-zoznamy";

const ITEM_IBAN = `<ITEM>
      <IC_DPH>SK1020000146</IC_DPH>
      <ICO>34896465</ICO>
      <IBAN>SK1111000000002935189557</IBAN>
      <NAZOV_SUBJEKTU>Jaroslav Kačmár</NAZOV_SUBJEKTU>
      <OBEC>Vranov nad Topľou</OBEC>
      <ULICA_CISLO>Lúčna 819/15</ULICA_CISLO>
      <PSC>09301</PSC>
      <STAT>SK</STAT>
    </ITEM>`;
const ITEM_IDS = `<ITEM>
      <DIC>1020000135</DIC>
      <ICO>36151475</ICO>
      <IDS>menej spoľahlivý</IDS>
      <NAZOV_SUBJEKTU>JUDr. Beáta Krausová</NAZOV_SUBJEKTU>
      <STAT>SK</STAT>
    </ITEM>`;
const ITEM_DLZNIK = `<ITEM>
      <NAZOV_SUBJEKTU>&quot; A.G.S.K. spol. s r.o.&quot;</NAZOV_SUBJEKTU>
      <CIASTKA>780.00</CIASTKA>
      <ULICA_CISLO>Colnícka 12</ULICA_CISLO>
      <PSC>85110</PSC>
      <OBEC>Bratislava - mestská časť Rusovce</OBEC>
    </ITEM>`;

describe("normalizácia", () => {
  it("IBAN bez medzier a veľkými písmenami", () => {
    expect(normalizujIban(" sk11 1100 0000 0029 3518 9557 ")).toBe("SK1111000000002935189557");
    expect(normalizujIban("")).toBeNull();
    expect(ibanNaCitanie("SK1111000000002935189557")).toBe("SK11 1100 0000 0029 3518 9557");
  });

  it("IČO na 8 číslic, DIČ z IČ DPH len slovenské", () => {
    expect(icoNa8("123 456")).toBe("00123456");
    expect(icoNa8("1234")).toBeNull();
    expect(dicPartnera(null, "SK 2020317068")).toBe("2020317068");
    expect(dicPartnera("2020317068", null)).toBe("2020317068");
    expect(dicPartnera(null, "CZ12345678")).toBeNull();
    expect(dicPartnera("CZ1234567890", null)).toBeNull();
  });

  it("kľúč názvu zjednotí právnu formu, úvodzovky a diakritiku", () => {
    expect(klucNazvu('" A.G.S.K. spol. s r.o."')).toBe(klucNazvu("A.G.S.K. s. r. o."));
    expect(klucNazvu("Žalár, spoločnosť s ručením obmedzeným")).toBe(klucNazvu("ZALAR s.r.o."));
    expect(klucNazvu("Firma, a.s.")).toBe(klucNazvu("Firma akciová spoločnosť"));
    expect(klucNazvu("ab")).toBeNull();
  });

  it("index z textu", () => {
    expect(indexZTextu("vysoko spoľahlivý")).toBe("vysoko");
    expect(indexZTextu("spoľahlivý")).toBe("spolahlivy");
    expect(indexZTextu("menej spoľahlivý")).toBe("menej");
    expect(indexZTextu("nespoľahlivý")).toBe("nespolahlivy");
    expect(indexZTextu("")).toBeNull();
  });
});

describe("riadokZoznamu", () => {
  it("ds_dph_iban", () => {
    expect(riadokZoznamu("ds_dph_iban", ITEM_IBAN)).toMatchObject({
      ico: "34896465",
      dic: "1020000146",
      kluc: "SK1111000000002935189557",
    });
  });
  it("ds_iz_ran", () => {
    expect(riadokZoznamu("ds_iz_ran", ITEM_IDS)).toMatchObject({
      ico: "36151475",
      dic: "1020000135",
      hodnota: "menej",
    });
  });
  it("ds_dsdd — bez IČO, s kľúčom názvu, sumou a PSČ", () => {
    const r = riadokZoznamu("ds_dsdd", ITEM_DLZNIK)!;
    expect(r).toMatchObject({
      ico: null,
      dic: null,
      kluc: klucNazvu("A.G.S.K. s.r.o."),
      nazov: '" A.G.S.K. spol. s r.o."',
      hodnota: "85110",
      suma: 780,
      obec: "Bratislava - mestská časť Rusovce",
    });
  });
  it("ds_dphs, ds_dphz, ds_dphv", () => {
    expect(
      riadokZoznamu(
        "ds_dphs",
        "<ITEM><IC_DPH>SK2020317068</IC_DPH><ICO>31333532</ICO><DRUH_REG_DPH>§ 4</DRUH_REG_DPH><PLAT_DPH_OD>01.08.1998</PLAT_DPH_OD></ITEM>",
      ),
    ).toMatchObject({ dic: "2020317068", ico: "31333532", hodnota: "§4", datum: "1998-08-01" });
    expect(
      riadokZoznamu(
        "ds_dphz",
        "<ITEM><IC_DPH>SK2020317068</IC_DPH><ROK_PORUSENIA>2025</ROK_PORUSENIA><DAT_ZVEREJNENIA>20.03.2026</DAT_ZVEREJNENIA><ICO>31333532</ICO></ITEM>",
      ),
    ).toMatchObject({ hodnota: "2025", datum: "2026-03-20" });
    expect(
      riadokZoznamu(
        "ds_dphv",
        "<ITEM><IC_DPH>SK1020000938</IC_DPH><DAT_VYMAZU>11.02.2022</DAT_VYMAZU><ICO>35343630</ICO></ITEM>",
      ),
    ).toMatchObject({ dic: "1020000938", datum: "2022-02-11" });
  });
  it("nepoužiteľná položka → null", () => {
    expect(riadokZoznamu("ds_dph_iban", "<ITEM><ICO>1</ICO></ITEM>")).toBeNull();
    expect(riadokZoznamu("ds_iz_ran", "<ITEM><DIC>1020000135</DIC></ITEM>")).toBeNull();
  });
});

describe("vstupPartnera", () => {
  it("slovenský partner — IČO, DIČ z IČ DPH, kľúč názvu", () => {
    expect(
      vstupPartnera("a", { ico: "31333532", ic_dph: "SK2020317068", nazov: "ESET, spol. s r.o.", psc: "851 01" }),
    ).toEqual({ k: "a", ico: "31333532", dic: "2020317068", nazov: klucNazvu("ESET s.r.o."), psc: "85101" });
  });
  it("zahraničný bez SK IČ DPH sa nekontroluje", () => {
    expect(vstupPartnera("b", { ico: "12345678", ic_dph: "CZ12345678", nazov: "X s.r.o.", krajina: "CZ" })).toBeNull();
  });
});

const zoznamy: VysledokFs["zoznamy"] = {
  ds_dph_iban: { datum: "2026-12-08", riadkov: 1, aktivny: true, skontrolovane_at: null, chyba: null },
  ds_dphs: { datum: "2026-12-08", riadkov: 1, aktivny: true, skontrolovane_at: null, chyba: null },
  ds_iz_ran: { datum: "2026-12-07", riadkov: 1, aktivny: true, skontrolovane_at: null, chyba: null },
};
const vysledok: VysledokFs = { zoznamy, partneri: [] };
const info = (o: Partial<InfoPartnera> = {}): InfoPartnera => ({
  k: "a",
  dph: { druh: "§4", od: "1998-08-01", ic_dph: "SK1020000146" },
  ucty: ["SK1111000000002935189557"],
  ids: "spolahlivy",
  dlznik: null,
  zrusenie: null,
  vymazany: null,
  ...o,
});

describe("kontrolaIbanu (§ 69 ods. 14)", () => {
  const zaklad = { vysledok, datum: "2026-11-30", odberatelPlatitel: true };
  it("zverejnený účet je v poriadku, aj s medzerami", () => {
    expect(kontrolaIbanu({ ...zaklad, info: info(), iban: "SK11 1100 0000 0029 3518 9557" })).toEqual({
      stav: "ok",
      iban: "SK1111000000002935189557",
    });
  });
  it("nezverejnený účet", () => {
    expect(kontrolaIbanu({ ...zaklad, info: info(), iban: "SK3112000000198742637541" })).toMatchObject({
      stav: "nezverejneny",
      icDph: "SK1020000146",
    });
  });
  it("platiteľ bez zverejnených účtov", () => {
    expect(kontrolaIbanu({ ...zaklad, info: info({ ucty: [] }), iban: "SK3112000000198742637541" })).toMatchObject({
      stav: "bez_uctov",
    });
  });
  it("neplatiteľ (§ 7a, nie je v registri) — bez upozornenia", () => {
    expect(
      kontrolaIbanu({ ...zaklad, info: info({ dph: { druh: "§7a", od: null, ic_dph: "SK1" }, ucty: [] }), iban: "SK31" }),
    ).toBeNull();
    expect(kontrolaIbanu({ ...zaklad, info: info({ dph: null, ucty: [] }), iban: "SK31" })).toBeNull();
  });
  it("odberateľ neplatiteľ, stará faktúra, chýbajúci IBAN alebo nenačítaný zoznam — nič", () => {
    expect(kontrolaIbanu({ ...zaklad, odberatelPlatitel: false, info: info(), iban: "SK31" })).toBeNull();
    expect(kontrolaIbanu({ ...zaklad, datum: "2021-12-31", info: info(), iban: "SK31" })).toBeNull();
    expect(kontrolaIbanu({ ...zaklad, info: info(), iban: " " })).toBeNull();
    expect(kontrolaIbanu({ ...zaklad, vysledok: { zoznamy: {}, partneri: [] }, info: info(), iban: "SK31" })).toBeNull();
  });
  it("platiteľ podľa druhu registrácie", () => {
    expect(jePlatitelFs(info())).toBe(true);
    expect(jePlatitelFs(info({ dph: { druh: "§4b", od: null, ic_dph: "SK1" } }))).toBe(true);
    expect(jePlatitelFs(info({ dph: { druh: "§7", od: null, ic_dph: "SK1" } }))).toBe(false);
  });
});

describe("rizikaPartnera", () => {
  it("spoľahlivý bez záznamov — žiadne riziko", () => {
    expect(rizikaPartnera(info())).toEqual([]);
    expect(zavaznostRizik([])).toBeNull();
  });
  it("dlžník so súčtom súm, zhoda podľa názvu bez PSČ", () => {
    const r = rizikaPartnera(
      info({ dlznik: [{ nazov: "X", suma: 100.1, obec: null, psc: null }, { nazov: "X", suma: 0.2, obec: null, psc: null }] }),
    );
    expect(r).toEqual([{ typ: "dlznik", suma: 100.3, nazov: "X", lenNazov: true }]);
    expect(zavaznostRizik(r)).toBe("vysoka");
  });
  it("menej spoľahlivý = stredná závažnosť", () => {
    const r = rizikaPartnera(info({ ids: "menej" }));
    expect(r).toEqual([{ typ: "index", index: "menej" }]);
    expect(zavaznostRizik(r)).toBe("stredna");
  });
  it("dôvody na zrušenie pri dodávateľovi pripomenú ručenie", () => {
    expect(rizikaPartnera(info({ zrusenie: { rok: "2025", zverejnene: "2026-03-20" } }), { dodavatel: true })).toEqual([
      { typ: "zrusenie", rok: "2025", zverejnene: "2026-03-20", dodavatel: true },
    ]);
  });
  it("vymazaný sa hlási len keď už nie je registrovaný", () => {
    expect(rizikaPartnera(info({ vymazany: "2022-02-11" }))).toEqual([]);
    expect(rizikaPartnera(info({ dph: null, vymazany: "2022-02-11" }))).toEqual([
      { typ: "vymazany", datum: "2022-02-11" },
    ]);
  });
});

describe("vlastná firma", () => {
  it("nezverejnený účet a horší index idú do zvončeka", () => {
    const s = stavFirmyFs(info({ ids: "menej" }), vysledok, [
      "SK11 1100 0000 0029 3518 9557",
      "SK3112000000198742637541",
      null,
      "SK1111000000002935189557",
    ]);
    expect(s.ucty).toEqual([
      { iban: "SK1111000000002935189557", zverejneny: true },
      { iban: "SK3112000000198742637541", zverejneny: false },
    ]);
    expect(upozorneniaFirmyFs(s).map((u) => u.kluc)).toEqual([
      "fs_ucet:SK3112000000198742637541",
      "fs_index:menej",
    ]);
  });
  it("neplatiteľ účty nekontroluje", () => {
    const s = stavFirmyFs(info({ dph: { druh: "§7", od: null, ic_dph: "SK1" } }), vysledok, ["SK31"]);
    expect(s.ucty).toEqual([]);
    expect(upozorneniaFirmyFs(s)).toEqual([]);
  });
});
