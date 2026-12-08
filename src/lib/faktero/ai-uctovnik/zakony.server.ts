/*
  Vyhľadávanie v znalostnej báze zákonov (FAK-691) — len na serveri.

  hladajParagrafy({ otazka, krajina, k_datumu, predpis? })
    → jednotky platné k dátumu: najprv presné citácie z otázky („§ 49 ods. 2
      ZDPH“), potom fulltext (`zakony_hladaj`, bez diakritiky, so skloňovaním).
  citujParagraf({ predpis, paragraf, k_datumu })
    → text ustanovenia v znení účinnom k dátumu a citácia
      „§ 49 ods. 2 zákona č. 222/2004 Z. z. o DPH (znenie účinné od 1. 1. 2025)“.

  Tabuľky čítame cez service_role (RLS bez politík). Dátový prístup je za
  rozhraním `ZakonyZdroj`, aby sa logika dala testovať bez DB.
*/
import {
  formatujCitaciu,
  parsujCitacie,
  tsQueryZOtazky,
  vyberPlatny,
  platiKDatumu,
  klucJednotky,
  bezDiakritiky,
  datumSk,
} from "./zakony-citacie";
import { PREDPISY, predpisPodlaId, type Krajina, type Predpis } from "./zakony-predpisy";
import type { Uroven, Znenie } from "./zakony-parsovanie";

export type RiadokZakona = {
  id: string;
  predpis_id: string;
  paragraf: string;
  odsek: string | null;
  pismeno: string | null;
  uroven: Uroven;
  nadpis: string | null;
  uvod: string | null;
  text: string;
  platne_od: string;
  platne_do: string | null;
  kotva: string;
  zdroj_url: string;
  skore?: number;
};

export interface ZakonyZdroj {
  /** Znenia predpisov (z `zakony_predpisy.znenia`). */
  znenia(predpisIds: string[]): Promise<Record<string, Znenie[]>>;
  /** Všetky riadky jedného paragrafu (všetky platnosti — výber podľa dátumu robí volajúci). */
  paragraf(predpisId: string, paragraf: string): Promise<RiadokZakona[]>;
  /** Fulltext k dátumu (`zakony_hladaj`). */
  fulltext(p: {
    dotaz: string;
    krajina: Krajina;
    datum: string;
    predpisId: string | null;
    limit: number;
  }): Promise<RiadokZakona[]>;
  /**
   * Prechodné ustanovenia predpisu (nadpis „Prechodné ustanovenie…“) pridané
   * od dátumu `od` a platné k `datum` — tam sú najnovšie zmeny zákona.
   */
  prechodne?(p: { predpisId: string; od: string; datum: string }): Promise<RiadokZakona[]>;
}

export type NajdenaJednotka = RiadokZakona & {
  krajina: Krajina;
  cislo_predpisu: string;
  /** Začiatok účinnosti znenia predpisu platného k dátumu. */
  znenie_od: string;
  /** URL znenia platného k dátumu + kotva ustanovenia. */
  url: string;
  citacia: string;
  sposob: "presne" | "fulltext";
};

function iso(d: string | Date): string {
  if (d instanceof Date) return d.toISOString().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}/.test(d)) throw new Error(`Neplatný dátum: ${d}`);
  return d.slice(0, 10);
}

/** Predpis podľa id („sk-222-2004“), čísla („222/2004“) alebo skratky/aliasu („ZDPH“). */
export function najdiPredpis(oznacenie: string, krajina?: Krajina): Predpis | null {
  const priame = predpisPodlaId(oznacenie);
  if (priame) return priame;
  const t = bezDiakritiky(oznacenie).trim();
  const kandidati = PREDPISY.filter((p) => !krajina || p.krajina === krajina);
  const c = t.match(/(\d{1,4})\s*\/\s*(\d{4})/);
  if (c)
    return (
      kandidati.find((p) => p.zdroj.cislo === Number(c[1]) && p.zdroj.rok === Number(c[2])) ?? null
    );
  return kandidati.find((p) => p.skratka.toLowerCase() === t || p.aliasy.includes(t)) ?? null;
}

/** Znenie predpisu účinné k dátumu (na citáciu a URL). */
export function znenieKDatumu(znenia: Znenie[], datum: string): Znenie | null {
  return vyberPlatny(
    znenia.map((z) => ({ ...z, platne_od: z.od, platne_do: z.do })),
    datum,
  );
}

function poradieOznacenia(a: string | null, b: string | null): number {
  const na = parseInt(a ?? "", 10);
  const nb = parseInt(b ?? "", 10);
  if (na !== nb) return (Number.isNaN(na) ? 1e9 : na) - (Number.isNaN(nb) ? 1e9 : nb);
  return (a ?? "").localeCompare(b ?? "");
}

