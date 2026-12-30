import { X } from "lucide-react";
import { useT } from "@/lib/i18n/useT";

/** Miniatúry obrázkov vložených nad pole správy Faktero AI — s krížikom na odobratie. */
export function AiPrilozeneObrazky({
  nahlady,
  onOdober,
  spracuvam,
}: {
  nahlady: string[];
  onOdober: (index: number) => void;
  /** Ešte sa spracúva ďalší obrázok (zmenšenie v prehliadači). */
  spracuvam?: boolean;
}) {
  const { t } = useT();
  if (nahlady.length === 0 && !spracuvam) return null;
  return (
    <div
      className="flex flex-wrap gap-2 px-2 pt-2"
      data-ai-obrazky=""
      aria-label={t("Vložené obrázky")}
      role="list"
    >
      {nahlady.map((src, i) => (
        <div
          key={`${i}-${src.length}`}
          role="listitem"
          className="relative h-14 w-14 shrink-0 overflow-hidden rounded-lg border border-border bg-background"
        >
          <img src={src} alt={t("Vložený obrázok")} className="h-full w-full object-cover" />
          <button
            type="button"
            onClick={() => onOdober(i)}
            aria-label={t("Odobrať obrázok")}
            title={t("Odobrať obrázok")}
            className="absolute right-0.5 top-0.5 grid h-5 w-5 place-items-center rounded-full bg-foreground/80 text-background shadow hover:bg-foreground"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      ))}
      {spracuvam && (
        <div className="h-14 w-14 shrink-0 animate-pulse rounded-lg border border-dashed border-border bg-muted" />
      )}
    </div>
  );
}

/** Miniatúry v odoslanej správe v histórii rozhovoru. */
export function AiObrazkySpravy({ nahlady }: { nahlady: string[] }) {
  const { t } = useT();
  if (nahlady.length === 0) return null;
  return (
    <div className="mb-1.5 flex flex-wrap justify-end gap-1.5">
      {nahlady.map((src, i) => (
        <img
          key={i}
          src={src}
          alt={t("Vložený obrázok")}
          className="h-16 w-16 rounded-lg border border-primary-foreground/30 bg-background object-cover"
        />
      ))}
    </div>
  );
}
