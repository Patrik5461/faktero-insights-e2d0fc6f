import { createFileRoute, Link } from "@tanstack/react-router";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
  type ReactNode,
} from "react";
import { useServerFn } from "@tanstack/react-start";
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  EyeOff,
  Landmark,
  Loader2,
  RefreshCw,
  Unplug,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { PageHeader, PageBody } from "@/components/faktero/AppShell";
import { StavOdznak, type TonStavu } from "@/components/faktero/web/Stav";
import { ChybovyStav, NacitavanieStav, ZamknutyStav } from "@/components/faktero/web/StavyObsahu";
import { NavodToken } from "@/components/faktero/socpoist/NavodToken";
import { popisStavuTokenu, tonStavuTokenu } from "@/components/faktero/socpoist/stav-tokenu";
import { Switch } from "@/components/ui/switch";
import { getActiveCompanyId } from "@/lib/faktero/active-company";
import { potvrd } from "@/lib/potvrdenie";
import { useT } from "@/lib/i18n/useT";
import { preloz, lokalJazyka } from "@/lib/i18n/jazyk";
import { cn } from "@/lib/utils";
import { chybaVlozenehoTokenu } from "@/lib/faktero/socpoist/token";
import {
  odpojSpFn,
  overPripojenieSpFn,
  spustiSyncSpFn,
  stavSpFn,
  ulozPripojenieSpFn,
} from "@/lib/faktero/socialna-poistovna.functions";

/*
  Nastavenia → Sociálna poisťovňa: OFFLINE token pre B2B služby SP, VS
  zamestnávateľa, kód registra SZČO a denná synchronizácia. Formulár vidí
  len správca firmy (server ho aj tak pustí len jemu); ostatní vidia stav.
  Token sa po uložení nikdy nezobrazí — UI pozná len posledné 4 znaky.
*/

export const Route = createFileRoute("/_authenticated/nastavenia/socialna-poistovna")({
  head: ({ match }) => ({
    meta: [{ title: preloz(match.context.jazyk ?? "sk", "Sociálna poisťovňa — Faktero") }],
  }),
  component: Stranka,
});

type Stav = Awaited<ReturnType<typeof stavSpFn>>;
type Overenie = { ok: true; odpoved: unknown } | { ok: false; chyba: string; token?: boolean };

const vstup = "mt-1 h-9 w-full min-w-0 rounded-md border border-input bg-background px-2 text-sm";
const tlacidlo =
  "inline-flex items-center gap-1.5 rounded-md border border-input bg-card px-3 py-1.5 text-sm font-semibold hover:bg-accent disabled:cursor-not-allowed disabled:opacity-60";

const TON_SYNC: Record<string, TonStavu> = {
  necinne: "neutralny",
  prebieha: "priebeh",
  ok: "uspech",
  ciastocne: "pozor",
  chyba: "chyba",
};
const TEXT_SYNC: Record<string, string> = {
  necinne: "zatiaľ neprebehla",
  prebieha: "prebieha",
  ok: "úspešná",
  ciastocne: "čiastočne",
  chyba: "zlyhala",
};

function Stranka() {
  const { t } = useT();
  const cid = useMemo(() => getActiveCompanyId(), []);
  const nacitaj = useServerFn(stavSpFn);
  const [stav, setStav] = useState<Stav | null>(null);
  const [chyba, setChyba] = useState<string | null>(null);
  const obnov = async () => {
    if (!cid) return null;
    try {
      const s = await nacitaj({ data: { company_id: cid } });
      setStav(s);
      setChyba(null);
      return s;
    } catch (e: any) {
      setChyba(e?.message ?? t("Chyba"));
      return null;
    }
  };
  useEffect(() => {
    void obnov();
  }, [cid]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!cid) return null;
  const lenSk = chyba && /len pre slovensk/i.test(chyba);
  return (
    <>
      <PageHeader
        title={t("Sociálna poisťovňa")}
        description={t(
          "Pripojenie k B2B službám Sociálnej poisťovne: saldokonto, registrácie zamestnancov, výkazy a odosielanie dokumentov priamo z Faktera.",
        )}
      />
      <PageBody>
        {chyba ? (
          lenSk ? (
            <ZamknutyStav
              nadpis="Len pre slovenské firmy"
              popis={t(
                "Sociálna poisťovňa je slovenská inštitúcia — pripojenie je dostupné len pre firmy so sídlom na Slovensku.",
              )}
            />
          ) : (
            <ChybovyStav
              nadpis="Stav pripojenia sa nepodarilo načítať"
              popis={chyba}
              akcia={
                <button type="button" onClick={() => void obnov()} className={tlacidlo}>
                  {t("Skúsiť znova")}
                </button>
              }
            />
          )
        ) : stav === null ? (
          <NacitavanieStav />
        ) : (
          <Obsah companyId={cid} stav={stav} obnov={obnov} />
        )}
      </PageBody>
    </>
  );
}

