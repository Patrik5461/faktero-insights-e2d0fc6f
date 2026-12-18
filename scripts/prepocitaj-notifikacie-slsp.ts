/*
  Znova prečíta uložené notifikácie Slovenskej sporiteľne pravidlom `slsp`
  (P-1038, 2026-12-18). AI pri nich vrátila referenciu „/VS1362026/SS/KS",
  ale VS nevyplnila, takže sa platby nepárovali.

  Pre každý mail firmy s `banka = 'slsp'`:
    - prečíta `text_mailu` pravidlom + poistkou `doplnSymbolyPodrobne`
      (mail s rozporom v symboloch sa preskočí),
    - mail s pohybom (`bank_transaction_id`): keď pohyb VS nemá a pravidlo ho
      našlo, doplní `variable_symbol` (nikdy neprepíše vyplnený) a spustí
      párovanie ako bežný príjem (`zalozPohyb`): výdaj → `sparujPrijatuZNotifikacie`
      hneď, príjem → `sparujFirmuAutomaticky` (+ push o úhrade) RAZ po slučke,
    - mail bez pohybu so stavom `na_kontrolu`: doplní do `udaje` chýbajúce vs/ss/ks
      (a zahodí referenciu platiteľa „/VS…"), aby ich formulár „Zaradiť"
      ponúkol. Pohyb sám NEZALOŽÍ — mail je na kontrole kvôli overeniu
      pravosti a to rozhoduje človek.

  POUŽITIE (z koreňa repa):
    JITI_ALIAS='{"@/":"'$PWD'/src/"}' npx jiti scripts/prepocitaj-notifikacie-slsp.ts --firma <uuid> --skusobne
    ... --naostro               # ostrý zápis
    ... --env <cesta>           # súbor s SUPABASE_URL a SUPABASE_SERVICE_ROLE_KEY (predvolene ~/faktero-secrets.env)
*/

import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { createClient } from "@supabase/supabase-js";

const arg = (n: string) => {
  const i = process.argv.indexOf(n);
  return i > 0 ? process.argv[i + 1] : undefined;
};
const ma = (n: string) => process.argv.includes(n);

