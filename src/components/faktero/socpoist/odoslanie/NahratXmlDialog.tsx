/*
  Nahratie hotového XML z mzdového programu a odoslanie do Sociálnej
  poisťovne. Rozbor (druh, VS, obdobie, súčty) beží hneď v prehliadači
  (`rozborXml`), kontrolu proti XSD robí server (`rozborSuboruSpFn`).
  Server pri odoslaní všetko skontroluje znova.
*/
import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { FileUp, Loader2, Send } from "lucide-react";
import { useT } from "@/lib/i18n/useT";
import { lokalJazyka } from "@/lib/i18n/jazyk";
import { potvrd } from "@/lib/potvrdenie";
import {
  odosliSuborSpFn,
  rozborSuboruSpFn,
  stavSpFn,
} from "@/lib/faktero/socialna-poistovna.functions";
import {
  MAX_VELKOST_XML,
  NAZVY_DRUHOV,
  rozborXml,
  type DruhDokumentu,
  type RozborXml,
} from "@/lib/faktero/socpoist/nahrane-xml";
import { TYPY_RL } from "@/lib/faktero/socpoist/rlfo";
import { NahladXml } from "./NahladXml";
import { StavOdoslania } from "./StavOdoslania";
import {
  Okno,
  Pole,
  Udaj,
  VysledokXsd,
  Vyber,
  ZoznamHlasok,
  chybaBox,
  eur,
  info,
  jeDuplicita,
  odosliSOpakovanim,
  tlacidlo,
  tlacidloObrys,
  varovanie,
} from "./spolocne";

type Druh = DruhDokumentu;
/** Druhy, ku ktorým SP nezverejnila XSD — server ich proti schéme neoverí. */
const BEZ_XSD: Druh[] = ["up", "pdgp", "opln"];

type Subor = {
  nazov: string;
  text: string;
  velkost: number;
  upozornenie: string | null;
  /** Obsah nie je platné UTF-8 — odoslať sa nedá (SP chce UTF-8). */
  nieUtf8: boolean;
};
type Xsd = { overene: boolean; chyby: string[]; dovod?: string } | null;

export function NahratXmlDialog(p: {
  companyId: string;
  predvolenyDruh?: "rlfo" | "mv" | "vpp" | "eldp" | "up" | "pdgp" | "opln" | "szco";
  otvorene: boolean;
  zavriet: () => void;
  poOdoslani?: () => void;
}) {
  if (!p.otvorene) return null;
  return <Obsah {...p} />;
}

