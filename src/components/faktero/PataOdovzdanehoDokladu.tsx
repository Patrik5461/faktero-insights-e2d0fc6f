import { useState, type ReactNode } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Download, Undo2 } from "lucide-react";
import { useT } from "@/lib/i18n/useT";
import { exportPrijatychPohodaFn } from "@/lib/faktero/vratenie.functions";
import { exportExpensesZipFn } from "@/lib/faktero/expenses.functions";
import { exportSPotvrdenim } from "@/lib/faktero/export-potvrdenie";
import { toastNeodovzdane } from "./NeodovzdaneDoklady";
import { TLACIDLO_DRUHE } from "./KompaktnyDetail";
import { OpravitZauctovanie } from "./OdovzdanieDokladu";
import type { DruhDokladuOdovzdania } from "@/lib/faktero/stav-odovzdania";

/*
  Pätička kompaktného panelu pri doklade odovzdanom do Pohody — jedna pre
  vystavené faktúry, prijaté faktúry (aj daňové doklady a zálohové) aj bločky
  (Timotea 15. 12.: „pre faktúry, bločky, daňové doklady, zálohové faktúry
  musíš mať takéto veci nastavené rovnako“):

    [ Vrátiť z Pohody (opraviť) ]          ← veľké tlačidlo
    Opraviť zaúčtovanie · Stiahnuť XML znova

  Vrátenie aj stiahnutie robí volajúci (každý druh má vlastnú server
  funkciu); tu je len jednotný vzhľad a poradie.
*/

const ODKAZ = "inline-flex items-center gap-1 text-xs text-primary hover:underline disabled:opacity-60";

export function PataOdovzdanehoDokladu({
  row,
  druh,
  program,
  busy,
  onVratit,
  onStiahniXml,
  bezOpravy,
  onZmena,
  children,
}: {
  row: any;
  druh: DruhDokladuOdovzdania;
  /** Iný program než Pohoda (Money, Omega…) — null = Pohoda. */
  program: string | null | undefined;
  busy?: boolean;
  onVratit: () => void | Promise<unknown>;
  /** „Stiahnuť XML znova“ — len pri doklade, ktorý odišiel do Pohody. */
  onStiahniXml?: () => void | Promise<unknown>;
  /** Doklad, ktorý sa neúčtuje (zálohová faktúra) — bez „Opraviť zaúčtovanie“. */
  bezOpravy?: boolean;
  /** Po „Opraviť zaúčtovanie“ — prenačítanie dokladu. */
  onZmena: () => void;
  /** Ďalšie odkazy do riadku (napr. „Vytvoriť pravidlo“). */
  children?: ReactNode;
}) {
  const { t } = useT();
  const [pracujem, setPracujem] = useState(false);
  const zaneprazdneny = Boolean(busy) || pracujem;
  async function spusti(f: () => void | Promise<unknown>) {
    setPracujem(true);
    try {
      await f();
    } finally {
      setPracujem(false);
    }
  }
  return (
    <>
      <button
        type="button"
        onClick={() => void spusti(onVratit)}
        disabled={zaneprazdneny}
        className={TLACIDLO_DRUHE}
        data-vratit-z-pohody=""
      >
        <Undo2 className="h-4 w-4" />
        {program ? t("Vrátiť z účtovníctva (opraviť)") : t("Vrátiť z Pohody (opraviť)")}
      </button>
      <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1">
        {bezOpravy ? null : (
          <OpravitZauctovanie row={row} druh={druh} onZmena={onZmena} className={ODKAZ} />
        )}
        {program || !onStiahniXml ? null : (
          <button
            type="button"
            onClick={() => void spusti(onStiahniXml)}
            disabled={zaneprazdneny}
            className={ODKAZ}
          >
            <Download className="h-3.5 w-3.5" /> {t("Stiahnuť XML znova")}
          </button>
        )}
        {children}
      </div>
    </>
  );
}

function stiahni(obsah: string, nazov: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([obsah], { type: "text/xml;charset=utf-8" }));
  a.download = nazov;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/**
 * XML odovzdaného dokladu znova (bez označenia ako odovzdaný) — prijatá
 * faktúra cez `exportPrijatychPohodaFn`, bloček cez `exportExpensesZipFn`
 * vo formáte `xml`. Rovnaké ako „Stiahnuť XML znova“ pri prijatej faktúre.
 */
export function useStiahnutXmlZnova() {
  const { t } = useT();
  const prijate = useServerFn(exportPrijatychPohodaFn);
  const blocky = useServerFn(exportExpensesZipFn);
  return async function stiahnutXmlZnova(druh: "prijata" | "doklad", companyId: string, id: string) {
    try {
      if (druh === "prijata") {
        const r = await exportSPotvrdenim(
          (potvrdene) =>
            prijate({
              data: { company_id: companyId, ids: [id], oznacit: false, potvrdene_varovania: potvrdene },
            }),
          t,
        );
        if (!r) return;
        stiahni(r.xml, r.fileName);
        toast.success(t("XML stiahnuté"));
        toastNeodovzdane(t, r.preskocene);
        return;
      }
      const r = await exportSPotvrdenim(
        (potvrdene) =>
          blocky({
            data: {
              company_id: companyId,
              ids: [id],
              mark_exported: false,
              format: "xml",
              potvrdene_varovania: potvrdene,
            },
          }),
        t,
      );
      if (!r) return;
      for (const f of (r as any).subory ?? []) stiahni(f.xml, f.fileName);
      toast.success(t("XML stiahnuté"));
      toastNeodovzdane(t, (r as any).preskocene);
    } catch (e: any) {
      toast.error(t(e?.message ?? "Nepodarilo sa"));
    }
  };
}