function nacitajEnv(cesta: string) {
  try {
    for (const r of readFileSync(cesta, "utf8").split("\n")) {
      const m = r.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (m && !process.env[m[1]!]) process.env[m[1]!] = m[2]!.replace(/^["']|["']$/g, "");
    }
  } catch {
    /* bez súboru stačí prostredie */
  }
}

async function main() {
  const naostro = ma("--naostro");
  if (naostro === ma("--skusobne")) {
    console.error("Zadaj práve jedno z --skusobne / --naostro.");
    process.exit(2);
  }
  const firma = arg("--firma");
  if (!firma || !/^[0-9a-f-]{36}$/i.test(firma)) {
    console.error("Chýba --firma <uuid>.");
    process.exit(2);
  }
  nacitajEnv(arg("--env") ?? `${homedir()}/faktero-secrets.env`);
  const url = process.env.SUPABASE_URL;
  const kluc = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !kluc) throw new Error("Chýba SUPABASE_URL alebo SUPABASE_SERVICE_ROLE_KEY.");
  const db = createClient(url, kluc, { auth: { persistSession: false } });

  const { citajPravidlom, doplnSymbolyPodrobne, REF_PLATITELA } = await import(
    "../src/lib/faktero/banka-notifikacie-parsery"
  );

  console.log(`Firma ${firma}, režim ${naostro ? "NAOSTRO" : "skúšobne (nič sa nezapíše)"}`);
  // PostgREST vráti najviac 1000 riadkov naraz — po stránkach.
  const maily: any[] = [];
  for (let od = 0; ; od += 1000) {
    const { data, error } = await db
      .from("banka_notifikacie_maily")
      .select("id, received_at, stav, sposob, subject, text_mailu, udaje, bank_transaction_id, bank_account_id")
      .eq("company_id", firma)
      .eq("banka", "slsp")
      .order("received_at")
      .order("id")
      .range(od, od + 999);
    if (error) throw new Error(error.message);
    maily.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  console.log(`Mailov SLSP: ${maily.length}`);

  const sumar = { pohybVs: 0, udajeVs: 0, bezZmeny: 0, neprecitane: 0, parovanie: 0 };
  // Párovanie príjmov beží nad celou firmou — stačí raz po slučke.
  let sparovatPrijmy = false;
  for (const m of maily) {
    const hlava = `${String(m.received_at).slice(0, 16)} ${m.id.slice(0, 8)} [${m.stav}] ${m.subject ?? ""}`;
    // Duplicita ukazuje na pohyb z iného mailu/výpisu — ten sa odtiaľto nemení.
    if (m.stav === "duplicita") {
      console.log(`${hlava}\n   duplicita — preskočené`);
      sumar.bezZmeny++;
      continue;
    }
    const zoznam = citajPravidlom("slsp", { predmet: m.subject, text: m.text_mailu ?? "" });
    if (!zoznam || zoznam.length !== 1) {
      console.log(`${hlava}\n   pravidlo nesedí (${zoznam?.length ?? 0} pohybov) — preskočené`);
      sumar.neprecitane++;
      continue;
    }
    const poistka = doplnSymbolyPodrobne(zoznam[0]!, { text: m.text_mailu, kodBanky: "slsp" });
    const n = poistka.notifikacia;
    const u = (m.udaje ?? {}) as Record<string, any>;
    console.log(
      `${hlava}\n   pravidlo: ${n.smer} ${n.suma} ${n.mena} ${n.datum} VS ${n.vs ?? "-"} SS ${n.ss ?? "-"} KS ${n.ks ?? "-"} | ${n.protistrana ?? "-"} ${n.protistranaIban ?? ""} | zostatok ${n.zostatok ?? "-"}` +
        `\n   uložené:  ${u.smer} ${u.suma} ${u.mena} ${u.datum} VS ${u.vs ?? "-"} SS ${u.ss ?? "-"} KS ${u.ks ?? "-"} ref ${u.referencia ?? "-"}`,
    );
    if (u.suma != null && Math.abs(Number(u.suma) - Number(n.suma)) >= 0.005) {
      console.log(`   POZOR: suma sa líši od uloženej (${u.suma} → ${n.suma}) — nič sa nemení`);
      continue;
    }
    if (poistka.dovodKontroly) {
      console.log(`   POZOR: ${poistka.dovodKontroly} — preskočené`);
      continue;
    }

    if (m.bank_transaction_id) {
      const { data: p, error: e2 } = await db
        .from("bank_transactions")
        .select("id, company_id, bank_account_id, booking_date, amount, currency, variable_symbol, counterparty, description, zdroj")
        .eq("id", m.bank_transaction_id)
        .maybeSingle();
      if (e2 || !p) {
        console.log(`   pohyb ${m.bank_transaction_id} sa nenašiel — preskočené`);
        continue;
      }
      if (p.variable_symbol || !n.vs || n.vs === p.variable_symbol) {
        console.log(`   pohyb ${p.id.slice(0, 8)}: VS „${p.variable_symbol ?? ""}" — bez zmeny`);
        sumar.bezZmeny++;
        continue;
      }
      // Meniť len pohyb, ktorý naozaj vznikol z tohto mailu: ten istý účet,
      // zdroj e-mail, rovnaký smer (znamienko), dátum a suma.
      const ocakavana = n.smer === "debet" ? -n.suma! : n.suma!;
      const nesedi = [
        p.bank_account_id !== m.bank_account_id && "iný účet",
        p.zdroj !== "email" && `zdroj ${p.zdroj ?? "-"}`,
        Math.sign(Number(p.amount)) !== Math.sign(ocakavana) && "iný smer",
        String(p.booking_date) !== n.datum && `dátum ${p.booking_date} ≠ ${n.datum}`,
        Math.abs(Number(p.amount) - ocakavana) >= 0.005 && `suma ${p.amount}`,
      ].filter(Boolean);
      if (nesedi.length) {
        console.log(`   POZOR: pohyb nesedí na mail (${nesedi.join(", ")}) — preskočené`);
        continue;
      }
      console.log(`   → pohyb ${p.id.slice(0, 8)}: doplniť VS ${n.vs} a spustiť párovanie`);
      sumar.pohybVs++;
      if (!naostro) continue;
      const { data: zm, error: e3 } = await db
        .from("bank_transactions")
        .update({ variable_symbol: n.vs })
        .eq("id", p.id)
        .is("variable_symbol", null)
        .select("id");
      if (e3) throw new Error(e3.message);
      if (!zm?.length) {
        console.log("   VS medzitým niekto vyplnil — párovanie sa nespúšťa");
        continue;
      }
      // Aj údaje mailu (denník) — len chýbajúce symboly, vyplnené sa neprepíšu.
      const { error: eU } = await db
        .from("banka_notifikacie_maily")
        .update({ udaje: { ...u, vs: u.vs ?? n.vs, ss: u.ss ?? n.ss, ks: u.ks ?? n.ks } })
        .eq("id", m.id);
      if (eU) throw new Error(eU.message);
      if (Number(p.amount) > 0) {
        sparovatPrijmy = true;
        console.log("   príjem — párovanie sa spustí raz po slučke");
      } else {
        const { sparujPrijatuZNotifikacie } = await import(
          "../src/lib/faktero/banka-notifikacie.server"
        );
        const id = await sparujPrijatuZNotifikacie(
          db,
          { company_id: firma },
          p.id,
          { ...p, amount: Number(p.amount), variable_symbol: n.vs },
          n.protistranaIban ?? null,
        );
        console.log(`   párovanie prijatej faktúry: ${id ?? "bez istej zhody"}`);
      }
      sumar.parovanie++;
      continue;
    }

    // Mail bez pohybu: doplniť len chýbajúce symboly do údajov — a len pri
    // mailoch na kontrole (nie_pohyb, chyba, duplicita sa nemenia).
    if (m.stav !== "na_kontrolu") {
      console.log(`   mail bez pohybu v stave „${m.stav}" — nemení sa`);
      sumar.bezZmeny++;
      continue;
    }
    const nove = {
      ...u,
      vs: u.vs ?? n.vs,
      ss: u.ss ?? n.ss,
      ks: u.ks ?? n.ks,
      referencia: typeof u.referencia === "string" && REF_PLATITELA.test(u.referencia) ? null : u.referencia ?? null,
    };
    if (nove.vs === (u.vs ?? null) && nove.ss === (u.ss ?? null) && nove.ks === (u.ks ?? null)) {
      console.log("   údaje na kontrolu — bez zmeny");
      sumar.bezZmeny++;
      continue;
    }
    console.log(
      `   → údaje na kontrolu: VS ${u.vs ?? "-"}→${nove.vs ?? "-"}, SS ${u.ss ?? "-"}→${nove.ss ?? "-"}, KS ${u.ks ?? "-"}→${nove.ks ?? "-"} (pohyb sa nezakladá)`,
    );
    sumar.udajeVs++;
    if (!naostro) continue;
    const { error: e4 } = await db
      .from("banka_notifikacie_maily")
      .update({ udaje: nove })
      .eq("id", m.id)
      .eq("stav", "na_kontrolu");
    if (e4) throw new Error(e4.message);
  }
  if (naostro && sparovatPrijmy) {
    const { sparujFirmuAutomaticky } = await import("../src/lib/faktero/parovanie.functions");
    const { uhradene } = await sparujFirmuAutomaticky(firma);
    console.log(`\nPárovanie príjmov: uhradených faktúr ${uhradene.length}`);
    if (uhradene.length) {
      const { oznamUhradu } = await import("../src/lib/faktero/push-uhrada.server");
      await oznamUhradu(firma, uhradene);
    }
  }
  console.log(
    `\nSúhrn: pohybov s doplneným VS ${sumar.pohybVs}, údajov na kontrolu s doplneným VS ${sumar.udajeVs}, bez zmeny ${sumar.bezZmeny}, pravidlo nesedí ${sumar.neprecitane}${naostro ? `, párovaní ${sumar.parovanie}` : ""}`,
  );
  if (!naostro) console.log("Skúšobne — nič sa nezapísalo. Naostro: pridaj --naostro namiesto --skusobne.");
}

main().catch((e) => {
  console.error("CHYBA:", e?.message ?? e);
  process.exit(1);
});
