import { describe, expect, it } from "vitest";
import {
  casOdSynchronizacie,
  skratenyIban,
  stavBankyPrehladu,
  type UcetPrehladuBanky,
} from "./prehlad-banka";

const TERAZ = new Date("2026-12-03T10:00:00Z");

function ucet(p: Partial<UcetPrehladuBanky> & { id: string }): UcetPrehladuBanky {
  return {
    iban: `SK31110000000000000000${p.id.padStart(2, "0")}`,
    account_name: `Účet ${p.id}`,
    last_synced_at: "2026-12-03T09:48:00Z",
    unavailable_since: null,
    pohyby_ok_at: "2026-12-03T09:48:00Z",
    pohyby_chyba: null,
    bank_connections: { id: "c1", provider: "tatrabanka", status: "connected", last_synced_at: null },
    ...p,
  };
}

describe("stavBankyPrehladu", () => {
  it("žiadna banka", () => {
    expect(stavBankyPrehladu([], TERAZ)).toEqual({ stav: "ziadna" });
  });

  it("všetko v poriadku — počet a posledná synchronizácia", () => {
    const s = stavBankyPrehladu(
      [ucet({ id: "1" }), ucet({ id: "2", pohyby_ok_at: "2026-12-03T09:55:00Z" }), ucet({ id: "3" })],
      TERAZ,
    );
    expect(s).toEqual({ stav: "ok", spolu: 3, cezEmail: 0, posledna: "2026-12-03T09:55:00Z" });
  });

  it("e-mailové notifikácie sú pripojené a zarátajú sa zvlášť", () => {
    const s = stavBankyPrehladu(
      [
        ucet({ id: "1" }),
        ucet({ id: "2", bank_connections: { id: "c2", provider: "email", status: "connected" } }),
      ],
      TERAZ,
    );
    expect(s).toMatchObject({ stav: "ok", spolu: 2, cezEmail: 1 });
  });

  it("chyba pohybov kratšia než 48 h sa ešte neukazuje", () => {
    const s = stavBankyPrehladu(
      [ucet({ id: "1", pohyby_chyba: "HTTP 500", pohyby_ok_at: "2026-12-02T10:00:00Z" })],
      TERAZ,
    );
    expect(s.stav).toBe("ok");
  });

  it("pohyby meškajú > 48 h — žlté, s dátumom", () => {
    const s = stavBankyPrehladu(
      [
        ucet({ id: "1" }),
        ucet({ id: "2", pohyby_chyba: "HTTP 500", pohyby_ok_at: "2026-12-01T06:00:00Z" }),
      ],
      TERAZ,
    );
    expect(s.stav).toBe("problem");
    if (s.stav !== "problem") return;
    expect(s.zavaznost).toBe("pozor");
    expect(s.spolu).toBe(2);
    expect(s.ucty).toHaveLength(1);
    expect(s.ucty[0]).toMatchObject({ dovod: "meskaju", od: "2026-12-01T06:00:00Z", obnovitSuhlas: false });
  });

  it("vypršaný súhlas (SCA_EXPIRED) — červené, dá sa obnoviť", () => {
    const s = stavBankyPrehladu(
      [ucet({ id: "1", pohyby_chyba: "SCA_EXPIRED", pohyby_ok_at: "2026-11-20T06:00:00Z" })],
      TERAZ,
    );
    expect(s).toMatchObject({ stav: "problem", zavaznost: "chyba" });
    if (s.stav !== "problem") return;
    expect(s.ucty[0]).toMatchObject({ dovod: "suhlas", obnovitSuhlas: true, connectionId: "c1" });
  });

  it("banka účet nepozná — červené, obnoviť súhlas", () => {
    const s = stavBankyPrehladu([ucet({ id: "1", unavailable_since: "2026-11-30T00:00:00Z" })], TERAZ);
    if (s.stav !== "problem") throw new Error("čakal sa problém");
    expect(s.ucty[0]).toMatchObject({ dovod: "nepozna", zavaznost: "chyba", obnovitSuhlas: true });
  });

  it("odpojené pripojenie — červené, len odkaz na Bankové účty", () => {
    const s = stavBankyPrehladu(
      [
        ucet({ id: "1", bank_connections: { id: "c9", provider: "fio", status: "error" } }),
        ucet({ id: "2", pohyby_chyba: "HTTP 500", pohyby_ok_at: "2026-11-01T06:00:00Z" }),
      ],
      TERAZ,
    );
    if (s.stav !== "problem") throw new Error("čakal sa problém");
    expect(s.zavaznost).toBe("chyba");
    // Najhoršie prvé.
    expect(s.ucty.map((u) => u.dovod)).toEqual(["odpojene", "meskaju"]);
    expect(s.ucty[0].obnovitSuhlas).toBe(false);
  });

  it("stav pripojenia expired = súhlas", () => {
    const s = stavBankyPrehladu(
      [ucet({ id: "1", bank_connections: { id: "c1", provider: "tatrabanka", status: "expired" } })],
      TERAZ,
    );
    if (s.stav !== "problem") throw new Error("čakal sa problém");
    expect(s.ucty[0]).toMatchObject({ dovod: "suhlas", obnovitSuhlas: true });
  });

  it("jeden IBAN v dvoch pripojeniach je jeden účet; problém, keď ho má hociktoré", () => {
    const s = stavBankyPrehladu(
      [
        ucet({ id: "1", iban: "SK31 0200 0000 0000 1234 5678" }),
        ucet({
          id: "2",
          iban: "SK3102000000000012345678",
          bank_connections: { id: "c2", provider: "email", status: "error" },
        }),
      ],
      TERAZ,
    );
    if (s.stav !== "problem") throw new Error("čakal sa problém");
    expect(s.spolu).toBe(1);
    expect(s.cezEmail).toBe(0);
    expect(s.ucty[0].banka).toBe("Všeobecná úverová banka, a.s.");
  });

  it("bez práva na pripojenia (RLS) rozhodujú len údaje účtu", () => {
    expect(stavBankyPrehladu([ucet({ id: "1", bank_connections: null })], TERAZ).stav).toBe("ok");
    const s = stavBankyPrehladu(
      [ucet({ id: "1", bank_connections: null, unavailable_since: "2026-11-30T00:00:00Z" })],
      TERAZ,
    );
    if (s.stav !== "problem") throw new Error("čakal sa problém");
    expect(s.ucty[0].obnovitSuhlas).toBe(false);
  });
});

describe("pomocníci", () => {
  it("skrátený IBAN", () => {
    expect(skratenyIban("SK31 1100 0000 0026 2612 3456")).toBe("SK31 … 3456");
    expect(skratenyIban(null)).toBe("");
  });
  it("čas od synchronizácie", () => {
    expect(casOdSynchronizacie("2026-12-03T09:48:00Z", TERAZ)).toEqual({ kluc: "pred {n} min", n: 12 });
    expect(casOdSynchronizacie("2026-12-03T09:59:30Z", TERAZ)?.kluc).toBe("pred chvíľou");
    expect(casOdSynchronizacie("2026-12-03T07:00:00Z", TERAZ)).toEqual({ kluc: "pred {n} h", n: 3 });
    expect(casOdSynchronizacie("2026-12-01T09:00:00Z", TERAZ)).toEqual({ kluc: "pred {n} dňami", n: 2 });
    expect(casOdSynchronizacie(null, TERAZ)).toBeNull();
  });
});
