import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { cisloZRadu } from "./cislo-z-radu.server";
import { riadkyPreIds, vsetkyRiadkySubezne } from "./strankovanie";
import {
  jeOtvorena,
  stavPodlaPrijatia,
  suctyObjednavky,
  zostavaPrijat,
  type StavObjednavky,
} from "./objednavky-dodavatel";

const CompanyScoped = z.object({ company_id: z.string().uuid() });

/** Mena objednávky (ISO 4217); prázdna = mena firmy. */
const MenaVstup = z
  .string()
  .regex(/^[A-Za-z]{3}$/)
  .nullable()
  .optional();

/** Krajina firmy — z nej domáca mena a banka kurzu. */
async function krajinaFirmy(supabase: any, companyId: string): Promise<string | null> {
  const { data } = await supabase
    .from("companies")
    .select("country")
    .eq("id", companyId)
    .maybeSingle();
  return (data?.country as string | null) ?? null;
}

/** Mena, ktorá sa na objednávku zapíše: zadaná, inak mena firmy. */
async function menaObjednavky(
  supabase: any,
  companyId: string,
  mena: string | null | undefined,
): Promise<string> {
  const { normalizujMenu } = await import("./sklad-mena");
  const { domacaMena } = await import("./kurzy");
  return normalizujMenu(mena) ?? domacaMena(await krajinaFirmy(supabase, companyId));
}

/**
 * Súčet objednávky v cudzej mene prepočítaný na menu firmy kurzom k dnešku —
 * len informatívne (skutočná cena na sklade vznikne až pri prijatí kurzom
 * k dátumu prijatia). Kurz pre každú menu sa stiahne raz.
 */
async function sumyVMeneFirmy(
  supabase: any,
  companyId: string,
  objednavky: { currency?: string | null; total: number }[],
): Promise<
  Map<
    number,
    {
      total_home: number;
      home_currency: string;
      rate: { kurz: number; den: string; zdroj: string };
    }
  >
> {
  const von = new Map<number, any>();
  const { domacaMena } = await import("./kurzy");
  const { normalizujMenu, sumaVDomacej } = await import("./sklad-mena");
  const country = await krajinaFirmy(supabase, companyId);
  const domaca = domacaMena(country);
  const cudzie = new Set(
    objednavky
      .map((o) => normalizujMenu(o.currency))
      .filter((m): m is string => Boolean(m) && m !== domaca),
  );
  if (cudzie.size === 0) return von;
  const { aktualnyKurzPreMenu } = await import("./sklad-mena.server");
  const kurzy = new Map<string, any>();
  for (const m of cudzie) kurzy.set(m, await aktualnyKurzPreMenu(companyId, country, m));
  objednavky.forEach((o, i) => {
    const m = normalizujMenu(o.currency);
    const k = m ? kurzy.get(m) : null;
    if (!k) return;
    von.set(i, {
      total_home: sumaVDomacej(o.total, k.kurz, country),
      home_currency: domaca,
      rate: k,
    });
  });
  return von;
}

/**
 * Členstvo si vynúti RLS, lebo všetko tu ide cez klienta viazaného na
 * prihláseného používateľa. Objednávky zámerne nesiahajú po `supabaseAdmin` —
 * nie je na to dôvod a bola by to práve tá cesta, ktorou sa dá obísť RLS.
 */

async function nacitajObjednavku(supabase: any, companyId: string, id: string) {
  const { data: order } = await supabase
    .from("purchase_orders")
    .select("*")
    .eq("id", id)
    .eq("company_id", companyId)
    .maybeSingle();
  if (!order) throw new Error("Objednávka nenájdená.");
  const { data: items } = await supabase
    .from("purchase_order_items")
    .select("*")
    .eq("purchase_order_id", id)
    .order("position", { ascending: true });
  return { order, items: items ?? [] };
}

/** Číslo z radu objednávok u dodávateľa — predvolene OBJ{rok}{poradie}. */
async function dalsieCislo(
  supabase: any,
  companyId: string,
  seriesId?: string | null,
): Promise<{ cislo: string; seriesId: string | null }> {
  return cisloZRadu(supabase, companyId, "purchase_order", { seriesId });
}

