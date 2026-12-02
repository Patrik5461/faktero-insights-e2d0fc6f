import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { formatujCislo } from "@/lib/faktero/mena";
import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { getActiveCompanyId } from "@/lib/faktero/active-company";
import { PageHeader, PageBody } from "@/components/faktero/AppShell";
import { Plus, Pencil, Trash2, Car, Map as MapIcon } from "lucide-react";
import { toast } from "sonner";
import {
  formatDuration,
  formatSpeed,
  jeSukromna,
  sourceLabel,
  ucelNaZobrazenie,
} from "@/lib/faktero/trip-format";
import { MapaTrasy } from "@/components/faktero/MapaTrasy";
import { useServerFn } from "@tanstack/react-start";
import { trasaMedziBodmi } from "@/lib/faktero/trasa.server";
import { gpsZapisZaradenie } from "@/lib/faktero/gps.functions";
import { BulkBar, ConfirmDialog, EmptyState } from "@/components/faktero/ListControls";
import { StavOdznak } from "@/components/faktero/web/Stav";
import { NacitavanieStav } from "@/components/faktero/web/StavyObsahu";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { datumNaDoklade } from "@/lib/faktero/faktura-jazyk";
import { useT } from "@/lib/i18n/useT";
import { KlikatelnyRiadok } from "@/components/faktero/KlikatelnyRiadok";
import { useKlikNaRiadok } from "@/hooks/useKlikNaRiadok";
import { useListFilters, zoznamSearch, type ListSearch } from "@/hooks/useListFilters";
import { useStrankovanie } from "@/hooks/useStrankovanie";
import { cn } from "@/lib/utils";
import { Kopirovatelne } from "@/components/faktero/Kopirovat";
import { preloz } from "@/lib/i18n/jazyk";
import { useMozeUpravovat } from "@/lib/faktero/use-opravnenia";

export const Route = createFileRoute("/_authenticated/jazdy/")({
  head: ({ match }) => ({ meta: [{ title: preloz(match.context.jazyk, "Kniha jázd — Faktero") }] }),
  validateSearch: (s: Record<string, unknown>): { vehicle_id?: string } & ListSearch => ({
    ...zoznamSearch(s),
    vehicle_id: typeof s.vehicle_id === "string" && s.vehicle_id ? s.vehicle_id : undefined,
  }),
  component: TripsPage,
});

type Trip = {
  id: string;
  trip_date: string;
  driver_name: string | null;
  start_location: string | null;
  end_location: string | null;
  purpose: string | null;
  customer_name: string | null;
  job_id: string | null;
  distance_km: number;
  vehicle_id: string;
  note: string | null;
  duration_seconds: number | null;
  average_speed_kmh: number | null;
  max_speed_kmh: number | null;
  raw_provider_data: any;
  external_source: string | null;
  classification: string | null;
  route: string | null;
};

/**
 * Začiatok a koniec jazdy zo surových dát Commandera.
 *
 * Commander skutočne prejdenú trasu neposiela — pole `waypoints` je v jeho
 * odpovedi vždy prázdne (overené na 3 209 jazdách). Má ale presné súradnice
 * začiatku a konca, takže sa aspoň dá ukázať, kde jazda začala a skončila.
 */
function koncoveBody(r: Trip): { odkial: Bod; kam: Bod } | null {
  if (r.route) return null;
  const d = r.raw_provider_data;
  if (!d) return null;
  const c = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : null);
  const a = { lat: c(d.latStart), lng: c(d.lonStart) };
  const b = { lat: c(d.latStop), lng: c(d.lonStop) };
  if (a.lat == null || a.lng == null || b.lat == null || b.lng == null) return null;
  // Jazda, ktorá skončila tam, kde začala, nemá čo kresliť.
  if (a.lat === b.lat && a.lng === b.lng) return null;
  return { odkial: a as Bod, kam: b as Bod };
}

type Bod = { lat: number; lng: number };

/** Koľko jázd sa načíta naraz. */
const DAVKA = 500;

