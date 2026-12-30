/**
 * E-mail majiteľovi firmy, keď sa blíži koniec súhlasu Tatra banky alebo keď
 * sa z účtu pre vypršaný súhlas prestali sťahovať pohyby.
 *
 * Zvonček to isté ukáže sám (počíta sa pri otvorení), ale do zvončeka sa
 * nikto nepozrie, kým pohyby nechýbajú. Súhlas obnoviť vie len človek
 * prihlásením do banky — preto e-mail s tlačidlom, nie len značka v appke.
 *
 * Volá sa na konci denného behu bánk (`bank-sync-beh.server`), takže chyby
 * pohybov sú čerstvé a nepotrebuje vlastný cron. Každé upozornenie
 * (pripojenie/účet × druh × deň) ide raz — `bank_suhlas_upozornenia`.
 * Výnimka: keď problém trvá (vypršaný súhlas, pohyby, účet, ktorý banka
 * nepozná), pripomienka sa zopakuje po týždni, najviac `MAX_PRIPOMIENOK`-krát.
 * Do dát bánk nezapisuje nič.
 */
import { stavSuhlasu, druhEmailuSuhlasu, datumSuhlasu } from "./bank-suhlas";
import { pohybyZastarane, jeChybaSuhlasu } from "./bank-stav-pohybov";
import { menoUctu, nacitajMenaUctovPodlaFirmy } from "./meno-uctu";

const ADRESA = "https://www.faktero.sk/bankove-ucty";

export type Upozornenie = {
  company_id: string;
  ref_id: string;
  druh: "suhlas_14" | "suhlas_3" | "suhlas_vyprsal" | "pohyby" | "nepozna";
  termin: string;
  /** Riadok do e-mailu. */
  popis: string;
};

type Pripojenie = {
  id: string;
  company_id: string;
  provider: string;
  status: string;
  token_expires_at: string | null;
};
type Ucet = {
  id: string;
  company_id: string;
  iban: string | null;
  account_name: string | null;
  currency?: string | null;
  pohyby_ok_at: string | null;
  pohyby_chyba: string | null;
  unavailable_since: string | null;
  unavailable_reason?: string | null;
};

/** Druhy, pri ktorých problém trvá, kým ho človek nevyrieši — tie sa pripomínajú znova. */
export const OPAKOVANE_DRUHY: ReadonlySet<Upozornenie["druh"]> = new Set([
  "suhlas_vyprsal",
  "pohyby",
  "nepozna",
]);
export const PAUZA_PRIPOMIENKY_MS = 7 * 86_400_000;
/** Prvý e-mail + 3 pripomienky (spolu asi mesiac), potom už len zvonček v appke. */
export const MAX_PRIPOMIENOK = 4;
/** Účet, ktorý banka nepozná, sa hlási až po 2 dňoch — krátky výpadok banky by plašil. */
const NEPOZNA_PO_MS = 2 * 86_400_000;

type ZaznamOdoslania = {
  ref_id: string;
  druh: string;
  termin: string;
  created_at: string;
  pocet: number | null;
};

/**
 * Ktoré upozornenia treba poslať teraz: nové vždy, trvajúce problémy znova
 * po týždni od posledného e-mailu a najviac `MAX_PRIPOMIENOK`-krát.
 */
export function naOdoslanie(
  polozky: Upozornenie[],
  log: ZaznamOdoslania[],
  teraz: Date = new Date(),
): (Upozornenie & { pocet: number })[] {
  const podlaKluca = new Map(log.map((r) => [`${r.ref_id}|${r.druh}|${r.termin}`, r]));
  const out: (Upozornenie & { pocet: number })[] = [];
  for (const p of polozky) {
    const r = podlaKluca.get(`${p.ref_id}|${p.druh}|${p.termin}`);
    if (!r) {
      out.push({ ...p, pocet: 1 });
      continue;
    }
    if (!OPAKOVANE_DRUHY.has(p.druh)) continue;
    const pocet = r.pocet ?? 1;
    if (pocet >= MAX_PRIPOMIENOK) continue;
    if (teraz.getTime() - new Date(r.created_at).getTime() < PAUZA_PRIPOMIENKY_MS) continue;
    out.push({ ...p, pocet: pocet + 1 });
  }
  return out;
}

