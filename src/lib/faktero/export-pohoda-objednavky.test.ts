/*
  Export objednávok do Pohody (`ord:order`) — prijaté (receivedOrder) aj
  vydané (issuedOrder). Každá objednávka z balíka sa overí proti oficiálnej
  schéme Stormware `order.xsd` (src/lib/faktero/schemy/pohoda, ako ostatné
  agendy v export-pohoda-xsd-vsetko.test.ts) a celý balík proti `data.xsd`
  (e2e/schemy/pohoda). Výstup sa porovná so zlatou vzorkou bajt po bajte.

  Vzorky objednávok ZATIAĽ NIE SÚ OVERENÉ importom do skutočnej POHODY
  (na rozdiel od pohoda-zlate-vzorky.test.ts) — pred prvým ostrým použitím
  ich naimportovať do kópie účtovnej jednotky a potom prípadne
  `npx vitest run src/lib/faktero/export-pohoda-objednavky.test.ts -u`.
*/
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { XmlDocument, XsdValidator } from "libxml2-wasm";
import { xmlRegisterFsInputProviders } from "libxml2-wasm/lib/nodejs.mjs";
import { buildPohodaOrdersXml, idObjednavkyPohody, type ObjednavkaPrePohodu } from "./export.server";

xmlRegisterFsInputProviders();

