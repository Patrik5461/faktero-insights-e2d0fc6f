/*
  Synchronizácia so SP do `sp_cache` — denne cez cron a na požiadanie
  („Aktualizovať“). Obrazovky potom čítajú kópiu a na SP nečakajú.

  Jeden beh pre firmu: ping (OFFLINE token tak neprepadne po 30 dňoch
  nečinnosti), saldokonto, chyby registrácie, registrácia zamestnávateľa,
  počty a register zamestnancov za aktuálny mesiac, MV/VPP za posledné
  3 mesiace, ELDP, ePN a nemocenské dávky za posledných 31 dní (detail len
  nových), SZČO. Každý krok má vlastný try/catch — chyba jedného nezastaví
  ostatné; odmietnutý token zastaví všetko (ďalšie volania by tiež padli).

  Beh sa zmestí do `casDo` (nginx reže po 30 s — pamäť faktero-dlhe-volania-30s);
  čo nestihne, dorobí ďalší beh.
*/
import { jeChybaTokenu, popisChybySp } from "./chyby";
import { admin, klientFirmy, zapisStav } from "./pripojenie.server";
import type { SpKlient, TypNd } from "./klient.server";
import { suhrnSalda } from "./saldokonto";

export async function ulozCache(db: any, companyId: string, druh: string, kluc: string, data: unknown) {
  const { error } = await db.from("sp_cache").upsert(
    { company_id: companyId, druh, kluc, data: data ?? {}, stiahnute_at: new Date().toISOString() },
    { onConflict: "company_id,druh,kluc" },
  );
  if (error) throw new Error(error.message);
}

const dnesBa = (d = new Date()) =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Bratislava" }).format(d);

function posunDni(iso: string, dni: number) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dni);
  return d.toISOString().slice(0, 10);
}

/** RRRRMM za posledných `n` mesiacov vrátane aktuálneho (najnovší prvý). */
export function posledneObdobia(dnes: string, n: number): number[] {
  const [r, m] = dnes.split("-").map(Number) as [number, number];
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    const d = new Date(Date.UTC(r, m - 1 - i, 1));
    out.push(d.getUTCFullYear() * 100 + d.getUTCMonth() + 1);
  }
  return out;
}

export type VysledokSync = {
  company_id: string;
  ok: boolean;
  kroky: { krok: string; ok: boolean; chyba?: string }[];
  nedokoncene?: boolean;
};

