import { describe, expect, it } from "vitest";
import { agendaNovej, predvyplnZTextu, spojSNovymi } from "./predkontacia-rychla";
import type { MoznostKodu } from "./predkontacie";

describe("predvyplnZTextu — napísaný text vo výbere predkontácie", () => {
  it("dva účty idú do MD a D v rôznych zápisoch", () => {
    const md = { popis: "", ucet_md: "518000", ucet_d: "321000" };
    expect(predvyplnZTextu("518000 321000")).toEqual(md);
    expect(predvyplnZTextu("  518000   321000 ")).toEqual(md);
    expect(predvyplnZTextu("518000/321000")).toEqual(md);
    expect(predvyplnZTextu("518000 / 321000")).toEqual(md);
    expect(predvyplnZTextu("518000-321000")).toEqual(md);
    expect(predvyplnZTextu("518/321")).toEqual({ popis: "", ucet_md: "518", ucet_d: "321" });
  });

  it("čokoľvek iné ide do názvu (popisu)", () => {
    expect(predvyplnZTextu("Nákup PHM")).toEqual({ popis: "Nákup PHM", ucet_md: "", ucet_d: "" });
    expect(predvyplnZTextu("1Fp")).toEqual({ popis: "1Fp", ucet_md: "", ucet_d: "" });
    // Jeden účet alebo tri čísla nie sú dvojica MD/D.
    expect(predvyplnZTextu("518000").popis).toBe("518000");
    expect(predvyplnZTextu("518 321 343").popis).toBe("518 321 343");
    expect(predvyplnZTextu("51/32").popis).toBe("51/32");
    expect(predvyplnZTextu("")).toEqual({ popis: "", ucet_md: "", ucet_d: "" });
    expect(predvyplnZTextu(null)).toEqual({ popis: "", ucet_md: "", ucet_d: "" });
    expect(predvyplnZTextu("x".repeat(300)).popis).toHaveLength(200);
  });
});

describe("agendaNovej", () => {
  it("len známa agenda Pohody, inak všetky", () => {
    expect(agendaNovej("receivedInvoice")).toBe("receivedInvoice");
    expect(agendaNovej("issuedInvoice")).toBe("issuedInvoice");
    expect(agendaNovej("nieco")).toBe("");
    expect(agendaNovej(null)).toBe("");
  });
});

describe("spojSNovymi", () => {
  const k = (kod: string, x: Partial<MoznostKodu> = {}): MoznostKodu => ({
    kod,
    popis: null,
    agenda: "",
    ucty: null,
    ...x,
  });

  it("nová predkontácia je v ponuke hneď, navrchu", () => {
    expect(spojSNovymi([k("1Fp"), k("1Fk")], [k("9N")]).map((m) => m.kod)).toEqual(["9N", "1Fp", "1Fk"]);
    expect(spojSNovymi([k("1Fp")], [])).toEqual([k("1Fp")]);
  });

  it("kód z číselníka sa nezdvojí, kód mimo číselníka sa nahradí", () => {
    expect(spojSNovymi([k("1Fp")], [k("1Fp", { popis: "nová" })])).toEqual([k("1Fp")]);
    const mimo = k("518000 321000", { mimoCiselnika: true });
    const nova = k("518000 321000", { popis: "Služby" });
    expect(spojSNovymi([k("1Fp"), mimo], [nova])).toEqual([nova, k("1Fp")]);
  });
});
