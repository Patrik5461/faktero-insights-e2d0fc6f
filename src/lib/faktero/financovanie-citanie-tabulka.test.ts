import { describe, expect, it } from "vitest";
import {
  chybaDatumSplatok,
  datumySplatok,
  neuplnaTabulka,
  normalizujOdpoved,
  normalizujSplatky,
  prvaSplatnostZPravidla,
  spojPrecitane,
  vyhradyKuKalendaru,
  zlucSuroveRiadky,
} from "./financovanie-citanie";

/**
 * Príloha úverovej zmluvy „Prehľad splátok“ (Timotea, 16. 12. 2026): tabuľka
 * poradie / splátka / istina / úrok / nesplatné úroky / zostatok, bez dátumov.
 * Riadky sa preberajú presne, aj mimoriadna splátka č. 4; nič sa nedopočítava.
 */

const ISTINA = 63559.44;

/** 72 riadkov ako v prílohe: anuita 802,67 a mimoriadna splátka č. 4. */
function tabulka(): any[] {
  const riadky: any[] = [];
  let zostatok = ISTINA;
  const urok = 0.0459 / 12;
  for (let n = 1; n <= 72; n++) {
    let u = Math.round(zostatok * urok * 100) / 100;
    let ist = n === 4 ? 13893.94 : Math.round((802.67 - u) * 100) / 100;
    if (n === 4) u = 236.67;
    if (n === 72) ist = Math.round(zostatok * 100) / 100;
    zostatok = Math.round((zostatok - ist) * 100) / 100;
    riadky.push({
      number: n,
      due_date: null,
      // Model vracia sumy aj ako text so slovenským zápisom.
      amount: n === 4 ? "14 130,61" : Math.round((ist + u) * 100) / 100,
      principal_part: n === 4 ? "13 893,94" : ist,
      interest_part: u,
      remaining_principal: zostatok,
    });
  }
  return riadky;
}

describe("tabuľka bez dátumov — podľa poradia", () => {
  it("prevezme všetkých 72 riadkov presne, aj mimoriadnu splátku", () => {
    const r = normalizujSplatky(tabulka());
    expect(r).toHaveLength(72);
    expect(r[3]).toMatchObject({ number: 4, amount: 14130.61, principal_part: 13893.94, interest_part: 236.67 });
    expect(r.every((x) => x.due_date === "")).toBe(true);
    expect(r.map((x) => x.posun_mesiacov)).toEqual(Array.from({ length: 72 }, (_, i) => i));
    const istiny = Math.round(r.reduce((s, x) => s + x.principal_part, 0) * 100) / 100;
    expect(istiny).toBe(ISTINA);
  });

  it("zoradí podľa poradia a zahodí zdvojený riadok (čítanie po stranách)", () => {
    const t = tabulka();
    const r = normalizujSplatky([t[2], t[0], t[1], t[1]]);
    expect(r.map((x) => x.principal_part)).toEqual([t[0], t[1], t[2]].map((x) => x.principal_part));
  });

  it("dátumy dopočíta z prvej splatnosti po mesiacoch", () => {
    const r = datumySplatok(normalizujSplatky(tabulka()), "2026-11-15");
    expect(r[0].due_date).toBe("2026-11-15");
    expect(r[3].due_date).toBe("2027-02-15");
    expect(r[71].due_date).toBe("2032-10-15");
    expect(chybaDatumSplatok(r)).toBe(false);
    expect(chybaDatumSplatok(normalizujSplatky(tabulka()))).toBe(true);
  });

  it("riadky s dátumom z dokumentu nechá tak", () => {
    const r = normalizujSplatky([{ number: 1, due_date: "2026-06-19", amount: 100 }]);
    expect(datumySplatok(r, "2027-01-01")[0].due_date).toBe("2026-06-19");
  });
});

