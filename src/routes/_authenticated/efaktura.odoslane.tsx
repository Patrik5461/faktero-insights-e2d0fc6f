import { preloz } from "@/lib/i18n/jazyk";
import { useT } from "@/lib/i18n/useT";
import { createFileRoute, Link } from "@tanstack/react-router";
import { cn } from "@/lib/utils";
import { Kopirovatelne } from "@/components/faktero/Kopirovat";
import { KlikatelnyRiadok } from "@/components/faktero/KlikatelnyRiadok";
import { useKlikNaRiadok, type CielDetailu } from "@/hooks/useKlikNaRiadok";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Download, RefreshCw, Eye, Send } from "lucide-react";
import { PageHeader, PageBody } from "@/components/faktero/AppShell";
import { TabulkaZoznamu } from "@/components/faktero/TabulkaZoznamu";
import { getActiveCompanyId } from "@/lib/faktero/active-company";
import {
  listEfakturaDocumentsFn,
  getEfakturaXmlUrlFn,
  generateEfakturaXmlFn,
  listEfakturaDeliveriesFn,
  obnovStavyOdoslanychFn,
} from "@/lib/faktero/efaktura/efaktura.functions";
import {
  deriveEfakturaUiStatus,
  EfakturaStatusBadge,
  kratkyCas,
  stavDorucenia,
  typDokladuEfaktury,
} from "@/components/faktero/EfakturaStatusBadge";
import { BunkaStavuEfaktury } from "@/components/faktero/EfakturaStavWeb";
import { stavEfaktury } from "@/lib/faktero/efaktura/stav-efaktury";
import type { DorucenieVZozname } from "@/lib/faktero/efaktura/efaktura.functions";
import { OdoslanieEfakturyOkno } from "@/components/faktero/OdoslanieEfakturyOkno";
import { useEfakturaTestovaciRezim } from "@/components/faktero/EfakturaTestovaciRezim";
import { DocumentListToolbar } from "@/components/faktero/DocumentListToolbar";
import { useListFilters, zoznamSearch } from "@/hooks/useListFilters";
import { useStrankovanie } from "@/hooks/useStrankovanie";
import { NacitavanieStav } from "@/components/faktero/web/StavyObsahu";
import { useVystupPovoleny } from "@/hooks/useVystupPovoleny";

export const Route = createFileRoute("/_authenticated/efaktura/odoslane")({
  head: ({ match }) => ({ meta: [{ title: preloz(match.context.jazyk, "Odoslané eFaktúry — Faktero") }] }),
  validateSearch: (s: Record<string, unknown>) => ({ ...zoznamSearch(s) }),
  component: SentPage,
});

