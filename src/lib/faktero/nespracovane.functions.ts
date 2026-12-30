import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

import { dnesBratislava } from "@/lib/faktero/datum-vystavenia";
import { jeNeplatitel } from "@/lib/faktero/uctovanie-agenda";
import { vsetkyRiadkySubezne } from "@/lib/faktero/strankovanie";
/*
  Nespracované doklady (ako v Doklado) — zoznam, nahratie, detail, uloženie
  rozpracovaného, vytvorenie dokladu a zmazanie do koša.
*/

const DRUH = z.enum(["faktura", "zalohova", "danovy", "dobropis", "blocek", "ostatny", "vydana", "uhrada"]);

export const nespracovaneFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => z.object({ company_id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const supabase = context.supabase as any;
    /*
      Oba zoznamy celé, po stránkach — PostgREST vráti najviac 1 000 riadkov
      na dotaz a triedenie hlavičkou radí v prehliadači (predtým strop 300 + 300,
      VONIŽUR má v decembri 2026 vyše 1 300 nespracovaných). `id` na konci drží
      poradie medzi stranami stabilné.
    */
    const [rows, blocky] = await Promise.all([
      vsetkyRiadkySubezne<any>((od, po, spocitaj) =>
        supabase
          .from("nespracovane_doklady")
          .select(
            "id, zdroj, stav, druh, file_name, udaje, chyba, created_at, created_by, inbox_message_id, buyer_name:ai->>buyer_name, buyer_ico:ai->>buyer_ico, buyer_dic:ai->>buyer_dic, buyer_ic_dph:ai->>buyer_ic_dph, supplier_name:ai->>supplier_name, supplier_ico:ai->>supplier_ico, supplier_dic:ai->>supplier_dic, supplier_ic_dph:ai->>supplier_ic_dph, supplier_iban:ai->>supplier_iban, invoice_number:ai->>invoice_number, amount_total:ai->>amount_total, document_type:ai->>document_type, document_subtype:ai->>document_subtype, document_title:ai->>document_title, ekasa_uid:ai->>ekasa_uid, cash_register_code:ai->>cash_register_code, document_number:ai->>document_number, paid_invoice_number:ai->>paid_invoice_number, vat_amount:ai->>vat_amount, ai_items:ai->items, ai_vat_breakdown:ai->vat_breakdown, ai_platba:ai->>payment_method",
            spocitaj ? { count: "exact" } : undefined,
          )
          .eq("company_id", data.company_id)
          .order("created_at", { ascending: false })
          .order("id")
          .range(od, po),
      ),
      // Bločky z appky a formulára čakajú na kontrolu v Dokladoch — patria sem tiež.
      vsetkyRiadkySubezne<any>((od, po, spocitaj) =>
        supabase
          .from("expense_documents")
          .select(
            "id, supplier_name, supplier_ico, supplier_ic_dph, document_number, total_amount, net_amount, vat_amount, currency, issue_date, created_at, created_by, source, qr_raw, payment_method, pohoda_predkontacia, zauctovane_at, ai_type:ai_raw->>document_type, ai_subtype:ai_raw->>document_subtype, ai_druh:ai_raw->>druh",
            spocitaj ? { count: "exact" } : undefined,
          )
          .eq("company_id", data.company_id)
          .eq("status", "new")
          .order("created_at", { ascending: false })
          .order("id")
          .range(od, po),
      ),
    ]);
    const { zhrnutieNespracovaneho, zhrnutieBlocku } = await import("./nespracovane");
    const { jeSkutocnyBlocek } = await import("./doklad-je-blocek");
    // Červený výkričník: odberateľ na doklade je iná firma (z AI, počíta sa pri čítaní).
    const { firmaNaPorovnanie, nesediNespracovany } = await import("./cudzia-faktura.server");
    const firma = await firmaNaPorovnanie(supabase, data.company_id);
    const nesedi = (r: any) =>
      nesediNespracovany(
        {
          druh: r.druh,
          ai: {
            buyer_name: r.buyer_name,
            buyer_ico: r.buyer_ico,
            buyer_dic: r.buyer_dic,
            buyer_ic_dph: r.buyer_ic_dph,
            supplier_name: r.supplier_name,
            supplier_ico: r.supplier_ico,
            supplier_dic: r.supplier_dic,
            supplier_ic_dph: r.supplier_ic_dph,
          },
        },
        firma,
      );
    // Odznak „Duplicita“: tá istá prijatá faktúra už v evidencii je.
    const { duplicityNespracovanych } = await import("./nespracovane.server");
    const duplicity = await duplicityNespracovanych(supabase, data.company_id, rows ?? []).catch(
      () => new Map<string, { id: string; popis: string; blok: boolean }>(),
    );
    /*
      Návrh „Vydaná faktúra“ pri doklade bez druhu (alebo s druhom prijatej):
      dodávateľ je firma, alebo názov súboru `fa_…_<číslo>` a suma sedia na
      vystavenú faktúru (kópie z migrácie z Doklada).
    */
    const { navrhyVydanych } = await import("./nespracovane-vydana.server");
    const vydane = await navrhyVydanych(
      supabase,
      data.company_id,
      (rows ?? []).map((r: any) => ({
        id: r.id,
        druh: r.druh,
        udaje: r.udaje,
        file_name: r.file_name,
        ai: {
          supplier_name: r.supplier_name,
          supplier_ico: r.supplier_ico,
          supplier_dic: r.supplier_dic,
          supplier_ic_dph: r.supplier_ic_dph,
          supplier_iban: r.supplier_iban,
          buyer_name: r.buyer_name,
          buyer_ico: r.buyer_ico,
          buyer_dic: r.buyer_dic,
          buyer_ic_dph: r.buyer_ic_dph,
          invoice_number: r.invoice_number,
          amount_total: r.amount_total,
        },
      })),
    ).catch(() => null);
    // Návrh „Doklad o úhrade“ (bloček „ÚHRADA FAKTÚRY“) pri doklade iného druhu.
    const { jeDokladOUhrade } = await import("./nespracovane-uhrada");
    const uhradaNavrh = (r: any) =>
      r.druh !== "uhrada" &&
      r.druh !== "vydana" &&
      jeDokladOUhrade(
        {
          document_type: r.document_type,
          document_subtype: r.document_subtype,
          document_title: r.document_title,
          ekasa_uid: r.ekasa_uid,
          cash_register_code: r.cash_register_code,
          document_number: r.document_number,
          invoice_number: r.invoice_number,
          paid_invoice_number: r.paid_invoice_number,
          vat_amount: r.vat_amount,
          items: r.ai_items,
          vat_breakdown: r.ai_vat_breakdown,
        },
        r.file_name,
      );
    // Filtre zoznamu (Úhrada, Zaúčtovanie) — rovnaké ako v Prijatých bločkoch.
    const { sposobUhrady } = await import("./nespracovane-filtre-zoznamu");
    return {
      doklady: (rows ?? []).map((r: any) => ({
        ...zhrnutieNespracovaneho(r),
        uhradaFiltra: sposobUhrady(r.udaje?.platba, r.ai_platba),
        navrhZauctovania: !!String(r.udaje?.kody?.predkontacia ?? "").trim(),
        odberatelNesedi: nesedi(r),
        duplicita: duplicity.get(r.id) ?? null,
        vydanaNavrh: r.druh !== "vydana" && vydane?.get(r.id)?.navrh ? true : false,
        uhradaNavrh: uhradaNavrh(r),
        // Hľadanie v zozname (hladanie-zoznamu.ts): IČO/DIČ/IČ DPH/IBAN a VS z údajov, inak z AI.
        hladanieId: [
          r.udaje?.dodavatel?.ico,
          r.udaje?.dodavatel?.dic,
          r.udaje?.dodavatel?.icDph,
          r.udaje?.dodavatel?.iban,
          r.supplier_ico,
          r.supplier_dic,
          r.supplier_ic_dph,
          r.supplier_iban,
        ].filter(Boolean) as string[],
        hladanieCisla: [r.udaje?.vs, r.invoice_number, r.document_number].filter(Boolean) as string[],
      })),
      /*
        Skutočný bloček (eKasa, QR, druh bloček) sa dá hromadne spracovať;
        naskenovaný doklad bez týchto znakov môže byť faktúra — ten sa
        hromadne nespracuje, treba ho otvoriť a zaradiť.
      */
      blocky: (blocky ?? []).map((b: any) => ({
        ...zhrnutieBlocku(b),
        uhradaFiltra: sposobUhrady(b.payment_method),
        hladanieId: [b.supplier_ico, b.supplier_ic_dph].filter(Boolean) as string[],
        hladanieCisla: [b.qr_raw].filter(Boolean) as string[],
        navrhZauctovania: !!String(b.pohoda_predkontacia ?? "").trim() || !!b.zauctovane_at,
        skutocnyBlocek: jeSkutocnyBlocek({
          source: b.source,
          qr_raw: b.qr_raw,
          document_number: b.document_number,
          ai_raw: { document_type: b.ai_type, document_subtype: b.ai_subtype, druh: b.ai_druh },
        }),
      })),
    };
  });

