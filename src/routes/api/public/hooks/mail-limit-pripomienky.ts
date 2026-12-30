/**
 * Cron: pripomienka odosielateľom, ktorých mail s dokladmi prekročil limit
 * a do 20 hodín neposlali zvyšok (`mail-limit.server.ts`). Volaný cez pg_cron
 * s hlavičkou `x-faktero-cron-token: <FAKTERO_CRON_TOKEN>`. Odpovedá do ~20 s
 * (nginx reže po 30 s); čo nestihne, vezme ďalší beh.
 */
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/public/hooks/mail-limit-pripomienky")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const token =
          request.headers.get("x-faktero-cron-token") ?? request.headers.get("x-cron-token");
        const { isValidCronToken } = await import("@/lib/faktero/cron-auth.server");
        if (!isValidCronToken(token, process.env.FAKTERO_CRON_TOKEN)) {
          return new Response(JSON.stringify({ error: "unauthorized" }), {
            status: 401,
            headers: { "content-type": "application/json" },
          });
        }
        try {
          const { posliPripomienkyLimitu } = await import("@/lib/faktero/mail-limit.server");
          const r = await posliPripomienkyLimitu({ dokedy: Date.now() + 20_000 });
          return new Response(JSON.stringify({ ok: true, ...r }), {
            status: 200,
            headers: { "content-type": "application/json" },
          });
        } catch (e: any) {
          return new Response(JSON.stringify({ error: e?.message ?? "internal" }), {
            status: 500,
            headers: { "content-type": "application/json" },
          });
        }
      },
    },
  },
});
