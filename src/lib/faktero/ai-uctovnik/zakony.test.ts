import { describe, expect, it } from "vitest";
import { formatujCitaciu, parsujCitacie, tsQueryZOtazky, vyberPlatny } from "./zakony-citacie";
import { predpisPodlaId } from "./zakony-predpisy";
import {
  jednotkySlovLex,
  jednotkyEsbirka,
  zlucZnenia,
  zneniaSlovLex,
  type Jednotka,
} from "./zakony-parsovanie";
import {
  citujParagraf,
  hladajParagrafy,
  najdiPredpis,
  vyberUstanovenie,
  znenieKDatumu,
  type RiadokZakona,
  type ZakonyZdroj,
} from "./zakony.server";

describe("parsujCitacie", () => {
  it("§ 49 ods. 2 ZDPH", () => {
    expect(parsujCitacie("Môžem podľa § 49 ods. 2 ZDPH odpočítať daň?", "SK")).toEqual([
      { paragraf: "49", odsek: "2", pismeno: null, predpis_id: "sk-222-2004" },
    ]);
  });
  it("písmeno a názov zákona v skloňovaní", () => {
    expect(parsujCitacie("§ 19 ods. 3 písm. l) zákona o dani z príjmov", "SK")).toEqual([
      { paragraf: "19", odsek: "3", pismeno: "l", predpis_id: "sk-595-2003" },
    ]);
  });
  it("číslo predpisu a paragraf s písmenom", () => {
    expect(parsujCitacie("pozri § 85kd zákona č. 222/2004 Z. z.")).toEqual([
      { paragraf: "85kd", odsek: null, pismeno: null, predpis_id: "sk-222-2004" },
    ]);
  });
  it("ZoU bez odseku, viac citácií, predpis len pri jednej", () => {
    expect(parsujCitacie("§ 4 ZoU a tiež § 17", "SK")).toEqual([
      { paragraf: "4", odsek: null, pismeno: null, predpis_id: "sk-431-2002" },
      { paragraf: "17", odsek: null, pismeno: null, predpis_id: null },
    ]);
  });
  it("české odst. a skratka podľa krajiny", () => {
    expect(parsujCitacie("§ 6 odst. 2 písm. b) ZDPH", "CZ")).toEqual([
      { paragraf: "6", odsek: "2", pismeno: "b", predpis_id: "cz-235-2004" },
    ]);
    expect(parsujCitacie("§ 6 odst. 2 zákona o účetnictví", "CZ")[0].predpis_id).toBe(
      "cz-563-1991",
    );
  });
  it("písmeno bez odseku a slovne „odsek“", () => {
    expect(parsujCitacie("§ 2 písm. d) ZDP", "SK")[0]).toMatchObject({
      paragraf: "2",
      odsek: null,
      pismeno: "d",
    });
    expect(parsujCitacie("§ 23 odsek 1 daňového poriadku", "SK")[0]).toMatchObject({
      odsek: "1",
      predpis_id: "sk-563-2009",
    });
  });
  it("bez § nič", () => {
    expect(parsujCitacie("Ako zaúčtovať leasing?")).toEqual([]);
  });
});

describe("najdiPredpis", () => {
  it("podľa id, čísla, skratky", () => {
    expect(najdiPredpis("sk-431-2002")?.cislo).toBe("431/2002 Z. z.");
    expect(najdiPredpis("595/2003")?.skratka).toBe("ZDP");
    expect(najdiPredpis("ZDPH", "CZ")?.id).toBe("cz-235-2004");
    expect(najdiPredpis("Obchodný zákonník")?.id).toBe("sk-513-1991");
  });
});

