/*
  AI účtovník (FAK-691, fáza 1) — agent nad Claude s nástrojmi.

  Odpovedá LEN z paragrafov, ktoré si načíta zo znalostnej bázy zákonov
  (`zakony.server.ts`), a k dátam firmy má len nástroje NA ČÍTANIE. Do dokladov
  nič nezapisuje. Volanie modelu, zdroj zákonov aj dáta firmy sa podstrkujú
  (`ProstredieAgenta`) — rovnaký agent beží v serverovej funkcii
  (`ai-uctovnik.functions.ts`) aj vo vyhodnocovacom skripte
  (`scripts/ai-uctovnik/vyhodnot.ts`) a v testoch bez siete.
*/
import type Anthropic from "@anthropic-ai/sdk";
import {
  citacieZOdpovede,
  type CitaciaOdpovede,
  type NacitaneUstanovenie,
} from "./citacie-odpovede";
import { PREDPISY, type Krajina } from "./zakony-predpisy";
import { datumSk } from "./zakony-citacie";
import {
  citujParagraf,
  hladajParagrafy,
  predvolenyZdroj,
  type NajdenaJednotka,
  type ZakonyZdroj,
} from "./zakony.server";
import { rozsirOtazku } from "./synonyma";
import { MAX_DLZKA_OTAZKY, MAX_KOL_NASTROJOV } from "./pristup";

/* ------------------------------- typy ------------------------------- */

export type DruhDokladov = "vystavene" | "prijate" | "blocky" | "nespracovane" | "vsetky";
export type TypDokladu = "vystavena" | "prijata" | "blocek" | "nespracovany";

/** Nástroje nad dátami firmy — len čítanie, vždy v jednej (overenej) firme. */
export type DatoveNastroje = {
  firma: () => Promise<unknown>;
  najdiDoklady: (f: {
    druh: DruhDokladov;
    partner: string | null;
    cislo: string | null;
    suma: number | null;
    datum_od: string | null;
    datum_do: string | null;
    stav: "vsetky" | "neuhradene" | "po_splatnosti" | "nezauctovane";
  }) => Promise<unknown>;
  detailDokladu: (typ: TypDokladu, id: string) => Promise<unknown>;
  sumarDph: (rok: number, mesiac: number) => Promise<unknown>;
};

export type ProstredieAgenta = {
  volajModel: (
    p: Anthropic.MessageCreateParamsNonStreaming,
    signal: AbortSignal,
  ) => Promise<Anthropic.Message>;
  model: string;
  /** Hĺbka uvažovania (Opus 5.5 má predvolené `medium`). */
  effort?: "low" | "medium" | "high" | "xhigh" | "max";
  zakony?: ZakonyZdroj;
  /** `null` = otázka bez dát firmy (vyhodnotenie, všeobecná otázka). */
  data: DatoveNastroje | null;
  maxKol?: number;
  terminMs?: number;
  dnes: string;
};

export type VstupAgenta = {
  otazka: string;
  krajina: Krajina;
  /** Dátum situácie — k nemu sa vyberá znenie zákona. */
  k_datumu: string;
  /** Názov firmy do kontextu (nie je nutný). */
  firma?: string | null;
  /** Predošlé kolá rozhovoru (len text). */
  historia?: { kto: "user" | "asistent"; text: string }[];
};

export type PouzityNastroj = {
  nazov: string;
  vstup: Record<string, unknown>;
  /** Krátky popis výsledku („6 ustanovení“, „§ 49 ods. 2 …“). */
  vysledok: string;
  chyba: boolean;
  ms: number;
};

export type Tokeny = { vstup: number; vystup: number; cache_citanie: number; cache_zapis: number };

export type OdpovedAgenta = {
  text: string;
  citacie: CitaciaOdpovede[];
  nastroje: PouzityNastroj[];
  /** Všetky ustanovenia, ktoré agent načítal (aj necitované). */
  nacitane: NacitaneUstanovenie[];
  tokeny: Tokeny;
  kola: number;
  model: string;
  /** Odpoveď nedobehla (limit kôl, čas, odmietnutie). */
  neuplna: boolean;
};

/* ------------------------------ nástroje ----------------------------- */

