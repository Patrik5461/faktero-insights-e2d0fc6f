/*
  Nespracované doklady — serverová časť: uloženie súboru, vyťaženie AI
  a vytvorenie skutočného dokladu, keď ho človek zaradí.
*/

import {
  blocekZUdajov,
  nacitajUdaje,
  navrhDruhu,
  druhZNazvuSuboru,
  ostatnyZUdajov,
  prijataZUdajov,
  polozkyZauctovane,
  udajeZAi,
  doplnUdaje,
  jeDruhPrijatej,
  type DruhNespracovaneho,
  type DruhPrijatej,
  type PredvolbySkenu,
  type UdajeNespracovaneho,
} from "./nespracovane";
import { zdrojZauctovaniaPriVytvoreni } from "./nespracovane-nastavenia";
import { prenosNahratia } from "./kto-kedy";

import { dnesBratislava } from "@/lib/faktero/datum-vystavenia";
import { predvolenyDatumPrijatia } from "./datum-prijatia";
type Klient = any;
export const KOS_NESPRACOVANYCH = "nespracovane";

/** Nastavenia Nespracovaných dokladov firmy (`companies.uctovanie_nastavenia.nespracovane`). */
export async function nastaveniaNespracovanychFirmy(supabase: Klient, companyId: string) {
  const { nastaveniaNespracovanych } = await import("./nespracovane-nastavenia");
  const { data } = await supabase
    .from("companies")
    .select("uctovanie_nastavenia")
    .eq("id", companyId)
    .maybeSingle();
  return nastaveniaNespracovanych(data?.uctovanie_nastavenia);
}

/**
 * Voľby čítania dokladu cez AI podľa firmy — uprednostnená domáca mena
 * (`nespracovane.domacaMena`, predvolene zapnuté; SK EUR, CZ CZK).
 */
export async function volbyCitaniaFirmy(supabase: Klient, companyId: string) {
  const { nastaveniaNespracovanych } = await import("./nespracovane-nastavenia");
  const { menaPreVytazenie } = await import("./vytazenie-mena");
  const { data } = await supabase
    .from("companies")
    .select("country, uctovanie_nastavenia")
    .eq("id", companyId)
    .maybeSingle();
  const n = nastaveniaNespracovanych(data?.uctovanie_nastavenia);
  return {
    domacaMena: menaPreVytazenie(n.domacaMena, data?.country),
    predponyObjednavky: n.predponyObjednavky,
  };
}

/**
 * Rozpis DPH, ktorý neprešiel kontrolou, sa neuloží potichu: vytvorený doklad
 * dostane `na_kontrolu_at` s dôvodom a v detaile svieti upozornenie. Zvlášť
 * od zápisu dokladu — chýbajúci stĺpec nesmie zablokovať vytvorenie.
 */
async function oznacNaKontroluDph(
  supabase: Klient,
  tabulka: "purchase_invoices" | "expense_documents",
  id: string,
  companyId: string,
  u: UdajeNespracovaneho,
): Promise<void> {
  const { kontrolaSadziebUdajov } = await import("./nespracovane");
  const { popisChybRozpisu } = await import("./rozpis-dph-kontrola");
  const { firmaPreDph } = await import("./neplatitel-dph.server");
  const { jeNeplatitel } = await import("./uctovanie-agenda");
  const firma = await firmaPreDph(supabase, companyId);
  const krajina = (firma?.country as string | null | undefined) ?? null;
  // Neplatiteľ DPH: rozpis sa nekontroluje — doklad kvôli sadzbám na kontrolu nejde (17. 11.).
  const volby = { neplatitel: jeNeplatitel(firma) };
  /*
    Človek nesúlad vo formulári vedome potvrdil („Pokračovať aj tak“ / „Rozpis
    je správny“): na kontrolu nejde a vytvorený doklad nesie podpis potvrdenia,
    aby sa formulár prijatej faktúry či bločku nepýtal znova.
  */
  if (u.rozpisPotvrdeny) {
    const nepotvrdene = kontrolaSadziebUdajov({ ...u, rozpisPotvrdeny: false }, krajina, volby);
    if (nepotvrdene.ok) return;
    const { podpisRozpisu, riadkyUlozenehoDokladu } = await import("./rozpis-dph-kontrola");
    const stlpce =
      tabulka === "purchase_invoices"
        ? "vat_breakdown, amount_without_vat, vat_amount, amount_total"
        : "vat_breakdown, vat_rate, net_amount, vat_amount, total_amount, items";
    const { data: row } = await supabase.from(tabulka).select(stlpce).eq("id", id).maybeSingle();
    if (!row) return;
    const r: any = row;
    const { error } = await supabase
      .from(tabulka)
      .update({
        rozpis_dph_potvrdeny: {
          podpis: podpisRozpisu(
            riadkyUlozenehoDokladu(r),
            tabulka === "purchase_invoices" ? r.amount_total : r.total_amount,
          ),
          at: new Date().toISOString(),
          dovod: popisChybRozpisu(nepotvrdene),
        },
      } as any)
      .eq("id", id);
    if (error) console.warn(`[nespracovane] ${tabulka} potvrdenie rozpisu sa nezapísalo:`, error.message);
    return;
  }
  const k = kontrolaSadziebUdajov(u, krajina, volby);
  // Rozpis z Bločkov bol na kontrole (český QR: návrh 21 %) a človek ho nezmenil.
  const dovodZBlocku = volby.neplatitel ? null : u.kontrolaRozpisu?.trim() || null;
  if (k.ok && !dovodZBlocku) return;
  const { error } = await supabase
    .from(tabulka)
    .update({
      na_kontrolu_at: new Date().toISOString(),
      na_kontrolu_dovod: k.ok ? dovodZBlocku : popisChybRozpisu(k),
    } as any)
    .eq("id", id);
  if (error) console.warn(`[nespracovane] ${tabulka} na kontrolu sa nezapísalo:`, error.message);
}

/** Krajina firmy — podľa nej sa overujú sadzby rozpisu DPH z vyťaženia. */
async function krajinaFirmy(supabase: Klient, companyId: string | null | undefined): Promise<string | null> {
  if (!companyId) return null;
  const { data } = await supabase.from("companies").select("country").eq("id", companyId).maybeSingle();
  return (data as any)?.country ?? null;
}

/**
 * Vyťažené údaje po úprave podľa firmy (vypnuté položky, dodací list) a s
 * nastavením zo skenera — dopĺňa sa len to, čo doklad nepovedal.
 */
async function poNastaveniach(
  supabase: Klient,
  companyId: string,
  druh: DruhNespracovaneho | null,
  udaje: UdajeNespracovaneho,
  predvolby?: PredvolbySkenu | null,
  /** Odpoveď AI — hľadá sa v nej číslo objednávky podľa predpôn firmy. */
  ai?: Record<string, unknown> | null,
): Promise<UdajeNespracovaneho> {
  const { upravVytazeneUdaje, textyPreObjednavku } = await import("./nespracovane-nastavenia");
  let u = upravVytazeneUdaje(
    udaje,
    druh,
    await nastaveniaNespracovanychFirmy(supabase, companyId),
    textyPreObjednavku(ai),
  );
  const p = predvolby ?? u.predvolby;
  if (p && Object.values(p).some(Boolean)) {
    // Uplatní sa raz — „Dočítať z dokladu" neskôr neprepíše, čo človek medzitým zmenil.
    const { doplnZNastavenia } = await import("@/lib/mobile/sken-rozpoznanie");
    const { predvolby: _p, ...bez } = doplnZNastavenia(u, druh ?? "faktura", p);
    u = bez as UdajeNespracovaneho;
  }
  return u;
}

export function priponaSuboru(nazov: string | null | undefined, mime: string | null | undefined): string {
  const z = String(nazov ?? "").toLowerCase().split(".").pop() ?? "";
  if (/^[a-z0-9]{2,5}$/.test(z) && z !== String(nazov ?? "").toLowerCase()) return z;
  const m = String(mime ?? "");
  return m.includes("pdf") ? "pdf" : m.includes("png") ? "png" : m.includes("webp") ? "webp" : m.includes("heic") ? "heic" : "jpg";
}

/**
 * Predvolený dátum prijatia nespracovaného dokladu (Europe/Bratislava):
 * doklad z e-mailu — kedy mail prišiel (`inbox_messages.received_at`),
 * nahratý — kedy bol nahratý (`created_at`).
 */
export async function predvolenePrijatie(
  supabase: Klient,
  r: { created_at?: string | null; inbox_message_id?: string | null },
): Promise<string> {
  let mailPrijaty: string | null = null;
  if (r.inbox_message_id) {
    const { data: m } = await supabase
      .from("inbox_messages")
      .select("received_at")
      .eq("id", r.inbox_message_id)
      .maybeSingle();
    mailPrijaty = (m as any)?.received_at ?? null;
  }
  return predvolenyDatumPrijatia({ mailPrijaty, nahrane: r.created_at ?? null });
}

/**
 * Založí nespracovaný doklad so súborom. `ai` (už prečítané, napr. z mailu)
 * ho rovno vyťaží; bez neho ostane v stave „číta sa" a vyťaží ho `vytazNespracovany`.
 */
