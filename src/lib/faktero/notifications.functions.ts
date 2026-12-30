import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import {
  buildNotifications,
  applyReadState,
  kluceNaPrecitanie,
  type AppNotification,
  type NotificationInput,
  notifikaciaNespracovanych,
  notifikaciaLehoty,
  notifikaciaOdpovedeNaPonuku,
} from "./notifications";
import { krajinaZamestnancov, ODHLASKY_SPATNE_DNI, pridajDni, pripomienkyZamestnancov } from "./zamestnanci";
import { agendaPreKrajinu } from "./agendy-krajiny";
import { krajinaDane } from "./vat-rates";

import { dnesBratislava } from "@/lib/faktero/datum-vystavenia";
import { jeAdminRola } from "./opravnenia";
import { nacitajMenaUctov, sMenamiUctov } from "./meno-uctu";
const CompanyInput = z.object({ company_id: z.string().uuid() });

const MarkInput = z.object({
  company_id: z.string().uuid(),
  /** Prázdny zoznam znamená „označ všetko, čo teraz visí". */
  keys: z.array(z.string().min(1).max(200)).max(500).optional(),
});

async function assertMember(supabase: any, userId: string, companyId: string) {
  const { data } = await supabase
    .from("company_users")
    .select("user_id")
    .eq("company_id", companyId)
    .eq("user_id", userId)
    .maybeSingle();
  if (!data) throw new Error("Forbidden");
}

/** Koľko riadkov si od každého zdroja pýtame. Zvonček nie je zoznam faktúr. */
const LIMIT = 50;

async function zozbierajSignaly(companyId: string): Promise<NotificationInput> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const today = dnesBratislava();

  const [faktury, prijate, transakcie, platby, vozidla, ucty, suhlasy] = await Promise.all([
    supabaseAdmin
      .from("invoices")
      .select("id, invoice_number, customer_name, total, currency, due_date")
      .eq("company_id", companyId)
      .in("status", ["sent", "issued", "overdue"])
      .lt("due_date", today)
      .is("deleted_at", null)
      // Zaplatená s `paid_at`, ktorej stav ešte nestihol prejsť — `jeOtvorena` ju tiež neberie.
      .is("paid_at", null)
      // Zvonček hlási pohľadávky po splatnosti. Zálohová faktúra ani dobropis
      // medzi ne nepatria — rovnaké pravidlo ako `jeOtvorena`.
      .or("type.is.null,type.eq.regular")
      .order("due_date", { ascending: true })
      .limit(LIMIT),
    supabaseAdmin
      .from("purchase_invoices")
      .select("id, invoice_number, supplier_name, amount_total, currency, due_date")
      .eq("company_id", companyId)
      .in("status", ["received", "booked"])
      .lt("due_date", today)
      .is("deleted_at", null)
      // Prijatý dobropis (záporná suma) sa neplatí — „neuhradená … po splatnosti“ by klamala.
      .gt("amount_total", 0)
      .order("due_date", { ascending: true })
      .limit(LIMIT),
    // Len príchodzie platby — odchodzie sa k faktúram nepárujú.
    supabaseAdmin
      .from("bank_transactions")
      .select("id, booking_date, amount, currency, counterparty, variable_symbol")
      .eq("company_id", companyId)
      .is("matched_invoice_id", null)
      .is("vybavenie", null)
      .gt("amount", 0)
      .order("booking_date", { ascending: false })
      .limit(LIMIT),
    supabaseAdmin
      .from("bank_payments")
      .select(
        "id, purchase_invoice_id, creditor_name, amount, currency, status, error_message, updated_at",
      )
      .eq("company_id", companyId)
      .in("status", ["rejected", "failed"])
      .order("updated_at", { ascending: false })
      .limit(LIMIT),
    // Termíny vozového parku — či niektorý padá do 30 dní, rozhodne `buildNotifications`.
    supabaseAdmin
      .from("vehicles")
      .select(
        "id, name, license_plate, stk_do, ek_do, pzp_do, havarijne_do, dialnicna_znamka_do, servis_datum",
      )
      .eq("company_id", companyId)
      .eq("active", true)
      .limit(LIMIT),
    // Účty s chybou sťahovania pohybov — či trvá dosť dlho, rozhodne `buildNotifications`.
    supabaseAdmin
      .from("bank_accounts")
      .select("id, iban, account_name, currency, pohyby_ok_at, pohyby_chyba")
      .eq("company_id", companyId)
      .is("unavailable_since", null)
      .not("pohyby_chyba", "is", null)
      .limit(LIMIT),
    // Pripojenia so súhlasom, ktorý vyprší — či je to už blízko, rozhodne `buildNotifications`.
    supabaseAdmin
      .from("bank_connections")
      .select("id, provider, token_expires_at")
      .eq("company_id", companyId)
      .eq("provider", "tatrabanka")
      .eq("status", "connected")
      .not("token_expires_at", "is", null)
      .limit(LIMIT),
  ]);

  return {
    today,
    overdueInvoices: (faktury.data as any[]) ?? [],
    overduePurchases: (prijate.data as any[]) ?? [],
    unmatchedIncoming: (transakcie.data as any[]) ?? [],
    failedPayments: (platby.data as any[]) ?? [],
    vehicleDeadlines: (vozidla.data as any[]) ?? [],
    // Meno účtu z Firma → Bankové účty má prednosť pred menom z banky.
    bankAccountsStale: sMenamiUctov(
      (ucty.data as any[]) ?? [],
      (ucty.data as any[])?.length ? await nacitajMenaUctov(supabaseAdmin, companyId) : null,
    ),
    bankConsents: (suhlasy.data as any[]) ?? [],
  };
}

