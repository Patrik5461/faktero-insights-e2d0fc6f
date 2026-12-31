import { PoznamkaPolozky } from "@/components/faktero/PoznamkaPolozky";
import { KontaktNaFaktureSekcia, useKontaktNaFakture } from "@/components/faktero/KontaktNaFakture";
import { normalizuj } from "@/lib/faktero/hladanie-text";
import { ConstantSymbolCombobox } from "@/components/faktero/ConstantSymbolCombobox";
import { VyberUctu } from "@/components/faktero/banka/VyberUctu";
import {
  datumPrehladu,
  jePosunSLehotou,
  ponukaPosunuSplatnosti,
  ponukaVs,
  predlzeniePoPosune,
  prehladZmien,
  splatnostPoZmeneVystavenia,
  textPotvrdenia,
  vsNaUlozenieOpravy,
} from "@/lib/faktero/oprava-faktury";
import { potvrd } from "@/lib/potvrdenie";
import { vsNaUlozenie } from "@/lib/faktero/variabilny-symbol";
import { domacaMena } from "@/lib/faktero/kurzy";
import { MriezkaDokladu, PoleDokladu, SplatnostPole, VSTUP_DOKLADU, bunka } from "@/components/faktero/PoleDokladu";
import { POPIS_DATUM_DPH, DatumDphOtaznik, DatumDphRozdiel } from "@/components/faktero/DatumDphInfo";
import { normalizujDatumDph, predvolenyDatumDph } from "@/lib/faktero/datum-dph";
import { preloz } from "@/lib/i18n/jazyk";
import { useT } from "@/lib/i18n/useT";
import { ColneUdajePolozky } from "@/components/faktero/ColneUdajePolozky";
import { colneUdajeNaZapis } from "@/lib/faktero/colny-kod";
import { riadkyNaZapis, sumaFormulara, znamienkoFormulara } from "@/lib/faktero/dobropis-zobrazenie";
import { KROK_CENY, MENY, cenaZoSumySDph, formatujMenu } from "@/lib/faktero/mena";
import { vsetkyRiadky } from "@/lib/faktero/strankovanie";
import { sumyFormulara } from "@/lib/faktero/faktura-formular-sumy";
import { skontrolujDatumy } from "@/lib/faktero/faktura-nalezitosti";
import { useServerFn } from "@tanstack/react-start";
import { prepocitajClenenieFn } from "@/lib/faktero/clenenie-vystavenej.functions";
import { prepocitajFakturuFn } from "@/lib/faktero/kurzy.functions";
import { druhPodlaTypuFaktury, sablonaZCisla, ukazkaCisla } from "@/lib/faktero/ciselne-rady";
import { pokracujVRaduFn } from "@/lib/faktero/ciselne-rady.functions";
import { percentoZlavy, zakladRiadku, type TypZlavy } from "@/lib/faktero/zlavy";
import { technickaChyba } from "@/lib/faktero/chyba-pre-ludi";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { PAYMENT_METHODS } from "@/lib/faktero/payment-method";
import { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader, PageBody } from "@/components/faktero/AppShell";
import { Trash2, Plus, Loader2, Save, Send, FileDown, Mail, Truck, Search } from "lucide-react";
import { UctovneNastaveniaFaktury } from "@/components/faktero/UctovneNastaveniaFaktury";
import {
  useOpravaOdovzdaneho,
  useProgramOdovzdaniaFaktury,
} from "@/components/faktero/OdovzdanieDokladu";
import { useCiselnikyDokladov } from "@/hooks/useCiselnikyDokladov";
import { JAZYKY_DOKLADU, jazykDokladu, predvolenyJazykFirmy } from "@/lib/faktero/faktura-jazyk";
import { toast } from "sonner";
import { DEFAULT_VAT_RATE } from "@/lib/faktero/vat-rates";
import { JobPicker } from "@/components/faktero/JobPicker";
import { CustomerSearch } from "@/components/faktero/OdberatelPicker";
import { PreddefinovanaPoznamka } from "@/components/faktero/PreddefinovanaPoznamka";
import { vlozDoPoznamky } from "@/lib/faktero/preddefinovane-poznamky";
import {
  odberatelNaZapis,
  odberatelZAdresara,
  odberatelZFaktury,
  upozorneniaZmeny,
  upozorneniaZmenySKodom,
  zmenilSaOdberatel,
  type OdberatelFaktury,
} from "@/lib/faktero/odberatel-faktury";

import { useRezimDph } from "@/lib/faktero/krajina-firmy";
import { VyberDruhuPdp } from "@/components/faktero/VyberDruhuPdp";
import {
  rezimKuDnu,
  riadkySDphNeplatitela,
  sadzbaNovehoRiadku,
  sadzbyDoVyberu,
} from "@/lib/faktero/dph-rezim";
export const Route = createFileRoute("/_authenticated/faktury/$id/upravit")({
  head: ({ match }) => ({ meta: [{ title: preloz(match.context.jazyk, "Upraviť faktúru — Faktero") }] }),
  /* `kopia_z` = číslo faktúry, z ktorej vznikol tento koncept klonovaním (len na zobrazenie). */
  validateSearch: (s: Record<string, unknown>) =>
    typeof s.kopia_z === "string" && s.kopia_z ? { kopia_z: s.kopia_z.slice(0, 40) } : {},
  component: EditInvoice,
});

type Item = {
  id?: string;
  name: string;
  description?: string | null;
  quantity: number;
  unit: string;
  unit_price: number;
  vat_rate: number;
  /** Zľava riadku v %; jednotková cena ostáva pôvodná. */
  discount_percent?: number;
  stock_item_id?: string | null;
  product_id?: string | null;
  /** Položka prijatej objednávky — úprava faktúry väzbu nesmie zahodiť. */
  sales_order_item_id?: string | null;
  /** Prenesenie daňovej povinnosti len na túto položku. */
  prenesenie?: boolean;
  /** Colný kód (KN), krajina pôvodu a hmotnosť. */
  colny_kod?: string | null;
  krajina_povodu?: string | null;
  hmotnost_kg?: string | number | null;
  _original_quantity?: number;
  _original_stock_item_id?: string | null;
  _original_name?: string;
  _locked?: boolean;
  /**
   * Zaúčtovanie položky (predkontácia, členenie DPH, KV, stredisko, činnosť) —
   * vo formulári sa nemení, ale pri uložení sa položky zapisujú nanovo, tak ho
   * treba preniesť (predtým sa úpravou faktúry stratilo).
   */
  _kody?: Record<string, string | null>;
};

/** Zaúčtovacie stĺpce položky, ktoré má riadok z DB (stredisko a činnosť až po migrácii). */
const KODY_POLOZKY = [
  "pohoda_predkontacia",
  "pohoda_clenenie_dph",
  "kv_clenenie",
  "stredisko",
  "cinnost",
] as const;
function kodyPolozky(r: Record<string, any>): Record<string, string | null> | undefined {
  const o: Record<string, string | null> = {};
  for (const k of KODY_POLOZKY) if (k in r && r[k]) o[k] = r[k];
  return Object.keys(o).length ? o : undefined;
}

const EMPTY: Item = {
  name: "",
  quantity: 1,
  unit: "ks",
  unit_price: 0,
  vat_rate: DEFAULT_VAT_RATE,
  discount_percent: 0,
};

