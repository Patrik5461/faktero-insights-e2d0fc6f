import { describe, expect, it, vi } from "vitest";
import { mapujFsDoklad } from "./ekasa";
import {
  overDavku,
  porovnajSFs,
  riadokVysledku,
  skupinaFiltra,
  stavOverenia,
  uidZQr,
  vyhodnotOdpovedFs,
  type OdpovedFs,
  type VysledokOverenia,
} from "./overenie-fs";

const UID = "O-75C96A3F7DCC43B2896A3F7DCC23B280";
const blocek = {
  qr_raw: UID,
  total_amount: 23.12,
  vat_amount: 4.21,
  issue_date: "2026-11-24",
  supplier_ico: "55965199",
};
const fs = { suma: 23.12, dph: 4.21, datum: "2026-11-24", ico: "55965199" };

describe("UID z QR", () => {
  it("nájde UID aj v odkaze a malými písmenami", () => {
    expect(uidZQr(`https://x.sk/?id=${UID.toLowerCase()}`)).toBe(UID);
    expect(uidZQr("bez uid")).toBeNull();
    expect(uidZQr(null)).toBeNull();
  });
});

describe("porovnanie s FS", () => {
  it("rovnaké údaje = žiadny rozdiel", () => {
    expect(porovnajSFs(blocek, fs)).toEqual([]);
  });
  it("suma", () => {
    expect(porovnajSFs({ ...blocek, total_amount: "23.50" }, fs)).toEqual([
      { pole: "suma", doklad: 23.5, fs: 23.12 },
    ]);
  });
  it("halier zo zaokrúhlenia nie je rozdiel", () => {
    expect(porovnajSFs({ ...blocek, total_amount: 23.13 }, fs)).toEqual([]);
  });
  it("DPH, aj keď FS DPH nevydala (= 0)", () => {
    expect(porovnajSFs({ ...blocek, vat_amount: 4.0 }, fs)).toEqual([{ pole: "dph", doklad: 4, fs: 4.21 }]);
    expect(porovnajSFs({ ...blocek, vat_amount: 1 }, { ...fs, dph: null })).toEqual([
      { pole: "dph", doklad: 1, fs: 0 },
    ]);
  });
  it("dátum", () => {
    expect(porovnajSFs({ ...blocek, issue_date: "2026-11-25" }, fs)).toEqual([
      { pole: "datum", doklad: "2026-11-25", fs: "2026-11-24" },
    ]);
  });
  it("IČO predajcu — vedúce nuly a medzery nevadia", () => {
    expect(porovnajSFs({ ...blocek, supplier_ico: "359 65199" }, { ...fs, ico: "35965199" })).toEqual([]);
    expect(porovnajSFs({ ...blocek, supplier_ico: "123456" }, { ...fs, ico: "00123456" })).toEqual([]);
    expect(porovnajSFs({ ...blocek, supplier_ico: "11111111" }, fs)).toEqual([
      { pole: "ico", doklad: "11111111", fs: "55965199" },
    ]);
  });
  it("prázdne pole na bločku sa nekontroluje", () => {
    expect(porovnajSFs({ qr_raw: UID, total_amount: null, issue_date: null }, fs)).toEqual([]);
  });
});

describe("stavy", () => {
  const v = (x: Partial<VysledokOverenia>): VysledokOverenia => ({
    expense_id: "1",
    uid: UID,
    stav: "overene",
    overene_at: "2026-12-08T10:00:00Z",
    fs,
    ...x,
  });
  it("bez UID", () => {
    expect(stavOverenia({ ...blocek, qr_raw: null }, null).stav).toBe("bez_uid");
    expect(skupinaFiltra("bez_uid")).toBe("neoverene");
  });
  it("bez výsledku a výsledok k inému UID = neoverené", () => {
    expect(stavOverenia(blocek, null).stav).toBe("neoverene");
    expect(stavOverenia(blocek, v({ uid: "O-0000000000000000" })).stav).toBe("neoverene");
  });
  it("overené / nesedí sa počíta naživo z údajov FS", () => {
    expect(stavOverenia(blocek, v({})).stav).toBe("overene");
    const r = stavOverenia({ ...blocek, total_amount: 30 }, v({}));
    expect(r.stav).toBe("nesedi");
    expect(r.rozdiely[0]!.pole).toBe("suma");
    // Opravený bloček je zelený, hoci uložený stav je „nesedi“.
    expect(stavOverenia(blocek, v({ stav: "nesedi" })).stav).toBe("overene");
  });
  it("nenájdené patrí do „Nesedí“, chyba do „Neoverené“", () => {
    expect(stavOverenia(blocek, v({ stav: "nenajdene", fs: null })).stav).toBe("nenajdene");
    expect(skupinaFiltra("nenajdene")).toBe("nesedi");
    expect(stavOverenia(blocek, v({ stav: "chyba", fs: null })).stav).toBe("neoverene");
  });
});

