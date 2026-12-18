import { udajeMailuFaktury } from "@/lib/mobile/mail-faktury";
import { useEffect, useMemo, useState } from "react";
import { useOperacia } from "@/lib/mobile/server-most";
import { toast } from "sonner";
import {
  Ban,
  BellRing,
  Check,
  CloudOff,
  ExternalLink,
  FileText,
  Mail,
  Pencil,
  Search,
  Share2,
  Send,
  Trash2,
  Undo2,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { MobilObrazovka, Pracujem, VelkeTlacidlo } from "./MobilChrome";
import { PrilohyAppka } from "./PrilohyAppka";
import { OdoslanieEfaktury } from "./OdoslanieEfaktury";
import { SablonaMailu, type VybranaSablona } from "./SablonaMailu";
import { OznacenieDokladu, type OznacenieDokladu as Oznacenie } from "./DokladOznacenie";
import { useDatumPredOdoslanim } from "./datum-pred-odoslanim";
import { datum } from "./PrijateDoklady";
import { otvorPdfFaktury, zdielajPdfFaktury } from "./pdf-faktury";
import { useVystupAppky } from "@/lib/mobile/vystup";
import { PoznamkaVystupu } from "./PoznamkaVystupu";
import type { OdlozenaFaktura } from "@/lib/mobile/faktury-fronta";
import { moznoUpravit } from "@/lib/mobile/faktura-uprava";
import {
  akcieFakturyAppky,
  hlavickaMesiaca,
  jeNeuhradenaVZozname,
  jePoSplatnostiVZozname,
  jeZamknuta,
  typDokladu,
} from "@/lib/mobile/akcie-faktury-appky";
import { zaregistrujSpat } from "@/lib/mobile/spat-android";
import { potvrd, zadaj } from "@/lib/potvrdenie";
import { zostavaUhradit } from "@/lib/faktero/zaloha";
import { formatovacMeny } from "@/lib/faktero/mena";

import { usePreklad } from "@/lib/mobile/preklady/hook";
import type { Kluc } from "@/lib/mobile/preklady";
import {
  Card,
  datumKratky,
  FilterChips,
  ListCard,
  ListRow,
  PrazdnyStav,
  SectionHeader,
  StatusBadge,
  type Ton,
} from "./ui";
import { dnesBratislava } from "@/lib/faktero/datum-vystavenia";
import { prejdeFiltromEfaktury, type StavEfaktury } from "@/lib/faktero/efaktura/stav-efaktury";
import { OdznakEfaktury, SekciaEfaktury } from "./EfakturaStav";
import { adresatiOdberatela } from "@/lib/faktero/dalsie-emaily";
/**
 * Vystavené faktúry v telefóne.
 *
 * Okrem PDF, odoslania a označenia úhrady sa dá faktúra aj **opraviť** a
 * **zmazať** — preklep sa nájde aj vtedy, keď je človek u zákazníka a počítač
 * je ďaleko. Platia rovnaké pravidlá ako na webe (`lib/mobile/faktura-uprava`):
 * stornovaná sa neopravuje, mazanie je mäkké a faktúra hýbuca skladom patrí na
 * počítač.
 */

type Faktura = {
  id: string;
  invoice_number: string;
  customer_name: string | null;
  customer_email: string | null;
  total: number | string;
  currency: string | null;
  issue_date: string;
  due_date: string;
  status: string;
  type: string;
  paid_at: string | null;
  sent_at: string | null;
  /** Stav eFaktúry — server ho pribalí k zoznamu (`null` = neodišla eFaktúrou). */
  efaktura?: StavEfaktury | null;
  /*
    Polia, ktoré pribaľuje server k zoznamu (agent A, 18. 12. 2026). Staršia
    pamäť telefónu ich nemá — vtedy platí, čo sa dá zistiť bez nich.
  */
  delivery_date?: string | null;
  datum_dph?: string | null;
  /** Odovzdaná do účtovného programu — opraviť/zmazať až po vrátení na webe. */
  exported_at?: string | null;
  /** Uzavreté obdobie firmy (`companies.locked_until`). */
  locked_until?: string | null;
  /** Odpočítaná záloha (vyúčtovacia faktúra). */
  advance_amount?: number | string | null;
  /** Zostáva uhradiť po odpočte zálohy a čiastočných úhradách (`zostavaPoUhradach`). */
  zostava_uhradit?: number | string | null;
};

/** Zostáva k úhrade — zo servera, inak aspoň po odpočte zálohy (ako web `zostavaUhradit`). */
export function zostavaKUhrade(
  f: Pick<Faktura, "total" | "advance_amount" | "zostava_uhradit">,
): number {
  if (f.zostava_uhradit != null && Number.isFinite(Number(f.zostava_uhradit)))
    return Number(f.zostava_uhradit);
  return zostavaUhradit(f.total, f.advance_amount);
}

function suma(v: unknown, mena = "EUR", loc = "sk-SK"): string {
  const n = Number(v);
  if (!Number.isFinite(n)) return "—";
  return formatovacMeny(mena, loc)(n);
}

function nazovMesiaca(kluc: string, loc: string): string {
  const [r, m] = kluc.split("-").map(Number);
  return new Date(r, (m || 1) - 1, 1).toLocaleDateString(loc, {
    month: "long",
    year: "numeric",
  });
}

/**
 * Stav faktúry pre zoznam.
 *
 * „Po splatnosti" sa počíta z dátumu, nie zo stĺpca `status` — ten sa na
 * `overdue` nikde v aplikácii neprepisuje a faktúra po termíne by sa tvárila
 * ako bežná vystavená.
 */
/* Vracia kľúč, nie hotový text — funkcia je mimo komponentu a preklad tam
   nedosiahne. Prekladá sa až tam, kde sa odznak kreslí. */
export function stav(f: Pick<Faktura, "status" | "type" | "due_date">): { kluc: Kluc; ton: Ton } {
  if (f.status === "paid") return { kluc: "faktury.stav.uhradena", ton: "zelena" };
  if (f.status === "cancelled") return { kluc: "faktury.stav.stornovana", ton: "neutral" };
  if (f.status === "draft") return { kluc: "faktury.stav.navrh", ton: "neutral" };
  /* Dobropis nikto neuhrádza — červené „Po splatnosti" pri ňom strašilo. */
  if (f.type === "credit_note") return { kluc: "faktury.stav.dobropis", ton: "neutral" };
  /* Daňový doklad k platbe potvrdzuje prijatú platbu — nie je to pohľadávka, splatnosť nemá zmysel. */
  if (f.type === "advance_payment") return { kluc: "faktury.stav.vystavena", ton: "neutral" };
  if (f.due_date < dnesBratislava()) return { kluc: "faktury.stav.poSplatnosti", ton: "cervena" };
  return { kluc: "faktury.stav.neuhradena", ton: "neutral" };
}

/** Filter nad zoznamom. Zodpovedá tomu, na čo sa človek pýta najčastejšie. */
export type Filter =
  | "vsetky"
  | "neuhradene"
  | "poSplatnosti"
  | "uhradene"
  /* eFaktúra — chipy sa ukážu len firme, ktorá nejakú eFaktúru poslala. */
  | "efOdoslane"
  | "efChyba";

export function prejdeFiltrom(
  f: Pick<Faktura, "status" | "type" | "due_date" | "efaktura"> & { paid_at?: string | null },
  filter: Filter,
): boolean {
  if (filter === "vsetky") return true;
  if (filter === "efOdoslane") return prejdeFiltromEfaktury(f.efaktura, "odoslane");
  if (filter === "efChyba") return prejdeFiltromEfaktury(f.efaktura, "chyba");
  if (filter === "uhradene") return f.status === "paid";
  /*
    Neuhradené ako Prehľad (`jeOtvorena`): koncept, storno, dobropis ani daňový
    doklad k platbe nie sú pohľadávka. Neuhradená zálohová faktúra navyše áno
    — v zozname nesie odznak „Zálohová“.
  */
  if (filter === "poSplatnosti") return jePoSplatnostiVZozname(f, dnesBratislava());
  return jeNeuhradenaVZozname(f);
}

export function VystaveneFaktury({
  firma,
  onSpat,
  onNova,
  onUprav,
}: {
  firma: { id: string; name: string };
  onSpat: () => void;
  onNova: () => void;
  /** Otvorí opravu faktúry — obrazovku vlastní `MobilApp`, nie tento zoznam. */
  onUprav: (faktura: { id: string; invoice_number: string }) => void;
}) {
  const { t, mnozne, locale: loc } = usePreklad();
  const nacitaj = useOperacia("faktury-zoznam");
  const [faktury, setFaktury] = useState<Faktura[] | null>(null);
  const [hladanie, setHladanie] = useState("");
  const [filter, setFilter] = useState<Filter>("vsetky");
  const [hladanieOtvorene, setHladanieOtvorene] = useState(false);
  const [otvorena, setOtvorena] = useState<Faktura | null>(null);
  /** Zoznam sa nepodarilo načítať a nebolo z čoho vziať starší. */
  const [nedostupne, setNedostupne] = useState(false);
  /** Faktúry vystavené bez signálu, ktoré ešte len čakajú na odoslanie. */
  const [cakajuce, setCakajuce] = useState<OdlozenaFaktura[]>([]);
  /** Zoznam je z pamäte telefónu (čas uloženia) — stav eFaktúry nemusí byť čerstvý. */
  const [zPamateKedy, setZPamateKedy] = useState<number | null>(null);

  async function obnov() {
    const { ulozDoPamate, zPamate } = await import("@/lib/mobile/jazdy-lokalne");
    const kluc = `faktury:${firma.id}`;

    // Najprv sa skúsi odoslať, čo leží v telefóne — človek sem po návrate
    // signálu chodí prvý a čaká, že sa to pohne, kým sa pozerá.
    try {
      const { posliFaktury } = await import("@/lib/mobile/offline-queue");
      const odoslane = await posliFaktury(firma.id);
      if (odoslane > 0) {
        toast.success(
          odoslane === 1
            ? t("faktury.odlozenaVystavena")
            : t("faktury.vystavenychPocet", { pocet: odoslane }),
        );
      }
    } catch {
      /* zoznam sa aj tak načíta; fronta to skúsi znova */
    }
    try {
      const { cakajuceFaktury } = await import("@/lib/mobile/faktury-fronta");
      setCakajuce(cakajuceFaktury(firma.id));
    } catch {
      setCakajuce([]);
    }

    try {
      const zoznam = (await nacitaj({ data: { company_id: firma.id } })) as Faktura[];
      setFaktury(zoznam);
      setZPamateKedy(null);
      void ulozDoPamate(kluc, zoznam);
    } catch (e: any) {
      // Bez pripojenia sa ukáže posledný známy zoznam. Vystaviť ani odoslať sa
      // offline nedá, ale pozrieť sa, kto nezaplatil, áno — a to je v teréne
      // najčastejšia otázka.
      const zapamatane = await zPamate<Faktura[]>(kluc);
      if (zapamatane?.hodnota?.length) {
        setFaktury(zapamatane.hodnota);
        setZPamateKedy(zapamatane.kedy);
        toast.message(t("faktury.bezPripojenia"), {
          description: new Date(zapamatane.kedy).toLocaleString(loc),
        });
      } else {
        // Tvrdiť „zatiaľ žiadne faktúry" by bola nepravda — vieme len to, že
        // sme sa ich nedopýtali. Kto to prvýkrát otvorí bez signálu, by inak
        // uveril, že o doklady prišiel.
        const { isOnline } = await import("@/lib/mobile/offline-queue");
        setNedostupne(!(await isOnline()));
        if (await isOnline()) toast.error(e?.message ?? t("faktury.chybaNacitania"));
        setFaktury([]);
      }
    }
  }

  useEffect(() => {
    obnov();
    // eslint-disable-next-line
  }, [firma.id]);

  const najdene = useMemo(() => {
    const q = hladanie.trim().toLowerCase();
    const podlaFiltra = (faktury ?? []).filter((f) => prejdeFiltrom(f, filter));
    if (!q) return podlaFiltra;
    return podlaFiltra.filter((f) =>
      [f.invoice_number, f.customer_name]
        .filter(Boolean)
        .some((x) => String(x).toLowerCase().includes(q)),
    );
  }, [faktury, hladanie, filter]);

  /* Chipy eFaktúry len vtedy, keď je čo filtrovať — inak by len zaberali miesto. */
  const maEfaktury = useMemo(() => (faktury ?? []).some((f) => f.efaktura), [faktury]);

  /* Android Späť z detailu vráti do zoznamu, nie na Domov. */
  useEffect(() => {
    if (!otvorena) return;
    return zaregistrujSpat(() => {
      setOtvorena(null);
      return true;
    });
  }, [otvorena]);

  const mesiace = useMemo(() => {
    const mapa = new Map<string, Faktura[]>();
    for (const f of najdene) {
      const kluc = f.issue_date.slice(0, 7);
      if (!mapa.has(kluc)) mapa.set(kluc, []);
      mapa.get(kluc)!.push(f);
    }
    return [...mapa.entries()].sort((a, b) => b[0].localeCompare(a[0]));
  }, [najdene]);

  if (otvorena) {
    return (
      <DetailFaktury
        faktura={otvorena}
        zPamateKedy={zPamateKedy}
        onSpat={() => setOtvorena(null)}
        onUprav={onUprav}
        firmaId={firma.id}
        onObnov={() => void obnov()}
        onZmena={async () => {
          setOtvorena(null);
          setFaktury(null);
          await obnov();
        }}
      />
    );
  }

  if (faktury === null) return <Pracujem text={t("faktury.nacitavam")} />;

  return (
    <MobilObrazovka
      velkyNadpis
      title={t("tab.faktury")}
      subtitle={firma.name}
      onBack={onSpat}
      akcia={
        <button
          onClick={() => setHladanieOtvorene((v) => !v)}
          aria-label={t("faktury.hladatKratke")}
          aria-pressed={hladanieOtvorene}
          className="grid h-11 w-11 place-items-center rounded-full text-app-text active:bg-app-ramik"
        >
          <Search className="h-5 w-5" />
        </button>
      }
    >
      <div className="mb-4">
        <FilterChips
          ariaLabel={t("faktury.filtre")}
          aktivna={filter}
          onZmen={setFilter}
          moznosti={[
            { kod: "vsetky", popis: t("faktury.filterVsetky") },
            { kod: "neuhradene", popis: t("faktury.filterNeuhradene") },
            { kod: "poSplatnosti", popis: t("faktury.filterPoSplatnosti") },
            { kod: "uhradene", popis: t("faktury.filterUhradene") },
            ...(maEfaktury || filter === "efOdoslane" || filter === "efChyba"
              ? [
                  { kod: "efOdoslane" as const, popis: t("efs.filterOdoslane") },
                  { kod: "efChyba" as const, popis: t("efs.filterChyba") },
                ]
              : []),
          ]}
        />
      </div>

      {cakajuce.length > 0 && (
        <div className="mb-4 rounded-app border border-app-ramik bg-app-zelena-jemna p-4">
          <div className="flex items-center gap-2 text-[14px] font-medium">
            <CloudOff className="h-4 w-4 shrink-0" />
            {t("faktury.cakaNaOdoslanie", {
              pocet: `${cakajuce.length} ${mnozne(cakajuce.length, {
                one: t("spolocne.faktura1"),
                few: t("spolocne.faktura2"),
                other: t("spolocne.faktura5"),
              })}`,
            })}
          </div>
          <div className="mt-2 space-y-1.5">
            {cakajuce.map((f) => (
              <div key={f.id} className="flex items-baseline justify-between gap-2 text-[13px]">
                <span className="min-w-0 truncate">
                  {/* Bez rezervovaného čísla ho faktúra ešte nemá — vypísať
                      hocijaké by znamenalo, že si ho niekto poznačí. */}
                  {f.cislo ? `${f.cislo} · ` : ""}
                  {f.odberatel}
                </span>
                <span className="shrink-0 tabular-nums">{suma(f.spolu, f.vstup.currency || "EUR", loc)}</span>
              </div>
            ))}
          </div>
          <p className="mt-2 text-[12px] leading-snug text-app-text-2">
            {t("faktury.odosluSaSamy2")}
          </p>
        </div>
      )}

      {(hladanieOtvorene || hladanie) && (
        <div className="relative mb-4">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-app-text-3" />
          <input
            autoFocus
            value={hladanie}
            onChange={(e) => setHladanie(e.target.value)}
            placeholder={t("faktury.hladat")}
            className="w-full rounded-app border border-app-ramik bg-app-karta py-3 pl-9 pr-3 text-[15px] text-app-text shadow-app"
          />
        </div>
      )}

      {najdene.length === 0 ? (
        <PrazdnyStav
          icon={FileText}
          title={
            hladanie
              ? t("faktury.nicSaNenaslo")
              : nedostupne
                ? t("faktury.bezPripojeniaNacitanie")
                : t("faktury.ziadne")
          }
          popis={nedostupne && !hladanie ? t("faktury.bezZoznamu") : undefined}
          akcia={
            !hladanie && !nedostupne ? (
              <button onClick={onNova} className="text-[15px] font-medium text-app-zelena">
                {t("faktury.vystavPrvu")}
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-5">
          {mesiace.map(([kluc, riadky]) => {
            /*
              „N ×“ počíta len to, čo je v súčte — zálohová, doklad k platbe,
              koncept a storno idú do „+M mimo súčtu“.
            */
            const h = hlavickaMesiaca(riadky);
            const casti =
              h.pocet === 0
                ? [`${riadky.length} ×`]
                : [
                    `${h.pocet} ×`,
                    ...(h.spolu !== null && h.mena ? [suma(h.spolu, h.mena, loc)] : []),
                    ...(h.mimo > 0 ? [t("faktury.mimoSuctu", { n: h.mimo })] : []),
                  ];
            return (
              <div key={kluc}>
                <SectionHeader title={nazovMesiaca(kluc, loc)} right={casti.join(" · ")} />
                <ListCard>
                  {riadky.map((f) => {
                    const s = stav(f);
                    return (
                      <ListRow
                        key={f.id}
                        title={f.customer_name ?? t("faktury.bezOdberatela")}
                        subtitle={
                          <span className="flex items-center gap-1.5">
                            <span className="truncate">{f.invoice_number}</span>
                            {(() => {
                              const typ = typDokladu(f.type);
                              // Pri dobropise to už hovorí stav.
                              return typ && s.kluc !== "faktury.stav.dobropis" ? (
                                <StatusBadge text={t(typ)} ton="neutral" />
                              ) : null;
                            })()}
                            <OdznakEfaktury stav={f.efaktura} />
                            {/* Uhradenej sa na splatnosť už nikto nepýta. */}
                            {f.status === "paid" ||
                            f.status === "cancelled" ||
                            f.type === "advance_payment" ? (
                              <StatusBadge text={t(s.kluc)} ton={s.ton} />
                            ) : s.ton === "cervena" ? (
                              <StatusBadge text={t(s.kluc)} ton="cervena" />
                            ) : (
                              <span className="shrink-0">
                                {t("faktury.splatnostSkratka", {
                                  den: datumKratky(f.due_date, loc),
                                })}
                              </span>
                            )}
                          </span>
                        }
                        right={suma(f.total, f.currency ?? "EUR", loc)}
                        onClick={() => setOtvorena(f)}
                      />
                    );
                  })}
                </ListCard>
              </div>
            );
          })}
        </div>
      )}
    </MobilObrazovka>
  );
}

/* ------------------------- Detail faktúry ------------------------- */

function DetailFaktury({
  faktura,
  firmaId,
  zPamateKedy,
  onSpat,
  onZmena,
  onObnov,
  onUprav,
}: {
  faktura: Faktura;
  firmaId: string;
  zPamateKedy: number | null;
  /** Obnoví zoznam bez zatvorenia detailu (napr. po odoslaní eFaktúry). */
  onObnov: () => void;
  onSpat: () => void;
  onZmena: () => void;
  onUprav: (faktura: { id: string; invoice_number: string }) => void;
}) {
  const { t, mnozne, locale: loc } = usePreklad();
  const pdfFn = useOperacia("faktura-pdf");
  const mailFn = useOperacia("faktura-email");
  const overDatum = useDatumPredOdoslanim();
  const paidFn = useOperacia("faktury-uhradene");
  /* Zmeny stavu idú cez server rovnako ako úhrada (agent A, 18. 12. 2026). */
  const stornoFn = useOperacia("faktura-storno");
  const neuhradenaFn = useOperacia("faktura-neuhradena");
  const odoslanaInakFn = useOperacia("faktura-odoslana-inak");
  const upomienkaFn = useOperacia("faktura-upomienka");
  /* Po skončení predplatného sa nedá zdieľať, posielať ani upomínať (náhľad áno). */
  const vystup = useVystupAppky(firmaId);
  /* Koľká upomienka je na rade — text sa s každou ďalšou pritvrdzuje. */
  const [poslanych, setPoslanych] = useState(0);
  /* Odoslania e-mailom (invoice_email_logs) — faktúru sa dá poslať aj viackrát. */
  const [odoslania, setOdoslania] = useState<{ kedy: string; komu: string }[]>([]);
  const [ukazOdoslania, setUkazOdoslania] = useState(false);
  /** Iná e-mailová šablóna než tá, ktorú by server vybral sám. */
  const [sablona, setSablona] = useState<VybranaSablona>(null);
  /** Komentár, stav a štítky — zoznam ich nenesie, dočítajú sa pri otvorení. */
  const [oznacenie, setOznacenie] = useState<(Oznacenie & { company_id: string }) | null>(null);

  /** Má faktúra položky viazané na sklad? Vtedy sa opravuje na počítači. */
  const [skladove, setSkladove] = useState<boolean | null>(null);
  /** Zľava alebo prenesenie po položkách — to sa opravuje len na počítači. */
  const [naPocitac, setNaPocitac] = useState<boolean | null>(null);
  const [mazem, setMazem] = useState(false);
  /** Zvýši sa po odoslaní eFaktúry — stav eFaktúry v detaile sa podľa neho načíta znova. */
  const [efakturaObnova, setEfakturaObnova] = useState(0);
  /*
    Komu mail odíde: hlavný e-mail a ďalšie e-maily odberateľa z adresára
    (server ich pri odoslaní doplní sám). Bez signálu ostane len hlavný.
  */
  const [adresati, setAdresati] = useState<string[]>([]);
  useEffect(() => {
    if (!faktura.customer_email) return;
    let zrusene = false;
    (async () => {
      const { data: f } = await supabase
        .from("invoices")
        .select("customer_id")
        .eq("id", faktura.id)
        .maybeSingle();
      if (!f?.customer_id) return;
      const { data: c } = await supabase
        .from("customers")
        .select("*")
        .eq("id", f.customer_id)
        .maybeSingle();
      if (!zrusene) setAdresati(adresatiOdberatela(faktura.customer_email, (c as any)?.dalsie_emaily));
    })().catch(() => {});
    return () => {
      zrusene = true;
    };
  }, [faktura.id, faktura.customer_email]);
  const komu = adresati.length > 1 ? adresati.join(", ") : (faktura.customer_email ?? "");

  useEffect(() => {
    supabase
      .from("invoice_email_logs")
      .select("sent_at, recipient_email")
      .eq("invoice_id", faktura.id)
      .eq("status", "sent")
      .order("sent_at", { ascending: false })
      .then(
        ({ data }) =>
          setOdoslania(
            (data ?? []).filter((r) => r.sent_at).map((r) => ({ kedy: r.sent_at as string, komu: r.recipient_email })),
          ),
        () => setOdoslania([]),
      );
  }, [faktura.id, faktura.sent_at]);

  useEffect(() => {
    supabase
      .from("invoice_reminders")
      .select("reminder_number")
      .eq("invoice_id", faktura.id)
      .eq("status", "sent")
      .then(({ data }) => setPoslanych(Math.max(0, ...(data ?? []).map((r) => r.reminder_number))));
    supabase
      .from("invoices")
      .select("id, company_id, komentar, stav_id, stitky")
      .eq("id", faktura.id)
      .maybeSingle()
      .then(
        ({ data }) => setOznacenie((data as any) ?? null),
        () => setOznacenie(null),
      );
    /*
      Zľava (na riadku aj na doklade) a prenesenie daňovej povinnosti po
      položkách sa v telefóne neopravujú: formulár ich nenačíta, takže uloženie
      by ich ticho zmazalo a prepočítalo súčty bez nich.
    */
    Promise.all([
      supabase
        .from("invoice_items")
        .select("stock_item_id, discount_percent, prenesenie")
        .eq("invoice_id", faktura.id),
      supabase.from("invoices").select("discount_total").eq("id", faktura.id).maybeSingle(),
    ]).then(
      ([{ data, error }, { data: hlavicka, error: chybaHlavicky }]) => {
        // Bez signálu to nevieme; vtedy sa oprava radšej neponúka, než by mala
        // rozhádzať sklad.
        setSkladove(error ? true : (data ?? []).some((r) => r.stock_item_id));
        setNaPocitac(
          error || chybaHlavicky
            ? true
            : Number(hlavicka?.discount_total ?? 0) !== 0 ||
                (data ?? []).some((r) => Number(r.discount_percent ?? 0) !== 0 || r.prenesenie),
        );
      },
      () => {
        setSkladove(true);
        setNaPocitac(true);
      },
    );
  }, [faktura.id]);
  const [busy, setBusy] = useState<
    "pdf" | "mail" | "paid" | "zdielam" | "upomienka" | "mazem" | "stav" | null
  >(null);

  /*
    Čo sa s faktúrou v jej stave smie (`akcie-faktury-appky`): odoslaná,
    uhradená či odovzdaná sa stornuje, zmazať sa dá len koncept a vystavená,
    ktorá ešte nikam neodišla.
  */
  const akcie = akcieFakturyAppky(faktura, dnesBratislava());
  const zamknuta = jeZamknuta(faktura);

  /** Zmena stavu cez server — rovnaký priebeh pre storno, neuhradenú a odoslanú. */
  async function zmenStav(volanie: () => Promise<unknown>, hlaska: string) {
    setBusy("stav");
    try {
      await volanie();
      toast.success(hlaska);
      onZmena();
    } catch (e: any) {
      toast.error(e?.message ?? t("faktury.chybaZmeny"));
      setBusy(null);
    }
  }

  async function stornuj() {
    const otazka = [
      t("faktury.naozajStornovat", { cislo: faktura.invoice_number }),
      faktura.status === "paid" ? t("faktury.stornoUhradenej") : null,
      // Daňový doklad k platbe ide do Pohody ako interný doklad — storno tam treba ručne.
      faktura.exported_at && faktura.type === "advance_payment" ? t("faktury.stornoPohoda") : null,
    ]
      .filter(Boolean)
      .join(" ");
    const ok = await potvrd(otazka, { potvrdit: t("faktury.stornovatKratke"), nebezpecne: true });
    if (!ok) return;
    await zmenStav(
      () => stornoFn({ data: { invoiceId: faktura.id } }),
      t("faktury.stornovanaHlaska", { cislo: faktura.invoice_number }),
    );
  }

  async function oznacNeuhradenu() {
    const ok = await potvrd(t("faktury.naozajNeuhradena", { cislo: faktura.invoice_number }), {
      potvrdit: t("faktury.oznacitNeuhradenu"),
    });
    if (!ok) return;
    await zmenStav(
      () => neuhradenaFn({ data: { invoiceId: faktura.id } }),
      t("faktury.oznacenaNeuhradena"),
    );
  }

  async function oznacOdoslanu() {
    await zmenStav(
      () => odoslanaInakFn({ data: { invoiceId: faktura.id } }),
      t("faktury.oznacenaOdoslana"),
    );
  }

  /**
   * Mäkké zmazanie — presne ako na webe. Doklad nezmizne z histórie, ale jeho
   * číslo sa uvoľní: `faktero_next_invoice_number` hľadá najnižšie voľné číslo
   * medzi živými faktúrami, takže ho dostane ďalšia vystavená a v rade
   * nevznikne diera.
   */
  async function zmaz() {
    setBusy("mazem");
    try {
      const { error } = await supabase
        .from("invoices")
        .update({ deleted_at: new Date().toISOString() })
        .eq("id", faktura.id);
      if (error) throw new Error(error.message);
      toast.success(t("faktury.zmazana", { cislo: faktura.invoice_number }));
      onZmena();
    } catch (e: any) {
      toast.error(e?.message ?? t("faktury.chybaMazania"));
    } finally {
      setBusy(null);
      setMazem(false);
    }
  }

  const mena = faktura.currency ?? "EUR";
  const s = stav(faktura);
  const typ = typDokladu(faktura.type);
  /* „Zostáva k úhrade“ len pri faktúre, na ktorej platbu sa čaká, a keď sa líši od celku. */
  const zostava = (() => {
    if (!jeNeuhradenaVZozname(faktura)) return null;
    const z = zostavaKUhrade(faktura);
    return Math.abs(z - Number(faktura.total)) >= 0.005 ? z : null;
  })();

  async function otvorPdf() {
    setBusy("pdf");
    try {
      await otvorPdfFaktury(() => pdfFn({ data: { invoiceId: faktura.id } }) as any);
    } catch (e: any) {
      toast.error(e?.message ?? t("faktury.chybaPdf"));
    } finally {
      setBusy(null);
    }
  }

  async function zdielaj() {
    if (!vystup.over()) return;
    setBusy("zdielam");
    try {
      const { zrusene } = await zdielajPdfFaktury(
        () => pdfFn({ data: { invoiceId: faktura.id } }) as any,
        faktura.invoice_number,
        `${t("nf.fakturaCislo", { cislo: faktura.invoice_number })} — ${suma(faktura.total, mena, loc)}.`,
      );
      setBusy(null);
      /*
        Po zdieľaní (WhatsApp, Messenger…) sa appka nedozvie, či správa
        odišla — opýta sa. Bez toho faktúra ostane „vystavená“ a vyzerá, že
        ju odberateľ nemá.
      */
      if (!zrusene && akcie.odoslaneInak) {
        const ano = await potvrd(t("faktury.poZdielaniOtazka", { cislo: faktura.invoice_number }), {
          potvrdit: t("faktury.oznacitOdoslanu"),
          zrusit: t("faktury.neskor"),
          nebezpecne: false,
        });
        if (ano) await oznacOdoslanu();
      }
    } catch (e: any) {
      toast.error(e?.message ?? t("faktury.chybaZdielania"));
      setBusy(null);
    }
  }

  async function posli() {
    if (!faktura.customer_email) return;
    if (!vystup.over()) return;
    // Prvé odoslanie len s dnešným dátumom vystavenia.
    const datumOk = await overDatum(faktura.id);
    if (!datumOk) return;
    setBusy("mail");
    try {
      /* Prílohy idú s faktúrou rovnako ako na webe, kde je voľba predvolene zapnutá. */
      await mailFn({
        data: udajeMailuFaktury({
          faktura: { ...faktura, customer_email: faktura.customer_email },
          sPrilohami: true,
          potvrdenyStaryDatum: datumOk.potvrdenyStaryDatum,
          sablona,
        }),
      });
      toast.success(t("nf.odoslaneNa", { email: komu }));
      onZmena();
    } catch (e: any) {
      toast.error(vystup.chyba(e, t("faktury.chybaOdoslania")));
      setBusy(null);
    }
  }

  async function posliUpomienku() {
    if (!faktura.customer_email) return;
    if (!vystup.over()) return;
    const cislo = Math.min(3, poslanych + 1) as 1 | 2 | 3;
    setBusy("upomienka");
    try {
      await upomienkaFn({
        data: {
          invoiceId: faktura.id,
          reminderNumber: cislo,
          recipient_email: faktura.customer_email,
          // Aj na ďalšie e-maily odberateľa z adresára.
          s_dalsimi_emailmi: true,
        },
      });
      setPoslanych(cislo);
      toast.success(t("faktury.upomienkaOdoslana", { n: cislo }));
    } catch (e: any) {
      toast.error(vystup.chyba(e, t("faktury.chybaUpomienky")));
    } finally {
      setBusy(null);
    }
  }

  /*
    Úhrada s dátumom — platba často prišla pred pár dňami, nie dnes. Okno
    s dátumom (predvolene dnes) je zároveň potvrdenie, aby sa faktúra
    neoznačila omylom jedným ťuknutím.
  */
  async function oznacUhradenu() {
    const dnes = dnesBratislava();
    const datumUhrady = await zadaj(
      t("faktury.datumUhradyOtazka", { cislo: faktura.invoice_number }),
      { typ: "date", predvolene: dnes },
      { potvrdit: t("faktury.oznacitUhradenu") },
    );
    if (datumUhrady === null) return;
    const den = datumUhrady.trim().slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(den)) return void toast.error(t("faktury.chybaZmeny"));
    if (den > dnes) return void toast.error(t("faktury.datumVBuducnosti"));
    setBusy("paid");
    try {
      await paidFn({ data: { invoiceIds: [faktura.id], paid_at: den } });
      toast.success(t("faktury.oznacenaUhradena"));
      onZmena();
    } catch (e: any) {
      toast.error(e?.message ?? t("faktury.chybaZmeny"));
      setBusy(null);
    }
  }

  if (busy)
    return (
      <Pracujem
        text={
          busy === "pdf" || busy === "zdielam" ? t("faktury.pripravujemPdf") : t("faktury.pracujem")
        }
      />
    );

  return (
    <MobilObrazovka
      title={faktura.invoice_number}
      subtitle={faktura.customer_name ?? undefined}
      onBack={onSpat}
    >
      <div className="space-y-4">
        <Card className="p-4">
          {/*
            Neuhradená faktúra ukazuje, koľko ešte zostáva zaplatiť — po
            odpočte zálohy a čiastočných úhradách, ako web. Celková suma
            ostáva v riadku pod tým.
          */}
          {zostava !== null && (
            <div className="mb-1 text-[13px] text-app-text-2">{t("faktury.zostavaUhradit")}</div>
          )}
          <div className="text-[30px] font-bold leading-none tabular-nums text-app-text">
            {suma(zostava ?? faktura.total, mena, loc)}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <StatusBadge text={t(s.kluc)} ton={s.ton} />
            {typ && s.kluc !== "faktury.stav.dobropis" && <StatusBadge text={t(typ)} ton="neutral" />}
          </div>
        </Card>

        <div className="space-y-2 rounded-app border border-app-ramik bg-app-karta p-4 text-[14px] shadow-app">
          {zostava !== null && (
            <Riadok label={t("faktury.celkom")} value={suma(faktura.total, mena, loc)} />
          )}
          <Riadok label={t("faktury.vystavena")} value={datum(faktura.issue_date, loc)} />
          <Riadok label={t("faktury.splatna")} value={datum(faktura.due_date, loc)} />
          {faktura.paid_at && (
            <Riadok label={t("faktury.uhradena")} value={datum(faktura.paid_at, loc)} />
          )}
          {faktura.sent_at && odoslania.length <= 1 && (
            <Riadok label={t("faktury.odoslana")} value={datum(faktura.sent_at, loc)} />
          )}
          {odoslania.length > 1 && (
            <div>
              <button
                type="button"
                onClick={() => setUkazOdoslania((v) => !v)}
                aria-expanded={ukazOdoslania}
                className="flex w-full justify-between gap-4 text-left"
              >
                <span className="text-app-text-2">{t("faktury.odoslana")}</span>
                <span className="text-right font-medium">
                  {t("faktury.odoslanaViackrat", { n: odoslania.length, kedy: datum(odoslania[0].kedy, loc) })}
                </span>
              </button>
              {ukazOdoslania && (
                <ul className="mt-2 space-y-1 text-[13px] text-app-text-2">
                  {odoslania.map((o, i) => (
                    <li key={i} className="flex justify-between gap-3">
                      <span className="min-w-0 truncate">{o.komu}</span>
                      <span className="shrink-0">
                        {new Date(o.kedy).toLocaleString(loc, { dateStyle: "short", timeStyle: "short" })}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>

        {/* Stav eFaktúry — koncept ešte nikam odísť nemôže. */}
        {faktura.status !== "draft" && (
          <SekciaEfaktury
            fakturaId={faktura.id}
            typ={faktura.type}
            stav={faktura.efaktura}
            zPamateKedy={zPamateKedy}
            obnova={efakturaObnova}
          />
        )}

        <div className="space-y-2">
          {vystup.dovod && <PoznamkaVystupu text={vystup.dovod} />}
          <VelkeTlacidlo
            icon={Share2}
            label={t("faktury.zdielat")}
            hint={t("faktury.zdielatPopis")}
            disabled={!vystup.povoleny}
            onClick={zdielaj}
          />
          <VelkeTlacidlo
            icon={ExternalLink}
            label={t("faktury.otvoritPdf")}
            hint={t("faktury.naPrezretie")}
            onClick={otvorPdf}
          />
          {faktura.customer_email && akcie.email && (
            <>
              <VelkeTlacidlo
                icon={Mail}
                label={t("faktury.poslatEmailom")}
                hint={komu}
                disabled={!vystup.povoleny}
                onClick={posli}
              />
              {vystup.povoleny && <SablonaMailu fakturaId={faktura.id} onZmena={setSablona} />}
            </>
          )}
          {/*
            eFaktúra — rovnaké podmienky a kontrola ako na webe. Po odoslaní
            ostáva detail otvorený, obnoví sa len zoznam (a stav eFaktúry,
            ktorý počúva na `efakturaObnova`).
          */}
          <OdoslanieEfaktury
            firmaId={firmaId}
            faktura={faktura}
            onOdoslane={() => {
              setEfakturaObnova((n) => n + 1);
              onObnov();
            }}
          />
          {/*
            Upomienka má zmysel len po splatnosti a len keď je kam písať —
            inak je to tlačidlo, ktoré vždy skončí chybou.
          */}
          {akcie.upomienka && faktura.customer_email && poslanych < 3 && (
            <VelkeTlacidlo
              icon={BellRing}
              label={t("faktury.poslatUpomienku", { n: Math.min(3, poslanych + 1) })}
              hint={
                poslanych ? t("faktury.zatialOdoslane", { pocet: poslanych }) : komu
              }
              disabled={!vystup.povoleny}
              onClick={posliUpomienku}
            />
          )}
          {akcie.odoslaneInak && (
            <VelkeTlacidlo
              icon={Send}
              label={t("faktury.odoslaneInak")}
              hint={t("faktury.odoslaneInakPopis")}
              onClick={oznacOdoslanu}
            />
          )}
          {/* Koncept treba najprv vystaviť, storno sa neuhrádza. */}
          {akcie.uhradena && (
            <VelkeTlacidlo
              icon={Check}
              label={t("faktury.oznacitUhradenu")}
              hint={t("faktury.oznacitPopis")}
              onClick={oznacUhradenu}
            />
          )}
          {akcie.neuhradena && (
            <VelkeTlacidlo
              icon={Undo2}
              label={t("faktury.oznacitNeuhradenu")}
              hint={t("faktury.oznacitNeuhradenuPopis")}
              onClick={oznacNeuhradenu}
            />
          )}

          {/*
            Oprava a zmazanie. Pravidlá sú spoločné s webom, preto sedia v
            `faktura-uprava` a nie tu — obrazovka len ukáže, čo z nich vyšlo.
          */}
          {(() => {
            const moze = moznoUpravit({
              status: faktura.status,
              maSkladovePolozky: skladove ?? true,
              maZlavuAleboPrenesenie: naPocitac ?? false,
              exported_at: faktura.exported_at,
              zamknuta,
            });
            if (moze.ok)
              return (
                <VelkeTlacidlo
                  icon={Pencil}
                  label={t("faktury.upravit")}
                  hint={t("faktury.upravitPopis")}
                  onClick={() =>
                    onUprav({ id: faktura.id, invoice_number: faktura.invoice_number })
                  }
                />
              );
            // Keď sa ešte len zisťuje, či faktúra hýbe skladom, netreba o tom
            // písať — dôvod sa objaví až vtedy, keď je naozaj známy.
            return skladove === null ? null : (
              <p className="px-1 pt-1 text-[13px] text-app-text-2">{t(moze.dovod)}</p>
            );
          })()}
        </div>

        <PrilohyAppka invoiceId={faktura.id} mozeMenit={faktura.status !== "cancelled"} />

        {oznacenie && (
          <OznacenieDokladu
            tabulka="invoices"
            firmaId={oznacenie.company_id}
            doklad={oznacenie}
            onZmena={(z) => setOznacenie((o) => (o ? { ...o, ...z } : o))}
          />
        )}

        {akcie.stornovat && (
          <button
            onClick={stornuj}
            className="flex w-full items-center justify-center gap-2 rounded-app-sm px-4 py-3 text-sm text-app-text-2"
          >
            <Ban className="h-4 w-4" /> {t("faktury.stornovat")}
          </button>
        )}
        {!akcie.zmazat ? null : mazem ? (
          <div className="rounded-app border border-destructive/40 bg-destructive/5 p-4">
            <p className="text-sm font-medium">
              {t("faktury.naozajZmazat", { cislo: faktura.invoice_number })}
            </p>
            <p className="mt-1 text-xs text-app-text-2">{t("faktury.cisloOstava")}</p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <button
                onClick={() => setMazem(false)}
                className="rounded-app-sm border border-app-ramik px-4 py-2.5 text-sm"
              >
                {t("faktury.ponechat")}
              </button>
              <button
                onClick={zmaz}
                disabled={busy === "mazem"}
                className="rounded-app-sm bg-destructive px-4 py-2.5 text-sm font-medium text-app-chyba-foreground disabled:opacity-50"
              >
                {busy === "mazem" ? t("faktury.mazem") : t("faktury.zmazatKratke")}
              </button>
            </div>
          </div>
        ) : (
          <button
            onClick={() => setMazem(true)}
            className="flex w-full items-center justify-center gap-2 rounded-app-sm px-4 py-3 text-sm text-app-text-2"
          >
            <Trash2 className="h-4 w-4" /> {t("faktury.zmazat")}
          </button>
        )}
      </div>
    </MobilObrazovka>
  );
}

function Riadok({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4">
      <span className="text-app-text-2">{label}</span>
      <span className="text-right font-medium">{value}</span>
    </div>
  );
}
