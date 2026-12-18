import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { cisloZRadu } from "./cislo-z-radu.server";
import { domacaMena } from "./kurzy";
import { vsetkyRiadkySubezne } from "./strankovanie";
import { polozkySDodacimListom, tabulkaChyba } from "./dodaci-list";
import {
  cislo,
  kartyPodlaProduktu,
  planPoloziek,
  polozkyNaFakturu,
  polozkyZPonuky,
  stavPodlaVybavenia,
  suctyObjednavky,
  type StavPrijatejObjednavky,
} from "./objednavky-odberatel";

/**
 * Prijaté objednávky od odberateľov.
 *
 * Všetko ide cez klienta viazaného na prihláseného používateľa, takže členstvo
 * vynúti RLS. Že objednávka neukazuje na odberateľa, zákazku ani produkt z
 * cudzej firmy, stráži trigger `guard_sales_order_company` — kontrola v
 * aplikácii by sa dala obísť priamym volaním PostgREST.
 */

const CompanyScoped = z.object({ company_id: z.string().uuid() });
const prazdneNaNull = (v: unknown) => (v === "" || v === undefined ? null : v);

const Polozka = z.object({
  /** Id uloženej položky — úprava ju zmení na mieste, aby väzba z faktúr ostala. */
  id: z.preprocess(prazdneNaNull, z.string().uuid().nullable().optional()),
  product_id: z.preprocess(prazdneNaNull, z.string().uuid().nullable().optional()),
  stock_item_id: z.preprocess(prazdneNaNull, z.string().uuid().nullable().optional()),
  name: z.string().trim().min(1, "Položka musí mať názov."),
  description: z.string().nullable().optional(),
  quantity: z.coerce.number().positive("Množstvo musí byť väčšie ako nula."),
  unit: z.string().default("ks"),
  unit_price: z.coerce.number().min(0).default(0),
  vat_rate: z.coerce.number().min(0).max(100).default(23),
});

/** Číslo z radu prijatých objednávok — predvolene OBJ{rok}{poradie}. */
async function dalsieCislo(
  supabase: any,
  companyId: string,
  rok: number,
  seriesId?: string | null,
): Promise<{ cislo: string; seriesId: string | null }> {
  const datum = `${rok}-01-01`;
  return cisloZRadu(supabase, companyId, "sales_order", { datum, seriesId });
}

/**
 * Doplní skladovú kartu podľa produktu (rovnako ako faktúra pri výbere z
 * katalógu). Bez nej faktúra z objednávky tovar zo skladu nevydá a rezervácia
 * nemá na čo vzniknúť.
 */
async function doplnSkladoveKarty<T extends { product_id?: string | null; stock_item_id?: string | null }>(
  sb: any,
  companyId: string,
  polozky: T[],
): Promise<(T & { stock_item_id: string | null })[]> {
  const idProduktov = [
    ...new Set(polozky.filter((p) => !p.stock_item_id && p.product_id).map((p) => p.product_id as string)),
  ];
  let mapa = new Map<string, string>();
  if (idProduktov.length) {
    const { data: karty, error } = await sb
      .from("stock_items")
      .select("id, product_id, archived_at, created_at")
      .eq("company_id", companyId)
      .in("product_id", idProduktov);
    if (error) throw new Error(`Skladové karty sa nepodarilo načítať: ${error.message}`);
    mapa = kartyPodlaProduktu(karty ?? []);
  }
  return polozky.map((p) => ({
    ...p,
    stock_item_id: p.stock_item_id ?? (p.product_id ? (mapa.get(p.product_id) ?? null) : null),
  }));
}

/**
 * Vybavenie, stav a rezervácie objednávky prepočíta databáza
 * (`prepocitaj_vybavenie_objednavky`) zo skutočných faktúr — len ostré, nie
 * zmazané ani stornované. Spúšťače na faktúrach to robia samé; toto volanie
 * je pre zmeny na objednávke a aby chyba nezostala nepovšimnutá.
 */
