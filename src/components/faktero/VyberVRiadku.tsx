import { TEXT_MIMO_CISELNIKA, agendaVoVybere, textMoznosti, type MoznostKodu } from "@/lib/faktero/predkontacie";
import type { MoznostVyberu } from "@/lib/faktero/vyber-kodu";
import { VyberKodu, ZoznamKodov } from "./VyberKodu";
import {
  useNovePredkontacie,
  usePridaniePredkontacie,
  type PridatPredkontaciu,
} from "./PridatPredkontaciuOkno";

export type { MoznostVyberu };

/** Predkontácie z číselníka ako voľby (názov ako hlavný text, kód a účty pod ním). */
export function moznostiKodov(m: MoznostKodu[], t: (s: string) => string = (s) => s): MoznostVyberu[] {
  return [...m.filter((k) => !k.mimoCiselnika), ...m.filter((k) => k.mimoCiselnika)].map((k) =>
    k.mimoCiselnika && !k.popis?.trim()
      ? // Kód z dokladov mimo číselníka: druhý riadok povie, odkiaľ sa vzal (a účty z „MD D“).
        { hodnota: k.kod, text: k.kod, popis: [k.ucty, t(TEXT_MIMO_CISELNIKA)].filter(Boolean).join(" · ") }
      : {
          hodnota: k.kod,
          text: k.popis?.trim() || k.kod,
          // Agenda Pohody kódu (Vydané faktúry, Interné doklady…) — predkontácia z inej agendy dá „Neviem“.
          popis:
            [k.popis?.trim() ? k.kod : null, k.ucty, agendaVoVybere(k.agenda) ? t(agendaVoVybere(k.agenda)!) : null]
              .filter(Boolean)
              .join(" · ") || null,
        },
  );
}

/** Zoznam volieb s hľadaním — v okne hromadnej akcie (bez tlačidla, rovno otvorený). */
export function ZoznamMoznosti({
  moznosti,
  hodnota,
  onVyber,
  prazdne,
  nazov,
  onPridat,
}: {
  moznosti: MoznostVyberu[];
  hodnota?: string | null;
  onVyber: (v: string) => void;
  /** Text voľby „bez hodnoty" (napr. „Nedefinované"); bez neho sa vyčistiť nedá. */
  prazdne?: string;
  /** Čo sa vyberá (preložené) — popis hľadania a zoznamu pre čítačku. */
  nazov?: string;
  /** „+ Pridať predkontáciu“ na konci zoznamu (okno otvára volajúci). */
  onPridat?: (text: string) => void;
}) {
  return (
    <ZoznamKodov
      moznosti={moznosti}
      hodnota={hodnota}
      onVyber={onVyber}
      prazdne={prazdne}
      nazov={nazov}
      onPridat={onPridat}
    />
  );
}

/** Voľby výberu doplnené o práve pridané predkontácie (navrch, bez zdvojenia). */
export function useSNovymiVolbami(moznosti: MoznostVyberu[], zapnute: boolean): MoznostVyberu[] {
  const nove = useNovePredkontacie();
  if (!zapnute || !nove.length) return moznosti;
  const zname = new Set(moznosti.map((m) => m.hodnota));
  const pridat = nove.filter((n) => !zname.has(n.kod));
  return pridat.length ? [...moznostiKodov(pridat), ...moznosti] : moznosti;
}

/**
 * Malý výber s hľadaním priamo v riadku zoznamu. Obsah sa vykreslí až po
 * otvorení — sto riadkov zoznamu drží len tlačidlá. Zamknutý doklad ukáže
 * zámok s dôvodom a hodnotu len na čítanie.
 */
export function VyberVRiadku({
  hodnota,
  moznosti,
  onVyber,
  zamok,
  ariaLabel,
  prazdne,
  nazovPrazdnej,
  pridatPredkontaciu,
}: {
  hodnota: string | null | undefined;
  moznosti: MoznostVyberu[];
  onVyber: (v: string) => void | Promise<void>;
  /** Dôvod zámku (preložený) — výber sa neotvorí. */
  zamok?: string | null;
  ariaLabel: string;
  /** Voľba na vyčistenie hodnoty. */
  prazdne?: string;
  /** Text tlačidla bez hodnoty. */
  nazovPrazdnej?: string;
  /**
   * Výber predkontácie: „+ Pridať predkontáciu“ na konci zoznamu. Stránka ho
   * dáva len človeku, ktorý smie upravovať číselník (useSmiePridatPredkontaciu
   * raz za stránku, nie v každom riadku).
   */
  pridatPredkontaciu?: PridatPredkontaciu;
}) {
  const volby = useSNovymiVolbami(moznosti, !!pridatPredkontaciu);
  const { pridat, okno } = usePridaniePredkontacie(
    pridatPredkontaciu,
    (kod) => void onVyber(kod),
    !!pridatPredkontaciu,
  );
  return (
    <>
    <VyberKodu
      vzhlad="riadok"
      hodnota={hodnota}
      moznosti={volby}
      onVyber={onVyber}
      zamok={zamok}
      ariaLabel={ariaLabel}
      prazdne={prazdne}
      nazovPrazdnej={nazovPrazdnej}
      onPridat={pridat}
    />
    {okno}
    </>
  );
}

/** Text predkontácie do bunky, keď sa nedá vyberať (číselník nie je). */
export function textKodu(kod: string | null | undefined, moznosti: MoznostKodu[]): string {
  if (!kod) return "—";
  const m = moznosti.find((x) => x.kod === kod);
  return m ? textMoznosti(m) : kod;
}
