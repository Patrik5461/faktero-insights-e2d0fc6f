import { preloz } from "@/lib/i18n/jazyk";
import { DesatinnePole } from "@/components/faktero/DesatinnePole";
import { useT } from "@/lib/i18n/useT";
import { DatumPrijatiaInfo, DatumPrijatiaOtaznik } from "@/components/faktero/DatumPrijatiaInfo";
import { DatumDphOtaznik, DatumDphRozdiel } from "@/components/faktero/DatumDphInfo";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ZdrojovyMailTlacidlo } from "@/components/faktero/ZdrojovyMail";
import { UdalostText, useMenaClenov } from "@/components/faktero/KtoKedyDokladu";
import { nahranieDokladu } from "@/lib/faktero/kto-kedy";
import { NespracovanyKompaktny } from "@/components/faktero/NespracovanyKompaktny";
import { OdomknutiePdf } from "@/components/faktero/HeslaKPdf";
import { jeChybaZaheslovane } from "@/lib/faktero/pdf-heslo";
import { UpozornenieRozpisuDph, potvrdNesuladRozpisu } from "@/components/faktero/UpozornenieRozpisuDph";
import { SadzbyPodlaDatumu } from "@/components/faktero/SadzbyPodlaDatumu";
import { EditorRozpisuDph } from "@/components/faktero/EditorRozpisuDph";
import { PoznamkaNeplatitelaDph } from "@/components/faktero/PoznamkaNeplatitelaDph";
import { bezKontrolyRozpisuDph } from "@/lib/faktero/neplatitel-dph";
import { kontrolaNespracovaneho, maRucnuDph, sadzbyNaVyber } from "@/components/faktero/dph-formular";
import { potvrdOdchylkyPredUlozenim } from "@/components/faktero/RucnaDph";
import { PolozkyNespracovaneho } from "@/components/faktero/PolozkyNespracovaneho";
import { NauceneZDodavatela } from "@/components/faktero/NauceneZDodavatela";
import { NavrhAiNespracovaneho, useNavrhZauctovania } from "@/components/faktero/NavrhAi";
import { doplnNavrhDoUdajov, oznaceniaZUdajov, potvrdNavrhAi } from "@/lib/faktero/ai-predkontacia";
import { useKontextHlasu } from "@/lib/faktero/hlas-kontext";
import { PreddefinovanaPoznamka } from "@/components/faktero/PreddefinovanaPoznamka";
import { UpozornenieObjednavky } from "@/components/faktero/PovinnaObjednavka";
import { PravidloNespracovaneho } from "@/components/faktero/PravidloNespracovaneho";
import { PravidloZDokladu } from "@/components/faktero/PravidloZDokladu";
import type { ZakladPravidlaZDokladu } from "@/lib/faktero/pravidla-uctovania";
import { JobPicker } from "@/components/faktero/JobPicker";
import { VozidloPicker } from "@/components/faktero/VozidloPicker";
import { useVzhladNespracovanych } from "@/hooks/useVzhladNespracovanych";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Loader2, Plus, Trash2, RefreshCw, ChevronDown, ChevronUp, ChevronLeft, ChevronRight } from "lucide-react";
import { PageBody, PageHeader } from "@/components/faktero/AppShell";
import { SchvalovaniePanel } from "@/components/faktero/SchvalovaniePanel";
import { NahladSVyberom, poleZPrvku, zablikajPole } from "@/components/faktero/NahladSVyberom";
import {
  KartaNahladu,
  NapovedaPredkontacii,
  RozlozenieDetailu,
  SekciaZauctovania,
} from "@/components/faktero/DetailDokladu";
import { poliaPreDruh, zapisDoUdajov, type KlucPola } from "@/lib/faktero/vyber-z-dokladu";
import { kvAutoNespracovaneho } from "@/lib/faktero/kv-auto";
import { PoliaZauctovania, type Navrhy } from "@/components/faktero/ZauctovaniePanel";
import {
  detailNespracovanehoFn,
  docitajNespracovanyFn,
  ulozNespracovaneFn,
  vytvorZNespracovanehoFn,
  zmazNespracovaneFn,
} from "@/lib/faktero/nespracovane.functions";
import { navrhyKodovFn } from "@/lib/faktero/zauctovanie.functions";
import {
  DRUHY_NESPRACOVANYCH,
  NAZVY_POLI,
  chybajuce,
  datumDphUdajov,
  jeDruhPrijatej,
  maDatumDph,
  zmenaDatumovUdajov,
  rozdielPoloziek,
  kontrolaSumy,
  upravCelkomDokladu,
  sucty,
  type DruhNespracovaneho,
  type UdajeNespracovaneho,
  textVytvorenia,
} from "@/lib/faktero/nespracovane";
import { cisloPrijatejNaUlozenie } from "@/lib/faktero/variabilny-symbol";
import { DRUHY_OSTATNYCH } from "@/lib/faktero/ostatne-doklady";
import { OdpocetZalohyNespracovaneho } from "@/components/faktero/OdpocetZalohyNespracovaneho";
import { ZalohaDanovehoDokladu } from "@/components/faktero/ZalohaDanovehoDokladu";
import { potvrd } from "@/lib/potvrdenie";
import { KontrolaSumyBlocku, VstupZaokruhlenia, potvrdRozdielSumy } from "@/components/faktero/KontrolaSumyBlocku";
import { PREDPONA_DUPLICITY } from "@/lib/faktero/prijate-duplicity";
import { rozlozChybuBlocku, rozlozChybuPrijatej } from "@/lib/faktero/duplicita-zauctovania";
import { UpozornenieUlozenejPrijatej, type UlozenaPrijata } from "@/components/faktero/DuplicitaDokladu";
import { nesediZChyby } from "@/lib/faktero/cudzia-faktura";
import { CudziaFakturaUpozornenie, textCudzejFaktury } from "@/components/faktero/CudziaFaktura";
import { zapamatajOtvoreny } from "@/lib/faktero/posledny-otvoreny";
import { obnovPoctyMenu } from "@/lib/faktero/pocty-menu";
import { getActiveCompanyId } from "@/lib/faktero/active-company";
import { smerPodlaIban } from "@/lib/faktero/nespracovane-iban";
import { FsKontrolaDodavatela } from "@/components/faktero/FsKontrolaDodavatela";
import {
  PrijataPodlaIbanPoznamka,
  VlastnaFakturaUpozornenie,
} from "@/components/faktero/VlastnaFakturaUpozornenie";
import {
  udajZPrvku,
  useHoverPola,
  usePokynPosunu,
  useZobrazitZvyraznenie,
} from "@/components/faktero/ZvyraznenieVytazenych";
import { NavrhVydanejUpozornenie, VydanaFakturaPanel } from "@/components/faktero/VydanaFakturaPanel";
import { NavrhUhradyUpozornenie, UhradaDokladPanel, type VysledokUhradyUi } from "@/components/faktero/UhradaDokladPanel";
import { udajePreUhradu } from "@/lib/faktero/nespracovane-uhrada";
import { POLIA_ZVYRAZNENIA } from "@/lib/faktero/zvyraznenie-vytazenych";

export const Route = createFileRoute("/_authenticated/nespracovane/$id")({
  head: ({ match }) => ({ meta: [{ title: preloz(match.context.jazyk, "Nespracovaný doklad — Faktero") }] }),
  component: Detail,
});

const vstup = "mt-1 w-full rounded-md border bg-background px-3 py-2 text-sm";

/**
 * Nespracovaný doklad (ako v Doklado): vľavo doklad, vpravo vyťažené údaje.
 * Človek určí druh, opraví čo treba, zaúčtuje a „Vytvorí" — doklad sa
 * presunie do svojej sekcie. „Uložiť zmeny" ho nechá rozpracovaný.
 */