describe("formatujCitaciu", () => {
  it("SK odsek", () => {
    expect(
      formatujCitaciu({
        predpis: predpisPodlaId("sk-222-2004")!,
        paragraf: "49",
        odsek: "2",
        znenieOd: "2025-01-01",
      }),
    ).toBe("§ 49 ods. 2 zákona č. 222/2004 Z. z. o DPH (znenie účinné od 1. 1. 2025)");
  });
  it("SK písmeno", () => {
    expect(
      formatujCitaciu({
        predpis: predpisPodlaId("sk-595-2003")!,
        paragraf: "19",
        odsek: "3",
        pismeno: "l",
        znenieOd: "2026-01-01",
      }),
    ).toBe(
      "§ 19 ods. 3 písm. l) zákona č. 595/2003 Z. z. o dani z príjmov (znenie účinné od 1. 1. 2026)",
    );
  });
  it("CZ", () => {
    expect(
      formatujCitaciu({
        predpis: predpisPodlaId("cz-235-2004")!,
        paragraf: "6",
        odsek: "2",
        znenieOd: "2025-07-01",
      }),
    ).toBe(
      "§ 6 odst. 2 zákona č. 235/2004 Sb., o dani z přidané hodnoty (znění účinné od 1. 7. 2025)",
    );
  });
});

describe("tsQueryZOtazky", () => {
  it("bez diakritiky, predpony, bez stop slov a čísel paragrafov", () => {
    expect(tsQueryZOtazky("Kedy môžem odpočítať DPH z faktúry podľa § 49?")).toBe(
      "odpocit:* | dph:* | faktu:*",
    );
  });
  it("prázdna otázka", () => {
    expect(tsQueryZOtazky("a § 5")).toBeNull();
  });
});

describe("výber znenia podľa dátumu", () => {
  const riadky = [
    { platne_od: "2023-01-01", platne_do: "2024-12-31", t: "A" },
    { platne_od: "2025-01-01", platne_do: "2025-03-31", t: "B" },
    { platne_od: "2025-04-01", platne_do: null, t: "C" },
  ];
  it("vyberie znenie, ktoré k dátumu platí, aj na hraniciach", () => {
    expect(vyberPlatny(riadky, "2024-06-15")?.t).toBe("A");
    expect(vyberPlatny(riadky, "2024-12-31")?.t).toBe("A");
    expect(vyberPlatny(riadky, "2025-01-01")?.t).toBe("B");
    expect(vyberPlatny(riadky, "2030-01-01")?.t).toBe("C");
  });
  it("pred stiahnutým obdobím nič", () => {
    expect(vyberPlatny(riadky, "2022-12-31")).toBeNull();
  });
  it("znenie predpisu k dátumu", () => {
    const znenia = [
      { od: "2025-01-01", do: "2025-03-31", url: "u1" },
      { od: "2025-04-01", do: null, url: "u2" },
    ];
    expect(znenieKDatumu(znenia, "2025-02-01")?.url).toBe("u1");
    expect(znenieKDatumu(znenia, "2026-02-01")?.url).toBe("u2");
  });
});

describe("zlucZnenia", () => {
  const j = (text: string, odsek = "1"): Jednotka => ({
    paragraf: "4",
    odsek,
    pismeno: null,
    uroven: "odsek",
    nadpis: "N",
    uvod: null,
    text,
    kotva: `paragraf-4.odsek-${odsek}`,
  });
  it("rovnaký text predĺži riadok, zmena založí nový, medzera tiež", () => {
    const r = zlucZnenia({ id: "sk-431-2002", krajina: "SK" }, [
      {
        znenie: { od: "2023-01-01", do: "2023-12-31", url: "https://x/20230101.html" },
        jednotky: [j("a"), j("x", "2")],
      },
      {
        znenie: { od: "2024-01-01", do: "2024-12-31", url: "https://x/20240101.html" },
        jednotky: [j("a")],
      },
      {
        znenie: { od: "2025-01-01", do: null, url: "https://x/20250101.html" },
        jednotky: [j("b"), j("x", "2")],
      },
    ]);
    const ods1 = r.filter((x) => x.odsek === "1");
    expect(ods1.map((x) => [x.platne_od, x.platne_do, x.text])).toEqual([
      ["2023-01-01", "2024-12-31", "a"],
      ["2025-01-01", null, "b"],
    ]);
    expect(ods1[0].znenia).toEqual(["2023-01-01", "2024-01-01"]);
    expect(ods1[0].zdroj_url).toBe("https://x/20230101.html#paragraf-4.odsek-1");
    // ods. 2 v roku 2024 chýbal → dva riadky, nie jeden cez medzeru
    expect(r.filter((x) => x.odsek === "2").map((x) => [x.platne_od, x.platne_do])).toEqual([
      ["2023-01-01", "2023-12-31"],
      ["2025-01-01", null],
    ]);
  });
});

