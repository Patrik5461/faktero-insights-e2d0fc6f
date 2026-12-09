import { DatumPrijatiaOtaznik } from "@/components/faktero/DatumPrijatiaInfo";
import { DatumDphOtaznik, POPIS_DATUM_DPH } from "@/components/faktero/DatumDphInfo";
import type { ReactNode } from "react";
import { CheckCircle2, ClipboardList, Lock } from "lucide-react";
import { RozpisDph } from "@/components/faktero/RozpisDph";
import type { SkupinaRozpisu } from "@/lib/faktero/rozpis-dph";
import type { StavZauctovania } from "@/lib/faktero/udaje-pre-uctovnika";
import { datumNaDoklade } from "@/lib/faktero/faktura-jazyk";
import { formatujCislo, formatujMenu } from "@/lib/faktero/mena";
import { useKrajinaFirmyKontext, useT } from "@/lib/i18n/useT";
import { popiskyIdentifikatorov } from "@/lib/faktero/firma-de";
import { textClenenia } from "@/lib/faktero/clenenie-text";
import { TlacidloKopirovat } from "@/components/faktero/Kopirovat";

export type UdajeUctovnika = {
  cislo: string | null | undefined;
  /** Druh dokladu, už preložený. */
  druh: string;
  /** „Odberateľ“ pri vystavenej, „Dodávateľ“ pri prijatej. */
  stranaNadpis: "Odberateľ" | "Dodávateľ";
  strana: {
    nazov: string | null | undefined;
    ico?: string | null;
    dic?: string | null;
    icDph?: string | null;
  };
  /** Napr. odkaz „Zmeniť“ pri odberateľovi. */
  stranaDoplnok?: ReactNode;
  vystavenie: string | null | undefined;
  /** Dátum dodania (DUZP); prázdny = ako vystavenie. */
  dodanie: string | null | undefined;
  /**
   * Dátum prijatia (len prijaté doklady) — rozhoduje o období odpočtu DPH.
   * `undefined` = riadok sa neukáže (vystavené doklady).
   */
  prijatie?: string | null;
  /**
   * Dátum daňovej povinnosti (`datumDphDokladu`) — uložený, inak podľa
   * pravidla. `undefined` = riadok sa neukáže (zálohová faktúra).
   */
  datumDph?: string | null;
  /** Popis splatnosti (popisSplatnosti), aj s predĺžením. */
  splatnost: string | null | undefined;
  vs: string | null | undefined;
  /** Forma úhrady, už preložená. */
  formaUhrady: string | null | undefined;
  mena: string;
  /** Kurz pri cudzej mene. */
  kurz?: number | null;
  kurzDatum?: string | null;
  rozpis: SkupinaRozpisu[];
  zaklad: number;
  dph: number;
  /** Zľava na doklad (kladné číslo). */
  zlava?: number | null;
  /** Odpočítaná záloha (kladné číslo); s ňou sa ukáže aj `kUhrade`. */
  zaloha?: number | null;
  kUhrade?: number | null;
  spolu: number;
  /** Úprava sumy na zobrazenie (dobropis bez mínusu). */
  naZobrazenie?: (n: number) => number;
  /** Režim DPH — kľúče pre t() (rezimDphVystavenej / rezimDphPrijatej). */
  rezimy: string[];
  uhrada: {
    uhradena: boolean;
    datum?: string | null;
    zostava?: number | null;
    ciastocne?: boolean;
    /** Stornovaný doklad alebo návrh — úhrada sa neukazuje. */
    bezUhrady?: boolean;
  };
  zauctovanie?:
    | (StavZauctovania & {
        predkontacia?: string | null;
        clenenie?: string | null;
        kv?: string | null;
      })
    | null;
};

/**
 * Kompaktná karta „Údaje pre účtovníka“ vpravo od náhľadu PDF — protistrana,
 * dátumy, VS, sumy podľa sadzieb, režim DPH, úhrada a zaúčtovanie v hustej
 * mriežke štítok → hodnota. Spoločná pre vystavenú aj prijatú faktúru.
 */
