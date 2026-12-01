import { createFileRoute, Link } from "@tanstack/react-router";
import { preloz } from "@/lib/i18n/jazyk";
import type { HelpSection } from "@/components/faktero/HelpArticle";
import { PrelozenyManual } from "@/lib/i18n/prelozStrom";
import { VideoNavodPlayer } from "@/components/faktero/VideoNavodPlayer";
import { videoJsonLd, videoNavod } from "@/lib/faktero/video-navody";

const VIDEO_PRVA_FAKTURA = videoNavod("vytvorenie-prvej-faktury");
const VIDEO_UHRADENA = videoNavod("oznacenie-uhradenej-faktury");

export const Route = createFileRoute("/pomoc/faktury")({
  head: ({ match }) => ({
    meta: [
      { title: preloz(match.context.jazyk, "Pomoc — Faktúry — Faktero") },
      {
        name: "description",
        content: preloz(
          match.context.jazyk,
          "Ako vytvoriť, vygenerovať PDF, odoslať a označiť faktúru za uhradenú vo Faktere.",
        ),
      },
      { property: "og:title", content: preloz(match.context.jazyk, "Pomoc — Faktúry — Faktero") },
      {
        property: "og:description",
        content: preloz(match.context.jazyk, "Návod na vystavovanie a správu faktúr vo Faktere."),
      },
      { property: "og:url", content: "https://www.faktero.sk/pomoc/faktury" },
    ],
    links: [{ rel: "canonical", href: "https://www.faktero.sk/pomoc/faktury" }],
    scripts: [VIDEO_PRVA_FAKTURA, VIDEO_UHRADENA]
      .filter((v) => v !== undefined)
      .map((v) => ({ type: "application/ld+json", children: JSON.stringify(videoJsonLd(v)) })),
  }),
  component: Page,
});

