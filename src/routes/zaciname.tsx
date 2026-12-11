import { createFileRoute } from "@tanstack/react-router";
import {
  ArrowRight,
  BookA,
  BookOpen,
  Building2,
  CalendarCheck,
  ExternalLink,
  FileText,
  Inbox,
  Landmark,
  Lightbulb,
  Palette,
  Smartphone,
  UserCog,
  type LucideIcon,
} from "lucide-react";
import { MarketingShell } from "@/components/faktero/MarketingShell";
import {
  ButtonAnchor,
  Callout,
  CtaBand,
  IconBadge,
  PageHero,
  Section,
  TocNav,
} from "@/components/landing/web";
import { kanonicka } from "@/lib/faktero/kanonicka";
import {
  APP_STORE_FAKTERO,
  APP_STORE_KNIHA_JAZD,
  GOOGLE_PLAY_FAKTERO,
  GOOGLE_PLAY_KNIHA_JAZD,
} from "@/lib/faktero/obchody";
import { preloz } from "@/lib/i18n/jazyk";
import { useT } from "@/lib/i18n/useT";

/*
  Začíname s Fakterom — praktický návod pre nového používateľa (schválil Tony).

  Každý krok je overený v kóde alebo v manuáloch `src/routes/pomoc.*.tsx`
  (stav k 11. 12. 2026). Pri zmene funkcie treba upraviť aj tento text —
  hlavne názvy obrazoviek a tlačidiel. Odkazy smú viesť len na existujúce
  manuály; kotvy (#…) sú `id` sekcií v príslušnom manuáli.

  Koniec roka: poradie čísla sa resetuje podľa dátumu vystavenia
  (`faktero_next_invoice_number`: date_trunc('year', _issue_date)), pri
  šablóne s mesiacom mesačne. Ročnú účtovnú závierku Faktero nezostavuje.
*/

export const Route = createFileRoute("/zaciname")({
  head: ({ match }) => {
    const j = match.context.jazyk;
    const title = preloz(j, "Začíname s Fakterom — návod krok za krokom");
    const description = preloz(
      j,
      "Od registrácie po koniec roka: založenie firmy podľa IČO, nastavenie faktúry, prvá faktúra, prijaté doklady, banka, účtovník a mobilná appka — v ôsmich krokoch.",
    );
    return {
      links: kanonicka("/zaciname"),
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:url", content: "https://www.faktero.sk/zaciname" },
      ],
    };
  },
  component: Page,
});

type Odkaz = { label: string; href: string };

type Cast = {
  id: string;
  ikona: LucideIcon;
  nadpis: string;
  /** Jedna veta do prehľadu na začiatku stránky. */
  kratko: string;
  text: string;
  kroky: string[];
  /** Manuály v Pomoci — len existujúce stránky `pomoc.*.tsx`. */
  manualy: Odkaz[];
  /** Miesto v aplikácii (za prihlásením). */
  aplikacia?: Odkaz;
  tip?: { nadpis: string; text: string };
};

