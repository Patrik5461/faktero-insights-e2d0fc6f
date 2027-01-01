import { describe, expect, it } from "vitest";
import {
  denVBratislave,
  filtrujOdmietnute,
  filtrujWebhooky,
  filtrujZiadosti,
  filtrujeSa,
  sekciaViditelna,
  zhodaHladania,
  zuzujeSekciu,
  type FilterEfaktury,
} from "./efaktura-admin-filter";
import type { OdmietnutaFsAdmin, WebhookAdmin, ZiadostFsAdmin } from "./efaktura-admin.functions";

const PRAZDNY: FilterEfaktury = {
  q: "",
  sekcia: "",
  stav: "",
  priradenie: "",
  webhook: "",
  od: "",
  do: "",
};

const ziadost = (z: Partial<ZiadostFsAdmin>): ZiadostFsAdmin => ({
  id: "00000000-0000-0000-0000-000000000001",
  prijate_at: "2026-12-10T10:00:00Z",
  dic: "2020123456",
  nazov: "Štúdio Čučoriedka s.r.o.",
  email: "info@cucoriedka.sk",
  telefon: null,
  stav: "registrovana",
  company_id: null,
  firma: null,
  ico: null,
  peppol_id: "0245:2020123456",
  chyba: null,
  pokusov: 0,
  pozvanka_odoslana_at: null,
  ma_token: false,
  podpis_overeny: true,
  via: null,
  cudzi_poskytovatel: null,
  migracia_bezi: false,
  migracia_at: null,
  ...z,
});

describe("zhodaHladania", () => {
  it("ignoruje diakritiku, veľkosť písmen aj medzery v čísle", () => {
    expect(zhodaHladania("cucoriedka", ["Štúdio Čučoriedka"])).toBe(true);
    expect(zhodaHladania("SK 2020 123 456", ["SK2020123456"])).toBe(true);
    expect(zhodaHladania("0245:2020", ["0245:2020123456"])).toBe(true);
    expect(zhodaHladania("xyz", ["abc", null])).toBe(false);
    expect(zhodaHladania("  ", ["abc"])).toBe(true);
  });
});

describe("denVBratislave", () => {
  it("berie slovenský deň, nie UTC", () => {
    expect(denVBratislave("2026-12-31T23:30:00Z")).toBe("2027-01-01");
    expect(denVBratislave(null)).toBeNull();
  });
});

describe("filtrujZiadosti", () => {
  const riadky = [
    ziadost({ id: "a", stav: "registrovana", company_id: "c1", ico: "12345678" }),
    ziadost({
      id: "b",
      stav: "cudzi_poskytovatel",
      nazov: "Iná firma",
      dic: "2099999999",
      peppol_id: null,
      cudzi_poskytovatel: "Cloud Pošta",
      prijate_at: "2026-11-01T08:00:00Z",
    }),
  ];

  it("hľadá podľa IČO, DIČ, poskytovateľa aj textu stavu", () => {
    expect(filtrujZiadosti(riadky, { ...PRAZDNY, q: "12345678" }).map((z) => z.id)).toEqual(["a"]);
    expect(filtrujZiadosti(riadky, { ...PRAZDNY, q: "2099" }).map((z) => z.id)).toEqual(["b"]);
    expect(filtrujZiadosti(riadky, { ...PRAZDNY, q: "cloud posta" }).map((z) => z.id)).toEqual([
      "b",
    ]);
    const text = (s: string) => (s === "cudzi_poskytovatel" ? "U iného poskytovateľa" : s);
    expect(filtrujZiadosti(riadky, { ...PRAZDNY, q: "ineho" }, text).map((z) => z.id)).toEqual([
      "b",
    ]);
  });

  it("filtruje stav, priradenie a obdobie vrátane krajných dní", () => {
    expect(filtrujZiadosti(riadky, { ...PRAZDNY, stav: "registrovana" })).toHaveLength(1);
    expect(filtrujZiadosti(riadky, { ...PRAZDNY, priradenie: "ano" }).map((z) => z.id)).toEqual([
      "a",
    ]);
    expect(filtrujZiadosti(riadky, { ...PRAZDNY, priradenie: "nie" }).map((z) => z.id)).toEqual([
      "b",
    ]);
    expect(
      filtrujZiadosti(riadky, { ...PRAZDNY, od: "2026-11-01", do: "2026-11-01" }).map((z) => z.id),
    ).toEqual(["b"]);
    expect(filtrujZiadosti(riadky, { ...PRAZDNY, od: "2026-12-11" })).toHaveLength(0);
  });
});

