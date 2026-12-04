/*
  Odpoveď na prijatú eFaktúru (FAK-689) — čisté pravidlá a blokovanie
  zaúčtovania, exportu a príkazu na úhradu.
*/
import { describe, expect, it } from "vitest";
import {
  DOVOD_EFAKTURA_CAKA,
  DOVOD_EFAKTURA_ODMIETNUTA,
  KOD_ODPOVEDE,
  HINT_EFAKTURA_CAKA,
  HINT_EFAKTURA_ODMIETNUTA,
  HROMADNE_LEN_BLOKOVANE_EFAKTURY,
  HROMADNE_PRESKOCI_EFAKTURY,
  blokEfaktury,
  blokovaneEfakturou,
  dorucenieZOdpovede,
  hintBlokuEfaktury,
  popisPreskocenychEfaktur,
  dovodBlokuEfaktury,
  klucOdpovede,
  overDovod,
  prekazkaZmeny,
  schvalenieZOdpovede,
  schvaleniePriZaevidovani,
} from "./odpoved-efaktury";
import { smieSaZauctovat, potvrdNavrh } from "../auto-uctovanie.server";
import { prekazkaStavuDokladu } from "../pohoda-kontrola";
import { prekazkaUctovania } from "../uctovanie-agenda";
import { pripravPlatby } from "../hromadny-prikaz";

describe("dôvod odpovede", () => {
  it("pri odmietnutí je povinný (aspoň 5 znakov), najviac 500", () => {
    expect(() => overDovod("rejected", "")).toThrow(/dôvod odmietnutia/);
    expect(() => overDovod("rejected", "  zle ")).toThrow(/aspoň 5/);
    expect(overDovod("rejected", "  Nesprávna   suma ")).toBe("Nesprávna suma");
    expect(() => overDovod("rejected", "x".repeat(501))).toThrow(/najviac 500/);
    expect(overDovod("accepted", "")).toBeNull();
    expect(overDovod("paid", undefined)).toBeNull();
  });

  it("kódy UNCL4343 pre firemné API ePoštáka", () => {
    expect(KOD_ODPOVEDE).toEqual({ accepted: "AP", rejected: "RE", paid: "PD" });
  });

  it("Idempotency-Key je stabilný na doklad a stav", () => {
    expect(klucOdpovede("abc", "rejected")).toBe(klucOdpovede("abc", "rejected"));
    expect(klucOdpovede("abc", "rejected")).not.toBe(klucOdpovede("abc", "accepted"));
  });

  it("doručenie podľa dispatchStatus (200 sent, 202 failed_queued)", () => {
    expect(dorucenieZOdpovede({ dispatchStatus: "sent" })).toBe("sent");
    expect(dorucenieZOdpovede({ dispatchStatus: "failed_queued" })).toBe("queued");
    expect(dorucenieZOdpovede({ peppolMessageId: "m1" })).toBe("sent");
    expect(dorucenieZOdpovede({})).toBe("queued");
  });
});

describe("zmena odpovede", () => {
  it("po odoslanom konečnom stave Peppol inú zmenu nedovolí, ten istý stav je opakovanie", () => {
    expect(prekazkaZmeny(null, "rejected")).toBeNull();
    expect(prekazkaZmeny({ stav: "accepted", dorucenie: "sent" }, "accepted")).toBeNull();
    expect(prekazkaZmeny({ stav: "accepted", dorucenie: "sent" }, "paid")).toMatch(/nedovolí/);
    expect(prekazkaZmeny({ stav: "rejected", dorucenie: "queued" }, "accepted")).toMatch(/odmietnutie/);
    // Schválená len vo Fakteri alebo zlyhané odoslanie — dá sa ešte zmeniť.
    expect(prekazkaZmeny({ stav: "accepted", dorucenie: "neodoslane" }, "paid")).toBeNull();
    expect(prekazkaZmeny({ stav: "rejected", dorucenie: "failed" }, "accepted")).toBeNull();
  });

  it("príznak na faktúre po odpovedi", () => {
    expect(schvalenieZOdpovede("rejected", null)).toBe("odmietnuta");
    expect(schvalenieZOdpovede("accepted", "caka")).toBe("schvalena");
    expect(schvalenieZOdpovede("paid", "caka")).toBe("schvalena");
    expect(schvalenieZOdpovede("paid", null)).toBeUndefined();
  });

  it("príznak pri zaevidovaní: odpoveď má prednosť pred nastavením", () => {
    expect(schvaleniePriZaevidovani(null, false)).toBeNull();
    expect(schvaleniePriZaevidovani(null, true)).toBe("caka");
    expect(schvaleniePriZaevidovani({ stav: "rejected" }, false)).toBe("odmietnuta");
    expect(schvaleniePriZaevidovani({ stav: "accepted" }, true)).toBe("schvalena");
  });
});

