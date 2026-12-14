/**
 * Náhľad prijatej eFaktúry ako PDF.
 *
 * eFaktúra je XML (UBL, Peppol BIS 3) — človek ju chce vidieť ako faktúru. Keď
 * odosielateľ priložil PDF (AdditionalDocumentReference s EmbeddedDocumentBinaryObject
 * application/pdf), ukáže sa jeho PDF. Inak sa faktúra z XML vykreslí tým istým
 * generátorom ako vystavené faktúry: dodávateľ z AccountingSupplierParty,
 * odberateľ z AccountingCustomerParty, položky z InvoiceLine / CreditNoteLine.
 */
import { XMLParser } from "fast-xml-parser";

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@",
  removeNSPrefix: true,
  textNodeName: "#text",
  parseTagValue: false,
});

const pole = <T>(v: T | T[] | undefined | null): T[] =>
  v == null ? [] : Array.isArray(v) ? v : [v];
const txt = (v: any): string | null => {
  if (v == null) return null;
  if (typeof v === "object") return v["#text"] != null ? String(v["#text"]).trim() : null;
  const s = String(v).trim();
  return s || null;
};
const num = (v: any): number => {
  const n = Number(txt(v));
  return Number.isFinite(n) ? n : 0;
};

export type PrilohaEfaktury = {
  /** Poradie v XML — podľa neho sa príloha sťahuje. */
  index: number;
  id: string | null;
  nazov: string;
  mime: string | null;
  popis: string | null;
  /** Veľkosť po dekódovaní; `null` pri odkaze na externú adresu. */
  velkost: number | null;
  /** Externý odkaz (`ExternalReference/URI`), keď súbor nie je vložený. */
  odkaz: string | null;
};

function surovePrilohy(xml: string): { meta: PrilohaEfaktury; b64: string | null }[] {
  try {
    const d = parser.parse(xml);
    const koren = d.Invoice ?? d.CreditNote;
    return pole(koren?.AdditionalDocumentReference).map((ref: any, index: number) => {
      const obj = ref?.Attachment?.EmbeddedDocumentBinaryObject;
      const b64 = obj ? (txt(obj)?.replace(/\s/g, "") ?? null) : null;
      const id = txt(ref?.ID);
      const nazov = obj ? String(obj["@filename"] ?? "").trim() : "";
      return {
        meta: {
          index,
          id,
          nazov: nazov || id || `priloha-${index + 1}`,
          mime: obj ? String(obj["@mimeCode"] ?? "").toLowerCase() || null : null,
          popis: pole(ref?.DocumentDescription).map(txt).filter(Boolean).join(" ") || null,
          velkost: b64
            ? Math.floor((b64.length * 3) / 4) -
              (b64.endsWith("==") ? 2 : b64.endsWith("=") ? 1 : 0)
            : null,
          odkaz: txt(ref?.Attachment?.ExternalReference?.URI),
        },
        b64,
      };
    });
  } catch {
    return [];
  }
}

/** Všetky prílohy eFaktúry (BG-24) — bez obsahu, na zoznam v rozhraní. */
export function prilohyZXml(xml: string): PrilohaEfaktury[] {
  return surovePrilohy(xml).map((p) => p.meta);
}

/** Obsah jednej prílohy podľa poradia; `null`, keď nie je vložená. */
export function obsahPrilohy(
  xml: string,
  index: number,
): { meta: PrilohaEfaktury; bajty: Uint8Array } | null {
  const p = surovePrilohy(xml)[index];
  if (!p?.b64) return null;
  return { meta: p.meta, bajty: new Uint8Array(Buffer.from(p.b64, "base64")) };
}

const jePdf = (m: PrilohaEfaktury) =>
  m.mime === "application/pdf" || m.nazov.toLowerCase().endsWith(".pdf");

/**
 * Priložené PDF faktúry, ak ho odosielateľ poslal.
 *
 * Pri viacerých prílohách nemusí byť PDF faktúry prvé — výkaz prác alebo
 * dodací list býva tiež PDF. Prednosť má PDF, ktoré sa k faktúre hlási
 * (číslo dokladu, „faktúra/invoice/Rechnung" v názve alebo popise); inak prvé.
 */
