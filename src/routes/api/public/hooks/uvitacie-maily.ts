/**
 * Cron endpoint — každých 10 minút pošle uvítací e-mail s aplikáciami novým
 * účtom po potvrdení e-mailu (FAK-670, uvitaci-mail.server.ts).
 *
 * Oznámenie existujúcim: POST s telom {"druh":"existujuci"} (opakovať, kým odoslane > 0).
 * Volaný cez pg_cron s hlavičkou `x-cron-token: <FAKTERO_CRON_TOKEN>`.
 */
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/public/hooks/uvitacie-maily")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const token = request.headers.get("x-cron-token");
        const { isValidCronToken } = await import("@/lib/faktero/cron-auth.server");
        if (!isValidCronToken(token, process.env.FAKTERO_CRON_TOKEN)) {
          return new Response("Unauthorized", { status: 401 });
        }
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { posliUvitacieMaily } = await import("@/lib/faktero/uvitaci-mail.server");
        // {"druh":"existujuci"} = jednorazové oznámenie doterajším používateľom,
        // {"skuska":true} len spočíta čakajúcich v dávke. Cron posiela `{}`.
        const telo = (await request.json().catch(() => ({}))) as { druh?: string; skuska?: boolean };
        const druh = telo.druh === "existujuci" ? "existujuci" : "novy";
        const vysledok = await posliUvitacieMaily(supabaseAdmin as any, undefined, druh, telo.skuska === true);
        return Response.json({ ok: true, ...vysledok });
      },
    },
  },
});
