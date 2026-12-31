import { Link, useRouter, useRouterState, useNavigate } from "@tanstack/react-router";
import { useDizajn } from "@/hooks/useDizajn";
import { PrepinacDizajnu } from "./PrepinacDizajnu";
import { zosuladDizajnSUctom } from "@/lib/faktero/dizajn";
import { Logo } from "@/components/faktero/Logo";
import {
  LayoutDashboard,
  FileText,
  Users,
  FileSpreadsheet,
  KeyRound,
  Settings,
  ChevronDown,
  Plus,
  HelpCircle,
  LogOut,
  Building2,
  CreditCard,
  Handshake,
  User,
  Menu,
  X,
  Sparkles,
  Shield,
  Bug,
  Warehouse,
  Landmark,
  Car,
  ArrowRightLeft,
  HardHat,
  BookOpen,
  Receipt,
  Route,
  IdCard,
  Send,
  ArrowLeft,
  ArrowUpRight,
  ArrowDownLeft,
} from "lucide-react";
import { useTelegramPodpora } from "@/hooks/useTelegramPodpora";
import { odkazNaTelegram } from "@/lib/faktero/telegram-podpora";
import { useWhatsAppPodpora } from "@/hooks/useWhatsAppPodpora";
import { odkazNaWhatsApp } from "@/lib/faktero/whatsapp";
import { WhatsAppIkona } from "./WhatsAppIkona";
import {
  MANUALY,
  manualPre,
  NAV,
  QUICK_CREATE,
  nedostupneAgendy,
  ACCOUNT_API_LINKS,
  ACCOUNT_SETTINGS_LINKS,
  aktivnaVListe,
  filterNav,
  filtrujPolozky,
  poctyPolozky,
  type NavChild,
  type NavGroup,
  type ProductMode,
} from "@/components/faktero/nav";
export type { ProductMode };
export { manualPre };
import {
  PrepinacFiriem,
  StitokTestovacej,
  ZoznamFiriem,
} from "@/components/faktero/PrepinacFiriem";
import { jeTestovacia } from "@/lib/faktero/testovacia-firma";
import { setActiveProduct, landingPathFor, type ActiveProduct } from "@/lib/faktero/active-product";
import { supabase } from "@/integrations/supabase/client";
import { getActiveCompanyId, oznamZmenuFiriem } from "@/lib/faktero/active-company";
import { useState, useEffect, useRef, type ReactNode } from "react";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import { CreateCompanyDialog } from "@/components/faktero/CreateCompanyDialog";
import { FloatingAIButton } from "@/components/faktero/FloatingAIButton";
import { NotificationBell } from "@/components/faktero/NotificationBell";
import { NahlasitChybu } from "@/components/faktero/NahlasitChybu";
import { OznamAktualizacie } from "@/components/faktero/OznamAktualizacie";
import { OdstavkyInstitucii } from "@/components/faktero/OdstavkyInstitucii";
import { getMyAdminRole } from "@/lib/faktero/admin.functions";
import { pocetMojichUlohFn } from "@/lib/faktero/moje-ulohy.functions";
import { POCTY_ZMENENE, trebaObnovitPocty } from "@/lib/faktero/pocty-menu";
import { useServerFn } from "@tanstack/react-start";
import { MobileBottomNav } from "@/components/mobile/MobileBottomNav";
import { useIsNative } from "@/hooks/useIsNative";
import { useWebRedizajn } from "@/lib/faktero/web-redizajn";
import { initNativePlatform } from "@/lib/mobile/native-init";
import { PrepinacMotivu } from "@/components/faktero/PrepinacMotivu";
import { TlacidloMotivu } from "@/components/faktero/TlacidloMotivu";
import { PrepinacJazyka } from "@/components/faktero/PrepinacJazyka";
import { useT } from "@/lib/i18n/useT";
import { NapovedaOtaznik } from "@/components/faktero/NapovedaOtaznik";
import {
  BocnyPanel,
  SekcieNavigacie,
  podsekciePoloziek,
  useRozbalene,
  jeZbaleny,
  ulozZbalenie,
  type SekciaPanela,
} from "@/components/faktero/shell/BocnyPanel";

import { useKrajinaDane } from "@/lib/faktero/krajina-firmy";
import type { KrajinaDane } from "@/lib/faktero/vat-rates";
import { jeAdminRola } from "@/lib/faktero/opravnenia";
import { smieHlas } from "@/lib/faktero/hlas";
import { HlasoveTlacidlo } from "./HlasoveOvladanie";
import { GlobalneHladanie } from "./GlobalneHladanie";
import { useLepiveHlavickyTabuliek } from "@/hooks/useLepiveHlavickyTabuliek";
import {
  ZIADNE_NEZAUCTOVANE,
  filterOdznaku,
  popisOdkazuOdznakuKluc,
  searchSOdznakom,
  type PoctyNezauctovanych,
  popisOdznakuKluc,
} from "@/lib/faktero/nezauctovane-menu";
type Company = {
  id: string;
  name: string;
  ico?: string | null;
  logo_url?: string | null;
  role: string;
  /** Modul Zamestnanci — zapína sa po firmách. */
  module_employees?: boolean | null;
  /** Pri roli „custom“ oblasti, ku ktorým má človek prístup. */
  permissions?: Record<string, string> | null;
  /** Id skutočnej firmy, ak je táto testovacia (testovacia-firma.ts). */
  testovacia_pre?: string | null;
};

/**
 * Resolve the *view* to render based on access (productMode) and the user's
 * currently selected product (activeProduct from localStorage). When the user
 * only has access to one product, that product wins regardless of activeProduct.
 */
function resolveView(productMode: ProductMode, activeProduct: ActiveProduct): ActiveProduct {
  if (productMode === "invoicing") return "invoicing";
  if (productMode === "logbook") return "logbook";
  return activeProduct;
}

