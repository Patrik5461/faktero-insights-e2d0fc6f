import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/*
  Sociálna poisťovňa — serverové funkcie pre Nastavenia, stránku
  /socialna-poistovna, prehľad a kartu zamestnanca.

  Každá funkcia najprv overí prístup (`overPristup`, oblasť „zamestnanci“;
  pripojenie len správca; odosielanie správca alebo vlastný prístup
  s „Upravovať“) a až potom číta/píše servisným kľúčom a volá SP
  (pamäť faktero-bezpecnost-audit-2026-10). Rodné čísla dešifruje len server.

  Do tohto súboru nepatria obyčajné exporty so serverovým kódom — balí sa aj
  pre prehliadač (pamäť faktero-functions-export-do-prehliadaca).

  Lokálne ukážky bez SP a bez databázy: SOCPOIST_DEMO=1 (nie v produkcii) —
  funkcie vrátia podvrhnuté dáta z `socpoist/demo.server.ts` a nič nezapíšu.
*/

const Id = z.string().uuid();
const Firma = z.object({ company_id: Id });
const Obdobie = z.string().regex(/^\d{4}-\d{2}$/);
const VelkyObjekt = z.record(z.any()).refine((o) => JSON.stringify(o).length < 400_000, "Príliš veľký formulár.");

type Uroven = "citanie" | "sprava" | "odosielanie";

async function demo() {
  const { jeDemo } = await import("./socpoist/demo.server");
  return jeDemo();
}

/** Prístup + firma (len slovenská — SP je slovenská inštitúcia). */
async function pristup(context: any, companyId: string, uroven: Uroven) {
  const { overPristup } = await import("./over-pristup");
  const rola = await overPristup(context, companyId, {
    oblast: "zamestnanci",
    zapis: uroven !== "citanie",
    spravca: uroven === "sprava",
  });
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const db = supabaseAdmin as any;
  const [{ data: firma }, { data: clen }] = await Promise.all([
    db.from("companies").select("id, name, ico, dic, ic_dph, country, email, phone, iban").eq("id", companyId).maybeSingle(),
    db.from("company_users").select("role, permissions").eq("company_id", companyId).eq("user_id", context.userId).maybeSingle(),
  ]);
  if (!firma) throw new Error("Firma sa nenašla.");
  if ((firma.country ?? "SK") !== "SK") throw new Error("Sociálna poisťovňa je len pre slovenské firmy.");
  const { smieOdosielatDoSp, smieSpravovatSp, HLASKA_ODOSIELANIE } = await import("./socpoist/pristup");
  if (uroven === "odosielanie" && !smieOdosielatDoSp(rola, clen?.permissions)) throw new Error(HLASKA_ODOSIELANIE);
  return {
    db,
    firma,
    rola,
    mozeSpravovat: smieSpravovatSp(rola),
    mozeOdosielat: smieOdosielatDoSp(rola, clen?.permissions),
  };
}

async function vyzadujPripojenie(db: any, companyId: string, potrebujeVs = true) {
  const { nacitajPripojenie } = await import("./socpoist/pripojenie.server");
  const p = await nacitajPripojenie(db, companyId);
  if (!p || !p.token_koniec) throw new Error("Sociálna poisťovňa nie je pripojená — vložte OFFLINE token v Nastaveniach → Sociálna poisťovňa.");
  if (potrebujeVs && !p.vs) throw new Error("Doplňte variabilný symbol zamestnávateľa v Nastaveniach → Sociálna poisťovňa.");
  return p;
}

/* ── Stav a pripojenie ──────────────────────────────────────────────────── */

export const stavSpFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => Firma.parse(d))
  .handler(async ({ data, context }) => {
    if (await demo()) return (await import("./socpoist/demo.server")).demoStav();
    const { db, firma, mozeSpravovat, mozeOdosielat } = await pristup(context, data.company_id, "citanie");
    const { nacitajPripojenie } = await import("./socpoist/pripojenie.server");
    const { stavTokenu, platnostTokenu } = await import("./socpoist/token");
    const { upozorneniaSp } = await import("./socpoist/upozornenia");
    const p = await nacitajPripojenie(db, data.company_id);
    const maToken = Boolean(p?.token_koniec);
    const pl = platnostTokenu(null, p?.token_pouzity_at ?? p?.token_vlozeny_at ?? null, null);
    const token = stavTokenu({
      platiDo: p?.token_plati_do ?? null,
      necinnostDo: pl.necinnostDo,
      maToken,
      odmietnuty: p?.stav === "token",
    });
    return {
      pripojenie: p,
      token,
      necinnostDo: maToken ? pl.necinnostDo : null,
      upozornenia: p ? upozorneniaSp({ ...p, maToken }) : [],
      mozeSpravovat,
      mozeOdosielat,
      firma: { nazov: firma.name as string, ico: firma.ico as string | null, dic: firma.dic as string | null },
    };
  });

