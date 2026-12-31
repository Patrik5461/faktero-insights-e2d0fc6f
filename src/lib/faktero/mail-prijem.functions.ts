import { createServerFn } from "@tanstack/react-start";
import { overPristup } from "./over-pristup";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { zostavLocalPart, celaAdresa, podomenaDokladov, overVlastnyLocalPart } from "./mail-prijem";
import { jeAdminRola } from "./opravnenia";

const CompanyInput = z.object({ company_id: z.string().uuid() });

/**
 * Príjem dokladov mailom patrí do oblasti Prijaté faktúry a doklady. Číta sa
 * aj zapisuje cez admin klienta, preto oblasť overujeme tu, nie v RLS.
 */
async function assertMember(supabase: any, userId: string, companyId: string, zapis = false) {
  return overPristup({ supabase, userId }, companyId, { oblast: "doklady", zapis });
}

/**
 * Spoločnú adresu firmy (názov, výmena, zapnutie) a ďalšie adresy mení len
 * majiteľ, admin alebo účtovník s právom upravovať doklady — zmena sa
 * dotkne všetkých členov aj dodávateľov, ktorí na adresu posielajú.
 */
async function assertSpravcaAdresy(supabase: any, userId: string, companyId: string) {
  await overPristup({ supabase, userId }, companyId, { oblast: "doklady", zapis: true, spravca: true });
}

/** Id spoločnej adresy firmy; keď firma žiadnu nemá, nie je čo meniť. */
async function idSpolocnejAdresy(supabaseAdmin: any, companyId: string): Promise<string> {
  const { adresyFirmy } = await import("./spolocna-adresa.server");
  const { spolocna } = await adresyFirmy(supabaseAdmin, companyId);
  if (!spolocna) throw new Error("Firma zatiaľ nemá adresu na doklady.");
  return spolocna.id;
}

export type StavPrijmuMailom = {
  adresa: string;
  local_part: string;
  active: boolean;
  last_received_at: string | null;
  /** Kedy adresu Faktero založilo (samo, pri prvom otvorení stránky). */
  created_at: string | null;
  podomena: string;
  /** Prihlásený smie meniť adresy firmy (majiteľ, admin, účtovník). */
  smie_spravovat: boolean;
  /**
   * Staršie adresy firmy — vznikali do 31. 12. 2026 každému používateľovi
   * zvlášť. Ostávajú v platnosti, maily z nich idú do tej istej firmy.
   */
  dalsie: Array<{
    id: string;
    adresa: string;
    active: boolean;
    last_received_at: string | null;
    created_at: string | null;
  }>;
  spravy: Array<{
    id: string;
    from_email: string | null;
    subject: string | null;
    received_at: string;
    status: string;
    detail: string | null;
    created_invoice_ids: string[];
    created_other_ids: string[];
    created_nespracovane_ids?: string[];
    /** Na ktorú adresu firmy mail prišiel. */
    adresa: string | null;
  }>;
};

/**
 * Spoločná adresa firmy — rovnaká pre všetkých členov. Zakladá sa až keď o ňu prvýkrát požiada —
 * nemá zmysel rozdávať adresy firmám, ktoré doklady mailom neposielajú.
 */
export const stavPrijmuMailom = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input) => CompanyInput.parse(input))
  .handler(async ({ data, context }): Promise<StavPrijmuMailom> => {
    const { supabase, userId } = context as any;
    const rola = await assertMember(supabase, userId, data.company_id);

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { spolocnaAdresaFirmy } = await import("./spolocna-adresa.server");
    const { spolocna: adresa, dalsie } = await spolocnaAdresaFirmy(
      supabaseAdmin,
      data.company_id,
      userId,
    );

    // Maily na všetky adresy firmy, nie len na spoločnú.
    const { data: spravy } = await supabaseAdmin
      .from("inbox_messages")
      .select(
        "id, address_id, from_email, subject, received_at, status, detail, created_invoice_ids, created_other_ids, created_nespracovane_ids",
      )
      .eq("company_id", data.company_id)
      .order("received_at", { ascending: false })
      .limit(10);

    const podomena = podomenaDokladov(process.env.MAIL_PRIJEM_DOMENA);
    const menoAdresy = new Map(
      [adresa, ...dalsie].map((a) => [a.id, celaAdresa(a.local_part, podomena)] as const),
    );
    // Rovnaké pravidlo ako `assertSpravcaAdresy`, ale bez výnimky: rola
    // správcu a právo upravovať doklady. Chyba dotazu nie je „nesmie“.
    let smieSpravovat = false;
    if (jeAdminRola(rola)) {
      const { data: firmy, error } = await supabase.rpc("firmy_s_pravom", {
        _oblast: "doklady",
        _zapis: true,
      });
      if (error) throw new Error(error.message);
      smieSpravovat = ((firmy ?? []) as string[]).includes(data.company_id);
    }
    return {
      adresa: celaAdresa(adresa.local_part, podomena),
      local_part: adresa.local_part,
      active: adresa.active,
      last_received_at: adresa.last_received_at,
      created_at: adresa.created_at ?? null,
      podomena,
      smie_spravovat: smieSpravovat,
      dalsie: dalsie.map((a) => ({
        id: a.id,
        adresa: celaAdresa(a.local_part, podomena),
        active: a.active,
        last_received_at: a.last_received_at,
        created_at: a.created_at ?? null,
      })),
      spravy: ((spravy ?? []) as any[]).map(({ address_id, ...m }) => ({
        ...m,
        adresa: (address_id && menoAdresy.get(address_id)) || null,
      })),
    };
  });