const sections: HelpSection[] = [
  {
    id: "vytvorenie",
    title: "Ako vytvoriť faktúru",
    body: (
      <>
        {VIDEO_PRVA_FAKTURA && (
          <VideoNavodPlayer video={VIDEO_PRVA_FAKTURA} className="not-prose mb-5" />
        )}
        <ol>
          <li>
            V ľavom menu otvorte <strong>Fakturácia → Nová faktúra</strong> (alebo hore vpravo{" "}
            <strong>Vytvoriť → Nová faktúra</strong>).
          </li>
          <li>
            V poli <strong>Odberateľ</strong> začnite písať názov alebo IČO a vyberte firmu zo
            zoznamu. Nového odberateľa pridáte tlačidlom <strong>Vytvoriť nového odberateľa</strong>
            .
          </li>
          <li>
            Dátum vystavenia a dodania sa vyplní sám. Splatnosť nastavíte jedným klikom na{" "}
            <strong>7d</strong>, <strong>14d</strong> alebo <strong>30d</strong> — tlačidlá sú
            vpravo pri popise poľa Splatnosť — alebo počtom dní v políčku vedľa dátumu. Jazyk
            faktúry prepnete hore vedľa nadpisu.
          </li>
          <li>
            <strong>Text nad položkami</strong> je predvyplnený („Fakturujeme Vám“, pri faktúre v
            cudzom jazyku v jeho jazyku) — doplňte, čo sa fakturuje (napríklad „Fakturujeme Vám
            nájomné za september 2026 podľa zmluvy č. 4/2021“). Je povinný a vytlačí sa nad tabuľkou
            položiek.
          </li>
          <li>
            Pridajte položky — ručne (názov, množstvo, cena, sadzba DPH) alebo cez{" "}
            <strong>Z katalógu</strong>. Sumu bez DPH, DPH aj sumu na úhradu Faktero prepočíta hneď.{" "}
            <strong>Položky povinné nie sú</strong>: doklad môže znieť len na text nad nimi. Riadok,
            ktorý má sumu, ale nemá názov, faktúru nepustí — aby sa suma ticho nestratila.
          </li>
          <li>
            Kliknite na <strong>Vystaviť faktúru</strong>. Otvorí sa detail faktúry, odkiaľ ju
            odošlete e-mailom alebo vygenerujete PDF. Tlačidlá{" "}
            <strong>Vystaviť a stiahnuť PDF</strong> a <strong>Vystaviť a odoslať e-mailom</strong>{" "}
            to urobia hneď po vystavení.
          </li>
        </ol>
        <p>
          Číslovanie sa generuje automaticky podľa nastavenej rady vo firme. Číslo, ktoré faktúra
          dostane, vidíte hore v karte <strong>Základné údaje</strong> (napríklad „FA20260004 ·
          pridelí sa pri uložení“); rad zmeníte v poli <strong>Číselný rad</strong>, kde je aj odkaz
          na <Link to="/ciselne-rady">Číselné rady</Link>.
        </p>
        <p>
          Pod základnými údajmi sú len odkazy, ktoré pre daný druh dokladu dávajú zmysel:{" "}
          <strong>Načítať položky z dokladu</strong> a pri bežnej faktúre{" "}
          <strong>Pridať zálohovú faktúru</strong> (odpočet zálohy). Dobropis a ťarchopis majú
          namiesto toho väzbu na opravovanú faktúru.
        </p>
        <p>
          Ten istý odpočet zálohy pridáte aj priamo pod položkami cez{" "}
          <strong>Pridať uhradenú zálohu</strong> (ponúknu sa zálohové faktúry vybraného
          odberateľa). Tam je aj voľba <strong>Táto faktúra slúži zároveň ako dodací list</strong> —
          PDF potom nesie nadpis „Faktúra – dodací list“ a dole podpisy Odovzdal a Prevzal. Pečiatku
          a podpis zapnete či vypnete pre jednu faktúru v Platobných údajoch, predvolený text nad
          položkami nastavíte vo Vzhľade faktúry.
        </p>
        <p>
          Zbalená časť <strong>Účtovné nastavenia</strong> na konci formulára má dátum daňovej
          povinnosti, typ platby, účtovnú položku (predkontáciu), členenie DPH a KV DPH. Prázdne
          pole znamená predvolené — kód z pravidla automatického účtovania, inak z nastavení firmy — takže
          účtovník faktúru po vystavení nemusí otvárať zvlášť.
        </p>
      </>
    ),
  },
  {
    id: "zoznam",
    title: "Zoznam faktúr — filtre a hromadné akcie",
    body: (
      <>
        <p>
          V <Link to="/faktury">zozname faktúr</Link> má každá faktúra dátum vystavenia, dodania aj
          splatnosti. Vo filtroch zvolíte <strong>Obdobie</strong> podľa dátumu vystavenia, dodania
          alebo splatnosti a <strong>Export do účtovníctva</strong> — Exportované alebo
          Neexportované (čo ešte neodišlo do Pohody či iného programu).
        </p>
        <p>
          Zaškrtnuté faktúry odošlete naraz e-mailom alebo <strong>eFaktúrou</strong>, stiahnete ako
          ZIP či exportujete do účtovníctva. <strong>Hromadná akcia</strong> im naraz nastaví
          účtovnú položku, typ platby, členenie DPH a KV, poznámku, vlastný stav, štítky alebo
          úhradu (viac v <Link to="/pomoc/doklady">manuáli k dokladom</Link>) a súčtová lišta pod
          zoznamom ukáže, koľko označené faktúry stoja s DPH aj bez DPH. Detail faktúry ukazuje
          vľavo náhľad PDF, vpravo údaje a akcie; šípkami <strong>Predošlý doklad</strong> a{" "}
          <strong>Ďalší doklad</strong> prejdete na susednú faktúru.
        </p>
        <p>
          Pod zoznamom je vždy <strong>Spolu za filter</strong> — základ dane, DPH a celková suma
          všetkých faktúr, ktoré zodpovedajú filtru (obdobie, stav, hľadanie), nielen tých na
          zobrazenej strane. Po označení faktúr ukáže to isté lišta výberu. Pri viacerých sadzbách
          DPH sú sumy rozpísané po sadzbách, rôzne meny sa nesčítavajú. Dobropis sa odpočítava,
          stornované faktúry sa nepočítajú a koncepty, zálohové faktúry a daňové doklady k platbe
          len vo svojej záložke.
        </p>
      </>
    ),
  },
  {
    id: "pdf",
    title: "Ako vygenerovať PDF",
    body: (
      <>
        <p>
          Na detaile faktúry kliknite na <strong>Vygenerovať PDF</strong>. Ak ešte neexistuje,
          Faktero ho vytvorí automaticky a uloží do priloženého úložiska.
        </p>
        <p>
          PDF obsahuje vaše logo, IBAN, variabilný symbol a{" "}
          <strong>QR kód na platbu prevodom</strong>. Zákazník ho naskenuje v mobilnom bankovníctve
          a nemusí prepisovať čísla.
        </p>
      </>
    ),
  },
  {
    id: "email",
    title: "Ako odoslať faktúru e-mailom",
    body: (
      <>
        <ol>
          <li>
            Na detaile faktúry kliknite na <strong>Odoslať e-mailom</strong>.
          </li>
          <li>Upravte predmet a sprievodnú správu (môžete použiť šablónu z nastavení firmy).</li>
          <li>Faktero priloží PDF a odošle správu cez Resend.</li>
          <li>
            Keď má doklad <strong>prílohy</strong>, pribudne voľba{" "}
            <em>Odoslať aj prílohy dokladu</em> — pôjdu v tom istom maile ako faktúra.
          </li>
        </ol>
        <p>
          V PDF je aj <strong>QR kód na platbu</strong>, takže zákazník nemusí prepisovať IBAN ani
          variabilný symbol — naskenuje ho v mobilnom bankovníctve.
        </p>
        <p>
          Pri <strong>prvom odoslaní</strong> faktúry so starším dátumom vystavenia (e-mailom aj
          eFaktúrou) Faktero upozorní a ponúkne{" "}
          <strong>Zmeniť dátum vystavenia na dnes a odoslať</strong> — splatnosť sa posunie o
          rovnaký počet dní, dátum dodania aj číslo faktúry ostávajú. Keď faktúru vystavujete
          zámerne so starším dátumom (napríklad za minulý mesiac), zvoľte{" "}
          <strong>Odoslať s dátumom</strong> a odíde s pôvodným dátumom. Faktúra z uzamknutého
          obdobia alebo už vyvezená do účtovníctva sa dá odoslať len s pôvodným dátumom.
        </p>
      </>
    ),
  },
  {
    id: "prilohy",
    title: "Prílohy k faktúre",
    body: (
      <>
        <p>
          K faktúre sa dá priložiť, čo k nej patrí — <strong>podpísaný dodací list</strong>, zmluva,
          výkaz prác, fotka z montáže. Na detaile dokladu je karta <strong>Prílohy</strong>: súbory
          sa pridajú tlačidlom alebo ich stačí pretiahnuť myšou.
        </p>
        <p>
          Berieme PDF, fotky (JPG, PNG, HEIC, WEBP), tabuľky a dokumenty (XLSX, XLS, DOCX, DOC, ODS,
          ODT), ďalej TXT, CSV, XML a ZIP. Jeden súbor môže mať <strong>najviac 15 MB</strong> a na
          doklad sa zmestí <strong>10 príloh</strong>.
        </p>
        <p>
          Pri odosielaní faktúry mailom sa zobrazí voľba <em>Odoslať aj prílohy dokladu</em>. Keby
          sa všetko do jedného mailu nezmestilo, Faktero povie, ktoré súbory vynechalo — tie sa dajú
          poslať zvlášť.
        </p>
        <p>
          Prílohy vidí každý, kto má prístup k faktúram; pri{" "}
          <Link to="/pomoc/role">vlastnom prístupe</Link> platí právo na oblasť Faktúry. Zo
          stornovaného dokladu sa už pridávať ani mazať nedajú.
        </p>
      </>
    ),
  },
  {
    id: "uhradena",
    title: "Ako označiť faktúru ako uhradenú",
    body: (
      <>
        {VIDEO_UHRADENA && <VideoNavodPlayer video={VIDEO_UHRADENA} className="not-prose mb-5" />}
        <p>Existujú tri spôsoby:</p>
        <ul>
          <li>
            <strong>Sama z banky:</strong> keď je banka pripojená, platba sa spáruje podľa
            variabilného symbolu a sumy a faktúra sa označí za uhradenú (
            <Link to="/pomoc/banka">párovanie úhrad</Link>).
          </li>
          <li>
            <strong>Z bankového výpisu:</strong> nahratý výpis sa spáruje rovnako ako živé
            transakcie.
          </li>
          <li>
            <strong>Manuálne:</strong> na detaile faktúry otvorte menu <em>…</em> vpravo hore a
            vyberte <em>Označiť ako uhradenú</em>.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: "uhrada-od-zakaznika",
    title: "Ako od zákazníka dostať peniaze",
    body: (
      <>
        <p>
          Faktúra ide zákazníkovi s{" "}
          <strong>IBAN-om, variabilným symbolom a QR kódom na platbu</strong>, takže si ju v
          mobilnom bankovníctve naskenuje a neprepisuje čísla ručne.
        </p>
        <p>
          Keď peniaze prídu, <Link to="/bankove-ucty/transakcie">párovanie úhrad z banky</Link>{" "}
          faktúru označí za uhradenú samo — netreba to preklikávať. Ak platba dorazila inak
          (hotovosť, iný účet), označíte ju ručne na detaile faktúry.
        </p>
        <p>
          <strong>Platby kartou pre vašich zákazníkov Faktero neponúka.</strong> Aby firma mohla
          prijímať karty pod vlastným účtom, potrebuje poskytovateľ platobnej brány zmluvu, ktorá to
          na spoločnej doméne umožňuje — kým ju nemáme, funkciu nesľubujeme. Netýka sa to platenia{" "}
          <Link to="/pomoc/predplatne">predplatného za Faktero</Link>, to cez bránu funguje bežne.
        </p>
      </>
    ),
  },
  {
    id: "zalohove",
    title: "Zálohové faktúry (proforma)",
    body: (
      <>
        <p>
          Zálohová faktúra je <strong>výzva na zaplatenie preddavku</strong>, nie daňový doklad.
          Vystavíte ju v <Link to="/zalohove">Vydané zálohové faktúry → Nová zálohová faktúra</Link>.
        </p>
        <p>
          Má <strong>vlastnú číselnú radu</strong> (<code>ZF…</code>), aby v rade riadnych faktúr
          nevznikali diery. Do <strong>obratu ani do DPH</strong> sa nepočíta — plnenie nastáva až
          riadnou faktúrou.
        </p>
        <p>
          Keď zákazník zálohu zaplatí, vystavíte <strong>riadnu faktúru</strong> a v nej zálohu
          odpočítate: v novej faktúre je na to voľba <em>Pridať zálohovú faktúru</em>. Zaplatená
          časť sa odráta, takže zákazník doplatí len rozdiel a tá istá suma nie je vo výnosoch
          dvakrát. V zozname zálohových faktúr potom vidno, ktoré sú už zúčtované.
        </p>
        <p>
          <strong>Nemusíte si pamätať, že záloha existuje.</strong> Keď na faktúre vyberiete
          odberateľa, ktorý má zaplatenú a ešte nezúčtovanú zálohu, Faktero to napíše nad položkami
          a jedným tlačidlom ju odpočíta. Bez odpočtu by zákazník to isté plnenie zaplatil
          druhýkrát.
        </p>
        <p>
          Na jednej faktúre môže byť <strong>aj viac záloh</strong> — pri etapovej dodávke sa
          pripoja postupne a doklad ukáže každú zvlášť aj ich súčet. Každá záloha sa dá minúť len
          raz; keď z nej odpočítate len časť, zvyšok sa ponúkne pri ďalšej faktúre.
        </p>
      </>
    ),
  },
  {
    id: "dobropis",
    title: "Dobropis",
    body: (
      <>
        <p>
          Na detaile vystavenej faktúry kliknite na <strong>Vystaviť dobropis</strong>. Otvorí sa
          nový doklad typu Dobropis s rovnakým odberateľom, menou a režimom DPH, s väzbou na pôvodnú
          faktúru a s jej položkami.
        </p>
        <p>
          Nechajte len to, čo sa vracia alebo zľavuje — ostatné riadky zmažte, prípadne upravte
          množstvo či cenu. Množstvá a ceny zadávajte <strong>kladne</strong> — že ide o zníženie,
          hovorí typ dokladu a mínus doplní Faktero samo pri uložení. Aj na PDF a v zozname
          dobropisov sú sumy kladné. Na PDF je číslo opravovanej faktúry a v Pohode aj vo výkazoch
          k DPH sa oba doklady spárujú.
        </p>
        <p>
          Alebo v zozname{" "}
          <Link to="/faktury" search={{ type: "credit" } as any}>
            Dobropisy
          </Link>{" "}
          tlačidlom <strong>Vystaviť dobropis</strong>. V rámčeku <em>Opravovaná faktúra</em>{" "}
          zadajte jej <strong>číslo alebo variabilný symbol</strong> a kliknite na Priradiť (prázdny
          dobropis si rovno vezme jej položky), alebo ju vyberte zo zoznamu. Keď väzbu
          nevyplníte, vznikne <strong>samostatný dobropis</strong> — napríklad zľava za celé
          obdobie.
        </p>
      </>
    ),
  },
  {
    id: "tarchopis",
    title: "Ťarchopis — dodatočné zvýšenie ceny",
    body: (
      <>
        <p>
          Keď sa po vystavení faktúry cena <strong>zvýši</strong> (doúčtovanie, chyba v cene,
          dohodnutý príplatok), vystavte ťarchopis: na detaile faktúry tlačidlo{" "}
          <strong>Vystaviť ťarchopis</strong>. Otvorí sa doklad s rovnakým odberateľom, menou a
          režimom DPH a s väzbou na pôvodnú faktúru.
        </p>
        <p>
          Položky zadajte <strong>kladne</strong> — len o koľko sa cena zvyšuje, nie celú faktúru
          znova. Ťarchopis bez väzby na faktúru ani so zápornou sumou vystaviť nejde (to je
          dobropis).
        </p>
        <p>
          Na PDF je nadpis Ťarchopis a číslo opravovanej faktúry. Do priznania k DPH ide do r. 24 a
          25 so znamienkom plus, do kontrolného výkazu do časti C.1, do Pohody ako „vydaný
          ťarchopis“ spárovaný s pôvodnou faktúrou a do eFaktúry ako doklad 383. Sklad sa ním
          nehýbe. Ťarchopis sa platí ako bežná faktúra.
        </p>
      </>
    ),
  },
  {
    id: "zauctovanie",
    title: "Zaúčtovanie vystavenej faktúry pre Pohodu",
    body: (
      <>
        <p>
          Na detaile vystavenej faktúry je časť <strong>Zaúčtovanie</strong>: predkontácia (napr.{" "}
          <code>3Fv</code>), členenie DPH, členenie kontrolného výkazu, stredisko, činnosť a interná
          poznámka pre účtovníčku. Kódy sa vyberajú z{" "}
          <Link to="/uctovnictvo/predkontacie">číselníka predkontácií</Link>; prázdne pole znamená
          predvolený kód pre vydané faktúry, zálohy či dobropisy z toho istého číselníka.
        </p>
        <p>
          Keď faktúra obsahuje rôzne plnenia (tovar aj služby), dá sa predkontácia a členenie zadať
          aj <strong>po položkách</strong>. Do Pohody potom každá položka ide so svojimi kódmi a
          hlavička dostane kód prvej položky (alebo predkontáciu nastavenú pre rozúčtované doklady).
        </p>
        <p>
          Viac faktúr naraz zaúčtujete v <Link to="/faktury">zozname faktúr</Link>: označte ich a
          kliknite na <strong>Zaúčtovať</strong>. Zaúčtovaná faktúra má v zozname značku{" "}
          <em>Zaúčtovaná</em>. Na detaile sa dá rovno <strong>stiahnuť XML pre Pohodu</strong>,
          alebo ju odovzdanú <strong>vrátiť z Pohody</strong> na opravu — v Pohode ju predtým
          zmažte.
        </p>
        <p>
          Do Pohody ide aj text nad položkami faktúry a popis položiek, zľavy, spôsob úhrady a
          bankový účet — ten ako skratka účtu v Pohode, ktorú zadáte v{" "}
          <Link to="/uctovnictvo/pohoda">Účtovníctvo → Prepojenie s Pohodou</Link> (pole{" "}
          <em>Bankový účet v Pohode</em>, napr. <code>TB</code>). Pri viacerých účtoch zadáte
          skratku pri každom účte vo <Link to="/firma">Firma → Bankové účty</Link> a faktúra pôjde
          so skratkou účtu, na ktorý sa má platiť.
        </p>
      </>
    ),
  },
  {
    id: "doklad-k-platbe",
    title: "Daňový doklad k prijatej platbe",
    body: (
      <>
        <p>
          Ak ste <strong>platiteľ DPH</strong>, prijatím zálohy vám vzniká daňová povinnosť — ešte
          pred dodaním. Do 15 dní od pripísania peňazí musíte vystaviť{" "}
          <strong>daňový doklad k prijatej platbe</strong>; samotná zálohová faktúra na to nestačí,
          tá daňový doklad nie je.
        </p>
        <p>
          Otvorte zaplatenú zálohovú faktúru a kliknite na <strong>Vystaviť daňový doklad</strong>.
          Doklad prevezme jej položky a sadzby, dátumom dodania je{" "}
          <strong>deň prijatia platby</strong> a dostane vlastnú radu čísel (<code>DDP…</code>). Kým
          záloha nie je uhradená, tlačidlo sa neponúka — nie je z čoho daň priznať.
        </p>
        <p>
          Daň sa tak prizná v období, keď peniaze prišli. Na <strong>vyúčtovacej faktúre</strong> sa
          už tá istá daň druhýkrát nepočíta: Faktero si zdanenú zálohu odpočíta po sadzbách, takže v{" "}
          <Link to="/uctovnictvo/vykazy">priznaní a kontrolnom výkaze</Link> ostane len rozdiel. Do
          obratu doklad k platbe nevstupuje — výnosom je až dodanie.
        </p>
        <p>
          Pri <strong>čiastočnej platbe</strong> zadáte prijatú sumu a položky sa rozpočítajú
          rovnakým pomerom, aby sedel rozpis po sadzbách. Ku každej zálohe patrí jeden doklad.
        </p>
      </>
    ),
  },
  {
    id: "starsie-sadzby",
    title: "Historické sadzby DPH",
    body: (
      <>
        <p>
          Vo výbere sadzby je pod platnými sadzbami skupina <strong>Historické sadzby</strong> —
          posledné tri, ktoré už neplatia, aj s rokom, do ktorého platili (na Slovensku 20 % a 10 %
          do roku 2024).
        </p>
        <p>
          Hodí sa, keď vystavujete faktúru k <strong>zálohovej faktúre z minulého roka</strong>,
          robíte <strong>dobropis k starej dodávke</strong> alebo opravujete doklad spred zmeny
          zákona — plnenie vtedy podliehalo inej sadzbe a doklad ju musí niesť.
        </p>
        <p>
          Sú zámerne zvlášť, aby si ich nikto nevybral omylom namiesto dnešných. Pri predaji
          spotrebiteľovi v EÚ (OSS) sa neponúkajú — tam rozhodujú sadzby štátu zákazníka.
        </p>
      </>
    ),
  },
  {
    id: "predlzenie-splatnosti",
    title: "Predĺženie splatnosti",
    body: (
      <>
        <p>
          Keď sa s odberateľom dohodnete na neskoršej úhrade, na detaile faktúry kliknite na{" "}
          <em>Predĺžiť splatnosť</em>, zadajte nový dátum a dohodu (napríklad „e-mail zo 6. 10.“).
          Faktero si pôvodnú splatnosť zapamätá — na faktúre aj v zozname uvidíte „predĺžená,
          pôvodne …“. Upomienky a „po splatnosti“ sa riadia novým dátumom. To isté funguje pri
          prijatých faktúrach.
        </p>
        <p>
          Faktúru odoslanú cez <strong>eFaktúru</strong> Peppol zmeniť nevie — predĺženie je dohoda,
          nie oprava faktúry, opravný doklad sa nevystavuje. Pri predĺžení preto môžete odberateľovi
          poslať e-mail s potvrdením novej splatnosti.
        </p>
        <p>
          Lehoty DPH sa počítajú od <strong>pôvodnej</strong> splatnosti dohodnutej pri vzniku
          záväzku — 150 dní na opravu podľa § 25a aj 101 dní na povinnú opravu odpočtu podľa § 53b.
          Pôvodnú splatnosť chráni aj zámok uzavretého obdobia; predĺžiť ju môžete aj na faktúre zo
          zamknutého obdobia.
        </p>
      </>
    ),
  },
  {
    id: "odoslane-upomienky",
    title: "Odoslané upomienky",
    body: (
      <>
        <p>
          Zoznam všetkých e-mailov upomienok nájdete v{" "}
          <strong>Fakturácia → Odoslané upomienky</strong>. Hore vidíte, koľko e-mailov odišlo,
          koľkým klientom a ku koľkým faktúram a koľko sa odoslať nepodarilo. Pri každej upomienke
          je dátum a čas, klient, e-mail, faktúra, stupeň, či ju poslal Faktero automaticky alebo
          niekto ručne, a pri chybe aj jej dôvod.
        </p>
        <p>
          Zoznam sa dá filtrovať podľa obdobia, klienta a stavu, prepnúť na pohľad{" "}
          <em>Podľa klienta</em> a stiahnuť do Excelu. Kedy majú automatické upomienky odchádzať,
          nastavíte v <em>Nastavenia → Firma</em>.
        </p>
      </>
    ),
  },
  {
    id: "odberatel-zmenit",
    title: "Zmena odberateľa na vystavenej faktúre",
    body: (
      <>
        <p>
          Pri odberateľovi v detaile faktúry je odkaz <strong>Zmeniť</strong> (alebo{" "}
          <strong>Opraviť faktúru</strong>). V sekcii <em>Odberateľ</em> vyberiete iného z adresára
          — jeho údaje sa na faktúru prevezmú celé — alebo opravíte údaje len na tomto doklade,
          napríklad preklep v adrese. Adresár sa tým nemení. Kým neuložíte, ide sa vrátiť k
          pôvodnému odberateľovi.
        </p>
        <p>
          Faktero upozorní na to, čo zmena sama nevyrieši: pôvodný odberateľ mohol faktúru dostať
          (novému pošlite nové PDF), pri inej krajine treba skontrolovať DPH a prenesenie daňovej
          povinnosti a <strong>faktúru odoslanú cez eFaktúru</strong> má pôvodný odberateľ vo svojom
          systéme — tam je správny postup dobropis a nová faktúra. Zákazka pôvodného odberateľa sa z
          faktúry odoberie sama.
        </p>
      </>
    ),
  },
  {
    id: "cislo-opravit",
    title: "Oprava čísla faktúry",
    body: (
      <>
        <p>
          Preklep v čísle sa dá opraviť: otvorte <strong>Opraviť faktúru</strong> a prepíšte pole{" "}
          <strong>Číslo faktúry</strong>. Formulár hneď ukáže, z čoho na čo sa číslo mení.
        </p>
        <p>
          Faktúru s tým istým číslom mať dvakrát nemožno — Faktero to odmietne a povie, že číslo je
          obsadené. V období uzamknutom uzávierkou sa číslo meniť nedá, rovnako ako dátumy a sumy.
        </p>
        <p>
          Vedľa poľa je políčko <strong>Pokračovať v tomto číselnom rade</strong>. Zaškrtnuté
          znamená: odteraz číslujte takto. Z čísla sa odvodí tvar radu a poradie, takže keď
          prepíšete číslo na <code>FA-2026-100</code>, najbližšia faktúra dostane{" "}
          <code>FA-2026-101</code> — formulár to ukáže ešte pred uložením. Bez zaškrtnutia je oprava
          jednorazová a ďalšie doklady idú z pôvodného radu.
        </p>
        <p>
          Aby sa to dalo odvodiť, musí mať číslo na konci{" "}
          <strong>poradie aspoň o dvoch čísliciach</strong>. Z čísla ako „oprava-final2“ sa rad
          spraviť nedá — doklad sa uloží, ale číslovanie ostane pôvodné a Faktero to povie. Tvar aj
          poradie sa vždy dajú nastaviť ručne v <strong>Nastavenia → Číselné rady</strong>, kde je
          aj pole <em>Začať od poradia</em> — hodí sa pri prechode z iného programu.
        </p>
        <p>
          <strong>Variabilný symbol sa nemení sám.</strong> Býva zhodný s číslom, ale pod starým
          symbolom už mohla prísť platba — keď má sedieť s novým číslom, prepíšte ho tiež. Po oprave
          sa PDF zruší a pri ďalšom otvorení sa vygeneruje nanovo; odberateľovi, ktorý starý doklad
          dostal, pošlite nové.
        </p>
      </>
    ),
  },
  {
    id: "zlavy",
    title: "Zľavy na faktúre a v ponuke",
    body: (
      <>
        <p>
          Zľavu viete dať <strong>na jednotlivú položku</strong> aj <strong>na celý doklad</strong>.
          Obe fungujú rovnako na faktúre, zálohovej faktúre aj v cenovej ponuke.
        </p>
        <p>
          <strong>Zľava na položke</strong> sa zadáva do stĺpca <em>Zľava %</em> v riadku. Znižuje
          základ toho riadku, jednotková cena ostáva pôvodná — na PDF je pod názvom položky vidieť
          „Zľava 10 %“, takže odberateľ vie, z čoho ste zľavovali.
        </p>
        <p>
          <strong>Zľava na doklad</strong> je pri súčtoch. Prepínačom vedľa poľa si vyberiete{" "}
          <em>%</em> alebo menu dokladu, takže sa dá zadať aj pevná suma („dám to o 20 € lacnejšie“
          ). Rozpočíta sa pomerne medzi sadzby DPH, takže daň vyjde tak, ako keby ste sa na nižšej
          cene dohodli od začiatku. Na PDF sa ukáže medzisúčet, zľava a základ dane.
        </p>
        <p>
          Zľava nikdy nespraví doklad záporný — viac, než je základ, sa odpočítať nedá. Na vrátenie
          peňazí slúži dobropis.
        </p>
        <p>
          Zľavy prechádzajú <strong>z ponuky na faktúru</strong>, keď ponuku konvertujete, aj do
          exportov do účtovníctva (Pohoda, ISDOC, eFaktúra) a do výkazov k DPH — všade sa počíta so
          zníženým základom.
        </p>
        <p>
          Toto je iné než <em>zľava na karte odberateľa</em> a zľava cenovej skupiny: tie sa
          premietnu rovno do jednotkovej ceny cez cenník. Zľava na doklade sa počíta až z nej.
        </p>
      </>
    ),
  },
  {
    id: "jazyk",
    title: "Faktúra v cudzom jazyku",
    body: (
      <>
        <p>
          Doklad sa dá vystaviť v{" "}
          <strong>slovenčine, češtine, angličtine, nemčine alebo maďarčine</strong>. Jazyk vyberiete
          na faktúre v časti <em>Rozšírené nastavenia</em>, a keď ho nastavíte odberateľovi v jeho
          karte, predvolí sa na všetkých jeho ďalších faktúrach.
        </p>
        <p>
          Prekladajú sa <strong>popisky</strong> — nadpis dokladu, hlavičky stĺpcov, dátumy, spôsob
          úhrady, súčty a platobné údaje.{" "}
          <strong>Názvy položiek, poznámky a adresy ostávajú tak, ako ste ich napísali</strong>; tie
          Faktero neprekladá, lebo by menilo obsah dokladu.
        </p>
        <p>
          Sumy sa píšu podľa zvyklostí jazyka — Nemec číta <em>1.234,56</em>, Angličan{" "}
          <em>1,234.56</em>. Vety o prenose daňovej povinnosti sú preložené, ale odkaz na slovenský
          paragraf v nich ostáva: ten robí doklad platným.
        </p>
        <p>
          Jazyk sa uloží k faktúre, takže aj o rok sa PDF vygeneruje rovnako. Mena je nezávislá —
          faktúru v eurách môžete poslať po nemecky a naopak.
        </p>
      </>
    ),
  },
  {
    id: "opakovane",
    title: "Ako fungujú opakované faktúry",
    body: (
      <>
        <p>
          V sekcii <strong>Fakturácia → Opakované faktúry</strong> nastavíte šablónu, frekvenciu
          (týždenne/mesačne/štvrťročne/ročne) a dátum prvého vystavenia. Zakladá sa rovnako ako
          bežná faktúra — ten istý výber odberateľa, tá istá tabuľka položiek aj stĺpec{" "}
          <em>Spolu s DPH</em>, do ktorého sa dá napísať dohodnutá suma a cena bez dane sa dopočíta.
        </p>
        <p>
          <strong>Názov šablóny</strong> vidíte len vy v zozname — na faktúre nie je. Čo sa
          fakturuje, povie <strong>text nad položkami</strong>: je povinný a dostane ho každá
          faktúra z tejto šablóny, takže paušál povie, za čo je. Dá sa zmeniť aj neskôr na otvorenej
          šablóne.
        </p>
        <ul>
          <li>Faktero každý deň ráno generuje faktúry, ktoré majú spadnúť na daný deň.</li>
          <li>
            Vygenerovaná faktúra sa odberateľovi <strong>sama neodošle</strong> — nájdete ju medzi
            vystavenými a odošlete ju e-mailom alebo eFaktúrou ako každú inú.
          </li>
          <li>
            História vystavovania je v časti <em>História behov</em> na detaile šablóny.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: "bez-signalu",
    title: "Fakturovanie v mobile bez signálu",
    body: (
      <>
        <p>
          V mobilnej aplikácii sa faktúra dá vystaviť aj bez internetu. Sú na to dve cesty a líšia
          sa v tom, čo zákazník dostane priamo na mieste.
        </p>
        <p>
          <strong>Odložená faktúra</strong> je predvolená a netreba nič nastavovať. Faktúru vypíšete
          bez signálu, uloží sa do telefónu a odošle sa sama, len čo je pripojenie — pri otvorení
          aplikácie alebo obrazovky <em>Vystavené faktúry</em>. Číslo jej pridelí Faktero až vtedy,
          takže sa zákazníkovi na mieste nedá nadiktovať.
        </p>
        <p>
          <strong>Vydávanie s číslom</strong> zapnete v aplikácii v <strong>Účte</strong>. Telefón
          si v signáli vypýta päť čísel dopredu a bez signálu z nich vydáva — faktúra má číslo hneď
          a dá sa odovzdať alebo nadiktovať. Hodí sa remeselníkovi po oprave alebo predaju z auta.
        </p>
        <p>
          Rezervované číslo je vaše a nikomu inému sa nepridelí. Ak ho nepoužijete, po dvoch
          týždňoch prepadne a vráti sa do radu — Faktero prideľuje najnižšie voľné číslo, takže
          dieru samo zaplní. Trvalé diery v číselnom rade tým nevznikajú.
        </p>
        <p>
          <strong>Pozor:</strong> PDF vytvára server, takže aj pri vydávaní s číslom príde až so
          signálom. Na mieste odovzdáte číslo a sumu, nie hotový doklad.
        </p>
        <p>
          Aby to fungovalo, musí mať telefón uložených odberateľov — aplikácia si ich ukladá pri
          každom spustení s internetom. Po inštalácii ju teda raz otvorte v dosahu signálu.
        </p>
      </>
    ),
  },
  {
    id: "oprava-v-mobile",
    title: "Oprava a zmazanie faktúry v mobile",
    body: (
      <>
        <p>
          Preklep sa nájde aj vtedy, keď je počítač ďaleko. V aplikácii otvorte{" "}
          <strong>Vystavené faktúry</strong>, ťuknite na faktúru a dole sú{" "}
          <strong>Upraviť faktúru</strong> a <strong>Zmazať faktúru</strong>. Opraviť sa dajú
          položky, dátumy, spôsob úhrady aj poznámka; <strong>odberateľ sa nemení</strong> — na to
          je web, rovnako ako pri oprave na počítači.
        </p>
        <p>
          <strong>Zmazanie je mäkké.</strong> Faktúra zmizne zo zoznamu, ale ostáva v histórii a jej
          číslo je ďalej obsadené, takže v číselnom rade nevznikne diera.
        </p>
        <p>Dve veci aplikácia neurobí a povie to:</p>
        <ul>
          <li>
            <strong>Stornovanú faktúru</strong> už neopraví — tá sa len archivuje.
          </li>
          <li>
            <strong>Faktúru s položkami zo skladu</strong> pošle na počítač. Pri nich totiž treba
            dopočítať rozdiel v zásobách a to sa na malej obrazovke robiť nemá.
          </li>
        </ul>
        <p>
          Oprava potrebuje pripojenie — na rozdiel od vystavenia sa <strong>neodkladá</strong> do
          telefónu. Menili by sme doklad, ktorý už na serveri žije, a prepísali by sme aj to, čo
          medzitým zmenil kolega.
        </p>
      </>
    ),
  },
  {
    id: "ucet-na-fakture",
    title: "Na ktorý účet majú prísť peniaze",
    body: (
      <>
        <p>
          Firma môže mať viac bankových účtov — spravujú sa v{" "}
          <Link to="/firma">Nastaveniach firmy</Link>. Pri vystavovaní sa účet dá prehodiť a faktúra
          si ho zapamätá, takže na PDF, v QR kóde aj v upomienke je ten, ktorý ste vybrali, aj keď
          neskôr zmeníte predvolený účet.
        </p>
      </>
    ),
  },
  {
    id: "hotovost",
    title: "Platba v hotovosti",
    body: (
      <>
        <p>
          Keď ako spôsob platby vyberiete hotovosť, suma sa zaokrúhli na <strong>päť centov</strong>{" "}
          — jedno- a dvojcentové mince sa od 1. 7. 2022 nevydávajú a zákon o cenách to pri hotovosti
          ukladá.
        </p>
        <p>
          Nad <strong>5 000 €</strong> sa objaví upozornenie: taká platba v hotovosti je medzi
          podnikateľmi zakázaná (zákon č. 394/2012 Z. z.). Medzi fyzickými osobami mimo podnikania
          je strop 15 000 €.
        </p>
      </>
    ),
  },
  {
    id: "vynosy-naklady",
    title: "Výnosy a náklady na prehľade",
    body: (
      <>
        <p>
          Na stránke <Link to="/dashboard">Prehľad</Link> je graf <strong>Výnosy a náklady</strong>{" "}
          po mesiacoch: výnosy z vystavených faktúr, náklady z prijatých faktúr a bločkov a ich{" "}
          <strong>bilancia</strong>. Obdobie zvolíte — tento rok, minulý rok, posledných 12 mesiacov
          alebo vlastné od–do — a sumy prepnete medzi s DPH a bez DPH. Neuhradené faktúry sú v
          stĺpci svetlejšie ako očakávané výnosy a náklady; pod grafom je súhrn po mesiacoch.
        </p>
        <p>
          Koncept, stornovaná a zálohová faktúra ani daňový doklad k platbe sa do výnosov
          nepočítajú, dobropis ich znižuje. Vystavená faktúra patrí do mesiaca vystavenia, prijatá
          do mesiaca dodania. Doklady v cudzej mene sú prepočítané kurzom uloženým na doklade.
        </p>
      </>
    ),
  },
  {
    id: "do-zahranicia",
    title: "Faktúra do zahraničia",
    body: (
      <>
        <p>Tri rôzne situácie, tri rôzne nastavenia:</p>
        <ul>
          <li>
            <strong>Firme v EÚ s IČ DPH</strong> — prenesenie daňovej povinnosti, dodanie bez dane.
            Vyberie sa aj druh plnenia (tovar, služba, trojstranný obchod) kvôli súhrnnému výkazu a
            odberateľovo IČ DPH sa dá overiť vo VIES priamo z faktúry.
          </li>
          <li>
            <strong>Spotrebiteľovi v EÚ</strong> — zaškrtne sa „Predaj spotrebiteľovi v EÚ (OSS)“ a
            vyberie štát; sadzby položiek sa prepnú na sadzby jeho štátu. Viac v{" "}
            <Link to="/pomoc/oss">manuáli k OSS</Link>.
          </li>
          <li>
            <strong>Mimo EÚ</strong> — tovar je vývoz oslobodený podľa § 47, služba má miesto
            dodania mimo EÚ (§ 15 ods. 1) a slovenskej DPH nepodlieha.
          </li>
        </ul>
        <p>
          Režim sa nastaví sám podľa odberateľa: firma s IČ DPH iného štátu EÚ dostane faktúru bez
          DPH ako dodanie do EÚ, odberateľ mimo EÚ ako vývoz alebo službu mimo EÚ — s príslušnou
          vetou na faktúre. Či ide o tovar, Faktero pozná zo skladu alebo colného kódu položky,
          inak navrhne službu; druh plnenia vždy skontrolujte. Občanovi z EÚ bez IČ DPH ostáva DPH a
          formulár pripomenie OSS. Keď režim zmeníte ručne, návrh ho už neprepíše. Rovnako to robí
          appka aj API, ak im režim výslovne nepošlete.
        </p>
      </>
    ),
  },
];

function Page() {
  return (
    <PrelozenyManual
      category="Pomoc · Faktúry"
      title="Faktúry vo Faktere"
      intro={<p>Všetko, čo potrebujete vedieť o vystavovaní, odosielaní a evidencii faktúr.</p>}
      sections={sections}
    />
  );
}
