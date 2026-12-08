/*
  Ručne potvrdená DPH (Patrik 8. 12. 2026) v exportoch a výkazoch.

  GoDaddy: základ 21,99, sadzba 23 %, DPH podľa dokladu 5,10 (výpočet 5,06).
  Doklad nesie `dph_rucne_potvrdene_at` a riadok rozpisu `dph_rucne: true`.
  Exporty aj výkazy musia vziať uloženú DPH 5,10 — nič ju neprepočíta zo
  základu ani doklad nezastaví. Odchýlka nad zaokrúhlenie, ale v hornej
  hranici (max(1,00; 2 % DPH)), tiež prejde a nezmení sadzbu riadku.
*/
import { describe, expect, it } from "vitest";
import { buildPohodaExpensesXml } from "./export.server";
import { prijataAkoDoklad, rozpisPrijatej } from "./prijate-do-pohody";
import { dphVHraniciRucnej, prekazkaDokladu } from "./pohoda-kontrola";
import { nacitajVstup } from "./dph-vykazy.server";
import { kontrolnyVykaz, priznanie } from "./dph-vykazy";
import { blocekNaUctovanie, prijataNaUctovanie } from "./zauctovanie-export";
import { ulozenyStav, vyhodnot } from "./oprava-rozpisu-dph";

const firma: any = {
  id: "c1",
  name: "Vzorová firma s.r.o.",
  ico: "36123456",
  dic: "2020123456",
  ic_dph: "SK2020123456",
  vat_payer: true,
  country: "SK",
};
const nastavenia: any = {
  predkontaciaPrijata: "1Fp",
  clenenieDphPrijata: "PD",
  predkontaciaDoklady: "1Bl",
  clenenieDphDoklady: "PD",
  pokladna: "HP",
  blockyPodlaPlatby: true,
};

const ROZPIS = [{ sadzba: 23, zaklad: 21.99, dph: 5.1, dph_rucne: true }];

const prijata = (o: any = {}) => ({
  id: "pi-gd",
  company_id: "c1",
  type: "regular",
  invoice_number: "GD-2026-1208",
  supplier_name: "GoDaddy Operating Company",
  supplier_ico: "44111222",
  supplier_ic_dph: "SK2022111222",
  supplier_country: "SK",
  issue_date: "2026-12-01",
  delivery_date: "2026-12-01",
  due_date: "2026-12-15",
  variable_symbol: "20261208",
  currency: "EUR",
  amount_without_vat: 21.99,
  vat_amount: 5.1,
  amount_total: 27.09,
  payment_method: "prevod",
  pohoda_predkontacia: "1Fp",
  pohoda_clenenie_dph: "PD",
  zauctovane_at: "2026-12-02T10:00:00Z",
  vat_breakdown: ROZPIS,
  dph_rucne_potvrdene_at: "2026-12-08T10:00:00Z",
  items: [{ name: "Doména", quantity: 1, unit_price: 21.99, vat_rate: 23, total: 21.99 }],
  ...o,
});

const blocek = (o: any = {}) => ({
  id: "exp-gd",
  supplier_name: "GoDaddy",
  supplier_ico: "31111111",
  supplier_ic_dph: "SK2020000001",
  document_number: "GD-B-1",
  issue_date: "2026-12-01",
  currency: "EUR",
  net_amount: 21.99,
  vat_amount: 5.1,
  total_amount: 27.09,
  vat_breakdown: ROZPIS,
  dph_rucne_potvrdene_at: "2026-12-08T10:00:00Z",
  category: "kancelaria",
  payment_method: "karta",
  status: "processed",
  ...o,
});

const hodnota = (xml: string, el: string): string | null =>
  new RegExp(`<${el}(?:\\s[^>]*)?>([^<]*)</${el}>`).exec(xml)?.[1] ?? null;
const suhrn = (xml: string) => /<(\w+):\w+Summary>[\s\S]*?<\/\1:\w+Summary>/.exec(xml)?.[0] ?? "";

function klient(tabulky: Record<string, any[]>) {
  return {
    from(t: string) {
      const riadky = tabulky[t] ?? [];
      const q: any = {
        select: () => q,
        eq: () => q,
        is: () => q,
        in: () => q,
        not: () => q,
        gte: () => q,
        lte: () => q,
        order: () => q,
        limit: () => q,
        range: () => q,
        maybeSingle: () => Promise.resolve({ data: riadky[0] ?? null, error: null }),
        single: () => Promise.resolve({ data: riadky[0] ?? null, error: null }),
        then: (ok: any, zle: any) => Promise.resolve({ data: riadky, error: null }).then(ok, zle),
      };
      return q;
    },
  };
}