function Obsah({
  companyId,
  stav,
  obnov,
}: {
  companyId: string;
  stav: Stav;
  obnov: () => Promise<Stav | null>;
}) {
  const { t } = useT();
  const [overenie, setOverenie] = useState<Overenie | null>(null);
  return (
    <div className="space-y-6">
      <Upozornenie stav={stav} />
      <StavPripojenia
        companyId={companyId}
        stav={stav}
        obnov={obnov}
        overenie={overenie}
        setOverenie={setOverenie}
      />
      {stav.mozeSpravovat ? (
        <Formular companyId={companyId} stav={stav} obnov={obnov} setOverenie={setOverenie} />
      ) : (
        <ZamknutyStav
          nadpis="Pripojenie nastavuje správca firmy"
          popis={t(
            "Token dáva prístup k údajom firmy v Sociálnej poisťovni a k odosielaniu dokumentov za ňu — preto ho môže vložiť, zmeniť alebo odpojiť len správca firmy. Stav pripojenia vidíte aj vy.",
          )}
        />
      )}
      <NavodToken />
      <p className="text-sm text-muted-foreground">
        {t("Ako s pripojením pracovať ďalej, nájdete v")}{" "}
        <Link
          to="/pomoc/socialna-poistovna"
          className="font-medium text-primary hover:text-primary-hover hover:underline"
        >
          {t("manuáli k Sociálnej poisťovni")}
        </Link>
        .
      </p>
    </div>
  );
}

/** Pás nad stavom: token čoskoro končí / vypršal / SP ho odmietla. */
function Upozornenie({ stav }: { stav: Stav }) {
  const { t, jazyk } = useT();
  const loc = lokalJazyka(jazyk);
  const s = stav.token;
  if (s.stav !== "konci" && s.stav !== "vyprsal" && s.stav !== "nefunguje") return null;
  const zle = s.stav !== "konci";
  const datum = s.koniec ? new Date(s.koniec).toLocaleDateString(loc) : "";
  const nadpis =
    s.stav === "nefunguje"
      ? t("Sociálna poisťovňa token odmietla")
      : s.stav === "vyprsal"
        ? t("Token Sociálnej poisťovne vypršal {datum}", { datum })
        : t("Token Sociálnej poisťovne platí len do {datum}", { datum });
  const text =
    s.stav === "nefunguje"
      ? t(
          "Faktero sa do SP nedostane, údaje sa neaktualizujú a nič sa nedá odoslať. Vydajte v portáli SP nový OFFLINE token (B2B služby – Správa subjektu) a vložte ho nižšie. Ak ste ho vydali práve teraz, skontrolujte, či má používateľ oprávnenie pre variabilný symbol zamestnávateľa.",
        )
      : s.stav === "vyprsal"
        ? t(
            "Údaje sa neaktualizujú a nič sa nedá odoslať. Vydajte v portáli SP nový OFFLINE token (B2B služby – Správa subjektu) a vložte ho nižšie.",
          )
        : t(
            "Vydajte v portáli SP nový OFFLINE token (B2B služby – Správa subjektu) a vložte ho nižšie — starý sa tým nahradí a pripojenie sa nepreruší.",
          );
  return (
    <div
      role={zle ? "alert" : "status"}
      className={cn(
        "flex items-start gap-3 rounded-xl border px-4 py-3 text-sm",
        zle ? "border-destructive/30 bg-destructive/10" : "border-warning/30 bg-warning/10",
      )}
    >
      <AlertTriangle
        className={cn("mt-0.5 h-4 w-4 shrink-0", zle ? "text-destructive" : "text-warning")}
        aria-hidden
      />
      <div className="min-w-0">
        <div className="font-semibold text-foreground">{nadpis}</div>
        <div className="mt-0.5 text-foreground/80">{text}</div>
      </div>
    </div>
  );
}

function Riadok({ popis, children }: { popis: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs font-semibold text-muted-foreground">{popis}</dt>
      <dd className="mt-0.5 break-words text-sm">{children}</dd>
    </div>
  );
}

