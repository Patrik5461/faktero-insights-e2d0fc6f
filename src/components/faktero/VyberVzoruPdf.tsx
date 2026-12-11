/*
  Výber vzoru faktúry pri tlači a stiahnutí PDF (Tony 11. 12. 2026).

  Predvolený vzor má firma v Nastaveniach → Vzhľad faktúry; tu sa dá pre
  jedno PDF (alebo jeden ZIP) zvoliť iný bez toho, aby sa predvolený zmenil.
  Predvolený vzor sa posiela ako `null` — server vtedy použije uložené PDF,
  iný vzor kreslí vždy nanovo do vlastného súboru (invoice-pdf.server.ts).
*/
import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Download, Eye, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { ResponsiveDialog } from "@/components/faktero/ResponsiveDialog";
import { Button } from "@/components/ui/button";
import { VZHLADY_FAKTURY, vzhladFaktury, type VzhladFaktury } from "@/lib/faktero/vzhlad-faktury";
import { useT } from "@/lib/i18n/useT";

/** Miniatúra vzoru (public/vzory-faktur, vyrobená z ozajstného PDF). */
export function obrazokVzoru(kod: VzhladFaktury) {
  return `/vzory-faktur/${kod}.webp`;
}

/** Predvolený vzor firmy (NULL v stĺpci = dnešný vzhľad „moderny“). */
export function usePredvolenyVzor(companyId: string | null | undefined): VzhladFaktury | null {
  const [vzor, setVzor] = useState<VzhladFaktury | null>(null);
  useEffect(() => {
    if (!companyId) return;
    let zive = true;
    supabase
      .from("companies")
      .select("invoice_vzhlad")
      .eq("id", companyId)
      .maybeSingle()
      .then(({ data }) => zive && setVzor(vzhladFaktury((data as any)?.invoice_vzhlad)));
    return () => {
      zive = false;
    };
  }, [companyId]);
  return vzor;
}

export function VyberVzoruPdf({
  open,
  onOpenChange,
  companyId,
  nadpis,
  popis,
  potvrdit,
  onPotvrdit,
  onNahlad,
  busy = false,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  companyId: string | null | undefined;
  nadpis?: string;
  popis?: string;
  /** Text hlavného tlačidla (predvolene „Stiahnuť PDF“). */
  potvrdit?: string;
  /** `vzor` je `null`, keď je zvolený predvolený vzor firmy. */
  onPotvrdit: (vzor: VzhladFaktury | null) => void;
  onNahlad?: (vzor: VzhladFaktury | null) => void;
  busy?: boolean;
}) {
  const { t } = useT();
  const predvoleny = usePredvolenyVzor(open ? companyId : null);
  const [zvoleny, setZvoleny] = useState<VzhladFaktury | null>(null);
  useEffect(() => {
    if (open) setZvoleny(predvoleny);
  }, [open, predvoleny]);
  const vybrany = zvoleny ?? predvoleny ?? "moderny";
  const naServer = vybrany === predvoleny ? null : vybrany;

  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      title={nadpis ?? t("PDF v inom vzore")}
      description={
        popis ??
        t("Vzor platí len pre toto PDF. Predvolený vzor firmy sa nezmení.")
      }
      className="sm:max-w-2xl"
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <Link
            to="/nastavenia/vzhlad-faktury"
            className="text-xs font-medium text-primary underline-offset-2 hover:underline"
          >
            {t("Zmeniť predvolený vzor")}
          </Link>
          <div className="flex flex-wrap gap-2">
            {onNahlad && (
              <Button type="button" variant="outline" disabled={busy} onClick={() => onNahlad(naServer)}>
                <Eye className="mr-1.5 h-4 w-4" aria-hidden />
                {t("Náhľad")}
              </Button>
            )}
            <Button type="button" disabled={busy} onClick={() => onPotvrdit(naServer)} data-vzor-potvrdit>
              {busy ? (
                <Loader2 className="mr-1.5 h-4 w-4 animate-spin" aria-hidden />
              ) : (
                <Download className="mr-1.5 h-4 w-4" aria-hidden />
              )}
              {potvrdit ?? t("Stiahnuť PDF")}
            </Button>
          </div>
        </div>
      }
    >
      <div role="radiogroup" aria-label={t("Vzor faktúry")} className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {VZHLADY_FAKTURY.map((v) => {
          const aktivny = v.kod === vybrany;
          return (
            <button
              key={v.kod}
              type="button"
              role="radio"
              aria-checked={aktivny}
              data-vzor={v.kod}
              onClick={() => setZvoleny(v.kod)}
              className={`flex min-w-0 flex-col gap-1 rounded-lg border p-1.5 text-left transition-colors ${
                aktivny ? "border-primary ring-2 ring-primary/30" : "border-border hover:border-primary/50"
              }`}
            >
              <img
                src={obrazokVzoru(v.kod)}
                alt=""
                loading="lazy"
                className="aspect-[210/297] w-full rounded border border-border bg-white object-cover object-top"
              />
              <span className="truncate text-xs font-semibold">{t(v.nazov)}</span>
              {v.kod === predvoleny && (
                <span className="text-[10px] font-medium text-muted-foreground">{t("Predvolený")}</span>
              )}
            </button>
          );
        })}
      </div>
    </ResponsiveDialog>
  );
}

/*
  Nenápadný výber vzoru PDF v okne „Odoslať e-mailom“ (Tony 11. 12. 2026).
  Predvyplnený predvoleným vzorom firmy; iný vzor platí len pre prílohu tohto
  e-mailu (server ho kreslí do vlastného súboru ako jednorazové PDF).
  `hodnota` aj `onChange` majú `null` pre predvolený vzor — taký sa na server
  neposiela a príloha ide z uloženého PDF ako doteraz.
*/
export function VzorPdfVolba({
  companyId,
  hodnota,
  onChange,
}: {
  companyId: string | null | undefined;
  hodnota: VzhladFaktury | null;
  onChange: (vzor: VzhladFaktury | null) => void;
}) {
  const { t } = useT();
  const predvoleny = usePredvolenyVzor(companyId);
  const vybrany = hodnota ?? predvoleny ?? "moderny";
  const iny = hodnota !== null && hodnota !== predvoleny;
  return (
    <div className="flex items-center gap-3 text-sm" data-vzor-email>
      <img
        src={obrazokVzoru(vybrany)}
        alt=""
        className="h-14 w-10 shrink-0 rounded border border-border bg-white object-cover object-top"
      />
      <label className="block min-w-0 flex-1">
        <span className="font-medium">{t("Vzor PDF")}</span>
        <select
          value={vybrany}
          onChange={(e) => {
            const v = vzhladFaktury(e.target.value);
            onChange(v === predvoleny ? null : v);
          }}
          className="mt-1 w-full min-w-0 rounded-md border border-input bg-background px-3 py-2 text-sm"
        >
          {VZHLADY_FAKTURY.map((v) => (
            <option key={v.kod} value={v.kod}>
              {v.kod === predvoleny ? `${t(v.nazov)} (${t("predvolený")})` : t(v.nazov)}
            </option>
          ))}
        </select>
        {iny && (
          <span className="mt-1 block text-xs text-muted-foreground">
            {t("Vzor platí len pre tento e-mail. Predvolený vzor firmy sa nezmení.")}
          </span>
        )}
      </label>
    </div>
  );
}