export const ulozPripojenieSpFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) =>
    Firma.extend({
      token: z.string().max(20_000).optional(),
      vs: z
        .string()
        .trim()
        .nullish()
        .transform((v) => (v ? v.replace(/\s/g, "") : null))
        .refine((v) => v == null || /^\d{10}$/.test(v), "Variabilný symbol zamestnávateľa má 10 číslic."),
      kod_reg_szco: z
        .string()
        .trim()
        .nullish()
        .transform((v) => (v ? v : null))
        .refine((v) => v == null || /^[A-Za-z0-9_-]{1,40}$/.test(v), "Neplatný kód registra."),
      auto_sync: z.boolean().optional(),
    }).parse(d),
  )
  .handler(async ({ data, context }) => {
    if (await demo()) return { ok: true, overenie: { ok: true as const, odpoved: "OK (demo)" } };
    const { db } = await pristup(context, data.company_id, "sprava");
    const { zastavTestovaciu, ulozToken, overPripojenie } = await import("./socpoist/pripojenie.server");
    const token = data.token?.trim();
    if (token) {
      await zastavTestovaciu(data.company_id);
      const { chybaVlozenehoTokenu } = await import("./socpoist/token");
      const chyba = chybaVlozenehoTokenu(token);
      if (chyba) throw new Error(chyba);
      const { SpKlient } = await import("./socpoist/klient.server");
      SpKlient.zabudni(data.company_id);
      await ulozToken(db, data.company_id, token, context.userId);
    }
    const zmena: Record<string, unknown> = { company_id: data.company_id };
    if (data.vs !== undefined) zmena.vs = data.vs;
    if (data.kod_reg_szco !== undefined) zmena.kod_reg_szco = data.kod_reg_szco;
    if (data.auto_sync !== undefined) zmena.auto_sync = data.auto_sync;
    const { error } = await db.from("sp_pripojenia").upsert(zmena, { onConflict: "company_id" });
    if (error) throw new Error(error.message);
    // Nový token sa hneď overí — človek sa dozvie chybu teraz, nie o deň v e-maile.
    const overenie = token ? await overPripojenie(db, data.company_id) : null;
    return { ok: true, overenie };
  });

export const overPripojenieSpFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => Firma.parse(d))
  .handler(async ({ data, context }) => {
    if (await demo()) return { ok: true as const, odpoved: "OK at 2026-12-08T10:00:00 (demo)" };
    const { db } = await pristup(context, data.company_id, "citanie");
    const { zastavTestovaciu, overPripojenie } = await import("./socpoist/pripojenie.server");
    await zastavTestovaciu(data.company_id);
    await vyzadujPripojenie(db, data.company_id, false);
    return overPripojenie(db, data.company_id);
  });

export const odpojSpFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => Firma.parse(d))
  .handler(async ({ data, context }) => {
    if (await demo()) return { ok: true };
    const { db } = await pristup(context, data.company_id, "sprava");
    const { SpKlient } = await import("./socpoist/klient.server");
    SpKlient.zabudni(data.company_id);
    // Odoslané dokumenty (audit) ostávajú; zmaže sa token a kópia údajov zo SP.
    await db.from("sp_cache").delete().eq("company_id", data.company_id);
    const { error } = await db.from("sp_pripojenia").delete().eq("company_id", data.company_id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/* ── Synchronizácia a údaje ─────────────────────────────────────────────── */

export const spustiSyncSpFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => Firma.parse(d))
  .handler(async ({ data, context }) => {
    if (await demo()) return { spustene: true, uzBezi: false };
    const { db } = await pristup(context, data.company_id, "citanie");
    const { zastavTestovaciu } = await import("./socpoist/pripojenie.server");
    await zastavTestovaciu(data.company_id);
    await vyzadujPripojenie(db, data.company_id, false);
    const { spustiSynchronizaciu } = await import("./socpoist/sync.server");
    return spustiSynchronizaciu(data.company_id);
  });

const DRUHY_CACHE = [
  "saldokonto",
  "chyby_registracie",
  "registracia_zamestnavatela",
  "pocty_zamestnancov",
  "register_zamestnancov",
  "mv",
  "vpp",
  "eldp",
  "epn",
  "epn_zoznam",
  "epn_oznamenia",
  "nd_OS",
  "nd_MAT",
  "nd_TEH",
  "nd_zoznam",
  "szco",
] as const;

/** Kópia údajov zo SP (bez čakania na SP). */
export const dataSpFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => Firma.extend({ druhy: z.array(z.enum(DRUHY_CACHE)).min(1).max(16) }).parse(d))
  .handler(async ({ data, context }) => {
    if (await demo()) return (await import("./socpoist/demo.server")).demoData(data.druhy);
    const { db } = await pristup(context, data.company_id, "citanie");
    const { data: riadky, error } = await db
      .from("sp_cache")
      .select("druh, kluc, data, stiahnute_at")
      .eq("company_id", data.company_id)
      .in("druh", data.druhy)
      .order("kluc", { ascending: false })
      .limit(1000);
    if (error) throw new Error(error.message);
    const out: Record<string, { kluc: string; data: any; stiahnute_at: string }[]> = {};
    for (const d of data.druhy) out[d] = [];
    for (const r of (riadky ?? []) as any[]) out[r.druh]!.push({ kluc: r.kluc, data: r.data, stiahnute_at: r.stiahnute_at });
    return out;
  });

const DRUHY_DETAILU = ["mv", "vpp", "rlfo", "eldp", "chyby", "knr", "epn", "epn_oznamenie", "nd", "nd_oznamenie", "szco"] as const;

/** Detail zo SP naživo (jedno rýchle volanie), uloží sa aj do kópie. */
export const detailSpFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) =>
    Firma.extend({
      druh: z.enum(DRUHY_DETAILU),
      id: z.string().trim().min(1).max(80),
      typ: z.enum(["OS", "MAT", "TEH"]).optional(),
    }).parse(d),
  )
  .handler(async ({ data, context }) => {
    if (await demo()) return (await import("./socpoist/demo.server")).demoDetail(data.druh, data.id);
    const { db } = await pristup(context, data.company_id, "citanie");
    const { zastavTestovaciu, klientFirmy, zapisStav } = await import("./socpoist/pripojenie.server");
    await zastavTestovaciu(data.company_id);
    const p = await vyzadujPripojenie(db, data.company_id, data.druh !== "szco");
    const klient = await klientFirmy(db, data.company_id);
    const vs = p.vs ?? "";
    const typ = data.typ ?? "OS";
    try {
      let vysledok: any;
      switch (data.druh) {
        case "mv":
          vysledok = (await klient.detailMv(vs, data.id))?.responseData;
          break;
        case "vpp":
          vysledok = (await klient.detailVpp(vs, data.id))?.responseData;
          break;
        case "rlfo":
          vysledok = (await klient.detailRlfo(vs, data.id))?.responseData;
          break;
        case "eldp":
          vysledok = (await klient.detailEldp(vs, data.id))?.responseData;
          break;
        case "chyby":
          vysledok = (await klient.chybyDokumentu(vs, data.id))?.responseData;
          break;
        case "knr":
          vysledok = (await klient.chybyKnr(vs, data.id))?.responseData;
          break;
        case "epn":
          vysledok = (await klient.detailEpnRozsireny(data.id, vs))?.responseData;
          break;
        case "epn_oznamenie":
          vysledok = (await klient.detailOznameniaEpn(data.id, vs))?.responseData;
          break;
        case "nd":
          vysledok = (await klient.detailNd(typ, data.id, vs, true))?.responseData;
          break;
        case "nd_oznamenie":
          vysledok = (await klient.detailOznameniaNd(typ, data.id, vs))?.responseData;
          break;
        case "szco": {
          if (!p.kod_reg_szco) throw new Error("Doplňte kód registra SZČO v Nastaveniach.");
          vysledok = await klient.detailSzco(p.kod_reg_szco, data.id);
          break;
        }
      }
      const { ulozCache } = await import("./socpoist/sync.server");
      await ulozCache(db, data.company_id, `detail:${data.druh}`, data.id, vysledok ?? {});
      return { data: vysledok ?? null };
    } catch (e) {
      const { popisChybySp, jeChybaTokenu } = await import("./socpoist/chyby");
      if (jeChybaTokenu(e)) await zapisStav(db, data.company_id, e);
      throw new Error(popisChybySp(e));
    }
  });

