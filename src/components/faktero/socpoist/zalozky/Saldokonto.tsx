import { useMemo } from "react";
import { Info } from "lucide-react";
import { useT } from "@/lib/i18n/useT";
import { cn } from "@/lib/utils";
import { StavOdznak } from "@/components/faktero/web/Stav";
import { suhrnSalda, type PolozkaSalda } from "@/lib/faktero/socpoist/saldokonto";
import {
  casText,
  datumSp,
  karta,
  Prazdne,
  Sekcia,
  Tabulka,
  useSuma,
  zaznamy,
  type VlastnostiZalozky,
} from "./spolocne";

/** ŠS pre poistné = obdobie MMRRRR; ukážeme predchádzajúci mesiac (ten sa platí teraz). */
function ssMinulehoMesiaca(dnes = new Date()) {
  const d = new Date(dnes.getFullYear(), dnes.getMonth() - 1, 1);
  return `${String(d.getMonth() + 1).padStart(2, "0")}${d.getFullYear()}`;
}

export function Saldokonto({ data, stav }: VlastnostiZalozky) {
  const { t, jazyk } = useT();
  const suma = useSuma();
  const zaznam = zaznamy(data, "saldokonto")[0];
  const dnes = new Date().toISOString().slice(0, 10);
  const suhrn = useMemo(
    () => suhrnSalda(Array.isArray(zaznam?.data) ? zaznam!.data : [], dnes),
    [zaznam, dnes],
  );
  const vs = stav.pripojenie?.vs ?? null;

  if (!zaznam)
    return (
      <Prazdne text="Saldokonto sa ešte nestiahlo. Kliknite hore na Aktualizovať — Faktero ho prevezme zo Sociálnej poisťovne." />
    );

  const vyrovnane = suhrn.nedoplatok === 0 && suhrn.preplatok === 0;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className={cn(karta, "p-4")}>
          <div className="text-xs font-semibold text-muted-foreground">{t("Stav saldokonta")}</div>
          <div
            className={cn(
              "mt-1 text-2xl font-semibold tabular-nums",
              suhrn.nedoplatok > 0 ? "text-destructive" : "text-foreground",
            )}
          >
            {vyrovnane ? suma(0) : suma(suhrn.nedoplatok > 0 ? suhrn.nedoplatok : suhrn.preplatok)}
          </div>
          <div className="mt-1.5">
            {vyrovnane ? (
              <StavOdznak ton="uspech" maly>
                {t("Vyrovnané")}
              </StavOdznak>
            ) : suhrn.nedoplatok > 0 ? (
              <StavOdznak ton="chyba" maly>
                {t("Nedoplatok")}
              </StavOdznak>
            ) : (
              <StavOdznak ton="informacia" maly>
                {t("Preplatok")}
              </StavOdznak>
            )}
          </div>
        </div>
        <div className={cn(karta, "p-4")}>
          <div className="text-xs font-semibold text-muted-foreground">{t("Po splatnosti")}</div>
          <div
            className={cn(
              "mt-1 text-2xl font-semibold tabular-nums",
              suhrn.poSplatnosti > 0 ? "text-destructive" : "text-foreground",
            )}
          >
            {suma(suhrn.poSplatnosti)}
          </div>
          <div className="mt-1.5 text-xs text-muted-foreground">
            {t("Predpisy so splatnosťou pred dneškom, ktoré úhrady nepokryli.")}
          </div>
        </div>
        <div className={cn(karta, "p-4")}>
          <div className="text-xs font-semibold text-muted-foreground">{t("Platobné údaje")}</div>
          <dl className="mt-1.5 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-sm">
            <dt className="text-muted-foreground">{t("Variabilný symbol")}</dt>
            <dd className="min-w-0 break-all font-semibold tabular-nums">{vs ?? "—"}</dd>
            <dt className="text-muted-foreground">{t("Špecifický symbol")}</dt>
            <dd className="min-w-0 font-semibold tabular-nums">{t("obdobie MMRRRR")}</dd>
          </dl>
          <div className="mt-1.5 text-xs text-muted-foreground">
            {t("Napríklad za predchádzajúci mesiac ŠS {ss}.", { ss: ssMinulehoMesiaca() })}
          </div>
        </div>
      </div>

      <div className="flex items-start gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        <span className="min-w-0">
          {t(
            "Súhrn je odhad zo saldokonta Sociálnej poisťovne — SP nezverejňuje číselník typov položiek, preto úhrady rozpoznávame podľa názvu. Záväzný stav je v portáli SP.",
          )}{" "}
          {t("Stiahnuté {kedy}.", { kedy: casText(zaznam.stiahnute_at, jazyk) })}
        </span>
      </div>

      <Sekcia nadpis="Položky saldokonta">
        {suhrn.polozky.length === 0 ? (
          <Prazdne text="Saldokonto je prázdne — Sociálna poisťovňa neeviduje žiadne predpisy ani úhrady." />
        ) : (
          <Tabulka<PolozkaSalda>
            riadky={suhrn.polozky}
            kluc={(p, i) => `${i}:${p.doklad}`}
            stlpce={[
              {
                nazov: "Doklad",
                nadpis: true,
                bunka: (p) => <span className="tabular-nums">{p.doklad || "—"}</span>,
              },
              { nazov: "Typ", bunka: (p) => p.typ || "—" },
              { nazov: "Druh", bunka: (p) => p.druh || "—" },
              { nazov: "Obdobie", bunka: (p) => p.obdobie || "—" },
              { nazov: "Splatnosť", bunka: (p) => datumSp(p.splatnost, jazyk) },
              {
                nazov: "Má dať",
                cislo: true,
                bunka: (p) => (p.strana === 1 ? suma(p.suma) : ""),
              },
              {
                nazov: "Dal",
                cislo: true,
                bunka: (p) => (p.strana === -1 ? suma(p.suma) : ""),
              },
            ]}
          />
        )}
      </Sekcia>
    </div>
  );
}
