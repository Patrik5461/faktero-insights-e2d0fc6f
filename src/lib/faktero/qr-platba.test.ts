import { describe, it, expect } from "vitest";
import { spd, payBySquare, textQrPlatby, paymeOdkaz } from "./qr-platba";

const udaje = {
  iban: "SK03 7500 0000 0040 3280 9427",
  suma: 123.45,
  mena: "EUR",
  vs: "2026001",
  sprava: "Faktura 2026001",
  splatnost: "2026-09-09",
  prijemca: "Tobify s. r. o.",
};

describe("QR platby", () => {
  it("český SPD nesie účet, sumu aj symbol", () => {
    const s = spd(udaje);
    expect(s.startsWith("SPD*1.0*")).toBe(true);
    // IBAN bez medzier — s nimi ho banka neprečíta.
    expect(s).toContain("ACC:SK0375000000004032809427");
    expect(s).toContain("AM:123.45");
    expect(s).toContain("X-VS:2026001");
    expect(s).toContain("DT:20260909");
  });

  /*
    Toto je jadro chyby: slovenskej firme sa kreslil český formát, hoci sme
    sľubovali PAY by square. Kód vyzeral funkčne a banka ho nemusela prečítať.
  */
  it("slovenská firma dostane PAY by square, česká SPD", async () => {
    const sk = await textQrPlatby(udaje, "SK");
    expect(sk?.format).toBe("PAY by square");
    expect(sk?.text.startsWith("SPD")).toBe(false);

    const cz = await textQrPlatby(udaje, "CZ");
    expect(cz?.format).toBe("SPD");
    expect(cz?.text.startsWith("SPD*1.0*")).toBe(true);
  });

  it("PAY by square sa dá dekódovať späť na tie isté údaje", async () => {
    const text = await payBySquare(udaje);
    expect(text).toBeTruthy();
    const { decode } = await import("bysquare/pay");
    const späť: any = decode(text!);
    const p = späť.payments[0];
    expect(p.bankAccounts[0].iban).toBe("SK0375000000004032809427");
    expect(p.amount).toBe(123.45);
    expect(p.variableSymbol).toBe("2026001");
    expect(p.paymentDueDate).toBe("20260909");
  });

  /* Faktúra bez QR je stále platná faktúra — chyba nesmie zhodiť celé PDF. */
  it("nezmyselný vstup vráti null, nevyhodí výnimku", async () => {
    expect(await payBySquare({ ...udaje, iban: "nezmysel" })).toBeNull();
    expect(await textQrPlatby({ ...udaje, iban: "" }, "SK")).toBeNull();
    expect(await textQrPlatby({ ...udaje, suma: Number.NaN }, "SK")).toBeNull();
  });

  it("bez mena príjemcu sa PAY by square nezloží — doplní sa náhrada", async () => {
    const t = await textQrPlatby({ ...udaje, prijemca: null }, "SK");
    expect(t?.format).toBe("PAY by square");
  });
});

describe("PAY by square — verzia", () => {
  it("píše hlavičku 1.1.0, nie 1.2.0 (Fio banka 1.2.0 odmieta ako nepodporovaný typ)", async () => {
    const text = await payBySquare({ iban: "SK3112000000198742637541", suma: 12.5, mena: "EUR", vs: "2026001", prijemca: "Test s.r.o." });
    expect(text).toBeTruthy();
    // Prvé 4 bity = typ (0 = platba), ďalšie 4 = verzia; base32hex „04“ = 0000 0|001 00…
    expect(text!.slice(0, 2)).toBe("04");
    const { decode } = await import("bysquare/pay");
    expect(decode(text!).payments[0].amount).toBe(12.5);
  });
});

describe("PAYME odkaz", () => {
  it("skladá odkaz podľa štandardu SBA", () => {
    const u = paymeOdkaz({
      iban: "SK68 0720 0002 8919 8742 6353",
      suma: 200.3,
      mena: "EUR",
      vs: "2546874464",
      sprava: "Faktura 2026001",
      splatnost: "2026-12-05",
      prijemca: "Alice Cafee",
    })!;
    const q = new URL(u).searchParams;
    expect(u.startsWith("https://payme.sk/?V=1&")).toBe(true);
    expect(q.get("IBAN")).toBe("SK6807200002891987426353");
    expect(q.get("AM")).toBe("200.30");
    expect(q.get("DT")).toBe("20261205");
    expect(q.get("PI")).toBe("/VS2546874464/SS/KS");
    expect(q.get("CN")).toBe("Alice Cafee");
  });
  it("cudziu menu nepodporuje", () => {
    expect(paymeOdkaz({ iban: "SK68", suma: 10, mena: "CZK" })).toBeNull();
  });
});