/** Čo treba komu oznámiť — čistá funkcia, aby sa dala skúšať bez databázy. */
export function zostavUpozornenia(
  pripojenia: Pripojenie[],
  ucty: Ucet[],
  teraz: Date = new Date(),
): Upozornenie[] {
  const out: Upozornenie[] = [];
  for (const c of pripojenia) {
    if (c.provider !== "tatrabanka" || c.status !== "connected") continue;
    const s = stavSuhlasu(c.token_expires_at, teraz);
    const druh = druhEmailuSuhlasu(s);
    if (!s || !druh) continue;
    out.push({
      company_id: c.company_id,
      ref_id: c.id,
      druh: druh as Upozornenie["druh"],
      termin: s.platiDo,
      popis:
        s.stav === "vyprsal"
          ? `Súhlas Tatra banky vypršal ${datumSuhlasu(s.platiDo)} — pohyby sa nesťahujú.`
          : `Súhlas Tatra banky vyprší ${datumSuhlasu(s.platiDo)} (o ${s.dni} ${s.dni === 1 ? "deň" : s.dni <= 4 ? "dni" : "dní"}).`,
    });
  }
  for (const u of ucty) {
    if (u.unavailable_since && /NO_ACCOUNT|nepozná/i.test(u.unavailable_reason ?? "")) {
      if (teraz.getTime() - new Date(u.unavailable_since).getTime() < NEPOZNA_PO_MS) continue;
      const ucet = u.account_name || u.iban || "účet";
      const od = u.unavailable_since.slice(0, 10);
      out.push({
        company_id: u.company_id,
        ref_id: u.id,
        druh: "nepozna",
        termin: od,
        popis: `Banka účet ${ucet} od ${datumSuhlasu(od)} nepozná — pohyby ani výpisy sa nesťahujú. Pripojte banku znova (Obnoviť súhlas) a pri potvrdení v banke tento účet označte.`,
      });
      continue;
    }
    if (u.unavailable_since || !u.pohyby_chyba) continue;
    // Len vypršaný súhlas — iné chyby (výpadok banky) sa opravia samé a e-mail by plašil.
    // `pohyby_chyba` je už ľudský text z `popisChybyPohybov`, surová chyba banky len výnimočne.
    // NO_ACCOUNT pri účte, ktorý banka v súhlase uvádza (DOVOD_NO_ACCOUNT_V_SUHLASE) —
    // trvá dlhšie než bežný výpadok, tak treba obnoviť súhlas.
    const noAccount = /\(NO_ACCOUNT\)/.test(u.pohyby_chyba);
    if (!noAccount && !jeChybaSuhlasu(u.pohyby_chyba) && !/vypršal|už neplatí/i.test(u.pohyby_chyba))
      continue;
    if (!pohybyZastarane(u, teraz)) continue;
    const ucet = u.account_name || u.iban || "účet";
    if (noAccount) {
      out.push({
        company_id: u.company_id,
        ref_id: u.id,
        druh: "pohyby",
        termin: (u.pohyby_ok_at ?? "1970-01-01").slice(0, 10),
        popis: u.pohyby_ok_at
          ? `Z účtu ${ucet} banka od ${datumSuhlasu(u.pohyby_ok_at.slice(0, 10))} nevydáva pohyby — obnovte súhlas (Obnoviť súhlas) a pri potvrdení v banke tento účet označte.`
          : `Z účtu ${ucet} banka nevydáva pohyby — obnovte súhlas (Obnoviť súhlas) a pri potvrdení v banke tento účet označte.`,
      });
      continue;
    }
    out.push({
      company_id: u.company_id,
      ref_id: u.id,
      druh: "pohyby",
      termin: (u.pohyby_ok_at ?? "1970-01-01").slice(0, 10),
      popis: u.pohyby_ok_at
        ? `Z účtu ${ucet} sa nesťahujú pohyby od ${datumSuhlasu(u.pohyby_ok_at.slice(0, 10))} — súhlas banky vypršal.`
        : `Z účtu ${ucet} sa nesťahujú pohyby — súhlas banky vypršal.`,
    });
  }
  return out;
}

