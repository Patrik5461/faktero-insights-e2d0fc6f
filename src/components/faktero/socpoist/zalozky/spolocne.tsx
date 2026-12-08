import { Fragment, useEffect, useState, type ReactNode } from "react";
import { useServerFn } from "@tanstack/react-start";
import { ChevronDown, ChevronRight, Loader2, RefreshCw } from "lucide-react";
import { useT } from "@/lib/i18n/useT";
import { lokalJazyka } from "@/lib/i18n/jazyk";
import { formatujMenu } from "@/lib/faktero/mena";
import { cn } from "@/lib/utils";
import {
  detailSpFn,
  type dataSpFn,
  type stavSpFn,
} from "@/lib/faktero/socialna-poistovna.functions";

/*
  Spoločné kúsky záložiek stránky Sociálna poisťovňa: formáty dátumov a
  období zo SP, maskovanie rodných čísel, tabuľka, ktorá sa na mobile
  zmení na karty, a čítanie detailu zo SP naživo.

  Rodné čísla sa na stránke nikdy neukazujú celé — prvých 6 číslic a „/****“.
*/

export type DataSp = Awaited<ReturnType<typeof dataSpFn>>;
export type StavSp = Awaited<ReturnType<typeof stavSpFn>>;
export type ZaznamSp = { kluc: string; data: any; stiahnute_at: string };

export type VlastnostiZalozky = {
  cid: string;
  data: DataSp;
  stav: StavSp;
  /** Po odoslaní zo stránky — znova načíta kópiu. */
  obnov: () => void;
};

export const tlacidlo =
  "inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-md bg-primary px-3.5 py-2 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary-hover disabled:opacity-60";
export const tlacidloObrys =
  "inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-md border border-input bg-card px-3.5 py-2 text-sm font-semibold text-foreground transition-colors hover:bg-accent disabled:opacity-60";
export const tlacidloMale =
  "inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-input bg-card px-2 py-1 text-xs font-semibold text-foreground transition-colors hover:bg-accent disabled:opacity-60";
export const karta = "min-w-0 rounded-xl border border-border bg-card";
export const vyber =
  "h-9 min-w-0 rounded-md border border-input bg-background px-2 text-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring";

/** Riadky kópie jedného druhu (prázdne pole, keď SP nič nevrátila). */
export function zaznamy(data: DataSp | null | undefined, druh: string): ZaznamSp[] {
  return ((data as Record<string, ZaznamSp[]> | null)?.[druh] ?? []) as ZaznamSp[];
}

/** Prvý riadok kópie ako pole (saldokonto, registrácia…). */
export function zoznamZKopie(data: DataSp | null | undefined, druh: string): any[] {
  const z = zaznamy(data, druh)[0]?.data;
  return Array.isArray(z) ? z : [];
}

/** Rodné číslo bez čísel za lomkou: 900101/****. */
export function maskujRc(rc: unknown): string {
  const c = String(rc ?? "").replace(/\D/g, "");
  if (c.length < 6) return "—";
  return `${c.slice(0, 6)}/****`;
}

/** Rodné čísla v texte hlášky SP (900101/1234 aj 9001011234) → 900101/****. */
export function maskujRcVTexte(text: unknown): string {
  return String(text ?? "").replace(/\b(\d{6})\/?\d{3,4}\b/g, "$1/****");
}

const KLUC_RC = /(^rc$|rodn|^ssn$|rodne_?cislo)/i;

