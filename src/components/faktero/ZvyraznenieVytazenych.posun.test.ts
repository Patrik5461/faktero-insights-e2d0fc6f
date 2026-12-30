import { describe, expect, it } from "vitest";
import { jeVidnoVRame } from "./ZvyraznenieVytazenych";

/*
  Tony 30. 12. 2026: náhľad dokladu nesmie odskočiť, keď človek prejde myšou
  na formulár vedľa. Posun je len po kliknutí do poľa a len keď miesto
  hodnoty v náhľade nie je vidno.
*/
const r = (top: number, bottom: number, left = 0, right = 100) =>
  ({ top, bottom, left, right, width: right - left, height: bottom - top }) as DOMRect;

describe("posun náhľadu na kliknuté pole", () => {
  it("hodnotu celú vidno — náhľad ostane, kde je", () => {
    expect(jeVidnoVRame(r(120, 140), r(100, 600))).toBe(true);
  });
  it("hodnota pod alebo nad viditeľnou časťou — posunie sa", () => {
    expect(jeVidnoVRame(r(700, 720), r(100, 600))).toBe(false);
    expect(jeVidnoVRame(r(80, 110), r(100, 600))).toBe(false);
  });
  it("hodnota vodorovne mimo rámu — posunie sa", () => {
    expect(jeVidnoVRame(r(120, 140, 90, 140), r(100, 600, 0, 100))).toBe(false);
  });
});
