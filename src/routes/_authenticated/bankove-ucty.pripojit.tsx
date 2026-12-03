import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useServerFn } from "@tanstack/react-start";
import { PageHeader, PageBody } from "@/components/faktero/AppShell";
import { getActiveCompanyId } from "@/lib/faktero/active-company";
import { startBankConnect, listBankData, renewBankConsent } from "@/lib/faktero/tatrabanka.functions";
import {
  zacniRevolut,
  ulozClientIdRevolut,
  stavRevolut,
  synchronizujRevolutUcty,
  synchronizujRevolutPohyby,
} from "@/lib/faktero/revolut.functions";
import {
  zacniWallester,
  dokonciWallester,
  stavWallester,
  synchronizujWallesterUcty,
  synchronizujWallesterPohyby,
} from "@/lib/faktero/wallester.functions";
import {
  pripojWise,
  stavWise,
  synchronizujWiseUcty,
  synchronizujWisePohyby,
} from "@/lib/faktero/wise.functions";
import { pripojFio, stavFio, synchronizujFio, odpojFio } from "@/lib/faktero/fio.functions";
import { useKrajinaDane } from "@/lib/faktero/krajina-firmy";
import { toast } from "sonner";
import { useT } from "@/lib/i18n/useT";
import { potvrd } from "@/lib/potvrdenie";
import { useClenstvoFirmy, useJeAdminFirmy } from "@/lib/faktero/use-opravnenia";
import { TEXT_BANKU_SPRAVUJE } from "@/lib/faktero/banka-ui";
import { preloz, lokalJazyka } from "@/lib/i18n/jazyk";
import {
  SCHOPNOSTI,
  bankaPodlaKodu,
  kodZoSearch,
  poradieBank,
  type BankaNaVyber,
  type Hodnota,
  type KodBanky,
  type Sposob,
} from "@/lib/faktero/pripojit-banku";
import { cn } from "@/lib/utils";
import {
  Building2,
  ExternalLink,
  Wallet,
  Download,
  CreditCard,
  Landmark,
  Mail,
  CircleCheck,
  CircleX,
  CircleMinus,
  ShieldCheck,
  TriangleAlert,
} from "lucide-react";

export const Route = createFileRoute("/_authenticated/bankove-ucty/pripojit")({
  head: ({ match }) => ({ meta: [{ title: preloz(match.context.jazyk ?? "sk", "Pripojiť banku — Faktero") }] }),
  // Vybraná banka je v adrese — odkaz „Pripojiť cez Tatra banku“ pri účte ju predvyberie.
  validateSearch: (s: Record<string, unknown>): { banka?: KodBanky } => ({
    banka: kodZoSearch(s.banka),
  }),
  component: ConnectPage,
});

