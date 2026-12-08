/*
  Rozdelenie znení zákonov na jednotky (paragraf / odsek / písmeno / príloha)
  a zlúčenie rovnakého textu naprieč zneniami. Bez siete a bez DB — skript
  `scripts/zakony/stiahni.ts` sem posiela stiahnuté HTML (Slov-Lex) a riadky
  SPARQL (e-Sbírka).

  Jednotky:
    - `odsek`    — odsek paragrafu vrátane všetkých jeho písmen a bodov,
    - `pismeno`  — písmeno zvlášť (na presnú citáciu „§ 19 ods. 3 písm. l)“),
                   `uvod` nesie úvodnú vetu odseku, ku ktorej písmeno patrí,
    - `paragraf` — len paragraf bez odsekov (celý jeho text),
    - `priloha`  — príloha v HTML (prílohy v PDF sa nesťahujú).
  Fulltext hľadá v odsekoch, paragrafoch bez odsekov a prílohách; písmená sú
  v texte odseku, preto sa samostatne do fulltextu nedávajú (`vo_fulltexte`).
*/
import { createHash } from "node:crypto";
import { bezDiakritiky, klucJednotky } from "./zakony-citacie";
import type { Krajina } from "./zakony-predpisy";

export type Uroven = "paragraf" | "odsek" | "pismeno" | "priloha";

export type Jednotka = {
  paragraf: string;
  odsek: string | null;
  pismeno: string | null;
  uroven: Uroven;
  nadpis: string | null;
  /** Úvodná veta odseku (len pri písmene). */
  uvod: string | null;
  text: string;
  /** Kotva v rámci znenia (`paragraf-49.odsek-2`, `par_6-odst_2`). */
  kotva: string;
};

export type Znenie = { od: string; do: string | null; url: string };

export type RiadokDb = {
  predpis_id: string;
  krajina: Krajina;
  kluc: string;
  paragraf: string;
  odsek: string | null;
  pismeno: string | null;
  uroven: Uroven;
  nadpis: string | null;
  uvod: string | null;
  text: string;
  hladaj_text: string;
  vo_fulltexte: boolean;
  text_hash: string;
  platne_od: string;
  platne_do: string | null;
  kotva: string;
  /** URL prvého znenia, v ktorom sa tento text objavil (s kotvou). */
  zdroj_url: string;
  /** Začiatky všetkých znení, v ktorých je text rovnaký. */
  znenia: string[];
};

/* ------------------------------------------------------------------ */
/* Malý HTML parser — Slov-Lex generuje pravidelné HTML (XSLT), stačí  */
/* strom prvkov s atribútmi; skripty a štýly sa preskočia.             */
/* ------------------------------------------------------------------ */

export type Uzol = {
  tag: string;
  attrs: Record<string, string>;
  deti: (Uzol | string)[];
  rodic: Uzol | null;
};

const PRAZDNE = new Set([
  "br",
  "img",
  "hr",
  "meta",
  "link",
  "input",
  "col",
  "area",
  "base",
  "source",
  "wbr",
]);

const ENTITY: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};
export function dekodujEntity(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (cele, e: string) => {
    if (e[0] === "#") {
      const n = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) ? String.fromCodePoint(n) : cele;
    }
    return ENTITY[e.toLowerCase()] ?? cele;
  });
}