/**
 * Podklady pre hromadný príkaz na úhradu z označených nespracovaných dokladov
 * (IBAN, symboly, suma, splatnosť). Číta sa cez RLS prihláseného — cudzí
 * doklad sa nevráti.
 */
export const nespracovaneNaUhraduFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) =>
    z.object({ company_id: z.string().uuid(), ids: z.array(z.string().uuid()).min(1).max(500) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const supabase = context.supabase as any;
    const { data: rows, error } = await supabase
      .from("nespracovane_doklady")
      .select("id, druh, udaje, ai")
      .eq("company_id", data.company_id)
      .in("id", data.ids);
    if (error) throw new Error(error.message);
    const { naUhraduZNespracovaneho } = await import("./nespracovane");
    const { firmaNaPorovnanie, nesediNespracovany } = await import("./cudzia-faktura.server");
    const { DOVOD_CUDZIA } = await import("./cudzia-faktura");
    const firma = await firmaNaPorovnanie(supabase, data.company_id);
    const dnes = dnesBratislava();
    return ((rows ?? []) as any[]).map((r) => {
      const d = naUhraduZNespracovaneho(r, dnes);
      // Faktúra inej firmy sa z tejto firmy neplatí.
      return !d.dovod && nesediNespracovany(r, firma) ? { ...d, dovod: DOVOD_CUDZIA } : d;
    });
  });