function doplnCitaciu(
  r: RiadokZakona,
  znenia: Znenie[],
  datum: string,
  sposob: NajdenaJednotka["sposob"],
): NajdenaJednotka | null {
  const predpis = predpisPodlaId(r.predpis_id);
  if (!predpis) return null;
  const z = znenieKDatumu(znenia, datum);
  const znenieOd = z?.od ?? r.platne_od;
  return {
    ...r,
    krajina: predpis.krajina,
    cislo_predpisu: predpis.cislo,
    znenie_od: znenieOd,
    url: z ? `${z.url}#${r.kotva}` : r.zdroj_url,
    citacia:
      r.uroven === "priloha"
        ? `${r.paragraf.replace(/^p/, "P")} k zákonu č. ${predpis.cislo} (${predpis.krajina === "CZ" ? "znění" : "znenie"} účinné od ${datumSk(znenieOd)})`
        : formatujCitaciu({
            predpis,
            paragraf: r.paragraf,
            odsek: r.odsek,
            pismeno: r.pismeno,
            znenieOd,
          }),
    sposob,
  };
}

/**
 * Z riadkov paragrafu vyberie to, čo citácia žiada, v znení platnom k dátumu:
 * písmeno, odsek, alebo celý paragraf (všetky odseky, resp. paragraf bez odsekov).
 */
export function vyberUstanovenie(
  riadky: RiadokZakona[],
  c: { odsek: string | null; pismeno: string | null },
  datum: string,
): RiadokZakona[] {
  const platne = new Map<string, RiadokZakona>();
  const podlaKluca = new Map<string, RiadokZakona[]>();
  for (const r of riadky) {
    const k = klucJednotky(r.paragraf, r.odsek, r.pismeno);
    podlaKluca.set(k, [...(podlaKluca.get(k) ?? []), r]);
  }
  for (const [k, zoz] of podlaKluca) {
    const v = vyberPlatny(zoz, datum);
    if (v) platne.set(k, v);
  }
  const vsetky = [...platne.values()];
  if (c.pismeno) {
    return vsetky.filter(
      (r) =>
        r.uroven === "pismeno" && r.pismeno === c.pismeno && (c.odsek ? r.odsek === c.odsek : true),
    );
  }
  if (c.odsek) return vsetky.filter((r) => r.uroven === "odsek" && r.odsek === c.odsek);
  return vsetky
    .filter((r) => r.uroven === "odsek" || r.uroven === "paragraf")
    .sort((a, b) => poradieOznacenia(a.odsek, b.odsek));
}

export async function hladajParagrafy(
  p: {
    otazka: string;
    krajina: Krajina;
    k_datumu: string | Date;
    predpis?: string;
    limit?: number;
  },
  zdroj: ZakonyZdroj = predvolenyZdroj(),
): Promise<NajdenaJednotka[]> {
  const datum = iso(p.k_datumu);
  const limit = Math.min(Math.max(p.limit ?? 8, 1), 50);
  const obmedzenie = p.predpis ? najdiPredpis(p.predpis, p.krajina) : null;
  if (p.predpis && !obmedzenie) throw new Error(`Neznámy predpis: ${p.predpis}`);

  const presne: RiadokZakona[] = [];
  for (const c of parsujCitacie(p.otazka, p.krajina)) {
    const ids = c.predpis_id
      ? [c.predpis_id]
      : obmedzenie
        ? [obmedzenie.id]
        : PREDPISY.filter((x) => x.krajina === p.krajina).map((x) => x.id);
    for (const id of ids) {
      if (obmedzenie && id !== obmedzenie.id) continue;
      const riadky = await zdroj.paragraf(id, c.paragraf);
      presne.push(...vyberUstanovenie(riadky, c, datum));
    }
  }

  const dotaz = tsQueryZOtazky(p.otazka);
  const fulltext = dotaz
    ? await zdroj.fulltext({
        dotaz,
        krajina: p.krajina,
        datum,
        predpisId: obmedzenie?.id ?? null,
        limit,
      })
    : [];

  const videne = new Set<string>();
  const spolu: { r: RiadokZakona; sposob: NajdenaJednotka["sposob"] }[] = [];
  const pridaj = (r: RiadokZakona, sposob: NajdenaJednotka["sposob"]) => {
    if (videne.has(r.id)) return;
    videne.add(r.id);
    spolu.push({ r, sposob });
  };
  for (const r of presne) pridaj(r, "presne");
  // Istota: fulltext má vrátiť len platné k dátumu.
  for (const r of fulltext) if (platiKDatumu(r, datum)) pridaj(r, "fulltext");
  const vybrane = spolu.slice(0, Math.max(limit, presne.length));
  const znenia = await zdroj.znenia([...new Set(vybrane.map((x) => x.r.predpis_id))]);
  return vybrane
    .map(({ r, sposob }) => doplnCitaciu(r, znenia[r.predpis_id] ?? [], datum, sposob))
    .filter((x): x is NajdenaJednotka => x !== null);
}

export type CitovaneUstanovenie = {
  citacia: string;
  predpis_id: string;
  paragraf: string;
  odsek: string | null;
  pismeno: string | null;
  nadpis: string | null;
  /** Text ustanovenia; pri celom paragrafe odseky za sebou. */
  text: string;
  znenie_od: string;
  url: string;
  jednotky: NajdenaJednotka[];
};

