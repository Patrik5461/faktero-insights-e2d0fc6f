import { describe, expect, it } from "vitest";
import { APLIKACIE, mailAplikacii, posliUvitacieMaily } from "./uvitaci-mail.server";

function falosnaDb(cakajuci: { user_id: string; email: string }[]) {
  const tabulka = new Map<string, any>();
  return {
    tabulka,
    rpc: async () => ({ data: cakajuci, error: null }),
    from: () => ({
      select: () => ({
        eq: (_: string, id: string) => ({ maybeSingle: async () => ({ data: tabulka.get(id) ?? null }) }),
      }),
      upsert: async (r: any) => {
        tabulka.set(r.user_id, r);
        return { error: null };
      },
    }),
  };
}

describe("uvítací e-mail s aplikáciami", () => {
  it("má odkazy na obe appky v oboch obchodoch, v HTML aj v texte", () => {
    const m = mailAplikacii();
    for (const u of Object.values(APLIKACIE)) {
      expect(m.html).toContain(u);
      expect(m.text).toContain(u);
    }
    expect(m.html).toContain("https://www.faktero.sk/play-store-icon.png");
  });

  it("pošle každému raz, chybu zapíše na ďalší pokus", async () => {
    const db = falosnaDb([
      { user_id: "a", email: "a@x.sk" },
      { user_id: "b", email: "b@x.sk" },
    ]);
    const poslane: string[] = [];
    const r = await posliUvitacieMaily(db as any, async (p) => {
      poslane.push(p.email);
      return p.email !== "b@x.sk";
    });
    expect(r).toEqual({ odoslane: 1, chyby: 1 });
    expect(db.tabulka.get("a").odoslane_at).toBeTruthy();
    expect(db.tabulka.get("b")).toMatchObject({ odoslane_at: null, pokusy: 1 });
    // druhý beh: „a“ už odoslané, nepošle sa znova
    poslane.length = 0;
    await posliUvitacieMaily(db as any, async (p) => (poslane.push(p.email), true));
    expect(poslane).toEqual(["b@x.sk"]);
    expect(db.tabulka.get("b").pokusy).toBe(2);
  });
});

describe("oznámenie existujúcim", () => {
  it("má vlastný predmet a skúška nič nepošle", async () => {
    expect(mailAplikacii(undefined, "existujuci").predmet).toBe("Faktero a Kniha jázd sú teraz aj v mobile");
    const db = falosnaDb([{ user_id: "c", email: "c@x.sk" }]);
    let volane = 0;
    const r = await posliUvitacieMaily(db as any, async () => (volane++, true), "existujuci", true);
    expect(r).toEqual({ odoslane: 0, chyby: 0, cakajuci: 1 });
    expect(volane).toBe(0);
    await posliUvitacieMaily(db as any, async () => true, "existujuci");
    expect(db.tabulka.get("c").druh).toBe("existujuci");
  });
});