/**
 * Výsledok nahratia do Nespracovaných: `id` nového záznamu, alebo `duplicita`
 * — rovnaký súbor už vo firme je (vtedy sa nič nezaložilo).
 */
type VysledokNahratia =
  | { id: string; duplicita: null; vKosi: boolean }
  | { id: null; duplicita: import("./duplicita-suboru").DuplicitaSuboru; vKosi: false };

export const nahrajNespracovaneFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) =>
    z
      .object({
        company_id: z.string().uuid(),
        nazov: z.string().min(1).max(255),
        mime: z.string().min(3).max(120),
        subor: z.string().min(16).max(21_000_000),
        /** Odkiaľ doklad prišiel — „apka" posiela jeden skener v mobilnej appke. */
        zdroj: z.enum(["nahratie", "apka"]).optional(),
        /** Nastavenie zo skenera (úhrada, kategória, zákazka, predkontácia, komentár). */
        predvolby: z
          .object({
            uhrada: z.string().max(20).optional(),
            kategoria: z.string().max(60).optional(),
            zakazka: z.string().max(60).optional(),
            predkontacia: z.string().max(30).optional(),
            poznamka: z.string().max(1000).optional(),
          })
          .partial()
          .optional()
          .nullable(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const bajty = Buffer.from(data.subor, "base64");
    if (!bajty.length) throw new Error("Súbor je prázdny.");
    if (bajty.length > 15 * 1024 * 1024) throw new Error("Súbor je väčší než 15 MB.");
    const { assertCompanyActive } = await import("./active-check.server");
    await assertCompanyActive(data.company_id);
    const { zalozNespracovany, vytazNespracovany } = await import("./nespracovane.server");
    const { jeDuplicitnySubor } = await import("./duplicita-suboru");
    try {
      const { id, vKosi } = await zalozNespracovany(context.supabase as any, {
        companyId: data.company_id,
        userId: context.userId,
        zdroj: data.zdroj ?? "nahratie",
        bajty,
        nazov: data.nazov,
        mime: data.mime,
        predvolby: data.predvolby ?? null,
      });
      // Vyťaženie trvá aj desiatky sekúnd — beží na pozadí, zoznam sa doptáva.
      void vytazNespracovany(id);
      return { id, duplicita: null, vKosi: Boolean(vKosi) } as VysledokNahratia;
    } catch (e) {
      // Ten istý súbor už vo firme je — nie chyba, odpoveď s odkazom na existujúci doklad.
      if (jeDuplicitnySubor(e)) return { id: null, duplicita: e.duplicita, vKosi: false } as VysledokNahratia;
      throw e;
    }
  });

export const detailNespracovanehoFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const supabase = context.supabase as any;
    const { data: r } = await supabase.from("nespracovane_doklady").select("*").eq("id", data.id).maybeSingle();
    if (!r) throw new Error("Doklad sa nenašiel — možno ho už niekto spracoval.");
    const { nacitajUdaje, udajeZAi } = await import("./nespracovane");
    const dnes = dnesBratislava();
    const ulozene = nacitajUdaje(r.udaje);
    let udaje = ulozene.dodavatel.nazov || ulozene.cislo || !r.ai ? ulozene : udajeZAi(r.ai, dnes);
    // Doklad o úhrade — bez rozpisu DPH, s údajmi úhrady (číslo faktúry, suma, deň, spôsob).
    if (r.druh === "uhrada") udaje = (await import("./nespracovane-uhrada")).udajePreUhradu(udaje, r.ai ?? null);
    // Starší doklad bez dátumu prijatia: kedy prišiel mail, inak kedy bol nahratý.
    if (!udaje.datumPrijatia) {
      const { predvolenePrijatie } = await import("./nespracovane.server");
      udaje.datumPrijatia = await predvolenePrijatie(supabase, r);
    }
    let url: string | null = null;
    if (r.file_path) {
      const { data: s } = await supabase.storage.from("nespracovane").createSignedUrl(r.file_path, 3600);
      url = s?.signedUrl ?? null;
    }
    const { nastaveniaNespracovanychFirmy } = await import("./nespracovane.server");
    const nastavenia = await nastaveniaNespracovanychFirmy(supabase, r.company_id);
    let predmetMailu: string | null = null;
    let odosielatelMailu: string | null = null;
    if (r.inbox_message_id) {
      const { data: m } = await supabase
        .from("inbox_messages")
        .select("subject, from_email")
        .eq("id", r.inbox_message_id)
        .maybeSingle();
      predmetMailu = m?.subject ?? null;
      odosielatelMailu = m?.from_email ? String(m.from_email).trim().toLowerCase() : null;
    }
    // Ďalší v poradí — po vytvorení sa dá rovno pokračovať (ak to firma nevypla).
    const { data: dalsi } = await supabase
      .from("nespracovane_doklady")
      .select("id")
      .eq("company_id", r.company_id)
      .neq("id", r.id)
      .lt("created_at", r.created_at)
      .order("created_at", { ascending: false })
      .limit(1);
    // Predošlý (novší) — šípka ‹ v hlavičke; zoznam je od najnovšieho.
    const { data: predosly } = await supabase
      .from("nespracovane_doklady")
      .select("id")
      .eq("company_id", r.company_id)
      .neq("id", r.id)
      .gt("created_at", r.created_at)
      .order("created_at", { ascending: true })
      .limit(1);
    const { varovaniaNespracovaneho } = await import("./nespracovane.server");
    const { data: firma } = await supabase
      .from("companies")
      .select("name, ico, ic_dph, dic, iban, povinne_polia_dokladu, country, vat_payer, vat_scheme")
      .eq("id", r.company_id)
      .maybeSingle();
    /*
      Firemné účty — podľa nich sa spozná vlastná vystavená faktúra aj cudzí
      IBAN prijatej (nastavenie „Automaticky určiť typ faktúry podľa firemných
      IBAN-ov"). Ručne zadané účty, napojené banky aj IBAN firmy. Číta sa cez RLS.
    */
    let vlastneUcty: { iban: string; nazov: string | null }[] = [];
    if (nastavenia.typPodlaIban) {
      const { uctyFirmy } = await import("./nespracovane-iban");
      const [{ data: ucty }, { data: banky }] = await Promise.all([
        supabase.from("company_bank_accounts").select("iban, name").eq("company_id", r.company_id),
        supabase.from("bank_accounts").select("iban, account_name, currency").eq("company_id", r.company_id),
      ]);
      const { mapaMienUctov, menoUctu } = await import("./meno-uctu");
      // Meno pripojeného účtu: vlastné z Firma → Bankové účty, inak z banky.
      const menaUctov = mapaMienUctov(
        (ucty ?? []) as { iban: string | null; name: string | null }[],
        (banky ?? []) as { iban: string | null }[],
      );
      vlastneUcty = uctyFirmy(
        ((ucty ?? []) as { iban: string | null; name: string | null }[]).map((x) => ({
          iban: x.iban ?? "",
          nazov: x.name,
        })),
        ((banky ?? []) as { iban: string | null; account_name: string | null; currency: string | null }[]).map(
          (x) => ({ iban: x.iban ?? "", nazov: menoUctu(x, menaUctov) }),
        ),
        firma?.iban ? [{ iban: firma.iban, nazov: null }] : [],
      ) as { iban: string; nazov: string | null }[];
    }
    const { doplnokZAi, polohyZAi } = await import("./polohy-ai");
    const ai = (r.ai ?? null) as Record<string, unknown> | null;
    // Odberateľ na doklade je iná firma — upozornenie s voľbami Zmazať / Uložiť aj tak / Presunúť.
    const { nesediNespracovany } = await import("./cudzia-faktura.server");
    const { firmaZRiadku } = await import("./cudzia-faktura");
    const odberatelNesedi = firma ? nesediNespracovany(r, firmaZRiadku(firma as any)) : null;
    /*
      Tá istá prijatá faktúra už v evidencii je — upozornenie s odkazom hneď
      pri otvorení (nie až po „Vytvoriť“), s voľbou zmazať z Nespracovaných.
    */
    const { duplicityNespracovanych } = await import("./nespracovane.server");
    const duplicita =
      (await duplicityNespracovanych(supabase, r.company_id, [{ id: r.id, druh: r.druh, udaje }]).catch(() => null))?.get(
        r.id,
      ) ?? null;
    /*
      Vlastná vystavená faktúra — návrh druhu a vystavená faktúra s rovnakým
      číslom (predvolená vo výbere „Priradiť k vystavenej faktúre“).
    */
    const { navrhyVydanych } = await import("./nespracovane-vydana.server");
    const vydana =
      (
        await navrhyVydanych(supabase, r.company_id, [{ id: r.id, druh: r.druh, udaje, ai: r.ai, file_name: r.file_name }]).catch(
          () => null,
        )
      )?.get(r.id) ?? null;
    /*
      Doklad o úhrade — údaje úhrady a prijaté faktúry, ku ktorým patrí
      (najlepšia zhoda predvolená vo výbere), aj pri inom druhu ako návrh.
    */
    const { navrhyUhrad } = await import("./nespracovane-uhrada.server");
    const uhrada =
      (
        await navrhyUhrad(supabase, r.company_id, [{ id: r.id, druh: r.druh, udaje, ai: r.ai, file_name: r.file_name }], {
          vzdy: true,
        }).catch(
          () => null,
        )
      )?.get(r.id) ?? null;
    /*
      Dá sa z dokladu založiť aj faktúra? Len keď súbor nesie samotnú faktúru
      (rozpis DPH, dodávateľ, dátum) — inak sa tlačidlo neponúkne a povie prečo.
    */
    let fakturaZUhrady: { mozno: boolean; dovod: string | null } | null = null;
    if (uhrada) {
      const { fakturaZDokladuUhrady } = await import("./nespracovane-uhrada");
      const z = fakturaZDokladuUhrady({
        ai: r.ai ?? null,
        uhrada: uhrada.uhrada,
        udajeFaktury: udajeZAi(r.ai ?? null, dnes, { krajina: (firma as any)?.country ?? null }),
      });
      fakturaZUhrady = z.ok ? { mozno: true, dovod: null } : { mozno: false, dovod: z.dovod };
    }
    const varovania = (await varovaniaNespracovaneho(supabase, r, udaje, firma)).filter(
      // Duplicitu prijatej ukazuje upozornenie s odkazom — text by ju zdvojil.
      // Pri doklade o úhrade je prijatá faktúra s rovnakým číslom práve tá, ku ktorej patrí.
      (v) => !((duplicita || r.druh === "uhrada") && v.startsWith("Prijatá faktúra ")),
    );
    return {
      odberatelNesedi,
      duplicita,
      vydana,
      uhrada,
      fakturaZUhrady,
      vlastneUcty,
      /** IBAN odberateľa z dokladu — firemný znamená, že faktúra je prijatá. */
      ibanOdberatela: typeof ai?.buyer_iban === "string" ? (ai.buyer_iban as string) : null,
      /** Kde AI údaje na doklade našla — zvýraznenie na obrázku a skene. */
      polohyAi: polohyZAi(ai),
      /** Údaje z AI len na zvýraznenie v náhľade (odberateľ, SWIFT, záloha…). */
      doplnokAi: doplnokZAi(ai) ?? null,
      /** Dátumy v cudzom tvare („Na doklade: 11/1/2026 (americký formát…)“) — kľúč = pole údajov. */
      poznamkyDatumov: (await import("./datum-dokladu")).poznamkyDatumovZAi(ai),
      povinne: (firma?.povinne_polia_dokladu ?? []) as string[],
      varovania,
      id: r.id as string,
      companyId: r.company_id as string,
      zdroj: r.zdroj as string,
      stav: r.stav as string,
      chyba: r.chyba as string | null,
      druh: (r.druh ?? null) as string | null,
      /** Údaje z vloženého ISDOC / ZUGFeRD / UBL, nie z AI. */
      zdrojUdajov: (r.ai?.zdroj_udajov ?? null) as "isdoc" | "zugferd" | "ubl" | null,
      inboxMessageId: (r.inbox_message_id ?? null) as string | null,
      subor: { url, nazov: r.file_name as string | null, mime: r.file_mime as string | null },
      udaje,
      dalsiId: nastavenia.dalsi ? ((dalsi?.[0]?.id as string | undefined) ?? null) : null,
      /* Šípky ‹ › v hlavičke — bez ohľadu na nastavenie „pokračovať ďalším“. */
      susedia: {
        predosly: (predosly?.[0]?.id as string | undefined) ?? null,
        dalsi: (dalsi?.[0]?.id as string | undefined) ?? null,
      },
      /** Kto doklad nahral a predmet mailu — podľa nich vyberajú pravidlá automatického účtovania. */
      createdBy: (r.created_by ?? null) as string | null,
      /** Kedy bol doklad nahratý — „Nahraté: …“ v detaile. */
      vytvorene: (r.created_at ?? null) as string | null,
      predmetMailu,
      /** Odosielateľ mailu a krajina firmy — tiež podmienky pravidiel. */
      odosielatelMailu,
      krajinaFirmy: ((firma as any)?.country ?? null) as string | null,
      /** Firma je neplatiteľ DPH — rozpis DPH sa nepýta ani nekontroluje (`neplatitel-dph.ts`). */
      neplatitelFirmy: jeNeplatitel(firma as any),
      nastavenia: {
        toleranciaCenty: nastavenia.toleranciaCenty,
        kontrolaSplatnosti: nastavenia.kontrolaSplatnosti,
        zauctovat: nastavenia.zauctovat,
        typPodlaIban: nastavenia.typPodlaIban,
      },
    };
  });

