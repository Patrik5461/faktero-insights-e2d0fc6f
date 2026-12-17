/*
  Čítanie objednávky naostro (AI). Beží len na požiadanie, kľúče sa nevypisujú:

    OBJEDNAVKA_NAOSTRO=/dir/s/obj.pdf ANTHROPIC_API_KEY=… npx vitest run src/lib/faktero/objednavka-import.naostro.test.ts

  Súbor môže byť PDF alebo PNG/JPG. Vypíše prečítaný návrh a čas.
*/
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { mimePreAi } from "./objednavka-import";

const subor = process.env.OBJEDNAVKA_NAOSTRO;

describe.skipIf(!subor)("čítanie objednávky — naostro", () => {
  it("prečíta odberateľa a položky", { timeout: 300_000 }, async () => {
    const { precitajObjednavku } = await import("./objednavka-import.server");
    const t0 = Date.now();
    const n = await precitajObjednavku(
      readFileSync(subor!).toString("base64"),
      mimePreAi(subor!, ""),
      { id: "00000000-0000-0000-0000-000000000000", name: "Test – Demo QA 2 s.r.o.", ico: null },
    );
    console.log(`čas ${Date.now() - t0} ms\n${JSON.stringify(n, null, 1)}`);
    expect(n.polozky.length).toBeGreaterThan(0);
  });
});
