import { describe, expect, it } from "vitest";
import {
  dniPlatnostiOverenia,
  jeNeplatnePeppolId,
  normalizujPeppolId,
  odznakOdberatela,
  organizaciaZCertifikatu,
  peppolIdNaOverenie,
  stavZVysledku,
  stavZoSmp,
  trebaOverit,
  zostavDavky,
} from "./efaktura-odberatela";

/** Skutočný tvar odpovede ePoštáka `POST /peppol/participants/batch` (overené 27. 12. 2026). */
const NAJDENY = {
  index: 0,
  participant: { scheme: "0245", identifier: "2121733614", id: "0245:2121733614" },
  found: true,
  accepts: true,
  routingStatus: "ready",
  certificate: {
    present: true,
    subject: "C=SK\nO=Kaja Solutions s.r.o.\nOU=PEPPOL PRODUCTION AP\nCN=PSK001061",
  },
  temporaryFailure: false,
  lookupFailed: false,
};
const NENAJDENY = {
  index: 1,
  participant: { scheme: "0245", identifier: "1234567890", id: "0245:1234567890" },
  found: false,
  accepts: false,
  routingStatus: "participant_not_found",
  certificate: null,
  temporaryFailure: false,
  lookupFailed: false,
};

describe("stavZVysledku — mapovanie odpovede ePoštáka", () => {
  it("found + accepts → áno a poskytovateľ z O= certifikátu (po riadkoch)", () => {
    expect(stavZVysledku(NAJDENY)).toEqual({ stav: "ano", poskytovatel: "Kaja Solutions s.r.o." });
  });
  it("found:false → nie", () => {
    expect(stavZVysledku(NENAJDENY)).toEqual({ stav: "nie", poskytovatel: null });
  });
  it("výpadok nikdy nie je „nie“", () => {
    expect(stavZVysledku({ ...NENAJDENY, temporaryFailure: true }).stav).toBe("neznamy");
    expect(stavZVysledku({ ...NENAJDENY, lookupFailed: true }).stav).toBe("neznamy");
    expect(stavZVysledku({ ...NENAJDENY, routingStatus: "lookup_failed" }).stav).toBe("neznamy");
    expect(stavZVysledku(null).stav).toBe("neznamy");
    expect(stavZVysledku({}).stav).toBe("neznamy");
  });
  it("chyba položky → neznámy (chyba je len pre neplatné ručné ID)", () => {
    expect(stavZVysledku({ error: "invalid identifier" }).stav).toBe("neznamy");
  });
  it("zaregistrovaný, ale faktúru neprijíma → nie (poskytovateľ ostane)", () => {
    expect(stavZVysledku({ ...NAJDENY, accepts: false, routingStatus: "document_type_not_supported" })).toEqual({
      stav: "nie",
      poskytovatel: "Kaja Solutions s.r.o.",
    });
  });
  it("bez `accepts` rozhodne zoznam dokladov", () => {
    const bez = { ...NAJDENY, accepts: undefined };
    expect(
      stavZVysledku({
        ...bez,
        supportedDocumentTypes: [
          "urn:oasis:names:specification:ubl:schema:xsd:Invoice-2::Invoice##urn:cen.eu:en16931:2017#compliant#urn:fdc:peppol.eu:2017:poacc:billing:3.0::2.1",
        ],
      }).stav,
    ).toBe("ano");
    expect(stavZVysledku({ ...bez, supportedDocumentTypes: [] }).stav).toBe("nie");
    expect(stavZVysledku(bez).stav).toBe("neznamy");
  });
});

describe("organizaciaZCertifikatu", () => {
  it("čiarky aj riadky", () => {
    expect(organizaciaZCertifikatu("CN=X, O=Doklado s.r.o., C=SK")).toBe("Doklado s.r.o.");
    expect(organizaciaZCertifikatu('CN=X,O="Firma, a.s.",C=SK')).toBe("Firma, a.s.");
    expect(organizaciaZCertifikatu("C=SK\nO=Kaja Solutions s.r.o.\nOU=AP")).toBe("Kaja Solutions s.r.o.");
    expect(organizaciaZCertifikatu("C=SK\nOU=AP")).toBeNull();
    expect(organizaciaZCertifikatu(null)).toBeNull();
  });
});

describe("Peppol ID odberateľa", () => {
  it("SK z DIČ alebo IČ DPH, ručné ID má prednosť", () => {
    expect(peppolIdNaOverenie({ id: "a", dic: "2121733614" })).toBe("0245:2121733614");
    expect(peppolIdNaOverenie({ id: "a", ic_dph: "SK2121733614" })).toBe("0245:2121733614");
    expect(peppolIdNaOverenie({ id: "a", dic: "2121733614", peppol_id: "9950:XY1" })).toBe("9950:XY1");
    expect(peppolIdNaOverenie({ id: "a", peppol_id: "2020123456" })).toBe("0245:2020123456");
  });
  it("CZ/DE len s IČ DPH svojej krajiny, iné krajiny a fyzické osoby nie", () => {
    expect(peppolIdNaOverenie({ id: "a", country: "CZ", ic_dph: "CZ12345678" })).toBe("9929:CZ12345678");
    expect(peppolIdNaOverenie({ id: "a", country: "DE", ic_dph: "DE123456789" })).toBe("9930:DE123456789");
    expect(peppolIdNaOverenie({ id: "a", country: "CZ", dic: "12345678" })).toBeNull();
    expect(peppolIdNaOverenie({ id: "a", country: "CZ", ic_dph: "DE123456789" })).toBeNull();
    expect(peppolIdNaOverenie({ id: "a", country: "AT", ic_dph: "ATU12345678" })).toBeNull();
    expect(peppolIdNaOverenie({ id: "a", typ: "fyzicka", dic: "2121733614" })).toBeNull();
    expect(peppolIdNaOverenie({ id: "a" })).toBeNull();
  });
  it("neplatné ručné ID", () => {
    expect(normalizujPeppolId("0245:2020 123456")).toBe("0245:2020123456");
    expect(normalizujPeppolId("abc:123")).toBeNull();
    expect(jeNeplatnePeppolId({ id: "a", peppol_id: "abc:123" })).toBe(true);
    expect(jeNeplatnePeppolId({ id: "a", peppol_id: "" })).toBe(false);
  });
});

