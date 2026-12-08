/**
 * Import zoznamov FS — rozbalenie po kúskoch a prepnutie verzie
 * s podvrhnutou databázou a `fetch`. Na skutočnú FS sa nevolá.
 */
import { describe, expect, it } from "vitest";
import { strToU8, zipSync } from "fflate";
import { importujZoznam, spracujZip } from "./fs-zoznamy.server";
import type { RiadokZoznamu } from "./fs-zoznamy";

const xmlIban = (n: number) =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<ZoznamPlatitDPHIBAN>\n  <Licencia>CC BY-NC-ND</Licencia>\n  <DatumAktualizacieZoznamu>08122026</DatumAktualizacieZoznamu>\n  <DS_DPH_IBAN>` +
  Array.from(
    { length: n },
    (_, i) =>
      `<ITEM><IC_DPH>SK10200${String(i).padStart(5, "0")}</IC_DPH><ICO>3${String(i).padStart(7, "0")}</ICO><IBAN>SK11 1100 0000 00${String(i).padStart(10, "0")}</IBAN><NAZOV_SUBJEKTU>Firma ${i} s.r.o.</NAZOV_SUBJEKTU><STAT>SK</STAT></ITEM>`,
  ).join("\n") +
  `</DS_DPH_IBAN></ZoznamPlatitDPHIBAN>`;

const zip = (xml: string) =>
  zipSync({ "ds_dph_iban.xml": strToU8(xml), "ds_dph_iban.xsd": strToU8("<xs:schema/>") });

describe("spracujZip", () => {
  it("riadky prídu po dávkach, dátum z hlavičky", async () => {
    const davky: RiadokZoznamu[][] = [];
    const r = await spracujZip(zip(xmlIban(2500)), "ds_dph_iban", async (d) => {
      davky.push(d);
    }, 1000);
    expect(r).toEqual({ datum: "2026-12-08", riadkov: 2500 });
    expect(davky.map((d) => d.length)).toEqual([1000, 1000, 500]);
    expect(davky[0][0]).toMatchObject({ dic: "1020000000", ico: "30000000", kluc: "SK1111000000000000000000" });
  });

  it("prázdny zoznam je chyba", async () => {
    await expect(spracujZip(zip(xmlIban(0)), "ds_dph_iban", async () => {})).rejects.toThrow(/prázdny/);
  });
});

function falosnaDb(stav: { etag: string | null; aktivna_verzia: number | null }) {
  const volania: { rpc: string; args: any }[] = [];
  const vlozene: any[] = [];
  let uprac = 1;
  const db: any = {
    from: (t: string) => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: t === "fs_zoznamy" ? stav : null }) }) }),
      insert: async (rows: any[]) => {
        vlozene.push(...rows);
        return { error: null };
      },
    }),
    rpc: async (rpc: string, args: any) => {
      volania.push({ rpc, args });
      if (rpc === "fs_import_zacni") return { data: 42, error: null };
      if (rpc === "fs_import_dokonci") return { data: { prepnute: true }, error: null };
      if (rpc === "fs_import_uprac") return { data: uprac-- > 0 ? 10 : 0, error: null };
      return { data: null, error: null };
    },
  };
  return { db, volania, vlozene };
}

describe("importujZoznam", () => {
  it("nový súbor: začne verziu, vloží riadky, prepne a uprace", async () => {
    const { db, volania, vlozene } = falosnaDb({ etag: null, aktivna_verzia: null });
    const fetchFn = (async () =>
      new Response(zip(xmlIban(3)) as unknown as BodyInit, { status: 200, headers: { etag: '"e1"' } })) as any;
    const r = await importujZoznam(db, "ds_dph_iban", { fetchFn });
    expect(r).toMatchObject({ stav: "importovany", riadkov: 3, datum: "2026-12-08" });
    expect(vlozene).toHaveLength(3);
    expect(vlozene.every((x) => x.verzia === 42 && x.zoznam === "ds_dph_iban")).toBe(true);
    expect(volania.map((v) => v.rpc)).toEqual([
      "fs_import_zacni",
      "fs_import_dokonci",
      "fs_import_uprac",
      "fs_import_uprac",
    ]);
    expect(volania[1].args).toMatchObject({ _verzia: 42, _riadkov: 3, _etag: '"e1"' });
  });

  it("nezmenený súbor (304) sa nesťahuje znova", async () => {
    const { db, volania } = falosnaDb({ etag: '"e1"', aktivna_verzia: 7 });
    let hlavicky: any = null;
    const fetchFn = (async (_u: string, init: any) => {
      hlavicky = init.headers;
      return new Response(null, { status: 304 });
    }) as any;
    const r = await importujZoznam(db, "ds_dph_iban", { fetchFn });
    expect(hlavicky).toEqual({ "if-none-match": '"e1"' });
    expect(r.stav).toBe("nezmeneny");
    expect(volania.map((v) => v.rpc)).toEqual(["fs_import_bez_zmeny"]);
  });

  it("chyba FS sa zapíše a rozrobená verzia sa uprace", async () => {
    const { db, volania } = falosnaDb({ etag: null, aktivna_verzia: null });
    const fetchFn = (async () => new Response("x", { status: 503 })) as any;
    const r = await importujZoznam(db, "ds_dph_iban", { fetchFn });
    expect(r).toMatchObject({ stav: "chyba", chyba: expect.stringMatching(/503/) });
    expect(volania[0].rpc).toBe("fs_import_chyba");
  });
});
