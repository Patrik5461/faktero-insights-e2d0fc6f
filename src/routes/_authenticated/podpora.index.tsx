import { createFileRoute, Link } from "@tanstack/react-router";
import { useT } from "@/lib/i18n/useT";
import { preloz } from "@/lib/i18n/jazyk";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  BookOpen,
  ChevronRight,
  LifeBuoy,
  Loader2,
  Mail,
  MessageSquarePlus,
  Phone,
  Search,
  Sparkles,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader, PageBody } from "@/components/faktero/AppShell";
import { getActiveCompanyId } from "@/lib/faktero/active-company";
import { useZatvorNaEscape } from "@/hooks/useZatvorNaEscape";
import { zalozPoziadavkuFn } from "@/lib/faktero/podpora.functions";
import {
  KATEGORIE,
  cisloPoziadavky,
  neprecitanaPreZakaznika,
  type KategoriaPoziadavky,
} from "@/lib/faktero/podpora";
import { PodporaStavWeb } from "@/components/faktero/PodporaStav";
import { NacitavanieStav } from "@/components/faktero/web/StavyObsahu";
import { TelegramOdkaz, TelegramTlacidlo } from "@/components/faktero/TelegramOdkaz";
import { useTelegramPodpora } from "@/hooks/useTelegramPodpora";
import { WhatsAppOdkaz, WhatsAppTlacidlo } from "@/components/faktero/WhatsAppOdkaz";
import { useWhatsAppPodpora } from "@/hooks/useWhatsAppPodpora";
import { hladajVManualoch, type Clanok, type Vysledok } from "@/lib/faktero/pomoc-hladanie";
import { useListFilters, zoznamSearch } from "@/hooks/useListFilters";
import { useStrankovanie } from "@/hooks/useStrankovanie";

export const Route = createFileRoute("/_authenticated/podpora/")({
  head: ({ match }) => ({ meta: [{ title: preloz(match.context.jazyk ?? "sk", "Pomoc a podpora — Faktero") }] }),
  validateSearch: (s: Record<string, unknown>) => zoznamSearch(s),
  component: PodporaPage,
});

/** Najčastejšie otázky ľudí — rovno na manuál, bez hľadania. */
const CASTE = [
  { cesta: "/pomoc/faktury", nazov: "Vystavenie a odoslanie faktúry" },
  { cesta: "/pomoc/banka", nazov: "Párovanie platieb z banky" },
  { cesta: "/pomoc/doklady", nazov: "Skenovanie bločkov a dokladov" },
  { cesta: "/pomoc/pohoda", nazov: "Prepojenie s Pohodou" },
  { cesta: "/pomoc/efaktura", nazov: "eFaktúra 2027" },
  { cesta: "/pomoc/woocommerce", nazov: "Faktúry z e-shopu" },
];

type RiadokPoziadavky = {
  id: string;
  cislo: number;
  predmet: string;
  stav: string;
  kategoria: string;
  posledna_sprava_at: string;
  posledna_od: string;
  zakaznik_videl_at: string | null;
  podpora_videla_at: string | null;
};

