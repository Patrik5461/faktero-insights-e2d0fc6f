import { describe, expect, it } from "vitest";
import {
  denPlatitelstva,
  maHranicePlatitelstva,
  mimoObdobiaPlatitelstva,
  moznostiSadziebRezimu,
  platitelKuDnu,
  rezimFirmy,
  rezimKuDnu,
  riadkySDphNeplatitela,
  sadzbaNovehoRiadku,
  sadzbyRezimu,
  vatPayerKuDnu,
} from "./dph-rezim";
import { jeNeplatitel } from "./uctovanie-agenda";
import { prehladSpatnejRegistracie, ukazatPanelSpatnejRegistracie } from "./spatna-registracia";
import { resolveVatClassification } from "./clenenie-vystavenej";

/* „Plátca DPH od“ — Patrik + Tony 18. 12. 2026 (CINZIA s.r.o., spätná registrácia). */

const czPlatitelOd = { country: "CZ", vat_payer: true, vat_scheme: "cz_platce", vat_payer_od: "2026-12-01" };
const skNeplatitelDo = {
  country: "SK",
  vat_payer: false,
  vat_scheme: "sk_neplatitel",
  vat_payer_do: "2026-11-30",
};

describe("platitelKuDnu", () => {
  it("prázdne hranice = dnešné postavenie pre každý deň", () => {
    const platitel = { country: "SK", vat_payer: true, vat_scheme: "sk_4" };
    const neplatitel = { country: "SK", vat_payer: false, vat_scheme: "sk_neplatitel" };
    for (const den of ["2020-01-01", "2026-12-18", null]) {
      expect(platitelKuDnu(platitel, den)).toBe(true);
      expect(platitelKuDnu(neplatitel, den)).toBe(false);
    }
    expect(maHranicePlatitelstva(platitel)).toBe(false);
    expect(rezimKuDnu(rezimFirmy(platitel), "2020-01-01")).toEqual(rezimFirmy(platitel));
  });

  it("platiteľ od 1. 12.: DUZP 30. 11. neplatiteľ, 1. 12. platiteľ", () => {
    expect(platitelKuDnu(czPlatitelOd, "2026-11-30")).toBe(false);
    expect(platitelKuDnu(czPlatitelOd, "2026-12-01")).toBe(true);
    expect(platitelKuDnu(czPlatitelOd, "2027-03-01")).toBe(true);
    // Doklad bez dátumu — dnešné postavenie.
    expect(platitelKuDnu(czPlatitelOd, null)).toBe(true);
  });

  it("zrušená registrácia (do 30. 11.): pred tým platiteľ, potom neplatiteľ", () => {
    expect(platitelKuDnu(skNeplatitelDo, "2026-11-30")).toBe(true);
    expect(platitelKuDnu(skNeplatitelDo, "2026-12-01")).toBe(false);
    // Aj „od“: platiteľ len v rozpätí.
    const rozpatie = { ...skNeplatitelDo, vat_payer_od: "2026-01-01" };
    expect(platitelKuDnu(rozpatie, "2025-12-31")).toBe(false);
    expect(platitelKuDnu(rozpatie, "2026-06-01")).toBe(true);
  });

  it("režim k dňu nesie vetu neplatiteľa krajiny, inak ostáva", () => {
    const r = rezimKuDnu(rezimFirmy(czPlatitelOd), "2026-11-30");
    expect(r.platitel).toBe(false);
    expect(r.schema).toBe("cz_neplatce");
    expect(r.textNaDoklad).toBe("Dodavatel není plátcem DPH.");
    expect(rezimKuDnu(rezimFirmy(czPlatitelOd), "2026-12-01").textNaDoklad).toBeNull();
    const p = rezimKuDnu(rezimFirmy(skNeplatitelDo), "2026-11-15");
    expect(p.platitel).toBe(true);
    expect(p.textNaDoklad).toBeNull();
  });

  it("deň dokladu = DUZP, inak vystavenie", () => {
    expect(denPlatitelstva({ delivery_date: "2026-11-30", issue_date: "2026-12-02" })).toBe("2026-11-30");
    expect(denPlatitelstva({ delivery_date: null, issue_date: "2026-12-02" })).toBe("2026-12-02");
    expect(denPlatitelstva({ delivery_date: "", issue_date: "2026-12-02T10:00:00" })).toBe("2026-12-02");
    expect(denPlatitelstva({})).toBeNull();
  });

  it("vatPayerKuDnu bez hraníc = staré `vat_payer !== false` (aj NULL)", () => {
    expect(vatPayerKuDnu({ vat_payer: null }, "2026-01-01")).toBe(true);
    expect(vatPayerKuDnu({ vat_payer: false }, "2026-01-01")).toBe(false);
    expect(vatPayerKuDnu(czPlatitelOd, "2026-11-30")).toBe(false);
    expect(vatPayerKuDnu(czPlatitelOd, "2026-12-01")).toBe(true);
  });

  it("mimoObdobiaPlatitelstva: bez hraníc nikdy (ani neplatiteľ § 7)", () => {
    expect(mimoObdobiaPlatitelstva({ country: "SK", vat_payer: false, vat_scheme: "sk_7" }, "2026-11-30")).toBe(false);
    expect(mimoObdobiaPlatitelstva(czPlatitelOd, "2026-11-30")).toBe(true);
    expect(mimoObdobiaPlatitelstva(czPlatitelOd, "2026-12-01")).toBe(false);
  });

  it("jeNeplatitel(firma, deň) podľa DUZP; bez dňa ako doteraz", () => {
    expect(jeNeplatitel(czPlatitelOd)).toBe(false);
    expect(jeNeplatitel(czPlatitelOd, "2026-11-30")).toBe(true);
    expect(jeNeplatitel(czPlatitelOd, "2026-12-01")).toBe(false);
    // Firma z prenosu bez režimu — nevieme, neblokuje sa.
    expect(jeNeplatitel({ vat_payer: false, vat_payer_od: "2026-12-01" }, "2026-11-30")).toBe(false);
  });
});