describe("pravidlo splatnosti z dokumentu", () => {
  const pravidlo = { hranica_dna: 15, den_ak_do_hranice: 1, den_ak_po_hranici: 15 };

  it("poskytnutie do 15. → 1. deň nasledujúceho mesiaca, po 15. → 15. deň", () => {
    expect(prvaSplatnostZPravidla({ disbursement_date: "2026-10-10", due_day_rule: pravidlo })).toBe("2026-11-01");
    expect(prvaSplatnostZPravidla({ disbursement_date: "2026-10-20", due_day_rule: pravidlo })).toBe("2026-11-15");
    expect(prvaSplatnostZPravidla({ disbursement_date: "2026-12-20", due_day_rule: pravidlo })).toBe("2027-01-15");
  });

  it("pevný deň v mesiaci a bez dňa poskytnutia nič", () => {
    expect(prvaSplatnostZPravidla({ disbursement_date: "2026-01-31", due_day_of_month: 31 })).toBe("2026-02-28");
    expect(prvaSplatnostZPravidla({ due_day_rule: pravidlo })).toBeNull();
    expect(prvaSplatnostZPravidla({ disbursement_date: "2026-10-10" })).toBeNull();
  });

  it("zmluva: dátumy z pravidla s výhradou na kontrolu", () => {
    const z = normalizujOdpoved({
      kind: "uver",
      principal: ISTINA,
      term_months: 72,
      disbursement_date: "2026-10-20",
      due_day_rule: pravidlo,
      first_installment_months_after_disbursement: 1,
      splatky: tabulka(),
    });
    expect(z.splatky).toHaveLength(72);
    expect(z.first_due_date).toBe("2026-11-15");
    expect(z.splatky[1].due_date).toBe("2026-12-15");
    expect(z.interest_from).toBe("2026-10-20");
    expect(z.vyhrady.join(" ")).toMatch(/dopočítané z pravidla/);
    expect(z.vyhrady.join(" ")).not.toMatch(/Súčet istín|chýbajú riadky|nenadväzuje/);
  });

  it("zmluva bez dňa poskytnutia: riadky ostanú, dátum doplní človek", () => {
    const z = normalizujOdpoved({
      kind: "uver",
      principal: ISTINA,
      due_date_rule_text: "Splatné 1. alebo 15. dňa podľa dňa poskytnutia.",
      splatky: tabulka(),
    });
    expect(z.splatky).toHaveLength(72);
    expect(z.first_due_date).toBeNull();
    expect(z.term_months).toBe(72);
    expect(z.vyhrady.join(" ")).toMatch(/zadajte splatnosť prvej splátky.*Pravidlo z dokumentu/);
  });

  it("spojenie: tabuľka z prílohy, prvá splatnosť zo zmluvy", () => {
    const zmluva = normalizujOdpoved({ kind: "uver", principal: ISTINA, first_due_date: "2026-11-01" });
    const priloha = normalizujOdpoved({ kind: "uver", principal: ISTINA, splatky: tabulka() });
    const s = spojPrecitane([zmluva, priloha]);
    expect(s.splatky).toHaveLength(72);
    expect(s.splatky[0].due_date).toBe("2026-11-01");
    expect(s.splatky[71].due_date).toBe("2032-10-01");
  });
});

describe("kontroly prečítanej tabuľky", () => {
  it("súčet istín, ktorý nesedí ani o pár centov, ukáže", () => {
    const r = normalizujSplatky(tabulka());
    r[10] = { ...r[10], principal_part: r[10].principal_part - 0.1 };
    const v = vyhradyKuKalendaru({ principal: ISTINA, splatky: r, term_months: 72 });
    expect(v.join(" ")).toMatch(/Súčet istín.*rozdiel 0\.10/);
  });

  it("zle prečítanú istinu prezradí zostatok", () => {
    const r = normalizujSplatky(tabulka());
    r[20] = { ...r[20], principal_part: r[20].principal_part + 50 };
    const v = vyhradyKuKalendaru({ principal: ISTINA, splatky: r, term_months: 72 });
    expect(v.join(" ")).toMatch(/nenadväzuje na istinu v riadkoch č\. 21/);
  });

  it("dieru v poradí ukáže", () => {
    const t = tabulka();
    const r = normalizujSplatky([...t.slice(0, 30), ...t.slice(31)]);
    const v = vyhradyKuKalendaru({ principal: ISTINA, splatky: r, term_months: 72 });
    expect(v.join(" ")).toMatch(/chýbajú riadky/);
  });

  it("časti vyššie ako celá splátka ukáže", () => {
    const r = normalizujSplatky([{ number: 1, due_date: "2026-01-01", amount: 100, principal_part: 90, interest_part: 20 }]);
    expect(vyhradyKuKalendaru({ principal: null, splatky: r, term_months: 1 }).join(" ")).toMatch(/vyššie ako celá splátka/);
  });
});

describe("dlhá tabuľka — čítanie po stranách", () => {
  it("neúplná tabuľka: menej riadkov než splátok alebo diera v poradí", () => {
    const t = tabulka();
    expect(neuplnaTabulka({ term_months: 72, splatky: t })).toBe(false);
    expect(neuplnaTabulka({ term_months: 72, splatky: t.slice(0, 40) })).toBe(true);
    expect(neuplnaTabulka({ splatky: [...t.slice(0, 20), ...t.slice(25)] })).toBe(true);
    // Bez riadkov sa berie, že tabuľka v dokumente nie je.
    expect(neuplnaTabulka({ term_months: 72, splatky: [] })).toBe(false);
  });

  it("riadky zo strán doplnia chýbajúce, existujúce neprepíšu", () => {
    const t = tabulka();
    const prvy = t.slice(0, 40);
    const strany = [t.slice(0, 63), t.slice(63)];
    const spolu = zlucSuroveRiadky(prvy, strany);
    expect(spolu).toHaveLength(72);
    expect(normalizujSplatky(spolu)).toHaveLength(72);
    expect(neuplnaTabulka({ term_months: 72, splatky: spolu })).toBe(false);
  });
});
