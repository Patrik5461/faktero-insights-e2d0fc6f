import { describe, expect, it, vi } from "vitest";

/*
  Hromadné „Označiť ako uhradené“ (appka): počet označených je to, čo sa
  naozaj zapísalo (súbežné storno sa nezapočíta), a dátum úhrady pred
  vystavením faktúry sa odmietne zrozumiteľnou hláškou.
*/

vi.mock("./datum-vystavenia", () => ({ dnesBratislava: () => "2026-12-18" }));

import { oznacUhradene } from "./oznacenie-uhradenych";

const A = "00000000-0000-4000-8000-00000000000a";
const B = "00000000-0000-4000-8000-00000000000b";

function klient(riadky: any[], zapisane: string[]) {
  const aktualizacie: any[] = [];
  const supabase = {
    from: () => {
      let update: any = null;
      const q: any = {
        select: () => q,
        in: () => q,
        is: () => q,
        update: (u: any) => {
          update = u;
          aktualizacie.push(u);
          return q;
        },
        then: (res: any) =>
          res(
            update
              ? { data: zapisane.map((id) => ({ id })), error: null }
              : { data: riadky, error: null },
          ),
      };
      return q;
    },
  };
  return { supabase, aktualizacie };
}

const spusti = (supabase: any, data: any) => oznacUhradene(supabase, data);

describe("oznacUhradene (bulkMarkPaidFn)", () => {
  it("updated = skutočne zapísané riadky, zvyšok skipped", async () => {
    const { supabase } = klient(
      [
        { id: A, status: "issued", company_id: "f", issue_date: "2026-12-01" },
        { id: B, status: "sent", company_id: "f", issue_date: "2026-12-01" },
      ],
      [A], // B medzitým niekto stornoval
    );
    await expect(spusti(supabase, { invoiceIds: [A, B] })).resolves.toEqual({
      updated: 1,
      skipped: 1,
    });
  });

  it("dátum úhrady pred vystavením faktúry odmietne a nič nezapíše", async () => {
    const { supabase, aktualizacie } = klient(
      [{ id: A, status: "issued", company_id: "f", issue_date: "2026-12-10" }],
      [A],
    );
    await expect(
      spusti(supabase, { invoiceIds: [A], paid_at: "2026-12-05" }),
    ).rejects.toThrow("Dátum úhrady (5. 12. 2026) nemôže byť pred dátumom vystavenia faktúry (10. 12. 2026).");
    expect(aktualizacie).toEqual([]);
  });

  it("deň vystavenia alebo neskôr prejde", async () => {
    const { supabase, aktualizacie } = klient(
      [{ id: A, status: "issued", company_id: "f", issue_date: "2026-12-10" }],
      [A],
    );
    await expect(
      spusti(supabase, { invoiceIds: [A], paid_at: "2026-12-10" }),
    ).resolves.toEqual({ updated: 1, skipped: 0 });
    expect(aktualizacie[0].paid_at).toBe("2026-12-10T12:00:00.000Z");
  });
});
