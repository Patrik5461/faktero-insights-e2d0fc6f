import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { useServerFn } from "@tanstack/react-start";
import { dohladajPartneraFn } from "@/lib/faktero/company-lookup.functions";
import { mergeCompanyAutofill, type AutofillTarget } from "@/lib/faktero/company-autofill";
import { doplnPrazdne, type IdentifikatorPartnera } from "@/lib/faktero/partner-zo-vstupu";

export type StavDohladania =
  | { stav: "nic" }
  | { stav: "hladam" }
  | { stav: "ok"; ucty: number; zdroj: "ares" | "finstat" | null }
  | { stav: "nenajdene" }
  | { stav: "chyba" };

type Formular = AutofillTarget & { email?: string | null; phone?: string | null; iban?: string | null };

/**
 * Nový partner otvorený z hľadania s IČO / DIČ / IČ DPH: raz po otvorení
 * dohľadá firmu v registri a zverejnený účet vo FS a doplní len prázdne polia —
 * čo človek medzitým napísal, ostáva. Zdieľa ho okno „Nový odberateľ“ na
 * faktúre aj formulár nového kontaktu v Adresári.
 */
export function useDohladaniePartnera<T extends Formular>(
  start: IdentifikatorPartnera | null,
  setForm: Dispatch<SetStateAction<T>>,
): StavDohladania {
  const dohladaj = useServerFn(dohladajPartneraFn);
  const [stav, setStav] = useState<StavDohladania>(() => (start ? { stav: "hladam" } : { stav: "nic" }));
  const spustene = useRef(false);

  useEffect(() => {
    if (!start || spustene.current) return;
    spustene.current = true;
    let zruseny = false;
    // Krajina z formulára je len predvolená (SK) — register ju smie opraviť,
    // kým ju človek nezmenil.
    const pociatocnaKrajina = start.country ?? "SK";
    dohladaj({
      data: {
        ico: start.ico ?? null,
        dic: start.dic ?? null,
        ic_dph: start.ic_dph ?? null,
        krajina: start.country ?? null,
      },
    })
      .then((r) => {
        if (zruseny) return;
        setForm((prev) => {
          let dalsi = prev;
          if (r.status === "ok" && r.data) {
            const bezKrajiny =
              String(prev.country ?? "").toUpperCase() === pociatocnaKrajina ? { ...prev, country: "" } : prev;
            dalsi = mergeCompanyAutofill(bezKrajiny as T, r.data, { mode: "fill-empty" });
            if (!String(dalsi.country ?? "").trim()) dalsi = { ...dalsi, country: prev.country };
          } else if (r.icoZDic) {
            dalsi = doplnPrazdne(dalsi, { ico: r.icoZDic } as Partial<Record<keyof T, unknown>>);
          }
          return doplnPrazdne(dalsi, {
            email: r.doplnky.email,
            phone: r.doplnky.phone,
            iban: r.doplnky.iban,
          } as Partial<Record<keyof T, unknown>>);
        });
        setStav(
          r.status === "ok"
            ? { stav: "ok", ucty: r.doplnky.ucty.length, zdroj: r.zdroj }
            : r.status === "error"
              ? { stav: "chyba" }
              : { stav: "nenajdene" },
        );
      })
      .catch(() => {
        if (!zruseny) setStav({ stav: "chyba" });
      });
    return () => {
      zruseny = true;
      // Pri dvojitom spustení efektu (StrictMode) sa dohľadanie zopakuje.
      spustene.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return stav;
}
