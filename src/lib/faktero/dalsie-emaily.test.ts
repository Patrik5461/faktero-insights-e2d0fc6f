import { describe, expect, it } from "vitest";
import {
  DalsieEmailyApi,
  MAX_ADRESATOV,
  adresatiOdberatela,
  chybyDalsichEmailov,
  dalsieEmailyNaZapis,
  emailyNaDoklade,
  emailyZImportu,
  jePlatnyEmail,
  normalizujDalsieEmaily,
  overAdresatov,
  rozdelEmaily,
  zostavAdresatov,
} from "./dalsie-emaily";
import { zTabulky, navrhniMapovanie, naplanuj } from "./import-odberatelov";

describe("validácia e-mailov", () => {
  it("platné a neplatné adresy (rovnako ako CHECK v databáze)", () => {
    for (const e of ["a@x.sk", "a.b+c@sub.x.sk", "ÚČTO@firma.sk", " uctaren@firma.sk "])
      expect(jePlatnyEmail(e), e).toBe(true);
    for (const e of ["", "a@x", "a b@x.sk", "a@x.s", "a@@x.sk", "a@x.sk,b@x.sk", "<a@x.sk>", null])
      expect(jePlatnyEmail(e), String(e)).toBe(false);
  });

  it("chyby riadkov formulára: neplatná, duplicitná, hlavná, prázdna je v poriadku", () => {
    const ch = chybyDalsichEmailov(
      [
        { email: "uctaren@firma.sk", na_fakture: true },
        { email: "zle", na_fakture: false },
        { email: "UCTAREN@firma.sk", na_fakture: false },
        { email: "info@firma.sk", na_fakture: false },
        { email: "", na_fakture: false },
        { email: "x@firma.sk", poznamka: "x".repeat(101), na_fakture: false },
      ],
      "Info@firma.sk",
    );
    expect(ch).toEqual([null, "neplatny", "duplicitny", "hlavny", null, "poznamka"]);
  });

  it("na zápis: prázdne riadky a hlavný vypadnú, poznámka orezaná, na_fakture boolean", () => {
    expect(
      dalsieEmailyNaZapis(
        [
          { email: " uctaren@firma.sk ", poznamka: " účtovníctvo ", na_fakture: true },
          { email: "", poznamka: "nič", na_fakture: true },
          { email: "info@firma.sk", na_fakture: true },
        ],
        "info@firma.sk",
      ),
    ).toEqual([{ email: "uctaren@firma.sk", poznamka: "účtovníctvo", na_fakture: true }]);
  });

  it("z databázy: neplatné prvky a nie-pole sa zahodia", () => {
    expect(normalizujDalsieEmaily(null)).toEqual([]);
    expect(normalizujDalsieEmaily({})).toEqual([]);
    expect(normalizujDalsieEmaily('[{"email":"a@x.sk","na_fakture":"ano"}]')).toEqual([
      { email: "a@x.sk", poznamka: null, na_fakture: false },
    ]);
    expect(normalizujDalsieEmaily([{ email: "zle" }, 5, null, "b@x.sk"])).toEqual([
      { email: "b@x.sk", poznamka: null, na_fakture: false },
    ]);
  });

  it("API: neplatná adresa neprejde, viac ako 20 neprejde", () => {
    expect(DalsieEmailyApi.safeParse([{ email: "a@x.sk", na_fakture: true }]).success).toBe(true);
    expect(DalsieEmailyApi.safeParse([{ email: "zle" }]).success).toBe(false);
    const vela = Array.from({ length: 21 }, (_, i) => ({ email: `a${i}@x.sk` }));
    expect(DalsieEmailyApi.safeParse(vela).success).toBe(false);
  });
});

