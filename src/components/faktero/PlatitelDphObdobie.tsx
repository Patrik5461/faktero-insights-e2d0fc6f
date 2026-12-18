import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { vsetkoAkoData } from "@/lib/faktero/strankovanie";
import { dnesBratislava } from "@/lib/faktero/datum-vystavenia";
import { krajinaDane } from "@/lib/faktero/vat-rates";
import { domacaMena } from "@/lib/faktero/kurzy";
import {
  prehladSpatnejRegistracie,
  ukazatPanelSpatnejRegistracie,
  type DokladNapravy,
  type PrehladSpatnejRegistracie,
  type SucetNapravy,
} from "@/lib/faktero/spatna-registracia";
import { useT } from "@/lib/i18n/useT";

type Firma = {
  id: string;
  country?: string | null;
  vat_payer?: boolean | null;
  vat_payer_od?: string | null;
  vat_payer_do?: string | null;
};

/**
 * „Platiteľ DPH od“ / „do“ pri postavení k DPH (Nastavenia → Firma).
 *
 * Prázdne = ako doteraz: dnešné postavenie platí pre všetky doklady. Vyplnené
 * rozhoduje podľa DUZP dokladu (`platitelKuDnu` v `dph-rezim.ts`). Prázdny
 * dátum sa ukladá ako `null` — `""` by dátumový stĺpec odmietol.
 */
export function PlatitelDphObdobie({
  firma,
  onZmena,
}: {
  firma: Firma;
  onZmena: (zmena: { vat_payer_od?: string | null; vat_payer_do?: string | null }) => void;
}) {
  const { t } = useT();
  const platitel = Boolean(firma.vat_payer);
  const od = String(firma.vat_payer_od ?? "").slice(0, 10);
  const doDna = String(firma.vat_payer_do ?? "").slice(0, 10);
  const zle = Boolean(od && doDna && od > doDna);
  const pole = (
    kluc: "vat_payer_od" | "vat_payer_do",
    hodnota: string,
    nadpis: string,
    popis: string,
  ) => (
    <label className="block">
      <span className="text-sm font-semibold">{nadpis}</span>
      <input
        type="date"
        value={hodnota}
        onChange={(e) => onZmena({ [kluc]: e.target.value || null })}
        className="input mt-1"
      />
      <span className="mt-1 block text-xs text-muted-foreground">{popis}</span>
    </label>
  );

  return (
    <div className="grid gap-4 sm:col-span-2 sm:grid-cols-2">
      {(platitel || od) &&
        pole(
          "vat_payer_od",
          od,
          t("Platiteľ DPH od"),
          t(
            "Nepovinné. Deň registrácie, aj spätnej. Doklady s dátumom dodania pred týmto dňom sú doklady neplatiteľa (bez DPH). Prázdne = platiteľ pre všetky doklady.",
          ),
        )}
      {!platitel &&
        pole(
          "vat_payer_do",
          doDna,
          t("Platiteľ DPH do"),
          t(
            "Nepovinné. Posledný deň platiteľstva pri zrušení registrácie. Doklady s dátumom dodania do tohto dňa vrátane sú doklady platiteľa (s DPH).",
          ),
        )}
      {zle && (
        <p className="text-xs text-destructive sm:col-span-2">
          {t("Dátum „Platiteľ DPH od“ musí byť pred dátumom „Platiteľ DPH do“.")}
        </p>
      )}
      <PanelSpatnejRegistracie firma={firma} />
    </div>
  );
}

/**
 * „Doklady z obdobia spätnej registrácie“ — len prehľad s odkazmi, nič sa
 * samo nemení. Ukáže sa platiteľovi s „Platiteľ DPH od“ v minulosti.
 */