describe("parsovanie zdrojov", () => {
  it("Slov-Lex: odsek s písmenami, písmeno s úvodom, bez odkazov na poznámky", () => {
    const html = `<div class="skupinaParagrafov Skupina" id="predpis.skupinaParagrafov-x">
      <div class="skupinaParagrafovOznacenie">Odpočítanie dane</div>
      <div class="paragraf Skupina " id="paragraf-49">
        <div class="paragrafOznacenie" id="paragraf-49.oznacenie">§ 49</div>
        <div class="paragrafNadpis NADPIS" id="paragraf-49.nadpis">Odpočítanie dane platiteľom</div>
        <div class="odsek Skupina " id="paragraf-49.odsek-2">
          <div class="odsekOznacenie" id="paragraf-49.odsek-2.oznacenie">(2)</div>
          <div class="text" id="paragraf-49.odsek-2.text"> Platiteľ môže odpočítať daň, ak je daň</div>
          <div class="pismeno Skupina " id="paragraf-49.odsek-2.pismeno-a">
            <div class="pismenoOznacenie" id="paragraf-49.odsek-2.pismeno-a.oznacenie">a)</div>
            <div class="text" id="paragraf-49.odsek-2.pismeno-a.text"> voči nemu uplatnená podľa predpisu<a href="#poznamky.poznamka-35"><sup>35</sup>)</a> &amp; iné,</div>
          </div>
        </div>
      </div></div>`;
    const out = jednotkySlovLex(html);
    expect(out.map((x) => [x.uroven, x.paragraf, x.odsek, x.pismeno])).toEqual([
      ["odsek", "49", "2", null],
      ["pismeno", "49", "2", "a"],
    ]);
    expect(out[0].text).toBe(
      "(2) Platiteľ môže odpočítať daň, ak je daň\na) voči nemu uplatnená podľa predpisu & iné,",
    );
    expect(out[0].nadpis).toBe("Odpočítanie dane platiteľom");
    expect(out[1].uvod).toBe("Platiteľ môže odpočítať daň, ak je daň");
  });
  it("Slov-Lex: písmená ako súrodenci odseku patria k nemu (§ 15 ZDP)", () => {
    const html = `<div class="paragraf Skupina " id="paragraf-15">
        <div class="paragrafOznacenie" id="paragraf-15.oznacenie">§ 15</div>
        <div class="paragrafNadpis NADPIS" id="paragraf-15.nadpis">Sadzba dane</div>
        <div class="odsek Skupina " id="paragraf-15.odsek-1">
          <div class="odsekOznacenie" id="paragraf-15.odsek-1.oznacenie"></div>
          <div class="text" id="paragraf-15.odsek-1.text">Sadzba dane je pre</div>
        </div>
        <div class="pismeno Skupina " id="paragraf-15.pismeno-b">
          <div class="pismenoOznacenie" id="paragraf-15.pismeno-b.oznacenie">b)</div>
          <div class="text" id="paragraf-15.pismeno-b.text">daňovníka, ktorý je právnickou osobou,</div>
          <div class="bod Skupina " id="paragraf-15.pismeno-b.bod-1">
            <div class="bodOznacenie" id="paragraf-15.pismeno-b.bod-1.oznacenie">1.</div>
            <div class="text" id="paragraf-15.pismeno-b.bod-1.text">10 % …</div>
          </div>
        </div>
      </div>`;
    const out = jednotkySlovLex(html);
    expect(out.map((x) => [x.uroven, x.paragraf, x.odsek, x.pismeno])).toEqual([
      ["odsek", "15", "1", null],
      ["pismeno", "15", "1", "b"],
    ]);
    expect(out[0].text).toBe(
      "Sadzba dane je pre\nb) daňovníka, ktorý je právnickou osobou,\n1. 10 % …",
    );
    expect(out[1]).toMatchObject({ uvod: "Sadzba dane je pre", kotva: "paragraf-15.pismeno-b" });
  });
  it("Slov-Lex index.portal: znenia bez vyhláseného", () => {
    const idx = `<tr class="effectivenessHistoryItem" data-iri="/SK/ZZ/2004/222/vyhlasene_znenie" data-vyhlasene="1" data-ucinnostod="" data-ucinnostdo="">
      <tr class="effectivenessHistoryItem" data-iri="/SK/ZZ/2004/222/20250101" data-vyhlasene="0" data-ucinnostod="2025-01-01" data-ucinnostdo="2025-03-31">
      <tr class="effectivenessHistoryItem" data-iri="/SK/ZZ/2004/222/20300701" data-vyhlasene="0" data-ucinnostod="2030-07-01" data-ucinnostdo="">`;
    expect(zneniaSlovLex(idx, "https://s/")).toEqual([
      { od: "2025-01-01", do: "2025-03-31", url: "https://s/20250101.html" },
      { od: "2030-07-01", do: null, url: "https://s/20300701.html" },
    ]);
  });
  it("e-Sbírka: strom fragmentov a skupinový nadpis", () => {
    const b = "x/dokument/norma/cast_1";
    const out = jednotkyEsbirka([
      {
        f: `${b}/nad`,
        rodic: b,
        citacia: null,
        poradie: "01",
        typ: "Nadpis_nad",
        html: "Plátci",
        url: null,
      },
      {
        f: `${b}/par_6`,
        rodic: b,
        citacia: "§ 6",
        poradie: "02",
        typ: "Paragraf",
        html: "<var>§ 6</var>",
        url: "/sb/2004/235/2025-07-01#par_6",
      },
      {
        f: `${b}/par_6/odst_2`,
        rodic: `${b}/par_6`,
        citacia: "§ 6 odst. 2",
        poradie: "0201",
        typ: "Odstavec_Dc",
        html: '<var>(2)</var> Osoba podle <a href="#">odstavce 1</a> je plátcem',
        url: "/sb/2004/235/2025-07-01#par_6-odst_2",
      },
      {
        f: `${b}/par_6/odst_2/pism_a`,
        rodic: `${b}/par_6/odst_2`,
        citacia: "§ 6 odst. 2 písm. a)",
        poradie: "020101",
        typ: "Pismeno_Lb",
        html: "<var>a)</var> po dni , nebo",
        url: "/sb/2004/235/2025-07-01#par_6-odst_2-pism_a",
      },
    ]);
    expect(out[0]).toMatchObject({
      uroven: "odsek",
      paragraf: "6",
      odsek: "2",
      nadpis: "Plátci",
      kotva: "par_6-odst_2",
    });
    expect(out[0].text).toBe("(2) Osoba podle odstavce 1 je plátcem\na) po dni, nebo");
    expect(out[1]).toMatchObject({
      uroven: "pismeno",
      pismeno: "a",
      uvod: "(2) Osoba podle odstavce 1 je plátcem",
    });
  });
});

