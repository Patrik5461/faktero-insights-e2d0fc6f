/*
  Priebeh a výsledok jedného odoslania do Sociálnej poisťovne. Odoslanie beží
  na serveri na pozadí — stránka sa pýta `stavOdoslaniaSpFn` každé 2 s, kým
  je stav „odosiela“.
*/
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { CheckCircle2, Loader2, RotateCcw, XCircle, HelpCircle } from "lucide-react";
import { useT } from "@/lib/i18n/useT";
import { potvrd } from "@/lib/potvrdenie";
import { stavOdoslaniaSpFn } from "@/lib/faktero/socialna-poistovna.functions";
import { StavOdznak } from "@/components/faktero/web/Stav";
import {
  NAZOV_STAVU,
  TON_ODOSLANIA,
  ZoznamHlasok,
  chybaBox,
  info,
  tlacidloObrys,
  uspechBox,
  varovanie,
} from "./spolocne";

export type RiadokOdoslania = {
  id: string;
  stav: string;
  nazov?: string | null;
  cislo_dokumentu_ezu?: string | null;
  chyba?: string | null;
  odpoved?: any;
  pokusy?: number | null;
};

/** Chyby a varovania z odpovede SP (`odpoved.responseData` pri uploade). */
export function hlaskyOdpovede(odpoved: any): { chyby: string[]; varovania: string[] } {
  const d = odpoved?.responseData ?? null;
  return {
    chyby: Array.isArray(d?.chyby) ? d.chyby.map(String) : [],
    varovania: Array.isArray(d?.varovania) ? d.varovania.map(String) : [],
  };
}