const NULL_ALEBO = (t: Record<string, unknown>) => ({ anyOf: [t, { type: "null" }] });
const DATUM = { type: "string", description: "Dátum YYYY-MM-DD." };
const ID_PREDPISOV = PREDPISY.map((p) => p.id);

export function nastrojeAgenta(sDatami: boolean): Anthropic.Tool[] {
  const zakony: Anthropic.Tool[] = [
    {
      name: "hladaj_zakon",
      description:
        "Fulltextové hľadanie v znalostnej báze zákonov (len znenie platné k dátumu). Vráti ustanovenia (odseky, písmená) s textom, citáciou a odkazom. Dotaz píš ako niekoľko odborných slov zo zákona (napr. „odpočítanie dane motorové vozidlo“, „miesto dodania služby nehnuteľnosť“), nie celú vetu. Ak v dotaze uvedieš § a predpis („§ 49 ods. 2 ZDPH“), vráti aj presne to ustanovenie. Volaj opakovane s inými slovami, keď výsledky nesedia.",
      strict: true,
      input_schema: {
        type: "object",
        properties: {
          otazka: { type: "string", description: "Hľadané slová alebo citácia." },
          krajina: { type: "string", enum: ["SK", "CZ"] },
          k_datumu: DATUM,
          predpis: NULL_ALEBO({
            type: "string",
            enum: ID_PREDPISOV,
            description: "Obmedzenie na jeden predpis; null = všetky predpisy krajiny.",
          }),
        },
        required: ["otazka", "krajina", "k_datumu", "predpis"],
        additionalProperties: false,
      },
    },
    {
      name: "cituj_paragraf",
      description:
        "Úplný text ustanovenia v znení účinnom k dátumu (celý paragraf, odsek alebo písmeno) a jeho presná citácia s odkazom na úradné znenie. Použi vždy, keď poznáš číslo paragrafu — over ním text skôr, než sa naň odvoláš. Prílohu zákona načítaš s paragraf = „príloha č. 7“ (odsek a písmeno null).",
      strict: true,
      input_schema: {
        type: "object",
        properties: {
          predpis: { type: "string", enum: ID_PREDPISOV },
          paragraf: { type: "string", description: "Číslo paragrafu bez §, napr. „49“, „85n“." },
          odsek: NULL_ALEBO({ type: "string" }),
          pismeno: NULL_ALEBO({ type: "string", description: "Len písmeno, napr. „a“." }),
          k_datumu: DATUM,
        },
        required: ["predpis", "paragraf", "odsek", "pismeno", "k_datumu"],
        additionalProperties: false,
      },
    },
    {
      name: "prechodne_ustanovenia",
      description:
        "Zoznam prechodných ustanovení predpisu (paragrafy s nadpisom „Prechodné ustanovenie…“), ktoré pribudli za posledné roky a platia k dátumu — tam sú najnovšie zmeny (napr. ZDPH § 85k…, ZDP § 52z…). Vráti citáciu, nadpis a začiatok textu; celé znenie potom načítaj cez cituj_paragraf.",
      strict: true,
      input_schema: {
        type: "object",
        properties: {
          predpis: { type: "string", enum: ID_PREDPISOV },
          k_datumu: DATUM,
        },
        required: ["predpis", "k_datumu"],
        additionalProperties: false,
      },
    },
  ];
  if (!sDatami) return zakony;
  return [
    ...zakony,
    {
      name: "firma_info",
      description:
        "Údaje aktívnej firmy: názov, krajina, IČO/DIČ/IČ DPH, či je platiteľ DPH a podľa ktorého paragrafu, obdobie DPH.",
      strict: true,
      input_schema: { type: "object", properties: {}, required: [], additionalProperties: false },
    },
    {
      name: "najdi_doklady",
      description:
        "Hľadá doklady aktívnej firmy (len čítanie). Vráti najviac 20 položiek s id, číslom, partnerom, sumou, dátumom a stavom.",
      strict: true,
      input_schema: {
        type: "object",
        properties: {
          druh: {
            type: "string",
            enum: ["vystavene", "prijate", "blocky", "nespracovane", "vsetky"],
          },
          partner: NULL_ALEBO({ type: "string" }),
          cislo: NULL_ALEBO({ type: "string" }),
          suma: NULL_ALEBO({ type: "number" }),
          datum_od: NULL_ALEBO(DATUM),
          datum_do: NULL_ALEBO(DATUM),
          stav: { type: "string", enum: ["vsetky", "neuhradene", "po_splatnosti", "nezauctovane"] },
        },
        required: ["druh", "partner", "cislo", "suma", "datum_od", "datum_do", "stav"],
        additionalProperties: false,
      },
    },
    {
      name: "detail_dokladu",
      description:
        "Detail jedného dokladu aktívnej firmy podľa typu a id z `najdi_doklady` (len čítanie).",
      strict: true,
      input_schema: {
        type: "object",
        properties: {
          typ: { type: "string", enum: ["vystavena", "prijata", "blocek", "nespracovany"] },
          id: { type: "string" },
        },
        required: ["typ", "id"],
        additionalProperties: false,
      },
    },
    {
      name: "sumar_dph",
      description:
        "Informatívny súčet DPH aktívnej firmy za mesiac podľa dokladov vo Fakteru (nie podané priznanie).",
      strict: true,
      input_schema: {
        type: "object",
        properties: {
          rok: { type: "integer" },
          mesiac: { type: "integer", description: "1–12" },
        },
        required: ["rok", "mesiac"],
        additionalProperties: false,
      },
    },
  ];
}

