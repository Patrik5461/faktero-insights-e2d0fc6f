import { createServerFn } from "@tanstack/react-start";
import { vsZCislaDokladu } from "@/lib/faktero/variabilny-symbol";
import { z } from "zod";
import { PAYMENT_METHODS, type PaymentMethodCode } from "@/lib/faktero/payment-method";
import { platnaMena } from "@/lib/faktero/faktura-stav-appky";

/** Spôsoby úhrady z formulára — každý má ekvivalent vo všetkých exportoch (`payment-method.ts`). */
const KODY_UHRADY = PAYMENT_METHODS.map((m) => m.value) as [PaymentMethodCode, ...PaymentMethodCode[]];
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/**
 * Vystavenie faktúry na jednu obrátku — číslo, hlavička, položky, webhook.
 *
 * Veľký formulár na webe si to robí sám v prehliadači, lebo potrebuje aj
 * zálohy, prenos daňovej povinnosti a sklad. Krátke cesty (telefón, rýchla
 * faktúra) to robiť po častiach nemajú prečo: keď medzi hlavičkou a položkami
 * vypadne spojenie, ostane faktúra bez riadkov, ktorá v prehľade vyzerá
 * platne a v PDF má prázdnu tabuľku. Preto sa pri chybe položiek maže aj
 * hlavička.
 *
 * Zápis ide cez klienta prihláseného používateľa, takže cudziu firmu odfiltruje
 * RLS a limity plánu ustráži ten istý DB trigger ako na webe.
 */

const DATUM = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Kurz a `*_eur` faktúry v cudzej mene (`prepocitajKurzFaktury`). Výpadok
 * ECB/ČNB faktúru nezhodí — vystavená je; kurz doplní ďalšia úprava alebo
 * web (Opraviť faktúru) a do výkazov DPH sa bez neho nedostane potichu zle.
 */
async function dopocitajKurz(supabase: any, invoiceId: string): Promise<void> {
  try {
    const { prepocitajKurzFaktury } = await import("./kurz-faktury.server");
    await prepocitajKurzFaktury(supabase, invoiceId);
  } catch (e) {
    console.warn("[kurzy] kurz novej faktúry sa nepodarilo doplniť:", String((e as any)?.message ?? e));
  }
}

const Polozka = z.object({
  name: z.string().trim().min(1).max(255),
  /*
    Záporná položka (zľava, vrátenie obalu, odpočet) je na faktúre bežná —
    záporné môže byť množstvo aj cena, nulové množstvo nie. Záporný súčet
    celej faktúry je dobropis a ten sa vystavuje inde (kontrola nižšie).
  */
  quantity: z
    .number()
    .min(-1_000_000)
    .max(1_000_000)
    .refine((q) => q !== 0, "Množstvo nesmie byť nula."),
  unit: z.string().max(20).default("ks"),
  unit_price: z.number().min(-10_000_000).max(10_000_000),
  vat_rate: z.number().min(0).max(100).default(23),
  /** Zľava riadku v %; jednotková cena ostáva pôvodná. */
  discount_percent: z.number().min(0).max(100).default(0),
  product_id: z.string().uuid().nullable().optional(),
  /** Podrobnejší rozpis pod názvom položky. */
  description: z.string().max(2000).nullable().optional(),
});

