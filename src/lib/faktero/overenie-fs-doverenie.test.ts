/**
 * Dooverenie v `ulozVysledok`: nájdený doklad doplní prázdne polia bločku
 * uloženého bez FS; odovzdaný bloček sa nemení, výsledok overenia sa zapíše.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("./fs-limit.server", () => ({ zaznamenaj739: async () => {}, nedavny739: async () => false, PAUZA_PO_739_MS: 0 }));

import { ulozVysledok } from "./overenie-fs.server";
import type { EkasaDecoded } from "./ekasa";

const UID = "O-75C96A3F7DCC43B2896A3F7DCC23B280";
const doklad: EkasaDecoded = {
  ico: "31347037",
  dodavatel: "BILLA s.r.o.",
  suma: 6.15,
  dph: 1.15,
  zaklad: 5,
  sadzby: [{ sadzba: 23, zaklad: 5, dph: 1.15 }],
  datum: "2026-12-11",
  cisloDokladu: "42",
  polozky: [{ name: "Káva", quantity: 1, unit_price: 6.15, vat_rate: 23, total: 6.15 }],
};

/** Falošný klient Supabase — len reťazce, ktoré `ulozVysledok` volá. */
function falosnySb(blocek: Record<string, unknown>) {
  const zapisy: { tabulka: string; druh: string; data: any }[] = [];
  const sb = {
    from(tabulka: string) {
      const q: any = {
        select: () => q,
        eq: () => q,
        is: () => q,
        maybeSingle: async () => ({
          data:
            tabulka === "expense_documents"
              ? blocek
              : tabulka === "companies"
                ? { locked_until: null }
                : null,
        }),
        update(data: any) {
          zapisy.push({ tabulka, druh: "update", data });
          const u: any = { eq: () => u, is: async () => ({ error: null }) };
          return u;
        },
        upsert: async (data: any) => {
          zapisy.push({ tabulka, druh: "upsert", data });
          return { error: null };
        },
      };
      return q;
    },
  };
  return { sb, zapisy };
}

const p = { id: "e1", company_id: "c1", uid: UID };
const najdeny = { druh: "najdeny" as const, fs: { suma: 6.15, dph: 1.15, datum: "2026-12-11", ico: "31347037" }, doklad };

describe("ulozVysledok — dooverenie", () => {
  it("bloček len z QR doplní a overenie porovná doplnené údaje", async () => {
    const { sb, zapisy } = falosnySb({ id: "e1", company_id: "c1", qr_raw: UID, status: "new", source: "qr" });
    const riadok = await ulozVysledok(sb, p, najdeny);
    const update = zapisy.find((z) => z.druh === "update");
    expect(update?.data).toMatchObject({ supplier_name: "BILLA s.r.o.", total_amount: 6.15, items: [{ name: "Káva" }] });
    expect(riadok).toMatchObject({ stav: "overene" });
  });

  it("odovzdaný do POHODY sa nemení, výsledok sa zapíše", async () => {
    const { sb, zapisy } = falosnySb({
      id: "e1",
      company_id: "c1",
      qr_raw: UID,
      status: "exported",
      source: "qr",
      exported_at: "2026-12-11T12:00:00Z",
      total_amount: 6.15,
    });
    const riadok = await ulozVysledok(sb, p, najdeny);
    expect(zapisy.some((z) => z.druh === "update")).toBe(false);
    expect(zapisy.some((z) => z.tabulka === "expense_fs_overenie" && z.druh === "upsert")).toBe(true);
    expect(riadok).toMatchObject({ stav: "overene" });
  });

  it("nenájdený doklad bloček nemení", async () => {
    const { sb, zapisy } = falosnySb({ id: "e1", company_id: "c1", qr_raw: UID, status: "new", source: "qr" });
    const riadok = await ulozVysledok(sb, p, { druh: "nenajdeny", dovod: "x" });
    expect(zapisy.some((z) => z.druh === "update")).toBe(false);
    expect(riadok).toMatchObject({ stav: "nenajdene" });
  });
});
