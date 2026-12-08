/*
  Ďalšie e-maily odberateľa z adresára — pre odoslanie faktúry a upomienky
  na serveri (servisný kľúč, preto vždy s firmou dokladu).
*/
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { normalizujDalsieEmaily, type DalsiEmail } from "./dalsie-emaily";

export async function kontaktOdberatela(
  companyId: string,
  customerId: string | null | undefined,
): Promise<{ email: string | null; dalsie: DalsiEmail[] }> {
  if (!customerId) return { email: null, dalsie: [] };
  const { data, error } = await (supabaseAdmin as any)
    .from("customers")
    .select("email, dalsie_emaily")
    .eq("id", customerId)
    .eq("company_id", companyId)
    .maybeSingle();
  if (error) {
    // Stĺpec ešte nemusí existovať (migrácia) — odoslanie na hlavný e-mail nesmie padnúť.
    const { data: c } = await supabaseAdmin
      .from("customers")
      .select("email")
      .eq("id", customerId)
      .eq("company_id", companyId)
      .maybeSingle();
    return { email: (c?.email as string | null) ?? null, dalsie: [] };
  }
  return {
    email: (data?.email as string | null) ?? null,
    dalsie: normalizujDalsieEmaily(data?.dalsie_emaily, data?.email),
  };
}
