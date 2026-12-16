/*
  Denná kontrola prenosu z Doklada (sľub Tonymu 16. 12. 2026): po rannej
  synchronizácii skontroluje doklady dotiahnuté za posledné 2 dni, či nie sú
  v zlej sekcii alebo bez súm. Z Doklada nič nečíta (nič nestojí).
  Nález pošle do Telegram skupiny Faktero; bez nálezu mlčí.

  Spustenie: npx jiti scripts/migrate-doklado/kontrola-typov.ts [--dni 2] [--bez-telegramu]
*/
import { createClient } from "@supabase/supabase-js";

const arg = (n: string) => {
  const i = process.argv.indexOf(n);
  return i > -1 ? process.argv[i + 1] : undefined;
};
const dni = Number(arg("--dni") ?? 2);
const bezTelegramu = process.argv.includes("--bez-telegramu");
const sb = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false },
});
const od = new Date(Date.now() - dni * 86400_000).toISOString();

type Nalez = { firma: string; cislo: string; problem: string };
const nalezy: Nalez[] = [];
const firmy = new Map<string, string>();
async function menoFirmy(id: string) {
  if (!firmy.has(id)) {
    const { data } = await sb.from("companies").select("name").eq("id", id).maybeSingle();
    firmy.set(id, (data as any)?.name ?? id);
  }
  return firmy.get(id)!;
}

const { data: vyd } = await sb
  .from("invoices")
  .select("company_id, invoice_number, type, advance_invoice_id, total, subtotal")
  .not("doklado_id", "is", null)
  .is("deleted_at", null)
  .gte("created_at", od);
for (const f of (vyd ?? []) as any[]) {
  const cislo = String(f.invoice_number ?? "?");
  if (f.type === "advance_payment" && !f.advance_invoice_id)
    nalezy.push({ firma: await menoFirmy(f.company_id), cislo, problem: "vydaný daňový doklad k platbe bez väzby na zálohovú faktúru" });
  if (f.type !== "proforma" && /(^|[^a-z])(zf|zal)/i.test(cislo))
    nalezy.push({ firma: await menoFirmy(f.company_id), cislo, problem: `číslo zálohovej faktúry, ale typ ${f.type}` });
  if (Number(f.total || 0) !== 0 && Number(f.subtotal || 0) === 0)
    nalezy.push({ firma: await menoFirmy(f.company_id), cislo, problem: "vydaná faktúra so sumou, ale bez základu" });
}

const { data: prij } = await sb
  .from("purchase_invoices")
  .select("company_id, invoice_number, type, amount_total, amount_without_vat, vat_amount")
  .not("doklado_id", "is", null)
  .is("deleted_at", null)
  .gte("created_at", od);
for (const p of (prij ?? []) as any[]) {
  if (Number(p.amount_total || 0) !== 0 && Number(p.amount_without_vat || 0) === 0 && Number(p.vat_amount || 0) === 0)
    nalezy.push({ firma: await menoFirmy(p.company_id), cislo: String(p.invoice_number ?? "?"), problem: "prijatá faktúra so sumou, ale bez základu a DPH" });
}

console.log(`kontrola typov z Doklada (${dni} dni): vydaných ${(vyd ?? []).length}, prijatých ${(prij ?? []).length}, nálezov ${nalezy.length}`);
for (const n of nalezy) console.log(`  NÁLEZ ${n.firma} ${n.cislo}: ${n.problem}`);

if (nalezy.length && !bezTelegramu) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chat = process.env.TELEGRAM_SKUPINA_FAKTERO ?? "-1004382577374";
  if (token) {
    const text =
      `Ranná kontrola prenosu z Doklada našla ${nalezy.length} podozrivých dokladov – pozriem ich a ozvem sa:\n` +
      nalezy.slice(0, 20).map((n) => `• ${n.firma} ${n.cislo}: ${n.problem}`).join("\n") +
      (nalezy.length > 20 ? `\n… a ďalších ${nalezy.length - 20}` : "") +
      "\n\n— Odpoveď od AI agenta Faktera";
    const r = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: Number(chat), text }),
    }).catch((e) => ({ ok: false, statusText: String(e) }) as any);
    console.log(`  telegram: ${r.ok ? "odoslané" : "CHYBA " + r.statusText}`);
  }
}