describe("sadzby formulára podľa DUZP", () => {
  const firma = rezimFirmy(czPlatitelOd);
  it("DUZP pred „platiteľ od“ ponúkne len 0 %, od neho 21/12/0", () => {
    const pred = rezimKuDnu(firma, "2026-11-30");
    const po = rezimKuDnu(firma, "2026-12-01");
    expect(sadzbyRezimu(pred, "2026-11-30")).toEqual([0]);
    expect(sadzbyRezimu(po, "2026-12-01")).toEqual([21, 12, 0]);
    expect(sadzbaNovehoRiadku(pred, { sadzbaProduktu: 21, den: "2026-11-30" })).toBe(0);
    expect(sadzbaNovehoRiadku(po, { sadzbaProduktu: 12, den: "2026-12-01" })).toBe(12);
  });
  it("riadok s 21 % pri DUZP pred registráciou zastaví odoslanie", () => {
    const riadky = [{ vat_rate: 21 }, { vat_rate: 0 }];
    expect(riadkySDphNeplatitela(rezimKuDnu(firma, "2026-11-30"), riadky)).toEqual([{ vat_rate: 21 }]);
    expect(riadkySDphNeplatitela(rezimKuDnu(firma, "2026-12-01"), riadky)).toEqual([]);
    // Sadzba, ktorú riadok už nesie, ostáva vo výbere (aby sa doklad ticho neprepol).
    expect(moznostiSadziebRezimu(rezimKuDnu(firma, "2026-11-30"), 21)).toEqual([0, 21]);
  });
});

describe("členenie DPH (Pohoda) podľa DUZP", () => {
  it("faktúra pred registráciou nedostane členenie platiteľa", () => {
    const firma = { country: "SK", vat_payer: true, vat_scheme: "sk_4", vat_payer_od: "2026-12-01" };
    const pred = resolveVatClassification(firma, {
      type: "regular",
      delivery_date: "2026-11-30",
      issue_date: "2026-12-02",
      vat_total: 0,
      customer_ico: "12345678",
    });
    const po = resolveVatClassification(firma, {
      type: "regular",
      delivery_date: "2026-12-01",
      issue_date: "2026-12-02",
      vat_total: 23,
      customer_ico: "12345678",
    });
    const bezHranic = resolveVatClassification(
      { country: "SK", vat_payer: true, vat_scheme: "sk_4" },
      { type: "regular", delivery_date: "2026-11-30", vat_total: 23, customer_ico: "12345678" },
    );
    expect(pred.auto.pohoda_clenenie_dph ?? null).toBeNull();
    expect(po.auto.pohoda_clenenie_dph).toBe(bezHranic.auto.pohoda_clenenie_dph);
    expect(po.auto.pohoda_clenenie_dph).toBeTruthy();
  });
});

