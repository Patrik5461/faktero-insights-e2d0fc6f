/**
 * Dodacie listy (výdajky) z prijatých objednávok.
 *
 * Výdaj zo skladu, číslo z radu „delivery_note“ (DL…), limity (najviac
 * objednané − vydané) aj storno robí databáza v jednej transakcii
 * (`vystav_dodaci_list`, `stornuj_dodaci_list`) — klient má na tabuľky len
 * čítanie. Volá sa klientom prihláseného používateľa, takže RPC overí
 * členstvo aj oprávnenie oblasti „faktúry“.
 *
 * Pozor: z tohto súboru sa smie exportovať len `createServerFn`.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const Zaklad = z.object({ company_id: z.string().uuid() });

/** Hlásenie z databázy bez technického prefixu (P0001 …). */
function sprava(e: { message?: string } | null | undefined, inak: string): string {
  return String(e?.message || inak);
}

export const vystavDodaciListFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) =>
    Zaklad.extend({
      sales_order_id: z.string().uuid(),
      polozky: z
        .array(z.object({ sales_order_item_id: z.string().uuid(), quantity: z.coerce.number().positive() }))
        .min(1, "Zadajte aspoň jednu položku s množstvom."),
      datum: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
      s_cenami: z.boolean().optional().nullable(),
      poznamka: z.string().max(2000).optional().nullable(),
      /** Uložiť voľbu cien ako predvolenú pre firmu. */
      zapamatat_ceny: z.boolean().optional(),
    }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const sb = context.supabase as any;
    // Objednávka musí patriť firme (RPC overí členstvo, toto zabráni zámene firmy).
    const { data: o } = await sb
      .from("sales_orders")
      .select("id")
      .eq("id", data.sales_order_id)
      .eq("company_id", data.company_id)
      .maybeSingle();
    if (!o) throw new Error("Objednávka sa nenašla.");

    const { data: r, error } = await sb.rpc("vystav_dodaci_list", {
      _so: data.sales_order_id,
      _polozky: data.polozky,
      _datum: data.datum ?? null,
      _s_cenami: data.s_cenami ?? null,
      _poznamka: data.poznamka ?? null,
      _series_id: null,
    });
    if (error) throw new Error(sprava(error, "Dodací list sa nepodarilo vystaviť."));

    let pamat: string | null = null;
    if (data.zapamatat_ceny && typeof data.s_cenami === "boolean") {
      const { error: e2 } = await sb
        .from("companies")
        .update({ dodaci_list_s_cenami: data.s_cenami })
        .eq("id", data.company_id);
      // Dodací list je vystavený; nepodarené nastavenie firmy len oznámime.
      if (e2) pamat = "Predvolenú voľbu cien sa nepodarilo uložiť (nastavenie firmy smie meniť správca).";
    }
    const v = r as { id: string; number: string };
    return { id: v.id, cislo: v.number, upozornenie: pamat };
  });

export const stornujDodaciListFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => Zaklad.extend({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const sb = context.supabase as any;
    const { data: dl } = await sb
      .from("delivery_notes")
      .select("id")
      .eq("id", data.id)
      .eq("company_id", data.company_id)
      .maybeSingle();
    if (!dl) throw new Error("Dodací list sa nenašiel.");
    const { error } = await sb.rpc("stornuj_dodaci_list", { _dl: data.id });
    if (error) throw new Error(sprava(error, "Dodací list sa nepodarilo stornovať."));
    return { ok: true };
  });

/** PDF dodacieho listu — podpísaný odkaz na stiahnutie (1 h). */
export const pdfDodaciehoListuFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => Zaklad.extend({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { vykresliPdfDodaciehoListu } = await import("./dodaci-list-pdf.server");
    const { nazovSuboruDodaciehoListu } = await import("./dodaci-list");
    const { path, cislo } = await vykresliPdfDodaciehoListu(context.supabase, data.company_id, data.id);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const nazov = nazovSuboruDodaciehoListu(cislo);
    const { data: signed, error } = await supabaseAdmin.storage
      .from("invoice-pdfs")
      .createSignedUrl(path, 60 * 60, { download: nazov });
    if (error || !signed) throw new Error(error?.message ?? "Chyba podpisu URL");
    return { signedUrl: signed.signedUrl, nazov };
  });

/** Predvolená voľba cien firmy pre okno „Vydať tovar“. */
export const predvolbaDodaciehoListuFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => Zaklad.parse(d))
  .handler(async ({ data, context }) => {
    const { data: c } = await (context.supabase as any)
      .from("companies")
      .select("dodaci_list_s_cenami")
      .eq("id", data.company_id)
      .maybeSingle();
    return { s_cenami: Boolean(c?.dodaci_list_s_cenami) };
  });
