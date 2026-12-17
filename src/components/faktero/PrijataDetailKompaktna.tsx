import { PataOdovzdanehoDokladu, useStiahnutXmlZnova } from "./PataOdovzdanehoDokladu";
import { useProgramOdovzdania } from "./OdovzdanieDokladu";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { udajeZPrijatej } from "@/lib/faktero/nespracovane";
import { popisyRiadkuDph } from "./VolbaSadzbyDph";
import { UpozornenieZlejDph } from "./OpravaRozpisuDph";
import { PoznamkaRucnejDph } from "./RucnaDph";
import { jeVsOdvodeny, POPIS_ODVODENEHO_VS, vsPrijatejNaZobrazenie } from "@/lib/faktero/variabilny-symbol";
import { useServerFn } from "@tanstack/react-start";
import { Pencil } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { menaClenovFirmy } from "@/lib/faktero/invitations.functions";
import { menoSpracovatela, nahralDokladu, spracovanieDokladu } from "@/lib/faktero/spracoval";
import { datumNaDoklade } from "@/lib/faktero/faktura-jazyk";
import { formatujCislo } from "@/lib/faktero/mena";
import { formatujIban, upravIban } from "@/lib/faktero/platobny-ucet";
import { rozpisPrijatej } from "@/lib/faktero/prijate-do-pohody";
import { useKrajinaDane, useNeplatitelDph } from "@/lib/faktero/krajina-firmy";
import { PoznamkaNeplatitelaDph } from "./PoznamkaNeplatitelaDph";
import { bezKontrolyRozpisuDph, prijataVPreneseni } from "@/lib/faktero/neplatitel-dph";
import { typPrijatejFaktury } from "@/lib/faktero/uhrady-prijatej";
import { jePrijatyDanovyDoklad } from "@/lib/faktero/prijaty-danovy-doklad";
import { zadaj } from "@/lib/potvrdenie";
import { useT } from "@/lib/i18n/useT";
import { lokalJazyka } from "@/lib/i18n/jazyk";
import { ZbaleneK } from "./DetailDokladuKompaktny";
import { PolozkyNaCitanie } from "./PolozkyNaCitanie";
import {
  BEZ_RAMU,
  Hodnota,
  NahladKompaktny,
  PanelKompaktny,
  RozlozenieKompaktne,
  Rozsirene,
  Sekcia,
} from "./KompaktnyDetail";
import { KartaUhrady, UhradyOkno, oznacitUhradenu, useUhradyPrijatej } from "./UhradyPrijatej";
import { ZauctovaniePanel } from "./ZauctovaniePanel";
import { PrilohyFaktury } from "./PrilohyFaktury";
import { HistoriaDokladu } from "./HistoriaDokladu";
import { KomentarePanel } from "./KomentarePanel";
import { KomentarDokladu } from "./StavDokladu";
import { HromadnyPrikaz } from "./HromadnyPrikaz";
import { PravidloZDokladu } from "./PravidloZDokladu";
import { DatumPrijatiaInfo, DatumPrijatiaOtaznik } from "./DatumPrijatiaInfo";
import { jeSamozdanenie } from "@/lib/faktero/datum-prijatia";
import { datumDphDokladu } from "@/lib/faktero/datum-dph";
import { DatumDphOtaznik, DatumDphRozdiel, POPIS_DATUM_DPH } from "./DatumDphInfo";
import { KtoKedyDokladu } from "./KtoKedyDokladu";
import { Kopirovatelne, TlacidloKopirovat, maHodnotu } from "./Kopirovat";

/**
 * Obsah `Hodnota` s ikonou kopírovania (FAK-677). Prázdna hodnota vráti null,
 * aby `Hodnota` ďalej ukázala „—“.
 */
function kop(hodnota: string | number | null | undefined, popis: string, zobrazit?: ReactNode) {
  if (!maHodnotu(hodnota)) return null;
  return (
    <Kopirovatelne hodnota={hodnota} popis={popis}>
      {zobrazit ?? hodnota}
    </Kopirovatelne>
  );
}