function TripsPage() {
  const { t } = useT();
  // J-14: rola s „Len čítať“ nevidí akcie, ktoré by RLS odmietla.
  const smieUpravovat = useMozeUpravovat("jazdy");
  const { vehicle_id } = Route.useSearch();
  const navigate = useNavigate({ from: "/jazdy/" });
  const klik = useKlikNaRiadok();
  const [rows, setRows] = useState<Trip[]>([]);
  const [vehicleList, setVehicleList] = useState<
    Array<{ id: string; name: string; license_plate: string | null }>
  >([]);
  const [loading, setLoading] = useState(true);
  // Kniha jázd je účtovný záznam, takže sa nesmie ticho končiť na strope. Načítava
  // sa po dávkach a vedľa nich je vidno, koľko jázd firma naozaj má.
  const [limit, setLimit] = useState(DAVKA);
  const [spolu, setSpolu] = useState<number | null>(null);
  const [trasa, setTrasa] = useState<Trip | null>(null);
  // Výber na hromadné mazanie. Drží sa v mape podľa id, nie poľom — pri
  // päťsto načítaných jazdách je preklikávanie zoznamom zbytočne pomalé.
  const [vybrane, setVybrane] = useState<Record<string, boolean>>({});
  const [potvrdenie, setPotvrdenie] = useState(false);
  /*
    Navrhnutá trasa pre jazdy, ktoré si vlastnú nenesú (Commander). Drží sa
    podľa id jazdy, aby sa tá istá cesta nepýtala pri každom otvorení znova.
  */
  const [navrhy, setNavrhy] = useState<Record<string, string>>({});
  const [navrhujem, setNavrhujem] = useState(false);
  const ziadajTrasu = useServerFn(trasaMedziBodmi);
  const zapisZaradenieDoGps = useServerFn(gpsZapisZaradenie);
  const [mazem, setMazem] = useState(false);

  async function load() {
    const cid = getActiveCompanyId();
    if (!cid) {
      setLoading(false);
      return;
    }
    setLoading(true);
    let q = supabase
      .from("trips")
      .select("*", { count: "exact" })
      .eq("company_id", cid)
      .order("trip_date", { ascending: false })
      .limit(limit);
    if (vehicle_id) q = q.eq("vehicle_id", vehicle_id);
    const [{ data: t, count }, { data: v }] = await Promise.all([
      q,
      supabase
        .from("vehicles")
        .select("id, name, license_plate")
        .eq("company_id", cid)
        .order("name"),
    ]);
    setRows((t ?? []) as any);
    setSpolu(count ?? null);
    setVehicleList((v ?? []) as any);
    setLoading(false);
  }
  useEffect(() => {
    load(); /* eslint-disable-next-line */
  }, [vehicle_id, limit]);

  // Pri prepnutí vozidla začíname zase od prvej dávky.
  useEffect(() => {
    setLimit(DAVKA);
  }, [vehicle_id]);

  const vehicles = useMemo(() => {
    const m: Record<string, { name: string; license_plate: string | null }> = {};
    vehicleList.forEach((x) => {
      m[x.id] = { name: x.name, license_plate: x.license_plate };
    });
    return m;
  }, [vehicleList]);

  const vybraneIds = useMemo(
    () => rows.filter((r) => vybrane[r.id]).map((r) => r.id),
    [rows, vybrane],
  );
  const vsetkyVybrate = rows.length > 0 && vybraneIds.length === rows.length;
  const lf = useListFilters({ pageSizeKey: "jazdy" });
  const { viditelne, stranky } = useStrankovanie(rows, lf, { reset: [vehicle_id] });

  function prepniJazdu(id: string, zapnute: boolean) {
    setVybrane((p) => ({ ...p, [id]: zapnute }));
  }

  function prepniVsetky(zapnute: boolean) {
    setVybrane(zapnute ? Object.fromEntries(rows.map((r) => [r.id, true])) : {});
  }

  async function otvorTrasu(r: Trip) {
    setTrasa(r);
    const body = koncoveBody(r);
    if (!body || navrhy[r.id]) return;
    setNavrhujem(true);
    try {
      const v = await ziadajTrasu({ data: body });
      setNavrhy((n) => ({ ...n, [r.id]: v.route }));
    } catch (e: any) {
      toast.error(e?.message ?? t("Trasu sa nepodarilo navrhnúť."));
    } finally {
      setNavrhujem(false);
    }
  }

  /** Jednu jazdu maže tá istá cesta ako hromadu — jeden dialóg, jedno hlásenie. */
  function zmazJednu(id: string) {
    setVybrane({ [id]: true });
    setPotvrdenie(true);
  }

  /**
   * Hromadné prepnutie služobná/súkromná. Rovnaká poistka ako pri mazaní:
   * `select()` povie, koľkých riadkov sa to naozaj týkalo — uzamknuté obdobie
   * alebo cudzia firma sa inak tvária ako úspech.
   */
  async function nastavZaradenie(classification: "business" | "private") {
    const cid = getActiveCompanyId();
    if (!cid || !vybraneIds.length) return;
    const { data, error } = await supabase
      .from("trips")
      .update({ classification })
      .in("id", vybraneIds)
      .eq("company_id", cid)
      .select("id");
    if (error) return toast.error(error.message);

    const zmenenych = data?.length ?? 0;
    // Jazdy z GPS, ktorého API to vie, dostanú zmenu aj u poskytovateľa.
    // V knihe jázd je už uložená — chyba zápisu späť ju nevracia.
    if (zmenenych) {
      zapisZaradenieDoGps({
        data: {
          companyId: cid,
          ids: (data ?? []).map((r) => r.id),
          sukromna: classification === "private",
        },
      }).then(
        (r) => {
          if (r.chyby)
            toast.warning(
              t("Do GPS systému sa zmenu nepodarilo zapísať pri {n} jazdách.", { n: r.chyby }),
            );
        },
        () => {},
      );
    }
    if (zmenenych === vybraneIds.length) {
      toast.success(
        classification === "private"
          ? t("Označených ako súkromné: {n}", { n: zmenenych })
          : t("Označených ako služobné: {n}", { n: zmenenych }),
      );
    } else {
      toast.warning(
        t(
          "Zmenených {n} z {spolu} — zvyšok sa zmeniť nedal, skontrolujte, či nie je obdobie uzamknuté.",
          { n: zmenenych, spolu: vybraneIds.length },
        ),
      );
    }
    setVybrane({});
    load();
  }

  async function zmazVybrate() {
    const cid = getActiveCompanyId();
    if (!cid || !vybraneIds.length) return;
    setMazem(true);
    /*
      `select()` tu nie je kozmetika: bez neho `delete()` ohlási úspech aj vtedy,
      keď riadok neprepustila politika (napríklad uzamknuté obdobie), a človek by
      si myslel, že jazdy sú preč. Takto vieme, koľkých sa to naozaj týkalo.
    */
    const { data, error } = await supabase
      .from("trips")
      .delete()
      .in("id", vybraneIds)
      .eq("company_id", cid)
      .select("id");
    setMazem(false);
    setPotvrdenie(false);
    if (error) return toast.error(error.message);

    const zmazanych = data?.length ?? 0;
    if (zmazanych === vybraneIds.length) {
      toast.success(
        zmazanych === 1 ? t("Jazda je vymazaná") : t("Vymazaných {n} jázd", { n: zmazanych }),
      );
    } else {
      toast.warning(
        t(
          "Vymazaných {n} z {spolu} — zvyšok sa vymazať nedal, skontrolujte, či nie je obdobie uzamknuté.",
          { n: zmazanych, spolu: vybraneIds.length },
        ),
      );
    }
    setVybrane({});
    load();
  }

  return (
    <>
      <PageHeader
        title={t("Kniha jázd")}
        description={t("Záznamy služobných ciest s automatickým výpočtom km.")}
        action={
          smieUpravovat && (
            <Link
              to="/jazdy/nova"
              className="inline-flex h-9 items-center gap-2 whitespace-nowrap rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary-hover"
            >
              <Plus className="h-4 w-4" /> {t("Nová jazda")}
            </Link>
          )
        }
      />
      <PageBody>
        {/* Jazdy na celú šírku monitora (Patrik 22. 11.) — zruší strop 1440 px v PageBody. */}
        <span data-plna-sirka hidden />
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <label className="text-sm font-semibold text-muted-foreground">{t("Vozidlo")}</label>
          <select
            aria-label={t("Vozidlo")}
            value={vehicle_id ?? ""}
            onChange={(e) => {
              const v = e.target.value || undefined;
              navigate({ search: { vehicle_id: v } as any });
            }}
            className="h-9 w-full min-w-0 rounded-md border border-input bg-background px-3 text-sm sm:w-80"
          >
            <option value="">{t("Všetky vozidlá")}</option>
            {vehicleList.map((v) => (
              <option key={v.id} value={v.id}>
                {v.name}
                {v.license_plate ? ` — ${v.license_plate}` : ""}
              </option>
            ))}
          </select>
        </div>
        {loading && rows.length === 0 ? (
          <NacitavanieStav className="rounded-xl border border-border bg-card" />
        ) : rows.length === 0 ? (
          <div className="rounded-xl border border-border bg-card">
            <EmptyState
              icon={Car}
              title="Zatiaľ žiadne jazdy."
              action={
                smieUpravovat ? (
                  <Link
                    to="/jazdy/nova"
                    className="inline-flex h-9 items-center gap-2 rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary-hover"
                  >
                    <Plus className="h-4 w-4" /> {t("Pridať prvú jazdu")}
                  </Link>
                ) : undefined
              }
            />
          </div>
        ) : (
          <>
            {smieUpravovat && (
              <div className="mb-3">
                <BulkBar
                  count={vybraneIds.length}
                  showDeleted={false}
                  onDelete={() => setPotvrdenie(true)}
                  onRestore={() => {}}
                  onClear={() => setVybrane({})}
                  akcie={
                    <>
                      <button
                        onClick={() => nastavZaradenie("business")}
                        className="h-8 rounded-md border border-input bg-background px-3 text-xs font-semibold hover:bg-accent"
                      >
                        {t("Označiť ako služobné")}
                      </button>
                      <button
                        onClick={() => nastavZaradenie("private")}
                        className="h-8 rounded-md border border-input bg-background px-3 text-xs font-semibold hover:bg-accent"
                      >
                        {t("Označiť ako súkromné")}
                      </button>
                    </>
                  }
                />
              </div>
            )}

            {/*
              Desktop. Tabuľka ide na celú šírku monitora (data-plna-sirka).
              Pod 1600 bodov okna sa vodič presunie pod vozidlo, rýchlosti pod
              počet km a zdroj pod typ jazdy — inak 14 stĺpcov na notebooku
              pretečie a adresy sa zalomia do štyroch riadkov. Bunky majú
              užší vodorovný odstup (px-2.5) z toho istého dôvodu.
            */}
            <div className="hidden overflow-x-auto rounded-xl border border-border bg-card md:block">
              <table className="w-full text-sm [&_td]:px-2.5 [&_th]:px-2.5">
                <thead className="whitespace-nowrap bg-muted/60 text-left text-xs font-semibold text-muted-foreground">
                  <tr>
                    <th className="p-3 w-10">
                      <input
                        type="checkbox"
                        aria-label={t("Označiť všetky jazdy v zozname")}
                        checked={vsetkyVybrate}
                        onChange={(e) => prepniVsetky(e.target.checked)}
                        className="h-4 w-4 cursor-pointer accent-primary"
                      />
                      <span className="sr-only">{t("Výber")}</span>
                    </th>
                    <th className="p-3">{t("Dátum jazdy")}</th>
                    <th className="p-3">{t("Vozidlo")}</th>
                    <th className="hidden p-3 min-[1600px]:table-cell">{t("Vodič")}</th>
                    <th className="p-3">{t("Odkiaľ")}</th>
                    <th className="p-3">{t("Kam")}</th>
                    <th className="p-3">{t("Za kým")}</th>
                    <th className="p-3 text-right">{t("Počet km")}</th>
                    <th className="hidden p-3 text-right min-[1600px]:table-cell">{t("Priemerná rýchlosť")}</th>
                    <th className="hidden p-3 text-right min-[1600px]:table-cell">{t("Najvyššia rýchlosť")}</th>
                    <th className="p-3 text-right">{t("Trvanie jazdy")}</th>
                    <th className="p-3">{t("Typ jazdy")}</th>
                    <th className="hidden p-3 min-[1600px]:table-cell">{t("Zdroj")}</th>
                    <th className="p-3">
                      <span className="sr-only">{t("Akcie")}</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {viditelne.map((r) => (
                    /*
                      Jazdu otvára celý riadok, nielen ceruzka. Rovnako sa
                      správa kniha faktúr — malá ikonka na kraji riadku je na
                      dotyk aj myšou zbytočne úzky cieľ. Akcie si kliknutie
                      ponechávajú pre seba.
                    */
                    <KlikatelnyRiadok
                      key={r.id}
                      ciel={{ to: "/jazdy/nova", search: { id: r.id } }}
                      className="align-top transition-colors hover:bg-accent/50"
                    >
                      <td className="p-3" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          aria-label={t("Označiť jazdu z {datum}", {
                            datum: datumNaDoklade(r.trip_date),
                          })}
                          checked={!!vybrane[r.id]}
                          onChange={(e) => prepniJazdu(r.id, e.target.checked)}
                          className="h-4 w-4 cursor-pointer accent-primary"
                        />
                      </td>
                      <td className="p-3 whitespace-nowrap">{datumNaDoklade(r.trip_date)}</td>
                      <td className="min-w-[9rem] p-3">
                        <span className="font-medium">{vehicles[r.vehicle_id]?.name ?? "—"}</span>{" "}
                        <span className="whitespace-nowrap text-xs text-muted-foreground">
                          {vehicles[r.vehicle_id]?.license_plate}
                        </span>
                        {r.driver_name && (
                          <div className="mt-0.5 text-xs text-muted-foreground min-[1600px]:hidden">{r.driver_name}</div>
                        )}
                      </td>
                      <td className="hidden min-w-[8rem] p-3 min-[1600px]:table-cell">{r.driver_name ?? "—"}</td>
                      <td className="min-w-[8.5rem] p-3 [overflow-wrap:anywhere] 2xl:min-w-[13rem]">
                        <Kopirovatelne hodnota={r.start_location} popis={t("Odkiaľ")}>{r.start_location ?? "—"}</Kopirovatelne>
                      </td>
                      <td className="min-w-[8.5rem] p-3 [overflow-wrap:anywhere] 2xl:min-w-[13rem]">
                        <Kopirovatelne hodnota={r.end_location} popis={t("Kam")}>{r.end_location ?? "—"}</Kopirovatelne>
                      </td>
                      {/* Odberateľ je to, čo z jazdy robí služobnú cestu —
                          v knihe jázd patrí do prehľadu, nie len do detailu. */}
                      <td className="p-3">
                        {r.customer_name ? (
                          <Kopirovatelne hodnota={r.customer_name} popis={t("Za kým")} />
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="p-3 text-right whitespace-nowrap tabular-nums font-semibold">
                        {formatujCislo(r.distance_km, 1)}
                        <div className="mt-0.5 text-xs font-normal text-muted-foreground min-[1600px]:hidden">
                          {[
                            formatSpeed(r.distance_km, r.duration_seconds, r.average_speed_kmh),
                            r.max_speed_kmh ? `max ${formatujCislo(r.max_speed_kmh, 0)} km/h` : null,
                          ]
                            .filter((x) => x && x !== "—")
                            .join(" · ")}
                        </div>
                      </td>
                      <td className="hidden p-3 text-right whitespace-nowrap tabular-nums min-[1600px]:table-cell">
                        {formatSpeed(r.distance_km, r.duration_seconds, r.average_speed_kmh)}
                      </td>
                      {/* Najvyššiu rýchlosť merajú len appka a Commander —
                          pri ručne zapísanej jazde tam nemá čo stáť. */}
                      <td className="hidden p-3 text-right whitespace-nowrap tabular-nums min-[1600px]:table-cell">
                        {r.max_speed_kmh ? `${formatujCislo(r.max_speed_kmh, 0)} km/h` : "—"}
                      </td>
                      <td className="p-3 text-right whitespace-nowrap tabular-nums">
                        {formatDuration(r.duration_seconds)}
                      </td>
                      <td className="min-w-[8rem] p-3 2xl:min-w-[10rem]">
                        {/* Charakter jazdy je štítok, účel je to, čo appka nevie
                            — za čím sa išlo. Kým sa účel vypĺňal zástupným
                            textom, stálo tu dvakrát to isté. */}
                        <StavOdznak
                          maly
                          ton={jeSukromna(r.classification) ? "neutralny" : "informacia"}
                        >
                          {jeSukromna(r.classification) ? t("Súkromná") : t("Služobná")}
                        </StavOdznak>
                        {ucelNaZobrazenie(r.purpose, r.classification) && (
                          <div className="mt-1 text-xs text-muted-foreground">
                            {ucelNaZobrazenie(r.purpose, r.classification)}
                          </div>
                        )}
                        <div className="mt-1 text-xs text-muted-foreground min-[1600px]:hidden">
                          {t(sourceLabel(r.external_source))}
                        </div>
                      </td>
                      <td className="hidden p-3 whitespace-nowrap text-xs text-muted-foreground min-[1600px]:table-cell">
                        {t(sourceLabel(r.external_source))}
                      </td>
                      <td
                        className="p-3 text-right whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {(r.route || koncoveBody(r)) && (
                          <button
                            onClick={() => otvorTrasu(r)}
                            title={t("Zobraziť trasu na mape")}
                            className="rounded-md p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground"
                          >
                            <MapIcon className="h-4 w-4" />
                          </button>
                        )}
                        {smieUpravovat && (
                          <>
                            <Link
                              to="/jazdy/nova"
                              search={{ id: r.id }}
                              title={t("Upraviť jazdu")}
                              className="inline-block rounded-md p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground"
                            >
                              <Pencil className="h-4 w-4" />
                            </Link>
                            <button
                              onClick={() => zmazJednu(r.id)}
                              title={t("Vymazať jazdu")}
                              className="rounded-md p-1.5 text-destructive hover:bg-destructive/10"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </>
                        )}
                      </td>
                    </KlikatelnyRiadok>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile cards */}
            <div className="space-y-2 md:hidden">
              {viditelne.map((r) => {
                const p = klik({ to: "/jazdy/nova", search: { id: r.id } });
                return (
                  <div
                    key={r.id}
                    {...p}
                    className={cn(
                      p.className,
                      "rounded-xl border border-border bg-card p-3 shadow-sm transition-colors hover:border-input",
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 gap-2">
                        <input
                          type="checkbox"
                          aria-label={t("Označiť jazdu z {datum}", {
                            datum: datumNaDoklade(r.trip_date),
                          })}
                          checked={!!vybrane[r.id]}
                          onClick={(e) => e.stopPropagation()}
                          onChange={(e) => prepniJazdu(r.id, e.target.checked)}
                          className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer accent-primary"
                        />
                        <div className="min-w-0">
                          <div className="truncate text-sm font-semibold">
                            {datumNaDoklade(r.trip_date)} · {vehicles[r.vehicle_id]?.name ?? "—"}
                          </div>
                          <div className="mt-0.5 text-xs text-muted-foreground truncate">
                            {r.start_location ?? "—"} → {r.end_location ?? "—"}
                          </div>
                          <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                            <span>
                              {t("Trvanie: {cas}", { cas: formatDuration(r.duration_seconds) })}
                            </span>
                            <span>
                              Ø {formatSpeed(r.distance_km, r.duration_seconds, r.average_speed_kmh)}
                            </span>
                            <span className="font-medium">
                              {jeSukromna(r.classification) ? t("Súkromná") : t("Služobná")}
                            </span>
                            {ucelNaZobrazenie(r.purpose, r.classification) && (
                              <span>{ucelNaZobrazenie(r.purpose, r.classification)}</span>
                            )}
                          </div>
                        </div>
                      </div>
                      <div className="shrink-0 text-right" onClick={(e) => e.stopPropagation()}>
                        <div className="whitespace-nowrap text-sm font-semibold tabular-nums">
                          {formatujCislo(r.distance_km, 1)} km
                        </div>
                        {(r.route || koncoveBody(r)) && (
                          <button
                            onClick={() => otvorTrasu(r)}
                            aria-label={t("Zobraziť trasu na mape")}
                            className="mt-1 rounded p-1 text-muted-foreground"
                          >
                            <MapIcon className="h-4 w-4" />
                          </button>
                        )}
                        {smieUpravovat && (
                          <>
                            <Link
                              to="/jazdy/nova"
                              search={{ id: r.id }}
                              aria-label={t("Upraviť jazdu")}
                              className="mt-1 inline-block rounded p-1 text-muted-foreground"
                            >
                              <Pencil className="h-4 w-4" />
                            </Link>
                            <button
                              onClick={() => zmazJednu(r.id)}
                              aria-label={t("Vymazať jazdu")}
                              className="mt-1 rounded p-1 text-destructive"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {stranky()}

            <div className="mt-4 flex flex-wrap items-center justify-center gap-3 text-sm text-muted-foreground">
              <span>
                {spolu !== null && spolu > rows.length
                  ? t("Zobrazených {n} z {spolu} jázd", { n: rows.length, spolu })
                  : t("Zobrazených {n} jázd", { n: rows.length })}
              </span>
              {spolu !== null && spolu > rows.length && (
                <button
                  onClick={() => setLimit((l) => l + DAVKA)}
                  disabled={loading}
                  className="h-9 rounded-md border border-input bg-background px-3 font-semibold text-foreground hover:bg-accent disabled:opacity-60"
                >
                  {loading
                    ? t("Načítavam…")
                    : t("Načítať ďalších {n}", { n: Math.min(DAVKA, spolu - rows.length) })}
                </button>
              )}
            </div>
          </>
        )}

        <ConfirmDialog
          open={potvrdenie}
          title={
            vybraneIds.length === 1
              ? t("Vymazať jazdu?")
              : t("Vymazať {n} jázd?", { n: vybraneIds.length })
          }
          message={t("Jazdy sa z knihy odstránia natrvalo — kniha jázd nemá kôš.")}
          warning={t("Ak boli priradené k zákazke, jej náklady sa o ne znížia.")}
          confirmLabel={t("Vymazať")}
          busy={mazem}
          onCancel={() => setPotvrdenie(false)}
          onConfirm={zmazVybrate}
        />

        <Dialog open={trasa !== null} onOpenChange={(o) => !o && setTrasa(null)}>
          <DialogContent className="max-w-3xl">
            <DialogHeader>
              <DialogTitle>
                {t("Trasa jazdy")}
                {trasa
                  ? ` — ${datumNaDoklade(trasa.trip_date)}, ${formatujCislo(trasa.distance_km, 1)} km`
                  : ""}
              </DialogTitle>
            </DialogHeader>
            {trasa &&
              (trasa.route ? (
                <MapaTrasy route={trasa.route} vyska={420} />
              ) : navrhy[trasa.id] ? (
                <>
                  <MapaTrasy route={navrhy[trasa.id]} vyska={420} />
                  {/* Nech je to povedané rovno v mape: Commander posiela len
                      začiatok a koniec, cesta medzi nimi je dopočítaná. */}
                  <p className="mt-2 text-xs text-muted-foreground">
                    {t(
                      "Commander posiela iba začiatok a koniec jazdy. Nakreslená cesta medzi nimi je návrh po cestách, nie skutočne prejdená trasa — kilometre v knihe ostávajú tie z tachometra.",
                    )}
                  </p>
                </>
              ) : (
                <div className="py-10 text-center text-sm text-muted-foreground">
                  {navrhujem ? t("Kreslím trasu…") : t("Trasa nie je k dispozícii.")}
                </div>
              ))}
          </DialogContent>
        </Dialog>
      </PageBody>
    </>
  );
}
