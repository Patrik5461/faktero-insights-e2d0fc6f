import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { RefreshCw, AlertTriangle } from "lucide-react";
import { AdminPageHeader, AdminPageBody } from "@/components/faktero/AdminShell";
import { getAdminGoogleAds } from "@/lib/faktero/admin-google-ads.functions";
import { formatujMenu } from "@/lib/faktero/mena";
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

export const Route = createFileRoute("/admin/google-ads")({
  head: () => ({ meta: [{ title: "Google Ads — Admin" }] }),
  component: AdminGoogleAdsPage,
});

type Prehlad = Awaited<ReturnType<typeof getAdminGoogleAds>>;

const OBDOBIA = [
  { kluc: "7", nazov: "7 dní", dni: 7 },
  { kluc: "30", nazov: "30 dní", dni: 30 },
  { kluc: "90", nazov: "90 dní", dni: 90 },
  { kluc: "rok", nazov: "Tento rok", dni: 0 },
] as const;

function iso(d: Date) {
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}
function rozsah(kluc: string) {
  const dnes = new Date();
  if (kluc === "rok") return { od: `${dnes.getFullYear()}-01-01`, do: iso(dnes) };
  const dni = OBDOBIA.find((o) => o.kluc === kluc)?.dni ?? 30;
  const od = new Date(dnes);
  od.setDate(od.getDate() - (dni - 1));
  return { od: iso(od), do: iso(dnes) };
}

const STAV: Record<string, string> = {
  ENABLED: "Zapnutá",
  PAUSED: "Pozastavená",
  REMOVED: "Odstránená",
};
const PRIMARNY: Record<string, string> = {
  ELIGIBLE: "Beží",
  LEARNING: "Učí sa",
  LIMITED: "Obmedzená",
  PAUSED: "Pozastavená",
  NOT_ELIGIBLE: "Nebeží",
  PENDING: "Čaká",
  ENDED: "Skončená",
  MISCONFIGURED: "Zle nastavená",
};
const STRATEGIA: Record<string, string> = {
  TARGET_SPEND: "Maximalizovať kliknutia",
  MAXIMIZE_CONVERSIONS: "Maximalizovať konverzie",
  MAXIMIZE_CONVERSION_VALUE: "Maximalizovať hodnotu konverzií",
  MANUAL_CPC: "Manuálna cena za klik",
  TARGET_CPA: "Cieľová CPA",
  TARGET_ROAS: "Cieľová ROAS",
};

const cele = (n: number) => n.toLocaleString("sk-SK");

