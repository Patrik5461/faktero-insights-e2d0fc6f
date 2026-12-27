/**
 * Cron: prijímajú odberatelia eFaktúru (Peppol)? — nočné overenie.
 *
 * Volá ho pg_cron (`faktero-efaktura-odberatelia`) s hlavičkou
 * `x-faktero-cron-token: <FAKTERO_CRON_TOKEN>`. Overuje odberateľov bez
 * overenia alebo so starším výsledkom (do 31. 1. 2027 7 dní, potom 30),
 * len SK a CZ/DE s IČ DPH, po dávkach 50 cez ePoštáka (záloha SMP).
 *
 * POST odpovie hneď (202) a overuje na pozadí — nginx spojenie po 30 s
 * preruší. Stav posledného behu: GET na tej istej adrese.
 *
 * Telo:
 *   {"nanecisto": true}   nič neoverí ani nezapíše, vráti počty
 *   {"limit": 100}        najviac 100 odberateľov v tomto behu
 */
import { createFileRoute } from "@tanstack/react-router";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

async function overToken(request: Request): Promise<boolean> {
  const token =
    request.headers.get("x-faktero-cron-token") ?? request.headers.get("x-cron-token");
  const { isValidCronToken } = await import("@/lib/faktero/cron-auth.server");
  return isValidCronToken(token, process.env.FAKTERO_CRON_TOKEN);
}

export const Route = createFileRoute("/api/public/hooks/efaktura-odberatelia")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        if (!(await overToken(request))) return json({ error: "unauthorized" }, 401);
        const m = await import("@/lib/faktero/efaktura/efaktura-odberatela.server");
        return json({ ok: true, stav: m.stavNocnehoBehu() });
      },
      POST: async ({ request }) => {
        if (!(await overToken(request))) return json({ error: "unauthorized" }, 401);
        const telo = (await request.json().catch(() => ({}))) as {
          nanecisto?: boolean;
          limit?: number;
        };
        try {
          const m = await import("@/lib/faktero/efaktura/efaktura-odberatela.server");
          if (telo?.nanecisto) return json({ ok: true, navrh: await m.navrhNocnehoBehu() });
          const limit =
            typeof telo?.limit === "number" && telo.limit > 0 ? Math.floor(telo.limit) : undefined;
          const r = m.spustiNocnyBeh({ limit });
          return json({ ok: true, ...r }, r.spustene ? 202 : 200);
        } catch (e: any) {
          return json({ error: e?.message ?? "internal" }, 500);
        }
      },
    },
  },
});
