import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { BookOpen, ChevronRight, Loader2, Search, Send } from "lucide-react";
import { AdminPageHeader, AdminPageBody } from "@/components/faktero/AdminShell";
import { ListPagination, useStoredPageSize } from "@/components/faktero/ListControls";
import { PodporaStav } from "@/components/faktero/PodporaStav";
import { KlikatelnyRiadok } from "@/components/faktero/KlikatelnyRiadok";
import { TelegramAdminKarta } from "@/components/faktero/TelegramAdminKarta";
import { TelegramSkupinaKarta } from "@/components/faktero/TelegramSkupinaKarta";
import { WhatsAppAdminKarta } from "@/components/faktero/WhatsAppAdminKarta";
import { WhatsAppIkona } from "@/components/faktero/WhatsAppIkona";
import { adminPoziadavkyFn } from "@/lib/faktero/podpora-admin.functions";
import {
  STAVY_PODPORA,
  cisloPoziadavky,
  nazovKategorie,
  neprecitanaPrePodporu,
  type StavPoziadavky,
} from "@/lib/faktero/podpora";

export const Route = createFileRoute("/admin/podpora/")({
  head: () => ({ meta: [{ title: "Admin · Podpora — Faktero" }] }),
  component: AdminPodporaPage,
});

type Filter = "aktivne" | "vsetky" | StavPoziadavky;

const FILTRE: { kod: Filter; nazov: string }[] = [
  { kod: "aktivne", nazov: "Nevybavené" },
  { kod: "nova", nazov: "Nové" },
  { kod: "otvorena", nazov: "Rieši sa" },
  { kod: "caka_na_zakaznika", nazov: "Čaká na zákazníka" },
  { kod: "vyriesena", nazov: "Vyriešené" },
  { kod: "vsetky", nazov: "Všetky" },
];

