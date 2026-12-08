/*
  Oznámenie zamestnávateľa k elektronickej PN (ePN) alebo k nemocenskej
  dávke (ND). Telá podľa OpenAPI SP (`socpoist/oznamenia.ts`), kontrola
  `chybyOznamenia` beží priebežne, server ju pri odoslaní zopakuje.
*/
import { useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, Plus, Send, Trash2 } from "lucide-react";
import { useT } from "@/lib/i18n/useT";
import { potvrd } from "@/lib/potvrdenie";
import { oznamenieSpFn } from "@/lib/faktero/socialna-poistovna.functions";
import {
  TYP_ND_VZ_POCAS_DAVKY,
  TYPY_ND,
  TYPY_OZNAMENI_EPN,
  chybyOznamenia,
  mesiacRok,
  type TypOznameniaEpn,
} from "@/lib/faktero/socpoist/oznamenia";
import { StavOdoslania } from "./StavOdoslania";
import {
  Okno,
  Pole,
  Vyber,
  Zaskrtavacie,
  ZoznamHlasok,
  chybaBox,
  info,
  jeDuplicita,
  odosliSOpakovanim,
  tlacidlo,
  tlacidloObrys,
  uspechBox,
} from "./spolocne";

type Typ = "OS" | "MAT" | "TEH";
type Obdobie = {
  obdobieOd: string;
  obdobieDo: string;
  jePrijemZaPracu: boolean;
  akyPrijem: string;
};

export function OznamenieDialog(p: {
  companyId: string;
  kanal: "epn" | "nd";
  typ?: Typ;
  predvyplnene?: Record<string, unknown>;
  otvorene: boolean;
  zavriet: () => void;
  poOdoslani?: () => void;
}) {
  if (!p.otvorene) return null;
  return <Obsah {...p} />;
}

/** Bez prázdnych reťazcov a null — SP ich nechce. */
function ocisti(o: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(o)) {
    if (v === "" || v == null) continue;
    out[k] = typeof v === "string" ? v.trim() : v;
  }
  return out;
}