/**
 * Pripomienky k zamestnancom — len pri firme so zapnutým modulom. Počítajú sa
 * z tých istých dát a tou istou funkciou ako denný e-mail, takže zvonček a
 * e-mail sa nikdy nerozídu.
 */
async function notifikacieZamestnancov(companyId: string): Promise<AppNotification[]> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const dnes = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Bratislava" }).format(
    new Date(),
  );
  // Modul sa overí súčasne so zamestnancami — za sebou to boli dve cesty k databáze.
  // Ukončení len s nedávnym koncom — česká firma ich potrebuje na odhlášky (slovenská ich preskočí).
  const [{ data: firma }, zam, zml] = await Promise.all([
    supabaseAdmin.from("companies").select("module_employees, country").eq("id", companyId).maybeSingle(),
    supabaseAdmin
      .from("employees")
      .select(
        "id, first_name, last_name, title_before, title_after, start_date, end_date, status, sp_registered_at, zp_registered_at, sp_deregistered_at, zp_deregistered_at, medical_check_due, bozp_training_due",
      )
      .eq("company_id", companyId)
      .or(`status.eq.active,end_date.gte.${pridajDni(dnes, -ODHLASKY_SPATNE_DNI)}`),
    supabaseAdmin
      .from("employee_contracts")
      .select("id, employee_id, kind, start_date, end_date, probation_end, status")
      .eq("company_id", companyId)
      .eq("status", "active"),
  ]);
  if (!firma?.module_employees) return [];
  return pripomienkyZamestnancov(
    dnes,
    (zam.data ?? []) as any,
    (zml.data ?? []) as any,
    krajinaZamestnancov((firma as { country?: string | null }).country),
  ).map(
    (p) => ({
      key: p.kluc,
      severity: p.zavaznost,
      title: p.nadpis,
      detail: p.text,
      to: `/zamestnanci/${p.employee_id}`,
      date: p.termin,
    }),
  );
}

/**
 * Sociálna poisťovňa — token (koniec platnosti, nefunguje), nedoplatok zo
 * saldokonta a chyby na dokumentoch. Tá istá funkcia ako denný e-mail
 * (`socpoist/upozornenia.ts`). Firma bez pripojenia (alebo bez aplikovanej
 * migrácie) nedostane nič.
 */
