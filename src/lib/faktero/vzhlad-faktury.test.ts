import { describe, expect, it, vi } from "vitest";
import { generateInvoicePdfBytes } from "./pdf-generator.server";
import {
  VZHLADY_FAKTURY,
  farbaZPixelov,
  parametreVzhladu,
  vzhladFaktury,
} from "./vzhlad-faktury";
import { jePlatiaci } from "./platiaci";
import { chybajuceUdajeFaktury } from "./chybajuce-udaje-faktury";
import { farbaVzoru, jeVzorSRozlozenim } from "./vzhlad-faktury";
import { sumaSlovom } from "./suma-slovom";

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
  it("deväť vzhľadov, neznámy a prázdny = moderný (dnešný vzhľad existujúcich firiem)", () => {
    expect(VZHLADY_FAKTURY.map((v) => v.kod)).toEqual([
      "klasicky",
      "moderny",
      "kompaktny",
      "ramikovy",
      "minimalisticky",
      "tabulkovy",
      "farebny",
      "pasovy",
      "prevzatie",
    ]);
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
    expect(a).toContain(":v9"); // VERZIA_SABLONY_PDF 9 (hlavička PAY by square verzia 0, 21. 12. 2026)
  });
});

/*
  Päť vzorov s vlastným rozložením (Tony 11. 12. 2026, pdf-vzory.server.ts) —
  povinné náležitosti, zálohová, dobropis, dlhá faktúra, prenesenie.
*/
const VZORY = ["ramikovy", "minimalisticky", "tabulkovy", "farebny", "pasovy", "prevzatie"] as const;
/** Popis stĺpca názvu položky v hlavičke tabuľky každého vzoru. */
const HLAVICKA_TABULKY: Record<(typeof VZORY)[number], RegExp> = {
  ramikovy: /Označenie dodávky/,
  minimalisticky: /Názov a popis položky/,
  tabulkovy: /Popis/,
  farebny: /Označenie dodávky/,
  pasovy: /Popis položky/,
  prevzatie: /Názov položky/,
};

async function obrazkovNaStrane(b: Uint8Array, strana = 1) {
  const pdfjs: any = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const doc = await pdfjs.getDocument({ data: b }).promise;
  const ops = await (await doc.getPage(strana)).getOperatorList();
  return ops.fnArray.filter((f: number) => f === pdfjs.OPS.paintImageXObject).length as number;
}

async function textyStran(b: Uint8Array) {
  const pdfjs: any = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const doc = await pdfjs.getDocument({ data: b }).promise;
  const out: string[] = [];
  for (let i = 1; i <= doc.numPages; i++)
    out.push(
      (await (await doc.getPage(i)).getTextContent()).items
        .map((x: any) => x.str)
        .join(" ")
        .replace(/\s+/g, " "),
    );
  return out;
}

