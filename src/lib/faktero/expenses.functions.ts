import { bezVzorca } from "@/lib/bezpecny-text";
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { daSaPorovnat, jeTenIstyDoklad, type OdtlacokDokladu } from "./doklad-duplikat";
import { daSaSpracovat } from "./doklad-stav";
import { chybaFotkyZAppky, jeBlocekDoBlockov, kamUlozitVydavok, ZDROJ_APKY } from "./blocek-z-appky";
import { vMesiaci } from "./doklady-mesiac";
import { zdrojVydavku } from "./zdroj-vydavku";
import { cisloBlocku } from "./cislo-blocku";

export type ExpenseInput = {
  id?: string;
  company_id: string;
  status?: "new" | "processed" | "exported";
  source?: "photo" | "qr" | "upload" | "web";
  supplier_name?: string | null;
  supplier_ico?: string | null;
  supplier_ic_dph?: string | null;
  /** Krajina dodávateľa (ISO); bez nej sa odvodí z IČ DPH alebo adresy. */
  supplier_country?: string | null;
  document_number?: string | null;
  issue_date?: string | null;
  total_amount?: number | null;
  vat_amount?: number | null;
  net_amount?: number | null;
  vat_rate?: number | null;
  currency?: string;
  payment_method?: "hotovost" | "karta" | "prevod";
  category?: string | null;
  note?: string | null;
  file_path?: string | null;
  file_mime?: string | null;
  file_size?: number | null;
  qr_raw?: string | null;
  ai_raw?: unknown;
  /** Položky dokladu — z eKasy alebo z fotky. */
  items?: unknown;
  /** Rozpis základu a DPH po sadzbách; bloček ich má často viac naraz. */
  vat_breakdown?: unknown;
  /** DPH ručne potvrdená v okne (8. 12.) — len z UI, spúšťač doplní kto/kedy. */
  dph_rucne_potvrdene_at?: string | null;
  /** Zaúčtovanie pre Pohodu; prázdne = predvolené z nastavení predkontácií. */
  pohoda_predkontacia?: string | null;
  pohoda_clenenie_dph?: string | null;
  kv_clenenie?: string | null;
  job_id?: string | null;
  stredisko?: string | null;
  cinnost?: string | null;
  pohoda_rad?: string | null;
  int_poznamka?: string | null;
  pohoda_pokladna?: string | null;
  /** Pokladňa Faktera pri hotovosti; prázdne = predvolená (doplní DB). */
  pokladna_id?: string | null;
  /**
   * Volanie z mobilnej aplikácie. Nie je to stĺpec — rozhoduje len o tom, že
   * bloček musí mať fotku a ide rovno do Bločkov (`blocek-z-appky.ts`).
   */
  zdroj?: typeof ZDROJ_APKY;
  /** Čítanie bločku v appke ho rozpoznalo ako zálohovú faktúru. Nie je stĺpec. */
  zalohova?: boolean;
  /** DIČ dodávateľa z eKasy/QR (stĺpec až po migrácii). */
  supplier_dic?: string | null;
  /** Adresa dodávateľa z eKasy ako jeden riadok. Nie je stĺpec. */
  supplier_address?: string | null;
  /**
   * Dôvod kontroly rozpisu DPH z čítania bločku (`BlocekVysledok.kontrola_dph`).
   * Nie je stĺpec — pri českom bločku z QR (EET) sa zapíše do `na_kontrolu_dovod`.
   * `null` = človek rozpis skontroloval (zmenil ho vo formulári).
   */
  kontrola_dph?: string | null;
};

const inputSchema = z.object({
  /** Id určené klientom — opakovaný pokus po výpadku siete nezaloží druhý doklad. */
  id: z.string().uuid().optional(),
  company_id: z.string().uuid(),
  status: z.enum(["new", "processed", "exported"]).optional(),
  source: z.enum(["photo", "qr", "upload", "web"]).optional(),
  supplier_name: z.string().nullable().optional(),
  supplier_ico: z.string().nullable().optional(),
  supplier_ic_dph: z.string().nullable().optional(),
  /** Krajina dodávateľa (ISO kód alebo názov) — bez nej sa odvodí z IČ DPH/adresy. */
  supplier_country: z.string().max(60).nullable().optional(),
  document_number: z.string().nullable().optional(),
  issue_date: z.string().nullable().optional(),
  total_amount: z.number().nullable().optional(),
  vat_amount: z.number().nullable().optional(),
  net_amount: z.number().nullable().optional(),
  vat_rate: z.number().nullable().optional(),
  currency: z.string().optional(),
  // Rozhoduje, či doklad uberie z pokladne — karta ani prevod hotovosť neberú.
  payment_method: z.enum(["hotovost", "karta", "prevod"]).optional(),
  category: z.string().nullable().optional(),
  pohoda_predkontacia: z.string().max(30).nullable().optional(),
  pohoda_clenenie_dph: z.string().max(30).nullable().optional(),
  kv_clenenie: z.string().max(10).nullable().optional(),
  job_id: z.string().uuid().nullable().optional(),
  stredisko: z.string().max(30).nullable().optional(),
  cinnost: z.string().max(30).nullable().optional(),
  pohoda_rad: z.string().max(30).nullable().optional(),
  int_poznamka: z.string().max(240).nullable().optional(),
  pohoda_pokladna: z.string().max(20).nullable().optional(),
  pokladna_id: z.string().uuid().nullable().optional(),
  note: z.string().nullable().optional(),
  file_path: z.string().nullable().optional(),
  file_mime: z.string().nullable().optional(),
  file_size: z.number().nullable().optional(),
  qr_raw: z.string().nullable().optional(),
  ai_raw: z.any().optional(),
  zdroj: z.literal(ZDROJ_APKY).optional(),
  zalohova: z.boolean().optional(),
  /** Človek potvrdil „Uložiť aj tak“ — rovnaký dodávateľ, deň a suma, ale iný nákup. */
  aj_duplicitu: z.boolean().optional(),
  /*
    Dodávateľ z eKasy/QR — DIČ a adresa (jeden riadok ako z Finančnej správy).
    Do DB ide len, keď tabuľka stĺpce má (migrácia `expense_documents_dodavatel_adresa`).
  */
  supplier_dic: z.string().max(20).nullable().optional(),
  supplier_address: z.string().max(300).nullable().optional(),
  kontrola_dph: z.string().max(1000).nullable().optional(),
  /*
    DPH ručne potvrdená (8. 12.): formulár ju pošle len po potvrdení okna
    „DPH upravená ručne“. Kto, kedy a odchýlku doplní spúšťač v databáze.
  */
  dph_rucne_potvrdene_at: z.string().max(40).nullable().optional(),
  items: z
    .array(
      z.object({
        name: z.string(),
        quantity: z.number(),
        unit_price: z.number(),
        vat_rate: z.number(),
        total: z.number().optional(),
        // Predkontácia na položku (ako v Doklado) — napr. nafta s pomerom.
        predkontacia: z.string().max(30).nullable().optional(),
        clenenie: z.string().max(30).nullable().optional(),
      }),
    )
    .nullable()
    .optional(),
  vat_breakdown: z
    .array(
      /* Kategória a príznak prenesenia musia prejsť — bez nich riadok PDP (23 %, DPH 0)
         spúšťač zákonných sadzieb odmietne ako nesediacu DPH. */
      z.object({
        sadzba: z.number(),
        zaklad: z.number(),
        dph: z.number(),
        vat_category: z.string().nullable().optional(),
        pdp: z.boolean().optional(),
        /** Riadok s ručne potvrdenou DPH (mimo zaokrúhlenia, do hornej hranice). */
        dph_rucne: z.boolean().optional(),
      }),
    )
    .nullable()
    .optional(),
});

