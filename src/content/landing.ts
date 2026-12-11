/**
 * Obsah novej úvodnej stránky (landing-modern).
 *
 * Texty sú 1:1 zo súčasného webu (`src/routes/index.tsx`) ako obyčajné
 * slovenské reťazce — prekladajú sa až v komponente cez `t("…")`, kľúčom
 * prekladu je presne tento text (cs/de v `src/lib/i18n/{cs,de}/web-uvod.ts`).
 * Zmena textu tu = stratený preklad.
 *
 * Polia označené „NOVÉ“ pochádzajú z návrhu `design/faktero-modern.html`;
 * ich preklady sú v `src/lib/i18n/{cs,de}/landing-modern-zaklad.ts`.
 *
 * Interné odkazy majú `to` (pre `<Link>` z TanStack Routeru), obyčajné
 * `<a href>` majú `href` — presne tak, ako ich používa súčasný web.
 * Polia sú `as const`, aby `to` ostalo literálom a `<Link to>` ho prijal.
 */
import {
  Archive,
  ArrowLeftRight,
  BadgeCheck,
  Banknote,
  BarChart3,
  BellRing,
  Blocks,
  Boxes,
  Building,
  Calculator,
  CheckCircle2,
  ClipboardList,
  Code2,
  CreditCard,
  Database,
  Download,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  Flag,
  HardHat,
  KeyRound,
  Landmark,
  ListChecks,
  Mail,
  MapPin,
  PackageCheck,
  Plug,
  QrCode,
  Quote,
  Receipt,
  Repeat,
  ScanLine,
  Send,
  ShieldCheck,
  ShoppingCart,
  Smartphone,
  Tag,
  Tags,
  TrendingUp,
  Truck,
  Upload,
  Wallet,
  Webhook,
  Wifi,
  type LucideIcon,
} from "lucide-react";
import {
  APP_STORE_FAKTERO,
  APP_STORE_KNIHA_JAZD,
  GOOGLE_PLAY_FAKTERO,
  GOOGLE_PLAY_KNIHA_JAZD,
} from "@/lib/faktero/obchody";

/* -------------------------------------------------------------------------- */
/* Typy                                                                       */
/* -------------------------------------------------------------------------- */

/** Ikona z lucide-react (komponent, kreslí sa ako `<ikona className=… />`). */
export type Ikona = LucideIcon;

/** Nadpis sekcie: nadtitulok (eyebrow), titulok a podtitulok. */
export interface NadpisSekcie {
  eyebrow: string;
  title: string;
  subtitle?: string;
}

/** Odkaz/tlačidlo. Buď `to` (router `<Link>`), alebo `href` (`<a>`). */
export interface Odkaz {
  label: string;
  to?: string;
  href?: string;
  /** Query parametre pre `<Link search>` (napr. `{ typ: "uctovnik" }`). */
  search?: Record<string, string>;
  /** Parametre cesty pre `<Link params>` (napr. `{ slug: "…" }`). */
  params?: Record<string, string>;
}

/** Karta s ikonou, názvom a textom (funkcie, účtovníci, mobil …). */
export interface PolozkaSIkonou {
  ikona: Ikona;
  nazov: string;
  text: string;
}

/**
 * Index kategórie funkcie v `KATEGORIE_FUNKCII`.
 * 0 = „Všetko“ je len filter, žiadna funkcia ho nemá.
 */
export type KategoriaFunkcie = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export interface Funkcia extends PolozkaSIkonou {
  kategoria: Exclude<KategoriaFunkcie, 0>;
}

export interface Krok {
  ikona: Ikona;
  /** Poradové číslo „01“… (netlačí sa cez t()). */
  n: string;
  nazov: string;
  text: string;
  /** NOVÉ — mono ukážka pod krokom z návrhu (prekladá sa cez t()). */
  ukazka: string;
}

export interface ProduktTab {
  key: "dashboard" | "list" | "detail" | "efaktura";
  title: string;
  desc: string;
}

export interface Integracia {
  ikona: Ikona;
  /** NOVÉ — dvojpísmenová značka z návrhu (FS, TB …), dekorácia, neprekladá sa. */
  skratka: string;
  nazov: string;
  text: string;
}

/** Bunka porovnania: true = áno, false = nie, text = poznámka (prekladá sa). */
export type BunkaPorovnania = boolean | string;

export interface RiadokPorovnania {
  label: string;
  faktero: BunkaPorovnania;
  ine: BunkaPorovnania;
  manual: BunkaPorovnania;
}

export interface Plan {
  name: string;
  price: string;
  /** Prázdne pri pláne bez mesačnej ceny (Enterprise). */
  period: string;
  tagline: string;
  features: readonly string[];
  cta: string;
  ctaTo: string;
  /** Zvýraznený plán (Premium) — gradient border + štítok. */
  featured: boolean;
}

export interface Otazka {
  q: string;
  a: string;
}

export interface StlpecPaty {
  title: string;
  links: readonly Odkaz[];
}

export interface MobilnaAppka {
  /** Ikona appky v /public. */
  obrazok: string;
  nazov: string;
  text: string;
  appStore: string;
  googlePlay: string;
  /** aria-label pre odkazy do obchodov. */
  ariaAppStore: string;
  ariaGooglePlay: string;
}

/* -------------------------------------------------------------------------- */
/* Hero                                                                       */
/* -------------------------------------------------------------------------- */

export const HERO = {
  /** NOVÉ — štítok pred textom odznaku (návrh). */
  badgeNove: "Nové",
  badge: "eFaktúra 2027 — zadarmo v každom pláne",
  /** Titulok je v dvoch častiach (dnes druhá zvýraznená). */
  titleA: "Fakturácia pripravená na",
  titleB: "rok 2027.",
  /** Podtitulok: text + zvýraznené „eFaktúru“ + bodka. */
  subtitleA:
    "Vystavujte faktúry, posielajte PDF, automatizujte procesy cez API a pripravte firmu na povinnú",
  subtitleB: "eFaktúru",
  ctaPrimary: { label: "Vyskúšať zdarma", to: "/registracia" },
  ctaSecondary: { label: "Pozrieť API", href: "#api" },
  jednaFaktura: {
    otazka: "Potrebujete len jednu faktúru?",
    label: "Vystavte ju zadarmo bez registrácie",
    to: "/faktura-zadarmo",
  },
  odrazky: ["30 dní zdarma", "Bezpečné platby cez GoPay", "Zrušenie kedykoľvek"],
} as const;