describe("päť vzorov s vlastným rozložením", () => {
  it("kódy, názvy a popisy; bez názvov cudzích programov a služieb", async () => {
    for (const v of VZORY) {
      expect(vzhladFaktury(v)).toBe(v);
      expect(jeVzorSRozlozenim(v)).toBe(true);
      const z = VZHLADY_FAKTURY.find((x) => x.kod === v)!;
      expect(z.nazov.length).toBeGreaterThan(3);
      expect(z.popis.length).toBeGreaterThan(20);
    }
    expect(jeVzorSRozlozenim("moderny")).toBe(false);
    const { readFileSync } = await import("node:fs");
    const zdroj = [
      JSON.stringify(VZHLADY_FAKTURY),
      readFileSync(new URL("./pdf-vzory.server.ts", import.meta.url), "utf8"),
    ]
      .join(" ")
      .toLowerCase();
    for (const z of ["pohoda", "kros", "money", "superfakt", "idoklad", "maxiticket", "paliera"])
      expect(zdroj, z).not.toContain(z);
  });

  it("farba vzoru: vlastná farba firmy má prednosť, predvolená zelená dá farbu predlohy", () => {
    expect(farbaVzoru("farebny", "#AA0000")).toBe("#AA0000");
    expect(farbaVzoru("farebny", "#0F7A4D")).toBe("#19A7D6");
    expect(farbaVzoru("pasovy", null)).toBe("#4F86CF");
    expect(farbaVzoru("prevzatie", "#0F7A4D")).toBe("#1F3A5F");
    expect(farbaVzoru("ramikovy", "#0F7A4D")).toBe("#0F7A4D");
  });

  for (const v of VZORY) {
    it(`${v}: faktúra má povinné náležitosti, rozpis DPH, QR a značku`, async () => {
      const b = await generateInvoicePdfBytes(
        vstup({
          invoice_vzhlad: v,
          registracia_text: "Obchodný register Okresného súdu Trnava, oddiel Sro, vložka 1/T",
          swift: "GIBASKBX",
        }),
      );
      const r = await rozober(b.slice());
      expect(r.pocetStran, v).toBe(1);
      expect(r.cely).toMatch(/faktúra/i);
      for (const s of [
        "2026001",
        "Vzorová firma",
        "12345678",
        "2121733614",
        "SK2121733614",
        "Odberateľ a.s.",
        "Okresného súdu Trnava",
        "23. 12. 2026",
        "246,00",
        "46,00",
        "faktero.sk",
        "Strana 1 / 1",
      ])
        expect(r.cely, `${v}: ${s}`).toContain(s);
      expect(r.cely.replace(/\s/g, ""), v).toContain("SK2909000000005220542779");
      expect(await obrazkovNaStrane(b), v).toBeGreaterThan(0);
    });

    it(`${v}: zálohová faktúra má nadpis, vetu o daňovom doklade a QR`, async () => {
      const z = vstup({ invoice_vzhlad: v });
      z.invoice.type = "proforma";
      const b = await generateInvoicePdfBytes(z);
      const r = await rozober(b.slice());
      expect(r.cely, v).toMatch(/zálohová faktúra/i);
      expect(r.cely, v).toContain("nie je daňovým dokladom");
      expect(r.cely, v).toContain("246,00");
      expect(await obrazkovNaStrane(b), v).toBeGreaterThan(0);
    });

    it(`${v}: dobropis bez mínusov a bez QR, s odkazom na opravovanú faktúru`, async () => {
      const d = vstup({ invoice_vzhlad: v });
      d.invoice.type = "credit_note";
      d.invoice.opravuje_cislo = "2026000";
      d.invoice.total = -246;
      d.invoice.subtotal = -200;
      d.invoice.vat_total = -46;
      d.items = d.items.map((x: any) => ({ ...x, quantity: -1, subtotal: -100, vat_amount: -23, total: -123 }));
      const b = await generateInvoicePdfBytes(d);
      const r = await rozober(b.slice());
      expect(r.cely, v).toMatch(/dobropis/i);
      expect(r.cely, v).toContain("2026000");
      expect(r.cely, v).toContain("246,00");
      expect(r.cely, v).not.toMatch(/-\s?246/);
      expect(await obrazkovNaStrane(b), v).toBe(0);
    });

    it(`${v}: 30 položiek — hlavička tabuľky na každej strane s položkami, súčet na poslednej`, async () => {
      const b = await generateInvoicePdfBytes(vstup({ invoice_vzhlad: v }, {}, 30));
      const strany = await textyStran(b);
      expect(strany.length, v).toBeGreaterThan(1);
      strany.forEach((text, i) => {
        if (/Služba \d/.test(text)) expect(text, `${v} strana ${i + 1}`).toMatch(HLAVICKA_TABULKY[v]);
        expect(text).toContain(`Strana ${i + 1} / ${strany.length}`);
      });
      const vsetko = strany.join(" ");
      for (let i = 1; i <= 30; i++) expect(vsetko, `${v}: Služba ${i}`).toMatch(new RegExp(`Služba ${i}(?!\\d)`));
      expect(strany[strany.length - 1]).toMatch(/3\s690,00/);
    }, 60_000);

    it(`${v}: prenesenie daňovej povinnosti je na prvej strane aj pri dlhej faktúre`, async () => {
      for (const pocet of [2, 30]) {
        const rc = vstup({ invoice_vzhlad: v }, {}, pocet);
        rc.invoice.reverse_charge = true;
        rc.invoice.reverse_charge_type = "tuzemsko";
        rc.invoice.vat_total = 0;
        rc.invoice.total = 100 * pocet;
        rc.items = rc.items.map((x: any) => ({ ...x, vat_amount: 0, total: 100 }));
        const strany = await textyStran(await generateInvoicePdfBytes(rc));
        expect(strany[0], `${v} ${pocet}`).toContain("Prenesenie daňovej povinnosti");
      }
    }, 60_000);

    it(`${v}: uhradená faktúra – dodací list, cenová ponuka`, async () => {
      const u = vstup({ invoice_vzhlad: v });
      u.invoice.status = "paid";
      u.invoice.paid_at = "2026-12-15";
      u.invoice.dodaci_list = true;
      const bu = await generateInvoicePdfBytes(u);
      const ru = await rozober(bu.slice());
      expect(ru.cely, v).toMatch(/dodací list/i);
      expect(ru.cely, v).toContain("Prevzal");
      expect(ru.cely, v).toContain("15. 12. 2026");
      expect(await obrazkovNaStrane(bu), v).toBe(0);
      const p = await rozober(
        await generateInvoicePdfBytes(
          vstup(
            { invoice_vzhlad: v },
            { documentLabel: "CENOVÁ PONUKA", hidePayment: true, metaOverride: [["Platnosť do", "31. 12. 2026"]] },
          ),
        ),
      );
      expect(p.cely, v).toMatch(/cenová ponuka/i);
      expect(p.cely, v).toContain("31. 12. 2026");
    });
  }

  it("farebné vzory berú farbu firmy, čierno-biele nie", async () => {
    for (const v of ["farebny", "pasovy", "minimalisticky", "prevzatie"])
      expect((await rozober(await generateInvoicePdfBytes(vstup({ invoice_vzhlad: v })))).farby, v).toContain(
        ACCENT.toLowerCase(),
      );
    for (const v of ["ramikovy", "tabulkovy"])
      expect((await rozober(await generateInvoicePdfBytes(vstup({ invoice_vzhlad: v })))).farby, v).not.toContain(
        ACCENT.toLowerCase(),
      );
  });

  it("jednorazový vzor (vzhlad vo vstupe) prebije predvolený, neznámy sa ignoruje", async () => {
    const pasovy = await rozober(
      await generateInvoicePdfBytes(vstup({ invoice_vzhlad: "klasicky" }, { vzhlad: "pasovy" })),
    );
    expect(pasovy.cely).toContain("Uhradené zálohami");
    const klasicky = await rozober(await generateInvoicePdfBytes(vstup({ invoice_vzhlad: "klasicky" })));
    const nezmysel = await rozober(
      await generateInvoicePdfBytes(vstup({ invoice_vzhlad: "klasicky" }, { vzhlad: "nieco" })),
    );
    expect(klasicky.cely).not.toContain("Uhradené zálohami");
    expect(nezmysel.cely).toBe(klasicky.cely);
  });

  it("PDF jednorazového vzoru má vlastnú cestu — nikdy neprepíše uložené PDF", async () => {
    const { invoicePdfPath, invoicePdfPathVzoru } = await import("./invoice-pdf.server");
    const a = invoicePdfPath("firma", "fa");
    const b = invoicePdfPathVzoru("firma", "fa", "pasovy");
    expect(b).not.toBe(a);
    expect(b).toBe("firma/fa--vzor-pasovy.pdf");
    expect(invoicePdfPathVzoru("firma", "fa", "../X/y")).toBe("firma/fa--vzor-y.pdf");
  });

  it("suma slovom po slovensky", () => {
    expect(sumaSlovom(2547)).toBe("dvetisíc päťstoštyridsaťsedem eur");
    expect(sumaSlovom(1)).toBe("jeden eur");
    expect(sumaSlovom(1000)).toBe("tisíc eur");
    expect(sumaSlovom(15912.18)).toBe("pätnásťtisíc deväťstodvanásť eur 18/100");
    expect(sumaSlovom(2_000_000)).toBe("dva milióny eur");
    expect(sumaSlovom(0)).toBe("nula eur");
  });
});

