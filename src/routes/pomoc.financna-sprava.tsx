import { createFileRoute, Link } from "@tanstack/react-router";
import { preloz } from "@/lib/i18n/jazyk";
import type { HelpSection } from "@/components/faktero/HelpArticle";
import { PrelozenyManual } from "@/lib/i18n/prelozStrom";

export const Route = createFileRoute("/pomoc/financna-sprava")({
  head: ({ match }) => ({
    meta: [
      { title: preloz(match.context.jazyk, "Pomoc — Kontrola partnerov vo Finančnej správe — Faktero") },
      {
        name: "description",
        content: preloz(
          match.context.jazyk,
          "Zverejnené bankové účty platiteľov DPH, daňoví dlžníci, index daňovej spoľahlivosti a ručenie odberateľa za DPH dodávateľa.",
        ),
      },
      { property: "og:url", content: "https://www.faktero.sk/pomoc/financna-sprava" },
    ],
    links: [{ rel: "canonical", href: "https://www.faktero.sk/pomoc/financna-sprava" }],
  }),
  component: Page,
});

const sections: HelpSection[] = [
  {
    id: "zoznamy",
    title: "Ktoré zoznamy Faktero sleduje",
    body: (
      <>
        <p>
          Finančná správa SR každý deň zverejňuje zoznamy daňových subjektov. Faktero si ich v noci
          stiahne a porovnáva s vašimi kontaktmi a doklady:
        </p>
        <ul>
          <li>
            <strong>Bankové účty platiteľov DPH</strong>, ktoré používajú na podnikanie (§ 52 ods. 16
            daňového poriadku).
          </li>
          <li>
            <strong>Daňoví dlžníci</strong> (§ 52 ods. 1 písm. a) daňového poriadku).
          </li>
          <li>
            <strong>Index daňovej spoľahlivosti</strong> — vysoko spoľahlivý, spoľahlivý, menej
            spoľahlivý (§ 52 ods. 18 daňového poriadku).
          </li>
          <li>
            <strong>Platitelia, u ktorých nastali dôvody na zrušenie registrácie</strong> pre DPH, a
            vymazaní platitelia.
          </li>
        </ul>
        <p>
          Zoznamy sa týkajú len slovenských subjektov — zahraničný partner bez slovenského IČ DPH sa
          nekontroluje.
        </p>
      </>
    ),
  },
  {
    id: "ucet-dodavatela",
    title: "Účet dodávateľa a ručenie za DPH",
    body: (
      <>
        <p>
          Keď ste platiteľ DPH a zaplatíte dodávateľovi — platiteľovi DPH na účet, ktorý{" "}
          <strong>nie je</strong> v zozname Finančnej správy, ručíte za DPH z jeho faktúry, ak ju
          on sám nezaplatí (§ 69 ods. 14 zákona o DPH).
        </p>
        <p>
          Faktero preto pri prijatej faktúre (detail, formulár, Nespracované), v hromadnom príkaze
          na úhradu aj pri platbe z banky porovná IBAN dodávateľa so zverejnenými účtami a upozorní,
          keď v zozname nie je alebo keď dodávateľ nezverejnil žiadny účet. Platbu nijako
          neblokuje — rozhodnutie je na vás. Účty sa porovnávajú bez medzier a bez ohľadu na veľké
          a malé písmená.
        </p>
      </>
    ),
  },
  {
    id: "rizikovy-partner",
    title: "Rizikový partner",
    body: (
      <>
        <p>
          Partner je rizikový, keď je v zozname dlžníkov, má index „menej spoľahlivý“ alebo je v
          zozname platiteľov s dôvodmi na zrušenie registrácie. V zoznamoch kontaktov a faktúr ho
          označí malá ikonka štítu — po prejdení myšou ukáže dôvod. V detaile kontaktu a faktúry je
          celé vysvetlenie.
        </p>
        <p>
          Zoznam dlžníkov neobsahuje IČO, len názov a adresu. Faktero ho preto páruje podľa názvu a
          PSČ; keď kontakt PSČ nemá, len podľa názvu — vtedy si adresu overte.
        </p>
        <p>
          V <Link to="/odberatelia">Adresári</Link> je pri kontakte štítok indexu spoľahlivosti a
          kontakty sa dajú filtrovať podľa indexu alebo len na rizikových.
        </p>
      </>
    ),
  },
  {
    id: "vlastna-firma",
    title: "Vaša firma v zoznamoch",
    body: (
      <>
        <p>
          Na <Link to="/dashboard">Prehľade</Link> je karta <strong>Finančná správa</strong>: či sú
          bankové účty vašej firmy zverejnené, aký index spoľahlivosti máte a či nie ste v zozname
          dlžníkov. Nezverejnený účet ohlási aj zvonček — odberatelia, ktorí naň platia, za vašu DPH
          ručia.
        </p>
        <p>
          Účet zverejníte tlačivom <strong>Oznámenie o čísle bankového účtu</strong>, ktoré sa
          podáva elektronicky cez osobnú internetovú zónu na portáli Finančnej správy. Do zoznamu sa
          dostane spravidla na druhý deň.
        </p>
      </>
    ),
  },
];

function Page() {
  return (
    <PrelozenyManual
      category="Pomoc · Účtovníctvo"
      title="Kontrola partnerov vo Finančnej správe"
      intro={
        <p>
          Zverejnené účty dodávateľov, daňoví dlžníci a index daňovej spoľahlivosti — priamo pri
          kontaktoch, faktúrach a platbách.
        </p>
      }
      sections={sections}
    />
  );
}
