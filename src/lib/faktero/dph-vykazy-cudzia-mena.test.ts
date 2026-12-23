import { describe, expect, it } from "vitest";
import { nacitajVstup } from "./dph-vykazy.server";
import { kontrolnyVykaz, priznanie } from "./dph-vykazy";
import { vyberKurzVykazu, ulozenyKurzMozny, jeCudziaMena } from "./kurz-vykazu";

/*
  Audit 20. 12. 2026: prijaté faktúry v cudzej mene prenesené z Doklada nemali
  `*_eur` a výkaz DPH ich bral v cudzej sume (MaxiTicket F202600011: 23 000 Kč
  ako 23 000 € DPH). Výkaz ich teraz prepočíta kurzom podľa pravidiel, bez
  kurzu ich vynechá a ohlási.
*/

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

const kurzy =
  (tab: Record<string, number>) =>
  async (mena: string, den: string) =>
    tab[mena] ? { kurz: tab[mena], den, zdroj: "ecb" as const } : null;

const prijataCzk = {
  id: "mt11",
  invoice_number: "F202600011",
  type: "regular",
  status: "paid",
  supplier_ic_dph: "SK1020160185",
  dph_rezim: "tuzemsko",
  delivery_date: "2026-10-23",
  issue_date: "2026-10-28",
  received_date: "2026-10-28",
  currency: "CZK",
  exchange_rate: 24.26,
  amount_without_vat: 100000,
  vat_amount: 23000,
  amount_total: 123000,
  amount_without_vat_eur: null,
  vat_amount_eur: null,
  items: [],
};

describe("prijatá faktúra v cudzej mene bez prepočtu (prenos z Doklada)", () => {
  it("SK firma: 23 000 Kč DPH ide do výkazu ako 948,06 €, nie 23 000 €", async () => {
    const { vstup, vytky } = await nacitajVstup(
      klient({ companies: [{ country: "SK" }], purchase_invoices: [{ ...prijataCzk }] }) as any,
      "f",
      { rok: 2026, mesiac: 10 },
      { oficialnyKurz: kurzy({ CZK: 24.27 }) },
    );
    const dp = priznanie(vstup);
    // Uložený kurz 24,26 sedí s oficiálnym (± 3 %) — použije sa ten z dokladu.
    expect(dp.r19).toBe(948.06);
    expect(kontrolnyVykaz(vstup).b2[0]).toMatchObject({ d: 948.06 });
    expect(vytky.some((v) => v.doklad === "F202600011" && /prepočítalo/.test(v.text))).toBe(true);
  });

  it("bez kurzu doklad do výkazu nejde a ukáže sa ako „bez kurzu — skontrolovať“", async () => {
    const { vstup, vytky } = await nacitajVstup(
      klient({ companies: [{ country: "SK" }], purchase_invoices: [{ ...prijataCzk, exchange_rate: null }] }) as any,
      "f",
      { rok: 2026, mesiac: 10 },
      { oficialnyKurz: kurzy({}) },
    );
    expect(vstup.prijate).toHaveLength(0);
    expect(priznanie(vstup).r19 ?? 0).toBe(0);
    expect(vytky.some((v) => /bez kurzu — skontrolovať/.test(v.text))).toBe(true);
  });

  it("zástupný kurz 1 z Doklada sa nepoužije — platí oficiálny", async () => {
    const { vstup } = await nacitajVstup(
      klient({ companies: [{ country: "SK" }], purchase_invoices: [{ ...prijataCzk, exchange_rate: 1 }] }) as any,
      "f",
      { rok: 2026, mesiac: 10 },
      { oficialnyKurz: kurzy({ CZK: 25 }) },
    );
    expect(priznanie(vstup).r19).toBe(920);
  });

  it("CZ firma: faktúra v EUR bez kurzu sa prepočíta na koruny kurzom ČNB", async () => {
    const { vstup } = await nacitajVstup(
      klient({
        companies: [{ country: "CZ" }],
        purchase_invoices: [
          {
            ...prijataCzk,
            id: "cz1",
            invoice_number: "2269013478",
            supplier_ic_dph: "CZ25097563",
            currency: "EUR",
            exchange_rate: null,
            amount_without_vat: 1000,
            vat_amount: 210,
            amount_total: 1210,
          },
        ],
      }) as any,
      "f-cz",
      { rok: 2026, mesiac: 10 },
      { oficialnyKurz: kurzy({ EUR: 24.5 }) },
    );
    expect(vstup.prijate[0].riadky).toEqual([{ sadzba: 21, zaklad: 24500, dan: 5145 }]);
  });

  it("CZ firma: kurz z Doklada v opačnom zápise (USD za 1 Kč) sa nahradí kurzom ČNB", async () => {
    const { vstup } = await nacitajVstup(
      klient({
        companies: [{ country: "CZ" }],
        purchase_invoices: [
          {
            ...prijataCzk,
            id: "cz2",
            supplier_ic_dph: "CZ25097563",
            currency: "USD",
            exchange_rate: 0.04698,
            amount_without_vat: 100,
            vat_amount: 21,
            amount_total: 121,
          },
        ],
      }) as any,
      "f-cz",
      { rok: 2026, mesiac: 10 },
      { oficialnyKurz: kurzy({ USD: 21.3 }) },
    );
    expect(vstup.prijate[0].riadky).toEqual([{ sadzba: 21, zaklad: 2130, dan: 447.3 }]);
  });

  it("faktúra s uloženým prepočtom sa nemení a kurz sa nehľadá", async () => {
    let hladane = 0;
    const { vstup, vytky } = await nacitajVstup(
      klient({
        companies: [{ country: "SK" }],
        purchase_invoices: [{ ...prijataCzk, amount_without_vat_eur: 4000, vat_amount_eur: 920 }],
      }) as any,
      "f",
      { rok: 2026, mesiac: 10 },
      { oficialnyKurz: async () => (hladane++, null) },
    );
    expect(hladane).toBe(0);
    expect(priznanie(vstup).r19).toBe(920);
    expect(vytky.some((v) => /prepočítalo|bez kurzu/.test(v.text))).toBe(false);
  });
});

