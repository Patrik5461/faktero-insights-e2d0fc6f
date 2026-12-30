import { PreddefinovanaPoznamka } from "./PreddefinovanaPoznamka";
import { DesatinnePole } from "@/components/faktero/DesatinnePole";
import { ZalohaDanovehoDokladu } from "./ZalohaDanovehoDokladu";
import { OdpocetZalohyNespracovaneho } from "@/components/faktero/OdpocetZalohyNespracovaneho";
import { UpozornenieObjednavky } from "./PovinnaObjednavka";
import { getActiveCompanyId } from "@/lib/faktero/active-company";
import { PolozkyNespracovaneho } from "./PolozkyNespracovaneho";
import { JobPicker } from "./JobPicker";
import { VozidloPicker } from "./VozidloPicker";
import { useState, type ReactNode } from "react";
import {
  NahladKompaktny,
  PanelKompaktny,
  Pole,
  RozlozenieKompaktne,
  Rozsirene,
  Sekcia,
  TLACIDLO_DRUHE,
  TLACIDLO_HLAVNE,
  ramik,
} from "./KompaktnyDetail";
import { Link } from "@tanstack/react-router";
import { Loader2, Plus } from "lucide-react";
import {
  udajZPrvku,
  useHoverPola,
  usePokynPosunu,
  type ZvyraznenieNahladu,
} from "./ZvyraznenieVytazenych";
import { poleZPrvku } from "./NahladSVyberom";
import { kvAutoNespracovaneho } from "@/lib/faktero/kv-auto";
import { PoliaZauctovania, type Navrhy } from "./ZauctovaniePanel";
import { NauceneZDodavatela } from "./NauceneZDodavatela";
import { NavrhAiNespracovaneho } from "./NavrhAi";
import { oznaceniaZUdajov } from "@/lib/faktero/ai-predkontacia";
import {
  DRUHY_NESPRACOVANYCH,
  NAZVY_POLI,
  datumDphUdajov,
  jeDruhPrijatej,
  kontrolaSumy,
  maDatumDph,
  zmenaDatumovUdajov,
  type DruhNespracovaneho,
  type UdajeNespracovaneho,
  textVytvorenia,
} from "@/lib/faktero/nespracovane";
import { DRUHY_OSTATNYCH } from "@/lib/faktero/ostatne-doklady";
import { upravIban } from "@/lib/faktero/platobny-ucet";
import { FsKontrolaDodavatela } from "./FsKontrolaDodavatela";
import { useT } from "@/lib/i18n/useT";
import { DatumPrijatiaInfo, DatumPrijatiaOtaznik } from "./DatumPrijatiaInfo";
import { DatumDphOtaznik, DatumDphRozdiel } from "./DatumDphInfo";
import { NastavitPredvolene } from "./NastavitPredvolene";
import { KontrolaSumyBlocku, VstupZaokruhlenia } from "./KontrolaSumyBlocku";
import { UpozornenieRozpisuDph } from "./UpozornenieRozpisuDph";
import { SadzbyPodlaDatumu } from "./SadzbyPodlaDatumu";
import { PoznamkaNeplatitelaDph } from "./PoznamkaNeplatitelaDph";
import { popisyRiadkuDph, VolbaSadzbyDph } from "./VolbaSadzbyDph";
import { PoleDph } from "./EditorRozpisuDph";
import { bezRucnej, vypocitanaDph, zmenaZakladu, type RiadokRozpisu } from "./dph-formular";
import type { VysledokKontroly } from "@/lib/faktero/rozpis-dph-kontrola";



/*
  Rozloženie nespracovaného dokladu kompaktné: veľký náhľad s
  nástrojmi, úzky panel s kompaktnými poľami (popis v rámčeku), zelená fajka
  pri sedieacich súčtoch a platnom IBAN-e, výkričník pri chýbajúcom poli a
  tlačidlá Uložiť zmeny / Vytvoriť stále na spodku panelu. Logika je tá istá
  ako v klasickom rozložení — mení sa len vzhľad.
*/

