/*
  Spoločná adresa firmy na doklady (Patrik 31. 12. 2026, po Eterne 30. 12.).

  Do konca roka 2026 mal každý používateľ firmy vlastnú adresu — vznikala
  sama pri prvom otvorení stránky, takže každý videl inú adresu a iný zoznam
  mailov. Teraz firma ukazuje všetkým JEDNU adresu. Nová tabuľka ani stĺpec
  netreba: spoločná sa vyberá výpočtom z existujúcich riadkov `inbox_addresses`.

  Pravidlo:
  1. adresa, ktorá už prijala mail (`last_received_at`) — najstaršia podľa
     `created_at` (tá, ktorú dodávatelia poznajú najdlhšie),
  2. inak najstaršia adresa firmy.

  Zapnutie/vypnutie (`active`) do výberu zámerne nevstupuje: keby vstupovalo,
  vypnutím spoločnej adresy by sa spoločnou stala iná a prepínač „Príjem
  zapnutý“ by preskočil na cudziu adresu. Vypnutá adresa nové maily
  neprijíma (príjem ju odmietne skôr, než zapíše `last_received_at`), takže
  výber zostáva stabilný. Dnes (31. 12. 2026) sú aktívne všetky adresy, takže
  výsledok je rovnaký ako pri pravidle „najstaršia aktívna“.

  Ostatné adresy firmy ostávajú v platnosti („ďalšie adresy“) — dodávatelia
  ich môžu mať uložené a maily z nich idú ďalej do tej istej firmy.
*/

export type AdresaFirmyRiadok = {
  id: string;
  local_part: string;
  active: boolean;
  last_received_at: string | null;
  created_at: string | null;
};

function cas(s: string | null | undefined): number {
  const t = s ? Date.parse(s) : NaN;
  return Number.isFinite(t) ? t : Number.POSITIVE_INFINITY;
}

/** Poradie: najprv tie, ktoré už prijali mail, potom podľa veku, nakoniec podľa id (stabilita). */
function porovnaj(a: AdresaFirmyRiadok, b: AdresaFirmyRiadok): number {
  const ap = a.last_received_at ? 0 : 1;
  const bp = b.last_received_at ? 0 : 1;
  if (ap !== bp) return ap - bp;
  const ac = cas(a.created_at);
  const bc = cas(b.created_at);
  if (ac !== bc) return ac < bc ? -1 : 1;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/**
 * Rozdelí adresy firmy na spoločnú a ďalšie. Ďalšie sú zoradené rovnako
 * (najprv tie s mailom, potom podľa veku).
 */
export function vyberSpolocnuAdresu<T extends AdresaFirmyRiadok>(
  adresy: readonly T[],
): { spolocna: T | null; dalsie: T[] } {
  const zoradene = [...adresy].sort(porovnaj);
  return { spolocna: zoradene[0] ?? null, dalsie: zoradene.slice(1) };
}
