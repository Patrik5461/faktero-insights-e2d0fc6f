/*
  DPH ručne potvrdená (Patrik 8. 12. 2026) — GoDaddy „Net 21,99, VAT (23 %) 5,10“,
  21,99 × 23 % = 5,06. Odchýlka v zaokrúhlení prejde bez okna, nad ním len
  s potvrdením (do hornej hranice max(1,00; 2 % DPH)), nezákonná sadzba nikdy.
*/
import { describe, expect, it } from "vitest";
import {
  hornaHranicaOdchylky,
  odchylkyDph,
  priznakRucnejDph,
  rucnaOdchylkaDph,
  skontrolujDph,
  skontrolujDphDokladu,
} from "./dph-pravidlo";
import { kontrolaSadziebPrijatej } from "./rozpis-dph-kontrola";
import { stlpceRucnejDph } from "./dph-pravidlo.server";
import {
  dphZoVstupu,
  kontrolaFormulara,
  lenNepotvrdenaRucnaDph,
  maRucnuDph,
  odchylkyNaPotvrdenie,
  oznacRucnuDph,
  zleRiadky,
  zmenaZakladu,
} from "@/components/faktero/dph-formular";
import { stlpceRucnejDphKlienta } from "@/components/faktero/RucnaDph";

const zaklad = { krajina: "SK" as const, den: "2026-12-01" };
const godaddy = [{ sadzba: 23, zaklad: 21.99, dph: 5.1 }];

describe("horná hranica ručnej DPH", () => {
  it("väčšie z 1,00 a 2 % vypočítanej DPH", () => {
    expect(hornaHranicaOdchylky(5.06)).toBe(1);
    expect(hornaHranicaOdchylky(50)).toBe(1);
    expect(hornaHranicaOdchylky(230)).toBe(4.6);
    expect(hornaHranicaOdchylky(-230)).toBe(4.6);
  });
});

describe("skontrolujDph s ručnou DPH", () => {
  it("odchýlka v tolerancii (±0,02) prejde bez okna", () => {
    const r = [{ sadzba: 23, zaklad: 21.99, dph: 5.07 }];
    expect(skontrolujDph({ ...zaklad, rozpis: r, zaklad: 21.99, dph: 5.07 })).toEqual([]);
    expect(odchylkyDph(r)).toEqual([]);
    expect(dphZoVstupu(r[0]!, 5.07).naPotvrdenie).toBeUndefined();
  });

  it("nad toleranciu bez potvrdenia = chyba `odchylka`", () => {
    const ch = skontrolujDph({ ...zaklad, rozpis: godaddy, zaklad: 21.99, dph: 5.1 });
    expect(ch).toHaveLength(1);
    expect(ch[0]!.kod).toBe("odchylka");
    expect(ch[0]!.text).toContain("5,06");
  });

  it("s potvrdením = OK a príznak s odchýlkou", () => {
    expect(skontrolujDph({ ...zaklad, rozpis: godaddy, zaklad: 21.99, dph: 5.1, potvrdenaOdchylka: true })).toEqual([]);
    expect(rucnaOdchylkaDph(godaddy)).toBe(0.04);
    const p = priznakRucnejDph(godaddy, "u-1", undefined, new Date("2026-12-08T10:00:00Z"));
    expect(p).toEqual({ dph_rucne_potvrdene_at: "2026-12-08T10:00:00.000Z", dph_rucne_potvrdil: "u-1", dph_rucna_odchylka: 0.04 });
  });

  it("nad hornú hranicu = chyba aj s potvrdením", () => {
    const r = [{ sadzba: 23, zaklad: 100, dph: 24.5 }]; // 1,50 > 1,00
    const ch = skontrolujDph({ ...zaklad, rozpis: r, zaklad: 100, dph: 24.5, potvrdenaOdchylka: true });
    expect(ch.map((c) => c.kod)).toEqual(["dph"]);
    expect(ch[0]!.text).toContain("najviac o 1,00");
    expect(odchylkyDph(r)[0]!.stav).toBe("nad_hranicou");
    expect(priznakRucnejDph(r, "u-1").dph_rucne_potvrdene_at).toBeNull();
  });

  it("nezákonná sadzba = chyba aj s potvrdením", () => {
    const r = [{ sadzba: 30.5, zaklad: 100, dph: 30.5 }];
    const ch = skontrolujDph({ ...zaklad, rozpis: r, zaklad: 100, dph: 30.5, potvrdenaOdchylka: true });
    expect(ch.some((c) => c.kod === "sadzba")).toBe(true);
  });

  it("súčty rozpisu musia sedieť s hlavičkou aj pri ručnej DPH", () => {
    const ch = skontrolujDph({ ...zaklad, rozpis: godaddy, zaklad: 21.99, dph: 5.06, potvrdenaOdchylka: true });
    expect(ch.map((c) => c.kod)).toEqual(["hlavicka"]);
  });
});

