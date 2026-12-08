import { useState } from "react";
import { MessageSquarePlus } from "lucide-react";
import { useT } from "@/lib/i18n/useT";
import { StavOdznak, type TonStavu } from "@/components/faktero/web/Stav";
import { TYPY_ND, TYPY_OZNAMENI_EPN } from "@/lib/faktero/socpoist/oznamenia";
import { OznamenieDialog } from "@/components/faktero/socpoist/odoslanie/OznamenieDialog";
import {
  Chyba,
  DetailVolny,
  datumSp,
  HodnotyObjektu,
  maskujRc,
  NacitavamDetail,
  Prazdne,
  Sekcia,
  Tabulka,
  TabulkaObjektov,
  tlacidloMale,
  tlacidloObrys,
  useDetailSp,
  zaznamy,
  type VlastnostiZalozky,
} from "./spolocne";

type TypNd = keyof typeof TYPY_ND;
type Oznamenie = { kanal: "epn" | "nd"; typ?: TypNd; predvyplnene?: Record<string, unknown> };

const STAV_EPN: Record<string, { ton: TonStavu; text: string }> = {
  Aktivna: { ton: "priebeh", text: "Aktívna" },
  Ukoncena: { ton: "neutralny", text: "Ukončená" },
  Stornovana: { ton: "zruseny", text: "Stornovaná" },
};

const meno = (r: any) => [r?.meno, r?.priezvisko].filter(Boolean).join(" ") || "—";

/** Predvyplnenie oznámenia k PN — číslo potvrdenia DPN len keď je identifikátor číselný. */
function predvyplnPn(id: unknown): Record<string, unknown> | undefined {
  const s = String(id ?? "").trim();
  return /^\d+$/.test(s) ? { potvrdenieDpn: Number(s) } : undefined;
}

