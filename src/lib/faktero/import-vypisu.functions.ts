import { vsetkoAkoData } from "./strankovanie";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { overPristup } from "./over-pristup";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { rozberVypis, rovnakyUcet } from "./import-vypisu";
import { menoUctu, nacitajMenaUctov } from "./meno-uctu";
import { vlozPohyby } from "./bank-sync.server";

/**
 * Nahranie bankového výpisu zo súboru.
 *
 * Pre banky, ku ktorým Faktero priamy prístup nemá — Akcenta a spol. pustia
 * tretiu stranu k účtu len s licenciou AISP. Výpis si klient stiahne sám a
 * ďalej sa s pohybmi pracuje presne tak, ako keby prišli zo synchronizácie:
 * to isté čítanie (`vypis-xml`), ten istý zápis (`vlozPohyby`), tá istá
 * ochrana proti duplicitám.
 *
 * Rozdelené na dva kroky zámerne: prvý súbor len prečíta a povie, čo v ňom je,
 * druhý zapisuje. Nahrať výpis do cudzieho účtu je chyba, ktorú si človek
 * všimne až pri párovaní — nech ju teda vidí predtým, než klikne.
 */

const CitanieVstup = z.object({
  company_id: z.string().uuid(),
  obsah: z.string().min(1).max(20_000_000),
});

const ImportVstup = CitanieVstup.extend({
  /** Existujúci účet, alebo `null` a účet sa založí z výpisu. */
  bank_account_id: z.string().uuid().nullable(),
});

async function overClena(supabase: any, userId: string, companyId: string) {
  const { data } = await supabase
    .from("company_users")
    .select("user_id, role")
    .eq("company_id", companyId)
    .eq("user_id", userId)
    .maybeSingle();
  if (!data) throw new Error("Forbidden");
  return data.role as string;
}

async function ucetFirmy(supabase: any, companyId: string, uctuId: string) {
  const { data: ucet } = await supabase
    .from("bank_accounts")
    .select("id, iban, currency, account_name, company_id")
    .eq("id", uctuId)
    .maybeSingle();
  /*
    Bez kontroly firmy by sa dal výpis nahrať do účtu cudzej firmy: členstvo
    sa overuje voči `company_id` z požiadavky, ktorý si posiela klient, a ten
    by inak stačilo spárovať s cudzím `bank_account_id`.
  */
  if (!ucet || ucet.company_id !== companyId) throw new Error("Účet sa nenašiel.");
  return ucet;
}

function precitaj(obsah: string, mena?: string | null) {
  try {
    return rozberVypis(obsah, mena);
  } catch {
    throw new Error(
      "Súbor sa nepodarilo prečítať. Čaká sa výpis v XML (camt.053) — v banke býva ako „SEPA XML“, „XML výpis“ alebo „ISO 20022“ — alebo CSV export platobnej brány (Stripe, PayPal, GoPay, Comgate, Barion).",
    );
  }
}

async function obnovZostatok(
  admin: any,
  uctuId: string,
  r: { konecnyZostatok: number | null; doDna: string | null; format: string },
) {
  const { data: u } = await admin
    .from("bank_accounts")
    .select("id, bank_connections(provider)")
    .eq("id", uctuId)
    .maybeSingle();
  if (u?.bank_connections?.provider !== "import") return;
  const { data: posledny } = await admin
    .from("bank_transactions")
    .select("booking_date")
    .eq("bank_account_id", uctuId)
    .order("booking_date", { ascending: false })
    .limit(1)
    .maybeSingle();
  // Zostatok zo súboru platí, len keď je súbor najnovší, aký účet má.
  if (r.konecnyZostatok != null && (!posledny || (r.doDna ?? "") >= posledny.booking_date)) {
    await admin
      .from("bank_accounts")
      .update({ balance: r.konecnyZostatok, booked_balance: r.konecnyZostatok })
      .eq("id", uctuId);
    return;
  }
  // Súčet pohybov len pri bráne — účet brány začínal na nule. Pri banke by
  // súčet bez staršej histórie vymyslel zostatok, tak sa nechá, ako je.
  if (r.konecnyZostatok != null || !r.format.startsWith("export ")) return;
  // Export bez zostatkov (Stripe): zostatok je súčet pohybov.
  const { data: vsetky } = await vsetkoAkoData((zac, kon) =>
    admin
      .from("bank_transactions")
      .select("amount")
      .eq("bank_account_id", uctuId)
      .order("id")
      .range(zac, kon),
  );
  const sucet =
    Math.round(
      ((vsetky ?? []) as { amount: number }[]).reduce((a, t) => a + Number(t.amount), 0) * 100,
    ) / 100;
  await admin
    .from("bank_accounts")
    .update({ balance: sucet, booked_balance: sucet })
    .eq("id", uctuId);
}

