import { describe, expect, it } from "vitest";
import { doplnenieZFs, danZFs, polozkyZFs, type BlocekNaDoplnenie } from "./blocek-z-fs";
import type { EkasaDecoded } from "./ekasa";

const fs: EkasaDecoded = {
  ico: "31347037",
  dic: "2020312503",
  ic_dph: "SK2020312503",
  dodavatel: "BILLA s.r.o.",
  adresa: "Bajkalská 19/B, 82101 Bratislava",
  suma: 12.3,
  dph: 1.73,
  zaklad: 10.57,
  sadzby: [
    { sadzba: 5, zaklad: 4.76, dph: 0.24 },
    { sadzba: 23, zaklad: 5.81, dph: 1.34 },
  ],
  datum: "2026-12-11",
  cisloDokladu: "1237",
  uid: "O-75C96A3F7DCC43B2896A3F7DCC23B280",
  polozky: [
    { name: "Chlieb", quantity: 1, unit_price: 5, vat_rate: 5, total: 5 },
    { name: "Káva", quantity: 1, unit_price: 7.3, vat_rate: 23, total: 7.3 },
  ],
};

/** Bloček uložený len z QR — FS bola pri skenovaní nedostupná. */
const lenZQr: BlocekNaDoplnenie = {
  status: "new",
  source: "qr",
  exported_at: null,
  locked_at: null,
  issue_date: null,
  total_amount: null,
  items: null,
  vat_breakdown: null,
};

describe("dooverenie bločku z FS", () => {
  it("doplní predajcu, číslo, dátum, sumu, daň aj položky ako pri skenovaní", () => {
    const r = doplnenieZFs(lenZQr, fs);
    expect(r.zmena).toMatchObject({
      supplier_name: "BILLA s.r.o.",
      supplier_ico: "31347037",
      supplier_dic: "2020312503",
      supplier_ic_dph: "SK2020312503",
      supplier_country: "SK",
      document_number: "1237",
      issue_date: "2026-12-11",
      total_amount: 12.3,
      vat_amount: 1.73,
      net_amount: 10.57,
      vat_rate: 23,
      vat_breakdown: fs.sadzby,
      items: polozkyZFs(fs),
    });
    // Rovnaké mapovanie dane ako pri skenovaní.
    expect(danZFs(fs)).toEqual({ net_amount: 10.57, vat_rate: 23, vat_breakdown: fs.sadzby });
  });

  it("vyplnené polia nemení, položky len keď nie sú žiadne", () => {
    const r = doplnenieZFs(
      {
        ...lenZQr,
        supplier_name: "Billa Ružinov",
        document_number: "99",
        total_amount: 12.3,
        items: [{ name: "Nákup", quantity: 1, unit_price: 12.3, vat_rate: 23 }],
      },
      fs,
    );
    expect(r.zmena).not.toHaveProperty("supplier_name");
    expect(r.zmena).not.toHaveProperty("document_number");
    expect(r.zmena).not.toHaveProperty("total_amount");
    expect(r.zmena).not.toHaveProperty("items");
    expect(r.zmena).toMatchObject({ supplier_ico: "31347037", issue_date: "2026-12-11" });
  });

  it("daň dopĺňa len celú — ručne zadanú DPH nedoplní základom z FS", () => {
    const r = doplnenieZFs({ ...lenZQr, vat_amount: 2 }, fs);
    expect(r.zmena).not.toHaveProperty("net_amount");
    expect(r.zmena).not.toHaveProperty("vat_breakdown");
    expect(r.zmena).not.toHaveProperty("vat_amount");
  });

  it("iná suma alebo ručná úprava = daň ani položky nedopĺňa", () => {
    const ina = doplnenieZFs({ ...lenZQr, total_amount: 15 }, fs);
    expect(ina.zmena).not.toHaveProperty("items");
    expect(ina.zmena).not.toHaveProperty("vat_amount");
    const rucne = doplnenieZFs({ ...lenZQr, rucne_upravene_at: "2026-12-11T10:00:00Z" }, fs);
    expect(rucne.zmena).not.toHaveProperty("items");
    expect(rucne.zmena).toHaveProperty("supplier_name");
  });

  it("odovzdaný do POHODY, zamknutý doklad ani import nemení", () => {
    expect(doplnenieZFs({ ...lenZQr, exported_at: "2026-12-11T12:00:00Z" }, fs)).toEqual({
      zmena: null,
      dovod: "odovzdany",
    });
    expect(doplnenieZFs({ ...lenZQr, locked_at: "2026-12-11T12:00:00Z" }, fs)).toEqual({
      zmena: null,
      dovod: "zamknuty",
    });
    expect(doplnenieZFs({ ...lenZQr, source: "doklado" }, fs)).toEqual({ zmena: null, dovod: "import" });
  });

  it("uzavreté obdobie: spracovaný bloček v zámku nemení, nespracovaný áno", () => {
    const spracovany = { ...lenZQr, status: "processed", issue_date: "2026-11-30" };
    expect(doplnenieZFs(spracovany, fs, "2026-11-30")).toEqual({ zmena: null, dovod: "obdobie" });
    // Doplnený dátum by spracovaný bloček presunul do zámku.
    expect(doplnenieZFs({ ...lenZQr, status: "processed" }, { ...fs, datum: "2026-11-15" }, "2026-11-30")).toEqual({
      zmena: null,
      dovod: "obdobie",
    });
    expect(doplnenieZFs({ ...spracovany, status: "new" }, fs, "2026-11-30").zmena).not.toBeNull();
  });

  it("úplný bloček = nič na doplnenie", () => {
    const uplny: BlocekNaDoplnenie = {
      ...lenZQr,
      supplier_name: "BILLA s.r.o.",
      supplier_ico: "31347037",
      supplier_dic: "2020312503",
      supplier_ic_dph: "SK2020312503",
      supplier_street: "Bajkalská 19/B",
      supplier_country: "SK",
      document_number: "1237",
      issue_date: "2026-12-11",
      total_amount: 12.3,
      vat_amount: 1.73,
      net_amount: 10.57,
      vat_rate: 23,
      vat_breakdown: fs.sadzby,
      items: polozkyZFs(fs),
    };
    expect(doplnenieZFs(uplny, fs)).toEqual({ zmena: null, dovod: "nic" });
  });
});