/* -------------------------------------------------------------------------- */
/* Partneri / trust                                                           */
/* -------------------------------------------------------------------------- */

/**
 * NOVÉ — nadpis nad pásom „trust“ z návrhu („PARTNERI“). Pozor: skutoční
 * partneri idú z loadera (`Route.useLoaderData().partneri` → `PartneriPas`).
 */
export const TRUST_NADPIS = "Partneri";

export const TRUST = [
  { label: "eFaktúra Ready", ikona: ShieldCheck },
  { label: "FinStat integrácia", ikona: Database },
  { label: "Prepojenie s Pohodou", ikona: Plug },
  { label: "API First", ikona: Code2 },
  { label: "Webhooky", ikona: Webhook },
] as const satisfies readonly { label: string; ikona: Ikona }[];

/* -------------------------------------------------------------------------- */
/* Ako to funguje                                                             */
/* -------------------------------------------------------------------------- */

export const KROKY_NADPIS = {
  eyebrow: "Ako to funguje",
  title: "Od registrácie po prvú platbu za pár minút",
  subtitle: "Tri kroky a faktúra je na ceste. Bez návodov, bez školení.",
} as const satisfies NadpisSekcie;

export const KROKY = [
  {
    ikona: Building,
    n: "01",
    nazov: "Vytvorte firmu",
    text: "Načítajte údaje z IČO. Faktero predvyplní názov, adresu a DPH.",
    ukazka: "IČO 12345678 → ✓",
  },
  {
    ikona: FileText,
    n: "02",
    nazov: "Vystavte faktúru",
    text: "Doplňte položky, vyberte odberateľa a odošlite PDF e-mailom.",
    ukazka: "FA2026-0042 · PDF → odoslaná",
  },
  {
    ikona: Wallet,
    n: "03",
    nazov: "Získajte zaplatené",
    text: "Klient zaplatí QR kódom z faktúry alebo prevodom. Úhrada sa spáruje automaticky.",
    ukazka: "+1 698,60 € · Uhradená",
  },
] as const satisfies readonly Krok[];

/* -------------------------------------------------------------------------- */
/* Produkt (taby obrazoviek)                                                  */
/* -------------------------------------------------------------------------- */

export const PRODUKT_NADPIS = {
  eyebrow: "Produkt",
  title: "Pozrite si Faktero v akcii",
  subtitle: "Skutočné obrazovky aplikácie od prehľadu cez faktúru po eFaktúru.",
} as const satisfies NadpisSekcie;

export const PRODUKT_TABY = [
  {
    key: "dashboard",
    title: "Prehľad firmy",
    desc: "Cashflow, neuhradené faktúry a stav eFaktúry na jednom mieste.",
  },
  {
    key: "list",
    title: "Zoznam faktúr",
    desc: "Rýchle filtre, stavy a hromadné akcie pre desiatky faktúr mesačne.",
  },
  {
    key: "detail",
    title: "Detail faktúry",
    desc: "PDF, QR platba, úhrady a história udalostí v jednom okne.",
  },
  {
    key: "efaktura",
    title: "Pripravenosť na eFaktúru",
    desc: "Pripravenosť na povinný XML formát 1.1.2027.",
  },
] as const satisfies readonly ProduktTab[];

export const PRODUKT_CTA = { label: "Vyskúšať zdarma", to: "/registracia" } as const;

/* -------------------------------------------------------------------------- */
/* Funkcie                                                                    */
/* -------------------------------------------------------------------------- */

export const FUNKCIE_NADPIS = {
  eyebrow: "Funkcie",
  title: "Všetko, čo potrebujete na fakturáciu",
  subtitle:
    "Od jednoduchej faktúry po REST API, opakované faktúry a pripravenosť na eFaktúru 2027.",
} as const satisfies NadpisSekcie;

/**
 * NOVÉ — kategórie filtra (návrh). Index = `Funkcia.kategoria`;
 * 0 „Všetko“ je len filter.
 */
export const KATEGORIE_FUNKCII = [
  "Všetko",
  "Fakturácia",
  "Platby a banka",
  "Doklady a náklady",
  "Firma a sklad",
  "Vozový park",
  "Integrácie a appka",
] as const;

/**
 * NOVÉ — počet modulov pri filtri (návrh: „44 modulov“). Použitie:
 * `t(FUNKCIE_POCET, { n: FUNKCIE.length })`.
 */
export const FUNKCIE_POCET = "{n} modulov";

/**
 * Všetkých 44 funkcií v poradí ako dnes. `kategoria` podľa poľa `F`
 * v návrhu (tam 0–5, tu +1, lebo 0 = „Všetko“).
 */
