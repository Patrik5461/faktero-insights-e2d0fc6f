/**
 * eFaktúra — žiadosti z Portálu finančnej správy a webhooky ePoštáka.
 *
 * Firma si na Portáli FS vyberie Faktero ako poskytovateľa doručovacej
 * služby; FS nám pošle jej údaje a ePošták ju zaregistruje do Peppolu (White
 * Label). Tu je vidieť, ako to dopadlo, a dá sa zopakovať alebo priradiť.
 */
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  ArrowRightLeft,
  CheckCircle2,
  FileDown,
  Loader2,
  RefreshCw,
  Send,
  TriangleAlert,
  Webhook,
} from "lucide-react";
import { potvrd } from "@/lib/potvrdenie";
import { ListPagination, LogsToolbar, useStoredPageSize } from "@/components/faktero/ListControls";
import { useListFilters, zoznamSearch } from "@/hooks/useListFilters";
import {
  SEKCIE_EFAKTURY,
  filtrujOdmietnute,
  filtrujOdosielanie,
  filtrujWebhooky,
  filtrujZiadosti,
  STROP_EFAKTURY,
  zuzujeSekciu,
  type SekciaEfaktury,
  sekciaViditelna,
  type FilterEfaktury,
} from "@/lib/faktero/efaktura-admin-filter";
import {
  adminEfakturaPrehladFn,
  adminEfakturaPrehladPdfFn,
  adminLenOdosielanieFn,
  adminMigrujZiadostFn,
  adminNastavOnboardingWebhookFn,
  adminObnovOdosielanieFn,
  adminPriradZiadostFn,
  adminSchvalZiadostFn,
  adminZamietniZiadostFn,
  adminZapniWebhookyFn,
  adminZmazWebhookFn,
  adminZopakujZiadostFn,
  type OdosielanieAdmin,
  type ZiadostFsAdmin,
} from "@/lib/faktero/efaktura-admin.functions";

export const Route = createFileRoute("/admin/efaktura")({
  // Hľadanie a filtre sú v adrese (q, f) — odkaz sa dá poslať a prežije obnovenie.
  validateSearch: (s: Record<string, unknown>) => zoznamSearch(s),
  component: Page,
});

const STAVY: Record<string, { text: string; cls: string }> = {
  na_schvalenie: { text: "Čaká na schválenie", cls: "bg-amber-100 text-amber-800" },
  prijata: { text: "Prijatá", cls: "bg-muted text-muted-foreground" },
  registruje_sa: { text: "Registruje sa", cls: "bg-amber-100 text-amber-800" },
  registrovana: { text: "Registrovaná", cls: "bg-emerald-100 text-emerald-800" },
  na_kontrolu: { text: "Kontrola u ePoštáka", cls: "bg-amber-100 text-amber-800" },
  zamietnuta: { text: "Zamietnutá", cls: "bg-rose-100 text-rose-800" },
  chyba: { text: "Chyba", cls: "bg-rose-100 text-rose-800" },
  cudzi_poskytovatel: { text: "U iného poskytovateľa", cls: "bg-violet-100 text-violet-800" },
};

const STAVY_ODOSIELANIA: Record<string, { text: string; cls: string }> = {
  vytvorena: { text: "Vytvorená", cls: "bg-muted text-muted-foreground" },
  caka_na_fs: { text: "Čaká na výber na portáli FS", cls: "bg-amber-100 text-amber-800" },
  caka_na_potvrdenie: { text: "Čaká na potvrdenie e-mailom", cls: "bg-amber-100 text-amber-800" },
  aktivuje_sa: { text: "Aktivuje sa u ePoštáka", cls: "bg-amber-100 text-amber-800" },
  active: { text: "Odosiela z Faktera", cls: "bg-emerald-100 text-emerald-800" },
  zamietnuta: { text: "Skončená / zamietnutá", cls: "bg-rose-100 text-rose-800" },
  chyba: { text: "Chyba", cls: "bg-rose-100 text-rose-800" },
};

/** Čo má firma spraviť ďalej — podľa nextAction ePoštáka. */
const DALSI_KROK: Record<string, string> = {
  select_provider_on_pfs:
    "Firma na portáli FS znova vyberie ePošťák ako poštára na odosielanie (poštára na príjem nemení).",
  complete_client_activation:
    "Firma potvrdí prepojenie s Fakterom v e-maile, ktorý jej prišiel na kontakt z portálu FS.",
  provider_approval: "Čaká sa na schválenie u ePoštáka.",
};

/** Stavy, z ktorých sa dá firma prevziať migračným kódom (rovnaké ako na serveri). */
const STAVY_PRE_MIGRACIU = new Set(["cudzi_poskytovatel", "chyba", "zamietnuta"]);

const kedy = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString("sk-SK", { dateStyle: "short", timeStyle: "short" }) : "—";

/**
 * Stránkovanie jednej tabuľky na klientovi: predvolene 15 na stranu, na výber
 * 15/50/200/Všetky (Tony 1. 1. 2027). Každá tabuľka má vlastnú stranu aj počet.
 * Zmena hľadania alebo filtra (`reset`) vráti tabuľku na prvú stranu.
 */
