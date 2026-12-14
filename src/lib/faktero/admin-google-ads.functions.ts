import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const getAdminGoogleAds = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ od: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), do: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: admin } = await supabaseAdmin
      .from("platform_admins")
      .select("user_id")
      .eq("user_id", context.userId)
      .maybeSingle();
    if (!admin) throw new Error("Forbidden");
    (await import("@/lib/faktero/admin-dvojfaktor.server")).vyzadujAal2Admina();
    const { nacitajPrehladGoogleAds } = await import("@/lib/faktero/google-ads.server");
    try {
      return await nacitajPrehladGoogleAds(data.od, data.do);
    } catch (e) {
      return { nastavene: false as const, chyba: e instanceof Error ? e.message : String(e) };
    }
  });
