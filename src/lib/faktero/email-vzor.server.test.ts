import { beforeEach, describe, expect, it, vi } from "vitest";

/*
  Vzor PDF v okne „Odoslať e-mailom“ (Tony 11. 12. 2026): zvolený vzor platí
  len pre prílohu tohto e-mailu. Príloha sa kreslí ozajstným generátorom do
  vlastného súboru (`--vzor-<kod>.pdf`), uložené PDF predvoleného vzoru ani
  jeho hash vo faktúre sa nemenia. Nič neodchádza — odoslanie je zachytené.
*/

vi.setConfig({ testTimeout: 30_000 });

type Volanie = { tabulka: string; op: string; payload?: any };

const db = vi.hoisted(() => {
  const stav = {
    volania: [] as Volanie[],
    nahrate: new Map<string, Uint8Array>(),
    invoice: null as any,
    company: null as any,
    items: [] as any[],
  };
  function dotaz(tabulka: string) {
    let op = "select";
    let payload: any;
    const vysledok = () => {
      stav.volania.push({ tabulka, op, payload });
      if (op === "insert") return { data: { id: "log-1" }, error: null };
      if (op === "update") return { data: tabulka === "invoices" ? stav.invoice : null, error: null };
      if (tabulka === "invoices") return { data: stav.invoice, error: null };
      if (tabulka === "companies") return { data: stav.company, error: null };
      if (tabulka === "invoice_items") return { data: stav.items, error: null };
      return { data: null, error: null };
    };
    const q: any = {
      select: () => q,
      eq: () => q,
      order: () => q,
      limit: () => q,
      insert: (p: any) => ((op = "insert"), (payload = p), q),
      update: (p: any) => ((op = "update"), (payload = p), q),
      maybeSingle: async () => vysledok(),
      single: async () => vysledok(),
      then: (ok: any, zle: any) => Promise.resolve(vysledok()).then(ok, zle),
    };
    return q;
  }
  const supabaseAdmin = {
    from: dotaz,
    rpc: async () => ({ data: "hash-z-db", error: null }),
    storage: {
      from: () => ({
        upload: async (cesta: string, bajty: Uint8Array) => {
          stav.nahrate.set(cesta, bajty);
          return { error: null };
        },
        download: async (cesta: string) => {
          const b = stav.nahrate.get(cesta);
          return b
            ? { data: new Blob([b as any], { type: "application/pdf" }), error: null }
            : { data: null, error: { message: "not found" } };
        },
        list: async () => ({ data: [], error: null }),
      }),
    },
  };
  return { stav, supabaseAdmin };
});

const odoslane = vi.hoisted(() => [] as any[]);

vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: db.supabaseAdmin }));
vi.mock("./schvalovanie.server", () => ({ overOdoslanie: async () => {} }));
vi.mock("./datum-vystavenia.server", () => ({ overDatumPredOdoslanim: async () => {} }));
vi.mock("./platiaci.server", () => ({ jeFirmaPlatiaca: async () => false }));
vi.mock("./firma-obrazky.server", () => ({ stiahniObrazokFirmy: async () => null }));
vi.mock("./email-sablony.server", () => ({ sablonaPreDoklad: async () => null }));
vi.mock("./email-templates.server", () => ({
  getEmailTemplate: async () => ({ fromDb: false, subject: "", body: "" }),
}));
vi.mock("./webhook-trigger.server", () => ({
  triggerEvent: async () => {},
  invoicePayload: (x: any) => x,
}));
// Zachytené odoslanie — žiadny Resend ani SMTP.
vi.mock("./odoslanie-mailu.server", () => ({
  posliMailFirmy: async (_firma: string, mail: any) => {
    odoslane.push(mail);
    return { id: "zachytene" };
  },
}));

import { sendInvoiceEmail } from "./email.server";

const FIRMA = "11111111-1111-1111-1111-111111111111";
const FAKTURA = "22222222-2222-2222-2222-222222222222";