export function AppShell({
  companies,
  activeId,
  onChangeCompany,
  children,
  productMode = "both",
  activeProduct = "invoicing",
}: {
  companies: Company[];
  activeId: string | null;
  onChangeCompany: (id: string) => void;
  children: ReactNode;
  productMode?: ProductMode;
  activeProduct?: ActiveProduct;
}) {
  const { t } = useT();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const locSearch = useRouterState({ select: (s) => s.location.search as Record<string, unknown> });
  const navigate = useNavigate();
  const active = companies.find((c) => c.id === activeId) ?? companies[0];
  const [mobileOpen, setMobileOpen] = useState(false);
  /* Zbalenie panela si pamätá prehliadač. Čítanie je v efekte, nie v
     počiatočnom stave — na serveri `localStorage` neexistuje a vykreslenie by
     sa s prehliadačom nezhodlo. */
  const [panelZbaleny, setPanelZbaleny] = useState(false);
  useEffect(() => setPanelZbaleny(jeZbaleny()), []);
  // Dizajn zvolený na inom zariadení sa po prihlásení prenesie aj sem.
  useEffect(() => {
    void zosuladDizajnSUctom();
  }, []);
  function prepniPanel(v: boolean) {
    setPanelZbaleny(v);
    ulozZbalenie(v);
  }
  const [createOpen, setCreateOpen] = useState(false);
  const [adminRole, setAdminRole] = useState<string | null>(null);
  const [mojeId, setMojeId] = useState<string | null>(null);
  const [scrolled, setScrolled] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 0);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        /* Pole hľadania nie je v Knihe jázd ani na mobile (skryté) — vtedy
           skratku nechaj prehliadaču (J-15). */
        const pole = searchRef.current;
        if (!pole || pole.offsetParent === null) return;
        e.preventDefault();
        pole.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const krajina = useKrajinaDane();
  /* Nemecká firma Knihu jázd nemá: kto má z inej firmy zvolený produkt „Kniha jázd",
     by po prepnutí na nemeckú firmu ostal v prázdnej lište s logom vedúcim na /jazdy. */
  const view =
    krajina === "DE" && productMode === "both" ? "invoicing" : resolveView(productMode, activeProduct);
  const isCompanyAdmin = jeAdminRola(active?.role);
  const nav = filterNav(
    view,
    isCompanyAdmin,
    krajina,
    Boolean(active?.module_employees),
    active?.role ?? null,
    active?.permissions ?? null,
  );
  /* To isté pravidlo ako lišta (rola, oblasti, krajina) pre „Vytvoriť“ a avatar (S-14, S-19). */
  const kontextMenu = {
    isCompanyAdmin,
    krajina,
    rola: active?.role ?? null,
    opravnenia: active?.permissions ?? null,
  };
  const rychleVytvorenie = filtrujPolozky(QUICK_CREATE, kontextMenu);
  const odkazyNastaveni = filtrujPolozky(ACCOUNT_SETTINGS_LINKS, kontextMenu);
  const odkazyApi = filtrujPolozky(ACCOUNT_API_LINKS, kontextMenu);
  const homePath = landingPathFor(view);
  // Nemecká firma knihu jázd nemá (Fahrtenbuch musí byť nemenné) — prepínač produktov by viedol do prázdna.
  const canSwitch = productMode === "both" && krajina !== "DE";
  const nedostupne = nedostupneAgendy(pathname, krajina);

  function switchProduct() {
    const next: ActiveProduct = view === "invoicing" ? "logbook" : "invoicing";
    setActiveProduct(next);
    navigate({ to: landingPathFor(next) as any });
    // Force a reload so the shell re-renders with the new view immediately.
    setTimeout(() => window.location.reload(), 0);
  }

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        // Id z relácie v pamäti stačí — riadok platform_admins aj tak stráži RLS.
        const { data: u } = await supabase.auth.getSession();
        const uid = u.session?.user?.id;
        if (!uid || cancelled) return;
        const { data } = await supabase
          .from("platform_admins")
          .select("role")
          .eq("user_id", uid)
          .maybeSingle();
        if (!cancelled) {
          setAdminRole((data?.role as string | undefined) ?? null);
          setMojeId(uid);
        }
      } catch {
        if (!cancelled) setAdminRole(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  /*
    Počty pri položkách menu — Nespracované (doklady a neskontrolované
    bločky), Iné doklady (nespracované), Prijaté eFaktúry (nezaevidované) a Moje úlohy (schválenie,
    komentáre, nespracované, eFaktúry). Všetko dá jedna serverová funkcia
    prihláseným klientom, takže vlastný prístup bez oblasti Doklady dostane
    pri eFaktúrach 0, tak ako na stránke.

    Obnovujú sa raz za minútu (jeden časovač), po prepnutí firmy, po udalosti
    `obnovPoctyMenu()`, po návrate na kartu a pri prechode na inú stránku
    podľa `trebaObnovitPocty` — po odchode zo stránky s dokladmi vždy, inak
    len keď sú staršie než 30 s.
  */
  const nacitajPocty = useServerFn(pocetMojichUlohFn);
  const [pocty, setPocty] = useState({
    nespracovane: 0,
    blocky: 0,
    efaktury: 0,
    ostatne: 0,
    spolu: 0,
    nezauctovane: ZIADNE_NEZAUCTOVANE as PoctyNezauctovanych,
  });
  const poctyRef = useRef({ cesta: null as string | null, kedy: 0, firma: null as string | null });
  const obnovPocty = useRef<() => void>(() => {});
  useEffect(() => {
    let zrusene = false;
    let poradie = 0;
    const nacitaj = async () => {
      const cid = getActiveCompanyId();
      if (!cid) return;
      const moje = ++poradie;
      poctyRef.current.kedy = Date.now();
      poctyRef.current.firma = cid;
      const r = await nacitajPocty({ data: { company_id: cid } });
      // Staršia odpoveď nesmie prepísať novšiu (alebo počty inej firmy).
      if (zrusene || moje !== poradie || getActiveCompanyId() !== cid) return;
      if (r.bezPristupu) return firmaZmizla();
      setPocty({
        nespracovane: r.doklady,
        blocky: r.blocky,
        efaktury: r.efaktury,
        ostatne: r.ostatne ?? 0,
        spolu: r.spolu,
        nezauctovane: r.nezauctovane ?? ZIADNE_NEZAUCTOVANE,
      });
    };
    /*
      Zapamätaná firma medzičasom zmizla (zmazaná, človeka z nej vyradili):
      server odmietne prístup a bez zásahu by sa to opakovalo každú minútu.
      Rozloženie znova načíta firmy a prepne na takú, do ktorej človek patrí.
    */
    let odmietnuta: string | null = null;
    function firmaZmizla() {
      const cid = getActiveCompanyId();
      if (cid && cid !== odmietnuta) {
        odmietnuta = cid;
        oznamZmenuFiriem();
      }
    }
    obnovPocty.current = () =>
      void nacitaj().catch((e) => {
        if (/nemáte prístup/.test(String(e?.message ?? ""))) firmaZmizla();
      });
    const naKarte = () => {
      if (document.visibilityState === "visible") obnovPocty.current();
    };
    const casovac = setInterval(() => {
      if (document.visibilityState !== "hidden") obnovPocty.current();
    }, 60_000);
    window.addEventListener(POCTY_ZMENENE, obnovPocty.current);
    document.addEventListener("visibilitychange", naKarte);
    return () => {
      zrusene = true;
      clearInterval(casovac);
      window.removeEventListener(POCTY_ZMENENE, obnovPocty.current);
      document.removeEventListener("visibilitychange", naKarte);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    const p = poctyRef.current;
    const inaFirma = p.firma !== getActiveCompanyId();
    if (inaFirma || trebaObnovitPocty(p.cesta, pathname, Date.now() - p.kedy)) {
      obnovPocty.current();
    }
    p.cesta = pathname;
  }, [pathname, activeId]);
  const pocetNespracovanych = pocty.nespracovane;
  const pocetBlockov = pocty.blocky;
  const pocetEfaktur = pocty.efaktury;
  const pocetUloh = pocty.spolu;
  const pocetPriPolozke = (c: NavChild) =>
    poctyPolozky(c, {
      nespracovane: pocetNespracovanych,
      blocky: pocetBlockov,
      efaktury: pocetEfaktur,
      ostatne: pocty.ostatne,
      nezauctovane: pocty.nezauctovane,
    });

  /* Okno na nahlásenie chyby má stav tu — otvára sa z ponuky pod avatarom. */
  const [nahlasenieOtvorene, setNahlasenieOtvorene] = useState(false);
  // Ponuka pod avatarom je miesto, kde človek pomoc hľadá — Telegram sem patrí, nie len na stránku podpory.
  const telegram = useTelegramPodpora();
  const whatsapp = useWhatsAppPodpora();

  /* Ten istý zoznam, len v tvare, aký čaká bočný panel. Filtre (produkt,
     práva, krajina) sa už uplatnili v `filterNav` — tu sa nič nevyberá. */
  const sekcie: SekciaPanela[] = nav.map((g) => ({
    key: g.key,
    label: g.label,
    icon: g.icon,
    cesta: g.match[0],
    pocet: g.key === "moje-ulohy" ? pocetUloh : g.key === "efaktura" ? pocetEfaktur : undefined,
    polozky: g.children.map((c) => ({
      to: c.to,
      search: c.search,
      label: c.label,
      skupina: c.skupina,
      pocet: pocetPriPolozke(c),
      nezauctovane: filterOdznaku(c.nezauctovane, pocty.nezauctovane),
    })),
  }));

  const dizajn = useDizajn();
  /* Vrstva vzhľadu webu (styles/web.css) — appka v telefóne ju mať nesmie. */
  const nativna = useIsNative();
  useWebRedizajn(!nativna);
  const { skupina: activeGroup, polozka: activeKey } = aktivnaVListe(nav, pathname, locSearch);
  /* Horný pás podnavigácie (kompaktný režim): aktívny tab do pohľadu, ak pás pretečie. */
  const pasRef = useRef<HTMLUListElement>(null);
  useEffect(() => {
    const pas = pasRef.current;
    if (!pas) return;
    if (pas.scrollWidth > pas.clientWidth)
      pas.querySelector<HTMLElement>("[data-aktivny-tab]")?.scrollIntoView({ inline: "center", block: "nearest" });
  }, [activeKey, activeGroup?.key, dizajn]);

  /*
    `scope: "local"` odhlási **toto** zariadenie, nie účet všade.

    Supabase má bez neho `scope: "global"`, čiže odhlásenie na webe odvolá
    všetky tokeny účtu — a človeka to vyhodí aj z appky v telefóne, hoci sa jej
    ani nedotkol. Relácia sa tu maže z prehliadača; telefón si tú svoju drží
    ďalej.
  */
  async function signOut() {
    await supabase.auth.signOut({ scope: "local" });
    window.location.href = "/prihlasenie";
  }

  /*
    Skutočná výška lepivej hlavičky do `--vyska-hlavicky`: pás podmenu
    kompaktného dizajnu sa zalamuje (jeden aj dva riadky) a náhľad dokladu
    s `top-20` pod ním zmizol hore.
  */
  const hlavickaRef = useRef<HTMLElement>(null);
  /* Riadok s názvami stĺpcov sa vo všetkých tabuľkách obsahu lepí pod hlavičku. */
  const obsahRef = useRef<HTMLElement>(null);
  useLepiveHlavickyTabuliek(obsahRef);
  useEffect(() => {
    const el = hlavickaRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const koren = document.documentElement;
    const zapis = () => koren.style.setProperty("--vyska-hlavicky", `${Math.round(el.getBoundingClientRect().height)}px`);
    zapis();
    const ro = new ResizeObserver(zapis);
    ro.observe(el);
    return () => {
      ro.disconnect();
      koren.style.removeProperty("--vyska-hlavicky");
    };
  }, []);

  return (
    /*
      Rám aplikácie je vodorovný: panel vľavo, obsah vpravo. Predtým boli nad
      obsahom dva riadky navigácie a na notebooku z výšky okna ubrali skoro
      stovku bodov — pri hustých tabuľkách bolo vidieť o dva riadky menej.
    */
    <div
      data-web-redizajn={nativna ? undefined : ""}
      className="flex min-h-screen w-full bg-page text-foreground"
    >
      <BocnyPanel
        sekcie={sekcie}
        aktivnaSekcia={activeGroup?.key ?? null}
        aktivnaPolozka={activeKey}
        domov={homePath}
        zbaleny={panelZbaleny}
        onZbal={prepniPanel}
        pas={dizajn === "kompaktny"}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top header */}
        <header
          ref={hlavickaRef}
          className={`sticky top-0 z-40 border-b border-border transition-[background-color,backdrop-filter] ${
            scrolled ? "bg-card/80 backdrop-blur-[8px]" : "bg-card"
          }`}
        >
          {/*
          Na telefóne je pruh zelený — rovnako ako v appke, aby to bol na oko
          jeden program. Na počítači ostáva tichý: zelená tu má znamenať „daj
          sa kliknúť", a keby ju nosila celá lišta, prestala by to znamenať.
          Farba je na vnútornom riadku, nie na hlavičke — tá si pri rolovaní
          mení pozadie a zelená by sa s ňou prala.
        */}
          <div data-w-zelena-lista className="flex h-14 items-center gap-2.5 px-4 max-md:bg-primary max-md:text-primary-foreground lg:px-6">
            {/* Mobile menu trigger */}
            <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
              <SheetTrigger asChild>
                <button
                  className="grid h-8 w-8 place-items-center rounded-md text-muted-foreground hover:bg-secondary max-md:text-primary-foreground max-md:hover:bg-white/15 lg:hidden"
                  aria-label={t("Menu")}
                >
                  <Menu className="h-5 w-5" />
                </button>
              </SheetTrigger>
              <SheetContent side="left" className="w-80 overflow-y-auto p-0">
                <MobileNav
                  pocetNespracovanych={pocetNespracovanych}
                  pocetBlockov={pocetBlockov}
                  pocetEfaktur={pocetEfaktur}
                  pocetOstatnych={pocty.ostatne}
                  pocetUloh={pocetUloh}
                  nezauctovane={pocty.nezauctovane}
                  pathname={pathname}
                  active={active}
                  companies={companies}
                  nav={nav}
                  homePath={homePath}
                  view={view}
                  canSwitch={canSwitch}
                  onSwitchProduct={switchProduct}
                  onChangeCompany={onChangeCompany}
                  onSignOut={signOut}
                  onAddCompany={() => {
                    setMobileOpen(false);
                    setCreateOpen(true);
                  }}
                  onClose={() => setMobileOpen(false)}
                />
              </SheetContent>
            </Sheet>

            {/*
            Na zelenej lište ostáva zo značky len znak — nápis „Faktero" je
            tmavozelený a na zelenej by zanikol; obeliť ho filtrom sa nedá,
            logo má vlastnú dlaždicu a z tej by ostal biely štvorec. Vedľa
            znaku je meno firmy, presne ako v appke: v telefóne je to
            užitočnejšie než nápis, v ktorom programe človek je — a prepínač
            firiem je aj tak v menu.
          */}
            {/* Na počítači je logo v bočnom paneli — dvakrát netreba. */}
            <Link
              to={homePath as any}
              className="flex min-w-0 shrink items-center gap-2 lg:hidden"
              aria-label="Faktero"
            >
              <Logo variant="icon" className="h-7 w-7 shrink-0 md:hidden" />
              {/* Obal drží `hidden` — vnútorné `dark:block` svetlého loga by ho inak
                  v tmavom motíve prebilo a na telefóne by sa logo kreslilo cez jazyk. */}
              <span className="hidden shrink-0 md:block">
                <Logo className="h-7" />
              </span>
              {active && (
                <span className="truncate text-[13px] font-semibold md:hidden">{active.name}</span>
              )}
              {active && jeTestovacia(active) && (
                <StitokTestovacej kratky className="md:hidden" />
              )}
            </Link>

            {/* Hairline divider */}
            <div className="hidden h-5 w-px bg-black/[0.08] md:block lg:hidden dark:bg-white/[0.12]" />

            {/* Product segmented control — separate axis from company switcher */}
            {canSwitch && (
              <div
                role="tablist"
                aria-label={t("Produkt")}
                /* Naľavo od prepínača firiem — obe sú kontext, v ktorom človek
                   práve je, tak patria vedľa seba. */
                className="hidden h-7 shrink-0 items-center gap-0.5 rounded-full bg-muted/60 p-[2px] md:inline-flex"
              >
                {(
                  [
                    { key: "invoicing" as ActiveProduct, label: "Fakturácia", Icon: FileText },
                    { key: "logbook" as ActiveProduct, label: "Kniha jázd", Icon: Car },
                  ] satisfies { key: ActiveProduct; label: string; Icon: typeof FileText }[]
                ).map(({ key, label, Icon }) => {
                  const isActive = view === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      aria-label={t(label)}
                      title={t(label)}
                      onClick={() => {
                        if (!isActive) switchProduct();
                      }}
                      className={`flex items-center rounded-full px-[11px] py-[4px] text-[12px] leading-none transition ${
                        isActive
                          ? "bg-background font-medium text-foreground shadow-sm"
                          : "bg-transparent text-muted-foreground hover:bg-background/50"
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5 min-[900px]:hidden" />
                      <span className="hidden min-[900px]:inline">{t(label)}</span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Prepínač firiem — hľadanie, šípky, naposledy použité hore (PrepinacFiriem.tsx). */}
            {active && (
              <PrepinacFiriem
                active={active}
                companies={companies}
                activeId={active.id}
                onChangeCompany={onChangeCompany}
                onAddCompany={() => setCreateOpen(true)}
              />
            )}

            {/* Hľadanie naprieč agendami firmy (⌘K) — GlobalneHladanie.tsx; na telefóne lupa. */}
            {view !== "logbook" ? (
              <GlobalneHladanie
                companyId={active?.id ?? null}
                inputRef={searchRef}
                kontext={{
                  ...kontextMenu,
                  adminPlatformy: Boolean(adminRole),
                  modulZamestnanci: Boolean(active?.module_employees),
                  knihaJazd: productMode !== "invoicing" && krajina !== "DE",
                }}
              />
            ) : (
              <div className="flex-1" />
            )}

            {/* Right cluster */}
            <div className="ml-auto flex items-center gap-1.5">
              <PrepinacJazyka className="max-md:border-white/30 max-md:text-primary-foreground max-md:hover:bg-white/15 max-md:hover:text-primary-foreground max-md:data-[state=open]:text-primary-foreground" />
              <TlacidloMotivu className="max-md:hidden" />
              {/* Nahlásenie chyby priamo v hlavičke — v ponuke pod avatarom ho nikto nenašiel. */}
              <button
                type="button"
                onClick={() => setNahlasenieOtvorene(true)}
                title={t("Nahlásiť chybu alebo návrh")}
                aria-label={t("Nahlásiť chybu")}
                className="inline-flex h-8 items-center gap-1.5 rounded-full border border-border px-2.5 text-[12px] font-medium text-muted-foreground hover:border-primary/40 hover:text-foreground max-md:border-white/30 max-md:text-primary-foreground max-md:hover:bg-white/15"
              >
                <Bug className="h-3.5 w-3.5" />
                <span className="hidden lg:inline">{t("Nahlásiť chybu")}</span>
              </button>
              {/* Hlasové ovládanie (test) — len administrátori platformy, len web (HLAS_PRE v hlas.ts). */}
              {smieHlas({ adminRole, nativna, userId: mojeId }) && (
                <HlasoveTlacidlo
                  onPrepniFirmu={onChangeCompany}
                  className="max-md:border-white/30 max-md:text-primary-foreground max-md:hover:bg-white/15"
                />
              )}
              <NotificationBell className="max-md:text-primary-foreground max-md:hover:bg-white/15" />

              {/* Quick create — the only filled element */}
              {view !== "logbook" && (
                <DropdownMenu>
                  {/* Na telefóne je vidieť len „+“ — meno tlačidla musí niesť aria-label. */}
                  <DropdownMenuTrigger
                    aria-label={t("Vytvoriť")}
                    className="inline-flex h-8 items-center gap-1.5 rounded-full bg-primary px-3 text-[12px] font-medium text-primary-foreground hover:opacity-90 max-md:bg-white max-md:text-primary">
                    <Plus className="h-3.5 w-3.5" />{" "}
                    <span className="hidden sm:inline">{t("Vytvoriť")}</span>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-56">
                    <DropdownMenuLabel className="flex items-center gap-1.5 text-xs">
                      <Sparkles className="h-3 w-3" /> {t("Rýchle vytvorenie")}
                    </DropdownMenuLabel>
                    {rychleVytvorenie.map((c) => (
                      <DropdownMenuItem key={c.to + c.label} asChild>
                        <Link to={c.to as any} search={c.search as any}>
                          {t(c.label)}
                        </Link>
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
              )}

              {/* Profile avatar */}
              <DropdownMenu>
                <DropdownMenuTrigger
                  aria-label={t("Účet")}
                  className="grid h-8 w-8 place-items-center rounded-full bg-primary/10 text-[12px] font-bold text-primary-hover ring-1 ring-primary/20 hover:ring-primary/45 max-md:bg-white/20 max-md:text-primary-foreground max-md:ring-white/40">
                  {(active?.name?.[0] ?? "U").toUpperCase()}
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-60">
                  <DropdownMenuLabel>{t("Účet")}</DropdownMenuLabel>
                  <DropdownMenuItem asChild>
                    <Link to={"/nastavenia" as any}>
                      <User className="mr-2 h-3.5 w-3.5" /> {t("Profil")}
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem asChild>
                    <Link to="/predplatne">
                      <CreditCard className="mr-2 h-3.5 w-3.5" /> {t("Predplatné")}
                    </Link>
                  </DropdownMenuItem>
                  {/* Program pre účtovné kancelárie — prihláška, odkaz, klienti a provízie. */}
                  <DropdownMenuItem asChild>
                    <Link to={"/partner" as any}>
                      <Handshake className="mr-2 h-3.5 w-3.5" /> {t("Partnerský program")}
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuLabel className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <Settings className="h-3 w-3" /> {t("Nastavenia")}
                  </DropdownMenuLabel>
                  {odkazyNastaveni.map((c) => (
                    <DropdownMenuItem key={c.to + c.label} asChild>
                      <Link to={c.to as any}>{t(c.label)}</Link>
                    </DropdownMenuItem>
                  ))}
                  <DropdownMenuSeparator />
                  <DropdownMenuLabel className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <KeyRound className="h-3 w-3" /> API
                  </DropdownMenuLabel>
                  {odkazyApi.map((c) => (
                    <DropdownMenuItem key={c.to + c.label} asChild>
                      <Link to={c.to as any}>{t(c.label)}</Link>
                    </DropdownMenuItem>
                  ))}
                  <DropdownMenuSeparator />
                  <DropdownMenuItem asChild>
                    <Link to={"/podpora" as any}>
                      <HelpCircle className="mr-2 h-3.5 w-3.5" /> {t("Pomoc a podpora")}
                    </Link>
                  </DropdownMenuItem>
                  {telegram?.bot && (
                    <DropdownMenuItem asChild>
                      <a href={odkazNaTelegram(telegram.bot)} target="_blank" rel="noopener noreferrer">
                        <Send className="mr-2 h-3.5 w-3.5" /> {t("Napísať na Telegram")}
                      </a>
                    </DropdownMenuItem>
                  )}
                  {whatsapp?.cislo && (
                    <DropdownMenuItem asChild>
                      <a
                        href={odkazNaWhatsApp(
                          whatsapp.cislo,
                          t("Dobrý deň, potrebujem pomoc s Fakterom."),
                        )}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <WhatsAppIkona className="mr-2 h-3.5 w-3.5" /> {t("Napísať na WhatsApp")}
                      </a>
                    </DropdownMenuItem>
                  )}
                  {/* Nahlásiť sa dá z každej stránky — chyba sa nájde tam, kde človek pracuje. */}
                  <DropdownMenuItem
                    onSelect={(e) => {
                      e.preventDefault();
                      setNahlasenieOtvorene(true);
                    }}
                  >
                    <Bug className="mr-2 h-3.5 w-3.5" /> {t("Nahlásiť chybu alebo návrh")}
                  </DropdownMenuItem>
                  {adminRole && (
                    <DropdownMenuItem asChild>
                      <Link to={"/admin" as any}>
                        <Shield className="mr-2 h-3.5 w-3.5 text-primary" /> Platform Admin
                      </Link>
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuSeparator />
                  {/*
                  Prepínač je v ponuke, nie v hlavičke: vzhľad si človek zvolí
                  raz a potom naň nesiaha, takže by v lište len zaberal miesto.
                  `onSelect` s `preventDefault` drží ponuku otvorenú — inak by
                  sa zavrela pri prvom kliknutí a zmenu by nebolo vidieť.
                */}
                  <div className="px-2 py-1.5" onClick={(e) => e.stopPropagation()}>
                    <div className="mb-1 text-xs font-semibold text-muted-foreground">
                      {t("Vzhľad")}
                    </div>
                    <PrepinacMotivu />
                    <div className="mb-1 mt-2 text-xs font-semibold text-muted-foreground">
                      {t("Dizajn")}
                    </div>
                    <PrepinacDizajnu />
                  </div>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={signOut}>
                    <LogOut className="mr-2 h-3.5 w-3.5" /> {t("Odhlásiť")}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>
          {/*
            Kompaktné rozloženie: podstránky aktívnej sekcie ako vodorovná lišta
            („Prehľad · Banka · Faktúry a Bločky · Nespracované…") — bočný
            panel je len pás ikon.
          */}
          {dizajn === "kompaktny" && activeGroup && activeGroup.children.length > 1 && (
            /* Lišta sa zalamuje: pri posúvaní do strany (overflow-x-auto) bolo na Macu a pri
               myši bez vodorovného kolieska vidno len prvých ~9 podstránok, zvyšok — aj
               aktívna podstránka — ostal za okrajom bez náznaku, že tam niečo je. */
            <nav aria-label={t(activeGroup.label)} className="hidden border-t border-border px-4 lg:block lg:px-6">
              {/* Pás s oddielmi (Fakturácia): každá skupina má vľavo 17 px a oddeľovač v tom
                  mieste; ul je posunutý o -17 px a obal oreže oddeľovač na začiatku riadka. */}
              <div className="overflow-hidden">
              <ul
                ref={pasRef}
                className={`flex flex-wrap items-center py-2 ${
                  activeGroup.children.some((c) => c.oddiel != null) ? "-ml-[17px] gap-y-1" : "gap-1"
                }`}
              >
                <li
                  className={`mr-2 shrink-0 text-sm font-semibold text-foreground ${
                    activeGroup.children.some((c) => c.oddiel != null) ? "ml-[17px]" : ""
                  }`}
                >
                  {t(activeGroup.label)}
                </li>
                {podsekciePoloziek(activeGroup.children).map((g, gi) => {
                  const maPodsekcie = activeGroup.children.some((c) => c.skupina);
                  const maOddiely = activeGroup.children.some((c) => c.oddiel != null);
                  const odkaz = (c: (typeof activeGroup.children)[number]) => {
                    const je = activeKey === c.to + c.label;
                    const Ikona = c.smer === "vydane" ? ArrowUpRight : c.smer === "prijate" ? ArrowDownLeft : null;
                    const pocet = pocetPriPolozke(c);
                    const odznak = filterOdznaku(c.nezauctovane, pocty.nezauctovane);
                    /* Číslo nezaúčtovaných je samostatný odkaz na filter; názov záložky
                       otvára celý zoznam bez filtra (Patrik 31. 12. 2026). */
                    const odkazOdznaku = !!(pocet && odznak);
                    return (
                      <li key={c.to + c.label} className={`shrink-0 ${odkazOdznaku ? "relative" : ""}`}>
                        <Link
                          to={c.to as any}
                          search={c.search as any}
                          data-aktivny-tab={je ? "" : undefined}
                          aria-current={je ? "page" : undefined}
                          className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-sm ${
                            je
                              ? "bg-emerald-50 font-medium text-emerald-900 ring-1 ring-inset ring-emerald-300 dark:bg-emerald-950/40 dark:text-emerald-100 dark:ring-emerald-700"
                              : "text-muted-foreground hover:bg-muted hover:text-foreground"
                          }`}
                        >
                          {Ikona ? (
                            <Ikona
                              aria-hidden="true"
                              className={`h-3.5 w-3.5 shrink-0 ${c.smer === "vydane" ? "text-emerald-500" : "text-blue-500"}`}
                            />
                          ) : null}
                          {t(c.label)}
                          {pocet && !odkazOdznaku ? (
                            <span
                              data-w-pocet
                              className="rounded-full bg-primary px-1.5 py-px text-[11px] font-semibold leading-4 text-primary-foreground tabular-nums"
                              aria-label={t("{n} čaká", { n: pocet })}
                            >
                              {pocet > 99 ? "99+" : pocet}
                            </span>
                          ) : null}
                          {/* Miesto pre číslo-odkaz (ten leží nad ním): rovnaká šírka pri 1 aj 99+. */}
                          {odkazOdznaku ? (
                            <span
                              aria-hidden="true"
                              data-w-pocet
                              className="invisible rounded-full px-1.5 py-px text-[11px] font-semibold leading-4 tabular-nums"
                            >
                              {pocet! > 99 ? "99+" : pocet}
                            </span>
                          ) : null}
                        </Link>
                        {odkazOdznaku && odznak ? (
                          <Link
                            to={c.to as any}
                            search={searchSOdznakom(c.search, pocet, odznak) as any}
                            data-w-pocet
                            data-w-odznak-filtra
                            title={t(popisOdkazuOdznakuKluc(odznak))}
                            aria-label={`${t(popisOdkazuOdznakuKluc(odznak))} — ${t(popisOdznakuKluc(odznak), { n: pocet })}`}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full bg-primary px-1.5 py-px text-[11px] font-semibold leading-4 text-primary-foreground tabular-nums hover:ring-2 hover:ring-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            {pocet! > 99 ? "99+" : pocet}
                          </Link>
                        ) : null}
                      </li>
                    );
                  };
                  /* Oddiely (Fakturácia): skupiny bez nadpisu, medzi nimi zvislý oddeľovač. */
                  if (maOddiely && !maPodsekcie) {
                    const oddiely: (typeof activeGroup.children)[] = [];
                    for (const c of g.polozky) {
                      const i = c.oddiel ?? 0;
                      const posledny = oddiely[oddiely.length - 1];
                      if (posledny && (posledny[0].oddiel ?? 0) === i) posledny.push(c);
                      else oddiely.push([c]);
                    }
                    return oddiely.map((o, oi) => (
                      <li
                        key={`oddiel-${gi}-${oi}`}
                        className={`relative flex shrink-0 items-center ${oi === 0 ? "ml-1" : "ml-[17px]"}`}
                      >
                        {oi > 0 ? (
                          <span
                            aria-hidden="true"
                            className="absolute -left-[9px] top-1/2 h-[18px] w-px -translate-y-1/2 bg-border"
                          />
                        ) : null}
                        <ul className="flex items-center gap-1">{o.map(odkaz)}</ul>
                      </li>
                    ));
                  }
                  const odkazy = g.polozky.map(odkaz);
                  if (!maPodsekcie) return odkazy;
                  /* Podsekcie ako skupiny: oddelené zvislou čiarou, nadpis malým
                     písmom pred svojimi stránkami. Skupina sa nezalomí na dvoje. */
                  return (
                    <li
                      key={`podsekcia-${gi}`}
                      className={`flex shrink-0 items-center gap-0.5 ${gi > 0 ? "border-l border-border pl-2" : ""}`}
                    >
                      {g.nadpis && (
                        <span
                          data-w-podsekcia-menu
                          className="px-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground"
                        >
                          {t(g.nadpis)}
                        </span>
                      )}
                      <ul aria-label={g.nadpis ? t(g.nadpis) : undefined} className="flex items-center gap-0.5">
                        {odkazy}
                      </ul>
                    </li>
                  );
                })}
              </ul>
              </div>
            </nav>
          )}
        </header>

        <main ref={obsahRef} id="obsah" tabIndex={-1} className="flex min-w-0 flex-1 flex-col outline-none">
          {/* Plánovaná aktualizácia (platformove_oznamy) — len web, appka má vlastné okná. */}
          {!nativna && <OznamAktualizacie />}
          {!nativna && <OdstavkyInstitucii />}
          {nedostupne ? (
            /* Priamy vstup na agendu podľa slovenských predpisov (pokladňa, kniha
               jázd, zamestnanci) — nemecká firma dostane vysvetlenie, nie agendu. */
            <PageBody>
              <div
                role="status"
                className="mx-auto mt-6 max-w-2xl rounded-xl border border-border bg-card p-6 text-sm"
              >
                <h1 className="text-lg font-semibold">
                  {t("{nazov} pre firmy v Nemecku zatiaľ nie je", { nazov: t(nedostupne.nazov) })}
                </h1>
                <p className="mt-2 text-muted-foreground">{t(nedostupne.dovod)}</p>
                <p className="mt-4">
                  <a href="/pomoc/nemecko" className="text-primary underline underline-offset-2">
                    {t("Čo Faktero pre firmy v Nemecku robí a čo nie")}
                  </a>
                </p>
              </div>
            </PageBody>
          ) : (
            children
          )}
        </main>
      </div>
      <CreateCompanyDialog open={createOpen} onOpenChange={setCreateOpen} />
      <FloatingAIButton />
      <NahlasitChybu otvorene={nahlasenieOtvorene} onZavri={() => setNahlasenieOtvorene(false)} />
      <NativeShellExtras />
    </div>
  );
}