async function prepocitajVybavenie(sb: any, id: string): Promise<StavPrijatejObjednavky> {
  const { data, error } = await sb.rpc("prepocitaj_vybavenie_objednavky", { _so: id });
  if (error) throw new Error(`Vybavenie a rezervácie objednávky sa nepodarilo prepočítať: ${error.message}`);
  return data as StavPrijatejObjednavky;
}

async function nacitajObjednavku(supabase: any, companyId: string, id: string) {
  const { data } = await supabase
    .from("sales_orders")
    .select("*, sales_order_items(*), customers(name, email), jobs(job_number, name)")
    .eq("id", id)
    .eq("company_id", companyId)
    .is("deleted_at", null)
    .maybeSingle();
  if (!data) throw new Error("Objednávka sa nenašla.");
  return data;
}

/** Prepočítané súčty a stav — jedno miesto, aby sa zoznam a detail nerozišli. */
function doplnVypocty(o: any) {
  const polozky = o.sales_order_items ?? [];
  const sucty = suctyObjednavky(polozky);
  return {
    ...o,
    ...sucty,
    stav_vypocitany: stavPodlaVybavenia(polozky, o.status as StavPrijatejObjednavky),
  };
}

export const listSalesOrders = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) =>
    CompanyScoped.extend({
      status: z
        .enum(["draft", "confirmed", "partially_invoiced", "completed", "cancelled"])
        .optional(),
      otvorene: z.boolean().optional(),
    }).parse(d),
  )
  .handler(async ({ data, context }) => {
    // Celý zoznam po stránkach (PostgREST vráti najviac 1 000 riadkov na dotaz) —
    // triedenie hlavičkou radí v prehliadači, so stropom by radilo len výrez.
    // `id` na konci drží poradie stabilné, aby sa riadky na hraniciach strán nezdvojili.
    const rows = await vsetkyRiadkySubezne<any>((od, po, spocitaj) => {
      let q = context.supabase
        .from("sales_orders")
        .select(
          "*, sales_order_items(quantity, invoiced_quantity, unit_price, vat_rate), customers(name)",
          spocitaj ? { count: "exact" } : undefined,
        )
        .eq("company_id", data.company_id)
        .is("deleted_at", null);
      if (data.status) q = q.eq("status", data.status);
      // „Otvorené" je stav, nie filter dátumu — vybavené a zrušené sa vynechajú.
      if (data.otvorene) q = q.in("status", ["draft", "confirmed", "partially_invoiced"]);
      return q.order("order_date", { ascending: false }).order("id").range(od, po);
    });
    return rows.map(doplnVypocty);
  });

export const getSalesOrder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => CompanyScoped.extend({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const o = await nacitajObjednavku(context.supabase, data.company_id, data.id);
    const { data: faktury } = await context.supabase
      .from("invoices")
      .select("id, invoice_number, type, issue_date, status, total, currency, deleted_at")
      .eq("company_id", data.company_id)
      .eq("sales_order_id", data.id)
      .order("issue_date", { ascending: false });
    // Dodacie listy (výdajky) z objednávky. Kým migrácia nie je v databáze,
    // tabuľka chýba — detail sa ukáže bez nich.
    const { data: dodacie } = await (context.supabase as any)
      .from("delivery_notes")
      .select("id, delivery_note_number, issue_date, status, s_cenami, cancelled_at, delivery_note_items(quantity)")
      .eq("company_id", data.company_id)
      .eq("sales_order_id", data.id)
      .order("issue_date", { ascending: false })
      .order("created_at", { ascending: false });
    return {
      ...doplnVypocty(o),
      sales_order_items: [...(o.sales_order_items ?? [])].sort(
        (a: any, b: any) => (a.position ?? 0) - (b.position ?? 0),
      ),
      faktury: (faktury ?? []).filter((f: any) => !f.deleted_at),
      dodacie_listy: dodacie ?? [],
    };
  });

