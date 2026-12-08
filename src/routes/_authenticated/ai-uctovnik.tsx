import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import {
  AlertTriangle,
  BookOpen,
  ChevronDown,
  ExternalLink,
  Loader2,
  Send,
  Wrench,
} from "lucide-react";
import { PageHeader, PageBody } from "@/components/faktero/AppShell";
import { MarkdownAi } from "@/components/faktero/MarkdownAi";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { useT } from "@/lib/i18n/useT";
import { getActiveCompanyId } from "@/lib/faktero/active-company";
import { dnesBratislava } from "@/lib/faktero/datum-vystavenia";
import {
  aiUctovnikOtazkaFn,
  aiUctovnikPristupFn,
  aiUctovnikStavFn,
} from "@/lib/faktero/ai-uctovnik.functions";
import { MAX_DLZKA_OTAZKY } from "@/lib/faktero/ai-uctovnik/pristup";
import type { CitaciaOdpovede } from "@/lib/faktero/ai-uctovnik/citacie-odpovede";
import { datumSk } from "@/lib/faktero/ai-uctovnik/zakony-citacie";

/*
  AI účtovník (FAK-691, fáza 1) — INTERNÁ stránka. V menu nie je; odkaz má len
  administrácia, a to iba keď má prihlásený prístup (admin platformy + povolená
  firma). Ostatným sa ukáže 404. Skutočnú ochranu robí server pri každom volaní.
*/

export const Route = createFileRoute("/_authenticated/ai-uctovnik")({
  head: () => ({
    meta: [{ title: "AI účtovník — Faktero" }, { name: "robots", content: "noindex" }],
  }),
  // `ukazka` funguje len vo vývojovom serveri (snímka bez prístupu k modelu).
  validateSearch: (s: Record<string, unknown>): { ukazka?: string } => ({
    ukazka: s.ukazka === undefined ? undefined : String(s.ukazka),
  }),
  component: AiUctovnikStranka,
});

type Nastroj = { nazov: string; vstup: string; vysledok: string; chyba: boolean; ms: number };
type Odpoved = {
  text: string;
  citacie: CitaciaOdpovede[];
  nastroje: Nastroj[];
  kola: number;
  neuplna: boolean;
  model: string;
};
type Kolo = { otazka: string; k_datumu: string; odpoved?: Odpoved; chyba?: string };

const UKAZKA: Odpoved = {
  text: "Pri dodaní 18. 12. 2024 uvediete sadzbu **20 %**. Daňová povinnosť vzniká dňom dodania tovaru (§ 19 ods. 1 zákona č. 222/2004 Z. z. o DPH (znenie účinné od 1. 1. 2025)) a na zdaniteľné obchody, pri ktorých daňová povinnosť vznikla do 31. 12. 2024, sa uplatní sadzba podľa znenia účinného do 31. 12. 2024 (§ 85la ods. 1 zákona č. 222/2004 Z. z. o DPH (znenie účinné od 1. 1. 2025)).\n\nDátum vystavenia faktúry (10. 1. 2025) na sadzbu vplyv nemá.",
  citacie: [
    {
      predpis_id: "sk-222-2004",
      predpis: "222/2004 Z. z.",
      paragraf: "19",
      odsek: "1",
      pismeno: null,
      oznacenie: "§ 19 ods. 1",
      znenie_od: "2025-01-01",
      url: "https://static.slov-lex.sk/static/SK/ZZ/2004/222/20250101.html#paragraf-19.odsek-1",
      overena: true,
      mimo_bazy: false,
    },
    {
      predpis_id: "sk-222-2004",
      predpis: "222/2004 Z. z.",
      paragraf: "85la",
      odsek: "1",
      pismeno: null,
      oznacenie: "§ 85la ods. 1",
      znenie_od: "2025-01-01",
      url: "https://static.slov-lex.sk/static/SK/ZZ/2004/222/20250101.html#paragraf-85la.odsek-1",
      overena: true,
      mimo_bazy: false,
    },
  ],
  nastroje: [
    {
      nazov: "cituj_paragraf",
      vstup: '{"predpis":"sk-222-2004","paragraf":"19"}',
      vysledok: "§ 19 zákona č. 222/2004 Z. z. o DPH",
      chyba: false,
      ms: 210,
    },
    {
      nazov: "hladaj_zakon",
      vstup: '{"otazka":"sadzba dane prechodné ustanovenie 2025"}',
      vysledok: "10 ustanovení",
      chyba: false,
      ms: 340,
    },
  ],
  kola: 3,
  neuplna: false,
  model: "claude-opus-5-5",
};

