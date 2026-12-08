/**
 * Zoznamy Finančnej správy v rozhraní — rizikový partner, index spoľahlivosti,
 * kontrola účtu dodávateľa (§ 69 ods. 14 ZDPH). Logika je v
 * `lib/faktero/fs-zoznamy.ts`, dáta prichádzajú cez `fsPartneriFn`.
 *
 * Bez otravovania: v zoznamoch len malá ikonka (plný text v `title`),
 * v detaile rámček s vysvetlením. Dotazy z jednej obrazovky sa zlúčia do
 * jedného volania a výsledok sa pamätá 10 minút.
 */
import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, ShieldAlert, ShieldCheck, ShieldQuestion } from "lucide-react";
import { fsPartneriFn } from "@/lib/faktero/fs-zoznamy.functions";
import {
  ibanNaCitanie,
  kontrolaIbanu,
  rizikaPartnera,
  zavaznostRizik,
  type IndexSpolahlivosti,
  type InfoPartnera,
  type KontrolaIbanu,
  type PartnerNaKontrolu,
  type RizikoPartnera,
  type VysledokFs,
} from "@/lib/faktero/fs-zoznamy";
import { datumSk } from "@/lib/faktero/platitel-dph";
import { getActiveCompanyId } from "@/lib/faktero/active-company";
import { useT } from "@/lib/i18n/useT";
import { cn } from "@/lib/utils";

// ── Zlučovanie dotazov ───────────────────────────────────────────────────

type Odpoved = { info: InfoPartnera | null; vysledok: VysledokFs; odberatelPlatitel: boolean };
type Zaznam = { cas: number; p: Promise<Odpoved> };

const PAMAT_MS = 10 * 60 * 1000;
const pamat = new Map<string, Zaznam>();
let fronta: {
  companyId: string;
  kluc: string;
  partner: PartnerNaKontrolu;
  vyries: (o: Odpoved) => void;
  odmietni: (e: unknown) => void;
}[] = [];
let casovac: ReturnType<typeof setTimeout> | null = null;


function klucPartnera(p: PartnerNaKontrolu): string {
  return [p.ico, p.dic, p.ic_dph, p.nazov, p.psc, p.krajina]
    .map((x) => String(x ?? "").trim().toUpperCase())
    .join("|");
}

async function odosliFrontu() {
  const kusy = fronta;
  fronta = [];
  casovac = null;
  const podlaFirmy = new Map<string, typeof kusy>();
  for (const k of kusy) podlaFirmy.set(k.companyId, [...(podlaFirmy.get(k.companyId) ?? []), k]);
  for (const [companyId, polozky] of podlaFirmy) {
    const unikatne = new Map(polozky.map((p) => [p.kluc, p.partner]));
    try {
      const r = await fsPartneriFn({
        data: {
          company_id: companyId,
          partneri: [...unikatne].slice(0, 1000).map(([k, p]) => ({
            k,
            ico: p.ico ?? null,
            dic: p.dic ?? null,
            ic_dph: p.ic_dph ?? null,
            nazov: p.nazov ?? null,
            psc: p.psc ?? null,
            krajina: p.krajina ?? null,
          })),
        },
      });
      const podlaK = new Map(r.vysledok.partneri.map((i) => [i.k, i]));
      for (const p of polozky)
        p.vyries({
          info: podlaK.get(p.kluc) ?? null,
          vysledok: r.vysledok,
          odberatelPlatitel: r.odberatelPlatitel,
        });
    } catch (e) {
      for (const p of polozky) {
        pamat.delete(`${companyId}:${p.kluc}`);
        p.odmietni(e);
      }
    }
  }
}

function nacitajInfo(companyId: string, partner: PartnerNaKontrolu): Promise<Odpoved> {
  const kluc = klucPartnera(partner);
  const k = `${companyId}:${kluc}`;
  const z = pamat.get(k);
  if (z && Date.now() - z.cas < PAMAT_MS) return z.p;
  const p = new Promise<Odpoved>((vyries, odmietni) => {
    fronta.push({ companyId, kluc, partner, vyries, odmietni });
    if (!casovac) casovac = setTimeout(odosliFrontu, 40);
  });
  pamat.set(k, { cas: Date.now(), p });
  return p;
}

/** Zabudne výsledky (napr. po úprave kontaktu). */
export function zabudniFsPartnerov() {
  pamat.clear();
}

function maCoKontrolovat(p: PartnerNaKontrolu | null | undefined): p is PartnerNaKontrolu {
  return Boolean(p && (p.ico || p.dic || p.ic_dph || p.nazov));
}

/** Údaje o partnerovi zo zoznamov FS. Bez firmy alebo partnera vráti `null`. */
export function useFsPartner(partner: PartnerNaKontrolu | null | undefined) {
  const [odpoved, setOdpoved] = useState<Odpoved | null>(null);
  const kluc = partner ? klucPartnera(partner) : "";
  useEffect(() => {
    const companyId = getActiveCompanyId();
    if (!companyId || !maCoKontrolovat(partner)) {
      setOdpoved(null);
      return;
    }
    let zrusene = false;
    nacitajInfo(companyId, partner)
      .then((o) => !zrusene && setOdpoved(o))
      .catch(() => !zrusene && setOdpoved(null));
    return () => {
      zrusene = true;
    };
  }, [kluc]);
  return odpoved;
}