const Ulozenie = CompanyScoped.extend({
  id: z.string().uuid().optional(),
  customer_id: z.preprocess(prazdneNaNull, z.string().uuid().nullable().optional()),
  customer_order_number: z.string().nullable().optional(),
  order_date: z.string().min(1, "Zadajte dátum objednávky."),
  requested_date: z.preprocess(prazdneNaNull, z.string().nullable().optional()),
  /**
   * Mena objednávky. Chýba = pri novej mena firmy (CZ firma CZK), pri úprave
   * ostáva tá, ktorá je uložená — predtým každá úprava prepísala menu na EUR (D-04, K-15).
   */
  currency: z.preprocess(
    prazdneNaNull,
    z
      .string()
      .trim()
      .transform((m) => m.toUpperCase())
      .pipe(z.string().regex(/^[A-Z]{3}$/, "Neplatná mena."))
      .nullable()
      .optional(),
  ),
  job_id: z.preprocess(prazdneNaNull, z.string().uuid().nullable().optional()),
  quote_id: z.preprocess(prazdneNaNull, z.string().uuid().nullable().optional()),
  reserve_stock: z.boolean().default(false),
  note: z.string().nullable().optional(),
  /** Z ktorého číselného radu má objednávka dostať číslo. */
  number_series_id: z.preprocess(prazdneNaNull, z.string().uuid().nullable().optional()),
  polozky: z.array(Polozka).min(1, "Objednávka musí mať aspoň jednu položku."),
}).refine((v) => !v.requested_date || v.requested_date >= v.order_date, {
  message: "Požadovaný termín nemôže byť skôr ako dátum objednávky.",
});

