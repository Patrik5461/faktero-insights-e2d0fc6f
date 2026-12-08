import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

import { dnesBratislava } from "@/lib/faktero/datum-vystavenia";
/*
  Vrátenie zle zatriedeného alebo zle zaúčtovaného dokladu.

  - „Vrátiť z Pohody" zruší príznak odovzdania, aby sa doklad dal opraviť a
    poslať znova. V Pohode ostáva — tam ho treba zmazať ručne, inak by bol
    dvakrát; preto to rozhranie pred kliknutím povie.
  - Prijatá faktúra, ktorá je v skutočnosti bloček, sa presunie späť medzi
    doklady (opak „Presunúť do prijatých faktúr").
  - Zaúčtované prijaté faktúry sa dajú stiahnuť ako XML pre Pohodu priamo.

  Všetko cez klienta prihláseného (RLS, role).
*/

export const vratZPohodyFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) =>
    z
      .object({
        company_id: z.string().uuid(),
        druh: z.enum(["prijata", "doklad", "pokladna"]),
        ids: z.array(z.string().uuid()).min(1).max(500),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { vratDokladyZPohody } = await import("./vratenie-z-pohody.server");
    return vratDokladyZPohody(context as any, data);
  });


/**
 * Prijatá faktúra späť medzi doklady (bloček zaradený omylom medzi faktúry).
 *
 * Presun, nie kópia — na dvoch miestach by sa ten istý náklad počítal
 * dvakrát. Párovanie s pohybom na účte sa prenesie na doklad.
 */
export const presunPrijatuDoDokladovFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) =>
    z.object({ company_id: z.string().uuid(), id: z.string().uuid() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const supabase = context.supabase as any;
    const userId = context.userId as string;
    const { data: p, error } = await supabase
      .from("purchase_invoices")
      .select("*")
      .eq("company_id", data.company_id)
      .eq("id", data.id)
      .is("deleted_at", null)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!p) throw new Error("Faktúra sa nenašla.");
    if (p.exported_at)
      throw new Error("Faktúra je už v Pohode — najprv ju vráťte z Pohody (a zmažte ju tam).");
    if (p.samofakturacia) throw new Error("Samofaktúra sa medzi doklady presunúť nedá.");
    if (p.type !== "regular") throw new Error("Presunúť sa dá len bežná prijatá faktúra.");

    const [{ data: efa }, { data: pohyby }] = await Promise.all([
      supabase.from("efaktura_documents").select("id").eq("purchase_invoice_id", p.id).limit(1),
      supabase
        .from("stock_movements")
        .select("id")
        .eq("source_document_id", p.id)
        .limit(1),
    ]);
    if (efa?.length) throw new Error("Faktúra prišla eFaktúrou — tá ostáva prijatou faktúrou.");
    if (pohyby?.length) throw new Error("Z faktúry je príjem na sklad — najprv ho zrušte.");

    /* --- príloha --- */
    let file_path: string | null = null;
    if (p.file_path) {
      const { data: subor, error: e1 } = await supabase.storage
        .from("purchase-invoices")
        .download(p.file_path);
      if (e1 || !subor) throw new Error(`Prílohu sa nepodarilo prečítať: ${e1?.message ?? "?"}`);
      const koncovka = String(p.file_path).split(".").pop() ?? "pdf";
      const cielova = `${data.company_id}/${crypto.randomUUID()}.${koncovka}`;
      const { error: e2 } = await supabase.storage
        .from("expense-receipts")
        .upload(cielova, subor, { contentType: p.file_mime ?? "application/pdf", upsert: false });
      if (e2) throw new Error(`Prílohu sa nepodarilo presunúť: ${e2.message}`);
      file_path = cielova;
    }

    const zaklad = Number(p.amount_without_vat ?? 0);
    const dph = Number(p.vat_amount ?? 0);
    /*
      Rozpis DPH sa prenesie z faktúry. Predtým sa „sadzba“ počítala ako
      pomer DPH k základu (zmiešaná 5 % + 23 % → 11 %) a taký riadok by
      pravidlo zákonných sadzieb odmietlo.
    */
    const { rozpisPrePresun } = await import("./dph-presun");
    const rozpis = rozpisPrePresun(p.vat_breakdown, zaklad, dph, {
      krajina: (await supabase.from("companies").select("country").eq("id", data.company_id).maybeSingle()).data
        ?.country,
      den: p.delivery_date ?? p.issue_date,
      icDph: p.supplier_ic_dph,
      krajinaDodavatela: p.supplier_country,
    });
    const sadzba = rozpis?.length === 1 ? rozpis[0]!.sadzba : null;
    const { data: doklad, error: e3 } = await supabase
      .from("expense_documents")
      .insert({
        company_id: data.company_id,
        created_by: userId,
        status: "new",
        source: "web",
        supplier_name: p.supplier_name,
        supplier_ico: p.supplier_ico,
        supplier_ic_dph: p.supplier_ic_dph,
        document_number: p.invoice_number,
        issue_date: p.issue_date,
        total_amount: p.amount_total,
        net_amount: zaklad,
        vat_amount: dph,
        vat_rate: sadzba,
        vat_breakdown: rozpis,
        supplier_country: p.supplier_country ?? null,
        currency: p.currency ?? "EUR",
        payment_method: ["hotovost", "karta", "prevod"].includes(p.payment_method)
          ? p.payment_method
          : "prevod",
        category: p.category,
        note: p.note,
        items: p.items ?? null,
        pohoda_predkontacia: p.pohoda_predkontacia,
        pohoda_clenenie_dph: p.pohoda_clenenie_dph,
        kv_clenenie: p.kv_clenenie,
        odpocet: p.odpocet !== false,
        file_path,
        file_mime: p.file_mime ?? null,
        file_size: p.file_size ?? null,
      })
      .select("id")
      .single();
    if (e3 || !doklad) {
      if (file_path) await supabase.storage.from("expense-receipts").remove([file_path]);
      throw new Error(e3?.message ?? "Doklad sa nepodarilo vytvoriť.");
    }

    // Úhrada z účtu ide s dokladom.
    await supabase
      .from("bank_transactions")
      .update({ matched_expense_id: doklad.id, matched_purchase_invoice_id: null })
      .eq("matched_purchase_invoice_id", p.id);

    if (p.file_path) await supabase.storage.from("purchase-invoices").remove([p.file_path]);
    const { error: e4 } = await supabase.from("purchase_invoices").delete().eq("id", p.id);
    if (e4) throw new Error(e4.message);
    return { id: doklad.id as string };
  });

