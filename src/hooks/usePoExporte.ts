import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { getActiveCompanyId } from "@/lib/faktero/active-company";
import { poDavkach } from "@/lib/faktero/po-davkach";
import {
  klucLokalne,
  nacitajLokalne,
  orNeexportovanych,
  ostavaVZozname,
  zamknutyVyber,
  noveExportovane,
  oznacSkontrolovane,
  pridajExportovane,
  skrySkontrolovane,
  suhrnPoExporte,
  type DruhPoExporte,
  type PolozkaPoExporte,
} from "@/lib/faktero/po-exporte";

/*
  Stav „po exporte“ sa pamätá na serveri (tabuľka `exporty_na_kontrolu`,
  RLS: len vlastné riadky v členskej firme) — účtovníčka kontrolu dokončí aj
  na inom počítači. Kým migrácia nie je aplikovaná (alebo by server zlyhal),
  ide to do localStorage tohto prehliadača, aby zoznam fungoval aj tak.
*/
const TABULKA = "exporty_na_kontrolu";
const tab = () => (supabase as any).from(TABULKA);

/** Tabuľka dokladov agendy — z nej sa po exporte zisťuje, čo sa naozaj označilo. */
const TABULKA_DOKLADOV: Record<DruhPoExporte, string> = {
  vystavena: "invoices",
  prijata: "purchase_invoices",
  doklad: "expense_documents",
};

/** Udalosť medzi zoznamom a detailom v tej istej karte (detail označí doklad). */
const UDALOST = "faktero:po-exporte";

async function userId(): Promise<string | null> {
  // Id z relácie v pamäti — zápis aj tak stráži RLS.
  const { data } = await supabase.auth.getSession();
  return data.session?.user?.id ?? null;
}

function citajLokalne(uid: string, cid: string, druh: DruhPoExporte) {
  try {
    return nacitajLokalne(localStorage.getItem(klucLokalne(uid, cid, druh)));
  } catch {
    return [];
  }
}
function zapisLokalne(uid: string, cid: string, druh: DruhPoExporte, stav: PolozkaPoExporte[]) {
  try {
    const k = klucLokalne(uid, cid, druh);
    if (stav.length) localStorage.setItem(k, JSON.stringify(stav));
    else localStorage.removeItem(k);
  } catch {
    /* súkromné okno / zablokované úložisko — stav ostane len do obnovenia */
  }
}

/**
 * Otvorenie detailu = doklad je skontrolovaný (volá detail dokladu). Ticho —
 * keď doklad medzi práve exportovanými nie je, nezmení sa nič.
 */
export async function oznacOtvorenyPoExporte(druh: DruhPoExporte, id: string) {
  const cid = getActiveCompanyId();
  const uid = await userId();
  if (!cid || !uid || !id) return;
  const lokalne = citajLokalne(uid, cid, druh);
  if (lokalne.some((p) => p.id === id && !p.skontrolovane))
    zapisLokalne(uid, cid, druh, oznacSkontrolovane(lokalne, id));
  try {
    await tab()
      .update({ skontrolovane_at: new Date().toISOString() })
      .eq("druh", druh)
      .eq("doklad_id", id)
      .is("skontrolovane_at", null);
  } catch {
    /* bez tabuľky stačí lokálny zápis */
  }
  try {
    window.dispatchEvent(new CustomEvent(UDALOST, { detail: { druh, id } }));
  } catch {
    /* SSR */
  }
}

/**
 * Práve exportované doklady zoznamu: kto ostáva v zozname, súhrn, fajka,
 * skrytie skontrolovaných a zápis po exporte.
 */
