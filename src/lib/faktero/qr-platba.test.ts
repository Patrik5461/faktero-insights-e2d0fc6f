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
  /*
    Fio banka hlásila „nepodporovaný QR“ pri hlavičke 2 (1.2.0) aj 1 (1.1.0).
    Pole Version v hlavičke je verzia typu PAY by square — podľa špecifikácie
    1.1.0 aj 1.2.0 (tabuľka 4) je to 0. Dekódujem ručne podľa špecifikácie,
    nie knižnicou, ktorá to kódovala.
  */
  it("hlavička nesie typ 0 a verziu 0, meno príjemcu je na konci dát", async () => {
    const text = await payBySquare({
      iban: "SK31 1200 0000 1987 4263 7541",
      suma: 1234.5,
      mena: "EUR",
      vs: "2026000123",
      sprava: "Faktúra č. 2026/123",
      splatnost: "2027-01-31",
      prijemca: "Nízkoenergetické domy na 1, s. r. o.",
    });
    expect(text).toBeTruthy();
    // base32hex „00“ = prvých 10 bitov nulových: typ 0, verzia 0.
    expect(text!.slice(0, 2)).toBe("00");

    const ABC = "0123456789ABCDEFGHIJKLMNOPQRSTUV";
    const bity = [...text!].map((z) => ABC.indexOf(z).toString(2).padStart(5, "0")).join("");
    const bajty = Uint8Array.from({ length: Math.floor(bity.length / 8) }, (_, i) =>
      parseInt(bity.slice(i * 8, i * 8 + 8), 2),
    );
    expect(bajty[0]).toBe(0x00); // typ 0 | verzia 0
    expect(bajty[1]).toBe(0x00); // typ dokumentu 0 | rezerva 0

    // Telo je surová LZMA bez 13-bajtovej hlavičky; doplním ju (lc=3 lp=0 pb=2, 128 kB, dĺžka z hlavičky).
    const dlzka = bajty[2] | (bajty[3] << 8);
    const lzmaHlavicka = new Uint8Array(13);
    lzmaHlavicka.set([0x5d, 0x00, 0x00, 0x02, 0x00, dlzka & 0xff, dlzka >> 8]);
    const { decompress } = await import("lzma1");
    const data = decompress(Uint8Array.from([...lzmaHlavicka, ...bajty.subarray(4)])).subarray(0, dlzka);
    const polia = new TextDecoder().decode(data.subarray(4)).split("\t");
    expect(polia).toEqual([
      "2026000123", "1", "1", "1234.5", "EUR", "20270131", "2026000123", "", "", "",
      "Faktura c. 2026/123", "1", "SK3112000000198742637541", "", "0", "0",
      "Nizkoenergeticke domy na 1, s. r. o.", "", "",
    ]);

    const { decode } = await import("bysquare/pay");
    expect(decode(text!).payments[0].amount).toBe(1234.5);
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