/** Zoznam za konkrétne obdobie naživo (MV, VPP, register zamestnancov). */
export const prehladObdobiaSpFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => Firma.extend({ druh: z.enum(["mv", "vpp", "register"]), obdobie: Obdobie }).parse(d))
  .handler(async ({ data, context }) => {
    if (await demo()) return (await import("./socpoist/demo.server")).demoObdobie(data.druh, data.obdobie);
    const { db } = await pristup(context, data.company_id, "citanie");
    const { zastavTestovaciu, klientFirmy } = await import("./socpoist/pripojenie.server");
    await zastavTestovaciu(data.company_id);
    const p = await vyzadujPripojenie(db, data.company_id);
    const klient = await klientFirmy(db, data.company_id);
    const obdobie = Number(data.obdobie.replace("-", ""));
    try {
      const r =
        data.druh === "mv"
          ? await klient.zoznamMv(p.vs!, obdobie)
          : data.druh === "vpp"
            ? await klient.zoznamVpp(p.vs!, obdobie)
            : await klient.registerZamestnancov(p.vs!, obdobie);
      const zoznam = (r as any)?.responseData ?? [];
      const { ulozCache } = await import("./socpoist/sync.server");
      await ulozCache(db, data.company_id, data.druh === "register" ? "register_zamestnancov" : data.druh, String(obdobie), zoznam);
      return { zoznam };
    } catch (e) {
      const { popisChybySp } = await import("./socpoist/chyby");
      throw new Error(popisChybySp(e));
    }
  });

/* ── Zamestnanec: RČ dešifruje len server ───────────────────────────────── */

async function rcZamestnanca(db: any, companyId: string, employeeId: string, userId: string): Promise<string | null> {
  const { data: z } = await db.from("employees").select("id").eq("id", employeeId).eq("company_id", companyId).maybeSingle();
  if (!z) throw new Error("Zamestnanec sa nenašiel.");
  // Servisné odšifrovanie zapíše prístup do auditu zamestnanca (employee_access_log).
  const { data, error } = await db.rpc("employee_get_pii_service", { _employee_id: employeeId, _user_id: userId });
  if (error) throw new Error(error.message);
  const rc = (Array.isArray(data) ? data[0] : data)?.rodne_cislo ?? null;
  return rc ? String(rc).replace(/[\s/]/g, "") : null;
}

/** Registračné listy a IČPV zamestnanca v SP. */
export const rlfoZamestnancaSpFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => Firma.extend({ employee_id: Id }).parse(d))
  .handler(async ({ data, context }) => {
    if (await demo()) return (await import("./socpoist/demo.server")).demoRlfoZamestnanca();
    const { db } = await pristup(context, data.company_id, "citanie");
    const { zastavTestovaciu, klientFirmy } = await import("./socpoist/pripojenie.server");
    await zastavTestovaciu(data.company_id);
    const p = await vyzadujPripojenie(db, data.company_id);
    const rc = await rcZamestnanca(db, data.company_id, data.employee_id, context.userId);
    if (!rc) return { maRc: false, listy: [], icpv: [] };
    const klient = await klientFirmy(db, data.company_id);
    try {
      const [listy, icpv] = await Promise.all([klient.zoznamRlfo(p.vs!, rc), klient.icpvPodlaRc(p.vs!, rc)]);
      return { maRc: true, listy: listy?.responseData ?? [], icpv: icpv?.responseData ?? [] };
    } catch (e) {
      const { popisChybySp } = await import("./socpoist/chyby");
      throw new Error(popisChybySp(e));
    }
  });

