import { PreddefinovanaPoznamka } from "./PreddefinovanaPoznamka";
import { obsadzujeZalohu, jePrijatyDanovyDoklad } from "@/lib/faktero/prijaty-danovy-doklad";
import {
  cisloPrijatejNaUlozenie,
  vsPrijatejNaUlozenie,
  vsZCislaPrijatej,
} from "@/lib/faktero/variabilny-symbol";
import { Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { getActiveCompanyId } from "@/lib/faktero/active-company";
import { jeVlastnyDodavatel, TEXT_VLASTNY_DOKLAD } from "@/lib/faktero/vlastny-doklad";
import { PageHeader, PageBody } from "@/components/faktero/AppShell";
import { toast } from "sonner";
import { potvrd } from "@/lib/potvrdenie";
import { useServerFn } from "@tanstack/react-start";
import { prepocitajPrijatuFn } from "@/lib/faktero/kurzy.functions";
import { ulozenaPrijataFn } from "@/lib/faktero/duplicita-zauctovania.functions";
import { rozlozChybuPrijatej } from "@/lib/faktero/duplicita-zauctovania";
import { UpozornenieUlozenejPrijatej, type UlozenaPrijata } from "@/components/faktero/DuplicitaDokladu";
import { Upload, Loader2 } from "lucide-react";
import { formatujCislo, formatujMenu } from "@/lib/faktero/mena";
import { menyNaVyber } from "@/lib/faktero/meny-na-vyber";
import { IcoLookupButton } from "@/components/faktero/IcoLookupButton";
import { JobPicker } from "@/components/faktero/JobPicker";
import { VozidloPicker } from "@/components/faktero/VozidloPicker";
import { vsetkyRiadky } from "@/lib/faktero/strankovanie";
import { RegistrPlatcuDph } from "@/components/faktero/RegistrPlatcuDph";
import { useKrajinaDane, useMenaFirmy, useNeplatitelDph } from "@/lib/faktero/krajina-firmy";
import { PoznamkaNeplatitelaDph } from "@/components/faktero/PoznamkaNeplatitelaDph";
import { bezKontrolyRozpisuDph, prijataVPreneseni } from "@/lib/faktero/neplatitel-dph";
import {
  UpozornenieRozpisuDph,
  potvrdNesuladRozpisu,
} from "@/components/faktero/UpozornenieRozpisuDph";
import { EditorRozpisuDph } from "@/components/faktero/EditorRozpisuDph";
import {
  potvrdOdchylkyPredUlozenim,
  rozpisSRucnouDph,
  stlpceRucnejDphKlienta,
} from "@/components/faktero/RucnaDph";
import {
  celkomSoZaokruhlenim,
  historickeSadzbyNaVyber,
  kontrolaUlozeniaPrijatej,
  lenNepotvrdenaRucnaDph,
  pociatocneZaokruhlenie,
  rozpisZDokladu,
  sadzbyNaVyber,
  suctyRozpisu,
  type DphPoliaPrijatej,
  type RiadokRozpisu,
} from "@/components/faktero/dph-formular";
import { DesatinnePole } from "@/components/faktero/DesatinnePole";
import { maxZaokruhlenie } from "@/lib/faktero/dph-pravidlo";
import { dicPreRegister, ucetNaIban } from "@/lib/faktero/cz-registr-dph";
import { useT } from "@/lib/i18n/useT";
import { hlaskaSpustacaDph } from "@/lib/faktero/dph-pravidlo";
import { upravIban } from "@/lib/faktero/platobny-ucet";
import { PravidloZDokladu } from "@/components/faktero/PravidloZDokladu";
import { PrijataUpravaKompaktna } from "@/components/faktero/PrijataUpravaKompaktna";
import { DatumPrijatiaInfo, DatumPrijatiaOtaznik } from "@/components/faktero/DatumPrijatiaInfo";
import { DatumDphOtaznik, DatumDphRozdiel, POPIS_DATUM_DPH } from "@/components/faktero/DatumDphInfo";
import {
  datumDphPoZmeneDodania,
  normalizujDatumDph,
  predvolenyDatumDph,
} from "@/lib/faktero/datum-dph";
import { VyberKvDph, usePredvyplnenieKv } from "@/components/faktero/VyberKvDph";
import { KV_PRIJATE } from "@/lib/faktero/kv-clenenie";
import { moznostiKv } from "@/lib/faktero/ciselnik-obrazok";
import { kvAutoPrijatej } from "@/lib/faktero/kv-auto";
import { typPrijatej } from "@/lib/faktero/pravidla-uctovania";
import { navrhyKodovFn } from "@/lib/faktero/zauctovanie.functions";
import { KodPohody } from "@/components/faktero/KodPohody";
import { VyberZoZoznamu } from "@/components/faktero/VyberZoZoznamu";
import type { MoznostKodu } from "@/lib/faktero/predkontacie";
import type { PolozkaK } from "@/components/faktero/DetailDokladuKompaktny";

import { dnesBratislava, posunDni } from "@/lib/faktero/datum-vystavenia";
import { FsKontrolaDodavatela } from "@/components/faktero/FsKontrolaDodavatela";
function today() {
  return dnesBratislava();
}
function addDays(iso: string, d: number) {
  return posunDni(iso, d);
}

/** Polia, ktorých zmena pri úprave vyžaduje novú kontrolu duplicity. */
function klucDuplicity(...v: unknown[]): string {
  return v
    .map((x, i) => (i === 3 ? (x == null || x === "" ? "" : Number(x).toFixed(2)) : String(x ?? "").trim()))
    .join("|");
}

/**
 * Formulár prijatej faktúry — ten istý na zaevidovanie aj na opravu.
 *
 * Bez úpravy sa preklep v sume dal opraviť len zmazaním a napísaním odznova,
 * čo je na účtovnom doklade zbytočne drsné.
 */
/** Druh prijatého dokladu vo formulári (`purchase_invoices.type`). */
type TypPrijatejFormulara = "regular" | "proforma" | "advance_payment";

export function PrijataFakturaForm({
  id,
  druh = "regular",
  kompaktne,
}: {
  id?: string;
  /** Predvolený druh dokladu pri zakladaní — zo zoznamu prijatých záloh. */
  druh?: TypPrijatejFormulara;
  /** Kompaktné rozloženie úpravy: vľavo náhľad dokladu, vpravo panel s poliami. */
  kompaktne?: boolean;
}) {
  const { t } = useT();
  const upravujeme = Boolean(id);
  const prepocitaj = useServerFn(prepocitajPrijatuFn);
  const hladajDuplicitu = useServerFn(ulozenaPrijataFn);
  // Tá istá faktúra už v evidencii je — upozornenie s odkazom nad tlačidlom Uložiť.
  const [duplicita, setDuplicita] = useState<UlozenaPrijata | null>(null);
  const [povodnyKluc, setPovodnyKluc] = useState<string | null>(null);
  const navigate = useNavigate();
  const [form, setForm] = useState({
    supplier_name: "",
    supplier_ico: "",
    supplier_dic: "",
    supplier_ic_dph: "",
    supplier_iban: "",
    variable_symbol: "",
    constant_symbol: "",
    specific_symbol: "",
    order_number: "",
    delivery_note_number: "",
    invoice_number: "",
    issue_date: today(),
    received_date: today(),
    due_date: addDays(today(), 14),
    amount_without_vat: "" as string,
    vat_amount: "" as string,
    amount_total: "" as string,
    currency: "EUR",
    payment_method: "prevod",
    note: "",
    job_id: "",
    vehicle_id: "",
    status: "received" as "draft" | "received" | "booked" | "paid" | "cancelled",
    /* Výkazy k DPH: kto daň platí, či si ju odpočítavame a čo doklad opravuje. */
    dph_rezim: "" as "" | "tuzemsko" | "samozdanenie" | "nadobudnutie" | "dovoz" | "bez_dane",
    delivery_date: "",
    /*
      Dátum daňovej povinnosti (`datum_dph`): nová faktúra ho má predvyplnený
      (DUZP, bez neho vystavenie; dobropis prijatie) a nasleduje tieto dátumy,
      kým ho človek nezmení. Pri úprave sa ukáže uložený — prázdny ostane
      prázdny (platí staré pravidlo), kým ho človek sám nevyplní.
    */
    datum_dph: today() as string,
    odpocet: true,
    opravuje_cislo: "",
    /*
      Zálohová faktúra od dodávateľa nie je daňový doklad — platí sa, ale daň
      prinesie až ostrá faktúra. Preto má vlastný typ a do výkazov nevstupuje.
    */
    /*
      advance_payment = daňový doklad k prijatej platbe (k zaplatenej zálohe):
      daňový doklad, ktorý sa neplatí — uloží sa ako zaplatený k dňu platby.
    */
    type: druh as TypPrijatejFormulara,
    /** Prijatá záloha, ktorú táto faktúra zúčtováva. */
    advance_invoice_id: "",
    /** Odpočet nezdanenej zálohy — vlastné pole, nie záporná DPH v rozpise (k úhrade = suma − záloha). */
    advance_amount: "" as string,
  });
  /*
    Nová faktúra dostane domácu menu firmy — česká firma predtým zakladala
    prijatú faktúru v eurách a koruny by výkaz prepočítal kurzom ČNB ako
    cudziu menu (1 000 Kč ako 1 000 € ≈ 24 000 Kč).
  */
  const menaFirmy = useMenaFirmy();
  const krajinaDane = useKrajinaDane();
  /*
    Neplatiteľ DPH (Patrik 17. 11.): daň si neodpočíta — faktúra bez odpočtu,
    rozpis DPH sa nepýta ani nekontroluje, zadáva sa len suma dokladu.
    Prenesenie (samozdanenie § 7 / § 7a) sa kontroluje ďalej.
  */
  const neplatitel = useNeplatitelDph();
  /*
    Rozpis DPH po sadzbách — jediné miesto, kde sa DPH zadáva (Patrik 13. 11.):
    sadzba len zo zákonných, DPH zo základu, „Bez DPH“ a „DPH“ sú súčty.
  */
  const [rozpis, setRozpis] = useState<RiadokRozpisu[]>([]);
  /** Krajina dodávateľa uloženej faktúry — zahraničný dodávateľ smie mať sadzby svojho štátu. */
  const [krajinaDodavatelaUlozena, setKrajinaDodavatelaUlozena] = useState<string | null>(null);
  /**
   * Zaokrúhlenie celkovej sumy (haliérové v CZK, centové): celkom = základ +
   * DPH + zaokrúhlenie. Tabuľka nemá vlastný stĺpec — pri načítaní sa odvodí
   * ako rozdiel uloženej sumy a základ + DPH.
   */
  const [zaokruhlenie, setZaokruhlenie] = useState(0);
  /** Uložené sumy, rozpis a dátumy — keď ich úprava nemení, DPH sa neposiela ani nekontroluje. */
  const [povodneDph, setPovodneDph] = useState<DphPoliaPrijatej | null>(null);
  useEffect(() => {
    if (upravujeme) return;
    setForm((f) =>
      f.currency === "EUR" && menaFirmy.kod !== "EUR" ? { ...f, currency: menaFirmy.kod } : f,
    );
  }, [menaFirmy.kod, upravujeme]);
  /** Nezúčtované prijaté zálohy toho istého dodávateľa. */
  const [zalohy, setZalohy] = useState<
    { id: string; invoice_number: string; amount_total: number; currency: string }[]
  >([]);
  const [file, setFile] = useState<File | null>(null);
  /*
    Dodávatelia z adresára (Kontakty → Dodávatelia). Výber doplní údaje
    dodávateľa; nový dodávateľ sa po uložení faktúry do adresára pridá sám.
  */
  const [dodavatelia, setDodavatelia] = useState<any[]>([]);
  const [adresaDodavatela, setAdresaDodavatela] = useState<Record<string, string | null> | null>(
    null,
  );
  const [pridatDoAdresara, setPridatDoAdresara] = useState(true);
  useEffect(() => {
    const cid = getActiveCompanyId();
    if (!cid) return;
    vsetkyRiadky((od, po) =>
      supabase
        .from("customers")
        .select("id, name, ico, dic, ic_dph, iban, street, city, zip, country, email")
        .eq("company_id", cid)
        .eq("dodavatel", true)
        .is("deleted_at", null)
        .order("id")
        .range(od, po),
    )
      .then((r) => setDodavatelia(r.sort((a: any, b: any) => a.name.localeCompare(b.name, "sk"))))
      .catch(() => setDodavatelia([]));
  }, []);
  const icoBezMedzier = form.supplier_ico.replace(/\s+/g, "");
  const znamyDodavatel = dodavatelia.find((d) =>
    icoBezMedzier
      ? String(d.ico ?? "").replace(/\s+/g, "") === icoBezMedzier
      : d.name.trim().toLowerCase() === form.supplier_name.trim().toLowerCase(),
  );
  function vyberDodavatela(idDodavatela: string) {
    const d = dodavatelia.find((x) => x.id === idDodavatela);
    if (!d) return;
    setForm((p) => ({
      ...p,
      supplier_name: d.name ?? "",
      supplier_ico: d.ico ?? "",
      supplier_dic: d.dic ?? "",
      supplier_ic_dph: d.ic_dph ?? "",
      supplier_iban: d.iban ?? p.supplier_iban,
    }));
    setAdresaDodavatela({
      supplier_street: d.street,
      supplier_city: d.city,
      supplier_zip: d.zip,
      supplier_country: d.country,
      supplier_email: d.email,
    });
  }

  /** Dodávateľ z novej faktúry do adresára — ak tam ešte nie je. Nezhodí uloženie faktúry. */
  async function ulozDodavatelaDoAdresara(cid: string) {
    if (!pridatDoAdresara || znamyDodavatel || !form.supplier_name.trim()) return;
    try {
      // Kontakt môže v adresári byť ako odberateľ — vtedy sa mu len pridá rola.
      if (icoBezMedzier) {
        const { data: uz } = await supabase
          .from("customers")
          .select("id")
          .eq("company_id", cid)
          .eq("ico", icoBezMedzier)
          .is("deleted_at", null)
          .limit(1);
        if (uz?.length) {
          await supabase.from("customers").update({ dodavatel: true }).eq("id", uz[0].id);
          return;
        }
      }
      await supabase.from("customers").insert({
        company_id: cid,
        name: form.supplier_name.trim(),
        ico: icoBezMedzier || null,
        dic: form.supplier_dic.trim() || null,
        ic_dph: form.supplier_ic_dph.trim() || null,
        iban: form.supplier_iban.replace(/\s+/g, "").toUpperCase() || null,
        odberatel: false,
        dodavatel: true,
      });
    } catch (e) {
      console.warn("[prijata] dodávateľ do adresára:", e);
    }
  }
  const [busy, setBusy] = useState(false);
  /*
    Id novej prijatej faktúry pre všetky pokusy o uloženie. Keď sa zápis
    podaril, ale odpoveď pre výpadok siete nedošla, ďalší klik by založil
    druhú — teraz nájde tú istú a len ju zosúladí s formulárom.
  */
  const idNovejRef = useRef<string | null>(null);
  const [nacitavam, setNacitavam] = useState(Boolean(id));
  /*
    Doklad, ktorý sa nenačítal. Bez tohto sa vykreslil prázdny formulár
    „Úprava prijatej faktúry" — chybová bublina zmizla, na obrazovke ostalo
    18 prázdnych polí a nič nenaznačovalo, že sa upravuje neexistujúci doklad.
  */
  const [nenajdene, setNenajdene] = useState(false);
  /** Príloha, ktorá je na faktúre už uložená — nová ju nahradí. */
  const [prilohaCesta, setPrilohaCesta] = useState<string | null>(null);
  const [prilohaMime, setPrilohaMime] = useState<string | null>(null);
  /** Kódy zaúčtovania a položky — len na čítanie (pravidlo z dokladu, kompaktná úprava). */
  const [kody, setKody] = useState({ predkontacia: "", clenenie: "", kv: "", kategoria: "" });
  const [polozkyDokladu, setPolozkyDokladu] = useState<PolozkaK[]>([]);
  /** Členenie KV, ako bolo uložené — úprava ho posiela len pri zmene (zámok odovzdaných). */
  const kvUlozeneRef = useRef<string>("");
  /** Členenie DPH, ako bolo uložené — úprava ho posiela len pri zmene (zámok odovzdaných). */
  const clenenieUlozeneRef = useRef<string>("");
  /*
    Ponuka členení DPH (číselník firmy, inak základné SK) a predvolené pre
    prijaté — pole je pri každej prijatej faktúre aj dobropise, nielen v detaile.
  */
  const nacitajNavrhyKodov = useServerFn(navrhyKodovFn);
  const [clenenia, setClenenia] = useState<{ moznosti: MoznostKodu[]; predvolene: string | null }>({
    moznosti: [],
    predvolene: null,
  });
  useEffect(() => {
    const cid = getActiveCompanyId();
    if (!cid) return;
    let zive = true;
    nacitajNavrhyKodov({ data: { company_id: cid, pre: "prijata" } })
      .then(
        (n: any) =>
          zive &&
          setClenenia({ moznosti: n?.clenenia ?? [], predvolene: n?.predvoleneClenenie ?? null }),
      )
      .catch(() => {});
    return () => {
      zive = false;
    };
  }, [nacitajNavrhyKodov]);
  const kvPredvyplnenie = usePredvyplnenieKv(getActiveCompanyId(), "prijata", {
    supplier_ico: form.supplier_ico.trim() || null,
    supplier_name: form.supplier_name.trim() || null,
    payment_method: form.payment_method || null,
    druh: "prijata",
    typ: typPrijatej(form.type, sumaZPola(form.amount_total || "0"), form.opravuje_cislo),
  });

  /*
    Faktúra v cudzej mene sa do priznania k DPH uvádza v domácej mene firmy
    (SK eurá kurzom ECB zo dňa pred dodaním, CZ koruny kurzom ČNB). Prepočet robí server hneď po uložení —
    inak by doklad vo výkazoch chýbal alebo by tam bol v cudzej sume.
  */
  async function doplnKurz(id: string) {
    // Či je mena domáca (SK eurá, CZ koruny), rozhodne server podľa krajiny firmy.
    if (!form.currency) return;
    try {
      await prepocitaj({ data: { id } });
    } catch {
      toast.warning(t("Kurz sa nepodarilo načítať — prepočet doplňte pred podaním DPH."));
    }
  }

  function set<K extends keyof typeof form>(k: K, v: (typeof form)[K]) {
    setForm((f) => ({ ...f, [k]: v }));
  }

  /*
    Predvolený dátum daňovej povinnosti z aktuálnych dátumov formulára.
    Pole ho nasleduje, kým ho človek ručne nezmení (`datumDphRucneRef`).
    Pri úprave prázdne pole prázdne aj ostane — nič sa nedopĺňa samo.
  */
  const predvolenyDph =
    predvolenyDatumDph(
      {
        issue_date: form.issue_date,
        delivery_date: form.delivery_date,
        received_date: form.received_date,
        opravuje_cislo: form.opravuje_cislo.trim() || null,
        amount_total: sumaZPola(form.amount_total || "0") || 0,
      },
      "prijata",
    ) ?? "";
  const predvolenyDphRef = useRef(predvolenyDph);
  const datumDphRucneRef = useRef(false);
  useEffect(() => {
    const stare = predvolenyDphRef.current;
    predvolenyDphRef.current = predvolenyDph;
    if (stare === predvolenyDph || datumDphRucneRef.current) return;
    setForm((f) => {
      // Uložená faktúra bez dátumu daňovej povinnosti: pole sa samo nevypĺňa.
      if (upravujeme && !f.datum_dph) return f;
      const nove = datumDphPoZmeneDodania(f.datum_dph, stare, predvolenyDph);
      return nove === f.datum_dph ? f : { ...f, datum_dph: nove };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [predvolenyDph]);

  useEffect(() => {
    if (!id) return;
    let zrusene = false;
    (async () => {
      const { data, error } = await supabase
        .from("purchase_invoices")
        .select("*")
        .eq("id", id)
        .maybeSingle();
      if (zrusene) return;
      if (error || !data) {
        toast.error(t("Prijatú faktúru sa nepodarilo načítať."));
        setNenajdene(true);
        setNacitavam(false);
        return;
      }
      // Kľúč faktúry pri načítaní — otázka na duplicitu len keď sa zmení.
      // Načítané dátumy nie sú „zmena dodania“ — pole sa podľa nich neposúva.
      predvolenyDphRef.current =
        predvolenyDatumDph(
          {
            issue_date: data.issue_date,
            delivery_date: data.delivery_date,
            received_date: data.received_date,
            opravuje_cislo: data.opravuje_cislo,
            amount_total: data.amount_total,
          },
          "prijata",
        ) ?? "";
      setPovodnyKluc(
        klucDuplicity(
          data.invoice_number,
          data.supplier_ico,
          data.supplier_name,
          data.amount_total,
          data.issue_date,
          data.type,
        ),
      );
      setForm({
        supplier_name: data.supplier_name ?? "",
        supplier_ico: data.supplier_ico ?? "",
        supplier_dic: data.supplier_dic ?? "",
        supplier_ic_dph: data.supplier_ic_dph ?? "",
        supplier_iban: data.supplier_iban ?? "",
        variable_symbol: data.variable_symbol ?? "",
        constant_symbol: (data as any).constant_symbol ?? "",
        specific_symbol: (data as any).specific_symbol ?? "",
        order_number: (data as any).order_number ?? "",
        delivery_note_number: (data as any).delivery_note_number ?? "",
        invoice_number: data.invoice_number ?? "",
        issue_date: data.issue_date ?? today(),
        received_date: data.received_date ?? today(),
        due_date: data.due_date ?? today(),
        amount_without_vat:
          data.amount_without_vat != null ? formatujCislo(data.amount_without_vat, 2, 2) : "",
        vat_amount: data.vat_amount != null ? formatujCislo(data.vat_amount, 2, 2) : "",
        amount_total: data.amount_total != null ? formatujCislo(data.amount_total, 2, 2) : "",
        currency: data.currency ?? "EUR",
        payment_method: data.payment_method ?? "prevod",
        note: data.note ?? "",
        job_id: data.job_id ?? "",
        vehicle_id: (data as any).vehicle_id ?? "",
        /*
          Koncept z objednávky u dodávateľa (bez čísla, položky s väzbou na
          objednávku) sa dopĺňa práve preto, aby sa z neho stala prijatá
          faktúra — stav sa predvolí na Prijaté, človek ho môže vrátiť.
        */
        status: (data.status === "draft" &&
        !String(data.invoice_number ?? "").trim() &&
        Array.isArray(data.items) &&
        (data.items as any[]).some((p) => p?.purchase_order_item_id)
          ? "received"
          : (data.status ?? "received")) as typeof form.status,
        dph_rezim: (data.dph_rezim ?? "") as typeof form.dph_rezim,
        delivery_date: data.delivery_date ?? "",
        datum_dph: normalizujDatumDph((data as any).datum_dph) ?? "",
        odpocet: data.odpocet !== false,
        opravuje_cislo: data.opravuje_cislo ?? "",
        type: ((data as any).type ?? "regular") as TypPrijatejFormulara,
        advance_invoice_id: (data as any).advance_invoice_id ?? "",
        advance_amount:
          (data as any).advance_amount != null
            ? formatujCislo(Math.abs(Number((data as any).advance_amount)), 2, 2)
            : "",
      });
      setPrilohaCesta(data.file_path ?? null);
      setPrilohaMime(data.file_mime ?? null);
      setKody({
        predkontacia: (data as any).pohoda_predkontacia ?? "",
        clenenie: (data as any).pohoda_clenenie_dph ?? "",
        kv: (data as any).kv_clenenie ?? "",
        kategoria: (data as any).category ?? "",
      });
      kvUlozeneRef.current = (data as any).kv_clenenie ?? "";
      clenenieUlozeneRef.current = (data as any).pohoda_clenenie_dph ?? "";
      setPolozkyDokladu(Array.isArray(data.items) ? (data.items as PolozkaK[]) : []);
      {
        // Jedna uložená sadzba nasleduje hlavičku (tú mohol človek meniť aj inde).
        const pole = Array.isArray((data as any).vat_breakdown) ? ((data as any).vat_breakdown as any[]) : [];
        const r0 = rozpisZDokladu({
          vat_breakdown: pole.length === 1 ? null : pole,
          vat_rate: pole.length === 1 ? (pole[0]?.sadzba ?? pole[0]?.rate) : null,
          zaklad: data.amount_without_vat,
          dph: data.vat_amount,
        });
        if (pole.length === 1 && r0[0]) {
          if (pole[0]?.vat_category) r0[0].vat_category = String(pole[0].vat_category);
          if (pole[0]?.pdp === true) r0[0].pdp = true;
        }
        // Ručne potvrdená DPH (príznak dokladu) — riadky sa označia, pole sa znova nepýta.
        const r = rozpisSRucnouDph(r0, data as any, Array.isArray(data.items) ? data.items.length || undefined : undefined);
        setRozpis(r);
        setKrajinaDodavatelaUlozena((data as any).supplier_country ?? null);
        setZaokruhlenie(
          pociatocneZaokruhlenie(data.amount_total, data.amount_without_vat, data.vat_amount, data.currency),
        );
        setPovodneDph({
          amount_without_vat: data.amount_without_vat ?? null,
          vat_amount: data.vat_amount ?? null,
          amount_total: data.amount_total ?? null,
          rozpis: r,
          delivery_date: data.delivery_date ?? null,
          issue_date: data.issue_date ?? null,
          currency: data.currency ?? "EUR",
          supplier_country: (data as any).supplier_country ?? null,
          supplier_ic_dph: data.supplier_ic_dph ?? null,
          type: (data as any).type ?? "regular",
          status: data.status ?? null,
        });
      }
      setNacitavam(false);
    })();
    return () => {
      zrusene = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  /*
    Nezúčtované zálohy toho istého dodávateľa. Hľadá sa podľa IČO, a keď ho
    dodávateľ nemá vyplnené, podľa názvu — inak by sa ponúkali zálohy od
    cudzích firiem.
  */
  useEffect(() => {
    const cid = getActiveCompanyId();
    const ico = form.supplier_ico.trim();
    const nazov = form.supplier_name.trim();
    if (!cid || (form.type !== "regular" && form.type !== "advance_payment") || (!ico && !nazov)) {
      setZalohy([]);
      return;
    }
    let zrusene = false;
    const casovac = setTimeout(async () => {
      let q = supabase
        .from("purchase_invoices")
        .select("id, invoice_number, amount_total, currency")
        .eq("company_id", cid)
        .eq("type", "proforma")
        .is("deleted_at", null)
        .order("issue_date", { ascending: false })
        .limit(20);
      q = ico ? q.eq("supplier_ico", ico) : q.ilike("supplier_name", nazov);
      const { data: proformy } = await q;
      if (zrusene) return;
      const ids = (proformy ?? []).map((z: any) => z.id);
      /* Záloha, ktorú už niekto zúčtoval, sa druhýkrát ponúkať nemá. */
      const { data: pouzite } = ids.length
        ? await supabase
            .from("purchase_invoices")
            .select("id, type, advance_invoice_id")
            .eq("company_id", cid)
            .is("deleted_at", null)
            .in("advance_invoice_id", ids)
        : { data: [] as any[] };
      if (zrusene) return;
      /*
        Faktúre sa ponúka záloha, ktorú ešte nezúčtovala iná faktúra (daňový
        doklad k platbe ju nezúčtováva); daňovému dokladu záloha bez iného
        daňového dokladu.
      */
      const danovy = form.type === "advance_payment";
      const ine = (pouzite ?? []).filter((r: any) => r.id !== id);
      const obsadene = new Set(
        ine.filter((r: any) => (danovy ? jePrijatyDanovyDoklad(r) : obsadzujeZalohu(r))).map((r: any) => r.advance_invoice_id),
      );
      setZalohy(
        (proformy ?? [])
          .filter((z: any) => !obsadene.has(z.id) || z.id === form.advance_invoice_id)
          .map((z: any) => ({
            id: z.id,
            invoice_number: z.invoice_number,
            amount_total: Number(z.amount_total ?? 0),
            currency: z.currency ?? "EUR",
          })),
      );
    }, 400);
    return () => {
      zrusene = true;
      clearTimeout(casovac);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.supplier_ico, form.supplier_name, form.type]);

  /* Nová faktúra začína jedným riadkom v základnej sadzbe krajiny firmy. */
  const sadzbyRozpisu = sadzbyNaVyber(
    krajinaDane,
    form.delivery_date || form.issue_date || null,
    adresaDodavatela?.supplier_country ?? krajinaDodavatelaUlozena,
  );
  useEffect(() => {
    if (nacitavam) return;
    const prazdny = rozpis.length === 1 && !rozpis[0]!.zaklad && !rozpis[0]!.dph;
    // Prázdny riadok nasleduje krajinu firmy (CZ 21 %), kým sa do neho nepísalo.
    if (rozpis.length && !(prazdny && !sadzbyRozpisu.includes(rozpis[0]!.sadzba))) return;
    setRozpis([{ sadzba: sadzbyRozpisu[0] ?? 0, zaklad: 0, dph: 0, vat_category: "standard" }]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nacitavam, rozpis.length, sadzbyRozpisu.join(",")]);
  /* Hlavička je súčet rozpisu. */
  function zmenRozpis(r: RiadokRozpisu[]) {
    setRozpis(r);
    const s = suctyRozpisu(r);
    setForm((f) => ({
      ...f,
      amount_without_vat: formatujCislo(s.zaklad, 2, 2),
      vat_amount: formatujCislo(s.dph, 2, 2),
    }));
  }

  // Celkom = základ + DPH + zaokrúhlenie (haliérové/centové).
  useEffect(() => {
    const net = sumaZPola(form.amount_without_vat || "0");
    const vat = sumaZPola(form.vat_amount || "0");
    if (!isNaN(net) || !isNaN(vat)) {
      const total = celkomSoZaokruhlenim(isNaN(net) ? 0 : net, isNaN(vat) ? 0 : vat, zaokruhlenie);
      set("amount_total", formatujCislo(total, 2, 2));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.amount_without_vat, form.vat_amount, zaokruhlenie]);

  /*
    Sadzba DPH / súčet podľa sadzieb voči sume dokladu (Patrik 6. 11.): pri
    nesúlade upozornenie pri sumách a pri uložení „Pokračovať aj tak / Opraviť“.
    Potvrdený nesúlad sa zapíše (`rozpis_dph_potvrdeny`) a znova sa nehlási.
  */
  /*
    Pravidlo DPH (Patrik 13. 11.): zákonná sadzba, DPH zo základu, súčty =
    hlavička — `skontrolujDph`, to isté stráži databáza. Zálohová faktúra
    (nie je daňový doklad) a koncept sa nekontrolujú, ako v spúšťači.
  */
  const krajinaDodavatela = adresaDodavatela?.supplier_country ?? krajinaDodavatelaUlozena;
  /*
    Úprava, ktorá sumy, rozpis, dátumy, menu ani dodávateľa nemení (splatnosť,
    poznámka…), sa nekontroluje a sumy neposiela — ako spúšťač. Inak sa
    starú faktúru so zmiešanou hlavičkou nedalo uložiť vôbec.
  */
  const poloziekDokladu = polozkyDokladu.length || undefined;
  const kontrolaRozpisu = (riadky: RiadokRozpisu[]) =>
    kontrolaUlozeniaPrijatej({
      povodne: upravujeme ? povodneDph : null,
      aktualne: {
        amount_without_vat: sumaZPola(form.amount_without_vat || "0") || 0,
        vat_amount: sumaZPola(form.vat_amount || "0") || 0,
        amount_total: sumaZPola(form.amount_total || "0") || 0,
        rozpis: riadky,
        delivery_date: form.delivery_date || null,
        issue_date: form.issue_date || null,
        currency: form.currency,
        supplier_country: krajinaDodavatela,
        supplier_ic_dph: form.supplier_ic_dph.trim() || null,
        type: form.type,
        status: form.status,
      },
      zaokruhlenie,
      krajina: krajinaDane,
      poloziek: poloziekDokladu,
    });
  const kontrolaPrijatej = kontrolaRozpisu(rozpis);
  const bezRozpisu = bezKontrolyRozpisuDph(neplatitel, prijataVPreneseni({ dph_rezim: form.dph_rezim }));
  const sadzbyPrijatej = {
    kontrola: bezRozpisu ? { ...kontrolaPrijatej, ok: true, chyby: [] } : kontrolaPrijatej,
  };
  /* DPH mimo zaokrúhlenia, ktorú ešte nikto nepotvrdil — nie je chyba, uloženie sa opýta (Patrik 8. 12.). */
  const rucnaNaPotvrdenie = lenNepotvrdenaRucnaDph(sadzbyPrijatej.kontrola);
  const dobropisPrijatej =
    Boolean(form.opravuje_cislo.trim()) || (sumaZPola(form.amount_total || "0") || 0) < 0;
  const historickeRozpisu = historickeSadzbyNaVyber(krajinaDane, krajinaDodavatela);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const cid = getActiveCompanyId();
    if (!cid) return toast.error(t("Vyberte firmu."));
    if (!form.supplier_name.trim()) return toast.error(t("Zadajte dodávateľa."));
    // Splatnosť pred vystavením je takmer vždy preklep v roku či mesiaci.
    if (form.due_date && form.issue_date && form.due_date < form.issue_date)
      return toast.error(t("Splatnosť je skôr ako dátum vystavenia — skontrolujte dátumy."));
    /*
      DPH ručne podľa dokladu (Patrik 8. 12.): riadky s DPH mimo zaokrúhlenia,
      ktoré človek v poli ešte nepotvrdil, sa opýtajú naraz; „Späť“ = neukladať.
    */
    let rozpisNaUlozenie = rozpis;
    let kontrolaNaUlozenie = sadzbyPrijatej.kontrola;
    if (!bezRozpisu && kontrolaPrijatej.zmena && form.type !== "proforma") {
      const potvrdene = await potvrdOdchylkyPredUlozenim(rozpis, t, form.currency, poloziekDokladu);
      if (!potvrdene) return;
      rozpisNaUlozenie = potvrdene;
      kontrolaNaUlozenie = kontrolaRozpisu(potvrdene);
      setRozpis(potvrdene);
    }
    // Nesediaci rozpis DPH sa neuloží (Patrik 13. 11.) — okno povie, čo nesedí.
    if (!kontrolaNaUlozenie.ok) {
      await potvrdNesuladRozpisu(kontrolaNaUlozenie, t);
      return;
    }
    const zalohaSuma = Math.abs(sumaZPola(form.advance_amount || "0") || 0);
    /*
      Faktúra bez čísla (Patrik 18. 11.): číslo doplní variabilný symbol; bez
      oboch sa po potvrdení uloží bez čísla.
    */
    const cisloFaktury = cisloPrijatejNaUlozenie(form.invoice_number, form.variable_symbol);
    if (
      !cisloFaktury &&
      !(await potvrd(t("Faktúra nemá číslo. Uložiť ju bez čísla?"), {
        potvrdit: t("Uložiť bez čísla"),
        zrusit: t("Späť"),
      }))
    )
      return;
    /*
      Dodávateľ = vlastná firma — vydaný doklad omylom medzi prijatými
      (BÝVAJLEPŠIE DDP20260003, FAK-673). Uloží sa len vedome.
    */
    {
      const { data: firma } = await supabase.from("companies").select("ico, dic, ic_dph").eq("id", cid).maybeSingle();
      if (
        jeVlastnyDodavatel(
          { ico: form.supplier_ico, dic: form.supplier_dic, ic_dph: form.supplier_ic_dph },
          firma,
        ) &&
        !(await potvrd(t(TEXT_VLASTNY_DOKLAD) + "\n" + t("Naozaj ho uložiť medzi prijaté faktúry?"), {
          potvrdit: t("Aj tak uložiť ako prijatý"),
          zrusit: t("Späť"),
          nebezpecne: true,
        }))
      )
        return;
    }

    setBusy(true);
    try {
      let cielId: string | null = id ?? null;
      if (!cielId) {
        idNovejRef.current ??= crypto.randomUUID();
        const { data: uz, error: eUz } = await supabase
          .from("purchase_invoices")
          .select("id")
          .eq("id", idNovejRef.current)
          .maybeSingle();
        if (eUz) throw eUz;
        if (uz) cielId = uz.id;
      }
      /*
        Tá istá faktúra už v evidencii je (prišla mailom, zadal ju niekto iný)?
        Druhýkrát by bola náklad, odpočet DPH aj platba — neuloží sa vôbec.
        Rovnaké číslo s inou sumou či z iného roka (dodávateľ čísla opakuje)
        sa uloží po potvrdení. Pri úprave sa pýta, len keď sa zmenilo číslo,
        dodávateľ, suma, dátum alebo typ (duplicita-zauctovania.ts).
      */
      const suma = sumaZPola(form.amount_total || "0") || 0;
      const kluc = klucDuplicity(
        cisloFaktury,
        form.supplier_ico,
        form.supplier_name,
        suma,
        form.issue_date,
        form.type,
      );
      setDuplicita(null);
      const dup =
        (id && kluc === povodnyKluc) || (cielId && !id)
          ? null
          : await hladajDuplicitu({
              data: {
                company_id: cid,
                invoice_number: cisloFaktury,
                supplier_ico: form.supplier_ico.trim() || null,
                supplier_name: form.supplier_name.trim(),
                amount_total: suma,
                currency: form.currency || null,
                issue_date: form.issue_date || null,
                type: form.type || "regular",
                opravuje_cislo: form.opravuje_cislo.trim() || null,
                vylucit_id: cielId,
              },
            }).catch(() => null);
      if (dup?.blok) {
        setDuplicita({ ...dup.blok, blok: true });
        toast.error(t("Táto faktúra už je v evidencii: {popis}", { popis: dup.blok.popis }), {
          action: {
            label: t("Otvoriť"),
            onClick: () => navigate({ to: "/prijate-faktury/$id", params: { id: dup.blok!.id } }),
          },
        });
        setBusy(false);
        return;
      }
      if (
        dup?.mozna &&
        !(await potvrd(t(dup.mozna.text), {
          potvrdit: t("Nie je duplicita – uložiť"),
          zrusit: t("Späť"),
          nebezpecne: true,
        }))
      ) {
        setBusy(false);
        return;
      }
      const { data: user } = await supabase.auth.getUser();
      // Optional PDF upload first
      let file_path: string | null = null;
      let file_mime: string | null = null;
      let file_size: number | null = null;
      if (file) {
        const ext = file.name.split(".").pop() ?? "bin";
        const path = `${cid}/${crypto.randomUUID()}.${ext}`;
        const up = await supabase.storage
          .from("purchase-invoices")
          .upload(path, file, { contentType: file.type, upsert: false });
        if (up.error) throw new Error(t("Upload PDF zlyhal: {chyba}", { chyba: up.error.message }));
        file_path = path;
        file_mime = file.type || null;
        file_size = file.size;
      }

      const payload = {
        company_id: cid,
        created_by: user.user?.id ?? null,
        source: "rucne",
        supplier_name: form.supplier_name.trim(),
        supplier_ico: form.supplier_ico.trim() || null,
        supplier_dic: form.supplier_dic.trim() || null,
        supplier_ic_dph: form.supplier_ic_dph.trim() || null,
        // IBAN bez medzier, aby sa dal rovno použiť v platobnom príkaze.
        supplier_iban: form.supplier_iban.replace(/\s+/g, "").toUpperCase() || null,
        // Bez VS sa vezme číslo faktúry, keď je celé z číslic (tak ho dáva väčšina dodávateľov).
        variable_symbol: vsPrijatejNaUlozenie(form.variable_symbol, cisloFaktury),
        constant_symbol: form.constant_symbol.trim() || null,
        specific_symbol: form.specific_symbol.trim() || null,
        order_number: form.order_number.trim() || null,
        delivery_note_number: form.delivery_note_number.trim() || null,
        invoice_number: cisloFaktury,
        issue_date: form.issue_date,
        received_date: form.received_date,
        // Daňový doklad k platbe sa neplatí — splatnosť = vystavenie, aby nikde nesvietil po splatnosti.
        due_date: form.type === "advance_payment" ? form.issue_date : form.due_date,
        amount_without_vat: sumaZPola(form.amount_without_vat || "0") || 0,
        vat_amount: sumaZPola(form.vat_amount || "0") || 0,
        amount_total: sumaZPola(form.amount_total || "0") || 0,
        vat_breakdown: rozpisNaUlozenie.length
          ? rozpisNaUlozenie.map((r) => ({
              sadzba: r.sadzba,
              zaklad: r.zaklad,
              dph: r.dph,
              ...(r.vat_category ? { vat_category: r.vat_category } : {}),
              ...(r.pdp ? { pdp: true } : {}),
              ...(r.dph_rucne ? { dph_rucne: true } : {}),
            }))
          : null,
        // Príznak ručnej DPH (kto/kedy/odchýlku doplní spúšťač); rozpis bez nej ho zruší.
        ...stlpceRucnejDphKlienta(rozpisNaUlozenie, poloziekDokladu),
        advance_amount: form.type === "regular" && zalohaSuma ? zalohaSuma : null,
        currency: form.currency,
        payment_method: form.payment_method || null,
        note: form.note || null,
        job_id: form.job_id || null,
        vehicle_id: form.vehicle_id || null,
        // Daňový doklad k platbe: záloha je zaplatená — doklad je uhradený dňom prijatia platby (DUZP).
        status: form.type === "advance_payment" ? ("paid" as const) : form.status,
        ...(form.type === "advance_payment"
          ? { payment_date: form.delivery_date || form.issue_date }
          : {}),
        dph_rezim: form.dph_rezim || null,
        // Zálohová faktúra nie je daňový doklad — dátum daňovej povinnosti nemá.
        datum_dph: form.type === "proforma" ? null : normalizujDatumDph(form.datum_dph),
        delivery_date: form.type === "advance_payment" ? form.delivery_date || form.issue_date : form.delivery_date || null,
        // Zo zálohovej faktúry sa daň neodpočítava a výkazy ju nevidia.
        // Neplatiteľ si daň neodpočíta nikdy (databáza to stráži aj sama).
        odpocet: form.type === "proforma" || neplatitel ? false : form.odpocet,
        opravuje_cislo: form.opravuje_cislo.trim() || null,
        type: form.type,
        // Prázdne = automaticky (alebo z pravidla — doplní ho spúšťač v databáze).
        kv_clenenie: form.type === "proforma" ? null : kody.kv || null,
        // Prázdne = predvolené (alebo z pravidla — doplní ho spúšťač v databáze).
        pohoda_clenenie_dph: form.type === "proforma" ? null : kody.clenenie.trim() || null,
        advance_invoice_id:
          (form.type === "regular" || form.type === "advance_payment") && form.advance_invoice_id
            ? form.advance_invoice_id
            : null,
        file_path,
        file_mime,
        file_size,
      };
      if (cielId) {
        // Autora ani firmu úprava nemení; nová príloha sa doplní, len keď je.
        const { created_by, company_id, ...zmeny } = payload;
        const uprava: Record<string, unknown> = { ...zmeny };
        if ((kody.kv || "") === (kvUlozeneRef.current || "")) delete uprava.kv_clenenie;
        if (kody.clenenie.trim() === (clenenieUlozeneRef.current || "").trim())
          delete uprava.pohoda_clenenie_dph;
        if (!file) {
          delete uprava.file_path;
          delete uprava.file_mime;
          delete uprava.file_size;
        }
        // DPH sa nemenila — sumy ani rozpis neposielaj (staré dáta ostanú, ako sú).
        if (!kontrolaPrijatej.zmena) {
          delete uprava.amount_without_vat;
          delete uprava.vat_amount;
          delete uprava.amount_total;
          delete uprava.vat_breakdown;
          // Rozpis sa neposiela — príznak ručnej DPH ostáva, ako je.
          delete uprava.dph_rucne_potvrdene_at;
          delete uprava.dph_rucne_potvrdil;
          delete uprava.dph_rucna_odchylka;
        }
        const { error } = await supabase
          .from("purchase_invoices")
          .update(uprava as never)
          .eq("id", cielId);
        if (error) throw error;
        if (!id) await ulozDodavatelaDoAdresara(cid);
        await doplnKurz(cielId);
        idNovejRef.current = null;
        toast.success(id ? t("Zmeny sú uložené") : t("Prijatá faktúra bola uložená"));
        navigate({ to: "/prijate-faktury/$id", params: { id: cielId } });
        return;
      }
      const { data, error } = await supabase
        .from("purchase_invoices")
        .insert({
          ...(znamyDodavatel && adresaDodavatela ? adresaDodavatela : {}),
          ...payload,
          id: idNovejRef.current ?? undefined,
        })
        .select("id")
        .single();
      if (error) throw error;
      await ulozDodavatelaDoAdresara(cid);
      await doplnKurz(data!.id);
      idNovejRef.current = null;
      toast.success(t("Prijatá faktúra bola uložená"));
      navigate({ to: "/prijate-faktury/$id", params: { id: data!.id } });
    } catch (e: any) {
      // Spúšťač v databáze našiel tú istú faktúru (napr. súbežné uloženie).
      const uz = rozlozChybuPrijatej(e?.message);
      if (uz) {
        setDuplicita({ id: uz.id, popis: uz.popis, blok: true });
        toast.error(t("Táto faktúra už je v evidencii: {popis}", { popis: uz.popis }), {
          action: uz.id
            ? { label: t("Otvoriť"), onClick: () => navigate({ to: "/prijate-faktury/$id", params: { id: uz.id! } }) }
            : undefined,
        });
        return;
      }
      // Databáza (spúšťač FAKTERO_DPH) odmietla DPH mimo zákonných sadzieb — povedz prečo.
      const dph = hlaskaSpustacaDph(e);
      if (dph) {
        toast.error(dph);
        return;
      }
      const { friendlyError } = await import("@/lib/faktero/plan-error");
      toast.error(t(friendlyError(e, "Uloženie zlyhalo")));
    } finally {
      setBusy(false);
    }
  }

  if (nacitavam) {
    return (
      <PageBody>
        <div className="text-sm text-muted-foreground">{t("Načítavam…")}</div>
      </PageBody>
    );
  }

  if (nenajdene) {
    return (
      <>
        <PageHeader title={t("Prijatá faktúra sa nenašla")} />
        <PageBody>
          <div className="rounded-md border border-border p-6 text-sm text-muted-foreground">
            {t("Doklad neexistuje alebo patrí inej firme.")}{" "}
            <Link to="/prijate-faktury" className="text-primary hover:underline">
              {t("Späť na prijaté faktúry")}
            </Link>
          </div>
        </PageBody>
      </>
    );
  }

  // Zelená fajka pri sumách a IBAN-e v kompaktnom rozložení.
  const sumaSedi = (() => {
    const z = sumaZPola(form.amount_without_vat || "0");
    const d = sumaZPola(form.vat_amount || "0");
    const c = sumaZPola(form.amount_total || "0");
    return Number.isFinite(c) && c !== 0 && Math.abs((z || 0) + (d || 0) - c) < 0.015;
  })();
  const ibanOk = Boolean(form.supplier_iban.trim() && upravIban(form.supplier_iban));

  /*
    Polia formulára sú raz — klasické rozloženie ich skladá do štyroch kariet,
    kompaktné do úzkeho panelu vedľa náhľadu dokladu (ako Nespracované).
  */
  const moznostiZaloh = [
    { value: "", label: t("— žiadnu —") },
    ...zalohy.map((z) => ({
      value: z.id,
      label: `${z.invoice_number} · ${formatujMenu(z.amount_total, z.currency)}`,
    })),
  ];
  const poliaDodavatela = (
    <>
      {dodavatelia.length > 0 && (
        <Field label="Z adresára dodávateľov">
          <VyberZoZoznamu
            ariaLabel={t("Z adresára dodávateľov")}
            sPreklepom
            value={znamyDodavatel?.id ?? ""}
            onChange={vyberDodavatela}
            className="input"
            moznosti={[
              { value: "", label: t("— vybrať dodávateľa —") },
              ...dodavatelia.map((d) => ({
                value: d.id,
                label: d.name,
                popis: d.ico ? t("IČO {ico}", { ico: d.ico }) : null,
              })),
            ]}
          />
        </Field>
      )}
      {/* Bez výberu z adresára je názov sám na riadku — IČO pod ním má celý riadok. */}
      <Field label="Názov *" className={dodavatelia.length > 0 ? undefined : "col-span-full"}>
        <input
          required
          value={form.supplier_name}
          onChange={(e) => set("supplier_name", e.target.value)}
          className="input"
        />
      </Field>
      {/* IČO s tlačidlom na celom riadku (min. 14 rem), DIČ a IČ DPH pod ním (Tony 30. 12. 2026).
          Úzky stĺpec (Kompaktné rozloženie, mobil): tlačidlo radšej pod pole, než aby sa IČO orezalo. */}
      <Field label="IČO" ramcek className="col-span-full">
        <div className="flex max-w-xl flex-wrap -space-x-px items-start">
          <input
            value={form.supplier_ico}
            onChange={(e) => set("supplier_ico", e.target.value)}
            className="input min-w-[min(14rem,100%)] flex-1 rounded-l-md focus:z-10"
          />
          <IcoLookupButton
            ico={form.supplier_ico}
            krajina={krajinaDodavatela}
            aktualne={{ name: form.supplier_name, dic: form.supplier_dic, ic_dph: form.supplier_ic_dph }}
            onResult={(r, { auto }) => {
              // Register len dopĺňa prázdne; prepíše až „Prevziať z registra“ (Tony 18. 12. 2026).
              const prazdne = (v: unknown) => !String(v ?? "").trim();
              if (r.name && (!auto || prazdne(form.supplier_name))) set("supplier_name", r.name);
              if (r.dic && (!auto || prazdne(form.supplier_dic))) set("supplier_dic", r.dic);
              if (r.ic_dph && (!auto || prazdne(form.supplier_ic_dph))) set("supplier_ic_dph", r.ic_dph);
            }}
          />
        </div>
      </Field>
      <Field label="DIČ">
        <input
          value={form.supplier_dic}
          onChange={(e) => set("supplier_dic", e.target.value)}
          className="input"
        />
      </Field>
      <Field label="IČ DPH">
        <input
          value={form.supplier_ic_dph}
          onChange={(e) => set("supplier_ic_dph", e.target.value)}
          className="input"
        />
      </Field>
      <Field label="IBAN dodávateľa">
        <input
          value={form.supplier_iban}
          onChange={(e) => set("supplier_iban", e.target.value)}
          placeholder="SK00 0000 0000 0000 0000 0000"
          className="input font-mono"
        />
      </Field>
      <OverenieRegistraCz
        dic={form.supplier_dic}
        icDph={form.supplier_ic_dph}
        iban={form.supplier_iban}
      />
      {/* Zoznamy FS: účet nezverejnený (§ 69 ods. 14 ZDPH), rizikový dodávateľ. */}
      <FsKontrolaDodavatela
        className="sm:col-span-2"
        dodavatel={{
          supplier_ico: form.supplier_ico,
          supplier_dic: form.supplier_dic,
          supplier_ic_dph: form.supplier_ic_dph,
          supplier_name: form.supplier_name,
          supplier_zip: adresaDodavatela?.supplier_zip ?? null,
          supplier_country: adresaDodavatela?.supplier_country ?? krajinaDodavatelaUlozena,
        }}
        iban={form.supplier_iban}
        datum={form.delivery_date || form.issue_date}
      />
      {!upravujeme && !znamyDodavatel && form.supplier_name.trim() && (
        <label className="flex items-start gap-2 text-sm sm:col-span-2">
          <input
            type="checkbox"
            className="mt-0.5"
            checked={pridatDoAdresara}
            onChange={(e) => setPridatDoAdresara(e.target.checked)}
          />
          <span>
            {t("Uložiť dodávateľa do adresára")}
            <span className="block text-xs text-muted-foreground">
              {t("Nabudúce ho vyberiete zo zoznamu a údaje sa doplnia samy.")}
            </span>
          </span>
        </label>
      )}
    </>
  );
  const poliaPlatby = (
    <>
      <Field label="Variabilný symbol">
        <input
          value={form.variable_symbol}
          onChange={(e) => set("variable_symbol", e.target.value)}
          placeholder={vsZCislaPrijatej(form.invoice_number) || t("napr. 20260112")}
          className="input"
        />
      </Field>
      <Field label="Konštantný symbol">
        <input
          value={form.constant_symbol}
          onChange={(e) => set("constant_symbol", e.target.value)}
          inputMode="numeric"
          maxLength={4}
          className="input"
        />
      </Field>
      <Field label="Špecifický symbol">
        <input
          value={form.specific_symbol}
          onChange={(e) => set("specific_symbol", e.target.value)}
          inputMode="numeric"
          maxLength={10}
          className="input"
        />
      </Field>
      <Field label="Číslo objednávky">
        <input
          value={form.order_number}
          onChange={(e) => set("order_number", e.target.value)}
          className="input"
        />
      </Field>
      <Field label="Číslo dodacieho listu">
        <input
          value={form.delivery_note_number}
          onChange={(e) => set("delivery_note_number", e.target.value)}
          className="input"
        />
      </Field>
    </>
  );
  const poliaFaktury = (
    <>
      <Field label="Druh dokladu">
        <select
          value={form.type}
          onChange={(e) => set("type", e.target.value as TypPrijatejFormulara)}
          className="input"
        >
          <option value="regular">{t("Prijatá faktúra (daňový doklad)")}</option>
          <option value="proforma">{t("Prijatá zálohová faktúra")}</option>
          <option value="advance_payment">{t("Daňový doklad k poskytnutej platbe")}</option>
        </select>
        {form.type === "advance_payment" && (
          <span className="mt-1 block text-xs text-muted-foreground">
            {t("K zaplatenej zálohe — neplatí sa, DPH sa z neho odpočíta.")}
          </span>
        )}
        {form.type === "proforma" && (
          <span className="mt-1 block text-xs text-muted-foreground">
            {t("Do výkazov k DPH nevstupuje. Daň si odpočítate až z ostrej faktúry.")}
          </span>
        )}
      </Field>
      {form.type === "advance_payment" && (
        <Field label="K prijatej zálohovej faktúre">
          <VyberZoZoznamu
            ariaLabel={t("K prijatej zálohovej faktúre")}
            value={form.advance_invoice_id}
            onChange={(v) => set("advance_invoice_id", v)}
            className="input"
            moznosti={moznostiZaloh}
          />
        </Field>
      )}
      {form.type === "regular" && zalohy.length > 0 && (
        <Field label="Zúčtováva prijatú zálohu">
          <VyberZoZoznamu
            ariaLabel={t("Zúčtováva prijatú zálohu")}
            value={form.advance_invoice_id}
            onChange={(v) => {
              set("advance_invoice_id", v);
              // Odpočet zálohy sa predvyplní sumou zálohy (dá sa prepísať, napr. pri čiastočnom zúčtovaní).
              const z = zalohy.find((x) => x.id === v);
              if (z && !form.advance_amount.trim()) set("advance_amount", formatujCislo(z.amount_total, 2, 2));
            }}
            className="input"
            moznosti={moznostiZaloh}
          />
        </Field>
      )}
      <Field label="Číslo faktúry dodávateľa">
        <input
          value={form.invoice_number}
          onChange={(e) => set("invoice_number", e.target.value)}
          // Bez čísla sa doplní variabilný symbol (cisloPrijatejNaUlozenie).
          placeholder={form.variable_symbol.trim() || t("Faktúra bez čísla")}
          className="input"
        />
      </Field>
      <Field label="Dátum vystavenia">
        <input
          type="date"
          required
          value={form.issue_date}
          onChange={(e) => set("issue_date", e.target.value)}
          className="input"
        />
      </Field>
      {/* Dátum dodania = deň daňového plnenia: rozhoduje o období DPH
        a ide do kontrolného výkazu aj do Pohody (dateTax). */}
      <Field label={form.type === "advance_payment" ? "Dátum prijatia platby (DUZP)" : "Dátum dodania (daňového plnenia)"}>
        <input
          type="date"
          value={form.delivery_date}
          onChange={(e) => set("delivery_date", e.target.value)}
          className="input"
        />
        <span className="mt-1 block text-xs text-muted-foreground">
          {form.type === "advance_payment"
            ? t("Deň, keď dodávateľ prijal zálohu — rozhoduje o období odpočtu DPH. Prázdne = dátum vystavenia.")
            : t("Rozhoduje o období DPH. Prázdne = dátum vystavenia.")}
        </span>
      </Field>
      {form.type === "proforma" ? null : (
        <Field label={POPIS_DATUM_DPH} napoveda={<DatumDphOtaznik druh="prijata" />}>
          <input
            type="date"
            value={form.datum_dph}
            onChange={(e) => {
              datumDphRucneRef.current = true;
              set("datum_dph", e.target.value);
            }}
            className="input"
            data-testid="datum-dph"
          />
          {form.datum_dph ? (
            <DatumDphRozdiel
              datumDph={form.datum_dph}
              dodanie={form.delivery_date || form.issue_date}
              kompaktne={kompaktne}
            />
          ) : (
            <span className="mt-1 block text-xs text-muted-foreground">
              {t("Prázdne = neskorší z dátumu dodania a dátumu prijatia.")}
            </span>
          )}
        </Field>
      )}
      <Field label="Dátum prijatia" napoveda={<DatumPrijatiaOtaznik />}>
        <input
          type="date"
          required
          value={form.received_date}
          onChange={(e) => set("received_date", e.target.value)}
          className="input"
        />
        <DatumPrijatiaInfo
          vystavenie={form.issue_date}
          dodanie={form.delivery_date}
          prijatie={form.received_date}
          dobropis={Boolean(form.opravuje_cislo.trim())}
          samozdanenie={form.dph_rezim === "samozdanenie" || form.dph_rezim === "nadobudnutie"}
          bezOdpoctu={form.type === "proforma"}
          datumDph={form.type === "proforma" ? null : form.datum_dph || null}
        />
      </Field>
      {form.type === "advance_payment" ? null : (
      <Field label="Dátum splatnosti">
        <input
          type="date"
          required
          value={form.due_date}
          onChange={(e) => set("due_date", e.target.value)}
          className="input"
        />
      </Field>
      )}
      <Field label="Spôsob platby">
        <select
          value={form.payment_method}
          onChange={(e) => set("payment_method", e.target.value)}
          className="input"
        >
          <option value="prevod">{t("Prevod")}</option>
          <option value="hotovost">{t("Hotovosť")}</option>
          <option value="karta">{t("Karta")}</option>
          <option value="dobierka">{t("Dobierka")}</option>
          <option value="inkaso">{t("Inkaso")}</option>
          <option value="zaloha">{t("Úhrada zálohou")}</option>
          <option value="zapocet">{t("Zápočet")}</option>
        </select>
      </Field>
      {form.type === "advance_payment" ? null : (
      <Field label="Stav">
        <select
          value={form.status}
          onChange={(e) => set("status", e.target.value as any)}
          className="input"
        >
          <option value="draft">{t("Koncept")}</option>
          <option value="received">{t("Prijaté")}</option>
          <option value="booked">{t("Zaúčtované")}</option>
          <option value="paid">{t("Zaplatené")}</option>
        </select>
      </Field>
      )}
    </>
  );
  const poliaSum = (
    <>
      {bezRozpisu ? (
        <>
          <PoznamkaNeplatitelaDph className="col-span-full" />
          {/* Celá suma ako jeden riadok bez dane — prečítaný rozpis ostáva, kým sa suma nezmení. */}
          <Field label="Suma dokladu">
            <DesatinnePole
              aria-label={t("Suma dokladu")}
              hodnota={sumaZPola(form.amount_total || "0") || 0}
              naZmenu={(v) =>
                zmenRozpis([
                  { sadzba: 0, zaklad: Math.round(((Number(v) || 0) - zaokruhlenie) * 100) / 100, dph: 0 },
                ])
              }
              className="input text-right tabular-nums font-semibold"
            />
          </Field>
        </>
      ) : (
      <div className="col-span-full min-w-0">
        <span className="mb-1 block text-xs font-medium text-muted-foreground">{t("Rozpis DPH podľa sadzieb")}</span>
        <EditorRozpisuDph
          riadky={rozpis}
          onChange={zmenRozpis}
          sadzby={sadzbyRozpisu}
          historicke={historickeRozpisu}
          dobropis={dobropisPrijatej}
          mena={form.currency}
          kontrola={sadzbyPrijatej.kontrola}
          kompaktne={kompaktne}
        />
      </div>
      )}
      <Field label="Zaokrúhlenie">
        <DesatinnePole
          aria-label={t("Zaokrúhlenie")}
          hodnota={zaokruhlenie}
          naZmenu={(v) => setZaokruhlenie(Math.round((Number(v) || 0) * 100) / 100)}
          title={t("Haliérové alebo centové zaokrúhlenie celkovej sumy (najviac ±{max} {mena})", {
            max: String(maxZaokruhlenie(form.currency)).replace(".", ","),
            mena: form.currency,
          })}
          className="input text-right tabular-nums"
        />
      </Field>
      {bezRozpisu ? null : (
      <Field label="Celkom">
        <input
          type="text"
          inputMode="decimal"
          value={form.amount_total}
          readOnly
          aria-readonly="true"
          title={t("Súčet rozpisu DPH a zaokrúhlenia")}
          className="input bg-muted/40 font-semibold"
        />
      </Field>
      )}
      <Field label="Mena">
        <select
          value={form.currency}
          onChange={(e) => set("currency", e.target.value)}
          className="input"
        >
          {menyNaVyber(form.currency).map((m) => (
            <option key={m.code} value={m.code}>
              {m.code}
            </option>
          ))}
        </select>
      </Field>
      {form.type === "regular" ? (
        <Field label="Odpočet nezdanenej zálohy">
          <input
            type="text"
            inputMode="decimal"
            aria-label={t("Odpočet zálohy")}
            value={form.advance_amount}
            onChange={(e) => set("advance_amount", e.target.value)}
            placeholder="0,00"
            className="input"
          />
          {sumaZPola(form.advance_amount || "0") ? (
            <span className="mt-1 block text-xs text-muted-foreground">
              {t("Na úhradu")}:{" "}
              {formatujMenu(
                Math.round(
                  ((sumaZPola(form.amount_total || "0") || 0) - Math.abs(sumaZPola(form.advance_amount || "0") || 0)) * 100,
                ) / 100,
                form.currency,
              )}
            </span>
          ) : null}
        </Field>
      ) : null}
      {rucnaNaPotvrdenie ? (
        <p
          role="note"
          data-testid="dph-rucne-na-potvrdenie"
          className="col-span-full rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200"
        >
          {t(
            "DPH sa líši od výpočtu zo základu. Pri uložení sa opýtame, či je takto uvedená na doklade dodávateľa.",
          )}
        </p>
      ) : !sadzbyPrijatej.kontrola.ok ? (
        <UpozornenieRozpisuDph className="col-span-full" kontrola={sadzbyPrijatej.kontrola} />
      ) : null}
    </>
  );
  const poliaPrilohy = (
    <>
      <Field label="PDF príloha">
        <label className="flex cursor-pointer items-center gap-2 rounded-md border border-dashed border-border bg-background px-4 py-6 text-sm text-muted-foreground hover:bg-muted/30">
          <Upload className="h-4 w-4" />
          {file
            ? file.name
            : prilohaCesta
              ? t("Priložený súbor ostáva — kliknutím ho nahradíte")
              : t("Kliknite pre výber PDF/obrázka")}
          <input
            type="file"
            className="hidden"
            accept="application/pdf,image/*"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          />
        </label>
      </Field>
    </>
  );
  const poliaOstatne = (
    <>
      <JobPicker
        value={form.job_id}
        onChange={(v) => set("job_id", v)}
        label={t("Zákazka (náklad sa započíta do jej vyhodnotenia)")}
      />
      <VozidloPicker value={form.vehicle_id} onChange={(v) => set("vehicle_id", v)} />
      <Field label="Režim DPH">
        <select
          value={form.dph_rezim}
          onChange={(e) => set("dph_rezim", e.target.value as typeof form.dph_rezim)}
          className="input"
        >
          <option value="">{t("Určiť podľa dodávateľa")}</option>
          <option value="tuzemsko">{t("Tuzemská faktúra od platiteľa (B.2)")}</option>
          <option value="samozdanenie">{t("Daň platím ja — § 69 (B.1)")}</option>
          <option value="nadobudnutie">{t("Nadobudnutie tovaru z EÚ")}</option>
          <option value="dovoz">{t("Dovoz — daň zaplatená colnému úradu")}</option>
          <option value="bez_dane">{t("Bez dane / od neplatiteľa")}</option>
        </select>
        <span className="mt-1 block text-xs text-muted-foreground">
          {t(
            "Rozhoduje, do ktorej časti kontrolného výkazu a do ktorého riadku priznania faktúra vstúpi.",
          )}
        </span>
      </Field>
      <Field label="Členenie KV DPH">
        {form.type === "proforma" ? (
          <span className="block text-xs text-muted-foreground" data-kv-zalohova="">
            {t(
              "Zálohová faktúra nie je daňový doklad — do kontrolného výkazu nepatrí. Členenie KV dostane až daňový doklad k platbe či vyúčtovacia faktúra.",
            )}
          </span>
        ) : (
          <VyberKvDph
            value={kody.kv}
            onChange={(v) => setKody((k) => ({ ...k, kv: v }))}
            moznosti={moznostiKv(kvPredvyplnenie.kvFirmy, KV_PRIJATE, kody.kv)}
            pravidlo={id || kody.kv ? null : kvPredvyplnenie.pravidlo}
            auto={form.vat_amount.trim() === "" && !form.dph_rezim ? undefined : kvAutoPrijatej(
              {
                type: form.type,
                amount_total: sumaZPola(form.amount_total || "0"),
                vat_amount: sumaZPola(form.vat_amount || "0"),
                dph_rezim: form.dph_rezim,
                odpocet: neplatitel ? false : form.odpocet,
                opravuje_cislo: form.opravuje_cislo,
                pohoda_clenenie_dph: kody.clenenie,
              },
              { predvolene: kvPredvyplnenie.predvolene },
            )}
            className="input"
          />
        )}
      </Field>
      {form.type === "proforma" ? null : (
        <Field label="Členenie DPH">
          <div className="min-w-0" data-clenenie-prijatej="">
            <KodPohody
              ariaLabel="Členenie DPH"
              value={kody.clenenie}
              onChange={(v) => setKody((k) => ({ ...k, clenenie: v }))}
              moznosti={clenenia.moznosti}
              placeholder={clenenia.predvolene || t("napr. PD")}
              className="input"
              vyber
            />
          </div>
        </Field>
      )}
      {neplatitel ? null : (
      <Field label="Odpočítanie dane" ramcek>
        <span className="pole-zaskrtnutie flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={form.odpocet}
            onChange={(e) => set("odpocet", e.target.checked)}
            className="h-4 w-4 rounded border-input"
          />
          {t("Daň si z tejto faktúry odpočítavam")}
        </span>
      </Field>
      )}
      <Field label="Opravuje faktúru číslo">
        <input
          value={form.opravuje_cislo}
          onChange={(e) => set("opravuje_cislo", e.target.value)}
          placeholder={t("pri dobropise číslo pôvodnej faktúry")}
          className="input"
        />
      </Field>
      <Field label="Poznámka">
        <textarea
          rows={3}
          value={form.note}
          onChange={(e) => set("note", e.target.value)}
          className="input"
        />
        <PreddefinovanaPoznamka
          companyId={getActiveCompanyId()}
          agenda="prijata_faktura"
          onVyber={(text) => set("note", form.note ? `${form.note}\n${text}` : text)}
        />
      </Field>
    </>
  );

  if (kompaktne && upravujeme)
    return (
      <PrijataUpravaKompaktna
        titulok={t(
          form.type === "proforma"
            ? "Úprava prijatej zálohovej faktúry"
            : form.type === "advance_payment"
              ? "Úprava daňového dokladu k poskytnutej platbe"
              : "Úprava prijatej faktúry",
        )}
        priloha={prilohaCesta ? { cesta: prilohaCesta, mime: prilohaMime } : null}
        onSubmit={submit}
        busy={busy}
        sumaSedi={sumaSedi && (sadzbyPrijatej.kontrola.ok || rucnaNaPotvrdenie)}
        ibanOk={ibanOk}
        pravidlo={
          <PravidloZDokladu
            companyId={getActiveCompanyId() ?? ""}
            tlacidlo
            zaklad={{
              druh: "prijata",
              nazov: form.supplier_name,
              ico: form.supplier_ico,
              vs: form.variable_symbol,
              platba: form.payment_method,
              predkontacia: kody.predkontacia,
              clenenie: kody.clenenie,
              kv: kody.kv,
              kategoria: kody.kategoria,
            }}
          />
        }
        zakladne={poliaFaktury}
        sumy={poliaSum}
        dodavatel={poliaDodavatela}
        platba={poliaPlatby}
        poznamka={
          <>
            {poliaOstatne}
            {poliaPrilohy}
          </>
        }
        polozky={polozkyDokladu}
        mena={form.currency}
      />
    );

  return (
    <>
      <PageHeader
        title={t(
          form.type === "proforma"
            ? upravujeme
              ? "Úprava prijatej zálohovej faktúry"
              : "Nová prijatá zálohová faktúra"
            : form.type === "advance_payment"
              ? upravujeme
                ? "Úprava daňového dokladu k poskytnutej platbe"
                : "Nový daňový doklad k poskytnutej platbe"
            : upravujeme
              ? "Úprava prijatej faktúry"
              : "Nová prijatá faktúra",
        )}
        description={t(
          form.type === "proforma"
            ? "Zálohová faktúra od dodávateľa — platí sa, ale daň z nej neodpočítavate."
            : form.type === "advance_payment"
              ? "Daňový doklad, ktorý dodávateľ vystavil k vašej zaplatenej zálohe — DPH si z neho odpočítate, neplatí sa."
            : upravujeme
              ? "Opravte údaje dokladu. Doklad z uzamknutého obdobia sa zmeniť nedá."
              : "Zaevidujte faktúru od dodávateľa (nákup / výdavok).",
        )}
      />
      <PageBody>
        <form onSubmit={submit} className="mx-auto grid max-w-4xl gap-6">
          <section className="rounded-xl border border-border bg-card p-5">
            <h2 className="mb-4 text-base font-semibold">
              {t("Dodávateľ")}
            </h2>
            <div className="grid gap-3 sm:grid-cols-2">{poliaDodavatela}</div>
          </section>

          <section className="rounded-xl border border-border bg-card p-5">
            <h2 className="mb-4 text-base font-semibold">
              {t("Faktúra")}
            </h2>
            <div className="grid gap-3 sm:grid-cols-3">{poliaFaktury}</div>
          </section>

          <section className="rounded-xl border border-border bg-card p-5">
            <h2 className="mb-4 text-base font-semibold">
              {t("Sumy")}
            </h2>
            <div className="grid gap-3 sm:grid-cols-4">{poliaSum}</div>
          </section>

          {/* Platobné údaje až za dokladom a sumami — sú najmenej dôležité. */}
          <section className="rounded-xl border border-border bg-card p-5">
            <h2 className="mb-4 text-base font-semibold">
              {t("Platobné údaje")}
            </h2>
            <div className="grid gap-3 sm:grid-cols-2">{poliaPlatby}</div>
          </section>

          <section className="space-y-4 rounded-xl border border-border bg-card p-5">
            <h2 className="mb-4 text-base font-semibold">
              {t("Príloha & poznámka")}
            </h2>
            {poliaPrilohy}
            {poliaOstatne}
          </section>

          <UpozornenieUlozenejPrijatej duplicita={duplicita} />
          <div className="flex justify-end gap-2">
            <Link
              to="/prijate-faktury"
              className="inline-flex h-10 items-center rounded-md border border-border px-4 text-sm hover:bg-secondary"
            >
              {t("Zrušiť")}
            </Link>
            <button
              disabled={busy}
              type="submit"
              className="inline-flex h-10 items-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50"
            >
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}
              {upravujeme ? t("Uložiť zmeny") : t("Uložiť prijatú faktúru")}
            </button>
          </div>
        </form>
      </PageBody>
    </>
  );
}

/** Suma z poľa po slovensky — „1 234,50“ aj „1234.50“. */
function sumaZPola(v: string): number {
  return parseFloat(
    String(v)
      .replace(/[\s\u00a0\u202f]/g, "")
      .replace(",", "."),
  );
}

function Field({
  label,
  ramcek,
  napoveda,
  className,
  children,
}: {
  label: string;
  /** Napr. `col-span-full` — pole na celý riadok mriežky. */
  className?: string;
  /** Ikona „?“ za popisom poľa (napr. `DatumPrijatiaOtaznik`). */
  napoveda?: React.ReactNode;
  /**
   * Zložené pole (IČO + tlačidlo, začiarkávacie pole): kompaktné rozloženie by
   * popis nechalo nad poľom, lebo nesedí na žiadny zo vzorov v styles.css.
   * Triedy `pole-dokladu*` ho dajú do rámčeka ako v `PoleDokladu`; klasické
   * rozloženie ostáva bez zmeny.
   */
  ramcek?: boolean;
  children: React.ReactNode;
}) {
  const { t } = useT();
  if (ramcek)
    return (
      <label className={`pole-dokladu block ${className ?? ""}`}>
        <div className="pole-dokladu-hlavicka mb-1 text-xs font-medium text-muted-foreground">
          <span className="pole-dokladu-popis">{t(label)}</span>
          {napoveda}
        </div>
        {children}
      </label>
    );
  return (
    <label className={`block ${className ?? ""}`}>
      <div className="mb-1 text-xs font-medium text-muted-foreground">
        {t(label)}
        {napoveda}
      </div>
      {children}
    </label>
  );
}

/**
 * Česká firma: pri zadaní českého DIČ a IBAN-u dodávateľa hneď overí Registr
 * plátců DPH (nespoľahlivý platca, zverejnený účet). Pýta sa až po chvíli
 * bez písania a len keď je účet celý (alebo prázdny), nie pri každom znaku.
 */
function OverenieRegistraCz({ dic, icDph, iban }: { dic: string; icDph: string; iban: string }) {
  const [hodnoty, setHodnoty] = useState({ dic, icDph, iban });
  useEffect(() => {
    const casovac = setTimeout(() => setHodnoty({ dic, icDph, iban }), 700);
    return () => clearTimeout(casovac);
  }, [dic, icDph, iban]);
  const cid = getActiveCompanyId();
  const ucetOk = !hodnoty.iban.trim() || ucetNaIban(hodnoty.iban) != null;
  if (!cid || !ucetOk || !(dicPreRegister(hodnoty.icDph) ?? dicPreRegister(hodnoty.dic)))
    return null;
  return (
    <div className="sm:col-span-2">
      <RegistrPlatcuDph
        key={`${hodnoty.dic}|${hodnoty.icDph}|${hodnoty.iban}`}
        companyId={cid}
        dic={hodnoty.dic}
        icDph={hodnoty.icDph}
        iban={hodnoty.iban.replace(/\s+/g, "") || null}
      />
    </div>
  );
}
