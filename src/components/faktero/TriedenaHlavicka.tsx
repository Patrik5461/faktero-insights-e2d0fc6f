import { useMemo, type ReactNode } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import { useT } from "@/lib/i18n/useT";
import type { ListFilters } from "@/hooks/useListFilters";
import {
  dalsieZoradenie,
  stavStlpca,
  zoradRiadky,
  type MapaTriedenia,
} from "@/lib/faktero/triedenie-zoznamu";

/**
 * Hlavička stĺpca, ktorá zoznam triedi (FAK-690): klik = vzostupne, ďalší =
 * zostupne, tretí = predvolené poradie. Stav je `?sort=` v adrese — ten istý,
 * ktorý mení rozbaľovací výber „Zoradenie“ v toolbare, takže sa nerozídu.
 *
 * Kreslí celé `<th>` (kvôli `aria-sort`); obsah je `<button>`, ide teda
 * klávesnicou a má viditeľné zameranie. Šípka ↑/↓ pri aktívnom stĺpci,
 * pri ostatných jemná ↕ len pri prejdení myšou alebo zameraní.
 */
export function TriedenaHlavicka({
  lf,
  stlpec,
  children,
  className = "",
  zarovnanie = "left",
  title,
}: {
  lf: Pick<ListFilters, "sort" | "predvoleneZoradenie" | "setSort">;
  /** Kľúč stĺpca v adrese — meno stĺpca v databáze (alebo kľúč z mapy triedenia). */
  stlpec: string;
  children: ReactNode;
  className?: string;
  /** Pri stĺpcoch zarovnaných doprava (sumy) je šípka vľavo od textu. */
  zarovnanie?: "left" | "right";
  title?: string;
}) {
  const { t } = useT();
  const stav = stavStlpca(lf.sort, stlpec);
  const Ikona = stav === "asc" ? ArrowUp : stav === "desc" ? ArrowDown : ArrowUpDown;
  const nazov = typeof children === "string" ? children : stlpec;
  const napoveda =
    stav === "asc"
      ? t("Zoradené vzostupne — kliknutím zostupne")
      : stav === "desc"
        ? t("Zoradené zostupne — kliknutím zmeníte")
        : t("Zoradiť podľa: {stlpec}", { stlpec: nazov });
  return (
    <th
      aria-sort={stav === "asc" ? "ascending" : stav === "desc" ? "descending" : "none"}
      className={className}
      title={title}
    >
      <button
        type="button"
        data-triedena-hlavicka={stlpec}
        onClick={() => lf.setSort(dalsieZoradenie(lf.sort, stlpec, lf.predvoleneZoradenie))}
        title={napoveda}
        className={`group -mx-1 inline-flex items-center gap-1 whitespace-nowrap rounded px-1 font-semibold outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 ${
          zarovnanie === "right" ? "flex-row-reverse" : ""
        } ${stav ? "text-foreground" : ""}`}
      >
        {children}
        <Ikona
          aria-hidden
          className={`h-3.5 w-3.5 shrink-0 transition-opacity ${
            stav ? "opacity-100" : "opacity-0 group-hover:opacity-60 group-focus-visible:opacity-60"
          }`}
        />
      </button>
    </th>
  );
}

/**
 * Zoznam načítaný celý (po tisícke) zoradený podľa `?sort=` — triedi sa celý
 * výber, až potom ho `useStrankovanie` krája na strany. Bez zoradenia v adrese
 * ostáva poradie z databázy.
 */
export function useTriedenieZoznamu<T>(
  riadky: T[],
  lf: Pick<ListFilters, "sortZAdresy">,
  mapa: MapaTriedenia<T>,
  /** Čo okrem riadkov mení hodnoty v mape (napr. načítané úhrady). */
  zavislosti: unknown[] = [],
): T[] {
  const z = lf.sortZAdresy;
  return useMemo(
    () => zoradRiadky(riadky, z, mapa),
    // Mapa sa pri každom prekreslení vytvára znova — rozhodujú `zavislosti`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [riadky, z?.column, z?.ascending, ...zavislosti],
  );
}
