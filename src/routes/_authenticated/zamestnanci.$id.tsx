import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { PrepojeneOstatneDoklady } from "@/components/faktero/ostatne/PrepojeneOstatneDoklady";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { useKlikNaRiadok } from "@/hooks/useKlikNaRiadok";
import { cn } from "@/lib/utils";
import { Kopirovatelne, TlacidloKopirovat } from "@/components/faktero/Kopirovat";
import { AlertTriangle, ArrowLeft, Eye, EyeOff, FileText, Trash2, Upload } from "lucide-react";
import { PageHeader, PageBody } from "@/components/faktero/AppShell";
import { getActiveCompanyId } from "@/lib/faktero/active-company";
import { supabase } from "@/integrations/supabase/client";
import {
  getZamestnanec,
  listDochadzky,
  nastavCitliveUdaje,
  odkazNaDokument,
  pridajDokument,
  ulozDochadzku,
  ulozNepritomnost,
  ulozZamestnanca,
  ulozZmluvu,
  vyrobDokument,
  zmazDokument,
  zmazZamestnanca,
  zmazZaznam,
  zobrazCitliveUdaje,
} from "@/lib/faktero/zamestnanci.functions";
import {
  celeMeno,
  datumSk,
  DOPLNKY_SABLONY,
  DRUH_DOCHADZKY,
  DRUH_NEPRITOMNOSTI,
  druhyZmluv,
  hodinyZaznamu,
  kluceSablon,
  krajinaZamestnancov,
  nazovSablony,
  nazovZmluvy,
  type DruhDochadzky,
  type DruhNepritomnosti,
  type DruhZmluvy,
  type KlucSablony,
  type Pripomienka,
} from "@/lib/faktero/zamestnanci";
import {
  ChybaModulu,
  chybaCislaUctu,
  chybaRodnehoCisla,
  FormularZamestnanca,
  naFormular,
  pole,
  popis,
  tlacidlo,
  tlacidloObrys,
  type UdajeZamestnanca,
  FARBA_PRIPOMIENKY,
  TextPripomienky,
} from "@/components/faktero/zamestnanci/ui";
import { potvrd } from "@/lib/potvrdenie";
import { useKrajinaDane, useMenaFirmy } from "@/lib/faktero/krajina-firmy";
import { kontrolaZmluvyCz } from "@/lib/faktero/zamestnanci-cz";
import { useT } from "@/lib/i18n/useT";
import { citliveNaUlozenie } from "@/lib/faktero/zamestnanci-citlive";
import { NacitavanieStav } from "@/components/faktero/web/StavyObsahu";
import { preloz } from "@/lib/i18n/jazyk";
import { KartaZamestnancaSp } from "@/components/faktero/socpoist/odoslanie/KartaZamestnancaSp";

export const Route = createFileRoute("/_authenticated/zamestnanci/$id")({
  head: ({ match }) => ({ meta: [{ title: preloz(match.context.jazyk, "Zamestnanec — Faktero") }] }),
  component: KartaZamestnanca,
});

type Zalozka = "udaje" | "zmluvy" | "dokumenty" | "nepritomnosti" | "dochadzka" | "exekucie";
const ZALOZKY: [Zalozka, string][] = [
  ["udaje", "Údaje"],
  ["zmluvy", "Zmluvy"],
  ["dokumenty", "Dokumenty"],
  ["nepritomnosti", "Neprítomnosti"],
  ["dochadzka", "Dochádzka"],
  ["exekucie", "Exekúcie"],
];

type Detail = {
  zamestnanec: any;
  zmluvy: any[];
  dokumenty: any[];
  nepritomnosti: any[];
  maRodneCislo: boolean;
  maOp: boolean;
  pripomienky: Pripomienka[];
};

