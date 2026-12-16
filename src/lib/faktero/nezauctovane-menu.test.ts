import { describe, it, expect } from "vitest";
import {
  dotazNezauctovanych,
  poctyNezauctovanych,
  searchSOdznakom,
  DRUHY_NEZAUCTOVANYCH,
} from "./nezauctovane-menu";
import { NAV, aktivnaVListe, poctyPolozky } from "@/components/faktero/nav";

/** Zapisovač volaní — namiesto Supabase, aby bolo vidno presný dotaz. */
function zapisovac(vysledok: { count?: number | null; error?: unknown } = { count: 3 }) {
  const volania: unknown[][] = [];
  const q: any = new Proxy(
    {},
    {
      get(_t, k) {
        if (k === "then") return (res: (v: unknown) => void) => res(vysledok);
        return (...a: unknown[]) => {
          volania.push([k, ...a]);
          return q;
        };
      },
    },
  );
  return { supabase: { from: (t: string) => (volania.push(["from", t]), q) }, volania };
}

describe("počty nezaúčtovaných pri záložkách Fakturácie", () => {
  it("vydané faktúry: ako filter Nezaúčtované v zozname (bez konceptov, storien a zmazaných)", () => {
    const { supabase, volania } = zapisovac();
    dotazNezauctovanych(supabase, "c1", "vydane");
    expect(volania).toEqual([
      ["from", "invoices"],
      ["select", "id", { count: "exact", head: true }],
      ["eq", "company_id", "c1"],
      ["in", "type", ["regular"]],
      ["is", "deleted_at", null],
      ["is", "zauctovane_at", null],
      ["is", "exported_at", null],
      ["not", "status", "in", "(draft,cancelled)"],
    ]);
  });

  it("dobropisy berú dobropis aj ťarchopis, daňové doklady advance_payment", () => {
    const a = zapisovac();
    dotazNezauctovanych(a.supabase, "c1", "dobropisy");
    expect(a.volania).toContainEqual(["in", "type", ["credit_note", "debit_note"]]);
    const b = zapisovac();
    dotazNezauctovanych(b.supabase, "c1", "vydane_danove");
    expect(b.volania).toContainEqual(["in", "type", ["advance_payment"]]);
  });

  it("prijaté: typ záložky, nezmazané, nezaúčtované (status filter zoznamu nevylučuje)", () => {
    const a = zapisovac();
    dotazNezauctovanych(a.supabase, "c1", "prijate");
    expect(a.volania).toEqual([
      ["from", "purchase_invoices"],
      ["select", "id", { count: "exact", head: true }],
      ["eq", "company_id", "c1"],
      ["eq", "type", "regular"],
      ["is", "deleted_at", null],
      ["is", "zauctovane_at", null],
      ["is", "exported_at", null],
    ]);
    const b = zapisovac();
    dotazNezauctovanych(b.supabase, "c1", "prijate_danove");
    expect(b.volania).toContainEqual(["eq", "type", "advance_payment"]);
  });

  it("chyba dotazu dá 0, nie pád menu", async () => {
    const { supabase } = zapisovac({ error: { message: "x" } });
    const p = await poctyNezauctovanych(supabase, "c1");
    expect(Object.values(p)).toEqual(DRUHY_NEZAUCTOVANYCH.map(() => 0));
    const ok = await poctyNezauctovanych(zapisovac({ count: 7 }).supabase, "c1");
    expect(ok.prijate).toBe(7);
  });

  it("odkaz s odznakom otvorí filter Nezaúčtované, bez odznaku nie", () => {
    expect(searchSOdznakom({ type: "vydane" }, 4)).toEqual({ type: "vydane", f: { zauct: "nie" } });
    expect(searchSOdznakom(undefined, 2)).toEqual({ f: { zauct: "nie" } });
    expect(searchSOdznakom({ type: "vydane" }, 0)).toEqual({ type: "vydane" });
  });

  it("každá záložka s odznakom má iný druh a zálohové odznak nemajú", () => {
    const fakt = NAV.find((g) => g.key === "fakturacia")!;
    const s = fakt.children.filter((c) => c.nezauctovane);
    expect(s.map((c) => c.nezauctovane).sort()).toEqual([...DRUHY_NEZAUCTOVANYCH].sort());
    expect(fakt.children.filter((c) => /zálohov/i.test(c.label) && c.nezauctovane)).toEqual([]);
  });

  it("filter v adrese nezmení, ktorá záložka svieti", () => {
    const fakt = NAV.find((g) => g.key === "fakturacia")!;
    for (const c of fakt.children.filter((x) => x.nezauctovane)) {
      const r = aktivnaVListe(NAV, c.to, searchSOdznakom(c.search, 1)!);
      expect(r.polozka, c.label).toBe(c.to + c.label);
    }
  });

  it("poctyPolozky: nezaúčtované podľa druhu, ostatné odznaky ako doteraz", () => {
    const nez = { vydane: 5, vydane_danove: 0, dobropisy: 2, prijate: 9, prijate_danove: 1 };
    const p = { nespracovane: 3, blocky: 4, efaktury: 6, nezauctovane: nez };
    const fakt = NAV.find((g) => g.key === "fakturacia")!;
    const podla = (label: string) => poctyPolozky(fakt.children.find((c) => c.label === label)!, p);
    expect(podla("Vydané faktúry")).toBe(5);
    expect(podla("Prijaté faktúry")).toBe(9);
    expect(podla("Vydané daňové doklady")).toBeUndefined();
    expect(podla("Dobropisy")).toBe(2);
    expect(podla("Prijaté bločky")).toBe(4);
    expect(podla("Vydané zálohové faktúry")).toBeUndefined();
    expect(poctyPolozky({ to: "/nespracovane" }, p)).toBe(3);
    expect(poctyPolozky({ to: "/efaktura/prijate" }, p)).toBe(6);
  });
});