/**
 * Detail prijatej faktúry v kompaktnom rozložení — ten istý vzhľad ako
 * nespracovaný doklad (NespracovanyKompaktny): veľký náhľad dokladu s
 * nástrojmi na jednej strane, úzky panel so sekciami na druhej (Základné
 * údaje so zaúčtovaním hneď za typom dokladu, Čiastka a DPH, Dodávateľ,
 * Platobné údaje, Úhrada, Poznámka, Položky), Zaúčtovať v pätičke panelu.
 * Údaje aj akcie sú tie isté ako v klasickom rozložení.
 */
export function PrijataDetailKompaktna({
  row,
  nahladUrl,
  navrh,
  onZmena,
  onStiahni,
  onPrepniPolozky,
  onVratitZalohu,
  hore,
  bokom,
}: {
  row: any;
  nahladUrl: string | null;
  /** Neodsúhlasená samofaktúra — ešte nie je dlh, neplatí sa ani neúčtuje. */
  navrh: boolean;
  onZmena: () => void;
  onStiahni: () => void;
  onPrepniPolozky?: (vypnut: boolean) => void;
  /**
   * „Vrátiť z Pohody (opraviť)“ pre odovzdanú zálohovú faktúru (tá panel
   * zaúčtovania nemá) — v pätičke ako pri faktúre a bločku.
   */
  onVratitZalohu?: () => void | Promise<unknown>;
  /** Štítky, stav dokladu, samofaktúra, schvaľovanie — nad hlavičkou. */
  hore?: ReactNode;
  /** Zákazka, predĺženie splatnosti, platba cez banku — pod platobnými údajmi. */
  bokom?: ReactNode;
}) {
  const { t, jazyk } = useT();
  const loc = lokalJazyka(jazyk);
  const krajina = useKrajinaDane();
  // Neplatiteľ DPH: rozpis sa neukazuje — DPH sa neodpočítava, celá suma je náklad (17. 11.).
  const neplatitel = useNeplatitelDph();
  const nacitajMena = useServerFn(menaClenovFirmy);
  const [mena, setMena] = useState<Record<string, string>>({});
  useEffect(() => {
    nacitajMena({ data: { company_id: row.company_id } })
      .then((m) => setMena(m as Record<string, string>))
      .catch(() => setMena({}));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [row.company_id]);
  const { uhrady, stav, nacitaj } = useUhradyPrijatej(row);
  // Číslo zálohovej faktúry, ktorú táto faktúra zúčtováva (do riadku odpočtu).
  const [cisloZalohy, setCisloZalohy] = useState<string | null>(null);
  useEffect(() => {
    if (!row.advance_invoice_id) return setCisloZalohy(null);
    let zive = true;
    void supabase
      .from("purchase_invoices")
      .select("invoice_number")
      .eq("id", row.advance_invoice_id)
      .maybeSingle()
      .then(({ data }) => zive && setCisloZalohy((data as any)?.invoice_number ?? null));
    return () => {
      zive = false;
    };
  }, [row.advance_invoice_id]);
  const [okno, setOkno] = useState(false);
  // Pätička panelu a sekcia Poznámka — tlačidlá a účtovnú poznámku tam presunie ZauctovaniePanel.
  const [pataEl, setPataEl] = useState<HTMLDivElement | null>(null);
  const [poznamkaEl, setPoznamkaEl] = useState<HTMLDivElement | null>(null);
  const [prikaz, setPrikaz] = useState(false);
  const menaDokladu = row.currency ?? "EUR";
  const spracovanie = spracovanieDokladu(row, "prijata");
  const spracoval = menoSpracovatela(spracovanie, mena);
  const ulozil = nahralDokladu(row.source, row.created_by, mena);
  const casSpracovania = spracovanie?.kedy
    ? new Date(spracovanie.kedy).toLocaleString(loc, { dateStyle: "short", timeStyle: "short" })
    : null;
  const nahrate = row.created_at
    ? new Date(row.created_at).toLocaleString(loc, { dateStyle: "short", timeStyle: "short" })
    : null;
  const zamknute = Boolean(row.exported_at || row.locked_at);
  // Odovzdaná zálohová faktúra: pätička ako pri faktúre (bez „Opraviť zaúčtovanie“ — neúčtuje sa).
  const zalohaVPohode = row.type === "proforma" && !navrh && Boolean(row.exported_at);
  const programZalohy = useProgramOdovzdania(row.export_job_id, zalohaVPohode);
  const stiahnutXmlZnova = useStiahnutXmlZnova();

  async function upravInterne() {
    const v = await zadaj(t("Interné číslo (číslo dokladu v účtovníctve)"), {
      predvolene: row.pohoda_cislo ?? "",
    });
    if (v === null || v === undefined) return;
    const { error } = await supabase
      .from("purchase_invoices")
      .update({ pohoda_cislo: String(v).trim() || null })
      .eq("id", row.id);
    if (error) return toast.error(error.message);
    toast.success(t("Uložené"));
    onZmena();
  }

  const obnov = () => {
    void nacitaj();
    onZmena();
  };
  // Daňový doklad k prijatej platbe sa neplatí — záloha, ku ktorej patrí, je zaplatená.
  const danovy = jePrijatyDanovyDoklad(row);
  const uhradaMozna = !navrh && !danovy && row.status !== "cancelled" && row.status !== "draft";
  const polozkyVypnute =
    Array.isArray(row.polozky_vypnute) &&
    row.polozky_vypnute.length > 0 &&
    (!Array.isArray(row.items) || row.items.length === 0);
  const polozkyDokladu = (
    polozkyVypnute ? row.polozky_vypnute : Array.isArray(row.items) ? row.items : []
  ) as any[];
  /*
    Odpočet zaplatenej (nezdanenej) zálohy nie je položka s DPH — rozpis sa ním
    nemení, len suma na úhradu. Ukazuje sa ako záporný riadok pod položkami,
    rovnako ako je na doklade („Predplatba … −900“).
  */
  const odpocetZalohy = Math.abs(Number(row.advance_amount ?? 0)) || 0;
  const polozky =
    odpocetZalohy > 0 && polozkyDokladu.length
      ? [
          ...polozkyDokladu,
          {
            name: cisloZalohy
              ? t("Odpočet zálohy č. {cislo}", { cislo: cisloZalohy })
              : t("Odpočet zálohy"),
            quantity: 1,
            unit_price: -odpocetZalohy,
            total: -odpocetZalohy,
            vat_rate: 0,
          },
        ]
      : polozkyDokladu;

  const pdf = String(row.file_mime ?? "").includes("pdf");
  const nazovSuboru = `${row.invoice_number || t("Doklad")}.${
    String(row.file_path ?? "")
      .split(".")
      .pop() || "pdf"
  }`;
  const rozpis = rozpisPrijatej(row);
  const celkom = Number(row.amount_total ?? 0);
  const sumaSedi =
    Math.abs(celkom) > 0 &&
    Math.abs(Number(row.amount_without_vat ?? 0) + Number(row.vat_amount ?? 0) - celkom) < 0.015;
  const ibanOk = Boolean(row.supplier_iban && upravIban(row.supplier_iban));
  // Zvýraznenie uložených údajov v náhľade (ako v Nespracovaných).
  const udajeNahladu = useMemo(() => udajeZPrijatej(row).udaje, [row]);

  return (
    <RozlozenieKompaktne
      nahlad={
        <NahladKompaktny
          subor={
            row.file_path
              ? nahladUrl
                ? {
                    url: nahladUrl,
                    nazov: nazovSuboru,
                    mime: row.file_mime ?? (pdf ? "application/pdf" : null),
                  }
                : undefined
              : null
          }
          prazdne="K dokladu nie je súbor na náhľad."
          udaje={udajeNahladu}
        />
      }
    >
      <PanelKompaktny
        pata={
          <div ref={setPataEl} className="space-y-2 empty:hidden">
            {zalohaVPohode && onVratitZalohu ? (
              <PataOdovzdanehoDokladu
                row={row}
                druh="prijata"
                program={programZalohy}
                onVratit={onVratitZalohu}
                onStiahniXml={() => stiahnutXmlZnova("prijata", row.company_id, row.id)}
                bezOpravy
                onZmena={onZmena}
              />
            ) : null}
          </div>
        }
        data-detail-prijatej=""
      >
        {hore ? <div className="m-4 space-y-3 [&>*]:mb-0!">{hore}</div> : null}

        <Sekcia nadpis="Základné údaje" id="zauctovanie">
          <Hodnota popis="Typ dokladu">{t(typPrijatejFaktury(row, krajina))}</Hodnota>
          {/* Zaúčtovanie hneď za typom dokladu — ako pri nespracovanom doklade. */}
          {(row.type === "regular" || danovy) && !navrh ? (
            <ZauctovaniePanel
              row={row}
              onZmena={onZmena}
              kompaktne
              vPaneli={{ pata: pataEl, poznamka: poznamkaEl }}
              pravidloZDokladu={
                !zamknute ? (
                  <PravidloZDokladu
                    companyId={row.company_id}
                    zaklad={{
                      druh: "prijata",
                      nazov: row.supplier_name,
                      ico: row.supplier_ico,
                      odosielatel: row.odosielatel_mailu ?? null,
                      vs: row.variable_symbol,
                      platba: row.payment_method,
                      predkontacia: row.pohoda_predkontacia ?? "",
                      clenenie: row.pohoda_clenenie_dph ?? "",
                      kv: row.kv_clenenie ?? "",
                      kategoria: row.category ?? "",
                    }}
                  />
                ) : null
              }
            />
          ) : null}
          <Hodnota popis={danovy ? "Číslo dokladu" : "Číslo faktúry"}>
            {kop(row.invoice_number, t(danovy ? "Číslo dokladu" : "Číslo faktúry")) ?? t("bez čísla")}
          </Hodnota>
          {danovy ? (
            <>
              <Hodnota popis="Dátum vydania">
                {kop(row.issue_date ? datumNaDoklade(row.issue_date) : null, t("Dátum vydania"))}
              </Hodnota>
              <Hodnota popis="K zálohovej faktúre">{kop(cisloZalohy, t("K zálohovej faktúre"))}</Hodnota>
            </>
          ) : (
          <div className="grid grid-cols-2 gap-3">
            <Hodnota popis="Dátum vydania">
              {kop(row.issue_date ? datumNaDoklade(row.issue_date) : null, t("Dátum vydania"))}
            </Hodnota>
            <Hodnota popis="Dátum splatnosti">
              {kop(row.due_date ? datumNaDoklade(row.due_date) : null, t("Dátum splatnosti"))}
            </Hodnota>
          </div>
          )}
          <Hodnota popis={danovy ? "Dátum prijatia platby (DUZP)" : "Dátum dodania (DUZP)"}>
            {kop(
              row.delivery_date ?? row.issue_date ? datumNaDoklade(row.delivery_date ?? row.issue_date) : null,
              t(danovy ? "Dátum prijatia platby (DUZP)" : "Dátum dodania (DUZP)"),
            )}
          </Hodnota>
          {/* Dátum daňovej povinnosti — uložený, inak doterajšie pravidlo (sivá poznámka). */}
          {row.type !== "proforma" && datumDphDokladu(row, "prijata") ? (
            <div>
              <Hodnota popis={POPIS_DATUM_DPH} napoveda={<DatumDphOtaznik druh="prijata" />}>
                {kop(datumNaDoklade(datumDphDokladu(row, "prijata")), t(POPIS_DATUM_DPH))}
                {row.datum_dph ? null : (
                  <span className="ml-1 text-muted-foreground">{t("(podľa DUZP a prijatia)")}</span>
                )}
              </Hodnota>
              {row.datum_dph ? (
                <DatumDphRozdiel
                  kompaktne
                  datumDph={row.datum_dph}
                  dodanie={row.delivery_date ?? row.issue_date}
                />
              ) : null}
            </div>
          ) : null}
          {/* Dátum prijatia rozhoduje o období odpočtu DPH — preto hneď viditeľný. */}
          <Hodnota popis="Dátum prijatia" napoveda={<DatumPrijatiaOtaznik />}>
            {kop(row.received_date ? datumNaDoklade(row.received_date) : null, t("Dátum prijatia"))}
          </Hodnota>
          <DatumPrijatiaInfo
            kompaktne
            vystavenie={row.issue_date}
            dodanie={row.delivery_date}
            prijatie={row.received_date}
            dobropis={Boolean(row.opravuje_cislo) || Number(row.amount_total ?? 0) < 0}
            samozdanenie={jeSamozdanenie(row)}
            bezOdpoctu={row.type === "proforma"}
            datumDph={row.datum_dph ?? null}
          />
          {/* Kto doklad nahral, uložil a zaúčtoval — viditeľne, s dátumom a časom. */}
          <div className="mt-2">
            <KtoKedyDokladu companyId={row.company_id} agenda="prijata" row={row} bezRamu />
          </div>
          <Rozsirene>
            <div className="flex items-start gap-2">
              <div className="min-w-0 flex-1">
                <Hodnota popis="Interné číslo">{kop(row.pohoda_cislo, t("Interné číslo"))}</Hodnota>
              </div>
              {!row.exported_at ? (
                <button
                  type="button"
                  onClick={() => void upravInterne()}
                  aria-label={t("Upraviť interné číslo")}
                  className="mt-1 rounded-md p-2 text-muted-foreground hover:bg-secondary hover:text-foreground"
                >
                  <Pencil className="h-4 w-4" />
                </button>
              ) : null}
            </div>
            <Hodnota popis="Uložil">
              {ulozil ??
                (row.source === "mail"
                  ? t("e-mailom")
                  : row.source === "api"
                    ? t("cez API")
                    : null)}
            </Hodnota>
            {spracovanie ? <Hodnota popis="Spracoval">{spracoval ?? t("kolega")}</Hodnota> : null}
            {casSpracovania ? (
              <Hodnota popis="Dátum a čas spracovania">{casSpracovania}</Hodnota>
            ) : null}
            {nahrate ? <Hodnota popis="Dátum a čas nahratia">{nahrate}</Hodnota> : null}
          </Rozsirene>
        </Sekcia>

        <Sekcia nadpis="Čiastka a DPH" ok={sumaSedi}>
          <div className="grid grid-cols-2 gap-3">
            <Hodnota popis="Celková suma">
              <Kopirovatelne hodnota={formatujCislo(celkom, 2)} popis={t("Celková suma")}>
                <span className="tabular-nums">{formatujCislo(celkom, 2)}</span>
              </Kopirovatelne>
            </Hodnota>
            <Hodnota popis="Mena">{menaDokladu}</Hodnota>
          </div>
          {bezKontrolyRozpisuDph(neplatitel, prijataVPreneseni(row)) && row.type !== "proforma" ? (
            <PoznamkaNeplatitelaDph />
          ) : null}
          {!bezKontrolyRozpisuDph(neplatitel, prijataVPreneseni(row)) && rozpis.map((r) => (
            <div
              key={`${r.sadzba}-${r.pdp ? 1 : 0}-${(r as any).vat_category ?? ""}`}
              className="grid grid-cols-2 gap-3"
            >
              <Hodnota popis={popisyRiadkuDph(r as any, t).zaklad}>
                <Kopirovatelne hodnota={formatujCislo(r.zaklad, 2)} popis={popisyRiadkuDph(r as any, t).zaklad}>
                  <span className="tabular-nums">{formatujCislo(r.zaklad, 2)}</span>
                </Kopirovatelne>
              </Hodnota>
              <Hodnota popis={popisyRiadkuDph(r as any, t).dan}>
                <Kopirovatelne hodnota={formatujCislo(r.dph, 2)} popis={popisyRiadkuDph(r as any, t).dan}>
                  <span className="tabular-nums">{formatujCislo(r.dph, 2)}</span>
                </Kopirovatelne>
              </Hodnota>
            </div>
          ))}
          {stav.zaloha > 0 && !danovy ? (
            <div className="grid grid-cols-2 gap-3">
              <Hodnota
                popis={cisloZalohy ? t("Odpočet zálohy č. {cislo}", { cislo: cisloZalohy }) : t("Odpočet zálohy")}
              >
                <span className="tabular-nums">−{formatujCislo(stav.zaloha, 2)}</span>
              </Hodnota>
              <Hodnota popis="Na úhradu">
                <Kopirovatelne hodnota={formatujCislo(stav.naUhradu, 2)} popis={t("Na úhradu")}>
                  <span className="font-semibold tabular-nums">{formatujCislo(stav.naUhradu, 2)}</span>
                </Kopirovatelne>
              </Hodnota>
            </div>
          ) : null}
          {row.type === "proforma" ? (
            <p className="text-xs text-muted-foreground">
              {t("Nie je daňový doklad — daň prinesie ostrá faktúra.")}
            </p>
          ) : danovy ? (
            <p className="text-xs text-muted-foreground">
              {t("K zaplatenej zálohe — neplatí sa, DPH sa z neho odpočíta.")}
            </p>
          ) : null}
          {/* DPH ručne podľa dokladu dodávateľa — kto a kedy ju potvrdil (Patrik 8. 12.). */}
          <PoznamkaRucnejDph doklad={row} kompaktne />
          {/* Uložená faktúra so zlou DPH (staré dáta, prenos len s hlavičkou) — oprava rozpisu. */}
          <UpozornenieZlejDph
            tabulka="purchase_invoices"
            doklad={row}
            krajina={krajina}
            zamknute={zamknute}
            onOpravene={onZmena}
          />
        </Sekcia>

        <Sekcia nadpis="Dodávateľ">
          <Hodnota popis="Názov">{kop(row.supplier_name, t("Dodávateľ"))}</Hodnota>
          <div className="grid grid-cols-2 gap-3">
            <Hodnota popis="IČO">{kop(row.supplier_ico, t("IČO"))}</Hodnota>
            <Hodnota popis="IČ DPH">{kop(row.supplier_ic_dph, t("IČ DPH"))}</Hodnota>
          </div>
          {/* Adresa, krajina a DIČ sú menej dôležité — pod „Zobraziť viac“. */}
          <Rozsirene>
            <Hodnota popis="Ulica a číslo">
              {/* Ikona pri ulici skopíruje celú adresu naraz (ulica, PSČ mesto). */}
              {kop(
                [row.supplier_street, [row.supplier_zip, row.supplier_city].filter(Boolean).join(" ")]
                  .filter(Boolean)
                  .join(", ") || null,
                t("Adresa"),
                row.supplier_street,
              ) ?? (row.supplier_street || null)}
            </Hodnota>
            <div className="grid grid-cols-[2fr_1fr] gap-3">
              <Hodnota popis="Mesto">{kop(row.supplier_city, t("Mesto"))}</Hodnota>
              <Hodnota popis="PSČ">{kop(row.supplier_zip, t("PSČ"))}</Hodnota>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Hodnota popis="Krajina">{row.supplier_country}</Hodnota>
              <Hodnota popis="DIČ">{kop(row.supplier_dic, t("DIČ"))}</Hodnota>
            </div>
          </Rozsirene>
        </Sekcia>

        <Sekcia nadpis="Platobné údaje">
          <Hodnota popis="Variabilný symbol">{jeVsOdvodeny(row) ? (
            <span className="italic" title={t(POPIS_ODVODENEHO_VS)}>{vsPrijatejNaZobrazenie(row)}</span>
          ) : (
            kop(vsPrijatejNaZobrazenie(row) || null, t("Variabilný symbol"))
          )}</Hodnota>
          <Hodnota popis="IBAN" ok={ibanOk}>
            {/* Do schránky IBAN bez medzier — banky ho tak berú najistejšie. */}
            {kop(
              row.supplier_iban ? String(row.supplier_iban).replace(/\s+/g, "") : null,
              t("IBAN"),
              <span className="font-mono text-xs">{formatujIban(row.supplier_iban)}</span>,
            )}
          </Hodnota>
          <Rozsirene>
            <Hodnota popis="Konštantný symbol">{kop(row.constant_symbol, t("Konštantný symbol"))}</Hodnota>
            <Hodnota popis="Špecifický symbol">{kop(row.specific_symbol, t("Špecifický symbol"))}</Hodnota>
          </Rozsirene>
          {bokom}
        </Sekcia>

        {uhradaMozna ? (
          <Sekcia nadpis="Úhrada">
            <div className={`${BEZ_RAMU} [&>*>div:last-child]:px-0!`}>
              <KartaUhrady
                row={row}
                stav={stav}
                onOznacit={async () => {
                  const ok = await oznacitUhradenu(row, stav.zostava, t, () =>
                    zadaj(
                      t("Dátum úhrady"),
                      { predvolene: new Date().toLocaleDateString("sv-SE"), typ: "date" },
                      { potvrdit: t("Označiť ako uhradenú") },
                    ),
                  );
                  if (ok) obnov();
                }}
                onUhradit={row.supplier_iban ? () => setPrikaz(true) : undefined}
                onPridat={() => setOkno(true)}
              />
            </div>
          </Sekcia>
        ) : null}

        <Sekcia nadpis="Poznámka">
          {/* Účtovnú poznámku sem presunie panel zaúčtovania (vPaneli.poznamka). */}
          <div ref={setPoznamkaEl} className="empty:hidden" />
          <KomentarDokladu tabulka="purchase_invoices" id={row.id} komentar={row.komentar} />
          {row.note ? (
            <p className="group/kop relative whitespace-pre-wrap rounded-lg border border-border px-3 py-2 pr-9 text-sm">
              {row.note}
              <TlacidloKopirovat hodnota={row.note} popis={t("Poznámka")} className="absolute right-1.5 top-1.5 ml-0" />
            </p>
          ) : null}
        </Sekcia>

        <Sekcia
          nadpis="Položky"
          akcia={
            onPrepniPolozky && !row.samofakturacia && !row.exported_at && polozky.length ? (
              <button
                type="button"
                onClick={() => onPrepniPolozky(!polozkyVypnute)}
                className="rounded-md border border-border px-2.5 py-1 text-xs hover:bg-secondary"
                title={
                  polozkyVypnute
                    ? t("Vrátiť položky — rozúčtovanie a export ich znova použijú")
                    : t("Zle vyčítané položky — účtovať len podľa súčtov a rozpisu DPH v hlavičke")
                }
              >
                {polozkyVypnute ? t("Zapnúť položky") : t("Vypnúť položky")}
              </button>
            ) : null
          }
        >
          {polozkyVypnute ? (
            <span className="inline-block rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
              {t("vypnuté")}
            </span>
          ) : null}
          <PolozkyNaCitanie polozky={polozky} mena={menaDokladu} vypnute={polozkyVypnute} />
        </Sekcia>

        {/* Karty, ktoré majú vlastný nadpis — v paneli bez druhého rámu; dlaždice príloh po troch. */}
        <div className={`border-b border-border px-4 py-4 sm:[&_ul]:grid-cols-3! ${BEZ_RAMU}`}>
          <PrilohyFaktury
            druh="purchase_invoice"
            dokladId={row.id}
            mozeMenit={!row.exported_at}
            kompaktne
            hlavny={
              row.file_path
                ? {
                    nazov: nazovSuboru,
                    url: nahladUrl,
                    mime: row.file_mime ?? null,
                    stiahni: onStiahni,
                  }
                : null
            }
          />
        </div>
        {!navrh ? (
          <div
            id="komentare"
            className={`scroll-mt-24 border-b border-border px-4 py-4 ${BEZ_RAMU}`}
          >
            <KomentarePanel companyId={row.company_id} agenda="prijata" id={row.id} />
          </div>
        ) : null}
        {!navrh ? (
          <div className={BEZ_RAMU}>
            <ZbaleneK nadpis="História dokladu">
              <HistoriaDokladu companyId={row.company_id} agenda="prijata" id={row.id} row={row} />
            </ZbaleneK>
          </div>
        ) : null}
      </PanelKompaktny>

      {okno ? (
        <UhradyOkno
          row={row}
          uhrady={uhrady}
          stav={stav}
          onClose={() => setOkno(false)}
          onZmena={obnov}
        />
      ) : null}
      {prikaz ? (
        <HromadnyPrikaz
          companyId={row.company_id}
          faktury={[row]}
          onClose={() => setPrikaz(false)}
        />
      ) : null}
    </RozlozenieKompaktne>
  );
}
