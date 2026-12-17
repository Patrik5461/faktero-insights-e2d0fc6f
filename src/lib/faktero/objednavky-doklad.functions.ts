/**
 * Objednávky — PDF, odoslanie e-mailom a export do Pohody (ako v POHODE).
 *
 * Prijatá objednávka → „Potvrdenie objednávky“ odberateľovi; objednávka
 * dodávateľovi → „Objednávka“ dodávateľovi (po odoslaní sa sama označí ako
 * odoslaná, rovnako ako tlačidlo „Označiť ako odoslanú“).
 *
 * Čítanie aj zmena stavu idú klientom prihláseného používateľa (RLS). E-mail
 * ide výhradne cez `posliMailFirmy` — strážca odosielania (stropy, obsah,
 * pozastavenie, testovacia firma nič neodošle) — a pred ním
 * `assertOdoslaniePovolene` (po skončení predplatného sa neposiela).
 *
 * Pozor: z tohto súboru sa smie exportovať len `createServerFn` — obyčajný
 * export by do prehliadača pritiahol serverový kód.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { menoOdosielatela } from "@/lib/bezpecny-text";

const Druh = z.enum(["prijata", "vydana"]);
const Zaklad = z.object({
  company_id: z.string().uuid(),
  druh: Druh,
  id: z.string().uuid(),
});

function escapeHtml(s: string) {
  return s.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!,
  );
}

/** Vygeneruje PDF objednávky a vráti podpísaný odkaz na stiahnutie (1 h). */
export const pdfObjednavkyFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => Zaklad.parse(d))
  .handler(async ({ data, context }) => {
    const { nacitajObjednavkuPreDoklad, vykresliPdfObjednavky, ulozPdfObjednavky } =
      await import("./objednavky-pdf.server");
    const { nazovSuboruObjednavky } = await import("./objednavky-doklad");
    const n = await nacitajObjednavkuPreDoklad(context.supabase, data.druh, data.company_id, data.id);
    const path = await ulozPdfObjednavky(n, await vykresliPdfObjednavky(n));
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const nazov = nazovSuboruObjednavky(n.objednavka.order_number);
    const { data: signed, error } = await supabaseAdmin.storage
      .from("invoice-pdfs")
      .createSignedUrl(path, 60 * 60, { download: nazov });
    if (error || !signed) throw new Error(error?.message ?? "Chyba podpisu URL");
    return { signedUrl: signed.signedUrl, nazov };
  });

/** Predvolený príjemca, predmet a text okna „Poslať e-mailom“. */
export const predvolenyMailObjednavkyFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => Zaklad.parse(d))
  .handler(async ({ data, context }) => {
    const { nacitajObjednavkuPreDoklad, emailPartnera } = await import("./objednavky-pdf.server");
    const { predvolenyMailObjednavky } = await import("./objednavky-doklad");
    const n = await nacitajObjednavkuPreDoklad(context.supabase, data.druh, data.company_id, data.id);
    const m = predvolenyMailObjednavky(data.druh, n.jazyk, String(n.objednavka.order_number ?? ""));
    const firma = String(n.company.name ?? "").trim();
    return {
      recipient_email: emailPartnera(n) ?? "",
      subject: m.predmet,
      message: firma ? `${m.text}\n${firma}` : m.text,
      jazyk: n.jazyk,
    };
  });

const Odoslanie = Zaklad.extend({
  recipient_email: z.string().trim().email().max(255),
  subject: z.string().max(255).optional(),
  message: z.string().max(5000).optional(),
});