export function UdajePreUctovnika({
  u,
  bezFormyUhrady = false,
}: {
  u: UdajeUctovnika;
  /** Forma úhrady je v karte Platba hneď pod údajmi — dvakrát pod sebou mätie. */
  bezFormyUhrady?: boolean;
}) {
  const { t, jazyk } = useT();
  /*
    Nemecká firma: Steuernummer je v poli DIČ a USt-IdNr. v IČ DPH
    (`firma-de.ts`), IČO Nemecko nepozná — riadok sa ukáže, len keď je vyplnené.
    Dátumy v jazyku rozhrania (nemecky 30.10.2026, nie 30. 10. 2026).
  */
  const de = useKrajinaFirmyKontext() === "DE";
  const popisky = popiskyIdentifikatorov(de ? "DE" : "SK");
  const datum = (v: unknown) => datumNaDoklade(v, jazyk);
  const z = u.naZobrazenie ?? ((n: number) => n);
  const suma = (n: number) => formatujMenu(z(n), u.mena);
  /** Suma do schránky ako na doklade, bez meny (mena je v riadku Mena). */
  const sumaKopia = (n: number) => formatujCislo(n).replace(/[\u00a0\u202f]/g, " ");
  const cudzia = u.kurz != null && Number(u.kurz) > 0 && u.mena !== "EUR";

  return (
    <section
      aria-label={t("Údaje pre účtovníka")}
      className="@container min-w-0 rounded-xl border border-border bg-card p-4 text-sm"
    >
      <h2 className="flex items-center gap-2 text-xs uppercase tracking-wide text-muted-foreground">
        <ClipboardList className="h-3.5 w-3.5" /> {t("Údaje pre účtovníka")}
      </h2>

      <dl className="mt-2 grid grid-cols-1 gap-x-6 @md:grid-cols-2">
        <Udaj popis={t("Číslo dokladu")} kopia={u.cislo} kopiaPopis={t("Číslo dokladu")}>{u.cislo || "—"}</Udaj>
        <Udaj popis={t("Druh")}>{u.druh}</Udaj>
        <Udaj
          popis={
            <span className="inline-flex items-center gap-2">
              {t(u.stranaNadpis)}
              {u.stranaDoplnok}
            </span>
          }
          cela
          kopia={u.strana.nazov}
          kopiaPopis={t(u.stranaNadpis)}
        >
          {u.strana.nazov || "—"}
        </Udaj>
        {!de || u.strana.ico ? <Udaj popis={t("IČO")} kopia={u.strana.ico} kopiaPopis={t("IČO")}>{u.strana.ico || "—"}</Udaj> : null}
        <Udaj popis={t(popisky.dic)} kopia={u.strana.dic} kopiaPopis={t(popisky.dic)}>{u.strana.dic || "—"}</Udaj>
        <Udaj popis={t(popisky.icDph)} kopia={u.strana.icDph} kopiaPopis={t(popisky.icDph)}>{u.strana.icDph || "—"}</Udaj>
        <Udaj popis={t("Vystavenie")} kopia={datum(u.vystavenie)} kopiaPopis={t("Vystavenie")}>{datum(u.vystavenie)}</Udaj>
        <Udaj popis={t("Dodanie (DUZP)")} kopia={datum(u.dodanie || u.vystavenie)} kopiaPopis={t("Dodanie (DUZP)")}>{datum(u.dodanie || u.vystavenie)}</Udaj>
        {u.datumDph !== undefined ? (
          <Udaj
            popis={
              <>
                {t(POPIS_DATUM_DPH)}
                <DatumDphOtaznik druh={u.prijatie !== undefined ? "prijata" : "vystavena"} />
              </>
            }
            kopia={u.datumDph ? datum(u.datumDph) : null}
            kopiaPopis={t(POPIS_DATUM_DPH)}
          >
            {u.datumDph ? datum(u.datumDph) : "—"}
          </Udaj>
        ) : null}
        {u.prijatie !== undefined ? (
          <Udaj
            popis={
              <>
                {t("Prijatie")}
                <DatumPrijatiaOtaznik />
              </>
            }
            kopia={u.prijatie ? datum(u.prijatie) : null}
            kopiaPopis={t("Prijatie")}
          >
            {u.prijatie ? datum(u.prijatie) : "—"}
          </Udaj>
        ) : null}
        <Udaj popis={t("Splatnosť")} kopia={u.splatnost} kopiaPopis={t("Splatnosť")}>{u.splatnost || "—"}</Udaj>
        <Udaj popis={t("VS")} kopia={u.vs} kopiaPopis={t("VS")}>
          <span className="font-mono">{u.vs || "—"}</span>
        </Udaj>
        {bezFormyUhrady ? null : <Udaj popis={t("Forma úhrady")}>{u.formaUhrady || "—"}</Udaj>}
        <Udaj popis={t("Mena")}>
          {u.mena}
          {cudzia
            ? ` · ${t("kurz {kurz}", { kurz: formatujCislo(u.kurz, 2, 4) })}${
                u.kurzDatum ? ` (${datum(u.kurzDatum)})` : ""
              }`
            : ""}
        </Udaj>
        {u.rezimy.length ? (
          <Udaj popis={t("Režim DPH")} cela>
            {u.rezimy.map((r) => t(r)).join(" · ")}
          </Udaj>
        ) : null}
      </dl>

      {/* Sumy: rozpis podľa sadzieb a spolu. */}
      <div className="mt-3 rounded-lg bg-muted/40 px-3 py-2">
        <RozpisDph skupiny={u.rozpis} mena={u.mena} naZobrazenie={z} />
        <div className="mt-1 space-y-0.5 tabular-nums">
          {u.zlava && Number(u.zlava) > 0 ? (
            <Suma popis={t("Zľava")} hodnota={`−${formatujMenu(u.zlava, u.mena)}`} />
          ) : null}
          <Suma popis={t("Základ dane")} hodnota={suma(u.zaklad)} kopia={sumaKopia(z(u.zaklad))} />
          <Suma popis={t("DPH")} hodnota={suma(u.dph)} kopia={sumaKopia(z(u.dph))} />
          <div className="group/kop flex items-baseline justify-between gap-3 border-t border-border pt-1 font-semibold">
            <span>{t("Spolu")}</span>
            <span className="inline-flex items-baseline justify-end text-right">
              <TlacidloKopirovat hodnota={sumaKopia(z(u.spolu))} popis={t("Spolu")} className="ml-0 mr-1 self-center" />
              {suma(u.spolu)}
            </span>
          </div>
          {u.zaloha && Number(u.zaloha) > 0 ? (
            <>
              <Suma popis={t("Zúčtovaná záloha")} hodnota={`−${formatujMenu(u.zaloha, u.mena)}`} />
              {u.kUhrade != null ? (
                <div className="group/kop flex items-baseline justify-between gap-3 font-semibold">
                  <span>{t("Spolu k úhrade")}</span>
                  <span className="inline-flex items-baseline justify-end text-right">
                    <TlacidloKopirovat
                      hodnota={sumaKopia(z(u.kUhrade))}
                      popis={t("Spolu k úhrade")}
                      className="ml-0 mr-1 self-center"
                    />
                    {suma(u.kUhrade)}
                  </span>
                </div>
              ) : null}
            </>
          ) : null}
        </div>
      </div>

      <dl className="mt-2 grid grid-cols-1 gap-x-6 @md:grid-cols-2">
        {!u.uhrada.bezUhrady ? (
          <Udaj popis={t("Úhrada")} cela>
            {u.uhrada.uhradena ? (
              <span className="inline-flex items-center gap-1 text-primary">
                <CheckCircle2 className="h-3.5 w-3.5" />
                {u.uhrada.datum
                  ? t("Uhradená {datum}", { datum: datum(u.uhrada.datum) })
                  : t("Uhradená")}
              </span>
            ) : (
              <>
                {t("Zostáva uhradiť {suma}", {
                  suma: formatujMenu(u.uhrada.zostava ?? z(u.spolu), u.mena),
                })}
                {u.uhrada.ciastocne ? ` · ${t("čiastočne uhradená")}` : ""}
              </>
            )}
          </Udaj>
        ) : null}
        {u.zauctovanie ? (
          <>
            <Udaj
              popis={t("Predkontácia")}
              kopia={u.zauctovanie.predkontacia}
              kopiaPopis={t("Predkontácia")}
            >
              <span className="font-mono">{u.zauctovanie.predkontacia || "—"}</span>
            </Udaj>
            {/* Členenie DPH a KV DPH spolu („PD · B2“) — účtovníčka ich kontroluje naraz. */}
            <Udaj popis={t("Členenie DPH · KV DPH")}>
              <span className="font-mono" data-clenenie-kv="">
                {textClenenia(u.zauctovanie.clenenie, u.zauctovanie.kv) || "—"}
              </span>
            </Udaj>
            <Udaj popis={t("Zaúčtovanie")} cela>
              <span className="inline-flex flex-wrap items-center justify-end gap-x-1.5">
                {t(u.zauctovanie.text)}
                {u.zauctovanie.kedy ? ` ${datumNaDoklade(u.zauctovanie.kedy)}` : ""}
                {u.zauctovanie.zamknute ? (
                  <span
                    className="inline-flex items-center gap-0.5 text-muted-foreground"
                    title={t("Doklad je zamknutý proti úpravám")}
                  >
                    <Lock className="h-3 w-3" /> {t("zamknutá")}
                  </span>
                ) : null}
              </span>
            </Udaj>
          </>
        ) : null}
      </dl>
    </section>
  );
}