export function StavOdoslania({
  companyId,
  id,
  odoslatZnova,
  className,
}: {
  companyId: string;
  id: string;
  /**
   * Zopakuje odoslanie (formulár/súbor má volajúci) — vráti nové id. Bez nej
   * sa pri chybe ukáže len vysvetlenie.
   */
  odoslatZnova?: (ajPoNeistom: boolean) => Promise<string | null>;
  className?: string;
}) {
  const { t } = useT();
  const nacitaj = useServerFn(stavOdoslaniaSpFn);
  const [aktualneId, setAktualneId] = useState(id);
  const [riadok, setRiadok] = useState<RiadokOdoslania | null>(null);
  const [chybaNacitania, setChybaNacitania] = useState<string | null>(null);
  const [opakujem, setOpakujem] = useState(false);

  useEffect(() => setAktualneId(id), [id]);

  useEffect(() => {
    let zrusene = false;
    let casovac: ReturnType<typeof setTimeout> | null = null;
    setRiadok(null);
    setChybaNacitania(null);
    const krok = async () => {
      try {
        const r = (await nacitaj({
          data: { company_id: companyId, id: aktualneId },
        })) as RiadokOdoslania;
        if (zrusene) return;
        setRiadok(r);
        if (r.stav === "odosiela") casovac = setTimeout(krok, 2000);
      } catch (e) {
        if (zrusene) return;
        setChybaNacitania((e as Error)?.message ?? "Stav sa nepodarilo zistiť.");
        casovac = setTimeout(krok, 5000);
      }
    };
    void krok();
    return () => {
      zrusene = true;
      if (casovac) clearTimeout(casovac);
    };
  }, [nacitaj, companyId, aktualneId]);

  async function znova() {
    if (!odoslatZnova || !riadok) return;
    const neiste = riadok.stav === "neiste";
    if (neiste) {
      const ano = await potvrd(
        `${t("Odoslať dokument znova?")}\n${t(
          "Sociálna poisťovňa pri odoslaní odpovedala chybou servera a nie je isté, či dokument neprijala.",
        )}\n\n${t(
          "Odošlite znova, len ak ste v portáli Sociálnej poisťovne overili, že dokument medzi podaniami nie je. Inak ho SP dostane dvakrát.",
        )}`,
        { potvrdit: t("Odoslať znova") },
      );
      if (!ano) return;
    }
    setOpakujem(true);
    try {
      const nove = await odoslatZnova(neiste);
      if (nove) setAktualneId(nove);
    } catch (e) {
      setChybaNacitania(t((e as Error)?.message ?? "Odoslanie sa nepodarilo."));
    } finally {
      setOpakujem(false);
    }
  }

  if (!riadok)
    return (
      <div className={className}>
        {chybaNacitania ? (
          <p className={chybaBox}>{t(chybaNacitania)}</p>
        ) : (
          <p className={`${info} flex items-center gap-2`} role="status">
            <Loader2 className="h-4 w-4 animate-spin text-primary" />{" "}
            {t("Zisťujem stav odoslania…")}
          </p>
        )}
      </div>
    );

  const { chyby, varovania } = hlaskyOdpovede(riadok.odpoved);
  const tlacidloZnova =
    odoslatZnova && (riadok.stav === "neiste" || riadok.stav === "chyba") ? (
      <button type="button" className={tlacidloObrys} onClick={znova} disabled={opakujem}>
        <RotateCcw className="h-4 w-4" /> {opakujem ? t("Odosielam…") : t("Odoslať znova")}
      </button>
    ) : null;

  return (
    <div className={`space-y-3 ${className ?? ""}`} aria-live="polite">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-semibold">{t("Stav odoslania")}</span>
        <StavOdznak ton={TON_ODOSLANIA[riadok.stav] ?? "neutralny"}>
          {t(NAZOV_STAVU[riadok.stav] ?? riadok.stav)}
        </StavOdznak>
      </div>

      {riadok.stav === "odosiela" && (
        <p className={`${info} flex items-center gap-2`} role="status">
          <Loader2 className="h-4 w-4 shrink-0 animate-spin text-primary" />
          {t(
            "Dokument sa odosiela do Sociálnej poisťovne. Môže to trvať niekoľko sekúnd — okno môžete zavrieť, výsledok nájdete v zozname odoslaných.",
          )}
        </p>
      )}

      {riadok.stav === "prijate" && (
        <div className={`${uspechBox} flex items-start gap-2`}>
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <div className="min-w-0">
            <div className="font-semibold">{t("Sociálna poisťovňa dokument prijala.")}</div>
            {riadok.cislo_dokumentu_ezu ? (
              <div className="break-all">
                {t("Číslo dokumentu v SP (EZU): {cislo}", { cislo: riadok.cislo_dokumentu_ezu })}
              </div>
            ) : null}
            <div className="mt-1 text-xs opacity-90">
              {t(
                "Prijatie ešte neznamená spracovanie — chyby pri spracovaní uvidíte cez „Skontrolovať stav v SP“ v zozname odoslaných.",
              )}
            </div>
          </div>
        </div>
      )}

      {riadok.stav === "zamietnute" && (
        <div className={`${chybaBox} flex items-start gap-2`} role="alert">
          <XCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <div className="min-w-0">
            <div className="font-semibold">{t("Sociálna poisťovňa dokument neprijala.")}</div>
            <div>{t("Opravte chyby nižšie a odošlite dokument znova.")}</div>
          </div>
        </div>
      )}

      {riadok.stav === "chyba" && (
        <div className={chybaBox} role="alert">
          <div className="font-semibold">{t("Dokument sa nepodarilo doručiť.")}</div>
          {riadok.chyba ? <div className="break-words">{t(riadok.chyba)}</div> : null}
          <div className="mt-1">
            {t("Sociálna poisťovňa ho nedostala — môžete ho odoslať znova.")}
          </div>
        </div>
      )}

      {riadok.stav === "neiste" && (
        <div className={`${varovanie} flex items-start gap-2`} role="alert">
          <HelpCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <div className="min-w-0 space-y-1">
            <div className="font-semibold">
              {t("Nie je isté, či Sociálna poisťovňa dokument prijala.")}
            </div>
            <div>
              {t(
                "SP odpovedala chybou servera. Dokument mohla prijať aj napriek tomu. Skôr než ho pošlete znova, pozrite v portáli SP (alebo cez „Skontrolovať stav v SP“), či medzi podaniami nie je.",
              )}
            </div>
            {riadok.chyba ? <div className="text-xs opacity-90">{t(riadok.chyba)}</div> : null}
          </div>
        </div>
      )}

      <ZoznamHlasok nadpis="Chyby zo Sociálnej poisťovne" hlasky={chyby} druh="chyba" />
      <ZoznamHlasok nadpis="Varovania zo Sociálnej poisťovne" hlasky={varovania} druh="varovanie" />
      {chybaNacitania ? <p className={chybaBox}>{t(chybaNacitania)}</p> : null}
      {tlacidloZnova ? <div className="flex flex-wrap gap-2">{tlacidloZnova}</div> : null}
      {!odoslatZnova && (riadok.stav === "neiste" || riadok.stav === "chyba") ? (
        <p className="text-xs text-muted-foreground">
          {t(
            "Ak chcete dokument poslať znova, otvorte ho znova vo formulári alebo nahrajte súbor ešte raz.",
          )}
        </p>
      ) : null}
    </div>
  );
}