function NativeShellExtras() {
  const isNative = useIsNative();
  useEffect(() => {
    initNativePlatform();
  }, []);
  if (!isNative) return null;
  return <MobileBottomNav />;
}

function MobileNav({
  pathname,
  active,
  companies,
  nav,
  homePath,
  view,
  canSwitch,
  onSwitchProduct,
  onChangeCompany,
  onSignOut,
  onAddCompany,
  onClose,
  pocetNespracovanych,
  pocetBlockov,
  pocetEfaktur,
  pocetOstatnych,
  pocetUloh,
  nezauctovane,
}: {
  pathname: string;
  active: Company | undefined;
  companies: Company[];
  nav: NavGroup[];
  homePath: string;
  view: ActiveProduct;
  canSwitch: boolean;
  onSwitchProduct: () => void;
  onChangeCompany: (id: string) => void;
  onSignOut: () => void;
  onAddCompany: () => void;
  onClose: () => void;
  pocetNespracovanych?: number;
  pocetBlockov?: number;
  pocetEfaktur?: number;
  pocetOstatnych?: number;
  pocetUloh?: number;
  nezauctovane?: PoctyNezauctovanych;
}) {
  const { t } = useT();
  const locSearch = useRouterState({ select: (s) => s.location.search as Record<string, unknown> });
  const sekcie: SekciaPanela[] = nav.map((g) => ({
    key: g.key,
    label: g.label,
    icon: g.icon,
    cesta: g.match[0],
    pocet: g.key === "moje-ulohy" ? pocetUloh : g.key === "efaktura" ? pocetEfaktur : undefined,
    polozky: g.children.map((c) => ({
      to: c.to,
      search: c.search,
      label: c.label,
      skupina: c.skupina,
      pocet: poctyPolozky(c, {
        nespracovane: pocetNespracovanych,
        blocky: pocetBlockov,
        efaktury: pocetEfaktur,
        ostatne: pocetOstatnych,
        nezauctovane,
      }),
      nezauctovane: filterOdznaku(c.nezauctovane, nezauctovane),
    })),
  }));
  const aktivna = aktivnaVListe(nav, pathname, locSearch);
  const aktivnaSekcia = aktivna.skupina?.key ?? null;
  const aktivnaPolozka = aktivna.polozka;
  const { otvorene, prepni } = useRozbalene(aktivnaSekcia);

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-14 items-center justify-between border-b border-border px-4">
        <Link to={homePath as any} onClick={onClose} className="flex items-center gap-2">
          <span className="grid h-7 w-7 place-items-center rounded-lg bg-primary font-bold text-primary-foreground">
            F
          </span>
          <span className="font-semibold">Faktero</span>
        </Link>
        <button
          onClick={onClose}
          aria-label={t("Zavrieť")}
          className="grid h-8 w-8 place-items-center rounded-md hover:bg-secondary"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
      {canSwitch && (
        <button
          type="button"
          onClick={() => {
            onClose();
            onSwitchProduct();
          }}
          className="flex items-center justify-center gap-1.5 border-b border-border bg-secondary/40 px-4 py-2 text-xs font-medium text-foreground/80 hover:bg-secondary"
        >
          <ArrowRightLeft className="h-3.5 w-3.5 text-muted-foreground" />
          {view === "invoicing" ? t("Prepnúť na Knihu jázd") : t("Prepnúť na Fakturáciu")}
        </button>
      )}
      {active && (
        <div className="border-b border-border px-4 py-3">
          <div className="text-xs font-semibold text-muted-foreground">{t("Firma")}</div>
          {/* Rovnaký zoznam ako v hlavičke na počítači — výber cez <select> sa pri
              desiatkach firiem nedal prehľadať. */}
          <div className="-mx-2 mt-1">
            <ZoznamFiriem
              companies={companies}
              activeId={active.id}
              vyskaZoznamu="max-h-64"
              onVyber={(id) => {
                if (id === active.id) onClose();
                else onChangeCompany(id);
              }}
            />
          </div>
          {companies.length > 1 && (
            <Link
              to="/firmy"
              onClick={onClose}
              className="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-border px-2 py-1.5 text-sm hover:bg-secondary"
            >
              {t("Všetky firmy ({pocet})", { pocet: companies.length })}
            </Link>
          )}
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              onAddCompany();
            }}
            className="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-border px-2 py-1.5 text-sm hover:bg-secondary"
          >
            <Plus className="h-3.5 w-3.5" /> {t("Pridať firmu")}
          </button>
        </div>
      )}
      {/* To isté vykreslenie ako na počítači — položky sa nesmú rozísť. */}
      <nav className="flex-1 overflow-y-auto px-2 py-3">
        <SekcieNavigacie
          sekcie={sekcie}
          aktivnaSekcia={aktivnaSekcia}
          aktivnaPolozka={aktivnaPolozka}
          otvorene={otvorene}
          onPrepni={prepni}
          onPrejdi={onClose}
        />
      </nav>
      <div className="border-t border-border p-3">
        <button
          onClick={onSignOut}
          className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-sm hover:bg-secondary"
        >
          <LogOut className="h-4 w-4" /> {t("Odhlásiť")}
        </button>
      </div>
    </div>
  );
}

