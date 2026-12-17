import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { stavPodlaPrijatia, type StavObjednavky } from "./objednavky-dodavatel";
import {
  fakturovanePodlaPolozky,
  koeficientZlavyDokladu,
  planNaskladnenia,
  polozkyPrijatejZObjednavky,
  rozdielneCeny,
  sumyPrijatejZPoloziek,
  type FakturaSPolozkami,
} from "./prijata-z-objednavky";

/*
  Objednávka u dodávateľa → prijatá faktúra → sklad.
  Logika a jej odôvodnenie je v `prijata-z-objednavky.ts`.

  Všetko ide cez klienta viazaného na prihláseného (RLS) — členstvo vo firme
  a práva vlastnej roly si vynúti databáza, `supabaseAdmin` tu netreba.
*/

const CompanyScoped = z.object({ company_id: z.string().uuid() });

/** Stĺpec `purchase_invoices.purchase_order_id` ešte nemusí existovať (migrácia). */
function chybaChybajucehoStlpca(e: any): boolean {
  const s = `${e?.code ?? ""} ${e?.message ?? ""}`;
  return /PGRST204|42703/.test(s) && /purchase_order_id/.test(s);
}

/** Prijaté faktúry firmy, ktoré majú položky z danej objednávky. */
async function fakturyObjednavky(
  supabase: any,
  companyId: string,
  objednavkaId: string,
): Promise<(FakturaSPolozkami & Record<string, any>)[]> {
  const { data, error } = await supabase
    .from("purchase_invoices")
    .select(
      "id, invoice_number, issue_date, status, deleted_at, items, amount_total, currency, naskladnene_at",
    )
    .eq("company_id", companyId)
    .is("deleted_at", null)
    // jsonb obsahuje prvok s touto objednávkou. Pole v `.contains()` by
    // supabase-js poslal ako pole Postgresu ({…}), nie JSON — preto `cs` ručne.
    .filter("items", "cs", JSON.stringify([{ purchase_order_id: objednavkaId }]))
    .order("created_at", { ascending: true })
    .limit(500);
  if (error) throw new Error(error.message);
  return data ?? [];
}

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
  return { order, items: (items ?? []) as any[] };
}

/** Prijaté faktúry z objednávky — pre detail objednávky. */
export const listPrijateZObjednavky = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => CompanyScoped.extend({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { order, items } = await nacitajObjednavku(context.supabase, data.company_id, data.id);
    const faktury = await fakturyObjednavky(context.supabase, data.company_id, order.id);
    const fakturovane = fakturovanePodlaPolozky(faktury, { ajKoncepty: true });
    const zvysok = polozkyPrijatejZObjednavky(
      order.id,
      items.map((it) => ({
        ...it,
        quantity: Number(it.quantity ?? 0),
        received_quantity: Number(it.received_quantity ?? 0),
        unit_price: Number(it.unit_price ?? 0),
        vat_rate: Number(it.vat_rate ?? 0),
      })),
      fakturovane,
    );
    return {
      faktury: faktury.map((f) => ({
        id: f.id,
        invoice_number: f.invoice_number,
        issue_date: f.issue_date,
        status: f.status,
        amount_total: Number(f.amount_total ?? 0),
        currency: f.currency,
        naskladnene_at: f.naskladnene_at,
      })),
      /** Množstvo vyfakturované po položkách objednávky (aj koncepty). */
      fakturovane: Object.fromEntries(fakturovane),
      /** Či ostáva niečo, čo sa dá vyfakturovať. */
      zostavaFakturovat: zvysok.length > 0,
    };
  });

/**
 * Prijatá faktúra z objednávky — uloží sa ako **koncept** s dodávateľom,
 * položkami (čo ešte nie je vyfakturované), sumami a rozpisom DPH. Číslo
 * faktúry, dátumy a VS doplní človek v úprave; koncept nejde do DPH ani do
 * exportov. Keď koncept z tejto objednávky už existuje, vráti sa ten.
 */