export const FUNKCIE = [
  {
    ikona: FileText,
    nazov: "Faktúry a PDF",
    text: "Profesionálne PDF s logom, QR platbou, IBAN a rozpisom DPH. Pripojte dodací list či zmluvu a odošlite jedným klikom.",
    kategoria: 1,
  },
  {
    ikona: Quote,
    nazov: "Cenové ponuky",
    text: "Vystavte ponuku za minútu a jedným klikom ju premeňte na ostrú faktúru.",
    kategoria: 1,
  },
  {
    ikona: Repeat,
    nazov: "Opakované faktúry",
    text: "Mesačné a ročné šablóny — generujú a odosielajú sa automaticky bez vašej účasti.",
    kategoria: 1,
  },
  {
    ikona: Code2,
    nazov: "API a webhooky",
    text: "REST API s test / live režimom, idempotencia cez external_id a real-time webhooky.",
    kategoria: 6,
  },
  {
    ikona: QrCode,
    nazov: "QR platba na faktúre",
    text: "Odberateľ naskenuje kód v mobilnej banke — suma aj variabilný symbol sú predvyplnené.",
    kategoria: 2,
  },
  {
    ikona: Landmark,
    nazov: "Bankové párovanie",
    text: "Automatické párovanie platieb s faktúrami. Priame pripojenie Tatra banky, Wise, Revolut Business a Wallesteru; účty v SLSP, VÚB či ČSOB natiahneme cez multibanking v Tatra banke.",
    kategoria: 2,
  },
  {
    ikona: Receipt,
    nazov: "Prijaté faktúry",
    text: "Evidujte výdavky a prijaté faktúry. Aging záväzkov, DPH na vstupe, export pre účtovníka.",
    kategoria: 3,
  },
  {
    ikona: BellRing,
    nazov: "Upomienky",
    text: "Automatické upomienky po splatnosti. 3 úrovne, vlastné texty, prehľad odoslaných upomienok.",
    kategoria: 2,
  },
  {
    ikona: BadgeCheck,
    nazov: "Schvaľovanie zákazníkom",
    text: "Zákazník schváli faktúru jedným kliknutím cez email. Bez registrácie, okamžite.",
    kategoria: 1,
  },
  {
    ikona: Send,
    nazov: "E-mailové šablóny",
    text: "Vlastné texty e-mailov podľa typu dokladu a jazyka — šablóna sa vyberie sama. Ak chcete, chodia odberateľom z faktury@vasafirma.sk cez váš poštový server.",
    kategoria: 1,
  },
  {
    ikona: Blocks,
    nazov: "Hromadné akcie",
    text: "Označte desiatky dokladov a naraz ich odošlite, exportujte či zaúčtujte — účtovná položka, stav, štítky aj úhrada jedným klikom.",
    kategoria: 1,
  },
  {
    ikona: ShoppingCart,
    nazov: "E-shop na WooCommerce",
    text: "Hotový doplnok pre WordPress: z každej objednávky vznikne faktúra sama, so sumami na cent a s PDF pre zákazníka.",
    kategoria: 6,
  },
  {
    ikona: Plug,
    nazov: "Prepojenie s Pohodou",
    text: "Pohoda si doklady stiahne sama každú noc a vráti čísla, ktoré im pridelila. Účtovníčka pritom nič neinštaluje.",
    kategoria: 6,
  },
  {
    ikona: Upload,
    nazov: "Prechod z iného systému",
    text: "Prejdite na Faktero bez straty histórie faktúr, odberateľov a číselných radov.",
    kategoria: 6,
  },
  {
    ikona: ShieldCheck,
    nazov: "eFaktúra 2027",
    text: "Odosielanie aj príjem eFaktúr cez Peppol naostro od októbra 2026 — bez poplatku za kus.",
    kategoria: 6,
  },
  {
    ikona: ScanLine,
    nazov: "Skener bločkov",
    text: "Naskenujte QR kód z bločku a doklad sa načíta z Finančnej správy aj s položkami.",
    kategoria: 3,
  },
  {
    ikona: Mail,
    nazov: "Doklady e-mailom",
    text: "Faktúru od dodávateľa prepošlete na svoju adresu a zaeviduje sa sama — aj s dodávateľom, sumami a DPH.",
    kategoria: 3,
  },
  {
    ikona: Smartphone,
    nazov: "Faktero v telefóne",
    text: "Faktúra, skenovanie dokladov aj kniha jázd priamo z mobilu. Skenovanie funguje aj bez signálu.",
    kategoria: 6,
  },
  {
    ikona: Tags,
    nazov: "Cenník, zľavy a akcie",
    text: "Dohodnuté ceny pre odberateľa, množstevné ceny a časovo obmedzené akcie — cena sa doplní sama.",
    kategoria: 1,
  },
  {
    ikona: HardHat,
    nazov: "Zákazky a ziskovosť",
    text: "Faktúry, materiál a jazdy na jednej zákazke. Uvidíte, koľko na nej naozaj ostalo.",
    kategoria: 4,
  },
  {
    ikona: ClipboardList,
    nazov: "Prijaté objednávky",
    text: "Od objednávky po faktúru aj po častiach — fakturuje sa vždy len to, čo ešte nebolo.",
    kategoria: 1,
  },
  {
    ikona: Wallet,
    nazov: "Pokladňa a eKasa",
    text: "Stav hotovosti z pokladničných dokladov aj z bločkov, ktoré ste zaplatili v hotovosti.",
    kategoria: 4,
  },
  {
    ikona: Calculator,
    nazov: "DPH a uzávierka",
    text: "Podklad pre priznanie s rozpisom po sadzbách a zámok na obdobie, ktoré už bolo podané.",
    kategoria: 4,
  },
  {
    ikona: Boxes,
    nazov: "Skladové hospodárstvo",
    text: "Príjemky, výdajky, viacero skladov a prepojenie skladových položiek priamo s faktúrami.",
    kategoria: 4,
  },
  {
    ikona: Truck,
    nazov: "Dodací list na naskladnenie",
    text: "Odfoťte dodací list od dodávateľa — položky aj nákupné ceny sa prečítajú a tovar sa naskladní.",
    kategoria: 3,
  },
  {
    ikona: MapPin,
    nazov: "Kniha jázd a vozový park",
    text: "Jazdy z Commander GPS aj z appky. K vozidlám technický preukaz, leasing, poistky a upozornenie na STK.",
    kategoria: 5,
  },
  {
    ikona: CreditCard,
    nazov: "Palivové karty",
    text: "Shell Card cez API: tankovania s tachometrom sa priradia k vozidlám a mesačná faktúra príde ako prijatá faktúra s rozpisom.",
    kategoria: 5,
  },
  {
    ikona: Upload,
    nazov: "Výpis karty Up Déjeuner",
    text: "Mesačný výpis v CSV, XLSX alebo PDF nahráte a nákupy sa rozdelia k vozidlám. Opakované nahratie nič nezdvojí.",
    kategoria: 5,
  },
  {
    ikona: MapPin,
    nazov: "GPS systémy v knihe jázd",
    text: "Jazdy z GPS Dozoru, Webdispečinku, Webfleetu, Traccaru, Geotabu, Samsary či Wialonu sa zapíšu do knihy jázd samy, bez duplicít.",
    kategoria: 5,
  },
  {
    ikona: Truck,
    nazov: "Trans.eu pre dopravcov",
    text: "Prepravná objednávka z Trans.eu sa jedným klikom zmení na objednávku a faktúru a PDF faktúry sa pošle späť do Trans.eu.",
    kategoria: 5,
  },
  {
    ikona: Banknote,
    nazov: "Leasingy a úvery",
    text: "Splátkový kalendár s rozpadom na istinu, úrok a DPH. Zmluvu načítate z PDF a splátky si Faktero páruje s platbami z banky.",
    kategoria: 2,
  },
  {
    ikona: BadgeCheck,
    nazov: "Samofakturácia",
    text: "Faktúru za dodávateľa vyhotovíte vy podľa § 72 ods. 4, on ju odsúhlasí jedným klikom z e-mailu. Potom ide rovno do DPH a na úhradu.",
    kategoria: 4,
  },
  {
    ikona: Wallet,
    nazov: "Vyúčtovanie výdavkov",
    text: "Bločky a faktúry, ktoré zaplatil zamestnanec zo zálohy, vlastnými peniazmi či firemnou kartou — súhrn, doplatok a PDF na podpis.",
    kategoria: 3,
  },
  {
    ikona: Flag,
    nazov: "Firmy v Nemecku",
    text: "Nemecká faktúra s vetami podľa UStG a GiroCode, ZUGFeRD v každom PDF, XRechnung, export do DATEV a prehľad UStVA.",
    kategoria: 4,
  },
  {
    ikona: Quote,
    nazov: "Zdrojový e-mail pri doklade",
    text: "„To je za september, zákazka Novák“ — text mailu, s ktorým doklad prišiel, ostane pri doklade aj po spracovaní.",
    kategoria: 3,
  },
  {
    ikona: ShieldCheck,
    nazov: "Stráž duplicít",
    text: "Tá istá faktúra od dodávateľa druhýkrát — mailom, nahratá či cez eFaktúru — sa nezaeviduje bez otázky a nezaplatí dvakrát.",
    kategoria: 3,
  },
  {
    ikona: FileCheck2,
    nazov: "Kontrola e-faktúry",
    text: "Nahrajte XML e-faktúry a hneď uvidíte chyby podľa EN 16931 a Peppol BIS 3.0 — s kódom pravidla a miestom v súbore. Zadarmo aj bez registrácie.",
    kategoria: 3,
  },
  {
    ikona: CheckCircle2,
    nazov: "Schvaľovanie dokladov",
    text: "Schvaľovacie cesty podľa dodávateľa a sumy, povolenia pre každého používateľa zvlášť. Do účtovníctva a na úhradu ide len schválené.",
    kategoria: 3,
  },
  {
    ikona: BarChart3,
    nazov: "Výnosy a náklady",
    text: "Graf po mesiacoch s bilanciou — uhradené aj očakávané, s DPH aj bez, za obdobie, ktoré si zvolíte.",
    kategoria: 4,
  },
  {
    ikona: CreditCard,
    nazov: "Úhrady po častiach",
    text: "Prijatú faktúru zaplatíte aj na splátky. Zvyšok je stále vidieť a spárovaná platba z banky sa započíta sama.",
    kategoria: 2,
  },
  {
    ikona: Tag,
    nazov: "Stavy, štítky a komentáre",
    text: "Vlastné stavy ako „Čaká na doklad od klienta“, štítky na triedenie a interné komentáre, ktoré do účtovníctva nikdy neodídu.",
    kategoria: 4,
  },
  {
    ikona: PackageCheck,
    nazov: "Faktúra aj dodací list",
    text: "Jedna faktúra môže byť zároveň dodacím listom — s nadpisom „Faktúra – dodací list“ a podpismi Odovzdal a Prevzal.",
    kategoria: 1,
  },
  {
    ikona: KeyRound,
    nazov: "Prihlásenie appky QR kódom",
    text: "Telefón prihlásite naskenovaním kódu z webu, bez písania hesla. Kód platí dve minúty a dá sa použiť len raz.",
    kategoria: 6,
  },
  {
    ikona: Archive,
    nazov: "Zálohy dokladov",
    text: "Celý archív firmy v jednom ZIP — tabuľky v CSV, PDF faktúr aj skeny dokladov. Pripraví sa na pozadí, posledných päť záloh ostáva.",
    kategoria: 3,
  },
] as const satisfies readonly Funkcia[];