/**
 * Vypnutie a zapnutie adresy — mail na vypnutú adresu sa ticho zahodí.
 * Bez `address_id` platí pre spoločnú adresu firmy, s ním pre jednu z
 * ďalších (starších) adries tej istej firmy.
 */
export const prepniPrijemMailom = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input) =>
    CompanyInput.extend({ active: z.boolean(), address_id: z.string().uuid().optional() }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    await assertSpravcaAdresy(supabase, userId, data.company_id);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const id = data.address_id ?? (await idSpolocnejAdresy(supabaseAdmin, data.company_id));
    // company_id v podmienke: cudzie id z inej firmy sa nezmení.
    const { data: zmenene, error } = await supabaseAdmin
      .from("inbox_addresses")
      .update({ active: data.active })
      .eq("company_id", data.company_id)
      .eq("id", id)
      .select("id");
    if (error) throw new Error(error.message);
    if (!zmenene?.length) throw new Error("Adresa sa nenašla.");
    return { ok: true };
  });

/**
 * Nová adresa namiesto starej. Používa sa, keď sa adresa dostane tam, kam nemala —
 * stará prestane platiť okamžite.
 */
export const obnovAdresuNaDoklady = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input) => CompanyInput.parse(input))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    await assertSpravcaAdresy(supabase, userId, data.company_id);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const id = await idSpolocnejAdresy(supabaseAdmin, data.company_id);

    const { data: firma } = await supabaseAdmin
      .from("companies")
      .select("name")
      .eq("id", data.company_id)
      .maybeSingle();

    for (let pokus = 0; pokus < 5; pokus++) {
      const local = zostavLocalPart(firma?.name ?? "firma");
      const { error } = await supabaseAdmin
        .from("inbox_addresses")
        .update({ local_part: local })
        .eq("company_id", data.company_id)
        .eq("id", id);
      if (!error)
        return { adresa: celaAdresa(local, podomenaDokladov(process.env.MAIL_PRIJEM_DOMENA)) };
    }
    throw new Error("Novú adresu sa nepodarilo vyrobiť.");
  });

/**
 * Vlastná adresa namiesto generovanej.
 *
 * Adresa je zároveň heslo — kto ju pozná, vie firme podstrčiť doklad. Preto sa
 * predvolene generuje s náhodným chvostom. Vlastnú si používateľ nastaviť môže,
 * ale vedome; upozorňuje ho na to rozhranie a kedykoľvek sa dá vrátiť ku
 * generovanej cez „Vymeniť adresu".
 */
export const nastavVlastnuAdresu = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input) =>
    z.object({ company_id: z.string().uuid(), local_part: z.string().min(1).max(80) }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    await assertSpravcaAdresy(supabase, userId, data.company_id);

    const overene = overVlastnyLocalPart(data.local_part);
    if (!overene.ok) throw new Error(overene.chyba);

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const id = await idSpolocnejAdresy(supabaseAdmin, data.company_id);
    const { error } = await supabaseAdmin
      .from("inbox_addresses")
      .update({ local_part: overene.hodnota })
      .eq("company_id", data.company_id)
      .eq("id", id);

    if (error) {
      // Jedinečnosť stráži index nad lower(local_part) — hlásiť to treba ľudsky.
      if (/duplicate key|23505/.test(error.message ?? ""))
        throw new Error("Túto adresu už niekto používa, skúste inú.");
      throw new Error(error.message);
    }

    return {
      adresa: celaAdresa(overene.hodnota, podomenaDokladov(process.env.MAIL_PRIJEM_DOMENA)),
      local_part: overene.hodnota,
    };
  });

