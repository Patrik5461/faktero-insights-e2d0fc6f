import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  PAYMENT_METHODS,
  isdocKodPlatby,
  normalizePaymentMethod,
  paymentMethodLabel,
  platbaNaUcetQrom,
  pohodaFormaUhrady,
  ublJePrevod,
  ublKodPlatby,
  VYDANA_BEZ_PLATBY_NA_UCET,
} from "./payment-method";
import { PLATOBNE_PROSTRIEDKY_UNCL4461 } from "./efaktura/kontrola/ciselniky";
import { preloz } from "@/lib/i18n/jazyk";

/** Hodnoty enumu zo schémy — nie odpísané ručne, nech test zachytí aj zmenu XSD. */
function enumZoSchemy(subor: string, odZnacky: string, poZnacku: string): Set<string> {
  const xsd = readFileSync(new URL(subor, import.meta.url), "utf8");
  const od = xsd.indexOf(odZnacky);
  const kus = xsd.slice(od, xsd.indexOf(poZnacku, od));
  return new Set([...kus.matchAll(/enumeration value="([^"]+)"/g)].map((m) => m[1]));
}

const POHODA = enumZoSchemy(
  "../../../e2e/schemy/pohoda/type.xsd",
  '<xsd:element name="paymentType" minOccurs="0" >',
  "</xsd:restriction>",
);
const ISDOC = enumZoSchemy(
  "./schemy/isdoc-invoice-6.0.2.xsd",
  '<xs:simpleType name="PaymentMeansCodeType">',
  "</xs:restriction>",
);

describe("spôsoby úhrady a ich kódy v exportoch", () => {
  it("enumy zo schém sa načítali", () => {
    expect([...POHODA]).toEqual(
      expect.arrayContaining([
        "draft",
        "cash",
        "delivery",
        "creditcard",
        "advance",
        "compensation",
      ]),
    );
    expect([...ISDOC]).toEqual(expect.arrayContaining(["10", "42", "48", "50", "97"]));
  });

  it.each(PAYMENT_METHODS.map((m) => m.value))("%s má Pohodu, ISDOC aj UBL z číselníka", (kod) => {
    expect(POHODA.has(pohodaFormaUhrady(kod)), "Pohoda").toBe(true);
    expect(ISDOC.has(String(isdocKodPlatby(kod))), "ISDOC").toBe(true);
    expect(
      PLATOBNE_PROSTRIEDKY_UNCL4461.has(ublKodPlatby(kod, "SK3112000000198742637541")),
      "UBL",
    ).toBe(true);
    expect(PLATOBNE_PROSTRIEDKY_UNCL4461.has(ublKodPlatby(kod, null)), "UBL bez IBAN").toBe(true);
  });

  it("konkrétne kódy", () => {
    const tab = PAYMENT_METHODS.map((m) => [
      m.value,
      pohodaFormaUhrady(m.value),
      isdocKodPlatby(m.value),
      ublKodPlatby(m.value, "SK3112000000198742637541"),
    ]);
    expect(tab).toEqual([
      ["bank_transfer", "draft", 42, "58"],
      ["card", "creditcard", 48, "48"],
      ["cash", "cash", 10, "10"],
      ["cod", "delivery", 50, "10"],
      ["compensation", "compensation", 97, "97"],
      ["online", "creditcard", 48, "68"],
      ["paypal", "creditcard", 48, "68"],
      ["advance", "advance", 97, "97"],
    ]);
  });

  it("staršie kódy ostávajú, ako boli (zlaté vzorky Pohody)", () => {
    expect(pohodaFormaUhrady("prevod")).toBe("draft");
    expect(pohodaFormaUhrady("hotovost")).toBe("cash");
    expect(pohodaFormaUhrady("karta")).toBe("creditcard");
    expect(pohodaFormaUhrady("dobierka")).toBe("delivery");
    expect(pohodaFormaUhrady("zapocet")).toBe("compensation");
    expect(pohodaFormaUhrady("inkaso")).toBe("encashment");
    expect(pohodaFormaUhrady("zaloha")).toBe("advance");
    expect(pohodaFormaUhrady(null)).toBe("draft");
    expect(pohodaFormaUhrady("nieco")).toBe("draft");
    expect(isdocKodPlatby(null)).toBe(42);
    expect(isdocKodPlatby("nieco")).toBe(42);
  });

  it("prevod: SEPA 58 na IBAN, inak 30; IBAN patrí len k prevodu", () => {
    expect(ublKodPlatby("bank_transfer", "sk31 1200 0000 1987 4263 7541")).toBe("58");
    expect(ublKodPlatby("bank_transfer", null)).toBe("30");
    expect(ublKodPlatby(null, "SK3112000000198742637541")).toBe("58");
    expect(ublJePrevod("58") && ublJePrevod("30")).toBe(true);
    for (const k of ["10", "48", "68", "97"]) expect(ublJePrevod(k)).toBe(false);
  });

  it("legacy aliasy", () => {
    expect(normalizePaymentMethod("gopay")).toBe("online");
    expect(normalizePaymentMethod("zapocet")).toBe("compensation");
    expect(normalizePaymentMethod("offset")).toBe("compensation");
    expect(normalizePaymentMethod("zaloha")).toBe("advance");
    expect(normalizePaymentMethod("dobierka")).toBe("cod");
    expect(normalizePaymentMethod("prevod")).toBe("bank_transfer");
    expect(normalizePaymentMethod(null)).toBe("bank_transfer");
    expect(paymentMethodLabel("gopay")).toBe("Platba online (platobná brána)");
    expect(paymentMethodLabel("zaloha")).toBe("Uhradené zálohou");
  });

  it("QR len tam, kde sa platí na účet (hotovosť a karta ako doteraz)", () => {
    for (const k of ["bank_transfer", "cash", "card", null]) expect(platbaNaUcetQrom(k)).toBe(true);
    for (const k of ["cod", "compensation", "advance", "online", "paypal"])
      expect(platbaNaUcetQrom(k)).toBe(false);
  });

  it("dobierka sa na účte hľadá, zápočet/brána/PayPal/záloha nie", () => {
    expect(VYDANA_BEZ_PLATBY_NA_UCET.has("cod")).toBe(false);
    expect(VYDANA_BEZ_PLATBY_NA_UCET.has("bank_transfer")).toBe(false);
    for (const k of ["cash", "card", "compensation", "online", "paypal", "advance"])
      expect(VYDANA_BEZ_PLATBY_NA_UCET.has(k)).toBe(true);
  });

  it("každý názov má preklad do CZ aj DE", () => {
    for (const m of PAYMENT_METHODS)
      for (const j of ["cs", "de"] as const) {
        if (m.value === "paypal" || (j === "cs" && ["Karta", "Zápočet"].includes(m.label)))
          continue;
        expect(preloz(j, m.label), `${m.value} ${j}`).not.toBe(m.label);
      }
  });
});
