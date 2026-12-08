import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { AlertTriangle, CheckCircle2, ExternalLink, Landmark } from "lucide-react";
import { fsFirmaFn } from "@/lib/faktero/fs-zoznamy.functions";
import { ibanNaCitanie, ODKAZ_OZNAMENIE_UCTU } from "@/lib/faktero/fs-zoznamy";
import { datumSk } from "@/lib/faktero/platitel-dph";
import { textIndexu } from "@/components/faktero/FsZoznamy";
import { useT } from "@/lib/i18n/useT";
import { cn } from "@/lib/utils";

type Stav = Awaited<ReturnType<typeof fsFirmaFn>>;

/**
 * Karta „Finančná správa“ na Prehľade: sú účty firmy zverejnené v zozname
 * § 52 ods. 16 DP (inak za ňu odberatelia ručia), index daňovej spoľahlivosti,
 * zoznam dlžníkov. Len slovenská firma a len keď sú zoznamy načítané —
 * inak sa karta neukáže.
 */
export function FsKartaFirmy({ companyId, className = "" }: { companyId: string | null; className?: string }) {
  const { t, jazyk } = useT();
  const nacitaj = useServerFn(fsFirmaFn);
  const [stav, setStav] = useState<Stav | null>(null);

  useEffect(() => {
    if (!companyId) return;
    let zrusene = false;
    nacitaj({ data: { company_id: companyId } })
      .then((r) => !zrusene && setStav(r))
      .catch(() => !zrusene && setStav(null));
    return () => {
      zrusene = true;
    };
  }, [companyId, nacitaj]);

  if (!stav || !stav.nacitane) return null;
  const nezverejnene = stav.ucty.filter((u) => !u.zverejneny);
  const dlh = stav.dlznik?.reduce((s, d) => s + Number(d.suma ?? 0), 0) ?? 0;
  const zlyIndex = stav.index === "menej" || stav.index === "nespolahlivy";
  const eur = (n: number) =>
    new Intl.NumberFormat(jazyk === "de" ? "de-DE" : jazyk === "cs" ? "cs-CZ" : "sk-SK", {
      style: "currency",
      currency: "EUR",
    }).format(n);

  const Riadok = ({ ok, popis, hodnota }: { ok: boolean; popis: string; hodnota: string }) => (
    <li className="flex min-w-0 flex-wrap items-start gap-x-3 gap-y-0.5 px-4 py-2 text-sm">
      {ok ? (
        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
      ) : (
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
      )}
      <span className="min-w-0 flex-1 text-muted-foreground">{popis}</span>
      <span className={cn("min-w-0 break-words font-medium", !ok && "text-warning")}>{hodnota}</span>
    </li>
  );

  return (
    <section
      className={`rounded-xl border border-border bg-card ${className}`}
      data-fs-karta-firmy=""
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-2.5">
        <h2 className="flex items-center gap-2 text-sm font-semibold">
          <Landmark className="h-4 w-4 text-primary" /> {t("Finančná správa")}
        </h2>
        {stav.zoznamK && (
          <span className="text-xs text-muted-foreground">
            {t("Zoznamy FS k {d}", { d: datumSk(stav.zoznamK) })}
          </span>
        )}
      </div>
      <ul className="divide-y divide-border">
        {stav.platitel &&
          (stav.ucty.length ? (
            stav.ucty.map((u) => (
              <Riadok
                key={u.iban}
                ok={u.zverejneny}
                popis={t("Účet {iban}", { iban: ibanNaCitanie(u.iban) })}
                hodnota={u.zverejneny ? t("zverejnený") : t("nezverejnený")}
              />
            ))
          ) : (
            <Riadok ok={false} popis={t("Bankové účty firmy")} hodnota={t("žiadny vo Fakteri")} />
          ))}
        <Riadok
          ok={!zlyIndex}
          popis={t("Index daňovej spoľahlivosti")}
          hodnota={textIndexu(stav.index, t)}
        />
        <Riadok
          ok={!stav.dlznik}
          popis={t("Zoznam daňových dlžníkov")}
          hodnota={stav.dlznik ? t("áno, {suma}", { suma: eur(dlh) }) : t("nie je v ňom")}
        />
        {stav.zrusenie && (
          <Riadok
            ok={false}
            popis={t("Dôvody na zrušenie registrácie DPH")}
            hodnota={
              stav.zrusenie.zverejnene
                ? t("zverejnené {d}", { d: datumSk(stav.zrusenie.zverejnene) })
                : t("áno")
            }
          />
        )}
      </ul>
      {nezverejnene.length > 0 && (
        <div className="border-t border-border px-4 py-3 text-xs">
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
      )}
    </section>
  );
}
