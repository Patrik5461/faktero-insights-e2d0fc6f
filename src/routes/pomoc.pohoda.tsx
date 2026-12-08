import { createFileRoute, Link } from "@tanstack/react-router";
import { preloz } from "@/lib/i18n/jazyk";
import type { HelpSection } from "@/components/faktero/HelpArticle";
import { PrelozenyManual } from "@/lib/i18n/prelozStrom";

export const Route = createFileRoute("/pomoc/pohoda")({
  head: ({ match }) => ({
    meta: [
      { title: preloz(match.context.jazyk, "Pomoc — Prepojenie s Pohodou — Faktero") },
      {
        name: "description",
        content: preloz(
          match.context.jazyk,
          "Ako dostať doklady z Faktera do programu POHODA: mesačné podklady mailom, automatické odosielanie a priame prepojenie, pri ktorom si Pohoda doklady vezme sama.",
        ),
      },
      { property: "og:url", content: "https://www.faktero.sk/pomoc/pohoda" },
    ],
    links: [{ rel: "canonical", href: "https://www.faktero.sk/pomoc/pohoda" }],
  }),
  component: Page,
});

const sections: HelpSection[] = [
  {
    id: "tri-cesty",
    title: "Tri spôsoby, vyberte si jeden",
    body: (
      <>
        <p>Doklady sa dajú do Pohody dostať tromi spôsobmi. Líšia sa len tým, kto nesie súbor:</p>
        <ol>
          <li>
            <strong>Stiahnem a pošlem sám</strong> — v{" "}
            <Link to="/exporty">Účtovníctvo → Účtovné exporty</Link> vyberiete mesiac a stiahnete
            ZIP.
          </li>
          <li>
            <strong>Odíde mailom samo</strong> — 5. v mesiaci, keď si to zapnete.
          </li>
          <li>
            <strong>Pohoda si to vezme sama</strong> — priame prepojenie, žiadne súbory ani maily.
          </li>
        </ol>
        <p>
          Všetky tri si pamätajú, čo už odišlo, takže sa doklad neodovzdá dvakrát. Pokojne ich aj
          kombinujte — keď si účtovníčka niečo natiahne konektorom, mail jej to už znova nepošle.
        </p>
      </>
    ),
  },
  {
    id: "skratky",
    title: "Najprv predkontácie z Pohody (5 minút, oplatí sa)",
    body: (
      <>
        <p>
          V <Link to="/uctovnictvo/predkontacie">Účtovníctvo → Predkontácie a členenie DPH/KV</Link>{" "}
          si načítajte <strong>číselník predkontácií</strong> (napr. <code>1Fp</code> — nákup
          materiálu, 501/321) a <strong>členení DPH</strong> (napr. <code>PD</code>) priamo z Pohody
          účtovníčky. Tri cesty:
        </p>
        <ul>
          <li>
            <strong>Konektorom</strong> — tlačidlo <em>Načítať pri ďalšom behu</em>; konektor sa
            Pohody opýta sám a odpoveď uloží.
          </li>
          <li>
            <strong>XML súborom</strong> — stiahnite žiadosť, v Pohode ju načítajte cez Súbor →
            Dátová komunikácia → XML import a súbor s odpoveďou nahrajte späť.
          </li>
          <li>
            <strong>Tabuľkou</strong> — CSV alebo Excel so stĺpcami Kód, Popis (prípadne Agenda, MD,
            D). Kódy sa dajú aj ručne pridať a upraviť.
          </li>
        </ul>
        <p>
          Na tej istej stránke nastavíte, čo sa použije{" "}
          <strong>predvolene podľa druhu dokladu</strong> — vydaná faktúra, zálohová, dobropis,
          prijatá faktúra, <strong>bloček</strong>, pokladňa a banka — a predkontácie pre bankové
          pohyby podľa označenia platby. Pri zaúčtovaní prijatej faktúry, v Dokladoch (tlačidlo{" "}
          <em>Predkontácia</em> pri vybraných bločkoch) aj v pravidlách sa kódy potom vyberajú zo
          zoznamu s popisom.
        </p>
        <p>
          Pri každom kóde v číselníku sa dá zaškrtnúť,{" "}
          <strong>pri ktorých dokladoch sa ponúka</strong> (napr. len bločky), a{" "}
          <strong>kategória nákladu</strong>, pre ktorú sa použije sám — bloček s kategóriou Palivo
          tak dostane PHM bez klikania. Kód (v zoznamoch sa volá aj <strong>účtovná položka</strong>
          ) môže mať <strong>typ dokladu</strong> (faktúra, bloček) a <strong>typ platby</strong>{" "}
          (hotovosť, karta, prevod) — doklad, ktorý na ne sedí, ho má v ponuke navrchu. V ponuke je
          najprv názov, potom kód a účty. Poradie: kód na doklade, pravidlo automatického účtovania,
          kategória, predvolený kód druhu dokladu. Doklad sa dá aj{" "}
          <strong>rozúčtovať na viac predkontácií a členení</strong>; v Pohode potom kódy nesú
          položky a hlavička dostane kód prvej položky (alebo predkontáciu nastavenú pre rozúčtované
          doklady).
        </p>
        <p>
          <strong>Bločky do Pohody</strong> idú buď všetky ako prijaté faktúry, alebo{" "}
          <em>podľa spôsobu platby</em>: hotovosť ako výdavkový pokladničný doklad, karta do
          Ostatných záväzkov, prevod ako prijatá faktúra. Prepína sa to na stránke Predkontácie a
          členenie DPH/KV. Na doklade sa dá vybrať aj <strong>členenie kontrolného výkazu</strong>{" "}
          (B1, B2, B3, C2 alebo „nezahŕňať“); bloček označený B2 ide aj vo Fakteri do časti B.2 s
          číslom a IČ DPH dodávateľa.
        </p>
        <p>
          Z Pohody sa načítajú aj <strong>strediská, činnosti a číselné rady</strong> (záložky v
          číselníku). Predvolený číselný rad pre prijaté faktúry, bločky, pokladňu a interné doklady
          a predvolené stredisko nastavíte na tej istej stránke; doklad môže mať vlastné. Pri
          doklade sa dá zadať aj zákazka a interná poznámka pre účtovníčku; párovací symbol sa
          vyplní z variabilného symbolu a k bločkom aj prijatým faktúram ide odkaz na sken.
        </p>
        <p>
          Predkontácia môže mať <strong>účtovanie pomerom</strong> — napríklad 80/20 alebo auto s
          odpočtom DPH 50 % od roku 2026. Doklad s takou predkontáciou sa do Pohody rozúčtuje sám a
          výkazy k DPH odpočítajú len príslušnú časť dane. Pomer ide na <strong>celý doklad</strong>{" "}
          (predkontácia v hlavičke) aj na <strong>položku</strong>: pri bločku z čerpačky dáte
          predkontáciu s pomerom len k nafte a bageta ostane s predkontáciou dokladu — v tabuľke
          položiek je pri každej sadzba DPH a výber predkontácie. Predkontácia s agendou{" "}
          <em>Ostatné záväzky</em> pošle faktúru do tejto agendy. O agende rozhoduje predkontácia
          hlavičky. Keď je takýto kód len v riadku rozúčtovania, faktúra ide ako prijatá faktúra a
          Pohoda kód v nej nenájde. Kontrola pred odovzdaním v Exportoch na to upozorní.
        </p>
        <p>
          Účtovná kancelária nastaví jednu firmu a ostatným ju skopíruje: tlačidlo{" "}
          <strong>Kopírovať do iných firiem</strong> na stránke Predkontácie a členenie DPH/KV
          prenesie číselník (aj s účtami a pomermi) a predvolené kódy do vybraných firiem, najviac
          desiatich naraz.
        </p>
        <p>
          Doklad z <strong>uzamknutého obdobia</strong> dostane v Pohode dátum zaúčtovania prvý deň
          po uzávierke. Voľbu posielať aj položky dokladu nájdete na stránke Predkontácie a členenie
          DPH/KV, viac pokladní spravujete v Účtovníctvo → Pokladne.
        </p>
        <p>
          Pohoda pozná predkontáciu len podľa <strong>skratky</strong> (napr. <code>1Fp</code>), nie
          podľa účtov. Ak máte predkontácie pomenované účtami (napr. <code>501000 325000</code> po
          prechode z Doklada), Faktero ich preloží na skratku z číselníka Pohody s rovnakými účtami,
          inak podľa tabuľky <strong>Skratky predkontácií v Pohode</strong> na stránke Predkontácie
          a členenie DPH/KV (sekcia Nastavenia exportu). Bez skratky pôjde doklad bez predkontácie a
          kontrola pred odovzdaním na to upozorní. Položka „ako doklad“ dostane predkontáciu dokladu
          a každá položka aj členenie KV DPH dokladu — aj s členením DPH PN.
        </p>
        <p>
          <strong>Daňový doklad k prijatej platbe</strong> (záloha) ide do Pohody ako interný doklad
          s dátumom dodania a dátumom KV DPH = deň prijatia platby. Predkontáciu berie len z poľa{" "}
          <em>Predkontácia – daňový doklad k platbe (záloha)</em> v Predvolených — predkontácia
          faktúr (tržby) sa pri zálohe nepoužije. Kým ju nevyplníte, detail dokladu aj kontrola pred
          odovzdaním na to upozornia.
        </p>
        <p>
          Bez predkontácií Pohoda doklady naimportuje bez chyby, ale zaúčtovanie si ku každému
          doklikáva ručne — teda presne tú prácu, ktorú mal export ušetriť.
        </p>
        <p>
          <strong>E-mail účtovníčky</strong>, na ktorý chodia mesačné podklady, je v{" "}
          <Link to="/uctovnictvo/pohoda">Účtovníctvo → Prepojenie s Pohodou</Link>.
        </p>
      </>
    ),
  },
  {
    id: "mesacne",
    title: "Mesačné podklady",
    body: (
      <>
        <p>
          V <Link to="/exporty">Účtovných exportoch</Link> vyberiete mesiac a Faktero povie, koľko z
          neho ešte neodišlo. Vznikne jeden ZIP:
        </p>
        <ul>
          <li>XML na priamy import do Pohody — vydané faktúry, prijaté doklady, pokladňa</li>
          <li>súpisky v CSV na kontrolu</li>
          <li>PDF faktúr a skeny dokladov</li>
        </ul>
        <p>
          Keď máte zapnuté číselníky (adresár, sklad, zákazky), sú v balíku tiež — každý ako vlastný
          súbor, aby si účtovníčka naimportovala len to, čo chce. Balík teda nesie to isté čo priame
          prepojenie.
        </p>
        <p>
          <strong>Stiahnuť balík</strong> nič nezapisuje, takže sa dá stiahnuť koľkokrát chcete.{" "}
          <strong>Označiť za odovzdané</strong> a <strong>Poslať účtovníčke</strong> si už
          zapamätajú, čo odišlo, a nabudúce priložia len nové doklady.
        </p>
        <p>
          Pri odoslaní mailom platí strop na prílohy. Keď sa PDF a skeny nezmestia, balík odíde bez
          nich a v maile je o tom poznámka — údaje na zaúčtovanie sú dôležitejšie než obrázky a
          doklady zostanú vo Fakteru.
        </p>
      </>
    ),
  },
  {
    id: "automaticky",
    title: "Automatické odosielanie 5. v mesiaci",
    body: (
      <>
        <p>
          V <Link to="/uctovnictvo/pohoda">Účtovníctvo → Prepojenie s Pohodou</Link> zaškrtnite{" "}
          <strong>Posielať automaticky</strong>. Podklady za minulý mesiac potom odídu 5. ráno samy
          na adresu účtovníčky.
        </p>
        <p>
          Piaty preto, že dovtedy bývajú doklady doplnené a zároveň ostáva čas do daňových termínov.
        </p>
        <p>
          Je to <strong>vypnuté, kým to nezapnete</strong> — e-mail odchádza v mene vašej firmy,
          takže to musí byť vedomé rozhodnutie. Posiela sa vždy len to, čo ešte neodišlo.
        </p>
      </>
    ),
  },
  {
    id: "konektor",
    title: "Priame prepojenie — Pohoda si doklady vezme sama",
    body: (
      <>
        <p>
          Najpohodlnejšia cesta. Raz denne v noci si Pohoda stiahne doklady, ktoré v nej ešte nie
          sú, načíta ich a pošle späť správu o tom, ako import dopadol. Vďaka tomu Faktero vie,
          ktoré doklady sa naozaj založili a <strong>aké čísla dostali</strong>.
        </p>
        <p>
          <strong>Most ide obojsmerne.</strong> Pri tom istom behu si Faktero od Pohody vypýta faktúry
          zmenené od poslednej synchronizácie aj s ich úhradami (záložka Likvidácia). Keď účtovníčka
          v Pohode spáruje platbu s faktúrou, Faktero ju označí ako uhradenú — vydanú aj prijatú, aj
          čiastočne. Faktúru, ktorú má Faktero zaplatenú inak (z banky alebo ručne), druhýkrát
          nezaplatí, len to ukáže ako rozdiel. Vypnúť sa to dá v Účtovníctvo → Prepojenie s Pohodou
          (Úhrady z Pohody do Faktera).
        </p>
        <p>
          <strong>Nič sa neinštaluje.</strong> POHODA vie import spustiť sama z príkazového riadku,
          takže celé prepojenie je priečinok s dávkovým súborom a jedna naplánovaná úloha Windows.
          Neotvárajú sa žiadne porty — von ide len bežné zabezpečené spojenie, rovnako ako keby si
          niekto otvoril webovú stránku.
        </p>
        <p>
          Pohoda ani nemusí byť spustená; dávkový súbor si ju otvorí a po skončení zavrie. Počítač
          však musí byť v tom čase zapnutý — keď nie je, prenos sa vynechá a doklady prídu ďalšiu
          noc.
        </p>
      </>
    ),
  },
  {
    id: "konektor-navod",
    title: "Ako prepojenie zapnúť",
    body: (
      <>
        <ol>
          <li>
            V <Link to="/uctovnictvo/pohoda">Účtovníctvo → Prepojenie s Pohodou</Link> dole kliknite
            na <strong>Stiahnuť balíček pre účtovníčku</strong> a pošlite jej ho.
          </li>
          <li>
            Účtovníčka priečinok skopíruje na počítač, kde je POHODA — ideálne{" "}
            <code>C:\Faktero</code>, teda cesta bez medzier a diakritiky.
          </li>
          <li>
            V súbore <code>faktero-pohoda.cmd</code> vyplní tri riadky: cestu k Pohode a
            prihlasovacie meno a heslo do nej. V súbore <code>firmy.txt</code> skontroluje názov
            databázy účtovnej jednotky (nájde ho v Pohode v <em>Súbor → Účtovné jednotky</em>,
            stĺpec Databáza).
          </li>
          <li>
            Dvakrát klikne na ten istý súbor a pozrie sa, čo vypíše. Prvý beh najlepšie vtedy, keď v
            Pohode nikto nepracuje.
          </li>
          <li>
            Keď prvý beh prejde, spustí <code>nastav-ulohu.cmd</code> — založí naplánovanú úlohu na
            druhú hodinu v noci.
          </li>
        </ol>
        <p>
          V priečinku vzniká <code>protokol.txt</code>, kde je vidieť, čo sa kedy stalo. Keď niečo
          nesedí, začnite tam.
        </p>
        <p>
          <strong>Keď prepojenie prestane chodiť, ozveme sa.</strong> Po týždni ticha vám príde
          e-mail — doklady sa medzitým nestratia, čakajú a odídu, hneď ako sa spojenie obnoví.
        </p>
        <p>
          <strong>Viac firiem v jednom priečinku.</strong> Účtovníčka s viacerými klientmi má jeden
          priečinok a jednu naplánovanú úlohu. Každá firma je jeden riadok v <code>firmy.txt</code>{" "}
          v tvare <code>KĽÚČ;DATABÁZA;NÁZOV</code> — ďalšieho klienta pridá tak, že z jeho balíčka
          skopíruje posledný riadok do svojho <code>firmy.txt</code>.
        </p>
        <p>
          <strong>Jeden kľúč pre všetky firmy.</strong> Keď v balíčku vyberiete viac firiem, dostanú
          všetky jeden spoločný kľúč a v riadku každej je za zavináčom jej IČO:{" "}
          <code>fk_live_…@12345678;DATABÁZA;NÁZOV</code>. Keď vyberiete všetky firmy, ktoré
          spravujete, kľúč platí aj pre tie, ktoré pribudnú — nového klienta pridáte tak, že
          skopírujete hociktorý riadok a prepíšete IČO, databázu a názov. Nová firma vo Fakteri sa v
          Pohode sama nezaloží: účtovnú jednotku treba v Pohode vytvoriť a doplniť jej riadok. Pri
          kľúči pre vybrané firmy si pre ďalšieho klienta stiahnite nový balíček.
        </p>
        <p>
          <strong>Prelom rokov.</strong> Na začiatku roka sa ešte účtuje aj do databázy minulého
          roka. Do riadku firmy stačí pridať štvrté pole — názov databázy minulého roka:{" "}
          <code>KĽÚČ;DATABÁZA;NÁZOV;DATABÁZA_MINULÝ_ROK</code>. Doklady s dátumom z minulého roka
          potom pôjdu do nej, tohtoročné do bežnej databázy. Po uzavretí minulého roka štvrté pole
          zmažte. Balíčky stiahnuté pred 6. 10. 2026 to ešte nevedia — stiahnite si balíček znova
          (stačí vymeniť <code>faktero-pohoda.cmd</code>, <code>firmy.txt</code> ostáva).
        </p>
        <p>
          Kľúč je vložený priamo v súbore a dá sa kedykoľvek zneplatniť v{" "}
          <Link to="/api-kluce">Nastavenia → API kľúče</Link>. Prepojenie zrušíte zmazaním
          naplánovanej úlohy alebo celého priečinka.
        </p>
      </>
    ),
  },
  {
    id: "co-chodi",
    title: "Čo do Pohody chodí",
    body: (
      <>
        <p>Vždy:</p>
        <ul>
          <li>
            <strong>vydané faktúry</strong>, zálohové faktúry a dobropisy — s textom faktúry,
            položkami, zľavami a s predkontáciou, členením, strediskom a činnosťou, ak ste ich{" "}
            <Link to="/pomoc/faktury">zaúčtovali</Link>
          </li>
          <li>
            <strong>prijaté doklady</strong> — bločky a pokladničné doklady, s rozpisom DPH po
            sadzbách
          </li>
          <li>
            <strong>prijaté faktúry</strong> — konektor posiela tie, ktoré ste vo Fakteri{" "}
            <Link to="/pomoc/prijate-faktury">zaúčtovali</Link>, s predkontáciou, členením DPH,
            číslom faktúry dodávateľa a dátumom dodania. V mesačnom odovzdaní účtovníčke idú všetky
            prijaté faktúry za mesiac.
          </li>
          <li>
            <strong>pokladňa</strong> — príjmové a výdavkové doklady
          </li>
        </ul>
        <p>
          Naviac, keď si ich zapnete v Účtovníctvo → Predkontácie a členenie DPH/KV, sekcia
          Nastavenia exportu (IČO z mena v Prepojení s Pohodou):
        </p>
        <ul>
          <li>
            <strong>adresár</strong> — odberatelia idú do Pohody aj vtedy, keď im ten mesiac nič
            nefakturujete. Zmenený kontakt sa prepíše, nezaloží sa druhý.
          </li>
          <li>
            <strong>IČO z mena</strong> — partner bez IČO (zahraničná firma, fyzická osoba) dostane
            stabilný náhradný identifikátor odvodený z mena a krajiny (napr. FK3A9F12C0), takže ho
            Pohoda v adresári spáruje vždy s tou istou kartou.
          </li>
          <li>
            <strong>skladové karty</strong> — číselník zásob. Potrebuje vyplnené členenie skladu.
          </li>
          <li>
            <strong>skladové pohyby</strong> — príjemky a výdajky, aby v Pohode sedeli aj{" "}
            <strong>stavy</strong> skladu, nielen karty. Potrebuje zapnuté skladové karty.
          </li>
          <li>
            <strong>zákazky</strong> — a čo je hlavné, faktúra potom v Pohode nesie zákazku, takže z
            nej vidno výnos po zákazkách.
          </li>
        </ul>
        <p>
          <strong>Text vydanej faktúry.</strong> Do textu v hlavičke faktúry v Pohode ide text
          predkontácie z vášho číselníka (napríklad „Tržby za služby“); keď predkontácia text nemá,
          ide tam to, čo fakturujete (text nad položkami). Do položiek faktúry v Pohode idú len
          skutočné položky — text faktúry sa medzi ne <strong>nepridáva</strong>.
        </p>
        <p>
          <strong>Bločky</strong> idú do Pohody predvolene po položkách. Bloček bez položiek dostane položky
          podľa rozpisu DPH (jedna na každú sadzbu). Zaokrúhlenie hotovosti na 5 centov ide ako
          samostatná položka <strong>Centové zaokrúhlenie</strong> — bez DPH (nepodlieha DPH) a s KV
          „nezahŕňať“, tak ako ho píše účtovníčka. Keď máte nastavenú predkontáciu pre zaokrúhlenie
          (pozri nižšie), položka sa volá Zaokrúhlenie a dostane túto predkontáciu.
        </p>
        <p>
          <strong>Prijatý daňový doklad k poskytnutej platbe</strong> (dodávateľ vám ho pošle po
          zaplatení zálohy) ide ako <strong>interný doklad</strong> s členením DPH pre prijaté
          plnenia (PD) a KV B.2, s dátumom odpočtu podľa dňa platby. Potrebuje vlastnú predkontáciu
          (napríklad 343/314) — viac v manuáli{" "}
          <Link to="/pomoc/prijate-faktury" hash="prijate-danove">
            Prijaté faktúry
          </Link>
          .
        </p>
        <p>
          Firma, ktorá <strong>nie je platiteľ DPH</strong>, posiela prijaté doklady bez rozpisu DPH
          — s cenou „bez DPH“, členením PN a bez kontrolného výkazu. Celá suma je náklad.
        </p>
        <p>
          Pri priamom prepojení sa navyše k faktúre pripne <strong>odkaz na jej PDF</strong> — v
          Pohode ho účtovníčka nájde v záložke Dokumenty a otvorí jedným kliknutím. Dá sa vypnúť.
        </p>
      </>
    ),
  },
  {
    id: "vypis",
    title: "Bankový výpis z banky do Pohody",
    body: (
      <>
        <p>
          <Link to="/uctovnictvo/konvertory" search={{ tab: "vypis" }}>
            Účtovníctvo → Konvertory
          </Link>
          , záložka Bankový výpis → Pohoda, vezme výpis stiahnutý z internetbankingu a vyrobí z neho
          súbor, ktorý POHODA načíta ako bankové doklady.
        </p>
        <p>
          <strong>Keď banka ponúka XML, nahrajte XML</strong> — v internetbankingu mu hovoria{" "}
          <em>SEPA XML</em> alebo <em>camt.053</em>. Suma, variabilný symbol aj protistrana sú v ňom
          vlastnými poľami, takže sa nič nerozpoznáva a nič sa nemôže prečítať zle; načíta sa hneď,
          bez čakania. <strong>PDF</strong> zvládne tiež, aj naskenované, ale riadky z neho treba
          prejsť očami.
        </p>
        <p>
          Popis, protistranu aj symboly si viete pred vývozom prepísať — doklad potom v Pohode rovno
          sedí a účtovník ho neopravuje. Odčiarknutý riadok sa nevyvezie.
        </p>
        <p>
          <strong>Označenie platby</strong> hovorí, čím ten pohyb je — bankový poplatok, daň, mzda,
          úhrada faktúry, platba kartou… Výpis to sám nepovie a pritom práve podľa toho sa účtuje.
          Predvyplní sa odhadom (pri XML aj podľa kódu operácie od banky) a vy ho prepíšete. Do
          Pohody ide ako <em>poznámka dokladu</em>, do SEPA XML ako účel platby.
        </p>
        <p>
          A hlavne: ku každému označeniu si viete zadať <strong>vlastnú predkontáciu</strong> z
          Pohody. Poplatok, daň a úhrada faktúry sa účtujú každé inam, takže doklad potom príde
          rovno zaúčtovaný a účtovník ho nepredkontováva. Čo necháte prázdne, dostane spoločnú
          predkontáciu. Predkontácie patria firme — vyplní ich jeden človek a majú ich všetci;
          nastavujú sa aj tu na tejto stránke, v sekcii <em>Predkontácie podľa označenia platby</em>
          .
        </p>
        <p>
          Von idú dva súbory a každý patrí inam. <strong>SEPA XML (camt.053)</strong> do{" "}
          <em>Banka → Načítanie výpisov</em>: Pohoda ho vezme ako výpis od banky a platby si spáruje
          podľa variabilného symbolu. <strong>XML pre Pohodu</strong> je dávka dokladov do{" "}
          <em>Súbor → Dátová komunikácia → XML import</em>. Keď sa zamenia, Pohoda odpovie jedinou
          vetou — že súbor nezodpovedá stanovenej štruktúre formátu SEPA XML.
        </p>
      </>
    ),
  },
  {
    id: "brany",
    title: "Výpis z platobnej brány (Stripe, PayPal, GoPay, Comgate, Barion, Mollie, Packeta)",
    body: (
      <>
        <p>
          Na vedľajšej záložke Platobná brána → Pohoda nahrajte namiesto bankového výpisu{" "}
          <strong>CSV export z brány</strong>. Faktero z neho spraví výpis, aký by poslala banka:
          každá platba zákazníka je príjem, poplatok brány je samostatný výdaj s označením{" "}
          <em>Bankový poplatok</em> a výber na váš bankový účet je výdaj s označením{" "}
          <em>Prevod medzi vlastnými účtami</em>. S predkontáciami podľa označenia tak príde do
          Pohody rovno zaúčtovaný.
        </p>
        <ul>
          <li>
            <strong>Stripe</strong> — Reports → Balance →{" "}
            <em>Itemized balance change from activity</em> (CSV). Export platieb z prehľadu Payments
            výbery na účet neobsahuje.
          </li>
          <li>
            <strong>PayPal</strong> — Activity → Download → CSV (všetky transakcie). Čakajúce a
            zablokované sumy sa vynechajú.
          </li>
          <li>
            <strong>GoPay</strong> — Obchodné účty → Výpisy → CSV (formát B a vyšší).
          </li>
          <li>
            <strong>Comgate</strong> — export platieb v CSV; výbery na účet sa poskladajú z dátumu a
            sumy prevodu.
          </li>
          <li>
            <strong>Barion</strong> — denný výpis v CSV.
          </li>
          <li>
            <strong>Mollie</strong> — Reports → Settlements → konkrétne vyúčtovanie → CSV. Zadržané
            poplatky („Withheld fees“) sú výdaj a celé vyúčtovanie jeden výber na účet.
          </li>
          <li>
            <strong>Packeta</strong> — Faktúry → formát CSV v7 (účet v angličtine). Vybraná dobierka
            je príjem, služby Packety výdaj; výplata dobierok príde na bankový výpis.
          </li>
          <li>
            <strong>Iná brána</strong> (Global Payments, Fulfillment…) — údaje prepíšte do{" "}
            <em>všeobecnej šablóny</em>, ktorú stiahnete na stránke výpisu. Stĺpce: dátum, typ
            (platba, poplatok, výber, vrátenie), suma, poplatok, mena, variabilný symbol,
            protistrana, popis.
          </li>
        </ul>
        <p>
          Variabilný symbol sa vezme z čísla objednávky (napr. <em>WC-1234</em> → 1234), takže
          Pohoda aj Faktero platbu spárujú s faktúrou. Výpis je vždy v jednej mene — pohyby v inej
          mene sa vynechajú a stránka to povie. V Pohode zvoľte banku, ktorú máte pre bránu
          založenú.
        </p>
        <p>
          Ten istý export sa dá nahrať aj do Faktera (<em>Bankové účty → Nahrať výpis</em>). Brána
          sa založí ako ďalší účet, platby sa spárujú s faktúrami a mesačne z nej vznikne aj vlastný
          výpis. Opakované nahranie toho istého exportu nič nezdvojí.
        </p>
      </>
    ),
  },
  {
    id: "pravidla",
    title: "Automatické účtovanie",
    body: (
      <>
        <p>
          <Link to="/uctovnictvo/zauctovanie" search={{ tab: "pravidla" }}>
            Účtovníctvo → Automatické účtovanie
          </Link>
          : napríklad „keď dodávateľ obsahuje <em>Slovnaft</em>, doplň kategóriu Palivo a
          predkontáciu PHM“ alebo „platené kartou v reštaurácii → bez odpočtu DPH“.
        </p>
        <ul>
          <li>
            Podmienky: časť názvu dodávateľa, IČO, spôsob úhrady, <strong>kto doklad nahral</strong>
            , <strong>predmet a odosielateľ mailu</strong>, s ktorým doklad prišiel, krajina
            dodávateľa a stály variabilný symbol. Vyplnené musia platiť naraz; pravidlo podľa
            partnera alebo VS má prednosť pred ostatnými. Podrobne v manuáli{" "}
            <Link to="/pomoc/automaticke-zauctovanie">Automatické zaúčtovanie</Link>.
          </li>
          <li>
            Poznámka môže obsahovať premenné podľa dátumu dokladu: <code>#MM#</code>,{" "}
            <code>#YYYY#</code>, <code>#MM/YYYY#</code>, <code>#MMYYYY#</code> a{" "}
            <code>#MM-1/YYYY#</code> (predchádzajúci mesiac) — napr. „Telefón #MM-1/YYYY#“.
          </li>
          <li>
            Pravidlo platí pre to, čo zvolíte v poli <strong>Platí pre</strong>: bločky, prijaté
            faktúry, <strong>vystavené faktúry</strong> alebo <strong>banku</strong>. Staršie
            pravidlá platia pre bločky aj prijaté faktúry naraz. Pri faktúrach sa dá podmieniť aj{" "}
            <strong>typom</strong> — napríklad iná predkontácia pre dobropisy či zálohové faktúry.
          </li>
          <li>
            Doplní: kategóriu, predkontáciu a členenie DPH pre Pohodu,{" "}
            <strong>členenie kontrolného výkazu</strong>, odpočet DPH a poznámku; bločku aj pokladňu
            a rozúčtovanie pomerom. Vystavenej faktúre podľa odberateľa predkontáciu, členenie DPH a
            KV. Zaúčtovanie bez podmienky si uložíte ako <strong>predlohu</strong> a pri doklade ju
            vyberiete cez <em>Použiť predlohu…</em>.
          </li>
          <li>
            <strong>Banka:</strong> podľa účtu (IBAN), smeru (príjem/výdaj), typu pohybu (poplatok,
            daň, mzda…) a protistrany či popisu dá pohybu predkontáciu pri vývoze výpisu do Pohody.
            Má prednosť pred predkontáciami podľa označenia platby.
          </li>
          <li>
            Pri zaúčtovaní dokladu je <em>Vytvoriť pravidlo z tohto dokladu</em> — otvorí nové
            pravidlo predvyplnené partnerom a kódmi z dokladu; keď pre dodávateľa pravidlo už je,
            ponúkne <em>Upraviť pravidlo</em>. Keď na doklad sedí viac pravidiel, vyberiete iné v
            ponuke pri doklade; použité pravidlo označuje hviezdička.
          </li>
          <li>
            Zaberie pri každom novom doklade — zo skenu na webe aj v appke, z e-mailu, z importu —
            aj keď dodávateľa dopíše AI až chvíľu po nahratí.
          </li>
          <li>
            Dopĺňa len prázdne políčka; čo vyplníte sami, neprepíše. Keď sedí viac pravidiel, platí
            to s menším poradím.
          </li>
          <li>
            Predkontácia a členenie z pravidla idú do Pohody namiesto spoločných z nastavení
            prepojenia. Tlačidlo <em>Uplatniť na doklady, ktoré už sú</em> doplní aj doklady, ktoré
            ešte neodišli do účtovníctva.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: "navrh-ai",
    title: "Návrh AI pre nového dodávateľa",
    body: (
      <>
        <p>
          Keď doklad nemá predkontáciu či členenie DPH a nevyplní ich ani pravidlo automatického
          účtovania, ani naučená voľba pri dodávateľovi, navrhne ich AI — podľa dodávateľa,
          položiek, sumy, sadzieb DPH, prenesenia daňovej povinnosti a druhu dokladu.
        </p>
        <ul>
          <li>
            Vyberá <strong>len z vášho číselníka predkontácií</strong> a z kódov, ktoré už máte na
            iných dokladoch. Kód, ktorý v nich nie je, sa zahodí. Bez číselníka sa namiesto návrhu
            ukáže odkaz na <Link to="/uctovnictvo/predkontacie">nastavenie predkontácií</Link>.
          </li>
          <li>
            Poradie je vždy: <strong>pravidlo automatického účtovania</strong>, potom{" "}
            <strong>naučená voľba</strong> dodávateľa a až potom AI.
          </li>
          <li>
            Navrhnuté polia sú označené <em>Návrh AI</em> aj so zdôvodnením (napríklad
            „telekomunikačné služby → 518“). Je to len návrh: na prijatej faktúre ho potvrdíte
            tlačidlom <em>Zaúčtovať</em>, v Nespracovaných dokladoch tlačidlom{" "}
            <em>Potvrdiť návrh</em> — alebo kód zmeníte. Nepotvrdený návrh sa do dokladu nezapíše.
            Sám sa doklad podľa AI zaúčtuje len v plnom režime{" "}
            <Link to="/pomoc/automaticke-zauctovanie">automatického zaúčtovania</Link> a s istotou
            aspoň 90 %.
          </li>
          <li>
            V zozname prijatých faktúr označte faktúry a zvoľte <em>Navrhnúť AI pre vybrané</em>.
            Návrhy sa ukážu v okne a zaúčtujú sa až tlačidlom <em>Zaúčtovať označené</em>.
          </li>
          <li>
            Návrh sa počíta raz a pamätá sa pri doklade; znova sa spýta, len keď sa zmení dodávateľ,
            sumy alebo položky. Čo potvrdíte alebo zmeníte, si Faktero zapamätá pri dodávateľovi —
            pri ďalšom doklade už AI netreba.
          </li>
          <li>
            Robí sa pre slovenské a české firmy; keď AI práve neodpovedá, návrh sa jednoducho
            neukáže.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: "volby-exportu",
    title: "Voľby exportu a nastavenia prenosu",
    body: (
      <>
        <p>Pri exporte prijatých faktúr a bločkov sa otvorí okno s voľbami:</p>
        <ul>
          <li>
            <strong>Súbor</strong> (bločky) — <strong>XML pre Pohodu</strong> stiahne len pohoda.xml
            na import (Súbor → Dátová komunikácia → XML import/export),{" "}
            <strong>ZIP (XML + skeny)</strong> k nemu pridá súpisku v CSV a skeny dokladov. Obe
            tlačidlá sú aj priamo nad zoznamom Bločkov a v ponuke Hromadná akcia.
          </li>
          <li>
            <strong>Dátum zaúčtovania</strong> — pre doklady z už uzavretého obdobia. Prijatá
            faktúra, záväzok a bloček ho dostanú aj ako dátum zápisu a dátum odpočtu DPH (odpočet
            nie skôr ako dátum dodania; pokladničný doklad si dátum platby nechá). Vystavená faktúra
            dostane len dátum účtovania. Prázdne = dátum dokladu.
          </li>
          <li>
            <strong>Radenie dokladov v dávke</strong> — podľa dátumu, čísla dokladu alebo poradia
            nahratia; v tomto poradí ich Pohoda očísluje.
          </li>
          <li>
            <strong>Exportovať položky dokladu</strong> (bločky) — bloček pôjde po položkách, nie
            jedným riadkom podľa sadzieb DPH. Predvolene podľa nastavenia firmy.
          </li>
          <li>
            <strong>Exportovať aj už odovzdané</strong> — len keď ste ich v Pohode zmazali; inak sa
            odovzdané vynechajú, aby v Pohode neboli dvakrát.
          </li>
          <li>
            <strong>Prelom rokov</strong> — doklady z dvoch rokov idú do dvoch súborov, každý
            naimportujte do svojho roka.
          </li>
        </ul>
        <p>
          Doklad, ktorý by Pohoda mohla zaúčtovať zle, export pred stiahnutím ukáže v okne ako
          závažnú chybu a povie prečo — napríklad hotovostný bloček, keď sa bločky posielajú podľa
          platby a firma nemá vyplnenú skratku pokladne. Tlačidlom Exportovať aj tak pôjde do XML
          aj tak a v ZIP-e je ten zoznam v súbore pohoda-skontrolovat.txt; tlačidlom Opravím to sa
          nič nevyvezie. Automatický konektor taký doklad nepošle, kým ho neopravíte. Doklad, ktorý
          je v evidencii dvakrát, alebo faktúra inej firmy do XML nejdú nikdy — tie sú
          v pohoda-nevyvezene.txt.
        </p>
        <p>
          Na stránke <Link to="/uctovnictvo/predkontacie">Predkontácie a členenie DPH/KV</Link> v
          časti <em>Export a spracovanie dokladov</em> nastavíte:
        </p>
        <ul>
          <li>dobropis vždy s kladnými sumami,</li>
          <li>
            čo ide do <strong>párovacieho symbolu</strong> — VS, číslo dodacieho listu alebo číslo
            faktúry dodávateľa,
          </li>
          <li>
            <strong>predkontáciu pre zaokrúhlenie</strong> — rozdiel medzi položkami a sumou pôjde
            ako samostatná položka s touto predkontáciou; zvlášť sa dá nastaviť kladné a záporné
            zaokrúhlenie (napr. 548100 a 648100) aj s členením DPH a KV,
          </li>
          <li>či bločky s QR kódom idú najprv do Nespracovaných dokladov,</li>
          <li>povinnú zákazku, stredisko alebo činnosť pri spracovaní dokladu.</li>
        </ul>
        <p>
          Prijatá faktúra nesie do Pohody aj konštantný a špecifický symbol a číslo objednávky.
          Prenesenie daňovej povinnosti na položkách ide s členením „Prijatá faktúra — prenesenie
          daňovej povinnosti“ a kontrolným výkazom B.1. Daňový doklad k prijatej platbe ide
          predvolene medzi interné doklady (inak pozri nastavenia exportu nižšie). Z Pohody sa okrem
          predkontácií načítajú aj <strong>zákazky</strong> (založia sa aj vo Fakteri s rovnakým
          číslom) a <strong>bankové účty</strong>.
        </p>
      </>
    ),
  },
  {
    id: "nastavenia-exportu",
    title: "Nastavenia exportu do účtovného programu",
    body: (
      <>
        <p>
          Na stránke{" "}
          <Link to="/uctovnictvo/predkontacie" hash="nastavenia-exportu">
            Predkontácie a členenie DPH/KV
          </Link>{" "}
          v sekcii <em>Nastavenia exportu</em> nastavíte, ako doklady prídu do Pohody. Predvolené
          voľby posielajú doklady tak ako doteraz.
        </p>
        <ul>
          <li>
            <strong>Dátum zápisu</strong> prijatých dokladov — dátum vyhotovenia, dodania alebo
            doručenia (pri bločku dátum uloženia).
          </li>
          <li>
            <strong>Dátum odpočtu DPH</strong> — dátum dodania, zaúčtovania, doručenia alebo
            neskorší z dodania a doručenia. DPH sa podľa zákona odpočíta najskôr v období, keď
            faktúru máte; keď faktúra príde až v ďalšom mesiaci, zvoľte doručenie alebo neskorší
            dátum.
          </li>
          <li>
            <strong>Text dokladu</strong> a <strong>internú poznámku</strong> — popis plnenia, názov
            predkontácie, poznámku alebo dodávateľa s číslom dokladu.
          </li>
          <li>
            <strong>Export partnera do adresára</strong> — pri párovaní ide karta partnera do
            adresára Pohody pred dokladom a doklad sa na ňu odvolá.
          </li>
          <li>
            <strong>Daňové doklady k prijatej platbe</strong> ako interné doklady alebo ako vydané
            faktúry (s predkontáciou zálohovej faktúry).
          </li>
          <li>
            <strong>Položky z rozpisu DPH</strong> pre doklad bez položiek a{" "}
            <strong>názov položiek odpočtu zálohy</strong> (číslo dokladu alebo sadzba DPH).
          </li>
        </ul>
        <p>
          Pri viacerých bankových účtoch zadajte pri každom účte vo{" "}
          <Link to="/firma">Firma → Bankové účty</Link> jeho skratku v Pohode — faktúra pôjde so
          skratkou účtu, na ktorý sa má platiť.
        </p>
      </>
    ),
  },
  {
    id: "konvertor",
    title: "Konvertor z Excelu do Pohody",
    body: (
      <>
        <p>
          V{" "}
          <Link to="/uctovnictvo/konvertory" search={{ tab: "excel" }}>
            Účtovníctvo → Konvertory
          </Link>
          , záložka Excel → Pohoda, si stiahnete šablónu pre vydané faktúry, prijaté faktúry alebo
          bločky, vyplníte ju v Exceli a nahráte späť. Faktero z nej poskladá dávku XML s
          predkontáciami a nastaveniami firmy.
        </p>
        <p>
          Riadky s rovnakým číslom dokladu sa spoja do jedného dokladu. Do Faktera sa nič neukladá —
          XML sa len stiahne a naimportujete ho v Pohode.
        </p>
      </>
    ),
  },
  {
    id: "co-nechodi",
    title: "Čo do Pohody zámerne nechodí",
    body: (
      <>
        <p>
          <strong>Banka.</strong> Účtovníčka si výpis načíta priamo z banky (a Faktero jej z neho
          vie vyrobiť súbor pre Pohodu — sekcia vyššie), takže náš export by v Pohode vyrobil druhý
          komplet bankových dokladov.
        </p>
        <p>
          Ak si účtovníčka výpisy z banky do Pohody sama nenačítava, zapnite v Účtovníctvo →
          Predkontácie a členenie DPH/KV, sekcia Nastavenia exportu,{" "}
          <strong>Posielať bankové pohyby do Pohody</strong>. Pohyby potom idú priamym prepojením aj
          v mesačnom balíku (súbor pohoda-banka.xml) — za faktúrami a ostatnými dokladmi, aby doklad,
          ktorý platba uhrádza, už v Pohode bol — a každý len raz. Účet potrebuje skratku v Pohode
          (Firma → Bankové účty); pohyby účtu bez nej sa neposielajú a Kontrola Pohody to povie.
        </p>
        <p>
          <strong>Množstvá na skladovej karte.</strong> Karta ide bez stavu — ten v Pohode vzniká
          príjemkami a výdajkami, takže dosadené číslo by sa rozišlo s dokladmi. Ak chcete mať v
          Pohode aj stavy, zapnite <strong>skladové pohyby</strong>: Faktero pošle príjemky a
          výdajky a sklad si Pohoda dopočíta sama, tak ako má.
        </p>
        <p>
          <strong>Faktúry v cudzej mene bez kurzu.</strong> Faktúra v cudzej mene ide do Pohody so
          sumami v mene a s kurzom ECB — domáce sumy si Pohoda prepočíta. Keď kurz chýba, faktúra sa
          preskočí, povieme to a je v súpiske na ručné zadanie. Bločky v cudzej mene kurz nemajú,
          tie sa preskakujú vždy.
        </p>
      </>
    ),
  },
  {
    id: "pohyby",
    title: "Aby v Pohode sedeli aj stavy skladu",
    body: (
      <>
        <p>
          Skladové karty samy o sebe idú do Pohody s nulovým stavom. Množstvá tam vznikajú
          príjemkami a výdajkami — a tie vieme posielať tiež, keď v{" "}
          <Link to="/uctovnictvo/predkontacie" hash="nastavenia-exportu">
            Účtovníctvo → Predkontácie a členenie DPH/KV
          </Link>
          , sekcia Nastavenia exportu, zapnete <strong>skladové pohyby</strong>.
        </p>
        <p>
          Pohyby z jedného dňa sa zlejú do jedného dokladu, takže z väčšieho príjmu nevznikne stovka
          príjemiek. Manko z inventúry odíde ako výdajka, prebytok ako príjemka.
        </p>
        <p>
          <strong>Príjemka sa nezaúčtuje</strong> — nesie príznak „neúčtovať“. Náklad je totiž už na
          prijatom doklade a pri sklade vedenom spôsobom A by ho príjemka zaúčtovala druhýkrát.
          Výdajka taký príznak nemá a nepotrebuje ho: úbytok zásob proti výnosu na faktúre nič
          nezdvojí.
        </p>
        <p>
          Pohyb odíde až vtedy, keď je v Pohode jeho skladová karta. Ak ste karty práve zapli, prvá
          dávka ich pošle a pohyby prídu hneď za nimi.
        </p>
      </>
    ),
  },
  {
    id: "vazby",
    title: "Storno, dobropisy a zálohy",
    body: (
      <>
        <p>
          <strong>Zrušená faktúra.</strong> Keď faktúru zrušíte po tom, ako už odišla, Faktero
          požiada Pohodu o <strong>stornujúci doklad</strong>. Pôvodný v účtovníctve ostáva — tak to
          má byť, doklad z evidencie len tak nezmizne.
        </p>
        <p>
          <strong>Dobropis.</strong> Pri jeho vystavení sa dá vybrať, ktorú faktúru opravuje
          (tlačidlo „Ktorú faktúru opravuje“ pri položkách). V Pohode potom vznikne ako opravný
          doklad naviazaný na pôvodnú faktúru, takže sa spárujú a sedí aj kontrolný výkaz. Bez
          výberu odíde ako saminý doklad, ako doteraz.
        </p>
        <p>
          <strong>Zálohová faktúra.</strong> Keď si ju konečná faktúra odpočíta, odpočet ide do
          Pohody ako <strong>vlastný druh položky</strong> — nie ako záporná bežná položka. Vďaka
          tomu ho Pohoda spáruje so zálohovou faktúrou a nezaúčtuje ako ďalšie plnenie.
        </p>
        <p>
          Samotná zálohová faktúra — vydaná aj prijatá — ide do Pohody <strong>bez DPH</strong>: nie
          je daňový doklad, takže položky majú sadzbu „bez DPH“ so sumou na úhradu a doklad nenesie
          predkontáciu, členenie DPH ani KV. Daň prinesie až daňový doklad k prijatej platbe alebo
          vyúčtovacia faktúra. Po exporte je zálohová odovzdaná a zamknutá ako faktúra; opraviť ju
          ide cez <em>Vrátiť z Pohody (opraviť)</em>.
        </p>
        <p>
          Všetky tri sa odvolávajú na číslo, ktoré doklad dostal v Pohode. Kým sa jeho import
          nepotvrdí, väzba počká a doklad odíde bez nej — radšej doklad bez väzby než doklad, ktorý
          sa nenaimportuje vôbec.
        </p>
      </>
    ),
  },
  {
    id: "vratenie-a-oprava",
    title: "Vrátenie a oprava zaúčtovania",
    body: (
      <>
        <p>
          Doklad, ktorý raz odišiel do Pohody, si Faktero pamätá natrvalo — kedy prvýkrát, akou
          cestou (konektorom alebo XML súborom) a koľkokrát. Odznak odovzdania sa preto nikdy
          nestratí: po vrátení sa zmení na <strong>Odovzdané, vrátené na opravu</strong> a po novom
          odovzdaní na <strong>V Pohode (odovzdané znova)</strong>.
        </p>
        <p>
          <strong>Faktero doklad v Pohode zmazať ani prepísať nevie — ani konektor.</strong> Pohoda
          cez XML import doklady len zakladá; faktúry, prijaté faktúry a bločky neprepíše ani
          nezmaže. Zmenu v Pohode preto vždy urobí účtovník.
        </p>
        <p>
          <strong>Opraviť zaúčtovanie</strong> použite, keď treba zmeniť len predkontáciu, členenie
          DPH alebo KV DPH, stredisko, činnosť či účtovnú poznámku. Sumy, dátumy ani odberateľ či
          dodávateľ sa tu nemenia. Doklad ostane odovzdaný a znova sa neposiela — Faktero ukáže,
          ktoré kódy treba prepísať v Pohode (napríklad predkontácia 1 → 518000). Po prepísaní
          kliknite <strong>Prepísané v Pohode</strong>.
        </p>
        <p>
          <strong>Vrátiť z Pohody</strong> použite, keď treba opraviť sumy, dátumy alebo strany.
          Doklad sa odomkne a pri ďalšom odovzdaní pôjde znova. Pôvodný doklad v Pohode zmažte
          ručne, inak tam bude dvakrát — pri konektore ešte pred jeho najbližším behom, lebo
          opravený doklad pošle sám.
        </p>
      </>
    ),
  },
  {
    id: "otazky",
    title: "Časté otázky",
    body: (
      <>
        <p>
          <strong>Môže sa doklad naimportovať dvakrát?</strong> Nie. Každý doklad má stály
          identifikátor a Pohoda má zapnutú kontrolu duplicity, takže druhý pokus odmietne — aj keby
          ten istý doklad prišiel raz konektorom a raz z mailu.
        </p>
        <p>
          <strong>Čo keď Pohoda doklad odmietne?</strong> Dôvod uvidíte v Účtovníctvo → Prepojenie s
          Pohodou a doklad sa vráti do fronty — príde znova, keď sa chyba opraví. Nezmizne.
        </p>
        <p>
          <strong>Zmenil som zákazke názov, prepíše sa?</strong> Nie. Pohoda vie zákazku založiť,
          ale nie prepísať, takže zmenu treba urobiť aj tam. Pri odberateľoch a skladových kartách
          sa zmena prepíše sama.
        </p>
        <p>
          <strong>Opravil som už odovzdanú faktúru.</strong> Oprava sa do Pohody neprenesie — doklad
          tam ostane v pôvodnej podobe. Ak treba, zrušte faktúru (vtedy pošleme storno) a vystavte
          novú, alebo rozdiel doriešte dobropisom.
        </p>
        <p>
          <strong>Pohoda XML nenačíta alebo hlási chybu.</strong> Najčastejšie nesedí{" "}
          <strong>IČO</strong> — Pohoda prijme súbor len do účtovnej jednotky s rovnakým IČO, aké má
          firma vo Fakteri. Ďalej skontrolujte, či skratky v predkontáciách, číselných radoch,
          pokladni a bankovom účte (Účtovníctvo → Predkontácie a členenie DPH/KV, Pokladne a
          Prepojenie s Pohodou) naozaj v Pohode existujú; neznámu skratku Pohoda odmietne. Výsledok
          importu ukáže Pohoda v okne XML importu, pri konektore je aj v <code>protokol.txt</code>.
        </p>
        <p>
          <strong>Funguje to s mojou radou Pohody?</strong> Áno, aj so základnou. Nepoužívame
          mServer, ktorý býva obmedzený.
        </p>
        <p>
          <strong>Používame mPohodu.</strong> Tá je iná aplikácia a doklady si do desktopovej Pohody
          sťahuje sama; naše XML čítať nepotrebuje. Import <em>z</em> mPohody do Faktera zvládame —
          nájdete ho v <Link to="/pomoc/exporty">exportoch a importoch</Link>.
        </p>
      </>
    ),
  },
];

function Page() {
  return (
    <PrelozenyManual
      category="Pomoc · Účtovníctvo"
      title="Prepojenie s Pohodou"
      intro={
        <p>
          Od stiahnutého súboru až po prepojenie, pri ktorom si Pohoda doklady vezme sama a povie
          späť, aké čísla im pridelila.
        </p>
      }
      sections={sections}
    />
  );
}