export const rozberVypisFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: z.infer<typeof CitanieVstup>) => CitanieVstup.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    await overClena(supabase, userId, data.company_id);
    const r = precitaj(data.obsah);
    if (r.pohyby.length === 0) throw new Error("Vo výpise nie je ani jeden pohyb.");

    // Účet, ktorý výpisu zodpovedá — nech si ho človek nemusí hľadať sám.
    // Meno účtu z Firma → Bankové účty má prednosť pred menom z banky.
    const [{ data: ucty }, menaUctov] = await Promise.all([
      supabase.from("bank_accounts").select("id, iban, currency, account_name").eq("company_id", data.company_id),
      nacitajMenaUctov(supabase, data.company_id),
    ]);
    const sediaci = (ucty ?? []).find((u: any) => rovnakyUcet(r.ucet, u.iban)) ?? null;

    return {
      format: r.format,
      ucetVoVypise: r.ucet,
      mena: r.mena,
      odDna: r.odDna,
      doDna: r.doDna,
      pocet: r.pohyby.length,
      prijem: r.pohyby.filter((p) => p.amount > 0).reduce((s, p) => s + p.amount, 0),
      vydaj: r.pohyby.filter((p) => p.amount < 0).reduce((s, p) => s + p.amount, 0),
      konecnyZostatok: r.konecnyZostatok,
      navrhnutyUcetId: sediaci?.id ?? null,
      navrhnutyUcetNazov: sediaci ? (menoUctu(sediaci, menaUctov) ?? sediaci.iban) : null,
      varovanie: r.varovanie,
    };
  });

