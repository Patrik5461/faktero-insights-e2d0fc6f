import { beforeEach, describe, expect, it, vi } from "vitest";

/* Kurz sa v testoch nesťahuje — `kurzPreDoklad` a pravidlo firmy sú podvrhnuté. */
const kurzPreDoklad = vi.fn();
const pravidloKurzuFirmy = vi.fn();
vi.mock("./kurzy.server", () => ({
  kurzPreDoklad: (...a: unknown[]) => kurzPreDoklad(...a),
  pravidloKurzuFirmy: (...a: unknown[]) => pravidloKurzuFirmy(...a),
}));

import {
  ChybaKurzuSkladu,
  ChybaMenyDodacieho,
  menaImportuDodacieho,
  pohybPrijmuVMene,
  sumaVDomacej,
} from "./sklad-mena";
import { aktualnyKurzPreMenu, kurzPrijmuNaSklad } from "./sklad-mena.server";

const FIRMA = "00000000-0000-0000-0000-000000000001";

beforeEach(() => {
  kurzPreDoklad.mockReset();
  pravidloKurzuFirmy.mockReset();
  pravidloKurzuFirmy.mockImplementation(async () => ({ krajina: "CZ", nastavenieDe: null }));
});

describe("ručný príjem na sklad v cudzej mene", () => {
  it("česká firma, cena v EUR: prepočet kurzom ČNB, vedľajšie náklady v CZK", () => {
    const p = pohybPrijmuVMene({
      cena: 10,
      mnozstvo: 3,
      vedlajsieNaklady: 30,
      menaDokladu: "EUR",
      country: "CZ",
      kurz: { kurz: 24.39, den: "2026-12-08", zdroj: "cnb" },
      zdroj: "prijem",
    });
    expect(p.unit_price).toBe(243.9);
    expect(p.unit_cost).toBe(253.9);
    expect(p.total_value).toBe(731.7);
    expect(p.cudzia).toEqual({
      currency: "EUR",
      unit_price_currency: 10,
      exchange_rate: 24.39,
      exchange_rate_date: "2026-12-08",
      exchange_rate_source: "cnb",
    });
  });

  it("slovenská firma, cena v CZK: delí sa kurzom ECB", () => {
    const p = pohybPrijmuVMene({
      cena: 254,
      mnozstvo: 2,
      menaDokladu: "CZK",
      country: "SK",
      kurz: { kurz: 25.4, den: "2026-12-07", zdroj: "ecb" },
    });
    expect(p.unit_price).toBe(10);
    expect(p.total_value).toBe(20);
    expect(p.cudzia.currency).toBe("CZK");
  });

  it("príjem v mene firmy: bez prepočtu a bez stĺpcov cudzej meny", () => {
    const p = pohybPrijmuVMene({
      cena: 12.5,
      mnozstvo: 4,
      vedlajsieNaklady: 2,
      menaDokladu: "CZK",
      country: "CZ",
      kurz: null,
    });
    expect(p).toEqual({ unit_price: 12.5, unit_cost: 13, total_value: 50, cudzia: {} });
  });

  it("chýbajúci kurz = chyba ručného príjmu, nič sa neuloží", () => {
    expect(() =>
      pohybPrijmuVMene({
        cena: 10,
        mnozstvo: 1,
        menaDokladu: "EUR",
        country: "CZ",
        kurz: null,
        zdroj: "prijem",
      }),
    ).toThrow(/Príjem sa neuložil/);
  });

  it("kurz sa stiahne k dátumu dokladu podľa pravidla firmy", async () => {
    kurzPreDoklad.mockResolvedValue({ kurz: 24.39, den: "2026-12-08", zdroj: "cnb" });
    const k = await kurzPrijmuNaSklad({
      companyId: FIRMA,
      country: "CZ",
      mena: "eur",
      datum: "2026-12-08",
      zdroj: "prijem",
    });
    expect(kurzPreDoklad).toHaveBeenCalledWith("EUR", "2026-12-08", "CZ", null);
    expect(k).toEqual({
      menaFirmy: "CZK",
      menaDokladu: "EUR",
      datum: "2026-12-08",
      kurz: { kurz: 24.39, den: "2026-12-08", zdroj: "cnb" },
    });
  });

  it("mena firmy: kurz sa vôbec nesťahuje", async () => {
    const k = await kurzPrijmuNaSklad({
      companyId: FIRMA,
      country: "CZ",
      mena: "CZK",
      datum: "2026-12-08",
      zdroj: "prijem",
    });
    expect(k.kurz).toBeNull();
    expect(kurzPreDoklad).not.toHaveBeenCalled();
  });

  it("banka kurz nemá = ChybaKurzuSkladu", async () => {
    kurzPreDoklad.mockResolvedValue(null);
    await expect(
      kurzPrijmuNaSklad({
        companyId: FIRMA,
        country: "CZ",
        mena: "EUR",
        datum: "2026-12-08",
        zdroj: "prijem",
      }),
    ).rejects.toBeInstanceOf(ChybaKurzuSkladu);
  });
});

