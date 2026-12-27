/*
  Vyhľadávanie pri prepínaní firiem. Účtovník môže mať stovky firiem — hľadá
  sa v názve aj v IČO, bez ohľadu na diakritiku a veľké písmená.
*/
import { hladajTolerantne, poliaFirmy } from "./hladanie-tolerantne";

type FirmaNaHladanie = { id: string; name: string; ico?: string | null; dic?: string | null };

/** Od koľkých firiem sa ukáže pole na hľadanie. */
export const HLADANIE_OD = 6;

/**
 * Firmy zodpovedajúce dotazu; aktívna firma ide na začiatok. Každé slovo
 * dotazu musí sedieť — „novak bra“ nájde „Novák s.r.o., Bratislava“.
 *
 * Hľadá sa aj s preklepom (`hladanie-tolerantne.ts`): „paler“ nájde PALIERA.
 * Firmy, ktoré sedia presne (začiatok alebo časť názvu, IČO, DIČ), idú
 * abecedne hore, s preklepom až za nimi (menej preklepov skôr).
 * `bezPreklepov` — len presné zhody.
 */
export function filtrujFirmy<F extends FirmaNaHladanie>(
  firmy: F[],
  dotaz: string,
  aktivnaId?: string | null,
  volby: { bezPreklepov?: boolean } = {},
): F[] {
  const abecedne = [...firmy].sort((a, b) => {
    if (a.id === aktivnaId) return -1;
    if (b.id === aktivnaId) return 1;
    return (a.name ?? "").localeCompare(b.name ?? "", "sk");
  });
  return hladajTolerantne(abecedne, dotaz, poliaFirmy, { ...volby, zlucitPresne: true });
}
