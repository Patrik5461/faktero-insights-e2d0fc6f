/**
 * PDF dodacieho listu z prijatej objednávky — ten istý generátor a vzhľad ako
 * faktúra a objednávka (`generateInvoicePdfBytes`). Bez cien (predvolene)
 * len názov, množstvo a jednotka; s cenami ako objednávka, ale bez výzvy na
 * platbu. Vždy podpisy Odovzdal / Prevzal a bez viet o DPH (nie je daňový doklad).
 *
 * Dodací list, objednávka aj partner sa čítajú klientom prihláseného
 * používateľa (RLS); servisný kľúč len na úložisko, cesta v priečinku firmy.
 */
import { cestaPdfDodaciehoListu, hlavickaPdfDodaciehoListu } from "./dodaci-list";
import { jazykObjednavky, objednavkaAkoDoklad, riadkyObjednavkyNaDoklad, suctyRiadkov } from "./objednavky-doklad";

const STLPCE_PARTNERA =
  "id, name, street, city, zip, country, ico, dic, ic_dph, email, invoice_language";

export async function vykresliPdfDodaciehoListu(
  supabase: any,
  companyId: string,
  id: string,
): Promise<{ bytes: Uint8Array; cislo: string; path: string }> {
  const { data: dl } = await supabase
    .from("delivery_notes")
    .select("*, delivery_note_items(*)")
    .eq("id", id)
    .eq("company_id", companyId)
    .maybeSingle();
  if (!dl) throw new Error("Dodací list sa nenašiel.");
  const [{ data: o }, { data: company }] = await Promise.all([
    supabase.from("sales_orders").select("*").eq("id", dl.sales_order_id).eq("company_id", companyId).maybeSingle(),
    supabase.from("companies").select("*").eq("id", companyId).maybeSingle(),
  ]);
  if (!o || !company) throw new Error("Objednávka sa nenašla.");
  const partnerId = dl.customer_id ?? o.customer_id;
  const { data: partner } = partnerId
    ? await supabase.from("customers").select(STLPCE_PARTNERA).eq("id", partnerId).eq("company_id", companyId).maybeSingle()
    : { data: null };

  const jazyk = jazykObjednavky(partner, company);
  const sCenami = Boolean(dl.s_cenami);
  const riadky = riadkyObjednavkyNaDoklad(dl.delivery_note_items ?? []);
  const sucty = suctyRiadkov(riadky);
  const h = hlavickaPdfDodaciehoListu(dl, o, company, jazyk, sCenami);
  const doklad = {
    ...objednavkaAkoDoklad(o, partner, sucty, jazyk),
    id: dl.id,
    invoice_number: dl.delivery_note_number,
    issue_date: dl.issue_date,
    notes: dl.note ?? null,
    ...(sCenami ? {} : { subtotal: 0, vat_total: 0, total: 0 }),
  };

  const { stiahniObrazokFirmy } = await import("./firma-obrazky.server");
  const [logo, stamp] = await Promise.all([
    stiahniObrazokFirmy(company.logo_url, company.id),
    stiahniObrazokFirmy(company.stamp_url, company.id),
  ]);
  const { generateInvoicePdfBytes } = await import("./pdf-generator.server");
  const { menoAutora } = await import("./invoice-pdf.server");
  const { jeFirmaPlatiaca } = await import("./platiaci.server");
  const bytes = await generateInvoicePdfBytes({
    company,
    invoice: doklad,
    vystavil: await menoAutora(dl.created_by ?? o.created_by),
    items: riadky.map((r: any) => ({ ...r, unit: r.unit ?? "ks" })),
    logoBytes: logo?.bytes ?? null,
    logoMime: logo?.mime ?? null,
    stampBytes: stamp?.bytes ?? null,
    stampMime: stamp?.mime ?? null,
    documentLabel: h.documentLabel,
    numberLabel: h.numberLabel,
    metaOverride: h.metaOverride,
    sumaPopis: h.sumaPopis,
    hidePayment: true,
    bezCien: !sCenami,
    podpisyPrevzatia: true,
    nieDanovyDoklad: true,
    bezZnackyFaktero: await jeFirmaPlatiaca(company.id),
  });

  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const path = cestaPdfDodaciehoListu(String(company.id), String(dl.id));
  const { error } = await supabaseAdmin.storage.from("invoice-pdfs").upload(path, bytes, {
    contentType: "application/pdf",
    upsert: true,
  });
  if (error) throw new Error(error.message);
  return { bytes, cislo: String(dl.delivery_note_number ?? ""), path };
}
