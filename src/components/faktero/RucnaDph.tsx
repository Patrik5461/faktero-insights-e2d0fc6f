/*
  DPH ručne potvrdená (Patrik 8. 12. 2026): „nevieme dorobiť, že by sa tá
  DPH zmeniť dala aj manuálne, ale upozorní to účtovníka, keď klikne na to?“

  GoDaddy: „Net 21,99, VAT (23 %) 5,10“ — 21,99 × 23 % = 5,06. DPH riadku sa
  smie prepísať aj mimo zaokrúhlenia (±0,02) — do hornej hranice
  `hornaHranicaOdchylky` (väčšie z 1,00 a 2 % DPH) — ale len po potvrdení
  okna. Sadzba ostáva len zo zákonných. Potvrdený riadok nesie
  `dph_rucne: true`, doklad príznak `dph_rucne_potvrdene_at` (kto, kedy,
  odchýlka doplní spúšťač v databáze) a detail ukáže žltú poznámku.

  - `potvrdRucnuDph` — okno pri zadaní DPH v poli (`PoleDph`),
  - `potvrdOdchylkyPredUlozenim` — pred uložením, keď DPH mimo výpočtu prišla
    inak než cez pole (vyťaženie, starý rozpis),
  - `stlpceRucnejDph` — stĺpce príznaku do zápisu dokladu,
  - `PoznamkaRucnejDph` — žltá poznámka v detaile (bežný aj kompaktný).
*/
import { AlertTriangle } from "lucide-react";
import { useT } from "@/lib/i18n/useT";
import { lokalJazyka } from "@/lib/i18n/jazyk";
import { potvrd } from "@/lib/potvrdenie";
import { formatujMenu } from "@/lib/faktero/mena";
import { casUdalosti, textKto } from "@/lib/faktero/kto-kedy";
import type { OdchylkaDph, PriznakRucnejDph } from "@/lib/faktero/dph-pravidlo";
import { useMenaClenov } from "./KtoKedyDokladu";
import { maRucnuDph, odchylkyNaPotvrdenie, oznacRucnuDph, type RiadokRozpisu } from "./dph-formular";

type Preklad = (s: string, p?: Record<string, string | number>) => string;

const sadzbaText = (n: number) => String(n).replace(".", ",");

/** Jedna veta o odchýlke riadku: „DPH 5,10 € sa líši od výpočtu 23 % zo základu 21,99 € (5,06 €) o +0,04 €.“ */
export function vetaOdchylky(o: OdchylkaDph, t: Preklad, mena: string | null | undefined): string {
  const m = mena || "EUR";
  const znamienko = o.rozdiel > 0 ? "+" : "−";
  return t("DPH {dph} sa líši od výpočtu {sadzba} % zo základu {zaklad} ({vypocet}) o {rozdiel}.", {
    dph: formatujMenu(o.dph, m),
    sadzba: sadzbaText(o.sadzba),
    zaklad: formatujMenu(o.zaklad, m),
    vypocet: formatujMenu(o.vypocet, m),
    rozdiel: `${znamienko}${formatujMenu(Math.abs(o.rozdiel), m)}`,
  });
}

/** Okno pred použitím ručnej DPH; true = človek potvrdil, že je tak na doklade. */
export async function potvrdRucnuDph(
  odchylky: readonly OdchylkaDph[],
  t: Preklad,
  mena: string | null | undefined,
): Promise<boolean> {
  if (!odchylky.length) return true;
  return potvrd(
    t("DPH upravená ručne") +
      "\n" +
      odchylky.map((o) => vetaOdchylky(o, t, mena)).join("\n") +
      "\n" +
      t(
        "Použite ju len vtedy, ak je takto uvedená na doklade dodávateľa. Doklad dostane poznámku „DPH upravená ručne“ s vaším menom. Pokračovať?",
      ),
    { potvrdit: t("Áno, podľa dokladu"), zrusit: t("Späť"), nebezpecne: false },
  );
}

/**
 * Pred uložením: riadky s DPH mimo zaokrúhlenia, ktoré človek ešte
 * nepotvrdil, sa opýta naraz. Vráti riadky (potvrdené s `dph_rucne`), alebo
 * null = človek dal „Späť“ a ukladať sa nemá.
 */
