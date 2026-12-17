import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { nacitajNaCeste } from "./sklad-na-ceste";
import { riadkyPreIds } from "./strankovanie";
import {
  navrhDoobjednaniaZObjednavky,
  type KartaNaDoobjednanie,
} from "./doobjednanie-z-objednavky";

/**
 * Návrh objednávok u dodávateľov na tovar, ktorý chýba na prijatú
 * objednávku od odberateľa — rozdelený podľa dodávateľa skladovej karty.
 * Len číta (RLS); objednávku založí až človek vo formulári.
 */
export const navrhDoobjednaniaZPrijatej = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) =>
    z.object({ company_id: z.string().uuid(), sales_order_id: z.string().uuid() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const sb = context.supabase as any;
    const { data: order } = await sb
      .from("sales_orders")
      .select("id, order_number, status, deleted_at")
      .eq("id", data.sales_order_id)
      .eq("company_id", data.company_id)
      .maybeSingle();
    if (!order || order.deleted_at) throw new Error("Objednávka nenájdená.");

    const { data: polozky } = await sb
      .from("sales_order_items")
      .select("stock_item_id, product_id, quantity, invoiced_quantity")
      .eq("sales_order_id", order.id);

    // Položka bez väzby na kartu: karta podľa produktu (ako rezervácie).
    const produkty = [
      ...new Set(
        (polozky ?? []).filter((p: any) => !p.stock_item_id && p.product_id).map((p: any) => p.product_id),
      ),
    ] as string[];
    const kartaProduktu = new Map<string, string>();
    if (produkty.length) {
      const k = await riadkyPreIds<any>(produkty, (kus, od, po) =>
        sb
          .from("stock_items")
          .select("id, product_id")
          .eq("company_id", data.company_id)
          .is("archived_at", null)
          .in("product_id", kus)
          .order("id")
          .range(od, po),
      );
      k.forEach((r: any) => kartaProduktu.has(r.product_id) || kartaProduktu.set(r.product_id, r.id));
    }
    const riadky: { stock_item_id: string | null; quantity: number; invoiced_quantity: number }[] = (
      polozky ?? []
    ).map((p: any) => ({
      stock_item_id: (p.stock_item_id ??
        (p.product_id ? kartaProduktu.get(p.product_id) : null) ??
        null) as string | null,
      quantity: Number(p.quantity ?? 0),
      invoiced_quantity: Number(p.invoiced_quantity ?? 0),
    }));
    const kartyIds = [...new Set(riadky.map((r) => r.stock_item_id).filter(Boolean))] as string[];
    if (!kartyIds.length) return { order_number: order.order_number, skupiny: [] };

    const [karty, urovne, rezervacie, naCeste] = await Promise.all([
      riadkyPreIds<any>(kartyIds, (kus, od, po) =>
        sb
          .from("stock_items")
          .select("id, sku, unit, purchase_price, vat_rate, supplier_id, track_stock, products(name)")
          .eq("company_id", data.company_id)
          .in("id", kus)
          .order("id")
          .range(od, po),
      ),
      riadkyPreIds<any>(kartyIds, (kus, od, po) =>
        sb
          .from("stock_levels")
          .select("id, stock_item_id, quantity, reserved_quantity")
          .eq("company_id", data.company_id)
          .in("stock_item_id", kus)
          .order("id")
          .range(od, po),
      ),
      riadkyPreIds<any>(kartyIds, (kus, od, po) =>
        sb
          .from("stock_reservations")
          .select("id, stock_item_id, quantity, source_document_type, source_document_id")
          .eq("company_id", data.company_id)
          .eq("status", "active")
          .in("stock_item_id", kus)
          .order("id")
          .range(od, po),
      ),
      nacitajNaCeste(sb, data.company_id),
    ]);

    const dodavatelia = [...new Set(karty.map((k) => k.supplier_id).filter(Boolean))] as string[];
    const menaDodavatela = new Map<string, string>();
    if (dodavatelia.length) {
      const { data: d } = await sb
        .from("customers")
        .select("id, name")
        .eq("company_id", data.company_id)
        .in("id", dodavatelia);
      (d ?? []).forEach((c: any) => menaDodavatela.set(c.id, c.name));
    }

    const sucet = (m: Map<string, number>, k: string, v: unknown) =>
      m.set(k, (m.get(k) ?? 0) + (Number(v) || 0));
    const stav = new Map<string, number>();
    const rezervovaneStav = new Map<string, number>();
    urovne.forEach((l) => {
      sucet(stav, l.stock_item_id, l.quantity);
      sucet(rezervovaneStav, l.stock_item_id, l.reserved_quantity);
    });
    const rezervovane = new Map<string, number>();
    const vlastne = new Map<string, number>();
    rezervacie.forEach((r) => {
      sucet(rezervovane, r.stock_item_id, r.quantity);
      if (r.source_document_type === "sales_order" && r.source_document_id === order.id)
        sucet(vlastne, r.stock_item_id, r.quantity);
    });

    const vstup: KartaNaDoobjednanie[] = karty
      // Karta bez sledovania stavu (služba) sa neobjednáva podľa skladu.
      .filter((k) => k.track_stock !== false)
      .map((k) => ({
        stock_item_id: k.id,
        nazov: k.products?.name ?? k.sku ?? "—",
        sku: k.sku ?? null,
        unit: k.unit ?? null,
        supplier_id: k.supplier_id ?? null,
        supplier_name: k.supplier_id ? (menaDodavatela.get(k.supplier_id) ?? null) : null,
        purchase_price: Number(k.purchase_price ?? 0),
        vat_rate: Number(k.vat_rate ?? 0),
        on_hand: stav.get(k.id) ?? 0,
        /*
          Rezervované: súčet aktívnych rezervácií aj stĺpec skladu — berie sa
          vyššie číslo, aby návrh radšej objednal, než nechal objednávku bez tovaru.
        */
        reserved_total: Math.max(rezervovane.get(k.id) ?? 0, rezervovaneStav.get(k.id) ?? 0),
        reserved_own: vlastne.get(k.id) ?? 0,
        incoming: naCeste.get(k.id) ?? 0,
      }));

    return {
      order_number: order.order_number as string,
      skupiny: navrhDoobjednaniaZObjednavky(riadky, vstup),
    };
  });
