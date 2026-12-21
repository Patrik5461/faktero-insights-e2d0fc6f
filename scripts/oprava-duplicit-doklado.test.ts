import { describe, expect, it } from "vitest";
import { mozeDoKosa, vyberOriginal } from "./oprava-duplicit-doklado-pravidla";

const nahraty = { id: "n", source: "nahrate", created_at: "2026-10-28T13:37", exported_at: "2026-11-12" };
const zPrenosu = { id: "i", source: "import", doklado_id: "JTZ8", created_at: "2026-12-15T01:29", exported_at: "2026-12-15" };

describe("oprava duplicít z Doklada", () => {
  it("bez úhrad: originál je starší, novšia kópia z prenosu ide do koša", () => {
    const v = vyberOriginal(zPrenosu, nahraty);
    expect(v.original.id).toBe("n");
    expect(mozeDoKosa(v.original, v.duplikat).ok).toBe(true);
  });

  it("úhrada len na novšej kópii z prenosu — ručné rozhodnutie, nič do koša", () => {
    const v = vyberOriginal({ ...zPrenosu, uhrady: [{}] }, nahraty);
    expect(v.original.id).toBe("i");
    expect(mozeDoKosa(v.original, v.duplikat).ok).toBe(false);
  });

  it("duplikát s úhradou alebo párovaním v banke nejde do koša", () => {
    expect(mozeDoKosa(nahraty, { ...zPrenosu, banka: [{}] }).ok).toBe(false);
    expect(mozeDoKosa(nahraty, { ...zPrenosu, prikazy: 1 }).ok).toBe(false);
  });

  it("ručne upravený je originál; upravený duplikát ani „uložený aj tak“ do koša nejde", () => {
    expect(vyberOriginal(nahraty, { ...zPrenosu, rucne_upravene_at: "x" }).original.id).toBe("i");
    expect(mozeDoKosa(nahraty, { ...zPrenosu, rucne_upravene_at: "x" }).ok).toBe(false);
    expect(mozeDoKosa(nahraty, { ...zPrenosu, duplicita_potvrdena: true }).ok).toBe(false);
  });

  it("bez úhrad a úprav je originál ten bez doklado_id, aj keď je novší (Hetzner: mail po prenose)", () => {
    const v = vyberOriginal({ ...zPrenosu, created_at: "2026-12-09" }, { ...nahraty, created_at: "2026-12-16" });
    expect(v.original.id).toBe("n");
    expect(mozeDoKosa(v.original, v.duplikat).ok).toBe(false); // duplikát je starší — ručne
  });

  it("keď nie sú odovzdané oba, rozhoduje človek (Pohoda má len jeden)", () => {
    expect(mozeDoKosa({ ...nahraty, exported_at: null }, zPrenosu).ok).toBe(false);
  });
});