export const saveSalesOrder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => Ulozenie.parse(d))
  .handler(async ({ data, context }) => {
    const sb = context.supabase;

    let odberatel: any = null;
    if (data.customer_id) {
      const { data: c } = await sb
        .from("customers")
        .select("name, ico, email")
        .eq("id", data.customer_id)
        .eq("company_id", data.company_id)
        .maybeSingle();
      odberatel = c;
    }

    const sucty = suctyObjednavky(data.polozky);
    const hlavicka: any = {
      company_id: data.company_id,
      customer_id: data.customer_id ?? null,
      customer_name: odberatel?.name ?? null,
      customer_ico: odberatel?.ico ?? null,
      customer_email: odberatel?.email ?? null,
      customer_order_number: data.customer_order_number || null,
      order_date: data.order_date,
      requested_date: data.requested_date ?? null,
      job_id: data.job_id ?? null,
      reserve_stock: data.reserve_stock,
      note: data.note || null,
      subtotal: sucty.subtotal,
      vat_total: sucty.vat_total,
      total: sucty.total,
    };

    // Mena a väzba na ponuku sa pri úprave zapíšu len vtedy, keď ich formulár
    // poslal — inak by úprava objednávky z ponuky zahodila menu aj ponuku.
    if (data.currency) hlavicka.currency = data.currency;
    if (data.quote_id !== undefined) hlavicka.quote_id = data.quote_id;

    // Položky sa zapisujú na mieste (nie zmazať a vložiť), lebo riadky faktúr
    // na ne ukazujú cez `sales_order_item_id`. Plán sa overí ešte pred zápisom.
    const polozky = await doplnSkladoveKarty(sb, data.company_id, data.polozky);
    let plan = planPoloziek([], polozky);

    let id = data.id;
    if (id) {
      const { data: stara } = await sb
        .from("sales_orders")
        .select("status")
        .eq("id", id)
        .eq("company_id", data.company_id)
        .maybeSingle();
      if (!stara) throw new Error("Objednávka sa nenašla.");
      // Vybavenú ani zrušenú objednávku už meniť nedáva zmysel — faktúry z nej
      // sú vystavené a zmena položiek by rozbila prepočet vybavenia.
      if (stara.status === "completed" || stara.status === "cancelled") {
        throw new Error("Vybavenú ani zrušenú objednávku už meniť nemožno.");
      }
      const { data: povodne, error: ep } = await sb
        .from("sales_order_items")
        // `*` — delivered_quantity pribudne až migráciou dodacích listov.
        .select("*")
        .eq("sales_order_id", id);
      if (ep) throw new Error(ep.message);
      // Položku, z ktorej už odišiel tovar (dodací list), tiež nemožno odstrániť.
      plan = planPoloziek(
        (povodne ?? []).map((p: any) => ({
          id: p.id,
          name: p.name,
          product_id: p.product_id,
          invoiced_quantity: Math.max(Number(p.invoiced_quantity) || 0, Number(p.delivered_quantity) || 0),
        })),
        polozky,
      );
      if (plan.vyfakturovaneOdstranene.length) {
        throw new Error(
          `Položku „${plan.vyfakturovaneOdstranene.join("“, „")}“ už obsahuje faktúra alebo dodací list, odstrániť sa nedá. Znížte jej množstvo alebo objednávku zrušte.`,
        );
      }
      // Na položku môže ukazovať aj STORNOVANÝ dodací list (delivered_quantity
      // je potom 0, ale cudzí kľúč delivery_note_items je ON DELETE RESTRICT).
      // Overiť ešte pred zápisom hlavičky, aby sa neuložilo polovičato.
      if (plan.zmazat.length) {
        const { data: odkazy, error: ed } = await (sb as any)
          .from("delivery_note_items")
          .select("sales_order_item_id")
          .in("sales_order_item_id", plan.zmazat);
        // Pred migráciou dodacích listov tabuľka neexistuje — vtedy niet čo strážiť.
        if (ed && !tabulkaChyba(ed)) throw new Error(ed.message);
        const sDodacim = polozkySDodacimListom(plan.zmazat, odkazy ?? [], povodne ?? []);
        if (sDodacim.length) {
          throw new Error(
            `Položka „${sDodacim.join("“, „")}“ má dodací list — nedá sa odstrániť. Znížte jej množstvo alebo objednávku zrušte.`,
          );
        }
      }
      const { error } = await sb
        .from("sales_orders")
        .update(hlavicka)
        .eq("id", id)
        .eq("company_id", data.company_id);
      if (error) throw new Error(error.message);
    } else {
      if (!hlavicka.currency) {
        const { data: firma } = await sb
          .from("companies")
          .select("country")
          .eq("id", data.company_id)
          .maybeSingle();
        hlavicka.currency = domacaMena(firma?.country);
      }
      const cislo = await dalsieCislo(
        sb,
        data.company_id,
        Number(data.order_date.slice(0, 4)) || new Date().getFullYear(),
        data.number_series_id,
      );
      hlavicka.order_number = cislo.cislo;
      hlavicka.number_series_id = cislo.seriesId;
      hlavicka.created_by = context.userId;
      const { data: row, error } = await sb
        .from("sales_orders")
        .insert(hlavicka)
        .select("id")
        .single();
      if (error) {
        if (error.code === "23505")
          throw new Error("Objednávka s týmto číslom už existuje, skúste uložiť znova.");
        throw new Error(error.message);
      }
      id = row.id;
    }

    const riadok = (p: (typeof polozky)[number], position: number) => ({
      product_id: p.product_id ?? null,
      stock_item_id: p.stock_item_id ?? null,
      position,
      name: p.name,
      description: p.description ?? null,
      quantity: p.quantity,
      unit: p.unit,
      unit_price: p.unit_price,
      vat_rate: p.vat_rate,
    });

    if (plan.zmazat.length) {
      const { error } = await sb
        .from("sales_order_items")
        .delete()
        .eq("sales_order_id", id!)
        .in("id", plan.zmazat);
      if (error) throw new Error(error.message);
    }
    // Vyfakturované množstvo sa tu nezapisuje — počíta ho databáza z faktúr.
    for (const p of plan.upravit) {
      const { error } = await sb
        .from("sales_order_items")
        .update(riadok(p, p.position))
        .eq("id", p.id)
        .eq("sales_order_id", id!);
      if (error) throw new Error(error.message);
    }
    if (plan.pridat.length) {
      const { error } = await sb
        .from("sales_order_items")
        .insert(plan.pridat.map((p) => ({ sales_order_id: id!, ...riadok(p, p.position) })));
      if (error) throw new Error(error.message);
    }

    // Zmena množstva mení zostatok, stav aj rezerváciu.
    await prepocitajVybavenie(sb, id!);

    return { id: id! };
  });

