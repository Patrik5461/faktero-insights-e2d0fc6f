/**
 * Overenie bločku vo Finančnej správe — štítok v detaile, ikonka v zozname.
 *
 * Výsledky sú v `expense_fs_overenie` (číta sa cez RLS), stav sa počíta
 * naživo z aktuálnych údajov bločku (`stavOverenia`) — opravený bloček sa
 * zazelená bez ďalšieho dotazu na FS. Overenie nič v doklade nemení.
 */
import { useCallback, useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { RefreshCw, ShieldAlert, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useT } from "@/lib/i18n/useT";
import { StavOdznak } from "@/components/faktero/web/Stav";
import { datumNaDoklade } from "@/lib/faktero/faktura-jazyk";
import { formatujCislo } from "@/lib/faktero/mena";
import {
  NAZOV_POLA,
  stavOverenia,
  uidZQr,
  type BlocekNaOverenie,
  type Rozdiel,
  type VysledokOverenia,
} from "@/lib/faktero/overenie-fs";
import { overitBlocekVoFsFn } from "@/lib/faktero/overenie-fs.functions";

const STLPCE = "expense_id,uid,stav,overene_at,rozdiel,fs,dovod";

/**
 * Výsledky overenia pre bločky v zozname — po dávkach id, ticho (zoznam
 * funguje aj bez nich, napríklad kým nie je nasadená migrácia).
 */
export function useOverenieFsZoznamu(ids: string[]) {
  const [mapa, setMapa] = useState<Map<string, VysledokOverenia>>(new Map());
  const kluc = ids.join(",");
  useEffect(() => {
    let zruseny = false;
    if (!ids.length) {
      setMapa(new Map());
      return;
    }
    void (async () => {
      const kusy: string[][] = [];
      for (let i = 0; i < ids.length; i += 150) kusy.push(ids.slice(i, i + 150));
      const out = new Map<string, VysledokOverenia>();
      try {
        for (let i = 0; i < kusy.length; i += 6) {
          const odpovede = await Promise.all(
            kusy.slice(i, i + 6).map((k) =>
              (supabase as any).from("expense_fs_overenie").select(STLPCE).in("expense_id", k),
            ),
          );
          for (const o of odpovede) {
            if (o.error) return;
            for (const r of o.data ?? []) out.set(r.expense_id, r as VysledokOverenia);
          }
        }
        if (!zruseny) setMapa(out);
      } catch {
        /* overenie je nadstavba — bez neho sa zoznam ukáže aj tak */
      }
    })();
    return () => {
      zruseny = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kluc]);
  return mapa;
}

/** Malá ikonka v riadku zoznamu: zelený štít = overené, žltý = nesedí. Neoverené nič. */
export function OverenieFsIkona({
  blocek,
  vysledok,
}: {
  blocek: BlocekNaOverenie;
  vysledok: VysledokOverenia | undefined;
}) {
  const { t, jazyk } = useT();
  const { stav, rozdiely } = stavOverenia(blocek, vysledok);
  if (stav === "overene")
    return (
      <ShieldCheck
        className="h-3.5 w-3.5 shrink-0 text-[var(--stav-uspech-bod)]"
        aria-label={t("Overené vo FS")}
      >
        <title>
          {t("Overené vo FS {datum}", { datum: datumNaDoklade(vysledok?.overene_at, jazyk) })}
        </title>
      </ShieldCheck>
    );
  if (stav === "nesedi" || stav === "nenajdene")
    return (
      <ShieldAlert
        className="h-3.5 w-3.5 shrink-0 text-[var(--stav-pozor-bod)]"
        aria-label={t("Nesedí s FS")}
      >
        <title>{`${t("Nesedí s FS")}: ${textRozdielu(rozdiely, stav, t, jazyk)}`}</title>
      </ShieldAlert>
    );
  return null;
}

function hodnota(r: Rozdiel, v: string | number | null, jazyk: string) {
  if (v == null || v === "") return "—";
  if (r.pole === "suma" || r.pole === "dph") return formatujCislo(v);
  if (r.pole === "datum") return datumNaDoklade(v, jazyk);
  return String(v);
}

function textRozdielu(
  rozdiely: Rozdiel[],
  stav: string,
  t: (s: string, p?: Record<string, string | number>) => string,
  jazyk: string,
): string {
  if (stav === "nenajdene") return t("Finančná správa bloček pod týmto identifikátorom nenašla");
  return rozdiely
    .map((r) =>
      t("{pole}: na bločku {doklad}, vo FS {fs}", {
        pole: t(NAZOV_POLA[r.pole]),
        doklad: hodnota(r, r.doklad, jazyk),
        fs: hodnota(r, r.fs, jazyk),
      }),
    )
    .join(" · ");
}

/** Štítok v detaile bločku (bežný aj kompaktný) s tlačidlom „Overiť znova“. */
export function OverenieFsStitok({
  blocek,
  companyId,
}: {
  blocek: BlocekNaOverenie & { id: string };
  companyId: string;
}) {
  const { t, jazyk } = useT();
  const overit = useServerFn(overitBlocekVoFsFn);
  const [vysledok, setVysledok] = useState<VysledokOverenia | null>(null);
  const [overujem, setOverujem] = useState(false);
  const uid = uidZQr(blocek.qr_raw);

  const nacitaj = useCallback(async () => {
    const { data, error } = await (supabase as any)
      .from("expense_fs_overenie")
      .select(STLPCE)
      .eq("expense_id", blocek.id)
      .maybeSingle();
    if (!error) setVysledok((data as VysledokOverenia) ?? null);
  }, [blocek.id]);

  useEffect(() => {
    if (uid) void nacitaj();
  }, [uid, nacitaj]);

  if (!uid)
    return (
      <div className="flex flex-wrap items-center gap-2 text-xs" data-overenie-fs="bez_uid">
        <StavOdznak ton="neutralny" maly title={t("Bloček nemá identifikátor eKasa (UID), FS ho overiť nevie")}>
          {t("Bez overenia")}
        </StavOdznak>
      </div>
    );

  const { stav, rozdiely } = stavOverenia(blocek, vysledok);

  async function overZnova() {
    setOverujem(true);
    try {
      const r = await overit({ data: { company_id: companyId, id: blocek.id } });
      if (!r.ok) {
        toast.warning(
          r.dovod === "limit"
            ? t("Finančná správa práve obmedzila overovanie. Skúste to o pár minút.")
            : t("Bloček nemá identifikátor eKasa (UID), FS ho overiť nevie"),
        );
        return;
      }
      await nacitaj();
      if (r.vysledok?.stav === "chyba")
        toast.error(t("Overenie vo FS zlyhalo: {dovod}", { dovod: String(r.vysledok.dovod ?? "") }));
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setOverujem(false);
    }
  }

  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2 text-xs" data-overenie-fs={stav}>
      {stav === "overene" ? (
        <StavOdznak ton="uspech" ikona={<ShieldCheck />} title={t("Údaje bločku sedia s Finančnou správou")}>
          {t("Overené vo FS {datum}", { datum: datumNaDoklade(vysledok?.overene_at, jazyk) })}
        </StavOdznak>
      ) : stav === "nesedi" || stav === "nenajdene" ? (
        <>
          <StavOdznak ton="pozor" ikona={<ShieldAlert />}>
            {t("Nesedí s FS")}
          </StavOdznak>
          <span className="min-w-0 text-muted-foreground">
            {textRozdielu(rozdiely, stav, t, jazyk)}
            {vysledok?.overene_at
              ? ` (${t("overené {datum}", { datum: datumNaDoklade(vysledok.overene_at, jazyk) })})`
              : null}
          </span>
        </>
      ) : (
        <StavOdznak
          ton="neutralny"
          maly
          title={vysledok?.stav === "chyba" && vysledok.dovod ? String(vysledok.dovod) : undefined}
        >
          {vysledok?.stav === "chyba" ? t("Overenie vo FS zlyhalo") : t("Čaká na overenie vo FS")}
        </StavOdznak>
      )}
      <button
        type="button"
        onClick={() => void overZnova()}
        disabled={overujem}
        className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2 py-0.5 font-medium hover:bg-secondary disabled:opacity-60"
      >
        <RefreshCw className={overujem ? "h-3 w-3 animate-spin" : "h-3 w-3"} />
        {stav === "neoverene" && !vysledok ? t("Overiť vo FS") : t("Overiť znova")}
      </button>
    </div>
  );
}