const UdajeVstup = z.record(z.string(), z.unknown());

export const ulozNespracovaneFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) =>
    z.object({ id: z.string().uuid(), druh: DRUH.nullable(), udaje: UdajeVstup }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const supabase = context.supabase as any;
    const { nacitajUdaje } = await import("./nespracovane");
    let udaje = nacitajUdaje(data.udaje);
    // Doklad o úhrade sa ukladá bez rozpisu DPH a položiek (nie je daňový doklad).
    if (data.druh === "uhrada") {
      const { data: zdroj } = await supabase.from("nespracovane_doklady").select("ai").eq("id", data.id).maybeSingle();
      udaje = (await import("./nespracovane-uhrada")).udajePreUhradu(udaje, (zdroj?.ai ?? null) as Record<string, unknown> | null);
    }
    const { data: r, error } = await supabase
      .from("nespracovane_doklady")
      .update({ druh: data.druh, udaje, updated_at: new Date().toISOString() })
      .eq("id", data.id)
      .select("id");
    if (error) throw new Error(error.message);
    if (!r?.length) throw new Error("Doklad sa nenašiel.");
    return { ok: true };
  });

/**
 * Prečíta doklad znova a doplní, čo v údajoch chýba (VS, IBAN, splatnosť,
 * adresa…). Vyplnené sa neprepisuje. Beží na pozadí, detail sa doptáva.
 */