export const setSalesOrderStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) =>
    CompanyScoped.extend({
      id: z.string().uuid(),
      status: z.enum(["draft", "confirmed", "cancelled"]),
    }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const sb = context.supabase;
    const zapis: any = { status: data.status };
    if (data.status === "confirmed") zapis.confirmed_at = new Date().toISOString();
    const { error } = await sb
      .from("sales_orders")
      .update(zapis)
      .eq("id", data.id)
      .eq("company_id", data.company_id);
    if (error) throw new Error(error.message);

    // Rezervácie zosúladí spúšťač `sales_orders_rezervacie` v tej istej
    // transakcii ako zmenu stavu — keď rezervácia zlyhá, stav sa nezmení.
    // Potvrdená objednávka s `reserve_stock` drží tovar (objednané −
    // vyfakturované) na predvolenom sklade firmy; zrušená ani koncept nič.
    // Prepočet ešte opraví stav podľa faktúr (opätovne potvrdená čiastočne
    // vyfakturovaná objednávka nesmie ostať „Potvrdená“).
    await prepocitajVybavenie(sb, data.id);
    return { ok: true };
  });

export const deleteSalesOrder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => CompanyScoped.extend({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: o } = await context.supabase
      .from("sales_orders")
      .select("status")
      .eq("id", data.id)
      .eq("company_id", data.company_id)
      .maybeSingle();
    if (!o) throw new Error("Objednávka sa nenašla.");
    // Potvrdená objednávka je záväzok voči odberateľovi — tá sa ruší, nie maže.
    if (o.status !== "draft" && o.status !== "cancelled") {
      throw new Error(
        "Zmazať sa dá rozpracovaná alebo zrušená objednávka. Potvrdenú najprv zrušte.",
      );
    }
    // Zrušiť sa dá aj čiastočne vyfakturovaná objednávka. Taká sa mazať nesmie —
    // faktúra sa na ňu odvoláva a po zmazaní by odkaz viedol do prázdna.
    const { count: faktury } = await context.supabase
      // aj-zmazane: faktúra v koši sa dá obnoviť a odkazuje na objednávku
      .from("invoices")
      .select("id", { count: "exact", head: true })
      .eq("sales_order_id", data.id);
    if (faktury) {
      throw new Error(`Z objednávky už bola vystavená faktúra (${faktury}), zmazať sa preto nedá.`);
    }
    // Ani objednávka s dodacím listom (aj stornovaným) — doklad s číslom na ňu odkazuje.
    const { count: dodacie } = await (context.supabase as any)
      .from("delivery_notes")
      .select("id", { count: "exact", head: true })
      .eq("sales_order_id", data.id);
    if (dodacie) {
      throw new Error(`K objednávke existuje dodací list (${dodacie}), zmazať sa preto nedá.`);
    }
    const { error } = await context.supabase
      .from("sales_orders")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", data.id)
      .eq("company_id", data.company_id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/** Podklady na faktúru — len to, čo ešte zostáva vybaviť. */
export const getSalesOrderForInvoice = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => CompanyScoped.extend({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const o = await nacitajObjednavku(context.supabase, data.company_id, data.id);
    // Staršie objednávky kartu uloženú nemajú — doplní sa podľa produktu.
    const polozky = await doplnSkladoveKarty(
      context.supabase,
      data.company_id,
      polozkyNaFakturu(
        [...(o.sales_order_items ?? [])].sort(
          (a: any, b: any) => (a.position ?? 0) - (b.position ?? 0),
        ),
      ),
    );
    return {
      order_number: o.order_number,
      customer_id: o.customer_id,
      customer_order_number: o.customer_order_number,
      job_id: o.job_id,
      currency: o.currency,
      note: o.note,
      /** Celé položky (aj vyfakturované) — zálohová faktúra sa počíta zo zostatku. */
      vsetky_polozky: (o.sales_order_items ?? []).map((p: any) => ({
        quantity: cislo(p.quantity),
        invoiced_quantity: cislo(p.invoiced_quantity),
        unit_price: cislo(p.unit_price),
        vat_rate: cislo(p.vat_rate),
      })),
      polozky: polozky.map((p: any) => ({
        sales_order_item_id: p.id as string,
        product_id: p.product_id,
        stock_item_id: p.stock_item_id,
        name: p.name,
        description: p.description,
        quantity: p.quantity,
        unit: p.unit,
        unit_price: cislo(p.unit_price),
        vat_rate: cislo(p.vat_rate),
      })),
    };
  });

/**
 * Pripojí faktúru k objednávke a nechá databázu prepočítať vybavenie. Volá sa
 * až po tom, čo faktúra naozaj vznikla. Vybavenie posúva len ostrá faktúra
 * (`regular`) — zálohová, dobropis ani daňový doklad k platbe nie; riadky sa
 * párujú podľa `sales_order_item_id`, záložne podľa produktu a názvu. Zmazanie
 * alebo storno faktúry vybavenie vráti (spúšťač na faktúrach).
 */
export const markSalesOrderInvoiced = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) =>
    CompanyScoped.extend({
      id: z.string().uuid(),
      invoice_id: z.string().uuid(),
    }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const sb = context.supabase;
    await nacitajObjednavku(sb, data.company_id, data.id);

    const { data: f, error } = await sb
      .from("invoices")
      .update({ sales_order_id: data.id })
      .eq("id", data.invoice_id)
      .eq("company_id", data.company_id)
      .select("id")
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!f) throw new Error("Faktúra sa nenašla.");

    const stav = await prepocitajVybavenie(sb, data.id);
    return { status: stav };
  });

