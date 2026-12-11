import { useEffect, type RefObject } from "react";
import { spustiLepiveHlavicky } from "@/lib/faktero/lepive-hlavicky";

/**
 * Lepivé hlavičky všetkých tabuliek pod `koren` (obsah stránky v AppShell
 * a AdminShell). Podrobnosti a dôvody riešenia v `lib/faktero/lepive-hlavicky.ts`.
 */
export function useLepiveHlavickyTabuliek(koren: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = koren.current;
    if (!el) return;
    return spustiLepiveHlavicky(el);
  }, [koren]);
}
