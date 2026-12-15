import type { ReactNode } from "react";
import { useT } from "@/lib/i18n/useT";
import { StavOdznak } from "@/components/faktero/web/Stav";

/*
  Jednotný štítok „Zaúčtované“ v stĺpci Stav (Jarmila 15. 12. 2026).

  Doklad odovzdaný do účtovníctva (`exported_at`) alebo zaúčtovaný vo Fakteri
  (`zauctovane_at`, stav `booked`) má vo všetkých agendách ten istý hlavný
  štítok „Zaúčtované“. Kam a kedy odišiel (Pohoda, Omega…), je len v tooltipe.
  Úhrada alebo splatnosť ide vedľa ako druhý, menší štítok — zaplatenie už
  zaúčtovanie neprebíja. Len zobrazenie; filtre ani zámky sa nemenia.
*/

export type RiadokZauctovania = {
  exported_at?: string | null;
  zauctovane_at?: string | null;
  status?: string | null;
};

/** Zaúčtovaný = odovzdaný do účtovníctva alebo zaúčtovaný vo Fakteri. Storno a koncept nie. */
export function jeZauctovanyDoklad(r: RiadokZauctovania | null | undefined): boolean {
  if (!r) return false;
  if (r.status === "cancelled" || r.status === "draft" || r.status === "deleted") return false;
  return !!(r.exported_at || r.zauctovane_at || r.status === "booked");
}

const datum = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleDateString("sk-SK") : "";

/** Hlavný štítok „Zaúčtované“; dátum a odovzdanie len v tooltipe. */
export function ZauctovaneOdznak({
  doklad,
  maly,
  className,
}: {
  doklad: RiadokZauctovania;
  maly?: boolean;
  className?: string;
}) {
  const { t } = useT();
  const title = doklad.exported_at
    ? t("Odovzdané do účtovníctva {datum}", { datum: datum(doklad.exported_at) })
    : doklad.zauctovane_at
      ? t("Zaúčtované {datum}", { datum: datum(doklad.zauctovane_at) })
      : t("Zaúčtované");
  return (
    <StavOdznak ton="uspech" maly={maly} className={className} title={title}>
      {t("Zaúčtované")}
    </StavOdznak>
  );
}

/**
 * Stav v zozname: zaúčtovaný doklad → „Zaúčtované“ + `vedlajsi` (malý štítok
 * úhrady/splatnosti, alebo nič). Inak pôvodný štítok (`children`).
 */
export function StavSoZauctovanim({
  doklad,
  children,
  vedlajsi,
}: {
  doklad: RiadokZauctovania;
  children: ReactNode;
  vedlajsi?: ReactNode;
}) {
  if (!jeZauctovanyDoklad(doklad)) return <>{children}</>;
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      <ZauctovaneOdznak doklad={doklad} />
      {vedlajsi ?? null}
    </span>
  );
}

/**
 * Tooltip štítku „Zaúčtované“ v detaile: kam a kedy doklad odišiel
 * (bez programu = Pohoda), prípadne pod akým číslom.
 */
export function titleOdovzdania(
  t: (k: string, p?: Record<string, string | number>) => string,
  program: string | null | undefined,
  kedy: string,
  cislo?: string | null,
): string {
  const kam = program
    ? t("Odovzdané do účtovníctva ({program}) {kedy}", { program, kedy })
    : t("Odovzdané do Pohody {kedy}", { kedy });
  return cislo ? `${kam} · ${t("č. {cislo}", { cislo })}` : kam;
}
