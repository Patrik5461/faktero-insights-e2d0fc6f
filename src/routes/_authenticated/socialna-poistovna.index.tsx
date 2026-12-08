import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { AlertTriangle, Landmark, Loader2, RefreshCw } from "lucide-react";
import { PageHeader, PageBody } from "@/components/faktero/AppShell";
import { EmptyState } from "@/components/faktero/ListControls";
import { StavOdznak } from "@/components/faktero/web/Stav";
import { ChybovyStav, NacitavanieStav, ZamknutyStav } from "@/components/faktero/web/StavyObsahu";
import { getActiveCompanyId } from "@/lib/faktero/active-company";
import { useT } from "@/lib/i18n/useT";
import { preloz } from "@/lib/i18n/jazyk";
import { cn } from "@/lib/utils";
import { dataSpFn, spustiSyncSpFn, stavSpFn } from "@/lib/faktero/socialna-poistovna.functions";
import { CESTA_NASTAVENI } from "@/lib/faktero/socpoist/upozornenia";
import {
  casText,
  karta,
  tlacidlo,
  tlacidloObrys,
  type DataSp,
  type StavSp,
} from "@/components/faktero/socpoist/zalozky/spolocne";
import { Saldokonto } from "@/components/faktero/socpoist/zalozky/Saldokonto";
import { Registracie } from "@/components/faktero/socpoist/zalozky/Registracie";
import { Vykazy } from "@/components/faktero/socpoist/zalozky/Vykazy";
import { Eldp } from "@/components/faktero/socpoist/zalozky/Eldp";
import { PnDavky } from "@/components/faktero/socpoist/zalozky/PnDavky";
import { Szco } from "@/components/faktero/socpoist/zalozky/Szco";
import { OdoslaneZoznam } from "@/components/faktero/socpoist/odoslanie/OdoslaneZoznam";

/*
  Sociálna poisťovňa — prehľad pre firmu: saldokonto, registrácie, výkazy,
  ELDP, PN a dávky, SZČO a odoslané dokumenty.

  Zoznamy sa čítajú z kópie (`sp_cache`, plní ju synchronizácia na pozadí),
  detail riadku sa pýta SP naživo. „Aktualizovať“ spustí synchronizáciu a
  stránka sa každé 2,5 s pýta na stav, kým beží.

  Súrodenci /socialna-poistovna/rlfo a /vykaz sú samostatné trasy — tento
  súbor je `index`, rodič bez <Outlet> by ich pochoval (pamäť faktero-trasy-index-outlet).
*/

const ZALOZKY = ["saldokonto", "registracie", "vykazy", "eldp", "pn", "szco", "odoslane"] as const;
type Zalozka = (typeof ZALOZKY)[number];

const NAZVY: Record<Zalozka, string> = {
  saldokonto: "Saldokonto",
  registracie: "Registrácie",
  vykazy: "Výkazy",
  eldp: "ELDP",
  pn: "PN a dávky",
  szco: "SZČO",
  odoslane: "Odoslané",
};

const DRUHY = [
  "saldokonto",
  "chyby_registracie",
  "registracia_zamestnavatela",
  "pocty_zamestnancov",
  "register_zamestnancov",
  "mv",
  "vpp",
  "eldp",
  "epn",
  "epn_oznamenia",
  "nd_OS",
  "nd_MAT",
  "nd_TEH",
  "szco",
] as const;

export const Route = createFileRoute("/_authenticated/socialna-poistovna/")({
  head: ({ match }) => ({
    meta: [{ title: preloz(match.context.jazyk ?? "sk", "Sociálna poisťovňa — Faktero") }],
  }),
  validateSearch: (s: Record<string, unknown>): { tab?: Zalozka } => ({
    tab:
      typeof s.tab === "string" && (ZALOZKY as readonly string[]).includes(s.tab)
        ? (s.tab as Zalozka)
        : undefined,
  }),
  component: Stranka,
});

const FARBA_UPOZORNENIA: Record<string, string> = {
  danger: "border-destructive/30 bg-destructive/10 text-destructive",
  warning: "border-warning/30 bg-warning/10 text-warning",
  info: "border-border bg-muted/40 text-foreground",
};

