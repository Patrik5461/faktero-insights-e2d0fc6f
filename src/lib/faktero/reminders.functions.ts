import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { adresatiOdberatela, overAdresatov } from "./dalsie-emaily";

const SendInput = z.object({
  invoiceId: z.string().uuid(),
  reminderNumber: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  /** Jedna adresa alebo viac oddelených čiarkou (hlavný + ďalšie e-maily odberateľa). */
  recipient_email: z
    .string()
    .max(5000)
    .refine((v) => {
      try {
        overAdresatov([v]);
        return true;
      } catch {
        return false;
      }
    }, "Neplatná e-mailová adresa."),
  /** Pridať ďalšie e-maily odberateľa z adresára (hromadná upomienka zo zoznamu). */
  s_dalsimi_emailmi: z.boolean().optional(),
  subject: z.string().max(255).optional(),
  message: z.string().max(10000).optional(),
});

export const sendReminderFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => SendInput.parse(d))
  .handler(async ({ data, context }) => {
    const { data: inv } = await context.supabase
      .from("invoices")
      .select("id, company_id")
      .eq("id", data.invoiceId)
      .maybeSingle();
    if (!inv) throw new Error("Faktúra nenájdená");
    // Upomienku zapíše a pošle server cez supabaseAdmin — RLS ani vlastný prístup ho nestráži.
    const { overPristup } = await import("./over-pristup");
    await overPristup(context, inv.company_id, { oblast: "faktury", zapis: true });
    // Upomienka je odoslanie odberateľovi — bez predplatného sa neodošle.
    const { assertOdoslaniePovolene } = await import("@/lib/faktero/active-check.server");
    await assertOdoslaniePovolene(inv.company_id);
    const { sendReminder } = await import("./reminders.server");
    return sendReminder({
      company_id: inv.company_id,
      invoice_id: inv.id,
      reminderNumber: data.reminderNumber as 1 | 2 | 3,
      recipient_email: data.recipient_email,
      s_dalsimi_emailmi: data.s_dalsimi_emailmi,
      overrideSubject: data.subject,
      overrideMessage: data.message,
      triggeredBy: "manual",
      userId: context.userId,
    });
  });

const PreviewInput = z.object({
  invoiceId: z.string().uuid(),
  reminderNumber: z.union([z.literal(1), z.literal(2), z.literal(3)]),
});

export const previewReminderFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => PreviewInput.parse(d))
  .handler(async ({ data, context }) => {
    const { data: inv } = await context.supabase
      .from("invoices")
      .select("*")
      .eq("id", data.invoiceId)
      .maybeSingle();
    if (!inv) throw new Error("Faktúra nenájdená");
    const { data: company } = await context.supabase
      .from("companies")
      .select("*")
      .eq("id", inv.company_id)
      .maybeSingle();
    // Predvyplnení adresáti: hlavný e-mail odberateľa a všetky jeho ďalšie e-maily.
    let adresati: string[] = [];
    if (inv.customer_id) {
      const { data: c } = await (context.supabase as any)
        .from("customers")
        .select("*")
        .eq("id", inv.customer_id)
        .maybeSingle();
      adresati = adresatiOdberatela(c?.email ?? "", c?.dalsie_emaily);
    }
    const recipient = adresati.join(", ");
    const { buildReminderContent, prvaOdoslanaUpomienka, sablonaUpomienky, uhradeneNaFakture } =
      await import("./reminders.server");
    // Faktúru prečítal prihlásený cez RLS — šablóny jej firmy smie vidieť tiež.
    const uhradene = await uhradeneNaFakture(context.supabase, inv.id);
    const sablona = await sablonaUpomienky(inv.company_id, inv, company, data.reminderNumber, uhradene);
    const built = buildReminderContent({
      invoice: inv,
      company,
      reminderNumber: data.reminderNumber as 1 | 2 | 3,
      overrideSubject: sablona.subject,
      overrideMessage: sablona.body,
      prvaUpomienka: await prvaOdoslanaUpomienka(context.supabase, inv.id),
      uhradene,
    });
    /*
      Do okna ide len text správy. Platobné údaje a podpis pripojí odoslanie
      samo — keď okno dostalo celý `plain`, poslal sa s nimi dvakrát.
    */
    return {
      recipient_email: recipient,
      recipient_emails: adresati,
      subject: built.subject,
      message: built.sprava,
      doplnok: built.plain.slice(built.sprava.length).trim(),
    };
  });
