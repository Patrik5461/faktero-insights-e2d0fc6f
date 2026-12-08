import { createFileRoute, Link } from "@tanstack/react-router";
import { preloz } from "@/lib/i18n/jazyk";
import type { HelpSection } from "@/components/faktero/HelpArticle";
import { PrelozenyManual } from "@/lib/i18n/prelozStrom";

export const Route = createFileRoute("/pomoc/socialna-poistovna")({
  head: ({ match }) => ({
    meta: [
      { title: preloz(match.context.jazyk, "Pomoc — Sociálna poisťovňa — Faktero") },
      {
        name: "description",
        content: preloz(
          match.context.jazyk,
          "Prepojenie Fakteru so Sociálnou poisťovňou: saldokonto, register zamestnancov, výkazy, ELDP, ePN a dávky, odosielanie registračných listov a výkazov.",
        ),
      },
      { property: "og:url", content: "https://www.faktero.sk/pomoc/socialna-poistovna" },
    ],
    links: [{ rel: "canonical", href: "https://www.faktero.sk/pomoc/socialna-poistovna" }],
  }),
  component: Page,
});

const sections: HelpSection[] = [
  {
    id: "co-to-je",
    title: "Čo prepojenie robí",
    body: (
      <>
        <p>
          Faktero sa pripojí na <strong>B2B službu Sociálnej poisťovne</strong> ako zamestnávateľ
          (odvádzateľ poistného). Údaje, ktoré inak hľadáte na portáli SP, uvidíte priamo vo
          Fakteri:
        </p>
        <ul>
          <li>
            <strong>Saldokonto</strong> — nedoplatok alebo preplatok. Súhrn je odhad zo saldokonta;
            rozhoduje stav na portáli Sociálnej poisťovne.
          </li>
          <li>Registrácia zamestnávateľa a register zamestnancov.</li>
          <li>Chyby na podaných dokumentoch.</li>
          <li>Mesačné výkazy (MV) a výkazy poistného (VPP).</li>
          <li>ELDP (evidenčné listy dôchodkového poistenia).</li>
          <li>
            Elektronické PN (ePN) a nemocenské dávky — ošetrovné, materské, tehotenské — aj
            oznámenia k nim.
          </li>
        </ul>
        <p>
          <strong>Faktero mzdy nepočíta.</strong> Výkazy z mzdového programu doň môžete nahrať ako
          hotové XML.
        </p>
        <p>Česká a nemecká firma túto časť nemá.</p>
      </>
    ),
  },
  {
    id: "pripojenie",
    title: "Pripojenie",
    body: (
      <>
        <p>
          Pripojenie nastaví len <strong>majiteľ, administrátor alebo účtovník</strong> firmy.
          Potrebujete OFFLINE token z portálu Sociálnej poisťovne a variabilný symbol
          zamestnávateľa.
        </p>
        <ol>
          <li>
            Prihláste sa na{" "}
            <a href="https://esluzby.socpoist.sk" target="_blank" rel="noreferrer">
              esluzby.socpoist.sk
            </a>{" "}
            a otvorte časť <strong>B2B služby – Správa subjektu</strong>.
          </li>
          <li>Vydajte OFFLINE token a skopírujte ho.</li>
          <li>
            Vo Fakteri otvorte <strong>Nastavenia</strong> (menu pod avatarom) →{" "}
            <strong>Sociálna poisťovňa</strong>.
          </li>
          <li>
            Vložte token a variabilný symbol zamestnávateľa (10 číslic) a uložte. Faktero pripojenie
            hneď overí.
          </li>
        </ol>
        <p>
          Token je uložený šifrovane a po uložení sa už nikomu nezobrazí. Čo Faktero v Sociálnej
          poisťovni uvidí a smie, určujú oprávnenia používateľa SP, ktorý token vydal.
        </p>
      </>
    ),
  },
  {
    id: "platnost-tokenu",
    title: "Platnosť tokenu",
    body: (
      <>
        <p>
          Token platí <strong>360 dní od vydania</strong> a 30 dní od posledného použitia. Faktero
          ho používa každý deň pri aktualizácii, takže 30-dňová lehota neprepadne.
        </p>
        <p>
          30 dní pred koncom platnosti a vtedy, keď token prestane fungovať, príde upozornenie do
          zvončeka aj e-mailom. Nový token vydáte na portáli SP rovnako ako prvý a vložíte ho v
          nastaveniach.
        </p>
      </>
    ),
  },
  {
    id: "aktualizacia",
    title: "Aktualizácia údajov",
    body: (
      <>
        <p>
          Údaje zo Sociálnej poisťovne sa aktualizujú <strong>každý deň ráno</strong>. Ak
          potrebujete čerstvý stav hneď, stlačte na stránke <strong>Aktualizovať</strong>.
        </p>
      </>
    ),
  },
  {
    id: "pristup",
    title: "Kto čo smie",
    body: (
      <>
        <ul>
          <li>
            <strong>Čítať</strong> smie každý, kto má prístup k Zamestnancom (pri{" "}
            <Link to="/pomoc/role">vlastnom prístupe</Link> aspoň „čítať“).
          </li>
          <li>
            <strong>Odosielať</strong> smie majiteľ, administrátor, účtovník alebo vlastný prístup s
            právom „Upravovať“ v Zamestnancoch.
          </li>
          <li>Rola Používateľ odosielať nesmie.</li>
        </ul>
      </>
    ),
  },
  {
    id: "co-sa-da-odoslat",
    title: "Čo sa dá odoslať",
    body: (
      <>
        <ul>
          <li>
            <strong>Registračné listy</strong> — prihláška, odhláška, zmena, prerušenie a zrušenie
            prihlásenia — z karty <Link to="/pomoc/zamestnanci">zamestnanca</Link>.
          </li>
          <li>
            <strong>Výkazy MV a VPP</strong> — ručným zadaním vymeriavacích základov (Faktero
            vypočíta poistné podľa sadzieb 2026) alebo nahratím hotového XML z mzdového programu.
          </li>
          <li>
            <strong>ELDP</strong>.
          </li>
          <li>
            Oznámenie poistnej udalosti (UP), potvrdenie na dávku garančného poistenia (PDGP) a
            oznámenie o platobnej neschopnosti (OPLN) — tieto tri len ako hotové XML.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: "odoslanie",
    title: "Ako prebieha odoslanie",
    body: (
      <>
        <ol>
          <li>
            <strong>Náhľad</strong> — dokument uvidíte v čitateľnej podobe aj ako XML.
          </li>
          <li>
            <strong>Kontrola</strong> — podľa schém Sociálnej poisťovne (XSD) a jej kontrol: miesto
            výkonu práce ako kód obce, druh práce podľa SK ISCO, týždenný rozsah a IBAN.
          </li>
          <li>
            <strong>Potvrdenie</strong> — nič neodíde, kým odoslanie nepotvrdíte.
          </li>
          <li>
            <strong>Výsledok</strong> — prijaté s číslom dokumentu, zamietnuté s chybami, alebo
            neisté.
          </li>
        </ol>
        <p>
          Výsledok je <strong>neistý</strong>, keď Sociálna poisťovňa odpovie chybou servera — vtedy
          nevedno, či dokument prijala. Faktero ho naslepo nezopakuje; najprv skontrolujte zoznam
          podaní a až potom ho prípadne odošlite znova.
        </p>
        <p>
          Ten istý dokument sa dvakrát neodošle. Všetko odoslané nájdete v záložke{" "}
          <strong>Odoslané</strong> — kto a kedy dokument odoslal a čo Sociálna poisťovňa
          odpovedala.
        </p>
      </>
    ),
  },
  {
    id: "sadzby",
    title: "Sadzby poistného 2026",
    body: (
      <>
        <p>Podľa tabuľky sadzieb Sociálnej poisťovne:</p>
        <ul>
          <li>
            <strong>Zamestnanec</strong> — nemocenské 1,4 %, starobné 4 %, invalidné 3 %, poistenie
            v nezamestnanosti 1 %; spolu 9,4 %.
          </li>
          <li>
            <strong>Zamestnávateľ</strong> — nemocenské 1,4 %, starobné 14 %, invalidné 3 %,
            poistenie v nezamestnanosti 0,5 % (1 %, ak neplatí PFP), financovanie podpory v čase
            skrátenej práce (PFP) 0,5 %, garančné 0,25 %, úrazové 0,8 %, rezervný fond solidarity
            4,75 %; spolu 25,2 % a úrazové.
          </li>
          <li>
            Maximálny vymeriavací základ je <strong>16 764 €</strong>; úrazové poistenie strop nemá.
          </li>
          <li>Poistné sa zaokrúhľuje na eurocent nadol, každý fond samostatne.</li>
        </ul>
      </>
    ),
  },
  {
    id: "lehoty",
    title: "Lehoty",
    body: (
      <>
        <ul>
          <li>
            <strong>Mesačný výkaz (MV)</strong> — najneskôr v deň splatnosti poistného, teda v deň
            výplaty.
          </li>
          <li>
            <strong>Výkaz poistného (VPP)</strong> — do 8. dňa nasledujúceho mesiaca.
          </li>
          <li>
            <strong>Prihláška</strong> — najneskôr deň pred nástupom zamestnanca.
          </li>
        </ul>
      </>
    ),
  },
];

function Page() {
  return (
    <PrelozenyManual
      category="Pomoc · Firma"
      title="Sociálna poisťovňa"
      intro={
        <p>
          Saldokonto, register zamestnancov, výkazy, ELDP a dávky priamo vo Fakteri — a odosielanie
          prihlášok a výkazov bez portálu.
        </p>
      }
      sections={sections}
    />
  );
}
