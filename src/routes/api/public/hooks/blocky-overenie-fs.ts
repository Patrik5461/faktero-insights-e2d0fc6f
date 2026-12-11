/**
 * Overenie bločkov vo Finančnej správe (eKasa) — hook pre pg_cron a spúšťač.
 * Hlavička `x-faktero-cron-token: <FAKTERO_CRON_TOKEN>`.
 *
 *   POST {}            — beh cronu (každých 10 min): dávka 5 bločkov, prvé tie
 *                        uložené bez údajov z FS (dooverenie)
 *   POST {"ids":[…]}   — okamžité overenie nových bločkov (spúšťač na
 *                        `expense_documents` po vložení / zmene QR)
 *   GET                — stav behu a počty podľa výsledku
 *
 * Odpovedá hneď (202) a overuje na pozadí — dávka s pauzou 5 s trvá desiatky
 * sekúnd a nginx by spojenie prerušil. Pri 739 z FS (alebo 739 za posledných
 * 30 min kdekoľvek) sa beh zastaví či preskočí a pokračuje ďalší beh cronu.
 */
import { createFileRoute } from "@tanstack/react-router";

/*
  5 (predtým 10): beh na pozadí nech ustúpi skenovaniu QR — limit FS je
  spoločný pre celý server. Bločky uložené bez FS berie RPC prednostne.
*/
const DAVKA = 5;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const json = (d: unknown, status = 200) =>
  new Response(JSON.stringify(d), { status, headers: { "content-type": "application/json" } });

async function overToken(request: Request) {
  const token = request.headers.get("x-faktero-cron-token") ?? request.headers.get("x-cron-token");
  const { isValidCronToken } = await import("@/lib/faktero/cron-auth.server");
  return isValidCronToken(token, process.env.FAKTERO_CRON_TOKEN);
}

export const Route = createFileRoute("/api/public/hooks/blocky-overenie-fs")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        if (!(await overToken(request))) return json({ error: "unauthorized" }, 401);
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { stavOvereniaFs } = await import("@/lib/faktero/overenie-fs.server");
        const pocty: Record<string, number | null> = {};
        await Promise.all(
          ["overene", "nesedi", "nenajdene", "chyba"].map(async (s) => {
            const { count } = await (supabaseAdmin as any)
              .from("expense_fs_overenie")
              .select("expense_id", { count: "exact", head: true })
              .eq("stav", s);
            pocty[s] = count ?? null;
          }),
        );
        return json({ ok: true, ...stavOvereniaFs(), pocty });
      },
      POST: async ({ request }) => {
        if (!(await overToken(request))) return json({ error: "unauthorized" }, 401);
        let telo: { ids?: unknown } = {};
        try {
          telo = (await request.json()) ?? {};
        } catch {
          // prázdne telo = beh cronu
        }
        const ids = Array.isArray(telo.ids)
          ? (telo.ids as unknown[]).filter((x): x is string => typeof x === "string" && UUID.test(x)).slice(0, 100)
          : undefined;
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { spustiNaPozadi } = await import("@/lib/faktero/overenie-fs.server");
        const r = spustiNaPozadi(supabaseAdmin as any, ids ? { ids } : { davka: DAVKA });
        return json({ ok: true, ...r }, 202);
      },
    },
  },
});
