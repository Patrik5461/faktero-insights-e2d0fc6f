import { describe, expect, it } from "vitest";
import { obchodniciZVypisu } from "./obchodnik-z-vypisu";

describe("obchodník z camt.053", () => {
  it("vytiahne TradgPty podľa NtryRef", () => {
    const xml = `<Ntry><NtryRef>2025105813389</NtryRef><RltdPties><InitgPty><Nm>PATRIK</Nm></InitgPty><TradgPty><Nm>Hetzner Online GmbH</Nm></TradgPty></RltdPties></Ntry><Ntry><NtryRef>1</NtryRef></Ntry>`;
    expect(obchodniciZVypisu(xml)).toEqual([{ referencia: "2025105813389", obchodnik: "Hetzner Online GmbH" }]);
  });
});