export function usePoExporte(druh: DruhPoExporte) {
  const cid = getActiveCompanyId();
  const [stav, setStavReact] = useState<PolozkaPoExporte[]>([]);
  /* Najnovší stav aj pre funkcie, ktoré sa zavolajú hneď po zápise (načítanie
     zoznamu po exporte) — `stav` z vykreslenia by bol ešte starý. */
  const stavRef = useRef<PolozkaPoExporte[]>([]);
  const setStav = useCallback((s: PolozkaPoExporte[] | ((x: PolozkaPoExporte[]) => PolozkaPoExporte[])) => {
    const novy = typeof s === "function" ? s(stavRef.current) : s;
    stavRef.current = novy;
    setStavReact(novy);
  }, []);
  /** `true` = tabuľka na serveri funguje; `false` = len tento prehliadač. */
  const [server, setServer] = useState(true);
  const [nacitane, setNacitane] = useState(false);

  const nacitaj = useCallback(async () => {
    if (!cid) return;
    const uid = await userId();
    if (!uid) return;
    const { data, error } = await tab()
      .select("doklad_id, exportovane_at, skontrolovane_at")
      .eq("company_id", cid)
      .eq("druh", druh)
      .order("exportovane_at")
      .limit(5000);
    if (error) {
      setServer(false);
      setStav(citajLokalne(uid, cid, druh));
    } else {
      setServer(true);
      setStav(
        (data ?? []).map((r: any) => ({
          id: r.doklad_id as string,
          kedy: r.exportovane_at as string,
          skontrolovane: !!r.skontrolovane_at,
        })),
      );
    }
    setNacitane(true);
  }, [cid, druh, setStav]);

  useEffect(() => {
    void nacitaj();
  }, [nacitaj]);

  /*
    Export spustený inde (Účtovné exporty, iná karta, most do Pohody) zapíše
    doklady na kontrolu na serveri — zoznam si ich dotiahne sám pri návrate
    do okna a každú minútu, bez obnovenia stránky (Timotea 15. 12. 2026).
  */
  useEffect(() => {
    const obnov = () => {
      if (document.visibilityState === "visible") void nacitaj();
    };
    window.addEventListener("focus", obnov);
    document.addEventListener("visibilitychange", obnov);
    const t = window.setInterval(obnov, 60_000);
    return () => {
      window.removeEventListener("focus", obnov);
      document.removeEventListener("visibilitychange", obnov);
      window.clearInterval(t);
    };
  }, [nacitaj]);

  // Detail v tej istej karte označil doklad — zoznam sa po návrate obnoví sám,
  // toto je pre bočný náhľad a okno, kde zoznam ostáva namontovaný.
  useEffect(() => {
    const f = (e: Event) => {
      const d = (e as CustomEvent).detail;
      if (d?.druh === druh) setStav((s) => oznacSkontrolovane(s, d.id));
    };
    window.addEventListener(UDALOST, f);
    return () => window.removeEventListener(UDALOST, f);
  }, [druh, setStav]);

  /** Zapíše zmenu — na server, inak do prehliadača. */
  async function uloz(
    novy: PolozkaPoExporte[],
    serverovo: () => Promise<{ error: any } | undefined>,
  ) {
    setStav(novy);
    const uid = await userId();
    if (!cid || !uid) return;
    if (server) {
      const r = await serverovo().catch((e) => ({ error: e }));
      if (!r?.error) return;
      setServer(false);
    }
    zapisLokalne(uid, cid, druh, novy);
  }

  /**
   * Po exporte: z odoslaných id zistí, ktoré sa naozaj označili ako odovzdané
   * (`exported_at` sa zmenil oproti `predtym`), a zapamätá si ich.
   */
  async function zaznamenaj(
    odoslane: readonly string[],
    predtym: ReadonlyMap<string, string | null | undefined>,
  ) {
    if (!cid || !odoslane.length) return;
    let poExporte: { id: string; exported_at: string | null; export_job_id?: string | null }[] = [];
    try {
      const davky = await poDavkach(odoslane, async (kus) => {
        const { data, error } = await (supabase as any)
          .from(TABULKA_DOKLADOV[druh])
          .select("id, exported_at, export_job_id")
          .eq("company_id", cid)
          .in("id", kus);
        if (error) throw new Error(error.message);
        return (data ?? []) as typeof poExporte;
      });
      poExporte = davky.flat();
    } catch {
      return;
    }
    const nove = noveExportovane(odoslane, predtym, poExporte);
    if (!nove.length) return;
    const uid = await userId();
    const jobPodlaId = new Map(poExporte.map((r) => [r.id, r.export_job_id ?? null]));
    await uloz(pridajExportovane(stavRef.current, nove), async () => {
      const riadky = nove.map((n) => ({
        user_id: uid,
        company_id: cid,
        druh,
        doklad_id: n.id,
        exportovane_at: n.kedy,
        export_job_id: jobPodlaId.get(n.id) ?? null,
        skontrolovane_at: null,
      }));
      for (const kus of poKusoch(riadky, 500)) {
        const { error } = await tab().upsert(kus, { onConflict: "user_id,druh,doklad_id" });
        if (error) return { error };
      }
      return { error: null };
    });
  }

  async function oznac(id: string, skontrolovane = true) {
    await uloz(oznacSkontrolovane(stavRef.current, id, skontrolovane), async () =>
      tab()
        .update({ skontrolovane_at: skontrolovane ? new Date().toISOString() : null })
        .eq("company_id", cid)
        .eq("druh", druh)
        .eq("doklad_id", id),
    );
  }

  async function skryt() {
    await uloz(skrySkontrolovane(stavRef.current), async () =>
      tab()
        .delete()
        .eq("company_id", cid)
        .eq("druh", druh)
        .not("skontrolovane_at", "is", null),
    );
  }

  const podlaId = useMemo(() => new Map(stav.map((p) => [p.id, p])), [stav]);
  const suhrn = useMemo(() => suhrnPoExporte(stav), [stav]);

  return {
    stav,
    /** Najnovší stav aj tesne po zápise (pre dotaz zoznamu hneď po exporte). */
    aktualne: () => stavRef.current,
    nacitane,
    /** Len v tomto prehliadači (tabuľka na serveri nie je). */
    lenLokalne: !server,
    suhrn,
    polozka: (id: string) => podlaId.get(id),
    /** Práve exportovaný a odovzdaný — výber na ďalší export je vypnutý. */
    /**
     * Práve exportované sa dajú znova označiť a exportovať — Timotea 15. 12.
     * 2026: „musím ich vedieť znovu označiť, ak potrebujem“. Zámok výberu je
     * zrušený; `jePraveExportovany` ostáva na balenie celého zoznamu bez výberu.
     */
    zamknuty: (_r: { id: string; exported_at?: string | null }) => false,
    jePraveExportovany: (r: { id: string; exported_at?: string | null }) => zamknutyVyber(r, stav),
    /** Riadok ostáva v zozname pri danom filtri exportu („nie“ = Neexportované). */
    ostava: (r: { id: string; exported_at?: string | null }, filterExportu: string) =>
      ostavaVZozname(r, stav, filterExportu),
    /** `.or()` pre filter Neexportované — aj práve exportované; `null` = bez nich. */
    orNeexportovanych: () => orNeexportovanych(stavRef.current),
    /** Mení sa, keď pribudne alebo ubudne práve exportovaný doklad — patrí do kľúča načítania zoznamu. */
    podpis: stav.length ? `${stav.length}:${stav[stav.length - 1]?.id ?? ""}` : "0",
    zaznamenaj,
    oznac,
    skryt,
    obnov: nacitaj,
  };
}

export type PoExporte = ReturnType<typeof usePoExporte>;

function poKusoch<T>(pole: T[], n: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < pole.length; i += n) out.push(pole.slice(i, i + n));
  return out;
}