async function zostavovatel(db: any, userId: string, firma: any) {
  const { data: prof } = await db.from("profiles").select("full_name, email, phone").eq("id", userId).maybeSingle();
  const meno = String(prof?.full_name ?? "").trim();
  const [krstne, ...zvysok] = meno.split(/\s+/);
  return {
    zostavil: meno.slice(0, 30),
    meno: krstne ?? "",
    priezvisko: zvysok.join(" "),
    tel: String(prof?.phone ?? firma.phone ?? ""),
    mail: String(prof?.email ?? firma.email ?? ""),
  };
}

/** Predvyplnený registračný list z karty zamestnanca (bez RČ — doplní ho server pri náhľade). */
export const predvyplnRlfoFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) =>
    Firma.extend({ employee_id: Id, typ: z.enum(["PA", "OD", "ZM", "PE", "ZP"]) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    if (await demo()) return (await import("./socpoist/demo.server")).demoPredvyplnRlfo(data.employee_id, data.typ);
    const { db, firma } = await pristup(context, data.company_id, "citanie");
    const { data: z } = await db
      .from("employees")
      .select("id, first_name, last_name, birth_date, birth_place, nationality, email, phone, street, city, zip, country, iban, start_date, end_date")
      .eq("id", data.employee_id)
      .eq("company_id", data.company_id)
      .maybeSingle();
    if (!z) throw new Error("Zamestnanec sa nenašiel.");
    const { data: zmluvy } = await db
      .from("employee_contracts")
      .select("kind, start_date, end_date, weekly_hours, status")
      .eq("employee_id", data.employee_id)
      .eq("company_id", data.company_id)
      .order("start_date", { ascending: false })
      .limit(5);
    const zmluva = ((zmluvy ?? []) as any[]).find((k) => k.status === "active") ?? (zmluvy ?? [])[0] ?? null;
    const { typZecZoZmluvy, pohlavieZRc } = await import("./socpoist/formulare");
    const { rozdelUlicu } = await import("./socpoist/xml");
    const rc = await rcZamestnanca(db, data.company_id, data.employee_id, context.userId);
    const { typZec, zecPomer } = typZecZoZmluvy(zmluva?.kind);
    const dohoda = typZec.startsWith("ZECD");
    const ul = rozdelUlicu(z.street);
    const nastup = zmluva?.start_date ?? z.start_date ?? null;
    const koniec = zmluva?.end_date ?? z.end_date ?? null;
    const fo = {
      rc: "",
      priezvisko: z.last_name ?? "",
      meno: z.first_name ?? "",
      datumNarodenia: z.birth_date ?? null,
      email: z.email ?? null,
      telefon: z.phone ?? null,
    };
    const adresa = z.city
      ? { ulica: ul.ulica || null, oCislo: ul.cislo || null, supCislo: null, obec: z.city, psc: String(z.zip ?? "").replace(/\s/g, ""), stat: (z.country ?? "SK").toUpperCase().slice(0, 2) }
      : null;
    const spolocne = { employee_id: data.employee_id, fo, typZec };
    let list: any;
    switch (data.typ) {
      case "PA":
        list = {
          ...spolocne,
          typ: "PA",
          datVznikPoist: nastup ?? "",
          datVznikPV: dohoda ? nastup : null,
          statP: (z.nationality ?? "SK").toUpperCase().slice(0, 2),
          miestoNarodenia: z.birth_place ?? null,
          pohlavie: pohlavieZRc(rc),
          zamSUcastou: false,
          par7ods2: false,
          zecPomer,
          adresa,
          ucet: z.iban ? { iban: z.iban, sposobVyplaty: "0" } : { sposobVyplaty: "1" },
          miestoVykonuPrace: "",
          druhVykonavanejPrace: "",
          rozsahPracovnehoCasu: zmluva?.weekly_hours ? Number(zmluva.weekly_hours) : dohoda ? 99.99 : null,
        };
        break;
      case "OD":
        list = {
          ...spolocne,
          typ: "OD",
          druh: dohoda ? "D" : "PP",
          datVzniku: nastup,
          datZaniku: koniec ?? "",
          datVznikPV: dohoda ? nastup : null,
        };
        break;
      case "ZM":
        list = { ...spolocne, typ: "ZM", datUplatnenia: "", adresa, ucet: z.iban ? { iban: z.iban, sposobVyplaty: "0" } : null };
        break;
      case "PE":
        list = { ...spolocne, typ: "PE", vznik: { datum: "", dovod: 1 }, zanik: null };
        break;
      case "ZP":
        list = { ...spolocne, typ: "ZP", datVznikPoist: nastup, datZruseniaPoist: nastup ?? "" };
        break;
    }
    const kto = await zostavovatel(db, context.userId, firma);
    return {
      list,
      maRc: Boolean(rc),
      vystavenie: { zostavil: kto.zostavil, tel: kto.tel, mail: kto.mail, datum: new Date().toISOString().slice(0, 10) },
      zamestnanec: { meno: `${z.first_name ?? ""} ${z.last_name ?? ""}`.trim() },
    };
  });

