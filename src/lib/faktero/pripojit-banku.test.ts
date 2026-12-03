import { describe, expect, it } from "vitest";
import {
  BANKY,
  SCHOPNOSTI,
  kodBankyZIban,
  kodZoSearch,
  pocetCezEmailPodlaFirmy,
  poradieBank,
} from "./pripojit-banku";

describe("výber banky na Pripojiť banku", () => {
  it("banky z One bankingTB (aj české) odporúčajú multibanking, e-mail je až druhý", () => {
    for (const kod of ["slsp", "vub", "csob", "unicredit", "cz"]) {
      const b = BANKY.find((x) => x.kod === kod)!;
      expect(b.sposoby).toEqual(["tb-multibanking", "email"]);
    }
    expect(BANKY.find((x) => x.kod === "tatra")!.sposoby[0]).toBe("tb-api");
    // Prima a 365.bank One bankingTB nepodporuje
    expect(BANKY.find((x) => x.kod === "prima")!.sposoby).toEqual(["email"]);
    expect(BANKY.find((x) => x.kod === "365")!.sposoby).toEqual(["email"]);
  });
  it("výpis od banky dá len Tatra banka pre vlastné účty", () => {
    const sVypisom = Object.entries(SCHOPNOSTI).filter(([, s]) => s.vypisyOdBanky === true);
    expect(sVypisom.map(([k]) => k)).toEqual(["tb-api"]);
    expect(SCHOPNOSTI.email.zostatok).toBe("cast");
  });
  it("kód zo search: neznámy sa zahodí", () => {
    expect(kodZoSearch("vub")).toBe("vub");
    expect(kodZoSearch("<script>")).toBeUndefined();
    expect(kodZoSearch(5)).toBeUndefined();
  });
  it("IBAN → dlaždica", () => {
    expect(kodBankyZIban("SK31 0200 0000 0000 1234 5678")).toBe("vub");
    expect(kodBankyZIban("SK0809000000000123456789")).toBe("slsp");
    expect(kodBankyZIban("SK9981200000000000000000")).toBe("ina");
    expect(kodBankyZIban("CZ6508000000192000145399")).toBe("cz");
    expect(kodBankyZIban("CZ6520100000192000145399")).toBe("fio");
    expect(kodBankyZIban(null)).toBe("ina");
  });
  it("českej firme ide Fio a česká banka dopredu, nič sa nestratí", () => {
    const p = poradieBank(true);
    expect(p.slice(0, 2).map((b) => b.kod)).toEqual(["fio", "cz"]);
    expect(p).toHaveLength(BANKY.length);
  });
  it("počet účtov cez e-mail podľa IBAN, len pripojené", () => {
    const m = pocetCezEmailPodlaFirmy([
      { id: "1", company_id: "a", iban: "SK31 0200", bank_connections: { provider: "email", status: "connected" } },
      { id: "2", company_id: "a", iban: "SK310200", bank_connections: { provider: "email", status: "connected" } },
      { id: "3", company_id: "a", iban: "SK99", bank_connections: { provider: "email", status: "error" } },
      { id: "4", company_id: "a", iban: "SK11", bank_connections: { provider: "tatrabanka", status: "connected" } },
      { id: "5", company_id: "b", iban: null, bank_connections: { provider: "email", status: "connected" } },
    ]);
    expect(m.get("a")).toBe(1);
    expect(m.get("b")).toBe(1);
  });
});
