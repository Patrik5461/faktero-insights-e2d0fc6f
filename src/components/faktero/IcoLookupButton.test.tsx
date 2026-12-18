import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { JazykProvider } from "@/lib/i18n/useT";

vi.mock("@tanstack/react-start", () => ({ useServerFn: () => async () => ({}) }));
vi.mock("@/lib/faktero/company-lookup.functions", () => ({
  lookupCompanyByIcoFn: {},
  companyLookupConfiguredFn: {},
}));

const { IcoLookupButton } = await import("./IcoLookupButton");

describe("IcoLookupButton", () => {
  it("tlačidlo sa nezmenšuje a text sa nezalomí ani v češtine", () => {
    const h = renderToStaticMarkup(
      <JazykProvider jazyk="cs">
        <IcoLookupButton ico="" onResult={() => {}} />
      </JazykProvider>,
    );
    // Obal je položka flexu vedľa políčka IČO — bez shrink-0 sa stláčal.
    expect(h).toMatch(/^<div class="[^"]*\bshrink-0\b/);
    expect(h.match(/whitespace-nowrap/g)?.length).toBeGreaterThanOrEqual(2);
  });
});

import { rozdielyOdRegistra } from "./IcoLookupButton";
describe("register neprepíše zadané údaje (Tony 18. 12. 2026)", () => {
  const reg: any = { ico: "23952415", name: "CINZIA s.r.o.", dic: null, ic_dph: null, street: "Varšavská 715/36", city: "Praha", zip: "12000" };
  it("rozdiel len pri vyplnenom a inom poli", () => {
    const r = rozdielyOdRegistra({ name: "CINZIA s.r.o.", dic: "CZ23952415", street: "Iná 1", zip: "120 00" }, reg);
    expect(r.map((x) => x.popis)).toEqual(["Ulica"]);
  });
  it("bez aktuálnych hodnôt nič", () => {
    expect(rozdielyOdRegistra(undefined, reg)).toEqual([]);
  });
});
