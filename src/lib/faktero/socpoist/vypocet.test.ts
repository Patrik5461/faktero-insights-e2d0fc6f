/* Výpočet poistného 2026, saldokonto, token, upozornenia a prístupové práva. */
import { describe, expect, it } from "vitest";
import { SADZBY, nadolNaCent, sadzbyPre, vypocitajRiadok, VSETKY_FONDY } from "./sadzby";
import { suhrnSalda } from "./saldokonto";
import { chybaVlozenehoTokenu, platnostTokenu, stavTokenu, teloTokenu } from "./token";
import { upozorneniaSp } from "./upozornenia";
import { smieOdosielatDoSp, smieSpravovatSp } from "./pristup";
import { pohlavieZRc, typZecZoZmluvy } from "./formulare";
import { chybyOznamenia } from "./oznamenia";

describe("Sadzby a výpočet poistného (tabuľka SP od 1. 1. 2026)", () => {
  const s = sadzbyPre("2026-11");

  it("sadzby majú zdroj a dátum platnosti", () => {
    expect(SADZBY.every((x) => /^https:\/\/www\.socpoist\.sk\//.test(x.zdroj) && /^\d{4}-\d{2}-\d{2}$/.test(x.platnostOd))).toBe(true);
    expect(() => sadzbyPre("2025-12")).toThrow(/nepozná/);
  });

  it("maximum zo SP: zamestnanec 1 575,81 €, zamestnávateľ 4 090,41 € (bez UP) pri VZ 16 764 €", () => {
    const r = vypocitajRiadok(20_000, VSETKY_FONDY, s);
    expect(r.nadMaximom).toBe(true);
    expect(r.vz.np).toBe(16764);
    expect(r.vz.up).toBe(20000); // úrazové bez stropu
    expect(r.spoluZamestnanec).toBe(1575.81);
    expect(r.zamestnanec).toMatchObject({ np: 234.69, sp: 670.56, ip: 502.92, pvn: 167.64 });
    const bezUp = Math.round((r.spoluZamestnavatel - r.zamestnavatel.up) * 100) / 100;
    expect(bezUp).toBe(4090.41);
    expect(r.zamestnavatel).toMatchObject({ np: 234.69, sp: 2346.96, ip: 502.92, pvn: 83.82, pfp: 83.82, gp: 41.91, rfs: 796.29, up: 160 });
  });

  it("každý fond sa zaokrúhľuje samostatne na eurocent nadol", () => {
    const r = vypocitajRiadok(1234.57, VSETKY_FONDY, s);
    expect(r.zamestnanec.np).toBe(17.28); // 17,28398
    expect(r.zamestnavatel.gp).toBe(3.08); // 3,086425
    expect(nadolNaCent(0.1 + 0.2)).toBe(0.3);
    expect(nadolNaCent(10.999)).toBe(10.99);
  });

  it("bez PFP platí zamestnávateľ PvN 1 %", () => {
    const r = vypocitajRiadok(1000, { ...VSETKY_FONDY, pfp: false }, s);
    expect(r.zamestnavatel.pvn).toBe(10);
    expect(r.zamestnavatel.pfp).toBe(0);
  });

  it("fond mimo rozsahu má nulový VZ aj poistné", () => {
    const r = vypocitajRiadok(1000, { ...VSETKY_FONDY, np: false }, s);
    expect(r.vz.np).toBe(0);
    expect(r.zamestnanec.np).toBe(0);
  });
});

describe("Saldokonto", () => {
  it("predpisy mínus úhrady; dlh po splatnosti podľa FIFO", () => {
    const s = suhrnSalda(
      [
        { typPolozky: "PREDPIS", suma: 2000, datumSplatnostiUhrady: "2026-10-10T00:00:00" },
        { typPolozky: "ÚHRADA", druh: "Platba", suma: 2000 },
        { typPolozky: "PREDPIS", suma: 2100.5, datumSplatnostiUhrady: "2026-11-10T00:00:00" },
        { typPolozky: "UHRADA", suma: 1700 },
        { typPolozky: "PENALE", suma: 12.3, datumSplatnostiUhrady: "2026-12-31T00:00:00" },
      ],
      "2026-12-08",
    );
    expect(s).toMatchObject({ saldo: 412.8, nedoplatok: 412.8, preplatok: 0, poSplatnosti: 400.5, odhad: true });
  });

  it("záporná suma je opačná strana; preplatok", () => {
    const s = suhrnSalda([{ typPolozky: "PREDPIS", suma: 100 }, { typPolozky: "X", suma: -150 }], "2026-12-08");
    expect(s).toMatchObject({ saldo: -50, preplatok: 50, nedoplatok: 0 });
    expect(suhrnSalda(null, "2026-12-08").saldo).toBe(0);
  });
});

function jwt(telo: Record<string, unknown>) {
  const b = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
  return `${b({ alg: "HS256" })}.${b(telo)}.${"p".repeat(60)}`;
}

describe("OFFLINE token", () => {
  const iat = Date.parse("2026-01-10T00:00:00Z") / 1000;
  const token = jwt({ typ: "Offline", iat, azp: "b2b", sid: "x".repeat(40) });

  it("prečíta telo a skontroluje vložený text", () => {
    expect(teloTokenu(token)?.typ).toBe("Offline");
    expect(chybaVlozenehoTokenu(token)).toBeNull();
    expect(chybaVlozenehoTokenu("")).toMatch(/Vložte/);
    expect(chybaVlozenehoTokenu(`${token.slice(0, 50)} ${token.slice(50)}`)).toMatch(/medzery/);
    expect(chybaVlozenehoTokenu(jwt({ typ: "Bearer", azp: "b2b", x: "y".repeat(80) }))).toMatch(/Bearer/);
    expect(chybaVlozenehoTokenu("a".repeat(120))).toMatch(/nevyzerá/);
  });

  it("platnosť 360 dní od vydania a 30 dní od posledného použitia", () => {
    const p = platnostTokenu(teloTokenu(token), "2026-12-01T00:00:00Z", null);
    expect(p.vydanyAt).toBe("2026-01-10T00:00:00.000Z");
    expect(p.platiDo).toBe("2027-01-05T00:00:00.000Z");
    expect(p.necinnostDo).toBe("2026-12-31T00:00:00.000Z");
  });

  it("stav: konci 30 dní pred koncom, vyprsal, nefunguje po odmietnutí", () => {
    const zaklad = { platiDo: "2027-01-05T00:00:00.000Z", necinnostDo: "2027-01-07T00:00:00.000Z", maToken: true };
    expect(stavTokenu(zaklad, new Date("2026-11-01T00:00:00Z")).stav).toBe("ok");
    expect(stavTokenu(zaklad, new Date("2026-12-08T00:00:00Z"))).toMatchObject({ stav: "konci", dni: 28 });
    expect(stavTokenu(zaklad, new Date("2027-01-06T00:00:00Z")).stav).toBe("vyprsal");
    expect(stavTokenu({ ...zaklad, odmietnuty: true }, new Date("2026-11-01T00:00:00Z")).stav).toBe("nefunguje");
    expect(stavTokenu({ platiDo: null, necinnostDo: null, maToken: false }).stav).toBe("ziadny");
  });
});

describe("Upozornenia (zvonček aj e-mail)", () => {
  const p = {
    company_id: "f1",
    stav: "ok",
    maToken: true,
    token_plati_do: "2027-01-05T00:00:00.000Z",
    token_pouzity_at: "2026-12-08T05:00:00.000Z",
    token_vydany_at: "2026-01-10T00:00:00.000Z",
    saldo: 412.8,
    saldo_at: "2026-12-08T05:00:00.000Z",
    chyby_pocet: 2,
  };
  it("token končí, nedoplatok, chyby — so stabilnými kľúčmi", () => {
    const u = upozorneniaSp(p, new Date("2026-12-08T10:00:00Z"));
    expect(u.map((x) => x.druh)).toEqual(["token_konci", "nedoplatok", "chyby"]);
    expect(u[0]!.kluc).toBe("sp_token_konci:f1:2027-01-05");
    expect(u[0]!.to).toBe("/nastavenia/socialna-poistovna");
    expect(u[1]!.params.suma).toMatch(/412,80/);
  });
  it("odmietnutý token má prednosť; bez tokenu nič", () => {
    const u = upozorneniaSp({ ...p, stav: "token", saldo: 0, chyby_pocet: 0 }, new Date("2026-06-01T00:00:00Z"));
    expect(u.map((x) => x.druh)).toEqual(["token_nefunguje"]);
    expect(upozorneniaSp({ ...p, maToken: false })).toEqual([]);
  });
});

describe("Prístupové práva", () => {
  it("pripojenie spravuje len majiteľ, admin, účtovník", () => {
    expect(["owner", "admin", "accountant"].every((r) => smieSpravovatSp(r))).toBe(true);
    expect(smieSpravovatSp("employee")).toBe(false);
    expect(smieSpravovatSp("custom")).toBe(false);
  });
  it("odosielať smie správca alebo vlastný prístup s „Upravovať“ v Zamestnancoch; Používateľ nie", () => {
    expect(smieOdosielatDoSp("accountant", null)).toBe(true);
    expect(smieOdosielatDoSp("employee", null)).toBe(false);
    expect(smieOdosielatDoSp("custom", { zamestnanci: "edit" })).toBe(true);
    expect(smieOdosielatDoSp("custom", { zamestnanci: "read" })).toBe(false);
    expect(smieOdosielatDoSp("custom", { faktury: "edit" })).toBe(false);
  });
});

describe("Predvyplnenie a oznámenia", () => {
  it("typ zamestnanca zo zmluvy a pohlavie z rodného čísla", () => {
    expect(typZecZoZmluvy("pracovna_zmluva")).toEqual({ typZec: "ZEC", zecPomer: 2 });
    expect(typZecZoZmluvy("dopc").typZec).toBe("ZECD2");
    expect(pohlavieZRc("8556154321")).toBe("2");
    expect(pohlavieZRc("900101/1234")).toBe("1");
  });
  it("oznámenie k ePN — povinné polia podľa typu", () => {
    expect(chybyOznamenia("epn", { typOznamenia: "POTVR_VZNIK_DPN", potvrdenieDpn: 5 }).join(" ")).toMatch(/posledný deň práce/);
    expect(
      chybyOznamenia("epn", { typOznamenia: "POTVR_VZNIK_DPN", potvrdenieDpn: 5, poslednyDenPrace: "2026-12-01", sposobVyplatyMzdy: "HOTOVOST" }),
    ).toEqual([]);
    expect(chybyOznamenia("epn", { typOznamenia: "POZ_VYK_KDLR", potvrdenieDpn: 5 }).join(" ")).toMatch(/zdôvodnenie/);
  });
});
