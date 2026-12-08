import { useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { FilePlus2, FileUp } from "lucide-react";
import { useT } from "@/lib/i18n/useT";
import { cn } from "@/lib/utils";
import { prehladObdobiaSpFn } from "@/lib/faktero/socialna-poistovna.functions";
import { NahratXmlDialog } from "@/components/faktero/socpoist/odoslanie/NahratXmlDialog";
import {
  Chyba,
  ChybyDokumentu,
  datumSp,
  HodnotyObjektu,
  KodStavu,
  klucNaObdobie,
  NacitavamDetail,
  obdobieText,
  poslednychMesiacov,
  Prazdne,
  Sekcia,
  Tabulka,
  TabulkaObjektov,
  tlacidlo,
  tlacidloObrys,
  useDetailSp,
  useSuma,
  vyber,
  zaznamy,
  type VlastnostiZalozky,
} from "./spolocne";

type Druh = "mv" | "vpp";
type Riadok = { druh: Druh; r: any };

/** Fondy v súhrne poistného výkazu (polia MesacnyVykazDBDTO / VykazPoistnehoPrispevkovDBDTO). */
const FONDY: [string, string][] = [
  ["np", "Nemocenské"],
  ["sp", "Starobné"],
  ["ip", "Invalidné"],
  ["pvn", "V nezamestnanosti"],
  ["up", "Úrazové"],
  ["gp", "Garančné"],
  ["rfs", "Rezervný fond solidarity"],
];

/** Zoznam MV alebo VPP za obdobie — z kópie, inak naživo zo SP. */
function useZoznam(cid: string, druh: Druh, obdobie: string, kopia: any[] | null) {
  const { t } = useT();
  const nacitaj = useServerFn(prehladObdobiaSpFn);
  const [nazivo, setNazivo] = useState<Record<string, any[]>>({});
  const [nacitava, setNacitava] = useState(false);
  const [chyba, setChyba] = useState<string | null>(null);
  const [pokus, setPokus] = useState(0);
  useEffect(() => {
    if (kopia || nazivo[obdobie]) return;
    let zive = true;
    setNacitava(true);
    setChyba(null);
    nacitaj({ data: { company_id: cid, druh, obdobie } })
      .then(
        (r: any) =>
          zive && setNazivo((n) => ({ ...n, [obdobie]: Array.isArray(r?.zoznam) ? r.zoznam : [] })),
      )
      .catch((e: any) => zive && setChyba(e?.message ?? t("Zoznam sa nepodarilo načítať.")))
      .finally(() => zive && setNacitava(false));
    return () => {
      zive = false;
    };
  }, [obdobie, Boolean(kopia), pokus]); // eslint-disable-line react-hooks/exhaustive-deps
  return {
    zoznam: kopia ?? nazivo[obdobie] ?? [],
    nacitava: !kopia && nacitava,
    chyba: kopia ? null : chyba,
    znova: () => setPokus((p) => p + 1),
  };
}

export function Vykazy({ cid, data, stav, obnov }: VlastnostiZalozky) {
  const { t, jazyk } = useT();
  const [nahrat, setNahrat] = useState(false);
  const kopiaMv = zaznamy(data, "mv");
  const kopiaVpp = zaznamy(data, "vpp");
  const moznosti = useMemo(() => {
    const s = new Set<string>([
      ...kopiaMv.map((z) => klucNaObdobie(z.kluc)),
      ...kopiaVpp.map((z) => klucNaObdobie(z.kluc)),
      ...poslednychMesiacov(12),
    ]);
    return [...s]
      .filter((x) => /^\d{4}-\d{2}$/.test(x))
      .sort()
      .reverse();
  }, [kopiaMv, kopiaVpp]);
  const predvolene = [...kopiaMv, ...kopiaVpp]
    .map((z) => klucNaObdobie(z.kluc))
    .sort()
    .reverse()[0];
  const [obdobie, setObdobie] = useState<string>(predvolene ?? poslednychMesiacov(2)[1]!);

  const zMv = kopiaMv.find((z) => klucNaObdobie(z.kluc) === obdobie);
  const zVpp = kopiaVpp.find((z) => klucNaObdobie(z.kluc) === obdobie);
  const mv = useZoznam(cid, "mv", obdobie, zMv ? (Array.isArray(zMv.data) ? zMv.data : []) : null);
  const vpp = useZoznam(
    cid,
    "vpp",
    obdobie,
    zVpp ? (Array.isArray(zVpp.data) ? zVpp.data : []) : null,
  );
  const riadky: Riadok[] = [
    ...mv.zoznam.map((r: any) => ({ druh: "mv" as const, r })),
    ...vpp.zoznam.map((r: any) => ({ druh: "vpp" as const, r })),
  ];

  return (
    <div className="space-y-6">
      {stav.mozeOdosielat ? (
        <div className="flex flex-wrap gap-2">
          <Link to={"/socialna-poistovna/vykaz" as any} className={tlacidlo}>
            <FilePlus2 className="h-4 w-4" /> {t("Nový výkaz")}
          </Link>
          <button type="button" className={tlacidloObrys} onClick={() => setNahrat(true)}>
            <FileUp className="h-4 w-4" /> {t("Nahrať XML výkazu")}
          </button>
        </div>
      ) : null}

      <Sekcia
        nadpis="Mesačné výkazy a výkazy preddavkov"
        popis={t(
          "MV = mesačný výkaz poistného, VPP = výkaz preddavkov na poistné. Stav prijatia a spracovania ukazujeme ako kód zo SP — jeho význam SP nezverejňuje.",
        )}
        akcie={
          <label className="flex items-center gap-2 text-sm">
            <span className="text-muted-foreground">{t("Obdobie")}</span>
            <select className={vyber} value={obdobie} onChange={(e) => setObdobie(e.target.value)}>
              {moznosti.map((o) => (
                <option key={o} value={o}>
                  {obdobieText(o)}
                </option>
              ))}
            </select>
          </label>
        }
      >
        {mv.chyba ? <Chyba text={mv.chyba} znova={mv.znova} /> : null}
        {vpp.chyba ? <Chyba text={vpp.chyba} znova={vpp.znova} /> : null}
        {mv.nacitava || vpp.nacitava ? (
          <NacitavamDetail />
        ) : riadky.length === 0 ? (
          mv.chyba || vpp.chyba ? null : (
            <Prazdne text="Za toto obdobie Sociálna poisťovňa neeviduje žiadny výkaz." />
          )
        ) : (
          <Tabulka<Riadok>
            riadky={riadky}
            kluc={(x, i) => `${x.druh}:${x.r.cislo_dokumentu_ezu ?? i}`}
            rozbal={(x) => (
              <DetailVykazu cid={cid} druh={x.druh} id={String(x.r.cislo_dokumentu_ezu ?? "")} />
            )}
            stlpce={[
              {
                nazov: "Číslo dokumentu",
                nadpis: true,
                bunka: (x) => (
                  <span className="tabular-nums">{x.r.cislo_dokumentu_ezu ?? "—"}</span>
                ),
              },
              { nazov: "Druh", bunka: (x) => (x.druh === "mv" ? "MV" : "VPP") },
              { nazov: "Typ", bunka: (x) => x.r.typ ?? "—" },
              { nazov: "Prijaté", bunka: (x) => datumSp(x.r.datum_prijatia_ezu, jazyk, true) },
              { nazov: "Akceptované", bunka: (x) => datumSp(x.r.datum_akceptovania, jazyk, true) },
              {
                nazov: "Stav prijatia",
                cislo: true,
                bunka: (x) => <KodStavu hodnota={x.r.stav_akceptovania} />,
              },
              {
                nazov: "Stav spracovania",
                cislo: true,
                bunka: (x) => <KodStavu hodnota={x.r.stav_spracovania} />,
              },
            ]}
          />
        )}
      </Sekcia>

      {nahrat ? (
        <NahratXmlDialog
          companyId={cid}
          predvolenyDruh="mv"
          otvorene={nahrat}
          zavriet={() => setNahrat(false)}
          poOdoslani={obnov}
        />
      ) : null}
    </div>
  );
}

function DetailVykazu({ cid, druh, id }: { cid: string; druh: Druh; id: string }) {
  const { t } = useT();
  const suma = useSuma();
  const d = useDetailSp(cid, druh, id, undefined, Boolean(id));
  if (!id) return null;
  const o = (d.data ?? {}) as Record<string, any>;
  const fondy = FONDY.filter(
    ([k]) => o[`${k}Zamestnanec`] != null || o[`${k}Zamestnavatel`] != null,
  );
  const zoznamRiadkov: any[] =
    (Array.isArray(o.riadokPrilohyMvList) && o.riadokPrilohyMvList) ||
    (Array.isArray(o.riadokPrilohyVppList) && o.riadokPrilohyVppList) ||
    [];
  const { riadokPrilohyMvList: _a, riadokPrilohyVppList: _b, ...ostatne } = o;

  return (
    <div className="min-w-0 space-y-4">
      {d.nacitava ? (
        <NacitavamDetail />
      ) : d.chyba ? (
        <Chyba text={d.chyba} znova={d.znova} />
      ) : (
        <>
          {o.poistneSpolu != null || fondy.length > 0 ? (
            <div className="min-w-0">
              <div className="mb-1 text-xs font-semibold text-muted-foreground">
                {t("Súhrn poistného")}
              </div>
              <div className="max-w-full overflow-x-auto rounded-lg border border-border bg-card">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border text-left text-xs text-muted-foreground">
                      <th className="px-2 py-1.5 font-semibold">{t("Fond")}</th>
                      <th className="whitespace-nowrap px-2 py-1.5 text-right font-semibold">
                        {t("Počet")}
                      </th>
                      <th className="whitespace-nowrap px-2 py-1.5 text-right font-semibold">
                        {t("Zamestnanec")}
                      </th>
                      <th className="whitespace-nowrap px-2 py-1.5 text-right font-semibold">
                        {t("Zamestnávateľ")}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {fondy.map(([k, nazov]) => (
                      <tr key={k} className="border-b border-border">
                        <td className="px-2 py-1.5">{t(nazov)}</td>
                        <td className="px-2 py-1.5 text-right tabular-nums">
                          {o[`pocetZam${k.charAt(0).toUpperCase()}${k.slice(1)}`] ?? "—"}
                        </td>
                        <td className="whitespace-nowrap px-2 py-1.5 text-right tabular-nums">
                          {o[`${k}Zamestnanec`] != null ? suma(o[`${k}Zamestnanec`]) : "—"}
                        </td>
                        <td className="whitespace-nowrap px-2 py-1.5 text-right tabular-nums">
                          {o[`${k}Zamestnavatel`] != null ? suma(o[`${k}Zamestnavatel`]) : "—"}
                        </td>
                      </tr>
                    ))}
                    {o.poistneSpolu != null ? (
                      <tr className={cn("font-semibold")}>
                        <td className="px-2 py-1.5" colSpan={3}>
                          {t("Poistné spolu")}
                        </td>
                        <td className="whitespace-nowrap px-2 py-1.5 text-right tabular-nums">
                          {suma(o.poistneSpolu)}
                        </td>
                      </tr>
                    ) : null}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}
          {zoznamRiadkov.length > 0 ? (
            <div className="min-w-0">
              <div className="mb-1 text-xs font-semibold text-muted-foreground">
                {t("Riadky výkazu ({n})", { n: zoznamRiadkov.length })}
              </div>
              <TabulkaObjektov riadky={zoznamRiadkov} />
            </div>
          ) : null}
          <details className="min-w-0">
            <summary className="cursor-pointer text-xs font-semibold text-muted-foreground">
              {t("Všetky údaje výkazu")}
            </summary>
            <div className="mt-2">
              <HodnotyObjektu objekt={ostatne} />
            </div>
          </details>
        </>
      )}
      <div className="min-w-0">
        <div className="mb-1 text-xs font-semibold text-muted-foreground">
          {t("Chyby dokumentu")}
        </div>
        <ChybyDokumentu cid={cid} id={id} sKnr />
      </div>
    </div>
  );
}