/* -------------------------------------------------------------------------- */
/* API                                                                        */
/* -------------------------------------------------------------------------- */

export const API_SEKCIA = {
  eyebrow: "Pre vývojárov",
  /** Titulok: „REST API, ktoré“ + zvýraznené „vyzerá ako u veľkých“ + „.“ */
  titleA: "REST API, ktoré",
  titleB: "vyzerá ako u veľkých",
  text: "Vystavujte faktúry priamo z vášho e-shopu, CRM alebo ERP. Predvídateľné JSON odpovede, idempotencia, webhooky a oddelený test / live režim.",
  body: [
    { t: "API kľúče", d: "Bearer tokeny pre test a live." },
    { t: "Webhooky", d: "Real-time stav faktúry." },
    { t: "Idempotencia", d: "external_id zabráni duplicitám." },
    { t: "Test / live", d: "Vyvíjajte bez vplyvu na ostro." },
  ],
  /** Dnes obyčajné `<a href>`. */
  ctaPrimary: { label: "API dokumentácia", href: "/docs/api" },
  ctaSecondary: { label: "Playground", href: "/api-playground" },
  /** Hlavička karty s kódom (obe idú cez t()). */
  kodNazov: "POST /api/v1/invoices",
  kodStav: "201 Created · 142 ms",
} as const;

/** Ukážka požiadavky v karte s kódom (neprekladá sa). */
export const API_UKAZKA_KODU = `POST /api/v1/invoices
Authorization: Bearer fk_live_••••
Idempotency-Key: ord_8421
Content-Type: application/json

{
  "external_id": "ord_8421",
  "customer": { "ico": "12345678" },
  "items": [
    { "name": "Web design",  "quantity": 1, "unit_price": 1200, "vat_rate": 23 },
    { "name": "Hosting 12 m", "quantity": 1, "unit_price": 180,  "vat_rate": 23 }
  ],
  "due_in_days": 14,
  "send_email": true
}`;

/* -------------------------------------------------------------------------- */
/* eFaktúra                                                                   */
/* -------------------------------------------------------------------------- */

/** Štart povinnej eFaktúry — cieľ odpočítavania. */
export const EFAKTURA_DATUM = "2027-01-01T00:00:00+01:00";