async function rlfoVstup(db: any, companyId: string, userId: string, formular: any) {
  const p = await vyzadujPripojenie(db, companyId);
  const { data: firma } = await db.from("companies").select("name, ico, dic").eq("id", companyId).maybeSingle();
  const listy = [];
  for (const l of (formular?.listy ?? []) as any[]) {
    if (!l?.employee_id) throw new Error("Registračný list musí patriť zamestnancovi z karty.");
    const rc = await rcZamestnanca(db, companyId, String(l.employee_id), userId);
    const { employee_id: _e, ...bez } = l;
    listy.push({ ...bez, fo: { ...(l.fo ?? {}), rc: rc ?? "" } });
  }
  const { verziaRlzec } = await import("./socpoist/rlfo");
  return {
    zamestnavatel: { vs: p.vs!, ico: firma?.ico ?? null, dic: firma?.dic ?? null, nazov: String(firma?.name ?? "") },
    listy,
    vystavenie: formular?.vystavenie ?? { zostavil: "", tel: "", mail: "" },
    verzia: formular?.verzia ?? verziaRlzec(new Date().toISOString().slice(0, 10)),
  };
}

/** Náhľad registračného listu: XML (s RČ — vidí ho len oprávnený, prístup je v audite), chyby, XSD. */
export const nahladRlfoFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => Firma.extend({ formular: VelkyObjekt }).parse(d))
  .handler(async ({ data, context }) => {
    if (await demo()) return (await import("./socpoist/demo.server")).demoNahladRlfo(data.formular);
    const { db } = await pristup(context, data.company_id, "citanie");
    const vstup = await rlfoVstup(db, data.company_id, context.userId, data.formular);
    const { rlfoXml, chybyRlfo, suhrnRlfo } = await import("./socpoist/rlfo");
    const chyby = chybyRlfo(vstup as any);
    let xml = "";
    try {
      xml = rlfoXml(vstup as any);
    } catch (e) {
      chyby.push((e as Error).message);
    }
    const { overProtiXsd } = await import("./socpoist/xsd.server");
    const xsd = xml ? await overProtiXsd(xml, `http://socpoist.sk/xsd/rlzec${vstup.verzia}`) : null;
    return { xml, chyby, xsd, suhrn: suhrnRlfo(vstup as any) };
  });

async function spustiOdoslanie(id: string) {
  const { vykonajOdoslanie } = await import("./socpoist/odoslanie.server");
  void vykonajOdoslanie(id).catch((e) => console.error("[socpoist-odoslanie]", id, (e as Error)?.message));
}

async function pripravAOdosli(args: Parameters<typeof import("./socpoist/odoslanie.server").pripravOdoslanie>[0]) {
  const { pripravOdoslanie } = await import("./socpoist/odoslanie.server");
  const { id } = await pripravOdoslanie(args);
  await spustiOdoslanie(id);
  return { id };
}

export const odosliRlfoFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => Firma.extend({ formular: VelkyObjekt, aj_po_neistom: z.boolean().optional() }).parse(d))
  .handler(async ({ data, context }) => {
    if (await demo()) return { id: "00000000-0000-4000-8000-000000000001" };
    const { db } = await pristup(context, data.company_id, "odosielanie");
    const { zastavTestovaciu } = await import("./socpoist/pripojenie.server");
    await zastavTestovaciu(data.company_id);
    // XML sa zostaví znova na serveri — prehliadaču sa neverí.
    const vstup = await rlfoVstup(db, data.company_id, context.userId, data.formular);
    const { rlfoXml, chybyRlfo, suhrnRlfo, TYPY_RL } = await import("./socpoist/rlfo");
    const chyby = chybyRlfo(vstup as any);
    if (chyby.length) throw new Error(chyby.join(" "));
    const xml = rlfoXml(vstup as any);
    const { overProtiXsd } = await import("./socpoist/xsd.server");
    const xsd = await overProtiXsd(xml, `http://socpoist.sk/xsd/rlzec${vstup.verzia}`);
    if (xsd.overene && xsd.chyby.length) throw new Error(`XML nezodpovedá schéme SP: ${xsd.chyby.slice(0, 3).join(" · ")}`);
    const s = suhrnRlfo(vstup as any);
    const prvy = (vstup.listy[0] ?? {}) as any;
    return pripravAOdosli({
      companyId: data.company_id,
      userId: context.userId,
      druh: "rlfo",
      obsah: xml,
      nazov: `${s.typy.map((t) => TYPY_RL[t as keyof typeof TYPY_RL]).join(", ")}: ${s.mena.join(", ")}`,
      employeeId: vstup.listy.length === 1 ? (data.formular as any).listy?.[0]?.employee_id ?? null : null,
      obdobie: String(prvy.datVznikPoist ?? prvy.datZaniku ?? prvy.datUplatnenia ?? "").slice(0, 7) || null,
      zdroj: "formular",
      suhrn: s,
      ajPoNeistom: data.aj_po_neistom,
    });
  });

/* ── Výkazy (MV / VPP) ──────────────────────────────────────────────────── */