async function notifikacieSocialnejPoistovne(companyId: string): Promise<AppNotification[]> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: p, error } = await (supabaseAdmin as any)
    .from("sp_pripojenia")
    .select("company_id, stav, token_koniec, token_plati_do, token_pouzity_at, token_vydany_at, saldo, saldo_at, chyby_pocet")
    .eq("company_id", companyId)
    .maybeSingle();
  if (error || !p) return [];
  const { upozorneniaSp } = await import("./socpoist/upozornenia");
  return upozorneniaSp({ ...p, maToken: Boolean(p.token_koniec) }).map((u) => ({
    key: u.kluc,
    severity: u.zavaznost,
    title: u.nadpis,
    detail: u.text,
    params: u.params,
    to: u.to,
    date: u.datum,
  }));
}

/**
 * Lehoty z iných dokladov: splatnosť predpisu, začiatok zrážok pri
 * exekúcii, termín z listu úradu. Kľúč nesie aj dátum — keď sa lehota
 * posunie, zvonček sa ozve znova.
 */
async function lehotyOstatnych(companyId: string): Promise<AppNotification[]> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { lehotyNaUpozornenie, nazovDruhu } = await import("./ostatne-doklady");
  const dnes = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Bratislava" }).format(
    new Date(),
  );
  const o7 = new Date(`${dnes}T00:00:00Z`);
  o7.setUTCDate(o7.getUTCDate() + 7);
  const { data } = await supabaseAdmin
    .from("other_documents")
    .select("id, due_date, status, sender, subject, kind")
    .eq("company_id", companyId)
    .neq("status", "exported")
    .not("due_date", "is", null)
    .lte("due_date", o7.toISOString().slice(0, 10))
    .order("due_date")
    .limit(LIMIT);
  return lehotyNaUpozornenie((data ?? []) as any, dnes).map((d) =>
    notifikaciaLehoty(d, nazovDruhu(d.kind)),
  );
}

/**
 * Daňový kalendár (FAK-667): termíny firmy v najbližších 7 dňoch. Kľúč nesie
 * druh, obdobie aj dátum — po prečítaní sa ten istý termín neozve znova.
 */
async function notifikacieDanovehoKalendara(companyId: string): Promise<AppNotification[]> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const dnes = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Bratislava" }).format(new Date());
  const o7 = new Date(`${dnes}T00:00:00Z`);
  o7.setUTCDate(o7.getUTCDate() + 7);
  const { kalendarFirmy } = await import("./danovy-kalendar.server");
  const k = await kalendarFirmy(supabaseAdmin, companyId, dnes, o7.toISOString().slice(0, 10));
  return k.terminy.map((t) => ({
    key: `danovy-kalendar:${t.druh}:${t.obdobie}:${t.datum}`,
    severity: t.datum === dnes ? "danger" : "warning",
    title: "Blíži sa termín: {nazov}",
    detail: "za {obdobie} · do {datum}",
    params: { nazov: t.nazov, obdobie: t.obdobie, datum: t.datum.split("-").reverse().map(Number).join(". ") },
    to: "/uctovnictvo/danovy-kalendar",
    date: t.datum,
  })) as AppNotification[];
}

/** Iné doklady (listy, predpisy, exekúcie) čakajúce na spracovanie. */
async function notifikaciaOstatnych(companyId: string): Promise<AppNotification[]> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const [{ data, count }, lehoty] = await Promise.all([
    supabaseAdmin
      .from("other_documents")
      .select("id, created_at", { count: "exact" })
      .eq("company_id", companyId)
      .eq("status", "new")
      .order("created_at", { ascending: false })
      .limit(1),
    lehotyOstatnych(companyId),
  ]);
  const najnovsi = data?.[0];
  if (!count || !najnovsi) return lehoty;
  return [
    ...lehoty,
    {
      key: `ostatne-nespracovane:${najnovsi.id}`,
      severity: "info",
      // Tri tvary ako pri Nespracovaných — „2 nespracovaných iných dokladov“ bolo zle.
      title:
        count === 1
          ? "1 nespracovaný iný doklad"
          : count < 5
            ? "{n} nespracované iné doklady"
            : "{n} nespracovaných iných dokladov",
      params: { n: count },
      detail: "List, predpis alebo zmluva čaká na účtovníka.",
      to: "/ostatne-doklady",
      date: String(najnovsi.created_at).slice(0, 10),
    },
  ];
}

