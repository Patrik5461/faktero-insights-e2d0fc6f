/*
  Mesačný výkaz (MV) a výkaz poistného (VPP) vyplnený ručne.

  Faktero mzdy nepočíta — vymeriavací základ zadáva človek z mzdového listu.
  Poistné sa prepočíta hneď v prehliadači (`sadzby.ts`), XML, kontrolu
  a súčty potvrdí server v náhľade (nahladVykazuFn) a pri odoslaní ich
  zostaví znova. Rodné čísla doplní server podľa karty zamestnanca.
*/
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import {
  ChevronDown,
  ChevronRight,
  Eye,
  Loader2,
  Plus,
  Send,
  Trash2,
  AlertTriangle,
} from "lucide-react";
import { useT } from "@/lib/i18n/useT";
import { lokalJazyka } from "@/lib/i18n/jazyk";
import { potvrd } from "@/lib/potvrdenie";
import { cn } from "@/lib/utils";
import { NacitavanieStav, ChybovyStav } from "@/components/faktero/web/StavyObsahu";
import {
  nahladVykazuFn,
  odosliVykazFn,
  predvyplnVykazFn,
  stavSpFn,
} from "@/lib/faktero/socialna-poistovna.functions";
import { listZamestnancov } from "@/lib/faktero/zamestnanci.functions";
import {
  FONDY,
  sadzbyPre,
  vypocitajRiadok,
  type Fond,
  type RozsahFondov,
  type Sadzby,
} from "@/lib/faktero/socpoist/sadzby";
import { TYPY_ZEC } from "@/lib/faktero/socpoist/rlfo";
import {
  predvolenyRozsah,
  type RiadokFormulara,
  type VykazFormular as VykazFormularTyp,
} from "@/lib/faktero/socpoist/formulare";
import { CESTA_NASTAVENI } from "@/lib/faktero/socpoist/upozornenia";
import { NahladXml } from "./NahladXml";
import { StavOdoslania } from "./StavOdoslania";
import {
  Pole,
  Udaj,
  VysledokXsd,
  Vyber,
  ZoznamHlasok,
  chybaBox,
  eur,
  info,
  jeDuplicita,
  karta,
  nadpisKarty,
  odosliSOpakovanim,
  tlacidlo,
  tlacidloObrys,
  uspechBox,
  varovanie,
} from "./spolocne";

type Nahlad = Awaited<ReturnType<typeof nahladVykazuFn>>;
type Riadok = RiadokFormulara & { _k: string };

/** Fondy, ktoré sa dajú zaškrtnúť pri riadku (OSP len obecný policajt). */
const FONDY_RIADKU = FONDY.filter((f) => f.kluc !== "osp");
const MOZNOSTI_ZEC = TYPY_ZEC.map((z) => ({
  kod: z.kod,
  nazov: `${z.kod} – ${z.nazov}`,
  bezPrekladu: true,
}));

let poradie = 0;
const kluc = () => `r${++poradie}`;

