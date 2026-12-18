import { describe, expect, it } from "vitest";
import {
  nacitajVstup,
  VYTKA_PRIJATA_MIMO_PLATITELSTVA,
  VYTKA_VYSTAVENA_MIMO_PLATITELSTVA,
} from "./dph-vykazy.server";
import { kontrolnyVykaz, priznanie } from "./dph-vykazy";
import { priznaniCz } from "./cz-dph";

/*
  „Platiteľ DPH od“ (spätná registrácia, 18. 12. 2026): doklad s DUZP pred
  dňom registrácie je doklad neplatiteľa — do priznania ani KV nejde a z
  prijatého sa DPH neodpočíta. Bez dátumu sa výkaz nemení.
*/

function klient(tabulky: Record<string, any[]>) {
  return {
    from(t: string) {
      const riadky = tabulky[t] ?? [];
      const q: any = {
        select: () => q,
        eq: () => q,
        is: () => q,
        in: () => q,
        not: () => q,
        gte: () => q,
        lte: () => q,
        or: () => q,
        order: () => q,
        limit: () => q,
        range: () => q,
        maybeSingle: () => Promise.resolve({ data: riadky[0] ?? null, error: null }),
        single: () => Promise.resolve({ data: riadky[0] ?? null, error: null }),
        then: (ok: any, zle: any) => Promise.resolve({ data: riadky, error: null }).then(ok, zle),
      };
      return q;
    },
  };
}

const december = { rok: 2026, mesiac: 12 };

const faktura = (cislo: string, duzp: string, zaklad: number, sadzba: number) => ({
  id: cislo,
  invoice_number: cislo,
  type: "regular",
  status: "sent",
  issue_date: duzp,
  delivery_date: duzp,
  currency: "EUR",
  customer_ico: "12345678",
  customer_ic_dph: "SK2020123456",
  customer_name: "Odberateľ s.r.o.",
  subtotal: zaklad,
  vat_total: (zaklad * sadzba) / 100,
  total: zaklad + (zaklad * sadzba) / 100,
  invoice_items: [
    { vat_rate: sadzba, subtotal: zaklad, vat_amount: (zaklad * sadzba) / 100, quantity: 1, unit_price: zaklad },
  ],
});

const prijata = (cislo: string, duzp: string) => ({
  id: cislo,
  invoice_number: cislo,
  supplier_ic_dph: "SK2021987654",
  supplier_name: "Dodávateľ s.r.o.",
  issue_date: duzp,
  delivery_date: duzp,
  received_date: duzp,
  currency: "EUR",
  type: "regular",
  odpocet: true,
  amount_without_vat: 100,
  vat_amount: 23,
  amount_total: 123,
  items: [],
});

const doklady = {
  invoices: [faktura("F-PRED", "2026-12-10", 100, 23), faktura("F-PO", "2026-12-20", 200, 23)],
  purchase_invoices: [prijata("P-PRED", "2026-12-05"), prijata("P-PO", "2026-12-16")],
};

describe("výkazy k DPH a „platiteľ od“", () => {
  it("bez dátumu sa ráta všetko ako doteraz", async () => {
    const { vstup, vytky } = await nacitajVstup(
      klient({ ...doklady, companies: [{ country: "SK", vat_payer: true, vat_scheme: "sk_4" }] }) as any,
      "f",
      december,
    );
    const dp = priznanie(vstup);
    expect(dp.r03).toBe(300);
    expect(dp.r04).toBe(69);
    expect(dp.r19).toBe(46);
    expect(vytky.map((v) => v.text)).not.toContain(VYTKA_VYSTAVENA_MIMO_PLATITELSTVA);
  });

  it("platiteľ od 15. 12.: faktúra a odpočet spred registrácie vypadnú, s výtkou", async () => {
    const { vstup, vytky } = await nacitajVstup(
      klient({
        ...doklady,
        companies: [{ country: "SK", vat_payer: true, vat_scheme: "sk_4", vat_payer_od: "2026-12-15" }],
      }) as any,
      "f",
      december,
    );
    const dp = priznanie(vstup);
    expect(dp.r03).toBe(200);
    expect(dp.r04).toBe(46);
    expect(dp.r19).toBe(23);
    const kv = kontrolnyVykaz(vstup);
    expect(kv.a1.map((r: any) => r.f)).toEqual(["F-PO"]);
    expect(kv.b2.map((r: any) => r.f)).toEqual(["P-PO"]);
    expect(vytky).toContainEqual({ doklad: "F-PRED", text: VYTKA_VYSTAVENA_MIMO_PLATITELSTVA });
    expect(vytky).toContainEqual({ doklad: "P-PRED", text: VYTKA_PRIJATA_MIMO_PLATITELSTVA });
  });

  it("CZ plátce od 15. 12. — DPHDP3 počíta len doklady od registrácie", async () => {
    const cz = {
      invoices: [
        { ...faktura("F-PRED", "2026-12-10", 1000, 21), currency: "CZK", customer_ic_dph: "CZ12345678" },
        { ...faktura("F-PO", "2026-12-20", 2000, 21), currency: "CZK", customer_ic_dph: "CZ12345678" },
      ],
    };
    const firma = { country: "CZ", vat_payer: true, vat_scheme: "cz_platce" };
    const bez = await nacitajVstup(klient({ ...cz, companies: [firma] }) as any, "f", december);
    const s = await nacitajVstup(
      klient({ ...cz, companies: [{ ...firma, vat_payer_od: "2026-12-15" }] }) as any,
      "f",
      december,
    );
    expect(priznaniCz(bez.vstup).riadky.obrat23).toBe(3000);
    expect(priznaniCz(s.vstup).riadky.obrat23).toBe(2000);
    expect(priznaniCz(s.vstup).riadky.dan23).toBe(420);
  });

  it("bloček spred registrácie: výtka len keď nesie DPH (|DPH| ≥ 0,005)", async () => {
    const blocek = (cislo: string, dph: number) => ({
      id: cislo,
      document_number: cislo,
      supplier_name: "Obchod",
      issue_date: "2026-12-05",
      delivery_date: "2026-12-05",
      currency: "EUR",
      status: "processed",
      odpocet: true,
      net_amount: 10,
      vat_amount: dph,
      total_amount: 10 + dph,
    });
    const { vytky } = await nacitajVstup(
      klient({
        expense_documents: [blocek("B-DPH", 2.3), blocek("B-DROBNE", 0.004)],
        companies: [{ country: "SK", vat_payer: true, vat_scheme: "sk_4", vat_payer_od: "2026-12-15" }],
      }) as any,
      "f",
      december,
    );
    expect(vytky).toContainEqual({ doklad: "B-DPH", text: VYTKA_PRIJATA_MIMO_PLATITELSTVA });
    expect(vytky).not.toContainEqual({ doklad: "B-DROBNE", text: VYTKA_PRIJATA_MIMO_PLATITELSTVA });
  });
});