/**
 * Doklady čakajúce na spracovanie ako jedna položka — to isté, čo počíta
 * odznak Nespracované v menu: doklady z e-mailu a nahratia
 * (`nespracovane_doklady`) aj bločky zo skenu (`expense_documents` „new“).
 * Kľúč nesie najnovší doklad, takže po prečítaní sa zvonček ozve znova až
 * pri ďalšom doklade.
 */
async function notifikaciaNespracovanychDokladov(companyId: string): Promise<AppNotification[]> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const [blocky, doklady, ostatne] = await Promise.all([
    supabaseAdmin
      .from("expense_documents")
      .select("id, created_at", { count: "exact" })
      .eq("company_id", companyId)
      .eq("status", "new")
      .order("created_at", { ascending: false })
      .limit(1),
    (supabaseAdmin as any)
      .from("nespracovane_doklady")
      .select("id, created_at", { count: "exact" })
      .eq("company_id", companyId)
      .order("created_at", { ascending: false })
      .limit(1),
    notifikaciaOstatnych(companyId),
  ]);
  return [
    ...ostatne,
    ...notifikaciaNespracovanych([
      { pocet: blocky.count ?? 0, najnovsi: blocky.data?.[0] ?? null },
      // Kým tabuľka nie je dostupná (chyba), radšej bez nej než bez celej položky.
      doklady.error ? null : { pocet: doklady.count ?? 0, najnovsi: doklady.data?.[0] ?? null },
    ]),
  ];
}

/**
 * Odpovede odberateľov na cenové ponuky.
 *
 * Bez toho by sa dodávateľ o prijatí dozvedel len z e-mailu — a ten sa stratí
 * medzi ostatnými. Prijatá ponuka je pritom výzva vystaviť faktúru.
 */
async function notifikacieOdpovediNaPonuky(companyId: string): Promise<AppNotification[]> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const od = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const { data } = await supabaseAdmin
    .from("quotes")
    .select("id, quote_number, status, responded_at, response_note, customer_name")
    .eq("company_id", companyId)
    .is("deleted_at", null)
    .in("status", ["accepted", "rejected"])
    .gte("responded_at", od)
    .order("responded_at", { ascending: false })
    .limit(10);

  return (data ?? []).map((q: any) => notifikaciaOdpovedeNaPonuku(q));
}

/*
  Prijaté eFaktúry, ktoré ešte nikto nezaevidoval. Pri troch a viac jedna
  zlúčená položka — logika a kľúče sú v `upozornenie-prijatej.ts`.
*/
async function notifikacieEfaktur(companyId: string): Promise<AppNotification[]> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { dotazNezaevidovanych, notifikacieEfaktur: zostav, STLPCE_UPOZORNENIA } = await import(
    "./efaktura/upozornenie-prijatej"
  );
  const { data } = await dotazNezaevidovanych(supabaseAdmin, companyId, STLPCE_UPOZORNENIA)
    .order("received_at", { ascending: false })
    .limit(LIMIT);
  return zostav((data ?? []) as any[], dnesBratislava());
}

