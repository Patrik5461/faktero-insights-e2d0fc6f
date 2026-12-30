/**
 * Načítanie živých čísel pre pás dôvery na úvodnej stránke.
 *
 * Číta sa cez servisný kľúč (verejná stránka nemá reláciu), ale von ide len
 * `VerejneCisla` — tri agregované čísla, žiadne mená ani detaily. Výsledok
 * drží hodinu v pamäti servera, takže úvodná stránka DB skoro nezaťaží.
 *
 * Počty idú cez `count: "exact", head: true` (strop 1 000 riadkov sa ich
 * netýka), súčet faktúr po stránkach cez `vsetkyRiadky`.
 */
import { vsetkyRiadky } from "./strankovanie";
import { jeZapocitatelny, znamienkoDokladu } from "./faktury-sumy";
import { jeNeskutocnaFirma, sumaVEur, type VerejneCisla } from "./verejne-cisla";

const PLATNOST_MS = 60 * 60 * 1000;
/** Po chybe sa ďalší pokus spraví najskôr o 5 minút — nech výpadok DB stránka nezhorší. */
const PAUZA_PO_CHYBE_MS = 5 * 60 * 1000;

let pamat: { at: number; cisla: VerejneCisla } | null = null;
let chybaAt = 0;
let beziace: Promise<VerejneCisla> | null = null;

async function nacitaj(): Promise<VerejneCisla> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const db = supabaseAdmin as any;

  // Firmy bez testovacích kópií; demo/QA sa poznajú podľa názvu.
  const firmy = await vsetkyRiadky<{ id: string; name: string | null; suspended_at: string | null }>(
    (od, po) =>
      db
        .from("companies")
        .select("id, name, suspended_at")
        .is("testovacia_pre", null)
        .order("id")
        .range(od, po),
  );
  // Demo/QA aj pozastavené firmy sa vylúčia zo všetkých troch čísel, nech opisujú tú istú množinu.
  const demo = firmy.filter((f) => jeNeskutocnaFirma(f) || f.suspended_at).map((f) => f.id);
  const pocetFiriem = firmy.length - demo.length;

  /** Riadky skutočných firiem: inner join na firmu bez testovacej kópie, bez demo firiem. */
  const lenSkutocne = (q: any) => {
    q = q.is("companies.testovacia_pre", null);
    return demo.length ? q.not("company_id", "in", `(${demo.join(",")})`) : q;
  };
  const pocet = async (tabulka: string, uprav: (q: any) => any) => {
    const { count, error } = await uprav(
      lenSkutocne(db.from(tabulka).select("id, companies!inner(id)", { count: "exact", head: true })),
    );
    if (error) throw new Error(`${tabulka}: ${error.message}`);
    if (typeof count !== "number") throw new Error(`${tabulka}: bez počtu`);
    return count;
  };

  const [vydane, prijate, blocky, pohyby, faktury] = await Promise.all([
    pocet("invoices", (q) => q.is("deleted_at", null).not("status", "in", "(draft,cancelled)")),
    pocet("purchase_invoices", (q) => q.is("deleted_at", null).neq("status", "draft")),
    pocet("expense_documents", (q) => q.neq("status", "new")),
    pocet("bank_transactions", (q) => q),
    vsetkyRiadky<any>((od, po) =>
      lenSkutocne(
        db
          .from("invoices")
          .select("id, status, type, total, total_eur, currency, exchange_rate, deleted_at, companies!inner(id)"),
      )
        .is("deleted_at", null)
        .not("status", "in", "(draft,cancelled)")
        .not("type", "in", "(proforma,advance_payment)")
        .order("id")
        .range(od, po),
    ),
  ]);

  // Rovnaké pravidlá ako obrat na prehľade: zálohové a daňové doklady k platbe nie, dobropis odpočítať.
  const objemEur = faktury.reduce(
    (s: number, f: any) => (jeZapocitatelny(f) ? s + znamienkoDokladu(f.type, f.total_eur ?? f.total) * sumaVEur(f) : s),
    0,
  );

  return { firmy: pocetFiriem, doklady: vydane + prijate + blocky + pohyby, objemEur: Math.floor(objemEur) };
}

/** Čísla z pamäte (do hodiny), inak čerstvé. Pri chybe vyhodí — volajúci pás skryje. */
/** Najdlhšie, čo úvodná stránka čaká na prvé načítanie; potom sa pás skryje a čísla dobehnú na pozadí. */
const MAX_CAKANIE_MS = 2000;

export async function verejneCisla(): Promise<VerejneCisla> {
  const teraz = Date.now();
  if (pamat && teraz - pamat.at < PLATNOST_MS) return pamat.cisla;
  if (teraz - chybaAt < PAUZA_PO_CHYBE_MS) {
    // Radšej staršie čísla než žiadne; bez nich sa pás skryje.
    if (pamat) return pamat.cisla;
    throw new Error("verejne-cisla: pauza po chybe");
  }
  const obnova = obnov();
  // Staršie čísla hneď, nové sa načítajú na pozadí — stránka na DB nečaká.
  if (pamat) {
    obnova.catch(() => {});
    return pamat.cisla;
  }
  let casovac: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<never>((_, odmietni) => {
    casovac = setTimeout(() => odmietni(new Error("verejne-cisla: načítanie trvá dlho")), MAX_CAKANIE_MS);
  });
  obnova.catch(() => {});
  try {
    return await Promise.race([obnova, limit]);
  } finally {
    clearTimeout(casovac);
  }
}

function obnov(): Promise<VerejneCisla> {
  // Súbežné požiadavky čakajú na jedno načítanie, nespúšťajú päť dotazov naraz každá.
  beziace ??= nacitaj()
    .then((cisla) => {
      pamat = { at: Date.now(), cisla };
      return cisla;
    })
    .catch((e) => {
      chybaAt = Date.now();
      console.error("[verejne-cisla]", e instanceof Error ? e.message : e);
      throw e;
    })
    .finally(() => {
      beziace = null;
    });
  return beziace;
}