describe("ručná DPH — Pohoda", () => {
  it("prijatá faktúra GoDaddy: rozpis 5,10, kontrola exportu ju pustí a XML nesie 5,10", () => {
    expect(rozpisPrijatej(prijata())).toEqual([{ sadzba: 23, zaklad: 21.99, dph: 5.1, dph_rucne: true }]);
    const d = prijataAkoDoklad(prijata());
    expect(prekazkaDokladu(d, firma, nastavenia)).toBeNull();
    const x = buildPohodaExpensesXml({ company: firma, nastavenia, doklady: [d as any] });
    const s = suhrn(x);
    expect(hodnota(s, "typ:priceHigh")).toBe("21.99");
    expect(hodnota(s, "typ:priceHighVAT")).toBe("5.10");
    expect(x).not.toContain(">5.06<");
  });

  it("bloček GoDaddy: kontrola pustí, súhrn nesie 5,10", () => {
    expect(prekazkaDokladu(blocek(), firma, nastavenia)).toBeNull();
    const x = buildPohodaExpensesXml({ company: firma, nastavenia, doklady: [blocek() as any] });
    expect(hodnota(suhrn(x), "typ:priceHighVAT")).toBe("5.10");
    expect(x).not.toContain(">5.06<");
  });

  it("odchýlka nad bežnú toleranciu, ale v hornej hranici: len s potvrdením", () => {
    // 100 × 23 % = 23,00; ručne 23,90 (hranica 1,00).
    const rozpis = [{ sadzba: 23, zaklad: 100, dph: 23.9 }];
    const bez = blocek({ vat_breakdown: rozpis, dph_rucne_potvrdene_at: null, net_amount: 100, vat_amount: 23.9, total_amount: 123.9 });
    expect(prekazkaDokladu(bez, firma, nastavenia)).toMatch(/nesedí so základom/);
    // Príznak v riadku stačí (prijatá v tvare `prijataAkoDoklad` nesie len rozpis).
    const riadok = { ...bez, vat_breakdown: [{ ...rozpis[0], dph_rucne: true }] };
    expect(prekazkaDokladu(riadok, firma, nastavenia)).toBeNull();
    // Príznak dokladu tiež.
    expect(prekazkaDokladu({ ...bez, dph_rucne_potvrdene_at: "2026-12-08T10:00:00Z" }, firma, nastavenia)).toBeNull();
    // Nad hranicou nepomôže ani potvrdenie.
    const nad = { ...bez, vat_breakdown: [{ sadzba: 23, zaklad: 100, dph: 24.5, dph_rucne: true }], vat_amount: 24.5 };
    expect(prekazkaDokladu(nad, firma, nastavenia)).toMatch(/nesedí so základom/);
    expect(dphVHraniciRucnej(100, 24, 23)).toBe(true);
    expect(dphVHraniciRucnej(100, 24.01, 23)).toBe(false);
  });
});

describe("ručná DPH — ostatné účtovné exporty", () => {
  it("Omega/Money/Flexi/CSV (spoločný DokladUctovania) nesú 5,10", () => {
    const p = prijataNaUctovanie(prijata(), nastavenia);
    expect(p.riadky.reduce((a, r) => a + r.dph, 0)).toBeCloseTo(5.1, 2);
    const b = blocekNaUctovanie(blocek(), nastavenia);
    expect(b.riadky.reduce((a, r) => a + r.dph, 0)).toBeCloseTo(5.1, 2);
  });
});

describe("ručná DPH — priznanie a KV", () => {
  const obdobie = { rok: 2026, mesiac: 12 };

  it("prijatá faktúra: r. 19 aj KV B.2 s daňou 5,10", async () => {
    const { vstup } = await nacitajVstup(klient({ purchase_invoices: [prijata()] }) as any, "f", obdobie);
    expect(priznanie(vstup).r19).toBe(5.1);
    const b2 = kontrolnyVykaz(vstup).b2;
    expect(b2).toHaveLength(1);
    expect(b2[0]).toMatchObject({ z: 21.99, d: 5.1, s: 23 });
  });

  it("bloček B.2: daň 5,10 a sadzba z riadku", async () => {
    const { vstup } = await nacitajVstup(
      klient({ expense_documents: [blocek({ kv_clenenie: "B2" })] }) as any,
      "f",
      obdobie,
    );
    expect(priznanie(vstup).r19).toBe(5.1);
    expect(kontrolnyVykaz(vstup).b2[0]).toMatchObject({ z: 21.99, d: 5.1, s: 23 });
  });

  it("bloček s malým základom: pomer by trafil inú sadzbu, platí sadzba riadku", async () => {
    // 10 × 5 % = 0,50; ručne 1,40 (hranica 1,00) → pomer 14 % by nebol 5 %.
    const { vstup, vytky } = await nacitajVstup(
      klient({
        expense_documents: [
          blocek({
            kv_clenenie: "B2",
            net_amount: 10,
            vat_amount: 1.4,
            total_amount: 11.4,
            vat_breakdown: [{ sadzba: 5, zaklad: 10, dph: 1.4, dph_rucne: true }],
          }),
        ],
      }) as any,
      "f",
      obdobie,
    );
    expect(kontrolnyVykaz(vstup).b2[0]).toMatchObject({ z: 10, d: 1.4, s: 5 });
    expect(priznanie(vstup).r18a).toBe(1.4);
    expect(vytky.filter((v) => /sadzb/i.test(v.text))).toEqual([]);
  });
});

describe("ručná DPH — opravný beh rozpisu", () => {
  it("potvrdená odchýlka nie je chyba, nepotvrdená áno", () => {
    const st = ulozenyStav("purchase_invoices", prijata(), firma);
    expect(st.rucnaDph).toBe(true);
    expect(vyhodnot(st).kontrola.ok).toBe(true);
    const bez = ulozenyStav(
      "purchase_invoices",
      prijata({ dph_rucne_potvrdene_at: null, vat_breakdown: [{ sadzba: 23, zaklad: 21.99, dph: 5.1 }] }),
      firma,
    );
    expect(bez.rucnaDph).toBe(false);
    expect(vyhodnot(bez).kontrola.chyby.map((c) => c.kod)).toContain("riadok_dph");
  });
});
