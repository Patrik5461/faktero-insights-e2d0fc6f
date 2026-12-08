import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/*
  AI účtovník (FAK-691, fáza 1) — INTERNÉ, klientom sa neukazuje.

  Prístup: administrátor platformy (`platform_admins`) A aktívna firma na zozname
  `AI_UCTOVNIK_FIRMY` — overuje `overPristupAiUctovnika` pri každom volaní.
  Agent len odpovedá a navrhuje; do dokladov nič nezapisuje. Dáta firmy číta
  klientom prihláseného (RLS). Každé volanie modelu ide do `ai_pouzitie`
  (účel `ai_uctovnik`).

  Pozor: z `*.functions.ts` sa smú exportovať len serverové funkcie — obyčajný
  export by sa dostal do prehliadača a zhodil build.
*/

/** Má prihlásený prístup k AI účtovníkovi v tejto firme? (UI podľa toho ukáže odkaz/stránku.) */
export const aiUctovnikPristupFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => z.object({ company_id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { maPristupAiUctovnika } = await import("./ai-uctovnik/pristup.server");
    const smie = await maPristupAiUctovnika(context as any, data.company_id);
    if (!smie) return { smie: false as const, krajina: null };
    const { data: firma } = await (context.supabase as any)
      .from("companies")
      .select("country")
      .eq("id", data.company_id)
      .maybeSingle();
    const { krajinaDane } = await import("./vat-rates");
    return { smie: true as const, krajina: krajinaDane(firma?.country) === "CZ" ? "CZ" : "SK" };
  });

export const aiUctovnikOtazkaFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) =>
    z
      .object({
        company_id: z.string().uuid(),
        // Limit dĺžky otázky = MAX_DLZKA_OTAZKY v `ai-uctovnik/pristup.ts`.
        otazka: z.string().trim().min(3).max(2000),
        k_datumu: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        krajina: z.enum(["SK", "CZ"]),
        historia: z
          .array(z.object({ kto: z.enum(["user", "asistent"]), text: z.string().max(8000) }))
          .max(12)
          .default([]),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const ctx = context as any;
    const { overPristupAiUctovnika, zapocitajOtazku } =
      await import("./ai-uctovnik/pristup.server");
    await overPristupAiUctovnika(ctx, data.company_id);
    const { dnesBratislava } = await import("./datum-vystavenia");
    const dnes = dnesBratislava();
    zapocitajOtazku(context.userId, dnes);

    const [{ odpovedzAiUctovnik }, { datoveNastroje }, { modelAiUctovnika }] = await Promise.all([
      import("./ai-uctovnik/agent.server"),
      import("./ai-uctovnik/agent-data.server"),
      import("./ai-modely"),
    ]);
    const { dajKlienta } = await import("./anthropic.server");
    const { zmeraj } = await import("./ai-merac.server");
    const sb = context.supabase as any;
    const { data: firma } = await sb
      .from("companies")
      .select("name")
      .eq("id", data.company_id)
      .maybeSingle();

    // Odpoveď trvá dlhšie ako 30 s, po ktorých prehliadač požiadavku preruší —
    // spustí sa na pozadí a stránka sa pýta cez `aiUctovnikStavFn`.
    const { spustUlohu } = await import("./ai-uctovnik/ulohy.server");
    const praca = async () => {
      const odpoved = await odpovedzAiUctovnik(
        {
          model: modelAiUctovnika(),
          effort: "medium",
          dnes,
          data: datoveNastroje(sb, data.company_id, context.userId, dnes),
          // Každé kolo = jeden riadok v `ai_pouzitie`.
          volajModel: (p, signal) =>
            zmeraj(
              {
                poskytovatel: "anthropic",
                model: p.model,
                ucel: "ai_uctovnik",
                firma: data.company_id,
              },
              async (ohlas) => {
                const m = await dajKlienta().messages.create(p, { signal });
                const u = m.usage;
                ohlas({
                  vstup:
                    (u?.input_tokens ?? 0) +
                    (u?.cache_creation_input_tokens ?? 0) +
                    (u?.cache_read_input_tokens ?? 0),
                  vystup: u?.output_tokens ?? null,
                });
                return m;
              },
            ),
        },
        {
          otazka: data.otazka,
          krajina: data.krajina,
          k_datumu: data.k_datumu,
          firma: firma?.name ?? null,
          historia: data.historia,
        },
      );
      return {
        text: odpoved.text,
        citacie: odpoved.citacie,
        nastroje: odpoved.nastroje.map((n) => ({
          nazov: n.nazov,
          vstup: JSON.stringify(n.vstup).slice(0, 300),
          vysledok: n.vysledok,
          chyba: n.chyba,
          ms: n.ms,
        })),
        kola: odpoved.kola,
        neuplna: odpoved.neuplna,
        model: odpoved.model,
      };
    };
    return { uloha_id: spustUlohu(context.userId, data.company_id, praca) };
  });

/** Stav spustenej otázky (stránka sa pýta každé 2 s). Prístup sa overuje znova. */
export const aiUctovnikStavFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) =>
    z.object({ company_id: z.string().uuid(), uloha_id: z.string().uuid() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { overPristupAiUctovnika } = await import("./ai-uctovnik/pristup.server");
    await overPristupAiUctovnika(context as any, data.company_id);
    const { stavUlohy } = await import("./ai-uctovnik/ulohy.server");
    const s = stavUlohy<Record<string, unknown>>(data.uloha_id, context.userId, data.company_id);
    // Výsledok ide ako JSON reťazec — serializácia serverových funkcií nemá rada
    // ľubovoľne hlboké objekty bez typu.
    if (s.stav === "hotovo") return { stav: s.stav, vysledok: JSON.stringify(s.vysledok) };
    if (s.stav === "chyba") return { stav: s.stav, chyba: s.chyba };
    return { stav: s.stav };
  });
