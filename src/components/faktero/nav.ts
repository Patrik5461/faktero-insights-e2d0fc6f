import type { LucideIcon } from "lucide-react";
import {
  ArrowRightLeft,
  Car,
  FileSpreadsheet,
  FileText,
  HardHat,
  IdCard,
  Landmark,
  LayoutDashboard,
  ListChecks,
  Menu,
  Receipt,
  Route,
  Send,
  Users,
  Warehouse,
} from "lucide-react";
import { vidiOdkaz } from "@/lib/faktero/opravnenia";
import type { ActiveProduct } from "@/lib/faktero/active-product";
import type { KrajinaDane } from "@/lib/faktero/vat-rates";
import { nedostupneAgendy } from "@/lib/faktero/agendy-krajiny";
import type { DruhNezauctovanych, PoctyNezauctovanych } from "@/lib/faktero/nezauctovane-menu";
import { filterOdznaku } from "@/lib/faktero/nezauctovane-menu";
import { CESTA_PRIJATYCH_EFAKTUR } from "@/lib/faktero/efaktura/upozornenie-prijatej";

/**
 * Obsah bočnej lišty.
 *
 * Nie je to súčasť `AppShell.tsx` preto, aby sa dal otestovať bez celého
 * rozhrania: v menu sa už dvakrát objavila položka, ktorá ticho nefungovala —
 * raz s parametrom napísaným do `to`, raz so skupinou, ktorej chýbal kľúč
 * v `INVOICING_KEYS`. Oboje odhalí test nad týmito dátami.
 */

export /** `companyAdminOnly`: skryté pre bežných členov firmy — server tie dáta majiteľovi, adminovi a účtovníkovi
 *  vydá a členovi nie, takže položka by im aj tak skončila chybou. */
type NavChild = {
  to: string;
  /**
   * Položka svieti aj vtedy, keď adresa nemá jej parametre (`/faktury` bez
   * `type` = Vydané faktúry) — inak by zoznam po strate parametra „preskočil“
   * do inej skupiny.
   */
  predvolena?: boolean;
  /** Parametre adresy. Musia ísť zvlášť — router ich z reťazca v `to` neprečíta. */
  search?: Record<string, string>;
  label: string;
  companyAdminOnly?: boolean;
  /**
   * Podsekcia, do ktorej položka patrí (Účtovníctvo → „Uzávierky a DPH“).
   * Položky jednej podsekcie idú v `children` za sebou; nadpis sa kreslí pri
   * zmene hodnoty. Podsekcia s jedinou položkou rovnakého mena nadpis nemá.
   */
  skupina?: string;
  /**
   * Oddiel v hornom páse kompaktného režimu (bez nadpisu): medzi oddielmi je
   * zvislý oddeľovač. Poradie aj oddiely Fakturácie sú v `ODDIELY_FAKTURACIE`.
   */
  oddiel?: number;
  /** Smer dokladu — ikona v páse: vydané ↗ (zelená), prijaté ↙ (modrá). */
  smer?: "vydane" | "prijate";
  /**
   * Záložka ukazuje odznak s počtom nezaúčtovaných dokladov (nezauctovane-menu.ts)
   * — klik na číslo otvorí zoznam s filtrom Nezaúčtované, klik na názov celý zoznam
   * bez filtra (Patrik 31. 12. 2026). Zálohové nie — neúčtujú sa.
   */
  nezauctovane?: DruhNezauctovanych;
};
export type NavGroup = {
  key: string;
  label: string;
  icon: LucideIcon;
  match: string[]; // route prefixes
  children: NavChild[];
  exact?: boolean;
};

/**
 * Poradie a oddiely podstránok Fakturácie (Patrik 22. 11.) — jeden zdroj pre
 * horný pás kompaktného režimu aj bočné menu. Oddiel = skupina medzi
 * zvislými oddeľovačmi v páse; `smer` dáva ikonu vydané/prijaté.
 */