export async function zalozNespracovany(
  supabase: Klient,
  args: {
    companyId: string;
    userId: string | null;
    zdroj: "mail" | "nahratie" | "skener" | "apka" | "api";
    bajty: Buffer;
    nazov: string | null;
    mime: string;
    ai?: Record<string, unknown> | null;
    druh?: DruhNespracovaneho | null;
    poznamka?: string | null;
    inboxMessageId?: string | null;
    /** Nastavenie zo skenera v appke — platí aj pre doklad dokončený na webe. */
    predvolby?: PredvolbySkenu | null;
    /** Do firmy ho zaradil rozdeľovač (osobná adresa alebo nahratie bez výberu firmy). */
    cezRozdelovac?: boolean;
    /** Kedy doklad naozaj prišiel (napr. do rozdeľovača) — inak mail alebo teraz. */
    prijate?: string | null;
    /** Odtlačok súboru, ak ho volajúci už spočítal (`odtlacokSuboru`). */
    hash?: string | null;
    /** E-mail odosielateľa — podľa neho sa najprv skúsia uložené heslá k PDF. */
    odosielatel?: string | null;
  },
): Promise<{ id: string; udaje: UdajeNespracovaneho | null; vKosi?: boolean; zaheslovane?: boolean }> {
  /*
    Ten istý súbor (bajt po bajte) už vo firme je — v Nespracovaných alebo
    vytvorený z nich — druhýkrát sa nezaloží (duplicita-suboru.ts). Doklad
    v koši nahratie nezastaví, len sa to vráti volajúcemu.
  */
  const { odtlacokSuboru, najdiRovnakySubor } = await import("./duplicita-suboru.server");
  const hash = args.hash || odtlacokSuboru(args.bajty);
  const rovnaky = await najdiRovnakySubor(supabase, args.companyId, hash);
  if (rovnaky.duplicita) {
    const { DuplicitnySuborChyba } = await import("./duplicita-suboru");
    throw new DuplicitnySuborChyba(rovnaky.duplicita);
  }
  /*
    Zaheslované PDF (25. 11.): skúsia sa uložené heslá firmy. Odomknuté sa
    uloží už bez hesla a prečíta sa nanovo — prípadné čítanie volajúceho
    bežalo nad zaheslovaným súborom, takže z neho nič nemá. Neodomknuté
    počká v Nespracovaných s výzvou na heslo (CHYBA_ZAHESLOVANE).
  */
  let zaheslovane = false;
  let odomknute = false;
  const vytazeneOdVolajuceho = args.ai !== undefined;
  {
    const { jePdf, pripravPdf } = await import("./pdf-heslo.server");
    if (jePdf(args.mime, args.nazov, args.bajty)) {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const p = await pripravPdf(supabaseAdmin, args.companyId, args.bajty, { odosielatel: args.odosielatel });
      if (p.zaheslovane || p.odomknute) args = { ...args, ai: undefined };
      if (p.zmenene) args = { ...args, bajty: p.bajty };
      zaheslovane = p.zaheslovane;
      odomknute = p.odomknute;
    }
  }
  const id = crypto.randomUUID();
  const cesta = `${args.companyId}/${id}.${priponaSuboru(args.nazov, args.mime)}`;
  const up = await supabase.storage
    .from(KOS_NESPRACOVANYCH)
    .upload(cesta, args.bajty, { contentType: args.mime, upsert: false });
  if (up.error) throw new Error(`Súbor sa nepodarilo uložiť: ${up.error.message}`);
  const dnes = dnesBratislava();
  const vytazene = args.ai !== undefined;
  let udaje = vytazene
    ? udajeZAi(args.ai, dnes, { krajina: args.ai ? await krajinaFirmy(supabase, args.companyId) : null })
    : null;
  // Dátum prijatia: mail → kedy prišiel, nahratie → dnes (človek ho môže prepísať).
  const prijatie = args.prijate
    ? predvolenyDatumPrijatia({ nahrane: args.prijate })
    : await predvolenePrijatie(supabase, { inbox_message_id: args.inboxMessageId, created_at: new Date().toISOString() });
  if (udaje && !udaje.datumPrijatia) udaje.datumPrijatia = prijatie;
  if (udaje && args.poznamka) udaje.poznamka = [udaje.poznamka, args.poznamka].filter(Boolean).join("\n");
  const firmaNavrhu =
    !args.druh && vytazene && args.ai
      ? await (await import("./nespracovane-vydana.server")).firmaPreVydanu(supabase, args.companyId).catch(() => null)
      : null;
  const druh = args.druh ?? (vytazene ? navrhDruhu(args.ai, args.nazov, firmaNavrhu) : druhZNazvuSuboru(args.nazov));
  // Čo človek pri tomto dodávateľovi volil naposledy — len do prázdnych polí.
  if (udaje && args.ai) {
    const { doplnUcenim } = await import("./ucenie-z-oprav.server");
    udaje = await doplnUcenim(supabase, {
      companyId: args.companyId,
      druh,
      udaje,
      createdBy: args.userId,
      inboxMessageId: args.inboxMessageId,
    });
  }
  if (udaje) udaje = await poNastaveniach(supabase, args.companyId, druh, udaje, args.predvolby, args.ai);
  // Doklad o úhrade nie je daňový doklad — bez rozpisu DPH a položiek, s údajmi úhrady.
  if (udaje && druh === "uhrada") udaje = (await import("./nespracovane-uhrada")).udajePreUhradu(udaje, args.ai);
  // Ešte nevyťažený doklad: nastavenie zo skenera počká v údajoch na vyťaženie.
  const predvolby = args.predvolby && Object.values(args.predvolby).some(Boolean) ? args.predvolby : null;
  const { error } = await supabase.from("nespracovane_doklady").insert({
    id,
    company_id: args.companyId,
    created_by: args.userId,
    zdroj: args.zdroj,
    stav: zaheslovane ? "chyba" : vytazene ? (args.ai ? "vytazene" : "chyba") : "cita",
    chyba: zaheslovane
      ? (await import("./pdf-heslo.server")).CHYBA_ZAHESLOVANE
      : vytazene && !args.ai
        ? "Z dokladu sa nič nedalo prečítať — doplňte údaje ručne."
        : null,
    druh,
    file_path: cesta,
    file_name: args.nazov,
    file_mime: args.mime,
    file_size: args.bajty.length,
    ai: args.ai ?? null,
    udaje: udaje ?? { ...(predvolby ? { predvolby } : {}), datumPrijatia: prijatie },
    inbox_message_id: args.inboxMessageId ?? null,
    cez_rozdelovac: !!args.cezRozdelovac,
  });
  if (error) {
    await supabase.storage.from(KOS_NESPRACOVANYCH).remove([cesta]);
    throw new Error(error.message);
  }
  // Zvlášť, aby chýbajúci stĺpec (pred migráciou) nezablokoval nahratie.
  await prenesOdtlacok(supabase, "nespracovane_doklady", id, hash);
  /*
    Odomknuté uloženým heslom: volajúci si myslí, že doklad už prečítal (alebo
    ho prečíta sám) — prečítanie odomknutého súboru spustíme tu. Volajúci, čo
    vyťaženie spúšťa sám, ho spustí znova len nad stavom „cita“, nič sa nezdvojí.
  */
  if (odomknute && vytazeneOdVolajuceho) void vytazNespracovany(id);
  return { id, udaje, ...(rovnaky.vKosi ? { vKosi: true } : {}), ...(zaheslovane ? { zaheslovane: true } : {}) };
}

/** E-mail odosielateľa správy, z ktorej doklad prišiel (pre výber uloženého hesla k PDF). */
export async function odosielatelSpravy(admin: any, inboxMessageId: string | null | undefined): Promise<string | null> {
  if (!inboxMessageId) return null;
  const { data } = await admin.from("inbox_messages").select("from_email").eq("id", inboxMessageId).maybeSingle();
  const v = (data as any)?.from_email ?? null;
  const m = String(v ?? "").match(/[^\s<>"]+@[^\s<>"]+/);
  return m ? m[0].toLowerCase() : null;
}

/** Vyťaží nespracovaný doklad cez AI (beží na pozadí, po odpovedi klientovi). */
/**
 * Prijatá zálohová faktúra, ktorú odpočet zálohy na faktúre zúčtováva: číslo
 * (alebo VS) z dokladu, ten istý dodávateľ (IČO, IČ DPH, názov), tá istá
 * firma. Zálohová, ktorú už zúčtováva iná faktúra, sa nepoužije znova.
 */
export async function najdiZalohovuPrijatu(
  supabase: any,
  companyId: string,
  u: Pick<UdajeNespracovaneho, "zalohaCislo" | "dodavatel">,
  /**
   * `faktura` (predvolené) — zálohu zúčtováva vyúčtovacia faktúra; obsadená je
   * zálohová, ktorú už zúčtováva iná faktúra. `danovy` — daňový doklad
   * k platbe; obsadená je zálohová, ku ktorej už iný daňový doklad je.
   */
  pre: "faktura" | "danovy" = "faktura",
): Promise<string | null> {
  try {
    const { najdiZalohovuPodlaCisla, dodavatelZalohySedi } = await import("./odpocet-zalohy-vytazenie");
    const { data } = await supabase
      .from("purchase_invoices")
      .select("id, invoice_number, variable_symbol, supplier_ico, supplier_ic_dph, supplier_name")
      .eq("company_id", companyId)
      .eq("type", "proforma")
      .is("deleted_at", null)
      .order("issue_date", { ascending: false })
      .limit(500);
    const odDodavatela = ((data ?? []) as any[]).filter((z) => dodavatelZalohySedi(z, u.dodavatel));
    const zaloha = najdiZalohovuPodlaCisla(String(u.zalohaCislo ?? ""), odDodavatela);
    if (!zaloha) return null;
    const { data: obsadena } = await supabase
      .from("purchase_invoices")
      .select("id, type")
      .eq("company_id", companyId)
      .eq("advance_invoice_id", zaloha.id)
      .is("deleted_at", null)
      .limit(50);
    // Daňový doklad k platbe zálohu nevyúčtováva — vyúčtovacej faktúre ju neobsadí (a naopak).
    const { jePrijatyDanovyDoklad } = await import("./prijaty-danovy-doklad");
    const obsadzuje = ((obsadena ?? []) as any[]).some((x) =>
      pre === "danovy" ? jePrijatyDanovyDoklad(x) : !jePrijatyDanovyDoklad(x),
    );
    return obsadzuje ? null : zaloha.id;
  } catch (e: any) {
    console.warn("[nespracovane] zálohovú faktúru sa nepodarilo dohľadať:", e?.message ?? e);
    return null;
  }
}

