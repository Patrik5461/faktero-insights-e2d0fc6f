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
    const { oznacUhradene } = await import("./oznacenie-uhradenych");
    return oznacUhradene(context.supabase, data);
  });