/* ------------------------- knižnica nad mock zdrojom ------------------------ */

function riadok(
  c: Partial<RiadokZakona> & Pick<RiadokZakona, "id" | "paragraf" | "platne_od">,
): RiadokZakona {
  return {
    predpis_id: "sk-222-2004",
    odsek: null,
    pismeno: null,
    uroven: "odsek",
    nadpis: "Odpočítanie dane platiteľom",
    uvod: null,
    text: "",
    platne_do: null,
    kotva: "",
    zdroj_url: "",
    ...c,
  };
}

const ZNENIA = [
  {
    od: "2024-01-01",
    do: "2024-12-31",
    url: "https://static.slov-lex.sk/static/SK/ZZ/2004/222/20240101.html",
  },
  {
    od: "2025-01-01",
    do: "2025-03-31",
    url: "https://static.slov-lex.sk/static/SK/ZZ/2004/222/20250101.html",
  },
  {
    od: "2025-04-01",
    do: null,
    url: "https://static.slov-lex.sk/static/SK/ZZ/2004/222/20250401.html",
  },
];
const P49 = [
  riadok({
    id: "1",
    paragraf: "49",
    odsek: "1",
    text: "(1) Právo vzniká…",
    platne_od: "2024-01-01",
    kotva: "paragraf-49.odsek-1",
  }),
  riadok({
    id: "2",
    paragraf: "49",
    odsek: "2",
    text: "(2) staré",
    platne_od: "2024-01-01",
    platne_do: "2024-12-31",
    kotva: "paragraf-49.odsek-2",
  }),
  riadok({
    id: "3",
    paragraf: "49",
    odsek: "2",
    text: "(2) nové",
    platne_od: "2025-01-01",
    kotva: "paragraf-49.odsek-2",
  }),
  riadok({
    id: "4",
    paragraf: "49",
    odsek: "2",
    pismeno: "a",
    uroven: "pismeno",
    uvod: "(2) nové",
    text: "a) voči nemu",
    platne_od: "2025-01-01",
    kotva: "paragraf-49.odsek-2.pismeno-a",
  }),
  riadok({
    id: "5",
    paragraf: "49",
    odsek: "10",
    text: "(10) desiaty",
    platne_od: "2024-01-01",
    kotva: "paragraf-49.odsek-10",
  }),
];