export function prilozenePdf(xml: string): Uint8Array | null {
  const vsetky = surovePrilohy(xml).filter((p) => p.b64 && jePdf(p.meta));
  if (!vsetky.length) return null;
  let cislo = "";
  try {
    const d = parser.parse(xml);
    cislo = String(txt((d.Invoice ?? d.CreditNote)?.ID) ?? "").toLowerCase();
  } catch {
    /* bez čísla */
  }
  const hlasiSa = (m: PrilohaEfaktury) => {
    const t = `${m.nazov} ${m.popis ?? ""} ${m.id ?? ""}`.toLowerCase();
    const bezZnakov = (x: string) => x.replace(/[^a-z0-9]/g, "");
    return (
      (cislo && bezZnakov(t).includes(bezZnakov(cislo))) ||
      /fakt|invoice|rechnung|számla|szamla|dobropis|credit/.test(t)
    );
  };
  const vybrane = vsetky.find((p) => hlasiSa(p.meta)) ?? vsetky[0]!;
  return new Uint8Array(Buffer.from(vybrane.b64!, "base64"));
}

function strana(party: any) {
  const p = party?.Party ?? party;
  const adresa = p?.PostalAddress ?? {};
  const nazov =
    txt(p?.PartyLegalEntity?.RegistrationName) ?? txt(pole(p?.PartyName)[0]?.Name) ?? "—";
  const icDph =
    pole(p?.PartyTaxScheme)
      .map((x: any) => txt(x?.CompanyID))
      .find(Boolean) ?? null;
  const ico = txt(p?.PartyLegalEntity?.CompanyID) ?? txt(pole(p?.PartyIdentification)[0]?.ID);
  return {
    name: nazov,
    street:
      [txt(adresa.StreetName), txt(adresa.AdditionalStreetName)].filter(Boolean).join(", ") || null,
    city: txt(adresa.CityName),
    zip: txt(adresa.PostalZone),
    country: txt(adresa.Country?.IdentificationCode),
    ic_dph: icDph,
    // V UBL býva v PartyLegalEntity/CompanyID IČO; keď je to IČ DPH, IČO sa nevypíše.
    ico: ico && ico !== icDph ? ico.replace(/^\d{4}:/, "") : null,
    email: txt(p?.Contact?.ElectronicMail),
    phone: txt(p?.Contact?.Telephone),
  };
}

/** Údaje pre `generateInvoicePdfBytes` z UBL XML. */
export function ublNaPdfVstup(xml: string): { company: any; invoice: any; items: any[] } {
  const d = parser.parse(xml);
  const dobropis = Boolean(d.CreditNote);
  const k = d.Invoice ?? d.CreditNote;
  if (!k) throw new Error("XML nie je eFaktúra (UBL Invoice ani CreditNote).");

  const dod = strana(k.AccountingSupplierParty);
  const odb = strana(k.AccountingCustomerParty);
  const platba = pole(k.PaymentMeans)[0];
  const ucet = platba?.PayeeFinancialAccount;
  const total = k.LegalMonetaryTotal ?? {};
  const dan = pole(k.TaxTotal).find((t: any) => t?.TaxSubtotal) ?? pole(k.TaxTotal)[0];
  const riadky = pole(dobropis ? k.CreditNoteLine : k.InvoiceLine);
  const mena = txt(k.DocumentCurrencyCode) ?? "EUR";

  const items = riadky.map((r: any, i: number) => {
    const mnozstvo = num(dobropis ? r.CreditedQuantity : r.InvoicedQuantity) || 1;
    const zaklad = num(r.LineExtensionAmount);
    const kat = r.Item?.ClassifiedTaxCategory ?? {};
    const sadzba = num(kat.Percent);
    const pdp = ["AE", "K", "G"].includes(String(txt(kat.ID) ?? ""));
    const popis = pole(r.Item?.Description).map(txt).filter(Boolean).join(" ");
    const vatAmount = Math.round(zaklad * (pdp ? 0 : sadzba)) / 100;
    return {
      position: i + 1,
      name: txt(r.Item?.Name) ?? popis ?? `Položka ${i + 1}`,
      description: popis && popis !== txt(r.Item?.Name) ? popis : null,
      quantity: dobropis ? -mnozstvo : mnozstvo,
      unit:
        txt(dobropis ? r.CreditedQuantity?.["@unitCode"] : r.InvoicedQuantity?.["@unitCode"]) ===
        "HUR"
          ? "hod"
          : "ks",
      unit_price: num(r.Price?.PriceAmount) || zaklad / mnozstvo,
      vat_rate: pdp ? 0 : sadzba,
      subtotal: dobropis ? -zaklad : zaklad,
      vat_amount: dobropis ? -vatAmount : vatAmount,
      total: (dobropis ? -1 : 1) * (zaklad + vatAmount),
      prenesenie: pdp && String(txt(kat.ID)) === "AE",
      colny_kod: txt(pole(r.Item?.CommodityClassification)[0]?.ItemClassificationCode),
      krajina_povodu: txt(r.Item?.OriginCountry?.IdentificationCode),
    };
  });

  const zn = dobropis ? -1 : 1;
  const iban = txt(ucet?.ID);
  const company = {
    ...dod,
    dic: null,
    iban,
    swift: txt(ucet?.FinancialInstitutionBranch?.ID),
    vat_payer: Boolean(dod.ic_dph),
    vat_scheme: null,
  };
  const prenesenieCele = items.length > 0 && items.every((x) => x.prenesenie);
  const invoice = {
    invoice_number: txt(k.ID) ?? "—",
    type: dobropis ? "credit_note" : "regular",
    status: "issued",
    issue_date: txt(k.IssueDate),
    delivery_date: txt(k.Delivery?.ActualDeliveryDate) ?? txt(k.TaxPointDate) ?? txt(k.IssueDate),
    due_date: txt(k.DueDate) ?? txt(platba?.PaymentDueDate) ?? txt(pole(k.PaymentTerms)[0]?.Note) ?? null,
    currency: mena,
    variable_symbol: txt(platba?.PaymentID)?.replace(/\D/g, "").slice(0, 10) || null,
    payment_method: "bank_transfer",
    subtotal: zn * num(total.TaxExclusiveAmount),
    vat_total: zn * num(dan?.TaxAmount),
    total: zn * (num(total.PayableAmount) || num(total.TaxInclusiveAmount)),
    notes: pole(k.Note).map(txt).filter(Boolean).join("\n") || null,
    reverse_charge: prenesenieCele,
    reverse_charge_type: prenesenieCele ? "domestic_69" : null,
    customer_name: odb.name,
    customer_street: odb.street,
    customer_city: odb.city,
    customer_zip: odb.zip,
    customer_country: odb.country,
    customer_ico: odb.ico,
    customer_dic: null,
    customer_ic_dph: odb.ic_dph,
    customer_email: odb.email,
    language: "sk",
  };
  return { company, invoice, items };
}

