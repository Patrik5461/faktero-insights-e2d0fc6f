import { describe, expect, it, vi } from "vitest";

/*
  Od 16. 12. 2026: firma bez predplatného ďalej zapisuje, ale automatická
  upomienka (odoslanie odberateľovi) neodíde — cron ju potichu preskočí
  a nič nezapíše ako zlyhané.
*/

const faktura = {
  id: "inv-1",
  company_id: "firma-bez",
  invoice_number: "2026001",
  due_date: "2026-01-01",
  created_at: "2025-12-01T00:00:00Z",
  customer_id: null,
};

const vlozene: string[] = [];

function dotaz(tabulka: string) {
  const data =
    tabulka === "invoices"
      ? [faktura]
      : tabulka === "companies"
        ? [{ id: "firma-bez", reminders_enabled: true, testovacia_pre: null }]
        : [];
  const q: any = new Proxy(
    {},
    {
      get(_t, k) {
        if (k === "then") return (res: any) => res({ data, error: null });
        if (k === "insert")
          return () => {
            vlozene.push(tabulka);
            return Promise.resolve({ error: null });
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
  jeOdoslaniePovolene: vi.fn(async () => false),
}));

import { runOverdueReminders } from "./reminders.server";

describe("cron upomienok bez predplatného", () => {
  it("firmu bez povoleného odosielania preskočí a nič neodošle", async () => {
    const r = await runOverdueReminders();
    expect(r.checked).toBe(1);
    expect(r.results).toEqual([
      { invoice_id: "inv-1", reminder_number: 0, ok: false, skipped: "plan_inactive" },
    ]);
    expect(vlozene).toEqual([]);
  });
});