export const predvyplnVykazFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => Firma.extend({ druh: z.enum(["MV", "VPP"]), obdobie: Obdobie }).parse(d))
  .handler(async ({ data, context }) => {
    if (await demo()) return (await import("./socpoist/demo.server")).demoPredvyplnVykaz(data.druh, data.obdobie);
    const { db, firma } = await pristup(context, data.company_id, "citanie");
    const prvy = `${data.obdobie}-01`;
    const [r, m] = data.obdobie.split("-").map(Number) as [number, number];
    const posledny = new Date(Date.UTC(r, m, 0)).toISOString().slice(0, 10);
    const [{ data: zam }, { data: zml }] = await Promise.all([
      db
        .from("employees")
        .select("id, first_name, last_name, start_date, end_date, status")
        .eq("company_id", data.company_id)
        .or(`end_date.is.null,end_date.gte.${prvy}`)
        .or(`start_date.is.null,start_date.lte.${posledny}`),
      db
        .from("employee_contracts")
        .select("employee_id, kind, start_date, end_date, salary, salary_period, status")
        .eq("company_id", data.company_id)
        .lte("start_date", posledny),
    ]);
    // Len či RČ v karte je (bez odšifrovania) — doplní ho server až pri náhľade.
    const idcka = ((zam ?? []) as any[]).map((z) => z.id);
    const { data: sRcRiadky } = idcka.length
      ? await db.from("employees").select("id").in("id", idcka).not("rodne_cislo_enc", "is", null)
      : { data: [] };
    const sRc = new Set(((sRcRiadky ?? []) as any[]).map((r) => r.id as string));
    const { typZecZoZmluvy, predvolenyRozsah } = await import("./socpoist/formulare");
    const { dniPoisteniaVMesiaci } = await import("./socpoist/vykazy");
    const riadky = [];
    for (const z of (zam ?? []) as any[]) {
      const zmluva = ((zml ?? []) as any[])
        .filter((k) => k.employee_id === z.id && (!k.end_date || k.end_date >= prvy))
        .sort((a, b) => String(b.start_date).localeCompare(String(a.start_date)))[0];
      const { typZec } = typZecZoZmluvy(zmluva?.kind);
      riadky.push({
        employee_id: z.id,
        meno: `${z.first_name ?? ""} ${z.last_name ?? ""}`.trim(),
        typZec,
        pocDni: dniPoisteniaVMesiaci(data.obdobie, zmluva?.start_date ?? z.start_date, zmluva?.end_date ?? z.end_date),
        vz: zmluva?.salary_period === "mesacne" && zmluva?.salary ? Number(zmluva.salary) : 0,
        rozsah: predvolenyRozsah(typZec),
        pocetHodin: null,
        obdobie: data.druh === "VPP" ? data.obdobie : null,
        maRc: sRc.has(z.id),
      });
    }
    const kto = await zostavovatel(db, context.userId, firma);
    return {
      formular: {
        druh: data.druh,
        obdobie: data.obdobie,
        denVyplaty: null,
        typVykazu: "R" as const,
        fOsoba: { priezvisko: kto.priezvisko, meno: kto.meno, tel: kto.tel, mail: kto.mail },
        zostavil: kto.zostavil,
        datum: new Date().toISOString().slice(0, 10),
        iban: firma.iban ?? null,
        riadky,
      },
    };
  });

async function vykazVstup(db: any, companyId: string, userId: string, f: any) {
  const p = await vyzadujPripojenie(db, companyId);
  const { data: firma } = await db.from("companies").select("name, ico, dic, phone, email").eq("id", companyId).maybeSingle();
  const riadky = [];
  for (const r of (f?.riadky ?? []) as any[]) {
    const rc = r?.employee_id ? await rcZamestnanca(db, companyId, String(r.employee_id), userId) : String(r?.rc ?? "");
    const { employee_id: _e, maRc: _m, ...bez } = r ?? {};
    riadky.push({ ...bez, rc: rc ?? "", vz: Number(bez.vz) || 0, pocDni: Number(bez.pocDni) || 0 });
  }
  return {
    druh: f?.druh,
    obdobie: f?.obdobie,
    denVyplaty: f?.denVyplaty ?? null,
    typVykazu: f?.typVykazu === "O" ? "O" : "R",
    cisloVykazu: f?.cisloVykazu ?? null,
    zamestnavatel: {
      vs: p.vs!,
      ico: firma?.ico ?? null,
      dic: firma?.dic ?? null,
      nazov: String(firma?.name ?? ""),
      tel: firma?.phone ?? null,
      mail: firma?.email ?? null,
      iban: f?.iban ?? null,
    },
    fOsoba: f?.fOsoba ?? { priezvisko: "", meno: "", tel: "", mail: "" },
    zostavil: String(f?.zostavil ?? ""),
    datum: f?.datum ?? null,
    riadky,
  };
}

export const nahladVykazuFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => Firma.extend({ formular: VelkyObjekt }).parse(d))
  .handler(async ({ data, context }) => {
    if (await demo()) return (await import("./socpoist/demo.server")).demoNahladVykazu(data.formular);
    const { db } = await pristup(context, data.company_id, "citanie");
    const vstup: any = await vykazVstup(db, data.company_id, context.userId, data.formular);
    const { vykazXml, vypocitajVykaz, chybyVykazu } = await import("./socpoist/vykazy");
    const chyby = chybyVykazu(vstup);
    let xml = "";
    let vypocet: any = null;
    try {
      vypocet = vypocitajVykaz(vstup);
      xml = vykazXml(vstup, vypocet);
    } catch (e) {
      chyby.push((e as Error).message);
    }
    const { overProtiXsd } = await import("./socpoist/xsd.server");
    const xsd = xml ? await overProtiXsd(xml, vstup.druh === "MV" ? "http://socpoist.sk/xsd/mvpp2026" : "http://socpoist.sk/xsd/vpp2026") : null;
    // Rodné čísla sa v súhrne nevracajú — riadky v rovnakom poradí ako vo formulári.
    const sumy = vypocet
      ? {
          poistne: vypocet.poistne,
          spolu: vypocet.spolu,
          spoluZamestnanec: vypocet.spoluZamestnanec,
          spoluZamestnavatel: vypocet.spoluZamestnavatel,
          sadzbyOd: vypocet.sadzbyOd,
          riadky: vypocet.riadky.map((r: any) => ({ vypocet: r.vypocet })),
        }
      : null;
    return { xml, chyby, xsd, sumy };
  });

