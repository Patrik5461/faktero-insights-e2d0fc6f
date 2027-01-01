import { JAZYKY_DOKLADU } from "@/lib/faktero/faktura-jazyk";
import { useJazykFirmyDokladov } from "@/lib/faktero/jazyk-firmy-dokladov";
import { useKrajinaDane } from "@/lib/faktero/krajina-firmy";
import { useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { getActiveCompanyId } from "@/lib/faktero/active-company";
import { PageHeader, PageBody } from "@/components/faktero/AppShell";
import { Plus, Pencil, Trash2, RotateCcw, Upload, Users } from "lucide-react";
import { ImportOdberatelovOkno } from "@/components/faktero/ImportOdberatelovOkno";
import { toast } from "sonner";
import { useT } from "@/lib/i18n/useT";
import { useZatvorNaEscape } from "@/hooks/useZatvorNaEscape";
import { useServerFn } from "@tanstack/react-start";
import { triggerEventFn } from "@/lib/faktero/email.functions";
import { IcoLookupButton } from "@/components/faktero/IcoLookupButton";
import { CompanyNameAutocomplete } from "@/components/faktero/CompanyNameAutocomplete";
import { OverenieVies } from "@/components/faktero/OverenieVies";
import { EfakturaKartaOdberatela, EfakturaOdznak } from "@/components/faktero/EfakturaOdberatela";
import { overEfakturuOdberatelaFn } from "@/lib/faktero/efaktura/efaktura-odberatela.functions";
import { peppolIdNaOverenie } from "@/lib/faktero/efaktura/efaktura-odberatela";
import { mergeCompanyAutofill } from "@/lib/faktero/company-autofill";
import { findCustomerByIcoFn } from "@/lib/faktero/company-lookup.functions";
import { JobPicker } from "@/components/faktero/JobPicker";
import { usePagedList } from "@/hooks/usePagedList";
import {
  Pagination,
  PageSizeSelect,
  ConfirmDialog,
  BulkBar,
  DeletedToggle,
  EmptyState,
} from "@/components/faktero/ListControls";
import { NacitavanieStav } from "@/components/faktero/web/StavyObsahu";
import { KlikatelnyRiadok } from "@/components/faktero/KlikatelnyRiadok";
import { useKlikNaRiadok } from "@/hooks/useKlikNaRiadok";
import { cn } from "@/lib/utils";
import { Kopirovatelne, TlacidloKopirovat } from "@/components/faktero/Kopirovat";
import {
  FsIndexStitok,
  FsRizikaPanel,
  FsRizikoIkona,
  zabudniFsPartnerov,
} from "@/components/faktero/FsZoznamy";
import { fsPartneriFn } from "@/lib/faktero/fs-zoznamy.functions";
import { predvyplnZVstupu } from "@/lib/faktero/partner-zo-vstupu";
import { idNavyseKIlike } from "@/lib/faktero/hladanie-tolerantne";
import { useDohladaniePartnera } from "@/hooks/useDohladaniePartnera";
import { StavDohladaniaPartnera } from "@/components/faktero/StavDohladaniaPartnera";
import { rizikaPartnera, zavaznostRizik } from "@/lib/faktero/fs-zoznamy";
import { DalsieEmailyEditor, DalsieEmailyZoznam } from "@/components/faktero/DalsieEmaily";
import {
  chybyDalsichEmailov,
  dalsieEmailyNaZapis,
  normalizujDalsieEmaily,
  type DalsiEmail,
} from "@/lib/faktero/dalsie-emaily";

/** Fyzická osoba nemá IČO ani daňové čísla — formulár sa jej prispôsobí. */
function jeFyzicka(c: { typ?: string | null }): boolean {
  return (c.typ ?? "firma") === "fyzicka";
}

type Customer = {
  id?: string;
  name: string;
  ico?: string;
  dic?: string;
  ic_dph?: string;
  street?: string;
  city?: string;
  zip?: string;
  country?: string;
  email?: string;
  /** Ďalšie e-maily (účtovníctvo, sklad…) — hlavný ostáva v `email`. */
  dalsie_emaily?: DalsiEmail[];
  phone?: string;
  contact_person?: string;
  notes?: string;
  /** „firma" alebo „fyzicka" — fyzická osoba nemá IČO ani daňové čísla. */
  typ?: string;
  /** Posledné overenie IČ DPH vo VIES. */
  vies_platne?: boolean | null;
  vies_overene_at?: string | null;
  /** Ručne zadané Peppol ID — prednosť pred odvodeným z DIČ. */
  peppol_id?: string | null;
  /** Prijíma eFaktúru (ano/nie/neznamy/chyba) — zapisuje server po overení. */
  efaktura_stav?: string | null;
  efaktura_poskytovatel?: string | null;
  efaktura_overene_at?: string | null;
  /** Doplní sa do nového dokladu tohto odberateľa. */
  default_job_id?: string | null;
  /** Cenová skupina — jej zľava a dohodnuté ceny sa premietnu do dokladu. */
  price_group_id?: string | null;
  /** Individuálna zľava v %. Prebíja zľavu cenovej skupiny, nesčítava sa s ňou. */
  discount_percent?: number | string | null;
  /** Predvolený jazyk dokladov pre tohto odberateľa. */
  invoice_language?: string | null;
  /** Písomná dohoda o samofakturácii — od kedy smieme vyhotovovať faktúry za neho. */
  samofakturacia_od?: string | null;
  samofakturacia_do?: string | null;
  samofakturacia_dohoda?: string | null;
  /** Role v spoločnom adresári — aspoň jedna musí platiť. */
  odberatel?: boolean;
  dodavatel?: boolean;
  /** Účet dodávateľa — doplní sa do prijatej faktúry. */
  iban?: string | null;
  /** Leitweg-ID nemeckého úradu — ide do XRechnung ako Buyer reference (BT-10). */
  leitweg_id?: string | null;
  swift?: string | null;
  /** Partner chce na dokladoch číslo objednávky — bez neho Faktero upozorní. */
  povinne_cislo_objednavky?: boolean;
};

export type Rola = "odberatel" | "dodavatel";

/** Texty stránky podľa toho, či je otvorený zoznam odberateľov alebo dodávateľov. */
const TEXTY = {
  odberatel: {
    titulok: "Odberatelia",
    popis: "Vaši zákazníci a ich fakturačné údaje.",
    novy: "Nový odberateľ",
    upravit: "Upraviť odberateľa",
    vymazany: "Odberateľ vymazaný",
    ziadni: "Žiadni odberatelia.",
    ziadniVymazani: "Žiadni vymazaní odberatelia.",
    karta: "Otvoriť kartu odberateľa",
    vymazatJedneho: "Naozaj chcete vymazať tohto odberateľa?",
    vymazatViac: "Vymazať {n} odberateľov?",
    natrvaloViac: "Natrvalo vymazať {n} odberateľov?",
    skryti: "Vybraní odberatelia budú skrytí z rozhrania.",
    natrvaloSprava: "Odberatelia sa odstránia natrvalo. Doklady ostanú — nesú si vlastný odpis údajov.",
    skrytyJeden: "{meno} bude skrytý z rozhrania. Existujúce faktúry ostanú.",
    cesta: "/odberatelia",
  },
  dodavatel: {
    titulok: "Dodávatelia",
    popis: "Firmy, od ktorých nakupujete — vyberajú sa pri prijatej faktúre a objednávke.",
    novy: "Nový dodávateľ",
    upravit: "Upraviť dodávateľa",
    vymazany: "Dodávateľ vymazaný",
    ziadni: "Žiadni dodávatelia.",
    ziadniVymazani: "Žiadni vymazaní dodávatelia.",
    karta: "Otvoriť kartu dodávateľa",
    vymazatJedneho: "Naozaj chcete vymazať tohto dodávateľa?",
    vymazatViac: "Vymazať {n} dodávateľov?",
    natrvaloViac: "Natrvalo vymazať {n} dodávateľov?",
    skryti: "Vybraní dodávatelia budú skrytí z rozhrania.",
    natrvaloSprava: "Dodávatelia sa odstránia natrvalo. Doklady ostanú — nesú si vlastný odpis údajov.",
    skrytyJeden: "{meno} bude skrytý z rozhrania. Existujúce faktúry ostanú.",
    cesta: "/dodavatelia",
  },
} as const;

const EMPTY: Customer = { name: "", country: "SK", typ: "firma" };

/**
 * Spoločný adresár: ten istý zoznam kontaktov raz ako Odberatelia, raz ako
 * Dodávatelia (ako v Pohode). Firma, ktorá je oboje, je v ňom raz.
 */
export function KontaktyStranka({
  rola,
  otvoritNovy,
  hladat,
}: {
  rola: Rola;
  otvoritNovy?: boolean;
  /** Text z hľadania v hlavičke (`?q=`) — zoznam sa otvorí vyhľadaný. */
  hladat?: string;
}) {
  const T = TEXTY[rola];
  const { t } = useT();
  const PRAZDNY: Customer = {
    ...EMPTY,
    odberatel: rola === "odberatel",
    dodavatel: rola === "dodavatel",
  };
  // Filter podľa zoznamov FS (index spoľahlivosti, rizikoví) — pozri useFsFilterKontaktov.
  const [fsFilter, setFsFilter] = useState<FsFilter>("");
  const fs = useFsFilterKontaktov(rola, fsFilter);
  // Filter eFaktúry — len keď stĺpce existujú (migrácia customers_efaktura_stav).
  const [efFilter, setEfFilter] = useState<"" | "ano" | "nie" | "neoverene">("");
  const maEfStlpce = useMaEfakturuStlpce();
  const overEf = useServerFn(overEfakturuOdberatelaFn);
  // Hľadanie bez diakritiky a s preklepom — doplnok k `ilike` (useTolerantneKontakty).
  // Kandidáti majú ten istý filter FS ako zoznam.
  const fsKandidat = useMemo(() => {
    if (!fsFilter) return null;
    if (!fs.podmienka) return () => false;
    const { ids, negovat } = fs.podmienka;
    const mnozina = new Set(ids);
    return (id: string) => (negovat ? !mnozina.has(id) : mnozina.has(id));
  }, [fsFilter, fs.podmienka]);
  const tolerantne = useTolerantneKontakty(rola, fsKandidat);
  const list = usePagedList({
    resource: "customers",
    searchColumns: ["name", "ico", "email"],
    hladanieNavyse: tolerantne.navyse,
    equals: { [rola]: true },
    upravDotaz: (q: any) => {
      if (maEfStlpce && efFilter) {
        if (efFilter === "neoverene") {
          // Len tí, čo majú čo overiť (firma s DIČ / IČ DPH alebo Peppol ID).
          q = q
            .neq("typ", "fyzicka")
            .or("efaktura_stav.is.null,efaktura_stav.in.(neznamy,chyba)")
            .or("dic.not.is.null,ic_dph.not.is.null,peppol_id.not.is.null")
            // CZ/DE odznak ukazuje len „áno“ — neoverení sú len slovenskí (alebo s Peppol ID).
            .or("country.is.null,country.eq.SK,country.eq.sk,country.eq.,peppol_id.not.is.null");
        } else if (efFilter === "nie") {
          // Ako odznak: „bez eFaktúry“ len pri slovenskom odberateľovi (alebo s Peppol ID).
          q = q
            .eq("efaktura_stav", "nie")
            .neq("typ", "fyzicka")
            .or("country.is.null,country.eq.SK,country.eq.sk,country.eq.,peppol_id.not.is.null");
        } else q = q.eq("efaktura_stav", efFilter).neq("typ", "fyzicka");
      }
      if (!fsFilter) return q;
      // Kým sa filter nezistí (alebo zlyhal), zoznam neukazuje nič — nie všetkých.
      if (!fs.podmienka) return q.in("id", ["00000000-0000-0000-0000-000000000000"]);
      const { ids, negovat } = fs.podmienka;
      if (negovat) return ids.length ? q.not("id", "in", `(${ids.join(",")})`) : q;
      return q.in("id", ids.length ? ids : ["00000000-0000-0000-0000-000000000000"]);
    },
    filterKey: `fs:${fsFilter}:${fs.kluc}:ef:${maEfStlpce ? efFilter : ""}`,
  });
  const { nacitaj: nacitajTolerantne } = tolerantne;
  const hladaSa = !list.showDeleted && list.search.trim() !== "";
  // Kontakty sa načítajú pri každom začatí hľadania — nový kontakt sa tak nájde hneď.
  // Aj po prepnutí firmy — kontakty predchádzajúcej sa nepoužijú.
  const aktivnaFirma = getActiveCompanyId();
  useEffect(() => {
    if (hladaSa) return nacitajTolerantne();
  }, [hladaSa, nacitajTolerantne, aktivnaFirma]);
  const [editing, setEditing] = useState<Customer | null>(null);
  /*
    Nový kontakt z hľadania: IČO / DIČ / IČ DPH ide do svojho poľa (formulár
    ho hneď dohľadá v registri), iný text do názvu — ten len vtedy, keď sa
    nič nenašlo.
  */
  const novyZHladania = (): Customer => {
    const v = list.showDeleted
      ? {}
      : predvyplnZVstupu(list.search, { nazov: !list.loading && list.rows.length === 0 });
    return { ...PRAZDNY, ...v } as Customer;
  };
  const akciaPrazdneho =
    !list.showDeleted && list.search.trim() ? (
      <button
        type="button"
        onClick={() => setEditing(novyZHladania())}
        className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary-hover"
      >
        <Plus className="h-4 w-4" /> {t(T.novy)}
      </button>
    ) : undefined;
  const klik = useKlikNaRiadok();
  const [rowDelete, setRowDelete] = useState<any | null>(null);
  const [bulkDelete, setBulkDelete] = useState(false);
  const [bulkHardDelete, setBulkHardDelete] = useState(false);
  const [importOtvoreny, setImportOtvoreny] = useState(false);
  async function confirmBulkHardDelete() {
    const pocet = list.selectedIds.length;
    try {
      await list.hardDelete(list.selectedIds);
      toast.success(t("Natrvalo vymazaných: {n}", { n: pocet }));
      list.clearSelection();
    } catch (e: any) {
      toast.error(e?.message ?? t("Chyba"));
    } finally {
      setBulkHardDelete(false);
    }
  }
  const triggerEvt = useServerFn(triggerEventFn);

  // Príchod z hľadania v hlavičke (`?q=`) — text sa prenesie do poľa hľadania.
  const { setSearch: nastavHladanie } = list;
  useEffect(() => {
    if (hladat) nastavHladanie(hladat);
  }, [hladat, nastavHladanie]);

  // Príchod z menu cez `?new=1`. Parameter hneď odstránime, aby sa formulár
  // po zavretí neotvoril znova pri obnovení stránky alebo návrate späť.
  const navigate = useNavigate();
  useEffect(() => {
    if (!otvoritNovy) return;
    setEditing(PRAZDNY);
    navigate({ to: T.cesta, search: {} as any, replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [otvoritNovy, navigate]);

  async function save(c: Customer) {
    const cid = getActiveCompanyId();
    if (!cid) return;
    // „Názov *“ je naozaj povinný — kontakt bez mena sa v adresári ani na doklade nedá nájsť (K-04).
    if (!String(c.name ?? "").trim()) return toast.error(t("Vyplňte názov."));
    if (!c.odberatel && !c.dodavatel)
      return toast.error(t("Kontakt musí byť odberateľ, dodávateľ alebo oboje."));
    if (chybyDalsichEmailov(c.dalsie_emaily ?? [], c.email).some(Boolean))
      return toast.error(t("Opravte ďalšie e-maily — niektorá adresa nie je platná."));
    // Zľava príde z políčka ako reťazec; číselný stĺpec ho neprijme a prázdne
    // pole musí ísť ako NULL, nie ako "".
    const zlava =
      c.discount_percent === "" || c.discount_percent == null ? null : Number(c.discount_percent);
    const payload = {
      ...c,
      company_id: cid,
      discount_percent: Number.isFinite(zlava as number) ? (zlava as number) : null,
      typ: c.typ ?? "firma",
      // Prázdny dátum do date stĺpca nejde — musí to byť NULL.
      samofakturacia_od: c.samofakturacia_od || null,
      samofakturacia_do: c.samofakturacia_od ? c.samofakturacia_do || null : null,
      samofakturacia_dohoda: c.samofakturacia_od ? c.samofakturacia_dohoda?.trim() || null : null,
      /*
        Fyzická osoba IČO ani daňové čísla nemá. Keby sa po prepnutí typu
        nevyčistili, ostali by na karte skryté a vyšli by na faktúre.
      */
      ...(jeFyzicka(c) ? { ico: null, dic: null, ic_dph: null } : {}),
      // Prázdne Leitweg-ID ako NULL; kľúč len keď ho formulár pozná (stĺpec existuje).
      ...("leitweg_id" in c ? { leitweg_id: c.leitweg_id?.trim() || null } : {}),
      /*
        Ďalšie e-maily len keď ich riadok z databázy nesie (stĺpec existuje)
        alebo ich človek práve pridal — bez migrácie by uloženie kontaktu padlo.
      */
      ...("dalsie_emaily" in c
        ? { dalsie_emaily: dalsieEmailyNaZapis(c.dalsie_emaily ?? [], c.email) }
        : {}),
    };
    /*
      eFaktúra: iné DIČ / IČ DPH / Peppol ID / krajina = iná adresa v Peppole,
      starý výsledok overenia neplatí. Overí sa znova na pozadí po uložení.
    */
    const povodny = editing;
    const zmenaAdresy =
      !c.id ||
      !povodny ||
      peppolIdNaOverenie({ ...povodny, id: "x" } as any) !== peppolIdNaOverenie({ ...c, id: "x" } as any) ||
      String(povodny.peppol_id ?? "") !== String(c.peppol_id ?? "");
    /*
      Výsledok overenia zapisuje len server. Z formulára sa neposiela (karta
      otvorená pred nočným behom by ho prepísala starým); pri zmene adresy
      sa len vynuluje.
    */
    const bezVysledku = payload as Record<string, unknown>;
    delete bezVysledku.efaktura_stav;
    delete bezVysledku.efaktura_poskytovatel;
    delete bezVysledku.efaktura_overene_at;
    if (c.id && zmenaAdresy && "efaktura_stav" in c) {
      Object.assign(payload, {
        efaktura_stav: null,
        efaktura_poskytovatel: null,
        efaktura_overene_at: null,
      });
    }
    if ("peppol_id" in c) Object.assign(payload, { peppol_id: c.peppol_id?.trim() || null });
    let ulozeneId = c.id ?? null;
    if (c.id) {
      const { error } = await supabase.from("customers").update(payload).eq("id", c.id);
      if (error) return toast.error(error.message);
    } else {
      const { data: created, error } = await supabase
        .from("customers")
        .insert(payload)
        .select()
        .single();
      if (error || !created) {
        const { friendlyError } = await import("@/lib/faktero/plan-error");
        return toast.error(friendlyError(error));
      }
      ulozeneId = created.id;
      try {
        await triggerEvt({ data: { event: "customer.created", id: created.id } });
      } catch (e) {
        console.warn("[webhook] customer.created trigger zlyhal", e);
      }
    }
    toast.success(t("Uložené"));
    setEditing(null);
    // Prijíma eFaktúru? — na pozadí, uloženie nečaká; zoznam sa potom obnoví.
    if (
      maEfStlpce &&
      ulozeneId &&
      c.odberatel &&
      !jeFyzicka(c) &&
      (zmenaAdresy || !c.efaktura_overene_at) &&
      (peppolIdNaOverenie({ ...c, id: ulozeneId } as any) || c.peppol_id)
    ) {
      void overEf({ data: { company_id: cid, customer_id: ulozeneId } })
        .then(() => list.reload())
        .catch(() => {});
    }
    // Zmenené IČO/názov — údaje zo zoznamov FS sa načítajú nanovo.
    zabudniFsPartnerov();
    fs.obnov();
    list.reload();
  }

  async function confirmRow() {
    if (!rowDelete) return;
    try {
      await list.softDelete([rowDelete.id]);
      toast.success(t(T.vymazany));
    } catch (e: any) {
      toast.error(e?.message ?? t("Chyba"));
    } finally {
      setRowDelete(null);
    }
  }
  async function confirmBulk() {
    try {
      await list.softDelete(list.selectedIds);
      toast.success(t("Vymazaných {n}", { n: list.selectedIds.length }));
      list.clearSelection();
    } catch (e: any) {
      toast.error(e?.message ?? t("Chyba"));
    } finally {
      setBulkDelete(false);
    }
  }

  /** Ikony Upraviť / Zmazať / Obnoviť — rovnaké v tabuľke aj v mobilných kartách. */
  const akcie = (c: (typeof list.rows)[number]) => (
    <>
      {!list.showDeleted && (
        <button
          aria-label={t("Upraviť")}
          title={t("Upraviť")}
          onClick={() => setEditing(c)}
          className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <Pencil className="h-4 w-4" />
        </button>
      )}
      {list.showDeleted ? (
        <button
          aria-label={t("Obnoviť")}
          title={t("Obnoviť")}
          onClick={async () => {
            try {
              await list.restore([c.id]);
              toast.success(t("Obnovené"));
            } catch (e: any) {
              toast.error(e?.message ?? t("Chyba"));
            }
          }}
          className="rounded-md p-1.5 text-primary hover:bg-primary/10"
        >
          <RotateCcw className="h-4 w-4" />
        </button>
      ) : (
        <button
          aria-label={t("Zmazať")}
          title={t("Zmazať")}
          onClick={() => setRowDelete(c)}
          className="rounded-md p-1.5 text-destructive hover:bg-destructive/10"
        >
          <Trash2 className="h-4 w-4" />
        </button>
      )}
    </>
  );

  return (
    <>
      <PageHeader
        title={t(T.titulok)}
        description={t(T.popis)}
        action={
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => setImportOtvoreny(true)}
              className="inline-flex items-center gap-2 rounded-md border border-input bg-card px-4 py-2 text-sm font-semibold hover:bg-secondary"
            >
              <Upload className="h-4 w-4" /> {t("Importovať")}
            </button>
            <button
              onClick={() => setEditing(novyZHladania())}
              className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary-hover"
            >
              <Plus className="h-4 w-4" /> {t(T.novy)}
            </button>
          </div>
        }
      />
      {importOtvoreny && getActiveCompanyId() && (
        <ImportOdberatelovOkno
          rola={rola}
          companyId={getActiveCompanyId()!}
          onClose={() => setImportOtvoreny(false)}
          onHotovo={() => list.reload()}
        />
      )}
      <PageBody>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <input
            aria-label={t("Hľadať názov, IČO, email…")}
            value={list.search}
            onChange={(e) => list.setSearch(e.target.value)}
            placeholder={t("Hľadať názov, IČO, email…")}
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm sm:w-72"
          />
          <div className="flex flex-wrap items-center gap-3 sm:gap-4">
            <select
              aria-label={t("Index daňovej spoľahlivosti")}
              title={t("Podľa zoznamov Finančnej správy")}
              value={fsFilter}
              onChange={(e) => setFsFilter(e.target.value as FsFilter)}
              className="rounded-md border border-input bg-background px-2 py-1.5 text-sm"
            >
              <option value="">{t("Všetky indexy")}</option>
              <option value="riziko">{t("Rizikoví podľa FS")}</option>
              <option value="menej">{t("Menej spoľahliví")}</option>
              <option value="spolahlivy">{t("Spoľahliví a vysoko spoľahliví")}</option>
              <option value="ziadny">{t("Bez indexu")}</option>
            </select>
            {maEfStlpce && rola === "odberatel" && (
              <select
                aria-label={t("eFaktúra")}
                title={t("Prijíma odberateľ eFaktúru (Peppol)")}
                value={efFilter}
                onChange={(e) => setEfFilter(e.target.value as typeof efFilter)}
                className="rounded-md border border-input bg-background px-2 py-1.5 text-sm"
              >
                <option value="">{t("eFaktúra: všetci")}</option>
                <option value="ano">{t("Prijíma eFaktúru")}</option>
                <option value="nie">{t("Bez eFaktúry")}</option>
                <option value="neoverene">{t("eFaktúra neoverená")}</option>
              </select>
            )}
            <DeletedToggle value={list.showDeleted} onChange={list.setShowDeleted} />
            <PageSizeSelect value={list.pageSize} onChange={list.setPageSize} />
          </div>
        </div>
        {fsFilter && fs.stav !== "ok" && (
          <p className="mb-3 text-xs text-muted-foreground" data-fs-filter-stav={fs.stav}>
            {fs.stav === "nacitavam"
              ? t("Overujem kontakty v zoznamoch Finančnej správy…")
              : fs.stav === "vela"
                ? t("Filter podľa Finančnej správy zvládne najviac {n} nájdených kontaktov — spresnite hľadanie.", { n: FS_STROP })
                : fs.stav === "nenacitane"
                  ? t("Zoznamy Finančnej správy ešte nie sú načítané.")
                  : t("Zoznamy Finančnej správy sa nepodarilo načítať.")}
          </p>
        )}
        <BulkBar
          onHardDelete={() => setBulkHardDelete(true)}
          count={list.selectedIds.length}
          showDeleted={list.showDeleted}
          onDelete={() => setBulkDelete(true)}
          onRestore={async () => {
            try {
              await list.restore(list.selectedIds);
              toast.success(t("Obnovené"));
              list.clearSelection();
            } catch (e: any) {
              toast.error(e?.message ?? t("Chyba"));
            }
          }}
          onClear={list.clearSelection}
        />
        <div className="mt-3 overflow-hidden rounded-xl border border-border bg-card">
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-sm">
              <thead className="bg-muted/40 text-left text-xs font-semibold text-muted-foreground">
                <tr>
                  <th className="w-10 p-3">
                    <input
                      type="checkbox"
                      aria-label={t("Vybrať všetko")}
                      checked={list.allOnPageSelected}
                      onChange={(e) => list.toggleAllOnPage(e.target.checked)}
                    />
                    <span className="sr-only">{t("Výber")}</span>
                  </th>
                  <th className="p-3">{t("Názov")}</th>
                  <th className="p-3">{t("IČO")}</th>
                  <th className="p-3">{t("DIČ")}</th>
                  <th className="p-3">{t("Email")}</th>
                  <th className="p-3" title={t("Index daňovej spoľahlivosti (Finančná správa)")}>{t("Index FS")}</th>
                  <th className="p-3"><span className="sr-only">{t("Akcie")}</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {list.loading && (
                  <tr>
                    <td colSpan={7} className="p-0">
                      <NacitavanieStav />
                    </td>
                  </tr>
                )}
                {!list.loading && list.rows.length === 0 && (
                  <tr>
                    <td colSpan={7} className="p-0">
                      <EmptyState
                        icon={Users}
                        title={list.showDeleted ? T.ziadniVymazani : T.ziadni}
                        action={akciaPrazdneho}
                      />
                    </td>
                  </tr>
                )}
                {list.kreslene.map((c) => (
                  <KlikatelnyRiadok
                    key={c.id}
                    naKlik={() => setEditing(c)}
                    vypnute={list.showDeleted}
                  >
                    <td className="p-3" onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        aria-label={t("Vybrať riadok")}
                        checked={!!list.selected[c.id]}
                        onChange={(e) => list.toggleSelect(c.id, e.target.checked)}
                      />
                    </td>
                    {/*
                    Otvoriť kartu sa dalo len ceruzkou na opačnom konci riadka.
                    Meno je to, na čo človek ťukne — v zozname faktúr to tak je
                    tiež.
                  */}
                    <td className="group/kop max-w-[28rem] p-3 font-semibold">
                      <button
                        onClick={() => setEditing(c)}
                        className="break-words text-left hover:text-primary hover:underline"
                        title={t(T.karta)}
                      >
                        {c.name}
                      </button>
                      <FsRizikoIkona partner={fsPartner(c)} dodavatel={Boolean(c.dodavatel)} className="ml-1.5" />
                      {c.odberatel && <EfakturaOdznak odberatel={c as any} className="ml-1.5 align-middle" />}
                      {/* Kopírovanie vedľa odkazu, nie v ňom (FAK-677). */}
                      <TlacidloKopirovat hodnota={c.name} popis={t("Názov")} className="-my-1" />
                      {jeFyzicka(c) && (
                        <span className="ml-2 inline-block whitespace-nowrap rounded-sm bg-muted px-1.5 py-0.5 text-xs font-medium text-muted-foreground">
                          {t("fyzická osoba")}
                        </span>
                      )}
                    </td>
                    <td className="whitespace-nowrap p-3 tabular-nums">
                      <Kopirovatelne hodnota={c.ico} popis={t("IČO")} className="-my-1">
                        {c.ico ?? "—"}
                      </Kopirovatelne>
                    </td>
                    <td className="whitespace-nowrap p-3 tabular-nums">
                      <Kopirovatelne hodnota={c.dic} popis={t("DIČ")} className="-my-1">
                        {c.dic ?? "—"}
                      </Kopirovatelne>
                    </td>
                    <td className="max-w-[18rem] break-all p-3 text-muted-foreground">
                      <Kopirovatelne hodnota={c.email} popis={t("E-mail")} className="-my-1">
                        {c.email ?? "—"}
                      </Kopirovatelne>
                      <DalsieEmailyZoznam
                        emaily={normalizujDalsieEmaily((c as any).dalsie_emaily)}
                        className="mt-0.5 text-xs text-muted-foreground"
                      />
                    </td>
                    <td className="whitespace-nowrap p-3">
                      {!jeFyzicka(c) && <FsIndexStitok partner={fsPartner(c)} />}
                    </td>
                    <td className="whitespace-nowrap p-3 text-right">{akcie(c)}</td>
                  </KlikatelnyRiadok>
                ))}
              </tbody>
            </table>
          </div>
          {/* Na mobile karty — v tabuľke by ikony Upraviť/Zmazať ostali mimo obrazovky. */}
          <ul className="divide-y divide-border md:hidden">
            {list.loading && (
              <li>
                <NacitavanieStav />
              </li>
            )}
            {!list.loading && list.rows.length === 0 && (
              <li>
                <EmptyState
                  icon={Users}
                  title={list.showDeleted ? T.ziadniVymazani : T.ziadni}
                  action={akciaPrazdneho}
                />
              </li>
            )}
            {list.kreslene.map((c) => {
              const p = klik(null, {
                naKlik: () => setEditing(c),
                klavesnica: false,
                vypnute: list.showDeleted,
              });
              return (
              <li key={c.id} {...p} className={cn(p.className, "group/kop flex items-start gap-3 p-3")}>
                <input
                  type="checkbox"
                  className="mt-1"
                  aria-label={t("Vybrať {meno}", { meno: c.name })}
                  checked={!!list.selected[c.id]}
                  onChange={(e) => list.toggleSelect(c.id, e.target.checked)}
                />
                <div className="min-w-0 flex-1">
                  {/*
                    Kartu otvára klik kdekoľvek na ňu, takže meno je obyčajný
                    text. Ako tlačidlo bolo jediným textom karty (odberateľ bez
                    IČO, DIČ a e-mailu) a na „klik mimo ovládacích prvkov“
                    neostalo nič. Z klávesnice kartu otvorí ceruzka Upraviť.
                    Pri vymazaných je karta vypnutá, tam tlačidlo ostáva.
                  */}
                  {list.showDeleted ? (
                    <button
                      onClick={() => setEditing(c)}
                      className="break-words text-left font-semibold hover:text-primary hover:underline"
                      title={t(T.karta)}
                    >
                      {c.name}
                    </button>
                  ) : (
                    <span
                      className="break-words text-left font-semibold hover:text-primary hover:underline"
                      title={t(T.karta)}
                    >
                      {c.name}
                    </span>
                  )}
                  <FsRizikoIkona partner={fsPartner(c)} dodavatel={Boolean(c.dodavatel)} className="ml-1.5" />
                  {c.odberatel && <EfakturaOdznak odberatel={c as any} className="ml-1.5 align-middle" />}
                  <TlacidloKopirovat hodnota={c.name} popis={t("Názov")} className="-my-1" />
                  {jeFyzicka(c) && (
                    <span className="ml-2 inline-block whitespace-nowrap rounded-sm bg-muted px-1.5 py-0.5 text-xs font-medium text-muted-foreground">
                      {t("fyzická osoba")}
                    </span>
                  )}
                  <div className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-muted-foreground tabular-nums">
                    {c.ico && (
                      <Kopirovatelne hodnota={c.ico} popis={t("IČO")}>
                        {t("IČO")} {c.ico}
                      </Kopirovatelne>
                    )}
                    {c.dic && (
                      <Kopirovatelne hodnota={c.dic} popis={t("DIČ")}>
                        {t("DIČ")} {c.dic}
                      </Kopirovatelne>
                    )}
                    {c.email && (
                      <Kopirovatelne hodnota={c.email} popis={t("E-mail")} className="break-all">
                        {c.email}
                      </Kopirovatelne>
                    )}
                    {normalizujDalsieEmaily((c as any).dalsie_emaily).map((d) => (
                      <Kopirovatelne key={d.email} hodnota={d.email} popis={t("E-mail")} className="break-all">
                        {d.email}
                      </Kopirovatelne>
                    ))}
                  </div>
                  {!jeFyzicka(c) && <FsIndexStitok partner={fsPartner(c)} className="mt-1" />}
                </div>
                <div className="flex shrink-0 items-center">{akcie(c)}</div>
              </li>
              );
            })}
          </ul>
          <Pagination
            kreslenie={list.kreslenie}
            page={list.page}
            pageSize={list.pageSize}
            total={list.total}
            onPageChange={list.setPage}
          />
        </div>
      </PageBody>

      {editing && (
        <CustomerDialog
          rola={rola}
          initial={editing}
          onClose={() => setEditing(null)}
          onSave={save}
        />
      )}
      <ConfirmDialog
        open={!!rowDelete}
        title={t(T.vymazatJedneho)}
        message={
          rowDelete ? t(T.skrytyJeden, { meno: rowDelete.name }) : ""
        }
        onCancel={() => setRowDelete(null)}
        onConfirm={confirmRow}
      />
      <ConfirmDialog
        open={bulkDelete}
        title={t(T.vymazatViac, { n: list.selectedIds.length })}
        message={t(T.skryti)}
        onCancel={() => setBulkDelete(false)}
        onConfirm={confirmBulk}
      />
      <ConfirmDialog
        open={bulkHardDelete}
        title={t(T.natrvaloViac, { n: list.selectedIds.length })}
        message={t(T.natrvaloSprava)}
        confirmLabel={t("Vymazať natrvalo")}
        onCancel={() => setBulkHardDelete(false)}
        onConfirm={confirmBulkHardDelete}
      />
    </>
  );
}

/**
 * Existujú stĺpce eFaktúry na customers? (migrácia customers_efaktura_stav)
 * Bez nich sa filter, odznak ani ručné Peppol ID neukážu — uloženie by padlo.
 */
let efStlpcePamat: boolean | null = null;
function useMaEfakturuStlpce(): boolean {
  const [ma, setMa] = useState<boolean>(efStlpcePamat ?? false);
  useEffect(() => {
    if (efStlpcePamat !== null) return;
    let zive = true;
    (supabase as any)
      // aj-zmazane: len skúška, či stĺpec existuje
      .from("customers")
      .select("peppol_id, efaktura_stav")
      .limit(1)
      .then(({ error }: { error: unknown }) => {
        efStlpcePamat = !error;
        if (zive) setMa(!error);
      });
    return () => {
      zive = false;
    };
  }, []);
  return ma;
}

/** Kontakt → partner pre kontrolu v zoznamoch FS. */
function fsPartner(c: {
  name?: string | null;
  ico?: string | null;
  dic?: string | null;
  ic_dph?: string | null;
  zip?: string | null;
  country?: string | null;
}) {
  return {
    nazov: c.name ?? null,
    ico: c.ico ?? null,
    dic: c.dic ?? null,
    ic_dph: c.ic_dph ?? null,
    psc: c.zip ?? null,
    krajina: c.country ?? null,
  };
}

type FsFilter = "" | "riziko" | "menej" | "spolahlivy" | "ziadny";

/**
 * Hľadanie v adresári bez diakritiky a s preklepom („paler“ → PALIERA).
 * Zoznam sa stránkuje v databáze cez `ilike`, ktoré nevie ani „novak“ pre
 * „Novák“. Kontakty roly (firma ich má najviac pár stoviek) sa preto pri
 * začatí hľadania načítajú — len id, názov, IČO, DIČ, IČ DPH a e-mail — a
 * tie, ktoré nájde `hladanie-tolerantne.ts`, ale `ilike` nie, idú do toho
 * istého `or` ako `id.in.(…)`. Stránkovanie, počet aj zoradenie ostanú
 * v databáze. Kôš sa hľadá po starom; keď sa kontakty nenačítajú, tiež.
 */
function useTolerantneKontakty(rola: Rola, kandidat: ((id: string) => boolean) | null) {
  // Kontakty patria firme, pre ktorú sa načítali — po prepnutí firmy sa nepoužijú.
  const [kontakty, setKontakty] = useState<{ cid: string; rows: any[] } | null>(null);
  /** Načíta kontakty roly aktívnej firmy; vráti zrušenie (pre useEffect). */
  const nacitaj = useCallback(() => {
    const cid = getActiveCompanyId();
    setKontakty((k) => (k && k.cid !== cid ? null : k));
    if (!cid) return undefined;
    let zrusene = false;
    (async () => {
      const out: any[] = [];
      for (let od = 0; od < 5000; od += 1000) {
        const { data, error } = await supabase
          .from("customers")
          .select("id, name, ico, dic, ic_dph, email")
          .eq("company_id", cid)
          .eq(rola, true)
          .is("deleted_at", null)
          .order("id")
          .range(od, od + 999);
        if (error) throw error;
        out.push(...(data ?? []));
        if ((data ?? []).length < 1000) break;
      }
      if (!zrusene) setKontakty({ cid, rows: out });
    })().catch(() => {
      if (!zrusene) setKontakty(null); // hľadá sa len cez ilike
    });
    return () => {
      zrusene = true;
    };
  }, [rola]);
  // Výsledok podľa textu — usePagedList sa pýta pri každom vykreslení.
  const kandidati = useMemo(
    () => (kontakty && kandidat ? kontakty.rows.filter((c) => kandidat(String(c.id))) : (kontakty?.rows ?? [])),
    [kontakty, kandidat],
  );
  const pamat = useMemo(() => new Map<string, string | null>(), [kandidati]);
  const navyse = useCallback(
    (hladane: string) => {
      if (!kontakty || !kandidati.length || kontakty.cid !== getActiveCompanyId()) return null;
      const kluc = hladane.trim();
      if (pamat.has(kluc)) return pamat.get(kluc)!;
      const ids = idNavyseKIlike(
        kandidati,
        hladane,
        (c) => ({ nazov: c.name, identifikatory: [c.ico, c.dic, c.ic_dph], dalsie: [c.email] }),
        (c) => [c.name, c.ico, c.email],
      );
      const v = ids.length ? `id.in.(${ids.join(",")})` : null;
      pamat.set(kluc, v);
      return v;
    },
    [kontakty, kandidati, pamat],
  );
  return { nacitaj, navyse };
}

/** Najviac toľko ID ide do podmienky dotazu (dĺžka adresy PostgREST). */
const FS_STROP = 300;

/**
 * Filter adresára podľa zoznamov FS. Údaje FS nie sú v tabuľke `customers`,
 * takže stránkovanie v databáze ich nevidí: načítajú sa všetky kontakty roly
 * (po tisícke — strop PostgREST), jedným hromadným dotazom `fsPartneriFn` sa
 * zistí, ktoré filtru vyhovujú, a do dotazu zoznamu ide `id in (…)` — alebo
 * `not in` zvyšku, keď je ho menej. Stránkovanie, hľadanie aj výber potom
 * fungujú ako bez filtra.
 */
function useFsFilterKontaktov(rola: Rola, filter: FsFilter) {
  const [stav, setStav] = useState<"ok" | "nacitavam" | "vela" | "nenacitane" | "chyba">("ok");
  const [podmienka, setPodmienka] = useState<{ ids: string[]; negovat: boolean } | null>(null);
  const [nonce, setNonce] = useState(0);
  useEffect(() => {
    if (!filter) {
      setPodmienka(null);
      setStav("ok");
      return;
    }
    const cid = getActiveCompanyId();
    if (!cid) return;
    let zrusene = false;
    setStav("nacitavam");
    (async () => {
      const kontakty: any[] = [];
      for (let od = 0; od < 20000; od += 1000) {
        const { data, error } = await supabase
          .from("customers")
          .select("id, name, ico, dic, ic_dph, zip, country, typ, dodavatel")
          .eq("company_id", cid)
          .eq(rola, true)
          .is("deleted_at", null)
          .order("id")
          .range(od, od + 999);
        if (error) throw error;
        kontakty.push(...(data ?? []));
        if ((data ?? []).length < 1000) break;
      }
      const info = new Map<string, any>();
      let zoznamy: any = {};
      for (let i = 0; i < kontakty.length; i += 1000) {
        const r = await fsPartneriFn({
          data: {
            company_id: cid,
            partneri: kontakty.slice(i, i + 1000).map((c) => ({ k: c.id, ...fsPartner(c) })),
          },
        });
        zoznamy = r.vysledok.zoznamy;
        for (const p of r.vysledok.partneri) info.set(p.k, p);
      }
      if (zrusene) return;
      if (!zoznamy?.ds_iz_ran?.aktivny) {
        setStav("nenacitane");
        setPodmienka({ ids: [], negovat: false });
        return;
      }
      const vyhovuje = (c: any) => {
        const i = info.get(c.id) ?? null;
        const ids = i?.ids ?? null;
        switch (filter) {
          case "riziko":
            return Boolean(
              zavaznostRizik(rizikaPartnera(i, { dodavatel: Boolean(c.dodavatel), pscPartnera: c.zip })),
            );
          case "menej":
            return ids === "menej" || ids === "nespolahlivy";
          case "spolahlivy":
            return ids === "spolahlivy" || ids === "vysoko";
          case "ziadny":
            return !ids;
        }
        return true;
      };
      const ano = kontakty.filter(vyhovuje).map((c) => c.id as string);
      const nie = kontakty.filter((c) => !vyhovuje(c)).map((c) => c.id as string);
      const negovat = nie.length < ano.length;
      const ids = negovat ? nie : ano;
      if (ids.length > FS_STROP) {
        setStav("vela");
        setPodmienka({ ids: ano.slice(0, FS_STROP), negovat: false });
        return;
      }
      setPodmienka({ ids, negovat });
      setStav("ok");
    })().catch(() => {
      if (zrusene) return;
      setStav("chyba");
      setPodmienka(null);
    });
    return () => {
      zrusene = true;
    };
  }, [filter, rola, nonce]);
  const kluc = useMemo(
    () => (podmienka ? `${podmienka.negovat ? "-" : "+"}${podmienka.ids.join(",")}:${nonce}` : "x"),
    [podmienka, nonce],
  );
  return { stav, podmienka, kluc, obnov: () => setNonce((n) => n + 1) };
}

function CustomerDialog({
  rola,
  initial,
  onClose,
  onSave,
}: {
  rola: Rola;
  initial: Customer;
  onClose: () => void;
  onSave: (c: Customer) => void;
}) {
  useZatvorNaEscape(onClose);
  const { t: tr } = useT();
  const krajinaFirmy = useKrajinaDane();
  /* Predvolený jazyk = jazyk dokladov firmy (Vzhľad faktúry), inak podľa jej krajiny. */
  const { jazyk: jazykFirmy } = useJazykFirmyDokladov();
  const [c, setC] = useState<Customer>(() =>
    "dalsie_emaily" in initial
      ? { ...initial, dalsie_emaily: normalizujDalsieEmaily(initial.dalsie_emaily, initial.email) }
      : initial,
  );
  // Nový kontakt otvorený z hľadania s IČO / DIČ — dohľadá sa hneď po otvorení.
  const [startDohladania] = useState(() =>
    !initial.id && !String(initial.name ?? "").trim() && (initial.ico || initial.dic)
      ? {
          ico: initial.ico ?? undefined,
          dic: initial.dic ?? undefined,
          ic_dph: initial.ic_dph ?? undefined,
          country: initial.country === "CZ" ? ("CZ" as const) : ("SK" as const),
        }
      : null,
  );
  const dohladanie = useDohladaniePartnera(startDohladania, setC as any);
  // Pole IBAN pri odberateľovi ostane, aj keď ho človek vymaže (nezmizne pod rukou).
  const ibanVidiet = useRef(false);
  if (c.iban) ibanVidiet.current = true;
  /*
    Leitweg-ID len pre nemeckú firmu — a až keď stĺpec v databáze existuje
    (migrácia PENDING_erechnung), inak by uloženie kontaktu zlyhalo.
  */
  const [maLeitweg, setMaLeitweg] = useState(false);
  const maEfStlpceKarty = useMaEfakturuStlpce();
  useEffect(() => {
    if (krajinaFirmy !== "DE") return;
    (supabase as any)
      // aj-zmazane: len skúška, či stĺpec existuje
      .from("customers")
      .select("leitweg_id")
      .limit(1)
      .then(({ error }: { error: unknown }) => setMaLeitweg(!error));
  }, [krajinaFirmy]);
  const [dup, setDup] = useState<null | { id: string; name: string }>(null);
  const findDup = useServerFn(findCustomerByIcoFn);

  // Výber cenovej skupiny sa zobrazí až vtedy, keď firma nejakú má — inak by
  // vo formulári visel prázdny zoznam.
  const [skupiny, setSkupiny] = useState<any[]>([]);
  useEffect(() => {
    const cid = getActiveCompanyId();
    if (!cid) return;
    supabase
      .from("price_groups")
      .select("id, name, discount_percent")
      .eq("company_id", cid)
      .is("deleted_at", null)
      .order("name")
      .then(({ data }) => setSkupiny(data ?? []));
  }, []);

  function f<K extends keyof Customer>(k: K, v: any) {
    setC((p) => ({ ...p, [k]: v }));
  }
  useEffect(() => {
    const cid = getActiveCompanyId();
    const ico = (c.ico ?? "").replace(/\s+/g, "");
    if (!cid || !/^\d{6,8}$/.test(ico)) {
      setDup(null);
      return;
    }
    const h = setTimeout(async () => {
      try {
        const r = await findDup({ data: { ico, companyId: cid } });
        if (r.match && r.match.id !== c.id) setDup({ id: r.match.id, name: r.match.name });
        else setDup(null);
      } catch {
        setDup(null);
      }
    }, 500);
    return () => clearTimeout(h);
  }, [c.ico, c.id]);
  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-[var(--w-prekrytie,rgb(0_0_0/0.4))] p-4 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={tr(c.id ? TEXTY[rola].upravit : TEXTY[rola].novy)}
        className="w-full max-w-2xl rounded-2xl border border-border bg-card p-5 shadow-[var(--w-tien-okno)] max-h-[calc(100dvh-2rem)] overflow-y-auto sm:p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="flex flex-wrap items-center gap-2 text-lg font-semibold">
          {tr(c.id ? TEXTY[rola].upravit : TEXTY[rola].novy)}
          {initial.id && !jeFyzicka(initial) && <FsIndexStitok partner={fsPartner(initial)} />}
        </h2>
        {/* Uložené údaje, nie rozpísané — dotaz na FS sa nemá púšťať pri každom písmene. */}
        {initial.id && (
          <FsRizikaPanel
            partner={fsPartner(initial)}
            dodavatel={Boolean(initial.dodavatel)}
            className="mt-3"
          />
        )}
        <StavDohladaniaPartnera s={dohladanie} className="mt-2" />
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onSave(c);
          }}
          className="mt-4 grid gap-4 sm:grid-cols-2"
        >
          {/* Spoločný adresár: ten istý kontakt môže byť odberateľ aj dodávateľ. */}
          <div className="sm:col-span-2 flex flex-wrap items-center gap-4 text-sm font-semibold">
            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={c.odberatel !== false}
                onChange={(e) => f("odberatel", e.target.checked)}
              />
              {tr("Odberateľ")}
            </label>
            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={Boolean(c.dodavatel)}
                onChange={(e) => f("dodavatel", e.target.checked)}
              />
              {tr("Dodávateľ")}
            </label>
            {c.odberatel === false && !c.dodavatel && (
              <span className="text-xs font-normal text-destructive">{tr("Vyberte aspoň jedno.")}</span>
            )}
          </div>
          {/* Firma alebo súkromná osoba. Rozhoduje to o tom, čo sa vypĺňa:
              fyzická osoba nemá IČO ani daňové čísla a v registri sa nenájde. */}
          <div className="sm:col-span-2 flex flex-wrap gap-2">
            {[
              { kod: "firma", popis: "Firma alebo živnostník" },
              { kod: "fyzicka", popis: "Fyzická osoba (nepodnikateľ)" },
            ].map((t) => (
              <button
                key={t.kod}
                type="button"
                onClick={() => setC((prev) => ({ ...(prev as Customer), typ: t.kod }))}
                aria-pressed={(c.typ ?? "firma") === t.kod}
                className={`rounded-md border px-3 py-1.5 text-sm ${
                  (c.typ ?? "firma") === t.kod
                    ? "border-primary bg-primary/10 font-semibold text-primary-hover"
                    : "border-input hover:bg-secondary"
                }`}
              >
                {tr(t.popis)}
              </button>
            ))}
          </div>

          <label className="block sm:col-span-2">
            <span className="text-sm font-semibold">
              {tr(jeFyzicka(c) ? "Meno a priezvisko *" : "Názov *")}
            </span>
            <div className="mt-1">
              {jeFyzicka(c) ? (
                <input
                  value={c.name}
                  onChange={(e) => f("name", e.target.value)}
                  placeholder={tr("Ján Novák")}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                />
              ) : (
                <CompanyNameAutocomplete
                  value={c.name}
                  onChange={(v) => f("name", v)}
                  onPick={(d, { auto }) =>
                    setC(
                      (prev) =>
                        mergeCompanyAutofill(prev, d, {
                          mode: auto ? "fill-empty" : "overwrite",
                        }) as Customer,
                    )
                  }
                />
              )}
            </div>
          </label>
          {dup && (
            <div role="status" className="sm:col-span-2 rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-sm text-foreground">
              {tr("Kontakt s týmto IČO už v adresári je:")} <strong>{dup.name}</strong>.{" "}
              {tr(
                rola === "dodavatel"
                  ? "Ak je to ten istý, otvorte radšej jeho kartu a zaškrtnite mu Dodávateľ."
                  : "Ak je to ten istý, otvorte radšej jeho kartu a zaškrtnite mu Odberateľ.",
              )}
            </div>
          )}
          {!jeFyzicka(c) && (
            // IČO s tlačidlom na celom riadku, DIČ a IČ DPH pod ním (Tony 30. 12. 2026).
            <label className="col-span-full block">
              <span className="text-sm font-semibold">{tr("IČO")}</span>
              <div className="mt-1 flex max-w-xl flex-wrap -space-x-px items-start">
                <input
                  value={c.ico ?? ""}
                  onChange={(e) => f("ico", e.target.value)}
                  className="min-w-[min(14rem,100%)] flex-1 rounded-l-md border border-input bg-background px-3 py-2 text-sm focus:z-10"
                />
                <IcoLookupButton
                  ico={c.ico ?? ""}
                    aktualne={{ name: c.name, dic: c.dic, ic_dph: c.ic_dph, street: c.street, city: c.city, zip: c.zip }}
                  krajina={c.country}
                  // Prvé dohľadanie robí formulár sám (aj účet z FS).
                  autoLookup={!startDohladania || (c.ico ?? "") !== (startDohladania.ico ?? "")}
                  onResult={(d, { auto }) =>
                    setC(
                      (prev) =>
                        mergeCompanyAutofill(prev, d, {
                          mode: auto ? "fill-empty" : "overwrite",
                        }) as Customer,
                    )
                  }
                />
              </div>
            </label>
          )}
          {!jeFyzicka(c) && <In label={tr("DIČ")} value={c.dic ?? ""} onChange={(v) => f("dic", v)} />}
          {!jeFyzicka(c) && (
            <div>
              <In label={tr("IČ DPH")} value={c.ic_dph ?? ""} onChange={(v) => f("ic_dph", v)} />
              <OverenieVies
                companyId={getActiveCompanyId()}
                icDph={c.ic_dph}
                customerId={c.id ?? null}
                posledne={{ platne: c.vies_platne ?? null, kedy: c.vies_overene_at ?? null }}
                onOverene={(v) =>
                  setC(
                    (prev) =>
                      ({
                        ...(prev ?? {}),
                        vies_platne: v.platne,
                        vies_overene_at: v.overene,
                        // Register vie aj názov — keď je pole prázdne, doplní sa.
                        name: prev?.name || v.nazov || "",
                      }) as Customer,
                  )
                }
              />
            </div>
          )}
          {c.odberatel !== false && !jeFyzicka(c) && (
            <EfakturaKartaOdberatela
              className="sm:col-span-2"
              companyId={getActiveCompanyId()}
              odberatel={c as any}
              maStlpce={maEfStlpceKarty}
              onZmena={(z) => setC((prev) => ({ ...(prev ?? {}), ...z }) as Customer)}
            />
          )}
          <In
            label={tr("Kontaktná osoba")}
            value={c.contact_person ?? ""}
            onChange={(v) => f("contact_person", v)}
          />
          <In label={tr("Ulica")} value={c.street ?? ""} onChange={(v) => f("street", v)} full />
          <In label={tr("Mesto")} value={c.city ?? ""} onChange={(v) => f("city", v)} />
          <In label={tr("PSČ")} value={c.zip ?? ""} onChange={(v) => f("zip", v)} />
          <In label={tr("Krajina")} value={c.country ?? "SK"} onChange={(v) => f("country", v)} />
          <In label={tr("Email")} type="email" value={c.email ?? ""} onChange={(v) => f("email", v)} />
          <In label={tr("Telefón")} value={c.phone ?? ""} onChange={(v) => f("phone", v)} />
          {/* Ďalšie e-maily pod hlavným, na celú šírku — adresa a poznámka v jednom riadku. */}
          <DalsieEmailyEditor
            className="-mt-2 sm:col-span-2"
            hlavny={c.email}
            hodnota={c.dalsie_emaily ?? []}
            onChange={(v) => f("dalsie_emaily", v)}
          />
          {maLeitweg && c.odberatel !== false && !jeFyzicka(c) && (
            <In
              label={tr("Leitweg-ID (len pre úrady — do XRechnung)")}
              value={c.leitweg_id ?? ""}
              onChange={(v) => f("leitweg_id", v)}
            />
          )}
          {/* Odberateľovi sa IBAN ukáže, keď ho má (napr. zverejnený účet z FS). */}
          {!c.dodavatel && ibanVidiet.current && (
            <label className="block">
              <span className="text-sm font-semibold">IBAN</span>
              <input
                value={c.iban ?? ""}
                onChange={(e) => f("iban", e.target.value.toUpperCase().replace(/\s+/g, "") || null)}
                className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              />
            </label>
          )}
          {c.dodavatel && (
            <>
              <label className="block">
                <span className="text-sm font-semibold">IBAN</span>
                <input
                  value={c.iban ?? ""}
                  onChange={(e) =>
                    f("iban", e.target.value.toUpperCase().replace(/\s+/g, "") || null)
                  }
                  placeholder="SK.."
                  className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                />
                <span className="mt-1 block text-xs text-muted-foreground">
                  {tr("Doplní sa do prijatej faktúry od tohto dodávateľa.")}
                </span>
              </label>
              <label className="block">
                <span className="text-sm font-semibold">SWIFT/BIC</span>
                <input
                  value={c.swift ?? ""}
                  onChange={(e) => f("swift", e.target.value.toUpperCase().trim() || null)}
                  className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                />
              </label>
            </>
          )}
          {/* Zákazka, ceny, zľava a jazyk dokladov patria k predaju — len odberateľovi. */}
          {c.odberatel !== false && (
            <>
              <JobPicker
                className="sm:col-span-2"
                label={tr("Predvolená zákazka")}
                value={c.default_job_id ?? ""}
                // Prázdny výber musí ísť do databázy ako NULL — prázdny reťazec
                // nie je platné UUID a uloženie by padlo.
                onChange={(v) => f("default_job_id", v || null)}
              />
              {skupiny.length > 0 && (
                <label className="block">
                  <span className="text-sm font-semibold">{tr("Cenová skupina")}</span>
                  <select
                    value={c.price_group_id ?? ""}
                    onChange={(e) => f("price_group_id", e.target.value || null)}
                    className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  >
                    <option value="">{tr("— bez skupiny —")}</option>
                    {skupiny.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                        {Number(s.discount_percent) > 0
                          ? ` (−${Number(s.discount_percent)} %)`
                          : ""}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label className="block">
                <span className="text-sm font-semibold">{tr("Individuálna zľava (%)")}</span>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  max="100"
                  value={c.discount_percent ?? ""}
                  // Prázdne pole musí ísť ako NULL, nie ako "" — číselný stĺpec
                  // prázdny reťazec neprijme.
                  onChange={(e) =>
                    f("discount_percent", e.target.value === "" ? null : e.target.value)
                  }
                  className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                />
                <span className="mt-1 block text-xs text-muted-foreground">
                  {tr("Prebíja zľavu cenovej skupiny. Dohodnutá cena v cenníku prebíja obe.")}
                </span>
              </label>
              <label className="block">
                <span className="text-sm font-semibold">{tr("Jazyk dokladov")}</span>
                {/* Prázdne = jazyk dokladov firmy (Vzhľad faktúry), inak podľa jej krajiny. */}
                <select
                  value={c.invoice_language ?? jazykFirmy}
                  onChange={(e) =>
                    f("invoice_language", e.target.value === jazykFirmy ? null : e.target.value)
                  }
                  className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                >
                  {JAZYKY_DOKLADU.map((j) => (
                    <option key={j.kod} value={j.kod}>
                      {j.nazov}
                    </option>
                  ))}
                </select>
                <span className="mt-1 block text-xs text-muted-foreground">
                  {tr("Predvolí sa na jeho faktúrach; prekladajú sa popisky v PDF, nie názvy položiek.")}
                </span>
              </label>
            </>
          )}
          <label className="sm:col-span-2 flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              checked={!!c.povinne_cislo_objednavky}
              onChange={(e) => f("povinne_cislo_objednavky", e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-input"
            />
            <span>
              <span className="font-semibold">{tr("Povinné číslo objednávky")}</span>
              <span className="block text-xs text-muted-foreground">
                {tr("Keď doklad od tohto partnera alebo preňho nemá číslo objednávky, Faktero upozorní pri vystavení faktúry aj v Nespracovaných.")}
              </span>
            </span>
          </label>
          {/* Samofakturácia je dohoda s dodávateľom; staršie dohody ostávajú viditeľné. */}
          {(c.dodavatel || c.samofakturacia_od) && <SamofakturaciaDohoda c={c} f={f} />}
          <label className="sm:col-span-2 block">
            <span className="text-sm font-semibold">{tr("Poznámky")}</span>
            <textarea
              value={c.notes ?? ""}
              onChange={(e) => f("notes", e.target.value)}
              rows={2}
              className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
            />
          </label>
          <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-input bg-card px-4 py-2 text-sm font-semibold hover:bg-secondary"
            >
              {tr("Zrušiť")}
            </button>
            <button
              type="submit"
              className="rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary-hover"
            >
              {tr("Uložiť")}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/**
 * Dohoda o samofakturácii (§ 72 ods. 4 zákona o DPH). Kým nie je zapísaná,
 * samofaktúra pre tohto dodávateľa nejde vyhotoviť.
 */
function SamofakturaciaDohoda({
  c,
  f,
}: {
  c: Customer;
  f: <K extends keyof Customer>(k: K, v: any) => void;
}) {
  const { t } = useT();
  const [otvorena, setOtvorena] = useState(Boolean(c.samofakturacia_od));
  if (!otvorena) {
    return (
      <div className="sm:col-span-2">
        <button
          type="button"
          onClick={() => setOtvorena(true)}
          className="text-sm text-primary hover:underline"
        >
          {t("+ Dohoda o samofakturácii (faktúry za tohto dodávateľa vyhotovujete vy)")}
        </button>
      </div>
    );
  }
  return (
    <fieldset className="sm:col-span-2 rounded-lg border border-border p-3 sm:p-4">
      <legend className="px-1 text-sm font-semibold">{t("Dohoda o samofakturácii")}</legend>
      <p className="mb-3 text-xs text-muted-foreground">
        {t(
          "Faktúry za tohto dodávateľa vyhotovujete vy a on ich odsúhlasí. Zákon chce písomnú dohodu uzavretú vopred — zapíšte, od kedy platí.",
        )}
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="text-sm font-semibold">{t("Platí od")}</span>
          <input
            type="date"
            value={c.samofakturacia_od ?? ""}
            onChange={(e) => f("samofakturacia_od", e.target.value || null)}
            className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
          />
        </label>
        <label className="block">
          <span className="text-sm font-semibold">{t("Platí do (nepovinné)")}</span>
          <input
            type="date"
            value={c.samofakturacia_do ?? ""}
            min={c.samofakturacia_od ?? undefined}
            onChange={(e) => f("samofakturacia_do", e.target.value || null)}
            className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
          />
        </label>
        <label className="block sm:col-span-2">
          <span className="text-sm font-semibold">{t("Dohoda (číslo, dátum podpisu, poznámka)")}</span>
          <input
            value={c.samofakturacia_dohoda ?? ""}
            placeholder={t("napr. Zmluva o samofakturácii č. 3/2026 zo dňa 1. 10. 2026")}
            onChange={(e) => f("samofakturacia_dohoda", e.target.value)}
            className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
          />
        </label>
      </div>
      {c.samofakturacia_od ? null : (
        <button
          type="button"
          onClick={() => {
            f("samofakturacia_do", null);
            f("samofakturacia_dohoda", null);
            setOtvorena(false);
          }}
          className="mt-2 text-xs text-muted-foreground hover:underline"
        >
          {t("Bez dohody")}
        </button>
      )}
    </fieldset>
  );
}

function In({
  label,
  value,
  onChange,
  type = "text",
  required,
  full,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
  required?: boolean;
  full?: boolean;
}) {
  return (
    <label className={`block ${full ? "sm:col-span-2" : ""}`}>
      <span className="text-sm font-semibold">{label}</span>
      <input
        type={type}
        required={required}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
      />
    </label>
  );
}