export async function vytazNespracovany(id: string): Promise<void> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: r } = await supabaseAdmin
    .from("nespracovane_doklady")
    .select("id, company_id, created_by, created_at, inbox_message_id, file_path, file_mime, file_name, druh, udaje, ai, zdroj")
    .eq("id", id)
    .maybeSingle();
  if (!r?.file_path) return;
  try {
    // Cestu vie člen firmy prepísať a tu sa sťahuje servisným kľúčom — cudzí súbor nečítať.
    const { cestaPatriFirme } = await import("./cesta-firmy");
    if (!cestaPatriFirme(r.file_path, r.company_id)) throw new Error("Súbor nepatrí k tejto firme.");
    const { data: subor, error } = await supabaseAdmin.storage.from(KOS_NESPRACOVANYCH).download(r.file_path);
    if (error || !subor) throw new Error("Súbor sa nepodarilo načítať.");
    let bajty: Buffer = Buffer.from(await subor.arrayBuffer());
    {
      const { jePdf, pripravPdf, CHYBA_ZAHESLOVANE } = await import("./pdf-heslo.server");
      if (jePdf(r.file_mime, r.file_name, bajty)) {
        const p = await pripravPdf(supabaseAdmin, r.company_id, bajty, {
          odosielatel: await odosielatelSpravy(supabaseAdmin, r.inbox_message_id),
        });
        if (p.zaheslovane) {
          await supabaseAdmin
            .from("nespracovane_doklady")
            .update({ stav: "chyba", chyba: CHYBA_ZAHESLOVANE, updated_at: new Date().toISOString() })
            .eq("id", id);
          return;
        }
        if (p.odomknute) {
          // Uložené heslo sedelo — súbor sa nahradí odomknutým, aby išiel aj náhľad.
          await supabaseAdmin.storage
            .from(KOS_NESPRACOVANYCH)
            .upload(r.file_path, p.bajty, { contentType: r.file_mime ?? "application/pdf", upsert: true });
          await supabaseAdmin.from("nespracovane_doklady").update({ file_size: p.bajty.length }).eq("id", id);
        }
        bajty = p.bajty;
      }
    }
    const { precitajDoklad } = await import("./mail-prijem.server");
    const ai = await precitajDoklad(
      bajty.toString("base64"),
      r.file_mime ?? "application/pdf",
      r.company_id ? await volbyCitaniaFirmy(supabaseAdmin, r.company_id) : null,
      {
        ucel: "nespracovane",
        firma: r.company_id ?? null,
        // Deň prijatia — podľa neho sa posúdi dátum v nejednoznačnom tvare (11/1/2026).
        prijate: nacitajUdaje(r.udaje).datumPrijatia || (r.created_at ? String(r.created_at).slice(0, 10) : null),
      },
    );
    const dnes = dnesBratislava();
    const povodne = nacitajUdaje(r.udaje);
    // Dodávateľ = táto firma (alebo jej IBAN) → vlastná vystavená faktúra, nie prijatá.
    const firmaNavrhu =
      r.druh || !r.company_id
        ? null
        : await (await import("./nespracovane-vydana.server")).firmaPreVydanu(supabaseAdmin, r.company_id).catch(() => null);
    /*
      Keď sa nič neprečítalo a doklad už údaje má (prenos z Doklada), druh sa
      nehádá — inak by z neho bola „faktúra“ len preto, že AI neodpovedala.
    */
    /*
      Prenos z Doklada dáva druh podľa Doklada (často „faktúra“ aj pri bločku).
      Keď AI z obrázka jasne vidí bloček, platí bloček (Jarmila 16. 12. 2026,
      český OMV „Daňový doklad“ v MaxiTickete).
    */
    const blocekZAi = (ai as any)?.document_type === "faktura" && (ai as any)?.document_subtype === "blocek";
    /*
      Jarmila 16. 12. 2026: keď AI jasne vidí iný doklad (výzva, list, zmluva),
      má prednosť pred automaticky nastavenou „faktúrou“ (prenos z Doklada,
      nahratie medzi prijaté, e-mail); keď si AI nie je istá („neviem“),
      druh ostane prázdny a vyberie ho účtovník.
    */
    const aiTyp = String((ai as any)?.document_type ?? "");
    const automatickyDruh = ["import", "nahratie", "mail"].includes(String(r.zdroj ?? ""));
    const druh =
      r.zdroj === "import" && r.druh === "faktura" && blocekZAi
        ? "blocek"
        : automatickyDruh && (r.druh === "faktura" || r.druh === "vydana") && aiTyp === "ostatny"
          ? "ostatny"
          : !r.druh && aiTyp === "neviem"
            ? null
            : r.druh ?? (ai || !(povodne.dodavatel.nazov || povodne.cislo) ? navrhDruhu(ai, r.file_name, firmaNavrhu) : null);
    // Čo už človek vyplnil (napr. druh z appky), sa neprepisuje.
    const nove = udajeZAi(ai, dnes, { krajina: await krajinaFirmy(supabaseAdmin, r.company_id) });
    let udaje = povodne.dodavatel.nazov || povodne.cislo ? doplnUdaje(povodne, nove) : nove;
    /*
      Doklado posiela sumu dokladu v cudzej mene prepočítanú na eurá, kým
      rozpis DPH z obrázka je v mene dokladu — súčet potom nesedí (Jarmila
      16. 12. 2026, OMV 2 545,10 Kč vs. 115,42 €). Pri prenose z Doklada,
      keď AI vidí inú menu a sumu zjavne prepočítanú (aspoň 10× väčšiu),
      platí mena a suma z dokladu; kurz si Faktero doplní samo.
    */
    {
      const aiMena = String((ai as any)?.currency ?? "").toUpperCase();
      const aiSuma = Number((ai as any)?.amount_total);
      const nasaSuma = Number(udaje.celkom);
      if (
        r.zdroj === "import" &&
        aiMena &&
        aiMena !== String(udaje.mena ?? "EUR").toUpperCase() &&
        Number.isFinite(aiSuma) &&
        aiSuma > 0 &&
        Number.isFinite(nasaSuma) &&
        nasaSuma > 0 &&
        aiSuma >= nasaSuma * 10
      )
        udaje = { ...udaje, mena: aiMena, celkom: aiSuma };
    }
    /*
      Naučené z predchádzajúcich dokladov dodávateľa — len do prázdnych polí.
      Firma je z riadka dokladu, nie z požiadavky (beží cez supabaseAdmin).
    */
    if (r.company_id) {
      const { doplnUcenim } = await import("./ucenie-z-oprav.server");
      udaje = await doplnUcenim(supabaseAdmin, {
        companyId: r.company_id,
        druh,
        udaje,
        createdBy: r.created_by ?? null,
        inboxMessageId: r.inbox_message_id ?? null,
      });
      // Nastavenia firmy a nastavenie zo skenera (uložené pri nahratí).
      udaje = await poNastaveniach(supabaseAdmin, r.company_id, druh as DruhNespracovaneho | null, udaje, povodne.predvolby, ai);
    }
    if (!udaje.datumPrijatia) udaje.datumPrijatia = povodne.datumPrijatia || (await predvolenePrijatie(supabaseAdmin, r));
    // Doklad o úhrade nie je daňový doklad — bez rozpisu DPH a položiek, s údajmi úhrady.
    if (druh === "uhrada")
      udaje = (await import("./nespracovane-uhrada")).udajePreUhradu(udaje, (ai ?? r.ai ?? null) as Record<string, unknown> | null);
    await supabaseAdmin
      .from("nespracovane_doklady")
      .update({
        ai: (ai ?? r.ai ?? null) as any,
        stav: ai || r.ai || povodne.cislo || povodne.dodavatel.nazov ? "vytazene" : "chyba",
        chyba: ai || r.ai || povodne.cislo || povodne.dodavatel.nazov ? null : "Z dokladu sa nič nedalo prečítať — doplňte údaje ručne.",
        druh,
        udaje: udaje as any,
        updated_at: new Date().toISOString(),
      })
      .eq("id", id);
    // Poistka: bloček z appky s UID eKasy na fotke ide rovno do Bločkov (Patrik 16. 12. 2026).
    if (r.zdroj === "apka" && druh === "blocek") await qrPoistkaZAppky(id).catch((e) =>
      console.error("[nespracovane] poistka QR bločku:", (e as Error)?.message ?? e),
    );
  } catch (e: any) {
    await supabaseAdmin
      .from("nespracovane_doklady")
      .update({ stav: "chyba", chyba: String(e?.message ?? e).slice(0, 300) })
      .eq("id", id);
  }
}