function PodporaPage() {
  const { t } = useT();
  const [otazka, setOtazka] = useState("");
  const [clanky, setClanky] = useState<Clanok[] | null>(null);
  const [poziadavky, setPoziadavky] = useState<RiadokPoziadavky[] | null>(null);
  const [nova, setNova] = useState(false);
  // Bez nastaveného bota hlavička nedostane prázdny stĺpec akcií.
  const telegram = useTelegramPodpora();
  const whatsapp = useWhatsAppPodpora();
  // Požiadavky pribúdajú roky — po 15/50/200/Všetky na stranu.
  const lf = useListFilters({ pageSizeKey: "podpora-poziadavky" });
  const strankovanie = useStrankovanie(poziadavky ?? [], lf);

  const nacitaj = useCallback(async () => {
    const { data, error } = await supabase
      .from("podpora_poziadavky")
      .select(
        "id, cislo, predmet, stav, kategoria, posledna_sprava_at, posledna_od, zakaznik_videl_at, podpora_videla_at",
      )
      .order("posledna_sprava_at", { ascending: false })
      .limit(100);
    if (error) toast.error(error.message);
    setPoziadavky((data ?? []) as unknown as RiadokPoziadavky[]);
  }, []);

  useEffect(() => {
    void nacitaj();
  }, [nacitaj]);

  // Manuály sa načítajú, až keď človek začne písať — je to 150 kB textu.
  useEffect(() => {
    if (clanky || otazka.trim().length < 3) return;
    void import("@/lib/faktero/znalosti-manualy.json").then((m: any) =>
      setClanky((m.default ?? m).clanky as Clanok[]),
    );
  }, [otazka, clanky]);

  const vysledky: Vysledok[] = useMemo(
    () => (clanky ? hladajVManualoch(clanky, otazka) : []),
    [clanky, otazka],
  );
  const hlada = otazka.trim().length >= 3;

  return (
    <>
      <PageHeader
        title={t("Pomoc a podpora")}
        description={t("Nájdite odpoveď v manuáloch, opýtajte sa Faktero AI alebo napíšte nám — odpoveď uvidíte tu aj v e‑maile.")}
        help="/pomoc/podpora"
        action={
          telegram || whatsapp ? (
            <div className="flex min-w-0 flex-wrap items-start gap-3 lg:justify-end">
              {telegram && <TelegramTlacidlo />}
              {whatsapp && <WhatsAppTlacidlo />}
            </div>
          ) : undefined
        }
      />
      <PageBody>
        <div className="mx-auto max-w-4xl space-y-6">
          <div className="rounded-xl border border-border bg-card p-4 shadow-sm sm:p-5">
            <label className="relative block">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <input
                value={otazka}
                onChange={(e) => setOtazka(e.target.value)}
                placeholder={t("S čím potrebujete pomôcť? Napríklad „dobropis“ alebo „párovanie platieb“")}
                aria-label={t("Hľadať v pomoci")}
                className="h-11 w-full rounded-lg border border-input bg-background pl-9 pr-3 text-sm"
              />
            </label>

            {hlada ? (
              <div className="mt-4 space-y-2">
                {!clanky ? (
                  <div className="flex items-center gap-2 text-sm text-muted-foreground">
                    <Loader2 className="h-4 w-4 animate-spin" /> {t("Hľadám v manuáloch…")}
                  </div>
                ) : vysledky.length === 0 ? (
                  <p className="text-sm text-muted-foreground">{t("V manuáloch sme nič nenašli.")}</p>
                ) : (
                  vysledky.map((v, i) => (
                    <a
                      key={`${v.cesta}-${i}`}
                      href={v.cesta}
                      target="_blank"
                      rel="noopener"
                      className="block rounded-lg border border-border p-3 transition-colors hover:border-primary/40 hover:bg-accent"
                    >
                      <div className="text-sm font-medium">
                        {v.titulok} <span className="text-muted-foreground">· {v.nadpis}</span>
                      </div>
                      <div className="mt-1 text-xs text-muted-foreground">{v.ukazka}</div>
                    </a>
                  ))
                )}
                <div className="flex flex-wrap gap-2 pt-2">
                  <Link
                    to="/ai-asistent"
                    search={{ otazka: otazka.trim() }}
                    className="inline-flex items-center gap-1.5 rounded-md border border-input bg-card px-3 py-1.5 text-sm font-semibold transition-colors hover:bg-secondary"
                  >
                    <Sparkles className="h-4 w-4 text-primary" /> {t("Opýtať sa Faktero AI")}
                  </Link>
                  <button
                    onClick={() => setNova(true)}
                    className="inline-flex items-center gap-1.5 rounded-md border border-input bg-card px-3 py-1.5 text-sm font-semibold transition-colors hover:bg-secondary"
                  >
                    <MessageSquarePlus className="h-4 w-4 text-primary" /> {t("Napísať podpore")}
                  </button>
                </div>
              </div>
            ) : (
              <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {CASTE.map((c) => (
                  <a
                    key={c.cesta}
                    href={c.cesta}
                    target="_blank"
                    rel="noopener"
                    className="flex min-w-0 items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 text-sm font-medium transition-colors hover:border-primary/40 hover:bg-accent"
                  >
                    {t(c.nazov)} <ChevronRight className="h-4 w-4 text-muted-foreground" />
                  </a>
                ))}
              </div>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <a
              href="/pomoc"
              target="_blank"
              rel="noopener"
              className="rounded-xl border border-border bg-card p-4 shadow-sm transition-colors hover:border-primary/40 hover:bg-accent"
            >
              <BookOpen className="h-5 w-5 text-primary" />
              <div className="mt-2 font-semibold">{t("Všetky manuály")}</div>
              <p className="mt-1 text-xs text-muted-foreground">
                {t("Návody ku každej agende, krok za krokom.")}
              </p>
            </a>
            <Link
              to="/ai-asistent"
              className="rounded-xl border border-border bg-card p-4 shadow-sm transition-colors hover:border-primary/40 hover:bg-accent"
            >
              <Sparkles className="h-5 w-5 text-primary" />
              <div className="mt-2 font-semibold">Faktero AI</div>
              <p className="mt-1 text-xs text-muted-foreground">
                {t("Odpovie na otázky o vašich faktúrach aj o tom, ako čo vo Fakteri spraviť.")}
              </p>
            </Link>
            <button
              onClick={() => setNova(true)}
              className="rounded-xl border border-border bg-card p-4 text-left shadow-sm transition-colors hover:border-primary/40 hover:bg-accent"
            >
              <LifeBuoy className="h-5 w-5 text-primary" />
              <div className="mt-2 font-semibold">{t("Napísať podpore")}</div>
              <p className="mt-1 text-xs text-muted-foreground">
                {t("Otázka, chyba alebo nápad — odpovieme v pracovné dni spravidla do 24 hodín.")}
              </p>
            </button>
          </div>

          <div className="rounded-xl border border-border bg-card shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border p-4">
              <h2 className="text-base font-semibold">{t("Moje požiadavky")}</h2>
              <button
                onClick={() => setNova(true)}
                className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary-hover"
              >
                <MessageSquarePlus className="h-4 w-4" /> {t("Nová požiadavka")}
              </button>
            </div>
            {poziadavky === null ? (
              <NacitavanieStav className="py-8" />
            ) : poziadavky.length === 0 ? (
              <p className="p-6 text-center text-sm text-muted-foreground">
                {t("Zatiaľ ste nám nepísali. Keď niečo nebude jasné, napíšte — odpoveď nájdete tu.")}
              </p>
            ) : (
              <ul>
                {strankovanie.viditelne.map((p) => {
                  const nove = neprecitanaPreZakaznika(p);
                  return (
                    <li key={p.id} className="border-b border-border last:border-0">
                      <Link
                        to="/podpora/$id"
                        params={{ id: p.id }}
                        className="flex flex-wrap items-center gap-x-3 gap-y-1 p-4 transition-colors hover:bg-accent"
                      >
                        <span className="cislo-dokladu whitespace-nowrap text-xs text-muted-foreground">
                          {cisloPoziadavky(p.cislo)}
                        </span>
                        <span
                          className={`min-w-0 flex-1 truncate text-sm ${nove ? "font-semibold" : ""}`}
                        >
                          {p.predmet}
                        </span>
                        {nove && (
                          <span className="rounded-full bg-primary px-2 py-0.5 text-xs font-semibold text-primary-foreground">
                            {t("Nová odpoveď")}
                          </span>
                        )}
                        <PodporaStavWeb stav={p.stav} />
                        <span className="whitespace-nowrap text-xs tabular-nums text-muted-foreground">
                          {new Date(p.posledna_sprava_at).toLocaleDateString("sk-SK")}
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
          {strankovanie.stranky()}

          <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-muted-foreground">
            <a
              href="mailto:podpora@faktero.sk"
              className="inline-flex items-center gap-1.5 hover:text-foreground"
            >
              <Mail className="h-4 w-4" /> podpora@faktero.sk
            </a>
            <a
              href="tel:+421902101967"
              className="inline-flex items-center gap-1.5 hover:text-foreground"
            >
              <Phone className="h-4 w-4" /> +421 902 101 967
            </a>
            <TelegramOdkaz />
            <WhatsAppOdkaz />
          </div>
        </div>
      </PageBody>

      {nova && (
        <NovaPoziadavka
          predvolenyText={otazka.trim().length >= 3 ? otazka.trim() : ""}
          onZavri={() => setNova(false)}
          onZalozena={() => {
            setNova(false);
            void nacitaj();
          }}
        />
      )}
    </>
  );
}

function NovaPoziadavka({
  predvolenyText,
  onZavri,
  onZalozena,
}: {
  predvolenyText: string;
  onZavri: () => void;
  onZalozena: () => void;
}) {
  const { t } = useT();
  useZatvorNaEscape(onZavri);
  const zaloz = useServerFn(zalozPoziadavkuFn);
  const [kategoria, setKategoria] = useState<KategoriaPoziadavky>("otazka");
  const [predmet, setPredmet] = useState("");
  const [text, setText] = useState(predvolenyText);
  const [posielam, setPosielam] = useState(false);

  async function odosli() {
    if (text.trim().length < 5) return toast.error(t("Napíšte aspoň vetu, nech vieme, s čím pomôcť."));
    setPosielam(true);
    try {
      const r = await zaloz({
        data: {
          kategoria: kategoria as "otazka" | "chyba" | "napad" | "predplatne",
          predmet: predmet.trim() || undefined,
          text: text.trim(),
          company_id: getActiveCompanyId() ?? undefined,
          url: window.location.href.slice(0, 300),
          user_agent: navigator.userAgent.slice(0, 400),
        },
      });
      toast.success(
        t("Požiadavka {cislo} je založená. Odpoveď príde aj e‑mailom.", { cislo: cisloPoziadavky(r.cislo) }),
      );
      onZalozena();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setPosielam(false);
    }
  }

  const pole = "mt-1 w-full rounded-md border border-input bg-background px-3 text-sm";
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-[color:var(--w-prekrytie)] p-4 backdrop-blur-[2px]" onClick={onZavri}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t("Nová požiadavka")}
        className="w-full max-w-lg rounded-2xl border border-border bg-card p-5 shadow-2xl sm:p-6 max-h-[calc(100dvh-2rem)] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 className="text-lg font-semibold">{t("Napísať podpore")}</h3>
        <label className="mt-4 block text-sm">
          <span className="text-sm font-semibold text-foreground">{t("O čo ide")}</span>
          <select
            value={kategoria}
            onChange={(e) => setKategoria(e.target.value as KategoriaPoziadavky)}
            className={`${pole} h-9`}
          >
            {KATEGORIE.map((k) => (
              <option key={k.kod} value={k.kod}>
                {t(k.nazov)}
              </option>
            ))}
          </select>
        </label>
        <label className="mt-3 block text-sm">
          <span className="text-sm font-semibold text-foreground">{t("Predmet (nepovinné)")}</span>
          <input
            value={predmet}
            onChange={(e) => setPredmet(e.target.value)}
            maxLength={200}
            placeholder={t("Krátko, napríklad „Nejde odoslať faktúru e-mailom“")}
            className={`${pole} h-9`}
          />
        </label>
        <label className="mt-3 block text-sm">
          <span className="text-sm font-semibold text-foreground">{t("Správa")}</span>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={6}
            maxLength={10000}
            placeholder={t("Čo ste robili, čo ste čakali a čo sa stalo. Číslo faktúry alebo dokladu nám veľmi pomôže.")}
            className={`${pole} py-2`}
          />
        </label>
        <p className="mt-2 text-xs text-muted-foreground">
          {t("Pripojíme aj firmu, stránku a prehliadač — nemusíte ich vypisovať.")}
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <button
            onClick={onZavri}
            className="rounded-md border border-input bg-card px-3 py-2 text-sm font-semibold transition-colors hover:bg-secondary"
          >
            {t("Zrušiť")}
          </button>
          <button
            onClick={() => void odosli()}
            disabled={posielam}
            className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary-hover disabled:opacity-50"
          >
            {posielam && <Loader2 className="h-4 w-4 animate-spin" />}
            {t("Odoslať")}
          </button>
        </div>
      </div>
    </div>
  );
}
