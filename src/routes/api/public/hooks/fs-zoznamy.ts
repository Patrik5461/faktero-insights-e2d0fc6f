/**
 * Cron: denné stiahnutie zoznamov Finančnej správy (účty platiteľov DPH,
 * index spoľahlivosti, dlžníci, registrácie DPH) do `fs_zaznamy`.
 * Volaný cez pg_cron s hlavičkou `x-faktero-cron-token: <FAKTERO_CRON_TOKEN>`.
 *
 * Odpovedá hneď (202) a import robí na pozadí — celý beh trvá minúty, nginx
 * spojenie preruší po 30 s. Výsledok: `GET` na tej istej adrese (s tokenom)
 * vráti stav zoznamov z `fs_zoznamy`, podrobnosti sú v pm2 logu `[fs-zoznamy]`.
 *
 * Voliteľné telo: {"zoznamy": ["ds_dph_iban"], "vynutit": true} — len vybrané
 * zoznamy / stiahnuť aj nezmenený súbor.
 */
import { createFileRoute } from "@tanstack/react-router";

let bezi = false;

const json = (d: unknown, status = 200) =>
  new Response(JSON.stringify(d), { status, headers: { "content-type": "application/json" } });

async function overToken(request: Request) {
  const token = request.headers.get("x-faktero-cron-token") ?? request.headers.get("x-cron-token");
  const { isValidCronToken } = await import("@/lib/faktero/cron-auth.server");
  return isValidCronToken(token, process.env.FAKTERO_CRON_TOKEN);
}

export const Route = createFileRoute("/api/public/hooks/fs-zoznamy")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        if (!(await overToken(request))) return json({ error: "unauthorized" }, 401);
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data, error } = await (supabaseAdmin as any)
          .from("fs_zoznamy")
          .select(
            "zoznam, datum_zoznamu, riadkov, zdroj, stiahnute_at, skontrolovane_at, importuje_sa, chyba, chyba_at",
          )
          .order("zoznam");
        if (error) return json({ error: error.message }, 500);
        return json({ ok: true, bezi, zoznamy: data });
      },
      POST: async ({ request }) => {
        if (!(await overToken(request))) return json({ error: "unauthorized" }, 401);
        let telo: { zoznamy?: unknown; vynutit?: unknown } = {};
        try {
          telo = (await request.json()) ?? {};
        } catch {
          // prázdne telo je v poriadku
        }
        if (bezi) return json({ ok: true, uz_bezi: true }, 202);
        const { PORADIE_IMPORTU } = await import("@/lib/faktero/fs-zoznamy.server");
        const zoznamy = Array.isArray(telo.zoznamy)
          ? (telo.zoznamy as string[]).filter((z) => (PORADIE_IMPORTU as string[]).includes(z))
          : undefined;

        bezi = true;
        void (async () => {
          try {
            const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
            const { behZoznamovFs } = await import("@/lib/faktero/fs-zoznamy.server");
            await behZoznamovFs(supabaseAdmin as any, {
              zoznamy: zoznamy as any,
              vynutit: telo.vynutit === true,
            });
          } catch (e: any) {
            console.error("[fs-zoznamy] beh zlyhal:", e?.message ?? e);
          } finally {
            bezi = false;
          }
        })();
        return json({ ok: true, spustene: true, zoznamy: zoznamy ?? PORADIE_IMPORTU }, 202);
      },
    },
  },
});