export const odosliVykazFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => Firma.extend({ formular: VelkyObjekt, aj_po_neistom: z.boolean().optional() }).parse(d))
  .handler(async ({ data, context }) => {
    if (await demo()) return { id: "00000000-0000-4000-8000-000000000002" };
    const { db } = await pristup(context, data.company_id, "odosielanie");
    const { zastavTestovaciu } = await import("./socpoist/pripojenie.server");
    await zastavTestovaciu(data.company_id);
    const vstup: any = await vykazVstup(db, data.company_id, context.userId, data.formular);
    const { vykazXml, vypocitajVykaz, chybyVykazu } = await import("./socpoist/vykazy");
    const chyby = chybyVykazu(vstup);
    if (chyby.length) throw new Error(chyby.join(" "));
    const vypocet = vypocitajVykaz(vstup);
    const xml = vykazXml(vstup, vypocet);
    const { overProtiXsd } = await import("./socpoist/xsd.server");
    const xsd = await overProtiXsd(xml, vstup.druh === "MV" ? "http://socpoist.sk/xsd/mvpp2026" : "http://socpoist.sk/xsd/vpp2026");
    if (xsd.overene && xsd.chyby.length) throw new Error(`XML nezodpovedá schéme SP: ${xsd.chyby.slice(0, 3).join(" · ")}`);
    return pripravAOdosli({
      companyId: data.company_id,
      userId: context.userId,
      druh: "mvvpp",
      obsah: xml,
      nazov: `${vstup.druh === "MV" ? "Mesačný výkaz" : "Výkaz poistného"} ${vstup.obdobie}${vstup.typVykazu === "O" ? " (opravný)" : ""}`,
      obdobie: vstup.obdobie,
      zdroj: "formular",
      suhrn: { druh: vstup.druh, pocet: vstup.riadky.length, spolu: vypocet.spolu, typVykazu: vstup.typVykazu },
      ajPoNeistom: data.aj_po_neistom,
    });
  });

/* ── Hotové XML z mzdového programu ─────────────────────────────────────── */

const DruhSuboru = z.enum(["rlfo", "mv", "vpp", "eldp", "up", "pdgp", "opln", "szco"]);
const XmlText = z.string().min(1).max(5 * 1024 * 1024);

async function rozbor(db: any, companyId: string, druh: string, xml: string) {
  const { nacitajPripojenie } = await import("./socpoist/pripojenie.server");
  const p = await nacitajPripojenie(db, companyId);
  const { rozborXml } = await import("./socpoist/nahrane-xml");
  const r = rozborXml(xml, druh as any, druh === "szco" ? null : (p?.vs ?? null));
  const { overProtiXsd } = await import("./socpoist/xsd.server");
  const xsd = r.chyby.length && !r.koren ? null : await overProtiXsd(xml, r.namespace, r.druh);
  return { rozbor: r, xsd, pripojenie: p };
}

export const rozborSuboruSpFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => Firma.extend({ druh: DruhSuboru, xml: XmlText }).parse(d))
  .handler(async ({ data, context }) => {
    if (await demo()) {
      const { rozborXml } = await import("./socpoist/nahrane-xml");
      return { rozbor: rozborXml(data.xml, data.druh as any, null), xsd: { overene: false, chyby: [], dovod: "Ukážka (demo)" } };
    }
    const { db } = await pristup(context, data.company_id, "citanie");
    const { rozbor: r, xsd } = await rozbor(db, data.company_id, data.druh, data.xml);
    return { rozbor: r, xsd };
  });

export const odosliSuborSpFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) =>
    Firma.extend({
      druh: DruhSuboru,
      xml: XmlText,
      nazov: z.string().trim().max(200).default(""),
      aj_po_neistom: z.boolean().optional(),
    }).parse(d),
  )
  .handler(async ({ data, context }) => {
    if (await demo()) return { id: "00000000-0000-4000-8000-000000000003" };
    const { db } = await pristup(context, data.company_id, "odosielanie");
    const { zastavTestovaciu } = await import("./socpoist/pripojenie.server");
    await zastavTestovaciu(data.company_id);
    await vyzadujPripojenie(db, data.company_id, data.druh !== "szco");
    const { rozbor: r, xsd } = await rozbor(db, data.company_id, data.druh, data.xml);
    if (r.chyby.length) throw new Error(r.chyby.join(" "));
    if (xsd?.overene && xsd.chyby.length) throw new Error(`XML nezodpovedá schéme SP: ${xsd.chyby.slice(0, 3).join(" · ")}`);
    const { druhUploadu, NAZVY_DRUHOV } = await import("./socpoist/nahrane-xml");
    const druh = druhUploadu((r.druh ?? data.druh) as any);
    return pripravAOdosli({
      companyId: data.company_id,
      userId: context.userId,
      druh,
      obsah: data.xml.replace(/^﻿/, ""),
      nazov: data.nazov || `${NAZVY_DRUHOV[(r.druh ?? data.druh) as keyof typeof NAZVY_DRUHOV]}${r.obdobie ? ` ${r.obdobie}` : ""}`,
      obdobie: r.obdobie,
      zdroj: "subor",
      suhrn: { druh: r.druh ?? data.druh, pocet: r.pocetRiadkov, spolu: r.spoluPoistne, typy: r.typy, xsd: xsd?.overene ?? false },
      ajPoNeistom: data.aj_po_neistom,
    });
  });

/* ── Oznámenia k ePN a nemocenským dávkam ───────────────────────────────── */

