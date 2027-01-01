import { describe, expect, it } from "vitest";
import {
  PREDVOLENA_VELKOST_STRANY,
  VELKOSTI_STRANY,
  VSETKY_NA_STRANU,
  platnaVelkostStrany,
} from "./velkosti-strany";

describe("počet na stranu (Tony 1. 1. 2027)", () => {
  it("voľby sú 15, 50, 200 a Všetky, predvolene 15", () => {
    expect([...VELKOSTI_STRANY]).toEqual([15, 50, 200, VSETKY_NA_STRANU]);
    expect(PREDVOLENA_VELKOST_STRANY).toBe(15);
  });
  it("staré uložené voľby sa premapujú", () => {
    expect(platnaVelkostStrany("10")).toBe(15);
    expect(platnaVelkostStrany(20)).toBe(15);
    expect(platnaVelkostStrany("100")).toBe(50);
    expect(platnaVelkostStrany("50")).toBe(50);
    expect(platnaVelkostStrany(String(VSETKY_NA_STRANU))).toBe(VSETKY_NA_STRANU);
  });
  it("nezmysel dostane náhradnú hodnotu", () => {
    expect(platnaVelkostStrany("abc")).toBe(15);
    expect(platnaVelkostStrany(7, 50)).toBe(50);
    expect(platnaVelkostStrany(undefined, NaN)).toBeNaN();
  });
});