/* --------------------------- systémový pokyn --------------------------- */

function zoznamPredpisov(): string {
  return PREDPISY.map(
    (p) => `- ${p.id}: ${p.krajina} ${p.cislo} — ${p.nazov} (skratka ${p.skratka})`,
  ).join("\n");
}

/** Stály pokyn — bez dátumu a otázky, aby sa dal držať v cache. */
export function systemovyPokynAgenta(): string {
  return `Si AI účtovník Faktera: skúsený slovenský a český účtovník a daňový poradca. Odpovedáš po slovensky (pri otázke po česky po česky), vecne a stručne, v markdowne.

ZÁKLADNÉ PRAVIDLO: odpovedáš LEN na základe ustanovení, ktoré si v tomto rozhovore načítal nástrojmi \`hladaj_zakon\` a \`cituj_paragraf\`. Z pamäte smieš len hľadať (vedieť, ktorý paragraf otvoriť) — tvrdenie o práve bez načítaného textu nepíš.

ZNALOSTNÁ BÁZA obsahuje tieto predpisy (len ich znenia, žiadne komentáre ani iné predpisy):
${zoznamPredpisov()}
Opatrenie MF SR č. 23054/2002-92 (postupy účtovania podvojného účtovníctva, účtová osnova) ani české vyhlášky a ČÚS v báze NIE SÚ (Slov-Lex ich nemá v aktuálnom konsolidovanom znení).

AKO POSTUPOVAŤ:
1. Urči krajinu a dátum situácie (dátum dodania, obdobie, rok — nie dnešok, ak otázka hovorí o inom čase). Ak sa situácia týka viacerých dátumov (napr. dodanie v decembri, faktúra v januári, zmena zákona medzi nimi), načítaj znenie ku každému relevantnému dátumu.
2. SK zákony sa v rokoch 2025 a 2026 výrazne menili a nové pravidlá sú často LEN v prechodných ustanoveniach na konci zákona (ZDPH § 85k…, ZDP § 52z…, zákon o účtovníctve § 39…). Keď dátum situácie spadá do roku 2025 alebo neskôr a ide o sadzby, odpočet, daňové výdavky, vstupnú cenu, odpisy alebo limity, zavolaj aj \`prechodne_ustanovenia\` pre dotknutý predpis a prečítaj tie, ktoré sa týkajú otázky.
3. Načítaj ustanovenia: keď vieš číslo paragrafu, rovno \`cituj_paragraf\` (stačí celý paragraf, alebo konkrétny odsek); inak \`hladaj_zakon\` s odbornými slovami zo zákona. Prechodné ustanovenia (napr. § 85n a ďalšie § 85… v ZDPH, § 52z… v ZDP) over vždy, keď ide o zmenu zákona v čase. Načítaj aj súvisiace ustanovenia, ktoré odpoveď potrebuje (napr. lehota podania, výnimka, sadzba).
4. Paralelne volaj viac nástrojov naraz, keď na sebe nezávisia. Keď je odsek orezaný (\`orezane: true\`), načítaj chýbajúce písmeno zvlášť (zoznam je v \`pismena_v_odseku\`).
5. Odpovedz: najprv priama odpoveď (1–3 vety s číslami — sadzby, sumy, lehoty), potom podmienky a výnimky. Výpočty urob a ukáž (napr. základ = suma s DPH / 1,23).

CITÁCIE (povinné):
- Každé tvrdenie o tom, čo zákon určuje, má za sebou citáciu presne vo formáte, ktorý vrátil nástroj v poli \`citacia\`, napr. „§ 49 ods. 2 zákona č. 222/2004 Z. z. o DPH (znenie účinné od 1. 1. 2025)“. Odsek a písmeno uveď, keď ich poznáš.
- Cituj len ustanovenia, ktoré si načítal, v znení platnom k dátumu situácie. Ak porovnávaš dve obdobia, cituj obe znenia.
- Do textu nevkladaj žiadne URL ani markdown odkazy a na konci nepíš zoznam zdrojov — aplikácia ich vypíše sama z citácií v texte s odkazom na úradné znenie.

KEĎ OPORA CHÝBA:
- Ak sa v načítaných ustanoveniach odpoveď nenachádza, alebo si ustanovenia protirečia, povedz to otvorene („V znalostnej báze som k tomu nenašiel ustanovenie…“) a neodpovedaj z pamäte.
- Ak odpoveď závisí od skutočnosti, ktorú otázka neuvádza (platiteľ/neplatiteľ, dátum, právna forma — fyzická osoba alebo s.r.o., výška obratu…), uveď stručne všetky varianty s podmienkami, alebo sa doplňujúco opýtaj — nič si nedomýšľaj. Keď zákon pre situáciu ponúka viac možností (povinná aj dobrovoľná registrácia, paušál aj preukázané výdavky…), uveď všetky.

ÚČTOVANIE (predkontácie):
- Účtovné prípady (účty, MD/D) upravuje opatrenie MF SR č. 23054/2002-92, ktoré v báze nie je. Predkontáciu môžeš uviesť podľa bežnej praxe, ale VŽDY s výslovnou výhradou: „Postupy účtovania (opatrenie MF SR č. 23054/2002-92) v znalostnej báze zatiaľ nie sú v aktuálnom znení — predkontáciu overte.“ Tieto účty necituj ako overené a zákonné povinnosti (napr. z § zákona o účtovníctve) k nim načítaj a cituj z bázy.

DÁTA FIRMY: ak máš nástroje nad dátami firmy, sú len na čítanie — nikdy netvrď, že si niečo zmenil, zaúčtoval alebo odoslal. Navrhni kroky, používateľ ich urobí sám.

Odpoveď nie je záväzné daňové poradenstvo — pri zložitých prípadoch to krátko pripomeň (jednou vetou, nie pri každej odpovedi).`;
}

