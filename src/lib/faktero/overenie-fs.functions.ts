import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/**
 * „Overiť znova“ v detaile bločku — jeden dotaz na FS (do 15 s), výsledok
 * do `expense_fs_overenie`. Bloček sa číta klientom prihláseného (RLS), zápis
 * výsledku ide cez `supabaseAdmin` až po `overPristup` (tabuľka výsledkov
 * zápis používateľom nedovoľuje). Doklad sa nemení.
 */
export const overitBlocekVoFsFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d) => z.object({ company_id: z.string().uuid(), id: z.string().uuid() }).parse(d))
  .handler(async ({ context, data }) => {
    const { overPristup } = await import("./over-pristup");
    await overPristup(context as any, data.company_id, { oblast: "doklady" });
    const { data: b } = await (context.supabase as any)
      .from("expense_documents")
      .select("id, company_id, qr_raw")
      .eq("id", data.id)
      .eq("company_id", data.company_id)
      .maybeSingle();
    if (!b) throw new Error("Doklad sa nenašiel.");
    const { uidZQr } = await import("./overenie-fs");
    const uid = uidZQr(b.qr_raw);
    if (!uid) return { ok: false as const, dovod: "bez_uid" as const };

    const { dotazFs, ulozVysledok } = await import("./overenie-fs.server");
    const o = await dotazFs(uid);
    if (o.druh === "limit") return { ok: false as const, dovod: "limit" as const };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const riadok = await ulozVysledok(supabaseAdmin as any, { id: b.id, company_id: b.company_id, uid }, o);
    return { ok: true as const, vysledok: riadok };
  });