const ODDIELY_FAKTURACIE: NavChild[][] = [
  [
    {
      to: "/faktury",
      search: { type: "vydane" },
      label: "Vydané faktúry",
      predvolena: true,
      smer: "vydane",
      nezauctovane: "vydane",
    },
    { to: "/prijate-faktury", label: "Prijaté faktúry", smer: "prijate", nezauctovane: "prijate" },
  ],
  [
    { to: "/zalohove", label: "Vydané zálohové faktúry", smer: "vydane" },
    { to: "/prijate-zalohove", label: "Prijaté zálohové faktúry", smer: "prijate" },
  ],
  [
    {
      to: "/faktury",
      search: { type: "danove" },
      label: "Vydané daňové doklady",
      smer: "vydane",
      nezauctovane: "vydane_danove",
    },
    // Daňové doklady k prijatej platbe od dodávateľov (purchase_invoices.type = advance_payment).
    {
      to: "/prijate-faktury",
      search: { type: "danove" },
      label: "Prijaté daňové doklady",
      smer: "prijate",
      nezauctovane: "prijate_danove",
    },
  ],
  [
    { to: "/faktury", search: { type: "credit" }, label: "Dobropisy", smer: "vydane", nezauctovane: "dobropisy" },
    /* Zaúčtovaný (spracovaný) bloček z Nespracovaných — tá istá agenda ako
       Doklady → Bločky, len rovno na záložke Spracované. */
    /* Vo firme s účtovníkom odznak nezaúčtovaných účtovníkom (druh `blocky`),
       inak nespracované bločky ako doteraz (poctyPolozky). */
    {
      to: "/doklady",
      search: { stav: "spracovane" },
      label: "Prijaté bločky",
      smer: "prijate",
      nezauctovane: "blocky",
    },
  ],
  [
    { to: "/ponuky", label: "Cenové ponuky" },
    { to: "/objednavky", label: "Objednávky" },
    { to: "/opakovane", label: "Opakované faktúry" },
    { to: "/faktury", search: { status: "draft" }, label: "Koncepty" },
  ],
  [
    // Komu a kedy odišli upomienky — automatické aj ručné, aj neúspešné.
    { to: "/faktury/upomienky", label: "Odoslané upomienky" },
    { to: "/faktury/skener", label: "Skener dokladov" },
  ],
];

