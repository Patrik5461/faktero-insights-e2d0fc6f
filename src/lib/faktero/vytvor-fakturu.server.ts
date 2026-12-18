/*
  Vystavenie faktúry z dát externého systému — verejné API (WooCommerce
  doplnok) aj napojenie na Shoptet. Jedna cesta, aby sa číslovanie, sadzby,
  presné sumy z obchodu a odberateľ správali všade rovnako.
*/
import { jeJazykDokladu } from "./faktura-jazyk";
import { normalizePaymentMethod } from "./payment-method";
import { vsNaUlozenie } from "@/lib/faktero/variabilny-symbol";

import { dnesBratislava, posunDni } from "@/lib/faktero/datum-vystavenia";
import { normalizujDatumDph, predvolenyDatumDph } from "./datum-dph";
type Klient = any;

export type PolozkaFaktury = {
  name: string;
  description?: string | null;
  quantity: number;
  unit?: string;
  unit_price: number;
  vat_rate?: number;
  subtotal?: number;
  vat_amount?: number;
  /** Zľava riadku v % (jednotková cena ostáva pôvodná). */
  discount_percent?: number;
  /** Prenesenie daňovej povinnosti len pri tejto položke. */
  prenesenie?: boolean;
};

export type VstupFaktury = {
  customer_id?: string | null;
  customer?: {
    name: string;
    ico?: string | null;
    dic?: string | null;
    ic_dph?: string | null;
    street?: string | null;
    city?: string | null;
    zip?: string | null;
    country?: string | null;
    email?: string | null;
  };
  external_id?: string | null;
  issue_date?: string;
  delivery_date?: string | null;
  /** Dátum daňovej povinnosti; bez neho `predvolenyDatumDph` (DUZP, bez neho vystavenie). */
  datum_dph?: string | null;
  due_date?: string;
  variable_symbol?: string | null;
  order_number?: string | null;
  currency?: string;
  payment_method?: string;
  notes?: string | null;
  job_id?: string | null;
  /**
   * Prenesenie daňovej povinnosti na celej faktúre — DPH je nula. Bez režimu
   * ho určí odberateľ (`rezimNovejFaktury`), ak žiadna položka nemá DPH.
   */
  reverse_charge?: boolean;
  reverse_charge_type?: "domestic_69" | "eu_b2b" | "export" | null;
  /** Dodanie do EÚ: tovar, služba alebo trojstranný obchod; pri vývoze tovar alebo služba. */
  eu_plnenie?: "tovar" | "sluzba" | "trojstranny" | null;
  /** Zľava na celý doklad: percento alebo suma bez DPH. */
  discount_type?: "percent" | "amount" | null;
  discount_value?: number;
  /**
   * Jazyk dokladu (sk, cs, en, de, hu). Bez neho ho doplní spúšťač v databáze
   * podľa odberateľa, inak podľa firmy (faktero_predvoleny_jazyk_dokladu).
   */
  language?: string | null;
  items: PolozkaFaktury[];
  /**
   * Ďalšie stĺpce faktúry z verejného API (dodaci_list, zobrazit_peciatku,
   * účtovné kódy, stav, štítky, komentár, int_poznamka) — overené volajúcim.
   */
  doplnky?: Record<string, unknown>;
};

export type VysledokFaktury =
  | { ok: true; faktura: any; nova: boolean }
  | { ok: false; kod: string; sprava: string; status: number };

/** Mena faktúry, keď ju volajúci neposlal — predvolená mena firmy (CZ firma koruny). */
async function predvolenaMena(supabase: Klient, companyId: string): Promise<string> {
  const { data } = await supabase
    .from("companies")
    .select("default_currency, country")
    .eq("id", companyId)
    .maybeSingle();
  const { domacaMena } = await import("./kurzy");
  return String(data?.default_currency || domacaMena(data?.country));
}