const odtlacokSchema = z.object({
  company_id: z.string().uuid(),
  qr_raw: z.string().nullable().optional(),
  supplier_ico: z.string().nullable().optional(),
  supplier_name: z.string().nullable().optional(),
  document_number: z.string().nullable().optional(),
  issue_date: z.string().nullable().optional(),
  total_amount: z.number().nullable().optional(),
});

/**
 * Už taký doklad vo firme je?
 *
 * Hľadá sa cez databázu úzko — podľa QR kódu alebo podľa čísla s dátumom — a
 * rozhoduje až pravidlo v `doklad-duplikat`. Načítať všetky doklady firmy a
 * porovnávať ich tu by pri tisícoch riadkov trvalo dlhšie než samotný zápis.
 */
export const findExpenseDuplicateFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: OdtlacokDokladu & { company_id: string }) => odtlacokSchema.parse(data))
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    /*
      Uložený bloček podľa pravidla, ktoré aj zastaví zápis
      (duplicita-zauctovania.ts): rovnaký QR, inak dodávateľ + deň + suma.
    */
    {
      const { najdiUlozenyBlocek } = await import("./duplicita-zauctovania.server");
      const uz = await najdiUlozenyBlocek(supabase, data.company_id, data);
      if (uz)
        return {
          id: uz.id as string,
          document_number: uz.document_number ?? null,
          issue_date: uz.issue_date ?? null,
          total_amount: uz.total_amount == null ? null : Number(uz.total_amount),
          currency: (uz.currency as string) || "EUR",
          supplier_name: uz.supplier_name ?? null,
          qr_raw: uz.qr_raw ?? null,
          supplier_ico: uz.supplier_ico ?? null,
          kde: "blocky" as const,
        };
    }
    if (!daSaPorovnat(data)) return null;
    /*
      Ten istý bloček môže ešte čakať v Nespracovaných dokladoch (odfotený,
      z mailu, nahratý na webe) — tam QR kód uložený nie je, porovnáva sa
      číslo, dátum, suma a dodávateľ.
    */
    if (!data.document_number?.trim() || !data.issue_date) return null;
    const { data: cakajuce } = await (supabase as any)
      .from("nespracovane_doklady")
      .select("id, udaje")
      .eq("company_id", data.company_id)
      .eq("udaje->>cislo", data.document_number.trim())
      .eq("udaje->>datumVystavenia", data.issue_date)
      .limit(10);
    for (const r of (cakajuce ?? []) as any[]) {
      const u = r.udaje ?? {};
      const kandidat = {
        document_number: u.cislo ?? null,
        issue_date: u.datumVystavenia ?? null,
        total_amount: u.celkom != null ? Number(u.celkom) : null,
        supplier_ico: u.dodavatel?.ico ?? null,
        supplier_name: u.dodavatel?.nazov ?? null,
      };
      if (jeTenIstyDoklad({ ...data, qr_raw: null }, kandidat as OdtlacokDokladu))
        return {
          id: r.id as string,
          ...kandidat,
          currency: (u.mena as string) || "EUR",
          qr_raw: null,
          kde: "nespracovane" as const,
        };
    }
    return null;
  });