export const EFAKTURA = {
  eyebrow: "Pripravené na 2027 ✓",
  /** Titulok: „eFaktúra“ + zvýraznené „zadarmo“ + „v každom pláne“. */
  titleA: "eFaktúra",
  titleB: "zadarmo",
  titleC: "v každom pláne",
  /** Odsek: textA + zvýraznené textB + textC (textC začína bodkou). */
  textA:
    "Faktúry vo formáte eFaktúry pripraví Faktero za vás a odošle ich cez Peppol. Žiadna extra registrácia, žiadne skryté poplatky —",
  textB: "eFaktúra je zahrnutá v cene",
  textC: ". Odosielanie cez Peppol beží naostro od októbra 2026.",
  odrazky: [
    "Odoslanie cez sieť Peppol bez extra krokov — s PDF faktúry a prílohami.",
    "Žiadne poplatky za odoslanú eFaktúru, v každom pláne.",
    "Strojovo čitateľný XML formát (UBL 2.1) namiesto PDF prílohy.",
    "Pripravené na povinnosť pre B2B a B2G od 1.1.2027.",
  ],
  /** Prvé a tretie sú dnes `<Link>`, druhé `<a href>`. */
  ctaPrimary: { label: "Pripraviť firmu", to: "/registracia" },
  ctaZistit: { label: "Zistiť viac", href: "/efakturacia" },
  ctaKontrola: { label: "Skontrolovať XML zadarmo", to: "/nastroje/kontrola-efaktury" },
  odpocet: {
    nadpis: "Štart eFaktúry",
    datum: "1. január 2027",
    stitok: "Povinné",
    /** Popisy políčok odpočtu (dni, hodiny, minúty, sekundy). */
    jednotky: ["Dní", "Hodín", "Minút", "Sekúnd"],
  },
  /** Štítky pod odpočtom — dnes sa NEprekladajú (technické názvy). */
  stitky: ["XML", "Peppol", "Digitálny poštár", "B2B", "B2G"],
} as const;

/* -------------------------------------------------------------------------- */
/* Integrácie                                                                 */
/* -------------------------------------------------------------------------- */

export const INTEGRACIE_NADPIS = {
  eyebrow: "Integrácie",
  title: "Navrhnuté pre slovenské firmy",
  subtitle: "Pracujeme s nástrojmi, ktoré už dnes používate.",
} as const satisfies NadpisSekcie;

export const INTEGRACIE = [
  {
    ikona: Database,
    skratka: "FS",
    nazov: "FinStat",
    text: "Automatické dohľadanie firmy podľa IČO.",
  },
  {
    ikona: Landmark,
    skratka: "TB",
    nazov: "Tatra banka",
    text: "Pohyby na účte a párovanie úhrad s faktúrami.",
  },
  {
    ikona: FileSpreadsheet,
    skratka: "PH",
    nazov: "Pohoda",
    text: "Doklady si Pohoda vezme sama a vráti čísla, ktoré im pridelila.",
  },
  {
    ikona: ShieldCheck,
    skratka: "eF",
    nazov: "eFaktúra 2027",
    text: "UBL 2.1 / Peppol pripravenosť.",
  },
  {
    ikona: ShoppingCart,
    skratka: "WC",
    nazov: "WooCommerce",
    text: "Doplnok pre e-shop: faktúra z každej objednávky vznikne sama.",
  },
  {
    ikona: Code2,
    skratka: "{}",
    nazov: "REST API",
    text: "Vystavujte faktúry z vlastného e-shopu či CRM.",
  },
] as const satisfies readonly Integracia[];

/* -------------------------------------------------------------------------- */
/* Pre účtovníkov                                                             */
/* -------------------------------------------------------------------------- */

export const UCTOVNICI = {
  eyebrow: "Pre účtovníkov",
  /** Titulok: „Mesačné podklady“ + zvýraznené „jedným klikom“ + „.“ */
  titleA: "Mesačné podklady",
  titleB: "jedným klikom",
  text: "Pohoda konektor aj XML, sedem formátov exportu vrátane DATEV, výkazy k DPH, automatické účtovanie a výpisy z platobných brán — pripravené pre desiatky klientov bez ručného prepisovania.",
  cta: {
    label: "Vyskúšať pre účtovnícku firmu",
    to: "/registracia",
    search: { typ: "uctovnik" },
  },
  /** Odkaz s ikonou Handshake. */
  partnerskyProgram: {
    label: "Partnerský program: 20 % z predplatného vašich klientov",
    to: "/uctovnici/$slug",
    params: { slug: "partnersky-program" },
  },
} as const;

/** 16 kariet pre účtovníkov v poradí ako dnes. */
export const UCTOVNICI_POLOZKY = [
  {
    ikona: FileSpreadsheet,
    nazov: "Pohoda: konektor alebo XML",
    text: "Buď si Pohoda doklady stiahne sama, alebo dostanete XML na import — aj s predkontáciami a členením DPH.",
  },
  {
    ikona: Receipt,
    nazov: "Mesačné podklady",
    text: "Jedným klikom pripravíte balík faktúr, ponúk a nákladov za zvolený mesiac.",
  },
  {
    ikona: Upload,
    nazov: "Import faktúr",
    text: "Faktúry, odberatelia aj prijaté doklady zo SuperFaktúry, iDokladu, Pohody, Money S3, Omegy, KROSu či Doklada.",
  },
  {
    ikona: TrendingUp,
    nazov: "Výkazy k DPH",
    text: "Daňové priznanie, kontrolný a súhrnný výkaz v XML na podanie, s rozpadom po sadzbách a obdobiach.",
  },
  {
    ikona: Download,
    nazov: "Zaúčtované aj mimo Pohody",
    text: "Vystavené, prijaté faktúry aj bločky s predkontáciou do Omegy, Money S3, ABRA Flexi, a súpiska pre MRP či Helios.",
  },
  {
    ikona: ArrowLeftRight,
    nazov: "Výpisy z platobných brán",
    text: "Export zo Stripe, PayPal, GoPay, Comgate či Barionu ako bankový výpis — platby, poplatky a výbery zvlášť.",
  },
  {
    ikona: ListChecks,
    nazov: "Automatické účtovanie",
    text: "Bloček, prijatá aj vystavená faktúra či pohyb v banke dostane predkontáciu, členenie DPH a KV sám, hneď ako vznikne.",
  },
  {
    ikona: Send,
    nazov: "Hromadný príkaz na úhradu",
    text: "Vyberte prijaté faktúry a stiahnite SEPA XML pre internetbanking — zaplatíte ich naraz, so symbolmi.",
  },
  {
    ikona: Wallet,
    nazov: "Vyúčtovanie výdavkov zamestnancov",
    text: "Výdavky zo zálohy či vlastných peňazí s výsledkom na podpis; bločky idú do Pohody ako interný doklad, nie z pokladne.",
  },
  {
    ikona: Code2,
    nazov: "API pre prijaté doklady",
    text: "Prijaté faktúry a bločky so zaúčtovaním, zmeny od posledného stiahnutia a nahratie dokladov — pre váš vlastný program.",
  },
  {
    ikona: Download,
    nazov: "Export do DATEV",
    text: "Pre klientov z Nemecka: Buchungsstapel so SKR03 alebo SKR04, Beraternummer a Mandantennummer a účty, ktoré sa dajú prepísať.",
  },
  {
    ikona: Calculator,
    nazov: "UStVA pre nemecké firmy",
    text: "Kennzahlen za mesiac či štvrťrok zostavené z dokladov — v CSV a PDF na prepis do ELSTER.",
  },
  {
    ikona: FileSpreadsheet,
    nazov: "Konvertor z Excelu do Pohody",
    text: "Vydané a prijaté faktúry či bločky vyplníte v šablóne v Exceli a stiahnete dávku XML pre Pohodu aj s predkontáciami.",
  },
  {
    ikona: Building,
    nazov: "Jedna adresa pre všetkých klientov",
    text: "Doklady z jedného mailu či nahratia sa rozdelia medzi firmy podľa odberateľa. Čo nesedí jednoznačne, počká na vás.",
  },
  {
    ikona: Landmark,
    nazov: "Banka bez zbytočného párovania",
    text: "Poplatky, mzdy či odvody označíte ako pohyb bez dokladu — raz, alebo pravidlom navždy. Transakčnú daň Faktero spozná samo.",
  },
  {
    ikona: Plug,
    nazov: "Export podľa vašej Pohody",
    text: "Dátum zápisu a odpočtu DPH, text dokladu, partner do adresára či zaokrúhlenie zvlášť kladné a záporné — nastavíte raz pre firmu.",
  },
] as const satisfies readonly PolozkaSIkonou[];

