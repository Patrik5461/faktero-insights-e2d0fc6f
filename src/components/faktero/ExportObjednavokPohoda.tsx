/*
  „Export do Pohody“ v zozname objednávok — XML `ord:order` na ručný import
  do POHODY (Súbor → Dátová komunikácia → XML import/export).

  Bez `ids` idú všetky objednávky okrem rozpracovaných a zrušených; s `ids`
  vybrané (okrem zrušených). Stiahnutie sa po skončení predplatného nestráži.
*/
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { FileDown } from "lucide-react";
import { toast } from "sonner";
import { useT } from "@/lib/i18n/useT";
import { exportObjednavokPohodaFn } from "@/lib/faktero/objednavky-doklad.functions";
import { stiahniBajty } from "@/lib/faktero/cennik-data";

export function ExportObjednavokPohoda({
  companyId,
  druh,
  ids,
}: {
  companyId: string | null | undefined;
  druh: "prijata" | "vydana";
  ids?: string[];
}) {
  const { t } = useT();
  const exportuj = useServerFn(exportObjednavokPohodaFn);
  const [busy, setBusy] = useState(false);

  async function klik() {
    if (!companyId) return;
    setBusy(true);
    try {
      const r = await exportuj({ data: { company_id: companyId, druh, ids } });
      if (!r.xml || !r.nazov) {
        toast.info(t("Žiadna objednávka na export — rozpracované a zrušené sa do Pohody neposielajú."));
        return;
      }
      stiahniBajty(r.nazov, r.xml, "application/xml;charset=utf-8");
      toast.success(t("Objednávky do Pohody: {n}", { n: r.pocet }));
    } catch (e: any) {
      toast.error(e?.message ? t(e.message) : t("Export sa nepodaril"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <button
      type="button"
      onClick={klik}
      disabled={busy || !companyId}
      title={t("XML pre import do POHODY (Súbor → Dátová komunikácia → XML import/export)")}
      className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-3 py-2 text-sm font-medium hover:bg-secondary disabled:opacity-60"
    >
      <FileDown className="h-4 w-4" /> {busy ? t("Exportujem…") : t("Export do Pohody")}
    </button>
  );
}
