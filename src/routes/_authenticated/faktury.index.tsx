import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { poDavkach } from "@/lib/faktero/po-davkach";
import { usePostupneVsetky } from "@/hooks/usePostupneVsetky";
import { VSETKY_NA_STRANU } from "@/lib/faktero/velkosti-strany";
import { useSmiePridatPredkontaciu } from "@/components/faktero/PridatPredkontaciuOkno";
import { sFirmouAktivnej } from "@/lib/faktero/nazov-suboru-aktivnej-firmy";
import { textClenenia, textZauctovania } from "@/lib/faktero/clenenie-text";
import { preloz } from "@/lib/i18n/jazyk";
import { useT } from "@/lib/i18n/useT";
import { ObalkaOdoslania, useOdoslaneEmailom } from "@/components/faktero/ObalkaOdoslania";
import { NahladDokladuOkno, TlacidloNahladu, useNahladOkna } from "@/components/faktero/NahladDokladuOkno";
import { OdovzdaneIkona } from "@/components/faktero/OdovzdaneIkona";
import { useExportDoProgramu } from "@/hooks/useExportDoProgramu";
import { useCallback, useEffect, useMemo, useState } from "react";
import { getActiveCompanyId } from "@/lib/faktero/active-company";
import { useUctovniciFirmy } from "@/hooks/useUctovniciFirmy";
import { FILTER_PRE_UCTOVNIKA, orNezauctovanychUctovnikom } from "@/lib/faktero/nezauctovane-menu";
import { jeZapnute } from "@/lib/faktero/search-parametre";
import { smerDobropisov } from "@/lib/faktero/prijate-dobropisy";
import { KartyDobropisov, PrijateDobropisy } from "@/components/faktero/PrijateDobropisy";
import {
  filtrujNeuhradenePoSplatnosti,
  jeFakturaPoSplatnosti,
  STLPEC_UPOMIENOK,
} from "@/lib/faktero/akcie-faktury";
import { sumaNaZobrazenie } from "@/lib/faktero/dobropis-zobrazenie";
import { SuctovaListaVyberu } from "@/components/faktero/SuctovaListaVyberu";
import { polozkaVystavenej } from "@/lib/faktero/suhrn-vyberu";
import { SuctovaPatickaZoznamu } from "@/components/faktero/SuctyDokladov";
import { useSuhrnVystavenych, useSuhrnVyberuVystavenych } from "@/hooks/useSuhrnVystavenych";
import { DNI_PAROVANIA, MAX_PAROVANIA } from "@/lib/faktero/parovanie-limity";
import { PageHeader, PageBody } from "@/components/faktero/AppShell";
import { TabulkaZoznamu } from "@/components/faktero/TabulkaZoznamu";
import { StavVydanej } from "./dashboard";
import {
  Plus,
  FileCode2,
  Loader2,
  Trash2,
  Hash,
  RotateCcw,
  Copy,
  Bell,
  Mail,
  CalendarPlus,
  Undo2,
  Landmark,
  X,
  Zap,
  BookCheck,
  Send,
} from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import { exportInvoicesFn } from "@/lib/faktero/export.functions";
import { toastNeodovzdane } from "@/components/faktero/NeodovzdaneDoklady";
import { exportSPotvrdenim } from "@/lib/faktero/export-potvrdenie";
import { VolbyExportuOkno, type VolbyExportu } from "@/components/faktero/VolbyExportuOkno";
import { usePoExporte } from "@/hooks/usePoExporte";
import { PoExportePas, StitokPoExporte } from "@/components/faktero/PoExporte";
import { cloneInvoiceFn } from "@/lib/faktero/invoice-clone.functions";
import { sendInvoiceEmailFn } from "@/lib/faktero/email.functions";
import {
  kontrolaDatumuVystaveniaFn,
  zmenDatumVystaveniaNaDnesFn,
} from "@/lib/faktero/datum-vystavenia.functions";
import { potvrd } from "@/lib/potvrdenie";
import { rozhodniOStarychDatumoch } from "@/lib/faktero/stary-datum-volba";
import { sendReminderFn } from "@/lib/faktero/reminders.functions";
import { generateInvoicePdf, getInvoicePdfSignedUrl } from "@/lib/faktero/pdf.functions";
import { useVystupPovoleny } from "@/hooks/useVystupPovoleny";
import { VyberVzoruPdf } from "@/components/faktero/VyberVzoruPdf";
import { toast } from "sonner";
import { usePagedList } from "@/hooks/usePagedList";
import { SELECT_VYSTAVENYCH } from "@/lib/faktero/stlpce-zoznamov";
import { FsRizikoIkona } from "@/components/faktero/FsZoznamy";
import { TriedenaHlavicka } from "@/components/faktero/TriedenaHlavicka";
import type { MapaTriedenia } from "@/lib/faktero/triedenie-zoznamu";
import {
  ListPagination,
  type MoznostZoradenia,
  ConfirmDialog,
  BulkBar,
} from "@/components/faktero/ListControls";
import { ResponsiveTable, MobileListCard } from "@/components/faktero/ResponsiveTable";
import { KlikatelnyRiadok } from "@/components/faktero/KlikatelnyRiadok";
import { OZNACENIE_V_NAHLADE } from "@/lib/faktero/posledny-otvoreny";
import { formatujMenu } from "@/lib/faktero/mena";
import { supabase } from "@/integrations/supabase/client";
import { ZauctovanieFakturOkno } from "@/components/faktero/ZauctovanieFakturOkno";
import { useStavSchvalovania } from "@/hooks/useStavSchvalovania";
import { StavOdznak, triedaStavu } from "@/components/faktero/web/Stav";
import { datumNaDoklade } from "@/lib/faktero/faktura-jazyk";
import { SNahladom, useBocnyNahlad, useSipkyNahladu } from "@/components/faktero/BocnyNahlad";
import { DocumentListToolbar, HlavickaViac, type StlpecTriedenia } from "@/components/faktero/DocumentListToolbar";
import { useListFilters, zoznamSearch } from "@/hooks/useListFilters";
import {
  posliEfakturuFn,
  skontrolujPredOdoslanimFn,
} from "@/lib/faktero/efaktura/efaktura.functions";
import { useEfakturaTestovaciRezim } from "@/components/faktero/EfakturaTestovaciRezim";
import { OdznakEfakturyWeb } from "@/components/faktero/EfakturaStavWeb";
import {
  stavEfaktury,
  STLPCE_DORUCENIA,
  type StavEfaktury,
} from "@/lib/faktero/efaktura/stav-efaktury";
import { efakturaUzOdisla } from "@/lib/faktero/efaktura/stav-efaktury-texty";
import { orHladania } from "@/lib/faktero/hladanie-zoznamu";
import { rozoberDotaz } from "@/lib/faktero/globalne-hladanie";
import { filtrujObdobie, datumDodania, type DatumObdobia } from "@/lib/faktero/obdobie-filter";
import {
  filterStavu,
  filterObdobia,
  filterZauctovania,
  filterExportu,
  filterUhrady,
  KODY_UHRADY_VYDANYCH,
  filterVymazanych,
} from "@/lib/faktero/filtre-dokladov";
import { HromadnaAkciaDokladov } from "@/components/faktero/HromadnaAkciaDokladov";
import { PasVyberuFiltra, potvrdHromadneMazanie } from "@/components/faktero/HromadnyVyber";
import { rozdelNaMazanie } from "@/lib/faktero/hromadny-vyber";
import { VyberVRiadku, moznostiKodov } from "@/components/faktero/VyberVRiadku";
import { VyberStavuDokladu, StavDokladuOdznak } from "@/components/faktero/StavDokladu";
import { useCiselnikyDokladov, filtreStavuAStitkov } from "@/hooks/useCiselnikyDokladov";
import { dovodZamku, NAZOV_ZAMKU, platbaPreZoradenie } from "@/lib/faktero/doklady-hromadne";
import { zoradPodlaDokladu } from "@/lib/faktero/predkontacie";
import { vratVystavenuZPohodyFn, zauctujVystavenuFn } from "@/lib/faktero/zauctovanie.functions";

import { dnesBratislava } from "@/lib/faktero/datum-vystavenia";
import { useKontextHlasu } from "@/lib/faktero/hlas-kontext";

/** Stav faktúry vo filtri „Stav“ (`?f[stav]=`); „Po splatnosti“ sa počíta z dátumu. */
const STAVY_FAKTUR = [
  { value: "draft", label: "Koncept" },
  { value: "issued", label: "Vystavená" },
  { value: "sent", label: "Odoslaná" },
  { value: "paid", label: "Uhradená" },
  { value: "overdue", label: "Po splatnosti" },
  { value: "cancelled", label: "Stornovaná" },
];
const JE_STAV_FAKTURY = new Set(STAVY_FAKTUR.map((s) => s.value));

/** Filter „Úhrada“ → kódy `payment_method` (aj staršie zápisy); prázdny spôsob = prevod. */
const KODY_UHRADY = KODY_UHRADY_VYDANYCH;
type BulkAction = null | "email" | "efaktura" | "clone" | "reminder" | "zip";

/** Ponuka zoradenia. Prvá možnosť je predvolená — od najnovšej faktúry. */
const ZORADENIE_FAKTUR: MoznostZoradenia[] = [
  { label: "Najnovšie prvé", column: "issue_date" },
  { label: "Najstaršie prvé", column: "issue_date", ascending: true },
  { label: "Dátum dodania zostupne", column: "delivery_date" },
  { label: "Dátum dodania vzostupne", column: "delivery_date", ascending: true },
  { label: "Číslo zostupne", column: "invoice_number" },
  { label: "Číslo vzostupne", column: "invoice_number", ascending: true },
  { label: "Najbližšia splatnosť", column: "due_date", ascending: true },
  { label: "Najvyššia suma", column: "total" },
  { label: "Najnižšia suma", column: "total", ascending: true },
  { label: "Naposledy pridané", column: "created_at" },
];

/**
 * Stĺpce triediteľné hlavičkou tabuľky (FAK-690). Radí databáza (stránkovaný
 * zoznam). Stav je `status` z databázy — „po splatnosti“ sa počíta z dátumu,
 * radí sa teda medzi vystavené/odoslané podľa kódu stavu.
 */
const TRIEDENIE_FAKTUR: MapaTriedenia = {
  invoice_number: {},
  customer_name: { aj: ["issue_date"] },
  issue_date: {},
  delivery_date: {},
  due_date: {},
  total: {},
  pohoda_predkontacia: {},
  status: { aj: ["issue_date"] },
};
const STLPCE_TRIEDENIA_FAKTUR: StlpecTriedenia[] = [
  { column: "invoice_number", label: "Číslo" },
  { column: "customer_name", label: "Odberateľ" },
  { column: "issue_date", label: "Vystavená" },
  { column: "delivery_date", label: "Dodaná" },
  { column: "due_date", label: "Splatnosť" },
  { column: "total", label: "Suma" },
  { column: "pohoda_predkontacia", label: "Účtovná položka" },
  { column: "status", label: "Stav" },
];

