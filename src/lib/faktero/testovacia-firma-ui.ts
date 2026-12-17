/*
  Rozhodnutia rozhrania pre testovaciu firmu (pás, prepínač, nastavenia).

  Čistá logika bez Reactu — aby sa dala otestovať. Pravidlá testovacej firmy
  sú v testovacia-firma.ts.
*/
import { jeTestovacia, PREDPONA_TESTOVACEJ, zoradSTestovacimi } from "./testovacia-firma";
import type { ZoradeneFirmy } from "./poradie-firiem";
import { jeAdminRola } from "./opravnenia";

type FirmaZoZoznamu = { id: string; name: string; testovacia_pre?: string | null };

export type SkutocnaFirma = { id: string; name: string };

/**
 * Skutočná firma k aktívnej testovacej — pre pás „Prepnúť na {názov}“.
 * Pre skutočnú firmu `null` (pás sa neukáže). Rodič je v zozname vždy
 * (členstvo sa zrkadlí); keby predsa chýbal, názov sa odvodí z „Test – …“
 * a prepnúť sa nedá (`id` je null).
 */
export function skutocnaFirmaPre(
  aktivna: FirmaZoZoznamu | null | undefined,
  firmy: FirmaZoZoznamu[],
): { id: string | null; name: string } | null {
  if (!aktivna || !jeTestovacia(aktivna)) return null;
  const rodic = firmy.find((f) => f.id === aktivna.testovacia_pre);
  if (rodic) return { id: rodic.id, name: rodic.name };
  const n = String(aktivna.name ?? "");
  return {
    id: null,
    name: n.startsWith(PREDPONA_TESTOVACEJ) ? n.slice(PREDPONA_TESTOVACEJ.length) : n,
  };
}

/**
 * Poradie v prepínači: v každej skupine (naposledy použité / ostatné) ide
 * testovacia hneď pod svoju skutočnú. Testovacia, ktorej rodič je v inej
 * skupine (alebo ho dotaz vyfiltroval), ide na koniec svojej skupiny.
 */
export function zoradPrepinacSTestovacimi<F extends FirmaZoZoznamu>(
  z: ZoradeneFirmy<F>,
): ZoradeneFirmy<F> {
  /*
    Testovacia kópia naposledy použitej firmy ide hore k nej — inak skončila
    na konci „ostatných“, pri desiatkach firiem až na poslednej strane
    (Jarmila 17. 12. 2026: „zaškrtnem testovacie a nezobrazia sa“).
  */
  const hore = new Set(z.posledne.map((f) => f.id));
  const kRodicovi = z.ostatne.filter((f) => f.testovacia_pre && hore.has(f.testovacia_pre));
  const posledne = zoradSTestovacimi([...z.posledne, ...kRodicovi]);
  const ostatne = zoradSTestovacimi(z.ostatne.filter((f) => !kRodicovi.includes(f)));
  return { posledne, ostatne, vsetky: [...posledne, ...ostatne] };
}

export type NastaveniaTestovacej = {
  /** Ukázať sekciu „Testovacia firma“ s vysvetlením. */
  sekcia: boolean;
  /** Smie vymazať údaje testovacej firmy (len správca). */
  vymazanie: boolean;
  /** Používatelia a pozvánky sa spravujú v skutočnej firme. */
  clenoviaZablokovani: boolean;
  /** Zmazať firmu nejde — maže sa spolu so skutočnou. */
  zmazanieZablokovane: boolean;
};

/** Čo z nastavení firmy ukázať pre danú firmu a rolu. */
export function nastaveniaTestovacej(
  firma: { testovacia_pre?: string | null } | null | undefined,
  rola: string | null | undefined,
): NastaveniaTestovacej {
  const test = jeTestovacia(firma);
  return {
    sekcia: test,
    vymazanie: test && jeAdminRola(rola),
    clenoviaZablokovani: test,
    zmazanieZablokovane: test,
  };
}

/*
  Testovacie firmy v zozname firiem a v prepínači predvolene skryté (Jarmila
  15. 12. 2026: PALIERA bola v zozname trikrát). Zobrazia sa prepínačom;
  aktívna testovacia firma ostane viditeľná vždy.
*/
/*
  Nový kľúč od 17. 12. 2026: voľba znamená „len testovacie“. Starý kľúč
  („zobraziť aj testovacie“) by po zmene významu skryl ostré firmy tým,
  ktorí ho mali zaškrtnutý — preto sa nepoužíva a pri čítaní sa zmaže.
*/
export const KLUC_ZOBRAZIT_TESTOVACIE = "faktero:len-testovacie";
const STARY_KLUC = "faktero:zobrazit-testovacie";

export function citajZobrazitTestovacie(): boolean {
  try {
    localStorage.removeItem(STARY_KLUC);
    return localStorage.getItem(KLUC_ZOBRAZIT_TESTOVACIE) === "1";
  } catch {
    return false;
  }
}

export function ulozZobrazitTestovacie(v: boolean): void {
  try {
    if (v) localStorage.setItem(KLUC_ZOBRAZIT_TESTOVACIE, "1");
    else localStorage.removeItem(KLUC_ZOBRAZIT_TESTOVACIE);
  } catch {
    /* súkromné okno — voľba platí do obnovenia */
  }
}

/**
 * Výber podľa prepínača „Len testovacie firmy“ (Jarmila 17. 12. 2026):
 * zaškrtnutý = len testovacie firmy (všetky spolu, bez ostrých); nezaškrtnutý
 * = len ostré (aktívna testovacia ostane, aby bolo vidieť, kde človek je).
 */
export function bezTestovacich<F extends FirmaZoZoznamu>(firmy: F[], lenTestovacie: boolean, activeId?: string | null): F[] {
  // Aktívna firma ostane vždy — aby bolo vidieť, kde človek je (code-review 17. 12.).
  if (lenTestovacie) return firmy.filter((f) => f.testovacia_pre || f.id === activeId);
  return firmy.filter((f) => !f.testovacia_pre || f.id === activeId);
}

/** Počet skrytých testovacích firiem — pre text prepínača. */
export function pocetTestovacich(firmy: FirmaZoZoznamu[], activeId?: string | null): number {
  return firmy.filter((f) => f.testovacia_pre && f.id !== activeId).length;
}