describe("odpoveď FS", () => {
  it("739 = obmedzenie", () => {
    const telo = {
      returnValue: -1,
      errorCode: "-39",
      errorDescription: "Overovanie dokladu je pre Vás momentálne zablokované. Akciu opakujte neskôr prosím.",
    };
    expect(vyhodnotOdpovedFs(739, telo, mapujFsDoklad)).toEqual({ druh: "limit" });
    expect(vyhodnotOdpovedFs(200, telo, mapujFsDoklad)).toEqual({ druh: "limit" });
  });
  it("nájdený doklad sa prevedie cez mapujFsDoklad", () => {
    const o = vyhodnotOdpovedFs(
      200,
      {
        returnValue: 0,
        receipt: {
          ico: "55965199",
          totalPrice: 23.12,
          issueDate: "24.11.2026 10:15:00",
          vatSummary: [{ vatRate: 0.23, vatBase: 16.24, vatAmount: 3.73 }, { vatRate: 0.19, vatBase: 2.52, vatAmount: 0.48 }],
          items: [],
        },
      },
      mapujFsDoklad,
    );
    expect(o).toEqual({ druh: "najdeny", fs: { suma: 23.12, dph: 4.21, datum: "2026-11-24", ico: "55965199" } });
  });
  it("bez dokladu = nenájdený, iný status = chyba", () => {
    expect(vyhodnotOdpovedFs(200, { returnValue: 0, receipt: null, notification: "x" }, mapujFsDoklad)).toEqual({
      druh: "nenajdeny",
      dovod: "x",
    });
    expect(vyhodnotOdpovedFs(503, null, mapujFsDoklad).druh).toBe("chyba");
  });
});

describe("dávka", () => {
  const polozky = [1, 2, 3, 4].map((i) => ({ id: `id${i}`, company_id: "c", uid: `${UID}${i}` }));

  it("pri 739 prestane, zvyšok nechá na ďalší beh", async () => {
    const odpovede: OdpovedFs[] = [
      { druh: "najdeny", fs },
      { druh: "nenajdeny", dovod: "x" },
      { druh: "limit" },
      { druh: "najdeny", fs },
    ];
    const dotaz = vi.fn(async () => odpovede.shift()!);
    const uloz = vi.fn(async () => {});
    const pauza = vi.fn(async () => {});
    const r = await overDavku(polozky, { dotaz, uloz, pauza });
    expect(r).toEqual({ overenych: 2, limit: true, zvysok: 2 });
    expect(dotaz).toHaveBeenCalledTimes(3);
    expect(uloz).toHaveBeenCalledTimes(2);
    expect(pauza).toHaveBeenCalledWith(3000);
  });

  it("bez obmedzenia overí všetko", async () => {
    const r = await overDavku(polozky, {
      dotaz: async () => ({ druh: "najdeny", fs }),
      uloz: async () => {},
      pauza: async () => {},
    });
    expect(r).toEqual({ overenych: 4, limit: false, zvysok: 0 });
  });

  it("riadok výsledku: stav, rozdiel, pokusy", () => {
    const p = { id: "e1", company_id: "c", uid: UID };
    const teraz = new Date("2026-12-08T10:00:00Z");
    const a = riadokVysledku(p, { druh: "najdeny", fs }, { ...blocek, total_amount: 20 }, null, teraz);
    expect(a.stav).toBe("nesedi");
    expect(a.rozdiel).toEqual([{ pole: "suma", doklad: 20, fs: 23.12 }]);
    expect(a.pokusy).toBe(1);
    const b = riadokVysledku(p, { druh: "chyba", dovod: "x" }, blocek, { uid: UID, pokusy: 2 }, teraz);
    expect(b).toMatchObject({ stav: "chyba", pokusy: 3, fs: null });
    const c = riadokVysledku(p, { druh: "najdeny", fs }, blocek, { uid: "O-INY", pokusy: 4 }, teraz);
    expect(c).toMatchObject({ stav: "overene", pokusy: 1 });
  });
});
