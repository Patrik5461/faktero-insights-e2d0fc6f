import { describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: {} }));

const { zostavUpozornenia, textUpozorneniaSuhlasu, naOdoslanie } =
  await import("./bank-suhlas-pripomienky.server");

const teraz = new Date("2026-10-31T10:00:00Z");
const F = "f0000000-0000-4000-8000-000000000001";

const pripojenie = (o: Partial<any> = {}) => ({
  id: "c0000000-0000-4000-8000-000000000001",
  company_id: F,
  provider: "tatrabanka",
  status: "connected",
  token_expires_at: "2026-11-10T12:00:00Z",
  ...o,
});
const ucet = (o: Partial<any> = {}) => ({
  id: "a0000000-0000-4000-8000-000000000001",
  company_id: F,
  iban: "SK2909000000005220542779",
  account_name: null,
  pohyby_ok_at: "2026-10-01T07:26:07Z",
  pohyby_chyba: "Súhlas banky na čítanie pohybov vypršal — obnovte ho (Obnoviť súhlas).",
  unavailable_since: null,
  ...o,
});

describe("upozornenia na súhlas banky", () => {
  it("súhlas, ktorý vyprší do 14 dní, dostane jedno upozornenie s dňom konca", () => {
    const u = zostavUpozornenia([pripojenie()], [], teraz);
    expect(u).toHaveLength(1);
    expect(u[0]).toMatchObject({ druh: "suhlas_14", termin: "2026-11-10", company_id: F });
    expect(u[0].popis).toContain("10. 11. 2026");
  });

  it("platný súhlas, odpojené pripojenie a iné banky nič nehlásia", () => {
    expect(
      zostavUpozornenia(
        [
          pripojenie({ token_expires_at: "2027-02-03T19:35:07Z" }),
          pripojenie({ status: "disconnected" }),
          pripojenie({ provider: "revolut", token_expires_at: "2026-10-31T10:30:00Z" }),
        ],
        [],
        teraz,
      ),
    ).toEqual([]);
  });

  it("účet, z ktorého sa pre vypršaný súhlas nesťahujú pohyby, sa ohlási", () => {
    const u = zostavUpozornenia([], [ucet()], teraz);
    expect(u).toEqual([
      expect.objectContaining({ druh: "pohyby", termin: "2026-10-01", ref_id: ucet().id }),
    ]);
    expect(u[0].popis).toContain("od 1. 10. 2026");
  });

  it("trvalé NO_ACCOUNT pri účte zo súhlasu a prázdny zoznam účtov sa ohlásia (bager expres 12/2026)", async () => {
    const { DOVOD_NO_ACCOUNT_V_SUHLASE, DOVOD_ZIADNY_UCET } = await import("./bank-sync.server");
    const u = zostavUpozornenia([], [ucet({ pohyby_chyba: DOVOD_NO_ACCOUNT_V_SUHLASE })], teraz);
    expect(u).toEqual([expect.objectContaining({ druh: "pohyby", termin: "2026-10-01" })]);
    expect(u[0].popis).toContain("nevydáva pohyby");
    expect(zostavUpozornenia([], [ucet({ pohyby_chyba: DOVOD_ZIADNY_UCET })], teraz)).toHaveLength(1);
    // čerstvé NO_ACCOUNT (do 48 h) ešte nie
    expect(
      zostavUpozornenia(
        [],
        [ucet({ pohyby_chyba: DOVOD_NO_ACCOUNT_V_SUHLASE, pohyby_ok_at: "2026-10-30T09:20:00Z" })],
        teraz,
      ),
    ).toEqual([]);
  });

  it("výpadok banky (5xx), čerstvá chyba a nedostupný účet e-mail nespustia", () => {
    expect(
      zostavUpozornenia(
        [],
        [
          ucet({ pohyby_chyba: "Banka je dočasne nedostupná — pohyby sa skúsia stiahnuť znova." }),
          ucet({ pohyby_ok_at: "2026-10-30T09:20:00Z" }),
          ucet({ unavailable_since: "2026-10-30T09:20:00Z" }),
        ],
        teraz,
      ),
    ).toEqual([]);
  });

  it("e-mail má tlačidlo Obnoviť súhlas a meno firmy je escapované", () => {
    const { html, text } = textUpozorneniaSuhlasu(
      "<b>Firma</b>",
      zostavUpozornenia([pripojenie()], [], teraz),
    );
    expect(html).toContain("Obnoviť súhlas");
    expect(html).toContain("https://www.faktero.sk/bankove-ucty");
    expect(html).not.toContain("<b>Firma</b>");
    expect(text).toContain("nezmažú");
  });

  it("účet, ktorý banka nepozná (NO_ACCOUNT) viac ako 2 dni, sa ohlási", () => {
    const u = zostavUpozornenia(
      [],
      [
        ucet({
          pohyby_chyba: null,
          unavailable_since: "2026-10-28T05:00:00Z",
          unavailable_reason: "Banka účet nepozná (NO_ACCOUNT).",
        }),
        ucet({
          id: "a0000000-0000-4000-8000-000000000002",
          unavailable_since: "2026-10-31T05:00:00Z",
          unavailable_reason: "Banka účet nepozná (NO_ACCOUNT).",
        }),
      ],
      teraz,
    );
    expect(u).toEqual([
      expect.objectContaining({ druh: "nepozna", termin: "2026-10-28", ref_id: ucet().id }),
    ]);
    expect(u[0].popis).toContain("od 28. 10. 2026 nepozná");
  });

  it("trvajúci problém sa pripomenie po týždni, najviac 4-krát; blížiaci sa koniec len raz", () => {
    const vyprsal = zostavUpozornenia([], [ucet()], teraz)[0];
    const blizi = zostavUpozornenia([pripojenie()], [], teraz)[0];
    const zaznam = (p: any, created_at: string, pocet: number) => ({
      ref_id: p.ref_id,
      druh: p.druh,
      termin: p.termin,
      created_at,
      pocet,
    });
    expect(naOdoslanie([vyprsal], [], teraz)).toEqual([{ ...vyprsal, pocet: 1 }]);
    expect(naOdoslanie([vyprsal], [zaznam(vyprsal, "2026-10-28T10:00:00Z", 1)], teraz)).toEqual([]);
    expect(naOdoslanie([vyprsal], [zaznam(vyprsal, "2026-10-20T10:00:00Z", 2)], teraz)).toEqual([
      { ...vyprsal, pocet: 3 },
    ]);
    expect(naOdoslanie([vyprsal], [zaznam(vyprsal, "2026-10-01T10:00:00Z", 4)], teraz)).toEqual([]);
    expect(naOdoslanie([blizi], [zaznam(blizi, "2026-10-01T10:00:00Z", 1)], teraz)).toEqual([]);
  });
});
