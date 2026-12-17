import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import {
  doplnCenyZCennika,
  druhSuboru,
  navrhNaUlozenie,
  navrhniMapovanieVzoru,
  normalizujAiObjednavku,
  polozkyZTabulky,
  riadkyZCsv,
  sablonaVzoru,
  sadzbaRiadku,
  sparujOdberatela,
  sparujPolozky,
  vzorDoCsv,
  type ProduktKatalogu,
} from "./objednavka-import";
import { citajTabulku } from "./cennik-import";

const PRODUKTY: ProduktKatalogu[] = [
  { id: "p1", name: "Skrutka M8", code: "A-1001", unit: "ks", unit_price: 0.4, vat_rate: 23 },
  { id: "p2", name: "Matica M8", code: "A-1002", unit: "ks", unit_price: 0.1, vat_rate: 23 },
  { id: "p3", name: "Podložka", code: null, unit: "ks", unit_price: 0.05, vat_rate: 23 },
  { id: "p4", name: "Lepidlo", code: "L1", unit: "ks", unit_price: 5, vat_rate: 23 },
  { id: "p5", name: "Lepidlo", code: "L2", unit: "ks", unit_price: 6, vat_rate: 23 },
];
const KARTY = [
  { id: "k1", product_id: "p1", sku: "SKR-8", barcode: "8580000000011", archived_at: null },
  { id: "k3a", product_id: "p3", sku: null, barcode: null, archived_at: "2026-01-01" },
  { id: "k3b", product_id: "p3", sku: null, barcode: null, archived_at: null },
];