function AdminGoogleAdsPage() {
  const nacitaj = useServerFn(getAdminGoogleAds);
  const [obdobie, setObdobie] = useState("30");
  const [data, setData] = useState<Prehlad | null>(null);
  const [nacitava, setNacitava] = useState(false);
  const [chyba, setChyba] = useState<string | null>(null);

  async function obnov(k = obdobie) {
    setNacitava(true);
    setChyba(null);
    try {
      setData(await nacitaj({ data: rozsah(k) }));
    } catch (e) {
      setChyba(e instanceof Error ? e.message : String(e));
    } finally {
      setNacitava(false);
    }
  }

  useEffect(() => {
    void obnov(obdobie);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [obdobie]);

  const mena = data && data.nastavene ? data.ucet.mena : "EUR";
  const peniaze = (n: number) => formatujMenu(n, mena);

  return (
    <>
      <AdminPageHeader
        title="Google Ads"
        description="Výsledky reklamných kampaní Faktera a koľko stáli. Údaje sa čítajú priamo z Google Ads, len na čítanie."
        action={
          <>
            <div className="flex flex-wrap gap-1 rounded-md border border-border p-1" role="group" aria-label="Obdobie">
              {OBDOBIA.map((o) => (
                <button
                  key={o.kluc}
                  type="button"
                  onClick={() => setObdobie(o.kluc)}
                  aria-pressed={obdobie === o.kluc}
                  className={`rounded px-2.5 py-1 text-sm ${obdobie === o.kluc ? "bg-primary text-primary-foreground" : "hover:bg-muted"}`}
                >
                  {o.nazov}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => void obnov()}
              disabled={nacitava}
              className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-1.5 text-sm hover:bg-muted disabled:opacity-50"
            >
              <RefreshCw className={`h-4 w-4 ${nacitava ? "animate-spin" : ""}`} /> Obnoviť
            </button>
          </>
        }
      />
      <AdminPageBody>
        {chyba && <Upozornenie text={chyba} />}
        {data && !data.nastavene && (
          <Upozornenie
            text={
              data.chyba ??
              "Google Ads nie je pripojený. Na serveri chýbajú GOOGLE_ADS_CLIENT_ID, GOOGLE_ADS_REFRESH_TOKEN alebo GOOGLE_ADS_CUSTOMER_ID."
            }
          />
        )}
        {!data && nacitava && <p className="text-sm text-muted-foreground">Načítavam údaje z Google Ads…</p>}

        {data && data.nastavene && (
          <div className="space-y-6">
            <p className="text-sm text-muted-foreground">
              Účet {data.ucet.nazov} ({data.ucet.id.replace(/(\d{3})(\d{3})(\d{4})/, "$1-$2-$3")}) · obdobie{" "}
              {new Date(data.od).toLocaleDateString("sk-SK")} – {new Date(data.do).toLocaleDateString("sk-SK")}
            </p>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5" data-google-ads-suhrn>
              <Karta nazov="Cena za obdobie" hodnota={peniaze(data.spolu.cena)} />
              <Karta nazov="Kliknutia" hodnota={cele(data.spolu.kliky)} pod={data.spolu.kliky ? `${peniaze(data.spolu.cena / data.spolu.kliky)} za klik` : undefined} />
              <Karta nazov="Zobrazenia" hodnota={cele(data.spolu.zobrazenia)} pod={data.spolu.zobrazenia ? `CTR ${((data.spolu.kliky / data.spolu.zobrazenia) * 100).toLocaleString("sk-SK", { maximumFractionDigits: 1 })} %` : undefined} />
              <Karta nazov="Konverzie" hodnota={data.spolu.konverzie.toLocaleString("sk-SK")} pod={data.spolu.konverzie ? `${peniaze(data.spolu.cena / data.spolu.konverzie)} za konverziu` : undefined} />
              <Karta nazov="Minuté od začiatku" hodnota={peniaze(data.spolu.cenaCelkovo)} />
            </div>

            {data.od < "2026-12-14" && (
              <p className="text-xs text-muted-foreground">
                Do 14. 12. 2026 sa ako konverzia počítalo každé zobrazenie stránky. Skutočné registrácie a objednávky
                predplatného sa merajú až od 14. 12.
              </p>
            )}

            <section>
              <h2 className="mb-2 text-base font-semibold">Kampane</h2>
              <div className="overflow-x-auto rounded-lg border border-border">
                <table className="w-full text-sm">
                  <thead className="bg-muted/50 text-left text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2 font-medium">Kampaň</th>
                      <th className="px-3 py-2 font-medium">Stav</th>
                      <th className="px-3 py-2 font-medium">Stratégia</th>
                      <th className="px-3 py-2 text-right font-medium">Rozpočet/deň</th>
                      <th className="px-3 py-2 text-right font-medium">Zobrazenia</th>
                      <th className="px-3 py-2 text-right font-medium">Kliky</th>
                      <th className="px-3 py-2 text-right font-medium">Konverzie</th>
                      <th className="px-3 py-2 text-right font-medium">Cena</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.kampane.length === 0 && (
                      <tr>
                        <td colSpan={8} className="px-3 py-4 text-center text-muted-foreground">
                          Účet nemá žiadne kampane.
                        </td>
                      </tr>
                    )}
                    {data.kampane.map((k) => (
                      <tr key={k.id} className="border-t border-border">
                        <td className="px-3 py-2 font-medium">{k.nazov}</td>
                        <td className="px-3 py-2">
                          {STAV[k.stav] ?? k.stav}
                          {k.stav === "ENABLED" && k.primarnyStav && (
                            <span className="text-muted-foreground"> · {PRIMARNY[k.primarnyStav] ?? k.primarnyStav}</span>
                          )}
                        </td>
                        <td className="px-3 py-2">{k.strategia ? (STRATEGIA[k.strategia] ?? k.strategia) : "—"}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{peniaze(k.rozpocetDenny)}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{cele(k.zobrazenia)}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{cele(k.kliky)}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{k.konverzie.toLocaleString("sk-SK")}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{peniaze(k.cena)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section>
              <h2 className="mb-2 text-base font-semibold">Graf po dňoch</h2>
              <GrafPoDnoch od={data.od} do={data.do} dni={data.dni} mena={mena} />
            </section>

            <section>
              <h2 className="mb-2 text-base font-semibold">Po dňoch</h2>
              {data.dni.length === 0 ? (
                <p className="text-sm text-muted-foreground">V tomto období sa reklamy nezobrazovali.</p>
              ) : (
                <div className="overflow-x-auto rounded-lg border border-border">
                  <table className="w-full text-sm">
                    <thead className="bg-muted/50 text-left text-muted-foreground">
                      <tr>
                        <th className="px-3 py-2 font-medium">Deň</th>
                        <th className="px-3 py-2 text-right font-medium">Zobrazenia</th>
                        <th className="px-3 py-2 text-right font-medium">Kliky</th>
                        <th className="px-3 py-2 text-right font-medium">Konverzie</th>
                        <th className="px-3 py-2 text-right font-medium">Cena</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[...data.dni].reverse().map((d) => (
                        <tr key={d.datum} className="border-t border-border">
                          <td className="px-3 py-2">{new Date(d.datum).toLocaleDateString("sk-SK")}</td>
                          <td className="px-3 py-2 text-right tabular-nums">{cele(d.zobrazenia)}</td>
                          <td className="px-3 py-2 text-right tabular-nums">{cele(d.kliky)}</td>
                          <td className="px-3 py-2 text-right tabular-nums">{d.konverzie.toLocaleString("sk-SK")}</td>
                          <td className="px-3 py-2 text-right tabular-nums">{peniaze(d.cena)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {data.hladaneVyrazy.length > 0 && (
              <section>
                <h2 className="mb-2 text-base font-semibold">Čo ľudia hľadali</h2>
                <div className="overflow-x-auto rounded-lg border border-border">
                  <table className="w-full text-sm">
                    <thead className="bg-muted/50 text-left text-muted-foreground">
                      <tr>
                        <th className="px-3 py-2 font-medium">Hľadaný výraz</th>
                        <th className="px-3 py-2 text-right font-medium">Zobrazenia</th>
                        <th className="px-3 py-2 text-right font-medium">Kliky</th>
                        <th className="px-3 py-2 text-right font-medium">Cena</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.hladaneVyrazy.map((v) => (
                        <tr key={v.vyraz} className="border-t border-border">
                          <td className="px-3 py-2">{v.vyraz}</td>
                          <td className="px-3 py-2 text-right tabular-nums">{cele(v.zobrazenia)}</td>
                          <td className="px-3 py-2 text-right tabular-nums">{cele(v.kliky)}</td>
                          <td className="px-3 py-2 text-right tabular-nums">{peniaze(v.cena)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}
          </div>
        )}
      </AdminPageBody>
    </>
  );
}

function Karta({ nazov, hodnota, pod }: { nazov: string; hodnota: string; pod?: string }) {
  return (
    <div className="rounded-lg border border-border bg-card p-4">
      <div className="text-sm text-muted-foreground">{nazov}</div>
      <div className="mt-1 text-2xl font-semibold tabular-nums">{hodnota}</div>
      {pod && <div className="mt-0.5 text-xs text-muted-foreground">{pod}</div>}
    </div>
  );
}

function Upozornenie({ text }: { text: string }) {
  return (
    <div className="mb-4 flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
      <span>{text}</span>
    </div>
  );
}

type DenGrafu = { datum: string; zobrazenia: number; kliky: number; cena: number; konverzie: number };

/** Doplní chýbajúce dni nulami — inak by graf obdobie bez zobrazení jednoducho preskočil. */
function vsetkyDni(od: string, do_: string, dni: DenGrafu[]): DenGrafu[] {
  const mapa = new Map(dni.map((d) => [d.datum, d]));
  const out: DenGrafu[] = [];
  const d = new Date(`${od}T12:00:00Z`);
  const koniec = new Date(`${do_}T12:00:00Z`);
  while (d <= koniec) {
    const k = d.toISOString().slice(0, 10);
    out.push(mapa.get(k) ?? { datum: k, zobrazenia: 0, kliky: 0, cena: 0, konverzie: 0 });
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
}

function GrafPoDnoch({ od, do: do_, dni, mena }: { od: string; do: string; dni: DenGrafu[]; mena: string }) {
  const body = vsetkyDni(od, do_, dni);
  const kratkyDatum = (d: string) => `${Number(d.slice(8, 10))}. ${Number(d.slice(5, 7))}.`;
  return (
    <div className="h-72 w-full rounded-lg border border-border bg-card p-3" data-google-ads-graf>
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={body} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          <CartesianGrid stroke="var(--border)" strokeOpacity={0.8} vertical={false} />
          <XAxis
            dataKey="datum"
            tickFormatter={kratkyDatum}
            stroke="var(--muted-foreground)"
            tick={{ fill: "var(--muted-foreground)", fontSize: 12 }}
            minTickGap={16}
          />
          <YAxis
            yAxisId="cena"
            stroke="var(--muted-foreground)"
            tick={{ fill: "var(--muted-foreground)", fontSize: 12 }}
            tickFormatter={(v: number) => `${v} €`}
            width={48}
          />
          <YAxis
            yAxisId="kliky"
            orientation="right"
            allowDecimals={false}
            stroke="var(--muted-foreground)"
            tick={{ fill: "var(--muted-foreground)", fontSize: 12 }}
            width={32}
          />
          <Tooltip
            labelFormatter={(d: string) => new Date(d).toLocaleDateString("sk-SK")}
            formatter={(v: number, nazov: string) => (nazov === "Cena" ? formatujMenu(v, mena) : v.toLocaleString("sk-SK"))}
            contentStyle={{ background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 8, color: "var(--popover-foreground)" }}
          />
          <Legend wrapperStyle={{ fontSize: 12 }} />
          <Bar yAxisId="cena" dataKey="cena" name="Cena" fill="var(--chart-1)" radius={[3, 3, 0, 0]} maxBarSize={28} />
          <Line yAxisId="kliky" type="monotone" dataKey="kliky" name="Kliky" stroke="var(--foreground)" strokeWidth={2} dot={false} />
          <Line yAxisId="kliky" type="monotone" dataKey="konverzie" name="Konverzie" stroke="var(--chart-2)" strokeWidth={2} dot={false} />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
