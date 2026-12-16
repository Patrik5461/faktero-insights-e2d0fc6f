import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { MAX_RAD_POHODY, radPohodyJePlatny } from "./financovanie-pohoda";

/**
 * Splátkový kalendár → Pohoda (Ostatné záväzky): nastavenie zaúčtovania
 * kalendára a splátok a export vybraných splátok.
 *
 * XML zostavuje čistý modul `financovanie-pohoda.ts`; tu sa len načítajú
 * podklady (zmluva, splátky, firma, preklad predkontácií na skratky Pohody)
 * a zapíše, čo sa exportovalo.
 */

async function overClena(ctx: any, companyId: string) {
  const { data } = await ctx.supabase.rpc("is_company_member", {
    _company_id: companyId,
    _user_id: ctx.userId,
  });
  if (!data) throw new Error("Nemáte prístup k firme.");
}

const kod = z.string().trim().max(40).optional().nullable();
const prazdneNaNull = (v: string | null | undefined) => {
  const t = String(v ?? "").trim();
  return t ? t : null;
};

/**
 * Číselný rad v Pohode, aj so zástupným rokom {RR}/{RRRR} — po dosadení roka
 * najviac 10 znakov (type.xsd).
 */
const radPohody = z
  .string()
  .trim()
  .max(20)
  .refine(radPohodyJePlatny, {
    message: `Číselný rad v Pohode môže mať najviac ${MAX_RAD_POHODY} znakov (rok z {RR}/{RRRR} sa počíta ako 2/4 znaky).`,
  })
  .optional()
  .nullable();

const kodyZlozky = z.object({ predkontacia: kod, clenenie: kod, kv: kod }).optional().nullable();
/** Rozúčtovanie po zložkách splátky; prázdne zložky sa nezapíšu. */
const rozuctovanieSchema = z
  .object({ istina: kodyZlozky, urok: kodyZlozky, poistenie: kodyZlozky, poplatky: kodyZlozky })
  .optional()
  .nullable();
function cisteRozuctovanie(r: z.infer<typeof rozuctovanieSchema>) {
  const out: Record<string, { predkontacia?: string; clenenie?: string; kv?: string }> = {};
  for (const [zlozka, k] of Object.entries(r ?? {})) {
    const predkontacia = prazdneNaNull(k?.predkontacia);
    const clenenie = prazdneNaNull(k?.clenenie);
    const kv = prazdneNaNull(k?.kv);
    if (predkontacia || clenenie || kv)
      out[zlozka] = {
        ...(predkontacia ? { predkontacia } : {}),
        ...(clenenie ? { clenenie } : {}),
        ...(kv ? { kv } : {}),
      };
  }
  return out;
}

/** Chýbajúci stĺpec = migrácia 20261106123915 ešte nie je v databáze. */
function chybaStlpca(chyba: { message?: string; code?: string } | null): boolean {
  return Boolean(chyba && (chyba.code === "42703" || chyba.code === "PGRST204" || /column/i.test(chyba.message ?? "")));
}
const BEZ_MIGRACIE =
  "Zaúčtovanie splátok ešte nie je v databáze zapnuté (chýba migrácia 20261106123915).";

/** Predkontácia, členenie DPH, KV a rad pre celý kalendár. */
export const ulozZauctovanieKalendaraFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) =>
    z
      .object({
        company_id: z.string().uuid(),
        contract_id: z.string().uuid(),
        predkontacia: kod,
        clenenie: kod,
        kv: kod,
        rad: radPohody,
        /** Istina, úrok, poistenie a poplatky s vlastnou predkontáciou a členením. */
        rozuctovanie: rozuctovanieSchema,
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    await overClena(context, data.company_id);
    const { error } = await (context.supabase as any)
      .from("financing_contracts")
      .update({
        pohoda_predkontacia: prazdneNaNull(data.predkontacia),
        pohoda_clenenie_dph: prazdneNaNull(data.clenenie),
        kv_clenenie: prazdneNaNull(data.kv),
        pohoda_rad: prazdneNaNull(data.rad),
        ...(data.rozuctovanie !== undefined ? { pohoda_rozuctovanie: cisteRozuctovanie(data.rozuctovanie) } : {}),
      })
      .eq("id", data.contract_id)
      .eq("company_id", data.company_id);
    if (error) throw new Error(chybaStlpca(error) ? BEZ_MIGRACIE : error.message);
    return { ok: true };
  });

/**
 * Vlastné kódy vybraných splátok. Prázdna hodnota = „ako kalendár“ (null),
 * takže zmena na kalendári sa na ne znova prenesie.
 */
export const ulozZauctovanieSplatokFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) =>
    z
      .object({
        company_id: z.string().uuid(),
        contract_id: z.string().uuid(),
        installment_ids: z.array(z.string().uuid()).min(1).max(600),
        predkontacia: kod,
        clenenie: kod,
        kv: kod,
        /** Rozúčtovanie zložiek len pre vybrané splátky; prázdne = ako kalendár. */
        rozuctovanie: rozuctovanieSchema,
        /** Číselný rad v Pohode pre vybrané splátky (prebíja rad kalendára); prázdne = ako kalendár. */
        rad: radPohody,
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    await overClena(context, data.company_id);
    const kody = {
      pohoda_predkontacia: prazdneNaNull(data.predkontacia),
      pohoda_clenenie_dph: prazdneNaNull(data.clenenie),
      kv_clenenie: prazdneNaNull(data.kv),
      ...(data.rozuctovanie !== undefined ? { pohoda_rozuctovanie: cisteRozuctovanie(data.rozuctovanie) } : {}),
    };
    const rad = prazdneNaNull(data.rad);
    const zapis = (zmena: Record<string, unknown>) =>
      (context.supabase as any)
        .from("financing_installments")
        .update(zmena, { count: "exact" })
        .eq("company_id", data.company_id)
        .eq("contract_id", data.contract_id)
        .in("id", data.installment_ids);
    let { error, count } = await zapis(data.rad !== undefined ? { ...kody, pohoda_rad: rad } : kody);
    /*
     * Rad splátky pribudol migráciou 20261216120000. Kým nie je v databáze,
     * prázdny rad nič nemení a kódy sa uložia bez neho; vyplnený rad povie prečo.
     */
    if (error && chybaStlpca(error) && data.rad !== undefined && !rad) {
      ({ error, count } = await zapis(kody));
    }
    if (error) {
      throw new Error(
        chybaStlpca(error)
          ? rad
            ? "Číselný rad pre jednotlivé splátky ešte nie je v databáze zapnutý (chýba migrácia 20261216120000)."
            : BEZ_MIGRACIE
          : error.message,
      );
    }
    return { ok: true, zmenene: count ?? data.installment_ids.length };
  });

/**
 * XML Ostatných záväzkov za celý kalendár alebo vybrané splátky.
 *
 * `oznacit` zapíše `exported_at` — ako „Stiahnuť a označiť ako exportované“
 * pri dokladoch. Bez neho je to len náhľad / opakované stiahnutie.
 */
export const exportSplatokDoPohodyFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) =>
    z
      .object({
        company_id: z.string().uuid(),
        contract_id: z.string().uuid(),
        /** Prázdne / chýba = celý kalendár. */
        installment_ids: z.array(z.string().uuid()).max(600).optional(),
        oznacit: z.boolean().default(false),
        /**
         * Už exportované splátky: chýba = opýtať sa (vráti `potrebne_potvrdenie`),
         * `true` = pridať ich znova (to isté id — POHODA ich odmietne ako duplicitu),
         * `false` = vynechať ich (V8).
         */
        aj_exportovane: z.boolean().optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    await overClena(context, data.company_id);
    const supabase = context.supabase as any;
    const [{ data: zmluva }, { data: firma }] = await Promise.all([
      supabase
        .from("financing_contracts")
        .select("*")
        .eq("id", data.contract_id)
        .eq("company_id", data.company_id)
        .maybeSingle(),
      supabase
        .from("companies")
        .select("id, name, ico, country, uctovanie_nastavenia, pohoda_predkontacia_rozuctovat")
        .eq("id", data.company_id)
        .maybeSingle(),
    ]);
    if (!zmluva) throw new Error("Zmluva sa nenašla.");
    if (zmluva.kind === "kontokorent") {
      throw new Error("Kontokorent nemá splátkový kalendár — úroky sa párujú z banky.");
    }
    /*
      Vlastný číselný rad kalendára: splátky, ktoré ešte číslo nemajú (pribudli
      predĺžením kalendára), ho dostanú teraz — pred zostavením XML. Pridelené
      čísla sa nemenia, takže opakovaný export pošle to isté číslo.
    */
    const vyhradyRadu: string[] = [];
    if (zmluva.number_series_id) {
      const { error: eRad } = await supabase.rpc("faktero_cisla_splatok", {
        _company_id: data.company_id,
        _contract_id: data.contract_id,
        _installment_ids: data.installment_ids?.length ? data.installment_ids : null,
      });
      if (eRad) vyhradyRadu.push(`Čísla splátok z vlastného radu sa nepridelili (${eRad.message}) — číslo pridelí Pohoda.`);
    }
    let q = supabase
      .from("financing_installments")
      .select("*")
      .eq("contract_id", data.contract_id)
      .eq("company_id", data.company_id)
      .order("number");
    if (data.installment_ids?.length) q = q.in("id", data.installment_ids);
    const { data: splatky, error } = await q;
    if (error) throw new Error(error.message);
    if (!splatky?.length) throw new Error("Nie je čo exportovať — vyberte aspoň jednu splátku.");

    /*
      Celý kalendár = splátky so splatnosťou do konca bežného roka (S11).
      Záväzky na roky dopredu by v POHODE skončili v účtovnej jednotke, kam
      nepatria; ďalší rok sa exportujú, keď príde (alebo výberom).
    */
    const { dnesBratislava } = await import("./datum-vystavenia");
    const koniecRoka = `${dnesBratislava().slice(0, 4)}-12-31`;
    const celyKalendar = !data.installment_ids?.length;
    const buduce = celyKalendar
      ? (splatky as { due_date: string }[]).filter((s) => String(s.due_date) > koniecRoka).length
      : 0;
    let kandidati = celyKalendar
      ? (splatky as any[]).filter((s) => String(s.due_date) <= koniecRoka)
      : (splatky as any[]);
    /*
      Už exportované splátky (V8): bez výslovnej odpovede sa nič nezostaví —
      okno sa najprv opýta. Pri „len nové“ sa vynechajú.
    */
    const uzExportovane = kandidati.filter((s) => s.exported_at).length;
    if (uzExportovane && data.aj_exportovane === undefined) {
      return {
        xml: "",
        nazov: "",
        pocet: 0,
        vyhrady: [] as string[],
        oznacene: false,
        potrebne_potvrdenie: true,
        uz_exportovane: uzExportovane,
        nove: kandidati.length - uzExportovane,
      };
    }
    if (data.aj_exportovane === false) kandidati = kandidati.filter((s) => !s.exported_at);
    if (!kandidati.length) {
      throw new Error(
        uzExportovane
          ? "Nie je čo exportovať — vybrané splátky už sú v Pohode. Ak ste ich v Pohode zmazali, použite Vrátiť z Pohody."
          : `Nie je čo exportovať — kalendár nemá splátky so splatnosťou do ${koniecRoka.slice(0, 4)}. Ďalšie roky exportujte výberom splátok.`,
      );
    }

    const [{ xmlSplatokDoPohody, nazovSuboruSplatok }, { doplnkyExportu }, { predkontacieNaSkratky, chybajuceSkratky }] =
      await Promise.all([
        import("./financovanie-pohoda"),
        import("./export-nastavenia.server"),
        import("./pohoda-predkontacia"),
      ]);
    const doplnky = firma ? await doplnkyExportu(supabase, firma) : null;
    const vysledok = xmlSplatokDoPohody({
      ico: firma?.ico,
      krajinaFirmy: firma?.country,
      zmluva,
      splatky: kandidati,
      predkontaciaRozuctovat: (firma as any)?.pohoda_predkontacia_rozuctovat ?? null,
      prelozPredkontacie: (xml) => predkontacieNaSkratky(xml, doplnky?.mapaPredkontacii),
      chybajuceSkratky: (kody) => chybajuceSkratky(kody, doplnky?.mapaPredkontacii),
      zalozitPartnerov: doplnky?.zalozitPartnerov ?? true,
    });
    if (!vysledok.xml) {
      throw new Error(vysledok.vyhrady[0] ?? "Nie je čo exportovať.");
    }
    vysledok.vyhrady.unshift(...vyhradyRadu);
    if (buduce) {
      vysledok.vyhrady.push(
        `Splátky so splatnosťou po ${koniecRoka.slice(0, 4)} (${buduce}) sa neexportovali — účtovná jednotka POHODY je na jeden rok. Exportujte ich v ich roku alebo výberom.`,
      );
    }
    if (uzExportovane && data.aj_exportovane) {
      vysledok.vyhrady.push(
        `Už exportované splátky (${uzExportovane}) idú s tým istým označením — POHODA ich s kontrolou duplicity odmietne. Ak ste ich v Pohode zmazali, najprv ich vráťte z Pohody.`,
      );
    }

    let oznacene = false;
    if (data.oznacit && vysledok.idSplatok.length) {
      const { error: e } = await supabase
        .from("financing_installments")
        .update({ exported_at: new Date().toISOString() })
        .eq("company_id", data.company_id)
        .in("id", vysledok.idSplatok);
      if (!e) oznacene = true;
      else if (!chybaStlpca(e)) throw new Error(e.message);
      else vysledok.vyhrady.push(`${BEZ_MIGRACIE} XML je v poriadku, len sa neoznačilo ako exportované.`);
    }

    const cisla = (splatky as { id: string; number: number }[])
      .filter((s) => vysledok.idSplatok.includes(s.id))
      .map((s) => s.number);
    return {
      xml: vysledok.xml,
      // Firma na konci názvu (Stiahnuté); obsah sa nemení.
      nazov: (await import("./nazov-suboru-firmy")).nazovSuboruSFirmou(
        nazovSuboruSplatok(zmluva, cisla),
        (firma as { name?: string | null } | null)?.name ?? null,
      ),
      pocet: vysledok.pocet,
      vyhrady: vysledok.vyhrady,
      oznacene,
      potrebne_potvrdenie: false,
      uz_exportovane: uzExportovane,
      nove: kandidati.filter((s) => !s.exported_at).length,
    };
  });