/**
 * Filtre z menu (Dobropisy, Koncepty), z AI asistenta (po splatnosti,
 * neodoslané) a `q` z vyhľadávania v hlavičke.
 *
 * Čo tu nie je vymenované, to sa z adresy zahodí — takže odkaz s parametrom,
 * ktorý tu chýba, otvorí nefiltrovaný zoznam a nikde sa to neohlási. Presne to
 * robili karty v AI asistentovi s `?status=overdue`.
 */
type InvoiceSearch = {
  /** credit = dobropisy a ťarchopisy, vydane = len bežné faktúry, danove = daňové doklady k platbe. */
  type?: "credit" | "vydane" | "danove";
  status?: "draft" | "issued";
  poSplatnosti?: true;
  /**
   * Neuhradené — teda pohľadávky. Nie je to stav v databáze: faktúra môže byť
   * `issued` aj `sent` a obe sú neuhradené, kým nemajú úhradu. Preto vlastný
   * parameter a nie `status`.
   */
  neuhradene?: true;
  q?: string;
  /** Pri `type=credit`: karta Prijaté (prijaté dobropisy z `purchase_invoices`). */
  smer?: "prijate";
};

export const Route = createFileRoute("/_authenticated/faktury/")({
  head: ({ match }) => ({ meta: [{ title: preloz(match.context.jazyk, "Faktúry — Faktero") }] }),
  validateSearch: (s: Record<string, unknown>): InvoiceSearch => ({
    type: s.type === "credit" || s.type === "vydane" || s.type === "danove" ? s.type : undefined,
    status: s.status === "draft" || s.status === "issued" ? s.status : undefined,
    // Smerovač si hodnotu z adresy rozparsuje sám: `=true` je `true`, `=1` je
    // číslo `1`. Porovnanie s reťazcom `"1"` preto neplatilo nikdy a odkaz
    // napísaný ručne otvoril nefiltrovaný zoznam — presne to, čo tu opravujeme.
    poSplatnosti: jeZapnute(s.poSplatnosti) ? true : undefined,
    neuhradene: jeZapnute(s.neuhradene) ? true : undefined,
    smer: smerDobropisov(s.smer),
    ...zoznamSearch(s),
  }),
  component: FakturyStranka,
});

/** Dobropisy → karta Prijaté je samostatný pohľad; inak zoznam vystavených faktúr. */
function FakturyStranka() {
  const { type, smer } = Route.useSearch();
  return type === "credit" && smer === "prijate" ? <PrijateDobropisyStranka /> : <InvoicesPage />;
}

function PrijateDobropisyStranka() {
  const { t } = useT();
  return (
    <>
      <PageHeader
        title={t("Dobropisy a ťarchopisy")}
        description={t("Prijaté dobropisy od dodávateľov — opravy prijatých faktúr.")}
      />
      <PageBody>
        <KartyDobropisov smer="prijate" />
        <PrijateDobropisy />
      </PageBody>
    </>
  );
}