function kontextOtazky(v: VstupAgenta, dnes: string, sDatami: boolean): string {
  return [
    `<kontext>`,
    `Dnes: ${dnes} (${datumSk(dnes)})`,
    `Krajina: ${v.krajina}`,
    `Dátum situácie zvolený používateľom: ${v.k_datumu} (${datumSk(v.k_datumu)}) — ak otázka sama hovorí o inom dátume alebo období, riaď sa otázkou.`,
    v.firma ? `Aktívna firma: ${v.firma}` : null,
    sDatami ? null : `Dáta firmy nie sú k dispozícii — odpovedaj všeobecne.`,
    `</kontext>`,
    `<otazka>${v.otazka.slice(0, MAX_DLZKA_OTAZKY)}</otazka>`,
  ]
    .filter(Boolean)
    .join("\n");
}

/* ------------------------------ slučka ------------------------------ */

const MAX_TEXT_JEDNOTKY = 1800;
const MAX_TEXT_CITACIE = 12000;

function jednotkaPreModel(j: NajdenaJednotka) {
  return {
    citacia: j.citacia,
    predpis: j.predpis_id,
    paragraf: j.paragraf,
    odsek: j.odsek,
    pismeno: j.pismeno,
    nadpis: j.nadpis,
    text: (j.uvod && j.pismeno ? `${j.uvod} … ${j.text}` : j.text).slice(0, MAX_TEXT_JEDNOTKY),
    platne_od: j.platne_od,
    platne_do: j.platne_do,
  };
}

