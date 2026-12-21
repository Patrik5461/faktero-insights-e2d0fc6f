import { describe, expect, it } from "vitest";
import { najdiBlocek, najdiPrijatu, rovnakyDodavatel } from "./parovanie";

describe("prijatá z Doklada — je už vo Fakteri?", () => {
  // BÝVAJLEPŠIE: nahratá vo Fakteri s odpočtom zálohy, Doklado má sumu po odpočte.
  const tempusFakteri = {
    id: "f1",
    doklado_id: null,
    supplier_ico: "31712312",
    supplier_name: "Tempus - Car, s.r.o.",
    invoice_number: "40260037",
    type: "regular",
    amount_total: 74900,
    issue_date: "2026-10-15",
  };
  const tempusDoklado = { ...tempusFakteri, id: "nova", doklado_id: "JTZ8", amount_total: 59920 };

  it("iná suma (odpočet zálohy) — nezaložiť, na kontrolu", () => {
    const z = najdiPrijatu(tempusDoklado, [tempusFakteri]);
    expect(z?.ako).toBe("na_kontrolu");
    expect(z?.doklad.id).toBe("f1");
  });

  it("rozdiel 1 cent a iné písanie dodávateľa — ten istý doklad", () => {
    const alzaMail = {
      id: "m1",
      supplier_ico: "36562939",
      supplier_name: "Alza.sk s. r. o.",
      invoice_number: "5226203752",
      amount_total: 41.96,
      issue_date: "2026-11-05",
    };
    const z = najdiPrijatu({ ...alzaMail, id: "n", doklado_id: "Mx", amount_total: 41.95, supplier_name: "Alza.sk s.r.o." }, [alzaMail]);
    expect(z?.ako).toBe("na_kontrolu");
  });

  it("rovnaká suma — ten istý doklad (spárovať, nezakladať)", () => {
    const z = najdiPrijatu({ ...tempusDoklado, amount_total: 74900 }, [tempusFakteri]);
    expect(z?.ako).toBe("rovnaky");
  });

  it("IČO s predponou registra (HRB6089 = 6089) je ten istý dodávateľ", () => {
    expect(rovnakyDodavatel({ supplier_ico: "HRB6089" }, { supplier_ico: "6089" })).toBe(true);
    const mail = { id: "h1", supplier_ico: "HRB6089", supplier_name: "Hetzner Online GmbH", invoice_number: "088001382766", amount_total: 106.83, issue_date: "2026-11-30" };
    const z = najdiPrijatu({ ...mail, id: "n", doklado_id: "dI6", supplier_ico: "6089", issue_date: "2026-12-04" }, [mail]);
    expect(z?.ako).toBe("rovnaky");
  });

  it("rovnaké doklado_id — ten istý, aj keď sa vo Fakteri zmenilo číslo", () => {
    const z = najdiPrijatu({ ...tempusDoklado, invoice_number: "X" }, [{ ...tempusFakteri, doklado_id: "JTZ8" }]);
    expect(z?.ako).toBe("doklado_id");
  });

  it("zmazaná vo Fakteri sa nevracia — podľa doklado_id aj podľa čísla", () => {
    expect(
      najdiPrijatu(tempusDoklado, [{ ...tempusFakteri, doklado_id: "JTZ8", deleted_at: "2026-12-01" }])?.zmazany,
    ).toBe(true);
    expect(
      najdiPrijatu({ ...tempusDoklado, amount_total: 74900 }, [{ ...tempusFakteri, deleted_at: "2026-12-01" }])
        ?.zmazany,
    ).toBe(true);
  });

  it("živá kópia má prednosť pred zmazanou", () => {
    const z = najdiPrijatu({ ...tempusDoklado, amount_total: 74900 }, [
      { ...tempusFakteri, id: "zmaz", deleted_at: "2026-12-01" },
      tempusFakteri,
    ]);
    expect(z).toMatchObject({ ako: "rovnaky", zmazany: false, doklad: { id: "f1" } });
  });

  it("iný dodávateľ, iné číslo, dobropis či zálohová — nie je ten istý", () => {
    expect(najdiPrijatu({ ...tempusDoklado, supplier_ico: "99999999" }, [tempusFakteri])).toBeNull();
    expect(najdiPrijatu({ ...tempusDoklado, invoice_number: "40260038" }, [tempusFakteri])).toBeNull();
    expect(najdiPrijatu({ ...tempusDoklado, amount_total: -59920 }, [tempusFakteri])).toBeNull();
    expect(najdiPrijatu({ ...tempusDoklado, type: "proforma" }, [tempusFakteri])).toBeNull();
  });

  it("Alza opakuje čísla po rokoch — iná suma o 2 roky neskôr je nový doklad", () => {
    const stara = { id: "a1", supplier_ico: "36562939", invoice_number: "5224128837", amount_total: 19.18, issue_date: "2024-07-12" };
    expect(najdiPrijatu({ ...stara, id: "n", doklado_id: "Y", amount_total: 19.65, issue_date: "2026-06-12" }, [stara])).toBeNull();
  });

  it("iný doklad Doklada s tým istým číslom a inou sumou sa prenesie (Doklado ich má dva)", () => {
    const prvy = { id: "p1", doklado_id: "s1F", supplier_ico: "50024183", invoice_number: "2015001", amount_total: 1200, issue_date: "2022-11-30" };
    expect(najdiPrijatu({ ...prvy, id: "n", doklado_id: "Rro", amount_total: 1638, issue_date: "2022-12-31" }, [prvy])).toBeNull();
    // Rovnaká suma aj rok = Doklado má ten istý doklad dvakrát, prenesie sa raz.
    expect(najdiPrijatu({ ...prvy, id: "n", doklado_id: "FLf" }, [prvy])?.ako).toBe("rovnaky");
  });

  it("rovnaká suma o 2 roky neskôr (fixný nájom s opakovaným číslom) — nový doklad", () => {
    const najom = { id: "r1", supplier_ico: "11111111", invoice_number: "1", amount_total: 500, issue_date: "2024-01-31" };
    expect(najdiPrijatu({ ...najom, id: "n", doklado_id: "x", issue_date: "2026-01-31" }, [najom])).toBeNull();
    expect(najdiPrijatu({ ...najom, id: "n", doklado_id: "x", issue_date: "2025-01-31" }, [najom])?.ako).toBe("rovnaky");
  });

  it("iná mena pri tom istom čísle — na kontrolu, nie zhoda", () => {
    const z = najdiPrijatu({ ...tempusDoklado, amount_total: 74900, currency: "CZK" }, [{ ...tempusFakteri, currency: "EUR" }]);
    expect(z).toMatchObject({ ako: "na_kontrolu", dovod: "iná mena" });
  });

  it("zmazaná podobná s inou sumou ostáva na kontrolu (nepreskočí sa potichu)", () => {
    const z = najdiPrijatu(tempusDoklado, [{ ...tempusFakteri, deleted_at: "2026-12-01" }]);
    expect(z).toMatchObject({ ako: "na_kontrolu", zmazany: true });
  });

  it("„bez čísla“ nič nespája", () => {
    const a = { id: "b1", supplier_ico: "1", invoice_number: "bez čísla", amount_total: 10 };
    expect(najdiPrijatu({ ...a, id: "n", doklado_id: "x", amount_total: 12 }, [a])).toBeNull();
  });
});