export async function vytvorFakturu(
  supabase: Klient,
  companyId: string,
  d: VstupFaktury,
): Promise<VysledokFaktury> {
  const { nextInvoiceNumberDetailed } = await import("./invoice-numbering.server");
  // Rovnaký externý identifikátor = tá istá objednávka; druhá faktúra nevznikne.
  if (d.external_id) {
    const { data: dupe } = await supabase
      // aj-zmazane: idempotencia podľa external_id — opakovaná požiadavka nesmie založiť druhú faktúru
      .from("invoices")
      .select("*")
      .eq("company_id", companyId)
      .eq("external_id", d.external_id)
      .maybeSingle();
    if (dupe) return { ok: true, faktura: dupe, nova: false };
  }

  let cust: any = null;
  if (d.customer_id) {
    const { data } = await supabase
      .from("customers")
      .select("*")
      .eq("id", d.customer_id)
      .eq("company_id", companyId)
      .maybeSingle();
    if (!data) return { ok: false, kod: "not_found", sprava: "Odberateľ nenájdený.", status: 404 };
    cust = data;
  } else if (d.customer) {
    cust = d.customer;
  } else {
    return {
      ok: false,
      kod: "validation_error",
      sprava: "Vyžaduje sa customer_id alebo customer.",
      status: 400,
    };
  }

  const today = dnesBratislava();
  const issue_date = d.issue_date ?? today;
  const { krajinaDane, zakladnaSadzba } = await import("./vat-rates");
  const { data: firma } = await supabase
    .from("companies")
    .select("vat_payer, country, vat_payer_od, vat_payer_do")
    .eq("id", companyId)
    .maybeSingle();
  // Platiteľ k dňu dodania (spätná registrácia `vat_payer_od` / zrušenie `vat_payer_do`).
  const { denPlatitelstva, vatPayerKuDnu } = await import("./dph-rezim");
  const platitelKDnu = vatPayerKuDnu(firma, denPlatitelstva({ delivery_date: d.delivery_date, issue_date }));
  const predvolenaSadzba = !platitelKDnu ? 0 : zakladnaSadzba(krajinaDane(firma?.country), issue_date);
  const polozky = d.items.map((i) => ({ ...i, vat_rate: i.vat_rate ?? predvolenaSadzba }));
  /*
    Výslovný režim platí. Bez neho rozhodne odberateľ (IČ DPH iného štátu EÚ →
    dodanie do EÚ, mimo EÚ → vývoz) — len ak žiadna položka nenesie DPH, inak
    by faktúra nesedela s tým, čo e-shop zákazníkovi naúčtoval.
  */
  const { rezimNovejFaktury } = await import("./rezim-odberatela");
  const rezim = rezimNovejFaktury({
    vstup: d,
    krajinaFirmy: krajinaDane(firma?.country),
    platitel: platitelKDnu,
    odberatel: cust,
  });
  if ("chyba" in rezim)
    return { ok: false, kod: "validation_error", sprava: rezim.chyba, status: 400 };
  const pdp = rezim.reverse_charge;
  const typPdp = rezim.reverse_charge_type;
  // Rovnaké pravidlo ako formulár webu: dodanie do EÚ bez DPH len na IČ DPH z iného štátu.
  if (typPdp === "eu_b2b") {
    const icDph = String(cust.ic_dph ?? "").trim();
    // Tuzemské je IČ DPH krajiny firmy — pre českú firmu CZ, nie SK.
    const { chybaIcDphPreDodanieDoEu } = await import("./dph-rezim");
    if (chybaIcDphPreDodanieDoEu(icDph, krajinaDane(firma?.country)))
      return {
        ok: false,
        kod: "validation_error",
        sprava: "Pri dodaní do EÚ (eu_b2b) musí mať odberateľ IČ DPH z iného členského štátu.",
        status: 400,
      };
  }
  /*
    Neplatiteľ DPH nevyčísľuje — výslovná sadzba ≠ 0 by inak padla až na
    poistke v databáze s menej jasnou chybou.
  */
  if (!platitelKDnu && !pdp) {
    const sDph = polozky.find((i) => !i.prenesenie && Number(i.vat_rate ?? 0) !== 0);
    if (sDph)
      return {
        ok: false,
        kod: "validation_error",
        sprava: `Firma nie je platiteľ DPH — položka „${sDph.name}“ nesmie mať DPH (vat_rate musí byť 0).`,
        status: 400,
      };
  }
  // Zľavy a prenesenie počíta rovnako ako web (`sumyFakturyApi`).
  const { sumyFakturyApi } = await import("./api-sumy-riadkov");
  const vypocet = sumyFakturyApi(polozky, {
    reverse_charge: pdp,
    discount_type: d.discount_type ?? null,
    discount_value: d.discount_value ?? 0,
  });
  if ("chyba" in vypocet)
    return { ok: false, kod: "validation_error", sprava: vypocet.chyba, status: 400 };
  const totals = vypocet.sumy;
  const due_date = d.due_date ?? posunDni(dnesBratislava(), 14);
  const currency = d.currency ?? (await predvolenaMena(supabase, companyId));
  /*
    Cudzia mena: kurz ECB (CZ firma ČNB) a sumy v domácej mene hneď do riadku,
    ako pri vystavení na webe — bez nich by DPH v eurách chýbala vo výkazoch
    aj v exportoch do účtovníctva.
  */
  const { doplnovacKurzov } = await import("./kurz-dokladu.server");
  const kurz = await doplnovacKurzov(companyId)("invoices", {
    currency,
    issue_date,
    delivery_date: d.delivery_date ?? null,
    subtotal: totals.subtotal,
    vat_total: totals.vat_total,
    total: totals.total,
  });

  /*
    E-shop posiela objednávky súbežne: dve vystavenia môžu dostať to isté
    číslo (index ho druhému odmietne) — vtedy sa vypýta ďalšie číslo.
  */
  const { sOpakovanimPriKoliziiCisla } = await import("./kolizia-cisla");
  const { data: created, error: insErr } = await sOpakovanimPriKoliziiCisla<any>(async () => {
    const { invoice_number, sequence_number } = await nextInvoiceNumberDetailed(
      companyId,
      issue_date,
    );
    const variable_symbol = vsNaUlozenie(d.variable_symbol, invoice_number);
    return supabase
      .from("invoices")
      .insert({
        company_id: companyId,
        customer_id: d.customer_id ?? null,
        invoice_number,
        sequence_number,
        variable_symbol,
        issue_date,
        delivery_date: d.delivery_date ?? null,
        datum_dph:
          normalizujDatumDph(d.datum_dph) ??
          predvolenyDatumDph({ issue_date, delivery_date: d.delivery_date ?? null }, "vystavena"),
        due_date,
        currency,
        payment_method: normalizePaymentMethod(d.payment_method),
        customer_name: cust.name,
        customer_ico: cust.ico ?? null,
        customer_dic: cust.dic ?? null,
        customer_ic_dph: cust.ic_dph ?? null,
        customer_street: cust.street ?? null,
        customer_city: cust.city ?? null,
        customer_zip: cust.zip ?? null,
        customer_country: cust.country ?? "SK",
        customer_email: cust.email ?? null,
        subtotal: totals.subtotal,
        vat_total: totals.vat_total,
        total: totals.total,
        discount_type: totals.discount_type,
        discount_value: totals.discount_value,
        discount_total: totals.discount_total,
        reverse_charge: pdp,
        reverse_charge_type: typPdp,
        eu_plnenie: rezim.eu_plnenie,
        notes: d.notes ?? null,
        order_number: d.order_number ?? null,
        external_id: d.external_id ?? null,
        job_id: d.job_id ?? null,
        ...(jeJazykDokladu(d.language) ? { language: d.language } : {}),
        ...(d.doplnky ?? {}),
        ...kurz,
        status: "issued",
      })
      .select()
      .single();
  });
  // Tá istá objednávka prišla dvakrát naraz: druhá požiadavka vráti prvú faktúru.
  if (insErr && d.external_id && /idx_invoices_external/.test(String(insErr.message))) {
    const { data: uz } = await supabase
      // aj-zmazane: unikátny index external_id platí aj pre zmazané, ako kontrola vyššie
      .from("invoices")
      .select("*")
      .eq("company_id", companyId)
      .eq("external_id", d.external_id)
      .maybeSingle();
    if (uz) return { ok: true, faktura: uz, nova: false };
  }
  if (insErr || !created)
    return {
      ok: false,
      kod: "db_error",
      sprava: insErr?.message ?? "Vloženie zlyhalo.",
      status: 500,
    };

  const itemRows = polozky.map((it, i) => ({
    invoice_id: created.id,
    position: i,
    name: it.name,
    description: it.description ?? null,
    quantity: it.quantity,
    unit: it.unit ?? "ks",
    ...totals.riadky[i],
  }));
  const { error: itErr } = await supabase.from("invoice_items").insert(itemRows);
  if (itErr) return { ok: false, kod: "db_error", sprava: itErr.message, status: 500 };
  // Členenie DPH, KV a predkontácia (clenenie-vystavenej.server.ts) — odpoveď ich už nesie.
  const { uplatniClenenieNovej } = await import("./clenenie-vystavenej.server");
  const kody = await uplatniClenenieNovej(created.id);
  return { ok: true, faktura: kody ? { ...created, ...kody } : created, nova: true };
}
