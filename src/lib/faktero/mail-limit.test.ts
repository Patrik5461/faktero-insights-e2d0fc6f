import { describe, expect, it } from "vitest";
import {
  MAIL_LIMIT,
  adresaOdosielatela,
  doplnilOdosielatel,
  jeAutomatickyMail,
  naplanujPrilohy,
  odosielatelOvereny,
  pridajVelkuPoStiahnuti,
  smieOdpovedat,
  stavPripomienky,
  textOdpovedeLimitu,
  zaznamLimitu,
} from "./mail-limit";

const MB = 1024 * 1024;
const p = (id: string, mb: number | null) => ({ id, meno: `${id}.pdf`, velkost: mb == null ? null : mb * MB });

describe("naplanujPrilohy", () => {
  it("v limite: všetko sa spracuje, nič prekročené", () => {
    const plan = naplanujPrilohy([p("a", 5), p("b", 10)]);
    expect(plan.spracovat).toEqual(["a", "b"]);
    expect(plan.prekroceny).toBeNull();
  });

  it("presne 30 príloh a presne 22 MB je ešte v limite", () => {
    const tridsat = Array.from({ length: 30 }, (_, i) => p(`p${i}`, null));
    expect(naplanujPrilohy(tridsat).prekroceny).toBeNull();
    expect(naplanujPrilohy([p("a", 20), p("b", 2)]).prekroceny).toBeNull();
  });

  it("31. príloha sa preskočí a počet sa oznámi", () => {
    const plan = naplanujPrilohy(Array.from({ length: 31 }, (_, i) => p(`p${i}`, 0.1)));
    expect(plan.spracovat).toHaveLength(MAIL_LIMIT.MAX_PRILOH);
    expect(plan.preskocene).toEqual([{ id: "p30", meno: "p30.pdf", velkost: 0.1 * MB, dovod: "pocet" }]);
    expect(plan.prekroceny).toEqual({ pocet: 31, velke: [], celkom: null });
  });

  it("príloha nad 20 MB sa preskočí, ostatné idú", () => {
    const plan = naplanujPrilohy([p("a", 1), p("velka", 20.5), p("b", 1)]);
    expect(plan.spracovat).toEqual(["a", "b"]);
    expect(plan.preskocene[0]).toMatchObject({ id: "velka", dovod: "velka" });
    expect(plan.prekroceny?.velke).toEqual([{ meno: "velka.pdf", velkost: 20.5 * MB }]);
    expect(plan.prekroceny?.celkom).toBe(22.5 * MB);
  });

  it("nad 22 MB spolu: preskočí, čo by súčet prekročilo, menšia za ňou sa zmestí", () => {
    const plan = naplanujPrilohy([p("a", 15), p("b", 10), p("c", 5)]);
    expect(plan.spracovat).toEqual(["a", "c"]);
    expect(plan.preskocene).toEqual([{ id: "b", meno: "b.pdf", velkost: 10 * MB, dovod: "celkom" }]);
    expect(plan.prekroceny).toEqual({ pocet: null, velke: [], celkom: 30 * MB });
  });

  it("príloha väčšia po stiahnutí sa presunie medzi nespracované", () => {
    const plan = pridajVelkuPoStiahnuti(naplanujPrilohy([p("a", null), p("b", 1)]), {
      id: "a",
      meno: "a.pdf",
      velkost: 21 * MB,
    });
    expect(plan.spracovat).toEqual(["b"]);
    expect(plan.prekroceny?.velke).toEqual([{ meno: "a.pdf", velkost: 21 * MB }]);
  });
});

const ZDRAVE = {
  "authentication-results": "amazonses.com; spf=pass smtp.mailfrom=dodavatel.sk; dkim=pass header.i=@dodavatel.sk; dmarc=pass header.from=dodavatel.sk",
};
const zaklad = {
  odosielatel: "Dodávateľ <Fakturacia@Dodavatel.sk>",
  hlavicky: ZDRAVE as Record<string, unknown>,
  authResults: ZDRAVE["authentication-results"],
  naseDomeny: ["faktero.sk", "doklady.faktero.sk"],
  uzOdpovedane: false,
  odpovediOdosielateloviZaHodinu: 0,
  odpovediFirmyZaHodinu: 0,
};