describe("zostavDavky", () => {
  it("rovnaké DIČ v rôznych firmách sa overí raz, dávky po 50", () => {
    const odberatelia = [
      { id: "1", dic: "2121733614" },
      { id: "2", ic_dph: "SK2121733614" },
      ...Array.from({ length: 120 }, (_, i) => ({ id: `x${i}`, dic: String(2020000000 + i) })),
      { id: "bez" },
      { id: "zle", peppol_id: "nie:platne!" },
    ];
    const { davky, bezId, neplatne } = zostavDavky(odberatelia);
    expect(davky.map((d) => d.length)).toEqual([50, 50, 21]);
    expect(davky[0][0]).toEqual({
      id: "0245:2121733614",
      scheme: "0245",
      identifier: "2121733614",
      odberatelia: ["1", "2"],
    });
    expect(bezId.map((o) => o.id)).toEqual(["bez"]);
    expect(neplatne.map((o) => o.id)).toEqual(["zle"]);
  });
  it("dávka nikdy nie je väčšia než 50", () => {
    const { davky } = zostavDavky(
      Array.from({ length: 60 }, (_, i) => ({ id: String(i), dic: String(2020000000 + i) })),
      500,
    );
    expect(davky.map((d) => d.length)).toEqual([50, 10]);
  });
});

describe("záloha SMP", () => {
  const SERVICE_GROUP = `<smp:ServiceGroup><smp:ServiceMetadataReference href="https://sml.peppol-smp.sk/iso6523-actorid-upis%3A%3A0245%3A2121733614/services/busdox-docid-qns%3A%3Aurn%3Aoasis%3Anames%3Aspecification%3Aubl%3Aschema%3Axsd%3AInvoice-2%3A%3AInvoice%23%23urn%3Acen.eu%3Aen16931%3A2017%23compliant%23urn%3Afdc%3Apeppol.eu%3A2017%3Apoacc%3Abilling%3A3.0%3A%3A2.1" /></smp:ServiceGroup>`;
  it("len 200 s Invoice BIS 3 → áno; 404 (môže byť v inom SMP) aj ostatné → neznámy", () => {
    expect(stavZoSmp(200, SERVICE_GROUP).stav).toBe("ano");
    expect(stavZoSmp(200, "<smp:ServiceGroup></smp:ServiceGroup>").stav).toBe("neznamy");
    expect(stavZoSmp(404, null).stav).toBe("neznamy");
    expect(stavZoSmp(500, null).stav).toBe("neznamy");
    expect(stavZoSmp(200, "<html>chyba</html>").stav).toBe("neznamy");
  });
});

describe("kedy overiť znova", () => {
  it("do 31. 1. 2027 po 7 dňoch, potom po 30", () => {
    expect(dniPlatnostiOverenia(new Date("2027-01-31T12:00:00Z"))).toBe(7);
    expect(dniPlatnostiOverenia(new Date("2027-02-01T00:00:00Z"))).toBe(30);
    const teraz = new Date("2026-12-27T03:00:00Z");
    expect(trebaOverit(null, teraz)).toBe(true);
    expect(trebaOverit("2026-12-25T03:00:00Z", teraz)).toBe(false);
    expect(trebaOverit("2026-12-19T03:00:00Z", teraz)).toBe(true);
    const neskor = new Date("2027-03-01T03:00:00Z");
    expect(trebaOverit("2027-02-15T03:00:00Z", neskor)).toBe(false);
    expect(trebaOverit("2027-01-15T03:00:00Z", neskor)).toBe(true);
  });
});

describe("odznakOdberatela", () => {
  const sk = { id: "a", dic: "2121733614", country: "SK" };
  it("pred migráciou (stĺpec chýba) nič", () => {
    expect(odznakOdberatela(sk)).toBeNull();
  });
  it("SK: áno / nie / neoverené", () => {
    expect(odznakOdberatela({ ...sk, efaktura_stav: "ano" })).toBe("ano");
    expect(odznakOdberatela({ ...sk, efaktura_stav: "nie" })).toBe("nie");
    expect(odznakOdberatela({ ...sk, efaktura_stav: "neznamy" })).toBe("neoverene");
    expect(odznakOdberatela({ ...sk, efaktura_stav: null })).toBe("neoverene");
  });
  it("CZ/DE len áno", () => {
    const cz = { id: "b", country: "CZ", ic_dph: "CZ12345678" };
    expect(odznakOdberatela({ ...cz, efaktura_stav: "ano" })).toBe("ano");
    expect(odznakOdberatela({ ...cz, efaktura_stav: "nie" })).toBeNull();
    expect(odznakOdberatela({ ...cz, efaktura_stav: null })).toBeNull();
  });
  it("fyzická osoba a odberateľ bez DIČ nič", () => {
    expect(odznakOdberatela({ ...sk, typ: "fyzicka", efaktura_stav: "ano" })).toBeNull();
    expect(odznakOdberatela({ id: "c", efaktura_stav: null })).toBeNull();
  });
});
