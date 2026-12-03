/*
  Migračný kód na odchod k inému poskytovateľovi. ePošták je len mock fetchu —
  naostro sa nevolá nič. Kód sa nesmie dostať do DB, auditu ani konzoly.
*/
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const KOD = "TAJNY-KOD-VON-7c21e0";

type Riadok = Record<string, any>;
const tabulky: Record<string, Riadok[]> = {};

function dotaz(tabulka: string) {
  const filtre: ((r: Riadok) => boolean)[] = [];
  let vlozit: any = null;
  let jeden = false;
  let limit = Infinity;
  const riadky = () => (tabulky[tabulka] ??= []);
  const b: any = {
    select: () => b,
    eq: (k: string, v: unknown) => (filtre.push((r) => r[k] === v), b),
    order: () => b,
    limit: (n: number) => ((limit = n), b),
    maybeSingle: () => ((jeden = true), b),
    insert: (data: any) => ((vlozit = data), b),
    then: (ok: (v: any) => void) => {
      if (vlozit) {
        riadky().push({ ...vlozit });
        return ok({ data: [vlozit], error: null });
      }
      const vyber = riadky()
        .filter((r) => filtre.every((f) => f(r)))
        .slice(0, limit);
      ok({ data: jeden ? (vyber[0] ?? null) : vyber, error: null });
    },
  };
  return b;
}
const db = { from: (t: string) => dotaz(t) };

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { from: (t: string) => dotaz(t) },
}));

type Odpoved = { status: number; telo: unknown };
let odpovede: Record<string, Odpoved[]> = {};
let volania: { url: string; metoda: string; hlavicky: Record<string, string>; telo: any }[] = [];
let konzola: string[] = [];

function nastav(cesta: string, ...o: Odpoved[]) {
  odpovede[cesta] = o;
}

const ZIADOST = "24b9b7e5-3165-420e-b24d-3234cd54101f";
const FIRMA = "5ec8ebf0-53ab-4eb5-904d-62b860778aa6";
const OPERACIA_REG = "11111111-1111-4111-8111-111111111111";
const PARTICIPANT = "33333333-3333-4333-8333-333333333333";
const POUZIVATEL = "44444444-4444-4444-8444-444444444444";

const operacia = (status: string, extra: Record<string, unknown> = {}) => ({
  id: "55555555-5555-4555-8555-555555555555",
  operationType: "migration_out",
  status,
  customerRef: "dic-2121372693",
  dic: "2121372693",
  peppolId: "0245:2121372693",
  legalName: "Firma s.r.o.",
  companyEmail: null,
  firmId: "22222222-2222-4222-8222-222222222222",
  participantId: PARTICIPANT,
  reviewRequired: status === "manual_review",
  error: null,
  createdAt: "2026-12-03T10:00:00Z",
  completedAt: null,
  ...extra,
});