const CASTI: Cast[] = [
  {
    id: "registracia",
    ikona: Building2,
    nadpis: "Registrácia a založenie firmy",
    kratko: "Účet, potvrdenie e-mailu a firma podľa IČO.",
    text: "Účet si založíte bez platobnej karty. Firmu potom nemusíte opisovať — po zadaní IČO doplní Faktero názov, adresu, DIČ aj IČ DPH z registra a vy ich len skontrolujete.",
    kroky: [
      "Na stránke Registrácia vyberte, či ste firma alebo živnostník, alebo účtovník, a vyplňte meno, e-mail a heslo.",
      "Potvrďte e-mail odkazom, ktorý vám príde. Ak ho do pár minút nevidíte, pozrite sa aj do nevyžiadanej pošty.",
      "Pri zakladaní firmy zadajte IČO a načítajte údaje z registra. Skontrolujte názov, adresu, DIČ a IČ DPH.",
      "Overte postavenie k DPH — či je firma platiteľ a podľa ktorého paragrafu. Podľa toho Faktero ponúka sadzby DPH a doplní správnu vetu na faktúru.",
      "Kliknite na Vytvoriť firmu a pokračovať. Údaje sa dajú kedykoľvek zmeniť v Nastaveniach firmy.",
    ],
    manualy: [
      { label: "Nastavenia firmy — údaje firmy", href: "/pomoc/nastavenia#firma" },
      { label: "Postavenie k DPH", href: "/pomoc/nastavenia#dph-nastavenie" },
    ],
    aplikacia: { label: "Vytvoriť účet", href: "/registracia" },
  },
  {
    id: "nastavenie",
    ikona: Palette,
    nadpis: "Nastavenie firmy",
    kratko: "Logo, podpis a pečiatka, bankové účty, číselné rady a vzhľad faktúry.",
    text: "Čo nastavíte raz, je potom na každom doklade. Na jednotlivej faktúre to už riešiť nemusíte.",
    kroky: [
      "V Nastavenia → Vzhľad faktúry nahrajte logo firmy a v časti Pečiatka a podpis obrázok pečiatky s podpisom — najlepšie PNG s priehľadným pozadím, najviac 2 MB.",
      "Na tej istej stránke vyberte vzhľad dokladu (Klasický, Moderný alebo Kompaktný), farbu akcentu, jazyk dokladov a pätičku.",
      "V časti Firma → Bankové účty pridajte účty firmy a jeden označte ako predvolený. Bez IBAN-u sa na faktúru nevytlačí platobný QR kód.",
      "V Nastavenia → Číselné rady vyberte tvar čísla zo vzorov (napríklad 20260001 alebo 2026/001) alebo si napíšte vlastnú šablónu. Keď nič nemeníte, čísluje sa podľa predvoleného radu.",
      "Texty e-mailov k faktúre, ponuke a upomienke si upravíte v Nastavenia → E-mailové šablóny.",
    ],
    manualy: [
      { label: "Vzhľad faktúry", href: "/pomoc/nastavenia#vzhlad" },
      { label: "Číslovanie dokladov", href: "/pomoc/nastavenia#cislovanie" },
      { label: "Bankové účty firmy", href: "/pomoc/nastavenia#bankove-ucty" },
    ],
    aplikacia: { label: "Vzhľad faktúry v aplikácii", href: "/nastavenia/vzhlad-faktury" },
  },
  {
    id: "prva-faktura",
    ikona: FileText,
    nadpis: "Prvá faktúra",
    kratko: "Vystavenie, odoslanie e-mailom aj eFaktúrou, QR platba a upomienky.",
    text: "Faktúru vystavíte v jednom formulári. Číslo, dátumy a sumy dopočíta Faktero, vy doplníte odberateľa a položky.",
    kroky: [
      "Otvorte Fakturácia → Nová faktúra. Odberateľa nájdete podľa názvu alebo IČO; nového založíte priamo z formulára a jeho údaje sa doplnia z registra.",
      "Doplňte text nad položkami a položky — ručne alebo z katalógu. Splatnosť nastavíte jedným klikom na 7, 14 alebo 30 dní.",
      "Kliknite na Vystaviť faktúru a na detaile zvoľte Odoslať e-mailom. PDF ide v prílohe a je na ňom QR kód, ktorý zákazník naskenuje v mobilnom bankovníctve.",
      "Odberateľovi v sieti Peppol pošlite faktúru tlačidlom Odoslať eFaktúru. Predtým si eFaktúru zapnete na Portáli finančnej správy, kde vyberiete Faktero ako poskytovateľa.",
      "V Nastavenia → Firma zapnite automatické upomienky a nastavte, koľko dní po splatnosti odíde 1., 2. a 3. upomienka. Prehľad nájdete vo Fakturácia → Odoslané upomienky.",
    ],
    manualy: [
      { label: "Faktúry", href: "/pomoc/faktury" },
      { label: "eFaktúra", href: "/pomoc/efaktura" },
      { label: "Odoslané upomienky", href: "/pomoc/faktury#odoslane-upomienky" },
    ],
    aplikacia: { label: "Nová faktúra v aplikácii", href: "/faktury/nova" },
    tip: {
      nadpis: "Najprv si to vyskúšajte",
      text: "Každá firma má aj testovaciu kópiu „Test – názov firmy“. Prepnete sa na ňu v prepínači firiem a nič z nej neodíde — e-maily, eFaktúry ani platby.",
    },
  },
  {
    id: "prijate-doklady",
    ikona: Inbox,
    nadpis: "Prijaté doklady",
    kratko: "Skenovanie v appke, e-mail na doklady, bločky z eKasy a Nespracované doklady.",
    text: "Bločky a faktúry od dodávateľov nemusíte prepisovať. Odfotíte ich, prepošlete e-mailom alebo naskenujete QR kód a Faktero ich prečíta.",
    kroky: [
      "V mobilnej appke ťuknite na Skener a odfoťte bloček alebo faktúru. Funguje to aj bez signálu — doklad sa odošle, keď sa pripojíte.",
      "Faktúry od dodávateľov prepošlite na vlastnú adresu firmy v tvare …@doklady.faktero.sk. Nájdete ju v Doklady → Doklady e-mailom.",
      "Pri slovenskom bločku stačí naskenovať QR kód eKasa. Faktero si doklad vypýta priamo z Finančnej správy aj s položkami a rozpisom DPH a uloží ho rovno do Bločkov.",
      "Ostatné doklady čakajú v Doklady → Nespracované doklady. Skontrolujte druh dokladu a údaje, ktoré Faktero prečítalo.",
      "Kliknite na Zaúčtovať — doklad sa presunie do Bločkov alebo Prijatých faktúr. Kým je v Nespracovaných, nevstupuje do DPH ani do účtovníctva.",
    ],
    manualy: [
      { label: "Doklady a skenovanie", href: "/pomoc/doklady" },
      { label: "Doklady e-mailom", href: "/pomoc/doklady#mailom" },
      { label: "Prijaté faktúry", href: "/pomoc/prijate-faktury" },
    ],
    aplikacia: { label: "Nespracované doklady v aplikácii", href: "/nespracovane" },
  },
  {
    id: "banka",
    ikona: Landmark,
    nadpis: "Banka",
    kratko: "Pripojenie banky a párovanie úhrad s faktúrami.",
    text: "Keď Faktero vidí pohyby na účte, nemusíte ručne označovať, ktorá faktúra je zaplatená. Platby páruje podľa variabilného symbolu a sumy.",
    kroky: [
      "V Účtovníctvo → Bankové účty kliknite na Pripojiť banku a prejdite prihlásením do banky. Priamo sa pripája Tatra banka, Fio, Wise, Wallester a Revolut Business.",
      "Inú banku (napríklad VÚB, Slovenskú sporiteľňu alebo ČSOB) napojíte cez e-mailové notifikácie o platbách v Bankové účty → E-mailové notifikácie.",
      "Pripojený účet sa sám pridá medzi bankové účty firmy, takže ho hneď vyberiete aj na faktúre.",
      "V prehľade faktúr kliknite na Spárovať platby. Isté dvojice, kde sedí variabilný symbol aj suma, zapíšete naraz; o ostatných rozhodnete vy.",
      "Súhlas na prístup k účtu má obmedzenú platnosť. Keď vyprší, Faktero upozorní a súhlas obnovíte.",
    ],
    manualy: [{ label: "Bankové účty", href: "/pomoc/banka" }],
    aplikacia: { label: "Bankové účty v aplikácii", href: "/bankove-ucty" },
  },
  {
    id: "uctovnik",
    ikona: UserCog,
    nadpis: "Účtovník",
    kratko: "Pozvanie účtovníka, uzávierka obdobia a export do POHODY či iného programu.",
    text: "Účtovník pracuje priamo vo vašej firme vo Fakteri. Podklady si vezme sám alebo mu odídu e-mailom — a čo už odišlo, druhýkrát nepríde.",
    kroky: [
      "V Nastaveniach firmy v časti Používatelia a pozvánky zadajte e-mail účtovníka a rolu Účtovník. Pozvánka platí 14 dní.",
      "Účtovník má k firme rovnaké práva ako administrátor. Majiteľovi ostáva len zrušenie firmy a zmena majiteľa.",
      "Pre POHODU v Účtovníctvo → Účtovné exporty stiahnite mesačný balík, zapnite automatické odoslanie 5. v mesiaci alebo priame prepojenie, cez ktoré si POHODA doklady vezme sama.",
      "Kto účtuje v inom programe (KROS Omega, Money S3, ABRA Flexi, MRP-K/S alebo súpiska CSV), vyberie ho v Účtovných exportoch v časti Zaúčtované doklady do vášho programu.",
      "Po podaní priznania k DPH uzamknite obdobie v Účtovníctvo → Uzávierka. Sumy a dátumy dokladov sa potom už nedajú meniť, úhrady sa párujú ďalej.",
    ],
    manualy: [
      { label: "Role a prístupy", href: "/pomoc/role#uctovnik" },
      { label: "Prepojenie s Pohodou", href: "/pomoc/pohoda" },
      { label: "Exporty a importy", href: "/pomoc/exporty" },
      { label: "Uzávierka", href: "/pomoc/uzavierka" },
    ],
    aplikacia: { label: "Účtovné exporty v aplikácii", href: "/exporty" },
  },
  {
    id: "mobil",
    ikona: Smartphone,
    nadpis: "Mobilná appka a kniha jázd",
    kratko: "Faktúry a doklady v telefóne, samostatná appka Kniha jázd.",
    text: "V telefóne máte faktúry, doklady, skener aj banku. Kniha jázd je samostatná appka — vodičovi tak nemusíte dávať do rúk fakturáciu.",
    kroky: [
      "Stiahnite si Faktero z App Store alebo Google Play. Účet je ten istý ako na webe.",
      "Heslo v telefóne písať netreba: na webe otvorte Prihlásiť appku v telefóne a v appke ťuknite na Prihlásiť sa QR kódom z webu.",
      "Pre knihu jázd najprv na webe v Jazdy → Vozidlá a tankovanie založte vozidlo a vyplňte spotrebu v litroch na 100 km.",
      "Vodičom nainštalujte appku Kniha jázd — vidí len jazdy. Jazdu autom telefón rozpozná sám, keď appka smie používať polohu aj na pozadí; inak sa meranie spúšťa tlačidlom.",
      "Jazdy vidíte aj na webe. Služobnú jazdu priradíte na zákazku a jej cena sa objaví v nákladoch zákazky.",
    ],
    manualy: [
      { label: "Aplikácia v telefóne", href: "/pomoc/apka" },
      { label: "Kniha jázd", href: "/pomoc/jazdy" },
    ],
  },
  {
    id: "koniec-roka",
    ikona: CalendarCheck,
    nadpis: "Koniec roka",
    kratko: "Číslovanie od 1 v novom roku, uzamknutie obdobia a ročná závierka.",
    text: "Na prelome roka netreba nič zakladať ani prepínať. Stačí vedieť, ako sa správa číslovanie, a obdobie po podaní priznania uzamknúť.",
    kroky: [
      "Poradie v číselnom rade sa začne v novom roku znova od 1 — napríklad 20270001. Rozhoduje dátum vystavenia, nie deň, keď faktúru píšete.",
      "Faktúra s dátumom vystavenia ešte v starom roku dostane číslo zo starého roka, aj keď ju vystavíte v januári.",
      "Keď je v šablóne čísla aj mesiac, poradie sa začína od 1 každý mesiac.",
      "Po podaní posledného priznania k DPH za rok uzamknite obdobie v Účtovníctvo → Uzávierka — na stránke je rýchle tlačidlo pre koniec roka.",
      "Ročnú účtovnú závierku Faktero nerobí — zostavuje sa v účtovnom programe (napríklad v POHODE) z podkladov, ktoré do neho z Faktera odišli.",
    ],
    manualy: [
      { label: "Číslovanie dokladov", href: "/pomoc/nastavenia#cislovanie" },
      { label: "Uzávierka", href: "/pomoc/uzavierka" },
      { label: "Výkazy k DPH", href: "/pomoc/vykazy-dph" },
    ],
    aplikacia: { label: "Uzávierka v aplikácii", href: "/uctovnictvo/uzavierka" },
  },
];


