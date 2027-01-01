import { usePoradieZoznamu } from "@/hooks/usePoradieZoznamu";
import { useUctovniciFirmy } from "@/hooks/useUctovniciFirmy";
import { preloz, lokalJazyka } from "@/lib/i18n/jazyk";
import { useSmiePridatPredkontaciu } from "@/components/faktero/PridatPredkontaciuOkno";
import { sFirmouAktivnej } from "@/lib/faktero/nazov-suboru-aktivnej-firmy";
import { textClenenia, textZauctovania } from "@/lib/faktero/clenenie-text";
import { obnovPoctyMenu } from "@/lib/faktero/pocty-menu";
import { toastNeodovzdane } from "@/components/faktero/NeodovzdaneDoklady";
import { TlacidloXmlPohody } from "@/components/faktero/TlacidloXmlPohody";
import { exportSPotvrdenim } from "@/lib/faktero/export-potvrdenie";
import { useT } from "@/lib/i18n/useT";
import { zhodaHladania } from "@/lib/faktero/hladanie-zoznamu";
import { mnozne, CAKAJUCE_BLOCKY } from "@/lib/faktero/mnozne";
import { VolbyExportuOkno, type VolbyExportu } from "@/components/faktero/VolbyExportuOkno";
import { usePoExporte } from "@/hooks/usePoExporte";
import { PoExportePas, StitokPoExporte } from "@/components/faktero/PoExporte";
import { OdovzdaneIkona } from "@/components/faktero/OdovzdaneIkona";
import { OverenieFsIkona, useOverenieFsZoznamu } from "@/components/faktero/OverenieFs";
import { filterOvereniaFs, skupinaFiltra, stavOverenia, uidZQr } from "@/lib/faktero/overenie-fs";
import { VyuctovanieZVyberu } from "@/components/faktero/VyuctovanieZVyberu";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { NastaveniaZoznamu } from "@/components/faktero/NastaveniaZoznamu";
import { useNastaveniaZoznamu } from "@/hooks/useNastaveniaZoznamu";
import { TriedenaHlavicka, useTriedenieZoznamu } from "@/components/faktero/TriedenaHlavicka";
import { cisloAleboNic, type MapaTriedenia } from "@/lib/faktero/triedenie-zoznamu";
import { stiahniExcel, stlpceRozpisuDph, tabulka } from "@/lib/faktero/excel-zoznamu";
import { rozpisBlocku } from "@/lib/faktero/rozuctovanie";
import { uhradaSlovom } from "@/lib/faktero/payment-method";
import { sPolozkami, SELECT_DOKLADOV } from "@/lib/faktero/stlpce-zoznamov";
import {
  filtrujObdobieBlockov,
  hraniceMesiacaBlockov,
  pouziFiltreBlockov,
} from "@/lib/faktero/doklad-filtre-zoznamu";
import { vsetkyRiadkySubezne } from "@/lib/faktero/strankovanie";
import { useExportDoProgramu } from "@/hooks/useExportDoProgramu";
import type { StlpecZoznamu } from "@/lib/faktero/nastavenia-zoznamov";
import { useServerFn } from "@tanstack/react-start";
import { PageHeader, PageBody } from "@/components/faktero/AppShell";
import { TabulkaZoznamu } from "@/components/faktero/TabulkaZoznamu";
import { getActiveCompanyId } from "@/lib/faktero/active-company";
import {
  navrhniParovanieDokladov,
  potvrdParovanieDokladu,
  uhradyDokladov,
  zrusParovanieDokladu,
  type UhradaDokladu,
} from "@/lib/faktero/doklad-parovanie.functions";
import { IkonaPlatby } from "@/components/faktero/IkonaPlatby";
import { PasNavrhovPlatieb } from "@/components/faktero/PasNavrhovPlatieb";
import { BodkaPlatby } from "@/components/faktero/IkonaPlatby";
import {
  filterExportu,
  filterObdobia,
  filterPlatby,
  filterUhrady,
  filterZauctovania,
} from "@/lib/faktero/filtre-dokladov";
import {
  odkazNaPohyb,
  pohybZNavrhu,
  pohybZUhrady,
  stavPlatbyDokladu,
} from "@/lib/faktero/doklad-stav-platby";
import {
  deleteExpenseFn,
  exportExpensesZipFn,
  getExpenseFileUrlFn,
  nastavStavDokladovFn,
  pocetNespracovanychDokladovFn,
} from "@/lib/faktero/expenses.functions";
import {
  STAV_DOKLADU_NAZOV,
  ZALOZKY_DOKLADOV,
  chybajuceUdaje,
  daSaSpracovat,
  jeZalozkaDokladov,
  type ZalozkaDokladov,
} from "@/lib/faktero/doklad-stav";
import {
  BookCheck,
  Sparkles,
  Camera,
  CheckCircle2,
  ChevronDown,
  Undo2,
  Download,
  FileInput,
  FileText,
  Plus,
  Lock,
  Trash2,
  Upload as UploadIcon,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { PredkontaciaDokladovOkno } from "@/components/faktero/PredkontaciaDokladovOkno";
import { NavrhyAiOkno } from "@/components/faktero/NavrhyAiOkno";
import { KosDokladovOkno } from "@/components/faktero/KosDokladovOkno";
import { useStavSchvalovania, farbaOdznaku } from "@/hooks/useStavSchvalovania";
import { potvrd } from "@/lib/potvrdenie";
import { SuctyPoMenach, useFormatMenyFirmy } from "@/components/faktero/SuctyPoMenach";
import { suctyBlockovPoMenach } from "@/lib/faktero/sucty-zoznamov";
import { MobileListCard } from "@/components/faktero/ResponsiveTable";
import { formatujMenu, formatujCislo } from "@/lib/faktero/mena";
import { datumNaDoklade } from "@/lib/faktero/faktura-jazyk";
import { usePoslednyOtvoreny } from "@/hooks/usePoslednyOtvoreny";
import { TRIEDA_KLIK_RIADKU, useKlikNaRiadok } from "@/hooks/useKlikNaRiadok";
import { useStrankovanie } from "@/hooks/useStrankovanie";
import { spracovanieDokladu, menoSpracovatela } from "@/lib/faktero/spracoval";
import { menaClenovFirmy } from "@/lib/faktero/invitations.functions";
import { KtoKedyBunka } from "@/components/faktero/KtoKedyDokladu";
import {
  DocumentListToolbar,
  HlavickaViac,
  type StlpecTriedenia,
} from "@/components/faktero/DocumentListToolbar";
import { useListFilters, zoznamSearch, type ListSearch } from "@/hooks/useListFilters";
import { SuctovaListaVyberu } from "@/components/faktero/SuctovaListaVyberu";
import { SuctovaPatickaZoznamu } from "@/components/faktero/SuctyDokladov";
import { suhrnZPoloziek } from "@/lib/faktero/suhrn-dph";
import { polozkaBlocku } from "@/lib/faktero/suhrn-vyberu";
import { HromadnaAkciaDokladov } from "@/components/faktero/HromadnaAkciaDokladov";
import { BlocekUhradaHromadne, UhradaFakturyOdznak } from "@/components/faktero/BlocekUhrada";
import { potvrdHromadneMazanie } from "@/components/faktero/HromadnyVyber";
import { rozdelNaMazanie } from "@/lib/faktero/hromadny-vyber";
import { VyberVRiadku, moznostiKodov } from "@/components/faktero/VyberVRiadku";
import { StavDokladuOdznak, VyberStavuDokladu } from "@/components/faktero/StavDokladu";
import {
  useCiselnikyDokladov,
  filtreStavuAStitkov,
  splnaStavAStitok,
} from "@/hooks/useCiselnikyDokladov";
import { dovodZamku, NAZOV_ZAMKU } from "@/lib/faktero/doklady-hromadne";
import { daSaPresunutMedziPrijate } from "@/lib/faktero/doklad-je-blocek";
import { zoradPodlaDokladu } from "@/lib/faktero/predkontacie";
import { zauctujDokladyFn } from "@/lib/faktero/zauctovanie.functions";
import { vratZPohodyFn } from "@/lib/faktero/vratenie.functions";
import { SNahladom, useBocnyNahlad, useSipkyNahladu } from "@/components/faktero/BocnyNahlad";
import {
  NahladDokladuOkno,
  TlacidloNahladu,
  useNahladOkna,
} from "@/components/faktero/NahladDokladuOkno";
import { SkontrolovaneHromadne } from "@/components/faktero/SkontrolovaneHromadne";
import { vybraneNaKontrolu } from "@/lib/faktero/hromadne-skontrolovane";
import { StavOdznak, tonStavu, type TonStavu } from "@/components/faktero/web/Stav";

export const Route = createFileRoute("/_authenticated/doklady/")({
  head: ({ match }) => ({ meta: [{ title: preloz(match.context.jazyk, "Doklady — Faktero") }] }),
  /*
   * `mesiac` v adrese (odkaz po uložení dokladu) sa preloží na filter
   * Obdobie (`f.obdobie_od` / `f.obdobie_do`) toho mesiaca. Bez neho sa
   * zoznam otvára na všetkých dátumoch.
   */
  /*
   * `stav` vyberá záložku. Bez neho sa zoznam otvára na spracovaných —
   * bloček na kontrolu čaká v Nespracovaných dokladoch a sem príde, až keď
   * ho niekto spracuje (ako v sekcii Bločky v Doklado).
   */
  /*
   * Hľadanie a filtre (úhrada, obdobie) sú v adrese cez `zoznamSearch`.
   * Obdobie: `f.obdobie_od`, `f.obdobie_do`, `f.podla` (vystavenie|nahratie).
   * Staré `f.mesiac` aj `?mesiac=` sa prekladajú na obdobie.
   */
  validateSearch: (
    s: Record<string, unknown>,
  ): { mesiac?: string; stav?: ZalozkaDokladov } & ListSearch => {
    const m = typeof s.mesiac === "string" && /^\d{4}-\d{2}$/.test(s.mesiac) ? s.mesiac : undefined;
    const stav = jeZalozkaDokladov(s.stav) ? s.stav : undefined;
    return { ...(m ? { mesiac: m } : {}), ...(stav ? { stav } : {}), ...zoznamSearch(s) };
  },
  component: DokladyPage,
});

/** Stĺpce zoznamu dokladov na výber (ako v Doklado). */
/** Súčet súm s DPH po menách — meny sa nesčítavajú. */

const STLPCE_DOKLADOV: StlpecZoznamu[] = [
  { kluc: "datum", nazov: "Dátum" },
  { kluc: "dodavatel", nazov: "Dodávateľ", povinny: true },
  { kluc: "cislo", nazov: "Číslo a predkontácia" },
  { kluc: "predkontacia", nazov: "Účtovná položka" },
  { kluc: "stavDokladu", nazov: "Stav dokladu" },
  { kluc: "kategoria", nazov: "Kategória", predvoleny: false },
  { kluc: "zaklad", nazov: "Základ", predvoleny: false },
  { kluc: "dph", nazov: "DPH", predvoleny: false },
  { kluc: "celkom", nazov: "Celkom" },
  { kluc: "platba", nazov: "Spôsob úhrady", predvoleny: false },
  { kluc: "stav", nazov: "Stav", povinny: true },
  { kluc: "zdroj", nazov: "Zdroj" },
  { kluc: "spracoval", nazov: "Spracoval" },
  { kluc: "ktoKedy", nazov: "Nahral / Zaúčtoval", predvoleny: false },
  { kluc: "uhrada", nazov: "Úhrada z účtu" },
];

/**
 * Stĺpce triediteľné hlavičkou (FAK-690) — aj pre rozbaľovací výber
 * „Zoradenie“, lebo mobilné karty hlavičky nemajú. Labely ako v hlavičke.
 * Netriedia sa vypočítané stĺpce (spracoval, nahral/zaúčtoval, úhrada z účtu).
 */
const STLPCE_TRIEDENIA_DOKLADOV: StlpecTriedenia[] = [
  { column: "issue_date", label: "Dátum" },
  { column: "supplier_name", label: "Dodávateľ" },
  { column: "document_number", label: "Číslo" },
  { column: "pohoda_predkontacia", label: "Účtovná položka" },
  { column: "stav_id", label: "Stav dokladu" },
  { column: "category", label: "Kategória" },
  { column: "net_amount", label: "Základ" },
  { column: "vat_amount", label: "DPH" },
  { column: "total_amount", label: "Celkom" },
  { column: "payment_method", label: "Spôsob úhrady" },
  { column: "status", label: "Stav" },
  { column: "source", label: "Zdroj" },
];

const STATUS_LABEL: Record<string, string> = STAV_DOKLADU_NAZOV;
const ZDROJ_DOKLADU: Record<string, string> = {
  photo: "fotka",
  qr: "QR kód",
  upload: "nahratý",
  web: "ručne zapísaný",
  import: "import",
};
/** Tón stavového odznaku (redizajn webu) — texty ostávajú zo `STATUS_LABEL`. */
const STATUS_TON: Record<string, TonStavu> = {
  new: "pozor",
  processed: "informacia",
  exported: "uspech",
};

/**
 * Stav na zobrazenie: zaúčtovaný bloček (aj ešte neodovzdaný) má ten istý
 * štítok ako odovzdaný — „Zaúčtované“ (Jarmila 15. 12. 2026). Len zobrazenie.
 */
function stavNaZobrazenie(r: any): string {
  return r.status !== "exported" && (r.exported_at || r.zauctovane_at) ? "exported" : r.status;
}

function titleZauctovania(r: any, t: (k: string, p?: Record<string, string | number>) => string): string | undefined {
  const d = (iso: string) => new Date(iso).toLocaleDateString("sk-SK");
  if (r.exported_at) return t("Odovzdané do účtovníctva {datum}", { datum: d(r.exported_at) });
  if (r.zauctovane_at) return t("Zaúčtované {datum}", { datum: d(r.zauctovane_at) });
  return undefined;
}

function DokladyPage() {
  const { t, jazyk } = useT();
  const navigate = useNavigate();
  const deleteFn = useServerFn(deleteExpenseFn);
  const exportFn = useServerFn(exportExpensesZipFn);
  const urlFn = useServerFn(getExpenseFileUrlFn);
  const navrhyFn = useServerFn(navrhniParovanieDokladov);
  const sparujFn = useServerFn(potvrdParovanieDokladu);
  const rozparujFn = useServerFn(zrusParovanieDokladu);
  const uhradyFn = useServerFn(uhradyDokladov);
  const stavFn = useServerFn(nastavStavDokladovFn);
  const pocetFn = useServerFn(pocetNespracovanychDokladovFn);
  /** Počet nespracovaných pre záložku — platí za všetky mesiace. */
  const [nespracovanych, setNespracovanych] = useState<number | null>(null);
  const [menimStav, setMenimStav] = useState(false);
  // Naposledy otvorený doklad — zvýraznený riadok po návrate z detailu.
  const posledny = usePoslednyOtvoreny("doklady");
  const klik = useKlikNaRiadok();
  // Mená kolegov pre stĺpec „Spracoval“ (profily číta server po overení členstva).
  const nacitajMena = useServerFn(menaClenovFirmy);
  const [mena, setMena] = useState<Record<string, string>>({});
  useEffect(() => {
    const cid = getActiveCompanyId();
    if (!cid) return;
    nacitajMena({ data: { company_id: cid } })
      .then((m) => setMena(m as Record<string, string>))
      .catch(() => setMena({}));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  /** Ktorý doklad je uhradený z účtu, kedy a ktorým pohybom. */
  const [uhrady, setUhrady] = useState<Record<string, UhradaDokladu>>({});
  const [navrhy, setNavrhy] = useState<any[]>([]);
  /** Zoznam nájdených platieb kartou je predvolene zbalený (len pás s počtom). */
  const [kartyRozbalene, setKartyRozbalene] = useState(false);
  const [parujemVsetky, setParujemVsetky] = useState(false);
  /** Odkedy sa platby hľadajú a či má firma účet — bez toho sa „nenájdená“ nehlási. */
  const [hladanie, setHladanie] = useState<{ maUcet: boolean; od: string | null }>({
    maUcet: false,
    od: null,
  });
  const navrhPodlaDokladu = useMemo(
    () => new Map(navrhy.map((z: any) => [z.expenseId as string, z])),
    [navrhy],
  );
  const [parujem, setParujem] = useState<string | null>(null);
  const [vsetkyRiadky, setRows] = useState<any[]>([]);
  // Hľadanie a filtre sú v adrese — odkaz sa dá poslať a prežije obnovenie stránky.
  /*
    Predvolené zoradenie = poradie z dotazu (issue_date zostupne), aby
    hlavička Dátum ukázala šípku aj bez `?sort=` v adrese.
  */
  const lf = useListFilters({
    pageSizeKey: "doklady",
    defaultSort: { column: "issue_date", ascending: false },
  });
  /** Dohľadanie a spôsob úhrady sa filtrujú v prehliadači nad načítaným výberom. */
  const hladaj = lf.q;
  const platba = lf.filter("platba");
  const stavFiltra = lf.filter("stavDokladu");
  const stitokFiltra = lf.filter("stitok");
  /** Ikonka platby v riadku: spárovaná / nájdená / nenájdená (len doklady platené prevodom). */
  const stavRiadku = (r: any) =>
    stavPlatbyDokladu(r, {
      uhrada: uhrady[r.id],
      navrh: navrhPodlaDokladu.get(r.id),
      maUcet: hladanie.maUcet,
      hladaneOd: hladanie.od,
    });
  const stavPlatbyFiltra = lf.filter("stavPlatby");
  /** Export do účtovníctva a zaúčtovanie idú do dotazu (doklad-filtre-zoznamu.ts). */
  const exportFiltra = lf.filter("export");
  const zauctFiltra = lf.filter("zauct");
  // Účtovníci firmy — pre voľbu „nezaúčtované účtovníkom“ (odznak Prijatých bločkov, nezauctovane-menu.ts).
  const uctovnici = useUctovniciFirmy(getActiveCompanyId());
  // Overenie vo Finančnej správe (eKasa UID) — výsledky zvlášť, filter v prehliadači.
  const fsFiltra = lf.filter("fsOverenie");
  const idsSUid = useMemo(
    () => vsetkyRiadky.filter((r: any) => uidZQr(r.qr_raw)).map((r: any) => r.id as string),
    [vsetkyRiadky],
  );
  const overenieFs = useOverenieFsZoznamu(idsSUid);
  // Práve exportované do Pohody ostávajú v zozname, kým ich používateľ neprejde.
  const poExp = usePoExporte("doklad");
  const rows = useMemo(() => {
    return vsetkyRiadky.filter(
      (r) =>
        poExp.ostava(r, exportFiltra) &&
        (!platba || r.payment_method === platba) &&
        (!fsFiltra || skupinaFiltra(stavOverenia(r, overenieFs.get(r.id)).stav) === fsFiltra) &&
        (!stavPlatbyFiltra || stavRiadku(r) === stavPlatbyFiltra) &&
        splnaStavAStitok(r, stavFiltra, stitokFiltra) &&
        zhodaHladania(hladaj, {
          nazvy: [r.supplier_name, r.note, r.komentar, r.int_poznamka, ...(r.stitky ?? [])],
          cisla: [r.document_number, r.pohoda_cislo, r.qr_raw],
          identifikatory: [r.supplier_ico, r.supplier_ic_dph],
          sumy: [r.total_amount],
        }),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    vsetkyRiadky,
    hladaj,
    platba,
    stavFiltra,
    stitokFiltra,
    stavPlatbyFiltra,
    uhrady,
    navrhPodlaDokladu,
    hladanie,
    poExp.stav,
    exportFiltra,
    fsFiltra,
    overenieFs,
  ]);
  /*
    Návrhy k dokladom plateným prevodom ukazuje ikonka v riadku a pás nad
    zoznamom. Ostatné (karta, neuvedená úhrada) ostávajú v zozname návrhov —
    ikonku nemajú, ale spárovať sa dajú aj tak.
  */
  const navrhyPrevodom = useMemo(
    () =>
      vsetkyRiadky
        .filter((r) => stavRiadku(r) === "navrh")
        .map((r) => navrhPodlaDokladu.get(r.id))
        .filter(Boolean) as any[],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [vsetkyRiadky, uhrady, navrhPodlaDokladu, hladanie],
  );
  const ostatneNavrhy = useMemo(() => {
    const prevodom = new Set(navrhyPrevodom.map((z: any) => z.transactionId));
    return navrhy.filter(
      (z: any) => !prevodom.has(z.transactionId) && z.doklad?.payment_method !== "prevod",
    );
  }, [navrhy, navrhyPrevodom]);
  /** Ikonka platby — v riadku tabuľky aj na mobilnej karte. */
  function ikonaPlatby(r: any) {
    const stav = stavRiadku(r);
    if (!stav) return null;
    const u = uhrady[r.id];
    const z: any = navrhPodlaDokladu.get(r.id);
    return (
      <IkonaPlatby
        stav={stav}
        pohyb={
          stav === "sparovana" && u
            ? pohybZUhrady(u)
            : stav === "navrh" && z
              ? pohybZNavrhu(z)
              : null
        }
        dovody={stav === "navrh" && z ? z.dovody.map((x: string) => t(x)) : undefined}
        ista={z?.istota === "auto"}
        zaneprazdnene={!!z && parujem === z.transactionId}
        onSparuj={z ? async () => void (await sparuj(z)) : undefined}
        onNie={
          z
            ? () => setNavrhy((n) => n.filter((i) => i.transactionId !== z.transactionId))
            : undefined
        }
        onZrus={u ? () => rozparuj(r.id, u.transactionId, true) : undefined}
        odkazRucne={odkazNaPohyb(null)}
      />
    );
  }
  const zobrazenie = useNastaveniaZoznamu("doklady", STLPCE_DOKLADOV);
  const je = zobrazenie.je;
  // Číselník predkontácií sa načíta raz (len keď je stĺpec zapnutý), stavy a uzávierka vždy.
  const cis = useCiselnikyDokladov(getActiveCompanyId(), "doklad", je("predkontacia"));
  // „+ Pridať predkontáciu“ vo výbere v riadku — právo sa zistí raz za stránku, nie v každom riadku.
  const smiePridatPredkontaciu = useSmiePridatPredkontaciu();
  const pridatPredkontaciu = smiePridatPredkontaciu
    ? { agenda: cis.navrhy?.agendaPredkontacie }
    : undefined;
  const stavPodlaId = useMemo(() => new Map(cis.stavy.map((s) => [s.id, s])), [cis.stavy]);
  // Bez vlastných stavov firmy (Nastavenia → Stavy dokladov) by stĺpec ostal prázdny — rovnako ako v prijatých.
  const stlpecStavDokladu = je("stavDokladu") && cis.stavy.length > 0;
  /* Predkontácie pre výber v riadku — líšia sa len podľa spôsobu platby, tak
     nech sa celý číselník nezoraďuje pre každý riadok pri každom prekreslení. */
  const moznostiPredkontacie = useMemo(() => {
    const pamat = new Map<string, ReturnType<typeof moznostiKodov>>();
    return (platba: string | null) => {
      const k = String(platba);
      let m = pamat.get(k);
      if (!m) {
        m = moznostiKodov(
          zoradPodlaDokladu(cis.navrhy?.predkontacie ?? [], { typ: "blocek", platba }),
          t,
        );
        pamat.set(k, m);
      }
      return m;
    };
  }, [cis.navrhy, t]);
  const program = useExportDoProgramu();
  /*
    Triedenie hlavičkou (FAK-690) — stav je `?sort=` v adrese, ten istý ako
    rozbaľovací výber „Zoradenie“ (mobil s kartami nemá hlavičky). Zoznam je
    načítaný celý, radí sa teda v prehliadači celý výber a až potom sa krája
    na strany. Vlastný stav dokladu sa radí podľa poradia v číselníku firmy,
    nie podľa náhodného id.
  */
  const triedenieDokladov: MapaTriedenia<any> = {
    issue_date: {},
    supplier_name: {},
    document_number: {},
    pohoda_predkontacia: {},
    stav_id: { hodnota: (r) => (r.stav_id ? stavPodlaId.get(r.stav_id)?.poradie : null) },
    category: {},
    net_amount: { hodnota: (r) => cisloAleboNic(r.net_amount) },
    vat_amount: { hodnota: (r) => cisloAleboNic(r.vat_amount) },
    total_amount: { hodnota: (r) => cisloAleboNic(r.total_amount) },
    payment_method: {},
    status: {},
    source: {},
  };
  const zoradene = useTriedenieZoznamu(rows, lf, triedenieDokladov, [stavPodlaId]);
  // Šípky ‹ › v detaile idú po tomto poradí (filtre, zoradenie, všetky strany).
  usePoradieZoznamu("doklady", zoradene);
  const sch = useStavSchvalovania(
    getActiveCompanyId(),
    "doklad",
    rows.map((r: any) => r.id),
  );
  const [loading, setLoading] = useState(true);
  const poslednyDotaz = useRef(0);
  /** Doklad, ktorý sa práve presúva medzi prijaté faktúry. */
  const [presuvam, setPresuvam] = useState<string | null>(null);
  const { mesiac: mesiacZAdresy, stav: zalozkaZAdresy } = Route.useSearch();
  const zalozka: ZalozkaDokladov = zalozkaZAdresy ?? "spracovane";
  const status = ZALOZKY_DOKLADOV.find((z) => z.kluc === zalozka)!.stav;
  /** Nespracované sa ukazujú zo všetkých dátumov — nič nesmie ostať schované. */
  const bezMesiaca = zalozka === "nespracovane";
  /*
    Filter Obdobie (ako pri prijatých faktúrach) — ide priamo do dotazu.
    Starý výber mesiaca (`f.mesiac`, `?mesiac=` z odkazu) sa preloží na
    obdobie toho mesiaca; adresu potom prepíše efekt nižšie.
  */
  const mesiacStary = hraniceMesiacaBlockov(lf.filter("mesiac") || mesiacZAdresy);
  const rozsahObdobia = lf.rozsah("obdobie");
  const maObdobie = !!(rozsahObdobia.od || rozsahObdobia.do);
  const obdobieOd = maObdobie ? rozsahObdobia.od : (mesiacStary?.od ?? "");
  const obdobieDo = maObdobie ? rozsahObdobia.do : (mesiacStary?.do ?? "");
  const podla = lf.filter("podla") === "nahratie" ? "nahratie" : "vystavenie";
  /** Obdobie, ktoré naozaj platí — Nespracované ho ignorujú. */
  const vObdobi = !bezMesiaca && !!(obdobieOd || obdobieDo);
  useEffect(() => {
    if (!mesiacZAdresy && !lf.filter("mesiac")) return;
    navigate({
      to: ".",
      replace: true,
      search: (prev: Record<string, unknown>) => {
        const n: Record<string, unknown> = { ...prev };
        delete n.mesiac;
        const f: Record<string, string> = { ...((prev.f as Record<string, string>) ?? {}) };
        delete f.mesiac;
        if (!maObdobie && mesiacStary) {
          f.obdobie_od = mesiacStary.od;
          f.obdobie_do = mesiacStary.do;
        }
        n.f = Object.keys(f).length ? f : undefined;
        return n;
      },
    } as any);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mesiacZAdresy, lf.filter("mesiac")]);
  // Stránkovanie po 15/50/200/Všetky — súčty, výber a export pracujú so všetkými riadkami.
  const postupne = useStrankovanie(zoradene, lf, {
    reset: [zalozka, obdobieOd, obdobieDo, podla],
    potrebneId: posledny.id,
  });
  // Sken bločku vedľa zoznamu — pri kontrole netreba otvárať každý doklad zvlášť.
  const bocny = useBocnyNahlad("doklady");
  useSipkyNahladu(
    bocny.zapnuty,
    zoradene.map((r: any) => r.id),
    bocny.vybrany,
    bocny.setVybrany,
  );
  // Náhľad v okne so šípkami (C1-3) — rovnaký súbor ako náhľad vedľa zoznamu.
  const okno = useNahladOkna();
  const nacitajSubor = async (id: string) => {
    const r: any = vsetkyRiadky.find((x: any) => x.id === id);
    if (!r?.file_path) return null;
    // Podpísaný odkaz vydá server zo storage `expense-receipts` — sken bločku býva fotka, niekedy PDF.
    const { url } = await urlFn({ data: { file_path: r.file_path } });
    if (!url) return null;
    const pdf = (r.file_mime ?? "").includes("pdf") || /\.pdf$/i.test(r.file_path);
    return { url, obrazok: !pdf };
  };
  /** Zruší obdobie — zoznam ukáže všetky dátumy. */
  function zrusObdobie() {
    lf.setFilters({ obdobie_od: undefined, obdobie_do: undefined, mesiac: undefined });
  }
  const [selected, setSelected] = useState<Set<string>>(new Set());
  // Súčty do pätičky — vybrané a tie, čo čakajú na odovzdanie.
  const vybrane = zoradene.filter((r: any) => selected.has(r.id));
  // Označené, ktoré čakajú na kontrolu (štítok „Na kontrolu“) — hromadné Skontrolované.
  const vybraneNaKontroluIds = vybraneNaKontrolu(zoradene, selected);
  const naExport = zoradene.filter((r: any) => r.status === "processed" && !r.exported_at);
  async function zmenPlatbuRiadku(id: string, platbaRiadku: string) {
    const { error } = await supabase
      .from("expense_documents")
      .update({ payment_method: platbaRiadku || null } as any)
      .eq("id", id);
    if (error) return toast.error(error.message);
    setRows((rs: any[]) =>
      rs.map((x) => (x.id === id ? { ...x, payment_method: platbaRiadku || null } : x)),
    );
  }
  /** Predkontácia v riadku — tá istá serverová funkcia ako v úprave dokladu. */
  async function zmenPredkontaciuRiadku(id: string, kodPk: string) {
    const c = getActiveCompanyId();
    if (!c || !kodPk) return;
    try {
      const v = await zauctujDokladyFn({ data: { company_id: c, ids: [id], predkontacia: kodPk } });
      if (v.duplicity?.length) {
        toast.warning(
          t("Duplicitný doklad — zaúčtovať sa nedá, kým sa jeden z rovnakých dokladov nezmaže."),
        );
        return;
      }
      if (v.preskocenych) {
        toast.warning(t("Doklad je už odovzdaný — predkontácia sa nezmenila."));
        return;
      }
      // Zaúčtovaný nespracovaný bloček sa zároveň spracoval (server, zauctujDokladyFn).
      const stav = v.spracovanych ? { status: "processed" } : {};
      setRows((rs: any[]) =>
        rs.map((x) => (x.id === id ? { ...x, pohoda_predkontacia: kodPk, ...stav } : x)),
      );
    } catch (e: any) {
      toast.error(e?.message ?? t("Predkontáciu sa nepodarilo uložiť"));
    }
  }
  /**
   * Hromadné mazanie — každý doklad ide do koša rovnako ako jednotlivo.
   * Odovzdané do Pohody a zamknuté sa preskočia a okno povie koľko.
   */
  async function zmazVybrane() {
    if (!selected.size) return;
    const m = rozdelNaMazanie(
      rows.filter((r: any) => selected.has(r.id)),
      cis.zamknuteDo,
    );
    if (
      !(await potvrdHromadneMazanie(
        t,
        m,
        t("Presunúť {n} dokladov do koša? Do 90 dní sa dajú obnoviť.", { n: m.ids.length }),
      ))
    )
      return;
    const ids = m.ids;
    let ok = 0;
    const chyby: string[] = [];
    for (const id of ids) {
      try {
        await deleteFn({ data: { id } });
        ok++;
      } catch (e: any) {
        chyby.push(String(e?.message ?? e));
      }
    }
    if (ok) toast.success(t("Do koša presunuté: {n}", { n: ok }));
    if (chyby.length)
      toast.warning(t("Nezmazané: {n}", { n: chyby.length }), { description: chyby[0] });
    if (ok) obnovPoctyMenu();
    refresh();
  }
  const [predkontaciaOkno, setPredkontaciaOkno] = useState(false);
  const [aiOkno, setAiOkno] = useState(false);
  /*
    Vrátenie z Pohody — odovzdané vybrané bločky sa odomknú a pri ďalšom
    exporte pôjdu znova (vratZPohodyFn, druh „doklad“). V Pohode ich treba zmazať ručne.
  */
  const vratZPohody = useServerFn(vratZPohodyFn);
  const [vraciam, setVraciam] = useState(false);
  const vybraneOdovzdane = rows.filter((r: any) => selected.has(r.id) && r.exported_at);
  async function vratitVybraneZPohody() {
    const c = getActiveCompanyId();
    if (!c || !vybraneOdovzdane.length) return;
    if (
      !(await potvrd(
        t(
          "Vrátiť {n} dokladov z Pohody? Odomknú sa na opravu a pri ďalšom exporte pôjdu znova. V Pohode ich treba zmazať ručne, inak tam budú dvakrát.",
          { n: vybraneOdovzdane.length },
        ),
      ))
    )
      return;
    setVraciam(true);
    try {
      const r = await vratZPohody({
        data: { company_id: c, druh: "doklad", ids: vybraneOdovzdane.map((x: any) => x.id) },
      });
      toast.success(t("Vrátené z Pohody: {n}", { n: r.vratenych }));
      setSelected(new Set());
      obnovPoctyMenu();
      void refresh();
    } catch (e: any) {
      toast.error(e?.message ?? t("Nepodarilo sa"));
    } finally {
      setVraciam(false);
    }
  }
  const [kos, setKos] = useState(false);
  const [exporting, setExporting] = useState(false);
  const cid = getActiveCompanyId();

  /** Potvrdí jednu dvojicu. `ticho` = bez toastu (hromadné párovanie hlási súhrn). */
  async function sparuj(z: any, ticho = false): Promise<boolean> {
    setParujem(z.transactionId);
    try {
      await sparujFn({ data: { transaction_id: z.transactionId, expense_id: z.expenseId } });
      setUhrady((u) => ({
        ...u,
        [z.expenseId]: {
          datum: z.pohyb?.booking_date,
          transactionId: z.transactionId,
          suma: z.pohyb?.amount,
          mena: z.pohyb?.currency,
          vs: z.pohyb?.variable_symbol,
          protistrana: z.pohyb?.counterparty,
          bankAccountId: z.pohyb?.bank_account_id,
          ucet: z.pohyb?.ucet,
        },
      }));
      setNavrhy((n) => n.filter((i) => i.transactionId !== z.transactionId));
      if (!ticho) toast.success(t("Doklad označený za uhradený z účtu."));
      return true;
    } catch (e: any) {
      if (!ticho) toast.error(e?.message ?? t("Spárovať sa to nepodarilo."));
      return false;
    } finally {
      setParujem(null);
    }
  }

  /** „Spárovať všetky isté“ — jeden po druhom, výsledok jedným toastom. */
  async function sparujIste() {
    const iste = navrhyPrevodom.filter((z: any) => z.istota === "auto");
    let ok = 0;
    for (const z of iste) if (await sparuj(z, true)) ok++;
    if (ok) toast.success(t("Spárované doklady: {n}", { n: ok }));
    if (ok < iste.length)
      toast.warning(t("Nespárované: {n} — skúste ich jednotlivo.", { n: iste.length - ok }));
  }

  /**
   * „Spárovať všetky nájdené“ platby kartou — každý bloček aj každý pohyb
   * najviac raz (prvý návrh vyhráva), jeden po druhom, výsledok jedným toastom.
   */
  async function sparujVsetkyKartou() {
    const bloky = new Set<string>();
    const pohyby = new Set<string>();
    const vyber = ostatneNavrhy.filter((z: any) => {
      if (!z.expenseId || bloky.has(z.expenseId) || pohyby.has(z.transactionId)) return false;
      bloky.add(z.expenseId);
      pohyby.add(z.transactionId);
      return true;
    });
    if (!vyber.length) return;
    const ok0 = await potvrd(
      t(
        "Spárovať všetky nájdené platby kartou s bločkami ({n})? Bločky sa označia ako uhradené z účtu.",
        {
          n: vyber.length,
        },
      ),
      { potvrdit: t("Spárovať") },
    );
    if (!ok0) return;
    setParujemVsetky(true);
    let ok = 0;
    try {
      for (const z of vyber) if (await sparuj(z, true)) ok++;
    } finally {
      setParujemVsetky(false);
    }
    if (ok) toast.success(t("Spárované doklady: {n}", { n: ok }));
    if (ok < vyber.length)
      toast.warning(t("Nespárované: {n} — skúste ich jednotlivo.", { n: vyber.length - ok }));
  }

  /** Filter „Platba“ v adrese — pás návrhov ho len zapína a vypína. */
  function nastavFilterPlatby(hodnota: string) {
    lf.setFilter("stavPlatby", hodnota);
  }

  /** `potvrdene` — okienko pri ikonke sa už opýtalo samo. */
  async function rozparuj(expenseId: string, transactionId: string, potvrdene = false) {
    if (
      !potvrdene &&
      !(await potvrd(
        t("Zrušiť väzbu dokladu na platbu z účtu? Doklad prestane byť uhradený z účtu."),
      ))
    )
      return;
    try {
      await rozparujFn({ data: { transaction_id: transactionId, expense_id: expenseId } });
      setUhrady((u) => {
        const kopia = { ...u };
        delete kopia[expenseId];
        return kopia;
      });
      toast.success(t("Párovanie zrušené."));
    } catch (e: any) {
      toast.error(e?.message ?? t("Zrušiť sa to nepodarilo."));
    }
  }

  /**
   * `ponechatVyber` — po hromadnej akcii ostane výber (ako v Prijatých faktúrach),
   * aby sa na tie isté doklady dala hneď pustiť ďalšia akcia.
   */
  async function refresh(ponechatVyber = false) {
    if (!cid) return;
    // Rýchle prepínanie filtrov — starší dotaz nesmie prepísať novší.
    const cislo = ++poslednyDotaz.current;
    setLoading(true);
    try {
      /*
        Priamo z databázy (RLS), nie cez serverovú funkciu — tá ten istý
        zoznam prenášala dvakrát (databáza → server → prehliadač, PALIERA
        5,8 MB). Bez položiek a rozpisu DPH, stránky po prvej naraz.
      */
      const data = await vsetkyRiadkySubezne<any>((od, po, spocitaj) => {
        let q = supabase
          .from("expense_documents")
          .select(SELECT_DOKLADOV, spocitaj ? { count: "exact" } : undefined)
          .eq("company_id", cid)
          .order("issue_date", { ascending: false, nullsFirst: false })
          .order("created_at", { ascending: false })
          .order("id")
          .range(od, po);
        // Neexportované: aj práve exportované — ostávajú, kým ich používateľ neprejde.
        const sPoExporte = exportFiltra === "nie" ? poExp.orNeexportovanych() : null;
        q = pouziFiltreBlockov(q, { stav: status, export: sPoExporte ? "" : exportFiltra, zauct: zauctFiltra, uctovnici });
        if (sPoExporte) q = q.or(sPoExporte);
        if (vObdobi) q = filtrujObdobieBlockov(q, podla, obdobieOd || null, obdobieDo || null);
        return q;
      });
      if (cislo !== poslednyDotaz.current) return;
      setRows(data ?? []);
      if (ponechatVyber) {
        const v = new Set((data ?? []).map((r: any) => r.id as string));
        setSelected((s) => new Set([...s].filter((id) => v.has(id))));
      } else setSelected(new Set());
      void pocetFn({ data: { company_id: cid } })
        .then((v) => setNespracovanych(v.pocet))
        .catch(() => {
          /* počet je len na záložke — zoznam funguje aj bez neho */
        });
      /*
        Párovanie s bankou je nadstavba nad zoznamom — keď zlyhá, doklady sa aj
        tak ukážu. Preto zvlášť a ticho.
      */
      void (async () => {
        try {
          // Server berie najviac 200 id naraz — dlhý zoznam po dávkach, inak by
          // doklady za dvestovkou vyzerali ako nespárované.
          const ids = (data ?? []).map((r: any) => r.id as string);
          const davky: string[][] = [];
          for (let i = 0; i < ids.length; i += 200) davky.push(ids.slice(i, i + 200));
          const vysledky: any[] = await Promise.all(
            davky.map((d) => uhradyFn({ data: { company_id: cid, ids: d } })),
          );
          setUhrady(Object.assign({}, ...vysledky.map((u) => u?.uhrady ?? {})));
          const n: any = await navrhyFn({ data: { company_id: cid } });
          setNavrhy(n?.zhody ?? []);
          setHladanie({ maUcet: !!n?.maUcet, od: n?.hladaneOd ?? null });
        } catch {
          /* bez párovania zoznam funguje ďalej */
        }
      })();
    } catch (e: any) {
      toast.error(e?.message ?? t("Chyba pri načítaní"));
    } finally {
      if (cislo === poslednyDotaz.current) setLoading(false);
    }
  }
  async function doPrijatych(r: any) {
    const cid = getActiveCompanyId();
    if (!cid) return;
    const popis = r.supplier_name ?? t("doklad");
    if (
      !(await potvrd(
        t(
          "Presunúť {popis} medzi prijaté faktúry? Z Dokladov zmizne, aby sa ten istý náklad nepočítal dvakrát.",
          { popis },
        ),
      ))
    )
      return;
    setPresuvam(r.id);
    try {
      const { presunDokladDoPrijatychFn } = await import("@/lib/faktero/doklad-presun.functions");
      const v: any = await presunDokladDoPrijatychFn({ data: { company_id: cid, id: r.id } });
      toast.success(t("Doklad je medzi prijatými faktúrami."));
      navigate({ to: "/prijate-faktury/$id", params: { id: v.id } });
    } catch (e: any) {
      const { friendlyError } = await import("@/lib/faktero/plan-error");
      toast.error(friendlyError(e, t("Presun sa nepodaril")));
    } finally {
      setPresuvam(null);
    }
  }

  useEffect(() => {
    refresh(); /* eslint-disable-next-line */
  }, [status, vObdobi, obdobieOd, obdobieDo, podla, exportFiltra, zauctFiltra, zauctFiltra === "uctovnik" ? (uctovnici ?? []).join(",") : "", poExp.nacitane && exportFiltra === "nie" ? poExp.podpis : ""]);

  // Záložka mení len `stav` — hľadanie, mesiac a filtre z adresy ostávajú.
  function prepniZalozku(kluc: ZalozkaDokladov) {
    navigate({
      to: "/doklady",
      search: (prev: Record<string, unknown>) => ({ ...prev, stav: kluc }),
      replace: true,
    } as any);
  }

  async function zmenStav(ids: string[], stav: "new" | "processed") {
    if (!cid || !ids.length) return;
    setMenimStav(true);
    try {
      const v = await stavFn({ data: { company_id: cid, ids, stav } });
      if (stav === "processed") {
        if (v.zmenene)
          toast.success(
            v.zmenene === 1
              ? t("Doklad je spracovaný.")
              : t("Spracovaných dokladov: {n}.", { n: v.zmenene }),
          );
        if (v.preskocene.length)
          toast.warning(
            v.preskocene.length === 1
              ? t("Jeden doklad nemá sumu alebo dátum — otvorte ho a doplňte.")
              : t("{n} dokladov nemá sumu alebo dátum — otvorte ich a doplňte.", {
                  n: v.preskocene.length,
                }),
          );
      } else if (v.zmenene) {
        toast.success(t("Vrátené medzi nespracované."));
      }
      // Odznak Nespracované v menu počíta bločky v stave „new“.
      obnovPoctyMenu();
      refresh();
    } catch (e: any) {
      toast.error(e?.message ?? t("Zmena stavu sa nepodarila."));
    } finally {
      setMenimStav(false);
    }
  }

  // Karty po menách — bloček v CZK sa k eurám nepripočíta (D-20).
  const menyFirmy = useFormatMenyFirmy();
  const totals = useMemo(
    () => suctyBlockovPoMenach(rows, menyFirmy.domaca),
    [rows, menyFirmy.domaca],
  );

  function toggle(id: string) {
    // Práve exportovaný znova vybrať nejde — v Pohode by bol dvakrát.
    const r = rows.find((x: any) => x.id === id);
    if (r && poExp.zamknuty(r)) return;
    setSelected((prev) => {
      const s = new Set(prev);
      if (s.has(id)) s.delete(id);
      else s.add(id);
      return s;
    });
  }
  function toggleAll() {
    const moznost = rows.filter((r: any) => !poExp.zamknuty(r));
    setSelected((prev) => (prev.size && prev.size >= moznost.length ? new Set() : new Set(moznost.map((r) => r.id))));
  }

  /*
    Okno volieb exportu: „odovzdat“ (tlačidlo Odovzdať), „xml“ (XML pre Pohodu —
    predtým bez okna, teda bez dátumu zaúčtovania; Timotea 3. 12. 2026, FAK-681).
  */
  const [volbyExportu, setVolbyExportu] = useState<false | "odovzdat" | "xml">(false);
  // Či firma posiela položky bločkov — predvolená voľba „Exportovať položky dokladu".
  const [polozkyBlockovFirmy, setPolozkyBlockovFirmy] = useState(false);
  useEffect(() => {
    if (!volbyExportu || !cid) return;
    supabase
      .from("companies")
      .select("pohoda_polozky_blockov")
      .eq("id", cid)
      .maybeSingle()
      .then(({ data }) => setPolozkyBlockovFirmy(Boolean((data as any)?.pohoda_polozky_blockov)));
  }, [volbyExportu, cid]);
  /**
   * Export do Pohody: `zip` = pohoda.xml + CSV + skeny, `xml` = len pohoda.xml
   * (pri prelome rokov jeden súbor na rok).
   */
  async function handleExport(
    markExported: boolean,
    volby?: VolbyExportu,
    format: "xml" | "zip" = volby?.format ?? "zip",
  ) {
    if (!cid) return;
    const vyber = selected.size ? rows.filter((r) => selected.has(r.id)) : rows;
    const nesprac = vyber.filter((r) => r.status === "new").length;
    if (
      markExported &&
      nesprac > 0 &&
      !(await potvrd(
        nesprac === 1
          ? t("Jeden doklad je ešte nespracovaný. Odovzdať aj ten?")
          : t("{n} dokladov je ešte nespracovaných. Odovzdať aj tie?", { n: nesprac }),
      ))
    )
      return;
    setExporting(true);
    try {
      // Označené idú vždy (aj práve exportované); bez výberu sa práve exportované znova nebalia.
      const odoslane = selected.size
        ? Array.from(selected)
        : rows.filter((r: any) => !poExp.jePraveExportovany(r)).map((r) => r.id);
      const predtym = new Map(rows.map((r: any) => [r.id as string, r.exported_at ?? null]));
      // Závažné chyby export nezastavia — okno sa spýta „Exportovať aj tak“.
      const res = await exportSPotvrdenim(
        (potvrdene) =>
          exportFn({
            // Balí sa presne to, čo je na obrazovke — označené, inak celá záložka
            // vo vybranom mesiaci. Nie celý mesiac bez ohľadu na záložku.
            data: {
              company_id: cid,
              ids: odoslane,
              month: null,
              mark_exported: markExported,
              datum_zauctovania: volby?.datumZauctovania ?? null,
              aj_odovzdane: volby ? volby.ajOdovzdane : undefined,
              radenie: volby?.radenie ?? null,
              polozky: volby?.polozky ?? null,
              format,
              potvrdene_varovania: potvrdene,
            },
          }),
        t,
      );
      if (!res) return;
      const stiahni = (blob: Blob, nazov: string) => {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = nazov;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      };
      if (format === "xml") {
        for (const f of res.subory)
          stiahni(new Blob([f.xml], { type: "application/xml;charset=utf-8" }), f.fileName);
        toast.success(
          t("XML pre Pohodu: {n} dokladov", { n: res.v_xml }) +
            (res.subory.length > 1
              ? " " + t("v {n} súboroch podľa roka", { n: res.subory.length })
              : ""),
        );
        toastNeodovzdane(t, res.preskocene);
      } else {
        const bin = atob(res.base64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        stiahni(new Blob([bytes], { type: "application/zip" }), res.filename);
        if (!res.v_xml) {
          // Bez XML je ZIP pre Pohodu nepoužiteľný — povedať to nahlas, nie „Exportované“.
          toast.error(t("V ZIP-e nie je XML pre Pohodu — žiadny doklad neprešiel kontrolou"), {
            description: (res.preskocene ?? []).slice(0, 6).join(" · "),
            duration: 20000,
          });
        } else {
          toast.success(
            t("Exportované doklady: {n}", { n: res.count }) +
              (res.v_xml < res.count ? " · " + t("v XML pre Pohodu {n}", { n: res.v_xml }) : ""),
          );
          toastNeodovzdane(t, res.preskocene);
        }
      }
      if (markExported) {
        await poExp.zaznamenaj(odoslane, predtym);
        refresh();
      }
    } catch (e: any) {
      toast.error(e?.message ?? t("Export zlyhal"));
    } finally {
      setExporting(false);
    }
  }

  /** Excel z toho, čo je na obrazovke — v poradí, ako je zoznam zoradený. */
  async function stiahniExcelDokladov() {
    // Zoznam položky nenesie (zbytočne by vážil megabajty) — dotiahnu sa teraz.
    let r: any[];
    try {
      r = await sPolozkami("expense_documents", zoradene as any[]);
    } catch (e: any) {
      toast.error(e?.message ?? t("Nepodarilo sa"));
      return;
    }
    void stiahniExcel(
      await sFirmouAktivnej(`doklady-${new Date().toISOString().slice(0, 10)}.xlsx`),
      [
        {
          nazov: t("Doklady"),
          data: tabulka(r, [
            { nazov: t("Dátum"), hodnota: (x: any) => x.issue_date },
            { nazov: t("Dodávateľ"), hodnota: (x: any) => x.supplier_name },
            { nazov: t("IČO"), hodnota: (x: any) => x.supplier_ico },
            { nazov: t("IČ DPH"), hodnota: (x: any) => x.supplier_ic_dph },
            { nazov: t("Číslo"), hodnota: (x: any) => x.document_number },
            { nazov: t("Kategória"), hodnota: (x: any) => x.category },
            {
              nazov: t("Základ"),
              hodnota: (x: any) => (x.net_amount == null ? null : Number(x.net_amount)),
            },
            {
              nazov: t("DPH"),
              hodnota: (x: any) => (x.vat_amount == null ? null : Number(x.vat_amount)),
            },
            {
              nazov: t("Spolu"),
              hodnota: (x: any) => (x.total_amount == null ? null : Number(x.total_amount)),
            },
            // Rozpis DPH po sadzbách z `vat_breakdown` (starší doklad: jedna sadzba z hlavičky).
            ...stlpceRozpisuDph(r, (x: any) => rozpisBlocku(x), t),
            { nazov: t("Mena"), hodnota: (x: any) => x.currency },
            { nazov: t("Úhrada"), hodnota: (x: any) => uhradaSlovom(x.payment_method, t) },
            { nazov: t("Stav"), hodnota: (x: any) => t(STATUS_LABEL[x.status] ?? x.status) },
            { nazov: t("Predkontácia"), hodnota: (x: any) => x.pohoda_predkontacia },
            { nazov: t("Členenie DPH"), hodnota: (x: any) => x.pohoda_clenenie_dph },
            { nazov: t("KV DPH"), hodnota: (x: any) => x.kv_clenenie },
            { nazov: t("Zdroj"), hodnota: (x: any) => t(ZDROJ_DOKLADU[x.source] ?? x.source) },
          ]),
        },
        {
          nazov: t("Položky"),
          data: tabulka(
            r.flatMap((x: any) =>
              (Array.isArray(x.items) ? x.items : []).map((p: any) => ({
                doklad: x.document_number,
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
              {
                nazov: t("Jedn. cena"),
                hodnota: (x: any) => (x.p?.unit_price == null ? null : Number(x.p.unit_price)),
              },
              {
                nazov: t("Sadzba DPH"),
                hodnota: (x: any) => (x.p?.vat_rate == null ? null : Number(x.p.vat_rate)),
              },
              {
                nazov: t("Spolu"),
                hodnota: (x: any) => (x.p?.total == null ? null : Number(x.p.total)),
              },
            ],
          ),
        },
      ],
    );
  }

  async function del(id: string) {
    if (!(await potvrd(t("Presunúť doklad do koša? Do 90 dní sa dá obnoviť.")))) return;
    try {
      await deleteFn({ data: { id } });
      obnovPoctyMenu();
      refresh();
    } catch (e: any) {
      toast.error(e?.message ?? t("Zmazanie zlyhalo"));
    }
  }

  return (
    <>
      <NahladDokladuOkno
        okno={okno}
        idcka={zoradene.filter((r: any) => r.file_path).map((r: any) => r.id)}
        nacitaj={nacitajSubor}
        nazov={(id) => {
          const r: any = vsetkyRiadky.find((x: any) => x.id === id);
          return r
            ? [r.supplier_name, r.document_number].filter(Boolean).join(" · ") || t("Bloček")
            : null;
        }}
        onOtvorit={(id) => {
          posledny.zapamataj(id);
          navigate({ to: "/doklady/novy", search: { id } as any });
        }}
      />
      <PageHeader
        title={t("Bločky")}
        description={t(
          "Spracované bločky a výdavkové doklady. Nové najprv skontrolujete v Nespracovaných dokladoch.",
        )}
        action={
          <div className="flex flex-wrap items-center gap-2">
            {/* XML pre Pohodu je všade prvá voľba (Patrik 21. 11.). Po označení ho
                kreslí lišta HromadnaAkciaDokladov (prop xmlPohoda) — tu by bolo dvakrát. */}
            {selected.size === 0 && (
              <TlacidloXmlPohody
                pocet={0}
                onClick={() => setVolbyExportu("xml")}
                disabled={exporting || !rows.length}
                busy={exporting}
                title={t("Len pohoda.xml na import do Pohody, bez skenov (tie sú v ZIP-e)")}
              />
            )}
            <Link
              to="/importy/doklady"
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border border-border bg-card px-3 py-1.5 text-sm hover:bg-secondary"
            >
              <UploadIcon className="h-4 w-4" /> {t("Import z Doklado")}
            </Link>
            <button
              onClick={() => handleExport(false)}
              disabled={exporting || !rows.length}
              title={t("pohoda.xml, súpiska CSV a skeny dokladov")}
              className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-3 py-1.5 text-sm hover:bg-secondary disabled:opacity-50"
            >
              <Download className="h-4 w-4" /> ZIP{" "}
              {selected.size ? `(${selected.size})` : t("všetko")}
            </button>
            <button
              onClick={() => setVolbyExportu("odovzdat")}
              disabled={exporting || !rows.length || (!vObdobi && !bezMesiaca && !selected.size)}
              title={
                !rows.length
                  ? t("Vo filtri nie sú žiadne doklady na odovzdanie.")
                  : !vObdobi && !bezMesiaca && !selected.size
                    ? t(
                        "Vyberte obdobie alebo označte doklady — inak by sa za odovzdané označili všetky.",
                      )
                    : undefined
              }
              className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-sm font-semibold text-primary-foreground hover:bg-primary-hover disabled:opacity-50"
            >
              <Download className="h-4 w-4" /> {t("Odovzdať účtovníkovi")}
            </button>
            <Link
              to="/doklady/novy"
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md bg-primary px-3 py-1.5 text-sm font-semibold text-primary-foreground hover:bg-primary-hover"
            >
              <Plus className="h-4 w-4" /> {t("Nový doklad")}
            </Link>
            {/* Kôš a Excel sa používajú zriedka — patria do „⋯“. */}
            <HlavickaViac
              akcie={[
                { label: "Excel", icon: Download, onClick: stiahniExcelDokladov },
                { label: "Kôš", icon: Trash2, onClick: () => setKos(true) },
              ]}
            />
          </div>
        }
      />
      <PageBody>
        <div
          role="tablist"
          aria-label={t("Stav dokladov")}
          className="mb-4 flex flex-wrap gap-1 border-b border-border"
        >
          {/* Nespracované bločky majú vlastné miesto v Nespracovaných dokladoch;
              záložka ostáva len pre staré odkazy (?stav=nespracovane). */}
          {ZALOZKY_DOKLADOV.filter(
            (z) => z.kluc !== "nespracovane" || zalozka === "nespracovane",
          ).map((z) => (
            <button
              key={z.kluc}
              role="tab"
              aria-selected={zalozka === z.kluc}
              onClick={() => prepniZalozku(z.kluc)}
              className={`-mb-px inline-flex items-center gap-1.5 border-b-2 px-3 py-2 text-sm ${
                zalozka === z.kluc
                  ? "border-primary font-semibold text-foreground"
                  : "border-transparent text-muted-foreground hover:text-foreground"
              }`}
            >
              {t(z.nazov)}
              {z.kluc === "nespracovane" && nespracovanych ? (
                <span className="dk-pozor rounded-full px-1.5 text-xs font-semibold tabular-nums">
                  {nespracovanych}
                </span>
              ) : null}
            </button>
          ))}
        </div>

        {!bezMesiaca && nespracovanych ? (
          <Link
            to="/nespracovane"
            className="dk-pozor mb-4 flex items-center justify-between gap-3 rounded-lg border px-3 py-2 text-sm hover:brightness-[0.97]"
          >
            <span>{t(mnozne(nespracovanych, CAKAJUCE_BLOCKY), { n: nespracovanych })}</span>
            <span className="shrink-0 font-medium">{t("Otvoriť")} →</span>
          </Link>
        ) : null}

        {bezMesiaca && (
          <p className="mb-4 text-sm text-muted-foreground">
            {t(
              "Sem padne každý nový doklad — z appky, z webu aj naskenovaný. Skontrolujte ho a označte ako spracovaný; ukazujú sa tu nespracované zo všetkých mesiacov.",
            )}
          </p>
        )}

        <DocumentListToolbar
          lf={lf}
          previewToggle={bocny}
          // Vlastný stav dokladu len keď ho firma používa (inak je stĺpec prázdny).
          sortColumns={STLPCE_TRIEDENIA_DOKLADOV.filter(
            (s) => s.column !== "stav_id" || cis.stavy.length > 0,
          )}
          searchPlaceholder="Dodávateľ, IČO, číslo, suma…"
          filters={[
            // Jednotné poradie (filtre-dokladov.ts). Stav riešia záložky.
            // Nespracované ukazujú všetky dátumy — obdobie tam nemá zmysel.
            ...(bezMesiaca ? [] : [filterObdobia(["vystavenie", "nahratie"])]),
            filterZauctovania("zauct", !!uctovnici?.length),
            filterExportu(),
            // Historické kľúče: `stavPlatby` = párovanie, `platba` = spôsob úhrady.
            filterPlatby("stavPlatby"),
            filterUhrady("platba"),
            filterOvereniaFs(),
            ...filtreStavuAStitkov(cis.stavy, cis.stitky),
          ]}
          extra={
            <>
              <NastaveniaZoznamu
                nastavenia={zobrazenie}
                stlpce={STLPCE_DOKLADOV}
                aktualne={{
                  stav: zalozka,
                  podla: lf.filter("podla"),
                  obdobie_od: obdobieOd,
                  obdobie_do: obdobieDo,
                  hladaj,
                  platba,
                  stavPlatby: stavPlatbyFiltra,
                  export: exportFiltra,
                  zauct: zauctFiltra,
                }}
                pouzi={(h) => {
                  // Jedným zápisom do adresy — viac navigate po sebe by sa prepisovalo.
                  navigate({
                    to: ".",
                    replace: true,
                    search: (prev: Record<string, unknown>) => {
                      const n: Record<string, unknown> = { ...prev };
                      delete n.mesiac;
                      delete n.page;
                      if (h.stav && ZALOZKY_DOKLADOV.some((z) => z.kluc === h.stav))
                        n.stav = h.stav;
                      if (h.hladaj) n.q = h.hladaj;
                      else delete n.q;
                      const f: Record<string, string> = {
                        ...((prev.f as Record<string, string>) ?? {}),
                      };
                      delete f.mesiac;
                      // Staršie uložené filtre majú mesiac — preloží sa na obdobie.
                      const m = hraniceMesiacaBlockov(h.mesiac);
                      if (!h.obdobie_od && !h.obdobie_do && m) {
                        h = { ...h, obdobie_od: m.od, obdobie_do: m.do };
                      }
                      // Staršie uložené filtre tieto kľúče nemajú — vtedy sa zrušia.
                      for (const k of [
                        "platba",
                        "stavPlatby",
                        "export",
                        "zauct",
                        "podla",
                        "obdobie_od",
                        "obdobie_do",
                      ] as const) {
                        if (h[k]) f[k] = h[k];
                        else delete f[k];
                      }
                      n.f = f;
                      return n;
                    },
                  } as any);
                }}
              />
            </>
          }
        />

        <div className="mb-4 flex flex-wrap items-center gap-2">
          {/*
            Jednotná lišta po označení (ako vo všetkých zoznamoch dokladov):
            Vybrané: n · XML pre Pohodu · Hromadná akcia ▾ · akcie bločkov
            (Zaúčtovať, spracované/nespracované, …) · Vrátiť z Pohody · Zrušiť výber.
          */}
          {selected.size > 0 && (
            <span className="text-sm font-medium">{t("Vybrané: {n}", { n: selected.size })}</span>
          )}
          {/* HromadnaAkciaDokladov kreslí pred menu tlačidlo XML pre Pohodu (prvé). */}
          {selected.size > 0 && cid && (
            <HromadnaAkciaDokladov
              companyId={cid}
              agenda="doklad"
              ids={Array.from(selected)}
              onHotovo={() => void refresh(true)}
              pdfZip={() => void handleExport(false)}
              pdfZipNazov={t("Stiahnuť ZIP (skeny + XML)")}
              xmlPohoda={() => setVolbyExportu("xml")}
              zmazat={() => void zmazVybrane()}
            />
          )}
          {/* Zaúčtovať = predkontácia, členenie DPH a kategória (zauctujDokladyFn), ako v prijatých. */}
          {selected.size > 0 && (
            <button
              onClick={() => setPredkontaciaOkno(true)}
              className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-3 py-1.5 text-sm font-medium hover:bg-secondary disabled:opacity-50"
            >
              <BookCheck className="h-4 w-4" /> {t("Zaúčtovať")} ({selected.size})
            </button>
          )}
          {/* Návrh predkontácie a členenia od AI pre označené (ako v prijatých faktúrach). */}
          {selected.size > 0 && (
            <button
              onClick={() => setAiOkno(true)}
              disabled={selected.size > 50}
              title={selected.size > 50 ? t("Najviac 50 dokladov naraz") : undefined}
              className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-3 py-1.5 text-sm font-medium hover:bg-secondary disabled:opacity-50"
            >
              <Sparkles className="h-4 w-4" /> {t("Navrhnúť AI pre vybrané")}
            </button>
          )}
          {selected.size > 0 && (zalozka === "nespracovane" || zalozka === "spracovane") && (
            <button
              onClick={() =>
                zmenStav(Array.from(selected), zalozka === "nespracovane" ? "processed" : "new")
              }
              disabled={menimStav}
              className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-3 py-1.5 text-sm font-medium hover:bg-secondary disabled:opacity-50"
            >
              {zalozka === "nespracovane" ? (
                <>
                  <CheckCircle2 className="h-4 w-4 text-primary" /> {t("Označiť ako spracované")} (
                  {selected.size})
                </>
              ) : (
                <>
                  <Undo2 className="h-4 w-4" /> {t("Vrátiť medzi nespracované")} ({selected.size})
                </>
              )}
            </button>
          )}
          {selected.size > 0 && cid && (
            <SkontrolovaneHromadne
              companyId={cid}
              agenda="doklad"
              ids={vybraneNaKontroluIds}
              onHotovo={() => void refresh(true)}
              className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-3 py-1.5 text-sm font-medium hover:bg-secondary disabled:opacity-50"
            />
          )}
          {selected.size > 0 && cid && (
            <VyuctovanieZVyberu
              companyId={cid}
              druh="blocek"
              ids={Array.from(selected)}
              onHotovo={refresh}
            />
          )}
          {/* Úhrada faktúry nahratá ako bloček (METRO „ÚHRADA FAKTÚRY“) → k prijatej faktúre alebo do Iných dokladov. */}
          {selected.size > 0 && cid && (
            <BlocekUhradaHromadne
              companyId={cid}
              ids={Array.from(selected)}
              onHotovo={() => {
                setSelected(new Set());
                obnovPoctyMenu();
                void refresh();
              }}
            />
          )}
          {selected.size > 0 && program.inyProgram && (
            <button
              onClick={async () => {
                const odoslane = Array.from(selected);
                const predtym = new Map(rows.map((r: any) => [r.id as string, r.exported_at ?? null]));
                if (await program.spusti("doklad", odoslane)) {
                  await poExp.zaznamenaj(odoslane, predtym);
                  await refresh();
                }
              }}
              disabled={program.busy}
              title={t("Spracované doklady so zaúčtovaním; označia sa ako odovzdané")}
              className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-3 py-1.5 text-sm font-medium hover:bg-secondary disabled:opacity-50"
            >
              <Download className="h-4 w-4" />{" "}
              {t("Export pre {program}", { program: program.nazov })} ({selected.size})
            </button>
          )}
          {/* Vrátiť z Pohody — len keď sú medzi označenými odovzdané bločky. */}
          {vybraneOdovzdane.length > 0 && (
            <button
              onClick={() => void vratitVybraneZPohody()}
              disabled={vraciam}
              title={t("Odomkne odovzdané bločky na opravu; v Pohode ich treba zmazať ručne")}
              className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-3 py-1.5 text-sm font-medium hover:bg-secondary disabled:opacity-50"
            >
              <Undo2 className="h-4 w-4" />{" "}
              {t("Vrátiť z Pohody ({n})", { n: vybraneOdovzdane.length })}
            </button>
          )}
          {selected.size > 0 && (
            <button
              onClick={() => setSelected(new Set())}
              className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium text-muted-foreground hover:bg-secondary hover:text-foreground"
            >
              {t("Zrušiť výber")}
            </button>
          )}
          {volbyExportu ? (
            <VolbyExportuOkno
              key={volbyExportu}
              pocet={selected.size || rows.length}
              nazov={
                volbyExportu === "xml"
                  ? t("Bločky do Pohody (XML)")
                  : t("Bločky do Pohody — samotné XML na import, alebo ZIP so XML a skenmi")
              }
              ponukaPolozky={{ predvolene: polozkyBlockovFirmy }}
              ponukaFormat={volbyExportu !== "xml"}
              // „Označiť ako odovzdané“ je predvolene zapnuté aj pri XML pre Pohodu (Patrik 19. 12. 2026) —
              // inak si Faktero export nezapamätá a bloček ostane ako neodovzdaný (bager expres, nuu).
              // Bez výberu a bez obdobia by sa označili všetky bločky zo všetkých mesiacov — tam
              // predvolene nie (rovnaká poistka ako „Odovzdať účtovníkovi“).
              predvoleneOznacit={Boolean(vObdobi || bezMesiaca || selected.size)}
              onClose={() => setVolbyExportu(false)}
              onExport={(v) => handleExport(v.oznacit, volbyExportu === "xml" ? { ...v, format: "xml" } : v)}
            />
          ) : null}
        </div>

        <p className="mb-4 text-xs text-muted-foreground">
          {t("V balíku je")} <strong>{t("pohoda.xml")}</strong>{" "}
          {t(
            "na priamy import do Pohody, súpiska v CSV a naskenované doklady. Predkontáciu prijatých dokladov nastavíte v Účtovníctvo → Prepojenie s Pohodou.",
          )}
        </p>

        {/*
          Návrhy na spárovanie s platbami na účte. Hotovosť sa sem nedostane —
          v banke sa neobjaví. Nič sa nepáruje potichu, aj istá dvojica čaká na
          potvrdenie: zle priradený náklad sa v účtovníctve hľadá ťažko.
        */}
        <PoExportePas po={poExp} />
        <PasNavrhovPlatieb
          pocet={navrhyPrevodom.length}
          istych={navrhyPrevodom.filter((z: any) => z.istota === "auto").length}
          lenTieto={stavPlatbyFiltra === "navrh"}
          onLenTieto={(zapnut) => nastavFilterPlatby(zapnut ? "navrh" : "")}
          onSparujIste={sparujIste}
          nazovDokladov={t("dokladov")}
        />
        {/* Platby kartou a doklady bez uvedenej úhrady — bez ikonky v riadku, preto tu. */}
        {/*
          Pri desiatkach návrhov zaberal zoznam pol obrazovky — predvolene len
          tenký pás s počtom, zoznam sa rozbalí na požiadanie (ako pri faktúrach).
        */}
        {ostatneNavrhy.length > 0 && (
          <div className="mb-4 overflow-hidden rounded-lg border border-primary/40 bg-primary/5">
            <div className="flex flex-wrap items-center gap-2 pr-3">
              <button
                type="button"
                onClick={() => setKartyRozbalene((v) => !v)}
                aria-expanded={kartyRozbalene}
                className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-left text-sm hover:bg-primary/10"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <BodkaPlatby stav="navrh" className="h-2.5 w-2.5 shrink-0" />
                  <span className="min-w-0">
                    {t("Našli sme platby kartou k bločkom")} ({ostatneNavrhy.length})
                  </span>
                </span>
                <span className="ml-auto inline-flex items-center gap-1 text-xs font-medium text-primary">
                  {kartyRozbalene ? t("Skryť") : t("Zobraziť")}
                  <ChevronDown
                    className={`h-3.5 w-3.5 transition-transform ${kartyRozbalene ? "rotate-180" : ""}`}
                    aria-hidden="true"
                  />
                </span>
              </button>
              <button
                type="button"
                disabled={parujemVsetky || parujem != null}
                onClick={() => void sparujVsetkyKartou()}
                className="inline-flex h-7 items-center gap-1.5 rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-60"
              >
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                {parujemVsetky ? t("Párujem…") : t("Spárovať všetky nájdené")}
              </button>
            </div>
            {kartyRozbalene &&
              ostatneNavrhy.map((z) => (
                <div
                  key={z.transactionId}
                  className="flex flex-wrap items-center gap-3 border-t border-primary/20 px-4 py-3 text-sm"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">
                      {z.doklad?.supplier_name ?? t("Doklad")}{" "}
                      <span className="tabular-nums">
                        {z.doklad?.total_amount != null
                          ? formatujMenu(z.doklad.total_amount, z.doklad.currency ?? "EUR")
                          : ""}
                      </span>
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      {datumNaDoklade(z.pohyb?.booking_date)} ·{" "}
                      {z.dovody.map((x: string) => t(x)).join(" · ")}
                    </span>
                  </span>
                  {/* Pred potvrdením si treba bloček pozrieť — v bočnom náhľade, ak je zapnutý, inak v novej karte, aby zoznam návrhov ostal. */}
                  {z.expenseId && (
                    <button
                      onClick={() => {
                        const id = z.expenseId as string;
                        if (bocny.aktivny() && rows.some((x: any) => x.id === id))
                          bocny.setVybrany(id);
                        else
                          window.open(
                            `/doklady/novy?id=${encodeURIComponent(id)}`,
                            "_blank",
                            "noopener",
                          );
                      }}
                      className="rounded-md border border-border px-3 py-1.5 text-xs text-muted-foreground hover:text-foreground"
                    >
                      {t("Náhľad bločku")}
                    </button>
                  )}
                  <button
                    disabled={parujem === z.transactionId}
                    onClick={() => sparuj(z)}
                    className="rounded-md bg-primary/15 px-3 py-1.5 text-xs font-medium text-primary-hover disabled:opacity-60"
                  >
                    {z.istota === "auto" ? t("Spárovať") : t("Áno, patrí k sebe")}
                  </button>
                  <button
                    onClick={() =>
                      setNavrhy((n) => n.filter((i) => i.transactionId !== z.transactionId))
                    }
                    className="rounded-md border border-border px-3 py-1.5 text-xs text-muted-foreground"
                  >
                    {t("Nie")}
                  </button>
                </div>
              ))}
          </div>
        )}

        <div className="mb-4 grid grid-cols-3 gap-3">
          <SummaryCard label={t("Základ")} value={totals.net} />
          <SummaryCard label={t("DPH")} value={totals.vat} />
          <SummaryCard label={t("Celkom")} value={totals.total} highlight />
        </div>

        <SNahladom
          zapnuty={bocny.zapnuty}
          vybrany={bocny.vybrany}
          nazov={(() => {
            const r: any = rows.find((x: any) => x.id === bocny.vybrany);
            return r
              ? [r.supplier_name, r.document_number].filter(Boolean).join(" · ") || t("Bloček")
              : null;
          })()}
          nacitaj={nacitajSubor}
          onOtvorit={(id) => {
            posledny.zapamataj(id);
            navigate({ to: "/doklady/novy", search: { id } as any });
          }}
          onZavriet={() => bocny.setVybrany(null)}
        >
          {/* Na telefóne sú riadky samostatné karty (ako vo vystavených faktúrach) — rám zoznamu len pre tabuľku a prázdny stav. */}
          <TabulkaZoznamu
            className={`rounded-2xl ${!loading && rows.length > 0 ? "max-sm:overflow-visible max-sm:rounded-none max-sm:border-0 max-sm:bg-transparent" : ""}`}
            posuvClassName="max-sm:overflow-visible"
          >
            {loading ? (
              <div className="p-12 text-center text-sm text-muted-foreground">
                {t("Načítavam…")}
              </div>
            ) : rows.length === 0 ? (
              <div className="p-12 text-center text-sm text-muted-foreground">
                <FileText className="mx-auto mb-2 h-8 w-8 opacity-40" />
                {bezMesiaca
                  ? t("Všetko je spracované — žiadny doklad nečaká na kontrolu.")
                  : vObdobi
                    ? t("Vo vybranom období nie je žiadny doklad.")
                    : t("Zatiaľ tu nemáte žiadne doklady. Odfoťte blok alebo nahrajte fotku/PDF.")}
                <div className="mt-4 flex justify-center gap-2">
                  {bezMesiaca ? (
                    <button
                      type="button"
                      onClick={() => prepniZalozku("vsetky")}
                      className="rounded-md border border-border bg-card px-3 py-1.5 text-sm hover:bg-secondary"
                    >
                      {t("Zobraziť všetky doklady")}
                    </button>
                  ) : vObdobi ? (
                    <button
                      type="button"
                      onClick={zrusObdobie}
                      className="rounded-md border border-border bg-card px-3 py-1.5 text-sm hover:bg-secondary"
                    >
                      {t("Zobraziť všetky doklady")}
                    </button>
                  ) : (
                    <Link
                      to="/doklady/novy"
                      className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground"
                    >
                      <Camera className="h-4 w-4" /> {t("Skenovať doklad")}
                    </Link>
                  )}
                </div>
              </div>
            ) : (
              <>
                <div className="space-y-2 sm:hidden">
                  {postupne.viditelne.map((r) => (
                    <MobileListCard
                      key={r.id}
                      vybrane={selected.has(r.id)}
                      onVyber={poExp.zamknuty(r) ? undefined : () => toggle(r.id)}
                      vyberPopis={t("Vybrať riadok")}
                      ciel={{ to: "/doklady/novy", search: { id: r.id } as any }}
                      onClick={() => {
                        posledny.zapamataj(r.id);
                        navigate({ to: "/doklady/novy", search: { id: r.id } as any });
                      }}
                      title={
                        <span className="inline-flex flex-wrap items-center gap-x-1.5 gap-y-1">
                          {r.supplier_name ?? (
                            <span className="font-normal text-muted-foreground italic">
                              {t("bez názvu")}
                            </span>
                          )}
                          <OdovzdaneIkona kedy={r.exported_at} doklad={r} />
                          <OverenieFsIkona blocek={r} vysledok={overenieFs.get(r.id)} />
                          <StitokPoExporte po={poExp} id={r.id} />
                          <UhradaFakturyOdznak blocek={r} />
                          {r.locked_at ? (
                            <Lock
                              className="h-3.5 w-3.5 text-muted-foreground"
                              aria-label={t("Zamknutý doklad")}
                            />
                          ) : null}
                          {r.na_kontrolu_at ? (
                            <StavOdznak
                              ton="pozor"
                              maly
                              title={r.na_kontrolu_dovod ? String(r.na_kontrolu_dovod) : undefined}
                            >
                              {t("Na kontrolu")}
                            </StavOdznak>
                          ) : null}
                        </span>
                      }
                      subtitle={
                        [r.document_number, r.supplier_ico ? `${t("IČO")} ${r.supplier_ico}` : null]
                          .filter(Boolean)
                          .join(" · ") || undefined
                      }
                      status={
                        <span className="flex flex-col items-end gap-1">
                          {/* Ikonka platby mimo nadpisu — nadpis je odkaz na detail a klik by ho otvoril. */}
                          <span className="inline-flex items-center gap-1">
                            {ikonaPlatby(r)}
                            <StavOdznak
                              ton={tonStavu(STATUS_TON, stavNaZobrazenie(r))}
                              title={titleZauctovania(r, t)}
                            >
                              {t(STATUS_LABEL[stavNaZobrazenie(r)] ?? r.status)}
                            </StavOdznak>
                          </span>
                          <StavDokladuOdznak stav={stavPodlaId.get(r.stav_id)} />
                        </span>
                      }
                      meta={
                        <>
                          {datumNaDoklade(r.issue_date)}
                          {r.pohoda_predkontacia ? ` · ${r.pohoda_predkontacia}` : ""}
                          {r.status === "new" && chybajuceUdaje(r).length > 0 ? (
                            <span className="dk-text-pozor block truncate">
                              {t("Chýba: {polia}", {
                                polia: chybajuceUdaje(r)
                                  .map((x) => t(x))
                                  .join(", "),
                              })}
                            </span>
                          ) : null}
                        </>
                      }
                      amount={
                        r.total_amount != null ? formatujMenu(r.total_amount, r.currency) : "—"
                      }
                      actions={
                        <>
                          {r.status === "new" && daSaSpracovat(r) ? (
                            <button
                              onClick={() => zmenStav([r.id], "processed")}
                              disabled={menimStav}
                              className="mr-auto inline-flex items-center gap-1 rounded-md bg-primary/10 px-2 py-1 text-xs font-semibold text-primary-hover disabled:opacity-50"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" /> {t("Spracovať")}
                            </button>
                          ) : null}
                          {r.status === "processed" && (
                            <button
                              onClick={() => zmenStav([r.id], "new")}
                              disabled={menimStav}
                              aria-label={t("Vrátiť medzi nespracované")}
                              title={t("Vrátiť medzi nespracované")}
                              className="mr-auto rounded-md p-1.5 text-muted-foreground hover:bg-secondary disabled:opacity-50"
                            >
                              <Undo2 className="h-4 w-4" />
                            </button>
                          )}
                          {r.file_path && (
                            <TlacidloNahladu
                              popis={r.document_number}
                              onClick={() => okno.otvor(r.id)}
                            />
                          )}
                          {daSaPresunutMedziPrijate(r) && (
                            <button
                              onClick={() => doPrijatych(r)}
                              disabled={presuvam === r.id}
                              aria-label={t("Presunúť medzi prijaté faktúry")}
                              title={t("Presunúť medzi prijaté faktúry")}
                              className="rounded-md p-1.5 hover:bg-secondary disabled:opacity-50"
                            >
                              <FileInput className="h-4 w-4" />
                            </button>
                          )}
                          <button
                            onClick={() => del(r.id)}
                            aria-label={t("Zmazať")}
                            title={t("Zmazať")}
                            className="rounded-md p-1.5 hover:bg-destructive/10"
                          >
                            <Trash2 className="h-4 w-4 text-destructive" />
                          </button>
                        </>
                      }
                    />
                  ))}
                  {postupne.zarazka()}
                </div>
                <table className="w-full text-sm max-sm:hidden">
                  <thead className="bg-secondary/40 text-xs font-semibold whitespace-nowrap text-muted-foreground">
                    <tr>
                      <th className="w-8 px-3 py-2">
                        <input
                          type="checkbox"
                          aria-label={t("Vybrať všetko")}
                          checked={rows.length > 0 && selected.size > 0 && selected.size >= rows.filter((r: any) => !poExp.zamknuty(r)).length}
                          onChange={toggleAll}
                        />
                        <span className="sr-only">{t("Výber")}</span>
                      </th>
                      {je("datum") && (
                        <TriedenaHlavicka lf={lf} stlpec="issue_date" className="px-3 py-2 text-left">
                          {t("Dátum")}
                        </TriedenaHlavicka>
                      )}
                      <TriedenaHlavicka lf={lf} stlpec="supplier_name" className="px-3 py-2 text-left">
                        {t("Dodávateľ")}
                      </TriedenaHlavicka>
                      {je("cislo") && (
                        <TriedenaHlavicka lf={lf} stlpec="document_number" className="px-3 py-2 text-left">
                          {t("Číslo")}
                        </TriedenaHlavicka>
                      )}
                      {je("predkontacia") && (
                        <TriedenaHlavicka lf={lf} stlpec="pohoda_predkontacia" className="px-3 py-2 text-left">
                          {t("Účtovná položka")}
                        </TriedenaHlavicka>
                      )}
                      {stlpecStavDokladu && (
                        <TriedenaHlavicka lf={lf} stlpec="stav_id" className="px-3 py-2 text-left">
                          {t("Stav dokladu")}
                        </TriedenaHlavicka>
                      )}
                      {je("kategoria") && (
                        <TriedenaHlavicka lf={lf} stlpec="category" className="px-3 py-2 text-left">
                          {t("Kategória")}
                        </TriedenaHlavicka>
                      )}
                      {je("zaklad") && (
                        <TriedenaHlavicka
                          lf={lf}
                          stlpec="net_amount"
                          className="px-3 py-2 text-right"
                          zarovnanie="right"
                        >
                          {t("Základ")}
                        </TriedenaHlavicka>
                      )}
                      {je("dph") && (
                        <TriedenaHlavicka
                          lf={lf}
                          stlpec="vat_amount"
                          className="px-3 py-2 text-right"
                          zarovnanie="right"
                        >
                          {t("DPH")}
                        </TriedenaHlavicka>
                      )}
                      {je("celkom") && (
                        <TriedenaHlavicka
                          lf={lf}
                          stlpec="total_amount"
                          className="px-3 py-2 text-right"
                          zarovnanie="right"
                        >
                          {t("Celkom")}
                        </TriedenaHlavicka>
                      )}
                      {je("platba") && (
                        <TriedenaHlavicka lf={lf} stlpec="payment_method" className="px-3 py-2 text-left">
                          {t("Spôsob úhrady")}
                        </TriedenaHlavicka>
                      )}
                      <TriedenaHlavicka lf={lf} stlpec="status" className="px-3 py-2 text-left">
                        {t("Stav")}
                      </TriedenaHlavicka>
                      {je("zdroj") && (
                        <TriedenaHlavicka lf={lf} stlpec="source" className="px-3 py-2 text-left">
                          {t("Zdroj")}
                        </TriedenaHlavicka>
                      )}
                      {je("spracoval") && (
                        <th className="hidden px-3 py-2 text-left md:table-cell">
                          {t("Spracoval")}
                        </th>
                      )}
                      {je("ktoKedy") && (
                        <th className="px-3 py-2 text-left">{t("Nahral / Zaúčtoval")}</th>
                      )}
                      {je("uhrada") && (
                        <th className="px-3 py-2 text-left">{t("Úhrada z účtu")}</th>
                      )}
                      <th className="px-3 py-2">
                        <span className="sr-only">{t("Akcie")}</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {postupne.viditelne.map((r) => (
                      <tr
                        key={r.id}
                        {...posledny.riadok(r.id, bocny.zapnuty ? bocny.vybrany : null)}
                        data-nahlad-id={r.id}
                        {...klik(
                          { to: "/doklady/novy", search: { id: r.id } as any },
                          {
                            // Pri zapnutom náhľade vyberie riadok, inak otvorí detail; tlačidlá a výbery v riadku robia ďalej svoje.
                            naKlik: () => {
                              posledny.zapamataj(r.id);
                              if (bocny.aktivny()) bocny.setVybrany(r.id);
                              else navigate({ to: "/doklady/novy", search: { id: r.id } as any });
                            },
                          },
                        )}
                        className={`${TRIEDA_KLIK_RIADKU} border-t border-border ${posledny.riadok(r.id, bocny.zapnuty ? bocny.vybrany : null).className}`}
                      >
                        <td className="px-3 py-2">
                          <input
                            type="checkbox"
                            aria-label={t("Vybrať riadok")}
                            checked={selected.has(r.id)}
                            onChange={() => toggle(r.id)}
                            disabled={poExp.zamknuty(r)}
                            title={poExp.zamknuty(r) ? t("Práve exportované — znova exportovať sa nedá") : undefined}
                          />
                        </td>
                        {je("datum") && (
                          <td className="px-3 py-2 whitespace-nowrap">
                            {datumNaDoklade(r.issue_date)}
                          </td>
                        )}
                        <td className="min-w-[11rem] max-w-[20rem] whitespace-normal px-3 py-2">
                          <button
                            onClick={() => {
                              posledny.zapamataj(r.id);
                              // Zapnutý náhľad ukáže sken vedľa zoznamu, detail sa otvorí z neho.
                              if (bocny.aktivny()) bocny.setVybrany(r.id);
                              else navigate({ to: "/doklady/novy", search: { id: r.id } as any });
                            }}
                            className="text-left hover:underline"
                          >
                            {r.supplier_name ?? (
                              <span className="text-muted-foreground italic">{t("bez názvu")}</span>
                            )}
                          </button>
                          <span className="ml-1.5 inline-flex items-center gap-1 align-middle">
                            <OdovzdaneIkona kedy={r.exported_at} doklad={r} />
                            <OverenieFsIkona blocek={r} vysledok={overenieFs.get(r.id)} />
                            <StitokPoExporte po={poExp} id={r.id} />
                            {ikonaPlatby(r)}
                            <UhradaFakturyOdznak blocek={r} />
                          </span>
                          {r.supplier_ico ? (
                            <div className="text-xs text-muted-foreground">
                              {t("IČO")} {r.supplier_ico}
                            </div>
                          ) : null}
                          {r.stitky?.length ? (
                            <div className="mt-0.5 flex flex-wrap gap-1">
                              {r.stitky.map((stitok: string) => (
                                <span
                                  key={stitok}
                                  className="rounded-full bg-secondary px-1.5 text-[11px] text-muted-foreground"
                                >
                                  {stitok}
                                </span>
                              ))}
                            </div>
                          ) : null}
                          {r.status === "new" && chybajuceUdaje(r).length > 0 && (
                            <div className="dk-text-pozor text-xs">
                              {t("Chýba: {polia}", {
                                polia: chybajuceUdaje(r)
                                  .map((x) => t(x))
                                  .join(", "),
                              })}
                            </div>
                          )}
                        </td>
                        {je("cislo") && (
                          <td className="px-3 py-2">
                            <span className="cislo-dokladu">{r.document_number ?? "—"}</span>
                            {r.na_kontrolu_at ? (
                              <StavOdznak
                                ton="pozor"
                                maly
                                className="ml-1.5 align-middle"
                                title={
                                  r.na_kontrolu_dovod ? String(r.na_kontrolu_dovod) : undefined
                                }
                              >
                                {t("Na kontrolu")}
                              </StavOdznak>
                            ) : null}
                            {r.pohoda_predkontacia || r.pohoda_clenenie_dph || r.kv_clenenie ? (
                              <div
                                className="text-xs text-muted-foreground"
                                title={t("Predkontácia · členenie DPH · KV DPH pre Pohodu")}
                              >
                                {textZauctovania(
                                  r.pohoda_predkontacia,
                                  r.pohoda_clenenie_dph,
                                  r.kv_clenenie,
                                )}
                              </div>
                            ) : null}
                          </td>
                        )}
                        {je("predkontacia") && (
                          <td className="px-3 py-2">
                            {(() => {
                              const z = dovodZamku(r, cis.zamknuteDo);
                              return (
                                <VyberVRiadku
                                  ariaLabel={t("Účtovná položka dokladu {cislo}", {
                                    cislo: r.document_number ?? "",
                                  })}
                                  hodnota={r.pohoda_predkontacia}
                                  moznosti={moznostiPredkontacie(r.payment_method)}
                                  zamok={z ? t(NAZOV_ZAMKU[z]) : null}
                                  onVyber={(v) => zmenPredkontaciuRiadku(r.id, v)}
                                  pridatPredkontaciu={pridatPredkontaciu}
                                />
                              );
                            })()}
                            {textClenenia(r.pohoda_clenenie_dph, r.kv_clenenie) ? (
                              <div
                                className="mt-0.5 text-xs text-muted-foreground"
                                title={t("Členenie DPH · KV DPH")}
                              >
                                {textClenenia(r.pohoda_clenenie_dph, r.kv_clenenie)}
                              </div>
                            ) : null}
                          </td>
                        )}
                        {stlpecStavDokladu && (
                          <td className="px-3 py-2">
                            {cis.stavy.length ? (
                              <VyberStavuDokladu
                                kompaktny
                                tabulka="expense_documents"
                                id={r.id}
                                stavId={r.stav_id}
                                stavy={cis.stavy}
                                onZmena={(v) =>
                                  setRows((rs: any[]) =>
                                    rs.map((x) => (x.id === r.id ? { ...x, stav_id: v } : x)),
                                  )
                                }
                              />
                            ) : (
                              <StavDokladuOdznak stav={stavPodlaId.get(r.stav_id)} />
                            )}
                          </td>
                        )}
                        {je("kategoria") && (
                          <td className="px-3 py-2 text-xs text-muted-foreground">
                            {r.category ?? "—"}
                          </td>
                        )}
                        {je("zaklad") && (
                          <td className="px-3 py-2 text-right tabular-nums whitespace-nowrap">
                            {r.net_amount != null ? formatujCislo(r.net_amount) : "—"}
                          </td>
                        )}
                        {je("dph") && (
                          <td className="px-3 py-2 text-right tabular-nums whitespace-nowrap">
                            {r.vat_amount != null ? formatujCislo(r.vat_amount) : "—"}
                          </td>
                        )}
                        {je("celkom") && (
                          <td className="suma px-3 py-2 text-right">
                            {r.total_amount != null
                              ? formatujMenu(r.total_amount, r.currency)
                              : "—"}
                          </td>
                        )}
                        {je("platba") && (
                          <td
                            className="px-3 py-2 text-xs text-muted-foreground"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {/* Spôsob úhrady priamo v riadku — odovzdaný ani zamknutý doklad meniť nejde. */}
                            {!dovodZamku(r, cis.zamknuteDo) ? (
                              <select
                                aria-label={t("Spôsob úhrady dokladu {cislo}", {
                                  cislo: r.document_number ?? "",
                                })}
                                value={r.payment_method ?? ""}
                                onChange={(e) => void zmenPlatbuRiadku(r.id, e.target.value)}
                                className="rounded-md border border-input bg-background px-1.5 py-1 text-xs text-foreground"
                              >
                                <option value="">—</option>
                                <option value="hotovost">{t("hotovosť")}</option>
                                <option value="karta">{t("karta")}</option>
                                <option value="prevod">{t("prevod")}</option>
                              </select>
                            ) : (
                              t(
                                (
                                  {
                                    hotovost: "hotovosť",
                                    karta: "karta",
                                    prevod: "prevod",
                                  } as Record<string, string>
                                )[r.payment_method as string] ?? "—",
                              )
                            )}
                          </td>
                        )}
                        <td className="px-3 py-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <StavOdznak
                              ton={tonStavu(STATUS_TON, stavNaZobrazenie(r))}
                              title={
                                titleZauctovania(r, t) ??
                                (r.processed_at
                                  ? t("Spracované {datum}", {
                                      datum: new Date(r.processed_at).toLocaleDateString("sk-SK"),
                                    })
                                  : undefined)
                              }
                            >
                              {t(STATUS_LABEL[stavNaZobrazenie(r)] ?? r.status)}
                            </StavOdznak>
                            {r.locked_at ? (
                              <span title={t("Zamknutý doklad")} className="text-muted-foreground">
                                <Lock className="h-3.5 w-3.5" />
                              </span>
                            ) : null}
                            {sch.stavy[r.id] ? (
                              <span
                                className={`text-xs ${farbaOdznaku(sch.stavy[r.id].stav)}`}
                                title={t("Schvaľovanie")}
                              >
                                {t(sch.stavy[r.id].odznak)}
                              </span>
                            ) : null}
                            {r.status === "new" &&
                              (daSaSpracovat(r) ? (
                                <button
                                  onClick={() => zmenStav([r.id], "processed")}
                                  disabled={menimStav}
                                  className="inline-flex h-6 items-center gap-1 rounded-md border border-input bg-card px-2 text-xs font-semibold text-primary-hover hover:bg-accent disabled:opacity-50"
                                >
                                  <CheckCircle2 className="h-3.5 w-3.5" /> {t("Spracovať")}
                                </button>
                              ) : (
                                <button
                                  onClick={() => {
                                    posledny.zapamataj(r.id);
                                    navigate({ to: "/doklady/novy", search: { id: r.id } as any });
                                  }}
                                  className="rounded-md border border-border px-2 py-0.5 text-xs hover:bg-secondary"
                                >
                                  {t("Doplniť")}
                                </button>
                              ))}
                            {r.status === "processed" && (
                              <button
                                onClick={() => zmenStav([r.id], "new")}
                                disabled={menimStav}
                                title={t("Vrátiť medzi nespracované")}
                                className="rounded-md p-0.5 text-muted-foreground hover:bg-secondary disabled:opacity-50"
                              >
                                <Undo2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                        {je("zdroj") && (
                          <td className="px-3 py-2 text-xs text-muted-foreground">
                            {t(ZDROJ_DOKLADU[r.source] ?? r.source)}
                          </td>
                        )}
                        {je("spracoval") && (
                          <td className="hidden px-3 py-2 text-xs md:table-cell">
                            {(() => {
                              const sp = spracovanieDokladu(r, "doklad");
                              if (!sp) return <span className="text-muted-foreground">—</span>;
                              return (
                                <span className="block whitespace-nowrap">
                                  {menoSpracovatela(sp, mena) ?? (sp.kto ? t("kolega") : "—")}
                                  {sp.kedy ? (
                                    <span className="block text-muted-foreground">
                                      {new Date(sp.kedy).toLocaleString(lokalJazyka(jazyk), {
                                        dateStyle: "short",
                                        timeStyle: "short",
                                      })}
                                    </span>
                                  ) : null}
                                </span>
                              );
                            })()}
                          </td>
                        )}
                        {je("ktoKedy") && (
                          <td className="min-w-[12rem] px-3 py-2">
                            <KtoKedyBunka row={r} agenda="doklad" mena={mena} />
                          </td>
                        )}
                        {je("uhrada") && (
                          <td className="px-3 py-2 text-xs whitespace-nowrap">
                            {uhrady[r.id] ? (
                              <span className="inline-flex items-center gap-1.5">
                                <span className="dk-text-uspech">{uhrady[r.id].datum}</span>
                                <button
                                  onClick={() => rozparuj(r.id, uhrady[r.id].transactionId)}
                                  title={t("Zrušiť párovanie s platbou")}
                                  className="text-muted-foreground hover:underline"
                                >
                                  {t("zrušiť")}
                                </button>
                              </span>
                            ) : r.payment_method === "hotovost" ||
                              r.payment_method === "karta" ||
                              r.payment_method === "prevod" ? (
                              /*
                            Bez spárovanej platby aspoň spôsob úhrady — pri karte a prevode bola
                            pomlčka mätúca (vyzeralo to, že sa ukazuje len hotovosť).
                          */
                              <span className="text-muted-foreground">
                                {t(
                                  (
                                    {
                                      hotovost: "hotovosť",
                                      karta: "kartou",
                                      prevod: "prevodom",
                                    } as Record<string, string>
                                  )[r.payment_method],
                                )}
                              </span>
                            ) : (
                              <span className="text-muted-foreground">—</span>
                            )}
                          </td>
                        )}
                        <td className="px-3 py-2 text-right">
                          {r.file_path && (
                            /*
                          Pri zapnutom náhľade vedľa zoznamu (P-1006) sa sken ukáže tam,
                          inak v okne so šípkami na ďalší bloček (C1-3) — aj na telefóne.
                        */
                            <TlacidloNahladu
                              popis={r.document_number}
                              onClick={() =>
                                bocny.aktivny() ? bocny.setVybrany(r.id) : okno.otvor(r.id)
                              }
                            />
                          )}
                          {/* Bloček z pokladnice faktúrou nie je — presun sa ponúka len tomu, čo ňou byť môže. */}
                          {daSaPresunutMedziPrijate(r) && (
                            <button
                              onClick={() => doPrijatych(r)}
                              disabled={presuvam === r.id}
                              title={t("Presunúť medzi prijaté faktúry")}
                              className="rounded-md p-1.5 hover:bg-secondary disabled:opacity-50"
                            >
                              <FileInput className="h-4 w-4" />
                            </button>
                          )}
                          <button
                            onClick={() => del(r.id)}
                            title={t("Zmazať")}
                            className="rounded-md p-1.5 hover:bg-destructive/10"
                          >
                            <Trash2 className="h-4 w-4 text-destructive" />
                          </button>
                        </td>
                      </tr>
                    ))}
                    {postupne.zarazkaRiadok(100)}
                  </tbody>
                </table>
              </>
            )}
            {postupne.stranky()}
            {rows.length > 0 ? (
              /* Vybrané ukazuje lišta pod zoznamom (SuctovaListaVyberu); tu je celý
               vyfiltrovaný zoznam so základom a DPH, rovnako ako vo vystavených. */
              <SuctovaPatickaZoznamu
                nadpis={t("Spolu:")}
                suhrn={suhrnZPoloziek(
                  zoradene.map((r: any) => polozkaBlocku(r, !!uhrady[r.id])),
                )}
                doplnok={
                  <span title={t("Spracované a ešte neodovzdané do účtovníctva")}>
                    {t("Na export:")} <strong className="text-foreground">{naExport.length}</strong>
                    {naExport.length
                      ? ` · ${menyFirmy.formatSucty(
                          menyFirmy.sucty(
                            naExport,
                            (r: any) => Number(r.total_amount ?? 0),
                            (r: any) => r.currency,
                          ),
                        )}`
                      : ""}
                  </span>
                }
              />
            ) : null}
          </TabulkaZoznamu>
        </SNahladom>
        {kos && getActiveCompanyId() && (
          <KosDokladovOkno
            companyId={getActiveCompanyId()!}
            onClose={() => setKos(false)}
            onObnovene={refresh}
          />
        )}
        {predkontaciaOkno && getActiveCompanyId() && (
          <PredkontaciaDokladovOkno
            companyId={getActiveCompanyId()!}
            ids={Array.from(selected)}
            onClose={() => setPredkontaciaOkno(false)}
            onHotovo={refresh}
          />
        )}
        {aiOkno && getActiveCompanyId() && (
          <NavrhyAiOkno
            typ="doklad"
            companyId={getActiveCompanyId()!}
            ids={Array.from(selected).slice(0, 50)}
            onClose={() => setAiOkno(false)}
            onHotovo={refresh}
          />
        )}
        {/* Súčet označených bločkov (lišta drží spodok obrazovky). */}
        <SuctovaListaVyberu
          polozky={vybrane.map((r: any) => polozkaBlocku(r, !!uhrady[r.id]))}
          onZrusit={() => setSelected(new Set())}
        />
      </PageBody>
    </>
  );
}

function SummaryCard({
  label,
  value,
  highlight,
}: {
  label: string;
  value: Map<string, number>;
  highlight?: boolean;
}) {
  return (
    <div
      className={`min-w-0 rounded-xl border border-border p-3 sm:p-4 ${highlight ? "bg-primary/5" : "bg-card"}`}
    >
      <div className="text-xs text-muted-foreground">{label}</div>
      {/* Každá mena sa láme ako celok — „€“ sa na úzkej karte neodtrhne. */}
      <div className="suma mt-1 min-w-0 text-base sm:text-xl">
        <SuctyPoMenach sucty={value} />
      </div>
    </div>
  );
}