/** PDF prijatej eFaktúry — priložené, inak vykreslené z XML. */
export async function pdfPrijatejEfaktury(
  xml: string,
): Promise<{ bajty: Uint8Array; prilozene: boolean }> {
  const pril = prilozenePdf(xml);
  if (pril) return { bajty: pril, prilozene: true };
  const { generateInvoicePdfBytes } = await import("../pdf-generator.server");
  const vstup = ublNaPdfVstup(xml);
  const bajty = await generateInvoicePdfBytes({
    ...vstup,
    documentLabel:
      vstup.invoice.type === "credit_note" ? "DOBROPIS · eFaktúra" : "FAKTÚRA · eFaktúra",
  });
  return { bajty, prilozene: false };
}

/**
 * PDF eFaktúry priloží k prijatej faktúre (ak ešte prílohu nemá) — detail
 * prijatej faktúry potom ukáže náhľad a príloha ide aj do Pohody. Nezlyhá:
 * faktúra bez náhľadu je stále platná faktúra.
 */
export async function prilozPdfKPrijatej(
  supabase: any,
  companyId: string,
  invoiceId: string,
  xml: string,
): Promise<boolean> {
  try {
    const { data: f } = await supabase
      .from("purchase_invoices")
      .select("file_path")
      .eq("id", invoiceId)
      .eq("company_id", companyId)
      .maybeSingle();
    if (!f || f.file_path) return false;
    const { bajty } = await pdfPrijatejEfaktury(xml);
    const cesta = `${companyId}/efaktura-${invoiceId}.pdf`;
    const { error: chybaNahratia } = await supabase.storage
      .from("purchase-invoices")
      .upload(cesta, bajty, { contentType: "application/pdf", upsert: true });
    if (chybaNahratia) return false;
    const { error } = await supabase
      .from("purchase_invoices")
      .update({ file_path: cesta, file_mime: "application/pdf" })
      .eq("id", invoiceId)
      .is("file_path", null);
    return !error;
  } catch (e) {
    console.warn("[efaktura] náhľad PDF sa nepriložil:", String((e as Error)?.message ?? e));
    return false;
  }
}

/**
 * Prijatá faktúra, ktorej súbor je len XML eFaktúry (UBL — napr. prenos z
 * Doklada): z XML sa vyrobí PDF náhľad (priložené PDF z XML, inak vykreslené)
 * a XML sa presunie medzi prílohy dokladu. Náhľad vie PDF a obrázky, XML nie.
 * Druhýkrát nič nerobí (`file_path` už nie je XML). Nezlyhá — vráti, či sa
 * náhľad vyrobil.
 */