/** Text pôvodného e-mailu, z ktorého doklad vznikol (ako v Doklado). */
export const zdrojovyMailFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    CompanyInput.extend({ id: z.string().uuid() }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    await assertMember(supabase, userId, data.company_id);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: m } = await supabaseAdmin
      .from("inbox_messages")
      .select("provider_email_id")
      .eq("id", data.id)
      .eq("company_id", data.company_id)
      .maybeSingle();
    if (!m?.provider_email_id) throw new Error("Mail sa nenašiel.");
    const apiKey = (process.env.RESEND_INBOUND_API_KEY || process.env.RESEND_API_KEY)?.trim();
    if (!apiKey) throw new Error("Príjem mailov nie je nastavený.");
    const { obsahMailu } = await import("./mail-prijem.server");
    const o = await obsahMailu(m.provider_email_id, apiKey);
    const text =
      String(o.text ?? "").trim() ||
      String(o.html ?? "")
        .replace(/<style[\s\S]*?<\/style>/gi, "")
        .replace(/<br\s*\/?>/gi, "\n")
        .replace(/<\/p>/gi, "\n")
        .replace(/<[^>]+>/g, "")
        .replace(/&nbsp;/g, " ")
        .replace(/&amp;/g, "&")
        .replace(/\n{3,}/g, "\n\n")
        .trim();
    return { text: text.slice(0, 20000) || "(prázdny mail)" };
  });

/**
 * Nastavenia brány — povolení odosielatelia (prázdne = ktokoľvek s adresou)
 * a či sa ukladá aj mail bez dokladu (do Nespracovaných ako PDF s textom).
 */
export const povoleniOdosielateliaFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    CompanyInput.extend({
      zoznam: z.array(z.string().trim().max(120)).max(100).optional(),
      ukladat_bez_dokladu: z.boolean().optional(),
    }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const zapis = data.zoznam !== undefined || data.ukladat_bez_dokladu !== undefined;
    await assertMember(supabase, userId, data.company_id, zapis);
    const zmena: Record<string, unknown> = {};
    if (data.zoznam)
      zmena.mail_povoleni_odosielatelia = [...new Set(data.zoznam.map((x) => x.toLowerCase()).filter(Boolean))];
    if (data.ukladat_bez_dokladu !== undefined) zmena.mail_ukladat_bez_dokladu = data.ukladat_bez_dokladu;
    if (Object.keys(zmena).length) {
      const { error } = await supabase.from("companies").update(zmena).eq("id", data.company_id);
      if (error) throw new Error(error.message);
    }
    const { data: f } = await supabase
      .from("companies")
      .select("mail_povoleni_odosielatelia, mail_ukladat_bez_dokladu")
      .eq("id", data.company_id)
      .maybeSingle();
    return {
      zoznam: ((f as any)?.mail_povoleni_odosielatelia ?? []) as string[],
      ukladatBezDokladu: !!(f as any)?.mail_ukladat_bez_dokladu,
    };
  });

export type StavRozdelovaca = {
  /** Rozdeľovač má zmysel len pri dvoch a viac firmách s právom na doklady. */
  dostupny: boolean;
  adresa: string | null;
  active: boolean;
  last_received_at: string | null;
  firmy: Array<{ id: string; name: string | null; ico: string | null }>;
  nepriradene: Array<{
    id: string;
    zdroj: "mail" | "nahratie";
    from_email: string | null;
    subject: string | null;
    file_name: string | null;
    received_at: string;
    status: string;
    detail: string | null;
    company_id: string | null;
    prilohy: Array<{
      id: string;
      nazov: string | null;
      odberatel: string | null;
      ico: string | null;
      ic_dph: string | null;
      dodavatel: string | null;
      suma: number | null;
      mena: string | null;
      dovod?: string | null;
      kandidati?: string[];
    }>;
  }>;
};

/**
 * Rozdeľovač (ako v Doklado): jedna adresa používateľa pre všetky jeho firmy.
 * Zakladá sa pri prvom otvorení, rovnako ako adresa firmy — ale len tomu, kto
 * má aspoň dve firmy, v ktorých smie zapisovať doklady.
 */