function mock(fulltext: RiadokZakona[] = []): ZakonyZdroj & { volania: string[] } {
  const volania: string[] = [];
  return {
    volania,
    async znenia(ids) {
      return Object.fromEntries(ids.map((id) => [id, id === "sk-222-2004" ? ZNENIA : []]));
    },
    async paragraf(predpisId, paragraf) {
      volania.push(`${predpisId} § ${paragraf}`);
      return predpisId === "sk-222-2004" && paragraf === "49" ? P49 : [];
    },
    async fulltext(p) {
      volania.push(`fulltext ${p.dotaz} ${p.datum}`);
      return fulltext;
    },
  };
}

describe("vyberUstanovenie", () => {
  it("celý paragraf: odseky platné k dátumu v číselnom poradí", () => {
    expect(
      vyberUstanovenie(P49, { odsek: null, pismeno: null }, "2024-06-01").map((r) => r.id),
    ).toEqual(["1", "2", "5"]);
    expect(
      vyberUstanovenie(P49, { odsek: null, pismeno: null }, "2025-06-01").map((r) => r.id),
    ).toEqual(["1", "3", "5"]);
  });
  it("písmeno platí až od 2025", () => {
    expect(vyberUstanovenie(P49, { odsek: "2", pismeno: "a" }, "2024-06-01")).toEqual([]);
    expect(
      vyberUstanovenie(P49, { odsek: "2", pismeno: "a" }, "2025-06-01").map((r) => r.id),
    ).toEqual(["4"]);
  });
});