function Obsah({
  companyId,
  kanal,
  typ: typVstup,
  predvyplnene,
  zavriet,
  poOdoslani,
}: {
  companyId: string;
  kanal: "epn" | "nd";
  typ?: Typ;
  predvyplnene?: Record<string, unknown>;
  zavriet: () => void;
  poOdoslani?: () => void;
}) {
  const { t } = useT();
  const odosliFn = useServerFn(oznamenieSpFn);
  const [epn, setEpn] = useState<Record<string, any>>(() => ({
    typOznamenia: "POTVR_VZNIK_DPN",
    sposobVyplatyMzdy: "UCET",
    pozadujemeVykonat: true,
    ...(kanal === "epn" ? (predvyplnene ?? {}) : {}),
  }));
  const [typNd, setTypNd] = useState<Typ>(typVstup ?? "OS");
  const [nd, setNd] = useState<Record<string, any>>(() => {
    const p: Record<string, any> = kanal === "nd" ? { ...(predvyplnene ?? {}) } : {};
    return {
      idDokladuND: p.idDokladuND ?? "",
      obdobie: typeof p.mesiacRok === "string" ? p.mesiacRok : "",
      typOznamenia: p.typOznamenia ?? "RIADNY",
      obdobia: (Array.isArray(p.obdobia) && p.obdobia.length
        ? p.obdobia
        : [{ obdobieOd: "", obdobieDo: "", jePrijemZaPracu: true, akyPrijem: "" }]) as Obdobie[],
    };
  });
  const [popisZaznamu, setPopis] = useState("");
  const [odosielam, setOdosielam] = useState(false);
  const [chybaAkcie, setChybaAkcie] = useState<string | null>(null);
  const [odoslaneId, setOdoslaneId] = useState<string | null>(null);
  const [ukazChyby, setUkazChyby] = useState(false);

  const zmenEpn = (k: string, v: unknown) => {
    setChybaAkcie(null);
    setEpn((e) => ({ ...e, [k]: v }));
  };
  const zmenNd = (k: string, v: unknown) => {
    setChybaAkcie(null);
    setNd((e) => ({ ...e, [k]: v }));
  };
  const zmenObdobie = (i: number, z: Partial<Obdobie>) =>
    zmenNd(
      "obdobia",
      (nd.obdobia as Obdobie[]).map((o, j) => (j === i ? { ...o, ...z } : o)),
    );

  const telo = useMemo<Record<string, unknown>>(() => {
    if (kanal === "epn") {
      const typ = epn.typOznamenia as TypOznameniaEpn;
      const zaklad = {
        typOznamenia: typ,
        potvrdenieDpn: epn.potvrdenieDpn ? Number(epn.potvrdenieDpn) : null,
      };
      if (typ === "POTVR_VZNIK_DPN") {
        const s = epn.sposobVyplatyMzdy;
        const banka =
          s === "ZAHR_BANKOVY_UCET"
            ? {
                swiftKodBankyVyplaty: epn.swiftKodBankyVyplaty,
                nazovBankyVyplaty: epn.nazovBankyVyplaty,
                ulicaBankyVyplaty: epn.ulicaBankyVyplaty,
                cisloBankyVyplaty: epn.cisloBankyVyplaty,
                pscBankyVyplaty: epn.pscBankyVyplaty,
                obecBankyVyplaty: epn.obecBankyVyplaty,
                statBankyVyplaty: epn.statBankyVyplaty,
              }
            : {};
        const adresa =
          s === "HOTOVOST"
            ? {
                ulicaVyplaty: epn.ulicaVyplaty,
                popisneCisloVyplaty: epn.popisneCisloVyplaty,
                orientacneCisloVyplaty: epn.orientacneCisloVyplaty,
                mestoVyplaty: epn.mestoVyplaty,
                pscVyplaty: epn.pscVyplaty,
                statVyplaty: epn.statVyplaty,
              }
            : {};
        return ocisti({
          ...zaklad,
          poslednyDenPrace: epn.poslednyDenPrace,
          sposobVyplatyMzdy: s,
          ucetVyplaty:
            s !== "HOTOVOST"
              ? String(epn.ucetVyplaty ?? "")
                  .replace(/\s/g, "")
                  .toUpperCase()
              : null,
          ...banka,
          ...adresa,
          poznamkaVyplaty: epn.poznamkaVyplaty,
        });
      }
      if (typ === "POTVR_NAHR_PRIJMU")
        return ocisti({
          ...zaklad,
          obdobieOd: epn.obdobieOd,
          obdobieDo: epn.obdobieDo,
          vyplatenaNahradaPrijmu: epn.vyplatenaNahradaPrijmu,
        });
      return ocisti({
        ...zaklad,
        pozadujemeVykonat: Boolean(epn.pozadujemeVykonat),
        zdovodneniePodnetu: epn.zdovodneniePodnetu,
      });
    }
    return ocisti({
      typNd: TYP_ND_VZ_POCAS_DAVKY,
      idDokladuND: nd.idDokladuND,
      mesiacRok: nd.obdobie ? mesiacRok(nd.obdobie) : null,
      typOznamenia: nd.typOznamenia,
      obdobia: (nd.obdobia as Obdobie[])
        .filter((o) => o.obdobieOd || o.obdobieDo)
        .map((o) => ocisti({ ...o, akyPrijem: o.jePrijemZaPracu ? o.akyPrijem : null })),
    });
  }, [kanal, epn, nd]);

  const chyby = chybyOznamenia(kanal, telo as any);

  const odosliRaz = (aj: boolean) =>
    odosliFn({
      data: {
        company_id: companyId,
        kanal,
        typ: kanal === "nd" ? typNd : undefined,
        telo,
        popis: popisZaznamu.trim(),
        aj_po_neistom: aj,
      },
    });

  async function odoslat() {
    setUkazChyby(true);
    if (chyby.length) return;
    const nazov =
      kanal === "epn"
        ? t(TYPY_OZNAMENI_EPN[epn.typOznamenia as TypOznameniaEpn])
        : t("Príjem počas dávky — {davka}", { davka: t(TYPY_ND[typNd]) });
    const ano = await potvrd(
      `${t("Odoslať oznámenie do Sociálnej poisťovne?")}\n${nazov}\n${
        kanal === "epn"
          ? t("Potvrdenie o PN č. {cislo}", { cislo: String(epn.potvrdenieDpn ?? "") })
          : t("Doklad dávky {id}", { id: String(nd.idDokladuND ?? "") })
      }`,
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
      nadpis={
        kanal === "epn" ? t("Oznámenie k elektronickej PN") : t("Oznámenie k nemocenskej dávke")
      }
      popis={
        kanal === "epn"
          ? t("Potvrdenie vzniku PN, náhrada príjmu alebo podnet na kontrolu liečebného režimu.")
          : t("Oznámenie o príjme zamestnanca počas poberania dávky.")
      }
      zavriet={zavriet}
      sirka="max-w-2xl"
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
              disabled={odosielam || (ukazChyby && chyby.length > 0)}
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
          {kanal === "epn" ? <FormularEpn e={epn} zmen={zmenEpn} /> : null}
          {kanal === "nd" ? (
            <div className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <Vyber
                  nazov="Dávka"
                  hodnota={typNd}
                  zmen={(v) => setTypNd(v as Typ)}
                  moznosti={(Object.keys(TYPY_ND) as Typ[]).map((k) => ({
                    kod: k,
                    nazov: TYPY_ND[k],
                  }))}
                />
                <Pole
                  nazov="Číslo dokladu dávky"
                  povinne
                  hodnota={nd.idDokladuND}
                  zmen={(v) => zmenNd("idDokladuND", v)}
                  napoveda={t("Z detailu dávky v Sociálnej poisťovni.")}
                />
                <Pole
                  nazov="Mesiac"
                  povinne
                  typ="month"
                  hodnota={nd.obdobie}
                  zmen={(v) => zmenNd("obdobie", v)}
                />
                <Vyber
                  nazov="Typ oznámenia"
                  hodnota={nd.typOznamenia}
                  zmen={(v) => zmenNd("typOznamenia", v)}
                  moznosti={[
                    { kod: "RIADNY", nazov: "Riadne" },
                    { kod: "OPRAVNY", nazov: "Opravné" },
                  ]}
                />
              </div>
              <div className="space-y-2">
                <div className="text-xs font-semibold text-muted-foreground">
                  {t("Obdobia príjmu")}
                </div>
                {(nd.obdobia as Obdobie[]).map((o, i) => (
                  <div key={i} className="rounded-lg border border-border p-3">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Pole
                        nazov="Od"
                        typ="date"
                        hodnota={o.obdobieOd}
                        zmen={(v) => zmenObdobie(i, { obdobieOd: v })}
                      />
                      <Pole
                        nazov="Do"
                        typ="date"
                        hodnota={o.obdobieDo}
                        zmen={(v) => zmenObdobie(i, { obdobieDo: v })}
                      />
                      <Zaskrtavacie
                        nazov="Príjem za prácu"
                        hodnota={o.jePrijemZaPracu}
                        zmen={(v) => zmenObdobie(i, { jePrijemZaPracu: v })}
                      />
                      {o.jePrijemZaPracu ? (
                        <Pole
                          nazov="Aký príjem"
                          hodnota={o.akyPrijem}
                          zmen={(v) => zmenObdobie(i, { akyPrijem: v })}
                        />
                      ) : null}
                    </div>
                    {(nd.obdobia as Obdobie[]).length > 1 ? (
                      <button
                        type="button"
                        className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-destructive hover:underline"
                        onClick={() =>
                          zmenNd(
                            "obdobia",
                            (nd.obdobia as Obdobie[]).filter((_, j) => j !== i),
                          )
                        }
                      >
                        <Trash2 className="h-3.5 w-3.5" /> {t("Odobrať obdobie")}
                      </button>
                    ) : null}
                  </div>
                ))}
                <button
                  type="button"
                  className={tlacidloObrys}
                  onClick={() =>
                    zmenNd("obdobia", [
                      ...(nd.obdobia as Obdobie[]),
                      { obdobieOd: "", obdobieDo: "", jePrijemZaPracu: true, akyPrijem: "" },
                    ])
                  }
                >
                  <Plus className="h-4 w-4" /> {t("Pridať obdobie")}
                </button>
              </div>
              <p className={info}>
                {t(
                  "Hodnoty rozlíšenia druhu oznámenia (typNd) Sociálna poisťovňa v dokumentácii neuvádza — overíme ich pri prvom ostrom podaní. Ak SP oznámenie odmietne, ozvite sa nám.",
                )}
              </p>
            </div>
          ) : null}

          <Pole
            nazov="Popis v zozname odoslaných (nepovinné)"
            hodnota={popisZaznamu}
            zmen={setPopis}
            maxLength={200}
          />

          {ukazChyby || chyby.length === 0 ? (
            chyby.length ? (
              <ZoznamHlasok nadpis="Pred odoslaním doplňte" hlasky={chyby} druh="chyba" />
            ) : (
              <p className={uspechBox}>{t("Povinné údaje sú vyplnené.")}</p>
            )
          ) : null}

          <details className="rounded-lg border border-border px-3 py-2 text-sm">
            <summary className="cursor-pointer font-semibold">{t("Čo sa odošle")}</summary>
            <pre className="mt-2 max-h-64 overflow-auto rounded bg-muted/30 p-2 text-xs">
              {JSON.stringify(telo, null, 2)}
            </pre>
          </details>

          {chybaAkcie ? (
            <p className={chybaBox} role="alert">
              {jeDuplicita(chybaAkcie) ? (
                <strong>{t("Dokument sa neodoslal druhýkrát.")} </strong>
              ) : null}
              {t(chybaAkcie)}
            </p>
          ) : null}
        </>
      )}
    </Okno>
  );
}