export const vytvorPrijatuZObjednavky = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => CompanyScoped.extend({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { userId } = context;
    // Riadok sa skladá dynamicky (stĺpec z migrácie nemusí byť v typoch).
    const supabase = context.supabase as any;
    const { order, items } = await nacitajObjednavku(supabase, data.company_id, data.id);
    if (order.status === "draft" || order.status === "cancelled") {
      throw new Error("Prijatú faktúru možno vytvoriť len z odoslanej objednávky.");
    }

    const faktury = await fakturyObjednavky(supabase, data.company_id, order.id);
    const koncept = faktury.find((f) => f.status === "draft" && !f.deleted_at);
    if (koncept) return { id: koncept.id as string, existujuci: true };

    const polozky = polozkyPrijatejZObjednavky(
      order.id,
      items.map((it) => ({
        ...it,
        quantity: Number(it.quantity ?? 0),
        received_quantity: Number(it.received_quantity ?? 0),
        unit_price: Number(it.unit_price ?? 0),
        vat_rate: Number(it.vat_rate ?? 0),
      })),
      fakturovanePodlaPolozky(faktury, { ajKoncepty: true }),
    );
    if (polozky.length === 0) {
      throw new Error("Všetko z objednávky už je na prijatých faktúrach.");
    }
    const sumy = sumyPrijatejZPoloziek(polozky);

    // Dodávateľ z adresára — údaje sa odpíšu na doklad ako pri ručnom zadaní.
    let dodavatel: any = null;
    if (order.supplier_id) {
      const { data: s } = await supabase
        .from("customers")
        .select("id, name, ico, dic, ic_dph, iban, street, city, zip, country, email")
        .eq("id", order.supplier_id)
        .eq("company_id", data.company_id)
        .maybeSingle();
      dodavatel = s ?? null;
    }

    const { dnesBratislava } = await import("./datum-vystavenia");
    const dnes = dnesBratislava();
    const splatnost = new Date(`${dnes}T00:00:00Z`);
    splatnost.setUTCDate(splatnost.getUTCDate() + 14);

    const riadok: Record<string, unknown> = {
      company_id: data.company_id,
      created_by: userId,
      source: "rucne",
      type: "regular",
      status: "draft",
      invoice_number: "",
      issue_date: dnes,
      received_date: dnes,
      due_date: splatnost.toISOString().slice(0, 10),
      supplier_name: dodavatel?.name ?? order.supplier_name ?? "",
      supplier_ico: dodavatel?.ico ?? null,
      supplier_dic: dodavatel?.dic ?? null,
      supplier_ic_dph: dodavatel?.ic_dph ?? null,
      supplier_iban: dodavatel?.iban ? String(dodavatel.iban).replace(/\s+/g, "").toUpperCase() : null,
      supplier_street: dodavatel?.street ?? null,
      supplier_city: dodavatel?.city ?? null,
      supplier_zip: dodavatel?.zip ?? null,
      supplier_country: dodavatel?.country ?? null,
      supplier_email: dodavatel?.email ?? null,
      customer_id: dodavatel?.id ?? null,
      currency: order.currency || "EUR",
      order_number: order.order_number,
      items: polozky,
      amount_without_vat: sumy.amount_without_vat,
      vat_amount: sumy.vat_amount,
      amount_total: sumy.amount_total,
      vat_breakdown: sumy.vat_breakdown,
      note: `Z objednávky ${order.order_number}`,
      // Zákazka z objednávky sa zámerne neprenáša: tovar na sklad nie je
      // náklad zákazky, ten vznikne až výdajom (rovnako ako pri príjme).
      purchase_order_id: order.id,
    };

    let { data: nova, error } = await supabase
      .from("purchase_invoices")
      .insert(riadok)
      .select("id")
      .single();
    if (error && chybaChybajucehoStlpca(error)) {
      // Migrácia ešte nie je v databáze — väzba ostáva na položkách.
      delete riadok.purchase_order_id;
      ({ data: nova, error } = await supabase
        .from("purchase_invoices")
        .insert(riadok)
        .select("id")
        .single());
    }
    if (error || !nova) throw new Error(error?.message ?? "Faktúru sa nepodarilo vytvoriť.");
    return { id: nova.id as string, existujuci: false };
  });

