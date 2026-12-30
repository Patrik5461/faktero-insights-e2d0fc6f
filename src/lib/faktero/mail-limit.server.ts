/**
 * Odpoveď odosielateľovi, keď jeho mail s dokladmi prekročil limit, a jedna
 * pripomienka po 20 hodinách, ak zvyšok neposlal (Tony 30. 12. 2026).
 * Rozhodnutia sú v `mail-limit.ts` (čisté funkcie, testy).
 *
 * Stav je v `inbox_messages`: `limit_prekroceny` (čo mail prekročil, čo sa
 * spracovalo a ako dopadla odpoveď), `limit_odpoved_at`, `limit_pripomienka_at`.
 * Bez migrácie týchto stĺpcov zápis zlyhá — vtedy sa nič neodošle (iba
 * výstraha v logu) a príjem dokladov ide ďalej ako predtým.
 */
import {
  MAIL_LIMIT,
  doplnilOdosielatel,
  jazykOdpovede,
  smieOdpovedat,
  stavPripomienky,
  textOdpovedeLimitu,
  type ZaznamLimitu,
} from "./mail-limit";

const HODINA_MS = 3_600_000;

function odosielatelSystemu(): string {
  return `Faktero <${process.env.RESEND_FROM_NOREPLY || "noreply@faktero.sk"}>`;
}

/** Domény, odkiaľ sa nikdy neodpovedá (vlastné adresy Faktera a príjmu). */
function naseDomeny(): string[] {
  const z = (process.env.RESEND_FROM_NOREPLY || "").split("@")[1] ?? "";
  return ["faktero.sk", process.env.MAIL_PRIJEM_DOMENA ?? "", z].filter(Boolean);
}

async function firmaPreOdpoved(supabaseAdmin: any, companyId: string) {
  const { data } = await supabaseAdmin
    .from("companies")
    .select("name, invoice_language, country")
    .eq("id", companyId)
    .maybeSingle();
  const { jazykFirmyDokladov } = await import("./faktura-jazyk");
  return {
    meno: String((data as any)?.name ?? "").trim() || "Faktero",
    jazyk: jazykOdpovede(jazykFirmyDokladov(data as any)),
  };
}

async function posli(args: {
  companyId: string;
  komu: string;
  predmet: string;
  text: string;
}): Promise<void> {
  const { posliMailFirmy } = await import("./odoslanie-mailu.server");
  await posliMailFirmy(args.companyId, {
    from: odosielatelSystemu(),
    fromName: "Faktero",
    to: [args.komu],
    subject: args.predmet,
    text: args.text,
    // RFC 3834: automatická odpoveď — slušné automaty na ňu ďalej neodpovedajú.
    headers: { "Auto-Submitted": "auto-replied", "X-Auto-Response-Suppress": "All" },
    bezSmtp: true,
    // Telo nesie len naše vety a mená súborov; predmet je náš (pozri textOdpovedeLimitu).
    ochrana: { userId: null, druh: "prijem_limit", sprava: "" },
  });
}

async function dopisZaznam(supabaseAdmin: any, id: string, zaznam: ZaznamLimitu) {
  const { error } = await supabaseAdmin
    .from("inbox_messages")
    .update({ limit_prekroceny: zaznam })
    .eq("id", id);
  if (error) console.warn("[mail-limit] zápis stavu:", error.message);
}

/**
 * Mail prekročil limit: uloží, čo sa stalo, a ak to pravidlá dovolia, pošle
 * odosielateľovi jednu odpoveď. Nikdy nevyhodí — príjem dokladu je dôležitejší.
 */
