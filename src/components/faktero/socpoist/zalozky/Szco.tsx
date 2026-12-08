import { useState } from "react";
import { FileUp } from "lucide-react";
import { useT } from "@/lib/i18n/useT";
import { NahratXmlDialog } from "@/components/faktero/socpoist/odoslanie/NahratXmlDialog";
import {
  DetailVolny,
  datumSp,
  KodStavu,
  Prazdne,
  Sekcia,
  Tabulka,
  tlacidloObrys,
  zoznamZKopie,
  type VlastnostiZalozky,
} from "./spolocne";

/** Register SZČO — len pre firmy s kódom registra (napr. účtovná kancelária, ktorá podáva za SZČO). */
export function Szco({ cid, data, stav, obnov }: VlastnostiZalozky) {
  const { t, jazyk } = useT();
  const [nahrat, setNahrat] = useState(false);
  const zoznam = zoznamZKopie(data, "szco");

  return (
    <div className="space-y-6">
      <Sekcia
        nadpis="Registrácie SZČO"
        popis={t("Dokumenty podané do registra SZČO pod kódom {kod}.", {
          kod: stav.pripojenie?.kod_reg_szco ?? "—",
        })}
        akcie={
          stav.mozeOdosielat ? (
            <button type="button" className={tlacidloObrys} onClick={() => setNahrat(true)}>
              <FileUp className="h-4 w-4" /> {t("Nahrať XML SZČO")}
            </button>
          ) : null
        }
      >
        {zoznam.length === 0 ? (
          <Prazdne text="V registri SZČO zatiaľ nie sú žiadne dokumenty." />
        ) : (
          <Tabulka<any>
            riadky={zoznam}
            kluc={(r, i) => String(r.cislo_dokumentu_ezu ?? i)}
            rozbal={(r) =>
              r.cislo_dokumentu_ezu ? (
                <DetailVolny cid={cid} druh="szco" id={String(r.cislo_dokumentu_ezu)} />
              ) : null
            }
            stlpce={[
              {
                nazov: "Číslo dokumentu",
                nadpis: true,
                bunka: (r) => <span className="tabular-nums">{r.cislo_dokumentu_ezu ?? "—"}</span>,
              },
              { nazov: "Prijaté", bunka: (r) => datumSp(r.cas_prijatia_ezu, jazyk, true) },
              { nazov: "Stav", cislo: true, bunka: (r) => <KodStavu hodnota={r.stav} /> },
              { nazov: "Počet registrácií", cislo: true, bunka: (r) => r.pocet_reg ?? "—" },
            ]}
          />
        )}
      </Sekcia>

      {nahrat ? (
        <NahratXmlDialog
          companyId={cid}
          predvolenyDruh="szco"
          otvorene={nahrat}
          zavriet={() => setNahrat(false)}
          poOdoslani={obnov}
        />
      ) : null}
    </div>
  );
}