export const NAV: NavGroup[] = [
  { key: "prehlad", label: "Prehľad", icon: LayoutDashboard, match: ["/dashboard"], children: [] },
  /* Čo čaká práve na mňa: schválenie, označenie v komentári, nespracované
     doklady. Hneď pod Prehľadom, s počtom — inak by sa o úlohe človek
     dozvedel len zo zvončeka. */
  {
    key: "moje-ulohy",
    label: "Moje úlohy",
    icon: ListChecks,
    match: ["/moje-ulohy"],
    children: [],
  },
  {
    key: "fakturacia",
    label: "Fakturácia",
    icon: FileText,
    match: [
      "/faktury",
      "/ponuky",
      "/opakovane",
      "/prijate-faktury",
      "/prijate-zalohove",
      "/zalohove",
      "/faktury/skener",
      "/objednavky",
    ],
    children: [
      /*
        Novú faktúru, rýchlu faktúru aj novú objednávku otvára tlačidlo na
        príslušnom zozname a rýchle „Vytvoriť“ v hlavičke. V menu ostávajú len
        agendy, nie akcie — inak tá istá vec visí na troch miestach.
      */
      ...ODDIELY_FAKTURACIE.flatMap((oddiel, i) => oddiel.map((c) => ({ ...c, oddiel: i }))),
    ],
  },
  {
    key: "efaktura",
    label: "eFaktúra",
    /*
      Vlastná skupina: eFaktúra je samostatná agenda so svojím prehľadom,
      odoslanými, prijatými aj doručenkami — pod Dokladmi sa strácala medzi
      bločkami. Celá je len pre slovenské firmy (LEN_SK), takže českej firme
      sa vyprázdni a zo lišty vypadne.
    */
    icon: Send,
    match: ["/efaktura"],
    children: [
      { to: "/efaktura", label: "Prehľad eFaktúry" },
      { to: "/efaktura/odoslane", label: "Odoslané eFaktúry" },
      { to: "/efaktura/prijate", label: "Prijaté eFaktúry" },
      { to: "/efaktura/dorucenia", label: "Doručenia eFaktúr" },
      { to: "/efaktura/kontrola", label: "Kontrola e-faktúry" },
    ],
  },
  {
    key: "doklady",
    label: "Doklady",
    /*
      Ikona sa v jednom pohľade nesmie opakovať — inak sa lišta číta len podľa
      textu a v zúženom stave, kde ostanú samotné ikony, sa dve skupiny nedajú
      rozoznať vôbec. Doklady majú bloček, rovnako ako v mobilnej appke.
    */
    icon: Receipt,
    match: ["/doklady", "/ostatne-doklady", "/schvalovanie", "/nespracovane", "/kos"],
    /*
      Sekcie ako v Doklado: všetko nahraté a z e-mailu čaká najprv
      v Nespracovaných a po spracovaní sa presunie do Bločkov, Prijatých
      faktúr (Fakturácia) alebo Ostatných (iných) dokladov.
    */
    children: [
      { to: "/nespracovane", label: "Nespracované doklady" },
      { to: "/doklady", label: "Bločky" },
      /* Prijaté a vystavené faktúry sú len vo Fakturácii — tu boli zdvojené
         a klik na ne prehodil lištu do Dokladov (Patrik 21. 11.). */
      { to: "/ostatne-doklady", label: "Iné doklady" },
      { to: "/doklady/vyuctovania", label: "Vyúčtovanie výdavkov" },
      { to: "/kos", label: "Kôš" },
      { to: "/schvalovanie", label: "Na schválenie" },
      { to: "/doklady/mailom", label: "Doklady e-mailom" },
      { to: "/doklady/novy", label: "Nový doklad (foto/QR/upload)" },
    ],
  },
  {
    key: "kontakty",
    label: "Kontakty",
    icon: Users,
    match: ["/odberatelia", "/dodavatelia"],
    children: [
      // Nový odberateľ / dodávateľ sa zakladá tlačidlom v príslušnom zozname (Patrik 22. 11.).
      { to: "/odberatelia", label: "Odberatelia" },
      { to: "/dodavatelia", label: "Dodávatelia" },
    ],
  },
  {
    key: "zakazky",
    label: "Zákazky",
    icon: HardHat,
    match: ["/zakazky"],
    children: [
      { to: "/zakazky", label: "Prehľad zákaziek" },
      { to: "/zakazky/nova", label: "Nová zákazka" },
    ],
  },
  {
    /* Banka nad Zamestnancami a Skladom (Tony 17. 12. 2026). */
    key: "banka",
    label: "Banka",
    icon: Landmark,
    match: ["/bankove-ucty", "/financovanie"],
    children: [
      { to: "/bankove-ucty", label: "Bankové účty" },
      { to: "/bankove-ucty/transakcie", label: "Bankové transakcie" },
      { to: "/bankove-ucty/vypisy", label: "Bankové výpisy" },
      { to: "/financovanie", search: { druh: "banka" }, label: "Úvery a kontokorenty" },
      { to: "/financovanie/nova", search: { druh: "uver" }, label: "Nový úver alebo kontokorent" },
      { to: "/bankove-ucty/pripojit", label: "Pripojiť banku" },
    ],
  },
  {
    /* Personalistika bez miezd. Samostatná položka, ktorú firma vidí, len keď
       má modul zapnutý — pozri `filterNav`. */
    key: "zamestnanci",
    label: "Zamestnanci",
    icon: IdCard,
    match: ["/zamestnanci", "/socialna-poistovna"],
    children: [
      { to: "/zamestnanci", label: "Prehľad zamestnancov" },
      { to: "/zamestnanci/novy", label: "Nový zamestnanec" },
      { to: "/zamestnanci/sablony", label: "Šablóny dokumentov" },
      { to: "/zamestnanci/export", label: "Export dochádzky" },
      // B2B API Sociálnej poisťovne — saldokonto, registrácie, výkazy, ePN, odosielanie (len SK, LEN_SK).
      { to: "/socialna-poistovna", label: "Sociálna poisťovňa" },
    ],
  },
  {
    /* Vozidlá firmy s technickým preukazom, vlastníctvom a termínmi. Tie isté
       vozidlá ako v Knihe jázd, jazdy sa tu však neukazujú. */
    key: "vozovy-park",
    label: "Vozový park",
    icon: Car,
    match: ["/vozovy-park", "/financovanie"],
    children: [
      { to: "/vozovy-park", label: "Prehľad vozidiel" },
      { to: "/vozovy-park/nove", label: "Nové vozidlo" },
      /* Dovtedy len tlačidlo na stránke Vozového parku — kto ho prehliadol,
         o kartách nevedel. */
      { to: "/vozovy-park/palivove-karty", label: "Palivové karty" },
      /* Leasingy patria k autám; úvery a kontokorenty ostávajú pri Banke
         (Patrik 9. 11.). Zoznam zmlúv je jeden, delí ho parameter `druh`. */
      { to: "/financovanie", search: { druh: "leasing" }, label: "Leasingy" },
      { to: "/financovanie/nova", search: { druh: "leasing" }, label: "Nový leasing" },
    ],
  },
  {
    key: "sklad",
    label: "Sklad",
    icon: Warehouse,
    match: ["/sklad", "/produkty", "/ceny"],
    children: [
      { to: "/sklad", label: "Prehľad" },
      { to: "/produkty", label: "Produkty a služby" },
      { to: "/ceny", label: "Cenník a zľavy" },
      { to: "/ceny/akcie", label: "Cenové akcie" },
      { to: "/sklad/produkty", label: "Skladové položky" },
      { to: "/sklad/kategorie", label: "Kategórie" },
      { to: "/sklad/pohyby", label: "Pohyby" },
      { to: "/sklad/objednavky", label: "Objednávky u dodávateľov" },
      { to: "/sklad/minimum", label: "Pod minimom" },
      { to: "/sklad/inventura", label: "Inventúra" },
    ],
  },
  {
    key: "uctovnictvo",
    label: "Účtovníctvo",
    icon: FileSpreadsheet,
    match: ["/pokladna", "/exporty", "/importy", "/uctovnictvo"],
    /*
      Štruktúra schválená 2026-11: podsekcie (`skupina`) sú v kompaktnom
      rozložení skupiny v lište nad obsahom, v klasickom nadpisy v rozbalenej
      sekcii. Každá stránka je v menu raz — história exportov a importov, druhá
      záložka pravidiel aj tri konvertory sú záložky svojej stránky, nie
      samostatné položky. Názov položky = nadpis stránky.
    */
    children: [
      { to: "/uctovnictvo/zauctovanie", label: "Automatické účtovanie", skupina: "Zaúčtovanie" },
      { to: "/pokladna", label: "Pokladňa", skupina: "Pokladňa" },
      { to: "/uctovnictvo/dph", label: "DPH prehľad", skupina: "Uzávierky a DPH" },
      { to: "/uctovnictvo/vykazy", label: "Výkazy k DPH", skupina: "Uzávierky a DPH" },
      { to: "/uctovnictvo/oss", label: "OSS", skupina: "Uzávierky a DPH" },
      { to: "/uctovnictvo/danovy-kalendar", label: "Daňový kalendár", skupina: "Uzávierky a DPH" },
      { to: "/uctovnictvo/uzavierka", label: "Uzávierka", skupina: "Uzávierky a DPH" },
      { to: "/exporty", label: "Účtovné exporty", skupina: "Exporty a importy" },
      /* Jedna položka na všetky programy — odkiaľ sa importuje, si človek
         vyberie na stránke, rovnako ako formát pri exportoch. */
      { to: "/importy/novy", label: "Účtovné importy", skupina: "Exporty a importy" },
      { to: "/uctovnictvo/konvertory", label: "Konvertory", skupina: "Exporty a importy" },
      {
        to: "/uctovnictvo/predkontacie",
        label: "Predkontácie a členenie DPH/KV",
        skupina: "Nastavenie účtovania",
      },
      { to: "/uctovnictvo/pokladne", label: "Pokladne", skupina: "Nastavenie účtovania" },
      { to: "/uctovnictvo/pohoda", label: "Prepojenie s Pohodou", skupina: "Nastavenie účtovania" },
    ],
  },
  {
    key: "logbook-prehlad",
    label: "Prehľad",
    icon: LayoutDashboard,
    match: ["/jazdy/prehlad"],
    children: [],
  },
  {
    key: "jazdy",
    label: "Jazdy",
    /* Jazda je trasa, vozidlo je auto. Dovtedy tu boli dve rovnaké autá pod
       sebou — tá istá chyba, akú mala Fakturácia s Dokladmi. */
    icon: Route,
    match: ["/jazdy", "/jazdy/nova", "/jazdy/export"],
    exact: true,
    children: [
      { to: "/jazdy", label: "Jazdy" },
      { to: "/jazdy/nova", label: "Nová jazda" },
      { to: "/jazdy/export", label: "Export" },
    ],
  },
  {
    key: "vozidla",
    label: "Vozidlá",
    icon: Car,
    match: ["/jazdy/vozidla", "/vozovy-park/palivove-karty"],
    children: [
      { to: "/jazdy/vozidla", label: "Vozidlá a tankovanie" },
      /* Tankovania z kariet idú rovno do knihy jázd, takže karty potrebuje
         aj ten, kto má len Knihu jázd. */
      { to: "/vozovy-park/palivove-karty", label: "Palivové karty" },
    ],
  },
  {
    key: "integracie",
    label: "Integrácie",
    icon: ArrowRightLeft,
    match: ["/jazdy/integracie"],
    children: [
      { to: "/jazdy/integracie", label: "Prehľad integrácií" },
      { to: "/jazdy/integracie/commander", label: "Commander GPS" },
      { to: "/jazdy/integracie/tesla", label: "Tesla Fleet API" },
    ],
  },
  {
    key: "viac",
    label: "Viac",
    icon: Menu,
    match: ["/ai-asistent", "/firmy", "/predplatne", "/diagnostika", "/podpora"],
    children: [
      { to: "/podpora", label: "Pomoc a podpora" },
      { to: "/ai-asistent", label: "Faktero AI" },
      { to: "/firmy", label: "Správa firiem" },
      { to: "/predplatne", label: "Predplatné" },
      { to: "/diagnostika", label: "Diagnostika", companyAdminOnly: true },
    ],
  },
];

