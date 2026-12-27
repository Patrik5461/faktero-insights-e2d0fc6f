/*
  Odznak eFaktúry odberateľa — vykreslenie bez prehliadača.
*/
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-start", () => ({ useServerFn: () => async () => ({}) }));
vi.mock("@/lib/faktero/efaktura/efaktura-odberatela.functions", () => ({ overEfakturuOdberatelaFn: {} }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

const { EfakturaOdznak, EfakturaKartaOdberatela } = await import("./EfakturaOdberatela");
const { PrijemcaEfaktury } = await import("./PrijemcaEfaktury");

const sk = { id: "a", dic: "2121733614", country: "SK" };

describe("EfakturaOdznak", () => {
  it("áno s poskytovateľom a dátumom v bublinke", () => {
    const html = renderToString(
      <EfakturaOdznak
        odberatel={{
          ...sk,
          efaktura_stav: "ano",
          efaktura_poskytovatel: "Kaja Solutions s.r.o.",
          efaktura_overene_at: "2026-12-27T03:00:00Z",
        }}
      />,
    );
    expect(html).toContain('data-efaktura-odznak="ano"');
    expect(html).toContain("eFaktúra ✓");
    expect(html).toContain("Poskytovateľ: Kaja Solutions s.r.o.");
  });
  it("nie / neoverené pri SK", () => {
    expect(renderToString(<EfakturaOdznak odberatel={{ ...sk, efaktura_stav: "nie" }} />)).toContain(
      "bez eFaktúry",
    );
    expect(renderToString(<EfakturaOdznak odberatel={{ ...sk, efaktura_stav: null }} />)).toContain(
      "neoverené",
    );
  });
  it("pred migráciou, CZ bez áno a bez odberateľa nič", () => {
    expect(renderToString(<EfakturaOdznak odberatel={sk} />)).toBe("");
    expect(
      renderToString(
        <EfakturaOdznak odberatel={{ id: "b", country: "CZ", ic_dph: "CZ12345678", efaktura_stav: "nie" }} />,
      ),
    ).toBe("");
    expect(renderToString(<EfakturaOdznak odberatel={null} />)).toBe("");
  });
});

describe("EfakturaKartaOdberatela", () => {
  it("bez stĺpcov nič, so stĺpcami Peppol ID a ručné pole", () => {
    const props = { companyId: "c", odberatel: { ...sk, efaktura_stav: "ano" }, onZmena: () => {} };
    expect(renderToString(<EfakturaKartaOdberatela {...props} maStlpce={false} />)).toBe("");
    const html = renderToString(<EfakturaKartaOdberatela {...props} maStlpce />);
    expect(html).toContain("0245:2121733614");
    expect(html).toContain("Vlastné Peppol ID (nepovinné)");
  });
});

describe("PrijemcaEfaktury (okno odoslania)", () => {
  const hotovo = (stav: any) =>
    ({ druh: "hotovo", test: false, peppolId: "0245:1234567890", stav, poskytovatel: null }) as const;
  it("nie → upozornenie s potvrdením", () => {
    const html = renderToString(
      <PrijemcaEfaktury stav={hotovo("nie")} napriekTomu={false} onNapriekTomu={() => {}} />,
    );
    expect(html).toContain('data-prijemca="nie"');
    expect(html).toContain("nie je v sieti Peppol");
    expect(html).toContain('type="checkbox"');
  });
  it("testovací režim a zlyhanie nič; neznámy len poznámka", () => {
    expect(
      renderToString(
        <PrijemcaEfaktury stav={{ ...hotovo("nie"), test: true }} napriekTomu={false} onNapriekTomu={() => {}} />,
      ),
    ).toBe("");
    expect(
      renderToString(<PrijemcaEfaktury stav={{ druh: "zlyhalo" }} napriekTomu={false} onNapriekTomu={() => {}} />),
    ).toBe("");
    expect(
      renderToString(<PrijemcaEfaktury stav={hotovo("neznamy")} napriekTomu={false} onNapriekTomu={() => {}} />),
    ).toContain("overí sa ešte pri odoslaní");
  });
});
