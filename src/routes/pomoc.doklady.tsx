import { createFileRoute, Link } from "@tanstack/react-router";
import { preloz } from "@/lib/i18n/jazyk";
import type { HelpSection } from "@/components/faktero/HelpArticle";
import { PrelozenyManual } from "@/lib/i18n/prelozStrom";

export const Route = createFileRoute("/pomoc/doklady")({
  head: ({ match }) => ({
    meta: [
      { title: preloz(match.context.jazyk, "Pomoc — Doklady a skenovanie — Faktero") },
      {
        name: "description",
        content: preloz(
          match.context.jazyk,
          "Doklady vo Faktere: odfotenie bločku, načítanie eKasa QR kódu z Finančnej správy, nahratie PDF, presun medzi prijaté faktúry a odovzdanie účtovníčke.",
        ),
      },
      { property: "og:url", content: "https://www.faktero.sk/pomoc/doklady" },
    ],
    links: [{ rel: "canonical", href: "https://www.faktero.sk/pomoc/doklady" }],
  }),
  component: Page,
});

const sections: HelpSection[] = [
  {
    id: "nespracovane",
    title: "Nespracované doklady — všetko najprv sem",
    body: (
      <>
        <p>
          Všetko, čo príde <strong>e-mailom</strong> alebo čo <strong>nahráte</strong> (tlačidlo
          Nahrať faktúru, appka, pretiahnutie súborov), čaká najprv v{" "}
          <Link to="/nespracovane">Doklady → Nespracované doklady</Link>. Faktero doklad prečíta a
          navrhne, čo to je. Kým je doklad tu, nevstupuje do DPH, pokladne ani do účtovníctva.
        </p>
        <p>Kam sa čo uloží:</p>
        <ul>
          <li>
            <strong>Bloček s QR kódom</strong> (eKasa) ide rovno do{" "}
            <Link to="/doklady">Bločkov</Link> — údaje sú z Finančnej správy. Kto chce aj tieto
            kontrolovať, zapne v Účtovníctvo → Predkontácie a členenie DPH/KV voľbu „Bločky s QR
            kódom ukladať do Nespracovaných dokladov“.
          </li>
          <li>
            <strong>Bloček uložený v appke</strong> ide tiež rovno do{" "}
            <Link to="/doklady">Bločkov</Link> — aj s fotkou a s tým, čo sa z QR kódu alebo z fotky
            prečítalo. Bez fotky ho appka neuloží: po načítaní QR kódu si fotku hneď vypýta. Voľba
            „Bločky s QR kódom ukladať do Nespracovaných dokladov“ platí aj pre bločky z appky a
            bloček bez sumy alebo dátumu počká v Nespracovaných.
          </li>
          <li>
            <strong>Bloček bez QR</strong> nahratý na webe (parkovanie, zahraničný),{" "}
            <strong>faktúra</strong>, <strong>zálohová faktúra</strong> a{" "}
            <strong>iný doklad</strong> z appky, nahratie na webe aj doklad z e-mailu idú do
            Nespracovaných dokladov.
          </li>
          <li>
            Po kliknutí na <strong>Zaúčtovať</strong> sa doklad presunie do Bločkov alebo Prijatých
            faktúr; iný doklad (list, zmluva) tlačidlo <strong>Presunúť do iných dokladov</strong>{" "}
            odloží medzi Iné doklady.
          </li>
        </ul>
        <ol>
          <li>Kliknite na doklad — vľavo uvidíte samotný doklad, vpravo vyťažené údaje.</li>
          <li>
            Skontrolujte <strong>druh dokladu</strong>: prijatá faktúra, zálohová faktúra, daňový
            doklad k poskytnutej platbe, dobropis, bloček, iný doklad (zmluva, list, predpis), vydaná
            faktúra alebo doklad o úhrade. Faktero ho predvyplní samo, zmeniť ho môžete kedykoľvek.
          </li>
          <li>
            Skontrolujte údaje. Povinné polia, ktoré chýbajú, sú <strong>červené</strong> — pri
            faktúre číslo a splatnosť, pri bločku spôsob úhrady, pri dobropise opravovaná faktúra.
          </li>
          <li>
            Rovno <strong>zaúčtujte</strong>: predkontácia, členenie DPH a kontrolného výkazu,
            stredisko, činnosť, zákazka, kategória. Keď na dodávateľa sedí{" "}
            <Link to="/uctovnictvo/zauctovanie" search={{ tab: "pravidla" }}>
              pravidlo automatického účtovania
            </Link>
            , jeho kódy sa doplnia samy a pri poli svieti hviezdička. Po zmene dodávateľa sa
            pravidlo vyhodnotí znova; keď sedí viac pravidiel, iné vyberiete cez{" "}
            <em>Použiť pravidlo</em>.
          </li>
          <li>
            Kliknite na <strong>Zaúčtovať</strong> (pri inom doklade{" "}
            <strong>Presunúť do iných dokladov</strong>) — doklad sa presunie medzi prijaté faktúry,
            doklady alebo iné doklady a otvorí sa ďalší nespracovaný. <strong>Uložiť zmeny</strong>{" "}
            ho nechá rozpracovaný na neskôr.
          </li>
        </ol>
        <p>
          Vytvorený doklad je <strong>skontrolovaný a pripravený na export</strong>. Bloček je
          spracovaný, prijatá faktúra zaúčtovaná — keď sa pre ňu dá určiť predkontácia aj členenie
          DPH (z dokladu, z pravidla, z kategórie alebo predvolené v{" "}
          <Link to="/uctovnictvo/predkontacie">Predkontáciách</Link>). Bez nich čaká medzi prijatými
          faktúrami na zaúčtovanie. Zaplatenú faktúru označíte voľbou{" "}
          <strong>Faktúra je už uhradená</strong>.
        </p>
        <p>
          <strong>Ako Faktero určí druh dokladu.</strong> Neriadi sa len tým, čo odhadne AI, ale aj
          znakmi, ktoré sa nedajú pomýliť: kód eKasy na bločku, číslo faktúry so splatnosťou a
          IBAN-om či VS, nadpis „Dobropis“ alebo „Daňový doklad k prijatej platbe“. Keď je
          dodávateľom na doklade vaša firma alebo je na ňom ako príjemca platby váš účet, ide o vašu
          vydanú faktúru. Bloček s nápisom „Úhrada faktúry“ je doklad o úhrade. Keď sa druh zdá iný,
          než aký je vybraný, nad údajmi sa ukáže upozornenie s tlačidlom na zmenu (napríklad{" "}
          <strong>Zmeniť na Doklad o úhrade</strong> alebo <strong>Zmeniť na Vydaná faktúra</strong>
          ).
        </p>
        <ul>
          <li>
            <strong>Daňový doklad k poskytnutej platbe</strong> vám dodávateľ pošle, keď ste mu
            zaplatili zálohu. Neplatí sa (záloha je už zaplatená), ale odpočítate si z neho DPH.
            Pri ňom vyberiete aj <strong>Prijatú zálohovú faktúru</strong>, ku ktorej patrí. Po
            vytvorení je v <strong>Fakturácia → Prijaté daňové doklady</strong> — viac v manuáli{" "}
            <Link to="/pomoc/prijate-faktury" hash="prijate-danove">
              Prijaté faktúry
            </Link>
            .
          </li>
          <li>
            <strong>Vydaná faktúra</strong> je vaša vlastná faktúra (kópia, preposlaný e-mail,
            prechod z iného programu). Nič sa z nej nezaúčtuje. Faktero nájde vystavenú faktúru s
            rovnakým číslom a tlačidlom <strong>Priradiť k vystavenej faktúre</strong> jej súbor
            priložíte. Keď vo Fakturácii takú faktúru nemáte (vystavili ste ju inde), vytvoríte ju
            tlačidlom <strong>Vytvoriť vystavenú faktúru z dokladu</strong>.
          </li>
          <li>
            <strong>Doklad o úhrade</strong> len potvrdzuje, že ste faktúru zaplatili — napríklad
            bloček „Úhrada faktúry“ z Metra alebo potvrdenie platby kartou. Nie je to nákup a DPH sa
            z neho neúčtuje. Vyberte prijatú faktúru (Faktero ponúkne tú s rovnakým číslom) a
            kliknite na <strong>Priradiť k faktúre ako doklad o úhrade</strong>: súbor sa priloží k
            faktúre a nezaplatená faktúra sa označí ako uhradená. Keď faktúra vo Fakteri ešte nie je,
            použite <strong>Vytvoriť faktúru z dokladu a pripojiť úhradu</strong>. Keď suma nesedí,
            Faktero sa pred priradením opýta.
          </li>
        </ul>
        <p>
          <strong>Hromadná úprava:</strong> v zozname nespracovaných dokladov označte viac dokladov
          a nastavte im naraz druh, zákazku, predkontáciu, členenie DPH, stredisko alebo činnosť,
          prípadne ich presuňte do koša. Prázdne pole sa nemení.
        </p>
        <p>
          <strong>Hromadné akcie:</strong> zaškrtnúť sa dajú aj bločky čakajúce v zozname. Pre
          označené doklady sú tlačidlá <strong>Vytvoriť doklady</strong> (pri bločkoch{" "}
          <strong>Spracovať bločky</strong>, pri oboch <strong>Vytvoriť a spracovať</strong>) — doklady
          vzniknú z prečítaných údajov rovnako ako tlačidlom Vytvoriť v detaile;{" "}
          <strong>Priradiť k vystaveným faktúram</strong> — vaše vlastné faktúry priloží k
          vystaveným faktúram s rovnakým číslom; <strong>Priradiť doklady o úhrade</strong> — priloží
          ich k prijatým faktúram s rovnakým číslom a sumou a nezaplatené označí ako uhradené; a{" "}
          <strong>Do koša</strong>. Doklad, pri ktorom treba niečo doplniť alebo rozhodnúť (alebo
          nemá presnú zhodu), sa preskočí a ostane v Nespracovaných — Faktero na konci vypíše
          ktoré a prečo.
        </p>
        <p>
          <strong>Naposledy otvorený doklad</strong> je po návrate z detailu v zozname zvýraznený a
          zoznam k nemu doroluje — aj keď ste ho medzitým vytvorili a pokračovali ďalším. Rovnako to
          funguje v Bločkoch a Prijatých faktúrach. Stĺpec <strong>Nahral</strong> ukazuje, odkiaľ
          doklad prišiel a kto ho nahral. V zozname bločkov a prijatých faktúr je stĺpec{" "}
          <strong>Spracoval</strong> — kto doklad vytvoril z Nespracovaných a kedy; to isté je aj v
          detaile dokladu.
        </p>
        <p>
          Bločky odfotené v appke alebo zadané vo formulári sú v tom istom zozname — otvoria sa vo
          formulári dokladu, kde ich spracujete tlačidlom Spracovať. Spracovaný bloček sa presunie
          do <Link to="/doklady">Doklady → Bločky</Link>; tam sú len skontrolované bločky, rozdelené
          na spracované a odovzdané účtovníkovi. Menu Doklady má sekcie Nespracované doklady,
          Bločky, Prijaté faktúry, Vystavené faktúry, Iné doklady a <Link to="/kos">Kôš</Link>, kde
          sa dajú zmazané doklady obnoviť. Zmazaný nespracovaný doklad ide do koša a dá sa obnoviť.
        </p>
        <p>
          <strong>Zaúčtovaný bloček sa presunie sám.</strong> Keď bloček v Nespracovaných
          zaúčtujete (v detaile alebo hromadne), presunie sa medzi spracované —{" "}
          <Link to="/doklady" search={{ stav: "spracovane" }}>
            Fakturácia → Prijaté bločky
          </Link>{" "}
          (to isté ako Doklady → Bločky, záložka Spracované). Bloček bez sumy alebo dátumu ostane
          zaúčtovaný v Nespracovaných a Faktero povie, čo chýba.
        </p>
      </>
    ),
  },
  {
    id: "citanie",
    title: "Ako Faktero doklad prečíta a čo stráži",
    body: (
      <>
        <p>
          Nahratý doklad prečíta AI — z PDF aj z fotky vytiahne dodávateľa, čísla, dátumy, sumy,
          rozpis DPH a položky. V zozname Nespracovaných vidíte stav: <strong>Číta sa…</strong>{" "}
          (chvíľu počkajte), <strong>Vyťažené</strong> (údaje sú pripravené na kontrolu) alebo{" "}
          <strong>Doplniť ručne</strong> (doklad sa prečítať nepodarilo — údaje zadajte sami).
          Pri eFaktúre sa nič nečíta zo skenu — údaje sa prenesú presne.
        </p>
        <p>
          Tlačidlo <strong>Dočítať z dokladu</strong> v detaile prečíta doklad znova a doplní len
          to, čo chýba (VS, IBAN, splatnosť, adresu). Čo ste už vyplnili alebo opravili, neprepíše.
        </p>
        <p>
          <strong>Sadzby DPH sú len zákonné.</strong> AI si sadzbu nesmie vymyslieť: každý
          prečítaný rozpis DPH sa porovná so sadzbami, ktoré v krajine dodávateľa platili k dátumu
          dodania (na Slovensku od roku 2025 23, 19, 5 a 0 %). Keď sadzba na doklade nesedí a z
          prečítaných súm sa nedá jednoznačne určiť správna, Faktero rozpis DPH nevyplní a doklad
          označí na kontrolu s vetou „Sadzbu DPH … na doklade nevieme prečítať“ — rozpis vtedy
          prepíšte z dokladu. Vo formulári sa ponúkajú len sadzby platné k dátumu dodania; keď
          doklad uvádza inú, skontrolujte najprv dátum dodania.
        </p>
        <p>
          <strong>Kontroly údajov.</strong> Nad údajmi Faktero upozorní, keď IČO dodávateľa nemá
          platnú kontrolnú číslicu, keď DIČ a IČ DPH k sebe nesedia, keď je dátum vystavenia alebo
          dodania v budúcnosti či o viac ako rok starší ako prijatie dokladu, a keď doklad prečítal
          náhradný model (hlavná AI nebola práve dostupná). Upozornenia nič neprepisujú — sú to
          miesta, ktoré si treba porovnať s dokladom.
        </p>
        <p>
          <strong>Firma, ktorá nie je platiteľ DPH:</strong> namiesto rozpisu DPH je pri doklade
          veta „Neplatiteľ DPH — DPH sa neodpočítava, celá suma ide do nákladov.“ Rozpis netreba
          vypĺňať ani opravovať a kontrola sadzieb doklad nezastaví. Výnimkou je prenesenie daňovej
          povinnosti, kde daň odvádza aj neplatiteľ. Viac v{" "}
          <Link to="/pomoc/dph" hash="neplatca">
            manuáli k DPH
          </Link>
          .
        </p>
      </>
    ),
  },
  {
    id: "kontroly",
    title: "Kontroly, položky, zamknutie a história",
    body: (
      <>
        <p>
          Pri spracovaní Faktero upozorní, keď doklad <strong>už v evidencii je</strong> (rovnaké
          číslo od toho istého dodávateľa), keď je faktúra vystavená na <strong>inú firmu</strong>,
          a keď je splatnosť skôr ako dátum vystavenia. Tlačidlo <strong>Dočítať z dokladu</strong>{" "}
          doplní chýbajúce údaje (VS, IBAN, splatnosť, adresu) bez prepísania vyplnených.
        </p>
        <p>
          <strong>Položky</strong> majú pri každej sadzbu DPH a príznak prenesenia daňovej
          povinnosti. Keď súčet položiek nesedí so sumou dokladu, zobrazí sa rozdiel a tlačidlo{" "}
          <strong>Pridať vyrovnávaciu položku</strong> — bez nej sa doklad nevytvorí. Drobný rozdiel
          do tolerancie, ktorú si firma nastaví, doklad nezastaví — vyrovnávacia položka sa doplní
          sama pri vytvorení.
        </p>
        <p>
          Pri každej položke je aj jej zaúčtovanie: <strong>Predkontácia</strong>,{" "}
          <strong>Členenie DPH</strong> a <strong>Členenie KV</strong>. Prázdne pole znamená kód
          dokladu — aj ten, ktorý doplní pravidlo automatického účtovania alebo návrh AI. Po
          stlačení Zaúčtovať sa kódy prenesú s položkami do prijatej faktúry či bločku a export do
          účtovníctva doklad podľa nich rozúčtuje. Dátum prijatia je hneď pri dátumoch dokladu, lebo
          rozhoduje o období odpočtu DPH. Menej používané polia (interné číslo, adresa, krajina a
          e-mail dodávateľa) sú pod <strong>Zobraziť viac</strong>.
        </p>
        <p>
          V <Link to="/uctovnictvo/predkontacie">Účtovníctvo → Predkontácie a členenie DPH/KV</Link>
          , časť <em>Export a spracovanie dokladov</em>, si nastavíte správanie Nespracovaných
          dokladov: či je vytvorená faktúra rovno zaúčtovaná, či sa po vytvorení otvorí ďalší
          doklad, kontrolu splatnosti, toleranciu zaokrúhlenia položiek v centoch, používanie
          vyťažených položiek faktúr a bločkov a preberanie čísla dodacieho listu.
        </p>
        <p>
          Voľba <strong>Uprednostniť domácu menu pri vyťažovaní</strong> je predvolene zapnutá. Keď
          sú na doklade sumy vo viacerých menách — napríklad faktúra v cudzej mene s prepočtom alebo
          rekapituláciou DPH v domácej mene — Faktero vyťaží sumy v domácej mene firmy (slovenská
          firma EUR, česká CZK). Doklad len v jednej mene sa číta ako doteraz. Keď sú ceny položiek
          len v cudzej mene, položky čakajú vypnuté a doklad ide podľa súčtov.
        </p>
        <p>
          Voľba <strong>Automaticky určiť typ faktúry podľa firemných IBAN-ov</strong>: keď je na
          faktúre ako príjemca platby IBAN niektorého vášho bankového účtu, je to vaša vystavená
          faktúra. Faktero ju výrazne označí, ponúkne uložiť ju ako iný doklad alebo zmazať a medzi
          prijaté ju založí len po potvrdení. V <strong>Predponách čísla objednávky</strong> zadáte,
          ako začínajú čísla vašich objednávok (napr. OBJ-, PO) — také číslo sa pri vyťažení zapíše
          do poľa Číslo objednávky.
        </p>
        <p>
          Typ podľa IBAN-u je <strong>predvolene zapnutý</strong> a porovnáva IBAN na doklade so
          všetkými vašimi účtami — zadanými v nastaveniach firmy aj napojenými bankami. Nad údajmi
          vždy uvidíte dôvod: „IBAN patrí vášmu účtu …“ pri vlastnej vystavenej faktúre, a pri
          prijatej faktúre, že IBAN nepatrí žiadnemu vášmu účtu alebo že váš účet je na doklade ako
          účet odberateľa.
        </p>
        <p>
          V náhľade dokladu sú <strong>modrým rámčekom</strong> vyznačené miesta, odkiaľ sa vzali
          číslo faktúry, VS, IBAN, IČO, DIČ, IČ DPH, dátumy a suma. Keď kliknete do poľa alebo naň
          ukážete myšou, jeho miesto sa zvýrazní silnejšie a náhľad sa naň posunie. Pri PDF sa
          miesto hľadá v texte dokladu, pri fotkách a skenoch ho určí AI pri vyťažení (aj názov
          dodávateľa). Keď hodnotu v poli prepíšete, rámček zmizne. Zvýraznenie vypnete ikonou
          zvýrazňovača nad náhľadom. Doklady vyťažené pred touto zmenou majú rámčeky len v PDF s
          textom.
        </p>
        <p>
          Keď sú položky vyčítané úplne zle, stlačte <strong>Vypnúť položky</strong>. Doklad sa
          potom vytvorí a zaúčtuje len podľa súčtov a rozpisu DPH — rozúčtovanie, export do Pohody
          aj výkazy k DPH položky nepoužijú. To isté tlačidlo je aj v detaile prijatej faktúry a
          položky sa ním dajú kedykoľvek vrátiť.
        </p>
        <p>
          Prijatú faktúru aj bloček môžete <strong>zamknúť</strong> — sumy, dátumy ani zaúčtovanie
          sa potom nedajú meniť, kým ho neodomknete. Doklad odovzdaný do účtovníctva je zamknutý
          vždy. Zle zaradenú prijatú faktúru vrátite tlačidlom{" "}
          <strong>Vrátiť do Nespracovaných</strong>.
        </p>
        <p>
          Zaúčtovaný bloček či prijatú faktúru vrátite medzi nezaúčtované tlačidlom{" "}
          <strong>Zrušiť zaúčtovanie</strong> na detaile dokladu, viac dokladov naraz cez{" "}
          <strong>Hromadná akcia</strong>. Kódy zaúčtovania ostanú a automatické účtovanie doklad
          samo znova nezaúčtuje. Doklad odovzdaný do Pohody treba najprv vrátiť z Pohody; pri
          zamknutom doklade a v uzavretom období sa zaúčtovanie zrušiť nedá.
        </p>
        <p>
          Na detaile dokladu je <strong>história zmien</strong> (kto, kedy a čo zmenil) a{" "}
          <strong>štítky</strong> — najviac päť vlastných značiek na triedenie. V komentári označíte
          kolegu napísaním <strong>@meno</strong>; dostane upozornenie do zvončeka. Iné doklady sa
          dajú triediť do <strong>priečinkov</strong>.
        </p>
      </>
    ),
  },
  {
    id: "naco",
    title: "Čo sú Doklady a čím sa líšia od prijatých faktúr",
    body: (
      <>
        <p>
          <Link to="/doklady">Doklady</Link> sú drobné výdavky, ktoré nemajú faktúru — bločky z
          čerpačky, z obchodu, z parkoviska, účtenky z reštaurácie. Odfotíte ich hneď na mieste a
          účtovníčka ich má na konci mesiaca pokope.
        </p>
        <p>
          <Link to="/pomoc/prijate-faktury">Prijaté faktúry</Link> sú naproti tomu doklady so
          splatnosťou, ktoré niekomu dlžíte. Ak sa z bločku vykľuje faktúra, netreba ju prepisovať —
          pozri <a href="#presun">Presun medzi prijaté faktúry</a>.
        </p>
      </>
    ),
  },
  {
    id: "novy",
    title: "Tri spôsoby, ako doklad dostať dnu",
    body: (
      <>
        <p>
          V <Link to="/doklady/novy">Doklady → Nový doklad</Link> máte tri tlačidlá:
        </p>
        <ul>
          <li>
            <strong>Odfotiť</strong> — fotku prečíta AI a doplní dodávateľa, dátum, sumu, sadzby DPH
            aj jednotlivé položky.
          </li>
          <li>
            <strong>QR kód</strong> — naskenuje eKasa QR z bločku. To je najpresnejšia cesta, viac
            nižšie.
          </li>
          <li>
            <strong>Nahrať súbor</strong> — fotka alebo PDF z počítača. Súbor sa dá aj pretiahnuť
            myšou do vyznačenej plochy.
          </li>
        </ul>
        <p>
          Po načítaní sa formulár vyplní sám, ale <strong>zostáva na vás ho skontrolovať</strong>.
          Doplňte kategóriu (napríklad „pohonné hmoty“), spôsob platby — hotovosťou, kartou alebo
          prevodom — a prípadne poznámku.
        </p>
        <p>
          Uložený doklad sa otvorí s <strong>náhľadom bločku</strong> vedľa formulára a so sumárom
          po sadzbách DPH. V <strong>kompaktnom rozložení</strong> sa otvorí ako detail: hlavička s
          obchodníkom a sumou, účtovanie priamo na stránke (každá zmena sa hneď uloží), prílohy,
          položky, ostatné údaje k bločku vrátane ID bločku z eKasy, sumár a história. Všetky údaje
          sa dajú zmeniť po kliknutí na ceruzku.
        </p>
        <p>
          Náhľad je predvolene vľavo. Ak ho chcete <strong>napravo</strong>, kliknite na ikonu
          panelu v hlavičke náhľadu alebo to zmeňte v Nastaveniach v časti Rozloženie aplikácie.
          Voľba platí pre váš účet na každom zariadení a pre všetky obrazovky s náhľadom — bloček,
          prijatú aj vystavenú faktúru, Nespracované doklady aj náhľad vedľa zoznamu.
        </p>
      </>
    ),
  },
  {
    id: "ekasa",
    title: "eKasa QR kód",
    body: (
      <>
        <p>
          QR kód na slovenskom bločku nenesie sumu ani položky — nesie{" "}
          <strong>identifikátor dokladu (UID)</strong>. Faktero si s ním vypýta celý doklad priamo z
          Finančnej správy, takže sa načíta presne to, čo predajca odoslal: dodávateľ, IČO, dátum,
          čas, položky aj rozpis DPH.
        </p>
        <p>Podľa toho, ako sa doklad podarilo získať, svieti nad formulárom štítok:</p>
        <ul>
          <li>
            <strong>✓ Načítané z Finančnej správy</strong> — údaje sú overené, netreba ich
            kontrolovať.
          </li>
          <li>
            <strong>Len z QR kódu</strong> — doklad sa vo Finančnej správe nenašiel (stáva sa pri
            čerstvých bločkoch alebo pri výpadku ich systému). Suma z QR kódu sedí, položky chýbajú.
          </li>
          <li>
            <strong>Odhadnuté z fotky</strong> — QR sa nedal prečítať a údaje odhadla AI.{" "}
            <strong>Tie si prejdite</strong>.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: "hotovost",
    title: "Doklady a pokladňa",
    body: (
      <>
        <p>
          Ak dáte spôsob platby <strong>hotovosťou</strong>, doklad automaticky uberie z hotovosti v{" "}
          <Link to="/pokladna">pokladni</Link> — nemusíte k nemu robiť ešte aj výdavkový pokladničný
          doklad. Podrobne v <Link to="/pomoc/pokladna">manuáli k pokladni</Link>.
        </p>
        <p>Doklad platený kartou alebo prevodom stav pokladne nemení.</p>
      </>
    ),
  },
  {
    id: "presun",
    title: "Presun medzi prijaté faktúry",
    body: (
      <>
        <p>
          Keď sa ukáže, že nahratý doklad je v skutočnosti faktúra so splatnosťou, presuniete ho
          jedným tlačidlom na riadku v zozname dokladov. Prenesie sa aj s prílohou a{" "}
          <strong>z Dokladov zmizne</strong> — aby sa ten istý náklad nepočítal dvakrát.
        </p>
      </>
    ),
  },
  {
    id: "uhrada-blocek",
    title: "Bloček, ktorý je úhradou faktúry",
    body: (
      <>
        <p>
          Niektoré bločky nie sú nákup, ale len potvrdenie, že ste zaplatili faktúru — napríklad
          bloček „Úhrada faktúry“ z Metra. Ako bloček by sa ten istý náklad započítal druhýkrát
          (raz z faktúry, raz z bločku). Faktero také bločky spozná: v zozname Bločkov majú štítok{" "}
          <strong>úhrada faktúry?</strong> a v detaile je pás{" "}
          <strong>Vyzerá to ako úhrada faktúry, nie bloček</strong> s dvoma tlačidlami.
        </p>
        <ul>
          <li>
            <strong>Priradiť k prijatej faktúre</strong> — vyberiete faktúru (s rovnakým číslom je
            označená „zhoda čísla“) a kliknete na{" "}
            <strong>Priradiť k faktúre ako doklad o úhrade</strong>. Bloček sa priloží k faktúre,
            nezaplatená faktúra sa označí ako uhradená a bloček ide do koša — z DPH aj nákladov
            zmizne.
          </li>
          <li>
            <strong>Presunúť do Iných dokladov</strong> — z bločku vznikne Iný doklad s tým istým
            súborom, dodávateľom, dátumom a sumou; do DPH ani nákladov sa nepočíta. Bloček ide do
            koša.
          </li>
        </ul>
        <p>
          To isté okno otvoríte pri ktoromkoľvek bločku tlačidlom <strong>Presunúť / priradiť</strong>{" "}
          v detaile (v kompaktnom rozložení v ponuke akcií). Viac bločkov naraz vybavíte v zozname
          Bločkov: označte ich a kliknite na <strong>Priradiť úhrady k faktúram</strong> (priradia sa
          len tie, pri ktorých sedí číslo aj suma faktúry) alebo{" "}
          <strong>Presunúť do Iných dokladov</strong>. Odovzdaný alebo zamknutý bloček sa presunúť
          nedá.
        </p>
      </>
    ),
  },
  {
    id: "ostatne",
    title: "Iné doklady — listy, predpisy, exekúcie",
    body: (
      <>
        <p>
          Nie všetko, z čoho účtovník účtuje, je faktúra alebo bloček. Exekučný príkaz, predpis
          poistného, list z daňového úradu či zmluvu nahráte do{" "}
          <Link to="/ostatne-doklady">Doklady → Iné doklady</Link>. Vyberiete druh dokladu,
          odosielateľa, dátum doručenia a pripojíte PDF alebo fotky (aj viac strán). Suma a lehota
          sú nepovinné — lehota, ktorá sa blíži alebo už uplynula, sa v zozname zvýrazní.
        </p>
        <p>
          Údaje nemusíte prepisovať: po pridaní prílohy ju prečíta <strong>AI</strong> a doplní
          druh, odosielateľa, predmet, sumu, lehotu aj krátke zhrnutie pre účtovníka. V mobilnej
          appke je na skeneri voľba <strong>Iný doklad</strong> — nafotíte strany a doklad sa uloží
          sem. A keď takýto dokument príde na adresu pre{" "}
          <Link to="/doklady/mailom">doklady e-mailom</Link>, AI ho rozpozná a uloží medzi ostatné
          doklady namiesto prijatých faktúr.
        </p>
        <p>
          <strong>Exekúciu</strong> priradíte k zamestnancovi — AI ho navrhne sama, keď v dokumente
          nájde jeho celé meno — a na karte zamestnanca ju uvidíte v záložke{" "}
          <strong>Exekúcie</strong>. Doklad k leasingu či úveru priradíte k zmluve a nájdete ho v
          jej detaile v časti <strong>Doklady k zmluve</strong>. Na lehotu, ktorá príde do siedmich
          dní alebo už uplynula, upozorní zvonček, kým doklad neodovzdáte účtovníkovi.
        </p>
        <p>
          <strong>Platba.</strong> Pri predpise poistného, platobnom výmere či pokute AI prečíta aj{" "}
          <strong>variabilný symbol</strong> a <strong>IBAN</strong> na úhradu. Faktero potom v
          Banke hľadá odchádzajúcu platbu s rovnakou sumou okolo lehoty a nájdenú vám najprv{" "}
          <strong>navrhne</strong> — ikonkou banky pri doklade, pásom nad zoznamom a v detaile v
          karte <strong>Platba</strong>; spáruje sa až po kliknutí na <strong>Spárovať</strong>.
          Pohyb vyberiete aj ručne cez <strong>Vybrať pohyb z účtu</strong>, doklad zaplatený v
          hotovosti označíte <strong>Zaplatené bez pohybu</strong> a v detaile pohybu v Banke ho
          priradíte cez <strong>Spárovať s iným dokladom</strong>. Filter <strong>Platba</strong>{" "}
          ukáže spárované, nájdené a nenájdené.
        </p>
        <p>
          Aj tu platí <strong>Nespracované → Spracované → Odovzdané</strong>: účtovník doklad pozrie
          a klikne na <strong>Spracovať</strong>. Iné doklady sa do Pohody neposielajú, sú
          podkladom. V mesačnom balíku pre účtovníka sú v priečinku <strong>ostatne-doklady</strong>{" "}
          so súpisom v CSV.
        </p>
      </>
    ),
  },
  {
    id: "import",
    title: "Prechod z Doklado — import prijatých dokladov",
    body: (
      <>
        <p>
          V <Link to="/importy/doklady">Účtovníctvo → Účtovné importy</Link> zvoľte zdroj{" "}
          <em>Prijaté doklady (Doklado, skeny)</em> (tú istú stránku otvorí aj tlačidlo{" "}
          <em>Import z Doklado</em> v Doklady → Bločky) a nahrajte export z Doklado, Pohody alebo
          tabuľku. Najpresnejšie je nahrať naraz{" "}
          <strong>XML (Pohoda)</strong> a <strong>ZIP s PDF</strong>: údaje sa vezmú z XML a skeny
          sa priradia k dokladom podľa čísla, alebo podľa sumy, dátumu a dodávateľa. Ide aj{" "}
          <strong>CSV/XLSX</strong> a samotný ZIP so skenmi — ten prečíta AI.
        </p>
        <p>
          Prijaté faktúry pôjdu medzi prijaté faktúry, bločky do Dokladov a listy, predpisy či
          exekúcie do Iných dokladov. Pred spustením uvidíte, čo sa naimportuje, a zvolíte stav
          (napríklad „Odovzdané účtovníkovi“ pre doklady, ktoré sú už zaúčtované). Doklady, ktoré vo
          Fakteri už sú, sa preskočia, takže import sa dá pustiť aj opakovane. Hotovostné bločky sa
          do pokladne započítajú len vtedy, keď to zaškrtnete.
        </p>
      </>
    ),
  },
  {
    id: "prehlad",
    title: "Zoznam, filtre a odovzdanie účtovníčke",
    body: (
      <>
        <p>
          Každý nový doklad — z appky, z webu aj naskenovaný — padne najprv do záložky{" "}
          <strong>Nespracované</strong>. Tam ho vy alebo účtovník skontrolujete, prípadne doplníte a
          kliknete na <strong>Spracovať</strong> (viac naraz cez zaškrtnutie a{" "}
          <strong>Označiť ako spracované</strong>). Spracovať sa dá doklad so sumou a dátumom; ak
          niečo chýba, zoznam to napíše a ponúkne <strong>Doplniť</strong>.
        </p>
        <p>
          Ďalšie záložky sú <strong>Spracované</strong>, <strong>Odovzdané účtovníkovi</strong> a{" "}
          <strong>Všetky</strong>, filtrujú sa podľa mesiaca. Nespracované sa ukazujú zo všetkých
          mesiacov, aby žiadny neostal schovaný. Prepojenie s Pohodou si berie len spracované
          doklady. Pri každom doklade vidno dátum, dodávateľa, sumu a <strong>zdroj</strong> — teda
          či prišiel z eKasy, z fotky alebo bol nahratý ručne.
        </p>
        <p>
          Nad zoznamom je <strong>Hľadať</strong> (dodávateľ, IČO, číslo dokladu) a filter podľa{" "}
          <strong>spôsobu úhrady</strong> — hotovosť, karta, prevod. Tlačidlom{" "}
          <strong>Stĺpce</strong> si zvolíte, čo v tabuľke vidíte (napríklad kategóriu, základ, DPH
          či spôsob úhrady), a tlačidlom <strong>Uložiť filter</strong> si odložíte často používaný
          výber — záložku, mesiac, hľadaný text a úhradu. Uložené filtre potom vyberiete zo zoznamu{" "}
          <em>Uložené filtre</em>. Stĺpce aj filtre platia buď pre jednu firmu, alebo po zaškrtnutí{" "}
          <em>Pre všetky moje firmy</em> pre všetky naraz.
        </p>
        <p>
          V zoznamoch bločkov, prijatých a vystavených faktúr vyberiete{" "}
          <strong>účtovnú položku</strong> (predkontáciu) priamo v riadku, s hľadaním. Po označení
          viacerých dokladov — aj v Iných dokladoch — ponúkne <strong>Hromadná akcia</strong>{" "}
          účtovnú položku, typ platby, členenie DPH a KV, účtovnú poznámku, komentár, vlastný stav,
          štítky aj označenie úhrady. Odovzdané, zamknuté doklady a doklady v uzavretom období sa
          pri účtovných zmenách preskočia. Vlastné <strong>stavy dokladov</strong> (napr. „Čaká na
          doklad od klienta“) a štítky si nastavíte v Účtovníctvo → Predkontácie a členenie DPH/KV;{" "}
          <strong>komentár</strong> sa na rozdiel od účtovnej poznámky do účtovníctva nikdy
          neprenáša.
        </p>
        <p>
          Pri výbere sa pod zoznamom ukáže <strong>súčtová lišta</strong> — počet dokladov, suma s
          DPH aj bez DPH a koľko z toho čaká na export a na úhradu (podrobnejšie v manuáli{" "}
          <Link to="/pomoc/prijate-faktury">Prijaté faktúry</Link>). Na detaile bločku, prijatej aj
          vystavenej faktúry sa šípkami <strong>Predošlý doklad</strong> a{" "}
          <strong>Ďalší doklad</strong> posuniete na susedný doklad bez návratu do zoznamu.
        </p>
        <p>
          Do balíka pre účtovníčku idú doklady spolu s faktúrami cez{" "}
          <Link to="/exporty">Účtovné exporty</Link>; ak účtujete v Pohode, prenesú sa aj tam —
          pozri <Link to="/pomoc/pohoda">Prepojenie s Pohodou</Link>.
        </p>
      </>
    ),
  },
  {
    id: "mailom",
    title: "Doklady e-mailom",
    body: (
      <>
        <p>
          Najrýchlejšia cesta, ako dostať faktúru od dodávateľa dnu: nechať ju tam prísť samu. Každá
          firma má vlastnú adresu, napríklad <code>vasafirma-k7f2p9@doklady.faktero.sk</code>, a čo
          na ňu prepošlete, to sa spracuje.
        </p>
        <p>
          Adresu nájdete v <Link to="/doklady/mailom">Doklady → Doklady e-mailom</Link>. Skopírujete
          ju a prepošlete na ňu mail od dodávateľa — nič sa nesťahuje a nikam sa neprihlasujete. Z
          PDF v prílohe sa prečíta dodávateľ, IČO, IČ DPH, IBAN, číslo faktúry, variabilný symbol,
          dátum vystavenia aj splatnosti, sumy a <strong>jednotlivé položky</strong> — tie sú na
          detaile dokladu len na prezretie, do skladu ani do účtovníctva nevstupujú.
        </p>
        <p>
          <strong>Zdrojový e-mail.</strong> Text mailu, s ktorým doklad prišiel („to je za
          september“, „zákazka Novák“), sa uloží. Ukážete ho ikonou obálky v Nespracovaných alebo
          tlačidlom <em>Zdrojový e-mail</em> pri doklade — aj po tom, čo z neho vznikla prijatá
          faktúra, bloček či iný doklad.
        </p>
        <p>
          Na detaile dokladu je aj <strong>náhľad prílohy</strong>, takže na prezretie nemusíte nič
          sťahovať.
        </p>
        <p>
          Doklad potom čaká v <Link to="/nespracovane">Nespracovaných dokladoch</Link>.{" "}
          <strong>Nič sa nezaeviduje samo</strong> — určíte druh, skontrolujete, zaúčtujete a
          vytvoríte.
        </p>
        <p>Čo je dobré vedieť:</p>
        <ul>
          <li>
            Adresa je pre <strong>každú firmu iná</strong>. Ak máte firiem viac, prepnite sa hore v
            lište a vezmite si tú správnu — alebo použite <strong>rozdeľovač</strong> (nižšie).
          </li>
          <li>
            Berie sa <strong>PDF alebo fotka</strong> v prílohe. Mail bez prílohy sa v denníku
            označí ako „bez prílohy“ a nič sa nezaloží — ak nemáte zapnuté{" "}
            <em>Ukladať aj e-maily bez dokladu</em> (nižšie).
          </li>
          <li>
            Viac príloh v jednom maile znamená <strong>viac dokladov</strong> — každá sa spracuje
            zvlášť, najviac však <strong>15</strong> z jedného e-mailu.
          </li>
        </ul>
        <p>
          Adresa sa dá <strong>zmeniť na vlastnú</strong> — tlačidlom „Zvoliť vlastnú“ si namiesto
          náhodného konca zadáte svoje slovo a číslo, napríklad{" "}
          <code>doklady-2026@doklady.faktero.sk</code>. Diakritiku, medzery a veľké písmená si
          Faktero opraví samo a hneď ukáže, ako bude adresa naozaj vyzerať.
        </p>
        <p>
          <strong>Pozor, adresa je zároveň heslo.</strong> Kto ju pozná, vie vám poslať doklad —
          preto sa predvolene generuje s náhodným koncom, ktorý sa nedá uhádnuť z názvu firmy.
          Krátku a logickú adresu si vie domyslieť aj cudzí človek. Ak vlastnú chcete, pridajte do
          nej niečo svoje, čo nie je na prvý pokus zrejmé.
        </p>
        <p>
          Na tej istej stránke je aj <strong>denník posledných mailov</strong> — pri každom vidno,
          ako dopadol. Keď doklad nedorazil, začnite tam. A keby sa adresa dostala tam, kam nemá, dá
          sa vypnúť alebo vymeniť za novú; stará vtedy prestane prijímať. Pri každom maile je aj{" "}
          <strong>zobraziť e-mail</strong> — text pôvodného mailu, napríklad keď dodávateľ do neho
          napísal niečo k platbe.
        </p>
        <p>
          <strong>Povolení odosielatelia.</strong> Na tej istej stránke môžete zapísať adresy alebo
          domény (napr. <code>@dodavatel.sk</code>), od ktorých sa doklady prijímajú — jednu na
          riadok. Mail od niekoho iného sa nezaloží a v denníku bude ako „Odmietnuté — nepovolený
          odosielateľ“. Prázdny zoznam znamená, že doklad prijme od kohokoľvek, kto adresu pozná.
        </p>
        <p>
          <strong>Ukladať aj e-maily bez dokladu.</strong> Keď mail nemá PDF ani fotku dokladu
          (faktúra je priamo v texte alebo len odkaz na stiahnutie), predvolene ostane len v zozname
          posledných mailov. Po zaškrtnutí tejto voľby sa uloží do Nespracovaných ako PDF s textom
          mailu a spracujete ho ako každý iný doklad.
        </p>
        <p>
          <strong>Kontrola odberateľa.</strong> Keď je na doklade iný odberateľ (iné IČO alebo IČ
          DPH) než vaša firma, doklad sa založí, ale s upozornením v poznámke aj v denníku mailov —
          aby sa vám medzi náklady nedostala cudzia faktúra.
        </p>
        <p>
          <strong>Rozdeľovač — jedna adresa pre všetky firmy.</strong> Kto vedie viac firiem (alebo
          účtovníčka s klientmi), nemusí si pamätať adresu každej. V karte <em>Rozdeľovač</em> na
          tej istej stránke je vaša osobná adresa v tvare{" "}
          <code>rozdelovac-…@doklady.faktero.sk</code>. Faktero z každej prílohy prečíta odberateľa
          — IČO, IČ DPH a DIČ; až keď na doklade nie sú, IBAN platiteľa alebo názov — a doklad pošle
          do <em>Nespracovaných</em> tej z vašich firiem, na ktorú je vystavený, s poznámkou, podľa
          čoho ho zaradil. Jeden mail tak môže rozdeliť faktúry aj medzi viac firiem. Vyberá sa len
          z firiem, v ktorých smiete upravovať doklady, a firma, ktorá doklad sama vystavila, sa za
          odberateľa nepovažuje. Doklad, ktorý nesedí na žiadnu vašu firmu, sedí na viac firiem
          alebo si jeho údaje odporujú, sa naslepo nezaradí: počká v zozname{" "}
          <em>Nepriradené doklady</em> (firmy, na ktoré sedí, sú vo výbere označené hviezdičkou),
          kde vyberiete firmu a kliknete na <strong>Priradiť</strong>, prípadne{" "}
          <strong>Zahodiť</strong>. Rozdeľovač sa dá vypnúť a adresa vymeniť za novú. Potvrdenie
          preposielania z Gmailu treba nastaviť na adresu konkrétnej firmy, nie na rozdeľovač.
        </p>
        <p>
          <strong>Nahrať do ktorejkoľvek firmy.</strong> Rozdeľovač je aj v{" "}
          <Link to="/firmy">Správe firiem</Link> a ukáže sa každému, kto má prístup aspoň k dvom
          firmám. Tlačidlom <strong>Nahrať do ktorejkoľvek firmy</strong> vyberiete PDF alebo fotky
          dokladov (do 15 MB) bez prepínania firiem; firmu Faktero určí rovnako ako pri maile.
        </p>
      </>
    ),
  },
  {
    id: "gmail",
    title: "Automatické preposielanie z Gmailu",
    body: (
      <>
        <p>
          Prepošlite si doklady <strong>raz a navždy</strong>: Gmail vie posielať kópiu pošty na inú
          adresu sám. Nastavíte to v Gmaile v{" "}
          <strong>Nastavenia → Preposielanie a POP/IMAP → Pridať adresu na preposielanie</strong>,
          kam vložíte svoju adresu z <Link to="/doklady/mailom">Doklady → Doklady e-mailom</Link>.
        </p>
        <p>
          Google si to musí overiť, a preto pošle <strong>potvrdzovací mail</strong> — lenže pošle
          ho na tú novú adresu, teda k nám. Preto ho <strong>Faktero zachytí a ukáže vám ho</strong>
          : na stránke Doklady e-mailom sa objaví žltý pruh „Google žiada potvrdenie preposielania“.
          Objaví sa sám, netreba obnovovať stránku.
        </p>
        <p>V pruhu je to, čo od vás Google chce:</p>
        <ul>
          <li>
            tlačidlo <strong>Potvrdiť preposielanie</strong> — odkaz od Googlu. Funguje len v
            prehliadači, kde ste prihlásený do <strong>tej istej</strong> schránky;
          </li>
          <li>
            <strong>kód</strong>, keď ho Google poslal — dá sa skopírovať a vložiť priamo v Gmaile
            vedľa tlačidla „Overiť“. Google ho ale posiela len niekedy, väčšinou príde iba odkaz;
          </li>
          <li>
            tlačidlo <strong>Už som potvrdil</strong>, ktorým pruh odpracete — Google nám o
            potvrdení nedá vedieť, takže sám nezmizne.
          </li>
        </ul>
        <p>
          Potom sa vráťte do Gmailu, zapnite{" "}
          <strong>„Preposielať kópiu doručenej pošty na…“</strong> a uložte. Samotné overenie
          preposielanie ešte nezapne.
        </p>
        <p>
          <strong>Odporúčame nepreposielať všetko.</strong> V Gmaile si radšej spravte filter (
          <em>Vyhľadávanie → Vytvoriť filter → Preposlať na</em>) napríklad na maily s prílohou
          alebo na konkrétnych dodávateľov. Inak sa Faktero pokúsi spraviť doklad z každého mailu,
          čo vám príde, a denník sa zaplní hláškami „bez prílohy“.
        </p>
        <p>
          Potvrdenie platí <strong>sedem dní</strong>. Keď ho prešvihnete, jednoducho pridajte
          adresu v Gmaile znova — príde nové.
        </p>
        <p>
          <strong>Prečo je to bezpečné.</strong> Potvrdzovací mail prijmeme len od skutočnej adresy
          Googlu a len vtedy, keď sedí jeho elektronický podpis (SPF a DKIM domény{" "}
          <code>google.com</code>). Podvrhnutý mail „od Googlu“ s cudzím odkazom zahodíme. Z mailu
          si navyše necháme iba kód, odkaz a adresu schránky, z ktorej sa preposiela —{" "}
          <strong>obsah mailu sa nikam neukladá</strong>.
        </p>
      </>
    ),
  },
  {
    id: "mobil",
    title: "V telefóne",
    body: (
      <>
        <p>
          Skenovanie je hlavný dôvod, prečo mať Faktero v telefóne — bloček odfotíte hneď pri
          pokladni a nemusíte ho nosiť domov. Funguje to <strong>aj bez signálu</strong>: doklad sa
          uloží do telefónu a odošle sa, keď sa pripojíte.
        </p>
        <p>
          Faktúru z PDF viete rovnakým spôsobom načítať aj v{" "}
          <Link to="/faktury/skener">Skeneri dokladov</Link> na webe.
        </p>
      </>
    ),
  },
  {
    id: "odpocet-dph",
    title: "Odpočet DPH z bločkov",
    body: (
      <>
        <p>
          Bloček je zjednodušená faktúra — do kontrolného výkazu ide do časti <strong>B.3</strong>,
          nie medzi bežné prijaté faktúry. Do 3 000 € odpočítanej dane za obdobie sa vykazuje
          sumárne, nad túto hranicu sa rozpisuje po dodávateľoch (vtedy je potrebné IČ DPH
          dodávateľa).
        </p>
        <p>
          Keď si z dokladu daň neodpočítavate, prepnite na ňom <strong>Odpočítanie dane</strong> —
          do výkazu potom nevstúpi.
        </p>
      </>
    ),
  },
  {
    id: "schvalovanie",
    title: "Schvaľovanie dokladov",
    body: (
      <>
        <p>
          V <Link to="/nastavenia/schvalovanie">Nastavenia → Schvaľovanie dokladov</Link> zapnete,
          ktoré doklady sa schvaľujú (bločky, prijaté, vystavené faktúry), sumu, pod ktorou sa
          schvália samy, a či sa vystavená faktúra smie odoslať až po schválení. Platí to pre
          doklady pridané od zapnutia.
        </p>
        <p>
          <strong>Kde to nájdete:</strong> kliknite vpravo hore na avatar (krúžok s písmenom)
          a v časti <strong>Nastavenia</strong> vyberte <strong>Schvaľovanie dokladov</strong>.
          Schvaľovanie zapnete aj vypnete voľbou <strong>Schvaľovať doklady</strong> a zmenu potvrdíte
          tlačidlom <strong>Uložiť</strong>. Meniť to smie majiteľ alebo správca firmy.
        </p>
        <p>
          <strong>Schvaľovacia cesta</strong> má úrovne od najnižšej po najvyššiu, v každej jedného
          alebo viac schvaľovateľov. Schválenie vyššou úrovňou platí aj za nižšie. Pravidlá cesty
          (dodávateľ podľa IČO, suma od, predkontácia, druh dokladu) určia, ktorá cesta sa použije;
          inak predvolená. Bez ciest stačí jedno schválenie majiteľom, správcom alebo účtovníkom.
        </p>
        <p>
          Do úrovne cesty sa dá namiesto konkrétneho človeka vybrať{" "}
          <strong>manažér zákazky dokladu</strong> (projektový manažér). Doklad zaradený na zákazku
          potom schvaľuje jej manažér — ten sa nastavuje na detaile{" "}
          <Link to="/zakazky">zákazky</Link>. Keď doklad na zákazke nie je alebo zákazka manažéra
          nemá, táto úroveň sa preskočí.
        </p>
        <p>
          Doklady čakajúce na vás sú v <Link to="/schvalovanie">Doklady → Na schválenie</Link> aj v
          zvončeku; schváliť, vrátiť na opravu či zamietnuť ich viete hromadne aj na detaile
          dokladu. Do Pohody, do mesačného balíka a do príkazu na úhradu idú len schválené. Vrátený
          doklad sa po oprave vráti na schválenie odznova.
        </p>
        <p>
          Schvaľovať sa dajú aj <strong>nespracované doklady</strong> (bloček či faktúra z nich
          vznikne až po schválení) a <strong>vyúčtovanie výdavkov</strong> (schvaľuje sa po
          uzavretí). V tabuľke <strong>Povolenia používateľov</strong> nastavíte každému zvlášť
          Schvaľovanie, Zrušenie schválenia, Vrátenie a Zamietnutie; majiteľ má vždy všetko. Keď je
          zapnuté odoslanie až po schválení, neschválenú vystavenú faktúru server neodošle ani z
          appky, ani cez API.
        </p>
        <p>
          <strong>Moje úlohy</strong> (v menu hneď pod Prehľadom, s počtom) zhrnú na jednej stránke
          všetko, čo čaká práve na vás: doklady na vaše schválenie, komentáre, v ktorých vás kolega
          označil, a nespracované doklady na kontrolu. Komentár po vybavení označte tlačidlom{" "}
          <strong>Vyriešiť</strong> — zmizne z vašich úloh aj zo zvončeka. Keď komentár označil
          viacerých kolegov, každý ho rieši za seba. Na stránku sa dostanete aj zo zvončeka cez{" "}
          <Link to="/moje-ulohy">Všetky moje úlohy</Link>.
        </p>
      </>
    ),
  },
  {
    id: "vyuctovanie",
    title: "Vyúčtovanie výdavkov zamestnanca",
    body: (
      <>
        <p>
          Bločky a faktúry, ktoré zaplatil zamestnanec, zhrnie{" "}
          <Link to="/doklady/vyuctovania">Doklady → Vyúčtovanie výdavkov</Link>. Vyúčtovanie má tri
          typy: <strong>poskytnutá záloha</strong> (rozdiel sa doplatí alebo vráti),{" "}
          <strong>vlastné zdroje zamestnanca</strong> (firma preplatí celú sumu) a{" "}
          <strong>firemná debetná karta</strong> (nič sa nedopláca, zamestnanec len preukazuje
          výdavky).
        </p>
        <ul>
          <li>
            Najrýchlejšie: v Bločkoch alebo Prijatých faktúrach označte doklady a kliknite na{" "}
            <em>Vyúčtovanie</em> — vytvoríte nové alebo pridáte do existujúceho.
          </li>
          <li>
            Výsledok („Firma doplatí zamestnancovi 166,50 EUR“) a <strong>PDF na podpis</strong>{" "}
            zamestnanca a schvaľujúceho.
          </li>
          <li>
            Účtovné nastavenia vyúčtovania (predkontácia, členenie DPH, dátum účtovania) sa doplnia
            dokladom, ktoré ich ešte nemajú.
          </li>
          <li>
            Bloček vo vyúčtovaní ide do Pohody ako <strong>interný doklad</strong>, nie ako výdaj z
            firemnej pokladne. Prijatú faktúru vo vyúčtovaní hromadný príkaz na úhradu vynechá —
            dodávateľa už zaplatil zamestnanec.
          </li>
          <li>
            Doklad môže byť len v jednom vyúčtovaní. Uzavreté vyúčtovanie sa dá znova otvoriť.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: "kos",
    title: "Kôš, komentáre a poznámky",
    body: (
      <>
        <p>
          Zmazaný doklad ide do <strong>koša</strong> (tlačidlo Kôš v Dokladoch). Do 90 dní sa dá
          obnoviť aj s párovaním na pohyb v banke, potom sa kôš vysype sám aj so skenom.
        </p>
        <p>
          Na detaile dokladu sú <strong>komentáre</strong> — otázka účtovníčke, vysvetlenie výdavku.
          Označený kolega dostane upozornenie do zvončeka.
        </p>
        <p>
          Pri poznámke si viete opakované texty uložiť ako <strong>preddefinované</strong> a potom
          ich len vyberať. Číselník je v <strong>Nastavenia → Preddefinované poznámky</strong>{" "}
          (alebo cez „Spravovať poznámky…“ priamo pri poli): každá poznámka má názov, text a agendy,
          kde sa ponúka — vystavené a prijaté faktúry, bločky, Nespracované.
        </p>
        <p>
          <strong>Prílohy a presun.</strong> K dokladu sa dá priložiť ďalší súbor (dodací list,
          druhá strana). Keď sa druhá strana či dodací list nahrali ako saminý doklad, tlačidlom{" "}
          <strong>Presunúť ako prílohu</strong> ho pripojíte k správnemu dokladu, prijatej či
          vystavenej faktúre — pôvodný záznam ide do koša.
        </p>
        <p>
          <strong>Pravidlo automatického účtovania</strong> doplní kódy samo; doklad, ktorý ich má z
          pravidla, má pri zaúčtovaní hviezdičku. Keď má dodávateľ pravidiel viac, vyberiete iné cez{" "}
          <em>Použiť pravidlo</em>. Zoznam sa dá zoradiť kliknutím na hlavičku stĺpca a stiahnuť do
          Excelu.
        </p>
        <p>
          Odovzdaný doklad je <strong>zamknutý</strong> — jeho sumy, dátumy ani zaúčtovanie sa
          nedajú zmeniť, kým ho nevrátite z Pohody.
        </p>
      </>
    ),
  },
];

function Page() {
  return (
    <PrelozenyManual
      category="Pomoc · Doklady"
      title="Doklady a skenovanie"
      intro={
        <p>
          Bločky a drobné výdavky — odfotené, načítané z eKasa QR kódu alebo nahraté ako PDF, vždy
          pripravené pre účtovníčku.
        </p>
      }
      sections={sections}
    />
  );
}