export const listPurchaseOrders = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) =>
    CompanyScoped.extend({
      status: z.enum(["draft", "sent", "partially_received", "received", "cancelled"]).optional(),
      only_open: z.boolean().optional(),
    }).parse(d),
  )
  .handler(async ({ data, context }) => {
    // Celý zoznam po stránkach (PostgREST vráti najviac 1 000 riadkov na dotaz) —
    // triedenie hlavičkou radí v prehliadači. `id` drží poradie medzi stranami stabilné.
    const rows = await vsetkyRiadkySubezne<any>((od, po, spocitaj) => {
      let q = context.supabase
        .from("purchase_orders")
        .select("*", spocitaj ? { count: "exact" } : undefined)
        .eq("company_id", data.company_id);
      if (data.status) q = q.eq("status", data.status);
      if (data.only_open) q = q.in("status", ["sent", "partially_received"]);
      return q
        .order("order_date", { ascending: false })
        .order("order_number", { ascending: false })
        .order("id")
        .range(od, po);
    });

    // Položky po dávkach id (dlhé `.in()` server odmietne) a v dávke po stránkach.
    const ids = rows.map((r) => r.id as string);
    const polozkyPodlaObjednavky = new Map<string, any[]>();
    if (ids.length) {
      const items = await riadkyPreIds<any>(ids, (kus, od, po) =>
        context.supabase
          .from("purchase_order_items")
          .select("id, purchase_order_id, quantity, received_quantity, unit_price, vat_rate")
          .in("purchase_order_id", kus)
          .order("id")
          .range(od, po),
      );
      items.forEach((it) => {
        const zoznam = polozkyPodlaObjednavky.get(it.purchase_order_id) ?? [];
        zoznam.push(it);
        polozkyPodlaObjednavky.set(it.purchase_order_id, zoznam);
      });
    }

    const vysledok = (rows ?? []).map((o) => {
      const polozky = polozkyPodlaObjednavky.get(o.id) ?? [];
      return {
        ...o,
        items_count: polozky.length,
        ...suctyObjednavky(polozky),
        zostava_prijat: polozky.reduce((s, p) => s + zostavaPrijat(p), 0),
        total_home: null as number | null,
        home_currency: null as string | null,
        home_rate: null as { kurz: number; den: string; zdroj: string } | null,
      };
    });
    // Cudzia mena: informatívny súčet v mene firmy podľa dnešného kurzu.
    const domace = await sumyVMeneFirmy(context.supabase, data.company_id, vysledok);
    domace.forEach((d, i) => {
      vysledok[i].total_home = d.total_home;
      vysledok[i].home_currency = d.home_currency;
      vysledok[i].home_rate = d.rate;
    });
    return vysledok;
  });

/**
 * Zásoby pre výber do objednávky. Bez väzby na skladovú kartu sa objednávka
 * nedá naskladniť, takže výber musí byť po ruke priamo vo formulári.
 */
export const listStockItemsForOrder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => CompanyScoped.parse(d))
  .handler(async ({ data, context }) => {
    const { data: rows } = await context.supabase
      .from("stock_items")
      .select("id, sku, unit, purchase_price, vat_rate, product_id, products(name)")
      .eq("company_id", data.company_id)
      .is("archived_at", null)
      .limit(1000);
    return (rows ?? [])
      .map((r: any) => ({
        id: r.id,
        sku: r.sku,
        unit: r.unit ?? "ks",
        purchase_price: Number(r.purchase_price ?? 0),
        vat_rate: Number(r.vat_rate ?? 23),
        name: r.products?.name ?? r.sku ?? "—",
      }))
      .sort((a, b) => a.name.localeCompare(b.name, "sk"));
  });

