#!/usr/bin/env node
/**
 * Hromadné overenie, či odberatelia prijímajú eFaktúru (Peppol).
 *
 * Volá hook /api/public/hooks/efaktura-odberatelia (ten istý ako nočný cron).
 *
 *   node scripts/efaktura-overenie-odberatelov.mjs              nanečisto: koľko odberateľov a dávok
 *   node scripts/efaktura-overenie-odberatelov.mjs --naostro    spustí overenie a doptáva sa na stav
 *   ... --limit 50                                              najviac 50 odberateľov (skúška)
 *   ... --url http://127.0.0.1:3000                             iná adresa servera
 *
 * Token sa berie z FAKTERO_CRON_TOKEN alebo z .env v koreni repa; nikde sa nevypisuje.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const args = process.argv.slice(2);
const naostro = args.includes("--naostro");
const hodnota = (k) => {
  const i = args.indexOf(k);
  return i >= 0 ? args[i + 1] : undefined;
};
const limit = hodnota("--limit") ? Number(hodnota("--limit")) : undefined;
const base = (hodnota("--url") ?? "https://www.faktero.sk").replace(/\/$/, "");
const adresa = `${base}/api/public/hooks/efaktura-odberatelia`;

function token() {
  if (process.env.FAKTERO_CRON_TOKEN) return process.env.FAKTERO_CRON_TOKEN;
  const koren = join(dirname(fileURLToPath(import.meta.url)), "..");
  try {
    const env = readFileSync(join(koren, ".env"), "utf8");
    const m = env.match(/^FAKTERO_CRON_TOKEN\s*=\s*"?([^"\n]+)"?\s*$/m);
    if (m) return m[1].trim();
  } catch {
    /* nižšie chyba */
  }
  throw new Error("Chýba FAKTERO_CRON_TOKEN (ani v prostredí, ani v .env).");
}

const hlavicky = { "content-type": "application/json", "x-faktero-cron-token": token() };

async function volaj(metoda, telo) {
  const r = await fetch(adresa, {
    method: metoda,
    headers: hlavicky,
    body: telo ? JSON.stringify(telo) : undefined,
  });
  const t = await r.text();
  let j;
  try {
    j = JSON.parse(t);
  } catch {
    j = { text: t.slice(0, 300) };
  }
  if (!r.ok && r.status !== 202) throw new Error(`HTTP ${r.status}: ${JSON.stringify(j)}`);
  return j;
}

if (!naostro) {
  const r = await volaj("POST", { nanecisto: true });
  console.log("Nanečisto (nič sa neoverilo ani nezapísalo):");
  console.log(JSON.stringify(r.navrh, null, 2));
  if (r.navrh?.chybaStlpcov) console.log("POZOR: migrácia customers_efaktura_stav ešte nie je aplikovaná.");
  console.log("\nNaostro: pridajte --naostro");
  process.exit(0);
}

const start = await volaj("POST", limit ? { limit } : {});
console.log(start.spustene ? "Overenie spustené." : "Overenie už beží — doptávam sa na stav.");
for (;;) {
  await new Promise((r) => setTimeout(r, 10_000));
  const { stav } = await volaj("GET");
  console.log(
    `${new Date().toLocaleTimeString("sk-SK")}  ${stav.overenych}/${stav.naOverenie}  áno ${stav.ano} · nie ${stav.nie} · neznámy ${stav.neznamy} · chyba ${stav.chyba}`,
  );
  if (!stav.bezi) {
    if (stav.chybaStlpcov) console.log("POZOR: migrácia customers_efaktura_stav ešte nie je aplikovaná.");
    if (stav.zastavenyCasom) console.log("Beh narazil na časový strop — zvyšok dorobí ďalší beh (spustite znova).");
    if (stav.chybaBehu) console.log(`Chyba behu: ${stav.chybaBehu}`);
    console.log("Hotovo.");
    break;
  }
}
