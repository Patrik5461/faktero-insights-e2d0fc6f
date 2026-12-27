import { PoznamkaPolozky } from "@/components/faktero/PoznamkaPolozky";
import { KontaktNaFaktureSekcia, useKontaktNaFakture } from "@/components/faktero/KontaktNaFakture";
import { normalizuj } from "@/lib/faktero/hladanie-text";
import { VyberZoZoznamu } from "@/components/faktero/VyberZoZoznamu";
import { vsetkyRiadky } from "@/lib/faktero/strankovanie";
import { vsNaUlozenie } from "@/lib/faktero/variabilny-symbol";
import { UctovneNastaveniaFaktury } from "@/components/faktero/UctovneNastaveniaFaktury";
import { kvOpravnehoZPovodnej } from "@/lib/faktero/kv-urcenie";
import { datumPoDnoch, dniMedzi } from "@/lib/faktero/splatnost-dni";
import { RozpisDph } from "@/components/faktero/RozpisDph";
import { rozpisPodlaSadzieb } from "@/lib/faktero/rozpis-dph";
import { lokalJazyka, preloz } from "@/lib/i18n/jazyk";
import { useT } from "@/lib/i18n/useT";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import {
  nacitajPodkladyOstrej,
  predvyplnenieOstrejZoZalohy,
  type UpozornenieOstrej,
} from "@/lib/faktero/ostra-zo-zalohy";
import { PAYMENT_METHODS } from "@/lib/faktero/payment-method";
import { useEffect, useMemo, useRef, useState } from "react";
import { chybajuceUdajeFirmy } from "@/lib/faktero/udaje-firmy-na-fakture";
import { UpozornenieZapisVRegistri } from "@/components/faktero/ZapisVRegistri";
import {
  bezDatumov,
  nacitajRozpisanu,
  odlozRozpisanu,
  zahodRozpisanu,
} from "@/lib/faktero/rozpisana-faktura";
import { supabase } from "@/integrations/supabase/client";
import { getActiveCompanyId } from "@/lib/faktero/active-company";
import { nezuctovaneZalohyFn, type NezuctovanaZaloha } from "@/lib/faktero/zalohy-odberatela.functions";
import {
  JAZYKY_DOKLADU,
  UVOD_FAKTURY,
  jazykDokladu,
  jazykFirmyDokladov,
  jeJazykDokladu,
  jeUvodFaktury,
  predvolenyJazykFirmy,
  vyberJazykDokladu,
} from "@/lib/faktero/faktura-jazyk";
import { getPriceContext } from "@/lib/faktero/ceny.functions";
import {
  getSalesOrderForInvoice,
  markSalesOrderInvoiced,
} from "@/lib/faktero/sales-orders.functions";
import { riadkyZalohyZObjednavky, zadanieZalohy } from "@/lib/faktero/objednavky-odberatel";
import { cenaZPodkladov, type Podklady } from "@/lib/faktero/ceny";
import { PageHeader, PageBody } from "@/components/faktero/AppShell";
import {
  Trash2,
  Plus,
  Sparkles,
  Search,
  ChevronDown,
  ChevronUp,
  Package,
  Calendar,
  FileText,
  Loader2,
  Command,
  X,
  AlertTriangle,
  CreditCard,
  Link2,
  FileDown,
  Percent,
  Mail,
  Truck,
} from "lucide-react";
import { toast } from "sonner";
import { useZatvorNaEscape } from "@/hooks/useZatvorNaEscape";
import { useServerFn } from "@tanstack/react-start";
import { prepocitajClenenieFn } from "@/lib/faktero/clenenie-vystavenej.functions";
import { triggerEventFn } from "@/lib/faktero/email.functions";
import { aiParseInvoiceFn } from "@/lib/faktero/ai-invoice.functions";
import { ConstantSymbolCombobox } from "@/components/faktero/ConstantSymbolCombobox";
import { JobPicker } from "@/components/faktero/JobPicker";
import { DEFAULT_VAT_RATE } from "@/lib/faktero/vat-rates";
import { MENY, KROK_CENY, cenaZoSumySDph, formatujMenu } from "@/lib/faktero/mena";
import { druhPodlaTypuFaktury } from "@/lib/faktero/ciselne-rady";
import {
  CisloDokladuOdznak,
  MriezkaDokladu,
  PoleDokladu,
  SplatnostPole,
  VSTUP_DOKLADU,
  bunka,
} from "@/components/faktero/PoleDokladu";
import { VyberRadu } from "@/components/faktero/VyberRadu";
import { POPIS_DATUM_DPH, DatumDphOtaznik, DatumDphRozdiel } from "@/components/faktero/DatumDphInfo";
import { normalizujDatumDph, predvolenyDatumDph } from "@/lib/faktero/datum-dph";
import {
  koeficientZlavy,
  maZlavu,
  percentoZlavy,
  sumaZlavyDokladu,
  zakladRiadku,
  type TypZlavy,
} from "@/lib/faktero/zlavy";

import { useRezimDph, useMenaFirmy } from "@/lib/faktero/krajina-firmy";
import { PoznamkaRezimuDph } from "@/components/faktero/PoznamkaRezimuDph";
import { prepocitajFakturuFn } from "@/lib/faktero/kurzy.functions";
import {
  jeHotovost,
  prekrocenyStropHotovosti,
  zaokruhlenieDokladu,
  zaokruhlujeHotovost,
} from "@/lib/faktero/hotovost";
import { skontrolujDatumy, upravyNaVyber } from "@/lib/faktero/faktura-nalezitosti";
import { OverenieVies } from "@/components/faktero/OverenieVies";
import { SADZBY_EU, sadzbyStatu, zakladnaSadzbaStatu } from "@/lib/faktero/sadzby-eu";
import {
  chybaIcDphPreDodanieDoEu,
  rezimKuDnu,
  riadkySDphNeplatitela,
  sadzbaNovehoRiadku,
  sadzbyRezimu,
  zakladnaSadzbaRezimu,
} from "@/lib/faktero/dph-rezim";
import { VyberDruhuPdp } from "@/components/faktero/VyberDruhuPdp";
import {
  druhPlneniaZPoloziek,
  klucNavrhu,
  navrhRezimuDph,
  poliaZNavrhu,
  sedisNavrhom,
  type NavrhRezimu,
} from "@/lib/faktero/rezim-odberatela";
import { historickeSadzby, zoradSadzby } from "@/lib/faktero/vat-rates";
import { CustomerSearch } from "@/components/faktero/OdberatelPicker";
import { EfakturaOdznak, useEfakturaOdberatela } from "@/components/faktero/EfakturaOdberatela";
import { PreddefinovanaPoznamka } from "@/components/faktero/PreddefinovanaPoznamka";
import { UpozornenieObjednavky } from "@/components/faktero/PovinnaObjednavka";
import { vlozDoPoznamky } from "@/lib/faktero/preddefinovane-poznamky";
import { VyberUctu } from "@/components/faktero/banka/VyberUctu";
import { ColneUdajePolozky } from "@/components/faktero/ColneUdajePolozky";
import { colneUdajeNaZapis } from "@/lib/faktero/colny-kod";
import {
  riadkyNaZapis,
  sumaFormulara,
  sumaNaZobrazenie,
  znamienkoFormulara,
  znamienkoZobrazenia,
} from "@/lib/faktero/dobropis-zobrazenie";
import { riadokNaZapis, sumyFormulara, sumyNaZapis } from "@/lib/faktero/faktura-formular-sumy";
import { datumNaDoklade, uvodOpravnehoDokladu } from "@/lib/faktero/faktura-jazyk";
import { dnesBratislava, posunDni } from "@/lib/faktero/datum-vystavenia";
import { sOpakovanimPriKoliziiCisla } from "@/lib/faktero/kolizia-cisla";
import { textRezimuDe } from "@/lib/faktero/rezim-texty-de";
import { textRezimuCz } from "@/lib/faktero/rezim-texty-cz";
export const Route = createFileRoute("/_authenticated/faktury/nova")({
  head: ({ match }) => ({ meta: [{ title: preloz(match.context.jazyk, "Nová faktúra — Faktero") }] }),
  /**
   * `supplier_hint` a `total_hint` posiela skener dokladov. Bez nich by sa po
   * naskenovaní otvoril prázdny formulár a celé ťaženie by vyšlo nazmar.
   */
  validateSearch: (
    s: Record<string, unknown>,
  ): {
    type?: "proforma" | "credit_note" | "debit_note";
    supplier_hint?: string;
    total_hint?: string;
    /** Faktúra vystavovaná z prijatej objednávky. */
    sales_order?: string;
    /**
     * Zálohová faktúra z objednávky: „30%“ (percento zo základu) alebo „500“
     * (suma s DPH) — z tlačidla „Vystaviť zálohovú faktúru“ na detaile objednávky.
     */
    zaloha?: string;
    /** Dobropis k tejto faktúre — z tlačidla „Vystaviť dobropis“ na detaile. */
    opravuje?: string;
    /** Ostrá faktúra zo zálohovej faktúry alebo daňového dokladu k platbe (ich id). */
    zo_zalohy?: string;
  } => ({
    zo_zalohy: typeof s.zo_zalohy === "string" && /^[0-9a-f-]{36}$/i.test(s.zo_zalohy) ? s.zo_zalohy : undefined,
    opravuje: typeof s.opravuje === "string" && /^[0-9a-f-]{36}$/i.test(s.opravuje) ? s.opravuje : undefined,
    sales_order:
      typeof s.sales_order === "string" && /^[0-9a-f-]{36}$/i.test(s.sales_order) ? s.sales_order : undefined,
    zaloha:
      (typeof s.zaloha === "string" || typeof s.zaloha === "number") && String(s.zaloha).trim()
        ? String(s.zaloha)
        : undefined,
    type: (s.type === "proforma" || s.type === "credit_note" || s.type === "debit_note" ? s.type : undefined) as
      "proforma" | "credit_note" | "debit_note" | undefined,
    supplier_hint:
      typeof s.supplier_hint === "string" && s.supplier_hint.trim() ? s.supplier_hint : undefined,
    // Router si číselný parameter sám prevedie na number, takže "42.50" sem
    // nepríde ako reťazec — kontrola na typ string by sumu ticho zahodila.
    total_hint:
      (typeof s.total_hint === "string" || typeof s.total_hint === "number") &&
      Number.isFinite(Number(s.total_hint))
        ? String(s.total_hint)
        : undefined,
  }),
  component: NewInvoice,
});

type Item = {
  name: string;
  description?: string;
  quantity: number;
  unit: string;
  unit_price: number;
  vat_rate: number;
  /** Zľava tohto riadku v percentách; jednotková cena ostáva pôvodná. */
  discount_percent?: number;
  product_id?: string | null;
  stock_item_id?: string | null;
  /** Položka prijatej objednávky, ktorú riadok vybavuje (párovanie podľa id, nie názvu). */
  sales_order_item_id?: string | null;
  /**
   * Prenesenie daňovej povinnosti len na túto položku (zmiešaná faktúra —
   * napr. železo podľa § 69 ods. 12 bez DPH, montáž s DPH).
   */
  prenesenie?: boolean;
  /** Colný kód (KN), krajina pôvodu a hmotnosť — pre vývoz mimo EÚ a Intrastat. */
  colny_kod?: string | null;
  krajina_povodu?: string | null;
  hmotnost_kg?: string | number | null;
  // UI hints (not persisted):
  _track_stock?: boolean;
  _available?: number;
  _sku?: string | null;
  /** Prečo je cena taká, aká je — „Zľava odberateľa 10 %". */
  _dovod?: string;
  /** Základná cena z katalógu, aby sa dala ukázať preškrtnutá. */
  _zakladna?: number;
  /** Cenu prepísal používateľ ručne — cenník ju už prepisovať nesmie. */
  _cena_rucne?: boolean;
  /** Sadzbu vybral človek — režim krajiny ju už neprepíše. */
  _dph_rucne?: boolean;
};
const EMPTY_ITEM: Item = {
  name: "",
  quantity: 1,
  unit: "ks",
  unit_price: 0,
  vat_rate: DEFAULT_VAT_RATE,
  discount_percent: 0,
};

type StockMeta = {
  stock_item_id: string;
  colny_kod?: string | null;
  krajina_povodu?: string | null;
  hmotnost_kg?: number | null;
  track_stock: boolean;
  available: number;
  sku: string | null;
};

/**
 * Predpona klávesových skratiek — „⌘“ na Macu/iPade, inde „Ctrl+“.
 * Zisťuje sa až v prehliadači, aby sa vykreslenie zo servera nelíšilo od klienta.
 */
function useModKlaves(): string {
  const [mod, setMod] = useState("Ctrl+");
  useEffect(() => {
    const p = navigator.platform || navigator.userAgent || "";
    if (/Mac|iPhone|iPad|iPod/i.test(p)) setMod("⌘");
  }, []);
  return mod;
}

