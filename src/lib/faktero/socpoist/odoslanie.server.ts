/*
  Odoslanie dokumentu do SP s auditom a bez dvojitého odoslania.

  1. `pripravOdoslanie` spočíta SHA-256 obsahu a založí riadok v `sp_odoslane`
     so stavom „odosiela“. Jedinečný index (company_id, druh, hash) pre stavy
     odosiela/prijate/neiste zabráni dvojkliku aj súbežnému odoslaniu z dvoch
     okien — druhý pokus dostane chybu 23505 a nič neodíde.
  2. `vykonajOdoslanie` beží na pozadí (odoslanie s opakovaním môže trvať
     dlhšie ako 30 s, ktoré prežije spojenie z prehliadača); stránka sa pýta
     na stav riadku.
  3. Výsledok: prijate (SP dokument prijala), zamietnute (SP vrátila chyby),
     chyba (nedoručené — dá sa odoslať znova), neiste (SP odpovedala 500 —
     nevieme, či dokument neprijala; opätovné odoslanie chce výslovné
     potvrdenie a najprv kontrolu v zozname podaní).

  Obsah (s rodnými číslami) je šifrovaný v DB, do auditu ide len súhrn.
*/
import { SpChyba, jeChybaTokenu, jeSpChyba, popisChybySp } from "./chyby";
import { admin, klientFirmy, zapisStav } from "./pripojenie.server";
import type { SpKlient, TypNd } from "./klient.server";
import { sha256Hex } from "./xml";
import type { XmlImportResponseDTO } from "./typy";

export type DruhOdoslania =
  | "rlfo"
  | "mvvpp"
  | "eldp"
  | "up"
  | "pdgp"
  | "opln"
  | "szco"
  | "oznamenie_epn"
  | "oznamenie_nd";

export const STLPCE_ODOSLANYCH =
  "id, company_id, druh, nazov, employee_id, obdobie, zdroj, hash, velkost, suhrn, stav, odpoved, chyba, cislo_dokumentu_ezu, pokusy, odoslal, odoslane_at, dokoncene_at, stav_sp, stav_sp_at, created_at, updated_at";

export class DuplicitneOdoslanie extends Error {
  constructor(sprava: string) {
    super(sprava);
    this.name = "DuplicitneOdoslanie";
  }
}

export type Priprava = {
  companyId: string;
  userId: string;
  druh: DruhOdoslania;
  obsah: string;
  nazov: string;
  employeeId?: string | null;
  obdobie?: string | null;
  zdroj: "formular" | "subor";
  suhrn?: Record<string, unknown>;
  /** Pri ND oznámení typ dávky (OS/MAT/TEH) — ide do súhrnu. */
  /** Človek výslovne potvrdil opätovné odoslanie po neistom výsledku. */
  ajPoNeistom?: boolean;
};

const datumSk = (iso: string) => {
  const d = new Date(iso);
  return `${d.getDate()}. ${d.getMonth() + 1}. ${d.getFullYear()}`;
};

