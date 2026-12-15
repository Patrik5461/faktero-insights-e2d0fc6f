import { describe, expect, it } from "vitest";
import {
  klucPoradia,
  nacitajPoradieZoznamu,
  susediaVPoradi,
  ulozPoradieZoznamu,
} from "./poradie-zoznamu";

function pamat() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
  };
}

describe("poradie zoznamu pre šípky v detaile", () => {
  it("susedia podľa poradia zoznamu, na krajoch null", () => {
    const p = ["a", "b", "c"];
    expect(susediaVPoradi(p, "b")).toEqual({ predosly: "a", dalsi: "c" });
    expect(susediaVPoradi(p, "a")).toEqual({ predosly: null, dalsi: "b" });
    expect(susediaVPoradi(p, "c")).toEqual({ predosly: "b", dalsi: null });
  });

  it("doklad mimo zoznamu alebo bez poradia → null (náhradné poradie)", () => {
    expect(susediaVPoradi(["a"], "x")).toBeNull();
    expect(susediaVPoradi(null, "a")).toBeNull();
  });

  it("uloží a načíta zvlášť pre agendu a firmu", () => {
    const u = pamat();
    ulozPoradieZoznamu("prijate", "f1", ["a", "b"], u);
    ulozPoradieZoznamu("doklady", "f1", ["c"], u);
    expect(nacitajPoradieZoznamu("prijate", "f1", u)).toEqual(["a", "b"]);
    expect(nacitajPoradieZoznamu("doklady", "f1", u)).toEqual(["c"]);
    expect(nacitajPoradieZoznamu("prijate", "f2", u)).toBeNull();
    expect(klucPoradia("faktury", "f1")).toBe("faktero:poradie-zoznamu:faktury:f1");
  });

  it("pokazené úložisko nič nezhodí", () => {
    const zle = {
      getItem: () => {
        throw new Error("x");
      },
      setItem: () => {
        throw new Error("x");
      },
    };
    expect(() => ulozPoradieZoznamu("faktury", "f1", ["a"], zle)).not.toThrow();
    expect(nacitajPoradieZoznamu("faktury", "f1", zle)).toBeNull();
  });
});
