import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { BadgeCheck, CircleSlash, HelpCircle, Loader2, RefreshCw } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useT } from "@/lib/i18n/useT";
import { lokalJazyka } from "@/lib/i18n/jazyk";
import { cn } from "@/lib/utils";
import {
  jeNeplatnePeppolId,
  odznakOdberatela,
  peppolIdNaOverenie,
  type EfakturaStav,
  type Odznak,
} from "@/lib/faktero/efaktura/efaktura-odberatela";
import { overEfakturuOdberatelaFn } from "@/lib/faktero/efaktura/efaktura-odberatela.functions";

/** Údaje z karty odberateľa, ktoré odznak potrebuje (stĺpce môžu chýbať). */
export type EfakturaOdberatelaUdaje = {
  id?: string;
  typ?: string | null;
  dic?: string | null;
  ic_dph?: string | null;
  country?: string | null;
  peppol_id?: string | null;
  efaktura_stav?: string | null;
  efaktura_poskytovatel?: string | null;
  efaktura_overene_at?: string | null;
};

const TEXT: Record<Exclude<Odznak, null>, string> = {
  ano: "eFaktúra ✓",
  nie: "bez eFaktúry",
  neoverene: "neoverené",
};

/** Popis do bublinky: poskytovateľ a dátum overenia. */
export function popisOdznaku(
  c: EfakturaOdberatelaUdaje,
  t: (s: string, p?: Record<string, string | number>) => string,
  lokal: string,
): string {
  const o = odznakOdberatela(c as any);
  const casti: string[] = [];
  if (o === "ano") casti.push(t("Odberateľ prijíma eFaktúru cez sieť Peppol."));
  if (o === "nie") casti.push(t("Odberateľ nie je v sieti Peppol — eFaktúra sa mu nedoručí."));
  if (o === "neoverene") {
    casti.push(
      c.efaktura_stav === "chyba"
        ? t("Peppol ID na karte nemá platný tvar (napr. 0245:2020123456).")
        : t("Zatiaľ sa nepodarilo overiť, či odberateľ prijíma eFaktúru."),
    );
  }
  if (c.efaktura_poskytovatel) casti.push(t("Poskytovateľ: {p}", { p: c.efaktura_poskytovatel }));
  if (c.efaktura_overene_at) {
    casti.push(
      t("Overené {d}", { d: new Date(c.efaktura_overene_at).toLocaleDateString(lokal) }),
    );
  }
  return casti.join(" · ");
}

/** Malý odznak eFaktúry — adresár, výber odberateľa, detail faktúry. */
export function EfakturaOdznak({
  odberatel,
  className,
}: {
  odberatel: EfakturaOdberatelaUdaje | null | undefined;
  className?: string;
}) {
  const { t, jazyk } = useT();
  if (!odberatel) return null;
  const o = odznakOdberatela(odberatel as any);
  if (!o) return null;
  const Ikona = o === "ano" ? BadgeCheck : o === "nie" ? CircleSlash : HelpCircle;
  const popis = popisOdznaku(odberatel, t, lokalJazyka(jazyk));
  return (
    <span
      data-efaktura-odznak={o}
      title={popis}
      aria-label={popis}
      className={cn(
        "inline-flex max-w-full items-center gap-1 whitespace-nowrap rounded-sm px-1.5 py-0.5 text-xs font-medium",
        o === "ano" && "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
        o === "nie" && "bg-muted text-muted-foreground",
        o === "neoverene" && "bg-amber-500/10 text-amber-800 dark:text-amber-300",
        className,
      )}
    >
      <Ikona className="h-3 w-3 shrink-0" aria-hidden="true" />
      {t(TEXT[o])}
    </span>
  );
}

/**
 * Stav eFaktúry odberateľa z jeho karty. Pred migráciou (stĺpce chýbajú)
 * alebo bez odberateľa vráti `null` — nič sa neukáže.
 */
export function useEfakturaOdberatela(customerId: string | null | undefined) {
  const [udaje, setUdaje] = useState<EfakturaOdberatelaUdaje | null>(null);
  const [nonce, setNonce] = useState(0);
  useEffect(() => {
    setUdaje(null);
    if (!customerId) return;
    let zive = true;
    (supabase as any)
      // aj-zmazane: odznak k odberateľovi dokladu, aj keď je karta zmazaná
      .from("customers")
      .select(
        "id, typ, dic, ic_dph, country, peppol_id, efaktura_stav, efaktura_poskytovatel, efaktura_overene_at",
      )
      .eq("id", customerId)
      .maybeSingle()
      .then(({ data, error }: { data: EfakturaOdberatelaUdaje | null; error: unknown }) => {
        if (zive) setUdaje(error ? null : (data ?? null));
      });
    return () => {
      zive = false;
    };
  }, [customerId, nonce]);
  return { udaje, obnov: () => setNonce((n) => n + 1) };
}

/**
 * Časť karty odberateľa: Peppol ID, poskytovateľ, overené dňa, Overiť a
 * ručné Peppol ID. `maStlpce` = migrácia je aplikovaná (inak sa nič nezobrazí,
 * lebo by sa ručné ID nemalo kam uložiť).
 */
