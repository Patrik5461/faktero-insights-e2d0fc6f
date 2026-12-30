import { describe, expect, it } from "vitest";
import {
  MAX_OBRAZKOV,
  chybaSuboru,
  jePovolenyObrazok,
  nahladyZMetadat,
  overObrazkyServer,
} from "./ai-obrazky";

const NAHLAD = "data:image/jpeg;base64,/9j/AAAA";
const ok = { base64: "/9j/AAAA", mimeType: "image/jpeg", nahlad: NAHLAD };

describe("obrázky v okne Faktero AI", () => {
  it("berie PNG, JPG, WEBP a HEIC (aj HEIC bez typu podľa prípony)", () => {
    expect(jePovolenyObrazok({ type: "image/png" })).toBe(true);
    expect(jePovolenyObrazok({ type: "image/webp" })).toBe(true);
    expect(jePovolenyObrazok({ type: "image/heic" })).toBe(true);
    expect(jePovolenyObrazok({ type: "", name: "IMG_1.HEIC" })).toBe(true);
    expect(jePovolenyObrazok({ type: "application/pdf", name: "a.pdf" })).toBe(false);
    expect(jePovolenyObrazok({ type: "image/svg+xml" })).toBe(false);
  });

  it("strop 10 MB a najviac 5 obrázkov", () => {
    expect(chybaSuboru({ type: "image/png", size: 10 * 1024 * 1024 }, 0)).toBeNull();
    expect(chybaSuboru({ type: "image/png", size: 10 * 1024 * 1024 + 1 }, 0)).toMatch(/10 MB/);
    expect(chybaSuboru({ type: "image/png", size: 1 }, MAX_OBRAZKOV)).toMatch(/najviac 5/);
  });

  it("server pustí len zmenšené obrázky s miniatúrou", () => {
    expect(overObrazkyServer(undefined)).toEqual([]);
    expect(overObrazkyServer([ok])).toEqual([ok]);
    expect(() => overObrazkyServer(Array(6).fill(ok))).toThrow(/najviac 5/);
    expect(() => overObrazkyServer([{ ...ok, mimeType: "image/svg+xml" }])).toThrow();
    expect(() => overObrazkyServer([{ ...ok, base64: "<script>" }])).toThrow();
    expect(() => overObrazkyServer([{ ...ok, nahlad: "javascript:alert(1)" }])).toThrow();
    expect(() => overObrazkyServer([{ ...ok, base64: "A".repeat(4_000_004) }])).toThrow();
  });

  it("náhľady z histórie berie len data URL obrázkov", () => {
    expect(nahladyZMetadat(null)).toEqual([]);
    expect(nahladyZMetadat({ obrazky: [NAHLAD, "https://zle.sk/x.png", 5] })).toEqual([NAHLAD]);
  });
});