export async function potvrdOdchylkyPredUlozenim(
  riadky: readonly RiadokRozpisu[],
  t: Preklad,
  mena: string | null | undefined,
  poloziek?: number | null,
): Promise<RiadokRozpisu[] | null> {
  const caka = odchylkyNaPotvrdenie(riadky, poloziek);
  if (!caka.length) return [...riadky];
  if (!(await potvrdRucnuDph(caka, t, mena))) return null;
  return oznacRucnuDph(riadky, poloziek);
}

/**
 * Stĺpce príznaku do zápisu dokladu z klienta. Ručne potvrdený rozpis →
 * `dph_rucne_potvrdene_at` (spúšťač ho prepíše na now() a doplní kto a
 * odchýlku); inak null (príznak sa zruší). `posielaRozpis: false` = zápis
 * rozpis nemení, príznak sa nechá tak.
 */
export function stlpceRucnejDphKlienta(
  riadky: readonly RiadokRozpisu[],
  poloziek?: number | null,
  posielaRozpis = true,
): Partial<PriznakRucnejDph> {
  if (!posielaRozpis) return {};
  if (maRucnuDph(riadky, poloziek)) return { dph_rucne_potvrdene_at: new Date().toISOString() };
  return { dph_rucne_potvrdene_at: null, dph_rucne_potvrdil: null, dph_rucna_odchylka: null };
}

/** Riadky uloženého dokladu s príznakom ručnej DPH — označia sa `dph_rucne` (pole sa znova nepýta). */
export function rozpisSRucnouDph(
  riadky: RiadokRozpisu[],
  doklad: { dph_rucne_potvrdene_at?: string | null } | null | undefined,
  poloziek?: number | null,
): RiadokRozpisu[] {
  return doklad?.dph_rucne_potvrdene_at ? oznacRucnuDph(riadky, poloziek) : riadky;
}

/**
 * Žltá poznámka v detaile dokladu: „DPH upravená ručne (+0,04 € oproti
 * výpočtu) — potvrdila Jana Nováková, 8. 12. 2026 10:14“. Bez príznaku nič.
 */
export function PoznamkaRucnejDph({
  doklad,
  kompaktne = false,
  className = "",
}: {
  doklad:
    | {
        company_id?: string | null;
        currency?: string | null;
        dph_rucne_potvrdene_at?: string | null;
        dph_rucne_potvrdil?: string | null;
        dph_rucna_odchylka?: number | string | null;
      }
    | null
    | undefined;
  kompaktne?: boolean;
  className?: string;
}) {
  const { t, jazyk } = useT();
  const at = doklad?.dph_rucne_potvrdene_at ?? null;
  const mena = useMenaClenov(doklad?.company_id ?? null, !!at && !!doklad?.dph_rucne_potvrdil);
  if (!at) return null;
  const odchylka = Number(doklad?.dph_rucna_odchylka) || 0;
  const m = doklad?.currency || "EUR";
  const k = textKto({ typ: "clovek", id: doklad?.dph_rucne_potvrdil ?? null }, mena);
  const kto = k.meno ?? (k.kluc ? t(k.kluc, k.premenne) : "");
  const kedy = casUdalosti(at, lokalJazyka(jazyk)) ?? "";
  return (
    <div
      role="note"
      data-testid="dph-rucne-poznamka"
      className={`dk-pozor flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200 ${kompaktne ? "px-2 py-1.5" : "p-3"} text-xs ${className}`}
    >
      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
      <span className="min-w-0 break-words">
        <span className="font-semibold">
          {odchylka
            ? t("DPH upravená ručne ({rozdiel} oproti výpočtu)", {
                rozdiel: `${odchylka > 0 ? "+" : "−"}${formatujMenu(Math.abs(odchylka), m)}`,
              })
            : t("DPH upravená ručne")}
        </span>
        {kto || kedy ? (
          <span className="text-muted-foreground">
            {" — "}
            {kto ? t("potvrdil {kto}, {kedy}", { kto, kedy }) : kedy}
          </span>
        ) : null}
      </span>
    </div>
  );
}