function PanelSpatnejRegistracie({ firma }: { firma: Firma }) {
  const { t } = useT();
  const dnes = dnesBratislava();
  const od = String(firma.vat_payer_od ?? "").slice(0, 10);
  const ukazat = ukazatPanelSpatnejRegistracie(firma, dnes);
  const mena = domacaMena(firma.country);
  const cz = krajinaDane(firma.country) === "CZ";
  const [stav, setStav] = useState<
    { nacitava: true } | { nacitava: false; prehlad: PrehladSpatnejRegistracie } | { chyba: string }
  >({ nacitava: true });

  useEffect(() => {
    if (!ukazat) return;
    let zrusene = false;
    setStav({ nacitava: true });
    (async () => {
      // Hrubý výber podľa oboch dátumov; presne podľa DUZP rozhodne `prehladSpatnejRegistracie`.
      const podlaDatumu = `delivery_date.gte.${od},issue_date.gte.${od}`;
      const [vystavene, prijate, blocky] = await Promise.all([
        vsetkoAkoData((zac, kon) =>
          supabase
            .from("invoices")
            .select(
              "id, invoice_number, type, status, issue_date, delivery_date, customer_name, currency, subtotal, vat_total, reverse_charge, oss, deleted_at",
            )
            .eq("company_id", firma.id)
            .is("deleted_at", null)
            .or(podlaDatumu)
            .order("id")
            .range(zac, kon),
        ),
        vsetkoAkoData((zac, kon) =>
          supabase
            .from("purchase_invoices")
            .select(
              "id, invoice_number, type, status, issue_date, delivery_date, supplier_name, currency, amount_without_vat, vat_amount, odpocet, reverse_charge, dph_rezim, deleted_at",
            )
            .eq("company_id", firma.id)
            .is("deleted_at", null)
            .or(podlaDatumu)
            .order("id")
            .range(zac, kon),
        ),
        vsetkoAkoData((zac, kon) =>
          supabase
            .from("expense_documents")
            .select("id, document_number, status, issue_date, supplier_name, currency, net_amount, vat_amount, odpocet")
            .eq("company_id", firma.id)
            .gte("issue_date", od)
            .order("id")
            .range(zac, kon),
        ),
      ]);
      if (zrusene) return;
      setStav({
        nacitava: false,
        prehlad: prehladSpatnejRegistracie(
          od,
          dnes,
          { vystavene: vystavene.data ?? [], prijate: prijate.data ?? [], blocky: blocky.data ?? [] },
          mena,
        ),
      });
    })().catch((e) => !zrusene && setStav({ chyba: String(e?.message ?? e) }));
    return () => {
      zrusene = true;
    };
  }, [ukazat, od, firma.id, dnes, mena]);

  if (!ukazat) return null;

  const suma = (n: number, m: string) =>
    `${n.toLocaleString("sk-SK", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${m}`;
  const sucty = (s: SucetNapravy[], sDph: boolean) =>
    s
      .map((x) =>
        sDph
          ? t("{n} dokl., základ {zaklad}, DPH {dph}", {
              n: x.pocet,
              zaklad: suma(x.zaklad, x.mena),
              dph: suma(x.dph, x.mena),
            })
          : t("{n} dokl., základ {zaklad}", { n: x.pocet, zaklad: suma(x.zaklad, x.mena) }),
      )
      .join(" · ");

  const odkaz = (d: DokladNapravy) => {
    const text = d.cislo || d.partner || t("bez čísla");
    if (d.druh === "vystavena")
      return (
        <Link to="/faktury/$id" params={{ id: d.id }} className="text-primary underline">
          {text}
        </Link>
      );
    if (d.druh === "prijata")
      return (
        <Link to="/prijate-faktury/$id" params={{ id: d.id }} className="text-primary underline">
          {text}
        </Link>
      );
    return (
      <Link
        to="/doklady"
        search={{ stav: "vsetky", q: d.cislo || d.partner || "" } as never}
        className="text-primary underline"
      >
        {text}
      </Link>
    );
  };

  const zoznam = (doklady: DokladNapravy[], sDph: boolean, oprava: boolean) => (
    <ul className="mt-2 max-h-72 space-y-1 overflow-y-auto text-sm">
      {doklady.map((d) => (
        <li key={`${d.druh}-${d.id}`} className="flex min-w-0 flex-wrap items-baseline gap-x-2">
          {odkaz(d)}
          <span className="min-w-0 truncate text-muted-foreground">{d.partner ?? ""}</span>
          <span className="text-muted-foreground">{d.den.split("-").reverse().join(". ")}</span>
          <span className="ml-auto tabular-nums">
            {suma(d.zaklad, d.mena)}
            {sDph ? ` + ${suma(d.dph, d.mena)}` : ""}
          </span>
          {oprava && (
            <Link
              to="/faktury/$id/upravit"
              params={{ id: d.id }}
              className="text-xs text-primary underline"
            >
              {t("Opraviť faktúru")}
            </Link>
          )}
        </li>
      ))}
    </ul>
  );

  return (
    <section className="rounded-lg border border-warning/40 bg-warning/5 p-4 sm:col-span-2">
      <h3 className="text-sm font-semibold">{t("Doklady z obdobia spätnej registrácie")}</h3>
      <p className="mt-1 text-xs text-muted-foreground">
        {t(
          "Firma je platiteľom DPH od {den}. Doklady s dátumom dodania od tohto dňa vznikli ešte ako doklady neplatiteľa. Faktero nič nemení samo — prejdite ich a opravte.",
          { den: od.split("-").reverse().join(". ") },
        )}
      </p>
      {cz ? (
        <p className="mt-1 text-xs text-muted-foreground">
          {t(
            "Za obdobia od registrácie treba podať priznanie k DPH a kontrolné hlásenie (prípadne dodatočné). Postup pri spätnej registrácii overte so správcom dane alebo daňovým poradcom.",
          )}
        </p>
      ) : (
        <p className="mt-1 text-xs text-muted-foreground">
          {t(
            "Za obdobia od registrácie treba podať priznanie k DPH a kontrolný výkaz (prípadne dodatočné). Postup pri spätnej registrácii overte so správcom dane alebo daňovým poradcom.",
          )}
        </p>
      )}

      {"chyba" in stav ? (
        <p className="mt-3 text-sm text-destructive">
          {t("Doklady sa nepodarilo načítať: {chyba}", { chyba: stav.chyba })}
        </p>
      ) : stav.nacitava ? (
        <p className="mt-3 text-sm text-muted-foreground">{t("Načítavam doklady…")}</p>
      ) : (
        <>
          <div className="mt-3">
            <h4 className="text-sm font-semibold">
              {t("Vydané faktúry bez DPH — treba opraviť alebo vystaviť opravný doklad")}
            </h4>
            {stav.prehlad.naOpravu.length ? (
              <>
                <p className="text-xs text-muted-foreground">{sucty(stav.prehlad.suctyOpravy, false)}</p>
                {zoznam(stav.prehlad.naOpravu, false, true)}
              </>
            ) : (
              <p className="text-xs text-muted-foreground">{t("Žiadne — všetky vydané faktúry z obdobia majú DPH.")}</p>
            )}
          </div>
          <div className="mt-4">
            <h4 className="text-sm font-semibold">
              {t("Prijaté faktúry a bločky s DPH bez odpočtu — môžete uplatniť odpočet")}
            </h4>
            {stav.prehlad.naOdpocet.length ? (
              <>
                <p className="text-xs text-muted-foreground">{sucty(stav.prehlad.suctyOdpoctu, true)}</p>
                {zoznam(stav.prehlad.naOdpocet, true, false)}
              </>
            ) : (
              <p className="text-xs text-muted-foreground">{t("Žiadne — z dokladov s DPH je odpočet uplatnený.")}</p>
            )}
          </div>
        </>
      )}
    </section>
  );
}
