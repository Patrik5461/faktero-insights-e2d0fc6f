/**
 * Odoslanie dokladov v appke po skončení predplatného (rozhodnutie 16. 12. 2026).
 *
 * Zapisovať aj prezerať / otvoriť PDF sa dá ďalej, ale zdieľať, poslať
 * e-mailom, upomienku či eFaktúru nie. Skutočnú stráž robí server
 * (`assertOdoslaniePovolene`); appka len vypne tlačidlá a namiesto surovej
 * hlášky servera ukáže preloženú neutrálnu vetu `vystup.zakazany` — appka
 * nesmie spomínať predplatné (App Store 3.1.1).
 *
 * Appka nemá react-query ani webové `useT`, preto vlastný malý hook: stav
 * sa pýta cez most (`vystup-povoleny` → `jeOdoslaniePovoleneFn`) a pamätá si
 * ho na minútu pre firmu, aby každý detail faktúry nevolal server znova.
 */
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { jeChybaVystupu } from "@/lib/faktero/vystup";
// Cez alias, nie "./server-most": vite.config.mobile.ts nahrádza len `@/lib/mobile/server-most`,
// relatívny import by do appky stiahol všetky serverové funkcie a build:mobile spadne.
import { useOperacia } from "@/lib/mobile/server-most";
import { usePreklad } from "./preklady/hook";

const PLATNOST_MS = 60_000;
const pamat = new Map<string, { povoleny: boolean; kedy: number }>();

/** Známy stav firmy; `undefined`, keď sa nevie (alebo je zastaraný). */
export function zapamatanyStav(firmaId: string | null | undefined, teraz = Date.now()): boolean | undefined {
  if (!firmaId) return undefined;
  const z = pamat.get(firmaId);
  if (!z || teraz - z.kedy > PLATNOST_MS) return undefined;
  return z.povoleny;
}

export function zapamataj(firmaId: string, povoleny: boolean, teraz = Date.now()): void {
  pamat.set(firmaId, { povoleny, kedy: teraz });
}

/** Len pre testy. */
export function zabudniVystupy(): void {
  pamat.clear();
}

/**
 * Hláška pre človeka z chyby servera: zákaz odoslania preložený, inak správa
 * tak, ako prišla (alebo náhradný text).
 */
export function hlaskaChyby(e: unknown, preklad: string, nahradna?: string): string {
  if (jeChybaVystupu(e)) return preklad;
  const sprava = (e as { message?: unknown })?.message;
  return typeof sprava === "string" && sprava ? sprava : (nahradna ?? String(e ?? ""));
}

/**
 * Smie firma doklady zdieľať a odosielať?
 *
 * Kým sa nevie, bez signálu alebo pri chybe — povolené. Server odoslanie aj tak
 * odmietne a vypnuté tlačidlá by bez signálu len mýlili.
 *
 *   const vystup = useVystupAppky(firmaId);
 *   <VelkeTlacidlo disabled={!vystup.povoleny} hint={vystup.dovod ?? …} />
 *   catch (e) { toast.error(vystup.chyba(e, t("…"))) }
 */
export function useVystupAppky(firmaId: string | null | undefined) {
  const { t } = usePreklad();
  const zistiFn = useOperacia<{ povoleny?: boolean }>("vystup-povoleny");
  const [povoleny, setPovoleny] = useState<boolean>(() => zapamatanyStav(firmaId) !== false);

  useEffect(() => {
    if (!firmaId) return;
    const znamy = zapamatanyStav(firmaId);
    if (znamy !== undefined) {
      setPovoleny(znamy);
      return;
    }
    let zive = true;
    Promise.resolve()
      .then(() => zistiFn({ data: { companyId: firmaId } }))
      .then(
        (r) => {
          const p = r?.povoleny !== false;
          zapamataj(firmaId, p);
          if (zive) setPovoleny(p);
        },
        // Bez signálu sa nevie — nechať zapnuté, rozhodne server.
        () => {},
      );
    return () => {
      zive = false;
    };
    // `zistiFn` je v appke nová funkcia pri každom vykreslení.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firmaId]);

  const hlaska = t("vystup.zakazany");
  const dovod = povoleny ? undefined : hlaska;

  /** Do onClick: false a hláška, keď odoslanie povolené nie je. */
  const over = useCallback(() => {
    if (povoleny) return true;
    toast.error(hlaska);
    return false;
  }, [povoleny, hlaska]);

  /**
   * Text chyby pre toast. Keď server odoslanie odmietol, appka si to zapamätá
   * a tlačidlá sa vypnú aj bez ďalšieho volania.
   */
  const chyba = useCallback(
    (e: unknown, nahradna?: string) => {
      if (jeChybaVystupu(e) && firmaId) {
        zapamataj(firmaId, false);
        setPovoleny(false);
      }
      return hlaskaChyby(e, hlaska, nahradna);
    },
    [firmaId, hlaska],
  );

  return { povoleny, dovod, over, chyba };
}