function ConnectPage() {
  const { t } = useT();
  const startFn = useServerFn(startBankConnect);
  const listFn = useServerFn(listBankData);
  const renewFn = useServerFn(renewBankConsent);
  // Českej firme je Fio najbližšia banka — ide hneď na začiatok výberu.
  const ceska = useKrajinaDane() === "CZ";
  const [busy, setBusy] = useState(false);
  // Pripojiť banku smie len majiteľ/administrátor — ostatným vysvetlenie namiesto tlačidiel.
  const jeAdmin = useJeAdminFirmy();
  const clenstvo = useClenstvoFirmy();
  const { banka } = Route.useSearch();
  const navigate = Route.useNavigate();
  const vybrana = bankaPodlaKodu(banka);
  const odporucaniaRef = useRef<HTMLDivElement>(null);
  const posunut = useRef(false);
  /*
    Pripojenie Tatra banky, ktoré firma už má. Účet z inej banky cez
    multibanking sa vtedy nepripája nanovo (vzniklo by druhé pripojenie
    a s ním druhá kópia všetkých účtov), ale obnovou súhlasu na tom istom.
  */
  const [tbPripojenie, setTbPripojenie] = useState<string | null>(null);

  useEffect(() => {
    const cid = getActiveCompanyId();
    if (!cid || !jeAdmin) return;
    listFn({ data: { company_id: cid } })
      .then((r: any) => {
        const tb = (r?.connections ?? []).find(
          (c: any) => c.provider === "tatrabanka" && c.status === "connected",
        );
        setTbPripojenie(tb?.id ?? null);
      })
      .catch(() => setTbPripojenie(null));
  }, [listFn, jeAdmin]);

  // Po kliknutí na banku posunúť na odporúčania — na mobile sú pod mriežkou mimo obrazovky.
  useEffect(() => {
    if (!posunut.current || !vybrana) return;
    posunut.current = false;
    odporucaniaRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [vybrana]);

  function vyber(kod: KodBanky) {
    posunut.current = true;
    navigate({ search: { banka: kod }, replace: true, resetScroll: false });
  }

  async function connect() {
    const cid = getActiveCompanyId();
    if (!cid) return;
    setBusy(true);
    try {
      const r = await startFn({ data: { company_id: cid } });
      // Break out of the Lovable preview iframe — TB sandbox blocks framing.
      const top = window.top ?? window;
      try {
        top.location.href = r.authorize_url;
      } catch {
        window.open(r.authorize_url, "_blank", "noopener");
        setBusy(false);
      }
    } catch (e: any) {
      setBusy(false);
      if (e?.message === "not_configured") {
        toast.error(t("Chýbajú TB_CLIENT_ID alebo TB_CLIENT_SECRET."));
      } else {
        toast.error(e?.message ?? t("Chyba pri spustení OAuth"));
      }
    }
  }

  /** Rovnaké ako „Obnoviť súhlas“ na /bankove-ucty — dáta ostanú. */
  async function obnovSuhlas() {
    const cid = getActiveCompanyId();
    if (!cid || !tbPripojenie) return;
    setBusy(true);
    try {
      const { authorize_url } = await renewFn({ data: { company_id: cid, connection_id: tbPripojenie } });
      window.location.href = authorize_url;
    } catch (e: any) {
      toast.error(e?.message ?? t("Obnovu súhlasu sa nepodarilo spustiť"));
      setBusy(false);
    }
  }

  function volba(sposob: Sposob, b: BankaNaVyber): ReactNode {
    const nazov = b.prekladat ? null : b.nazov;
    switch (sposob) {
      case "tb-api":
        return <TatraBankaKarta busy={busy} connect={connect} maTb={Boolean(tbPripojenie)} />;
      case "tb-multibanking":
        return (
          <MultibankingKarta
            nazovBanky={nazov}
            busy={busy}
            connect={connect}
            maTb={Boolean(tbPripojenie)}
            obnovSuhlas={obnovSuhlas}
          />
        );
      case "fio":
        return <FioPripojenie />;
      case "wise":
        return <WisePripojenie />;
      case "revolut":
        return <RevolutPripojenie />;
      case "wallester":
        return <WallesterPripojenie />;
      case "email":
        return (
          <EmailKarta
            multibanking={b.sposoby.includes("tb-multibanking")}
            hlavna={b.sposoby[0] === "email"}
          />
        );
    }
  }

  return (
    <>
      <PageHeader
        title={t("Pripojiť banku")}
        description={t("Vyberte banku, v ktorej máte účet — ukážeme, ako ju pripojiť a čo z nej bude chodiť.")}
      />
      <PageBody>
        {clenstvo.nacitane && !jeAdmin ? (
          <div
            className="mx-auto max-w-xl rounded-xl border border-border bg-card p-6 text-sm"
            data-testid="banku-spravuje"
          >
            <p>{t(TEXT_BANKU_SPRAVUJE)}</p>
            <Link to="/bankove-ucty" className="mt-3 inline-block text-primary underline underline-offset-2">
              {t("Späť na bankové účty")}
            </Link>
          </div>
        ) : (
          <div className="mx-auto max-w-5xl">
            <section aria-labelledby="vyber-banky">
              <h2 id="vyber-banky" className="text-base font-semibold">
                {t("V ktorej banke máte účet?")}
              </h2>
              <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5" data-testid="vyber-banky">
                {poradieBank(ceska).map((b) => {
                  const zvolena = b.kod === banka;
                  return (
                    <button
                      key={b.kod}
                      type="button"
                      aria-pressed={zvolena}
                      onClick={() => vyber(b.kod)}
                      data-banka={b.kod}
                      className={cn(
                        "flex min-w-0 items-center gap-2.5 rounded-lg border bg-card p-2.5 text-left transition-colors hover:border-primary/50 hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
                        zvolena ? "border-primary bg-primary/5 ring-1 ring-primary" : "border-border",
                      )}
                    >
                      <span
                        aria-hidden
                        className="grid h-9 w-9 shrink-0 place-items-center rounded-md text-[11px] font-bold tracking-tight text-white"
                        style={{ backgroundColor: b.farba }}
                      >
                        {b.skratka}
                      </span>
                      <span className="min-w-0">
                        <span className="block text-sm font-semibold leading-tight [overflow-wrap:anywhere]">
                          {b.prekladat ? t(b.nazov) : b.nazov}
                        </span>
                        {b.popis ? (
                          <span className="mt-0.5 block line-clamp-2 text-xs leading-tight text-muted-foreground">{b.popis}</span>
                        ) : null}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>

            <div ref={odporucaniaRef} className="scroll-mt-4">
              {vybrana ? (
                <section aria-labelledby="ako-pripojit" className="mt-8">
                  <h2 id="ako-pripojit" className="text-base font-semibold">
                    {vybrana.prekladat
                      ? t(vybrana.kod === "cz" ? "Ako pripojiť českú banku" : "Ako pripojiť inú banku")
                      : t("Ako pripojiť {banka}", { banka: vybrana.nazov })}
                  </h2>
                  <div className="mt-3 space-y-6">
                    <Volba sposob={vybrana.sposoby[0]!} odporucana>
                      {volba(vybrana.sposoby[0]!, vybrana)}
                    </Volba>
                    {vybrana.sposoby.slice(1).map((s) => (
                      <Volba key={s} sposob={s}>
                        {volba(s, vybrana)}
                      </Volba>
                    ))}
                  </div>
                </section>
              ) : (
                <p className="mt-6 rounded-lg border border-dashed border-border p-4 text-sm text-muted-foreground">
                  {t("Kliknite na svoju banku. Ukážeme odporúčaný spôsob pripojenia a čo z banky bude chodiť — pohyby, zostatok a výpisy.")}
                </p>
              )}
            </div>
          </div>
        )}
      </PageBody>
    </>
  );
}

/** Jedna možnosť pripojenia: štítok, čo prinesie, a pod tým samotný panel. */
function Volba({
  sposob,
  odporucana = false,
  children,
}: {
  sposob: Sposob;
  odporucana?: boolean;
  children: ReactNode;
}) {
  const { t } = useT();
  return (
    <div data-volba={sposob} data-odporucana={odporucana || undefined}>
      <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1.5">
        {odporucana ? (
          <span className="stav stav-uspech">{t("Odporúčané")}</span>
        ) : (
          <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {t("Ďalšia možnosť")}
          </span>
        )}
        <SchopnostiRiadok sposob={sposob} />
      </div>
      {children}
    </div>
  );
}

/** Pohyby / Zostatok / Výpisy od banky — ✓, ✗ alebo „len niekedy“. */
function SchopnostiRiadok({ sposob }: { sposob: Sposob }) {
  const { t } = useT();
  const s = SCHOPNOSTI[sposob];
  const polozky: Array<{ text: string; hodnota: Hodnota; poznamka?: string }> = [
    { text: t("Pohyby"), hodnota: s.pohyby },
    {
      text: t("Zostatok"),
      hodnota: s.zostatok,
      poznamka: s.zostatok === "cast" ? t("len ak ho banka uvedie v e-maile") : undefined,
    },
    {
      text: t("Výpisy od banky"),
      hodnota: s.vypisyOdBanky,
      poznamka: !s.vypisyOdBanky && s.vypisZostaviFaktero ? t("výpis zostaví Faktero") : undefined,
    },
  ];
  return (
    <ul className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
      {polozky.map((p) => (
        <li key={p.text} className="inline-flex items-center gap-1">
          {p.hodnota === true ? (
            <CircleCheck aria-hidden className="h-4 w-4 shrink-0 text-[color:var(--stav-uspech-bod)]" />
          ) : p.hodnota === "cast" ? (
            <CircleMinus aria-hidden className="h-4 w-4 shrink-0 text-warning" />
          ) : (
            <CircleX aria-hidden className="h-4 w-4 shrink-0 text-[color:var(--stav-chyba-bod)]" />
          )}
          <span className={cn("font-medium", p.hodnota === false && "text-muted-foreground")}>{p.text}</span>
          <span className="sr-only">
            {": "}
            {p.hodnota === true ? t("áno") : p.hodnota === "cast" ? t("čiastočne") : t("nie")}
          </span>
          {p.poznamka ? <span className="text-muted-foreground">({p.poznamka})</span> : null}
        </li>
      ))}
    </ul>
  );
}

/** Tatra banka cez Premium API — panel ako doteraz. */
function TatraBankaKarta({ busy, connect, maTb }: { busy: boolean; connect: () => void; maTb: boolean }) {
  const { t } = useT();
  return (
    <div className="min-w-0 rounded-xl border border-primary/25 bg-primary/5 p-5 sm:p-6">
      <div className="flex items-center gap-3">
        <div className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-primary text-primary-foreground">
          <Building2 className="h-6 w-6" />
        </div>
        <div>
          <h3 className="text-lg font-semibold">
            Tatra banka <span className="font-normal text-muted-foreground">{t("a ďalšie")}</span>
          </h3>
          <p className="text-sm text-muted-foreground">
            {t("Premium API. Cez multibanking aj účty vedené v iných bankách.")}
          </p>
        </div>
      </div>
      <ul className="mt-6 space-y-2 text-sm text-foreground/80">
        <li>• {t("Načítanie zoznamu účtov a aktuálnych zostatkov")}</li>
        <li>• {t("Načítanie pohybov až 13 mesiacov dozadu")}</li>
        <li>• {t("Automatické párovanie platieb s faktúrami")}</li>
        <li>• {t("Úhrada prijatých faktúr z účtu v Tatra banke — každú platbu potvrdíte v banke")}</li>
      </ul>
      {maTb && (
        <p className="mt-4 rounded-lg border border-border bg-card p-3 text-sm">
          {t("Tatra banku už máte pripojenú. Ďalší účet (aj z multibankingu) pridáte tlačidlom Obnoviť súhlas pri Tatra banke v Bankových účtoch — dáta ostanú.")}{" "}
          <Link to="/bankove-ucty" className="font-semibold text-primary underline underline-offset-2">
            {t("Bankové účty")}
          </Link>
        </p>
      )}
      <button
        onClick={connect}
        disabled={busy}
        className="mt-6 inline-flex h-10 items-center gap-2 rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:opacity-50"
      >
        <ExternalLink className="h-4 w-4" />
        {busy ? t("Presmerovanie…") : t("Pripojiť cez Tatra banku")}
      </button>
      <p className="mt-3 text-xs text-muted-foreground">
        {t("Po pripojení vás presmerujeme späť do Faktera. Prístupové tokeny sa ukladajú bezpečne na serveri a nikdy nie sú dostupné v prehliadači.")}
      </p>
    </div>
  );
}

/**
 * Iná slovenská banka cez multibanking Tatra banky.
 *
 * Účet z inej banky sa najprv pridá do multibankingu v internetbankingu TB;
 * Premium API ho potom vráti spolu s účtami v TB (pohyby aj zostatok). Výpis
 * pre neho TB nevydá (`PRODUCT_UNKNOWN`) — zostaví ho Faktero z pohybov.
 * Keď firma TB už pripojenú má, nepripája sa druhýkrát (účty by sa
 * zdvojili), ale obnoví sa súhlas na existujúcom pripojení.
 */
function MultibankingKarta({
  nazovBanky,
  busy,
  connect,
  maTb,
  obnovSuhlas,
}: {
  nazovBanky: string | null;
  busy: boolean;
  connect: () => void;
  maTb: boolean;
  obnovSuhlas: () => void;
}) {
  const { t } = useT();
  return (
    <div className="min-w-0 rounded-xl border border-primary/25 bg-primary/5 p-5 sm:p-6">
      <div className="flex items-center gap-3">
        <div className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-primary text-primary-foreground">
          <Building2 className="h-6 w-6" />
        </div>
        <div className="min-w-0">
          <h3 className="text-lg font-semibold">{t("Cez Tatra banku (multibanking)")}</h3>
          <p className="text-sm text-muted-foreground">{t("Potrebujete účet v Tatra banke.")}</p>
        </div>
      </div>
      <p className="mt-4 text-sm text-foreground/80">
        {nazovBanky
          ? t("Účet v {banka} pripojíte cez Tatra banku (multibanking) — potrebujete účet v Tatra banke. Prídu pohyby aj zostatok priamo z banky, až 13 mesiacov dozadu.", { banka: nazovBanky })
          : t("Ak máte vašu banku pridanú v internetbankingu Tatra banky cez One bankingTB (aj viaceré české banky), pripojte ju cez Tatra banku — prídu pohyby aj zostatok priamo z banky.")}
      </p>
      <p className="mt-2 text-xs text-muted-foreground">
        {t("Mesačný výpis zostaví Faktero z pohybov — Tatra banka vydáva výpisy len k účtom vedeným u nej.")}
      </p>
      <ol className="mt-4 space-y-1 text-sm text-foreground/80">
        <li>
          {nazovBanky
            ? t("1. V internetbankingu Tatra banky si pridajte účet z {banka} do multibankingu.", { banka: nazovBanky })
            : t("1. V internetbankingu Tatra banky si pridajte účet z vašej banky do multibankingu.")}
        </li>
        <li>
          {maTb
            ? t("2. Tatra banku už máte pripojenú — kliknite na Obnoviť súhlas a potvrďte ho v Tatra banke. Účet pribudne k ostatným, už stiahnuté pohyby a výpisy ostanú.")
            : t("2. Kliknite na Pripojiť cez Tatra banku a prihláste sa. Účty z multibankingu sa natiahnu spolu s účtami v Tatra banke.")}
        </li>
      </ol>
      {maTb ? (
        <button
          onClick={obnovSuhlas}
          disabled={busy}
          className="mt-5 inline-flex h-10 items-center gap-2 rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:opacity-50"
        >
          <ShieldCheck className="h-4 w-4" />
          {busy ? t("Presmerovanie…") : t("Obnoviť súhlas Tatra banky")}
        </button>
      ) : (
        <button
          onClick={connect}
          disabled={busy}
          className="mt-5 inline-flex h-10 items-center gap-2 rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:opacity-50"
        >
          <ExternalLink className="h-4 w-4" />
          {busy ? t("Presmerovanie…") : t("Pripojiť cez Tatra banku")}
        </button>
      )}
      <p className="mt-3 text-xs text-muted-foreground">
        {t("Ak tento účet už chodí cez e-mailové notifikácie, po pripojení cez Tatra banku ich v banke vypnite — inak bude vo Faktere dvakrát.")}
      </p>
    </div>
  );
}

/** E-mailové notifikácie — pre banky bez API, alebo ako záložná možnosť. */
function EmailKarta({ multibanking, hlavna }: { multibanking: boolean; hlavna: boolean }) {
  const { t } = useT();
  return (
    <div className="min-w-0 rounded-xl border border-border bg-card p-4 sm:p-5">
      <div className="flex items-center gap-3">
        <div className="grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-border bg-muted text-foreground">
          <Mail className="h-5 w-5" />
        </div>
        <h3 className="text-base font-semibold">{t("E-mailové notifikácie")}</h3>
      </div>
      <p className="mt-3 text-sm text-foreground/80">
        {t("V internetbankingu si zapnete posielanie e-mailu o každej platbe na tajnú adresu, ktorú vám Faktero vytvorí. Z každého e-mailu vznikne pohyb na účte a spáruje sa s faktúrou.")}
      </p>
      <div className="mt-3 flex gap-2 rounded-lg border border-warning/40 bg-warning/5 p-3 text-sm" role="note">
        <TriangleAlert aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
        <p>
          {t("Prenášajú len pohyby. Výpisy ani zostatok od banky takto neprídu — Faktero výpis zostaví z pohybov, ale nie je to výpis od banky.")}
          {multibanking
            ? ` ${t("Ak chcete aj zostatok a pohyby priamo z banky, zvoľte pripojenie cez Tatra banku.")}`
            : ""}
        </p>
      </div>
      <Link
        to="/bankove-ucty/notifikacie"
        className={cn(
          "mt-4 inline-flex items-center gap-2 rounded-md text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
          hlavna
            ? "h-10 bg-primary px-4 text-primary-foreground hover:bg-primary-hover"
            : "h-9 border border-input bg-background px-3 hover:bg-accent",
        )}
      >
        <Mail className="h-4 w-4" /> {t("Nastaviť e-mailové notifikácie")}
      </Link>
    </div>
  );
}

/**
 * Verejný kľúč ako súbor.
 *
 * Wise ho pri nahrávaní pýta ako súbor, nie ako text z schránky — bez tohto
 * tlačidla by si ho človek musel sám vložiť do editora a uložiť s príponou
 * `.pem`, čo je presne to miesto, kde sa nastavenie prestane robiť.
 */
function stiahniKluc(pem: string, nazov = "faktero-wise-public-key.pem") {
  const url = URL.createObjectURL(new Blob([pem], { type: "application/x-pem-file" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = nazov;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Bez uvoľnenia by odkaz na obsah ostal v pamäti až do zatvorenia karty.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Pripojenie Fio banky.
 *
 * Token z internetbankingu, jeden na účet — firma s korunovým aj eurovým
 * účtom vloží dva. Pri pripojení sa rovno stiahnu pohyby za 89 dní: Fio
 * pustí ďalšie volanie na ten istý token až o 30 sekúnd.
 */
function FioPripojenie() {
  const { t, jazyk } = useT();
  const loc = lokalJazyka(jazyk);
  const pripoj = useServerFn(pripojFio);
  const stavFn = useServerFn(stavFio);
  const syncFn = useServerFn(synchronizujFio);
  const odpojFn = useServerFn(odpojFio);
  const [token, setToken] = useState("");
  const [ucty, setUcty] = useState<any[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const cid = getActiveCompanyId();

  async function obnov() {
    if (!cid) return;
    try {
      const r: any = await stavFn({ data: { company_id: cid } });
      setUcty(r.ucty ?? []);
    } catch {
      setUcty([]);
    }
  }

  useEffect(() => {
    obnov();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cid]);

  async function sprav(co: string, akcia: () => Promise<any>, hlaska: (r: any) => string) {
    if (!cid) return;
    setBusy(co);
    try {
      const r = await akcia();
      toast.success(hlaska(r));
      await obnov();
    } catch (e: any) {
      toast.error(e?.message ?? t("Nepodarilo sa to."));
    } finally {
      setBusy(null);
    }
  }

  const platny = /^[A-Za-z0-9]{20,128}$/.test(token.trim());

  return (
    <div className="min-w-0 rounded-xl border border-border bg-card p-5 sm:p-6">
      <div className="flex items-center gap-3">
        <div className="grid h-12 w-12 shrink-0 place-items-center rounded-xl border border-border bg-muted text-foreground">
          <Landmark className="h-6 w-6" />
        </div>
        <div>
          <h2 className="text-lg font-semibold">Fio banka</h2>
          <p className="text-sm text-muted-foreground">
            {t("Token z internetbankingu, iba na čítanie. Jeden token = jeden účet.")}
          </p>
        </div>
      </div>

      {ucty.length > 0 && (
        <ul className="mt-6 space-y-2">
          {ucty.map((u) => (
            <li key={u.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-border p-3 text-sm">
              <span className="min-w-0 flex-1">
                <span className="break-all font-semibold">{u.iban ?? u.cislo}</span>
                {u.mena ? ` · ${u.mena}` : ""}
                <span className="block text-xs text-muted-foreground">
                  {u.last_synced_at
                    ? t("Naposledy {cas}", { cas: new Date(u.last_synced_at).toLocaleString(loc) })
                    : t("Ešte nesynchronizované")}
                </span>
              </span>
              <button
                disabled={busy !== null}
                onClick={() =>
                  sprav(
                    `sync-${u.id}`,
                    () => syncFn({ data: { company_id: cid!, connection_id: u.id } }),
                    (r) => t("Nových pohybov: {n}", { n: r.vlozenych }),
                  )
                }
                className="inline-flex h-8 items-center rounded-md border border-input bg-background px-2.5 text-xs font-semibold hover:bg-accent disabled:opacity-50"
              >
                {busy === `sync-${u.id}` ? t("Sťahujem…") : t("Stiahnuť pohyby")}
              </button>
              <button
                disabled={busy !== null}
                onClick={async () => {
                  // Odpojenie vždy až po potvrdení — rovnako ako na /bankove-ucty.
                  if (
                    !(await potvrd(
                      t(
                        "Naozaj odpojiť {nazov}?\n\nZostatky sa prestanú aktualizovať a pripojenie budete musieť nastaviť znova. Už stiahnuté pohyby ostanú.",
                        { nazov: "Fio" },
                      ),
                    ))
                  )
                    return;
                  sprav(
                    `odpoj-${u.id}`,
                    () => odpojFn({ data: { company_id: cid!, connection_id: u.id } }),
                    () => t("Fio účet odpojený. Pohyby ostávajú."),
                  );
                }}
                className="inline-flex h-8 items-center rounded-md border border-destructive/30 bg-background px-2.5 text-xs font-semibold text-destructive hover:bg-destructive/10 disabled:opacity-50"
              >
                {t("Odpojiť")}
              </button>
            </li>
          ))}
        </ul>
      )}

      <ol className="mt-6 space-y-1 text-sm text-foreground/80">
        <li>{t("1. V internetbankingu Fio otvorte Nastavení → API → Přidat nový token.")}</li>
        <li>{t("2. Vyberte účet a oprávnenie „Pouze sledovat účet“, token potvrďte.")}</li>
        <li>{t("3. Token (64 znakov) vložte sem. Pre ďalší účet pridajte ďalší token.")}</li>
      </ol>
      <input
        value={token}
        onChange={(e) => setToken(e.target.value)}
        placeholder={t("Token z Fio internetbankingu")}
        autoComplete="off"
        className="mt-4 w-full rounded-md border border-input bg-background px-3 py-2 font-mono text-sm"
      />
      <button
        disabled={busy !== null || !platny}
        onClick={() =>
          sprav(
            "pripojenie",
            () => pripoj({ data: { company_id: cid!, token: token.trim() } }),
            (r) => {
              setToken("");
              return t("Pripojený {ucet}. Stiahnutých pohybov: {n}.", { ucet: r.iban ?? r.ucet, n: r.vlozenych });
            },
          )
        }
        className="mt-4 inline-flex h-10 items-center gap-2 rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary-hover disabled:opacity-50"
      >
        {busy === "pripojenie" ? t("Overujem token…") : ucty.length ? t("Pripojiť ďalší účet") : t("Pripojiť Fio")}
      </button>
      <p className="mt-3 text-xs text-muted-foreground">
        {t("Bez ďalšej autorizácie vydá Fio pohyby za posledných 90 dní. Ďalej sa sťahujú každú noc automaticky. Overenie neplatného tokenu môže trvať až pol minúty.")}
      </p>
    </div>
  );
}

/**
 * Pripojenie Wise.
 *
 * Iný postup než pri banke: nie presmerovanie a súhlas, ale osobný token —
 * Wise nie je PSD2 poskytovateľ a certifikáty nepoužíva. Druhý krok je ten,
 * ktorý ľudia prehliadnu: **výpisy sú chránené podpisom**, takže kým človek
 * nenahrá verejný kľúč do Wise, zostatky sa načítajú, ale pohyby nie. Preto je
 * kľúč hneď na obrazovke a nie schovaný v nastaveniach.
 */
function WisePripojenie() {
  const { t, jazyk } = useT();
  const loc = lokalJazyka(jazyk);
  const pripoj = useServerFn(pripojWise);
  const stavFn = useServerFn(stavWise);
  const uctyFn = useServerFn(synchronizujWiseUcty);
  const pohybyFn = useServerFn(synchronizujWisePohyby);
  const [token, setToken] = useState("");
  const [stav, setStav] = useState<any>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const cid = getActiveCompanyId();

  useEffect(() => {
    if (!cid) return;
    stavFn({ data: { company_id: cid } })
      .then(setStav)
      .catch(() => setStav(null));
  }, [stavFn, cid]);

  async function sprav(co: string, akcia: () => Promise<any>, hlaska: (r: any) => string) {
    if (!cid) return;
    setBusy(co);
    try {
      const r = await akcia();
      toast.success(hlaska(r));
      setStav(await stavFn({ data: { company_id: cid } }));
    } catch (e: any) {
      toast.error(e?.message ?? t("Nepodarilo sa to."));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="min-w-0 rounded-xl border border-border bg-card p-5 sm:p-6">
      <div className="flex items-center gap-3">
        <div className="grid h-12 w-12 shrink-0 place-items-center rounded-xl border border-border bg-muted text-foreground">
          <Wallet className="h-6 w-6" />
        </div>
        <div>
          <h2 className="text-lg font-semibold">Wise</h2>
          <p className="text-sm text-muted-foreground">
            {t("Osobný token, iba na čítanie. Každá mena je samostatný účet.")}
          </p>
        </div>
      </div>

      {!stav?.pripojene ? (
        <>
          <ol className="mt-6 space-y-1 text-sm text-foreground/80">
            <li>{t("1. Vo Wise otvorte Settings → API tokens a vytvorte token na čítanie.")}</li>
            <li>{t("2. Vložte ho sem.")}</li>
            <li>{t("3. Skopírujte verejný kľúč, ktorý sa objaví, a nahrajte ho vo Wise k tokenu.")}</li>
          </ol>
          <input
            value={token}
            onChange={(e) => setToken(e.target.value)}
            placeholder={t("Token z Wise")}
            autoComplete="off"
            className="mt-4 w-full rounded-md border border-input bg-background px-3 py-2 font-mono text-sm"
          />
          <button
            disabled={busy !== null || token.trim().length < 20}
            onClick={() =>
              sprav(
                "pripojenie",
                () => pripoj({ data: { company_id: cid!, token: token.trim() } }),
                () => t("Wise pripojený. Nahrajte ešte verejný kľúč."),
              )
            }
            className="mt-4 inline-flex h-10 items-center gap-2 rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary-hover disabled:opacity-50"
          >
            {busy === "pripojenie" ? t("Overujem token…") : t("Pripojiť Wise")}
          </button>
        </>
      ) : (
        <>
          <p className="mt-6 text-sm">
            {t("Pripojené · profil {profil}", { profil: stav.profil })}
            {stav.last_synced_at
              ? ` · ${t("naposledy {cas}", { cas: new Date(stav.last_synced_at).toLocaleString(loc) })}`
              : ""}
          </p>

          {stav.verejnyKluc && (
            <div className="mt-4 rounded-lg border border-warning/40 bg-warning/5 p-4">
              <p className="text-sm font-semibold">{t("Verejný kľúč pre Wise")}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                {t("Bez neho Wise nepustí výpisy — zostatky sa načítajú, pohyby nie. Nahrajte ho vo Wise pri tokene (Settings → API tokens → Manage public keys).")}
              </p>
              <textarea
                readOnly
                value={stav.verejnyKluc}
                rows={5}
                onFocus={(e) => e.currentTarget.select()}
                className="mt-2 w-full rounded-md border border-input bg-background p-2 font-mono text-[11px]"
              />
              <div className="mt-2 flex flex-wrap gap-2">
                <button
                  onClick={() => stiahniKluc(stav.verejnyKluc)}
                  className="inline-flex h-9 items-center gap-2 rounded-md border border-input bg-background px-3 text-sm font-semibold hover:bg-accent"
                >
                  <Download className="h-4 w-4" /> {t("Stiahnuť ako súbor")}
                </button>
                <button
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(stav.verejnyKluc);
                      toast.success(t("Kľúč skopírovaný."));
                    } catch {
                      toast.error(t("Skopírovať sa nepodarilo, označte text a použite Ctrl+C."));
                    }
                  }}
                  className="inline-flex h-9 items-center rounded-md border border-input bg-background px-3 text-sm font-semibold hover:bg-accent"
                >
                  {t("Kopírovať")}
                </button>
              </div>
            </div>
          )}

          <div className="mt-4 flex flex-wrap gap-2">
            <button
              disabled={busy !== null}
              onClick={() =>
                sprav(
                  "ucty",
                  () => uctyFn({ data: { company_id: cid! } }),
                  (r) => t("Načítaných zostatkov: {n}", { n: r.pocet }),
                )
              }
              className="inline-flex h-9 items-center rounded-md border border-input bg-background px-3 text-sm font-semibold hover:bg-accent disabled:opacity-50"
            >
              {busy === "ucty" ? t("Načítavam…") : t("Načítať zostatky")}
            </button>
            <button
              disabled={busy !== null}
              onClick={() =>
                sprav(
                  "pohyby",
                  () => pohybyFn({ data: { company_id: cid! } }),
                  (r) =>
                    r.problemy?.length
                      ? t("Načítaných pohybov: {n}. Nepodarilo sa: {problemy}", {
                          n: r.vlozenych,
                          problemy: r.problemy.join(", "),
                        })
                      : t("Načítaných pohybov: {n}", { n: r.vlozenych }),
                )
              }
              className="inline-flex h-9 items-center rounded-md border border-input bg-background px-3 text-sm font-semibold hover:bg-accent disabled:opacity-50"
            >
              {busy === "pohyby" ? t("Sťahujem…") : t("Stiahnuť pohyby")}
            </button>
          </div>
        </>
      )}
    </div>
  );
}

/**
 * Pripojenie Wallesteru.
 *
 * Dvojkrokové, a nedá sa to inak: Wallester najprv potrebuje verejný kľúč a až
 * potom vydá údaje na volanie. Obrazovka preto najprv vyrobí kľúč na poslanie
 * a čaká; keď od nich príde odpoveď, doplnia sa tri hodnoty a spojenie sa hneď
 * skúsi. Kým sa neskúsi, nedá sa rozoznať preklep v issuer ID od výpadku.
 */
function WallesterPripojenie() {
  const { t, jazyk } = useT();
  const loc = lokalJazyka(jazyk);
  const zacni = useServerFn(zacniWallester);
  const dokonci = useServerFn(dokonciWallester);
  const stavFn = useServerFn(stavWallester);
  const uctyFn = useServerFn(synchronizujWallesterUcty);
  const pohybyFn = useServerFn(synchronizujWallesterPohyby);
  const [stav, setStav] = useState<any>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [udaje, setUdaje] = useState({
    issuer_id: "",
    audience_id: "",
    product_code: "",
    max_exp_seconds: "60",
  });
  const cid = getActiveCompanyId();

  useEffect(() => {
    if (!cid) return;
    stavFn({ data: { company_id: cid } })
      .then(setStav)
      .catch(() => setStav(null));
  }, [stavFn, cid]);

  async function sprav(co: string, akcia: () => Promise<any>, hlaska: (r: any) => string) {
    if (!cid) return;
    setBusy(co);
    try {
      const r = await akcia();
      toast.success(hlaska(r));
      setStav(await stavFn({ data: { company_id: cid } }));
    } catch (e: any) {
      toast.error(e?.message ?? t("Nepodarilo sa to."));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="min-w-0 rounded-xl border border-border bg-card p-5 sm:p-6">
      <div className="flex items-center gap-3">
        <div className="grid h-12 w-12 shrink-0 place-items-center rounded-xl border border-border bg-muted text-foreground">
          <CreditCard className="h-6 w-6" />
        </div>
        <div>
          <h2 className="text-lg font-semibold">Wallester</h2>
          <p className="text-sm text-muted-foreground">
            {t("Firemné karty. Platby sa spárujú s bločkami podľa obchodníka.")}
          </p>
        </div>
      </div>

      {stav?.stav !== "pripojene" && (
        <ol className="mt-6 space-y-1 text-sm text-foreground/80">
          <li>{t("1. Napíšte Wallesteru, že chcete prístup k API (podpora alebo váš kontakt).")}</li>
          <li>{t("2. Nižšie si vyrobte verejný kľúč a pošlite im ho.")}</li>
          <li>
            {t("3. Oni pošlú")} <strong>issuer ID</strong>, <strong>audience ID</strong>,{" "}
            {t("kód produktu a maximálnu platnosť tokenu — doplňte ich sem.")}
          </li>
        </ol>
      )}

      {!stav || stav.stav === "ziadne" ? (
        <button
          disabled={busy !== null}
          onClick={() =>
            sprav(
              "kluc",
              () => zacni({ data: { company_id: cid! } }),
              () => t("Kľúč vyrobený. Pošlite ho Wallesteru."),
            )
          }
          className="mt-4 inline-flex h-10 items-center gap-2 rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary-hover disabled:opacity-50"
        >
          {busy === "kluc" ? t("Vyrábam kľúč…") : t("Vyrobiť verejný kľúč")}
        </button>
      ) : null}

      {stav?.verejnyKluc && (
        <div className="mt-4 rounded-lg border border-warning/40 bg-warning/5 p-4">
          <p className="text-sm font-semibold">{t("Verejný kľúč pre Wallester")}</p>
          <textarea
            readOnly
            value={stav.verejnyKluc}
            rows={5}
            onFocus={(e) => e.currentTarget.select()}
            className="mt-2 w-full rounded-md border border-input bg-background p-2 font-mono text-[11px]"
          />
          <div className="mt-2 flex flex-wrap gap-2">
            <button
              onClick={() => stiahniKluc(stav.verejnyKluc, "faktero-wallester-public-key.pem")}
              className="inline-flex h-9 items-center gap-2 rounded-md border border-input bg-background px-3 text-sm font-semibold hover:bg-accent"
            >
              <Download className="h-4 w-4" /> {t("Stiahnuť ako súbor")}
            </button>
            <button
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(stav.verejnyKluc);
                  toast.success(t("Kľúč skopírovaný."));
                } catch {
                  toast.error(t("Skopírovať sa nepodarilo, označte text a použite Ctrl+C."));
                }
              }}
              className="inline-flex h-9 items-center rounded-md border border-input bg-background px-3 text-sm font-semibold hover:bg-accent"
            >
              {t("Kopírovať")}
            </button>
          </div>
        </div>
      )}

      {stav?.stav === "caka" && (
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {(
            [
              ["issuer_id", "Issuer ID"],
              ["audience_id", "Audience ID"],
              ["product_code", "Kód produktu"],
              ["max_exp_seconds", "Max. platnosť tokenu (s)"],
            ] as const
          ).map(([kluc, label]) => (
            <label key={kluc} className="block">
              <span className="text-sm font-semibold">{t(label)}</span>
              <input
                value={(udaje as any)[kluc]}
                onChange={(e) => setUdaje({ ...udaje, [kluc]: e.target.value })}
                autoComplete="off"
                className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              />
            </label>
          ))}
          <div className="sm:col-span-2">
            <button
              disabled={busy !== null}
              onClick={() =>
                sprav(
                  "dokoncenie",
                  () =>
                    dokonci({
                      data: {
                        company_id: cid!,
                        issuer_id: udaje.issuer_id.trim(),
                        audience_id: udaje.audience_id.trim(),
                        product_code: udaje.product_code.trim(),
                        max_exp_seconds: Number(udaje.max_exp_seconds) || 60,
                      },
                    }),
                  () => t("Wallester pripojený."),
                )
              }
              className="inline-flex h-10 items-center rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary-hover disabled:opacity-50"
            >
              {busy === "dokoncenie" ? t("Overujem…") : t("Dokončiť pripojenie")}
            </button>
          </div>
        </div>
      )}

      {stav?.stav === "pripojene" && (
        <>
          <p className="mt-6 text-sm">
            {t("Pripojené · produkt {produkt}", { produkt: stav.product_code })}
            {stav.last_synced_at
              ? ` · ${t("naposledy {cas}", { cas: new Date(stav.last_synced_at).toLocaleString(loc) })}`
              : ""}
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              disabled={busy !== null}
              onClick={() =>
                sprav(
                  "ucty",
                  () => uctyFn({ data: { company_id: cid! } }),
                  (r) => t("Načítaných kartových účtov: {n}", { n: r.pocet }),
                )
              }
              className="inline-flex h-9 items-center rounded-md border border-input bg-background px-3 text-sm font-semibold hover:bg-accent disabled:opacity-50"
            >
              {busy === "ucty" ? t("Načítavam…") : t("Načítať účty")}
            </button>
            <button
              disabled={busy !== null}
              onClick={() =>
                sprav(
                  "pohyby",
                  () => pohybyFn({ data: { company_id: cid! } }),
                  (r) =>
                    r.problemy?.length
                      ? t("Načítaných pohybov: {n}. Nepodarilo sa: {problemy}", {
                          n: r.vlozenych,
                          problemy: r.problemy.join(", "),
                        })
                      : t("Načítaných pohybov: {n}", { n: r.vlozenych }),
                )
              }
              className="inline-flex h-9 items-center rounded-md border border-input bg-background px-3 text-sm font-semibold hover:bg-accent disabled:opacity-50"
            >
              {busy === "pohyby" ? t("Sťahujem…") : t("Stiahnuť pohyby")}
            </button>
          </div>
        </>
      )}
    </div>
  );
}

/**
 * Pripojenie Revolut Business.
 *
 * Trojkrokové, lebo Revolut to tak vyžaduje: certifikát → client ID (vydá ho
 * až po nahratí certifikátu) → potvrdenie v prehliadači. Obrazovka ukazuje
 * vždy len ten ďalší krok, aby človek nemusel držať poradie v hlave.
 */
function RevolutPripojenie() {
  const { t, jazyk } = useT();
  const loc = lokalJazyka(jazyk);
  const zacni = useServerFn(zacniRevolut);
  const ulozId = useServerFn(ulozClientIdRevolut);
  const stavFn = useServerFn(stavRevolut);
  const uctyFn = useServerFn(synchronizujRevolutUcty);
  const pohybyFn = useServerFn(synchronizujRevolutPohyby);
  const [stav, setStav] = useState<any>(null);
  const [clientId, setClientId] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const cid = getActiveCompanyId();

  useEffect(() => {
    if (!cid) return;
    stavFn({ data: { company_id: cid } })
      .then(setStav)
      .catch(() => setStav(null));
  }, [stavFn, cid]);

  async function sprav(co: string, akcia: () => Promise<any>, hlaska: (r: any) => string) {
    if (!cid) return;
    setBusy(co);
    try {
      const r = await akcia();
      toast.success(hlaska(r));
      setStav(await stavFn({ data: { company_id: cid } }));
      return r;
    } catch (e: any) {
      toast.error(e?.message ?? t("Nepodarilo sa to."));
    } finally {
      setBusy(null);
    }
  }

  const navratova = stav?.redirect_uri ?? "";

  return (
    <div className="min-w-0 rounded-xl border border-border bg-card p-5 sm:p-6">
      <div className="flex items-center gap-3">
        <div className="grid h-12 w-12 shrink-0 place-items-center rounded-xl border border-border bg-muted text-foreground">
          <Landmark className="h-6 w-6" />
        </div>
        <div>
          <h2 className="text-lg font-semibold">Revolut Business</h2>
          <p className="text-sm text-muted-foreground">
            {t("Účty a pohyby, iba na čítanie. Súhlas platí 90 dní.")}
          </p>
        </div>
      </div>

      {stav?.stav !== "pripojene" && (
        <ol className="mt-6 space-y-1 text-sm text-foreground/80">
          <li>{t("1. Nižšie si vyrobte certifikát a stiahnite ho.")}</li>
          <li>
            {t("2. V Revolut Business otvorte")} <em>Settings → APIs → Business API</em>
            {t(", nahrajte certifikát a ako návratovú adresu zadajte presne túto:")}
          </li>
          <li className="rounded-md bg-secondary px-2 py-1 font-mono text-xs break-words">
            {navratova || "…"}
          </li>
          <li>{t("3. Portál vám ukáže client ID — vložte ho sem a potvrďte prístup.")}</li>
        </ol>
      )}

      {(!stav || stav.stav === "ziadne") && (
        <button
          disabled={busy !== null}
          onClick={() =>
            sprav(
              "cert",
              () => zacni({ data: { company_id: cid!, prostredie: "produkcia" } }),
              () => t("Certifikát vyrobený. Nahrajte ho v Revolute."),
            )
          }
          className="mt-4 inline-flex h-10 items-center gap-2 rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary-hover disabled:opacity-50"
        >
          {busy === "cert" ? t("Vyrábam certifikát…") : t("Vyrobiť certifikát")}
        </button>
      )}

      {stav?.certifikat && stav.stav !== "pripojene" && (
        <div className="mt-4 rounded-lg border border-warning/40 bg-warning/5 p-4">
          <p className="text-sm font-semibold">{t("Certifikát pre Revolut")}</p>
          <textarea
            readOnly
            value={stav.certifikat}
            rows={5}
            onFocus={(e) => e.currentTarget.select()}
            className="mt-2 w-full rounded-md border border-input bg-background p-2 font-mono text-[11px]"
          />
          <div className="mt-2 flex flex-wrap gap-2">
            <button
              onClick={() => stiahniKluc(stav.certifikat, "faktero-revolut-certificate.cer")}
              className="inline-flex h-9 items-center gap-2 rounded-md border border-input bg-background px-3 text-sm font-semibold hover:bg-accent"
            >
              <Download className="h-4 w-4" /> {t("Stiahnuť ako súbor")}
            </button>
            <button
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(stav.certifikat);
                  toast.success(t("Certifikát skopírovaný."));
                } catch {
                  toast.error(t("Skopírovať sa nepodarilo, označte text a použite Ctrl+C."));
                }
              }}
              className="inline-flex h-9 items-center rounded-md border border-input bg-background px-3 text-sm font-semibold hover:bg-accent"
            >
              {t("Kopírovať")}
            </button>
          </div>
        </div>
      )}

      {stav && stav.stav !== "pripojene" && stav.stav !== "ziadne" && (
        <div className="mt-4 flex flex-wrap items-end gap-2">
          <label className="block flex-1">
            <span className="text-sm font-semibold">{t("Client ID z portálu")}</span>
            <input
              value={clientId || stav.client_id || ""}
              onChange={(e) => setClientId(e.target.value)}
              autoComplete="off"
              className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
            />
          </label>
          <button
            disabled={busy !== null}
            onClick={async () => {
              const r = await sprav(
                "clientid",
                () =>
                  ulozId({
                    data: {
                      company_id: cid!,
                      client_id: (clientId || stav.client_id || "").trim(),
                    },
                  }),
                () => t("Otvárame potvrdenie v Revolute."),
              );
              if (r?.adresa) window.open(r.adresa, "_blank", "noopener");
            }}
            className="inline-flex h-10 items-center gap-2 rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary-hover disabled:opacity-50"
          >
            <ExternalLink className="h-4 w-4" />
            {busy === "clientid" ? t("Pripravujem…") : t("Potvrdiť prístup")}
          </button>
        </div>
      )}

      {stav?.stav === "pripojene" && (
        <>
          <p className="mt-6 text-sm">
            {t("Pripojené")}
            {stav.consent_until
              ? ` · ${t("súhlas platí do {datum}", { datum: new Date(stav.consent_until).toLocaleDateString(loc) })}`
              : ""}
            {stav.last_synced_at
              ? ` · ${t("naposledy {cas}", { cas: new Date(stav.last_synced_at).toLocaleString(loc) })}`
              : ""}
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              disabled={busy !== null}
              onClick={() =>
                sprav(
                  "ucty",
                  () => uctyFn({ data: { company_id: cid! } }),
                  (r) => t("Načítaných účtov: {n}", { n: r.pocet }),
                )
              }
              className="inline-flex h-9 items-center rounded-md border border-input bg-background px-3 text-sm font-semibold hover:bg-accent disabled:opacity-50"
            >
              {busy === "ucty" ? t("Načítavam…") : t("Načítať účty")}
            </button>
            <button
              disabled={busy !== null}
              onClick={() =>
                sprav(
                  "pohyby",
                  () => pohybyFn({ data: { company_id: cid! } }),
                  (r) =>
                    r.problemy?.length
                      ? t("Načítaných pohybov: {n}. Nepodarilo sa: {problemy}", {
                          n: r.vlozenych,
                          problemy: r.problemy.join(", "),
                        })
                      : t("Načítaných pohybov: {n}", { n: r.vlozenych }),
                )
              }
              className="inline-flex h-9 items-center rounded-md border border-input bg-background px-3 text-sm font-semibold hover:bg-accent disabled:opacity-50"
            >
              {busy === "pohyby" ? t("Sťahujem…") : t("Stiahnuť pohyby")}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