function useStrankaTabulky(kluc: string, pocet: number, reset = "") {
  const [stranaStav, setStrana] = useState(1);
  const [pageSize, setPageSize] = useStoredPageSize(kluc);
  useEffect(() => setStrana(1), [reset]);
  // Po zúžení zoznamu neostať na strane, ktorá už neexistuje.
  const strana = Math.min(stranaStav, Math.max(1, Math.ceil(pocet / pageSize)));
  // …a orezanú stranu zapísať späť, aby ďalšie rozšírenie zoznamu neskočilo späť na starú.
  useEffect(() => {
    if (strana !== stranaStav) setStrana(strana);
  }, [strana, stranaStav]);
  const vysek = <T,>(riadky: T[]) => riadky.slice((strana - 1) * pageSize, strana * pageSize);
  const paticka =
    pocet > 0 ? (
      <ListPagination
        page={strana}
        pageSize={pageSize}
        total={pocet}
        onPageChange={setStrana}
        onPageSizeChange={(n) => {
          setPageSize(n);
          setStrana(1);
        }}
      />
    ) : null;
  return { vysek, paticka };
}

/** PDF so zoznamom firiem na eFaktúre a rozsahom služby (odosielanie / príjem). */
function PrehladPdf() {
  const stiahni = useServerFn(adminEfakturaPrehladPdfFn);
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        try {
          const { base64, nazov } = await stiahni({});
          const bajty = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
          const url = URL.createObjectURL(new Blob([bajty], { type: "application/pdf" }));
          const a = document.createElement("a");
          a.href = url;
          a.download = nazov;
          a.click();
          setTimeout(() => URL.revokeObjectURL(url), 10_000);
        } catch (e: any) {
          toast.error(e?.message ?? "PDF sa nepodarilo vytvoriť");
        } finally {
          setBusy(false);
        }
      }}
      className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-2 text-sm font-medium hover:bg-secondary disabled:opacity-50"
    >
      {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileDown className="h-4 w-4" />}
      Stiahnuť PDF — firmy na eFaktúre
    </button>
  );
}