export const getPurchaseOrder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => CompanyScoped.extend({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { order, items } = await nacitajObjednavku(context.supabase, data.company_id, data.id);
    const { data: warehouse } = order.warehouse_id
      ? await context.supabase
          .from("warehouses")
          .select("id, name")
          .eq("id", order.warehouse_id)
          .maybeSingle()
      : { data: null };
    const { data: job } = order.job_id
      ? await context.supabase
          .from("jobs")
          .select("id, job_number, name")
          .eq("id", order.job_id)
          .maybeSingle()
      : { data: null };
    const sucty = suctyObjednavky(items);
    const domace = await sumyVMeneFirmy(context.supabase, data.company_id, [
      { currency: order.currency, total: sucty.total },
    ]);
    const d = domace.get(0) ?? null;
    return {
      order,
      items: items.map((it: any) => ({ ...it, zostava: zostavaPrijat(it) })),
      warehouse,
      job,
      ...sucty,
      /** Informatívne: súčet v mene firmy podľa dnešného kurzu; null pri mene firmy. */
      total_home: d?.total_home ?? null,
      home_currency: d?.home_currency ?? null,
      home_rate: d?.rate ?? null,
    };
  });

const PolozkaVstup = z.object({
  stock_item_id: z.string().uuid().nullable().optional(),
  name: z.string().trim().min(1).max(255),
  unit: z.string().trim().max(16).optional().nullable(),
  quantity: z.coerce.number().positive(),
  unit_price: z.coerce.number().nonnegative().default(0),
  vat_rate: z.coerce.number().min(0).max(100).default(23),
});

export const createPurchaseOrder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) =>
    CompanyScoped.extend({
      supplier_id: z.string().uuid().nullable().optional(),
      supplier_name: z.string().trim().max(255).nullable().optional(),
      warehouse_id: z.string().uuid().nullable().optional(),
      job_id: z.string().uuid().nullable().optional(),
      expected_date: z.string().date().nullable().optional(),
      note: z.string().trim().max(2000).nullable().optional(),
      /** Z ktorého číselného radu má objednávka dostať číslo. */
      number_series_id: z.string().uuid().nullish(),
      /** Mena objednávky — ceny položiek sú v nej. Prázdna = mena firmy. */
      currency: MenaVstup,
      items: z.array(PolozkaVstup).min(1),
    }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    // Cieľový sklad musí patriť tej istej firme — bez kontroly by sa dal príjem
    // nasmerovať do skladu inej firmy.
    if (data.warehouse_id) {
      const { data: wh } = await supabase
        .from("warehouses")
        .select("id")
        .eq("id", data.warehouse_id)
        .eq("company_id", data.company_id)
        .maybeSingle();
      if (!wh) throw new Error("Zvolený sklad nepatrí tejto firme.");
    }

    // Meno dodávateľa sa odpíše na doklad, nech objednávka prežije jeho zmenu.
    let supplierName = data.supplier_name ?? null;
    if (!supplierName && data.supplier_id) {
      const { data: s } = await supabase
        .from("customers")
        .select("name")
        .eq("id", data.supplier_id)
        .eq("company_id", data.company_id)
        .maybeSingle();
      supplierName = s?.name ?? null;
    }

    const cislo = await dalsieCislo(supabase, data.company_id, data.number_series_id);
    const { data: order, error } = await supabase
      .from("purchase_orders")
      .insert({
        company_id: data.company_id,
        order_number: cislo.cislo,
        number_series_id: cislo.seriesId,
        supplier_id: data.supplier_id ?? null,
        supplier_name: supplierName,
        warehouse_id: data.warehouse_id ?? null,
        job_id: data.job_id ?? null,
        expected_date: data.expected_date ?? null,
        note: data.note ?? null,
        currency: await menaObjednavky(supabase, data.company_id, data.currency),
        status: "draft",
        created_by: userId,
      })
      .select("*")
      .single();
    if (error || !order) throw new Error(error?.message ?? "Objednávku sa nepodarilo vytvoriť.");

    const { error: iErr } = await supabase.from("purchase_order_items").insert(
      data.items.map((it, i) => ({
        purchase_order_id: order.id,
        stock_item_id: it.stock_item_id ?? null,
        name: it.name,
        unit: it.unit ?? null,
        quantity: it.quantity,
        unit_price: it.unit_price,
        vat_rate: it.vat_rate,
        position: i,
      })),
    );
    if (iErr) throw new Error(iErr.message);
    return { id: order.id, order_number: order.order_number };
  });