const FakturaVstup = CompanyScoped.extend({ id: z.string().uuid() });

/** Všetko, čo treba na plán aj na samotné naskladnenie. */
async function pripravNaskladnenie(supabase: any, companyId: string, id: string) {
  const { data: f } = await supabase
    .from("purchase_invoices")
    .select(
      "id, company_id, invoice_number, supplier_name, items, status, type, deleted_at, samofakturacia, opravuje_cislo, currency, exchange_rate, exchange_rate_source, delivery_date, issue_date, discount_total, odpocet, naskladnene_at",
    )
    .eq("id", id)
    .eq("company_id", companyId)
    .maybeSingle();
  if (!f) throw new Error("Prijatá faktúra nenájdená.");

  const polozky: any[] = Array.isArray(f.items) ? f.items : [];
  const poItemIds = [
    ...new Set(polozky.map((p) => p?.purchase_order_item_id).filter(Boolean)),
  ] as string[];

  // Položky objednávok — len objednávky tej istej firmy.
  const poItems = new Map<string, any>();
  const objednavky = new Map<string, any>();
  if (poItemIds.length) {
    const { data: its } = await supabase
      .from("purchase_order_items")
      .select("id, purchase_order_id, quantity, received_quantity, unit_price, name")
      .in("id", poItemIds);
    const poIds = [...new Set((its ?? []).map((i: any) => i.purchase_order_id))];
    if (poIds.length) {
      const { data: pos } = await supabase
        .from("purchase_orders")
        .select("id, order_number, status, currency, warehouse_id, received_at")
        .eq("company_id", companyId)
        .in("id", poIds);
      (pos ?? []).forEach((o: any) => objednavky.set(o.id, o));
    }
    (its ?? []).forEach((i: any) => {
      if (objednavky.has(i.purchase_order_id)) poItems.set(i.id, i);
    });
  }

  // Čo z tých istých položiek vyúčtovali iné platné faktúry.
  const ine: FakturaSPolozkami[] = [];
  for (const poId of objednavky.keys()) {
    ine.push(...(await fakturyObjednavky(supabase, companyId, poId)));
  }
  const unikatne = [...new Map(ine.map((x) => [x.id, x] as const)).values()];

  const { data: firma } = await supabase
    .from("companies")
    .select("country")
    .eq("id", companyId)
    .maybeSingle();
  const country = (firma?.country as string | null) ?? null;

  const { trebaPrepocetSkladu, normalizujMenu } = await import("./sklad-mena");
  const cudzia = trebaPrepocetSkladu(f.currency, country);

  const plan = planNaskladnenia({
    items: polozky,
    prijatePodlaPolozky: new Map(
      [...poItems.values()].map((i) => [i.id, Number(i.received_quantity ?? 0)] as const),
    ),
    cenaObjednavky: new Map(
      [...poItems.values()].map((i) => [i.id, Number(i.unit_price ?? 0)] as const),
    ),
    fakturovaneInymi: fakturovanePodlaPolozky(unikatne, { vynechatId: f.id }),
    koeficientZlavy: koeficientZlavyDokladu(polozky, f.discount_total),
    // Bez nároku na odpočet je DPH súčasťou obstarávacej ceny.
    sDph: f.odpocet === false,
  });

  // Rozdiel ceny len pri rovnakej mene faktúry a objednávky.
  const menaFaktury = normalizujMenu(f.currency);
  const rovnakaMena = plan.every((r) => {
    const o = r.purchase_order_id ? objednavky.get(r.purchase_order_id) : null;
    return !o || normalizujMenu(o.currency) === menaFaktury;
  });

  let prekazka: string | null = null;
  if (f.deleted_at) prekazka = "Faktúra je v koši.";
  else if (f.samofakturacia) prekazka = "Samofaktúra sa naskladňuje v svojom paneli.";
  else if (f.type !== "regular") prekazka = "Zálohová faktúra tovar nenaskladňuje — až vyúčtovacia.";
  else if (f.opravuje_cislo) prekazka = "Dobropis tovar nenaskladňuje.";
  else if (f.status === "draft")
    prekazka = "Faktúra je koncept — najprv doplňte číslo a dátumy a uložte ju ako prijatú.";
  else if (f.status === "cancelled") prekazka = "Faktúra je zrušená.";
  else if (cudzia && !(Number(f.exchange_rate) > 0))
    prekazka = "Faktúra v cudzej mene nemá kurz — otvorte ju v úprave a uložte, kurz sa doplní.";

  return {
    faktura: f,
    plan,
    objednavky,
    poItems,
    country,
    cudzia,
    rozdielneCeny: rozdielneCeny(plan, rovnakaMena),
    prekazka,
  };
}