export function EfakturaKartaOdberatela({
  companyId,
  odberatel,
  maStlpce,
  onZmena,
  className,
}: {
  companyId: string | null;
  odberatel: EfakturaOdberatelaUdaje;
  maStlpce: boolean;
  onZmena: (zmena: Partial<EfakturaOdberatelaUdaje>) => void;
  className?: string;
}) {
  const { t, jazyk } = useT();
  const over = useServerFn(overEfakturuOdberatelaFn);
  const [bezi, setBezi] = useState(false);
  const [chyba, setChyba] = useState<string | null>(null);
  const pouzite = peppolIdNaOverenie({ ...odberatel, id: odberatel.id ?? "novy" });
  /*
    Peppol ID, ku ktorému patrí uložený výsledok. Keď sa vo formulári zmení
    DIČ / IČ DPH, starý výsledok sa neukazuje (po uložení sa overí znova).
  */
  const [idVysledku, setIdVysledku] = useState(pouzite);
  if (!maStlpce || (odberatel.typ ?? "firma") === "fyzicka") return null;

  const odvodene = peppolIdNaOverenie({ ...odberatel, id: odberatel.id ?? "novy", peppol_id: null });
  const neplatne = jeNeplatnePeppolId({ ...odberatel, id: odberatel.id ?? "novy" });
  const stav = (idVysledku === pouzite ? (odberatel.efaktura_stav ?? null) : null) as EfakturaStav | null;

  async function spusti() {
    if (!companyId) return;
    setBezi(true);
    setChyba(null);
    try {
      const r = await over({
        data: {
          company_id: companyId,
          customer_id: odberatel.id ?? null,
          dic: odberatel.dic ?? null,
          ic_dph: odberatel.ic_dph ?? null,
          country: odberatel.country ?? null,
          peppol_id: odberatel.peppol_id ?? null,
          typ: odberatel.typ ?? null,
        },
      });
      setIdVysledku(pouzite);
      onZmena({
        efaktura_stav: r.stav,
        efaktura_poskytovatel: r.poskytovatel,
        efaktura_overene_at: r.overene_at,
      });
    } catch (e) {
      setChyba((e as Error)?.message ?? String(e));
    } finally {
      setBezi(false);
    }
  }

  return (
    <div
      className={cn("min-w-0 space-y-2 rounded-lg border border-border bg-muted/20 p-3", className)}
      data-efaktura-karta
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-semibold">{t("eFaktúra (Peppol)")}</span>
        <EfakturaOdznak
          odberatel={
            stav
              ? odberatel
              : { ...odberatel, efaktura_stav: null, efaktura_poskytovatel: null, efaktura_overene_at: null }
          }
        />
        <button
          type="button"
          onClick={spusti}
          disabled={bezi || !companyId || (!pouzite && !neplatne)}
          className="ml-auto inline-flex items-center gap-1.5 rounded-md border border-border px-2 py-1 text-xs hover:bg-secondary disabled:opacity-60"
        >
          {bezi ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          {t("Overiť")}
        </button>
      </div>
      <dl className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-xs">
        <dt className="text-muted-foreground">{t("Peppol ID")}</dt>
        <dd className="min-w-0 break-all tabular-nums">
          {pouzite ?? (neplatne ? t("neplatné") : "—")}
          {odberatel.peppol_id && String(odberatel.peppol_id).trim() ? (
            <span className="ml-1 text-muted-foreground">({t("zadané ručne")})</span>
          ) : null}
        </dd>
        {stav && odberatel.efaktura_poskytovatel ? (
          <>
            <dt className="text-muted-foreground">{t("Poskytovateľ")}</dt>
            <dd className="min-w-0 break-words">{odberatel.efaktura_poskytovatel}</dd>
          </>
        ) : null}
        {stav && odberatel.efaktura_overene_at ? (
          <>
            <dt className="text-muted-foreground">{t("Overené dňa")}</dt>
            <dd>{new Date(odberatel.efaktura_overene_at).toLocaleDateString(lokalJazyka(jazyk))}</dd>
          </>
        ) : null}
      </dl>
      <label className="block">
        <span className="text-xs font-medium">{t("Vlastné Peppol ID (nepovinné)")}</span>
        <input
          value={odberatel.peppol_id ?? ""}
          onChange={(e) =>
            onZmena({
              peppol_id: e.target.value || null,
              // Iná adresa — starý výsledok neplatí, overí sa znova.
              efaktura_stav: null,
              efaktura_poskytovatel: null,
              efaktura_overene_at: null,
            })
          }
          placeholder={odvodene ?? "0245:2020123456"}
          className="mt-1 w-full min-w-0 rounded-md border border-input bg-background px-3 py-1.5 text-sm"
        />
        <span className="mt-1 block text-xs text-muted-foreground">
          {t("Len keď odberateľ dostal Peppol ID, ktoré sa nedá odvodiť z DIČ. Inak nechajte prázdne.")}
        </span>
      </label>
      {stav === "nie" && (
        <p className="text-xs text-muted-foreground">
          {t("Odberateľ nie je v sieti Peppol — faktúru mu pošlite e-mailom.")}
        </p>
      )}
      {chyba && (
        <p role="alert" className="text-xs text-destructive">
          {chyba}
        </p>
      )}
    </div>
  );
}
