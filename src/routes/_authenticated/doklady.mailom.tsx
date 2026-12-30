import { preloz } from "@/lib/i18n/jazyk";
import { useT } from "@/lib/i18n/useT";
import { createFileRoute, Link } from "@tanstack/react-router";
import { PageHeader, PageBody } from "@/components/faktero/AppShell";
import { PrijemMailom } from "@/components/faktero/PrijemMailom";
import { HeslaKPdf } from "@/components/faktero/HeslaKPdf";
import { Forward, ScanLine, FileCheck2 } from "lucide-react";

/**
 * Doklady e-mailom.
 *
 * Adresa a denník žili len ako zabalený panel na Prijatých faktúrach, ktorý
 * bol predvolene zavretý — kto o funkcii nevedel, nemal ju ako nájsť. Preto
 * vlastná stránka a položka v menu; panel na Prijatých faktúrach ostáva, aby
 * bola adresa poruke aj pri práci s dokladmi.
 */
export const Route = createFileRoute("/_authenticated/doklady/mailom")({
  head: ({ match }) => ({ meta: [{ title: preloz(match.context.jazyk, "Doklady e-mailom — Faktero") }] }),
  component: Stranka,
});

const KROKY = [
  {
    icon: Forward,
    nadpis: "Prepošlete mail",
    text: "Faktúru od dodávateľa prepošlete na svoju adresu nižšie. V jednom maile spracujeme až 30 príloh, takže ich pokojne pošlite viac naraz.",
  },
  {
    icon: ScanLine,
    nadpis: "Doklad sa prečíta",
    text: "Z PDF v prílohe sa vytiahne dodávateľ, IČO, IČ DPH, IBAN, číslo faktúry, variabilný symbol, dátumy a sumy.",
  },
  {
    icon: FileCheck2,
    nadpis: "Vy ho potvrdíte",
    text: "Doklad čaká v Nespracovaných dokladoch. Určíte druh, skontrolujete, zaúčtujete a vytvoríte — nič sa nezaeviduje samo.",
  },
];

function Stranka() {
  const { t } = useT();
  return (
    <>
      <PageHeader
        title={t("Doklady e-mailom")}
        description={t("Vlastná adresa, na ktorú prepošlete faktúru od dodávateľa — a ona sa sama zaeviduje.")}
      />
      <PageBody>
        <div className="mb-4 grid gap-3 sm:grid-cols-3">
          {KROKY.map((k, i) => {
            const Icon = k.icon;
            return (
              <div key={k.nadpis} className="rounded-xl border border-border bg-card p-4">
                <div className="flex items-center gap-2">
                  <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary-hover">
                    <Icon className="h-4 w-4" />
                  </span>
                  <div className="text-sm font-semibold">
                    {i + 1}. {t(k.nadpis)}
                  </div>
                </div>
                <p className="mt-2 text-sm text-muted-foreground">{t(k.text)}</p>
              </div>
            );
          })}
        </div>

        <PrijemMailom predvoleneOtvorene />

        <HeslaKPdf />

        <div className="rounded-xl border border-border bg-card p-5 text-sm">
          <h2 className="text-base font-semibold">{t("Dobré vedieť")}</h2>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-muted-foreground">
            <li>
              {t("Adresa je")} <strong>{t("pre každú firmu iná")}</strong>
              {t(". Keď máte firiem viac, prepnite sa hore v lište a vezmite si tú správnu.")}
            </li>
            <li>
              {t("Berie sa")} <strong>{t("PDF alebo fotka")}</strong>{" "}
              {t("v prílohe. Mail bez prílohy sa v denníku označí ako „bez prílohy“ a nič sa nezaloží.")}
            </li>
            <li>
              {t("Viac príloh v jednom maile znamená")} <strong>{t("viac dokladov")}</strong>{" "}
              {t("— každá sa spracuje zvlášť.")}
            </li>
            <li>
              {t("Z jedného e-mailu spracujeme")} <strong>{t("až 30 príloh")}</strong>
              {t(", takže pokojne pošlite aj celý mesiac faktúr naraz. Jedna príloha môže mať najviac")}{" "}
              <strong>20 MB</strong>
              {t(", spolu najviac 22 MB na e-mail. Čo sa nezmestí, nespracuje sa — napíšeme to v denníku nižšie a odosielateľovi pošleme e-mail, čo má poslať znova (pri spoločnej adrese pre všetky firmy len do nepriradených dokladov, bez e-mailu).")}
            </li>
            <li>
              {t("Doklady čakajú v")}{" "}
              <Link to="/nespracovane" className="text-primary underline underline-offset-2">
                {t("Nespracovaných dokladoch")}
              </Link>
              {t(". AI navrhne druh — faktúra, zálohová, dobropis, bloček, alebo exekúcia, predpis poistného, list z úradu či zmluva (tie pôjdu do")}{" "}
              <Link to="/ostatne-doklady" className="text-primary underline underline-offset-2">
                {t("Iných dokladov")}
              </Link>
              {t(") — a vy ho potvrdíte alebo zmeníte.")}
            </li>
            <li>
              {t("Keď by sa adresa dostala tam, kam nemá, dá sa nižšie")}{" "}
              <strong>{t("vypnúť")}</strong> {t("alebo")} <strong>{t("vymeniť za novú")}</strong>{" "}
              {t("— stará prestane prijímať.")}
            </li>
            <li>
              {t("Nechce sa vám preposielať každý mail ručne?")}{" "}
              <strong>{t("Gmail to vie robiť sám")}</strong>{" "}
              {t("— potvrdenie, ktoré Google pošle na túto adresu, zachytíme a ukážeme vám ho tu ako žltý pruh. Postup je v")}{" "}
              <Link to="/pomoc/doklady" hash="gmail" className="text-primary underline underline-offset-2">
                {t("manuáli")}
              </Link>
              .
            </li>
          </ul>
          <p className="mt-3 text-muted-foreground">
            {t("Podrobne v")}{" "}
            <Link to="/pomoc/doklady" className="text-primary underline underline-offset-2">
              {t("manuáli k dokladom")}
            </Link>
            .
          </p>
        </div>
      </PageBody>
    </>
  );
}
