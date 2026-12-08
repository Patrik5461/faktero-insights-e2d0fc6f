/*
  Registračný list fyzickej osoby (prihláška, odhláška, zmena, prerušenie,
  zrušenie prihlásenia) pre jedného zamestnanca z karty.

  Tok: predvyplnRlfoFn → formulár → Náhľad (nahladRlfoFn: XML, chyby, XSD)
  → potvrdenie → odosliRlfoFn → StavOdoslania. Rodné číslo prehliadač nevidí
  ani neposiela — server ho doplní z karty zamestnanca.
*/
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { CheckCircle2, Eye, Loader2, Send, AlertTriangle } from "lucide-react";
import { useT } from "@/lib/i18n/useT";
import { potvrd } from "@/lib/potvrdenie";
import { NacitavanieStav, ChybovyStav } from "@/components/faktero/web/StavyObsahu";
import {
  nahladRlfoFn,
  odosliRlfoFn,
  predvyplnRlfoFn,
  stavSpFn,
} from "@/lib/faktero/socialna-poistovna.functions";
import { TYPY_RL, TYPY_ZEC, ZEC_POMER, type TypRl } from "@/lib/faktero/socpoist/rlfo";
import type { RlfoFormular as RlfoFormularTyp } from "@/lib/faktero/socpoist/formulare";
import { CESTA_NASTAVENI } from "@/lib/faktero/socpoist/upozornenia";
import { NahladXml } from "./NahladXml";
import { StavOdoslania } from "./StavOdoslania";
import {
  Pole,
  Udaj,
  VysledokXsd,
  Vyber,
  Zaskrtavacie,
  ZoznamHlasok,
  chybaBox,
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

type L = Record<string, any>;
type Nahlad = Awaited<ReturnType<typeof nahladRlfoFn>>;

/** Typ listu v 4. páde do otázky „Odoslať … do Sociálnej poisťovne?“. */
const AKUZATIV: Record<TypRl, string> = {
  PA: "Odoslať prihlášku do Sociálnej poisťovne?",
  OD: "Odoslať odhlášku do Sociálnej poisťovne?",
  ZM: "Odoslať zmenu do Sociálnej poisťovne?",
  PE: "Odoslať prerušenie poistenia do Sociálnej poisťovne?",
  ZP: "Odoslať zrušenie prihlásenia do Sociálnej poisťovne?",
};

/**
 * Dôvody prerušenia — povolené čísla. Krátky popis je z poznámky v XSD SP,
 * ktorá sama upozorňuje, že zoznam nemusí byť aktuálny (platí poučenie RLFO).
 */
const DOVODY_PRERUSENIA: { kod: number; popis: string }[] = [
  { kod: 1, popis: "voľno bez náhrady mzdy" },
  { kod: 2, popis: "dlhodobé uvoľnenie na verejnú alebo odborovú funkciu" },
  { kod: 3, popis: "neospravedlnená neprítomnosť" },
  { kod: 4, popis: "ošetrovanie alebo starostlivosť od 15. dňa" },
  { kod: 5, popis: "väzba alebo výkon trestu" },
  { kod: 6, popis: "rodičovská dovolenka" },
  { kod: 8, popis: "PN po uplynutí 52 týždňov" },
  { kod: 9, popis: "štrajk" },
  { kod: 12, popis: "ošetrovanie od 91. dňa" },
  { kod: 13, popis: "po predĺženom podpornom období" },
];

const MOZNOSTI_ZEC = TYPY_ZEC.map((z) => ({
  kod: z.kod,
  nazov: `${z.kod} – ${z.nazov}`,
  bezPrekladu: true,
}));
const MOZNOSTI_POMER = Object.entries(ZEC_POMER).map(([k, v]) => ({ kod: k, nazov: v }));

const prazdnaAdresa = { ulica: "", oCislo: "", supCislo: "", obec: "", psc: "", stat: "SK" };

export function RlfoFormular({
  companyId,
  employeeId,
  typ,
  zmenTyp,
}: {
  companyId: string;
  employeeId: string;
  typ: TypRl;
  zmenTyp?: (typ: TypRl) => void;
}) {
  const { t } = useT();
  const predvypln = useServerFn(predvyplnRlfoFn);
  const stavFn = useServerFn(stavSpFn);
  const nahladFn = useServerFn(nahladRlfoFn);
  const odosliFn = useServerFn(odosliRlfoFn);

  const [list, setList] = useState<L | null>(null);
  const [vystavenie, setVystavenie] = useState<L>({ zostavil: "", tel: "", mail: "", datum: "" });
  const [maRc, setMaRc] = useState(false);
  const [meno, setMeno] = useState("");
  const [mozeOdosielat, setMozeOdosielat] = useState(false);
  const [pripojene, setPripojene] = useState<boolean | null>(null);
  const [chyba, setChyba] = useState<string | null>(null);
  const [nahlad, setNahlad] = useState<Nahlad | null>(null);
  const [pracujem, setPracujem] = useState<"nahlad" | "odosielam" | null>(null);
  const [chybaAkcie, setChybaAkcie] = useState<string | null>(null);
  const [odoslaneId, setOdoslaneId] = useState<string | null>(null);

  useEffect(() => {
    let zrusene = false;
    setList(null);
    setNahlad(null);
    setOdoslaneId(null);
    setChyba(null);
    Promise.all([
      predvypln({ data: { company_id: companyId, employee_id: employeeId, typ } }),
      stavFn({ data: { company_id: companyId } }).catch(() => null),
    ])
      .then(([p, s]: [any, any]) => {
        if (zrusene) return;
        setList(p.list);
        setVystavenie(p.vystavenie ?? {});
        setMaRc(Boolean(p.maRc));
        setMeno(p.zamestnanec?.meno ?? "");
        setMozeOdosielat(Boolean(s?.mozeOdosielat));
        setPripojene(Boolean(s?.pripojenie?.token_koniec));
      })
      .catch(
        (e) => !zrusene && setChyba((e as Error)?.message ?? "Formulár sa nepodarilo pripraviť."),
      );
    return () => {
      zrusene = true;
    };
  }, [predvypln, stavFn, companyId, employeeId, typ]);

  // Každá zmena formulára zneplatní náhľad — odoslať sa smie len to, čo človek videl.
  const zmen = (cesta: string, hodnota: unknown) => {
    setNahlad(null);
    setChybaAkcie(null);
    setList((l) => {
      if (!l) return l;
      const kopia: L = structuredClone(l);
      const kusy = cesta.split(".");
      let o: L = kopia;
      for (const k of kusy.slice(0, -1)) {
        if (o[k] == null || typeof o[k] !== "object") o[k] = {};
        o = o[k];
      }
      o[kusy.at(-1)!] = hodnota;
      return kopia;
    });
  };
  const zmenVyst = (k: string, v: string) => {
    setNahlad(null);
    setVystavenie((s) => ({ ...s, [k]: v }));
  };

  const formular = useMemo<RlfoFormularTyp | null>(() => {
    if (!list) return null;
    const l: L = structuredClone(list);
    // Prázdne reťazce → null, čísla z polí na čísla.
    if (l.rozsahPracovnehoCasu !== undefined)
      l.rozsahPracovnehoCasu =
        l.rozsahPracovnehoCasu === "" || l.rozsahPracovnehoCasu == null
          ? null
          : Number(String(l.rozsahPracovnehoCasu).replace(",", "."));
    if (l.zecPomer !== undefined) l.zecPomer = l.zecPomer ? Number(l.zecPomer) : null;
    if (l.adresa && !l.adresa.obec && !l.adresa.psc && !l.adresa.ulica) l.adresa = null;
    if (l.adresa)
      for (const k of ["ulica", "oCislo", "supCislo"]) if (l.adresa[k] === "") l.adresa[k] = null;
    if (l.korAdresa && !l.korAdresa.obec) l.korAdresa = null;
    if (l.ucet) {
      if (l.ucet.sposobVyplaty === "1") l.ucet = { sposobVyplaty: "1" };
      else if (!l.ucet.iban && typ === "ZM") l.ucet = null;
      else
        l.ucet = {
          ...l.ucet,
          iban: String(l.ucet.iban ?? "")
            .replace(/\s/g, "")
            .toUpperCase(),
        };
    }
    if (l.typ === "PE") {
      l.vznik = l.vznik?.datum ? { datum: l.vznik.datum, dovod: Number(l.vznik.dovod) || 1 } : null;
      l.zanik = l.zanik || null;
    }
    for (const k of ["datVznikPV", "datZaniku", "datVzniku", "datOznUplatnOop", "datVznikPoist"])
      if (
        k in l &&
        l[k] === "" &&
        !(l.typ === "PA" && k === "datVznikPoist") &&
        !(l.typ === "OD" && k === "datZaniku")
      )
        l[k] = null;
    return { listy: [l as any], vystavenie: vystavenie as any };
  }, [list, vystavenie, typ]);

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
    if (!formular || !nahlad || !list) return;
    const kto = meno || `${list.fo?.meno ?? ""} ${list.fo?.priezvisko ?? ""}`.trim();
    const datum =
      list.datVznikPoist ||
      list.datZaniku ||
      list.datUplatnenia ||
      list.vznik?.datum ||
      list.zanik ||
      list.datZruseniaPoist;
    const ano = await potvrd(
      `${t(AKUZATIV[typ])}\n${t("{meno}, typ {typ}{datum}.", {
        meno: kto,
        typ: list.typZec ?? "",
        datum: datum ? `, ${datum}` : "",
      })}\n${t("Dokument sa odošle ostro — Sociálna poisťovňa ho spracuje ako podanie zamestnávateľa.")}`,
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
        <ChybovyStav nadpis="Formulár sa nepodarilo pripraviť" popis={t(chyba)} />
      </div>
    );
  if (!list) return <NacitavanieStav className="rounded-xl border border-border bg-card" />;

  const dohoda =
    String(list.typZec ?? "").startsWith("ZECD") &&
    list.typZec !== "ZECDN" &&
    list.typZec !== "ZECDVSP";

  return (
    <div className="max-w-4xl space-y-4">
      {zmenTyp ? (
        <div role="tablist" className="flex flex-wrap gap-1 border-b border-border">
          {(Object.keys(TYPY_RL) as TypRl[]).map((k) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={typ === k}
              onClick={() => zmenTyp(k)}
              className={`-mb-px whitespace-nowrap border-b-2 px-3 py-2.5 text-sm transition-colors ${
                typ === k
                  ? "border-primary font-semibold text-foreground"
                  : "border-transparent font-medium text-muted-foreground hover:text-foreground"
              }`}
            >
              {t(TYPY_RL[k])}
            </button>
          ))}
        </div>
      ) : null}

      {pripojene === false ? (
        <p className={varovanie}>
          {t("Sociálna poisťovňa nie je pripojená — náhľad aj odoslanie zlyhajú.")}{" "}
          <Link to={CESTA_NASTAVENI as any} className="font-semibold underline">
            {t("Pripojiť v Nastaveniach")}
          </Link>
        </p>
      ) : null}

      <Sekcia nadpis="Zamestnanec">
        <div className="grid gap-3 sm:grid-cols-2">
          <Pole
            nazov="Meno"
            povinne
            hodnota={list.fo?.meno}
            zmen={(v) => zmen("fo.meno", v)}
            maxLength={24}
          />
          <Pole
            nazov="Priezvisko"
            povinne
            hodnota={list.fo?.priezvisko}
            zmen={(v) => zmen("fo.priezvisko", v)}
            maxLength={36}
          />
          <Pole
            nazov="Dátum narodenia"
            typ="date"
            hodnota={list.fo?.datumNarodenia}
            zmen={(v) => zmen("fo.datumNarodenia", v || null)}
          />
          <div className="min-w-0 text-sm">
            <div className="mb-1.5 text-xs font-semibold text-muted-foreground">
              {t("Rodné číslo")}
            </div>
            {maRc ? (
              <div className="flex items-center gap-1.5 py-2 text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="h-4 w-4" /> {t("Uložené v karte zamestnanca ✓")}
              </div>
            ) : (
              <div className="flex items-start gap-1.5 py-2 text-destructive">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  {t("Chýba — doplňte ho v karte zamestnanca.")}{" "}
                  <Link
                    to="/zamestnanci/$id"
                    params={{ id: employeeId }}
                    className="font-semibold underline"
                  >
                    {t("Otvoriť kartu")}
                  </Link>
                </span>
              </div>
            )}
          </div>
          <Pole
            nazov="Telefón zamestnanca"
            typ="tel"
            hodnota={list.fo?.telefon}
            zmen={(v) => zmen("fo.telefon", v || null)}
          />
          <Pole
            nazov="E-mail zamestnanca"
            typ="email"
            hodnota={list.fo?.email}
            zmen={(v) => zmen("fo.email", v || null)}
          />
          <Vyber
            nazov="Typ zamestnanca"
            povinne={typ !== "OD"}
            hodnota={list.typZec}
            zmen={(v) => zmen("typZec", v)}
            moznosti={MOZNOSTI_ZEC}
            className="sm:col-span-2"
          />
        </div>
      </Sekcia>

      {typ === "PA" && <Prihlaska l={list} zmen={zmen} dohoda={dohoda} />}
      {typ === "OD" && <Odhlaska l={list} zmen={zmen} />}
      {typ === "ZM" && <Zmena l={list} zmen={zmen} />}
      {typ === "PE" && <Prerusenie l={list} zmen={zmen} />}
      {typ === "ZP" && (
        <Sekcia nadpis="Zrušenie prihlásenia">
          <p className="mb-3 text-sm text-muted-foreground">
            {t(
              "Zrušenie sa podáva, keď prihláška bola odoslaná omylom (zamestnanec nenastúpil). Inak podajte odhlášku.",
            )}
          </p>
          <div className="grid gap-3 sm:grid-cols-3">
            <Pole
              nazov="Dátum vzniku poistenia z prihlášky"
              typ="date"
              hodnota={list.datVznikPoist}
              zmen={(v) => zmen("datVznikPoist", v)}
            />
            <Pole
              nazov="Dátum zrušenia prihlásenia"
              povinne
              typ="date"
              hodnota={list.datZruseniaPoist}
              zmen={(v) => zmen("datZruseniaPoist", v)}
            />
            {dohoda ? (
              <Pole
                nazov="Vznik právneho vzťahu (dohoda)"
                typ="date"
                hodnota={list.datVznikPV}
                zmen={(v) => zmen("datVznikPV", v)}
              />
            ) : null}
          </div>
        </Sekcia>
      )}

      <Sekcia nadpis="Kto formulár zostavil">
        <div className="grid gap-3 sm:grid-cols-3">
          <Pole
            nazov="Meno a priezvisko"
            povinne
            hodnota={vystavenie.zostavil}
            zmen={(v) => zmenVyst("zostavil", v)}
            maxLength={30}
          />
          <Pole
            nazov="Telefón"
            povinne
            typ="tel"
            hodnota={vystavenie.tel}
            zmen={(v) => zmenVyst("tel", v)}
          />
          <Pole
            nazov="E-mail"
            povinne
            typ="email"
            hodnota={vystavenie.mail}
            zmen={(v) => zmenVyst("mail", v)}
          />
        </div>
      </Sekcia>

      {!odoslaneId ? (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            className={tlacidloObrys}
            onClick={ukazNahlad}
            disabled={pracujem !== null}
          >
            {pracujem === "nahlad" ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Eye className="h-4 w-4" />
            )}
            {nahlad ? t("Obnoviť náhľad") : t("Náhľad a kontrola")}
          </button>
          <span className="text-xs text-muted-foreground">
            {t(
              "Pred odoslaním vždy skontrolujte náhľad — Faktero overí povinné údaje aj schému SP.",
            )}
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
            <NahladXml xml={nahlad.xml} nazovSuboru={`rlfo-${typ.toLowerCase()}.xml`}>
              <div className="rounded-lg border border-border px-3 py-1">
                <Udaj nazov="Dokument">{t(TYPY_RL[typ])}</Udaj>
                <Udaj nazov="Zamestnanec">{(nahlad.suhrn?.mena ?? []).join(", ") || meno}</Udaj>
                <Udaj nazov="Typ zamestnanca">{list.typZec}</Udaj>
                {zhrnutieDatumov(list).map(([n, v]) => (
                  <Udaj key={n} nazov={n}>
                    {v}
                  </Udaj>
                ))}
                <Udaj nazov="Rodné číslo">{maRc ? t("doplní server z karty ✓") : t("chýba")}</Udaj>
              </div>
            </NahladXml>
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
          <div className="mt-3 flex flex-wrap gap-2">
            <Link to="/zamestnanci/$id" params={{ id: employeeId }} className={tlacidloObrys}>
              {t("Späť na kartu zamestnanca")}
            </Link>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function zhrnutieDatumov(l: L): [string, string][] {
  const out: [string, string][] = [];
  const d = (n: string, v: unknown) => v && out.push([n, String(v)]);
  d("Vznik poistenia", l.datVznikPoist);
  d("Vznik právneho vzťahu", l.datVznikPV);
  d("Zánik poistenia", l.datZaniku);
  d("Platí od", l.datUplatnenia);
  d("Začiatok prerušenia", l.vznik?.datum);
  d("Koniec prerušenia", l.zanik);
  d("Zrušenie prihlásenia", l.datZruseniaPoist);
  d("Miesto výkonu práce", l.miestoVykonuPrace);
  d("Druh práce (SK ISCO)", l.druhVykonavanejPrace);
  d("Týždenný rozsah (h)", l.rozsahPracovnehoCasu);
  return out;
}

function Sekcia({ nadpis, children }: { nadpis: string; children: ReactNode }) {
  const { t } = useT();
  return (
    <section className={karta}>
      <h2 className={`${nadpisKarty} mb-3`}>{t(nadpis)}</h2>
      {children}
    </section>
  );
}

type Casti = { l: L; zmen: (cesta: string, v: unknown) => void };

function Prihlaska({ l, zmen, dohoda }: Casti & { dohoda: boolean }) {
  const { t } = useT();
  return (
    <>
      <Sekcia nadpis="Prihláška — poistenie">
        <div className="grid gap-3 sm:grid-cols-3">
          <Pole
            nazov="Vznik poistenia (nástup)"
            povinne
            typ="date"
            hodnota={l.datVznikPoist}
            zmen={(v) => zmen("datVznikPoist", v)}
          />
          {dohoda ? (
            <Pole
              nazov="Vznik právneho vzťahu (dohoda)"
              typ="date"
              hodnota={l.datVznikPV}
              zmen={(v) => zmen("datVznikPV", v)}
              napoveda={t("Deň uzavretia dohody, ak je skôr ako vznik poistenia.")}
            />
          ) : null}
          <Pole
            nazov="Zánik (ak je už známy)"
            typ="date"
            hodnota={l.datZaniku}
            zmen={(v) => zmen("datZaniku", v)}
            napoveda={t("Len pri krátkom pomere — prihláška aj odhláška naraz.")}
          />
          {l.typZec === "ZEC" || l.zecPomer ? (
            <Vyber
              nazov="Typ právneho vzťahu"
              povinne={l.typZec === "ZEC"}
              hodnota={l.zecPomer}
              zmen={(v) => zmen("zecPomer", v ? Number(v) : null)}
              moznosti={MOZNOSTI_POMER}
              prazdna="— vyberte —"
            />
          ) : null}
        </div>
      </Sekcia>

      <Sekcia nadpis="Osobné údaje">
        <div className="grid gap-3 sm:grid-cols-3">
          <Pole
            nazov="Rodné priezvisko"
            hodnota={l.rodPriezvisko}
            zmen={(v) => zmen("rodPriezvisko", v || null)}
          />
          <Pole
            nazov="Miesto narodenia"
            hodnota={l.miestoNarodenia}
            zmen={(v) => zmen("miestoNarodenia", v || null)}
          />
          <Vyber
            nazov="Pohlavie"
            hodnota={l.pohlavie ?? "0"}
            zmen={(v) => zmen("pohlavie", v)}
            moznosti={[
              { kod: "1", nazov: "Muž" },
              { kod: "2", nazov: "Žena" },
              { kod: "0", nazov: "Neuvedené" },
            ]}
          />
          <Pole
            nazov="Štátna príslušnosť"
            hodnota={l.statP}
            zmen={(v) => zmen("statP", v.toUpperCase().slice(0, 2) || null)}
            maxLength={2}
            placeholder="SK"
            napoveda={t("Dvojpísmenový kód štátu (SK, CZ, UA…).")}
          />
          <Pole
            nazov="Štát narodenia"
            hodnota={l.statNarodenia}
            zmen={(v) => zmen("statNarodenia", v.toUpperCase().slice(0, 2) || null)}
            maxLength={2}
            placeholder="SK"
          />
        </div>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <Zaskrtavacie
            nazov="Štatutár s aspoň 50 % účasťou na majetku"
            hodnota={l.zamSUcastou}
            zmen={(v) => zmen("zamSUcastou", v)}
          />
          <Zaskrtavacie
            nazov="Zamestnanec podľa § 7 ods. 2"
            hodnota={l.par7ods2}
            zmen={(v) => zmen("par7ods2", v)}
          />
        </div>
      </Sekcia>

      <AdresaSekcia l={l} zmen={zmen} povinna />
      <UcetSekcia l={l} zmen={zmen} />
      <PracaSekcia l={l} zmen={zmen} povinne dohoda={dohoda} />
    </>
  );
}

function AdresaSekcia({ l, zmen, povinna }: Casti & { povinna?: boolean }) {
  const { t } = useT();
  const a = l.adresa ?? null;
  if (!a && !povinna)
    return (
      <Sekcia nadpis="Adresa trvalého pobytu">
        <button
          type="button"
          className={tlacidloObrys}
          onClick={() => zmen("adresa", { ...prazdnaAdresa })}
        >
          {t("Zmeniť adresu")}
        </button>
      </Sekcia>
    );
  const x = a ?? prazdnaAdresa;
  const z = (k: string, v: string) => zmen("adresa", { ...x, [k]: v });
  return (
    <Sekcia nadpis="Adresa trvalého pobytu">
      <div className="grid gap-3 sm:grid-cols-6">
        <Pole
          className="sm:col-span-3"
          nazov="Ulica"
          hodnota={x.ulica}
          zmen={(v) => z("ulica", v)}
          maxLength={30}
        />
        <Pole nazov="Súpisné číslo" hodnota={x.supCislo} zmen={(v) => z("supCislo", v)} />
        <Pole
          className="sm:col-span-2"
          nazov="Orientačné číslo"
          hodnota={x.oCislo}
          zmen={(v) => z("oCislo", v)}
          maxLength={5}
        />
        <Pole
          className="sm:col-span-3"
          nazov="Obec"
          povinne
          hodnota={x.obec}
          zmen={(v) => z("obec", v)}
          maxLength={50}
        />
        <Pole
          nazov="PSČ"
          povinne
          hodnota={x.psc}
          zmen={(v) => z("psc", v.replace(/\s/g, ""))}
          inputMode="numeric"
        />
        <Pole
          className="sm:col-span-2"
          nazov="Štát"
          povinne
          hodnota={x.stat}
          zmen={(v) => z("stat", v.toUpperCase().slice(0, 2))}
          maxLength={2}
        />
      </div>
      <p className="mt-2 text-xs text-muted-foreground">
        {t("Číslo domu: aspoň súpisné alebo orientačné.")}
      </p>
    </Sekcia>
  );
}

function UcetSekcia({ l, zmen }: Casti) {
  const { t } = useT();
  const u = l.ucet ?? { sposobVyplaty: "1" };
  return (
    <Sekcia nadpis="Výplata dávok">
      <div className="grid gap-3 sm:grid-cols-3">
        <Vyber
          nazov="Spôsob výplaty"
          hodnota={u.sposobVyplaty}
          zmen={(v) => zmen("ucet", { ...u, sposobVyplaty: v })}
          moznosti={[
            { kod: "0", nazov: "Na účet" },
            { kod: "1", nazov: "V hotovosti" },
          ]}
        />
        {u.sposobVyplaty === "0" ? (
          <Pole
            className="sm:col-span-2"
            nazov="IBAN"
            povinne
            hodnota={u.iban}
            zmen={(v) => zmen("ucet", { ...u, iban: v.toUpperCase() })}
            napoveda={t("Pri výplate na účet je IBAN povinný.")}
          />
        ) : null}
      </div>
    </Sekcia>
  );
}

function PracaSekcia({
  l,
  zmen,
  povinne,
  dohoda,
}: Casti & { povinne?: boolean; dohoda?: boolean }) {
  const { t } = useT();
  return (
    <Sekcia nadpis="Výkon práce">
      <div className="grid gap-3 sm:grid-cols-3">
        <Pole
          nazov="Miesto výkonu práce (kód obce)"
          povinne={povinne}
          hodnota={l.miestoVykonuPrace}
          zmen={(v) => zmen("miestoVykonuPrace", v.replace(/\D/g, "").slice(0, 6))}
          inputMode="numeric"
          maxLength={6}
          placeholder="528595"
          napoveda={
            <>
              {t(
                "6-miestny kód obce. Pomôcka: 500000 celé Slovensko, 999999 zahraničie, 900000 nedá sa určiť.",
              )}{" "}
              <span className="flex flex-wrap gap-1 pt-1">
                {["500000", "999999", "900000"].map((k) => (
                  <button
                    key={k}
                    type="button"
                    className="rounded border border-border px-1.5 py-0.5 text-[11px] hover:bg-accent"
                    onClick={() => zmen("miestoVykonuPrace", k)}
                  >
                    {k}
                  </button>
                ))}
              </span>
            </>
          }
        />
        <Pole
          nazov="Druh práce (SK ISCO)"
          povinne={povinne}
          hodnota={l.druhVykonavanejPrace}
          zmen={(v) => zmen("druhVykonavanejPrace", v.replace(/\D/g, "").slice(0, 7))}
          inputMode="numeric"
          maxLength={7}
          placeholder="2512001"
          napoveda={t("Kód SK ISCO-08, 4 až 7 číslic; 9999999 ak kód neexistuje.")}
        />
        <Pole
          nazov="Týždenný rozsah (hodiny)"
          povinne={povinne}
          hodnota={l.rozsahPracovnehoCasu}
          zmen={(v) => zmen("rozsahPracovnehoCasu", v)}
          inputMode="decimal"
          placeholder={dohoda ? "99,99" : "40"}
          napoveda={t("Pri dohode bez určeného rozsahu 99,99.")}
        />
      </div>
    </Sekcia>
  );
}

function Odhlaska({ l, zmen }: Casti) {
  const { t } = useT();
  return (
    <Sekcia nadpis="Odhláška">
      <div className="grid gap-3 sm:grid-cols-3">
        <Vyber
          nazov="Druh poistenia"
          hodnota={l.druh}
          zmen={(v) => zmen("druh", v)}
          moznosti={[
            { kod: "PP", nazov: "Pracovný pomer – pravidelný príjem" },
            { kod: "NP", nazov: "Pracovný pomer – nepravidelný príjem" },
            { kod: "D", nazov: "Dohoda" },
          ]}
        />
        <Pole
          nazov="Vznik poistenia"
          povinne={l.druh !== "D"}
          typ="date"
          hodnota={l.datVzniku}
          zmen={(v) => zmen("datVzniku", v)}
        />
        <Pole
          nazov="Zánik poistenia"
          povinne
          typ="date"
          hodnota={l.datZaniku}
          zmen={(v) => zmen("datZaniku", v)}
        />
        {l.druh === "D" ? (
          <Pole
            nazov="Vznik právneho vzťahu (dohoda)"
            typ="date"
            hodnota={l.datVznikPV}
            zmen={(v) => zmen("datVznikPV", v)}
          />
        ) : null}
      </div>
    </Sekcia>
  );
}

function Zmena({ l, zmen }: Casti) {
  const { t } = useT();
  return (
    <>
      <Sekcia nadpis="Zmena">
        <div className="grid gap-3 sm:grid-cols-3">
          <Pole
            nazov="Zmena platí od"
            povinne
            typ="date"
            hodnota={l.datUplatnenia}
            zmen={(v) => zmen("datUplatnenia", v)}
          />
          <Pole
            nazov="Štátna príslušnosť"
            hodnota={l.statP}
            zmen={(v) => zmen("statP", v.toUpperCase().slice(0, 2) || null)}
            maxLength={2}
          />
          <Vyber
            nazov="Typ právneho vzťahu"
            hodnota={l.zecPomer}
            zmen={(v) => zmen("zecPomer", v ? Number(v) : null)}
            moznosti={MOZNOSTI_POMER}
            prazdna="— bez zmeny —"
          />
        </div>
        <p className="mt-3 text-xs text-muted-foreground">
          {t("Vyplňte len to, čo sa mení. Prázdne polia sa do zmeny neposielajú.")}
        </p>
      </Sekcia>
      <AdresaSekcia l={l} zmen={zmen} />
      <UcetSekcia l={l} zmen={zmen} />
      <PracaSekcia l={l} zmen={zmen} />
    </>
  );
}

function Prerusenie({ l, zmen }: Casti) {
  const { t } = useT();
  const v = l.vznik ?? { datum: "", dovod: 1 };
  return (
    <Sekcia nadpis="Prerušenie poistenia">
      <div className="grid gap-3 sm:grid-cols-3">
        <Pole
          nazov="Začiatok prerušenia"
          typ="date"
          hodnota={v.datum}
          zmen={(x) => zmen("vznik", { ...v, datum: x })}
        />
        <Vyber
          nazov="Dôvod prerušenia (číslo)"
          hodnota={v.dovod}
          zmen={(x) => zmen("vznik", { ...v, dovod: Number(x) })}
          moznosti={DOVODY_PRERUSENIA.map((d) => ({
            kod: d.kod,
            nazov: `${d.kod} – ${t(d.popis)}`,
            bezPrekladu: true,
          }))}
        />
        <Pole
          nazov="Koniec prerušenia"
          typ="date"
          hodnota={l.zanik}
          zmen={(x) => zmen("zanik", x || null)}
        />
      </div>
      <p className={`${info} mt-3`}>
        {t(
          "Do Sociálnej poisťovne ide len číslo dôvodu. Krátke popisy sú z poznámky v schéme SP, ktorá sama upozorňuje, že zoznam nemusí byť aktuálny — záväzný je v poučení k registračnému listu na socpoist.sk.",
        )}
      </p>
      <p className="mt-2 text-xs text-muted-foreground">
        {t("Vyplňte začiatok, koniec, alebo oboje (keď prerušenie už skončilo).")}
      </p>
    </Sekcia>
  );
}
