import { useEffect, useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { preloz } from "@/lib/i18n/jazyk";
import { MarketingShell } from "@/components/faktero/MarketingShell";
import { useT } from "@/lib/i18n/useT";
import { cn } from "@/lib/utils";
import {
  LifeBuoy,
  Settings,
  CreditCard,
  FileText,
  Code2,
  FileCheck2,
  Wallet,
  Boxes,
  HardHat,
  Tag,
  ClipboardList,
  Landmark,
  Percent,
  Car,
  Repeat,
  FileDown,
  Truck,
  ReceiptText,
  Plug,
  ScanLine,
  Banknote,
  Sparkles,
  Smartphone,
  PlayCircle,
  FileSignature,
  Inbox,
  FileSpreadsheet,
  Globe,
  ShieldCheck,
  ShoppingCart,
  Contact,
  Briefcase,
  UserCog,
  CalendarCheck,
  Flag,
  Handshake,
  Search,
  Loader2,
  Download,
  Mail,
  Phone,
  Scale,
  Rocket,
} from "lucide-react";
import { VIDEO_NAVODY } from "@/lib/faktero/video-navody";
import { hladajVManualoch, type Clanok, type Vysledok } from "@/lib/faktero/pomoc-hladanie";
import {
  ButtonAnchor,
  Card,
  CardGrid,
  CtaBand,
  IconBadge,
  LinkCard,
  PageHero,
  Pill,
  Section,
} from "@/components/landing/web";

export const Route = createFileRoute("/pomoc/")({
  head: ({ match }) => ({
    meta: [
      { title: preloz(match.context.jazyk, "Pomoc — Faktero") },
      {
        name: "description",
        content: preloz(
          match.context.jazyk,
          "Centrum pomoci Faktero — manuály k faktúram, skladu, cenníku, zákazkám, pokladni, DPH, banke, knihe jázd a API.",
        ),
      },
      { property: "og:url", content: "https://www.faktero.sk/pomoc" },
    ],
    links: [{ rel: "canonical", href: "https://www.faktero.sk/pomoc" }],
  }),
  component: Page,
});

type Cat = {
  to: string;
  label: string;
  desc: string;
  icon: any;
  available: boolean;
  /** Do ktorej časti rozcestníka položka patrí. */
  skupina: "Fakturácia" | "Sklad a ceny" | "Účtovníctvo" | "Kniha jázd" | "Účet a vývoj";
};
const CATS: Cat[] = [
  {
    to: "/pomoc/faktury",
    label: "Faktúry",
    desc: "Vystavovanie, PDF, odosielanie, dobropisy a zálohové faktúry.",
    icon: FileText,
    available: true,
    skupina: "Fakturácia",
  },
  {
    to: "/pomoc/ponuky",
    label: "Cenové ponuky",
    desc: "Od návrhu k podpisu a premena na objednávku alebo faktúru.",
    icon: FileSignature,
    available: true,
    skupina: "Fakturácia",
  },
  {
    to: "/pomoc/objednavky",
    label: "Prijaté objednávky",
    desc: "Čo si u vás objednali, rezervácia tovaru a fakturovanie po častiach.",
    icon: ClipboardList,
    available: true,
    skupina: "Fakturácia",
  },
  {
    to: "/pomoc/opakovane",
    label: "Opakované faktúry",
    desc: "Paušály a pravidelné platby, ktoré sa vystavia samy.",
    icon: Repeat,
    available: true,
    skupina: "Fakturácia",
  },
  {
    to: "/pomoc/prijate-faktury",
    label: "Prijaté faktúry",
    desc: "Čo dlžíte, splatnosť a DPH na vstupe.",
    icon: Inbox,
    available: true,
    skupina: "Fakturácia",
  },
  {
    to: "/pomoc/odberatelia",
    label: "Odberatelia",
    desc: "Karta odberateľa, jeho ceny, zľava a predvolená zákazka.",
    icon: Contact,
    available: true,
    skupina: "Fakturácia",
  },
  {
    to: "/pomoc/efaktura",
    label: "eFaktúra",
    desc: "Zapnutie cez Portál FS, odoslanie, príjem a kontrola XML eFaktúr.",
    icon: FileCheck2,
    available: true,
    skupina: "Fakturácia",
  },
  {
    to: "/pomoc/apka",
    label: "Aplikácia v telefóne",
    desc: "Fakturovanie a skenovanie v teréne, práca bez signálu a samostatná Kniha jázd.",
    icon: Smartphone,
    available: true,
    skupina: "Fakturácia",
  },

  {
    to: "/pomoc/sklad",
    label: "Sklad",
    desc: "Karty, pohyby, vážená cena, rezervácie, inventúra a odpočet pri faktúre.",
    icon: Boxes,
    available: true,
    skupina: "Sklad a ceny",
  },
  {
    to: "/pomoc/ceny",
    label: "Cenník a zľavy",
    desc: "Cenové skupiny, dohodnuté ceny, množstevné ceny a akcie.",
    icon: Tag,
    available: true,
    skupina: "Sklad a ceny",
  },
  {
    to: "/pomoc/objednavky-dodavatel",
    label: "Objednávky u dodávateľov",
    desc: "Doobjednanie podľa minima a príjem tovaru na objednávku.",
    icon: Truck,
    available: true,
    skupina: "Sklad a ceny",
  },
  {
    to: "/pomoc/zakazky",
    label: "Zákazky",
    desc: "Výnosy, náklady a marža jednej práce naprieč celým systémom.",
    icon: HardHat,
    available: true,
    skupina: "Sklad a ceny",
  },
  {
    to: "/pomoc/vozovy-park",
    label: "Vozový park",
    desc: "Technické preukazy, vlastníctvo, leasing, poistky a termíny STK vozidiel.",
    icon: Car,
    available: true,
    skupina: "Sklad a ceny",
  },

  {
    to: "/pomoc/pokladna",
    label: "Pokladňa a doklady",
    desc: "Stav hotovosti, pokladničné doklady, bločky a eKasa QR.",
    icon: ReceiptText,
    available: true,
    skupina: "Účtovníctvo",
  },
  {
    to: "/pomoc/doklady",
    label: "Doklady a skenovanie",
    desc: "Odfotenie bločku, eKasa QR z Finančnej správy a presun medzi prijaté faktúry.",
    icon: ScanLine,
    available: true,
    skupina: "Účtovníctvo",
  },
  {
    to: "/pomoc/dph",
    label: "DPH",
    desc: "Sadzby, daň na vstupe a výstupe, prenesenie daňovej povinnosti.",
    icon: Percent,
    available: true,
    skupina: "Účtovníctvo",
  },
  {
    to: "/pomoc/vykazy-dph",
    label: "Výkazy k DPH",
    desc: "Priznanie, kontrolný a súhrnný výkaz v XML pre eDane.",
    icon: FileSpreadsheet,
    available: true,
    skupina: "Účtovníctvo",
  },
  {
    to: "/pomoc/oss",
    label: "OSS — predaj do EÚ",
    desc: "Hranica 10 000 €, sadzby štátu zákazníka a štvrťročné podklady.",
    icon: Globe,
    available: true,
    skupina: "Účtovníctvo",
  },
  {
    to: "/pomoc/financna-sprava",
    label: "Kontrola partnerov vo FS",
    desc: "Zverejnené účty dodávateľov, daňoví dlžníci a index daňovej spoľahlivosti.",
    icon: ShieldCheck,
    available: true,
    skupina: "Účtovníctvo",
  },
  {
    to: "/pomoc/nemecko",
    label: "Firmy v Nemecku",
    desc: "Kleinunternehmer, nemecká faktúra, ZUGFeRD a XRechnung, DATEV a UStVA.",
    icon: Flag,
    available: true,
    skupina: "Účtovníctvo",
  },
  {
    to: "/pomoc/uzavierka",
    label: "Uzávierka",
    desc: "Uzamknutie období, aby sa staré doklady už nemenili.",
    icon: CalendarCheck,
    available: true,
    skupina: "Účtovníctvo",
  },
  {
    to: "/pomoc/banka",
    label: "Bankové účty",
    desc: "Pripojenie banky, párovanie úhrad a bankové výpisy.",
    icon: Landmark,
    available: true,
    skupina: "Účtovníctvo",
  },
  {
    to: "/pomoc/financovanie",
    label: "Leasingy a úvery",
    desc: "Splátkový kalendár s istinou, úrokom a DPH — načítaný zo zmluvy a párovaný s bankou.",
    icon: Banknote,
    available: true,
    skupina: "Účtovníctvo",
  },
  {
    to: "/pomoc/exporty",
    label: "Exporty a importy",
    desc: "Podklady pre účtovníčku a prechod z iného systému.",
    icon: FileDown,
    available: true,
    skupina: "Účtovníctvo",
  },
  {
    to: "/pomoc/pohoda",
    label: "Prepojenie s Pohodou",
    desc: "Mesačné podklady, automatické odosielanie a priame prepojenie.",
    icon: Plug,
    available: true,
    skupina: "Účtovníctvo",
  },
  {
    to: "/pomoc/automaticke-zauctovanie",
    label: "Automatické zaúčtovanie",
    desc: "Autopilot: pravidlo, zvyk partnera, AI a blokátory.",
    icon: Sparkles,
    available: true,
    skupina: "Účtovníctvo",
  },

  {
    to: "/pomoc/jazdy",
    label: "Kniha jázd",
    desc: "Vozidlá, spotreba, tankovanie, GPS a prepojenie so zákazkami.",
    icon: Car,
    available: true,
    skupina: "Kniha jázd",
  },

  {
    to: "/pomoc/online-platby/gopay",
    label: "Online platby (GoPay)",
    desc: "Platba predplatného kartou a opakované platby.",
    icon: CreditCard,
    available: true,
    skupina: "Účet a vývoj",
  },
  {
    to: "/pomoc/predplatne",
    label: "Predplatné",
    desc: "Plány, fakturácia, zrušenie predplatného.",
    icon: Wallet,
    available: true,
    skupina: "Účet a vývoj",
  },
  {
    to: "/pomoc/zamestnanci",
    label: "Zamestnanci",
    desc: "Karty, zmluvy zo šablón, dochádzka a lehoty.",
    icon: Briefcase,
    available: true,
    skupina: "Účet a vývoj",
  },
  {
    to: "/pomoc/socialna-poistovna",
    label: "Sociálna poisťovňa",
    desc: "Saldokonto, výkazy, ELDP a dávky; prihlášky a výkazy priamo do SP.",
    icon: Landmark,
    available: true,
    skupina: "Účet a vývoj",
  },
  {
    to: "/pomoc/zabezpecenie",
    label: "Zabezpečenie účtu",
    desc: "Dvojfaktorové overenie, heslá, prístupy a zrušenie účtu.",
    icon: ShieldCheck,
    available: true,
    skupina: "Účet a vývoj",
  },
  {
    to: "/pomoc/role",
    label: "Role a prístupy",
    desc: "Kto vo firme čo smie — majiteľ, administrátor, účtovník, zamestnanec.",
    icon: UserCog,
    available: true,
    skupina: "Účet a vývoj",
  },
  {
    to: "/pomoc/partnersky-program",
    label: "Partnerský program",
    desc: "Pre účtovníkov: odkaz na odporúčanie, priradenie klientov a provízia.",
    icon: Handshake,
    available: true,
    skupina: "Účet a vývoj",
  },
  {
    to: "/pomoc/podpora",
    label: "Pomoc a podpora",
    desc: "Hľadanie v manuáloch, Faktero AI a požiadavky na podporu s odpoveďou.",
    icon: LifeBuoy,
    available: true,
    skupina: "Účet a vývoj",
  },
  {
    to: "/pomoc/woocommerce",
    label: "E-shop na WooCommerce",
    desc: "Faktúry z objednávok e-shopu vznikajú samy, aj s PDF pre zákazníka.",
    icon: ShoppingCart,
    available: true,
    skupina: "Účet a vývoj",
  },
  {
    to: "/pomoc/api",
    label: "API a webhooky",
    desc: "Napojenie vlastného systému na Faktero.",
    icon: Code2,
    available: true,
    skupina: "Účet a vývoj",
  },
  {
    to: "/pomoc/prepojenia",
    label: "API a prepojenia",
    desc: "Všetko, s čím sa Faktero prepojí — aj ako PDF na stiahnutie.",
    icon: Code2,
    available: true,
    skupina: "Účet a vývoj",
  },
  {
    to: "/pomoc/nastavenia",
    label: "Nastavenia firmy",
    desc: "Údaje firmy, číslovanie dokladov, logo a farba na faktúre, e-mailové šablóny.",
    icon: Settings,
    available: true,
    skupina: "Účet a vývoj",
  },
  {
    to: "/pomoc/ai-asistent",
    label: "Faktero AI",
    desc: "Otázky nad vlastnými dátami — kto dlží, čo je po splatnosti, čo poslať účtovníčke.",
    icon: Sparkles,
    available: true,
    skupina: "Účet a vývoj",
  },
];

const SKUPINY = [
  "Fakturácia",
  "Sklad a ceny",
  "Účtovníctvo",
  "Kniha jázd",
  "Účet a vývoj",
] as const;

/** 1 video, 2 – 4 videá, 5 a viac videí. */
function pocetVidei(n: number) {
  if (n === 1) return "1 video";
  return n >= 2 && n <= 4 ? "{n} videá" : "{n} videí";
}

/** Id nadpisu skupiny pre `aria-labelledby`. */
const idSkupiny = (s: string) =>
  "skupina-" +
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-");

/** Hľadanie v manuáloch — ten istý zdroj a algoritmus ako Pomoc a podpora v aplikácii. */
function HladanieVManualoch() {
  const { t } = useT();
  const [otazka, setOtazka] = useState("");
  const [clanky, setClanky] = useState<Clanok[] | null>(null);
  const hlada = otazka.trim().length >= 3;

  // Manuály sa načítajú, až keď človek začne písať — je to vyše 300 kB textu.
  useEffect(() => {
    if (clanky || !hlada) return;
    void import("@/lib/faktero/znalosti-manualy.json").then((m: any) =>
      setClanky((m.default ?? m).clanky as Clanok[]),
    );
  }, [hlada, clanky]);

  const vysledky: Vysledok[] = useMemo(
    () => (clanky && hlada ? hladajVManualoch(clanky, otazka) : []),
    [clanky, otazka, hlada],
  );

  return (
    <div className="mt-4 w-full max-w-[680px] text-left">
      <form role="search" onSubmit={(e) => e.preventDefault()}>
        <label className="relative block">
          <span className="sr-only">{t("Hľadať v pomoci")}</span>
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute left-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-lm-muted"
          />
          <input
            type="search"
            value={otazka}
            onChange={(e) => setOtazka(e.target.value)}
            placeholder={t("S čím potrebujete pomôcť? Napríklad „dobropis“ alebo „párovanie platieb“")}
            className="lm-input min-h-[52px]! pl-11!"
          />
        </label>
      </form>
      {hlada ? (
        <div aria-live="polite" className="mt-3">
          {!clanky ? (
            <p className="flex items-center gap-2 px-1 text-sm text-lm-muted">
              <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" /> {t("Hľadám v manuáloch…")}
            </p>
          ) : vysledky.length === 0 ? (
            <p className="px-1 text-sm text-lm-muted">
              {t("V manuáloch sme nič nenašli.")}{" "}
              <a href="/pomoc/ai-asistent" className="text-lm-accent underline underline-offset-2">
                {t("Opýtať sa Faktero AI")}
              </a>
            </p>
          ) : (
            <ul className="lm-card m-0 flex list-none flex-col divide-y divide-lm-border overflow-hidden rounded-2xl p-0">
              {vysledky.map((v, i) => (
                <li key={`${v.cesta}-${i}`}>
                  <a
                    href={v.cesta}
                    className="block px-5 py-3.5 transition-colors hover:bg-lm-ink/[0.04] focus-visible:bg-lm-ink/[0.04]"
                  >
                    <span className="block text-[15px] font-medium text-lm-strong">
                      {v.titulok} <span className="font-normal text-lm-muted">· {v.nadpis}</span>
                    </span>
                    <span className="mt-1 block text-[13px] leading-relaxed text-lm-muted">{v.ukazka}</span>
                  </a>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </div>
  );
}

function Page() {
  const { t, jazyk } = useT();
  const jazykPdf = jazyk === "cs" || jazyk === "de" ? jazyk : "sk";
  const odkaz = "text-lm-accent underline underline-offset-2 hover:text-lm-text";
  return (
    <MarketingShell>
      <PageHero
        eyebrow={t("Pomoc")}
        title={t("Centrum pomoci")}
        lead={
          <p>
            {t(
              "Vyberte si oblasť, s ktorou potrebujete poradiť. Ak hľadáte konkrétnu odpoveď, napíšte nám na",
            )}{" "}
            <a href="mailto:info@faktero.sk" className={odkaz}>
              info@faktero.sk
            </a>{" "}
            {t("alebo zavolajte na")}{" "}
            <a href="tel:+421902101967" className={cn("whitespace-nowrap", odkaz)}>
              +421 902 101 967
            </a>
            .
          </p>
        }
      >
        <HladanieVManualoch />
        <div className="mt-1 flex flex-wrap justify-center gap-3">
          <ButtonAnchor href={`/docs/faktero-manualy-${jazykPdf}.pdf`} download variant="secondary">
            <Download aria-hidden="true" className="h-4 w-4" /> {t("Všetky manuály (PDF)")}
          </ButtonAnchor>
          <ButtonAnchor href={`/docs/faktero-prepojenia-${jazykPdf}.pdf`} download variant="secondary">
            <Download aria-hidden="true" className="h-4 w-4" /> {t("API a prepojenia (PDF)")}
          </ButtonAnchor>
        </div>
      </PageHero>

      <Section padding="none" className="pb-6">
        <CardGrid cols={VIDEO_NAVODY.length > 0 ? 3 : 2} as="ul">
          <LinkCard
            as="li"
            href="/zaciname"
            icon={Rocket}
            headingAs="h2"
            title={t("Začíname s Fakterom")}
            summary={t(
              "Návod pre nových: firma podľa IČO, prvá faktúra, doklady, banka, účtovník a koniec roka.",
            )}
            cta={t("Prejsť návodom")}
          />
          {VIDEO_NAVODY.length > 0 && (
            <LinkCard
              as="li"
              href="/pomoc/videa"
              icon={PlayCircle}
              headingAs="h2"
              title={t("Video návody")}
              summary={t("Pozrite si, ako na to — krátke videá so slovenským komentárom.")}
              cta={t(pocetVidei(VIDEO_NAVODY.length), { n: VIDEO_NAVODY.length })}
            />
          )}
          <LinkCard
            as="li"
            href="/pomoc/ai-asistent"
            icon={Sparkles}
            headingAs="h2"
            title={t("Faktero AI")}
            summary={t(
              "Otázky nad vlastnými dátami — kto dlží, čo je po splatnosti, čo poslať účtovníčke.",
            )}
            cta={t("Zistiť viac")}
          />
        </CardGrid>
      </Section>

      {SKUPINY.map((skupina) => (
        <Section
          key={skupina}
          padding="none"
          className="pt-12"
          aria-labelledby={idSkupiny(skupina)}
        >
          <h2
            id={idSkupiny(skupina)}
            className="lm-plain mb-5 text-[22px] leading-tight tracking-[-0.025em] text-lm-strong md:text-[26px]"
          >
            {t(skupina)}
          </h2>
          <CardGrid cols={3} as="ul">
            {CATS.filter((c) => c.skupina === skupina).map((c) =>
              c.available ? (
                <LinkCard
                  key={c.to}
                  as="li"
                  href={c.to}
                  icon={c.icon}
                  title={t(c.label)}
                  summary={t(c.desc)}
                />
              ) : (
                <Card
                  key={c.to}
                  as="li"
                  className="flex flex-col gap-3 rounded-2xl border-dashed p-6 opacity-70"
                >
                  <div className="flex items-center gap-2">
                    <IconBadge icon={c.icon} size="sm" tone="neutral" />
                    <Pill className="ml-auto">{t("Pripravujeme")}</Pill>
                  </div>
                  <h3 className="lm-plain text-[17px] leading-snug text-lm-strong">{t(c.label)}</h3>
                  <p className="text-sm leading-[1.55] text-lm-muted">{t(c.desc)}</p>
                </Card>
              ),
            )}
          </CardGrid>
        </Section>
      ))}

      <Section padding="none" className="pt-12">
        <Card className="flex flex-col gap-4 rounded-2xl p-6 sm:flex-row sm:items-center">
          <IconBadge icon={Scale} size="sm" tone="neutral" />
          <div className="min-w-0">
            <h2 className="lm-plain text-[17px] leading-snug text-lm-strong">{t("Právne dokumenty")}</h2>
            <p className="mt-1 text-sm text-lm-muted">
              {t("Obchodné podmienky, GDPR, GoPay podmienky a ďalšie nájdete v sekcii")}{" "}
              <a href="/pravne" className={odkaz}>
                {t("Právne")}
              </a>
              .
            </p>
          </div>
        </Card>
      </Section>

      <Section padding="tight" className="pb-20 md:pb-[120px]">
        <CtaBand
          title={t("Nenašli ste odpoveď?")}
          text={t("Napíšte nám alebo zavolajte, radi vám poradíme.")}
          actions={
            <>
              <ButtonAnchor href="mailto:info@faktero.sk">
                <Mail aria-hidden="true" className="h-4 w-4" /> info@faktero.sk
              </ButtonAnchor>
              <ButtonAnchor href="tel:+421902101967" variant="secondary">
                <Phone aria-hidden="true" className="h-4 w-4" /> +421 902 101 967
              </ButtonAnchor>
            </>
          }
        />
      </Section>
    </MarketingShell>
  );
}