describe("webhooky a odmietnuté", () => {
  const w = (x: Partial<WebhookAdmin>): WebhookAdmin => ({
    company_id: "c",
    firma: "Firma",
    ico: null,
    dic: null,
    epostak_firm_id: "ep-1",
    webhook_id: null,
    stav: "aktivny",
    chyba: null,
    vytvorene_at: "2026-10-01T00:00:00Z",
    posledna_udalost_at: null,
    ...x,
  });

  it("stav webhooku a obdobie podľa poslednej udalosti", () => {
    const riadky = [
      w({ company_id: "a", posledna_udalost_at: "2026-12-20T10:00:00Z" }),
      w({ company_id: "b", stav: "chyba", chyba: "401" }),
    ];
    expect(
      filtrujWebhooky(riadky, { ...PRAZDNY, webhook: "chyba" }).map((x) => x.company_id),
    ).toEqual(["b"]);
    expect(
      filtrujWebhooky(riadky, { ...PRAZDNY, od: "2026-12-01" }).map((x) => x.company_id),
    ).toEqual(["a"]);
    expect(filtrujWebhooky(riadky, { ...PRAZDNY, q: "ep-1" })).toHaveLength(2);
  });

  it("odmietnuté hľadá vo firmách žiadosti", () => {
    const o: OdmietnutaFsAdmin = {
      id: "o",
      prijate_at: "2026-12-01T00:00:00Z",
      dovod: "zly_podpis",
      overene: false,
      firmy: [{ nazov: "Žltá s.r.o.", dic: "2011111111", email: null, telefon: null }],
      chyba: null,
      ip: "1.2.3.4",
    };
    expect(filtrujOdmietnute([o], { ...PRAZDNY, q: "zlta" })).toHaveLength(1);
    expect(filtrujOdmietnute([o], { ...PRAZDNY, q: "2022" })).toHaveLength(0);
  });
});

describe("sekcie", () => {
  it("prázdna sekcia ukáže všetko, výber sekcie sa nepočíta ako zúženie", () => {
    expect(sekciaViditelna(PRAZDNY, "webhooky")).toBe(true);
    expect(sekciaViditelna({ ...PRAZDNY, sekcia: "ziadosti" }, "webhooky")).toBe(false);
    expect(filtrujeSa({ ...PRAZDNY, sekcia: "ziadosti" })).toBe(false);
    expect(filtrujeSa({ ...PRAZDNY, q: "x" })).toBe(true);
  });
});

describe("UUID a zúženie tabuliek (kontrola d618056c)", () => {
  const id = "6d7e0b9b-1234-4abc-9def-0123456789ab";
  it("UUID sa nehľadá ako podreťazec, len celé alebo prefix od 8 hex znakov", () => {
    expect(zhodaHladania("12", [], [id])).toBe(false);
    expect(zhodaHladania("4abc", [], [id])).toBe(false);
    expect(zhodaHladania("6d7e0b9", [], [id])).toBe(false);
    expect(zhodaHladania("6d7e0b9b", [], [id])).toBe(true);
    expect(zhodaHladania("6D7E0B9B-1234", [], [id])).toBe(true);
    expect(zhodaHladania(id, [], [id])).toBe(true);
    expect(zhodaHladania("1234-4abc", [], [id])).toBe(false);
  });

  it("„X z Y“ len tam, kde filter naozaj zužuje", () => {
    expect(zuzujeSekciu({ ...PRAZDNY, stav: "chyba" }, "ziadosti")).toBe(true);
    expect(zuzujeSekciu({ ...PRAZDNY, stav: "chyba" }, "webhooky")).toBe(false);
    expect(zuzujeSekciu({ ...PRAZDNY, webhook: "chyba" }, "webhooky")).toBe(true);
    expect(zuzujeSekciu({ ...PRAZDNY, webhook: "chyba" }, "odmietnute")).toBe(false);
    expect(zuzujeSekciu({ ...PRAZDNY, od: "2026-01-01" }, "odosielanie")).toBe(true);
    expect(zuzujeSekciu(PRAZDNY, "ziadosti")).toBe(false);
  });

  it("neznáma sekcia z adresy = všetky", () => {
    expect(sekciaViditelna({ ...PRAZDNY, sekcia: "nezmysel" }, "webhooky")).toBe(true);
    expect(sekciaViditelna({ ...PRAZDNY, sekcia: "nezmysel" }, "ziadosti")).toBe(true);
  });
});
