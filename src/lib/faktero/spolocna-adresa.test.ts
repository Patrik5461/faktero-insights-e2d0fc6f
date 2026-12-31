import { describe, expect, it } from "vitest";
import { vyberSpolocnuAdresu, type AdresaFirmyRiadok } from "./spolocna-adresa";

const a = (
  id: string,
  created_at: string,
  last_received_at: string | null = null,
  active = true,
): AdresaFirmyRiadok => ({ id, local_part: id, active, created_at, last_received_at });

describe("vyberSpolocnuAdresu", () => {
  it("bez adries nič", () => {
    expect(vyberSpolocnuAdresu([])).toEqual({ spolocna: null, dalsie: [] });
  });

  it("jedna adresa je spoločná, ďalšie žiadne", () => {
    const r = vyberSpolocnuAdresu([a("x", "2026-10-01T00:00:00Z")]);
    expect(r.spolocna?.id).toBe("x");
    expect(r.dalsie).toEqual([]);
  });

  it("prednosť má najstaršia, ktorá už prijala mail (Eterno 30. 12.)", () => {
    const r = vyberSpolocnuAdresu([
      a("eterno-hytgx5", "2026-12-30T12:00:00Z"),
      a("eterno", "2026-12-30T10:00:00Z", "2026-12-30T11:00:00Z"),
      a("eterno-6bvg4h", "2026-12-01T00:00:00Z", "2026-12-21T00:00:00Z"),
    ]);
    expect(r.spolocna?.id).toBe("eterno-6bvg4h");
    expect(r.dalsie.map((x) => x.id)).toEqual(["eterno", "eterno-hytgx5"]);
  });

  it("adresa s mailom prebije staršiu bez mailu", () => {
    const r = vyberSpolocnuAdresu([
      a("stara", "2026-08-01T00:00:00Z"),
      a("pouzivana", "2026-11-01T00:00:00Z", "2026-11-02T00:00:00Z"),
    ]);
    expect(r.spolocna?.id).toBe("pouzivana");
  });

  it("keď ešte žiadna neprijala mail, je spoločná najstaršia (SFC)", () => {
    const r = vyberSpolocnuAdresu([
      a("sfc-xp837r", "2026-11-21T00:00:00Z"),
      a("sfc-agg4qy", "2026-11-24T00:00:00Z"),
      a("sfc-fy3hj7", "2026-10-13T00:00:00Z"),
    ]);
    expect(r.spolocna?.id).toBe("sfc-fy3hj7");
    expect(r.dalsie.map((x) => x.id)).toEqual(["sfc-xp837r", "sfc-agg4qy"]);
  });

  it("vypnutie spoločnej adresy ju nevymení za inú", () => {
    const r = vyberSpolocnuAdresu([
      a("hlavna", "2026-08-18T00:00:00Z", "2026-12-30T00:00:00Z", false),
      a("dalsia", "2026-11-02T00:00:00Z"),
    ]);
    expect(r.spolocna?.id).toBe("hlavna");
    expect(r.spolocna?.active).toBe(false);
  });

  it("rovnaký čas rozhodne id — výsledok nezávisí od poradia zo servera", () => {
    const x = a("b", "2026-10-01T00:00:00Z");
    const y = a("a", "2026-10-01T00:00:00Z");
    expect(vyberSpolocnuAdresu([x, y]).spolocna?.id).toBe("a");
    expect(vyberSpolocnuAdresu([y, x]).spolocna?.id).toBe("a");
  });

  it("uložený príznak je_spolocna má prednosť pred výpočtom", () => {
    const r = vyberSpolocnuAdresu([
      { ...a("stara", "2026-08-01T00:00:00Z", "2026-12-30T00:00:00Z"), je_spolocna: false },
      { ...a("zvolena", "2026-12-30T00:00:00Z"), je_spolocna: true },
      a("dalsia", "2026-11-01T00:00:00Z"),
    ]);
    expect(r.spolocna?.id).toBe("zvolena");
    expect(r.dalsie.map((x) => x.id)).toEqual(["stara", "dalsia"]);
  });

  it("bez príznaku (pred migráciou) platí výpočet", () => {
    const r = vyberSpolocnuAdresu([
      { ...a("nova", "2026-12-01T00:00:00Z"), je_spolocna: false },
      { ...a("stara", "2026-10-01T00:00:00Z"), je_spolocna: null },
    ]);
    expect(r.spolocna?.id).toBe("stara");
  });

  it("vstup nemení", () => {
    const vstup = [a("n", "2026-12-01T00:00:00Z"), a("s", "2026-01-01T00:00:00Z")];
    vyberSpolocnuAdresu(vstup);
    expect(vstup.map((x) => x.id)).toEqual(["n", "s"]);
  });
});
