import { describe, expect, it, vi } from "vitest";

const volania: any[] = [];
vi.mock("./ai.server", () => ({
  aiVision: vi.fn(async (...a: any[]) => {
    volania.push(a);
    return '```json\n{"odberatel":{"nazov":"STAVMONT Žilina s.r.o.","ico":"36 123 456","ic_dph":"SK2021234567","krajina":"Slovensko"},"cislo_objednavky":"OBJ-2026/0457","datum":"2026-12-14","termin_dodania":"2026-12-22","mena":"EUR","poznamka":"Dodať na stavbu","polozky":[{"kod":"A-1001","nazov":"Skrutka M8×40","mnozstvo":1200,"jednotka":"ks","cena_bez_dph":0.35,"cena_s_dph":null,"dph":23,"poznamka":null},{"kod":"KB-30","nazov":"Kotva","mnozstvo":4,"jednotka":"bal","cena_bez_dph":null,"cena_s_dph":null,"dph":23,"poznamka":"v pôvodnom balení"}]}\n```';
  }),
}));

describe("precitajObjednavku", () => {
  it("volá AI s účelom a firmou, vylúči vlastnú firmu v zadaní a uprace odpoveď", async () => {
    const { precitajObjednavku } = await import("./objednavka-import.server");
    const n = await precitajObjednavku("QUJD", "application/pdf", {
      id: "f1",
      name: "Moja firma s.r.o.",
      ico: "12345678",
    });
    const [, mime, pokyn, nastavenie] = volania[0];
    expect(mime).toBe("application/pdf");
    expect(pokyn).toContain("NIKDY nie naša firma (Moja firma s.r.o., IČO 12345678)");
    expect(nastavenie).toMatchObject({ ucel: "objednavka-import", firma: "f1", json: true, vytazenie: true });
    expect(n.odberatel).toMatchObject({ ico: "36123456", country: "SK" });
    expect(n.termin_dodania).toBe("2026-12-22");
    expect(n.polozky).toHaveLength(2);
    expect(n.polozky[1]).toMatchObject({ kod: "KB-30", cena: null, poznamka: "v pôvodnom balení" });
  });
});