export async function synchronizujFirmu(
  companyId: string,
  o: { casDo?: number; db?: any; klient?: SpKlient; dnes?: string } = {},
): Promise<VysledokSync> {
  const db = o.db ?? (await admin());
  const casDo = o.casDo ?? Date.now() + 22_000;
  const dnes = o.dnes ?? dnesBa();
  const { data: p } = await db
    .from("sp_pripojenia")
    .select("company_id, vs, kod_reg_szco")
    .eq("company_id", companyId)
    .maybeSingle();
  const vysledok: VysledokSync = { company_id: companyId, ok: true, kroky: [] };
  if (!p) return { ...vysledok, ok: false, kroky: [{ krok: "pripojenie", ok: false, chyba: "Nepripojené" }] };
  await db
    .from("sp_pripojenia")
    .update({ sync_stav: "prebieha", sync_zacate_at: new Date().toISOString() })
    .eq("company_id", companyId);

  let klient: SpKlient;
  try {
    klient = o.klient ?? (await klientFirmy(db, companyId));
  } catch (e) {
    await db
      .from("sp_pripojenia")
      .update({ sync_stav: "chyba", sync_chyba: popisChybySp(e).slice(0, 500), sync_at: new Date().toISOString() })
      .eq("company_id", companyId);
    return { ...vysledok, ok: false, kroky: [{ krok: "token", ok: false, chyba: popisChybySp(e) }] };
  }

  let tokenPadol = false;
  const krok = async (nazov: string, f: () => Promise<void>) => {
    if (tokenPadol) return;
    if (Date.now() > casDo) {
      vysledok.nedokoncene = true;
      return;
    }
    try {
      await f();
      vysledok.kroky.push({ krok: nazov, ok: true });
    } catch (e) {
      vysledok.ok = false;
      vysledok.kroky.push({ krok: nazov, ok: false, chyba: popisChybySp(e).slice(0, 300) });
      if (jeChybaTokenu(e)) {
        tokenPadol = true;
        await zapisStav(db, companyId, e);
      }
    }
  };

  await krok("ping", async () => {
    await klient.ping();
    await zapisStav(db, companyId, null, true);
  });

  const vs: string | null = p.vs;
  if (vs) {
    await krok("saldokonto", async () => {
      const r = await klient.saldokonto(vs);
      const polozky = r?.responseData ?? [];
      await ulozCache(db, companyId, "saldokonto", "", polozky);
      const s = suhrnSalda(polozky, dnes);
      await db
        .from("sp_pripojenia")
        .update({ saldo: s.saldo, saldo_at: new Date().toISOString() })
        .eq("company_id", companyId);
    });
    await krok("chyby_registracie", async () => {
      const vsetky: unknown[] = [];
      for (let strana = 1; strana <= 5; strana++) {
        const r = await klient.chybyRegistracie(vs, strana);
        const d = r?.responseData ?? [];
        vsetky.push(...d);
        if (d.length < 20 || Date.now() > casDo) break;
      }
      await ulozCache(db, companyId, "chyby_registracie", "", vsetky);
      await db.from("sp_pripojenia").update({ chyby_pocet: vsetky.length }).eq("company_id", companyId);
    });
    await krok("registracia_zamestnavatela", async () => {
      const r = await klient.registraciaZamestnavatela(vs);
      await ulozCache(db, companyId, "registracia_zamestnavatela", "", r?.responseData ?? []);
    });
    await krok("pocty_zamestnancov", async () => {
      const r = await klient.pocetZamestnancov(vs);
      await ulozCache(db, companyId, "pocty_zamestnancov", "", r?.responseData ?? []);
    });
    const [aktualne] = posledneObdobia(dnes, 1);
    await krok("register_zamestnancov", async () => {
      const vsetci: unknown[] = [];
      for (let strana = 1; strana <= 10; strana++) {
        const r = await klient.registerZamestnancov(vs, aktualne!, strana);
        const d = r?.responseData ?? [];
        vsetci.push(...d);
        if (d.length < 20 || Date.now() > casDo) break;
      }
      await ulozCache(db, companyId, "register_zamestnancov", String(aktualne), vsetci);
    });
    for (const obdobie of posledneObdobia(dnes, 3)) {
      await krok(`mv_${obdobie}`, async () => {
        const r = await klient.zoznamMv(vs, obdobie);
        await ulozCache(db, companyId, "mv", String(obdobie), r?.responseData ?? []);
      });
      await krok(`vpp_${obdobie}`, async () => {
        const r = await klient.zoznamVpp(vs, obdobie);
        await ulozCache(db, companyId, "vpp", String(obdobie), r?.responseData ?? []);
      });
    }
    await krok("eldp", async () => {
      const r = await klient.zoznamEldp(vs);
      await ulozCache(db, companyId, "eldp", "", r?.responseData ?? []);
    });

    const od = posunDni(dnes, -31);
    await krok("epn", async () => {
      const r = await klient.zoznamEpnZaObdobie(od, dnes, vs);
      const idcka = (r?.responseData ?? []).map(String);
      await ulozCache(db, companyId, "epn_zoznam", "", { od, do: dnes, idcka });
      const { data: mame } = await db
        .from("sp_cache")
        .select("kluc")
        .eq("company_id", companyId)
        .eq("druh", "epn");
      const zname = new Set(((mame ?? []) as { kluc: string }[]).map((x) => x.kluc));
      for (const id of idcka) {
        if (Date.now() > casDo) {
          vysledok.nedokoncene = true;
          break;
        }
        // Aktívne PN sa menia (predĺženie, ukončenie) — obnovujú sa vždy; detail nových sa stiahne prvýkrát.
        const d = await klient.detailEpn(id, vs);
        if (d?.responseData) await ulozCache(db, companyId, "epn", id, d.responseData);
        zname.add(id);
      }
    });
    await krok("epn_oznamenia", async () => {
      const r = await klient.oznameniaEpn(dnes, vs);
      await ulozCache(db, companyId, "epn_oznamenia", dnes, r?.responseData ?? []);
    });
    for (const typ of ["OS", "MAT", "TEH"] as TypNd[]) {
      await krok(`nd_${typ}`, async () => {
        const r = await klient.zoznamNdZaObdobie(typ, od, dnes, vs);
        const idcka = (r?.responseData ?? []).map(String);
        await ulozCache(db, companyId, "nd_zoznam", typ, { od, do: dnes, idcka });
        const { data: mame } = await db
          .from("sp_cache")
          .select("kluc")
          .eq("company_id", companyId)
          .eq("druh", `nd_${typ}`);
        const zname = new Set(((mame ?? []) as { kluc: string }[]).map((x) => x.kluc));
        for (const id of idcka) {
          if (zname.has(id)) continue;
          if (Date.now() > casDo) {
            vysledok.nedokoncene = true;
            break;
          }
          const d = await klient.detailNd(typ, id, vs);
          if (d?.responseData) await ulozCache(db, companyId, `nd_${typ}`, id, d.responseData);
        }
      });
    }
  }
  if (p.kod_reg_szco) {
    await krok("szco", async () => {
      const r = await klient.zoznamSzco(p.kod_reg_szco);
      await ulozCache(db, companyId, "szco", "", Array.isArray(r) ? r : ((r as any)?.responseData ?? []));
    });
  }

  const zlyhane = vysledok.kroky.filter((k) => !k.ok);
  await db
    .from("sp_pripojenia")
    .update({
      sync_stav: tokenPadol || (zlyhane.length && zlyhane.length === vysledok.kroky.length)
        ? "chyba"
        : zlyhane.length || vysledok.nedokoncene
          ? "ciastocne"
          : "ok",
      sync_at: new Date().toISOString(),
      sync_chyba: zlyhane.length ? zlyhane.map((k) => `${k.krok}: ${k.chyba}`).join(" · ").slice(0, 1000) : null,
    })
    .eq("company_id", companyId);
  return vysledok;
}