export const docitajNespracovanyFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const supabase = context.supabase as any;
    const { data: r, error } = await supabase
      .from("nespracovane_doklady")
      .update({ stav: "cita", chyba: null })
      .eq("id", data.id)
      .not("file_path", "is", null)
      .select("id");
    if (error) throw new Error(error.message);
    if (!r?.length) throw new Error("Doklad nemá súbor, z ktorého by sa dalo čítať.");
    const { vytazNespracovany } = await import("./nespracovane.server");
    void vytazNespracovany(data.id);
    return { ok: true };
  });

export const vytvorZNespracovanehoFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) =>
    z
      .object({
        id: z.string().uuid(),
        druh: DRUH,
        udaje: UdajeVstup,
        /** Človek potvrdil, že možná duplicita (rovnaké číslo, iná suma či rok) nie je duplicita. */
        ajDuplicitu: z.boolean().optional(),
        /** Človek videl, že faktúra nepatrí firme (iný odberateľ), a ukladá ju aj tak. */
        ajCudziu: z.boolean().optional(),
        /**
         * Hromadné „Spracovať“ — údaje sú uložené (bez otvorenia detailu), návrh
         * zaúčtovania sa doplní do prázdnych polí ako v detaile a potvrdí sa.
         */
        doplnitNavrhAi: z.boolean().optional(),
        /**
         * Človek potvrdil oknom „DPH upravená ručne“ DPH riadku mimo
         * zaokrúhlenia (do hornej hranice). Posiela len detail po potvrdení.
         */
        potvrditOdchylkuDph: z.boolean().optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const supabase = context.supabase as any;
    // Vydaná faktúra sa nezakladá ako prijatá — priradí sa (alebo vytvorí) v detaile.
    if (data.druh === "vydana")
      throw new Error("Vydaná faktúra sa priraďuje k vystavenej faktúre — otvorte doklad a použite Priradiť k vystavenej faktúre.");
    // Doklad o úhrade nie je daňový doklad — priradí sa k prijatej faktúre v detaile.
    if (data.druh === "uhrada")
      throw new Error("Doklad o úhrade sa priraďuje k prijatej faktúre — otvorte doklad a použite Priradiť k faktúre ako doklad o úhrade.");
    const { nacitajUdaje, chybajuce, NAZVY_POLI } = await import("./nespracovane");
    const u = nacitajUdaje(data.udaje);
    const { data: r } = await supabase.from("nespracovane_doklady").select("*").eq("id", data.id).maybeSingle();
    if (!r) throw new Error("Doklad sa nenašiel — možno ho už niekto spracoval.");
    const { data: firma } = await supabase
      .from("companies")
      .select("povinne_polia_dokladu")
      .eq("id", r.company_id)
      .maybeSingle();
    const { nastaveniaNespracovanychFirmy } = await import("./nespracovane.server");
    const chyba = chybajuce(
      data.druh,
      u,
      firma?.povinne_polia_dokladu ?? [],
      await nastaveniaNespracovanychFirmy(supabase, r.company_id),
    );
    if (chyba.length) throw new Error(`Doplňte: ${chyba.map((k) => NAZVY_POLI[k] ?? k).join(", ")}.`);
    const { assertCompanyActive } = await import("./active-check.server");
    await assertCompanyActive(r.company_id);
    // Firma schvaľuje nespracované doklady — doklad z neho vznikne až po schválení.
    await (
      await import("./schvalovanie.server")
    ).overSchvalenie(
      r.company_id,
      "nespracovany",
      r.id,
      "Doklad čaká na schválenie — vytvoriť ho možno až po schválení.",
    );
    /*
      Tá istá prijatá faktúra už v evidencii je — kontroluje `vytvorDoklad`:
      duplicitu nevytvorí vôbec, možnú duplicitu (iná suma či rok) len po
      potvrdení `ajDuplicitu`.
    */
    /*
      Odberateľ na doklade je iná firma — bez výslovného „Uložiť aj tak“ sa
      prijatá faktúra nezaloží. Rozhranie podľa predpony chyby ukáže voľby.
    */
    if (!data.ajCudziu && (data.druh === "faktura" || data.druh === "zalohova" || data.druh === "danovy" || data.druh === "dobropis")) {
      const { nesediNespracovany, firmaNaPorovnanie } = await import("./cudzia-faktura.server");
      const { chybaCudzej } = await import("./cudzia-faktura");
      const n = nesediNespracovany({ ...r, druh: data.druh }, await firmaNaPorovnanie(supabase, r.company_id));
      if (n) throw new Error(chybaCudzej(n));
    }
    const { vytvorDoklad } = await import("./nespracovane.server");
    // „Zaúčtovať“ = potvrdenie návrhu AI, ako „Potvrdiť návrh“ v zaúčtovaní prijatej faktúry.
    return vytvorDoklad(supabase, context.userId, r, data.druh, u, {
      ajDuplicitu: data.ajDuplicitu,
      potvrditNavrhAi: true,
      doplnitNavrhAi: data.doplnitNavrhAi,
      potvrditOdchylkuDph: data.potvrditOdchylkuDph === true,
    });
  });