function EditInvoice() {
  const kopiaZ = (Route.useSearch() as { kopia_z?: string }).kopia_z ?? null;
  const { t } = useT();
  const { id } = Route.useParams();
  const navigate = useNavigate();
  /* Sadzby DPH vyplývajú z krajiny registrácie firmy, nenastavujú sa ručne. */
  const rezimFirmyDph = useRezimDph();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  /* Zaškrtnuté = ďalšie doklady majú pokračovať v tvare ručne zadaného čísla. */
  const [pokracovatVRade, setPokracovatVRade] = useState(false);
  /* Pri zmene čísla zmeniť aj vyplnený VS — len na výslovnú voľbu (Patrik 31. 12. 2026). */
  const [zmenitVs, setZmenitVs] = useState(false);
  /* Uloženie práve beží (aj počas otvoreného prehľadu zmien) — druhý klik nič nespustí. */
  const ukladamRef = useRef(false);
  const [inv, setInv] = useState<any>(null);
  /* „Vystavil“, telefón a e-mail v pätičke — mení len správca firmy. */
  const kontaktNaFakture = useKontaktNaFakture(inv?.company_id ?? null, id);
  const [items, setItems] = useState<Item[]>([]);
  /* Písmeno § 69 ods. 12 (CZ § 92b–92f) — doklad podľa neho vytlačí celé ustanovenie. */
  const [pdpDruh, setPdpDruh] = useState("");
  const [originalLocked, setOriginalLocked] = useState<
    Array<{ id: string; stock_item_id: string; quantity: number; name: string }>
  >([]);
  /*
    Koncept (napr. kópia faktúry) sa dal doteraz len uložiť znova ako koncept —
    vystaviť sa nedal nikde, a tak ľudia kópie mazali a písali faktúru nanovo.
  */
  const vystavitRef = useRef(false);
  /* Po uložení stiahnuť PDF alebo otvoriť odoslanie e-mailom (v detaile faktúry). */
  const poUlozeniRef = useRef<"" | "pdf" | "email">("");
  /* Pečiatka firmy — prepínač na faktúre má zmysel len keď je nahratá. */
  const [firma, setFirma] = useState<{ stamp_url: string | null; invoice_show_stamp: boolean | null; country: string | null } | null>(null);
  /* Odberateľ: kópia na faktúre, pôvodná na porovnanie a adresár na výber iného. */
  const [odberatel, setOdberatel] = useState<OdberatelFaktury | null>(null);
  const [povodnyOdberatel, setPovodnyOdberatel] = useState<OdberatelFaktury | null>(null);
  const [customers, setCustomers] = useState<any[]>([]);
  const [efakturaOdoslana, setEfakturaOdoslana] = useState(false);
  /*
    Katalóg produktov a ich skladové karty — pri úprave chýbalo tlačidlo
    „Z katalógu“, takže pridať položku z cenníka sa dalo len pri vystavení.
  */
  const [products, setProducts] = useState<any[]>([]);
  const [skladPodlaProduktu, setSkladPodlaProduktu] = useState<Record<string, string>>({});
  const [form, setForm] = useState({
    /* Číslo dokladu sa dá opraviť — preklep v rade sa inak nedal napraviť inak než zmazaním. */
    invoice_number: "",
    issue_date: "",
    delivery_date: "",
    due_date: "",
    variable_symbol: "",
    constant_symbol: "",
    specific_symbol: "",
    order_number: "",
    payment_account_id: "" as string,
    currency: "EUR",
    payment_method: "bank_transfer",
    job_id: "",
    notes: "",
    intro_note: "",
    /* Zľava na celý doklad — percento alebo pevná suma bez DPH. */
    discount_type: "" as "" | TypZlavy,
    discount_value: 0,
    /* Jazyk PDF dokladu. */
    language: "sk",
    dodaci_list: false,
    /* null = pečiatka podľa nastavenia firmy. */
    zobrazit_peciatku: null as boolean | null,
    /* Účtovné nastavenia — prázdne = predvolené. */
    predkontacia: "",
    clenenie: "",
    kv: "",
  });
  /*
    Postavenie k DPH k dňu dodania (DUZP, inak vystavenia) — pri spätnej
    registrácii (`vat_payer_od`) je faktúra s DUZP pred týmto dňom faktúrou
    neplatiteľa: ponúkne sa len 0 % a odoslanie zastaví riadky s DPH.
  */
  const rezim = useMemo(
    () => rezimKuDnu(rezimFirmyDph, form.delivery_date || form.issue_date),
    [rezimFirmyDph, form.delivery_date, form.issue_date],
  );
  /*
    Dátum daňovej povinnosti: `null` = nasleduje predvolený deň (DUZP, pri
    opravnej faktúre dátum vystavenia), kým ho používateľ nezmení.
  */
  const [datumDphRucne, setDatumDphRucne] = useState<string | null>(null);
  /* Zálohová faktúra nie je daňový doklad — pole sa neukazuje. */
  const bezDatumuDph = inv?.type === "proforma";
  const predvolenyDph = bezDatumuDph
    ? null
    : predvolenyDatumDph(
        {
          type: inv?.type ?? null,
          issue_date: form.issue_date || null,
          delivery_date: form.delivery_date || null,
          opravuje_fakturu_id: inv?.opravuje_fakturu_id ?? null,
          // Vystavená faktúra má deň úhrady v `paid_at` (`payment_date` je len na prijatých).
          payment_date: inv?.paid_at ?? null,
        },
        "vystavena",
      );
  const datumDph = bezDatumuDph ? "" : (datumDphRucne ?? predvolenyDph ?? "");
  /* Vystavená faktúra: ponuka posunu splatnosti a kontrola „vystavená po splatnosti“. */
  const posunSplatnosti = ponukaPosunuSplatnosti({
    stav: inv?.status,
    povodnyVystavenia: inv?.issue_date,
    povodnaSplatnost: inv?.due_date,
    vystavenia: form.issue_date,
    splatnost: form.due_date,
  });
  const vsPonuka = ponukaVs({
    vs: form.variable_symbol,
    povodneCislo: inv?.invoice_number,
    noveCislo: form.invoice_number,
  });
  /* Ponuka zmeny VS zmizla alebo sa zmenila (iné číslo, ručne prepísaný VS) — voľba sa zruší. */
  useEffect(() => {
    setZmenitVs(false);
  }, [vsPonuka.zmenaNa]);

  useEffect(() => {
    (async () => {
      const [{ data: i }, { data: its }] = await Promise.all([
        supabase.from("invoices").select("*").eq("id", id).single(),
        supabase.from("invoice_items").select("*").eq("invoice_id", id).order("position"),
      ]);
      if (!i) {
        toast.error(t("Faktúra nenájdená"));
        navigate({ to: "/faktury" });
        return;
      }
      // Opraviť sa dá aj uhradená faktúra — preklep v adrese sa nájde často až
      // po zaplatení. Stornovaná ostáva zamknutá, tá sa už len archivuje.
      if (i.status === "cancelled") {
        toast.error(t("Stornovanú faktúru už upraviť nemožno."));
        navigate({ to: "/faktury/$id", params: { id } });
        return;
      }
      setInv(i);
      kontaktNaFakture.nastavUlozene(i as any);
      {
        // Uložený dátum, ktorý sa líši od predvoleného, ostáva pevný; inak pole nasleduje DUZP.
        const ulozeny = normalizujDatumDph((i as any).datum_dph);
        const predvoleny = predvolenyDatumDph({ ...(i as any), datum_dph: null }, "vystavena");
        setDatumDphRucne(ulozeny && ulozeny !== predvoleny ? ulozeny : null);
      }
      setPdpDruh(String((i as any).pdp_druh ?? ""));
      const o = odberatelZFaktury(i);
      setOdberatel(o);
      setPovodnyOdberatel(o);
      const [{ data: odb }, { data: ef }, { data: fi }] = await Promise.all([
        supabase
          .from("customers")
          .select("*")
          .eq("company_id", i.company_id)
          .eq("odberatel", true)
          .is("deleted_at", null)
          .order("name"),
        supabase.from("efaktura_documents").select("id").eq("invoice_id", id).limit(1),
        supabase
          .from("companies")
          .select("stamp_url, invoice_show_stamp, country")
          .eq("id", i.company_id)
          .maybeSingle(),
      ]);
      // Katalóg ako pri vystavení — celý po stránkach, v pozadí (formulár nečaká).
      vsetkyRiadky((od, po) =>
        supabase
          .from("products")
          .select("id, name, unit, unit_price, vat_rate, description, colny_kod, krajina_povodu, hmotnost_kg")
          .eq("company_id", i.company_id)
          .is("deleted_at", null)
          .eq("active", true)
          .order("name")
          .order("id")
          .range(od, po),
      )
        .then((data) => setProducts(data))
        .catch(() => setProducts([]));
      supabase
        .from("stock_items")
        .select("id, product_id")
        .eq("company_id", i.company_id)
        .then(({ data }) => {
          const m: Record<string, string> = {};
          (data ?? []).forEach((s: any) => {
            if (s.product_id) m[s.product_id] = s.id;
          });
          setSkladPodlaProduktu(m);
        });
      setFirma((fi as any) ?? null);
      setCustomers(odb ?? []);
      setEfakturaOdoslana((ef ?? []).length > 0);
      setForm({
        invoice_number: i.invoice_number ?? "",
        issue_date: i.issue_date ?? "",
        delivery_date: i.delivery_date ?? "",
        due_date: i.due_date ?? "",
        variable_symbol: i.variable_symbol ?? "",
        constant_symbol: i.constant_symbol ?? "",
        specific_symbol: i.specific_symbol ?? "",
        order_number: i.order_number ?? "",
        payment_account_id: i.payment_account_id ?? "",
        currency: i.currency ?? "EUR",
        payment_method: i.payment_method ?? "bank_transfer",
        job_id: i.job_id ?? "",
        notes: i.notes ?? "",
        intro_note: i.intro_note ?? "",
        discount_type: (i.discount_type as TypZlavy | null) ?? "",
        discount_value: Number(i.discount_value ?? 0),
        language: jazykDokladu(i.language || predvolenyJazykFirmy((fi as any)?.country)),
        dodaci_list: Boolean((i as any).dodaci_list),
        zobrazit_peciatku: typeof (i as any).zobrazit_peciatku === "boolean" ? (i as any).zobrazit_peciatku : null,
        predkontacia: i.pohoda_predkontacia ?? "",
        clenenie: i.pohoda_clenenie_dph ?? "",
        kv: i.kv_clenenie ?? "",
      });
      // Dobropis sa vo formulári ukazuje kladne, pri uložení sa otočí späť.
      const znNacitania = znamienkoFormulara(i.type, i);
      setItems(
        (its ?? []).map((r: any) => ({
          id: r.id,
          name: r.name,
          description: r.description,
          quantity: znNacitania * Number(r.quantity) || 0,
          unit: r.unit ?? "ks",
          unit_price: Number(r.unit_price),
          vat_rate: Number(r.vat_rate),
          discount_percent: Number(r.discount_percent ?? 0),
          stock_item_id: r.stock_item_id ?? null,
          product_id: r.product_id ?? null,
          sales_order_item_id: r.sales_order_item_id ?? null,
          prenesenie: Boolean(r.prenesenie),
          colny_kod: r.colny_kod ?? null,
          krajina_povodu: r.krajina_povodu ?? null,
          hmotnost_kg: r.hmotnost_kg ?? null,
          _original_quantity: Number(r.quantity),
          _original_stock_item_id: r.stock_item_id ?? null,
          _original_name: r.name,
          _kody: kodyPolozky(r),
          _locked: !!r.stock_item_id && (i.status as string) === "sent",
        })),
      );
      if ((i.status as string) === "sent") {
        setOriginalLocked(
          (its ?? [])
            .filter((r: any) => r.stock_item_id)
            .map((r: any) => ({
              id: r.id,
              stock_item_id: r.stock_item_id,
              quantity: Number(r.quantity),
              name: r.name,
            })),
        );
      }
      setLoading(false);
    })();
  }, [id]);

  /* Prázdny riadok (bez názvu aj bez sumy) do dokladu nepatrí — položky povinné nie sú. */
  const riadkyDokladu = useMemo(
    () => items.filter((it) => it.name.trim() !== "" || Number(it.unit_price) !== 0),
    [items],
  );
  /*
    Dobropis: riadky vo formulári sú kladné, súčty a zápis idú z riadkov so
    znamienkom databázy — uložené hodnoty sú tak rovnaké ako predtým.
  */
  const znForm = znamienkoFormulara(inv?.type, inv);
  const riadkyZapis = useMemo(() => riadkyNaZapis(riadkyDokladu, znForm), [riadkyDokladu, znForm]);
  /*
    Súčty rovnako ako pri vystavení (`sumyFormulara`): spôsob zaokrúhlenia
    faktúry (po položkách, za doklad, hotovosť na 0,05 € / celé Kč), prenesenie
    na celej faktúre a odpočítané zálohy. Predtým mala úprava vlastný výpočet
    bez zaokrúhlenia, takže uložila iný `total`, než aký mala faktúra pri vystavení.
  */
  const totals = useMemo(
    () =>
      sumyFormulara(riadkyZapis, {
        rounding_mode: (inv?.rounding_mode as "per_item" | "per_document" | "retail") || "per_document",
        reverse_charge: Boolean(inv?.reverse_charge),
        discount_type: form.discount_type,
        discount_value: Number(form.discount_value),
        mena: form.currency,
        zalohy: Number(inv?.advance_amount) ? [Number(inv.advance_amount)] : [],
      }),
    [
      riadkyZapis,
      form.discount_type,
      form.discount_value,
      form.currency,
      inv?.reverse_charge,
      inv?.rounding_mode,
      inv?.advance_amount,
    ],
  );
  /* Prenesenie na celej faktúre (reverse_charge) alebo na riadku — daň sa nevyčísľuje. */
  const bezDane = (it: Pick<Item, "prenesenie">) => Boolean(inv?.reverse_charge || it.prenesenie);
  /** Súčty, ako ich vidí človek — dobropis bez mínusu. */
  const zobrazene = {
    medzisucet: sumaFormulara(totals.medzisucet, znForm),
    subtotal: sumaFormulara(totals.subtotal, znForm),
    vat_total: sumaFormulara(totals.vat_total, znForm),
    total: sumaFormulara(totals.total, znForm),
    payable: sumaFormulara(totals.payable, znForm),
  };

  /** Suma s DPH napísaná do stĺpca Spolu dopočíta jednotkovú cenu bez dane. */
  function nastavSpolu(idx: number, spolu: number) {
    const it = items[idx];
    if (!it || it._locked) return;
    const zlava = percentoZlavy(it.discount_percent);
    // Pri prenesení na celej faktúre je „Spolu“ bez dane — inak by sa z 100 stalo 81,30.
    const cena = cenaZoSumySDph(spolu, it.quantity, bezDane(it) ? 0 : it.vat_rate);
    setItem(idx, {
      unit_price: zlava >= 100 ? cena : Number((cena / (1 - zlava / 100)).toFixed(5)),
    });
  }

  function setItem(idx: number, patch: Partial<Item>) {
    setItems((arr) => arr.map((it, i) => (i === idx ? { ...it, ...patch } : it)));
  }

  const pokracujVRade = useServerFn(pokracujVRaduFn);
  const prepocitajClenenie = useServerFn(prepocitajClenenieFn);
  const prepocitajKurz = useServerFn(prepocitajFakturuFn);
  /*
    Odovzdaná faktúra (P 18. 11., UDpdp): účtovné kódy sa uložia hneď opravou
    zaúčtovania — faktúra ostane v Pohode a uloženie formulára ich už neposiela
    (spúšťač zámku by ho odmietol). Zamknutá či v uzavretom období nie.
  */
  const programOdovzdania = useProgramOdovzdaniaFaktury(inv?.id, Boolean(inv?.exported_at));
  const { zamknuteDo } = useCiselnikyDokladov(inv?.company_id, null, false);
  const zamknuteObdobie = Boolean(
    zamknuteDo && inv?.issue_date && String(inv.issue_date) <= zamknuteDo,
  );
  const opravaKodov = useOpravaOdovzdaneho({
    row: inv,
    druh: "faktura",
    program: programOdovzdania,
    zamknuteObdobie,
    onZmena: () => {},
  });
  const odovzdana = Boolean(inv?.exported_at);
  function zmenKodyFaktury(k: { predkontacia: string; clenenie: string; kv: string }) {
    if (!odovzdana) return setForm((f) => ({ ...f, ...k }));
    if (!opravaKodov.moze) return;
    const stare = { predkontacia: form.predkontacia, clenenie: form.clenenie, kv: form.kv };
    setForm((f) => ({ ...f, ...k }));
    void opravaKodov.uloz(stare, k).then((ok) => {
      if (!ok) return setForm((f) => ({ ...f, ...stare }));
      // Uložené — formulár ich pri uložení už nemení.
      setInv((i: any) =>
        i
          ? {
              ...i,
              pohoda_predkontacia: k.predkontacia.trim() || null,
              pohoda_clenenie_dph: k.clenenie.trim() || null,
              kv_clenenie: k.kv || null,
            }
          : i,
      );
    });
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (saving || ukladamRef.current) return;
    if (!form.invoice_number.trim()) return toast.error(t("Číslo faktúry nesmie byť prázdne."));
    /* Povinný je text nad položkami, samotné položky nie. */
    if (!form.intro_note.trim()) {
      return toast.error(t("Vyplňte text nad položkami — hovorí, čo sa fakturuje."));
    }
    if (!odberatel?.customer_name.trim()) return toast.error(t("Odberateľ musí mať názov."));
    const bezNazvu = riadkyDokladu.find((it) => !it.name.trim());
    if (bezNazvu) return toast.error(t("Položka so sumou musí mať názov."));
    if (znForm === -1 && totals.total > 0)
      return toast.error(t("Dobropis cenu znižuje — sumy zadajte kladne, mínus doplní Faktero samo."));
    // Neplatiteľ DPH nevyčísľuje — databáza by riadok s 23 % aj tak odmietla.
    const sDphNeplatitela = riadkySDphNeplatitela(rezim, riadkyDokladu, Boolean(inv?.reverse_charge));
    if (sDphNeplatitela.length)
      return toast.error(
        t("Firma nie je platiteľ DPH — položka „{nazov}“ nesmie mať DPH. Nastavte sadzbu 0 %.", {
          nazov: sDphNeplatitela[0].name,
        }),
      );
    /*
      Dátum dodania: koncept pri vystavení dostane dátum vystavenia, vystavená
      faktúra platiteľa ho mať musí (určuje obdobie DPH) — rovnaká kontrola
      ako pri vystavení novej faktúry.
    */
    const vystavujeSa = inv?.status === "draft" && vystavitRef.current;
    const datumDodania = form.delivery_date || (vystavujeSa ? form.issue_date : "");
    if (inv?.status !== "draft" || vystavujeSa) {
      const datumy = skontrolujDatumy({
        platitel: rezim.platitel,
        datumDodania,
        datumVystavenia: form.issue_date,
        krajina: rezim.krajina,
      });
      if (datumy.chyba) return toast.error(t(datumy.chyba));
      if (datumy.upozornenie) toast.warning(t(datumy.kluc ?? datumy.upozornenie, datumy.parametre));
    }
    /*
      Vystavená faktúra: splatnosť sa so zmenou dátumu vystavenia neposúva
      sama. Dátum vystavenia po splatnosti sa neuloží — ponúkne sa posun.
    */
    if (posunSplatnosti.poSplatnosti) {
      const nova = posunSplatnosti.ponuka?.nova;
      const upravSplatnost = () => document.getElementById("splatnost-dokladu")?.focus();
      return toast.error(
        t("Dátum vystavenia {vystavenia} je po splatnosti {splatnost}. Posuňte splatnosť alebo ju zmeňte ručne.", {
          vystavenia: datumPrehladu(form.issue_date),
          splatnost: datumPrehladu(form.due_date),
        }),
        nova
          ? {
              action: {
                label: t("Posunúť na {datum}", { datum: datumPrehladu(nova) }),
                onClick: () => setForm((f) => ({ ...f, due_date: nova })),
              },
            }
          : { action: { label: t("Upraviť splatnosť"), onClick: upravSplatnost } },
      );
    }
    // Lock: stock-linked lines cannot be removed or modified after sent/paid
    if ((inv?.status as string) === "sent") {
      const violation = originalLocked.some((orig) => {
        const cur = items.find((it) => it.id === orig.id);
        if (!cur) return true; // removed
        return (
          znForm * Number(cur.quantity) !== orig.quantity ||
          (cur.stock_item_id ?? null) !== orig.stock_item_id ||
          cur.name !== orig.name
        );
      });
      if (violation) {
        toast.error(t("Položky ovplyvňujúce sklad nie je možné meniť po odoslaní faktúry."));
        return;
      }
    }
    /* Posun splatnosti o rovnakú lehotu ako dátum vystavenia nie je predĺženie. */
    const posunSLehotou = jePosunSLehotou({
      stav: inv?.status,
      povodnyVystavenia: inv?.issue_date,
      povodnaSplatnost: inv?.due_date,
      vystavenia: form.issue_date,
      splatnost: form.due_date,
    });
    const vsNaZapis = vsNaUlozenieOpravy({
      vs: form.variable_symbol,
      povodneCislo: inv?.invoice_number,
      noveCislo: form.invoice_number,
      zmenitVs,
    });
    /*
      Prehľad zmien pred uložením vystavenej faktúry — čo sa mení a čo sa
      prepočíta (kurz, PDF, členenie). Bez zmeny sledovaných polí bez okna.
    */
    ukladamRef.current = true;
    setSaving(true);
    /*
      Prehľad zmien: pri zrušení aj pri výnimke sa zámok uloženia uvoľní,
      inak by ostali tlačidlá vypnuté.
    */
    let pokracovat = false;
    try {
      if (inv?.status !== "draft") {
        // Rovnaký tvar ako predvolený dátum formulára (úhrada vystavenej je v paid_at).
        const predvolenyPovodny = predvolenyDatumDph(
          {
            type: inv?.type ?? null,
            issue_date: inv?.issue_date ?? null,
            delivery_date: inv?.delivery_date ?? null,
            opravuje_fakturu_id: inv?.opravuje_fakturu_id ?? null,
            payment_date: inv?.paid_at ?? null,
          },
          "vystavena",
        );
        const zaokr = (n: unknown) => Number(Number(n ?? 0).toFixed(2));
        const prehlad = prehladZmien({
          povodne: {
            cislo: inv?.invoice_number ?? "",
            vystavenia: inv?.issue_date ?? "",
            dodania: inv?.delivery_date ?? "",
            datumDph: bezDatumuDph ? "" : (normalizujDatumDph(inv?.datum_dph) || predvolenyPovodny || ""),
            splatnost: inv?.due_date ?? "",
            // Prázdny uložený VS = ten z čísla (tak ho uloží aj formulár) — nie je to zmena.
            vs: vsNaUlozenie(inv?.variable_symbol, inv?.invoice_number) ?? "",
            mena: inv?.currency ?? "",
            odberatel: povodnyOdberatel?.customer_name ?? inv?.customer_name ?? "",
            odberatelIco: povodnyOdberatel?.customer_ico ?? inv?.customer_ico ?? "",
            zaklad: sumaFormulara(zaokr(inv?.subtotal), znForm),
            dph: sumaFormulara(zaokr(inv?.vat_total), znForm),
            spolu: sumaFormulara(zaokr(inv?.total), znForm),
          },
          nove: {
            cislo: form.invoice_number.trim(),
            vystavenia: form.issue_date,
            dodania: datumDodania,
            datumDph,
            splatnost: form.due_date,
            vs: vsNaZapis ?? "",
            mena: form.currency,
            odberatel: odberatel?.customer_name ?? "",
            odberatelIco: odberatel?.customer_ico ?? "",
            zaklad: sumaFormulara(zaokr(totals.subtotal), znForm),
            dph: sumaFormulara(zaokr(totals.vat_total), znForm),
            spolu: sumaFormulara(zaokr(totals.total), znForm),
          },
          odberatelZmeneny: Boolean(odberatel && povodnyOdberatel && zmenilSaOdberatel(povodnyOdberatel, odberatel)),
          posunSLehotou,
          domacaMena: domacaMena(rezim.krajina || firma?.country),
          // Kurz k novému dňu prepočíta databáza len pri kurze ECB/ČNB, nie pri nemeckej firme.
          kurzAutomaticky:
            String(rezim.krajina ?? "").toUpperCase() !== "DE" &&
            ["", "ecb", "cnb"].includes(String(inv?.exchange_rate_source ?? "")),
          upozorneniaOdberatela:
            odberatel && povodnyOdberatel
              ? upozorneniaZmenySKodom({
                  povodny: povodnyOdberatel,
                  novy: odberatel,
                  stav: String(inv?.status ?? ""),
                  reverseCharge: Boolean(inv?.reverse_charge),
                  efakturaOdoslana,
                })
              : [],
          efakturaOdoslana,
        });
        if (
          prehlad.zmeny.length &&
          !(await potvrd(textPotvrdenia(prehlad, inv?.invoice_number ?? "", t), {
            potvrdit: t("Uložiť zmeny"),
            zrusit: t("Späť k úprave"),
            nebezpecne: false,
          }))
        ) {
          return;
        }
      }
      pokracovat = true;
    } catch (err: any) {
      toast.error(t(zrozumitelnaChyba(err?.message)));
    } finally {
      if (!pokracovat) {
        ukladamRef.current = false;
        setSaving(false);
      }
    }
    if (!pokracovat) return;
    try {
      const hlavicka = {
        // Meno a kontakt v pätičke — len od správcu; inak sa kľúče neposielajú.
        ...kontaktNaFakture.naUlozenie(),
        invoice_number: form.invoice_number.trim(),
        issue_date: form.issue_date,
        // Prázdne pole je v HTML formulári "", nie null. Postgres na to
        // odpovie „invalid input syntax for type date" a faktúra bez dátumu
        // dodania sa nedala uložiť vôbec.
        // Vystavený doklad bez dátumu dodania nesmie vzniknúť — doplní sa dátum vystavenia.
        delivery_date: datumDodania || null,
        /*
          Dátum daňovej povinnosti len pri zmene: faktúra bez neho (null =
          pravidlo DUZP) ho nedostane, kým ho používateľ sám nezadá — zámok
          obdobia by inak odmietol aj „zmenu“ na ten istý deň.
        */
        ...(() => {
          const ulozeny = normalizujDatumDph(inv?.datum_dph);
          if (bezDatumuDph) return ulozeny ? { datum_dph: null } : {};
          if (!ulozeny) return datumDphRucne ? { datum_dph: normalizujDatumDph(datumDphRucne) } : {};
          const novy = normalizujDatumDph(datumDph);
          return novy !== ulozeny ? { datum_dph: novy } : {};
        })(),
        due_date: form.due_date,
        // Prázdny VS sa doplní z čísla faktúry, rovnako ako pri vystavení; vyplnený
        // sa so zmenou čísla mení len na zaškrtnutú voľbu „Zmeniť aj VS“.
        variable_symbol: vsNaZapis,
        constant_symbol: form.constant_symbol.trim() || null,
        specific_symbol: form.specific_symbol.trim() || null,
        order_number: form.order_number.trim() || null,
        // Účet na úhradu — IBAN a SWIFT do faktúry doplní spúšťač invoices_platobny_ucet.
        ...(form.payment_method === "bank_transfer" && form.payment_account_id
          ? { payment_account_id: form.payment_account_id }
          : {}),
        currency: form.currency,
        payment_method: form.payment_method,
        job_id: form.job_id || null,
        notes: form.notes,
        intro_note: form.intro_note.trim() || null,
        discount_type: totals.zlava > 0 ? form.discount_type || "percent" : null,
        discount_value: totals.zlava > 0 ? Number(form.discount_value) : 0,
        discount_total: totals.zlava,
        language: form.language || null,
        dodaci_list: inv?.type === "regular" && form.dodaci_list,
        zobrazit_peciatku: form.zobrazit_peciatku,
        // Účtovné kódy len keď sa zmenili — odovzdanú faktúru inak nič nepreúčtuje.
        ...(form.predkontacia.trim() !== (inv?.pohoda_predkontacia ?? "")
          ? { pohoda_predkontacia: form.predkontacia.trim() || null }
          : {}),
        // Druh prenesenia len pri zmene (stĺpec z migrácie 20261106123919; RPC neznámy stĺpec preskočí).
        ...(pdpDruh !== String((inv as any)?.pdp_druh ?? "") ? { pdp_druh: pdpDruh || null } : {}),
        ...(form.clenenie.trim() !== (inv?.pohoda_clenenie_dph ?? "")
          ? { pohoda_clenenie_dph: form.clenenie.trim() || null }
          : {}),
        ...(form.kv !== (inv?.kv_clenenie ?? "") ? { kv_clenenie: form.kv || null } : {}),
        ...(odberatel ? odberatelNaZapis(odberatel) : {}),
        ...(inv?.status === "draft" && vystavitRef.current ? { status: "issued" } : {}),
        subtotal: Number(totals.subtotal.toFixed(2)),
        vat_total: Number(totals.vat_total.toFixed(2)),
        total: Number(totals.total.toFixed(2)),
        pdf_url: null,
        /*
          Príznak pre RPC: splatnosť sa posunula o rovnakú lehotu ako dátum
          vystavenia — spúšťač `zapamataj_povodnu_splatnost` to nezapíše ako
          predĺženie (migrácia 20261231120000). Nie je to stĺpec, do tabuľky nejde.
        */
        ...(posunSLehotou ? { _posun_splatnosti: true } : {}),
      };
      const rows = riadkyZapis.map((it, idx) => {
        const s = zakladRiadku(it.quantity, it.unit_price, it.discount_percent);
        // Ako pri vystavení (`riadokNaZapis`): prenesenie na celej faktúre aj na riadku = 0 %.
        const pdp = Boolean(inv?.reverse_charge || it.prenesenie);
        const v = pdp ? 0 : s * (Number(it.vat_rate) / 100);
        return {
          invoice_id: id,
          position: idx,
          name: it.name,
          description: it.description?.trim() || null,
          quantity: it.quantity,
          unit: it.unit,
          unit_price: it.unit_price,
          discount_percent: percentoZlavy(it.discount_percent),
          vat_rate: pdp ? 0 : it.vat_rate,
          prenesenie: Boolean(it.prenesenie),
          stock_item_id: it.stock_item_id ?? null,
          // Väzba na cenník sa pri úprave nesmie stratiť (predtým sa zahodila).
          product_id: it.product_id ?? null,
          // Väzba na položku objednávky — inak by sa vybavenie párovalo len podľa názvu.
          ...(it.sales_order_item_id ? { sales_order_item_id: it.sales_order_item_id } : {}),
          ...colneUdajeNaZapis(it),
          ...(it._kody ?? {}),
          subtotal: Number(s.toFixed(2)),
          vat_amount: Number(v.toFixed(2)),
          total: Number((s + v).toFixed(2)),
        };
      });
      /*
        Hlavička aj položky v jednej transakcii (RPC uloz_upravu_faktury): výpadok
        siete medzi zmazaním a vložením položiek nechal faktúru bez položiek
        a druhá karta s tou istou faktúrou potichu prepísala prvú. RPC odmietne
        uloženie, keď sa faktúra medzitým zmenila (updated_at).
      */
      const { error: rpcErr } = await (supabase as any).rpc("uloz_upravu_faktury", {
        p_id: id,
        p_hlavicka: hlavicka,
        p_polozky: rows,
        p_povodne_upravena: inv?.updated_at ?? null,
      });
      if (rpcErr && !/uloz_upravu_faktury|PGRST202/.test(`${rpcErr.code} ${rpcErr.message}`)) {
        throw rpcErr;
      }
      if (rpcErr) {
        // Databáza bez funkcie (pred migráciou) — pôvodné ukladanie po krokoch.
        const { _posun_splatnosti: _, ...hlavickaTabulky } = hlavicka as Record<string, unknown>;
        const { error: upErr } = await supabase
          .from("invoices")
          .update(hlavickaTabulky as any)
          .eq("id", id);
        if (upErr) throw upErr;
        const { error: delErr } = await supabase.from("invoice_items").delete().eq("invoice_id", id);
        if (delErr) throw delErr;
        if (rows.length) {
          const { error: insErr } = await supabase.from("invoice_items").insert(rows);
          if (insErr) throw insErr;
        }
      }

      /*
        Databáza bez príznaku (pred migráciou 20261231120000): spúšťač zapísal
        posun ako predĺženie splatnosti — vráti sa ako pri zmene dátumu pri
        odoslaní (`zmenDatumNaDnes`). S migráciou je `predlzene_at` nezmenené
        a nič sa nezapisuje.
      */
      if (posunSLehotou && inv) {
        const { data: po } = await supabase
          .from("invoices")
          .select("predlzene_at")
          .eq("id", id)
          .maybeSingle();
        if (po && ((po as any).predlzene_at ?? null) !== (inv.predlzene_at ?? null)) {
          const { error: chybaPredlzenia } = await supabase
            .from("invoices")
            .update(predlzeniePoPosune(inv, String(inv.issue_date).slice(0, 10), form.issue_date) as any)
            .eq("id", id);
          if (chybaPredlzenia)
            toast.warning(t("Splatnosť sa posunula, ale faktúra ostala označená ako predĺžená."));
        }
      }

      // Automatické členenie DPH, KV a predkontácia sa prepočítajú (ručné ostanú).
      if (inv?.company_id)
        await prepocitajClenenie({ data: { company_id: inv.company_id, ids: [id] } }).catch(() => {});

      /*
        Sumy v domácej mene (`*_eur`) podľa nových súčtov — kurz ostáva ten z
        vystavenia, kým sa nezmení dátum dodania alebo mena. Bez toho mala
        opravená faktúra v cudzej mene vo výkazoch DPH staré sumy.
      */
      try {
        // Deň kurzu a mena pred opravou — bez zmeny ostáva kurz z vystavenia.
        await prepocitajKurz({
          data: {
            invoice_id: id,
            povodny_den: String(inv?.delivery_date || inv?.issue_date || "").slice(0, 10) || null,
            povodna_mena: inv?.currency ?? null,
          },
        });
      } catch {
        toast.warning(t("Kurz sa nepodarilo načítať — prepočet dane doplňte pred podaním DPH."));
      }

      /*
        „Pokračovať v tomto rade" — až po uložení dokladu. Keby sa rad zmenil
        skôr a zápis faktúry potom padol, číslovanie by sa posunulo kvôli
        dokladu, ktorý nevznikol.
      */
      if (pokracovatVRade && form.invoice_number.trim() !== (inv?.invoice_number ?? "")) {
        try {
          const v = await pokracujVRade({
            data: {
              company_id: inv.company_id,
              kind: druhPodlaTypuFaktury(inv?.type),
              cislo: form.invoice_number.trim(),
              datum: form.issue_date,
              series_id: inv?.number_series_id ?? null,
            },
          });
          toast.success(t("Ďalšie doklady pokračujú v rade {format}.", { format: v.format }));
        } catch (e: any) {
          toast.warning(e?.message ?? t("Číselný rad sa nepodarilo zmeniť."));
        }
      }
      toast.success(
        inv?.status === "draft" && vystavitRef.current
          ? t("Faktúra {cislo} je vystavená.", { cislo: form.invoice_number.trim() })
          : t("Faktúra upravená. PDF treba pregenerovať."),
      );
      const po = poUlozeniRef.current;
      navigate({ to: "/faktury/$id", params: { id }, search: po ? { po } : {} });
    } catch (err: any) {
      toast.error(t(zrozumitelnaChyba(err?.message)));
    } finally {
      ukladamRef.current = false;
      setSaving(false);
    }
  }

  if (loading || !inv) return <PageBody>{t("Načítavam…")}</PageBody>;

  return (
    <>
      <PageHeader
        sirka="formular"
        title={t("Upraviť faktúru {cislo}", { cislo: inv.invoice_number })}
        description={t("Po uložení sa PDF pregeneruje pri ďalšom otvorení.")}
        action={
          <label className="inline-flex items-center gap-2 rounded-md border border-border bg-card px-2 py-1 text-sm">
            <span className="text-[13px] font-semibold text-foreground">{t("Jazyk faktúry")}</span>
            <select
              id="jazyk-dokladu"
              value={form.language}
              onChange={(e) => setForm({ ...form, language: e.target.value })}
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
        }
      />
      <PageBody>
        <form onSubmit={submit} className="mx-auto max-w-6xl space-y-6">
          {/*
            Koncept je interný, ale vystavenú faktúru už mohol odberateľ dostať.
            Nech je vidieť, že sa mení hotový doklad, nie rozpracovaný.
          */}
          {/* Po klonovaní: aby bolo jasné, že sa upravuje kópia a pôvodná faktúra sa nemení (Tony 12. 12.). */}
          {inv.status === "draft" && kopiaZ && (
            <div className="rounded-xl border-2 border-primary/50 bg-primary/10 px-4 py-3 text-sm" data-kopia-faktury>
              <strong>{t("Kópia faktúry {cislo}", { cislo: kopiaZ })}</strong>{" "}
              {t("— upravujete novú faktúru {nove}. Pôvodná faktúra {cislo} sa nemení.", {
                cislo: kopiaZ,
                nove: inv.invoice_number,
              })}
            </div>
          )}
          {inv.status === "draft" && (
            <div className="rounded-xl border border-primary/30 bg-primary/5 px-4 py-3 text-sm">
              <strong>{t("Toto je koncept.")}</strong>{" "}
              {t("Skontrolujte odberateľa, položky a dátumy a tlačidlom „Vystaviť faktúru“ ho vystavíte. Kým je to koncept, odberateľ ho nemá a do prehľadov sa nepočíta.")}
            </div>
          )}
          {inv.status !== "draft" && (
            <div className="fk-oznam fk-oznam-pozor rounded-xl px-4 py-3 text-sm">
              <strong>
                {(inv.status as string) === "paid"
                  ? t("Opravujete už uhradenú faktúru.")
                  : t("Opravujete už vystavenú faktúru.")}
              </strong>{" "}
              {t("Odberateľ ju mohol dostať, preto mu po oprave pošlite nové PDF. Ak je obdobie uzamknuté uzávierkou, dátumy ani sumy sa zmeniť nedajú.")}
              {(inv.status as string) === "sent" && (
                <> {t("Riadky naviazané na sklad sa už meniť nedajú, aby sedel stav zásob.")}</>
              )}
            </div>
          )}
          {odberatel && povodnyOdberatel && (
            <OdberatelSekcia
              odberatel={odberatel}
              povodny={povodnyOdberatel}
              customers={customers}
              stav={String(inv.status)}
              reverseCharge={!!inv.reverse_charge}
              efakturaOdoslana={efakturaOdoslana}
              onZmena={setOdberatel}
              onVyber={async (c) => {
                setOdberatel(odberatelZAdresara(c));
                /*
                  Zákazka patrí odberateľovi. Keď ostala vybraná zákazka
                  pôvodného, faktúra by sa započítala do cudzej ziskovosti.
                */
                if (form.job_id) {
                  const { data: z } = await supabase
                    .from("jobs")
                    .select("customer_id")
                    .eq("id", form.job_id)
                    .maybeSingle();
                  if (z?.customer_id && z.customer_id !== c.id) {
                    setForm((f) => ({ ...f, job_id: "" }));
                    toast.info(
                      t("Zákazka patrila pôvodnému odberateľovi, tak sa z faktúry odobrala."),
                    );
                  }
                }
              }}
              onNovy={(c) => setCustomers((prev) => [c, ...prev])}
            />
          )}
          {/*
            Základné a platobné údaje stoja vedľa seba rovnako ako pri vystavovaní —
            na širokej obrazovke sa tak položky nezosúvajú kamsi pod prehyb.
          */}
          <div className="grid gap-6 lg:grid-cols-2">
            <section className="rounded-xl border border-border bg-card p-5">
              <h3 className="mb-4 text-sm font-semibold text-foreground">{t("Základné údaje")}</h3>
              {/* Tie isté polia a mriežka ako pri vystavení (PoleDokladu). */}
              <MriezkaDokladu>
                <div className={bunka.cela}>
                  <PoleDokladu label={t("Číslo faktúry")} htmlFor="cislo-faktury">
                    <input
                      id="cislo-faktury"
                      required
                      value={form.invoice_number}
                      onChange={(e) => {
                        setForm({ ...form, invoice_number: e.target.value });
                        setZmenitVs(false);
                      }}
                      className={VSTUP_DOKLADU}
                    />
                  </PoleDokladu>
                  {form.invoice_number.trim() !== (inv?.invoice_number ?? "") && (
                    <label className="mt-2 flex items-start gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={pokracovatVRade}
                        onChange={(e) => setPokracovatVRade(e.target.checked)}
                        className="mt-0.5 h-4 w-4 rounded border-input"
                      />
                      <span>
                        {t("Pokračovať v tomto číselnom rade")}
                        <span className="block text-xs text-muted-foreground">
                          {(() => {
                            const v = sablonaZCisla(form.invoice_number.trim(), form.issue_date);
                            return v
                              ? t("Ďalšie doklady tohto druhu budú číslované {format} — najbližší dostane {cislo}.", { format: v.format, cislo: ukazkaCisla(v.format, v.poradie + 1, new Date(form.issue_date)) })
                              : t("Z tohto čísla sa rad odvodiť nedá — potrebuje poradie aspoň o dvoch číslach na konci. Doklad sa uloží, číslovanie ostane pôvodné.");
                          })()}
                        </span>
                      </span>
                    </label>
                  )}
                  {form.invoice_number.trim() !== (inv?.invoice_number ?? "") && (
                    <p className="fk-oznam fk-oznam-pozor mt-1 rounded-md px-3 py-2 text-xs">
                      {t("Číslo sa mení z {stare} na {nove}. Odberateľ mohol starý doklad dostať, tak mu pošlite nové PDF.", { stare: inv?.invoice_number ?? "", nove: form.invoice_number.trim() || "—" })}
                    </p>
                  )}
                </div>
                <PoleDokladu
                  label={t("Dátum vystavenia")}
                  htmlFor="datum-vystavenia"
                  className={bezDatumuDph ? bunka.datumDvojica : bunka.datum}
                >
                  <input
                    id="datum-vystavenia"
                    type="date"
                    required
                    value={form.issue_date}
                    onChange={(e) => {
                      const novy = e.target.value;
                      /*
                        Koncept: splatnosť „o 14 dní“ ostáva o 14 dní aj od nového
                        dátumu. Vystavená faktúra: splatnosť sa sama nemení — posun
                        ponúkne riadok pod dátumami (Patrik 31. 12. 2026).
                      */
                      setForm((f) => ({
                        ...f,
                        issue_date: novy,
                        due_date: splatnostPoZmeneVystavenia({
                          stav: inv?.status,
                          staryVystavenia: f.issue_date,
                          novyVystavenia: novy,
                          splatnost: f.due_date,
                        }),
                      }));
                    }}
                    className={VSTUP_DOKLADU}
                  />
                </PoleDokladu>
                <PoleDokladu
                  label={t("Dátum dodania")}
                  htmlFor="datum-dodania"
                  className={bezDatumuDph ? bunka.datumDvojica : bunka.datum}
                >
                  <input
                    id="datum-dodania"
                    type="date"
                    value={form.delivery_date}
                    onChange={(e) => setForm({ ...form, delivery_date: e.target.value })}
                    className={VSTUP_DOKLADU}
                  />
                </PoleDokladu>
                {!bezDatumuDph && (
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
                {(posunSplatnosti.ponuka || posunSplatnosti.poSplatnosti) && (
                  <div
                    className={`${bunka.cela} fk-oznam ${posunSplatnosti.poSplatnosti ? "fk-oznam-chyba" : "fk-oznam-pozor"} flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md px-3 py-2 text-xs`}
                    data-ponuka-posunu-splatnosti
                  >
                    <span className="min-w-0 flex-1">
                      {posunSplatnosti.poSplatnosti && (
                        <strong className="block">
                          {t("Dátum vystavenia je po splatnosti — takto sa faktúra uložiť nedá.")}
                        </strong>
                      )}
                      {posunSplatnosti.ponuka
                        ? t("Splatnosť ostáva {stara}. Posunúť o rovnakú lehotu na {nova}?", {
                            stara: datumPrehladu(posunSplatnosti.ponuka.stara),
                            nova: datumPrehladu(posunSplatnosti.ponuka.nova),
                          })
                        : t("Zmeňte splatnosť alebo dátum vystavenia.")}
                    </span>
                    {posunSplatnosti.ponuka && (
                      <button
                        type="button"
                        onClick={() => {
                          const nova = posunSplatnosti.ponuka?.nova;
                          if (nova) setForm((f) => ({ ...f, due_date: nova }));
                        }}
                        className="shrink-0 rounded-md border border-border bg-card px-2.5 py-1 text-xs font-medium text-foreground hover:bg-secondary"
                      >
                        {t("Posunúť na {datum}", { datum: datumPrehladu(posunSplatnosti.ponuka.nova) })}
                      </button>
                    )}
                    {posunSplatnosti.poSplatnosti && (
                      <button
                        type="button"
                        onClick={() => document.getElementById("splatnost-dokladu")?.focus()}
                        className="shrink-0 rounded-md border border-border bg-card px-2.5 py-1 text-xs font-medium text-foreground hover:bg-secondary"
                      >
                        {t("Upraviť splatnosť")}
                      </button>
                    )}
                  </div>
                )}
                <SplatnostPole
                  required
                  className={bunka.splatnostRiadok}
                  odDatumu={form.issue_date}
                  value={form.due_date}
                  onChange={(v) => setForm((f) => ({ ...f, due_date: v }))}
                />
                <JobPicker
                  className={`${bunka.cela} [&>span]:text-[13px] [&>span]:font-semibold [&>select]:h-10 [&>select]:py-0`}
                  value={form.job_id}
                  onChange={(v) => setForm((f) => ({ ...f, job_id: v }))}
                  customerId={odberatel?.customer_id ?? inv?.customer_id ?? null}
                  companyId={inv?.company_id ?? null}
                />
              </MriezkaDokladu>
            </section>

            <section className="rounded-xl border border-border bg-card p-5">
              <h3 className="mb-4 text-sm font-semibold text-foreground">
                {t("Platobné údaje a symboly")}
              </h3>
              <MriezkaDokladu>
                <PoleDokladu label={t("Spôsob platby")} htmlFor="sposob-platby" className={bunka.polovica}>
                  <select
                    id="sposob-platby"
                    value={form.payment_method}
                    onChange={(e) => setForm({ ...form, payment_method: e.target.value })}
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
                    onChange={(e) => setForm({ ...form, currency: e.target.value })}
                    className={VSTUP_DOKLADU}
                  >
                    {/* Staršia mena mimo zoznamu ostáva na výber, nech sa pri otvorení ticho nezmení. */}
                    {!MENY.some((c) => c.code === form.currency) && form.currency && (
                      <option value={form.currency}>{form.currency}</option>
                    )}
                    {MENY.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.code} {c.symbol} — {t(c.name)}
                      </option>
                    ))}
                  </select>
                </PoleDokladu>
                <PoleDokladu label={t("Variabilný symbol")} htmlFor="vs-dokladu" className={bunka.polovica}>
                  <input
                    id="vs-dokladu"
                    value={form.variable_symbol}
                    onChange={(e) => {
                      setForm({ ...form, variable_symbol: e.target.value });
                      setZmenitVs(false);
                    }}
                    className={VSTUP_DOKLADU}
                  />
                </PoleDokladu>
                <PoleDokladu label={t("Konštantný symbol")} htmlFor="ks-dokladu" className={bunka.polovica}>
                  <ConstantSymbolCombobox
                    id="ks-dokladu"
                    value={form.constant_symbol}
                    onChange={(v) => setForm({ ...form, constant_symbol: v })}
                  />
                </PoleDokladu>
                {/* VS sa nemení sám: pri zmene čísla len na voľbu, prázdny sa doplní z čísla. */}
                {vsPonuka.zmenaNa && (
                  <label className={`${bunka.cela} flex items-start gap-2 text-sm`} data-zmenit-vs>
                    <input
                      type="checkbox"
                      checked={zmenitVs}
                      onChange={(e) => setZmenitVs(e.target.checked)}
                      className="mt-0.5 h-4 w-4 rounded border-input"
                    />
                    <span>
                      {t("Zmeniť aj VS na {nove}?", { nove: vsPonuka.zmenaNa })}
                      <span className="block text-xs text-muted-foreground">
                        {t("Nezaškrtnuté = variabilný symbol ostáva {vs}.", { vs: form.variable_symbol.trim() })}
                      </span>
                    </span>
                  </label>
                )}
                {vsPonuka.doplniSa && (
                  <p className={`${bunka.cela} text-xs text-muted-foreground`} data-vs-z-cisla>
                    {t("Variabilný symbol je prázdny — pri uložení sa doplní z čísla faktúry: {vs}.", { vs: vsPonuka.doplniSa })}
                  </p>
                )}
                <PoleDokladu label={t("Špecifický symbol")} htmlFor="ss-dokladu" className={bunka.polovica}>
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
                </PoleDokladu>
                {form.payment_method === "bank_transfer" && (
                  <VyberUctu
                    companyId={inv?.company_id ?? null}
                    value={form.payment_account_id || null}
                    onChange={(id) => setForm((f) => ({ ...f, payment_account_id: id ?? "" }))}
                    className={`${bunka.cela} [&>span]:mb-1 [&>span]:text-[13px] [&>span]:font-semibold [&>span]:text-foreground [&>select]:h-10 [&>select]:py-0`}
                  />
                )}
              </MriezkaDokladu>
              {firma?.stamp_url && (
                <label className="mt-4 flex items-start gap-2 border-t border-border pt-4 text-sm">
                  <input
                    type="checkbox"
                    checked={form.zobrazit_peciatku ?? firma.invoice_show_stamp !== false}
                    onChange={(e) =>
                      setForm((f) => ({
                        ...f,
                        zobrazit_peciatku:
                          e.target.checked === (firma.invoice_show_stamp !== false) ? null : e.target.checked,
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

          <section className="rounded-xl border border-border bg-card p-5">
            <h3 className="mb-3 text-sm font-semibold text-foreground">
              {t("Text nad položkami")} <span className="text-destructive">*</span>
            </h3>
            <textarea
              rows={2}
              required
              value={form.intro_note}
              onChange={(e) => setForm({ ...form, intro_note: e.target.value })}
              placeholder={t("Text, ktorý sa vytlačí nad tabuľkou položiek")}
              className={inputCls}
            />
          </section>

          <section className="@container min-w-0 rounded-xl border border-border bg-card p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-foreground">{t("Položky")}</h3>
              <VyberZKatalogu
                products={products}
                mena={form.currency}
                onPick={(p) =>
                  setItems((arr) => {
                    const next = [...arr];
                    const last = next[next.length - 1];
                    const novy: Item = {
                      ...EMPTY,
                      name: p.name,
                      description: p.description ?? "",
                      unit: p.unit ?? "ks",
                      unit_price: Number(p.unit_price ?? 0),
                      vat_rate: sadzbaNovehoRiadku(rezim, {
                        ossKrajina: inv?.oss && inv?.oss_country ? inv.oss_country : null,
                        sadzbaProduktu:
                          p.vat_rate == null || p.vat_rate === "" ? null : Number(p.vat_rate),
                        reverseCharge: Boolean(inv?.reverse_charge),
                        den: form.delivery_date || form.issue_date,
                      }),
                      product_id: p.id,
                      stock_item_id: skladPodlaProduktu[p.id] ?? null,
                      colny_kod: p.colny_kod ?? null,
                      krajina_povodu: p.krajina_povodu ?? null,
                      hmotnost_kg: p.hmotnost_kg ?? null,
                    };
                    // Prázdny posledný riadok sa nahradí, inak sa položka pridá na koniec.
                    if (last && !last._locked && !last.id && !last.name && !last.unit_price)
                      next[next.length - 1] = novy;
                    else next.push(novy);
                    return next;
                  })
                }
              />
            </div>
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
                    <tr
                      key={idx}
                      className={`border-b border-border/60 ${it._locked ? "bg-muted/30" : ""}`}
                    >
                      <td className="py-2 pr-3">
                        <input
                          value={it.name}
                          disabled={it._locked}
                          onChange={(e) => setItem(idx, { name: e.target.value })}
                          placeholder={t("Názov položky")}
                          className="w-full rounded-md border border-input bg-background px-2 py-1.5 text-sm hover:border-primary/50 focus:border-primary focus:outline-none focus:ring-2 focus:ring-ring/20"
                        />
                        <PoznamkaPolozky
                          value={it.description}
                          disabled={it._locked}
                          onChange={(v) => setItem(idx, { description: v })}
                        />
                        <ColneUdajePolozky
                          value={it}
                          disabled={it._locked}
                          onChange={(v) => setItem(idx, v)}
                        />
                      </td>
                      <td className="py-2 pl-3">
                        <input
                          type="number"
                          step="0.01"
                          value={it.quantity}
                          disabled={it._locked}
                          onChange={(e) => setItem(idx, { quantity: Number(e.target.value) })}
                          className="w-16 rounded-md border border-input bg-background px-2 py-1.5 text-sm tabular-nums hover:border-primary/50 focus:border-primary focus:outline-none focus:ring-2 focus:ring-ring/20"
                        />
                      </td>
                      <td className="py-2 pl-3">
                        <input
                          aria-label={t("Merná jednotka")}
                          value={it.unit}
                          disabled={it._locked}
                          onChange={(e) => setItem(idx, { unit: e.target.value })}
                          className="w-14 rounded-md border border-input bg-background px-2 py-1.5 text-sm hover:border-primary/50 focus:border-primary focus:outline-none focus:ring-2 focus:ring-ring/20"
                        />
                      </td>
                      <td className="py-2 pl-3">
                        <input
                          type="number"
                          step={KROK_CENY}
                          value={it.unit_price === 0 ? "" : it.unit_price}
                          placeholder="0"
                          disabled={it._locked}
                          onChange={(e) => setItem(idx, { unit_price: Number(e.target.value) })}
                          className="w-24 rounded-md border border-input bg-background px-2 py-1.5 text-sm tabular-nums text-right hover:border-primary/50 focus:border-primary focus:outline-none focus:ring-2 focus:ring-ring/20"
                        />
                      </td>
                      <td className="py-2 pl-3">
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          max="100"
                          value={Number(it.discount_percent ?? 0) === 0 ? "" : it.discount_percent}
                          placeholder="0"
                          disabled={it._locked}
                          onChange={(e) =>
                            setItem(idx, { discount_percent: percentoZlavy(e.target.value) })
                          }
                          className="w-16 rounded-md border border-input bg-background px-2 py-1.5 text-right text-sm tabular-nums hover:border-primary/50 focus:border-primary focus:outline-none focus:ring-2 focus:ring-ring/20"
                        />
                      </td>
                      <td className="py-2 pl-3">
                        <select
                          aria-label={t("Sadzba DPH")}
                          value={it.prenesenie ? "pdp" : it.vat_rate}
                          disabled={it._locked}
                          onChange={(e) =>
                            e.target.value === "pdp"
                              ? setItem(idx, { prenesenie: true })
                              : setItem(idx, {
                                  vat_rate: Number(e.target.value),
                                  prenesenie: false,
                                })
                          }
                          className="rounded-md border border-input bg-background px-2 py-1.5 text-sm hover:border-primary/50 focus:border-primary focus:outline-none focus:ring-2 focus:ring-ring/20"
                        >
                          {(() => {
                            const v = sadzbyDoVyberu(rezim, it.vat_rate, form.issue_date);
                            return (
                              <>
                                {v.platne.map((r) => (
                                  <option key={r} value={r}>
                                    {r}%
                                  </option>
                                ))}
                                {/* Prenesenie len na túto položku. */}
                                {rezim.platitel && <option value="pdp">{t("PDP (prenesenie)")}</option>}
                                {v.historicke.length > 0 && (
                                  <optgroup label={t("Historické sadzby")}>
                                    {v.historicke.map((h) => (
                                      <option key={h.sadzba} value={h.sadzba}>
                                        {t("{sadzba}% (do {rok})", { sadzba: h.sadzba, rok: h.doRoku })}
                                      </option>
                                    ))}
                                  </optgroup>
                                )}
                              </>
                            );
                          })()}
                        </select>
                      </td>
                      <td className="py-2 pl-3">
                        <CellSpolu
                          hodnota={
                            zakladRiadku(it.quantity, it.unit_price, it.discount_percent) *
                            (bezDane(it) ? 1 : 1 + it.vat_rate / 100)
                          }
                          onZmena={(v) => nastavSpolu(idx, v)}
                          disabled={it._locked}
                          w="w-28"
                        />
                      </td>
                      <td className="py-2 pl-2">
                        <button
                          type="button"
                          disabled={it._locked}
                          title={
                            it._locked
                              ? t("Položky ovplyvňujúce sklad nie je možné meniť po odoslaní faktúry.")
                              : ""
                          }
                          onClick={() => !it._locked && setItems(items.filter((_, i) => i !== idx))}
                          className="rounded p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-muted-foreground"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <p className="mt-3 text-xs text-muted-foreground @min-[860px]:mt-0">
              {t("Do stĺpca „Spolu s DPH“ sa dá napísať suma, na ktorej ste sa dohodli — jednotková cena bez dane sa dopočíta sama.")}
            </p>

            <div className="space-y-3 @min-[860px]:hidden">
              {items.map((it, idx) => (
                <div
                  key={idx}
                  className={`rounded-lg border border-border p-3 ${it._locked ? "bg-muted/30" : ""}`}
                >
                  <input
                    value={it.name}
                    disabled={it._locked}
                    onChange={(e) => setItem(idx, { name: e.target.value })}
                    placeholder={t("Názov položky")}
                    className="mb-2 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  />
                  <PoznamkaPolozky
                    mobil
                    value={it.description}
                    disabled={it._locked}
                    onChange={(v) => setItem(idx, { description: v })}
                  />
                  <ColneUdajePolozky
                    mobil
                    value={it}
                    disabled={it._locked}
                    onChange={(v) => setItem(idx, v)}
                  />
                  {/* Na telefóne dva stĺpce s popiskami — päť polí v riadku bez popisov sa nedalo čítať. */}
                  <div className="grid grid-cols-2 gap-2">
                    <label className="flex min-w-0 flex-col gap-1 text-xs font-medium text-muted-foreground">
                      {t("Množstvo")}
                    <input
                      aria-label={t("Množstvo")}
                      type="number"
                      step="0.01"
                      value={it.quantity}
                      disabled={it._locked}
                      onChange={(e) => setItem(idx, { quantity: Number(e.target.value) })}
                      className="w-full min-w-0 rounded-md border border-input bg-background px-2 py-1.5 text-sm text-foreground"
                    />
                    </label>
                    <label className="flex min-w-0 flex-col gap-1 text-xs font-medium text-muted-foreground">
                      {t("Merná jednotka")}
                    <input
                      aria-label={t("Merná jednotka")}
                      value={it.unit}
                      disabled={it._locked}
                      onChange={(e) => setItem(idx, { unit: e.target.value })}
                      className="w-full min-w-0 rounded-md border border-input bg-background px-2 py-1.5 text-sm text-foreground"
                    />
                    </label>
                    <label className="flex min-w-0 flex-col gap-1 text-xs font-medium text-muted-foreground">
                      {t("Cena bez DPH")}
                    <input
                      aria-label={t("Cena bez DPH")}
                      type="number"
                      step={KROK_CENY}
                      value={it.unit_price === 0 ? "" : it.unit_price}
                      placeholder="0"
                      disabled={it._locked}
                      onChange={(e) => setItem(idx, { unit_price: Number(e.target.value) })}
                      className="w-full min-w-0 rounded-md border border-input bg-background px-2 py-1.5 text-sm text-foreground"
                    />
                    </label>
                    <label className="flex min-w-0 flex-col gap-1 text-xs font-medium text-muted-foreground">
                      {t("Zľava v %")}
                    <input
                      aria-label={t("Zľava v %")}
                      type="number"
                      step="0.01"
                      min="0"
                      max="100"
                      title={t("Zľava v %")}
                      value={Number(it.discount_percent ?? 0) === 0 ? "" : it.discount_percent}
                      placeholder="0"
                      disabled={it._locked}
                      onChange={(e) =>
                        setItem(idx, { discount_percent: percentoZlavy(e.target.value) })
                      }
                      className="w-full min-w-0 rounded-md border border-input bg-background px-2 py-1.5 text-sm text-foreground"
                    />
                    </label>
                    <label className="col-span-2 flex min-w-0 flex-col gap-1 text-xs font-medium text-muted-foreground">
                      {t("Sadzba DPH")}
                    <select
                      aria-label={t("Sadzba DPH")}
                      value={it.prenesenie ? "pdp" : it.vat_rate}
                      disabled={it._locked}
                      onChange={(e) =>
                        e.target.value === "pdp"
                          ? setItem(idx, { prenesenie: true })
                          : setItem(idx, { vat_rate: Number(e.target.value), prenesenie: false })
                      }
                      className="w-full min-w-0 rounded-md border border-input bg-background px-2 py-1.5 text-sm text-foreground"
                    >
                      {(() => {
                        const v = sadzbyDoVyberu(rezim, it.vat_rate, form.issue_date);
                        return (
                          <>
                            {v.platne.map((r) => (
                              <option key={r} value={r}>
                                {r}%
                              </option>
                            ))}
                            {/* Prenesenie len na túto položku. */}
                            {rezim.platitel && <option value="pdp">{t("PDP (prenesenie)")}</option>}
                            {v.historicke.length > 0 && (
                              <optgroup label={t("Historické sadzby")}>
                                {v.historicke.map((h) => (
                                  <option key={h.sadzba} value={h.sadzba}>
                                    {t("{sadzba}% (do {rok})", { sadzba: h.sadzba, rok: h.doRoku })}
                                  </option>
                                ))}
                              </optgroup>
                            )}
                          </>
                        );
                      })()}
                    </select>
                    </label>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-sm">
                    <span className="flex items-center gap-2">
                      <span className="whitespace-nowrap text-[13px] font-semibold text-foreground">{t("Spolu s DPH")}</span>
                      <CellSpolu
                        hodnota={
                          zakladRiadku(it.quantity, it.unit_price, it.discount_percent) *
                          (bezDane(it) ? 1 : 1 + it.vat_rate / 100)
                        }
                        onZmena={(v) => nastavSpolu(idx, v)}
                        disabled={it._locked}
                        w="w-28"
                      />
                      <span className="text-muted-foreground">{form.currency}</span>
                    </span>
                    <button aria-label={t("Odstrániť")}
                      type="button"
                      disabled={it._locked}
                      onClick={() => !it._locked && setItems(items.filter((_, i) => i !== idx))}
                      className="text-destructive disabled:opacity-40"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                  {it._locked && (
                    <div className="mt-2 text-[11px] text-muted-foreground">
                      🔒 {t("Položka ovplyvňujúca sklad — nemožno meniť po odoslaní.")}
                    </div>
                  )}
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={() =>
                setItems([
                  ...items,
                  {
                    ...EMPTY,
                    // Sadzba podľa platiteľa, OSS a prenesenia na faktúre — nie pevných 23 %.
                    vat_rate: sadzbaNovehoRiadku(rezim, {
                      ossKrajina: inv?.oss && inv?.oss_country ? inv.oss_country : null,
                      reverseCharge: Boolean(inv?.reverse_charge),
                      den: form.delivery_date || form.issue_date,
                    }),
                  },
                ])
              }
              className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-dashed border-border px-3 py-2 text-sm text-muted-foreground hover:bg-muted/40 hover:text-foreground"
            >
              <Plus className="h-3.5 w-3.5" /> {t("Pridať položku")}
            </button>
            {inv.type === "regular" && (
              <label className="mt-3 inline-flex min-w-0 items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={form.dodaci_list}
                  onChange={(e) => setForm((f) => ({ ...f, dodaci_list: e.target.checked }))}
                  className="h-4 w-4 rounded border-input"
                />
                <Truck className="h-4 w-4 shrink-0 text-muted-foreground" />
                <span>{t("Táto faktúra slúži zároveň ako dodací list v prípade dodania tovaru a ako preberací protokol v prípade dodania služby")}</span>
              </label>
            )}
          </section>

          <section className="rounded-xl border border-border bg-card p-5">
            <div className="ml-auto max-w-sm space-y-2 text-sm">
              {/* Zľava na celý doklad — rozpočíta sa pomerne medzi sadzby DPH. */}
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
                    aria-label={t("Typ zľavy")}
                    value={form.discount_type || "percent"}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, discount_type: e.target.value as TypZlavy }))
                    }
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
                      {zobrazene.medzisucet.toFixed(2)} {form.currency}
                    </span>
                  </div>
                  <div className="flex justify-between text-muted-foreground">
                    <span>{t("Zľava")}</span>
                    <span className="whitespace-nowrap tabular-nums">
                      −{totals.zlava.toFixed(2)} {form.currency}
                    </span>
                  </div>
                </>
              )}
              <div className="flex justify-between">
                <span className="text-muted-foreground">{t("Bez DPH")}</span>
                <span className="whitespace-nowrap tabular-nums">
                  {zobrazene.subtotal.toFixed(2)} {form.currency}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">{t("DPH")}</span>
                <span className="whitespace-nowrap tabular-nums">
                  {zobrazene.vat_total.toFixed(2)} {form.currency}
                </span>
              </div>
              <div className="flex justify-between border-t border-border pt-2 text-lg font-bold">
                <span>{t("Spolu")}</span>
                <span className="whitespace-nowrap tabular-nums text-primary">
                  {zobrazene.total.toFixed(2)} {form.currency}
                </span>
              </div>
              {/* Odpočítané zálohy — „Spolu“ sa ukladá pred odpočtom, zákazník platí rozdiel. */}
              {totals.advance > 0 && (
                <>
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground">{t("Odpočet zálohy")}</span>
                    <span className="tabular-nums">
                      −{totals.advance.toFixed(2)} {form.currency}
                    </span>
                  </div>
                  <div className="flex justify-between font-semibold">
                    <span>{t("K úhrade")}</span>
                    <span className="tabular-nums">
                      {zobrazene.payable.toFixed(2)} {form.currency}
                    </span>
                  </div>
                </>
              )}
            </div>
          </section>

          <section className="rounded-xl border border-border bg-card p-5">
            <h3 className="mb-3 text-sm font-semibold text-foreground">{t("Poznámka")}</h3>
            <textarea
              rows={3}
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              className={inputCls}
            />
            <PreddefinovanaPoznamka
              companyId={inv?.company_id ?? null}
              agenda="faktura"
              onVyber={(text) => setForm((f) => ({ ...f, notes: vlozDoPoznamky(f.notes, text) }))}
            />
          </section>

          {(rezim.krajina === "SK" || rezim.krajina === "CZ") &&
            ((inv.reverse_charge && (inv.reverse_charge_type || "domestic_69") === "domestic_69") ||
              items.some((x) => x.prenesenie)) && (
              <section className="rounded-xl border border-border bg-card p-5">
                <VyberDruhuPdp krajina={rezim.krajina} value={pdpDruh} onChange={setPdpDruh} />
              </section>
            )}

          {/* Meno a kontakt v pätičke faktúry — len správca firmy. */}
          <KontaktNaFaktureSekcia kontakt={kontaktNaFakture} />

          <UctovneNastaveniaFaktury
            companyId={inv.company_id}
            typ={inv.type}
            odberatel={
              odberatel
                ? {
                    ico: odberatel.customer_ico,
                    name: odberatel.customer_name,
                    dic: odberatel.customer_dic,
                    icDph: odberatel.customer_ic_dph,
                  }
                : null
            }
            reverseCharge={Boolean(inv.reverse_charge)}
            ulozena
            kvDoklad={{
              maDph: Math.abs(Number(totals.vat_total ?? 0)) >= 0.005,
              reverseChargeType: inv.reverse_charge_type ?? null,
              krajinaOdberatela: odberatel?.customer_country ?? inv.customer_country ?? null,
              opravny: Boolean(inv.opravuje_fakturu_id),
            }}
            kody={{ predkontacia: form.predkontacia, clenenie: form.clenenie, kv: form.kv }}
            onKody={zmenKodyFaktury}
            odovzdana={
              odovzdana
                ? { program: programOdovzdania, zamknuteObdobie, row: inv }
                : undefined
            }
            datumDane={datumDph}
            onDatumDane={(v) => setDatumDphRucne(!v || v === predvolenyDph ? null : v)}
            sposobPlatby={form.payment_method}
            onSposobPlatby={(v) => setForm((f) => ({ ...f, payment_method: v }))}
          />

          <div /* Vpravo dole sedí plávajúce tlačidlo pomoci — nech neprekryje „Uložiť". */
            className="sticky bottom-4 z-10 flex flex-col-reverse gap-2 rounded-xl border border-border bg-card/95 p-4 pr-20 backdrop-blur sm:flex-row sm:flex-wrap sm:items-center sm:justify-end"
          >
            <Link
              to="/faktury/$id"
              params={{ id }}
              className="rounded-md border border-border bg-card px-4 py-2 text-center text-sm font-medium hover:bg-secondary"
            >
              {t("Zrušiť")}
            </Link>
            {/* Uložiť (pri koncepte vystaviť) a hneď stiahnuť PDF či odoslať e-mailom. */}
            <button
              type="submit"
              disabled={saving}
              onClick={() => {
                vystavitRef.current = inv.status === "draft";
                poUlozeniRef.current = "pdf";
              }}
              className="inline-flex items-center justify-center gap-1.5 rounded-md border border-border px-3 py-2.5 text-sm font-medium hover:bg-secondary disabled:opacity-60"
            >
              <FileDown className="h-4 w-4" />
              {inv.status === "draft" ? t("Vystaviť a stiahnuť PDF") : t("Uložiť a stiahnuť PDF")}
            </button>
            <button
              type="submit"
              disabled={saving}
              onClick={() => {
                vystavitRef.current = inv.status === "draft";
                poUlozeniRef.current = "email";
              }}
              className="inline-flex items-center justify-center gap-1.5 rounded-md border border-border px-3 py-2.5 text-sm font-medium hover:bg-secondary disabled:opacity-60"
            >
              <Mail className="h-4 w-4" />
              {inv.status === "draft" ? t("Vystaviť a odoslať e-mailom") : t("Uložiť a odoslať e-mailom")}
            </button>
            {inv.status === "draft" ? (
              <>
                <button
                  type="submit"
                  disabled={saving}
                  onClick={() => {
                    vystavitRef.current = false;
                    poUlozeniRef.current = "";
                  }}
                  className="inline-flex items-center justify-center gap-2 rounded-md border border-border px-4 py-2.5 text-sm font-medium hover:bg-secondary disabled:opacity-60"
                >
                  <Save className="h-4 w-4" />
                  {t("Uložiť koncept")}
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  onClick={() => {
                    vystavitRef.current = true;
                    poUlozeniRef.current = "";
                  }}
                  className="inline-flex items-center justify-center gap-2 rounded-md bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-60"
                >
                  {saving ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Send className="h-4 w-4" />
                  )}
                  {t("Vystaviť faktúru")}
                </button>
              </>
            ) : (
              <button
                type="submit"
                disabled={saving}
                onClick={() => (poUlozeniRef.current = "")}
                className="inline-flex items-center justify-center gap-2 rounded-md bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-60"
              >
                {saving ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Save className="h-4 w-4" />
                )}
                {t("Uložiť zmeny")}
              </button>
            )}
          </div>
        </form>
      </PageBody>
    </>
  );
}