function KartaZamestnanca() {
  const { t } = useT();
  const { id } = Route.useParams();
  const nacitajDetail = useServerFn(getZamestnanec);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [chyba, setChyba] = useState<string | null>(null);
  const [zalozka, setZalozka] = useState<Zalozka>("udaje");
  const cid = getActiveCompanyId();

  const nacitaj = useCallback(() => {
    if (!cid) return;
    nacitajDetail({ data: { company_id: cid, id } })
      .then((d: any) => setDetail(d))
      .catch((e: any) => setChyba(e?.message ?? t("Kartu sa nepodarilo načítať.")));
  }, [nacitajDetail, cid, id]);
  useEffect(nacitaj, [nacitaj]);

  return (
    <>
      <PageHeader
        title={detail ? celeMeno(detail.zamestnanec) : t("Zamestnanec")}
        description={detail?.zamestnanec.position || undefined}
        action={
          <Link to="/zamestnanci" className={tlacidloObrys}>
            <ArrowLeft className="h-4 w-4" /> {t("Zamestnanci")}
          </Link>
        }
      />
      <PageBody>
        {chyba ? (
          <ChybaModulu sprava={chyba} />
        ) : !detail || !cid ? (
          <NacitavanieStav className="rounded-xl border border-border bg-card" />
        ) : (
          <>
            {detail.pripomienky.length > 0 && (
              <section className="mb-4 space-y-2" aria-label={t("Pripomienky")}>
                {detail.pripomienky.map((p) => (
                  <div
                    key={p.kluc}
                    className={`flex items-start gap-2.5 rounded-lg border px-3.5 py-2.5 text-sm ${FARBA_PRIPOMIENKY[p.zavaznost]}`}
                  >
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                    <TextPripomienky p={p} className="min-w-0" />
                  </div>
                ))}
              </section>
            )}

            <div role="tablist" className="mb-4 flex flex-wrap gap-1 border-b border-border">
              {ZALOZKY.map(([k, nazov]) => (
                <button
                  key={k}
                  type="button"
                  role="tab"
                  aria-selected={zalozka === k}
                  onClick={() => setZalozka(k)}
                  className={`-mb-px whitespace-nowrap border-b-2 px-3 py-2.5 text-sm transition-colors ${
                    zalozka === k ? "border-primary font-semibold text-foreground" : "border-transparent font-medium text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {t(nazov)}
                </button>
              ))}
            </div>

            {zalozka === "udaje" && <Udaje cid={cid} detail={detail} obnov={nacitaj} />}
            {zalozka === "udaje" && <KartaZamestnancaSp companyId={cid} employeeId={detail.zamestnanec.id} />}
            {zalozka === "zmluvy" && <Zmluvy cid={cid} detail={detail} obnov={nacitaj} />}
            {zalozka === "dokumenty" && <Dokumenty cid={cid} detail={detail} obnov={nacitaj} />}
            {zalozka === "nepritomnosti" && <Nepritomnosti cid={cid} detail={detail} obnov={nacitaj} />}
            {zalozka === "dochadzka" && <DochadzkaZalozka cid={cid} employeeId={detail.zamestnanec.id} />}
            {zalozka === "exekucie" && (
              <PrepojeneOstatneDoklady
                cid={cid}
                employeeId={detail.zamestnanec.id}
                druhNoveho="exekucia"
                popisPrazdny={t(
                  "Exekučné príkazy a ďalšie doklady z Iných dokladov, ktoré sa týkajú tohto zamestnanca.",
                )}
                tlacidlo={t("Pridať exekúciu")}
              />
            )}
          </>
        )}
      </PageBody>
    </>
  );
}

type Vlastnosti = { cid: string; detail: Detail; obnov: () => void };

/* ── Údaje ──────────────────────────────────────────────────────────────── */

function Udaje({ cid, detail, obnov }: Vlastnosti) {
  const { t } = useT();
  const uloz = useServerFn(ulozZamestnanca);
  const zmaz = useServerFn(zmazZamestnanca);
  const nav = useNavigate();
  const krajina = krajinaZamestnancov(useKrajinaDane());
  const [udaje, setUdaje] = useState<UdajeZamestnanca>(() => naFormular(detail.zamestnanec));
  const [uklada, setUklada] = useState(false);

  async function ulozit(e: React.FormEvent) {
    e.preventDefault();
    const chybaUctu = chybaCislaUctu(udaje.iban, krajina);
    if (chybaUctu) {
      toast.error(t(chybaUctu));
      return;
    }
    setUklada(true);
    try {
      await uloz({ data: { company_id: cid, id: detail.zamestnanec.id, ...udaje } });
      toast.success(t("Údaje sú uložené."));
      obnov();
    } catch (err: any) {
      toast.error(err?.message ?? t("Údaje sa nepodarilo uložiť."));
    } finally {
      setUklada(false);
    }
  }

  async function zmazat() {
    if (
      !(await potvrd(
        t("Naozaj zmazať {meno} aj so zmluvami, dokumentmi a dochádzkou? Nedá sa to vrátiť.", {
          meno: celeMeno(detail.zamestnanec),
        }),
      ))
    )
      return;
    try {
      await zmaz({ data: { company_id: cid, id: detail.zamestnanec.id } });
      toast.success(t("Zamestnanec je zmazaný."));
      nav({ to: "/zamestnanci" });
    } catch (err: any) {
      toast.error(err?.message ?? t("Zamestnanca sa nepodarilo zmazať."));
    }
  }

  return (
    <div className="max-w-3xl space-y-4">
      <form onSubmit={ulozit} className="space-y-4">
        <FormularZamestnanca udaje={udaje} zmen={setUdaje} krajina={krajina} />
        <div className="flex justify-end">
          <button type="submit" className={tlacidlo} disabled={uklada}>
            {uklada ? t("Ukladám…") : t("Uložiť zmeny")}
          </button>
        </div>
      </form>
      <CitliveUdaje cid={cid} detail={detail} obnov={obnov} />
      <div className="rounded-xl border border-destructive/30 bg-card p-4 sm:p-5">
        <div className="text-sm font-semibold">{t("Zmazanie zamestnanca")}</div>
        <p className="mt-1 text-sm text-muted-foreground">
          {t("Zmaže kartu, zmluvy, dokumenty, neprítomnosti aj dochádzku.")}
        </p>
        <button type="button" onClick={zmazat} className={`${tlacidloObrys} mt-3 text-destructive`}>
          <Trash2 className="h-4 w-4" /> {t("Zmazať zamestnanca")}
        </button>
      </div>
    </div>
  );
}

/**
 * Rodné číslo a číslo OP. Na kartu prídu len ako „vyplnené / nevyplnené“;
 * odšifrujú sa až na tlačidlo „Zobraziť“ — a to sa zapíše do auditu.
 */
function CitliveUdaje({ cid, detail, obnov }: Vlastnosti) {
  const { t } = useT();
  const zobraz = useServerFn(zobrazCitliveUdaje);
  const uloz = useServerFn(nastavCitliveUdaje);
  const krajina = krajinaZamestnancov(useKrajinaDane());
  const [hodnoty, setHodnoty] = useState<{ rodne_cislo: string | null; op_cislo: string | null } | null>(null);
  const [upravuje, setUpravuje] = useState(false);
  const [rc, setRc] = useState("");
  const [op, setOp] = useState("");

  async function zobrazit() {
    try {
      setHodnoty(await zobraz({ data: { company_id: cid, id: detail.zamestnanec.id } }));
    } catch (err: any) {
      toast.error(err?.message ?? t("Nepodarilo sa zobraziť."));
    }
  }

  async function ulozit() {
    // Z-01: posielať len zmenené polia – prázdne pole bez „Zobraziť“ údaj nemaže.
    const zmeny = citliveNaUlozenie({ rodne_cislo: rc, op_cislo: op }, hodnoty);
    if (Object.keys(zmeny).length === 0) {
      setUpravuje(false);
      return;
    }
    const chybaRc = zmeny.rodne_cislo ? chybaRodnehoCisla(zmeny.rodne_cislo, krajina) : null;
    if (chybaRc) {
      toast.error(t(chybaRc));
      return;
    }
    try {
      await uloz({
        data: {
          company_id: cid,
          id: detail.zamestnanec.id,
          ...zmeny,
        },
      });
      toast.success(t("Citlivé údaje sú uložené."));
      setUpravuje(false);
      setHodnoty(null);
      obnov();
    } catch (err: any) {
      toast.error(err?.message ?? t("Nepodarilo sa uložiť."));
    }
  }

  const riadok = (nazov: string, vyplnene: boolean, hodnota: string | null | undefined) => (
    <div className="group/kop flex items-center justify-between gap-3 py-1 text-sm">
      <span className="text-muted-foreground">{t(nazov)}</span>
      <span className="inline-flex items-center font-medium tabular-nums">
        {/* Kopíruje sa len odkrytá hodnota, nie bodky. */}
        <TlacidloKopirovat hodnota={hodnoty ? hodnota : null} popis={t(nazov)} className="ml-0 mr-1" />
        {hodnoty ? hodnota || "—" : vyplnene ? "••••••••" : t("nevyplnené")}
      </span>
    </div>
  );

  return (
    <section className="rounded-xl border border-border bg-card p-4 sm:p-5">
      <h3 className="mb-1 text-sm font-semibold">{t("Citlivé údaje")}</h3>
      <p className="mb-3 text-xs text-muted-foreground">
        {t("Uložené šifrovane. Každé zobrazenie a zmena sa zapíše do záznamu prístupov.")}
      </p>
      {upravuje ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className={popis} htmlFor="c-rc">{t("Rodné číslo")}</label>
            <input id="c-rc" className={pole} value={rc} onChange={(e) => setRc(e.target.value)} autoComplete="off" />
          </div>
          <div>
            <label className={popis} htmlFor="c-op">
              {krajina === "CZ" ? t("Číslo občianskeho preukazu alebo pasu") : t("Číslo občianskeho preukazu")}
            </label>
            <input id="c-op" className={pole} value={op} onChange={(e) => setOp(e.target.value)} autoComplete="off" />
          </div>
          <p className="text-xs text-muted-foreground sm:col-span-2">
            {hodnoty
              ? t("Prázdne pole údaj vymaže.")
              : t("Prázdne pole údaj nezmení. Ak ho chcete vymazať, najprv kliknite na „Zobraziť“.")}
          </p>
          <div className="flex gap-2 sm:col-span-2">
            <button type="button" className={tlacidlo} onClick={ulozit}>
              {t("Uložiť")}
            </button>
            <button type="button" className={tlacidloObrys} onClick={() => setUpravuje(false)}>
              {t("Zrušiť")}
            </button>
          </div>
        </div>
      ) : (
        <>
          {riadok("Rodné číslo", detail.maRodneCislo, hodnoty?.rodne_cislo)}
          {riadok("Číslo OP", detail.maOp, hodnoty?.op_cislo)}
          <div className="mt-3 flex flex-wrap gap-2">
            {hodnoty ? (
              <button type="button" className={tlacidloObrys} onClick={() => setHodnoty(null)}>
                <EyeOff className="h-4 w-4" /> {t("Skryť")}
              </button>
            ) : (
              <button type="button" className={tlacidloObrys} onClick={zobrazit} disabled={!detail.maRodneCislo && !detail.maOp}>
                <Eye className="h-4 w-4" /> {t("Zobraziť")}
              </button>
            )}
            <button
              type="button"
              className={tlacidloObrys}
              onClick={() => {
                setRc(hodnoty?.rodne_cislo ?? "");
                setOp(hodnoty?.op_cislo ?? "");
                setUpravuje(true);
              }}
            >
              {t("Upraviť")}
            </button>
          </div>
        </>
      )}
    </section>
  );
}

/* ── Zmluvy ─────────────────────────────────────────────────────────────── */

const prazdnaZmluva = () => ({
  id: undefined as string | undefined,
  kind: "pracovna_zmluva" as DruhZmluvy,
  number: "",
  signed_at: "",
  start_date: "",
  end_date: "",
  probation_end: "",
  position: "",
  workplace: "",
  weekly_hours: "",
  salary: "",
  salary_period: "mesacne" as "mesacne" | "hodinovo" | "odmena",
  status: "active" as "draft" | "active" | "ended",
  note: "",
});

function Zmluvy({ cid, detail, obnov }: Vlastnosti) {
  const { t } = useT();
  const mena = useMenaFirmy();
  const krajina = krajinaZamestnancov(useKrajinaDane());
  const uloz = useServerFn(ulozZmluvu);
  const zmaz = useServerFn(zmazZaznam);
  const [forma, setForma] = useState<ReturnType<typeof prazdnaZmluva> | null>(null);
  const formular = useRef<HTMLFormElement>(null);
  const klik = useKlikNaRiadok();
  const upravZmluvu = (k: (typeof detail.zmluvy)[number]) => {
    setForma({
      ...prazdnaZmluva(),
      ...Object.fromEntries(Object.entries(k).map(([a, b]) => [a, b == null ? "" : String(b)])),
      id: k.id,
    } as any);
    // Formulár je nad zoznamom — posuň naň a zameraj prvé pole.
    requestAnimationFrame(() => {
      formular.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      formular.current?.querySelector<HTMLElement>("select, input")?.focus({ preventScroll: true });
    });
  };

  async function ulozit(e: React.FormEvent) {
    e.preventDefault();
    if (!forma) return;
    try {
      await uloz({ data: { company_id: cid, employee_id: detail.zamestnanec.id, ...forma } });
      toast.success(t("Zmluva je uložená."));
      setForma(null);
      obnov();
    } catch (err: any) {
      toast.error(err?.message ?? t("Zmluvu sa nepodarilo uložiť."));
    }
  }

  const nastav = (k: string) => (e: { target: { value: string } }) => setForma((f) => (f ? { ...f, [k]: e.target.value } : f));

  return (
    <div className="max-w-3xl space-y-4">
      {!forma && (
        <button type="button" className={tlacidlo} onClick={() => setForma({ ...prazdnaZmluva(), start_date: detail.zamestnanec.start_date ?? "", position: detail.zamestnanec.position ?? "" })}>
          {t("Pridať zmluvu")}
        </button>
      )}
      {forma && (
        <form ref={formular} onSubmit={ulozit} className="rounded-xl border border-border bg-card p-4 sm:p-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className={popis} htmlFor="k-kind">{t("Druh")}</label>
              <select id="k-kind" className={pole} value={forma.kind} onChange={nastav("kind")}>
                {Object.entries(druhyZmluv(krajina)).map(([k, v]) => (
                  <option key={k} value={k}>
                    {t(v)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={popis} htmlFor="k-number">{t("Číslo zmluvy")}</label>
              <input id="k-number" className={pole} value={forma.number} onChange={nastav("number")} />
            </div>
            <div>
              <label className={popis} htmlFor="k-start">{t("Začiatok *")}</label>
              <input id="k-start" type="date" className={pole} value={forma.start_date} onChange={nastav("start_date")} required />
            </div>
            <div>
              <label className={popis} htmlFor="k-end">{t("Koniec (prázdne = na dobu neurčitú)")}</label>
              <input id="k-end" type="date" className={pole} value={forma.end_date} onChange={nastav("end_date")} />
            </div>
            <div>
              <label className={popis} htmlFor="k-prob">{t("Koniec skúšobnej doby")}</label>
              <input id="k-prob" type="date" className={pole} value={forma.probation_end} onChange={nastav("probation_end")} />
            </div>
            <div>
              <label className={popis} htmlFor="k-signed">{t("Podpísaná dňa")}</label>
              <input id="k-signed" type="date" className={pole} value={forma.signed_at} onChange={nastav("signed_at")} />
            </div>
            <div>
              <label className={popis} htmlFor="k-pos">{t("Pracovné zaradenie")}</label>
              <input id="k-pos" className={pole} value={forma.position} onChange={nastav("position")} />
            </div>
            <div>
              <label className={popis} htmlFor="k-work">{t("Miesto výkonu práce")}</label>
              <input id="k-work" className={pole} value={forma.workplace} onChange={nastav("workplace")} />
            </div>
            <div>
              <label className={popis} htmlFor="k-hours">{t("Týždenný pracovný čas (hod.)")}</label>
              <input id="k-hours" inputMode="decimal" className={pole} value={forma.weekly_hours} onChange={nastav("weekly_hours")} />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className={popis} htmlFor="k-salary">
                  {t("Mzda / odmena ({mena})", { mena: mena.symbol })}
                </label>
                <input id="k-salary" inputMode="decimal" className={pole} value={forma.salary} onChange={nastav("salary")} />
              </div>
              <div>
                <label className={popis} htmlFor="k-period">{t("Za")}</label>
                <select id="k-period" className={pole} value={forma.salary_period} onChange={nastav("salary_period")}>
                  <option value="mesacne">{t("mesiac")}</option>
                  <option value="hodinovo">{t("hodinu")}</option>
                  <option value="odmena">{t("prácu")}</option>
                </select>
              </div>
            </div>
            <div>
              <label className={popis} htmlFor="k-status">{t("Stav")}</label>
              <select id="k-status" className={pole} value={forma.status} onChange={nastav("status")}>
                <option value="active">{t("Platná")}</option>
                <option value="draft">{t("zamestnanec::Návrh")}</option>
                <option value="ended">{t("Ukončená")}</option>
              </select>
            </div>
          </div>
          {krajina === "CZ" && <UpozorneniaZmluvyCz forma={forma} />}
          <div className="mt-4 flex gap-2">
            <button type="submit" className={tlacidlo}>
              {t("Uložiť zmluvu")}
            </button>
            <button type="button" className={tlacidloObrys} onClick={() => setForma(null)}>
              {t("Zrušiť")}
            </button>
          </div>
        </form>
      )}

      {detail.zmluvy.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("Zatiaľ žiadna zmluva.")}</p>
      ) : (
        <ul className="space-y-2">
          {detail.zmluvy.map((k) => {
            // Klik na zmluvu otvorí jej úpravu (to isté čo „Upraviť“).
            const kp = klik(null, { naKlik: () => upravZmluvu(k), klavesnica: false });
            return (
              <li
                key={k.id}
                {...kp}
                className={cn(kp.className, "rounded-xl border border-border bg-card p-4 text-sm sm:px-5")}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-semibold">
                      {t(nazovZmluvy(k.kind, krajina))}{" "}
                      {k.number ? (
                        <Kopirovatelne hodnota={k.number} popis={t("Číslo zmluvy")}>
                          {t("č. {cislo}", { cislo: k.number })}
                        </Kopirovatelne>
                      ) : (
                        ""
                      )}
                    </div>
                    <div className="mt-0.5 tabular-nums text-muted-foreground">
                      {datumSk(k.start_date)} – {k.end_date ? datumSk(k.end_date) : t("na dobu neurčitú")}
                      {k.probation_end
                        ? ` · ${t("skúšobná doba do {datum}", { datum: datumSk(k.probation_end) })}`
                        : ""}
                      {k.status !== "active"
                        ? ` · ${k.status === "draft" ? t("návrh") : t("ukončená")}`
                        : ""}
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      className={tlacidloObrys}
                      onClick={() => upravZmluvu(k)}
                    >
                      {t("Upraviť")}
                    </button>
                    <button
                      type="button"
                      aria-label={t("Zmazať zmluvu")}
                      className={`${tlacidloObrys} text-destructive`}
                      onClick={async () => {
                        if (!(await potvrd(t("Zmazať túto zmluvu?")))) return;
                        try {
                          await zmaz({ data: { company_id: cid, id: k.id, tabulka: "employee_contracts" } });
                          obnov();
                        } catch (err: any) {
                          toast.error(err?.message ?? t("Zmluvu sa nepodarilo zmazať."));
                        }
                      }}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/** Čo hovorí český Zákoník práce k vyplnenej zmluve — neblokuje uloženie. */
function UpozorneniaZmluvyCz({ forma }: { forma: ReturnType<typeof prazdnaZmluva> }) {
  const { t } = useT();
  const upozornenia = kontrolaZmluvyCz(forma);
  if (upozornenia.length === 0) return null;
  return (
    <ul className="mt-4 space-y-1" aria-label={t("Upozornenia k zmluve")}>
      {upozornenia.map((u) => (
        <li
          key={u.text}
          className={`rounded-md border px-3 py-2 text-xs ${
            u.zavaznost === "warning"
              ? "border-warning/30 bg-warning/10 text-warning"
              : "border-border bg-muted/40 text-muted-foreground"
          }`}
        >
          {t(u.text, u.params)}
        </li>
      ))}
    </ul>
  );
}

/* ── Dokumenty ──────────────────────────────────────────────────────────── */

function Dokumenty({ cid, detail, obnov }: Vlastnosti) {
  const { t } = useT();
  const menaFirmy = useMenaFirmy();
  const krajina = krajinaZamestnancov(useKrajinaDane());
  const vyrob = useServerFn(vyrobDokument);
  const pridaj = useServerFn(pridajDokument);
  const odkaz = useServerFn(odkazNaDokument);
  const zmaz = useServerFn(zmazDokument);
  const klik = useKlikNaRiadok();
  async function otvorDokument(id: string) {
    try {
      const { url } = await odkaz({ data: { company_id: cid, id } });
      window.open(url, "_blank", "noopener");
    } catch (err: any) {
      toast.error(err?.message ?? t("Dokument sa nepodarilo otvoriť."));
    }
  }
  const [sablona, setSablona] = useState<KlucSablony>("pracovna_zmluva");
  const [zmluva, setZmluva] = useState<string>(detail.zmluvy[0]?.id ?? "");
  const [doplnky, setDoplnky] = useState<Record<string, string>>({});
  const [pracuje, setPracuje] = useState(false);

  async function vyrobit() {
    setPracuje(true);
    try {
      await vyrob({
        data: { company_id: cid, employee_id: detail.zamestnanec.id, key: sablona, contract_id: zmluva || null, doplnky },
      });
      toast.success(t("Dokument je vyrobený."));
      setDoplnky({});
      obnov();
    } catch (err: any) {
      toast.error(err?.message ?? t("Dokument sa nepodarilo vyrobiť."));
    } finally {
      setPracuje(false);
    }
  }

  async function nahrat(subor: File) {
    setPracuje(true);
    try {
      const bezpecne = subor.name.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9._-]+/g, "_");
      const cesta = `${cid}/${detail.zamestnanec.id}/${crypto.randomUUID()}-${bezpecne}`;
      const { error } = await supabase.storage.from("employee-docs").upload(cesta, subor, { contentType: subor.type || undefined });
      if (error) throw new Error(error.message);
      await pridaj({
        data: {
          company_id: cid,
          employee_id: detail.zamestnanec.id,
          title: subor.name,
          file_path: cesta,
          file_mime: subor.type || null,
          file_size: subor.size,
        },
      });
      toast.success(t("Dokument je nahratý."));
      obnov();
    } catch (err: any) {
      toast.error(err?.message ?? t("Dokument sa nepodarilo nahrať."));
    } finally {
      setPracuje(false);
    }
  }

  return (
    <div className="max-w-3xl space-y-4">
      <section className="rounded-xl border border-border bg-card p-4 sm:p-5">
        <h3 className="mb-3 text-sm font-semibold">{t("Vyrobiť zo šablóny")}</h3>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className={popis} htmlFor="d-sab">{t("Šablóna")}</label>
            <select id="d-sab" className={pole} value={sablona} onChange={(e) => setSablona(e.target.value as KlucSablony)}>
              {kluceSablon(krajina).map((k) => (
                <option key={k} value={k}>
                  {t(nazovSablony(k, krajina))}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={popis} htmlFor="d-zml">{t("Podľa zmluvy")}</label>
            <select id="d-zml" className={pole} value={zmluva} onChange={(e) => setZmluva(e.target.value)}>
              <option value="">{t("— bez zmluvy —")}</option>
              {detail.zmluvy.map((k) => (
                <option key={k.id} value={k.id}>
                  {t("{druh} od {datum}", {
                    druh: t(nazovZmluvy(k.kind, krajina)),
                    datum: datumSk(k.start_date),
                  })}
                </option>
              ))}
            </select>
          </div>
          {(DOPLNKY_SABLONY[sablona] ?? []).map((d) => (
            <div key={d.token}>
              <label className={popis} htmlFor={`d-${d.token}`}>
                {t(d.popis, { mena: menaFirmy.symbol })}
              </label>
              <input
                id={`d-${d.token}`}
                className={pole}
                value={doplnky[d.token] ?? ""}
                onChange={(e) => setDoplnky((x) => ({ ...x, [d.token]: e.target.value }))}
              />
            </div>
          ))}
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button type="button" className={tlacidlo} onClick={vyrobit} disabled={pracuje}>
            <FileText className="h-4 w-4" /> {pracuje ? t("Pracujem…") : t("Vyrobiť PDF")}
          </button>
          <Link to="/zamestnanci/sablony" className="text-xs font-medium text-primary underline-offset-2 hover:underline">
            {t("Upraviť šablóny")}
          </Link>
        </div>
      </section>

      <section className="rounded-xl border border-border bg-card p-4 sm:p-5">
        <h3 className="mb-3 text-sm font-semibold">{t("Nahrať vlastný dokument")}</h3>
        <label className={`${tlacidloObrys} cursor-pointer`}>
          <Upload className="h-4 w-4" /> {t("Vybrať súbor")}
          <input
            type="file"
            className="sr-only"
            disabled={pracuje}
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) void nahrat(f);
            }}
          />
        </label>
      </section>

      {detail.dokumenty.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("Zatiaľ žiadne dokumenty.")}</p>
      ) : (
        <ul className="divide-y divide-border rounded-xl border border-border bg-card">
          {detail.dokumenty.map((d) => {
            // Klik na riadok dokumentu ho otvorí (to isté čo „Otvoriť“).
            const kp = klik(null, { naKlik: () => void otvorDokument(d.id), klavesnica: false });
            return (
              <li
                key={d.id}
                {...kp}
                className={cn(kp.className, "flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm")}
              >
                <div className="min-w-0">
                  <div className="truncate font-semibold">{d.title}</div>
                  <div className="text-xs tabular-nums text-muted-foreground">{datumSk(d.created_at)}</div>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    className={tlacidloObrys}
                    onClick={() => void otvorDokument(d.id)}
                  >
                    {t("Otvoriť")}
                  </button>
                  <button
                    type="button"
                    aria-label={t("Zmazať dokument")}
                    className={`${tlacidloObrys} text-destructive`}
                    onClick={async () => {
                      if (!(await potvrd(t("Zmazať dokument „{nazov}“?", { nazov: d.title })))) return;
                      try {
                        await zmaz({ data: { company_id: cid, id: d.id } });
                        obnov();
                      } catch (err: any) {
                        toast.error(err?.message ?? t("Dokument sa nepodarilo zmazať."));
                      }
                    }}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/* ── Neprítomnosti ──────────────────────────────────────────────────────── */

function Nepritomnosti({ cid, detail, obnov }: Vlastnosti) {
  const { t } = useT();
  const uloz = useServerFn(ulozNepritomnost);
  const zmaz = useServerFn(zmazZaznam);
  const [forma, setForma] = useState({ kind: "dovolenka" as DruhNepritomnosti, date_from: "", date_to: "", days: "", note: "" });

  async function ulozit(e: React.FormEvent) {
    e.preventDefault();
    try {
      await uloz({
        data: {
          company_id: cid,
          employee_id: detail.zamestnanec.id,
          ...forma,
          date_to: forma.date_to || forma.date_from,
        },
      });
      toast.success(t("Neprítomnosť je zapísaná."));
      setForma({ kind: forma.kind, date_from: "", date_to: "", days: "", note: "" });
      obnov();
    } catch (err: any) {
      toast.error(err?.message ?? t("Neprítomnosť sa nepodarilo zapísať."));
    }
  }

  return (
    <div className="max-w-3xl space-y-4">
      <form onSubmit={ulozit} className="rounded-xl border border-border bg-card p-4 sm:p-5">
        <div className="grid gap-4 sm:grid-cols-4">
          <div>
            <label className={popis} htmlFor="n-kind">{t("Druh")}</label>
            <select id="n-kind" className={pole} value={forma.kind} onChange={(e) => setForma({ ...forma, kind: e.target.value as DruhNepritomnosti })}>
              {Object.entries(DRUH_NEPRITOMNOSTI).map(([k, v]) => (
                <option key={k} value={k}>
                  {t(v)}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={popis} htmlFor="n-od">{t("Od *")}</label>
            <input id="n-od" type="date" required className={pole} value={forma.date_from} onChange={(e) => setForma({ ...forma, date_from: e.target.value })} />
          </div>
          <div>
            <label className={popis} htmlFor="n-do">{t("Do")}</label>
            <input id="n-do" type="date" className={pole} value={forma.date_to} onChange={(e) => setForma({ ...forma, date_to: e.target.value })} />
          </div>
          <div>
            <label className={popis} htmlFor="n-dni">{t("Pracovných dní")}</label>
            <input id="n-dni" inputMode="decimal" className={pole} value={forma.days} onChange={(e) => setForma({ ...forma, days: e.target.value })} />
          </div>
          <div className="sm:col-span-4">
            <label className={popis} htmlFor="n-note">{t("Poznámka")}</label>
            <input id="n-note" className={pole} value={forma.note} onChange={(e) => setForma({ ...forma, note: e.target.value })} />
          </div>
        </div>
        <button type="submit" className={`${tlacidlo} mt-4`}>
          {t("Zapísať neprítomnosť")}
        </button>
      </form>

      {detail.nepritomnosti.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("Žiadna zapísaná neprítomnosť.")}</p>
      ) : (
        <ul className="divide-y divide-border rounded-xl border border-border bg-card">
          {detail.nepritomnosti.map((n) => (
            <li key={n.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
              <div>
                <span className="font-semibold">
                  {t(DRUH_NEPRITOMNOSTI[n.kind as DruhNepritomnosti] ?? n.kind)}
                </span>{" "}
                <span className="text-muted-foreground">
                  {datumSk(n.date_from)}
                  {n.date_to !== n.date_from ? ` – ${datumSk(n.date_to)}` : ""}
                  {n.days != null
                    ? ` · ${t("{n} dní", { n: String(n.days).replace(".", ",") })}`
                    : ""}
                  {n.note ? ` · ${n.note}` : ""}
                </span>
              </div>
              <button
                type="button"
                aria-label={t("Zmazať neprítomnosť")}
                className={`${tlacidloObrys} text-destructive`}
                onClick={async () => {
                  if (!(await potvrd(t("Zmazať neprítomnosť?")))) return;
                  try {
                    await zmaz({ data: { company_id: cid, id: n.id, tabulka: "employee_absences" } });
                    obnov();
                  } catch (err: any) {
                    toast.error(err?.message ?? t("Nepodarilo sa zmazať."));
                  }
                }}
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/* ── Dochádzka ──────────────────────────────────────────────────────────── */

function tentoMesiac(): string {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Bratislava" }).format(new Date()).slice(0, 7);
}

function DochadzkaZalozka({ cid, employeeId }: { cid: string; employeeId: string }) {
  const { t } = useT();
  const nacitajMesiac = useServerFn(listDochadzky);
  const uloz = useServerFn(ulozDochadzku);
  const zmaz = useServerFn(zmazZaznam);
  const [mesiac, setMesiac] = useState(tentoMesiac);
  const [zaznamy, setZaznamy] = useState<any[]>([]);
  const [forma, setForma] = useState({ work_date: "", time_from: "08:00", time_to: "16:30", break_minutes: "30", hours: "", kind: "praca" as DruhDochadzky, note: "" });

  const nacitaj = useCallback(() => {
    nacitajMesiac({ data: { company_id: cid, employee_id: employeeId, mesiac } })
      .then((d: any) => setZaznamy(d ?? []))
      .catch((e: any) => toast.error(e?.message ?? t("Dochádzku sa nepodarilo načítať.")));
  }, [nacitajMesiac, cid, employeeId, mesiac]);
  useEffect(nacitaj, [nacitaj]);

  const spolu = useMemo(() => zaznamy.reduce((s, z) => s + hodinyZaznamu(z), 0), [zaznamy]);

  async function ulozit(e: React.FormEvent) {
    e.preventDefault();
    try {
      await uloz({
        data: {
          company_id: cid,
          employee_id: employeeId,
          ...forma,
          break_minutes: Number(forma.break_minutes || 0),
        },
      });
      setForma({ ...forma, work_date: "", note: "" });
      nacitaj();
    } catch (err: any) {
      toast.error(err?.message ?? t("Záznam sa nepodarilo uložiť."));
    }
  }

  return (
    <div className="max-w-3xl space-y-4">
      <form onSubmit={ulozit} className="rounded-xl border border-border bg-card p-4 sm:p-5">
        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label className={popis} htmlFor="a-den">{t("Deň *")}</label>
            <input id="a-den" type="date" required className={pole} value={forma.work_date} onChange={(e) => setForma({ ...forma, work_date: e.target.value })} />
          </div>
          <div>
            <label className={popis} htmlFor="a-od">{t("Príchod")}</label>
            <input id="a-od" type="time" className={pole} value={forma.time_from} onChange={(e) => setForma({ ...forma, time_from: e.target.value })} />
          </div>
          <div>
            <label className={popis} htmlFor="a-do">{t("Odchod")}</label>
            <input id="a-do" type="time" className={pole} value={forma.time_to} onChange={(e) => setForma({ ...forma, time_to: e.target.value })} />
          </div>
          <div>
            <label className={popis} htmlFor="a-pr">{t("Prestávka (min.)")}</label>
            <input id="a-pr" inputMode="numeric" className={pole} value={forma.break_minutes} onChange={(e) => setForma({ ...forma, break_minutes: e.target.value })} />
          </div>
          <div>
            <label className={popis} htmlFor="a-hod">{t("Alebo hodín spolu")}</label>
            <input id="a-hod" inputMode="decimal" className={pole} value={forma.hours} onChange={(e) => setForma({ ...forma, hours: e.target.value })} />
          </div>
          <div>
            <label className={popis} htmlFor="a-kind">{t("Druh")}</label>
            <select id="a-kind" className={pole} value={forma.kind} onChange={(e) => setForma({ ...forma, kind: e.target.value as DruhDochadzky })}>
              {Object.entries(DRUH_DOCHADZKY).map(([k, v]) => (
                <option key={k} value={k}>
                  {t(v)}
                </option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-3">
            <label className={popis} htmlFor="a-note">{t("Poznámka")}</label>
            <input id="a-note" className={pole} value={forma.note} onChange={(e) => setForma({ ...forma, note: e.target.value })} />
          </div>
        </div>
        <button type="submit" className={`${tlacidlo} mt-4`}>
          {t("Zapísať deň")}
        </button>
      </form>

      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <label className={popis} htmlFor="a-mesiac">{t("Mesiac")}</label>
          <input id="a-mesiac" type="month" className={pole} value={mesiac} onChange={(e) => e.target.value && setMesiac(e.target.value)} />
        </div>
        <div className="text-sm">
          {t("Spolu")} <strong className="tabular-nums">{String(Math.round(spolu * 100) / 100).replace(".", ",")} h</strong>{" "}
          {t("za {n} dní", { n: new Set(zaznamy.map((z) => z.work_date)).size })}
        </div>
      </div>

      {zaznamy.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("V tomto mesiaci nie je zapísaná dochádzka.")}</p>
      ) : (
        <ul className="divide-y divide-border rounded-xl border border-border bg-card">
          {zaznamy.map((z) => (
            <li key={z.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
              <div>
                <span className="font-semibold tabular-nums">{datumSk(z.work_date)}</span>{" "}
                <span className="text-muted-foreground">
                  {z.time_from && z.time_to ? `${z.time_from.slice(0, 5)}–${z.time_to.slice(0, 5)}` : ""}
                  {z.break_minutes
                    ? ` · ${t("prestávka {n} min.", { n: z.break_minutes })}`
                    : ""}{" "}
                  · {String(hodinyZaznamu(z)).replace(".", ",")} h ·{" "}
                  {t(DRUH_DOCHADZKY[z.kind as DruhDochadzky] ?? z.kind)}
                  {z.note ? ` · ${z.note}` : ""}
                </span>
              </div>
              <button
                type="button"
                aria-label={t("Zmazať záznam dochádzky")}
                className={`${tlacidloObrys} text-destructive`}
                onClick={async () => {
                  if (!(await potvrd(t("Zmazať záznam dochádzky?")))) return;
                  try {
                    await zmaz({ data: { company_id: cid, id: z.id, tabulka: "employee_attendance" } });
                    nacitaj();
                  } catch (err: any) {
                    toast.error(err?.message ?? t("Nepodarilo sa zmazať."));
                  }
                }}
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