const NovaFaktura = z.object({
  company_id: z.string().uuid(),
  customer_id: z.string().uuid(),
  issue_date: z.string().regex(DATUM),
  due_date: z.string().regex(DATUM),
  payment_method: z.enum(KODY_UHRADY).default("bank_transfer"),
  /**
   * Kód meny ISO 4217 (EUR, CZK, USD, NOK…); malé písmená sa prijmú. Nielen
   * meny zo zoznamu `MENY` — kurz neznámej meny bez kurzu ECB vystavenie
   * nezhodí (`dopocitajKurz`), doplní sa ručne na webe.
   */
  currency: z
    .string()
    .trim()
    .length(3)
    .default("EUR")
    .transform((m, ctx) => {
      try {
        return platnaMena(m);
      } catch (e: any) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: e.message });
        return z.NEVER;
      }
    }),
  notes: z.string().max(2000).nullable().optional(),
  /** Text nad tabuľkou položiek — čoho sa dodávka týka. `notes` ostáva pod nimi. */
  intro_note: z.string().max(2000).nullable().optional(),
  /**
   * Zľava na celý doklad. `percent` berie `discount_value` ako percento,
   * `amount` ako sumu bez DPH. Rozpočíta sa pomerne medzi sadzby DPH, takže
   * riadky ostanú také, ako ich človek zadal.
   */
  discount_type: z.enum(["percent", "amount"]).nullable().optional(),
  discount_value: z.number().min(0).max(10_000_000).default(0),
  /**
   * Zálohová faktúra nie je daňový doklad a má vlastnú radu čísel (ZF…), aby
   * v rade daňových dokladov neostávali diery. Dobropis sem nepatrí — ten
   * opravuje konkrétnu faktúru a to je práca pre web.
   */
  type: z.enum(["regular", "proforma"]).default("regular"),
  /**
   * Zúčtovanie zálohy — jedna (staršie rozhranie, appka aj API) alebo viac
   * naraz v `advances`. Pri etapovej dodávke býva záloh viac a odpočítať sa
   * musia všetky, inak zvyšok dopočítava človek ručne.
   */
  advance_invoice_id: z.string().uuid().nullable().optional(),
  advance_amount: z.number().nonnegative().max(10_000_000).nullable().optional(),
  advances: z
    .array(
      z.object({
        invoice_id: z.string().uuid(),
        amount: z.number().positive().max(10_000_000),
      }),
    )
    .max(20)
    .optional(),
  // Rýchla faktúra zakladá návrh, mobil vystavuje rovno. Ďalšie stavy sem
  // nepatria — tie vznikajú až životom faktúry (odoslaná, uhradená).
  status: z.enum(["draft", "issued"]).default("issued"),
  /*
    Položky povinné nie sú — doklad môže znieť len na text nad nimi (nájomné,
    paušál, práce podľa zmluvy). Povinnosť textu drží rozhranie, nie server:
    appka v telefóne sa aktualizuje až novým buildom a staršia verzia posiela
    payload bez neho.
  */
  items: z.array(Polozka).max(50).default([]),
  /**
   * Kľúč proti duplicite. Appka ho dáva odloženej faktúre — keď sa signál
   * pretrhne po zápise, ale pred doručením odpovede, fronta pošle to isté
   * znova a bez tohto by vznikli dve faktúry. Rovnaký mechanizmus ako vo
   * verejnom API.
   */
  external_id: z.string().max(120).optional().nullable(),
  /**
   * Číslo, ktoré si appka vypýtala dopredu, aby vedela vystaviť aj bez signálu.
   * Musí byť nepoužitá rezervácia tejto firmy — inak sa faktúra odmietne, nie
   * očísluje nanovo: ľudia už to číslo majú na papieri.
   */
  reserved_number: z.string().max(60).optional().nullable(),
  /*
    Daňový režim podľa odberateľa (dodanie do EÚ, vývoz). Appka ho posiela
    výslovne; staršia verzia ho nepozná a jej faktúra ostáva, ako bola.
  */
  reverse_charge: z.boolean().optional(),
  reverse_charge_type: z.enum(["domestic_69", "eu_b2b", "export"]).nullable().optional(),
  eu_plnenie: z.enum(["tovar", "sluzba", "trojstranny"]).nullable().optional(),
});