export const rozdelovacFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    z
      .object({ active: z.boolean().optional(), vymenit: z.boolean().optional() })
      .parse(input ?? {}),
  )
  .handler(async ({ data, context }): Promise<StavRozdelovaca> => {
    const { userId } = context as any;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { localPartRozdelovaca } = await import("./mail-rozdelovac");
    const { firmyPouzivatela } = await import("./mail-rozdelovac.server");

    const firmy = await firmyPouzivatela(supabaseAdmin, userId);
    let { data: r } = await supabaseAdmin
      .from("mail_rozdelovace")
      .select("local_part, active, last_received_at")
      .eq("user_id", userId)
      .maybeSingle();
    const dostupny = firmy.length >= 2 || !!r;
    if (dostupny && (!r || data.vymenit)) {
      for (let pokus = 0; pokus < 5; pokus++) {
        const { data: novy, error } = await supabaseAdmin
          .from("mail_rozdelovace")
          .upsert({ user_id: userId, local_part: localPartRozdelovaca() }, { onConflict: "user_id" })
          .select("local_part, active, last_received_at")
          .single();
        if (!error) {
          r = novy;
          break;
        }
      }
      if (!r) throw new Error("Adresu rozdeľovača sa nepodarilo založiť.");
    }
    if (r && data.active !== undefined && data.active !== r.active) {
      await supabaseAdmin.from("mail_rozdelovace").update({ active: data.active }).eq("user_id", userId);
      r = { ...r, active: data.active };
    }

    const { data: nepriradene } = await supabaseAdmin
      .from("mail_nepriradene")
      .select(
        "id, zdroj, from_email, subject, file_name, received_at, status, detail, company_id, prilohy",
      )
      .eq("user_id", userId)
      .neq("status", "zahodene")
      .order("received_at", { ascending: false })
      .limit(30);

    return {
      dostupny,
      adresa: r ? celaAdresa(r.local_part, podomenaDokladov(process.env.MAIL_PRIJEM_DOMENA)) : null,
      active: r?.active ?? false,
      last_received_at: r?.last_received_at ?? null,
      firmy: firmy.map((f) => ({ id: f.id, name: f.name, ico: f.ico })),
      nepriradene: (nepriradene ?? []) as any,
    };
  });

/**
 * Nahratie dokladu bez výberu firmy. Súbor čaká v koši rozdeľovača (bez
 * prístupu z prehliadača); AI ho prečíta na pozadí a pošle firme podľa
 * odberateľa, inak ostane v zozname nezaradených.
 */
export const nahrajDoRozdelovacaFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) =>
    z
      .object({
        nazov: z.string().min(1).max(255),
        mime: z.string().min(3).max(120),
        subor: z.string().min(16).max(21_000_000),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { userId } = context as any;
    const bajty = Buffer.from(data.subor, "base64");
    if (!bajty.length) throw new Error("Súbor je prázdny.");
    if (bajty.length > 15 * 1024 * 1024) throw new Error("Súbor je väčší než 15 MB.");
    const { jePrilohaDoklad } = await import("./mail-prijem");
    // Veľkosť sa nekontroluje: malú fotku vybral človek sám, nie je to logo z podpisu.
    if (!jePrilohaDoklad(data.mime, data.nazov))
      throw new Error("Nahrať sa dá PDF alebo fotka dokladu (JPG, PNG, WEBP, HEIC).");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { firmyPouzivatela, rozdelNahraty, KOS_ROZDELOVACA } = await import(
      "./mail-rozdelovac.server"
    );
    if (!(await firmyPouzivatela(supabaseAdmin, userId)).length)
      throw new Error("Nemáte žiadnu firmu, v ktorej smiete zapisovať doklady.");
    // Strop proti zahlteniu: najviac 50 nezaradených, ktoré ešte čakajú.
    const { count } = await supabaseAdmin
      .from("mail_nepriradene")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .in("status", ["caka", "spracuva"]);
    if ((count ?? 0) >= 50)
      throw new Error("Nezaradených dokladov je priveľa — najprv priraďte alebo zahoďte čakajúce.");

    const { priponaSuboru } = await import("./nespracovane.server");
    const id = crypto.randomUUID();
    const cesta = `${userId}/${id}.${priponaSuboru(data.nazov, data.mime)}`;
    const mime = data.mime.split(";")[0]!.trim();
    const up = await supabaseAdmin.storage
      .from(KOS_ROZDELOVACA)
      .upload(cesta, bajty, { contentType: mime, upsert: false });
    if (up.error) throw new Error(`Súbor sa nepodarilo uložiť: ${up.error.message}`);
    const { error } = await supabaseAdmin.from("mail_nepriradene").insert({
      id,
      user_id: userId,
      zdroj: "nahratie",
      file_path: cesta,
      file_name: data.nazov,
      file_mime: mime,
      file_size: bajty.length,
      status: "spracuva",
      prilohy: [{ id: "subor", nazov: data.nazov }] as any,
    });
    if (error) {
      await supabaseAdmin.storage.from(KOS_ROZDELOVACA).remove([cesta]);
      throw new Error(error.message);
    }
    // Čítanie trvá aj desiatky sekúnd — beží na pozadí, zoznam sa doptáva.
    void rozdelNahraty(id);
    return { id };
  });

