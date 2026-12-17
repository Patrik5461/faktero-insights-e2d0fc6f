import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/*
  Nahratie prijatej objednávky — serverová časť.

  Všetko ide klientom prihláseného človeka (RLS + `overPristup`), žiadny
  `supabaseAdmin`. Nič sa tu neukladá do objednávok: návrh sa uloží ako
  koncept až po potvrdení v okne (cez existujúce `saveSalesOrder`) a súbor
  sa priloží cez existujúce prílohy objednávky (`nahrajPrilohuFn`).

  AI číta dlhú objednávku aj vyše 30 s a taká požiadavka po ceste padne
  (pamäť „dlhé volania 30 s“). Preto `spustiCitanieObjednavkyFn` čítanie len
  spustí a výsledok odloží ako JSON do kôša `imports`
  (`<firma>/objednavky-ai/<uuid>.json`); okno sa naň pýta cez
  `stavCitaniaObjednavkyFn`. Samotný súbor sa tam neukladá.

  Pozor: v tomto súbore nesmie byť obyčajný export (zhodí build) — pomocné
  funkcie sú v `objednavka-import.ts` a `objednavka-import.server.ts`.
*/

const KOS = "imports";
const MAX_BASE64 = 20_000_100; // 15 MB v base64

const Firma = z.object({ company_id: z.string().uuid() });

const Spustenie = Firma.extend({
  nazov: z.string().min(1).max(200),
  mime: z.string().max(150),
  base64: z.string().min(1).max(MAX_BASE64),
});

export const spustiCitanieObjednavkyFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => Spustenie.parse(d))
  .handler(async ({ data, context }) => {
    const { overPristup } = await import("./over-pristup");
    await overPristup(context as any, data.company_id, { oblast: "faktury", zapis: true });

    const { druhSuboru, mimePreAi, MAX_SUBOR_OBJEDNAVKY } = await import("./objednavka-import");
    if (druhSuboru(data.nazov, data.mime) !== "ai")
      throw new Error("AI prečíta PDF alebo fotku objednávky. Excel a CSV nahrajte ako vzor.");
    const mime = mimePreAi(data.nazov, data.mime);
    const bajty = Buffer.from(data.base64, "base64");
    if (!bajty.length) throw new Error("Súbor je prázdny.");
    if (bajty.length > MAX_SUBOR_OBJEDNAVKY) throw new Error("Súbor je väčší než 15 MB.");
    const { chybaObsahuPrilohy } = await import("./faktura-prilohy");
    const zlyObsah = chybaObsahuPrilohy(mime, bajty);
    if (zlyObsah) throw new Error(zlyObsah);

    const sb = context.supabase as any;
    const { data: firma } = await sb
      .from("companies")
      .select("id, name, ico")
      .eq("id", data.company_id)
      .maybeSingle();
    if (!firma) throw new Error("Firma sa nenašla.");

    const cesta = `${data.company_id}/objednavky-ai/${crypto.randomUUID()}.json`;
    void citajNaPozadi(sb, cesta, data.base64, mime, firma);
    return { cesta };
  });

/** Výsledok čítania — JSON v kôši `imports`, okno sa naň pýta. */
async function citajNaPozadi(
  sb: any,
  cesta: string,
  base64: string,
  mime: string,
  firma: { id: string; name: string | null; ico: string | null },
) {
  let vysledok: Record<string, unknown>;
  try {
    const { precitajObjednavku } = await import("./objednavka-import.server");
    vysledok = { ok: true, navrh: await precitajObjednavku(base64, mime, firma) };
  } catch (e: any) {
    vysledok = { ok: false, chyba: e?.message ?? "Objednávku sa nepodarilo prečítať." };
  }
  const { error } = await sb.storage
    .from(KOS)
    .upload(cesta, Buffer.from(JSON.stringify(vysledok)), {
      contentType: "application/json",
      upsert: false,
    });
  if (error) console.error("Výsledok čítania objednávky sa nepodarilo uložiť:", error.message);
}

export const stavCitaniaObjednavkyFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) =>
    Firma.extend({
      cesta: z.string().regex(/^[0-9a-f-]{36}\/objednavky-ai\/[0-9a-f-]{36}\.json$/),
    }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { overPristup } = await import("./over-pristup");
    await overPristup(context as any, data.company_id, { oblast: "faktury" });
    if (!data.cesta.startsWith(`${data.company_id}/`)) throw new Error("Súbor nepatrí firme.");
    const { data: subor, error } = await (context.supabase as any).storage
      .from(KOS)
      .download(data.cesta);
    if (error || !subor) return { hotovo: false as const };
    try {
      const v = JSON.parse(await subor.text());
      return { hotovo: true as const, ok: !!v.ok, navrh: v.navrh ?? null, chyba: v.chyba ?? null };
    } catch {
      return { hotovo: true as const, ok: false, navrh: null, chyba: "Výsledok čítania je poškodený." };
    }
  });