/* -------------------------------------------------------------------------- */
/* Mobil                                                                      */
/* -------------------------------------------------------------------------- */

export const MOBIL = {
  eyebrow: "iPhone aj Android",
  /** Titulok v dvoch riadkoch: titleA, zalomenie, zvýraznené titleB. */
  titleA: "Faktero v mobile",
  titleB: "fakturujte kdekoľvek",
  text: "Appka pre iPhone aj Android so skenovaním dokladov a GPS knihou jázd — v App Store aj v Google Play. Jazdu aj odfotený doklad zapíše aj bez signálu a odošle ich, len čo ste online.",
  /** alt odznakov obchodov (obrázky: APP_STORE_ODZNAK, GOOGLE_PLAY_ODZNAK z obchody.ts). */
  altAppStore: "Download on the App Store",
  altGooglePlay: "Get it on Google Play",
} as const;

export const MOBIL_FUNKCIE = [
  {
    ikona: ScanLine,
    nazov: "Skenovanie dokladov s AI OCR",
    text: "Odfotíte doklad — AI vyplní sumu, DPH, dodávateľa aj dátum.",
  },
  {
    ikona: MapPin,
    nazov: "GPS tracking jázd",
    text: "Automatický záznam trás pre knihu jázd priamo z mobilu.",
  },
  {
    ikona: BellRing,
    nazov: "Push notifikácie",
    text: "Okamžite viete, keď vám prišla platba alebo je faktúra po splatnosti.",
  },
  {
    ikona: Wifi,
    nazov: "Offline režim",
    text: "Fakturujte aj bez signálu — po pripojení sa všetko synchronizuje.",
  },
] as const satisfies readonly PolozkaSIkonou[];

/** Karta appky Faktero (ikona, popis, odznaky obchodov). */
export const MOBIL_APPKA_FAKTERO = {
  obrazok: "/faktero-icon-168.png",
  nazov: "Faktero",
  text: "Faktúry, skenovanie bločkov a dokladov aj bez signálu, banka a automatická kniha jázd.",
  appStore: APP_STORE_FAKTERO,
  googlePlay: GOOGLE_PLAY_FAKTERO,
  ariaAppStore: "Stiahnuť Faktero v App Store",
  ariaGooglePlay: "Stiahnuť Faktero v Google Play",
} as const satisfies MobilnaAppka;

/**
 * Karta samostatnej appky Kniha jázd. Popis je dnes v troch častiach:
 * `textA` + <strong>`textB`</strong> + `textC` (každá cez t()).
 */
export const MOBIL_APPKA_KNIHA_JAZD = {
  obrazok: "/kniha-jazd-icon-168.png",
  nazov: "Potrebujete len knihu jázd?",
  textA: "Samostatná appka",
  textB: "Kniha jázd",
  textC: "pre vodičov — jazdy rozpozná a zapíše sama, aj s telefónom vo vrecku.",
  appStore: APP_STORE_KNIHA_JAZD,
  googlePlay: GOOGLE_PLAY_KNIHA_JAZD,
  ariaAppStore: "Stiahnuť Knihu jázd v App Store",
  ariaGooglePlay: "Stiahnuť Knihu jázd v Google Play",
} as const;

/** Obsah telefónu (mock). Ikony podľa dnešnej verzie. */
export const MOBIL_TELEFON = {
  dnes: "Dnes",
  platby: "3 nové platby · +2 340 €",
  karty: [
    { ikona: ScanLine, nazov: "Doklad naskenovaný", text: "Shell · 62,40 € · DPH 23 %" },
    { ikona: MapPin, nazov: "Kniha jázd", text: "BA → TT · 68 km · automaticky" },
    { ikona: BellRing, nazov: "FA2026-0042 uhradená", text: "Acme s.r.o. · 1 698,60 €" },
  ],
} as const;

/* -------------------------------------------------------------------------- */
/* Porovnanie                                                                 */
/* -------------------------------------------------------------------------- */

export const POROVNANIE_NADPIS = {
  eyebrow: "Porovnanie",
  title: "Prečo si firmy vyberajú Faktero",
  subtitle: "Neutrálne porovnanie funkcií, ktoré sú dnes dôležité pre moderné slovenské firmy.",
} as const satisfies NadpisSekcie;

/** Hlavičky stĺpcov v poradí: funkcia, Faktero, iné systémy, manuálna. */
export const POROVNANIE_STLPCE = [
  "Funkcia",
  "Faktero",
  "INÉ FAKTURAČNÉ SYSTÉMY",
  "Manuálna fakturácia",
] as const;