export const importujVypisFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: z.infer<typeof ImportVstup>) => ImportVstup.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    // Pohyby sú účtovný záznam; kto smie viesť doklady, smie ich aj nahrať.
    // Vlastný prístup musí mať Banku na úpravu — zápis ide cez admin klienta.
    // (Predtým sa tu porovnávalo s rolou „viewer", ktorá neexistuje.)
    await overPristup({ supabase, userId }, data.company_id, { oblast: "banka", zapis: true });

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    let ucet: any;
    if (data.bank_account_id) {
      ucet = await ucetFirmy(supabase, data.company_id, data.bank_account_id);
    } else {
      /*
        Účet z výpisu. Banka, ku ktorej sa Faktero nepripojí, žiadny účet
        nezaloží — a `bank_accounts.bank_connection_id` je povinné, takže
        nahranému výpisu treba vlastné „pripojenie“. Je len obalom: nemá token
        ani súhlas a nočná synchronizácia ho obchádza (berie `tatrabanka`).
      */
      const r0 = precitaj(data.obsah);
      if (!r0.ucet) {
        throw new Error("Vo výpise nie je číslo účtu — vyberte účet, do ktorého sa má nahrať.");
      }
      /*
        Účet s týmto číslom už firma má? Stáva sa to pri opakovaní (prvý pokus
        účet založil, ale odpoveď pre výpadok siete nedošla) alebo keď druhá
        karta nahrala ten istý výpis o chvíľu skôr — nahrá sa doň, nezakladá sa
        druhý rovnaký účet. Porovnanie rovnakyUcet (bez medzier, veľké písmená).
      */
      const { data: existujuce } = await supabaseAdmin
        .from("bank_accounts")
        .select("id, iban, currency")
        .eq("company_id", data.company_id);
      const rovnaky = (existujuce ?? []).find((u: any) => rovnakyUcet(r0.ucet, u.iban));
      if (rovnaky) ucet = rovnaky;
    }
    if (!ucet) {
      const r0 = precitaj(data.obsah);
      const { data: spojenie, error: e1 } = await supabaseAdmin
        .from("bank_connections")
        .insert({
          company_id: data.company_id,
          provider: "import",
          status: "connected",
          metadata: { zdroj: "nahraty-vypis" },
        })
        .select("id")
        .single();
      if (e1) throw new Error(e1.message);

      const { data: novy, error: e2 } = await supabaseAdmin
        .from("bank_accounts")
        .insert({
          company_id: data.company_id,
          bank_connection_id: spojenie.id,
          iban: r0.ucet!,
          account_name: r0.ucet!,
          currency: (r0.mena ?? "EUR").toUpperCase(),
          balance: r0.konecnyZostatok ?? 0,
          booked_balance: r0.konecnyZostatok ?? null,
        })
        .select("id, iban, currency")
        .single();
      if (e2) throw new Error(e2.message);
      ucet = novy;
    }

    const r = precitaj(data.obsah, ucet.currency);
    if (r.pohyby.length === 0) throw new Error("Vo výpise nie je ani jeden pohyb.");

    const vsetkyRiadky = r.pohyby.map((p) => ({
      company_id: data.company_id,
      bank_account_id: ucet.id,
      ...p,
    }));
    /*
      Pohyby, ktoré na účet už prišli z e-mailových notifikácií banky, majú inú
      referenciu než vo výpise — jedinečný index ich nezastaví. Bez tejto
      kontroly by sa platba zapísala dvakrát (a raz by mohla byť spárovaná).
    */
    /*
      To isté platí pre účet napojený na banku (Tatra banka, Wise, Revolut…):
      jeho pohyby nesú referenciu banky, výpis odtlačok — človek, ktorý si
      stiahne XML a nahrá ho do ponúknutého (napojeného) účtu, by mal každý
      pohyb dvakrát. Pri takom účte sa porovnáva so všetkým, čo neprišlo
      z nahratého výpisu (ten stráži jedinečný index).
    */
    const { bezPohybovZMailu } = await import("./banka-notifikacie");
    const { data: spojenie } = await supabaseAdmin
      .from("bank_accounts")
      .select("bank_connections(provider)")
      .eq("id", ucet.id)
      .maybeSingle();
    const napojeny = !["import", "email"].includes(
      String((spojenie as any)?.bank_connections?.provider ?? "import"),
    );
    let zIneho: any[] = [];
    if (r.odDna && r.doDna) {
      const posun = (d: string, dni: number) =>
        new Date(Date.parse(d) + dni * 86_400_000).toISOString().slice(0, 10);
      const { data: zm } = await vsetkoAkoData((zac, kon) => {
        let q = supabaseAdmin
          .from("bank_transactions")
          .select("id, booking_date, amount, variable_symbol, counterparty")
          .eq("bank_account_id", ucet.id)
          .gte("booking_date", posun(r.odDna!, -1))
          .lte("booking_date", posun(r.doDna!, 1));
        q = napojeny ? q.not("transaction_reference", "like", "import:%") : q.eq("zdroj", "email");
        return q.order("id").range(zac, kon);
      });
      zIneho = zm ?? [];
    }
    const riadky = zIneho.length ? bezPohybovZMailu(vsetkyRiadky, zIneho) : vsetkyRiadky;
    // Ten istý zápis, aký používa nočná synchronizácia: preskočí duplicity a
    // nezhodí celý import kvôli jednému pohybu, ktorý tam už je.
    const vlozenych = await vlozPohyby(supabaseAdmin, riadky);

    /*
      Zostatok účtu, ktorý vznikol z nahrávania (brána, banka bez napojenia).
      Nikto iný ho nedopĺňa a vlastné mesačné výpisy z neho rátajú počiatočný
      a konečný stav. Účty z napojenej banky sa nechávajú tak — tie vedie banka.
    */
    await obnovZostatok(supabaseAdmin, ucet.id, r);

    /*
      Isté dvojice (faktúry, splátky, kontokorent) sa spárujú hneď — rovnako
      ako po synchronizácii s bankou. Prístup k firme overil `overPristup` vyššie.
    */
    let sparovanych = 0;
    if (vlozenych > 0) {
      const { sparujNovePohybyFirmy } = await import("./parovanie-po-pohyboch.server");
      const v = await sparujNovePohybyFirmy(data.company_id, "import-vypisu");
      sparovanych = v.faktur + v.splatok + v.kontokorent;
    }

    return {
      vlozenych,
      sparovanych,
      preskocenych: vsetkyRiadky.length - vlozenych,
      ucetId: ucet.id,
      odDna: r.odDna,
      doDna: r.doDna,
    };
  });