const Riadok = z.object({
  kod: z.string().max(200).nullable(),
  nazov: z.string().min(1).max(1000),
  mnozstvo: z.number().positive(),
  jednotka: z.string().max(50).nullable(),
  cena: z.number().min(0).nullable(),
  dph: z.number().min(0).max(100).nullable(),
  poznamka: z.string().max(2000).nullable(),
});

const Odberatel = z
  .object({
    name: z.string().max(300).nullable(),
    ico: z.string().max(30).nullable(),
    dic: z.string().max(30).nullable(),
    ic_dph: z.string().max(30).nullable(),
    street: z.string().max(300).nullable(),
    city: z.string().max(200).nullable(),
    zip: z.string().max(20).nullable(),
    country: z.string().max(5).nullable(),
    email: z.string().max(300).nullable(),
  })
  .nullable();

/**
 * Párovanie návrhu s adresárom a katalógom firmy. Len číta (RLS), nič
 * nezapisuje. Vráti spárované riadky a zhodu odberateľa.
 */
export const sparujObjednavkuFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) =>
    Firma.extend({
      odberatel: Odberatel,
      polozky: z.array(Riadok).max(1000),
    }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { overPristup } = await import("./over-pristup");
    await overPristup(context as any, data.company_id, { oblast: "faktury" });
    const sb = context.supabase as any;
    const { vsetkyRiadkySubezne } = await import("./strankovanie");
    const { sparujPolozky, sparujOdberatela } = await import("./objednavka-import");

    const [produkty, karty, kontakty] = await Promise.all([
      vsetkyRiadkySubezne<any>((od, po, spocitaj) =>
        sb
          .from("products")
          .select("id, name, code, unit, unit_price, vat_rate", spocitaj ? { count: "exact" } : undefined)
          .eq("company_id", data.company_id)
          .is("deleted_at", null)
          .eq("active", true)
          .order("id")
          .range(od, po),
      ),
      vsetkyRiadkySubezne<any>((od, po, spocitaj) =>
        sb
          .from("stock_items")
          .select("id, product_id, sku, barcode, archived_at", spocitaj ? { count: "exact" } : undefined)
          .eq("company_id", data.company_id)
          .not("product_id", "is", null)
          .order("id")
          .range(od, po),
      ),
      vsetkyRiadkySubezne<any>((od, po, spocitaj) =>
        sb
          .from("customers")
          .select("id, name, ico, ic_dph, odberatel", spocitaj ? { count: "exact" } : undefined)
          .eq("company_id", data.company_id)
          .is("deleted_at", null)
          .order("id")
          .range(od, po),
      ),
    ]);

    const riadky = sparujPolozky(data.polozky, produkty, karty);
    const { kontakt, podla } = sparujOdberatela(data.odberatel, kontakty);
    const pouzite = new Set(riadky.map((r) => r.product_id).filter(Boolean));
    return {
      riadky,
      odberatel: kontakt
        ? { id: kontakt.id, name: kontakt.name, podla, jeOdberatel: kontakt.odberatel !== false }
        : null,
      /* Len spárované produkty — pre prepočet cenníkom v prehliadači. */
      produkty: produkty.filter((p: any) => pouzite.has(p.id)),
    };
  });

/**
 * Nový odberateľ z objednávky — len na výslovné potvrdenie v okne. Keď už
 * kontakt s tým IČO existuje (napr. ako dodávateľ), nový sa nezakladá: pridá
 * sa mu rola odberateľa.
 */
export const zalozOdberatelaZObjednavkyFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) =>
    Firma.extend({ odberatel: Odberatel.unwrap().extend({ name: z.string().trim().min(1).max(300) }) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { overPristup } = await import("./over-pristup");
    await overPristup(context as any, data.company_id, { oblast: "kontakty", zapis: true });
    const sb = context.supabase as any;
    const o = data.odberatel;
    const { normIco } = await import("./objednavka-import");
    if (normIco(o.ico)) {
      const { data: rovnake } = await sb
        .from("customers")
        .select("id, ico, odberatel")
        .eq("company_id", data.company_id)
        .is("deleted_at", null)
        .ilike("ico", `%${normIco(o.ico)}%`)
        .limit(50);
      const k = (rovnake ?? []).find((c: any) => normIco(c.ico) === normIco(o.ico));
      if (k) {
        if (!k.odberatel) await sb.from("customers").update({ odberatel: true }).eq("id", k.id);
        return { id: k.id as string, novy: false };
      }
    }
    const { data: row, error } = await sb
      .from("customers")
      .insert({
        company_id: data.company_id,
        name: o.name,
        ico: o.ico,
        dic: o.dic,
        ic_dph: o.ic_dph,
        street: o.street,
        city: o.city,
        zip: o.zip,
        country: o.country,
        email: o.email,
        odberatel: true,
      })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    return { id: row.id as string, novy: true };
  });
