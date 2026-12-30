import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AlertTriangle, ArrowRight, CheckCircle2, Landmark, ShieldCheck, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { getActiveCompanyId } from "@/lib/faktero/active-company";
import { useClenstvoFirmy } from "@/lib/faktero/use-opravnenia";
import { jeAdminRola, vidiOblast } from "@/lib/faktero/opravnenia";
import { renewBankConsent } from "@/lib/faktero/tatrabanka.functions";
import {
  casOdSynchronizacie,
  klucVyzvyBanky,
  skratenyIban,
  stavBankyPrehladu,
  type DovodBanky,
  type ProblemUctuBanky,
  type UcetPrehladuBanky,
} from "@/lib/faktero/prehlad-banka";
import { nacitajMenaUctov, sMenamiUctov } from "@/lib/faktero/meno-uctu";
import { mnozne } from "@/lib/faktero/mnozne";
import { useT } from "@/lib/i18n/useT";
import { lokalJazyka } from "@/lib/i18n/jazyk";
import { cn } from "@/lib/utils";

/**
 * Upozornenie na Prehľade, či sú bankové účty pripojené.
 *
 * - niečo zlé → červená (súhlas, odpojené) alebo žltá (pohyby meškajú) karta
 *   so zoznamom účtov a akciou; zavrieť sa nedá;
 * - všetko v poriadku → nenápadný riadok s počtom a poslednou synchronizáciou;
 * - žiadna banka → výzva pripojiť (len správcovi), dá sa zavrieť po firme.
 *
 * Jeden dotaz do databázy (účty s pripojením), do banky nevolá. Pravidlá sú
 * v `prehlad-banka.ts` — tie isté ako `prehlad_firiem_stav`.
 */