export const createExpenseFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: ExpenseInput) => inputSchema.parse(data))
  .handler(async ({ data: vstup, context }) => {
    const { supabase, userId } = context;
    const { zdroj, zalohova, supplier_dic, supplier_address, aj_duplicitu, kontrola_dph, ...data } = vstup;
    /*
      Český bloček z QR (EET) nesie len celkovú sumu. Bez rozpisu aj bez DPH
      (starší klient, záznam z fronty appky) dostane návrh 21 % zo sumy —
      a nižšie ide na kontrolu, či nejde o 12 %.
    */
    const { navrhRozpisuPriUlozeni, dovodKontrolyEet, DOVOD_NAVRHU_SADZBY_QR } = await import("./blocek-eet");
    const navrhEet = navrhRozpisuPriUlozeni(data);
    if (navrhEet) Object.assign(data, navrhEet);
    const zAppky = zdroj === ZDROJ_APKY;
    /*
      Neplatiteľ DPH si daň neodpočíta (17. 11.): bloček bez odpočtu a rozpis
      sa nekontroluje — na kontrolu kvôli sadzbám nejde.
    */
    const neplatitel = await (await import("./neplatitel-dph.server")).firmaJeNeplatitel(supabase, data.company_id);
    /*
      Bloček z appky bez fotky sa neuloží. Appka má tlačidlo Uložiť dovtedy
      neaktívne; toto je poistka, keby sa to niekde obišlo. Web (formulár)
      značku neposiela, tam sa dá uložiť aj bez prílohy ako doteraz. Staršie
      verzie appky ju tiež neposielajú — ich fronta by inak uviazla na chybe,
      ktorú ich obrazovka nevie vysvetliť.
    */
    /*
      Bloček z QR kódu bez fotky sa neuloží ani zo staršej appky či z webu
      (Timotea 15. 12. 2026: Marvin 17. 10. — len QR, bez fotky).
    */
    const bezFotky = chybaFotkyZAppky({
      zAppky: zAppky || (data.source === "qr" && Boolean(data.qr_raw)),
      filePath: data.file_path,
    });
    if (bezFotky) throw new Error(bezFotky);
    /*
      Čitateľnosť fotky QR bločku: suma z fotky musí sedieť so sumou z QR kódu.
      Pri výpadku čítania (AI nedostupná) sa neblokuje.
    */
    if (data.source === "qr" && data.qr_raw && data.file_path && data.total_amount != null) {
      const { fotkaJeCitatelna, CHYBA_NECITATELNA_FOTKA } = await import("./blocek-z-appky");
      let sumaZFotky: number | null | undefined = undefined;
      try {
        const { data: subor } = await supabase.storage.from("expense-receipts").download(data.file_path);
        if (subor) {
          const mime = data.file_mime || subor.type || "image/jpeg";
          const b64 = Buffer.from(await subor.arrayBuffer()).toString("base64");
          const { ocrBlocek } = await import("./blocek-ocr.server");
          const ocr: any = await ocrBlocek(`data:${mime};base64,${b64}`);
          // Žiadna odpoveď čítania = nevieme (neblokuje sa); odpoveď bez sumy = nečitateľná fotka.
          sumaZFotky = ocr ? (ocr.total ?? null) : undefined;
        }
      } catch {
        sumaZFotky = undefined;
      }
      if (sumaZFotky !== undefined && !fotkaJeCitatelna(sumaZFotky, Number(data.total_amount)))
        throw new Error(CHYBA_NECITATELNA_FOTKA);
    }
    // Zaokrúhlenie najviac ±0,02 € pri hotovosti, inak ako prijatá faktúra (QA 13. 11.).
    const zlyZaokr = (await import("./zaokruhlenie-blocku")).chybaZaokruhleniaBlocku(data);
    if (zlyZaokr) throw new Error(zlyZaokr);
    /*
      Poistka proti dvojitému zápisu. Appka sa na duplicitu pýta ešte pred
      uložením, ale doklad sa odosiela z fronty na pozadí — pokus, ktorý spadne
      až po zápise, by sa zopakoval a bloček by bol v účtovníctve dvakrát.
      Rovnaký QR kód preto nezapisujeme druhý raz a vrátime, čo už je uložené.
    */
    /*
      Opakovaný pokus z formulára: prvý doklad zapísal, ale odpoveď nedošla.
      Klient posiela pri každom pokuse to isté id, takže sa vráti uložený.
    */
    if (data.id) {
      const { data: uz } = await supabase
        .from("expense_documents")
        .select("*")
        .eq("id", data.id)
        .eq("company_id", data.company_id)
        .maybeSingle();
      if (uz) return uz;
      /*
        Bloček s týmto id už mohol byť presunutý do Nespracovaných (nastavenie
        firmy `qr_blocky_do_nespracovanych`) — v Bločkoch ho už niet, ale
        zapísať ho znova by v Nespracovaných vyrobilo druhú kópiu.
      */
      const { presunutyBlocek } = await import("./nespracovane.server");
      const presunuty = await presunutyBlocek(supabase as any, data.id);
      if (presunuty)
        return {
          id: data.id,
          company_id: data.company_id,
          status: "new" as const,
          nespracovany_id: presunuty,
        } as unknown as NonNullable<typeof uz> & { nespracovany_id: string };
    }
    const qr = data.qr_raw?.trim();
    /*
      Duplicitný bloček sa neuloží (Patrik 3. 11.): rovnaký QR z eKasy, alebo
      ten istý dodávateľ, deň a suma. Predtým sa pri rovnakom QR potichu vrátil
      uložený — appka si myslela, že uložila nový. Opakovaný pokus toho istého
      zápisu stráži `id` vyššie.
    */
    if (!aj_duplicitu) {
      const { najdiUlozenyBlocek } = await import("./duplicita-zauctovania.server");
      const { chybaUlozenehoBlocku } = await import("./duplicita-zauctovania");
      const uz = await najdiUlozenyBlocek(supabase, data.company_id, { ...data, qr_raw: qr ?? null });
      if (uz) throw new Error(chybaUlozenehoBlocku(uz));
    }
    /*
      Ako v Doklado: bloček s QR kódom (údaje z Finančnej správy) ide rovno
      medzi Bločky ako spracovaný — keď má sumu aj dátum. Od 2026-10-29 tam
      ide aj odfotený bloček uložený z appky (Patrik: „ak to uložím z
      aplikácie"). Ostatné doklady (ručný zápis na webe, PDF, zálohová) sú
      nespracované a čakajú na kontrolu v Nespracovaných dokladoch. Firma si
      môže zapnúť, aby bločky prešli Nespracovanými. Stav od klienta sa
      nepreberá: staršie verzie appky posielajú „processed" vždy.
    */
    const zQr = Boolean(qr) && data.source === "qr";
    const vstupCiela = { zAppky, zQr, mime: data.file_mime, zalohova };
    let doNespracovanych = false;
    if (jeBlocekDoBlockov(vstupCiela)) {
      const { data: firma } = await supabase
        .from("companies")
        .select("qr_blocky_do_nespracovanych")
        .eq("id", data.company_id)
        .maybeSingle();
      doNespracovanych = Boolean((firma as any)?.qr_blocky_do_nespracovanych);
    }
    const ciel = kamUlozitVydavok({
      ...vstupCiela,
      suma: data.total_amount,
      datum: data.issue_date,
      doNespracovanych,
    });
    // Bez fotky/PDF bloček do Bločkov nejde — ostane v Nespracovaných (Jarmila 15. 12. 2026).
    const rovnoSpracovany = ciel === "blocky";
    // Bloček v cudzej mene dostane kurz ECB/ČNB ako faktúra.
    const kurz = await (await import("./kurz-dokladu.server")).doplnovacKurzov(data.company_id)(
      "expense_documents",
      data,
    );
    /*
      Krajina dodávateľa (13. 11. 2026): bez nej pravidlo DPH berie bloček za
      palivo v Maďarsku ako slovenský a 27 % odmietne. Uvedená krajina, inak
      prefix IČ DPH, inak štát na konci adresy z eKasy.
    */
    const supplierCountry = (await import("./krajina-blocku")).krajinaBlocku({
      krajina: data.supplier_country,
      icDph: data.supplier_ic_dph,
      adresa: supplier_address,
    });
    /*
      Český bloček z QR: rozpis je návrh 21 % (sadzbu QR nepovie) alebo rozpis
      z fotky nesedí so sumou z QR — na kontrolu, kým ho človek nepotvrdí.
      Zapisuje sa rovno pri vložení: samostatný UPDATE po ňom nechával chvíľu,
      keď bol bloček v Bločkoch bez príznaku kontroly (autopilot zaúčtovania
      by ho mohol vziať; E2E apka-skener ho tak občas prečítal, 17. 11.).
    */
    const dovodEet = neplatitel
      ? null
      : navrhEet
        ? DOVOD_NAVRHU_SADZBY_QR
        : dovodKontrolyEet(data as any, kontrola_dph);
    const zapis = (spracovany: boolean) =>
      supabase
        .from("expense_documents")
        .insert({
          ...data,
          ...(dovodEet ? { na_kontrolu_at: new Date().toISOString(), na_kontrolu_dovod: dovodEet } : {}),
          supplier_country: supplierCountry,
          // UID eKasa („O-…“), OKP ani kód pokladnice nie sú číslo dokladu (Timotea 8. 12.).
          document_number: cisloBlocku(data.document_number),
          // Ručný zápis bez obrázka nesmie mať zdroj „fotka“.
          source: zdrojVydavku(data.source, Boolean(data.file_path)),
          ...kurz,
          ...(neplatitel ? { odpocet: false } : {}),
          created_by: userId,
          ...(aj_duplicitu ? { duplicita_potvrdena: true } : {}),
          ...(spracovany
            ? { status: "processed", processed_at: new Date().toISOString(), processed_by: userId }
            : { status: "new" }),
        })
        .select("*")
        .single();
    let { data: row, error } = await zapis(rovnoSpracovany);
    /*
      Bloček s dátumom v uzavretom období (uzávierka) do účtovníctva rovno ísť
      nesmie — spúšťač ho odmietne. Neprepadne však: uloží sa ako nespracovaný
      a účtovník rozhodne, kam patrí. Inak by fronta appky uviazla na chybe.
    */
    if (error && rovnoSpracovany) {
      const { jeChybaUzamknutia } = await import("./uzavierka");
      if (jeChybaUzamknutia(error)) ({ data: row, error } = await zapis(false));
    }
    if (error) {
      // Dva pokusy naraz s tým istým id (fronta v appke a poslucháč siete): druhý
      // narazí na primárny kľúč — vráti sa ten, čo prešiel.
      if (error.code === "23505" && data.id) {
        const { data: uz } = await supabase
          .from("expense_documents")
          .select("*")
          .eq("id", data.id)
          .eq("company_id", data.company_id)
          .maybeSingle();
        if (uz) return uz;
      }
      throw new Error(error.message);
    }
    if (!row) throw new Error("Doklad sa nepodarilo uložiť.");
    /*
      Rozpis DPH, ktorý nesedí so základom a DPH alebo nesie sadzbu, čo
      v krajine neplatí, sa neuloží potichu — doklad ide na kontrolu s
      dôvodom. Zvlášť, aby chýbajúci stĺpec nezablokoval uloženie.
    */
    if (!neplatitel) try {
      const { kontrolaUlozenehoBlocku } = await import("./rozpis-dph-vytazeny");
      const { data: firmaK } = await supabase
        .from("companies")
        .select("country")
        .eq("id", data.company_id)
        .maybeSingle();
      const k = kontrolaUlozenehoBlocku(row as any, (firmaK as any)?.country ?? null);
      if (!k.ok) {
        const { popisChybRozpisu } = await import("./rozpis-dph-kontrola");
        const dovod = popisChybRozpisu(k);
        const { error: eK } = await supabase
          .from("expense_documents")
          .update({ na_kontrolu_at: new Date().toISOString(), na_kontrolu_dovod: dovod } as any)
          .eq("id", row.id);
        if (eK) console.warn("[doklad] na kontrolu sa nezapísalo:", eK.message);
        else Object.assign(row as any, { na_kontrolu_dovod: dovod });
      }
    } catch (e: any) {
      console.warn("[doklad] kontrola rozpisu DPH:", e?.message ?? e);
    }
    // DIČ a adresa dodávateľa pre Pohodu — len doplnok, uloženie dokladu nezastaví.
    await (await import("./blocek-dodavatel-ulozenie.server"))
      .ulozDodavatelaBlocku(supabase, row.id, { dic: supplier_dic, adresa: supplier_address })
      .catch(() => {});
    if (ciel === "presun-do-nespracovanych") {
      const { presunBlocekDoNespracovanych } = await import("./nespracovane.server");
      const n = await presunBlocekDoNespracovanych(supabase as any, row.id, userId).catch(() => ({ id: null }));
      if (n.id) return { ...row, nespracovany_id: n.id };
    }
    return row;
  });

