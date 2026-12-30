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

  it("hlášky neroztiahnu obal — políčko IČO vedľa ostane viditeľné (Tony 29. 12. 2026)", () => {
    const h = renderToStaticMarkup(
      <JazykProvider jazyk="sk">
        <IcoLookupButton ico="" onResult={() => {}} />
      </JazykProvider>,
    );
    expect(h).toMatch(/^<div class="[^"]*\bmax-w-\[60%\]/);
  });

  it("IČO s inou dĺžkou len upozorní, nič neblokuje", () => {
    const zle = renderToStaticMarkup(
      <JazykProvider jazyk="sk">
        <IcoLookupButton ico="355555555749" krajina="SK" onResult={() => {}} />
      </JazykProvider>,
    );
    expect(zle).toContain("Skontrolujte IČO");
    // Kratšie IČO počas písania neupozorňuje (až po opustení políčka).
    const pise = renderToStaticMarkup(
      <JazykProvider jazyk="sk">
        <IcoLookupButton ico="5737" krajina="SK" onResult={() => {}} />
      </JazykProvider>,
    );
    expect(pise).not.toContain("Skontrolujte IČO");
    const pismena = renderToStaticMarkup(
      <JazykProvider jazyk="sk">
        <IcoLookupButton ico="5737A" krajina="SK" onResult={() => {}} />
      </JazykProvider>,
    );
    expect(pismena).toContain("Skontrolujte IČO");
    const dobre = renderToStaticMarkup(
      <JazykProvider jazyk="sk">
        <IcoLookupButton ico="57376964" krajina="SK" onResult={() => {}} />
      </JazykProvider>,
    );
    expect(dobre).not.toContain("Skontrolujte IČO");
  });
});

import { readFileSync as citaj } from "node:fs";
import { join as spoj } from "node:path";
describe("políčko IČO je široké a vedľa tlačidla sa nestlačí (Tony 29.–30. 12. 2026)", () => {
  const koren = spoj(__dirname, "..", "..");
  it.each([
    "components/faktero/CreateCompanyDialog.tsx",
    "routes/_authenticated/onboarding.tsx",
    "routes/_authenticated/firma.tsx",
    "components/faktero/NewCustomerModal.tsx",
    "components/faktero/KontaktyStranka.tsx",
    "components/faktero/PrijataFakturaForm.tsx",
    "components/faktero/VeritelZmluvy.tsx",
  ])("%s", (f) => {
    const zdroj = citaj(spoj(koren, f), "utf8");
    const pred = zdroj.slice(0, zdroj.indexOf("<IcoLookupButton"));
    // Riadok s políčkom a tlačidlom: tlačidlo na úzkom displeji prejde pod políčko.
    const riadok = pred.slice(pred.lastIndexOf("<div"));
    expect(riadok).toMatch(/flex-wrap/);
    // Políčko najmenej 14 rem (na užšom stĺpci celá šírka, nikdy nepretečie).
    expect(riadok).toMatch(/min-w-\[min\(14rem,100%\)\]/);
    expect(riadok).not.toMatch(/min-w-\[7\.5rem\]/);
    // Pole IČO zaberá celý riadok mriežky, DIČ a IČ DPH sú pod ním.
    const obal = pred.slice(0, pred.lastIndexOf("<div"));
    expect(obal.slice(-500)).toMatch(/col-span-full/);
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

import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
describe("každé použitie IcoLookupButton posiela `aktualne`", () => {
  // Bez `aktualne` sa ponuka „Prevziať z registra“ neukáže a vyplnené polia sa
  // z registra už aktualizovať nedajú (veriteľ zmluvy, code-review 18. 12. 2026).
  const koren = join(__dirname, "..", "..");
  const subory = (readdirSync(koren, { recursive: true }) as string[])
    .filter((f) => f.endsWith(".tsx") && !f.endsWith(".test.tsx"))
    .map((f) => join(koren, f));
  it.each(subory.filter((f) => readFileSync(f, "utf8").includes("<IcoLookupButton")))("%s", (f) => {
    const zdroj = readFileSync(f, "utf8");
    const pouzitia = zdroj.split("<IcoLookupButton").slice(1).map((c) => c.slice(0, c.indexOf("/>")));
    for (const p of pouzitia) expect(p).toMatch(/\baktualne=\{/);
  });
});
