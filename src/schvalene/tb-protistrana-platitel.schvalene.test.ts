/**
 * SCHVÁLENÉ — Patrik, 19. 12. 2026 (pôvodne Jarmila 16. 12. 2026, commit 89911ee5).
 *
 * Tatra banka: protistrana PRÍCHODZEJ platby je platiteľ (debtor), nie vlastná
 * firma (creditor). Pri ODCHODZEJ platbe je protistrana príjemca (creditor).
 * Keď jedno meno chýba, použije sa druhé, potom `counterPartyName`, inak null.
 * Rovnako protiúčet (IBAN).
 *
 * `fetchTransactions` sa volá priamo, sieť je nahradená falošným `fetch`.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fetchTransactions } from "@/lib/faktero/tatrabanka.server";

function odpovedzTransakciami(transactions: unknown[]) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(
    async () =>
      new Response(JSON.stringify({ transactions }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
  );
}

const tx = (id: string, amount: number, extra: Record<string, unknown>) => ({
  transactionId: id,
  bookingDate: "2026-11-15",
  transactionAmount: { amount, currency: "EUR" },
  ...extra,
});

describe("TB protistrana = platiteľ pri príchodzej platbe", () => {
  beforeEach(() => {
    process.env.TB_CLIENT_ID = "test-client";
    process.env.TB_CLIENT_SECRET = "test-secret";
    process.env.TB_ENV = "sandbox";
  });
  afterEach(() => vi.restoreAllMocks());

  it("príchodzia → debtor, odchodzia → creditor (PALIERA / MaxiTicket)", async () => {
    odpovedzTransakciami([
      tx("IN", 250, { creditorName: "PALIERA s.r.o.", debtorName: "MaxiTicket s.r.o." }),
      tx("OUT", -63.54, { creditorName: "Alza.sk", debtorName: "PALIERA s.r.o." }),
    ]);
    const txs = await fetchTransactions("AT", "acc-1", "C1", 30);
    expect(txs.map((t) => t.counterparty)).toEqual(["MaxiTicket s.r.o.", "Alza.sk"]);
  });

  it("chýbajúce meno → druhé meno, potom counterPartyName, inak null", async () => {
    odpovedzTransakciami([
      tx("IN1", 10, { creditorName: "Vlastná firma" }),
      tx("OUT1", -10, { debtorName: "Vlastná firma" }),
      tx("IN2", 10, { counterPartyName: "Niekto" }),
      tx("IN3", 10, {}),
    ]);
    const txs = await fetchTransactions("AT", "acc-1", "C1", 30);
    expect(txs.map((t) => t.counterparty)).toEqual(["Vlastná firma", "Vlastná firma", "Niekto", null]);
  });

  it("protiúčet ide podľa tej istej strany ako meno", async () => {
    odpovedzTransakciami([
      tx("IN", 5, {
        creditorAccount: { iban: "SK11VLASTNY" },
        debtorAccount: { iban: "SK22PLATITEL" },
      }),
      tx("OUT", -5, {
        creditorAccount: { iban: "SK33PRIJEMCA" },
        debtorAccount: { iban: "SK11VLASTNY" },
      }),
    ]);
    const txs = await fetchTransactions("AT", "acc-1", "C1", 30);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const ucty = txs.map((t: any) => t.counterparty_iban);
    expect(ucty).toEqual(["SK22PLATITEL", "SK33PRIJEMCA"]);
  });
});
