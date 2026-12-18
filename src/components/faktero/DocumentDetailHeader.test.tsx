import { renderToStaticMarkup } from "react-dom/server";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { BookCheck, Download, Pencil } from "lucide-react";

/*
  Ponuka „…“ je v Radixe v portáli a pri statickom vykreslení by sa neukázala —
  na test stačí, že položka a skupina sú obyčajné prvky.
*/
vi.mock("@/components/ui/dropdown-menu", () => {
  const Prvok = ({ children }: { children?: ReactNode }) => <div>{children}</div>;
  return {
    DropdownMenu: Prvok,
    DropdownMenuContent: Prvok,
    DropdownMenuGroup: Prvok,
    DropdownMenuLabel: ({ children }: { children?: ReactNode }) => <b>{children}</b>,
    DropdownMenuSeparator: () => <hr />,
    DropdownMenuTrigger: Prvok,
    DropdownMenuItem: ({ children, disabled, title }: { children?: ReactNode; disabled?: boolean; title?: string }) => (
      <div role="menuitem" aria-disabled={disabled ? "true" : undefined} title={title}>
        {children}
      </div>
    ),
  };
});

import {
  MenuAkcia,
  MenuAkciaNavyse,
  MenuSkupina,
  SekundarnaAkcia,
  SekundarnaAkciaNavyse,
  SirokaHlavickaProvider,
  type AkciaNavyse,
} from "./DocumentDetailHeader";
import { TooltipProvider } from "@/components/ui/tooltip";

const html = (siroka: boolean, prvok: ReactNode) =>
  renderToStaticMarkup(
    <SirokaHlavickaProvider value={siroka}>
      <TooltipProvider>{prvok}</TooltipProvider>
    </SirokaHlavickaProvider>,
  );

const opravit: AkciaNavyse = { ikona: Pencil, label: "Opraviť faktúru", onClick: () => {} };
const zauctovat: AkciaNavyse = {
  ikona: BookCheck,
  label: "Zaúčtovať",
  onClick: () => {},
  disabled: true,
  title: "eFaktúra čaká na schválenie",
};

/** Hlavička aj ponuka z toho istého opisu akcie — tak, ako to robia stránky. */
const hlavickaAPonuka = (siroka: boolean, akcie: (AkciaNavyse | null)[]) => {
  const tlacidla = html(
    siroka,
    <>
      {akcie.map((a, i) => (a ? <SekundarnaAkciaNavyse key={i} akcia={a} /> : null))}
    </>,
  );
  const ponuka = html(
    siroka,
    <MenuSkupina label="Úpravy a zaúčtovanie">
      {akcie.map((a, i) => (
        <MenuAkciaNavyse key={i} akcia={a} />
      ))}
    </MenuSkupina>,
  );
  return { tlacidla, ponuka };
};

