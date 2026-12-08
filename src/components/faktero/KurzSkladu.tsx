/*
  Kurz pre príjem na sklad v cudzej mene — náhľad vo formulári (ručný príjem,
  prijatie objednávky). Kurz je ten istý, ktorým server prepočíta ceny pri
  zápise (`kurzKuDnuFn` → `kurzPreDoklad`); ručne sa zadať nedá.
*/
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { kurzKuDnuFn } from "@/lib/faktero/kurzy.functions";
import { getActiveCompanyId } from "@/lib/faktero/active-company";
import { useMenaFirmy } from "@/lib/faktero/krajina-firmy";
import {
  bankaKurzu,
  cenaVDomacej,
  datumKurzu,
  popisKurzu,
  type KurzSkladu,
} from "@/lib/faktero/sklad-mena";
import { useT } from "@/lib/i18n/useT";

/** Meny na výber; mena firmy je vždy prvá. */
export const MENY_SKLADU = ["EUR", "CZK", "USD", "GBP", "PLN", "HUF", "CHF"];

export type StavKurzu = "nic" | "nacitavam" | "ok" | "chyba";

/** Dnešok v miestnom čase (RRRR-MM-DD). */
export function dnesMiestne(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/**
 * Kurz `mena` k dňu `den` pre aktívnu firmu. Pri mene firmy nič nesťahuje.
 * `naDomacu` prepočíta jednotkovú cenu (null, kým kurz nie je).
 */
export function useKurzSkladu(mena: string | null | undefined, den: string | null | undefined) {
  const kurzFn = useServerFn(kurzKuDnuFn);
  const menaFirmy = useMenaFirmy();
  const krajina = menaFirmy.kod === "CZK" ? "CZ" : "SK";
  const cudzia = Boolean(mena) && mena !== menaFirmy.kod;
  const [kurz, setKurz] = useState<KurzSkladu | null>(null);
  const [stav, setStav] = useState<StavKurzu>("nic");

  useEffect(() => {
    if (!cudzia || !den || !mena) {
      setKurz(null);
      setStav("nic");
      return;
    }
    const cid = getActiveCompanyId();
    let zruseny = false;
    setStav("nacitavam");
    kurzFn({ data: { mena, den, company_id: cid ?? undefined } })
      .then((k: any) => {
        if (zruseny) return;
        setKurz(k ? { kurz: Number(k.kurz), den: String(k.den), zdroj: String(k.zdroj) } : null);
        setStav(k ? "ok" : "chyba");
      })
      .catch(() => {
        if (zruseny) return;
        setKurz(null);
        setStav("chyba");
      });
    return () => {
      zruseny = true;
    };
  }, [cudzia, mena, den, kurzFn]);

  function naDomacu(cena: number | null | undefined): number | null {
    if (cena == null || !Number.isFinite(Number(cena))) return null;
    if (!cudzia) return Number(cena);
    if (!kurz) return null;
    return cenaVDomacej(Number(cena), kurz.kurz, krajina);
  }

  return { kurz, stav, cudzia, menaFirmy: menaFirmy.kod, krajina, naDomacu } as const;
}

/** Riadok s kurzom pod výberom meny: „kurz ČNB k 7. 12. 2026: 1 EUR = 24,39 CZK“. */
export function InfoKurzuSkladu({
  mena,
  den,
  stav,
  kurz,
  menaFirmy,
  krajina,
  className = "",
}: {
  mena: string;
  den: string;
  stav: StavKurzu;
  kurz: KurzSkladu | null;
  menaFirmy: string;
  krajina: "CZ" | "SK";
  className?: string;
}) {
  const { t } = useT();
  return (
    <div
      role="status"
      className={`rounded-md border p-2 text-xs ${
        stav === "chyba"
          ? "border-destructive/30 bg-destructive/10 text-destructive"
          : "border-warning/30 bg-warning/10 text-foreground"
      } ${className}`}
    >
      {stav === "ok" && kurz
        ? t(
            "Cena je v {mena}, na sklad sa prepočíta na {domaca} — kurz {banka} k {datum}: {kurz}.",
            {
              mena,
              domaca: menaFirmy,
              banka: bankaKurzu(krajina),
              datum: datumKurzu(kurz.den),
              kurz: popisKurzu(mena, kurz.kurz, krajina),
            },
          )
        : stav === "chyba"
          ? t("Kurz {mena} k {datum} nie je k dispozícii. Bez kurzu sa príjem nedá uložiť.", {
              mena,
              datum: datumKurzu(den),
            })
          : t("Načítavam kurz…")}
    </div>
  );
}