/*
  Prijaté eFaktúry, ktoré čakajú na schválenie (nastavenie „Prijaté eFaktúry
  najprv schváliť“, FAK-689) — jedna položka do zvončeka, zoznam pri viacerých.
*/
async function notifikacieEfakturNaSchvalenie(companyId: string): Promise<AppNotification[]> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await (supabaseAdmin as any)
    .from("purchase_invoices")
    .select("id, invoice_number, supplier_name, created_at")
    .eq("company_id", companyId)
    .eq("efaktura_schvalenie", "caka")
    .is("deleted_at", null)
    .order("created_at", { ascending: false })
    .limit(LIMIT);
  const riadky = (data ?? []) as {
    id: string;
    invoice_number: string | null;
    supplier_name: string | null;
    created_at: string;
  }[];
  if (!riadky.length) return [];
  const prva = riadky[0]!;
  const datum = String(prva.created_at ?? "").slice(0, 10) || dnesBratislava();
  if (riadky.length === 1)
    return [
      {
        key: `efaktura_schvalenie:${prva.id}`,
        severity: "warning",
        title: "eFaktúra čaká na schválenie — {dodavatel}, {cislo}",
        detail: "Schváľte ju alebo odmietnite — kým ju neschválite, nezaúčtuje sa.",
        params: {
          dodavatel: prva.supplier_name?.trim() || "neznámy dodávateľ",
          cislo: prva.invoice_number?.trim() || "bez čísla",
        },
        to: `/prijate-faktury/${prva.id}`,
        date: datum,
      },
    ];
  return [
    {
      key: `efaktury_schvalenie:${prva.id}`,
      severity: "warning",
      title: "eFaktúry čakajú na schválenie ({n})",
      detail: "Schváľte ich alebo odmietnite — kým ich neschválite, nezaúčtujú sa.",
      params: { n: riadky.length },
      to: "/prijate-faktury",
      kluceClenov: riadky.map((r) => `efaktura_schvalenie:${r.id}`),
      date: datum,
    },
  ];
}

/*
  eFaktúry, ktoré neodišli alebo ich odberateľ zamietol — z doručení za
  posledných 30 dní (staršie pokusy už neplatia: novší pokus je v okne).
  Logika a kľúče sú v `efaktura/upozornenie-zlyhania.ts`.
*/
async function notifikacieZlyhanychEfaktur(companyId: string): Promise<AppNotification[]> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { STLPCE_DORUCENIA } = await import("./efaktura/stav-efaktury");
  const { notifikacieZlyhanychEfaktur: zostav } = await import("./efaktura/upozornenie-zlyhania");
  const od = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const { data: dorucenia } = await supabaseAdmin
    .from("efaktura_deliveries")
    .select(`document_id, ${STLPCE_DORUCENIA}`)
    .eq("company_id", companyId)
    .gte("created_at", od)
    .order("created_at", { ascending: false })
    .limit(LIMIT);
  const docIds = [...new Set(((dorucenia ?? []) as any[]).map((d) => d.document_id as string))];
  if (!docIds.length) return [];
  const { data: doklady } = await supabaseAdmin
    .from("efaktura_documents")
    .select("id, invoice_id, invoices(invoice_number, customer_name, status, deleted_at)")
    .eq("company_id", companyId)
    .in("id", docIds);
  return zostav(
    (dorucenia ?? []) as any[],
    ((doklady ?? []) as any[]).map((d) => ({
      id: d.id,
      invoice_id: d.invoice_id,
      invoice_number: d.invoices?.invoice_number ?? null,
      customer_name: d.invoices?.customer_name ?? null,
      status: d.invoices?.status ?? null,
      deleted_at: d.invoices?.deleted_at ?? null,
    })),
  );
}

const PORADIE_ZAVAZNOSTI = { danger: 0, warning: 1, info: 2 } as const;

/** Faktúry, banka aj zamestnanci v jednom zozname, zoradené rovnako. */
/*
  Odpoveď podpory na požiadavku človeka. Patrí jemu, nie firme — preto podľa
  `user_id`. Kľúč nesie čas poslednej správy, takže každá ďalšia odpoveď je
  nová notifikácia, hoci tú predošlú si už prečítal.
*/
async function notifikacieOdpovediPodpory(userId: string): Promise<AppNotification[]> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await supabaseAdmin
    .from("podpora_poziadavky")
    .select(
      "id, cislo, predmet, posledna_od, posledna_sprava_at, zakaznik_videl_at, podpora_videla_at",
    )
    .eq("user_id", userId)
    .eq("posledna_od", "podpora")
    .limit(50);
  const { neprecitanaPreZakaznika, cisloPoziadavky } = await import("./podpora");
  return ((data ?? []) as any[])
    .filter((p) => neprecitanaPreZakaznika(p))
    .map((p) => ({
      key: `podpora:${p.id}:${p.posledna_sprava_at}`,
      severity: "info" as const,
      title: "Podpora odpovedala na {cislo}",
      params: { cislo: cisloPoziadavky(p.cislo) },
      detail: p.predmet,
      to: `/podpora/${p.id}`,
      date: String(p.posledna_sprava_at).slice(0, 10),
    }));
}