export function NespracovanyKompaktny({
  subor,
  stav,
  chybaCitania,
  odomknutie,
  varovania = [],
  poznamkyDatumov,
  druh,
  setDruh,
  u,
  setU,
  navrhy,
  stavNavrhuAi,
  chyby,
  sucty,
  sadzby,
  kontrolaRozpisu = null,
  bezRozpisuDph = false,
  busy,
  onVytvor,
  onUloz,
  onZmaz,
  companyId,
  pravidlo,
  pravidloZDokladu,
  rozdielVyrovna = null,
  upozornenie,
  nahradaUdajov = null,
  zvyraznenie,
  onPrepniZvyraznenie,
}: {
  subor: { url: string | null; nazov: string | null; mime: string | null };
  stav: string;
  chybaCitania: string | null;
  /** Zaheslované PDF — namiesto textu chyby sa ukáže zadanie hesla. */
  odomknutie?: ReactNode;
  varovania?: string[];
  /** Dátumy v cudzom tvare na doklade („Na doklade: 11/1/2026 (americký…)“), kľúč = pole údajov. */
  poznamkyDatumov?: Record<string, string>;
  druh: DruhNespracovaneho | "";
  setDruh: (d: DruhNespracovaneho) => void;
  u: UdajeNespracovaneho;
  setU: (u: UdajeNespracovaneho) => void;
  navrhy: Navrhy | null;
  /** Stav návrhu zaúčtovania (AI) — „bez_ciselnika" ukáže odkaz na číselník. */
  stavNavrhuAi?: string | null;
  chyby: string[];
  sucty: { zaklad: number; dph: number; celkom: number };
  sadzby: number[];
  /** Kontrola rozpisu DPH (`kontrolaRozpisuUdajov`) — upozornenie v „Čiastka a DPH“. */
  kontrolaRozpisu?: VysledokKontroly | null;
  /** Neplatiteľ DPH — rozpis sa neukazuje ani nepýta, len veta (`neplatitel-dph.ts`). */
  bezRozpisuDph?: boolean;
  busy: boolean;
  onVytvor: () => void;
  onUloz: () => void;
  onZmaz: () => void;
  companyId?: string;
  /** Pravidlo automatického účtovania (výber a hviezdička) — v sekcii Zaúčtovanie. */
  pravidlo?: ReactNode;
  /** „Vytvoriť pravidlo z tohto dokladu" — pod tlačidlom Vytvoriť. */
  pravidloZDokladu?: ReactNode;
  /** Rozdiel položiek v tolerancii, ktorý doplní vyrovnávacia položka. */
  rozdielVyrovna?: number | null;
  /** Výrazné upozornenie nad údajmi (napr. vlastná vystavená faktúra podľa IBAN-u). */
  upozornenie?: ReactNode;
  /**
   * Namiesto údajov dokladu (vydaná faktúra: výber vystavenej faktúry) —
   * ostáva len typ dokladu, upozornenia a tento obsah.
   */
  nahradaUdajov?: ReactNode;
  /** Zvýraznenie vyťažených údajov v náhľade PDF; aktívne pole určí kurzor v paneli. */
  zvyraznenie?: Omit<ZvyraznenieNahladu, "aktivne">;
  onPrepniZvyraznenie?: () => void;
}) {
  const { t } = useT();
  // Pole s kurzorom — jeho miesto sa v náhľade zvýrazní a náhľad sa naň posunie (len keď ho nie je vidno).
  // Aj riadky rozpisu DPH a položky (`data-vytazene`), nie len polia s popisom.
  const [aktivnePole, setAktivnePole] = useState<string | null>(null);
  const pokynPosunu = usePokynPosunu();
  // Fokus mimo poľa zvýraznenie zruší; klik mimo poľa (tlačidlo, prázdne miesto) ho nechá.
  const klikDoPola = (cielEl: EventTarget | null, klik = false) => {
    const k = udajZPrvku(cielEl as Element | null, poleZPrvku);
    if (klik && !k) return;
    setAktivnePole(k);
    pokynPosunu.nastav(k);
  };
  // Pole pod myšou má prednosť pred poľom s kurzorom — len pri zvýraznení, náhľad nehýbe.
  const hoverPola = useHoverPola(poleZPrvku);
  const zvyraznenePole = hoverPola.pole ?? aktivnePole;
  const blocek = druh === "blocek";
  const faktura = jeDruhPrijatej(druh);
  // Daňový doklad k prijatej platbe — neplatí sa (bez splatnosti), DUZP = deň prijatia platby.
  const danovy = druh === "danovy";
  const zle = (k: string) => chyby.includes(k);
  const ram = (k: string) => `${ramik} ${zle(k) ? "dk-ramik-chyba" : "border-input"}`;
  const set = (z: Partial<UdajeNespracovaneho>) => setU({ ...u, ...z });
  const setDod = (z: Partial<UdajeNespracovaneho["dodavatel"]>) =>
    setU({ ...u, dodavatel: { ...u.dodavatel, ...z } });
  // Zmena dátumu dodania, vydania či prijatia — dátum daňovej povinnosti ide s DUZP, kým ho človek nezmení.
  const setDatum = (z: Partial<Pick<UdajeNespracovaneho, "datumDodania" | "datumVystavenia" | "datumPrijatia">>) =>
    set(zmenaDatumovUdajov(u, z, druh));
  const datumDph = datumDphUdajov(u, druh);
  const poleDatumDph = maDatumDph(druh) ? (
    <Pole popis="Dátum daňovej povinnosti" napoveda={<DatumDphOtaznik druh="prijata" />}>
      <input
        type="date"
        aria-label={t("Dátum daňovej povinnosti")}
        value={datumDph}
        onChange={(e) => set({ datumDph: e.target.value })}
        className={ram("")}
        data-testid="nespracovany-datum-dph"
      />
      <DatumDphRozdiel kompaktne datumDph={datumDph} dodanie={u.datumDodania || u.datumVystavenia} />
    </Pole>
  ) : null;
  // Zmena rozpisu ruší „Rozpis je správny“ — kontrola beží znova.
  const setRozpis = (i: number, z: Partial<UdajeNespracovaneho["rozpis"][number]>) =>
    set({
      rozpis: u.rozpis.map((r, j) => (j === i ? { ...r, ...z } : r)),
      celkom: null,
      rozpisPotvrdeny: false,
      // Človek rozpis upravil — návrh z Bločkov (český QR) už nie je na kontrole.
      kontrolaRozpisu: undefined,
      // Sumy prečítané AI už neplatia — kontroluje sa voči sume dokladu (`celkomDokladu`).
      kontrolaDph: undefined,
    });
  // Celý riadok naraz — zmena základu či sadzby zahodí `dph_rucne`, potvrdená DPH ho prinesie.
  const setRiadok = (i: number, n: RiadokRozpisu) =>
    set({
      rozpis: u.rozpis.map((r, j) => (j === i ? (n as UdajeNespracovaneho["rozpis"][number]) : r)),
      celkom: null,
      rozpisPotvrdeny: false,
      kontrolaRozpisu: undefined,
      kontrolaDph: undefined,
    });
  // Bloček: základ + DPH + zaokrúhlenie musí sedieť so sumou na cent.
  const kontrola = kontrolaSumy(u);
  // Neplatiteľ bez rozpisu: stačí suma dokladu (celá je náklad).
  const sumaSedi =
    bezRozpisuDph && !u.rozpis.length
      ? sucty.celkom > 0
      : blocek
        ? sucty.celkom > 0 && kontrola.sedi
        : sucty.celkom > 0 && Math.abs(sucty.zaklad + sucty.dph - sucty.celkom) < 0.015;
  const ibanOk = Boolean(u.dodavatel.iban && upravIban(u.dodavatel.iban));

  const pata = (
    <>
      {chyby.length > 0 && druh ? (
        <p className="text-xs font-medium text-destructive">
          {t("Chýba: {polia}", { polia: chyby.map((k) => t(NAZVY_POLI[k] ?? k)).join(", ") })}
        </p>
      ) : rozdielVyrovna != null && druh ? (
        <p className="dk-text-pozor text-xs font-medium">
          {t("Položky nesedia so sumou o {rozdiel} — doplní sa vyrovnávacia položka.", {
            rozdiel: rozdielVyrovna.toFixed(2),
          })}
        </p>
      ) : null}
      <button type="button" disabled={busy} onClick={onUloz} className={TLACIDLO_DRUHE}>
        {t("Uložiť zmeny")}
      </button>
      <button
        type="button"
        disabled={busy || stav === "cita"}
        onClick={onVytvor}
        className={TLACIDLO_HLAVNE}
      >
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null} {t(textVytvorenia(druh))}
      </button>
      {pravidloZDokladu ? <div className="flex justify-center">{pravidloZDokladu}</div> : null}
    </>
  );

  const nahlad = (
    <NahladKompaktny
      subor={subor}
      zvyraznenie={zvyraznenie}
      aktivnePole={zvyraznenePole}
      posunNaPole={pokynPosunu.posun}
      onPrepniZvyraznenie={onPrepniZvyraznenie}
      onZmaz={onZmaz}
      busy={busy}
    />
  );
  // Vydaná faktúra: len typ dokladu, upozornenia a výber vystavenej faktúry.
  if (nahradaUdajov)
    return (
      <RozlozenieKompaktne nahlad={nahlad}>
        <PanelKompaktny
          pata={
            <button type="button" disabled={busy} onClick={onUloz} className={TLACIDLO_DRUHE}>
              {t("Uložiť zmeny")}
            </button>
          }
        >
          {upozornenie ? <div className="m-4">{upozornenie}</div> : null}
          <Sekcia nadpis="Základné údaje">
            <Pole popis="Typ dokladu" chyba={false}>
              <select
                aria-label={t("Druh dokladu")}
                value={druh}
                onChange={(e) => setDruh(e.target.value as DruhNespracovaneho)}
                className={ram("druh")}
              >
                {DRUHY_NESPRACOVANYCH.map((x) => (
                  <option key={x.kluc} value={x.kluc}>
                    {t(x.nazov)}
                  </option>
                ))}
              </select>
            </Pole>
            {nahradaUdajov}
          </Sekcia>
        </PanelKompaktny>
      </RozlozenieKompaktne>
    );

  return (
    <RozlozenieKompaktne
      nahlad={
        <NahladKompaktny
          subor={subor}
          zvyraznenie={zvyraznenie}
          aktivnePole={zvyraznenePole}
          posunNaPole={pokynPosunu.posun}
          onPrepniZvyraznenie={onPrepniZvyraznenie}
          onZmaz={onZmaz}
          busy={busy}
        />
      }
    >
      {/* Panel s údajmi */}
      <PanelKompaktny
        onFocusCapture={(e) => klikDoPola(e.target)}
        onClickCapture={(e) => klikDoPola(e.target, true)}
        onMouseOver={hoverPola.onMouseOver}
        onMouseLeave={hoverPola.onMouseLeave}
        pata={pata}
      >
        {upozornenie ? <div className="m-4">{upozornenie}</div> : null}
        {stav === "cita" && (
          <div className="m-4 flex items-center gap-2 rounded-lg bg-muted/50 p-3 text-sm">
            <Loader2 className="h-4 w-4 animate-spin" /> {t("Čítam doklad…")}
          </div>
        )}
        {odomknutie
          ? odomknutie
          : chybaCitania && (
              <div className="dk-pozor m-4 rounded-lg border p-3 text-sm">
                {t(chybaCitania)}
              </div>
            )}
        {varovania.map((v) => (
          <div
            key={v}
            role="alert"
            className="dk-pozor m-4 rounded-lg border p-3 text-sm"
          >
            {t(v)}
          </div>
        ))}

        <Sekcia nadpis="Základné údaje">
          <Pole popis="Typ dokladu" chyba={zle("druh")}>
            <select
              aria-label={t("Druh dokladu")}
              value={druh}
              onChange={(e) => setDruh(e.target.value as DruhNespracovaneho)}
              className={ram("druh")}
            >
              <option value="">{t("— vyberte —")}</option>
              {DRUHY_NESPRACOVANYCH.map((x) => (
                <option key={x.kluc} value={x.kluc}>
                  {t(x.nazov)}
                </option>
              ))}
            </select>
          </Pole>
          {druh && druh !== "ostatny" ? (
            <>
              {/* Zaúčtovanie hneď za druhom dokladu — je dôležitejšie než platobné údaje. */}
              <PoliaZauctovania
                navrhy={navrhy}
                kvAuto={kvAutoNespracovaneho(druh, u, {
                  predvolene: navrhy?.predvoleneKv,
                  clenenie:
                    u.kody.clenenie ||
                    navrhy?.podlaKategorie?.[u.kategoria]?.clenenie ||
                    navrhy?.predvoleneClenenie,
                })}
                oznacenia={oznaceniaZUdajov(u)}
                doklad={{ typ: druh === "blocek" ? "blocek" : "faktura", platba: u.platba }}
                poPredkontacii={
                  /* Bloček: spôsob úhrady hneď pod predkontáciou (Timotea 15. 12. 2026). */
                  druh === "blocek" ? (
                    <Pole popis="Spôsob úhrady" chyba={zle("platba")}>
                      <select
                        aria-label={t("Spôsob úhrady")}
                        value={u.platba}
                        onChange={(e) => set({ platba: e.target.value })}
                        className={ram("platba")}
                      >
                        <option value="">{t("— vyberte —")}</option>
                        <option value="hotovost">{t("Hotovosť")}</option>
                        <option value="karta">{t("Karta")}</option>
                        <option value="prevod">{t("Prevod")}</option>
                      </select>
                    </Pole>
                  ) : null
                }
                hodnoty={{
                  predkontacia: u.kody.predkontacia,
                  clenenie: u.kody.clenenie,
                  kategoria: u.kategoria,
                  kv: u.kody.kv,
                  stredisko: u.kody.stredisko,
                  cinnost: u.kody.cinnost,
                  rad: u.kody.rad,
                }}
                setHodnoty={(h: any) =>
                  setU({
                    ...u,
                    kategoria: h.kategoria ?? "",
                    kody: {
                      ...u.kody,
                      predkontacia: h.predkontacia ?? "",
                      clenenie: h.clenenie ?? "",
                      kv: h.kv ?? "",
                      stredisko: h.stredisko ?? "",
                      cinnost: h.cinnost ?? "",
                      rad: h.rad ?? "",
                    },
                  })
                }
              />
              {pravidlo}
              <NauceneZDodavatela u={u} />
              <NavrhAiNespracovaneho u={u} setU={setU} stav={stavNavrhuAi} />
            </>
          ) : null}
          {druh && druh !== "ostatny" ? (
            <>
              <Pole popis={faktura ? "Číslo faktúry" : "Číslo dokladu"} chyba={zle("cislo")}>
                <input
                  aria-label={t("Číslo dokladu")}
                  value={u.cislo}
                  onChange={(e) => set({ cislo: e.target.value })}
                  className={ram("cislo")}
                />
              </Pole>
              <div className="grid grid-cols-2 gap-3">
                <Pole popis="Dátum vydania" chyba={zle("datumVystavenia")}>
                  <input
                    type="date"
                    aria-label={t("Dátum vystavenia")}
                    value={u.datumVystavenia}
                    onChange={(e) => setDatum({ datumVystavenia: e.target.value })}
                    className={ram("datumVystavenia")}
                  />
                  {poznamkyDatumov?.datumVystavenia ? <span className="mt-0.5 block text-[11px] text-muted-foreground">{poznamkyDatumov.datumVystavenia}</span> : null}
                </Pole>
                {danovy ? (
                  <Pole popis="Dátum prijatia platby (DUZP)" chyba={zle("datumPlatby")}>
                    <input
                      type="date"
                      aria-label={t("Dátum prijatia platby (DUZP)")}
                      value={u.datumDodania}
                      onChange={(e) => setDatum({ datumDodania: e.target.value })}
                      className={ram("datumPlatby")}
                    />
                  </Pole>
                ) : faktura ? (
                  <Pole popis="Dátum splatnosti" chyba={zle("splatnost")}>
                    <input
                      type="date"
                      aria-label={t("Splatnosť")}
                      value={u.splatnost}
                      onChange={(e) => set({ splatnost: e.target.value })}
                      className={ram("splatnost")}
                    />
                    {poznamkyDatumov?.splatnost ? <span className="mt-0.5 block text-[11px] text-muted-foreground">{poznamkyDatumov.splatnost}</span> : null}
                  </Pole>
                ) : druh !== "blocek" ? (
                  <Pole popis="Spôsob úhrady" chyba={zle("platba")}>
                    <select
                      aria-label={t("Spôsob úhrady")}
                      value={u.platba}
                      onChange={(e) => set({ platba: e.target.value })}
                      className={ram("platba")}
                    >
                      <option value="">{t("— vyberte —")}</option>
                      <option value="hotovost">{t("Hotovosť")}</option>
                      <option value="karta">{t("Karta")}</option>
                      <option value="prevod">{t("Prevod")}</option>
                    </select>
                  </Pole>
                ) : null}
              </div>
              {danovy ? (
                <ZalohaDanovehoDokladu
                  companyId={companyId ?? getActiveCompanyId()}
                  ico={u.dodavatel.ico}
                  nazov={u.dodavatel.nazov}
                  value={u.zalohaId ?? ""}
                  onChange={(v) => set({ zalohaId: v })}
                  vstup={ram("")}
                />
              ) : faktura ? (
                <div className={poleDatumDph ? "grid grid-cols-2 gap-3" : undefined}>
                  <Pole popis="Dátum dodania (DUZP)">
                    <input
                      type="date"
                      aria-label={t("Dátum dodania (DUZP)")}
                      value={u.datumDodania}
                      onChange={(e) => setDatum({ datumDodania: e.target.value })}
                      className={ram("")}
                    />
                    {poznamkyDatumov?.datumDodania ? <span className="mt-0.5 block text-[11px] text-muted-foreground">{poznamkyDatumov.datumDodania}</span> : null}
                  </Pole>
                  {poleDatumDph}
                </div>
              ) : null}
              {/* Daňový doklad k platbe: DUZP (deň platby) je hore pri dátume vydania. */}
              {danovy ? poleDatumDph : null}
              {faktura ? (
                // Dátum prijatia rozhoduje o období odpočtu DPH — preto hneď viditeľný.
                <Pole popis="Dátum prijatia" napoveda={<DatumPrijatiaOtaznik />}>
                  <input
                    type="date"
                    aria-label={t("Dátum prijatia")}
                    value={u.datumPrijatia ?? ""}
                    onChange={(e) => setDatum({ datumPrijatia: e.target.value })}
                    className={ram("")}
                  />
                  <DatumPrijatiaInfo
                    kompaktne
                    vystavenie={u.datumVystavenia}
                    dodanie={u.datumDodania}
                    prijatie={u.datumPrijatia}
                    dobropis={druh === "dobropis"}
                    samozdanenie={Boolean(u.prenesenie)}
                    bezOdpoctu={druh === "zalohova"}
                  />
                </Pole>
              ) : null}
              {druh === "dobropis" ? (
                <Pole popis="Opravuje faktúru č." chyba={zle("opravuje")}>
                  <input
                    value={u.opravuje}
                    onChange={(e) => set({ opravuje: e.target.value })}
                    className={ram("opravuje")}
                  />
                </Pole>
              ) : null}
              <Rozsirene>
                <Pole popis="Interné číslo">
                  <input
                    aria-label={t("Interné číslo")}
                    maxLength={40}
                    value={u.interneCislo ?? ""}
                    onChange={(e) => set({ interneCislo: e.target.value })}
                    className={ram("")}
                  />
                </Pole>
                {faktura ? (
                  <Pole popis="Popis plnenia (text faktúry)">
                    <input
                      value={u.popis ?? ""}
                      onChange={(e) => set({ popis: e.target.value })}
                      className={ram("")}
                    />
                  </Pole>
                ) : null}
              </Rozsirene>
            </>
          ) : null}
          {druh === "ostatny" ? (
            <>
              <Pole popis="Druh">
                <select
                  value={u.ostatny.druh}
                  onChange={(e) => set({ ostatny: { ...u.ostatny, druh: e.target.value } })}
                  className={ram("")}
                >
                  {DRUHY_OSTATNYCH.map((x) => (
                    <option key={x.kluc} value={x.kluc}>
                      {t(x.nazov)}
                    </option>
                  ))}
                </select>
              </Pole>
              <Pole popis="Predmet">
                <input
                  value={u.ostatny.predmet}
                  onChange={(e) => set({ ostatny: { ...u.ostatny, predmet: e.target.value } })}
                  className={ram("")}
                />
              </Pole>
              <Pole popis="Lehota">
                <input
                  type="date"
                  value={u.ostatny.lehota}
                  onChange={(e) => set({ ostatny: { ...u.ostatny, lehota: e.target.value } })}
                  className={ram("")}
                />
              </Pole>
            </>
          ) : null}
          {druh && druh !== "ostatny" ? (
            <>
              <JobPicker
                value={u.jobId}
                onChange={(v) => set({ jobId: v })}
                companyId={companyId}
                className={zle("zakazka") ? "[&_select]:border-destructive" : ""}
              />
              <VozidloPicker
                value={u.vehicleId ?? ""}
                onChange={(v) => set({ vehicleId: v })}
                companyId={companyId}
              />
              <p className="text-xs text-muted-foreground">
                {t("Prázdne = predvolené z")}{" "}
                <Link to="/uctovnictvo/predkontacie" className="underline">
                  {t("nastavení predkontácií")}
                </Link>
                .
              </p>
              {companyId && (druh === "blocek" || druh === "faktura") ? (
                <NastavitPredvolene
                  companyId={companyId}
                  kluc={druh === "blocek" ? "doklady" : "prijata"}
                  hodnoty={u.kody}
                  predvolene={{
                    predkontacia: navrhy?.predvolenaPredkontacia,
                    clenenie: navrhy?.predvoleneClenenie,
                    kv: navrhy?.predvoleneKv,
                  }}
                />
              ) : null}
            </>
          ) : null}
        </Sekcia>

        {druh && druh !== "ostatny" ? (
          <Sekcia nadpis="Čiastka a DPH" ok={sumaSedi}>
            <div className="grid grid-cols-2 gap-3">
              <Pole popis="Celková suma" chyba={zle("celkom")}>
                <DesatinnePole
                  aria-label={t("Suma spolu")}
                  hodnota={u.celkom ?? sucty.celkom}
                  naZmenu={(v) => set({ celkom: v })}
                  className={ram("celkom")}
                />
              </Pole>
              <Pole popis="Mena">
                <input
                  value={u.mena}
                  maxLength={3}
                  onChange={(e) => set({ mena: e.target.value.toUpperCase() })}
                  className={ram("")}
                />
              </Pole>
            </div>
            {bezRozpisuDph ? <PoznamkaNeplatitelaDph /> : null}
            {!bezRozpisuDph && u.rozpis.map((r, i) => (
              <div
                key={i}
                className="grid grid-cols-2 items-center gap-3"
              >
                <Pole popis={popisyRiadkuDph(r, t).zaklad}>
                  <DesatinnePole
                    hodnota={r.zaklad}
                    naZmenu={(z) => setRiadok(i, zmenaZakladu(r as RiadokRozpisu, z))}
                    className={ram("")}
                  />
                </Pole>
                <Pole popis={popisyRiadkuDph(r, t).dan}>
                  {/* DPH sa počíta zo základu — doladiť sa dá len o zaokrúhlenie (Patrik 13. 11.). */}
                  <PoleDph
                    label={popisyRiadkuDph(r, t).dan}
                    riadok={r}
                    onChange={(v) => setRozpis(i, { dph: v })}
                    onChangeRiadok={(n) => setRiadok(i, n)}
                    mena={u.mena}
                    className={ram("")}
                  />
                </Pole>
                <VolbaSadzbyDph
                  riadok={r}
                  sadzby={sadzby}
                  nulaBezDovodu
                  onChange={(z) => {
                    const n = { ...bezRucnej(r as RiadokRozpisu), ...z } as RiadokRozpisu;
                    setRiadok(i, { ...n, dph: vypocitanaDph(n) });
                  }}
                  className="col-span-2 h-10 rounded-lg border border-input bg-background px-2 text-xs"
                />
              </div>
            ))}
            {bezRozpisuDph ? null : (
            <>
            <UpozornenieRozpisuDph kontrola={kontrolaRozpisu} dovod={u.kontrolaRozpisu} poznamka={kontrolaRozpisu?.ok === false ? undefined : t("Doklad pôjde na kontrolu, kým rozpis DPH neupravíte podľa bločku.")} />
            <SadzbyPodlaDatumu
              sadzby={sadzby}
              datum={u.datumDodania || u.datumVystavenia || null}
              prazdny={!u.rozpis.length}
              dovodPrazdneho={u.kontrolaDph?.dovod ?? null}
            />
            <div className="flex items-center justify-between text-xs">
              <button
                type="button"
                onClick={() =>
                  set({
                    rozpis: [...u.rozpis, { sadzba: sadzby[0] ?? 23, zaklad: 0, dph: 0 }],
                    celkom: null,
                    kontrolaDph: undefined,
                  })
                }
                className="inline-flex items-center gap-1 text-primary hover:underline"
              >
                <Plus className="h-3.5 w-3.5" /> {t("Pridať sadzbu")}
              </button>
              {u.rozpis.length > 1 ? (
                <button
                  type="button"
                  onClick={() => set({ rozpis: u.rozpis.slice(0, -1), celkom: null })}
                  className="text-muted-foreground hover:underline"
                >
                  {t("Odobrať poslednú")}
                </button>
              ) : null}
            </div>
            </>
            )}
            {blocek ? (
              <>
                <Pole popis="Zaokrúhlenie (bez DPH)">
                  <VstupZaokruhlenia
                    value={u.zaokruhlenie}
                    onChange={(v) => set({ zaokruhlenie: v })}
                    className={ram("")}
                  />
                </Pole>
                <KontrolaSumyBlocku
                  kontrola={kontrola}
                  mena={u.mena || "EUR"}
                  onZaokruhlenie={(z) => set({ zaokruhlenie: z })}
                />
              </>
            ) : null}
            {druh === "faktura" ? <OdpocetZalohyNespracovaneho u={u} set={set} celkom={sucty.celkom} /> : null}
            {druh === "dobropis" ? (
              <p className="text-xs text-muted-foreground">
                {t("Sumy zadajte kladne — dobropis ich odpočíta sám.")}
              </p>
            ) : null}
          </Sekcia>
        ) : null}

        {/* Dodávateľ aj pri neurčenom druhu — ako v klasickom rozložení. */}
        <Sekcia nadpis={druh === "ostatny" ? "Odosielateľ" : "Dodávateľ"}>
          <Pole popis="Názov" chyba={zle("dodavatel")}>
            <input
              aria-label={t("Dodávateľ")}
              value={u.dodavatel.nazov}
              onChange={(e) => setDod({ nazov: e.target.value })}
              className={ram("dodavatel")}
            />
          </Pole>
          {druh !== "ostatny" ? (
            <div className="grid grid-cols-2 gap-3">
              <Pole popis="IČO">
                <input
                  value={u.dodavatel.ico}
                  onChange={(e) => setDod({ ico: e.target.value })}
                  className={ram("")}
                />
              </Pole>
              <Pole popis="IČ DPH">
                <input
                  value={u.dodavatel.icDph}
                  onChange={(e) => setDod({ icDph: e.target.value })}
                  className={ram("")}
                />
              </Pole>
            </div>
          ) : null}
          {faktura ? (
            // Adresa, krajina, DIČ a e-mail sú menej dôležité — pod „Zobraziť viac“.
            <Rozsirene>
              <Pole popis="Ulica a číslo">
                <input
                  value={u.dodavatel.ulica}
                  onChange={(e) => setDod({ ulica: e.target.value })}
                  className={ram("")}
                />
              </Pole>
              <div className="grid grid-cols-[2fr_1fr] gap-3">
                <Pole popis="Mesto">
                  <input
                    value={u.dodavatel.mesto}
                    onChange={(e) => setDod({ mesto: e.target.value })}
                    className={ram("")}
                  />
                </Pole>
                <Pole popis="PSČ">
                  <input
                    value={u.dodavatel.psc}
                    onChange={(e) => setDod({ psc: e.target.value })}
                    className={ram("")}
                  />
                </Pole>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <Pole popis="Krajina">
                  <input
                    aria-label={t("Krajina dodávateľa")}
                    maxLength={2}
                    placeholder="SK"
                    value={u.dodavatel.krajina ?? ""}
                    onChange={(e) => setDod({ krajina: e.target.value.toUpperCase() })}
                    className={ram("")}
                  />
                </Pole>
                <Pole popis="DIČ">
                  <input
                    value={u.dodavatel.dic}
                    onChange={(e) => setDod({ dic: e.target.value })}
                    className={ram("")}
                  />
                </Pole>
              </div>
              <Pole popis="E-mail">
                <input
                  type="email"
                  aria-label={t("E-mail dodávateľa")}
                  value={u.dodavatel.email ?? ""}
                  onChange={(e) => setDod({ email: e.target.value })}
                  className={ram("")}
                />
              </Pole>
            </Rozsirene>
          ) : null}
        </Sekcia>

        {faktura ? (
          <Sekcia nadpis="Platobné údaje">
            <Pole popis="Variabilný symbol">
              <input
                value={u.vs}
                onChange={(e) => set({ vs: e.target.value })}
                className={ram("")}
              />
            </Pole>
            <Pole popis="Číslo objednávky">
              <input
                value={u.objednavka ?? ""}
                onChange={(e) => set({ objednavka: e.target.value })}
                className={ram("")}
              />
              <UpozornenieObjednavky
                companyId={companyId ?? getActiveCompanyId()}
                ico={u.dodavatel.ico}
                cisloObjednavky={u.objednavka}
              />
            </Pole>
            <Pole popis="Číslo dodacieho listu">
              <input
                value={u.dodaciList ?? ""}
                onChange={(e) => set({ dodaciList: e.target.value })}
                className={ram("")}
              />
            </Pole>
            <Pole popis="IBAN" ok={ibanOk}>
              <input
                value={u.dodavatel.iban}
                onChange={(e) => setDod({ iban: e.target.value })}
                className={ram("")}
              />
            </Pole>
            {/* Zoznamy FS: účet nezverejnený (§ 69 ods. 14 ZDPH), rizikový dodávateľ. */}
            <FsKontrolaDodavatela
              dodavatel={{
                supplier_ico: u.dodavatel.ico,
                supplier_dic: u.dodavatel.dic,
                supplier_ic_dph: u.dodavatel.icDph,
                supplier_name: u.dodavatel.nazov,
                supplier_zip: u.dodavatel.psc,
                supplier_country: u.dodavatel.krajina,
              }}
              iban={u.dodavatel.iban}
              datum={u.datumDodania || u.datumVystavenia}
            />
            <Pole popis="Spôsob úhrady">
              <select
                value={u.platba}
                onChange={(e) => set({ platba: e.target.value })}
                className={ram("")}
              >
                <option value="">{t("Prevod (predvolené)")}</option>
                <option value="prevod">{t("Prevod")}</option>
                <option value="inkaso">{t("Inkaso")}</option>
                <option value="hotovost">{t("Hotovosť")}</option>
                <option value="karta">{t("Karta")}</option>
              </select>
            </Pole>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={Boolean(u.uhradene)}
                onChange={(e) => set({ uhradene: e.target.checked || undefined })}
              />
              {t("Faktúra je už uhradená")}
            </label>
            <Rozsirene>
              <Pole popis="Konštantný symbol">
                <input
                  maxLength={4}
                  value={u.ks ?? ""}
                  onChange={(e) => set({ ks: e.target.value })}
                  className={ram("")}
                />
              </Pole>
              <Pole popis="Špecifický symbol">
                <input
                  maxLength={10}
                  value={u.ss ?? ""}
                  onChange={(e) => set({ ss: e.target.value })}
                  className={ram("")}
                />
              </Pole>
            </Rozsirene>
          </Sekcia>
        ) : null}

        {druh ? (
          <Sekcia nadpis="Poznámka">
            {druh !== "ostatny" ? (
              <div>
                <textarea
                  rows={2}
                  maxLength={200}
                  placeholder={t("Účtovná poznámka (ide do účtovníctva)")}
                  value={u.kody.intPoznamka}
                  onChange={(e) => set({ kody: { ...u.kody, intPoznamka: e.target.value } })}
                  className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                />
                <div className="text-right text-[11px] text-muted-foreground">
                  {u.kody.intPoznamka.length}/200
                </div>
                {/* Poznámka dokladu (aj zhrnutie od AI) ide do účtovníctva — musí byť vidieť. */}
                <textarea
                  rows={2}
                  maxLength={1000}
                  placeholder={t("Poznámka k dokladu (ide do účtovníctva)")}
                  value={u.poznamka}
                  onChange={(e) => set({ poznamka: e.target.value })}
                  className="mt-2 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                />
              </div>
            ) : null}
            <div>
              <textarea
                rows={2}
                maxLength={1000}
                placeholder={
                  druh === "ostatny" ? t("Poznámka") : t("Komentár (do účtovníctva sa neprenáša)")
                }
                value={druh === "ostatny" ? u.poznamka : (u.komentar ?? "")}
                onChange={(e) =>
                  set(
                    druh === "ostatny"
                      ? { poznamka: e.target.value }
                      : { komentar: e.target.value },
                  )
                }
                className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
              />
              <div className="text-right text-[11px] text-muted-foreground">
                {(druh === "ostatny" ? u.poznamka : (u.komentar ?? "")).length}/1000
              </div>
              <PreddefinovanaPoznamka
                companyId={getActiveCompanyId()}
                agenda="nespracovane"
                onVyber={(text) => set({ poznamka: u.poznamka ? `${u.poznamka}\n${text}` : text })}
              />
            </div>
          </Sekcia>
        ) : null}

        {druh && druh !== "ostatny" ? (
          <Sekcia nadpis="Položky">
            <PolozkyNespracovaneho u={u} setU={setU} sadzby={sadzby} navrhy={navrhy} />
          </Sekcia>
        ) : null}
      </PanelKompaktny>
    </RozlozenieKompaktne>
  );
}
