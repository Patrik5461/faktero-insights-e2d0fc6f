import { describe, expect, it } from "vitest";
import { blocek, kurzZDoklada, prijata, vystavena } from "./mapovanie";

/*
  Audit 20. 12. 2026: prenos z Doklada nevyplnil prepočet do domácej meny
  (`*_eur`) a pri českej firme bral kurz len pri mene ≠ EUR — výkaz DPH potom
  počítal sumy v cudzej mene (MaxiTicket F202600011: 23 000 Kč ako 23 000 €).
*/
const o = { teraz: "2026-10-27T10:00:00.000Z", dnes: "2026-10-27" };
const faktura = (x: Record<string, unknown> = {}) =>
  ({
    documentId: "d1",
    type: "invoice",
    subType: "domestic_received",
    invoiceNumber: "F202600011",
    issuedAt: "2026-10-28T10:00:00Z",
    deliveryDate: "2026-10-23T10:00:00Z",
    dueDate: "2026-11-14T00:00:00Z",
    organizationName: "Dodávateľ s.r.o.",
    totalPrice: 123000,
    vatSummary: [{ taxBase: 100000, vatAmount: 23000, vatRate: 23 }],
    items: [{ name: "Práca", price: 100000, quantity: 1, vatRate: 23 }],
    currency: "CZK",
    exchangeRate: 24.26,
    ...x,
  }) as any;

describe("kurz z Doklada", () => {
  it("SK firma: kurz ECB ostáva, zástupná 1 a domáca mena nie sú kurz", () => {
    expect(kurzZDoklada("CZK", 24.26, "SK")).toBe(24.26);
    expect(kurzZDoklada("CZK", 1, "SK")).toBeNull();
    expect(kurzZDoklada("EUR", 24.26, "SK")).toBeNull();
    expect(kurzZDoklada("USD", null, "SK")).toBeNull();
  });
  it("CZ firma: kurz Doklada (cudzej meny za 1 Kč) sa prevráti na Kč za 1 jednotku", () => {
    expect(kurzZDoklada("USD", 0.04698, "CZ")).toBe(21.285653);
    expect(kurzZDoklada("EUR", 0.04, "CZ")).toBe(25);
    expect(kurzZDoklada("CZK", 0.04, "CZ")).toBeNull();
  });

  it("prijatá faktúra SK firmy v Kč dostane sumy v eurách", () => {
    const h = prijata(faktura(), { ...o, krajina: "SK" }).hlavicka as any;
    expect(h.exchange_rate).toBe(24.26);
    expect(h.amount_without_vat_eur).toBe(4122.01);
    expect(h.vat_amount_eur).toBe(948.06);
  });

  it("prijatá faktúra CZ firmy v eurách dostane kurz aj sumy v korunách", () => {
    const h = prijata(faktura({ currency: "EUR", exchangeRate: 0.04, totalPrice: 121, vatSummary: [{ taxBase: 100, vatAmount: 21, vatRate: 21 }], items: [{ name: "x", price: 100, quantity: 1, vatRate: 21 }] }), { ...o, krajina: "CZ" }).hlavicka as any;
    expect(h.exchange_rate).toBe(25);
    expect(h.amount_without_vat_eur).toBe(2500);
    expect(h.vat_amount_eur).toBe(525);
  });

  it("bez kurzu ostane prepočet prázdny (doplní ho Faktero, výkaz ho ohlási)", () => {
    const h = prijata(faktura({ exchangeRate: 1 }), { ...o, krajina: "SK" }).hlavicka as any;
    expect(h.exchange_rate).toBeNull();
    expect(h.amount_without_vat_eur).toBeNull();
  });

  it("vystavená faktúra v cudzej mene nesie subtotal_eur, vat_total_eur, total_eur", () => {
    const h = vystavena(faktura({ subType: "domestic_exposed" }), { ...o, krajina: "SK" }).hlavicka as any;
    expect(h.exchange_rate).toBe(24.26);
    expect(h.subtotal_eur).toBe(4122.01);
    expect(h.vat_total_eur).toBe(948.06);
    expect(h.total_eur).toBe(5070.07);
  });

  it("bloček je v domácej mene firmy — pri českej v korunách", () => {
    const b = (krajina: "SK" | "CZ") =>
      blocek({ documentId: "b", type: "receipt", issuedAt: "2026-10-01T10:00:00Z", totalPrice: 121, vatSummary: [{ taxBase: 100, vatAmount: 21, vatRate: 21 }] } as any, { ...o, krajina });
    expect(b("CZ").currency).toBe("CZK");
    expect(b("SK").currency).toBe("EUR");
  });
});