/** Pošle PDF objednávky e-mailom partnerovi. */
export const poslatObjednavkuFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => Odoslanie.parse(d))
  .handler(async ({ data, context }) => {
    const { nacitajObjednavkuPreDoklad, vykresliPdfObjednavky, ulozPdfObjednavky } =
      await import("./objednavky-pdf.server");
    const { predvolenyMailObjednavky, druhMailuObjednavky, nazovSuboruObjednavky } =
      await import("./objednavky-doklad");
    const n = await nacitajObjednavkuPreDoklad(context.supabase, data.druh, data.company_id, data.id);
    const o = n.objednavka;
    if (o.status === "cancelled") throw new Error("Zrušenú objednávku nemožno odoslať.");

    // Po skončení predplatného sa doklady neposielajú (stiahnuť PDF sa dá).
    const { assertOdoslaniePovolene } = await import("./active-check.server");
    await assertOdoslaniePovolene(data.company_id);

    const bytes = await vykresliPdfObjednavky(n);
    // Kópia toho, čo odišlo, ostane v úložisku firmy (ako pri ponuke).
    await ulozPdfObjednavky(n, bytes);

    const cislo = String(o.order_number ?? "");
    const predvolene = predvolenyMailObjednavky(data.druh, n.jazyk, cislo);
    const subject = (data.subject?.trim() || predvolene.predmet).slice(0, 255);
    const message = data.message ?? predvolene.text;
    const company = n.company;
    const senderName = menoOdosielatela(company.email_sender_name || company.name);
    const fromEmail = process.env.RESEND_FROM_EMAIL || "faktury@faktero.sk";
    // Odosielacia adresa je spoločná — podpis povie, komu odpísať.
    const { podpisHtml, podpisText } = await import("./email-podpis");

    const { posliMailFirmy } = await import("./odoslanie-mailu.server");
    const r = await posliMailFirmy(data.company_id, {
      from: `${senderName} <${fromEmail}>`,
      fromName: senderName,
      to: [data.recipient_email],
      subject,
      reply_to: company.email_reply_to || undefined,
      text: message + "\n" + podpisText(company),
      html: `<div style="font-family:Inter,Arial,sans-serif;font-size:14px;color:#111;max-width:560px">
          <div style="white-space:pre-wrap">${escapeHtml(message)}</div>
          ${podpisHtml(company)}
        </div>`,
      attachments: [
        { filename: nazovSuboruObjednavky(cislo), content: Buffer.from(bytes).toString("base64") },
      ],
      ochrana: {
        userId: context.userId,
        druh: druhMailuObjednavky(data.druh),
        dokladId: o.id,
        sprava: message,
      },
    });

    /*
      Objednávka dodávateľovi: odoslaním sa stáva záväznou — rovnaký prechod
      ako „Označiť ako odoslanú“ (draft → sent). Od teraz sa počíta ako tovar
      na ceste. Prijatá objednávka stav nemení (potvrdenie je samostatný krok,
      ktorý rezervuje tovar).
    */
    let oznacenaOdoslana = false;
    if (data.druh === "vydana" && o.status === "draft") {
      const { error } = await context.supabase
        .from("purchase_orders")
        .update({ status: "sent", sent_at: new Date().toISOString() })
        .eq("id", o.id)
        .eq("company_id", data.company_id)
        .eq("status", "draft");
      if (error) {
        // Mail už odišiel — chyba stavu nesmie vyzerať, že neodišiel.
        console.error("[objednavky-doklad] stav po odoslaní", error.message);
      } else oznacenaOdoslana = true;
    }
    return { ok: true, message_id: r.id ?? null, oznacena_odoslana: oznacenaOdoslana };
  });

const Export = z.object({
  company_id: z.string().uuid(),
  druh: Druh,
  /** Vybrané objednávky; bez výberu všetky potvrdené/odoslané (nie rozpracované a zrušené). */
  ids: z.array(z.string().uuid()).max(5000).optional(),
});