/*
  Základné pojmy — vlastné vysvetlenia, overené v manuáloch (pomoc.faktury,
  pomoc.dph, pomoc.pokladna, pomoc.sklad, pomoc.doklady, pomoc.efaktura …).
  Interný doklad tu zámerne nie je: Faktero ho ako vlastný druh dokladu nemá,
  vzniká len pri prenose do Pohody.
*/
type Pojem = { pojem: string; text: string; odkazy: Odkaz[] };

const POJMY: Pojem[] = [
  {
    pojem: "Faktúra (daňový doklad)",
    text: "Doklad, ktorým od odberateľa žiadate zaplatiť za dodaný tovar alebo službu. Platiteľovi DPH slúži zároveň ako daňový doklad, z ktorého priznáva daň.",
    odkazy: [
      { label: "Nová faktúra", href: "/faktury/nova" },
      { label: "Manuál Faktúry", href: "/pomoc/faktury" },
    ],
  },
  {
    pojem: "Zálohová faktúra",
    text: "Výzva na zaplatenie preddavku pred dodaním. Nie je daňový doklad, do DPH ani do obratu sa nepočíta — zaplatenú zálohu odpočítate až v riadnej faktúre. Má vlastný rad čísel (ZF…).",
    odkazy: [
      { label: "Vydané zálohové faktúry", href: "/zalohove" },
      { label: "Manuál", href: "/pomoc/faktury#zalohove" },
    ],
  },
  {
    pojem: "Daňový doklad k prijatej platbe",
    text: "Platiteľovi DPH vzniká prijatím zálohy daňová povinnosť, preto do 15 dní vystaví tento doklad. Vo Fakteri ho vystavíte zo zaplatenej zálohovej faktúry tlačidlom Vystaviť daňový doklad, čísluje sa radom (DDP…).",
    odkazy: [
      { label: "Vydané daňové doklady", href: "/faktury?type=danove" },
      { label: "Manuál", href: "/pomoc/faktury#doklad-k-platbe" },
    ],
  },
  {
    pojem: "Dobropis",
    text: "Opravná faktúra, ktorá znižuje sumu už vystavenej faktúry — pri vrátení tovaru, zľave alebo chybe. Vystavíte ho z detailu pôvodnej faktúry a nesie jej číslo.",
    odkazy: [
      { label: "Dobropisy", href: "/faktury?type=credit" },
      { label: "Manuál", href: "/pomoc/faktury#dobropis" },
    ],
  },
  {
    pojem: "Ťarchopis",
    text: "Opak dobropisu: dodatočne zvyšuje cenu vystavenej faktúry, napríklad pri doúčtovaní. Zadávate v ňom len to, o koľko sa cena zvyšuje.",
    odkazy: [{ label: "Manuál", href: "/pomoc/faktury#tarchopis" }],
  },
  {
    pojem: "Cenová ponuka",
    text: "Návrh ceny pre zákazníka ešte pred objednávkou. Odberateľ ju môže prijať priamo z e-mailu a prijatú ponuku premeníte na objednávku alebo faktúru.",
    odkazy: [
      { label: "Ponuky", href: "/ponuky" },
      { label: "Manuál", href: "/pomoc/ponuky" },
    ],
  },
  {
    pojem: "Objednávka prijatá a u dodávateľa",
    text: "Prijatá objednávka je záväzok odberateľa, že si tovar alebo prácu vezme — Faktero sleduje, čo ste z nej už vyfakturovali. Objednávka u dodávateľa je to, čo objednávate vy; tovar z nej prijmete na sklad.",
    odkazy: [
      { label: "Prijaté objednávky", href: "/objednavky" },
      { label: "Objednávky u dodávateľov", href: "/sklad/objednavky" },
      { label: "Manuál", href: "/pomoc/objednavky" },
    ],
  },
  {
    pojem: "Dodací list",
    text: "Potvrdenie o odovzdaní tovaru, keď tovar odchádza skôr, ako ho fakturujete. Faktúra môže slúžiť zároveň ako dodací list — PDF potom nesie podpisy Odovzdal a Prevzal.",
    odkazy: [
      { label: "Dodacie listy", href: "/sklad/dodacie-listy" },
      { label: "Manuál", href: "/pomoc/sklad#dodacie-listy" },
    ],
  },
  {
    pojem: "Prijatá faktúra",
    text: "Faktúra od dodávateľa, ktorú máte zaplatiť. Faktero stráži jej splatnosť a úhrady a platiteľovi z nej počíta DPH na vstupe.",
    odkazy: [
      { label: "Prijaté faktúry", href: "/prijate-faktury" },
      { label: "Manuál", href: "/pomoc/prijate-faktury" },
    ],
  },
  {
    pojem: "Bloček z eKasy",
    text: "Pokladničný doklad z registračnej pokladnice predajcu. QR kód na slovenskom bločku nesie len identifikátor dokladu — Faktero si podľa neho vypýta celý doklad z Finančnej správy.",
    odkazy: [
      { label: "Doklady", href: "/doklady" },
      { label: "Manuál", href: "/pomoc/doklady#ekasa" },
    ],
  },
  {
    pojem: "Iné doklady",
    text: "Listy, zmluvy, predpisy poistného či exekučné príkazy — nie sú to faktúry ani bločky, ale účtovník ich potrebuje vidieť. Suma a lehota sú nepovinné.",
    odkazy: [
      { label: "Iné doklady", href: "/ostatne-doklady" },
      { label: "Manuál", href: "/pomoc/doklady#ostatne" },
    ],
  },
  {
    pojem: "Príjmový a výdavkový pokladničný doklad",
    text: "Záznam o hotovosti, ktorá prišla do pokladne alebo z nej odišla bez vlastného dokladu — vklad, odvod tržby do banky, drobný nákup. Hotovostný bloček sa do pokladne neprepisuje, započíta sa sám.",
    odkazy: [
      { label: "Pokladňa", href: "/pokladna" },
      { label: "Manuál", href: "/pomoc/pokladna#doklady-pokladne" },
    ],
  },
  {
    pojem: "Opakovaná faktúra",
    text: "Šablóna pre pravidelnú fakturáciu, ktorá sa nemení — paušál, nájom, servisná zmluva. Nastavíte ju raz a faktúry z nej vznikajú samy.",
    odkazy: [
      { label: "Opakované faktúry", href: "/opakovane" },
      { label: "Manuál", href: "/pomoc/opakovane" },
    ],
  },
  {
    pojem: "Upomienka",
    text: "E-mail odberateľovi, že faktúra je po splatnosti. Faktero posiela až tri stupne automaticky podľa nastavených dní a len tým, ktorí ešte nezaplatili.",
    odkazy: [
      { label: "Odoslané upomienky", href: "/faktury/upomienky" },
      { label: "Manuál", href: "/pomoc/faktury#odoslane-upomienky" },
    ],
  },
  {
    pojem: "eFaktúra",
    text: "Faktúra v štruktúrovanom XML podľa normy EN 16931, ktorá sa doručuje cez sieť Peppol, nie ako PDF v e-maile. Od 1. 1. 2027 ju na Slovensku musia používať platitelia DPH pri faktúrach medzi firmami.",
    odkazy: [
      { label: "eFaktúra", href: "/efaktura" },
      { label: "Manuál", href: "/pomoc/efaktura" },
    ],
  },
  {
    pojem: "Variabilný, konštantný a špecifický symbol",
    text: "Variabilný symbol označuje platbu, aby sa dala priradiť k faktúre — býva zhodný s číslom faktúry a podľa neho Faktero páruje úhrady. Konštantný a špecifický symbol sú doplnkové údaje k platbe, na faktúre ich vyplníte, keď ich treba.",
    odkazy: [{ label: "Párovanie úhrad", href: "/pomoc/banka#transakcie" }],
  },
  {
    pojem: "Dátum vystavenia, dodania (DUZP) a splatnosti",
    text: "Dátum vystavenia je deň vyhotovenia faktúry a podľa neho sa prideľuje číslo. Dátum dodania (DUZP) je deň, keď ste tovar alebo službu dodali, a rozhoduje o období DPH. Splatnosť je posledný deň na zaplatenie.",
    odkazy: [{ label: "Manuál", href: "/pomoc/faktury#vytvorenie" }],
  },
  {
    pojem: "Platiteľ a neplatiteľ DPH",
    text: "Platiteľ k cenám pripočítava DPH a z prijatých dokladov si ju odpočítava. Neplatiteľ fakturuje bez dane a na faktúre má vetu, prečo na nej daň nie je. Samotné IČ DPH o tom nerozhoduje — majú ho aj osoby registrované podľa § 7 a § 7a.",
    odkazy: [
      { label: "Manuál DPH", href: "/pomoc/dph#platitel" },
      { label: "Nastavenie vo firme", href: "/pomoc/nastavenia#dph-nastavenie" },
    ],
  },
  {
    pojem: "Prenesenie daňovej povinnosti",
    text: "Daň neodvádza dodávateľ, ale odberateľ — napríklad pri tuzemskom prenesení podľa § 69 alebo pri dodaní tovaru do inej krajiny EÚ. Faktúra ide bez DPH s príslušnou poznámkou a namiesto sadzby je na riadkoch PDP.",
    odkazy: [{ label: "Manuál", href: "/pomoc/dph#prenesenie" }],
  },
  {
    pojem: "Číselný rad",
    text: "Šablóna, z ktorej doklady dostávajú čísla v nepretržitom poradí. Každý druh dokladu má svoj rad (faktúry, zálohové ZF…, pokladňa PD…) a dve faktúry vystavené naraz nedostanú rovnaké číslo.",
    odkazy: [
      { label: "Číselné rady", href: "/ciselne-rady" },
      { label: "Manuál", href: "/pomoc/nastavenia#cislovanie" },
    ],
  },
];