export function PnDavky({ cid, data, stav, obnov }: VlastnostiZalozky) {
  const { t, jazyk } = useT();
  const [oznamenie, setOznamenie] = useState<Oznamenie | null>(null);
  const moze = stav.mozeOdosielat;

  const epn = zaznamy(data, "epn")
    .map((z) => z.data)
    .filter(Boolean)
    .sort((a: any, b: any) => {
      const aa = a.stav === "Aktivna" ? 0 : 1;
      const bb = b.stav === "Aktivna" ? 0 : 1;
      return (
        aa - bb || String(b.neschopnyPraceOd ?? "").localeCompare(String(a.neschopnyPraceOd ?? ""))
      );
    });
  const oznameniaEpn = zaznamy(data, "epn_oznamenia").flatMap((z) =>
    Array.isArray(z.data) ? z.data : [],
  );
  const davky = (["OS", "MAT", "TEH"] as TypNd[]).flatMap((typ) =>
    zaznamy(data, `nd_${typ}`).map((z) => ({ typ, id: z.kluc, d: z.data ?? {} })),
  );

  return (
    <div className="space-y-8">
      {moze ? (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className={tlacidloObrys}
            onClick={() => setOznamenie({ kanal: "epn" })}
          >
            <MessageSquarePlus className="h-4 w-4" /> {t("Oznámenie k PN")}
          </button>
          <button
            type="button"
            className={tlacidloObrys}
            onClick={() => setOznamenie({ kanal: "nd", typ: "OS" })}
          >
            <MessageSquarePlus className="h-4 w-4" /> {t("Oznámenie k dávke")}
          </button>
        </div>
      ) : null}

      <Sekcia
        nadpis="Elektronické PN"
        popis={t(
          "Práceneschopnosti zamestnancov, ktoré lekár poslal do Sociálnej poisťovne. Rozbaľte riadok pre históriu a kontroly liečebného režimu.",
        )}
      >
        {epn.length === 0 ? (
          <Prazdne text="Žiadna elektronická PN za posledné obdobie." />
        ) : (
          <Tabulka<any>
            riadky={epn}
            kluc={(r, i) => String(r.identifikatorPn ?? i)}
            rozbal={(r) =>
              r.identifikatorPn ? (
                <DetailEpn
                  cid={cid}
                  id={String(r.identifikatorPn)}
                  oznam={
                    moze
                      ? () =>
                          setOznamenie({
                            kanal: "epn",
                            predvyplnene: predvyplnPn(r.identifikatorPn),
                          })
                      : undefined
                  }
                />
              ) : null
            }
            stlpce={[
              { nazov: "Meno", nadpis: true, bunka: meno },
              {
                nazov: "Rodné číslo",
                bunka: (r) => <span className="tabular-nums">{maskujRc(r.rodneCislo)}</span>,
              },
              { nazov: "Dôvod", bunka: (r) => r.dovodPn ?? "—" },
              { nazov: "Od", bunka: (r) => datumSp(r.neschopnyPraceOd, jazyk) },
              { nazov: "Predpokladané do", bunka: (r) => datumSp(r.predpokladaneTrvanieDo, jazyk) },
              { nazov: "Schopný práce od", bunka: (r) => datumSp(r.schopnyPraceOd, jazyk) },
              {
                nazov: "Stav",
                bunka: (r) => {
                  const s = STAV_EPN[String(r.stav ?? "")];
                  return s ? (
                    <StavOdznak ton={s.ton} maly>
                      {t(s.text)}
                    </StavOdznak>
                  ) : (
                    (r.stav ?? "—")
                  );
                },
              },
            ]}
          />
        )}
      </Sekcia>

      <Sekcia
        nadpis="Oznámenia k PN"
        popis={t("Oznámenia, ktoré firma podala k elektronickým PN.")}
      >
        {oznameniaEpn.length === 0 ? (
          <Prazdne text="Firma zatiaľ nepodala žiadne oznámenie k PN." />
        ) : (
          <Tabulka<any>
            riadky={oznameniaEpn}
            kluc={(r, i) => String(r.identifikatorOznamenia ?? i)}
            rozbal={(r) =>
              r.identifikatorOznamenia ? (
                <DetailVolny cid={cid} druh="epn_oznamenie" id={String(r.identifikatorOznamenia)} />
              ) : null
            }
            stlpce={[
              {
                nazov: "Oznámenie",
                nadpis: true,
                bunka: (r) => {
                  const typ = r.typOznamenia as keyof typeof TYPY_OZNAMENI_EPN | undefined;
                  return typ && TYPY_OZNAMENI_EPN[typ]
                    ? t(TYPY_OZNAMENI_EPN[typ])
                    : (r.typOznamenia ?? "—");
                },
              },
              { nazov: "Meno", bunka: meno },
              {
                nazov: "Rodné číslo",
                bunka: (r) => <span className="tabular-nums">{maskujRc(r.rodneCislo)}</span>,
              },
              {
                nazov: "PN",
                bunka: (r) => <span className="tabular-nums">{r.identifikatorPn ?? "—"}</span>,
              },
              { nazov: "Podané", bunka: (r) => datumSp(r.datumPodania, jazyk, true) },
            ]}
          />
        )}
      </Sekcia>

      <Sekcia
        nadpis="Nemocenské dávky"
        popis={t(
          "Ošetrovné, materské a tehotenské zamestnancov. Údaje ukazujeme tak, ako ich poslala Sociálna poisťovňa.",
        )}
      >
        {davky.length === 0 ? (
          <Prazdne text="Žiadne nemocenské dávky za posledné obdobie." />
        ) : (
          <Tabulka<{ typ: TypNd; id: string; d: any }>
            riadky={davky}
            kluc={(r) => `${r.typ}:${r.id}`}
            rozbal={(r) => (
              <DetailDavky
                cid={cid}
                typ={r.typ}
                id={r.id}
                kopia={r.d}
                oznam={moze ? () => setOznamenie({ kanal: "nd", typ: r.typ }) : undefined}
              />
            )}
            stlpce={[
              { nazov: "Meno", nadpis: true, bunka: (r) => meno(r.d) },
              { nazov: "Dávka", bunka: (r) => t(TYPY_ND[r.typ]) },
              {
                nazov: "Doklad",
                bunka: (r) => <span className="tabular-nums">{r.d.idDokladuND ?? r.id}</span>,
              },
              {
                nazov: "Obdobie",
                bunka: (r) =>
                  r.d.obdobieOd || r.d.obdobieDo
                    ? `${datumSp(r.d.obdobieOd, jazyk)} – ${r.d.obdobieDo ? datumSp(r.d.obdobieDo, jazyk) : ""}`
                    : "—",
              },
              { nazov: "Stav", bunka: (r) => (r.d.stav != null ? String(r.d.stav) : "—") },
            ]}
          />
        )}
      </Sekcia>

      {oznamenie ? (
        <OznamenieDialog
          companyId={cid}
          kanal={oznamenie.kanal}
          typ={oznamenie.typ}
          predvyplnene={oznamenie.predvyplnene}
          otvorene
          zavriet={() => setOznamenie(null)}
          poOdoslani={obnov}
        />
      ) : null}
    </div>
  );
}

