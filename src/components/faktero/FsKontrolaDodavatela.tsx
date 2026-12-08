/**
 * Kontrola dodávateľa prijatej faktúry v zoznamoch Finančnej správy —
 * účet nezverejnený (§ 69 ods. 14 ZDPH) a rizikový partner. Spoločné pre
 * detail (bežný aj kompaktný), formulár a Nespracované. Nič nevykreslí,
 * keď niet čo hlásiť.
 */
import { useEffect, useState } from "react";
import { FsIbanUpozornenie, FsRizikaPanel, FsRizikoIkona } from "@/components/faktero/FsZoznamy";
import type { PartnerNaKontrolu } from "@/lib/faktero/fs-zoznamy";
import { cn } from "@/lib/utils";

export type DodavatelFs = {
  supplier_ico?: string | null;
  supplier_dic?: string | null;
  supplier_ic_dph?: string | null;
  supplier_name?: string | null;
  supplier_zip?: string | null;
  supplier_country?: string | null;
};

export function partnerZDodavatela(d: DodavatelFs | null | undefined): PartnerNaKontrolu | null {
  if (!d) return null;
  return {
    ico: d.supplier_ico || null,
    dic: d.supplier_dic || null,
    ic_dph: d.supplier_ic_dph || null,
    nazov: d.supplier_name || null,
    psc: d.supplier_zip || null,
    krajina: d.supplier_country || null,
  };
}

export function FsKontrolaDodavatela({
  dodavatel,
  iban,
  datum,
  className,
}: {
  dodavatel: DodavatelFs | null | undefined;
  iban: string | null | undefined;
  /** Dátum dodania, inak vystavenia. */
  datum: string | null | undefined;
  className?: string;
}) {
  // Vo formulároch sa hodnoty menia pri písaní — pýtať sa až po chvíľke ticha.
  const [odlozene, setOdlozene] = useState(() => ({
    partner: partnerZDodavatela(dodavatel),
    iban,
    datum,
  }));
  const kluc = JSON.stringify([partnerZDodavatela(dodavatel), iban ?? null, datum ?? null]);
  useEffect(() => {
    const c = setTimeout(
      () => setOdlozene({ partner: partnerZDodavatela(dodavatel), iban, datum }),
      600,
    );
    return () => clearTimeout(c);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kluc]);
  const { partner } = odlozene;
  return (
    <div className={cn("min-w-0 space-y-2 empty:hidden", className)}>
      <FsIbanUpozornenie partner={partner} iban={odlozene.iban} datum={odlozene.datum} />
      <FsRizikaPanel partner={partner} dodavatel />
    </div>
  );
}

/** Malá ikonka do zoznamu prijatých faktúr. */
export function FsIkonaDodavatela({
  dodavatel,
  className,
}: {
  dodavatel: DodavatelFs | null | undefined;
  className?: string;
}) {
  return <FsRizikoIkona partner={partnerZDodavatela(dodavatel)} dodavatel className={className} />;
}