describe("vystavená faktúra a bloček v cudzej mene", () => {
  it("vystavená faktúra bez kurzu do výkazu nejde (predtým v cudzej sume s výtkou)", async () => {
    const { vstup, vytky } = await nacitajVstup(
      klient({
        companies: [{ country: "CZ" }],
        invoices: [
          {
            id: "v1",
            invoice_number: "FV1",
            type: "regular",
            status: "sent",
            delivery_date: "2026-10-10",
            currency: "EUR",
            exchange_rate: null,
            import_source: "doklado",
            customer_ic_dph: "CZ25097563",
            invoice_items: [{ vat_rate: 21, subtotal: 100, quantity: 1, unit_price: 100 }],
          },
        ],
      }) as any,
      "f-cz",
      { rok: 2026, mesiac: 10 },
      { oficialnyKurz: kurzy({}) },
    );
    expect(vstup.vystavene).toHaveLength(0);
    expect(vytky.some((v) => v.doklad === "FV1" && /bez kurzu/.test(v.text))).toBe(true);
  });

  it("vystavená faktúra z prenosu bez kurzu dostane kurz ČNB", async () => {
    const { vstup } = await nacitajVstup(
      klient({
        companies: [{ country: "CZ" }],
        invoices: [
          {
            id: "v2",
            invoice_number: "FV2",
            type: "regular",
            status: "sent",
            delivery_date: "2026-10-10",
            currency: "EUR",
            exchange_rate: null,
            import_source: "doklado",
            customer_ic_dph: "CZ25097563",
            invoice_items: [{ vat_rate: 21, subtotal: 100, quantity: 1, unit_price: 100 }],
          },
        ],
      }) as any,
      "f-cz",
      { rok: 2026, mesiac: 10 },
      { oficialnyKurz: kurzy({ EUR: 25 }) },
    );
    expect(vstup.vystavene[0].riadky).toEqual([{ sadzba: 21, zaklad: 2500, dan: 525 }]);
  });

  it("bloček v Kč so svojím kurzom ECB ide do odpočtu v eurách", async () => {
    const { vstup } = await nacitajVstup(
      klient({
        companies: [{ country: "SK" }],
        expense_documents: [
          {
            id: "b1",
            document_number: "B-1",
            issue_date: "2026-10-13",
            currency: "CZK",
            exchange_rate: 25,
            exchange_rate_source: "ecb",
            status: "processed",
            net_amount: 2000,
            vat_amount: 420,
            vat_breakdown: [{ sadzba: 21, zaklad: 2000, dph: 420 }],
          },
        ],
      }) as any,
      "f",
      { rok: 2026, mesiac: 10 },
      { oficialnyKurz: async () => null },
    );
    expect(vstup.doklady).toHaveLength(1);
    expect(vstup.doklady[0].riadky[0]).toMatchObject({ zaklad: 80, dan: 16.8 });
  });
});