function AdminPodporaPage() {
  const nacitajFn = useServerFn(adminPoziadavkyFn);
  const [filter, setFilter] = useState<Filter>("aktivne");
  const [hladat, setHladat] = useState("");
  const [data, setData] = useState<Awaited<ReturnType<typeof adminPoziadavkyFn>> | null>(null);
  const [chyba, setChyba] = useState<string | null>(null);
  // Predvolene 15 na stranu, na výber 15/50/200/Všetky (Tony 1. 1. 2027).
  const [strana, setStrana] = useState(1);
  const [pageSize, setPageSize] = useStoredPageSize("admin-podpora");

  useEffect(() => {
    setStrana(1);
  }, [filter, hladat]);

  useEffect(() => {
    let zruseny = false;
    const t = setTimeout(() => {
      setChyba(null);
      nacitajFn({ data: { filter, hladat: hladat.trim() || undefined } })
        .then((d) => !zruseny && setData(d))
        .catch((e) => !zruseny && setChyba(e?.message ?? "Chyba"));
    }, 250);
    return () => {
      zruseny = true;
      clearTimeout(t);
    };
  }, [filter, hladat, nacitajFn]);

  const pocet = (k: Filter) => {
    const p = data?.pocty ?? {};
    if (k === "vsetky") return Object.values(p).reduce((a, b) => a + b, 0);
    if (k === "aktivne") return (p.nova ?? 0) + (p.otvorena ?? 0) + (p.caka_na_zakaznika ?? 0);
    return p[k] ?? 0;
  };

  return (
    <>
      <AdminPageHeader
        title="Podpora"
        description="Požiadavky zákazníkov z aplikácie, z mobilnej appky aj z kontaktného formulára na webe."
      />
      <AdminPageBody>
        <Link
          to="/admin/podpora/manualy"
          className="mb-4 flex items-center gap-3 rounded-lg border border-border bg-card p-4 hover:border-primary/40 hover:bg-secondary/40"
        >
          <BookOpen className="h-5 w-5 shrink-0 text-primary" />
          <span className="min-w-0 flex-1">
            <span className="block font-medium">Manuály podpory</span>
            <span className="block text-sm text-muted-foreground">
              Interné návody pre hovory so zákazníkmi, s vyhľadávaním. Nezdieľať so zákazníkmi.
            </span>
          </span>
          <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
        </Link>
        <TelegramAdminKarta />
        <TelegramSkupinaKarta />
        <WhatsAppAdminKarta />
        <div className="flex flex-wrap items-center gap-2">
          {FILTRE.map((f) => (
            <button
              key={f.kod}
              onClick={() => setFilter(f.kod)}
              className={`rounded-full border px-3 py-1 text-sm ${
                filter === f.kod
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border hover:bg-secondary"
              }`}
            >
              {f.nazov} <span className="opacity-70">{data ? pocet(f.kod) : ""}</span>
            </button>
          ))}
          <label className="relative ml-auto w-full sm:w-64">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              value={hladat}
              onChange={(e) => setHladat(e.target.value)}
              placeholder="Predmet, e-mail alebo číslo"
              aria-label="Hľadať požiadavku"
              className="h-9 w-full rounded-md border border-input bg-background pl-8 pr-3 text-sm"
            />
          </label>
        </div>

        {chyba && <p className="mt-4 text-sm text-destructive">{chyba}</p>}
        {!data ? (
          <div className="mt-6 flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Načítavam…
          </div>
        ) : data.rows.length === 0 ? (
          <p className="mt-6 rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
            Nič tu nie je.
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto rounded-xl border border-border bg-card">
            <table className="w-full text-sm">
              <thead className="border-b border-border text-left text-xs text-muted-foreground">
                <tr>
                  <th className="p-3">Číslo</th>
                  <th className="p-3">Predmet</th>
                  <th className="p-3">Od</th>
                  <th className="p-3">Druh</th>
                  <th className="p-3">Stav</th>
                  <th className="p-3">Posledná správa</th>
                </tr>
              </thead>
              <tbody>
                {data.rows.slice((strana - 1) * pageSize, strana * pageSize).map((r: any) => {
                  const nove = neprecitanaPrePodporu(r);
                  return (
                    <KlikatelnyRiadok
                      key={r.id}
                      ciel={{ to: "/admin/podpora/$id", params: { id: r.id } }}
                      className="border-b border-border last:border-0 hover:bg-secondary/40"
                    >
                      <td className="p-3 tabular-nums">
                        <Link
                          to="/admin/podpora/$id"
                          params={{ id: r.id }}
                          className="text-primary hover:underline"
                        >
                          {cisloPoziadavky(r.cislo)}
                        </Link>
                      </td>
                      <td className="max-w-[28rem] p-3">
                        <Link
                          to="/admin/podpora/$id"
                          params={{ id: r.id }}
                          className={`block truncate hover:underline ${nove ? "font-semibold" : ""}`}
                        >
                          {nove && (
                            <span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-primary" />
                          )}
                          {r.predmet}
                        </Link>
                      </td>
                      <td className="p-3">
                        <div className="truncate">
                          {r.zdroj === "telegram" && (
                            <Send
                              className="mr-1 inline h-3.5 w-3.5 text-sky-600"
                              aria-label="Telegram"
                            />
                          )}
                          {r.zdroj === "whatsapp" && (
                            <WhatsAppIkona
                              className="mr-1 inline h-3.5 w-3.5 text-emerald-700"
                              aria-label="WhatsApp"
                            />
                          )}
                          {r.meno || r.email}
                        </div>
                        <div className="truncate text-xs text-muted-foreground">
                          {r.firma ??
                            (r.zdroj === "web"
                              ? "web (bez účtu)"
                              : r.zdroj === "telegram"
                                ? r.email || "Telegram (bez účtu)"
                                : r.zdroj === "whatsapp"
                                  ? r.email || "WhatsApp (bez účtu)"
                                  : r.email)}
                        </div>
                      </td>
                      <td className="p-3 text-muted-foreground">{nazovKategorie(r.kategoria)}</td>
                      <td className="p-3">
                        <PodporaStav
                          stav={r.stav}
                          nazov={STAVY_PODPORA[r.stav as StavPoziadavky]}
                        />
                      </td>
                      <td className="p-3 text-xs text-muted-foreground">
                        {new Date(r.posledna_sprava_at).toLocaleString("sk-SK")}
                        <div>
                          {r.posledna_od === "podpora" ? "odpovedala podpora" : "napísal zákazník"}
                        </div>
                      </td>
                    </KlikatelnyRiadok>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {data && data.rows.length > 0 && (
          <ListPagination
            page={strana}
            pageSize={pageSize}
            total={data.rows.length}
            onPageChange={setStrana}
            onPageSizeChange={(n) => {
              setPageSize(n);
              setStrana(1);
            }}
          />
        )}
      </AdminPageBody>
    </>
  );
}