function AiUctovnikStranka() {
  const { t } = useT();
  const { ukazka } = Route.useSearch();
  const jeUkazka = import.meta.env.DEV && ukazka === "1";
  const overPristup = useServerFn(aiUctovnikPristupFn);
  const spusti = useServerFn(aiUctovnikOtazkaFn);
  const stav = useServerFn(aiUctovnikStavFn);

  const [companyId, setCompanyId] = useState<string | null>(null);
  const [pristup, setPristup] = useState<"overujem" | "ano" | "nie">("overujem");
  const [krajina, setKrajina] = useState<"SK" | "CZ">("SK");
  const [otazka, setOtazka] = useState("");
  const [datum, setDatum] = useState(() => dnesBratislava());
  const [kola, setKola] = useState<Kolo[]>([]);
  const [bezi, setBezi] = useState(false);
  const koniec = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const id = getActiveCompanyId();
    setCompanyId(id);
    if (jeUkazka) {
      setPristup("ano");
      setKola([
        {
          otazka:
            "Tovar som dodal 18. 12. 2024, faktúru vystavujem až 10. 1. 2025. Akú sadzbu DPH na nej uvediem?",
          k_datumu: "2025-01-10",
          odpoved: UKAZKA,
        },
      ]);
      return;
    }
    if (!id) {
      setPristup("nie");
      return;
    }
    overPristup({ data: { company_id: id } })
      .then((r) => {
        setPristup(r.smie ? "ano" : "nie");
        if (r.krajina) setKrajina(r.krajina as "SK" | "CZ");
      })
      .catch(() => setPristup("nie"));
  }, [overPristup, jeUkazka]);

  useEffect(() => {
    koniec.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [kola]);

  async function odosli() {
    const text = otazka.trim();
    if (!companyId || text.length < 3 || bezi) return;
    const historia = kola
      .filter((k) => k.odpoved)
      .slice(-3)
      .flatMap((k) => [
        { kto: "user" as const, text: k.otazka },
        { kto: "asistent" as const, text: k.odpoved!.text },
      ]);
    const index = kola.length;
    setKola((k) => [...k, { otazka: text, k_datumu: datum }]);
    setOtazka("");
    setBezi(true);
    const nastav = (zmena: Partial<Kolo>) =>
      setKola((k) => k.map((x, i) => (i === index ? { ...x, ...zmena } : x)));
    try {
      const { uloha_id } = await spusti({
        data: { company_id: companyId, otazka: text, k_datumu: datum, krajina, historia },
      });
      // Odpoveď s niekoľkými kolami nástrojov trvá aj minútu — doptávame sa.
      for (let pokus = 0; pokus < 150; pokus++) {
        await new Promise((r) => setTimeout(r, 2000));
        const s = await stav({ data: { company_id: companyId, uloha_id } });
        if (s.stav === "hotovo" && "vysledok" in s) {
          nastav({ odpoved: JSON.parse(String(s.vysledok)) as Odpoved });
          return;
        }
        if (s.stav === "chyba") {
          nastav({ chyba: "chyba" in s ? String(s.chyba) : t("Odpoveď zlyhala.") });
          return;
        }
        if (s.stav === "nenajdena") {
          nastav({ chyba: t("Otázka sa stratila (server sa reštartoval). Položte ju znova.") });
          return;
        }
      }
      nastav({ chyba: t("Odpoveď trvá príliš dlho. Skúste otázku zúžiť.") });
    } catch (e) {
      nastav({ chyba: String((e as Error)?.message ?? e) });
    } finally {
      setBezi(false);
    }
  }

  if (pristup === "overujem")
    return (
      <PageBody>
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> {t("Načítavam…")}
        </div>
      </PageBody>
    );

  if (pristup === "nie")
    return (
      <PageBody>
        <div className="mx-auto max-w-md py-16 text-center">
          <h1 className="text-5xl font-bold text-foreground">404</h1>
          <h2 className="mt-4 text-lg font-semibold text-foreground">{t("Stránka sa nenašla")}</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            {t("Táto adresa neexistuje alebo sa presunula inam.")}
          </p>
          <Link to="/dashboard" className="mt-4 inline-block text-sm text-primary underline">
            {t("Späť na úvod")}
          </Link>
        </div>
      </PageBody>
    );

  return (
    <>
      <PageHeader
        title={t("AI účtovník (interné)")}
        description={t(
          "Odpovede z úradných znení zákonov SK a CZ platných k dátumu situácie, s citáciou paragrafov. Len na skúšku — nič nezapisuje do dokladov.",
        )}
      />
      <PageBody>
        <div className="mx-auto w-full max-w-3xl space-y-4">
          <div className="flex items-start gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-foreground">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <span>
              {t(
                "Interná funkcia, vidia ju len administrátori platformy. Postupy účtovania (opatrenie MF SR 23054/2002-92) v znalostnej báze zatiaľ nie sú — predkontácie berte s výhradou.",
              )}
            </span>
          </div>

          {kola.map((k, i) => (
            <div key={i} className="space-y-2">
              <div className="ml-auto max-w-[85%] rounded-lg bg-primary/10 px-3 py-2 text-sm">
                <div className="whitespace-pre-wrap break-words">{k.otazka}</div>
                <div className="mt-1 text-[11px] text-muted-foreground">
                  {t("Dátum situácie")}: {datumSk(k.k_datumu)}
                </div>
              </div>
              {k.odpoved ? (
                <OdpovedKarta o={k.odpoved} />
              ) : k.chyba ? (
                <div className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
                  {k.chyba}
                </div>
              ) : (
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  {t("Hľadám v zákonoch… (môže to trvať aj minútu)")}
                </div>
              )}
            </div>
          ))}
          <div ref={koniec} />

          <div className="space-y-2 rounded-lg border border-border bg-card p-3">
            <Textarea
              value={otazka}
              onChange={(e) => setOtazka(e.target.value.slice(0, MAX_DLZKA_OTAZKY))}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void odosli();
              }}
              placeholder={t(
                "Napíšte otázku, napr. Kedy si môžem odpočítať DPH z prijatej faktúry?",
              )}
              rows={3}
              aria-label={t("Otázka")}
            />
            <div className="flex flex-wrap items-end justify-between gap-2">
              <div className="flex flex-wrap items-end gap-3">
                <label className="flex flex-col gap-1 text-xs text-muted-foreground">
                  {t("Dátum situácie")}
                  <Input
                    type="date"
                    value={datum}
                    onChange={(e) => e.target.value && setDatum(e.target.value)}
                    className="h-8 w-40"
                  />
                </label>
                <label className="flex flex-col gap-1 text-xs text-muted-foreground">
                  {t("Krajina")}
                  <select
                    value={krajina}
                    onChange={(e) => setKrajina(e.target.value === "CZ" ? "CZ" : "SK")}
                    className="h-8 rounded-md border border-input bg-background px-2 text-sm text-foreground"
                  >
                    <option value="SK">{t("Slovensko")}</option>
                    <option value="CZ">{t("Česko")}</option>
                  </select>
                </label>
              </div>
              <Button
                onClick={() => void odosli()}
                disabled={bezi || otazka.trim().length < 3}
                size="sm"
              >
                {bezi ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                {t("Opýtať sa")}
              </Button>
            </div>
          </div>
        </div>
      </PageBody>
    </>
  );
}

