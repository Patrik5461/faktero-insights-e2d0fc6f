/**
 * PDF objednávky — prijatá (Potvrdenie objednávky) aj vydaná (Objednávka).
 *
 * Objednávka a partner sa čítajú klientom prihláseného používateľa, takže
 * členstvo vo firme vynúti RLS. Servisný kľúč sa používa len na úložisko
 * (rovnako ako pri cenovej ponuke) a cesta je vždy v priečinku firmy.
 */
import {
  cestaPdfObjednavky,
  hlavickaPdfObjednavky,
  jazykObjednavky,
  objednavkaAkoDoklad,
  riadkyObjednavkyNaDoklad,
  suctyRiadkov,
  type DruhObjednavky,
} from "./objednavky-doklad";
import type { JazykDokladu } from "./faktura-jazyk";

export type NacitanaObjednavka = {
  druh: DruhObjednavky;
  objednavka: Record<string, any>;
  polozky: Record<string, any>[];
  partner: Record<string, any> | null;
  company: Record<string, any>;
  jazyk: JazykDokladu;
};

const STLPCE_PARTNERA =
  "id, name, street, city, zip, country, ico, dic, ic_dph, email, invoice_language";

/** Objednávka, položky, partner z adresára a firma — cez RLS používateľa. */
export async function nacitajObjednavkuPreDoklad(
  supabase: any,
  druh: DruhObjednavky,
  companyId: string,
  id: string,
): Promise<NacitanaObjednavka> {
  const tabulka = druh === "prijata" ? "sales_orders" : "purchase_orders";
  let q = supabase.from(tabulka).select("*").eq("id", id).eq("company_id", companyId);
  if (druh === "prijata") q = q.is("deleted_at", null);
  const { data: objednavka } = await q.maybeSingle();
  if (!objednavka) throw new Error("Objednávka sa nenašla.");

  const [{ data: polozky }, { data: company }] = await Promise.all([
    druh === "prijata"
      ? supabase.from("sales_order_items").select("*").eq("sales_order_id", id).order("position")
      : supabase.from("purchase_order_items").select("*").eq("purchase_order_id", id).order("position"),
    supabase.from("companies").select("*").eq("id", companyId).maybeSingle(),
  ]);
  if (!company) throw new Error("Firma nenájdená");

  const partnerId = druh === "prijata" ? objednavka.customer_id : objednavka.supplier_id;
  const { data: partner } = partnerId
    ? await supabase
        .from("customers")
        .select(STLPCE_PARTNERA)
        .eq("id", partnerId)
        .eq("company_id", companyId)
        .maybeSingle()
    : { data: null };

  return {
    druh,
    objednavka,
    polozky: polozky ?? [],
    partner: partner ?? null,
    company,
    jazyk: jazykObjednavky(partner, company),
  };
}

/** E-mail partnera: uložený na objednávke, inak z karty v adresári. */
export function emailPartnera(n: NacitanaObjednavka): string | null {
  const e = String(n.objednavka.customer_email || n.partner?.email || "").trim();
  return e || null;
}

/** Vykreslí PDF (rovnaký generátor a vzhľad ako faktúra a ponuka). */
export async function vykresliPdfObjednavky(n: NacitanaObjednavka): Promise<Uint8Array> {
  const { objednavka: o, company, druh, jazyk } = n;
  const riadky = riadkyObjednavkyNaDoklad(n.polozky);
  const sucty = suctyRiadkov(riadky);
  const hlavicka = hlavickaPdfObjednavky(druh, o, company, jazyk);

  const { stiahniObrazokFirmy } = await import("./firma-obrazky.server");
  const [logo, stamp] = await Promise.all([
    stiahniObrazokFirmy(company.logo_url, company.id),
    stiahniObrazokFirmy(company.stamp_url, company.id),
  ]);
  const { generateInvoicePdfBytes } = await import("./pdf-generator.server");
  const { menoAutora } = await import("./invoice-pdf.server");
  const { jeFirmaPlatiaca } = await import("./platiaci.server");
  return generateInvoicePdfBytes({
    company,
    invoice: objednavkaAkoDoklad(o, n.partner, sucty, jazyk),
    vystavil: await menoAutora(o.created_by),
    items: riadky.map((r) => ({ ...r, unit: r.unit ?? "ks" })),
    logoBytes: logo?.bytes ?? null,
    logoMime: logo?.mime ?? null,
    stampBytes: stamp?.bytes ?? null,
    stampMime: stamp?.mime ?? null,
    documentLabel: hlavicka.documentLabel,
    numberLabel: hlavicka.numberLabel,
    metaOverride: hlavicka.metaOverride,
    popiskyStran: hlavicka.popiskyStran,
    sumaPopis: hlavicka.sumaPopis,
    hidePayment: true,
    bezZnackyFaktero: await jeFirmaPlatiaca(company.id),
  });
}

/** Uloží PDF do priečinka firmy a vráti cestu. */
export async function ulozPdfObjednavky(n: NacitanaObjednavka, bytes: Uint8Array): Promise<string> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const path = cestaPdfObjednavky(n.druh, String(n.company.id), String(n.objednavka.id));
  const { error } = await supabaseAdmin.storage.from("invoice-pdfs").upload(path, bytes, {
    contentType: "application/pdf",
    upsert: true,
  });
  if (error) throw new Error(error.message);
  return path;
}
