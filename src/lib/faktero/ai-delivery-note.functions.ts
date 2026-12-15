import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { nazovHlavnehoSkladuFirmy } from "./hlavny-sklad";
import { vsetkyRiadkySubezne } from "./strankovanie";

export type DeliveryNoteItem = {
  name: string;
  code: string | null;
  quantity: number;
  unit: string;
  unit_price: number | null;
  total_price: number | null;
};

const ImportItem = z.object({
  name: z.string().min(1),
  code: z.string().nullable().optional(),
  quantity: z.number().positive(),
  unit: z.string().min(1).default("ks"),
  unit_price: z.number().nullable().optional(),
  existing_product_id: z.string().uuid().nullable().optional(),
});

const ImportInput = z.object({
  company_id: z.string().uuid(),
  warehouse_id: z.string().uuid().nullable().optional(),
  storage_path: z.string().nullable().optional(),
  source_filename: z.string().nullable().optional(),
  supplier: z.string().nullable().optional(),
  delivery_number: z.string().nullable().optional(),
  /** Mena cien na dodacom liste (ISO 4217). Povinná — bez nej server import odmietne. */
  currency: z
    .string()
    .regex(/^[A-Za-z]{3}$/)
    .nullable()
    .optional(),
  /** Dátum dodacieho listu (RRRR-MM-DD) — k nemu sa berie kurz. Prázdny = dnes. */
  delivery_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
  items: z.array(ImportItem).min(1),
  /** Naskladniť aj dodací list, ktorý už raz naskladnený bol. */
  ajDuplicitu: z.boolean().optional(),
});