describe("panel spätnej registrácie", () => {
  const od = "2026-12-01";
  const dnes = "2026-12-18";
  const vystavene = [
    // pred registráciou — nie
    { id: "v1", invoice_number: "F1", type: "regular", status: "sent", delivery_date: "2026-11-30", issue_date: "2026-12-01", subtotal: 100, vat_total: 0, currency: "CZK" },
    // po registrácii bez DPH — áno
    { id: "v2", invoice_number: "F2", type: "regular", status: "sent", delivery_date: "2026-12-01", subtotal: 1000, vat_total: 0, currency: "CZK", customer_name: "ABC" },
    { id: "v3", invoice_number: "F3", type: "regular", status: "paid", delivery_date: null, issue_date: "2026-12-10", subtotal: 500, vat_total: 0, currency: "CZK" },
    // s DPH — v poriadku
    { id: "v4", invoice_number: "F4", type: "regular", status: "sent", delivery_date: "2026-12-05", subtotal: 100, vat_total: 21, currency: "CZK" },
    // prenesenie, záloha, koncept, storno — nie
    { id: "v5", invoice_number: "F5", type: "regular", status: "sent", delivery_date: "2026-12-05", subtotal: 100, vat_total: 0, reverse_charge: true },
    { id: "v6", invoice_number: "Z6", type: "proforma", status: "sent", delivery_date: "2026-12-05", subtotal: 100, vat_total: 0 },
    { id: "v7", invoice_number: "F7", type: "regular", status: "draft", delivery_date: "2026-12-05", subtotal: 100, vat_total: 0 },
    { id: "v8", invoice_number: "F8", type: "regular", status: "cancelled", delivery_date: "2026-12-05", subtotal: 100, vat_total: 0 },
    // DUZP v budúcnosti — ešte nie
    { id: "v9", invoice_number: "F9", type: "regular", status: "sent", delivery_date: "2026-12-30", subtotal: 100, vat_total: 0 },
  ];
  const prijate = [
    { id: "p1", invoice_number: "D1", type: "regular", status: "unpaid", delivery_date: "2026-12-02", amount_without_vat: 200, vat_amount: 42, odpocet: false, currency: "CZK", supplier_name: "Dod" },
    // odpočet už je
    { id: "p2", invoice_number: "D2", type: "regular", status: "unpaid", delivery_date: "2026-12-02", amount_without_vat: 200, vat_amount: 42, odpocet: true },
    // pred registráciou
    { id: "p3", invoice_number: "D3", type: "regular", status: "unpaid", delivery_date: "2026-11-20", amount_without_vat: 200, vat_amount: 42, odpocet: false },
    // bez DPH
    { id: "p4", invoice_number: "D4", type: "regular", status: "unpaid", delivery_date: "2026-12-03", amount_without_vat: 200, vat_amount: 0, odpocet: false },
    // samozdanenie
    { id: "p5", invoice_number: "D5", type: "regular", status: "unpaid", delivery_date: "2026-12-03", amount_without_vat: 200, vat_amount: 42, odpocet: false, reverse_charge: true },
    // prijatá zálohová faktúra nie je daňový doklad
    { id: "p6", invoice_number: "D6", type: "proforma", status: "unpaid", delivery_date: "2026-12-03", amount_without_vat: 200, vat_amount: 42, odpocet: false },
  ];
  const blocky = [
    { id: "b1", document_number: "B1", status: "processed", issue_date: "2026-12-04", net_amount: 100, vat_amount: 21, odpocet: false, currency: "CZK" },
    { id: "b2", document_number: "B2", status: "new", issue_date: "2026-12-04", net_amount: 100, vat_amount: 21, odpocet: false },
    { id: "b3", document_number: "B3", status: "processed", issue_date: "2026-11-04", net_amount: 100, vat_amount: 21, odpocet: false },
  ];

  it("vyberie len doklady z obdobia spätnej registrácie, ktoré treba riešiť", () => {
    const p = prehladSpatnejRegistracie(od, dnes, { vystavene, prijate, blocky }, "CZK");
    expect(p.naOpravu.map((d) => d.id)).toEqual(["v2", "v3"]);
    expect(p.naOdpocet.map((d) => d.id)).toEqual(["p1", "b1"]);
    expect(p.suctyOpravy).toEqual([{ pocet: 2, zaklad: 1500, dph: 0, mena: "CZK" }]);
    expect(p.suctyOdpoctu).toEqual([{ pocet: 2, zaklad: 300, dph: 63, mena: "CZK" }]);
  });

  it("sumy v rôznych menách sa nesčítavajú", () => {
    const p = prehladSpatnejRegistracie(
      od,
      dnes,
      {
        vystavene: [
          { id: "a", type: "regular", status: "sent", delivery_date: "2026-12-02", subtotal: 10, vat_total: 0, currency: "EUR" },
          { id: "b", type: "regular", status: "sent", delivery_date: "2026-12-02", subtotal: 100, vat_total: 0 },
        ],
        prijate: [],
        blocky: [],
      },
      "CZK",
    );
    expect(p.suctyOpravy).toEqual([
      { pocet: 1, zaklad: 10, dph: 0, mena: "EUR" },
      { pocet: 1, zaklad: 100, dph: 0, mena: "CZK" },
    ]);
  });

  it("panel sa ukáže len platiteľovi s dátumom v minulosti", () => {
    expect(ukazatPanelSpatnejRegistracie({ vat_payer: true, vat_payer_od: "2026-12-01" }, dnes)).toBe(true);
    expect(ukazatPanelSpatnejRegistracie({ vat_payer: true, vat_payer_od: "2027-01-01" }, dnes)).toBe(false);
    expect(ukazatPanelSpatnejRegistracie({ vat_payer: true, vat_payer_od: null }, dnes)).toBe(false);
    expect(ukazatPanelSpatnejRegistracie({ vat_payer: false, vat_payer_od: "2026-12-01" }, dnes)).toBe(false);
  });
});
