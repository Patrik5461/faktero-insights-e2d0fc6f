import { beforeEach, describe, expect, it, vi } from "vitest";
import { HLASKA_UHRADENA, prekazkaUpomienky } from "./upomienky-poradie";

/*
  Faktúra pokrytá úhradami (`payments`) a zálohou nedlhuje nič — upomienka
  by pýtala „0,00 €“. Ručná sa odmietne hláškou, cron ju preskočí a nič
  nezapíše (ani zlyhanú upomienku).
*/

const faktura = {
  id: "inv-1",
  company_id: "firma-1",
  invoice_number: "2026001",
  due_date: "2026-01-01",
  created_at: "2025-12-01T00:00:00Z",
  customer_id: null,
  total: 100,
  advance_amount: 40,
};

let uhrady: { amount: number }[] = [];
const vlozene: string[] = [];
const odoslane: unknown[] = [];

function dotaz(tabulka: string) {
  let jeden = false;
  const zoznam = () =>
    tabulka === "invoices"
      ? [faktura]
      : tabulka === "companies"
        ? [{ id: "firma-1", reminders_enabled: true, testovacia_pre: null }]
        : tabulka === "payments"
          ? uhrady
          : [];
  const q: any = new Proxy(
    {},
    {
      get(_t, k) {
        if (k === "then")
          return (res: any) => res({ data: jeden ? zoznam()[0] ?? null : zoznam(), error: null });
        if (k === "insert")
          return () => {
            vlozene.push(tabulka);
            return Promise.resolve({ error: null });
          };
        if (k === "maybeSingle" || k === "single")
          return () => {
            jeden = true;
            return q;
          };
        return () => q;
      },
    },
  );
  return q;
}

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { from: (t: string) => dotaz(t) },
}));
vi.mock("./active-check.server", () => ({
  jeOdoslaniePovolene: vi.fn(async () => true),
}));
vi.mock("./odoslanie-mailu.server", () => ({
  posliMailFirmy: vi.fn(async (...a: unknown[]) => {
    odoslane.push(a);
    return { id: "msg-1" };
  }),
}));

import { runOverdueReminders, sendReminder } from "./reminders.server";

beforeEach(() => {
  uhrady = [];
  vlozene.length = 0;
  odoslane.length = 0;
  process.env.RESEND_API_KEY = "test";
});

describe("prekazkaUpomienky", () => {
  it("zostatok po zálohe a úhradách ≤ 0 = upomienka sa neposiela", () => {
    expect(prekazkaUpomienky({ total: 100, advance_amount: 40 }, 60)).toBe(HLASKA_UHRADENA);
    expect(prekazkaUpomienky({ total: 100, advance_amount: 100 }, 0)).toBe(HLASKA_UHRADENA);
    expect(prekazkaUpomienky({ total: 100 }, 120)).toBe(HLASKA_UHRADENA);
    expect(prekazkaUpomienky({ total: 100, advance_amount: 40 }, 59.99)).toBeNull();
    expect(prekazkaUpomienky({ total: 100 }, 0)).toBeNull();
  });
});

describe("upomienka faktúry pokrytej úhradami", () => {
  it("ručná upomienka skončí zrozumiteľnou hláškou a nič neodíde ani sa nezapíše", async () => {
    uhrady = [{ amount: 60 }];
    await expect(
      sendReminder({
        company_id: "firma-1",
        invoice_id: "inv-1",
        reminderNumber: 1,
        recipient_email: "a@b.sk",
      }),
    ).rejects.toThrow("Faktúra je uhradená — upomienka sa neposiela.");
    expect(odoslane).toEqual([]);
    expect(vlozene).toEqual([]);
  });

  it("cron ju preskočí ako uhradenú, nie ako zlyhanú", async () => {
    uhrady = [{ amount: 30 }, { amount: 30 }];
    const r = await runOverdueReminders();
    expect(r.results).toEqual([
      { invoice_id: "inv-1", reminder_number: 1, ok: false, skipped: "paid_by_payments" },
    ]);
    expect(odoslane).toEqual([]);
    expect(vlozene).toEqual([]);
  });
});
