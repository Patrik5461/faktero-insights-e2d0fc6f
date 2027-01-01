import { usePoradieZoznamu } from "@/hooks/usePoradieZoznamu";
import { useUctovniciFirmy } from "@/hooks/useUctovniciFirmy";
import { preloz } from "@/lib/i18n/jazyk";
import { useSmiePridatPredkontaciu } from "@/components/faktero/PridatPredkontaciuOkno";
import { orHladania } from "@/lib/faktero/hladanie-zoznamu";
import { sFirmouAktivnej } from "@/lib/faktero/nazov-suboru-aktivnej-firmy";
import { poDavkach } from "@/lib/faktero/po-davkach";
import { textClenenia, textZauctovania } from "@/lib/faktero/clenenie-text";
import { jeVsOdvodeny, POPIS_ODVODENEHO_VS, vsPrijatej, vsPrijatejNaZobrazenie } from "@/lib/faktero/variabilny-symbol";
import { useT } from "@/lib/i18n/useT";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { OdovzdaneIkona } from "@/components/faktero/OdovzdaneIkona";
import { CudziaFakturaZnak } from "@/components/faktero/CudziaFaktura";
import { ResponsiveTable, MobileListCard } from "@/components/faktero/ResponsiveTable";
import { nacitajNesedi } from "@/lib/faktero/cudzia-faktura";
import { stavOdovzdania, textOdznaku } from "@/lib/faktero/stav-odovzdania";
import { StavSoZauctovanim } from "@/components/faktero/web/StavZauctovania";
import { VyuctovanieZVyberu } from "@/components/faktero/VyuctovanieZVyberu";
import { UpozornenieNespracovane } from "@/components/faktero/UpozornenieNespracovane";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { supabase } from "@/integrations/supabase/client";
import { getActiveCompanyId } from "@/lib/faktero/active-company";
import { PageHeader, PageBody } from "@/components/faktero/AppShell";
import { TabulkaZoznamu } from "@/components/faktero/TabulkaZoznamu";
import { PrijemMailom } from "@/components/faktero/PrijemMailom";
import { NastaveniaZoznamu } from "@/components/faktero/NastaveniaZoznamu";
import { useNastaveniaZoznamu } from "@/hooks/useNastaveniaZoznamu";
import { useStrankovanie } from "@/hooks/useStrankovanie";
import { useKontextHlasu } from "@/lib/faktero/hlas-kontext";
import { TriedenaHlavicka, useTriedenieZoznamu } from "@/components/faktero/TriedenaHlavicka";
import { cisloAleboNic, type MapaTriedenia } from "@/lib/faktero/triedenie-zoznamu";
import { rozpisPrijatej } from "@/lib/faktero/prijate-do-pohody";
import { stiahniExcel, stlpceRozpisuDph, tabulka } from "@/lib/faktero/excel-zoznamu";
import { sPolozkami, SELECT_PRIJATYCH } from "@/lib/faktero/stlpce-zoznamov";
import { useExportDoProgramu } from "@/hooks/useExportDoProgramu";
import type { StlpecZoznamu } from "@/lib/faktero/nastavenia-zoznamov";
import {
  Plus,
  FileText,
  Loader2,
  Check,
  Mail,
  ScanLine,
  FileCode,
  User,
  Landmark,
  Lock,
  Upload,
  BookCheck,
  Download,
  Sparkles,
  Undo2,
} from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import { menaClenovFirmy } from "@/lib/faktero/invitations.functions";
import { KtoKedyBunka } from "@/components/faktero/KtoKedyDokladu";
import { usePoslednyOtvoreny } from "@/hooks/usePoslednyOtvoreny";
import { TRIEDA_KLIK_RIADKU, useKlikNaRiadok } from "@/hooks/useKlikNaRiadok";
import { spracovanieDokladu, menoSpracovatela } from "@/lib/faktero/spracoval";
import { lokalJazyka } from "@/lib/i18n/jazyk";
import {
  navrhniParovaniePrijatych,
  potvrdParovaniePrijatej,
  uhradyPrijatych,
  zrusParovaniePrijatej,
} from "@/lib/faktero/prijata-parovanie.functions";
import { toast } from "sonner";
import { formatovacMeny, formatujMenu } from "@/lib/faktero/mena";
import { NahratDoklad } from "@/components/faktero/NahratDoklad";
import { HromadnyPrikaz } from "@/components/faktero/HromadnyPrikaz";
import { SuctovaListaVyberu } from "@/components/faktero/SuctovaListaVyberu";
import { SuctovaPatickaZoznamu } from "@/components/faktero/SuctyDokladov";
import { suhrnZPoloziek } from "@/lib/faktero/suhrn-dph";
import { polozkaPrijatej } from "@/lib/faktero/suhrn-vyberu";
import { ZAPLATENE_NA_MIESTE } from "@/lib/faktero/hromadny-prikaz";
import { NavrhyAiOkno } from "@/components/faktero/NavrhyAiOkno";
import { FILTER_PRIJATYCH_DANOVYCH, typZoznamuPrijatych, filterTypuPrijatych } from "@/lib/faktero/prijaty-danovy-doklad";
import { jeCiastocneUhradena, nezaplateneZoznamu, sumyUhradPodlaFaktury } from "@/lib/faktero/uhrady-prijatej";
import { SuctyPoMenach, useFormatMenyFirmy } from "@/components/faktero/SuctyPoMenach";
import { celkomPrijatychPoMenach } from "@/lib/faktero/sucty-zoznamov";
import { dnesBratislava } from "@/lib/faktero/datum-vystavenia";
import { riadkyPreIds, vsetkyRiadkySubezne } from "@/lib/faktero/strankovanie";
import { duplicityVZozname } from "@/lib/faktero/prijate-duplicity";
import { PoliaZauctovania, type Navrhy } from "@/components/faktero/ZauctovaniePanel";
import { navrhyKodovFn, zauctujPrijateFn } from "@/lib/faktero/zauctovanie.functions";
import { exportSPotvrdenim } from "@/lib/faktero/export-potvrdenie";
import { exportPrijatychPohodaFn, vratZPohodyFn } from "@/lib/faktero/vratenie.functions";
import { potvrd } from "@/lib/potvrdenie";
import { toastNeodovzdane } from "@/components/faktero/NeodovzdaneDoklady";
import { VolbyExportuOkno, type VolbyExportu } from "@/components/faktero/VolbyExportuOkno";
import { useStavSchvalovania, farbaOdznaku } from "@/hooks/useStavSchvalovania";
import { useZatvorNaEscape } from "@/hooks/useZatvorNaEscape";
import { NAZVY_STAVOV, stavSamofaktury, zapocitatelna } from "@/lib/faktero/samofakturacia";
import { datumNaDoklade } from "@/lib/faktero/faktura-jazyk";
import { datumDphDokladu } from "@/lib/faktero/datum-dph";
import { SNahladom, useBocnyNahlad, useSipkyNahladu } from "@/components/faktero/BocnyNahlad";
import { filtrujObdobie, datumDodania, type DatumObdobia } from "@/lib/faktero/obdobie-filter";
import { DocumentListToolbar, HlavickaViac, type StlpecTriedenia } from "@/components/faktero/DocumentListToolbar";
import { useListFilters, zoznamSearch } from "@/hooks/useListFilters";
import { HromadnaAkciaDokladov } from "@/components/faktero/HromadnaAkciaDokladov";
import { potvrdHromadneMazanie } from "@/components/faktero/HromadnyVyber";
import { rozdelNaMazanie } from "@/lib/faktero/hromadny-vyber";
import { VyberVRiadku, moznostiKodov } from "@/components/faktero/VyberVRiadku";
import { StavDokladuOdznak, VyberStavuDokladu } from "@/components/faktero/StavDokladu";
import { useCiselnikyDokladov, filtreStavuAStitkov } from "@/hooks/useCiselnikyDokladov";
import {
  filterExportu,
  filterObdobia,
  filterPlatby,
  filterStavu,
  filterUhrady,
  filterZauctovania,
} from "@/lib/faktero/filtre-dokladov";
import { pouziFiltrePrijatych } from "@/lib/faktero/prijate-filtre-zoznamu";
import { dovodZamku, NAZOV_ZAMKU, platbaPreZoradenie } from "@/lib/faktero/doklady-hromadne";
import { zoradPodlaDokladu } from "@/lib/faktero/predkontacie";

import { stiahniZipPrijatych } from "@/lib/faktero/zip-prijatych-lista";
import { StavOdznak, type TonStavu } from "@/components/faktero/web/Stav";
import { StitokSchvaleniaEfaktury } from "@/components/faktero/OdpovedEfaktury";
import { blokovaneEfakturou, popisPreskocenychEfaktur } from "@/lib/faktero/efaktura/odpoved-efaktury";
import { stavPlatby, type StavPlatby } from "@/lib/faktero/stav-platby";
import { IkonaPlatby } from "@/components/faktero/IkonaPlatby";
import { PasNavrhovPlatieb } from "@/components/faktero/PasNavrhovPlatieb";
import { NahladDokladuOkno, TlacidloNahladu, useNahladOkna } from "@/components/faktero/NahladDokladuOkno";
import { SkontrolovaneHromadne } from "@/components/faktero/SkontrolovaneHromadne";
import { vybraneNaKontrolu } from "@/lib/faktero/hromadne-skontrolovane";
import { FsIkonaDodavatela } from "@/components/faktero/FsKontrolaDodavatela";
import { usePoExporte } from "@/hooks/usePoExporte";
import { PoExportePas, StitokPoExporte } from "@/components/faktero/PoExporte";
export const Route = createFileRoute("/_authenticated/prijate-faktury/")({
  head: ({ match }) => ({
    meta: [
      {
        title: preloz(
          match.context.jazyk,
          (match.search as any)?.type === FILTER_PRIJATYCH_DANOVYCH
            ? "Prijaté daňové doklady — Faktero"
            : "Prijaté faktúry — Faktero",
        ),
      },
    ],
  }),
  /*
    `type=danove` = Prijaté daňové doklady (daňové doklady k prijatej platbe
    od dodávateľov, `purchase_invoices.type = advance_payment`). Bez parametra
    len bežné prijaté faktúry a dobropisy.
  */
  validateSearch: (
    s: Record<string, unknown>,
  ): ReturnType<typeof zoznamSearch> & { type?: typeof FILTER_PRIJATYCH_DANOVYCH } => {
    const type = filterTypuPrijatych(s.type);
    return { ...zoznamSearch(s), ...(type ? { type } : {}) };
  },
  component: PurchaseInvoicesPage,
});

const STATUS_LABEL: Record<string, string> = {
  draft: "Koncept",
  received: "Prijaté",
  booked: "Zaúčtované",
  paid: "Zaplatené",
  cancelled: "Stornované",
};
/** Filter navyše — nie je to hodnota `status`, počíta sa z `purchase_invoice_payments`. */
const CIASTOCNE = "ciastocne";

/** Tón stavu prijatej faktúry (redizajn webu — texty ostávajú v STATUS_LABEL). */
const TON_PRIJATEJ: Record<string, TonStavu> = {
  draft: "neutralny",
  received: "informacia",
  booked: "priebeh",
  paid: "uspech",
  cancelled: "zruseny",
};

function StatusBadge({ status }: { status: string }) {
  const { t } = useT();
  return <StavOdznak ton={TON_PRIJATEJ[status] ?? "neutralny"}>{t(STATUS_LABEL[status] ?? status)}</StavOdznak>;
}

/**
 * Stav v zozname: zaúčtovaná/odovzdaná faktúra má hlavný štítok „Zaúčtované“
 * a zaplatenie len ako druhý, menší štítok (Jarmila 15. 12. 2026).
 */
function StavPrijatej({ r }: { r: any }) {
  const { t } = useT();
  return (
    <StavSoZauctovanim
      doklad={r}
      vedlajsi={
        r.status === "paid" ? (
          <StavOdznak ton="uspech" maly>
            {t("Zaplatené")}
          </StavOdznak>
        ) : null
      }
    >
      <StatusBadge status={r.status} />
    </StavSoZauctovanim>
  );
}

function fmtMoney(n: number, c = "EUR") {
  return formatovacMeny(c, "sk-SK")(n);
}