/** Do koša — dá sa obnoviť, kým sa kôš nevysype (súbor ostáva v úložisku). */
export const zmazNespracovaneFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const supabase = context.supabase as any;
    const { data: r } = await supabase.from("nespracovane_doklady").select("*").eq("id", data.id).maybeSingle();
    if (!r) throw new Error("Doklad sa nenašiel.");
    const { error: e1 } = await supabase.from("kos_dokladov").insert({
      company_id: r.company_id,
      druh: "nespracovany",
      zaznam_id: r.id,
      zaznam: r,
      vazby: {},
      popis:
        [r.udaje?.dodavatel?.nazov, r.udaje?.cislo].filter(Boolean).join(" · ") || r.file_name || "Nespracovaný doklad",
      zmazal: context.userId,
    });
    if (e1) throw new Error(e1.message);
    const { error } = await supabase.from("nespracovane_doklady").delete().eq("id", r.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/**
 * Nespracovaný bloček (zo skenera, appky či formulára) do Nespracovaných
 * dokladov, aby sa dal zaradiť rovnako ako všetko ostatné — naskenovaná
 * faktúra totiž vznikla ako bloček a človek jej druh musí vedieť zmeniť.
 * PDF sa navrhne ako faktúra, fotka ako bloček.
 *
 * Skutočný bloček (eKasa, český QR, druh bloček) sa nepresúva — v
 * Nespracovaných by sa dal prehodiť na faktúru. Vráti `{ id: null }` a
 * otvorí sa rovno detail bločku.
 */
export const blocekDoNespracovanychFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: e } = await (context.supabase as any)
      .from("expense_documents")
      .select("source, qr_raw, document_number, ai_raw")
      .eq("id", data.id)
      .maybeSingle();
    const { jeSkutocnyBlocek } = await import("./doklad-je-blocek");
    if (jeSkutocnyBlocek(e)) return { id: null as string | null };
    const { presunBlocekDoNespracovanych } = await import("./nespracovane.server");
    return presunBlocekDoNespracovanych(context.supabase as any, data.id, context.userId);
  });

