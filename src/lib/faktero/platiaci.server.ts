import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { jePlatiaci } from "./platiaci";

/**
 * Platí firma za predplatné? (pozri `platiaci.ts`). Chyba pri čítaní vráti
 * `false` — značka Faktero sa radšej ukáže, než aby doklad nevznikol.
 */
export async function jeFirmaPlatiaca(companyId: string | null | undefined): Promise<boolean> {
  if (!companyId) return false;
  try {
    const { data } = await (supabaseAdmin as any)
      .from("subscriptions")
      .select("status, plan, is_post_trial_free, free_forever")
      .eq("company_id", companyId)
      .maybeSingle();
    return jePlatiaci(data);
  } catch {
    return false;
  }
}