/**
 * Nočný beh (cron každých 30 min ráno): pripojenia s tokenom, ktoré sa
 * najdlhšie nesynchronizovali; synchronizované za posledných 20 h preskočí.
 * Na konci pošle e-mailové upozornenia (token, nedoplatok, chyby).
 */
export async function nocnaSynchronizacia(o: { casDo?: number } = {}) {
  const db = await admin();
  const casDo = o.casDo ?? Date.now() + 22_000;
  const hranica = new Date(Date.now() - 20 * 3_600_000).toISOString();
  const { data: pripojenia, error } = await db
    .from("sp_pripojenia")
    .select("company_id, sync_at, stav")
    .eq("auto_sync", true)
    .not("token_enc", "is", null)
    .or(`sync_at.is.null,sync_at.lt.${hranica}`)
    .order("sync_at", { ascending: true, nullsFirst: true })
    .limit(50);
  if (error) throw new Error(error.message);
  const vysledky: VysledokSync[] = [];
  for (const p of (pripojenia ?? []) as { company_id: string }[]) {
    if (Date.now() > casDo - 3_000) break;
    try {
      const { jeTestovaciaFirma } = await import("../testovacia-firma.server");
      if (await jeTestovaciaFirma(p.company_id)) continue;
    } catch {
      continue;
    }
    vysledky.push(await synchronizujFirmu(p.company_id, { casDo, db }));
  }
  let upozornenia: unknown = null;
  try {
    const { posliUpozorneniaSp } = await import("./upozornenia.server");
    upozornenia = await posliUpozorneniaSp();
  } catch (e) {
    upozornenia = { chyba: (e as Error)?.message };
  }
  return {
    spracovanych: vysledky.length,
    uspesnych: vysledky.filter((v) => v.ok).length,
    nedokoncene: vysledky.filter((v) => v.nedokoncene).length,
    upozornenia,
  };
}

/** Ručné „Aktualizovať“ — spustí na pozadí, stránka sa pýta na `sync_stav`. */
export async function spustiSynchronizaciu(companyId: string) {
  const db = await admin();
  const { data } = await db
    .from("sp_pripojenia")
    .select("sync_stav, sync_zacate_at")
    .eq("company_id", companyId)
    .maybeSingle();
  // Beh, ktorý začal pred menej než 2 minútami, ešte beží — druhý by len zdvojil volania.
  if (data?.sync_stav === "prebieha" && data.sync_zacate_at && Date.now() - Date.parse(data.sync_zacate_at) < 120_000)
    return { spustene: false, uzBezi: true };
  void synchronizujFirmu(companyId, { db, casDo: Date.now() + 90_000 }).catch((e) =>
    console.error("[socpoist-sync]", companyId, (e as Error)?.message),
  );
  return { spustene: true, uzBezi: false };
}
