import { useEffect, useMemo, useRef, useState } from "react";
import { textZauctovania } from "@/lib/faktero/clenenie-text";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { BookCheck, ChevronDown, ChevronUp, Star } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { navrhyKodovFn } from "@/lib/faktero/zauctovanie.functions";
import { KV_CLENENIA } from "@/lib/faktero/kv-clenenie";
import { moznostiKv } from "@/lib/faktero/ciselnik-obrazok";
import { upozornenieA1 } from "@/lib/faktero/kv-urcenie";
import { kvAutoVystavenej, textKvAuto } from "@/lib/faktero/kv-auto";
import { navrhClenenieVystavenej } from "@/lib/faktero/clenenie-vystavenej";
import { isAccountingDocument } from "@/lib/faktero/uctovny-doklad";
import { PAYMENT_METHODS } from "@/lib/faktero/payment-method";
import { prvePravidlo, type Pravidlo } from "@/lib/faktero/pravidla-uctovania";
import { useKrajinaFirmyKontext, useT } from "@/lib/i18n/useT";
import { KodPohody } from "./KodPohody";
import { ZamokZauctovania } from "./OdovzdanieDokladu";
import { MriezkaDokladu, PoleDokladu, VSTUP_DOKLADU, bunka } from "./PoleDokladu";
import type { Navrhy } from "./ZauctovaniePanel";

const KV_VYDANE = KV_CLENENIA.filter((k) => ["A1", "A2", "C1", "D1", "D2", "X"].includes(k.kod));

export type UctovneKody = { predkontacia: string; clenenie: string; kv: string };

/**
 * Účtovné nastavenia priamo vo formulári faktúry (zbalené na konci) — dátum
 * daňovej povinnosti, typ platby, predkontácia, členenie DPH a KV. Účtovník
 * tak faktúru nemusí po vystavení otvárať zvlášť kvôli zaúčtovaniu.
 *
 * Kódy idú do tých istých stĺpcov ako panel Zaúčtovanie v detaile
 * (`invoices.pohoda_predkontacia`, `pohoda_clenenie_dph`, `kv_clenenie`).
 * Prázdne pole znamená „predvolené“: pri uložení ho doplní pravidlo automatického účtovania
 * (spúšťač v databáze), inak sa pri exporte vezme predvolený kód firmy. Čo
 * sa takto použije, ukazuje prvá voľba („predvolené: 3Fv“) — nič sa
 * neuloží natvrdo, kým to človek sám nezmení.
 */