/**
 * Poistka pre bločky z appky (Timotea/Patrik 16. 12. 2026): appka niekedy QR
 * kód na fotke neprečíta (iPhone, malý kód) a bloček pošle ako fotku do
 * Nespracovaných. Keď AI z fotky prečíta UID eKasy, overí sa vo Finančnej
 * správe (suma musí sedieť) a bloček sa uloží rovno do Bločkov ako QR
 * bloček — rovnako, ako keby appka QR prečítala. Firma s „QR bločky do
 * Nespracovaných“ ostáva bez zmeny; duplicita alebo chyba nechá doklad
 * v Nespracovaných, ako doteraz.
 */
export async function qrPoistkaZAppky(id: string): Promise<"presunuty" | "nie"> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: r } = await supabaseAdmin.from("nespracovane_doklady").select("*").eq("id", id).maybeSingle();
  if (!r || (r as any).zdroj !== "apka" || (r as any).druh !== "blocek" || !(r as any).company_id) return "nie";
  const uid = String(((r as any).ai as any)?.ekasa_uid ?? "").match(/O-[0-9A-F]{32}/i)?.[0]?.toUpperCase();
  if (!uid) return "nie";
  const { data: firma } = await supabaseAdmin
    .from("companies")
    .select("qr_blocky_do_nespracovanych")
    .eq("id", (r as any).company_id)
    .maybeSingle();
  if ((firma as any)?.qr_blocky_do_nespracovanych) return "nie";
  const { processEkasaQr } = await import("./ekasa-decoder.server");
  const fs = await processEkasaQr(uid);
  if (!fs.ok || fs.source !== "ekasa") return "nie";
  const u = nacitajUdaje((r as any).udaje);
  const sumaFs = Number((fs.data as any)?.suma);
  const sumaDokladu = Number(u.celkom ?? u.celkomDokladu);
  if (!Number.isFinite(sumaFs) || !Number.isFinite(sumaDokladu) || Math.abs(sumaFs - sumaDokladu) > 0.05) return "nie";
  const autor = (r as any).created_by as string | null;
  if (!autor) return "nie";
  let vysledok: { id: string; agenda: string };
  try {
    vysledok = (await vytvorDoklad(supabaseAdmin as any, autor, r as any, "blocek", u)) as any;
  } catch (e) {
    // Duplicita, uzávierka či chýbajúci údaj — doklad ostáva v Nespracovaných ako doteraz.
    console.info("[nespracovane] poistka QR bločku nevytvorila bloček:", (e as Error)?.message ?? e);
    return "nie";
  }
  if (vysledok?.agenda === "doklad" && vysledok.id)
    await supabaseAdmin.from("expense_documents").update({ qr_raw: uid, source: "qr" } as any).eq("id", vysledok.id);
  return "presunuty";
}

const ZDROJ_PRIJATEJ: Record<string, string> = {
  mail: "mail",
  nahratie: "nahrate",
  skener: "nahrate",
  apka: "nahrate",
  api: "import",
  efaktura: "efaktura",
};
const ZDROJ_BLOCKU: Record<string, string> = {
  mail: "upload",
  nahratie: "upload",
  skener: "upload",
  apka: "photo",
  api: "import",
};

/**
 * Z nespracovaného dokladu vytvorí skutočný doklad podľa druhu, presunie
 * súbor do kbelíka cieľovej agendy a nespracovaný záznam zmaže. Píše sa cez
 * klienta prihláseného — RLS a obmedzenia rolí platia ako pri ručnom zápise.
 */
/**
 * Prijatá zálohová faktúra pre daňový doklad k platbe: vybraná človekom
 * (`zalohaId` — len zálohová tej istej firmy), inak podľa čísla zálohovej
 * na doklade a dodávateľa (`najdiZalohovuPrijatu`).
 */
async function zalohovaPreDanovy(
  supabase: any,
  companyId: string,
  u: Pick<UdajeNespracovaneho, "zalohaId" | "zalohaCislo" | "dodavatel">,
): Promise<string | null> {
  const id = String(u.zalohaId ?? "").trim();
  if (/^[0-9a-f-]{36}$/i.test(id)) {
    const { data } = await supabase
      .from("purchase_invoices")
      .select("id")
      .eq("id", id)
      .eq("company_id", companyId)
      .eq("type", "proforma")
      .is("deleted_at", null)
      .maybeSingle();
    return data?.id ?? null;
  }
  return u.zalohaCislo ? najdiZalohovuPrijatu(supabase, companyId, u, "danovy") : null;
}