function StavPripojenia({
  companyId,
  stav,
  obnov,
  overenie,
  setOverenie,
}: {
  companyId: string;
  stav: Stav;
  obnov: () => Promise<Stav | null>;
  overenie: Overenie | null;
  setOverenie: (o: Overenie | null) => void;
}) {
  const { t, jazyk } = useT();
  const loc = lokalJazyka(jazyk);
  const over = useServerFn(overPripojenieSpFn);
  const spusti = useServerFn(spustiSyncSpFn);
  const odpoj = useServerFn(odpojSpFn);
  const [busy, setBusy] = useState<null | "over" | "sync" | "odpoj">(null);
  const p = stav.pripojenie;
  const maToken = Boolean(p?.token_koniec);
  const bezi = p?.sync_stav === "prebieha";
  const casovac = useRef<ReturnType<typeof setTimeout> | null>(null);

  const datum = (iso: string | null | undefined) =>
    iso ? new Date(iso).toLocaleDateString(loc) : "—";
  const cas = (iso: string | null | undefined) =>
    iso
      ? new Date(iso).toLocaleString(loc, {
          day: "numeric",
          month: "numeric",
          year: "numeric",
          hour: "2-digit",
          minute: "2-digit",
        })
      : "—";

  // Synchronizácia beží na pozadí — doptávaj stav, kým neskončí.
  useEffect(() => {
    if (!bezi) return;
    casovac.current = setTimeout(() => void obnov(), 2500);
    return () => {
      if (casovac.current) clearTimeout(casovac.current);
    };
  }, [bezi, p?.sync_zacate_at, stav]); // eslint-disable-line react-hooks/exhaustive-deps

  async function overit() {
    setBusy("over");
    setOverenie(null);
    try {
      const r = (await over({ data: { company_id: companyId } })) as Overenie;
      setOverenie(r);
    } catch (e: any) {
      setOverenie({ ok: false, chyba: e?.message ?? t("Chyba") });
    } finally {
      setBusy(null);
      void obnov();
    }
  }

  async function aktualizovat() {
    setBusy("sync");
    try {
      const r = await spusti({ data: { company_id: companyId } });
      toast.success(
        r.uzBezi ? t("Aktualizácia už prebieha.") : t("Aktualizácia údajov zo SP sa spustila."),
      );
      await obnov();
    } catch (e: any) {
      toast.error(e?.message ?? t("Chyba"), { duration: 10000 });
    } finally {
      setBusy(null);
    }
  }

  async function odpojit() {
    const ano = await potvrd(
      t(
        "Odpojiť Sociálnu poisťovňu?\nUložený token a stiahnutá kópia údajov zo SP sa zmažú. Dokumenty, ktoré ste už odoslali, ostanú v histórii. Znova sa pripojíte vložením tokenu.",
      ),
      { potvrdit: t("Odpojiť"), nebezpecne: true },
    );
    if (!ano) return;
    setBusy("odpoj");
    try {
      await odpoj({ data: { company_id: companyId } });
      setOverenie(null);
      toast.success(t("Sociálna poisťovňa je odpojená."));
      await obnov();
    } catch (e: any) {
      toast.error(e?.message ?? t("Chyba"));
    } finally {
      setBusy(null);
    }
  }

  const tokenPopis = popisStavuTokenu(stav.token.stav, stav.token.dni);
  return (
    <section className="rounded-xl border border-border bg-card p-4 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h2 className="flex min-w-0 flex-wrap items-center gap-2 text-lg font-semibold">
          <Landmark className="h-5 w-5 shrink-0 text-primary" aria-hidden />
          {t("Stav pripojenia")}
          <StavOdznak ton={tonStavuTokenu(stav.token.stav)}>
            {t(tokenPopis.text, tokenPopis.params)}
          </StavOdznak>
        </h2>
        {maToken ? (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void overit()}
              disabled={busy !== null}
              className={tlacidlo}
            >
              {busy === "over" ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
              ) : (
                <CheckCircle2 className="h-4 w-4" aria-hidden />
              )}
              {t("Overiť pripojenie")}
            </button>
            <button
              type="button"
              onClick={() => void aktualizovat()}
              disabled={busy !== null || bezi}
              className={tlacidlo}
            >
              <RefreshCw
                className={cn("h-4 w-4", (busy === "sync" || bezi) && "animate-spin")}
                aria-hidden
              />
              {bezi ? t("Aktualizuje sa…") : t("Aktualizovať údaje teraz")}
            </button>
            {stav.mozeSpravovat ? (
              <button
                type="button"
                onClick={() => void odpojit()}
                disabled={busy !== null}
                className={cn(tlacidlo, "text-destructive hover:bg-destructive/10")}
              >
                <Unplug className="h-4 w-4" aria-hidden />
                {t("Odpojiť")}
              </button>
            ) : null}
          </div>
        ) : null}
      </div>

      {!maToken ? (
        <p className="mt-3 max-w-2xl text-sm text-muted-foreground">
          {stav.mozeSpravovat
            ? t(
                "Firma zatiaľ nie je pripojená. Vydajte v portáli SP OFFLINE token (návod je nižšie) a vložte ho do formulára.",
              )
            : t("Firma zatiaľ nie je pripojená. Pripojenie nastaví správca firmy.")}
        </p>
      ) : (
        <>
          <dl className="mt-4 grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-4">
            <Riadok popis={t("Firma")}>
              {stav.firma.nazov}
              {stav.firma.ico ? (
                <span className="text-muted-foreground">
                  {" "}
                  · {t("IČO {ico}", { ico: stav.firma.ico })}
                </span>
              ) : null}
            </Riadok>
            <Riadok popis={t("Variabilný symbol zamestnávateľa")}>
              {p?.vs ? (
                <span className="suma">{p.vs}</span>
              ) : (
                <span className="text-destructive">
                  {t("chýba — bez neho sa údaje zamestnávateľa nestiahnu")}
                </span>
              )}
            </Riadok>
            {p?.kod_reg_szco ? (
              <Riadok popis={t("Kód registra SZČO")}>{p.kod_reg_szco}</Riadok>
            ) : null}
            <Riadok popis={t("Token")}>
              <span className="font-mono">…{p?.token_koniec}</span>
            </Riadok>
            <Riadok popis={t("Vydaný")}>{datum(p?.token_vydany_at ?? p?.token_vlozeny_at)}</Riadok>
            <Riadok popis={t("Platí do (360 dní)")}>{datum(p?.token_plati_do)}</Riadok>
            <Riadok popis={t("Posledné použitie")}>{cas(p?.token_pouzity_at)}</Riadok>
            <Riadok popis={t("Koniec pri nečinnosti (30 dní)")}>{datum(stav.necinnostDo)}</Riadok>
            <Riadok popis={t("Posledné overenie")}>
              {cas(p?.ping_at)}
              {p?.ping_at ? (
                p.ping_ok_at && p.ping_ok_at >= p.ping_at ? (
                  <span className="text-muted-foreground"> · {t("v poriadku")}</span>
                ) : (
                  <span className="text-destructive"> · {t("neúspešné")}</span>
                )
              ) : null}
            </Riadok>
            <Riadok popis={t("Posledná synchronizácia")}>
              <span className="flex flex-wrap items-center gap-2">
                <StavOdznak ton={TON_SYNC[p?.sync_stav ?? "necinne"] ?? "neutralny"} maly>
                  {t(TEXT_SYNC[p?.sync_stav ?? "necinne"] ?? String(p?.sync_stav))}
                </StavOdznak>
                {p?.sync_at ? <span>{cas(p.sync_at)}</span> : null}
              </span>
            </Riadok>
            <Riadok popis={t("Automatická denná synchronizácia")}>
              {p?.auto_sync ? t("zapnutá") : t("vypnutá")}
            </Riadok>
          </dl>
          {p?.auto_sync === false ? (
            <p className="mt-3 text-xs text-warning">
              {t(
                "Bez dennej synchronizácie sa token nepoužíva — ak ho Faktero 30 dní nepoužije, SP ho zneplatní.",
              )}
            </p>
          ) : null}
          {p?.sync_chyba ? (
            <p className="mt-3 break-words text-sm text-destructive">
              {t("Chyba synchronizácie: {chyba}", { chyba: p.sync_chyba })}
            </p>
          ) : null}
          {p?.posledna_chyba ? (
            <p className="mt-2 break-words text-sm text-destructive">
              {t("Posledná chyba: {chyba}", { chyba: p.posledna_chyba })}
            </p>
          ) : null}
        </>
      )}

      {overenie ? <VysledokOverenia overenie={overenie} /> : null}
    </section>
  );
}