/** Náhľad naskladnenia: čo faktúra naskladní a čo už prišlo príjemkou. */
export const planNaskladneniaPrijatej = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => FakturaVstup.parse(d))
  .handler(async ({ data, context }) => {
    const p = await pripravNaskladnenie(context.supabase, data.company_id, data.id);
    const predvolenySklad =
      [...p.objednavky.values()].map((o) => o.warehouse_id).find(Boolean) ?? null;
    return {
      naskladnene_at: p.faktura.naskladnene_at as string | null,
      plan: p.plan,
      prekazka: p.prekazka,
      cudzia: p.cudzia,
      currency: p.faktura.currency as string | null,
      rozdielneCeny: p.rozdielneCeny.map((r) => ({
        name: r.name,
        cena: r.cena,
        cena_objednavky: r.cena_objednavky,
      })),
      objednavky: [...p.objednavky.values()].map((o) => ({
        id: o.id,
        order_number: o.order_number,
      })),
      predvolenySklad,
    };
  });

/**
 * Naskladnenie prijatej faktúry. Najprv si faktúru „zaberie“ (`naskladnene_at`
 * len ak je prázdne) — dvojklik ani dve okná nenaskladnia dvakrát. Pohyby sa
 * vkladajú jedným príkazom (všetky alebo žiadny); keď zlyhajú, faktúra sa
 * vráti do stavu pred naskladnením.
 */