/** Založí záznam odoslania (zámok) — vráti jeho id. Duplicitu odmietne. */
export async function pripravOdoslanie(p: Priprava, dbVstup?: any): Promise<{ id: string; hash: string }> {
  const db = dbVstup ?? (await admin());
  const hash = await sha256Hex(p.obsah);
  const { data: predosle } = await db
    .from("sp_odoslane")
    .select("id, stav, odoslane_at, cislo_dokumentu_ezu, created_at")
    .eq("company_id", p.companyId)
    .eq("druh", p.druh)
    .eq("hash", hash)
    .in("stav", ["odosiela", "prijate", "neiste"]);
  for (const r of (predosle ?? []) as any[]) {
    if (r.stav === "prijate")
      throw new DuplicitneOdoslanie(
        `Tento dokument už Sociálna poisťovňa prijala ${datumSk(r.odoslane_at ?? r.created_at)}${r.cislo_dokumentu_ezu ? ` (číslo ${r.cislo_dokumentu_ezu})` : ""}. Rovnaký obsah sa druhýkrát neposiela.`,
      );
    if (r.stav === "odosiela")
      throw new DuplicitneOdoslanie("Tento dokument sa práve odosiela — počkajte na výsledok.");
    if (r.stav === "neiste") {
      if (!p.ajPoNeistom)
        throw new DuplicitneOdoslanie(
          "Pri predchádzajúcom odoslaní tohto dokumentu SP odpovedala chybou servera a nie je isté, či ho neprijala. Skontrolujte zoznam podaní v SP; ak tam nie je, potvrďte opätovné odoslanie.",
        );
      // Uvoľniť zámok neistého pokusu (ostane v histórii ako „chyba“).
      await db
        .from("sp_odoslane")
        .update({ stav: "chyba", chyba: "Odoslané znova po neistom výsledku." })
        .eq("id", r.id)
        .eq("stav", "neiste");
    }
  }
  const { data, error } = await db
    .from("sp_odoslane")
    .insert({
      company_id: p.companyId,
      druh: p.druh,
      nazov: p.nazov.slice(0, 300),
      employee_id: p.employeeId ?? null,
      obdobie: p.obdobie ?? null,
      zdroj: p.zdroj,
      hash,
      velkost: new TextEncoder().encode(p.obsah).length,
      suhrn: p.suhrn ?? {},
      stav: "odosiela",
      odoslal: p.userId,
      odoslane_at: new Date().toISOString(),
    })
    .select("id")
    .single();
  if (error) {
    if (String(error.code) === "23505")
      throw new DuplicitneOdoslanie("Tento dokument sa už odosiela alebo bol odoslaný.");
    throw new Error(error.message);
  }
  const { error: e2 } = await db.rpc("sp_uloz_obsah", { _id: data.id, _obsah: p.obsah });
  if (e2) {
    await db.from("sp_odoslane").update({ stav: "chyba", chyba: "Obsah sa nepodarilo uložiť." }).eq("id", data.id);
    throw new Error(e2.message);
  }
  return { id: data.id as string, hash };
}

/** Výsledok odpovede SP na upload XML → stav riadku. */
export function vysledokImportu(odpoved: unknown): {
  stav: "prijate" | "zamietnute";
  cislo: string | null;
  chyby: string[];
  varovania: string[];
} {
  const o: any = odpoved ?? {};
  const d: XmlImportResponseDTO = o.responseData ?? o;
  const chyby = (d?.chyby ?? []).map(String);
  const varovania = (d?.varovania ?? []).map(String);
  const prijate = d?.imported === true || (d?.imported == null && !!d?.cisloDokumentuEzu && chyby.length === 0);
  return {
    stav: prijate ? "prijate" : "zamietnute",
    cislo: d?.cisloDokumentuEzu ? String(d.cisloDokumentuEzu) : null,
    chyby,
    varovania,
  };
}

/** Klasifikácia chyby z odoslania: neistý výsledok len pri 500 (SP mohla dokument prijať). */
export function stavPoChybe(e: unknown): "neiste" | "chyba" {
  return jeSpChyba(e) && e.status === 500 ? "neiste" : "chyba";
}

async function posli(
  klient: SpKlient,
  druh: DruhOdoslania,
  obsah: string,
  vs: string | null,
  kodReg: string | null,
  meta: { typNd?: TypNd | null; nazovSuboru?: string },
): Promise<unknown> {
  if (druh === "szco") {
    if (!kodReg) throw new SpChyba("ina", "Chýba kód registra SZČO.");
    return klient.nahrajSzco(kodReg, obsah);
  }
  if (!vs) throw new SpChyba("ina", "Chýba variabilný symbol zamestnávateľa.");
  if (druh === "oznamenie_epn") return klient.podajOznamenieEpn(JSON.parse(obsah), vs);
  if (druh === "oznamenie_nd") {
    if (!meta.typNd) throw new SpChyba("ina", "Chýba typ nemocenskej dávky.");
    return klient.podajOznamenieNd(meta.typNd, JSON.parse(obsah), vs);
  }
  return klient.nahrajDokument(druh, vs, obsah, meta.nazovSuboru);
}

