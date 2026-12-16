import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const Vstup = z.object({ companyId: z.string().uuid() });

/**
 * Smie firma doklady odosielať (e-mail, eFaktúra, upomienka, zdieľanie)?
 * Sťahovanie sa nestráži. Pre UI — vypnutie tlačidiel odoslania. Skutočnú
 * stráž robí `assertOdoslaniePovolene` na každom mieste odoslania na serveri.
 */
export const jeOdoslaniePovoleneFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => Vstup.parse(d))
  .handler(async ({ data, context }) => {
    const { data: clen } = await context.supabase
      .from("company_users")
      .select("role")
      .eq("company_id", data.companyId)
      .eq("user_id", context.userId)
      .maybeSingle();
    // Cudzia firma (alebo admin platformy bez členstva) — nič neprezrádzame,
    // tlačidlá nechá zapnuté a rozhodne server pri samotnom odoslaní.
    if (!clen) return { povoleny: true };
    const { jeOdoslaniePovolene } = await import("./active-check.server");
    return { povoleny: await jeOdoslaniePovolene(data.companyId) };
  });