/**
 * XML pre Pohodu s prijatými faktúrami — zaúčtovanými aj nezaúčtovanými
 * (tie idú s predvolenou predkontáciou firmy), bez čakania na mesačné
 * odovzdanie. Koncept a stornovaná sa vynechajú.
 *
 * `oznacit` ich zapíše ako odovzdané, aby ich konektor neposlal druhýkrát.
 */
export const exportPrijatychPohodaFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) =>
    z
      .object({
        company_id: z.string().uuid(),
        ids: z.array(z.string().uuid()).min(1).max(2000),
        oznacit: z.boolean().optional(),
        /** Dátum zaúčtovania pre doklady z uzavretého obdobia (inak dátum dokladu). */
        datum_zauctovania: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullish(),
        /** Aj už odovzdané — inak sa vynechajú, aby ich Pohoda nedostala dvakrát. */
        aj_odovzdane: z.boolean().optional(),
        /** Poradie faktúr v dávke. */
        radenie: z.enum(["datum", "cislo", "nahratie"]).nullish(),
        /** Človek videl upozornenia (`varovania`) a export potvrdil. */
        potvrdene_varovania: z.boolean().optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const supabase = context.supabase as any;
    // Po dávkach id — 1 200 vybraných faktúr urobilo 48 kB URL a databáza
    // odpovedala len „Bad Request“ (PALIERA 24. 11.).
    const { poDavkach } = await import("./strankovanie");
    const [{ data: firma }, riadky] = await Promise.all([
      supabase.from("companies").select("*").eq("id", data.company_id).single(),
      poDavkach<any>(data.ids, (kus) =>
        supabase
          .from("purchase_invoices")
          .select("*")
          .eq("company_id", data.company_id)
          .in("id", kus)
          .is("deleted_at", null),
      ),
    ]);
    const { zapocitatelna } = await import("./samofakturacia");
    const { prijataAkoDoklad } = await import("./prijate-do-pohody");
    const preskocene: string[] = [];
    const kandidati = (riadky ?? []).filter((p: any) => {
      // Aj nezaúčtovaná — do Pohody ide s predvolenou predkontáciou firmy (alebo bez nej).
      if (p.status === "draft" || p.status === "cancelled")
        return preskocene.push(`${p.invoice_number}: ${p.status === "draft" ? "koncept" : "stornovaná"}`), false;
      if (!zapocitatelna(p)) return preskocene.push(`${p.invoice_number}: neodsúhlasená samofaktúra`), false;
      // Označiť ako odovzdanú druhýkrát nemožno — v Pohode by bola dvakrát.
      if (p.exported_at && (data.aj_odovzdane === false || data.oznacit))
        return (
          preskocene.push(
            `${p.invoice_number} — už je odovzdaná do Pohody — znova ju pošlete až po vrátení (Vrátiť z Pohody)`,
          ),
          false
        );
      return true;
    });
    const { ok: schvalene, cakaju } = await (await import("./schvalovanie.server")).lenSchvalene(
      supabase,
      data.company_id,
      "prijata",
      kandidati,
    );
    if (cakaju) preskocene.push(`${cakaju} čaká na schválenie`);
    if (!schvalene.length) throw new Error(preskocene.join(" · ") || "Nie je čo vyviezť.");

    const { buildPohodaExpensesXml, podlaRoka, datumDphPoOdovzdani } = await import("./export.server");
    const { nastaveniaDokladov } = await import("./predkontacie.server");
    const nastavenia = {
      predkontaciaPrijata: firma?.pohoda_predkontacia_prijata,
      clenenieDphPrijata: firma?.pohoda_clenenie_dph_prijata,
      kvPrijata: firma?.kv_clenenie_prijata,
      predkontaciaRozuctovat: firma?.pohoda_predkontacia_rozuctovat,
      ...(await nastaveniaDokladov(supabase, firma, schvalene.map(prijataAkoDoklad))),
      datumZauctovaniaPevny: data.datum_zauctovania ?? null,
      // Po potvrdení idú aj doklady so závažnou chybou (obsahová prekážka).
      ajSPrekazkami: Boolean(data.potvrdene_varovania),
    };
    // Duplicitná faktúra (to isté číslo od toho istého dodávateľa) do Pohody nejde.
    {
      const { oznacDuplicity } = await import("./duplicita-zauctovania.server");
      await oznacDuplicity(supabase, data.company_id, "prijata", schvalene.filter((p: any) => !p.exported_at));
    }
    /*
      Kontrola pred odovzdaním. Faktúra cudzej firmy a duplicita do súboru
      nejdú nikdy; obsahová prekážka (zlé DPH, chýbajúce členenie, kurz…) je
      „Závažné“ upozornenie — po potvrdení ide doklad aj tak (Patrik 13. 11.).
    */
    const { prekazkaStavuDokladu, prekazkaDokladu } = await import("./pohoda-kontrola");
    const { zoradNaExport } = await import("./export-radenie");
    const zavazne: string[] = [];
    const ok = zoradNaExport(schvalene, data.radenie ?? null).filter((p: any) => {
      const d = prijataAkoDoklad(p);
      const stav = prekazkaStavuDokladu(d);
      if (stav) return preskocene.push(stav), false;
      const dovod = prekazkaDokladu(d, firma ?? {}, { ...nastavenia, ajSPrekazkami: false });
      if (dovod) zavazne.push(dovod);
      return true;
    });
    if (!ok.length) throw new Error(preskocene.join(" · ") || "Nie je čo vyviezť.");
    /*
      Závažné aj upozornenia (sadzba DPH, prenesenie, predkontácia) export
      nezastavia — prvé volanie ich vráti a súbor nevyrobí; po potvrdení sa
      zavolá znova s `potvrdene_varovania`.
    */
    if (!data.potvrdene_varovania) {
      const { varovaniaPrijatejPredExportom } = await import("./export-varovania");
      const varovania = ok.flatMap((p: any) => varovaniaPrijatejPredExportom(p, firma, nastavenia));
      if (varovania.length || zavazne.length)
        return {
          xml: "",
          fileName: "",
          subory: [] as { xml: string; fileName: string; pocet: number }[],
          pocet: 0,
          preskocene,
          zavazne,
          varovania,
          nepresunute: [] as string[],
        };
    }
    // Prelom rokov: každý rok do vlastného súboru (Pohoda importuje do jedného roka).
    const roky = data.datum_zauctovania ? [{ rok: "", doklady: ok }] : podlaRoka(ok, (p: any) => p.delivery_date || p.issue_date);
    const den0 = dnesBratislava();
    // Firma na konci názvu, aby sa súbor dal nájsť v Stiahnutých.
    const { nazovSuboruSFirmou } = await import("./nazov-suboru-firmy");
    const subory = roky.map((r) => ({
      xml: buildPohodaExpensesXml({ company: firma, doklady: r.doklady.map(prijataAkoDoklad), nastavenia }),
      fileName: nazovSuboruSFirmou(
        roky.length > 1
          ? `pohoda-prijate-${r.rok}-${den0}.xml`
          : ok.length === 1
            ? `pohoda-${String(ok[0].invoice_number).replace(/[^\w.-]+/g, "_")}.xml`
            : `pohoda-prijate-${den0}.xml`,
        firma,
      ),
      pocet: r.doklady.length,
    }));
    const xml = subory[0].xml;
    /*
      Doklady, ktoré Pohoda dostala s dátumom zaúčtovania v odpočte, ale vo
      Fakteri sa ich `datum_dph` presunúť nepodarilo (zamknuté obdobie DPH).
    */
    const nepresunute: string[] = [];
    if (data.oznacit) {
      // Čo Pohoda dostala, sa uloží — inak by sa neskôr nedalo porovnať.
      const { ulozOdoslaneXml } = await import("./pohoda-odoslane-xml.server");
      for (const [i, r] of roky.entries()) {
        const jobId = await ulozOdoslaneXml(supabase, {
          companyId: data.company_id,
          userId: context.userId as string,
          fileName: subory[i].fileName.replace(/^pohoda-(?!prijate)/, "pohoda-prijate-"),
          xml: subory[i].xml,
          pocet: r.doklady.length,
        });
        // Po dávkach a s kontrolou chyby — neoznačená faktúra by odišla aj nabudúce
        // a v Pohode by bola dvakrát.
        const oznacene = new Date().toISOString();
        /*
          Dátum zaúčtovania (Timotea 8. 12. 2026): Pohoda dostala odpočet
          v tento deň, tak sa doklad aj vo Fakteri presunie do toho istého
          obdobia DPH — `datum_dph` sa zapíše v tom istom update ako
          odovzdanie (história dokladu ho zaznamená). Samozdanenie, zálohové
          a doklady s rovnakým dátumom sa nemenia (`datumDphPoOdovzdani`).
        */
        const presun = new Map<string, string>();
        if (data.datum_zauctovania)
          for (const p of r.doklady) {
            const novy = datumDphPoOdovzdani(prijataAkoDoklad(p), firma, nastavenia);
            if (novy) presun.set(p.id, novy);
          }
        await poDavkach<any>(
          r.doklady.filter((p: any) => !presun.has(p.id)).map((p: any) => p.id),
          (kus) =>
            supabase
              .from("purchase_invoices")
              .update({ exported_at: oznacene, export_job_id: jobId })
              .in("id", kus)
              .select("id"),
        );
        for (const p of r.doklady.filter((x: any) => presun.has(x.id))) {
          const datumDph = presun.get(p.id) as string;
          const { error } = await supabase
            .from("purchase_invoices")
            .update({ exported_at: oznacene, export_job_id: jobId, datum_dph: datumDph })
            .eq("id", p.id)
            .select("id");
          if (!error) continue;
          /*
            Zámok obdobia (`locked_until`) presun z uzavretého obdobia
            odmietne — doklad sa aj tak musí označiť ako odovzdaný, inak by
            do Pohody odišiel druhýkrát. Dátum DPH vo Fakteri ostane.
          */
          const { error: e2 } = await supabase
            .from("purchase_invoices")
            .update({ exported_at: oznacene, export_job_id: jobId })
            .eq("id", p.id)
            .select("id");
          if (e2) throw new Error(e2.message || "Označenie odovzdania zlyhalo.");
          nepresunute.push(`${p.invoice_number ?? p.id}: ${error.message}`);
        }
      }
    }
    const den = dnesBratislava();
    return {
      xml,
      fileName: subory[0].fileName,
      subory,
      pocet: ok.length,
      preskocene,
      zavazne: [] as string[],
      varovania: [] as string[],
      /** V Pohode s dátumom zaúčtovania, vo Fakteri sa obdobie DPH nepresunulo. */
      nepresunute,
    };
  });
