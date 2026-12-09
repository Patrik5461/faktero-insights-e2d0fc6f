import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { hlavickaPdfPonuky } from "./ponuka-jazyk";

const input = z.object({ quoteId: z.string().uuid() });

/** Meno súboru pre stiahnutie — bez neho sa PDF uloží pod UUID objektu. */
function nazovSuboru(cisloPonuky: unknown): string {
  return `${String(cisloPonuky || "ponuka").replace(/[^A-Za-z0-9._-]+/g, "_")}.pdf`;
}

export const generateQuotePdf = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => input.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    const { data: quote, error } = await supabase
      .from("quotes")
      .select("*")
      .eq("id", data.quoteId)
      .single();
    if (error || !quote) throw new Error("Cenová ponuka nenájdená");

    const [{ data: items }, { data: company }] = await Promise.all([
      supabase.from("quote_items").select("*").eq("quote_id", quote.id).order("position"),
      supabase.from("companies").select("*").eq("id", quote.company_id).single(),
    ]);
    if (!company) throw new Error("Firma nenájdená");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { stiahniObrazokFirmy } = await import("./firma-obrazky.server");
    const [logo, stamp] = await Promise.all([
      stiahniObrazokFirmy(company.logo_url, company.id),
      stiahniObrazokFirmy((company as any)?.stamp_url, company.id),
    ]);
    const logoBytes = logo?.bytes ?? null;
    const logoMime = logo?.mime ?? null;
    const { generateInvoicePdfBytes } = await import("./pdf-generator.server");
    const { menoAutora } = await import("./invoice-pdf.server");
    // Nadpis a hlavička v jazyku ponuky (ponuka > jazyk firmy > krajina firmy).
    const hlavicka = hlavickaPdfPonuky(quote as any, company as any);
    const bytes = await generateInvoicePdfBytes({
      company,
      invoice: { ...quote, language: hlavicka.jazyk },
      vystavil: await menoAutora((quote as any).created_by),
      items: items ?? [],
      logoBytes,
      logoMime,
      stampBytes: stamp?.bytes ?? null,
      stampMime: stamp?.mime ?? null,
      documentLabel: hlavicka.documentLabel,
      numberLabel: hlavicka.numberLabel,
      hidePayment: true,
      // Platiaca firma nemá v pätičke „Vystavené cez Faktero“.
      bezZnackyFaktero: await (await import("./platiaci.server")).jeFirmaPlatiaca(quote.company_id),
      metaOverride: hlavicka.metaOverride,
    });

    const path = `${quote.company_id}/quotes/${quote.id}.pdf`;
    const { error: upErr } = await supabaseAdmin.storage.from("invoice-pdfs").upload(path, bytes, {
      contentType: "application/pdf",
      upsert: true,
    });
    if (upErr) throw new Error(upErr.message);

    await supabaseAdmin.from("quotes").update({ pdf_url: path }).eq("id", quote.id);

    const { data: signed } = await supabaseAdmin.storage
      .from("invoice-pdfs")
      // Bez `download` sa súbor stiahne pod menom objektu — teda ako UUID.
      .createSignedUrl(path, 60 * 60, { download: nazovSuboru(quote.quote_number) });
    return { path, signedUrl: signed?.signedUrl ?? null };
  });

export const getQuotePdfSignedUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => input.parse(d))
  .handler(async ({ data, context }) => {
    const { data: quote, error } = await context.supabase
      .from("quotes")
      .select("id, pdf_url, quote_number, company_id")
      .eq("id", data.quoteId)
      .single();
    if (error || !quote?.pdf_url) throw new Error("PDF zatiaľ neexistuje");
    // Servisný kľúč podpíše čokoľvek — súbor musí ležať v priečinku tej istej firmy.
    const { cestaPatriFirme } = await import("./cesta-firmy");
    if (!cestaPatriFirme(quote.pdf_url, (quote as any).company_id))
      throw new Error("PDF zatiaľ neexistuje");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: signed, error: sErr } = await supabaseAdmin.storage
      .from("invoice-pdfs")
      .createSignedUrl(quote.pdf_url, 60 * 60, {
        download: nazovSuboru((quote as any).quote_number),
      });
    if (sErr || !signed) throw new Error(sErr?.message ?? "Chyba podpisu URL");
    return { signedUrl: signed.signedUrl };
  });