const inputCls =
  "mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:border-primary focus:outline-none";

/**
 * Suma riadku s DPH, ktorú možno prepísať — cena bez dane sa dopočíta.
 * Kým sa píše, pole si drží vlastný text, nech číslo pod prstami neposkakuje.
 */
function CellSpolu({
  hodnota,
  onZmena,
  disabled,
  w = "w-24",
}: {
  hodnota: number;
  onZmena: (v: number) => void;
  disabled?: boolean;
  w?: string;
}) {
  const { t } = useT();
  const [rozpisane, setRozpisane] = useState<string | null>(null);
  return (
    <input
      type="number"
      step="0.01"
      inputMode="decimal"
      disabled={disabled}
      title={t("Suma s DPH — cena bez dane sa dopočíta")}
      placeholder="0.00"
      // Nulová suma sa nepíše do poľa, je len nápovedou — klik a hneď sa píše.
      value={rozpisane ?? (Number.isFinite(hodnota) && hodnota !== 0 ? hodnota.toFixed(2) : "")}
      onChange={(e) => {
        setRozpisane(e.target.value);
        onZmena(Number(e.target.value));
      }}
      onBlur={() => setRozpisane(null)}
      className={`${w} rounded-md border border-input bg-background px-2 py-1.5 text-right text-sm font-medium tabular-nums hover:border-primary/50 focus:border-primary focus:outline-none focus:ring-2 focus:ring-ring/20 disabled:opacity-60`}
    />
  );
}

