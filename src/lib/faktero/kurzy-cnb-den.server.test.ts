import { describe, expect, it } from "vitest";
import { kurzyZCnbDna } from "./kurzy.server";

describe("denný súbor ČNB", () => {
  it("číta deň vyhlásenia a kurz na 1 jednotku", () => {
    const text = `08.12.2026 #237
země|měna|množství|kód|kurz
EMU|euro|1|EUR|24,390
Maďarsko|forint|100|HUF|6,321
USA|dolar|1|USD|20,915
`;
    expect(kurzyZCnbDna(text)).toEqual([
      { den: "2026-12-08", mena: "EUR", kurz: 24.39 },
      { den: "2026-12-08", mena: "HUF", kurz: 0.06321 },
      { den: "2026-12-08", mena: "USD", kurz: 20.915 },
    ]);
  });

  it("nezmyselný súbor = žiadne kurzy", () => {
    expect(kurzyZCnbDna("<html>chyba</html>")).toEqual([]);
  });
});