/** API a Nastavenia sa presunuli z hlavnej lišty do menu pod avatarom. */
export const ACCOUNT_API_LINKS: NavChild[] = [
  /* Kľúče, webhooky a ich logy vydá databáza len majiteľovi, adminovi a účtovníkovi
     (`is_company_admin`) — ostatným by stránka ostala prázdna (S-14). */
  { to: "/api-kluce", label: "API kľúče", companyAdminOnly: true },
  { to: "/api-dokumentacia", label: "API dokumentácia" },
  { to: "/api-playground", label: "API playground", companyAdminOnly: true },
  { to: "/webhooky", label: "Webhooky", companyAdminOnly: true },
  { to: "/webhooky-logy", label: "Webhook delivery logy", companyAdminOnly: true },
  { to: "/pomoc/woocommerce", label: "Doplnok pre WooCommerce" },
];

export const ACCOUNT_SETTINGS_LINKS: NavChild[] = [
  { to: "/firma", label: "Firma" },
  { to: "/ciselne-rady", label: "Číselné rady" },
  { to: "/nastavenia/schvalovanie", label: "Schvaľovanie dokladov" },
  // Ukladá sa do `companies` — upraviť ju smie len majiteľ, admin alebo účtovník.
  { to: "/nastavenia/vzhlad-faktury", label: "Vzhľad faktúry", companyAdminOnly: true },
  { to: "/nastavenia/email-sablony", label: "E-mailové šablóny" },
  // Adresy všetkých odberateľov, pozvaných aj účtovníka — server vydá len správcovi.
  { to: "/nastavenia/odoslane-maily", label: "Odoslané e-maily", companyAdminOnly: true },
  { to: "/nastavenia/poznamky", label: "Preddefinované poznámky" },
  // Zálohy celej firmy (server: `spravca`).
  { to: "/nastavenia/zalohy", label: "Zálohy dokladov", companyAdminOnly: true },
  { to: "/nastavenia/eshop", label: "E-shop a doprava" },
  { to: "/nastavenia/transeu", label: "Trans.eu" },
  // OFFLINE token SP a VS zamestnávateľa — server pustí len správcu firmy.
  { to: "/nastavenia/socialna-poistovna", label: "Sociálna poisťovňa", companyAdminOnly: true },
  { to: "/nastavenia/zabezpecenie", label: "Zabezpečenie účtu" },
  { to: "/nastavenia/prihlasit-appku", label: "Prihlásiť appku v telefóne" },
  { to: "/nastavenia", label: "Nastavenia systému" },
];

