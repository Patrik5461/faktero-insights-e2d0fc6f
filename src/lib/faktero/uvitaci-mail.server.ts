/*
  Uvítací e-mail s aplikáciami (FAK-670). Každý nový účet (založený od
  2026-12-01) dostane po potvrdení e-mailu jeden e-mail s odkazmi na appku
  Faktero a Knihu jázd v App Store a Google Play.

  - Kto: `uvitacie_maily_na_odoslanie()` (DB) — potvrdený e-mail, účet nie
    starší ako spustenie, ešte neodoslané (najviac 3 pokusy). Migrovaní
    klienti majú účet starší, takže im nepríde nič.
  - Kedy: cron `faktero-uvitacie-maily` každých 10 minút.
  - Meno z registrácie sa do e-mailu zámerne nedáva (rovnako ako pri
    potvrdzovacom e-maile — pole by sa dalo zneužiť na podvodný text).
*/
import type { SupabaseClient } from "@supabase/supabase-js";

export const APLIKACIE = {
  fakteroIos: "https://apps.apple.com/sk/app/faktero/id6802420128",
  fakteroAndroid: "https://play.google.com/store/apps/details?id=sk.tobify.faktero",
  jazdyIos: "https://apps.apple.com/sk/app/kniha-jazd-faktero/id6806653930",
  jazdyAndroid: "https://play.google.com/store/apps/details?id=sk.faktero.knihajazd",
} as const;

/** `novy` = uvítanie po registrácii, `existujuci` = jednorazové oznámenie doterajším používateľom. */
export type DruhMailu = "novy" | "existujuci";

const UVOD: Record<DruhMailu, { predmet: string; nadpis: string; text: string }> = {
  novy: {
    predmet: "Vitajte vo Faktere — aplikácie do mobilu",
    nadpis: "Vitajte vo Faktere",
    text: "Ďakujeme, že ste si založili účet. Faktero máte aj v mobile — obe aplikácie sú zadarmo a prihlásite sa do nich tým istým e-mailom a heslom.",
  },
  existujuci: {
    predmet: "Faktero a Kniha jázd sú teraz aj v mobile",
    nadpis: "Faktero máte teraz aj v mobile",
    text: "Aplikácie Faktero a Kniha jázd sú už v App Store aj v Google Play. Sú zadarmo a prihlásite sa do nich tým istým e-mailom a heslom ako na webe.",
  },
};

export function mailAplikacii(
  zaklad = "https://www.faktero.sk",
  druh: DruhMailu = "novy",
): { predmet: string; html: string; text: string } {
  const z = zaklad.replace(/\/+$/, "");
  const u = UVOD[druh];
  const tlacidlo = (href: string, popis: string) =>
    `<a href="${href}" style="display:inline-block;margin:0 6px 6px 0;padding:8px 14px;border-radius:6px;background:#0f3d2e;color:#fff;text-decoration:none;font-size:13px">${popis}</a>`;
  const aplikacia = (ikona: string, nazov: string, popis: string, ios: string, android: string) => `
  <tr>
    <td style="vertical-align:top;padding:12px 12px 12px 0;width:56px"><img src="${z}/${ikona}" width="48" height="48" alt="" style="border-radius:11px;display:block"/></td>
    <td style="vertical-align:top;padding:12px 0">
      <div style="font-weight:600;font-size:15px;margin-bottom:2px">${nazov}</div>
      <div style="color:#444;margin-bottom:8px">${popis}</div>
      ${tlacidlo(ios, "App Store (iPhone)")}${tlacidlo(android, "Google Play (Android)")}
    </td>
  </tr>`;

  const html = `<div style="font-family:Inter,Arial,sans-serif;font-size:14px;color:#111;max-width:560px;line-height:1.5">
  <h2 style="margin:0 0 12px">${u.nadpis}</h2>
  <p>${u.text}</p>
  <table role="presentation" cellpadding="0" cellspacing="0" style="border-collapse:collapse;width:100%;border-top:1px solid #e5e7eb;border-bottom:1px solid #e5e7eb;margin:8px 0 16px">
    ${aplikacia(
      "play-store-icon.png",
      "Faktero",
      "Faktúry, bločky a doklady v mobile: vystavíte faktúru, odfotíte bloček, skontrolujete úhrady.",
      APLIKACIE.fakteroIos,
      APLIKACIE.fakteroAndroid,
    )}
    ${aplikacia(
      "play-store-icon-jazdy.png",
      "Kniha jázd",
      "Jazdy sa zapisujú samy podľa polohy telefónu, vy ich len skontrolujete.",
      APLIKACIE.jazdyIos,
      APLIKACIE.jazdyAndroid,
    )}
  </table>
  <p>S čímkoľvek vám radi pomôžeme — stačí odpovedať na tento e-mail alebo napísať na <a href="mailto:podpora@faktero.sk" style="color:#0f3d2e">podpora@faktero.sk</a>.</p>
  <p style="color:#666;font-size:12px">Faktero · <a href="${z}" style="color:#666">www.faktero.sk</a></p>
</div>`;

  const text = `${u.nadpis}

${u.text}

Faktero — faktúry, bločky a doklady v mobile
  iPhone: ${APLIKACIE.fakteroIos}
  Android: ${APLIKACIE.fakteroAndroid}

Kniha jázd — jazdy sa zapisujú samy podľa polohy telefónu
  iPhone: ${APLIKACIE.jazdyIos}
  Android: ${APLIKACIE.jazdyAndroid}

S čímkoľvek vám radi pomôžeme: podpora@faktero.sk

Faktero · www.faktero.sk`;

  return { predmet: u.predmet, html, text };
}

