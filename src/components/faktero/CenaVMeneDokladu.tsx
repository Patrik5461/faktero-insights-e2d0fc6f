/*
  Cena pohybu skladu v mene dokladu (napr. dodací list v EUR u českej firmy).
  Pohyb v mene firmy nemá čo ukázať — vráti pomlčku. Kurz je v bubline.
*/
import { formatujJednotkovuCenu } from "@/lib/faktero/mena";
import { kurzPohybu } from "@/lib/faktero/sklad-mena";
import { useMenaFirmy } from "@/lib/faktero/krajina-firmy";
import { useT } from "@/lib/i18n/useT";

type PohybMeny = {
  currency?: string | null;
  unit_price_currency?: unknown;
  exchange_rate?: unknown;
  exchange_rate_date?: string | null;
  exchange_rate_source?: string | null;
};

/** Má niektorý z pohybov cudziu menu? Podľa toho sa ukáže stĺpec. */
export function majuCudziuMenu(pohyby: PohybMeny[]): boolean {
  return pohyby.some((p) => Boolean(p?.currency));
}

export function CenaVMeneDokladu({ pohyb }: { pohyb: PohybMeny }) {
  const { t } = useT();
  const mena = useMenaFirmy();
  if (!pohyb.currency || pohyb.unit_price_currency == null)
    return <span className="text-muted-foreground">—</span>;
  const k = kurzPohybu(pohyb, mena.kod === "CZK" ? "CZ" : "SK");
  return (
    <span
      title={k ? t("Kurz {banka} k {datum}: {kurz}", k) : undefined}
      className="cursor-help underline decoration-dotted underline-offset-2"
    >
      {formatujJednotkovuCenu(pohyb.unit_price_currency, pohyb.currency)}
    </span>
  );
}