describe("prijatie objednávky v cudzej mene", () => {
  it("kurz k dátumu dodacieho listu a pohyb s pôvodnou cenou", async () => {
    pravidloKurzuFirmy.mockResolvedValue({ krajina: "SK", nastavenieDe: null });
    kurzPreDoklad.mockResolvedValue({ kurz: 25.4, den: "2026-12-04", zdroj: "ecb" });
    const k = await kurzPrijmuNaSklad({
      companyId: FIRMA,
      country: "SK",
      mena: "CZK",
      datum: "2026-12-05",
      zdroj: "objednavka",
    });
    // Slovenská firma: kurzPreDoklad dostane deň dodania, deň pred si určí sám.
    expect(kurzPreDoklad).toHaveBeenCalledWith("CZK", "2026-12-05", "SK", null);
    const p = pohybPrijmuVMene({
      cena: 508,
      mnozstvo: 5,
      menaDokladu: k.menaDokladu,
      country: "SK",
      kurz: k.kurz,
      zdroj: "objednavka",
    });
    expect(p.unit_price).toBe(20);
    expect(p.total_value).toBe(100);
    expect(p.cudzia).toMatchObject({
      currency: "CZK",
      unit_price_currency: 508,
      exchange_rate: 25.4,
      exchange_rate_date: "2026-12-04",
      exchange_rate_source: "ecb",
    });
  });

  it("bez dátumu dodacieho listu sa kurz berie k dnešku", async () => {
    kurzPreDoklad.mockResolvedValue({ kurz: 24.4, den: "2026-12-08", zdroj: "cnb" });
    const k = await kurzPrijmuNaSklad({
      companyId: FIRMA,
      country: "CZ",
      mena: "EUR",
      datum: null,
      zdroj: "objednavka",
    });
    expect(k.datum).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(kurzPreDoklad.mock.calls[0][1]).toBe(k.datum);
  });

  it("chýbajúci kurz = objednávka sa nenaskladní", async () => {
    kurzPreDoklad.mockResolvedValue(null);
    await expect(
      kurzPrijmuNaSklad({
        companyId: FIRMA,
        country: "CZ",
        mena: "EUR",
        datum: "2026-12-08",
        zdroj: "objednavka",
      }),
    ).rejects.toThrow(/Tovar sa nenaskladnil/);
  });

  it("súčet v mene firmy je len informatívny — bez kurzu null, nie chyba", async () => {
    kurzPreDoklad.mockResolvedValue(null);
    await expect(aktualnyKurzPreMenu(FIRMA, "CZ", "EUR")).resolves.toBeNull();
    kurzPreDoklad.mockRejectedValue(new Error("ČNB 503"));
    await expect(aktualnyKurzPreMenu(FIRMA, "CZ", "EUR")).resolves.toBeNull();
    expect(sumaVDomacej(1234.56, 24.39, "CZ")).toBe(30110.92);
    expect(sumaVDomacej(1000, 25.4, "SK")).toBe(39.37);
  });
});

describe("dodací list bez meny", () => {
  it("mena chýba = chyba, nie predvolená mena firmy", () => {
    expect(() => menaImportuDodacieho(null)).toThrow(ChybaMenyDodacieho);
    expect(() => menaImportuDodacieho("")).toThrow(/nie je uvedená mena/);
    expect(() => menaImportuDodacieho("euro")).toThrow(ChybaMenyDodacieho);
  });

  it("zvolená alebo rozpoznaná mena prejde", () => {
    expect(menaImportuDodacieho("€")).toBe("EUR");
    expect(menaImportuDodacieho("czk")).toBe("CZK");
  });
});