/**
 * Úprava rozpracovanej objednávky (F-06). Odoslanú už nie — od odoslania sa
 * počíta ako tovar na ceste a podľa nej sa prijíma. Číslo ostáva.
 */
export const updatePurchaseOrder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) =>
    CompanyScoped.extend({
      id: z.string().uuid(),
      supplier_id: z.string().uuid().nullable().optional(),
      warehouse_id: z.string().uuid().nullable().optional(),
      job_id: z.string().uuid().nullable().optional(),
      expected_date: z.string().date().nullable().optional(),
      note: z.string().trim().max(2000).nullable().optional(),
      currency: MenaVstup,
      items: z.array(PolozkaVstup).min(1),
    }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    const { order } = await nacitajObjednavku(supabase, data.company_id, data.id);
    if (order.status !== "draft") {
      throw new Error("Upraviť sa dá len rozpracovaná objednávka.");
    }
    if (data.warehouse_id) {
      const { data: wh } = await supabase
        .from("warehouses")
        .select("id")
        .eq("id", data.warehouse_id)
        .eq("company_id", data.company_id)
        .maybeSingle();
      if (!wh) throw new Error("Zvolený sklad nepatrí tejto firme.");
    }
    let supplierName: string | null = null;
    if (data.supplier_id) {
      const { data: s } = await supabase
        .from("customers")
        .select("name")
        .eq("id", data.supplier_id)
        .eq("company_id", data.company_id)
        .maybeSingle();
      supplierName = s?.name ?? null;
    } else if (order.supplier_id == null) {
      // Bez väzby na kontakt ostáva odpísané meno, ak nejaké bolo.
      supplierName = order.supplier_name ?? null;
    }
    const { data: hlavicka, error } = await supabase
      .from("purchase_orders")
      .update({
        supplier_id: data.supplier_id ?? null,
        supplier_name: supplierName,
        warehouse_id: data.warehouse_id ?? null,
        job_id: data.job_id ?? null,
        expected_date: data.expected_date ?? null,
        note: data.note ?? null,
        // Bez zadanej meny ostáva tá, ktorú objednávka mala.
        ...(data.currency
          ? { currency: await menaObjednavky(supabase, data.company_id, data.currency) }
          : {}),
      })
      .eq("id", data.id)
      .eq("company_id", data.company_id)
      .eq("status", "draft")
      .select("id");
    if (error) throw new Error(error.message);
    if (!hlavicka?.length)
      throw new Error(
        "Objednávku sa nepodarilo upraviť (už nie je rozpracovaná alebo na to nemáte oprávnenie).",
      );

    // Najprv nové položky, až potom staré preč — pri chybe vkladania ostane
    // objednávka s pôvodnými položkami, nie prázdna.
    const { data: stare } = await supabase
      .from("purchase_order_items")
      .select("id")
      .eq("purchase_order_id", data.id);
    const { error: iErr } = await supabase.from("purchase_order_items").insert(
      data.items.map((it, i) => ({
        purchase_order_id: data.id,
        stock_item_id: it.stock_item_id ?? null,
        name: it.name,
        unit: it.unit ?? null,
        quantity: it.quantity,
        unit_price: it.unit_price,
        vat_rate: it.vat_rate,
        position: i,
      })),
    );
    if (iErr) throw new Error(iErr.message);
    const stareIds = (stare ?? []).map((r: any) => r.id);
    if (stareIds.length) {
      const { error: dErr } = await supabase
        .from("purchase_order_items")
        .delete()
        .in("id", stareIds);
      if (dErr) throw new Error(dErr.message);
    }
    return { id: data.id };
  });