function InvoicesPage() {
  const { t } = useT();
  const navigate = useNavigate();
  const { type, status, poSplatnosti, neuhradene, q } = Route.useSearch();
  // Hľadanie, filtre, zoradenie a strana sú v adrese — `?q=` z hľadania v hlavičke je to isté pole.
  const lf = useListFilters({ pageSizeKey: "invoices", defaultSort: { column: "issue_date", ascending: false } });
  const podla = (lf.filter("podla") || "vystavenie") as DatumObdobia;
  const { od: obdobieOd, do: obdobieDo } = lf.rozsah("obdobie");
  const exportovane = lf.filter("export") as "" | "ano" | "nie";
  // Práve exportované do Pohody ostávajú v zozname, kým ich používateľ neprejde.
  const poExp = usePoExporte("vystavena");
  const overdueNoReminder = lf.zapnute("bezUpomienky");
  const stavFaktury = JE_STAV_FAKTURY.has(lf.filter("stav")) ? lf.filter("stav") : "";
  const zauctovane = lf.filter("zauct") as "" | "ano" | "nie" | typeof FILTER_PRE_UCTOVNIKA;
  // Účtovníci firmy — pre voľbu „nezaúčtované účtovníkom“ (odznak v menu, nezauctovane-menu.ts).
  const uctovnici = useUctovniciFirmy(getActiveCompanyId());
  const uhrada = KODY_UHRADY[lf.filter("uhrada")] ? lf.filter("uhrada") : "";
  // Opravné faktúry: dobropis `credit_note` a ťarchopis `debit_note`; v adrese je kratšie `credit`.
  const equals = useMemo(
    () => ({
      ...(type === "credit"
        ? { type: ["credit_note", "debit_note"] }
        : type === "vydane"
          ? { type: ["regular"] }
          : type === "danove"
            ? { type: ["advance_payment"] }
            : {}),
      ...(status ? { status } : {}),
    }),
    [type, status],
  );
  // Obdobie a „len neexportované“ filtruje databáza, nie načítaná stránka —
  // inak by na druhej strane chýbali faktúry, ktoré na prvú nevošli.
  const stavFiltra = lf.filter("stavDokladu");
  // Dnešok v Bratislave — rovnaký ako v súčte za filter (`suhrn_vystavenych_faktur`).
  const today = dnesBratislava();
  const stitokFiltra = lf.filter("stitok");
  const upravDotaz = useCallback(
    (dotaz: any) => {
      let d = filtrujObdobie(dotaz, podla, obdobieOd || null, obdobieDo || null);
      if (stavFiltra === "_bez") d = d.is("stav_id", null);
      else if (stavFiltra) d = d.eq("stav_id", stavFiltra);
      if (stitokFiltra) d = d.contains("stitky", [stitokFiltra]);
      // Koncept ani stornovaná sa do účtovníctva neexportujú, tak tu nepatria.
      if (exportovane === "ano") d = d.not("exported_at", "is", null);
      if (exportovane === "nie") {
        // Aj práve exportované — ostávajú, kým ich používateľ neprejde (po-exporte.ts).
        const sPoExporte = poExp.orNeexportovanych();
        d = (sPoExporte ? d.or(sPoExporte) : d.is("exported_at", null)).not("status", "in", "(draft,cancelled)");
      }
      if (stavFaktury && stavFaktury !== "overdue") d = d.eq("status", stavFaktury);
      // Nezaúčtované = čakajú na zaúčtovanie; koncept a storno sa neúčtujú.
      // Odovzdaná do účtovníctva = zaúčtovaná (jednotný stav „Zaúčtované“, Jarmila 16. 12. 2026).
      if (zauctovane === "ano") d = d.or("zauctovane_at.not.is.null,exported_at.not.is.null");
      if (zauctovane === "nie")
        d = d.is("zauctovane_at", null).is("exported_at", null).not("status", "in", "(draft,cancelled)");
      // Firma s účtovníkom: doklad, ktorý účtovník ešte sám nezaúčtoval (rovnako ako odznak v menu).
      if (zauctovane === FILTER_PRE_UCTOVNIKA)
        d = d
          .or(orNezauctovanychUctovnikom(uctovnici ?? []))
          .is("exported_at", null)
          .not("status", "in", "(draft,cancelled)");
      if (uhrada === "prevod")
        d = d.or(`payment_method.is.null,payment_method.in.(${KODY_UHRADY.prevod.join(",")})`);
      else if (uhrada) d = d.in("payment_method", KODY_UHRADY[uhrada]);
      // Samostatné `.or()` — PostgREST ho spojí s „Prevodom“ cez AND.
      const hladanie = orHladania("vystavene", lf.q);
      if (hladanie) d = d.or(hladanie);
      /*
        Neuhradené, po splatnosti a bez upomienky filtrovali kedysi len
        načítanú stránku — stránkovanie, počet aj „Vybrať všetko“ pracovali
        s celým dotazom a hromadná akcia zasiahla aj skryté faktúry.
      */
      return filtrujNeuhradenePoSplatnosti(d, {
        neuhradene: !!neuhradene,
        poSplatnosti: !!poSplatnosti || stavFaktury === "overdue",
        bezUpomienky: overdueNoReminder,
        dnes: today,
      });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [podla, obdobieOd, obdobieDo, exportovane, stavFaktury, zauctovane, uctovnici, uhrada, stavFiltra, stitokFiltra, neuhradene, poSplatnosti, overdueNoReminder, today, lf.q],
  );
  const list = usePagedList({
    resource: "invoices",
    // Bez `select *` — stránka 100 faktúr COPY PRINTU 276 kB → 183 kB.
    stlpce: overdueNoReminder ? `${SELECT_VYSTAVENYCH},${STLPEC_UPOMIENOK}` : SELECT_VYSTAVENYCH,
    // Hľadanie ide cez `upravDotaz` (orHladania) — číslo/VS, odberateľ bez
    // diakritiky, IČO/DIČ, IČ DPH aj suma s desatinnou čiarkou.
    searchColumns: [],
    equals: Object.keys(equals).length ? equals : undefined,
    // Od najnovšej. Predtým sa radilo podľa `created_at`, čo je pri
    // naimportovaných faktúrach čas importu — všetky mali rovnaký a zoznam
    // vyzeral zoradený odzadu.
    orderBy: { column: "issue_date", ascending: false },
    upravDotaz,
    riadenie: lf,
    triedenie: TRIEDENIE_FAKTUR,
    // Šípky ‹ › v detaile faktúry idú po poradí tohto zoznamu (aj cez strany).
    poradie: "faktury",
    // Po načítaní práve exportovaných (obnovenie stránky) sa filter Neexportované načíta znova.
    filterKey: `${podla}|${obdobieOd}|${obdobieDo}|${exportovane}${exportovane === "nie" && poExp.nacitane ? `+po${poExp.podpis}` : ""}|${stavFaktury}|${zauctovane}${zauctovane === FILTER_PRE_UCTOVNIKA ? `+${(uctovnici ?? []).join(",")}` : ""}|${uhrada}|${stavFiltra}|${stitokFiltra}|${neuhradene ? 1 : 0}|${poSplatnosti ? 1 : 0}|${overdueNoReminder ? 1 : 0}|${today}`,
  });
  // Zelená/červená obálka v riadku — odoslanie e-mailom podľa invoice_email_logs.
  const odoslaneEmailom = useOdoslaneEmailom(useMemo(() => list.rows.map((r: any) => r.id as string), [list.rows]));
  // Predkontácie, vlastné stavy, štítky a uzávierka — raz za firmu, nie za riadok.
  const cis = useCiselnikyDokladov(getActiveCompanyId(), "vystavena");
  // „+ Pridať predkontáciu“ vo výbere v riadku — právo sa zistí raz za stránku, nie v každom riadku.
  const smiePridatPredkontaciu = useSmiePridatPredkontaciu();
  const pridatPredkontaciu = smiePridatPredkontaciu
    ? { agenda: cis.navrhy?.agendaPredkontacie }
    : undefined;
  const stavPodlaId = useMemo(() => new Map(cis.stavy.map((s) => [s.id, s])), [cis.stavy]);
  /* Voľby predkontácie do riadku — líšia sa len podľa platby, nepočítajú sa
     znova pre každý zo stoviek riadkov pri každom prekreslení. */
  const moznostiPredkontacie = useMemo(() => {
    const pamat = new Map<string, ReturnType<typeof moznostiKodov>>();
    return (platba: ReturnType<typeof platbaPreZoradenie>) => {
      const k = String(platba);
      let m = pamat.get(k);
      if (!m) {
        m = moznostiKodov(
          zoradPodlaDokladu(cis.navrhy?.predkontacie ?? [], { typ: "faktura", platba }),
          t,
        );
        pamat.set(k, m);
      }
      return m;
    };
  }, [cis.navrhy, t]);
  /** Predkontácia v riadku — tá istá funkcia ako panel zaúčtovania v detaile (len uloží, nezaúčtuje). */
  async function zmenPredkontaciuRiadku(i: any, kodPk: string) {
    const c = getActiveCompanyId();
    if (!c) return;
    try {
      await zauctujVystavenuFn({
        data: {
          company_id: c,
          id: i.id,
          predkontacia: kodPk || null,
          clenenie: i.pohoda_clenenie_dph ?? null,
          kv: i.kv_clenenie ?? null,
          stredisko: i.stredisko ?? null,
          cinnost: i.cinnost ?? null,
          intPoznamka: i.int_poznamka ?? null,
          lenUlozit: true,
        },
      });
      list.reload();
    } catch (e: any) {
      toast.error(e?.message ?? t("Predkontáciu sa nepodarilo uložiť"));
    }
  }
  // „Zobraziť vymazané“ je filter v adrese, kôš však prepína zoznam.
  const ajVymazane = lf.zapnute("vymazane");
  const setShowDeleted = list.setShowDeleted;
  useEffect(() => setShowDeleted(ajVymazane), [ajVymazane, setShowDeleted]);
  const [busy, setBusy] = useState(false);
  const [rowDelete, setRowDelete] = useState<any | null>(null);
  const [bulkDelete, setBulkDelete] = useState(false);
  const [reminderMap, setReminderMap] = useState<Record<string, number>>({});
  const [efakturaMap, setEfakturaMap] = useState<Record<string, StavEfaktury>>({});
  const exportFn = useServerFn(exportInvoicesFn);
  const [zauctovanie, setZauctovanie] = useState(false);
  const sch = useStavSchvalovania(
    getActiveCompanyId(),
    "vystavena",
    list.rows.filter((r: any) => r.status !== "draft").map((r: any) => r.id),
  );
  const cloneFn = useServerFn(cloneInvoiceFn);
  const pdfUrlFn = useServerFn(getInvoicePdfSignedUrl);
  /* Po skončení predplatného: ZIP a export áno, odoslanie nie (16. 12. 2026). */
  const vystup = useVystupPovoleny();
  /** Náhľad PDF priamo zo zoznamu — v okne so šípkami na ďalšiu faktúru (C1-3). */
  const okno = useNahladOkna();
  const nacitajPdf = async (id: string) => {
    const r = await pdfUrlFn({ data: { invoiceId: id } });
    return r?.signedUrl ? { url: r.signedUrl } : null;
  };
  // Náhľad vedľa zoznamu — pri účtovaní netreba otvárať každú faktúru zvlášť.
  const bocny = useBocnyNahlad("faktury");
  const emailFn = useServerFn(sendInvoiceEmailFn);
  const kontrolaDatumuFn = useServerFn(kontrolaDatumuVystaveniaFn);
  const posliEfakturu = useServerFn(posliEfakturuFn);
  const skontrolujEfaktury = useServerFn(skontrolujPredOdoslanimFn);
  const efakturaTest = useEfakturaTestovaciRezim();
  const zmenDatumFn = useServerFn(zmenDatumVystaveniaNaDnesFn);
  const reminderFn = useServerFn(sendReminderFn);
  const pdfFn = useServerFn(generateInvoicePdf);

  const [bulkAction, setBulkAction] = useState<BulkAction>(null);
  /** Hromadné odoslanie (e-mail, eFaktúra, upomienka) sa po skončení predplatného nespustí. */
  function zacniHromadnu(akcia: "email" | "efaktura" | "reminder") {
    if (!vystup.over()) return;
    setBulkAction(akcia);
  }
  const [progress, setProgress] = useState<{ current: number; total: number } | null>(null);

  /*
   * Tlačidlo na párovanie má zmysel len firme, ktorá má pripojenú banku, a
   * číslo pri ňom hovorí, koľko príchodzích platieb ešte nie je priradených —
   * bez toho by používateľ nemal ako vedieť, že je čo párovať.
   */
  const [maBanku, setMaBanku] = useState(false);
  const [cakaNaParovanie, setCakaNaParovanie] = useState(0);
  useEffect(() => {
    const cid = getActiveCompanyId();
    if (!cid) return;
    supabase
      .from("bank_accounts")
      .select("id", { count: "exact", head: true })
      .eq("company_id", cid)
      .then(({ count }) => setMaBanku((count ?? 0) > 0));
    /*
      Odznak musí počítať to isté, s čím párovacia stránka pracuje. Bez okna
      hlásil MaxiTicketu 7 987 platieb, pritom stránka berie len posledných
      400 dní a najviac 2 000 — číslo, na ktoré sa nedalo nikdy dostať.
    */
    const od = new Date(Date.now() - DNI_PAROVANIA * 86400000).toISOString().slice(0, 10);
    supabase
      .from("bank_transactions")
      .select("id", { count: "exact", head: true })
      .eq("company_id", cid)
      .is("matched_invoice_id", null)
      .is("vybavenie", null)
      .gt("amount", 0)
      .gte("booking_date", od)
      .then(({ count }) => setCakaNaParovanie(Math.min(count ?? 0, MAX_PAROVANIA)));
  }, []);

  useEffect(() => {
    const ids = list.rows.map((r: any) => r.id);
    if (ids.length === 0) {
      setReminderMap({});
      return;
    }
    // Po dávkach — pri „Všetky“ na stranu by adresa s tisíckami id skončila chybou 400.
    void poDavkach(ids, async (davka) => {
      const { data } = await supabase
        .from("invoice_reminders")
        .select("invoice_id, reminder_number")
        .in("invoice_id", davka)
        .eq("status", "sent");
      return data ?? [];
    })
      .then((davky) => davky.flat())
      .then((data) => {
        const m: Record<string, number> = {};
        for (const r of data) {
          const n = (r as any).reminder_number as number;
          const id = (r as any).invoice_id as string;
          if (!m[id] || m[id] < n) m[id] = n;
        }
        setReminderMap(m);
      });
  }, [list.rows]);

  /*
    Stav eFaktúry pri každej faktúre — spoločné pravidlá s appkou a detailom
    (`stavEfaktury`): rozhoduje posledné doručenie, `deliveryFailure` od
    ePoštáka je zlyhanie, `accepted` je len prevzatie ePoštákom (odoslaná).
    Jeden vnorený dotaz na celý zoznam.
  */
  useEffect(() => {
    const ids = list.rows.map((r: any) => r.id);
    if (ids.length === 0) {
      setEfakturaMap({});
      return;
    }
    let zruseny = false;
    (async () => {
      const data = (
        await poDavkach(ids, async (davka) => {
          const { data } = await supabase
            .from("efaktura_documents")
            .select(`invoice_id, efaktura_deliveries(${STLPCE_DORUCENIA})`)
            .in("invoice_id", davka);
          return (data ?? []) as any[];
        })
      ).flat();
      const m: Record<string, StavEfaktury> = {};
      for (const d of data) {
        if (!d.invoice_id) continue;
        const s = stavEfaktury(d.efaktura_deliveries);
        if (s) m[d.invoice_id] = s;
      }
      if (!zruseny) setEfakturaMap(m);
    })();
    return () => {
      zruseny = true;
    };
  }, [list.rows]);

  // Všetky filtre sú v dotaze — zobrazené je presne to, čo prišlo z databázy.
  // „Skryť skontrolované“ ich z filtra Neexportované odstráni hneď, bez načítania.
  const visibleRows = useMemo(
    () => list.rows.filter((r: any) => poExp.ostava(r, exportovane)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [list.rows, poExp.stav, exportovane],
  );
  // Vlastné kreslenie nad tými istými (filtrovanými) riadkami, aké sa kreslia — zostatok v pätičke sedí.
  const { kreslene: kresleneRows, kreslenie } = usePostupneVsetky(
    visibleRows,
    list.pageSize === VSETKY_NA_STRANU,
    {
      reset: [
        list.page,
        list.pageSize,
        list.search,
        list.sort.column,
        list.sort.ascending,
        list.showDeleted,
        exportovane,
        visibleRows.length,
        visibleRows[0]?.id ?? null,
      ],
      pripravene: !list.loading,
    },
  );
  /** Práve exportovanú znova vybrať nejde — v Pohode by bola dvakrát. */
  const vyberRiadok = (i: any, v: boolean) => {
    if (v && poExp.zamknuty(i)) return;
    list.toggleSelect(i.id, v);
  };
  /** Id, ktoré sa práve exportovali a sú odovzdané (aj z „Vybrať všetky vo filtri“). */
  const jePraveExportovana = (id: string) => {
    // Označené sa exportujú znova aj tesne po exporte (Timotea 15. 12. 2026).
    if (list.selectedIds.includes(id)) return false;
    if (!poExp.polozka(id)) return false;
    const r: any = list.selectedRows.find((x: any) => x.id === id) ?? list.rows.find((x: any) => x.id === id);
    return !r || !!r.exported_at;
  };
  // Hlasové ovládanie: faktúry na tejto strane a označené.
  useKontextHlasu({
    stranka: "faktury",
    doklady: visibleRows.map((r: any) => ({ typ: "vystavena" as const, id: r.id, cislo: r.invoice_number ?? null, partner: r.customer_name ?? null, suma: r.total != null ? Number(r.total) : null, mena: r.currency ?? null })),
    oznacene: list.selectedIds,
  });

  useSipkyNahladu(
    bocny.zapnuty,
    visibleRows.map((r: any) => r.id),
    bocny.vybrany,
    bocny.setVybrany,
  );

  async function cloneRow(invoiceId: string) {
    try {
      const r = await cloneFn({ data: { invoiceId } });
      toast.success(t("Faktúra bola skopírovaná"));
      navigate({ to: "/faktury/$id/upravit", params: { id: r.id } });
    } catch (e: any) {
      toast.error(e?.message ?? t("Klonovanie zlyhalo"));
    }
  }

  const sensitiveSelected = list.selectedRows.filter(
    (r: any) => r.status === "paid" || r.status === "sent",
  ).length;

  const program = useExportDoProgramu();
  /** Okno volieb pred exportom do Pohody (dátum zaúčtovania, poradie…) — ako pri prijatých (FAK-681). */
  const [volbyExportu, setVolbyExportu] = useState(false);
  async function bulkExport() {
    const cid = getActiveCompanyId();
    if (!cid || !list.selectedIds.length) return;
    // Firma s iným programom než Pohoda dostane zaúčtovaný súbor pre svoj program.
    if (program.inyProgram) {
      const odoslane = list.selectedIds.filter((id: string) => !jePraveExportovana(id));
      const predtym = new Map(list.selectedRows.map((r: any) => [r.id as string, r.exported_at ?? null]));
      if (await program.spusti("vystavena", odoslane)) {
        await poExp.zaznamenaj(odoslane, predtym);
        list.clearSelection();
        list.reload();
      }
      return;
    }
    setVolbyExportu(true);
  }
  async function exportujDoPohody(v: VolbyExportu) {
    const cid = getActiveCompanyId();
    if (!cid || !list.selectedIds.length) return;
    /*
      Bez „Exportovať aj už odovzdané“ idú len neodovzdané. Pri označení ich
      server vynechá sám; pri samotnom stiahnutí ich treba vynechať tu.
    */
    const odovzdane = new Set(
      list.selectedRows.filter((r: any) => r.exported_at).map((r: any) => r.id as string),
    );
    const ids = (v.ajOdovzdane || v.oznacit ? list.selectedIds : list.selectedIds.filter((id: string) => !odovzdane.has(id))).filter(
      (id: string) => !jePraveExportovana(id),
    );
    const predtym = new Map(list.selectedRows.map((r: any) => [r.id as string, r.exported_at ?? null]));
    if (!ids.length) {
      toast.error(t("Vybrané faktúry sú už odovzdané do Pohody."));
      return;
    }
    setBusy(true);
    try {
      // Závažné chyby export nezastavia — okno sa spýta „Exportovať aj tak“.
      const r = await exportSPotvrdenim(
        (potvrdene) =>
          exportFn({
            data: {
              companyId: cid,
              invoiceIds: ids,
              format: "pohoda_xml",
              oznacit: v.oznacit,
              datumZauctovania: v.datumZauctovania,
              radenie: v.radenie,
              potvrdene_varovania: potvrdene,
            },
          }),
        t,
      );
      if (!r) return;
      const blob = new Blob([r.content], { type: "application/xml;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = r.fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast.success(t("Exportované faktúry: {n}", { n: r.invoiceCount }));
      toastNeodovzdane(t, r.preskocene);
      list.clearSelection();
      if (v.oznacit) {
        await poExp.zaznamenaj(ids, predtym);
        list.reload();
      }
    } catch (e: any) {
      toast.error(e?.message ?? t("Export zlyhal"));
    } finally {
      setBusy(false);
    }
  }

  async function confirmRowDelete() {
    if (!rowDelete) return;
    try {
      await list.softDelete([rowDelete.id]);
      toast.success(t("Faktúra vymazaná"));
    } catch (e: any) {
      toast.error(e?.message ?? t("Chyba"));
    } finally {
      setRowDelete(null);
    }
  }
  async function confirmBulkDelete() {
    try {
      await list.softDelete(list.selectedIds);
      toast.success(t("Vymazané faktúry: {n}", { n: list.selectedIds.length }));
      list.clearSelection();
    } catch (e: any) {
      toast.error(e?.message ?? t("Chyba"));
    } finally {
      setBulkDelete(false);
    }
  }
  const [bulkHardDelete, setBulkHardDelete] = useState(false);
  /** Vyprázdnenie koša — bez označovania riadkov, na celú aktuálnu stránku koša. */
  const [vyprazdnitKos, setVyprazdnitKos] = useState(false);
  async function confirmVyprazdnitKos() {
    const ids = list.rows.map((r: any) => r.id);
    try {
      await list.hardDelete(ids);
      toast.success(t("Kôš vyprázdnený — natrvalo vymazaných {n} faktúr", { n: ids.length }));
      list.clearSelection();
    } catch (e: any) {
      toast.error(e?.message ?? t("Chyba"));
    } finally {
      setVyprazdnitKos(false);
    }
  }
  async function confirmBulkHardDelete() {
    const pocet = list.selectedIds.length;
    try {
      await list.hardDelete(list.selectedIds);
      toast.success(t("Natrvalo vymazané faktúry: {n}", { n: pocet }));
      list.clearSelection();
    } catch (e: any) {
      toast.error(e?.message ?? t("Chyba"));
    } finally {
      setBulkHardDelete(false);
    }
  }
  async function bulkRestoreNow() {
    try {
      await list.restore(list.selectedIds);
      toast.success(t("Obnovené"));
      list.clearSelection();
    } catch (e: any) {
      toast.error(e?.message ?? t("Chyba"));
    }
  }

  // Označené riadky — zo strany, alebo pri „Označiť všetkých podľa filtra" celý filter.
  const selectedRows = list.selectedRows;
  /** Hromadné mazanie z lišty — odovzdané do Pohody a zamknuté sa preskočia. */
  async function zmazatOznacene() {
    const m = rozdelNaMazanie(selectedRows, cis.zamknuteDo);
    if (!(await potvrdHromadneMazanie(t, m, t("Presunúť {n} faktúr do koša?", { n: m.ids.length })))) return;
    try {
      await list.softDelete(m.ids);
      toast.success(t("Vymazané faktúry: {n}", { n: m.ids.length }));
      list.clearSelection();
    } catch (e: any) {
      toast.error(e?.message ?? t("Chyba"));
    }
  }
  /*
    Súčty (P-1007): za označené z načítaných riadkov, za celý filter z
    databázy — zoznam je stránkovaný, súčet stránky by klamal. Kontext povie,
    či sa počítajú koncepty a zálohové (len vo vlastnej záložke).
  */
  const kontextSuctu = useMemo(
    () => ({ typy: (equals as any).type ?? null, status: status ?? null }),
    [equals, status],
  );
  const rozpisVyberu = useSuhrnVyberuVystavenych(selectedRows, kontextSuctu);
  const sucetFiltra = useSuhrnVystavenych(
    {
      companyId: getActiveCompanyId(),
      typy: kontextSuctu.typy,
      status: status ?? (stavFaktury && stavFaktury !== "overdue" ? stavFaktury : null),
      hladanie: list.search,
      podla,
      od: obdobieOd || null,
      do: obdobieDo || null,
      stav: stavFiltra || null,
      stitok: stitokFiltra || null,
      export: exportovane || null,
      neuhradene: !!neuhradene,
      poSplatnosti: !!poSplatnosti || stavFaktury === "overdue",
      bezUpomienky: overdueNoReminder,
    },
    /* Zaúčtovanie a úhradu súčet v databáze (`suhrn_vystavenych_faktur`)
       nepozná — radšej žiadny súčet než súčet za iné faktúry. Takisto keď
       stav z menu (`?status=`) a z filtra nesedia. */
    {
      vypnute:
        list.showDeleted ||
        !!zauctovane ||
        !!uhrada ||
        // Súčet v databáze hľadá len text v čísle, mene a IČO — sumu nepozná.
        rozoberDotaz(list.search).suma != null ||
        (!!status && !!stavFaktury && stavFaktury !== status),
      nonce: list.rows,
    },
  );
  const emailableCount = selectedRows.filter(
    (r: any) => (r.status === "issued" || r.status === "sent") && r.customer_email,
  ).length;
  const overdueSelectedCount = selectedRows.filter(
    (r: any) =>
      (r.status === "issued" || r.status === "sent") &&
      r.due_date &&
      r.due_date < today &&
      !r.paid_at,
  ).length;

  /*
    Spoločné pre hromadný e-mail aj eFaktúru: faktúry so starým dátumom
    vystavenia sa po súhlase zmenia na dnes, nemeniteľné sa preskočia.
    Vráti null, keď sa nemá odosielať nič.
  */
  async function overDatumy(targets: any[], prazdne: string) {
    /*
      Starší dátum vystavenia odoslanie neblokuje: ponúkne sa zmena na dnes,
      alebo odoslanie s pôvodnými dátumami (faktúry za minulý mesiac).
    */
    let kontroly: Record<string, any> = {};
    try {
      kontroly = await kontrolaDatumuFn({ data: { invoiceIds: targets.map((r: any) => r.id) } });
    } catch {
      /* rozhodne server pri odoslaní */
    }
    const volba = await rozhodniOStarychDatumoch(
      kontroly,
      targets.map((r: any) => r.id),
      t as any,
    );
    if (!volba) return null;
    if (!targets.length) {
      toast.error(prazdne);
      return null;
    }
    return { naOdoslanie: targets, menit: volba.menit, ponechat: volba.ponechat };
  }

  /** Faktúry z výberu, ktoré ešte neodišli ako eFaktúra a dajú sa ňou poslať. */
  const efakturovatelne = (riadky: any[]) =>
    riadky.filter(
      (r: any) =>
        r.status !== "draft" &&
        r.status !== "cancelled" &&
        r.type !== "proforma" &&
        !efakturaUzOdisla(efakturaMap[r.id]),
    );
  const efakturaCount = efakturovatelne(selectedRows).length;

  /*
    Kontrola eFaktúr pred hromadným odoslaním (EN 16931, Peppol BIS). Faktúry
    s chybou sa neodošlú — server by ich aj tak odmietol; zvyšok po súhlase
    áno. Keď sa kontrola nespustí, rozhodne server pri každej faktúre.
  */
  async function bezChybKontroly(faktury: any[]): Promise<any[] | null> {
    setBusy(true);
    const zle: string[] = [];
    const vyradit = new Set<string>();
    try {
      const podlaFirmy = new Map<string, any[]>();
      for (const f of faktury) podlaFirmy.set(f.company_id, [...(podlaFirmy.get(f.company_id) ?? []), f]);
      for (const [firma, zoznam] of podlaFirmy) {
        for (let i = 0; i < zoznam.length; i += 200) {
          const davka = zoznam.slice(i, i + 200);
          const r = await skontrolujEfaktury({
            data: { company_id: firma, invoice_ids: davka.map((f: any) => f.id) },
          });
          for (const f of davka) {
            const v = r[f.id];
            if (!v) continue;
            if (!v.kontrola) zle.push(`${f.invoice_number}: ${t(v.nedaSa ?? "eFaktúru nie je možné odoslať.")}`);
            else if (!v.kontrola.mozno)
              zle.push(
                `${f.invoice_number}: ${v.kontrola.chyby
                  .slice(0, 3)
                  .map((n) => n.kod)
                  .join(", ")}${v.kontrola.chyby.length > 3 ? "…" : ""}`,
              );
            else continue;
            vyradit.add(f.id);
          }
        }
      }
    } catch {
      /* kontrolu spraví server pri odoslaní */
    } finally {
      setBusy(false);
    }
    if (!vyradit.size) return faktury;
    const ostatne = faktury.filter((f) => !vyradit.has(f.id));
    const sprava = [
      t("Faktúry, ktoré neprešli kontrolou eFaktúry a neodošlú sa: {n}. Chyby ukáže okno odoslania v detaile faktúry.", {
        n: vyradit.size,
      }),
      ...zle.slice(0, 10),
      zle.length > 10 ? "…" : "",
    ].filter(Boolean);
    if (!ostatne.length) {
      toast.error(sprava[0], { description: zle.slice(0, 10).join("\n"), duration: 15000 });
      return null;
    }
    const ano = await potvrd(sprava.join("\n"), {
      potvrdit: t("Odoslať ostatné ({n})", { n: ostatne.length }),
      nebezpecne: false,
    });
    return ano ? ostatne : null;
  }

  async function runBulkEfaktura() {
    setBulkAction(null);
    const targets = efakturovatelne(selectedRows);
    const prazdne = t("Žiadne faktúry na odoslanie eFaktúrou (koncept, storno, zálohová alebo už odoslaná).");
    if (!targets.length) {
      toast.error(prazdne);
      return;
    }
    const pripravene = await overDatumy(targets, prazdne);
    if (!pripravene) return;
    const { menit, ponechat } = pripravene;
    const naOdoslanie = await bezChybKontroly(pripravene.naOdoslanie);
    if (!naOdoslanie) return;
    setBusy(true);
    setProgress({ current: 0, total: naOdoslanie.length });
    let ok = 0;
    const chyby: string[] = [];
    // Po jednej — ePošták a kontrola dátumu bežia pre každú faktúru zvlášť.
    for (let i = 0; i < naOdoslanie.length; i++) {
      const inv = naOdoslanie[i];
      try {
        if (menit.has(inv.id)) await zmenDatumFn({ data: { invoiceId: inv.id } });
        await posliEfakturu({
          data: {
            company_id: inv.company_id,
            invoice_id: inv.id,
            s_pdf: true,
            prilohy: [],
            potvrdeny_stary_datum: ponechat.has(inv.id) || undefined,
          },
        });
        ok++;
      } catch (e: any) {
        chyby.push(`${inv.invoice_number}: ${e?.message ?? t("chyba")}`);
      }
      setProgress({ current: i + 1, total: naOdoslanie.length });
    }
    setProgress(null);
    setBusy(false);
    if (!chyby.length) toast.success(t("Odoslané eFaktúry: {n}", { n: ok }));
    else
      toast.error(t("Odoslaných {ok}, zlyhalo {fail}", { ok, fail: chyby.length }), {
        description: chyby.slice(0, 5).join("\n"),
        duration: 15000,
      });
    list.clearSelection();
    list.reload();
  }

  async function runBulkEmail() {
    setBulkAction(null);
    const targets = selectedRows.filter(
      (r: any) => (r.status === "issued" || r.status === "sent") && r.customer_email,
    );
    if (!targets.length) {
      toast.error(t("Žiadne odosielateľné faktúry (chýba email alebo nesprávny stav)."));
      return;
    }
    const pripravene = await overDatumy(targets, t("Žiadne odosielateľné faktúry (chýba email alebo nesprávny stav)."));
    if (!pripravene) return;
    const { naOdoslanie, menit, ponechat } = pripravene;
    setBusy(true);
    setProgress({ current: 0, total: naOdoslanie.length });
    let ok = 0,
      fail = 0;
    for (let i = 0; i < naOdoslanie.length; i++) {
      const inv = naOdoslanie[i];
      try {
        if (menit.has(inv.id)) await zmenDatumFn({ data: { invoiceId: inv.id } });
        await emailFn({
          data: {
            invoiceId: inv.id,
            recipient_email: inv.customer_email,
            // Aj na ďalšie e-maily odberateľa z adresára (účtovníctvo…).
            s_dalsimi_emailmi: true,
            potvrdeny_stary_datum: ponechat.has(inv.id) || undefined,
          },
        });
        ok++;
      } catch (e) {
        console.error("bulk email failed", inv.id, e);
        fail++;
      }
      setProgress({ current: i + 1, total: naOdoslanie.length });
    }
    setProgress(null);
    setBusy(false);
    if (fail === 0) toast.success(t("Odoslané e-maily: {n}", { n: ok }));
    else toast.error(t("Odoslaných {ok}, zlyhalo {fail}", { ok, fail }));
    list.clearSelection();
    list.reload();
  }

  async function runBulkClone() {
    setBulkAction(null);
    const ids = list.selectedIds;
    setBusy(true);
    setProgress({ current: 0, total: ids.length });
    let ok = 0,
      fail = 0;
    for (let i = 0; i < ids.length; i++) {
      try {
        await cloneFn({ data: { invoiceId: ids[i] } });
        ok++;
      } catch (e) {
        console.error("bulk clone failed", ids[i], e);
        fail++;
      }
      setProgress({ current: i + 1, total: ids.length });
    }
    setProgress(null);
    setBusy(false);
    if (fail === 0) toast.success(t("Vytvorené kópie pre ďalší mesiac: {n}", { n: ok }));
    else toast.error(t("Vytvorených {ok}, zlyhalo {fail}", { ok, fail }));
    list.clearSelection();
    list.reload();
  }

  async function runBulkReminder() {
    setBulkAction(null);
    const targets = selectedRows.filter(
      (r: any) =>
        (r.status === "issued" || r.status === "sent") &&
        r.due_date &&
        r.due_date < today &&
        !r.paid_at &&
        r.customer_email,
    );
    if (!targets.length) {
      toast.error(t("Žiadne po splatnosti faktúry s emailom."));
      return;
    }
    setBusy(true);
    setProgress({ current: 0, total: targets.length });
    let ok = 0,
      fail = 0;
    for (let i = 0; i < targets.length; i++) {
      const inv = targets[i];
      const next = Math.min(3, (reminderMap[inv.id] ?? 0) + 1) as 1 | 2 | 3;
      try {
        await reminderFn({
          data: {
            invoiceId: inv.id,
            reminderNumber: next,
            recipient_email: inv.customer_email,
            s_dalsimi_emailmi: true,
          },
        });
        ok++;
      } catch (e) {
        console.error("bulk reminder failed", inv.id, e);
        fail++;
      }
      setProgress({ current: i + 1, total: targets.length });
    }
    setProgress(null);
    setBusy(false);
    if (fail === 0) toast.success(t("Odoslané upomienky: {n}", { n: ok }));
    else toast.error(t("Odoslaných {ok}, zlyhalo {fail}", { ok, fail }));
    list.clearSelection();
    list.reload();
  }

  /** `vzor` — vzor pre všetky PDF v ZIPe; `null` = predvolený vzor firmy. */
  async function runBulkZip(vzor: string | null = null) {
    setBulkAction(null);
    const ids = list.selectedIds;
    setBusy(true);
    setProgress({ current: 0, total: ids.length });
    const JSZip = (await import("jszip")).default;
    const zip = new JSZip();
    let ok = 0,
      fail = 0;
    for (let i = 0; i < ids.length; i++) {
      try {
        const r = await pdfFn({ data: { invoiceId: ids[i], vzor } });
        const resp = await fetch(r.signedUrl);
        if (!resp.ok) throw new Error("PDF fetch failed");
        const bytes = new Uint8Array(await resp.arrayBuffer());
        zip.file(r.fileName, bytes);
        ok++;
      } catch (e) {
        console.error("bulk pdf failed", ids[i], e);
        fail++;
      }
      setProgress({ current: i + 1, total: ids.length });
    }
    setProgress(null);
    if (ok > 0) {
      const blob = await zip.generateAsync({ type: "blob" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = await sFirmouAktivnej(`faktury-${new Date().toISOString().slice(0, 10)}.zip`);
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }
    setBusy(false);
    if (fail === 0) toast.success(t("ZIP stiahnutý — faktúr: {n}", { n: ok }));
    else toast.error(t("Do ZIPu pridaných {ok}, zlyhalo {fail}", { ok, fail }));
    list.clearSelection();
  }

  /*
    Vrátenie z Pohody — tá istá serverová akcia ako v detaile faktúry a pri
    zálohových: odovzdané vybrané sa odomknú a pri ďalšom exporte pôjdu znova.
    V Pohode ich treba zmazať ručne.
  */
  const vratFn = useServerFn(vratVystavenuZPohodyFn);
  const vybraneOdovzdane = selectedRows.filter((r: any) => r.exported_at && !r.deleted_at);
  async function vratitVybrane() {
    const cid = getActiveCompanyId();
    if (!cid || !vybraneOdovzdane.length) return;
    if (
      !(await potvrd(
        t(
          "Vrátiť {n} faktúr z Pohody? Odomknú sa na opravu a pri ďalšom exporte pôjdu znova. V Pohode ich treba zmazať ručne, inak tam budú dvakrát.",
          { n: vybraneOdovzdane.length },
        ),
      ))
    )
      return;
    setBusy(true);
    let ok = 0;
    try {
      for (const r of vybraneOdovzdane) {
        await vratFn({ data: { company_id: cid, id: r.id } });
        ok++;
      }
      toast.success(t("Vrátené z Pohody: {n}", { n: ok }));
    } catch (e: any) {
      toast.error((ok ? t("Vrátené z Pohody: {n}", { n: ok }) + " — " : "") + (e?.message ?? t("Nepodarilo sa")));
    } finally {
      setBusy(false);
      list.clearSelection();
      list.reload();
    }
  }

  // Žiadna z týchto akcií nič nemaže, preto majú vlastný text tlačidla.
  const confirmMessages: Record<
    Exclude<BulkAction, null>,
    { title: string; message: string; confirmLabel: string }
  > = {
    email: {
      title: t("Odoslať e-mailom {n} faktúr?", { n: emailableCount }),
      message: t("Odosielajú sa iba vystavené/odoslané faktúry s emailom odberateľa."),
      confirmLabel: t("Odoslať"),
    },
    efaktura: {
      title: efakturaTest
        ? t("Odoslať eFaktúrou {n} faktúr (test)?", { n: efakturaCount })
        : t("Odoslať eFaktúrou {n} faktúr?", { n: efakturaCount }),
      message: efakturaTest
        ? t("eFaktúra beží v testovacom režime — faktúry odídu len do skúšobného prostredia a odberateľom nepríde nič.")
        : t("Faktúry odídu odberateľom cez sieť Peppol s PDF faktúry a odoslanie sa nedá vziať späť. Koncepty, storná, zálohové a už odoslané eFaktúry sa preskočia. Ďalšie prílohy pošlite jednotlivo z detailu faktúry."),
      confirmLabel: t("Odoslať eFaktúry"),
    },
    clone: {
      title: t("Vytvoriť kópie {n} faktúr pre ďalší mesiac?", { n: list.selectedIds.length }),
      message: t("Vytvoria sa nové koncepty s inkrementovaným mesiacom v popisoch."),
      confirmLabel: t("Vytvoriť kópie"),
    },
    reminder: {
      title: t("Odoslať upomienky pre {n} faktúr?", { n: overdueSelectedCount }),
      message:
        t("Odosielajú sa iba po splatnosti faktúry s emailom odberateľa. Číslo upomienky sa určí automaticky."),
      confirmLabel: t("Odoslať upomienky"),
    },
    zip: {
      title: t("Stiahnuť PDF ZIP pre {n} faktúr?", { n: list.selectedIds.length }),
      message: t("Pre každú faktúru sa vygeneruje PDF a spakuje do jedného ZIP archívu."),
      confirmLabel: t("Stiahnuť ZIP"),
    },
  };
  const runners: Record<Exclude<BulkAction, null>, () => Promise<void>> = {
    email: runBulkEmail,
    efaktura: runBulkEfaktura,
    clone: runBulkClone,
    reminder: runBulkReminder,
    zip: runBulkZip,
  };

  const rowWarning = rowDelete && (rowDelete.status === "paid" || rowDelete.status === "sent");
  return (
    <>
      {volbyExportu ? (
        <VolbyExportuOkno
          pocet={list.selectedIds.length}
          nazov={t("Vydané faktúry do Pohody (XML)")}
          onClose={() => setVolbyExportu(false)}
          onExport={exportujDoPohody}
        />
      ) : null}
      <NahladDokladuOkno
        okno={okno}
        idcka={visibleRows.map((r: any) => r.id)}
        nacitaj={nacitajPdf}
        nazov={(id) => visibleRows.find((r: any) => r.id === id)?.invoice_number}
        poznamka={(id) => visibleRows.find((r: any) => r.id === id)?.customer_name}
        onOtvorit={(id) => navigate({ to: "/faktury/$id", params: { id } })}
      />
      <PageHeader
        title={
          type === "credit"
            ? t("Dobropisy a ťarchopisy")
            : type === "vydane"
              ? t("Vydané faktúry")
              : type === "danove"
                ? t("Daňové doklady")
                : poSplatnosti
              ? t("Faktúry po splatnosti")
              : neuhradene
                ? t("Neuhradené faktúry")
                : status === "draft"
                  ? t("Koncepty")
                  : status === "issued"
                    ? t("Vystavené faktúry")
                    : t("Faktúry")
        }
        description={
          q
            ? t("Výsledky hľadania „{q}“.", { q })
            : type === "credit"
              ? t("Vystavené opravné faktúry — dobropisy cenu znižujú, ťarchopisy zvyšujú.")
              : type === "vydane"
                ? t("Len faktúry — bez zálohových, dobropisov a daňových dokladov.")
                : type === "danove"
                  ? t("Daňové doklady k prijatej platbe. Vystavujú sa zo zálohovej faktúry po jej úhrade.")
                  : poSplatnosti
                ? t("Vystavené a odoslané faktúry, ktorým uplynula splatnosť a nie sú uhradené.")
                : neuhradene
                  ? t("Faktúry, ktoré vám zákazníci ešte nezaplatili.")
                  : status === "draft"
                    ? t("Rozpracované faktúry, ktoré ešte neboli vystavené.")
                    : status === "issued"
                      ? t("Faktúry vo vystavenom stave — ešte neodoslané odberateľovi.")
                      : t("Všetky vystavené faktúry, koncepty aj stornované.")
        }
        action={
          /* Hlavné tlačidlo je posledné a vpravo; Číselné rady a Účtovné exporty sú
             v riadku s filtrami, aby sa hlavička nezalamovala. */
          <div className="flex flex-wrap items-center justify-end gap-2">
            {/* Agendy z menu (Vydané faktúry, Vydané daňové doklady, Dobropisy, Koncepty) nie sú
                filter — „Zrušiť filter“ len pri skutočnom filtri z prehľadu (po splatnosti,
                neuhradené, vystavené); typ agendy ostáva. */}
            {(poSplatnosti || neuhradene || status === "issued") && (
              <Link
                to="/faktury"
                search={(type ? { type } : {}) as any}
                className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-2 text-sm hover:bg-secondary"
              >
                <X className="h-4 w-4" /> {t("Zrušiť filter")}
              </Link>
            )}
            {list.selectedIds.length > 0 && !list.showDeleted && (
              <button
                onClick={() => setZauctovanie(true)}
                className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-2 text-sm font-medium hover:bg-secondary"
              >
                <BookCheck className="h-4 w-4" /> {t("Zaúčtovať ({n})", { n: list.selectedIds.length })}
              </button>
            )}
            {/* Pohoda má jednotné tlačidlo prvé v lište po označení; sem patrí len iný program. */}
            {list.selectedIds.length > 0 && !list.showDeleted && program.inyProgram && (
              <button
                onClick={bulkExport}
                disabled={busy || program.busy}
                className="inline-flex items-center gap-1.5 rounded-md border border-primary/40 bg-primary/10 px-3 py-2 text-sm font-medium text-primary-hover hover:bg-primary/15 disabled:opacity-50"
              >
                {busy ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <FileCode2 className="h-4 w-4" />
                )}
                {t("Export {n} do {program}", { n: list.selectedIds.length, program: program.nazov })}
              </button>
            )}
            {maBanku && (
              <Link
                to="/faktury/parovanie"
                className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-2 text-sm hover:bg-secondary"
              >
                <Landmark className="h-4 w-4" /> {t("Spárovať platby")}
                {cakaNaParovanie > 0 && (
                  <span className="rounded-full bg-primary px-1.5 text-xs font-medium text-primary-foreground">
                    {cakaNaParovanie}
                  </span>
                )}
              </Link>
            )}
            {/*
              Samofaktúra sa eviduje medzi prijatými (pre nás je to nákup), ale
              vystavujeme ju my — preto aj tu, kde ju človek hľadá.
            */}
            {type !== "credit" && (
            <Link
              to="/prijate-faktury/samofaktura"
              title={t("Faktúra za dodávateľa podľa dohody o samofakturácii — uloží sa medzi prijaté faktúry")}
              className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-2 text-sm hover:bg-secondary"
            >
              <Plus className="h-4 w-4" /> {t("Samofaktúra")}
            </Link>
            )}
            {/* Krátka cesta pre jednu položku — plný formulár je na zvyšok. */}
            {type !== "credit" && type !== "danove" && (
            <Link
              to="/faktury/rychla"
              className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-2 text-sm hover:bg-secondary"
            >
              <Zap className="h-4 w-4" /> {t("Rýchla faktúra")}
            </Link>
            )}
            <Link
              to="/exporty"
              className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-2 text-sm hover:bg-secondary"
            >
              <FileCode2 className="h-4 w-4" /> {t("Účtovné exporty")}
            </Link>
            <HlavickaViac akcie={[{ label: "Číselné rady", icon: Hash, to: "/ciselne-rady" }]} />
            {type === "danove" ? (
              <Link
                to="/zalohove"
                className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90"
              >
                <Plus className="h-4 w-4" /> {t("Vystaviť zo zálohovej faktúry")}
              </Link>
            ) : type === "credit" ? (
              <Link
                to="/faktury/nova"
                search={{ type: "credit_note" } as any}
                className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90"
              >
                <Plus className="h-4 w-4" /> {t("Vystaviť dobropis")}
              </Link>
            ) : (
            <Link
              to="/faktury/nova"
              className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90"
            >
              <Plus className="h-4 w-4" /> {t("Nová faktúra")}
            </Link>
            )}
          </div>
        }
      />
      <PageBody>
        {type === "credit" ? <KartyDobropisov smer={undefined} /> : null}
        <DocumentListToolbar
          lf={lf}
          searchPlaceholder="Číslo, odberateľ, IČO, suma…"
          sortOptions={ZORADENIE_FAKTUR}
          sortColumns={STLPCE_TRIEDENIA_FAKTUR}
          filters={[
            filterStavu(STAVY_FAKTUR),
            filterObdobia(["vystavenie", "dodanie", "splatnost"]),
            filterZauctovania("zauct", !!uctovnici?.length),
            filterExportu(),
            filterUhrady("uhrada", true),
            { key: "bezUpomienky", label: "Po splatnosti bez upomienky", type: "checkbox" },
            ...filtreStavuAStitkov(cis.stavy, cis.stitky),
            filterVymazanych(),
          ]}
          previewToggle={bocny}
        />
        {list.showDeleted && list.rows.length > 0 && (
          <div className="mb-3 flex justify-end">
            <button
              type="button"
              onClick={() => setVyprazdnitKos(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-md border border-destructive/40 px-3 text-sm text-destructive hover:bg-destructive/10"
            >
              <Trash2 className="h-4 w-4" /> {t("Vyprázdniť kôš ({n})", { n: list.rows.length })}
            </button>
          </div>
        )}
        {/* Mimo koša sú hromadné akcie v pruhu nižšie — mazanie je v „Hromadnej akcii“. */}
        {list.showDeleted ? (
        <BulkBar
          onHardDelete={() => setBulkHardDelete(true)}
          count={list.selectedIds.length}
          showDeleted={list.showDeleted}
          onDelete={() => setBulkDelete(true)}
          onRestore={bulkRestoreNow}
          onClear={list.clearSelection}
        />
        ) : null}
        {list.selectedIds.length > 0 && !list.showDeleted && (
          <div
            role="region"
            aria-label={t("Hromadné akcie")}
            data-lepiva-lista
            className="sticky top-[var(--vyska-hlavicky)] z-20 mt-2 flex flex-wrap items-center gap-2 rounded-md border border-primary/40 bg-card/95 px-3 py-2 text-sm shadow-sm backdrop-blur"
          >
            {/*
              Jednotná lišta po označení: XML pre Pohodu → Hromadná akcia (aj PDF ZIP a
              mazanie) → akcie faktúr → Vrátiť z Pohody → Zrušiť výber.
            */}
            <span className="mr-1 font-semibold">
              {t("Vybrané: {n}", { n: list.selectedIds.length })}
            </span>
            {getActiveCompanyId() ? (
              <HromadnaAkciaDokladov
                companyId={getActiveCompanyId()!}
                agenda="vystavena"
                ids={list.selectedIds}
                onHotovo={() => list.reload()}
                pdfZip={() => setBulkAction("zip")}
                xmlPohoda={program.inyProgram || busy ? undefined : () => void bulkExport()}
                zmazat={() => void zmazatOznacene()}
              />
            ) : null}
            <button
              type="button"
              disabled={busy || emailableCount === 0 || !vystup.povoleny}
              title={vystup.dovod}
              onClick={() => zacniHromadnu("email")}
              className="inline-flex items-center gap-1 rounded-md border border-border bg-card px-3 py-1.5 text-xs hover:bg-secondary disabled:opacity-50"
            >
              <Mail className="h-3.5 w-3.5" /> {t("Odoslať e-mailom")}{" "}
              {emailableCount > 0 ? `(${emailableCount})` : ""}
            </button>
            <button
              type="button"
              disabled={busy || efakturaCount === 0 || !vystup.povoleny}
              title={vystup.dovod}
              onClick={() => zacniHromadnu("efaktura")}
              className="inline-flex items-center gap-1 rounded-md border border-border bg-card px-3 py-1.5 text-xs hover:bg-secondary disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" /> {efakturaTest ? t("Odoslať eFaktúrou (test)") : t("Odoslať eFaktúrou")}{" "}
              {efakturaCount > 0 ? `(${efakturaCount})` : ""}
            </button>
            <button
              type="button"
              disabled={busy || overdueSelectedCount === 0 || !vystup.povoleny}
              title={vystup.dovod}
              onClick={() => zacniHromadnu("reminder")}
              className="inline-flex items-center gap-1 rounded-md border border-border bg-card px-3 py-1.5 text-xs hover:bg-secondary disabled:opacity-50"
            >
              <Bell className="h-3.5 w-3.5" /> {t("Poslať upomienku")}{" "}
              {overdueSelectedCount > 0 ? `(${overdueSelectedCount})` : ""}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => setBulkAction("clone")}
              className="inline-flex items-center gap-1 rounded-md border border-border bg-card px-3 py-1.5 text-xs hover:bg-secondary disabled:opacity-50"
            >
              <CalendarPlus className="h-3.5 w-3.5" /> {t("Vystaviť pre ďalší mesiac")}
            </button>
            {vybraneOdovzdane.length ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => void vratitVybrane()}
                className="inline-flex items-center gap-1 rounded-md border border-border bg-card px-3 py-1.5 text-xs hover:bg-secondary disabled:opacity-50"
              >
                <Undo2 className="h-3.5 w-3.5" /> {t("Vrátiť z Pohody ({n})", { n: vybraneOdovzdane.length })}
              </button>
            ) : null}
            {progress && (
              <span className="inline-flex items-center gap-1 rounded-md bg-primary/10 px-2 py-1 text-xs text-primary-hover">
                <Loader2 className="h-3.5 w-3.5 animate-spin" /> {t("Spracováva sa {a}/{b}…", { a: progress.current, b: progress.total })}
              </span>
            )}
            <button
              type="button"
              onClick={list.clearSelection}
              className="ml-auto inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-muted-foreground hover:bg-secondary hover:text-foreground"
            >
              <X className="h-3.5 w-3.5" /> {t("Zrušiť výber")}
            </button>
          </div>
        )}
        {!list.showDeleted ? (
          <PasVyberuFiltra
            naStrane={visibleRows.length}
            celkom={list.total}
            vsetky={list.allMatchingSelected}
            stranaOznacena={list.allOnPageSelected}
            nacitava={list.loadingAllMatching}
            onVsetky={() => void list.selectAllMatching().catch((e: any) => toast.error(e?.message ?? t("Chyba")))}
            onZrusit={list.clearSelection}
          />
        ) : null}
        {!list.showDeleted ? <PoExportePas po={poExp} /> : null}
        <ResponsiveTable
          className="mt-3"
          items={kresleneRows}
          loading={list.loading}
          emptyText={list.showDeleted ? t("Žiadne vymazané faktúry.") : t("Žiadne faktúry.")}
          mobileCard={(i: any) => (
            <MobileListCard
              ciel={{ to: "/faktury/$id", params: { id: i.id } }}
              vybrane={!!list.selected[i.id]}
              onVyber={poExp.zamknuty(i) ? undefined : (v) => vyberRiadok(i, v)}
              vyberPopis={t("Vybrať faktúru {cislo}", { cislo: i.invoice_number ?? "" })}
              title={
                <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="cislo-dokladu">{i.invoice_number}</span>
                  <OdovzdaneIkona kedy={i.exported_at} doklad={i} />
                  <StitokPoExporte po={poExp} id={i.id} />
                  {i.type === "credit_note" || i.type === "debit_note" ? (
                    <span className="rounded-full bg-secondary px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                      {i.type === "credit_note" ? t("Dobropis") : t("Ťarchopis")}
                    </span>
                  ) : null}
                  <OdznakEfakturyWeb stav={efakturaMap[i.id]} />
                  {reminderMap[i.id] ? (
                    <StavOdznak ton="pozor" maly ikona={<Bell aria-hidden="true" />}>
                      {t("Upomienka #{n}", { n: reminderMap[i.id] })}
                    </StavOdznak>
                  ) : null}
                  {/* Štítky ako v stĺpci Stav na počítači — v nadpise sa zalomia, neorežú. */}
                  {(i.stitky ?? []).map((stitok: string) => (
                    <span key={stitok} className="rounded-full bg-secondary px-1.5 text-[11px] font-normal text-muted-foreground">
                      {stitok}
                    </span>
                  ))}
                </span>
              }
              subtitle={
                <span className="inline-flex min-w-0 items-center gap-1">
                  <span className="min-w-0 break-words">{i.customer_name ?? "—"}</span>
                  <FsRizikoIkona partner={fsOdberatel(i)} />
                </span>
              }
              status={
                <span className="flex flex-col items-end gap-1">
                  <StavVydanej doklad={i} status={jeFakturaPoSplatnosti(i, today) ? "overdue" : i.status} />
                  {i.stav_id ? <StavDokladuOdznak stav={stavPodlaId.get(i.stav_id)} /> : null}
                </span>
              }
              meta={`${datumNaDoklade(i.issue_date)}${i.delivery_date && i.delivery_date !== i.issue_date ? ` · ${t("dodaná")} ${datumNaDoklade(i.delivery_date)}` : ""} · ${t("splat.")} ${datumNaDoklade(i.due_date)}`}
              amount={formatujMenu(sumaNaZobrazenie(i, i.total), i.currency)}
              actions={
                list.showDeleted ? (
                  <button
                    aria-label={t("Obnoviť")}
                    title={t("Obnoviť")}
                    onClick={async () => {
                      try {
                        await list.restore([i.id]);
                        toast.success(t("Obnovené"));
                      } catch (e: any) {
                        toast.error(e?.message ?? t("Chyba"));
                      }
                    }}
                    className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs text-primary-hover hover:bg-primary/10"
                  >
                    <RotateCcw className="h-3.5 w-3.5" /> {t("Obnoviť")}
                  </button>
                ) : (
                  <div className="flex gap-1">
                    <ObalkaOdoslania odoslanie={odoslaneEmailom.mapa.get(i.id)} nacitane={odoslaneEmailom.nacitane} stav={i.status} />
                    <TlacidloNahladu popis={i.invoice_number} onClick={() => okno.otvor(i.id)} />
                    <button
                      onClick={() => cloneRow(i.id)}
                      className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs text-muted-foreground hover:bg-secondary hover:text-foreground"
                    >
                      <Copy className="h-3.5 w-3.5" /> {t("Klonovať")}
                    </button>
                    <button
                      onClick={() => setRowDelete(i)}
                      className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs text-destructive hover:bg-destructive/10"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> {t("Vymazať")}
                    </button>
                  </div>
                )
              }
            />
          )}
          desktop={
            <SNahladom
              zapnuty={bocny.zapnuty}
              vybrany={bocny.vybrany}
              nazov={visibleRows.find((r: any) => r.id === bocny.vybrany)?.invoice_number}
              nacitaj={nacitajPdf}
              onOtvorit={(id) => navigate({ to: "/faktury/$id", params: { id } })}
              onZavriet={() => bocny.setVybrany(null)}
            >
            <TabulkaZoznamu>
              <table className="w-full text-sm">
                <thead className="whitespace-nowrap bg-muted/40 text-left text-xs font-semibold text-muted-foreground">
                  <tr>
                    <th className="w-10 px-2 py-3">
                      <input
                        type="checkbox"
                        aria-label={t("Vybrať všetko")}
                        checked={list.allOnPageSelected}
                        onChange={(e) =>
                          list.toggleAllOnPage(
                            e.target.checked,
                            visibleRows.filter((r: any) => !poExp.zamknuty(r)).map((r: any) => r.id),
                          )
                        }
                      />
                      <span className="sr-only">{t("Výber")}</span>
                    </th>
                    <TriedenaHlavicka lf={lf} stlpec="invoice_number" className="px-2 py-3">{t("Číslo")}</TriedenaHlavicka>
                    <TriedenaHlavicka lf={lf} stlpec="customer_name" className="px-2 py-3">{t("Odberateľ")}</TriedenaHlavicka>
                    <TriedenaHlavicka lf={lf} stlpec="issue_date" className="px-2 py-3">{t("Vystavená")}</TriedenaHlavicka>
                    <TriedenaHlavicka lf={lf} stlpec="delivery_date" className="px-2 py-3">{t("Dodaná")}</TriedenaHlavicka>
                    <TriedenaHlavicka lf={lf} stlpec="due_date" className="px-2 py-3">{t("Splatnosť")}</TriedenaHlavicka>
                    <TriedenaHlavicka lf={lf} stlpec="total" className="px-2 py-3 text-right" zarovnanie="right">{t("Suma")}</TriedenaHlavicka>
                    <TriedenaHlavicka lf={lf} stlpec="pohoda_predkontacia" className="px-2 py-3">{t("Účtovná položka")}</TriedenaHlavicka>
                    <TriedenaHlavicka lf={lf} stlpec="status" className="px-2 py-3">{t("Stav")}</TriedenaHlavicka>
                    <th className="px-2 py-3"><span className="sr-only">{t("Akcie")}</span></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {list.loading && (
                    <tr>
                      <td colSpan={10} className="p-8 text-center text-muted-foreground">
                        {t("Načítavam…")}
                      </td>
                    </tr>
                  )}
                  {!list.loading && visibleRows.length === 0 && (
                    <tr>
                      <td colSpan={10} className="p-8 text-center text-muted-foreground">
                        {list.showDeleted ? t("Žiadne vymazané faktúry.") : t("Žiadne faktúry.")}
                      </td>
                    </tr>
                  )}
                  {kresleneRows.map((i) => (
                    /*
                      Detail otvárali jednotlivé bunky a robili to celým
                      znovunačítaním stránky. Klikateľný je po novom celý
                      riadok cez router; výber a akcie si kliknutie ponechajú.
                    */
                    <KlikatelnyRiadok
                      key={i.id}
                      data-nahlad-id={i.id}
                      className={bocny.zapnuty && bocny.vybrany === i.id ? OZNACENIE_V_NAHLADE : undefined}
                      aria-current={bocny.zapnuty && bocny.vybrany === i.id ? true : undefined}
                      ciel={{ to: "/faktury/$id", params: { id: i.id } }}
                      naKlik={() =>
                        bocny.aktivny()
                          ? bocny.setVybrany(i.id)
                          : navigate({ to: "/faktury/$id", params: { id: i.id } })
                      }
                      onDoubleClick={() => navigate({ to: "/faktury/$id", params: { id: i.id } })}
                    >
                      <td className="px-2 py-3" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          aria-label={t("Vybrať riadok")}
                          checked={!!list.selected[i.id]}
                          onChange={(e) => vyberRiadok(i, e.target.checked)}
                          disabled={poExp.zamknuty(i)}
                          title={poExp.zamknuty(i) ? t("Práve exportované — znova exportovať sa nedá") : undefined}
                        />
                      </td>
                      <td className="px-2 py-3 font-medium">
                        {/* Odznaky (eFaktúra, upomienka…) sa zalomia pod číslo, aby tabuľka nevytlačila stĺpec Stav. */}
                        <span className="inline-flex max-w-[12rem] flex-wrap items-center gap-x-2 gap-y-1">
                          <Link
                            to="/faktury/$id"
                            params={{ id: i.id }}
                            className="cislo-dokladu whitespace-nowrap text-inherit no-underline"
                            onClick={(e) => {
                              // Pri bočnom náhľade číslo len vyberie faktúru ako zvyšok riadku.
                              if (e.button === 0 && !e.ctrlKey && !e.metaKey && !e.shiftKey && bocny.aktivny()) {
                                e.preventDefault();
                                bocny.setVybrany(i.id);
                              }
                            }}
                          >
                            {i.invoice_number}
                          </Link>
                          <OdovzdaneIkona kedy={i.exported_at} doklad={i} />
                          <StitokPoExporte po={poExp} id={i.id} />
                          {i.type === "credit_note" || i.type === "debit_note" ? (
                            <span className="rounded-full bg-secondary px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                              {i.type === "credit_note" ? t("Dobropis") : t("Ťarchopis")}
                            </span>
                          ) : null}
                          <OdznakEfakturyWeb stav={efakturaMap[i.id]} />
                          {reminderMap[i.id] ? (
                            <StavOdznak
                              ton="pozor"
                              maly
                              ikona={<Bell aria-hidden="true" />}
                              title={t("Upomienka bola odoslaná")}
                            >
                              #{reminderMap[i.id]}
                            </StavOdznak>
                          ) : null}
                        </span>
                      </td>

                      <td className="px-2 py-3">
                        {/* Jeden riadok; plné meno v tooltipe. */}
                        <span className="flex items-center gap-1">
                          <span
                            className="block max-w-[9rem] truncate 2xl:max-w-[20rem]"
                            title={i.customer_name ?? undefined}
                          >
                            {i.customer_name ?? "—"}
                          </span>
                          <FsRizikoIkona partner={fsOdberatel(i)} />
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-2 py-3">{datumNaDoklade(i.issue_date)}</td>
                      <td
                        className={`whitespace-nowrap px-2 py-3 ${i.delivery_date && i.delivery_date !== i.issue_date ? "font-medium" : "text-muted-foreground"}`}
                      >
                        {datumNaDoklade(datumDodania(i))}
                      </td>
                      <td className="whitespace-nowrap px-2 py-3">
                        {datumNaDoklade(i.due_date)}
                        {i.povodna_splatnost && i.povodna_splatnost !== i.due_date && (
                          <span className="block text-xs text-muted-foreground" title={t("Pôvodne {datum}", { datum: datumNaDoklade(i.povodna_splatnost) })}>
                            {t("predĺžená")}
                          </span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-2 py-3 text-right">
                        {/* Dobropis bez mínusu — že znižuje, hovorí štítok Dobropis. */}
                        <span className="suma">{formatujMenu(sumaNaZobrazenie(i, i.total), i.currency)}</span>
                      </td>
                      <td className="px-2 py-3" onClick={(e) => e.stopPropagation()}>
                        {(() => {
                          // Koncept sa účtuje až po vystavení; odovzdanú najprv treba vrátiť z Pohody.
                          const z = dovodZamku(i, cis.zamknuteDo);
                          return (
                            <VyberVRiadku
                              ariaLabel={t("Účtovná položka faktúry {cislo}", { cislo: i.invoice_number ?? "" })}
                              hodnota={i.pohoda_predkontacia}
                              moznosti={moznostiPredkontacie(platbaPreZoradenie(i.payment_method))}
                              zamok={
                                list.showDeleted ? t("Vymazaná faktúra") : z ? t(NAZOV_ZAMKU[z]) : null
                              }
                              prazdne={t("Nedefinované")}
                              nazovPrazdnej={t("predvolená")}
                              onVyber={(v) => zmenPredkontaciuRiadku(i, v)}
                              pridatPredkontaciu={pridatPredkontaciu}
                            />
                          );
                        })()}
                        {textClenenia(i.pohoda_clenenie_dph, i.kv_clenenie) ? (
                          <div className="mt-0.5 text-xs text-muted-foreground" title={t("Členenie DPH · KV DPH")}>
                            {textClenenia(i.pohoda_clenenie_dph, i.kv_clenenie)}
                          </div>
                        ) : null}
                      </td>
                      <td className="px-2 py-3">
                        <StavVydanej doklad={i} status={jeFakturaPoSplatnosti(i, today) ? "overdue" : i.status} />
                        {cis.stavy.length && !list.showDeleted ? (
                          <div className="mt-1" onClick={(e) => e.stopPropagation()}>
                            <VyberStavuDokladu
                              kompaktny
                              tabulka="invoices"
                              id={i.id}
                              stavId={i.stav_id}
                              stavy={cis.stavy}
                            />
                          </div>
                        ) : i.stav_id ? (
                          <div className="mt-1">
                            <StavDokladuOdznak stav={stavPodlaId.get(i.stav_id)} />
                          </div>
                        ) : null}
                        {i.stitky?.length ? (
                          <div className="mt-1 flex flex-wrap gap-1">
                            {i.stitky.map((stitok: string) => (
                              <span key={stitok} className="rounded-full bg-secondary px-1.5 text-[11px] text-muted-foreground">
                                {stitok}
                              </span>
                            ))}
                          </div>
                        ) : null}
                        {sch.stavy[i.id] ? (
                          <div className={`mt-1 text-xs ${textSchvalovania(sch.stavy[i.id].stav)}`} title={t("Schvaľovanie")}>
                            {t(sch.stavy[i.id].odznak)}
                          </div>
                        ) : null}
                        {/* „Zaúčtované“ je hlavný štítok vyššie; tu len predkontácia. */}
                        {i.zauctovane_at && i.pohoda_predkontacia ? (
                          <div
                            className="mt-1 text-xs text-muted-foreground"
                            title={textZauctovania(i.pohoda_predkontacia, i.pohoda_clenenie_dph, i.kv_clenenie)}
                          >
                            {i.pohoda_predkontacia}
                          </div>
                        ) : null}
                      </td>
                      <td className="px-2 py-3 text-right" onClick={(e) => e.stopPropagation()}>
                        {list.showDeleted ? (
                          <button
                            title={t("Obnoviť")}
                            onClick={async () => {
                              try {
                                await list.restore([i.id]);
                                toast.success(t("Obnovené"));
                              } catch (e: any) {
                                toast.error(e?.message ?? t("Chyba"));
                              }
                            }}
                            className="rounded p-1.5 text-primary hover:bg-primary/10"
                          >
                            <RotateCcw className="h-4 w-4" />
                          </button>
                        ) : (
                          <div className="flex justify-end gap-1">
                            <ObalkaOdoslania odoslanie={odoslaneEmailom.mapa.get(i.id)} nacitane={odoslaneEmailom.nacitane} stav={i.status} />
                            <TlacidloNahladu popis={i.invoice_number} onClick={() => okno.otvor(i.id)} />
                            <button
                              title={t("Klonovať")}
                              onClick={() => cloneRow(i.id)}
                              className="rounded p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground"
                            >
                              <Copy className="h-4 w-4" />
                            </button>
                            <button
                              title={t("Vymazať")}
                              onClick={() => setRowDelete(i)}
                              className="rounded p-1.5 text-destructive hover:bg-destructive/10"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        )}
                      </td>
                    </KlikatelnyRiadok>
                  ))}
                </tbody>
              </table>
            </TabulkaZoznamu>
            </SNahladom>
          }
        />
        {/* Súčet za celý filter (obdobie, stav, hľadanie) — nie za stránku. */}
        {!list.showDeleted && list.total > 0 ? (
          <SuctovaPatickaZoznamu suhrn={sucetFiltra.suhrn} nacitava={sucetFiltra.nacitava} />
        ) : null}
        <ListPagination
          kreslenie={kreslenie}
          page={list.page}
          pageSize={list.pageSize}
          total={list.total}
          onPageChange={list.setPage}
          onPageSizeChange={list.setPageSize}
        />
        {zauctovanie && getActiveCompanyId() && (
          <ZauctovanieFakturOkno
            companyId={getActiveCompanyId()!}
            ids={list.selectedIds}
            onClose={() => setZauctovanie(false)}
            onHotovo={() => {
              list.clearSelection();
              list.reload();
            }}
          />
        )}
        {/* Súčet označených faktúr — zálohová mimo súčtu, dobropis odpočítava, meny zvlášť. */}
        {!list.showDeleted ? (
          <SuctovaListaVyberu
            polozky={selectedRows.map((r: any) => polozkaVystavenej(r))}
            rozpis={rozpisVyberu}
            pocet={list.selectedIds.length}
            onZrusit={list.clearSelection}
          />
        ) : null}
      </PageBody>

      <ConfirmDialog
        open={!!rowDelete}
        title={t("Naozaj chcete vymazať túto faktúru?")}
        message={
          rowDelete
            ? t("Faktúra {cislo} bude skrytá z rozhrania. Môžete ju neskôr obnoviť.", { cislo: rowDelete.invoice_number })
            : ""
        }
        warning={
          rowWarning
            ? t("Táto faktúra je už odoslaná alebo zaplatená. Mazanie môže narušiť účtovnú stopu.")
            : undefined
        }
        onCancel={() => setRowDelete(null)}
        onConfirm={confirmRowDelete}
      />
      <ConfirmDialog
        open={bulkDelete}
        title={t("Vymazať {n} faktúr?", { n: list.selectedIds.length })}
        message={t("Vybraté faktúry budú skryté z rozhrania. Môžete ich neskôr obnoviť.")}
        warning={
          sensitiveSelected > 0
            ? t("{n} z vybratých je odoslaných alebo zaplatených. Mazanie môže narušiť účtovnú stopu.", { n: sensitiveSelected })
            : undefined
        }
        onCancel={() => setBulkDelete(false)}
        onConfirm={confirmBulkDelete}
      />
      <ConfirmDialog
        open={bulkHardDelete}
        title={t("Natrvalo vymazať {n} faktúr?", { n: list.selectedIds.length })}
        message={t("Faktúry sa odstránia aj s položkami, upomienkami a záznamami o odoslaní. Toto sa už nedá vrátiť.")}
        warning={t("Ak máte doklady odovzdané účtovníčke, radšej ich nechajte v koši.")}
        confirmLabel={t("Vymazať natrvalo")}
        onCancel={() => setBulkHardDelete(false)}
        onConfirm={confirmBulkHardDelete}
      />
      <ConfirmDialog
        open={vyprazdnitKos}
        title={t("Vyprázdniť kôš — natrvalo vymazať {n} faktúr?", { n: list.rows.length })}
        message={t("Faktúry sa odstránia aj s položkami, upomienkami a záznamami o odoslaní. Toto sa už nedá vrátiť.")}
        warning={t("Maže sa to, čo je práve zobrazené na tejto stránke koša.")}
        confirmLabel={t("Vyprázdniť kôš")}
        onCancel={() => setVyprazdnitKos(false)}
        onConfirm={confirmVyprazdnitKos}
      />
      {/* PDF ZIP: pred stiahnutím sa dá zvoliť vzor (predvolený je vzor firmy). */}
      <VyberVzoruPdf
        open={bulkAction === "zip"}
        onOpenChange={(v) => !v && setBulkAction(null)}
        companyId={getActiveCompanyId()}
        nadpis={confirmMessages.zip.title}
        popis={`${confirmMessages.zip.message} ${t("Vzor platí len pre tento ZIP. Predvolený vzor firmy sa nezmení.")}`}
        potvrdit={confirmMessages.zip.confirmLabel}
        busy={busy}
        onPotvrdit={(vzor) => void runBulkZip(vzor)}
      />
      <ConfirmDialog
        open={!!bulkAction && bulkAction !== "zip"}
        title={bulkAction ? confirmMessages[bulkAction].title : ""}
        message={bulkAction ? confirmMessages[bulkAction].message : ""}
        confirmLabel={bulkAction ? confirmMessages[bulkAction].confirmLabel : ""}
        danger={false}
        busy={busy}
        onCancel={() => setBulkAction(null)}
        onConfirm={() => {
          if (bulkAction) runners[bulkAction]();
        }}
      />
    </>
  );
}

/**
 * Farba textu stavu schvaľovania (rovnaké vetvy ako `farbaOdznaku`
 * v useStavSchvalovania, len tokenmi webu — svetlý aj tmavý motív).
 */
function textSchvalovania(stav: string | undefined): string {
  return stav === "schvaleny"
    ? "fk-text-uspech"
    : stav === "zamietnuty"
      ? "fk-text-chyba"
      : stav === "vrateny"
        ? "fk-text-info"
        : "fk-text-pozor";
}

/** Odberateľ faktúry → partner pre kontrolu v zoznamoch FS (ikonka rizika). */
function fsOdberatel(i: any) {
  return {
    nazov: i.customer_name ?? null,
    ico: i.customer_ico ?? null,
    dic: i.customer_dic ?? null,
    ic_dph: i.customer_ic_dph ?? null,
    psc: i.customer_zip ?? null,
    krajina: i.customer_country ?? null,
  };
}
