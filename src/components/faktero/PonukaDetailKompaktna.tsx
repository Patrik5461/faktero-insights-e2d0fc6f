import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { ExternalLink } from "lucide-react";
import { datumNaDoklade } from "@/lib/faktero/faktura-jazyk";
import { formatujCislo } from "@/lib/faktero/mena";
import { useT } from "@/lib/i18n/useT";
import { Kopirovatelne, TlacidloKopirovat, maHodnotu } from "./Kopirovat";
import {
  Hodnota,
  NahladKompaktny,
  PanelKompaktny,
  RozlozenieKompaktne,
  Rozsirene,
  Sekcia,
  TLACIDLO_DRUHE,
  ZoznamPoloziek,
  type PolozkaKompaktna,
  type SuborKompaktny,
} from "./KompaktnyDetail";

/**
 * Detail cenovej ponuky v kompaktnom rozložení — ten istý vzhľad ako detail
 * faktúry a nespracovaný doklad (KompaktnyDetail): náhľad PDF ponuky s
 * nástrojmi na jednej strane, panel 400 px so sekciami na druhej. Ponuka sa
 * neúčtuje, preto pätička panelu nesie len odkaz na faktúru z ponuky.
 */
export function PonukaDetailKompaktna({
  q,
  polozky,
  stav,
  subor,
  hore,
  prilohy,
}: {
  q: any;
  polozky: PolozkaKompaktna[];
  /** Odznak stavu ponuky (Koncept, Odoslaná…). */
  stav: ReactNode;
  /** PDF ponuky: `undefined` = načítava sa, `null` = ešte nie je vygenerované. */
  subor: SuborKompaktny | null | undefined;
  /** Upozornenia nad sekciami (konvertovaná ponuka, odpoveď odberateľa). */
  hore?: ReactNode;
  prilohy: ReactNode;
}) {
  const { t } = useT();
  /* Údaj s ikonou kopírovania; prázdny ostane null, aby Hodnota ukázala „—“. */
  const kop = (hodnota: unknown, popis: string, zobrazenie?: ReactNode) =>
    maHodnotu(hodnota) ? (
      <Kopirovatelne hodnota={String(hodnota)} popis={t(popis)}>
        {zobrazenie}
      </Kopirovatelne>
    ) : null;
  const mena = q.currency ?? "EUR";
  const zlava = Number(q.discount_total ?? 0);
  const pata = q.converted_invoice_id ? (
    <Link to="/faktury/$id" params={{ id: q.converted_invoice_id }} className={TLACIDLO_DRUHE}>
      <ExternalLink className="h-4 w-4" /> {t("Otvoriť faktúru →").replace(/\s*→$/, "")}
    </Link>
  ) : null;

  return (
    <RozlozenieKompaktne
      nahlad={
        <NahladKompaktny
          subor={subor}
          prazdne="Ponuka ešte nemá PDF — vygenerujte ho tlačidlom Vygenerovať PDF v hlavičke."
        />
      }
    >
      <PanelKompaktny pata={pata} data-detail-ponuky="">
        {hore ? <div className="m-4 space-y-3 [&>*]:mb-0!">{hore}</div> : null}

        <Sekcia nadpis="Základné údaje" akcia={stav}>
          <Hodnota popis="Typ dokladu">{t("Cenová ponuka")}</Hodnota>
          <Hodnota popis="Číslo ponuky">
            {kop(q.quote_number, "Číslo ponuky", <span className="cislo-dokladu">{q.quote_number}</span>)}
          </Hodnota>
          <div className="grid grid-cols-2 gap-3">
            <Hodnota popis="Dátum vystavenia">
              {q.issue_date ? kop(datumNaDoklade(q.issue_date), "Dátum vystavenia") : null}
            </Hodnota>
            <Hodnota popis="Platnosť do">
              {q.valid_until ? kop(datumNaDoklade(q.valid_until), "Platnosť do") : null}
            </Hodnota>
          </div>
        </Sekcia>

        <Sekcia nadpis="Čiastka a DPH">
          <div className="grid grid-cols-2 gap-3">
            <Hodnota popis="Celková suma">
              {kop(formatujCislo(Number(q.total ?? 0), 2), "Celková suma", <span className="suma">{formatujCislo(Number(q.total ?? 0), 2)}</span>)}
            </Hodnota>
            <Hodnota popis="Mena">{mena}</Hodnota>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Hodnota popis="Bez DPH">
              {kop(formatujCislo(Number(q.subtotal ?? 0), 2), "Bez DPH", <span className="suma">{formatujCislo(Number(q.subtotal ?? 0), 2)}</span>)}
            </Hodnota>
            <Hodnota popis="DPH">
              {kop(formatujCislo(Number(q.vat_total ?? 0), 2), "DPH", <span className="suma">{formatujCislo(Number(q.vat_total ?? 0), 2)}</span>)}
            </Hodnota>
          </div>
          {zlava > 0 ? (
            <Hodnota popis="Zľava">
              <span className="suma">−{formatujCislo(zlava, 2)}</span>
            </Hodnota>
          ) : null}
        </Sekcia>

        <Sekcia nadpis="Odberateľ">
          <Hodnota popis="Názov">{kop(q.customer_name, "Odberateľ")}</Hodnota>
          <div className="grid grid-cols-2 gap-3">
            <Hodnota popis="IČO">{kop(q.customer_ico, "IČO")}</Hodnota>
            <Hodnota popis="DIČ">{kop(q.customer_dic, "DIČ")}</Hodnota>
          </div>
          <Rozsirene>
            <Hodnota popis="Ulica a číslo">{kop(q.customer_street, "Ulica a číslo")}</Hodnota>
            <div className="grid grid-cols-[2fr_1fr] gap-3">
              <Hodnota popis="Mesto">{kop(q.customer_city, "Mesto")}</Hodnota>
              <Hodnota popis="PSČ">{kop(q.customer_zip, "PSČ")}</Hodnota>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Hodnota popis="Krajina">{q.customer_country}</Hodnota>
              <Hodnota popis="E-mail">{kop(q.customer_email, "E-mail")}</Hodnota>
            </div>
          </Rozsirene>
        </Sekcia>

        {q.notes ? (
          <Sekcia nadpis="Poznámka">
            <div className="group/kop flex items-start gap-2 rounded-lg border border-border px-3 py-2 text-sm">
              <p className="min-w-0 flex-1 whitespace-pre-wrap">{q.notes}</p>
              <TlacidloKopirovat hodnota={q.notes} popis={t("Poznámka")} />
            </div>
          </Sekcia>
        ) : null}

        <Sekcia nadpis="Položky">
          <ZoznamPoloziek polozky={polozky} mena={mena} />
        </Sekcia>

        {prilohy}
      </PanelKompaktny>
    </RozlozenieKompaktne>
  );
}