describe("skontrolujDphDokladu (server, spúšťač)", () => {
  const novy = {
    vat_breakdown: godaddy,
    amount_without_vat: 21.99,
    vat_amount: 5.1,
    amount_total: 27.09,
    issue_date: "2026-12-01",
    status: "received",
    type: "regular",
  };
  it("nový doklad: bez potvrdenia chyba, s `potvrditOdchylkuDph` OK", () => {
    expect(skontrolujDphDokladu("purchase_invoices", novy, "SK").map((c) => c.kod)).toEqual(["odchylka"]);
    expect(skontrolujDphDokladu("purchase_invoices", novy, "SK", null, true)).toEqual([]);
  });
  it("príznak sa nedá podvrhnúť stĺpcom v zápise — rozhoduje len potvrdenie z UI", () => {
    const podvrh = { ...novy, dph_rucne_potvrdene_at: "2026-12-08T10:00:00Z" };
    expect(skontrolujDphDokladu("purchase_invoices", podvrh, "SK")).toHaveLength(1);
  });
  it("potvrdený doklad: zmena dátumu prejde, zmena rozpisu bez nového potvrdenia nie", () => {
    const stary = { ...novy, dph_rucne_potvrdene_at: "2026-12-08T10:00:00Z" };
    expect(skontrolujDphDokladu("purchase_invoices", { issue_date: "2026-12-02" }, "SK", stary)).toEqual([]);
    const ina = [{ sadzba: 23, zaklad: 21.99, dph: 5.12 }];
    expect(
      skontrolujDphDokladu("purchase_invoices", { vat_breakdown: ina, vat_amount: 5.12, amount_total: 27.11 }, "SK", stary),
    ).toHaveLength(1);
  });
  it("bloček rovnako", () => {
    const b = { vat_breakdown: godaddy, net_amount: 21.99, vat_amount: 5.1, total_amount: 27.09, issue_date: "2026-12-01" };
    expect(skontrolujDphDokladu("expense_documents", b, "SK")).toHaveLength(1);
    expect(skontrolujDphDokladu("expense_documents", b, "SK", null, true)).toEqual([]);
  });
  it("stĺpce príznaku servera len s `potvrditOdchylkuDph: true`", () => {
    expect(stlpceRucnejDph(novy, "u-1")).toEqual({});
    expect(stlpceRucnejDph(novy, "u-1", { potvrditOdchylkuDph: false })).toEqual({});
    const s = stlpceRucnejDph(novy, "u-1", { potvrditOdchylkuDph: true });
    expect(s.dph_rucne_potvrdil).toBe("u-1");
    expect(s.dph_rucna_odchylka).toBe(0.04);
  });
});

describe("formulár", () => {
  it("nepotvrdená odchýlka: kontrola povie `dph_rucne_nepotvrdena`, uloženie sa opýta", () => {
    const k = kontrolaFormulara({ riadky: godaddy, krajina: "SK", den: "2026-12-01", celkomDokladu: 27.09 });
    expect(k.ok).toBe(false);
    expect(lenNepotvrdenaRucnaDph(k)).toBe(true);
    expect(odchylkyNaPotvrdenie(godaddy)).toHaveLength(1);
    expect(zleRiadky(godaddy, [23, 19, 5, 0]).has(0)).toBe(true);
  });
  it("po potvrdení (dph_rucne) prejde aj súlad so sumou dokladu 27,09", () => {
    const r = oznacRucnuDph(godaddy);
    expect(r[0]!.dph_rucne).toBe(true);
    expect(maRucnuDph(r)).toBe(true);
    const k = kontrolaFormulara({ riadky: r, krajina: "SK", den: "2026-12-01", celkomDokladu: 27.09 });
    expect(k).toEqual({ ok: true, chyby: [] });
    expect(zleRiadky(r, [23, 19, 5, 0]).size).toBe(0);
    expect(stlpceRucnejDphKlienta(r).dph_rucne_potvrdene_at).toBeTruthy();
  });
  it("zmena základu príznak riadku zruší a DPH prepočíta", () => {
    const r = zmenaZakladu(oznacRucnuDph(godaddy)[0]!, 30);
    expect(r).toEqual({ sadzba: 23, zaklad: 30, dph: 6.9 });
    expect(stlpceRucnejDphKlienta([r])).toEqual({
      dph_rucne_potvrdene_at: null,
      dph_rucne_potvrdil: null,
      dph_rucna_odchylka: null,
    });
  });
  it("nad hornú hranicu formulár nepustí ani s príznakom", () => {
    const r = [{ sadzba: 23, zaklad: 100, dph: 24.5, dph_rucne: true }];
    const k = kontrolaFormulara({ riadky: r, krajina: "SK", den: "2026-12-01" });
    expect(k.ok).toBe(false);
    expect(lenNepotvrdenaRucnaDph(k)).toBe(false);
    expect(dphZoVstupu(r[0]!, 24.5).odmietnuta).toBe(true);
  });
});

describe("uložený doklad (detail, zaúčtovanie)", () => {
  const d = {
    vat_breakdown: godaddy,
    amount_without_vat: 21.99,
    vat_amount: 5.1,
    amount_total: 27.09,
    currency: "EUR",
    issue_date: "2026-12-01",
    supplier_ic_dph: "SK2020000000",
  };
  it("bez príznaku je to chyba, s príznakom nie", () => {
    expect(kontrolaSadziebPrijatej(d, "SK").kontrola.ok).toBe(false);
    expect(kontrolaSadziebPrijatej({ ...d, dph_rucne_potvrdene_at: "2026-12-08T10:00:00Z" }, "SK").kontrola.ok).toBe(true);
  });
});
