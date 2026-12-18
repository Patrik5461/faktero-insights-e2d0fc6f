import { describe, it, expect } from "vitest";
import { prelozit } from "./preklady";
import {
  suctyFaktury,
  riadkyNaZapis,
  moznoUpravit,
  moznoZmazat,
  jeKonfliktOpravy,
  pouzitelneRiadky,
} from "./faktura-uprava";

const R = (o: Partial<Parameters<typeof suctyFaktury>[0][number]>) => ({
  name: "Práca",
  quantity: 1,
  unit: "ks",
  unit_price: 100,
  vat_rate: 23,
  ...o,
});

describe("oprava faktúry v telefóne", () => {
  it("počíta rovnaké súčty ako web", () => {
    expect(suctyFaktury([R({}), R({ quantity: 2, unit_price: 50 })])).toEqual({
      subtotal: 200,
      vat_total: 46,
      total: 246,
    });
    // Nulová sadzba (neplatca DPH) nesmie nič pripočítať.
    expect(suctyFaktury([R({ vat_rate: 0, unit_price: 33.33 })])).toEqual({
      subtotal: 33.33,
      vat_total: 0,
      total: 33.33,
    });
    expect(suctyFaktury([])).toEqual({ subtotal: 0, vat_total: 0, total: 0 });
  });

  it("zaokrúhľuje na centy, nie na zlomky", () => {
    // 3 × 3,33 = 9,99; DPH 23 % = 2,2977 → 2,30
    const s = suctyFaktury([R({ quantity: 3, unit_price: 3.33 })]);
    expect(s).toEqual({ subtotal: 9.99, vat_total: 2.3, total: 12.29 });
  });

  it("riadky na zápis nesú poradie aj svoje sumy", () => {
    const rows = riadkyNaZapis("f-1", [R({ name: "  Montáž  " }), R({ quantity: 2 })]);
    expect(rows[0]).toMatchObject({
      invoice_id: "f-1",
      position: 1,
      name: "Montáž",
      unit: "ks",
      subtotal: 100,
      vat_amount: 23,
      total: 123,
    });
    expect(rows[1]!.position).toBe(2);
    expect(rows[1]!.total).toBe(246);
  });

  it("prázdna jednotka sa nahradí kusmi", () => {
    expect(riadkyNaZapis("f-1", [R({ unit: "" })])[0]!.unit).toBe("ks");
  });

  it("stornovaná sa neopravuje a skladová ide na počítač", () => {
    expect(moznoUpravit({ status: "sent" })).toEqual({ ok: true });
    // Uhradenú faktúru opraviť treba — preklep v adrese sa nájde až po platbe.
    expect(moznoUpravit({ status: "paid" })).toEqual({ ok: true });
    expect(moznoUpravit({ status: "cancelled" })).toEqual({
      ok: false,
      dovod: "faktury.dovod.stornovana",
    });
    const skladova = moznoUpravit({ status: "sent", maSkladovePolozky: true });
    expect(skladova.ok).toBe(false);
    expect(skladova.ok === false && skladova.dovod).toBe("faktury.dovod.sklad");
    expect(prelozit("sk", "faktury.dovod.sklad")).toContain("na počítači");
  });

  it("zmazať sa dá to, čo ešte zmazané nie je", () => {
    expect(moznoZmazat({ deleted_at: null })).toBe(true);
    expect(moznoZmazat({ deleted_at: "2026-08-21T10:00:00Z" })).toBe(false);
  });
});