/**
 * Prijatá faktúra späť do Nespracovaných — keď sa zle zaradila (iný druh,
 * patrí medzi bločky) a treba ju spracovať znova. Odovzdaná, zamknutá ani
 * spárovaná s platbou sa vrátiť nedá: párovanie aj zápis v účtovníctve by
 * sa stratili.
 */
export const prijataDoNespracovanychFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const supabase = context.supabase as any;
    const { data: p } = await supabase.from("purchase_invoices").select("*").eq("id", data.id).maybeSingle();
    if (!p || p.deleted_at) throw new Error("Faktúra sa nenašla.");
    if (p.exported_at) throw new Error("Faktúra je odovzdaná do účtovníctva — najprv ju vráťte z Pohody.");
    if (p.locked_at) throw new Error("Faktúra je zamknutá — najprv ju odomknite.");
    const { data: parovany } = await supabase
      .from("bank_transactions")
      .select("id")
      .eq("matched_purchase_invoice_id", p.id)
      .limit(1);
    if (parovany?.length) throw new Error("Faktúra je spárovaná s platbou — najprv zrušte párovanie.");

    const { udajeZPrijatej } = await import("./nespracovane");
    const { druh, udaje } = udajeZPrijatej(p);
    const id = crypto.randomUUID();
    let cesta: string | null = null;
    if (p.file_path) {
      const { data: subor } = await supabase.storage.from("purchase-invoices").download(p.file_path);
      if (subor) {
        const pripona = String(p.file_path).split(".").pop()?.toLowerCase().slice(0, 5) || "pdf";
        cesta = `${p.company_id}/${id}.${pripona}`;
        const up = await supabase.storage
          .from("nespracovane")
          .upload(cesta, new Uint8Array(await subor.arrayBuffer()), { contentType: p.file_mime ?? subor.type });
        if (up.error) throw new Error(`Súbor sa nepodarilo presunúť: ${up.error.message}`);
      }
    }
    const { error } = await supabase.from("nespracovane_doklady").insert({
      id,
      company_id: p.company_id,
      created_by: p.created_by ?? context.userId,
      zdroj: "nahratie",
      stav: "vytazene",
      druh,
      file_path: cesta,
      file_name: p.file_path ? String(p.file_path).split("/").pop() : null,
      file_mime: p.file_mime,
      file_size: p.file_size,
      // Odberateľ, ktorý nesedel na firmu, ide späť ako z AI — príznak sa vrátením nestratí.
      ai: p.odberatel_nesedi?.odberatel
        ? {
            buyer_name: p.odberatel_nesedi.odberatel.nazov ?? null,
            buyer_ico: p.odberatel_nesedi.odberatel.ico ?? null,
            buyer_dic: p.odberatel_nesedi.odberatel.dic ?? null,
            buyer_ic_dph: p.odberatel_nesedi.odberatel.ic_dph ?? null,
          }
        : null,
      udaje,
    });
    if (error) {
      if (cesta) await supabase.storage.from("nespracovane").remove([cesta]);
      throw new Error(error.message);
    }
    // Odtlačok súboru ide späť s ním — rovnaký súbor nahratý znova ukáže na tento záznam.
    {
      const { prenesOdtlacok } = await import("./nespracovane.server");
      await prenesOdtlacok(supabase, "nespracovane_doklady", id, p.subor_hash);
    }
    // Faktúra zmizne; keď na ňu niečo ešte odkazuje, ostane aspoň zmazaná.
    const { error: eDel } = await supabase.from("purchase_invoices").delete().eq("id", p.id);
    if (eDel) await supabase.from("purchase_invoices").update({ deleted_at: new Date().toISOString() }).eq("id", p.id);
    else if (p.file_path) await supabase.storage.from("purchase-invoices").remove([p.file_path]);
    return { id };
  });