function FormularEpn({
  e,
  zmen,
}: {
  e: Record<string, any>;
  zmen: (k: string, v: unknown) => void;
}) {
  const { t } = useT();
  const typ = e.typOznamenia as TypOznameniaEpn;
  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <Vyber
          nazov="Druh oznámenia"
          hodnota={typ}
          zmen={(v) => zmen("typOznamenia", v)}
          moznosti={(Object.keys(TYPY_OZNAMENI_EPN) as TypOznameniaEpn[]).map((k) => ({
            kod: k,
            nazov: TYPY_OZNAMENI_EPN[k],
          }))}
        />
        <Pole
          nazov="Číslo potvrdenia o PN"
          povinne
          inputMode="numeric"
          hodnota={e.potvrdenieDpn}
          zmen={(v) => zmen("potvrdenieDpn", v.replace(/\D/g, ""))}
          napoveda={t("Z detailu ePN zamestnanca.")}
        />
      </div>

      {typ === "POTVR_VZNIK_DPN" ? (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <Pole
              nazov="Posledný deň práce"
              povinne
              typ="date"
              hodnota={e.poslednyDenPrace}
              zmen={(v) => zmen("poslednyDenPrace", v)}
            />
            <Vyber
              nazov="Spôsob výplaty"
              povinne
              hodnota={e.sposobVyplatyMzdy}
              zmen={(v) => zmen("sposobVyplatyMzdy", v)}
              moznosti={[
                { kod: "UCET", nazov: "Na účet v SR" },
                { kod: "ZAHR_BANKOVY_UCET", nazov: "Na účet v zahraničí" },
                { kod: "HOTOVOST", nazov: "V hotovosti" },
              ]}
            />
            {e.sposobVyplatyMzdy !== "HOTOVOST" ? (
              <Pole
                className="sm:col-span-2"
                nazov="Účet na výplatu (IBAN)"
                povinne
                hodnota={e.ucetVyplaty}
                zmen={(v) => zmen("ucetVyplaty", v.toUpperCase())}
              />
            ) : null}
          </div>
          {e.sposobVyplatyMzdy === "ZAHR_BANKOVY_UCET" ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <Pole
                nazov="SWIFT (BIC) banky"
                hodnota={e.swiftKodBankyVyplaty}
                zmen={(v) => zmen("swiftKodBankyVyplaty", v.toUpperCase())}
              />
              <Pole
                nazov="Názov banky"
                hodnota={e.nazovBankyVyplaty}
                zmen={(v) => zmen("nazovBankyVyplaty", v)}
              />
              <Pole
                nazov="Ulica banky"
                hodnota={e.ulicaBankyVyplaty}
                zmen={(v) => zmen("ulicaBankyVyplaty", v)}
              />
              <Pole
                nazov="Číslo (banka)"
                hodnota={e.cisloBankyVyplaty}
                zmen={(v) => zmen("cisloBankyVyplaty", v)}
              />
              <Pole
                nazov="PSČ banky"
                hodnota={e.pscBankyVyplaty}
                zmen={(v) => zmen("pscBankyVyplaty", v)}
              />
              <Pole
                nazov="Obec banky"
                hodnota={e.obecBankyVyplaty}
                zmen={(v) => zmen("obecBankyVyplaty", v)}
              />
              <Pole
                nazov="Štát banky"
                hodnota={e.statBankyVyplaty}
                zmen={(v) => zmen("statBankyVyplaty", v)}
              />
            </div>
          ) : null}
          {e.sposobVyplatyMzdy === "HOTOVOST" ? (
            <div className="grid gap-3 sm:grid-cols-3">
              <Pole
                className="sm:col-span-3"
                nazov="Ulica (adresa výplaty)"
                hodnota={e.ulicaVyplaty}
                zmen={(v) => zmen("ulicaVyplaty", v)}
              />
              <Pole
                nazov="Súpisné číslo"
                hodnota={e.popisneCisloVyplaty}
                zmen={(v) => zmen("popisneCisloVyplaty", v)}
              />
              <Pole
                nazov="Orientačné číslo"
                hodnota={e.orientacneCisloVyplaty}
                zmen={(v) => zmen("orientacneCisloVyplaty", v)}
              />
              <Pole nazov="PSČ" hodnota={e.pscVyplaty} zmen={(v) => zmen("pscVyplaty", v)} />
              <Pole
                className="sm:col-span-2"
                nazov="Obec"
                hodnota={e.mestoVyplaty}
                zmen={(v) => zmen("mestoVyplaty", v)}
              />
              <Pole nazov="Štát" hodnota={e.statVyplaty} zmen={(v) => zmen("statVyplaty", v)} />
            </div>
          ) : null}
          <Pole
            nazov="Poznámka k výplate"
            hodnota={e.poznamkaVyplaty}
            zmen={(v) => zmen("poznamkaVyplaty", v)}
          />
        </>
      ) : null}

      {typ === "POTVR_NAHR_PRIJMU" ? (
        <div className="grid gap-3 sm:grid-cols-3">
          <Pole
            nazov="Náhrada od"
            povinne
            typ="date"
            hodnota={e.obdobieOd}
            zmen={(v) => zmen("obdobieOd", v)}
          />
          <Pole
            nazov="Náhrada do"
            povinne
            typ="date"
            hodnota={e.obdobieDo}
            zmen={(v) => zmen("obdobieDo", v)}
          />
          <Vyber
            nazov="Náhrada príjmu vyplatená"
            povinne
            hodnota={
              e.vyplatenaNahradaPrijmu == null ? "" : e.vyplatenaNahradaPrijmu ? "ano" : "nie"
            }
            zmen={(v) => zmen("vyplatenaNahradaPrijmu", v === "" ? null : v === "ano")}
            prazdna="— vyberte —"
            moznosti={[
              { kod: "ano", nazov: "Áno" },
              { kod: "nie", nazov: "Nie" },
            ]}
          />
        </div>
      ) : null}

      {typ === "POZ_VYK_KDLR" ? (
        <div className="space-y-3">
          <Zaskrtavacie
            nazov="Požadujeme vykonať kontrolu"
            hodnota={e.pozadujemeVykonat}
            zmen={(v) => zmen("pozadujemeVykonat", v)}
          />
          <label className="block">
            <span className="mb-1.5 block text-xs font-semibold text-muted-foreground">
              {t("Zdôvodnenie podnetu")}
              <span className="text-destructive"> *</span>
            </span>
            <textarea
              rows={4}
              value={e.zdovodneniePodnetu ?? ""}
              onChange={(x) => zmen("zdovodneniePodnetu", x.target.value)}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
            />
          </label>
        </div>
      ) : null}
    </div>
  );
}