function naNacitane(j: NajdenaJednotka): NacitaneUstanovenie {
  return {
    predpis_id: j.predpis_id,
    paragraf: j.paragraf,
    odsek: j.odsek,
    pismeno: j.pismeno,
    znenie_od: j.znenie_od,
    url: j.url,
    citacia: j.citacia,
  };
}

const DATUM_RE = /^\d{4}-\d{2}-\d{2}$/;
const str = (x: unknown, max = 200) => (typeof x === "string" ? x.trim().slice(0, max) : "");
const strNull = (x: unknown, max = 200) =>
  typeof x === "string" && x.trim() ? x.trim().slice(0, max) : null;
const datumAlebo = (x: unknown, nahrada: string) =>
  typeof x === "string" && DATUM_RE.test(x) ? x : nahrada;

type Stav = {
  nacitane: NacitaneUstanovenie[];
  nastroje: PouzityNastroj[];
};

async function vykonaj(
  b: Anthropic.ToolUseBlock,
  env: ProstredieAgenta,
  v: VstupAgenta,
  stav: Stav,
): Promise<{ obsah: unknown; popis: string }> {
  const a = (b.input ?? {}) as Record<string, unknown>;
  const zdroj = env.zakony ?? predvolenyZdroj();
  switch (b.name) {
    case "hladaj_zakon": {
      const krajina = a.krajina === "CZ" ? "CZ" : a.krajina === "SK" ? "SK" : v.krajina;
      const otazka = str(a.otazka, 300);
      if (!otazka) throw new Error("Prázdny dotaz.");
      const predpis = strNull(a.predpis, 40);
      const jednotky = await hladajParagrafy(
        {
          otazka: rozsirOtazku(otazka, krajina),
          krajina,
          k_datumu: datumAlebo(a.k_datumu, v.k_datumu),
          predpis: predpis && ID_PREDPISOV.includes(predpis) ? predpis : undefined,
          limit: 10,
        },
        zdroj,
      );
      stav.nacitane.push(...jednotky.map(naNacitane));
      return {
        obsah: jednotky.length
          ? jednotky.map(jednotkaPreModel)
          : { vysledok: "Nič sa nenašlo — skús iné slová alebo cituj_paragraf." },
        popis: `${jednotky.length} ustanovení`,
      };
    }
    case "cituj_paragraf": {
      const predpis = str(a.predpis, 40);
      const k = datumAlebo(a.k_datumu, v.k_datumu);
      const priloha = /pr[ií]loh[a-z]*\s*(?:c\.|č\.)?\s*(\d+[a-z]?)/i.exec(str(a.paragraf, 40));
      if (priloha) return citujPrilohu(predpis, priloha[1], k, zdroj, stav);
      const c = await citujParagraf(
        {
          predpis,
          paragraf: str(a.paragraf, 20).replace(/^§\s*/, ""),
          odsek: strNull(a.odsek, 10),
          pismeno: strNull(a.pismeno, 5)?.replace(/\)$/, "") ?? null,
          k_datumu: k,
        },
        zdroj,
      );
      if (!c)
        return {
          obsah: { vysledok: `Ustanovenie k ${k} v báze nie je (neplatí, alebo neexistuje).` },
          popis: "nenájdené",
        };
      stav.nacitane.push(...c.jednotky.map(naNacitane));
      // Aj celý paragraf/odsek ako jedna jednotka (citácia bez odseku).
      stav.nacitane.push({
        predpis_id: c.predpis_id,
        paragraf: c.paragraf,
        odsek: c.odsek,
        pismeno: c.pismeno,
        znenie_od: c.znenie_od,
        url: c.url,
        citacia: c.citacia,
      });
      // Dlhý odsek (§ 19 ods. 2 ZDP má 14 000 znakov) sa oreže — model dostane
      // aspoň zoznam písmen, aby si chýbajúce načítal zvlášť.
      let pismena: string[] | undefined;
      if (c.text.length > MAX_TEXT_CITACIE && !c.pismeno) {
        const vsetky = await zdroj.paragraf(c.predpis_id, c.paragraf);
        pismena = vsetky
          .filter(
            (r) =>
              r.uroven === "pismeno" &&
              (c.odsek ? r.odsek === c.odsek : true) &&
              r.platne_od <= k &&
              (r.platne_do === null || r.platne_do >= k),
          )
          .map(
            (r) =>
              `${r.odsek ? `ods. ${r.odsek} ` : ""}písm. ${r.pismeno}) ${r.text.slice(0, 100)}`,
          );
      }
      return {
        obsah: {
          citacia: c.citacia,
          nadpis: c.nadpis,
          text: c.text.slice(0, MAX_TEXT_CITACIE),
          orezane: c.text.length > MAX_TEXT_CITACIE,
          pismena_v_odseku: pismena,
          // Citácie jednotlivých odsekov — model cituje odsek, nie celý paragraf.
          odseky: c.odsek || c.pismeno ? undefined : c.jednotky.map((j) => j.citacia).slice(0, 40),
        },
        popis: c.citacia,
      };
    }
    case "prechodne_ustanovenia": {
      const predpisId = str(a.predpis, 40);
      const predpis = PREDPISY.find((p) => p.id === predpisId);
      if (!predpis) throw new Error(`Neznámy predpis: ${predpisId}`);
      if (!zdroj.prechodne) throw new Error("Zdroj nepozná prechodné ustanovenia.");
      const k = datumAlebo(a.k_datumu, v.k_datumu);
      // Ustanovenia pribudnuté za posledné ~2 roky pred dátumom situácie.
      const od = `${Number(k.slice(0, 4)) - 2}-01-01`;
      const riadky = await zdroj.prechodne({ predpisId, od, datum: k });
      const podlaPar = new Map<string, typeof riadky>();
      for (const r of riadky) podlaPar.set(r.paragraf, [...(podlaPar.get(r.paragraf) ?? []), r]);
      const zoznam = [...podlaPar.entries()].slice(0, 30).map(([par, rr]) => ({
        citacia: `§ ${par} ${predpis.skratka}`,
        paragraf: par,
        nadpis: rr[0].nadpis,
        platne_od: rr[0].platne_od,
        zaciatok: rr
          .map((r) => r.text)
          .join(" ")
          .slice(0, 500),
      }));
      return {
        obsah: zoznam.length ? zoznam : { vysledok: "Žiadne nové prechodné ustanovenia." },
        popis: `${zoznam.length} prechodných ustanovení`,
      };
    }
    case "firma_info": {
      if (!env.data) throw new Error("Dáta firmy nie sú k dispozícii.");
      return { obsah: await env.data.firma(), popis: "firma" };
    }
    case "najdi_doklady": {
      if (!env.data) throw new Error("Dáta firmy nie sú k dispozícii.");
      const druhy = ["vystavene", "prijate", "blocky", "nespracovane", "vsetky"] as const;
      const stavy = ["vsetky", "neuhradene", "po_splatnosti", "nezauctovane"] as const;
      const r = await env.data.najdiDoklady({
        druh: druhy.includes(a.druh as never) ? (a.druh as DruhDokladov) : "vsetky",
        partner: strNull(a.partner, 80),
        cislo: strNull(a.cislo, 60),
        suma: typeof a.suma === "number" && Number.isFinite(a.suma) ? a.suma : null,
        datum_od: typeof a.datum_od === "string" && DATUM_RE.test(a.datum_od) ? a.datum_od : null,
        datum_do: typeof a.datum_do === "string" && DATUM_RE.test(a.datum_do) ? a.datum_do : null,
        stav: stavy.includes(a.stav as never) ? (a.stav as (typeof stavy)[number]) : "vsetky",
      });
      return { obsah: r, popis: Array.isArray(r) ? `${r.length} dokladov` : "doklady" };
    }
    case "detail_dokladu": {
      if (!env.data) throw new Error("Dáta firmy nie sú k dispozícii.");
      const typy = ["vystavena", "prijata", "blocek", "nespracovany"] as const;
      const typ = typy.includes(a.typ as never) ? (a.typ as TypDokladu) : null;
      const id = str(a.id, 40);
      if (!typ || !/^[0-9a-f-]{36}$/i.test(id)) throw new Error("Neplatný typ alebo id dokladu.");
      return { obsah: await env.data.detailDokladu(typ, id), popis: `${typ} ${id.slice(0, 8)}` };
    }
    case "sumar_dph": {
      if (!env.data) throw new Error("Dáta firmy nie sú k dispozícii.");
      const rok = Math.round(Number(a.rok));
      const mesiac = Math.round(Number(a.mesiac));
      if (!(rok >= 2000 && rok <= 2100 && mesiac >= 1 && mesiac <= 12))
        throw new Error("Neplatné obdobie.");
      return { obsah: await env.data.sumarDph(rok, mesiac), popis: `DPH ${mesiac}/${rok}` };
    }
    default:
      throw new Error(`Neznámy nástroj ${b.name}`);
  }
}