function Obsah({
  companyId,
  predvolenyDruh,
  zavriet,
  poOdoslani,
}: {
  companyId: string;
  predvolenyDruh?: Druh;
  zavriet: () => void;
  poOdoslani?: () => void;
}) {
  const { t, jazyk } = useT();
  const lokal = lokalJazyka(jazyk);
  const stavFn = useServerFn(stavSpFn);
  const rozborFn = useServerFn(rozborSuboruSpFn);
  const odosliFn = useServerFn(odosliSuborSpFn);
  const vstup = useRef<HTMLInputElement>(null);

  const [druh, setDruh] = useState<Druh>(predvolenyDruh ?? "mv");
  const [subor, setSubor] = useState<Subor | null>(null);
  const [chybaSuboru, setChybaSuboru] = useState<string | null>(null);
  const [nazov, setNazov] = useState("");
  const [vsFirmy, setVsFirmy] = useState<string | null>(null);
  const [mozeOdosielat, setMozeOdosielat] = useState(false);
  const [xsd, setXsd] = useState<Xsd | undefined>(undefined);
  const [rozborServer, setRozborServer] = useState<RozborXml | null>(null);
  const [overujem, setOverujem] = useState(false);
  const [odosielam, setOdosielam] = useState(false);
  const [chybaAkcie, setChybaAkcie] = useState<string | null>(null);
  const [odoslaneId, setOdoslaneId] = useState<string | null>(null);

  useEffect(() => {
    stavFn({ data: { company_id: companyId } })
      .then((s: any) => {
        setVsFirmy(s?.pripojenie?.vs ?? null);
        setMozeOdosielat(Boolean(s?.mozeOdosielat));
      })
      .catch(() => undefined);
  }, [stavFn, companyId]);

  // Okamžitý rozbor v prehliadači (VS porovná s VS firmy zo stavu pripojenia).
  const rozbor: RozborXml | null = subor
    ? rozborXml(subor.text, druh, druh === "szco" ? null : vsFirmy)
    : null;

  // Kontrola na serveri (XSD) — po výbere súboru alebo zmene druhu.
  useEffect(() => {
    if (!subor) return;
    let zrusene = false;
    setXsd(undefined);
    setRozborServer(null);
    setOverujem(true);
    rozborFn({ data: { company_id: companyId, druh, xml: subor.text } })
      .then((r: any) => {
        if (zrusene) return;
        setXsd(r.xsd ?? null);
        setRozborServer(r.rozbor ?? null);
      })
      .catch(
        (e) => !zrusene && setChybaAkcie((e as Error)?.message ?? "Kontrola na serveri zlyhala."),
      )
      .finally(() => !zrusene && setOverujem(false));
    return () => {
      zrusene = true;
    };
  }, [subor, druh, rozborFn, companyId]);

  async function vyberSubor(f: File | undefined) {
    setChybaSuboru(null);
    setChybaAkcie(null);
    setSubor(null);
    if (!f) return;
    if (f.size > MAX_VELKOST_XML) {
      setChybaSuboru(t("Súbor je väčší ako 5 MB. Väčší výkaz rozdeľte v mzdovom programe."));
      return;
    }
    const buf = await f.arrayBuffer();
    let text: string;
    let upozornenie: string | null = null;
    let nieUtf8 = false;
    try {
      text = new TextDecoder("utf-8", { fatal: true }).decode(buf);
    } catch {
      // Nie je platné UTF-8 — najčastejšie windows-1250 zo starších mzdových programov.
      text = new TextDecoder("windows-1250").decode(buf);
      nieUtf8 = true;
      upozornenie = t(
        "Súbor nie je v kódovaní UTF-8 (vyzerá na windows-1250). Sociálna poisťovňa očakáva UTF-8 — uložte ho v mzdovom programe ako UTF-8, takto ho Faktero neodošle.",
      );
    }
    if (!upozornenie && /<\?xml[^>]*encoding=["'](windows-1250|cp1250)["']/i.test(text))
      upozornenie = t(
        "Súbor deklaruje kódovanie windows-1250, hoci obsah je v UTF-8. Opravte hlavičku v mzdovom programe.",
      );
    setSubor({ nazov: f.name, text, velkost: f.size, upozornenie, nieUtf8 });
    // Druh podľa koreňa súboru, ak ho rozbor pozná.
    const zisteny = rozborXml(text, null, null).druh;
    if (zisteny && zisteny !== druh && !(druh === "mv" && zisteny === "vpp")) setDruh(zisteny);
  }

  const chyby = [...new Set([...(rozbor?.chyby ?? []), ...(rozborServer?.chyby ?? [])])];
  const varovania = [
    ...new Set([...(rozbor?.varovania ?? []), ...(rozborServer?.varovania ?? [])]),
  ];
  const xsdZle = Boolean(xsd?.overene && xsd.chyby.length);
  const mozeOdoslat = Boolean(
    subor && rozbor && !subor.nieUtf8 && !chyby.length && !xsdZle && !overujem && mozeOdosielat,
  );

  const odosliRaz = (aj: boolean) =>
    odosliFn({
      data: {
        company_id: companyId,
        druh,
        xml: subor!.text,
        nazov: nazov.trim(),
        aj_po_neistom: aj,
      },
    });

  async function odoslat() {
    if (!subor || !rozbor) return;
    const ano = await potvrd(
      `${t("Odoslať súbor do Sociálnej poisťovne?")}\n${t(NAZVY_DRUHOV[druh])}${rozbor.obdobie ? ` · ${rozbor.obdobie}` : ""} · ${t(
        "{n} riadkov",
        { n: rozbor.pocetRiadkov },
      )}\n${subor.nazov}\n${t("Dokument sa odošle ostro — Sociálna poisťovňa ho spracuje ako podanie zamestnávateľa.")}`,
      { potvrdit: t("Odoslať") },
    );
    if (!ano) return;
    setOdosielam(true);
    setChybaAkcie(null);
    try {
      const id = await odosliSOpakovanim(odosliRaz, t);
      if (id) {
        setOdoslaneId(id);
        poOdoslani?.();
      }
    } catch (e) {
      setChybaAkcie((e as Error)?.message ?? "Odoslanie sa nepodarilo.");
    } finally {
      setOdosielam(false);
    }
  }

  return (
    <Okno
      nadpis={t("Nahrať XML do Sociálnej poisťovne")}
      popis={t(
        "Hotový výkaz alebo registračný list z mzdového programu. Faktero ho skontroluje a odošle bez zmeny.",
      )}
      zavriet={zavriet}
      paticka={
        odoslaneId ? (
          <button type="button" className={tlacidlo} onClick={zavriet}>
            {t("Zavrieť")}
          </button>
        ) : (
          <>
            <button type="button" className={tlacidloObrys} onClick={zavriet}>
              {t("Zrušiť")}
            </button>
            <button
              type="button"
              className={tlacidlo}
              onClick={odoslat}
              disabled={!mozeOdoslat || odosielam}
            >
              {odosielam ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}
              {t("Odoslať do Sociálnej poisťovne")}
            </button>
          </>
        )
      }
    >
      {odoslaneId ? (
        <StavOdoslania
          companyId={companyId}
          id={odoslaneId}
          odoslatZnova={async (aj) => (await odosliRaz(aj)).id}
        />
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <Vyber
              nazov="Druh dokumentu"
              hodnota={druh}
              zmen={(v) => setDruh(v as Druh)}
              moznosti={(Object.keys(NAZVY_DRUHOV) as Druh[]).map((k) => ({
                kod: k,
                nazov: NAZVY_DRUHOV[k],
              }))}
            />
            <Pole
              nazov="Názov v zozname odoslaných (nepovinné)"
              hodnota={nazov}
              zmen={setNazov}
              maxLength={200}
              placeholder="napr. Mesačný výkaz 11/2026"
            />
          </div>
          {BEZ_XSD.includes(druh) ? (
            <p className={info}>
              {t(
                "K tomuto druhu dokumentu Sociálna poisťovňa nezverejnila schému (XSD) — Faktero overí len, či je súbor platné XML. Obsah skontroluje SP pri prijatí.",
              )}
            </p>
          ) : null}

          <div className="rounded-lg border border-dashed border-border p-4 text-center">
            <input
              ref={vstup}
              type="file"
              accept=".xml,application/xml,text/xml"
              className="sr-only"
              onChange={(e) => void vyberSubor(e.target.files?.[0])}
              aria-label={t("Vybrať XML súbor")}
            />
            <button type="button" className={tlacidloObrys} onClick={() => vstup.current?.click()}>
              <FileUp className="h-4 w-4" /> {subor ? t("Vybrať iný súbor") : t("Vybrať XML súbor")}
            </button>
            <p className="mt-2 text-xs text-muted-foreground">
              {subor
                ? t("{nazov} · {kb} kB", {
                    nazov: subor.nazov,
                    kb: Math.max(1, Math.round(subor.velkost / 1024)),
                  })
                : t("Súbor .xml v kódovaní UTF-8, najviac 5 MB.")}
            </p>
          </div>

          {chybaSuboru ? <p className={chybaBox}>{chybaSuboru}</p> : null}
          {subor?.upozornenie ? <p className={varovanie}>{subor.upozornenie}</p> : null}

          {subor && rozbor ? (
            <NahladXml xml={subor.text} nazovSuboru={subor.nazov}>
              <div className="rounded-lg border border-border px-3 py-1">
                <Udaj nazov="Rozpoznaný dokument">
                  {rozbor.druh ? t(NAZVY_DRUHOV[rozbor.druh]) : t("neznámy")}{" "}
                  <span className="text-xs font-normal text-muted-foreground">
                    &lt;{rozbor.koren}&gt;
                  </span>
                </Udaj>
                {rozbor.namespace ? (
                  <Udaj nazov="Verzia (namespace)">
                    <span className="break-all text-xs">{rozbor.namespace}</span>
                  </Udaj>
                ) : null}
                <Udaj nazov="Variabilný symbol">
                  {rozbor.vs ?? "—"}
                  {rozbor.vs && vsFirmy ? (
                    rozbor.vs === vsFirmy ? (
                      <span className="ml-1 text-emerald-700 dark:text-emerald-400">
                        ✓ {t("VS firmy")}
                      </span>
                    ) : (
                      <span className="ml-1 text-destructive">
                        ✗ {t("firma má {vs}", { vs: vsFirmy })}
                      </span>
                    )
                  ) : null}
                </Udaj>
                {rozbor.obdobie ? <Udaj nazov="Obdobie">{rozbor.obdobie}</Udaj> : null}
                <Udaj nazov="Počet riadkov">{rozbor.pocetRiadkov}</Udaj>
                {rozbor.typy.length ? (
                  <Udaj nazov="Typy listov">
                    {rozbor.typy
                      .map((x) =>
                        x in TYPY_RL ? `${x} ${t(TYPY_RL[x as keyof typeof TYPY_RL])}` : x,
                      )
                      .join(", ")}
                  </Udaj>
                ) : null}
                {rozbor.spoluPoistne != null ? (
                  <Udaj nazov="Poistné spolu v hlavičke">{eur(rozbor.spoluPoistne, lokal)}</Udaj>
                ) : null}
                {rozbor.sucetRiadkov != null ? (
                  <Udaj nazov="Súčet riadkov">
                    {eur(rozbor.sucetRiadkov, lokal)}{" "}
                    {rozbor.spoluPoistne != null ? (
                      Math.abs(rozbor.spoluPoistne - rozbor.sucetRiadkov) <= 0.005 ? (
                        <span className="text-emerald-700 dark:text-emerald-400">✓</span>
                      ) : (
                        <span className="text-destructive">✗</span>
                      )
                    ) : null}
                  </Udaj>
                ) : null}
              </div>
            </NahladXml>
          ) : null}

          {subor ? (
            <>
              <ZoznamHlasok nadpis="Chyby — súbor sa nedá odoslať" hlasky={chyby} druh="chyba" />
              <ZoznamHlasok nadpis="Upozornenia" hlasky={varovania} druh="varovanie" />
              {overujem ? (
                <p className={`${info} flex items-center gap-2`}>
                  <Loader2 className="h-4 w-4 animate-spin" />{" "}
                  {t("Overujem súbor proti schéme SP…")}
                </p>
              ) : xsd !== undefined ? (
                <VysledokXsd xsd={xsd} />
              ) : null}
            </>
          ) : null}

          {chybaAkcie ? (
            <p className={chybaBox} role="alert">
              {jeDuplicita(chybaAkcie) ? (
                <strong>{t("Dokument sa neodoslal druhýkrát.")} </strong>
              ) : null}
              {t(chybaAkcie)}
            </p>
          ) : null}
          {!mozeOdosielat ? (
            <p className="text-xs text-muted-foreground">
              {t("Odosielať môže správca firmy alebo používateľ s právom upravovať Zamestnancov.")}
            </p>
          ) : null}
        </>
      )}
    </Okno>
  );
}