/**
 * Ručné priradenie dokladu z rozdeľovača k firme. Spracovanie (stiahnutie a
 * čítanie AI) trvá dlhšie než 30 s strop nginxu, preto beží na pozadí a
 * stav sa zapíše do riadku.
 */
export const priradNepriradenyFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    z
      .object({
        id: z.string().uuid(),
        company_id: z.string().uuid().nullable(),
        zahodit: z.boolean().optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: m } = await supabaseAdmin
      .from("mail_nepriradene")
      .select("id, zdroj, provider_email_id, from_email, subject, prilohy, status, file_path")
      .eq("id", data.id)
      .eq("user_id", userId)
      .maybeSingle();
    if (!m) throw new Error("Doklad sa nenašiel.");

    if (data.zahodit) {
      if (m.status === "spracuva") throw new Error("Doklad sa práve spracúva.");
      const { zahodNahraty } = await import("./mail-rozdelovac.server");
      if (m.zdroj === "nahratie") await zahodNahraty(supabaseAdmin, m);
      await supabaseAdmin
        .from("mail_nepriradene")
        .update({ status: "zahodene", file_path: null })
        .eq("id", m.id);
      return { ok: true };
    }
    if (!data.company_id) throw new Error("Vyberte firmu.");
    if (m.status === "spracuva" || m.status === "priradene") throw new Error("Doklad sa už priraďuje.");
    // Oprávnenie cez reláciu používateľa (RLS, vlastný prístup) aj cez členstvo
    // — obe pred tým, než sa čokoľvek zapíše servisným kľúčom.
    await assertMember(supabase, userId, data.company_id, true);
    const { overFirmuRozdelovaca, priradNahraty, adresaFirmyPouzivatela, PRIJEM_VYPNUTY } =
      await import("./mail-rozdelovac.server");
    await overFirmuRozdelovaca(supabaseAdmin, userId, data.company_id);
    const { assertCompanyActive } = await import("./active-check.server");
    await assertCompanyActive(data.company_id);

    if (m.zdroj === "nahratie") {
      await priradNahraty(m.id, userId, data.company_id);
      return { ok: true };
    }

    const lenPrilohy = ((m.prilohy as any[]) ?? []).map((p) => String(p.id)).filter(Boolean);
    if (!lenPrilohy.length || !m.provider_email_id)
      throw new Error("V maile nie je doklad na priradenie.");
    // Mail ide pod spoločnú adresu firmy — keď ju správca vypol, nezakladá sa.
    const adresa = await adresaFirmyPouzivatela(supabaseAdmin, data.company_id, userId);
    if (!adresa.active) throw new Error(PRIJEM_VYPNUTY);
    await supabaseAdmin
      .from("mail_nepriradene")
      .update({ status: "spracuva", company_id: data.company_id, detail: null })
      .eq("id", m.id);

    const emailId = m.provider_email_id;
    void (async () => {
      try {
        const { spracujPrijatyMail } = await import("./mail-prijem.server");
        const { poznamkaRozdelovaca } = await import("./mail-rozdelovac");
        const v = await spracujPrijatyMail(
          { email_id: emailId, from: m.from_email, subject: m.subject },
          {
            adresa,
            lenPrilohy,
            rozdelovac: { poznamka: poznamkaRozdelovaca(null) },
          },
        );
        await supabaseAdmin
          .from("mail_nepriradene")
          .update({
            status: v.vytvorenych ? "priradene" : "chyba",
            detail: v.detail ?? (v.vytvorenych ? null : "Doklad sa nepodarilo založiť."),
          })
          .eq("id", m.id);
      } catch (e: any) {
        await supabaseAdmin
          .from("mail_nepriradene")
          .update({ status: "chyba", detail: String(e?.message ?? e).slice(0, 300) })
          .eq("id", m.id);
      }
    })();
    return { ok: true };
  });
