import { describe, it, expect } from "vitest";
import {
  dotazNezauctovanych,
  poctyNezauctovanych,
  searchSOdznakom,
  filterOdznaku,
  orNezauctovanychUctovnikom,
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
    expect(DRUHY_NEZAUCTOVANYCH.map((d) => p[d])).toEqual(DRUHY_NEZAUCTOVANYCH.map(() => 0));
    expect(p.preUctovnika).toBe(false);
    const ok = await poctyNezauctovanych(zapisovac({ count: 7 }).supabase, "c1");
    expect(ok.prijate).toBe(7);
  });

  it("odkaz s odznakom otvorí filter Nezaúčtované, bez odznaku nie", () => {
    expect(searchSOdznakom({ type: "vydane" }, 4)).toEqual({ type: "vydane", f: { zauct: "nie" } });
    expect(searchSOdznakom(undefined, 2)).toEqual({ f: { zauct: "nie" } });
    expect(searchSOdznakom({ type: "vydane" }, 0)).toEqual({ type: "vydane" });
  });

  it("odkaz s odznakom vo firme s účtovníkom otvorí filter uctovnik", () => {
    expect(searchSOdznakom({ stav: "spracovane" }, 3, "uctovnik")).toEqual({
      stav: "spracovane",
      f: { zauct: "uctovnik" },
    });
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
    const nez = { vydane: 5, vydane_danove: 0, dobropisy: 2, prijate: 9, prijate_danove: 1, blocky: 8 };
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

  it("poctyPolozky: Doklady → Iné doklady ukazujú nespracované iné doklady", () => {
    const dokl = NAV.find((g) => g.key === "doklady")!;
    const ine = dokl.children.find((c) => c.label === "Iné doklady")!;
    expect(ine.to).toBe("/ostatne-doklady");
    expect(poctyPolozky(ine, { nespracovane: 3, blocky: 4, ostatne: 7 })).toBe(7);
    // Bez počtu (napr. starší server) odznak nie je; nespracované a bločky sa nemiešajú.
    expect(poctyPolozky(ine, { nespracovane: 3, blocky: 4 })).toBeUndefined();
    expect(poctyPolozky({ to: "/nespracovane" }, { nespracovane: 3, ostatne: 7 })).toBe(3);
    expect(poctyPolozky({ to: "/doklady" }, { blocky: 4, ostatne: 7 })).toBe(4);
  });

  it("poctyPolozky: vo firme s účtovníkom majú Prijaté bločky nezaúčtované účtovníkom", () => {
    const nez = { vydane: 5, vydane_danove: 0, dobropisy: 2, prijate: 9, prijate_danove: 1, blocky: 8, preUctovnika: true };
    const p = { nespracovane: 3, blocky: 4, efaktury: 6, nezauctovane: nez };
    const fakt = NAV.find((g) => g.key === "fakturacia")!;
    const bl = fakt.children.find((c) => c.label === "Prijaté bločky")!;
    expect(poctyPolozky(bl, p)).toBe(8);
    expect(filterOdznaku(bl.nezauctovane, nez)).toBe("uctovnik");
    expect(filterOdznaku(bl.nezauctovane, { preUctovnika: false })).toBeNull();
    expect(filterOdznaku("vydane", { preUctovnika: false })).toBe("nie");
    expect(filterOdznaku("vydane", nez)).toBe("uctovnik");
    expect(filterOdznaku(undefined, nez)).toBeNull();
    // Doklady → Bločky (bez `nezauctovane`) ostávajú pri nespracovaných.
    expect(poctyPolozky({ to: "/doklady" }, p)).toBe(4);
  });
});

