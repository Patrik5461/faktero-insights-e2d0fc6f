import { describe, expect, it } from "vitest";
import { STLPCE_NESPRACOVANYCH, sumyRiadkuNespracovanych } from "./nespracovane-stlpce";
import { zlucNastavenia } from "./nastavenia-zoznamov";

describe("stĺpce Nespracovaných", () => {
  it("predvolene doterajšie stĺpce, bez DPH a DPH treba zakliknúť", () => {
    const { viditelne } = zlucNastavenia(STLPCE_NESPRACOVANYCH, []);
    expect(viditelne).toEqual(["druh", "dodavatel", "cislo", "datum", "datumDph", "suma", "nahral", "stav"]);
  });

  it("dodávateľ a stav sa nedajú skryť", () => {
    const { viditelne } = zlucNastavenia(STLPCE_NESPRACOVANYCH, [
      { company_id: "f", stlpce: ["zaklad", "dph", "suma"], filtre: [] },
    ]);
    expect(viditelne).toEqual(["dodavatel", "zaklad", "dph", "suma", "stav"]);
  });
});

describe("sumyRiadkuNespracovanych", () => {
  it("faktúra so rozpisom", () => {
    expect(sumyRiadkuNespracovanych({ typ: "nespracovany", druh: "faktura", suma: 123, zaklad: 100, dph: 23 })).toEqual({
      bezDph: 100,
      dph: 23,
      sDph: 123,
    });
  });

  it("bez rozpisu je základ aj DPH neznáma", () => {
    expect(sumyRiadkuNespracovanych({ typ: "nespracovany", suma: 50, zaklad: null, dph: null })).toEqual({
      bezDph: null,
      dph: null,
      sDph: 50,
    });
  });

  it("bloček berie netto, nie zaklad", () => {
    expect(sumyRiadkuNespracovanych({ typ: "blocek", suma: 12.3, netto: 10, dph: 2.3, zaklad: 999 })).toEqual({
      bezDph: 10,
      dph: 2.3,
      sDph: 12.3,
    });
  });

  it("dobropis sa ukazuje kladne — aj starší so zápornou sumou a kladným rozpisom", () => {
    expect(sumyRiadkuNespracovanych({ druh: "dobropis", suma: -430.5, zaklad: 350, dph: 80.5 })).toEqual({
      bezDph: 350,
      dph: 80.5,
      sDph: 430.5,
    });
    expect(sumyRiadkuNespracovanych({ druh: "dobropis", suma: 83.43, zaklad: 67.83, dph: 15.6 })).toEqual({
      bezDph: 67.83,
      dph: 15.6,
      sDph: 83.43,
    });
  });

  it("záporná suma iného druhu ostáva so znamienkom, rozpis sa zarovná", () => {
    expect(sumyRiadkuNespracovanych({ druh: "faktura", suma: -10, zaklad: 8, dph: 2 })).toEqual({
      bezDph: -8,
      dph: -2,
      sDph: -10,
    });
  });
});
