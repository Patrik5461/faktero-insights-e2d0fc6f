import { preloz, lokalJazyka } from "@/lib/i18n/jazyk";
import { VyberZoZoznamu } from "@/components/faktero/VyberZoZoznamu";
import { AutoZauctovanieOdznak } from "@/components/faktero/AutoZauctovanieOdznak";
import { useT } from "@/lib/i18n/useT";
import { zdrojSaZachova, zdrojVydavku } from "@/lib/faktero/zdroj-vydavku";
import { uidZQr } from "@/lib/faktero/overenie-fs";
import { chybaCislaBlocku } from "@/lib/faktero/cislo-blocku";
import { HistoriaDokladu } from "@/components/faktero/HistoriaDokladu";
import { KtoKedyDokladu } from "@/components/faktero/KtoKedyDokladu";
import { jePalivo } from "@/lib/faktero/palivo";
import { jeQrPokladnice } from "@/lib/faktero/blocek-z-appky";
import { ZdrojovyMailTlacidlo } from "@/components/faktero/ZdrojovyMail";
import { StitkyDokladu } from "@/components/faktero/StitkyDokladu";
import { KomentarDokladu, VyberStavuDokladu } from "@/components/faktero/StavDokladu";
import { DokladPoradie } from "@/components/faktero/DokladPoradie";
import { useCiselnikyDokladov } from "@/hooks/useCiselnikyDokladov";
import { createFileRoute, Link, useNavigate, useSearch } from "@tanstack/react-router";
import { PrilohyFaktury } from "@/components/faktero/PrilohyFaktury";
import { PresunAkoPrilohuOkno } from "@/components/faktero/PresunAkoPrilohuOkno";
import { BlocekPresunOkno, BlocekUhradaPas, type RezimPresunuBlocku } from "@/components/faktero/BlocekUhrada";
import { dovodZamku, NAZOV_ZAMKU } from "@/lib/faktero/doklady-hromadne";
import { VyberPravidla } from "@/components/faktero/VyberPravidla";
import { zoradPodlaDokladu } from "@/lib/faktero/predkontacie";
import { KodPohody } from "@/components/faktero/KodPohody";
import {
  BunkaPolozky,
  PodriadokPolozky,
  POLE_POLOZKY,
  PolozkyHlavicka,
  PolozkyKontajner,
  RiadokPolozky,
} from "@/components/faktero/PolozkyResponzivne";
import { JobPicker } from "@/components/faktero/JobPicker";
import { VozidloPicker } from "@/components/faktero/VozidloPicker";
import { SchvalovaniePanel } from "@/components/faktero/SchvalovaniePanel";
import { KomentarePanel } from "@/components/faktero/KomentarePanel";
import { RozuctovaniePanel } from "@/components/faktero/RozuctovaniePanel";
import type { Navrhy } from "@/components/faktero/ZauctovaniePanel";
import { navrhyKodovFn, zrusZauctovanieDokladuFn } from "@/lib/faktero/zauctovanie.functions";
import { usePoslatOpravuDoPohody } from "@/components/faktero/PoslatOpravuDoPohody";
import {
  HistoriaOdovzdania,
  OpravitZauctovanie,
  useProgramOdovzdania,
} from "@/components/faktero/OdovzdanieDokladu";
import { textOdovzdanyDoklad, textPoslatOpravu } from "@/lib/faktero/stav-odovzdania";
import { rozpisBlocku } from "@/lib/faktero/rozuctovanie";
import { KV_PRIJATE } from "@/lib/faktero/kv-clenenie";
import { kvAutoBlocku } from "@/lib/faktero/kv-auto";
import { VyberKvDph, usePredvyplnenieKv } from "@/components/faktero/VyberKvDph";
import { KATEGORIE_VYDAVKOV } from "@/lib/mobile/kategorie-vydavkov";
import { useEffect, useRef, useState } from "react";
import { oznacOtvorenyPoExporte } from "@/hooks/usePoExporte";
import { useServerFn } from "@tanstack/react-start";
import { PageHeader, PageBody } from "@/components/faktero/AppShell";
import { NahladPdf } from "@/components/faktero/NahladPdf";
import { supabase } from "@/integrations/supabase/client";
import { getActiveCompanyId } from "@/lib/faktero/active-company";
import { captureReceipt } from "@/lib/mobile/receipt-scanner";
import { scanQrCode, scanQrFromImage } from "@/lib/mobile/qr-scanner";
import { nacitajBlocekFn, PRENOS_KLUC, type BlocekVysledok } from "@/lib/faktero/blocek.functions";
import { jeEetQr } from "@/lib/faktero/eet-cz";
import { rozpisZoSumy } from "@/lib/faktero/blocek-eet";
import { useKrajinaDane, useNeplatitelDph } from "@/lib/faktero/krajina-firmy";
import { PoznamkaNeplatitelaDph } from "@/components/faktero/PoznamkaNeplatitelaDph";
import { domacaMena } from "@/lib/faktero/kurzy";
import { rozlozChybuBlocku } from "@/lib/faktero/duplicita-zauctovania";
import {
  createExpenseFn,
  updateExpenseFn,
  poznamkySablonyFn,
  nastavStavDokladovFn,
  getExpenseFileUrlFn,
  findExpenseDuplicateFn,
  deleteExpenseFn,
} from "@/lib/faktero/expenses.functions";
import { Camera, CheckCircle2, Loader2, Lock, LockOpen, QrCode, Save, Upload as UploadIcon } from "lucide-react";
import { TlacidloZauctovat, skocNaZauctovanie } from "@/components/faktero/TlacidloZauctovat";
import { UpozornenieDuplicity, useDuplicitaDokladu } from "@/components/faktero/DuplicitaDokladu";
import { usePokladne, VyberPokladne } from "@/components/faktero/Pokladne";
import { pokladnaDoFormulara } from "@/lib/faktero/pokladne";
import { toast } from "sonner";
import { formatovacMeny } from "@/lib/faktero/mena";
import { MENY, formatujMenu, formatujCislo, formatujMnozstvo } from "@/lib/faktero/mena";
import { potvrd } from "@/lib/potvrdenie";
import { datumNaDoklade } from "@/lib/faktero/faktura-jazyk";
import { useDizajn } from "@/hooks/useDizajn";
import { BlocekDetailKompaktny } from "@/components/faktero/BlocekDetailKompaktny";
import { OverenieFsStitok } from "@/components/faktero/OverenieFs";
import { AutomatickyZaradena } from "@/components/faktero/AutomatickyZaradena";
import {
  UpozornenieRozpisuDph,
  potvrdNesuladRozpisu,
} from "@/components/faktero/UpozornenieRozpisuDph";
import { EditorRozpisuDph } from "@/components/faktero/EditorRozpisuDph";
import { hlaskaSpustacaDph, krajinaDodavatelaDph, krajinaZIcDph } from "@/lib/faktero/dph-pravidlo";
import { SADZBY_EU } from "@/lib/faktero/sadzby-eu";
import {
  bezRucnej,
  hlavnaSadzba,
  kontrolaFormulara,
  lenNepotvrdenaRucnaDph,
  maRucnuDph,
  oznacRucnuDph,
  rozpisZDokladu,
  sadzbyNaVyber,
  suctyRozpisu,
  type RiadokRozpisu,
} from "@/components/faktero/dph-formular";
import {
  PoznamkaRucnejDph,
  potvrdOdchylkyPredUlozenim,
  rozpisSRucnouDph,
  stlpceRucnejDphKlienta,
} from "@/components/faktero/RucnaDph";
import { NahladDokladuNastroje } from "@/components/faktero/PrijataUpravaKompaktna";
import { udajeZBlocku } from "@/lib/faktero/textova-vrstva";
import { RozlozenieSNahladom } from "@/components/faktero/RozlozenieSNahladom";
import { SumarK } from "@/components/faktero/DetailDokladuKompaktny";
import { sadzbyKrajiny, zoradPodlaSadzby } from "@/lib/faktero/vat-rates";
import {
  DocumentDetailHeader,
  MenuAkcia,
  MenuAkciaNavyse,
  MenuSkupina,
  MetaRiadok,
  PrimarnaAkcia,
  SekundarnaAkcia,
  SekundarnaAkciaNavyse,
  type AkciaNavyse,
} from "@/components/faktero/DocumentDetailHeader";
import { ArrowRightLeft, BookCheck, ExternalLink, Eye, MessageSquare, Pencil, Printer, SendHorizontal, Trash2, Paperclip } from "lucide-react";

import { dnesBratislava } from "@/lib/faktero/datum-vystavenia";
import {
  jePovoleneZaokruhlenieBlocku,
  kontrolaSumyBlocku,
  maxZaokruhleniaBlocku,
  nastavZaokruhlenie,
  zaokruhlenieZPoloziek,
} from "@/lib/faktero/zaokruhlenie-blocku";
import { KontrolaSumyBlocku, VstupZaokruhlenia, potvrdRozdielSumy } from "@/components/faktero/KontrolaSumyBlocku";
import { blocekJeUzamknuty, formatujDatum, HLASKA_ZAMKNUTY_BLOCEK, jeChybaUzamknutia } from "@/lib/faktero/uzavierka";
export const Route = createFileRoute("/_authenticated/doklady/novy")({
  head: ({ match }) => ({ meta: [{ title: preloz(match.context.jazyk, "Nový doklad — Faktero") }] }),
  // `prenos` znamená, že bloček prečítaný v skeneri čaká v `sessionStorage`.
  // Cez adresu sa neposiela — položiek býva aj dvadsať.
  validateSearch: (s: Record<string, unknown>): DokladSearch => ({
    id: typeof s.id === "string" && s.id ? s.id : undefined,
    prenos: s.prenos ? "1" : undefined,
  }),
  component: NovyDokladPage,
});

type DokladSearch = { id?: string; prenos?: string };

/** Názov štátu v jazyku rozhrania (Intl), inak slovenský z tabuľky sadzieb. */
function nazovStatu(kod: string, jazyk: string, nahradny: string): string {
  try {
    return new Intl.DisplayNames([jazyk], { type: "region" }).of(kod) ?? nahradny;
  } catch {
    return nahradny;
  }
}

type Form = {
  supplier_name: string;
  supplier_ico: string;
  supplier_ic_dph: string;
  /**
   * Krajina zahraničného dodávateľa (ISO). Prázdne = podľa IČ DPH, inak
   * tuzemský. Zahraničný bloček (palivo v Maďarsku) nesie sadzby svojho štátu.
   */
  supplier_country: string;
  document_number: string;
  issue_date: string;
  /** Prázdne, kým si človek nevyberie — z predvolenej hotovosti ubúdalo v pokladni. */
  payment_method: "" | "hotovost" | "karta" | "prevod";
  total_amount: string;
  vat_amount: string;
  net_amount: string;
  vat_rate: string;
  currency: string;
  category: string;
  pohoda_predkontacia: string;
  pohoda_clenenie_dph: string;
  kv_clenenie: string;
  job_id: string;
  vehicle_id: string;
  stredisko: string;
  cinnost: string;
  pohoda_rad: string;
  int_poznamka: string;
  pohoda_pokladna: string;
  /** Pokladňa Faktera pri hotovosti; prázdne = predvolená. */
  pokladna_id: string;
  note: string;
};

const EMPTY: Form = {
  supplier_name: "",
  supplier_ico: "",
  supplier_ic_dph: "",
  supplier_country: "",
  document_number: "",
  issue_date: dnesBratislava(),
  /*
    Do stavu pokladne vstupujú len doklady platené hotovosťou, a práve preto
    sa tu nič nepredvolí. Kým tu bola hotovosť, kartová platba sa uložila ako
    hotovostná, pokladňa sa o ňu ukrátila a nikto to nehľadal. Rovnako to je
    v skeneri aj v appke.
  */
  payment_method: "" as "" | "hotovost" | "karta" | "prevod",
  total_amount: "",
  vat_amount: "",
  net_amount: "",
  vat_rate: "23",
  currency: "EUR",
  category: "",
  pohoda_predkontacia: "",
  pohoda_clenenie_dph: "",
  kv_clenenie: "",
  job_id: "",
  vehicle_id: "",
  stredisko: "",
  cinnost: "",
  pohoda_rad: "",
  int_poznamka: "",
  pohoda_pokladna: "",
  pokladna_id: "",
  note: "",
};

