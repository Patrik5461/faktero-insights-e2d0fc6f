import { sUctomFaktury } from "./platobny-ucet";
import { menoOdosielatela } from "@/lib/bezpecny-text";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { hodnotyMailu, jazykFaktury, predvolenyMailFaktury, vlastnyMailFirmy } from "./email-jazyk";
import { krajinaDane } from "./vat-rates";
import { doplnPremenne, hodnotyPremennych } from "./email-sablony";

export type SendInvoiceEmailInput = {
  company_id: string;
  invoice_id: string;
  /** Adresát; môže niesť aj viac adries oddelených čiarkou/bodkočiarkou. */
  recipient_email?: string | null;
  /** Adresáti z okna odoslania (hlavný + ďalšie e-maily odberateľa, upravené človekom). */
  recipient_emails?: string[];
  /**
   * Pridať všetky ďalšie e-maily odberateľa z adresára — hromadné odoslanie,
   * appka a API bez adresáta (okno ich predvypĺňa samo).
   */
  s_dalsimi_emailmi?: boolean;
  subject?: string;
  message?: string;
  /** Priložiť k mailu aj súbory, ktoré visia na doklade. */
  s_prilohami?: boolean;
  /** Kto odosiela — pre strážcu odosielania; `null` pri verejnom API. */
  user_id?: string | null;
  /**
   * Odoslať s pôvodným (starším) dátumom vystavenia. Platí len pre doklad,
   * ktorý sa zmeniť nedá (uzamknuté obdobie, vyvezený do účtovníctva).
   */
  potvrdeny_stary_datum?: boolean;
  /**
   * Číslo faktúry, s ktorým okno predvyplnilo predmet a text. Ak sa číslo
   * medzitým zmenilo, nahradí sa v nich aktuálnym (`cislo-v-maile.ts`).
   */
  cislo_v_okne?: string | null;
  /**
   * Vzor PDF len pre prílohu tohto e-mailu (okno odoslania, Tony 11. 12. 2026).
   * Iný než predvolený vzor firmy sa kreslí do vlastného súboru ako jednorazové
   * PDF — uložené PDF ani jeho hash sa nemenia, verejná stránka faktúry
   * ostáva v predvolenom vzore. Neznámy kód sa ignoruje.
   */
  vzor?: string | null;
};

function applyVars(s: string, inv: any, company: any) {
  const jazyk = jazykFaktury(inv, company);
  // [PREMENNE] zo šablón podľa typu a jazyka dokladu.
  s = doplnPremenne(
    s,
    hodnotyPremennych({
      doklad: inv,
      jazyk,
      firma: company?.name ?? "",
      iban: sUctomFaktury(company ?? {}, inv).iban ?? "",
      krajina: krajinaDane(company?.country),
    }),
  );
  // Suma a dátum v zvyklostiach jazyka dokladu (nemecky „1.297,00 €“, „29.10.2026“).
  const { total, due_date } = hodnotyMailu(inv, jazyk);
  const pairs: Array<[string, string]> = [
    ["invoice_number", inv.invoice_number ?? ""],
    ["due_date", due_date],
    ["total", total],
    ["company_name", company?.name ?? ""],
    ["customer_name", inv.customer_name ?? ""],
    ["iban", sUctomFaktury(company ?? {}, inv).iban ?? ""],
    ["variable_symbol", inv.variable_symbol ?? inv.invoice_number ?? ""],
  ];
  let out = s;
  for (const [k, v] of pairs) {
    out = out.split(`{{${k}}}`).join(v).split(`{${k}}`).join(v);
  }
  return out;
}

function arrayBufferToBase64(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + chunk)) as any);
  }
  // btoa exists in Workers/SSR
  return btoa(binary);
}