function VysledokOverenia({ overenie }: { overenie: Overenie }) {
  const { t } = useT();
  const odpoved =
    overenie.ok && overenie.odpoved != null
      ? typeof overenie.odpoved === "string"
        ? overenie.odpoved
        : JSON.stringify(overenie.odpoved)
      : "";
  return (
    <div
      role={overenie.ok ? "status" : "alert"}
      className={cn(
        "mt-4 flex items-start gap-2 rounded-lg border px-3 py-2 text-sm",
        overenie.ok ? "border-border bg-muted/50" : "border-destructive/30 bg-destructive/10",
      )}
    >
      {overenie.ok ? (
        <CheckCircle2
          className="mt-0.5 h-4 w-4 shrink-0 text-[var(--stav-uspech-text)]"
          aria-hidden
        />
      ) : (
        <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden />
      )}
      <div className="min-w-0">
        <div className="font-semibold">
          {overenie.ok
            ? t("Pripojenie funguje — Sociálna poisťovňa odpovedala.")
            : t("Pripojenie nefunguje")}
        </div>
        {overenie.ok ? (
          odpoved ? (
            <div className="mt-0.5 break-all font-mono text-xs text-muted-foreground">
              {odpoved}
            </div>
          ) : null
        ) : (
          <div className="mt-0.5 break-words text-foreground/80">
            {overenie.chyba}
            {overenie.token
              ? " " +
                t(
                  "Token je neplatný alebo nemá oprávnenie — vydajte v portáli SP nový a vložte ho do formulára.",
                )
              : ""}
          </div>
        )}
      </div>
    </div>
  );
}