export function VykazFormular({
  companyId,
  druh,
  obdobie,
  zmenParametre,
}: {
  companyId: string;
  druh: "MV" | "VPP";
  obdobie: string;
  zmenParametre?: (p: { druh?: "MV" | "VPP"; obdobie?: string }) => void;
}) {
  const { t, jazyk } = useT();
  const lokal = lokalJazyka(jazyk);
  const predvypln = useServerFn(predvyplnVykazFn);
  const stavFn = useServerFn(stavSpFn);
  const nahladFn = useServerFn(nahladVykazuFn);
  const odosliFn = useServerFn(odosliVykazFn);

  const [hlavicka, setHlavicka] = useState<Omit<VykazFormularTyp, "riadky"> | null>(null);
  const [riadky, setRiadky] = useState<Riadok[]>([]);
  const [mozeOdosielat, setMozeOdosielat] = useState(false);
  const [pripojene, setPripojene] = useState<boolean | null>(null);
  const [chyba, setChyba] = useState<string | null>(null);
  const [nahlad, setNahlad] = useState<Nahlad | null>(null);
  const [pracujem, setPracujem] = useState<"nahlad" | "odosielam" | null>(null);
  const [chybaAkcie, setChybaAkcie] = useState<string | null>(null);
  const [odoslaneId, setOdoslaneId] = useState<string | null>(null);

  useEffect(() => {
    let zrusene = false;
    setHlavicka(null);
    setNahlad(null);
    setOdoslaneId(null);
    setChyba(null);
    Promise.all([
      predvypln({ data: { company_id: companyId, druh, obdobie } }),
      stavFn({ data: { company_id: companyId } }).catch(() => null),
    ])
      .then(([p, s]: [any, any]) => {
        if (zrusene) return;
        const { riadky: r, ...h } = p.formular as VykazFormularTyp;
        setHlavicka(h);
        setRiadky((r ?? []).map((x) => ({ ...x, _k: kluc() })));
        setMozeOdosielat(Boolean(s?.mozeOdosielat));
        setPripojene(Boolean(s?.pripojenie?.token_koniec));
      })
      .catch(
        (e) => !zrusene && setChyba((e as Error)?.message ?? "Výkaz sa nepodarilo pripraviť."),
      );
    return () => {
      zrusene = true;
    };
  }, [predvypln, stavFn, companyId, druh, obdobie]);

  const sadzby = useMemo<{ s: Sadzby | null; chyba: string | null }>(() => {
    try {
      return { s: sadzbyPre(obdobie), chyba: null };
    } catch (e) {
      return { s: null, chyba: (e as Error).message };
    }
  }, [obdobie]);

  const vypocty = useMemo(
    () =>
      riadky.map((r) => (sadzby.s ? vypocitajRiadok(Number(r.vz) || 0, r.rozsah, sadzby.s) : null)),
    [riadky, sadzby.s],
  );
  const spolu = useMemo(() => {
    const poFondoch = {} as Record<Fond, { zamestnanec: number; zamestnavatel: number }>;
    for (const f of FONDY) poFondoch[f.kluc] = { zamestnanec: 0, zamestnavatel: 0 };
    let zec = 0;
    let zel = 0;
    for (const v of vypocty) {
      if (!v) continue;
      zec += v.spoluZamestnanec;
      zel += v.spoluZamestnavatel;
      for (const f of FONDY) {
        poFondoch[f.kluc].zamestnanec += v.zamestnanec[f.kluc];
        poFondoch[f.kluc].zamestnavatel += v.zamestnavatel[f.kluc];
      }
    }
    const r2 = (n: number) => Math.round(n * 100) / 100;
    return { poFondoch, zec: r2(zec), zel: r2(zel), spolu: r2(zec + zel) };
  }, [vypocty]);

  const zneplatni = () => {
    setNahlad(null);
    setChybaAkcie(null);
  };
  const zmenH = (k: string, v: unknown) => {
    zneplatni();
    setHlavicka((h) => (h ? ({ ...h, [k]: v } as any) : h));
  };
  const zmenOsobu = (k: string, v: string) => {
    zneplatni();
    setHlavicka((h) => (h ? { ...h, fOsoba: { ...h.fOsoba, [k]: v } } : h));
  };
  const zmenR = (k: string, zmena: Partial<Riadok>) => {
    zneplatni();
    setRiadky((rr) => rr.map((r) => (r._k === k ? { ...r, ...zmena } : r)));
  };
  const odober = (k: string) => {
    zneplatni();
    setRiadky((rr) => rr.filter((r) => r._k !== k));
  };
  const pridaj = (z: { id: string; meno: string }) => {
    zneplatni();
    setRiadky((rr) => [
      ...rr,
      {
        _k: kluc(),
        employee_id: z.id,
        meno: z.meno,
        typZec: "ZEC",
        pocDni: 0,
        vz: 0,
        rozsah: predvolenyRozsah("ZEC"),
        pocetHodin: null,
        obdobie: druh === "VPP" ? obdobie : null,
      },
    ]);
  };

  const formular = useMemo<VykazFormularTyp | null>(() => {
    if (!hlavicka) return null;
    return {
      ...hlavicka,
      druh,
      obdobie,
      cisloVykazu: hlavicka.typVykazu === "O" ? hlavicka.cisloVykazu || null : null,
      denVyplaty: druh === "MV" ? hlavicka.denVyplaty || null : null,
      iban: hlavicka.iban ? String(hlavicka.iban).replace(/\s/g, "").toUpperCase() : null,
      riadky: riadky.map(({ _k, ...r }) => ({
        ...r,
        pocDni: Number(r.pocDni) || 0,
        vz: Number(String(r.vz).replace(",", ".")) || 0,
        pocetHodin:
          r.pocetHodin === null || (r.pocetHodin as any) === "" ? null : Number(r.pocetHodin),
        obdobie: druh === "VPP" ? r.obdobie || obdobie : null,
      })),
    };
  }, [hlavicka, riadky, druh, obdobie]);

  async function ukazNahlad() {
    if (!formular) return;
    setPracujem("nahlad");
    setChybaAkcie(null);
    try {
      setNahlad(await nahladFn({ data: { company_id: companyId, formular: formular as any } }));
    } catch (e) {
      setChybaAkcie((e as Error)?.message ?? "Náhľad sa nepodarilo pripraviť.");
    } finally {
      setPracujem(null);
    }
  }

  const odosliRaz = (aj: boolean) =>
    odosliFn({ data: { company_id: companyId, formular: formular as any, aj_po_neistom: aj } });

  async function odoslat() {
    if (!formular || !nahlad) return;
    const nazov =
      druh === "MV"
        ? "Odoslať mesačný výkaz do Sociálnej poisťovne?"
        : "Odoslať výkaz poistného do Sociálnej poisťovne?";
    const ano = await potvrd(
      `${t(nazov)}\n${t("Obdobie {obdobie}, {n} zamestnancov, poistné spolu {suma}.", {
        obdobie,
        n: formular.riadky.length,
        suma: eur(nahlad.sumy?.spolu ?? spolu.spolu, lokal),
      })}${formular.typVykazu === "O" ? `\n${t("Opravný výkaz.")}` : ""}\n${t(
        "Dokument sa odošle ostro — Sociálna poisťovňa ho spracuje ako podanie zamestnávateľa.",
      )}`,
      { potvrdit: t("Odoslať") },
    );
    if (!ano) return;
    setPracujem("odosielam");
    setChybaAkcie(null);
    try {
      const id = await odosliSOpakovanim(odosliRaz, t);
      if (id) setOdoslaneId(id);
    } catch (e) {
      setChybaAkcie((e as Error)?.message ?? "Odoslanie sa nepodarilo.");
    } finally {
      setPracujem(null);
    }
  }

  if (chyba)
    return (
      <div className="rounded-xl border border-border bg-card">
        <ChybovyStav nadpis="Výkaz sa nepodarilo pripraviť" popis={t(chyba)} />
      </div>
    );
  if (!hlavicka) return <NacitavanieStav className="rounded-xl border border-border bg-card" />;

  return (
    <div className="max-w-5xl space-y-4">
      {pripojene === false ? (
        <p className={varovanie}>
          {t("Sociálna poisťovňa nie je pripojená — náhľad aj odoslanie zlyhajú.")}{" "}
          <Link to={CESTA_NASTAVENI as any} className="font-semibold underline">
            {t("Pripojiť v Nastaveniach")}
          </Link>
        </p>
      ) : null}

      <div className={`${varovanie} flex items-start gap-2`}>
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
        <div className="min-w-0 space-y-1">
          <div>
            {t(
              "Faktero mzdy nepočíta — vymeriavací základ zadajte z mzdového listu. Odvodové výnimky (dôchodca, študent) riešte rozsahom fondov a vymeriavacím základom.",
            )}
          </div>
          <div>
            {druh === "MV"
              ? t(
                  "Lehota: mesačný výkaz sa podáva najneskôr v deň splatnosti poistného — v deň výplaty miezd.",
                )
              : t("Lehota: výkaz poistného sa podáva do 8. dňa nasledujúceho mesiaca.")}
          </div>
        </div>
      </div>

      <Sekcia nadpis="Hlavička výkazu">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Vyber
            nazov="Druh výkazu"
            hodnota={druh}
            zmen={(v) => zmenParametre?.({ druh: v as "MV" | "VPP" })}
            moznosti={[
              { kod: "MV", nazov: "Mesačný výkaz (MV)" },
              { kod: "VPP", nazov: "Výkaz poistného (VPP)" },
            ]}
          />
          <Pole
            nazov={druh === "MV" ? "Obdobie" : "Mesiac zúčtovania"}
            povinne
            typ="month"
            hodnota={obdobie}
            zmen={(v) => v && zmenParametre?.({ obdobie: v })}
            napoveda={t("Zmena obdobia znova načíta zamestnancov.")}
          />
          {druh === "MV" ? (
            <Pole
              nazov="Deň výplaty miezd"
              povinne
              typ="date"
              hodnota={hlavicka.denVyplaty}
              zmen={(v) => zmenH("denVyplaty", v)}
            />
          ) : null}
          <Vyber
            nazov="Typ výkazu"
            hodnota={hlavicka.typVykazu}
            zmen={(v) => zmenH("typVykazu", v)}
            moznosti={[
              { kod: "R", nazov: "Riadny" },
              { kod: "O", nazov: "Opravný" },
            ]}
          />
          {hlavicka.typVykazu === "O" && druh === "VPP" ? (
            <Pole
              nazov="Číslo opravovaného výkazu"
              hodnota={hlavicka.cisloVykazu}
              zmen={(v) => zmenH("cisloVykazu", v)}
              napoveda={t("Prázdne = Faktero zostaví číslo samo.")}
            />
          ) : null}
          <Pole
            className="sm:col-span-2"
            nazov="IBAN zamestnávateľa"
            hodnota={hlavicka.iban}
            zmen={(v) => zmenH("iban", v.toUpperCase())}
          />
        </div>
        <h3 className="mb-2 mt-4 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {t("Kontaktná osoba")}
        </h3>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Pole
            nazov="Meno"
            povinne
            hodnota={hlavicka.fOsoba.meno}
            zmen={(v) => zmenOsobu("meno", v)}
          />
          <Pole
            nazov="Priezvisko"
            povinne
            hodnota={hlavicka.fOsoba.priezvisko}
            zmen={(v) => zmenOsobu("priezvisko", v)}
          />
          <Pole
            nazov="Telefón"
            povinne
            typ="tel"
            hodnota={hlavicka.fOsoba.tel}
            zmen={(v) => zmenOsobu("tel", v)}
          />
          <Pole
            nazov="E-mail"
            povinne
            typ="email"
            hodnota={hlavicka.fOsoba.mail}
            zmen={(v) => zmenOsobu("mail", v)}
          />
          <Pole nazov="Zostavil" hodnota={hlavicka.zostavil} zmen={(v) => zmenH("zostavil", v)} />
        </div>
      </Sekcia>

      <Sekcia
        nadpis="Zamestnanci"
        doplnok={
          <span className="text-xs text-muted-foreground">
            {t("{n} riadkov", { n: riadky.length })}
          </span>
        }
      >
        {sadzby.chyba ? <p className={`${chybaBox} mb-3`}>{t(sadzby.chyba)}</p> : null}
        <div className="space-y-3">
          {riadky.map((r, i) => (
            <RiadokZamestnanca
              key={r._k}
              r={r}
              druh={druh}
              vypocet={vypocty[i] ?? null}
              lokal={lokal}
              zmen={(z) => zmenR(r._k, z)}
              odober={() => odober(r._k)}
            />
          ))}
          {!riadky.length ? (
            <p className={info}>{t("Výkaz zatiaľ nemá žiadneho zamestnanca.")}</p>
          ) : null}
        </div>
        <PridatRiadok
          companyId={companyId}
          pridaj={pridaj}
          uzMa={riadky.map((r) => r.employee_id ?? "")}
        />
        <VysvetlivkaFondov />
      </Sekcia>

      <Sekcia nadpis="Poistné spolu (prepočet v prehliadači)">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs text-muted-foreground">
                <th className="py-1.5 pr-3 font-semibold">{t("Fond")}</th>
                <th className="py-1.5 pr-3 text-right font-semibold">{t("Zamestnanec")}</th>
                <th className="py-1.5 text-right font-semibold">{t("Zamestnávateľ")}</th>
              </tr>
            </thead>
            <tbody>
              {FONDY.filter(
                (f) => spolu.poFondoch[f.kluc].zamestnanec || spolu.poFondoch[f.kluc].zamestnavatel,
              ).map((f) => (
                <tr key={f.kluc} className="border-b border-border/60">
                  <td className="py-1.5 pr-3">
                    <span className="font-semibold">{f.skratka}</span>{" "}
                    <span className="text-muted-foreground">{t(f.nazov)}</span>
                  </td>
                  <td className="py-1.5 pr-3 text-right tabular-nums">
                    {eur(spolu.poFondoch[f.kluc].zamestnanec, lokal)}
                  </td>
                  <td className="py-1.5 text-right tabular-nums">
                    {eur(spolu.poFondoch[f.kluc].zamestnavatel, lokal)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="font-semibold">
                <td className="py-2 pr-3">{t("Spolu")}</td>
                <td className="py-2 pr-3 text-right tabular-nums">{eur(spolu.zec, lokal)}</td>
                <td className="py-2 text-right tabular-nums">{eur(spolu.zel, lokal)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
        <div className="mt-2 flex flex-wrap items-baseline justify-between gap-2">
          <span className="text-base font-semibold">
            {t("Na úhradu Sociálnej poisťovni: {suma}", { suma: eur(spolu.spolu, lokal) })}
          </span>
          {sadzby.s ? (
            <span className="text-xs text-muted-foreground">
              {t("Sadzby platné od {datum}, max. vymeriavací základ {max}.", {
                datum: sadzby.s.platnostOd,
                max: eur(sadzby.s.maxVz, lokal),
              })}{" "}
              <a
                href={sadzby.s.zdroj}
                target="_blank"
                rel="noreferrer"
                className="font-medium text-primary hover:underline"
              >
                {t("Zdroj: tabuľka SP")}
              </a>
            </span>
          ) : null}
        </div>
      </Sekcia>

      {!odoslaneId ? (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            className={tlacidloObrys}
            onClick={ukazNahlad}
            disabled={pracujem !== null || !riadky.length}
          >
            {pracujem === "nahlad" ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Eye className="h-4 w-4" />
            )}
            {nahlad ? t("Obnoviť náhľad") : t("Náhľad a kontrola")}
          </button>
          <span className="text-xs text-muted-foreground">
            {t("Server výkaz prepočíta, zostaví XML a overí ho proti schéme SP.")}
          </span>
        </div>
      ) : null}

      {chybaAkcie ? (
        <p className={chybaBox} role="alert">
          {jeDuplicita(chybaAkcie) ? (
            <strong>{t("Dokument sa neodoslal druhýkrát.")} </strong>
          ) : null}
          {t(chybaAkcie)}
        </p>
      ) : null}

      {nahlad && !odoslaneId ? (
        <Sekcia nadpis="Náhľad pred odoslaním">
          <div className="space-y-3">
            <NahladXml xml={nahlad.xml} nazovSuboru={`${druh.toLowerCase()}-${obdobie}.xml`}>
              <div className="rounded-lg border border-border px-3 py-1">
                <Udaj nazov="Dokument">
                  {druh === "MV" ? t("Mesačný výkaz") : t("Výkaz poistného")}
                  {hlavicka.typVykazu === "O" ? ` (${t("opravný")})` : ""}
                </Udaj>
                <Udaj nazov="Obdobie">{obdobie}</Udaj>
                <Udaj nazov="Počet zamestnancov">{riadky.length}</Udaj>
                {nahlad.sumy ? (
                  <>
                    <Udaj nazov="Poistné zamestnancov">
                      {eur(nahlad.sumy.spoluZamestnanec, lokal)}
                    </Udaj>
                    <Udaj nazov="Poistné zamestnávateľa">
                      {eur(nahlad.sumy.spoluZamestnavatel, lokal)}
                    </Udaj>
                    <Udaj nazov="Spolu">{eur(nahlad.sumy.spolu, lokal)}</Udaj>
                  </>
                ) : null}
              </div>
            </NahladXml>
            {nahlad.sumy && Math.abs(nahlad.sumy.spolu - spolu.spolu) > 0.005 ? (
              <p className={varovanie}>
                {t(
                  "Súčet zo servera ({server}) sa líši od prepočtu v prehliadači ({klient}). Platí súčet zo servera.",
                  {
                    server: eur(nahlad.sumy.spolu, lokal),
                    klient: eur(spolu.spolu, lokal),
                  },
                )}
              </p>
            ) : null}
            {nahlad.chyby.length ? (
              <ZoznamHlasok nadpis="Pred odoslaním opravte" hlasky={nahlad.chyby} druh="chyba" />
            ) : (
              <p className={uspechBox}>{t("Povinné údaje sú vyplnené.")}</p>
            )}
            <VysledokXsd xsd={nahlad.xsd} />
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                className={tlacidlo}
                onClick={odoslat}
                disabled={
                  pracujem !== null ||
                  !mozeOdosielat ||
                  nahlad.chyby.length > 0 ||
                  Boolean(nahlad.xsd?.overene && nahlad.xsd.chyby.length)
                }
              >
                {pracujem === "odosielam" ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
                {t("Odoslať do Sociálnej poisťovne")}
              </button>
              {!mozeOdosielat ? (
                <span className="text-xs text-muted-foreground">
                  {t(
                    "Odosielať môže správca firmy alebo používateľ s právom upravovať Zamestnancov.",
                  )}
                </span>
              ) : null}
            </div>
          </div>
        </Sekcia>
      ) : null}

      {odoslaneId ? (
        <div className={karta}>
          <StavOdoslania
            companyId={companyId}
            id={odoslaneId}
            odoslatZnova={async (aj) => (await odosliRaz(aj)).id}
          />
        </div>
      ) : null}
    </div>
  );
}

function Sekcia({
  nadpis,
  doplnok,
  children,
}: {
  nadpis: string;
  doplnok?: ReactNode;
  children: ReactNode;
}) {
  const { t } = useT();
  return (
    <section className={karta}>
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className={nadpisKarty}>{t(nadpis)}</h2>
        {doplnok}
      </div>
      {children}
    </section>
  );
}

function RiadokZamestnanca({
  r,
  druh,
  vypocet,
  lokal,
  zmen,
  odober,
}: {
  r: Riadok;
  druh: "MV" | "VPP";
  vypocet: ReturnType<typeof vypocitajRiadok> | null;
  lokal: string;
  zmen: (z: Partial<Riadok>) => void;
  odober: () => void;
}) {
  const { t } = useT();
  const [rozpis, setRozpis] = useState(false);
  const prepniFond = (f: keyof RozsahFondov, v: boolean) =>
    zmen({ rozsah: { ...r.rozsah, [f]: v } });
  return (
    <div className="rounded-lg border border-border p-3">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <span className="min-w-0 flex-1 truncate text-sm font-semibold">
          {r.meno || t("Zamestnanec")}
        </span>
        {r.maRc === false ? (
          <span className="text-xs text-destructive">
            {t("Rodné číslo chýba — doplňte v karte zamestnanca")}
          </span>
        ) : null}
        <button
          type="button"
          onClick={odober}
          className="rounded-md p-1.5 text-muted-foreground hover:bg-accent hover:text-destructive"
          aria-label={t("Odobrať riadok")}
          title={t("Odobrať riadok")}
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Vyber
          className="sm:col-span-2"
          nazov="Typ zamestnanca"
          hodnota={r.typZec}
          zmen={(v) => zmen({ typZec: v })}
          moznosti={MOZNOSTI_ZEC}
        />
        <Pole
          nazov="Dni poistenia"
          typ="number"
          min={0}
          max={31}
          hodnota={r.pocDni}
          zmen={(v) => zmen({ pocDni: v as any })}
        />
        <Pole
          nazov="Vymeriavací základ (€)"
          inputMode="decimal"
          hodnota={r.vz}
          zmen={(v) => zmen({ vz: v.replace(",", ".") as any })}
        />
        <Pole
          nazov="Hodiny"
          typ="number"
          min={0}
          hodnota={r.pocetHodin ?? ""}
          zmen={(v) => zmen({ pocetHodin: (v === "" ? null : v) as any })}
          napoveda={t("999 = nedá sa určiť")}
        />
        {druh === "VPP" ? (
          <Pole
            nazov="Obdobie príjmu"
            typ="month"
            hodnota={r.obdobie}
            zmen={(v) => zmen({ obdobie: v })}
          />
        ) : null}
      </div>
      <fieldset className="mt-3">
        <legend className="mb-1 text-xs font-semibold text-muted-foreground">
          {t("Rozsah fondov")}
        </legend>
        <div className="flex flex-wrap gap-x-3 gap-y-1.5">
          {FONDY_RIADKU.map((f) => (
            <label
              key={f.kluc}
              className="inline-flex items-center gap-1.5 text-sm"
              title={t(f.nazov)}
            >
              <input
                type="checkbox"
                className="h-4 w-4 rounded border-input"
                checked={Boolean(r.rozsah[f.kluc as keyof RozsahFondov])}
                onChange={(e) => prepniFond(f.kluc as keyof RozsahFondov, e.target.checked)}
              />
              {f.skratka}
            </label>
          ))}
        </div>
      </fieldset>
      {vypocet ? (
        <div className="mt-3 rounded-md bg-muted/40 px-3 py-2 text-sm">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span>
              {t("Zamestnanec")}:{" "}
              <strong className="tabular-nums">{eur(vypocet.spoluZamestnanec, lokal)}</strong>
            </span>
            <span>
              {t("Zamestnávateľ")}:{" "}
              <strong className="tabular-nums">{eur(vypocet.spoluZamestnavatel, lokal)}</strong>
            </span>
            <span>
              {t("Spolu")}:{" "}
              <strong className="tabular-nums">
                {eur(vypocet.spoluZamestnanec + vypocet.spoluZamestnavatel, lokal)}
              </strong>
            </span>
            <button
              type="button"
              className="ml-auto inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
              onClick={() => setRozpis((x) => !x)}
              aria-expanded={rozpis}
            >
              {rozpis ? (
                <ChevronDown className="h-3.5 w-3.5" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5" />
              )}
              {t("Rozpis po fondoch")}
            </button>
          </div>
          {vypocet.nadMaximom ? (
            <div className="mt-1 text-xs text-amber-800 dark:text-amber-300">
              {t("Vymeriavací základ je nad maximom — poistné okrem úrazového sa počíta z maxima.")}
            </div>
          ) : null}
          {rozpis ? (
            <div className="mt-2 overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-left text-muted-foreground">
                    <th className="py-1 pr-2 font-semibold">{t("Fond")}</th>
                    <th className="py-1 pr-2 text-right font-semibold">{t("VZ")}</th>
                    <th className="py-1 pr-2 text-right font-semibold">{t("Zamestnanec")}</th>
                    <th className="py-1 text-right font-semibold">{t("Zamestnávateľ")}</th>
                  </tr>
                </thead>
                <tbody>
                  {FONDY.filter(
                    (f) =>
                      vypocet.vz[f.kluc] ||
                      vypocet.zamestnanec[f.kluc] ||
                      vypocet.zamestnavatel[f.kluc],
                  ).map((f) => (
                    <tr key={f.kluc} className="border-t border-border/60">
                      <td className="py-1 pr-2">{f.skratka}</td>
                      <td className="py-1 pr-2 text-right tabular-nums">
                        {eur(vypocet.vz[f.kluc], lokal)}
                      </td>
                      <td className="py-1 pr-2 text-right tabular-nums">
                        {eur(vypocet.zamestnanec[f.kluc], lokal)}
                      </td>
                      <td className="py-1 text-right tabular-nums">
                        {eur(vypocet.zamestnavatel[f.kluc], lokal)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function PridatRiadok({
  companyId,
  pridaj,
  uzMa,
}: {
  companyId: string;
  pridaj: (z: { id: string; meno: string }) => void;
  uzMa: string[];
}) {
  const { t } = useT();
  const nacitaj = useServerFn(listZamestnancov);
  const [otvorene, setOtvorene] = useState(false);
  const [zoznam, setZoznam] = useState<{ id: string; meno: string }[] | null>(null);
  const [chyba, setChyba] = useState<string | null>(null);
  useEffect(() => {
    if (!otvorene || zoznam) return;
    nacitaj({ data: { company_id: companyId, stav: "vsetci" } })
      .then((r: any) =>
        setZoznam(
          (r.zamestnanci ?? []).map((z: any) => ({
            id: z.id,
            meno: `${z.first_name ?? ""} ${z.last_name ?? ""}`.trim(),
          })),
        ),
      )
      .catch((e) => setChyba((e as Error)?.message ?? "Zamestnancov sa nepodarilo načítať."));
  }, [otvorene, zoznam, nacitaj, companyId]);
  const volni = (zoznam ?? []).filter((z) => !uzMa.includes(z.id));
  return (
    <div className="mt-3">
      {!otvorene ? (
        <button type="button" className={tlacidloObrys} onClick={() => setOtvorene(true)}>
          <Plus className="h-4 w-4" /> {t("Pridať zamestnanca")}
        </button>
      ) : chyba ? (
        <p className="text-sm text-destructive">{t(chyba)}</p>
      ) : !zoznam ? (
        <p className="text-sm text-muted-foreground">{t("Načítavam…")}</p>
      ) : volni.length ? (
        <div className="max-w-md">
          <Vyber
            nazov="Pridať zamestnanca z karty"
            hodnota=""
            prazdna="— vyberte —"
            zmen={(v) => {
              const z = volni.find((x) => x.id === v);
              if (z) {
                pridaj(z);
                setOtvorene(false);
              }
            }}
            moznosti={volni.map((z) => ({ kod: z.id, nazov: z.meno, bezPrekladu: true }))}
            napoveda={t("Rodné číslo doplní server z karty zamestnanca.")}
          />
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">{t("Všetci zamestnanci už vo výkaze sú.")}</p>
      )}
    </div>
  );
}

function VysvetlivkaFondov() {
  const { t } = useT();
  return (
    <details className={cn(info, "mt-3")}>
      <summary className="cursor-pointer font-semibold text-foreground">
        {t("Čo znamenajú skratky fondov")}
      </summary>
      <ul className="mt-2 grid gap-x-4 gap-y-0.5 sm:grid-cols-2">
        {FONDY_RIADKU.map((f) => (
          <li key={f.kluc}>
            <strong>{f.skratka}</strong> — {t(f.nazov)}
          </li>
        ))}
      </ul>
      <p className="mt-2">
        {t(
          "Zaškrtnite fondy, do ktorých sa za zamestnanca platí (napríklad poberateľ starobného dôchodku neplatí invalidné poistenie ani poistenie v nezamestnanosti). Pri odvodovej výnimke zadajte vymeriavací základ tak, ako ho uvádza mzdový list.",
        )}
      </p>
    </details>
  );
}