describe("kurz-vykazu", () => {
  it("uložený kurz platí len v tolerancii 3 % od oficiálneho", () => {
    const of = { kurz: 24.3, den: "2026-10-22", zdroj: "ecb" as const };
    expect(vyberKurzVykazu(24.26, of, "SK")?.povod).toBe("ulozeny");
    expect(vyberKurzVykazu(26, of, "SK")?.povod).toBe("oficialny");
    expect(vyberKurzVykazu(1, of, "SK")?.kurz).toBe(24.3);
    expect(vyberKurzVykazu(24.26, null, "SK")).toBeNull();
    expect(vyberKurzVykazu(null, { ...of, kurz: 25, zdroj: "cnb" }, "CZ")?.zaJednu).toBe(25);
  });
  it("zástupná 1 a nezmysly nie sú kurz; domáca mena nie je cudzia", () => {
    expect(ulozenyKurzMozny(1)).toBe(false);
    expect(ulozenyKurzMozny(0)).toBe(false);
    expect(ulozenyKurzMozny("abc")).toBe(false);
    expect(ulozenyKurzMozny(0.04698)).toBe(true);
    expect(jeCudziaMena("EUR", "SK")).toBe(false);
    expect(jeCudziaMena("eur", "CZ")).toBe(true);
    expect(jeCudziaMena("CZK", "CZ")).toBe(false);
  });
});

describe("review a7badb52", () => {
  it("riadky z databázy sa nemenia (kurz je len v pamäti výkazu)", async () => {
    const riadok = { ...prijataCzk, exchange_rate: 1 };
    const fa = {
      id: "v3",
      invoice_number: "FV3",
      type: "regular",
      status: "sent",
      delivery_date: "2026-10-10",
      currency: "EUR",
      exchange_rate: null,
      import_source: "doklado",
      invoice_items: [{ vat_rate: 21, subtotal: 100, quantity: 1, unit_price: 100 }],
    };
    await nacitajVstup(
      klient({ companies: [{ country: "SK" }], purchase_invoices: [riadok], invoices: [fa] }) as any,
      "f",
      { rok: 2026, mesiac: 10 },
      { oficialnyKurz: kurzy({ CZK: 25 }) },
    );
    expect(riadok.vat_amount_eur).toBeNull();
    expect(riadok.exchange_rate).toBe(1);
    expect(fa.exchange_rate).toBeNull();
  });

  it("kurz sa hľadá len pre doklady obdobia; pamäť kurzov sa zdieľa medzi volaniami", async () => {
    let hladane = 0;
    const zdroj = async (m: string, den: string) => (hladane++, { kurz: 25, den, zdroj: "ecb" as const });
    const pamatKurzov = new Map();
    const tab = { companies: [{ country: "SK" }], purchase_invoices: [{ ...prijataCzk }] };
    // Faktúra je z októbra — september ju nehľadá.
    await nacitajVstup(klient(tab) as any, "f", { rok: 2026, mesiac: 9 }, { oficialnyKurz: zdroj, pamatKurzov });
    expect(hladane).toBe(0);
    await nacitajVstup(klient(tab) as any, "f", { rok: 2026, mesiac: 10 }, { oficialnyKurz: zdroj, pamatKurzov });
    await nacitajVstup(klient(tab) as any, "f", { rok: 2026, mesiac: 10 }, { oficialnyKurz: zdroj, pamatKurzov });
    expect(hladane).toBe(1);
  });

  it("výtka o kurze len pri doklade, ktorý do výkazu vošiel", async () => {
    const { vytky } = await nacitajVstup(
      klient({
        companies: [{ country: "SK" }],
        purchase_invoices: [{ ...prijataCzk, odberatel_nesedi: true }],
      }) as any,
      "f",
      { rok: 2026, mesiac: 10 },
      { oficialnyKurz: kurzy({ CZK: 24.26 }) },
    );
    expect(vytky.some((v) => /prepočítalo/.test(v.text))).toBe(false);
    expect(vytky.some((v) => /nepatrí tejto firme/.test(v.text))).toBe(true);
  });

  it("bloček v cudzej mene s časťou „nezahrnovať“ odčíta PN v domácej mene", async () => {
    const { vstup } = await nacitajVstup(
      klient({
        companies: [{ country: "SK" }],
        expense_documents: [
          {
            id: "b2",
            document_number: "B-2",
            issue_date: "2026-10-13",
            currency: "CZK",
            exchange_rate: 25,
            exchange_rate_source: "ecb",
            status: "processed",
            net_amount: 2000,
            vat_amount: 420,
            vat_breakdown: [{ sadzba: 21, zaklad: 2000, dph: 420 }],
            rozuctovanie: [
              { predkontacia: "518", clenenie: "PN", sadzba: 21, zaklad: 1000, dph: 210 },
              { predkontacia: "518", clenenie: "PD", sadzba: 21, zaklad: 1000, dph: 210 },
            ],
          },
        ],
      }) as any,
      "f",
      { rok: 2026, mesiac: 10 },
      { oficialnyKurz: async () => null },
    );
    // 2 000 Kč / 25 = 80 €, z toho polovica PN → 40 € a 8,40 € DPH (nie 80 − 1 000).
    expect(vstup.doklady[0].riadky).toEqual([{ sadzba: 21, zaklad: 40, dan: 8.4 }]);
  });
});

