/*
  Odznak nezaúčtovaných v menu (Patrik 31. 12. 2026, sťažnosť Tonyho): názov
  položky otvára celý zoznam bez filtra, filter Nezaúčtované dá len klik na
  číslo — samostatný odkaz s bublinou „Zobraziť nezaúčtované“.
*/
import type { ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-router", async (povodny) => {
  const m = await povodny<typeof import("@tanstack/react-router")>();
  return {
    ...m,
    Link: ({ to, search, children, title }: { to?: string; search?: unknown; children?: ReactNode; title?: string }) => (
      <a href={`${to}#${encodeURIComponent(JSON.stringify(search ?? {}))}`} title={title}>
        {children}
      </a>
    ),
  };
});

import { SekcieNavigacie, type SekciaPanela } from "./BocnyPanel";

const vykresli = (polozky: SekciaPanela["polozky"]) =>
  renderToString(
    <SekcieNavigacie
      sekcie={[{ key: "fakturacia", label: "Fakturácia", icon: (() => null) as any, cesta: "/faktury", polozky }]}
      aktivnaSekcia="fakturacia"
      aktivnaPolozka={null}
      otvorene={new Set(["fakturacia"])}
      onPrepni={() => {}}
    />,
  );

const odkazy = (html: string) => [...html.matchAll(/<a href="([^"]*)"(?: title="([^"]*)")?/g)].map((m) => [decodeURIComponent(m[1]), m[2]]);

describe("odznak nezaúčtovaných v menu", () => {
  it("názov ide bez filtra, číslo s filtrom Nezaúčtované", () => {
    const html = vykresli([{ to: "/prijate-faktury", label: "Prijaté faktúry", pocet: 5, nezauctovane: "nie" }]);
    expect(odkazy(html)).toEqual([
      ["/prijate-faktury#{}", undefined],
      ['/prijate-faktury#{"f":{"zauct":"nie"}}', "Zobraziť nezaúčtované"],
    ]);
  });

  it("parametre záložky ostávajú v oboch odkazoch; firma s účtovníkom", () => {
    const html = vykresli([
      { to: "/faktury", search: { type: "credit" }, label: "Dobropisy", pocet: 2, nezauctovane: "uctovnik" },
    ]);
    expect(odkazy(html)).toEqual([
      ['/faktury#{"type":"credit"}', undefined],
      ['/faktury#{"type":"credit","f":{"zauct":"uctovnik"}}', "Zobraziť nové pre účtovníka"],
    ]);
  });

  it("bez počtu alebo s obyčajným počtom jediný odkaz bez filtra", () => {
    expect(odkazy(vykresli([{ to: "/faktury", label: "Vydané", pocet: 0, nezauctovane: "nie" }]))).toEqual([
      ["/faktury#{}", undefined],
    ]);
    expect(odkazy(vykresli([{ to: "/nespracovane", label: "Nespracované", pocet: 3, nezauctovane: null }]))).toEqual([
      ["/nespracovane#{}", undefined],
    ]);
  });
});