let validatorObjednavok: XsdValidator | null = null;
function chybySchemy(xml: string): string[] {
  if (!validatorObjednavok) {
    const url = new URL("./schemy/pohoda/order.xsd", import.meta.url);
    validatorObjednavok = XsdValidator.fromDoc(XmlDocument.fromBuffer(readFileSync(url), { url: url.href }));
  }
  const ns = [
    ...new Set([...xml.matchAll(/xmlns:(\w+)="([^"]+)"/g)].map((m) => `xmlns:${m[1]}="${m[2]}"`)),
  ];
  const chyby: string[] = [];
  const polozky = [...xml.matchAll(/<dat:dataPackItem\b[^>]*>([\s\S]*?)<\/dat:dataPackItem>/g)];
  if (!polozky.length) chyby.push("balík je prázdny");
  for (const m of polozky) {
    const vnutro = m[1].trim();
    if (!vnutro.startsWith("<ord:order")) {
      chyby.push(`neočakávaná agenda ${vnutro.slice(0, 30)}`);
      continue;
    }
    const doc = XmlDocument.fromString(vnutro.replace(/^<(\w+:\w+)\b/, `<$1 ${ns.join(" ")}`));
    try {
      validatorObjednavok.validate(doc);
    } catch (e: any) {
      chyby.push(`${String(e?.message ?? e)} ${JSON.stringify(e?.details ?? "").slice(0, 400)}`);
    } finally {
      doc.dispose();
    }
  }
  return chyby;
}

const XML_LIB = "../../../e2e/lib/xml.mjs";
async function chybaCelehoBaliku(xml: string): Promise<string | null> {
  const { overXsd, SCHEMY } = await import(/* @vite-ignore */ XML_LIB);
  return overXsd(xml, SCHEMY.pohoda);
}

async function vzorka(nazov: string, xml: string) {
  expect(chybySchemy(xml)).toEqual([]);
  expect(await chybaCelehoBaliku(xml)).toBeNull();
  await expect(xml).toMatchFileSnapshot(`./__pohoda-vzorky__/${nazov}.xml`);
}

const firma = { id: "firma-1", name: "Tobify s. r. o.", ico: "12345678", country: "SK" };
const odberatel = {
  id: "c1",
  name: "Odberateľ s. r. o.",
  street: "Hlavná 1",
  city: "Nitra",
  zip: "94901",
  country: "SK",
  ico: "87654321",
  dic: "2020202020",
  ic_dph: "SK2020202020",
  email: "nakup@odberatel.sk",
};

const prijata: ObjednavkaPrePohodu = {
  druh: "prijata",
  objednavka: {
    id: "11111111-1111-4111-8111-111111111111",
    order_number: "OP20260001",
    order_date: "2026-12-17",
    requested_date: "2026-12-24",
    customer_order_number: "PO-77",
    customer_id: "c1",
    customer_name: "Odberateľ s. r. o.",
    customer_ico: "87654321",
    currency: "EUR",
    status: "confirmed",
    note: "Dodať do skladu B",
  },
  polozky: [
    { name: "Skrutka M8", quantity: 100, unit: "ks", unit_price: 0.12, vat_rate: 23, position: 1, stock_item_id: "s1", sku: "SKR-M8" },
    { name: "Montáž", quantity: 2.5, unit: "h", unit_price: 30, vat_rate: 23, position: 2, description: "Na mieste" },
    { name: "Kniha", quantity: 1, unit: "ks", unit_price: 10, vat_rate: 5, position: 3 },
  ],
  partner: odberatel,
};

const vydana: ObjednavkaPrePohodu = {
  druh: "vydana",
  objednavka: {
    id: "22222222-2222-4222-8222-222222222222",
    order_number: "OV20260001",
    order_date: "2026-12-17",
    expected_date: "2027-01-05",
    supplier_id: "d1",
    supplier_name: "Dodávateľ a. s.",
    currency: "EUR",
    status: "sent",
  },
  polozky: [
    { name: "Skrutka M8", quantity: 1000, unit: "ks", unit_price: 0.08, vat_rate: 23, position: 1, stock_item_id: "s1", sku: "SKR-M8" },
    { name: "Doprava", quantity: 1, unit_price: 15, vat_rate: 23, position: 2 },
  ],
  partner: { id: "d1", name: "Dodávateľ a. s.", city: "Žilina", country: "SK", ico: "11223344" },
};

describe("Export objednávok do Pohody (ord:order)", () => {
  it("prijatá objednávka bez skladu v Pohode — všetko textové položky", async () => {
    const xml = buildPohodaOrdersXml({ company: firma, objednavky: [prijata] });
    expect(xml).toContain("<ord:orderType>receivedOrder</ord:orderType>");
    expect(xml).toContain("<typ:numberRequested>OP20260001</typ:numberRequested>");
    expect(xml).toContain("<ord:numberOrder>PO-77</ord:numberOrder>");
    expect(xml).not.toContain("<ord:stockItem>");
    expect(xml).toContain("<ord:code>SKR-M8</ord:code>");
    // Súhrn: 23 % = 12 + 75 = 87 → DPH 2,76 + 17,25; 5 % (SK od 2025 tretia
    // priehradka, 19 % je znížená) = 10 → 0,50.
    expect(xml).toContain("<typ:priceHigh>87.00</typ:priceHigh>");
    expect(xml).toContain("<typ:priceHighVAT>20.01</typ:priceHighVAT>");
    expect(xml).toContain("<typ:price3>10.00</typ:price3>");
    expect(xml).toContain("<typ:price3VAT>0.50</typ:price3VAT>");
    expect(xml).toContain("<typ:priceLow>0.00</typ:priceLow>");
    await vzorka("objednavka-01-prijata", xml);
  });

  it("vydaná objednávka so skladom — karta podľa kódu zásoby, inak textová položka", async () => {
    const xml = buildPohodaOrdersXml({
      company: firma,
      objednavky: [vydana],
      nastavenia: { sklad: "HLAVNY" } as any,
    });
    expect(xml).toContain("<ord:orderType>issuedOrder</ord:orderType>");
    expect(xml).toContain("<ord:dateDelivery>2027-01-05</ord:dateDelivery>");
    expect(xml).not.toContain("<ord:numberOrder>");
    expect(xml.match(/<ord:stockItem>/g)?.length).toBe(1);
    expect(xml).toContain("<typ:store><typ:ids>HLAVNY</typ:ids></typ:store>");
    expect(xml).toContain("<typ:ids>SKR-M8</typ:ids>");
    await vzorka("objednavka-02-vydana-sklad", xml);
  });

  it("karty posiela Faktero — odkaz na zásobu cez extId (ako príjemky a výdajky)", async () => {
    const xml = buildPohodaOrdersXml({
      company: firma,
      objednavky: [vydana],
      nastavenia: { sklad: "HLAVNY" } as any,
      skladKartyZFaktera: true,
    });
    expect(xml).toMatch(/<typ:stockItem>\s*<typ:extId>\s*<typ:ids>s1<\/typ:ids>/);
    expect(chybySchemy(xml)).toEqual([]);
  });

  it("karta bez kódu, ktorú Faktero neposiela, ide ako textová položka", () => {
    const bezKodu = { ...vydana, polozky: [{ ...vydana.polozky[0], sku: null }] };
    const xml = buildPohodaOrdersXml({ company: firma, objednavky: [bezKodu], nastavenia: { sklad: "HLAVNY" } as any });
    expect(xml).not.toContain("<ord:stockItem>");
    expect(chybySchemy(xml)).toEqual([]);
  });

  it("cudzia mena: položky vo foreignCurrency, súhrn s menou; CZ firma s CZ sadzbami", async () => {
    const xml = buildPohodaOrdersXml({
      company: { ...firma, country: "CZ" },
      objednavky: [
        {
          ...prijata,
          objednavka: { ...prijata.objednavka, currency: "EUR" },
          polozky: [{ name: "Služba", quantity: 1, unit_price: 100, vat_rate: 21, position: 1 }],
        },
      ],
    });
    expect(xml).toContain("<ord:foreignCurrency>");
    expect(xml).toContain("<typ:currency><typ:ids>EUR</typ:ids></typ:currency>");
    expect(xml).toContain("<ord:rateVAT>high</ord:rateVAT>");
    expect(xml).toContain("<typ:priceSum>121.00</typ:priceSum>");
    await vzorka("objednavka-03-cudzia-mena-cz", xml);
  });

  it("viac objednávok v jednom balíku, id položky dávky podľa druhu", () => {
    const xml = buildPohodaOrdersXml({ company: firma, objednavky: [prijata, { ...prijata, objednavka: { ...prijata.objednavka, id: "x2", order_number: "OP20260002" } }] });
    expect(xml.match(/<dat:dataPackItem /g)?.length).toBe(2);
    expect(xml).toContain(`id="${idObjednavkyPohody("prijata", prijata.objednavka.id)}"`);
    expect(idObjednavkyPohody("vydana", "abc")).toBe("OV-abc");
    expect(chybySchemy(xml)).toEqual([]);
  });

  it("neplatiteľ (0 %) — položky bez DPH v priceNone", () => {
    const xml = buildPohodaOrdersXml({
      company: firma,
      objednavky: [{ ...vydana, polozky: [{ name: "Tovar", quantity: 2, unit_price: 5, vat_rate: 0, position: 1 }] }],
    });
    expect(xml).toContain("<ord:rateVAT>none</ord:rateVAT>");
    expect(xml).toContain("<typ:priceNone>10.00</typ:priceNone>");
    expect(chybySchemy(xml)).toEqual([]);
  });
});