describe("citujParagraf", () => {
  it("odsek k dátumu — text aj citácia podľa znenia účinného k dátumu", async () => {
    const c = await citujParagraf(
      { predpis: "ZDPH", paragraf: "§ 49 ods. 2", k_datumu: "2025-02-10", krajina: "SK" },
      mock(),
    );
    expect(c?.text).toBe("(2) nové");
    expect(c?.citacia).toBe(
      "§ 49 ods. 2 zákona č. 222/2004 Z. z. o DPH (znenie účinné od 1. 1. 2025)",
    );
    expect(c?.url).toBe(
      "https://static.slov-lex.sk/static/SK/ZZ/2004/222/20250101.html#paragraf-49.odsek-2",
    );
  });
  it("starší dátum dá staré znenie", async () => {
    const c = await citujParagraf(
      { predpis: "sk-222-2004", paragraf: "49", odsek: "2", k_datumu: "2024-05-01" },
      mock(),
    );
    expect(c?.text).toBe("(2) staré");
    expect(c?.citacia).toContain("(znenie účinné od 1. 1. 2024)");
  });
  it("písmeno s úvodnou vetou", async () => {
    const c = await citujParagraf(
      { predpis: "222/2004", paragraf: "§ 49 ods. 2 písm. a)", k_datumu: new Date("2025-06-01") },
      mock(),
    );
    expect(c?.text).toBe("(2) nové\na) voči nemu");
    expect(c?.citacia).toBe(
      "§ 49 ods. 2 písm. a) zákona č. 222/2004 Z. z. o DPH (znenie účinné od 1. 4. 2025)",
    );
  });
  it("neexistujúce → null, neznámy predpis → chyba", async () => {
    expect(
      await citujParagraf(
        { predpis: "ZDPH", paragraf: "999", k_datumu: "2025-01-01", krajina: "SK" },
        mock(),
      ),
    ).toBeNull();
    await expect(
      citujParagraf({ predpis: "XYZ", paragraf: "1", k_datumu: "2025-01-01" }, mock()),
    ).rejects.toThrow(/Neznámy/);
  });
});

describe("hladajParagrafy", () => {
  it("presná citácia ide prvá, fulltext za ňou bez duplicít", async () => {
    const z = mock([
      riadok({
        id: "3",
        paragraf: "49",
        odsek: "2",
        text: "(2) nové",
        platne_od: "2025-01-01",
        kotva: "paragraf-49.odsek-2",
      }),
      riadok({
        id: "9",
        paragraf: "51",
        odsek: "1",
        text: "(1) Právo na odpočítanie…",
        platne_od: "2024-01-01",
        kotva: "paragraf-51.odsek-1",
      }),
    ]);
    const v = await hladajParagrafy(
      {
        otazka: "Kedy môžem odpočítať daň podľa § 49 ods. 2 ZDPH?",
        krajina: "SK",
        k_datumu: "2025-02-01",
      },
      z,
    );
    expect(v.map((x) => [x.id, x.sposob])).toEqual([
      ["3", "presne"],
      ["9", "fulltext"],
    ]);
    expect(v[1].citacia).toBe(
      "§ 51 ods. 1 zákona č. 222/2004 Z. z. o DPH (znenie účinné od 1. 1. 2025)",
    );
    expect(z.volania).toContain("sk-222-2004 § 49");
  });
  it("citácia bez predpisu hľadá vo všetkých predpisoch krajiny", async () => {
    const z = mock();
    await hladajParagrafy({ otazka: "§ 49", krajina: "SK", k_datumu: "2025-02-01" }, z);
    expect(z.volania.filter((v) => v.endsWith("§ 49"))).toHaveLength(5);
  });
  it("obmedzenie na predpis", async () => {
    const z = mock();
    await hladajParagrafy(
      { otazka: "§ 49 odpočet", krajina: "SK", k_datumu: "2025-02-01", predpis: "ZDPH" },
      z,
    );
    expect(z.volania).toEqual(["sk-222-2004 § 49", "fulltext odpoc:* 2025-02-01"]);
  });
});
