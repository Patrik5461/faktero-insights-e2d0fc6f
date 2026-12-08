/*
  E-mail správcovi firmy o tokene SP (koniec platnosti, nefunguje), nedoplatku
  a chybách na dokumentoch. Zvonček to isté počíta sám pri otvorení
  (`upozorneniaSp`); e-mail ide, lebo do zvončeka sa nikto nepozrie, kým nie
  je neskoro (token treba vydať v portáli SP, Faktero to za človeka nespraví).

  Každé upozornenie (firma × druh × termín) ide raz — `sp_upozornenia`.
  Volá sa na konci denného behu (`nocnaSynchronizacia`).
*/
import { escHtml } from "@/lib/bezpecny-text";
import { upozorneniaSp, type PripojenieSp, type UpozornenieSp } from "./upozornenia";
import { admin } from "./pripojenie.server";

const WEB = "https://www.faktero.sk";

function vyplnText(u: UpozornenieSp) {
  return u.text.replace(/\{(\w+)\}/g, (_, k) => String(u.params[k] ?? ""));
}

export function textEmailuSp(firma: string, polozky: UpozornenieSp[]) {
  const riadky = polozky.map((p) => `• ${p.nadpis}: ${vyplnText(p)}`);
  const tokenovy = polozky.some((p) => p.druh.startsWith("token"));
  const odkaz = `${WEB}${tokenovy ? "/nastavenia/socialna-poistovna" : "/socialna-poistovna"}`;
  const text =
    `Dobrý deň,\n\npri Sociálnej poisťovni firmy ${firma} treba skontrolovať:\n\n${riadky.join("\n")}\n\n` +
    (tokenovy
      ? "Nový OFFLINE token vydáte na esluzby.socpoist.sk v časti B2B služby → Správa subjektu a vložíte ho vo Fakteri v Nastaveniach → Sociálna poisťovňa.\n\n"
      : "") +
    `${odkaz}\n`;
  const html =
    `<p>Dobrý deň,</p><p>pri Sociálnej poisťovni firmy <strong>${escHtml(firma)}</strong> treba skontrolovať:</p>` +
    `<ul>${polozky.map((p) => `<li><strong>${escHtml(p.nadpis)}</strong>: ${escHtml(vyplnText(p))}</li>`).join("")}</ul>` +
    (tokenovy
      ? `<p style="color:#555">Nový OFFLINE token vydáte na esluzby.socpoist.sk v časti <em>B2B služby → Správa subjektu</em> a vložíte ho vo Fakteri v Nastaveniach → Sociálna poisťovňa.</p>`
      : "") +
    `<p><a href="${odkaz}" style="display:inline-block;padding:10px 16px;background:#047857;color:#fff;border-radius:6px;text-decoration:none;font-weight:600">Otvoriť vo Fakteri</a></p>`;
  return { text, html };
}

/** Ktoré upozornenia poslať e-mailom (zvonček ukazuje aj ostatné). Chyby len pri prvom náraste počtu. */
export function naEmail(polozky: UpozornenieSp[], odoslane: { druh: string; termin: string }[]): UpozornenieSp[] {
  const bolo = new Set(odoslane.map((o) => `${o.druh}|${o.termin}`));
  return polozky.filter((p) => !bolo.has(`${p.druh}|${p.termin}`));
}

async function posliMail(to: string, subject: string, text: string, html: string) {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) throw new Error("RESEND_API_KEY nie je nakonfigurovaný.");
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      from: `Faktero <${process.env.RESEND_FROM_NOREPLY || "noreply@faktero.sk"}>`,
      to: [to],
      subject,
      text,
      html,
    }),
  });
  if (!res.ok) throw new Error(`Resend: ${(await res.text()).slice(0, 300)}`);
}

async function prijemca(db: any, companyId: string): Promise<{ email: string; nazov: string } | null> {
  const { data: firma } = await db
    .from("companies")
    .select("name, email, created_by, suspended_at")
    .eq("id", companyId)
    .maybeSingle();
  if (!firma || firma.suspended_at) return null;
  const { data: majitelia } = await db
    .from("company_users")
    .select("user_id")
    .eq("company_id", companyId)
    .eq("role", "owner")
    .limit(1);
  const userId = majitelia?.[0]?.user_id ?? firma.created_by;
  let email: string | null = null;
  if (userId) {
    const { data: p } = await db.from("profiles").select("email").eq("id", userId).maybeSingle();
    email = p?.email ?? null;
  }
  email = email || firma.email || null;
  return email ? { email, nazov: String(firma.name ?? "") } : null;
}

export async function posliUpozorneniaSp(teraz: Date = new Date()) {
  const db = await admin();
  const { data: pripojenia } = await db
    .from("sp_pripojenia")
    .select("company_id, stav, token_enc, token_plati_do, token_pouzity_at, token_vydany_at, saldo, saldo_at, chyby_pocet")
    .not("token_enc", "is", null);
  let odoslanych = 0;
  const chyby: string[] = [];
  for (const r of (pripojenia ?? []) as any[]) {
    const p: PripojenieSp = { ...r, maToken: true };
    const vsetky = upozorneniaSp(p, teraz);
    if (!vsetky.length) continue;
    try {
      const { data: log } = await db
        .from("sp_upozornenia")
        .select("druh, termin")
        .eq("company_id", r.company_id);
      const nove = naEmail(vsetky, (log ?? []) as any[]);
      if (!nove.length) continue;
      const kto = await prijemca(db, r.company_id);
      if (!kto) continue;
      const { text, html } = textEmailuSp(kto.nazov, nove);
      const predmet = nove.some((n) => n.zavaznost === "danger")
        ? "Sociálna poisťovňa: treba konať"
        : "Sociálna poisťovňa: upozornenie";
      await posliMail(kto.email, `${predmet} — ${kto.nazov}`, text, html);
      await db.from("sp_upozornenia").upsert(
        nove.map((n) => ({
          company_id: r.company_id,
          druh: n.druh,
          termin: n.termin,
          prijemca: kto.email,
          created_at: teraz.toISOString(),
        })),
        { onConflict: "company_id,druh,termin" },
      );
      odoslanych += nove.length;
    } catch (e) {
      chyby.push(`${r.company_id}: ${(e as Error)?.message}`);
    }
  }
  return { odoslanych, chyby: chyby.length };
}
