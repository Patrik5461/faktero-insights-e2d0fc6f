import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const MarkPaidInput = z.object({
  invoiceIds: z.array(z.string().uuid()).min(1).max(500),
  /** Deň úhrady `RRRR-MM-DD` (nie v budúcnosti); bez neho dnes. */
  paid_at: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Dátum úhrady má tvar RRRR-MM-DD.")
    .nullish(),
});

/**
 * Označenie faktúr ako uhradených (appka, operácia `faktury-uhradene`).
 * Koncept treba najprv vystaviť a stornovaná sa neuhrádza — ako na webe;
 * keď nie je čo označiť, povie to hláškou, nie ticho „0 označených“.
 */
export const bulkMarkPaidFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => MarkPaidInput.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    const { casUhrady, prekazkaUhrady } = await import("./faktura-stav-appky");
    const { dnesBratislava } = await import("./datum-vystavenia");
    // Dátum skontrolovať skôr než čokoľvek zapísať.
    const paidAt = casUhrady(data.paid_at, dnesBratislava());

    const { data: rows, error: selErr } = await supabase
      .from("invoices")
      .select("id, status, company_id")
      .in("id", data.invoiceIds)
      // Zmazanú faktúru nemá zmysel označovať za uhradenú.
      .is("deleted_at", null);
    if (selErr) throw new Error(selErr.message);

    const vsetky = rows ?? [];
    const odmietnute = vsetky.filter((r) => prekazkaUhrady(r));
    const eligible = vsetky.filter((r) => r.status !== "paid" && !prekazkaUhrady(r));
    if (eligible.length === 0) {
      // Jediná (alebo len takéto) faktúra v koncepte či storne — povedať prečo.
      if (odmietnute.length) throw new Error(prekazkaUhrady(odmietnute[0])!);
      return { updated: 0, skipped: vsetky.length };
    }

    const { error: upErr } = await supabase
      .from("invoices")
      .update({ status: "paid", paid_at: paidAt })
      .in(
        "id",
        eligible.map((r) => r.id),
      )
      // Súbežné storno medzi čítaním a zápisom sa neprepíše na „uhradená“.
      .in("status", ["issued", "sent", "overdue"]);
    if (upErr) throw new Error(upErr.message);

    return {
      updated: eligible.length,
      skipped: vsetky.length - eligible.length,
    };
  });