function NovyDokladPage() {
  const { t, jazyk } = useT();
  const navigate = useNavigate();
  /* Podľa krajiny firmy sa čítajú sadzby DPH a mena z fotky dokladu. */
  const krajina = useKrajinaDane();
  /*
    Neplatiteľ DPH (Patrik 17. 11.): DPH si neodpočíta — rozpis DPH sa nepýta
    ani nekontroluje, celá suma bločku je náklad (`neplatitel-dph.ts`).
  */
  const neplatitel = useNeplatitelDph();
  const search = useSearch({ from: "/_authenticated/doklady/novy" });
  // Otvorenie = bloček po exporte do Pohody je skontrolovaný (po-exporte.ts).
  useEffect(() => {
    if (search.id) void oznacOtvorenyPoExporte("doklad", search.id);
  }, [search.id]);
  const nacitaj = useServerFn(nacitajBlocekFn);
  const createFn = useServerFn(createExpenseFn);
  const updateFn = useServerFn(updateExpenseFn);
  const stavFn = useServerFn(nastavStavDokladovFn);
  /** Stav upravovaného dokladu — nespracovaný sa dá rovno odkliknúť. */
  const [stavDokladu, setStavDokladu] = useState<string | null>(null);
  const urlFn = useServerFn(getExpenseFileUrlFn);
  const [form, setForm] = useState<Form>(EMPTY);
  const [preview, setPreview] = useState<string | null>(null);
  /*
   * PDF sa nedá ukázať v `<img>` — pri otvorení uloženého dokladu tam bol
   * rozbitý obrázok. Kreslí ho `NahladPdf`, tak treba vedieť, čo je v ruke.
   */
  const [nahladJePdf, setNahladJePdf] = useState(false);
  const [uploadedFile, setUploadedFile] = useState<{
    path: string;
    mime: string;
    size: number;
  } | null>(null);
  const [source, setSource] = useState<"photo" | "qr" | "upload" | "web">("photo");
  const [qrRaw, setQrRaw] = useState<string | null>(null);
  // DIČ a adresa dodávateľa z eKasy — formulár ich neukazuje, idú do Pohody.
  const dodavatelZBlocku = useRef<{ dic?: string; adresa?: string }>({});
  /* Položky a rozpis DPH z bločku — ukladajú sa k dokladu tak, ako prišli. */
  const [polozky, setPolozky] = useState<BlocekVysledok["items"]>([]);
  const [rozpisDph, setRozpisDph] = useState<BlocekVysledok["vat_breakdown"] | null>(null);
  /*
    Český bloček z QR (EET): rozpis DPH je návrh 21 % alebo nesedí s QR —
    dôvod kontroly z čítania. Kým rozpis človek nezmení, uložený bloček ide
    na kontrolu (`kontrola_dph` → `na_kontrolu_dovod`).
  */
  const [kontrolaQr, setKontrolaQr] = useState<{ dovod: string; odhad: boolean } | null>(null);
  /** Do „Celkom“ siahol človek alebo prišlo z bločku — potom sa nedopočítava. */
  const celkomRucne = useRef(false);
  const [ekasaBadge, setEkasaBadge] = useState<null | {
    source: BlocekVysledok["zdroj"];
    overeny: boolean;
    fs?: BlocekVysledok["fs_stav"];
  }>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const cid = getActiveCompanyId();
  const { pokladne } = usePokladne(cid);
  // Vlastné stavy dokladov firmy (Účtovníctvo → Predkontácie) — kódy tu netreba.
  const ciselnikyFirmy = useCiselnikyDokladov(cid, null, false);
  const [ulozeny, setUlozeny] = useState<any>(null);
  // Ten istý bloček v evidencii viackrát — upozornenie v časti Zaúčtovanie (nezaúčtuje sa).
  const duplicityBlocku = useDuplicitaDokladu("blocek", ulozeny);
  // Pokladňa sa vyplní sama podľa meny dokladu (inak predvolená); pri jednej pokladni sa výber neukazuje.
  const pokladnaDokladu = pokladnaDoFormulara(pokladne, form.pokladna_id || null, form.currency);
  /*
    Kompaktné rozloženie: uložený doklad sa otvorí ako detail s účtovaním
    priamo na stránke; ceruzka prepne na tento formulár.
  */
  const kompaktne = useDizajn() === "kompaktny";
  /*
    Sken bločku vľavo vedľa kariet — v kompaktnom detaile bola len malá dlaždica v prílohách.
    Bloček sa otvorí vždy so skenom (ako v klasickom rozložení, kde sa skryť nedá):
    zdieľaná voľba „Skryť náhľad“ z detailu faktúr (`useNahladVDetaile`) tu neplatí,
    lebo kto ju raz zaklikol, videl potom doklad len ako dlaždicu dole v Prílohách
    (Jarmila 19. 12. 2026). Skryť sa dá ďalej, ale len pre práve otvorený bloček.
  */
  const [skenSkryty, setSkenSkryty] = useState(false);
  useEffect(() => setSkenSkryty(false), [search.id]);
  const nahladDetail = { zapnuty: !skenSkryty, prepni: (on: boolean) => setSkenSkryty(!on) };
  const [uprava, setUprava] = useState(false);
  const zmazFn = useServerFn(deleteExpenseFn);
  const [presunPrilohy, setPresunPrilohy] = useState(false);
  /** Okno „Presunúť / priradiť“ bločku (úhrada faktúry → prijatá faktúra alebo Iné doklady). */
  const [presunBlocku, setPresunBlocku] = useState<RezimPresunuBlocku | null>(null);
  const sablonyFn = useServerFn(poznamkySablonyFn);
  const [sablony, setSablony] = useState<string[]>([]);
  useEffect(() => {
    if (!cid) return;
    sablonyFn({ data: { company_id: cid, agenda: "blocek" } })
      .then((r) => setSablony(r.zoznam))
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cid]);
  const nacitajKody = useServerFn(navrhyKodovFn);
  const zrusZauctovanie = useServerFn(zrusZauctovanieDokladuFn);
  const [rusimZauctovanie, setRusimZauctovanie] = useState(false);
  /** Zaúčtovaný (neodovzdaný) bloček späť medzi nezaúčtované — kódy ostávajú. */
  async function zrusitZauctovanie() {
    if (!ulozeny || !cid) return;
    setRusimZauctovanie(true);
    try {
      await zrusZauctovanie({ data: { company_id: cid, id: ulozeny.id } });
      toast.success(t("Zaúčtovanie zrušené"));
      setUlozeny({ ...ulozeny, zauctovane_at: null, zauctoval: null });
    } catch (e: any) {
      toast.error(t(e?.message ?? "Nepodarilo sa"));
    } finally {
      setRusimZauctovanie(false);
    }
  }
  const [kody, setKody] = useState<Navrhy | null>(null);
  useEffect(() => {
    if (!cid) return;
    nacitajKody({ data: { company_id: cid, pre: "doklad" } })
      .then(setKody)
      .catch(() => {});
  }, [cid, nacitajKody]);
  // Pravidlo, ktoré pri uložení doplní členenie KV (spúšťač v databáze) — ukáže sa v prázdnej voľbe.
  const kvPredvyplnenie = usePredvyplnenieKv(
    cid,
    "doklad",
    {
      supplier_ico: form.supplier_ico.trim() || null,
      supplier_name: form.supplier_name.trim() || null,
      payment_method: form.payment_method || null,
      druh: "blocek",
    },
    undefined,
    false,
  );
  // „Poslať opravu do Pohody“ = vrátenie z Pohody (doklad ide späť medzi nespracované).
  const poslatOpravu = usePoslatOpravuDoPohody();
  // Kam bloček odišiel (Money, Omega…) — štítok a akcia nesmú tvrdiť Pohodu.
  const programOdovzdania = useProgramOdovzdania(
    ulozeny?.export_job_id,
    Boolean(ulozeny?.exported_at),
  );
  async function vratZPohody() {
    if (!cid || !search.id) return;
    if (!(await poslatOpravu("doklad", cid, search.id))) return;
    setStavDokladu("new");
    await obnovUlozeny();
  }
  async function prepniZamok() {
    if (!search.id) return;
    const zamknut = !ulozeny?.locked_at;
    const { data: u } = await supabase.auth.getUser();
    const { error } = await supabase
      .from("expense_documents")
      .update({ locked_at: zamknut ? new Date().toISOString() : null, locked_by: zamknut ? (u.user?.id ?? null) : null } as any)
      .eq("id", search.id);
    if (error) return toast.error(error.message);
    toast.success(zamknut ? t("Doklad je zamknutý") : t("Doklad je odomknutý"));
    await obnovUlozeny();
  }
  /* Uzávierka firmy — spracovaný bloček s dátumom do nej sa už nemení (spúšťač v DB). */
  const [uzamknuteDo, setUzamknuteDo] = useState<string | null>(null);
  useEffect(() => {
    if (!cid) return;
    supabase
      .from("companies")
      .select("locked_until")
      .eq("id", cid)
      .maybeSingle()
      .then(({ data }) => setUzamknuteDo(((data as any)?.locked_until as string | null) ?? null));
  }, [cid]);
  const zamknutyObdobim = blocekJeUzamknuty(
    ulozeny ? { status: stavDokladu ?? ulozeny.status, issue_date: ulozeny.issue_date } : null,
    uzamknuteDo,
  );
  /** Chyba zápisu — odmietnutie uzávierkou povie, čo sa dá a čo nie. */
  const chybaZapisu = (e: any, nahrada: string) =>
    jeChybaUzamknutia(e) ? t(HLASKA_ZAMKNUTY_BLOCEK) : (e?.message ?? t(nahrada));
  const pasZamku = zamknutyObdobim ? (
    <div
      role="status"
      className="dk-pozor mx-auto mb-3 flex max-w-6xl items-start gap-2 rounded-xl border p-3 text-sm"
    >
      <Lock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      <span>
        {t("Obdobie je uzamknuté do {datum}.", { datum: formatujDatum(uzamknuteDo) })} {t(HLASKA_ZAMKNUTY_BLOCEK)}
      </span>
    </div>
  ) : null;

  /** Bloček, ktorý je úhradou faktúry (METRO „ÚHRADA FAKTÚRY“) — ponuka priradiť alebo presunúť. */
  const zamokBlocku = ulozeny ? dovodZamku(ulozeny, uzamknuteDo) : null;
  const pasUhrady =
    ulozeny && cid ? (
      <BlocekUhradaPas
        blocek={ulozeny}
        zamok={zamokBlocku ? NAZOV_ZAMKU[zamokBlocku] : null}
        onOtvor={setPresunBlocku}
      />
    ) : null;
  const oknoPresunuBlocku =
    presunBlocku && ulozeny && cid ? (
      <BlocekPresunOkno
        blocekId={ulozeny.id}
        companyId={cid}
        mena={ulozeny.currency}
        rezim={presunBlocku}
        onClose={() => setPresunBlocku(null)}
      />
    ) : null;

  async function obnovUlozeny() {
    if (!search.id) return;
    const { data } = await supabase
      .from("expense_documents")
      .select("*")
      .eq("id", search.id)
      .maybeSingle();
    if (data) setUlozeny(data);
  }

  // Načíta existujúci doklad (editácia)
  useEffect(() => {
    const id = search.id;
    if (!id) return;
    (async () => {
      const { data } = await supabase
        .from("expense_documents")
        .select("*")
        .eq("id", id)
        .maybeSingle();
      if (!data) return;
      setForm({
        supplier_name: data.supplier_name ?? "",
        supplier_ico: data.supplier_ico ?? "",
        supplier_ic_dph: data.supplier_ic_dph ?? "",
        supplier_country: ((data as { supplier_country?: string | null }).supplier_country ?? "").toUpperCase(),
        document_number: data.document_number ?? "",
        issue_date: data.issue_date ?? "",
        total_amount: data.total_amount?.toString() ?? "",
        vat_amount: data.vat_amount?.toString() ?? "",
        net_amount: data.net_amount?.toString() ?? "",
        vat_rate: data.vat_rate?.toString() ?? "23",
        currency: data.currency ?? "EUR",
        payment_method: (data.payment_method ?? "") as "" | "hotovost" | "karta" | "prevod",
        category: data.category ?? "",
        pohoda_predkontacia: (data as any).pohoda_predkontacia ?? "",
        pohoda_clenenie_dph: (data as any).pohoda_clenenie_dph ?? "",
        kv_clenenie: (data as any).kv_clenenie ?? "",
        job_id: (data as any).job_id ?? "",
        vehicle_id: (data as any).vehicle_id ?? "",
        stredisko: (data as any).stredisko ?? "",
        cinnost: (data as any).cinnost ?? "",
        pohoda_rad: (data as any).pohoda_rad ?? "",
        int_poznamka: (data as any).int_poznamka ?? "",
        pohoda_pokladna: (data as any).pohoda_pokladna ?? "",
        pokladna_id: (data as any).pokladna_id ?? "",
        note: data.note ?? "",
      });
      setUlozeny(data);
      celkomRucne.current = data.total_amount != null;
      setStavDokladu(data.status);
      setSource(data.source as "photo" | "qr" | "upload" | "web");
      setQrRaw(data.qr_raw);
      setPolozky(Array.isArray(data.items) ? (data.items as any) : []);
      /*
        DPH ručne potvrdená (8. 12.): riadky uloženého bločku s príznakom sa
        označia `dph_rucne`, aby sa pole ani uloženie znova nepýtali.
      */
      setRozpisDph(
        !Array.isArray(data.vat_breakdown)
          ? null
          : (data as { dph_rucne_potvrdene_at?: string | null }).dph_rucne_potvrdene_at
            ? (rozpisSRucnouDph(
                rozpisZDokladu({ vat_breakdown: data.vat_breakdown }),
                data,
                Array.isArray(data.items) ? data.items.length || undefined : undefined,
              ) as any)
            : (data.vat_breakdown as any),
      );
      if (data.file_path) {
        setUploadedFile({
          path: data.file_path,
          mime: data.file_mime ?? "",
          size: data.file_size ?? 0,
        });
        try {
          const { url } = await urlFn({ data: { file_path: data.file_path } });
          setNahladJePdf(
            (data.file_mime ?? "").includes("pdf") || (data.file_path ?? "").endsWith(".pdf"),
          );
          setPreview(url);
        } catch {
          // náhľad je nadštandard — doklad sa dá otvoriť aj bez neho
        }
      }
    })();
    // eslint-disable-next-line
  }, [search.id]);

  /*
    Nový doklad dostane domácu menu a základnú sadzbu krajiny firmy — česká
    firma predtým zakladala bloček v eurách s 23 %, takže by sa do výkazu
    dostal ako cudzia mena prepočítaná kurzom a so slovenskou sadzbou.
  */
  useEffect(() => {
    if (search.id) return;
    const mena = domacaMena(krajina);
    const sadzba = String(sadzbyKrajiny(krajina, dnesBratislava())[0] ?? EMPTY.vat_rate);
    setForm((f) =>
      f.currency === EMPTY.currency && f.vat_rate === EMPTY.vat_rate
        ? { ...f, currency: mena, vat_rate: sadzba }
        : f,
    );
  }, [krajina, search.id]);

  function updateForm<K extends keyof Form>(k: K, v: Form[K]) {
    setForm((f) => ({ ...f, [k]: v }));
  }

  /**
   * Celkovú sumu dopočítavame zo základu a DPH. Ručne vypísaný doklad inak
   * ostal s prázdnym „Celkom“ — a doklad bez sumy nevstúpi ani do pokladne,
   * ani do súčtov pre účtovníka.
   */
  // Zaokrúhlenie (hotovosť na 5 centov) je samostatná položka bločku bez DPH.
  const zaokruhlenie = zaokruhlenieZPoloziek(polozky);
  /** Suma českého bločku z QR (EET) bez zaokrúhlenia — sadzba sa k nej dopĺňa. */
  const sumaZQrEet =
    qrRaw && jeEetQr(qrRaw) && form.total_amount !== "" && Number.isFinite(Number(form.total_amount))
      ? Math.round((Number(form.total_amount) - zaokruhlenie) * 100) / 100
      : null;
  useEffect(() => {
    if (celkomRucne.current) return;
    const zaklad = form.net_amount === "" ? null : Number(form.net_amount);
    const dph = form.vat_amount === "" ? null : Number(form.vat_amount);
    if (zaklad == null && dph == null) return;
    const suma =
      (Number.isFinite(zaklad as number) ? (zaklad as number) : 0) +
      (Number.isFinite(dph as number) ? (dph as number) : 0) +
      zaokruhlenie;
    const nova = suma.toFixed(2);
    setForm((f) => (f.total_amount === nova ? f : { ...f, total_amount: nova }));
  }, [form.net_amount, form.vat_amount, zaokruhlenie]);
  /*
    Základ + DPH + zaokrúhlenie musí sedieť so sumou bločku. Rozpis DPH
    podľa sadzieb (z bločku) ide do Pohody namiesto polí základ/DPH — keď
    ho človek prepísal len v poliach, kontroluje sa aj rozpis.
  */
  const rozpisNesedi =
    !neplatitel &&
    (rozpisDph?.length ?? 0) > 1 &&
    (Math.abs(rozpisDph!.reduce((a, r) => a + (Number(r.zaklad) || 0), 0) - (Number(form.net_amount) || 0)) >= 0.005 ||
      Math.abs(rozpisDph!.reduce((a, r) => a + (Number(r.dph) || 0), 0) - (Number(form.vat_amount) || 0)) >= 0.005);
  /*
    Rozpis tak, ako sa uloží (jedna sadzba nasleduje polia základ/DPH), a súčet
    podľa sadzieb voči sume bločku bez zaokrúhlenia — „Sadzba DPH / súčet nesedí
    s dokladom“. Potvrdený nesúlad (`rozpis_dph_potvrdeny`) sa znova nehlási.
  */
  const rozpisNaUlozenie =
    rozpisDph?.length === 1
      ? [
          {
            ...rozpisDph[0]!,
            // Jedna sadzba nasleduje aj pole „Sadzba DPH %“ — inak by sa uložila stará sadzba z bločku.
            ...(form.vat_rate !== "" && Number.isFinite(Number(form.vat_rate)) ? { sadzba: Number(form.vat_rate) } : {}),
            zaklad: Number(form.net_amount) || 0,
            dph: Number(form.vat_amount) || 0,
          },
        ]
      : rozpisDph?.length
        ? rozpisDph
        : null;
  /*
    Rozpis DPH po sadzbách — jediné miesto, kde sa DPH bločku zadáva (Patrik
    13. 11.): sadzba len zo zákonných, DPH zo základu (doladenie ±0,02),
    „Suma bez DPH“, „DPH“ a sadzba hlavičky sú súčty rozpisu.
  */
  /*
    Krajina dodávateľa (13. 11.): zvolená, inak z prefixu IČ DPH. Zahraničný
    bloček ponúkne aj sadzby štátu dodávateľa (HU 27 %, AT 20 %…) a kontrola
    ich prijme — inak by sa maďarské palivo nedalo uložiť.
  */
  const krajinaDodavatela = krajinaDodavatelaDph(form.supplier_country, form.supplier_ic_dph);
  const sadzbyRozpisu = sadzbyNaVyber(krajina, form.issue_date || null, krajinaDodavatela);
  const rozpisEditora: RiadokRozpisu[] = rozpisDph?.length
    ? rozpisZDokladu({
        vat_breakdown:
          rozpisDph.length === 1
            ? [{ ...rozpisDph[0]!, sadzba: Number(form.vat_rate) || rozpisDph[0]!.sadzba, zaklad: Number(form.net_amount) || 0, dph: Number(form.vat_amount) || 0 }]
            : rozpisDph,
      })
    : rozpisZDokladu({ vat_rate: form.vat_rate, zaklad: form.net_amount, dph: form.vat_amount }).concat(
        form.net_amount === "" && form.vat_amount === ""
          ? [{ sadzba: Number(form.vat_rate) || (sadzbyRozpisu[0] ?? 0), zaklad: 0, dph: 0 }]
          : [],
      );
  /*
    Pravidlo DPH (Patrik 13. 11.): zákonná sadzba v deň vystavenia, DPH zo
    základu, súčty = hlavička (`skontrolujDph`, to isté stráži databáza) a
    súčet podľa sadzieb voči sume bločku bez zaokrúhlenia. Nesediaci sa neuloží.
  */
  const vstupKontrolyDph = {
    zaklad: form.net_amount === "" ? null : Number(form.net_amount) || 0,
    dph: form.vat_amount === "" ? null : Number(form.vat_amount) || 0,
    krajina,
    den: form.issue_date || null,
    poloziek: polozky.length || undefined,
    krajinaDodavatela,
    celkomDokladu:
      form.total_amount === ""
        ? null
        : Math.round((Math.abs(Number(form.total_amount) || 0) - (Number(zaokruhlenie) || 0)) * 100) / 100,
    mena: form.currency,
    hotovost: form.payment_method === "hotovost",
  };
  const kontrolaRozpisuDphSadzieb = kontrolaFormulara({ ...vstupKontrolyDph, riadky: rozpisEditora });
  const kontrolaRozpisuDph = neplatitel ? { ok: true, chyby: [] } : kontrolaRozpisuDphSadzieb;
  function zmenRozpisDph(r: RiadokRozpisu[]) {
    // Človek rozpis upravil (napr. prepol návrh 21 % na 12 %) — rozhodol, kontrola netreba.
    setKontrolaQr(null);
    setRozpisDph(r as BlocekVysledok["vat_breakdown"]);
    const s = suctyRozpisu(r);
    const sadzba = hlavnaSadzba(r);
    setForm((f) => ({
      ...f,
      net_amount: s.zaklad.toFixed(2),
      vat_amount: s.dph.toFixed(2),
      vat_rate: sadzba == null ? f.vat_rate : String(sadzba),
    }));
  }
  /*
    Zaokrúhlenie najviac ±0,02 € pri hotovosti, inak ako prijatá faktúra
    (0,50 €, 1 Kč…) — QA 13. 11.: 0,80 € sa uložilo bez varovania, lebo
    kontrola rozpisu porovnáva sumu bločku už bez zaokrúhlenia.
  */
  const maxZaokr = maxZaokruhleniaBlocku(form.payment_method, form.currency || "EUR");
  const zaokruhlenieOk = jePovoleneZaokruhlenieBlocku(zaokruhlenie, form.payment_method, form.currency || "EUR");
  const hlaskaZaokruhlenia = zaokruhlenieOk
    ? null
    : t("Zaokrúhlenie {suma} {mena} je priveľké — najviac ±{max} {mena}. Rozdiel nie je zaokrúhlenie: doplňte ho do rozpisu DPH alebo opravte sumu bločku.", {
        suma: zaokruhlenie.toFixed(2).replace(".", ","),
        max: maxZaokr.toFixed(2).replace(".", ","),
        mena: form.currency || "EUR",
      });
  const kontrolaSumy = kontrolaSumyBlocku({
    celkom: form.total_amount,
    zaklad: form.net_amount,
    dph: form.vat_amount,
    zaokruhlenie,
    platba: form.payment_method,
  });

  /* Bloček prečítaný v skeneri — prevezme sa raz, pri otvorení stránky. */
  useEffect(() => {
    if (search.id || !search.prenos) return;
    let r: BlocekVysledok | null = null;
    try {
      const raw = sessionStorage.getItem(PRENOS_KLUC);
      // Prenos je jednorazový; inak by sa ten istý doklad predvyplnil aj
      // pri ďalšom otvorení stránky.
      sessionStorage.removeItem(PRENOS_KLUC);
      r = raw ? JSON.parse(raw) : null;
    } catch {
      r = null;
    }
    if (!r) {
      toast.error(t("Prečítaný doklad sa nenašiel. Naskenujte ho znova."));
      return;
    }
    applyBlocek(r, { ticho: true });
    void overDuplicitu(r);
    if (r.qr_raw) setQrRaw(r.qr_raw);
    setSource(r.zdroj === "foto" ? "photo" : "qr");
    toast.success(
      r.items.length
        ? t("Doklad prevzatý zo skenera vrátane položiek: {n}", { n: r.items.length })
        : t("Doklad prevzatý zo skenera"),
    );
    // eslint-disable-next-line
  }, []);

  async function uploadToStorage(
    dataUrl: string,
    mime: string,
  ): Promise<{ path: string; size: number } | null> {
    if (!cid) return null;
    const bin = atob(dataUrl.split(",")[1] || "");
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const ext = mime.split("/")[1] || "jpg";
    const path = `${cid}/${crypto.randomUUID()}.${ext}`;
    const { error } = await supabase.storage
      .from("expense-receipts")
      .upload(path, bytes, { contentType: mime });
    if (error) {
      toast.error(error.message);
      return null;
    }
    return { path, size: bytes.length };
  }

  async function handleScanPhoto() {
    const cap = await captureReceipt();
    if (!cap) return;
    setSource("photo");
    setNahladJePdf(false);
    setPreview(cap.dataUrl);
    setLoading(true);
    try {
      const stored = await uploadToStorage(cap.dataUrl, cap.mimeType);
      if (stored) setUploadedFile({ path: stored.path, mime: cap.mimeType, size: stored.size });
      // Na fotke býva aj QR kód — keď sa dá prečítať, doklad príde z Finančnej
      // správy presne, namiesto odhadu z obrázka.
      const qr = await scanQrFromImage(cap.dataUrl);
      /*
        Český QR načítaný skôr (kamerou) a fotka bez čitateľného kódu: číta sa
        spolu — rozpis DPH po sadzbách dá len fotka, sumu a predajcu QR.
      */
      const qrNa = qr?.raw ?? (qrRaw && jeEetQr(qrRaw) ? qrRaw : undefined);
      if (qrNa) {
        setQrRaw(qrNa);
        setSource("qr");
      }
      await precitaj(qrNa, cap.dataUrl);
    } catch (e: any) {
      toast.error(e?.message ?? t("Spracovanie zlyhalo"));
    } finally {
      setLoading(false);
    }
  }

  async function handleScanQr() {
    const res = await scanQrCode();
    if (!res) {
      toast.error(t("QR skener nedostupný alebo zrušený. Použite foto."));
      return;
    }
    setSource("qr");
    setQrRaw(res.raw);
    setLoading(true);
    try {
      await precitaj(res.raw);
    } catch (e: any) {
      toast.error(e?.message ?? t("QR sa nepodarilo spracovať"));
    } finally {
      setLoading(false);
    }
  }

  async function handleFile(file: File) {
    setSource("upload");
    setLoading(true);
    try {
      const reader = new FileReader();
      const dataUrl: string = await new Promise((res, rej) => {
        reader.onload = () => res(String(reader.result));
        reader.onerror = () => rej(reader.error);
        reader.readAsDataURL(file);
      });
      setNahladJePdf(file.type === "application/pdf");
      if (file.type.startsWith("image/") || file.type === "application/pdf") setPreview(dataUrl);
      const stored = await uploadToStorage(dataUrl, file.type || "application/octet-stream");
      if (stored) setUploadedFile({ path: stored.path, mime: file.type, size: stored.size });
      // Faktúra od dodávateľa chodí v PDF a čítať sa dá rovnako ako fotka —
      // len QR kód v nej hľadať netreba, ten je na bločkoch. Doteraz sa PDF
      // len priložilo a všetky údaje sa prepisovali ručne.
      if (file.type.startsWith("image/")) {
        const qr = await scanQrFromImage(dataUrl);
        // Český QR načítaný skôr + fotka bez kódu: rozpis DPH z fotky, suma z QR.
        const qrNa = qr?.raw ?? (qrRaw && jeEetQr(qrRaw) ? qrRaw : undefined);
        if (qrNa) setQrRaw(qrNa);
        const r = await precitaj(qrNa, dataUrl);
        /*
          Nahratá fotka bločku s QR kódom pokladnice je ten istý bloček ako
          odfotený — ide rovno medzi Bločky. So zdrojom „upload“ ho server
          posielal do Nespracovaných. Iný QR (napr. PAY by square na faktúre)
          sa ako bloček nečíta a zdroj ostáva „upload“.
        */
        if (qrNa && jeQrPokladnice(r)) setSource("qr");
      } else if (file.type === "application/pdf") {
        await precitaj(undefined, dataUrl);
      }
    } catch (e: any) {
      toast.error(e?.message ?? t("Nahratie zlyhalo"));
    } finally {
      setLoading(false);
    }
  }

  /**
   * Prenesie prečítaný doklad do formulára.
   *
   * Doklad z Finančnej správy nesie DPH priamo, tak sa nedopočítava — dopočet
   * zo sadzby by na doklade s viacerými sadzbami dal nesprávne číslo.
   */
  function applyBlocek(r: BlocekVysledok, opts?: { ticho?: boolean }) {
    if (r.supplier) updateForm("supplier_name", r.supplier);
    if (r.supplier_ico) updateForm("supplier_ico", r.supplier_ico);
    if (r.supplier_ic_dph) updateForm("supplier_ic_dph", r.supplier_ic_dph);
    if (r.supplier_country) updateForm("supplier_country", r.supplier_country.toUpperCase());
    dodavatelZBlocku.current = { dic: r.supplier_dic, adresa: r.supplier_address };
    if (r.document_number) updateForm("document_number", r.document_number);
    if (r.date) updateForm("issue_date", r.date);
    if (r.currency) updateForm("currency", r.currency);
    if (r.vat_rate != null) updateForm("vat_rate", String(r.vat_rate));
    if (r.total != null) {
      celkomRucne.current = true;
      updateForm("total_amount", String(r.total));
    }

    const total = r.total ?? 0;
    // Zaokrúhlenie bločku nepatrí do základu dane — ide ako vlastná položka.
    const zaokrBlocku = zaokruhlenieZPoloziek(r.items);
    if (r.vat_amount != null) {
      updateForm("vat_amount", r.vat_amount.toFixed(2));
      if (r.net_amount != null) updateForm("net_amount", r.net_amount.toFixed(2));
      else if (total > 0) updateForm("net_amount", (total - zaokrBlocku - r.vat_amount).toFixed(2));
    } else if (total > 0 && r.vat_rate) {
      const net = (total - zaokrBlocku) / (1 + r.vat_rate / 100);
      updateForm("net_amount", net.toFixed(2));
      updateForm("vat_amount", (total - zaokrBlocku - net).toFixed(2));
    }

    if (r.payment_method) updateForm("payment_method", r.payment_method);
    /*
      Palivo na bločku dostane predkontáciu kategórie „Nákup PHM“ (často
      účtovanú pomerom 50/50) samo — ako v Doklado; ostatné položky ostávajú
      na kóde dokladu. Bloček len s palivom dostane aj kategóriu.
    */
    const kodPhm = kody?.podlaKategorie?.palivo?.predkontacia ?? null;
    const polozkyZBlocku = (r.items ?? []).map((p: any) =>
      kodPhm && !p.predkontacia && jePalivo(p.name) ? { ...p, predkontacia: kodPhm } : p,
    );
    setPolozky(polozkyZBlocku);
    if (polozkyZBlocku.length && polozkyZBlocku.every((p: any) => jePalivo(p.name)) && !form.category) {
      updateForm("category", "palivo");
    }
    setRozpisDph(r.vat_breakdown ?? null);
    setKontrolaQr(
      r.qr_raw && jeEetQr(r.qr_raw) && r.kontrola_dph
        ? { dovod: r.kontrola_dph, odhad: Boolean(r.rozpis_odhad) }
        : null,
    );

    setEkasaBadge({ source: r.zdroj, overeny: r.overeny, fs: r.fs_stav });
    if (opts?.ticho) return;
    if (r.zdroj === "ekasa")
      toast.success(
        r.items.length
          ? t("Doklad z Finančnej správy vrátane položiek: {n}", { n: r.items.length })
          : t("Doklad načítaný z Finančnej správy"),
      );
    else if (r.zdroj === "nic") toast.error(r.poznamka ? t(r.poznamka) : t("Nepodarilo sa prečítať nič"));
    else toast.success(t("Polia predvyplnené — skontrolujte ich a uložte"));
  }

  async function precitaj(qr: string | undefined, dataUrl?: string): Promise<BlocekVysledok> {
    const r = (await nacitaj({
      data: { qr, image_data_url: dataUrl, krajina },
    })) as BlocekVysledok;
    applyBlocek(r);
    void overDuplicitu(r);
    return r;
  }

  /*
    Ten istý bloček sa naskenuje ľahko dvakrát — raz v appke, raz na webe.
    Upozornenie je pomoc, nie zákaz: uložiť sa dá aj tak, ale až po potvrdení.
  */
  const najdiDuplikat = useServerFn(findExpenseDuplicateFn);
  const [duplikat, setDuplikat] = useState<any | null>(null);
  async function overDuplicitu(r: BlocekVysledok) {
    setDuplikat(null);
    if (!cid || search.id) return;
    try {
      const n = await najdiDuplikat({
        data: {
          company_id: cid,
          qr_raw: r.qr_raw ?? null,
          supplier_ico: r.supplier_ico ?? null,
          supplier_name: r.supplier ?? null,
          document_number: r.document_number ?? null,
          issue_date: r.date ?? null,
          total_amount: r.total ?? null,
        },
      });
      setDuplikat(n ?? null);
      if (n) toast.warning(t("Tento bloček už vo firme máte — pozrite upozornenie nad formulárom."));
    } catch {
      /* hľadanie duplicity je pomoc navyše */
    }
  }

  /*
    Id nového dokladu pre všetky pokusy o uloženie — keď zápis prešiel, ale
    odpoveď pre výpadok nedošla, ďalší klik nezaloží druhý doklad.
  */
  const idNovehoRef = useRef<string | null>(null);

  /** Rovnaký dodávateľ, deň a suma bez QR — iný nákup sa dá uložiť po potvrdení. */
  function potvrdInyNakup(popis?: string) {
    return potvrd(
      (popis
        ? t("Rovnaký bloček už je uložený: {popis}", { popis })
        : t("Bloček s rovnakým dodávateľom, dňom a sumou už je uložený.")) +
        "\n" +
        t("Ide o iný nákup (napr. dva parkovacie lístky)? Uložte ho aj tak, inak by bol výdavok v účtovníctve dvakrát."),
      { potvrdit: t("Je to iný nákup – uložiť"), zrusit: t("Späť"), nebezpecne: true },
    );
  }

  async function handleSave(spracovat = false, ajDuplicitu = false) {
    if (!cid) {
      toast.error(t("Vyberte firmu"));
      return;
    }
    // Identifikátor z pokladnice eKasa („O-…“) nie je číslo dokladu (Timotea 8. 12.).
    const chybaCisla = chybaCislaBlocku(form.document_number);
    if (chybaCisla) {
      toast.error(t(chybaCisla));
      return;
    }
    // Uložený bloček druhýkrát neuložíme (duplicita-zauctovania.ts); v Nespracovaných len upozorníme.
    /*
      Ten istý QR z eKasy je ten istý nákup — druhýkrát sa neuloží. Bez QR
      (rovnaký dodávateľ, deň a suma) to môžu byť dva nákupy, napr. dva
      parkovacie lístky: po potvrdení sa uloží (audit 8. 11.).
    */
    if (duplikat && !search.id && duplikat.kde !== "nespracovane" && !ajDuplicitu) {
      if (qrRaw?.trim()) {
        toast.error(t("Tento bloček už je uložený — druhýkrát ho uložiť nemožno."));
        return;
      }
      if (!(await potvrdInyNakup())) return;
      ajDuplicitu = true;
    }
    if (duplikat && !search.id && !ajDuplicitu && !(await potvrd(t("Tento bloček už vo firme máte. Uložiť ho aj tak ešte raz?")))) {
      return;
    }
    // Tlačidlo je bez toho zamknuté; toto je poistka pre klávesnicu a doplnky.
    const uhrada = form.payment_method;
    if (!uhrada) {
      toast.error(t("Vyberte spôsob úhrady — hotovosť uberá zo stavu pokladne."));
      return;
    }
    // Zaokrúhlenie nad limit sa neuloží (to isté stráži server).
    if (hlaskaZaokruhlenia) {
      toast.error(hlaskaZaokruhlenia);
      return;
    }
    // Súčet, ktorý nesedí so sumou bločku, sa uloží len po potvrdení.
    if (!(await potvrdRozdielSumy(kontrolaSumy, form.currency || "EUR", t))) return;
    // Rozpis a polia základ/DPH sa rozišli (starý doklad) — neuloží sa, kým sa nezosúladia.
    if (rozpisNesedi) {
      toast.error(t("Rozpis DPH podľa sadzieb nesedí so základom a DPH — upravte riadky rozpisu."));
      return;
    }
    // Zlá sadzba / súčet nesedí s bločkom: doklad sa neuloží (Patrik 13. 11.), okno povie, čo nesedí.
    if (!kontrolaRozpisuDph.ok && !lenNepotvrdenaRucnaDph(kontrolaRozpisuDph)) {
      await potvrdNesuladRozpisu(kontrolaRozpisuDph, t);
      return;
    }
    /*
      DPH ručne potvrdená (Patrik 8. 12.): DPH riadku mimo zaokrúhlenia, ktorú
      človek v poli ešte nepotvrdil, sa opýta teraz; „Späť“ = neukladať.
      Potvrdený rozpis sa skontroluje znova (sadzba ostáva len zo zákonných).
    */
    const poloziekDph = polozky.length || undefined;
    let rozpisPotvrdeny: RiadokRozpisu[] = rozpisEditora;
    if (!neplatitel) {
      const potvrdene = await potvrdOdchylkyPredUlozenim(rozpisEditora, t, form.currency || "EUR", poloziekDph);
      if (!potvrdene) return;
      const k = kontrolaFormulara({ ...vstupKontrolyDph, riadky: potvrdene });
      if (!k.ok) {
        await potvrdNesuladRozpisu(k, t);
        return;
      }
      rozpisPotvrdeny = potvrdene;
    }
    const rucnaDph = !neplatitel && maRucnuDph(rozpisPotvrdeny, poloziekDph);
    const rozpisSurovy = (rozpisNaUlozenie as RiadokRozpisu[] | null) ?? (form.net_amount !== "" ? rozpisEditora : null);
    // Potvrdené riadky nesú `dph_rucne`; bez ručnej DPH sa starý príznak z riadkov zahodí.
    const rozpisKUlozeniu = rozpisSurovy
      ? rucnaDph
        ? oznacRucnuDph(rozpisSurovy, poloziekDph)
        : rozpisSurovy.map(bezRucnej)
      : null;
    /*
      Neplatiteľ bez základu a DPH (rozpis sa mu nepýta): celá suma bločku bez
      zaokrúhlenia je náklad — inak by bloček nemal čo zaúčtovať.
    */
    const bezSumNeplatitela =
      neplatitel && form.net_amount === "" && form.vat_amount === "" && Number(form.total_amount) !== 0 && form.total_amount !== "";
    setSaving(true);
    try {
      const payload = {
        company_id: cid,
        // Ručne zapísaný doklad bez obrázka nie je „fotka“.
        // Úprava importovaného bločku (Doklado, API) mu zdroj nemení — „Nahraté: importom“ ostáva.
        ...(search.id && zdrojSaZachova(ulozeny?.source)
          ? {}
          : { source: zdrojVydavku(source, Boolean(uploadedFile)) }),
        supplier_name: form.supplier_name || null,
        supplier_ico: form.supplier_ico || null,
        supplier_ic_dph: form.supplier_ic_dph || null,
        // Zvolená krajina, inak z IČ DPH (server ju doplní rovnako).
        supplier_country: krajinaDodavatela,
        document_number: form.document_number || null,
        issue_date: form.issue_date || null,
        total_amount: form.total_amount ? Number(form.total_amount) : null,
        vat_amount: form.vat_amount ? Number(form.vat_amount) : bezSumNeplatitela ? 0 : null,
        net_amount: form.net_amount
          ? Number(form.net_amount)
          : bezSumNeplatitela
            ? Math.round((Number(form.total_amount) - zaokruhlenie) * 100) / 100
            : null,
        vat_rate: form.vat_rate ? Number(form.vat_rate) : bezSumNeplatitela ? 0 : null,
        currency: form.currency || "EUR",
        category: form.category || null,
        // Predkontácia a členenie pre Pohodu; prázdne = predvolené z nastavení.
        pohoda_predkontacia: form.pohoda_predkontacia.trim() || null,
        pohoda_clenenie_dph: form.pohoda_clenenie_dph.trim() || null,
        kv_clenenie: form.kv_clenenie || null,
        job_id: form.job_id || null,
        vehicle_id: form.vehicle_id || null,
        stredisko: form.stredisko.trim() || null,
        cinnost: form.cinnost.trim() || null,
        pohoda_rad: form.pohoda_rad.trim() || null,
        int_poznamka: form.int_poznamka.trim() || null,
        pohoda_pokladna: form.pohoda_pokladna.trim() || null,
        // Len pri hotovosti; prázdna = predvolená pokladňa (doplní databáza).
        ...(uhrada === "hotovost" ? { pokladna_id: pokladnaDokladu || null } : {}),
        note: form.note || null,
        file_path: uploadedFile?.path ?? null,
        file_mime: uploadedFile?.mime ?? null,
        file_size: uploadedFile?.size ?? null,
        payment_method: uhrada,
        qr_raw: qrRaw,
        // Položky a rozpis DPH z bločku sa ukladajú tak, ako prišli — z nich
        // je vidieť, za čo sa platilo, aj keď je doklad len jedna suma.
        items: polozky.length ? polozky : null,
        // Rozpis s jednou sadzbou nasleduje polia základ/DPH — inak by export vzal starú sumu.
        vat_breakdown: rozpisKUlozeniu,
        /* Príznak ručnej DPH (kto/kedy/odchýlku doplní spúšťač); rozpis bez
           odchýlky ho zruší. Bez rozpisu sa príznak nemení. */
        ...stlpceRucnejDphKlienta(rozpisPotvrdeny, poloziekDph, rozpisKUlozeniu != null && !neplatitel),
      };
      let stav = search.id ? stavDokladu : "new";
      let presunutyDoNespracovanych = false;
      if (search.id) await updateFn({ data: { id: search.id, patch: payload } });
      else {
        /*
          Server rozhodne sám, kam nový doklad patrí — bloček s QR kódom ide
          rovno medzi Bločky (spracovaný). Hláška aj záložka sa riadia tým, čo
          naozaj uložil, nie predpokladom „nový = nespracovaný“.
        */
        idNovehoRef.current ??= crypto.randomUUID();
        const novy: any = await createFn({
          data: {
            ...payload,
            id: idNovehoRef.current,
            supplier_dic: dodavatelZBlocku.current.dic || null,
            supplier_address: dodavatelZBlocku.current.adresa || null,
            // Český bloček z QR: rozpis na kontrolu (návrh 21 %), kým ho človek nezmenil.
            kontrola_dph: kontrolaQr?.dovod ?? null,
            ...(ajDuplicitu ? { aj_duplicitu: true } : {}),
          },
        });
        if (novy?.status === "processed" && !novy?.nespracovany_id) stav = "processed";
        presunutyDoNespracovanych = Boolean(novy?.nespracovany_id);
      }
      const rovnoSpracovany = !search.id && stav === "processed";
      if (spracovat && search.id) {
        const v = await stavFn({ data: { company_id: cid, ids: [search.id], stav: "processed" } });
        if (v.zmenene) stav = "processed";
        else
          toast.warning(t("Doklad je uložený, ale bez sumy a dátumu sa nedá označiť ako spracovaný."));
      }
      toast.success(
        stav === "processed" && (spracovat || rovnoSpracovany)
          ? t("Doklad uložený a spracovaný")
          : search.id
            ? t("Doklad uložený")
            : presunutyDoNespracovanych
              ? t("Doklad uložený do Nespracovaných dokladov")
              : // Nový doklad v Bločkoch čaká na záložke Nespracované — nie v agende Nespracované doklady.
                t("Bloček uložený v Bločkoch — čaká na spracovanie"),
      );
      /*
       * Zoznam sa otvára na jednom mesiaci a radí sa podľa dátumu vystavenia.
       * Doklad z minulého mesiaca nahratý dnes by tam preto nebol vidieť — tak
       * sa zoznam otvorí rovno na mesiaci, do ktorého doklad patrí.
       */
      const mesiac = (form.issue_date || dnesBratislava()).slice(0, 7);
      navigate({
        to: "/doklady",
        search: {
          mesiac,
          stav:
            stav === "processed"
              ? "spracovane"
              : stav === "exported"
                ? "odovzdane"
                : "nespracovane",
        },
      });
    } catch (e: any) {
      const uz = rozlozChybuBlocku(e?.message);
      if (uz && !ajDuplicitu && !qrRaw?.trim() && !search.id) {
        setSaving(false);
        if (await potvrdInyNakup(uz.popis)) await handleSave(spracovat, true);
        return;
      }
      if (uz)
        toast.error(t("Tento bloček už je uložený: {popis}", { popis: uz.popis }), {
          action: uz.id
            ? {
                label: t("Otvoriť"),
                onClick: () => navigate({ to: "/doklady/novy", search: { id: uz.id } as any }),
              }
            : undefined,
        });
      // Databáza (spúšťač FAKTERO_DPH) odmietla DPH mimo zákonných sadzieb.
      else toast.error(hlaskaSpustacaDph(e) ?? chybaZapisu(e, "Uloženie zlyhalo"));
    } finally {
      setSaving(false);
    }
  }

  async function zmazDoklad() {
    if (!search.id || !(await potvrd(t("Presunúť doklad do koša? Do 90 dní sa dá obnoviť.")))) return;
    try {
      await zmazFn({ data: { id: search.id } });
      toast.success(t("Doklad je v koši"));
      navigate({ to: "/doklady" });
    } catch (e: any) {
      toast.error(chybaZapisu(e, "Nepodarilo sa"));
    }
  }
  async function spracuj() {
    if (!cid || !search.id) return;
    const v = await stavFn({ data: { company_id: cid, ids: [search.id], stav: "processed" } });
    if (v.zmenene) {
      setStavDokladu("processed");
      toast.success(t("Doklad je spracovaný"));
      await obnovUlozeny();
    } else toast.warning(t("Bez sumy, dátumu a spôsobu úhrady sa doklad nedá označiť ako spracovaný."));
  }
  function stiahniSubor() {
    if (preview) window.open(preview, "_blank", "noopener,noreferrer");
  }

  /*
    Zaúčtovať v hlavičke detailu bločku: tlačidlo, keď je miesto, inak v „…“
    (Tony a Patrik 18. 12. 2026). Skočí na časť Základné údaje so zaúčtovaním,
    tak ako tlačidlo v klasickom formulári. Upraviť je tlačidlom vždy.
  */
  const akciaZauctovat: AkciaNavyse | null = ulozeny
    ? {
        ikona: BookCheck,
        label: ulozeny.zauctovane_at ? t("Zaúčtovanie") : t("Zaúčtovať"),
        onClick: skocNaZauctovanie,
      }
    : null;

  if (kompaktne && search.id && ulozeny && !uprava)
    return (
      <>
        <DocumentDetailHeader
          title={t("Bloček")}
          number={ulozeny.document_number}
          meta={<MetaRiadok polozky={[ulozeny.supplier_name, datumNaDoklade(ulozeny.issue_date)]} />}
          primaryAction={
            stavDokladu === "new" ? (
              <PrimarnaAkcia onClick={() => void spracuj()}>
                <CheckCircle2 /> {t("Spracovať")}
              </PrimarnaAkcia>
            ) : null
          }
          secondaryActions={
            <>
              {cid ? (
                <DokladPoradie
                  tabulka="expense_documents"
                  companyId={cid}
                  id={ulozeny.id}
                  createdAt={ulozeny.created_at}
                  onOtvor={(id) => navigate({ to: "/doklady/novy", search: { id } as any })}
                />
              ) : null}
              <SekundarnaAkcia ikona={Pencil} label={t("Upraviť")} onClick={() => setUprava(true)} />
              {akciaZauctovat ? <SekundarnaAkciaNavyse akcia={akciaZauctovat} /> : null}
              <SekundarnaAkcia
                ikona={MessageSquare}
                label={t("Komentáre")}
                onClick={() =>
                  document.getElementById("komentare")?.scrollIntoView({ behavior: "smooth", block: "start" })
                }
              />
              {!ulozeny.exported_at ? (
                <SekundarnaAkcia ikona={Trash2} label={t("Vymazať")} onClick={() => void zmazDoklad()} />
              ) : null}
            </>
          }
          menuActions={
            <>
              <MenuSkupina label={t("Úpravy a zaúčtovanie")}>
                <MenuAkciaNavyse akcia={akciaZauctovat} />
                {ulozeny.exported_at ? (
                  <MenuAkcia ikona={SendHorizontal} onClick={() => void vratZPohody()}>
                    {t(textPoslatOpravu(programOdovzdania), { program: programOdovzdania ?? "" })}
                  </MenuAkcia>
                ) : (
                  <MenuAkcia ikona={ulozeny.locked_at ? LockOpen : Lock} onClick={() => void prepniZamok()}>
                    {ulozeny.locked_at ? t("Odomknúť úpravy") : t("Zamknúť proti úpravám")}
                  </MenuAkcia>
                )}
              </MenuSkupina>
              <MenuSkupina label={t("Ostatné")}>
                <MenuAkcia
                  ikona={ExternalLink}
                  onClick={() => window.open(window.location.href, "_blank", "noopener,noreferrer")}
                >
                  {t("Otvoriť v novej karte")}
                </MenuAkcia>
                {preview ? (
                  <MenuAkcia ikona={Printer} onClick={stiahniSubor}>
                    {t("Vytlačiť / stiahnuť doklad")}
                  </MenuAkcia>
                ) : null}
                {!nahladDetail.zapnuty ? (
                  <MenuAkcia ikona={Eye} onClick={() => nahladDetail.prepni(true)}>
                    {t("Zobraziť vedľa údajov")}
                  </MenuAkcia>
                ) : null}
                {ulozeny.file_path && !ulozeny.exported_at ? (
                  <MenuAkcia ikona={Paperclip} onClick={() => setPresunPrilohy(true)}>
                    {t("Presunúť ako prílohu")}
                  </MenuAkcia>
                ) : null}
                {!zamokBlocku ? (
                  <MenuAkcia ikona={ArrowRightLeft} onClick={() => setPresunBlocku("faktura")}>
                    {t("Presunúť / priradiť")}
                  </MenuAkcia>
                ) : null}
              </MenuSkupina>
            </>
          }
        />
        <PageBody>
          {pasZamku}
          {pasUhrady}
          {ulozeny?.na_kontrolu_dovod ? (
            <AutomatickyZaradena
              id={ulozeny.id}
              tabulka="expense_documents"
              naKontroluAt={ulozeny.na_kontrolu_at}
              naKontroluDovod={ulozeny.na_kontrolu_dovod}
            />
          ) : null}
          {/*
            Ako nespracovaný doklad a detail faktúr v kompaktnom rozložení:
            náhľad skenu s nástrojmi a panel so sekciami (KompaktnyDetail).
            Štítky, stav dokladu, zdrojový mail a schvaľovanie sú navrchu panelu.
          */}
          <BlocekDetailKompaktny
            row={ulozeny}
            nahlad={
              nahladDetail.zapnuty
                ? {
                    // Bez súboru ostáva prázdny náhľad s textom — ako pri prijatej faktúre.
                    subor: !ulozeny.file_path
                      ? null
                      : preview
                      ? {
                          url: preview,
                          nazov: [ulozeny.supplier_name, ulozeny.document_number]
                            .filter(Boolean)
                            .join(" · ") || t("Bloček"),
                          mime: nahladJePdf ? "application/pdf" : "image/jpeg",
                        }
                      : undefined,
                    onSkryt: () => nahladDetail.prepni(false),
                  }
                : null
            }
            nahladUrl={preview}
            kody={kody}
            onZmena={() => void obnovUlozeny()}
            onStiahni={stiahniSubor}
            onVratit={vratZPohody}
            hore={
              cid ? (
                <>
                  {ulozeny.inbox_message_id ? (
                    <div className="flex justify-end">
                      <ZdrojovyMailTlacidlo
                        druh="doklad"
                        id={ulozeny.id}
                        inboxMessageId={ulozeny.inbox_message_id}
                      />
                    </div>
                  ) : null}
                  <OverenieFsStitok blocek={ulozeny} companyId={cid} />
                  <div className="flex flex-wrap items-start gap-3 [&>*]:min-w-0">
                    <StitkyDokladu
                      tabulka="expense_documents"
                      id={ulozeny.id}
                      stitky={ulozeny.stitky ?? []}
                      zamknute={Boolean(ulozeny.exported_at || ulozeny.locked_at)}
                      companyId={cid}
                    />
                    {ciselnikyFirmy.stavy.length ? (
                      <label className="block w-full sm:w-64">
                        <span className="mb-1 block text-xs text-muted-foreground">
                          {t("Stav dokladu")}
                        </span>
                        <VyberStavuDokladu
                          key={ulozeny.id}
                          tabulka="expense_documents"
                          id={ulozeny.id}
                          stavId={ulozeny.stav_id}
                          stavy={ciselnikyFirmy.stavy}
                        />
                      </label>
                    ) : null}
                  </div>
                  <SchvalovaniePanel companyId={cid} agenda="doklad" id={ulozeny.id} />
                </>
              ) : null
            }
          />
          {presunPrilohy && cid ? (
            <PresunAkoPrilohuOkno
              companyId={cid}
              zdroj={{ agenda: "doklad", id: ulozeny.id }}
              onClose={() => setPresunPrilohy(false)}
            />
          ) : null}
          {oknoPresunuBlocku}
        </PageBody>
      </>
    );

  /*
    Uložený doklad so súborom: náhľad dokladu vľavo vedľa formulára (na
    širokej obrazovke), aby sa údaje dali kontrolovať bez otvárania súboru.
  */
  const nahladVedla = Boolean(search.id && preview);

  return (
    <>
      <PageHeader
        title={search.id ? t("Upraviť doklad") : t("Nový doklad")}
        description={t("Naskenujte, odfoťte alebo nahrajte bloček — údaje sa doplnia samé.")}
        action={
          search.id ? (
            <div className="flex flex-wrap gap-2">
              {ulozeny && cid ? (
                <DokladPoradie
                  tabulka="expense_documents"
                  companyId={cid}
                  id={ulozeny.id}
                  createdAt={ulozeny.created_at}
                  onOtvor={(id) => navigate({ to: "/doklady/novy", search: { id } as any })}
                />
              ) : null}
              {ulozeny ? (
                <ZdrojovyMailTlacidlo druh="doklad" id={ulozeny.id} inboxMessageId={ulozeny.inbox_message_id} />
              ) : null}
              <TlacidloZauctovat />
              {ulozeny && !ulozeny.exported_at ? (
                <button
                  type="button"
                  onClick={prepniZamok}
                  title={ulozeny.locked_at ? t("Odomknúť úpravy dokladu") : t("Zamknúť doklad proti úpravám")}
                  className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-3 py-1.5 text-sm font-medium hover:bg-secondary"
                >
                  {ulozeny.locked_at ? <LockOpen className="h-4 w-4" /> : <Lock className="h-4 w-4" />}
                  {ulozeny.locked_at ? t("Odomknúť") : t("Zamknúť")}
                </button>
              ) : null}
              {/* Do koša sa dalo predtým len z Kompaktného rozloženia alebo hromadne zo zoznamu. */}
              {ulozeny && !ulozeny.exported_at ? (
                <button
                  type="button"
                  onClick={() => void zmazDoklad()}
                  className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-3 py-1.5 text-sm font-medium text-destructive hover:bg-secondary"
                >
                  <Trash2 className="h-4 w-4" /> {t("Vymazať")}
                </button>
              ) : null}
              {ulozeny?.file_path && !ulozeny?.exported_at ? (
                <button
                  type="button"
                  onClick={() => setPresunPrilohy(true)}
                  title={t("Je to druhá strana či dodací list k inému dokladu — pripojí sa k nemu ako príloha")}
                  className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-3 py-1.5 text-sm font-medium hover:bg-secondary"
                >
                  {t("Presunúť ako prílohu")}
                </button>
              ) : null}
              {ulozeny && !zamokBlocku ? (
                <button
                  type="button"
                  onClick={() => setPresunBlocku("faktura")}
                  title={t("Úhrada faktúry k prijatej faktúre ako doklad o úhrade, alebo presun do Iných dokladov")}
                  className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-3 py-1.5 text-sm font-medium hover:bg-secondary"
                >
                  <ArrowRightLeft className="h-4 w-4" /> {t("Presunúť / priradiť")}
                </button>
              ) : null}
            </div>
          ) : undefined
        }
      />
      <PageBody>
        {pasZamku}
        {pasUhrady}
        {ulozeny?.na_kontrolu_dovod ? (
          <AutomatickyZaradena
            id={ulozeny.id}
            tabulka="expense_documents"
            naKontroluAt={ulozeny.na_kontrolu_at}
            naKontroluDovod={ulozeny.na_kontrolu_dovod}
          />
        ) : null}
        {search.id && ulozeny && cid ? (
          <div className={nahladVedla ? "mb-4" : "mx-auto mb-4 max-w-3xl"}>
            <OverenieFsStitok blocek={ulozeny} companyId={cid} />
          </div>
        ) : null}
        <RozlozenieSNahladom
          className={nahladVedla ? "grid grid-cols-1 gap-5" : "mx-auto max-w-3xl"}
          /* Na lg (1024 so sidebarom) sa 48rem formulára nezmestí a stĺpec náhľadu by
             spadol na nulu — tam idú polovice, pevná šírka formulára až od xl. */
          stlpceVlavo="lg:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_minmax(0,48rem)]"
          stlpceVpravo="lg:grid-cols-2 xl:grid-cols-[minmax(0,48rem)_minmax(0,1fr)]"
          nahlad={
            nahladVedla ? (
              /* Na lg+ pevná výška z výrezu — náhľad ju vyplní a roluje sa len v ňom. */
              <div className="min-w-0 lg:sticky lg:top-[calc(var(--vyska-hlavicky)+1.5rem)] lg:h-[calc(100vh-var(--vyska-hlavicky)-2.5rem)] lg:self-start">
                <NahladDokladuNastroje
                  url={preview}
                  mime={nahladJePdf ? "application/pdf" : uploadedFile?.mime ?? "image/jpeg"}
                  udaje={ulozeny ? udajeZBlocku(ulozeny) : null}
                />
              </div>
            ) : null
          }
        >
        <div className="min-w-0 space-y-5">
          {kompaktne && search.id && ulozeny ? (
            <button
              type="button"
              onClick={() => setUprava(false)}
              className="text-sm text-primary hover:underline"
            >
              {t("← Späť na detail dokladu")}
            </button>
          ) : null}
          {search.id && ulozeny ? (
            <SumarK
              rozpis={rozpisBlocku(ulozeny)}
              sadzby={sadzbyKrajiny(krajina, ulozeny.issue_date)}
              mena={ulozeny.currency ?? "EUR"}
              celkom={Number(ulozeny.total_amount ?? 0)}
            />
          ) : null}
          {duplikat && (
            <div role="alert" className="dk-pozor rounded-xl border p-4 text-sm">
              <div className="font-semibold">{t("Tento bloček už vo firme máte")}</div>
              <div className="mt-1">
                {duplikat.supplier_name ?? t("Doklad")}
                {duplikat.document_number ? ` ${t("č.")} ${duplikat.document_number}` : ""}
                {duplikat.issue_date
                  ? " " + t("z {datum}", { datum: datumNaDoklade(duplikat.issue_date) })
                  : ""}
                {duplikat.total_amount != null
                  ? " " +
                    t("na {suma}", {
                      suma: formatujMenu(duplikat.total_amount, duplikat.currency ?? "EUR"),
                    })
                  : ""}{" "}
                {duplikat.kde === "nespracovane"
                  ? t("je už v Nespracovaných dokladoch.")
                  : t("je už medzi bločkami.")}{" "}
                <Link
                  to={duplikat.kde === "nespracovane" ? "/nespracovane/$id" : "/doklady/novy"}
                  params={duplikat.kde === "nespracovane" ? ({ id: duplikat.id } as any) : undefined}
                  search={duplikat.kde === "nespracovane" ? undefined : ({ id: duplikat.id } as any)}
                  className="font-medium underline"
                >
                  {t("Otvoriť")}
                </Link>
              </div>
            </div>
          )}
          {!search.id && (
            <div className="grid gap-3 sm:grid-cols-3">
              <button
                onClick={handleScanPhoto}
                disabled={loading}
                className="flex items-center justify-center gap-2 rounded-xl bg-primary px-4 py-4 text-sm font-semibold text-primary-foreground hover:bg-primary-hover disabled:opacity-50"
              >
                <Camera className="h-5 w-5" /> {t("Odfotiť")}
              </button>
              <button
                onClick={handleScanQr}
                disabled={loading}
                className="flex items-center justify-center gap-2 rounded-xl border border-border bg-card px-4 py-4 text-sm font-medium hover:bg-secondary disabled:opacity-50"
              >
                <QrCode className="h-5 w-5" /> {t("QR kód")}
              </button>
              <button
                onClick={() => inputRef.current?.click()}
                disabled={loading}
                className="flex items-center justify-center gap-2 rounded-xl border border-border bg-card px-4 py-4 text-sm font-medium hover:bg-secondary disabled:opacity-50"
              >
                <UploadIcon className="h-5 w-5" /> {t("Nahrať súbor")}
              </button>
              <input
                ref={inputRef}
                type="file"
                accept="image/*,application/pdf"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleFile(f);
                }}
              />
            </div>
          )}

          {!search.id && (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOver(false);
                const f = e.dataTransfer.files?.[0];
                if (f) handleFile(f);
              }}
              className={`rounded-2xl border-2 border-dashed p-8 text-center text-sm transition ${
                dragOver
                  ? "border-primary bg-primary/5"
                  : "border-border bg-card/50 text-muted-foreground"
              }`}
            >
              {t("Potiahnite sem fotku alebo PDF dokladu.")}
            </div>
          )}

          {loading && (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> {t("Spracovávam…")}
            </div>
          )}

          {preview && !nahladVedla && (
            <div className="overflow-hidden rounded-xl border border-border bg-card">
              {nahladJePdf ? (
                <NahladPdf url={preview} />
              ) : (
                <img src={preview} alt={t("náhľad")} className="max-h-72 w-full object-contain" />
              )}
            </div>
          )}

          {qrRaw && (
            <div className="space-y-2">
              {ekasaBadge && (
                <div className="flex flex-wrap gap-2">
                  {ekasaBadge.overeny && (
                    <span className="dk-uspech inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold">
                      ✓ {t("Načítané z Finančnej správy")}
                    </span>
                  )}
                  {/*
                    FS nedostupná (739, timeout) ≠ doklad sa nenašiel — doklad
                    pravdepodobne existuje a overovací beh bloček doplní sám.
                  */}
                  {ekasaBadge.fs === "nedostupna" ? (
                    <span className="dk-pozor inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold">
                      {uidZQr(qrRaw)
                        ? t("Finančná správa je teraz nedostupná — bloček uložíme a overíme ho sami, hneď ako bude dostupná.")
                        : t("Finančná správa je teraz nedostupná — skúste bloček načítať znova o pár minút.")}
                    </span>
                  ) : (
                    ekasaBadge.source === "qr" && (
                      <span className="dk-pozor inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold">
                        {t("Len z QR kódu — doklad sa vo Finančnej správe nenašiel")}
                      </span>
                    )
                  )}
                  {ekasaBadge.source === "foto" && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-secondary px-3 py-1 text-xs font-medium text-muted-foreground">
                      {t("Odhadnuté z fotky — skontrolujte údaje")}
                    </span>
                  )}
                </div>
              )}
              <div className="rounded-lg border border-border bg-secondary/40 p-3 text-xs">
                <div className="mb-1 font-medium">{t("QR obsah")}</div>
                <div className="break-all font-mono">{qrRaw}</div>
              </div>
            </div>
          )}

          {polozky.length > 0 && (
            <div className="overflow-hidden rounded-2xl border border-border bg-card">
              <div className="flex items-center justify-between border-b border-border px-5 py-3">
                <h3 className="text-sm font-semibold">
                  {t("Položky dokladu")} ({polozky.length})
                </h3>
                <button
                  onClick={() => setPolozky([])}
                  className="text-xs text-muted-foreground hover:text-destructive"
                >
                  {t("Odstrániť položky")}
                </button>
              </div>
              {/*
                Ako v Doklado: každá položka ukazuje sadzbu DPH a môže mať
                vlastnú predkontáciu. Predkontácia s pomerom (napr. nafta 50/50)
                rozúčtuje len túto položku; prázdna = predkontácia dokladu.
              */}
              {/*
                Úzky panel: položka je karta (názov, potom množstvo × cena |
                sadzba | spolu, potom predkontácia). Široko riadok tabuľky a
                predkontácia v podriadku — nič sa neposúva vodorovne.
              */}
              <PolozkyKontajner
                className="px-5 pt-2 text-sm"
                stlpce="minmax(0,1fr) minmax(0,9rem) 5rem minmax(0,7rem)"
              >
                <PolozkyHlavicka
                  stlpce={[
                    { text: t("Položka") },
                    { text: t("Množstvo × cena"), vpravo: true },
                    { text: t("Sadzba DPH"), vpravo: true },
                    { text: t("Spolu s DPH"), vpravo: true },
                  ]}
                />
                {polozky.map((p, i) => (
                  <RiadokPolozky key={i} className="items-start">
                    <BunkaPolozky>
                      <span className="break-words">{p.name || "—"}</span>
                    </BunkaPolozky>
                    <BunkaPolozky popis={t("Množstvo × cena")} uzky={5} vpravo>
                      <span className="tabular-nums text-muted-foreground">
                        {formatujMnozstvo(p.quantity, lokalJazyka(jazyk))} ×{" "}
                        {formatovacMeny(form.currency || "EUR", "sk-SK")(p.unit_price)}
                      </span>
                    </BunkaPolozky>
                    <BunkaPolozky popis={t("Sadzba DPH")} uzky={3} vpravo>
                      <span className="rounded-md bg-secondary px-1.5 py-0.5 text-xs font-medium tabular-nums">
                        {p.vat_rate} %
                      </span>
                    </BunkaPolozky>
                    <BunkaPolozky popis={t("Spolu s DPH")} uzky={4} vpravo>
                      <span className="whitespace-nowrap font-medium tabular-nums">
                        {formatovacMeny(
                          form.currency || "EUR",
                          "sk-SK",
                        )(p.total ?? p.quantity * p.unit_price)}
                      </span>
                    </BunkaPolozky>
                    <PodriadokPolozky>
                      <BunkaPolozky popis={t("Predkontácia")} uzky={12} siroky={6} vzdyPopis>
                        <KodPohody
                          pridatPredkontaciu={{ agenda: kody?.agendaPredkontacie }}
                          ariaLabel={t("Predkontácia položky {n}", { n: i + 1 })}
                          value={p.predkontacia ?? ""}
                          onChange={(v) =>
                            setPolozky(
                              polozky.map((x, j) =>
                                j === i ? { ...x, predkontacia: v || null } : x,
                              ),
                            )
                          }
                          moznosti={kody?.predkontacie ?? []}
                          vyber
                          bezPopisu
                          placeholder={t("ako doklad")}
                          className={POLE_POLOZKY}
                        />
                        {p.predkontacia && kody?.pomerove?.includes(p.predkontacia) ? (
                          <span className="block text-[11px] text-primary">
                            {t("rozúčtuje sa pomerom")}
                          </span>
                        ) : null}
                      </BunkaPolozky>
                    </PodriadokPolozky>
                  </RiadokPolozky>
                ))}
              </PolozkyKontajner>
              {!neplatitel && rozpisDph && rozpisDph.length > 0 && (
                <div className="border-t border-border bg-muted/30 px-5 py-2 text-xs text-muted-foreground">
                  {t("Rozpis DPH:")}{" "}
                  {zoradPodlaSadzby(rozpisDph, "sadzba")
                    .map((s) =>
                      t("{sadzba} % — základ {zaklad}, daň {dph}", {
                        sadzba: s.sadzba,
                        zaklad: formatujCislo(s.zaklad),
                        dph: formatujCislo(s.dph),
                      }),
                    )
                    .join(" · ")}
                </div>
              )}
            </div>
          )}

          <div className="rounded-2xl border border-border bg-card p-5">
            <h3 className="mb-4 text-sm font-semibold">{t("Údaje dokladu")}</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field
                label={t("Dodávateľ")}
                value={form.supplier_name}
                onChange={(v) => updateForm("supplier_name", v)}
              />
              <Field
                label={t("IČO")}
                value={form.supplier_ico}
                onChange={(v) => updateForm("supplier_ico", v)}
              />
              <Field
                label={t("IČ DPH")}
                value={form.supplier_ic_dph}
                onChange={(v) => updateForm("supplier_ic_dph", v)}
              />
              {/* Zahraničný bloček nesie sadzby štátu dodávateľa — keď ju IČ DPH neprezradí, vyberie sa tu. */}
              <label className="block">
                <span className="mb-1 block text-xs text-muted-foreground">{t("Krajina dodávateľa")}</span>
                <VyberZoZoznamu
                  ariaLabel={t("Krajina dodávateľa")}
                  value={form.supplier_country}
                  onChange={(v) => updateForm("supplier_country", v)}
                  className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
                  moznosti={[
                    {
                      value: "",
                      label: krajinaZIcDph(form.supplier_ic_dph)
                        ? t("Podľa IČ DPH ({krajina})", { krajina: krajinaZIcDph(form.supplier_ic_dph)! })
                        : t("Tuzemský dodávateľ"),
                    },
                    ...SADZBY_EU.filter((s) => s.kod !== krajina).map((s) => ({
                      value: s.kod,
                      label: `${s.kod} — ${nazovStatu(s.kod, jazyk, s.nazov)}`,
                      popis: t("Zahraničný dodávateľ"),
                    })),
                    ...(form.supplier_country &&
                    form.supplier_country !== krajina &&
                    !SADZBY_EU.some((s) => s.kod === form.supplier_country)
                      ? [{ value: form.supplier_country, label: form.supplier_country }]
                      : []),
                    ...(form.supplier_country === krajina ? [{ value: krajina, label: krajina }] : []),
                  ]}
                />
              </label>
              <Field
                label={t("Číslo dokladu")}
                value={form.document_number}
                onChange={(v) => updateForm("document_number", v)}
              />
              <Field
                label={t("Dátum vystavenia")}
                type="date"
                value={form.issue_date}
                onChange={(v) => updateForm("issue_date", v)}
              />
              {/* Výber ako v Doklado (účtovná položka) — voľný text sa nedal
                  spárovať s predkontáciou ani s pravidlom. */}
              <label className="block">
                <span className="mb-1 block text-xs text-muted-foreground">{t("Kategória")}</span>
                <VyberZoZoznamu
                  ariaLabel={t("Kategória")}
                  value={form.category}
                  onChange={(v) => updateForm("category", v)}
                  className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
                  moznosti={[
                    { value: "", label: t("— vyberte —") },
                    ...(form.category && !KATEGORIE_VYDAVKOV.some((k) => k.kod === form.category)
                      ? [{ value: form.category, label: form.category }]
                      : []),
                    ...KATEGORIE_VYDAVKOV.map((k) => ({ value: k.kod, label: t(k.nazov) })),
                  ]}
                />
              </label>
              {neplatitel ? (
                <PoznamkaNeplatitelaDph className="sm:col-span-2" />
              ) : (
              <div className="min-w-0 sm:col-span-2">
                <span className="mb-1 block text-xs text-muted-foreground">{t("Rozpis DPH podľa sadzieb")}</span>
                <EditorRozpisuDph
                  riadky={rozpisEditora}
                  onChange={zmenRozpisDph}
                  sadzby={sadzbyRozpisu}
                  mena={form.currency || "EUR"}
                  kontrola={kontrolaRozpisuDph}
                  // Český QR: suma je istá, sadzba nie — zmena sadzby prepočíta základ zo sumy.
                  celkomPriZmeneSadzby={sumaZQrEet}
                />
                {/* Uložený bloček s DPH upravenou ručne — kto a kedy ju potvrdil (8. 12.). */}
                {ulozeny && maRucnuDph(rozpisEditora, polozky.length || undefined) ? (
                  <PoznamkaRucnejDph doklad={ulozeny} className="mt-2" />
                ) : null}
                {kontrolaQr ? (
                  <div role="status" data-testid="navrh-sadzby-qr" className="dk-pozor mt-2 rounded-md border p-2.5 text-xs">
                    <div className="font-semibold">
                      {kontrolaQr.odhad
                        ? t("Sadzba DPH z QR kódu nie je známa — rozpis je návrh v 21 %")
                        : t("Rozpis DPH z fotky nesedí so sumou z QR kódu")}
                    </div>
                    <div className="mt-0.5">
                      {kontrolaQr.odhad
                        ? t("Český QR kód nesie len celkovú sumu. Skontrolujte na bločku, či nejde o 12 % (potraviny, ubytovanie…). Kým rozpis nezmeníte, bloček sa uloží na kontrolu.")
                        : kontrolaQr.dovod}
                    </div>
                    {kontrolaQr.odhad && sumaZQrEet != null ? (
                      <div className="mt-2 flex flex-wrap gap-2">
                        {sadzbyRozpisu
                          .filter((s) => s > 0)
                          .map((s) => (
                            <button
                              key={s}
                              type="button"
                              onClick={() => zmenRozpisDph([{ ...rozpisZoSumy(sumaZQrEet, s), vat_category: "standard" }])}
                              className="inline-flex h-7 items-center rounded-md border border-current/30 px-2.5 font-medium hover:bg-background/60"
                            >
                              {t("Celé v {sadzba} %", { sadzba: s })}
                            </button>
                          ))}
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </div>
              )}
              <label className="block">
                <span className="mb-1 block text-xs text-muted-foreground">{t("Zaokrúhlenie (bez DPH)")}</span>
                <VstupZaokruhlenia
                  value={zaokruhlenie || null}
                  onChange={(v) => {
                    /*
                      Zmena zaokrúhlenia prepočíta „Celkom“ = základ + DPH +
                      zaokrúhlenie, aj pri úprave uloženého bločku (kontrola
                      13. 11., chyba 14: Celkom ostal starý a hlášky si protirečili).
                    */
                    celkomRucne.current = false;
                    setPolozky(nastavZaokruhlenie(polozky, v) as BlocekVysledok["items"]);
                  }}
                  className={`w-full rounded-md border bg-background px-3 py-2 text-sm ${
                    hlaskaZaokruhlenia ? "border-destructive" : "border-border"
                  }`}
                />
                {hlaskaZaokruhlenia ? (
                  <span role="alert" className="mt-1 block text-xs text-destructive">
                    {hlaskaZaokruhlenia}
                  </span>
                ) : null}
              </label>
              <Field
                label={t("Celkom")}
                type="number"
                value={form.total_amount}
                onChange={(v) => {
                  celkomRucne.current = true;
                  updateForm("total_amount", v);
                }}
              />
              {!kontrolaRozpisuDph.ok ? (
                <UpozornenieRozpisuDph className="sm:col-span-2" kontrola={kontrolaRozpisuDph} />
              ) : null}
              {!kontrolaSumy.sedi || rozpisNesedi ? (
                <div className="space-y-2 sm:col-span-2">
                  <KontrolaSumyBlocku
                    kontrola={kontrolaSumy}
                    mena={form.currency || "EUR"}
                    onZaokruhlenie={(z) => setPolozky(nastavZaokruhlenie(polozky, z) as BlocekVysledok["items"])}
                  />
                  {rozpisNesedi ? (
                    <p role="alert" className="dk-pozor rounded-md border p-2.5 text-xs">
                      {t("Rozpis DPH podľa sadzieb z bločku nesedí so základom a DPH v poliach — do Pohody ide rozpis. Opravte základ a DPH podľa bločku.")}
                    </p>
                  ) : null}
                </div>
              ) : null}
              {/*
                Výber, nie voľný text. Neplatný kód meny sa zapíše do databázy
                a formátovanie súm ho potom dostane rovno odtiaľ — presne tak
                raz ostal prehľad prázdny.
              */}
              <label className="block">
                <span className="mb-1 block text-xs text-muted-foreground">{t("Mena")}</span>
                <select
                  value={form.currency}
                  onChange={(e) => updateForm("currency", e.target.value)}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                >
                  {MENY.map((m) => (
                    <option key={m.code} value={m.code}>
                      {m.code} {m.symbol} — {t(m.name)}
                    </option>
                  ))}
                </select>
              </label>
              {/* Rozhoduje o stave pokladne: kartou ani prevodom hotovosť neubudne. */}
              <div>
                <label className="mb-1 block text-xs text-muted-foreground">
                  {t("Platené")}
                  {!form.payment_method && (
                    <span className="ml-2 rounded-full bg-primary px-2 py-0.5 text-[11px] font-semibold text-primary-foreground">
                      {t("Povinné")}
                    </span>
                  )}
                </label>
                <select aria-label={t("Platené")}
                  value={form.payment_method}
                  onChange={(e) => updateForm("payment_method", e.target.value as never)}
                  className={`w-full rounded-md border bg-background px-3 py-2 text-sm ${
                    form.payment_method
                      ? "border-border"
                      : "border-primary/60 ring-2 ring-primary/15"
                  }`}
                >
                  <option value="">{t("Vyberte…")}</option>
                  <option value="hotovost">{t("Hotovosťou")}</option>
                  <option value="karta">{t("Kartou")}</option>
                  <option value="prevod">{t("Prevodom")}</option>
                </select>
                {!form.payment_method && (
                  <p className="mt-1 text-xs text-primary">
                    {t("Bez toho sa doklad uložiť nedá — hotovosť uberá zo stavu pokladne.")}
                  </p>
                )}
              </div>
              {form.payment_method === "hotovost" && (
                <VyberPokladne
                  pokladne={pokladne}
                  value={pokladnaDokladu}
                  onChange={(id) => updateForm("pokladna_id", id)}
                  disabled={Boolean(ulozeny?.exported_at)}
                />
              )}
              {search.id && cid ? (
                <div className="sm:col-span-2">
                  {ulozeny ? (
                    <div className="mb-3">
                      <StitkyDokladu
                        tabulka="expense_documents"
                        id={search.id}
                        stitky={ulozeny.stitky ?? []}
                        zamknute={Boolean(ulozeny.exported_at || ulozeny.locked_at)}
                        companyId={cid}
                      />
                    </div>
                  ) : null}
                  {ulozeny ? (
                    <div className="mb-3 grid grid-cols-1 gap-3 sm:grid-cols-2 [&>*]:min-w-0">
                      {ciselnikyFirmy.stavy.length ? (
                        <label className="block">
                          <span className="mb-1 block text-sm font-medium">{t("Stav dokladu")}</span>
                          <VyberStavuDokladu
                            key={ulozeny.id}
                            tabulka="expense_documents"
                            id={ulozeny.id}
                            stavId={ulozeny.stav_id}
                            stavy={ciselnikyFirmy.stavy}
                          />
                        </label>
                      ) : null}
                      <div className="sm:col-span-2">
                        <KomentarDokladu tabulka="expense_documents" id={ulozeny.id} komentar={ulozeny.komentar} />
                      </div>
                    </div>
                  ) : null}
                  <SchvalovaniePanel companyId={cid} agenda="doklad" id={search.id} />
                  <div className="mt-3">
                    <KomentarePanel companyId={cid} agenda="doklad" id={search.id} />
                  </div>
                  <div className="mt-3">
                    <KtoKedyDokladu companyId={cid} agenda="doklad" row={ulozeny} />
                  </div>
                  <div className="mt-3">
                    <HistoriaDokladu companyId={cid} agenda="doklad" id={search.id} row={ulozeny} />
                  </div>
                  <div className="mt-3">
                    <PrilohyFaktury
                      druh="expense"
                      dokladId={search.id}
                      mozeMenit={!ulozeny?.exported_at}
                    />
                  </div>
                  {presunPrilohy ? (
                    <PresunAkoPrilohuOkno
                      companyId={cid}
                      zdroj={{ agenda: "doklad", id: search.id }}
                      onClose={() => setPresunPrilohy(false)}
                    />
                  ) : null}
                  {oknoPresunuBlocku}
                </div>
              ) : null}
              <div
                id="zauctovanie"
                className="sm:col-span-2 scroll-mt-24 rounded-md border border-border p-3 transition-shadow"
              >
                <div className="mb-2 text-sm font-semibold">
                  {t("Zaúčtovanie (Pohoda)")}
                </div>
                <UpozornenieDuplicity druh="blocek" druhe={duplicityBlocku} className="mb-3" />
                {ulozeny?.exported_at && (
                  <div className="dk-pozor mb-3 flex flex-wrap items-center gap-2 rounded-md border p-2 text-sm">
                    {t(textOdovzdanyDoklad(programOdovzdania), { program: programOdovzdania ?? "" })}
                    <span className="ml-auto flex flex-wrap gap-2">
                      <OpravitZauctovanie
                        row={ulozeny}
                        druh="doklad"
                        // Formulár drží kódy vo vlastnom stave — po oprave sa načíta celý znova.
                        onZmena={() => window.location.reload()}
                        className="inline-flex items-center gap-1.5 rounded-md border border-input bg-card px-2 py-1 text-xs font-semibold text-foreground hover:bg-secondary"
                      />
                      <button
                        type="button"
                        onClick={vratZPohody}
                        className="inline-flex items-center gap-1.5 rounded-md border border-input bg-card px-2 py-1 text-xs font-semibold text-foreground hover:bg-secondary"
                      >
                        {t(textPoslatOpravu(programOdovzdania), { program: programOdovzdania ?? "" })}
                      </button>
                    </span>
                  </div>
                )}
                {ulozeny ? (
                  <div className="mb-3">
                    <HistoriaOdovzdania
                      row={ulozeny}
                      druh="doklad"
                      onZmena={() => window.location.reload()}
                    />
                  </div>
                ) : null}
                {/* Zaúčtované automatom má vlastný štítok so „Zmeniť“ (AutoZauctovanieOdznak). */}
                {ulozeny?.zauctovane_at &&
                !ulozeny.exported_at &&
                !ulozeny.locked_at &&
                !["pravidlo", "zvyk", "ai"].includes(String(ulozeny.zauctovanie_zdroj ?? "")) ? (
                  <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
                    <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                      <CheckCircle2 className="h-4 w-4 text-primary" /> {t("Zaúčtované")}
                    </span>
                    <button
                      type="button"
                      onClick={() => void zrusitZauctovanie()}
                      disabled={rusimZauctovanie}
                      className="inline-flex items-center gap-1.5 rounded-md border border-input bg-card px-2 py-1 text-xs font-semibold text-foreground hover:bg-secondary disabled:opacity-50"
                    >
                      {t("Zrušiť zaúčtovanie")}
                    </button>
                  </div>
                ) : null}
                {ulozeny && !ulozeny.exported_at && (
                  <div className="mb-3">
                    <AutoZauctovanieOdznak
                      typ="blocek"
                      row={ulozeny}
                      // Formulár drží kódy vo vlastnom stave — po potvrdení sa načíta celý znova.
                      onZmena={() => window.location.reload()}
                    />
                  </div>
                )}
                {cid ? (
                  <div className="mb-3">
                  <VyberPravidla
                    companyId={cid}
                    doklad={{
                      ...form,
                      pravidlo_id: ulozeny?.pravidlo_id ?? null,
                      created_by: ulozeny?.created_by ?? null,
                      predmet_mailu: ulozeny?.predmet_mailu ?? null,
                      odosielatel_mailu: ulozeny?.odosielatel_mailu ?? null,
                    }}
                    zaklad={{
                      predkontacia: form.pohoda_predkontacia,
                      clenenie: form.pohoda_clenenie_dph,
                      kategoria: form.category,
                      kv: form.kv_clenenie,
                      pokladna: form.pohoda_pokladna,
                    }}
                    onPouzi={(p) => {
                      if (p.predkontacia) updateForm("pohoda_predkontacia", p.predkontacia);
                      if (p.clenenie_dph) updateForm("pohoda_clenenie_dph", p.clenenie_dph);
                      if (p.kategoria) updateForm("category", p.kategoria as any);
                      if (p.kv_clenenie) updateForm("kv_clenenie", p.kv_clenenie);
                      if (p.pokladna) updateForm("pohoda_pokladna", p.pokladna);
                    }}
                    onPredloha={(p) => {
                      // Predloha prepíše len to, čo má vyplnené.
                      if (p.predkontacia) updateForm("pohoda_predkontacia", p.predkontacia);
                      if (p.clenenie_dph) updateForm("pohoda_clenenie_dph", p.clenenie_dph);
                      if (p.kv_clenenie) updateForm("kv_clenenie", p.kv_clenenie);
                      if (p.pokladna) updateForm("pohoda_pokladna", p.pokladna);
                      if (p.rad) updateForm("pohoda_rad", p.rad);
                      if (p.poznamka) updateForm("int_poznamka", p.poznamka);
                    }}
                  />
                  </div>
                ) : null}
                <div className="grid max-w-2xl grid-cols-1 gap-3 [&>*]:min-w-0">
                  <label className="block">
                    <span className="mb-1 block text-sm font-medium">{t("Predkontácia")}</span>
                    <KodPohody
                      pridatPredkontaciu={{ agenda: kody?.agendaPredkontacie }}
                      ariaLabel={t("Predkontácia")}
                      odkazNaCiselnik
                      value={form.pohoda_predkontacia}
                      onChange={(v) => updateForm("pohoda_predkontacia", v)}
                      moznosti={zoradPodlaDokladu(kody?.predkontacie ?? [], {
                        typ: "blocek",
                        platba: form.payment_method,
                      })}
                      placeholder={
                        kody?.podlaKategorie?.[form.category]?.predkontacia ??
                        kody?.predvolenaPredkontacia ??
                        t("predvolená z nastavení")
                      }
                      className="h-11 w-full min-w-0 rounded-md border border-border bg-background px-3 text-sm"
                      vyber
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-sm font-medium">{t("Členenie DPH")}</span>
                    <KodPohody
                      ariaLabel={t("Členenie DPH")}
                      value={form.pohoda_clenenie_dph}
                      onChange={(v) => updateForm("pohoda_clenenie_dph", v)}
                      moznosti={kody?.clenenia ?? []}
                      vyber
                      placeholder={
                        kody?.podlaKategorie?.[form.category]?.clenenie ??
                        kody?.predvoleneClenenie ??
                        t("predvolené z nastavení")
                      }
                      className="h-11 w-full min-w-0 rounded-md border border-border bg-background px-3 text-sm"
                    />
                  </label>
                <label className="block">
                  <span className="mb-1 block text-sm font-medium">
                    {t("Členenie kontrolného výkazu DPH")}
                  </span>
                  <VyberKvDph
                    value={form.kv_clenenie}
                    onChange={(v) => updateForm("kv_clenenie", v)}
                    moznosti={KV_PRIJATE}
                    pravidlo={ulozeny ? null : kvPredvyplnenie.pravidlo}
                    auto={form.vat_amount === "" ? undefined : kvAutoBlocku(
                      {
                        vat_amount: Number(String(form.vat_amount).replace(",", ".")) || 0,
                        vat_breakdown: ulozeny?.vat_breakdown,
                        odpocet: ulozeny?.odpocet,
                        pohoda_clenenie_dph:
                          form.pohoda_clenenie_dph ||
                          kody?.podlaKategorie?.[form.category]?.clenenie ||
                          kody?.predvoleneClenenie,
                      },
                      { predvolene: kody?.predvoleneKv },
                    )}
                    className="h-11 w-full min-w-0 rounded-md border border-border bg-background px-3 text-sm"
                  />
                </label>
                </div>
                <div className="mt-3 grid max-w-2xl grid-cols-1 gap-3 [&>*]:min-w-0">
                  <label className="block">
                    <span className="mb-1 block text-sm font-medium">{t("Stredisko")}</span>
                    <KodPohody
                      ariaLabel={t("Stredisko")}
                      value={form.stredisko}
                      onChange={(v) => updateForm("stredisko", v)}
                      moznosti={kody?.strediska ?? []}
                      placeholder={kody?.predvoleneStredisko ?? "—"}
                      className="h-11 w-full min-w-0 rounded-md border border-border bg-background px-3 text-sm"
                      vyber
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-sm font-medium">{t("Činnosť")}</span>
                    <KodPohody
                      ariaLabel={t("Činnosť")}
                      value={form.cinnost}
                      onChange={(v) => updateForm("cinnost", v)}
                      moznosti={kody?.cinnosti ?? []}
                      placeholder="—"
                      className="h-11 w-full min-w-0 rounded-md border border-border bg-background px-3 text-sm"
                      vyber
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-sm font-medium">
                      {t("Číselný rad v Pohode")}
                    </span>
                    <KodPohody
                      ariaLabel={t("Číselný rad v Pohode")}
                      value={form.pohoda_rad}
                      onChange={(v) => updateForm("pohoda_rad", v)}
                      moznosti={kody?.rady ?? []}
                      placeholder={kody?.predvolenyRad ?? t("predvolený v Pohode")}
                      className="h-11 w-full min-w-0 rounded-md border border-border bg-background px-3 text-sm"
                      vyber
                    />
                  </label>
                </div>
                {form.payment_method === "hotovost" && (kody?.pokladne?.length ?? 0) > 0 && (
                  <label className="mt-3 block sm:max-w-xs">
                    <span className="mb-1 block text-sm font-medium">
                      {t("Pokladňa v Pohode")}
                    </span>
                    <KodPohody
                      ariaLabel={t("Pokladňa v Pohode")}
                      value={form.pohoda_pokladna}
                      onChange={(v) => updateForm("pohoda_pokladna", v)}
                      moznosti={kody?.pokladne ?? []}
                      placeholder={t("predvolená")}
                      className="h-11 w-full min-w-0 rounded-md border border-border bg-background px-3 text-sm"
                      vyber
                    />
                  </label>
                )}
                <div className="mt-3 grid max-w-2xl grid-cols-1 gap-3 [&>*]:min-w-0">
                  <JobPicker
                    value={form.job_id}
                    onChange={(v) => updateForm("job_id", v)}
                    label={t("Zákazka")}
                  />
                  <VozidloPicker
                    value={form.vehicle_id}
                    onChange={(v) => updateForm("vehicle_id", v)}
                  />
                  <label className="block">
                    <span className="mb-1 block text-sm font-medium">
                      {t("Interná poznámka pre účtovníka")}
                    </span>
                    <input
                      value={form.int_poznamka}
                      onChange={(e) => updateForm("int_poznamka", e.target.value)}
                      maxLength={240}
                      className="h-11 w-full min-w-0 rounded-md border border-border bg-background px-3 text-sm"
                    />
                  </label>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  {t("Prázdne = podľa kategórie alebo predvolené pre bločky z")}{" "}
                  <Link to="/uctovnictvo/predkontacie" className="underline">
                    {t("nastavení predkontácií")}
                  </Link>{" "}
                  {t("alebo z pravidla automatického účtovania.")}
                </p>
                {search.id && ulozeny && cid ? (
                  <RozuctovaniePanel
                    companyId={cid}
                    druh="doklad"
                    id={search.id}
                    rozpis={rozpisBlocku(ulozeny)}
                    ulozene={ulozeny.rozuctovanie}
                    navrhy={kody}
                    kody={{
                      predkontacia:
                        form.pohoda_predkontacia || kody?.predvolenaPredkontacia || null,
                      clenenie: form.pohoda_clenenie_dph || kody?.predvoleneClenenie || null,
                    }}
                    zamknute={!!ulozeny.exported_at}
                    onZmena={obnovUlozeny}
                  />
                ) : (
                  <p className="mt-2 text-xs text-muted-foreground">
                    {t("Rozúčtovať na viac predkontácií sa dá po uložení dokladu.")}
                  </p>
                )}
              </div>
              <div className="sm:col-span-2">
                <div className="mb-1 flex flex-wrap items-center gap-2">
                  <label className="text-xs text-muted-foreground">{t("Poznámka")}</label>
                  {sablony.length > 0 && (
                    <select
                      value=""
                      aria-label={t("Vložiť preddefinovanú poznámku")}
                      onChange={(e) => {
                        if (e.target.value)
                          updateForm(
                            "note",
                            form.note ? `${form.note}\n${e.target.value}` : e.target.value,
                          );
                      }}
                      className="rounded-md border border-input bg-background px-2 py-0.5 text-xs"
                    >
                      <option value="">{t("vložiť preddefinovanú…")}</option>
                      {sablony.map((text) => (
                        <option key={text} value={text}>
                          {text.length > 60 ? `${text.slice(0, 60)}…` : text}
                        </option>
                      ))}
                    </select>
                  )}
                  {form.note.trim() && !sablony.includes(form.note.trim()) && (
                    <button
                      type="button"
                      onClick={async () => {
                        if (!cid) return;
                        const r = await sablonyFn({
                          data: { company_id: cid, agenda: "blocek", pridat: form.note.trim() },
                        });
                        setSablony(r.zoznam);
                        toast.success(t("Poznámka uložená medzi preddefinované"));
                      }}
                      className="text-xs text-primary hover:underline"
                    >
                      {t("uložiť ako preddefinovanú")}
                    </button>
                  )}
                </div>
                <textarea aria-label={t("Poznámka")}
                  value={form.note}
                  onChange={(e) => updateForm("note", e.target.value)}
                  rows={2}
                  className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                onClick={() => navigate({ to: "/doklady" })}
                className="rounded-md border border-border px-4 py-2 text-sm hover:bg-secondary"
              >
                {t("Zrušiť")}
              </button>
              {search.id && stavDokladu === "new" && (
                <button
                  onClick={() => handleSave(true)}
                  disabled={saving || !form.payment_method}
                  className="inline-flex items-center gap-1.5 rounded-md border border-primary/40 bg-primary/10 px-4 py-2 text-sm font-semibold text-primary-hover hover:bg-primary/15 disabled:opacity-50"
                >
                  <CheckCircle2 className="h-4 w-4" /> {t("Uložiť a spracovať")}
                </button>
              )}
              <button
                onClick={() => handleSave()}
                disabled={saving || !form.payment_method}
                className="inline-flex items-center gap-1.5 rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary-hover disabled:opacity-50"
              >
                <Save className="h-4 w-4" />{" "}
                {form.payment_method ? t("Uložiť doklad") : t("Vyberte spôsob úhrady")}
              </button>
            </div>
          </div>
        </div>
        </RozlozenieSNahladom>
      </PageBody>
    </>
  );
}

function Field({
  label,
  value,
  onChange,
  type = "text",
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
  placeholder?: string;
}) {
  // Menovka musí patriť k políčku, inak ju čítačka obrazovky ani doplnenie
  // údajov v prehliadači k ničomu nepriradia.
  return (
    <label className="block">
      <span className="mb-1 block text-xs text-muted-foreground">{label}</span>
      {/*
        Sumy: textové pole s desatinnou klávesnicou namiesto type="number" —
        to v slovenskom prostredí čiarku nevzalo a sumu sa nedalo prepísať.
        Čiarka sa hneď zmení na bodku, aby ostatné výpočty (Number) sedeli.
      */}
      <input
        type={type === "number" ? "text" : type}
        inputMode={type === "number" ? "decimal" : undefined}
        value={value}
        onChange={(e) => {
          if (type !== "number") return onChange(e.target.value);
          const v = e.target.value.replace(/\s/g, "").replace(",", ".");
          if (/^-?\d*\.?\d*$/.test(v)) onChange(v);
        }}
        placeholder={placeholder}
        className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
      />
    </label>
  );
}
