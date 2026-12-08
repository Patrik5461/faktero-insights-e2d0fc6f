import { useState } from "react";
import { FileUp } from "lucide-react";
import { useT } from "@/lib/i18n/useT";
import { NahratXmlDialog } from "@/components/faktero/socpoist/odoslanie/NahratXmlDialog";
import {
  DetailVolny,
  datumSp,
  KodStavu,
  maskujRc,
  Prazdne,
  Sekcia,
  Tabulka,
  tlacidloObrys,
  zoznamZKopie,
  type VlastnostiZalozky,
} from "./spolocne";

export function Eldp({ cid, data, stav, obnov }: VlastnostiZalozky) {
  const { t, jazyk } = useT();
  const [nahrat, setNahrat] = useState(false);
  const zoznam = zoznamZKopie(data, "eldp");

  return (
    <div className="space-y-6">
      <Sekcia
        nadpis="Evidenčné listy dôchodkového poistenia"
        popis={t("ELDP podané za zamestnancov. Stav prijatia a spracovania je kód zo SP.")}
        akcie={
          stav.mozeOdosielat ? (
            <button type="button" className={tlacidloObrys} onClick={() => setNahrat(true)}>
              <FileUp className="h-4 w-4" /> {t("Nahrať ELDP")}
            </button>
          ) : null
        }
      >
        {zoznam.length === 0 ? (
          <Prazdne text="Sociálna poisťovňa neeviduje žiadne ELDP podané touto firmou." />
        ) : (
          <Tabulka<any>
            riadky={zoznam}
            kluc={(r, i) => String(r.cislo_dokumentu_ezu ?? i)}
            rozbal={(r) =>
              r.cislo_dokumentu_ezu ? (
                <DetailVolny cid={cid} druh="eldp" id={String(r.cislo_dokumentu_ezu)} />
              ) : null
            }
            stlpce={[
              {
                nazov: "Číslo dokumentu",
                nadpis: true,
                bunka: (r) => <span className="tabular-nums">{r.cislo_dokumentu_ezu ?? "—"}</span>,
              },
              {
                nazov: "Rodné číslo",
                bunka: (r) => <span className="tabular-nums">{maskujRc(r.rodne_cislo)}</span>,
              },
              { nazov: "Typ", bunka: (r) => r.typ_eldp ?? "—" },
              {
                nazov: "Poistenie od – do",
                bunka: (r) =>
                  `${datumSp(r.datum_vzniku_pp, jazyk)} – ${r.datum_zaniku_pp ? datumSp(r.datum_zaniku_pp, jazyk) : ""}`,
              },
              { nazov: "Prijaté", bunka: (r) => datumSp(r.datum_prijatia_ezu, jazyk, true) },
              {
                nazov: "Stav prijatia",
                cislo: true,
                bunka: (r) => <KodStavu hodnota={r.stav_akceptovania} />,
              },
              {
                nazov: "Stav spracovania",
                cislo: true,
                bunka: (r) => <KodStavu hodnota={r.stav_spracovania} />,
              },
            ]}
          />
        )}
      </Sekcia>

      {nahrat ? (
        <NahratXmlDialog
          companyId={cid}
          predvolenyDruh="eldp"
          otvorene={nahrat}
          zavriet={() => setNahrat(false)}
          poOdoslani={obnov}
        />
      ) : null}
    </div>
  );
}
