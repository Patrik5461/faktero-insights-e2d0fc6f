import { createFileRoute, Link } from "@tanstack/react-router";
import { useT } from "@/lib/i18n/useT";
import { preloz } from "@/lib/i18n/jazyk";
import { useCallback, useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { CheckCircle2, Loader2, Send } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader, PageBody } from "@/components/faktero/AppShell";
import {
  odpovedzNaPoziadavkuFn,
  oznacPrecitaneFn,
  uzavriPoziadavkuFn,
} from "@/lib/faktero/podpora.functions";
import { cisloPoziadavky, nazovKategorie } from "@/lib/faktero/podpora";
import { PodporaStavWeb } from "@/components/faktero/PodporaStav";
import { Kopirovatelne, TlacidloKopirovat } from "@/components/faktero/Kopirovat";
import { NacitavanieStav } from "@/components/faktero/web/StavyObsahu";
import { PrilohyPoziadavky, type PrilohaPoziadavky } from "@/components/faktero/PrilohyPoziadavky";
import { odkazNaPrilohuPodporyFn } from "@/lib/faktero/podpora-prilohy.functions";

export const Route = createFileRoute("/_authenticated/podpora/$id")({
  head: ({ match }) => ({ meta: [{ title: preloz(match.context.jazyk ?? "sk", "Požiadavka — Faktero") }] }),
  component: DetailPoziadavky,
});

type Sprava = {
  id: string;
  od_podpory: boolean;
  text: string;
  created_at: string;
  cez_email: boolean;
};

function DetailPoziadavky() {
  const { t } = useT();
  const { id } = Route.useParams();
  const odpovedz = useServerFn(odpovedzNaPoziadavkuFn);
  const uzavri = useServerFn(uzavriPoziadavkuFn);
  const precitane = useServerFn(oznacPrecitaneFn);
  const [p, setP] = useState<any | null | undefined>(undefined);
  const [spravy, setSpravy] = useState<Sprava[]>([]);
  const [prilohy, setPrilohy] = useState<(PrilohaPoziadavky & { sprava_id: string | null })[]>([]);
  const odkazNaPrilohu = useServerFn(odkazNaPrilohuPodporyFn);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);

  const nacitaj = useCallback(async () => {
    const [{ data: poz }, { data: sp }, { data: pr }] = await Promise.all([
      supabase
        .from("podpora_poziadavky")
        .select("id, cislo, predmet, stav, kategoria, created_at") // token adresy klient čítať nesmie
        .eq("id", id)
        .maybeSingle(),
      supabase
        .from("podpora_spravy")
        .select("id, od_podpory, text, created_at, cez_email")
        .eq("poziadavka_id", id)
        .order("created_at"),
      supabase
        .from("podpora_prilohy")
        .select("id, sprava_id, name, mime, size")
        .eq("poziadavka_id", id)
        .order("created_at"),
    ]);
    setP(poz ?? null);
    setSpravy((sp ?? []) as unknown as Sprava[]);
    setPrilohy((pr ?? []) as any);
  }, [id]);

  useEffect(() => {
    void nacitaj().then(() => precitane({ data: { id } }).catch(() => {}));
  }, [nacitaj, precitane, id]);

  async function posli() {
    if (!text.trim()) return;
    setBusy(true);
    try {
      await odpovedz({ data: { id, text: text.trim() } });
      setText("");
      await nacitaj();
      toast.success(t("Odoslané. Podpora dostane upozornenie."));
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function vyriesene() {
    setBusy(true);
    try {
      await uzavri({ data: { id } });
      await nacitaj();
      toast.success(t("Označené ako vyriešené. Keď napíšete znova, požiadavka sa otvorí."));
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  // Neexistujúca alebo cudzia požiadavka nesmie visieť na „Načítavam".
  if (p === null) {
    return (
      <PageBody>
        <div className="mx-auto max-w-xl rounded-xl border border-border bg-card p-8 text-center shadow-sm">
          <p className="font-semibold">{t("Požiadavka sa nenašla.")}</p>
          <Link to="/podpora" className="mt-4 inline-block text-sm font-semibold text-primary hover:underline">
            {t("Späť na Pomoc a podpora")}
          </Link>
        </div>
      </PageBody>
    );
  }

  return (
    <>
      <PageHeader
        title={p ? `${cisloPoziadavky(p.cislo)} · ${p.predmet}` : t("Požiadavka")}
        help="/pomoc/podpora"
      />
      <PageBody>
        {p === undefined ? (
          <NacitavanieStav />
        ) : (
          <div className="mx-auto max-w-3xl space-y-4">
            <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
              <PodporaStavWeb stav={p.stav} />
              <Kopirovatelne
                hodnota={cisloPoziadavky(p.cislo)}
                popis={t("Číslo požiadavky")}
                className="font-semibold tabular-nums text-foreground"
              />
              <span>{t(nazovKategorie(p.kategoria))}</span>
              <span className="tabular-nums">{t("Založená {datum}", { datum: new Date(p.created_at).toLocaleString("sk-SK") })}</span>
            </div>

            <ol className="space-y-3">
              {spravy.map((s) => (
                <li
                  key={s.id}
                  className={`group/kop rounded-xl border p-4 ${
                    s.od_podpory ? "border-primary/30 bg-primary/5" : "border-border bg-card shadow-sm"
                  }`}
                >
                  <div className="mb-1.5 flex flex-wrap items-center justify-between gap-x-3 text-xs text-muted-foreground">
                    <span className="font-semibold text-foreground">
                      {s.od_podpory ? t("Podpora Faktera") : t("Vy")}
                      {s.cez_email && <span className="font-normal text-muted-foreground"> · {t("e‑mailom")}</span>}
                    </span>
                    <span className="inline-flex items-center whitespace-nowrap tabular-nums">
                      {new Date(s.created_at).toLocaleString("sk-SK")}
                      <TlacidloKopirovat hodnota={s.text} popis={t("Text správy")} />
                    </span>
                  </div>
                  <div className="whitespace-pre-wrap text-sm">{s.text}</div>
                  <PrilohyPoziadavky
                    prilohy={prilohy.filter((x) => x.sprava_id === s.id)}
                    odkaz={async (pid) => (await odkazNaPrilohu({ data: { id: pid } })).url}
                  />
                </li>
              ))}
            </ol>

            <div className="rounded-xl border border-border bg-card p-4 shadow-sm">
              <textarea
                value={text}
                onChange={(e) => setText(e.target.value)}
                rows={4}
                maxLength={10000}
                aria-label={t("Odpoveď")}
                placeholder={
                  p.stav === "vyriesena"
                    ? t("Napíšte, ak to vyriešené nie je — požiadavka sa znova otvorí.")
                    : t("Doplniť alebo odpovedať…")
                }
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              />
              <div className="mt-3 flex flex-wrap justify-between gap-2">
                {p.stav !== "vyriesena" ? (
                  <button
                    onClick={() => void vyriesene()}
                    disabled={busy}
                    className="inline-flex items-center gap-1.5 rounded-md border border-input bg-card px-3 py-2 text-sm font-semibold transition-colors hover:bg-secondary disabled:opacity-50"
                  >
                    <CheckCircle2 className="h-4 w-4" /> {t("Už je to vyriešené")}
                  </button>
                ) : (
                  <span />
                )}
                <button
                  onClick={() => void posli()}
                  disabled={busy || !text.trim()}
                  className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary-hover disabled:opacity-50"
                >
                  {busy ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Send className="h-4 w-4" />
                  )}
                  {t("Odoslať")}
                </button>
              </div>
            </div>
          </div>
        )}
      </PageBody>
    </>
  );
}
