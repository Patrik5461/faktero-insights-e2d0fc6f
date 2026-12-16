import { createServerFn } from "@tanstack/react-start";
import { menoOdosielatela } from "@/lib/bezpecny-text";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { hlavickaPdfPonuky, jazykPonuky, predvolenyMailPonuky } from "./ponuka-jazyk";

const Input = z.object({
  quoteId: z.string().uuid(),
  recipient_email: z.string().email().max(255),
  subject: z.string().max(255).optional(),
  message: z.string().max(5000).optional(),
  /** Priložiť k mailu aj súbory, ktoré visia na ponuke. */
  s_prilohami: z.boolean().optional(),
});

function escapeHtml(s: string) {
  return s.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!,
  );
}

function b64(buf: ArrayBuffer | Uint8Array) {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let bin = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + chunk)) as any);
  }
  return btoa(bin);
}

export const sendQuoteEmailFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => Input.parse(d))
  .handler(async ({ data, context }) => {
    const apiKey = process.env.RESEND_API_KEY;
    if (!apiKey) throw new Error("RESEND_API_KEY nie je nakonfigurovaný.");
    const { data: q, error } = await context.supabase
      .from("quotes")
      .select("*")
      .eq("id", data.quoteId)
      .maybeSingle();
    if (error || !q) throw new Error("Cenová ponuka nenájdená");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { assertOdoslaniePovolene } = await import("./active-check.server");
    await assertOdoslaniePovolene(q.company_id);
    const { data: company } = await supabaseAdmin
      .from("companies")
      .select("*")
      .eq("id", q.company_id)
      .single();

    // Ensure PDF
    // Cestu vie člen firmy prepísať a sťahuje sa servisným kľúčom — cudzia cesta
    // sa ignoruje a PDF sa vygeneruje nanovo do priečinka firmy.
    const { cestaPatriFirme } = await import("./cesta-firmy");
    let pdfPath = cestaPatriFirme(q.pdf_url as string | null, q.company_id)
      ? (q.pdf_url as string)
      : null;
    if (!pdfPath) {
      const { generateQuotePdf } = await import("./quote-pdf.functions");
      void generateQuotePdf; // type only
      // Inline regen using helper to avoid double serverFn call
      const [{ data: items }] = await Promise.all([
        supabaseAdmin.from("quote_items").select("*").eq("quote_id", q.id).order("position"),
      ]);
      // Logo aj pečiatka sú voliteľné — cenová ponuka sa vygeneruje aj bez nich.
      const { stiahniObrazokFirmy } = await import("./firma-obrazky.server");
      const [logo, stamp] = await Promise.all([
        stiahniObrazokFirmy(company?.logo_url, q.company_id),
        stiahniObrazokFirmy((company as any)?.stamp_url, q.company_id),
      ]);
      const logoBytes = logo?.bytes ?? null;
      const logoMime = logo?.mime ?? null;
      const { generateInvoicePdfBytes } = await import("./pdf-generator.server");
      const { menoAutora } = await import("./invoice-pdf.server");
      // Rovnaký nadpis a hlavička ako generateQuotePdf — v jazyku ponuky.
      const hlavicka = hlavickaPdfPonuky(q as any, company as any);
      const bytes = await generateInvoicePdfBytes({
        company,
        invoice: { ...q, language: hlavicka.jazyk },
        vystavil: await menoAutora((q as any).created_by),
        items: items ?? [],
        logoBytes,
        logoMime,
        stampBytes: stamp?.bytes ?? null,
        stampMime: stamp?.mime ?? null,
        documentLabel: hlavicka.documentLabel,
        numberLabel: hlavicka.numberLabel,
        hidePayment: true,
        // Platiaca firma nemá v pätičke „Vystavené cez Faktero“.
        bezZnackyFaktero: await (await import("./platiaci.server")).jeFirmaPlatiaca(q.company_id),
        metaOverride: hlavicka.metaOverride,
      });
      pdfPath = `${q.company_id}/quotes/${q.id}.pdf`;
      const { error: upErr } = await supabaseAdmin.storage
        .from("invoice-pdfs")
        .upload(pdfPath, bytes, {
          contentType: "application/pdf",
          upsert: true,
        });
      if (upErr) throw new Error(upErr.message);
      await supabaseAdmin.from("quotes").update({ pdf_url: pdfPath }).eq("id", q.id);
    }
    const { data: blob, error: dlErr } = await supabaseAdmin.storage
      .from("invoice-pdfs")
      .download(pdfPath);
    if (dlErr || !blob) throw new Error(dlErr?.message ?? "PDF sa nepodarilo načítať.");
    const pdfB64 = b64(await blob.arrayBuffer());

    // Jazyk mailu = jazyk ponuky (ponuka > jazyk firmy > krajina firmy), ako PDF.
    const jazyk = jazykPonuky(q as any, company as any);
    // Bez textu z okna (API, hromadné odoslanie) platí šablóna „Cenová ponuka“ firmy.
    let sablona: { predmet: string; text: string } | null = null;
    if (data.subject === undefined && data.message === undefined) {
      const { sablonaPreDoklad } = await import("./email-sablony.server");
      const { doplnPremenne, hodnotyPremennych } = await import("./email-sablony");
      const s = await sablonaPreDoklad(q.company_id, "ponuka", jazyk);
      if (s) {
        const h = hodnotyPremennych({
          doklad: {
            invoice_number: q.quote_number,
            total: q.total,
            currency: q.currency,
            due_date: q.valid_until,
            issue_date: q.issue_date,
            customer_name: q.customer_name,
          },
          typ: "ponuka",
          jazyk,
          firma: (company as any)?.name ?? "",
          iban: (company as any)?.iban ?? "",
        });
        sablona = { predmet: doplnPremenne(s.predmet, h), text: doplnPremenne(s.text, h) };
      }
    }
    const subject = (
      data.subject ??
      sablona?.predmet ??
      predvolenyMailPonuky(jazyk).predmet
    ).replaceAll("{quote_number}", q.quote_number);
    const message = (
      data.message ??
      sablona?.text ??
      predvolenyMailPonuky(jazyk).text
    ).replaceAll("{quote_number}", q.quote_number);
    const senderName = menoOdosielatela(company?.email_sender_name || company?.name);

    /*
      Tlačidlá na prijatie a zamietnutie. Bez nich odpoveď chodila e-mailom
      alebo telefónom a stav ponuky prepisoval dodávateľ ručne — teda často
      vôbec. Token vznikne raz a ostáva ponuke, aby starší odkaz nezmŕtvel.
    */
    const { zabezpecToken, tlacidlaDoMailu, tlacidlaDoTextu } =
      await import("./ponuka-odpoved.server");
    const token = await zabezpecToken(q.id, (q as any).approval_token);

    /*
      Odosielacia adresa je spoločná (faktury@faktero.sk), takže bez podpisu
      príjemca nevie, komu má odpísať alebo zavolať.
    */
    const { podpisHtml, podpisText } = await import("./email-podpis");

    const prilohyMail = await import("./prilohy-mail.server");
    const { prilohy, vynechane, odkaz } = data.s_prilohami
      ? await prilohyMail.prilohyDoMailu("quote", q.company_id, q.id)
      : { prilohy: [], vynechane: [] as string[], odkaz: null };
    // Čo sa do mailu nezmestí, dostane príjemca ako podpísaný odkaz na stiahnutie.
    const odkazPriloh = prilohyMail.odkazNaPrilohyDoMailu(odkaz, jazyk);

    const fromEmail = process.env.RESEND_FROM_EMAIL || "faktury@faktero.sk";
    // Ponuka ide z vlastného SMTP firmy, keď ho má zapnutý; inak Resend.
    let json: any = {};
    let chybaOdoslania: string | null = null;
    /** Mail zastavil strážca odosielania — hláška je pre človeka, bez „Resend error". */
    let zastavene = false;
    try {
      const { posliMailFirmy } = await import("./odoslanie-mailu.server");
      const r = await posliMailFirmy(q.company_id, {
        from: `${senderName} <${fromEmail}>`,
        fromName: senderName,
        to: [data.recipient_email],
        subject,
        reply_to: company?.email_reply_to || undefined,
        text:
          message +
          "\n" +
          tlacidlaDoTextu(token, q.valid_until) +
          odkazPriloh.text +
          podpisText(company ?? {}),
        html: `<div style="font-family:Inter,Arial,sans-serif;font-size:14px;color:#111;max-width:560px">
          <div style="white-space:pre-wrap">${escapeHtml(message)}</div>
          ${tlacidlaDoMailu({ token, cislo: q.quote_number, suma: q.total, mena: q.currency, platiDo: q.valid_until })}
          ${odkazPriloh.html}
          ${podpisHtml(company ?? {})}
        </div>`,
        attachments: [{ filename: `${q.quote_number}.pdf`, content: pdfB64 }, ...prilohy],
        ochrana: { userId: context.userId, druh: "ponuka", dokladId: q.id, sprava: message },
      });
      json = { id: r.id };
    } catch (e: any) {
      chybaOdoslania = String(e?.message ?? e);
      zastavene = e?.name === "OdosielanieZastavene";
      json = { message: chybaOdoslania };
    }
    const res = { ok: !chybaOdoslania };
    const text = chybaOdoslania ?? "";
    if (!res.ok) {
      const errMsg = json?.message ?? text.slice(0, 500);
      await supabaseAdmin.from("quote_email_logs" as any).insert({
        company_id: q.company_id,
        quote_id: q.id,
        recipient_email: data.recipient_email,
        subject,
        message,
        status: "failed",
        error_message: errMsg,
      });
      throw new Error(zastavene ? errMsg : `Resend error: ${errMsg}`);
    }

    await supabaseAdmin.from("quote_email_logs" as any).insert({
      company_id: q.company_id,
      quote_id: q.id,
      recipient_email: data.recipient_email,
      subject,
      message: message + odkazPriloh.text,
      status: "sent",
      provider_message_id: json?.id ?? null,
      sent_at: new Date().toISOString(),
    });

    await supabaseAdmin
      .from("quotes")
      .update({
        status: q.status === "draft" ? "sent" : q.status,
        sent_at: new Date().toISOString(),
      })
      .eq("id", q.id);
    return { ok: true, message_id: json?.id ?? null, vynechane, odkaz_prilohy: odkaz?.url ?? null };
  });