function NewInvoice() {
  const { t, jazyk } = useT();
  const mena = useMenaFirmy();
  const mod = useModKlaves();
  const navigate = useNavigate();
  const search = Route.useSearch();
  const triggerEvt = useServerFn(triggerEventFn);
  const aiParse = useServerFn(aiParseInvoiceFn);
  const prepocitaj = useServerFn(prepocitajFakturuFn);
  const prepocitajClenenie = useServerFn(prepocitajClenenieFn);
  /* „Vystavil“, telefón a e-mail v pätičke — mení len správca firmy. */
  const kontaktNaFakture = useKontaktNaFakture(getActiveCompanyId());
  /* Sadzby DPH vyplývajú z krajiny registrácie firmy, nenastavujú sa ručne. */
  const rezimFirmyDph = useRezimDph();
  const krajina = rezimFirmyDph.krajina;
  /* Česká firma: upozornenie na režim cituje zákon 235/2004 Sb., nie slovenský. */
  const czFirma = krajina === "CZ";
  const [customers, setCustomers] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [stockByProduct, setStockByProduct] = useState<Record<string, StockMeta>>({});
  const [warehouseName, setWarehouseName] = useState<string>("");
  const [company, setCompany] = useState<any>(null);
  /* Firma pre predvolený jazyk dokladu — kým sa nenačíta, rozhoduje krajina. */
  const firmaJazyka = company ?? { country: krajina };
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [aiPrompt, setAiPrompt] = useState("");
  const [aiLoading, setAiLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  /*
    Dátum daňovej povinnosti: kým ho používateľ nezmení (null), nasleduje
    predvolený deň — DUZP, pri dobropise/ťarchopise dátum vystavenia.
  */
  const [datumDphRucne, setDatumDphRucne] = useState<string | null>(null);
  const [form, setForm] = useState({
    type: (search.type ?? "regular") as "regular" | "proforma" | "credit_note" | "debit_note",
    customer_id: "",
    issue_date: dnesBratislava(),
    delivery_date: dnesBratislava(),
    due_date: posunDni(dnesBratislava(), 14),
    variable_symbol: "",
    constant_symbol: "",
    specific_symbol: "",
    order_number: "",
    currency: "EUR",
    payment_method: "bank_transfer",
    /** Účet, na ktorý majú prísť peniaze; prázdny = predvolený účet firmy. */
    payment_account_id: "" as string,
    delivery_method: "",
    rounding_mode: "per_document" as "per_item" | "per_document" | "retail",
    reverse_charge: false,
    reverse_charge_type: "" as "" | "domestic_69" | "eu_b2b" | "export",
    /* Písmeno § 69 ods. 12 (CZ § 92b–92f) — doklad podľa neho vytlačí celé ustanovenie. */
    pdp_druh: "" as string,
    /* Súhrnný výkaz potrebuje vedieť, čo sa do EÚ dodalo — z položiek to nevyplýva. */
    eu_plnenie: "tovar" as "tovar" | "sluzba" | "trojstranny",
    /* Predaj spotrebiteľovi v EÚ — daň sa odvádza cez OSS sadzbou jeho štátu. */
    oss: false,
    oss_country: "",
    /* Úprava zdaňovania prirážky — cestovné kancelárie a použitý tovar. */
    osobitna_uprava: "",
    /* DE: upozornenie na úschovu 2 roky (§ 14 Abs. 4 Nr. 9 UStG) — stavba/pozemok pre súkromnú osobu. */
    de_hinweis_aufbewahrung: false,
    /* Jazyk PDF dokladu; predvolí sa z odberateľa, inak z firmy (vyberJazykDokladu). */
    language: predvolenyJazykFirmy(krajina) as string,
    advance_invoice_id: "" as string | "",
    opravuje_fakturu_id: "" as string | "",
    advance_amount: 0,
    job_id: "",
    notes: "",
    /* Predvyplnený úvod („Fakturujeme Vám“) — s jazykom dokladu sa vymení, kým ho nikto neprepíše. */
    intro_note: UVOD_FAKTURY.sk,
    /* Zľava na celý doklad — percento alebo pevná suma bez DPH. */
    discount_type: "" as "" | TypZlavy,
    discount_value: 0,
    /* Číselný rad, z ktorého sa vezme číslo. Prázdny = predvolený pre druh. */
    number_series_id: "",
    /* Faktúra slúži zároveň ako dodací list — iný nadpis v PDF a podpisy prevzatia. */
    dodaci_list: false,
    /* Pečiatka a podpis v PDF; null = podľa nastavenia firmy. */
    zobrazit_peciatku: null as boolean | null,
    /* Účtovné nastavenia — prázdne = predvolené (pravidlo automatického účtovania, inak kód firmy). */
    predkontacia: "",
    clenenie: "",
    kv: "",
  });
  /*
    Postavenie k DPH k dňu dodania (DUZP, inak vystavenia): pri spätnej
    registrácii (`vat_payer_od`) je faktúra s DUZP pred týmto dňom faktúrou
    neplatiteľa (len 0 %). Zmena DUZP cez hranicu prepočíta sadzby riadkov,
    ktorých sa človek nedotkol (efekt nižšie sleduje `rezim.platitel`).
  */
  const rezim = useMemo(
    () => rezimKuDnu(rezimFirmyDph, form.delivery_date || form.issue_date),
    [rezimFirmyDph, form.delivery_date, form.issue_date],
  );
  /* Zálohová faktúra nie je daňový doklad — dátum daňovej povinnosti nemá. */
  const predvolenyDph =
    form.type === "proforma"
      ? null
      : predvolenyDatumDph(
          {
            type: form.type,
            issue_date: form.issue_date || null,
            delivery_date: form.delivery_date || null,
            opravuje_fakturu_id: form.opravuje_fakturu_id || null,
          },
          "vystavena",
        );
  const datumDph = form.type === "proforma" ? "" : (datumDphRucne ?? predvolenyDph ?? "");
  /* Čo sa má stať po vystavení — „Vystaviť a stiahnuť PDF“ / „… a odoslať e-mailom“. */
  const poVystaveniRef = useRef<"" | "pdf" | "email">("");
  /*
    Id novej faktúry pre všetky pokusy o uloženie z tohto formulára.

    Hlavička a položky sa zapisujú zvlášť. Keď vypadla sieť medzi nimi (alebo
    sa hlavička zapísala, len odpoveď nedošla), ostala vystavená faktúra bez
    položiek a ďalší klik na „Vystaviť“ založil druhú s ďalším číslom. Opakovaný
    pokus preto nájde tú istú hlavičku podľa id a len ju dokončí.
  */
  const idNovejFakturyRef = useRef<string | null>(null);
  /* Predvolený text nad položkami z nastavení firmy (napr. „Fakturujeme vám:“). */
  const uvodFirmyRef = useRef<string>("");
  /* Jazyk dokladu zvolený ručne alebo z opravovanej faktúry — pozri efekt jazyka odberateľa. */
  const jazykPevnyRef = useRef(false);
  const jazykOdberatelaRef = useRef<string>("");
  /*
    Krajina firmy dobehne až po načítaní. Prvé vykreslenie preto nesie
    slovenskú predvolenú sadzbu a českej firme by v položke ostalo 23 % —
    sadzba, ktorú vôbec neuplatňuje. Riadky, ktorých sa človek nedotkol, sa
    prepnú na základnú sadzbu jeho krajiny; ručne vybranú sadzbu neprepisujeme.
  */
  /*
    Písmeno § 69 ods. 12 z poslednej faktúry s prenesením — firma zvyčajne
    prenáša stále to isté plnenie (stavebné práce), nech ho nevyberá zakaždým.
  */
  const poslednyDruhPdp = useRef("");
  useEffect(() => {
    const cid = getActiveCompanyId();
    if (!cid) return;
    void supabase
      .from("invoices")
      .select("*")
      .eq("company_id", cid)
      .not("pdp_druh" as any, "is", null)
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .limit(1)
      .then(({ data }) => {
        poslednyDruhPdp.current = String((data?.[0] as any)?.pdp_druh ?? "");
      });
  }, []);
  const [items, setItems] = useState<Item[]>(() => {
    // Predvyplnenie zo skenera dokladov. Suma ide ako jedna položka za 1 ks —
    // rozpis položiek z dokladu nemáme, len celkovú sumu.
    const total = Number(search.total_hint);
    if (!search.supplier_hint && !Number.isFinite(total)) return [{ ...EMPTY_ITEM }];
    return [
      {
        ...EMPTY_ITEM,
        name: search.supplier_hint ? `Doklad — ${search.supplier_hint}` : "Naskenovaný doklad",
        unit_price: Number.isFinite(total) ? total : 0,
      },
    ];
  });
  /*
    Rozpísaná faktúra prežije vypršané prihlásenie aj zatvorenú kartu.
    Len pri čistej novej faktúre — dobropis k faktúre, faktúra z objednávky
    či zo skenera majú svoje predvyplnenie a staré údaje by ho prepísali.
  */
  const odkladat =
    !search.opravuje && !search.sales_order && !search.zo_zalohy && !search.supplier_hint && !search.total_hint;
  useEffect(() => {
    if (!odkladat) return;
    const d = nacitajRozpisanu<typeof form, Item>(getActiveCompanyId(), form.type);
    if (!d) return;
    const cas = new Date(d.ulozene).toLocaleString(lokalJazyka(jazyk), {
      day: "numeric",
      month: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
    toast(t("Máte rozpísanú faktúru z {cas}.", { cas }), {
      id: "rozpisana-faktura",
      duration: 60000,
      action: {
        label: t("Obnoviť"),
        onClick: () => {
          setForm((f) => ({ ...f, ...bezDatumov(d.form) }));
          if (d.items.length) setItems(d.items);
        },
      },
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!odkladat || submitting) return;
    const h = setTimeout(() => odlozRozpisanu(getActiveCompanyId(), form.type, form, items), 500);
    return () => clearTimeout(h);
  }, [form, items, odkladat, submitting]);

  /* Pri predaji do EÚ cez OSS sa účtuje sadzbami štátu zákazníka. */
  const sadzbyPolozky = zoradSadzby(
    form.oss && form.oss_country ? sadzbyStatu(form.oss_country) : sadzbyRezimu(rezim),
  );
  /*
    Historické sadzby patria do zoznamu zvlášť: faktúra k zálohovej faktúre
    z minulého roka alebo dodávka spred zmeny zákona nesie sadzbu, ktorá vtedy
    platila. Pri OSS sa neponúkajú — tam rozhoduje štát zákazníka.
  */
  const historickeSadzbyDokladu = useMemo(
    () =>
      form.oss && form.oss_country
        ? []
        : historickeSadzby(rezim.krajina, form.delivery_date || form.issue_date).filter(
            (h) => !sadzbyPolozky.includes(h.sadzba),
          ),
    [form.oss, form.oss_country, rezim.krajina, form.delivery_date, form.issue_date, sadzbyPolozky],
  );
  /**
    Základná sadzba, ktorú má dostať riadok, ktorého sa človek nedotkol.
    Pri OSS je to sadzba štátu spotreby — inak by na faktúre do Rakúska
    ostalo slovenských 23 %, hoci sa má odviesť rakúskych 20 %.
  */
  const zakladnaSadzba =
    form.oss && form.oss_country ? zakladnaSadzbaStatu(form.oss_country) : zakladnaSadzbaRezimu(rezim);
  /* Skratka ⌘I visí na listeneri bez závislostí, tak jej sadzbu podávam cez ref. */
  const sadzbaRef = useRef(zakladnaSadzba);
  sadzbaRef.current = zakladnaSadzba;
  /** Sadzba riadku z cenníka, AI alebo kópie — neplatiteľ vždy 0 %, pri OSS sadzba štátu. */
  const sadzbaVlozenehoRiadku = (sadzbaProduktu: unknown) =>
    sadzbaNovehoRiadku(rezim, {
      ossKrajina: form.oss && form.oss_country ? form.oss_country : null,
      sadzbaProduktu: sadzbaProduktu == null || sadzbaProduktu === "" ? null : Number(sadzbaProduktu),
      den: form.delivery_date || form.issue_date,
    });
  useEffect(() => {
    setItems((rs) =>
      rs.some((r) => !r._dph_rucne && r.vat_rate !== zakladnaSadzba)
        ? rs.map((r) => (r._dph_rucne ? r : { ...r, vat_rate: zakladnaSadzba }))
        : rs,
    );
  }, [krajina, rezim.platitel, form.oss, form.oss_country]);

  const [pickerOpen, setPickerOpen] = useState<null | "copy" | "advance" | "opravuje">(null);

  /**
   * Podklady cenníka pre tohto odberateľa a tento dátum. Načítajú sa raz na
   * doklad; cenu každého riadku počíta formulár sám cez `cenaZPodkladov`.
   */
  const [podklady, setPodklady] = useState<(Podklady & { maCennik: boolean }) | null>(null);

  /**
   * Faktúra z prijatej objednávky. Prenesú sa len množstvá, ktoré ešte
   * zostávajú vybaviť — inak by sa pri druhej faktúre z tej istej objednávky
   * vyfakturovalo druhýkrát to isté.
   */
  const nacitajObjednavku = useServerFn(getSalesOrderForInvoice);
  const oznacVyfakturovane = useServerFn(markSalesOrderInvoiced);
  const [objednavka, setObjednavka] = useState<any>(null);

  useEffect(() => {
    const cid = getActiveCompanyId();
    if (!cid || !search.sales_order) return;
    nacitajObjednavku({ data: { company_id: cid, id: search.sales_order } })
      .then((o: any) => {
        setObjednavka(o);
        if (!o.polozky?.length) {
          toast.error(t("Objednávka je už celá vyfakturovaná."));
          return;
        }
        // Zálohová faktúra z objednávky — riadky po sadzbách DPH zo zostatku
        // objednávky. Vybavenie neposúva (počíta sa len ostrá faktúra).
        const zadanie = search.type === "proforma" ? zadanieZalohy(search.zaloha) : null;
        const riadkyZalohy = zadanie
          ? riadkyZalohyZObjednavky(
              o.vsetky_polozky ?? [],
              zadanie,
              o.order_number,
              "percento" in zadanie
                ? t("Záloha {p} % k objednávke {cislo}", { p: String(zadanie.percento), cislo: o.order_number })
                : t("Záloha k objednávke {cislo}", { cislo: o.order_number }),
            )
          : [];
        setForm((f) => ({
          ...f,
          customer_id: o.customer_id ?? f.customer_id,
          order_number: o.customer_order_number ?? o.order_number ?? f.order_number,
          job_id: o.job_id ?? f.job_id,
          currency: o.currency ?? f.currency,
        }));
        if (riadkyZalohy.length) {
          setItems(
            riadkyZalohy.map((r) => ({
              ...EMPTY_ITEM,
              ...r,
              vat_rate: rezim.platitel ? r.vat_rate : 0,
              _cena_rucne: true,
            })),
          );
          return;
        }
        setItems(
          o.polozky.map((p: any) => ({
            ...EMPTY_ITEM,
            name: p.name,
            description: p.description ?? "",
            quantity: Number(p.quantity),
            unit: p.unit ?? "ks",
            unit_price: Number(p.unit_price),
            // Neplatiteľ DPH nevyčísľuje, aj keď ju objednávka nesie.
            vat_rate: rezim.platitel ? Number(p.vat_rate) : 0,
            product_id: p.product_id ?? null,
            stock_item_id: p.stock_item_id ?? null,
            sales_order_item_id: p.sales_order_item_id ?? null,
            // Ceny dohodnuté v objednávke sa cenníkom neprepisujú.
            _cena_rucne: true,
          })),
        );
      })
      .catch((e: any) => toast.error(e?.message ?? t("Objednávku sa nepodarilo načítať")));
  }, [search.sales_order, search.zaloha, nacitajObjednavku]);

  /*
    Dobropis z detailu faktúry: odberateľ, mena, režim DPH, väzba na faktúru a
    položky pôvodnej faktúry. Človek potom len zmaže, čo sa nevracia. Vo
    formulári sú množstvá kladné, záporné sa z nich stanú až pri zápise
    (`riadkyNaZapis`) — kladný dobropis by eFaktúra poslala ako ťarchopis.
  */
  const [opravujeCislo, setOpravujeCislo] = useState("");
  /** Číslo, ktoré doklad dostane — odznak v hlavičke karty Základné údaje. */
  const [cisloNahlad, setCisloNahlad] = useState<string | null>(null);
  const [hladajOpravovanu, setHladajOpravovanu] = useState("");
  const [hladamOpravovanu, setHladamOpravovanu] = useState(false);

  async function predvyplnDobropis(
    invoiceId: string,
    sPolozkami: boolean,
    druh: "credit_note" | "debit_note" = "credit_note",
  ) {
    // Ťarchopis nesie len zvýšenie ceny — položky pôvodnej faktúry sa nekopírujú.
    const tarchopis = druh === "debit_note";
    // Opravný doklad preberá režim opravovanej faktúry — návrh podľa odberateľa ho nemení.
    rezimRucneRef.current = true;
    const cid = getActiveCompanyId();
    if (!cid) return;
    {
      const { data: f } = await supabase
        .from("invoices")
        .select(
          "id, invoice_number, type, customer_id, currency, language, reverse_charge, reverse_charge_type, eu_plnenie, oss, oss_country, osobitna_uprava, job_id, order_number, rounding_mode, pohoda_clenenie_dph, kv_clenenie",
        )
        .eq("company_id", cid)
        .eq("id", invoiceId)
        .maybeSingle();
      if (!f) return toast.error(tarchopis ? t("Faktúru na ťarchopis sa nepodarilo načítať") : t("Faktúru na dobropis sa nepodarilo načítať"));
      // Druh prenesenia opravovanej faktúry — cez `*`, kým stĺpec `pdp_druh` nie je v každej DB.
      void supabase
        .from("invoices")
        .select("*")
        .eq("id", invoiceId)
        .maybeSingle()
        .then(({ data: cela }) => {
          const druh = String((cela as any)?.pdp_druh ?? "");
          if (druh) setForm((x) => ({ ...x, pdp_druh: druh }));
        });
      if ((f as any).type !== "regular")
        return toast.error(tarchopis ? t("Ťarchopis sa vystavuje k bežnej faktúre, nie k zálohovej ani k opravnej.") : t("Dobropis sa vystavuje k bežnej faktúre, nie k zálohovej ani k opravnej."));
      setOpravujeCislo(String((f as any).invoice_number ?? ""));
      /*
        Členenie DPH a KV z opravovanej faktúry — dobropis opravuje to isté
        plnenie. KV A.1/A.2 sa mení na C.1 (opravné doklady s odkazom na
        pôvodnú faktúru). Keď faktúra kódy nemá, pole doplní návrh
        (UctovneNastaveniaFaktury → predvyplnitClenenie).
      */
      const clenenieFaktury = String((f as any).pohoda_clenenie_dph ?? "").trim();
      const kvFaktury = kvOpravnehoZPovodnej((f as any).kv_clenenie);
      if (clenenieFaktury || kvFaktury)
        setForm((x) => ({
          ...x,
          clenenie: clenenieFaktury || x.clenenie,
          kv: kvFaktury || x.kv,
        }));
      // Text nad položkami je povinný — pri dobropise ho dá väzba sama.
      setForm((x) =>
        !jeUvodFaktury(x.intro_note)
          ? x
          : {
              ...x,
              // V jazyku dokladu — nemecká Rechnungskorrektur nemá niesť „Dobropis k faktúre č.“.
              intro_note: uvodOpravnehoDokladu(
                druh,
                String((f as any).invoice_number ?? ""),
                (f as any).language || x.language,
                krajina,
              ),
            },
      );
      if (!sPolozkami || tarchopis) {
        if (tarchopis) {
          const fh = f as any;
          if (fh.language) jazykPevnyRef.current = true;
          setForm((x) => ({
            ...x,
            type: "debit_note",
            customer_id: fh.customer_id ?? x.customer_id,
            currency: fh.currency ?? x.currency,
            language: fh.language ?? x.language,
            reverse_charge: !!fh.reverse_charge,
            reverse_charge_type: fh.reverse_charge_type ?? "",
            eu_plnenie: fh.eu_plnenie ?? x.eu_plnenie,
            oss: !!fh.oss,
            oss_country: fh.oss_country ?? "",
            osobitna_uprava: fh.osobitna_uprava ?? "",
            job_id: fh.job_id ?? "",
            order_number: fh.order_number ?? "",
            opravuje_fakturu_id: fh.id,
          }));
          toast.success(t("Ťarchopis k faktúre {cislo} — zadajte, o koľko sa cena zvyšuje", { cislo: fh.invoice_number }));
          return;
        }
        /* Dobropis bez položiek: hlavičku (odberateľ, mena, jazyk, režim) prevezme
           vždy — inak by sa dal priradiť faktúre iného odberateľa v inej mene. */
        const fh = f as any;
        if (fh.language) jazykPevnyRef.current = true;
        setForm((x) => ({
          ...x,
          customer_id: fh.customer_id ?? x.customer_id,
          currency: fh.currency ?? x.currency,
          language: fh.language ?? x.language,
          reverse_charge: !!fh.reverse_charge,
          reverse_charge_type: fh.reverse_charge_type ?? "",
          eu_plnenie: fh.eu_plnenie ?? x.eu_plnenie,
          oss: !!fh.oss,
          oss_country: fh.oss_country ?? "",
          osobitna_uprava: fh.osobitna_uprava ?? "",
          rounding_mode: fh.rounding_mode ?? x.rounding_mode,
          opravuje_fakturu_id: fh.id,
        }));
        return;
      }
      const { data: polozky } = await supabase
        .from("invoice_items")
        .select(
          "name, description, quantity, unit, unit_price, vat_rate, discount_percent, product_id, stock_item_id, colny_kod, krajina_povodu, hmotnost_kg, prenesenie",
        )
        .eq("invoice_id", f.id)
        .order("position");
      const ff = f as any;
      if (ff.language) jazykPevnyRef.current = true;
      setForm((x) => ({
        ...x,
        type: "credit_note",
        customer_id: ff.customer_id ?? x.customer_id,
        currency: ff.currency ?? x.currency,
        language: ff.language ?? x.language,
        reverse_charge: !!ff.reverse_charge,
        reverse_charge_type: ff.reverse_charge_type ?? "",
        eu_plnenie: ff.eu_plnenie ?? x.eu_plnenie,
        oss: !!ff.oss,
        oss_country: ff.oss_country ?? "",
        osobitna_uprava: ff.osobitna_uprava ?? "",
        job_id: ff.job_id ?? "",
        order_number: ff.order_number ?? "",
        rounding_mode: ff.rounding_mode ?? x.rounding_mode,
        opravuje_fakturu_id: ff.id,
      }));
      if (polozky?.length)
        setItems(
          polozky.map((p: any) => ({
            ...EMPTY_ITEM,
            name: p.name,
            description: p.description ?? "",
            // Kladne — pri zápise dobropisu sa množstvo otočí na záporné.
            quantity: Math.abs(Number(p.quantity)),
            unit: p.unit ?? "ks",
            unit_price: Number(p.unit_price),
            vat_rate: Number(p.vat_rate),
            discount_percent: Number(p.discount_percent ?? 0),
            product_id: p.product_id ?? null,
            stock_item_id: p.stock_item_id ?? null,
            colny_kod: p.colny_kod ?? null,
            krajina_povodu: p.krajina_povodu ?? null,
            hmotnost_kg: p.hmotnost_kg ?? null,
            prenesenie: Boolean(p.prenesenie),
            _cena_rucne: true,
          })),
        );
      toast.success(t("Dobropis k faktúre {cislo} — upravte, čo sa vracia", { cislo: ff.invoice_number }));
    }
  }

  /** Priradenie opravovanej faktúry podľa jej čísla alebo variabilného symbolu. */
  async function priradPodlaVs() {
    const cid = getActiveCompanyId();
    const q = hladajOpravovanu.trim().replace(/[^\w\-/. ]/g, "");
    if (!cid || !q) return;
    setHladamOpravovanu(true);
    try {
      const { data } = await supabase
        .from("invoices")
        .select("id, invoice_number, customer_name, total, currency")
        .eq("company_id", cid)
        .eq("type", "regular")
        .neq("status", "draft")
        .is("deleted_at", null)
        .or(`invoice_number.eq.${q},variable_symbol.eq.${q}`)
        .limit(5);
      if (!data?.length) return toast.error(t("Faktúra s číslom ani VS „{q}“ sa nenašla.", { q }));
      if (data.length > 1) {
        toast.message(t("Tomu zodpovedá viac faktúr — vyberte zo zoznamu."));
        setPickerOpen("opravuje");
        return;
      }
      const f = data[0] as any;
      setForm((x) => ({ ...x, opravuje_fakturu_id: f.id, customer_id: x.customer_id || "" }));
      setOpravujeCislo(f.invoice_number);
      setHladajOpravovanu("");
      // Prázdny dobropis si rovno vezme položky faktúry so záporným množstvom.
      const prazdny = items.every((i) => !i.name.trim() && !Number(i.unit_price));
      await predvyplnDobropis(f.id, prazdny, form.type === "debit_note" ? "debit_note" : "credit_note");
      if (!prazdny) toast.success(form.type === "debit_note" ? t("Ťarchopis opravuje faktúru {cislo}", { cislo: f.invoice_number }) : t("Dobropis opravuje faktúru {cislo}", { cislo: f.invoice_number }));
    } finally {
      setHladamOpravovanu(false);
    }
  }

  useEffect(() => {
    if (search.opravuje)
      void predvyplnDobropis(search.opravuje, true, search.type === "debit_note" ? "debit_note" : "credit_note");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search.opravuje]);
  const nacitajCennik = useServerFn(getPriceContext);
  const nacitajZalohy = useServerFn(nezuctovaneZalohyFn);
  /* Zaplatené zálohy odberateľa, ktoré ešte nikto nezúčtoval. */
  const [nezuctovane, setNezuctovane] = useState<NezuctovanaZaloha[]>([]);
  /*
    Zálohy odpočítané na tejto faktúre. Pri etapovej dodávke ich býva viac —
    doteraz sa dala pripojiť len jedna a zvyšok dopočítaval človek ručne.
  */
  const [odpocty, setOdpocty] = useState<{ id: string; cislo: string; suma: number; mena?: string | null }[]>([]);

  /*
    Ostrá (vyúčtovacia) faktúra zo zálohy — z detailu zálohovej faktúry alebo
    daňového dokladu k platbe. Hlavička a položky zo zálohovej faktúry, odpočet
    ako cez „Pridať uhradenú zálohu“ (základ a DPH podľa dokladu k platbe
    rozdelí až PDF a exporty). Už vyúčtovaná záloha sa druhýkrát neodpočíta.
  */
  const uvodZoZalohyRef = useRef(false);
  const [zoZalohy, setZoZalohy] = useState<UpozornenieOstrej | null>(null);
  useEffect(() => {
    const cid = getActiveCompanyId();
    if (!cid || !search.zo_zalohy) return;
    let zrusene = false;
    nacitajPodkladyOstrej(supabase, cid, search.zo_zalohy)
      .then((podklady) => {
        if (zrusene) return;
        if (!podklady) {
          toast.error(t("Zálohovú faktúru sa nepodarilo načítať."));
          return;
        }
        const p = predvyplnenieOstrejZoZalohy(podklady);
        const h = p.hlavicka;
        // Režim DPH a jazyk preberá ostrá faktúra zo zálohy — návrh podľa odberateľa ich nemení.
        rezimRucneRef.current = true;
        if (h.language) jazykPevnyRef.current = true;
        if (h.intro_note) uvodZoZalohyRef.current = true;
        setForm((x) => ({
          ...x,
          type: "regular",
          customer_id: h.customer_id || x.customer_id,
          currency: h.currency || x.currency,
          language: h.language ?? x.language,
          payment_method: h.payment_method ?? x.payment_method,
          payment_account_id: h.payment_account_id,
          intro_note: h.intro_note ?? x.intro_note,
          order_number: h.order_number,
          job_id: h.job_id,
          rounding_mode: (h.rounding_mode as typeof x.rounding_mode) ?? x.rounding_mode,
          reverse_charge: h.reverse_charge,
          reverse_charge_type: h.reverse_charge_type as typeof x.reverse_charge_type,
          pdp_druh: h.pdp_druh,
          eu_plnenie: (h.eu_plnenie as typeof x.eu_plnenie) ?? x.eu_plnenie,
          oss: h.oss,
          oss_country: h.oss_country,
          osobitna_uprava: h.osobitna_uprava,
          discount_type: h.discount_type as typeof x.discount_type,
          discount_value: h.discount_value,
          clenenie: h.clenenie || x.clenenie,
          kv: h.kv || x.kv,
        }));
        if (p.polozky.length) setItems(p.polozky.map((it) => ({ ...EMPTY_ITEM, ...it })));
        const odpocet = p.odpocet;
        if (odpocet) setOdpocty((zoz) => (zoz.some((o) => o.id === odpocet.id) ? zoz : [...zoz, odpocet]));
        setZoZalohy(p.upozornenie);
        toast.success(
          t("Ostrá faktúra k zálohe {cislo} — skontrolujte dátum dodania a položky", {
            cislo: String(podklady.zaloha.invoice_number ?? ""),
          }),
        );
      })
      .catch((e: any) => {
        if (!zrusene) toast.error(e?.message ?? t("Zálohovú faktúru sa nepodarilo načítať."));
      });
    return () => {
      zrusene = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search.zo_zalohy]);
  // Pri prvom načítaní sa ceny už zadaných riadkov neprepisujú — mohli prísť
  // z kópie faktúry alebo zo skenera a prepísať ich by bola tichá zmena sumy.
  const cennikPrvyRaz = useRef(true);

  useEffect(() => {
    const cid = getActiveCompanyId();
    if (!cid || !form.issue_date) return;
    let zrusene = false;
    nacitajCennik({
      data: { company_id: cid, customer_id: form.customer_id || null, datum: form.issue_date },
    })
      .then((p: any) => {
        if (!zrusene) setPodklady(p);
      })
      .catch(() => {
        if (!zrusene) setPodklady(null);
      });
    return () => {
      zrusene = true;
    };
  }, [form.customer_id, form.issue_date, nacitajCennik]);

  /*
    Jazyk dokladu sa predvolí podľa odberateľa — kto fakturuje do Rakúska,
    nemá ho prepínať pri každej faktúre znovu. Ručnú zmenu to neprepisuje,
    lebo beží len pri zmene odberateľa.
  */
  /*
    Jazyk zvolený ručne alebo prevzatý z opravovanej faktúry (dobropis, ťarchopis)
    je pevný — výber odberateľa ani obnovenie zoznamu odberateľov (napr. po
    založení nového) ho už neprepíše. Predtým efekt bežal aj pri každej zmene
    zoznamu a dobropis k anglickej faktúre prepol na slovenčinu.
  */
  useEffect(() => {
    if (!form.customer_id) return;
    const odb = customers.find((c) => c.id === form.customer_id) as any;
    if (!odb) return;
    if (jazykOdberatelaRef.current === form.customer_id) return;
    jazykOdberatelaRef.current = form.customer_id;
    if (jazykPevnyRef.current) return;
    // Odberateľ > jazyk firmy (Vzhľad faktúry) > krajina firmy.
    setForm((f) => ({
      ...f,
      language: vyberJazykDokladu({ odberatel: odb, firma: firmaJazyka }),
    }));
  }, [form.customer_id, customers]);

  /*
    Daňový režim podľa odberateľa. Firma s IČ DPH iného štátu EÚ nedostáva
    slovenskú DPH (§ 43 tovar, § 15 ods. 1 služba s prenesením), odberateľ mimo
    EÚ tiež nie (vývoz, služba mimo EÚ). Predtým ostal predvolený tuzemský režim
    a nemeckej firme odišla faktúra s 23 % DPH. Návrh sa uplatní, kým sa
    režimu nikto nedotkol — ručnú voľbu ani režim prevzatý z opravovanej
    faktúry neprepíše.
  */
  /*
    Texty daňového režimu odkazujú na slovenský zákon (§ 69, § 47, riadky
    priznania). Nemecká firma sa riadi UStG a podáva UStVA/ZM — dostane
    vlastné znenie (`rezim-texty-de.ts`), česká podľa zákona 235/2004 Sb.
    (`rezim-texty-cz.ts`).
  */
  const textRezimu = (sk: string) =>
    krajina === "DE" ? textRezimuDe(sk) : krajina === "CZ" ? textRezimuCz(sk) : sk;
  const rezimRucneRef = useRef(false);
  const odberatelFormulara = customers.find((c) => c.id === form.customer_id) as any;
  // Prijíma odberateľ eFaktúru? (odznak pri výbere; pred migráciou nič)
  const efOdberatela = useEfakturaOdberatela(form.customer_id || null);
  const signalTovaru = druhPlneniaZPoloziek(items).plnenie === "tovar";
  const navrhRezimu = useMemo(
    () =>
      navrhRezimuDph({
        krajinaFirmy: krajina,
        platitel: rezim.platitel,
        odberatel: odberatelFormulara
          ? { country: odberatelFormulara.country, ic_dph: odberatelFormulara.ic_dph }
          : null,
        // Bez skladu či colného kódu je návrh služba a upozornenie vyzve na kontrolu.
        plnenie: signalTovaru ? "tovar" : null,
      }),
    [krajina, rezim.platitel, odberatelFormulara?.country, odberatelFormulara?.ic_dph, signalTovaru],
  );
  const klucRezimu = klucNavrhu(navrhRezimu);
  /* Či súčasný režim nastavil návrh — vtedy ho smie aj vrátiť späť. */
  const rezimZNavrhuRef = useRef(false);
  useEffect(() => {
    if (rezimRucneRef.current) return;
    if (form.type === "credit_note" || form.type === "debit_note") return;
    const ciel = poliaZNavrhu(navrhRezimu);
    if (!ciel.reverse_charge && !rezimZNavrhuRef.current) return;
    rezimZNavrhuRef.current = ciel.reverse_charge;
    setForm((f) =>
      f.reverse_charge === ciel.reverse_charge &&
      f.reverse_charge_type === ciel.reverse_charge_type &&
      (!ciel.reverse_charge || f.eu_plnenie === ciel.eu_plnenie)
        ? f
        : { ...f, ...ciel, oss: ciel.reverse_charge ? false : f.oss, oss_country: ciel.reverse_charge ? "" : f.oss_country },
    );
  }, [klucRezimu, form.type]);
  /** Človek zmenil režim sám — návrh ho odteraz nechá tak. */
  const rezimRucne = () => {
    rezimRucneRef.current = true;
    rezimZNavrhuRef.current = false;
  };

  /*
    Bez jazyka pri odberateľovi rozhoduje jazyk firmy (Nastavenia → Vzhľad
    faktúry), inak jej krajina — nemecká fakturuje po nemecky. Firma aj
    krajina sa načítajú až po otvorení formulára; prepíše sa len jazyk, ktorý
    ešte nikto nezmenil (rovná sa predchádzajúcemu predvolenému) a ktorý
    neurčil odberateľ s vlastným jazykom.
  */
  const jazykFirmy = jazykFirmyDokladov(firmaJazyka);
  const predvolenyJazykRef = useRef<string>(jazykFirmy);
  useEffect(() => {
    const novy = jazykFirmy;
    const stary = predvolenyJazykRef.current;
    predvolenyJazykRef.current = novy;
    if (novy === stary || jazykPevnyRef.current) return;
    if (jeJazykDokladu(odberatelFormulara?.invoice_language)) return;
    setForm((f) => (f.language === stary ? { ...f, language: novy } : f));
  }, [jazykFirmy]);

  /*
    Dobropis a ťarchopis majú vlastný úvod („Dobropis k faktúre č. …“), ktorý
    sa doplní len na nedotknutý text — predvolený úvod firmy sa preto vráti
    na predvyplnený, aby ho väzba na faktúru vedela prepísať.
  */
  useEffect(() => {
    if (form.type !== "credit_note" && form.type !== "debit_note") return;
    setForm((f) =>
      uvodFirmyRef.current && f.intro_note === uvodFirmyRef.current
        ? { ...f, intro_note: UVOD_FAKTURY[jazykDokladu(f.language)] }
        : f,
    );
  }, [form.type]);

  // Predvyplnený úvod ide s jazykom dokladu; prepísaný text sa nemení.
  useEffect(() => {
    const uvod = UVOD_FAKTURY[jazykDokladu(form.language)];
    setForm((f) =>
      jeUvodFaktury(f.intro_note) && f.intro_note.trim() && f.intro_note !== uvod ? { ...f, intro_note: uvod } : f,
    );
  }, [form.language]);

  /*
    Nezúčtované zálohy odberateľa. Bez upozornenia sa na zaplatenú zálohu ľahko
    zabudne a to isté plnenie sa vyfakturuje druhýkrát — chyba, ktorá sa hľadá
    ťažko, lebo oba doklady vyzerajú v poriadku.
  */
  useEffect(() => {
    const cid = getActiveCompanyId();
    if (!cid || !form.customer_id || form.type !== "regular") {
      setNezuctovane([]);
      return;
    }
    let zrusene = false;
    nacitajZalohy({ data: { company_id: cid, customer_id: form.customer_id } })
      .then((z: any) => {
        if (!zrusene) setNezuctovane(z ?? []);
      })
      .catch(() => {
        if (!zrusene) setNezuctovane([]);
      });
    return () => {
      zrusene = true;
    };
  }, [form.customer_id, form.type, nacitajZalohy]);

  // Po zmene odberateľa sa prepočítajú riadky, do ktorých používateľ nesiahol.
  useEffect(() => {
    if (!podklady) return;
    if (cennikPrvyRaz.current) {
      cennikPrvyRaz.current = false;
      return;
    }
    setItems((arr) =>
      arr.map((it) => {
        if (!it.product_id || it._cena_rucne) return it;
        const produkt = products.find((p) => p.id === it.product_id);
        if (!produkt) return it;
        const r = cenaZPodkladov(
          podklady,
          { id: it.product_id, unit_price: produkt.unit_price },
          // So znamienkom zápisu (dobropis záporne), ako predtým.
          znamienkoFormulara(form.type) * Number(it.quantity) || 0,
        );
        return {
          ...it,
          unit_price: r.cena,
          _dovod: r.zdroj === "zakladna" ? undefined : r.dovod,
          _zakladna: r.zdroj === "zakladna" ? undefined : r.zakladna,
        };
      }),
    );
  }, [podklady, products]);

  useEffect(() => {
    const cid = getActiveCompanyId();
    if (!cid) return;
    supabase
      .from("customers")
      .select(
        "id, name, ico, dic, ic_dph, street, city, zip, country, email, invoice_language, vies_platne, vies_overene_at",
      )
      .eq("company_id", cid)
      .is("deleted_at", null)
      .eq("odberatel", true)
      .order("name")
      .then(({ data }) => setCustomers(data ?? []));
    // Celý katalóg po stránkach — PostgREST vráti najviac 1 000 riadkov a produkt
    // za tisíckou by sa na doklad nedal vybrať (ani by nedostal cenu hladiny).
    vsetkyRiadky((od, po) =>
      supabase
        .from("products")
        .select("id, name, unit, unit_price, vat_rate, description, colny_kod, krajina_povodu, hmotnost_kg")
        .eq("company_id", cid)
        .is("deleted_at", null)
        .eq("active", true)
        .order("name")
        .order("id")
        .range(od, po),
    )
      .then((data) => setProducts(data))
      .catch(() => setProducts([]));
    supabase
      .from("companies")
      .select("*")
      .eq("id", cid)
      .single()
      .then(({ data }) => {
        if (data) {
          setCompany(data);
          const uvodFirmy = String((data as any).invoice_intro_default ?? "").trim();
          uvodFirmyRef.current = uvodFirmy;
          setForm((f) => ({
            ...f,
            // Ostrá faktúra zo zálohy nesie menu zálohy — predvolená mena firmy ju neprepíše.
            currency: search.zo_zalohy ? f.currency : data.default_currency || "EUR",
            /* Vlastný úvod firmy len na nedotknutý text faktúry — dobropis má vlastný. */
            ...(uvodFirmy &&
            !search.opravuje &&
            !uvodZoZalohyRef.current &&
            (f.type === "regular" || f.type === "proforma") &&
            jeUvodFaktury(f.intro_note)
              ? { intro_note: uvodFirmy }
              : {}),
          }));
        }
      });
    // Build product_id → stock metadata map
    (async () => {
      const [{ data: si }, { data: lvl }, { data: wh }] = await Promise.all([
        supabase
          .from("stock_items")
          .select("id, product_id, sku, track_stock, colny_kod, krajina_povodu, hmotnost_kg")
          .eq("company_id", cid),
        supabase.from("stock_levels").select("stock_item_id, quantity").eq("company_id", cid),
        supabase
          .from("warehouses")
          .select("id, name")
          .eq("company_id", cid)
          .eq("active", true)
          .order("created_at")
          .limit(1),
      ]);
      const totals = new Map<string, number>();
      (lvl ?? []).forEach((l: any) =>
        totals.set(l.stock_item_id, (totals.get(l.stock_item_id) ?? 0) + Number(l.quantity)),
      );
      const m: Record<string, StockMeta> = {};
      (si ?? []).forEach((s: any) => {
        if (!s.product_id) return;
        m[s.product_id] = {
          stock_item_id: s.id,
          track_stock: !!s.track_stock,
          available: totals.get(s.id) ?? 0,
          sku: s.sku ?? null,
          colny_kod: s.colny_kod ?? null,
          krajina_povodu: s.krajina_povodu ?? null,
          hmotnost_kg: s.hmotnost_kg ?? null,
        };
      });
      setStockByProduct(m);
      if (wh?.[0]) setWarehouseName(wh[0].name);
    })();
  }, []);
  void company;

  // Keyboard shortcuts: Cmd/Ctrl+Enter submit, Cmd/Ctrl+K AI, Cmd/Ctrl+I new item
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const mod = e.metaKey || e.ctrlKey;
      if (!mod) return;
      if (e.key === "Enter") {
        e.preventDefault();
        document.getElementById("invoice-submit")?.click();
      } else if (e.key.toLowerCase() === "k") {
        e.preventDefault();
        setAiOpen(true);
      } else if (e.key.toLowerCase() === "i") {
        e.preventDefault();
        setItems((arr) => [...arr, { ...EMPTY_ITEM, vat_rate: sadzbaRef.current }]);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  /*
    Riadok bez názvu aj bez sumy je len prázdne miesto vo formulári — do
    dokladu ani do súčtov nepatrí. Riadok so sumou bez názvu prepustíme do
    súčtov a odoslanie ho zastaví hláškou, nech sa suma ticho nestratí.
  */
  const riadkyDokladu = useMemo(
    () => items.filter((it) => it.name.trim() !== "" || Number(it.unit_price) !== 0),
    [items],
  );
  /*
    Dobropis sa vo formulári zadáva kladne; do databázy ide so záporným
    množstvom ako doteraz. Súčty sa preto počítajú z riadkov na zápis
    (zaokrúhľuje sa zo zápornej sumy) a na zobrazenie sa len otočia.
  */
  const znForm = znamienkoFormulara(form.type);
  const riadkyZapis = useMemo(() => riadkyNaZapis(riadkyDokladu, znForm), [riadkyDokladu, znForm]);
  const totals = useMemo(
    () =>
      sumyFormulara(riadkyZapis, {
        rounding_mode: form.rounding_mode,
        reverse_charge: form.reverse_charge,
        discount_type: form.discount_type,
        discount_value: Number(form.discount_value),
        mena: form.currency,
        zalohy: odpocty.map((z) => z.suma),
      }),
    [
      riadkyZapis,
      form.rounding_mode,
      odpocty,
      form.reverse_charge,
      form.discount_type,
      form.discount_value,
      form.currency,
    ],
  );
  /** Súčty, ako ich vidí človek — dobropis bez mínusu. */
  // Rozpis podľa sadzieb pod súčtami — rovnaké zaokrúhlenie a zľava ako `sumyFormulara`.
  const rozpisSadzieb = useMemo(() => {
    const k = totals.zlava > 0 && totals.medzisucet ? koeficientZlavy(totals.medzisucet, totals.zlava) : 1;
    return rozpisPodlaSadzieb(
      riadkyZapis.map((it) => {
        const zaklad = zakladRiadku(it.quantity, it.unit_price, it.discount_percent);
        const pdp = form.reverse_charge || Boolean(it.prenesenie);
        return {
          vat_rate: it.vat_rate,
          subtotal: zaklad * k,
          vat_amount: pdp ? 0 : zaklad * (Number(it.vat_rate) / 100) * k,
          prenesenie: pdp,
        };
      }),
      { subtotal: totals.subtotal, vat_total: totals.vat_total },
    );
  }, [riadkyZapis, totals, form.reverse_charge]);

  /* Nezúčtované zálohy, ktoré ešte nie sú odpočítané na tejto faktúre — veta aj zoznam z jedného zdroja. */
  const zostavajuceZalohy = nezuctovane
    .filter((z) => !odpocty.some((o) => o.id === z.id))
    // Záloha vystavená z tej istej objednávky ide prvá — tú treba odpočítať určite.
    .sort(
      (a, b) =>
        Number(Boolean(search.sales_order) && b.sales_order_id === search.sales_order) -
        Number(Boolean(search.sales_order) && a.sales_order_id === search.sales_order),
    );

  /* Strop hotovosti podľa krajiny firmy a meny dokladu (SK 5 000 €, CZ 270 000 Kč, DE žiadny). */
  const stropHotovosti = prekrocenyStropHotovosti(totals.payable, form.payment_method, {
    krajina,
    mena: form.currency,
  });

  const zobrazene = {
    medzisucet: sumaFormulara(totals.medzisucet, znForm),
    subtotal: sumaFormulara(totals.subtotal, znForm),
    vat_total: sumaFormulara(totals.vat_total, znForm),
    total: sumaFormulara(totals.total, znForm),
    payable: sumaFormulara(totals.payable, znForm),
  };

  /**
   * Cena z riadku sa počíta z podkladov cenníka, nie na serveri — množstevná
   * cena závisí od množstva na riadku a to server v čase načítania nepozná.
   * Riadok, do ktorého používateľ zasiahol, sa už neprepisuje.
   */
  function cenaRiadku(it: Item, mnozstvo: number): Partial<Item> {
    if (!podklady || !it.product_id || it._cena_rucne) return {};
    const produkt = products.find((p) => p.id === it.product_id);
    if (!produkt) return {};
    const r = cenaZPodkladov(
      podklady,
      { id: it.product_id, unit_price: produkt.unit_price },
      mnozstvo,
    );
    return {
      unit_price: r.cena,
      _dovod: r.zdroj === "zakladna" ? undefined : r.dovod,
      _zakladna: r.zdroj === "zakladna" ? undefined : r.zakladna,
    };
  }

  /**
    Do stĺpca Spolu sa dá napísať suma, ktorú má zákazník za riadok zaplatiť —
    jednotková cena bez dane sa z nej dopočíta. Ľudia sa dohadujú na sume
    s daňou a cenu bez nej inak hľadajú na kalkulačke.
  */
  function nastavSpolu(idx: number, spolu: number) {
    const it = items[idx];
    if (!it) return;
    const sadzba = form.reverse_charge || it.prenesenie ? 0 : it.vat_rate;
    // So zľavou riadku sa počíta späť: napísaná suma je to, čo zákazník platí.
    const zlava = percentoZlavy(it.discount_percent);
    const cena = cenaZoSumySDph(spolu, it.quantity, sadzba);
    setItem(idx, {
      unit_price: zlava >= 100 ? cena : Number((cena / (1 - zlava / 100)).toFixed(5)),
      _cena_rucne: true,
    });
  }

  function setItem(idx: number, patch: Partial<Item>) {
    setItems((arr) =>
      arr.map((it, i) => {
        if (i !== idx) return it;
        const novy = { ...it, ...patch };
        // Zmena množstva môže preklopiť riadok do inej množstevnej ceny.
        if (patch.quantity !== undefined && patch.unit_price === undefined) {
          // Cenník dostane množstvo so znamienkom zápisu, ako predtým.
          return { ...novy, ...cenaRiadku(novy, znForm * Number(patch.quantity) || 0) };
        }
        return novy;
      }),
    );
  }

  async function generateNumber(
    companyId: string,
    issueDate: string,
    typ: string,
    seriesId?: string,
  ) {
    // Server-side, transactional (SELECT ... FOR UPDATE) — supports {YYYY} {YY} {MM} {NN}-{NNNN}
    // Zálohová faktúra si berie číslo z vlastnej rady (ZF…).
    const { data, error } = await supabase.rpc("faktero_next_invoice_number", {
      _company_id: companyId,
      _issue_date: issueDate,
      _type: typ,
      _series_id: seriesId || null,
    } as never);
    if (error) throw new Error(error.message);
    const row = data as unknown as {
      invoice_number: string;
      sequence_number: number;
      series_id?: string | null;
    } | null;
    if (!row?.invoice_number) throw new Error(t("Nepodarilo sa vygenerovať číslo faktúry."));
    return {
      invoice_number: row.invoice_number,
      sequence_number: Number(row.sequence_number),
      series_id: row.series_id ?? null,
    };
  }

  async function runAi() {
    if (!aiPrompt.trim()) return;
    setAiLoading(true);
    try {
      const r = await aiParse({ data: { prompt: aiPrompt } });
      if (r.items.length) {
        setItems(
          r.items.map((it) => ({
            ...EMPTY_ITEM,
            ...it,
            vat_rate: sadzbaVlozenehoRiadku((it as Partial<Item>).vat_rate),
          })),
        );
      }
      if (r.notes) setForm((f) => ({ ...f, notes: r.notes! }));
      if (r.currency) setForm((f) => ({ ...f, currency: r.currency! }));
      if (r.customer_hint) {
        const match = customers.find((c) =>
          c.name.toLowerCase().includes(r.customer_hint!.toLowerCase()),
        );
        if (match) setForm((f) => ({ ...f, customer_id: match.id }));
      }
      toast.success(t("Položky vyplnené pomocou AI"));
      setAiOpen(false);
      setAiPrompt("");
    } catch (e: any) {
      toast.error(e?.message ?? t("AI chyba"));
    } finally {
      setAiLoading(false);
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    const cid = getActiveCompanyId();
    if (!cid) return;
    const cust = customers.find((c) => c.id === form.customer_id);
    if (!cust) return toast.error(t("Vyberte odberateľa"));
    /*
      Položky povinné nie sú — doklad môže znieť len na text nad položkami
      (nájomné, paušál, práce podľa zmluvy). Povinný je preto ten text.
    */
    if (!form.intro_note.trim()) {
      return toast.error(t("Vyplňte text nad položkami — hovorí, čo sa fakturuje."));
    }
    const bezNazvu = riadkyDokladu.find((it) => !it.name.trim());
    if (bezNazvu) return toast.error(t("Položka so sumou musí mať názov."));
    // Ťarchopis zvyšuje cenu konkrétnej faktúry — bez väzby a so zápornou sumou by to bol dobropis.
    if (form.type === "debit_note") {
      if (!form.opravuje_fakturu_id) return toast.error(t("Ťarchopis musí opravovať konkrétnu faktúru — priraďte ju."));
      if (!(totals.total > 0)) return toast.error(t("Ťarchopis cenu zvyšuje — sumy zadajte kladne."));
    }
    // Dobropis sa zadáva kladne; záporný vstup by sa otočil na kladný dobropis.
    if (form.type === "credit_note" && totals.total > 0)
      return toast.error(t("Dobropis cenu znižuje — sumy zadajte kladne, mínus doplní Faktero samo."));
    // Dátum dodania je na faktúre platiteľa povinný a určuje obdobie DPH.
    const datumy = skontrolujDatumy({
      platitel: rezim.platitel,
      datumDodania: form.delivery_date,
      datumVystavenia: form.issue_date,
      krajina,
    });
    if (datumy.chyba) return toast.error(t(datumy.chyba));
    // Text s počtom dní sa prekladá cez kľúč s {n} — hotová slovenská veta by ostala nepreložená.
    if (datumy.upozornenie) toast.warning(t(datumy.kluc ?? datumy.upozornenie, datumy.parametre));
    // Reverse charge validations
    if (form.reverse_charge && form.reverse_charge_type === "eu_b2b") {
      const vat = (cust.ic_dph || "").trim();
      if (!vat) {
        return toast.error(
          t("Pri intrakomunitárnom dodaní (EÚ B2B) je IČ DPH odberateľa povinné. Doplňte ho v karte odberateľa."),
        );
      }
      if (!/^[A-Z]{2}[A-Z0-9]{2,}$/i.test(vat)) {
        return toast.error(t("IČ DPH odberateľa musí byť v platnom EU formáte (napr. CZ12345678)."));
      }
      // Tuzemské je IČ DPH krajiny firmy — pre českú firmu CZ, nie SK.
      if (chybaIcDphPreDodanieDoEu(vat, krajina) === "tuzemske") {
        return toast.error(
          t("Pri intrakomunitárnom dodaní musí byť odberateľ z iného členského štátu EÚ (nie {krajina}).", {
            krajina,
          }),
        );
      }
    }
    // Neplatiteľ DPH nevyčísľuje — riadok s 23 % z cenníka by zastavila až databáza.
    const sDphNeplatitela = riadkySDphNeplatitela(rezim, riadkyDokladu, form.reverse_charge);
    if (sDphNeplatitela.length) {
      return toast.error(
        t("Firma nie je platiteľ DPH — položka „{nazov}“ nesmie mať DPH. Nastavte sadzbu 0 %.", {
          nazov: sDphNeplatitela[0].name,
        }),
      );
    }
    // Záloha v inej mene sa od faktúry odpočítať nedá — suma by sa odpočítala ako v mene faktúry.
    const inaMena = odpocty.find((z) => z.mena && z.mena.toUpperCase() !== String(form.currency).toUpperCase());
    if (inaMena) {
      return toast.error(
        t("Záloha {cislo} je v mene {mena}, faktúra v {menaFaktury}. Odpočítať sa dá len záloha v mene faktúry.", {
          cislo: inaMena.cislo,
          mena: inaMena.mena ?? "",
          menaFaktury: form.currency,
        }),
      );
    }
    // Block submit if any stock-tracked line exceeds available
    const offending = items.find(
      (it) =>
        it.stock_item_id && it._track_stock && znForm * Number(it.quantity) > Number(it._available ?? 0),
    );
    if (offending) {
      toast.error(
        t("Na sklade nie je dostatok kusov pre „{nazov}\". Dostupné: {n}.", { nazov: offending.name, n: offending._available ?? 0 }),
      );
      return;
    }
    setSubmitting(true);

    try {
      if (!idNovejFakturyRef.current) idNovejFakturyRef.current = crypto.randomUUID();
      const novaId = idNovejFakturyRef.current;
      const { data: uzZapisana, error: eUz } = await supabase
        .from("invoices")
        .select("*")
        .eq("id", novaId)
        .maybeSingle();
      if (eUz) throw eUz;

      const hlavicka = {
          company_id: cid,
          customer_id: cust.id,
          type: form.type,
          status: "issued" as const,
          constant_symbol: form.constant_symbol || null,
          specific_symbol: form.specific_symbol || null,
          order_number: form.order_number || null,
          delivery_method: form.delivery_method || null,
          rounding_mode: form.rounding_mode,
          reverse_charge: form.reverse_charge,
          eu_plnenie:
            form.reverse_charge && form.reverse_charge_type === "eu_b2b"
              ? form.eu_plnenie
              : form.reverse_charge && form.reverse_charge_type === "export"
                ? form.eu_plnenie === "sluzba"
                  ? "sluzba"
                  : "tovar"
                : null,
          oss: form.oss,
          oss_country: form.oss ? form.oss_country : null,
          osobitna_uprava: form.osobitna_uprava || null,
          // Stĺpec sa posiela len keď je zaškrtnutý — inak by ho vkladala každá faktúra.
          ...(krajina === "DE" && form.de_hinweis_aufbewahrung ? { de_hinweis_aufbewahrung: true } : {}),
          language: form.language || null,
          reverse_charge_type: form.reverse_charge
            ? form.reverse_charge_type || "domestic_69"
            : null,
          // Len keď je zvolené — stĺpec pribudol migráciou 20261106123919.
          ...(form.pdp_druh &&
          ((form.reverse_charge && (form.reverse_charge_type || "domestic_69") === "domestic_69") ||
            items.some((x: any) => x.prenesenie))
            ? { pdp_druh: form.pdp_druh }
            : {}),
          // Prvá záloha aj v stĺpci kvôli staršiemu rozhraniu; celý zoznam sa
          // zapisuje nižšie do `invoice_advances`.
          advance_invoice_id: odpocty[0]?.id ?? null,
          // Väzba na prijatú objednávku hneď pri zápise — vybavenie prepočíta databáza
          // (len ostrá faktúra; zálohová ostane pripojená, ale vybavenie neposúva).
          ...(search.sales_order ? { sales_order_id: search.sales_order } : {}),
          payment_account_id: form.payment_account_id || null,
          // Dodacím listom môže byť len bežná faktúra.
          dodaci_list: form.type === "regular" && form.dodaci_list,
          zobrazit_peciatku: form.zobrazit_peciatku,
          // Prázdne kódy doplní pravidlo automatického účtovania (spúšťač), inak predvolené firmy pri exporte.
          pohoda_predkontacia: form.predkontacia.trim() || null,
          pohoda_clenenie_dph: form.clenenie.trim() || null,
          kv_clenenie: form.kv || null,
          opravuje_fakturu_id: form.opravuje_fakturu_id || null,
          advance_amount: odpocty.length ? totals.advance : null,
          job_id: form.job_id || null,
          issue_date: form.issue_date,
          // Dátum dodania je nepovinný a dátumové pole sa dá vyprázdniť.
          // Prázdny reťazec Postgres odmietne s „invalid input syntax for
          // type date" a faktúra sa neuloží.
          delivery_date: form.delivery_date || null,
          // Obdobie DPH; zálohová (nie daňový doklad) ho nemá.
          datum_dph: form.type === "proforma" ? null : normalizujDatumDph(datumDph),
          due_date: form.due_date,
          currency: form.currency,
          payment_method: form.payment_method,
          customer_name: cust.name,
          customer_ico: cust.ico,
          customer_dic: cust.dic,
          customer_ic_dph: cust.ic_dph,
          customer_street: cust.street,
          customer_city: cust.city,
          customer_zip: cust.zip,
          customer_country: cust.country,
          customer_email: cust.email,
          ...sumyNaZapis(totals),
          notes: form.notes,
          intro_note: form.intro_note.trim() || null,
          // Zľava na doklad: typ a zadaná hodnota kvôli doúčtovaniu a PDF,
          // discount_total je jej suma bez DPH, ktorú súčty už odpočítali.
          discount_type: totals.zlava > 0 ? form.discount_type || "percent" : null,
          discount_value: totals.zlava > 0 ? Number(form.discount_value) : 0,
          discount_total: totals.zlava,
          // Len zmenené správcom — prázdne/predvolené sa neposiela (ostane null).
          ...kontaktNaFakture.naUlozenie(true),
        };

      let inv: typeof uzZapisana;
      let error: unknown = null;
      if (uzZapisana) {
        // Opakovanie po výpadku: číslo ostáva, hlavička sa zosúladí s formulárom.
        const r = await supabase
          .from("invoices")
          .update({
            ...hlavicka,
            variable_symbol: vsNaUlozenie(form.variable_symbol, uzZapisana.invoice_number),
          })
          .eq("id", novaId)
          .select()
          .single();
        inv = r.data;
        error = r.error;
      } else {
        /*
          Číslo sa pýta tesne pred zápisom; keď ho medzitým obsadila faktúra
          vystavená v inej karte alebo na inom zariadení, vypýta sa ďalšie.
          Id ostáva to isté — pri kolízii sa riadok nezapísal.
        */
        const r = await sOpakovanimPriKoliziiCisla<any>(async () => {
        const { invoice_number, sequence_number, series_id } = await generateNumber(
          cid,
          form.issue_date,
          form.type,
          form.number_series_id,
        );
          return supabase
            .from("invoices")
            .insert({
              ...hlavicka,
              id: novaId,
              invoice_number,
              sequence_number,
              number_series_id: series_id,
              variable_symbol: vsNaUlozenie(form.variable_symbol, invoice_number),
            })
            .select()
            .single();
        });
        inv = r.data;
        error = r.error;
      }
      if (error || !inv) {
        const { friendlyError } = await import("@/lib/faktero/plan-error");
        toast.error(t(friendlyError(error)));
        setSubmitting(false);
        return;
      }

      const rows = riadkyZapis.map((it, idx) => {
        // Sumy riadku sú po jeho vlastnej zľave; zľava na doklad sa do
        // riadkov nepremieta, tá sedí v hlavičke.
        const cisla = riadokNaZapis(it, form.reverse_charge);
        return {
          invoice_id: inv.id,
          position: idx,
          name: it.name,
          description: it.description?.trim() || null,
          product_id: it.product_id ?? null,
          stock_item_id: it.stock_item_id ?? null,
          // Len pri faktúre z objednávky (stĺpec z migrácie 20261217230000).
          ...(search.sales_order && it.sales_order_item_id ? { sales_order_item_id: it.sales_order_item_id } : {}),
          ...colneUdajeNaZapis(it),
          // Prenesenie po položke má zmysel len bez celofaktúrového prenesenia.
          prenesenie: !form.reverse_charge && Boolean(it.prenesenie),
          quantity: cisla.quantity,
          unit: it.unit,
          unit_price: cisla.unit_price,
          discount_percent: cisla.discount_percent,
          vat_rate: cisla.vat_rate,
          subtotal: cisla.subtotal,
          vat_amount: cisla.vat_amount,
          total: cisla.total,
        };
      });
      // Pri opakovaní mohli položky z minulého pokusu doraziť (nedošla len odpoveď).
      const { error: e2a } = uzZapisana
        ? await supabase.from("invoice_items").delete().eq("invoice_id", inv.id)
        : { error: null };
      const { error: e2 } = e2a
        ? { error: e2a }
        : rows.length
          ? await supabase.from("invoice_items").insert(rows)
          : { error: null };
      if (e2) {
        const { friendlyError } = await import("@/lib/faktero/plan-error");
        toast.error(
          t("Faktúra {cislo} sa neuložila celá: {chyba} Kliknite znova na vystavenie — doplní sa tá istá faktúra.", {
            cislo: inv.invoice_number,
            chyba: t(friendlyError(e2)),
          }),
          /*
            Hláška sa kreslí vpravo dole — presne cez tlačidlo vystavenia, a kým
            je nad ňou myš (ostala tam po kliknutí), nezmizne. Opakovanie preto
            ponúka priamo ona.
          */
          {
            duration: 15000,
            action: {
              label: t("Skúsiť znova"),
              onClick: () => document.getElementById("invoice-submit")?.click(),
            },
          },
        );
        setSubmitting(false);
        return;
      }

      if (uzZapisana) {
        const { error: e3a } = await supabase.from("invoice_advances").delete().eq("invoice_id", inv.id);
        if (e3a) {
          const { friendlyError } = await import("@/lib/faktero/plan-error");
          toast.error(t(friendlyError(e3a)));
          setSubmitting(false);
          return;
        }
      }
      if (odpocty.length) {
        const { error: e3 } = await supabase.from("invoice_advances").insert(
          odpocty.map((z) => ({
            company_id: cid,
            invoice_id: inv.id,
            advance_invoice_id: z.id,
            amount: z.suma,
          })),
        );
        if (e3) {
          // Bez zapísaných odpočtov by faktúra pýtala celú sumu znovu.
          toast.error(t("Odpočet zálohy sa nezapísal: {chyba}", { chyba: e3.message }));
          setSubmitting(false);
          return;
        }
      }

      // Automatické členenie DPH, KV a predkontácia (ručne zvolené ostanú).
      if (cid) await prepocitajClenenie({ data: { company_id: cid, ids: [inv.id] } }).catch(() => {});

      try {
        // Údaje udalosti načíta server z databázy; posiela sa len id.
        await triggerEvt({ data: { event: "invoice.created", id: inv.id } });
      } catch (e) {
        console.warn("[webhook] invoice.created trigger zlyhal", e);
      }

      // Vybavenie objednávky prepočíta databáza už pri zápise položiek; toto
      // volanie len overí, že prepočet prešiel (inak ukáže chybu).
      if (search.sales_order) {
        try {
          await oznacVyfakturovane({
            data: { company_id: cid, id: search.sales_order, invoice_id: inv.id },
          });
        } catch (e: any) {
          toast.error(
            t("Faktúra vznikla, ale objednávku sa nepodarilo označiť za vybavenú: {chyba}", { chyba: e?.message ?? "" }),
          );
        }
      }

      // Faktúra v cudzej mene musí niesť daň aj v domácej mene firmy (SK eurá,
      // CZ koruny) — kurz doťahuje server hneď po vystavení, aby ho mala aj
      // tlač a výkazy. Či je mena domáca, rozhodne server podľa krajiny firmy.
      if (form.currency) {
        try {
          await prepocitaj({ data: { invoice_id: inv.id } });
        } catch {
          toast.warning(t("Kurz sa nepodarilo načítať — prepočet dane doplňte pred podaním DPH."));
        }
      }

      toast.success(
        form.type === "debit_note"
          ? t("Ťarchopis vytvorený")
          : form.type === "credit_note"
            ? t("Dobropis vytvorený")
            : form.type === "proforma"
              ? t("Zálohová faktúra vytvorená")
              : t("Faktúra vytvorená"),
      );
      const chyba = chybajuceUdajeFirmy(company as any, inv as any);
      if (chyba.length)
        toast.warning(
          t("Na faktúre chýbajú údaje vašej firmy: {co}. Doplňte ich v Nastaveniach firmy a PDF pregenerujte.", {
            co: chyba.map((x) => t(x)).join(", "),
          }),
          { duration: 15000 },
        );
      // „Vystaviť a stiahnuť PDF / odoslať e-mailom“ — detail to po načítaní spraví sám.
      const po = poVystaveniRef.current;
      idNovejFakturyRef.current = null;
      zahodRozpisanu(cid, form.type);
      navigate({ to: "/faktury/$id", params: { id: inv.id }, search: po ? { po } : {} });
    } catch (chyba) {
      // Výpadok pri čísle alebo pri kontrole predošlého pokusu — doteraz bez hlášky.
      const { friendlyError } = await import("@/lib/faktero/plan-error");
      toast.error(t(friendlyError(chyba, "Faktúru sa nepodarilo uložiť. Skúste to znova.")));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <PageHeader
        sirka="formular"
        title={
          form.type === "credit_note"
            ? t("Nový dobropis")
            : form.type === "debit_note"
              ? t("Nový ťarchopis")
              : form.type === "proforma"
                ? t("Nová zálohová faktúra")
                : t("Nová faktúra")
        }
        description={
          form.type === "credit_note"
            ? t("Opravný doklad k vystavenej faktúre — priraďte ju podľa čísla alebo VS, alebo nechajte dobropis samostatný.")
            : form.type === "debit_note"
              ? t("Opravná faktúra, ktorá zvyšuje cenu už vystavenej faktúry (§ 25) — položky zadajte kladne, len o koľko sa cena zvyšuje.")
              : t("Vytvorte faktúru za menej než 30 sekúnd.")
        }
        action={
          <div className="flex flex-wrap items-center gap-2">
          {/* Jazyk faktúry hore — odberateľovi v zahraničí sa nesmie zabudnúť prepnúť. */}
          <label className="inline-flex items-center gap-2 rounded-md border border-border bg-card px-2 py-1 text-sm">
            <span className="text-[13px] font-semibold text-foreground">{t("Jazyk faktúry")}</span>
            <select
              id="jazyk-dokladu"
              value={form.language}
              onChange={(e) => {
                jazykPevnyRef.current = true;
                setForm({ ...form, language: e.target.value });
              }}
              title={t("Prekladajú sa popisky v PDF, nie názvy položiek a poznámky.")}
              className="rounded-md border border-input bg-background px-2 py-1 text-sm"
            >
              {JAZYKY_DOKLADU.map((j) => (
                <option key={j.kod} value={j.kod}>
                  {j.nazov}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            onClick={() => setAiOpen(true)}
            className="inline-flex items-center gap-2 rounded-md border border-primary/40 bg-primary/10 px-3 py-2 text-sm font-medium text-primary-hover hover:bg-primary/15"
          >
            <Sparkles className="h-4 w-4" /> {t("AI vytvorenie")}
            <kbd className="ml-1 hidden rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-mono sm:inline">
              {mod}K
            </kbd>
          </button>
          </div>
        }
      />
      <PageBody>
        <PoznamkaRezimuDph />
        <UpozornenieZapisVRegistri firma={company} odkaz className="mx-auto mb-4 max-w-6xl" />
        <form onSubmit={submit} className="mx-auto max-w-6xl space-y-6">
          {/*
            Základné a platobné údaje vedľa seba. Pod sebou zaberali na
            monitore dve obrazovky a k položkám sa človek doscrolloval až po
            údajoch, ktoré vypĺňa raz za čas. Na úzkej obrazovke sa mriežka
            zloží späť pod seba.
          */}
          {/* items-stretch: obe karty končia na tej istej čiare, aj keď má jedna menej polí. */}
          <div className="grid gap-6 lg:grid-cols-2">
          {/* SECTION 1 — basic info */}
          <section className="min-w-0 rounded-xl border border-border bg-card p-5">
            <SectionHeader icon={FileText} title={t("Základné údaje")}>
              <CisloDokladuOdznak cislo={cisloNahlad} />
            </SectionHeader>
            {/*
              Jednotné polia (PoleDokladu) v mriežke s pevnými riadkami:
              odberateľ · typ a rad · tri dátumy · platba a mena. Pomocné texty
              a rýchle tlačidlá sú v riadku popisu, aby nerozbíjali výšku riadkov.
            */}
            <MriezkaDokladu>
              <PoleDokladu
                label={t("Odberateľ *")}
                htmlFor="odberatel-dokladu"
                className={bunka.cela}
                doplnok={<EfakturaOdznak odberatel={efOdberatela.udaje} className="min-w-0 truncate" />}
              >
                <CustomerSearch
                  ako="pole"
                  id="odberatel-dokladu"
                  customers={customers}
                  value={form.customer_id}
                  onChange={(id) => setForm({ ...form, customer_id: id })}
                  onCreated={(c) => {
                    setCustomers((prev) => [c, ...prev]);
                    setForm((f) => ({ ...f, customer_id: c.id }));
                  }}
                />
              </PoleDokladu>
              <PoleDokladu label={t("Typ dokladu")} htmlFor="typ-dokladu" className={bunka.polovica}>
                <select
                  id="typ-dokladu"
                  value={form.type}
                  onChange={(e) => setForm({ ...form, type: e.target.value as any })}
                  className={VSTUP_DOKLADU}
                >
                  <option value="regular">{t("Faktúra")}</option>
                  <option value="proforma">{t("Zálohová faktúra")}</option>
                  <option value="credit_note">{t("Dobropis")}</option>
                  <option value="debit_note">{t("Ťarchopis (zvýšenie ceny)")}</option>
                </select>
              </PoleDokladu>
              <VyberRadu
                vzhlad="pole"
                className={bunka.polovica}
                druh={druhPodlaTypuFaktury(form.type)}
                hodnota={form.number_series_id}
                onZmena={(id) => setForm({ ...form, number_series_id: id })}
                onNahlad={setCisloNahlad}
                datum={form.issue_date}
              />
              {(form.type === "credit_note" || form.type === "debit_note") && (
                <div className="col-span-full rounded-lg border border-primary/30 bg-primary/5 p-3">
                  <div className="text-[13px] font-semibold text-foreground">{t("Opravovaná faktúra")}</div>
                  {form.opravuje_fakturu_id ? (
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-sm">
                      <span>
                        {form.type === "debit_note" ? t("Ťarchopis opravuje faktúru") : t("Dobropis opravuje faktúru")}{" "}
                        <strong>{opravujeCislo || t("vybranú faktúru")}</strong> — {t("v účtovníctve aj eFaktúre sa spárujú.")}
                      </span>
                      {form.type === "credit_note" && (
                        <button
                          type="button"
                          onClick={() => predvyplnDobropis(form.opravuje_fakturu_id, true)}
                          className="rounded-md border border-border bg-background px-2 py-1 text-xs hover:bg-secondary"
                        >
                          {t("Načítať jej položky (so mínusom)")}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setPickerOpen("opravuje")}
                        className="text-xs text-primary hover:underline"
                      >
                        {t("Zmeniť")}
                      </button>
                      {form.type === "credit_note" && (
                        <button
                          type="button"
                          onClick={() => {
                            setForm({ ...form, opravuje_fakturu_id: "" });
                            setOpravujeCislo("");
                          }}
                          className="text-xs text-muted-foreground hover:underline"
                        >
                          {t("Samostatný dobropis")}
                        </button>
                      )}
                    </div>
                  ) : (
                    <>
                      <div className="mt-1 flex flex-wrap items-center gap-2">
                        <input
                          value={hladajOpravovanu}
                          onChange={(e) => setHladajOpravovanu(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              void priradPodlaVs();
                            }
                          }}
                          placeholder={t("Číslo faktúry alebo VS")}
                          aria-label={t("Číslo faktúry alebo variabilný symbol")}
                          className="w-48 rounded-md border border-input bg-background px-3 py-1.5 text-sm"
                        />
                        <button
                          type="button"
                          onClick={priradPodlaVs}
                          disabled={hladamOpravovanu || !hladajOpravovanu.trim()}
                          className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50"
                        >
                          {hladamOpravovanu && <Loader2 className="h-4 w-4 animate-spin" />}
                          {t("Priradiť")}
                        </button>
                        <button
                          type="button"
                          onClick={() => setPickerOpen("opravuje")}
                          className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-3 py-1.5 text-sm hover:bg-secondary"
                        >
                          <Link2 className="h-4 w-4" /> {t("Vybrať zo zoznamu")}
                        </button>
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {form.type === "debit_note" ? (
                          <>
                            {t("Ťarchopis musí byť naviazaný na pôvodnú faktúru. Sumy zadávajte kladne — len o koľko sa cena zvyšuje.")}
                          </>
                        ) : (
                          <>
                            {t("Nechajte prázdne pre samostatný dobropis bez väzby na faktúru (napr. zľava za obdobie). Množstvá a ceny zadávajte kladne — dobropis ich od faktúry odpočíta sám.")}
                          </>
                        )}
                      </p>
                    </>
                  )}
                </div>
              )}
              <PoleDokladu
                label={t("Dátum vystavenia")}
                htmlFor="datum-vystavenia"
                className={form.type === "proforma" ? bunka.datumDvojica : bunka.datum}
              >
                <input
                  id="datum-vystavenia"
                  type="date"
                  required
                  value={form.issue_date}
                  onChange={(e) => {
                    const novy = e.target.value;
                    // Splatnosť „o 14 dní“ ostáva o 14 dní aj od nového dátumu vystavenia.
                    setForm((f) => {
                      const dni = dniMedzi(f.issue_date, f.due_date);
                      return {
                        ...f,
                        issue_date: novy,
                        due_date: novy && dni != null && dni >= 0 ? datumPoDnoch(novy, dni) : f.due_date,
                      };
                    });
                  }}
                  className={VSTUP_DOKLADU}
                />
              </PoleDokladu>
              <PoleDokladu
                label={t("Dátum dodania")}
                htmlFor="datum-dodania"
                className={form.type === "proforma" ? bunka.datumDvojica : bunka.datum}
              >
                <input
                  id="datum-dodania"
                  type="date"
                  value={form.delivery_date}
                  onChange={(e) => setForm({ ...form, delivery_date: e.target.value })}
                  className={VSTUP_DOKLADU}
                />
              </PoleDokladu>
              {form.type !== "proforma" && (
                <PoleDokladu
                  label={
                    <>
                      {t(POPIS_DATUM_DPH)}
                      <DatumDphOtaznik druh="vystavena" />
                    </>
                  }
                  htmlFor="datum-dph"
                  className={bunka.datumPosledny}
                >
                  <input
                    id="datum-dph"
                    type="date"
                    value={datumDph}
                    onChange={(e) => {
                      const v = e.target.value;
                      // Rovnaký ako predvolený (alebo prázdny) = znova nasleduje DUZP.
                      setDatumDphRucne(!v || v === predvolenyDph ? null : v);
                    }}
                    className={VSTUP_DOKLADU}
                  />
                  <DatumDphRozdiel datumDph={datumDph} dodanie={form.delivery_date || form.issue_date} />
                </PoleDokladu>
              )}
              <SplatnostPole
                required
                className={bunka.splatnostRiadok}
                odDatumu={form.issue_date}
                value={form.due_date}
                onChange={(v) => setForm((f) => ({ ...f, due_date: v }))}
              />
              <PoleDokladu label={t("Spôsob platby")} htmlFor="sposob-platby" className={bunka.polovica}>
                <select
                  id="sposob-platby"
                  value={form.payment_method}
                  onChange={(e) => {
                    const sposob = e.target.value;
                    setForm((f) => ({
                      ...f,
                      payment_method: sposob,
                      /* Hotovosť: SK eurá na päť centov (zákon o cenách), CZ koruny
                         na celé; Nemecko ani cudzia mena sa nezaokrúhľujú. */
                      rounding_mode: zaokruhlenieDokladu(f.rounding_mode, sposob, krajina, f.currency),
                    }));
                  }}
                  className={VSTUP_DOKLADU}
                >
                  {PAYMENT_METHODS.map((m) => (
                    <option key={m.value} value={m.value}>
                      {t(m.label)}
                    </option>
                  ))}
                </select>
              </PoleDokladu>
              <PoleDokladu label={t("Mena")} htmlFor="mena-dokladu" className={bunka.polovica}>
                <select
                  id="mena-dokladu"
                  value={form.currency}
                  onChange={(e) => {
                    const currency = e.target.value;
                    setForm((f) => ({
                      ...f,
                      currency,
                      rounding_mode: jeHotovost(f.payment_method)
                        ? zaokruhlenieDokladu(f.rounding_mode, f.payment_method, krajina, currency)
                        : f.rounding_mode,
                    }));
                  }}
                  className={VSTUP_DOKLADU}
                >
                  {MENY.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.code} {c.symbol} — {t(c.name)}
                    </option>
                  ))}
                </select>
              </PoleDokladu>
              {jeHotovost(form.payment_method) &&
                form.rounding_mode === "retail" &&
                zaokruhlujeHotovost(krajina, form.currency) && (
                  <p className="col-span-full -mt-2 text-xs text-muted-foreground">
                    {String(form.currency).toUpperCase() === "CZK"
                      ? t("Suma sa zaokrúhli na celé koruny, ako to pri platbe v hotovosti vyžaduje zákon; rozdiel nie je súčasťou základu DPH.")
                      : t("Suma sa zaokrúhli na päť centov, ako to pri platbe v hotovosti ukladá zákon o cenách.")}
                  </p>
                )}
              {stropHotovosti && (
                <p className="col-span-full rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                  {t(stropHotovosti.kluc, stropHotovosti.parametre)}
                </p>
              )}
              {form.payment_method === "bank_transfer" && (
                <VyberUctu
                  companyId={getActiveCompanyId()}
                  value={form.payment_account_id || null}
                  onChange={(id) => setForm((f) => ({ ...f, payment_account_id: id }))}
                  className={`${bunka.cela} [&>span]:mb-1 [&>span]:text-[13px] [&>span]:font-semibold [&>span]:text-foreground [&>select]:h-10 [&>select]:py-0`}
                />
              )}
              <JobPicker
                className={`${bunka.cela} [&>span]:text-[13px] [&>span]:font-semibold [&>select]:h-10 [&>select]:py-0`}
                value={form.job_id}
                onChange={(v) => setForm((f) => ({ ...f, job_id: v }))}
                customerId={form.customer_id || null}
              />
            </MriezkaDokladu>

            {/* Quick action links — pri dobropise a ťarchopise je väzba na faktúru vyššie. */}
            {(form.type === "regular" || form.type === "proforma" || odpocty.length > 0) && (
            <div className="mt-4 flex flex-wrap gap-3 border-t border-border pt-4 text-sm">
              {/* Dobropis a ťarchopis majú väzbu na pôvodnú faktúru vyššie (aj s načítaním položiek). */}
              {form.type !== "credit_note" && form.type !== "debit_note" && (
                <button
                  type="button"
                  onClick={() => setPickerOpen("copy")}
                  className="inline-flex items-center gap-1.5 text-primary hover:underline"
                >
                  <FileDown className="h-4 w-4" /> {t("Načítať položky z dokladu")}
                </button>
              )}
              {/* Zálohu odpočítava len bežná faktúra. */}
              {form.type === "regular" && (
                <button
                  type="button"
                  onClick={() => {
                    // Bez odberateľa by výber ponúkol zálohy všetkých odberateľov.
                    if (!form.customer_id) return toast.error(t("Najprv vyberte odberateľa — ponúknu sa jeho zálohové faktúry."));
                    setPickerOpen("advance");
                  }}
                  className="inline-flex items-center gap-1.5 text-primary hover:underline"
                >
                  <Link2 className="h-4 w-4" />{" "}
                  {odpocty.length ? t("Pridať ďalšiu zálohu") : t("Pridať zálohovú faktúru")}
                </button>
              )}
              {form.type === "regular" && zostavajuceZalohy.length > 0 && (
                /*
                  Upozornenie, nie zákaz: sú prípady, keď sa záloha zámerne
                  vyúčtuje inou faktúrou. Odpočet je preto na jedno kliknutie,
                  ale nikto ho nevnucuje.
                */
                <div className="fk-oznam fk-oznam-pozor w-full rounded-lg p-3 text-sm">
                  <div className="font-medium">
                    {zostavajuceZalohy.length === 1
                      ? t("Odberateľ má zaplatenú zálohu, ktorá ešte nie je zúčtovaná.")
                      : t("Odberateľ má {n} zaplatené zálohy, ktoré ešte nie sú zúčtované.", { n: zostavajuceZalohy.length })}
                  </div>
                  <ul className="mt-2 space-y-1">
                    {zostavajuceZalohy.map((z) => (
                      <li key={z.id} className="flex flex-wrap items-center gap-2">
                        <span className="tabular-nums">
                          <strong>{z.invoice_number}</strong> · {datumNaDoklade(z.issue_date)} ·{" "}
                          {formatujMenu(z.total, z.currency)}
                        </span>
                        {z.doklad_k_platbe && (
                          <span className="text-xs opacity-80">
                            {t("daň priznaná dokladom {cislo}", { cislo: z.doklad_k_platbe })}
                          </span>
                        )}
                        {search.sales_order && z.sales_order_id === search.sales_order && (
                          <span className="text-xs font-medium">{t("k tejto objednávke")}</span>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            // Zálohu v inej mene nemožno odpočítať — suma by sa vzala ako v mene faktúry.
                            if (String(z.currency || "").toUpperCase() !== String(form.currency).toUpperCase())
                              return toast.error(
                                t("Záloha {cislo} je v mene {mena}, faktúra v {menaFaktury}. Odpočítať sa dá len záloha v mene faktúry.", {
                                  cislo: z.invoice_number,
                                  mena: z.currency,
                                  menaFaktury: form.currency,
                                }),
                              );
                            setOdpocty((zoz) =>
                              zoz.some((o) => o.id === z.id)
                                ? zoz
                                : [...zoz, { id: z.id, cislo: z.invoice_number, suma: z.total, mena: z.currency }],
                            );
                            toast.success(t("Záloha {cislo} pripojená", { cislo: z.invoice_number }));
                          }}
                          className="rounded-md bg-warning px-2 py-1 text-xs font-medium text-warning-foreground hover:opacity-90"
                        >
                          {t("Odpočítať")}
                        </button>
                      </li>
                    ))}
                  </ul>
                  <p className="mt-2 text-xs opacity-80">
                    {t("Bez odpočtu zaplatí zákazník to isté plnenie druhýkrát.")}
                  </p>
                </div>
              )}
              {zoZalohy && (
                /* Ostrá faktúra zo zálohy: prečo sa odpočet nepridal alebo nie je celý. */
                <div role="status" className="fk-oznam fk-oznam-pozor w-full rounded-lg p-3 text-sm" data-ostra-zo-zalohy={zoZalohy.druh}>
                  <div className="font-medium">
                    {zoZalohy.druh === "vyuctovana"
                      ? t("Záloha {cislo} je už vyúčtovaná — odpočet sa druhýkrát nepridal.", { cislo: zoZalohy.zaloha })
                      : zoZalohy.druh === "ciastocne"
                        ? t("Časť zálohy {cislo} už odpočítala iná faktúra — odpočítava sa zvyšok {suma}.", {
                            cislo: zoZalohy.zaloha,
                            suma: formatujMenu(zoZalohy.zvysok, form.currency),
                          })
                        : zoZalohy.druh === "ciastocne_uhradena"
                          ? t("Záloha {cislo} nie je uhradená celá — odpočítava sa prijatá suma {suma}.", {
                              cislo: zoZalohy.zaloha,
                              suma: formatujMenu(zoZalohy.prijate, form.currency),
                            })
                          : t("Záloha {cislo} ešte nie je uhradená — odpočet sa nepridal.", { cislo: zoZalohy.zaloha })}
                  </div>
                  {(zoZalohy.druh === "vyuctovana" || zoZalohy.druh === "ciastocne") && zoZalohy.faktury.length > 0 && (
                    <ul className="mt-2 space-y-1">
                      {zoZalohy.faktury.map((f) => (
                        <li key={f.id} className="flex flex-wrap items-center gap-2 tabular-nums">
                          <Link
                            to="/faktury/$id"
                            params={{ id: f.id }}
                            className="cislo-dokladu font-medium text-primary hover:underline"
                          >
                            {f.invoice_number || t("koncept")}
                          </Link>
                          <span className="text-xs opacity-80">
                            {f.issue_date ? datumNaDoklade(f.issue_date) : ""} · {t("odpočítané")}{" "}
                            {formatujMenu(f.suma, form.currency)}
                            {f.status === "draft" ? ` · ${t("koncept")}` : ""}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
              {odpocty.length > 0 && (
                <span className="text-xs text-muted-foreground">
                  {odpocty.length === 1 ? t("Záloha odpočítaná:") : t("Odpočítané zálohy:")}{" "}
                  {odpocty.map((z) => (
                    <span key={z.id} className="mr-2 inline-flex items-center gap-1">
                      <strong>
                        {z.cislo} · {formatujMenu(z.suma, form.currency)}
                      </strong>
                      <button
                        type="button"
                        onClick={() => setOdpocty((zoz) => zoz.filter((o) => o.id !== z.id))}
                        className="text-destructive hover:underline"
                      >
                        {t("Zrušiť")}
                      </button>
                    </span>
                  ))}
                  {odpocty.length > 1 && (
                    <strong className="ml-1">
                      {t("Spolu")} {formatujMenu(totals.advance, form.currency)}
                    </strong>
                  )}
                </span>
              )}
            </div>
            )}
          </section>

          {/* SECTION 1b — payment & symbols */}
          <section className="min-w-0 rounded-xl border border-border bg-card p-5">
            <SectionHeader icon={CreditCard} title={t("Platobné údaje a symboly")} />
            {/* Tie isté polia a mriežka ako Základné údaje (PoleDokladu). */}
            <MriezkaDokladu>
              <PoleDokladu label={t("Variabilný symbol")} htmlFor="vs-dokladu" className={bunka.tretina}>
                <input
                  id="vs-dokladu"
                  value={form.variable_symbol}
                  onChange={(e) => setForm({ ...form, variable_symbol: e.target.value })}
                  placeholder={t("Podľa čísla faktúry")}
                  title={t("Prázdne pole = variabilný symbol sa vezme z čísla faktúry")}
                  className={VSTUP_DOKLADU}
                />
              </PoleDokladu>
              <PoleDokladu label={t("Konštantný symbol")} htmlFor="ks-dokladu" className={bunka.tretina}>
                <ConstantSymbolCombobox
                  id="ks-dokladu"
                  value={form.constant_symbol}
                  onChange={(v) => setForm({ ...form, constant_symbol: v })}
                />
              </PoleDokladu>
              <PoleDokladu label={t("Špecifický symbol")} htmlFor="ss-dokladu" className={bunka.tretinaPosledna}>
                <input
                  id="ss-dokladu"
                  value={form.specific_symbol}
                  onChange={(e) => setForm({ ...form, specific_symbol: e.target.value })}
                  className={VSTUP_DOKLADU}
                />
              </PoleDokladu>
              <PoleDokladu label={t("Číslo objednávky")} htmlFor="objednavka-dokladu" className={bunka.polovica}>
                <input
                  id="objednavka-dokladu"
                  value={form.order_number}
                  onChange={(e) => setForm({ ...form, order_number: e.target.value })}
                  className={VSTUP_DOKLADU}
                />
                <UpozornenieObjednavky
                  companyId={getActiveCompanyId()}
                  customerId={form.customer_id || null}
                  cisloObjednavky={form.order_number}
                />
              </PoleDokladu>
              <PoleDokladu label={t("Spôsob dodania")} htmlFor="dodanie-dokladu" className={bunka.polovica}>
                <select
                  id="dodanie-dokladu"
                  value={form.delivery_method}
                  onChange={(e) => setForm({ ...form, delivery_method: e.target.value })}
                  className={VSTUP_DOKLADU}
                >
                  <option value="">{t("— nevyplnené —")}</option>
                  <option value="personal">{t("Osobne")}</option>
                  <option value="courier">{t("Kuriér")}</option>
                  <option value="post">{t("Pošta")}</option>
                  <option value="electronic">{t("Elektronicky")}</option>
                </select>
              </PoleDokladu>
              <PoleDokladu label={t("Spôsob zaokrúhľovania")} htmlFor="zaokruhlenie-dokladu" className={bunka.cela}>
                <select
                  id="zaokruhlenie-dokladu"
                  value={form.rounding_mode}
                  onChange={(e) => setForm({ ...form, rounding_mode: e.target.value as any })}
                  className={`${VSTUP_DOKLADU} truncate`}
                >
                  <option value="per_item">{t("Po položkách (zaokrúhli každú položku zvlášť)")}</option>
                  <option value="per_document">{t("Za celý doklad (zaokrúhli až finálny súčet)")}</option>
                  {/* Zaokrúhlenie hotovosti: SK na 0,05 €, CZ na celé Kč — Nemecko ho nepozná. */}
                  {krajina !== "DE" || form.rounding_mode === "retail" ? (
                    <option value="retail">
                      {String(form.currency).toUpperCase() === "CZK"
                        ? t("Hotovosť (na celé Kč, CZ pravidlá)")
                        : t("Maloobchod (na 0,05 €, SK pravidlá)")}
                    </option>
                  ) : null}
                </select>
              </PoleDokladu>
            </MriezkaDokladu>
            {/* Pečiatka a podpis — len keď ich firma nahrala vo Vzhľade faktúry. */}
            {company?.stamp_url && (
              <label className="mt-4 flex items-start gap-2 border-t border-border pt-4 text-sm">
                <input
                  type="checkbox"
                  checked={form.zobrazit_peciatku ?? company.invoice_show_stamp !== false}
                  onChange={(e) =>
                    setForm((f) => ({
                      ...f,
                      // Rovnaké ako nastavenie firmy = bez vlastnej voľby (null).
                      zobrazit_peciatku:
                        e.target.checked === (company.invoice_show_stamp !== false) ? null : e.target.checked,
                    }))
                  }
                  className="mt-0.5 h-4 w-4 rounded border-input"
                />
                <span>
                  {t("Zobraziť pečiatku a podpis")}
                  <span className="block text-xs text-muted-foreground">
                    {t("Nahratá pečiatka sa vytlačí vedľa súčtov. Predvolené sa nastavuje vo Vzhľade faktúry.")}
                  </span>
                </span>
              </label>
            )}
          </section>
          </div>

          {/*
            Daňový režim stojí samostatne pod hlavičkou — je to voľba, ktorá mení
            sadzby na položkách, nie ďalší symbol k platbe. Prepínače sú dlaždice,
            nech je na prvý pohľad vidieť, ktorý režim je zapnutý.
          */}
          <section className="rounded-xl border border-border bg-card p-5">
            <SectionHeader icon={Percent} title={t("Daňový režim")} />
            <p className="-mt-1 mb-4 text-xs text-muted-foreground">
              {t(textRezimu("Bežne sa fakturuje so slovenskou DPH. Prepnite len vtedy, keď daň odvedie odberateľ alebo predávate spotrebiteľovi v inom štáte EÚ."))}
            </p>
            <UpozornenieRezimu
              navrh={navrhRezimu}
              form={form}
              cz={czFirma}
              onNastav={() => {
                rezimRucne();
                setForm((f) => ({ ...f, ...poliaZNavrhu(navrhRezimu), oss: false, oss_country: "" }));
              }}
            />
            <div className="grid gap-4 md:grid-cols-2">
              <label
                className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition-colors ${
                  form.reverse_charge
                    ? "border-primary bg-primary/5"
                    : "border-border bg-muted/20 hover:border-primary/40"
                }`}
              >
                <input
                  type="checkbox"
                  checked={form.reverse_charge}
                  onChange={(e) => {
                    rezimRucne();
                    setForm({
                      ...form,
                      reverse_charge: e.target.checked,
                      reverse_charge_type: e.target.checked
                        ? form.reverse_charge_type || "domestic_69"
                        : "",
                      pdp_druh: e.target.checked
                        ? form.pdp_druh || poslednyDruhPdp.current
                        : form.pdp_druh,
                    });
                  }}
                  className="mt-0.5 h-4 w-4 rounded border-input"
                />
                <span className="text-sm">
                  <strong>{t("Prenos daňovej povinnosti (PDP)")}</strong>
                  <span className="mt-0.5 block text-xs text-muted-foreground">
                    {t("DPH neúčtujem — daň odvedie odberateľ. Sadzba na položkách bude 0 %.")}
                  </span>
                </span>
              </label>
              {!form.reverse_charge && (
                <label
                  className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition-colors ${
                    form.oss
                      ? "border-primary bg-primary/5"
                      : "border-border bg-muted/20 hover:border-primary/40"
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={form.oss}
                    onChange={(e) => {
                      rezimRucne();
                      setForm((f) => ({
                        ...f,
                        oss: e.target.checked,
                        oss_country: e.target.checked ? f.oss_country || "AT" : "",
                      }));
                    }}
                    className="mt-0.5 h-4 w-4 rounded border-input"
                  />
                  <span className="text-sm">
                    <strong>{t("Predaj spotrebiteľovi v EÚ (OSS)")}</strong>
                    <span className="mt-0.5 block text-xs text-muted-foreground">
                      {t(textRezimu("Sadzba štátu zákazníka; daň sa odvádza cez jedno kontaktné miesto, nie v slovenskom priznaní."))}
                    </span>
                  </span>
                </label>
              )}
            </div>

            {/* Podrobnosti k zvolenému režimu — pod dlaždicami, nech sa nerozhadzuje mriežka. */}
            {form.reverse_charge && (
              <div className="mt-4 grid items-start gap-4 md:grid-cols-2">
                <label className="block">
                  <span className="text-[13px] font-semibold text-foreground">{t("Druh prenosu")}</span>
                  <select
                    value={form.reverse_charge_type || "domestic_69"}
                    onChange={(e) => {
                      rezimRucne();
                      const typ = e.target.value as typeof form.reverse_charge_type;
                      // Trojstranný obchod je len v EÚ; pri vývoze ostáva tovar alebo služba.
                      setForm({
                        ...form,
                        reverse_charge_type: typ,
                        eu_plnenie:
                          typ === "export" && form.eu_plnenie === "trojstranny" ? "tovar" : form.eu_plnenie,
                      });
                    }}
                    className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  >
                    <option value="domestic_69">
                      {t(textRezimu("Tuzemský prenos podľa §69 zákona o DPH (stavebné práce, kovový odpad…)"))}
                    </option>
                    <option value="eu_b2b">
                      {t("Intrakomunitárne dodanie do EÚ (B2B, odberateľ má IČ DPH)")}
                    </option>
                    <option value="export">{t("Odberateľ mimo EÚ — vývoz tovaru alebo služba mimo EÚ")}</option>
                  </select>
                </label>
                {(form.reverse_charge_type || "domestic_69") === "domestic_69" &&
                  (krajina === "SK" || krajina === "CZ") && (
                    <VyberDruhuPdp
                      krajina={krajina}
                      value={form.pdp_druh}
                      onChange={(v) => setForm({ ...form, pdp_druh: v })}
                    />
                  )}
                {form.reverse_charge_type === "export" && (
                  <label className="block">
                    <span className="text-[13px] font-semibold text-foreground">{t("Druh plnenia")}</span>
                    <select
                      value={form.eu_plnenie === "sluzba" ? "sluzba" : "tovar"}
                      onChange={(e) => {
                        rezimRucne();
                        setForm({ ...form, eu_plnenie: e.target.value as "tovar" | "sluzba" });
                      }}
                      className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                    >
                      <option value="tovar">{t(textRezimu("Vývoz tovaru (oslobodené podľa § 47)"))}</option>
                      <option value="sluzba">{t(textRezimu("Služba mimo EÚ (miesto dodania podľa § 15 ods. 1)"))}</option>
                    </select>
                    <span className="mt-1 block text-xs text-muted-foreground">
                      {t(textRezimu("Vývoz tovaru ide do priznania (r. 13 a 15), služba s miestom dodania mimo EÚ do priznania nepatrí."))}
                    </span>
                  </label>
                )}
                {form.reverse_charge_type === "eu_b2b" && (
                  <label className="block">
                    <span className="text-[13px] font-semibold text-foreground">
                      {t("Druh plnenia do súhrnného výkazu")}
                    </span>
                    <select
                      value={form.eu_plnenie}
                      onChange={(e) => {
                        rezimRucne();
                        setForm({
                          ...form,
                          eu_plnenie: e.target.value as typeof form.eu_plnenie,
                        });
                      }}
                      className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                    >
                      <option value="tovar">{t("Dodanie tovaru")}</option>
                      <option value="sluzba">{t(textRezimu("Dodanie služby (§ 15 ods. 1)"))}</option>
                      <option value="trojstranny">{t("Trojstranný obchod")}</option>
                    </select>
                    <span className="mt-1 block text-xs text-muted-foreground">
                      {t(textRezimu("Tovar ide aj do priznania (r. 13 a 14), služba len do súhrnného výkazu."))}
                    </span>
                  </label>
                )}
                {form.reverse_charge_type === "eu_b2b" &&
                  (() => {
                    const cust = customers.find((c) => c.id === form.customer_id);
                    if (!cust?.ic_dph) return null;
                    return (
                      <div className="md:col-span-2">
                        <OverenieVies
                          companyId={getActiveCompanyId()}
                          icDph={cust.ic_dph}
                          customerId={cust.id}
                          posledne={{
                            platne: cust.vies_platne ?? null,
                            kedy: cust.vies_overene_at ?? null,
                          }}
                        />
                      </div>
                    );
                  })()}
                {form.reverse_charge_type === "eu_b2b" &&
                  (() => {
                    const cust = customers.find((c) => c.id === form.customer_id);
                    const vat = (cust?.ic_dph || "").trim();
                    const chybaIc = chybaIcDphPreDodanieDoEu(vat, krajina);
                    if (!chybaIc) return null;
                    return (
                      <p className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive md:col-span-2">
                        {!cust
                          ? t("Vyberte odberateľa s platným IČ DPH z iného členského štátu EÚ.")
                          : !vat
                            ? t("Odberateľ nemá vyplnené IČ DPH. Pri intrakomunitárnom dodaní je povinné — doplňte ho v karte odberateľa.")
                            : chybaIc === "tuzemske"
                              ? t("Odberateľ má IČ DPH z krajiny firmy ({krajina}). Intrakomunitárne dodanie sa vzťahuje len na iné členské štáty EÚ.", { krajina })
                              : t("IČ DPH odberateľa nie je v platnom EU formáte (napr. CZ12345678).")}
                      </p>
                    );
                  })()}
              </div>
            )}
            {!form.reverse_charge && (form.oss || rezim.platitel) && (
              <div className="mt-4 grid items-start gap-4 md:grid-cols-2">
                {form.oss && (
                  <label className="block">
                    <span className="text-[13px] font-semibold text-foreground">{t("Štát spotreby")}</span>
                    <VyberZoZoznamu
                      ariaLabel={t("Štát spotreby")}
                      value={form.oss_country}
                      onChange={(v) =>
                        // Sadzby riadkov dorovná efekt vyššie podľa štátu spotreby.
                        setForm((f) => ({ ...f, oss_country: v }))
                      }
                      className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                      moznosti={SADZBY_EU.filter((x) => x.kod !== krajina).map((x) => ({
                        value: x.kod,
                        label: `${x.nazov} — ${t("základná {n} %", { n: x.zakladna })}`,
                      }))}
                    />
                  </label>
                )}
                {rezim.platitel && (
                  <label className="block">
                    <span className="text-[13px] font-semibold text-foreground">
                      {t("Osobitná úprava (nepovinné)")}
                    </span>
                    <select
                      value={form.osobitna_uprava}
                      onChange={(e) => setForm({ ...form, osobitna_uprava: e.target.value })}
                      className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                    >
                      <option value="">{t("Bez osobitnej úpravy")}</option>
                      {upravyNaVyber(krajina).map((u) => (
                        <option key={u.kod} value={u.kod}>
                          {t(u.nazov)}
                        </option>
                      ))}
                    </select>
                    <span className="mt-1 block text-xs text-muted-foreground">
                      {krajina === "DE"
                        ? t("Na faktúru sa vytlačí veta podľa § 14a Abs. 6 UStG. Daň sa na takej faktúre samostatne neuvádza — položky zadajte so sadzbou 0 %, daň z rozdielu priznáte sami (KZ 81/86).")
                        : t("Veta sa vytlačí na faktúru; zdaňuje sa len prirážka, nie celá cena.")}
                    </span>
                  </label>
                )}
              </div>
            )}
            {/*
              § 14 Abs. 4 Nr. 9 UStG: stavebné plnenie alebo plnenie s pozemkom
              pre súkromnú osobu — faktúra musí upozorniť na úschovu 2 roky. Ako
              zaškrtnutie na faktúre: z položiek sa to rozoznať nedá a pole na
              každej položke by bolo zbytočne jemné (stačí, že sa jej týka faktúra).
            */}
            {krajina === "DE" && !form.reverse_charge && (
              <label className="mt-4 flex items-start gap-2">
                <input
                  type="checkbox"
                  checked={form.de_hinweis_aufbewahrung}
                  onChange={(e) => setForm({ ...form, de_hinweis_aufbewahrung: e.target.checked })}
                  className="mt-0.5 h-4 w-4 rounded border-input"
                />
                <span className="text-sm">
                  {t("Stavebné plnenie alebo plnenie v súvislosti s pozemkom pre súkromnú osobu")}
                  <span className="block text-xs text-muted-foreground">
                    {t(
                      "Na faktúru sa vytlačí povinné upozornenie, že odberateľ ju musí uchovať dva roky (§ 14 Abs. 4 Nr. 9 UStG).",
                    )}
                  </span>
                </span>
              </label>
            )}
          </section>

          {/*
            Text nad položkami — čoho sa dodávka týka, číslo objednávky,
            obdobie. Bez neho ľudia píšu tieto vety do názvu prvej položky,
            kde potom kazia súčty aj export do účtovníctva.
          */}
          <section className="rounded-xl border border-border bg-card p-5">
            <label className="block">
              <span className="text-[13px] font-semibold text-foreground">
                {t("Text nad položkami")} <span className="text-destructive">*</span>
              </span>
              <textarea
                rows={2}
                required
                value={form.intro_note}
                onChange={(e) => setForm({ ...form, intro_note: e.target.value })}
                placeholder={t("Napríklad: Fakturujeme vám práce podľa objednávky č. 2026/114 za obdobie 1. – 31. 8. 2026.")}
                className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              />
              <span className="mt-1 block text-xs text-muted-foreground">
                {t("Povinný — hovorí, čo sa fakturuje. Položky pod ním sú nepovinné.")}
              </span>
            </label>
          </section>


          {/* SECTION 2 — items */}
          <section className="@container min-w-0 rounded-xl border border-border bg-card p-5">
            <SectionHeader icon={Package} title={t("Položky")}>
              <ProductSearch
                products={products}
                onPick={(p) => {
                  setItems((arr) => {
                    const next = [...arr];
                    const last = next[next.length - 1];
                    const meta = stockByProduct[p.id];
                    const zCennika = podklady
                      ? cenaZPodkladov(podklady, { id: p.id, unit_price: p.unit_price }, 1)
                      : null;
                    const newItem: Item = {
                      name: p.name,
                      description: p.description ?? "",
                      quantity: 1,
                      unit: p.unit ?? "ks",
                      unit_price: zCennika ? zCennika.cena : Number(p.unit_price ?? 0),
                      _dovod:
                        zCennika && zCennika.zdroj !== "zakladna" ? zCennika.dovod : undefined,
                      _zakladna:
                        zCennika && zCennika.zdroj !== "zakladna" ? zCennika.zakladna : undefined,
                      vat_rate: sadzbaVlozenehoRiadku(p.vat_rate),
                      product_id: p.id,
                      stock_item_id: meta?.stock_item_id ?? null,
                      // Colné údaje sa dedia z cenníka (pri skladovej karte z nej).
                      colny_kod: (p as any).colny_kod ?? meta?.colny_kod ?? null,
                      krajina_povodu: (p as any).krajina_povodu ?? meta?.krajina_povodu ?? null,
                      hmotnost_kg: (p as any).hmotnost_kg ?? meta?.hmotnost_kg ?? null,
                      _track_stock: meta?.track_stock ?? false,
                      _available: meta?.available ?? 0,
                      _sku: meta?.sku ?? null,
                    };
                    if (last && !last.name && !last.unit_price) next[next.length - 1] = newItem;
                    else next.push(newItem);
                    return next;
                  });
                }}
                stockByProduct={stockByProduct}
              />
            </SectionHeader>

            {/* desktop table */}
            <div className="hidden @min-[860px]:block">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs font-semibold text-muted-foreground">
                    <th className="py-2 font-medium">{t("Názov")}</th>
                    <th className="py-2 pl-3 font-medium">{t("Mn.")}</th>
                    <th className="py-2 pl-3 font-medium">{t("MJ")}</th>
                    <th className="py-2 pl-3 font-medium text-right">{t("Cena")}</th>
                    <th className="py-2 pl-3 font-medium text-right">{t("Zľava %")}</th>
                    <th className="py-2 pl-3 font-medium">{t("DPH")}</th>
                    <th className="py-2 pl-3 font-medium text-right">{t("Spolu s DPH")}</th>
                    <th><span className="sr-only">{t("Akcie")}</span></th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((it, idx) => (
                    <tr key={idx} className="border-b border-border/60">
                      <td className="py-2 pr-3">
                        <input
                          value={it.name}
                          onChange={(e) => setItem(idx, { name: e.target.value })}
                          placeholder={t("Názov položky")}
                          aria-label={t("Názov položky")}
                          className="w-full rounded-md border border-input bg-background px-2 py-1.5 text-sm hover:border-primary/50 focus:border-primary focus:outline-none focus:ring-2 focus:ring-ring/20"
                        />
                        <PoznamkaPolozky value={it.description} onChange={(v) => setItem(idx, { description: v })} />
                        <ColneUdajePolozky value={it} onChange={(v) => setItem(idx, v)} />
                        <StockHint item={it} warehouseName={warehouseName} znamienko={znForm} />
                      </td>
                      <td className="py-2 pl-3">
                        <CellNum
                          value={it.quantity}
                          onChange={(v) => setItem(idx, { quantity: v })}
                          w="w-16"
                          label={t("Množstvo")}
                        />
                      </td>
                      <td className="py-2 pl-3">
                        <input
                          value={it.unit}
                          onChange={(e) => setItem(idx, { unit: e.target.value })}
                          aria-label={t("Merná jednotka")}
                          className="w-14 rounded-md border border-input bg-background px-2 py-1.5 text-sm hover:border-primary/50 focus:border-primary focus:outline-none focus:ring-2 focus:ring-ring/20"
                        />
                      </td>
                      <td className="py-2 pl-3">
                        <CellNum
                          value={it.unit_price}
                          onChange={(v) => setItem(idx, { unit_price: v, _cena_rucne: true })}
                          w="w-24"
                          align="right"
                          step={KROK_CENY}
                          label={t("Jednotková cena")}
                        />
                        {it._dovod && (
                          <div className="fk-text-uspech pr-2 text-right text-[10px] leading-tight">
                            {it._zakladna != null && it._zakladna !== it.unit_price && (
                              <span className="mr-1 text-muted-foreground line-through">
                                {formatujMenu(it._zakladna, mena.kod)}
                              </span>
                            )}
                            {it._dovod}
                          </div>
                        )}
                      </td>
                      <td className="py-2 pl-3">
                        <CellNum
                          value={it.discount_percent ?? 0}
                          onChange={(v) => setItem(idx, { discount_percent: percentoZlavy(v) })}
                          w="w-16"
                          align="right"
                          label={t("Zľava %")}
                        />
                      </td>
                      <td className="py-2 pl-3">
                        {form.reverse_charge ? (
                          <span
                            className="fk-oznam fk-oznam-pozor inline-block rounded px-2 py-1 text-[10px] font-semibold"
                            title={t("Prenesenie daňovej povinnosti")}
                          >
                            {t("PDP")}
                          </span>
                        ) : (
                          <select
                            value={it.prenesenie ? "pdp" : it.vat_rate}
                            onChange={(e) =>
                              e.target.value === "pdp"
                                ? setItem(idx, { prenesenie: true })
                                : setItem(idx, {
                                    vat_rate: Number(e.target.value),
                                    prenesenie: false,
                                    _dph_rucne: true,
                                  })
                            }
                            title={it.prenesenie ? t("Prenesenie daňovej povinnosti — daň priznáva odberateľ") : undefined}
                            aria-label={t("Sadzba DPH")}
                            className="rounded-md border border-input bg-background px-2 py-1.5 text-sm hover:border-primary/50 focus:border-primary focus:outline-none focus:ring-2 focus:ring-ring/20"
                          >
                            {sadzbyPolozky.map((r) => (
                              <option key={r} value={r}>
                                {r}%
                              </option>
                            ))}
                            {/* Prenesenie len na túto položku — zvyšok faktúry ide s DPH. */}
                            {rezim.platitel && !form.oss && <option value="pdp">{t("PDP (prenesenie)")}</option>}
                            {historickeSadzbyDokladu.length > 0 && (
                              <optgroup label={t("Historické sadzby")}>
                                {historickeSadzbyDokladu.map((h) => (
                                  <option key={h.sadzba} value={h.sadzba}>
                                    {t("{sadzba}% (do {rok})", { sadzba: h.sadzba, rok: h.doRoku })}
                                  </option>
                                ))}
                              </optgroup>
                            )}
                          </select>
                        )}
                      </td>
                      <td className="py-2 pl-3">
                        <CellSpolu
                          hodnota={
                            zakladRiadku(it.quantity, it.unit_price, it.discount_percent) *
                            (form.reverse_charge || it.prenesenie ? 1 : 1 + it.vat_rate / 100)
                          }
                          onZmena={(v) => nastavSpolu(idx, v)}
                          w="w-28"
                        />
                      </td>
                      <td className="py-2 pl-2">
                        <button
                          type="button"
                          onClick={() => setItems(items.filter((_, i) => i !== idx))}
                          aria-label={t("Odstrániť položku")}
                          title={t("Odstrániť položku")}
                          className="rounded p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* mobile cards */}
            <div className="space-y-3 @min-[860px]:hidden">
              {items.map((it, idx) => (
                <div key={idx} className="rounded-lg border border-border p-3">
                  <input
                    value={it.name}
                    onChange={(e) => setItem(idx, { name: e.target.value })}
                    placeholder={t("Názov položky")}
                    aria-label={t("Názov položky")}
                    className="mb-2 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  />
                  {/* Dva odkazy vedľa seba s medzerou — inak sa zliali do „+ Poznámka k položke+ Colný kód“. */}
                  <div className="flex flex-wrap items-start gap-x-4">
                    <PoznamkaPolozky mobil value={it.description} onChange={(v) => setItem(idx, { description: v })} />
                    <ColneUdajePolozky mobil value={it} onChange={(v) => setItem(idx, v)} />
                  </div>
                  <StockHint item={it} warehouseName={warehouseName} znamienko={znForm} />
                  {/* Päť polí v jednom riadku sa na telefóne nezmestilo (DPH ostala „2…“) — dva stĺpce s popiskami. */}
                  <div className="grid grid-cols-2 gap-2">
                    <label className="min-w-0 text-xs text-muted-foreground">
                      {t("Množstvo")}
                      <CellNum w="mt-1 w-full border-input! bg-background! text-foreground" value={it.quantity} onChange={(v) => setItem(idx, { quantity: v })} />
                    </label>
                    <label className="min-w-0 text-xs text-muted-foreground">
                      {t("MJ")}
                      <input
                        value={it.unit}
                        onChange={(e) => setItem(idx, { unit: e.target.value })}
                        className="mt-1 w-full rounded-md border border-input bg-background px-2 py-1.5 text-sm text-foreground"
                      />
                    </label>
                    <label className="min-w-0 text-xs text-muted-foreground">
                      {t("Cena bez DPH")}
                      <CellNum
                        w="mt-1 w-full border-input! bg-background! text-foreground"
                        value={it.unit_price}
                        onChange={(v) => setItem(idx, { unit_price: v, _cena_rucne: true })}
                        step={KROK_CENY}
                      />
                    </label>
                    <label className="min-w-0 text-xs text-muted-foreground">
                      {t("Zľava %")}
                      <CellNum
                        w="mt-1 w-full border-input! bg-background! text-foreground"
                        value={it.discount_percent ?? 0}
                        onChange={(v) => setItem(idx, { discount_percent: percentoZlavy(v) })}
                        title={t("Zľava v %")}
                      />
                    </label>
                    <div className="col-span-2 min-w-0 text-xs text-muted-foreground">
                      {t("DPH")}
                    {form.reverse_charge ? (
                      <span className="fk-oznam fk-oznam-pozor mt-1 flex items-center justify-center rounded px-2 py-1.5 text-[10px] font-semibold">
                        {t("PDP")}
                      </span>
                    ) : (
                      <select
                        aria-label={t("Sadzba DPH")}
                        value={it.prenesenie ? "pdp" : it.vat_rate}
                        onChange={(e) =>
                          e.target.value === "pdp"
                            ? setItem(idx, { prenesenie: true })
                            : setItem(idx, {
                                vat_rate: Number(e.target.value),
                                prenesenie: false,
                                _dph_rucne: true,
                              })
                        }
                        className="mt-1 w-full rounded-md border border-input bg-background px-2 py-1.5 text-sm text-foreground"
                      >
                        {sadzbyPolozky.map((r) => (
                          <option key={r} value={r}>
                            {r}%
                          </option>
                        ))}
                            {/* Prenesenie len na túto položku — zvyšok faktúry ide s DPH. */}
                            {rezim.platitel && !form.oss && <option value="pdp">{t("PDP (prenesenie)")}</option>}
                        {historickeSadzbyDokladu.length > 0 && (
                          <optgroup label={t("Historické sadzby")}>
                            {historickeSadzbyDokladu.map((h) => (
                              <option key={h.sadzba} value={h.sadzba}>
                                {t("{sadzba}% (do {rok})", { sadzba: h.sadzba, rok: h.doRoku })}
                              </option>
                            ))}
                          </optgroup>
                        )}
                      </select>
                    )}
                    </div>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-sm">
                    <span className="flex items-center gap-2">
                      <span className="whitespace-nowrap text-[13px] font-semibold text-foreground">{t("Spolu s DPH")}</span>
                      <CellSpolu
                        hodnota={
                          zakladRiadku(it.quantity, it.unit_price, it.discount_percent) *
                          (form.reverse_charge || it.prenesenie ? 1 : 1 + it.vat_rate / 100)
                        }
                        onZmena={(v) => nastavSpolu(idx, v)}
                        w="w-28"
                      />
                      <span className="text-muted-foreground">{form.currency}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setItems(items.filter((_, i) => i !== idx))}
                      aria-label={t("Odstrániť položku")}
                      className="text-destructive"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <p className="mt-3 text-xs text-muted-foreground">
              {t("Do stĺpca „Spolu s DPH“ sa dá napísať suma, na ktorej ste sa dohodli — jednotková cena bez dane sa dopočíta sama.")}
            </p>
            <button
              type="button"
              onClick={() => setItems([...items, { ...EMPTY_ITEM, vat_rate: zakladnaSadzba }])}
              className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-dashed border-border px-3 py-2 text-sm text-muted-foreground hover:bg-muted/40 hover:text-foreground"
            >
              <Plus className="h-3.5 w-3.5" /> {t("Pridať položku")}
              <kbd className="ml-1 hidden rounded bg-muted px-1.5 py-0.5 text-[10px] font-mono sm:inline">
                {mod}I
              </kbd>
            </button>
            {/*
              Odpočet zálohy a dodací list priamo pri položkách — tam ich človek
              hľadá. Záloha sa odpočíta v súčtoch (Odpočet zálohy) ako doteraz.
            */}
            {form.type === "regular" && (
              <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
                <button
                  type="button"
                  onClick={() => {
                    if (!form.customer_id) return toast.error(t("Najprv vyberte odberateľa — ponúknu sa jeho zálohové faktúry."));
                    setPickerOpen("advance");
                  }}
                  className="inline-flex items-center gap-1.5 text-primary hover:underline"
                >
                  <Link2 className="h-4 w-4" />
                  {odpocty.length ? t("Pridať ďalšiu uhradenú zálohu") : t("Pridať uhradenú zálohu")}
                </button>
                <label className="inline-flex min-w-0 items-center gap-2">
                  <input
                    type="checkbox"
                    checked={form.dodaci_list}
                    onChange={(e) => setForm((f) => ({ ...f, dodaci_list: e.target.checked }))}
                    className="h-4 w-4 rounded border-input"
                  />
                  <Truck className="h-4 w-4 shrink-0 text-muted-foreground" />
                  <span>{t("Táto faktúra slúži zároveň ako dodací list v prípade dodania tovaru a ako preberací protokol v prípade dodania služby")}</span>
                </label>
              </div>
            )}
          </section>

          {/* SECTION 3 — totals */}
          <section className="rounded-xl border border-border bg-card p-5">
            <div className="ml-auto max-w-sm space-y-2 text-sm">
              {/*
                Zľava na celý doklad — dohodne sa až na konci, preto stojí
                pri súčtoch, nie v hlavičke. Rozpočíta sa pomerne medzi
                sadzby DPH, riadky ostanú nedotknuté.
              */}
              <div className="flex items-center justify-between gap-2 pb-1">
                <span className="text-[13px] font-semibold text-foreground">{t("Zľava na doklad")}</span>
                <span className="flex items-center gap-1">
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    inputMode="decimal"
                    value={form.discount_value || ""}
                    placeholder="0"
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      setForm((f) => ({
                        ...f,
                        discount_value: v,
                        discount_type: v > 0 ? f.discount_type || "percent" : f.discount_type,
                      }));
                    }}
                    className="w-24 rounded-md border border-input bg-background px-2 py-1.5 text-right text-sm tabular-nums"
                  />
                  <select
                    value={form.discount_type || "percent"}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, discount_type: e.target.value as TypZlavy }))
                    }
                    aria-label={t("Typ zľavy")}
                    className="rounded-md border border-input bg-background px-2 py-1.5 text-sm"
                  >
                    <option value="percent">%</option>
                    <option value="amount">{form.currency}</option>
                  </select>
                </span>
              </div>
              {totals.zlava > 0 && (
                <>
                  <div className="flex justify-between text-muted-foreground">
                    <span>{t("Medzisúčet")}</span>
                    <span className="whitespace-nowrap tabular-nums">
                      {formatujMenu(zobrazene.medzisucet, form.currency)}
                    </span>
                  </div>
                  <div className="flex justify-between text-muted-foreground">
                    <span>{t("Zľava")}</span>
                    <span className="whitespace-nowrap tabular-nums">
                      −{formatujMenu(totals.zlava, form.currency)}
                    </span>
                  </div>
                </>
              )}
              <div className="flex justify-between">
                <span className="text-muted-foreground">{t("Bez DPH")}</span>
                <span className="whitespace-nowrap tabular-nums">
                  {formatujMenu(zobrazene.subtotal, form.currency)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">{t("DPH")}</span>
                <span className="whitespace-nowrap tabular-nums">
                  {formatujMenu(zobrazene.vat_total, form.currency)}
                </span>
              </div>
              <RozpisDph
                skupiny={rozpisSadzieb}
                mena={form.currency}
                naZobrazenie={(n) => sumaFormulara(n, znForm)}
              />
              <div className="flex justify-between border-t border-border pt-2 text-base font-semibold">
                <span>{t("Celkom")}</span>
                <span className="whitespace-nowrap tabular-nums">
                  {formatujMenu(zobrazene.total, form.currency)}
                </span>
              </div>
              {totals.advance > 0 && (
                <>
                  <div className="flex justify-between text-muted-foreground">
                    <span>{t("Odpočet zálohy")}</span>
                    <span className="whitespace-nowrap tabular-nums">
                      −{formatujMenu(totals.advance, form.currency)}
                    </span>
                  </div>
                  <div className="flex justify-between border-t border-border pt-2 text-lg font-bold">
                    <span>{t("K úhrade")}</span>
                    <span className="whitespace-nowrap tabular-nums text-primary">
                      {formatujMenu(zobrazene.payable, form.currency)}
                    </span>
                  </div>
                </>
              )}
              {/* Dobropis nikto neuhrádza — stačí riadok Celkom nad tým. */}
              {totals.advance === 0 && form.type !== "credit_note" && (
                <div className="flex justify-between text-lg font-bold">
                  <span>{t("K úhrade")}</span>
                  <span className="whitespace-nowrap tabular-nums text-primary">
                    {formatujMenu(zobrazene.total, form.currency)}
                  </span>
                </div>
              )}
            </div>
          </section>

          {/* SECTION 4 — advanced */}
          <section className="rounded-xl border border-border bg-card">
            <button
              type="button"
              onClick={() => setAdvancedOpen((v) => !v)}
              className="flex w-full items-center justify-between p-5 text-left"
            >
              <SectionHeader icon={Calendar} title={t("Rozšírené nastavenia")} />
              {advancedOpen ? (
                <ChevronUp className="h-4 w-4 text-muted-foreground" />
              ) : (
                <ChevronDown className="h-4 w-4 text-muted-foreground" />
              )}
            </button>
            {advancedOpen && (
              <div className="grid gap-4 p-5 pt-0">
                <label className="block">
                  <span className="text-[13px] font-semibold text-foreground">{t("Poznámka")}</span>
                  <textarea
                    rows={3}
                    value={form.notes}
                    onChange={(e) => setForm({ ...form, notes: e.target.value })}
                    placeholder={t("Voliteľná poznámka, ktorá sa zobrazí na faktúre")}
                    className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  />
                </label>
                <PreddefinovanaPoznamka
                  companyId={getActiveCompanyId()}
                  agenda="faktura"
                  onVyber={(text) => setForm((f) => ({ ...f, notes: vlozDoPoznamky(f.notes, text) }))}
                />
              </div>
            )}
          </section>

          {/* Meno a kontakt v pätičke faktúry — len správca firmy. */}
          <KontaktNaFaktureSekcia kontakt={kontaktNaFakture} />

          {/* Účtovné nastavenia — zaúčtovanie hneď pri vystavení, nie až v detaile. */}
          <UctovneNastaveniaFaktury
            companyId={getActiveCompanyId()}
            typ={form.type}
            odberatel={(() => {
              const c = customers.find((x) => x.id === form.customer_id);
              return c ? { ico: c.ico, name: c.name, dic: c.dic, icDph: c.ic_dph } : null;
            })()}
            reverseCharge={form.reverse_charge}
            predvyplnitClenenie={form.type === "credit_note" || form.type === "debit_note"}
            kvDoklad={{
              // Kým faktúra nemá sumu, nevie sa, či nesie DPH — ukáže sa bežné určenie.
              maDph: Number(totals.total ?? 0)
                ? Math.abs(Number(totals.vat_total ?? 0)) >= 0.005
                : undefined,
              reverseChargeType: form.reverse_charge_type || null,
              krajinaOdberatela: customers.find((x) => x.id === form.customer_id)?.country ?? null,
              opravny: Boolean(form.opravuje_fakturu_id),
            }}
            kody={{ predkontacia: form.predkontacia, clenenie: form.clenenie, kv: form.kv }}
            onKody={(k) => setForm((f) => ({ ...f, ...k }))}
            datumDane={datumDph}
            onDatumDane={(v) => setDatumDphRucne(!v || v === predvolenyDph ? null : v)}
            sposobPlatby={form.payment_method}
            onSposobPlatby={(sposob) =>
              setForm((f) => ({
                ...f,
                payment_method: sposob,
                rounding_mode: zaokruhlenieDokladu(f.rounding_mode, sposob, krajina, f.currency),
              }))
            }
          />

          {/* SECTION 5 — actions */}
          <div /*
              Plávajúce tlačidlo pomoci sedí v pravom dolnom rohu a prekrývalo
              „Vystaviť faktúru" — na užšom okne z neho ostalo „Vystaviť fak…".
              Lišta si preto vpravo nechá miesto.
            */
            className="sticky bottom-4 z-10 flex flex-col-reverse gap-2 rounded-xl border border-border bg-card/95 p-4 pr-20 backdrop-blur sm:flex-row sm:items-center sm:justify-between">
            {/* Na telefóne klávesnicu nikto nemá — nápoveda by lištu len zvýšila a zakryla viac obsahu. */}
            <div className="hidden text-xs text-muted-foreground sm:block">
              <kbd className="rounded bg-muted px-1.5 py-0.5 font-mono">{mod}↵</kbd> {t("uložiť")} ·
              <kbd className="ml-1 rounded bg-muted px-1.5 py-0.5 font-mono">{mod}K</kbd> AI
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => navigate({ to: "/faktury" })}
                className="rounded-md border border-border bg-card px-4 py-2 text-sm font-medium hover:bg-secondary"
              >
                {t("Zrušiť")}
              </button>
              <button
                type="submit"
                disabled={submitting}
                onClick={() => (poVystaveniRef.current = "pdf")}
                title={t("Vystaviť a stiahnuť PDF")}
                aria-label={t("Vystaviť a stiahnuť PDF")}
                className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-3 py-2 text-sm font-medium hover:bg-secondary disabled:opacity-60"
              >
                <FileDown className="h-4 w-4" />
                {/* Na telefóne krátko — štyri dlhé tlačidlá lepkavej lišty zakrývali štvrtinu obrazovky. */}
                <span className="sm:hidden">{t("PDF")}</span>
                <span className="hidden sm:inline">{t("Vystaviť a stiahnuť PDF")}</span>
              </button>
              <button
                type="submit"
                disabled={submitting}
                onClick={() => (poVystaveniRef.current = "email")}
                title={t("Vystaviť a odoslať e-mailom")}
                aria-label={t("Vystaviť a odoslať e-mailom")}
                className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-3 py-2 text-sm font-medium hover:bg-secondary disabled:opacity-60"
              >
                <Mail className="h-4 w-4" />
                {/* Na telefóne krátko — štyri dlhé tlačidlá lepkavej lišty zakrývali štvrtinu obrazovky. */}
                <span className="sm:hidden">{t("E-mail")}</span>
                <span className="hidden sm:inline">{t("Vystaviť a odoslať e-mailom")}</span>
              </button>
              <button
                id="invoice-submit"
                type="submit"
                disabled={submitting}
                onClick={() => (poVystaveniRef.current = "")}
                className="inline-flex items-center gap-2 rounded-md bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-60"
              >
                {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                {form.type === "credit_note"
                  ? t("Vystaviť dobropis")
                  : form.type === "debit_note"
                    ? t("Vystaviť ťarchopis")
                    : form.type === "proforma"
                    ? t("Vystaviť zálohovú faktúru")
                    : t("Vystaviť faktúru")}
              </button>
            </div>
          </div>
        </form>

        {aiOpen && (
          <AiModal
            prompt={aiPrompt}
            setPrompt={setAiPrompt}
            loading={aiLoading}
            onClose={() => setAiOpen(false)}
            onRun={runAi}
          />
        )}

        {pickerOpen && (
          <InvoicePickerModal
            mode={pickerOpen}
            customerId={form.customer_id || null}
            mena={form.currency}
            druhOpravy={form.type === "debit_note" ? "debit_note" : "credit_note"}
            onClose={() => setPickerOpen(null)}
            onPickCopy={(loaded) => {
              setItems(
                loaded.map((it) => ({ ...EMPTY_ITEM, ...it, vat_rate: sadzbaVlozenehoRiadku(it.vat_rate) })),
              );
              toast.success(t("Načítané položky: {n}", { n: loaded.length }));
              setPickerOpen(null);
            }}
            onPickAdvance={(inv) => {
              if (pickerOpen === "opravuje") {
                setForm((f) => ({ ...f, opravuje_fakturu_id: inv.id }));
                setOpravujeCislo(inv.invoice_number);
                /* Prevezme odberateľa, menu, jazyk a režim opravovanej faktúry ako
                   pri vyhľadaní podľa čísla; prázdny dobropis aj jej položky. */
                const druh = form.type === "debit_note" ? "debit_note" : "credit_note";
                const prazdny = items.every((i) => !i.name.trim() && !Number(i.unit_price));
                void predvyplnDobropis(inv.id, prazdny, druh).then(() => {
                  if (!prazdny)
                    toast.success(
                      druh === "debit_note"
                        ? t("Ťarchopis opravuje faktúru {cislo}", { cislo: inv.invoice_number })
                        : t("Dobropis opravuje faktúru {cislo}", { cislo: inv.invoice_number }),
                    );
                });
              } else {
                setOdpocty((zoz) =>
                  zoz.some((o) => o.id === inv.id)
                    ? zoz
                    : [
                        ...zoz,
                        { id: inv.id, cislo: inv.invoice_number, suma: Number(inv.total), mena: inv.currency },
                      ],
                );
                toast.success(t("Záloha pripojená: {cislo}", { cislo: inv.invoice_number }));
              }
              setPickerOpen(null);
            }}
          />
        )}
      </PageBody>
    </>
  );
}

function SectionHeader({
  icon: Icon,
  title,
  children,
}: {
  icon: any;
  title: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="mb-4 flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-2">
      <div className="flex min-w-0 items-center gap-2">
        <Icon className="h-4 w-4 shrink-0 text-primary" />
        <h2 className="text-sm font-semibold text-foreground">{title}</h2>
      </div>
      {children}
    </div>
  );
}

function CellNum({
  value,
  onChange,
  w = "w-20",
  align = "left",
  /* Množstvo si vystačí s dvoma miestami, cena ich potrebuje päť. */
  step = "0.01",
  title,
  label,
}: {
  value: number;
  onChange: (v: number) => void;
  w?: string;
  align?: "left" | "right";
  step?: string;
  title?: string;
  /** Meno poľa pre čítačku — v tabuľke položiek ho nedáva žiadny `<label>`. */
  label?: string;
}) {
  /*
    Nula sa v poli nezobrazuje — je len sivo ako nápoveda, aby sa po kliknutí
    dalo hneď písať a nemusela sa najprv mazať. Kým sa píše, pole drží vlastný
    text (inak by „0,“ alebo „1.“ preskočilo).
  */
  const [rozpisane, setRozpisane] = useState<string | null>(null);
  return (
    <input
      type="number"
      step={step}
      inputMode="decimal"
      title={title}
      aria-label={label ?? title}
      placeholder="0"
      value={rozpisane ?? (Number(value) === 0 ? "" : value)}
      onChange={(e) => {
        setRozpisane(e.target.value);
        onChange(Number(e.target.value));
      }}
      onBlur={() => setRozpisane(null)}
      className={`${w} rounded-md border border-input bg-background px-2 py-1.5 text-sm tabular-nums hover:border-primary/50 focus:border-primary focus:outline-none focus:ring-2 focus:ring-ring/20 ${align === "right" ? "text-right" : ""}`}
    />
  );
}

/**
 * Suma riadku s DPH, ktorá sa dá aj prepísať.
 *
 * Kým sa v poli píše, drží si vlastný text — inak by prepočet jednotkovej
 * ceny vrátil zaokrúhlenú hodnotu späť a číslo pod prstami by poskakovalo.
 * Po opustení poľa sa ukáže presne to, čo z riadku vychádza.
 */
function CellSpolu({
  hodnota,
  onZmena,
  w = "w-24",
}: {
  hodnota: number;
  onZmena: (v: number) => void;
  w?: string;
}) {
  const { t } = useT();
  const [rozpisane, setRozpisane] = useState<string | null>(null);
  return (
    <input
      type="number"
      step="0.01"
      inputMode="decimal"
      title={t("Suma s DPH — cena bez dane sa dopočíta")}
      aria-label={t("Spolu s DPH")}
      placeholder="0.00"
      // Nulová suma sa nepíše do poľa, je len nápovedou — klik a hneď sa píše.
      value={rozpisane ?? (Number.isFinite(hodnota) && hodnota !== 0 ? hodnota.toFixed(2) : "")}
      onChange={(e) => {
        setRozpisane(e.target.value);
        onZmena(Number(e.target.value));
      }}
      onBlur={() => setRozpisane(null)}
      className={`${w} rounded-md border border-input bg-background px-2 py-1.5 text-right text-sm font-medium tabular-nums hover:border-primary/50 focus:border-primary focus:outline-none focus:ring-2 focus:ring-ring/20`}
    />
  );
}

const modalInput =
  "w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:border-primary focus:outline-none";

function Field({
  label,
  children,
  className,
}: {
  label: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={className}>
      <label className="text-[13px] font-semibold text-foreground">{label}</label>
      <div className="mt-1">{children}</div>
    </div>
  );
}

function ProductSearch({
  products,
  onPick,
  stockByProduct,
}: {
  products: any[];
  onPick: (p: any) => void;
  stockByProduct: Record<string, StockMeta>;
}) {
  const { t } = useT();
  const mena = useMenaFirmy();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function onDoc(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);

  // Hľadá sa bez ohľadu na diakritiku („c“ nájde aj „č“)
  const filtered = q
    ? products.filter((p) => normalizuj(p.name).includes(normalizuj(q))).slice(0, 8)
    : products.slice(0, 8);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-1.5 text-sm hover:bg-secondary"
      >
        <Search className="h-3.5 w-3.5" /> {t("Z katalógu")}
      </button>
      {open && (
        <div className="absolute right-0 top-full z-20 mt-1 w-80 rounded-lg border border-border bg-card shadow-lg">
          <div className="flex items-center gap-2 border-b border-border px-3 py-2">
            <Search className="h-4 w-4 text-muted-foreground" />
            <input
              autoFocus
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={t("Hľadať produkt…")}
              className="flex-1 bg-transparent text-sm outline-none"
            />
          </div>
          <ul className="max-h-64 overflow-auto py-1">
            {filtered.length === 0 && (
              <li className="px-3 py-2 text-sm text-muted-foreground">{t("Žiadne produkty")}</li>
            )}
            {filtered.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  onClick={() => {
                    onPick(p);
                    setOpen(false);
                    setQ("");
                  }}
                  className="flex w-full items-center justify-between px-3 py-2 text-left text-sm hover:bg-muted/60"
                >
                  <span className="flex flex-col">
                    <span>{p.name}</span>
                    {stockByProduct[p.id]?.track_stock && (
                      <span
                        className={`text-[11px] ${stockByProduct[p.id].available <= 0 ? "text-destructive" : "text-muted-foreground"}`}
                      >
                        {t("Sklad:")} {stockByProduct[p.id].available} {p.unit ?? "ks"}
                      </span>
                    )}
                  </span>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {formatujMenu(Number(p.unit_price), mena.kod)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function StockHint({
  item,
  warehouseName,
  znamienko = 1,
}: {
  item: Item;
  warehouseName: string;
  /** Pri dobropise −1 — kladné množstvo vo formulári tovar na sklad vracia. */
  znamienko?: 1 | -1;
}) {
  const { t } = useT();
  if (!item.stock_item_id || !item._track_stock) return null;
  const available = Number(item._available ?? 0);
  const insufficient = znamienko * Number(item.quantity) > available;
  return (
    <div
      className={`mt-1 inline-flex items-center gap-1 text-[11px] ${insufficient ? "text-destructive" : "text-muted-foreground"}`}
    >
      {insufficient && <AlertTriangle className="h-3 w-3" />}
      {insufficient ? (
        <>
          {t("Na sklade nie je dostatok kusov. Dostupné: {n}", { n: available })}
          {warehouseName ? ` · ${warehouseName}` : ""}
        </>
      ) : (
        <>
          {t("Sklad:")} {available} {item.unit}
          {warehouseName ? ` · ${warehouseName}` : ""}
          {item._sku ? ` · ${item._sku}` : ""}
        </>
      )}
    </div>
  );
}

function AiModal({
  prompt,
  setPrompt,
  loading,
  onClose,
  onRun,
}: {
  prompt: string;
  setPrompt: (v: string) => void;
  loading: boolean;
  onClose: () => void;
  onRun: () => void;
}) {
  const { t } = useT();
  useZatvorNaEscape(onClose);
  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-background/60 p-4 pt-24 backdrop-blur"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t("Faktúra z dokumentu")}
        className="w-full max-w-xl rounded-2xl border border-border bg-card p-5 shadow-2xl max-h-[calc(100dvh-2rem)] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center gap-2">
          <Sparkles className="h-5 w-5 text-primary" />
          <h3 className="font-semibold">{t("AI vytvorenie faktúry")}</h3>
        </div>
        <p className="mb-3 text-sm text-muted-foreground">
          {t("Opíšte faktúru bežnou rečou — AI vyplní položky, ceny a DPH.")}
        </p>
        <textarea
          autoFocus
          rows={5}
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === "Enter") onRun();
          }}
          placeholder={t("Napr. 10 hodín konzultácií po 60 € pre Acme s.r.o. + licencia softvéru 240 € s DPH")}
          className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
        />
        <div className="mt-3 flex items-center justify-between">
          <span className="text-xs text-muted-foreground">
            <Command className="inline h-3 w-3" />↵ {t("spustiť")}
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-border px-3 py-1.5 text-sm hover:bg-secondary"
            >
              {t("Zrušiť")}
            </button>
            <button
              type="button"
              onClick={onRun}
              disabled={loading || !prompt.trim()}
              className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-1.5 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-60"
            >
              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Sparkles className="h-4 w-4" />
              )}
              {t("Vygenerovať")}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function InvoicePickerModal({
  mode,
  customerId,
  mena,
  druhOpravy = "credit_note",
  onClose,
  onPickCopy,
  onPickAdvance,
}: {
  mode: "copy" | "advance" | "opravuje";
  /** Zálohy sa ponúkajú len vybraného odberateľa. */
  customerId?: string | null;
  /** Mena faktúry — záloha v inej mene sa odpočítať nedá. */
  mena?: string | null;
  /** Dobropis alebo ťarchopis — podľa toho titulok výberu. */
  druhOpravy?: "credit_note" | "debit_note";
  onClose: () => void;
  onPickCopy: (items: Partial<Item>[]) => void;
  onPickAdvance: (inv: { id: string; invoice_number: string; total: number; currency?: string | null }) => void;
}) {
  const { t } = useT();
  useZatvorNaEscape(onClose);
  const [list, setList] = useState<any[]>([]);
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const cid = getActiveCompanyId();
    if (!cid) return;
    let query = supabase
      .from("invoices")
      .select("id, invoice_number, variable_symbol, customer_name, total, currency, issue_date, type, status, oprava_25a")
      .eq("company_id", cid)
      .is("deleted_at", null)
      .order("issue_date", { ascending: false })
      .limit(50);
    if (mode === "advance") {
      /*
        Odpočítava sa uhradená záloha toho istého odberateľa v mene faktúry.
        Bez odberateľa sa nenačíta nič — inak by sa ponúkli zálohy všetkých.
      */
      if (!customerId) {
        setList([]);
        setLoading(false);
        return;
      }
      query = query.eq("type", "proforma").eq("status", "paid").eq("customer_id", customerId);
      if (mena) query = query.eq("currency", mena);
    }
    // Opravný doklad opravuje vystavenú bežnú faktúru — nie koncept, storno, zálohovú ani iný dobropis.
    if (mode === "opravuje")
      query = query.eq("type", "regular").not("status", "in", "(draft,cancelled)");
    query.then(({ data }) => {
      setList(data ?? []);
      setLoading(false);
    });
  }, [mode, customerId, mena]);

  const filtered = q
    ? list.filter((i) =>
        `${i.invoice_number} ${i.variable_symbol ?? ""} ${i.customer_name ?? ""}`
          .toLowerCase()
          .includes(q.toLowerCase()),
      )
    : list;

  async function handlePick(inv: any) {
    if (mode === "advance" || mode === "opravuje") {
      onPickAdvance({
        id: inv.id,
        invoice_number: inv.invoice_number,
        total: Number(inv.total),
        currency: inv.currency,
      });
      return;
    }
    const { data } = await supabase
      .from("invoice_items")
      .select("name, description, quantity, unit, unit_price, vat_rate, colny_kod, krajina_povodu, hmotnost_kg, prenesenie")
      .eq("invoice_id", inv.id)
      .order("position");
    // Z dobropisu sa položky preberú tak, ako ich ukazuje — kladne.
    const zn = znamienkoZobrazenia(inv);
    // Colné údaje a prenesenie idú s položkou (napr. vyúčtovanie zálohovej faktúry).
    onPickCopy(
      (data ?? []).map((r: any) => ({
        ...r,
        quantity: zn * Number(r.quantity) || 0,
        colny_kod: r.colny_kod ?? null,
        krajina_povodu: r.krajina_povodu ?? null,
        hmotnost_kg: r.hmotnost_kg ?? null,
        prenesenie: Boolean(r.prenesenie),
      })) as Partial<Item>[],
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t("Výber faktúry")}
        className="w-full max-w-2xl rounded-2xl border border-border bg-card shadow-xl max-h-[calc(100dvh-2rem)] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-border px-5 py-3">
          <h3 className="text-sm font-semibold">
            {mode === "copy"
              ? t("Načítať položky z dokladu")
              : mode === "opravuje"
                ? druhOpravy === "debit_note"
                  ? t("Ktorú faktúru ťarchopis opravuje")
                  : t("Ktorú faktúru dobropis opravuje")
                : t("Vybrať zálohovú faktúru")}
          </h3>
          <button aria-label={t("Zavrieť")} type="button" onClick={onClose} className="rounded-md p-1 hover:bg-muted">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="border-b border-border px-3 py-2">
          <div className="flex items-center gap-2">
            <Search className="h-4 w-4 text-muted-foreground" />
            <input
              autoFocus
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={t("Hľadať podľa čísla, VS alebo odberateľa…")}
              className="flex-1 bg-transparent text-sm outline-none"
            />
          </div>
        </div>
        <ul className="max-h-96 overflow-auto">
          {loading && <li className="p-4 text-sm text-muted-foreground">{t("Načítavam…")}</li>}
          {!loading && filtered.length === 0 && (
            <li className="p-4 text-sm text-muted-foreground">
              {mode === "advance"
                ? t("Žiadne uhradené zálohové faktúry odberateľa v mene {mena}.", { mena: mena ?? "" })
                : t("Žiadne faktúry.")}
            </li>
          )}
          {filtered.map((inv) => (
            <li key={inv.id} className="border-b border-border last:border-0">
              <button
                type="button"
                onClick={() => handlePick(inv)}
                className="flex w-full items-center justify-between px-4 py-3 text-left text-sm hover:bg-muted/60"
              >
                <div>
                  <div className="font-medium">{inv.invoice_number}</div>
                  <div className="text-xs text-muted-foreground">
                    {inv.customer_name} · {datumNaDoklade(inv.issue_date)}
                    {/* Odpočítava sa uhradená záloha — neuhradenú je vidieť hneď. */}
                    {mode === "advance" &&
                      (inv.status === "paid" ? (
                        <span className="fk-text-uspech ml-1">· {t("uhradená")}</span>
                      ) : (
                        <span className="fk-text-pozor ml-1">· {t("neuhradená")}</span>
                      ))}
                  </div>
                </div>
                <div className="tabular-nums font-medium">
                  {formatujMenu(sumaNaZobrazenie(inv, inv.total), inv.currency)}
                </div>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/**
 * Upozornenie k daňovému režimu podľa odberateľa — čo sme nastavili sami,
 * alebo prečo sa súčasný režim s odberateľom nezhoduje.
 */
function UpozornenieRezimu({
  navrh,
  form,
  onNastav,
  cz = false,
}: {
  navrh: NavrhRezimu;
  form: { reverse_charge: boolean; reverse_charge_type: string; eu_plnenie: string; oss: boolean };
  onNastav: () => void;
  /** Česká firma — paragrafy zákona 235/2004 Sb. namiesto slovenských. */
  cz?: boolean;
}) {
  const { t } = useT();
  if (navrh.druh === "tuzemsko") return null;
  if (navrh.druh === "eu_spotrebitel") {
    if (form.oss || form.reverse_charge) return null;
    return (
      <p role="note" className="mb-4 rounded-lg border border-primary/30 bg-primary/5 p-3 text-sm">
        {t(
          "Odberateľ z krajiny {krajina} nemá IČ DPH — ako spotrebiteľovi mu fakturujete s DPH. Ak ste za rok prekročili 10 000 € predaja spotrebiteľom v celej EÚ alebo ste prihlásený do OSS, zapnite Predaj spotrebiteľovi v EÚ (OSS). Ak ide o firmu, doplňte jej IČ DPH v karte odberateľa.",
          { krajina: navrh.krajina },
        )}
      </p>
    );
  }
  const sedi = sedisNavrhom(navrh, form);
  if (!sedi) {
    return (
      <div
        role="alert"
        className="fk-oznam fk-oznam-pozor mb-4 flex flex-wrap items-start gap-3 rounded-lg p-3 text-sm"
      >
        <span className="min-w-0 flex-1">
          {navrh.druh === "eu_b2b"
            ? cz
              ? t(
                  "Odberateľ má IČ DPH iného štátu EÚ ({ic}), faktúra však nie je nastavená ako dodanie do EÚ. Firme z EÚ sa DPH zvyčajne neúčtuje — tovar je oslobodený podľa § 64, pri službe daň prizná odberateľ.",
                  { ic: navrh.icDph },
                )
              : t(
                  "Odberateľ má IČ DPH iného štátu EÚ ({ic}), faktúra však nie je nastavená ako dodanie do EÚ. Firme z EÚ sa DPH zvyčajne neúčtuje — tovar je oslobodený podľa § 43, pri službe daň prizná odberateľ.",
                  { ic: navrh.icDph },
                )
            : t(
                "Odberateľ je mimo EÚ ({krajina}), faktúra však nie je nastavená ako vývoz ani služba mimo EÚ. DPH sa mu zvyčajne neúčtuje.",
                { krajina: navrh.krajina },
              )}
        </span>
        <button
          type="button"
          onClick={onNastav}
          className="rounded-md bg-warning px-2 py-1 text-xs font-medium text-warning-foreground hover:opacity-90"
        >
          {navrh.druh === "eu_b2b" ? t("Nastaviť dodanie do EÚ") : t("Nastaviť plnenie mimo EÚ")}
        </button>
      </div>
    );
  }
  const sluzba = form.eu_plnenie === "sluzba";
  return (
    <div role="note" className="mb-4 rounded-lg border border-primary/30 bg-primary/5 p-3 text-sm">
      <p>
        {navrh.druh === "eu_b2b"
          ? sluzba
            ? cz
              ? t(
                  "Odberateľ má IČ DPH iného štátu EÚ ({ic}) — faktúra je bez DPH: služba s miestom plnenia u odberateľa (§ 9 ods. 1), daň prizná odberateľ (prenesenie daňovej povinnosti). Veta o tom sa vytlačí na faktúru.",
                  { ic: navrh.icDph },
                )
              : t(
                  "Odberateľ má IČ DPH iného štátu EÚ ({ic}) — faktúra je bez DPH: služba s miestom dodania u odberateľa (§ 15 ods. 1), daň prizná odberateľ (prenesenie daňovej povinnosti). Veta o tom sa vytlačí na faktúru.",
                  { ic: navrh.icDph },
                )
            : form.eu_plnenie === "trojstranny"
              ? t("Odberateľ má IČ DPH iného štátu EÚ ({ic}) — faktúra je bez DPH ako trojstranný obchod.", {
                  ic: navrh.icDph,
                })
              : cz
                ? t(
                    "Odberateľ má IČ DPH iného štátu EÚ ({ic}) — faktúra je bez DPH: dodanie tovaru do iného členského štátu oslobodené podľa § 64. Veta o tom sa vytlačí na faktúru.",
                    { ic: navrh.icDph },
                  )
                : t(
                    "Odberateľ má IČ DPH iného štátu EÚ ({ic}) — faktúra je bez DPH: dodanie tovaru do iného členského štátu oslobodené podľa § 43. Veta o tom sa vytlačí na faktúru.",
                    { ic: navrh.icDph },
                  )
          : sluzba
            ? cz
              ? t(
                  "Odberateľ je mimo EÚ ({krajina}) — faktúra je bez DPH: služba s miestom plnenia mimo EÚ (§ 9 ods. 1). Veta o tom sa vytlačí na faktúru.",
                  { krajina: navrh.krajina },
                )
              : t(
                  "Odberateľ je mimo EÚ ({krajina}) — faktúra je bez DPH: služba s miestom dodania mimo EÚ (§ 15 ods. 1). Veta o tom sa vytlačí na faktúru.",
                  { krajina: navrh.krajina },
                )
            : cz
              ? t(
                  "Odberateľ je mimo EÚ ({krajina}) — faktúra je bez DPH: vývoz tovaru oslobodený podľa § 66. Doklad o vývoze (colné vyhlásenie) si odložte.",
                  { krajina: navrh.krajina },
                )
              : t(
                  "Odberateľ je mimo EÚ ({krajina}) — faktúra je bez DPH: vývoz tovaru oslobodený podľa § 47. Doklad o vývoze (colné vyhlásenie) si odložte.",
                  { krajina: navrh.krajina },
                )}
      </p>
      {!navrh.isteZPoloziek && sluzba && (
        <p className="mt-1 text-xs text-muted-foreground">
          {t("Z položiek nevieme, či ide o tovar — navrhli sme službu. Ak dodávate tovar, zmeňte druh plnenia nižšie.")}
        </p>
      )}
    </div>
  );
}