export async function odpovedzNaLimit(args: {
  supabaseAdmin: any;
  zaznamId: string;
  companyId: string;
  providerEmailId: string;
  odosielatel: string | null;
  predmet: string | null;
  /** Hlavičky prijatého mailu; `null` = nenačítali sa (vtedy sa neodpovedá). */
  hlavicky: Record<string, unknown> | null;
  adresaPrijmu: string;
  zaznam: ZaznamLimitu;
}): Promise<void> {
  const { supabaseAdmin: db, zaznamId } = args;
  const zaznam: ZaznamLimitu = { ...args.zaznam };
  try {
    const { error: e0 } = await db
      .from("inbox_messages")
      .update({ limit_prekroceny: zaznam })
      .eq("id", zaznamId);
    if (e0) {
      // Najčastejšie chýba migrácia stĺpcov — bez nich nevieme strážiť „najviac 1 odpoveď".
      console.warn("[mail-limit] stav limitu sa neuložil, odpoveď neodíde:", e0.message);
      return;
    }

    const odHodiny = new Date(Date.now() - HODINA_MS).toISOString();
    const [odosielatelovi, firme, ten] = await Promise.all([
      zaznam.odosielatel
        ? db
            .from("inbox_messages")
            .select("id", { count: "exact", head: true })
            .eq("limit_prekroceny->>odosielatel", zaznam.odosielatel)
            .gte("limit_odpoved_at", odHodiny)
        : Promise.resolve({ count: 0, error: null }),
      db
        .from("inbox_messages")
        .select("id", { count: "exact", head: true })
        .eq("company_id", args.companyId)
        .gte("limit_odpoved_at", odHodiny),
      // Resend môže webhook zopakovať — ten istý mail potom má dva riadky.
      db
        .from("inbox_messages")
        .select("id", { count: "exact", head: true })
        .eq("provider_email_id", args.providerEmailId)
        .not("limit_odpoved_at", "is", null),
    ]);
    const chybaPoctu = odosielatelovi.error ?? firme.error ?? ten.error;
    if (chybaPoctu) {
      console.warn("[mail-limit] počty odpovedí:", chybaPoctu.message);
      await dopisZaznam(db, zaznamId, { ...zaznam, odpoved_stav: "neodoslana", odpoved_dovod: "nedostupne" });
      return;
    }

    const { prvaAuthResults } = await import("./mail-potvrdenie");
    const rozhodnutie = smieOdpovedat({
      odosielatel: args.odosielatel,
      hlavicky: args.hlavicky,
      authResults: prvaAuthResults(args.hlavicky, process.env.MAIL_AUTHSERV_ID ?? null),
      naseDomeny: naseDomeny(),
      uzOdpovedane: (ten.count ?? 0) > 0,
      odpovediOdosielateloviZaHodinu: odosielatelovi.count ?? 0,
      odpovediFirmyZaHodinu: firme.count ?? 0,
    });
    if (!rozhodnutie.ok) {
      await dopisZaznam(db, zaznamId, {
        ...zaznam,
        odpoved_stav: "neodoslana",
        odpoved_dovod: rozhodnutie.dovod,
      });
      return;
    }

    /*
      Zabratie: len prvý, kto nastaví čas odpovede, smie poslať (najviac 1
      odpoveď na mail). Súbežné doručenie toho istého mailu (Resend webhook
      zopakuje) má vlastný riadok — tam stráži jedinečný čiastočný index
      `inbox_messages_limit_odpoved_mail_key` (provider_email_id kde
      limit_odpoved_at nie je null): druhé zabratie skončí chybou 23505.
    */
    const { data: zabrate, error: e1 } = await db
      .from("inbox_messages")
      .update({ limit_odpoved_at: new Date().toISOString() })
      .eq("id", zaznamId)
      .is("limit_odpoved_at", null)
      .select("id");
    if (e1 || !zabrate?.length) {
      if (e1?.code === "23505")
        await dopisZaznam(db, zaznamId, { ...zaznam, odpoved_stav: "neodoslana", odpoved_dovod: "uz_odpovedane" });
      else if (e1) console.warn("[mail-limit] zabratie odpovede:", e1.message);
      return;
    }
    // Poistka aj bez indexu: keď ten istý mail zabral skôr iný riadok, ustúpi sa.
    const { data: zabrateMaily } = await db
      .from("inbox_messages")
      .select("id, limit_odpoved_at")
      .eq("provider_email_id", args.providerEmailId)
      .not("limit_odpoved_at", "is", null)
      .order("limit_odpoved_at", { ascending: true })
      .order("id", { ascending: true })
      .limit(1);
    if (zabrateMaily?.[0] && zabrateMaily[0].id !== zaznamId) {
      await db.from("inbox_messages").update({ limit_odpoved_at: null }).eq("id", zaznamId);
      await dopisZaznam(db, zaznamId, { ...zaznam, odpoved_stav: "neodoslana", odpoved_dovod: "uz_odpovedane" });
      return;
    }

    const firma = await firmaPreOdpoved(db, args.companyId);
    const { predmet, text } = textOdpovedeLimitu({
      jazyk: firma.jazyk,
      firma: firma.meno,
      predmetMailu: args.predmet,
      adresaPrijmu: args.adresaPrijmu,
      zaznam,
      pripomienka: false,
    });
    try {
      await posli({ companyId: args.companyId, komu: rozhodnutie.adresa, predmet, text });
      await dopisZaznam(db, zaznamId, { ...zaznam, odpoved_stav: "odoslana", odpoved_dovod: null });
    } catch (e: any) {
      await dopisZaznam(db, zaznamId, {
        ...zaznam,
        odpoved_stav: "zlyhala",
        odpoved_dovod: String(e?.message ?? e).slice(0, 200),
      });
    }
  } catch (e: any) {
    console.warn("[mail-limit] odpoveď:", String(e?.message ?? e).slice(0, 300));
  }
}

type RiadokPripomienky = {
  id: string;
  provider_email_id: string | null;
  company_id: string;
  address_id: string;
  from_email: string | null;
  subject: string | null;
  received_at: string;
  limit_prekroceny: ZaznamLimitu;
  limit_odpoved_at: string;
  limit_pripomienka_at: string | null;
};