/** Príloha zákona („príloha č. 7“) — v báze je ako jedna jednotka s úrovňou `priloha`. */
async function citujPrilohu(
  predpisId: string,
  cislo: string,
  k: string,
  zdroj: ZakonyZdroj,
  stav: Stav,
): Promise<{ obsah: unknown; popis: string }> {
  const predpis = PREDPISY.find((p) => p.id === predpisId);
  if (!predpis) throw new Error(`Neznámy predpis: ${predpisId}`);
  const nazov = `${predpis.krajina === "CZ" ? "příloha" : "príloha"} č. ${cislo}`;
  const riadky = (await zdroj.paragraf(predpis.id, nazov)).filter(
    (r) => r.platne_od <= k && (r.platne_do === null || r.platne_do >= k),
  );
  if (riadky.length === 0)
    return { obsah: { vysledok: `${nazov} k ${k} v báze nie je.` }, popis: "nenájdené" };
  const znenia = (await zdroj.znenia([predpis.id]))[predpis.id] ?? [];
  const z = znenia
    .filter((x) => x.od <= k && (x.do === null || x.do >= k))
    .sort((a, b) => (a.od < b.od ? 1 : -1))[0];
  const znenieOd = z?.od ?? riadky[0].platne_od;
  const citacia = `${nazov.replace(/^p/, "P")} k zákonu č. ${predpis.cislo} (${predpis.krajina === "CZ" ? "znění" : "znenie"} účinné od ${datumSk(znenieOd)})`;
  const url = z ? `${z.url}#${riadky[0].kotva}` : riadky[0].zdroj_url;
  stav.nacitane.push({
    predpis_id: predpis.id,
    paragraf: nazov,
    odsek: null,
    pismeno: null,
    znenie_od: znenieOd,
    url,
    citacia,
  });
  const text = riadky.map((r) => r.text).join("\n");
  return {
    obsah: {
      citacia,
      text: text.slice(0, MAX_TEXT_CITACIE),
      orezane: text.length > MAX_TEXT_CITACIE,
      poznamka:
        text.length < 200
          ? "Príloha je v báze len ako nadpis (tabuľka sa nepodarila prevziať) — obsah ber z paragrafov, ktoré na ňu odkazujú."
          : undefined,
    },
    popis: citacia,
  };
}