/**
 * Ktorá položka podmenu je práve otvorená. Rozhoduje aj podľa parametrov,
 * inak by na `/faktury?status=draft` svietili Faktúry aj Koncepty naraz.
 * Vracia kľúč položky, nie index — kľúče sú rovnaké ako pri vykresľovaní.
 */
export function activeChildKey(
  children: NavChild[],
  pathname: string,
  search: Record<string, unknown>,
): string | null {
  const hit = children.find(
    (c) =>
      c.to === pathname &&
      c.search &&
      Object.entries(c.search).every(([k, v]) => String(search[k] ?? "") === v),
  );
  if (hit) return hit.to + hit.label;
  const plain = children.find((c) => c.to === pathname && !c.search);
  if (plain) return plain.to + plain.label;
  const predvolena = children.find((c) => c.to === pathname && c.predvolena);
  return predvolena ? predvolena.to + predvolena.label : null;
}

/**
 * Číslo v odznaku pri položke menu. Záložky Fakturácie s `nezauctovane`
 * ukazujú nezaúčtované doklady; Nespracované, Bločky (aj Prijaté bločky —
 * tá istá cesta) a Prijaté eFaktúry svoje počty ako doteraz. Iné doklady
 * ukazujú nespracované (`other_documents.status = 'new'`).
 */
export function poctyPolozky(
  c: Pick<NavChild, "to" | "nezauctovane">,
  p: {
    nespracovane?: number;
    blocky?: number;
    efaktury?: number;
    ostatne?: number;
    nezauctovane?: PoctyNezauctovanych;
  },
): number | undefined {
  // Prijaté bločky bez účtovníka vo firme: nespracované bločky ako doteraz.
  if (c.nezauctovane && filterOdznaku(c.nezauctovane, p.nezauctovane))
    return p.nezauctovane?.[c.nezauctovane] || undefined;
  if (c.to === "/nespracovane") return p.nespracovane;
  if (c.to === "/doklady") return p.blocky;
  if (c.to === "/ostatne-doklady") return p.ostatne;
  if (c.to === CESTA_PRIJATYCH_EFAKTUR) return p.efaktury;
  return undefined;
}