export const sendPurchaseOrder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => CompanyScoped.extend({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { order } = await nacitajObjednavku(context.supabase, data.company_id, data.id);
    if (order.status !== "draft") throw new Error("Odoslať sa dá len rozpracovaná objednávka.");
    const { error } = await context.supabase
      .from("purchase_orders")
      .update({ status: "sent", sent_at: new Date().toISOString() })
      .eq("id", order.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const cancelPurchaseOrder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => CompanyScoped.extend({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { order } = await nacitajObjednavku(context.supabase, data.company_id, data.id);
    if (order.status === "received") throw new Error("Vybavenú objednávku už nemožno zrušiť.");
    const { error } = await context.supabase
      .from("purchase_orders")
      .update({ status: "cancelled" })
      .eq("id", order.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const deletePurchaseOrder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => CompanyScoped.extend({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { order, items } = await nacitajObjednavku(context.supabase, data.company_id, data.id);
    if (order.status !== "draft" && order.status !== "cancelled") {
      throw new Error(
        "Zmazať možno rozpracovanú alebo zrušenú objednávku. Odoslanú najprv zrušte.",
      );
    }
    // Zrušiť sa dá aj objednávka, z ktorej už niečo prišlo na sklad. Tá musí
    // ostať — príjem sa na ňu odvoláva a bez nej by sa nedalo dohľadať, odkiaľ
    // tovar prišiel.
    const prijate = (items ?? []).reduce(
      (s: number, i: any) => s + Number(i.received_quantity ?? 0),
      0,
    );
    if (prijate > 0) {
      throw new Error("Z objednávky už bol prijatý tovar, zmazať sa preto nedá.");
    }
    const { error } = await context.supabase.from("purchase_orders").delete().eq("id", order.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/**
 * Príjem tovaru z objednávky. Vytvorí skladový pohyb typu `prijem` s cenou
 * z objednávky — tým sa objednaná cena premietne do váženej nákupnej ceny
 * zásoby, o ktorú sa opiera ocenenie celého skladu.
 *
 * Zákazka z objednávky sa na tento pohyb **zámerne neprenáša**. Príjem na
 * zákazku znamená vrátenie materiálu a náklad by znížil, kým naskladnenie
 * nákladom vôbec nie je — ten vznikne až výdajom na stavbu. Objednávka
 * so zákazkou je informácia „toto je pre ňu na ceste", nič viac.
 */
export const receivePurchaseOrder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) =>
    CompanyScoped.extend({
      id: z.string().uuid(),
      warehouse_id: z.string().uuid(),
      /**
       * Dátum dodacieho listu (RRRR-MM-DD), ak ho človek zadá — k nemu sa berie
       * kurz cudzej meny. Prázdny = dnes (deň prijatia).
       */
      delivery_date: z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/)
        .nullable()
        .optional(),
      lines: z
        .array(
          z.object({
            item_id: z.string().uuid(),
            quantity: z.coerce.number().positive(),
          }),
        )
        .min(1),
      /**
       * Človek potvrdil príjem nad objednané množstvo (dodávateľ poslal viac).
       * Bez potvrdenia server taký príjem odmietne a povie, ktoré riadky.
       */
      nad_objednane: z.boolean().optional(),
    }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { order, items } = await nacitajObjednavku(supabase, data.company_id, data.id);
    if (!jeOtvorena(order.status as StavObjednavky)) {
      throw new Error("Prijímať sa dá len z odoslanej objednávky.");
    }

    /*
      Viac, než bolo objednané: predtým sa ticho orezalo na zvyšok a na sklade
      chýbalo, čo naozaj prišlo. Teraz sa to prijme, ale len po výslovnom
      potvrdení (`nad_objednane`) — preklep „100“ namiesto „10“ sa tak
      nenaskladní bez otázky.
    */
    const { prijemNadObjednane } = await import("./prijata-z-objednavky");
    const navyse = prijemNadObjednane(
      items.map((it: any) => ({
        id: it.id,
        name: it.name,
        quantity: Number(it.quantity ?? 0),
        received_quantity: Number(it.received_quantity ?? 0),
      })),
      data.lines,
    );
    if (navyse.length && !data.nad_objednane) {
      throw new Error(
        `Prijímate viac, než zostáva z objednávky: ${navyse
          .map((n) => `„${n.name}" o ${n.navyse} viac`)
          .join(", ")}. Potvrďte príjem nad objednané.`,
      );
    }

    const { data: wh } = await supabase
      .from("warehouses")
      .select("id")
      .eq("id", data.warehouse_id)
      .eq("company_id", data.company_id)
      .maybeSingle();
    if (!wh) throw new Error("Zvolený sklad nepatrí tejto firme.");

    /*
      Objednávka v cudzej mene: ceny položiek sú v nej, sklad sa však oceňuje
      v mene firmy. Rovnako ako dodací list — kurz banky krajiny firmy k dátumu
      dodacieho listu (inak k dnešku), stiahnutý; bez neho sa nenaskladní nič.
      Kurz sa zisťuje skôr, než sa zapíše prvý pohyb.
    */
    const country = await krajinaFirmy(supabase, data.company_id);
    const { kurzPrijmuNaSklad } = await import("./sklad-mena.server");
    const { pohybPrijmuVMene } = await import("./sklad-mena");
    const kurzPrijmu = await kurzPrijmuNaSklad({
      companyId: data.company_id,
      country,
      mena: order.currency,
      datum: data.delivery_date,
      zdroj: "objednavka",
    });

    const podlaId = new Map(items.map((it: any) => [it.id, it] as const));
    let prijatychRiadkov = 0;

    for (const line of data.lines) {
      const it: any = podlaId.get(line.item_id);
      if (!it) throw new Error("Položka nepatrí k tejto objednávke.");
      if (!it.stock_item_id) {
        throw new Error(`Položka „${it.name}" nemá skladovú kartu, nedá sa naskladniť.`);
      }
      // Nad zvyšok len po potvrdení (kontrola vyššie); inak presne zadané.
      const zostatok = zostavaPrijat(it);
      const mnozstvo = data.nad_objednane ? line.quantity : Math.min(line.quantity, zostatok);
      if (mnozstvo <= 0) continue;

      const ceny = pohybPrijmuVMene({
        cena: Number(it.unit_price ?? 0),
        mnozstvo,
        menaDokladu: kurzPrijmu.menaDokladu,
        country,
        kurz: kurzPrijmu.kurz,
        zdroj: "objednavka",
      });
      const { error: mErr } = await supabase.from("stock_movements").insert({
        ...ceny.cudzia,
        company_id: data.company_id,
        warehouse_id: data.warehouse_id,
        stock_item_id: it.stock_item_id,
        type: "prijem",
        quantity: mnozstvo,
        unit_price: ceny.unit_price,
        total_value: ceny.total_value,
        reference_type: "purchase_order",
        reference_id: order.id,
        reference_item_id: it.id,
        note: `Objednávka ${order.order_number}`,
        created_by: userId,
      });
      if (mErr) throw new Error(`Príjem zlyhal: ${mErr.message}`);

      const { error: uErr } = await supabase
        .from("purchase_order_items")
        .update({ received_quantity: Number(it.received_quantity ?? 0) + mnozstvo })
        .eq("id", it.id);
      if (uErr) throw new Error(uErr.message);
      it.received_quantity = Number(it.received_quantity ?? 0) + mnozstvo;
      prijatychRiadkov++;
    }

    // Stav sa počíta z prijatých množstiev, nikdy sa nenastavuje ručne.
    const novyStav = stavPodlaPrijatia(items, order.status as StavObjednavky);
    await supabase
      .from("purchase_orders")
      .update({
        status: novyStav,
        received_at: novyStav === "received" ? new Date().toISOString() : order.received_at,
      })
      .eq("id", order.id);

    return {
      ok: true,
      lines: prijatychRiadkov,
      status: novyStav,
      currency: kurzPrijmu.menaDokladu,
      homeCurrency: kurzPrijmu.menaFirmy,
      kurz: kurzPrijmu.kurz,
    };
  });
