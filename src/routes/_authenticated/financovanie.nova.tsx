import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { useT } from "@/lib/i18n/useT";
import { preloz } from "@/lib/i18n/jazyk";
import { PageHeader, PageBody } from "@/components/faktero/AppShell";
import { getActiveCompanyId } from "@/lib/faktero/active-company";
import { FormularZmluvy, type ZmluvaNaUpravu } from "@/components/faktero/FormularZmluvy";
import { NahratieZmluvy, type PrecitanyDokument } from "@/components/faktero/NahratieZmluvy";
import { useServerFn } from "@tanstack/react-start";
import { prepojDokladSoZmluvouFn } from "@/lib/faktero/financovanie.functions";

export const Route = createFileRoute("/_authenticated/financovanie/nova")({
  // Z menu: leasing pri Vozovom parku, úver pri Banke — predvolený druh formulára.
  // `doklad` = id dokladu z Ostatných dokladov, z ktorého sa zmluva prečíta (Vytvoriť úver).
  validateSearch: (s: Record<string, unknown>): { druh?: "leasing" | "uver" | "kontokorent"; doklad?: string } => ({
    ...(s.druh === "leasing" || s.druh === "uver" || s.druh === "kontokorent" ? { druh: s.druh } : {}),
    ...(typeof s.doklad === "string" && /^[0-9a-f-]{36}$/i.test(s.doklad) ? { doklad: s.doklad } : {}),
  }),
  head: ({ match }) => ({
    meta: [{ title: preloz(match.context.jazyk ?? "sk", "Nová zmluva o financovaní — Faktero") }],
  }),
  component: Stranka,
});

function Stranka() {
  const { t } = useT();
  const navigate = useNavigate();
  const cid = getActiveCompanyId();
  const [precitane, setPrecitane] = useState<PrecitanyDokument | null>(null);
  const { druh, doklad } = Route.useSearch();
  const prepoj = useServerFn(prepojDokladSoZmluvouFn);

  return (
    <>
      <PageHeader
        title={t("Nová zmluva o financovaní")}
        description={t("Leasing, úver alebo kontokorent. Nahrajte zmluvu, alebo zapíšte údaje ručne.")}
      />
      <PageBody>
        {cid ? (
          <>
            <NahratieZmluvy companyId={cid} onPrecitane={setPrecitane} zDokladu={doklad} />
            <FormularZmluvy
              /*
               * Kľúč prinúti formulár vzniknúť odznova. Polia sa napĺňajú pri
               * vzniku, takže bez neho by prečítané údaje do už zobrazeného
               * formulára nedopadli.
               */
              key={precitane?.document_path ?? "prazdny"}
              companyId={cid}
              zmluva={
                precitane ? ({ ...precitane.predvyplnene } as unknown as ZmluvaNaUpravu) : undefined
              }
              predvolenyDruh={druh}
              zoZmluvy={
                precitane
                  ? {
                      document_path: precitane.document_path,
                      splatky: precitane.splatky,
                      vyhrady: precitane.vyhrady,
                    }
                  : null
              }
              onUlozene={async (id, splatok) => {
                // Zmluva z Ostatných dokladov: doklad sa s ňou prepojí a označí ako spracovaný.
                if (doklad) {
                  try {
                    await prepoj({ data: { company_id: cid, document_id: doklad, contract_id: id } });
                  } catch {
                    toast.warning(t("Zmluva je uložená, ale doklad sa s ňou nepodarilo prepojiť."));
                  }
                }
                toast.success(
                  splatok > 0
                    ? t("Zmluva uložená, kalendár má {n} splátok.", { n: splatok })
                    : t("Zmluva uložená."),
                );
                navigate({ to: "/financovanie/$id", params: { id } });
              }}
            />
          </>
        ) : (
          <p className="text-sm text-muted-foreground">{t("Vyberte firmu.")}</p>
        )}
      </PageBody>
    </>
  );
}
