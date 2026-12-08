import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft } from "lucide-react";
import { PageHeader, PageBody } from "@/components/faktero/AppShell";
import { getActiveCompanyId } from "@/lib/faktero/active-company";
import { useT } from "@/lib/i18n/useT";
import { preloz } from "@/lib/i18n/jazyk";
import { listZamestnancov } from "@/lib/faktero/zamestnanci.functions";
import { TYPY_RL, type TypRl } from "@/lib/faktero/socpoist/rlfo";
import { CESTA_SP } from "@/lib/faktero/socpoist/upozornenia";
import { RlfoFormular } from "@/components/faktero/socpoist/odoslanie/RlfoFormular";
import { NacitavanieStav } from "@/components/faktero/web/StavyObsahu";
import { karta, tlacidloObrys, Vyber } from "@/components/faktero/socpoist/odoslanie/spolocne";

const TYPY = Object.keys(TYPY_RL) as TypRl[];

export const Route = createFileRoute("/_authenticated/socialna-poistovna/rlfo")({
  head: ({ match }) => ({
    meta: [{ title: preloz(match.context.jazyk ?? "sk", "Registračný list — Faktero") }],
  }),
  validateSearch: (s: Record<string, unknown>) => ({
    employee: typeof s.employee === "string" && s.employee ? s.employee : undefined,
    typ: TYPY.includes(s.typ as TypRl) ? (s.typ as TypRl) : undefined,
  }),
  component: Stranka,
});

function Stranka() {
  const { t } = useT();
  const { employee, typ = "PA" } = Route.useSearch();
  const nav = useNavigate();
  const cid = useMemo(() => getActiveCompanyId(), []);
  const zmenSearch = (s: { employee?: string; typ?: TypRl }) =>
    nav({ to: "/socialna-poistovna/rlfo", search: { employee, typ, ...s }, replace: true });

  return (
    <>
      <PageHeader
        title={t("Registračný list — {typ}", { typ: t(TYPY_RL[typ]) })}
        description={t(
          "Prihláška, odhláška, zmena, prerušenie alebo zrušenie prihlásenia zamestnanca v Sociálnej poisťovni.",
        )}
        action={
          <Link
            to={(employee ? "/zamestnanci/$id" : CESTA_SP) as any}
            params={employee ? ({ id: employee } as any) : undefined}
            className={tlacidloObrys}
          >
            <ArrowLeft className="h-4 w-4" />{" "}
            {employee ? t("Karta zamestnanca") : t("Sociálna poisťovňa")}
          </Link>
        }
      />
      <PageBody>
        {!cid ? null : employee ? (
          <RlfoFormular
            key={`${employee}-${typ}`}
            companyId={cid}
            employeeId={employee}
            typ={typ}
            zmenTyp={(k) => zmenSearch({ typ: k })}
          />
        ) : (
          <VyberZamestnanca companyId={cid} vyber={(id) => zmenSearch({ employee: id })} />
        )}
      </PageBody>
    </>
  );
}

function VyberZamestnanca({
  companyId,
  vyber,
}: {
  companyId: string;
  vyber: (id: string) => void;
}) {
  const { t } = useT();
  const nacitaj = useServerFn(listZamestnancov);
  const [zoznam, setZoznam] = useState<{ id: string; meno: string }[] | null>(null);
  const [chyba, setChyba] = useState<string | null>(null);
  useEffect(() => {
    nacitaj({ data: { company_id: companyId, stav: "vsetci" } })
      .then((r: any) =>
        setZoznam(
          (r.zamestnanci ?? []).map((z: any) => ({
            id: z.id,
            meno: `${z.last_name ?? ""} ${z.first_name ?? ""}`.trim(),
          })),
        ),
      )
      .catch((e) => setChyba((e as Error)?.message ?? "Zamestnancov sa nepodarilo načítať."));
  }, [nacitaj, companyId]);
  if (chyba) return <p className="text-sm text-destructive">{t(chyba)}</p>;
  if (!zoznam) return <NacitavanieStav />;
  return (
    <div className={`${karta} max-w-xl space-y-3`}>
      <p className="text-sm text-muted-foreground">
        {t(
          "Registračný list sa podáva za zamestnanca z karty — rodné číslo a údaje sa doplnia z nej.",
        )}
      </p>
      {zoznam.length ? (
        <Vyber
          nazov="Zamestnanec"
          hodnota=""
          zmen={(v) => v && vyber(v)}
          prazdna="— vyberte zamestnanca —"
          moznosti={zoznam.map((z) => ({ kod: z.id, nazov: z.meno, bezPrekladu: true }))}
        />
      ) : (
        <p className="text-sm">
          {t("Zatiaľ nemáte žiadneho zamestnanca.")}{" "}
          <Link to="/zamestnanci" className="font-semibold text-primary hover:underline">
            {t("Pridať zamestnanca")}
          </Link>
        </p>
      )}
    </div>
  );
}