export async function vytvorDoklad(
  supabase: Klient,
  userId: string,
  r: Record<string, any>,
  druh: DruhNespracovaneho,
  u: UdajeNespracovaneho,
  /**
   * `ajDuplicitu` — človek potvrdil, že možná duplicita (iná suma či rok) nie je duplicita.
   * `potvrditNavrhAi` — človek klikol „Zaúčtovať“: návrh AI vo formulári je potvrdený.
   * `doplnitNavrhAi` — hromadné spracovanie: návrh (pamäť / AI) sa najprv doplní do
   *   prázdnych polí, ako by ho ukázal detail, a potom sa potvrdí.
   * `potvrditOdchylkuDph` — človek v okne „DPH upravená ručne“ potvrdil DPH
   *   riadku mimo zaokrúhlenia (ako na doklade dodávateľa). Len z UI, nikdy
   *   automaticky; bez neho odchýlka ostane chybou.
   */
  volby: { ajDuplicitu?: boolean; potvrditNavrhAi?: boolean; doplnitNavrhAi?: boolean; potvrditOdchylkuDph?: boolean } = {},
): Promise<{
  agenda: "prijata" | "doklad" | "ostatny";
  id: string;
  zauctovana?: boolean;
  cudzia?: boolean;
  duplicita?: boolean;
}> {
  const dnes = dnesBratislava();
  const teraz = new Date().toISOString();
  let bajty: Uint8Array | null = null;
  if (r.file_path) {
    const { data: subor } = await supabase.storage.from(KOS_NESPRACOVANYCH).download(r.file_path);
    if (subor) bajty = new Uint8Array(await subor.arrayBuffer());
  }
  const mime = r.file_mime ?? "application/pdf";
  const pripona = priponaSuboru(r.file_name, mime);
  // Predmet mailu a kto doklad nahral — podľa nich vedia zaúčtovať pravidlá.
  let predmetMailu: string | null = null;
  if (r.inbox_message_id) {
    const { data: m } = await supabase.from("inbox_messages").select("subject").eq("id", r.inbox_message_id).maybeSingle();
    predmetMailu = m?.subject ?? null;
  }
  const autor = prenosNahratia(r, userId).created_by ?? userId;
  /*
    Kedy bol doklad nahratý — vytvorený doklad si nesie čas nahratia
    nespracovaného, nie čas, keď niekto klikol Vytvoriť (ten je `spracovane_at`
    / `processed_at`). Kto ho nahral, nesie `created_by` (autor).
  */
  const nahraneAt = prenosNahratia(r).nahrane_at;

  /*
    Učenie z opráv: naučené hodnoty, ktoré človek nechal tak, v poliach
    ručného pravidla sa vyprázdnia — spúšťač `faktero_uplatni_pravidlo`
    dopĺňa len prázdne polia a pravidlo má mať prednosť.
  */
  const ucenie = await import("./ucenie-z-oprav.server");
  const { jeDruhUcenia, volbyZUdajov, hodnotaPola } = await import("./ucenie-z-oprav");
  /*
    „Zaúčtovať“ = potvrdenie návrhu AI (Patrik 18. 11.: AUTOGLAS 260101873
    vznikla bez predkontácie, hoci formulár návrh ukazoval). Bez potvrdenia
    (iné cesty) nepotvrdený návrh do dokladu nejde — prenesie sa
    k vytvorenému dokladu, kde ho človek potvrdí.
  */
  const { udajeNaZapisDokladu, doplnNavrhDoUdajov } = await import("./ai-predkontacia");
  if (volby.potvrditNavrhAi && volby.doplnitNavrhAi && !u.navrhAi && ["faktura", "zalohova", "dobropis", "blocek"].includes(druh)) {
    try {
      const ai = await import("./ai-predkontacia.server");
      const v = await ai.navrhNespracovaneho(
        supabase,
        { ...r, druh, udaje: u },
        await ai.nacitajKontext(supabase, r.company_id),
        userId,
      );
      if (v.stav === "navrh") u = doplnNavrhDoUdajov(u, v.polia, v.dovod);
    } catch {
      /* Návrh je doplnok — doklad sa vytvorí aj bez neho. */
    }
  }
  const naZapis = udajeNaZapisDokladu(u, Boolean(volby.potvrditNavrhAi));
  const nepotvrdeneNavrhy = naZapis.nepotvrdene;
  u = naZapis.udaje;
  if (jeDruhUcenia(druh))
    u = await ucenie.pripravNaZapis(supabase, { companyId: r.company_id, druh, udaje: u, createdBy: autor, predmetMailu });

  const nastavenia = await nastaveniaNespracovanychFirmy(supabase, r.company_id);
  /*
    Neplatiteľ DPH si daň neodpočíta — prijatý doklad ide vždy bez odpočtu
    (aj keď pravidlo hovorí inak); databáza to stráži aj spúšťačom.
  */
  const neplatitel = await (await import("./neplatitel-dph.server")).firmaJeNeplatitel(supabase, r.company_id);
  const bezOdpoctu = neplatitel ? { odpocet: false } : {};
  if (neplatitel) u = (await import("./neplatitel-dph")).doplnRozpisNeplatitela(u, true);
  /*
    Malý rozdiel položiek oproti sume (tolerancia firmy) doplní vyrovnávacia
    položka, aby export sedel na cent. Hotovostné zaokrúhlenie na 5 centov
    rieši export bločku sám (predkontácia pre zaokrúhlenie).
  */
  {
    const { rozdielPoloziek, rozdielVTolerancii, vyrovnajPolozky } = await import("./nespracovane");
    const rozdiel = rozdielPoloziek(u);
    const hotovostne = u.platba === "hotovost" && rozdiel && Math.abs(rozdiel.rozdiel) <= 0.02;
    if (rozdiel && !hotovostne && rozdielVTolerancii(u, nastavenia)) u = vyrovnajPolozky(u);
  }

  /*
    Pravidlo automatického účtovania zvolené pri spracovaní (alebo doplnené podľa
    dodávateľa). Doklad ho dostane rovno — spúšťač by inak vzal prvé zhodné
    pravidlo, nie to, ktoré človek vybral. Odpočet a poznámku pravidla
    doplníme tu, ako by to urobil spúšťač.
  */
  let pravidlo: Record<string, any> | null = null;
  if (u.pravidloId && /^[0-9a-f-]{36}$/i.test(u.pravidloId) && druh !== "ostatny") {
    const { data: p } = await supabase
      .from("pravidla_uctovania")
      .select("id, odpocet, poznamka, aktivne, pokladna, rozuctovanie")
      .eq("id", u.pravidloId)
      .eq("company_id", r.company_id)
      .maybeSingle();
    pravidlo = p?.aktivne ? p : null;
  }
  const zPravidla = async (
    riadok: { note?: string | null; issue_date?: string | null; odpocet?: boolean },
    blocek = false,
  ) => {
    if (!pravidlo) return {};
    const { premennePoznamky } = await import("./pravidla-uctovania");
    const pozn = premennePoznamky(String(pravidlo.poznamka ?? ""), riadok.issue_date ?? null).trim();
    const note = String(riadok.note ?? "");
    return {
      pravidlo_id: pravidlo.id as string,
      ...(typeof pravidlo.odpocet === "boolean" ? { odpocet: pravidlo.odpocet } : {}),
      ...(pozn && !note.includes(pozn) ? { note: [note.trim(), pozn].filter(Boolean).join(" ") } : {}),
      // Rozúčtovanie pomerom a pokladňa bločku — spúšťač ich pri zvolenom pravidle nedoplní.
      ...(pravidlo.rozuctovanie ? { rozuctovanie: pravidlo.rozuctovanie } : {}),
      ...(blocek && String(pravidlo.pokladna ?? "").trim() ? { pohoda_pokladna: String(pravidlo.pokladna).trim() } : {}),
    };
  };

  /*
    Rozpis DPH, ktorý človek v Nespracovaných opravil oproti vyťaženiu, nesie
    príznak ručnej úpravy — opravný skript ho neprepíše. Spúšťač
    `faktero_rucna_uprava_dph` stráži len UPDATE, preto sa nastavuje tu.
  */
  const rucnaUprava = await (async () => {
    if (druh === "ostatny") return {};
    const { rozpisUpravenyClovekom } = await import("./nespracovane");
    const upraveny = rozpisUpravenyClovekom(u, r.ai ?? null, dnes, await krajinaFirmy(supabase, r.company_id));
    return upraveny ? { rucne_upravene_at: teraz, rucne_upravil: userId } : {};
  })();

  let vysledok: {
    agenda: "prijata" | "doklad" | "ostatny";
    id: string;
    zauctovana?: boolean;
    cudzia?: boolean;
    duplicita?: boolean;
  };
  if (jeDruhPrijatej(druh)) {
    const danovy = druh === "danovy";
    const zakl = prijataZUdajov(druh, { ...u, datumPrijatia: u.datumPrijatia || (await predvolenePrijatie(supabase, r)) }, dnes);
    /*
      Tá istá faktúra už v evidencii je (rovnaké číslo, dodávateľ, suma aj
      rok) — druhýkrát sa nevytvorí ani na „Vytvoriť aj tak“; nespracovaný
      ostáva, kým ho človek nezmaže (Patrik 4. 11.: MOKOŠÁK 1126817 prišla
      mailom po importe). Rovnaké číslo s inou sumou či z iného roka len
      upozorní — po potvrdení „Nie je duplicita“ (`ajDuplicitu`) sa vytvorí.
    */
    {
      const { overUlozeniePrijatej } = await import("./duplicita-zauctovania.server");
      await overUlozeniePrijatej(supabase, r.company_id, { ...zakl, status: "received" }, { ajMoznu: volby.ajDuplicitu });
    }
    // DPH len po zákonných sadzbách (dph-pravidlo.ts) — skôr, než sa nahrá súbor.
    {
      const { strazDphZapisu } = await import("./dph-pravidlo.server");
      await strazDphZapisu(supabase, r.company_id, "purchase_invoices", { ...zakl, status: "received" }, undefined, {
        potvrditOdchylkuDph: volby.potvrditOdchylkuDph === true,
      });
    }
    // Odpočet zálohy na faktúre — väzba na prijatú zálohovú faktúru podľa čísla z dokladu.
    /*
      Daňový doklad k platbe: zálohová, ktorú človek vybral (overí sa, že je
      zálohová tej istej firmy), inak podľa čísla zálohovej z dokladu.
    */
    const zalohovaId =
      druh === "faktura" && zakl.advance_amount && u.zalohaCislo
        ? await najdiZalohovuPrijatu(supabase, r.company_id, u)
        : danovy
          ? await zalohovaPreDanovy(supabase, r.company_id, u)
          : null;
    const cesta = bajty ? `${r.company_id}/${crypto.randomUUID()}.${pripona}` : null;
    if (cesta && bajty) {
      const up = await supabase.storage.from("purchase-invoices").upload(cesta, bajty, { contentType: mime });
      if (up.error) throw new Error(`Súbor sa nepodarilo uložiť: ${up.error.message}`);
    }
    /*
      Odberateľ na doklade je iná firma — faktúra vznikne (človek zvolil
      „Uložiť aj tak“) s príznakom a nezaúčtuje sa, kým nepotvrdí, že patrí
      tejto firme. Spúšťač v databáze to stráži aj sám.
    */
    const { nesediNespracovany, firmaNaPorovnanie } = await import("./cudzia-faktura.server");
    const cudzia = nesediNespracovany({ ...r, druh }, await firmaNaPorovnanie(supabase, r.company_id));
    /*
      Poistka: duplicita, ktorá sa medzitým objavila (súbežné vytvorenie),
      sa nezaúčtuje — spúšťač v databáze by ju aj tak neuložil.
    */
    const { duplicityDokladov } = await import("./duplicita-zauctovania.server");
    const duplicitna = (
      await duplicityDokladov(supabase, r.company_id, "prijata", [
        { ...zakl, id: "novy-doklad", status: "received" },
      ])
    ).has("novy-doklad");
    /*
      Zaúčtovaná je faktúra s predkontáciou — v hlavičke alebo na každej
      položke. Samé členenie DPH (napr. naučené) faktúru nezaúčtuje: bez
      predkontácie by do Pohody odišla nezaúčtovaná. Predvolená predkontácia
      firmy či kategórie sa overí po zápise (`kodyPrijatejUrcene`).
    */
    const { predkontaciaUrcenaClovekom } = await import("./nespracovane-nastavenia");
    const zauctovat =
      !cudzia && !duplicitna && predkontaciaUrcenaClovekom(
        zakl.pohoda_predkontacia,
        // Rozúčtovanie pomerom z pravidla nesie predkontácie častí.
        polozkyZauctovane(u) || Boolean(pravidlo?.rozuctovanie && zakl.pohoda_clenenie_dph),
      );
    // Zaplatená ostáva zaplatená aj zaúčtovaná (ako po zaúčtovaní v paneli).
    // Daňový doklad k platbe je vždy zaplatený — záloha už odišla, nič sa neplatí ani nepáruje.
    const stav = (zauct: boolean) => (u.uhradene || danovy ? "paid" : zauct ? "booked" : "received");
    const { data, error } = await supabase
      .from("purchase_invoices")
      .insert({
        ...zakl,
        ...(await zPravidla(zakl)),
        ...bezOdpoctu,
        company_id: r.company_id,
        created_by: autor,
        nahrane_at: nahraneAt,
        predmet_mailu: predmetMailu,
        inbox_message_id: r.inbox_message_id ?? null,
        // Zaúčtovaná faktúra je „booked“ ako po zaúčtovaní v paneli.
        status: stav(zauctovat),
        source: ZDROJ_PRIJATEJ[r.zdroj] ?? "nahrate",
        file_path: cesta,
        file_mime: cesta ? mime : null,
        file_size: bajty?.length ?? null,
        // Kto vyplnil predkontáciu či členenie, doklad tým zaúčtoval.
        zauctovane_at: zauctovat ? teraz : null,
        zauctoval: zauctovat ? userId : null,
        ...zdrojZauctovaniaPriVytvoreni(zauctovat),
        ...(cudzia ? { odberatel_nesedi: { ...cudzia, zistene_at: teraz } } : {}),
        ...(zalohovaId ? { advance_invoice_id: zalohovaId } : danovy ? { advance_invoice_id: null } : {}),
        ...rucnaUprava,
        // „DPH upravená ručne“ — len po potvrdení okna v UI; kto a kedy doplní spúšťač.
        ...(await import("./dph-pravidlo.server")).stlpceRucnejDph(zakl, userId, { potvrditOdchylkuDph: volby.potvrditOdchylkuDph === true }),
      })
      .select("id, pohoda_predkontacia, pohoda_clenenie_dph, category, reverse_charge")
      .single();
    if (error) {
      if (cesta) await supabase.storage.from("purchase-invoices").remove([cesta]);
      const { hlaskaSpustacaDph } = await import("./dph-pravidlo");
      throw new Error(hlaskaSpustacaDph(error) ?? error.message);
    }
    /*
      Kto klikol Vytvoriť (stĺpec „Spracoval“) — `created_by` ostáva ten, kto
      doklad nahral. Zvlášť, aby chýbajúci stĺpec nezablokoval vytvorenie.
    */
    await supabase.from("purchase_invoices").update({ spracoval: userId, spracovane_at: teraz }).eq("id", data.id);
    await prenesOdtlacok(supabase, "purchase_invoices", data.id, r.subor_hash);
    await oznacNaKontroluDph(supabase, "purchase_invoices", data.id, r.company_id, u);
    /*
      Vytvorením je faktúra skontrolovaná — keď sa dá určiť predkontácia aj
      členenie (vlastné, z pravidla, ktoré doplnil spúšťač, z kategórie alebo
      predvolené firmy), je zaúčtovaná a pripravená na export. Nepotvrdený
      návrh AI počká na potvrdenie v zaúčtovaní faktúry.
    */
    let zauctovana = zauctovat;
    /*
      Daňový doklad k platbe sa predvolenými kódmi prijatých faktúr (náklad)
      nezaúčtuje — DPH zo zálohy sa účtuje inak; zaúčtuje ho človek.
    */
    /*
      Členenie DPH vybral človek, predkontácia chýba — zaúčtuje sa (ako
      doteraz), len keď ju určí kategória alebo predvolená predkontácia firmy.
    */
    const clenenieOdCloveka = Boolean(String(zakl.pohoda_clenenie_dph ?? "").trim());
    if (
      !cudzia &&
      !duplicitna &&
      !zauctovat &&
      !danovy &&
      (nastavenia.zauctovat || clenenieOdCloveka) &&
      !nepotvrdeneNavrhy.length
    ) {
      const { kodyPrijatejUrcene } = await import("./nespracovane-nastavenia");
      const { kodyPodlaKategorie } = await import("./predkontacie.server");
      const { data: firma } = await supabase
        .from("companies")
        .select("pohoda_predkontacia_prijata, pohoda_clenenie_dph_prijata, pohoda_clenenie_dph_prijata_pdp")
        .eq("id", r.company_id)
        .maybeSingle();
      if (kodyPrijatejUrcene(data, firma, await kodyPodlaKategorie(supabase, r.company_id))) {
        const { error: eZ } = await supabase
          .from("purchase_invoices")
          .update({ zauctovane_at: teraz, zauctoval: userId, status: stav(true), ...zdrojZauctovaniaPriVytvoreni(true) })
          .eq("id", data.id);
        if (!eZ) zauctovana = true;
      }
    }
    /* Doklad v cudzej mene potrebuje kurz (SK ECB, CZ ČNB); bez neho by chýbal vo výkaze k DPH. */
    {
      try {
        const { prepocitajDoklad, pravidloKurzuFirmy } = await import("./kurzy.server");
        const { domacaMena } = await import("./kurzy");
        const { krajina: krajinaKurzu, nastavenieDe } = await pravidloKurzuFirmy(r.company_id);
        const p =
          zakl.currency !== domacaMena(krajinaKurzu)
            ? await prepocitajDoklad(
                zakl.currency,
                zakl.delivery_date ?? zakl.issue_date,
                {
                  zaklad: zakl.amount_without_vat,
                  dan: zakl.vat_amount,
                  celkom: zakl.amount_total,
                },
                krajinaKurzu,
                nastavenieDe,
              )
            : null;
        if (p)
          await supabase
            .from("purchase_invoices")
            .update({
              exchange_rate: p.kurz,
              exchange_rate_source: p.zdroj,
              amount_without_vat_eur: p.zaklad,
              vat_amount_eur: p.dan,
            })
            .eq("id", data.id);
      } catch {
        /* Kurz je doplnok — doklad je uložený. */
      }
    }
    vysledok = {
      agenda: "prijata",
      id: data.id,
      zauctovana,
      ...(cudzia ? { cudzia: true } : {}),
      ...(duplicitna ? { duplicita: true } : {}),
    };
  } else if (druh === "blocek") {
    /*
      Ten istý bloček už v Bločkoch je (rovnaký QR, alebo dodávateľ + deň +
      suma) — druhýkrát sa neuloží. Nespracovaný ostáva, kým ho človek nezmaže.
      Po „Uložiť aj tak“ (`ajDuplicitu`, napr. dva parkovacie lístky) sa uloží
      s príznakom `duplicita_potvrdena`.
    */
    if (!volby.ajDuplicitu) {
      const { najdiUlozenyBlocek } = await import("./duplicita-zauctovania.server");
      const { chybaUlozenehoBlocku } = await import("./duplicita-zauctovania");
      const uz = await najdiUlozenyBlocek(supabase, r.company_id, blocekZUdajov(u));
      if (uz) throw new Error(chybaUlozenehoBlocku(uz));
    }
    {
      const { strazDphZapisu } = await import("./dph-pravidlo.server");
      await strazDphZapisu(supabase, r.company_id, "expense_documents", blocekZUdajov(u), undefined, {
        potvrditOdchylkuDph: volby.potvrditOdchylkuDph === true,
      });
    }
    const cesta = bajty ? `${r.company_id}/${crypto.randomUUID()}.${pripona}` : null;
    if (cesta && bajty) {
      const up = await supabase.storage.from("expense-receipts").upload(cesta, bajty, { contentType: mime });
      if (up.error) throw new Error(`Súbor sa nepodarilo uložiť: ${up.error.message}`);
    }
    // Bloček v cudzej mene si kurz pamätá ako faktúra (export ho inak nemá z čoho prepočítať).
    const kurzBlocku = await (await import("./kurz-dokladu.server")).doplnovacKurzov(r.company_id)(
      "expense_documents",
      blocekZUdajov(u),
    );
    const { data, error } = await supabase
      .from("expense_documents")
      .insert({
        ...blocekZUdajov(u),
        ...kurzBlocku,
        ...(await zPravidla(blocekZUdajov(u), true)),
        ...bezOdpoctu,
        ...(volby.ajDuplicitu ? { duplicita_potvrdena: true } : {}),
        predmet_mailu: predmetMailu,
        inbox_message_id: r.inbox_message_id ?? null,
        company_id: r.company_id,
        created_by: autor,
        nahrane_at: nahraneAt,
        // Človek ho práve skontroloval — je spracovaný.
        status: "processed",
        processed_at: teraz,
        processed_by: userId,
        source: ZDROJ_BLOCKU[r.zdroj] ?? "upload",
        file_path: cesta,
        file_mime: cesta ? mime : null,
        file_size: bajty?.length ?? null,
        ai_raw: r.ai ?? null,
        ...rucnaUprava,
        ...(await import("./dph-pravidlo.server")).stlpceRucnejDph(blocekZUdajov(u), userId, { potvrditOdchylkuDph: volby.potvrditOdchylkuDph === true }),
      })
      .select("id, pohoda_predkontacia")
      .single();
    if (error) {
      if (cesta) await supabase.storage.from("expense-receipts").remove([cesta]);
      const { hlaskaSpustacaDph } = await import("./dph-pravidlo");
      throw new Error(hlaskaSpustacaDph(error) ?? error.message);
    }
    /*
      Vytvorením s predkontáciou je bloček zaúčtovaný (ako ručná predkontácia
      v Dokladoch). Inak by ho fronta automatického zaúčtovania vzala ako nový
      a položila na kontrolu, hoci ho človek práve zaúčtoval.
    */
    const { blocekZauctovanyPriVytvoreni } = await import("./nespracovane-nastavenia");
    const zauctovanyBlocek = blocekZauctovanyPriVytvoreni({
      odCloveka: Boolean(blocekZUdajov(u).pohoda_predkontacia || polozkyZauctovane(u)),
      predkontaciaPoZapise: data.pohoda_predkontacia,
      zauctovat: nastavenia.zauctovat,
      nepotvrdenychNavrhov: nepotvrdeneNavrhy.length,
    });
    if (zauctovanyBlocek)
      await supabase
        .from("expense_documents")
        .update({ zauctovane_at: teraz, zauctoval: userId, ...zdrojZauctovaniaPriVytvoreni(true) })
        .eq("id", data.id)
        .is("zauctovane_at", null);
    await oznacNaKontroluDph(supabase, "expense_documents", data.id, r.company_id, u);
    await prenesOdtlacok(supabase, "expense_documents", data.id, r.subor_hash);
    vysledok = { agenda: "doklad", id: data.id, zauctovana: zauctovanyBlocek };
  } else {
    const idDokladu = crypto.randomUUID();
    const { error } = await supabase.from("other_documents").insert({
      id: idDokladu,
      ...ostatnyZUdajov(u, dnes),
      inbox_message_id: r.inbox_message_id ?? null,
      company_id: r.company_id,
      // Ako pri faktúre a bločku: kto doklad nahral, nie kto klikol Vytvoriť.
      created_by: autor,
      nahrane_at: nahraneAt,
      status: "new",
    });
    if (error) throw new Error(error.message);
    if (bajty) {
      const meno = r.file_name || `doklad.${pripona}`;
      const cesta = `${r.company_id}/${idDokladu}/${Date.now()}-${String(meno).replace(/[^\w.-]+/g, "_")}`;
      const up = await supabase.storage.from("other-docs").upload(cesta, bajty, { contentType: mime });
      if (!up.error)
        await supabase.from("other_document_files").insert({
          document_id: idDokladu,
          company_id: r.company_id,
          path: cesta,
          name: meno,
          mime,
          size: bajty.length,
          position: 0,
        });
    }
    await prenesOdtlacok(supabase, "other_documents", idDokladu, r.subor_hash);
    vysledok = { agenda: "ostatny", id: idDokladu };
  }

  // Čo človek pri dodávateľovi zvolil — návrh pre ďalší doklad.
  if (jeDruhUcenia(druh)) {
    const volby = volbyZUdajov(u, druh);
    // Prázdne pole nie je voľba človeka — buď ho vyprázdnilo pravidlo (kódy doplní
    // spúšťač až po zápise), alebo ho nikto nevyplnil. Zapísané „“ by z histórie
    // vytlačilo skutočne naučenú hodnotu.
    for (const k of Object.keys(volby) as (keyof typeof volby)[])
      if (!hodnotaPola(u, k)) delete volby[k];
    // Hodnota z pravidla nie je voľba človeka — návyk by pravidlo len zdvojil.
    for (const k of Object.keys(volby) as (keyof typeof volby)[])
      if (u.zPravidla?.[k] && u.zPravidla[k] === hodnotaPola(u, k)) delete volby[k];
    await ucenie.zaznamenajVolby(supabase, {
      companyId: r.company_id,
      druh,
      dodavatel: u.dodavatel,
      volby,
      dokladId: vysledok.id,
      userId,
    });
  }

  {
    // Nepotvrdený návrh AI počká na prijatej faktúre v zaúčtovaní; inak sa pamäť zmaže.
    const { prenesNavrh } = await import("./ai-predkontacia.server");
    await prenesNavrh(supabase, {
      companyId: r.company_id,
      nespracovanyId: r.id,
      typ: vysledok.agenda === "prijata" ? "prijata" : "doklad",
      id: vysledok.id,
      preniest: vysledok.agenda === "prijata" && nepotvrdeneNavrhy.length > 0,
    });
  }

  /* eFaktúra odložená v Nespracovaných: prijatá eFaktúra dostane väzbu na
     vytvorenú faktúru (inak by po zmazaní záznamu ponúkala Zaevidovať znova). */
  if (vysledok.agenda === "prijata") {
    const { data: efaktury } = await supabase
      .from("efaktura_received_documents")
      .update({ matched_supplier_invoice_id: vysledok.id, status: "matched", processed_at: teraz })
      .eq("company_id", r.company_id)
      .eq("nespracovany_id", r.id)
      .select("id");
    // Schválenie eFaktúry (FAK-689): odmietnutá ostane blokovaná, „najprv schváliť“ čaká.
    if (efaktury?.length) {
      const { oznacPoZaevidovani } = await import("./efaktura/odpoved-efaktury.server");
      for (const e of efaktury as { id: string }[])
        await oznacPoZaevidovani(r.company_id, e.id, vysledok.id);
    }
  }

  await supabase.from("nespracovane_doklady").delete().eq("id", r.id);
  if (r.file_path) await supabase.storage.from(KOS_NESPRACOVANYCH).remove([r.file_path]);
  return vysledok;
}

