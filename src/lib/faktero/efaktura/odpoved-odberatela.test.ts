import { describe, expect, it } from "vitest";
import {
  odpovedZoStavu,
  odpovedZoZoznamu,
  trebaDotiahnut,
  ulozenaOdpoved,
  zmenaDorucenia,
} from "./odpoved-odberatela";
import { stavEfaktury } from "./stav-efaktury";
import { textOdznakuEfaktury, vetaOdpovedeOdberatela } from "./stav-efaktury-texty";

describe("odpoveď odberateľa z ePoštáka", () => {
  it("zoznam odpovedí: berie najnovšiu, s dôvodom", () => {
    expect(
      odpovedZoZoznamu({
        documentId: "x",
        responses: [
          { responseCode: "AB", note: null, createdAt: "2026-12-04T10:00:00Z" },
          { responseCode: "RE", note: " Nesprávna suma ", createdAt: "2026-12-04T11:00:00Z" },
        ],
      }),
    ).toEqual({ kod: "RE", poznamka: "Nesprávna suma", kedy: "2026-12-04T11:00:00Z" });
    expect(odpovedZoZoznamu({ responses: [] })).toBeNull();
    expect(odpovedZoZoznamu(null)).toBeNull();
    expect(odpovedZoZoznamu({ responses: [{ responseCode: "nezmysel" }] })).toBeNull();
  });

  it("história stavu: kód a dôvod z detailu, inak aspoň invoiceResponseStatus", () => {
    expect(
      odpovedZoStavu({
        invoiceResponseStatus: "RE",
        statusHistory: [
          {
            status: "invoice_response_rejected_received",
            detail: "InvoiceResponse RE mirrored from local buyer: Tovar/služba nebola objednaná",
            timestamp: "2026-12-04T19:19:40.701Z",
          },
        ],
      }),
    ).toEqual({ kod: "RE", poznamka: "Tovar/služba nebola objednaná", kedy: "2026-12-04T19:19:40.701Z" });
    expect(
      odpovedZoStavu({
        statusHistory: [
          { status: "invoice_response_accepted_received", detail: "InvoiceResponse AP received from buyer", timestamp: "2026-12-04T19:20:19Z" },
        ],
      }),
    ).toEqual({ kod: "AP", poznamka: null, kedy: "2026-12-04T19:20:19Z" });
    expect(odpovedZoStavu({ invoiceResponseStatus: "AP", acknowledgedAt: "2026-12-04T19:20:19Z" })).toEqual({
      kod: "AP",
      poznamka: null,
      kedy: "2026-12-04T19:20:19Z",
    });
    expect(odpovedZoStavu({ status: "delivered", statusHistory: [] })).toBeNull();
  });

  it("zmenaDorucenia: vyplnený delivered_at nikdy neprepíše, prázdny doplní", () => {
    const z = zmenaDorucenia({
      stav: { status: "rejected", invoiceResponseStatus: "RE" },
      status: "rejected",
      povodne: { delivered_at: "2026-12-04T19:15:41Z" },
    });
    expect(z.delivered_at).toBe("2026-12-04T19:15:41Z");
    expect(
      zmenaDorucenia({ stav: { status: "rejected", deliveredAt: "2026-12-04T19:15:41Z" }, status: "rejected", povodne: { delivered_at: null } })
        .delivered_at,
    ).toBe("2026-12-04T19:15:41Z");
    expect(zmenaDorucenia({ stav: { status: "sent" }, status: "sent", povodne: null }).delivered_at).toBeNull();
    expect(
      zmenaDorucenia({ stav: { status: "delivered" }, status: "delivered", teraz: "2026-12-05T00:00:00Z" }).delivered_at,
    ).toBe("2026-12-05T00:00:00Z");
  });

  it("zmenaDorucenia: pri výpadku zoznamu odpovedí ostane uložený dôvod", () => {
    const z = zmenaDorucenia({
      stav: { status: "rejected", invoiceResponseStatus: "RE" },
      status: "rejected",
      odpovede: undefined,
      povodne: { delivered_at: null, odpoved: { kod: "RE", poznamka: "Duplicitná faktúra", kedy: "2026-12-04T10:00:00Z" } },
    });
    expect(ulozenaOdpoved(z.raw_response.faktero_odpoved)).toMatchObject({ kod: "RE", poznamka: "Duplicitná faktúra" });
  });

  it("trebaDotiahnut: konečné stavy a staré doručené už nie", () => {
    const teraz = Date.parse("2026-12-04T12:00:00Z");
    expect(trebaDotiahnut({ status: "sent" }, teraz)).toBe(true);
    expect(trebaDotiahnut({ status: "delivered", sent_at: "2026-12-01T00:00:00Z" }, teraz)).toBe(true);
    expect(trebaDotiahnut({ status: "accepted", odpoved: "AP", sent_at: "2026-12-01T00:00:00Z" }, teraz)).toBe(true);
    expect(trebaDotiahnut({ status: "delivered", sent_at: "2026-10-01T00:00:00Z" }, teraz)).toBe(false);
    expect(trebaDotiahnut({ status: "rejected" }, teraz)).toBe(false);
    expect(trebaDotiahnut({ status: "failed" }, teraz)).toBe(false);
    expect(trebaDotiahnut({ status: "delivered", odpoved: "RE" }, teraz)).toBe(false);
    expect(trebaDotiahnut({ status: "accepted", odpoved: "PD" }, teraz)).toBe(false);
  });
});