export async function nahladZXmlPrijatej(
  supabase: any,
  companyId: string,
  invoiceId: string,
): Promise<{ hotovo: boolean; dovod?: string }> {
  const { data: f } = await supabase
    .from("purchase_invoices")
    .select("file_path, file_mime, created_by, intro_note")
    .eq("id", invoiceId)
    .eq("company_id", companyId)
    .maybeSingle();
  const cestaXml: string | null = f?.file_path ?? null;
  if (!cestaXml || !/\.xml$/i.test(cestaXml)) return { hotovo: false, dovod: "nie je XML" };
  const { data: subor, error: chybaStiahnutia } = await supabase.storage.from("purchase-invoices").download(cestaXml);
  if (chybaStiahnutia || !subor) return { hotovo: false, dovod: "XML sa nepodarilo načítať" };
  const xmlBajty = Buffer.from(await subor.arrayBuffer());
  const xml = xmlBajty.toString("utf8");
  if (!/<(\w+:)?(Invoice|CreditNote)[\s>]/.test(xml) || !/ubl:schema|oasis/i.test(xml)) {
    return { hotovo: false, dovod: "XML nie je eFaktúra (UBL)" };
  }
  let pdf: Uint8Array;
  try {
    pdf = (await pdfPrijatejEfaktury(xml)).bajty;
  } catch (e) {
    return { hotovo: false, dovod: `PDF sa nepodarilo vyrobiť: ${String((e as Error)?.message ?? e)}` };
  }
  // XML ako príloha — nič sa nestratí, ide aj do Pohody s ostatnými prílohami.
  const nazovXml = cestaXml.split("/").pop()!.replace(/^\d+-/, "");
  const cestaPrilohy = `${companyId}/${invoiceId}/${crypto.randomUUID()}.xml`;
  const { error: chybaPrilohy } = await supabase.storage
    .from("invoice-attachments")
    .upload(cestaPrilohy, xmlBajty, { contentType: "application/xml", upsert: false });
  if (chybaPrilohy) return { hotovo: false, dovod: `XML prílohu sa nepodarilo uložiť: ${chybaPrilohy.message}` };
  const { error: chybaZaznamu } = await supabase.from("prilohy_dokladov").insert({
    company_id: companyId,
    purchase_invoice_id: invoiceId,
    path: cestaPrilohy,
    name: nazovXml,
    mime: "application/xml",
    size: xmlBajty.length,
    created_by: f?.created_by ?? null,
  });
  if (chybaZaznamu) {
    await supabase.storage.from("invoice-attachments").remove([cestaPrilohy]);
    return { hotovo: false, dovod: `XML prílohu sa nepodarilo zapísať: ${chybaZaznamu.message}` };
  }
  const cestaPdf = `${companyId}/efaktura-${invoiceId}.pdf`;
  const { error: chybaPdf } = await supabase.storage
    .from("purchase-invoices")
    .upload(cestaPdf, pdf, { contentType: "application/pdf", upsert: true });
  if (chybaPdf) return { hotovo: false, dovod: `PDF sa nepodarilo uložiť: ${chybaPdf.message}` };
  const { error } = await supabase
    .from("purchase_invoices")
    .update({ file_path: cestaPdf, file_mime: "application/pdf" })
    .eq("id", invoiceId)
    .eq("file_path", cestaXml);
  if (error) return { hotovo: false, dovod: error.message };
  /*
    Úvodný text („Fakturujeme Vám…“) do textu v Pohode: z poznámky XML, inak
    ho prečíta AI z PDF (bývá len vo vloženom PDF, nie v údajoch XML).
  */
  if (!String(f?.intro_note ?? "").trim()) {
    // Na pozadí — čítanie z PDF trvá aj vyše 30 s a detail na to nečaká.
    void doplnUvodnyText(supabase, invoiceId, xml, pdf);
  }
  return { hotovo: true };
}

async function doplnUvodnyText(supabase: any, invoiceId: string, xml: string, pdf: Uint8Array): Promise<void> {
  {
    try {
      const { rozoberPrijatuUbl } = await import("./prijata-z-ubl");
      let uvod = rozoberPrijatuUbl(xml)?.poznamka ?? null;
      if (!uvod) {
        const { precitajDoklad } = await import("../mail-prijem.server");
        const ai = await precitajDoklad(Buffer.from(pdf).toString("base64"), "application/pdf", null, {
          ucel: "nespracovane",
        } as any);
        const t = String((ai as any)?.intro_text ?? "").trim();
        uvod = t.length >= 20 ? t.slice(0, 240) : null;
      }
      if (uvod)
        await supabase.from("purchase_invoices").update({ intro_note: uvod }).eq("id", invoiceId).is("intro_note", null);
    } catch {
      /* bez úvodného textu ide do Pohody text z položiek */
    }
  }
}
