/*
  Okno odpovede na prijatú eFaktúru (FAK-689) — vykreslenie bez prehliadača:
  odmietnutie má rýchle voľby, povinný dôvod a upozornenie o Peppole.
*/
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-start", () => ({ useServerFn: () => async () => ({}) }));
vi.mock("@/lib/faktero/efaktura/efaktura.functions", () => ({ odpovedzNaEfakturuFn: {} }));

const { OknoOdpovede, StitokSchvaleniaEfaktury } = await import("./OdpovedEfaktury");

describe("OknoOdpovede", () => {
  it("odmietnutie: rýchle voľby, povinný dôvod, upozornenie a vypnuté tlačidlo bez dôvodu", () => {
    const html = renderToString(
      <OknoOdpovede stav="rejected" pracujem={false} onZrus={() => {}} onPotvrd={() => {}} />,
    );
    expect(html).toContain('role="dialog"');
    for (const d of ["Tovar/služba nebola objednaná", "Nesprávna suma", "Nesprávne údaje odberateľa", "Duplicitná faktúra", "Iný dôvod"])
      expect(html).toContain(d);
    expect(html).toContain("cez sieť Peppol aj s dôvodom");
    expect(html).toMatch(/<button[^>]*disabled[^>]*>(?:<!-- -->)?Odmietnuť a poslať dodávateľovi/);
  });

  it("schválenie ponúka odoslanie potvrdenia cez Peppol", () => {
    const html = renderToString(
      <OknoOdpovede stav="accepted" pracujem={false} onZrus={() => {}} onPotvrd={() => {}} />,
    );
    expect(html).toContain("Poslať dodávateľovi potvrdenie cez sieť Peppol");
  });

  it("štítky v zozname", () => {
    expect(renderToString(<StitokSchvaleniaEfaktury schvalenie="odmietnuta" />)).toContain("Odmietnutá");
    expect(renderToString(<StitokSchvaleniaEfaktury schvalenie="caka" />)).toContain("Čaká na schválenie");
    expect(renderToString(<StitokSchvaleniaEfaktury schvalenie="schvalena" />)).toBe("");
  });
});
