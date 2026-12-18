/*
  „Vydať tovar (dodací list)“ v detaile prijatej objednávky (ako v POHODE
  Prijaté objednávky → Dodací list). Okno s množstvami (predvolene zvyšok
  nevydaného), dátumom, poznámkou a voľbou cien; po vystavení sa hneď ponúkne
  PDF. Výdaj zo skladu, číslo DL… a limity robí databáza (vystav_dodaci_list).
*/
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { PackageCheck } from "lucide-react";
import { toast } from "sonner";
import { SekundarnaAkcia } from "@/components/faktero/DocumentDetailHeader";
import { useZatvorNaEscape } from "@/hooks/useZatvorNaEscape";
import { useT } from "@/lib/i18n/useT";
import { lokalJazyka } from "@/lib/i18n/jazyk";
import { formatujMnozstvo } from "@/lib/faktero/mena";
import {
  overVyberDodaciehoListu,
  polozkyNaDodaciList,
  type PolozkaNaVydanie,
} from "@/lib/faktero/dodaci-list";
import {
  pdfDodaciehoListuFn,
  predvolbaDodaciehoListuFn,
  vystavDodaciListFn,
} from "@/lib/faktero/dodacie-listy.functions";

function dnes(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function VydatTovarZObjednavky({
  companyId,
  salesOrderId,
  polozky,
  onVystavene,
}: {
  companyId: string;
  salesOrderId: string;
  polozky: PolozkaNaVydanie[];
  onVystavene: () => void;
}) {
  const { t, jazyk } = useT();
  const vystav = useServerFn(vystavDodaciListFn);
  const predvolba = useServerFn(predvolbaDodaciehoListuFn);
  const pdf = useServerFn(pdfDodaciehoListuFn);
  const [okno, setOkno] = useState(false);
  const [busy, setBusy] = useState(false);
  const [riadky, setRiadky] = useState(() => polozkyNaDodaciList(polozky));
  const [datum, setDatum] = useState(dnes);
  const [poznamka, setPoznamka] = useState("");
  const [sCenami, setSCenami] = useState(false);
  const [predvoleneCeny, setPredvoleneCeny] = useState(false);
  const [zapamatat, setZapamatat] = useState(false);
  useZatvorNaEscape(okno ? () => setOkno(false) : null);

  const nadpis = t("Vydať tovar (dodací list)");
  const nieJeCo = polozkyNaDodaciList(polozky).length === 0;

  async function otvor() {
    setRiadky(polozkyNaDodaciList(polozky));
    setDatum(dnes());
    setPoznamka("");
    setZapamatat(false);
    setOkno(true);
    try {
      const p = await predvolba({ data: { company_id: companyId } });
      setSCenami(p.s_cenami);
      setPredvoleneCeny(p.s_cenami);
    } catch {
      /* predvolene bez cien */
    }
  }

  async function potvrd() {
    const v = overVyberDodaciehoListu(riadky);
    if ("chyba" in v) {
      toast.error(v.nazov ? `${v.nazov}: ${t(v.chyba)}` : t(v.chyba));
      return;
    }
    setBusy(true);
    try {
      const r = await vystav({
        data: {
          company_id: companyId,
          sales_order_id: salesOrderId,
          polozky: v.polozky,
          datum,
          s_cenami: sCenami,
          poznamka: poznamka.trim() || null,
          zapamatat_ceny: zapamatat && sCenami !== predvoleneCeny,
        },
      });
      toast.success(t("Dodací list {cislo} vystavený, tovar je vydaný zo skladu.", { cislo: r.cislo }));
      if (r.upozornenie) toast.warning(t(r.upozornenie));
      setOkno(false);
      onVystavene();
      try {
        const p = await pdf({ data: { company_id: companyId, id: r.id } });
        window.open(p.signedUrl, "_blank");
      } catch {
        /* PDF sa dá stiahnuť aj zo zoznamu dodacích listov */
      }
    } catch (e: any) {
      toast.error(e?.message ? t(e.message) : t("Dodací list sa nepodarilo vystaviť."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <SekundarnaAkcia
        ikona={PackageCheck}
        label={nadpis}
        title={nieJeCo ? t("Všetok tovar z objednávky je už vydaný.") : nadpis}
        onClick={otvor}
        disabled={nieJeCo || busy}
      />
      {okno && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          onClick={() => setOkno(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={nadpis}
            className="max-h-[calc(100dvh-2rem)] w-full max-w-xl space-y-3 overflow-y-auto rounded-xl border border-border bg-card p-5"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-lg font-semibold">{nadpis}</h3>
            <p className="text-sm text-muted-foreground">
              {t("Tovar sa vydá zo skladu výdajkou a zníži sa rezervácia objednávky. Faktúra z objednávky ho potom druhýkrát nevydá.")}
            </p>
            <ul className="divide-y divide-border rounded-lg border border-border text-sm">
              {riadky.map((r, i) => (
                <li key={r.sales_order_item_id} className="flex min-w-0 flex-wrap items-center gap-3 px-3 py-2">
                  <div className="min-w-0 flex-1">
                    <div className="break-words font-medium">{r.name}</div>
                    <div className="text-xs text-muted-foreground">
                      {t("Zostáva vydať")} {formatujMnozstvo(r.zostava, lokalJazyka(jazyk))} {r.unit}
                    </div>
                  </div>
                  <label className="flex items-center gap-2">
                    <span className="sr-only">{t("Množstvo")}</span>
                    <input
                      type="number"
                      inputMode="decimal"
                      min={0}
                      max={r.zostava}
                      step="any"
                      value={String(r.quantity)}
                      onChange={(e) => {
                        const q = e.target.value === "" ? 0 : Number(e.target.value);
                        setRiadky((rs) => rs.map((x, j) => (j === i ? { ...x, quantity: q } : x)));
                      }}
                      className="w-24 rounded-md border border-input bg-background px-2 py-1.5 text-right text-sm tabular-nums"
                    />
                    <span className="w-8 text-xs text-muted-foreground">{r.unit}</span>
                  </label>
                </li>
              ))}
            </ul>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-sm">
                <span className="font-medium">{t("Dátum vydania tovaru")}</span>
                <input
                  type="date"
                  value={datum}
                  onChange={(e) => setDatum(e.target.value)}
                  className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                />
              </label>
              <div className="space-y-1 text-sm">
                <label className="flex items-center gap-2 pt-6">
                  <input type="checkbox" checked={sCenami} onChange={(e) => setSCenami(e.target.checked)} />
                  {t("Ceny na dodacom liste")}
                </label>
                {sCenami !== predvoleneCeny && (
                  <label className="flex items-center gap-2 text-xs text-muted-foreground">
                    <input type="checkbox" checked={zapamatat} onChange={(e) => setZapamatat(e.target.checked)} />
                    {t("Nastaviť ako predvolené pre firmu")}
                  </label>
                )}
              </div>
            </div>
            <label className="block text-sm">
              <span className="font-medium">{t("Poznámka")}</span>
              <textarea
                rows={2}
                value={poznamka}
                onChange={(e) => setPoznamka(e.target.value)}
                className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              />
            </label>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setOkno(false)}
                className="rounded-md border border-border px-3 py-2 text-sm"
              >
                {t("Zrušiť")}
              </button>
              <button
                type="button"
                onClick={potvrd}
                disabled={busy}
                className="rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground disabled:opacity-60"
              >
                {busy ? t("Vystavujem…") : t("Vydať a vystaviť dodací list")}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