export const updateExpenseFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: { id: string; patch: Partial<ExpenseInput> }) => data)
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    /*
      Stav sa úpravou nemení — na to je `nastavStavDokladovFn`. Inak by oprava
      preklepu na už odovzdanom doklade vrátila doklad medzi neodovzdané a
      poslal by sa účtovníkovi druhý raz.
    */
    const { status: _stav, ...patch } = data.patch;
    // Zaokrúhlenie bločku najviac ±0,02 € pri hotovosti, inak ako prijatá faktúra (QA 13. 11.).
    if ("items" in patch || "payment_method" in patch || "currency" in patch) {
      const { data: terajsi } = await supabase
        .from("expense_documents")
        .select("items, payment_method, currency")
        .eq("id", data.id)
        .maybeSingle();
      const { chybaZaokruhleniaBlocku } = await import("./zaokruhlenie-blocku");
      const zlyZaokr = chybaZaokruhleniaBlocku({ ...(terajsi ?? {}), ...patch });
      if (zlyZaokr) throw new Error(zlyZaokr);
    }
    // Krajina dodávateľa nasleduje IČ DPH, keď ju formulár neuvádza (pravidlo DPH zahraničného bločku).
    if ("supplier_country" in patch || "supplier_ic_dph" in patch) {
      const k = (await import("./krajina-blocku")).krajinaBlocku({
        krajina: patch.supplier_country,
        icDph: patch.supplier_ic_dph,
      });
      if (k || "supplier_country" in patch) patch.supplier_country = k;
    }
    /*
      Zmena meny alebo dňa nákupu: pôvodný kurz neplatí (bloček prepísaný
      z EUR na CZK ostával bez kurzu). Starý sa zmaže a doplní sa kurz ECB/ČNB
      k novému dňu; v domácej mene ostane bez kurzu.
    */
    let kurz: Record<string, any> = {};
    if ("currency" in patch || "issue_date" in patch) {
      const { data: povodny } = await supabase
        .from("expense_documents")
        .select("company_id, currency, issue_date, exchange_rate, total_amount, net_amount, vat_amount")
        .eq("id", data.id)
        .maybeSingle();
      const { kurzTrebaPrepocitat } = await import("./kurz-dokladu");
      const zmena = Boolean(povodny) && kurzTrebaPrepocitat(povodny, patch);
      // Starší bloček v cudzej mene bez kurzu ho dostane pri ďalšom uložení.
      const bezKurzu =
        Boolean(povodny) && !(Number(povodny?.exchange_rate) > 0) && !("exchange_rate" in patch);
      if (povodny && (zmena || bezKurzu)) {
        const riadok = { ...povodny, ...patch, exchange_rate: null };
        const { doplnovacKurzov } = await import("./kurz-dokladu.server");
        kurz = {
          ...(zmena ? { exchange_rate: null, exchange_rate_date: null, exchange_rate_source: null } : {}),
          ...(await doplnovacKurzov(String(povodny.company_id))("expense_documents", riadok)),
        };
      }
    }
    const { data: row, error } = await supabase
      .from("expense_documents")
      .update({ ...patch, ...kurz } as any)
      .eq("id", data.id)
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    return row;
  });

/**
 * Odklikne doklady ako spracované, alebo ich vráti medzi nespracované.
 *
 * Spracovať sa dá len doklad so sumou a dátumom — ostatné sa preskočia a
 * vrátia sa v `preskocene`, aby človek vedel, ktoré treba doplniť. Odovzdaný
 * doklad sa tu nemení: ten už je v účtovníctve.
 */