export function UctovneNastaveniaFaktury({
  companyId,
  typ,
  odberatel,
  reverseCharge,
  kody,
  onKody,
  datumDane,
  onDatumDane,
  sposobPlatby,
  onSposobPlatby,
  kvDoklad,
  ulozena,
  predvyplnitClenenie,
  odovzdana,
}: {
  /**
   * Faktúra je odovzdaná do Pohody: kódy sa po výbere uložia hneď opravou
   * zaúčtovania (volajúci v `onKody`); zamknutá či v uzavretom období ich
   * nemení. Veta nad poľami to povie.
   */
  odovzdana?: { program?: string | null; zamknuteObdobie?: boolean; row: any };
  companyId: string | null;
  typ: string;
  odberatel: {
    ico?: string | null;
    name?: string | null;
    dic?: string | null;
    icDph?: string | null;
  } | null;
  reverseCharge?: boolean;
  kody: UctovneKody;
  onKody: (k: UctovneKody) => void;
  /** Dátum daňovej povinnosti = dátum dodania faktúry (Pohoda `dateTax`). */
  datumDane: string;
  onDatumDane: (v: string) => void;
  sposobPlatby: string;
  onSposobPlatby: (v: string) => void;
  /**
   * Uložená faktúra (úprava): pravidlo sa pri úprave znova neuplatní (spúšťač
   * beží len pri založení a zmene odberateľa), preto sa jeho kód neponúka.
   */
  ulozena?: boolean;
  /**
   * Prázdne členenie DPH sa vyplní návrhom (pravidlo → predvolené firmy →
   * režim dane) — pri dobropise a ťarchopise, aby ho účtovník videl a mohol
   * zmeniť ešte pred vystavením. Ručne zmenené pole sa už neprepíše.
   */
  predvyplnitClenenie?: boolean;
  /** Údaje faktúry pre automatické členenie KV (`kv-auto.ts`). */
  kvDoklad?: {
    /** Faktúra nesie DPH; bez údaja sa predpokladá, že áno. */
    maDph?: boolean;
    reverseChargeType?: string | null;
    krajinaOdberatela?: string | null;
    /** Opravuje inú faktúru (dobropis, vrubopis). */
    opravny?: boolean;
  };
}) {
  const { t } = useT();
  const krajinaFirmy = useKrajinaFirmyKontext();
  const nacitajNavrhy = useServerFn(navrhyKodovFn);
  const [otvorene, setOtvorene] = useState(false);
  const [navrhy, setNavrhy] = useState<Navrhy | null>(null);
  const [pravidla, setPravidla] = useState<(Pravidlo & { id: string })[]>([]);
  const [clenenieDphPdp, setClenenieDphPdp] = useState<string | null>(null);

  useEffect(() => {
    if (!companyId) return;
    let zive = true;
    nacitajNavrhy({ data: { company_id: companyId, pre: "vystavena", typ } })
      .then((n) => zive && setNavrhy(n as Navrhy))
      .catch(() => {});
    return () => {
      zive = false;
    };
  }, [companyId, typ, nacitajNavrhy]);

  useEffect(() => {
    if (!companyId) return;
    let zive = true;
    // Tabuľka pravidiel nie je v generovaných typoch — číta sa ako vo VyberPravidla.
    (supabase as any)
      .from("pravidla_uctovania")
      .select("*")
      .eq("company_id", companyId)
      .eq("aktivne", true)
      .order("poradie")
      .then(({ data }: { data: unknown[] | null }) => zive && setPravidla((data ?? []) as any));
    supabase
      .from("companies")
      .select("pohoda_clenenie_dph_pdp")
      .eq("id", companyId)
      .maybeSingle()
      .then(
        ({ data }) =>
          zive &&
          setClenenieDphPdp(((data as any)?.pohoda_clenenie_dph_pdp as string | null) ?? null),
      );
    return () => {
      zive = false;
    };
  }, [companyId]);

  /* To isté pravidlo, ktoré pri uložení vyberie spúšťač v databáze. */
  const pravidlo = useMemo(
    () =>
      odberatel
        ? prvePravidlo(pravidla, {
            supplier_ico: odberatel.ico ?? null,
            supplier_name: odberatel.name ?? null,
            payment_method: null,
            druh: "vystavena",
            typ,
          })
        : null,
    [pravidla, odberatel?.ico, odberatel?.name, typ],
  );

  /*
    Návrh členenia DPH: pravidlo → (neplatiteľ: nič) → prenesenie →
    predvolené firmy → režim dane. Rovnaký pre faktúru, dobropis aj ťarchopis.
  */
  const opravnyDoklad = Boolean(kvDoklad?.opravny) || typ === "credit_note" || typ === "debit_note";
  const navrhClenenia = navrhy
    ? navrhClenenieVystavenej({
        pravidlo: pravidlo?.clenenie_dph,
        pdpFirmy: clenenieDphPdp,
        predvoleneFirmy: navrhy.predvoleneClenenie,
        platitel: navrhy.platitel !== false,
        krajinaFirmy: krajinaFirmy || "SK",
        ciselnik: navrhy.clenenia ?? [],
        doklad: {
          opravny: opravnyDoklad,
          dph: kvDoklad?.maDph === undefined ? null : kvDoklad.maDph ? 1 : 0,
          reverseCharge: Boolean(reverseCharge),
          reverseChargeType: kvDoklad?.reverseChargeType ?? null,
          partnerIcDph: odberatel?.icDph ?? null,
          partnerKrajina: kvDoklad?.krajinaOdberatela ?? null,
        },
      })
    : null;
  const predvolene = {
    predkontacia: pravidlo?.predkontacia || navrhy?.predvolenaPredkontacia || "",
    clenenie:
      navrhClenenia?.kod ||
      pravidlo?.clenenie_dph ||
      (reverseCharge ? clenenieDphPdp : null) ||
      navrhy?.predvoleneClenenie ||
      "",
    // Opravný doklad A.1/A.2 z pravidla pre faktúry nedostane (spúšťač ho vynechá) — patrí do C.1 / D.2.
    kv:
      opravnyDoklad && ["A1", "A2"].includes(String(pravidlo?.kv_clenenie ?? "").toUpperCase())
        ? ""
        : pravidlo?.kv_clenenie || "",
  };
  // Odovzdaná faktúra, ktorú oprava zaúčtovania nesmie meniť (zamknutá, uzavreté obdobie).
  const kodyZamknute = Boolean(
    odovzdana && (odovzdana.row?.locked_at || odovzdana.zamknuteObdobie || !odovzdana.row?.exported_at),
  );
  // Zálohová faktúra sa neúčtuje — členenie DPH nedostane (uctovny-doklad.ts).
  const uctuje = isAccountingDocument(typ);

  /*
    Predvyplnenie prázdneho členenia (dobropis, ťarchopis). Kým ho nikto
    nezmenil, ide s návrhom (zmena odberateľa či prenesenia ho prepočíta);
    po ručnej zmene — aj vymazaní — ostane, čo človek zvolil.
  */
  const rucneClenenie = useRef(false);
  const autoClenenie = useRef("");
  useEffect(() => {
    if (!predvyplnitClenenie || ulozena || !uctuje || rucneClenenie.current) return;
    const navrh = predvolene.clenenie;
    if (!navrh) return;
    const aktualne = kody.clenenie.trim();
    if (aktualne && aktualne !== autoClenenie.current) return;
    if (aktualne === navrh) return;
    autoClenenie.current = navrh;
    onKody({ ...kody, clenenie: navrh });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [predvyplnitClenenie, ulozena, uctuje, predvolene.clenenie, kody.clenenie]);
  const zmenClenenie = (v: string) => {
    rucneClenenie.current = true;
    onKody({ ...kody, clenenie: v });
  };
  /* Čo faktúra dostane podľa zákona (s predvoleným firmy), keď pole aj pravidlo ostanú prázdne. */
  const kvAuto = kvAutoVystavenej(
    {
      type: typ,
      reverse_charge: Boolean(reverseCharge),
      reverse_charge_type: kvDoklad?.reverseChargeType ?? null,
      customer_country: kvDoklad?.krajinaOdberatela ?? null,
      customer_ic_dph: odberatel?.icDph ?? null,
      customer_ico: odberatel?.ico ?? null,
      customer_dic: odberatel?.dic ?? null,
      vat_total: kvDoklad?.maDph === false ? 0 : 1,
      opravuje_fakturu_id: kvDoklad?.opravny ? "opravuje" : null,
    },
    {
      predvolene: navrhy?.predvoleneKv,
      clenenie: kody.clenenie || predvolene.clenenie,
      krajinaFirmy,
    },
  );
  // KV je slovenský výkaz — nemecká firma ho nemá.
  const bezKv = krajinaFirmy === "DE";
  const vysledne = {
    predkontacia: kody.predkontacia || predvolene.predkontacia,
    clenenie: kody.clenenie || predvolene.clenenie,
  };
  // Súhrn v hlavičke: „311/604 · UD · A1“ — členenie KV DPH vedľa členenia DPH.
  const kvSuhrn = bezKv ? "" : kody.kv || predvolene.kv || kvAuto || "";
  const suhrn = textZauctovania(vysledne.predkontacia, vysledne.clenenie, kvSuhrn === "X" ? "" : kvSuhrn);

  return (
    <section className="rounded-xl border border-border bg-card">
      <button
        type="button"
        onClick={() => setOtvorene((v) => !v)}
        aria-expanded={otvorene}
        className="flex w-full min-w-0 flex-wrap items-center justify-between gap-2 p-5 text-left"
      >
        <span className="flex min-w-0 items-center gap-2">
          <BookCheck className="h-4 w-4 shrink-0 text-primary" />
          <span className="text-sm font-semibold text-foreground">
            {t("Účtovné nastavenia")}
          </span>
        </span>
        <span className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
          <span className="truncate">{suhrn || t("predvolené z nastavení firmy")}</span>
          {otvorene ? (
            <ChevronUp className="h-4 w-4 shrink-0" />
          ) : (
            <ChevronDown className="h-4 w-4 shrink-0" />
          )}
        </span>
      </button>
      {/*
        Členenie DPH a KV je vidieť vždy — aj keď sú ostatné účtovné nastavenia
        zbalené, pri každej firme (s Pohodou aj bez nej) a pri každom účtovnom
        doklade vrátane dobropisu a ťarchopisu.
      */}
      {bezKv && !uctuje ? null : (
        <div className="px-5 pb-5" data-kv-faktury="" data-clenenie-faktury="">
          {odovzdana ? (
            <div className="mb-3">
              <ZamokZauctovania
                row={odovzdana.row}
                druh="faktura"
                program={odovzdana.program}
                zamknuteObdobie={odovzdana.zamknuteObdobie}
              />
            </div>
          ) : null}
          <fieldset disabled={kodyZamknute} className="min-w-0 disabled:opacity-70">
          <MriezkaDokladu>
            {uctuje ? (
              <PoleDokladu
                label={t("Členenie DPH")}
                htmlFor="clenenie-faktury"
                className={bezKv ? bunka.cela : bunka.polovica}
              >
                <div id="clenenie-faktury" className="min-w-0">
                  <KodPohody
                    ariaLabel="Členenie DPH"
                    value={kody.clenenie}
                    onChange={zmenClenenie}
                    moznosti={navrhy?.clenenia ?? []}
                    placeholder={predvolene.clenenie || t("napr. UD")}
                    className={VSTUP_DOKLADU}
                    vyber
                  />
                </div>
              </PoleDokladu>
            ) : null}
            {bezKv ? null : (
            <PoleDokladu
              label={t("Členenie KV DPH")}
              htmlFor="kv-faktury"
              className={uctuje ? bunka.polovica : bunka.cela}
            >
              <select
                id="kv-faktury"
                value={kody.kv}
                onChange={(e) => onKody({ ...kody, kv: e.target.value })}
                className={VSTUP_DOKLADU}
              >
                <option value="">
                  {predvolene.kv && pravidlo && !ulozena
                    ? t("z pravidla „{nazov}“ ({kod})", {
                        nazov: pravidlo.nazov,
                        kod: predvolene.kv,
                      })
                    : textKvAuto(t, kvAuto)}
                </option>
                {moznostiKv(navrhy?.kv, KV_VYDANE, kody.kv).map((k) => (
                  <option key={k.kod} value={k.kod}>
                    {t(k.nazov)}
                  </option>
                ))}
              </select>
              {/* A.1 pri občanovi (bez IČ DPH, IČO aj DIČ) — patrí do D.2 (kv-urcenie.ts). */}
              {odberatel && upozornenieA1({ kv: kody.kv, ...odberatel }) && (
                <p role="alert" className="fk-text-pozor mt-1 text-xs">
                  {t(
                    "Odberateľ nemá IČ DPH, IČO ani DIČ — faktúra súkromnej osobe patrí do D.2, nie do A.1.",
                  )}
                </p>
              )}
            </PoleDokladu>
            )}
          </MriezkaDokladu>
          </fieldset>
        </div>
      )}
      {otvorene && (
        <div className="p-5 pt-0">
          <MriezkaDokladu>
            <PoleDokladu
              label={t("Dátum daňovej povinnosti")}
              htmlFor="datum-danovej-povinnosti"
              napoveda={t(
                "Predvolene dátum dodania (DUZP) — podľa neho faktúra patrí do obdobia DPH, kontrolného výkazu aj do Pohody. Je to to isté pole ako v Základných údajoch.",
              )}
              className={bunka.polovica}
            >
              <input
                id="datum-danovej-povinnosti"
                type="date"
                value={datumDane}
                onChange={(e) => onDatumDane(e.target.value)}
                className={VSTUP_DOKLADU}
              />
            </PoleDokladu>
            <PoleDokladu
              label={t("Typ platby")}
              htmlFor="typ-platby-uctovne"
              className={bunka.polovica}
            >
              <select
                id="typ-platby-uctovne"
                value={sposobPlatby}
                onChange={(e) => onSposobPlatby(e.target.value)}
                className={VSTUP_DOKLADU}
              >
                {PAYMENT_METHODS.map((m) => (
                  <option key={m.value} value={m.value}>
                    {t(m.label)}
                  </option>
                ))}
              </select>
            </PoleDokladu>
            <PoleDokladu
              label={t("Účtovná položka (predkontácia)")}
              htmlFor="predkontacia-faktury"
              className={bunka.cela}
            >
              <fieldset id="predkontacia-faktury" disabled={kodyZamknute} className="min-w-0 disabled:opacity-70">
                <KodPohody
                  pridatPredkontaciu={{ agenda: navrhy?.agendaPredkontacie }}
                  odkazNaCiselnik
                  ariaLabel="Predkontácia"
                  value={kody.predkontacia}
                  onChange={(v) => onKody({ ...kody, predkontacia: v })}
                  moznosti={navrhy?.predkontacie ?? []}
                  placeholder={predvolene.predkontacia || t("napr. 3Fv")}
                  className={VSTUP_DOKLADU}
                  vyber
                />
              </fieldset>
            </PoleDokladu>
          </MriezkaDokladu>
          <p className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
            {pravidlo ? (
              <span className="fk-text-pozor inline-flex items-center gap-1">
                <Star className="h-3.5 w-3.5 fill-current" />
                {t("Kódy doplní pravidlo „{nazov}“.", { nazov: pravidlo.nazov })}
              </span>
            ) : null}
            <span>
              {t("Prázdne pole = predvolené z")}{" "}
              <Link to="/uctovnictvo/predkontacie" className="underline">
                {t("nastavení predkontácií")}
              </Link>
              {t(
                ". Strediská, činnosti a účtovanie po položkách sú v detaile faktúry v časti Zaúčtovanie.",
              )}
            </span>
          </p>
        </div>
      )}
    </section>
  );
}