/** XML objednávok pre ručný import do POHODY (`ord:order`). */
export const exportObjednavokPohodaFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => Export.parse(d))
  .handler(async ({ data, context }) => {
    const supabase = context.supabase as any;
    const { vsetkyRiadky, poDavkach } = await import("./strankovanie");
    const prijata = data.druh === "prijata";
    const tabulka = prijata ? "sales_orders" : "purchase_orders";
    const tabulkaPoloziek = prijata ? "sales_order_items" : "purchase_order_items";
    const stlpecObjednavky = prijata ? "sales_order_id" : "purchase_order_id";

    const { data: company, error: cErr } = await supabase
      .from("companies")
      .select("*")
      .eq("id", data.company_id)
      .maybeSingle();
    if (cErr) throw new Error(cErr.message);
    if (!company) throw new Error("Firma nenájdená");

    const zaklad = () => {
      let q = supabase.from(tabulka).select("*").eq("company_id", data.company_id);
      if (prijata) q = q.is("deleted_at", null);
      return q;
    };
    const vsetky: any[] = data.ids?.length
      ? await poDavkach<any>(data.ids, (kus) => zaklad().in("id", kus))
      : await vsetkyRiadky<any>((od, po) =>
          zaklad().order("order_date").order("order_number").order("id").range(od, po),
        );
    // Zrušená ide do Pohody len omylom; rozpracovaná ešte nie je doklad.
    const objednavky = vsetky
      .filter((o) => o.status !== "cancelled" && (data.ids?.length || o.status !== "draft"))
      .sort((a, b) =>
        String(a.order_date ?? "").localeCompare(String(b.order_date ?? "")) ||
        String(a.order_number ?? "").localeCompare(String(b.order_number ?? "")),
      );
    const vynechane = vsetky
      .filter((o) => !objednavky.includes(o))
      .map((o) => String(o.order_number ?? o.id));
    if (!objednavky.length) {
      return { xml: null as string | null, nazov: null as string | null, pocet: 0, vynechane };
    }

    const polozky = await poDavkach<any>(
      objednavky.map((o) => String(o.id)),
      (kus) => supabase.from(tabulkaPoloziek).select("*").in(stlpecObjednavky, kus),
    );
    const kartyIds = [...new Set(polozky.map((p) => p.stock_item_id).filter(Boolean))] as string[];
    const karty = kartyIds.length
      ? await poDavkach<any>(kartyIds, (kus) =>
          supabase.from("stock_items").select("id, sku").eq("company_id", data.company_id).in("id", kus),
        )
      : [];
    const skuKarty = new Map(karty.map((k) => [String(k.id), k.sku as string | null]));
    const partneriIds = [
      ...new Set(objednavky.map((o) => (prijata ? o.customer_id : o.supplier_id)).filter(Boolean)),
    ] as string[];
    const partneri = partneriIds.length
      ? await poDavkach<any>(partneriIds, (kus) =>
          supabase
            .from("customers")
            .select("id, name, street, city, zip, country, ico, dic, ic_dph, email")
            .eq("company_id", data.company_id)
            .in("id", kus),
        )
      : [];
    const partnerPodlaId = new Map(partneri.map((p) => [String(p.id), p]));

    const { doplnkyExportu } = await import("./export-nastavenia.server");
    const nastavenia = {
      sklad: company.pohoda_sklad,
      cenovaSkupina: company.pohoda_cenova_skupina,
      ...(await doplnkyExportu(supabase, company)),
    };
    const { buildPohodaOrdersXml } = await import("./export.server");
    const xml = buildPohodaOrdersXml({
      company,
      nastavenia,
      // Karty posiela do Pohody Faktero → odkaz na ne cez extId (ako príjemky a výdajky).
      skladKartyZFaktera: Boolean(
        company.pohoda_posielat_sklad && company.pohoda_sklad && company.pohoda_cenova_skupina,
      ),
      objednavky: objednavky.map((o) => ({
        druh: data.druh,
        objednavka: o,
        polozky: polozky
          .filter((p) => String(p[stlpecObjednavky]) === String(o.id))
          .map((p) => ({ ...p, sku: p.stock_item_id ? skuKarty.get(String(p.stock_item_id)) ?? null : null })),
        partner: partnerPodlaId.get(String(prijata ? o.customer_id : o.supplier_id)) ?? null,
      })),
    });
    const den = new Date().toISOString().slice(0, 10);
    return {
      xml,
      nazov: `pohoda-${prijata ? "prijate" : "vydane"}-objednavky-${den}.xml`,
      pocet: objednavky.length,
      vynechane,
    };
  });