export const nastavStavDokladovFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) =>
    z
      .object({
        company_id: z.string().uuid(),
        ids: z.array(z.string().uuid()).min(1).max(500),
        stav: z.enum(["new", "processed"]),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: doklady, error } = await supabase
      .from("expense_documents")
      .select("id, status, total_amount, issue_date, supplier_name, file_path")
      .eq("company_id", data.company_id)
      .in("id", data.ids);
    if (error) throw new Error(error.message);

    const zdrojovy = data.stav === "processed" ? "new" : "processed";
    const kandidati = (doklady ?? []).filter((d) => d.status === zdrojovy);
    const naZmenu =
      data.stav === "processed" ? kandidati.filter((d) => daSaSpracovat(d)) : kandidati;
    const preskocene = kandidati.filter((d) => !naZmenu.includes(d)).map((d) => d.id);
    if (!naZmenu.length) return { zmenene: 0, preskocene };

    const { data: zmenene, error: chyba } = await supabase
      .from("expense_documents")
      .update(
        data.stav === "processed"
          ? { status: "processed", processed_at: new Date().toISOString(), processed_by: userId }
          : { status: "new", processed_at: null, processed_by: null },
      )
      .eq("company_id", data.company_id)
      .eq("status", zdrojovy)
      .in(
        "id",
        naZmenu.map((d) => d.id),
      )
      .select("id");
    if (chyba) throw new Error(chyba.message);
    return { zmenene: zmenene?.length ?? 0, preskocene };
  });

/** Koľko dokladov čaká na spracovanie — pre záložku a upozornenie. */
export const pocetNespracovanychDokladovFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => z.object({ company_id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { count, error } = await context.supabase
      .from("expense_documents")
      .select("id", { count: "exact", head: true })
      .eq("company_id", data.company_id)
      .eq("status", "new");
    if (error) throw new Error(error.message);
    return { pocet: count ?? 0 };
  });

export const deleteExpenseFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: { id: string }) => data)
  .handler(async ({ data, context }) => {
    /*
      Mazanie musí povedať, či naozaj mazalo.

      `delete()` nad riadkom, ktorý politika nepustí (mazať smie len správca
      firmy) alebo ktorý už neexistuje, nevráti chybu — vráti nula riadkov.
      Bez `select()` sa to nedalo odlíšiť od úspechu a appka aj web na to
      odpovedali „Doklad zmazaný", hoci doklad ostal ležať v databáze a ďalej
      sa hlásil ako „čaká na kontrolu".
    */
    /*
      Kôš: doklad sa pred zmazaním odloží celý aj s párovaním na pohyb v
      banke, aby sa dal obnoviť. Sken v úložisku ostáva, kým sa kôš nevysype.
    */
    const supabase = context.supabase as any;
    const { data: doklad } = await supabase
      .from("expense_documents")
      .select("*")
      .eq("id", data.id)
      .maybeSingle();
    if (!doklad) throw new Error("Doklad sa nezmazal — buď už neexistuje, alebo naň nemáte právo.");
    const { blocekDoKosa } = await import("./doklad-kos.server");
    await blocekDoKosa(supabase, context.userId, doklad);
    return { ok: true };
  });

/** Kbelík so súborom zmazaného záznamu podľa druhu v koši. */
function kosSuboru(druh: unknown): string {
  return druh === "nespracovany" ? "nespracovane" : "expense-receipts";
}

/** Kôš dokladov — po 90 dňoch sa vysype sám (aj sken). */
export const kosDokladovFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: { company_id: string }) => z.object({ company_id: z.string().uuid() }).parse(data))
  .handler(async ({ data, context }) => {
    const supabase = context.supabase as any;
    const hranica = new Date(Date.now() - 90 * 86400000).toISOString();
    const { data: stare } = await supabase
      .from("kos_dokladov")
      .select("id, druh, zaznam")
      .eq("company_id", data.company_id)
      .lt("zmazane_at", hranica);
    for (const r of stare ?? []) {
      const cesta = r.zaznam?.file_path;
      if (cesta) await supabase.storage.from(kosSuboru(r.druh)).remove([cesta]);
      await supabase.from("kos_dokladov").delete().eq("id", r.id);
    }
    const { data: riadky, error } = await supabase
      .from("kos_dokladov")
      .select("id, popis, zmazane_at, zmazal, zaznam")
      .eq("company_id", data.company_id)
      .order("zmazane_at", { ascending: false })
      .limit(500);
    if (error) throw new Error(error.message);
    return (riadky ?? []).map((r: any) => ({
      id: r.id as string,
      popis: r.popis as string,
      zmazaneAt: r.zmazane_at as string,
      datum: (r.zaznam?.issue_date ?? r.zaznam?.udaje?.datumVystavenia ?? null) as string | null,
      suma:
        r.zaznam?.total_amount != null
          ? Number(r.zaznam.total_amount)
          : r.zaznam?.udaje?.celkom != null
            ? Number(r.zaznam.udaje.celkom)
            : null,
      mena: (r.zaznam?.currency ?? "EUR") as string,
    }));
  });

/** Obnovenie z koša — doklad sa vráti s tým istým id aj párovaním na banku. */
export const obnovZKosaFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: { id: string }) => z.object({ id: z.string().uuid() }).parse(data))
  .handler(async ({ data, context }) => {
    const supabase = context.supabase as any;
    const { data: r } = await supabase.from("kos_dokladov").select("*").eq("id", data.id).maybeSingle();
    if (!r) throw new Error("Doklad v koši nie je.");
    // Nespracovaný doklad sa vracia medzi nespracované, ostatné medzi doklady.
    const { error } = await supabase
      .from(r.druh === "nespracovany" ? "nespracovane_doklady" : "expense_documents")
      .insert(r.zaznam);
    if (error) throw new Error(error.message);
    const banka: string[] = r.vazby?.banka ?? [];
    if (banka.length) {
      await supabase
        .from("bank_transactions")
        .update({ matched_expense_id: r.zaznam_id })
        .in("id", banka)
        .is("matched_expense_id", null);
    }
    await supabase.from("kos_dokladov").delete().eq("id", r.id);
    return { ok: true };
  });