/**
 * Odtlačok súboru ide s dokladom ďalej (Vytvoriť, Vrátiť do Nespracovaných),
 * aby rovnaký súbor nahratý neskôr ukázal na doklad, ktorý z neho vznikol.
 * Zvlášť a bez chyby — chýbajúci stĺpec nesmie zablokovať vytvorenie.
 */
export async function prenesOdtlacok(
  supabase: Klient,
  tabulka: "purchase_invoices" | "expense_documents" | "other_documents" | "nespracovane_doklady",
  id: string,
  hash: unknown,
): Promise<void> {
  if (typeof hash !== "string" || !hash) return;
  try {
    await supabase.from(tabulka).update({ subor_hash: hash }).eq("id", id);
  } catch {
    /* odtlačok je doplnok */
  }
}

/** Prijatá faktúra v evidencii, ktorú nespracovaný doklad opakuje. */
export type DuplicitaNespracovaneho = {
  /** Id existujúcej prijatej faktúry. */
  id: string;
  /** „1126817, MOKOŠÁK PLUS s.r.o., 78,30 EUR“ */
  popis: string;
  /** true = tá istá faktúra (nevytvorí sa); false = rovnaké číslo, iná suma či rok (len upozornenie). */
  blok: boolean;
  zauctovana: boolean;
};

