import { describe, expect, it, vi } from "vitest";
import { generateInvoicePdfBytes } from "./pdf-generator.server";
import {
  VZHLADY_FAKTURY,
  farbaZPixelov,
  parametreVzhladu,
  vzhladFaktury,
} from "./vzhlad-faktury";
import { jePlatiaci } from "./platiaci";

vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: {} }));
// PDF sa kreslí veľakrát — pri celej sade pod záťažou 5 s nestačí.
vi.setConfig({ testTimeout: 30_000 });

/*
  Vzhľad dokladov (Tony 9. 12. 2026): bez zelenej čiary hore, bez loga nič
  vľavo hore, tri vzhľady a značka Faktero len vo verzii zadarmo.
*/

const ACCENT = "#AA0000";
const firma = {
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
  invoice_accent_color: ACCENT,
};

function vstup(company: Record<string, unknown>, extra: Record<string, unknown> = {}, pocet = 2) {
  const items = Array.from({ length: pocet }, (_, i) => ({
    name: `Služba ${i + 1}`,
    quantity: 1,
    unit: "ks",
    unit_price: 100,
    vat_rate: 23,
    subtotal: 100,
    vat_amount: 23,
    total: 123,
  }));
  return {
    company: { ...firma, ...company },
    vystavil: "Ján Novák",
    invoice: {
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
      customer_country: "SK",
      subtotal: 100 * pocet,
      vat_total: 23 * pocet,
      total: 123 * pocet,
    },
    items,
    ...extra,
  } as any;
}

async function rozober(b: Uint8Array) {
  const pdfjs: any = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const doc = await pdfjs.getDocument({ data: b }).promise;
  const strana = await doc.getPage(1);
  const text = await strana.getTextContent();
  const ops = await strana.getOperatorList();
  const farby: string[] = [];
  let prvyText = -1;
  ops.fnArray.forEach((f: number, i: number) => {
    if (f === pdfjs.OPS.setFillRGBColor || f === pdfjs.OPS.setStrokeRGBColor)
      farby.push(String(ops.argsArray[i][0]).toLowerCase());
    if (f === pdfjs.OPS.showText && prvyText < 0) prvyText = farby.length;
  });
  const polozky = text.items.map((x: any) => ({ str: String(x.str), x: x.transform[4], y: x.transform[5], h: x.transform[0] }));
  return {
    pocetStran: doc.numPages as number,
    polozky,
    cely: polozky.map((p: any) => p.str).join(" ").replace(/\s+/g, " "),
    farby,
    /** Farby nastavené pred prvým textom (nadpisom) — tam bola zelená čiara. */
    farbyPredNadpisom: farby.slice(0, Math.max(0, prvyText - 1)),
  };
}

describe("vzhlad-faktury — parametre", () => {
  it("tri vzhľady, neznámy a prázdny = moderný (dnešný vzhľad existujúcich firiem)", () => {
    expect(VZHLADY_FAKTURY.map((v) => v.kod)).toEqual(["klasicky", "moderny", "kompaktny"]);
    expect(vzhladFaktury(null)).toBe("moderny");
    expect(vzhladFaktury("nieco")).toBe("moderny");
    expect(vzhladFaktury("kompaktny")).toBe("kompaktny");
  });

  it("klasický je bez farby, moderný má väčšiu sumu, kompaktný menšie položky a pásik", () => {
    const k = parametreVzhladu("klasicky");
    const m = parametreVzhladu("moderny");
    const c = parametreVzhladu("kompaktny");
    expect(k.farebny).toBe(false);
    expect(k.sumaPlnyRamik).toBe(false);
    expect(m.farebny).toBe(true);
    expect(m.sumaVelkost).toBeGreaterThan(k.sumaVelkost);
    expect(c.hlavickaVPasiku).toBe(true);
    expect(c.polozkaNazov).toBeLessThan(m.polozkaNazov);
    expect(c.riadokMin).toBeLessThan(m.riadokMin);
  });

  it("farba z loga: sýty odtieň, biele pozadie a čierny text sa ignorujú", () => {
    const px: number[] = [];
    for (let i = 0; i < 100; i++) px.push(255, 255, 255, 255);
    for (let i = 0; i < 50; i++) px.push(0, 0, 0, 255);
    for (let i = 0; i < 40; i++) px.push(30, 64, 175, 255);
    expect(farbaZPixelov(px)).toBe("#1E40AF");
    expect(farbaZPixelov([255, 255, 255, 255])).toBeNull();
  });
});

describe("PDF — hlavička", () => {
  it("bez loga nie je vľavo hore nič (názov firmy len v rámiku Dodávateľ)", async () => {
    for (const v of ["klasicky", "moderny", "kompaktny"]) {
      const r = await rozober(await generateInvoicePdfBytes(vstup({ invoice_vzhlad: v })));
      const nazvy = r.polozky.filter((p: any) => p.str.includes("Vzorová firma"));
      expect(nazvy.length, v).toBe(1);
      // Nad rámikmi (horných ~90 bodov strany) je len nadpis a číslo vpravo.
      const hore = r.polozky.filter((p: any) => p.y > 760 && p.str.trim());
      expect(hore.every((p: any) => p.x > 250), v).toBe(true);
    }
  });

  it("zelená (akcentová) čiara nad hlavičkou nie je v žiadnom vzhľade", async () => {
    for (const v of ["klasicky", "moderny", "kompaktny"]) {
      const r = await rozober(await generateInvoicePdfBytes(vstup({ invoice_vzhlad: v })));
      expect(r.farbyPredNadpisom, v).not.toContain(ACCENT.toLowerCase());
    }
  });
});