describe("review 2cceb463", () => {
  it("kurzZRiadkov: presný deň, staršý do 5 dní (víkend, Veľká noc), dnešok bez kurzu nezverejnený", async () => {
    const { kurzZRiadkov } = await import("./kurz-vykazu");
    const r = [
      { den: "2026-12-17", kurz: 24.3 },
      { den: "2026-12-18", kurz: 24.5 },
    ];
    expect(kurzZRiadkov(r, "2026-12-18", "2026-12-23")).toEqual({ kurz: 24.5, den: "2026-12-18" });
    expect(kurzZRiadkov(r, "2026-12-20", "2026-12-23")).toEqual({ kurz: 24.5, den: "2026-12-18" });
    expect(kurzZRiadkov(r, "2026-12-22", "2026-12-23")).toEqual({ kurz: 24.5, den: "2026-12-18" });
    // dnes: posledný kurz do 5 dní (ako pri vystavení); budúci deň → ešte nezverejnený
    expect(kurzZRiadkov(r, "2026-12-21", "2026-12-21")).toEqual({ kurz: 24.5, den: "2026-12-18" });
    expect(kurzZRiadkov(r, "2026-12-22", "2026-12-21")).toEqual({ dovod: "nezverejneny" });
    // starší ako 5 dní → nie je stiahnutý
    expect(kurzZRiadkov(r, "2026-12-28", "2026-12-30")).toEqual({ dovod: "nestiahnuty" });
    expect(kurzZRiadkov([], "2026-12-01", "2026-12-23")).toEqual({ dovod: "nestiahnuty" });
  });

  it("dôveryhodný uložený kurz: CZ firma z Doklada nie (opačný zápis), SK áno, 1 nikdy", async () => {
    const { ulozenyKurzDoveryhodny: d } = await import("./kurz-vykazu");
    expect(d({ exchange_rate: 24.26, source: "import" }, "SK")).toBe(true);
    expect(d({ exchange_rate: 0.04698, source: "import" }, "CZ")).toBe(false);
    expect(d({ exchange_rate: 0.04, import_source: "doklado" }, "CZ")).toBe(false);
    expect(d({ exchange_rate: 25, exchange_rate_source: "cnb", import_source: "doklado" }, "CZ")).toBe(true);
    expect(d({ exchange_rate: 1 }, "SK")).toBe(false);
  });

  it("záloha bez kurzu sa neodpočíta v cudzej sume — vynechá sa s výtkou ku konečnej faktúre", async () => {
    const polozka = (z: number) => ({ vat_rate: 21, subtotal: z, quantity: 1, unit_price: z });
    const { vstup, vytky } = await nacitajVstup(
      klient({
        companies: [{ country: "CZ" }],
        invoices: [
          { id: "zf", invoice_number: "ZF1", type: "proforma", status: "paid", delivery_date: "2026-08-20", currency: "EUR", invoice_items: [polozka(1000)] },
          { id: "ddp", invoice_number: "DD1", type: "advance_payment", status: "paid", advance_invoice_id: "zf", delivery_date: "2026-08-25", currency: "EUR", exchange_rate: 0.04, import_source: "doklado", invoice_items: [polozka(1000)] },
          { id: "fa", invoice_number: "FA1", type: "regular", status: "issued", delivery_date: "2026-09-15", currency: "EUR", exchange_rate: 25, invoice_items: [polozka(2000)] },
        ],
        invoice_advances: [{ invoice_id: "fa", advance_invoice_id: "zf" }],
      }) as any,
      "f-cz",
      { rok: 2026, mesiac: 9 },
      { oficialnyKurz: async () => null },
    );
    expect(vstup.vystavene.find((f) => f.cislo === "FA1")!.riadky).toEqual([{ sadzba: 21, zaklad: 50000, dan: 10500 }]);
    expect(vytky.some((v) => v.doklad === "FA1" && /zálohy DD1 sa vynechal/.test(v.text))).toBe(true);
  });

  it("záloha s dôveryhodným kurzom si ho nechá, keď oficiálny chýba", async () => {
    const polozka = (z: number) => ({ vat_rate: 21, subtotal: z, quantity: 1, unit_price: z });
    const { vstup } = await nacitajVstup(
      klient({
        companies: [{ country: "CZ" }],
        invoices: [
          { id: "zf", invoice_number: "ZF1", type: "proforma", status: "paid", delivery_date: "2026-08-20", currency: "EUR", invoice_items: [polozka(1000)] },
          { id: "ddp", invoice_number: "DD1", type: "advance_payment", status: "paid", advance_invoice_id: "zf", delivery_date: "2026-08-25", currency: "EUR", exchange_rate: 24.5, exchange_rate_source: "cnb", import_source: "superfaktura", invoice_items: [polozka(1000)] },
          { id: "fa", invoice_number: "FA1", type: "regular", status: "issued", delivery_date: "2026-09-15", currency: "EUR", exchange_rate: 25, invoice_items: [polozka(2000)] },
        ],
        invoice_advances: [{ invoice_id: "fa", advance_invoice_id: "zf" }],
      }) as any,
      "f-cz",
      { rok: 2026, mesiac: 9 },
      { oficialnyKurz: async () => null },
    );
    expect(vstup.vystavene.find((f) => f.cislo === "FA1")!.riadky).toEqual([{ sadzba: 21, zaklad: 25500, dan: 5355 }]);
  });

  it("chyba načítania sa do zdieľanej pamäte kurzov neuloží", async () => {
    const pamatKurzov = new Map();
    await nacitajVstup(
      klient({ companies: [{ country: "SK" }], purchase_invoices: [{ ...prijataCzk, exchange_rate: 1 }] }) as any,
      "f",
      { rok: 2026, mesiac: 10 },
      { oficialnyKurz: async () => { throw new Error("db"); }, pamatKurzov },
    );
    expect(pamatKurzov.size).toBe(0);
  });

  it("mena, ktorú banka nevydáva, má vlastnú výtku; pri BMF sa spomenie BMF", async () => {
    const { textBezKurzu } = await import("./kurz-vykazu");
    expect(textBezKurzu("AZN", "SK", "nevydava")).toMatch(/ECB nevydáva — zadajte kurz na doklade/);
    expect(textBezKurzu("USD", "SK", "nezverejneny", true)).toMatch(/BMF/);
  });

  it("daňový doklad k platbe z predošlého obdobia dostane kurz aj pre odpočet zálohy", async () => {
    const polozka = (z: number) => ({ vat_rate: 21, subtotal: z, quantity: 1, unit_price: z });
    const { vstup } = await nacitajVstup(
      klient({
        companies: [{ country: "CZ" }],
        invoices: [
          { id: "zf", invoice_number: "ZF1", type: "proforma", status: "paid", delivery_date: "2026-08-20", currency: "EUR", invoice_items: [polozka(1000)] },
          {
            id: "ddp",
            invoice_number: "DD1",
            type: "advance_payment",
            status: "paid",
            advance_invoice_id: "zf",
            delivery_date: "2026-08-25",
            currency: "EUR",
            exchange_rate: null,
            import_source: "doklado",
            invoice_items: [polozka(1000)],
          },
          { id: "fa", invoice_number: "FA1", type: "regular", status: "issued", delivery_date: "2026-09-15", currency: "EUR", exchange_rate: 25, invoice_items: [polozka(2000)] },
        ],
        invoice_advances: [{ invoice_id: "fa", advance_invoice_id: "zf" }],
      }) as any,
      "f-cz",
      { rok: 2026, mesiac: 9 },
      { oficialnyKurz: async (m, den) => (den === "2026-08-25" ? { kurz: 24.5, den, zdroj: "cnb" } : null) },
    );
    const fa = vstup.vystavene.find((f) => f.cislo === "FA1")!;
    expect(fa.riadky).toEqual([{ sadzba: 21, zaklad: 25500, dan: 5355 }]);
  });

  it("chyba pri načítaní kurzov sa ohlási inak než chýbajúci kurz", async () => {
    const { vytky } = await nacitajVstup(
      klient({ companies: [{ country: "SK" }], purchase_invoices: [{ ...prijataCzk, exchange_rate: 1 }] }) as any,
      "f",
      { rok: 2026, mesiac: 10 },
      {
        oficialnyKurz: async () => {
          throw new Error("db");
        },
      },
    );
    expect(vytky.some((v) => /nepodarilo načítať/.test(v.text))).toBe(true);
    expect(vytky.some((v) => /bez kurzu/.test(v.text))).toBe(false);
  });
});