function Stranka() {
  const { t } = useT();
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const cid = useMemo(() => getActiveCompanyId(), []);
  const nacitajStav = useServerFn(stavSpFn);
  const nacitajData = useServerFn(dataSpFn);
  const spustiSync = useServerFn(spustiSyncSpFn);

  const [stav, setStav] = useState<StavSp | null>(null);
  const [data, setData] = useState<DataSp | null>(null);
  const [chyba, setChyba] = useState<string | null>(null);
  const [chybaDat, setChybaDat] = useState<string | null>(null);
  const [synchronizuje, setSynchronizuje] = useState(false);
  const casovac = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lista = useRef<HTMLDivElement | null>(null);

  const obnovData = useCallback(() => {
    if (!cid) return;
    setChybaDat(null);
    nacitajData({ data: { company_id: cid, druhy: [...DRUHY] } })
      .then(setData)
      .catch((e: any) => setChybaDat(e?.message ?? t("Údaje sa nepodarilo načítať.")));
  }, [cid]); // eslint-disable-line react-hooks/exhaustive-deps

  const pripojene = (s: StavSp | null) => Boolean(s?.pripojenie?.token_koniec);

  useEffect(() => {
    if (!cid) return;
    nacitajStav({ data: { company_id: cid } })
      .then((s) => {
        setStav(s);
        if (pripojene(s)) obnovData();
        if (s.pripojenie?.sync_stav === "prebieha") setSynchronizuje(true);
      })
      .catch((e: any) => setChyba(e?.message ?? t("Stav sa nepodarilo načítať.")));
  }, [cid]); // eslint-disable-line react-hooks/exhaustive-deps

  // Doptávanie stavu, kým synchronizácia beží na pozadí.
  useEffect(() => {
    if (!synchronizuje || !cid) return;
    let zive = true;
    const krok = () => {
      nacitajStav({ data: { company_id: cid } })
        .then((s) => {
          if (!zive) return;
          setStav(s);
          if (s.pripojenie?.sync_stav === "prebieha") {
            casovac.current = setTimeout(krok, 2500);
            return;
          }
          setSynchronizuje(false);
          obnovData();
          if (s.pripojenie?.sync_stav === "ok")
            toast.success(t("Údaje zo Sociálnej poisťovne sú aktuálne."));
          else if (s.pripojenie?.sync_stav === "ciastocne")
            toast.warning(t("Časť údajov sa zo Sociálnej poisťovne nepodarilo stiahnuť."));
          else if (s.pripojenie?.sync_stav === "chyba")
            toast.error(
              s.pripojenie?.sync_chyba ?? t("Synchronizácia so Sociálnou poisťovňou zlyhala."),
            );
        })
        .catch((e: any) => {
          if (!zive) return;
          setSynchronizuje(false);
          toast.error(e?.message ?? t("Stav sa nepodarilo načítať."));
        });
    };
    casovac.current = setTimeout(krok, 2500);
    return () => {
      zive = false;
      if (casovac.current) clearTimeout(casovac.current);
    };
  }, [synchronizuje, cid]); // eslint-disable-line react-hooks/exhaustive-deps

  async function aktualizovat() {
    if (!cid || synchronizuje) return;
    try {
      await spustiSync({ data: { company_id: cid } });
      setSynchronizuje(true);
    } catch (e: any) {
      toast.error(e?.message ?? t("Synchronizáciu sa nepodarilo spustiť."));
    }
  }

  const maSzco = Boolean(stav?.pripojenie?.kod_reg_szco);
  const zalozky = ZALOZKY.filter((z) => z !== "szco" || maSzco);
  const zalozka: Zalozka = search.tab && zalozky.includes(search.tab) ? search.tab : "saldokonto";
  // Na mobile sa lišta záložiek posúva — vybraná záložka (aj z odkazu ?tab=) musí byť vidno.
  useEffect(() => {
    const el = lista.current?.querySelector<HTMLElement>('[aria-selected="true"]');
    const l = lista.current;
    if (!el || !l || l.scrollWidth <= l.clientWidth) return;
    l.scrollLeft = Math.max(0, el.offsetLeft - l.offsetLeft - 16);
  }, [zalozka, Boolean(stav), Boolean(data)]);

  const zmenZalozku = (z: Zalozka) =>
    navigate({
      search: (s: any) => ({ ...s, tab: z === "saldokonto" ? undefined : z }),
      replace: true,
    });

  const chybyPocet = Number(stav?.pripojenie?.chyby_pocet ?? 0);
  const aktivnePn = (((data as any)?.epn ?? []) as any[]).filter(
    (z) => z?.data?.stav === "Aktivna",
  ).length;
  const odznak: Partial<Record<Zalozka, number>> = { registracie: chybyPocet, pn: aktivnePn };

  return (
    <>
      <PageHeader
        title={t("Sociálna poisťovňa")}
        description={t(
          "Saldokonto, registrácie zamestnancov, výkazy, ELDP a práceneschopnosti priamo zo Sociálnej poisťovne. Údaje sa sťahujú na pozadí, detail sa načíta naživo.",
        )}
      />
      <PageBody>
        {!cid ? (
          <ChybovyStav nadpis="Nie je vybraná firma." />
        ) : chyba ? (
          <ChybovyStav nadpis="Sociálnu poisťovňu sa nepodarilo otvoriť." popis={chyba} />
        ) : !stav ? (
          <NacitavanieStav className={karta} />
        ) : !pripojene(stav) ? (
          <Nepripojene stav={stav} />
        ) : (
          <>
            <PasStavu stav={stav} synchronizuje={synchronizuje} aktualizovat={aktualizovat} />

            {stav.upozornenia.length > 0 ? (
              <section className="space-y-2" aria-label={t("Upozornenia")}>
                {stav.upozornenia.map((u) => (
                  <div
                    key={u.kluc}
                    className={cn(
                      "flex items-start gap-2.5 rounded-lg border px-3.5 py-2.5 text-sm",
                      FARBA_UPOZORNENIA[u.zavaznost],
                    )}
                  >
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                    <div className="min-w-0">
                      <span className="font-semibold">{t(u.nadpis)}</span>
                      {" — "}
                      <span>{t(u.text, u.params)}</span>
                      {u.to === CESTA_NASTAVENI && stav.mozeSpravovat ? (
                        <>
                          {" "}
                          <Link
                            to={CESTA_NASTAVENI as any}
                            className="font-semibold underline underline-offset-2"
                          >
                            {t("Otvoriť nastavenia")}
                          </Link>
                        </>
                      ) : null}
                    </div>
                  </div>
                ))}
              </section>
            ) : null}

            <div>
              <div
                ref={lista}
                role="tablist"
                aria-label={t("Sociálna poisťovňa")}
                className="-mx-4 mb-5 flex overflow-x-auto border-b border-border px-4 sm:mx-0 sm:px-0"
              >
                {zalozky.map((k) => (
                  <button
                    key={k}
                    type="button"
                    role="tab"
                    aria-selected={zalozka === k}
                    onClick={() => zmenZalozku(k)}
                    className={cn(
                      "-mb-px inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 px-3 py-2.5 text-sm transition-colors",
                      zalozka === k
                        ? "border-primary font-semibold text-foreground"
                        : "border-transparent font-medium text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {t(NAZVY[k])}
                    {odznak[k] ? (
                      <span
                        className={cn(
                          "rounded-full px-1.5 text-[11px] font-semibold tabular-nums",
                          k === "registracie"
                            ? "bg-destructive/15 text-destructive"
                            : "bg-primary/15 text-primary",
                        )}
                      >
                        {odznak[k]}
                      </span>
                    ) : null}
                  </button>
                ))}
              </div>

              <div role="tabpanel">
                {zalozka === "odoslane" ? (
                  <OdoslaneZoznam companyId={cid} />
                ) : chybaDat ? (
                  <ChybovyStav
                    nadpis="Údaje sa nepodarilo načítať."
                    popis={chybaDat}
                    akcia={
                      <button type="button" className={tlacidloObrys} onClick={obnovData}>
                        {t("Skúsiť znova")}
                      </button>
                    }
                  />
                ) : !data ? (
                  <NacitavanieStav className={karta} />
                ) : !stav.pripojenie?.sync_at &&
                  stav.pripojenie?.sync_stav !== "prebieha" &&
                  !synchronizuje ? (
                  <div className={karta}>
                    <EmptyState
                      icon={Landmark}
                      title="Údaje sa ešte nestiahli"
                      description="Pripojenie je hotové. Kliknite na Aktualizovať — Faktero stiahne saldokonto, registre, výkazy a PN. Trvá to zvyčajne do minúty."
                      action={
                        <button type="button" className={tlacidlo} onClick={aktualizovat}>
                          <RefreshCw className="h-4 w-4" /> {t("Aktualizovať")}
                        </button>
                      }
                    />
                  </div>
                ) : zalozka === "saldokonto" ? (
                  <Saldokonto cid={cid} data={data} stav={stav} obnov={obnovData} />
                ) : zalozka === "registracie" ? (
                  <Registracie cid={cid} data={data} stav={stav} obnov={obnovData} />
                ) : zalozka === "vykazy" ? (
                  <Vykazy cid={cid} data={data} stav={stav} obnov={obnovData} />
                ) : zalozka === "eldp" ? (
                  <Eldp cid={cid} data={data} stav={stav} obnov={obnovData} />
                ) : zalozka === "pn" ? (
                  <PnDavky cid={cid} data={data} stav={stav} obnov={obnovData} />
                ) : zalozka === "szco" ? (
                  <Szco cid={cid} data={data} stav={stav} obnov={obnovData} />
                ) : null}
              </div>
            </div>
          </>
        )}
      </PageBody>
    </>
  );
}

function Nepripojene({ stav }: { stav: StavSp }) {
  const { t } = useT();
  return (
    <div className="space-y-4">
      <ZamknutyStav
        nadpis="Sociálna poisťovňa nie je pripojená"
        popis={
          stav.mozeSpravovat
            ? t(
                "Vydajte OFFLINE token v portáli Sociálnej poisťovne (B2B služby → Správa subjektu) a vložte ho v Nastaveniach. Potom tu uvidíte saldokonto, registre, výkazy aj PN zamestnancov.",
              )
            : t(
                "Pripojenie nastavuje správca firmy (majiteľ, admin alebo účtovník) v Nastaveniach → Sociálna poisťovňa.",
              )
        }
      />
      {stav.mozeSpravovat ? (
        <Link to={CESTA_NASTAVENI as any} className={tlacidlo}>
          {t("Pripojiť Sociálnu poisťovňu")}
        </Link>
      ) : null}
    </div>
  );
}

function PasStavu({
  stav,
  synchronizuje,
  aktualizovat,
}: {
  stav: StavSp;
  synchronizuje: boolean;
  aktualizovat: () => void;
}) {
  const { t, jazyk } = useT();
  const p = stav.pripojenie!;
  const bezi = synchronizuje || p.sync_stav === "prebieha";
  const tokenZly = stav.token.stav === "vyprsal" || stav.token.stav === "nefunguje";
  return (
    <div className={cn(karta, "flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3")}>
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1.5 text-sm">
        {tokenZly ? (
          <StavOdznak ton="chyba">{t("Prístup nefunguje")}</StavOdznak>
        ) : p.stav === "chyba" ? (
          <StavOdznak ton="pozor">{t("Pripojené s chybou")}</StavOdznak>
        ) : (
          <StavOdznak ton="uspech">{t("Pripojené")}</StavOdznak>
        )}
        {p.vs ? (
          <span className="text-muted-foreground">
            {t("VS zamestnávateľa")}{" "}
            <span className="font-semibold tabular-nums text-foreground">{p.vs}</span>
          </span>
        ) : null}
        <span className="text-muted-foreground">
          {bezi ? (
            <span className="inline-flex items-center gap-1.5">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
              {t("Sťahujem údaje zo Sociálnej poisťovne…")}
            </span>
          ) : p.sync_at ? (
            t("Aktualizované {kedy}", { kedy: casText(p.sync_at, jazyk) })
          ) : (
            t("Zatiaľ neaktualizované")
          )}
        </span>
        {!bezi && (p.sync_stav === "chyba" || p.sync_stav === "ciastocne") && p.sync_chyba ? (
          <span className="min-w-0 basis-full break-words text-xs text-destructive">
            {p.sync_chyba}
          </span>
        ) : null}
      </div>
      <button
        type="button"
        className={cn(tlacidloObrys, "shrink-0")}
        onClick={aktualizovat}
        disabled={bezi}
      >
        <RefreshCw className={cn("h-4 w-4", bezi && "animate-spin")} /> {t("Aktualizovať")}
      </button>
    </div>
  );
}