describe("firma s účtovníkom — číslo kým účtovník sám nezaúčtuje", () => {
  const U1 = "abc7785f-5a4e-4bd6-ba07-bb9d2d62adee";
  const U2 = "82d13ea3-3385-4f7a-8d64-f20d712367cf";

  it("or-podmienka: nezaúčtované, automat (zauctoval null) aj iný človek", () => {
    expect(orNezauctovanychUctovnikom([U1, U2])).toBe(
      `zauctovane_at.is.null,zauctoval.is.null,zauctoval.not.in.(${U1},${U2})`,
    );
    // Bez účtovníkov = obyčajné nezaúčtované; nezmysel v id sa do dotazu nedostane.
    expect(orNezauctovanychUctovnikom([])).toBe("zauctovane_at.is.null");
    expect(orNezauctovanychUctovnikom(["x),id.not.is.null"])).toBe("zauctovane_at.is.null");
  });

  it("vydané: s účtovníkmi or-podmienka namiesto zauctovane_at is null", () => {
    const { supabase, volania } = zapisovac();
    dotazNezauctovanych(supabase, "c1", "vydane", [U1]);
    expect(volania).toEqual([
      ["from", "invoices"],
      ["select", "id", { count: "exact", head: true }],
      ["eq", "company_id", "c1"],
      ["in", "type", ["regular"]],
      ["is", "deleted_at", null],
      ["or", `zauctovane_at.is.null,zauctoval.is.null,zauctoval.not.in.(${U1})`],
      ["is", "exported_at", null],
      ["not", "status", "in", "(draft,cancelled)"],
    ]);
  });

  it("prijaté a bločky: neodovzdané, bločky zo záložky Spracované", () => {
    const a = zapisovac();
    dotazNezauctovanych(a.supabase, "c1", "prijate", [U1]);
    expect(a.volania).toContainEqual(["or", `zauctovane_at.is.null,zauctoval.is.null,zauctoval.not.in.(${U1})`]);
    expect(a.volania).toContainEqual(["is", "exported_at", null]);
    expect(a.volania).not.toContainEqual(["is", "zauctovane_at", null]);
    const b = zapisovac();
    dotazNezauctovanych(b.supabase, "c1", "blocky", [U1]);
    expect(b.volania).toEqual([
      ["from", "expense_documents"],
      ["select", "id", { count: "exact", head: true }],
      ["eq", "company_id", "c1"],
      ["in", "status", ["processed", "exported"]],
      ["or", `zauctovane_at.is.null,zauctoval.is.null,zauctoval.not.in.(${U1})`],
      ["is", "exported_at", null],
    ]);
  });

  it("poctyNezauctovanych: účtovníci z company_users tej firmy, bločky len s účtovníkom", async () => {
    const tabulky: string[] = [];
    const ors: string[] = [];
    const mk = (t: string): any => {
      const q: any = new Proxy(
        {},
        {
          get(_x, k) {
            if (k === "then")
              return (res: (v: unknown) => void) =>
                res(t === "company_users" ? { data: [{ user_id: U2 }, { user_id: U1 }, { user_id: U1 }] } : { count: 2 });
            return (...a: unknown[]) => {
              if (k === "or") ors.push(String(a[0]));
              if (k === "eq" && t === "company_users" && a[0] === "role") expect(a[1]).toBe("accountant");
              if (k === "eq" && t === "company_users" && a[0] === "company_id") expect(a[1]).toBe("c1");
              return q;
            };
          },
        },
      );
      return q;
    };
    const supabase = { from: (t: string) => (tabulky.push(t), mk(t)) };
    const p = await poctyNezauctovanych(supabase, "c1");
    expect(p.preUctovnika).toBe(true);
    expect(p.blocky).toBe(2);
    expect(p.vydane).toBe(2);
    expect(tabulky).toContain("expense_documents");
    // Zoradené a bez duplicít.
    expect(ors.length).toBe(6);
    for (const o of ors)
      expect(o).toBe(`zauctovane_at.is.null,zauctoval.is.null,zauctoval.not.in.(${[U1, U2].sort().join(",")})`);
  });

  it("firma bez účtovníka: dotazy ako doteraz, bločky sa nerátajú", async () => {
    const tabulky: string[] = [];
    const volania: unknown[][] = [];
    const mk = (t: string): any => {
      const q: any = new Proxy(
        {},
        {
          get(_x, k) {
            if (k === "then") return (res: (v: unknown) => void) => res(t === "company_users" ? { data: [] } : { count: 1 });
            return (...a: unknown[]) => (volania.push([k, ...a]), q);
          },
        },
      );
      return q;
    };
    const p = await poctyNezauctovanych({ from: (t: string) => (tabulky.push(t), mk(t)) }, "c1");
    expect(p.preUctovnika).toBe(false);
    expect(p.blocky).toBe(0);
    expect(tabulky).not.toContain("expense_documents");
    expect(volania.some((v) => v[0] === "or")).toBe(false);
  });
});

import { popisOdznakuKluc } from "./nezauctovane-menu";
describe("popis čísla v lište", () => {
  it("vo firme s účtovníkom „Nové pre účtovníka“, inak „Nezaúčtované“", () => {
    expect(popisOdznakuKluc("uctovnik")).toBe("Nové pre účtovníka: {n}");
    expect(popisOdznakuKluc("nie")).toBe("Nezaúčtované: {n}");
  });
});
