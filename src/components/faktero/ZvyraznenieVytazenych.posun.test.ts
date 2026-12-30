import { describe, expect, it } from "vitest";
import { posunDoVyrezu } from "./ZvyraznenieVytazenych";

/*
  Tony 30. 12. 2026: náhľad dokladu nesmie odskočiť, keď človek prejde myšou
  na formulár vedľa. Posun je len po kliknutí do poľa a len na osi, kde
  miesto hodnoty v náhľade nie je vidno.
*/
const r = (top: number, bottom: number, left = 0, right = 100) =>
  ({ top, bottom, left, right, width: right - left, height: bottom - top }) as DOMRect;

describe("posun náhľadu na kliknuté pole", () => {
  it("hodnotu celú vidno — náhľad ostane, kde je", () => {
    expect(posunDoVyrezu(r(120, 140), r(100, 600))).toEqual({ top: 0, left: 0 });
  });
  it("hodnota pod alebo nad viditeľnou časťou — posunie sa zvislo na stred", () => {
    expect(posunDoVyrezu(r(700, 720), r(100, 600))).toEqual({ top: 360, left: 0 });
    expect(posunDoVyrezu(r(80, 110), r(100, 600)).top).toBeLessThan(0);
  });
  it("hodnota len vodorovne mimo (priblížený náhľad) — zvislo sa nehýbe", () => {
    expect(posunDoVyrezu(r(120, 140, 90, 140), r(100, 600, 0, 100))).toEqual({ top: 0, left: 65 });
  });
});