const DRUHY_PRIJATEJ = new Set(["faktura", "zalohova", "danovy", "dobropis"]);

/**
 * Nespracované doklady, ktoré opakujú prijatú faktúru v evidencii — pre
 * upozornenie na detaile hneď pri otvorení a odznak „Duplicita“ v zozname.
 * Doklad bez určeného druhu sa posudzuje ako faktúra (tak ho väčšinou
 * aj vytvoria). Jeden dotaz na kandidátov pre celý zoznam.
 */
export async function duplicityNespracovanych(
  supabase: Klient,
  companyId: string,
  rows: { id: string; druh?: string | null; udaje?: unknown }[],
): Promise<Map<string, DuplicitaNespracovaneho>> {
  const out = new Map<string, DuplicitaNespracovaneho>();
  const dnes = dnesBratislava();
  const faktury: Record<string, any>[] = [];
  for (const r of rows) {
    const druh = (r.druh || "faktura") as string;
    if (!DRUHY_PRIJATEJ.has(druh)) continue;
    const u = nacitajUdaje(r.udaje);
    faktury.push({ ...prijataZUdajov(druh as DruhPrijatej, u, dnes), id: r.id, status: "received" });
  }
  if (!faktury.length) return out;
  const { kandidatiDuplicit } = await import("./duplicita-zauctovania.server");
  const { naPorovnanie, suDuplicitne, moznaDuplicita, moznaDuplicitaBezCisla, popisPrijatej } = await import(
    "./duplicita-zauctovania"
  );
  const kandidati = (await kandidatiDuplicit(supabase, companyId, "prijata", faktury))
    .sort(
      (x, y) =>
        Number(Boolean(y.exported_at || y.zauctovane_at)) - Number(Boolean(x.exported_at || x.zauctovane_at)),
    )
    .map((k) => ({ k, p: naPorovnanie("prijata", k) }));
  for (const f of faktury) {
    const n = naPorovnanie("prijata", f);
    const blok = kandidati.find((x) => suDuplicitne(n, x.p));
    // Bez čísla: rovnaký dodávateľ (IČO), suma a deň vystavenia — len upozornenie.
    const mozna = blok ? null : kandidati.find((x) => moznaDuplicita(n, x.p) || moznaDuplicitaBezCisla(n, x.p));
    const z = blok ?? mozna;
    if (!z) continue;
    out.set(f.id, {
      id: z.k.id,
      popis: popisPrijatej(z.k),
      blok: Boolean(blok),
      zauctovana: Boolean(z.k.zauctovane_at || z.k.exported_at),
    });
  }
  return out;
}

/**
 * Upozornenia pri spracovaní: doklad, ktorý už vo firme je (rovnaké číslo od
 * toho istého dodávateľa), a faktúra vystavená na inú firmu — odberateľ
 * prečítaný z dokladu nemá IČO ani IČ DPH tejto firmy.
 */
