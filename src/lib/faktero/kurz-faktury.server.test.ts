import { beforeEach, describe, expect, it, vi } from "vitest";

/*
  Kurz faktúry po oprave (`prepocitajKurzFaktury`): kým sa deň dodania /
  vystavenia ani mena nezmenili, ostáva kurz z vystavenia — rozhoduje
  porovnanie uložených dátumov faktúry, nie deň čerstvého kurzu. Mena bez
  kurzu ECB (nová faktúra v neznámej mene) prepočet nezhodí.
*/

const kurzPreDoklad = vi.fn();
vi.mock("./kurzy.server", () => ({
  kurzPreDoklad: (...a: unknown[]) => kurzPreDoklad(...a),
  pravidloKurzuFirmy: async () => ({ krajina: "SK", nastavenieDe: null }),
}));

import { prepocitajKurzFaktury } from "./kurz-faktury.server";

const zaklad = {
  id: "inv-1",
  company_id: "f",
  currency: "USD",
  issue_date: "2026-11-12",
  delivery_date: "2026-11-09",
  subtotal: 200,
  vat_total: 46,
  total: 246,
  exchange_rate: 1.05,
  exchange_rate_date: "2026-11-06",
  exchange_rate_source: "ecb",
  subtotal_eur: 95.24,
  vat_total_eur: 21.9,
  total_eur: 117.14,
};

function klient(f: Record<string, unknown>) {
  const zapisy: Record<string, unknown>[] = [];
  const supabase = {
    from: () => {
      const q: any = {
        select: () => q,
        eq: () => q,
        maybeSingle: async () => ({ data: f }),
        update: (patch: Record<string, unknown>) => {
          zapisy.push(patch);
          return { eq: async () => ({ error: null }) };
        },
      };
      return q;
    },
  };
  return { supabase, zapisy };
}

beforeEach(() => kurzPreDoklad.mockReset());

describe("prepocitajKurzFaktury", () => {
  it("rovnaký deň dodania aj mena → uložený kurz, prepočítajú sa len sumy", async () => {
    kurzPreDoklad.mockResolvedValue({ kurz: 1.1, den: "2026-11-09", zdroj: "ecb" });
    const { supabase, zapisy } = klient(zaklad);
    const r = await prepocitajKurzFaktury(supabase, "inv-1", { den: "2026-11-09", mena: "USD" });
    expect(r).toMatchObject({ prepocitane: true, kurz: 1.05 });
    expect(kurzPreDoklad).not.toHaveBeenCalled();
    expect(zapisy[0]?.exchange_rate).toBeUndefined();
  });

  it("zmenený deň dodania → nový kurz, aj keď vyšiel k tomu istému dňu ako uložený", async () => {
    kurzPreDoklad.mockResolvedValue({ kurz: 1.1, den: "2026-11-06", zdroj: "ecb" });
    const { supabase, zapisy } = klient(zaklad);
    const r = await prepocitajKurzFaktury(supabase, "inv-1", { den: "2026-11-02", mena: "USD" });
    expect(r).toMatchObject({ prepocitane: true, kurz: 1.1 });
    expect(zapisy[0]?.exchange_rate).toBe(1.1);
  });

  it("zmenená mena pri tom istom dni → nový kurz", async () => {
    kurzPreDoklad.mockResolvedValue({ kurz: 0.85, den: "2026-11-06", zdroj: "ecb" });
    const { supabase } = klient(zaklad);
    const r = await prepocitajKurzFaktury(supabase, "inv-1", { den: "2026-11-09", mena: "GBP" });
    expect(r).toMatchObject({ prepocitane: true, kurz: 0.85 });
  });

  it("mena bez kurzu ECB na novej faktúre → nič nezapíše a nespadne", async () => {
    kurzPreDoklad.mockResolvedValue(null);
    const { supabase, zapisy } = klient({
      ...zaklad,
      currency: "XAF",
      exchange_rate: null,
      exchange_rate_date: null,
      exchange_rate_source: null,
      subtotal_eur: null,
      vat_total_eur: null,
      total_eur: null,
    });
    await expect(prepocitajKurzFaktury(supabase, "inv-1")).resolves.toEqual({ prepocitane: false });
    expect(zapisy).toEqual([]);
  });
});
