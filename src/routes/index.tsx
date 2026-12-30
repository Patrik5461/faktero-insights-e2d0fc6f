import { createFileRoute } from "@tanstack/react-router";
import { useEffect } from "react";
import { nacitajMotiv, nasadMotiv } from "@/lib/faktero/motiv";
import { PublicSupportWidget } from "@/components/faktero/PublicSupportWidget";
import { zoznamPartnerovPublic } from "@/lib/partneri.functions";
import { verejneCislaPublic } from "@/lib/verejne-cisla.functions";
import { preloz } from "@/lib/i18n/jazyk";
import { kanonicka } from "@/lib/faktero/kanonicka";
import { LandingNav } from "@/components/landing/Nav";
import { Hero } from "@/components/landing/Hero";
import { Partneri } from "@/components/landing/Partneri";
import { HowItWorks } from "@/components/landing/HowItWorks";
import { Produkt } from "@/components/landing/Produkt";
import { Funkcie } from "@/components/landing/Funkcie";
import { ApiSekcia } from "@/components/landing/Api";
import { EfakturaSekcia } from "@/components/landing/Efaktura";
import { Integracie } from "@/components/landing/Integracie";
import { Uctovnici } from "@/components/landing/Uctovnici";
import { Mobil } from "@/components/landing/Mobil";
import { Porovnanie } from "@/components/landing/Porovnanie";
import { Cennik } from "@/components/landing/Cennik";
import { Zakladatel } from "@/components/landing/Zakladatel";
import { Faq } from "@/components/landing/Faq";
import { ZaverCta } from "@/components/landing/ZaverCta";
import { Pata } from "@/components/landing/Pata";
import { PlavajuceCta } from "@/components/landing/PlavajuceCta";

export const Route = createFileRoute("/")({
  /*
    Partneri sa načítajú pri vykresľovaní stránky, nie až v prehliadači —
    hlavná stránka sa vykresľuje na serveri a pás, ktorý dobehne až potom, by
    obsah poskakoval. Keď načítanie zlyhá, sekcia sa jednoducho nevykreslí;
    kvôli zoznamu partnerov nemá padnúť celá stránka.
  */
  loader: async () => {
    // Partneri aj živé čísla súbežne; zlyhanie jedného neskryje druhé ani stránku.
    const [partneri, cisla] = await Promise.all([
      zoznamPartnerovPublic().catch(() => []),
      // Pri chybe null → pás s číslami sa nevykreslí (radšej nič než nuly).
      verejneCislaPublic().catch(() => null),
    ]);
    return { partneri, cisla };
  },
  head: ({ match }) => {
    const j = match.context.jazyk;
    return {
      links: [
        ...kanonicka("/"),
        // Fonty landingu (latin) — preload, aby nadpisy neskákali po načítaní.
        {
          rel: "preload",
          href: "/fonts/geist/geist-latin-wght-normal.woff2",
          as: "font",
          type: "font/woff2",
          crossOrigin: "anonymous",
        },
        {
          rel: "preload",
          href: "/fonts/geist/geist-mono-latin-wght-normal.woff2",
          as: "font",
          type: "font/woff2",
          crossOrigin: "anonymous",
        },
      ],
      meta: [
        { title: preloz(j, "Faktero — Fakturácia pre moderné firmy. API a eFaktúra v jednom.") },
        {
          name: "description",
          content: preloz(
            j,
            "Vystavujte faktúry, posielajte PDF, automatizujte cez API a pripravte firmu na eFaktúru 2027. Pohoda export, prechod z iného systému. 30 dní zdarma.",
          ),
        },
        { property: "og:title", content: preloz(j, "Faktero — Fakturácia pre moderné firmy") },
        {
          property: "og:description",
          content: preloz(
            j,
            "API, eFaktúra a automatizácia v jednom systéme. Pohoda export, REST API, opakované faktúry. Pripravené na eFaktúru 2027.",
          ),
        },
        { name: "twitter:card", content: "summary_large_image" },
      ],
    };
  },
  component: Landing,
});

/* -------------------------------------------------------------------------- */
/* Stránka — sekcie sú v src/components/landing, dáta v src/content/landing.ts */
/* -------------------------------------------------------------------------- */

function Landing() {
  // Partneri idú z loadera (vykreslené už na serveri, pás neposkakuje).
  const { partneri, cisla } = Route.useLoaderData();
  /*
    Úvod je bez výslovnej voľby tmavý (motivStranky). Pri príchode z inej
    stránky bez reloadu treba motív nasadiť znova, a pri odchode vrátiť ten,
    ktorý platí pre ďalšiu stránku (adresa sa mení pred odpojením — preto timeout).
  */
  useEffect(() => {
    nasadMotiv(nacitajMotiv());
    return () => {
      setTimeout(() => nasadMotiv(nacitajMotiv()), 0);
    };
  }, []);
  return (
    <>
      <div className="lm min-h-screen overflow-x-clip">
        <LandingNav />

        <main id="obsah" tabIndex={-1} className="outline-none">
          <Hero />
          <Partneri partneri={partneri} cisla={cisla} />
          <HowItWorks />
          <Produkt />
          <Funkcie />
          <ApiSekcia />
          <EfakturaSekcia />
          <Integracie />
          <Uctovnici />
          <Mobil />
          <Porovnanie />
          <Cennik />
          <Zakladatel />
          <Faq />
          <ZaverCta />
        </main>

        <Pata />
        <PlavajuceCta />
      </div>
      {/* Widget podpory mimo `.lm`, nech si drží vzhľad appky. */}
      <PublicSupportWidget />
    </>
  );
}