function Formular({
  companyId,
  stav,
  obnov,
  setOverenie,
}: {
  companyId: string;
  stav: Stav;
  obnov: () => Promise<Stav | null>;
  setOverenie: (o: Overenie | null) => void;
}) {
  const { t } = useT();
  const uloz = useServerFn(ulozPripojenieSpFn);
  const p = stav.pripojenie;
  const maToken = Boolean(p?.token_koniec);
  const [token, setToken] = useState("");
  const [ukazat, setUkazat] = useState(false);
  const [vs, setVs] = useState(p?.vs ?? "");
  const [kod, setKod] = useState(p?.kod_reg_szco ?? "");
  const [autoSync, setAutoSync] = useState(p?.auto_sync ?? true);
  const [busy, setBusy] = useState(false);
  const [skusil, setSkusil] = useState(false);

  useEffect(() => {
    setVs(p?.vs ?? "");
    setKod(p?.kod_reg_szco ?? "");
    setAutoSync(p?.auto_sync ?? true);
  }, [p?.vs, p?.kod_reg_szco, p?.auto_sync]);

  const tokenTrim = token.trim();
  const chybaTokenu = tokenTrim
    ? chybaVlozenehoTokenu(tokenTrim)
    : !maToken && skusil
      ? chybaVlozenehoTokenu("")
      : null;
  const vsCisty = vs.replace(/\s/g, "");
  const chybaVs =
    vsCisty && !/^\d{10}$/.test(vsCisty)
      ? t("Variabilný symbol zamestnávateľa má 10 číslic.")
      : null;
  const chybaKodu =
    kod.trim() && !/^[A-Za-z0-9_-]{1,40}$/.test(kod.trim()) ? t("Neplatný kód registra.") : null;

  async function ulozit(e: FormEvent) {
    e.preventDefault();
    setSkusil(true);
    if (chybaTokenu || chybaVs || chybaKodu) return;
    if (!maToken && !tokenTrim) return;
    setBusy(true);
    try {
      const r = await uloz({
        data: {
          company_id: companyId,
          ...(tokenTrim ? { token: tokenTrim } : {}),
          vs: vsCisty || null,
          kod_reg_szco: kod.trim() || null,
          auto_sync: autoSync,
        },
      });
      setToken("");
      setUkazat(false);
      setSkusil(false);
      if (r.overenie) {
        setOverenie(r.overenie as Overenie);
        if (r.overenie.ok) toast.success(t("Token je uložený a pripojenie funguje."));
        else
          toast.error(t("Token je uložený, ale Sociálna poisťovňa ho neprijala."), {
            duration: 10000,
          });
      } else toast.success(t("Uložené."));
      await obnov();
    } catch (err: any) {
      toast.error(err?.message ?? t("Uloženie zlyhalo"), { duration: 10000 });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-xl border border-border bg-card p-4 shadow-sm sm:p-6">
      <h2 className="text-lg font-semibold">
        {maToken ? t("Zmeniť pripojenie") : t("Pripojiť Sociálnu poisťovňu")}
      </h2>
      <form onSubmit={(e) => void ulozit(e)} className="mt-4 max-w-3xl space-y-4" noValidate>
        <div className="min-w-0">
          <div className="min-w-0">
            <label htmlFor="sp-token" className="text-xs font-semibold text-muted-foreground">
              {t("OFFLINE token")}
            </label>
            <textarea
              id="sp-token"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              rows={3}
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="off"
              spellCheck={false}
              placeholder={
                maToken
                  ? t("Uložený token končí na …{koniec}. Nový vložte len pri výmene.", {
                      koniec: p?.token_koniec ?? "",
                    })
                  : t("Sem vložte celý OFFLINE token z portálu SP")
              }
              aria-invalid={Boolean(chybaTokenu)}
              aria-describedby="sp-token-pomoc"
              style={ukazat ? undefined : ({ WebkitTextSecurity: "disc" } as CSSProperties)}
              className="mt-1 block w-full min-w-0 resize-y break-all rounded-md border border-input bg-background px-2 py-1.5 font-mono text-xs"
            />
          </div>
          <div className="mt-1 flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
            <p
              id="sp-token-pomoc"
              className={cn(
                "min-w-0 text-xs",
                chybaTokenu ? "text-destructive" : "text-muted-foreground",
              )}
            >
              {chybaTokenu
                ? t(chybaTokenu)
                : maToken
                  ? t(
                      "Prázdne pole = ostane uložený token. Token sa po uložení už nikdy nezobrazí.",
                    )
                  : t("Token sa uloží zašifrovaný a po uložení sa už nikdy nezobrazí.")}
            </p>
            <button
              type="button"
              onClick={() => setUkazat((u) => !u)}
              className="inline-flex shrink-0 items-center gap-1 rounded px-1 text-xs text-muted-foreground hover:bg-accent hover:text-foreground"
            >
              {ukazat ? (
                <EyeOff className="h-3.5 w-3.5" aria-hidden />
              ) : (
                <Eye className="h-3.5 w-3.5" aria-hidden />
              )}
              {ukazat ? t("Skryť token") : t("Zobraziť token")}
            </button>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block min-w-0">
            <span className="text-xs font-semibold text-muted-foreground">
              {t("Variabilný symbol zamestnávateľa")}
            </span>
            <input
              value={vs}
              onChange={(e) => setVs(e.target.value)}
              inputMode="numeric"
              maxLength={14}
              autoComplete="off"
              placeholder="0000000000"
              aria-invalid={Boolean(chybaVs)}
              className={cn(vstup, "suma")}
            />
            <span
              className={cn(
                "mt-1 block text-xs",
                chybaVs ? "text-destructive" : "text-muted-foreground",
              )}
            >
              {chybaVs ?? t("10-miestne číslo pridelené Sociálnou poisťovňou.")}
            </span>
          </label>
          <label className="block min-w-0">
            <span className="text-xs font-semibold text-muted-foreground">
              {t("Kód registra SZČO (nepovinné)")}
            </span>
            <input
              value={kod}
              onChange={(e) => setKod(e.target.value)}
              autoComplete="off"
              aria-invalid={Boolean(chybaKodu)}
              className={vstup}
            />
            <span
              className={cn(
                "mt-1 block text-xs",
                chybaKodu ? "text-destructive" : "text-muted-foreground",
              )}
            >
              {chybaKodu ??
                t(
                  "Služba Register SZČO je podľa SP určená pre registrové orgány. Ak kód nemáte, nechajte pole prázdne.",
                )}
            </span>
          </label>
        </div>

        <div className="flex items-start gap-3">
          <Switch
            id="sp-auto"
            checked={autoSync}
            onCheckedChange={setAutoSync}
            className="mt-0.5"
          />
          <label htmlFor="sp-auto" className="min-w-0 text-sm">
            {t("Automaticky každý deň aktualizovať údaje zo SP")}
            <span className="block text-xs text-muted-foreground">
              {t(
                "Stiahne saldokonto, chyby na dokumentoch a registrácie. Denné použitie zároveň udržiava token platný — bez neho SP token po 30 dňoch nečinnosti zneplatní.",
              )}
            </span>
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="submit"
            disabled={busy || (!maToken && !tokenTrim)}
            className="inline-flex items-center gap-1.5 rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-60"
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
            {tokenTrim ? t("Uložiť a overiť") : t("Uložiť")}
          </button>
          {tokenTrim ? (
            <span className="text-xs text-muted-foreground">
              {t("Po uložení Faktero token hneď overí v Sociálnej poisťovni.")}
            </span>
          ) : null}
        </div>
      </form>
    </section>
  );
}
