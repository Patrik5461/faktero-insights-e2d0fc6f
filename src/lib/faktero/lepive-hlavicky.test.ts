import { describe, expect, it } from "vitest";
import { posunHlavicky } from "./lepive-hlavicky";

describe("posunHlavicky", () => {
  it("kým je vrch tabuľky pod hlavičkou aplikácie, neposúva", () => {
    expect(posunHlavicky(57, 200, 800)).toBe(0);
    expect(posunHlavicky(57, 57, 800)).toBe(0);
  });

  it("posúva presne o toľko, o koľko vrch zašiel pod hlavičku", () => {
    expect(posunHlavicky(57, -143, 800)).toBe(200);
  });

  it("nikdy nezíde pod posledný riadok", () => {
    expect(posunHlavicky(57, -5000, 800)).toBe(800);
  });

  it("tabuľka bez riadkov pod hlavičkou sa nehýbe", () => {
    expect(posunHlavicky(57, -100, 0)).toBe(0);
    expect(posunHlavicky(57, -100, -20)).toBe(0);
  });
});
