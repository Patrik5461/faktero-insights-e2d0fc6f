import { createFileRoute, Link } from "@tanstack/react-router";
import { preloz } from "@/lib/i18n/jazyk";
import type { HelpSection } from "@/components/faktero/HelpArticle";
import { PrelozenyManual } from "@/lib/i18n/prelozStrom";

/**
 * Manuál k nastaveniam firmy.
 *
 * Chýbal — obrazovky Firma, Vzhľad faktúry a E-mailové šablóny sú pritom prvé,
 * čo nová firma otvára, a odkaz „Manuál“ nad nimi nemal kam viesť. Popisuje
 * len to, čo na tých troch obrazovkách naozaj je.
 */
export const Route = createFileRoute("/pomoc/nastavenia")({
  head: ({ match }) => ({
    meta: [
      { title: preloz(match.context.jazyk, "Pomoc — Nastavenia firmy — Faktero") },
      {
        name: "description",
        content: preloz(
          match.context.jazyk,
          "Údaje firmy, logo a farba na faktúre, číslovanie dokladov a e-mailové šablóny — čo kde nastaviť a čo sa tým zmení.",
        ),
      },
      {
        property: "og:title",
        content: preloz(match.context.jazyk, "Pomoc — Nastavenia firmy — Faktero"),
      },
      {
        property: "og:description",
        content: preloz(
          match.context.jazyk,
          "Údaje firmy, vzhľad faktúry, číslovanie a e-mailové šablóny.",
        ),
      },
      { property: "og:url", content: "https://www.faktero.sk/pomoc/nastavenia" },
    ],
    links: [{ rel: "canonical", href: "https://www.faktero.sk/pomoc/nastavenia" }],
  }),
  component: Page,
});