// Overené proti SuperFaktúre 19. 10. 2026 — tvrdiť, že konkurencia nemá
// sklad, knihu jázd či bankové párovanie, by nebola pravda.
export const POROVNANIE = [
  { label: "REST API", faktero: true, ine: "Obmedzene", manual: false },
  { label: "Webhooky", faktero: true, ine: "Obmedzene", manual: false },
  {
    label: "eFaktúra bez poplatku za odoslanú faktúru",
    faktero: true,
    ine: "Často za poplatok",
    manual: false,
  },
  {
    label: "Výkazy k DPH (priznanie, kontrolný a súhrnný výkaz)",
    faktero: true,
    ine: "Obmedzene",
    manual: false,
  },
  {
    label: "Zaúčtovanie a export do Pohody s predkontáciou",
    faktero: true,
    ine: "Obmedzene",
    manual: false,
  },
  { label: "Opakované faktúry", faktero: true, ine: true, manual: false },
  { label: "QR platba na faktúre", faktero: true, ine: true, manual: false },
  { label: "Bankové párovanie", faktero: true, ine: true, manual: false },
  { label: "Prijaté faktúry", faktero: true, ine: true, manual: false },
  { label: "Mobilná aplikácia", faktero: "iPhone, Android", ine: "Rôzne", manual: false },
  { label: "Upomienky po splatnosti", faktero: true, ine: true, manual: false },
  { label: "Schvaľovanie faktúr zákazníkom", faktero: true, ine: false, manual: false },
  { label: "Skladové hospodárstvo", faktero: true, ine: true, manual: false },
  {
    label: "Kniha jázd s GPS a automatickým rozpoznaním jazdy",
    faktero: true,
    ine: "Bez GPS",
    manual: false,
  },
  { label: "Zákazky, leasingy a úvery", faktero: true, ine: false, manual: false },
] as const satisfies readonly RiadokPorovnania[];

/**
 * Poznámka pod tabuľkou. Dnes:
 * `t(POROVNANIE_POZNAMKA, { datum: new Date().toLocaleDateString(lokalJazyka(jazyk), { month: "long", year: "numeric" }) })`.
 * Pozor na hydratáciu — dátum radšej doplniť až v useEffect.
 */
export const POROVNANIE_POZNAMKA = "Údaje k {datum}. Funkcie konkurencie sa môžu meniť.";

/* -------------------------------------------------------------------------- */
/* Cenník                                                                     */
/* -------------------------------------------------------------------------- */

export const CENNIK_NADPIS = {
  eyebrow: "Cenník",
  title: "Jednoduchý cenník. 30 dní zdarma.",
  subtitle: "Začnite zdarma, prejdite na platený plán až keď vám Faktero ušetrí čas.",
} as const satisfies NadpisSekcie;

/** Štítok zvýrazneného plánu. */
export const CENNIK_STITOK = "Najobľúbenejší";

export const CENNIK_POZNAMKA =
  "Všetky plány zahŕňajú 30-dňovú skúšobnú dobu zdarma. Bez platobnej karty.";

/**
 * Plány. Názov, cena aj rozsah musia sedieť s tabuľkou subscription_plans.
 * Klik: `track("pricing_click", { plan: p.name, featured: p.featured })`.
 */
export const PLANY = [
  {
    name: "Starter",
    price: "9 €",
    period: "/ mesiac",
    tagline: "Pre živnostníkov, ktorí vystavia pár faktúr mesačne.",
    features: [
      "1 firma",
      "Neobmedzene faktúr a ponúk",
      "PDF s QR platbou",
      "Pohoda export",
      "E-mail podpora",
    ],
    cta: "Vyskúšať zdarma",
    ctaTo: "/registracia",
    featured: false,
  },
  {
    name: "Premium",
    price: "19 €",
    period: "/ mesiac",
    tagline: "Pre s.r.o. a tímy bez stropov. API, webhooky a importy.",
    features: [
      "Neobmedzene firiem a používateľov",
      "Opakované faktúry",
      "REST API + webhooky",
      "Prechod z iného systému",
      "Záznam zmien a prioritná podpora",
    ],
    cta: "Vyskúšať zdarma",
    ctaTo: "/registracia",
    featured: true,
  },
  {
    name: "Enterprise",
    price: "Na mieru",
    period: "",
    tagline: "Pre firmy s vlastnou integráciou a vyšším objemom.",
    features: [
      "Neobmedzene firiem",
      "SLA a dedikovaná podpora",
      // SSO (SAML) Faktero nemá; prihlasovanie chráni dvojfaktorové overenie.
      "Vlastné role, dvojfaktor a audit log",
      "Konzultácie pri integrácii",
      "Vlastné podmienky",
    ],
    cta: "Kontaktovať",
    ctaTo: "/kontakt",
    featured: false,
  },
] as const satisfies readonly Plan[];

/* -------------------------------------------------------------------------- */
/* Citát zakladateľa                                                          */
/* -------------------------------------------------------------------------- */

export const ZAKLADATEL = {
  eyebrow: "Prečo vzniklo Faktero",
  /** Citát: quoteA + zvýraznené quoteB + quoteC (quoteC začína čiarkou). */
  quoteA: "Existujúce nástroje na fakturáciu sú",
  quoteB: "zastarané",
  quoteC: ", zbytočne zložité a nepripravené na to, čo príde.",
  text: "Faktero som postavil pre seba — pre podnikateľov, ktorí chcú fakturovať rýchlo, automatizovať cez API a byť pripravení na povinnú eFaktúru 2027 skôr, ako začne tlačiť termín. Žiadne pop-upy, žiadne staré rozhrania, žiadne prekvapenia na faktúre na konci mesiaca.",
  podpis: "— zakladateľ Faktero",
} as const;

/* -------------------------------------------------------------------------- */
/* FAQ                                                                        */
/* -------------------------------------------------------------------------- */

export const FAQ_NADPIS = {
  eyebrow: "Časté otázky",
  title: "Odpovede na to, čo sa najčastejšie pýtate",
  subtitle: "Niečo nenašli ste? Napíšte nám na podpora@faktero.sk.",
} as const satisfies NadpisSekcie;