const ODKAZ = "text-lm-accent underline underline-offset-2 hover:text-lm-text";

function Page() {
  const { t } = useT();
  return (
    <MarketingShell>
      <PageHero
        eyebrow={t("Začíname")}
        title={t("Začíname s Fakterom")}
        breadcrumbs={[{ label: t("Pomoc"), href: "/pomoc" }, { label: t("Začíname s Fakterom") }]}
        lead={
          <p>
            {t(
              "Praktický návod pre nového používateľa — od registrácie po koniec roka. Každá časť má pár krokov a odkaz na podrobný manuál.",
            )}
          </p>
        }
        actions={
          <>
            <ButtonAnchor href="/registracia">
              {t("Vyskúšať zdarma")} <ArrowRight aria-hidden="true" className="h-4 w-4" />
            </ButtonAnchor>
            <ButtonAnchor href="/pomoc" variant="secondary">
              <BookOpen aria-hidden="true" className="h-4 w-4" /> {t("Centrum pomoci")}
            </ButtonAnchor>
          </>
        }
      />

      {/* Prehľad ôsmich častí — kotvy na sekcie nižšie. */}
      <Section padding="none" className="pb-14" aria-labelledby="zaciname-prehlad">
        <h2 id="zaciname-prehlad" className="sr-only">
          {t("Obsah návodu")}
        </h2>
        <ol className="m-0 grid list-none grid-cols-1 gap-3 p-0 sm:grid-cols-2 lg:grid-cols-4">
          {CASTI.map((c, i) => (
            <li key={c.id} className="flex min-w-0">
              <a
                href={`#${c.id}`}
                className="lm-card group flex w-full flex-col gap-2 rounded-2xl p-5 transition-[border-color,transform] duration-150 hover:-translate-y-0.5 hover:border-lm-mint/40 motion-reduce:transition-none motion-reduce:hover:translate-y-0"
              >
                <span className="flex items-center gap-3">
                  <span
                    aria-hidden="true"
                    className="lm-mono flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-lm-mint/[0.12] text-[13px] text-lm-accent"
                  >
                    {i + 1}
                  </span>
                  <span className="text-[15px] font-semibold leading-snug text-lm-strong">{t(c.nadpis)}</span>
                </span>
                <span className="text-[13px] leading-[1.5] text-lm-muted">{t(c.kratko)}</span>
              </a>
            </li>
          ))}
        </ol>
        <p className="mt-4 text-center text-sm">
          <a href="#pojmy" className={`inline-flex items-center gap-1.5 ${ODKAZ}`}>
            <BookA aria-hidden="true" className="h-4 w-4 shrink-0" />
            {t("Najprv si prejdite základné pojmy — faktúra, záloha, dobropis, DUZP a ďalšie")}
          </a>
        </p>
      </Section>

      <div className="lm-container pb-16 md:pb-20">
        <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_240px] lg:gap-14">
          <div className="min-w-0 max-w-[780px]">
            <div className="flex flex-col gap-14 border-t border-lm-border pt-12">
              <section id="pojmy" className="scroll-mt-28" aria-labelledby="pojmy-nadpis">
                <div className="flex items-center gap-3.5">
                  <IconBadge icon={BookA} size="md" />
                  <div className="min-w-0">
                    <p className="lm-mono text-[11px] uppercase tracking-[0.1em] text-lm-muted-2">
                      {t("Skôr než začnete")}
                    </p>
                    <h2
                      id="pojmy-nadpis"
                      className="lm-plain text-[24px] leading-tight tracking-[-0.03em] text-lm-strong md:text-[28px]"
                    >
                      {t("Základné pojmy")}
                    </h2>
                  </div>
                </div>
                <p className="mt-4 text-[16px] leading-relaxed text-lm-soft">
                  {t("Doklady a údaje, s ktorými sa vo Fakteri stretnete — čo znamenajú a kde ich nájdete.")}
                </p>
                <dl className="m-0 mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {POJMY.map((p) => (
                    <div key={p.pojem} className="lm-card flex min-w-0 flex-col gap-2 rounded-xl px-4 py-3.5">
                      <dt className="text-[15px] font-semibold leading-snug text-lm-strong">{t(p.pojem)}</dt>
                      <dd className="m-0 text-[14px] leading-relaxed text-lm-text">{t(p.text)}</dd>
                      <dd className="m-0 mt-auto flex flex-wrap gap-x-4 gap-y-1 pt-1 text-[13px]">
                        {p.odkazy.map((o) => (
                          <a key={o.href} href={o.href} className={`inline-flex items-center gap-1 ${ODKAZ}`}>
                            {o.href.startsWith("/pomoc") ? (
                              <BookOpen aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                            ) : (
                              <ArrowRight aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                            )}
                            {t(o.label)}
                          </a>
                        ))}
                      </dd>
                    </div>
                  ))}
                </dl>
              </section>
              {CASTI.map((c, i) => (
                <section key={c.id} id={c.id} className="scroll-mt-28" aria-labelledby={`${c.id}-nadpis`}>
                  <div className="flex items-center gap-3.5">
                    <IconBadge icon={c.ikona} size="md" />
                    <div className="min-w-0">
                      <p className="lm-mono text-[11px] uppercase tracking-[0.1em] text-lm-muted-2">
                        {t("Krok {n} z {spolu}", { n: i + 1, spolu: CASTI.length })}
                      </p>
                      <h2
                        id={`${c.id}-nadpis`}
                        className="lm-plain text-[24px] leading-tight tracking-[-0.03em] text-lm-strong md:text-[28px]"
                      >
                        {t(c.nadpis)}
                      </h2>
                    </div>
                  </div>
                  <p className="mt-4 text-[16px] leading-relaxed text-lm-soft">{t(c.text)}</p>

                  <ol className="m-0 mt-5 flex list-none flex-col gap-2.5 p-0">
                    {c.kroky.map((k, j) => (
                      <li key={j} className="lm-card flex gap-3.5 rounded-xl px-4 py-3.5">
                        <span
                          aria-hidden="true"
                          className="lm-mono mt-px flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-lm-ink/[0.06] text-[12px] text-lm-text"
                        >
                          {j + 1}
                        </span>
                        <span className="min-w-0 text-[15px] leading-relaxed text-lm-text">{t(k)}</span>
                      </li>
                    ))}
                  </ol>

                  {c.tip ? (
                    <Callout tone="mint" icon={Lightbulb} title={t(c.tip.nadpis)} className="mt-5">
                      {t(c.tip.text)}
                    </Callout>
                  ) : null}

                  {c.id === "mobil" ? <Obchody /> : null}

                  <div className="mt-5 flex flex-col gap-2 text-sm sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-5">
                    <span className="lm-mono text-[11px] uppercase tracking-[0.1em] text-lm-muted-2">
                      {t("Manuál")}
                    </span>
                    {c.manualy.map((m) => (
                      <a key={m.href} href={m.href} className={`inline-flex items-center gap-1 ${ODKAZ}`}>
                        <BookOpen aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                        {t(m.label)}
                      </a>
                    ))}
                    {c.aplikacia ? (
                      <a
                        href={c.aplikacia.href}
                        className="inline-flex items-center gap-1 font-medium text-lm-link transition-colors hover:text-lm-text sm:ml-auto"
                      >
                        {t(c.aplikacia.label)}
                        <ArrowRight aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                      </a>
                    ) : null}
                  </div>
                </section>
              ))}
            </div>
          </div>
          <aside className="hidden lg:block">
            <TocNav
              className="sticky top-28"
              title={t("Obsah")}
              items={[
                { id: "pojmy", label: t("Základné pojmy") },
                ...CASTI.map((c, i) => ({ id: c.id, label: `${i + 1}. ${t(c.nadpis)}` })),
              ]}
            />
          </aside>
        </div>
      </div>

      <Section padding="none" className="pb-20 md:pb-[120px]">
        <CtaBand
          title={t("Začnite ešte dnes")}
          text={t("30 dní zadarmo, bez platobnej karty. S čímkoľvek vám poradíme na info@faktero.sk.")}
          actions={
            <>
              <ButtonAnchor href="/registracia">
                {t("Vyskúšať zdarma")} <ArrowRight aria-hidden="true" className="h-4 w-4" />
              </ButtonAnchor>
              <ButtonAnchor href="/pomoc/videa" variant="secondary">
                {t("Video návody")}
              </ButtonAnchor>
            </>
          }
        />
      </Section>
    </MarketingShell>
  );
}

