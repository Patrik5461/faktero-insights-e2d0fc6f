/**
 * Skenovanie QR: „doklad sa vo FS nenašiel“ verzus „FS je nedostupná“.
 * FS 11. 12. opakovane vracala 739 a ľudia čítali, že doklad neexistuje.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

const { zaznamenaj739 } = vi.hoisted(() => ({ zaznamenaj739: vi.fn(async () => {}) }));
vi.mock("./fs-limit.server", () => ({ zaznamenaj739, nedavny739: async () => false, PAUZA_PO_739_MS: 0 }));

import { najdiDokladVEkase, processEkasaQr } from "./ekasa-decoder.server";

const UID = "O-75C96A3F7DCC43B2896A3F7DCC23B280";

/** Odpoveď ako z fetch — `Response` stav 739 nedovolí (len 200–599). */
function odpoved(status: number, telo: unknown) {
  return vi.fn(async () => ({
    status,
    ok: status >= 200 && status < 300,
    json: async () => {
      if (telo == null) throw new SyntaxError("Unexpected end of JSON input");
      return telo;
    },
  }));
}

afterEach(() => {
  vi.unstubAllGlobals();
  zaznamenaj739.mockClear();
});

describe("najdiDokladVEkase — dôvod", () => {
  it("739 = nedostupná (a zapíše limit)", async () => {
    vi.stubGlobal(
      "fetch",
      odpoved(739, { returnValue: -1, errorCode: "-39", errorDescription: "Overovanie dokladu je pre Vás momentálne zablokované." }),
    );
    const r = await najdiDokladVEkase({ receiptId: UID });
    expect(r).toMatchObject({ ok: false, druh: "nedostupna" });
    await vi.waitFor(() => expect(zaznamenaj739).toHaveBeenCalled());
  });

  it("500 = nedostupná", async () => {
    vi.stubGlobal("fetch", odpoved(500, null));
    expect(await najdiDokladVEkase({ receiptId: UID })).toMatchObject({ ok: false, druh: "nedostupna" });
  });

  it("timeout = nedostupná", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw Object.assign(new Error("aborted"), { name: "AbortError" });
      }),
    );
    expect(await najdiDokladVEkase({ receiptId: UID })).toEqual({
      ok: false,
      druh: "nedostupna",
      dovod: "Finančná správa neodpovedala včas",
    });
  });

  it("sieťová chyba a neplatné telo = nedostupná", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("fetch failed");
      }),
    );
    expect(await najdiDokladVEkase({ receiptId: UID })).toMatchObject({ druh: "nedostupna" });
    vi.stubGlobal("fetch", vi.fn(async () => new Response("<html>Request Rejected</html>", { status: 200 })));
    expect(await najdiDokladVEkase({ receiptId: UID })).toMatchObject({ druh: "nedostupna" });
  });

  it("receipt null s notification = nenájdený", async () => {
    vi.stubGlobal("fetch", odpoved(200, { returnValue: 0, receipt: null, notification: "Doklad nebol nájdený" }));
    expect(await najdiDokladVEkase({ receiptId: UID })).toEqual({
      ok: false,
      druh: "nenajdeny",
      dovod: "Doklad sa vo Finančnej správe nenašiel (Doklad nebol nájdený)",
    });
    expect(zaznamenaj739).not.toHaveBeenCalled();
  });

  it("nájdený doklad", async () => {
    vi.stubGlobal(
      "fetch",
      odpoved(200, { returnValue: 0, receipt: { ico: "31347037", totalPrice: 5.5, issueDate: "11.12.2026 10:00:00", items: [] } }),
    );
    expect(await najdiDokladVEkase({ receiptId: UID })).toMatchObject({ ok: true, data: { ico: "31347037", suma: 5.5 } });
  });
});

describe("processEkasaQr — dôvod ide von", () => {
  it("pri 739 len z QR s fs = nedostupna", async () => {
    vi.stubGlobal("fetch", odpoved(739, { errorCode: "-39" }));
    expect(await processEkasaQr(UID)).toMatchObject({ ok: true, source: "qr", fs: "nedostupna", data: { uid: UID } });
  });

  it("nenájdený doklad = fs nenajdeny", async () => {
    vi.stubGlobal("fetch", odpoved(200, { returnValue: 0, receipt: null }));
    expect(await processEkasaQr(UID)).toMatchObject({ ok: true, source: "qr", fs: "nenajdeny" });
  });
});