/** Prvý a posledný deň mesiaca `RRRR-MM` — uložené filtre z čias výberu mesiaca. */
function hraniceMesiaca(mesiac: string): { od: string; do: string } | null {
  const m = /^(\d{4})-(\d{2})$/.exec(mesiac);
  if (!m) return null;
  const y = Number(m[1]);
  const mm = Number(m[2]);
  const posledny = new Date(y, mm, 0).getDate();
  return { od: `${m[1]}-${m[2]}-01`, do: `${m[1]}-${m[2]}-${String(posledny).padStart(2, "0")}` };
}

/** Stĺpce zoznamu na výber. */
const STLPCE_PRIJATYCH: StlpecZoznamu[] = [
  { kluc: "cislo", nazov: "Číslo", povinny: true },
  { kluc: "dodavatel", nazov: "Dodávateľ", povinny: true },
  { kluc: "ico", nazov: "IČO dodávateľa", predvoleny: false },
  { kluc: "vs", nazov: "VS" },
  { kluc: "vystavena", nazov: "Vystavená" },
  { kluc: "duzp", nazov: "Dátum dodania (DUZP)" },
  { kluc: "datumDph", nazov: "Dátum daňovej povinnosti", predvoleny: false },
  { kluc: "splatnost", nazov: "Splatnosť" },
  { kluc: "zaklad", nazov: "Základ", predvoleny: false },
  { kluc: "dph", nazov: "DPH", predvoleny: false },
  { kluc: "suma", nazov: "Suma" },
  { kluc: "predkontacia", nazov: "Účtovná položka" },
  { kluc: "stavDokladu", nazov: "Stav dokladu" },
  { kluc: "zapisal", nazov: "Zapísal" },
  { kluc: "spracoval", nazov: "Spracoval" },
  { kluc: "ktoKedy", nazov: "Nahral / Zaúčtoval", predvoleny: false },
  { kluc: "stav", nazov: "Stav" },
];

/**
 * Stĺpce triediteľné hlavičkou (FAK-690). Zoznam je načítaný celý, radí sa
 * v prehliadači. Kľúč = stĺpec v databáze; `vs` a `datumDph` sú vypočítané
 * (VS z platobných údajov, dátum DPH podľa typu dokladu), ostávajú pod
 * svojím kľúčom z pôvodného triedenia. Sumy cez `cisloAleboNic` — `numeric`
 * chodí aj ako reťazec a prázdna suma má ísť na koniec, nie medzi nuly.
 */
const TRIEDENIE_PRIJATYCH: MapaTriedenia = {
  invoice_number: {},
  supplier_name: {},
  supplier_ico: {},
  vs: { hodnota: (r: any) => vsPrijatejNaZobrazenie(r) },
  issue_date: {},
  delivery_date: {},
  datumDph: { hodnota: (r: any) => (r.type === "proforma" ? null : datumDphDokladu(r, "prijata")) },
  due_date: {},
  amount_without_vat: { hodnota: (r: any) => cisloAleboNic(r.amount_without_vat) },
  vat_amount: { hodnota: (r: any) => cisloAleboNic(r.vat_amount) },
  amount_total: { hodnota: (r: any) => cisloAleboNic(r.amount_total) },
  pohoda_predkontacia: {},
  status: {},
};
/**
 * To isté pre výber „Zoradenie“ v toolbare (mobil s kartami nemá hlavičky).
 * `stlpec` = kľúč v nastavení zoznamu — ponúkajú sa len zobrazené stĺpce,
 * nech výber ponúka presne to, čo hlavička.
 */
const STLPCE_TRIEDENIA_PRIJATYCH: (StlpecTriedenia & { stlpec: string })[] = [
  { column: "invoice_number", label: "Číslo", stlpec: "cislo" },
  { column: "supplier_name", label: "Dodávateľ", stlpec: "dodavatel" },
  { column: "supplier_ico", label: "IČO", stlpec: "ico" },
  { column: "vs", label: "VS", stlpec: "vs" },
  { column: "issue_date", label: "Vystavená", stlpec: "vystavena" },
  { column: "delivery_date", label: "DUZP", stlpec: "duzp" },
  { column: "datumDph", label: "Dát. daň. povinnosti", stlpec: "datumDph" },
  { column: "due_date", label: "Splatnosť", stlpec: "splatnost" },
  { column: "amount_without_vat", label: "Základ", stlpec: "zaklad" },
  { column: "vat_amount", label: "DPH", stlpec: "dph" },
  { column: "amount_total", label: "Suma", stlpec: "suma" },
  { column: "pohoda_predkontacia", label: "Účtovná položka", stlpec: "predkontacia" },
  { column: "status", label: "Stav", stlpec: "stav" },
];

