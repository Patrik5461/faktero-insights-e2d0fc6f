import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";
import { cn } from "@/lib/utils";
import { useKlikNaRiadok, type CielDetailu } from "@/hooks/useKlikNaRiadok";
import { Mail, Copy, Check, RefreshCw, Pencil, ChevronDown, ChevronUp } from "lucide-react";
import { toast } from "sonner";
import {
  stavPrijmuMailom,
  prepniPrijemMailom,
  obnovAdresuNaDoklady,
  nastavVlastnuAdresu,
  zdrojovyMailFn,
  povoleniOdosielateliaFn,
  type StavPrijmuMailom,
} from "@/lib/faktero/mail-prijem.functions";
import { overVlastnyLocalPart } from "@/lib/faktero/mail-prijem";
import { getActiveCompanyId } from "@/lib/faktero/active-company";
import { PotvrdeniePreposielania } from "./PotvrdeniePreposielania";
import { RozdelovacMailov } from "./RozdelovacMailov";
import { potvrd } from "@/lib/potvrdenie";
import { useT } from "@/lib/i18n/useT";
import { lokalJazyka } from "@/lib/i18n/jazyk";
import { StavOdznak, type TonStavu } from "./web/Stav";
import { NacitavanieStav } from "./web/StavyObsahu";

/** Dátumy na karte vždy v slovenskom čase, formát podľa jazyka používateľa. */
const TZ = "Europe/Bratislava";

const STAVY: Record<string, { text: string; ton: TonStavu }> = {
  hotovo: { text: "Založené", ton: "uspech" },
  prijate: { text: "Spracúva sa", ton: "priebeh" },
  bez_prilohy: { text: "Bez prílohy", ton: "pozor" },
  duplicita: { text: "Už vo Fakteri je", ton: "pozor" },
  potvrdenie: { text: "Potvrdenie preposielania", ton: "pozor" },
  chyba: { text: "Nepodarilo sa", ton: "chyba" },
  odmietnute: { text: "Odmietnuté — nepovolený odosielateľ", ton: "chyba" },
};

/**
 * Adresa, na ktorú si používateľ prepošle mail od dodávateľa. Denník posledných
 * mailov je tu zámerne — bez neho by pri nedoručenom doklade nebolo kam pozrieť.
 */