describe("predvyplnenie adresátov", () => {
  const dalsie = [
    { email: "uctaren@firma.sk", poznamka: "účtovníctvo", na_fakture: true },
    { email: "sklad@firma.sk", poznamka: null, na_fakture: false },
  ];

  it("okno odoslania: hlavný a všetky ďalšie (aj bez „Uviesť na faktúre“)", () => {
    expect(adresatiOdberatela("info@firma.sk", dalsie)).toEqual([
      "info@firma.sk",
      "uctaren@firma.sk",
      "sklad@firma.sk",
    ]);
  });

  it("bez hlavného e-mailu ostanú ďalšie; duplicita s hlavným sa neopakuje", () => {
    expect(adresatiOdberatela(null, dalsie)).toEqual(["uctaren@firma.sk", "sklad@firma.sk"]);
    expect(adresatiOdberatela("UCTAREN@firma.sk", dalsie)).toEqual([
      "UCTAREN@firma.sk",
      "sklad@firma.sk",
    ]);
  });

  it("server: zadaní adresáti z okna majú prednosť, bez nich e-mail z faktúry", () => {
    expect(zostavAdresatov({ zadane: ["a@x.sk", "b@x.sk"], hlavny: "info@firma.sk" })).toEqual([
      "a@x.sk",
      "b@x.sk",
    ]);
    expect(zostavAdresatov({ zadane: [undefined, ""], hlavny: "info@firma.sk" })).toEqual([
      "info@firma.sk",
    ]);
    // Hromadné odoslanie / appka / API bez adresáta: hlavný + ďalšie z adresára.
    expect(
      zostavAdresatov({ zadane: ["info@firma.sk"], dalsie, sDalsimi: true }),
    ).toEqual(["info@firma.sk", "uctaren@firma.sk", "sklad@firma.sk"]);
    // Staršia appka posiela jednu adresu ako text — funguje ďalej, aj text s čiarkami.
    expect(zostavAdresatov({ zadane: ["a@x.sk, b@x.sk; a@x.sk"] })).toEqual(["a@x.sk", "b@x.sk"]);
  });

  it("server: nikto alebo neplatná adresa → chyba", () => {
    expect(() => zostavAdresatov({ zadane: [], hlavny: null })).toThrow(/adresu príjemcu/);
    expect(() => overAdresatov(["a@x.sk", "zle"])).toThrow(/Neplatná e-mailová adresa: zle/);
    const vela = Array.from({ length: MAX_ADRESATOV + 1 }, (_, i) => `a${i}@x.sk`);
    expect(() => overAdresatov(vela)).toThrow(/Najviac 20/);
  });

  it("rozdelenie textu: čiarka, bodkočiarka, nový riadok, medzera medzi adresami", () => {
    expect(rozdelEmaily("a@x.sk; b@x.sk,c@x.sk\nd@x.sk e@x.sk")).toEqual([
      "a@x.sk",
      "b@x.sk",
      "c@x.sk",
      "d@x.sk",
      "e@x.sk",
    ]);
    expect(rozdelEmaily("<a@x.sk>")).toEqual(["a@x.sk"]);
  });
});

describe("e-maily na doklade", () => {
  it("hlavný ako doteraz, za ním kópia „Uviesť na faktúre“; stará faktúra bez kópie sa nemení", () => {
    expect(emailyNaDoklade({ customer_email: "info@firma.sk" })).toEqual(["info@firma.sk"]);
    expect(
      emailyNaDoklade({
        customer_email: "info@firma.sk",
        customer_emaily_na_doklade: ["uctaren@firma.sk", "INFO@firma.sk"],
      }),
    ).toEqual(["info@firma.sk", "uctaren@firma.sk"]);
    expect(emailyNaDoklade({ customer_email: null, customer_emaily_na_doklade: [] })).toEqual([]);
  });
});

describe("import kontaktov", () => {
  it("„a@x.sk; b@x.sk“ → prvá hlavná, ďalšie do dalsie_emaily", () => {
    expect(emailyZImportu("a@x.sk; b@x.sk")).toEqual({
      email: "a@x.sk",
      dalsie_emaily: [{ email: "b@x.sk", poznamka: null, na_fakture: false }],
    });
    expect(emailyZImportu("a@x.sk, b@x.sk, a@x.sk")).toEqual({
      email: "a@x.sk",
      dalsie_emaily: [{ email: "b@x.sk", poznamka: null, na_fakture: false }],
    });
    expect(emailyZImportu("a@x.sk")).toEqual({ email: "a@x.sk", dalsie_emaily: [] });
    expect(emailyZImportu("")).toEqual({ email: null, dalsie_emaily: [] });
  });

  it("tabuľka (CSV/Excel): stĺpec E-mail s dvomi adresami", () => {
    const hlavicka = ["Názov", "IČO", "E-mail"];
    const [o] = zTabulky(
      [["Firma s.r.o.", "12345678", "fakturacia@firma.sk; uctaren@firma.sk"]],
      navrhniMapovanie(hlavicka),
    );
    expect(o.email).toBe("fakturacia@firma.sk");
    expect(o.dalsie_emaily).toEqual([
      { email: "uctaren@firma.sk", poznamka: null, na_fakture: false },
    ]);
  });

  it("existujúcemu bez ďalších e-mailov sa doplnia, plné sa neprepíšu", () => {
    const [o] = zTabulky(
      [["Firma s.r.o.", "12345678", "fakturacia@firma.sk; uctaren@firma.sk"]],
      navrhniMapovanie(["Názov", "IČO", "E-mail"]),
    );
    const prazdny = naplanuj(
      [o],
      [{ id: "c1", name: "Firma s.r.o.", ico: "12345678", email: "fakturacia@firma.sk", dalsie_emaily: [] }],
      true,
    );
    expect(prazdny.doplnit[0]?.zmena.dalsie_emaily).toEqual([
      { email: "uctaren@firma.sk", poznamka: null, na_fakture: false },
    ]);
    const plny = naplanuj(
      [o],
      [
        {
          id: "c1",
          name: "Firma s.r.o.",
          ico: "12345678",
          email: "fakturacia@firma.sk",
          dalsie_emaily: [{ email: "ina@firma.sk", na_fakture: true }],
        },
      ],
      true,
    );
    expect(plny.doplnit).toEqual([]);
  });
});