function PurchaseInvoicesPage() {
  const { t, jazyk } = useT();
  const { type: typFiltra } = Route.useSearch();
  /** Zoznam prijatých daňových dokladov k platbe — záloha je zaplatená, nič sa tu neplatí. */
  const danove = typFiltra === FILTER_PRIJATYCH_DANOVYCH;
  const menyFirmy = useFormatMenyFirmy();
  const navigate = useNavigate();
  // Naposledy otvorená faktúra — zvýraznený riadok po návrate z detailu.
  const posledny = usePoslednyOtvoreny("prijate-faktury");
  const klik = useKlikNaRiadok();
  // Práve exportované do Pohody ostávajú v zozname, kým ich používateľ neprejde.
  const poExp = usePoExporte("prijata");
  const [rowsNacitane, setRows] = useState<any[]>([]);
  // Filtre sú v adrese; hľadanie toolbaru je hľadanie podľa dodávateľa.
  // Predvolené zoradenie = poradie z dotazu (vystavenie zostupne) — šípka pri „Vystavená“.
  const lf = useListFilters({
    pageSizeKey: "prijate-faktury",
    defaultSort: { column: "issue_date", ascending: false },
  });
  /* Väzba na banku: ktorý pohyb faktúru uhradil a čo sa ešte ponúka spárovať. */
  type Uhrada = { datum: string; transactionId: string; suma: number; protistrana: string | null };
  const [uhrady, setUhrady] = useState<Record<string, Uhrada>>({});
  const [navrhy, setNavrhy] = useState<any[]>([]);
  const [parujem, setParujem] = useState<string | null>(null);
  /* Návrh k faktúre — pri viacerých pohyboch na jednu faktúru vyhráva istý. */
  const navrhPodlaFaktury = useMemo(() => {
    const m = new Map<string, any>();
    for (const z of navrhy) {
      if (!z.purchaseInvoiceId) continue;
      const doteraz = m.get(z.purchaseInvoiceId);
      if (!doteraz || (doteraz.istota !== "auto" && z.istota === "auto")) m.set(z.purchaseInvoiceId, z);
    }
    return m;
  }, [navrhy]);
  /* Stav platby v riadku: spárovaná / nájdená / nenájdená, alebo nič (hotovosť, koncept…). */
  const platbaRiadku = (r: any): StavPlatby | null =>
    stavPlatby({
      sparovana: !!uhrady[r.id],
      maNavrh: navrhPodlaFaktury.has(r.id),
      platiSaPrevodom: !r.payment_method || !ZAPLATENE_NA_MIESTE.has(r.payment_method),
      uhradena: r.status === "paid" || !!r.payment_date,
      aktivna: r.status !== "draft" && r.status !== "cancelled" && !r.deleted_at,
    });
  // Filter „Platba“ je v adrese ako ostatné; počíta sa v prehliadači z väzieb a návrhov.
  // „Skryť skontrolované“ ich z filtra Neexportované odstráni hneď, bez načítania.
  const rowsVsetky = useMemo(
    () => rowsNacitane.filter((r: any) => poExp.ostava(r, lf.filter("export"))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rowsNacitane, poExp.stav, lf.filter("export")],
  );
  const lfPlatba = lf.filter("platba") as
    | ""
    | StavPlatby;
  const rows = useMemo(
    () => (lfPlatba ? rowsVsetky.filter((r: any) => platbaRiadku(r) === lfPlatba) : rowsVsetky),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rowsVsetky, lfPlatba, uhrady, navrhPodlaFaktury],
  );
  // Súčet úhrad (aj čiastočných) po faktúrach — pre stav „Čiastočne uhradená“.
  const [uhradene, setUhradene] = useState<Record<string, number>>({});
  /** Zaplatené zálohové faktúry, ktoré faktúry v zozname zúčtovávajú (id → suma). */
  const [zaplateneZalohy, setZaplateneZalohy] = useState<Record<string, number>>({});
  // Tá istá faktúra v zozname dvakrát (prišla mailom znova) — označí sa pri čísle.
  const duplicity = useMemo(() => duplicityVZozname(rows), [rows]);
  const sch = useStavSchvalovania(
    getActiveCompanyId(),
    "prijata",
    rows.map((r: any) => r.id),
  );
  const [loading, setLoading] = useState(true);
  const status = lf.filter("stav");
  const supplier = lf.q;
  // Obdobie podľa dátumu prijatia, vystavenia, dodania alebo splatnosti — faktúra
  // vystavená 1. 10. s dodaním 30. 9. patrí do DPH za september.
  const podla = (lf.filter("podla") || "prijatie") as DatumObdobia;
  const { od: obdobieOd, do: obdobieDo } = lf.rozsah("obdobie");
  const exportovane = lf.filter("export") as "" | "ano" | "nie";
  const zauctFiltra = lf.filter("zauct");
  // Účtovníci firmy — pre voľbu „nezaúčtované účtovníkom“ (odznak v menu, nezauctovane-menu.ts).
  const uctovnici = useUctovniciFirmy(getActiveCompanyId());
  const uhradaFiltra = lf.filter("uhrada");
  const stavFiltra = lf.filter("stavDokladu");
  const stitokFiltra = lf.filter("stitok");
  const zobrazenie = useNastaveniaZoznamu("prijate-faktury", STLPCE_PRIJATYCH);
  const je = zobrazenie.je;
  // Číselník predkontácií raz (keď je stĺpec zapnutý), stavy, štítky a uzávierka vždy.
  const cis = useCiselnikyDokladov(getActiveCompanyId(), "prijata", je("predkontacia"));
  // „+ Pridať predkontáciu“ vo výbere v riadku — právo sa zistí raz za stránku, nie v každom riadku.
  const smiePridatPredkontaciu = useSmiePridatPredkontaciu();
  const pridatPredkontaciu = smiePridatPredkontaciu
    ? { agenda: cis.navrhy?.agendaPredkontacie }
    : undefined;
  const stavPodlaId = useMemo(() => new Map(cis.stavy.map((s) => [s.id, s])), [cis.stavy]);
  /* Prázdne stĺpce zaberali šírku a stĺpec Stav na konci tabuľky sa už
     nezmestil — „Stav dokladu“ len keď má firma stavy, „Spracoval“ len keď
     ho má aspoň jedna faktúra v zozname. */
  const stlpecStavDokladu = je("stavDokladu") && cis.stavy.length > 0;
  const stlpecSpracoval = je("spracoval") && rows.some((r: any) => spracovanieDokladu(r, "prijata"));
  /* Zoznam predkontácií pre výber v riadku — zoradenie celého číselníka pre
     každý z päťsto riadkov pri každom prekreslení bolo zbytočné, líši sa len
     podľa spôsobu platby. */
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
  const pocetStlpcov = zobrazenie.viditelne.length + 2; // výber + ikonka platby
  /* Triedenie hlavičkou je v adrese (`?sort=`), zdieľa ho aj výber „Zoradenie“
     v toolbare (mobil s kartami hlavičky nemá). Zoznam je načítaný celý, radí
     sa teda celý výber pred krájaním na strany. Dátum DPH závisí od typu. */
  const zoradene = useTriedenieZoznamu(rows, lf, TRIEDENIE_PRIJATYCH);
  // Šípky ‹ › v detaile idú po tomto poradí (filtre, zoradenie, všetky strany).
  usePoradieZoznamu("prijate", zoradene);
  // Stránkovanie po 15/50/200/Všetky — súčty, výber a export pracujú so všetkými riadkami.
  const postupne = useStrankovanie(zoradene, lf, {
    reset: [status, obdobieOd, obdobieDo, supplier, podla, exportovane, zauctFiltra, uhradaFiltra, stavFiltra, stitokFiltra, lfPlatba],
    potrebneId: posledny.id,
  });
  const [selected, setSelected] = useState<Set<string>>(new Set());
  // Hlasové ovládanie: faktúry na tejto strane a označené.
  useKontextHlasu({
    stranka: "prijate-faktury",
    doklady: postupne.viditelne.map((r: any) => ({ typ: "prijata" as const, id: r.id, cislo: r.invoice_number ?? null, partner: r.supplier_name ?? null, suma: r.amount_total != null ? Number(r.amount_total) : null, mena: r.currency ?? null })),
    oznacene: [...selected],
  });
  // Náhľad vedľa zoznamu — pri účtovaní netreba otvárať každú faktúru zvlášť.
  const bocny = useBocnyNahlad("prijate-faktury");
  useSipkyNahladu(
    bocny.zapnuty,
    zoradene.map((r: any) => r.id),
    bocny.vybrany,
    bocny.setVybrany,
  );
  // Náhľad v okne so šípkami (C1-3) — rovnaký súbor ako náhľad vedľa zoznamu.
  const okno = useNahladOkna();
  const nacitajSubor = async (id: string) => {
    const r: any = rows.find((x: any) => x.id === id);
    if (!r?.file_path) return null;
    const { data } = await supabase.storage.from("purchase-invoices").createSignedUrl(r.file_path, 600);
    if (!data?.signedUrl) return null;
    return { url: data.signedUrl, obrazok: /\.(jpe?g|png|webp|gif|heic)$/i.test(r.file_path) };
  };
  // Súčty do pätičky zoznamu — vybrané a tie, čo čakajú na odovzdanie.
  const vybrane = zoradene.filter((r: any) => selected.has(r.id));
  // Označené, ktoré čakajú na kontrolu (štítok „Na kontrolu“) — hromadné Skontrolované.
  const vybraneNaKontroluIds = vybraneNaKontrolu(zoradene, selected);
  const naExport = zoradene.filter(
    (r: any) => !r.exported_at && r.status !== "cancelled" && r.status !== "draft",
  );
  // Lišta výberu: súčty po menách, zálohová mimo súčtu, dobropis záporne.
  const vybraneSuhrn = vybrane.map((r: any) =>
    polozkaPrijatej(r, { zapocitatelna: zapocitatelna(r), zaplateneNaMieste: ZAPLATENE_NA_MIESTE }),
  );
  const naUhraduPocet = vybraneSuhrn.filter((p) => p.naUhradu).length;
  const [zipBusy, setZipBusy] = useState(false);
  const [hromadneBusy, setHromadneBusy] = useState(false);
  const [prikaz, setPrikaz] = useState(false);
  const [navrhyAi, setNavrhyAi] = useState(false);
  /** Meno k `created_by`; profily číta server, RLS pustí každého len k sebe. */
  const [mena, setMena] = useState<Record<string, string>>({});
  const nacitajMena = useServerFn(menaClenovFirmy);

  const navrhyFn = useServerFn(navrhniParovaniePrijatych);
  const sparujFn = useServerFn(potvrdParovaniePrijatej);
  const rozparujFn = useServerFn(zrusParovaniePrijatej);
  const uhradyFn = useServerFn(uhradyPrijatych);

  async function nacitajNavrhy() {
    const cid = getActiveCompanyId();
    if (!cid) return;
    try {
      const r: any = await navrhyFn({ data: { company_id: cid } });
      setNavrhy(r?.zhody ?? []);
    } catch {
      // Návrhy sú pomoc navyše — keď sa nenačítajú, zoznam funguje ďalej.
      setNavrhy([]);
    }
  }

  async function sparuj(z: any) {
    setParujem(z.transactionId);
    try {
      await sparujFn({
        data: { transaction_id: z.transactionId, purchase_invoice_id: z.purchaseInvoiceId },
      });
      toast.success(t("Spárované, faktúra je zaplatená."));
      setNavrhy((n) => n.filter((i) => i.transactionId !== z.transactionId));
      await load();
    } catch (e: any) {
      toast.error(e?.message ?? t("Spárovať sa to nepodarilo."));
    } finally {
      setParujem(null);
    }
  }

  /* Isté návrhy k faktúram v zozname jeden po druhom — aj tu potvrdzuje človek, len jedným klikom. */
  const navrhyVZozname = navrhy.filter((z) =>
    rowsVsetky.some((r: any) => r.id === z.purchaseInvoiceId && platbaRiadku(r) === "navrh"),
  );
  const isteVZozname = navrhyVZozname.filter((z) => z.istota === "auto");
  async function sparujVsetkyIste() {
    const zoznam = [...isteVZozname];
    let ok = 0;
    const chyby: string[] = [];
    for (const z of zoznam) {
      setParujem(z.transactionId);
      try {
        await sparujFn({
          data: { transaction_id: z.transactionId, purchase_invoice_id: z.purchaseInvoiceId },
        });
        ok++;
      } catch (e: any) {
        chyby.push(`${z.faktura?.invoice_number ?? ""}: ${e?.message ?? ""}`);
      }
    }
    setParujem(null);
    if (ok) toast.success(t("Spárované: {n} z {m}.", { n: ok, m: zoznam.length }));
    if (chyby.length) toast.error(t("Niektoré sa spárovať nepodarilo."), { description: chyby.join("\n") });
    await load();
    await nacitajNavrhy();
  }

  // Potvrdenie (potvrd) robí IkonaPlatby pred zavolaním.
  async function rozparuj(transactionId: string) {
    try {
      await rozparujFn({ data: { transaction_id: transactionId } });
      toast.success(t("Väzba zrušená."));
      await load();
      await nacitajNavrhy();
    } catch (e: any) {
      toast.error(e?.message ?? t("Zrušiť sa to nepodarilo."));
    }
  }

  /** Ikonka banky s bodkou pri čísle faktúry — v tabuľke aj na karte. */
  function ikonaPlatby(r: any) {
    const stav = platbaRiadku(r);
    if (!stav) return null;
    const u = uhrady[r.id];
    const z = navrhPodlaFaktury.get(r.id);
    const pohyb =
      stav === "sparovana" && u
        ? {
            datum: u.datum,
            suma: u.suma,
            mena: r.currency ?? "EUR",
            protistrana: u.protistrana,
            odkaz: "/bankove-ucty/transakcie",
          }
        : stav === "navrh" && z?.pohyb
          ? {
              datum: z.pohyb.booking_date,
              suma: z.pohyb.amount,
              mena: z.pohyb.currency ?? r.currency ?? "EUR",
              vs: z.pohyb.variable_symbol,
              protistrana: z.pohyb.counterparty,
              odkaz: "/bankove-ucty/transakcie",
            }
          : null;
    return (
      <IkonaPlatby
        stav={stav}
        pohyb={pohyb}
        dovody={stav === "navrh" ? (z?.dovody ?? []).map((x: string) => t(x)) : undefined}
        ista={z?.istota === "auto"}
        zaneprazdnene={!!z && parujem === z.transactionId}
        onSparuj={z ? () => sparuj(z) : undefined}
        onNie={
          z
            ? () => setNavrhy((n) => n.filter((i) => i.transactionId !== z.transactionId))
            : undefined
        }
        onZrus={u ? () => rozparuj(u.transactionId) : undefined}
        odkazRucne="/bankove-ucty/transakcie"
      />
    );
  }

  function toggle(id: string) {
    // Práve exportovanú znova vybrať nejde — v Pohode by bola dvakrát.
    const r = rows.find((x: any) => x.id === id);
    if (r && poExp.zamknuty(r)) return;
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }
  function toggleAll() {
    const moznost = rows.filter((r: any) => !poExp.zamknuty(r));
    if (selected.size && selected.size >= moznost.length) setSelected(new Set());
    else setSelected(new Set(moznost.map((r) => r.id)));
  }

  async function runBulkZip() {
    const items = rows.filter((r) => selected.has(r.id));
    if (!items.length || zipBusy) return;
    setZipBusy(true);
    try {
      const { ok, fail } = await stiahniZipPrijatych(items, t, "prijate-faktury");
      if (fail === 0) toast.success(t("ZIP stiahnutý — faktúr: {n}", { n: ok }));
      else
        toast.warning(t("ZIP: {ok} v poriadku, {chyba} bez prílohy alebo chyba", { ok, chyba: fail }));
      setSelected(new Set());
    } finally {
      setZipBusy(false);
    }
  }

  /* Hromadné zaúčtovanie — ako v Doklado: vybrať faktúry, dať predkontáciu. */
  const [zauctovanie, setZauctovanie] = useState(false);
  const [kodyNavrhy, setKodyNavrhy] = useState<Navrhy | null>(null);
  const [kody, setKody] = useState<{ predkontacia: string; clenenie: string; kategoria: string; kv?: string }>({
    predkontacia: "",
    clenenie: "",
    kategoria: "",
    kv: "",
  });
  const nacitajKody = useServerFn(navrhyKodovFn);
  const zauctuj = useServerFn(zauctujPrijateFn);
  useZatvorNaEscape(zauctovanie ? () => setZauctovanie(false) : null);
  /*
    Kontrola členenia DPH pred zaúčtovaním: koľkým faktúram sa doplní z
    pravidla či návyku a ktoré by ostali bez neho (platiteľ ich nezaúčtuje).
  */
  const [kontrolaCl, setKontrolaCl] = useState<{ bez: string[]; doplnene: number; predkontacia: number } | null>(
    null,
  );
  useEffect(() => {
    setKontrolaCl(null);
    const cid = getActiveCompanyId();
    if (!zauctovanie || !cid || !selected.size || !idsBezBlokuEf().length) return;
    let zrusene = false;
    const casovac = setTimeout(() => {
      zauctuj({
        data: {
          company_id: cid,
          ids: idsBezBlokuEf(),
          predkontacia: kody.predkontacia || undefined,
          clenenie: kody.clenenie || undefined,
          kategoria: kody.kategoria || undefined,
          kontrolaClenenia: true,
        },
      })
        .then((r) => {
          if (!zrusene)
            setKontrolaCl({
              bez: r.bezClenenia ?? [],
              doplnene: r.doplneneClenenie ?? 0,
              predkontacia: r.doplnenaPredkontacia ?? 0,
            });
        })
        .catch(() => {});
    }, 300);
    return () => {
      zrusene = true;
      clearTimeout(casovac);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zauctovanie, kody.clenenie, kody.kategoria, kody.predkontacia, selected]);

  // Predkontácie do stĺpca v riadku sa načítajú, keď je stĺpec zapnutý.
  const stlpecPredkontacie = zobrazenie.viditelne.includes("predkontacia");
  useEffect(() => {
    // Načíta ich useCiselnikyDokladov (raz za firmu) — okno Zaúčtovať ich použije tiež.
    if (stlpecPredkontacie && cis.navrhy && !kodyNavrhy) setKodyNavrhy(cis.navrhy as Navrhy);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stlpecPredkontacie, cis.navrhy]);
  async function zmenPredkontaciuRiadku(id: string, kodPk: string) {
    const cid = getActiveCompanyId();
    if (!cid) return;
    try {
      await zauctuj({ data: { company_id: cid, ids: [id], predkontacia: kodPk || null, lenUlozit: true } as any });
      setRows((rs) => rs.map((x) => (x.id === id ? { ...x, pohoda_predkontacia: kodPk || null } : x)));
    } catch (e: any) {
      toast.error(e?.message ?? t("Predkontáciu sa nepodarilo uložiť"));
    }
  }

  async function otvorZauctovanie() {
    const cid = getActiveCompanyId();
    if (!cid) return;
    setKody({ predkontacia: "", clenenie: "", kategoria: "", kv: "" });
    setZauctovanie(true);
    if (!kodyNavrhy)
      nacitajKody({ data: { company_id: cid } })
        .then(setKodyNavrhy)
        .catch(() => {});
  }

  const exportujXml = useServerFn(exportPrijatychPohodaFn);
  const program = useExportDoProgramu();
  const [volbyExportu, setVolbyExportu] = useState(false);
  /*
    Vrátenie z Pohody (ako pri prijatých zálohových): odovzdaná faktúra je
    zamknutá; po vrátení sa dá opraviť a poslať znova. V Pohode ostane, kým
    ju tam niekto nezmaže — preto to okno povie pred kliknutím.
  */
  const vratZPohody = useServerFn(vratZPohodyFn);
  const vybraneOdovzdane = rows.filter((r: any) => selected.has(r.id) && r.exported_at);
  /*
    eFaktúra čaká na schválenie alebo je odmietnutá dodávateľovi — hromadné
    zaúčtovanie a export ju vynechajú (server ju odmietne aj tak). Keď sú
    vybrané len také, tlačidlo Zaúčtovať je zakázané.
  */
  const efBlok = blokovaneEfakturou(rows.filter((r: any) => selected.has(r.id)) as any[]);
  const blokovaneEfIds = new Set(efBlok.blokovane.map((r: any) => r.id as string));
  const idsBezBlokuEf = () => [...selected].filter((id) => !blokovaneEfIds.has(id));
  const popisBlokuEf = popisPreskocenychEfaktur(efBlok);
  const textBlokuEf = popisBlokuEf ? t(popisBlokuEf.kluc, { n: popisBlokuEf.n }) : null;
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
    try {
      const r = await vratZPohody({
        data: { company_id: cid, druh: "prijata", ids: vybraneOdovzdane.map((x: any) => x.id) },
      });
      toast.success(t("Vrátené z Pohody: {n}", { n: r.vratenych }));
      setSelected(new Set());
      await load();
    } catch (e: any) {
      toast.error(e?.message ?? t("Nepodarilo sa"));
    }
  }
  async function hromadneXml() {
    const cid = getActiveCompanyId();
    if (!cid || !selected.size) return;
    if (!idsBezBlokuEf().length && textBlokuEf) {
      toast.error(textBlokuEf);
      return;
    }
    if (program.inyProgram) {
      if (textBlokuEf) toast.info(textBlokuEf);
      const odoslane = idsBezBlokuEf();
      const predtym = new Map(rows.filter((r: any) => selected.has(r.id)).map((r: any) => [r.id as string, r.exported_at ?? null]));
      if (await program.spusti("prijata", odoslane)) {
        await poExp.zaznamenaj(odoslane, predtym);
        setSelected(new Set());
        await load();
      }
      return;
    }
    setVolbyExportu(true);
  }
  async function exportujSVolbami(v: VolbyExportu) {
    const cid = getActiveCompanyId();
    if (!cid || !selected.size) return;
    setHromadneBusy(true);
    // Stav odovzdania pred exportom — po ňom sa zistí, čo sa naozaj označilo.
    const odoslane = idsBezBlokuEf();
    const predtym = new Map(rows.filter((r: any) => selected.has(r.id)).map((r: any) => [r.id as string, r.exported_at ?? null]));
    try {
      const r = await exportSPotvrdenim(
        (potvrdene) =>
          exportujXml({
            data: {
              company_id: cid,
              ids: odoslane,
              oznacit: v.oznacit,
              datum_zauctovania: v.datumZauctovania,
              aj_odovzdane: v.ajOdovzdane,
              radenie: v.radenie,
              potvrdene_varovania: potvrdene,
            },
          }),
        t,
      );
      if (!r) return;
      for (const f of r.subory) {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(new Blob([f.xml], { type: "text/xml;charset=utf-8" }));
        a.download = f.fileName;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      }
      toastNeodovzdane(t, r.preskocene);
      // Pohoda dostala odpočet k dátumu zaúčtovania, Faktero obdobie DPH presunúť nesmelo (zámok obdobia).
      if (r.nepresunute?.length)
        toast.warning(
          t("Vo Fakteri sa obdobie DPH nepresunulo (Pohoda ho má k dátumu zaúčtovania): {zoznam}", {
            zoznam: r.nepresunute.join(" · "),
          }),
          { duration: 15000 },
        );
      if (!r.preskocene.length)
        toast.success(
          t("XML pre Pohodu: {n} faktúr", { n: r.pocet }) +
            (r.subory.length > 1
              ? " " + t("v {n} súboroch podľa roka", { n: r.subory.length })
              : "") +
            (v.oznacit ? t(", označené ako odovzdané") : ""),
        );
      if (v.oznacit) await poExp.zaznamenaj(odoslane, predtym);
      setSelected(new Set());
      await load();
    } catch (e: any) {
      toast.error(e?.message ?? t("Nepodarilo sa"));
    } finally {
      setHromadneBusy(false);
    }
  }

  async function hromadneZauctovat() {
    const cid = getActiveCompanyId();
    if (!cid) return;
    setHromadneBusy(true);
    try {
      const r = await zauctuj({
        data: {
          company_id: cid,
          ids: idsBezBlokuEf(),
          predkontacia: kody.predkontacia || undefined,
          clenenie: kody.clenenie || undefined,
          kv: kody.kv || undefined,
          kategoria: kody.kategoria || undefined,
        },
      });
      if (r.zauctovanych) {
        const n = r.zauctovanych;
        toast.success(
          n === 1
            ? t("Zaúčtovaná 1 faktúra")
            : n < 5
              ? t("Zaúčtované {n} faktúry", { n })
              : t("Zaúčtovaných {n} faktúr", { n }),
        );
      }
      // Duplicity zvlášť — koľko a ktoré (duplicita-zauctovania.ts).
      const dup = r.duplicity ?? [];
      if (dup.length)
        toast.warning(
          t("Preskočené duplicity ({n}): {zoznam}", { n: dup.length, zoznam: dup.map((d) => d.cislo).join(", ") }),
          { description: t("Rovnaký doklad je v evidencii viackrát — zaúčtovať sa dá až po zmazaní jedného z nich.") },
        );
      const ine = r.preskocene.filter((x) => !dup.some((d) => x.startsWith(`${d.cislo}: `)));
      if (ine.length) toast.error(t("Vynechané: {zoznam}", { zoznam: ine.join(" · ") }));
      setZauctovanie(false);
      setSelected(new Set());
      await load();
    } catch (e: any) {
      toast.error(e?.message ?? t("Nepodarilo sa"));
    } finally {
      setHromadneBusy(false);
    }
  }

  /** Označí vybrané za prijaté. Stornované a už prijaté sa nechávajú tak. */
  async function hromadnePrijat() {
    const cid = getActiveCompanyId();
    if (!cid) return;
    const ciel = rows.filter(
      (r) => selected.has(r.id) && r.status !== "cancelled" && r.status !== "received",
    );
    if (!ciel.length) {
      toast.info(t("Vybrané faktúry už prijaté sú (alebo sú stornované)."));
      return;
    }
    setHromadneBusy(true);
    try {
      const { error } = await supabase
        .from("purchase_invoices")
        .update({ status: "received" })
        .eq("company_id", cid)
        .in(
          "id",
          ciel.map((r) => r.id),
        );
      if (error) throw new Error(error.message);
      toast.success(
        ciel.length === 1 ? t("Faktúra prijatá") : t("Prijaté faktúry: {n}", { n: ciel.length }),
      );
      setSelected(new Set());
      await load();
    } catch (e: any) {
      toast.error(e?.message ?? t("Nepodarilo sa"));
    } finally {
      setHromadneBusy(false);
    }
  }

  /**
   * Mäkké mazanie — doklad ostáva v databáze kvôli exportom a auditu.
   * Odovzdané do Pohody a zamknuté sa preskočia (databáza by zhodila celú dávku).
   */
  async function hromadneVymazat() {
    const cid = getActiveCompanyId();
    if (!cid) return;
    const m = rozdelNaMazanie(rows.filter((r) => selected.has(r.id)), cis.zamknuteDo);
    const otazka =
      m.ids.length === 1
        ? t("Vymazať faktúru? Doklad sa presunie do koša.")
        : t("Vymazať {n} faktúr? Doklady sa presunú do koša.", { n: m.ids.length });
    if (!(await potvrdHromadneMazanie(t, m, otazka))) return;
    const ids = m.ids;
    setHromadneBusy(true);
    try {
      const kedy = new Date().toISOString();
      // Po dávkach — stovky id v jednom `.in()` pretiahnu URL (400).
      await poDavkach(ids, async (davka) => {
        const { error } = await supabase
          .from("purchase_invoices")
          .update({ deleted_at: kedy })
          .eq("company_id", cid)
          .in("id", davka);
        if (error) throw new Error(error.message);
      });
      toast.success(
        ids.length === 1 ? t("Faktúra vymazaná") : t("Vymazané faktúry: {n}", { n: ids.length }),
      );
      setSelected(new Set());
      await load();
    } catch (e: any) {
      toast.error(e?.message ?? t("Nepodarilo sa"));
    } finally {
      setHromadneBusy(false);
    }
  }

  /* Poradie dotazov — pomalšia staršia odpoveď (iný filter) nesmie prepísať novšiu. */
  const poslednyDotaz = useRef(0);
  async function load() {
    const cid = getActiveCompanyId();
    if (!cid) {
      setLoading(false);
      return;
    }
    const cislo = ++poslednyDotaz.current;
    setLoading(true);
    /*
      Celý zoznam po stránkach — strop 500 skrýval staršie faktúry aj zo súčtov
      (PALIERA ich má cez 1 100). Kreslí sa po dávkach (usePostupneZobrazenie).
    */
    /*
      Len stĺpce, ktoré zoznam číta (bez položiek `items`, PALIERA: 3,9 MB →
      2,8 MB) a stránky po prvej naraz. Položky si Excel dotiahne sám.
    */
    const dotaz = (od: number, po: number, spocitaj = false) => {
      let q = supabase
        .from("purchase_invoices")
        .select(SELECT_PRIJATYCH, spocitaj ? { count: "exact" } : undefined)
        .eq("company_id", cid)
        // Prijaté zálohy majú vlastný zoznam — tu by len nafukovali sumy.
        // Daňové doklady k platbe tiež (Prijaté daňové doklady, `type=danove`).
        .eq("type", typZoznamuPrijatych(typFiltra))
        .is("deleted_at", null)
        .order("issue_date", { ascending: false })
        .order("id")
        .range(od, po);
      if (status === CIASTOCNE) q = q.not("status", "in", "(paid,cancelled,draft)");
      else if (status) q = q.eq("status", status);
      if (obdobieOd || obdobieDo) q = filtrujObdobie(q, podla, obdobieOd || null, obdobieDo || null);
      if (exportovane === "ano") q = q.not("exported_at", "is", null);
      if (exportovane === "nie") {
        // Aj práve exportované — ostávajú, kým ich používateľ neprejde (po-exporte.ts).
        const sPoExporte = poExp.orNeexportovanych();
        q = (sPoExporte ? q.or(sPoExporte) : q.is("exported_at", null)).neq("status", "cancelled");
      }
      // Číslo/VS, dodávateľ, IČO/DIČ/IČ DPH, IBAN aj suma (Patrik 22. 11.) — samostatné
      // `.or()`, PostgREST ho s ostatnými podmienkami (aj iným `.or()`) spojí cez AND.
      const orQ = orHladania("prijate", supplier);
      if (orQ) q = q.or(orQ);
      if (stavFiltra === "_bez") q = q.is("stav_id", null);
      else if (stavFiltra) q = q.eq("stav_id", stavFiltra);
      if (stitokFiltra) q = q.contains("stitky", [stitokFiltra]);
      q = pouziFiltrePrijatych(q, { zauct: zauctFiltra, uhrada: uhradaFiltra, uctovnici });
      return q;
    };
    let nacitane: any[] | null = null;
    let error: { message: string } | null = null;
    try {
      nacitane = await vsetkyRiadkySubezne<any>(dotaz);
    } catch (e: any) {
      error = { message: e?.message ?? String(e) };
    }
    if (cislo !== poslednyDotaz.current) return;
    if (error) toast.error(error.message);
    // Zoznam sa ukáže hneď; úhrady po častiach (odznak „čiastočne uhradená“)
    // sa doplnia potom. Len filter „čiastočne uhradené“ na ne musí počkať.
    if (status !== CIASTOCNE) {
      setRows(nacitane ?? []);
      setLoading(false);
    }
    // Úhrady len pre neuhradené faktúry — zaplatené ani storno čiastočné byť nemôžu.
    const naUhrady = (nacitane ?? [])
      .filter((r: any) => !["paid", "cancelled", "draft"].includes(r.status))
      .map((r: any) => r.id);
    let sumy: Record<string, number> = {};
    try {
      if (naUhrady.length)
        sumy = sumyUhradPodlaFaktury(
          await riadkyPreIds<any>(naUhrady, (kus, od, po) =>
            supabase
              .from("purchase_invoice_payments")
              .select("id, purchase_invoice_id, amount")
              .eq("company_id", cid)
              .in("purchase_invoice_id", kus)
              .order("id")
              .range(od, po),
          ),
        );
    } catch {
      sumy = {};
    }
    // Zaplatené zálohové faktúry z väzby — „Nezaplatené“ ich odpočíta ako detail.
    const zalohoveIds = [
      ...new Set(
        (nacitane ?? [])
          .filter((r: any) => naUhrady.includes(r.id) && r.advance_invoice_id)
          .map((r: any) => String(r.advance_invoice_id)),
      ),
    ];
    let zalohy: Record<string, number> = {};
    try {
      if (zalohoveIds.length)
        for (const z of await riadkyPreIds<any>(zalohoveIds, (kus, od, po) =>
          supabase
            .from("purchase_invoices")
            .select("id, amount_total")
            .eq("company_id", cid)
            .eq("status", "paid")
            .in("id", kus)
            .order("id")
            .range(od, po),
        ))
          zalohy[String(z.id)] = Number(z.amount_total ?? 0);
    } catch {
      zalohy = {};
    }
    if (cislo !== poslednyDotaz.current) return;
    setZaplateneZalohy(zalohy);
    const data =
      status === CIASTOCNE
        ? (nacitane ?? []).filter((r: any) => jeCiastocneUhradena(r, sumy[r.id]))
        : nacitane;
    setUhradene(sumy);
    setRows(data ?? []);
    setLoading(false);

    // Väzba na banku po 300 (strop serverovej funkcie), dávky súčasne.
    const ids = (data ?? []).map((r: any) => r.id);
    if (ids.length) {
      try {
        const kusy: string[][] = [];
        for (let i = 0; i < ids.length; i += 300) kusy.push(ids.slice(i, i + 300));
        const vysledky: any[] = await Promise.all(
          kusy.map((kus) => uhradyFn({ data: { company_id: cid, ids: kus } })),
        );
        if (cislo !== poslednyDotaz.current) return;
        setUhrady(Object.assign({}, ...vysledky.map((u) => u?.uhrady ?? {})));
      } catch {
        setUhrady({});
      }
    } else {
      setUhrady({});
    }
  }
  useEffect(() => {
    load();
    // `poExp.nacitane` — po obnovení stránky sa práve exportované dotiahnu do filtra Neexportované.
  }, [status, obdobieOd, obdobieDo, supplier, podla, exportovane, zauctFiltra, zauctFiltra === "uctovnik" ? (uctovnici ?? []).join(",") : "", uhradaFiltra, stavFiltra, stitokFiltra, typFiltra, poExp.nacitane && exportovane === "nie" ? poExp.podpis : ""]);

  useEffect(() => {
    const cid = getActiveCompanyId();
    if (!cid) return;
    nacitajMena({ data: { company_id: cid } })
      .then((m) => setMena(m as Record<string, string>))
      .catch(() => setMena({}));
    nacitajNavrhy();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const totals = useMemo(() => {
    // Po menách a bez konceptov, storien a záloh — rovnako ako pätička (D-17).
    const total = celkomPrijatychPoMenach(rows, zapocitatelna, menyFirmy.domaca);
    const today = dnesBratislava();
    // Koncept a storno nie sú dlh; čiastočná úhrada a zaplatená záloha sa odpočítajú (D-18 po menách).
    const { poMenach, poSplatnosti } = nezaplateneZoznamu(
      rows,
      uhradene,
      zaplateneZalohy,
      today,
      menyFirmy.domaca,
    );
    return { total, unpaid: poMenach, overdueCount: poSplatnosti, count: rows.length };
  }, [rows, uhradene, zaplateneZalohy, menyFirmy.domaca]);

  /** Excel s práve vyfiltrovanými a zoradenými faktúrami (aj s položkami). */
  async function stiahniExcelPrijatych() {
                    // Zoznam položky nenesie (zbytočne by vážil megabajty) — dotiahnu sa teraz.
                    let r: any[];
                    try {
                      r = await sPolozkami("purchase_invoices", zoradene as any[]);
                    } catch (e: any) {
                      toast.error(e?.message ?? t("Nepodarilo sa"));
                      return;
                    }
                    void stiahniExcel(await sFirmouAktivnej(`prijate-faktury-${new Date().toISOString().slice(0, 10)}.xlsx`), [
                      {
                        nazov: t("Prijaté faktúry"),
                        data: tabulka(r, [
                          { nazov: t("Číslo"), hodnota: (x: any) => x.invoice_number },
                          { nazov: t("Dodávateľ"), hodnota: (x: any) => x.supplier_name },
                          { nazov: t("IČO"), hodnota: (x: any) => x.supplier_ico },
                          { nazov: t("IČ DPH"), hodnota: (x: any) => x.supplier_ic_dph },
                          { nazov: t("VS"), hodnota: (x: any) => vsPrijatej(x) },
                          { nazov: t("Vystavená"), hodnota: (x: any) => x.issue_date },
                          { nazov: t("DUZP"), hodnota: (x: any) => x.delivery_date },
                          { nazov: t("Splatnosť"), hodnota: (x: any) => x.due_date },
                          { nazov: t("Základ"), hodnota: (x: any) => Number(x.amount_without_vat ?? 0) },
                          { nazov: t("DPH"), hodnota: (x: any) => Number(x.vat_amount ?? 0) },
                          { nazov: t("Spolu"), hodnota: (x: any) => Number(x.amount_total ?? 0) },
                          // Rozpis DPH po sadzbách (Základ 19 %, DPH 19 %, …, Základ v prenesení).
                          ...stlpceRozpisuDph(r, (x: any) => rozpisPrijatej(x), t),
                          { nazov: t("Mena"), hodnota: (x: any) => x.currency },
                          { nazov: t("Stav"), hodnota: (x: any) => t(STATUS_LABEL[x.status] ?? x.status) },
                          { nazov: t("Predkontácia"), hodnota: (x: any) => x.pohoda_predkontacia },
                          { nazov: t("Členenie DPH"), hodnota: (x: any) => x.pohoda_clenenie_dph },
                          { nazov: t("KV DPH"), hodnota: (x: any) => x.kv_clenenie },
                          { nazov: t("Režim DPH"), hodnota: (x: any) => x.dph_rezim },
                          { nazov: t("Odovzdaná"), hodnota: (x: any) => (x.exported_at ? t("áno") : "") },
                        ]),
                      },
                      {
                        nazov: t("Položky"),
                        data: tabulka(
                          r.flatMap((x: any) =>
                            (Array.isArray(x.items) ? x.items : []).map((p: any) => ({
                              doklad: x.invoice_number,
                              dodavatel: x.supplier_name,
                              p,
                            })),
                          ),
                          [
                          { nazov: t("Doklad"), hodnota: (x: any) => x.doklad },
                          { nazov: t("Dodávateľ"), hodnota: (x: any) => x.dodavatel },
                          { nazov: t("Položka"), hodnota: (x: any) => x.p?.name },
                          { nazov: t("Množstvo"), hodnota: (x: any) => Number(x.p?.quantity ?? 0) },
                          { nazov: t("MJ"), hodnota: (x: any) => x.p?.unit },
                          { nazov: t("Jedn. cena"), hodnota: (x: any) => (x.p?.unit_price == null ? null : Number(x.p.unit_price)) },
                          { nazov: t("Sadzba DPH"), hodnota: (x: any) => (x.p?.vat_rate == null ? null : Number(x.p.vat_rate)) },
                          { nazov: t("Spolu"), hodnota: (x: any) => (x.p?.total == null ? null : Number(x.p.total)) },
                        ],
                        ),
                      },
                    ]);
  }

  // Súčtový riadok pod zoznamom — rovnaký pod tabuľkou aj pod kartami na telefóne.
  const paticka =
    rows.length > 0 ? (
      /* Vybrané ukazuje lišta pod zoznamom (SuctovaListaVyberu); tu je celý
         vyfiltrovaný zoznam so základom a DPH, rovnako ako vo vystavených. */
      <SuctovaPatickaZoznamu
        nadpis={t("Spolu:")}
        suhrn={suhrnZPoloziek(
          zoradene.map((r: any) =>
            polozkaPrijatej(r, { zapocitatelna: zapocitatelna(r), zaplateneNaMieste: ZAPLATENE_NA_MIESTE }),
          ),
        )}
        doplnok={
          <span title={t("Zaúčtované a ešte neodovzdané do účtovníctva")}>
            {t("Na export:")} <strong className="text-foreground">{naExport.length}</strong>
            {naExport.length
              ? ` · ${menyFirmy.formatSucty(
                  menyFirmy.sucty(naExport, (r: any) => Number(r.amount_total ?? 0), (r: any) => r.currency),
                )}`
              : ""}
          </span>
        }
      />
    ) : null;

  return (
    <>
      <NahladDokladuOkno
        okno={okno}
        idcka={zoradene.filter((r: any) => r.file_path).map((r: any) => r.id)}
        nacitaj={nacitajSubor}
        nazov={(id) => rows.find((r: any) => r.id === id)?.invoice_number}
        poznamka={(id) => rows.find((r: any) => r.id === id)?.supplier_name}
        onOtvorit={(id) => navigate({ to: "/prijate-faktury/$id", params: { id } })}
      />
      {volbyExportu ? (
        <VolbyExportuOkno
          pocet={selected.size}
          nazov={t("Prijaté faktúry do Pohody (XML)")}
          popisDatumuZauctovania={t(
            "Pre doklady z už uzavretého obdobia. Dátum zaúčtovania pôjde do dátumu zápisu, odpočtu aj účtovného prípadu (odpočet nie skôr ako dodanie a prijatie); dátum dodania a splatnosti ostanú z dokladu. Pri označení ako odovzdané sa doklad vo Fakteri presunie do toho istého obdobia DPH. Samozdanenie ostáva v období dodania.",
          )}
          onClose={() => setVolbyExportu(false)}
          onExport={exportujSVolbami}
        />
      ) : null}
      <PageHeader
        title={danove ? t("Prijaté daňové doklady") : t("Prijaté faktúry")}
        description={
          danove
            ? t("Daňové doklady k poskytnutej platbe od dodávateľov — k zaplatenej zálohe; DPH z nich sa odpočíta. Neplatia sa.")
            : t("Evidencia nákupných faktúr od dodávateľov.")
        }
        action={
          danove ? (
            <div className="flex flex-wrap gap-2">
              <NahratDoklad label={t("Nahrať doklad")} />
              <HlavickaViac akcie={[{ label: "Excel", icon: Download, onClick: stiahniExcelPrijatych }]} />
              <Link
                to="/prijate-faktury/nova"
                search={{ typ: "advance_payment" } as never}
                className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90"
              >
                <Plus className="h-4 w-4" /> {t("Nový daňový doklad")}
              </Link>
            </div>
          ) : (
          <div className="flex flex-wrap gap-2">
            <NahratDoklad label={t("Nahrať faktúru")} />
            <Link
              to="/prijate-faktury/samofaktura"
              title={t("Faktúru za dodávateľa vyhotovíte vy, on ju odsúhlasí (§ 72 ods. 4 zákona o DPH)")}
              className="inline-flex items-center gap-2 rounded-md border border-border px-4 py-2 text-sm hover:bg-secondary"
            >
              <Plus className="h-4 w-4" /> {t("Samofaktúra")}
            </Link>
            <HlavickaViac akcie={[{ label: "Excel", icon: Download, onClick: stiahniExcelPrijatych }]} />
            <Link
              to="/prijate-faktury/nova"
              className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90"
            >
              <Plus className="h-4 w-4" /> {t("Nová prijatá faktúra")}
            </Link>
          </div>
          )
        }
      />
      <PageBody>
        <UpozornenieNespracovane />
        <PrijemMailom />
        <PoExportePas po={poExp} />
        <div className="grid gap-4 md:grid-cols-4">
          <StatCard label={t("Počet faktúr")} value={String(totals.count)} />
          <StatCard label={t("Celková suma")} value={<SuctyPoMenach sucty={totals.total} />} />
          {danove ? null : (
            <>
          <StatCard
            label={t("Nezaplatené")}
            value={<SuctyPoMenach sucty={totals.unpaid} />}
            tone="amber"
          />
          <StatCard
            label={t("Po splatnosti")}
            value={String(totals.overdueCount)}
            tone={totals.overdueCount > 0 ? "rose" : undefined}
          />
            </>
          )}
        </div>

        {/* Hľadá sa podľa čísla/VS, dodávateľa, IČO/DIČ/IČ DPH, IBAN a sumy (orHladania). */}
        <div className="mt-6">
          <DocumentListToolbar
            lf={lf}
            sortColumns={STLPCE_TRIEDENIA_PRIJATYCH.filter((c) => je(c.stlpec))}
            searchPlaceholder={t("Číslo, dodávateľ, IČO, suma…")}
            filters={[
              filterStavu([
                ...Object.entries(STATUS_LABEL).map(([value, label]) => ({ value, label })),
                ...(danove ? [] : [{ value: CIASTOCNE, label: "Čiastočne uhradená" }]),
              ]),
              filterObdobia(["prijatie", "vystavenie", "dodanie", "splatnost"]),
              filterZauctovania("zauct", !!uctovnici?.length),
              filterExportu(),
              // Daňový doklad k platbe sa neplatí — filter platby nemá zmysel.
              // Párovanie je v adrese historicky pod kľúčom `platba`.
              ...(danove ? [] : [filterPlatby("platba"), filterUhrady()]),
              ...filtreStavuAStitkov(cis.stavy, cis.stitky),
            ]}
            previewToggle={bocny}
            extra={
              <div className="flex flex-wrap items-center gap-2">
                <NastaveniaZoznamu
                  nastavenia={zobrazenie}
                  stlpce={STLPCE_PRIJATYCH}
                  aktualne={{
                    stav: status,
                    dodavatel: supplier,
                    podla: lf.filter("podla"),
                    obdobie_od: obdobieOd,
                    obdobie_do: obdobieDo,
                    export: exportovane,
                    zauct: zauctFiltra,
                    uhrada: uhradaFiltra,
                    platba: lfPlatba,
                  }}
                  pouzi={(h) => {
                    // Staršie uložené filtre majú mesiac — vtedy sa vyberalo podľa vystavenia.
                    const mesiac = h.mesiac ? hraniceMesiaca(h.mesiac) : null;
                    const f: Record<string, string> = {};
                    const nastav = (k: string, v: string | undefined) => {
                      if (v) f[k] = v;
                    };
                    nastav("stav", h.stav);
                    nastav("podla", h.podla ?? (mesiac ? "vystavenie" : undefined));
                    nastav("obdobie_od", h.obdobie_od ?? mesiac?.od);
                    nastav("obdobie_do", h.obdobie_do ?? mesiac?.do);
                    nastav("export", h.export);
                    nastav("zauct", h.zauct);
                    nastav("uhrada", h.uhrada);
                    nastav("platba", h.platba);
                    // Hľadanie aj filtre jedným zápisom do adresy — dva za sebou by sa prepísali.
                    void navigate({
                      to: ".",
                      replace: true,
                      search: (prev: Record<string, unknown>) => ({
                        ...prev,
                        q: h.dodavatel || undefined,
                        f: Object.keys(f).length ? f : undefined,
                        page: undefined,
                      }),
                    } as any);
                  }}
                />
              </div>
            }
          />
        </div>

        {selected.size > 0 && (
          <div className="mt-4 flex flex-wrap items-center gap-3 rounded-md border border-primary/40 bg-primary/5 p-3 text-sm">
            <span className="font-medium">{t("Vybrané: {n}", { n: selected.size })}</span>
            {/*
              Poradie lišty (Patrik 21. 11., rovnaké vo všetkých zoznamoch):
              1. XML pre Pohodu (vykreslí HromadnaAkciaDokladov cez xmlPohoda),
              2. Hromadná akcia ▾ (aj ZIP a zmazanie), 3. akcie prijatých faktúr,
              4. Vrátiť z Pohody, 5. Zrušiť výber.
            */}
            {/* Iný program než Pohoda: jeho export na mieste XML pre Pohodu. */}
            {program.inyProgram ? (
              <button
                onClick={hromadneXml}
                disabled={hromadneBusy}
                title={t("Zaúčtované faktúry pre {program}; označia sa ako odovzdané", {
                  program: program.nazov,
                })}
                className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-3 py-1.5 text-xs font-medium hover:bg-secondary disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" /> {t("Export pre {program}", { program: program.nazov })}
              </button>
            ) : null}
            {getActiveCompanyId() ? (
              <HromadnaAkciaDokladov
                companyId={getActiveCompanyId()!}
                agenda="prijata"
                ids={Array.from(selected)}
                onHotovo={() => void load()}
                pdfZip={() => void runBulkZip()}
                pdfZipNazov={t("Stiahnuť ZIP (PDF + CSV)")}
                xmlPohoda={program.inyProgram ? undefined : () => void hromadneXml()}
                zmazat={() => void hromadneVymazat()}
              />
            ) : null}
            {/* Daňový doklad k platbe je zaplatený zálohou — príkaz ani „prijaté“ (zmenilo by stav zaplatenej) nie. */}
            {danove ? null : (
              <button
                onClick={() => setPrikaz(true)}
                className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-3 py-1.5 text-xs font-medium hover:bg-secondary"
              >
                <Landmark className="h-3.5 w-3.5" /> {t("Hromadný príkaz na úhradu")}
              </button>
            )}
            <button
              onClick={otvorZauctovanie}
              disabled={hromadneBusy || Boolean(popisBlokuEf?.vsetky)}
              title={textBlokuEf ?? undefined}
              data-blok-efaktury={popisBlokuEf ? popisBlokuEf.n : undefined}
              className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-3 py-1.5 text-xs font-medium hover:bg-secondary disabled:opacity-50"
            >
              <BookCheck className="h-3.5 w-3.5" /> {t("Zaúčtovať")}
            </button>
            <button
              onClick={() => setNavrhyAi(true)}
              disabled={hromadneBusy}
              title={t("AI navrhne predkontáciu a členenie z vášho číselníka — zaúčtujete až po kontrole.")}
              className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-3 py-1.5 text-xs font-medium hover:bg-secondary disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5" /> {t("Navrhnúť AI pre vybrané")}
            </button>
            {danove ? null : (
              <button
                onClick={hromadnePrijat}
                disabled={hromadneBusy}
                className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-3 py-1.5 text-xs font-medium hover:bg-secondary disabled:opacity-50"
              >
                <Check className="h-3.5 w-3.5" /> {t("Označiť ako prijaté")}
              </button>
            )}
            {getActiveCompanyId() ? (
              <SkontrolovaneHromadne
                companyId={getActiveCompanyId()!}
                agenda="prijata"
                ids={vybraneNaKontroluIds}
                onHotovo={() => void load()}
              />
            ) : null}
            {getActiveCompanyId() ? (
              <VyuctovanieZVyberu
                companyId={getActiveCompanyId()!}
                druh="prijata"
                ids={Array.from(selected)}
                onHotovo={() => void load()}
              />
            ) : null}
            {vybraneOdovzdane.length ? (
              <button
                type="button"
                onClick={() => void vratitVybrane()}
                className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-3 py-1.5 text-xs font-medium hover:bg-secondary"
              >
                <Undo2 className="h-3.5 w-3.5" />{" "}
                {t("Vrátiť z Pohody ({n})", { n: vybraneOdovzdane.length })}
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => setSelected(new Set())}
              className="ml-auto inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-muted-foreground hover:bg-secondary hover:text-foreground"
            >
              {t("Zrušiť výber")}
            </button>
          </div>
        )}

        {/*
          Návrhy na spárovanie s platbami z účtu sú ikonkou v riadku; tu len
          tenký pás. Nič sa nepáruje potichu — aj istá dvojica čaká na klik,
          lebo potvrdením sa faktúra označí za zaplatenú.
        */}
        <div className={danove ? "hidden" : "mt-4"}>
          <PasNavrhovPlatieb
            pocet={navrhyVZozname.length}
            istych={isteVZozname.length}
            lenTieto={lfPlatba === "navrh"}
            onLenTieto={(zapnut) => lf.setFilter("platba", zapnut ? "navrh" : "")}
            onSparujIste={sparujVsetkyIste}
            nazovDokladov={t("faktúr")}
          />
        </div>

        <div className="mt-4">
        <ResponsiveTable
          items={postupne.viditelne}
          loading={loading}
          emptyText={
            danove
              ? "Žiadne prijaté daňové doklady. Vytvoríte ich v Nespracovaných dokladoch (druh „Daňový doklad k poskytnutej platbe“)."
              : "Žiadne prijaté faktúry. Pridajte prvú cez „Nová prijatá faktúra\"."
          }
          mobileCard={(r: any) => (
            <MobileListCard
              ciel={{ to: "/prijate-faktury/$id", params: { id: r.id } }}
              onClick={() => {
                posledny.zapamataj(r.id);
                navigate({ to: "/prijate-faktury/$id", params: { id: r.id } });
              }}
              vybrane={selected.has(r.id)}
              onVyber={poExp.zamknuty(r) ? undefined : () => toggle(r.id)}
              vyberPopis={t("Vybrať riadok")}
              title={
                <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
                  {r.invoice_number || <span className="text-muted-foreground">{t("bez čísla")}</span>}
                  <OdovzdaneIkona kedy={r.exported_at} doklad={r} />
                  <StitokPoExporte po={poExp} id={r.id} />
                  {duplicity.has(r.id) && (
                    <StavOdznak ton="pozor" maly
                      title={t("Rovnaká faktúra (číslo aj dodávateľ) je v zozname viackrát — skontrolujte, či nejde o duplicitu.")}>
                      Duplicita?
                    </StavOdznak>
                  )}
                  {r.na_kontrolu_at ? (
                    <StavOdznak ton="pozor" maly
                      title={r.na_kontrolu_dovod ? String(r.na_kontrolu_dovod) : t("Zaradila sa automaticky z eFaktúry — kým ju neotvoríte a neskontrolujete, hromadný príkaz na úhradu ju vynechá.")}>
                      {t("Na kontrolu")}
                    </StavOdznak>
                  ) : null}
                  <StitokSchvaleniaEfaktury schvalenie={(r as any).efaktura_schvalenie} />
                </span>
              }
              subtitle={
                <>
                  {r.odberatel_nesedi ? (
                    <CudziaFakturaZnak nesedi={nacitajNesedi(r.odberatel_nesedi)} className="mr-1.5 align-middle" />
                  ) : null}
                  {r.supplier_name ?? "—"}
                  <FsIkonaDodavatela dodavatel={r} className="ml-1" />
                </>
              }
              status={
                <div className="flex flex-col items-end gap-1">
                  <span className="inline-flex items-center gap-1.5">
                    {ikonaPlatby(r)}
                    <StavPrijatej r={r} />
                  </span>
                  {jeCiastocneUhradena(r, uhradene[r.id]) && (
                    <StavOdznak ton="pozor" title={formatujMenu(uhradene[r.id], r.currency ?? "EUR")}>
                      {t("Čiastočne uhradená")}
                    </StavOdznak>
                  )}
                </div>
              }
              meta={`${datumNaDoklade(r.issue_date)} · ${t("splat.")} ${datumNaDoklade(r.due_date)}`}
              amount={fmtMoney(Number(r.amount_total ?? 0), r.currency)}
              actions={
                r.file_path ? (
                  <TlacidloNahladu popis={r.invoice_number || t("bez čísla")} onClick={() => okno.otvor(r.id)} />
                ) : undefined
              }
            />
          )}
          desktop={
        <SNahladom
          zapnuty={bocny.zapnuty}
          vybrany={bocny.vybrany}
          nazov={(() => {
            const r: any = rows.find((x: any) => x.id === bocny.vybrany);
            return r ? `${r.invoice_number ?? ""} · ${r.supplier_name ?? ""}` : null;
          })()}
          nacitaj={nacitajSubor}
          onOtvorit={(id) => navigate({ to: "/prijate-faktury/$id", params: { id } })}
          onZavriet={() => bocny.setVybrany(null)}
        >
        <TabulkaZoznamu>
          <table className="w-full text-sm">
            <thead className="whitespace-nowrap bg-muted/40 text-left text-xs font-semibold text-muted-foreground">
              <tr>
                <th className="w-8 p-3">
                  <input
                    type="checkbox"
                    aria-label={t("Vybrať všetko")}
                    checked={rows.length > 0 && selected.size > 0 && selected.size >= rows.filter((r: any) => !poExp.zamknuty(r)).length}
                    onChange={toggleAll}
                  />
                  <span className="sr-only">{t("Výber")}</span>
                </th>
                <th data-stlpec-ikona className="w-8 px-1 py-3">
                  <span className="sr-only">{t("Platba")}</span>
                </th>
                <TriedenaHlavicka lf={lf} stlpec="invoice_number" className="p-3">{t("Číslo")}</TriedenaHlavicka>
                <TriedenaHlavicka lf={lf} stlpec="supplier_name" className="p-3">{t("Dodávateľ")}</TriedenaHlavicka>
                {je("ico") && <TriedenaHlavicka lf={lf} stlpec="supplier_ico" className="p-3">{t("IČO")}</TriedenaHlavicka>}
                {je("vs") && <TriedenaHlavicka lf={lf} stlpec="vs" className="p-3">{t("VS")}</TriedenaHlavicka>}
                {je("vystavena") && <TriedenaHlavicka lf={lf} stlpec="issue_date" className="p-3">{t("Vystavená")}</TriedenaHlavicka>}
                {je("duzp") && <TriedenaHlavicka lf={lf} stlpec="delivery_date" className="p-3">{t("DUZP")}</TriedenaHlavicka>}
                {je("datumDph") && (
                  <TriedenaHlavicka lf={lf} stlpec="datumDph" className="p-3">{t("Dát. daň. povinnosti")}</TriedenaHlavicka>
                )}
                {je("splatnost") && <TriedenaHlavicka lf={lf} stlpec="due_date" className="p-3">{t("Splatnosť")}</TriedenaHlavicka>}
                {je("zaklad") && <TriedenaHlavicka lf={lf} stlpec="amount_without_vat" className="p-3 text-right" zarovnanie="right">{t("Základ")}</TriedenaHlavicka>}
                {je("dph") && <TriedenaHlavicka lf={lf} stlpec="vat_amount" className="p-3 text-right" zarovnanie="right">{t("DPH")}</TriedenaHlavicka>}
                {je("suma") && <TriedenaHlavicka lf={lf} stlpec="amount_total" className="p-3 text-right" zarovnanie="right">{t("Suma")}</TriedenaHlavicka>}
                {je("predkontacia") && <TriedenaHlavicka lf={lf} stlpec="pohoda_predkontacia" className="p-3">{t("Účtovná položka")}</TriedenaHlavicka>}
                {stlpecStavDokladu && <th className="p-3">{t("Stav dokladu")}</th>}
                {je("zapisal") && <th className="p-3">{t("Zapísal")}</th>}
                {stlpecSpracoval && <th className="hidden p-3 md:table-cell">{t("Spracoval")}</th>}
                {je("ktoKedy") && <th className="p-3">{t("Nahral / Zaúčtoval")}</th>}
                {je("stav") && <TriedenaHlavicka lf={lf} stlpec="status" className="p-3">{t("Stav")}</TriedenaHlavicka>}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {loading && (
                <tr>
                  <td colSpan={pocetStlpcov} className="p-8 text-center text-muted-foreground">
                    {t("Načítavam…")}
                  </td>
                </tr>
              )}
              {!loading && rows.length === 0 && (
                <tr>
                  <td colSpan={pocetStlpcov} className="p-8 text-center text-muted-foreground">
                    {/* Tabuľka je na mobile širšia ako displej — text drží pri
                        ľavom okraji v šírke obrazovky, inak by bol odrezaný. */}
                    <div className="sticky left-8 max-w-[calc(100vw-6rem)] md:max-w-none">
                      <FileText className="mx-auto mb-2 h-8 w-8 opacity-40" />
                      {t("Žiadne prijaté faktúry. Pridajte prvú cez „Nová prijatá faktúra\".")}
                    </div>
                  </td>
                </tr>
              )}
              {postupne.viditelne.map((r) => (
                /*
                  Otvárať detail vedeli len dve bunky z deviatich a robili to
                  cez `window.location`, teda celým znovunačítaním stránky.
                  Ťuknutie na dátum, sumu či stav neurobilo nič — a nebolo to
                  na riadku nijako vidieť. Zvyšok aplikácie má preklikateľný
                  celý riadok, tak nech to tu funguje rovnako.
                */
                <tr
                  key={r.id}
                  {...posledny.riadok(r.id, bocny.zapnuty ? bocny.vybrany : null)}
                  {...klik(
                    { to: "/prijate-faktury/$id", params: { id: r.id } },
                    {
                      naKlik: () => {
                        posledny.zapamataj(r.id);
                        if (bocny.aktivny()) bocny.setVybrany(r.id);
                        else navigate({ to: "/prijate-faktury/$id", params: { id: r.id } });
                      },
                    },
                  )}
                  data-nahlad-id={r.id}
                  className={`${TRIEDA_KLIK_RIADKU} ${posledny.riadok(r.id, bocny.zapnuty ? bocny.vybrany : null).className}`}
                  onDoubleClick={() => navigate({ to: "/prijate-faktury/$id", params: { id: r.id } })}
                >
                  <td className="p-3" onClick={(e) => e.stopPropagation()}>
                    <input
                      type="checkbox"
                      aria-label={t("Vybrať riadok")}
                      checked={selected.has(r.id)}
                      onChange={() => toggle(r.id)}
                      disabled={poExp.zamknuty(r)}
                      title={poExp.zamknuty(r) ? t("Práve exportované — znova exportovať sa nedá") : undefined}
                    />
                  </td>
                  <td data-stlpec-ikona className="w-8 px-1 py-3 text-center">{ikonaPlatby(r)}</td>
                  <td className="cislo-dokladu whitespace-nowrap p-3">
                    {r.invoice_number || <span className="text-muted-foreground">{t("bez čísla")}</span>}
                    <span className="ml-1.5 inline-flex align-middle">
                      <OdovzdaneIkona kedy={r.exported_at} doklad={r} />
                    </span>
                    <StitokPoExporte po={poExp} id={r.id} className="ml-1.5" />
                    {r.file_path && (
                      <TlacidloNahladu popis={r.invoice_number || t("bez čísla")} onClick={() => okno.otvor(r.id)} className="ml-1 align-middle" />
                    )}
                    {duplicity.has(r.id) && (
                      <StavOdznak ton="pozor" maly className="ml-2"
                        title={t("Rovnaká faktúra (číslo aj dodávateľ) je v zozname viackrát — skontrolujte, či nejde o duplicitu.")}>
                        Duplicita?
                      </StavOdznak>
                    )}
                  </td>
                  <td className="min-w-[11rem] max-w-[20rem] whitespace-normal p-3">
                    {r.odberatel_nesedi ? (
                      <CudziaFakturaZnak nesedi={nacitajNesedi(r.odberatel_nesedi)} className="mr-1.5 align-middle" />
                    ) : null}
                    {/* eFaktúra zaradená automaticky, ktorú ešte nikto neotvoril — hromadný príkaz ju vynechá. */}
                    {r.na_kontrolu_at ? (
                      <StavOdznak ton="pozor" maly className="mr-1.5 align-middle"
                        title={r.na_kontrolu_dovod ? String(r.na_kontrolu_dovod) : t("Zaradila sa automaticky z eFaktúry — kým ju neotvoríte a neskontrolujete, hromadný príkaz na úhradu ju vynechá.")}>
                        {t("Na kontrolu")}
                      </StavOdznak>
                    ) : null}
                    <StitokSchvaleniaEfaktury
                      schvalenie={(r as any).efaktura_schvalenie}
                      className="mr-1.5 align-middle"
                    />
                    {r.supplier_name}
                    <FsIkonaDodavatela dodavatel={r} className="ml-1" />
                    {r.stitky?.length ? (
                        <div className="mt-0.5 flex flex-wrap gap-1">
                          {r.stitky.map((stitok: string) => (
                            <span key={stitok} className="rounded-full bg-secondary px-1.5 text-[11px] text-muted-foreground">
                              {stitok}
                            </span>
                          ))}
                        </div>
                      ) : null}
                  </td>
                  {je("ico") && (
                    <td className="p-3 tabular-nums text-muted-foreground">
                      {r.supplier_ico || "—"}
                    </td>
                  )}
                  {je("vs") && (
                    <td
                      className={`p-3 tabular-nums text-muted-foreground${jeVsOdvodeny(r) ? " italic" : ""}`}
                      title={jeVsOdvodeny(r) ? t(POPIS_ODVODENEHO_VS) : undefined}
                    >
                      {vsPrijatejNaZobrazenie(r) || "—"}
                    </td>
                  )}
                  {je("vystavena") && (
                    <td className="whitespace-nowrap p-3">
                      {datumNaDoklade(r.issue_date)}
                      {!je("duzp") && r.delivery_date && r.delivery_date !== r.issue_date ? (
                        <div
                          className="text-xs text-muted-foreground"
                          title={t("Dátum dodania (daňového plnenia)")}
                        >
                          {t("DUZP")} {datumNaDoklade(r.delivery_date)}
                        </div>
                      ) : null}
                    </td>
                  )}
                  {je("duzp") && (
                    <td
                      className={`whitespace-nowrap p-3 ${r.delivery_date && r.delivery_date !== r.issue_date ? "font-medium" : "text-muted-foreground"}`}
                    >
                      {datumNaDoklade(datumDodania(r))}
                    </td>
                  )}
                  {je("datumDph") && (
                    <td
                      className={`whitespace-nowrap p-3 ${r.datum_dph ? "" : "text-muted-foreground"}`}
                      title={r.datum_dph ? undefined : t("(podľa DUZP a prijatia)")}
                    >
                      {r.type === "proforma" ? "" : datumNaDoklade(datumDphDokladu(r, "prijata"))}
                    </td>
                  )}
                  {je("splatnost") && (
                    <td className="whitespace-nowrap p-3">
                      {datumNaDoklade(r.due_date)}
                      {r.povodna_splatnost && r.povodna_splatnost !== r.due_date && (
                        <span
                          className="block text-xs text-muted-foreground"
                          title={t("Pôvodne {datum}", { datum: r.povodna_splatnost })}
                        >
                          {t("predĺžená")}
                        </span>
                      )}
                    </td>
                  )}
                  {je("zaklad") && (
                    <td className="suma p-3 text-right">
                      {fmtMoney(Number(r.amount_without_vat ?? 0), r.currency)}
                    </td>
                  )}
                  {je("dph") && (
                    <td className="suma p-3 text-right">
                      {fmtMoney(Number(r.vat_amount ?? 0), r.currency)}
                    </td>
                  )}
                  {je("suma") && (
                    <td className="suma p-3 text-right">
                      {fmtMoney(Number(r.amount_total ?? 0), r.currency)}
                    </td>
                  )}
                  {je("predkontacia") && (
                    <td className="p-3 text-xs text-muted-foreground" onClick={(e) => e.stopPropagation()}>
                      {/* Účtovná položka priamo v riadku — odovzdanú, zamknutú ani v uzavretom období meniť nejde. */}
                      {(() => {
                        const z = dovodZamku(r, cis.zamknuteDo);
                        return (
                          <VyberVRiadku
                            ariaLabel={t("Predkontácia faktúry {cislo}", { cislo: r.invoice_number })}
                            hodnota={r.pohoda_predkontacia}
                            moznosti={moznostiPredkontacie(platbaPreZoradenie(r.payment_method))}
                            zamok={z ? t(NAZOV_ZAMKU[z]) : null}
                            prazdne={t("Nedefinované")}
                            onVyber={(v) => zmenPredkontaciuRiadku(r.id, v)}
                            pridatPredkontaciu={pridatPredkontaciu}
                          />
                        );
                      })()}
                      {textClenenia(r.pohoda_clenenie_dph, r.kv_clenenie) ? (
                        <div className="mt-0.5" title={t("Členenie DPH · KV DPH")}>
                          {textClenenia(r.pohoda_clenenie_dph, r.kv_clenenie)}
                        </div>
                      ) : null}
                    </td>
                  )}
                  {stlpecStavDokladu && (
                    <td className="p-3" onClick={(e) => e.stopPropagation()}>
                      {cis.stavy.length ? (
                        <VyberStavuDokladu
                          kompaktny
                          tabulka="purchase_invoices"
                          id={r.id}
                          stavId={r.stav_id}
                          stavy={cis.stavy}
                          onZmena={(v) => setRows((rs) => rs.map((x) => (x.id === r.id ? { ...x, stav_id: v } : x)))}
                        />
                      ) : (
                        <StavDokladuOdznak stav={stavPodlaId.get(r.stav_id)} />
                      )}
                    </td>
                  )}
                  {je("zapisal") && (
                    <td className="p-3">
                      <Zapisal zdroj={r.source} autor={r.created_by ? mena[r.created_by] : null} />
                    </td>
                  )}
                  {stlpecSpracoval && (
                    <td className="hidden p-3 text-xs md:table-cell">
                      <Spracoval s={spracovanieDokladu(r, "prijata")} mena={mena} loc={lokalJazyka(jazyk)} />
                    </td>
                  )}
                  {je("ktoKedy") && (
                    <td className="min-w-[12rem] p-3">
                      <KtoKedyBunka row={r} agenda="prijata" mena={mena} />
                    </td>
                  )}
                  {je("stav") && (
                    <td className="min-w-[8rem] whitespace-normal p-3" onClick={(e) => e.stopPropagation()}>
                      <StavPrijatej r={r} />
                      {jeCiastocneUhradena(r, uhradene[r.id]) && (
                        <StavOdznak
                          ton="pozor"
                          className="mt-1 flex w-fit"
                          title={formatujMenu(uhradene[r.id], r.currency ?? "EUR")}
                        >
                          {t("Čiastočne uhradená")}
                        </StavOdznak>
                      )}
                      {r.locked_at ? (
                        <StavOdznak
                          ton="neutralny"
                          maly
                          className="mt-1 flex w-fit"
                          title={t("Zamknutý doklad")}
                          ikona={<Lock />}
                        >
                          {t("Zamknutá")}
                        </StavOdznak>
                      ) : null}
                      {sch.stavy[r.id] ? (
                        <div
                          className={`mt-1 text-xs ${farbaOdznaku(sch.stavy[r.id].stav)}`}
                          title={t("Schvaľovanie")}
                        >
                          {t(sch.stavy[r.id].odznak)}
                        </div>
                      ) : null}
                      {stavOdovzdania(r).druh === "vratene" || stavOdovzdania(r).druh === "oprava_zauctovania" ? (
                        // Vrátená faktúra v Pohode ostala — upozornenie sa nestratí (P-1008).
                        // Bežné odovzdanie/zaúčtovanie už hovorí hlavný štítok „Zaúčtované“.
                        <span className="mt-1 block text-xs dk-text-pozor">
                          {t(textOdznaku(stavOdovzdania(r))!)}
                        </span>
                      ) : null}
                      {/* Účtovnú položku netreba opakovať, keď má vlastný stĺpec. */}
                      {!je("predkontacia") && (r.pohoda_predkontacia || r.pohoda_clenenie_dph || r.kv_clenenie) && (
                        <span className="mt-0.5 block text-[11px] text-muted-foreground" title={t("Predkontácia · členenie DPH · KV DPH")}>
                          {textZauctovania(r.pohoda_predkontacia, r.pohoda_clenenie_dph, r.kv_clenenie)}
                        </span>
                      )}
                      {r.samofakturacia && (
                        <span
                          className={`mt-1 block text-xs ${
                            stavSamofaktury(r) === "odsuhlasena"
                              ? "dk-text-uspech"
                              : stavSamofaktury(r) === "zamietnuta"
                                ? "dk-text-chyba"
                                : "dk-text-pozor"
                          }`}
                        >
                          {t("Samofaktúra")} · {t(NAZVY_STAVOV[stavSamofaktury(r)]).toLowerCase()}
                        </span>
                      )}
                    </td>
                  )}
                </tr>
              ))}
              {postupne.zarazkaRiadok(pocetStlpcov)}
            </tbody>
          </table>
          {paticka}
        </TabulkaZoznamu>
        </SNahladom>
          }
        />
        {/* Na telefóne dokreslenie ďalších kariet a súčty pod kartami. */}
        <div className="sm:hidden">
          {postupne.zarazka()}
          {paticka ? (
            <div className="mt-2 overflow-hidden rounded-xl border border-border bg-card">{paticka}</div>
          ) : null}
        </div>
        {postupne.stranky()}
        </div>
        {/* Súčet označených + úhrada z výberu (lišta drží spodok obrazovky). */}
        <SuctovaListaVyberu
          polozky={vybraneSuhrn}
          onZrusit={() => setSelected(new Set())}
          akcie={
            danove ? null : (
            <button
              type="button"
              onClick={() => setPrikaz(true)}
              disabled={!naUhraduPocet}
              title={t("Pripraví hromadný príkaz na úhradu (SEPA XML) z označených faktúr.")}
              className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50"
            >
              <Landmark className="h-3.5 w-3.5" /> {t("Uhradiť ({n})", { n: naUhraduPocet })}
            </button>
            )
          }
        />
      </PageBody>

      {zauctovanie && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 dk-prekrytie p-4"
          onClick={() => setZauctovanie(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={t("Zaúčtovať vybrané faktúry")}
            className="w-full max-w-2xl rounded-xl border border-border bg-card p-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-lg font-semibold">
              {selected.size === 1
                ? t("Zaúčtovať 1 faktúru")
                : t("Zaúčtovať {n} faktúr", { n: selected.size })}
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {t("Vyplnené pole sa nastaví na všetkých vybraných; prázdne nechá, čo na faktúre je (z pravidla alebo predvolené z nastavení predkontácií). Zaúčtované pôjdu do Pohody pri najbližšom odovzdaní.")}
            </p>
            <div className="mt-4">
              <PoliaZauctovania navrhy={kodyNavrhy} hodnoty={kody} setHodnoty={setKody} hromadne />
            </div>
            {textBlokuEf && (
              <p role="note" className="dk-pozor mt-3 rounded-md border px-3 py-2 text-xs">
                {textBlokuEf}
              </p>
            )}
            {kontrolaCl && kontrolaCl.doplnene > 0 && (
              <p className="mt-3 text-xs text-muted-foreground">
                {t("Členenie DPH sa doplní z pravidla alebo zo zvyku dodávateľa: {n}", { n: kontrolaCl.doplnene })}
              </p>
            )}
            {kontrolaCl && kontrolaCl.predkontacia > 0 && (
              <p className="mt-1 text-xs text-muted-foreground">
                {t("Predkontácia sa doplní z pravidla alebo zo zvyku dodávateľa: {n}", { n: kontrolaCl.predkontacia })}
              </p>
            )}
            {kontrolaCl && kontrolaCl.bez.length > 0 && (
              <div
                role="alert"
                className="mt-3 rounded-md border dk-pozor px-3 py-2 text-xs"
              >
                {t("Bez členenia DPH: {zoznam}. Platiteľ DPH ich nezaúčtuje — vyberte členenie DPH, alebo ich nastavte v pravidle či v predvolených predkontáciách.", {
                  zoznam: kontrolaCl.bez.slice(0, 8).join(", ") + (kontrolaCl.bez.length > 8 ? ` +${kontrolaCl.bez.length - 8}` : ""),
                })}
              </div>
            )}
            <div className="mt-5 flex justify-end gap-2">
              <button
                onClick={() => setZauctovanie(false)}
                className="rounded-md border border-border px-3 py-1.5 text-sm hover:bg-secondary"
              >
                {t("Zrušiť")}
              </button>
              <button
                onClick={hromadneZauctovat}
                disabled={hromadneBusy || Boolean(kontrolaCl?.bez.length) || Boolean(popisBlokuEf?.vsetky)}
                className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50"
              >
                {hromadneBusy && <Loader2 className="h-4 w-4 animate-spin" />}
                {t("Zaúčtovať")}
              </button>
            </div>
          </div>
        </div>
      )}
      {navrhyAi && getActiveCompanyId() && (
        <NavrhyAiOkno
          companyId={getActiveCompanyId()!}
          // Blokované eFaktúry (čakajú na schválenie / odmietnuté) sa zaúčtovať nedajú.
          ids={idsBezBlokuEf()}
          onClose={() => setNavrhyAi(false)}
          onHotovo={() => {
            setSelected(new Set());
            void load();
          }}
        />
      )}
      {prikaz && getActiveCompanyId() && (
        <HromadnyPrikaz
          companyId={getActiveCompanyId()!}
          // Neodsúhlasená samofaktúra ešte nie je dlh — do príkazu nepatrí.
          // Pri zapnutom schvaľovaní ide na úhradu len schválená.
          faktury={rows.filter(
            (r) =>
              selected.has(r.id) &&
              zapocitatelna(r) &&
              (!sch.zapnute || !sch.stavy[r.id] || sch.stavy[r.id].stav === "schvaleny"),
          )}
          // Čo vo výbere bolo a do príkazu nejde, musí okno povedať — nie vynechať potichu.
          vynechane={rows
            .filter((r) => selected.has(r.id))
            .flatMap((r) =>
              !zapocitatelna(r)
                ? [{ id: r.id, cisloFaktury: r.invoice_number || "bez čísla", dovod: "samofaktúra ešte nie je odsúhlasená" }]
                : sch.zapnute && sch.stavy[r.id] && sch.stavy[r.id].stav !== "schvaleny"
                  ? [{ id: r.id, cisloFaktury: r.invoice_number || "bez čísla", dovod: "čaká na schválenie" }]
                  : [],
            )}
          onClose={() => setPrikaz(false)}
        />
      )}
    </>
  );
}

/**
 * Kto doklad zapísal. Pri doklade z mailu je v `created_by` majiteľ adresy, nie
 * ten, kto niečo vypĺňal — meno by tam klamalo, preto rozhoduje zdroj.
 */
function Zapisal({ zdroj, autor }: { zdroj?: string | null; autor?: string | null }) {
  const { t } = useT();
  if (zdroj === "mail")
    return (
      <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
        <Mail className="h-3.5 w-3.5" /> {t("E-mailom")}
      </span>
    );
  if (zdroj === "efaktura")
    return (
      <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
        <FileCode className="h-3.5 w-3.5" /> {t("Z eFaktúry")}
      </span>
    );
  if (zdroj === "import")
    return (
      <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
        <Upload className="h-3.5 w-3.5" /> {t("Import")}
      </span>
    );
  if (zdroj === "doklad")
    return (
      <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
        <ScanLine className="h-3.5 w-3.5" /> {t("Z dokladov")}
      </span>
    );
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
      <User className="h-3.5 w-3.5" /> {autor || t("Ručne")}
    </span>
  );
}

/** Kto faktúru vytvoril z Nespracovaných dokladov a kedy. */
function Spracoval({
  s,
  mena,
  loc,
}: {
  s: ReturnType<typeof spracovanieDokladu>;
  mena: Record<string, string>;
  loc: string;
}) {
  const { t } = useT();
  if (!s) return <span className="text-muted-foreground">—</span>;
  return (
    <span className="block whitespace-nowrap">
      {menoSpracovatela(s, mena) ?? (s.kto ? t("kolega") : "—")}
      {s.kedy ? (
        <span className="block text-muted-foreground">
          {new Date(s.kedy).toLocaleString(loc, { dateStyle: "short", timeStyle: "short" })}
        </span>
      ) : null}
    </span>
  );
}

function StatCard({
  label,
  value,
  tone,
}: {
  label: string;
  value: ReactNode;
  tone?: "amber" | "rose";
}) {
  const toneCls =
    tone === "amber"
      ? "dk-pozor"
      : tone === "rose"
        ? "dk-chyba"
        : "border-border bg-card";
  return (
    <div className={`min-w-0 rounded-xl border p-4 ${toneCls}`}>
      <div className="text-xs font-semibold">{label}</div>
      <div className="suma mt-1 min-w-0 text-2xl">{value}</div>
    </div>
  );
}