function OdpovedKarta({ o }: { o: Odpoved }) {
  const { t } = useT();
  const [nastrojeOtvorene, setNastrojeOtvorene] = useState(false);
  return (
    <div className="space-y-3 rounded-lg border border-border bg-card px-4 py-3 text-sm">
      <div className="prose prose-sm max-w-none dark:prose-invert">
        <MarkdownAi>{o.text}</MarkdownAi>
      </div>
      {o.neuplna && (
        <div className="text-xs text-amber-700 dark:text-amber-400">
          {t("Odpoveď nemusí byť úplná (limit kôl alebo času).")}
        </div>
      )}
      {o.citacie.length > 0 && (
        <div className="border-t border-border pt-2">
          <div className="mb-1 flex items-center gap-1 text-xs font-medium text-muted-foreground">
            <BookOpen className="h-3.5 w-3.5" /> {t("Citácie")}
          </div>
          <ul className="space-y-1">
            {o.citacie.map((c, i) => (
              <li key={i} className="flex flex-wrap items-baseline gap-x-2 text-xs">
                {c.url ? (
                  <a
                    href={c.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-medium text-primary underline-offset-2 hover:underline"
                  >
                    {c.oznacenie} · {c.predpis}
                    <ExternalLink className="h-3 w-3" />
                  </a>
                ) : (
                  <span className="font-medium">
                    {c.oznacenie} · {c.predpis}
                  </span>
                )}
                {c.znenie_od && (
                  <span className="text-muted-foreground">
                    {t("znenie účinné od {d}", { d: datumSk(c.znenie_od) })}
                  </span>
                )}
                {c.mimo_bazy ? (
                  <span className="rounded bg-amber-500/15 px-1 text-amber-700 dark:text-amber-400">
                    {t("mimo znalostnej bázy")}
                  </span>
                ) : !c.overena ? (
                  <span className="rounded bg-destructive/10 px-1 text-destructive">
                    {t("neoverené — AI ustanovenie nenačítala")}
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      )}
      {o.nastroje.length > 0 && (
        <div className="border-t border-border pt-2">
          <button
            type="button"
            onClick={() => setNastrojeOtvorene((x) => !x)}
            className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
            aria-expanded={nastrojeOtvorene}
          >
            <Wrench className="h-3.5 w-3.5" />
            {t("Použité nástroje ({n})", { n: o.nastroje.length })}
            <ChevronDown
              className={`h-3.5 w-3.5 transition-transform ${nastrojeOtvorene ? "rotate-180" : ""}`}
            />
          </button>
          {nastrojeOtvorene && (
            <ul className="mt-1 space-y-1 font-mono text-[11px] text-muted-foreground">
              {o.nastroje.map((n, i) => (
                <li key={i} className={`break-all ${n.chyba ? "text-destructive" : ""}`}>
                  {n.nazov} {n.vstup} → {n.vysledok} ({n.ms} ms)
                </li>
              ))}
              <li>
                {o.model} · {t("kôl: {n}", { n: o.kola })}
              </li>
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