/**
 * Späť tam, odkiaľ človek prišiel. Keď stránku otvoril priamo (odkaz z
 * mailu, obnovenie), história v aplikácii nie je — vtedy o úroveň vyššie, na
 * prvú nadradenú cestu, ktorá ako stránka existuje. Zdieľa ho `PageHeader`
 * aj hlavička detailu dokladu (`DocumentDetailHeader`).
 */
export function useSpat() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const router = useRouter();
  const navigate = useNavigate();
  // Späť je všade okrem úvodného prehľadu — aj na stránkach z kategórií menu
  // (Pokladňa, Exporty…), ktoré majú v adrese len jednu úroveň.
  const podstranka = !["", "/dashboard", "/onboarding"].includes(pathname.replace(/\/+$/, ""));

  function spat() {
    if (router.history.canGoBack()) {
      router.history.back();
      return;
    }
    const casti = pathname.replace(/\/+$/, "").split("/").filter(Boolean);
    const trasy = router.routesByPath as unknown as Record<string, unknown>;
    for (let i = casti.length - 1; i > 0; i--) {
      const cesta = "/" + casti.slice(0, i).join("/");
      if (trasy[cesta] || trasy[cesta + "/"]) {
        navigate({ to: cesta as never });
        return;
      }
    }
    navigate({ to: "/dashboard" as never });
  }

  return { podstranka, spat };
}

