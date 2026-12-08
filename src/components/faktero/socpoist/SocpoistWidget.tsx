import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { ArrowUpRight, Landmark } from "lucide-react";
import { useT } from "@/lib/i18n/useT";
import { lokalJazyka } from "@/lib/i18n/jazyk";
import { mnozne } from "@/lib/faktero/mnozne";
import { formatujMenu } from "@/lib/faktero/mena";
import { stavSpFn } from "@/lib/faktero/socialna-poistovna.functions";
import { StavOdznak } from "@/components/faktero/web/Stav";
import { cn } from "@/lib/utils";
import { popisStavuTokenu, tonStavuTokenu } from "./stav-tokenu";

type Stav = Awaited<ReturnType<typeof stavSpFn>>;

/**
 * Prehľad: karta Sociálnej poisťovne — nedoplatok/preplatok zo saldokonta
 * (odhad), chyby na podaných dokumentoch a stav tokenu. Firma bez pripojenia,
 * bez oprávnenia alebo mimo Slovenska nevidí nič.
 */
export function SocpoistWidget({ companyId }: { companyId: string }) {
  const { t, jazyk } = useT();
  const loc = lokalJazyka(jazyk);
  const nacitaj = useServerFn(stavSpFn);
  const [s, setS] = useState<Stav | null | undefined>();
  useEffect(() => {
    nacitaj({ data: { company_id: companyId } })
      .then(setS)
      .catch(() => setS(null));
  }, [companyId, nacitaj]);
  const p = s?.pripojenie;
  if (!s || !p || !p.token_koniec) return null;

  const saldo = p.saldo == null ? null : Number(p.saldo);
  const nedoplatok = saldo != null && saldo > 0.009;
  const preplatok = saldo != null && saldo < -0.009;
  const chyby = p.chyby_pocet ?? 0;
  const aktualizovane = p.sync_at ?? p.saldo_at;
  const tokenProblem = s.token.stav !== "ok";

  return (
    <div className="mb-6">
      <Link
        // Trasa /socialna-poistovna vzniká súbežne — typ cesty sa doplní s ňou.
        to={"/socialna-poistovna" as any}
        className="group flex flex-wrap items-center justify-between gap-x-4 gap-y-3 rounded-xl border border-border bg-card p-4 shadow-sm transition-colors hover:bg-accent/60"
      >
        <div className="flex min-w-[15rem] flex-1 items-center gap-4">
          <div className="grid h-11 w-11 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
            <Landmark className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-sm font-semibold">
              {t("Sociálna poisťovňa")}
              {tokenProblem ? (
                <StavOdznak ton={tonStavuTokenu(s.token.stav)} maly>
                  {t(
                    popisStavuTokenu(s.token.stav, s.token.dni).text,
                    popisStavuTokenu(s.token.stav, s.token.dni).params,
                  )}
                </StavOdznak>
              ) : null}
            </div>
            <div className="text-xs text-muted-foreground">
              {chyby > 0 ? (
                <span className="font-medium text-destructive">
                  {t(
                    mnozne(chyby, [
                      "{n} dokument s chybou",
                      "{n} dokumenty s chybou",
                      "{n} dokumentov s chybou",
                    ]),
                    { n: chyby },
                  )}
                </span>
              ) : (
                t("Bez chýb na podaných dokumentoch")
              )}
              {aktualizovane
                ? ` · ${t("aktualizované {kedy}", {
                    kedy: new Date(aktualizovane).toLocaleString(loc, {
                      day: "numeric",
                      month: "numeric",
                      hour: "2-digit",
                      minute: "2-digit",
                    }),
                  })}`
                : ""}
            </div>
          </div>
        </div>
        <div className="ml-auto flex shrink-0 items-center gap-3">
          <div className="text-right">
            <div
              className={cn(
                "suma text-2xl font-bold",
                nedoplatok && "text-destructive",
                preplatok && "text-[var(--stav-uspech-text)]",
              )}
            >
              {saldo == null ? "—" : formatujMenu(Math.abs(saldo), "EUR", loc)}
            </div>
            <div className="text-[12px] text-muted-foreground">
              {saldo == null
                ? t("saldokonto zatiaľ nestiahnuté")
                : nedoplatok
                  ? t("nedoplatok · odhad zo saldokonta")
                  : preplatok
                    ? t("preplatok · odhad zo saldokonta")
                    : t("vyrovnané · odhad zo saldokonta")}
            </div>
          </div>
          <ArrowUpRight className="h-4 w-4 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-primary" />
        </div>
      </Link>
    </div>
  );
}