describe("blokovanie zaúčtovania", () => {
  const prijata = {
    id: "p1",
    company_id: "f1",
    status: "received",
    type: "regular",
    invoice_number: "FA-1",
  };

  it("čakajúca a odmietnutá eFaktúra blokuje, schválená nie", () => {
    expect(blokEfaktury({ efaktura_schvalenie: "caka" })).toBe("caka");
    expect(blokEfaktury({ efaktura_schvalenie: "odmietnuta" })).toBe("odmietnuta");
    expect(blokEfaktury({ efaktura_schvalenie: "schvalena" })).toBeNull();
    expect(blokEfaktury(null)).toBeNull();
    expect(dovodBlokuEfaktury({ efaktura_schvalenie: "caka" })).toBe(DOVOD_EFAKTURA_CAKA);
    expect(dovodBlokuEfaktury({ efaktura_schvalenie: "odmietnuta" })).toBe(DOVOD_EFAKTURA_ODMIETNUTA);
  });

  it("automatické zaúčtovanie nezoberie čakajúcu ani odmietnutú", async () => {
    expect(await smieSaZauctovat("prijata", prijata)).toBe(true);
    expect(await smieSaZauctovat("prijata", { ...prijata, efaktura_schvalenie: "caka" })).toBe(false);
    expect(await smieSaZauctovat("prijata", { ...prijata, efaktura_schvalenie: "odmietnuta" })).toBe(false);
    expect(await smieSaZauctovat("prijata", { ...prijata, efaktura_schvalenie: "schvalena" })).toBe(true);
  });

  it("potvrdenie návrhu odmietnutú nezaúčtuje (nič sa nezapíše)", async () => {
    let zapisane = false;
    const sb = {
      from: () => {
        zapisane = true;
        throw new Error("nemalo sa zapisovať");
      },
    };
    const ok = await potvrdNavrh(
      sb,
      "prijata",
      { ...prijata, efaktura_schvalenie: "odmietnuta" },
      { predkontacia: "1Nk", blokatory: [] } as any,
      { automat: true },
    );
    expect(ok).toBe(false);
    expect(zapisane).toBe(false);
  });

  it("export do Pohody aj iných programov ju odmietne", () => {
    expect(
      prekazkaStavuDokladu({ _typPohody: "issued", document_number: "FA-1", _efakturaBlok: DOVOD_EFAKTURA_ODMIETNUTA }),
    ).toContain(DOVOD_EFAKTURA_ODMIETNUTA);
    expect(
      prekazkaUctovania(
        { cislo: "FA-1", agenda: "prijata", riadky: [], polozky: [], efakturaBlok: DOVOD_EFAKTURA_CAKA } as any,
        null,
      ),
    ).toContain(DOVOD_EFAKTURA_CAKA);
  });

  it("hromadný príkaz na úhradu vynechá odmietnutú aj čakajúcu", () => {
    const f = {
      id: "p1",
      invoice_number: "FA-1",
      supplier_name: "Dodávateľ",
      supplier_iban: "SK3112000000198742637541",
      amount_total: 100,
      currency: "EUR",
      status: "received",
      due_date: "2026-12-10",
      variable_symbol: "1",
    };
    const r = pripravPlatby([
      { ...f, efaktura_schvalenie: "odmietnuta" },
      { ...f, id: "p2", invoice_number: "FA-2", efaktura_schvalenie: "caka" },
      { ...f, id: "p3", invoice_number: "FA-3", efaktura_schvalenie: "schvalena" },
    ] as any);
    expect(r.platby.map((p) => p.id)).toEqual(["p3"]);
    expect(JSON.stringify(r.preskocene)).toMatch(/odmietnutá/);
    expect(JSON.stringify(r.preskocene)).toMatch(/čaká na schválenie/);
  });
});

describe("zakázané zaúčtovanie v rozhraní", () => {
  it("hint pri čakajúcej a odmietnutej eFaktúre, inak nič", () => {
    expect(hintBlokuEfaktury({ efaktura_schvalenie: "caka" })).toBe(HINT_EFAKTURA_CAKA);
    expect(hintBlokuEfaktury({ efaktura_schvalenie: "odmietnuta" })).toBe(HINT_EFAKTURA_ODMIETNUTA);
    expect(hintBlokuEfaktury({ efaktura_schvalenie: "schvalena" })).toBeNull();
    expect(hintBlokuEfaktury({ efaktura_schvalenie: null })).toBeNull();
    expect(hintBlokuEfaktury(undefined)).toBeNull();
    expect(HINT_EFAKTURA_CAKA).toBe("Najprv eFaktúru schváľte");
    expect(HINT_EFAKTURA_ODMIETNUTA).toBe("eFaktúra je odmietnutá dodávateľovi — čakajte na dobropis");
  });

  it("hromadne: blokované sa vynechajú, so všetkými blokovanými sa nedá nič", () => {
    const r = [
      { id: "a", efaktura_schvalenie: "caka" },
      { id: "b", efaktura_schvalenie: "odmietnuta" },
      { id: "c", efaktura_schvalenie: "schvalena" },
      { id: "d", efaktura_schvalenie: null },
    ];
    const v = blokovaneEfakturou(r);
    expect(v.blokovane.map((x) => x.id)).toEqual(["a", "b"]);
    expect(v.povolene.map((x) => x.id)).toEqual(["c", "d"]);
    expect([v.caka, v.odmietnuta]).toEqual([1, 1]);
    expect(popisPreskocenychEfaktur(v)).toEqual({ kluc: HROMADNE_PRESKOCI_EFAKTURY, n: 2, vsetky: false });
    expect(popisPreskocenychEfaktur(blokovaneEfakturou(r.slice(0, 2)))).toEqual({
      kluc: HROMADNE_LEN_BLOKOVANE_EFAKTURY,
      n: 2,
      vsetky: true,
    });
    expect(popisPreskocenychEfaktur(blokovaneEfakturou(r.slice(2)))).toBeNull();
  });
});