describe("zobrazenie odpovede u odosielateľa", () => {
  const riadok = {
    status: "rejected",
    channel: "peppol",
    sent_at: "2026-12-04T19:15:34Z",
    delivered_at: "2026-12-04T19:15:41Z",
    created_at: "2026-12-04T19:15:34Z",
    updated_at: "2026-12-04T19:21:00Z",
    odpoved: "RE",
    odpoved_odberatela: { kod: "RE", poznamka: "Tovar/služba nebola objednaná", kedy: "2026-12-04T19:19:40Z" },
  };

  it("odmietnutá: dôvod a čas odpovede v stave, štítok a veta", () => {
    const s = stavEfaktury([riadok])!;
    expect(s).toMatchObject({ stav: "zamietnuta", kedy: "2026-12-04T19:19:40Z", dovodOdberatela: "Tovar/služba nebola objednaná" });
    expect(textOdznakuEfaktury(s)).toBe("eFaktúra: odmietnutá odberateľom");
    expect(vetaOdpovedeOdberatela(s)).toEqual({
      kluc: "Odberateľ eFaktúru odmietol {datum}: {dovod}",
      dovod: "Tovar/služba nebola objednaná",
      kedy: "2026-12-04T19:19:40Z",
    });
  });

  it("starý riadok bez uloženej odpovede: stav ostáva, bez dôvodu", () => {
    const s = stavEfaktury([{ ...riadok, odpoved_odberatela: null }])!;
    expect(s).toMatchObject({ stav: "zamietnuta", kedy: "2026-12-04T19:21:00Z", dovodOdberatela: null });
    expect(vetaOdpovedeOdberatela(s)?.kluc).toBe("Odberateľ eFaktúru odmietol {datum}.");
  });

  it("štítok podľa skutočného stavu (B)", () => {
    const zaklad = { channel: "peppol", sent_at: "2026-12-04T10:00:00Z", created_at: "2026-12-04T10:00:00Z" };
    expect(textOdznakuEfaktury(stavEfaktury([{ ...zaklad, status: "sent" }])!)).toBe("eFaktúra: odoslaná");
    expect(textOdznakuEfaktury(stavEfaktury([{ ...zaklad, status: "delivered" }])!)).toBe("eFaktúra: doručená");
    expect(textOdznakuEfaktury(stavEfaktury([{ ...zaklad, status: "accepted", odpoved: "AP" }])!)).toBe(
      "eFaktúra: prijatá odberateľom",
    );
    expect(textOdznakuEfaktury(stavEfaktury([{ ...zaklad, status: "accepted", odpoved: "PD" }])!)).toBe(
      "eFaktúra: zaplatená",
    );
    expect(textOdznakuEfaktury(stavEfaktury([{ ...zaklad, status: "failed" }])!)).toBe("eFaktúra: odoslanie zlyhalo");
  });
});