/** Odkazy do obchodov pri časti o mobilnej appke. */
function Obchody() {
  const { t } = useT();
  const appky = [
    { nazov: "Faktero", ios: APP_STORE_FAKTERO, android: GOOGLE_PLAY_FAKTERO },
    { nazov: "Kniha jázd", ios: APP_STORE_KNIHA_JAZD, android: GOOGLE_PLAY_KNIHA_JAZD },
  ];
  return (
    <ul className="m-0 mt-5 grid list-none grid-cols-1 gap-3 p-0 sm:grid-cols-2">
      {appky.map((a) => (
        <li key={a.nazov} className="lm-card flex flex-col gap-2 rounded-xl px-4 py-3.5">
          <span className="text-[15px] font-semibold text-lm-strong">{t(a.nazov)}</span>
          <span className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
            <a href={a.ios} target="_blank" rel="noopener noreferrer" className={`inline-flex items-center gap-1 ${ODKAZ}`}>
              App Store <ExternalLink aria-hidden="true" className="h-3.5 w-3.5" />
            </a>
            <a href={a.android} target="_blank" rel="noopener noreferrer" className={`inline-flex items-center gap-1 ${ODKAZ}`}>
              Google Play <ExternalLink aria-hidden="true" className="h-3.5 w-3.5" />
            </a>
          </span>
        </li>
      ))}
    </ul>
  );
}