function Detail() {
  const { t } = useT();
  const { id } = Route.useParams();
  const navigate = useNavigate();
  const nacitaj = useServerFn(detailNespracovanehoFn);
  const uloz = useServerFn(ulozNespracovaneFn);
  const vytvor = useServerFn(vytvorZNespracovanehoFn);
  const zmaz = useServerFn(zmazNespracovaneFn);
  const docitaj = useServerFn(docitajNespracovanyFn);
  const nacitajNavrhy = useServerFn(navrhyKodovFn);

  const [d, setD] = useState<Awaited<ReturnType<typeof nacitaj>> | null>(null);
  const [druh, setDruh] = useState<DruhNespracovaneho | "">("");
  const [u, setUPriamo] = useState<UdajeNespracovaneho | null>(null);
  // Každá zmena údajov si drží sumu z dokladu (`celkomDokladu`) — podľa nej sa hlási nesúlad sadzieb.
  const setU = useCallback(
    (x: UdajeNespracovaneho | null | ((p: UdajeNespracovaneho | null) => UdajeNespracovaneho | null)) =>
      setUPriamo((p) => {
        const n = typeof x === "function" ? x(p) : x;
        return n ? upravCelkomDokladu(p, n) : n;
      }),
    [],
  ) as React.Dispatch<React.SetStateAction<UdajeNespracovaneho | null>>;
  const [navrhy, setNavrhy] = useState<Navrhy | null>(null);
  const [busy, setBusy] = useState(false);
  const [nenajdene, setNenajdene] = useState<string | null>(null);
  // Tá istá prijatá faktúra už v evidencii je — zo servera pri otvorení, alebo z chyby pri „Vytvoriť“.
  const [duplicita, setDuplicita] = useState<UlozenaPrijata | null>(null);
  // Oprava poľa kliknutím do náhľadu — pole, pre ktoré sa práve vyberá.
  const [vyberPole, setVyberPole] = useState<KlucPola | null>(null);
  const udajeRef = useRef<HTMLDivElement>(null);
  const { vzhlad, zmen: zmenVzhlad } = useVzhladNespracovanych();
  // Zvýraznenie vyťažených údajov v náhľade (prepínač si pamätá prehliadač).
  const [zobrazitZvyraznenie, prepniZvyraznenie] = useZobrazitZvyraznenie();
  // Pole pod myšou — jeho miesto sa v náhľade zvýrazní aj bez kliknutia.
  const hoverPola = useHoverPola(poleZPrvku);
  // Posun náhľadu len po kliknutí do poľa — aj do riadku rozpisu DPH či položky (`data-vytazene`).
  const pokynPosunu = usePokynPosunu();

  async function obnov() {
    try {
      const r = await nacitaj({ data: { id } });
      setD(r);
      setDuplicita(r.duplicita ?? null);
      // Bez druhu, ale zjavne vlastná vystavená faktúra — predvolí sa „Vydaná faktúra“.
      setDruh((r.druh as DruhNespracovaneho) ?? (r.uhrada?.navrh ? "uhrada" : r.vydana?.navrh ? "vydana" : ""));
      setU(r.udaje);
    } catch (e: any) {
      setNenajdene(e?.message ?? t("Doklad sa nenašiel."));
    }
  }
  useEffect(() => {
    setD(null);
    setU(null);
    // Naposledy otvorený — zoznam ho po návrate zvýrazní (aj po „Vytvoriť“ a prechode na ďalší).
    zapamatajOtvoreny("nespracovane", getActiveCompanyId(), id);
    void obnov();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  // Kým AI číta, doptávame sa.
  useEffect(() => {
    if (d?.stav !== "cita") return;
    const casovac = setInterval(() => void obnov(), 3000);
    return () => clearInterval(casovac);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d?.stav]);

  const blocek = druh === "blocek";
  const faktura = jeDruhPrijatej(druh);
  // Daňový doklad k prijatej platbe — neplatí sa, DUZP = deň prijatia platby.
  const danovy = druh === "danovy";
  useEffect(() => {
    if (!d || !druh || druh === "ostatny" || druh === "vydana" || druh === "uhrada") return;
    nacitajNavrhy({ data: { company_id: d.companyId, pre: blocek ? "doklad" : "prijata" } })
      .then((r) => setNavrhy(r as Navrhy))
      .catch(() => setNavrhy(null));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d?.companyId, druh]);

  /*
    Návrh zaúčtovania (pravidlo > návyk > AI) — lenivo pri otvorení, server
    si ho pamätá. Doplní sa len do prázdnych polí; AI hodnoty sú označené
    a do dokladu idú, až keď ich človek potvrdí.
  */
  const druhNavrhu = druh === "faktura" || druh === "zalohova" || druh === "dobropis" || druh === "blocek" ? druh : null;
  const navrhAi = useNavrhZauctovania("nespracovany", d?.id, Boolean(d && d.stav !== "cita" && druhNavrhu), druhNavrhu);
  /*
    Hlasové ovládanie: otvorený doklad. „Potvrď“ hlasom = „Potvrdiť návrh“
    + uloženie formulára (ulozNespracovaneFn) — len keď formulár návrh má.
  */
  useKontextHlasu({
    stranka: "nespracovany-detail",
    otvoreny: { typ: "nespracovany", id },
    akcie: {
      obnov: () => void obnov(),
      potvrdNavrh: async (dokladId) => {
        if (dokladId !== id || !u || navrhAi?.stav !== "navrh") return false;
        const n = potvrdNavrhAi(u);
        setU(n);
        await uloz({ data: { id, druh: druh || null, udaje: n as any } });
        return true;
      },
    },
  });
  /*
    Doklad o úhrade nie je daňový doklad — po zmene druhu sa rozpis DPH
    a položky vyprázdnia a doplnia sa údaje úhrady (číslo faktúry, suma, deň).
  */
  useEffect(() => {
    if (druh !== "uhrada") return;
    setU((p) =>
      p && (!p.uhrada || p.rozpis.length || p.polozky.length || p.kontrolaDph)
        ? udajePreUhradu({ ...p, uhrada: p.uhrada ?? d?.uhrada?.uhrada }, null)
        : p,
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [druh, d?.uhrada]);
  useEffect(() => {
    if (navrhAi?.stav !== "navrh") return;
    setU((p) => (p ? doplnNavrhDoUdajov(p, navrhAi.polia, navrhAi.dovod) : p));
  }, [navrhAi]);

  const chyby = useMemo(
    () => (u ? chybajuce(druh || null, u, d?.povinne ?? [], d?.nastavenia) : []),
    [u, druh, d?.povinne, d?.nastavenia],
  );
  // Malý rozdiel položiek v tolerancii firmy — doklad sa vytvorí s vyrovnávacou položkou.
  const rozdielVyrovna = (() => {
    const r = u && !chyby.includes("polozky") ? rozdielPoloziek(u) : null;
    // Hotovostné zaokrúhlenie na 5 centov rieši export samo, vyrovnávacia položka nevznikne.
    return r && !(u?.platba === "hotovost" && Math.abs(r.rozdiel) <= 0.02) ? r : null;
  })();
  const zle = (k: string) => chyby.includes(k);
  const ram = (k: string) => (zle(k) ? "dk-ramik-chyba ring-1 ring-destructive/30" : "border-input");
  const s = u ? sucty(u) : { zaklad: 0, dph: 0, celkom: 0 };
  // Sadzby podľa krajiny firmy (CZ 21/12/0), nie napevno slovenské.
  const krajinaFirmy = d?.krajinaFirmy ?? null;
  const sadzby = useMemo(
    // Zákonné sadzby v deň dodania (bez neho vystavenia) — Patrik 13. 11.
    () => sadzbyNaVyber(krajinaFirmy, u?.datumDodania || u?.datumVystavenia || null, u?.dodavatel?.krajina),
    [krajinaFirmy, u?.datumDodania, u?.datumVystavenia, u?.dodavatel?.krajina],
  );

  if (nenajdene)
    return (
      <>
        <PageHeader title={t("Nespracovaný doklad")} />
        <PageBody>
          <p className="text-sm text-muted-foreground">{nenajdene}</p>
          <Link to="/nespracovane" className="mt-3 inline-block text-sm text-primary hover:underline">
            {t("Späť na nespracované doklady")}
          </Link>
        </PageBody>
      </>
    );
  if (!d || !u)
    return (
      <>
        <PageHeader title={t("Nespracovaný doklad")} />
        <PageBody>
          <p className="text-sm text-muted-foreground">{t("Načítavam…")}</p>
        </PageBody>
      </>
    );

  const set = (z: Partial<UdajeNespracovaneho>) => setU({ ...u, ...z });
  const setDod = (z: Partial<UdajeNespracovaneho["dodavatel"]>) => setU({ ...u, dodavatel: { ...u.dodavatel, ...z } });
  // Rozpis DPH: daň = základ × sadzba, platná sadzba, súčty voči sumám z dokladu.
  // + súčet podľa sadzieb voči sume dokladu (0,01 € na sadzbu).
  /*
    Pravidlo DPH (Patrik 13. 11.) — zákonná sadzba v deň dodania, DPH zo
    základu, súčty a súlad so sumou dokladu. Kedysi potvrdený nesúlad
    („Rozpis je správny“) kontrolu neobíde — zlá DPH sa neuloží.
  */
  /*
    Neplatiteľ DPH (17. 11.): DPH si neodpočíta — rozpis sa nepýta, sadzby ani
    „bez rozpisu neprejde“ ho nezastavia. Prenesenie (§ 7 / § 7a) sa kontroluje ďalej.
  */
  const neplatitel = Boolean(d.neplatitelFirmy);
  const bezRozpisu = bezKontrolyRozpisuDph(neplatitel, u.prenesenie);
  const kontrolaRozpisu = kontrolaNespracovaneho(u, krajinaFirmy, druh, neplatitel);

  /*
    Smer faktúry podľa IBAN-u — nastavenie „Automaticky určiť typ faktúry
    podľa firemných IBAN-ov". Vlastná vystavená faktúra (IBAN príjemcu platby
    je firemný): Nespracované vystavené faktúry nezakladajú, takže upozornia
    a medzi prijaté ju pustia len po potvrdení. Cudzí IBAN potvrdí prijatú.
  */
  const smer = smerPodlaIban({
    zapnute: Boolean(d.nastavenia.typPodlaIban),
    druh,
    ibanDokladu: u.dodavatel.iban,
    ibanOdberatela: d.ibanOdberatela,
    ucty: d.vlastneUcty ?? [],
  });
  const vlastnyUcet = smer?.smer === "vystavena" ? smer.ucet : null;
  /*
    Odberateľ na doklade je iná firma — upozornenie s voľbami Zmazať, Uložiť
    aj tak (faktúra vznikne s červeným výkričníkom a nezaúčtuje sa) a Presunúť
    k firme, ku ktorej patrí. Len pri prijatých druhoch.
  */
  const jePrijata = jeDruhPrijatej(druh) || druh === "";
  const upozornenieCudzej =
    d.odberatelNesedi && jePrijata ? (
      <CudziaFakturaUpozornenie
        nesedi={d.odberatelNesedi}
        druh="nespracovany"
        id={d.id}
        busy={busy}
        onZmaz={() => void zmazDoklad()}
        onUlozit={() => void vytvorDoklad(false, true)}
        onPresunute={() =>
          navigate({ to: d.dalsiId ? "/nespracovane/$id" : "/nespracovane", params: { id: d.dalsiId ?? "" } } as any)
        }
      />
    ) : null;
  /*
    Vyzerá ako vlastná vystavená faktúra (dodávateľ je firma, jej IBAN, alebo
    názov súboru a suma sedia na vystavenú faktúru) — ponúkne druh „Vydaná
    faktúra“ (priradenie k vystavenej faktúre).
  */
  const navrhVydanej = d.vydana?.navrh && druh !== "vydana" ? d.vydana : null;
  const upozornenieIban = navrhVydanej ? (
    <NavrhVydanejUpozornenie navrh={navrhVydanej} onPrepni={() => setDruh("vydana")} />
  ) : vlastnyUcet ? (
    <VlastnaFakturaUpozornenie
      ucet={vlastnyUcet}
      onInyDoklad={() => setDruh("ostatny")}
      onVydana={() => setDruh("vydana")}
      onZmaz={() => void zmazDoklad()}
    />
  ) : smer?.smer === "prijata" ? (
    <PrijataPodlaIbanPoznamka smer={smer} />
  ) : null;
  const upozornenieDuplicity =
    duplicita && jePrijata ? (
      <UpozornenieUlozenejPrijatej duplicita={duplicita} busy={busy} onZmaz={() => void zmazDoklad()} />
    ) : null;
  // Bloček „ÚHRADA FAKTÚRY“ zaradený inak — ponúkne druh „Doklad o úhrade“.
  const upozornenieUhrady =
    d.uhrada?.navrh && druh !== "uhrada" ? (
      <NavrhUhradyUpozornenie cislo={d.uhrada.uhrada.cisloFaktury} onPrepni={() => setDruh("uhrada")} />
    ) : null;
  const upozornenieVlastnej =
    upozornenieUhrady || upozornenieDuplicity || upozornenieCudzej || upozornenieIban ? (
      <div className="space-y-2">
        {upozornenieUhrady}
        {upozornenieDuplicity}
        {upozornenieCudzej}
        {upozornenieIban}
      </div>
    ) : null;
  const zvyraznenie = {
    udaje: u,
    polia: druh ? poliaPreDruh(druh) : POLIA_ZVYRAZNENIA,
    zobrazit: zobrazitZvyraznenie,
    polohy: d.polohyAi,
    doplnok: d.doplnokAi ?? undefined,
  };

  async function ulozZmeny() {
    setBusy(true);
    try {
      await uloz({ data: { id, druh: druh || null, udaje: u as any } });
      toast.success(t("Zmeny sú uložené — doklad ostáva v nespracovaných"));
    } catch (e: any) {
      toast.error(e?.message ?? t("Nepodarilo sa"));
    } finally {
      setBusy(false);
    }
  }

  /*
    `rucnaDph` — pri opakovaní (duplicita, cudzia firma) už prebehlo okno
    „DPH upravená ručne“: údaje s potvrdeným rozpisom a či ho človek potvrdil.
  */
  async function vytvorDoklad(
    ajDuplicitu = false,
    ajCudziu = false,
    rucnaDph?: { udaje: UdajeNespracovaneho; potvrdene: boolean },
  ) {
    if (!u) return;
    let udaje: UdajeNespracovaneho = rucnaDph?.udaje ?? u;
    let potvrditOdchylkuDph = rucnaDph?.potvrdene === true;
    if (chyby.length) {
      toast.error(
        t("Doplňte: {polia}", { polia: chyby.map((k) => t(NAZVY_POLI[k] ?? k)).join(", ") }),
      );
      return;
    }
    /*
      Bloček: základ + DPH + zaokrúhlenie musí sedieť so sumou. Prepísanú
      sumu, ktorá nesedí, pustí len vedomé potvrdenie (pri opakovaní kvôli
      duplicite či cudzej firme už prebehlo).
    */
    if (u && druh === "blocek" && !ajDuplicitu && !ajCudziu && !(await potvrdRozdielSumy(kontrolaSumy(u), u.mena || "EUR", t)))
      return;
    /*
      Rozpis DPH, ktorý nesedí (sadzba mimo zákonných, DPH nezodpovedá
      základu, súčet nesedí s dokladom), sa neuloží — Patrik 13. 11.
    */
    /*
      DPH riadku mimo zaokrúhlenia (GoDaddy 21,99 + DPH 5,10, Patrik 8. 12.):
      riadky, ktoré človek v poli ešte nepotvrdil, sa opýtajú naraz. „Späť“ =
      nevytvárať. Server dostane `potvrditOdchylkuDph` len po potvrdení.
    */
    if (druh && druh !== "ostatny" && !bezRozpisu && !rucnaDph && udaje.rozpis.length) {
      const poloziek = udaje.polozky?.length || undefined;
      const potvrdene = await potvrdOdchylkyPredUlozenim(udaje.rozpis, t, udaje.mena, poloziek);
      if (!potvrdene) return;
      if (maRucnuDph(potvrdene, poloziek)) {
        potvrditOdchylkuDph = true;
        if (potvrdene.some((r, i) => r.dph_rucne !== udaje.rozpis[i]?.dph_rucne)) {
          udaje = { ...udaje, rozpis: potvrdene as UdajeNespracovaneho["rozpis"] };
          setU(udaje);
        }
      }
    }
    const kontrolaNaVytvorenie =
      udaje === u ? kontrolaRozpisu : kontrolaNespracovaneho(udaje, krajinaFirmy, druh, neplatitel);
    if (druh && druh !== "ostatny" && !kontrolaNaVytvorenie.ok) {
      await potvrdNesuladRozpisu(kontrolaNaVytvorenie, t);
      return;
    }
    const opakovanie = { udaje, potvrdene: potvrditOdchylkuDph };
    // Faktúra bez čísla aj VS sa uloží bez čísla — po potvrdení (Patrik 18. 11.).
    if (
      u &&
      jeDruhPrijatej(druh) &&
      !ajDuplicitu &&
      !ajCudziu &&
      !cisloPrijatejNaUlozenie(u.cislo, u.vs) &&
      !(await potvrd(t("Faktúra nemá číslo. Uložiť ju bez čísla?"), {
        potvrdit: t("Uložiť bez čísla"),
        zrusit: t("Späť"),
      }))
    )
      return;
    /*
      Vyzerá ako vlastný vydaný doklad (dodávateľ je firma, jej IBAN, súbor
      sedí na vystavenú faktúru), ale zakladá sa medzi prijaté — BÝVAJLEPŠIE
      DDP20260003 (FAK-673) takto odišiel do Pohody bez odberateľa. Len
      vedome; pri opakovaní kvôli duplicite či cudzej firme už prebehlo.
    */
    if (navrhVydanej && jeDruhPrijatej(druh) && !ajDuplicitu && !ajCudziu) {
      const ano = await potvrd(
        [
          t("Toto vyzerá na váš vlastný vydaný doklad, nie na prijatý:"),
          ...navrhVydanej.dovody.map((x) => "• " + t(x.text, x.params)),
          t("Vydané doklady patria do Vydaných faktúr — zvoľte druh „Vydaná faktúra“. Medzi prijatými by bol nákladom a v Pohode bez odberateľa."),
        ].join("\n"),
        { potvrdit: t("Aj tak založiť ako prijatý"), zrusit: t("Späť"), nebezpecne: true },
      );
      if (!ano) return;
    } else if (vlastnyUcet && !ajDuplicitu) {
      // Pri opakovaní kvôli duplicite už človek vlastnú faktúru potvrdil.
      const ano = await potvrd(
        t(
          "IBAN {iban} na doklade je váš — je to vaša vystavená faktúra, nie prijatá. Naozaj ju založiť medzi prijaté faktúry?",
          { iban: vlastnyUcet.iban },
        ),
        { potvrdit: t("Založiť ako prijatú"), zrusit: t("Nezaložiť"), nebezpecne: true },
      );
      if (!ano) return;
    }
    setBusy(true);
    try {
      const r = await vytvor({
        data: {
          id,
          druh: druh as DruhNespracovaneho,
          udaje: udaje as any,
          ajDuplicitu,
          ajCudziu,
          ...(potvrditOdchylkuDph ? { potvrditOdchylkuDph: true } : {}),
        },
      });
      /*
        Poistka: duplicita sa už nevytvorí (vytvorDoklad), ale keby ju server
        predsa vrátil, nesmie to vyzerať ako úspech ani ako zaúčtovanie.
      */
      if (r.agenda === "prijata" && r.duplicita)
        toast.error(t("Faktúra je vytvorená, ale nezaúčtovaná – duplicita. Rovnaká faktúra už v evidencii je, jednu z nich zmažte."), {
          action: { label: t("Otvoriť"), onClick: () => navigate({ to: "/prijate-faktury/$id", params: { id: r.id } }) },
        });
      const kam =
        r.agenda === "prijata" && r.duplicita
          ? null
          : r.agenda === "prijata" && r.cudzia
          ? t("Faktúra je uložená medzi prijatými faktúrami s červeným výkričníkom — nepatrí tejto firme a nedá sa zaúčtovať, kým to nepotvrdíte")
          : r.agenda === "prijata" && r.zauctovana === false
          ? t("Faktúra je vytvorená medzi prijatými faktúrami — čaká na zaúčtovanie (chýba predkontácia alebo členenie DPH)")
          : r.agenda === "prijata"
          ? t("Doklad zaúčtovaný — je medzi prijatými faktúrami")
          : r.agenda === "doklad"
            ? t("Doklad zaúčtovaný — je medzi dokladmi")
            : t("Doklad je vytvorený a presunutý medzi iné doklady");
      if (kam) toast.success(kam, {
        action: {
          label: t("Otvoriť"),
          onClick: () =>
            r.agenda === "prijata"
              ? navigate({ to: "/prijate-faktury/$id", params: { id: r.id } })
              : r.agenda === "doklad"
                ? navigate({ to: "/doklady/novy", search: { id: r.id } as any })
                : navigate({ to: "/ostatne-doklady/novy", search: { id: r.id } as any }),
        },
      });
      // Ako v Doklado: rovno ďalší nespracovaný doklad.
      if (d!.dalsiId) navigate({ to: "/nespracovane/$id", params: { id: d!.dalsiId } });
      else navigate({ to: "/nespracovane" });
    } catch (e: any) {
      const sprava = String(e?.message ?? "");
      // Tá istá faktúra už v evidencii je — nevytvorí sa; upozornenie s odkazom a „Zmazať z Nespracovaných“.
      const ulozena = rozlozChybuPrijatej(sprava);
      if (ulozena) {
        setDuplicita({ id: ulozena.id, popis: ulozena.popis, blok: true });
        toast.error(t("Táto faktúra už je v evidencii: {popis}", { popis: ulozena.popis }), {
          action: ulozena.id
            ? { label: t("Otvoriť"), onClick: () => navigate({ to: "/prijate-faktury/$id", params: { id: ulozena.id! } }) }
            : undefined,
        });
        return;
      }
      // Rovnaké číslo od toho istého dodávateľa, ale iná suma či rok — rozhodne človek.
      if (sprava.startsWith(PREDPONA_DUPLICITY)) {
        setBusy(false);
        if (
          await potvrd(sprava.slice(PREDPONA_DUPLICITY.length), {
            potvrdit: t("Nie je duplicita – uložiť"),
            zrusit: t("Späť"),
          })
        )
          await vytvorDoklad(true, ajCudziu, opakovanie);
        return;
      }
      // Odberateľ na doklade je iná firma — bez výslovného „Uložiť aj tak“ sa faktúra nezaloží.
      const cudzia = nesediZChyby(sprava);
      if (cudzia) {
        setBusy(false);
        if (
          await potvrd(
            textCudzejFaktury(cudzia, t) +
              "\n" +
              t(
                "Uložiť ju aj tak? Ostane označená červeným výkričníkom a nedá sa zaúčtovať, kým nepotvrdíte, že patrí tejto firme. Zmazať alebo presunúť ju môžete v upozornení nad údajmi.",
              ),
            { potvrdit: t("Uložiť aj tak"), zrusit: t("Späť"), nebezpecne: true },
          )
        )
          await vytvorDoklad(ajDuplicitu, true, opakovanie);
        return;
      }
      // Ten istý bloček už v Bločkoch je — druhýkrát sa neuloží (odkaz na uložený).
      const uz = rozlozChybuBlocku(sprava);
      /*
        Nespracovaný doklad nemá QR — zhoda je len dodávateľ, deň a suma. Môže
        to byť iný nákup, napr. dva parkovacie lístky. Po potvrdení sa uloží
        (audit 8. 11.).
      */
      if (uz && !ajDuplicitu) {
        setBusy(false);
        if (
          await potvrd(
            t("Rovnaký bloček už je uložený: {popis}", { popis: uz.popis }) +
              "\n" +
              t("Ide o iný nákup (napr. dva parkovacie lístky)? Uložte ho aj tak, inak by bol výdavok v účtovníctve dvakrát."),
            { potvrdit: t("Je to iný nákup – uložiť"), zrusit: t("Späť"), nebezpecne: true },
          )
        )
          await vytvorDoklad(true, ajCudziu, opakovanie);
        return;
      }
      if (uz) {
        toast.error(t("Tento bloček už je uložený: {popis}", { popis: uz.popis }), {
          action: uz.id
            ? { label: t("Otvoriť"), onClick: () => navigate({ to: "/doklady/novy", search: { id: uz.id } as any }) }
            : undefined,
        });
        return;
      }
      toast.error(sprava || t("Doklad sa nepodarilo vytvoriť"));
    } finally {
      setBusy(false);
    }
  }

  async function zmazDoklad() {
    if (!(await potvrd(t("Presunúť doklad do koša?")))) return;
    try {
      await zmaz({ data: { id } });
      toast.success(t("Doklad je v koši"));
      navigate({ to: d!.dalsiId ? "/nespracovane/$id" : "/nespracovane", params: { id: d!.dalsiId ?? "" } } as any);
    } catch (e: any) {
      toast.error(e?.message ?? t("Nepodarilo sa"));
    }
  }

  // Doklad je priradený k vystavenej faktúre (alebo z neho vznikla) — z Nespracovaných zmizol.
  function poVydanej(v: { invoiceId: string; cislo: string }, vytvorena: boolean) {
    toast.success(
      vytvorena
        ? t("Vystavená faktúra {cislo} je vytvorená, doklad je v jej prílohách", { cislo: v.cislo })
        : t("Doklad je priložený k vystavenej faktúre {cislo}", { cislo: v.cislo }),
      { action: { label: t("Otvoriť"), onClick: () => navigate({ to: "/faktury/$id", params: { id: v.invoiceId } }) } },
    );
    obnovPoctyMenu();
    navigate({ to: d!.dalsiId ? "/nespracovane/$id" : "/nespracovane", params: { id: d!.dalsiId ?? "" } } as any);
  }
  // Doklad o úhrade je priložený k prijatej faktúre (alebo z neho vznikla) — z Nespracovaných zmizol.
  function poUhrade(v: VysledokUhradyUi, vytvorena: boolean) {
    toast.success(
      vytvorena
        ? v.uhradene
          ? t("Prijatá faktúra {cislo} je vytvorená a označená ako uhradená", { cislo: v.cislo })
          : t("Prijatá faktúra {cislo} je vytvorená", { cislo: v.cislo })
        : v.uhradene
          ? t("Doklad o úhrade je priložený k faktúre {cislo} a faktúra je označená ako uhradená", { cislo: v.cislo })
          : t("Doklad o úhrade je priložený k faktúre {cislo}", { cislo: v.cislo }),
      {
        action: {
          label: t("Otvoriť"),
          onClick: () => navigate({ to: "/prijate-faktury/$id", params: { id: v.purchaseInvoiceId } }),
        },
      },
    );
    obnovPoctyMenu();
    navigate({ to: d!.dalsiId ? "/nespracovane/$id" : "/nespracovane", params: { id: d!.dalsiId ?? "" } } as any);
  }
  const panelVydanej =
    druh === "vydana" ? (
      <VydanaFakturaPanel
        key={d.id}
        companyId={d.companyId}
        nespracovanyId={d.id}
        navrh={d.vydana ?? null}
        udaje={u}
        onHotovo={poVydanej}
      />
    ) : druh === "uhrada" ? (
      <UhradaDokladPanel
        key={d.id}
        companyId={d.companyId}
        nespracovanyId={d.id}
        udaje={u}
        setUdaje={(x) => setU(x)}
        zhody={d.uhrada?.zhody ?? []}
        fakturaZUhrady={d.fakturaZUhrady ?? null}
        onUloz={async () => {
          await uloz({ data: { id, druh: "uhrada", udaje: u as any } });
        }}
        onHotovo={poUhrade}
      />
    ) : null;

  // Uloží rozpracované a nechá doklad prečítať znova — doplnia sa len prázdne polia.
  async function docitajDoklad() {
    if (!u) return;
    setBusy(true);
    try {
      await uloz({ data: { id, druh: druh || null, udaje: u as any } });
      await docitaj({ data: { id } });
      await obnov();
      toast.success(t("Čítam doklad znova — chýbajúce údaje sa doplnia"));
    } catch (e: any) {
      toast.error(e?.message ?? t("Nepodarilo sa"));
    } finally {
      setBusy(false);
    }
  }

  // Prepínač rozloženia — voľba sa pamätá v účte používateľa.
  const prepinac = (
    <div className="flex flex-wrap items-center gap-2">
      <span className="inline-flex items-center gap-1" role="group" aria-label={t("Prechod medzi dokladmi")}>
        <button
          type="button"
          className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-border bg-card hover:bg-secondary disabled:opacity-40"
          disabled={!d.susedia?.predosly}
          onClick={() => d.susedia?.predosly && navigate({ to: "/nespracovane/$id", params: { id: d.susedia.predosly } })}
          title={t("Predošlý doklad")}
          aria-label={t("Predošlý doklad")}
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
        <button
          type="button"
          className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-border bg-card hover:bg-secondary disabled:opacity-40"
          disabled={!d.susedia?.dalsi}
          onClick={() => d.susedia?.dalsi && navigate({ to: "/nespracovane/$id", params: { id: d.susedia.dalsi } })}
          title={t("Ďalší doklad")}
          aria-label={t("Ďalší doklad")}
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </span>
      <NahraleNespracovane d={d} />
      <ZdrojovyMailTlacidlo druh="nespracovany" id={d.id} inboxMessageId={d.inboxMessageId} />
      {d.subor.url && d.stav !== "cita" ? (
        <button
          type="button"
          disabled={busy}
          onClick={() => void docitajDoklad()}
          title={t("Prečíta doklad znova a doplní chýbajúce údaje (VS, IBAN, splatnosť, adresu). Vyplnené neprepíše.")}
          className="inline-flex items-center gap-1.5 rounded-lg border border-input bg-card px-3 py-1.5 text-xs font-semibold hover:bg-secondary disabled:opacity-60"
        >
          <RefreshCw className="h-3.5 w-3.5" /> {t("Dočítať z dokladu")}
        </button>
      ) : null}
    <div className="inline-flex rounded-lg border border-border bg-secondary p-0.5 text-xs" role="group" aria-label={t("Rozloženie")}>
      {(
        [
          ["klasicky", "Klasické"],
          ["kompaktny", "Kompaktné"],
        ] as const
      ).map(([k, n]) => (
        <button
          key={k}
          type="button"
          aria-pressed={vzhlad === k}
          onClick={() => void zmenVzhlad(k)}
          className={`rounded-md px-3 py-1.5 ${vzhlad === k ? "bg-card font-semibold text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}
        >
          {t(n)}
        </button>
      ))}
    </div>
    </div>
  );
  const nadpis = u.dodavatel.nazov
    ? `${u.dodavatel.nazov}${u.cislo ? ` — ${u.cislo}` : ""}`
    : t("Nespracovaný doklad");

  if (vzhlad === "kompaktny")
    return (
      <>
        <PageHeader
          title={nadpis}
          description={`${t("Nespracované doklady")} › ${d.subor.nazov ?? t("doklad")}`}
          action={prepinac}
        />
        <PageBody>
          <NespracovanyKompaktny
            subor={d.subor}
            stav={d.stav}
            chybaCitania={d.chyba}
            odomknutie={
              jeChybaZaheslovane(d.chyba) ? (
                <OdomknutiePdf className="m-4" companyId={d.companyId} id={id} onOdomknute={() => void obnov()} />
              ) : null
            }
            varovania={d.varovania}
            poznamkyDatumov={d.poznamkyDatumov}
            druh={druh}
            setDruh={setDruh}
            u={u}
            setU={setU}
            navrhy={navrhy}
            stavNavrhuAi={navrhAi?.stav ?? null}
            chyby={chyby}
            sucty={s}
            sadzby={sadzby}
            kontrolaRozpisu={kontrolaRozpisu}
            bezRozpisuDph={bezRozpisu}
            busy={busy}
            onVytvor={() => void vytvorDoklad()}
            onUloz={() => void ulozZmeny()}
            onZmaz={() => void zmazDoklad()}
            companyId={d.companyId}
            rozdielVyrovna={rozdielVyrovna?.rozdiel ?? null}
            upozornenie={upozornenieVlastnej}
            nahradaUdajov={panelVydanej}
            zvyraznenie={zvyraznenie}
            onPrepniZvyraznenie={prepniZvyraznenie}
            pravidloZDokladu={
              druh && druh !== "ostatny" ? (
                <PravidloZDokladu companyId={d.companyId} zaklad={zakladPravidla(druh, u, d.odosielatelMailu)} />
              ) : null
            }
            pravidlo={
              <PravidloNespracovaneho
                companyId={d.companyId}
                druh={druh}
                u={u}
                setU={setU}
                createdBy={d.createdBy}
                predmetMailu={d.predmetMailu}
                odosielatelMailu={d.odosielatelMailu}
                krajinaFirmy={d.krajinaFirmy}
                aktivne={d.stav !== "cita"}
              />
            }
          />
          {/* Schvaľovanie aj v kompaktnom rozložení — rovnako ako v klasickom. */}
          <div className="mt-6 max-w-xl">
            <SchvalovaniePanel companyId={d.companyId} agenda="nespracovany" id={d.id} />
          </div>
        </PageBody>
      </>
    );

  const hodnotyKodov = {
    predkontacia: u.kody.predkontacia,
    clenenie: u.kody.clenenie,
    kategoria: u.kategoria,
    kv: u.kody.kv,
    stredisko: u.kody.stredisko,
    cinnost: u.kody.cinnost,
    rad: u.kody.rad,
    intPoznamka: u.kody.intPoznamka,
  };

  // Dodávateľ sa kreslí raz — pri bežnom doklade až za sumami, pri ostatných hneď za druhom.
  const sekciaDodavatela = (
    <section className="rounded-xl border border-border bg-card p-4">
      <div className="mb-2 text-sm font-semibold text-foreground">
        {druh === "ostatny" ? t("Odosielateľ") : t("Dodávateľ")}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm sm:col-span-2">
          <span className="text-xs text-muted-foreground">{t("Názov")}</span>
          <input aria-label={t("Dodávateľ")} value={u.dodavatel.nazov} onChange={(e) => setDod({ nazov: e.target.value })} className={`${vstup} ${ram("dodavatel")}`} />
        </label>
        {druh !== "ostatny" && (
          <>
            <label className="block text-sm">
              <span className="text-xs text-muted-foreground">{t("IČO")}</span>
              <input value={u.dodavatel.ico} onChange={(e) => setDod({ ico: e.target.value })} className={`${vstup} border-input`} />
            </label>
            <label className="block text-sm">
              <span className="text-xs text-muted-foreground">{t("IČ DPH")}</span>
              <input value={u.dodavatel.icDph} onChange={(e) => setDod({ icDph: e.target.value })} className={`${vstup} border-input`} />
            </label>
          </>
        )}
        {faktura && (
          // Adresa, krajina, DIČ a e-mail sú menej dôležité — pod „Zobraziť viac“.
          <ZobrazitViac>
            <label className="block text-sm">
              <span className="text-xs text-muted-foreground">{t("DIČ")}</span>
              <input value={u.dodavatel.dic} onChange={(e) => setDod({ dic: e.target.value })} className={`${vstup} border-input`} />
            </label>
            <label className="block text-sm">
              <span className="text-xs text-muted-foreground">{t("Krajina")}</span>
              <input aria-label={t("Krajina dodávateľa")} maxLength={2} placeholder="SK" value={u.dodavatel.krajina ?? ""} onChange={(e) => setDod({ krajina: e.target.value.toUpperCase() })} className={`${vstup} border-input`} />
            </label>
            <label className="block text-sm sm:col-span-2">
              <span className="text-xs text-muted-foreground">{t("Ulica a číslo")}</span>
              <input value={u.dodavatel.ulica} onChange={(e) => setDod({ ulica: e.target.value })} className={`${vstup} border-input`} />
            </label>
            <label className="block text-sm">
              <span className="text-xs text-muted-foreground">{t("Mesto")}</span>
              <input value={u.dodavatel.mesto} onChange={(e) => setDod({ mesto: e.target.value })} className={`${vstup} border-input`} />
            </label>
            <label className="block text-sm">
              <span className="text-xs text-muted-foreground">{t("PSČ")}</span>
              <input value={u.dodavatel.psc} onChange={(e) => setDod({ psc: e.target.value })} className={`${vstup} border-input`} />
            </label>
            <label className="block text-sm sm:col-span-2">
              <span className="text-xs text-muted-foreground">{t("E-mail")}</span>
              <input type="email" aria-label={t("E-mail dodávateľa")} value={u.dodavatel.email ?? ""} onChange={(e) => setDod({ email: e.target.value })} className={`${vstup} border-input`} />
            </label>
          </ZobrazitViac>
        )}
      </div>
    </section>
  );

  return (
    <>
      <PageHeader
        title={nadpis}
        description={
          d.stav === "cita"
            ? t("Faktero doklad práve číta…")
            : t("Určte druh dokladu, skontrolujte údaje, zaúčtujte a vytvorte. Povinné polia, ktoré chýbajú, sú červené.")
        }
        action={prepinac}
      />
      <PageBody>
        <RozlozenieDetailu
          nahlad={
          /* Doklad */
          <KartaNahladu
            nazov={nadpis}
            odkaz={
              d.subor.url
                ? { url: d.subor.url, text: t("Otvoriť {nazov}", { nazov: d.subor.nazov ?? t("súbor") }) }
                : null
            }
          >
            {d.subor.url ? (
                <NahladSVyberom
                  dokladId={d.id}
                  subor={d.subor}
                  pole={vyberPole}
                  polia={poliaPreDruh(druh)}
                  onVyberPola={(k) => {
                    setVyberPole(k);
                    pokynPosunu.nastav(k);
                  }}
                  onZrus={() => setVyberPole(null)}
                  onHodnota={(kluc, h) => {
                    setU((p) => (p ? zapisDoUdajov(p, kluc, h) : p));
                    setVyberPole(null);
                    zablikajPole(udajeRef.current, kluc);
                  }}
                  zvyraznenie={{ ...zvyraznenie, aktivne: hoverPola.pole ?? vyberPole, posunNa: pokynPosunu.posun }}
                  onPrepniZvyraznenie={prepniZvyraznenie}
                />
            ) : (
              <p className="p-6 text-sm text-muted-foreground">{t("Doklad nemá súbor.")}</p>
            )}
          </KartaNahladu>
          }
        >
          {/* Údaje — kliknutie do poľa zapne výber z náhľadu */}
          <div
            ref={udajeRef}
            onFocusCapture={(e) => {
              setVyberPole(poleZPrvku(e.target));
              pokynPosunu.nastav(udajZPrvku(e.target as Element, poleZPrvku));
            }}
            onClickCapture={(e) => pokynPosunu.nastav(udajZPrvku(e.target as Element, poleZPrvku))}
            onMouseOver={hoverPola.onMouseOver}
            onMouseLeave={hoverPola.onMouseLeave}
            className="min-w-0 space-y-4"
          >
            {d.stav === "cita" && (
              <div className="flex items-center gap-2 rounded-md border border-border bg-muted/40 p-3 text-sm">
                <Loader2 className="h-4 w-4 animate-spin" /> {t("Čítam doklad — údaje sa doplnia samy.")}
              </div>
            )}
            {d.chyba && jeChybaZaheslovane(d.chyba) ? (
              <OdomknutiePdf companyId={d.companyId} id={id} onOdomknute={() => void obnov()} />
            ) : (
              d.chyba && <div className="dk-pozor rounded-md border p-3 text-sm">{d.chyba}</div>
            )}
            {upozornenieVlastnej}
            {d.zdrojUdajov && (
              <div className="rounded-md border border-primary/30 bg-primary/5 p-3 text-sm">
                {t("Údaje sú zo strojového záznamu faktúry")} (
                {d.zdrojUdajov === "isdoc" ? "ISDOC" : d.zdrojUdajov === "zugferd" ? "ZUGFeRD / Factur-X" : "UBL"}
                ){t(", nie prečítané z obrázka — sumy a čísla sedia presne s dokladom.")}
              </div>
            )}
            {d.varovania.map((v) => (
              <div key={v} role="alert" className="dk-pozor rounded-md border p-3 text-sm">
                {t(v)}
              </div>
            ))}

            <section className="rounded-xl border border-border bg-card p-4">
              <label className="block text-sm">
                <span className="text-sm font-semibold text-foreground">{t("Druh dokladu")}</span>
                <select
                  aria-label={t("Druh dokladu")}
                  value={druh}
                  onChange={(e) => setDruh(e.target.value as DruhNespracovaneho)}
                  className={`${vstup} ${ram("druh")}`}
                >
                  <option value="">{t("— vyberte —")}</option>
                  {DRUHY_NESPRACOVANYCH.map((x) => (
                    <option key={x.kluc} value={x.kluc}>
                      {t(x.nazov)}
                    </option>
                  ))}
                </select>
              </label>
            </section>

            {panelVydanej ? (
              <>
                {panelVydanej}
                <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-card p-3">
                  <button type="button" disabled={busy} onClick={ulozZmeny} className="rounded-md border border-input bg-card px-4 py-2 text-sm font-semibold hover:bg-secondary disabled:opacity-60">
                    {t("Uložiť zmeny")}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void zmazDoklad()}
                    className="ml-auto inline-flex items-center gap-1.5 rounded-md px-3 py-2 text-sm text-destructive hover:bg-destructive/10"
                  >
                    <Trash2 className="h-4 w-4" /> {t("Zmazať")}
                  </button>
                </div>
              </>
            ) : (
            <>
            {/* Poradie podľa dôležitosti: zaúčtovanie hneď za druhom, platobné údaje až na konci. */}
            {druh && druh !== "ostatny" ? (
              <SekciaZauctovania>
                <PoliaZauctovania
                  siroke
                  navrhy={navrhy}
                  kvAuto={kvAutoNespracovaneho(druh, u, {
                    predvolene: navrhy?.predvoleneKv,
                    clenenie:
                      u.kody.clenenie ||
                      navrhy?.podlaKategorie?.[u.kategoria]?.clenenie ||
                      navrhy?.predvoleneClenenie,
                  })}
                  doklad={{ typ: druh === "blocek" ? "blocek" : "faktura", platba: u.platba }}
                  hodnoty={hodnotyKodov}
                  oznacenia={oznaceniaZUdajov(u)}
                  setHodnoty={(h: any) =>
                    setU({
                      ...u,
                      kategoria: h.kategoria ?? "",
                      kody: {
                        predkontacia: h.predkontacia ?? "",
                        clenenie: h.clenenie ?? "",
                        kv: h.kv ?? "",
                        stredisko: h.stredisko ?? "",
                        cinnost: h.cinnost ?? "",
                        rad: h.rad ?? "",
                        intPoznamka: h.intPoznamka ?? "",
                      },
                    })
                  }
                />
                <JobPicker
                  value={u.jobId}
                  onChange={(v) => setU((p) => (p ? { ...p, jobId: v } : p))}
                  companyId={d.companyId}
                  className={`mt-3 ${zle("zakazka") ? "[&_select]:border-destructive" : ""}`}
                />
                <VozidloPicker
                  value={u.vehicleId ?? ""}
                  onChange={(v) => setU((p) => (p ? { ...p, vehicleId: v } : p))}
                  companyId={d.companyId}
                  className="mt-3"
                />
                <PravidloNespracovaneho
                  companyId={d.companyId}
                  druh={druh}
                  u={u}
                  setU={setU}
                  createdBy={d.createdBy}
                  predmetMailu={d.predmetMailu}
                  odosielatelMailu={d.odosielatelMailu}
                  krajinaFirmy={d.krajinaFirmy}
                  aktivne={d.stav !== "cita"}
                />
                <NauceneZDodavatela u={u} />
                <NavrhAiNespracovaneho u={u} setU={setU} stav={navrhAi?.stav} />
                <NapovedaPredkontacii />
              </SekciaZauctovania>
            ) : null}

            {!druh || druh === "ostatny" ? sekciaDodavatela : null}

            {druh === "ostatny" ? (
              <section className="rounded-xl border border-border bg-card p-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block text-sm">
                    <span className="text-xs text-muted-foreground">{t("Druh")}</span>
                    <select value={u.ostatny.druh} onChange={(e) => set({ ostatny: { ...u.ostatny, druh: e.target.value } })} className={`${vstup} border-input`}>
                      {DRUHY_OSTATNYCH.map((x) => (
                        <option key={x.kluc} value={x.kluc}>
                          {t(x.nazov)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block text-sm">
                    <span className="text-xs text-muted-foreground">{t("Lehota")}</span>
                    <input type="date" value={u.ostatny.lehota} onChange={(e) => set({ ostatny: { ...u.ostatny, lehota: e.target.value } })} className={`${vstup} border-input`} />
                  </label>
                  <label className="block text-sm sm:col-span-2">
                    <span className="text-xs text-muted-foreground">{t("Predmet")}</span>
                    <input value={u.ostatny.predmet} onChange={(e) => set({ ostatny: { ...u.ostatny, predmet: e.target.value } })} className={`${vstup} border-input`} />
                  </label>
                </div>
              </section>
            ) : druh ? (
              <>
                <section className="rounded-xl border border-border bg-card p-4">
                  <div className="mb-2 text-sm font-semibold text-foreground">{t("Doklad")}</div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="block text-sm">
                      <span className="text-xs text-muted-foreground">{t("Číslo dokladu")}</span>
                      <input aria-label={t("Číslo dokladu")} value={u.cislo} onChange={(e) => set({ cislo: e.target.value })} className={`${vstup} ${ram("cislo")}`} />
                    </label>
                    <label className="block text-sm">
                      <span className="text-xs text-muted-foreground">{t("Dátum vystavenia")}</span>
                      <input type="date" aria-label={t("Dátum vystavenia")} value={u.datumVystavenia} onChange={(e) => set(zmenaDatumovUdajov(u, { datumVystavenia: e.target.value }, druh))} className={`${vstup} ${ram("datumVystavenia")}`} />
                      {d.poznamkyDatumov?.datumVystavenia ? <span className="mt-0.5 block text-[11px] text-muted-foreground">{d.poznamkyDatumov.datumVystavenia}</span> : null}
                    </label>
                    {faktura && (
                      <>
                        <label className="block text-sm">
                          <span className="text-xs text-muted-foreground">
                            {danovy ? t("Dátum prijatia platby (DUZP)") : t("Dátum dodania (DUZP)")}
                          </span>
                          <input
                            type="date"
                            aria-label={danovy ? t("Dátum prijatia platby (DUZP)") : t("Dátum dodania (DUZP)")}
                            value={u.datumDodania}
                            onChange={(e) => set(zmenaDatumovUdajov(u, { datumDodania: e.target.value }, druh))}
                            className={`${vstup} ${danovy ? ram("datumPlatby") : "border-input"}`}
                          />
                          {d.poznamkyDatumov?.datumDodania ? <span className="mt-0.5 block text-[11px] text-muted-foreground">{d.poznamkyDatumov.datumDodania}</span> : null}
                        </label>
                        {/* Dátum daňovej povinnosti — predvyplnený z DUZP, ide s ním, kým ho človek nezmení. */}
                        {maDatumDph(druh) ? (
                          <label className="block text-sm">
                            <span className="text-xs text-muted-foreground">
                              {t("Dátum daňovej povinnosti")}
                              <DatumDphOtaznik druh="prijata" />
                            </span>
                            <input
                              type="date"
                              aria-label={t("Dátum daňovej povinnosti")}
                              value={datumDphUdajov(u, druh)}
                              onChange={(e) => set({ datumDph: e.target.value })}
                              className={`${vstup} border-input`}
                              data-testid="nespracovany-datum-dph"
                            />
                            <DatumDphRozdiel datumDph={datumDphUdajov(u, druh)} dodanie={u.datumDodania || u.datumVystavenia} />
                          </label>
                        ) : null}
                        {/* Dátum prijatia rozhoduje o období odpočtu DPH — preto hneď viditeľný. */}
                        <label className="block text-sm">
                          <span className="text-xs text-muted-foreground">{t("Dátum prijatia")}<DatumPrijatiaOtaznik /></span>
                          <input type="date" aria-label={t("Dátum prijatia")} value={u.datumPrijatia ?? ""} onChange={(e) => set(zmenaDatumovUdajov(u, { datumPrijatia: e.target.value }, druh))} className={`${vstup} border-input`} />
                          <DatumPrijatiaInfo
                            vystavenie={u.datumVystavenia}
                            dodanie={u.datumDodania}
                            prijatie={u.datumPrijatia}
                            dobropis={druh === "dobropis"}
                            samozdanenie={Boolean(u.prenesenie)}
                            bezOdpoctu={druh === "zalohova"}
                          />
                        </label>
                        {danovy ? (
                          <ZalohaDanovehoDokladu
                            companyId={d.companyId}
                            ico={u.dodavatel.ico}
                            nazov={u.dodavatel.nazov}
                            value={u.zalohaId ?? ""}
                            onChange={(v) => set({ zalohaId: v })}
                            vstup={`${vstup} border-input`}
                          />
                        ) : (
                          <label className="block text-sm">
                            <span className="text-xs text-muted-foreground">{t("Splatnosť")}</span>
                            <input type="date" aria-label={t("Splatnosť")} value={u.splatnost} onChange={(e) => set({ splatnost: e.target.value })} className={`${vstup} ${ram("splatnost")}`} />
                            {d.poznamkyDatumov?.splatnost ? <span className="mt-0.5 block text-[11px] text-muted-foreground">{d.poznamkyDatumov.splatnost}</span> : null}
                          </label>
                        )}
                      </>
                    )}
                    {druh === "dobropis" && (
                      <label className="block text-sm">
                        <span className="text-xs text-muted-foreground">{t("Opravuje faktúru č.")}</span>
                        <input value={u.opravuje} onChange={(e) => set({ opravuje: e.target.value })} className={`${vstup} ${ram("opravuje")}`} />
                      </label>
                    )}
                    {!faktura && (
                        <label className="block text-sm">
                          <span className="text-xs text-muted-foreground">{t("Spôsob úhrady")}</span>
                          <select aria-label={t("Spôsob úhrady")} value={u.platba} onChange={(e) => set({ platba: e.target.value })} className={`${vstup} ${ram("platba")}`}>
                            <option value="">{blocek ? t("— vyberte —") : t("prevodom (predvolené)")}</option>
                            <option value="hotovost">{t("Hotovosťou")}</option>
                            <option value="karta">{t("Kartou")}</option>
                            <option value="prevod">{t("Prevodom")}</option>
                            {faktura && <option value="inkaso">{t("Inkasom")}</option>}
                          </select>
                        </label>
                    )}
                    <label className="block text-sm">
                      <span className="text-xs text-muted-foreground">{t("Mena")}</span>
                      <input value={u.mena} maxLength={3} onChange={(e) => set({ mena: e.target.value.toUpperCase() })} className={`${vstup} border-input`} />
                    </label>
                    <ZobrazitViac>
                      <label className="block text-sm">
                        <span className="text-xs text-muted-foreground">{t("Interné číslo")}</span>
                        <input aria-label={t("Interné číslo")} maxLength={40} value={u.interneCislo ?? ""} onChange={(e) => set({ interneCislo: e.target.value })} className={`${vstup} border-input`} />
                      </label>
                      {faktura && (
                        <label className="block text-sm sm:col-span-2">
                          <span className="text-xs text-muted-foreground">{t("Popis plnenia (text faktúry v Pohode)")}</span>
                          <input value={u.popis ?? ""} onChange={(e) => set({ popis: e.target.value })} className={`${vstup} border-input`} />
                        </label>
                      )}
                    </ZobrazitViac>
                  </div>
                </section>

                <section className="rounded-xl border border-border bg-card p-4">
                  <div className="mb-2 text-sm font-semibold text-foreground">
                    {bezRozpisu ? t("Suma dokladu") : t("Sumy podľa sadzieb DPH")}
                  </div>
                  {bezRozpisu ? (
                    <PoznamkaNeplatitelaDph />
                  ) : (
                  <>
                  <EditorRozpisuDph
                    riadky={u.rozpis}
                    onChange={(r) =>
                      // Úprava rozpisu ruší aj kontrolu návrhu z Bločkov (český QR — 21 %) a sumy
                      // prečítané AI (`kontrolaDph`) — ďalej platí suma dokladu (`celkomDokladu`).
                      set({ rozpis: r as UdajeNespracovaneho["rozpis"], celkom: null, rozpisPotvrdeny: false, kontrolaRozpisu: undefined, kontrolaDph: undefined })
                    }
                    sadzby={sadzby}
                    mena={u.mena}
                    kontrola={kontrolaRozpisu}
                    minRiadkov={0}
                  />
                  <UpozornenieRozpisuDph
                    className="mt-2"
                    kontrola={kontrolaRozpisu}
                    dovod={u.kontrolaRozpisu}
                    poznamka={kontrolaRozpisu?.ok === false ? undefined : t("Doklad pôjde na kontrolu, kým rozpis DPH neupravíte podľa bločku.")}
                  />
                  <SadzbyPodlaDatumu
                    className="mt-2"
                    sadzby={sadzby}
                    datum={u.datumDodania || u.datumVystavenia || null}
                    prazdny={!u.rozpis.length}
                    dovodPrazdneho={u.kontrolaDph?.dovod ?? null}
                  />
                  </>
                  )}
                  <div className={`mt-2 flex flex-wrap items-center justify-end gap-3 text-sm ${zle("celkom") ? "text-destructive" : ""}`}>
                    {bezRozpisu ? null : (
                      <span className="text-muted-foreground">
                        {t("Základ {zaklad} · DPH {dph}", { zaklad: s.zaklad.toFixed(2), dph: s.dph.toFixed(2) })}
                      </span>
                    )}
                    <label className="inline-flex items-center gap-2 font-medium">
                      {t("Spolu")}
                      <DesatinnePole aria-label={t("Suma spolu")} hodnota={u.celkom ?? s.celkom} naZmenu={(v) => set({ celkom: v })} className={`w-28 rounded-md border bg-background px-2 py-1.5 text-right tabular-nums ${ram("celkom")}`} />
                      {u.mena}
                    </label>
                  </div>
                  {druh === "faktura" ? <OdpocetZalohyNespracovaneho className="mt-2" u={u} set={set} celkom={s.celkom} /> : null}
                  {blocek ? (
                    <>
                      <div className="mt-2 flex flex-wrap items-center justify-end gap-3 text-sm">
                        <label className="inline-flex items-center gap-2">
                          <span className="text-muted-foreground">{t("Zaokrúhlenie (bez DPH)")}</span>
                          <VstupZaokruhlenia
                            value={u.zaokruhlenie}
                            onChange={(v) => set({ zaokruhlenie: v })}
                            className="w-28 rounded-md border border-input bg-background px-2 py-1.5 text-right tabular-nums"
                          />
                          {u.mena}
                        </label>
                      </div>
                      <KontrolaSumyBlocku
                        className="mt-2"
                        kontrola={kontrolaSumy(u)}
                        mena={u.mena || "EUR"}
                        onZaokruhlenie={(z) => set({ zaokruhlenie: z })}
                      />
                    </>
                  ) : null}
                  {druh === "dobropis" && <p className="mt-1 text-xs text-muted-foreground">{t("Sumy zadajte kladne — dobropis ich odpočíta sám.")}</p>}
                </section>

                {sekciaDodavatela}

                {faktura && (
                  <section className="rounded-xl border border-border bg-card p-4">
                    <div className="mb-2 text-sm font-semibold text-foreground">{t("Platobné údaje")}</div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      {faktura && (
                        <label className="block text-sm">
                          <span className="text-xs text-muted-foreground">{t("Variabilný symbol")}</span>
                          <input value={u.vs} onChange={(e) => set({ vs: e.target.value })} className={`${vstup} border-input`} />
                        </label>
                      )}
                      {faktura && (
                          <label className="block text-sm">
                            <span className="text-xs text-muted-foreground">{t("IBAN")}</span>
                            <input value={u.dodavatel.iban} onChange={(e) => setDod({ iban: e.target.value })} className={`${vstup} border-input`} />
                          </label>
                      )}
                      {faktura && (
                        <FsKontrolaDodavatela
                          className="sm:col-span-2"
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
                      )}
                      {faktura && (
                        <label className="block text-sm">
                          <span className="text-xs text-muted-foreground">{t("Konštantný / špecifický symbol")}</span>
                          <div className="flex gap-2">
                            <input aria-label={t("Konštantný symbol")} placeholder={t("KS")} maxLength={4} value={u.ks ?? ""} onChange={(e) => set({ ks: e.target.value })} className={`${vstup} border-input`} />
                            <input aria-label={t("Špecifický symbol")} placeholder={t("ŠS")} maxLength={10} value={u.ss ?? ""} onChange={(e) => set({ ss: e.target.value })} className={`${vstup} border-input`} />
                          </div>
                        </label>
                      )}
                      {faktura && (
                        <label className="block text-sm">
                          <span className="text-xs text-muted-foreground">{t("Číslo objednávky")}</span>
                          <input value={u.objednavka ?? ""} onChange={(e) => set({ objednavka: e.target.value })} className={`${vstup} border-input`} />
                          <UpozornenieObjednavky companyId={d.companyId} ico={u.dodavatel.ico} cisloObjednavky={u.objednavka} />
                        </label>
                      )}
                      {faktura && (
                        <label className="block text-sm">
                          <span className="text-xs text-muted-foreground">{t("Číslo dodacieho listu")}</span>
                          <input value={u.dodaciList ?? ""} onChange={(e) => set({ dodaciList: e.target.value })} className={`${vstup} border-input`} />
                        </label>
                      )}
                      {faktura && (
                          <label className="block text-sm">
                            <span className="text-xs text-muted-foreground">{t("Spôsob úhrady")}</span>
                            <select aria-label={t("Spôsob úhrady")} value={u.platba} onChange={(e) => set({ platba: e.target.value })} className={`${vstup} ${ram("platba")}`}>
                              <option value="">{blocek ? t("— vyberte —") : t("prevodom (predvolené)")}</option>
                              <option value="hotovost">{t("Hotovosťou")}</option>
                              <option value="karta">{t("Kartou")}</option>
                              <option value="prevod">{t("Prevodom")}</option>
                              {faktura && <option value="inkaso">{t("Inkasom")}</option>}
                            </select>
                          </label>
                      )}
                      {faktura && (
                        <label className="flex items-center gap-2 text-sm sm:col-span-2">
                          <input type="checkbox" checked={Boolean(u.uhradene)} onChange={(e) => set({ uhradene: e.target.checked || undefined })} />
                          {t("Faktúra je už uhradená")}
                        </label>
                      )}
                    </div>
                  </section>
                )}
              </>
            ) : null}

            {druh ? (
              <section className="rounded-xl border border-border bg-card p-4">
                <label className="block text-sm">
                  <span className="text-xs text-muted-foreground">{t("Poznámka")}</span>
                  <textarea rows={2} value={u.poznamka} onChange={(e) => set({ poznamka: e.target.value })} className={`${vstup} border-input`} />
                  <PreddefinovanaPoznamka companyId={d.companyId} agenda="nespracovane" onVyber={(text) => set({ poznamka: u.poznamka ? `${u.poznamka}\n${text}` : text })} />
                </label>
                {/* Komentár pre ľudí vo firme — ako v kompaktnom rozložení; ide do `komentar` dokladu, do účtovníctva nie. */}
                {druh !== "ostatny" ? (
                  <label className="mt-3 block text-sm">
                    <span className="text-xs text-muted-foreground">{t("Komentár (do účtovníctva sa neprenáša)")}</span>
                    <textarea rows={2} maxLength={1000} value={u.komentar ?? ""} onChange={(e) => set({ komentar: e.target.value })} className={`${vstup} border-input`} />
                    <span className="block text-right text-[11px] text-muted-foreground">{(u.komentar ?? "").length}/1000</span>
                  </label>
                ) : null}
              </section>
            ) : null}

            {druh && druh !== "ostatny" ? (
                <section className="rounded-xl border border-border bg-card p-4">
                  <div className="mb-2 text-sm font-semibold text-foreground">{t("Položky")}</div>
                  <PolozkyNespracovaneho u={u} setU={setU} sadzby={sadzby} navrhy={navrhy} />
                </section>
            ) : null}

            <div className="sticky bottom-0 z-10 flex flex-wrap items-center gap-2 rounded-xl border border-border bg-card/95 p-3 pr-24 backdrop-blur">
              <button type="button" disabled={busy || d.stav === "cita"} onClick={() => void vytvorDoklad()} className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary-hover disabled:opacity-60">
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null} {t(textVytvorenia(druh))}
              </button>
              {druh && druh !== "ostatny" ? (
                <PravidloZDokladu
                  companyId={d.companyId}
                  zaklad={zakladPravidla(druh, u, d.odosielatelMailu)}
                  tlacidlo
                />
              ) : null}
              <button type="button" disabled={busy} onClick={ulozZmeny} className="rounded-md border border-input bg-card px-4 py-2 text-sm font-semibold hover:bg-secondary disabled:opacity-60">
                {t("Uložiť zmeny")}
              </button>
              {chyby.length > 0 && druh ? (
                <span className="text-xs font-medium text-destructive">
                  {t("Chýba: {polia}", { polia: chyby.map((k) => t(NAZVY_POLI[k] ?? k)).join(", ") })}
                </span>
              ) : rozdielVyrovna && druh ? (
                <span className="dk-text-pozor text-xs font-medium">
                  {t("Položky nesedia so sumou o {rozdiel} — doplní sa vyrovnávacia položka.", {
                    rozdiel: rozdielVyrovna.rozdiel.toFixed(2),
                  })}
                </span>
              ) : null}
              <button
                type="button"
                disabled={busy}
                onClick={() => void zmazDoklad()}
                className="ml-auto inline-flex items-center gap-1.5 rounded-md px-3 py-2 text-sm text-destructive hover:bg-destructive/10"
              >
                <Trash2 className="h-4 w-4" /> {t("Zmazať")}
              </button>
            </div>
            </>
            )}
          </div>
        </RozlozenieDetailu>
        <div className="mt-6 max-w-xl">
          <SchvalovaniePanel companyId={d.companyId} agenda="nespracovany" id={d.id} />
        </div>
      </PageBody>
    </>
  );
}

/**
 * Menej dôležité polia pod „Zobraziť viac“ (v mriežke dvoch stĺpcov) —
 * dôležité ostávajú vždy viditeľné.
 */
function ZobrazitViac({ children }: { children: ReactNode }) {
  const { t } = useT();
  const [otvorene, setOtvorene] = useState(false);
  return (
    <>
      <button
        type="button"
        aria-expanded={otvorene}
        onClick={() => setOtvorene((o) => !o)}
        className="inline-flex items-center gap-1 justify-self-start text-xs text-primary hover:underline sm:col-span-2"
      >
        {otvorene ? t("Zobraziť menej") : t("Zobraziť viac")}
        {otvorene ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
      </button>
      {otvorene ? children : null}
    </>
  );
}

/** Čo z nespracovaného dokladu predvyplní nové pravidlo automatického účtovania. */
function zakladPravidla(
  druh: DruhNespracovaneho,
  u: UdajeNespracovaneho,
  odosielatel: string | null | undefined,
): ZakladPravidlaZDokladu {
  return {
    druh: druh === "blocek" ? "blocek" : "prijata",
    nazov: u.dodavatel.nazov,
    ico: u.dodavatel.ico,
    odosielatel: odosielatel ?? null,
    vs: druh === "blocek" ? null : u.vs,
    platba: u.platba,
    predkontacia: u.kody.predkontacia,
    clenenie: u.kody.clenenie,
    kv: u.kody.kv,
    kategoria: u.kategoria,
  };
}

/** „Nahraté: Jana Nováková 2. 11. 2026 9:14“ / „Nahraté: e-mailom z …“ — kto a kedy doklad nahral. */
function NahraleNespracovane({
  d,
}: {
  d: { companyId: string; zdroj: string; createdBy: string | null; vytvorene?: string | null; odosielatelMailu: string | null };
}) {
  const { t } = useT();
  const u = nahranieDokladu(
    { zdroj: d.zdroj, created_by: d.createdBy, created_at: d.vytvorene, odosielatel_mailu: d.odosielatelMailu },
    "nespracovany",
  );
  const mena = useMenaClenov(d.companyId, u?.kto.typ === "clovek" && Boolean(u.kto.id));
  if (!u) return null;
  return (
    <span className="text-xs text-muted-foreground" data-testid="kto-kedy-nespracovany">
      {t("Nahraté")}: <UdalostText u={u} mena={mena} kompaktne />
    </span>
  );
}