describe("Akcie navyše (Opraviť, Zaúčtovať) — tlačidlo alebo položka „…“, nikdy oboje", () => {
  it("široká hlavička: tlačidlá vonku, v ponuke nič (ani prázdna skupina)", () => {
    const { tlacidla, ponuka } = hlavickaAPonuka(true, [opravit, zauctovat]);
    expect(tlacidla.match(/data-akcia-navyse="vonku"/g)?.length).toBe(2);
    expect(tlacidla).not.toContain("meranie");
    expect(tlacidla).toContain('aria-label="Opraviť faktúru"');
    expect(tlacidla).toContain('aria-label="Zaúčtovať"');
    expect(ponuka).not.toContain("Opraviť faktúru");
    expect(ponuka).not.toContain("Zaúčtovať");
    expect(ponuka).not.toContain("Úpravy a zaúčtovanie");
  });

  it("úzka hlavička: tlačidlá sú len neviditeľné na meranie, akcie sú v ponuke", () => {
    const { tlacidla, ponuka } = hlavickaAPonuka(false, [opravit, zauctovat]);
    expect(tlacidla).not.toContain('data-akcia-navyse="vonku"');
    expect(tlacidla.match(/data-akcia-navyse="meranie" aria-hidden="true" inert=""/g)?.length).toBe(2);
    expect(tlacidla).toContain("invisible absolute");
    expect(ponuka).toContain("Úpravy a zaúčtovanie");
    expect(ponuka).toContain("Opraviť faktúru");
    expect(ponuka).toContain("Zaúčtovať");
  });

  it("rovnaká podmienka: akcia, ktorá sa nemá zobraziť (null), nie je ani vonku, ani v ponuke", () => {
    for (const siroka of [true, false]) {
      const { tlacidla, ponuka } = hlavickaAPonuka(siroka, [null, zauctovat]);
      expect(tlacidla).not.toContain("Opraviť faktúru");
      expect(ponuka).not.toContain("Opraviť faktúru");
    }
    // Bez jedinej akcie sa skupina v ponuke nevykreslí ani v úzkej hlavičke.
    expect(hlavickaAPonuka(false, [null, null]).ponuka).toBe("");
  });

  it("vypnutá akcia je vypnutá na oboch miestach a s tým istým vysvetlením", () => {
    const siroka = hlavickaAPonuka(true, [zauctovat]).tlacidla;
    expect(siroka).toMatch(/<button[^>]*disabled=""[^>]*aria-label="Zaúčtovať"/);
    const uzka = hlavickaAPonuka(false, [zauctovat]).ponuka;
    expect(uzka).toContain('aria-disabled="true" title="eFaktúra čaká na schválenie"');
  });

  it("v skupine s inými položkami ostanú ostatné položky aj v širokej hlavičke", () => {
    const ponuka = html(
      true,
      <MenuSkupina label="Úpravy a zaúčtovanie">
        <MenuAkciaNavyse akcia={opravit} />
        <MenuAkcia>Označiť ako uhradenú</MenuAkcia>
      </MenuSkupina>,
    );
    expect(ponuka).toContain("Úpravy a zaúčtovanie");
    expect(ponuka).toContain("Označiť ako uhradenú");
    expect(ponuka).not.toContain("Opraviť faktúru");
  });
});

describe("SekundarnaAkcia s voľbou (Stiahnuť PDF ▾)", () => {
  it("hlavná časť a šípka sú dve tlačidlá; šípka má vlastný popis", () => {
    const h = html(
      false,
      <SekundarnaAkcia
        ikona={Download}
        label="Stiahnuť PDF"
        onClick={() => {}}
        volba={{ label: "PDF v inom vzore…", onClick: () => {} }}
      />,
    );
    expect(h).toContain("data-akcia-s-volbou");
    expect(h).toContain('aria-label="Stiahnuť PDF"');
    expect(h).toContain('aria-label="PDF v inom vzore…"');
  });

  it("bez voľby je to jedno tlačidlo ako doteraz", () => {
    const h = html(false, <SekundarnaAkcia ikona={Download} label="Stiahnuť PDF" onClick={() => {}} />);
    expect(h).not.toContain("data-akcia-s-volbou");
    expect(h.match(/<button/g)?.length).toBe(1);
  });
});

describe("Akcia navyše len ako ikona (vydaná faktúra)", () => {
  it("v hlavičke bez textu, s aria-label; v ponuke s textom", () => {
    const ikona: AkciaNavyse = { ...opravit, lenIkona: true };
    const vonku = html(true, <SekundarnaAkciaNavyse akcia={ikona} />);
    expect(vonku).toContain('aria-label="Opraviť faktúru"');
    expect(vonku).not.toContain(">Opraviť faktúru<");
    expect(vonku).not.toContain("@4xl:w-auto");
    const ponuka = html(false, <MenuAkciaNavyse akcia={ikona} />);
    expect(ponuka).toContain("Opraviť faktúru");
  });
});
