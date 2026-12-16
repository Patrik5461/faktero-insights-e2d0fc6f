/**
 * Dymová skúška spúšťačov v databáze — spustiť po KAŽDEJ zmene funkcie alebo
 * spúšťača (migrácia, apply_migration). Zápis do každej tabuľky so spúšťačom
 * sa skúsi na skutočnom riadku a vráti späť; vypíše len chyby kódu.
 * 16. 12. 2026 chybný spúšťač hodinu blokoval vystavenie faktúr.
 *   npm run db:dym
 */
import { createRequire } from "node:module";
import { homedir } from "node:os";
import { join } from "node:path";
const require = createRequire(import.meta.url);
for (const app of require(join(homedir(), "ecosystem.config.cjs"))?.apps ?? [])
  for (const k of ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"])
    if (!process.env[k] && app?.env?.[k]) process.env[k] = app.env[k];
const r = await fetch(`${process.env.SUPABASE_URL}/rest/v1/rpc/faktero_dym_spustace`, {
  method: "POST",
  headers: {
    apikey: process.env.SUPABASE_SERVICE_ROLE_KEY,
    Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`,
    "Content-Type": "application/json",
  },
  body: "{}",
});
const telo = await r.json();
if (!r.ok) { console.error("Skúška sa nedala spustiť:", telo); process.exit(2); }
if (telo.length) {
  console.error(`CHYBA v ${telo.length} spúšťačoch:`);
  for (const x of telo) console.error(`  ${x.tabulka} ${x.operacia} ${x.kod}: ${x.chyba}`);
  process.exit(1);
}
console.log("Spúšťače OK — zápis do všetkých tabuliek prejde.");
