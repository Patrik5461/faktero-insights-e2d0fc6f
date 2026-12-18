import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { vsZCislaDokladu } from "@/lib/faktero/variabilny-symbol";
import { nextInvoiceNumberDetailed } from "./invoice-numbering.server";
import { triggerEvent, invoicePayload } from "./webhook-trigger.server";
import { advanceNextRun, type Frequency } from "./opakovane";

import { dnesBratislava } from "@/lib/faktero/datum-vystavenia";
export { advanceNextRun };
export type { Frequency };

/** Generate a single invoice from a recurring template by id. */
export async function runRecurring(id: string, runType: "manual" | "automatic" = "automatic") {
  const { data: rec, error } = await supabaseAdmin
    .from("recurring_invoices")
    .select("*")
    .eq("id", id)
    .single();
  if (error || !rec) throw new Error("Recurring not found");
  if (!rec.active) return { skipped: true, reason: "inactive" };
  // Mazanie je mäkké. Bez tejto kontroly by zmazaná šablóna fakturovala ďalej
  // donekonečna a nebolo by ju ako zastaviť inak než deaktivovaním.
  if (rec.deleted_at) return { skipped: true, reason: "deleted" };

  const items = Array.isArray(rec.items) ? rec.items : [];
  if (!items.length) return { skipped: true, reason: "no_items" };

  const logRun = async (
    status: string,
    invoice_id: string | null,
    error_message: string | null,
  ) => {
    try {
      await supabaseAdmin.from("recurring_invoice_logs" as any).insert({
        recurring_invoice_id: rec.id,
        company_id: rec.company_id,
        invoice_id,
        run_type: runType,
        status,
        error_message,
      });
    } catch (e) {
      console.error("[recurring] log error", e);
    }
  };

  // Dnešok podľa Bratislavy (toISOString() je UTC — po polnoci by vyšiel včerajšok).
  const { dnesBratislava } = await import("./datum-vystavenia");
  const today = dnesBratislava();
  const dueDays = Number(rec.due_days ?? 14);
  const due = new Date(new Date(`${today}T00:00:00Z`).getTime() + dueDays * 86400000)
    .toISOString()
    .slice(0, 10);

  /*
    Položka bez sadzby dostane základnú sadzbu krajiny firmy (neplatiteľ 0 %),
    nie pevných 23 % — česká firma by inak fakturovala sadzbou, ktorá v CZ
    neexistuje. Hlavička sa sčíta zo zaokrúhlených riadkov, aby s nimi sedela.
  */
  const { data: firma } = await supabaseAdmin
    .from("companies")
    .select("country, vat_payer, vat_payer_od, vat_payer_do, invoice_language")
    .eq("id", rec.company_id)
    .maybeSingle();
  const { krajinaDane, zakladnaSadzba } = await import("./vat-rates");
  // Platiteľ k dňu vystavenia (= dodania) — „platiteľ od/do“; bez nich ako doteraz `vat_payer`.
  const { maHranicePlatitelstva, platitelKuDnu } = await import("./dph-rezim");
  const platitelDnes = maHranicePlatitelstva(firma) ? platitelKuDnu(firma, today) : Boolean(firma?.vat_payer);
  const predvolenaSadzba = platitelDnes
    ? zakladnaSadzba(krajinaDane(firma?.country), today)
    : 0;
  const riadky = items.map((it: any) => {
    const sadzba = it.vat_rate ?? predvolenaSadzba;
    const line = +(Number(it.quantity) * Number(it.unit_price)).toFixed(2);
    const vat = +((line * Number(sadzba)) / 100).toFixed(2);
    return { it, sadzba, line, vat };
  });
  // Značky obdobia ([MESIAC], [MINULY_MESIAC]…) podľa dňa vystavenia v jazyku krajiny firmy.
  const { doplnObdobie } = await import("./opakovane-premenne");
  /*
    Jazyk faktúry = jazyk šablóny (recurring_invoices.language) > odberateľ >
    firma > krajina firmy. Do faktúry sa zapíše len jazyk šablóny — inak ho
    doplní spúšťač v databáze (faktero_predvoleny_jazyk_dokladu). Značky
    obdobia sa píšu v tom istom jazyku, aký bude mať faktúra.
  */
  const { jeJazykDokladu, vyberJazykDokladu } = await import("./faktura-jazyk");
  const { data: odberatelJazyk } = rec.customer_id
    ? await supabaseAdmin
        .from("customers")
        .select("invoice_language")
        .eq("id", rec.customer_id)
        .eq("company_id", rec.company_id)
        .maybeSingle()
    : { data: null };
  const jazyk = vyberJazykDokladu({
    rucne: rec.language,
    odberatel: odberatelJazyk as any,
    firma: firma as any,
  });
  const obdobie = <T extends string | null | undefined>(x: T) => doplnObdobie(x, today, jazyk);
  const subtotal = +riadky.reduce((a: number, r: any) => a + r.line, 0).toFixed(2);
  const vatTotal = +riadky.reduce((a: number, r: any) => a + r.vat, 0).toFixed(2);

  const hlavicka: Record<string, any> = {
    company_id: rec.company_id,
    customer_id: rec.customer_id ?? null,
    issue_date: today,
    // Dátum dodania patrí na faktúru (§ 74 ods. 1 písm. f); bez neho PDF
    // ukazovalo „Dátum dodania —“.
    delivery_date: today,
    // Dátum daňovej povinnosti = DUZP (bežná faktúra).
    datum_dph: today,
    due_date: due,
    currency: rec.currency ?? "EUR",
    payment_method: rec.payment_method ?? "bank_transfer",
    customer_name: rec.customer_name,
    customer_ico: rec.customer_ico,
    customer_dic: rec.customer_dic,
    customer_ic_dph: rec.customer_ic_dph,
    customer_street: rec.customer_street,
    customer_city: rec.customer_city,
    customer_zip: rec.customer_zip,
    customer_country: rec.customer_country ?? "SK",
    customer_email: rec.customer_email,
    subtotal,
    vat_total: vatTotal,
    total: +(subtotal + vatTotal).toFixed(2),
    notes: obdobie(rec.notes ?? null),
    // Text nad položkami zo šablóny — bez neho by faktúra z paušálu
    // nepovedala, za čo je.
    intro_note: obdobie(rec.intro_note ?? null),
    status: "issued",
    ...(jeJazykDokladu(rec.language) ? { language: rec.language } : {}),
    // Pätička „Vystavil“: faktúru z cronu podpisuje autor šablóny, nie systém.
    created_by: rec.created_by ?? null,
  };
  /*
    Faktúra v cudzej mene potrebuje daň aj v domácej mene firmy (kurz ECB/ČNB)
    — formulár ju dopĺňa po vystavení, šablóna ju doteraz vynechávala.
  */
  const { doplnovacKurzov } = await import("./kurz-dokladu.server");
  Object.assign(hlavicka, await doplnovacKurzov(rec.company_id)("invoices", hlavicka));
  /*
    Číslo sa pýta až tesne pred zápisom a pri kolízii (súbežne vystavená
    faktúra v tom istom rade) znova — inak by opakovaná faktúra v ten deň
    jednoducho nevznikla.
  */
  const { sOpakovanimPriKoliziiCisla } = await import("./kolizia-cisla");
  const { data: inv, error: insErr } = await sOpakovanimPriKoliziiCisla<any>(async () => {
    const { invoice_number, sequence_number, series_id } = await nextInvoiceNumberDetailed(
      rec.company_id,
      today,
      "regular",
      rec.number_series_id ?? null,
    );
    return supabaseAdmin
      .from("invoices")
      .insert({
        ...hlavicka,
        invoice_number,
        sequence_number,
        // Rad, z ktorého číslo naozaj prišlo — aj keď šablóna nemá vybraný vlastný.
        number_series_id: series_id,
        variable_symbol: vsZCislaDokladu(invoice_number) || null,
      } as any)
      .select()
      .single();
  });
  if (insErr || !inv) {
    await logRun("failed", null, insErr?.message ?? "Invoice insert failed");
    throw new Error(insErr?.message ?? "Invoice insert failed");
  }

  const rows = riadky.map(({ it, sadzba, line, vat }: any, i: number) => {
    return {
      invoice_id: inv.id,
      position: i,
      name: obdobie(it.name),
      description: obdobie(it.description ?? null),
      quantity: it.quantity,
      unit: it.unit ?? "ks",
      unit_price: it.unit_price,
      vat_rate: sadzba,
      subtotal: line,
      vat_amount: vat,
      total: +(line + vat).toFixed(2),
    };
  });
  const { error: itErr } = await supabaseAdmin.from("invoice_items").insert(rows);
  if (itErr) {
    await logRun("failed", inv.id, itErr.message);
    throw new Error(itErr.message);
  }

  // Členenie DPH, KV a predkontácia (clenenie-vystavenej.server.ts) — pred PDF a webhookom.
  {
    const { uplatniClenenieNovej } = await import("./clenenie-vystavenej.server");
    const kody = await uplatniClenenieNovej(inv.id);
    if (kody) Object.assign(inv, kody);
  }

  // Generate PDF (best effort, non-fatal)
  try {
    const { ensureInvoicePdf } = await import("./invoice-pdf.server");
    await ensureInvoicePdf(inv.id, { force: true });
  } catch (e) {
    console.error("[recurring] pdf error", e);
  }

  // Webhook
  try {
    await triggerEvent({
      company_id: rec.company_id,
      event: "invoice.created",
      data: invoicePayload(inv),
    });
  } catch (e) {
    console.error("[recurring] webhook error", e);
  }

  // Advance schedule
  const newNext = advanceNextRun(rec.next_run, rec.frequency as Frequency);
  await supabaseAdmin
    .from("recurring_invoices")
    .update({
      last_run_at: new Date().toISOString(),
      last_invoice_id: inv.id,
      next_run: newNext,
    })
    .eq("id", rec.id);

  await logRun("success", inv.id, null);
  return { skipped: false, invoice_id: inv.id, next_run: newNext };
}

/** Run all due recurring templates across all companies. */
export async function runAllDueRecurring() {
  const today = dnesBratislava();
  const { data: due } = await supabaseAdmin
    .from("recurring_invoices")
    .select("id")
    .eq("active", true)
    .is("deleted_at", null)
    .lte("next_run", today);
  const results: { id: string; ok: boolean; error?: string; invoice_id?: string }[] = [];
  for (const r of due ?? []) {
    try {
      const res = await runRecurring(r.id);
      results.push({ id: r.id, ok: true, invoice_id: res.invoice_id });
    } catch (e: any) {
      console.error("[recurring]", r.id, e);
      results.push({ id: r.id, ok: false, error: e?.message ?? "unknown" });
    }
  }
  return { processed: results.length, results };
}