// ── Texty ────────────────────────────────────────────────────────────────

type T = (s: string, p?: Record<string, string | number>) => string;

const eur = (n: number, jazyk: string) =>
  new Intl.NumberFormat(jazyk === "de" ? "de-DE" : jazyk === "cs" ? "cs-CZ" : "sk-SK", {
    style: "currency",
    currency: "EUR",
  }).format(n);

export function textRizika(r: RizikoPartnera, t: T, jazyk: string): string {
  switch (r.typ) {
    case "dlznik":
      return [
        r.suma != null
          ? t("Je v zozname daňových dlžníkov Finančnej správy (nedoplatok {suma}).", {
              suma: eur(r.suma, jazyk),
            })
          : t("Je v zozname daňových dlžníkov Finančnej správy."),
        r.lenNazov
          ? t("Zhoda len podľa názvu — zoznam dlžníkov IČO neuvádza, overte adresu.")
          : t("Zhoda podľa názvu a PSČ — zoznam dlžníkov IČO neuvádza."),
      ].join(" ");
    case "index":
      return r.index === "nespolahlivy"
        ? t("Index daňovej spoľahlivosti: nespoľahlivý.")
        : t("Index daňovej spoľahlivosti: menej spoľahlivý.");
    case "zrusenie":
      return [
        r.zverejnene
          ? t("Je v zozname platiteľov, u ktorých nastali dôvody na zrušenie registrácie pre DPH (zverejnené {d}).", {
              d: datumSk(r.zverejnene),
            })
          : t("Je v zozname platiteľov, u ktorých nastali dôvody na zrušenie registrácie pre DPH."),
        r.dodavatel
          ? t("Ako odberateľ ručíte za DPH z jeho faktúr (§ 69 ods. 14 zákona o DPH).")
          : "",
      ]
        .filter(Boolean)
        .join(" ");
    case "vymazany":
      return t("Registrácia pre DPH je zrušená (vymazaný z registra {d}).", { d: datumSk(r.datum) });
  }
}

export function textIndexu(i: IndexSpolahlivosti | null, t: T): string {
  switch (i) {
    case "vysoko":
      return t("vysoko spoľahlivý");
    case "spolahlivy":
      return t("spoľahlivý");
    case "menej":
      return t("menej spoľahlivý");
    case "nespolahlivy":
      return t("nespoľahlivý");
    default:
      return t("nemá index");
  }
}

export function textKontrolyIbanu(k: KontrolaIbanu, t: T): string | null {
  if (k.stav === "nezverejneny")
    return t(
      "Účet {iban} nie je medzi účtami, ktoré dodávateľ (IČ DPH {ic}) zverejnil Finančnej správe. Pri platbe naň ručíte za jeho nezaplatenú DPH.",
      { iban: ibanNaCitanie(k.iban), ic: k.icDph },
    );
  if (k.stav === "bez_uctov")
    return t(
      "Dodávateľ (IČ DPH {ic}) nemá vo Finančnej správe zverejnený žiadny bankový účet. Pri platbe na účet {iban} ručíte za jeho nezaplatenú DPH.",
      { iban: ibanNaCitanie(k.iban), ic: k.icDph },
    );
  if (k.stav === "ok")
    return t("Účet {iban} je overený — dodávateľ ho zverejnil Finančnej správe.", {
      iban: ibanNaCitanie(k.iban),
    });
  return null;
}

// ── Komponenty ───────────────────────────────────────────────────────────

/** Malá ikonka do zoznamov — nič, ak partner nie je rizikový. */
export function FsRizikoIkona({
  partner,
  dodavatel,
  className,
}: {
  partner: PartnerNaKontrolu | null | undefined;
  dodavatel?: boolean;
  className?: string;
}) {
  const { t, jazyk } = useT();
  const o = useFsPartner(partner);
  const rizika = useMemo(
    () => rizikaPartnera(o?.info, { dodavatel, pscPartnera: partner?.psc }),
    [o, dodavatel, partner?.psc],
  );
  const zav = zavaznostRizik(rizika);
  if (!zav) return null;
  const text = rizika.map((r) => textRizika(r, t, jazyk)).join("\n");
  return (
    <span
      role="img"
      aria-label={text}
      title={`${t("Finančná správa")}:\n${text}`}
      data-fs-riziko={zav}
      className={cn("inline-flex shrink-0 align-middle", className)}
    >
      <ShieldAlert
        className={cn("h-3.5 w-3.5", zav === "vysoka" ? "text-destructive" : "text-warning")}
      />
    </span>
  );
}