export function PrijemMailom({
  predvoleneOtvorene = false,
}: { predvoleneOtvorene?: boolean } = {}) {
  const { t, jazyk } = useT();
  const klik = useKlikNaRiadok();
  const [stav, setStav] = useState<StavPrijmuMailom | null>(null);
  const [otvorene, setOtvorene] = useState(predvoleneOtvorene);
  const [skopirovane, setSkopirovane] = useState(false);
  const [pracuje, setPracuje] = useState(false);
  const [zdroj, setZdroj] = useState<Record<string, string>>({});
  const [povoleni, setPovoleni] = useState("");
  const [bezDokladu, setBezDokladu] = useState(false);
  const nacitajZdroj = useServerFn(zdrojovyMailFn);
  const ulozPovolenych = useServerFn(povoleniOdosielateliaFn);
  useEffect(() => {
    const cid = getActiveCompanyId();
    if (!cid) return;
    ulozPovolenych({ data: { company_id: cid } })
      .then((r) => {
        setPovoleni(r.zoznam.join("\n"));
        setBezDokladu(r.ukladatBezDokladu);
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const nacitaj = useServerFn(stavPrijmuMailom);
  const prepni = useServerFn(prepniPrijemMailom);
  const obnov = useServerFn(obnovAdresuNaDoklady);
  const nastavVlastnu = useServerFn(nastavVlastnuAdresu);

  const [upravujem, setUpravujem] = useState(false);
  const [dalsieOtvorene, setDalsieOtvorene] = useState(false);
  const [vlastna, setVlastna] = useState("");

  const [chyba, setChyba] = useState<string | null>(null);

  /* Firma sa dá prečítať až v prehliadači — pri prvom vykreslení ju ešte nemáme. */
  const [firmaId, setFirmaId] = useState<string | null>(null);
  useEffect(() => setFirmaId(getActiveCompanyId()), []);

  // Aktívna firma sa číta až pri volaní. Pri prvom vykreslení (server, hydratácia)
  // ešte v localStorage nemusí byť a zapamätaná hodnota by ostala navždy prázdna.
  async function obnovStav() {
    const cid = getActiveCompanyId();
    if (!cid) {
      setChyba(t("Najprv vyberte firmu."));
      return;
    }
    try {
      setChyba(null);
      setStav(await nacitaj({ data: { company_id: cid } }));
    } catch (e: any) {
      const m = t(e?.message ?? "Adresu na doklady sa nepodarilo načítať");
      setChyba(m);
      toast.error(m);
    }
  }

  useEffect(() => {
    if (otvorene && !stav) obnovStav(); /* eslint-disable-next-line */
  }, [otvorene]);

  async function kopiruj() {
    if (!stav) return;
    await navigator.clipboard.writeText(stav.adresa).catch(() => {});
    setSkopirovane(true);
    setTimeout(() => setSkopirovane(false), 2000);
  }

  return (
    <>
      {/* Potvrdenie je nad kartou a nie v nej — keď je karta zavretá, kód by
          človek nikdy nenašiel. */}
      <PotvrdeniePreposielania companyId={firmaId} pocuvat={otvorene} />

      <div className="mb-4 rounded-xl border border-border bg-card">
        <button
          onClick={() => setOtvorene((o) => !o)}
          className="flex w-full items-center justify-between gap-2 rounded-xl p-4 text-left hover:bg-accent/50"
        >
          <span className="flex items-center gap-2 text-sm font-semibold">
            <Mail className="h-4 w-4 text-primary" />
            {t("Posielanie dokladov e-mailom")}
          </span>
          {otvorene ? (
            <ChevronUp className="h-4 w-4 text-muted-foreground" />
          ) : (
            <ChevronDown className="h-4 w-4 text-muted-foreground" />
          )}
        </button>

        {otvorene && (
          <div className="border-t border-border p-4">
            {chyba ? (
              <div className="text-sm text-destructive">{chyba}</div>
            ) : !stav ? (
              <NacitavanieStav className="py-6" />
            ) : (
              <>
                <p className="text-sm text-muted-foreground">
                  {t("Prepošlite mail od dodávateľa na túto adresu — doklad sa prečíta a počká v")}{" "}
                  <Link to="/nespracovane" className="text-primary underline underline-offset-2">
                    {t("Nespracovaných dokladoch")}
                  </Link>{" "}
                  {t("s vyplneným dodávateľom, číslom a sumami. Tam ho zaradíte a zaúčtujete.")}
                </p>

                <p className="mt-2 text-xs text-muted-foreground">
                  {t("Spoločná adresa firmy — doklady z nej vidia všetci členovia firmy.")}
                  {stav.created_at && (
                    <>
                      {" "}
                      {t("Adresu automaticky vytvoril Faktero")}{" "}
                      {new Date(stav.created_at).toLocaleDateString(lokalJazyka(jazyk), { timeZone: TZ })}{" "}
                      {t("pri prvom otvorení tejto stránky.")}
                    </>
                  )}
                </p>

                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <code className="rounded-md border border-border bg-muted px-3 py-2 text-sm font-semibold">
                    {stav.adresa}
                  </code>
                  <button
                    onClick={kopiruj}
                    className="inline-flex items-center gap-1.5 rounded-md border border-input bg-card px-3 py-2 text-sm font-semibold hover:bg-accent"
                  >
                    {skopirovane ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                    {skopirovane ? t("Skopírované") : t("Kopírovať")}
                  </button>
                  {stav.smie_spravovat && (
                  <>
                  <button
                    disabled={pracuje}
                    onClick={async () => {
                      const cid = getActiveCompanyId();
                      if (!cid) return;
                      if (
                        !(await potvrd(t("Stará adresa okamžite prestane platiť pre celú firmu. Vyrobiť novú?")))
                      )
                        return;
                      setPracuje(true);
                      try {
                        await obnov({ data: { company_id: cid } });
                        await obnovStav();
                        toast.success(t("Adresa je nová"));
                      } catch (e: any) {
                        toast.error(t(e?.message ?? "Nepodarilo sa"));
                      } finally {
                        setPracuje(false);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 rounded-md border border-input bg-card px-3 py-2 text-sm font-semibold hover:bg-accent disabled:opacity-60"
                    title={t("Použite, keď sa adresa dostane tam, kam nemala.")}
                  >
                    <RefreshCw className="h-4 w-4" /> {t("Nová adresa")}
                  </button>
                  <button
                    onClick={() => {
                      setVlastna(stav.local_part);
                      setUpravujem((u) => !u);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-md border border-input bg-card px-3 py-2 text-sm font-semibold hover:bg-accent"
                    title={t("Namiesto vygenerovanej si zvoľte vlastnú.")}
                  >
                    <Pencil className="h-4 w-4" /> {upravujem ? t("Zavrieť") : t("Zvoliť vlastnú")}
                  </button>
                  </>
                  )}
                  <label
                    className="ml-auto inline-flex items-center gap-2 text-sm"
                    title={
                      stav.smie_spravovat
                        ? undefined
                        : t("Adresu firmy môže meniť len majiteľ, admin alebo účtovník.")
                    }
                  >
                    <input
                      type="checkbox"
                      checked={stav.active}
                      disabled={pracuje || !stav.smie_spravovat}
                      onChange={async (e) => {
                        const cid = getActiveCompanyId();
                        if (!cid) return;
                        setPracuje(true);
                        try {
                          await prepni({ data: { company_id: cid, active: e.target.checked } });
                          await obnovStav();
                        } catch (err: any) {
                          toast.error(t(err?.message ?? "Nepodarilo sa"));
                        } finally {
                          setPracuje(false);
                        }
                      }}
                    />
                    {t("Príjem zapnutý")}
                  </label>
                </div>

                {!stav.smie_spravovat && (
                  <p className="mt-2 text-xs text-muted-foreground">
                    {t("Adresu firmy môže meniť len majiteľ, admin alebo účtovník.")}
                  </p>
                )}

                {stav.dalsie.length > 0 && (
                  <div className="mt-3 rounded-md border border-border">
                    <button
                      type="button"
                      onClick={() => setDalsieOtvorene((o) => !o)}
                      className="flex w-full items-center justify-between gap-2 rounded-md px-3 py-2 text-left text-sm font-medium hover:bg-accent/50"
                    >
                      <span>
                        {t("Ďalšie adresy tejto firmy (staršie)")} ({stav.dalsie.length})
                      </span>
                      {dalsieOtvorene ? (
                        <ChevronUp className="h-4 w-4 text-muted-foreground" />
                      ) : (
                        <ChevronDown className="h-4 w-4 text-muted-foreground" />
                      )}
                    </button>
                    {dalsieOtvorene && (
                      <div className="border-t border-border px-3 py-2">
                        <p className="text-xs text-muted-foreground">
                          {t(
                            "Kedysi mal každý používateľ vlastnú adresu. Stále fungujú — doklady z nich idú do tejto firmy. Novým dodávateľom dávajte spoločnú adresu vyššie.",
                          )}
                        </p>
                        <ul className="mt-2 space-y-1.5">
                          {stav.dalsie.map((d) => (
                            <li key={d.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                              <code className="min-w-0 break-all font-medium">{d.adresa}</code>
                              <span className="text-xs text-muted-foreground">
                                {d.last_received_at
                                  ? `${t("posledný mail")} ${new Date(d.last_received_at).toLocaleDateString(lokalJazyka(jazyk), { timeZone: TZ })}`
                                  : t("zatiaľ bez mailu")}
                              </span>
                              <label className="ml-auto inline-flex items-center gap-2 text-xs">
                                <input
                                  type="checkbox"
                                  checked={d.active}
                                  disabled={pracuje || !stav.smie_spravovat}
                                  onChange={async (e) => {
                                    const cid = getActiveCompanyId();
                                    if (!cid) return;
                                    const zapnut = e.target.checked;
                                    if (
                                      !zapnut &&
                                      !(await potvrd(
                                        t("Maily na túto adresu sa prestanú prijímať. Vypnúť?"),
                                      ))
                                    )
                                      return;
                                    setPracuje(true);
                                    try {
                                      await prepni({
                                        data: { company_id: cid, active: zapnut, address_id: d.id },
                                      });
                                      await obnovStav();
                                    } catch (err: any) {
                                      toast.error(t(err?.message ?? "Nepodarilo sa"));
                                    } finally {
                                      setPracuje(false);
                                    }
                                  }}
                                />
                                {t("Príjem zapnutý")}
                              </label>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}

                {upravujem && (
                  <form
                    className="mt-3 rounded-md border border-border bg-muted/20 p-3"
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const cid = getActiveCompanyId();
                      if (!cid) return;
                      setPracuje(true);
                      try {
                        await nastavVlastnu({ data: { company_id: cid, local_part: vlastna } });
                        await obnovStav();
                        setUpravujem(false);
                        toast.success(t("Adresa je nastavená"));
                      } catch (err: any) {
                        toast.error(t(err?.message ?? "Nepodarilo sa"));
                      } finally {
                        setPracuje(false);
                      }
                    }}
                  >
                    <label className="block text-sm font-medium">{t("Vlastná adresa")}</label>
                    <div className="mt-1 flex flex-wrap items-center gap-2">
                      <input
                        autoFocus
                        value={vlastna}
                        onChange={(e) => setVlastna(e.target.value)}
                        placeholder={t("napr. doklady-2026")}
                        className="w-full max-w-xs rounded-md border border-input bg-background px-3 py-2 text-sm"
                      />
                      <span className="text-sm text-muted-foreground">@{stav.podomena}</span>
                      <button
                        type="submit"
                        disabled={pracuje}
                        className="rounded-md bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary-hover disabled:opacity-60"
                      >
                        {t("Uložiť")}
                      </button>
                    </div>
                    {/* Náhľad ukazuje, čo z toho naozaj bude — diakritika, medzery
                      a veľké písmená sa opravia ticho, nech používateľ nehádа. */}
                    {vlastna.trim() !== "" &&
                      (() => {
                        const o = overVlastnyLocalPart(vlastna);
                        return o.ok ? (
                          <p className="mt-2 text-xs text-muted-foreground">
                            {t("Adresa bude:")}{" "}
                            <code className="font-medium text-foreground">
                              {o.hodnota}@{stav.podomena}
                            </code>
                          </p>
                        ) : (
                          <p className="mt-2 text-xs text-destructive">{t(o.chyba)}</p>
                        );
                      })()}
                    <p className="mt-2 text-xs text-muted-foreground">
                      {t(
                        "Krátku a uhádnuteľnú adresu si vie domyslieť aj cudzí človek a poslať vám doklad. Ak nechcete riskovať, nechajte tú vygenerovanú s náhodným koncom — alebo si do vlastnej pridajte nejaké svoje číslo.",
                      )}
                    </p>
                  </form>
                )}

                <p className="mt-2 text-xs text-muted-foreground">
                  {t(
                    "Adresu si nechajte pre seba — kto ju pozná, môže vám do prijatých faktúr poslať doklad. Ak sa dostane von, vyrobte si novú.",
                  )}
                </p>

                <div className="mt-4 rounded-md border border-border p-3">
                  <div className="text-sm font-semibold">
                    {t("Povolení odosielatelia")}
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {t(
                      "Jedna adresa alebo doména (napr. @dodavatel.sk) na riadok. Prázdne = doklad prijme od kohokoľvek, kto adresu pozná.",
                    )}
                  </p>
                  <textarea
                    value={povoleni}
                    onChange={(e) => setPovoleni(e.target.value)}
                    rows={3}
                    className="mt-2 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                    placeholder={"fakturacia@dodavatel.sk\n@orange.sk"}
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await ulozPovolenych({
                          data: {
                            company_id: getActiveCompanyId()!,
                            zoznam: povoleni
                              .split(/[\n,;]+/)
                              .map((x) => x.trim())
                              .filter(Boolean),
                          },
                        });
                        toast.success(t("Uložené"));
                      } catch (e: any) {
                        toast.error(t(e?.message ?? "Nepodarilo sa"));
                      }
                    }}
                    className="mt-2 rounded-md border border-input bg-card px-3 py-1.5 text-sm font-semibold hover:bg-accent"
                  >
                    {t("Uložiť odosielateľov")}
                  </button>
                </div>

                <label className="mt-3 flex items-start gap-2 rounded-md border border-border p-3 text-sm">
                  <input
                    type="checkbox"
                    checked={bezDokladu}
                    onChange={async (e) => {
                      const v = e.target.checked;
                      setBezDokladu(v);
                      try {
                        await ulozPovolenych({
                          data: { company_id: getActiveCompanyId()!, ukladat_bez_dokladu: v },
                        });
                        toast.success(t("Uložené"));
                      } catch (err: any) {
                        setBezDokladu(!v);
                        toast.error(t(err?.message ?? "Nepodarilo sa"));
                      }
                    }}
                    className="mt-0.5 h-4 w-4 rounded border-input"
                  />
                  <span>
                    <span className="font-medium">{t("Ukladať aj e-maily bez dokladu")}</span>
                    <span className="block text-xs text-muted-foreground">
                      {t(
                        "Mail bez PDF či fotky dokladu (napr. faktúra priamo v texte alebo len odkaz na stiahnutie) sa uloží do Nespracovaných ako PDF s textom mailu. Inak ostane len v zozname posledných mailov.",
                      )}
                    </span>
                  </span>
                </label>

                <div className="mt-4">
                  <div className="mb-2 text-sm font-semibold">
                    {t("Posledné maily")}
                  </div>
                  {stav.spravy.length === 0 ? (
                    <div className="text-sm text-muted-foreground">
                      {t("Zatiaľ nič neprišlo")}
                      {stav.last_received_at
                        ? ""
                        : ` ${t("— skúste si na tú adresu poslať prvý doklad.")}`}
                    </div>
                  ) : (
                    <ul className="space-y-1.5">
                      {stav.spravy.map((s) => {
                        const st = STAVY[s.status] ?? { text: s.status, ton: "neutralny" as TonStavu };
                        // Klik na riadok len vtedy, keď z mailu vznikol práve jeden doklad.
                        const ciele: CielDetailu[] = [
                          ...(s.created_nespracovane_ids ?? []).slice(0, 1).map((id) => ({ to: "/nespracovane/$id", params: { id } }) as CielDetailu),
                          ...(s.created_invoice_ids ?? []).slice(0, 1).map((id) => ({ to: "/prijate-faktury/$id", params: { id } }) as CielDetailu),
                          ...(s.created_other_ids ?? []).slice(0, 1).map((id) => ({ to: "/ostatne-doklady/novy", search: { id } }) as CielDetailu),
                        ];
                        const p = klik(ciele.length === 1 ? ciele[0] : null);
                        return (
                          /*
                            Každý riadok má rovnakú stavbu: hore dátum, odosielateľ a stav
                            (vpravo), pod tým predmet a v treťom riadku odkazy. Predtým bolo
                            všetko v jednom zalamovanom rade a na mobile sa rozpadlo náhodne.
                          */
                          <li
                            key={s.id}
                            {...p}
                            className={cn(p.className, "border-b border-border/60 pb-1.5 text-sm last:border-0")}
                          >
                            <div className="flex items-baseline gap-2">
                              <span className="min-w-0 flex-1 truncate">
                                <span className="text-muted-foreground">
                                  {new Date(s.received_at).toLocaleString(lokalJazyka(jazyk), { timeZone: TZ })}
                                </span>{" "}
                                <span className="font-medium">{s.from_email ?? t("neznámy")}</span>
                              </span>
                              <StavOdznak ton={st.ton} maly className="shrink-0 self-center">
                                {t(st.text)}
                              </StavOdznak>
                            </div>
                            {s.subject ? (
                              <div className="truncate text-muted-foreground">{s.subject}</div>
                            ) : null}
                            {stav.dalsie.length > 0 && s.adresa ? (
                              <div className="truncate text-xs text-muted-foreground">
                                {t("na adresu")} {s.adresa}
                              </div>
                            ) : null}
                            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 text-xs">
                              {(s.created_nespracovane_ids?.length ?? 0) > 0 && (
                                <Link
                                  to="/nespracovane/$id"
                                  params={{ id: s.created_nespracovane_ids![0]! }}
                                  className="text-primary hover:underline"
                                >
                                  {t("otvoriť v Nespracovaných")}
                                </Link>
                              )}
                              {s.created_invoice_ids?.length > 0 && (
                                <Link
                                  to="/prijate-faktury/$id"
                                  params={{ id: s.created_invoice_ids[0]! }}
                                  className="text-primary hover:underline"
                                >
                                  {t("otvoriť doklad")}
                                </Link>
                              )}
                              {s.created_other_ids?.length > 0 && (
                                <Link
                                  to="/ostatne-doklady/novy"
                                  search={{ id: s.created_other_ids[0]! }}
                                  className="text-primary hover:underline"
                                >
                                  {t("otvoriť iný doklad")}
                                </Link>
                              )}
                              <button
                                type="button"
                                onClick={async () => {
                                  if (zdroj[s.id] !== undefined) {
                                    const n = { ...zdroj };
                                    delete n[s.id];
                                    setZdroj(n);
                                    return;
                                  }
                                  try {
                                    const r = await nacitajZdroj({
                                      data: { company_id: getActiveCompanyId()!, id: s.id },
                                    });
                                    setZdroj({ ...zdroj, [s.id]: r.text });
                                  } catch (e: any) {
                                    toast.error(t(e?.message ?? "Mail sa nepodarilo načítať"));
                                  }
                                }}
                                className="text-xs text-primary hover:underline"
                              >
                                {zdroj[s.id] !== undefined
                                  ? t("skryť e-mail")
                                  : t("zobraziť e-mail")}
                              </button>
                            </div>
                            {s.detail && (
                              <div className="text-xs text-muted-foreground">{t(s.detail)}</div>
                            )}
                            {zdroj[s.id] !== undefined && (
                              <pre className="mt-1 max-h-64 w-full overflow-auto whitespace-pre-wrap rounded-md bg-muted/50 p-2 text-xs">
                                {zdroj[s.id]}
                              </pre>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              </>
            )}
          </div>
        )}
      </div>

      <RozdelovacMailov />
    </>
  );
}