describe("bloček z Doklada — je už vo Fakteri?", () => {
  // MaxiTicket: Shell nahratý vo Fakteri, číslo z fotky prečítané inak než v Doklade.
  const shellFakteri = {
    id: "s1",
    doklado_id: null,
    supplier_ico: "15890554",
    supplier_name: "Shell Czech Republic a.s.",
    document_number: "3430779",
    qr_raw: null,
    issue_date: "2026-12-16",
    total_amount: 2169.75,
  };

  it("rovnaký predajca, deň a suma, iné číslo — iný nákup, založí sa (dva parkovacie lístky)", () => {
    expect(najdiBlocek({ ...shellFakteri, id: "n", doklado_id: "Iww", document_number: "1347857" }, [shellFakteri])).toBeNull();
  });

  it("rovnaké číslo, predajca, deň a suma — ten istý", () => {
    expect(najdiBlocek({ ...shellFakteri, id: "n", doklado_id: "x" }, [shellFakteri])?.ako).toBe("rovnaky");
  });

  it("iné číslo, ale kód eKasy len na jednej strane — nezlučovať naslepo, na kontrolu", () => {
    expect(
      najdiBlocek({ ...shellFakteri, id: "n", doklado_id: "x", document_number: "1", qr_raw: "O-1" }, [shellFakteri])?.ako,
    ).toBe("na_kontrolu");
  });

  it("rovnaké číslo a deň, iná suma — na kontrolu", () => {
    const omv = { id: "o1", supplier_ico: "48038687", document_number: "2134/1/261215/176", issue_date: "2026-12-15", total_amount: 2545.1 };
    expect(najdiBlocek({ ...omv, id: "n", doklado_id: "Bs", total_amount: 115.42 }, [omv])?.ako).toBe("na_kontrolu");
  });

  it("rovnaký predajca, deň a suma bez čísla — naslepo nezlučovať, na kontrolu", () => {
    const b = { ...shellFakteri, document_number: null };
    expect(najdiBlocek({ ...b, id: "n", doklado_id: "x" }, [b])?.ako).toBe("na_kontrolu");
    expect(najdiBlocek({ ...shellFakteri, id: "n", doklado_id: "x", document_number: null }, [shellFakteri])?.ako).toBe("na_kontrolu");
  });

  it("rovnaký kód eKasy — ten istý aj pri inej sume; iný kód — iný nákup", () => {
    const b = { ...shellFakteri, qr_raw: "O-ABC" };
    expect(najdiBlocek({ ...b, id: "n", doklado_id: "x", qr_raw: "o-abc", total_amount: 1 }, [b])?.ako).toBe("na_kontrolu");
    expect(najdiBlocek({ ...b, id: "n", doklado_id: "x", qr_raw: "O-ABC" }, [b])?.ako).toBe("rovnaky");
    expect(najdiBlocek({ ...b, id: "n", doklado_id: "x", qr_raw: "O-XYZ" }, [b])).toBeNull();
  });

  it("bloček v koši sa nevracia", () => {
    const z = najdiBlocek({ ...shellFakteri, id: "n", doklado_id: "x" }, [{ ...shellFakteri, zmazany: true }]);
    expect(z?.zmazany).toBe(true);
    expect(najdiBlocek({ ...shellFakteri, id: "n", doklado_id: "D1" }, [{ ...shellFakteri, doklado_id: "D1", zmazany: true }])?.zmazany).toBe(true);
  });

  it("iný doklad Doklada — rovnaký len pri rovnakej sume a rovnakom čísle (ako doteraz)", () => {
    const d = { ...shellFakteri, doklado_id: "D1" };
    expect(najdiBlocek({ ...d, id: "n", doklado_id: "D2", document_number: "1347857" }, [d])).toBeNull();
    expect(najdiBlocek({ ...d, id: "n", doklado_id: "D2", total_amount: 5 }, [d])).toBeNull();
    expect(najdiBlocek({ ...d, id: "n", doklado_id: "D2" }, [d])?.ako).toBe("rovnaky");
    // Dva lístky MHD bez čísla v ten istý deň — dva nákupy.
    const mhd = { id: "t1", doklado_id: "D1", supplier_ico: "35949473", issue_date: "2026-07-28", total_amount: 1.09 };
    expect(najdiBlocek({ ...mhd, id: "n", doklado_id: "D2" }, [mhd])).toBeNull();
    expect(najdiBlocek({ ...mhd, id: "n", doklado_id: "D2", document_number: "rCFA77oc" }, [mhd])).toBeNull();
  });

  it("iný deň alebo predajca — nový bloček", () => {
    expect(najdiBlocek({ ...shellFakteri, id: "n", doklado_id: "x", issue_date: "2026-12-17" }, [shellFakteri])).toBeNull();
    expect(najdiBlocek({ ...shellFakteri, id: "n", doklado_id: "x", supplier_ico: "1" }, [shellFakteri])).toBeNull();
  });
});