/** Štítok indexu spoľahlivosti (adresár). */
export function FsIndexStitok({
  partner,
  className,
}: {
  partner: PartnerNaKontrolu | null | undefined;
  className?: string;
}) {
  const { t } = useT();
  const o = useFsPartner(partner);
  if (!o || !o.vysledok.zoznamy.ds_iz_ran?.aktivny) return null;
  const i = o.info?.ids ?? null;
  const Ikona = i === "menej" || i === "nespolahlivy" ? ShieldAlert : i ? ShieldCheck : ShieldQuestion;
  return (
    <span
      data-fs-index={i ?? "ziadny"}
      title={t("Index daňovej spoľahlivosti (Finančná správa)")}
      className={cn(
        "inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-1.5 py-0.5 text-[11px] leading-none",
        i === "nespolahlivy"
          ? "border-destructive/40 bg-destructive/10 text-destructive"
          : i === "menej"
            ? "border-warning/40 bg-warning/10 text-warning"
            : i
              ? "border-primary/30 bg-primary/10 text-primary"
              : "border-border text-muted-foreground",
        className,
      )}
    >
      <Ikona className="h-3 w-3" />
      {textIndexu(i, t)}
    </span>
  );
}

/** Rámček s rizikami partnera — detail kontaktu alebo dokladu. */
export function FsRizikaPanel({
  partner,
  dodavatel,
  className,
}: {
  partner: PartnerNaKontrolu | null | undefined;
  dodavatel?: boolean;
  className?: string;
}) {
  const { t, jazyk } = useT();
  const o = useFsPartner(partner);
  const rizika = rizikaPartnera(o?.info, { dodavatel, pscPartnera: partner?.psc });
  const zav = zavaznostRizik(rizika);
  if (!zav) return null;
  return (
    <div
      role="note"
      data-fs-rizika
      className={cn(
        "flex min-w-0 items-start gap-2 rounded-md border px-3 py-2 text-xs",
        zav === "vysoka"
          ? "border-destructive/40 bg-destructive/5"
          : "border-warning/40 bg-warning/10",
        className,
      )}
    >
      <ShieldAlert
        className={cn(
          "mt-0.5 h-4 w-4 shrink-0",
          zav === "vysoka" ? "text-destructive" : "text-warning",
        )}
      />
      <div className="min-w-0 space-y-1">
        <div className="font-medium">{t("Rizikový partner podľa Finančnej správy")}</div>
        {rizika.map((r, i) => (
          <p key={i} className="break-words">
            {textRizika(r, t, jazyk)}
          </p>
        ))}
        {o?.vysledok.zoznamy.ds_iz_ran?.datum && (
          <p className="text-muted-foreground">
            {t("Zoznamy FS k {d}.", { d: datumSk(o.vysledok.zoznamy.ds_iz_ran.datum) })}
          </p>
        )}
      </div>
    </div>
  );
}

/** Výsledok kontroly účtu (pre hromadné použitie, napr. príkaz na úhradu). */
export function useFsKontrolaIbanu(
  partner: PartnerNaKontrolu | null | undefined,
  iban: string | null | undefined,
  datum: string | null | undefined,
): KontrolaIbanu | null {
  const o = useFsPartner(partner);
  if (!o) return null;
  return kontrolaIbanu({
    info: o.info,
    vysledok: o.vysledok,
    iban,
    datum,
    odberatelPlatitel: o.odberatelPlatitel,
  });
}

/** Upozornenie na účet dodávateľa, ktorý nie je zverejnený (§ 69 ods. 14 ZDPH). */
export function FsIbanUpozornenie({
  partner,
  iban,
  datum,
  kompaktne,
  className,
}: {
  partner: PartnerNaKontrolu | null | undefined;
  iban: string | null | undefined;
  /** Dátum dodania, inak vystavenia faktúry. */
  datum: string | null | undefined;
  /** Len jeden riadok (tabuľka príkazu) — plný text v `title`. */
  kompaktne?: boolean;
  className?: string;
}) {
  const { t } = useT();
  const k = useFsKontrolaIbanu(partner, iban, datum);
  const text = k ? textKontrolyIbanu(k, t) : null;
  if (!k || !text) return null;
  const ok = k.stav === "ok";
  if (kompaktne)
    return (
      <span
        role="img"
        aria-label={text}
        title={text}
        data-fs-iban={k.stav}
        className={cn("inline-flex shrink-0 align-middle", ok ? "text-emerald-700 dark:text-emerald-400" : "text-warning", className)}
      >
        {ok ? <ShieldCheck className="h-3.5 w-3.5" /> : <AlertTriangle className="h-3.5 w-3.5" />}
      </span>
    );
  return (
    <div
      role={ok ? "status" : "alert"}
      data-fs-iban={k.stav}
      className={cn(
        "flex min-w-0 items-start gap-2 rounded-md border px-3 py-2 text-xs",
        ok ? "border-emerald-500/40 bg-emerald-500/10" : "border-warning/40 bg-warning/10",
        className,
      )}
    >
      {ok ? (
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
      ) : (
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
      )}
      <div className="min-w-0 space-y-1">
        <p className="break-words">{text}</p>
        {k.stav === "nezverejneny" && (
          <p className="break-words text-muted-foreground">
            {t("Zverejnené účty: {ucty}", { ucty: k.ucty.map(ibanNaCitanie).join(", ") })}
          </p>
        )}
      </div>
    </div>
  );
}