export const QUICK_CREATE = [
  { to: "/faktury/nova", label: "Nová faktúra" },
  // Krátka cesta: odberateľ, suma, popis. Bez nej sa na ňu dalo dostať len
  // napísaním adresy, takže o nej nikto nevedel.
  { to: "/faktury/rychla", label: "Rýchla faktúra" },
  { to: "/ponuky/nova", label: "Nová cenová ponuka" },
  // Faktúra za dodávateľa (§ 72 ods. 4). Eviduje sa medzi prijatými, ale
  // vystavuje ju človek sám — hľadá ju preto pri vystavovaní, nie pri nákupoch.
  { to: "/prijate-faktury/samofaktura", label: "Nová samofaktúra" },
  { to: "/odberatelia", search: { new: "1" }, label: "Nový odberateľ" },
  { to: "/produkty", search: { new: "1" }, label: "Nový produkt" },
  { to: "/opakovane/nova", label: "Nová opakovaná faktúra" },
];

/** Kľúč, ktorý tu chýba, sa z lišty vytratí aj keď má skupina položky aj trasy —
 *  `filterNav` púšťa ďalej len to, čo je v jednej z týchto dvoch množín. */
export const INVOICING_KEYS = new Set([
  "prehlad",
  "moje-ulohy",
  "fakturacia",
  "efaktura",
  "doklady",
  "kontakty",
  "zakazky",
  "zamestnanci",
  "vozovy-park",
  "sklad",
  "banka",
  "uctovnictvo",
]);
export const LOGBOOK_KEYS = new Set(["logbook-prehlad", "jazdy", "vozidla", "integracie"]);

export type ProductMode = "invoicing" | "logbook" | "both";

/*
  Položky viazané na slovenský štát. eKasa je slovenská evidencia tržieb (v
  Česku EET zrušili) a eFaktúra ide cez slovenskú Peppol schému — českej firme
  by ani jedno nefungovalo. Ponúkať jej ich by bola pasca: klikla by a narazila.
*/
const LEN_SK = ["/pokladna", "/efaktura", "/socialna-poistovna", "/nastavenia/socialna-poistovna"];

// Agendy, ktoré nemecká firma nedostane — zdieľané s nástenkou, zvončekom a e-mailom.
export { NIE_PRE_DE, nedostupneAgendy, agendaPreKrajinu } from "@/lib/faktero/agendy-krajiny";

/** Vidí človek stránku podľa oblasti jej cesty? Stránky mimo oblastí vidí každý. */
function vidiOblastCesty(to: string, rola: string | null, opravnenia: unknown): boolean {
  return vidiOdkaz(rola, opravnenia, String(to));
}

/** Je cesta pre firmu v danej krajine? (slovenské agendy, nemecké výnimky) */
function cestaPreKrajinu(to: string, krajina: KrajinaDane): boolean {
  if (krajina !== "SK" && LEN_SK.some((x) => String(to).startsWith(x))) return false;
  return !nedostupneAgendy(String(to), krajina);
}

/** Kto je prihlásený v aktívnej firme — jedno pravidlo pre lištu, „Vytvoriť“ aj avatar. */
export type KontextMenu = {
  isCompanyAdmin: boolean;
  krajina?: KrajinaDane;
  rola?: string | null;
  opravnenia?: unknown;
};

/**
 * Jedna položka mimo bočnej lišty (rýchle „Vytvoriť“, ponuka pod avatarom)
 * podľa toho istého pravidla ako `filterNav`: správcovské len majiteľovi,
 * adminovi a účtovníkovi, oblasti podľa vlastného prístupu, agendy podľa krajiny (S-14, S-19).
 */
export function vidiPolozku(
  c: { to: string; companyAdminOnly?: boolean },
  k: KontextMenu,
): boolean {
  if (c.companyAdminOnly && !k.isCompanyAdmin) return false;
  if (!cestaPreKrajinu(c.to, k.krajina ?? "SK")) return false;
  return vidiOblastCesty(c.to, k.rola ?? null, k.opravnenia ?? null);
}

export function filtrujPolozky<T extends { to: string; companyAdminOnly?: boolean }>(
  polozky: readonly T[],
  k: KontextMenu,
): T[] {
  return polozky.filter((c) => vidiPolozku(c, k));
}

/**
 * Ktorá skupina a položka lišty svieti. Skupina s presnou zhodou položky má
 * prednosť pred skupinou, ktorej len patrí predpona. `/faktury` bez parametrov
 * je Fakturácia → Vydané faktúry (`predvolena`).
 */
