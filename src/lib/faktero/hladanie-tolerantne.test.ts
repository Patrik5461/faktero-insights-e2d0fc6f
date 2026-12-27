import { describe, expect, it } from "vitest";
import {
  dotazPripustaPreklep,
  hladajTolerantne,
  poliaFirmy,
  vzdialenostOdZaciatku,
  zhodaTolerantna,
} from "./hladanie-tolerantne";

const FIRMY = [
  { id: "pal", name: "PALIERA s.r.o.", ico: "53123456", dic: "2121234567", ic_dph: "SK2121234567" },
  { id: "byv", name: "BÝVAJLEPŠIE s.r.o.", ico: "51987654", dic: null, ic_dph: null },
  { id: "ete", name: "Eterno s.r.o.", ico: "47111222", dic: null, ic_dph: null },
  { id: "nov", name: "Novák s.r.o., Bratislava", ico: "87654321", dic: null, ic_dph: null },
  { id: "kov", name: "Kováč a syn, spol. s r.o.", ico: "11223344", dic: null, ic_dph: null },
  { id: "zil", name: "Žilinská stavebná a.s.", ico: "12345678", dic: null, ic_dph: null },
  { id: "pal2", name: "Paleta Trade a.s.", ico: "99887766", dic: null, ic_dph: null },
];
const hladaj = (q: string) => hladajTolerantne(FIRMY, q, poliaFirmy).map((f) => f.id);

describe("vzdialenosť od začiatku slova", () => {
  it("vloženie, zámena, prehodenie písmen", () => {
    expect(vzdialenostOdZaciatku("paler", "paliera", 1)).toBe(1); // chýba „i“
    expect(vzdialenostOdZaciatku("paleira", "paliera", 2)).toBe(1); // prehodené „ie“
    expect(vzdialenostOdZaciatku("palira", "paliera", 2)).toBe(1);
    expect(vzdialenostOdZaciatku("bavajlepsie", "byvajlepsie", 2)).toBe(1);
    expect(vzdialenostOdZaciatku("xyzab", "paliera", 1)).toBe(2); // nad limit
  });
});

describe("tolerantné hľadanie firiem", () => {
  it("preklepy z Patrikovho zadania", () => {
    expect(hladaj("paler")).toContain("pal");
    // „palira“/„paleira“ (6+ znakov, ≤ 2 preklepy) — PALIERA s jedným preklepom je prvá
    expect(hladaj("palira")[0]).toBe("pal");
    expect(hladaj("paleira")[0]).toBe("pal");
    expect(hladaj("paler")[0]).toBe("pal");
    expect(hladaj("bavajlepsie")).toEqual(["byv"]);
    expect(hladaj("eterno")).toEqual(["ete"]);
    expect(hladaj("Eterno s.r.o.")).toEqual(["ete"]);
  });

  it("presná a začiatočná zhoda idú pred preklepom", () => {
    // „pale“ = začiatok „Paleta“, s preklepom aj „PALIERA“
    expect(hladaj("pale")).toEqual(["pal2", "pal"]);
    expect(zhodaTolerantna("paliera", poliaFirmy(FIRMY[0]))).toEqual({ uroven: 0, vzdialenost: 0 });
    expect(zhodaTolerantna("paler", poliaFirmy(FIRMY[0]))).toEqual({ uroven: 2, vzdialenost: 1 });
  });

  it("bez diakritiky, veľkých písmen, viac slov, zlepené slová", () => {
    expect(hladaj("byvajlepsie")).toEqual(["byv"]);
    expect(hladaj("ZILINSKA")).toEqual(["zil"]);
    expect(hladaj("novak bra")).toEqual(["nov"]);
    expect(hladaj("kovac syn")).toEqual(["kov"]);
    expect(hladaj("zilinskastavebna")).toEqual(["zil"]);
  });

  it("právna forma sama nevráti všetko", () => {
    expect(hladaj("sro")).toEqual([]);
    expect(hladaj("s.r.o.")).toEqual([]);
    // „spol.“ je celé slovo len v názve Kováča
    expect(hladaj("spol")).toEqual(["kov"]);
    // „a.s.“ → „as“ hľadá normálne (časť „zilinsk-as-tavebna“), nie všetky a.s.
    expect(hladaj("a.s.")).toEqual(["zil"]);
    // celé slovo názvu však áno
    expect(
      hladajTolerantne([{ name: "SRO Group" }, { name: "Alfa s.r.o." }], "sro", (x) => ({ nazov: x.name })),
    ).toEqual([{ name: "SRO Group" }]);
    expect(dotazPripustaPreklep("sro")).toBe(false);
  });

  it("krátke dotazy bez preklepov", () => {
    // začiatok slova pred časťou („byvajlepsie“ obsahuje „p“), žiadny preklep
    expect(hladaj("p")).toEqual(["pal", "pal2", "byv"]);
    expect(hladaj("pa")).toEqual(["pal", "pal2"]);
    expect(hladaj("px")).toEqual([]);
    expect(hladaj("et")).toEqual(["ete", "pal2"]); // začiatok „Eterno“, potom časť „Paleta“
    expect(dotazPripustaPreklep("pa")).toBe(false);
  });

  it("pri 3–4 znakoch musí sedieť prvé písmeno", () => {
    // „nov“ nesmie nájsť „Kováč“ (k→n)
    expect(hladaj("nov")).toEqual(["nov"]);
    expect(hladaj("kvac")).toEqual(["kov"]); // chýba „o“, prvé písmeno sedí
  });

  it("IČO, DIČ a IČ DPH časťou, bez preklepu v číslach", () => {
    expect(hladaj("53123456")).toEqual(["pal"]);
    expect(hladaj("5312")).toEqual(["pal"]);
    expect(hladaj("53 123 456")).toEqual(["pal"]);
    expect(hladaj("sk2121")).toEqual(["pal"]);
    expect(hladaj("53123457")).toEqual([]);
    expect(hladaj("novak 8765")).toEqual(["nov"]);
  });

  it("nič podobné = prázdne, prázdny dotaz = všetko v pôvodnom poradí", () => {
    expect(hladaj("xyzqw")).toEqual([]);
    expect(hladaj("")).toEqual(FIRMY.map((f) => f.id));
    expect(hladaj("   ")).toEqual(FIRMY.map((f) => f.id));
  });

  it("bezPreklepov a ďalšie polia", () => {
    expect(hladajTolerantne(FIRMY, "paler", poliaFirmy, { bezPreklepov: true })).toEqual([]);
    const k = [{ name: "Alfa", email: "info@palier.sk" }];
    expect(
      hladajTolerantne(k, "palier", (x) => ({ nazov: x.name, dalsie: [x.email] })).length,
    ).toBe(1);
  });

  it("stovky položiek rýchlo", () => {
    const vela = Array.from({ length: 500 }, (_, i) => ({ name: `Firma číslo ${i} Stavebniny Horná Ves s.r.o.` }));
    const t0 = performance.now();
    for (let i = 0; i < 20; i++) hladajTolerantne(vela, "stavebnyni hornaves", (x) => ({ nazov: x.name }));
    expect((performance.now() - t0) / 20).toBeLessThan(50);
  });
});