export const naskladnitPrijatu = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => FakturaVstup.extend({ warehouse_id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { userId } = context;
    const supabase = context.supabase as any;
    const p = await pripravNaskladnenie(supabase, data.company_id, data.id);
    const f = p.faktura;
    if (f.naskladnene_at) throw new Error("Tovar z tejto faktúry už je na sklade.");
    if (p.prekazka) throw new Error(p.prekazka);
    if (p.plan.length === 0) throw new Error("Faktúra nemá položky so skladovou kartou.");

    const { data: wh } = await supabase
      .from("warehouses")
      .select("id")
      .eq("id", data.warehouse_id)
      .eq("company_id", data.company_id)
      .maybeSingle();
    if (!wh) throw new Error("Zvolený sklad nepatrí tejto firme.");

    // Ceny v mene firmy kurzom faktúry — všetko spočítané skôr, než sa niečo zapíše.
    const { pohybPrijmuVMene, normalizujMenu } = await import("./sklad-mena");
    const { denKurzu, krajinaKurzu } = await import("./kurzy");
    const kurz = p.cudzia
      ? {
          kurz: Number(f.exchange_rate),
          den: denKurzu(
            String(f.delivery_date || f.issue_date),
            krajinaKurzu(p.country),
          ),
          zdroj: String(f.exchange_rate_source || (krajinaKurzu(p.country) === "CZ" ? "cnb" : "ecb")),
        }
      : null;
    const cislo = f.invoice_number || "bez čísla";
    const pohyby = p.plan
      .filter((r) => r.naskladnit > 0)
      .map((r) => {
        const ceny = pohybPrijmuVMene({
          cena: r.cena,
          mnozstvo: r.naskladnit,
          menaDokladu: normalizujMenu(f.currency),
          country: p.country,
          kurz,
          zdroj: "prijem",
        });
        return {
          ...ceny.cudzia,
          company_id: data.company_id,
          warehouse_id: data.warehouse_id,
          stock_item_id: r.stock_item_id,
          type: "prijem",
          quantity: r.naskladnit,
          unit_price: ceny.unit_price,
          total_value: ceny.total_value,
          reference_type: "purchase_invoice",
          reference_id: f.id,
          reference_item_id: r.purchase_order_item_id,
          source_document_type: "purchase_invoice",
          source_document_id: f.id,
          // Bez zákazky — naskladnenie nie je náklad (vznikne až výdajom).
          note: `Prijatá faktúra ${cislo}${f.supplier_name ? ` — ${f.supplier_name}` : ""}`,
          created_by: userId,
        };
      });

    // Zabrať faktúru — len ak ešte nikto nenaskladnil.
    const { data: zabrata, error: zErr } = await supabase
      .from("purchase_invoices")
      .update({ naskladnene_at: new Date().toISOString() })
      .eq("id", f.id)
      .eq("company_id", data.company_id)
      .is("naskladnene_at", null)
      .select("id");
    if (zErr) throw new Error(zErr.message);
    if (!zabrata?.length) throw new Error("Tovar z tejto faktúry už je na sklade.");

    if (pohyby.length) {
      const { error: mErr } = await supabase.from("stock_movements").insert(pohyby);
      if (mErr) {
        await supabase
          .from("purchase_invoices")
          .update({ naskladnene_at: null })
          .eq("id", f.id)
          .eq("company_id", data.company_id);
        throw new Error(`Naskladnenie zlyhalo: ${mErr.message}`);
      }
    }

    // Čo faktúra naskladnila z objednávky, je na objednávke prijaté — neskoršia
    // príjemka to druhýkrát neprijme a nepočíta sa to ako tovar na ceste.
    const pripisat = new Map<string, number>();
    for (const r of p.plan) {
      if (!r.purchase_order_item_id || r.naskladnit <= 0) continue;
      if (!p.poItems.has(r.purchase_order_item_id)) continue;
      pripisat.set(
        r.purchase_order_item_id,
        (pripisat.get(r.purchase_order_item_id) ?? 0) + r.naskladnit,
      );
    }
    const dotknute = new Set<string>();
    const chybyObjednavky: string[] = [];
    for (const [itemId, mnozstvo] of pripisat) {
      const it = p.poItems.get(itemId);
      const nove = Math.round((Number(it.received_quantity ?? 0) + mnozstvo) * 10_000) / 10_000;
      const { error } = await supabase
        .from("purchase_order_items")
        .update({ received_quantity: nove })
        .eq("id", itemId);
      if (error) chybyObjednavky.push(`${it.name}: ${error.message}`);
      else {
        it.received_quantity = nove;
        dotknute.add(it.purchase_order_id);
      }
    }
    for (const poId of dotknute) {
      const o = p.objednavky.get(poId);
      const { data: vsetky } = await supabase
        .from("purchase_order_items")
        .select("quantity, received_quantity")
        .eq("purchase_order_id", poId);
      const stav = stavPodlaPrijatia(
        (vsetky ?? []).map((x: any) => ({
          quantity: Number(x.quantity ?? 0),
          received_quantity: Number(x.received_quantity ?? 0),
        })),
        o.status as StavObjednavky,
      );
      if (stav !== o.status) {
        await supabase
          .from("purchase_orders")
          .update({
            status: stav,
            received_at: stav === "received" ? new Date().toISOString() : o.received_at,
          })
          .eq("id", poId)
          .eq("company_id", data.company_id);
      }
    }

    return {
      ok: true,
      pohybov: pohyby.length,
      pokryte: p.plan.filter((r) => r.pokryte_prijemkou > 0).length,
      chybyObjednavky,
    };
  });
