import { createFileRoute } from "@tanstack/react-router";

/**
 * Denná synchronizácia so Sociálnou poisťovňou: ping (OFFLINE token neprepadne
 * po 30 dňoch nečinnosti), saldokonto, chyby, výkazy, ePN a dávky do sp_cache,
 * na konci e-mailové upozornenia. Jeden beh najviac ~22 s (nginx reže po 30 s);
 * cron ho volá viackrát ráno a pripojenie synchronizované za 20 h preskočí.
 *
 * Cron: migrácia 20261208220100_socialna_poistovna_cron.sql
 * ('faktero-socpoist-sync', '5,35 4-6 * * *', timeout_milliseconds 300000).
 */
export const Route = createFileRoute("/api/public/hooks/socpoist-sync")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { isValidCronToken } = await import("@/lib/faktero/cron-auth.server");
        const token =
          request.headers.get("x-faktero-cron-token") ??
          request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ??
          null;
        if (!isValidCronToken(token, process.env.FAKTERO_CRON_TOKEN)) {
          return new Response(JSON.stringify({ error: "unauthorized" }), {
            status: 401,
            headers: { "content-type": "application/json" },
          });
        }
        try {
          const { nocnaSynchronizacia } = await import("@/lib/faktero/socpoist/sync.server");
          const r = await nocnaSynchronizacia({ casDo: Date.now() + 22_000 });
          return new Response(JSON.stringify({ ok: true, ...r }), {
            status: 200,
            headers: { "content-type": "application/json" },
          });
        } catch (e: any) {
          console.error("[socpoist-sync]", e?.message ?? e);
          return new Response(JSON.stringify({ error: "internal" }), {
            status: 500,
            headers: { "content-type": "application/json" },
          });
        }
      },
    },
  },
});
