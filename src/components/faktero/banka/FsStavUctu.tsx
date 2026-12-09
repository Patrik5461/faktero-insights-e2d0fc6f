import { useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { AlertTriangle, CheckCircle2, ExternalLink } from "lucide-react";
import { fsUctyFirmyFn } from "@/lib/faktero/fs-zoznamy.functions";
import { normalizujIban, ODKAZ_OZNAMENIE_UCTU } from "@/lib/faktero/fs-zoznamy";
import { popisVlastnika, type StavUctuVoFs } from "@/lib/faktero/vlastnik-uctu";
import { useT } from "@/lib/i18n/useT";
import { cn } from "@/lib/utils";

export type FsUcty = Awaited<ReturnType<typeof fsUctyFirmyFn>>;

/**
 * Stav účtov v zozname FS (ds_dph_iban). Kým zoznamy nie sú načítané alebo
 * dotaz zlyhá, vráti `null` — štítky sa vtedy neukazujú (radšej nič než
 * vymyslený stav).
 */
export function useFsUcty(companyId: string | null | undefined, ibany: (string | null | undefined)[]) {
  const dotaz = useServerFn(fsUctyFirmyFn);
  const kluc = useMemo(
    () =>
      [...new Set(ibany.map(normalizujIban).filter(Boolean) as string[])].sort().join(","),
    [ibany],
  );
  const [stav, setStav] = useState<FsUcty | null>(null);
  useEffect(() => {
    if (!companyId || !kluc) {
      setStav(null);
      return;
    }
    let zive = true;
    dotaz({ data: { company_id: companyId, ibany: kluc.split(",") } })
      .then((r) => zive && setStav(r))
      .catch(() => zive && setStav(null));
    return () => {
      zive = false;
    };
  }, [companyId, kluc, dotaz]);
  return stav;
}

/** Stav jedného IBAN-u z výsledku `useFsUcty`. */
export function stavIbanu(fs: FsUcty | null, iban: string | null | undefined): StavUctuVoFs | null {
  if (!fs?.nacitane) return null;
  const k = normalizujIban(iban);
  return k ? ((fs.ucty as Record<string, StavUctuVoFs>)[k] ?? null) : null;
}

/** Nezverejnený účet má zmysel vyčítať len slovenskému platiteľovi alebo pri SK IBAN-e. */
function ukazNezverejneny(fs: FsUcty, iban: string) {
  return fs.platitelSk || /^SK/i.test(iban.replace(/\s+/g, ""));
}

/** Malý štítok pri účte: zverejnený ✓ / pri inom subjekte ⚠ / nezverejnený. */
export function FsStitokUctu({ fs, iban }: { fs: FsUcty | null; iban: string }) {
  const { t } = useT();
  const s = stavIbanu(fs, iban);
  if (!fs || !s) return null;
  const zaklad = "ml-2 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs";
  if (s.stav === "firma")
    return (
      <span
        data-fs-stav="firma"
        title={t("Účet je v zozname Finančnej správy zverejnený pri tejto firme.")}
        className={cn(zaklad, "bg-primary/10 text-primary-hover")}
      >
        <CheckCircle2 className="h-3 w-3" /> {t("zverejnený vo FS")}
      </span>
    );
  if (s.stav === "iny")
    return (
      <span
        data-fs-stav="iny"
        title={t("Tento účet je vo Finančnej správe zverejnený pri inom subjekte ({kto}). Skontrolujte, či je číslo správne.", {
          kto: popisVlastnika(s),
        })}
        className={cn(zaklad, "bg-warning/15 font-medium text-warning")}
      >
        <AlertTriangle className="h-3 w-3" /> {t("vo FS pri inom subjekte")}
      </span>
    );
  if (!ukazNezverejneny(fs, iban)) return null;
  return (
    <span
      data-fs-stav="nezverejneny"
      title={t("Účet nie je v zozname účtov platiteľov DPH na Finančnej správe.")}
      className={cn(
        zaklad,
        fs.platitelSk ? "bg-warning/10 text-warning" : "bg-secondary text-muted-foreground",
      )}
    >
      {t("nezverejnený vo FS")}
    </span>
  );
}

/**
 * Výrazné varovanie pod IBAN-om (formulár účtu, výber účtu na faktúre).
 * Pri cudzom účte výzva na kontrolu, pri nezverejnenom účte slovenského
 * platiteľa poučenie o ručení.
 */
export function FsVarovanieUctu({
  fs,
  iban,
  className = "",
}: {
  fs: FsUcty | null;
  iban: string | null | undefined;
  className?: string;
}) {
  const { t } = useT();
  const s = stavIbanu(fs, iban);
  if (!fs || !s || s.stav === "firma") return null;
  if (s.stav === "iny")
    return (
      <div
        role="alert"
        data-fs-varovanie="iny"
        className={cn(
          "flex gap-2 rounded-md border border-warning/50 bg-warning/10 p-3 text-sm text-foreground",
          className,
        )}
      >
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
        <div className="min-w-0 break-words">
          <p className="font-medium">
            {t("Tento účet je vo Finančnej správe zverejnený pri inom subjekte ({kto}). Skontrolujte, či je číslo správne.", {
              kto: popisVlastnika(s),
            })}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {t("Ak ide o vašu registráciu k DPH na Slovensku, doplňte IČ DPH (SK…) v údajoch firmy — potom sa účet spáruje s vami.")}
          </p>
        </div>
      </div>
    );
  if (!fs.platitelSk) return null;
  return (
    <div
      data-fs-varovanie="nezverejneny"
      className={cn("rounded-md border border-border bg-secondary/40 p-3 text-xs", className)}
    >
      <p className="break-words">
        {t(
          "Platby na účet, ktorý nie je v zozname Finančnej správy, sú pre vašich odberateľov riziko — ručia za vašu DPH (§ 69 ods. 14 zákona o DPH). Oznámte ho Finančnej správe tlačivom „Oznámenie o čísle bankového účtu“ cez osobnú internetovú zónu na portáli FS.",
        )}
      </p>
      <a
        href={ODKAZ_OZNAMENIE_UCTU}
        target="_blank"
        rel="noreferrer noopener"
        className="mt-1.5 inline-flex items-center gap-1 font-medium text-primary hover:underline"
      >
        {t("Zoznam účtov platiteľov DPH (FS)")} <ExternalLink className="h-3.5 w-3.5" />
      </a>
    </div>
  );
}

/** Text do `potvrd()` pred uložením / nastavením cudzieho účtu; `null` = netreba sa pýtať. */
export function otazkaFsUctu(
  fs: FsUcty | null,
  iban: string | null | undefined,
  t: (s: string, p?: Record<string, string | number>) => string,
): string | null {
  const s = stavIbanu(fs, iban);
  if (!s || s.stav !== "iny") return null;
  return t(
    "Účet je vo Finančnej správe zverejnený pri inom subjekte ({kto}). Naozaj ho chcete použiť pre túto firmu?",
    { kto: popisVlastnika(s) },
  );
}