export function aktivnaVListe(
  nav: NavGroup[],
  pathname: string,
  search: Record<string, unknown>,
): { skupina: NavGroup | null; polozka: string | null } {
  /* Položka so zhodnými parametrami vyhráva naprieč skupinami — `/doklady?stav=spracovane`
     je Fakturácia → Prijaté bločky, hoci predponu `/doklady` má skupina Doklady. */
  for (const g of nav) {
    const hit = g.children.find(
      (c) =>
        c.to === pathname &&
        c.search &&
        Object.entries(c.search).every(([k, v]) => String(search[k] ?? "") === v),
    );
    if (hit) return { skupina: g, polozka: hit.to + hit.label };
  }
  const podlaPredpony = nav.filter((g) =>
    g.match.some((m) => pathname === m || (!g.exact && pathname.startsWith(m + "/"))),
  );
  for (const g of podlaPredpony) {
    const k = activeChildKey(g.children, pathname, search);
    if (k) return { skupina: g, polozka: k };
  }
  for (const g of nav) {
    if (podlaPredpony.includes(g)) continue;
    const k = activeChildKey(g.children, pathname, search);
    if (k) return { skupina: g, polozka: k };
  }
  return { skupina: podlaPredpony[0] ?? null, polozka: null };
}

export function filterNav(
  view: ActiveProduct,
  isCompanyAdmin: boolean,
  krajina: KrajinaDane = "SK",
  modulZamestnanci = false,
  rola: string | null = null,
  opravnenia: unknown = null,
): NavGroup[] {
  const allowed = view === "invoicing" ? INVOICING_KEYS : LOGBOOK_KEYS;
  // "viac" je spoločné pre oba produkty a vždy ide na koniec lišty
  return (
    NAV.filter((g) => allowed.has(g.key) || g.key === "viac")
      // Zamestnanci majú všetky firmy (predvolene zapnuté); vypnúť sa dá cez companies.module_employees.
      .filter((g) => g.key !== "zamestnanci" || modulZamestnanci)
      .map((g) =>
        isCompanyAdmin ? g : { ...g, children: g.children.filter((c) => !c.companyAdminOnly) },
      )
      .map((g) =>
        krajina === "SK"
          ? g
          : {
              ...g,
              /* „Výkazy k DPH“ je bez zoznamu tlačív — česká firma podáva přiznání
                 a kontrolní hlášení, nemecká UStVA a ZM, nie KV a SV (B-15). */
              children: g.children.filter((c) => !LEN_SK.some((x) => String(c.to).startsWith(x))),
            },
      )
      // Nemecká firma: bez pokladne, knihy jázd a zamestnancov (slovenské predpisy).
      .map((g) =>
        krajina === "DE"
          ? {
              ...g,
              children: g.children.filter((c) => !nedostupneAgendy(String(c.to), krajina)),
            }
          : g,
      )
      // Vlastný prístup: položky oblastí bez práva sa skryjú (databáza by aj tak nevydala nič).
      .map((g) => ({
        ...g,
        children: g.children.filter((c) => vidiOblastCesty(c.to, rola, opravnenia)),
      }))
      // Skupina bez položiek zmizne — okrem Moje úlohy, ktoré sú samy odkazom.
      .filter((g) => g.children.length > 0 || g.key === "moje-ulohy")
  );
}

/**
 * Ktorý manuál patrí ku ktorej agende. Tlačidlo „Manuál" v hlavičke stránky
 * sa riadi najdlhšou zhodou, takže podstránka môže mať vlastný manuál
 * (`/faktury/parovanie` → banka) bez toho, aby rozbila rodiča.
 */