export async function sendInvoiceEmail(input: SendInvoiceEmailInput) {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) throw new Error("RESEND_API_KEY nie je nakonfigurovaný.");

  const { data: invoice, error } = await supabaseAdmin
    .from("invoices")
    .select("*")
    .eq("id", input.invoice_id)
    .eq("company_id", input.company_id)
    .maybeSingle();
  if (error || !invoice) throw new Error("Faktúra nenájdená");
  if (invoice.status === "cancelled") throw new Error("Stornovanú faktúru nemožno odoslať.");
  // Schvaľovanie: odoslať až po schválení, ak si to firma zapla. Tu, nie vo
  // volajúcom — tou istou cestou idú web, appka aj verejné API.
  await (await import("./schvalovanie.server")).overOdoslanie(input.company_id, invoice.id);
  // Prvé odoslanie len s dnešným dátumom vystavenia — pred záznamom o pokuse,
  // odmietnutie nie je zlyhané odoslanie.
  await (
    await import("./datum-vystavenia.server")
  ).overDatumPredOdoslanim(invoice.id, input.company_id, input.potvrdeny_stary_datum);

  const { data: company } = await supabaseAdmin
    .from("companies")
    .select("*")
    .eq("id", input.company_id)
    .single();

  /*
    Adresáti: zadaní z okna/API, inak e-mail z faktúry; s ďalšími e-mailmi
    odberateľa, keď o ne volajúci požiada. Strážca odosielania počíta každého
    adresáta zvlášť (stropy na mail, doklad aj deň).
  */
  const { zostavAdresatov } = await import("./dalsie-emaily");
  const zadane = [...(input.recipient_emails ?? []), input.recipient_email];
  const kontakt =
    input.s_dalsimi_emailmi || !zadane.some((z) => String(z ?? "").trim())
      ? await (await import("./dalsie-emaily.server")).kontaktOdberatela(
          input.company_id,
          invoice.customer_id,
        )
      : null;
  const adresati = zostavAdresatov({
    zadane,
    hlavny: invoice.customer_email || kontakt?.email,
    dalsie: kontakt?.dalsie,
    sDalsimi: input.s_dalsimi_emailmi,
  });

  /*
   * Záznam o pokuse vzniká hneď, nie až tesne pred odoslaním.
   *
   * Predtým sa zapisoval až po vyrobení PDF, takže keď sa odosielanie
   * rozbilo skôr — a práve tam trvá najdlhšie — neostala po pokuse žiadna
   * stopa. Faktúra vyzerala neodoslaná a nedalo sa zistiť prečo.
   */
  const { data: log, error: logErr } = await supabaseAdmin
    .from("invoice_email_logs")
    .insert({
      company_id: input.company_id,
      invoice_id: invoice.id,
      // Viac adresátov v jednom zázname — jeden e-mail, jedna doručenka.
      recipient_email: adresati.join(", "),
      subject: predvolenyMailFaktury(
        jazykFaktury(invoice, company),
        (invoice as any).type,
        krajinaDane(company?.country),
      ).predmet.replace("{invoice_number}", String(invoice.invoice_number ?? "")),
      status: "pending",
    })
    .select("id")
    .single();
  if (logErr || !log)
    throw new Error(logErr?.message ?? "Záznam o odoslaní sa nepodarilo založiť.");

  try {
    // Look up active payment link (used both for PDF embed and email CTA)
    let paymentLinkUrl: string | null = null;
    try {
      const { data: link } = await supabaseAdmin
        .from("invoice_payment_links")
        .select("token, status, expires_at")
        .eq("invoice_id", invoice.id)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (
        link &&
        link.status !== "cancelled" &&
        (!link.expires_at || new Date(link.expires_at) > new Date())
      ) {
        const base = (process.env.APP_PUBLIC_URL ?? "https://www.faktero.sk").replace(/\/+$/, "");
        paymentLinkUrl = `${base}/pay/${link.token}`;
      }
    } catch {
      /* ignore */
    }

    // Ensure a fresh PDF exists (regenerates when the cached copy is stale)
    const { ensureInvoicePdf } = await import("./invoice-pdf.server");
    const { path: pdfPath } = await ensureInvoicePdf(invoice.id, { vzor: input.vzor ?? null });

    const { data: pdfBlob, error: dlErr } = await supabaseAdmin.storage
      .from("invoice-pdfs")
      .download(pdfPath);
    if (dlErr || !pdfBlob) throw new Error(dlErr?.message ?? "PDF sa nepodarilo načítať.");
    const pdfB64 = arrayBufferToBase64(await pdfBlob.arrayBuffer());

    let tplSubject: string | undefined;
    let tplBody: string | undefined;
    /*
      Šablóna podľa typu a jazyka dokladu (Nastavenia → E-mailové šablóny).
      Keď žiadna nesedí, platí stará jedna šablóna „Odoslanie faktúry“.
    */
    try {
      const { sablonaPreDoklad } = await import("./email-sablony.server");
      const s = await sablonaPreDoklad(
        input.company_id,
        (invoice as any).type,
        jazykFaktury(invoice, company),
      );
      if (s) {
        tplSubject = s.predmet;
        tplBody = s.text;
      }
    } catch {
      /* ignore */
    }
    if (tplSubject === undefined) {
      try {
        const { getEmailTemplate } = await import("./email-templates.server");
        const tpl = await getEmailTemplate(input.company_id, "invoice_send");
        if (tpl.fromDb) {
          tplSubject = tpl.subject;
          tplBody = tpl.body;
        }
      } catch {
        /* ignore */
      }
    }

    /*
      Poradie: text z formulára, šablóna firmy, predvolený text firmy — tie sa
      nemenia. Až keď firma nemá nič vlastné, ide predvolený mail v jazyku
      dokladu (nemecká faktúra → nemecký mail).
    */
    const predvoleny = predvolenyMailFaktury(
      jazykFaktury(invoice, company),
      (invoice as any).type,
      krajinaDane(company?.country),
    );
    const vlastny = vlastnyMailFirmy(company, jazykFaktury(invoice, company));
    // Predmet a text z okna nesú číslo z chvíle otvorenia — tu sa zladí s aktuálnym.
    const { sAktualnymCislom } = await import("./cislo-v-maile");
    const zOkna = (text: string | undefined) =>
      sAktualnymCislom(text, input.cislo_v_okne, invoice.invoice_number);
    const subject = zOkna(input.subject) ?? tplSubject ?? vlastny.predmet ?? predvoleny.predmet;
    const message = zOkna(input.message) ?? tplBody ?? vlastny.text ?? predvoleny.text;
    const finalSubject = applyVars(subject, invoice, company);
    const finalMessage = applyVars(message, invoice, company);

    // Append online payment CTA to plain + HTML body when a link is active
    const ctaPlain = paymentLinkUrl
      ? `\n\nFaktúru môžete zaplatiť online kliknutím na tento odkaz: ${paymentLinkUrl}`
      : "";
    const { podpisHtml, podpisText } = await import("./email-podpis");
    const finalPlain = finalMessage + ctaPlain + podpisText(company ?? {});
    const ctaHtml = paymentLinkUrl
      ? `<div style="margin-top:24px;padding-top:20px;border-top:1px solid #e5e7eb">
         <p style="margin:0 0 12px;font-family:Inter,Arial,sans-serif;font-size:14px;color:#111">
           Faktúru môžete zaplatiť online:
         </p>
         <a href="${escapeAttr(paymentLinkUrl)}" style="display:inline-block;background:#12734f;color:#fff;text-decoration:none;font-family:Inter,Arial,sans-serif;font-size:14px;font-weight:600;padding:12px 22px;border-radius:8px">
           Zaplatiť online
         </a>
         <p style="margin:10px 0 0;font-family:Inter,Arial,sans-serif;font-size:12px;color:#6b7280;word-break:break-all">
           Alebo otvorte: <a href="${escapeAttr(paymentLinkUrl)}" style="color:#12734f">${escapeHtml(paymentLinkUrl)}</a>
         </p>
       </div>`
      : "";
    const bodyHtml =
      `<div style="font-family:Inter,Arial,sans-serif;font-size:14px;color:#111;white-space:pre-wrap">${escapeHtml(finalMessage)}</div>` +
      ctaHtml +
      podpisHtml(company ?? {});

    const prilohyMail = await import("./prilohy-mail.server");
    const { prilohy, vynechane, odkaz } = input.s_prilohami
      ? await prilohyMail.prilohyDoMailu("invoice", input.company_id, input.invoice_id)
      : { prilohy: [], vynechane: [] as string[], odkaz: null };
    // Čo sa do mailu nezmestí, dostane príjemca ako podpísaný odkaz na stiahnutie.
    const odkazPriloh = prilohyMail.odkazNaPrilohyDoMailu(odkaz, jazykFaktury(invoice, company));

    const senderName = menoOdosielatela(company?.email_sender_name || company?.name);
    const fromEmail = process.env.RESEND_FROM_EMAIL || "faktury@faktero.sk";
    const from = `${senderName} <${fromEmail}>`;

    // Vlastný SMTP firmy, keď ho má zapnutý; inak Resend.
    const { posliMailFirmy } = await import("./odoslanie-mailu.server");
    const odoslane = await posliMailFirmy(input.company_id, {
      from,
      fromName: senderName,
      to: adresati,
      subject: finalSubject,
      reply_to: company?.email_reply_to || undefined,
      text: finalPlain + odkazPriloh.text,
      html: bodyHtml + odkazPriloh.html,
      attachments: [{ filename: `${invoice.invoice_number}.pdf`, content: pdfB64 }, ...prilohy],
      ochrana: {
        userId: input.user_id ?? null,
        druh: "faktura",
        dokladId: invoice.id,
        sprava: finalMessage,
      },
    });
    const json = { id: odoslane.id };
    await supabaseAdmin
      .from("invoice_email_logs")
      .update({
        status: "sent",
        // Predmet a text sa dopĺňajú až tu — pri založení záznamu ešte nie sú
        // zostavené zo šablóny firmy.
        subject: finalSubject,
        // S odkazom na veľké prílohy — odosielateľ ho tak nájde aj v histórii.
        message: finalPlain + odkazPriloh.text,
        provider_message_id: json?.id ?? null,
        sent_at: new Date().toISOString(),
      })
      .eq("id", log.id);

    // Update invoice as sent
    const { data: updated } = await supabaseAdmin
      .from("invoices")
      .update({
        status: invoice.status === "draft" || invoice.status === "issued" ? "sent" : invoice.status,
        sent_at: new Date().toISOString(),
      })
      .eq("id", invoice.id)
      .select()
      .single();

    // Webhook: invoice.sent
    const { triggerEvent, invoicePayload } = await import("./webhook-trigger.server");
    await triggerEvent({
      company_id: input.company_id,
      event: "invoice.sent",
      data: invoicePayload(updated ?? invoice),
    });

    return {
      ok: true,
      message_id: json?.id ?? null,
      log_id: log.id,
      adresati,
      vynechane,
      odkaz_prilohy: odkaz?.url ?? null,
    };
  } catch (e: any) {
    await supabaseAdmin
      .from("invoice_email_logs")
      .update({
        status: "failed",
        error_message: String(e?.message ?? "unknown").slice(0, 500),
      })
      .eq("id", log.id);
    throw e;
  }
}

function escapeHtml(s: string) {
  return s.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!,
  );
}

function escapeAttr(s: string) {
  return s.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!,
  );
}
