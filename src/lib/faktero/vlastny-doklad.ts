/*
  Vlastný vydaný doklad omylom medzi prijatými (FAK-673).

  BÝVAJLEPŠIE 1. 12. 2026: PDF vlastného daňového dokladu k prijatej platbe
  DDP20260003 sa nahralo do Prijatých faktúr. Faktero ho prečítalo ako doklad
  od dodávateľa BÝVAJLEPŠIE a tak odišiel aj do Pohody — bez odberateľa.

  Doklad, kde je dodávateľom firma sama (IČO, DIČ alebo IČ DPH sa zhodujú),
  je takmer vždy vydaný doklad. Nezastavuje sa (vnútrofiremný doklad je
  možný), len upozorní — pri nahratí, uložení aj pred exportom do Pohody.
*/

type Subjekt = {
  ico?: unknown;
  dic?: unknown;
  ic_dph?: unknown;
};

const cisla = (v: unknown) => String(v ?? "").replace(/\s+/g, "").toUpperCase();
/** IČ DPH bez kódu krajiny (SK2122463651 → 2122463651), aby sa dalo porovnať s DIČ. */
const bezKrajiny = (v: unknown) => cisla(v).replace(/^[A-Z]{2}/, "");

/** Dodávateľ na doklade je firma, v ktorej doklad je. */
export function jeVlastnyDodavatel(dodavatel: Subjekt | null | undefined, firma: Subjekt | null | undefined): boolean {
  if (!dodavatel || !firma) return false;
  const ico = cisla(dodavatel.ico);
  if (ico && ico.length >= 6 && ico === cisla(firma.ico)) return true;
  const danove = new Set([bezKrajiny(firma.dic), bezKrajiny(firma.ic_dph)].filter((x) => x.length >= 8));
  return [bezKrajiny(dodavatel.dic), bezKrajiny(dodavatel.ic_dph)].some((x) => x.length >= 8 && danove.has(x));
}

/** Dodávateľ z riadku prijatej faktúry (`supplier_*`). */
export function dodavatelPrijatej(p: Record<string, any> | null | undefined): Subjekt {
  return { ico: p?.supplier_ico, dic: p?.supplier_dic, ic_dph: p?.supplier_ic_dph };
}

export const TEXT_VLASTNY_DOKLAD =
  "Dodávateľ na tomto doklade je vaša firma — vyzerá to na vami vydaný doklad (faktúra, dobropis, daňový doklad k platbe). Vydané doklady patria do Vydaných faktúr, nie medzi prijaté.";