/** Natrvalo z koša — so skenom. */
export const zmazZKosaFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: { id: string }) => z.object({ id: z.string().uuid() }).parse(data))
  .handler(async ({ data, context }) => {
    const supabase = context.supabase as any;
    const { data: r } = await supabase
      .from("kos_dokladov")
      .select("id, druh, zaznam")
      .eq("id", data.id)
      .maybeSingle();
    if (!r) throw new Error("Doklad v koši nie je.");
    if (r.zaznam?.file_path) await supabase.storage.from(kosSuboru(r.druh)).remove([r.zaznam.file_path]);
    const { error } = await supabase.from("kos_dokladov").delete().eq("id", r.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const listExpensesFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: { company_id: string; month?: string | null; status?: string | null }) => data)
  .handler(async ({ data, context }) => {
    /*
      Bločky sa otvárajú na všetkých mesiacoch (P-1005), takže strop 500 by
      väčšej firme (PALIERA ich má cez 2 000) ukázal len najnovšie a aj súčty
      by boli len z nich. Načíta sa všetko po stránkach; kreslí sa po dávkach.
    */
    const rows: any[] = [];
    for (let od = 0; ; od += 1000) {
      let q = context.supabase
        .from("expense_documents")
        .select("*")
        .eq("company_id", data.company_id)
        .order("issue_date", { ascending: false, nullsFirst: false })
        .order("created_at", { ascending: false })
        .order("id")
        .range(od, od + 999);
      if (data.status && data.status !== "all") q = q.eq("status", data.status);
      if (data.month) q = vMesiaci(q, data.month);
      const { data: stranka, error } = await q;
      if (error) throw new Error(error.message);
      rows.push(...(stranka ?? []));
      if ((stranka ?? []).length < 1000) break;
    }
    return rows;
  });

/**
 * Koľko dokladov leží mimo vybraného mesiaca a ktorý mesiac je najbližší.
 *
 * Zoznam Dokladov sa otvára na aktuálnom mesiaci a filtruje podľa dátumu
 * vystavenia. Faktúra vystavená 31. 8. a nahratá 3. 9. sa tak hneď po uložení
 * stratí z dohľadu — vyzerá to, že sa neuložila. Zoznam preto musí vedieť
 * povedať, že niečo je inde, a ponúknuť, kde.
 */
export const dokladyMimoMesiacaFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: { company_id: string; month: string }) => data)
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    const [y, m] = data.month.split("-").map(Number);
    if (!y || !m) return { pocet: 0, mesiac: null as string | null };
    const od = `${y}-${String(m).padStart(2, "0")}-01`;
    const do_ = `${m === 12 ? y + 1 : y}-${String(m === 12 ? 1 : m + 1).padStart(2, "0")}-01`;
    // Doklad bez dátumu vystavenia sa v zozname riadi dňom vzniku — tu ide o
    // ten istý pohľad, len naopak, tak sa musí pýtať rovnako.
    const mimo = `or(issue_date.lt.${od},issue_date.gte.${do_})`;
    const bezDatumu = `and(issue_date.is.null,or(created_at.lt.${od},created_at.gte.${do_}))`;

    const { count, error } = await supabase
      .from("expense_documents")
      .select("id", { count: "exact", head: true })
      .eq("company_id", data.company_id)
      .or(`${mimo},${bezDatumu}`);
    if (error) throw new Error(error.message);
    if (!count) return { pocet: 0, mesiac: null as string | null };

    // Najbližší mesiac, kam sa dá skočiť: ten, v ktorom leží najnovší doklad
    // mimo výberu. Vo väčšine prípadov je to práve ten práve nahratý.
    const { data: najnovsi } = await supabase
      .from("expense_documents")
      .select("issue_date, created_at")
      .eq("company_id", data.company_id)
      .or(`${mimo},${bezDatumu}`)
      .order("issue_date", { ascending: false, nullsFirst: false })
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    const den = (najnovsi?.issue_date as string | null) ?? (najnovsi?.created_at as string | null);
    return { pocet: count, mesiac: den ? den.slice(0, 7) : null };
  });

export const getExpenseFileUrlFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: { file_path: string }) => data)
  .handler(async ({ data, context }) => {
    const { data: signed, error } = await context.supabase.storage
      .from("expense-receipts")
      .createSignedUrl(data.file_path, 3600);
    if (error) throw new Error(error.message);
    return { url: signed.signedUrl };
  });