async function textPdf(b64: string) {
  const bajty = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  const pdfjs: any = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const doc = await pdfjs.getDocument({ data: bajty }).promise;
  const strana = await doc.getPage(1);
  const t = await strana.getTextContent();
  return t.items.map((x: any) => String(x.str)).join(" ").replace(/\s+/g, " ");
}

beforeEach(() => {
  process.env.RESEND_API_KEY = "test";
  odoslane.length = 0;
  db.stav.volania.length = 0;
  db.stav.nahrate.clear();
  db.stav.company = {
    id: FIRMA,
    name: "Vzorová firma s.r.o.",
    ico: "12345678",
    dic: "2121733614",
    ic_dph: "SK2121733614",
    street: "Hlavná 1",
    city: "Trnava",
    zip: "917 01",
    country: "SK",
    vat_payer: true,
    iban: "SK2909000000005220542779",
    invoice_vzhlad: "klasicky",
  };
  db.stav.invoice = {
    id: FAKTURA,
    company_id: FIRMA,
    invoice_number: "2026001",
    type: "regular",
    status: "issued",
    issue_date: "2026-12-09",
    delivery_date: "2026-12-09",
    due_date: "2026-12-23",
    variable_symbol: "2026001",
    payment_method: "bank_transfer",
    currency: "EUR",
    customer_name: "Odberateľ a.s.",
    customer_email: "odberatel@example.invalid",
    customer_country: "SK",
    subtotal: 100,
    vat_total: 23,
    total: 123,
    pdf_url: `${FIRMA}/${FAKTURA}.pdf`,
    pdf_source_hash: "stary-hash",
  };
  db.stav.items = [
    {
      name: "Služba",
      quantity: 1,
      unit: "ks",
      unit_price: 100,
      vat_rate: 23,
      subtotal: 100,
      vat_amount: 23,
      total: 123,
    },
  ];
});

describe("odoslanie faktúry e-mailom so zvoleným vzorom PDF", () => {
  it("príloha je vo zvolenom vzore, uložené PDF ani hash faktúry sa nemenia", async () => {
    await sendInvoiceEmail({ company_id: FIRMA, invoice_id: FAKTURA, vzor: "pasovy" });

    expect(odoslane).toHaveLength(1);
    const priloha = odoslane[0].attachments[0];
    expect(priloha.filename).toBe("2026001.pdf");
    // „Uhradené zálohami“ tlačí len vzor Farebné pásy (box „K úhrade“).
    expect(await textPdf(priloha.content)).toContain("Uhradené zálohami");

    // Kreslilo sa len do súboru jednorazového vzoru.
    expect([...db.stav.nahrate.keys()]).toEqual([`${FIRMA}/${FAKTURA}--vzor-pasovy.pdf`]);
    // Faktúra si nezapísala cestu ani hash jednorazového PDF.
    const zapisyFaktury = db.stav.volania.filter((v) => v.tabulka === "invoices" && v.op === "update");
    for (const z of zapisyFaktury) {
      expect(z.payload).not.toHaveProperty("pdf_url");
      expect(z.payload).not.toHaveProperty("pdf_source_hash");
    }
  });

  it("bez vzoru (alebo s predvoleným) ide príloha v predvolenom vzore firmy", async () => {
    await sendInvoiceEmail({ company_id: FIRMA, invoice_id: FAKTURA });
    await sendInvoiceEmail({ company_id: FIRMA, invoice_id: FAKTURA, vzor: "klasicky" });

    expect(odoslane).toHaveLength(2);
    for (const m of odoslane)
      expect(await textPdf(m.attachments[0].content)).not.toContain("Uhradené zálohami");
    expect([...db.stav.nahrate.keys()]).toEqual([`${FIRMA}/${FAKTURA}.pdf`]);
  });

  it("neznámy vzor sa ignoruje — predvolené PDF", async () => {
    await sendInvoiceEmail({ company_id: FIRMA, invoice_id: FAKTURA, vzor: "../nieco" });
    expect([...db.stav.nahrate.keys()]).toEqual([`${FIRMA}/${FAKTURA}.pdf`]);
  });
});