function escapeHtml(s: string) {
  return String(s).replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!,
  );
}

/** Obsah e-mailu pre jednu firmu. */
export function textUpozorneniaSuhlasu(firma: string, polozky: Upozornenie[]) {
  const riadky = polozky.map((p) => `• ${p.popis}`);
  const text =
    `Dobrý deň,\n\npri bankovom pripojení firmy ${firma} treba obnoviť súhlas banky:\n\n` +
    `${riadky.join("\n")}\n\n` +
    `Otvorte Bankové účty a pri Tatra banke kliknite na „Obnoviť súhlas“. Prihlásite sa do banky ` +
    `a potvrdíte prístup — účty, pohyby ani výpisy sa pritom nezmažú.\n\n${ADRESA}\n`;
  const html =
    `<p>Dobrý deň,</p><p>pri bankovom pripojení firmy <strong>${escapeHtml(firma)}</strong> treba obnoviť súhlas banky:</p>` +
    `<ul>${polozky.map((p) => `<li>${escapeHtml(p.popis)}</li>`).join("")}</ul>` +
    `<p><a href="${ADRESA}" style="display:inline-block;padding:10px 16px;background:#047857;color:#fff;border-radius:6px;text-decoration:none;font-weight:600">Obnoviť súhlas</a></p>` +
    `<p style="color:#555">Pri Tatra banke kliknite na „Obnoviť súhlas“, prihláste sa do banky a potvrďte prístup. Účty, pohyby ani výpisy sa pritom nezmažú.</p>`;
  return { text, html };
}

async function sendMail(opts: { to: string; subject: string; html: string; text: string }) {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) throw new Error("RESEND_API_KEY nie je nakonfigurovaný.");
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      from: `Faktero <${process.env.RESEND_FROM_NOREPLY || "noreply@faktero.sk"}>`,
      to: [opts.to],
      subject: opts.subject,
      text: opts.text,
      html: opts.html,
    }),
  });
  if (!res.ok) throw new Error(`Resend error: ${(await res.text()).slice(0, 500)}`);
}

/** Majiteľ firmy; keď ho nemá (alebo nemá e-mail), adresa firmy. */
async function prijemcaFirmy(supabaseAdmin: any, companyId: string) {
  const { data: firma } = await supabaseAdmin
    .from("companies")
    .select("name, email, created_by, suspended_at")
    .eq("id", companyId)
    .maybeSingle();
  if (!firma || firma.suspended_at) return null;
  const { data: majitelia } = await supabaseAdmin
    .from("company_users")
    .select("user_id")
    .eq("company_id", companyId)
    .eq("role", "owner")
    .limit(1);
  const userId = majitelia?.[0]?.user_id ?? firma.created_by;
  let email: string | null = null;
  if (userId) {
    const { data: p } = await supabaseAdmin
      .from("profiles")
      .select("email")
      .eq("id", userId)
      .maybeSingle();
    email = (p?.email as string | null) ?? null;
  }
  email = email || (firma.email as string | null) || null;
  return email ? { email, nazov: String(firma.name ?? "") } : null;
}