export function UpozornenieBanka() {
  const { t, jazyk } = useT();
  const firma = getActiveCompanyId();
  const clenstvo = useClenstvoFirmy();
  const vidi = clenstvo.nacitane && Boolean(clenstvo.rola) && vidiOblast(clenstvo.rola, clenstvo.opravnenia, "banka");
  const jeAdmin = clenstvo.nacitane && jeAdminRola(clenstvo.rola);
  const renew = useServerFn(renewBankConsent);
  const [busy, setBusy] = useState<string | null>(null);
  const [zavrete, setZavrete] = useState(() => {
    if (!firma) return false;
    try {
      return localStorage.getItem(klucVyzvyBanky(firma)) === "1";
    } catch {
      return false;
    }
  });

  const { data: riadky } = useQuery({
    queryKey: ["prehlad-banka", firma],
    enabled: Boolean(firma) && vidi,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("bank_accounts")
        .select(
          "id, iban, account_name, currency, bank_connection_id, last_synced_at, unavailable_since, pohyby_ok_at, pohyby_chyba, bank_connections(id, provider, status, last_synced_at)",
        )
        .eq("company_id", firma!);
      if (error) throw error;
      // Meno účtu z Firma → Bankové účty má prednosť pred menom z banky.
      const mena = await nacitajMenaUctov(supabase, firma!);
      return sMenamiUctov((data ?? []) as unknown as UcetPrehladuBanky[], mena);
    },
  });

  if (!vidi || !riadky || !firma) return null;
  const s = stavBankyPrehladu(riadky);

  if (s.stav === "ziadna") {
    if (!jeAdmin || zavrete) return null;
    const zavriet = () => {
      setZavrete(true);
      try {
        localStorage.setItem(klucVyzvyBanky(firma), "1");
      } catch {
        /* bez úložiska sa zavrie len do obnovenia stránky */
      }
    };
    return (
      <div
        data-testid="prehlad-banka"
        data-stav="ziadna"
        className="flex items-start gap-3 rounded-lg border border-dashed border-primary/30 bg-primary/5 px-4 py-3 text-sm"
      >
        <Landmark className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
        <div className="min-w-0 flex-1">
          <span className="text-foreground">
            {t("Pripojte banku — pohyby a párovanie platieb sa budú diať samé.")}
          </span>{" "}
          <Link
            to="/bankove-ucty/pripojit"
            className="inline-flex items-center gap-1 whitespace-nowrap font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {t("Pripojiť banku")} <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
        <button
          type="button"
          onClick={zavriet}
          aria-label={t("Zavrieť")}
          title={t("Zavrieť")}
          className="-m-1 grid h-7 w-7 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    );
  }

  const cas = casOdSynchronizacie(s.posledna);
  const casText = cas ? t(cas.kluc, { n: cas.n }) : t("ešte nesynchronizované");
  const emailText = s.cezEmail > 0 ? ` · ${t("{n} cez e-mail", { n: s.cezEmail })}` : "";

  if (s.stav === "ok") {
    return (
      <Link
        to="/bankove-ucty"
        data-testid="prehlad-banka"
        data-stav="ok"
        className="flex w-fit max-w-full items-center gap-2 rounded-full border border-border bg-card px-3 py-1 text-xs text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-primary" />
        <span className="min-w-0">
          <span className="font-semibold text-foreground">
            {t("Banka: {n}/{spolu} účtov pripojených", { n: s.spolu, spolu: s.spolu })}
          </span>
          {emailText}
          {" · "}
          {t("posledná synchronizácia {kedy}", { kedy: casText })}
        </span>
      </Link>
    );
  }

  const chyba = s.zavaznost === "chyba";
  // Nadpis počíta to, čo zafarbilo kartu: pri červenej len odpojené účty, meškajúce sú len v zozname.
  const n = chyba ? s.ucty.filter((u) => u.zavaznost === "chyba").length : s.ucty.length;
  const nadpis = !chyba
    ? t("Banka: pohyby meškajú na {n} z {spolu} účtov", { n, spolu: s.spolu })
    : t(
        mnozne(n, [
          "Banka: {n} z {spolu} účtov je odpojený",
          "Banka: {n} z {spolu} účtov sú odpojené",
          "Banka: {n} z {spolu} účtov je odpojených",
        ]),
        { n, spolu: s.spolu },
      );

  function dovodText(u: ProblemUctuBanky): string {
    const texty: Record<DovodBanky, string> = {
      odpojene: t("pripojenie k banke nebeží"),
      suhlas: t("vypršal súhlas banky"),
      nepozna: t("banka účet nepozná"),
      meskaju: u.od
        ? t("pohyby neprišli od {datum}", { datum: new Date(u.od).toLocaleDateString(lokalJazyka(jazyk)) })
        : t("pohyby neprichádzajú"),
    };
    return texty[u.dovod];
  }

  async function obnov(connId: string) {
    setBusy(connId);
    try {
      const { authorize_url } = await renew({ data: { company_id: firma!, connection_id: connId } });
      window.location.href = authorize_url;
    } catch (e: any) {
      toast.error(e?.message ?? t("Obnovu súhlasu sa nepodarilo spustiť"));
      setBusy(null);
    }
  }

  // Jedno „Obnoviť súhlas“ na pripojenie (multibanking má pod sebou viac účtov).
  const naObnovu = jeAdmin
    ? [...new Set(s.ucty.filter((u) => u.obnovitSuhlas && u.connectionId).map((u) => u.connectionId!))]
    : [];

  return (
    <div
      role="status"
      data-testid="prehlad-banka"
      data-stav={chyba ? "chyba" : "pozor"}
      className={cn(
        "flex gap-3 rounded-lg border px-4 py-3 text-sm",
        chyba
          ? "border-destructive/40 bg-destructive/10"
          : "border-amber-500/40 bg-amber-500/10",
      )}
    >
      <AlertTriangle
        className={cn(
          "mt-0.5 h-4 w-4 shrink-0",
          chyba ? "text-destructive" : "text-amber-700 dark:text-amber-300",
        )}
      />
      <div className="min-w-0 flex-1 space-y-2">
        <div
          className={cn(
            "font-semibold",
            chyba ? "text-destructive" : "text-amber-800 dark:text-amber-300",
          )}
        >
          {nadpis}
        </div>
        <ul className="space-y-1">
          {s.ucty.map((u) => (
            <li key={u.kluc} className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5 text-foreground">
              <span className="min-w-0 max-w-full truncate font-medium">
                {u.nazov || u.banka || t("Účet")}
              </span>
              {u.iban && (
                <span className="font-mono text-xs text-muted-foreground" title={u.iban}>
                  {skratenyIban(u.iban)}
                </span>
              )}
              {u.banka && u.nazov && u.banka !== u.nazov && (
                <span className="hidden text-xs text-muted-foreground sm:inline">{u.banka}</span>
              )}
              <span
                className={cn(
                  "text-xs font-medium",
                  u.zavaznost === "chyba" ? "text-destructive" : "text-amber-800 dark:text-amber-300",
                )}
              >
                — {dovodText(u)}
              </span>
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap items-center gap-2 pt-0.5">
          {naObnovu.map((id) => (
            <button
              key={id}
              type="button"
              onClick={() => obnov(id)}
              disabled={busy !== null}
              title={t("Prihlásite sa znova do banky. Účty, transakcie ani výpisy sa nezmažú.")}
              className="inline-flex h-8 items-center gap-1.5 rounded-md bg-primary px-3 text-xs font-semibold text-primary-foreground hover:bg-primary-hover disabled:opacity-50"
            >
              <ShieldCheck className="h-3.5 w-3.5" /> {t("Obnoviť súhlas")}
            </button>
          ))}
          <Link
            to="/bankove-ucty"
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-input bg-background px-3 text-xs font-semibold hover:bg-accent"
          >
            {t("Otvoriť bankové účty")} <ArrowRight className="h-3.5 w-3.5" />
          </Link>
          <span className="text-xs text-muted-foreground">
            {t("posledná synchronizácia {kedy}", { kedy: casText })}
          </span>
        </div>
      </div>
    </div>
  );
}