/** Dátum zo SP: ISO (2026-11-10T00:00:00) aj hotový text (01.03.2019). */
export function datumSp(v: unknown, jazyk: string, sCasom = false): string {
  const s = String(v ?? "").trim();
  if (!s) return "—";
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/.exec(s);
  if (!m) return s;
  const d = new Date(
    Number(m[1]),
    Number(m[2]) - 1,
    Number(m[3]),
    Number(m[4] ?? 0),
    Number(m[5] ?? 0),
  );
  const loc = lokalJazyka(jazyk as any);
  const cas = sCasom && m[4] != null && !(m[4] === "00" && m[5] === "00");
  return cas
    ? d.toLocaleString(loc, {
        day: "numeric",
        month: "numeric",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
    : d.toLocaleDateString(loc);
}

/** Časová pečiatka z našej databázy (UTC ISO) v miestnom čase. */
export function casText(iso: string | null | undefined, jazyk: string): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return "—";
  return d.toLocaleString(lokalJazyka(jazyk as any), {
    day: "numeric",
    month: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** Obdobie 202611 / „2026-11“ / 112026 (MMRRRR v KNR) → 11/2026. */
export function obdobieText(v: unknown): string {
  const s = String(v ?? "").replace(/\D/g, "");
  if (s.length === 6)
    return Number(s.slice(0, 4)) >= 1900
      ? `${s.slice(4, 6)}/${s.slice(0, 4)}`
      : `${s.slice(0, 2)}/${s.slice(2, 6)}`;
  const t = String(v ?? "").trim();
  return t || "—";
}

/** Posledných `n` mesiacov ako „RRRR-MM“ (od tohto mesiaca dozadu). */
export function poslednychMesiacov(n: number, od = new Date()): string[] {
  const out: string[] = [];
  for (let i = 0; i < n; i++) {
    const d = new Date(od.getFullYear(), od.getMonth() - i, 1);
    out.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`);
  }
  return out;
}

/** „RRRRMM“ → „RRRR-MM“. */
export const klucNaObdobie = (k: string) =>
  /^\d{6}$/.test(k) ? `${k.slice(0, 4)}-${k.slice(4)}` : k;

export function useSuma() {
  const { jazyk } = useT();
  return (n: unknown) => formatujMenu(n, "EUR", lokalJazyka(jazyk));
}

/* ── Nadpis sekcie ──────────────────────────────────────────────────────── */

export function Sekcia({
  nadpis,
  popis,
  akcie,
  children,
  className,
}: {
  nadpis: string;
  popis?: ReactNode;
  akcie?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const { t } = useT();
  return (
    <section className={cn("min-w-0 space-y-3", className)}>
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-foreground">{t(nadpis)}</h2>
          {popis ? <p className="mt-0.5 text-sm text-muted-foreground">{popis}</p> : null}
        </div>
        {akcie ? <div className="flex flex-wrap items-center gap-2">{akcie}</div> : null}
      </div>
      {children}
    </section>
  );
}

/** Prázdny riadok v rámčeku — krátka veta, prečo tu nič nie je. */
export function Prazdne({ text }: { text: string }) {
  const { t } = useT();
  return (
    <div className={cn(karta, "px-4 py-6 text-center text-sm text-muted-foreground")}>
      {t(text)}
    </div>
  );
}

export function Chyba({ text, znova }: { text: string; znova?: () => void }) {
  const { t } = useT();
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
    >
      <span className="min-w-0 flex-1 break-words">{text}</span>
      {znova ? (
        <button type="button" className={tlacidloMale} onClick={znova}>
          <RefreshCw className="h-3 w-3" /> {t("Skúsiť znova")}
        </button>
      ) : null}
    </div>
  );
}

/* ── Tabuľka → karty na mobile ──────────────────────────────────────────── */

export type Stlpec<R> = {
  nazov: string;
  bunka: (r: R) => ReactNode;
  /** Zarovnanie čísel doprava. */
  cislo?: boolean;
  /** Na mobile ako nadpis karty (prvý taký stĺpec). */
  nadpis?: boolean;
};

export function Tabulka<R>({
  riadky,
  stlpce,
  kluc,
  rozbal,
  popisRozbalenia = "Detail",
}: {
  riadky: R[];
  stlpce: Stlpec<R>[];
  kluc: (r: R, i: number) => string;
  /** Obsah rozbaleného riadku (detail). */
  rozbal?: (r: R) => ReactNode;
  popisRozbalenia?: string;
}) {
  const { t } = useT();
  const [otvorene, setOtvorene] = useState<string | null>(null);
  const prepni = (k: string) => setOtvorene((o) => (o === k ? null : k));
  const nadpisovy = stlpce.find((s) => s.nadpis) ?? stlpce[0]!;
  const ostatne = stlpce.filter((s) => s !== nadpisovy);

  return (
    <div className={karta}>
      {/* Široká obrazovka: tabuľka (dlhé čísla dokumentov sa posunú v rámčeku, nie stránka). */}
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border text-left text-xs font-semibold text-muted-foreground">
              {rozbal ? <th className="w-8 px-2 py-2" aria-label={t(popisRozbalenia)} /> : null}
              {stlpce.map((s) => (
                <th
                  key={s.nazov}
                  className={cn("whitespace-nowrap px-3 py-2", s.cislo && "text-right")}
                >
                  {t(s.nazov)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {riadky.map((r, i) => {
              const k = kluc(r, i);
              const je = otvorene === k;
              return (
                <Fragment key={k}>
                  <tr
                    className={cn(
                      "border-b border-border last:border-b-0",
                      rozbal && "cursor-pointer hover:bg-muted/40",
                      je && "bg-muted/40",
                    )}
                    onClick={rozbal ? () => prepni(k) : undefined}
                  >
                    {rozbal ? (
                      <td className="px-2 py-2 align-top">
                        <button
                          type="button"
                          aria-expanded={je}
                          aria-label={t(popisRozbalenia)}
                          className="grid h-6 w-6 place-items-center rounded text-muted-foreground hover:bg-accent"
                          onClick={(e) => {
                            e.stopPropagation();
                            prepni(k);
                          }}
                        >
                          {je ? (
                            <ChevronDown className="h-4 w-4" />
                          ) : (
                            <ChevronRight className="h-4 w-4" />
                          )}
                        </button>
                      </td>
                    ) : null}
                    {stlpce.map((s) => (
                      <td
                        key={s.nazov}
                        className={cn(
                          "px-3 py-2 align-top",
                          s.cislo && "whitespace-nowrap text-right tabular-nums",
                        )}
                      >
                        {s.bunka(r)}
                      </td>
                    ))}
                  </tr>
                  {je && rozbal ? (
                    <tr className="border-b border-border bg-muted/20 last:border-b-0">
                      <td colSpan={stlpce.length + 1} className="px-4 py-3">
                        {rozbal(r)}
                      </td>
                    </tr>
                  ) : null}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Mobil: karty. */}
      <ul className="divide-y divide-border md:hidden">
        {riadky.map((r, i) => {
          const k = kluc(r, i);
          const je = otvorene === k;
          return (
            <li key={k} className="min-w-0 px-3 py-3">
              <div className="flex min-w-0 items-start justify-between gap-2">
                <div className="min-w-0 break-words text-sm font-semibold text-foreground">
                  {nadpisovy.bunka(r)}
                </div>
                {rozbal ? (
                  <button
                    type="button"
                    aria-expanded={je}
                    className={cn(tlacidloMale, "shrink-0")}
                    onClick={() => prepni(k)}
                  >
                    {je ? (
                      <ChevronDown className="h-3 w-3" />
                    ) : (
                      <ChevronRight className="h-3 w-3" />
                    )}
                    {t(popisRozbalenia)}
                  </button>
                ) : null}
              </div>
              <dl className="mt-1.5 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-xs">
                {ostatne.map((s) => {
                  const v = s.bunka(r);
                  // Prázdna bunka (napr. „Dal“ pri predpise) na karte len zavadzia.
                  if (v == null || v === "") return null;
                  return (
                    <Fragment key={s.nazov}>
                      <dt className="text-muted-foreground">{t(s.nazov)}</dt>
                      <dd
                        className={cn(
                          "min-w-0 break-words text-foreground",
                          s.cislo && "tabular-nums",
                        )}
                      >
                        {v}
                      </dd>
                    </Fragment>
                  );
                })}
              </dl>
              {je && rozbal ? (
                <div className="mt-3 min-w-0 rounded-lg bg-muted/30 p-2.5">{rozbal(r)}</div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/* ── Detail zo SP naživo ────────────────────────────────────────────────── */

type DruhDetailu =
  | "mv"
  | "vpp"
  | "rlfo"
  | "eldp"
  | "chyby"
  | "knr"
  | "epn"
  | "epn_oznamenie"
  | "nd"
  | "nd_oznamenie"
  | "szco";

/** Načíta detail zo SP pri zobrazení (detail sa nedrží v kópii zoznamu). */
export function useDetailSp(
  cid: string,
  druh: DruhDetailu,
  id: string,
  typ?: "OS" | "MAT" | "TEH",
  zapnute = true,
) {
  const { t } = useT();
  const nacitaj = useServerFn(detailSpFn);
  const [stav, setStav] = useState<{ nacitava: boolean; data: any; chyba: string | null }>({
    nacitava: zapnute,
    data: null,
    chyba: null,
  });
  const [pokus, setPokus] = useState(0);
  useEffect(() => {
    if (!zapnute) return;
    let zive = true;
    setStav({ nacitava: true, data: null, chyba: null });
    nacitaj({ data: { company_id: cid, druh, id, ...(typ ? { typ } : {}) } })
      .then((r: any) => zive && setStav({ nacitava: false, data: r?.data ?? null, chyba: null }))
      .catch(
        (e: any) =>
          zive &&
          setStav({
            nacitava: false,
            data: null,
            chyba: e?.message ?? t("Detail sa nepodarilo načítať."),
          }),
      );
    return () => {
      zive = false;
    };
  }, [cid, druh, id, typ, zapnute, pokus]); // eslint-disable-line react-hooks/exhaustive-deps
  return { ...stav, znova: () => setPokus((p) => p + 1) };
}

export function NacitavamDetail() {
  const { t } = useT();
  return (
    <div className="flex items-center gap-2 py-2 text-sm text-muted-foreground" role="status">
      <Loader2 className="h-4 w-4 animate-spin text-primary" />{" "}
      {t("Načítavam zo Sociálnej poisťovne…")}
    </div>
  );
}

/* ── Voľný objekt zo SP: kľúč / hodnota ─────────────────────────────────── */

/** Technické polia, ktoré človeku nič nepovedia. */
const SKRYT =
  /blob|uuid|^key$|calculator|gridCard|gridPosition|^id$|lastUpdated|createdBy|createdDate|itemsForEok|^eok|^_/i;

const jeSkalar = (v: unknown) => v == null || ["string", "number", "boolean"].includes(typeof v);
const prazdna = (v: unknown) => v == null || v === "" || (Array.isArray(v) && v.length === 0);

function hodnota(k: string, v: unknown, t: (s: string) => string, jazyk: string): string {
  if (v == null || v === "") return "—";
  if (typeof v === "boolean") return v ? t("áno") : t("nie");
  if (KLUC_RC.test(k)) return maskujRc(v);
  if (typeof v === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(v))
    return datumSp(v, jazyk, true);
  if (typeof v === "string") return maskujRcVTexte(v);
  return String(v);
}

/** Zoznam objektov ako malá tabuľka (vlastný posun v rámčeku). */
export function TabulkaObjektov({
  riadky,
  jazyk,
}: {
  riadky: Record<string, unknown>[];
  jazyk?: string;
}) {
  const { t, jazyk: j } = useT();
  const jz = jazyk ?? j;
  const kluce = Array.from(
    new Set(
      riadky.flatMap((r) =>
        Object.keys(r ?? {}).filter((k) => !SKRYT.test(k) && jeSkalar((r as any)[k])),
      ),
    ),
  ).filter((k) => riadky.some((r) => !prazdna((r as any)?.[k])));
  if (!kluce.length) return null;
  return (
    <div className="max-w-full overflow-x-auto rounded-lg border border-border bg-card">
      <table className="w-full text-xs">
        <thead>
          <tr className="border-b border-border text-left text-muted-foreground">
            {kluce.map((k) => (
              <th key={k} className="whitespace-nowrap px-2 py-1.5 font-semibold">
                {k}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {riadky.map((r, i) => (
            <tr key={i} className="border-b border-border last:border-b-0">
              {kluce.map((k) => (
                <td key={k} className="whitespace-nowrap px-2 py-1.5 tabular-nums">
                  {hodnota(k, (r as any)?.[k], t, jz)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * Voľný objekt zo SP (detail dávky, ELDP, SZČO…): jednoduché polia ako
 * kľúč/hodnota, zoznamy objektov ako tabuľky, vnorené objekty pod nadpisom.
 * Kľúče sú názvy polí SP — číselníky SP nezverejňuje, nič si nedomýšľame.
 */
export function HodnotyObjektu({ objekt, hlbka = 0 }: { objekt: unknown; hlbka?: number }) {
  const { t, jazyk } = useT();
  if (objekt == null)
    return (
      <p className="text-sm text-muted-foreground">
        {t("Sociálna poisťovňa nevrátila žiadne údaje.")}
      </p>
    );
  if (Array.isArray(objekt)) {
    if (!objekt.length)
      return <p className="text-sm text-muted-foreground">{t("Bez záznamov.")}</p>;
    if (objekt.every((x) => jeSkalar(x) || Array.isArray(x)))
      return (
        <ul className="list-disc space-y-0.5 pl-5 text-sm">
          {objekt.map((x, i) => (
            <li key={i} className="break-words">
              {maskujRcVTexte(Array.isArray(x) ? x.join(" ") : x)}
            </li>
          ))}
        </ul>
      );
    return <TabulkaObjektov riadky={objekt as Record<string, unknown>[]} />;
  }
  if (typeof objekt !== "object") return <p className="text-sm">{maskujRcVTexte(objekt)}</p>;
  const polozky = Object.entries(objekt as Record<string, unknown>).filter(
    ([k, v]) => !SKRYT.test(k) && !prazdna(v),
  );
  const skalary = polozky.filter(([, v]) => jeSkalar(v));
  const zlozite = hlbka < 3 ? polozky.filter(([, v]) => !jeSkalar(v)) : [];
  return (
    <div className="min-w-0 space-y-3">
      {skalary.length > 0 && (
        <dl className="grid grid-cols-1 gap-x-6 gap-y-1 text-sm sm:grid-cols-2 xl:grid-cols-3">
          {skalary.map(([k, v]) => (
            <div
              key={k}
              className="flex min-w-0 items-baseline justify-between gap-3 border-b border-dashed border-border/70 py-1"
            >
              <dt className="shrink-0 text-xs text-muted-foreground">{k}</dt>
              <dd className="min-w-0 break-words text-right font-medium tabular-nums">
                {hodnota(k, v, t, jazyk)}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {zlozite.map(([k, v]) => (
        <div key={k} className="min-w-0">
          <div className="mb-1 text-xs font-semibold text-muted-foreground">{k}</div>
          <HodnotyObjektu objekt={v} hlbka={hlbka + 1} />
        </div>
      ))}
    </div>
  );
}

/** Detail zo SP ako kľúč/hodnota — na rozbalenie riadku. */
export function DetailVolny({
  cid,
  druh,
  id,
  typ,
}: {
  cid: string;
  druh: DruhDetailu;
  id: string;
  typ?: "OS" | "MAT" | "TEH";
}) {
  const d = useDetailSp(cid, druh, id, typ);
  if (d.nacitava) return <NacitavamDetail />;
  if (d.chyba) return <Chyba text={d.chyba} znova={d.znova} />;
  return <HodnotyObjektu objekt={d.data} />;
}

/* ── Chyby dokumentu (chyby + KNR) ──────────────────────────────────────── */

/** Chyby a varovania podaného dokumentu; pri výkazoch aj kontrola na register (KNR). */
export function ChybyDokumentu({ cid, id, sKnr }: { cid: string; id: string; sKnr: boolean }) {
  const { t } = useT();
  const chyby = useDetailSp(cid, "chyby", id);
  const knr = useDetailSp(cid, "knr", id, undefined, sKnr);
  const zoznamChyb: string[] = Array.isArray(chyby.data?.chyby) ? chyby.data.chyby : [];
  const varovania: string[] = Array.isArray(chyby.data?.varovania) ? chyby.data.varovania : [];
  const knrRiadky: any[] = Array.isArray(knr.data) ? knr.data : [];
  return (
    <div className="min-w-0 space-y-3 text-sm">
      {chyby.nacitava ? (
        <NacitavamDetail />
      ) : chyby.chyba ? (
        <Chyba text={chyby.chyba} znova={chyby.znova} />
      ) : !zoznamChyb.length && !varovania.length ? (
        <p className="text-muted-foreground">
          {t("Sociálna poisťovňa k dokumentu neeviduje chyby ani varovania.")}
        </p>
      ) : (
        <>
          {zoznamChyb.length > 0 && (
            <div>
              <div className="mb-1 text-xs font-semibold text-destructive">{t("Chyby")}</div>
              <ul className="list-disc space-y-0.5 pl-5">
                {zoznamChyb.map((c, i) => (
                  <li key={i} className="break-words">
                    {maskujRcVTexte(c)}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {varovania.length > 0 && (
            <div>
              <div className="mb-1 text-xs font-semibold text-muted-foreground">
                {t("Varovania")}
              </div>
              <ul className="list-disc space-y-0.5 pl-5">
                {varovania.map((c, i) => (
                  <li key={i} className="break-words">
                    {maskujRcVTexte(c)}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
      {sKnr ? (
        <div>
          <div className="mb-1 text-xs font-semibold text-muted-foreground">
            {t("Kontrola na register (KNR)")}
          </div>
          {knr.nacitava ? (
            <NacitavamDetail />
          ) : knr.chyba ? (
            <Chyba text={knr.chyba} znova={knr.znova} />
          ) : !knrRiadky.length ? (
            <p className="text-muted-foreground">{t("Bez nezhôd s registrom.")}</p>
          ) : (
            <div className="max-w-full overflow-x-auto rounded-lg border border-border bg-card">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-border text-left text-muted-foreground">
                    <th className="whitespace-nowrap px-2 py-1.5 font-semibold">{t("Výkaz")}</th>
                    <th className="whitespace-nowrap px-2 py-1.5 font-semibold">{t("Riadok")}</th>
                    <th className="whitespace-nowrap px-2 py-1.5 font-semibold">
                      {t("Rodné číslo")}
                    </th>
                    <th className="whitespace-nowrap px-2 py-1.5 font-semibold">{t("Typ")}</th>
                    <th className="whitespace-nowrap px-2 py-1.5 font-semibold">{t("Obdobie")}</th>
                    <th className="px-2 py-1.5 font-semibold">{t("Poznámka")}</th>
                  </tr>
                </thead>
                <tbody>
                  {knrRiadky.map((r, i) => (
                    <tr key={i} className="border-b border-border last:border-b-0">
                      <td className="px-2 py-1.5 tabular-nums">{r.v ?? "—"}</td>
                      <td className="px-2 py-1.5 tabular-nums">{r.r ?? "—"}</td>
                      <td className="whitespace-nowrap px-2 py-1.5 tabular-nums">
                        {maskujRc(r.rc)}
                      </td>
                      <td className="px-2 py-1.5">{r.typZec ?? "—"}</td>
                      <td className="whitespace-nowrap px-2 py-1.5">{obdobieText(r.obdobie)}</td>
                      <td className="px-2 py-1.5">
                        {[r.poskoncenipart1, r.poskoncenipart2]
                          .filter(Boolean)
                          .map(maskujRcVTexte)
                          .join(" ") || "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}

/** Kódy stavov SP sa nezverejňujú — ukážeme číslo, bez významu. */
export function KodStavu({ hodnota: v }: { hodnota: unknown }) {
  return <span className="tabular-nums">{v == null || v === "" ? "—" : String(v)}</span>;
}
