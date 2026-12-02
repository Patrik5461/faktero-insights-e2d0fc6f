import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check, Copy } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n/useT";

/*
  Kopírovanie údaja jedným klikom (FAK-677).

  Patrik 2. 12. 2026: účtovník nechce označovať myšou a dávať Ctrl+C — pri
  každom zobrazenom údaji (názov firmy, IČO, IBAN, VS, suma, číslo dokladu…)
  má byť malá ikona, ktorá hodnotu skopíruje.

  - `<Kopirovatelne hodnota="…">obsah</Kopirovatelne>` — obalí zobrazený údaj
    a pridá za neho ikonu. Na počítači sa ikona ukáže pri prejdení myšou alebo
    pri fokuse klávesnicou, na dotykových zariadeniach je vidieť stále.
  - `<TlacidloKopirovat hodnota="…" />` — samotná ikona, keď obal nesedí
    do rozloženia (tabuľky, flex riadky).
  Prázdna hodnota (null, "", "—") ikonu nezobrazí.
*/

/** Skopíruje text do schránky; v starších webview padne späť na execCommand. */
export async function kopirujText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* skúsi sa náhradná cesta */
  }
  try {
    const pole = document.createElement("textarea");
    pole.value = text;
    pole.setAttribute("readonly", "");
    pole.style.position = "fixed";
    pole.style.opacity = "0";
    document.body.appendChild(pole);
    pole.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(pole);
    return ok;
  } catch {
    return false;
  }
}

/** Hodnota, ktorú má zmysel kopírovať (nie prázdna ani pomlčka). */
export function maHodnotu(hodnota: unknown): hodnota is string | number {
  if (hodnota === null || hodnota === undefined) return false;
  const s = String(hodnota).trim();
  return s !== "" && s !== "—" && s !== "-";
}

export function TlacidloKopirovat({
  hodnota,
  popis,
  className,
  vzdyViditelne = false,
}: {
  /** Čo sa skopíruje (napr. IBAN bez medzier, suma ako na doklade). */
  hodnota: string | number | null | undefined;
  /** Čo sa kopíruje — pre čítačku a bublinu, napr. „IČO“. */
  popis?: string;
  className?: string;
  /** Ikona viditeľná stále, nielen pri prejdení myšou. */
  vzdyViditelne?: boolean;
}) {
  const { t } = useT();
  const [hotovo, setHotovo] = useState(false);
  const casovac = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(casovac.current), []);
  if (!maHodnotu(hodnota)) return null;
  const text = String(hodnota).trim();
  const nazov = popis ? t("Kopírovať: {co}", { co: popis }) : t("Kopírovať");

  return (
    <button
      type="button"
      aria-label={nazov}
      title={nazov}
      data-kopirovat=""
      onClick={async (e) => {
        // Údaj býva v klikateľnom riadku (zoznam, odkaz) — klik nesmie otvoriť detail.
        e.preventDefault();
        e.stopPropagation();
        const ok = await kopirujText(text);
        if (ok) {
          setHotovo(true);
          clearTimeout(casovac.current);
          casovac.current = setTimeout(() => setHotovo(false), 1500);
          toast.success(popis ? t("Skopírované: {co}", { co: popis }) : t("Skopírované"), { duration: 1500 });
        } else toast.error(t("Skopírovať sa nepodarilo — označte text a stlačte Ctrl+C."));
      }}
      className={cn(
        "ml-1 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md align-middle text-muted-foreground transition",
        "hover:bg-secondary hover:text-foreground focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        // Myš: ikona až pri prejdení nad údajom. Dotyk (bez hover): vždy.
        !vzdyViditelne && "[@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover/kop:opacity-100 [@media(hover:hover)]:group-focus-within/kop:opacity-100",
        hotovo && "text-emerald-700 opacity-100 dark:text-emerald-400",
        className,
      )}
    >
      {hotovo ? <Check className="h-3.5 w-3.5" aria-hidden /> : <Copy className="h-3.5 w-3.5" aria-hidden />}
    </button>
  );
}

/**
 * Zobrazený údaj s ikonou kopírovania. `hodnota` je to, čo ide do schránky;
 * `children` to, čo sa zobrazí (keď chýba, zobrazí sa hodnota).
 */
export function Kopirovatelne({
  hodnota,
  popis,
  children,
  className,
}: {
  hodnota: string | number | null | undefined;
  popis?: string;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <span className={cn("group/kop inline-flex max-w-full min-w-0 items-center", className)}>
      <span className="min-w-0 break-words">{children ?? hodnota}</span>
      <TlacidloKopirovat hodnota={hodnota} popis={popis} />
    </span>
  );
}