describe("smieOdpovedat", () => {
  it("bežný overený odosielateľ — áno, na holú adresu", () => {
    expect(smieOdpovedat(zaklad)).toEqual({ ok: true, adresa: "fakturacia@dodavatel.sk" });
  });

  it("vlastné adresy Faktera a príjmu nie", () => {
    expect(smieOdpovedat({ ...zaklad, odosielatel: "noreply@faktero.sk" })).toMatchObject({ dovod: "vlastna_adresa" });
    expect(smieOdpovedat({ ...zaklad, odosielatel: "firma-abc123@doklady.faktero.sk" })).toMatchObject({
      dovod: "vlastna_adresa",
    });
  });

  it("no-reply a mailer-daemon nie", () => {
    for (const a of ["no-reply@dodavatel.sk", "noreply@x.sk", "donotreply@x.sk", "MAILER-DAEMON@x.sk", "bounce+123@x.sk"])
      expect(smieOdpovedat({ ...zaklad, odosielatel: a })).toMatchObject({ dovod: "systemova_adresa" });
  });

  it("bez hlavičiek sa mlčí", () => {
    expect(smieOdpovedat({ ...zaklad, hlavicky: null })).toMatchObject({ dovod: "bez_hlaviciek" });
  });

  it("automatická odpoveď (Auto-Submitted, Precedence, X-Autoreply, zoznamy) nie", () => {
    for (const h of [
      { "Auto-Submitted": "auto-replied" },
      { "auto-submitted": "auto-generated" },
      { Precedence: "bulk" },
      { precedence: "auto_reply" },
      { "X-Autoreply": "yes" },
      { "X-Autorespond": "1" },
      { "List-Id": "<novinky.x.sk>" },
      { "X-Auto-Response-Suppress": "All" },
      { "Return-Path": "<>" },
    ])
      expect(smieOdpovedat({ ...zaklad, hlavicky: { ...ZDRAVE, ...h } })).toMatchObject({ dovod: "automaticky" });
  });

  it("Auto-Submitted: no je bežný mail", () => {
    expect(jeAutomatickyMail({ "Auto-Submitted": "no" })).toBe(false);
    expect(jeAutomatickyMail({ precedence: ["normal"] })).toBe(false);
  });

  it("neoverený (podvrhnutý) odosielateľ nie", () => {
    expect(smieOdpovedat({ ...zaklad, authResults: "amazonses.com; spf=fail; dkim=none; dmarc=fail" })).toMatchObject({
      dovod: "neovereny",
    });
    expect(smieOdpovedat({ ...zaklad, authResults: "" })).toMatchObject({ dovod: "neovereny" });
  });

  it("najviac 1 odpoveď na mail a hodinové stropy", () => {
    expect(smieOdpovedat({ ...zaklad, uzOdpovedane: true })).toMatchObject({ dovod: "uz_odpovedane" });
    expect(
      smieOdpovedat({ ...zaklad, odpovediOdosielateloviZaHodinu: MAIL_LIMIT.ODPOVEDI_ODOSIELATELOVI_ZA_HODINU }),
    ).toMatchObject({ dovod: "limit_odosielatel" });
    expect(
      smieOdpovedat({ ...zaklad, odpovediOdosielateloviZaHodinu: MAIL_LIMIT.ODPOVEDI_ODOSIELATELOVI_ZA_HODINU - 1 }),
    ).toMatchObject({ ok: true });
    expect(smieOdpovedat({ ...zaklad, odpovediFirmyZaHodinu: MAIL_LIMIT.ODPOVEDI_FIRMY_ZA_HODINU })).toMatchObject({
      dovod: "limit_firma",
    });
  });

  it("neplatná adresa nie", () => {
    expect(smieOdpovedat({ ...zaklad, odosielatel: "Niekto" })).toMatchObject({ dovod: "bez_adresy" });
    expect(smieOdpovedat({ ...zaklad, odosielatel: null })).toMatchObject({ dovod: "bez_adresy" });
  });
});

describe("odosielatelOvereny", () => {
  it("DKIM alebo SPF pass pre doménu From (aj nadradenú) stačí", () => {
    expect(odosielatelOvereny("x; dkim=pass header.d=dodavatel.sk; dmarc=none", "a@mail.dodavatel.sk")).toBe(true);
    expect(odosielatelOvereny("x; spf=pass smtp.mailfrom=bounce@dodavatel.sk", "a@dodavatel.sk")).toBe(true);
  });
  it("pass pre cudziu doménu nestačí", () => {
    expect(odosielatelOvereny("x; dkim=pass header.d=utocnik.sk; spf=pass smtp.mailfrom=utocnik.sk", "a@banka.sk")).toBe(
      false,
    );
    expect(odosielatelOvereny("x; dkim=pass header.d=nebanka.sk", "a@banka.sk")).toBe(false);
  });
});