/**
 * Databázové hlásenia po slovensky.
 *
 * Číslo dokladu stráži jedinečný index a uzamknuté obdobie trigger — človek
 * z ich pôvodného textu nevyčíta, čo má spraviť.
 */
function zrozumitelnaChyba(sprava: string | undefined): string {
  const s = sprava ?? "Chyba pri ukladaní";
  if (s.includes("FAKTERO_SUBEH")) {
    return "Faktúru medzitým zmenil niekto iný (iná karta alebo kolega). Načítajte ju znova — vaše zmeny sa neuložili.";
  }
  if (s.includes("invoices_cislo_uniq") || s.includes("duplicate key")) {
    return "Faktúra s týmto číslom už existuje. Zvoľte iné číslo.";
  }
  if (s.toLowerCase().includes("uzamknut") || s.includes("locked")) {
    return "Obdobie je uzamknuté uzávierkou — číslo, dátumy ani sumy sa v ňom meniť nedajú.";
  }
  // Výpadok siete, chyba servera, vypršané prihlásenie — veta namiesto „Failed to fetch“.
  return technickaChyba(s) ?? s;
}

function Lbl({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="text-[13px] font-semibold text-foreground">{label}</span>
      {children}
    </label>
  );
}

/**
 * Odberateľ na opravovanej faktúre: výber iného z adresára alebo oprava údajov
 * len na tejto faktúre. Adresár sa tu nemení — to je kópia na doklade.
 */
