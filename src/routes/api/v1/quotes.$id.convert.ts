import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/v1/quotes/$id/convert")({
  server: {
    handlers: {
      GET: async () => (await import("@/lib/faktero/api-auth.server")).metodaNepovolena("POST"),
      POST: async ({ request, params }) => {
        const { handleApi, ok, err } = await import("@/lib/faktero/api-auth.server");
        return handleApi(request, async (ctx) => {
          const id = (params as any).id;
          const { data: q } = await ctx.supabase
            .from("quotes")
            .select("*")
            .eq("company_id", ctx.company_id)
            .eq("id", id)
            .maybeSingle();
          if (!q) return err("not_found", "Ponuka nenájdená.", 404);
          if (q.status === "converted" && q.converted_invoice_id) {
            const { data: inv } = await ctx.supabase
              .from("invoices")
              .select("*")
              .eq("id", q.converted_invoice_id)
              .maybeSingle();
            return ok(inv ?? { invoice_id: q.converted_invoice_id, already: true }, 200);
          }
          const { data: items } = await ctx.supabase
            .from("quote_items")
            .select("*")
            .eq("quote_id", q.id)
            .order("position");
          const { dnesBratislava } = await import("@/lib/faktero/datum-vystavenia");
          const today = dnesBratislava();
          const { nextInvoiceNumberDetailed } =
            await import("@/lib/faktero/invoice-numbering.server");
          const [{ data: firma }, { data: odberatel }] = await Promise.all([
            ctx.supabase
              .from("companies")
              .select("country, invoice_language")
              .eq("id", ctx.company_id)
              .maybeSingle(),
            q.customer_id
              ? ctx.supabase
                  .from("customers")
                  .select("invoice_language")
                  .eq("id", q.customer_id)
                  .eq("company_id", ctx.company_id)
                  .maybeSingle()
              : Promise.resolve({ data: null }),
          ]);
          // Jazyk faktúry = jazyk ponuky > odberateľ > firma > krajina firmy.
          const { vyberJazykDokladu } = await import("@/lib/faktero/faktura-jazyk");
          const jazykFaktury = vyberJazykDokladu({
            rucne: (q as any).language,
            odberatel: odberatel as any,
            firma,
          });
          const { hlavickaZPonuky, polozkyZPonuky } =
            await import("@/lib/faktero/ponuka-na-fakturu");
          const { doplnovacKurzov } = await import("@/lib/faktero/kurz-dokladu.server");
          const doplnKurz = doplnovacKurzov(ctx.company_id);
          // Súbežne vystavená faktúra mohla číslo obsadiť — vtedy sa vypýta ďalšie.
          const { sOpakovanimPriKoliziiCisla } = await import("@/lib/faktero/kolizia-cisla");
          const { data: inv, error: insErr } = await sOpakovanimPriKoliziiCisla<any>(async () => {
            const cislo = await nextInvoiceNumberDetailed(ctx.company_id, today);
            const hlavicka = hlavickaZPonuky(
              { ...q, company_id: ctx.company_id },
              cislo,
              today,
              jazykFaktury,
            );
            Object.assign(hlavicka, await doplnKurz("invoices", hlavicka));
            return ctx.supabase
              .from("invoices")
              .insert(hlavicka as any)
              .select()
              .single();
          });
          if (insErr || !inv) return err("db_error", insErr?.message ?? "Insert zlyhal", 500);
          if (items?.length) {
            const rows = polozkyZPonuky(inv.id, items);
            await ctx.supabase.from("invoice_items").insert(rows as any);
          }
          await ctx.supabase
            .from("quotes")
            .update({
              status: "converted",
              converted_invoice_id: inv.id,
              converted_at: new Date().toISOString(),
            })
            .eq("id", q.id);
          try {
            const { triggerEvent, invoicePayload } =
              await import("@/lib/faktero/webhook-trigger.server");
            await triggerEvent({
              company_id: ctx.company_id,
              event: "invoice.created",
              data: invoicePayload(inv),
            });
          } catch (e) {
            console.warn("[webhook] invoice.created trigger zlyhal", e);
          }
          // Členenie DPH, KV a predkontácia (clenenie-vystavenej.server.ts).
          const { uplatniClenenieNovej } = await import("@/lib/faktero/clenenie-vystavenej.server");
          const kody = await uplatniClenenieNovej(inv.id);
          return ok(kody ? { ...inv, ...kody } : inv, 201);
        });
      },
    },
  },
});