export async function runBankConsentReminders(teraz: Date = new Date()) {
  const { supabaseAdmin: admin } = await import("@/integrations/supabase/client.server");
  // `bank_suhlas_upozornenia` ešte nie je vo vygenerovaných typoch — doplní ich hlavná relácia.
  const supabaseAdmin: any = admin;
  const [{ data: pripojenia }, { data: ucty }] = await Promise.all([
    supabaseAdmin
      .from("bank_connections")
      .select("id, company_id, provider, status, token_expires_at")
      .eq("provider", "tatrabanka")
      .eq("status", "connected")
      .not("token_expires_at", "is", null),
    supabaseAdmin
      .from("bank_accounts")
      .select(
        "id, company_id, iban, account_name, currency, pohyby_ok_at, pohyby_chyba, unavailable_since, unavailable_reason",
      )
      .or("and(pohyby_chyba.not.is.null,unavailable_since.is.null),unavailable_since.not.is.null"),
  ]);

  // Meno účtu z Firma → Bankové účty má prednosť pred menom z banky (len text e-mailu).
  const uctyRiadky = (ucty ?? []) as Ucet[];
  const menaPodlaFirmy = await nacitajMenaUctovPodlaFirmy(supabaseAdmin, [
    ...new Set(uctyRiadky.map((u) => u.company_id)),
  ]);
  const vsetky = zostavUpozornenia(
    (pripojenia ?? []) as Pripojenie[],
    uctyRiadky.map((u) => ({ ...u, account_name: menoUctu(u, menaPodlaFirmy.get(u.company_id)) })),
    teraz,
  );
  const poFirmach = new Map<string, Upozornenie[]>();
  for (const u of vsetky) {
    poFirmach.set(u.company_id, [...(poFirmach.get(u.company_id) ?? []), u]);
  }

  const vysledky: { company_id: string; odoslanych: number; chyba?: string }[] = [];
  for (const [companyId, polozky] of poFirmach) {
    try {
      const { data: log } = await supabaseAdmin
        .from("bank_suhlas_upozornenia")
        .select("ref_id, druh, termin, created_at, pocet")
        .eq("company_id", companyId);
      const nove = naOdoslanie(polozky, (log ?? []) as ZaznamOdoslania[], teraz);
      if (!nove.length) continue;

      const prijemca = await prijemcaFirmy(supabaseAdmin, companyId);
      if (!prijemca) {
        vysledky.push({ company_id: companyId, odoslanych: 0, chyba: "bez e-mailu" });
        continue;
      }
      const { text, html } = textUpozorneniaSuhlasu(prijemca.nazov, nove);
      const vyprsal = nove.some((p) => p.druh === "suhlas_vyprsal" || p.druh === "pohyby");
      const nepozna = nove.some((p) => p.druh === "nepozna");
      const predmet = vyprsal
        ? "Súhlas banky vypršal"
        : nepozna
          ? "Banka nepozná váš účet — pohyby sa nesťahujú"
          : "Súhlas banky čoskoro vyprší";
      const pripomienka = nove.every((p) => p.pocet > 1) ? "Pripomienka: " : "";
      await sendMail({
        to: prijemca.email,
        subject: `${pripomienka}${predmet} — ${prijemca.nazov}`,
        text,
        html,
      });
      // Zapísať až po odoslaní — pri chybe to denný beh skúsi zajtra znova.
      // Pri pripomienke sa riadok prepíše: čas posledného e-mailu a ich počet.
      await supabaseAdmin.from("bank_suhlas_upozornenia").upsert(
        nove.map((p) => ({
          company_id: p.company_id,
          ref_id: p.ref_id,
          druh: p.druh,
          termin: p.termin,
          prijemca: prijemca.email,
          pocet: p.pocet,
          created_at: teraz.toISOString(),
        })),
        { onConflict: "ref_id,druh,termin" },
      );
      vysledky.push({ company_id: companyId, odoslanych: nove.length });
    } catch (e: any) {
      vysledky.push({ company_id: companyId, odoslanych: 0, chyba: e?.message ?? "chyba" });
    }
  }
  const odoslanych = vysledky.reduce((s, v) => s + v.odoslanych, 0);
  console.log(
    `[bank-suhlas] upozornení: ${vsetky.length}, odoslaných e-mailov za ${odoslanych} položiek, chýb ${vysledky.filter((v) => v.chyba).length}`,
  );
  return { upozorneni: vsetky.length, vysledky };
}