export const MANUALY: { prefix: string; to: string }[] = [
  { prefix: "/partner", to: "/pomoc/partnersky-program" },
  { prefix: "/nastavenia", to: "/pomoc/nastavenia" },
  { prefix: "/firma", to: "/pomoc/nastavenia" },
  // Párovanie platieb je bližšie k banke než k vystavovaniu faktúr.
  { prefix: "/faktury/parovanie", to: "/pomoc/banka" },
  { prefix: "/faktury", to: "/pomoc/faktury" },
  { prefix: "/zalohove", to: "/pomoc/faktury" },
  { prefix: "/ponuky", to: "/pomoc/ponuky" },
  { prefix: "/objednavky", to: "/pomoc/objednavky" },
  { prefix: "/opakovane", to: "/pomoc/opakovane" },
  { prefix: "/prijate-faktury", to: "/pomoc/prijate-faktury" },
  { prefix: "/doklady", to: "/pomoc/doklady" },
  // Moje úlohy sú opísané pri schvaľovaní v manuáli dokladov.
  { prefix: "/moje-ulohy", to: "/pomoc/doklady" },
  { prefix: "/ostatne-doklady", to: "/pomoc/doklady" },
  { prefix: "/pokladna", to: "/pomoc/pokladna" },
  { prefix: "/efaktura", to: "/pomoc/efaktura" },
  { prefix: "/odberatelia", to: "/pomoc/odberatelia" },
  { prefix: "/zakazky", to: "/pomoc/zakazky" },
  { prefix: "/vozovy-park", to: "/pomoc/vozovy-park" },
  { prefix: "/sklad", to: "/pomoc/sklad" },
  { prefix: "/sklad/objednavky", to: "/pomoc/objednavky-dodavatel" },
  { prefix: "/produkty", to: "/pomoc/sklad" },
  { prefix: "/ceny", to: "/pomoc/ceny" },
  { prefix: "/uctovnictvo/vykazy", to: "/pomoc/vykazy-dph" },
  { prefix: "/uctovnictvo/oss", to: "/pomoc/oss" },
  { prefix: "/nastavenia/zabezpecenie", to: "/pomoc/zabezpecenie" },
  { prefix: "/nastavenia/zalohy", to: "/pomoc/zabezpecenie" },
  { prefix: "/nastavenia/prihlasit-appku", to: "/pomoc/apka" },
  { prefix: "/nastavenia/poznamky", to: "/pomoc/doklady" },
  { prefix: "/nastavenia/transeu", to: "/pomoc/prepojenia" },
  { prefix: "/zamestnanci", to: "/pomoc/zamestnanci" },
  { prefix: "/socialna-poistovna", to: "/pomoc/socialna-poistovna" },
  { prefix: "/nastavenia/socialna-poistovna", to: "/pomoc/socialna-poistovna" },
  { prefix: "/uctovnictvo/dph", to: "/pomoc/dph" },
  { prefix: "/uctovnictvo/uzavierka", to: "/pomoc/uzavierka" },
  { prefix: "/uctovnictvo/pohoda", to: "/pomoc/pohoda" },
  { prefix: "/uctovnictvo/konvertory", to: "/pomoc/pohoda" },
  { prefix: "/uctovnictvo/zauctovanie", to: "/pomoc/automaticke-zauctovanie" },
  { prefix: "/uctovnictvo/predkontacie", to: "/pomoc/pohoda" },
  { prefix: "/uctovnictvo/pokladne", to: "/pomoc/pokladna" },
  // Staré adresy len presmerujú; manuál nech ukazujú aj počas presmerovania.
  { prefix: "/uctovnictvo/vypis-do-pohody", to: "/pomoc/pohoda" },
  { prefix: "/uctovnictvo/konvertor", to: "/pomoc/pohoda" },
  { prefix: "/uctovnictvo/pravidla", to: "/pomoc/automaticke-zauctovanie" },
  { prefix: "/uctovnictvo/na-kontrolu", to: "/pomoc/automaticke-zauctovanie" },
  { prefix: "/podpora", to: "/pomoc/podpora" },
  { prefix: "/exporty", to: "/pomoc/exporty" },
  { prefix: "/importy", to: "/pomoc/exporty" },
  { prefix: "/bankove-ucty", to: "/pomoc/banka" },
  { prefix: "/financovanie", to: "/pomoc/financovanie" },
  { prefix: "/jazdy", to: "/pomoc/jazdy" },
  { prefix: "/firmy", to: "/pomoc/role" },
  { prefix: "/api-kluce", to: "/pomoc/api" },
  { prefix: "/api-dokumentacia", to: "/pomoc/api" },
  { prefix: "/api-playground", to: "/pomoc/api" },
  { prefix: "/webhooky", to: "/pomoc/api" },
  // Zhoda je na presnú cestu alebo `predpona/`; `/webhooky-logy` preto pod
  // `/webhooky` nespadá a bez vlastného riadku by ostalo bez manuálu.
  { prefix: "/webhooky-logy", to: "/pomoc/api" },
  { prefix: "/predplatne", to: "/pomoc/predplatne" },
  { prefix: "/ai-asistent", to: "/pomoc/ai-asistent" },
];

export function manualPre(pathname: string): string | null {
  let najdlhsi: { prefix: string; to: string } | null = null;
  for (const m of MANUALY) {
    if (pathname === m.prefix || pathname.startsWith(m.prefix + "/")) {
      if (!najdlhsi || m.prefix.length > najdlhsi.prefix.length) najdlhsi = m;
    }
  }
  return najdlhsi?.to ?? null;
}