/**
 * Hromadná úprava nespracovaných dokladov — druh, zákazka, stredisko,
 * činnosť, predkontácia a členenie DPH naraz pre viac dokladov. Prázdne
 * pole sa neprepisuje; doklady ostávajú v Nespracovaných.
 */
export const hromadneNespracovaneFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) =>
    z
      .object({
        company_id: z.string().uuid(),
        ids: z.array(z.string().uuid()).min(1).max(300),
        zmena: z.object({
          druh: DRUH.optional(),
          jobId: z.string().uuid().optional(),
          stredisko: z.string().trim().max(30).optional(),
          cinnost: z.string().trim().max(30).optional(),
          predkontacia: z.string().trim().max(30).optional(),
          clenenie: z.string().trim().max(30).optional(),
        }),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const supabase = context.supabase as any;
    const { data: rows, error } = await supabase
      .from("nespracovane_doklady")
      .select("id, druh, udaje, stav")
      .eq("company_id", data.company_id)
      .in("id", data.ids);
    if (error) throw new Error(error.message);
    const { hromadnaZmenaUdajov } = await import("./nespracovane");
    let zmenene = 0;
    for (const r of rows ?? []) {
      // Kým AI číta, údaje by prepísalo vyťaženie.
      if (r.stav === "cita") continue;
      const { error: e } = await supabase
        .from("nespracovane_doklady")
        .update({
          druh: data.zmena.druh ?? r.druh,
          udaje: hromadnaZmenaUdajov(r.udaje, data.zmena),
          updated_at: new Date().toISOString(),
        })
        .eq("id", r.id);
      if (e) throw new Error(e.message);
      zmenene++;
    }
    return { zmenene, preskocene: (rows ?? []).length - zmenene };
  });

/**
 * Iný doklad späť do Nespracovaných — keď sa zle zaradil (napr. doklad
 * o úhrade, ktorý je bloček). Súbor sa presunie a doklad sa prečíta znova
 * ako novo nahratý. Odovzdaný do účtovníctva sa vrátiť nedá.
 * (Jarmila 14. 12. 2026, Mirka 3. 12. 2026.)
 */
export const ostatnyDoNespracovanychFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const supabase = context.supabase as any;
    const { data: o } = await supabase
      .from("other_documents")
      .select("*, other_document_files(id, name, mime, size, position, path)")
      .eq("id", data.id)
      .maybeSingle();
    if (!o) throw new Error("Doklad sa nenašiel.");
    if (o.exported_at) throw new Error("Doklad je odovzdaný do účtovníctva — najprv ho vráťte z Pohody.");
    const { data: parovany } = await supabase
      .from("bank_transactions")
      .select("id")
      .eq("matched_other_document_id", o.id)
      .limit(1);
    if (parovany?.length) throw new Error("Doklad je spárovaný s pohybom v banke — najprv zrušte párovanie.");
    const subory = [...(o.other_document_files ?? [])].sort((a: any, b: any) => (a.position ?? 0) - (b.position ?? 0));
    const prvy = subory[0];
    const id = crypto.randomUUID();
    let cesta: string | null = null;
    if (prvy?.path) {
      const { data: subor } = await supabase.storage.from("other-docs").download(prvy.path);
      if (subor) {
        const pripona = String(prvy.path).split(".").pop()?.toLowerCase().slice(0, 5) || "pdf";
        cesta = `${o.company_id}/${id}.${pripona}`;
        const up = await supabase.storage
          .from("nespracovane")
          .upload(cesta, new Uint8Array(await subor.arrayBuffer()), { contentType: prvy.mime ?? subor.type });
        if (up.error) throw new Error(`Súbor sa nepodarilo presunúť: ${up.error.message}`);
      }
    }
    const { prazdneUdaje } = await import("./nespracovane");
    const udaje = prazdneUdaje();
    udaje.dodavatel.nazov = String(o.sender ?? "");
    udaje.vs = String(o.variable_symbol ?? "");
    udaje.poznamka = [o.note, o.subject].filter(Boolean).join("\n");
    const { error } = await supabase.from("nespracovane_doklady").insert({
      id,
      company_id: o.company_id,
      created_by: o.created_by ?? context.userId,
      zdroj: "nahratie",
      stav: cesta ? "cita" : "vytazene",
      file_path: cesta,
      file_name: prvy?.name ?? null,
      file_mime: prvy?.mime ?? null,
      file_size: prvy?.size ?? null,
      udaje,
    });
    if (error) {
      if (cesta) await supabase.storage.from("nespracovane").remove([cesta]);
      throw new Error(error.message);
    }
    // Prečíta sa znova ako novo nahratý — na pozadí, detail sa otvorí hneď.
    if (cesta) {
      const { vytazNespracovany } = await import("./nespracovane.server");
      void vytazNespracovany(id);
    }
    const { error: eDel } = await supabase.from("other_documents").delete().eq("id", o.id);
    if (eDel) throw new Error(`Doklad v Nespracovaných je, ale z Iných dokladov sa nezmazal: ${eDel.message}`);
    const cesty = subory.map((s: any) => s.path).filter(Boolean);
    if (cesty.length) await supabase.storage.from("other-docs").remove(cesty);
    return { id };
  });
