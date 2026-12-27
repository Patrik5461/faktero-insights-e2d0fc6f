import { describe, expect, it, vi } from "vitest";

const dotazy = vi.hoisted(() => ({ zoznam: [] as { firma?: string; ids?: string[] }[] }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: () => {
      const d: { firma?: string; ids?: string[] } = {};
      dotazy.zoznam.push(d);
      const q: any = {
        select: () => q,
        eq: (_s: string, v: string) => {
          d.firma = v;
          return q;
        },
        in: (_s: string, ids: string[]) => {
          d.ids = ids;
          const karty: Record<string, string | null> = { c1: "9950:XY1", c2: "nie platne!", c3: null };
          return Promise.resolve({
            data: d.firma === "f1" ? ids.map((id) => ({ id, peppol_id: karty[id] ?? null })) : [],
            error: null,
          });
        },
      };
      return q;
    },
  },
}));

const { sPeppolIdOdberatelov } = await import("./peppol-odberatela.server");

describe("sPeppolIdOdberatelov", () => {
  it("číta kartu len vo firme faktúry; neplatné ručné ID sa nepoužije (adresa z DIČ)", async () => {
    const out = await sPeppolIdOdberatelov([
      { company_id: "f1", customer_id: "c1" },
      { company_id: "f1", customer_id: "c2" },
      { company_id: "f1", customer_id: "c3" },
      { company_id: "f2", customer_id: "c1" },
      { customer_id: "c1" },
    ]);
    expect(out.map((f: any) => f.customer_peppol_id ?? null)).toEqual(["9950:XY1", null, null, null, null]);
    expect(dotazy.zoznam.map((d) => d.firma).sort()).toEqual(["f1", "f2"]);
  });
});