/**
 * Vrátenie splátok z Pohody (V8): zruší označenie exportu a zvýši verziu,
 * takže ďalší export pôjde pod novým `dataPackItem@id`. Záväzok v POHODE
 * treba najprv zmazať ručne — inak tam bude dvakrát.
 */
export const vratSplatkyZPohodyFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) =>
    z
      .object({
        company_id: z.string().uuid(),
        contract_id: z.string().uuid(),
        installment_ids: z.array(z.string().uuid()).min(1).max(600),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    await overClena(context, data.company_id);
    const supabase = context.supabase as any;
    const { data: riadky, error } = await supabase
      .from("financing_installments")
      .select("id, exported_at, pohoda_verzia")
      .eq("company_id", data.company_id)
      .eq("contract_id", data.contract_id)
      .in("id", data.installment_ids);
    if (error) {
      throw new Error(
        chybaStlpca(error)
          ? "Vrátenie splátok z Pohody ešte nie je v databáze zapnuté (chýba migrácia 20261114150000)."
          : error.message,
      );
    }
    const exportovane = ((riadky ?? []) as { id: string; exported_at: string | null; pohoda_verzia: number | null }[]).filter(
      (r) => r.exported_at,
    );
    for (const r of exportovane) {
      const { error: e } = await supabase
        .from("financing_installments")
        .update({ exported_at: null, pohoda_verzia: Math.trunc(Number(r.pohoda_verzia) || 0) + 1 })
        .eq("company_id", data.company_id)
        .eq("id", r.id);
      if (e) throw new Error(e.message);
    }
    return { ok: true, vratene: exportovane.length };
  });

/**
 * Vlastný číselný rad kalendára (`number_series` druhu „financing“).
 *
 * Po výbere radu dostanú čísla hneď všetky splátky, ktoré ešte číslo nemajú —
 * nech sú vidieť v tabuľke ešte pred exportom. Raz pridelené číslo sa nemení
 * (ani zmenou radu, ani prepočtom kalendára). `series_id: null` = bez
 * vlastného čísla, ďalšie splátky číslo nedostanú a pridelí im ho Pohoda.
 *
 * Kontokorent rad uloží tiež, ale do Pohody sa zatiaľ neexportuje.
 */
export const nastavRadSplatokFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) =>
    z
      .object({
        company_id: z.string().uuid(),
        contract_id: z.string().uuid(),
        series_id: z.string().uuid().nullable(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    await overClena(context, data.company_id);
    const supabase = context.supabase as any;
    if (data.series_id) {
      const { data: rad } = await supabase
        .from("number_series")
        .select("id, kind")
        .eq("id", data.series_id)
        .eq("company_id", data.company_id)
        .maybeSingle();
      if (!rad || rad.kind !== "financing") throw new Error("Číselný rad sa nenašiel.");
    }
    const { data: zmluva, error } = await supabase
      .from("financing_contracts")
      .update({ number_series_id: data.series_id })
      .eq("id", data.contract_id)
      .eq("company_id", data.company_id)
      .select("id, kind")
      .maybeSingle();
    if (error) {
      throw new Error(
        chybaStlpca(error)
          ? "Vlastný číselný rad splátok ešte nie je v databáze zapnutý (chýba migrácia 20261109180000)."
          : error.message,
      );
    }
    if (!zmluva) throw new Error("Zmluva sa nenašla.");
    let pridelene = 0;
    if (data.series_id && zmluva.kind !== "kontokorent") {
      const { data: n, error: e } = await supabase.rpc("faktero_cisla_splatok", {
        _company_id: data.company_id,
        _contract_id: data.contract_id,
      });
      if (e) throw new Error(e.message);
      pridelene = Number(n ?? 0);
    }
    return { ok: true, pridelene };
  });