describe("vzor objednávky", () => {
  it("má presne dohodnuté stĺpce a jeden vzorový riadok", () => {
    const [h, r] = sablonaVzoru();
    expect(h).toEqual(["Kód", "Názov", "Množstvo", "Jednotka", "Cena bez DPH", "DPH %", "Poznámka"]);
    expect(r).toHaveLength(7);
  });

  it("vlastný vzor sa načíta späť — vzorový riadok sa ignoruje", () => {
    const r = polozkyZTabulky(riadkyZCsv(vzorDoCsv()));
    expect(r.chybaHlavicky).toBe(false);
    expect(r.polozky).toEqual([]);
  });

  it("mapuje hlavičku bez ohľadu na diakritiku a veľkosť", () => {
    expect(navrhniMapovanieVzoru(["KÓD", "nazov", "Množstvo", "MJ", "Cena bez DPH", "DPH %", "Poznámka"])).toEqual({
      0: "kod",
      1: "nazov",
      2: "mnozstvo",
      3: "jednotka",
      4: "cena",
      5: "dph",
      6: "poznamka",
    });
    expect(navrhniMapovanieVzoru(["Item code", "Description", "Qty", "Unit price"])).toEqual({
      0: "kod",
      1: "nazov",
      2: "mnozstvo",
      3: "cena",
    });
  });

  it("CSV s bodkočiarkou a desatinnou čiarkou", () => {
    const csv = "Kód;Názov;Množstvo;Jednotka;Cena bez DPH;DPH %;Poznámka\nA-1001;Skrutka M8;1 250,5;ks;0,35;23;modrá\n";
    const r = polozkyZTabulky(riadkyZCsv(csv));
    expect(r.polozky).toEqual([
      { kod: "A-1001", nazov: "Skrutka M8", mnozstvo: 1250.5, jednotka: "ks", cena: 0.35, dph: 23, poznamka: "modrá" },
    ]);
  });

  it("CSV s čiarkou a desatinnou bodkou, nadpis nad hlavičkou, prázdne riadky", () => {
    const csv = 'Objednávka ABC\n\nCode,Name,Qty,Price\nX1,"Kábel, 3 m",2,1.5\n,,,\n,Bez kódu,3,\n';
    const r = polozkyZTabulky(riadkyZCsv(csv));
    expect(r.polozky.map((p) => [p.kod, p.nazov, p.mnozstvo, p.cena])).toEqual([
      ["X1", "Kábel, 3 m", 2, 1.5],
      [null, "Bez kódu", 3, null],
    ]);
  });

  it("zlé množstvo alebo cena je chyba riadku, nie nula", () => {
    const csv = "Kód;Názov;Množstvo;Cena bez DPH\nA;Prvý;;1\nB;Druhý;abc;1\nC;Tretí;1;x\nD;Štvrtý;2;3\n";
    const r = polozkyZTabulky(riadkyZCsv(csv));
    expect(r.polozky.map((p) => p.kod)).toEqual(["D"]);
    expect(r.chyby.map((c) => c.riadok)).toEqual([2, 3, 4]);
  });

  it("bez stĺpca Kód ani Názov = chyba hlavičky", () => {
    expect(polozkyZTabulky([["Množstvo", "Cena"], ["1", "2"]]).chybaHlavicky).toBe(true);
    expect(polozkyZTabulky([["a", "b"]]).chybaHlavicky).toBe(true);
  });

  it("Excel (xlsx) — čísla ako čísla", async () => {
    const ws = XLSX.utils.aoa_to_sheet([
      ...sablonaVzoru(),
      ["A-1002", "Matica M8", 40, "ks", 0.12, 23, ""],
    ]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Objednávka");
    const bajty = new Uint8Array(XLSX.write(wb, { type: "array", bookType: "xlsx" }));
    const r = polozkyZTabulky(await citajTabulku(bajty, "obj.xlsx"));
    expect(r.polozky).toEqual([
      { kod: "A-1002", nazov: "Matica M8", mnozstvo: 40, jednotka: "ks", cena: 0.12, dph: 23, poznamka: null },
    ]);
  });
});

describe("párovanie položiek", () => {
  const riadok = (kod: string | null, nazov: string, cena: number | null = null) => ({
    kod,
    nazov,
    mnozstvo: 10,
    jednotka: null,
    cena,
    dph: null,
    poznamka: null,
  });

  it("podľa kódu produktu (bez pomlčiek a veľkosti písmen), SKU aj EAN karty", () => {
    const r = sparujPolozky(
      [riadok("a1001", "čokoľvek"), riadok("SKR 8", "x"), riadok("8580000000011", "y")],
      PRODUKTY,
      KARTY,
    );
    expect(r.map((x) => [x.product_id, x.zhoda, x.stock_item_id])).toEqual([
      ["p1", "kod", "k1"],
      ["p1", "kod", "k1"],
      ["p1", "kod", "k1"],
    ]);
    // Spárovaná položka dostane názov z katalógu.
    expect(r[0]!.nazov).toBe("Skrutka M8");
  });

  it("potom podľa názvu bez diakritiky; aktívna karta má prednosť pred archivovanou", () => {
    const r = sparujPolozky([riadok("NEZNAMY", "PODLOZKA")], PRODUKTY, KARTY);
    expect(r[0]).toMatchObject({ product_id: "p3", zhoda: "nazov", stock_item_id: "k3b" });
  });

  it("dva produkty s rovnakým názvom sa nespárujú", () => {
    const r = sparujPolozky([riadok(null, "Lepidlo")], PRODUKTY, KARTY);
    expect(r[0]!.product_id).toBeNull();
    expect(r[0]!.upozornenie).toMatch(/viac produktov/);
  });

  it("nespárovaná ostane textová s upozornením; cena z objednávky má prednosť", () => {
    const r = sparujPolozky([riadok("Z9", "Neznámy tovar", 7), riadok("A-1001", "x", 0.3), riadok("Q", "Nič")], PRODUKTY, []);
    expect(r[0]).toMatchObject({ product_id: null, cena: 7, zdroj_ceny: "objednavka" });
    expect(r[0]!.upozornenie).toBeTruthy();
    expect(r[1]).toMatchObject({ product_id: "p1", cena: 0.3, zdroj_ceny: "objednavka", stock_item_id: null });
    expect(r[2]).toMatchObject({ cena: null, zdroj_ceny: "ziadna" });
  });

  it("chýbajúca cena sa vezme z katalógu a cenník ju prepočíta; cenu z objednávky nemení", () => {
    const r = sparujPolozky([riadok("A-1001", "x"), riadok("A-1002", "y", 0.2)], PRODUKTY, []);
    expect(r[0]).toMatchObject({ cena: 0.4, zdroj_ceny: "katalog", dph: 23, jednotka: "ks" });
    const s = doplnCenyZCennika(r, PRODUKTY, (p, m) => (p.id === "p1" ? 0.33 * (m >= 10 ? 1 : 2) : 99));
    expect(s[0]!.cena).toBeCloseTo(0.33);
    expect(s[1]!.cena).toBe(0.2);
  });
});

describe("párovanie odberateľa", () => {
  const K = [
    { id: "c1", name: "Alfa s.r.o.", ico: "00123456", ic_dph: "SK2020123456" },
    { id: "c2", name: "Beta a.s.", ico: null, ic_dph: null },
    { id: "c3", name: "Gama s.r.o.", ico: "99999999", ic_dph: null },
  ];
  const od = (o: Partial<Record<string, string | null>>) => ({
    name: null, ico: null, dic: null, ic_dph: null, street: null, city: null, zip: null, country: null, email: null,
    ...o,
  });
  it("podľa IČO aj bez úvodných núl a s medzerami", () => {
    expect(sparujOdberatela(od({ ico: "123 456" }), K)).toMatchObject({ kontakt: { id: "c1" }, podla: "ico" });
  });
  it("podľa IČ DPH, potom podľa názvu", () => {
    expect(sparujOdberatela(od({ ic_dph: "sk 2020123456" }), K).podla).toBe("ic_dph");
    expect(sparujOdberatela(od({ name: "BETA A.S." }), K)).toMatchObject({ kontakt: { id: "c2" }, podla: "nazov" });
  });
  it("rovnaký názov s iným IČO je iná firma", () => {
    expect(sparujOdberatela(od({ name: "Gama s.r.o.", ico: "11111111" }), K).kontakt).toBeNull();
  });
});

describe("odpoveď AI", () => {
  it("uprace čísla, dátumy, menu a dopočíta cenu bez DPH", () => {
    const n = normalizujAiObjednavku({
      odberatel: { nazov: "Alfa", ico: "00 123 456", krajina: "Slovensko", email: "INFO@ALFA.SK" },
      cislo_objednavky: "PO-77",
      datum: "2026-12-15",
      termin_dodania: "2026-02-30",
      mena: "eur",
      polozky: [
        { kod: "A-1", nazov: "Skrutka", mnozstvo: "1 000", jednotka: "ks", cena_bez_dph: null, cena_s_dph: 1.23, dph: 23 },
        { nazov: "", kod: null, mnozstvo: 1 },
        { nazov: "Nulové", mnozstvo: 0 },
      ],
    });
    expect(n.odberatel).toMatchObject({ name: "Alfa", ico: "00123456", country: "SK", email: "info@alfa.sk" });
    expect(n.termin_dodania).toBeNull();
    expect(n.mena).toBe("EUR");
    expect(n.polozky).toHaveLength(1);
    expect(n.polozky[0]).toMatchObject({ mnozstvo: 1000, cena: 1, dph: 23 });
  });
  it("prázdna odpoveď = prázdny návrh", () => {
    expect(normalizujAiObjednavku(null)).toMatchObject({ odberatel: null, polozky: [] });
  });
});

describe("na uloženie", () => {
  it("sadzba len zákonná, inak základná", () => {
    expect(sadzbaRiadku(19, [23, 19, 5, 0], 23)).toBe(19);
    expect(sadzbaRiadku(20, [23, 19, 5, 0], 23)).toBe(23);
    expect(sadzbaRiadku(null, [0], 0)).toBe(0);
    expect(sadzbaRiadku(23, [0], 0)).toBe(0);
  });
  it("termín skôr ako dátum vynechá; nespárovaný kód a poznámka idú do popisu", () => {
    const riadky = sparujPolozky(
      [
        { kod: "Z9", nazov: "Neznámy", mnozstvo: 2, jednotka: null, cena: null, dph: null, poznamka: "modrý" },
        { kod: "A-1001", nazov: "x", mnozstvo: 1, jednotka: "bal", cena: 1, dph: 5, poznamka: null },
      ],
      PRODUKTY,
      KARTY,
    );
    const u = navrhNaUlozenie(
      { datum: "2026-12-10", termin_dodania: "2026-12-01", cislo_objednavky: "PO", poznamka: null, mena: null },
      riadky,
      { sadzby: [23, 19, 5, 0], zakladna: 23 },
      "2026-12-17",
    );
    expect(u.order_date).toBe("2026-12-10");
    expect(u.requested_date).toBeNull();
    expect(u.polozky[0]).toMatchObject({
      product_id: null,
      description: "Kód: Z9 · modrý",
      unit: "ks",
      unit_price: 0,
      vat_rate: 23,
    });
    expect(u.polozky[1]).toMatchObject({ product_id: "p1", stock_item_id: "k1", description: null, unit: "bal", vat_rate: 5 });
    expect(navrhNaUlozenie({ datum: null, termin_dodania: null, cislo_objednavky: null, poznamka: null, mena: null }, [], { sadzby: [0], zakladna: 0 }, "2026-12-17").order_date).toBe("2026-12-17");
  });
});

describe("typ súboru", () => {
  it("PDF a fotky číta AI, tabuľky sa čítajú ako vzor, iné nie", () => {
    expect(druhSuboru("obj.PDF", "")).toBe("ai");
    expect(druhSuboru("foto.heic", "application/octet-stream")).toBe("ai");
    expect(druhSuboru("obj.xlsx", "")).toBe("tabulka");
    expect(druhSuboru("obj.csv", "text/csv")).toBe("tabulka");
    expect(druhSuboru("mail.eml", "message/rfc822")).toBeNull();
    expect(druhSuboru("x.exe", "")).toBeNull();
  });
});
