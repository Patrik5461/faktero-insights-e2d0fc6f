import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMemo } from "react";
import { ArrowLeft } from "lucide-react";
import { PageHeader, PageBody } from "@/components/faktero/AppShell";
import { getActiveCompanyId } from "@/lib/faktero/active-company";
import { useT } from "@/lib/i18n/useT";
import { preloz } from "@/lib/i18n/jazyk";
import { CESTA_SP } from "@/lib/faktero/socpoist/upozornenia";
import { VykazFormular } from "@/components/faktero/socpoist/odoslanie/VykazFormular";
import { tlacidloObrys } from "@/components/faktero/socpoist/odoslanie/spolocne";

/** Predvolene minulý mesiac — výkaz sa podáva za mesiac, ktorý sa práve vyplatil. */
function minulyMesiac(): string {
  const d = new Date();
  d.setDate(1);
  d.setMonth(d.getMonth() - 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export const Route = createFileRoute("/_authenticated/socialna-poistovna/vykaz")({
  head: ({ match }) => ({
    meta: [{ title: preloz(match.context.jazyk ?? "sk", "Výkaz poistného — Faktero") }],
  }),
  validateSearch: (s: Record<string, unknown>) => ({
    druh: s.druh === "VPP" ? ("VPP" as const) : s.druh === "MV" ? ("MV" as const) : undefined,
    obdobie:
      typeof s.obdobie === "string" && /^\d{4}-\d{2}$/.test(s.obdobie) ? s.obdobie : undefined,
  }),
  component: Stranka,
});

function Stranka() {
  const { t } = useT();
  const search = Route.useSearch();
  const druh = search.druh ?? "MV";
  const obdobie = search.obdobie ?? minulyMesiac();
  const nav = useNavigate();
  const cid = useMemo(() => getActiveCompanyId(), []);
  return (
    <>
      <PageHeader
        title={druh === "MV" ? t("Mesačný výkaz poistného") : t("Výkaz poistného (VPP)")}
        description={t(
          "Výkaz za {obdobie} vyplnený ručne — vymeriavacie základy z mzdového listu, poistné dopočíta Faktero.",
          { obdobie },
        )}
        action={
          <Link to={CESTA_SP as any} className={tlacidloObrys}>
            <ArrowLeft className="h-4 w-4" /> {t("Sociálna poisťovňa")}
          </Link>
        }
      />
      <PageBody>
        {cid ? (
          <VykazFormular
            key={`${druh}-${obdobie}`}
            companyId={cid}
            druh={druh}
            obdobie={obdobie}
            zmenParametre={(p) =>
              nav({
                to: "/socialna-poistovna/vykaz",
                search: { druh: p.druh ?? druh, obdobie: p.obdobie ?? obdobie },
                replace: true,
              })
            }
          />
        ) : null}
      </PageBody>
    </>
  );
}