describe("chýbajúce údaje na faktúre", () => {
  const plna = {
    ...firma,
    registracia_text: "Obchodný register Okresného súdu Trnava, oddiel Sro, vložka 1/T",
    email: "info@vzor.sk",
    logo_url: "x/logo.png",
    stamp_url: "x/stamp.png",
  };
  it("vyplnená firma nemá nič", () => {
    expect(chybajuceUdajeFaktury(plna)).toEqual([]);
  });
  it("platiteľ bez IČ DPH, s.r.o. bez zápisu, bez účtu, kontaktu, loga a pečiatky", () => {
    const kody = chybajuceUdajeFaktury({
      ...plna,
      ic_dph: "",
      registracia_text: "",
      iban: null,
      email: "",
      logo_url: null,
      stamp_url: null,
    }).map((u) => u.kod);
    expect(kody).toEqual(["ic_dph", "zapis", "ucet", "kontakt", "logo", "peciatka"]);
  });
  it("účet v zozname účtov stačí, neplatiteľ IČ DPH nepotrebuje", () => {
    const kody = chybajuceUdajeFaktury({ ...plna, iban: null, ic_dph: null, vat_payer: false }, true).map(
      (u) => u.kod,
    );
    expect(kody).toEqual([]);
  });
  it("každá položka má odkaz, kde sa dopĺňa", () => {
    for (const u of chybajuceUdajeFaktury({ name: "Nová s.r.o.", registracia_text: "", vat_payer: true }))
      expect("to" in u.kde ? u.kde.to : u.kde.kotva).toBeTruthy();
  });
});