/*
  Komentár k dokladu, v ktorom kolega označil práve tohto používateľa.
  Kľúč je id komentára — každý je samostatná notifikácia.
*/
async function notifikacieKomentarov(companyId: string, userId: string): Promise<AppNotification[]> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const od = new Date(Date.now() - 30 * 86400000).toISOString();
  const { data } = await supabaseAdmin
    .from("komentare_dokladov")
    .select("id, agenda, doklad_id, text, created_at, user_id")
    .eq("company_id", companyId)
    .contains("upozornit", [userId])
    // Vyriešený komentár (Moje úlohy → Vyriešiť) už nie je čo hlásiť.
    .not("vyriesili", "cs", `{${userId}}`)
    .neq("user_id", userId)
    .gte("created_at", od)
    .order("created_at", { ascending: false })
    .limit(30);
  const { cestaNaDoklad: cesta } = await import("./moje-ulohy");
  return ((data ?? []) as any[]).map((k) => ({
    key: `komentar:${k.id}`,
    severity: "info" as const,
    title: "Kolega vás označil v komentári",
    detail: String(k.text).slice(0, 140),
    to: cesta(k.agenda, k.doklad_id),
    date: String(k.created_at).slice(0, 10),
  }));
}

/** Doklady, ktoré čakajú na schválenie práve týmto používateľom. */
async function notifikaciaSchvalovania(companyId: string, userId: string): Promise<AppNotification[]> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const [{ data: firma }, { data: clen }, { data }] = await Promise.all([
    supabaseAdmin.from("companies").select("schvalovanie_zapnute").eq("id", companyId).maybeSingle(),
    supabaseAdmin.from("company_users").select("role, schvalovanie_prava").eq("company_id", companyId).eq("user_id", userId).maybeSingle(),
    supabaseAdmin
      .from("schvalovanie")
      .select("urovne, schvalena_uroven, stav")
      .eq("company_id", companyId)
      .eq("stav", "caka")
      .limit(500),
  ]);
  if (!(firma as any)?.schvalovanie_zapnute) return [];
  const { mozeSchvalit, nacitajUrovne } = await import("./schvalovanie");
  const pocet = ((data ?? []) as any[]).filter((r) =>
    mozeSchvalit(
      { ...r, urovne: nacitajUrovne(r.urovne) },
      userId,
      (clen as any)?.role,
      (clen as any)?.schvalovanie_prava,
    ),
  ).length;
  if (!pocet) return [];
  const dnes = dnesBratislava();
  return [
    {
      key: `schvalovanie:${dnes}:${pocet}`,
      severity: "warning" as const,
      title:
        pocet === 1
          ? "1 doklad čaká na vaše schválenie"
          : pocet < 5
            ? "{n} doklady čakajú na vaše schválenie"
            : "{n} dokladov čaká na vaše schválenie",
      params: { n: pocet },
      detail: "Do Pohody a na úhradu pôjdu až po schválení.",
      to: "/schvalovanie",
      date: dnes,
    },
  ];
}

/*
  Registrácia DPH podľa registra (FS SR / Registr plátců DPH): zmena
  registrácie, nesúlad s nastavením firmy, dôvody na zrušenie. Výsledky
  overení sú v `dph_overenia`, nesúlad sa počíta proti dnešnému nastaveniu.
*/
async function notifikacieDph(companyId: string): Promise<AppNotification[]> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const db = supabaseAdmin as any;
  const [{ data: firma }, { data: zaznamy }] = await Promise.all([
    db
      .from("companies")
      .select("country, ico, dic, ic_dph, vat_payer, vat_scheme")
      .eq("id", companyId)
      .maybeSingle(),
    db
      .from("dph_overenia")
      .select("id, overene_at, stav, zdroj, schema, ic_dph, platne_od, zrusene_od, zmena, odpoved")
      .eq("company_id", companyId)
      .neq("stav", "chyba")
      .order("overene_at", { ascending: false })
      .limit(10),
  ]);
  if (!firma) return [];
  const { upozorneniaDph } = await import("./platitel-dph");
  return upozorneniaDph(firma, (zaznamy ?? []) as any[], dnesBratislava());
}