/** Objednávka z prijatej ponuky — zachová položky aj ceny, ktoré odberateľ videl. */
export const createSalesOrderFromQuote = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => CompanyScoped.extend({ quote_id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const sb = context.supabase;
    const { data: q } = await sb
      .from("quotes")
      .select("*, quote_items(*)")
      .eq("id", data.quote_id)
      .eq("company_id", data.company_id)
      .is("deleted_at", null)
      .maybeSingle();
    if (!q) throw new Error("Ponuka sa nenašla.");

    // Zľava riadku aj zľava na celú ponuku sa premietnu do ceny (D-05).
    const polozky = await doplnSkladoveKarty(
      sb,
      data.company_id,
      polozkyZPonuky(
        [...(q.quote_items ?? [])].sort((a: any, b: any) => (a.position ?? 0) - (b.position ?? 0)),
        q.discount_total,
      ),
    );
    if (!polozky.length) throw new Error("Ponuka nemá žiadne položky.");

    const dnes = new Date();
    const datum = `${dnes.getFullYear()}-${String(dnes.getMonth() + 1).padStart(2, "0")}-${String(dnes.getDate()).padStart(2, "0")}`;

    const sucty = suctyObjednavky(polozky);
    const { data: row, error } = await sb
      .from("sales_orders")
      .insert({
        company_id: data.company_id,
        order_number: (await dalsieCislo(sb, data.company_id, dnes.getFullYear())).cislo,
        customer_id: q.customer_id,
        customer_name: q.customer_name,
        customer_ico: q.customer_ico,
        customer_email: q.customer_email,
        order_date: datum,
        currency: q.currency,
        job_id: q.job_id,
        quote_id: q.id,
        reserve_stock: q.reserve_stock,
        note: q.notes,
        subtotal: sucty.subtotal,
        vat_total: sucty.vat_total,
        total: sucty.total,
        created_by: context.userId,
      })
      .select("id")
      .single();
    if (error) throw new Error(error.message);

    const { error: e2 } = await sb.from("sales_order_items").insert(
      polozky.map((p: any, i: number) => ({
        sales_order_id: row.id,
        product_id: p.product_id ?? null,
        // Bez karty by faktúra z objednávky tovar zo skladu nevydala.
        stock_item_id: p.stock_item_id ?? null,
        position: i,
        name: p.name,
        description: p.description ?? null,
        quantity: cislo(p.quantity),
        unit: p.unit ?? "ks",
        unit_price: p.unit_price,
        vat_rate: cislo(p.vat_rate),
      })),
    );
    if (e2) throw new Error(e2.message);

    // Nová objednávka je koncept — rezervuje sa až potvrdením.
    return { id: row.id };
  });
