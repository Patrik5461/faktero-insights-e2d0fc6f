/*
  Náhľad dokumentu pred odoslaním: čitateľné zhrnutie (od volajúceho)
  a rozbaliteľné XML s kopírovaním a stiahnutím. XML môže obsahovať rodné
  čísla — ukazuje sa len oprávnenému (server prístup zapísal do auditu).
*/
import { useState, type ReactNode } from "react";
import { ChevronDown, ChevronRight, Copy, Download } from "lucide-react";
import { toast } from "sonner";
import { useT } from "@/lib/i18n/useT";
import { tlacidloObrys } from "./spolocne";

export function stiahniText(obsah: string, nazov: string, typ = "application/xml") {
  const blob = new Blob([obsah], { type: `${typ};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nazov;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function NahladXml({
  xml,
  nazovSuboru = "dokument.xml",
  children,
  otvorene: predvoleneOtvorene = false,
}: {
  xml: string;
  nazovSuboru?: string;
  /** Čitateľné zhrnutie nad XML. */
  children?: ReactNode;
  otvorene?: boolean;
}) {
  const { t } = useT();
  const [otvorene, setOtvorene] = useState(predvoleneOtvorene);

  async function kopirovat() {
    try {
      await navigator.clipboard.writeText(xml);
      toast.success(t("XML je skopírované."));
    } catch {
      toast.error(t("Kopírovanie prehliadač nepovolil — XML si stiahnite."));
    }
  }

  return (
    <div className="space-y-3">
      {children}
      {xml ? (
        <div className="rounded-lg border border-border">
          <div className="flex flex-wrap items-center gap-2 px-3 py-2">
            <button
              type="button"
              onClick={() => setOtvorene((o) => !o)}
              aria-expanded={otvorene}
              className="inline-flex min-w-0 items-center gap-1.5 text-sm font-semibold hover:text-primary"
            >
              {otvorene ? (
                <ChevronDown className="h-4 w-4" />
              ) : (
                <ChevronRight className="h-4 w-4" />
              )}
              {otvorene ? t("Skryť XML") : t("Zobraziť XML")}
            </button>
            <span className="text-xs text-muted-foreground">
              {t("{n} kB", {
                n: Math.max(1, Math.round(new TextEncoder().encode(xml).length / 1024)),
              })}
            </span>
            <div className="ml-auto flex flex-wrap gap-2">
              <button
                type="button"
                className={`${tlacidloObrys} px-2.5 py-1.5 text-xs`}
                onClick={kopirovat}
              >
                <Copy className="h-3.5 w-3.5" /> {t("Kopírovať")}
              </button>
              <button
                type="button"
                className={`${tlacidloObrys} px-2.5 py-1.5 text-xs`}
                onClick={() => stiahniText(xml, nazovSuboru)}
              >
                <Download className="h-3.5 w-3.5" /> {t("Stiahnuť")}
              </button>
            </div>
          </div>
          {otvorene && (
            <pre className="max-h-96 overflow-auto border-t border-border bg-muted/30 p-3 text-xs leading-relaxed">
              <code>{xml}</code>
            </pre>
          )}
        </div>
      ) : null}
    </div>
  );
}