/**
 * Text ustanovenia v znení účinnom k dátumu. `paragraf` môže byť „49“ alebo
 * celá citácia „§ 49 ods. 2“ / „§ 19 ods. 3 písm. l)“. `null`, ak k dátumu
 * neplatí (alebo k nemu znenie nemáme stiahnuté).
 */
export async function citujParagraf(
  p: {
    predpis: string;
    paragraf: string;
    odsek?: string | null;
    pismeno?: string | null;
    k_datumu: string | Date;
    krajina?: Krajina;
  },
  zdroj: ZakonyZdroj = predvolenyZdroj(),
): Promise<CitovaneUstanovenie | null> {
  const datum = iso(p.k_datumu);
  const predpis = najdiPredpis(p.predpis, p.krajina);
  if (!predpis) throw new Error(`Neznámy predpis: ${p.predpis}`);
  const zCitacie = p.paragraf.includes("§") ? parsujCitacie(p.paragraf, predpis.krajina)[0] : null;
  const paragraf = zCitacie?.paragraf ?? p.paragraf.trim();
  const odsek = p.odsek ?? zCitacie?.odsek ?? null;
  const pismeno = p.pismeno ?? zCitacie?.pismeno ?? null;

  const vybrane = vyberUstanovenie(
    await zdroj.paragraf(predpis.id, paragraf),
    { odsek, pismeno },
    datum,
  );
  if (vybrane.length === 0) return null;
  const znenia = (await zdroj.znenia([predpis.id]))[predpis.id] ?? [];
  const jednotky = vybrane
    .map((r) => doplnCitaciu(r, znenia, datum, "presne"))
    .filter((x): x is NajdenaJednotka => x !== null);
  const z = znenieKDatumu(znenia, datum);
  const znenieOd = z?.od ?? jednotky[0].znenie_od;
  const prvy = jednotky[0];
  const text =
    pismeno && prvy.uvod ? `${prvy.uvod}\n${prvy.text}` : jednotky.map((j) => j.text).join("\n");
  return {
    citacia: formatujCitaciu({ predpis, paragraf, odsek, pismeno, znenieOd }),
    predpis_id: predpis.id,
    paragraf,
    odsek,
    pismeno,
    nadpis: prvy.nadpis,
    text,
    znenie_od: znenieOd,
    url:
      odsek || pismeno
        ? prvy.url
        : z
          ? `${z.url}#${predpis.zdroj.typ === "slov-lex" ? `paragraf-${paragraf}` : prvy.kotva.replace(/-odst_.*$/, "")}`
          : prvy.url,
    jednotky,
  };
}

/* ----------------------------- zdroj: Supabase ----------------------------- */

const STLPCE =
  "id, predpis_id, paragraf, odsek, pismeno, uroven, nadpis, uvod, text, platne_od, platne_do, kotva, zdroj_url";

export function predvolenyZdroj(): ZakonyZdroj {
  // Tabuľky ešte nie sú v generovaných typoch — netypovaný klient.
  const db = async () => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    return supabaseAdmin as unknown as {
      from: (t: string) => any; // eslint-disable-line @typescript-eslint/no-explicit-any
      rpc: (f: string, a: Record<string, unknown>) => any; // eslint-disable-line @typescript-eslint/no-explicit-any
    };
  };
  return {
    async znenia(ids) {
      if (ids.length === 0) return {};
      const { data, error } = await (
        await db()
      )
        .from("zakony_predpisy")
        .select("id, znenia")
        .in("id", ids);
      if (error) throw new Error(`zakony_predpisy: ${error.message}`);
      return Object.fromEntries(
        ((data ?? []) as { id: string; znenia: Znenie[] }[]).map((r) => [r.id, r.znenia ?? []]),
      );
    },
    async paragraf(predpisId, paragraf) {
      const { data, error } = await (
        await db()
      )
        .from("zakony_paragrafy")
        .select(STLPCE)
        .eq("predpis_id", predpisId)
        .eq("paragraf", paragraf)
        .limit(1000);
      if (error) throw new Error(`zakony_paragrafy: ${error.message}`);
      return (data ?? []) as RiadokZakona[];
    },
    async prechodne({ predpisId, od, datum }) {
      const { data, error } = await (
        await db()
      )
        .from("zakony_paragrafy")
        .select(STLPCE)
        .eq("predpis_id", predpisId)
        .ilike("nadpis", "%rechodn%")
        .in("uroven", ["odsek", "paragraf"])
        .gte("platne_od", od)
        .lte("platne_od", datum)
        .or(`platne_do.is.null,platne_do.gte.${datum}`)
        .order("paragraf")
        .limit(300);
      if (error) throw new Error(`zakony_paragrafy: ${error.message}`);
      return (data ?? []) as RiadokZakona[];
    },
    async fulltext({ dotaz, krajina, datum, predpisId, limit }) {
      const { data, error } = await (
        await db()
      ).rpc("zakony_hladaj", {
        p_dotaz: dotaz,
        p_krajina: krajina,
        p_datum: datum,
        p_predpis: predpisId,
        p_limit: limit,
      });
      if (error) throw new Error(`zakony_hladaj: ${error.message}`);
      return (data ?? []) as RiadokZakona[];
    },
  };
}
