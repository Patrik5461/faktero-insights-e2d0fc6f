import { describe, expect, it, beforeEach } from "vitest";
import { VYSTUP_HLASKA } from "@/lib/faktero/vystup";
import { hlaskaChyby, zapamataj, zapamatanyStav, zabudniVystupy } from "./vystup";
import { OPERACIE } from "./operacie";
import { prelozit } from "./preklady";

describe("odoslanie dokladov v appke", () => {
  beforeEach(() => zabudniVystupy());

  it("most pozná operáciu vystup-povoleny", () => {
    expect(OPERACIE).toContain("vystup-povoleny");
  });

  it("chyba servera o zákaze odoslania sa ukáže preložená", () => {
    const e = new Error(VYSTUP_HLASKA);
    expect(hlaskaChyby(e, "Subscription ended")).toBe("Subscription ended");
    expect(hlaskaChyby({ code: "plan_inactive", message: "x" }, "P")).toBe("P");
  });

  it("iná chyba ostane tak, ako prišla", () => {
    expect(hlaskaChyby(new Error("Server odpovedal 500."), "P")).toBe("Server odpovedal 500.");
    expect(hlaskaChyby({}, "P", "Odoslanie zlyhalo.")).toBe("Odoslanie zlyhalo.");
  });

  it("stav sa pamätá minútu, potom sa nevie", () => {
    expect(zapamatanyStav("f", 0)).toBeUndefined();
    zapamataj("f", false, 1000);
    expect(zapamatanyStav("f", 30_000)).toBe(false);
    expect(zapamatanyStav("f", 62_000)).toBeUndefined();
    expect(zapamatanyStav(null)).toBeUndefined();
  });

  it("appka nespomína predplatné ani plán (App Store 3.1.1)", () => {
    for (const j of ["sk", "cs", "de", "en", "hu"] as const) {
      const text = prelozit(j, "vystup.zakazany");
      expect(text, j).not.toBe("vystup.zakazany");
      expect(text, j).not.toMatch(/predplat|předplat|plán|tarif|subscription|plan\b|abo|előfizet|csomag/i);
    }
    expect(prelozit("sk", "vystup.zakazany")).not.toBe(VYSTUP_HLASKA);
  });
});
