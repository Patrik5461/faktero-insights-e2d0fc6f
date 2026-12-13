import { describe, it, expect, beforeEach } from "vitest";
import { nahlasZaplatenePlatby } from "./track";

describe("konverzia purchase", () => {
  beforeEach(() => {
    const ulozisko = new Map<string, string>();
    (globalThis as any).localStorage = {
      getItem: (k: string) => ulozisko.get(k) ?? null,
      setItem: (k: string, v: string) => void ulozisko.set(k, v),
      clear: () => ulozisko.clear(),
    };
    (globalThis as any).window = globalThis;
    (globalThis as any).dataLayer = [];
  });
  const teraz = Date.parse("2026-12-13T12:00:00Z");
  const platba = (id: string, status: string, paid: string | null) => ({ id, status, paid_at: paid, amount_cents: 1900, currency: "eur", plan_slug: "premium" });

  it("hlási len zaplatenú a čerstvú platbu, raz", () => {
    const h = [platba("a", "PAID", "2026-12-13T11:50:00Z"), platba("b", "CANCELED", null), platba("c", "PAID", "2026-12-10T10:00:00Z")];
    expect(nahlasZaplatenePlatby(h, teraz)).toBe(1);
    const dl = (window as any).dataLayer;
    expect(dl[0]).toMatchObject({ event: "purchase", transaction_id: "a", value: 19, currency: "EUR" });
    expect(nahlasZaplatenePlatby(h, teraz)).toBe(0);
  });
});