export async function varovaniaNespracovaneho(
  supabase: Klient,
  r: { id: string; company_id: string; ai?: unknown },
  u: UdajeNespracovaneho,
  firma: { ico?: string | null; ic_dph?: string | null; dic?: string | null } | null,
): Promise<string[]> {
  const out: string[] = [];
  const cislo = u.cislo.trim();
  const ico = u.dodavatel.ico.replace(/\s/g, "");
  const tenIstyDodavatel = (x: { supplier_ico?: string | null; supplier_name?: string | null }) =>
    ico
      ? String(x.supplier_ico ?? "").replace(/\s/g, "") === ico
      : String(x.supplier_name ?? "").trim().toLowerCase() === u.dodavatel.nazov.trim().toLowerCase();
  if (cislo) {
    const [{ data: prijate }, { data: blocky }, { data: ine }] = await Promise.all([
      supabase
        .from("purchase_invoices")
        .select("invoice_number, supplier_ico, supplier_name")
        .eq("company_id", r.company_id)
        .eq("invoice_number", cislo)
        .is("deleted_at", null)
        .limit(5),
      supabase
        .from("expense_documents")
        .select("document_number, supplier_ico, supplier_name")
        .eq("company_id", r.company_id)
        .eq("document_number", cislo)
        .limit(5),
      supabase
        .from("nespracovane_doklady")
        .select("id, udaje")
        .eq("company_id", r.company_id)
        .neq("id", r.id)
        .eq("udaje->>cislo", cislo)
        .limit(5),
    ]);
    // Prijaté porovná aj číslo zapísané inak (nuly, pomlčky) a dodávateľa podľa IBAN-u či sumy.
    const { najdiDuplicituPrijatej } = await import("./prijate-duplicity.server");
    const dup = await najdiDuplicituPrijatej(
      supabase,
      r.company_id,
      {
        invoice_number: cislo,
        supplier_ico: u.dodavatel.ico,
        supplier_name: u.dodavatel.nazov,
        supplier_iban: u.dodavatel.iban,
        amount_total: u.celkom,
      },
      { nespracovanyId: r.id },
    );
    if (dup?.kde === "prijate" || (prijate ?? []).some(tenIstyDodavatel))
      out.push(`Prijatá faktúra ${cislo} od tohto dodávateľa už v evidencii je — možno ide o duplicitu.`);
    else if ((blocky ?? []).some(tenIstyDodavatel))
      out.push(`Doklad ${cislo} od tohto dodávateľa už je medzi bločkami — možno ide o duplicitu.`);
    if (
      (ine ?? []).some((x: any) =>
        tenIstyDodavatel({ supplier_ico: x.udaje?.dodavatel?.ico, supplier_name: x.udaje?.dodavatel?.nazov }),
      )
    )
      out.push(`Ten istý doklad ${cislo} čaká v Nespracovaných ešte raz.`);
  }
  /*
    Ten istý bloček už v Bločkoch je (dodávateľ + deň + suma — pravidlo, ktoré
    zastaví aj „Vytvoriť“). Bloček z mailu či automatu tak ostane tu s
    poznámkou „duplicita“, nestratí sa a druhýkrát sa neuloží.
  */
  if (!out.some((x) => x.includes("medzi bločkami"))) {
    const { najdiUlozenyBlocek } = await import("./duplicita-zauctovania.server");
    const { popisBlocku } = await import("./duplicita-zauctovania");
    const uz = await najdiUlozenyBlocek(supabase, r.company_id, blocekZUdajov(u)).catch(() => null);
    if (uz) out.push(`Duplicita — tento bloček už je uložený: ${popisBlocku(uz)}.`);
  }
  /*
    Odberateľ z dokladu, ktorý nesedí na firmu, ukazuje detail zvlášť
    (upozornenie s voľbami Zmazať / Uložiť aj tak / Presunúť) — `cudzia-faktura.ts`.
  */
  // Krížové kontroly proti halucinácii (IČO, DIČ ↔ IČ DPH, dátumy, náhradný model).
  const { upozorneniaUdajov } = await import("./kontrola-udajov-dokladu");
  out.push(
    ...upozorneniaUdajov(u, {
      dnes: dnesBratislava(),
      nahrane: u.datumPrijatia || null,
      ai: r.ai && typeof r.ai === "object" ? (r.ai as Record<string, unknown>) : null,
    }),
  );
  void firma;
  return out;
}

/**
 * Id nespracovaného dokladu vzniknutého presunom bločku — to isté ako id
 * bločku. Vďaka tomu je presun idempotentný: druhý pokus narazí na primárny
 * kľúč namiesto založenia druhej kópie, a opakované uloženie z appky s tým
 * istým id (`createExpenseFn`) presunutý bloček nájde.
 */
export function idPresunutehoBlocku(idBlocku: string): string {
  return idBlocku;
}

/** Id nespracovaného dokladu, ktorý vznikol presunom bločku `idBlocku`, ak existuje. */
export async function presunutyBlocek(supabase: Klient, idBlocku: string): Promise<string | null> {
  const { data } = await supabase
    .from("nespracovane_doklady")
    .select("id")
    .eq("id", idPresunutehoBlocku(idBlocku))
    .maybeSingle();
  return (data?.id as string | undefined) ?? null;
}

/**
 * Nespracovaný bloček do Nespracovaných dokladov (presun aj so skenom).
 * Odovzdaný či spárovaný ostáva bločkom — vráti `{ id: null }`.
 */
export async function presunBlocekDoNespracovanych(supabase: Klient, id_: string, userId: string | null) {
  const { data: e } = await supabase.from("expense_documents").select("*").eq("id", id_).maybeSingle();
  if (!e) {
    /*
      Presun je idempotentný: nespracovaný doklad dostane to isté id ako
      bloček (`idPresunutehoBlocku`). Druhé volanie (dvojklik, opakovaný pokus
      fronty v appke po výpadku) bloček už nenájde — vráti hotový presun.
    */
    const uz = await presunutyBlocek(supabase, id_);
    if (uz) return { id: uz };
    throw new Error("Doklad sa nenašiel.");
  }
  if (e.status !== "new" || e.exported_at) return { id: null as string | null };
  const { data: parovany } = await supabase
    .from("bank_transactions")
    .select("id")
    .eq("matched_expense_id", e.id)
    .limit(1);
  // Spárovaný s platbou ostáva bločkom — párovanie by sa presunom stratilo.
  if (parovany?.length) return { id: null as string | null };

  const { prazdneUdaje } = await import("./nespracovane");
  const u = prazdneUdaje();
  u.dodavatel.nazov = e.supplier_name ?? "";
  u.dodavatel.ico = e.supplier_ico ?? "";
  u.dodavatel.icDph = e.supplier_ic_dph ?? "";
  u.cislo = e.document_number ?? "";
  u.datumVystavenia = e.issue_date ?? "";
  u.datumDodania = e.issue_date ?? "";
  u.mena = e.currency ?? "EUR";
  const rozpis = Array.isArray(e.vat_breakdown) ? e.vat_breakdown : null;
  u.rozpis = rozpis?.length
    ? rozpis.map((r: any) => ({
        sadzba: Number(r.sadzba) || 0,
        zaklad: Number(r.zaklad) || 0,
        dph: Number(r.dph) || 0,
        ...(r.vat_category ? { vat_category: r.vat_category } : {}),
      }))
    : e.net_amount != null || e.vat_amount != null
      ? [{ sadzba: Number(e.vat_rate) || 0, zaklad: Number(e.net_amount) || 0, dph: Number(e.vat_amount) || 0 }]
      : [];
  u.celkom = e.total_amount != null ? Number(e.total_amount) : null;
  // Rozpis na kontrole (český QR — návrh 21 %) sa presunom nesmie stratiť.
  {
    const { jeDovodRozpisu } = await import("./rozpis-na-kontrole");
    if (e.na_kontrolu_at && jeDovodRozpisu(e.na_kontrolu_dovod)) u.kontrolaRozpisu = String(e.na_kontrolu_dovod);
  }
  u.platba = e.payment_method ?? "";
  u.kategoria = e.category ?? "";
  u.poznamka = e.note ?? "";
  u.polozky = Array.isArray(e.items) ? e.items : [];
  u.kody = {
    predkontacia: e.pohoda_predkontacia ?? "",
    clenenie: e.pohoda_clenenie_dph ?? "",
    kv: e.kv_clenenie ?? "",
    stredisko: e.stredisko ?? "",
    cinnost: e.cinnost ?? "",
    rad: e.pohoda_rad ?? "",
    intPoznamka: e.int_poznamka ?? "",
  };

  const id = idPresunutehoBlocku(e.id);
  let cesta: string | null = null;
  if (e.file_path) {
    const { data: subor } = await supabase.storage.from("expense-receipts").download(e.file_path);
    if (subor) {
      const pripona = String(e.file_path).split(".").pop()?.toLowerCase().slice(0, 5) || "jpg";
      cesta = `${e.company_id}/${id}.${pripona}`;
      // upsert: súbežný presun toho istého bločku zapisuje ten istý súbor.
      const up = await supabase.storage
        .from("nespracovane")
        .upload(cesta, new Uint8Array(await subor.arrayBuffer()), {
          contentType: e.file_mime ?? subor.type,
          upsert: true,
        });
      if (up.error) throw new Error(`Súbor sa nepodarilo presunúť: ${up.error.message}`);
    }
  }
  const pdf = String(e.file_mime ?? "").includes("pdf");
  const { error } = await supabase.from("nespracovane_doklady").insert({
    id,
    company_id: e.company_id,
    created_by: e.created_by ?? userId,
    zdroj: e.source === "photo" || e.source === "qr" ? "apka" : "nahratie",
    stav: "vytazene",
    druh: pdf ? "faktura" : "blocek",
    file_path: cesta,
    file_name: e.file_path ? String(e.file_path).split("/").pop() : null,
    file_mime: e.file_mime,
    file_size: e.file_size,
    ai: e.ai_raw ?? null,
    udaje: u,
  });
  if (error) {
    /*
      Súbežný presun toho istého bločku (dvojklik, fronta appky) už riadok
      založil — primárny kľúč druhý zápis odmietne. Súbor nemažeme, patrí
      tomu riadku; bloček dorobíme zmazať, ak to prvý presun ešte nestihol.
    */
    if (error.code === "23505" && (await presunutyBlocek(supabase, id))) {
      await supabase.from("expense_documents").delete().eq("id", e.id);
      return { id: id as string | null };
    }
    if (cesta) await supabase.storage.from("nespracovane").remove([cesta]);
    throw new Error(error.message);
  }
  await prenesOdtlacok(supabase, "nespracovane_doklady", id, e.subor_hash);
  await supabase.from("expense_documents").delete().eq("id", e.id);
  if (e.file_path) await supabase.storage.from("expense-receipts").remove([e.file_path]);
  /*
    Bločkové čítanie nepozná VS, IBAN, splatnosť ani adresu — faktúra zo
    skenera ich preto nemala. Dočíta ich faktúrové čítanie na pozadí;
    doplní len prázdne polia.
  */
  if (cesta) {
    void vytazNespracovany(id);
  }
  return { id };
}
