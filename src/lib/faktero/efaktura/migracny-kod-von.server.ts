/*
  Migračný kód na odchod — firma, ktorú v SMP spravuje Faktero (white-label
  registrácia u ePoštáka, žiadosť v stave „registrovana“), chce prejsť
  k inému poskytovateľovi eFaktúry. ePošták vydá kód, firma ho zadá u nového.

  Kód sa NEUKLADÁ — ani zašifrovaný. Opätovné kliknutie pošle tú istú žiadosť
  s rovnakým `Idempotency-Key`, takže ePošták vráti tú istú operáciu (a kód,
  kým je k dispozícii) a nový kód nevydá. Do auditu ide len to, že sa
  žiadalo, a výsledok; kód nejde do auditu, logu ani do chyby.

  Kľúč je stabilný na žiadosť firmy; po zamietnutej operácii (`rejected`,
  konečný stav) sa k nemu pridá poradie, aby sa dalo skúsiť znova — inak by
  ten istý kľúč vracal stále to isté zamietnutie.
*/

/** Kto smie žiadať — majiteľ, admin a účtovník firmy (Patrik 3. 12. 2026), nie vlastný prístup ani člen. */
export const ROLY_MIGRACNEHO_KODU = ["owner", "admin", "accountant"] as const;

export const AKCIA_VYDANY = "efaktura_migracny_kod_vydany";
export const AKCIA_ZIADOST = "efaktura_migracny_kod_ziadost";
export const AKCIA_ZAMIETNUTY = "efaktura_migracny_kod_zamietnuty";

import type { VysledokMigracnehoKodu } from "./migracny-kod-von";
export type { VysledokMigracnehoKodu };

type Ziadost = {
  id: string;
  company_id: string;
  epostak_operacia_id: string | null;
  epostak_firm_id: string | null;
  peppol_id: string | null;
};

/** Žiadosť firmy, ktorú Faktero zaregistrovalo cez white-label — inak null. */
export async function registrovanaZiadostFirmy(db: any, companyId: string): Promise<Ziadost | null> {
  const { data, error } = await db
    .from("efaktura_pds_ziadosti")
    .select("id, company_id, epostak_operacia_id, epostak_firm_id, peppol_id")
    .eq("company_id", companyId)
    .eq("stav", "registrovana")
    .order("prijate_at", { ascending: false })
    .limit(1);
  if (error) throw new Error(error.message);
  return ((data ?? [])[0] as Ziadost | undefined) ?? null;
}

/** Stabilný kľúč na žiadosť; po každom zamietnutí ďalšie poradie. */
export function klucMigracnehoKoduVon(ziadostId: string, zamietnuti: number): string {
  return zamietnuti > 0
    ? `faktero-migracia-von:${ziadostId}:${zamietnuti}`
    : `faktero-migracia-von:${ziadostId}`;
}

export function smieZiadatMigracnyKod(rola: string | null | undefined): boolean {
  return (ROLY_MIGRACNEHO_KODU as readonly string[]).includes(String(rola ?? ""));
}

async function pocetZamietnuti(db: any, ziadostId: string): Promise<number> {
  const { data } = await db
    .from("platform_audit_logs")
    .select("id")
    .eq("action", AKCIA_ZAMIETNUTY)
    .eq("entity_id", ziadostId);
  return Array.isArray(data) ? data.length : 0;
}

function textChyby(err: unknown): string | null {
  if (!err || typeof err !== "object") return null;
  const e = err as { message_sk?: unknown; message?: unknown; code?: unknown };
  const t = typeof e.message_sk === "string" ? e.message_sk : typeof e.message === "string" ? e.message : null;
  if (!t) return null;
  return typeof e.code === "string" ? `${t} (${e.code})` : t;
}

/**
 * Vydá migračný kód. `rola` je rola prihláseného vo firme (z `overPristup`) —
 * overenie členstva musí prebehnúť pred volaním, tu sa stráži len rola.
 */
export async function vydajMigracnyKod(
  db: any,
  v: { companyId: string; userId: string; rola: string },
): Promise<VysledokMigracnehoKodu> {
  if (!smieZiadatMigracnyKod(v.rola))
    throw new Error("O migračný kód môže požiadať len majiteľ, admin alebo účtovník firmy.");
  const z = await registrovanaZiadostFirmy(db, v.companyId);
  if (!z)
    throw new Error("Migračný kód sa dá vydať len firme, ktorú pre eFaktúru zaregistrovalo Faktero.");

  const { najdiWhiteLabelUcastnika, poziadajOMigracnyKod } = await import("./epostak.server");
  const participantId = await najdiWhiteLabelUcastnika({
    operaciaId: z.epostak_operacia_id,
    firmId: z.epostak_firm_id,
    peppolId: z.peppol_id,
  });
  if (!participantId)
    throw new Error("Firmu sa u ePoštáka nepodarilo nájsť medzi spravovanými účastníkmi. Napíšte nám cez Pomoc a podporu.");

  const kluc = klucMigracnehoKoduVon(z.id, await pocetZamietnuti(db, z.id));
  const r = await poziadajOMigracnyKod(participantId, kluc);
  const op = r?.operation;
  const status = (op?.status as string | undefined) ?? null;
  const kod = typeof r?.migrationCode === "string" && r.migrationCode.trim() ? r.migrationCode.trim() : null;

  let vysledok: VysledokMigracnehoKodu;
  if (kod && status !== "rejected") {
    vysledok = { stav: "vydany", kod, operaciaId: op?.id ?? "", operaciaStav: status ?? "" };
  } else if (status === "processing" || (status === "smp_succeeded" && !kod)) {
    // smp_succeeded bez kódu = SMP ho ešte len sprístupňuje.
    vysledok = { stav: "pripravuje_sa", operaciaId: op?.id ?? "", operaciaStav: status };
  } else {
    const stav =
      status === "rejected"
        ? "zamietnuty"
        : status === "manual_review"
          ? "na_kontrole"
          : status === "released"
            ? "uvolneny"
            : "nedostupny";
    vysledok = {
      stav,
      operaciaId: op?.id ?? null,
      operaciaStav: status,
      detail: textChyby(op?.error),
    };
  }

  const akcia =
    vysledok.stav === "vydany" ? AKCIA_VYDANY : vysledok.stav === "zamietnuty" ? AKCIA_ZAMIETNUTY : AKCIA_ZIADOST;
  const { error: chybaAuditu } = await db.from("platform_audit_logs").insert({
    admin_user_id: v.userId,
    action: akcia,
    entity_type: "efaktura_pds_ziadosti",
    entity_id: z.id,
    // Bez kódu — ani jeho hash.
    metadata: {
      company_id: v.companyId,
      operacia_id: op?.id ?? null,
      operacia_stav: status,
      vysledok: vysledok.stav,
    },
  });
  if (chybaAuditu) console.warn("[efaktura-migracny-kod] audit:", chybaAuditu.message);
  return vysledok;
}