/**
 * Cron: pripomienka tým, ktorí do 20 hodín od odpovede nepreposlali zvyšok.
 * Beží za nginxom (30 s), preto skončí najneskôr v `dokedy`; zvyšok vezme
 * ďalší beh.
 */
export async function posliPripomienkyLimitu(opts: { dokedy: number }): Promise<{
  poslane: number;
  nepotrebne: number;
  chyby: number;
  zostava: boolean;
}> {
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const teraz = Date.now();
  const { data, error } = await (db as any)
    .from("inbox_messages")
    .select(
      "id, provider_email_id, company_id, address_id, from_email, subject, received_at, limit_prekroceny, limit_odpoved_at, limit_pripomienka_at",
    )
    .eq("limit_prekroceny->>odpoved_stav", "odoslana")
    .is("limit_pripomienka_at", null)
    .lte("limit_odpoved_at", new Date(teraz - MAIL_LIMIT.PRIPOMIENKA_PO_HODINACH * HODINA_MS).toISOString())
    .gte("limit_odpoved_at", new Date(teraz - MAIL_LIMIT.PRIPOMIENKA_NAJNESKOR_HODIN * HODINA_MS).toISOString())
    .order("limit_odpoved_at", { ascending: true })
    .limit(50);
  if (error) throw new Error(error.message);
  const riadky = (data ?? []) as RiadokPripomienky[];

  let poslane = 0;
  let nepotrebne = 0;
  let chyby = 0;
  let i = 0;
  for (; i < riadky.length && Date.now() < opts.dokedy; i++) {
    const r = riadky[i]!;
    try {
      const { data: dalsie } = await (db as any)
        .from("inbox_messages")
        .select("from_email, received_at, attachment_count, provider_email_id")
        .eq("address_id", r.address_id)
        .gt("received_at", r.received_at)
        .gt("attachment_count", 0)
        .limit(200);
      const { data: adresa } = await (db as any)
        .from("inbox_addresses")
        .select("local_part, active")
        .eq("id", r.address_id)
        .maybeSingle();
      // Opakovaný webhook toho istého mailu (rovnaké provider_email_id) nie je doplnenie.
      const doplnene = doplnilOdosielatel(
        { odosielatel: r.from_email, prijate: r.received_at, providerEmailId: r.provider_email_id },
        (dalsie ?? []) as any[],
      );
      const stav = stavPripomienky({
        odpovedAt: r.limit_odpoved_at,
        pripomienkaAt: r.limit_pripomienka_at,
        doplnene,
        teraz: Date.now(),
      });
      if (stav !== "poslat" && stav !== "nepotrebna") continue;

      // Zabratie — pripomienka ide najviac raz, aj keby sa behy prekryli.
      const { data: zabrate } = await (db as any)
        .from("inbox_messages")
        .update({ limit_pripomienka_at: new Date().toISOString() })
        .eq("id", r.id)
        .is("limit_pripomienka_at", null)
        .select("id");
      if (!zabrate?.length) continue;

      const zaznam = r.limit_prekroceny;
      if (stav === "nepotrebna" || !adresa?.active || !zaznam.odosielatel) {
        nepotrebne++;
        await dopisZaznam(db, r.id, {
          ...zaznam,
          pripomienka_stav: stav === "nepotrebna" ? "nepotrebna" : "neodoslana",
          pripomienka_dovod: stav === "nepotrebna" ? "doplnene" : "adresa_neaktivna",
        });
        continue;
      }

      const { celaAdresa, podomenaDokladov } = await import("./mail-prijem");
      const firma = await firmaPreOdpoved(db, r.company_id);
      const { predmet, text } = textOdpovedeLimitu({
        jazyk: firma.jazyk,
        firma: firma.meno,
        predmetMailu: r.subject,
        adresaPrijmu: celaAdresa(adresa.local_part, podomenaDokladov(process.env.MAIL_PRIJEM_DOMENA)),
        zaznam,
        pripomienka: true,
      });
      try {
        await posli({ companyId: r.company_id, komu: zaznam.odosielatel, predmet, text });
        poslane++;
        await dopisZaznam(db, r.id, { ...zaznam, pripomienka_stav: "odoslana", pripomienka_dovod: null });
      } catch (e: any) {
        chyby++;
        await dopisZaznam(db, r.id, {
          ...zaznam,
          pripomienka_stav: "zlyhala",
          pripomienka_dovod: String(e?.message ?? e).slice(0, 200),
        });
      }
    } catch (e: any) {
      chyby++;
      console.warn("[mail-limit] pripomienka", r.id, String(e?.message ?? e).slice(0, 200));
    }
  }
  return { poslane, nepotrebne, chyby, zostava: i < riadky.length };
}
