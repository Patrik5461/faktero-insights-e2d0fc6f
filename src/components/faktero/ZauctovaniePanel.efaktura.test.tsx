/*
  Prijatá eFaktúra, ktorá čaká na schválenie alebo je odmietnutá dodávateľovi:
  Zaúčtovať aj Stiahnuť XML pre Pohodu sú zakázané už v rozhraní, s vysvetlením
  (server ich odmietne aj tak — `smieSaZauctovat`, `prekazkaStavuDokladu`).
*/
import { renderToStaticMarkup } from "react-dom/server";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to }: { children: ReactNode; to: string }) => <a href={to}>{children}</a>,
  useNavigate: () => () => {},
}));
vi.mock("@tanstack/react-start", async (povodny) => ({
  ...(await povodny<typeof import("@tanstack/react-start")>()),
  useServerFn: () => () => new Promise(() => {}),
}));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { auth: {} } }));

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ZauctovaniePanel } from "./ZauctovaniePanel";
import { JazykProvider } from "@/lib/i18n/useT";

const html = (prvok: ReactNode) =>
  renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <JazykProvider jazyk="sk">{prvok}</JazykProvider>
    </QueryClientProvider>,
  );

const row = (o: Record<string, unknown>) => ({
  id: "p1",
  company_id: "f1",
  type: "regular",
  status: "received",
  invoice_number: "FA-1",
  supplier_name: "Dodávateľ",
  pohoda_predkontacia: "1Nk",
  pohoda_clenenie_dph: "PD",
  ...o,
});

/** Tlačidlá s textom (HTML `<button …>…text…</button>`). */
const tlacidlo = (h: string, text: string) =>
  [...h.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)].find((m) => m[2].includes(text))?.[1] ?? null;

describe("ZauctovaniePanel — blokovaná eFaktúra", () => {
  it.each([
    ["caka", "Najprv eFaktúru schváľte"],
    ["odmietnuta", "eFaktúra je odmietnutá dodávateľovi — čakajte na dobropis"],
  ])("%s: Zaúčtovať aj XML pre Pohodu sú zakázané s vysvetlením", (stav, hint) => {
    const h = html(<ZauctovaniePanel row={row({ efaktura_schvalenie: stav })} onZmena={() => {}} />);
    const z = tlacidlo(h, "Zaúčtovať");
    expect(z).not.toBeNull();
    expect(z).toContain(`disabled=""`);
    expect(z).toContain(`title="${hint}"`);
    const xml = tlacidlo(h, "Stiahnuť XML pre Pohodu");
    expect(xml).toContain(`disabled=""`);
    expect(h).toContain(`data-blok-efaktury="${stav}"`);
    expect(h).toContain(hint);
  });

  it("schválená (alebo bez eFaktúry) sa zaúčtovať dá", () => {
    for (const stav of ["schvalena", null]) {
      const h = html(<ZauctovaniePanel row={row({ efaktura_schvalenie: stav })} onZmena={() => {}} />);
      const z = tlacidlo(h, "Zaúčtovať");
      expect(z).not.toBeNull();
      expect(z).not.toContain(`disabled=""`);
      expect(h).not.toContain("data-blok-efaktury");
    }
  });
});