describe("pripomienka", () => {
  const odpoved = "2026-12-30T10:00:00Z";
  const h = (n: number) => Date.parse(odpoved) + n * 3_600_000;

  it("pred 20 h čaká, po 20 h ide, po 72 h už nie, raz", () => {
    const z = { odpovedAt: odpoved, pripomienkaAt: null, doplnene: false };
    expect(stavPripomienky({ ...z, teraz: h(19.9) })).toBe("pockat");
    expect(stavPripomienky({ ...z, teraz: h(20) })).toBe("poslat");
    expect(stavPripomienky({ ...z, teraz: h(73) })).toBe("neskoro");
    expect(stavPripomienky({ ...z, pripomienkaAt: odpoved, teraz: h(21) })).toBe("hotovo");
    expect(stavPripomienky({ ...z, odpovedAt: null, teraz: h(21) })).toBe("hotovo");
  });

  it("keď doplnil, pripomienka netreba", () => {
    expect(stavPripomienky({ odpovedAt: odpoved, pripomienkaAt: null, doplnene: true, teraz: h(21) })).toBe(
      "nepotrebna",
    );
  });

  it("doplnenie = neskorší mail s prílohami od toho istého odosielateľa", () => {
    const povodny = { odosielatel: "Dodávateľ <fa@dodavatel.sk>", prijate: "2026-12-30T09:59:00Z" };
    const neskor = "2026-12-30T15:00:00Z";
    expect(doplnilOdosielatel(povodny, [{ from_email: "FA@dodavatel.sk", received_at: neskor, attachment_count: 3 }])).toBe(true);
    // bez príloh, od iného, alebo skôr — nie
    expect(doplnilOdosielatel(povodny, [{ from_email: "fa@dodavatel.sk", received_at: neskor, attachment_count: 0 }])).toBe(false);
    expect(doplnilOdosielatel(povodny, [{ from_email: "ine@dodavatel.sk", received_at: neskor, attachment_count: 3 }])).toBe(false);
    expect(
      doplnilOdosielatel(povodny, [{ from_email: "fa@dodavatel.sk", received_at: "2026-12-30T09:00:00Z", attachment_count: 3 }]),
    ).toBe(false);
  });
});

describe("textOdpovedeLimitu", () => {
  const plan = naplanujPrilohy([
    ...Array.from({ length: 31 }, (_, i) => p(`f${i}`, 0.1)),
    p("velka", 25),
  ]);
  const zaznam = zaznamLimitu(plan, "Dodávateľ <fa@dodavatel.sk>", (id) => `${id}.pdf`)!;

  it("záznam drží holú adresu, spracované a nespracované", () => {
    expect(zaznam.odosielatel).toBe("fa@dodavatel.sk");
    expect(zaznam.spracovane).toHaveLength(30);
    expect(zaznam.nespracovane.map((x) => x.dovod).sort()).toEqual(["pocet", "velka"]);
    expect(zaznamLimitu(naplanujPrilohy([p("a", 1)]), "x@y.sk", (id) => id)).toBeNull();
  });

  it("slovensky: firma, pôvodný predmet, čo prekročil, výzva na zvyšok", () => {
    const t = textOdpovedeLimitu({
      jazyk: "sk",
      firma: "PALIERA s.r.o.",
      predmetMailu: "Faktúry 12/2026",
      adresaPrijmu: "paliera-abc123@doklady.faktero.sk",
      zaznam,
      pripomienka: false,
    });
    expect(t.predmet).toBe("Prílohy nad limit – PALIERA s.r.o.");
    expect(t.text).toContain("pre PALIERA s.r.o.");
    expect(t.text).toContain("„Faktúry 12/2026“");
    expect(t.text).toContain("mal 32 príloh, najviac sa spracuje 30");
    expect(t.text).toContain("príloha velka.pdf má 25,0 MB");
    expect(t.text).toContain("Spracovali sme (30):");
    expect(t.text).toContain("Nespracovali sme (2):");
    expect(t.text).toContain("f30.pdf (nad 30 príloh)");
    expect(t.text).toContain("paliera-abc123@doklady.faktero.sk — najviac 30 príloh a 22 MB");
  });

  it("pripomienka a ďalšie jazyky", () => {
    const sk = textOdpovedeLimitu({ jazyk: "sk", firma: "F", predmetMailu: null, adresaPrijmu: "a@b.sk", zaznam, pripomienka: true });
    expect(sk.predmet).toBe("Pripomienka: pošlite zvyšné prílohy – F");
    expect(sk.text).toContain("pripomíname");
    const cs = textOdpovedeLimitu({ jazyk: "cs", firma: "F", predmetMailu: "X", adresaPrijmu: "a@b.sk", zaznam, pripomienka: false });
    expect(cs.predmet).toBe("Přílohy nad limit – F");
    const de = textOdpovedeLimitu({ jazyk: "de", firma: "F", predmetMailu: "X", adresaPrijmu: "a@b.sk", zaznam, pripomienka: false });
    expect(de.text).toContain("Anhänge");
  });

  it("cudzí predmet nejde do predmetu odpovede a riadky sa nedajú vložiť", () => {
    const t = textOdpovedeLimitu({
      jazyk: "sk",
      firma: "F",
      predmetMailu: "Ahoj\r\nBcc: obet@x.sk",
      adresaPrijmu: "a@b.sk",
      zaznam,
      pripomienka: false,
    });
    expect(t.predmet).not.toContain("Ahoj");
    expect(t.text).toContain("„Ahoj Bcc: obet@x.sk“");
  });
});

describe("adresaOdosielatela", () => {
  it("vytiahne holú adresu", () => {
    expect(adresaOdosielatela('"Meno, s.r.o." <A@B.sk>')).toBe("a@b.sk");
    expect(adresaOdosielatela("a@b.sk")).toBe("a@b.sk");
    expect(adresaOdosielatela("bez adresy")).toBeNull();
  });
});