/**
 * Webhooky, ktoré to po všetkých opakovaniach vzdali (stav `failed`) za
 * posledné dva týždne — jedna položka na webhook. Keď správca udalosť pošle
 * znova a prejde, položka zmizne sama.
 */
async function notifikacieWebhookov(companyId: string): Promise<AppNotification[]> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const od = new Date(Date.now() - 14 * 86_400_000).toISOString();
  const [{ data: zlyhane }, { data: hooky }] = await Promise.all([
    supabaseAdmin
      .from("webhook_delivery_logs")
      .select("id, webhook_id, event_type, created_at, error_message")
      .eq("company_id", companyId)
      .eq("status", "failed")
      .gte("created_at", od)
      .order("created_at", { ascending: false })
      .limit(LIMIT),
    supabaseAdmin.from("webhooks").select("id, url").eq("company_id", companyId),
  ]);
  const { webhookyVzdane } = await import("./notifications");
  return webhookyVzdane((zlyhane ?? []) as any[], (hooky ?? []) as any[]);
}

async function vsetkyNotifikacie(companyId: string, userId: string): Promise<AppNotification[]> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  // Rola a krajina sa pýtajú súčasne so signálmi, nie až po nich.
  const clenAFirma = Promise.all([
    supabaseAdmin
      .from("company_users")
      .select("role, permissions")
      .eq("company_id", companyId)
      .eq("user_id", userId)
      .maybeSingle(),
    supabaseAdmin.from("companies").select("country").eq("id", companyId).maybeSingle(),
  ]);
  const zoznam = await (async () => {
    const [signaly, zamestnanci, doklady, ponuky, podpora, komentare, schvalovanie, efaktury, dph, webhooky, efakturyZlyhane, danovyKalendar, efakturyNaSchvalenie, socialnaPoistovna, financnaSprava] = await Promise.all([
      zozbierajSignaly(companyId),
      notifikacieZamestnancov(companyId).catch(() => [] as AppNotification[]),
      notifikaciaNespracovanychDokladov(companyId).catch(() => [] as AppNotification[]),
      notifikacieOdpovediNaPonuky(companyId).catch(() => [] as AppNotification[]),
      notifikacieOdpovediPodpory(userId).catch(() => [] as AppNotification[]),
      notifikacieKomentarov(companyId, userId).catch(() => [] as AppNotification[]),
      notifikaciaSchvalovania(companyId, userId).catch(() => [] as AppNotification[]),
      notifikacieEfaktur(companyId).catch(() => [] as AppNotification[]),
      notifikacieDph(companyId).catch(() => [] as AppNotification[]),
      notifikacieWebhookov(companyId).catch(() => [] as AppNotification[]),
      notifikacieZlyhanychEfaktur(companyId).catch(() => [] as AppNotification[]),
      notifikacieDanovehoKalendara(companyId).catch(() => [] as AppNotification[]),
      notifikacieEfakturNaSchvalenie(companyId).catch(() => [] as AppNotification[]),
      notifikacieSocialnejPoistovne(companyId).catch(() => [] as AppNotification[]),
      // Zoznamy FS: nezverejnený účet firmy, dlžník, index (fs-zoznamy.server).
      import("./fs-zoznamy.server")
        .then(async (m) => m.notifikacieFsFirmy((await import("@/integrations/supabase/client.server")).supabaseAdmin as any, companyId) as Promise<AppNotification[]>)
        .catch(() => [] as AppNotification[]),
    ]);
    // Rovnaké pravidlo ako `buildNotifications`: pri oznamoch najčerstvejšie hore,
    // inak najstaršie (najdlhšie po termíne).
    return [
      ...buildNotifications(signaly),
      ...zamestnanci,
      ...doklady,
      ...ponuky,
      ...podpora,
      ...komentare,
      ...schvalovanie,
      ...efaktury,
      ...dph,
      ...webhooky,
      ...efakturyZlyhane,
      ...danovyKalendar,
      ...efakturyNaSchvalenie,
      ...socialnaPoistovna,
      ...financnaSprava,
    ].sort(
      (a, b) => {
        const podlaZavaznosti = PORADIE_ZAVAZNOSTI[a.severity] - PORADIE_ZAVAZNOSTI[b.severity];
        if (podlaZavaznosti !== 0) return podlaZavaznosti;
        return a.severity === "info" ? b.date.localeCompare(a.date) : a.date.localeCompare(b.date);
      },
    );
  })();
  /*
    Signály sa zbierajú servisným kľúčom, ktorý obchádza oprávnenia v databáze.
    Človek s vlastným prístupom preto dostane len upozornenia z oblastí, ku
    ktorým prístup má — rovnaké pravidlo ako menu (podľa stránky, kam vedú).
  */
  const [{ data: clen }, { data: firma }] = await clenAFirma;
  /*
    Nemecká firma nemá pokladňu, knihu jázd ani zamestnancov (agendy-krajiny.ts) —
    upozornenie s odkazom na ne (pripomienka zmluvy, komentár k jazde) by viedlo
    na stránku s vysvetlením, že agenda pre ňu nie je.
  */
  const krajina = krajinaDane(firma?.country);
  const preKrajinu = zoznam.filter(
    (n) =>
      agendaPreKrajinu(String(n.to ?? "").split("?")[0]!, krajina) &&
      // Webhooky spravuje len majiteľ, správca a účtovník (rovnako ako RLS denníka doručení).
      // Neodoslanú či zamietnutú eFaktúru hlási zvonček tiež majiteľovi a správcovi.
      // Token Sociálnej poisťovne vymení len správca (Nastavenia → Sociálna poisťovňa).
      (!/^(webhook_vzdane|efaktura_zlyhala|efaktura_zamietnuta|sp_token_konci|sp_token_vyprsal|sp_token_nefunguje):/.test(n.key) ||
        jeAdminRola(clen?.role)),
  );
  if (clen?.role !== "custom") return preKrajinu;
  const { vidiOdkaz } = await import("./opravnenia");
  return preKrajinu.filter((n) => vidiOdkaz(clen.role, clen.permissions, String(n.to ?? "")));
}