beforeEach(() => {
  for (const k of Object.keys(tabulky)) delete tabulky[k];
  tabulky.efaktura_pds_ziadosti = [
    {
      id: ZIADOST,
      company_id: FIRMA,
      stav: "registrovana",
      epostak_operacia_id: OPERACIA_REG,
      epostak_firm_id: "22222222-2222-4222-8222-222222222222",
      peppol_id: "0245:2121372693",
      prijate_at: "2026-11-01T10:00:00Z",
    },
  ];
  odpovede = {};
  volania = [];
  konzola = [];
  process.env.EPOSTAK_CLIENT_ID = "id";
  process.env.EPOSTAK_CLIENT_SECRET = "secret";
  process.env.EPOSTAK_ENV = "sandbox";
  for (const m of ["log", "info", "warn", "error", "debug"] as const) {
    vi.spyOn(console, m).mockImplementation((...a: unknown[]) => {
      konzola.push(a.map((x) => (typeof x === "string" ? x : JSON.stringify(x))).join(" "));
    });
  }
  vi.stubGlobal("fetch", async (u: string | URL, o: any = {}) => {
    const url = String(u);
    volania.push({ url, metoda: o.method ?? "GET", hlavicky: o.headers ?? {}, telo: o.body ?? null });
    if (url.endsWith("/api/v1/auth/token")) {
      return new Response(JSON.stringify({ access_token: "jwt", expires_in: 900 }), { status: 200 });
    }
    const cesta = Object.keys(odpovede).find((c) => url.includes(c));
    if (!cesta) return new Response(JSON.stringify({ error: { code: "NOT_MOCKED" } }), { status: 500 });
    const r = odpovede[cesta].length > 1 ? odpovede[cesta].shift()! : odpovede[cesta][0];
    return new Response(JSON.stringify(r.telo), { status: r.status });
  });
  nastav(`/white-label/operations/${OPERACIA_REG}`, {
    status: 200,
    telo: { ...operacia("succeeded"), id: OPERACIA_REG, operationType: "registration" },
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function vydaj(rola = "owner") {
  const { vydajMigracnyKod } = await import("./migracny-kod-von.server");
  return vydajMigracnyKod(db, { companyId: FIRMA, userId: POUZIVATEL, rola });
}

const ziadostiOKod = () => volania.filter((v) => v.url.includes("/migration-code"));

/** Kód nesmie skončiť v DB, audite ani konzole. */
function overUtajenie() {
  expect(JSON.stringify(tabulky)).not.toContain(KOD);
  expect(konzola.join("\n")).not.toContain(KOD);
}

describe("vydajMigracnyKod", () => {
  it("vydá kód a zapíše audit bez kódu", async () => {
    nastav("/migration-code", { status: 200, telo: { operation: operacia("succeeded"), migrationCode: KOD } });
    const r = await vydaj();
    expect(r).toMatchObject({ stav: "vydany", kod: KOD, operaciaStav: "succeeded" });

    const [z] = ziadostiOKod();
    expect(z.url).toContain(`/api/v1/white-label/participants/${PARTICIPANT}/migration-code`);
    expect(z.metoda).toBe("POST");
    expect(z.telo).toBeNull();
    expect(z.hlavicky["Idempotency-Key"]).toBe(`faktero-migracia-von:${ZIADOST}`);
    expect(z.hlavicky["X-Firm-Id"]).toBeUndefined();

    const audit = tabulky.platform_audit_logs;
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({
      action: "efaktura_migracny_kod_vydany",
      admin_user_id: POUZIVATEL,
      entity_id: ZIADOST,
    });
    overUtajenie();
  });

  it("pri processing bez kódu povie, že sa pripravuje; opakovanie ide s tým istým kľúčom", async () => {
    nastav(
      "/migration-code",
      { status: 202, telo: { operation: operacia("processing"), migrationCode: null } },
      { status: 200, telo: { operation: operacia("smp_succeeded"), migrationCode: KOD } },
    );
    const prvy = await vydaj();
    expect(prvy.stav).toBe("pripravuje_sa");
    const druhy = await vydaj();
    expect(druhy).toMatchObject({ stav: "vydany", kod: KOD });
    const kluce = ziadostiOKod().map((v) => v.hlavicky["Idempotency-Key"]);
    expect(kluce).toHaveLength(2);
    expect(kluce[0]).toBe(kluce[1]);
    expect(tabulky.platform_audit_logs.map((a) => a.action)).toEqual([
      "efaktura_migracny_kod_ziadost",
      "efaktura_migracny_kod_vydany",
    ]);
    overUtajenie();
  });

  it("rejected vráti chybu od ePoštáka a ďalší pokus ide s novým kľúčom", async () => {
    nastav(
      "/migration-code",
      {
        status: 200,
        telo: {
          operation: operacia("rejected", { error: { code: "SMP_REJECTED", message: "SMP odmietlo vydať kód" } }),
          migrationCode: null,
        },
      },
      { status: 200, telo: { operation: operacia("succeeded"), migrationCode: KOD } },
    );
    const r = await vydaj();
    expect(r).toMatchObject({ stav: "zamietnuty", detail: "SMP odmietlo vydať kód (SMP_REJECTED)" });
    expect(tabulky.platform_audit_logs[0].action).toBe("efaktura_migracny_kod_zamietnuty");
    await vydaj();
    const kluce = ziadostiOKod().map((v) => v.hlavicky["Idempotency-Key"]);
    expect(kluce).toEqual([`faktero-migracia-von:${ZIADOST}`, `faktero-migracia-von:${ZIADOST}:1`]);
    overUtajenie();
  });

  it("manual_review je zrozumiteľný stav, nie kód", async () => {
    nastav("/migration-code", { status: 200, telo: { operation: operacia("manual_review"), migrationCode: null } });
    const r = await vydaj();
    expect(r.stav).toBe("na_kontrole");
  });

  it("neoprávnený používateľ (člen, vlastný prístup) nič nevolá", async () => {
    for (const rola of ["member", "custom", ""]) {
      await expect(vydaj(rola)).rejects.toThrow(/majiteľ, admin alebo účtovník/);
    }
    expect(volania).toHaveLength(0);
    expect(tabulky.platform_audit_logs ?? []).toHaveLength(0);
  });

  it("firma bez registrácie cez Faktero kód nedostane", async () => {
    tabulky.efaktura_pds_ziadosti[0].stav = "cudzi_poskytovatel";
    await expect(vydaj()).rejects.toThrow(/zaregistrovalo Faktero/);
    expect(volania).toHaveLength(0);
  });

  it("chyba ePoštáka s kódom v odpovedi nejde do logu ani do chyby", async () => {
    nastav("/migration-code", {
      status: 409,
      telo: { error: { code: "CONFLICT", message_sk: "Operácia už beží." }, migrationCode: KOD },
    });
    let chyba: any;
    try {
      await vydaj();
    } catch (e) {
      chyba = e;
    }
    expect(String(chyba?.message)).toContain("Operácia už beží.");
    expect(chyba?.response).toBeUndefined();
    expect(JSON.stringify(chyba)).not.toContain(KOD);
    expect(String(chyba?.message)).not.toContain(KOD);
    overUtajenie();
  });

  it("participantId nájde aj zo zoznamu, keď ho operácia nemá", async () => {
    nastav(`/white-label/operations/${OPERACIA_REG}`, {
      status: 200,
      telo: { ...operacia("succeeded"), id: OPERACIA_REG, participantId: null },
    });
    nastav("/white-label/participants?", {
      status: 200,
      telo: {
        participants: [
          { id: "99999999-9999-4999-8999-999999999999", operationId: "x", firmId: "y", peppolId: "0245:1" },
          { id: PARTICIPANT, operationId: OPERACIA_REG, firmId: "z", peppolId: "0245:2121372693" },
        ],
        nextCursor: null,
      },
    });
    nastav("/migration-code", { status: 200, telo: { operation: operacia("succeeded"), migrationCode: KOD } });
    const r = await vydaj();
    expect(r.stav).toBe("vydany");
    expect(ziadostiOKod()[0].url).toContain(`/participants/${PARTICIPANT}/migration-code`);
  });
});

describe("overPristup pred vydaním", () => {
  it("nečlen firmy neprejde", async () => {
    const { overPristup } = await import("../over-pristup");
    const supabase = {
      from: () => ({ select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }) }) }),
    };
    await expect(overPristup({ supabase, userId: POUZIVATEL }, FIRMA)).rejects.toThrow(/nemáte prístup/);
  });
});
