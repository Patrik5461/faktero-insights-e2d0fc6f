import { beforeEach, describe, expect, it, vi } from "vitest";

/*
  Viac e-mailov pri odberateľovi a strážca odosielania: každý ďalší e-mail
  je samostatný adresát — ráta sa do stropu na mail aj do denného stropu.
*/
const stav = vi.hoisted(() => ({
  firma: null as any,
  rpc: [] as Array<{ fn: string; args: any }>,
}));

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (tabulka: string) => {
      const q: any = {
        select: () => q,
        eq: () => q,
        maybeSingle: async () => ({ data: tabulka === "companies" ? stav.firma : null, error: null }),
        update: () => ({ eq: async () => ({ error: null }) }),
      };
      return q;
    },
    rpc: async (fn: string, args: any) => {
      stav.rpc.push({ fn, args });
      return {
        data: fn === "odosielanie_rezervuj" ? { ok: true, id: "r1" } : { prave_pozastavene: false },
        error: null,
      };
    },
    auth: {
      admin: {
        getUserById: async () => ({
          data: { user: { created_at: stav.firma.created_at, email: "x@firma.sk" } },
        }),
      },
    },
  },
}));

import { strazOdoslanie } from "./ochrana-odosielania.server";
import { zostavAdresatov } from "./dalsie-emaily";

const dniDozadu = (d: number) => new Date(Date.now() - d * 86_400_000).toISOString();
const dalsie = [
  { email: "uctaren@odberatel.sk", na_fakture: true },
  { email: "sklad@odberatel.sk", na_fakture: false },
  { email: "riaditel@odberatel.sk", na_fakture: false },
];

beforeEach(() => {
  stav.rpc = [];
  stav.firma = {
    id: "f1",
    name: "Moja firma s.r.o.",
    ico: "12345678",
    email: "info@mojafirma.sk",
    email_sender_name: null,
    website: "mojafirma.sk",
    created_at: dniDozadu(400),
    created_by: "u1",
    odosielanie_overene: false,
    odosielanie_pozastavene: false,
  };
});

const odoslanie = (adresati: string[]) => ({
  companyId: "f1",
  userId: "u1",
  druh: "faktura" as const,
  dokladId: "d1",
  adresati,
  predmet: "Faktúra 2026001",
  sprava: "Dobrý deň, v prílohe posielame faktúru.",
});

describe("limity odosielania s ďalšími e-mailmi", () => {
  it("každý adresát sa ráta zvlášť do rezervácie (denný strop, strop dokladu)", async () => {
    const adresati = zostavAdresatov({ zadane: ["info@odberatel.sk"], dalsie, sDalsimi: true });
    expect(adresati).toHaveLength(4);
    await strazOdoslanie(odoslanie(adresati));
    const rez = stav.rpc.find((r) => r.fn === "odosielanie_rezervuj");
    expect(rez?.args.p_adresati).toEqual([
      "info@odberatel.sk",
      "uctaren@odberatel.sk",
      "sklad@odberatel.sk",
      "riaditel@odberatel.sk",
    ]);
  });

  it("nová firma (strop 3 na mail): hlavný + 3 ďalšie neodíde", async () => {
    stav.firma.created_at = dniDozadu(1);
    const adresati = zostavAdresatov({ zadane: ["info@odberatel.sk"], dalsie, sDalsimi: true });
    await expect(strazOdoslanie(odoslanie(adresati))).rejects.toMatchObject({
      name: "OdosielanieZastavene",
    });
    expect(stav.rpc.find((r) => r.fn === "odosielanie_rezervuj")).toBeUndefined();
  });

  it("text s čiarkami z okna sa nedá použiť na obídenie stropu", async () => {
    stav.firma.created_at = dniDozadu(1);
    await expect(
      strazOdoslanie(odoslanie(["a@x.sk, b@x.sk; c@x.sk, d@x.sk"])),
    ).rejects.toMatchObject({ name: "OdosielanieZastavene" });
  });
});
