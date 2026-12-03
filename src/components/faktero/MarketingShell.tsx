import { useEffect } from "react";
import { LandingNav } from "@/components/landing/Nav";
import { Pata } from "@/components/landing/Pata";
import { PublicSupportWidget } from "./PublicSupportWidget";
import { nacitajMotiv, nasadMotiv } from "@/lib/faktero/motiv";
import { cn } from "@/lib/utils";

/**
 * Obal podstránok verejného webu — rovnaká horná lišta, päta, písmo (Geist),
 * farby a motív ako úvodná stránka (`src/routes/index.tsx`).
 *
 * Koreň má triedy `lm lm-web`: `.lm` nesie tokeny landingu, `.lm-web` na ne
 * prevedie aj tokeny appky (bg-card, text-muted-foreground …), takže obsah
 * písaný triedami appky nevyzerá ako cudzí. Stavebné kúsky obsahu sú
 * v `@/components/landing/web`.
 *
 * Motív: verejný web je bez výslovnej voľby tmavý (`motivStranky`). Pri
 * príchode z appky bez reloadu ho treba nasadiť znova a pri odchode vrátiť
 * ten, ktorý platí pre ďalšiu stránku (adresa sa mení až pred odpojením —
 * preto timeout).
 */
export function MarketingShell({
  children,
  className,
}: {
  children: React.ReactNode;
  /** Triedy koreňa (výnimočne, napr. vlastné pozadie stránky). */
  className?: string;
}) {
  useEffect(() => {
    nasadMotiv(nacitajMotiv());
    return () => {
      setTimeout(() => nasadMotiv(nacitajMotiv()), 0);
    };
  }, []);
  return (
    <>
      <div className={cn("lm lm-web min-h-screen overflow-x-clip", className)}>
        <LandingNav />
        <main id="obsah" tabIndex={-1} className="outline-none">
          {children}
        </main>
        <Pata />
      </div>
      {/* Widget podpory mimo `.lm`, nech si drží vzhľad appky (ako na úvode). */}
      <PublicSupportWidget />
    </>
  );
}