type Posli = (p: { email: string; predmet: string; html: string; text: string }) => Promise<boolean>;

async function posliCezResend(p: { email: string; predmet: string; html: string; text: string }): Promise<boolean> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return false;
  const od = process.env.RESEND_FROM_EMAIL || "faktury@faktero.sk";
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      from: `Faktero <${od}>`,
      to: [p.email],
      reply_to: "podpora@faktero.sk",
      subject: p.predmet,
      html: p.html,
      text: p.text,
    }),
    signal: AbortSignal.timeout(10_000),
  });
  return r.ok;
}

/**
 * `novy` beží z cronu; `existujuci` je jednorazové oznámenie, ktoré sa spúšťa
 * ručne (hook s `{"druh":"existujuci"}`), po dávkach 50 — kým nevráti 0.
 * `skuska` nič nepošle, vráti len počet čakajúcich v dávke.
 */
export async function posliUvitacieMaily(
  sb: SupabaseClient,
  posli: Posli = posliCezResend,
  druh: DruhMailu = "novy",
  skuska = false,
): Promise<{ odoslane: number; chyby: number; cakajuci?: number }> {
  const fn = druh === "novy" ? "uvitacie_maily_na_odoslanie" : "uvitacie_maily_existujuci";
  const { data, error } = await (sb as any).rpc(fn, { p_limit: 50 });
  if (error) throw new Error(error.message);
  if (skuska) return { odoslane: 0, chyby: 0, cakajuci: (data ?? []).length };
  const mail = mailAplikacii(process.env.APP_PUBLIC_URL || undefined, druh);
  let odoslane = 0;
  let chyby = 0;
  for (const r of (data ?? []) as { user_id: string; email: string }[]) {
    // Záznam najprv, aby súbežný beh ten istý e-mail neposlal dvakrát.
    const { data: pred } = await (sb as any)
      .from("uvitacie_maily")
      .select("pokusy, odoslane_at")
      .eq("user_id", r.user_id)
      .maybeSingle();
    if (pred?.odoslane_at) continue;
    const pokusy = Number(pred?.pokusy ?? 0) + 1;
    let ok = false;
    let chyba: string | null = null;
    try {
      ok = await posli({ email: r.email, ...mail });
      if (!ok) chyba = "Resend odmietol e-mail";
    } catch (e: any) {
      chyba = String(e?.message ?? e).slice(0, 300);
    }
    await (sb as any).from("uvitacie_maily").upsert({
      user_id: r.user_id,
      druh,
      pokusy,
      odoslane_at: ok ? new Date().toISOString() : null,
      chyba,
    });
    if (ok) odoslane++;
    else chyby++;
  }
  return { odoslane, chyby };
}