const SEKCIE: HelpSection[] = [
  {
    id: "firma",
    title: "Údaje firmy",
    body: (
      <>
        <p>
          <strong>Firma → Údaje</strong> je jediné miesto, odkiaľ sa berú údaje na doklady. Čo je
          tu, to je na faktúre — meniť to na jednotlivom doklade sa nedá, a je to zámer: dve rôzne
          adresy na dvoch faktúrach tej istej firmy sú problém pri kontrole.
        </p>
        <ul className="mt-3 list-disc space-y-1.5 pl-5">
          <li>
            <strong>Názov, IČO, DIČ, IČ DPH</strong> — pri zakladaní firmy sa doplnia podľa IČO z
            registra, takže ich stačí skontrolovať.
          </li>
          <li>
            <strong>Adresa, e-mail, telefón, web</strong> — tlačia sa v hlavičke dokladu.
          </li>
          <li>
            <strong>IBAN a SWIFT/BIC</strong> — bez IBAN-u sa na faktúru nevytlačí platobný QR kód.
            Je to najčastejšia príčina, prečo QR na doklade chýba.
          </li>
          <li>
            <strong>Mena</strong> — predvolená mena nových dokladov. Na doklade sa dá zmeniť.
          </li>
        </ul>
        <p className="mt-3">
          Sadzby DPH sa nenastavujú — Faktero ich ponúka podľa krajiny firmy (SR 23 / 19 / 5 / 0 %,
          ČR 21 / 12 / 0 %).
        </p>
      </>
    ),
  },
  {
    id: "cislovanie",
    title: "Číslovanie dokladov",
    body: (
      <>
        <p>
          Číselné rady sa spravujú v <strong>Nastavenia → Číselné rady</strong>. Rad je šablóna
          čísla viazaná na druh dokladu — faktúra, zálohová faktúra, dobropis, doklad k prijatej
          platbe, cenová ponuka, prijatá objednávka, objednávka u dodávateľa a pokladničný doklad.
        </p>
        <p className="mt-3">
          <strong>Pri vystavovaní si rad vyberiete</strong> — rozbaľovacie menu je na faktúre,
          cenovej ponuke, prijatej objednávke, objednávke u dodávateľa, pokladničnom doklade aj na
          šablóne opakovanej faktúry. Predvolený rad je prvý, takže kto nič nemení, nič navyše
          nerobí. Doklad si uloží, z ktorého radu číslo dostal.
        </p>
        <p className="mt-3">
          Na jeden druh môžete mať <strong>viac radov</strong> (pobočka, prevádzka, oddelený rad) a
          pri vystavovaní faktúry si vyberiete, z ktorého sa číslo vezme. Jeden rad je{" "}
          <strong>predvolený</strong> — z neho číslujú cesty, ktoré sa nepýtajú: appka, API aj
          opakované faktúry.
        </p>
        <p className="mt-3">
          Tvar čísla sa vyberá zo <strong>zoznamu vzorov</strong>, kde je pri každom rovno vidieť
          výsledné číslo — 20260001, 202609001 (mesačný reset), 2026/001 a podobne. Predpona sa
          prispôsobí druhu dokladu, takže zálohová faktúra ponúka „ZF…“ a pokladňa „PD…“.
        </p>
        <p className="mt-3">
          Keď vám žiadny vzor nesedí, vyberte <strong>Vlastná šablóna…</strong> a napíšte si číslo
          tak, ako ho chcete mať — aj s medzerami či vlastným textom. Doplní sa len poradie, keď ho
          vynecháte (na koniec ako {"{NNNN}"}), a jednomiestne {"{N}"} sa rozšíri na dve číslice,
          aby po deviatich dokladoch nepretieklo; formulár to povie vopred. V šablóne sa dajú použiť
          tokeny <code>{"{YYYY}"}</code> rok, <code>{"{YY}"}</code> rok dvojčíslím,{" "}
          <code>{"{MM}"}</code> mesiac a <code>{"{NN}"}</code> až <code>{"{NNNNNN}"}</code> poradie,
          kde počet písmen N určuje počet číslic. Text okolo tokenov je predpona, napríklad{" "}
          <code>
            TT{"{YYYY}"}
            {"{NNN}"}
          </code>{" "}
          → <code>TT2026001</code>. Keď je v šablóne mesiac, poradie sa resetuje mesačne, inak ročne
          — obrazovka to pri každom rade ukáže aj s prvým číslom.
        </p>
        <p className="mt-3">
          Číslo sa neskladá počítaním riadkov, ale z radu — vďaka tomu nevznikne diera, keď sa
          doklad zmaže, a dve faktúry vystavené naraz nedostanú to isté číslo. Rad, z ktorého už
          doklady visia, sa <strong>zmazať nedá</strong>: dá sa len vypnúť, aby sa prestal ponúkať.
        </p>
        <p className="mt-3">
          Keď ste rady nikdy nenastavovali, nič sa nemení — pri prvom doklade sa rad založí presne z
          tvaru, ktorý ste mali dovtedy.
        </p>
        <p className="mt-3">
          Faktúry vystavené v telefóne bez signálu si číslo rezervujú dopredu. Keď taká faktúra
          dorazí neskôr, zapadne presne na svoje miesto.
        </p>
      </>
    ),
  },
  {
    id: "vzhlad",
    title: "Vzhľad faktúry",
    body: (
      <>
        <p>
          <strong>Nastavenia → Vzhľad faktúry</strong> mení PDF, ktoré vidí odberateľ:
        </p>
        <ul className="mt-3 list-disc space-y-1.5 pl-5">
          <li>
            <strong>Vzhľad dokladov</strong> — Klasický (čierno-biely), Moderný (jemná farba firmy,
            väčšia suma na úhradu) alebo Kompaktný (najmenej miesta, pre veľa položiek). Platí pre
            faktúry, zálohové faktúry, dobropisy, ponuky aj dodacie listy.
          </li>
          <li>
            <strong>Logo firmy</strong> — nahrá sa raz a je na každom doklade.
          </li>
          <li>
            <strong>Jazyk dokladov</strong> — predvolený jazyk nových dokladov. Prednosť má jazyk
            zvolený na doklade, potom jazyk odberateľa z adresára.
          </li>
          <li>
            <strong>Farba akcentu</strong> — čiary a nadpisy v doklade.
          </li>
          <li>
            <strong>Pätička dokladu</strong> — miesto na zápis v obchodnom registri, poznámku o
            prenesení daňovej povinnosti alebo poďakovanie.
          </li>
        </ul>
        <p className="mt-3">
          Zmena sa prejaví na novo vygenerovaných PDF. Doklad, ktorý už odišiel e-mailom, sa spätne
          neprekresľuje.
        </p>
      </>
    ),
  },
  {
    id: "email",
    title: "E-mailové šablóny",
    body: (
      <>
        <p>
          <strong>Nastavenia → E-mailové šablóny</strong> určujú, čo príde odberateľovi spolu s PDF
          — zvlášť pre faktúru, ponuku aj upomienku. Do textu sa dajú vložiť premenné (číslo
          dokladu, suma, splatnosť), takže sa nič neprepisuje ručne.
        </p>
        <p className="mt-3">
          V časti <strong>Šablóny pre odosielanie dokladov</strong> si založíte ľubovoľný počet
          šablón — každá pre typ dokladu (všetky faktúry, faktúra, zálohová, daňový doklad k platbe,
          dobropis, ťarchopis, upomienka, cenová ponuka) a jazyk (SK, CZ, DE, EN, HU). Premenné sa
          píšu v hranatých zátvorkách: <code>[TYP_FAKTURY]</code>, <code>[CISLO_FAKTURY]</code>,{" "}
          <code>[SUMA]</code>, <code>[SPLATNOST]</code>, <code>[DATUM_VYSTAVENIA]</code>,{" "}
          <code>[VS]</code>, <code>[ODBERATEL]</code>, <code>[FIRMA]</code>, <code>[IBAN]</code>,{" "}
          <code>[CISLO_OBJEDNAVKY]</code>. Pri odoslaní sa vyberie šablóna, ktorá na doklad sedí
          najlepšie (presný typ má prednosť pred „všetkými faktúrami“, presný jazyk pred „všetkými
          jazykmi“); v okne odoslania ju môžete zmeniť. Keď žiadna nesedí, použije sa základný text
          vyššie.
        </p>
        <p className="mt-3">
          <strong>Meno odosielateľa</strong> a <strong>Odpovedať na (Reply-To)</strong> sa nastavujú
          pri údajoch firmy. Odosiela sa z adresy Faktera, ale odpoveď príde vám — to je dôvod,
          prečo Reply-To netreba nechať prázdne.
        </p>
        <p className="mt-3">
          <strong>Odosielanie z vlastnej adresy.</strong> V <em>Nastavenia → Firma</em> nastavíte
          vlastný SMTP server (Gmail, Microsoft 365, WebSupport, Seznam či server vašej domény).
          Faktúry, upomienky, cenové ponuky, samofaktúry a podklady pre účtovníka potom prídu z
          vašej adresy, napr. faktury@vasafirma.sk. Nastaviť to môže majiteľ alebo admin firmy; po
          uložení príde skúšobný mail a zapne sa len vtedy, keď prejde. Heslo je uložené zašifrované
          — pri Gmaile a Microsoft 365 použite heslo aplikácie. Keby váš server niekedy zlyhal, mail
          odíde cez Faktero a chyba sa ukáže pri nastavení.
        </p>
      </>
    ),
  },
  {
    id: "odoslane-maily",
    title: "Odoslané e-maily",
    body: (
      <>
        <p>
          <strong>Nastavenia → Odoslané e-maily</strong> ukazujú, koľko e-mailov Faktero poslalo v
          mene firmy a komu: faktúry a dobropisy, upomienky, cenové ponuky, samofaktúry, predĺženie
          splatnosti, podklady účtovníkovi, žiadosti o schválenie aj pozvánky do firmy. Obdobie si
          vyberiete — tento mesiac, minulý mesiac, tento rok alebo vlastné od – do.
        </p>
        <ul className="mt-3 list-disc space-y-1.5 pl-5">
          <li>
            <strong>Súhrn</strong> — počet odoslaných e-mailov, rôznych adresátov, neodoslaných
            (poštová služba e-mail odmietla) a zastavených strážcom odosielania.
          </li>
          <li>
            <strong>Podľa druhu a podľa adresátov</strong> — koľko čoho odišlo, komu koľko a kedy
            naposledy; pri adrese je aj odberateľ z dokladu. Vidno aj to, kto e-maily odosielal a čo
            odišlo automaticky (upomienky, API, appka).
          </li>
          <li>
            <strong>Posledné odoslania</strong> — každý e-mail s odkazom na faktúru, ponuku či
            samofaktúru, so stavom a dôvodom chyby. Celý zoznam za obdobie stiahnete tlačidlom{" "}
            <strong>CSV</strong> (otvorí ho Excel).
          </li>
          <li>
            <strong>Strop odosielania</strong> — koľko adresátov firma oslovila za posledných 24
            hodín a koľko jej strážca dovolí (bežne 200 rôznych adresátov za deň, 20 na jeden
            e-mail; nová firma prvých 7 dní menej). Ak potrebujete viac, napíšte na
            podpora@faktero.sk.
          </li>
        </ul>
        <p className="mt-3">
          Stránku vidí majiteľ, administrátor a účtovník — sú v nej adresy všetkých odberateľov.
          Úplná evidencia všetkých e-mailov je od 17. 10. 2026; za staršie obdobie sú v súhrne len
          faktúry (od 31. 7. 2026), upomienky a cenové ponuky.
        </p>
      </>
    ),
  },
  {
    id: "eshop",
    title: "Shoptet a Zásielkovňa",
    body: (
      <>
        <p>
          V <strong>Nastavenia → E-shop a doprava</strong> pripojíte Shoptet a Zásielkovňu. Nastaviť
          to môže majiteľ alebo admin firmy; tokeny a heslá sú uložené zašifrované.
        </p>
        <p className="mt-3">
          <strong>Shoptet</strong> — súkromný API token (Shoptet tarif Premium, v administrácii
          Prepojenia → API partneri; stačí skupina Objednávky na čítanie). Potom sa na tej istej
          stránke načítajú objednávky za zvolené obdobie a z vybraných vystavíte faktúry: odberateľ
          s IČO a IČ DPH, položky, doprava a zľavy so sumami presne z obchodu, číslo objednávky na
          faktúre. Zaplatená objednávka sa označí ako uhradená, dobierka má splatnosť v deň
          vystavenia. Tá istá objednávka faktúru druhýkrát nedostane.
        </p>
        <p className="mt-3">
          <strong>Zásielkovňa</strong> — API heslo z klientskej sekcie Zásielkovne. Na detaile
          faktúry je potom tlačidlo <em>Poslať cez Zásielkovňu</em>: výdajné miesto vyberiete na
          mape (alebo zadáte id dopravcu pri doručení na adresu), hmotnosť a dobierku vo výške
          faktúry. Štítok stiahnete ako PDF a stav zásielky si viete kedykoľvek obnoviť. Vybrané
          dobierky nahráte z exportu faktúr Packety v{" "}
          <em>Účtovníctvo → Konvertory, záložka Platobná brána → Pohoda</em>.
        </p>
      </>
    ),
  },
  {
    id: "produkty",
    title: "Fakturácia, kniha jázd, alebo oboje",
    body: (
      <>
        <p>
          V <strong>Nastaveniach účtu</strong> sa prepína, čo v aplikácii vidíte: fakturačný systém,
          knihu jázd, alebo oboje. Voľba mení celé menu — kto vedie len jazdy, nemá dôvod pozerať sa
          na faktúry.
        </p>
        <p className="mt-3">
          Prepnúť sa dá kedykoľvek a o dáta sa tým nepríde. Ceny sú na{" "}
          <Link to="/cennik" className="text-primary underline">
            cenníku
          </Link>
          .
        </p>
      </>
    ),
  },
  {
    id: "kto",
    title: "Kto smie nastavenia meniť",
    body: (
      <>
        <p>
          Údaje firmy, vzhľad dokladu a číslovanie mení{" "}
          <strong>majiteľ, administrátor a účtovník</strong>. Účtovník má k firme plné práva ako
          administrátor; zamestnanec do nastavení firmy, bankových účtov ani API kľúčov nevidí.
        </p>
        <p className="mt-3">
          Podrobne je to v manuáli{" "}
          <Link to="/pomoc/role" className="text-primary underline">
            Role a prístupy
          </Link>
          .
        </p>
      </>
    ),
  },
  {
    id: "dph-nastavenie",
    title: "Postavenie k DPH",
    body: (
      <>
        <p>
          V údajoch firmy sa zaškrtáva <strong>Firma je platiteľ DPH</strong> a vyberá typ
          registrácie — § 4, § 4b alebo § 5 pre platiteľa, § 7, § 7a alebo bez registrácie pre
          ostatných. Pri vyhľadaní podľa IČO sa typ registrácie vyplní zo zoznamu Finančnej správy
          (českej firme z Registra plátců DPH).
        </p>
        <p>
          Pod výberom je <strong>Overenie v registri DPH</strong>: kedy a čo register naposledy
          povedal a história registrácie. Zapnuté{" "}
          <strong>Automaticky overovať platiteľstvo DPH</strong> overuje firmu raz denne a po zmene
          IČO alebo IČ DPH. Prázdny režim DPH sa doplní sám, vyplnený sa nikdy neprepíše — keď s
          registrom nesedí, ukáže sa upozornenie s tlačidlom <strong>Prevziať z registra</strong> a
          ozve sa zvonček. Zvonček hlási aj novú registráciu, jej zrušenie a dôvody na zrušenie,
          ktoré zverejnila Finančná správa. Keď register firmu nevedie, prevzatie IČ DPH z firmy
          vymaže — okno to povie vopred a predošlé číslo ostane v histórii registrácie.
        </p>
        <p>
          Voľba rozhoduje o tom, či sa v dokladoch ponúkajú sadzby DPH a aká veta pribudne na
          faktúru. Podrobnosti sú v <Link to="/pomoc/dph">manuáli k DPH</Link>.
        </p>
      </>
    ),
  },
  {
    id: "bankove-ucty",
    title: "Bankové účty firmy",
    body: (
      <>
        <p>
          Účtov môže byť viac — jeden je predvolený a pri vystavovaní faktúry sa dá prehodiť.
          Faktúra si vybraný účet zapamätá, takže neskoršia zmena predvoleného účtu staré doklady
          neprepíše.
        </p>
        <p>
          Účty, ktoré máte pripojené v <Link to="/bankove-ucty">Banke</Link>, sa medzi bankové účty
          firmy pridajú <strong>samy</strong> — netreba ich prepisovať. V zozname majú štítok{" "}
          <strong>pripojený v Banke</strong>. Keď banku odpojíte, účet ostane medzi účtami firmy, kým
          ho nezmažete.
        </p>
      </>
    ),
  },
  {
    id: "testovacia-firma",
    title: "Testovacia firma",
    body: (
      <>
        <p>
          Každá firma má vo Fakteri aj svoju <strong>testovaciu kópiu</strong> s názvom{" "}
          <strong>Test – názov vašej firmy</strong>. Vznikne automaticky, nič nezakladáte. Slúži na
          skúšanie: faktúru, doklad, nastavenie alebo novú funkciu si v nej vyskúšate naostro a na
          skutočnú firmu to nemá žiadny vplyv. Predplatné testovacej firmy je zadarmo.
        </p>
        <ul>
          <li>
            <strong>Kto ju vidí:</strong> všetci členovia skutočnej firmy, s rovnakými rolami.
            Prepnete sa na ňu v prepínači firiem — je hneď pod skutočnou firmou so štítkom{" "}
            <strong>Testovacia</strong>. Členov testovacej firmy nespravujete zvlášť; pridáte či
            odoberiete ich v skutočnej firme.
          </li>
          <li>
            <strong>Nič sa neodosiela.</strong> Z testovacej firmy neodídu e-maily (odoslanie
            ukáže len náhľad), eFaktúry, webhooky ani platby, nesťahujú sa pohyby z bánk a Pohoda si
            z nej doklady nevezme. Akcia, ktorá by išla mimo Faktera, sa nevykoná a Faktero to
            oznámi.
          </li>
          <li>
            <strong>Údaje:</strong> firma má rovnaké nastavenia ako skutočná, ale bez IČO, loga a
            pečiatky a s <strong>vymysleným IBAN-om</strong> SK31 1200 0000 1987 4263 7541. Platobný
            QR kód aj PAYME na faktúre si tak vyskúšate, no nikto nezaplatí na skutočný účet firmy.
          </li>
          <li>
            Každé PDF z testovacej firmy má cez stranu veľký vodoznak <strong>TEST</strong>, aby si
            ho nikto nepomýlil so skutočným dokladom. Na každej stránke je navyše výrazný pás
            „Testovacia firma — nič sa neodosiela“ s tlačidlom na prepnutie späť do skutočnej firmy.
          </li>
        </ul>
        <p>
          Keď chcete začať odznova, otvorte v testovacej firme <Link to="/firma">Firma</Link> a
          kliknite na <strong>Vymazať údaje testovacej firmy</strong>. Zmažú sa doklady, kontakty,
          súbory aj nastavenia a firma sa založí znova podľa skutočnej firmy, s jej členmi. Skutočnej
          firmy sa to nedotkne. Tlačidlo vidí majiteľ, administrátor a účtovník. Samostatne sa
          testovacia firma zmazať nedá — zmaže sa spolu so skutočnou.
        </p>
      </>
    ),
  },
];

function Page() {
  return (
    <PrelozenyManual
      category="Pomoc · Nastavenia"
      title="Nastavenia firmy"
      intro={
        <p>
          Štyri obrazovky, ktoré sa oplatí prejsť hneď na začiatku: údaje firmy, číslovanie, vzhľad
          faktúry a e-mailové šablóny. Nastavia sa raz a potom už do nich nikto nechodí.
        </p>
      }
      sections={SEKCIE}
    />
  );
}