/*
  Vzor „Klasický s prevzatím“ (Tony 15. 12. 2026) — logo v strede, kontakty
  v hlavičke, dva podpisy a veta o prevzatí podľa toho, čo sa fakturuje.
*/
describe("vzor Klasický s prevzatím", () => {
  it("druh plnenia: sklad a jednotky tovaru = tovar, jednotky služby = služba, inak oboje", async () => {
    const { druhPlnenia } = await import("./druh-plnenia");
    expect(druhPlnenia([{ unit: "bal." }, { unit: "ks" }, { unit: "rol." }])).toBe("tovar");
    expect(druhPlnenia([{ unit: "ks", stock_item_id: "x" }])).toBe("tovar");
    expect(druhPlnenia([{ unit: "hod" }, { unit: "mesiac" }, { unit: "Paušál" }])).toBe("sluzba");
    expect(druhPlnenia([{ unit: "kg" }, { unit: "h" }])).toBe("oboje");
    // „ks“ dáva formulár predvolene aj službám — sama nič nehovorí.
    expect(druhPlnenia([{ unit: "ks" }])).toBe("oboje");
    expect(druhPlnenia([{ unit: "hod" }, { unit: "ks" }])).toBe("oboje");
    expect(druhPlnenia([])).toBe("oboje");
  });

  const veta = async (items: Record<string, unknown>[], extra: (v: any) => void = () => {}) => {
    const v = vstup({ invoice_vzhlad: "prevzatie" }, {}, items.length);
    v.items = v.items.map((x: any, i: number) => ({ ...x, ...items[i] }));
    extra(v);
    return (await rozober(await generateInvoicePdfBytes(v))).cely;
  };

  it("veta o prevzatí nad podpisom odberateľa podľa položiek, preložená", async () => {
    expect(await veta([{ unit: "bal." }, { unit: "ks" }])).toContain(
      "Podpisom odberateľ potvrdzuje prevzatie tovaru v požadovanej kvalite.",
    );
    expect(await veta([{ unit: "hod" }, { unit: "mesiac" }])).toContain(
      "Podpisom odberateľ potvrdzuje prevzatie služby v dohodnutej kvalite.",
    );
    const oboje = await veta([{ unit: "ks" }, { unit: "ks" }]);
    expect(oboje).toContain("prevzatie tovaru v požadovanej kvalite a služby v dohodnutej kvalite.");
    for (const s of ["Vyhotovil / pečiatka a podpis dodávateľa", "Prevzal / pečiatka a podpis odberateľa", "Dátum prevzatia"])
      expect(oboje).toContain(s);
    expect(await veta([{ unit: "kg" }], (v) => (v.invoice.language = "cs"))).toContain(
      "Podpisem odběratel potvrzuje převzetí zboží v požadované kvalitě.",
    );
    expect(await veta([{ unit: "hod" }], (v) => (v.invoice.language = "de"))).toContain(
      "die Abnahme der Leistung in der vereinbarten Qualität",
    );
    expect(await veta([{ unit: "hod" }], (v) => (v.invoice.language = "en"))).toContain(
      "receipt of the service in the agreed quality",
    );
    // Zálohová faktúra nie je prevzatie plnenia — veta sa nekreslí, podpisy áno.
    const zal = await veta([{ unit: "kg" }], (v) => (v.invoice.type = "proforma"));
    expect(zal).not.toContain("potvrdzuje prevzatie");
    expect(zal).toContain("Prevzal / pečiatka a podpis odberateľa");
  });

  it("kontakty dodávateľa v hlavičke aj v pätičke, logo len keď je", async () => {
    const v = vstup({ invoice_vzhlad: "prevzatie", email: "info@vzor.sk", phone: "+421 900 123 456", website: "www.vzor.sk" });
    const r = await rozober(await generateInvoicePdfBytes(v));
    for (const s of ["info@vzor.sk", "+421 900 123 456", "www.vzor.sk"])
      expect(r.cely.split(s).length - 1, s).toBeGreaterThanOrEqual(2);
    expect(r.cely).toContain("CELKOM K ÚHRADE");
  });
});