// Export vybraných dokladov ako ZIP (CSV súhrn + pohoda.xml + priložené súbory)
// alebo len pohoda.xml (`format: "xml"`)
export const exportExpensesZipFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    (data: {
      company_id: string;
      ids?: string[];
      month?: string | null;
      mark_exported?: boolean;
      /** Dátum zaúčtovania pre doklady z uzavretého obdobia. */
      datum_zauctovania?: string | null;
      /** `false` = už odovzdané vynechať. */
      aj_odovzdane?: boolean;
      /** Poradie dokladov v dávke (`datum`, `cislo`, `nahratie`). */
      radenie?: "datum" | "cislo" | "nahratie" | null;
      /** Preniesť položky bločkov — prebije nastavenie firmy pre tento export. */
      polozky?: boolean | null;
      /** `xml` = len pohoda.xml bez CSV a skenov; predvolene ZIP. */
      format?: "zip" | "xml";
      /**
       * Človek videl závažné chyby (`zavazne`) a export potvrdil — doklady
       * s obsahovou prekážkou idú do pohoda.xml aj tak.
       */
      potvrdene_varovania?: boolean;
    }) => data,
  )
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    /*
      „ZIP/XML všetko“ posiela id všetkého na obrazovke a bločky sa otvárajú
      na všetkých mesiacoch (PALIERA ich má cez 2 000). Jeden `in(id, …)`
      s viac ako ~350 id je dlhšia adresa, než brána prepustí, a bez
      stránkovania by sa vrátilo najviac 1 000 riadkov — číta sa po dávkach.
    */
    const { riadkyPreIds, vsetkyRiadky } = await import("./strankovanie");
    const dotaz = (od: number, po: number, kus?: string[]) => {
      let q = supabase.from("expense_documents").select("*").eq("company_id", data.company_id);
      if (kus) q = q.in("id", kus);
      if (data.month) q = vMesiaci(q, data.month);
      return q.order("id").range(od, po);
    };
    const vsetky: any[] = data.ids?.length
      ? await riadkyPreIds<any>(data.ids, (kus, od, po) => dotaz(od, po, kus))
      : await vsetkyRiadky<any>((od, po) => dotaz(od, po));
    if (!vsetky.length) throw new Error("Žiadne doklady na export");
    if (data.aj_odovzdane === false) {
      const neodovzdane = vsetky.filter((r: any) => !r.exported_at);
      if (!neodovzdane.length) throw new Error("Všetky vybrané doklady už boli odovzdané.");
      vsetky.splice(0, vsetky.length, ...neodovzdane);
    }
    /*
      Odovzdanie účtovníkovi berie len schválené (keď je schvaľovanie
      zapnuté); obyčajný ZIP na stiahnutie ostáva archívom všetkého.
    */
    const { ok: schvalene, cakaju } = data.mark_exported
      ? await (await import("./schvalovanie.server")).lenSchvalene(supabase, data.company_id, "doklad", vsetky)
      : { ok: vsetky, cakaju: 0 };
    const { zoradNaExport } = await import("./export-radenie");
    const rows = zoradNaExport(schvalene, data.radenie ?? null);
    if (!rows.length) throw new Error(`Vybrané doklady čakajú na schválenie (${cakaju}).`);

    const JSZip = (await import("jszip")).default;
    const zip = new JSZip();

    // CSV súhrn — za pôvodnými stĺpcami rozpis DPH po sadzbách (zaklad_23, dph_23…) a KV.
    const { rozpisBlocku } = await import("./rozuctovanie");
    const { stlpceRozpisu, hodnotaStlpca, kodStlpca } = await import("./rozpis-dph-exportu");
    const rozpisy = rows.map((r: any) => rozpisBlocku(r));
    const stlpceSadzieb = stlpceRozpisu(rozpisy);
    const header = [
      "id",
      "datum",
      "dodavatel",
      "ico",
      "ic_dph",
      "cislo_dokladu",
      "suma_bez_dph",
      "dph",
      "suma_celkom",
      "dph_sadzba",
      "mena",
      "kategoria",
      "poznamka",
      "subor",
      ...stlpceSadzieb.map(kodStlpca),
      "kv_dph",
    ].join(";");
    const escape = (v: unknown) => {
      const s = v == null ? "" : bezVzorca(v);
      return /[;"\n\r]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
    };
    const lines = [header];
    for (const [i, r] of rows.entries()) {
      lines.push(
        [
          r.id,
          r.issue_date ?? "",
          r.supplier_name ?? "",
          r.supplier_ico ?? "",
          r.supplier_ic_dph ?? "",
          r.document_number ?? "",
          r.net_amount ?? "",
          r.vat_amount ?? "",
          r.total_amount ?? "",
          r.vat_rate ?? "",
          r.currency ?? "EUR",
          r.category ?? "",
          r.note ?? "",
          r.file_path ? r.file_path.split("/").pop() : "",
          ...stlpceSadzieb.map((st) => hodnotaStlpca(rozpisy[i] ?? [], st)),
          r.kv_clenenie ?? "",
        ]
          .map(escape)
          .join(";"),
      );
    }
    zip.file("doklady.csv", "\uFEFF" + lines.join("\n"));

    // Pohoda XML — účtovníčka doklady nemusí prepisovať z tabuľky ručne.
    // Kódy predkontácie a členenia DPH sú z nastavení firmy; bez nich sa
    // doklad naimportuje tiež, len ho musí zaúčtovať sama.
    const { data: firma } = await supabase
      .from("companies")
      .select(
        // Celý riadok — kontrola pred Pohodou potrebuje krajinu a režim DPH
        // (neplatiteľ, § 7), XML aj nastavenia exportu a skratky.
        "*",
      )
      .eq("id", data.company_id)
      .single();
    const datumZ = /^\d{4}-\d{2}-\d{2}$/.test(String(data.datum_zauctovania ?? "")) ? String(data.datum_zauctovania) : null;
    const nastavenia = {
      datumZauctovaniaPevny: datumZ,
      predkontaciaPrijata: firma?.pohoda_predkontacia_prijata,
      clenenieDphPrijata: firma?.pohoda_clenenie_dph_prijata,
      predkontaciaDoklady: (firma as any)?.pohoda_predkontacia_doklady,
      clenenieDphDoklady: (firma as any)?.pohoda_clenenie_dph_doklady,
      kvFaktura: (firma as any)?.kv_clenenie_faktura,
      kvPrijata: (firma as any)?.kv_clenenie_prijata,
      kvDoklady: (firma as any)?.kv_clenenie_doklady,
      predkontaciaRozuctovat: (firma as any)?.pohoda_predkontacia_rozuctovat,
      blockyPodlaPlatby: (firma as any)?.pohoda_blocky_agenda === "podla_platby",
      pokladna: (firma as any)?.pohoda_pokladna,
      ...(await (await import("./pokladne.server")).nastaveniaPokladniFirmy(supabase, data.company_id, (firma as any)?.pohoda_pokladna)),
      ...(await (await import("./predkontacie.server")).nastaveniaDokladov(
        supabase,
        { ...(firma ?? {}), id: data.company_id },
        rows,
      )),
      ...(typeof data.polozky === "boolean" ? { polozkyBlockov: data.polozky } : {}),
    };
    // Kontrola pred odovzdaním a XML podľa rokov — rovnaké pre ZIP aj samotné XML.
    /*
      Obrazovka posiela vybrané id bez mesiaca — názov súboru a záznam
      v histórii exportov potom niesli dnešný mesiac aj pri decembrových
      bločkoch. Keď sú všetky doklady z jedného mesiaca, platí ten.
    */
    const mesiaceDokladov = new Set(rows.map((r: any) => String(r.issue_date ?? "").slice(0, 7)));
    const jedenMesiac = mesiaceDokladov.size === 1 ? [...mesiaceDokladov][0] : "";
    const obdobie =
      data.month ?? (/^\d{4}-\d{2}$/.test(jedenMesiac) ? jedenMesiac : new Date().toISOString().slice(0, 7));
    const { pohodaXmlBlockov } = await import("./blocky-pohoda-xml.server");
    // Duplicitný bloček (ten istý QR, alebo dodávateľ + deň + suma) do Pohody nejde.
    {
      const { oznacDuplicity } = await import("./duplicita-zauctovania.server");
      await oznacDuplicity(supabase, data.company_id, "blocek", rows.filter((r: any) => !r.exported_at));
    }
    const { subory: xmlPodlaRoka, preskocene, zavazne } = pohodaXmlBlockov({
      firma,
      rows,
      nastavenia,
      oznacit: Boolean(data.mark_exported),
      datumZauctovania: datumZ,
      obdobie,
      // Závažné chyby export nezastavia — najprv sa vrátia na potvrdenie.
      ajSPrekazkami: true,
    });
    /*
      Prvé volanie so závažnými chybami vráti len ich zoznam — okno sa spýta
      „Exportovať aj tak“ a až potvrdené volanie vyrobí súbor a označí doklady.
    */
    if (zavazne.length && !data.potvrdene_varovania)
      return {
        base64: "",
        filename: "",
        subory: [] as { fileName: string; xml: string }[],
        count: 0,
        v_xml: 0,
        preskocene,
        zavazne,
        varovania: [] as string[],
      };
    for (const x of xmlPodlaRoka) zip.file(x.nazov, x.xml);
    if (zavazne.length)
      zip.file(
        "pohoda-skontrolovat.txt",
        "\uFEFF" +
          "Tieto doklady sú v pohoda.xml napriek závažnej chybe — po importe ich skontrolujte v Pohode:\n" +
          zavazne.map((d) => `- ${d}`).join("\n") +
          "\n",
      );
    /*
      Čo do XML nešlo, musí byť vidieť aj v samotnom ZIP-e — inak to vyzerá,
      že XML „chýba“ (hotovostný bloček bez pokladne, zlá DPH…).
    */
    if (preskocene.length)
      zip.file(
        "pohoda-nevyvezene.txt",
        "\uFEFF" +
          (xmlPodlaRoka.length
            ? "Tieto doklady nie sú v pohoda.xml:\n"
            : "Žiadny doklad neprešiel kontrolou pred Pohodou, preto v ZIP-e nie je pohoda.xml:\n") +
          preskocene.map((d) => `- ${d}`).join("\n") +
          "\n",
      );
    // Samotné XML bez skenov — keď sa nedá nič vyviezť, povie prečo.
    if (data.format === "xml" && !xmlPodlaRoka.length)
      throw new Error(preskocene.join(" · ") || "Nie je čo vyviezť.");

    // Priložené súbory (len do ZIP-u)
    const files = zip.folder("subory")!;
    for (const r of data.format === "xml" ? [] : rows) {
      if (!r.file_path) continue;
      const { data: file } = await supabase.storage.from("expense-receipts").download(r.file_path);
      if (!file) continue;
      const ext = (r.file_path.split(".").pop() || "bin").toLowerCase();
      const namePart = [r.issue_date ?? "no-date", r.supplier_name ?? "doklad", r.id.slice(0, 8)]
        .join("_")
        .replace(/[^a-zA-Z0-9-_ěščřžýáíéúůĎŇŤŠČŘŽÝÁÍÉÚŮ.]+/g, "-");
      files.file(`${namePart}.${ext}`, await file.arrayBuffer());
    }

    const blob = data.format === "xml" ? "" : await zip.generateAsync({ type: "base64" });
    // Firma na konci názvu stiahnutého súboru (Stiahnuté); názvy v ZIP-e ostávajú.
    const { nazovSuboruSFirmou } = await import("./nazov-suboru-firmy");
    const sFirmou = (n: string) => nazovSuboruSFirmou(n, firma);

    if (data.mark_exported) {
      // Čo Pohoda dostala, sa uloží do histórie exportov (porovnanie neskôr).
      const { ulozOdoslaneXml } = await import("./pohoda-odoslane-xml.server");
      const mesiac = obdobie;
      for (const x of xmlPodlaRoka) {
        const jobId = await ulozOdoslaneXml(supabase as any, {
          companyId: data.company_id,
          userId: context.userId as string,
          fileName: sFirmou(
            `pohoda-prijate-doklady-${mesiac}${x.nazov === "pohoda.xml" ? "" : "-" + x.nazov.slice(7, 11)}.xml`,
          ),
          xml: x.xml,
          pocet: x.doklady.length,
        });
        // Po dávkach — dlhý zoznam id v jednej adrese brána neprepustí.
        const idsXml = x.doklady.map((r: any) => r.id as string);
        for (let i = 0; i < idsXml.length; i += 200) {
          const { error: chybaOznacenia } = await supabase
            .from("expense_documents")
            .update({ status: "exported", exported_at: new Date().toISOString(), export_job_id: jobId })
            .in("id", idsXml.slice(i, i + 200));
          if (chybaOznacenia) console.error("[export-blockov] označenie zlyhalo:", chybaOznacenia.message);
        }
      }
    }

    const vXml = xmlPodlaRoka.reduce((s, x) => s + x.doklady.length, 0);
    return {
      base64: blob,
      filename: sFirmou(`doklady-${obdobie}.zip`),
      // Samotné XML pre Pohodu (pri prelome rokov viac súborov).
      subory: data.format === "xml" ? xmlPodlaRoka.map((x) => ({ fileName: sFirmou(x.fileName), xml: x.xml })) : [],
      count: data.format === "xml" ? vXml : rows.length,
      /** Koľko dokladov je v XML pre Pohodu (zvyšok je v `preskocene`). */
      v_xml: vXml,
      preskocene,
      zavazne: [] as string[],
      varovania: [] as string[],
    };
  });