function Page() {
  const qc = useQueryClient();
  const nacitaj = useServerFn(adminEfakturaPrehladFn);
  const zopakuj = useServerFn(adminZopakujZiadostFn);
  const prirad = useServerFn(adminPriradZiadostFn);
  const schval = useServerFn(adminSchvalZiadostFn);
  const zamietni = useServerFn(adminZamietniZiadostFn);
  const zapni = useServerFn(adminZapniWebhookyFn);
  const zmaz = useServerFn(adminZmazWebhookFn);
  const [priradenie, setPriradenie] = useState<Record<string, string>>({});

  const { data, isLoading } = useQuery({
    queryKey: ["admin-efaktura"],
    queryFn: () => nacitaj({}),
  });
  const obnov = () => qc.invalidateQueries({ queryKey: ["admin-efaktura"] });

  const lf = useListFilters();
  const navigate = useNavigate();
  const filter: FilterEfaktury = {
    q: lf.q,
    sekcia: lf.filter("sekcia"),
    stav: lf.filter("stav"),
    priradenie: lf.filter("priradenie"),
    webhook: lf.filter("webhook"),
    od: lf.filter("datum_od"),
    do: lf.filter("datum_do"),
  };
  const resetKluc = JSON.stringify(filter);
  // Políčko hľadania píše do adresy s krátkym oneskorením, nie pri každom písmene.
  const [hladanie, setHladanie] = useState(lf.q);
  const zapisane = useRef(lf.q);
  // Adresa sa zmenila zvonka (späť, odkaz, Vyčistiť) — nie naším zápisom počas písania.
  useEffect(() => {
    if (lf.q !== zapisane.current) {
      zapisane.current = lf.q;
      setHladanie(lf.q);
    }
  }, [lf.q]);
  useEffect(() => {
    const novy = hladanie.trim() ? hladanie : "";
    if (novy === zapisane.current) return;
    const t = setTimeout(() => {
      zapisane.current = novy;
      lf.setQ(novy);
    }, 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hladanie]);

  const vyber = useMemo(
    () => ({
      ziadosti: filtrujZiadosti(data?.ziadosti ?? [], filter, (s) => STAVY[s]?.text ?? s),
      odosielanie: filtrujOdosielanie(data?.odosielanie ?? [], filter),
      odmietnute: filtrujOdmietnute(data?.odmietnute ?? [], filter, (d) => DOVODY[d] ?? d),
      webhooky: filtrujWebhooky(data?.webhooky ?? [], filter),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data, resetKluc],
  );
  /** „X z Y“ len pri tabuľke, ktorú zapnutý filter naozaj zužuje; pri strope servera aj upozornenie. */
  const pocetZ = (sekcia: SekciaEfaktury, zobrazene: number, vsetky: number) =>
    zuzujeSekciu(filter, sekcia) ? (
      <>
        <span className="ml-2 text-xs font-normal text-muted-foreground tabular-nums">
          {zobrazene} z {vsetky}
        </span>
        {vsetky >= STROP_EFAKTURY[sekcia] && (
          <span className="mt-0.5 block text-xs font-normal text-amber-800">
            Zobrazuje sa len posledných {STROP_EFAKTURY[sekcia]} — staršie záznamy hľadanie nevidí.
          </span>
        )}
      </>
    ) : null;

  const strZiadosti = useStrankaTabulky(
    "admin-efaktura-ziadosti",
    vyber.ziadosti.length,
    resetKluc,
  );
  const strOdmietnute = useStrankaTabulky(
    "admin-efaktura-odmietnute",
    vyber.odmietnute.length,
    resetKluc,
  );
  const strWebhooky = useStrankaTabulky(
    "admin-efaktura-webhooky",
    vyber.webhooky.length,
    resetKluc,
  );

  const akcia = useMutation({
    mutationFn: async (f: () => Promise<unknown>) => f(),
    onSuccess: () => {
      toast.success("Hotovo");
      obnov();
    },
    onError: (e: any) => toast.error(e?.message ?? "Nepodarilo sa"),
  });

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold">eFaktúra</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Firmy, ktoré si na Portáli finančnej správy vybrali Faktero, a odbery udalostí od
            ePoštáka.
          </p>
        </div>
        <PrehladPdf />
      </div>

      {data?.suhrn && (
        <div className="grid gap-3 sm:grid-cols-2" data-suhrn-efaktur>
          {(
            [
              ["Odoslané eFaktúry", data.suhrn.odoslane, Send],
              ["Prijaté eFaktúry", data.suhrn.prijate, CheckCircle2],
            ] as const
          ).map(([nazov, s, Ikona]) => (
            <div key={nazov} className="rounded-lg border border-border bg-card p-4">
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Ikona className="h-4 w-4" /> {nazov}
              </div>
              <div className="mt-1 text-2xl font-semibold tabular-nums">{s.pocet}</div>
              <div className="mt-1 text-sm tabular-nums">
                {s.sumy.length
                  ? s.sumy
                      .map((x) =>
                        x.suma.toLocaleString("sk-SK", { style: "currency", currency: x.mena }),
                      )
                      .join(" · ")
                  : "—"}
              </div>
              {"neuspesne" in s && s.neuspesne > 0 && (
                <div className="mt-1 text-xs text-muted-foreground">
                  Nedoručené (len zamietnuté pokusy): {s.neuspesne}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {data && (
        <div className="grid gap-3 sm:grid-cols-3">
          <Stav
            ok={data.nastavene.pdsTajomstvo}
            ano="Tajomstvo webhooku FS je nastavené"
            nie="Chýba EFAKTURA_PDS_SECRET — webhook FS odmieta všetko (401)"
          />
          <Stav
            ok={data.nastavene.epostakProdukcia}
            ano="ePošták beží v produkcii"
            nie="ePošták je v pieskovisku (EPOSTAK_ENV=sandbox)"
          />
          <div className="rounded-lg border border-border bg-card p-3 text-xs text-muted-foreground">
            Adresa pre FS: <code>https://www.faktero.sk/api/public/efaktura/pds</code>
            <br />
            Adresa pre ePoštáka: <code>…/api/public/efaktura/epostak</code>
          </div>
        </div>
      )}

      <div data-efaktura-filtre>
        <LogsToolbar
          search={hladanie}
          onSearchChange={setHladanie}
          searchPlaceholder="Hľadať firmu, DIČ, IČO (priradené), e-mail, Peppol ID, ePošták ID…"
          selects={[
            {
              label: "Sekcia",
              value: filter.sekcia,
              onChange: (v) => lf.setFilter("sekcia", v),
              options: [{ value: "", label: "Všetky" }, ...SEKCIE_EFAKTURY],
            },
            {
              label: "Stav žiadosti FS",
              value: filter.stav,
              onChange: (v) => lf.setFilter("stav", v),
              options: [
                { value: "", label: "Všetky" },
                ...Object.entries(STAVY).map(([value, s]) => ({ value, label: s.text })),
              ],
            },
            {
              label: "Vo Fakteri",
              value: filter.priradenie,
              onChange: (v) => lf.setFilter("priradenie", v),
              options: [
                { value: "", label: "Všetky" },
                { value: "ano", label: "Priradená k firme" },
                { value: "nie", label: "Nepriradená" },
              ],
            },
            {
              label: "Webhook",
              value: filter.webhook,
              onChange: (v) => lf.setFilter("webhook", v),
              options: [
                { value: "", label: "Všetky" },
                { value: "aktivny", label: "Aktívny" },
                { value: "chyba", label: "S chybou" },
              ],
            },
          ]}
          dateFrom={filter.od}
          dateTo={filter.do}
          onDateFromChange={(v) => lf.setFilter("datum_od", v)}
          onDateToChange={(v) => lf.setFilter("datum_do", v)}
          onReset={() => {
            setHladanie("");
            // Jedným krokom — dve navigácie za sebou by si prepísali adresu.
            void navigate({ to: ".", search: {}, replace: true } as any);
          }}
        />
        <p className="mt-1.5 text-xs text-muted-foreground">
          Obdobie: prijatie žiadosti, vytvorenie „len odosielania“, pri webhookoch posledná udalosť.
          Stav žiadosti a „Vo Fakteri“ zužujú len žiadosti z FS, „Webhook“ len webhooky. IČO nájde
          len firmy priradené vo Fakteri (FS posiela iba DIČ); ID firmy hľadaj celým UUID alebo
          aspoň jeho prvými 8 znakmi.
        </p>
      </div>

      {sekciaViditelna(filter, "ziadosti") && (
        <section>
          <h2 className="mb-3 text-lg font-semibold">
            Žiadosti z Portálu FS
            {pocetZ("ziadosti", vyber.ziadosti.length, data?.ziadosti.length ?? 0)}
          </h2>
          {isLoading ? (
            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
          ) : !data?.ziadosti.length ? (
            <p className="rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
              Zatiaľ žiadna firma si Faktero na Portáli FS nevybrala.
            </p>
          ) : !vyber.ziadosti.length ? (
            <NicNenaslo />
          ) : (
            <div className="overflow-x-auto rounded-lg border border-border">
              <table className="w-full min-w-[56rem] text-sm">
                <thead className="bg-muted/40 text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th className="p-3">Prijaté</th>
                    <th className="p-3">Firma z FS</th>
                    <th className="p-3">Kontakt</th>
                    <th className="p-3">Stav</th>
                    <th className="p-3">Vo Fakteri</th>
                    <th className="p-3">
                      <span className="sr-only">Akcie</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {strZiadosti.vysek(vyber.ziadosti).map((z) => (
                    <tr key={z.id} className="border-t border-border align-top">
                      <td className="p-3 whitespace-nowrap">{kedy(z.prijate_at)}</td>
                      <td className="p-3">
                        <div className="font-medium">{z.nazov ?? "—"}</div>
                        <div className="text-xs text-muted-foreground">
                          DIČ {z.dic}
                          {z.ico ? ` · IČO ${z.ico}` : ""}
                        </div>
                        {z.peppol_id && (
                          <div className="text-xs text-muted-foreground">{z.peppol_id}</div>
                        )}
                      </td>
                      <td className="p-3 text-xs">
                        <div>{z.email ?? "—"}</div>
                        <div>{z.telefon ?? ""}</div>
                      </td>
                      <td className="p-3">
                        <span
                          className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${STAVY[z.stav]?.cls ?? ""}`}
                        >
                          {STAVY[z.stav]?.text ?? z.stav}
                        </span>
                        {z.chyba && (
                          <div className="mt-1 max-w-xs text-xs text-rose-700">{z.chyba}</div>
                        )}
                        {z.cudzi_poskytovatel && (
                          <div className="mt-1 max-w-xs text-xs font-medium">
                            Firma je u: {z.cudzi_poskytovatel}
                          </div>
                        )}
                        {z.migracia_bezi && (
                          <div className="mt-1 max-w-xs text-xs text-amber-800">
                            Prevzatie migračným kódom beží (spustené {kedy(z.migracia_at)})
                          </div>
                        )}
                        {!z.podpis_overeny && (
                          <div className="mt-1 max-w-xs text-xs text-muted-foreground">
                            Podpis neoverený · {z.via ? `prišla cez ${z.via}` : "bez hlavičky Via"}
                          </div>
                        )}
                        <div className="mt-1 text-xs text-muted-foreground">
                          pokusov: {z.pokusov}
                        </div>
                      </td>
                      <td className="p-3 text-xs">
                        {z.firma ? (
                          z.firma
                        ) : (
                          <div className="flex gap-1">
                            <input
                              placeholder="id firmy"
                              value={priradenie[z.id] ?? ""}
                              onChange={(e) =>
                                setPriradenie((p) => ({ ...p, [z.id]: e.target.value }))
                              }
                              className="w-40 rounded border border-input bg-background px-2 py-1"
                            />
                            <button
                              onClick={() =>
                                akcia.mutate(() =>
                                  prirad({
                                    data: { id: z.id, company_id: (priradenie[z.id] ?? "").trim() },
                                  }),
                                )
                              }
                              className="rounded border border-border px-2 py-1 hover:bg-secondary"
                            >
                              Priradiť
                            </button>
                          </div>
                        )}
                        {z.pozvanka_odoslana_at && (
                          <div className="mt-1 text-muted-foreground">
                            pozvánka {kedy(z.pozvanka_odoslana_at)}
                          </div>
                        )}
                      </td>
                      <td className="p-3">
                        {z.stav === "na_schvalenie" && (
                          <div className="flex flex-col gap-1">
                            <button
                              onClick={() => akcia.mutate(() => schval({ data: { id: z.id } }))}
                              className="rounded bg-primary px-2 py-1 text-xs font-medium text-primary-foreground hover:opacity-90"
                            >
                              Schváliť
                            </button>
                            <button
                              onClick={() => akcia.mutate(() => zamietni({ data: { id: z.id } }))}
                              className="rounded border border-border px-2 py-1 text-xs hover:bg-secondary"
                            >
                              Zamietnuť
                            </button>
                          </div>
                        )}
                        {STAVY_PRE_MIGRACIU.has(z.stav) && !z.migracia_bezi && (
                          <Prevzatie
                            ziadost={z}
                            smie={Boolean(data?.smieMigrovat)}
                            poHotove={obnov}
                          />
                        )}
                        {z.stav === "cudzi_poskytovatel" && (
                          <LenOdosielanie
                            ziadost={z}
                            odosielanie={
                              data?.odosielanie.find(
                                (o) =>
                                  o.pds_ziadost_id === z.id ||
                                  (z.company_id && o.company_id === z.company_id),
                              ) ?? null
                            }
                            smie={Boolean(data?.smieMigrovat)}
                            poHotove={obnov}
                          />
                        )}
                        {z.ma_token && z.stav !== "registrovana" && z.stav !== "na_schvalenie" && (
                          <button
                            onClick={() => akcia.mutate(() => zopakuj({ data: { id: z.id } }))}
                            className="inline-flex items-center gap-1 rounded border border-border px-2 py-1 text-xs hover:bg-secondary"
                          >
                            <RefreshCw className="h-3.5 w-3.5" /> Zopakovať
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {strZiadosti.paticka}
        </section>
      )}

      {sekciaViditelna(filter, "odosielanie") && (
        <OdosielanieSekcia
          riadky={vyber.odosielanie}
          vsetkych={data?.odosielanie.length ?? 0}
          pocetZ={pocetZ}
          reset={resetKluc}
          webhook={data?.onboardingWebhook ?? null}
          smie={Boolean(data?.smieMigrovat)}
          poHotove={obnov}
        />
      )}

      {sekciaViditelna(filter, "odmietnute") && (
        <section>
          <h2 className="mb-1 text-lg font-semibold">
            Odmietnuté žiadosti FS
            {pocetZ("odmietnute", vyber.odmietnute.length, data?.odmietnute.length ?? 0)}
          </h2>
          <p className="mb-3 text-xs text-muted-foreground">
            Žiadosti, ktoré Faktero neprijalo. Údaje firiem pri zlom podpise sú neoverené — FS treba
            požiadať o opätovné zaslanie, alebo firma vyberie Faktero na portáli znova.
          </p>
          {!data?.odmietnute.length ? (
            <p className="rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
              Žiadna odmietnutá žiadosť.
            </p>
          ) : !vyber.odmietnute.length ? (
            <NicNenaslo />
          ) : (
            <div className="overflow-x-auto rounded-lg border border-border">
              <table className="w-full min-w-[48rem] text-sm">
                <thead className="bg-muted/40 text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th className="p-3">Kedy</th>
                    <th className="p-3">Dôvod</th>
                    <th className="p-3">Firmy v žiadosti</th>
                    <th className="p-3">IP</th>
                  </tr>
                </thead>
                <tbody>
                  {strOdmietnute.vysek(vyber.odmietnute).map((o) => (
                    <tr key={o.id} className="border-t border-border align-top">
                      <td className="p-3 whitespace-nowrap">{kedy(o.prijate_at)}</td>
                      <td className="p-3">
                        <div className="font-medium text-rose-700">
                          {DOVODY[o.dovod] ?? o.dovod}
                        </div>
                        {o.chyba && (
                          <div className="mt-1 max-w-sm text-xs text-muted-foreground">
                            {o.chyba}
                          </div>
                        )}
                      </td>
                      <td className="p-3 text-xs">
                        {o.firmy.length ? (
                          o.firmy.map((f, i) => (
                            <div key={i}>
                              <span className="font-medium">{f.nazov ?? "—"}</span> · DIČ {f.dic}
                              {f.email ? ` · ${f.email}` : ""}
                              {f.telefon ? ` · ${f.telefon}` : ""}
                            </div>
                          ))
                        ) : (
                          <span className="text-muted-foreground">neznáme</span>
                        )}
                        {!o.overene && o.firmy.length > 0 && (
                          <div className="mt-1 text-muted-foreground">neoverené</div>
                        )}
                      </td>
                      <td className="p-3 text-xs text-muted-foreground">{o.ip ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {strOdmietnute.paticka}
        </section>
      )}

      {sekciaViditelna(filter, "webhooky") && (
        <section>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-semibold">
              Webhooky ePoštáka
              {pocetZ("webhooky", vyber.webhooky.length, data?.webhooky.length ?? 0)}
            </h2>
            <button
              onClick={() => akcia.mutate(() => zapni({}))}
              className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-1.5 text-sm hover:bg-secondary"
            >
              <Webhook className="h-4 w-4" /> Zapnúť chýbajúce
            </button>
          </div>
          {!data?.webhooky.length ? (
            <p className="rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
              Žiadna firma zatiaľ nemá odber udalostí. Doklady dorovnáva nočná úloha.
            </p>
          ) : !vyber.webhooky.length ? (
            <NicNenaslo />
          ) : (
            <div className="overflow-x-auto rounded-lg border border-border">
              <table className="w-full min-w-[48rem] text-sm">
                <thead className="bg-muted/40 text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th className="p-3">Firma</th>
                    <th className="p-3">Stav</th>
                    <th className="p-3">Posledná udalosť</th>
                    <th className="p-3">
                      <span className="sr-only">Akcie</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {strWebhooky.vysek(vyber.webhooky).map((w) => (
                    <tr key={w.company_id} className="border-t border-border align-top">
                      <td className="p-3">
                        <div className="font-medium">{w.firma ?? w.company_id}</div>
                        <div className="text-xs text-muted-foreground">
                          {w.ico ? `IČO ${w.ico} · ` : ""}ePošták {w.epostak_firm_id}
                        </div>
                      </td>
                      <td className="p-3 text-xs">
                        {w.stav === "aktivny" ? (
                          <span className="text-emerald-700">aktívny</span>
                        ) : (
                          <span className="text-rose-700">{w.chyba ?? "chyba"}</span>
                        )}
                      </td>
                      <td className="p-3 text-xs">{kedy(w.posledna_udalost_at)}</td>
                      <td className="p-3">
                        <button
                          onClick={() =>
                            akcia.mutate(() => zmaz({ data: { company_id: w.company_id } }))
                          }
                          className="rounded border border-border px-2 py-1 text-xs hover:bg-secondary"
                        >
                          Zmazať záznam
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {strWebhooky.paticka}
        </section>
      )}
    </div>
  );
}

function NicNenaslo() {
  return (
    <p className="rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
      Hľadaniu a filtrom nezodpovedá žiadny riadok.
    </p>
  );
}

/**
 * Prevzatie firmy od iného poskytovateľa migračným kódom. Kód drží len toto
 * políčko (type=password) — po odoslaní sa vymaže; späť zo servera nikdy nepríde.
 */
function Prevzatie({
  ziadost,
  smie,
  poHotove,
}: {
  ziadost: ZiadostFsAdmin;
  smie: boolean;
  poHotove: () => void;
}) {
  const migruj = useServerFn(adminMigrujZiadostFn);
  const [kod, setKod] = useState("");
  const [bezi, setBezi] = useState(false);
  const meno = ziadost.nazov ?? `DIČ ${ziadost.dic}`;

  const prevezmi = async () => {
    if (!kod.trim()) return toast.error("Zadaj migračný kód.");
    const ok = await potvrd(
      `Prevziať ${meno} od ${ziadost.cudzi_poskytovatel ?? "súčasného poskytovateľa"}? ` +
        "Po prevzatí budú eFaktúry firmy chodiť do Faktera a u pôvodného poskytovateľa sa firma odpojí.",
      { potvrdit: "Prevziať firmu" },
    );
    if (!ok) return;
    setBezi(true);
    try {
      const r = await migruj({ data: { id: ziadost.id, kod } });
      setKod("");
      if (r.stav === "registrovana")
        toast.success(`${meno} je prevzatá — eFaktúry idú cez Faktero.`);
      else if (r.bezi)
        toast.info("Prevzatie beží u ePoštáka — výsledok príde e-mailom a ukáže sa tu.");
      else toast.error(r.chyba ?? "Prevzatie neprešlo.");
    } catch (e: any) {
      toast.error(e?.message ?? "Nepodarilo sa");
    } finally {
      setBezi(false);
      poHotove();
    }
  };

  if (!smie) {
    return (
      <p className="mb-2 max-w-[16rem] text-xs text-muted-foreground">
        Prevziať firmu migračným kódom smie len superadmin.
      </p>
    );
  }
  return (
    <form
      className="mb-2 flex w-64 flex-col gap-1"
      onSubmit={(e) => {
        e.preventDefault();
        void prevezmi();
      }}
    >
      <label className="text-xs font-medium" htmlFor={`kod-${ziadost.id}`}>
        Migračný kód
      </label>
      <input
        id={`kod-${ziadost.id}`}
        type="password"
        autoComplete="off"
        spellCheck={false}
        value={kod}
        onChange={(e) => setKod(e.target.value)}
        className="rounded border border-input bg-background px-2 py-1 text-xs"
      />
      <p className="text-[11px] leading-snug text-muted-foreground">
        Kód vydá firme jej súčasný poskytovateľ a firma ho pošle nám. Po prevzatí jej eFaktúry
        chodia do Faktera a u pôvodného poskytovateľa sa odpojí.
      </p>
      <button
        type="submit"
        disabled={bezi || !kod.trim()}
        className="inline-flex items-center justify-center gap-1 rounded bg-primary px-2 py-1 text-xs font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50"
      >
        {bezi ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
        ) : (
          <ArrowRightLeft className="h-3.5 w-3.5" />
        )}
        Prevziať firmu
      </button>
    </form>
  );
}

/**
 * „Len odosielanie“ pri firme, ktorú v Peppole drží iný poskytovateľ:
 * onboarding send_only v Enterprise API ePoštáka. Príjem ostáva u neho.
 */
function LenOdosielanie({
  ziadost,
  odosielanie,
  smie,
  poHotove,
}: {
  ziadost: ZiadostFsAdmin;
  odosielanie: OdosielanieAdmin | null;
  smie: boolean;
  poHotove: () => void;
}) {
  const zapni = useServerFn(adminLenOdosielanieFn);
  const [bezi, setBezi] = useState(false);
  const meno = ziadost.nazov ?? `DIČ ${ziadost.dic}`;
  const prijemU = ziadost.cudzi_poskytovatel ?? "súčasného poskytovateľa";

  if (odosielanie && odosielanie.stav !== "zamietnuta" && odosielanie.stav !== "chyba") {
    return <StavOdosielania o={odosielanie} />;
  }

  const spusti = async () => {
    const ok = await potvrd(
      `Zapnúť pre ${meno} len odosielanie eFaktúr z Faktera? ` +
        `Príjem eFaktúr ostáva u ${prijemU} — prijaté faktúry ani odpovede odberateľov (Invoice Response) Faktero neuvidí. ` +
        "Firma potom musí na portáli Finančnej správy znova vybrať ePošťák ako poštára na odosielanie a potvrdiť prepojenie v e-maile, ktorý jej príde.",
      { potvrdit: "Len odosielanie" },
    );
    if (!ok) return;
    setBezi(true);
    try {
      const r = await zapni({ data: { id: ziadost.id, relationship_mode: "managed_service" } });
      if (r.stav === "active") toast.success(`${meno} môže odosielať eFaktúry z Faktera.`);
      else if (r.stav === "chyba" || r.stav === "zamietnuta")
        toast.error(r.chyba ?? "Nepodarilo sa.");
      else
        toast.info(
          r.clientMessage ?? "Žiadosť vytvorená — firma musí dokončiť kroky na portáli FS.",
        );
    } catch (e: any) {
      toast.error(e?.message ?? "Nepodarilo sa");
    } finally {
      setBezi(false);
      poHotove();
    }
  };

  if (!smie) {
    return (
      <p className="mb-2 max-w-[16rem] text-xs text-muted-foreground">
        Len odosielanie smie zapnúť len superadmin.
      </p>
    );
  }
  return (
    <div className="mt-2 flex w-64 flex-col gap-1 border-t border-border pt-2">
      {odosielanie && <StavOdosielania o={odosielanie} />}
      <p className="text-[11px] leading-snug text-muted-foreground">
        Firma ostane prijímať u {prijemU}; z Faktera bude len odosielať. V SMP sa nič nemení.
        Odosielanie platí Faktero (managed_service).
      </p>
      <button
        type="button"
        onClick={() => void spusti()}
        disabled={bezi || !ziadost.company_id}
        title={ziadost.company_id ? undefined : "Najprv priraď firmu vo Fakteri"}
        className="inline-flex items-center justify-center gap-1 rounded border border-primary px-2 py-1 text-xs font-medium text-primary hover:bg-primary/5 disabled:opacity-50"
      >
        {bezi ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
        Len odosielanie
      </button>
    </div>
  );
}

function StavOdosielania({ o }: { o: OdosielanieAdmin }) {
  return (
    <div className="mb-1 max-w-[16rem] text-xs">
      <span
        className={`inline-flex rounded-full px-2 py-0.5 font-medium ${STAVY_ODOSIELANIA[o.stav]?.cls ?? ""}`}
      >
        Len odosielanie: {STAVY_ODOSIELANIA[o.stav]?.text ?? o.stav}
      </span>
      {o.next_action && DALSI_KROK[o.next_action] && (
        <div className="mt-1 text-muted-foreground">{DALSI_KROK[o.next_action]}</div>
      )}
      {o.chyba && <div className="mt-1 text-rose-700">{o.chyba}</div>}
      {o.kluc_chyba && <div className="mt-1 text-amber-800">{o.kluc_chyba}</div>}
    </div>
  );
}

function OdosielanieSekcia({
  riadky,
  vsetkych,
  pocetZ,
  reset,
  webhook,
  smie,
  poHotove,
}: {
  /** Riadky po hľadaní a filtroch. */
  riadky: OdosielanieAdmin[];
  /** Počet pred filtrovaním — prázdny stav „žiadna firma“ vs. „nič sa nenašlo“. */
  vsetkych: number;
  pocetZ: (sekcia: "odosielanie", zobrazene: number, vsetky: number) => ReactNode;
  reset: string;
  webhook: { nastaveny: boolean; url: string | null; chyba: string | null } | null;
  smie: boolean;
  poHotove: () => void;
}) {
  const obnovFn = useServerFn(adminObnovOdosielanieFn);
  const webhookFn = useServerFn(adminNastavOnboardingWebhookFn);
  const [bezi, setBezi] = useState<string | null>(null);
  const strana = useStrankaTabulky("admin-efaktura-len-odosielanie", riadky.length, reset);

  const spusti = async (id: string, f: () => Promise<unknown>, hotovo: string) => {
    setBezi(id);
    try {
      await f();
      toast.success(hotovo);
    } catch (e: any) {
      toast.error(e?.message ?? "Nepodarilo sa");
    } finally {
      setBezi(null);
      poHotove();
    }
  };

  const nastavWebhook = async (znova: boolean) => {
    const ok = await potvrd(
      znova
        ? "Zmazať onboarding webhook u ePoštáka a založiť ho nanovo? Vznikne nové tajomstvo, staré prestane platiť."
        : "Nastaviť u ePoštáka partnerský onboarding webhook na adresu Faktera (…/api/public/efaktura/epostak)?",
      { potvrdit: znova ? "Vytvoriť nanovo" : "Nastaviť webhook" },
    );
    if (!ok) return;
    await spusti(
      "webhook",
      () => webhookFn({ data: { znova } }),
      "Webhook onboardingu je nastavený.",
    );
  };

  return (
    <section>
      <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">
          Len odosielanie{pocetZ("odosielanie", riadky.length, vsetkych)}
        </h2>
        {smie && (
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => void nastavWebhook(false)}
              disabled={bezi === "webhook"}
              className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-1.5 text-sm hover:bg-secondary disabled:opacity-50"
            >
              <Webhook className="h-4 w-4" />{" "}
              {webhook?.nastaveny ? "Obnoviť webhook" : "Nastaviť webhook"}
            </button>
            {webhook?.nastaveny && (
              <button
                onClick={() => void nastavWebhook(true)}
                disabled={bezi === "webhook"}
                className="rounded-md border border-border px-3 py-1.5 text-sm hover:bg-secondary disabled:opacity-50"
              >
                Vytvoriť nanovo
              </button>
            )}
          </div>
        )}
      </div>
      <p className="mb-3 text-xs text-muted-foreground">
        Firmy, ktoré prijímajú eFaktúry u iného poskytovateľa a z Faktera len odosielajú (onboarding
        „iba odosielanie“ u ePoštáka). Stav prichádza webhookom onboarding.* a dopytuje ho aj cron.{" "}
        {webhook?.nastaveny ? (
          <span className="text-emerald-700">Webhook onboardingu je nastavený.</span>
        ) : (
          <span className="text-amber-800">
            Webhook onboardingu nie je nastavený — stav sa len dopytuje.
          </span>
        )}
        {webhook?.chyba && <span className="ml-1 text-rose-700">{webhook.chyba}</span>}
      </p>
      {!vsetkych ? (
        <p className="rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
          Žiadna firma zatiaľ nemá len odosielanie.
        </p>
      ) : !riadky.length ? (
        <NicNenaslo />
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full min-w-[48rem] text-sm">
            <thead className="bg-muted/40 text-left text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="p-3">Firma</th>
                <th className="p-3">Stav</th>
                <th className="p-3">Príjem u</th>
                <th className="p-3">Kľúč firmy</th>
                <th className="p-3">
                  <span className="sr-only">Akcie</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {strana.vysek(riadky).map((o) => (
                <tr key={o.company_id} className="border-t border-border align-top">
                  <td className="p-3">
                    <div className="font-medium">{o.firma ?? o.company_id}</div>
                    <div className="text-xs text-muted-foreground">
                      DIČ {o.dic}
                      {o.ico ? ` · IČO ${o.ico}` : ""}
                    </div>
                    <div className="text-xs text-muted-foreground">{o.contact_email ?? ""}</div>
                    <div className="text-xs text-muted-foreground">
                      {o.relationship_mode === "managed_service" ? "platí Faktero" : "platí firma"}
                      {o.payer_mode ? ` · ${o.payer_mode}` : ""}
                    </div>
                  </td>
                  <td className="p-3">
                    <StavOdosielania o={o} />
                    {o.client_message_sk && (
                      <div className="mt-1 max-w-xs text-xs text-muted-foreground">
                        ePošták: {o.client_message_sk}
                      </div>
                    )}
                    <div className="mt-1 text-xs text-muted-foreground">
                      vytvorená {kedy(o.vytvorene_at)}
                      {o.aktivovane_at ? ` · aktívna od ${kedy(o.aktivovane_at)}` : ""}
                    </div>
                  </td>
                  <td className="p-3 text-xs">{o.prijem_poskytovatel ?? "—"}</td>
                  <td className="p-3 text-xs">
                    {o.ma_kluc ? (
                      <span className="text-emerald-700">uložený</span>
                    ) : o.stav === "active" ? (
                      <span className="text-amber-800">chýba — hlavný kľúč + X-Firm-Id</span>
                    ) : (
                      "—"
                    )}
                    {o.epostak_firm_id && (
                      <div className="text-muted-foreground">ePošták {o.epostak_firm_id}</div>
                    )}
                  </td>
                  <td className="p-3">
                    <button
                      onClick={() =>
                        void spusti(
                          o.company_id,
                          () => obnovFn({ data: { company_id: o.company_id } }),
                          "Stav obnovený.",
                        )
                      }
                      disabled={bezi === o.company_id}
                      className="inline-flex items-center gap-1 rounded border border-border px-2 py-1 text-xs hover:bg-secondary disabled:opacity-50"
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 ${bezi === o.company_id ? "animate-spin" : ""}`}
                      />{" "}
                      Obnoviť stav
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {strana.paticka}
    </section>
  );
}

const DOVODY: Record<string, string> = {
  bez_tajomstva: "Chýbal verifikačný údaj FS (401)",
  zly_podpis: "Podpis nesedí (401)",
  zly_obsah: "Nezrozumiteľný obsah (400)",
  chyba_servera: "Chyba pri zápise (500)",
};

function Stav({ ok, ano, nie }: { ok: boolean; ano: string; nie: string }) {
  return (
    <div
      className={`flex items-start gap-2 rounded-lg border p-3 text-sm ${ok ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-amber-200 bg-amber-50 text-amber-900"}`}
    >
      {ok ? (
        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
      ) : (
        <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
      )}
      <span>{ok ? ano : nie}</span>
    </div>
  );
}