export function parsujHtml(html: string): Uzol {
  const koren: Uzol = { tag: "#root", attrs: {}, deti: [], rodic: null };
  let akt = koren;
  const re =
    /<!--[\s\S]*?-->|<!(?:doctype|DOCTYPE)[^>]*>|<(\/?)([a-zA-Z][a-zA-Z0-9:-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>|([^<]+)|</g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    if (m[4] !== undefined) {
      akt.deti.push(dekodujEntity(m[4]));
      continue;
    }
    if (m[2] === undefined) continue; // komentár, doctype, osamelé „<“
    const tag = m[2].toLowerCase();
    if (m[1] === "/") {
      // Zatvor najbližší otvorený prvok s rovnakým menom (tolerantne k chybám).
      let u: Uzol | null = akt;
      while (u && u.tag !== tag) u = u.rodic;
      if (u && u.rodic) akt = u.rodic;
      continue;
    }
    const attrs: Record<string, string> = {};
    for (const a of m[3].matchAll(
      /([a-zA-Z_:][a-zA-Z0-9_:.-]*)\s*(?:=\s*("([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g,
    )) {
      attrs[a[1].toLowerCase()] = dekodujEntity(a[3] ?? a[4] ?? a[5] ?? "");
    }
    const uzol: Uzol = { tag, attrs, deti: [], rodic: akt };
    akt.deti.push(uzol);
    if (tag === "script" || tag === "style") {
      const kon = html.toLowerCase().indexOf(`</${tag}`, re.lastIndex);
      re.lastIndex = kon < 0 ? html.length : html.indexOf(">", kon) + 1;
      continue;
    }
    if (!PRAZDNE.has(tag) && !m[3].trim().endsWith("/")) akt = uzol;
  }
  return koren;
}

function triedy(u: Uzol): string[] {
  return (u.attrs.class ?? "").split(/\s+/).filter(Boolean);
}
function maTriedu(u: Uzol, t: string): boolean {
  return triedy(u).includes(t);
}
function detiUzly(u: Uzol): Uzol[] {
  return u.deti.filter((d): d is Uzol => typeof d !== "string");
}
export function najdiVsetky(u: Uzol, test: (x: Uzol) => boolean, out: Uzol[] = []): Uzol[] {
  for (const d of detiUzly(u)) {
    if (test(d)) out.push(d);
    najdiVsetky(d, test, out);
  }
  return out;
}

function normalizujMedzery(s: string): string {
  return s.replace(/[ \t\r\n\u00a0]+/g, " ").trim();
}

/** Text prvku; odkazy na poznámky pod čiarou („³⁵)“) a skryté prvky vynechá. */
function surovyText(u: Uzol): string {
  let s = "";
  for (const d of u.deti) {
    if (typeof d === "string") {
      s += d;
      continue;
    }
    if (d.tag === "a" && (d.attrs.href ?? "").startsWith("#poznamky")) continue;
    if (maTriedu(d, "poznamka") || maTriedu(d, "poznamky")) continue;
    if (d.tag === "br") {
      s += "\n";
      continue;
    }
    const vnutro = surovyText(d);
    const blok =
      d.tag === "div" || d.tag === "p" || d.tag === "tr" || d.tag === "li" || d.tag === "table";
    s += blok ? `\n${vnutro}\n` : d.tag === "td" || d.tag === "th" ? ` ${vnutro} ` : vnutro;
  }
  return s;
}

/**
 * Text skupiny (odsek, písmeno, bod…) v čitateľnom tvare: označenie + text
 * na jednom riadku, vnorené písmená a body na ďalších riadkoch.
 */
export function textSkupiny(u: Uzol): string {
  const riadky: string[] = [];
  let aktualny = "";
  const flush = () => {
    const t = normalizujMedzery(aktualny);
    if (t) riadky.push(t);
    aktualny = "";
  };
  for (const d of detiUzly(u)) {
    const tr = triedy(d);
    if (tr.some((t) => t.endsWith("Oznacenie"))) aktualny += normalizujMedzery(surovyText(d)) + " ";
    else if (tr.includes("text")) aktualny += normalizujMedzery(surovyText(d)) + " ";
    else if (tr.some((t) => t.endsWith("Nadpis"))) continue;
    else if (tr.includes("Skupina")) {
      flush();
      riadky.push(textSkupiny(d));
    } else aktualny += normalizujMedzery(surovyText(d)) + " ";
  }
  flush();
  return riadky.filter(Boolean).join("\n");
}

function oznacenieZId(id: string, typ: "odsek" | "pismeno"): string | null {
  const m = id.match(new RegExp(`\\.${typ}-([0-9a-z]+)(?:$|\\.)`));
  return m ? m[1] : null;
}

/**
 * Jednotky jedného znenia zo Slov-Lex HTML (`static.slov-lex.sk/.../{yyyymmdd}.html`).
 * Paragrafy majú id `paragraf-49`, odseky `paragraf-49.odsek-2`, písmená
 * `paragraf-49.odsek-2.pismeno-a` (alebo `paragraf-2.pismeno-d` bez odseku).
 */
export function jednotkySlovLex(html: string): Jednotka[] {
  const koren = parsujHtml(html);
  const out: Jednotka[] = [];
  const paragrafy = najdiVsetky(
    koren,
    (u) => /^paragraf-[0-9a-z]+$/.test(u.attrs.id ?? "") && maTriedu(u, "paragraf"),
  );
  const videne = new Set<string>();
  for (const p of paragrafy) {
    const paragraf = (p.attrs.id ?? "").slice("paragraf-".length);
    if (videne.has(paragraf)) continue;
    videne.add(paragraf);
    // Nadpis paragrafu; bez neho nadpis skupiny paragrafov („Daňové výdavky“ nad § 19 ZDP).
    const nadpisUzol =
      detiUzly(p).find((d) => maTriedu(d, "paragrafNadpis")) ??
      (p.rodic && maTriedu(p.rodic, "skupinaParagrafov")
        ? detiUzly(p.rodic).find((d) => maTriedu(d, "skupinaParagrafovOznacenie"))
        : undefined);
    const nadpis = nadpisUzol ? normalizujMedzery(surovyText(nadpisUzol)) || null : null;
    const odseky = detiUzly(p).filter((d) => maTriedu(d, "odsek"));
    const pismenaPriamo = detiUzly(p).filter((d) => maTriedu(d, "pismeno"));

    const pridajPismena = (rodic: Uzol, odsek: string | null) => {
      const uvodUzol = detiUzly(rodic).find((d) => maTriedu(d, "text"));
      const uvod = uvodUzol ? normalizujMedzery(surovyText(uvodUzol)) || null : null;
      for (const pis of detiUzly(rodic).filter((d) => maTriedu(d, "pismeno"))) {
        const pismeno = oznacenieZId(pis.attrs.id ?? "", "pismeno");
        if (!pismeno) continue;
        out.push({
          paragraf,
          odsek,
          pismeno,
          uroven: "pismeno",
          nadpis,
          uvod,
          text: textSkupiny(pis),
          kotva: pis.attrs.id ?? "",
        });
      }
    };

    if (odseky.length === 0) {
      const text = textSkupiny(p).replace(/^§\s*\S+\s*/, "");
      if (text)
        out.push({
          paragraf,
          odsek: null,
          pismeno: null,
          uroven: "paragraf",
          nadpis,
          uvod: null,
          text,
          kotva: p.attrs.id ?? "",
        });
      if (pismenaPriamo.length) pridajPismena(p, null);
      continue;
    }
    /*
      Niektoré paragrafy majú písmená ako súrodencov odseku, nie v ňom (§ 15 ZDP:
      `paragraf-15.odsek-1` „Sadzba dane je … pre“ a vedľa neho `paragraf-15.pismeno-a`,
      `pismeno-b`). Patria k odseku, ktorý im v dokumente predchádza — bez toho
      v báze ostala len úvodná veta bez sadzieb.
    */
    const pismenaZaOdsekom = new Map<Uzol, Uzol[]>();
    let predosly: Uzol | null = null;
    for (const d of detiUzly(p)) {
      if (maTriedu(d, "odsek")) predosly = d;
      else if (maTriedu(d, "pismeno") && predosly)
        pismenaZaOdsekom.set(predosly, [...(pismenaZaOdsekom.get(predosly) ?? []), d]);
    }
    for (const o of odseky) {
      const odsek = oznacenieZId(o.attrs.id ?? "", "odsek");
      if (!odsek) continue;
      const vlastny = textSkupiny(o);
      const susedia = pismenaZaOdsekom.get(o) ?? [];
      const text = [vlastny, ...susedia.map((x) => textSkupiny(x))].filter(Boolean).join("\n");
      if (!text) continue;
      out.push({
        paragraf,
        odsek,
        pismeno: null,
        uroven: "odsek",
        nadpis,
        uvod: null,
        text,
        kotva: o.attrs.id ?? "",
      });
      pridajPismena(o, odsek);
      for (const pis of susedia) {
        const pismeno = oznacenieZId(pis.attrs.id ?? "", "pismeno");
        if (!pismeno) continue;
        out.push({
          paragraf,
          odsek,
          pismeno,
          uroven: "pismeno",
          nadpis,
          uvod: normalizujMedzery(vlastny.replace(/^\(\d+[a-z]?\)\s*/, "")) || null,
          text: textSkupiny(pis),
          kotva: pis.attrs.id ?? "",
        });
      }
    }
  }
  // Prílohy v HTML (`prilohy.priloha-priloha_c_7_k_zakonu_…`).
  for (const pr of najdiVsetky(
    koren,
    (u) => maTriedu(u, "priloha") && /^prilohy\.priloha-[^.]+$/.test(u.attrs.id ?? ""),
  )) {
    const id = pr.attrs.id ?? "";
    const c = id.match(/priloha_c_([0-9a-z]+)/);
    // Prílohy, ktoré sú len v PDF, majú v HTML iba odkaz „Prevziať prílohu - …“.
    const text = normalizujMedzery(surovyText(pr).replace(/\n+/g, " \n "))
      .replace(/ ?\n ?/g, "\n")
      .replace(/Prevziať prílohu - [^\n]*/g, "[príloha je len v PDF, text sa nesťahuje]");
    if (!c || !text) continue;
    const kluc = `príloha č. ${c[1]}`;
    if (out.some((j) => j.uroven === "priloha" && j.paragraf === kluc)) continue;
    out.push({
      paragraf: kluc,
      odsek: null,
      pismeno: null,
      uroven: "priloha",
      nadpis: null,
      uvod: null,
      text,
      kotva: id,
    });
  }
  return out;
}

/** Zoznam znení z `index.portal` (atribúty data-ucinnostod/do); vyhlásené znenie sa vynechá. */
export function zneniaSlovLex(indexHtml: string, zakladUrl: string): Znenie[] {
  const out: Znenie[] = [];
  for (const m of indexHtml.matchAll(/<tr[^>]*class="effectivenessHistoryItem"[^>]*>/g)) {
    const tag = m[0];
    if (/data-vyhlasene="1"/.test(tag)) continue;
    const od = tag.match(/data-ucinnostod="(\d{4}-\d{2}-\d{2})"/)?.[1];
    const doo = tag.match(/data-ucinnostdo="(\d{4}-\d{2}-\d{2})?"/)?.[1] ?? null;
    if (!od) continue;
    out.push({ od, do: doo, url: `${zakladUrl}${od.replace(/-/g, "")}.html` });
  }
  return out.sort((a, b) => (a.od < b.od ? -1 : 1));
}

/* ------------------------------------------------------------------ */
/* e-Sbírka: riadky SPARQL (fragment znenia, predok, citácia, typ,     */
/* text v HTML) → jednotky.                                             */
/* ------------------------------------------------------------------ */

export type FragmentEsbirka = {
  /** IRI fragmentu znenia (…/dokument/norma/cast_1/…/par_6/odst_2). */
  f: string;
  rodic: string | null;
  /** „§ 6 odst. 2 písm. a)“ — chýba pri nadpisoch. */
  citacia: string | null;
  poradie: string;
  /** Posledná časť IRI typu: Paragraf, Odstavec_Dc, Pismeno_Lb, Bod_Dd, Nadpis_pod… */
  typ: string;
  /** HTML text fragmentu (`<var>(2)</var> Osoba podle <a …>odstavce 1</a> …`). */
  html: string;
  /** Relatívna URL fragmentu na portáli (`/sb/2004/235/2025-07-01#par_6-odst_2`). */
  url: string | null;
};

function textEsbirka(html: string): string {
  return normalizujMedzery(
    dekodujEntity(html.replace(/<br\s*\/?>/gi, " ").replace(/<[^>]+>/g, " ")),
  )
    .replace(/\s+([,.;:)])/g, "$1")
    .replace(/\(\s+/g, "(");
}

export function jednotkyEsbirka(fragmenty: FragmentEsbirka[]): Jednotka[] {
  const deti = new Map<string, FragmentEsbirka[]>();
  for (const f of fragmenty) {
    if (!f.rodic) continue;
    const zoz = deti.get(f.rodic) ?? [];
    zoz.push(f);
    deti.set(f.rodic, zoz);
  }
  for (const zoz of deti.values())
    zoz.sort((a, b) => (a.poradie < b.poradie ? -1 : a.poradie > b.poradie ? 1 : 0));

  const jeObsah = (f: FragmentEsbirka) => !/^(PPC|Virtual_PPC|Nadpis)/.test(f.typ);
  const textStromu = (f: FragmentEsbirka): string => {
    const vlastny = textEsbirka(f.html);
    const pod = (deti.get(f.f) ?? []).filter(jeObsah).map(textStromu).filter(Boolean);
    return [vlastny, ...pod].filter(Boolean).join("\n");
  };
  const kotva = (f: FragmentEsbirka) =>
    f.url && f.url.includes("#") ? f.url.split("#")[1] : (f.f.split("/norma/")[1] ?? f.f);
  const zCitacie = (c: string | null) => {
    const m = (c ?? "").match(/^§\s*(\S+)(?:\s+odst\.\s*(\S+))?(?:\s+písm\.\s*([a-z]{1,2})\))?/);
    return m ? { paragraf: m[1], odsek: m[2] ?? null, pismeno: m[3] ?? null } : null;
  };

  const out: Jednotka[] = [];
  const videne = new Set<string>();
  const paragrafy = fragmenty.filter((f) => f.typ === "Paragraf" && f.f.includes("/norma/"));
  paragrafy.sort((a, b) => (a.poradie < b.poradie ? -1 : 1));
  for (const p of paragrafy) {
    const c = zCitacie(p.citacia);
    if (!c || videne.has(c.paragraf)) continue;
    videne.add(c.paragraf);
    const pd = deti.get(p.f) ?? [];
    // Vlastný nadpis paragrafu, inak posledný skupinový nadpis („Plátci“) pred ním.
    const skupinovy = p.rodic
      ? (deti.get(p.rodic) ?? [])
          .filter((d) => d.typ === "Nadpis_nad" && d.poradie < p.poradie)
          .pop()
      : undefined;
    const nadpisF = pd.find((d) => d.typ.startsWith("Nadpis")) ?? skupinovy;
    const nadpis = nadpisF ? textEsbirka(nadpisF.html) || null : null;
    const odseky = pd.filter((d) => d.typ.startsWith("Odstavec"));
    const pismena = (r: FragmentEsbirka, odsek: string | null) => {
      const uvod = textEsbirka(r.html) || null;
      for (const pis of (deti.get(r.f) ?? []).filter((d) => d.typ.startsWith("Pismeno"))) {
        const cp = zCitacie(pis.citacia);
        if (!cp?.pismeno) continue;
        out.push({
          paragraf: c.paragraf,
          odsek,
          pismeno: cp.pismeno,
          uroven: "pismeno",
          nadpis,
          uvod,
          text: textStromu(pis),
          kotva: kotva(pis),
        });
      }
    };
    if (odseky.length === 0) {
      const text = pd.filter(jeObsah).map(textStromu).filter(Boolean).join("\n");
      if (text)
        out.push({
          paragraf: c.paragraf,
          odsek: null,
          pismeno: null,
          uroven: "paragraf",
          nadpis,
          uvod: null,
          text,
          kotva: kotva(p),
        });
      pismena(p, null);
      continue;
    }
    for (const o of odseky) {
      const co = zCitacie(o.citacia);
      if (!co?.odsek) continue;
      const text = textStromu(o);
      if (!text) continue;
      out.push({
        paragraf: c.paragraf,
        odsek: co.odsek,
        pismeno: null,
        uroven: "odsek",
        nadpis,
        uvod: null,
        text,
        kotva: kotva(o),
      });
      pismena(o, co.odsek);
    }
  }
  // Prílohy: blok prílohy so všetkým, čo je pod ním.
  for (const pr of fragmenty.filter((f) => f.typ === "Block_Priloha")) {
    const hlavicka = (deti.get(pr.f) ?? []).find((d) => d.typ === "Hlavicka_priloha");
    const nazov = hlavicka ? textEsbirka(hlavicka.html) : "";
    const cislo =
      nazov.match(/č\.\s*([0-9a-z]+)/i)?.[1] ?? pr.f.match(/priloha_?(\d+[a-z]?)/i)?.[1];
    const text = textStromu(pr);
    if (!cislo || !text) continue;
    const kluc = `příloha č. ${cislo}`;
    if (out.some((j) => j.uroven === "priloha" && j.paragraf === kluc)) continue;
    out.push({
      paragraf: kluc,
      odsek: null,
      pismeno: null,
      uroven: "priloha",
      nadpis: null,
      uvod: null,
      text,
      kotva: kotva(pr),
    });
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Zlúčenie znení                                                     */
/* ------------------------------------------------------------------ */

export function hashTextu(nadpis: string | null, uvod: string | null, text: string): string {
  return createHash("sha256")
    .update(`${nadpis ?? ""}\u0000${uvod ?? ""}\u0000${text}`)
    .digest("hex");
}

/**
 * Z jednotiek po zneniach (vzostupne podľa dátumu) urobí riadky s platnosťou:
 * rovnaký text v nasledujúcom znení predĺži existujúci riadok, zmena textu
 * (alebo medzera — jednotka v znení chýbala) založí nový riadok.
 */
export function zlucZnenia(
  predpis: { id: string; krajina: Krajina },
  znenia: { znenie: Znenie; jednotky: Jednotka[] }[],
): RiadokDb[] {
  const zoradene = [...znenia].sort((a, b) => (a.znenie.od < b.znenie.od ? -1 : 1));
  const otvorene = new Map<string, RiadokDb>();
  const vsetky: RiadokDb[] = [];
  zoradene.forEach(({ znenie, jednotky }) => {
    const tuto = new Set<string>();
    for (const j of jednotky) {
      const kluc =
        j.uroven === "priloha" ? j.paragraf : klucJednotky(j.paragraf, j.odsek, j.pismeno);
      if (tuto.has(kluc)) continue; // duplicitné id v jednom znení — prvé vyhrá
      tuto.add(kluc);
      const hash = hashTextu(j.nadpis, j.uvod, j.text);
      const pred = otvorene.get(kluc);
      if (pred && pred.text_hash === hash) {
        pred.platne_do = znenie.do;
        pred.znenia.push(znenie.od);
        continue;
      }
      const novy: RiadokDb = {
        predpis_id: predpis.id,
        krajina: predpis.krajina,
        kluc,
        paragraf: j.paragraf,
        odsek: j.odsek,
        pismeno: j.pismeno,
        uroven: j.uroven,
        nadpis: j.nadpis,
        uvod: j.uvod,
        text: j.text,
        hladaj_text: bezDiakritiky([j.nadpis, j.uvod, j.text].filter(Boolean).join(" ")),
        vo_fulltexte: j.uroven !== "pismeno",
        text_hash: hash,
        platne_od: znenie.od,
        platne_do: znenie.do,
        kotva: j.kotva,
        zdroj_url: `${znenie.url}#${j.kotva}`,
        znenia: [znenie.od],
      };
      otvorene.set(kluc, novy);
      vsetky.push(novy);
    }
    // Jednotka, ktorá v tomto znení chýba, sa už predĺžiť nesmie.
    for (const k of [...otvorene.keys()]) if (!tuto.has(k)) otvorene.delete(k);
  });
  return vsetky;
}