describe("PDF — výber vzhľadu", () => {
  it("klasický nepoužije farbu akcentu nikde, moderný a kompaktný áno", async () => {
    const k = await rozober(await generateInvoicePdfBytes(vstup({ invoice_vzhlad: "klasicky" })));
    const m = await rozober(await generateInvoicePdfBytes(vstup({ invoice_vzhlad: "moderny" })));
    const c = await rozober(await generateInvoicePdfBytes(vstup({ invoice_vzhlad: "kompaktny" })));
    expect(k.farby).not.toContain(ACCENT.toLowerCase());
    expect(m.farby).toContain(ACCENT.toLowerCase());
    expect(c.farby).toContain(ACCENT.toLowerCase());
  });

  it("firma bez nastavenia (NULL) sa kreslí ako moderný", async () => {
    const n = await rozober(await generateInvoicePdfBytes(vstup({ invoice_vzhlad: null })));
    const m = await rozober(await generateInvoicePdfBytes(vstup({ invoice_vzhlad: "moderny" })));
    expect(n.farby).toEqual(m.farby);
  });

  it("moderný má väčšiu sumu na úhradu ako klasický", async () => {
    const vyska = async (v: string) => {
      const r = await rozober(await generateInvoicePdfBytes(vstup({ invoice_vzhlad: v })));
      return Math.max(...r.polozky.filter((p: any) => /246,00/.test(p.str)).map((p: any) => p.h));
    };
    expect(await vyska("moderny")).toBeGreaterThan(await vyska("klasicky"));
  });

  it("kompaktný zmestí viac položiek na jednu stranu", async () => {
    const strany = async (v: string, n: number) =>
      (await rozober(await generateInvoicePdfBytes(vstup({ invoice_vzhlad: v }, {}, n)))).pocetStran;
    // Najmenší počet položiek, pri ktorom klasický pretečie na druhú stranu.
    let n = 10;
    while ((await strany("klasicky", n)) === 1) n++;
    expect(await strany("kompaktny", n)).toBe(1);
    expect(await strany("kompaktny", n + 3)).toBe(1);
  }, 60_000);

  it("vzhľad platí aj pre cenovú ponuku a zálohovú faktúru", async () => {
    const ponuka = await rozober(
      await generateInvoicePdfBytes(
        vstup({ invoice_vzhlad: "klasicky" }, { documentLabel: "CENOVÁ PONUKA", hidePayment: true }),
      ),
    );
    expect(ponuka.cely).toContain("CENOVÁ PONUKA");
    expect(ponuka.farby).not.toContain(ACCENT.toLowerCase());
    const z = vstup({ invoice_vzhlad: "klasicky" });
    z.invoice.type = "proforma";
    expect((await rozober(await generateInvoicePdfBytes(z))).farby).not.toContain(ACCENT.toLowerCase());
  });
});

describe("značka „Vystavené cez Faktero“", () => {
  it("verzia zadarmo ju má, platiaca firma nie", async () => {
    const zadarmo = await rozober(await generateInvoicePdfBytes(vstup({})));
    const plati = await rozober(await generateInvoicePdfBytes(vstup({}, { bezZnackyFaktero: true })));
    expect(zadarmo.cely).toContain("faktero.sk");
    expect(plati.cely).not.toContain("Faktero");
    expect(plati.cely).not.toContain("faktero.sk");
  });

  it("vlastný text pätičky sa tlačí aj platiacej firme", async () => {
    const r = await rozober(
      await generateInvoicePdfBytes(vstup({ invoice_footer: "Ďakujeme za dôveru" }, { bezZnackyFaktero: true })),
    );
    expect(r.cely).toContain("Ďakujeme za dôveru");
  });

  it("jePlatiaci: len aktívne platené predplatné", () => {
    expect(jePlatiaci({ status: "active", plan: "premium" })).toBe(true);
    expect(jePlatiaci({ status: "past_due", plan: "enterprise" })).toBe(true);
    expect(jePlatiaci({ status: "trialing", plan: "premium" })).toBe(false);
    expect(jePlatiaci({ status: "active", plan: "starter" })).toBe(false);
    expect(jePlatiaci({ status: "active", plan: "premium", free_forever: true })).toBe(true); // Patrik 9. 12.: zadarmo navždy = bez značky
    expect(jePlatiaci({ status: "active", plan: "starter", is_post_trial_free: true })).toBe(false);
    expect(jePlatiaci({ status: "cancelled", plan: "premium" })).toBe(false);
    expect(jePlatiaci(null)).toBe(false);
  });

  it("hash PDF sa zmení, keď firma začne platiť", async () => {
    const { hashSVerziou } = await import("./invoice-pdf.server");
    const a = hashSVerziou("abc", { type: "regular" }, null, false);
    const b = hashSVerziou("abc", { type: "regular" }, null, true);
    expect(a).not.toBe(b);
    expect(a).toContain(":v7");
  });
});