export const oznamenieSpFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) =>
    Firma.extend({
      kanal: z.enum(["epn", "nd"]),
      typ: z.enum(["OS", "MAT", "TEH"]).optional(),
      telo: VelkyObjekt,
      popis: z.string().trim().max(200).default(""),
      aj_po_neistom: z.boolean().optional(),
    }).parse(d),
  )
  .handler(async ({ data, context }) => {
    if (await demo()) return { id: "00000000-0000-4000-8000-000000000004" };
    const { db } = await pristup(context, data.company_id, "odosielanie");
    const { zastavTestovaciu } = await import("./socpoist/pripojenie.server");
    await zastavTestovaciu(data.company_id);
    await vyzadujPripojenie(db, data.company_id);
    const { chybyOznamenia } = await import("./socpoist/oznamenia");
    const chyby = chybyOznamenia(data.kanal, data.telo as any);
    if (chyby.length) throw new Error(chyby.join(" "));
    if (data.kanal === "nd" && !data.typ) throw new Error("Vyberte typ dávky.");
    return pripravAOdosli({
      companyId: data.company_id,
      userId: context.userId,
      druh: data.kanal === "epn" ? "oznamenie_epn" : "oznamenie_nd",
      obsah: JSON.stringify(data.telo),
      nazov: data.popis || (data.kanal === "epn" ? "Oznámenie k ePN" : `Oznámenie k dávke ${data.typ}`),
      zdroj: "formular",
      suhrn: { kanal: data.kanal, typNd: data.typ ?? null, typOznamenia: (data.telo as any)?.typOznamenia ?? (data.telo as any)?.typNd ?? null },
      ajPoNeistom: data.aj_po_neistom,
    });
  });

/* ── Odoslané dokumenty ─────────────────────────────────────────────────── */

export const odoslaneSpFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => Firma.extend({ employee_id: Id.optional(), limit: z.number().int().min(1).max(200).default(100) }).parse(d))
  .handler(async ({ data, context }) => {
    if (await demo()) return (await import("./socpoist/demo.server")).demoOdoslane();
    const { db } = await pristup(context, data.company_id, "citanie");
    const { STLPCE_ODOSLANYCH } = await import("./socpoist/odoslanie.server");
    let q = db
      .from("sp_odoslane")
      .select(STLPCE_ODOSLANYCH)
      .eq("company_id", data.company_id)
      .order("created_at", { ascending: false })
      .limit(data.limit);
    if (data.employee_id) q = q.eq("employee_id", data.employee_id);
    const { data: riadky, error } = await q;
    if (error) throw new Error(error.message);
    const ids = [...new Set(((riadky ?? []) as any[]).map((r) => r.odoslal).filter(Boolean))];
    const { data: ludia } = ids.length
      ? await db.from("profiles").select("id, full_name, email").in("id", ids)
      : { data: [] };
    const mena = new Map(((ludia ?? []) as any[]).map((p) => [p.id, p.full_name || p.email]));
    return ((riadky ?? []) as any[]).map((r) => ({ ...r, odoslal_meno: mena.get(r.odoslal) ?? null }));
  });

export const stavOdoslaniaSpFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => Firma.extend({ id: Id }).parse(d))
  .handler(async ({ data, context }) => {
    if (await demo()) return (await import("./socpoist/demo.server")).demoStavOdoslania(data.id);
    const { db } = await pristup(context, data.company_id, "citanie");
    const { STLPCE_ODOSLANYCH } = await import("./socpoist/odoslanie.server");
    const { data: r, error } = await db
      .from("sp_odoslane")
      .select(STLPCE_ODOSLANYCH)
      .eq("id", data.id)
      .eq("company_id", data.company_id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!r) throw new Error("Odoslaný dokument sa nenašiel.");
    return r;
  });

export const obnovStavOdoslaniaSpFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => Firma.extend({ id: Id }).parse(d))
  .handler(async ({ data, context }) => {
    if (await demo()) return { chyby: [], varovania: ["Ukážka: SP dokument spracovala bez chýb."], knr: [] };
    const { db } = await pristup(context, data.company_id, "citanie");
    const { zastavTestovaciu } = await import("./socpoist/pripojenie.server");
    await zastavTestovaciu(data.company_id);
    const { data: r } = await db.from("sp_odoslane").select("id").eq("id", data.id).eq("company_id", data.company_id).maybeSingle();
    if (!r) throw new Error("Odoslaný dokument sa nenašiel.");
    const { obnovStavVSp } = await import("./socpoist/odoslanie.server");
    try {
      return await obnovStavVSp(data.id, { db });
    } catch (e) {
      const { popisChybySp } = await import("./socpoist/chyby");
      throw new Error(popisChybySp(e));
    }
  });

/** Obsah odoslaného dokumentu (XML s rodnými číslami) — len s oprávnením na Zamestnancov. */
export const obsahOdoslanehoSpFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => Firma.extend({ id: Id }).parse(d))
  .handler(async ({ data, context }) => {
    if (await demo()) return { obsah: "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<!-- ukážka -->" };
    const { db } = await pristup(context, data.company_id, "citanie");
    const { data: r } = await db.from("sp_odoslane").select("id").eq("id", data.id).eq("company_id", data.company_id).maybeSingle();
    if (!r) throw new Error("Odoslaný dokument sa nenašiel.");
    const { data: obsah, error } = await db.rpc("sp_obsah", { _id: data.id });
    if (error) throw new Error(error.message);
    return { obsah: (obsah as string | null) ?? "" };
  });