export const importDeliveryNoteFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => ImportInput.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const cid = data.company_id;

    /* Bez meny sa nenaskladní nič (ani sa nezaloží sklad) — predvolená mena
       firmy by eurový dodák zapísala ako koruny. Keď AI menu na doklade
       nenašla, vyberie ju človek. */
    const { menaImportuDodacieho } = await import("./sklad-mena");
    const menaDokladu = menaImportuDodacieho(data.currency);

    // Warehouse resolution
    let whId = data.warehouse_id ?? null;
    if (!whId) {
      const { data: whs } = await supabase
        .from("warehouses")
        .select("id")
        .eq("company_id", cid)
        .eq("active", true)
        .order("created_at", { ascending: true })
        .limit(1);
      whId = whs?.[0]?.id ?? null;
      if (!whId) {
        const { data: created } = await supabase
          .from("warehouses")
          .insert({
            company_id: cid,
            name: await nazovHlavnehoSkladuFirmy(supabase, cid),
            active: true,
          })
          .select("id")
          .single();
        whId = created?.id ?? null;
      }
    }
    if (!whId) throw new Error("Nepodarilo sa určiť sklad.");

    /*
      Ten istý dodací list naskladnený druhýkrát zdvojí zásobu aj jej hodnotu
      a nikto si to nevšimne až do inventúry. Typicky: dvojklik, návrat
      prehliadača späť alebo ten istý papier od dvoch ľudí.
    */
    if (!data.ajDuplicitu && data.delivery_number?.trim()) {
      const { normCislo, normNazov, PREDPONA_DUPLICITY } = await import("./prijate-duplicity");
      const { data: skorsie } = await supabase
        .from("stock_audit_logs")
        .select("created_at, metadata")
        .eq("company_id", cid)
        .eq("action", "ai_delivery_import")
        .order("created_at", { ascending: false })
        .limit(1000);
      const cislo = normCislo(data.delivery_number);
      const kto = normNazov(data.supplier);
      const zhoda = (skorsie ?? []).find((r: any) => {
        const m = r.metadata ?? {};
        if (normCislo(m.delivery_number) !== cislo) return false;
        const k = normNazov(m.supplier);
        return !kto || !k || k === kto;
      });
      if (zhoda) {
        const kedy = new Date((zhoda as any).created_at).toLocaleDateString("sk-SK");
        throw new Error(
          `${PREDPONA_DUPLICITY}Dodací list ${data.delivery_number}${data.supplier ? ` od ${data.supplier}` : ""} už bol naskladnený ${kedy}.\nNaskladniť ho aj tak druhýkrát?`,
        );
      }
    }

    /*
     * Sadzba DPH pre nový produkt podľa firmy — neplatiteľ nulu, platiteľ
     * základnú sadzbu svojej krajiny. Predtým tu bolo 23 % napevno, čo českej
     * firme ani neplatiteľovi nesedí.
     */
    const { data: firma } = await supabase
      .from("companies")
      .select("vat_payer, country")
      .eq("id", cid)
      .maybeSingle();
    const { krajinaDane, zakladnaSadzba } = await import("./vat-rates");
    const predvolenaSadzba =
      firma?.vat_payer === false ? 0 : zakladnaSadzba(krajinaDane(firma?.country));

    /*
      Cudzia mena. Sklad sa oceňuje v mene firmy — eurový dodací list českej
      firmy sa predtým zapísal ako koruny (CINZIA, 8. 12. 2026). Ceny sa preto
      prepočítajú kurzom banky krajiny firmy (CZ ČNB k dátumu dodania, SK ECB
      z predošlého dňa) a pôvodná cena s kurzom ostane na pohybe. Bez kurzu sa
      nenaskladní nič — radšej chyba než suma v nesprávnej mene.
    */
    const { domacaMena } = await import("./kurzy");
    const { trebaPrepocetSkladu, prepocitajCenuPolozky, ChybaKurzuSkladu } =
      await import("./sklad-mena");
    const menaFirmy = domacaMena(firma?.country);
    const datumDodacieho = data.delivery_date || new Date().toISOString().slice(0, 10);
    let kurz: { kurz: number; den: string; zdroj: string } | null = null;
    if (trebaPrepocetSkladu(menaDokladu, firma?.country)) {
      const { kurzPreDoklad, pravidloKurzuFirmy } = await import("./kurzy.server");
      const pravidlo = await pravidloKurzuFirmy(cid);
      kurz = await kurzPreDoklad(
        menaDokladu,
        datumDodacieho,
        pravidlo.krajina,
        pravidlo.nastavenieDe,
      );
      if (!kurz) throw new ChybaKurzuSkladu(menaDokladu, menaFirmy);
    }
    const prepocet = (cena: number | null | undefined) =>
      prepocitajCenuPolozky(cena, menaDokladu, firma?.country, kurz);
    let hodnotaDokladu = 0;
    let hodnotaFirmy = 0;

    /* Hodnota do `ilike` bez zástupných znakov — „Skrutka 10%" nesmie chytiť všetko. */
    const presne = (t: string) => t.replace(/[\\%_]/g, (z) => `\\${z}`);
    const bezPredajnejCeny: string[] = [];

    let createdProducts = 0,
      updatedProducts = 0,
      createdItems = 0,
      movements = 0,
      errors = 0;
    const errorList: { row: number; reason: string }[] = [];

    for (let i = 0; i < data.items.length; i++) {
      const it = data.items[i];
      try {
        /* Cena v mene firmy — ide do karty aj do pohybu; pôvodná ostáva v `cena`. */
        const cena = prepocet(it.unit_price);
        const cenaFirmy = cena.unit_price;
        let product: any = null;
        if (it.existing_product_id) {
          const { data: p } = await supabase
            .from("products")
            .select("*")
            .eq("id", it.existing_product_id)
            .eq("company_id", cid)
            .maybeSingle();
          product = p;
        }
        /* `limit(1)`: pri dvoch zhodách by `maybeSingle` vrátil chybu a vznikol
           by tretí, duplicitný produkt. */
        if (!product && it.code) {
          const { data: p } = await supabase
            .from("products")
            .select("*")
            .eq("company_id", cid)
            .eq("code", it.code)
            .is("deleted_at", null)
            .order("created_at")
            .limit(1);
          product = p?.[0] ?? null;
        }
        if (!product) {
          const { data: p } = await supabase
            .from("products")
            .select("*")
            .eq("company_id", cid)
            .ilike("name", presne(it.name))
            .is("deleted_at", null)
            .order("created_at")
            .limit(1);
          product = p?.[0] ?? null;
        }
        /*
         * Produkt bez predajnej ceny dostane nákupnú z dodacieho listu (Patrik
         * 15. 12. 2026) — inak by ho faktúra predvyplnila nulou. Predajná cena,
         * ktorú už produkt má, sa neprepisuje.
         */
        const nakupna = typeof cenaFirmy === "number" && cenaFirmy > 0 ? cenaFirmy : null;
        if (product) {
          updatedProducts++;
          if (nakupna != null && !(Number(product.unit_price) > 0)) {
            const { error: chybaCeny } = await supabase
              .from("products")
              .update({ unit_price: nakupna })
              .eq("id", product.id)
              .eq("company_id", cid);
            if (!chybaCeny) product = { ...product, unit_price: nakupna };
          }
        } else {
          const { data: np, error: chybaProduktu } = await supabase
            .from("products")
            .insert({
              company_id: cid,
              name: it.name,
              code: it.code ?? null,
              unit: it.unit ?? "ks",
              unit_price: nakupna ?? 0,
              vat_rate: predvolenaSadzba,
              active: true,
            })
            .select()
            .single();
          if (chybaProduktu || !np)
            throw new Error(chybaProduktu?.message ?? "Produkt sa nepodarilo založiť.");
          product = np;
          createdProducts++;
          if (nakupna == null) bezPredajnejCeny.push(it.name);
        }

        /* Aktívna karta má prednosť; archivovanú tovar, ktorý práve prišiel,
           vráti do skladu — inak by príjem skončil v karte, ktorú nikto nevidí. */
        const { data: karty } = await supabase
          .from("stock_items")
          .select("*")
          .eq("company_id", cid)
          .eq("product_id", product.id)
          .order("archived_at", { ascending: false, nullsFirst: true })
          .limit(1);
        let stockItem: any = karty?.[0] ?? null;
        if (!stockItem) {
          const { data: ni, error: chybaKarty } = await supabase
            .from("stock_items")
            .insert({
              company_id: cid,
              product_id: product.id,
              sku: it.code ?? null,
              purchase_price: cenaFirmy ?? 0,
              /* Predajná cena patrí produktu — rovnako ako pri ručnom založení karty. */
              sale_price: product.unit_price ?? 0,
              vat_rate: product.vat_rate ?? predvolenaSadzba,
              unit: it.unit ?? "ks",
              min_stock: 0,
              track_stock: true,
            })
            .select()
            .single();
          if (chybaKarty || !ni)
            throw new Error(chybaKarty?.message ?? "Skladovú kartu sa nepodarilo založiť.");
          stockItem = ni;
          createdItems++;
        } else {
          const zmena: Record<string, unknown> = {};
          if (cenaFirmy != null) zmena.purchase_price = cenaFirmy;
          if (stockItem.archived_at) zmena.archived_at = null;
          if (Object.keys(zmena).length) {
            const { error: chybaZmeny } = await supabase
              .from("stock_items")
              .update(zmena as never)
              .eq("id", stockItem.id);
            if (chybaZmeny) throw new Error(chybaZmeny.message);
          }
        }

        const unitPrice = cenaFirmy ?? 0;
        const unitCost = typeof cenaFirmy === "number" && cenaFirmy > 0 ? cenaFirmy : null;
        const totalValue =
          cenaFirmy != null ? Math.round(it.quantity * unitPrice * 100) / 100 : null;
        /* Stĺpce cudzej meny len pri cudzej mene — pohyb v mene firmy ich nechá
           prázdne (a zapíše sa aj tam, kde migrácia ešte nebeží). */
        const cudzia = cena.currency
          ? {
              currency: cena.currency,
              unit_price_currency: cena.unit_price_currency,
              exchange_rate: cena.exchange_rate,
              exchange_rate_date: cena.exchange_rate_date,
              exchange_rate_source: cena.exchange_rate_source,
            }
          : {};
        const { error: chybaPohybu } = await supabase.from("stock_movements").insert({
          ...cudzia,
          company_id: cid,
          warehouse_id: whId,
          stock_item_id: stockItem.id,
          type: "prijem",
          quantity: it.quantity,
          unit_price: unitPrice,
          unit_cost: unitCost ?? undefined,
          total_value: totalValue ?? undefined,
          note: `AI dodací list${data.supplier ? " – " + data.supplier : ""}${data.delivery_number ? " (" + data.delivery_number + ")" : ""}`,
          created_by: userId,
        });
        /* Bez kontroly by sa nezapísaný pohyb započítal ako naskladnený. */
        if (chybaPohybu) throw new Error(chybaPohybu.message);
        movements++;
        if (it.unit_price != null) hodnotaDokladu += it.quantity * Number(it.unit_price);
        if (totalValue != null) hodnotaFirmy += totalValue;
      } catch (e: any) {
        errors++;
        errorList.push({ row: i + 1, reason: e?.message ?? "unknown" });
      }
    }

    await supabase.from("stock_audit_logs").insert({
      company_id: cid,
      user_id: userId,
      action: "ai_delivery_import",
      entity_type: "stock_movements",
      metadata: {
        storage_path: data.storage_path ?? null,
        source_filename: data.source_filename ?? null,
        supplier: data.supplier ?? null,
        delivery_number: data.delivery_number ?? null,
        delivery_date: datumDodacieho,
        currency: menaDokladu,
        home_currency: menaFirmy,
        exchange_rate: kurz?.kurz ?? null,
        exchange_rate_date: kurz?.den ?? null,
        exchange_rate_source: kurz?.zdroj ?? null,
        total_currency: Math.round(hodnotaDokladu * 100) / 100,
        total_home: Math.round(hodnotaFirmy * 100) / 100,
        counts: { createdProducts, updatedProducts, createdItems, movements, errors },
        items: data.items.map((it) => ({
          name: it.name,
          code: it.code ?? null,
          quantity: it.quantity,
          unit: it.unit,
          unit_price: it.unit_price ?? null,
          unit_price_home: prepocet(it.unit_price).unit_price,
        })),
      },
    });

    return {
      currency: menaDokladu,
      homeCurrency: menaFirmy,
      kurz,
      createdProducts,
      updatedProducts,
      createdItems,
      movements,
      errors,
      errorList,
      bezPredajnejCeny,
    };
  });

/**
 * História AI importov dodacích listov.
 */
export const listDeliveryNoteImportsFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) =>
    z
      .object({
        company_id: z.string().uuid(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    // Celá história — triedenie hlavičkou radí v prehliadači. PostgREST vráti
    // najviac 1 000 riadkov na dotaz, preto po stránkach;
    // `id` na konci drží poradie medzi stranami stabilné.
    const rows = await vsetkyRiadkySubezne<any>((od, po, spocitaj) =>
      supabase
        .from("stock_audit_logs")
        .select("id, created_at, metadata, user_id", spocitaj ? { count: "exact" } : undefined)
        .eq("company_id", data.company_id)
        .eq("action", "ai_delivery_import")
        .order("created_at", { ascending: false })
        .order("id")
        .range(od, po),
    );
    return { rows };
  });

/**
 * Signed URL pre zobrazenie pôvodného dokumentu.
 */
export const getDeliveryNoteSignedUrlFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => z.object({ storage_path: z.string().min(1) }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    const { data: signed, error } = await supabase.storage
      .from("imports")
      .createSignedUrl(data.storage_path, 60 * 10);
    if (error) throw new Error(error.message);
    return { url: signed.signedUrl };
  });