/** Vykoná odoslanie pripraveného záznamu (na pozadí). Nikdy nevyhodí — výsledok zapíše do riadku. */
export async function vykonajOdoslanie(
  id: string,
  o: { db?: any; klient?: SpKlient } = {},
): Promise<{ stav: string }> {
  const db = o.db ?? (await admin());
  const { data: r } = await db
    .from("sp_odoslane")
    .select("id, company_id, druh, stav, pokusy, suhrn, nazov")
    .eq("id", id)
    .maybeSingle();
  if (!r || r.stav !== "odosiela") return { stav: r?.stav ?? "nenajdene" };
  const koniec = async (zmena: Record<string, unknown>) => {
    await db
      .from("sp_odoslane")
      .update({ ...zmena, pokusy: (r.pokusy ?? 0) + 1, dokoncene_at: new Date().toISOString() })
      .eq("id", id);
    return { stav: String(zmena.stav) };
  };
  try {
    const { data: obsah, error } = await db.rpc("sp_obsah", { _id: id });
    if (error || !obsah) return await koniec({ stav: "chyba", chyba: "Obsah dokumentu sa nenašiel." });
    const { data: p } = await db
      .from("sp_pripojenia")
      .select("vs, kod_reg_szco")
      .eq("company_id", r.company_id)
      .maybeSingle();
    const klient = o.klient ?? (await klientFirmy(db, r.company_id));
    const odpoved = await posli(klient, r.druh, String(obsah), p?.vs ?? null, p?.kod_reg_szco ?? null, {
      typNd: (r.suhrn as any)?.typNd ?? null,
      nazovSuboru: `${r.druh}.xml`,
    });
    await zapisStav(db, r.company_id, null);
    if (r.druh === "oznamenie_epn" || r.druh === "oznamenie_nd") {
      const d: any = (odpoved as any)?.responseData ?? {};
      return await koniec({
        stav: "prijate",
        odpoved: odpoved ?? {},
        cislo_dokumentu_ezu: d?.identifikatorOznamenia ? String(d.identifikatorOznamenia) : null,
        chyba: null,
      });
    }
    const v = vysledokImportu(odpoved);
    return await koniec({
      stav: v.stav,
      odpoved: odpoved ?? {},
      cislo_dokumentu_ezu: v.cislo,
      chyba: v.stav === "zamietnute" ? (v.chyby.join(" · ") || "SP dokument neprijala.").slice(0, 2000) : null,
    });
  } catch (e) {
    if (jeChybaTokenu(e)) await zapisStav(db, r.company_id, e);
    return await koniec({
      stav: stavPoChybe(e),
      chyba: popisChybySp(e).slice(0, 1000),
      odpoved: jeSpChyba(e) ? { status: e.status, kod: e.kod, sprava: e.message } : null,
    });
  }
}

/** Neskoršia kontrola stavu v SP: chyby a varovania dokumentu (a chyby KNR pri výkazoch). */
export async function obnovStavVSp(id: string, o: { db?: any; klient?: SpKlient } = {}) {
  const db = o.db ?? (await admin());
  const { data: r } = await db
    .from("sp_odoslane")
    .select("id, company_id, druh, cislo_dokumentu_ezu")
    .eq("id", id)
    .maybeSingle();
  if (!r) throw new Error("Odoslaný dokument sa nenašiel.");
  if (!r.cislo_dokumentu_ezu) throw new Error("SP k dokumentu nepridelila číslo — stav sa nedá zistiť.");
  const { data: p } = await db.from("sp_pripojenia").select("vs").eq("company_id", r.company_id).maybeSingle();
  if (!p?.vs) throw new Error("Chýba variabilný symbol zamestnávateľa.");
  const klient = o.klient ?? (await klientFirmy(db, r.company_id));
  const chyby = await klient.chybyDokumentu(p.vs, r.cislo_dokumentu_ezu);
  let knr: any[] | null = null;
  if (r.druh === "mvvpp") {
    try {
      knr = (await klient.chybyKnr(p.vs, r.cislo_dokumentu_ezu))?.responseData ?? [];
    } catch {
      knr = null;
    }
  }
  const stav_sp = {
    chyby: chyby?.responseData?.chyby ?? [],
    varovania: chyby?.responseData?.varovania ?? [],
    knr,
  };
  await db.from("sp_odoslane").update({ stav_sp, stav_sp_at: new Date().toISOString() }).eq("id", id);
  return stav_sp;
}