export const vystavFakturuFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => NovaFaktura.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    // Radšej zastaviť hneď než po vygenerovaní čísla — chybová hláška o
    // predplatnom je zrozumiteľnejšia než hláška z databázového triggera.
    const { assertCompanyActive } = await import("./active-check.server");
    await assertCompanyActive(data.company_id);

    // Už raz vystavená? Fronta v telefóne posiela dovtedy, kým nedostane
    // odpoveď — pri stratenej odpovedi by inak vznikla druhá faktúra.
    if (data.external_id) {
      const { data: uz } = await supabase
        .from("invoices")
        .select("id, invoice_number, total, currency, customer_id")
        .eq("company_id", data.company_id)
        .eq("external_id", data.external_id)
        .is("deleted_at", null)
        .maybeSingle();
      if (uz) {
        // Prvý pokus mohol doklad zapísať, ale kurz už nestihol — doplní sa teraz.
        await dopocitajKurz(supabase, uz.id);
        const { data: odb } = uz.customer_id
          ? await supabase.from("customers").select("email").eq("id", uz.customer_id).maybeSingle()
          : { data: null };
        return {
          id: uz.id,
          invoice_number: uz.invoice_number,
          total: Number(uz.total),
          currency: uz.currency,
          customer_email: odb?.email ?? null,
          uz_existovala: true,
        };
      }
    }

    if (data.type === "proforma" && data.reserved_number) {
      // Rezervované čísla sú z radu bežných faktúr; zálohová má vlastnú.
      throw new Error("Zálohovú faktúru nemožno vystaviť na rezervované číslo.");
    }

    const { data: odberatel } = await supabase
      .from("customers")
      .select("id, name, email, ico, dic, ic_dph, street, city, zip, country")
      .eq("id", data.customer_id)
      .eq("company_id", data.company_id)
      .is("deleted_at", null)
      .maybeSingle();
    if (!odberatel) throw new Error("Odberateľ sa nenašiel.");

    const { rezimNovejFaktury } = await import("./rezim-odberatela");
    const { data: firma } = await supabase
      .from("companies")
      .select("vat_payer, country, vat_payer_od, vat_payer_do, default_currency")
      .eq("id", data.company_id)
      .maybeSingle();
    const { krajinaDane } = await import("./vat-rates");
    // Appka dáva dodanie = vystavenie; platiteľ k tomu dňu (spätná registrácia `vat_payer_od`).
    const { vatPayerKuDnu } = await import("./dph-rezim");
    const rezim = rezimNovejFaktury({
      vstup: data,
      krajinaFirmy: krajinaDane(firma?.country),
      platitel: vatPayerKuDnu(firma, data.issue_date),
      odberatel,
      // Z telefónu sa fakturujú hlavne práce a služby; appka to aj tak posiela výslovne.
      predvolenePlnenie: "sluzba",
    });
    if ("chyba" in rezim) throw new Error(rezim.chyba);
    // Pri prenesení / oslobodení je na riadkoch nula — inak ich odmietne spúšťač v DB.
    if (rezim.reverse_charge) data.items = data.items.map((i) => ({ ...i, vat_rate: 0 }));

    const { computeInvoiceTotals, nextInvoiceNumberDetailed } =
      await import("./invoice-numbering.server");
    /*
      Riadková zľava je už v základe riadku; zľava na celý doklad sa odpočíta
      až zo súčtov a rozpočíta sa pomerne, nech pomer medzi sadzbami DPH
      ostane. Riadky v databáze ju preto neobsahujú — rovnako ako na webe.
    */
    const sucty = computeInvoiceTotals(
      data.items.map((i) => ({
        quantity: i.quantity,
        unit_price: Number(i.unit_price) * (1 - (i.discount_percent ?? 0) / 100),
        vat_rate: i.vat_rate,
      })),
    );
    const { koeficientZlavy, sumaZlavyDokladu } = await import("./zlavy");
    const zlavaDokladu = sumaZlavyDokladu(sucty.subtotal, {
      typ: data.discount_type ?? null,
      hodnota: data.discount_value,
    });
    if (!(sucty.subtotal > 0))
      throw new Error(
        "Súčet faktúry musí byť kladný — záporné položky môžu cenu len znížiť. Na vrátenie peňazí vystavte dobropis.",
      );
    const kZlavy = koeficientZlavy(sucty.subtotal, zlavaDokladu);
    const suctyPoZlave = {
      subtotal: Math.round(sucty.subtotal * kZlavy * 100) / 100,
      vat_total: Math.round(sucty.vat_total * kZlavy * 100) / 100,
    };
    // Číslo dáva RPC v transakcii — počítať ho z počtu faktúr alebo si ho
    // vymyslieť z času znamená duplicitu alebo dieru v rade. Výnimkou je
    // faktúra vystavená bez signálu: tá si číslo priniesla z rezervácie.
    let rezervacia: { id: string } | null = null;
    let invoice_number: string;
    let sequence_number: number;
    /* Rad, z ktorého číslo prišlo — doklad si ho pamätá. */
    let number_series_id: string | null = null;

    if (data.reserved_number) {
      const { data: r } = await supabase
        .from("invoice_number_reservations")
        .select("id, invoice_number, sequence_number, used_at, expires_at")
        .eq("company_id", data.company_id)
        .eq("invoice_number", data.reserved_number)
        .maybeSingle();
      if (!r) throw new Error(`Číslo ${data.reserved_number} nie je rezervované pre túto firmu.`);
      if (r.used_at) {
        throw new Error(`Číslo ${data.reserved_number} už bolo použité na inej faktúre.`);
      }
      rezervacia = { id: r.id };
      invoice_number = r.invoice_number;
      sequence_number = r.sequence_number;
    } else {
      const dalsie = await nextInvoiceNumberDetailed(data.company_id, data.issue_date, data.type);
      invoice_number = dalsie.invoice_number;
      sequence_number = dalsie.sequence_number;
      number_series_id = dalsie.series_id;
    }

    /*
      Zúčtovanie zálohy sa overuje tu, nie na klientovi: musí ísť o zálohovú
      faktúru tej istej firmy a toho istého odberateľa, inak by sa dala
      odpočítať cudzia záloha. Suma sa zároveň zastropuje jej celkom — viac,
      než záloha bola, sa odpočítať nedá.
    */
    const ziadaneZalohy = data.advances?.length
      ? data.advances
      : data.advance_invoice_id
        ? [{ invoice_id: data.advance_invoice_id, amount: data.advance_amount ?? 0 }]
        : [];

    const zalohy: { id: string; suma: number }[] = [];
    const { menaZalohySedi } = await import("./faktura-stav-appky");
    const { domacaMena } = await import("./kurzy");
    /*
      Záloha bez meny je v domácej mene firmy podľa krajiny (SK → EUR,
      CZ → CZK) — tak ju čítajú aj výkazy a kurzy. `default_currency` je len
      predvolená mena nových faktúr, nie mena starých záloh.
    */
    const menaFirmy = domacaMena(firma?.country);
    if (ziadaneZalohy.length) {
      if (data.type !== "regular") {
        throw new Error("Zálohu možno zúčtovať len na bežnej faktúre.");
      }
      const idcka = [...new Set(ziadaneZalohy.map((z) => z.invoice_id))];
      if (idcka.length !== ziadaneZalohy.length) {
        throw new Error("Tú istú zálohovú faktúru nemožno odpočítať dvakrát.");
      }
      const { data: najdene } = await supabase
        .from("invoices")
        .select("id, invoice_number, total, type, customer_id, currency")
        .in("id", idcka)
        .eq("company_id", data.company_id)
        .is("deleted_at", null);

      /*
        Koľko z každej zálohy už zjedli iné faktúry. Bez tejto kontroly by sa
        tá istá záloha dala odpočítať na dvoch faktúrach a firma by o ňu
        prišla — na oboch dokladoch by to pritom vyzeralo správne.
      */
      const { data: uzOdpocitane } = await supabase
        .from("invoice_advances")
        .select("advance_invoice_id, amount")
        .in("advance_invoice_id", idcka);
      const minute = new Map<string, number>();
      for (const r of uzOdpocitane ?? []) {
        minute.set(
          r.advance_invoice_id,
          (minute.get(r.advance_invoice_id) ?? 0) + Number(r.amount),
        );
      }

      for (const ziadana of ziadaneZalohy) {
        const zf = (najdene ?? []).find((x: any) => x.id === ziadana.invoice_id);
        if (!zf || zf.type !== "proforma") throw new Error("Zálohová faktúra sa nenašla.");
        if (zf.customer_id !== odberatel.id) {
          throw new Error("Zálohová faktúra patrí inému odberateľovi.");
        }
        // Meny sa nesčítavajú — záloha bez meny je v mene firmy.
        if (!menaZalohySedi(zf.currency, data.currency, menaFirmy)) {
          throw new Error(
            `Záloha ${zf.invoice_number} je v inej mene (${zf.currency || menaFirmy}) než faktúra (${data.currency}) — odpočítať sa nedá.`,
          );
        }
        const zostatok = Number(zf.total) - (minute.get(zf.id) ?? 0);
        if (zostatok <= 0) {
          throw new Error(`Záloha ${zf.invoice_number} je už celá zúčtovaná.`);
        }
        const suma = Math.min(ziadana.amount || Number(zf.total), zostatok);
        zalohy.push({ id: zf.id, suma: Math.round(suma * 100) / 100 });
      }
    }
    const zalohaSpolu = Math.round(zalohy.reduce((s, z) => s + z.suma, 0) * 100) / 100;

    /*
      Číslo mohla medzitým obsadiť súbežne vystavená faktúra (web, iný
      telefón) — vtedy sa vypýta ďalšie. Číslo z rezervácie (bez signálu) sa
      nemení: to už človek má na papieri.
    */
    const { sOpakovanimPriKoliziiCisla } = await import("./kolizia-cisla");
    const { data: faktura, error: chyba } = await sOpakovanimPriKoliziiCisla<any>(
      async (pokus) => {
        if (pokus > 0 && !rezervacia) {
          const dalsie = await nextInvoiceNumberDetailed(
            data.company_id,
            data.issue_date,
            data.type,
          );
          invoice_number = dalsie.invoice_number;
          sequence_number = dalsie.sequence_number;
          number_series_id = dalsie.series_id;
        }
        return supabase
          .from("invoices")
          .insert({
            company_id: data.company_id,
            created_by: userId,
            customer_id: odberatel.id,
            type: data.type,
            status: data.status,
            invoice_number,
            sequence_number,
            // Variabilný symbol nesmie byť prázdny reťazec — z čísla faktúry
            // ostanú len číslice, presne ako to robí web aj API.
            variable_symbol: vsZCislaDokladu(invoice_number) || null,
            issue_date: data.issue_date,
            delivery_date: data.issue_date,
            // Dátum daňovej povinnosti = DUZP; koncept a zálohová ho nemajú
            // (dátumy konceptu sa pri vystavení ešte menia, zálohová nie je daňový doklad).
            datum_dph:
              data.status === "draft" || data.type === "proforma" ? null : data.issue_date,
            due_date: data.due_date,
            currency: data.currency,
            payment_method: data.payment_method,
            customer_name: odberatel.name,
            customer_email: odberatel.email,
            customer_ico: odberatel.ico,
            customer_dic: odberatel.dic,
            customer_ic_dph: odberatel.ic_dph,
            customer_street: odberatel.street,
            customer_city: odberatel.city,
            customer_zip: odberatel.zip,
            customer_country: odberatel.country ?? "SK",
            number_series_id,
            subtotal: suctyPoZlave.subtotal,
            vat_total: suctyPoZlave.vat_total,
            total: Math.round((suctyPoZlave.subtotal + suctyPoZlave.vat_total) * 100) / 100,
            discount_type: zlavaDokladu > 0 ? (data.discount_type ?? "percent") : null,
            discount_value: zlavaDokladu > 0 ? data.discount_value : 0,
            discount_total: zlavaDokladu,
            notes: data.notes || null,
            intro_note: data.intro_note || null,
            // Prvá záloha ostáva aj v stĺpci kvôli staršiemu rozhraniu; úplný
            // zoznam je v `invoice_advances` a `advance_amount` je ich súčet.
            advance_invoice_id: zalohy[0]?.id ?? null,
            advance_amount: zalohy.length ? zalohaSpolu : null,
            external_id: data.external_id || null,
            reverse_charge: rezim.reverse_charge,
            reverse_charge_type: rezim.reverse_charge_type,
            eu_plnenie: rezim.eu_plnenie,
          })
          .select("id, invoice_number, total, currency, status, customer_id, external_id")
          .single();
      },
      rezervacia ? 1 : 5,
    );
    if (chyba || !faktura) {
      const { friendlyError } = await import("./plan-error");
      throw new Error(friendlyError(chyba, "Faktúru sa nepodarilo vystaviť."));
    }

    const riadky = data.items.map((it, i) => ({
      invoice_id: faktura.id,
      position: i,
      name: it.name,
      description: it.description?.trim() || null,
      quantity: it.quantity,
      unit: it.unit || "ks",
      unit_price: it.unit_price,
      discount_percent: it.discount_percent ?? 0,
      vat_rate: it.vat_rate,
      subtotal: sucty.enriched[i].subtotal,
      vat_amount: sucty.enriched[i].vat_amount,
      total: sucty.enriched[i].total,
      product_id: it.product_id ?? null,
    }));
    if (zalohy.length) {
      const { error: chybaZaloh } = await supabase.from("invoice_advances").insert(
        zalohy.map((z) => ({
          company_id: data.company_id,
          invoice_id: faktura.id,
          advance_invoice_id: z.id,
          amount: z.suma,
        })),
      );
      if (chybaZaloh) {
        // Faktúra bez zapísaných odpočtov by pýtala celú sumu znovu.
        await supabase.from("invoices").delete().eq("id", faktura.id);
        throw new Error(chybaZaloh.message);
      }
    }

    if (riadky.length) {
      const { error: chybaRiadkov } = await supabase.from("invoice_items").insert(riadky);
      if (chybaRiadkov) {
        // Polovičná faktúra je horšia než žiadna — v prehľade vyzerá platne
        // a v PDF je prázdna tabuľka. Doklad zámerne bez položiek je iná vec.
        await supabase.from("invoices").delete().eq("id", faktura.id);
        throw new Error(chybaRiadkov.message);
      }
    }

    // Rezervácia sa značí až tu. Keby sa značila pred zápisom a ten by zlyhal,
    // číslo by ostalo spálené — a človek ho má napísané na papieri.
    if (rezervacia) {
      await supabase
        .from("invoice_number_reservations")
        .update({ used_at: new Date().toISOString(), invoice_id: faktura.id })
        .eq("id", rezervacia.id);
    }

    /*
      Faktúra v cudzej mene: kurz a sumy v domácej mene hneď, ako to robí web
      po vystavení (prepocitajFakturuFn) — inak by ostala bez `*_eur` a výkazy
      DPH by ju vynechali. Platí aj pre faktúru odloženú bez signálu, ktorá
      príde neskôr: kurz sa berie k dňu dodania, nie k dňu doručenia.
    */
    await dopocitajKurz(supabase, faktura.id);

    // Členenie DPH, KV a predkontácia (clenenie-vystavenej.server.ts).
    {
      const { uplatniClenenieNovej } = await import("./clenenie-vystavenej.server");
      await uplatniClenenieNovej(faktura.id);
    }

    try {
      const { triggerEvent, invoicePayload } = await import("./webhook-trigger.server");
      await triggerEvent({
        company_id: data.company_id,
        event: "invoice.created",
        data: invoicePayload(faktura),
      });
    } catch {
      // Webhook je doplnok — faktúra je vystavená a to je to podstatné.
    }

    return {
      id: faktura.id,
      invoice_number: faktura.invoice_number,
      total: Number(faktura.total),
      currency: faktura.currency,
      customer_email: odberatel.email,
    };
  });
