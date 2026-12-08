import { useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { FileUp, UserPlus } from "lucide-react";
import { useT } from "@/lib/i18n/useT";
import { cn } from "@/lib/utils";
import { StavOdznak } from "@/components/faktero/web/Stav";
import { prehladObdobiaSpFn } from "@/lib/faktero/socialna-poistovna.functions";
import { NahratXmlDialog } from "@/components/faktero/socpoist/odoslanie/NahratXmlDialog";
import {
  Chyba,
  ChybyDokumentu,
  datumSp,
  karta,
  klucNaObdobie,
  maskujRc,
  NacitavamDetail,
  obdobieText,
  poslednychMesiacov,
  Prazdne,
  Sekcia,
  Tabulka,
  tlacidlo,
  tlacidloObrys,
  vyber,
  zaznamy,
  zoznamZKopie,
  type VlastnostiZalozky,
} from "./spolocne";

/** Typy výkazov, pri ktorých má zmysel kontrola na register (KNR). */
const S_KNR = /^(MV|VPP)/i;

export function Registracie({ cid, data, stav, obnov }: VlastnostiZalozky) {
  const { t, jazyk } = useT();
  const [nahrat, setNahrat] = useState(false);
  const zamestnavatel = zoznamZKopie(data, "registracia_zamestnavatela");
  const pocty = zoznamZKopie(data, "pocty_zamestnancov");
  const chyby = zoznamZKopie(data, "chyby_registracie");

  return (
    <div className="space-y-8">
      {stav.mozeOdosielat ? (
        <div className="flex flex-wrap gap-2">
          <Link to={"/socialna-poistovna/rlfo" as any} className={tlacidlo}>
            <UserPlus className="h-4 w-4" /> {t("Prihlásiť / odhlásiť zamestnanca")}
          </Link>
          <button type="button" className={tlacidloObrys} onClick={() => setNahrat(true)}>
            <FileUp className="h-4 w-4" /> {t("Nahrať XML")}
          </button>
        </div>
      ) : null}

      <Sekcia
        nadpis="Chyby registrácie"
        popis={t(
          "Podané dokumenty, pri ktorých Sociálna poisťovňa našla chyby. Rozbaľte riadok, čo treba opraviť.",
        )}
      >
        {chyby.length === 0 ? (
          <Prazdne text="Sociálna poisťovňa neeviduje chyby na podaných dokumentoch." />
        ) : (
          <Tabulka<any>
            riadky={chyby}
            kluc={(r, i) => String(r.cisloDokumentuEzu ?? i)}
            rozbal={(r) =>
              r.cisloDokumentuEzu ? (
                <ChybyDokumentu
                  cid={cid}
                  id={String(r.cisloDokumentuEzu)}
                  sKnr={S_KNR.test(String(r.typVykazu ?? ""))}
                />
              ) : null
            }
            stlpce={[
              {
                nazov: "Číslo dokumentu",
                nadpis: true,
                bunka: (r) => <span className="tabular-nums">{r.cisloDokumentuEzu ?? "—"}</span>,
              },
              { nazov: "Typ", bunka: (r) => r.typVykazu ?? "—" },
              { nazov: "Obdobie", bunka: (r) => obdobieText(r.vykazObdobie) },
              {
                nazov: "Počet chýb",
                cislo: true,
                bunka: (r) => (
                  <StavOdznak ton="chyba" maly>
                    {String(r.verifyRegisterNumErrors ?? "?")}
                  </StavOdznak>
                ),
              },
            ]}
          />
        )}
      </Sekcia>

      <Sekcia nadpis="Registrácia zamestnávateľa">
        {zamestnavatel.length === 0 ? (
          <Prazdne text="Registrácia zamestnávateľa sa ešte nestiahla." />
        ) : (
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            {zamestnavatel.map((r: any, i: number) => (
              <div key={i} className={cn(karta, "p-4")}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 break-words font-semibold">{r.nazov ?? "—"}</div>
                  {r.formattedDatumUkoncenia || r.datum_ukoncenia ? (
                    <StavOdznak ton="zruseny" maly>
                      {t("Ukončená")}
                    </StavOdznak>
                  ) : (
                    <StavOdznak ton="uspech" maly>
                      {t("Aktívna")}
                    </StavOdznak>
                  )}
                </div>
                <dl className="mt-2 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-sm">
                  <dt className="text-muted-foreground">{t("IČO")}</dt>
                  <dd className="tabular-nums">{r.ico ?? "—"}</dd>
                  <dt className="text-muted-foreground">{t("Číslo zamestnávateľa")}</dt>
                  <dd className="break-all tabular-nums">{r.icpIcz ?? "—"}</dd>
                  <dt className="text-muted-foreground">{t("Pobočka")}</dt>
                  <dd>{r.pobocka ?? "—"}</dd>
                  <dt className="text-muted-foreground">{t("Forma")}</dt>
                  <dd>{r.forma_zamestnavatela_txt ?? r.typ_roly ?? "—"}</dd>
                  <dt className="text-muted-foreground">{t("Od")}</dt>
                  <dd>{r.formattedDatumZaciatku ?? datumSp(r.datum_zaciatku, jazyk)}</dd>
                  {r.formattedDatumUkoncenia || r.datum_ukoncenia ? (
                    <>
                      <dt className="text-muted-foreground">{t("Do")}</dt>
                      <dd>{r.formattedDatumUkoncenia ?? datumSp(r.datum_ukoncenia, jazyk)}</dd>
                    </>
                  ) : null}
                </dl>
              </div>
            ))}
          </div>
        )}
      </Sekcia>

      <Sekcia
        nadpis="Počty zamestnancov"
        popis={t("PP = pravidelný príjem, NP = nepravidelný príjem, D = dohody.")}
      >
        {pocty.length === 0 ? (
          <Prazdne text="Počty zamestnancov sa ešte nestiahli." />
        ) : (
          <Tabulka<any>
            riadky={pocty}
            kluc={(r, i) => `${r.period ?? i}`}
            stlpce={[
              { nazov: "Obdobie", nadpis: true, bunka: (r) => r.period ?? "—" },
              { nazov: "PP – pravidelný príjem", cislo: true, bunka: (r) => r.numberPP ?? 0 },
              { nazov: "NP – nepravidelný príjem", cislo: true, bunka: (r) => r.numberNP ?? 0 },
              { nazov: "D – dohody", cislo: true, bunka: (r) => r.numberD ?? 0 },
            ]}
          />
        )}
      </Sekcia>

      <RegisterZamestnancov cid={cid} data={data} stav={stav} obnov={obnov} />

      {nahrat ? (
        <NahratXmlDialog
          companyId={cid}
          predvolenyDruh="rlfo"
          otvorene={nahrat}
          zavriet={() => setNahrat(false)}
          poOdoslani={obnov}
        />
      ) : null}
    </div>
  );
}

function RegisterZamestnancov({ cid, data }: VlastnostiZalozky) {
  const { t, jazyk } = useT();
  const nacitaj = useServerFn(prehladObdobiaSpFn);
  const kopia = zaznamy(data, "register_zamestnancov");
  const moznosti = useMemo(() => {
    const s = new Set<string>([
      ...kopia.map((z) => klucNaObdobie(z.kluc)),
      ...poslednychMesiacov(12),
    ]);
    return [...s]
      .filter((x) => /^\d{4}-\d{2}$/.test(x))
      .sort()
      .reverse();
  }, [kopia]);
  const [obdobie, setObdobie] = useState<string>(() =>
    kopia[0] ? klucNaObdobie(kopia[0].kluc) : poslednychMesiacov(1)[0]!,
  );
  const [nazivo, setNazivo] = useState<{ obdobie: string; zoznam: any[] } | null>(null);
  const [nacitava, setNacitava] = useState(false);
  const [chyba, setChyba] = useState<string | null>(null);
  const [pokus, setPokus] = useState(0);

  const vKopii = kopia.find((z) => klucNaObdobie(z.kluc) === obdobie);
  useEffect(() => {
    if (vKopii || nazivo?.obdobie === obdobie) return;
    let zive = true;
    setNacitava(true);
    setChyba(null);
    nacitaj({ data: { company_id: cid, druh: "register", obdobie } })
      .then(
        (r: any) =>
          zive && setNazivo({ obdobie, zoznam: Array.isArray(r?.zoznam) ? r.zoznam : [] }),
      )
      .catch((e: any) => zive && setChyba(e?.message ?? t("Register sa nepodarilo načítať.")))
      .finally(() => zive && setNacitava(false));
    return () => {
      zive = false;
    };
  }, [obdobie, pokus]); // eslint-disable-line react-hooks/exhaustive-deps

  const riadky: any[] = vKopii
    ? Array.isArray(vKopii.data)
      ? vKopii.data
      : []
    : nazivo?.obdobie === obdobie
      ? nazivo.zoznam
      : [];

  return (
    <Sekcia
      nadpis="Register zamestnancov"
      popis={t("Kto je v Sociálnej poisťovni prihlásený ako váš zamestnanec v danom mesiaci.")}
      akcie={
        <label className="flex items-center gap-2 text-sm">
          <span className="text-muted-foreground">{t("Mesiac")}</span>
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
      {nacitava ? (
        <NacitavamDetail />
      ) : chyba ? (
        <Chyba text={chyba} znova={() => setPokus((p) => p + 1)} />
      ) : riadky.length === 0 ? (
        <Prazdne text="V tomto mesiaci register nikoho neuvádza." />
      ) : (
        <Tabulka<any>
          riadky={riadky}
          kluc={(r, i) => `${r.id ?? ""}:${r.icpv ?? ""}:${i}`}
          stlpce={[
            {
              nazov: "Meno",
              nadpis: true,
              bunka: (r) => [r.meno, r.priezvisko].filter(Boolean).join(" ") || "—",
            },
            {
              nazov: "Rodné číslo",
              bunka: (r) => <span className="tabular-nums">{maskujRc(r.rc)}</span>,
            },
            { nazov: "Typ", bunka: (r) => r.typRoly ?? r.type ?? "—" },
            {
              nazov: "IČPV",
              bunka: (r) => (
                <span className="tabular-nums">{r.icpv ?? r.icpvObmedzene ?? "—"}</span>
              ),
            },
            {
              nazov: "Od – do",
              bunka: (r) =>
                `${r.formattedValidFrom || datumSp(r.validFrom, jazyk)} – ${r.formattedValidTo || (r.validTo ? datumSp(r.validTo, jazyk) : "")}`,
            },
          ]}
        />
      )}
    </Sekcia>
  );
}
