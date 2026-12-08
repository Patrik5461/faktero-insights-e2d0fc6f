/*
  Bežiace otázky AI účtovníka. Odpoveď s niekoľkými kolami nástrojov trvá dlhšie
  ako ~30 s, po ktorých sa požiadavka z prehliadača preruší (pamäť
  faktero-dlhe-volania-30s) — server preto prácu len spustí a stránka sa
  na výsledok doptáva.

  Stav je v pamäti procesu (Faktero beží ako jeden proces pm2). Po reštarte sa
  bežiaca otázka stratí — stránka to ohlási a dá sa položiť znova. Úloha patrí
  používateľovi a firme, ktorá ju spustila; iný ju neprečíta.
*/
import { randomUUID } from "node:crypto";

export type StavUlohy<T> =
  | { stav: "bezi"; od: number }
  | { stav: "hotovo"; od: number; vysledok: T }
  | { stav: "chyba"; od: number; chyba: string };

type Uloha = { userId: string; companyId: string; stav: StavUlohy<unknown> };

const ULOHY = new Map<string, Uloha>();
const DRZAT_MS = 60 * 60_000;
const MAX_BEZIACICH_NA_POUZIVATELA = 3;

function uprac(teraz = Date.now()) {
  for (const [id, u] of ULOHY) if (teraz - u.stav.od > DRZAT_MS) ULOHY.delete(id);
}

/** Spustí prácu na pozadí a hneď vráti id úlohy. */
export function spustUlohu<T>(userId: string, companyId: string, praca: () => Promise<T>): string {
  uprac();
  const beziace = [...ULOHY.values()].filter(
    (u) => u.userId === userId && u.stav.stav === "bezi",
  ).length;
  if (beziace >= MAX_BEZIACICH_NA_POUZIVATELA)
    throw new Error("Počkajte, kým dobehnú predošlé otázky.");
  const id = randomUUID();
  const od = Date.now();
  ULOHY.set(id, { userId, companyId, stav: { stav: "bezi", od } });
  void praca().then(
    (vysledok) => ULOHY.set(id, { userId, companyId, stav: { stav: "hotovo", od, vysledok } }),
    (e) =>
      ULOHY.set(id, {
        userId,
        companyId,
        stav: { stav: "chyba", od, chyba: String((e as Error)?.message ?? e).slice(0, 500) },
      }),
  );
  return id;
}

/** Stav úlohy — len pre toho istého používateľa a firmu, inak „nenájdená“. */
export function stavUlohy<T>(
  id: string,
  userId: string,
  companyId: string,
): StavUlohy<T> | { stav: "nenajdena" } {
  const u = ULOHY.get(id);
  if (!u || u.userId !== userId || u.companyId !== companyId) return { stav: "nenajdena" };
  return u.stav as StavUlohy<T>;
}