/** Čo má firma práve teraz na stole, aj s tým, čo si už používateľ prečítal. */
export const listNotifications = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => CompanyInput.parse(d))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    // Najprv členstvo, až potom čítanie servisným kľúčom (supabaseAdmin len po overení).
    await assertMember(context.supabase, context.userId, data.company_id);
    const [vsetky, precitane] = await Promise.all([
      vsetkyNotifikacie(data.company_id, context.userId),
      supabaseAdmin
        .from("notification_reads")
        .select("notification_key")
        .eq("company_id", data.company_id)
        .eq("user_id", context.userId),
    ]);

    const kluce = ((precitane.data as any[]) ?? []).map((r) => r.notification_key as string);
    return applyReadState(vsetky, kluce);
  });

/** Označí notifikácie za prečítané. Bez zoznamu kľúčov označí všetky súčasné. */
export const markNotificationsRead = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => MarkInput.parse(d))
  .handler(async ({ data, context }) => {
    await assertMember(context.supabase, context.userId, data.company_id);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const keys =
      data.keys && data.keys.length > 0
        ? data.keys
        : kluceNaPrecitanie(await vsetkyNotifikacie(data.company_id, context.userId));
    if (keys.length === 0) return { ok: true, marked: 0 };

    // Kľúč sa môže označiť opakovane — unikátny index to pretečie na no-op.
    const { error } = await supabaseAdmin.from("notification_reads").upsert(
      keys.map((notification_key) => ({
        company_id: data.company_id,
        user_id: context.userId,
        notification_key,
      })),
      { onConflict: "company_id,user_id,notification_key", ignoreDuplicates: true },
    );
    if (error) throw new Error(error.message);
    return { ok: true, marked: keys.length };
  });