function SentPage() {
  const { t } = useT();
  const klik = useKlikNaRiadok();
  // Riadok bez faktúry (vymazaná) nemá kam viesť — ostane bez kliku.
  const cielFaktury = (row: any): CielDetailu | null =>
    row.invoice_id ? { to: "/faktury/$id", params: { id: row.invoice_id } } : null;
  const chyb = (n: number) =>
    t(n === 1 ? "{n} chyba" : n > 1 && n < 5 ? "{n} chyby" : "{n} chýb", { n });
  const [companyId, setCompanyId] = useState<string | null>(null);
  const [openErrors, setOpenErrors] = useState<string | null>(null);
  useEffect(() => setCompanyId(getActiveCompanyId()), []);
  // Odoslanie eFaktúry po skončení predplatného vypnuté (stiahnutie XML áno).
  const vystup = useVystupPovoleny(companyId);

  const listFn = useServerFn(listEfakturaDocumentsFn);
  const getUrl = useServerFn(getEfakturaXmlUrlFn);
  const regen = useServerFn(generateEfakturaXmlFn);
  const listDorucenia = useServerFn(listEfakturaDeliveriesFn);
  const obnovFn = useServerFn(obnovStavyOdoslanychFn);
  const [obnovujem, setObnovujem] = useState(false);
  /* Stav u odberateľa (doručenie, prijatie, odmietnutie s dôvodom) hneď, nie až po webhooku. */
  async function obnovStavy() {
    if (!companyId) return;
    setObnovujem(true);
    try {
      await obnovFn({ data: { company_id: companyId } });
      await qd.refetch();
      toast.success(t("Stav eFaktúr je aktuálny."));
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setObnovujem(false);
    }
  }
  const efakturaTest = useEfakturaTestovaciRezim();
  const lf = useListFilters({ pageSizeKey: "efaktura-odoslane" });
  const { od: obdobieOd, do: obdobieDo } = lf.rozsah("obdobie");

  const q = useQuery({
    queryKey: ["efaktura-documents", companyId],
    queryFn: () => listFn({ data: { companyId: companyId! } }),
    enabled: !!companyId,
  });

  /*
    Doručenia zvlášť od dokladov: vygenerované XML ešte neznamená odoslané a
    odoslané neznamená doručené. Kým sa zobrazoval len stav XML, nebolo z tejto
    stránky vidieť, či faktúra k odberateľovi vôbec dorazila.
  */
  const qd = useQuery({
    queryKey: ["efaktura-deliveries", companyId],
    queryFn: () => listDorucenia({ data: { companyId: companyId! } }),
    enabled: !!companyId,
  });
  // Všetky pokusy dokladu — stav určí `stavEfaktury` (posledný pokus, zlyhanie
  // hlásené ePoštákom, odpoveď odberateľa), rovnako ako v zozname faktúr a v appke.
  const poDokladoch = new Map<string, DorucenieVZozname[]>();
  for (const d of qd.data ?? []) {
    poDokladoch.set(d.document_id, [...(poDokladoch.get(d.document_id) ?? []), d]);
  }
  const stavDokladu = (docId: string) => stavEfaktury(poDokladoch.get(docId));

  /* Odoslanie ide cez to isté okno ako z detailu faktúry — PDF a prílohy. */
  const [okno, setOkno] = useState<{ invoiceId: string; cislo: string } | null>(null);
  function odosli(invoiceId: string, cislo: string) {
    if (!companyId || !vystup.over()) return;
    setOkno({ invoiceId, cislo });
  }
  function poOdoslani(r: { status: string }) {
    setOkno(null);
    toast.success(t("Odoslané — stav: {stav}.", { stav: t(stavDorucenia(r.status)).toLowerCase() }));
    q.refetch();
    qd.refetch();
  }

  async function handleDownload(invoiceId: string) {
    try {
      const r = await getUrl({ data: { companyId: companyId!, invoiceId } });
      window.open(r.signedUrl, "_blank", "noopener,noreferrer");
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  async function handleRevalidate(invoiceId: string) {
    try {
      const r = await regen({ data: { companyId: companyId!, invoiceId } });
      toast[r.valid ? "success" : "error"](
        r.valid
          ? t("XML znovu validované — bez chýb.")
          : t("Validácia zlyhala ({chyby}).", { chyby: chyb(r.validationErrors.length) }),
      );
      q.refetch();
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  function dorucenieBunka(row: any) {
    return <BunkaStavuEfaktury stav={stavDokladu(row.id)} />;
  }

  function validaciaBunka(row: any) {
    const errs = Array.isArray(row.validation_errors) ? row.validation_errors : [];
    return (
      <>
        {errs.length === 0 ? (
          <span className="fk-text-uspech text-xs font-semibold">OK</span>
        ) : (
          <button
            onClick={() => setOpenErrors(openErrors === row.id ? null : row.id)}
            className="fk-text-chyba text-xs font-semibold underline underline-offset-2"
          >
            {chyb(errs.length)}
          </button>
        )}
        {openErrors === row.id && (
          <ul className="fk-oznam fk-oznam-chyba mt-2 space-y-1 rounded-md p-2 text-xs">
            {errs.map((e: any, i: number) => (
              <li key={i}>
                <span className="font-mono">{e.code}</span> — {e.message}
              </li>
            ))}
          </ul>
        )}
      </>
    );
  }

  function akcieBunka(row: any, className = "") {
    const btn =
      "inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-input px-2 py-1 text-xs hover:bg-secondary disabled:opacity-50";
    return (
      <div className={`flex flex-wrap gap-1 ${className}`}>
        {row.invoice_id && (
          <Link to="/faktury/$id" params={{ id: row.invoice_id }} className={btn}>
            <Eye className="h-3.5 w-3.5" /> {t("Detail")}
          </Link>
        )}
        <button onClick={() => row.invoice_id && handleRevalidate(row.invoice_id)} className={btn}>
          <RefreshCw className="h-3.5 w-3.5" /> {t("Validovať")}
        </button>
        {/* Odoslanie je nevratné, tak je až za validáciou a pýta sa.
            Zlyhaná eFaktúra má tlačidlo zvýraznené — dá sa poslať znova. */}
        <button
          disabled={okno?.invoiceId === row.invoice_id || !vystup.povoleny}
          title={vystup.dovod}
          onClick={() =>
            row.invoice_id && odosli(row.invoice_id, row.document_number ?? row.invoice_id)
          }
          className={
            stavDokladu(row.id)?.stav === "zlyhala"
              ? `${btn} border-destructive/50 bg-destructive/10 font-medium text-destructive`
              : btn
          }
        >
          <Send className="h-3.5 w-3.5" />{" "}
          {stavDokladu(row.id)?.stav === "zlyhala" ? t("Odoslať znova") : t("Odoslať")}
        </button>
        <button
          onClick={() => row.invoice_id && handleDownload(row.invoice_id)}
          className="inline-flex items-center gap-1 whitespace-nowrap rounded-md bg-primary px-2 py-1 text-xs font-semibold text-primary-foreground hover:bg-primary-hover"
        >
          <Download className="h-3.5 w-3.5" /> XML
        </button>
      </div>
    );
  }

  const cislo = (row: any) => row.document_number ?? row.invoices?.invoice_number ?? "—";

  // Hľadanie a obdobie (dátum vystavenia) len prechádzajú načítané doklady.
  const hladane = lf.q.trim().toLowerCase();
  const zobrazene = ((q.data ?? []) as any[]).filter((row) => {
    const den = row.issue_date ? String(row.issue_date).slice(0, 10) : "";
    if (obdobieOd && (!den || den < obdobieOd)) return false;
    if (obdobieDo && (!den || den > obdobieDo)) return false;
    if (!hladane) return true;
    return [row.document_number, row.invoices?.invoice_number, row.invoices?.customer_name]
      .filter(Boolean)
      .some((v) => String(v).toLowerCase().includes(hladane));
  });
  const nicNevyhovuje = !!q.data && q.data.length > 0 && zobrazene.length === 0;
  // Kreslí sa len jedna strana (15/50/200/Všetky).
  const strankovanie = useStrankovanie(zobrazene, lf);

  return (
    <>
      <PageHeader
        title={t("Odoslané eFaktúry")}
        description={t("XML dokumenty vygenerované z vašich faktúr.")}
        action={
          <button
            type="button"
            onClick={() => void obnovStavy()}
            disabled={obnovujem || !companyId}
            title={t("Zistí u ePoštáka doručenie a odpoveď odberateľov (prijatie, odmietnutie s dôvodom).")}
            className="inline-flex h-9 items-center gap-1.5 rounded-md border border-input bg-background px-3 text-sm hover:bg-secondary disabled:opacity-50"
          >
            <RefreshCw className={cn("h-4 w-4", obnovujem && "animate-spin")} aria-hidden="true" />{" "}
            {obnovujem ? t("Zisťujem…") : t("Zistiť stav u odberateľov")}
          </button>
        }
      />
      <PageBody>
        <DocumentListToolbar
          lf={lf}
          searchPlaceholder="Hľadať číslo, odberateľa…"
          filters={[{ key: "obdobie", label: "Obdobie", type: "dateRange" }]}
        />
        {/* Mobil: karty namiesto širokej tabuľky. */}
        <div className="space-y-3 md:hidden">
          {q.isLoading && (
            <NacitavanieStav className="rounded-xl border border-border bg-card" />
          )}
          {q.data && q.data.length === 0 && (
            <div className="rounded-xl border border-border bg-card p-6 text-center text-sm text-muted-foreground">
              {t("Zatiaľ žiadne vygenerované eFaktúry.")}
            </div>
          )}
          {nicNevyhovuje && (
            <div className="rounded-xl border border-border bg-card p-6 text-center text-sm text-muted-foreground">
              {t("Nič nevyhovuje filtru.")}
            </div>
          )}
          {strankovanie.viditelne.map((row: any) => {
            const karta = klik(cielFaktury(row), { klavesnica: false });
            return (
            <div
              key={row.id}
              {...karta}
              className={cn("rounded-xl border border-border bg-card p-4", karta.className)}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="cislo-dokladu">{cislo(row)}</div>
                  <div className="truncate text-sm text-muted-foreground">
                    {row.invoices?.customer_name ?? "—"}
                  </div>
                </div>
                <span className="shrink-0 text-xs text-muted-foreground">
                  {t(typDokladuEfaktury(row.invoices?.type))}
                </span>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
                <EfakturaStatusBadge status={deriveEfakturaUiStatus(row)} />
                <div>{validaciaBunka(row)}</div>
                {dorucenieBunka(row)}
              </div>
              <div className="mt-2 text-xs text-muted-foreground">
                {t("Vytvorené {cas}", { cas: kratkyCas(row.created_at) })}
              </div>
              {akcieBunka(row, "mt-3")}
            </div>
            );
          })}
        </div>

        <TabulkaZoznamu className="hidden md:block">
          <table className="w-full text-sm">
            <thead className="bg-muted/40 text-left text-xs font-semibold text-muted-foreground [&_th]:whitespace-nowrap">
              <tr>
                <th className="p-3">{t("Faktúra")}</th>
                <th className="p-3">{t("Odberateľ")}</th>
                <th className="p-3">{t("Typ")}</th>
                <th className="p-3">{t("Stav XML")}</th>
                <th className="p-3">{t("Validácia")}</th>
                <th className="p-3">{t("Doručenie")}</th>
                <th className="p-3">{t("Vytvorené")}</th>
                <th data-stlpec-akcie className="p-3 text-right">{t("Akcie")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {q.isLoading && (
                <tr>
                  <td colSpan={8} className="p-6 text-center text-muted-foreground">
                    {t("Načítavam…")}
                  </td>
                </tr>
              )}
              {q.data && q.data.length === 0 && (
                <tr>
                  <td colSpan={8} className="p-6 text-center text-muted-foreground">
                    {t("Zatiaľ žiadne vygenerované eFaktúry.")}
                  </td>
                </tr>
              )}
              {nicNevyhovuje && (
                <tr>
                  <td colSpan={8} className="p-6 text-center text-muted-foreground">
                    {t("Nič nevyhovuje filtru.")}
                  </td>
                </tr>
              )}
              {strankovanie.viditelne.map((row: any) => (
                <KlikatelnyRiadok key={row.id} ciel={cielFaktury(row)} className="align-top">
                  <td className="cislo-dokladu whitespace-nowrap p-3">
                    <Kopirovatelne hodnota={cislo(row)} popis={t("Faktúra")} />
                  </td>
                  <td className="p-3">
                    <Kopirovatelne hodnota={row.invoices?.customer_name} popis={t("Odberateľ")}>
                      <span
                        className="block max-w-[220px] truncate"
                        title={row.invoices?.customer_name ?? undefined}
                      >
                        {row.invoices?.customer_name ?? "—"}
                      </span>
                    </Kopirovatelne>
                  </td>
                  <td className="whitespace-nowrap p-3 text-xs text-muted-foreground">
                    {t(typDokladuEfaktury(row.invoices?.type))}
                  </td>
                  <td className="whitespace-nowrap p-3">
                    <EfakturaStatusBadge status={deriveEfakturaUiStatus(row)} />
                  </td>
                  <td className="p-3">{validaciaBunka(row)}</td>
                  <td className="p-3">{dorucenieBunka(row)}</td>
                  <td className="whitespace-nowrap p-3 text-xs text-muted-foreground tabular-nums">
                    {kratkyCas(row.created_at)}
                  </td>
                  <td className="p-3">
                    {/* Tlačidlá sa zalomia do dvoch riadkov, aby stĺpec neutiekol za okraj. */}
                    {akcieBunka(row, "ml-auto max-w-[190px] justify-end")}
                  </td>
                </KlikatelnyRiadok>
              ))}
            </tbody>
          </table>
        </TabulkaZoznamu>
        {strankovanie.stranky()}
      </PageBody>
      {okno && companyId && (
        <OdoslanieEfakturyOkno
          companyId={companyId}
          invoiceId={okno.invoiceId}
          cislo={okno.cislo}
          test={efakturaTest}
          onClose={() => setOkno(null)}
          onOdoslane={poOdoslani}
        />
      )}
    </>
  );
}