describe("oprava v telefóne: zľava, prenesenie a súbeh s webom", () => {
  it("faktúru so zľavou alebo prenesením pošle na počítač", () => {
    const r = moznoUpravit({ status: "sent", maZlavuAleboPrenesenie: true });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(prelozit("sk", r.dovod)).toMatch(/zľavu/);
  });

  /* Kontrola appky 18. 12. 2026 (#9): odovzdaná do Pohody a uzavreté obdobie. */
  it("odovzdanú a zamknutú faktúru neopravuje, dôvod je preložený", () => {
    expect(moznoUpravit({ status: "sent", exported_at: "2026-12-01T10:00:00Z" })).toEqual({
      ok: false,
      dovod: "faktury.dovod.exportovana",
    });
    expect(moznoUpravit({ status: "paid", zamknuta: true })).toEqual({
      ok: false,
      dovod: "faktury.dovod.zamknute",
    });
    // Odkaz na „Exporty → Vrátiť“ appka nemá — text posiela na web.
    expect(prelozit("sk", "faktury.dovod.exportovana")).toContain("na webe v Exportoch");
    for (const j of ["cs", "en", "de", "hu"] as const)
      expect(prelozit(j, "faktury.dovod.zamknute")).not.toBe(prelozit("sk", "faktury.dovod.zamknute"));
  });

  it("konflikt pozná podľa nápovedy aj kódu z databázy", () => {
    expect(jeKonfliktOpravy({ code: "PT409", hint: "faktura_zmenena" })).toBe(true);
    expect(jeKonfliktOpravy({ code: "PT409" })).toBe(true);
    expect(jeKonfliktOpravy({ message: "FAKTERO_SUBEH: Faktúru medzitým zmenil…" })).toBe(true);
    expect(jeKonfliktOpravy({ code: "42501", hint: null })).toBe(false);
    expect(jeKonfliktOpravy(null)).toBe(false);
  });
});

describe("súčty opravy ako na webe (sumyFormulara)", () => {
  it("hotovosť (retail) zaokrúhli celkovú sumu na 0,05 €, základ a DPH nie", () => {
    // 10,01 + 23 % = 2,3023 → 2,30; spolu 12,31 → 12,30
    const s = suctyFaktury([R({ unit_price: 10.01 })], { rounding_mode: "retail", mena: "EUR" });
    expect(s).toEqual({ subtotal: 10.01, vat_total: 2.3, total: 12.3 });
  });

  it("hotovosť v korunách na celé Kč", () => {
    const s = suctyFaktury([R({ unit_price: 100.4, vat_rate: 21 })], {
      rounding_mode: "retail",
      mena: "CZK",
    });
    expect(s.total).toBe(121);
  });

  it("po položkách zaokrúhli každý riadok zvlášť", () => {
    // 3 × 0,333 = 0,999 → 1,00 na riadok; za doklad 3 × 0,999 = 2,997 → 3,00
    const riadky = [R({ unit_price: 0.333, quantity: 3, vat_rate: 0 }), R({ unit_price: 0.005, vat_rate: 0 })];
    expect(suctyFaktury(riadky, { rounding_mode: "per_item" }).subtotal).toBe(1.01);
    expect(suctyFaktury(riadky, { rounding_mode: "per_document" }).subtotal).toBe(1);
  });

  it("prenesenie na celej faktúre nepočíta DPH ani pri nenulovej sadzbe", () => {
    expect(suctyFaktury([R({})], { reverse_charge: true })).toEqual({
      subtotal: 100,
      vat_total: 0,
      total: 100,
    });
  });

  it("neznámy spôsob zaokrúhlenia sa berie ako za doklad", () => {
    expect(suctyFaktury([R({ quantity: 3, unit_price: 3.33 })], { rounding_mode: "xyz" })).toEqual({
      subtotal: 9.99,
      vat_total: 2.3,
      total: 12.29,
    });
  });
});

describe("súčty opravy z ukladaných riadkov (pouzitelneRiadky)", () => {
  it("prázdny názov a nulové množstvo vypadnú, záporné a desatinná čiarka ostanú", () => {
    const riadky = [
      { name: "Práca", quantity: "2", unit_price: "100" },
      { name: "  ", quantity: "1", unit_price: "500" },
      { name: "Doprava", quantity: "0", unit_price: "50" },
      { name: "Vrátenie obalu", quantity: "-1", unit_price: "10" },
      { name: "Materiál", quantity: "1,5", unit_price: "20" },
    ];
    expect(pouzitelneRiadky(riadky).map((r) => r.name)).toEqual([
      "Práca",
      "Vrátenie obalu",
      "Materiál",
    ]);
  });
  it("zobrazený súčet = uložený súčet (riadok bez názvu s cenou sa nezapočíta)", () => {
    const riadky = [
      { name: "Práca", quantity: "1", unit_price: 100 },
      { name: "", quantity: "1", unit_price: 500 },
    ];
    const vstupy = pouzitelneRiadky(riadky).map((r) => R({ quantity: Number(r.quantity), unit_price: r.unit_price }));
    expect(suctyFaktury(vstupy).total).toBe(123);
  });
});