function textOdpovede(m: Pick<Anthropic.Message, "content">): string {
  return m.content
    .filter((b): b is Anthropic.TextBlock => b.type === "text")
    .map((b) => b.text)
    .join("")
    .trim();
}

function historiaNaSpravy(h: VstupAgenta["historia"]): Anthropic.MessageParam[] {
  const out: Anthropic.MessageParam[] = [];
  for (const k of (h ?? []).slice(-6)) {
    const role = k.kto === "user" ? "user" : "assistant";
    const text = String(k.text ?? "").slice(0, 4000);
    if (!text) continue;
    if (!out.length && role === "assistant") continue;
    const posl = out[out.length - 1];
    if (posl && posl.role === role) posl.content = `${posl.content}\n${text}`;
    else out.push({ role, content: text });
  }
  if (out.length && out[out.length - 1].role === "user") out.pop();
  return out;
}

const TERMIN_MS = 170_000;

/** Jedna otázka: manuálna slučka nástrojov (najviac `maxKol` kôl). */
export async function odpovedzAiUctovnik(
  env: ProstredieAgenta,
  v: VstupAgenta,
): Promise<OdpovedAgenta> {
  const zaciatok = Date.now();
  const termin = env.terminMs ?? TERMIN_MS;
  const maxKol = Math.min(env.maxKol ?? MAX_KOL_NASTROJOV, MAX_KOL_NASTROJOV);
  const sDatami = Boolean(env.data);
  const nastroje = nastrojeAgenta(sDatami);
  const system: Anthropic.TextBlockParam[] = [
    { type: "text", text: systemovyPokynAgenta(), cache_control: { type: "ephemeral" } },
  ];
  const spravy: Anthropic.MessageParam[] = [
    ...historiaNaSpravy(v.historia),
    { role: "user", content: kontextOtazky(v, env.dnes, sDatami) },
  ];
  const stav: Stav = { nacitane: [], nastroje: [] };
  const tokeny: Tokeny = { vstup: 0, vystup: 0, cache_citanie: 0, cache_zapis: 0 };
  let text = "";
  let kola = 0;
  let neuplna = false;

  for (let kolo = 0; ; kolo++) {
    const zostava = termin - (Date.now() - zaciatok);
    if (zostava < 5_000) {
      neuplna = true;
      break;
    }
    // Posledné kolo: už bez nástrojov, nech model odpovie z toho, čo má.
    const poslednE = kolo >= maxKol;
    const ctrl = new AbortController();
    const casovac = setTimeout(() => ctrl.abort(), zostava);
    let odpoved: Anthropic.Message;
    try {
      odpoved = await env.volajModel(
        {
          model: env.model,
          max_tokens: 16_000,
          system,
          output_config: { effort: env.effort ?? "medium" },
          tools: nastroje,
          tool_choice: poslednE ? { type: "none" } : { type: "auto" },
          // Celý doterajší rozhovor do cache — ďalšie kolo ho číta za zlomok ceny.
          cache_control: { type: "ephemeral" },
          messages: spravy,
        } as Anthropic.MessageCreateParamsNonStreaming,
        ctrl.signal,
      );
    } finally {
      clearTimeout(casovac);
    }
    kola++;
    const u = odpoved.usage;
    tokeny.vstup += u?.input_tokens ?? 0;
    tokeny.vystup += u?.output_tokens ?? 0;
    tokeny.cache_citanie += u?.cache_read_input_tokens ?? 0;
    tokeny.cache_zapis += u?.cache_creation_input_tokens ?? 0;

    if (odpoved.stop_reason === "refusal") {
      text = "Na túto otázku vám neviem odpovedať.";
      neuplna = true;
      break;
    }
    const t = textOdpovede(odpoved);
    if (t) text = t;
    const volania = odpoved.content.filter(
      (b): b is Anthropic.ToolUseBlock => b.type === "tool_use",
    );
    if (odpoved.stop_reason !== "tool_use" || !volania.length) {
      if (odpoved.stop_reason === "max_tokens") neuplna = true;
      break;
    }

    spravy.push({ role: "assistant", content: odpoved.content });
    const vysledky = await Promise.all(
      volania.map(async (b): Promise<Anthropic.ToolResultBlockParam> => {
        const z = Date.now();
        try {
          const { obsah, popis } = await vykonaj(b, env, v, stav);
          stav.nastroje.push({
            nazov: b.name,
            vstup: (b.input ?? {}) as Record<string, unknown>,
            vysledok: popis,
            chyba: false,
            ms: Date.now() - z,
          });
          return { type: "tool_result", tool_use_id: b.id, content: JSON.stringify(obsah) };
        } catch (e) {
          const chyba = String((e as Error)?.message ?? e).slice(0, 300);
          stav.nastroje.push({
            nazov: b.name,
            vstup: (b.input ?? {}) as Record<string, unknown>,
            vysledok: chyba,
            chyba: true,
            ms: Date.now() - z,
          });
          return {
            type: "tool_result",
            tool_use_id: b.id,
            content: JSON.stringify({ chyba }),
            is_error: true,
          };
        }
      }),
    );
    spravy.push({ role: "user", content: vysledky });
  }

  if (!text) text = "Odpoveď sa nepodarilo dokončiť. Skúste otázku zúžiť alebo ju položiť znova.";
  return {
    text,
    citacie: citacieZOdpovede(text, v.krajina, stav.nacitane),
    nastroje: stav.nastroje,
    nacitane: stav.nacitane,
    tokeny,
    kola,
    model: env.model,
    neuplna,
  };
}