/**
 * Preddefinované poznámky firmy — načítať (pre agendu), pridať, odobrať.
 * Číselník je v `preddefinovane_poznamky` a číta sa cez RLS prihláseného;
 * `zoznam` (holé texty) ostáva kvôli starším volajúcim.
 */
export const poznamkySablonyFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) =>
    z
      .object({
        company_id: z.string().uuid(),
        agenda: z.enum(["faktura", "prijata_faktura", "blocek", "nespracovane"]).optional(),
        pridat: z.string().trim().min(1).max(2000).optional(),
        odobrat: z.string().max(2000).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const supabase = context.supabase as any;
    const { poznamkyPreAgendu } = await import("./preddefinovane-poznamky");
    const nacitaj = async () => {
      const { data: riadky, error } = await supabase
        .from("preddefinovane_poznamky")
        .select("id, nazov, text, agendy, poradie")
        .eq("company_id", data.company_id)
        .order("poradie")
        .limit(500);
      if (error) throw new Error(error.message);
      return (riadky ?? []) as Array<{ id: string; nazov: string; text: string; agendy: string[]; poradie: number }>;
    };
    let vsetky = await nacitaj();
    if (data.pridat && !vsetky.some((p) => p.text === data.pridat)) {
      const { error } = await supabase.from("preddefinovane_poznamky").insert({
        company_id: data.company_id,
        nazov: data.pridat.replace(/\s+/g, " ").slice(0, 60),
        text: data.pridat,
        // Uložená z dokladu platí najprv tam, kde vznikla.
        agendy: data.agenda ? [data.agenda] : [],
        poradie: vsetky.length + 1,
      });
      if (error) throw new Error(error.message);
    }
    if (data.odobrat) {
      const { error } = await supabase
        .from("preddefinovane_poznamky")
        .delete()
        .eq("company_id", data.company_id)
        .eq("text", data.odobrat);
      if (error) throw new Error(error.message);
    }
    if (data.pridat || data.odobrat) vsetky = await nacitaj();
    const polozky = poznamkyPreAgendu(vsetky, data.agenda ?? null);
    return { zoznam: polozky.map((p) => p.text), polozky };
  });

/**
 * Čo si človek môže v appke prednastaviť pred skenovaním: otvorené zákazky
 * a aktívne predkontácie firmy.
 */
export const predvolbySkenuFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: { company_id: string }) => z.object({ company_id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const supabase = context.supabase as any;
    const [{ data: zakazky }, { data: predkontacie }] = await Promise.all([
      supabase
        .from("jobs")
        .select("id, job_number, name, status")
        .eq("company_id", data.company_id)
        .neq("status", "closed")
        .order("created_at", { ascending: false })
        .limit(100),
      supabase
        .from("predkontacie")
        .select("kod, popis")
        .eq("company_id", data.company_id)
        .eq("druh", "predkontacia")
        .eq("aktivne", true)
        .order("kod")
        .limit(300),
    ]);
    return {
      zakazky: (zakazky ?? []).map((z: any) => ({
        id: String(z.id),
        nazov: [z.job_number, z.name].filter(Boolean).join(" · ") || "Zákazka",
      })),
      predkontacie: (predkontacie ?? []).map((p: any) => ({ kod: String(p.kod), popis: String(p.popis ?? "") })),
    };
  });
