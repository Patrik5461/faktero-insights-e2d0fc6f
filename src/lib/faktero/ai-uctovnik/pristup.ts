/*
  Kto smie AI účtovníka (FAK-691, fáza 1) — čisté pravidlo bez DB.

  Rozhodnutie Patrika: klientom sa funkcia NESMIE ukázať. Prístup má len
  používateľ, ktorý je administrátorom platformy (riadok v `platform_admins`),
  A ZÁROVEŇ má aktívnu firmu na zozname povolených firiem. Overuje to server
  pri každom volaní (`pristup.server.ts`), UI podľa toho len skrýva odkaz.

  Zoznam firiem: premenná prostredia `AI_UCTOVNIK_FIRMY` (UUID oddelené čiarkou
  alebo medzerou) prepíše predvolený zoznam nižšie. Prázdna premenná = nikto.
*/

/** PALIERA s.r.o. a Tobify — firmy, na ktorých Patrik testuje. */
export const AI_UCTOVNIK_FIRMY_PREDVOLENE = [
  "ee86eb5f-57b7-445a-9b3c-8e6058a905ca",
  "d7104344-56f8-4dda-ab53-9fb00ac4acab",
] as const;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Zoznam povolených firiem z hodnoty premennej (undefined = predvolený zoznam). */
export function povoleneFirmy(premenna: string | undefined | null): string[] {
  if (premenna === undefined || premenna === null) return [...AI_UCTOVNIK_FIRMY_PREDVOLENE];
  return premenna
    .split(/[\s,;]+/)
    .map((s) => s.trim().toLowerCase())
    .filter((s) => UUID.test(s));
}

export const CHYBA_AI_UCTOVNIK = "Stránka neexistuje.";

/**
 * Rozhodnutie o prístupe. Obe podmienky sú povinné — admin platformy bez
 * povolenej firmy ani člen povolenej firmy bez admina funkciu nevidí.
 */
export function smieAiUctovnika(p: {
  adminPlatformy: boolean;
  clenFirmy: boolean;
  companyId: string | null | undefined;
  povolene: string[];
}): boolean {
  if (!p.adminPlatformy || !p.clenFirmy) return false;
  const id = String(p.companyId ?? "").toLowerCase();
  if (!UUID.test(id)) return false;
  return p.povolene.includes(id);
}

/** Najdlhšia otázka (znaky). */
export const MAX_DLZKA_OTAZKY = 2000;
/** Najviac kôl nástrojov v jednej odpovedi. */
export const MAX_KOL_NASTROJOV = 8;
/** Denný strop otázok na používateľa (počítadlo v pamäti procesu — poistka proti slučke). */
export const DENNY_STROP_OTAZOK_AI_UCTOVNIKA = 100;
