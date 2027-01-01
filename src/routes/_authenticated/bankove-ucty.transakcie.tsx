import { createFileRoute, Link } from "@tanstack/react-router";
import { poDavkach } from "@/lib/faktero/po-davkach";
import { useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { PageHeader, PageBody } from "@/components/faktero/AppShell";
import { getActiveCompanyId } from "@/lib/faktero/active-company";
import {
  listBankData,
  sumyTransakcii,
  syncBankTransactions,
} from "@/lib/faktero/tatrabanka.functions";
import type { SucetMeny } from "@/lib/faktero/bank-sumy";
import { toast } from "sonner";
import { potvrd } from "@/lib/potvrdenie";
import { useT } from "@/lib/i18n/useT";
import { preloz } from "@/lib/i18n/jazyk";
import { RefreshCw, Link2, Unlink } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { zrusParovanie } from "@/lib/faktero/parovanie.functions";
import { usePagedLogs } from "@/hooks/usePagedLogs";
import { EmptyState, ListFooter, LogsToolbar, SortSelect } from "@/components/faktero/ListControls";
import { useListFilters, zoznamSearch, type ListSearch } from "@/hooks/useListFilters";
import { TriedenaHlavicka } from "@/components/faktero/TriedenaHlavicka";
import { doplnMoznostiTriedenia, type StlpecTriedenia } from "@/components/faktero/DocumentListToolbar";
import type { MapaTriedenia } from "@/lib/faktero/triedenie-zoznamu";
import { Landmark } from "lucide-react";
import { formatovacMeny, formatujCislo } from "@/lib/faktero/mena";
import { Kopirovatelne, TlacidloKopirovat } from "@/components/faktero/Kopirovat";
import { datumNaDoklade } from "@/lib/faktero/faktura-jazyk";
import { DetailPohybu } from "@/components/faktero/DetailPohybu";
import { ResponsiveTable, MobileListCard } from "@/components/faktero/ResponsiveTable";
import { nazovVybavenia, stavPohybu } from "@/lib/faktero/pohyb-vybavenie";
import { triedaStavu, type TonStavu } from "@/components/faktero/web/Stav";
import { cn } from "@/lib/utils";
import { KlikatelnyRiadok } from "@/components/faktero/KlikatelnyRiadok";

/** Tón stavu pohybu (text ostáva z `stavPohybu`/`nazovVybavenia`); vybavené bez dokladu = informácia. */
const TON_POHYBU: Record<string, TonStavu> = {
  sparovany: "uspech",
  nesparovany: "neutralny",
};

export const Route = createFileRoute("/_authenticated/bankove-ucty/transakcie")({
  head: ({ match }) => ({
    meta: [{ title: preloz(match.context.jazyk ?? "sk", "Bankové transakcie — Faktero") }],
  }),
  validateSearch: (s: Record<string, unknown>): ListSearch & { account?: string } => ({
    ...zoznamSearch(s),
    account: typeof s.account === "string" ? s.account : undefined,
  }),
  component: TxPage,
});

/**
 * Stĺpce triediteľné hlavičkou (FAK-690). Pohyby sa stránkujú v databáze,
 * poradie teda ide do dotazu (`usePagedLogs` s `triedenie`). Pri protistrane a
 * VS sa v rámci rovnakej hodnoty dotriedi dátumom. Suma je so znamienkom —
 * zostupne sú navrchu najväčšie príjmy, na konci najväčšie výdavky. Popis
 * (voľný text banky), párovanie (stav poskladaný z viacerých stĺpcov) a účet
 * (id účtu, nie to, čo bunka ukazuje) netriedime.
 */
const TRIEDENIE_POHYBOV: MapaTriedenia = {
  booking_date: {},
  counterparty: { aj: ["booking_date"] },
  variable_symbol: { aj: ["booking_date"] },
  amount: {},
};
const STLPCE_TRIEDENIA_POHYBOV: StlpecTriedenia[] = [
  { column: "booking_date", label: "Dátum" },
  { column: "counterparty", label: "Protistrana" },
  { column: "variable_symbol", label: "VS" },
  { column: "amount", label: "Suma" },
];
const PREDVOLENE_ZORADENIE_POHYBOV = { column: "booking_date", ascending: false };

const NAZVY_BANK: Record<string, string> = {
  tatrabanka: "Tatra banky",
  fio: "Fio banky",
  wise: "Wise",
  revolut: "Revolutu",
  wallester: "Wallesteru",
  email: "e-mailových notifikácií",
  import: "nahratých výpisov",
};

/** Podnadpis podľa toho, čo je naozaj pripojené — nie natvrdo Tatra banka. */
function popisZdroja(
  providers: string[] | null,
  t: (s: string, p?: Record<string, string | number>) => string = (s, p) =>
    p ? s.split("{banky}").join(String(p.banky)) : s,
): string {
  if (providers === null) return t("Pohyby z pripojených bankových účtov.");
  if (providers.length === 0) return t("Zatiaľ nie je pripojená žiadna banka.");
  const mena = [...new Set(providers)].map((p) => (NAZVY_BANK[p] ? t(NAZVY_BANK[p]) : p));
  return t("Pohyby z {banky}.", { banky: mena.join(", ") });
}

function fmtMoney(n: number, c = "EUR") {
  return formatovacMeny(c, "sk-SK")(n);
}

/** Popis obdobia nad súčtom — bez neho nie je jasné, za čo to číslo je. */
function obdobiePopis(
  od: string,
  do_: string,
  t: (s: string, p?: Record<string, string | number>) => string,
): string {
  const d = (s: string) => s.split("-").reverse().join(". ");
  if (od && do_) return `${d(od)} – ${d(do_)}`;
  if (od) return t("od {datum}", { datum: d(od) });
  if (do_) return t("do {datum}", { datum: d(do_) });
  return t("Celé obdobie");
}

function TxPage() {
  const { t } = useT();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const fetchData = useServerFn(listBankData);
  const sync = useServerFn(syncBankTransactions);
  const nacitajSumy = useServerFn(sumyTransakcii);
  const zrus = useServerFn(zrusParovanie);
  // Z adresy sa tu berie len zoradenie (`?sort=`); filtre a strana ostávajú v stave stránky.
  const lf = useListFilters({
    pageSizeKey: "bank_transactions",
    defaultSort: PREDVOLENE_ZORADENIE_POHYBOV,
  });
  const [accounts, setAccounts] = useState<any[]>([]);
  /** Účty sa načítali úspešne — až potom má zmysel nápoveda „najprv pripojte účet“. */
  const [uctyNacitane, setUctyNacitane] = useState(false);
  const [providers, setProviders] = useState<string[] | null>(null);
  const [selected, setSelected] = useState<string | undefined>(search.account);
  const [busy, setBusy] = useState(false);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [smer, setSmer] = useState<"" | "prijate" | "odoslane">("");
  /** Filter na pohyby vybavené bez dokladu (transakčná daň, „Pohyb nemá doklad“). */
  const [vybavenie, setVybavenie] = useState<"" | "bez_dokladu" | "transakcna_dan">("");
  /** Otvorený detail pohybu. */
  const [detail, setDetail] = useState<string | null>(null);

  /*
   * Smer platby sa nedá vybrať rovnosťou — banka ho ukladá znamienkom sumy.
   * Bez tohto filtra v databáze by sa filtrovalo len v rámci zobrazenej strany
   * a súčty by nesedeli s tým, čo je v tabuľke.
   */
  const compare = useMemo(
    () =>
      smer === "prijate"
        ? ([{ column: "amount", op: "gt", value: 0 }] as const)
        : smer === "odoslane"
          ? ([{ column: "amount", op: "lt", value: 0 }] as const)
          : undefined,
    [smer],
  );

  const {
    rows: txs,
    kreslene: kresleneTxs,
    kreslenie,
    total,
    loading,
    page,
    setPage,
    pageSize,
    setPageSize,
    search: q,
    setSearch: setQ,
    reload,
  } = usePagedLogs({
    resource: "bank_transactions",
    // `iban` tu nikdy nebol — hľadanie kvôli nemu končilo chybou 400 a
    // nenašlo nič. Referencia pohybu je to, čo sa naozaj dá hľadať.
    searchColumns: ["counterparty", "variable_symbol", "description", "transaction_reference"],
    // „120,50“ v hľadaní nájde aj platby s touto sumou (príjem aj výdaj).
    amountColumn: "amount",
    filters: { bank_account_id: selected ?? null, vybavenie: vybavenie || null },
    compare: compare as any,
    dateColumn: "booking_date",
    dateFrom: dateFrom || null,
    dateTo: dateTo || null,
    orderBy: lf.sort ?? PREDVOLENE_ZORADENIE_POHYBOV,
    triedenie: TRIEDENIE_POHYBOV,
    pageSizeKey: "bank_transactions",
  });

  useEffect(() => {
    const cid = getActiveCompanyId();
    if (!cid) return;
    // Žiadny účet sa nepredvolí. Firma ich má v jednom pripojení aj osem
    // (TB sprístupňuje aj účty v iných bankách) a predvolený prvý účet
    // vyzeral, akoby polovica platieb chýbala.
    fetchData({ data: { company_id: cid } }).then((d) => {
      setAccounts(d.accounts);
      setUctyNacitane(true);
      setProviders(d.connections.map((c: { provider: string }) => c.provider));
    });
  }, []);

  /*
   * Súčty za obdobie. Rátajú sa na serveri z celého výberu, nie zo zobrazenej
   * strany — a bez ohľadu na zvolený smer, aby bolo vidieť obe strany naraz.
   */
  const [sumy, setSumy] = useState<SucetMeny[]>([]);
  useEffect(() => {
    const cid = getActiveCompanyId();
    if (!cid) return;
    let zrusene = false;
    nacitajSumy({
      data: {
        company_id: cid,
        account_id: selected ?? null,
        date_from: dateFrom || null,
        date_to: dateTo || null,
        hladat: q || null,
        vybavenie: vybavenie || null,
      },
    })
      .then((r) => {
        if (!zrusene) setSumy(r.sumy);
      })
      .catch(() => {
        if (!zrusene) setSumy([]);
      });
    return () => {
      zrusene = true;
    };
  }, [selected, dateFrom, dateTo, q, vybavenie, total]);

  /* K spárovaným pohybom dotiahneme číslo faktúry — samotné id nikomu nič nepovie. */
  const [faktury, setFaktury] = useState<Record<string, string>>({});
  useEffect(() => {
    const ids = txs.map((t: any) => t.matched_invoice_id).filter(Boolean);
    if (ids.length === 0) return setFaktury({});
    // Po dávkach — pri „Všetky“ na stranu by adresa s tisíckami id skončila chybou 400.
    void poDavkach([...new Set(ids)] as string[], async (davka) => {
      const { data } = await supabase.from("invoices").select("id, invoice_number").in("id", davka);
      return data ?? [];
    }).then((davky) =>
      setFaktury(Object.fromEntries(davky.flat().map((f: any) => [f.id, f.invoice_number]))),
    );
  }, [txs]);

  /* K pohybom spárovaným s iným dokladom (predpis, výmer…) jeho predmet. */
  const [ine, setIne] = useState<Record<string, string>>({});
  useEffect(() => {
    const ids = txs.map((t: any) => t.matched_other_document_id).filter(Boolean);
    if (ids.length === 0) return setIne({});
    void poDavkach([...new Set(ids)] as string[], async (davka) => {
      const { data } = await supabase
        .from("other_documents")
        .select("id, subject, sender")
        .in("id", davka);
      return data ?? [];
    }).then((davky) =>
      setIne(
        Object.fromEntries(
          davky.flat().map((d: any) => [d.id, d.subject || d.sender || t("iný doklad")]),
        ),
      ),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [txs]);
  const odkazInehoDokladu = (tx: any, trieda: string) => (
    <Link
      to="/ostatne-doklady/novy"
      search={{ id: tx.matched_other_document_id }}
      onClick={(e) => e.stopPropagation()}
      data-neotvarat=""
      title={t("Iný doklad uhradený týmto pohybom")}
      className={trieda}
    >
      {ine[tx.matched_other_document_id] ?? t("iný doklad")}
    </Link>
  );

  async function odparuj(id: string) {
    const cid = getActiveCompanyId();
    if (!cid) return;
    // Malá ikona hneď vedľa čísla faktúry — jedným preklepom by sa zaplatená
    // faktúra vrátila medzi otvorené (a mohla by dostať upomienku).
    if (!(await potvrd(t("Zrušiť párovanie? Faktúra sa vráti medzi otvorené.")))) return;
    try {
      await zrus({ data: { companyId: cid, transactionId: id } });
      toast.success(t("Párovanie zrušené, faktúra je znovu otvorená."));
      reload();
    } catch (e: any) {
      toast.error(e?.message ?? t("Nepodarilo sa zrušiť párovanie."));
    }
  }

  async function onSync() {
    const cid = getActiveCompanyId();
    if (!cid) return;
    // Pri voľbe „Všetky účty" nie je vybratý žiadny účet — vtedy sa
    // synchronizujú všetky, inak by tlačidlo nespravilo vôbec nič.
    const ids = selected ? [selected] : accounts.map((a) => a.id);
    if (ids.length === 0) return;
    setBusy(true);
    try {
      let inserted = 0;
      let total = 0;
      const chyby: string[] = [];
      for (const id of ids) {
        try {
          const r = await sync({ data: { company_id: cid, account_id: id } });
          inserted += r.inserted;
          total += r.total;
        } catch (e: any) {
          chyby.push(accounts.find((a) => a.id === id)?.iban ?? id);
        }
      }
      if (chyby.length) toast.error(t("Nepodarilo sa načítať: {ucty}", { ucty: chyby.join(", ") }));
      else toast.success(t("Synchronizovaných {n} nových z {m}", { n: inserted, m: total }));
      reload();
    } catch (e: any) {
      toast.error(e?.message ?? t("Chyba"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader title={t("Bankové transakcie")} description={popisZdroja(providers, t)} />
      <PageBody>
        <LogsToolbar
          search={q}
          onSearchChange={setQ}
          searchPlaceholder={t("Hľadať protistranu, VS, popis alebo sumu…")}
          selects={[
            {
              label: t("Účet"),
              value: selected ?? "",
              onChange: (v) => setSelected(v || undefined),
              options: [
                { value: "", label: t("Všetky účty") },
                ...accounts.map((a) => ({ value: a.id, label: a.account_name ?? a.iban ?? a.id })),
              ],
            },
            {
              label: t("Smer"),
              value: smer,
              onChange: (v) => setSmer(v as "" | "prijate" | "odoslane"),
              options: [
                { value: "", label: t("Prijaté aj odoslané") },
                { value: "prijate", label: t("Iba prijaté") },
                { value: "odoslane", label: t("Iba odoslané") },
              ],
            },
            {
              label: t("Bez dokladu"),
              value: vybavenie,
              onChange: (v) => setVybavenie(v as "" | "bez_dokladu" | "transakcna_dan"),
              options: [
                { value: "", label: t("Všetky pohyby") },
                { value: "bez_dokladu", label: t("Spárované bez dokladu") },
                { value: "transakcna_dan", label: t("Transakčná daň") },
              ],
            },
          ]}
          dateFrom={dateFrom}
          dateTo={dateTo}
          onDateFromChange={setDateFrom}
          onDateToChange={setDateTo}
          onReset={() => {
            setQ("");
            setDateFrom("");
            setDateTo("");
            setSmer("");
            setVybavenie("");
            // „Vyčistiť“ zruší aj zvolený účet, vrátane ?account z karty účtu.
            setSelected(undefined);
            // Zoradenie nie je filter — ostáva.
            if (search.account) navigate({ search: { sort: search.sort }, replace: true });
          }}
          right={
            <div className="flex flex-wrap gap-2">
              <Link
                to="/faktury/parovanie"
                className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-md border border-input bg-background px-3 text-sm font-semibold hover:bg-accent"
              >
                <Link2 className="h-4 w-4" /> {t("Spárovať s faktúrami")}
              </Link>
              <button
                onClick={onSync}
                disabled={accounts.length === 0 || busy}
                title={
                  uctyNacitane && accounts.length === 0
                    ? t("Najprv pripojte bankový účet — potom sa dajú pohyby synchronizovať.")
                    : undefined
                }
                className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-md bg-primary px-3 text-sm font-semibold text-primary-foreground hover:bg-primary-hover disabled:opacity-50"
              >
                <RefreshCw className={`h-4 w-4 ${busy ? "animate-spin" : ""}`} /> {t("Synchronizovať")}
              </button>
            </div>
          }
        />

        {sumy.length > 0 && (
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {sumy.map((s) => (
              <div key={s.currency} className="rounded-xl border border-border bg-card p-4 sm:p-5">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="min-w-0 text-sm text-muted-foreground">
                    {obdobiePopis(dateFrom, dateTo, t)}
                  </span>
                  <span className="font-mono text-xs font-semibold text-muted-foreground">{s.currency}</span>
                </div>
                <dl className="mt-3 space-y-1.5 text-sm">
                  <div className="flex items-baseline justify-between gap-3">
                    <dt className="text-muted-foreground">
                      {t("smer::Prijaté")} <span className="text-xs">({s.pocetPrijatych})</span>
                    </dt>
                    <dd className="suma text-primary-hover group/kop inline-flex items-center">
                      <TlacidloKopirovat hodnota={formatujCislo(s.prijate)} popis={t("smer::Prijaté")} className="ml-0 mr-1" />
                      {fmtMoney(s.prijate, s.currency)}
                    </dd>
                  </div>
                  <div className="flex items-baseline justify-between gap-3">
                    <dt className="text-muted-foreground">
                      {t("smer::Odoslané")} <span className="text-xs">({s.pocetOdoslanych})</span>
                    </dt>
                    <dd className="suma text-destructive group/kop inline-flex items-center">
                      <TlacidloKopirovat hodnota={formatujCislo(s.odoslane)} popis={t("smer::Odoslané")} className="ml-0 mr-1" />
                      {fmtMoney(s.odoslane, s.currency)}
                    </dd>
                  </div>
                  <div className="flex items-baseline justify-between gap-3 border-t border-border pt-1.5">
                    <dt className="font-semibold">{t("Rozdiel")}</dt>
                    <dd
                      className={`suma group/kop inline-flex items-center font-bold ${s.rozdiel < 0 ? "text-destructive" : ""}`}
                    >
                      <TlacidloKopirovat hodnota={formatujCislo(s.rozdiel)} popis={t("Rozdiel")} className="ml-0 mr-1" />
                      {fmtMoney(s.rozdiel, s.currency)}
                    </dd>
                  </div>
                </dl>
              </div>
            ))}
          </div>
        )}

        {/*
          Na telefóne karty namiesto širokej tabuľky (suma bola za okrajom). Rámik
          okolo tabuľky, prázdneho stavu a stránkovania ostáva len od `sm` vyššie —
          karty majú vlastný.
        */}
        {/* Na telefóne sú karty bez hlavičiek — zoradenie sa vyberá tu. */}
        <SortSelect
          className="mt-4 sm:hidden"
          moznosti={doplnMoznostiTriedenia([], STLPCE_TRIEDENIA_POHYBOV, t)}
          hodnota={lf.sort ?? PREDVOLENE_ZORADENIE_POHYBOV}
          onChange={(z) => lf.setSort(z)}
        />
        <div className="mt-4 sm:overflow-x-auto sm:rounded-xl sm:border sm:border-border sm:bg-card">
          {(() => {
            const tabulka = (
              <table className="w-full text-sm">
                <thead className="bg-muted/50 text-left text-xs font-semibold text-muted-foreground">
                  <tr>
                    <TriedenaHlavicka lf={lf} stlpec="booking_date" className="whitespace-nowrap px-3 py-2">
                      {t("Dátum")}
                    </TriedenaHlavicka>
                    {!selected && <th className="whitespace-nowrap px-3 py-2">{t("Účet")}</th>}
                    <TriedenaHlavicka lf={lf} stlpec="counterparty" className="whitespace-nowrap px-3 py-2">
                      {t("Protistrana")}
                    </TriedenaHlavicka>
                    <TriedenaHlavicka lf={lf} stlpec="variable_symbol" className="whitespace-nowrap px-3 py-2">
                      {t("VS")}
                    </TriedenaHlavicka>
                    <th className="whitespace-nowrap px-3 py-2">{t("Popis")}</th>
                    <th className="whitespace-nowrap px-3 py-2">{t("Párovanie")}</th>
                    <TriedenaHlavicka
                      lf={lf}
                      stlpec="amount"
                      className="whitespace-nowrap px-3 py-2 text-right"
                      zarovnanie="right"
                    >
                      {t("Suma")}
                    </TriedenaHlavicka>
                  </tr>
                </thead>
                <tbody>
                  {kresleneTxs.map((tx) => (
                    <KlikatelnyRiadok
                      key={tx.id}
                      naKlik={() => setDetail(tx.id)}
                      className="border-t border-border"
                    >
                      <td className="whitespace-nowrap px-3 py-2 tabular-nums">
                        <Kopirovatelne hodnota={datumNaDoklade(tx.booking_date)} popis={t("Dátum")} />
                      </td>
                      {!selected && (
                        <td className="whitespace-nowrap px-3 py-2 font-mono text-xs text-muted-foreground">
                          {(() => {
                            const a = accounts.find((x) => x.id === tx.bank_account_id);
                            const iban = a?.iban as string | undefined;
                            return iban ? `…${iban.slice(-6)}` : "—";
                          })()}
                        </td>
                      )}
                      <td className="px-3 py-2 font-medium">
                        <Kopirovatelne hodnota={tx.counterparty} popis={t("Protistrana")}>
                          {tx.counterparty ?? "—"}
                        </Kopirovatelne>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 font-mono text-xs">
                        <Kopirovatelne hodnota={tx.variable_symbol} popis={t("VS")}>
                          {tx.variable_symbol ?? "—"}
                        </Kopirovatelne>
                      </td>
                      <td className="px-3 py-2 text-muted-foreground">
                        {/* Pohyb z e-mailovej notifikácie banky — nie z banky samotnej. */}
                        {tx.zdroj === "email" && (
                          <span
                            className={cn(triedaStavu("informacia", true), "mr-1.5")}
                            title={t("Pohyb vznikol z e-mailovej notifikácie banky.")}
                          >
                            {t("z e-mailu")}
                          </span>
                        )}
                        <Kopirovatelne hodnota={tx.description} popis={t("Popis")}>
                          {tx.description ?? "—"}
                        </Kopirovatelne>
                      </td>
                      <td className="px-3 py-2">
                        {tx.matched_invoice_id ? (
                          <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                            <Link
                              to="/faktury/$id"
                              params={{ id: tx.matched_invoice_id }}
                              className="cislo-dokladu text-primary hover:underline"
                            >
                              {faktury[tx.matched_invoice_id] ?? t("faktúra")}
                            </Link>
                            <button
                              onClick={() => odparuj(tx.id)}
                              title={t("Zrušiť párovanie a vrátiť faktúru medzi otvorené")}
                              className="text-muted-foreground hover:text-destructive"
                            >
                              <Unlink className="h-3.5 w-3.5" />
                            </button>
                          </span>
                        ) : tx.matched_other_document_id ? (
                          <span className="inline-flex max-w-[16rem] items-center gap-1.5">
                            <Link2 className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                            {odkazInehoDokladu(tx, "min-w-0 truncate text-primary hover:underline")}
                            <button
                              onClick={() => setDetail(tx.id)}
                              className="ml-1 shrink-0 text-xs text-muted-foreground hover:underline"
                            >
                              {t("detail")}
                            </button>
                          </span>
                        ) : (
                          (() => {
                            const stav = stavPohybu(tx);
                            const popis =
                              stav === "sparovany"
                                ? t("spárované")
                                : stav === "nesparovany"
                                  ? t("nespárované")
                                  : t(nazovVybavenia(stav) ?? "");
                            const farba = triedaStavu(TON_POHYBU[stav] ?? "informacia", true);
                            return (
                              <button
                                onClick={() => setDetail(tx.id)}
                                title={tx.vybavenie_poznamka ?? t("Detail pohybu")}
                                className={`${farba} cursor-pointer hover:underline`}
                              >
                                {popis}
                              </button>
                            );
                          })()
                        )}
                        {tx.matched_invoice_id && (
                          <button
                            onClick={() => setDetail(tx.id)}
                            className="ml-2 text-xs text-muted-foreground hover:underline"
                          >
                            {t("detail")}
                          </button>
                        )}
                      </td>
                      <td
                        className={`suma px-3 py-2 text-right ${Number(tx.amount) < 0 ? "text-destructive" : "text-primary-hover"}`}
                      >
                        {/* Ikona vľavo od sumy, aby sumy ostali zarovnané vpravo. */}
                        <span className="group/kop inline-flex items-center">
                          <TlacidloKopirovat
                            hodnota={formatujCislo(Number(tx.amount))}
                            popis={t("Suma")}
                            className="ml-0 mr-1"
                          />
                          {fmtMoney(Number(tx.amount), tx.currency)}
                        </span>
                      </td>
                    </KlikatelnyRiadok>
                  ))}
                </tbody>
              </table>
            );
            if (!loading && txs.length === 0) return <div className="hidden sm:block">{tabulka}</div>;
            return (
              <ResponsiveTable
                items={kresleneTxs}
                loading={loading && txs.length === 0}
                desktop={tabulka}
                mobileCard={(tx: any) => {
                  const a = accounts.find((x) => x.id === tx.bank_account_id);
                  const iban = a?.iban as string | undefined;
                  const stav = stavPohybu(tx);
                  const popis =
                    stav === "sparovany"
                      ? t("spárované")
                      : stav === "nesparovany"
                        ? t("nespárované")
                        : t(nazovVybavenia(stav) ?? "");
                  return (
                    <MobileListCard
                      onClick={() => setDetail(tx.id)}
                      title={
                        <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
                          {tx.counterparty ?? "—"}
                          {tx.zdroj === "email" && (
                            <span className={triedaStavu("informacia", true)}>
                              {t("z e-mailu")}
                            </span>
                          )}
                        </span>
                      }
                      subtitle={tx.description ?? undefined}
                      meta={[
                        datumNaDoklade(tx.booking_date),
                        !selected ? (iban ? `…${iban.slice(-6)}` : null) : null,
                        tx.variable_symbol ? `${t("VS")} ${tx.variable_symbol}` : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                      amount={
                        <span
                          className={`suma ${Number(tx.amount) < 0 ? "text-destructive" : "text-primary-hover"}`}
                        >
                          {fmtMoney(Number(tx.amount), tx.currency)}
                        </span>
                      }
                      status={
                        tx.matched_invoice_id ? (
                          <span className={cn(triedaStavu("uspech", true), "cislo-dokladu")}>
                            {faktury[tx.matched_invoice_id] ?? t("faktúra")}
                          </span>
                        ) : tx.matched_other_document_id ? (
                          <span className={cn(triedaStavu("uspech", true), "max-w-[12rem] truncate")}>
                            {ine[tx.matched_other_document_id] ?? t("iný doklad")}
                          </span>
                        ) : (
                          <span
                            className={triedaStavu(TON_POHYBU[stav] ?? "informacia", true)}
                          >
                            {popis}
                          </span>
                        )
                      }
                      actions={
                        <div className="flex flex-wrap items-center justify-end gap-1">
                          {tx.matched_other_document_id &&
                            odkazInehoDokladu(
                              tx,
                              "inline-flex max-w-[14rem] items-center gap-1 truncate rounded px-2 py-1 text-xs text-primary hover:bg-primary/10",
                            )}
                          {tx.matched_invoice_id && (
                            <>
                              <Link
                                to="/faktury/$id"
                                params={{ id: tx.matched_invoice_id }}
                                className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs text-primary hover:bg-primary/10"
                              >
                                <Link2 className="h-3.5 w-3.5" />{" "}
                                {faktury[tx.matched_invoice_id] ?? t("faktúra")}
                              </Link>
                              <button
                                onClick={() => odparuj(tx.id)}
                                title={t("Zrušiť párovanie a vrátiť faktúru medzi otvorené")}
                                className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs text-destructive hover:bg-destructive/10"
                              >
                                <Unlink className="h-3.5 w-3.5" /> {t("Zrušiť párovanie")}
                              </button>
                            </>
                          )}
                          <button
                            onClick={() => setDetail(tx.id)}
                            title={tx.vybavenie_poznamka ?? undefined}
                            className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs text-muted-foreground hover:bg-secondary hover:text-foreground"
                          >
                            {t("Detail pohybu")}
                          </button>
                        </div>
                      }
                    />
                  );
                }}
              />
            );
          })()}
          {!loading && txs.length === 0 && (
            <div className="rounded-xl border border-border bg-card sm:rounded-none sm:border-0 sm:bg-transparent">
              <EmptyState
                icon={Landmark}
                title={t("Žiadne transakcie")}
                description={t("Pre vybraté obdobie a filtre nemáme žiadne výsledky.")}
              />
            </div>
          )}
          <div className="mt-2 overflow-hidden rounded-xl border border-border bg-card max-sm:[&>div]:border-t-0 sm:mt-0 sm:overflow-visible sm:rounded-none sm:border-0 sm:bg-transparent">
            <ListFooter
              kreslenie={kreslenie}
              page={page}
              pageSize={pageSize}
              total={total}
              onPageChange={setPage}
              onPageSizeChange={setPageSize}
            />
          </div>
        </div>
        {detail && getActiveCompanyId() && (
          <DetailPohybu
            companyId={getActiveCompanyId()!}
            pohybId={detail}
            onClose={() => setDetail(null)}
            onZmena={reload}
          />
        )}
      </PageBody>
    </>
  );
}