describe("review 538c856b", () => {
  const polozka = (z: number) => ({ vat_rate: 21, subtotal: z, quantity: 1, unit_price: z });
  const faktury = (zaloha: Record<string, unknown>, fa: Record<string, unknown> = {}) => [
    { id: "zf", invoice_number: "ZF1", type: "proforma", status: "paid", delivery_date: "2026-08-20", currency: "EUR", invoice_items: [polozka(1000)] },
    { id: "ddp", invoice_number: "DD1", type: "advance_payment", status: "paid", advance_invoice_id: "zf", delivery_date: "2026-08-25", currency: "EUR", invoice_items: [polozka(1000)], ...zaloha },
    { id: "fa", invoice_number: "FA1", type: "regular", status: "issued", delivery_date: "2026-09-15", currency: "EUR", exchange_rate: 25, invoice_items: [polozka(2000)], ...fa },
  ];

  it("záložný kurz zálohy len keď ho počítalo Faktero (vyplnený zdroj kurzu)", async () => {
    const { vstup } = await nacitajVstup(
      klient({
        companies: [{ country: "CZ" }],
        invoices: faktury({ exchange_rate: 24.5, import_source: "superfaktura" }),
        invoice_advances: [{ invoice_id: "fa", advance_invoice_id: "zf" }],
      }) as any,
      "f-cz",
      { rok: 2026, mesiac: 9 },
      { oficialnyKurz: async () => null },
    );
    // bez zdroja kurzu sa záloha neodpočíta
    expect(vstup.vystavene.find((f) => f.cislo === "FA1")!.riadky).toEqual([{ sadzba: 21, zaklad: 50000, dan: 10500 }]);
  });

  it("výtka o vynechanom odpočte zálohy len keď faktúra vošla do výkazu", async () => {
    const { vytky } = await nacitajVstup(
      klient({
        companies: [{ country: "CZ" }],
        invoices: faktury({ exchange_rate: null, import_source: "doklado" }, { status: "draft" }),
        invoice_advances: [{ invoice_id: "fa", advance_invoice_id: "zf" }],
      }) as any,
      "f-cz",
      { rok: 2026, mesiac: 9 },
      { oficialnyKurz: async () => null },
    );
    expect(vytky.some((v) => /zálohy DD1 sa vynechal/.test(v.text))).toBe(false);
  });

  it("text doplneného kurzu podľa zdroja (BMF, predbežne ECB, ČNB)", async () => {
    const { textDoplnenehoKurzu: t } = await import("./kurz-vykazu");
    const k = (zdroj: any, den = "2026-10-01") => ({ kurz: 1.1, zaJednu: 0.9, den, zdroj, povod: "oficialny" as const });
    expect(t("USD", k("bmf"), "SK")).toMatch(/BMF za mesiac 2026-10/);
    expect(t("USD", k("ecb_predbezne", "2026-10-13"), "SK")).toMatch(/predbežne kurzom ECB z 2026-10-13/);
    expect(t("EUR", k("cnb"), "CZ")).toMatch(/kurzom ČNB/);
  });
});