/*
  Kopírovanie (FAK-677): hodnoty sú zarovnané vpravo, preto ikona stojí
  VĽAVO od hodnoty — čísla ostanú pod sebou zarovnané.
*/
function Udaj({
  popis,
  cela,
  children,
  kopia,
  kopiaPopis,
}: {
  popis: ReactNode;
  cela?: boolean;
  children: ReactNode;
  /** Text do schránky; prázdny = bez ikony. */
  kopia?: string | null;
  kopiaPopis?: string;
}) {
  return (
    <div
      className={`group/kop flex min-w-0 items-baseline justify-between gap-3 border-b border-border/50 py-1 ${
        cela ? "@md:col-span-2" : ""
      }`}
    >
      <dt className="shrink-0 text-muted-foreground">{popis}</dt>
      <dd className="min-w-0 break-words text-right font-medium">
        <TlacidloKopirovat hodnota={kopia} popis={kopiaPopis} className="ml-0 mr-1 -my-1" />
        {children}
      </dd>
    </div>
  );
}

function Suma({ popis, hodnota, kopia }: { popis: string; hodnota: string; kopia?: string }) {
  return (
    <div className="group/kop flex items-baseline justify-between gap-3">
      <span className="text-muted-foreground">{popis}</span>
      <span className="inline-flex items-baseline justify-end text-right">
        <TlacidloKopirovat hodnota={kopia} popis={popis} className="ml-0 mr-1 self-center" />
        {hodnota}
      </span>
    </div>
  );
}
