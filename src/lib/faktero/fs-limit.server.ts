/**
 * Spoločná pamäť obmedzenia Finančnej správy (eKasa `opd/receipt/find`).
 *
 * FS má jeden limit pre celý náš server — pri náraze vráti HTTP 739
 * („Overovanie dokladu je pre Vás momentálne zablokované“). Čas posledného 739
 * sa zapisuje do `fs_ekasa_limit` (jeden riadok), aby ho videli všetky cesty:
 * skenovanie QR používateľom, overenie bločkov, cron. Dávkové overenie po
 * nedávnom 739 (`PAUZA_PO_739_MS`) nebeží — skenovanie QR používateľmi má prednosť.
 */
/*
  30 minút (predtým 15): FS 739 opakovane vracala aj po 15 minútach a každý
  dotaz overovacieho behu hneď po pauze ju predĺžil ľuďom pri skenovaní QR.
  Pauza platí len pre beh na pozadí — skenovanie a ručné „Overiť znova“ sa
  skúsia vždy.
*/
export const PAUZA_PO_739_MS = 30 * 60 * 1000;

let posledny739 = 0;

/** Zaznamená 739 (v pamäti procesu aj v DB). Chyba zápisu sa ignoruje. */
export async function zaznamenaj739(): Promise<void> {
  posledny739 = Date.now();
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await (supabaseAdmin as any)
      .from("fs_ekasa_limit")
      .upsert({ id: 1, posledny_739_at: new Date(posledny739).toISOString() }, { onConflict: "id" });
  } catch (e: any) {
    console.warn("[fs-limit] zápis 739 zlyhal:", e?.message ?? e);
  }
}

/** Bol počas `PAUZA_PO_739_MS` 739 (z ktoréhokoľvek volania)? */
export async function nedavny739(teraz = Date.now()): Promise<boolean> {
  if (teraz - posledny739 < PAUZA_PO_739_MS) return true;
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data } = await (supabaseAdmin as any)
      .from("fs_ekasa_limit")
      .select("posledny_739_at")
      .eq("id", 1)
      .maybeSingle();
    const t = data?.posledny_739_at ? Date.parse(String(data.posledny_739_at)) : 0;
    if (t > posledny739) posledny739 = t;
    return teraz - t < PAUZA_PO_739_MS;
  } catch {
    return false;
  }
}