function OdberatelSekcia({
  odberatel,
  povodny,
  customers,
  stav,
  reverseCharge,
  efakturaOdoslana,
  onZmena,
  onVyber,
  onNovy,
}: {
  odberatel: OdberatelFaktury;
  povodny: OdberatelFaktury;
  customers: any[];
  stav: string;
  reverseCharge: boolean;
  efakturaOdoslana: boolean;
  onZmena: (o: OdberatelFaktury) => void;
  onVyber: (c: any) => void;
  onNovy: (c: any) => void;
}) {
  const { t } = useT();
  const pole = (k: keyof OdberatelFaktury, label: string, extra = "") => (
    <Lbl label={label}>
      <input
        value={String(odberatel[k] ?? "")}
        onChange={(e) => onZmena({ ...odberatel, [k]: e.target.value })}
        className={`${inputCls} ${extra}`}
      />
    </Lbl>
  );
  const upozornenia = upozorneniaZmeny({
    povodny,
    novy: odberatel,
    stav,
    reverseCharge,
    efakturaOdoslana,
  });
  const zmeneny = zmenilSaOdberatel(povodny, odberatel);
  return (
    <section className="rounded-xl border border-border bg-card p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-foreground">{t("Odberateľ")}</h3>
        {zmeneny && (
          <button
            type="button"
            onClick={() => onZmena(povodny)}
            className="text-xs text-muted-foreground underline hover:text-foreground"
          >
            {t("Vrátiť pôvodného ({nazov})", { nazov: povodny.customer_name || t("bez názvu") })}
          </button>
        )}
      </div>
      <div className="max-w-xl">
        <span className="text-xs font-medium text-muted-foreground">{t("Vybrať iného z adresára")}</span>
        <CustomerSearch
          customers={customers}
          value={odberatel.customer_id ?? ""}
          onChange={(cid) => {
            const c = customers.find((x) => x.id === cid);
            if (c) onVyber(c);
          }}
          onCreated={(c) => {
            onNovy(c);
            onVyber(c);
          }}
        />
      </div>
      <p className="mt-3 text-xs text-muted-foreground">
        {t("Údaje nižšie sú tie, ktoré sú na faktúre. Opravíte ich len na tomto doklade — v adresári ostanú, ako sú.")}
      </p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="sm:col-span-2">{pole("customer_name", t("Názov / meno"))}</div>
        {pole("customer_ico", t("IČO"))}
        {pole("customer_dic", t("DIČ"))}
        {pole("customer_ic_dph", t("IČ DPH"))}
        <div className="sm:col-span-2">{pole("customer_street", t("Ulica a číslo"))}</div>
        {pole("customer_zip", t("PSČ"))}
        {pole("customer_city", t("Mesto"))}
        {pole("customer_country", t("Krajina (kód)"), "uppercase")}
        <div className="sm:col-span-2">{pole("customer_email", t("E-mail"))}</div>
      </div>
      {upozornenia.length > 0 && (
        <ul className="fk-oznam fk-oznam-pozor mt-4 space-y-1 rounded-md px-3 py-2 text-sm">
          {upozornenia.map((u) => (
            <li key={u}>{t(u)}</li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Výber položky z katalógu produktov — rovnaký ako pri vystavení faktúry. */
function VyberZKatalogu({
  products,
  mena,
  onPick,
}: {
  products: any[];
  mena: string;
  onPick: (p: any) => void;
}) {
  const { t } = useT();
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
              onKeyDown={(e) => {
                // Enter v hľadaní nesmie odoslať formulár faktúry.
                if (e.key === "Enter") e.preventDefault();
              }}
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
                  <span>{p.name}</span>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {formatujMenu(Number(p.unit_price), mena)}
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