describe("doplnok k ilike v databáze", () => {
  it("len to, čo ilike nenájde, najviac strop", async () => {
    const { idNavyseKIlike } = await import("./hladanie-tolerantne");
    const ilike = (f: (typeof FIRMY)[number]) => [f.name, f.ico];
    // „paler“ ilike nenájde nič, tolerantne PALIERA (a Paletu)
    expect(idNavyseKIlike(FIRMY, "paler", poliaFirmy, ilike)[0]).toBe("pal");
    // „novak“ — ilike „Novák“ nevidí (diakritika), doplní sa
    expect(idNavyseKIlike(FIRMY, "novak", poliaFirmy, ilike)).toEqual(["nov"]);
    // „Eterno“ nájde už ilike — nič navyše
    expect(idNavyseKIlike(FIRMY, "eterno", poliaFirmy, ilike)).toEqual([]);
    expect(idNavyseKIlike(FIRMY, "paler", poliaFirmy, ilike, 1)).toEqual(["pal"]);
    expect(idNavyseKIlike(FIRMY, "  ", poliaFirmy, ilike)).toEqual([]);
  });
});

describe("výplňové slová a preklepy len keď nič presné", () => {
  const F = [
    { id: "pre", name: "Prešovská pekáreň s.r.o." },
    { id: "od", name: "Odeta, a.s." },
    { id: "se", name: "Servis Bratislava" },
    { id: "as", name: "Astra spol. s r.o." },
    { id: "sup", name: "Supreme Trade" },
  ];
  const h = (q: string) => hladajTolerantne(F, q, (x) => ({ nazov: x.name })).map((x) => x.id);
  it("dotaz len z výplňových slov hľadá normálne, bez preklepu", () => {
    expect(h("pre")).toEqual(["pre", "sup"]);
    expect(h("od")).toEqual(["od"]);
    expect(h("se")).toEqual(["se"]);
    expect(h("as")).toEqual(["as"]);
    expect(h("spol")).toEqual(["as"]);
    expect(h("a.s.")).toEqual(["as"]); // „as“ = začiatok „Astra“
    expect(h("s.r.o.")).toEqual([]);
  });
  it("výplňové slovo vedľa iného sa vyhodí", () => {
    expect(h("odeta as")).toEqual(["od"]);
    expect(h("pekaren pre")).toEqual(["pre"]);
  });
  it("ilike doplnok: preklep len keď nič presné", async () => {
    const { idNavyseKIlike } = await import("./hladanie-tolerantne");
    const ilike = (f: (typeof FIRMY)[number]) => [f.name, f.ico];
    // „pale“ ilike nájde Paletu — PALIERA s preklepom sa nepridá
    expect(idNavyseKIlike(FIRMY, "pale", poliaFirmy, ilike)).toEqual([]);
  });
});

describe("dotaz bez písmen a číslic", () => {
  it("„-“, „&“, „.“ nevrátia nič, prázdny dotaz všetko", async () => {
    const { idNavyseKIlike } = await import("./hladanie-tolerantne");
    expect(hladaj("-")).toEqual([]);
    expect(hladaj("&")).toEqual([]);
    expect(hladaj(".")).toEqual([]);
    expect(hladaj("")).toHaveLength(FIRMY.length);
    expect(idNavyseKIlike(FIRMY, "&", poliaFirmy, (f) => [f.name])).toEqual([]);
  });
  it("ilikeNaslo od volajúceho zastaví preklepy", async () => {
    const { idNavyseKIlike } = await import("./hladanie-tolerantne");
    const ilike = (f: (typeof FIRMY)[number]) => [f.name];
    expect(idNavyseKIlike(FIRMY, "paler", poliaFirmy, ilike, 100, { ilikeNaslo: true })).toEqual([]);
    expect(idNavyseKIlike(FIRMY, "paler", poliaFirmy, ilike, 100, { ilikeNaslo: false })[0]).toBe("pal");
  });
});