/** Otvorenie: `track("faq_open", { question: f.q })`. */
export const FAQ = [
  {
    q: "Ako funguje skúšobná verzia?",
    a: "Po registrácii dostávate 30 dní zdarma s prístupom ku všetkým funkciám zvoleného plánu. Po skončení skúšky si vyberiete plán alebo môžete účet nechať bez aktivácie.",
  },
  {
    q: "Potrebujem platobnú kartu?",
    a: "Nie. Skúšobná verzia neviaže žiadnu platobnú kartu. Platobné údaje zadávate až pri aktivácii plateného plánu cez GoPay.",
  },
  {
    q: "Môžem prejsť zo SuperFaktúry?",
    a: "Áno. Faktúry, odberateľov aj prijaté doklady prenesiete zo SuperFaktúry, iDokladu, Pohody, Money S3, Omegy, KROSu aj Doklada — bez straty histórie.",
  },
  {
    q: "Máte API?",
    // Plán „Business“ neexistuje — API je v pláne Premium (subscription_plans).
    a: "Áno. REST API s test / live režimom, Bearer autentifikáciou, idempotenciou cez external_id a real-time webhookmi. Dostupné v pláne Premium a Enterprise.",
  },
  {
    q: "Podporujete eFaktúru?",
    a: "Áno, naostro od 13. 10. 2026. Faktero je digitálny poštár — eFaktúry (UBL 2.1) odosiela aj prijíma cez sieť Peppol. Zapnete si ju na Portáli finančnej správy výberom Faktera, registráciu urobíme za vás.",
  },
  {
    q: "Koľko stojí odoslanie eFaktúry?",
    a: "Nič extra — eFaktúra cez Peppol je zahrnutá v cene každého plánu Faktero. Žiadne skryté poplatky za odoslanú faktúru.",
  },
  {
    q: "Je možné exportovať do Pohody?",
    a: "Áno. XML export priamo do Pohody dostávate v každom pláne — účtovník dostane podklady jedným klikom.",
  },
] as const satisfies readonly Otazka[];

/** Tlačidlá pod FAQ (Kontaktovať má dnes ikonu Send). */
export const FAQ_CTA = {
  primary: { label: "Vyskúšať zdarma", to: "/registracia" },
  secondary: { label: "Kontaktovať", href: "mailto:podpora@faktero.sk" },
} as const;

/* -------------------------------------------------------------------------- */
/* Záverečné CTA                                                              */
/* -------------------------------------------------------------------------- */

export const ZAVER_CTA = {
  /** Titulok: titleA + zvýraznené titleB + „.“ */
  titleA: "Prestaňte strácať čas",
  titleB: "fakturáciou",
  text: "Začnite za pár minút. 30 dní zdarma, bez platobnej karty.",
  primary: { label: "Vyskúšať zdarma", to: "/registracia" },
  secondary: { label: "Kontaktovať nás", href: "mailto:podpora@faktero.sk" },
  odrazky: ["30 dní zdarma", "Bez platobnej karty", "Slovenská podpora", "GDPR"],
} as const;

/** Plávajúce tlačidlo po odrolovaní (> 800 px). */
export const PLAVAJUCE_CTA = { label: "Vyskúšať zdarma", to: "/registracia" } as const;

/* -------------------------------------------------------------------------- */
/* Pätička                                                                    */
/* -------------------------------------------------------------------------- */

export const PATA = {
  nazov: "Faktero",
  popis: "Moderná fakturácia s API pre slovenské a české firmy. Pripravené na eFaktúru 2027.",
  copyright:
    "© 2026 Tobify s. r. o. — Športová 707/43, 919 26 Zavar · IČO: 56607016 · DIČ: 2122358579 · IČ DPH: SK2122358579 · info@faktero.sk · +421 902 101 967",
  /**
   * Za týmito odkazmi dnes nasleduje Telegram (`odkazNaTelegram()`,
   * text „Telegram @{TELEGRAM_PODPORA_BOT}“, `data-telegram-pata=""`)
   * a `<WhatsAppVerejnyOdkaz>` — tie ostávajú v komponente.
   */
  pravne: [
    { label: "Obchodné podmienky", href: "/pravne/obchodne-podmienky" },
    { label: "GDPR", href: "/pravne/gdpr" },
    { label: "Spracúvanie údajov (čl. 28)", href: "/pravne/spracovanie-udajov" },
    { label: "Tesla Fleet API", href: "/pravne/tesla-podmienky" },
    { label: "Kontakt", href: "/kontakt" },
  ],
  platby: {
    ariaLabel: "Podporované spôsoby platby",
    label: "Platby zabezpečuje:",
    loga: [
      { src: "/platby/gopay.svg", alt: "GoPay", width: 64, height: 20, className: "h-5 w-auto" },
      { src: "/platby/visa.svg", alt: "Visa", width: 40, height: 16, className: "h-4 w-auto" },
      {
        src: "/platby/mastercard.svg",
        alt: "Mastercard",
        width: 28,
        height: 20,
        className: "h-5 w-auto",
      },
    ],
  },
} as const;

/** Stĺpce pätičky — dnes všetky ako obyčajné `<a href>`. */
export const PATA_STLPCE = [
  {
    title: "Produkt",
    links: [
      { label: "Funkcie", href: "/funkcie" },
      { label: "Cenník", href: "/cennik" },
      { label: "eFaktúra 2027", href: "/efakturacia" },
      { label: "Kontrola e-faktúry", href: "/nastroje/kontrola-efaktury" },
      { label: "Blog", href: "/blog" },
    ],
  },
  {
    title: "Pre vývojárov",
    links: [
      { label: "REST API", href: "/vyvojari/rest" },
      { label: "Webhooky", href: "/vyvojari/webhooky" },
      { label: "Skúšobné prostredie", href: "/vyvojari/playground" },
    ],
  },
  {
    title: "Účtovníci",
    links: [
      { label: "Prepojenie s Pohodou", href: "/uctovnici/pohoda-konektor" },
      { label: "Pohoda export", href: "/uctovnici/pohoda-export" },
      { label: "Mesačné podklady", href: "/uctovnici/mesacne-podklady" },
      { label: "Integrácie", href: "/uctovnici/integracie" },
      { label: "Partnerský program", href: "/uctovnici/partnersky-program" },
    ],
  },
  {
    title: "Firma",
    links: [
      { label: "Začíname s Fakterom", href: "/zaciname" },
      { label: "Návody a pomoc", href: "/pomoc" },
      { label: "Prihlásenie", href: "/prihlasenie" },
      { label: "Registrácia", href: "/registracia" },
      { label: "Kontakt", href: "/kontakt" },
      { label: "Bezpečnosť", href: "/bezpecnost" },
    ],
  },
] as const satisfies readonly StlpecPaty[];
