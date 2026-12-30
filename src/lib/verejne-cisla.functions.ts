/**
 * Verejné živé čísla pre pás dôvery na úvodnej stránke — bez prihlásenia.
 * Vracia len tri agregované čísla (`VerejneCisla`), hodinu ich drží server
 * v pamäti (`verejne-cisla.server.ts`). Pri chybe vyhodí a stránka pás skryje.
 */
import { createServerFn } from "@tanstack/react-start";

export const verejneCislaPublic = createServerFn({ method: "GET" }).handler(async () => {
  const { verejneCisla } = await import("@/lib/faktero/verejne-cisla.server");
  const c = await verejneCisla();
  // Výslovne len tieto tri polia — nič iné sa von nedostane ani omylom.
  return { firmy: c.firmy, doklady: c.doklady, objemEur: c.objemEur };
});