/**
 * Ku ktorej stránke patrí ktorý manuál. Odkaz sa vykreslí v hlavičke sám —
 * inak by ho bolo treba dopísať do osemdesiatich súborov a pri každej novej
 * stránke naň znova zabudnúť.
 *
 * Poradie nerozhoduje, hľadá sa **najdlhšia zhoda** predpony, takže
 * `/sklad/objednavky` nájde svoj vlastný manuál a nie ten skladový.
 */
export function PageHeader({
  title,
  description,
  action,
  help,
  sirka,
  popisRezim,
  popisDalej,
}: {
  title: string;
  /**
   * Vysvetľujúci popis stránky. Predvolene sa ukáže ako ikona „?“ pri nadpise
   * (bublina pri prejdení myšou, ťuknutí alebo z klávesnice) — dlhé úvodné
   * odseky tlačili obsah dolu. Detail s parametrom v adrese (`/…/$id`) má v
   * popise údaje (číslo zmluvy, kód karty), tie ostávajú viditeľné.
   */
  description?: string;
  /** Prebije automatiku: „text“ = popis pod nadpisom, „ikona“ = len „?“. */
  popisRezim?: "ikona" | "text";
  /** Ďalšie vysvetlenie s odkazmi — ukáže sa v bubline „?“ pod `description`. */
  popisDalej?: ReactNode;
  action?: ReactNode;
  /**
   * „formular“ = šírka formulára dokladu (72rem obsahu, `max-w-6xl`) —
   * Späť, nadpis aj popis potom začínajú na ľavej hrane karty pod nimi.
   */
  sirka?: "formular";
  /** Vlastný manuál, keď automatický odkaz nesedí. `false` ho skryje. */
  help?: string | false;
}) {
  const { t } = useT();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const manual = help === false ? null : (help ?? manualPre(pathname));
  const { podstranka, spat } = useSpat();
  const sParametrom = useRouterState({
    select: (s) => Object.keys(s.matches[s.matches.length - 1]?.params ?? {}).length > 0,
  });
  const popisAkoText = popisRezim ? popisRezim === "text" : sParametrom;

  return (
    /*
      Šírka je zhora obmedzená spolu s obsahom (`PageBody`) — na širokouhlom
      monitore by sa nadpis inak tiahol cez celú obrazovku a nesedel by nad
      kartami, ktoré pod ním končia na 1440 bodoch.
      Nadpis má minimálnu šírku 20rem – pri minmax(0,…) ho detail s veľa
      tlačidlami (cenová ponuka) zúžil až na „Ponuk…“; radšej sa zalomia tlačidlá.
    */
    <div
      data-w-hlavicka-stranky
      className={`mx-auto flex w-full ${sirka === "formular" ? "max-w-[calc(72rem+3rem)]" : ""} flex-col gap-3 border-b border-border px-4 py-4 sm:px-6 sm:py-5 lg:flex-row lg:flex-wrap lg:items-end lg:justify-between lg:gap-x-6 lg:gap-y-3 lg:px-6`}
    >
      <div className="min-w-0 lg:min-w-[min(100%,24rem)] lg:flex-[1_1_24rem]">
        <div className="flex items-center gap-2">
          {podstranka && (
            <button
              type="button"
              onClick={spat}
              title={t("Späť")}
              aria-label={t("Späť")}
              className="inline-flex shrink-0 items-center gap-1 rounded-md border border-border px-2 py-1 text-sm text-muted-foreground transition hover:bg-secondary hover:text-foreground"
            >
              <ArrowLeft className="h-4 w-4" />
              <span className="hidden sm:inline">{t("Späť")}</span>
            </button>
          )}
          <h1 data-w-nadpis-stranky className="min-w-0 break-words text-xl font-semibold tracking-tight sm:text-2xl">{t(title)}</h1>
          {((description && !popisAkoText) || popisDalej) && (
            <NapovedaOtaznik popis={t("Čo je na tejto stránke: {nazov}", { nazov: t(title) })}>
              {description && !popisAkoText ? (
                <span data-w-popis-stranky className="block">
                  {t(description)}
                </span>
              ) : null}
              {popisDalej ? <span className="mt-1.5 block">{popisDalej}</span> : null}
            </NapovedaOtaznik>
          )}
          {manual && (
            <a
              href={manual}
              target="_blank"
              rel="noreferrer"
              title={t("Otvoriť manuál v novom okne")}
              className="inline-flex shrink-0 items-center gap-1 self-start rounded-full border border-border px-1.5 py-1 text-[11px] sm:mt-1.5 sm:px-2 sm:py-0.5 font-medium text-muted-foreground transition hover:border-primary/40 hover:text-primary"
            >
              <BookOpen className="h-3 w-3" />
              <span className="sr-only sm:not-sr-only">{t("Manuál")}</span>
            </a>
          )}
        </div>
        {description && popisAkoText && (
          <p data-w-popis-stranky className="mt-1 text-sm text-muted-foreground">{t(description)}</p>
        )}
      </div>
      {action && (
        <div className="flex w-full flex-wrap gap-2 lg:ml-auto lg:w-auto lg:max-w-full lg:justify-end">{action}</div>
      )}
    </div>
  );
}

export function PageBody({ children }: { children: ReactNode }) {
  /*
    Obsah ide na celú šírku monitora — strop 1440 bodov Patrik 22. 11. zrušil
    na všetkých stránkach („nech je to pekne jednotné“). Užšie formuláre si
    šírku obmedzujú samy (PageHeader `sirka="formular"`).
    Medzery medzi sekciami rieši `space-y-6` — 24 bodov, ako všade inde.
  */
  return (
    <div data-obsah-stranky className="mx-auto w-full flex-1 space-y-6 px-4 pt-6 pb-24 sm:px-6 lg:px-6">
      {children}
    </div>
  );
}