function DetailEpn({ cid, id, oznam }: { cid: string; id: string; oznam?: () => void }) {
  const { t, jazyk } = useT();
  const d = useDetailSp(cid, "epn", id);
  if (d.nacitava) return <NacitavamDetail />;
  if (d.chyba) return <Chyba text={d.chyba} znova={d.znova} />;
  const o = (d.data ?? {}) as Record<string, any>;
  const kontroly: any[] = Array.isArray(o.kontrolaLiecebnehoRezimu)
    ? o.kontrolaLiecebnehoRezimu
    : [];
  const historia: any[] = Array.isArray(o.udajeHistory) ? o.udajeHistory : [];
  const oznamenia: any[] = Array.isArray(o.oznamenia) ? o.oznamenia : [];
  const pobyt = o.pobytNaPn as Record<string, any> | null | undefined;
  const adresa = pobyt
    ? [
        [pobyt.ulica, [pobyt.popisneCislo, pobyt.orientacneCislo].filter(Boolean).join("/")]
          .filter(Boolean)
          .join(" "),
        [pobyt.psc, pobyt.mesto].filter(Boolean).join(" "),
        pobyt.krajina,
      ]
        .filter(Boolean)
        .join(", ")
    : "";

  return (
    <div className="min-w-0 space-y-4 text-sm">
      <dl className="grid grid-cols-1 gap-x-6 gap-y-1 sm:grid-cols-2 xl:grid-cols-3">
        {[
          ["Identifikátor PN", o.identifikatorPn],
          ["IČPV", o.icpv],
          ["Typ roly", o.typRoly],
          [
            "Požitie alkoholu",
            o.pozitieAlkoholu == null ? null : o.pozitieAlkoholu ? t("áno") : t("nie"),
          ],
          [
            "Pokračujúca PN",
            o.pokracujucaEpn == null ? null : o.pokracujucaEpn ? t("áno") : t("nie"),
          ],
          ["Stornovaná", o.datumStorna ? datumSp(o.datumStorna, jazyk) : null],
          ["Pobyt počas PN", adresa || null],
          ["Telefón", pobyt?.telefon],
        ]
          .filter(([, v]) => v != null && v !== "")
          .map(([k, v]) => (
            <div
              key={String(k)}
              className="flex min-w-0 items-baseline justify-between gap-3 border-b border-dashed border-border/70 py-1"
            >
              <dt className="shrink-0 text-xs text-muted-foreground">{t(String(k))}</dt>
              <dd className="min-w-0 break-words text-right font-medium">{String(v)}</dd>
            </div>
          ))}
      </dl>

      <div className="min-w-0">
        <div className="mb-1 text-xs font-semibold text-muted-foreground">
          {t("Kontroly liečebného režimu")}
        </div>
        {kontroly.length === 0 ? (
          <p className="text-muted-foreground">{t("Bez kontroly.")}</p>
        ) : (
          <ul className="space-y-1">
            {kontroly.map((k, i) => (
              <li key={i} className="flex flex-wrap items-center gap-2">
                <span className="tabular-nums">{datumSp(k.datumPorusenia, jazyk)}</span>
                {k.porusenie ? (
                  <StavOdznak ton="chyba" maly>
                    {t("Porušenie")}
                  </StavOdznak>
                ) : (
                  <StavOdznak ton="uspech" maly>
                    {t("Bez porušenia")}
                  </StavOdznak>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="min-w-0">
        <div className="mb-1 text-xs font-semibold text-muted-foreground">
          {t("História zmien")}
        </div>
        {historia.length === 0 ? (
          <p className="text-muted-foreground">{t("Bez zmien.")}</p>
        ) : (
          <div className="max-w-full overflow-x-auto rounded-lg border border-border bg-card">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-border text-left text-muted-foreground">
                  <th className="whitespace-nowrap px-2 py-1.5 font-semibold">{t("Dátum")}</th>
                  <th className="whitespace-nowrap px-2 py-1.5 font-semibold">{t("Údaj")}</th>
                  <th className="whitespace-nowrap px-2 py-1.5 font-semibold">{t("Pôvodne")}</th>
                  <th className="whitespace-nowrap px-2 py-1.5 font-semibold">{t("Nové")}</th>
                </tr>
              </thead>
              <tbody>
                {historia.map((h, i) => (
                  <tr key={i} className="border-b border-border last:border-b-0">
                    <td className="whitespace-nowrap px-2 py-1.5 tabular-nums">
                      {datumSp(h.datumZmeny, jazyk, true)}
                    </td>
                    <td className="px-2 py-1.5">{h.udajNazov ?? "—"}</td>
                    <td className="px-2 py-1.5">{h.povodnaHodnota ?? "—"}</td>
                    <td className="px-2 py-1.5">{h.novaHodnota ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {oznamenia.length > 0 ? (
        <div className="min-w-0">
          <div className="mb-1 text-xs font-semibold text-muted-foreground">
            {t("Podané oznámenia")}
          </div>
          <TabulkaObjektov riadky={oznamenia} />
        </div>
      ) : null}

      {oznam ? (
        <button type="button" className={tlacidloMale} onClick={oznam}>
          <MessageSquarePlus className="h-3 w-3" /> {t("Oznámenie k tejto PN")}
        </button>
      ) : null}
    </div>
  );
}

function DetailDavky({
  cid,
  typ,
  id,
  kopia,
  oznam,
}: {
  cid: string;
  typ: TypNd;
  id: string;
  kopia: unknown;
  oznam?: () => void;
}) {
  const { t } = useT();
  const [nazivo, setNazivo] = useState(false);
  return (
    <div className="min-w-0 space-y-3">
      {nazivo ? (
        <DetailVolny cid={cid} druh="nd" id={id} typ={typ} />
      ) : (
        <HodnotyObjektu objekt={kopia} />
      )}
      <div className="flex flex-wrap gap-2">
        {!nazivo ? (
          <button type="button" className={tlacidloMale} onClick={() => setNazivo(true)}>
            {t("Načítať aktuálny stav zo SP")}
          </button>
        ) : null}
        {oznam ? (
          <button type="button" className={tlacidloMale} onClick={oznam}>
            <MessageSquarePlus className="h-3 w-3" /> {t("Oznámenie k dávke")}
          </button>
        ) : null}
      </div>
    </div>
  );
}
