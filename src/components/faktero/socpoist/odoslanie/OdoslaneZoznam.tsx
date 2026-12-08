/*
  Zoznam dokumentov odoslaných z Faktera do Sociálnej poisťovne (sp_odoslane)
  s detailom: odpoveď SP, neskoršia kontrola stavu v SP a obsah (XML).
*/
import { useCallback, useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { ChevronDown, ChevronRight, FileCode, Loader2, RefreshCw, SearchCheck } from "lucide-react";
import { useT } from "@/lib/i18n/useT";
import { lokalJazyka } from "@/lib/i18n/jazyk";
import { cn } from "@/lib/utils";
import {
  obnovStavOdoslaniaSpFn,
  obsahOdoslanehoSpFn,
  odoslaneSpFn,
} from "@/lib/faktero/socialna-poistovna.functions";
import { StavOdznak } from "@/components/faktero/web/Stav";
import { NacitavanieStav } from "@/components/faktero/web/StavyObsahu";
import { NahladXml } from "./NahladXml";
import { hlaskyOdpovede } from "./StavOdoslania";
import {
  NAZOV_DRUHU_ODOSLANIA,
  NAZOV_STAVU,
  TON_ODOSLANIA,
  ZoznamHlasok,
  chybaBox,
  eur,
  info,
  tlacidloObrys,
  varovanie,
} from "./spolocne";

type Riadok = {
  id: string;
  druh: string;
  nazov: string | null;
  obdobie: string | null;
  zdroj: string | null;
  stav: string;
  chyba: string | null;
  odpoved: any;
  suhrn: any;
  cislo_dokumentu_ezu: string | null;
  odoslane_at: string | null;
  created_at: string | null;
  odoslal_meno: string | null;
  stav_sp: { chyby?: string[]; varovania?: string[]; knr?: any[] | null } | null;
  stav_sp_at: string | null;
  pokusy: number | null;
};

export function OdoslaneZoznam({
  companyId,
  employeeId,
}: {
  companyId: string;
  employeeId?: string;
}) {
  const { t, jazyk } = useT();
  const nacitajFn = useServerFn(odoslaneSpFn);
  const [riadky, setRiadky] = useState<Riadok[] | null>(null);
  const [chyba, setChyba] = useState<string | null>(null);
  const [otvoreny, setOtvoreny] = useState<string | null>(null);
  const [obnovujem, setObnovujem] = useState(false);

  const nacitaj = useCallback(async () => {
    setObnovujem(true);
    try {
      const r = (await nacitajFn({
        data: { company_id: companyId, employee_id: employeeId, limit: 100 },
      })) as Riadok[];
      setRiadky(r);
      setChyba(null);
    } catch (e) {
      setChyba((e as Error)?.message ?? "Zoznam sa nepodarilo načítať.");
    } finally {
      setObnovujem(false);
    }
  }, [nacitajFn, companyId, employeeId]);

  useEffect(() => {
    void nacitaj();
  }, [nacitaj]);

  // Kým sa niečo odosiela, zoznam sa obnovuje sám.
  const odosiela = riadky?.some((r) => r.stav === "odosiela");
  useEffect(() => {
    if (!odosiela) return;
    const c = setTimeout(() => void nacitaj(), 3000);
    return () => clearTimeout(c);
  }, [odosiela, riadky, nacitaj]);

  const datum = (iso: string | null) =>
    iso
      ? new Date(iso).toLocaleString(lokalJazyka(jazyk), { dateStyle: "short", timeStyle: "short" })
      : "—";

  if (chyba && !riadky) return <p className={chybaBox}>{t(chyba)}</p>;
  if (!riadky) return <NacitavanieStav />;

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs text-muted-foreground">
          {riadky.length ? t("{n} odoslaných dokumentov", { n: riadky.length }) : null}
        </span>
        <button
          type="button"
          className={`${tlacidloObrys} px-2.5 py-1.5 text-xs`}
          onClick={() => void nacitaj()}
          disabled={obnovujem}
        >
          <RefreshCw className={cn("h-3.5 w-3.5", obnovujem && "animate-spin")} /> {t("Obnoviť")}
        </button>
      </div>
      {!riadky.length ? (
        <p className={info}>
          {employeeId
            ? t("Za tohto zamestnanca Faktero zatiaľ nič do Sociálnej poisťovne neodoslalo.")
            : t("Z Faktera zatiaľ nebol do Sociálnej poisťovne odoslaný žiadny dokument.")}
        </p>
      ) : (
        <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border">
          {riadky.map((r) => {
            const otvor = otvoreny === r.id;
            return (
              <li key={r.id} className="min-w-0">
                <button
                  type="button"
                  className="flex w-full min-w-0 items-start gap-2 px-3 py-2.5 text-left hover:bg-accent/50"
                  onClick={() => setOtvoreny(otvor ? null : r.id)}
                  aria-expanded={otvor}
                >
                  {otvor ? (
                    <ChevronDown className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                  ) : (
                    <ChevronRight className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="min-w-0 break-words text-sm font-semibold">
                        {r.nazov || t(NAZOV_DRUHU_ODOSLANIA[r.druh] ?? r.druh)}
                      </span>
                      <StavOdznak ton={TON_ODOSLANIA[r.stav] ?? "neutralny"} maly>
                        {t(NAZOV_STAVU[r.stav] ?? r.stav)}
                      </StavOdznak>
                    </div>
                    <div className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                      <span>{t(NAZOV_DRUHU_ODOSLANIA[r.druh] ?? r.druh)}</span>
                      {r.obdobie ? <span>{t("obdobie {o}", { o: r.obdobie })}</span> : null}
                      <span>{datum(r.odoslane_at ?? r.created_at)}</span>
                      {r.odoslal_meno ? <span>{r.odoslal_meno}</span> : null}
                      {r.cislo_dokumentu_ezu ? (
                        <span className="break-all">EZU {r.cislo_dokumentu_ezu}</span>
                      ) : null}
                    </div>
                    {r.chyba && !otvor ? (
                      <div className="mt-0.5 truncate text-xs text-destructive">{t(r.chyba)}</div>
                    ) : null}
                  </div>
                </button>
                {otvor ? (
                  <Detail companyId={companyId} r={r} datum={datum} poZmene={nacitaj} />
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function Detail({
  companyId,
  r,
  datum,
  poZmene,
}: {
  companyId: string;
  r: Riadok;
  datum: (iso: string | null) => string;
  poZmene: () => Promise<void>;
}) {
  const { t, jazyk } = useT();
  const obnovFn = useServerFn(obnovStavOdoslaniaSpFn);
  const obsahFn = useServerFn(obsahOdoslanehoSpFn);
  const [stavSp, setStavSp] = useState(r.stav_sp);
  const [stavSpAt, setStavSpAt] = useState(r.stav_sp_at);
  const [kontrolujem, setKontrolujem] = useState(false);
  const [obsah, setObsah] = useState<string | null>(null);
  const [nacitavamObsah, setNacitavamObsah] = useState(false);
  const [chyba, setChyba] = useState<string | null>(null);
  const { chyby, varovania } = hlaskyOdpovede(r.odpoved);

  async function skontroluj() {
    setKontrolujem(true);
    setChyba(null);
    try {
      const s = await obnovFn({ data: { company_id: companyId, id: r.id } });
      setStavSp(s as any);
      setStavSpAt(new Date().toISOString());
      void poZmene();
    } catch (e) {
      setChyba((e as Error)?.message ?? "Stav sa nepodarilo zistiť.");
    } finally {
      setKontrolujem(false);
    }
  }

  async function ukazObsah() {
    setNacitavamObsah(true);
    setChyba(null);
    try {
      setObsah(((await obsahFn({ data: { company_id: companyId, id: r.id } })) as any).obsah ?? "");
    } catch (e) {
      setChyba((e as Error)?.message ?? "Obsah sa nepodarilo načítať.");
    } finally {
      setNacitavamObsah(false);
    }
  }

  const jeOznamenie = r.druh.startsWith("oznamenie");
  return (
    <div className="space-y-3 border-t border-border bg-muted/20 px-3 py-3 sm:pl-9">
      <dl className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-2">
        <Polozka nazov="Odoslané">{datum(r.odoslane_at ?? r.created_at)}</Polozka>
        <Polozka nazov="Odoslal">{r.odoslal_meno ?? "—"}</Polozka>
        <Polozka nazov="Zdroj">
          {r.zdroj === "subor" ? t("nahraný súbor") : t("formulár vo Fakteri")}
        </Polozka>
        <Polozka nazov="Číslo dokumentu v SP (EZU)">{r.cislo_dokumentu_ezu ?? "—"}</Polozka>
        {r.suhrn?.pocet != null ? <Polozka nazov="Počet riadkov">{r.suhrn.pocet}</Polozka> : null}
        {r.suhrn?.spolu != null ? (
          <Polozka nazov="Poistné spolu">{eur(r.suhrn.spolu, lokalJazyka(jazyk))}</Polozka>
        ) : null}
        {r.pokusy && r.pokusy > 1 ? <Polozka nazov="Pokusy">{r.pokusy}</Polozka> : null}
      </dl>

      {r.chyba ? <p className={r.stav === "neiste" ? varovanie : chybaBox}>{t(r.chyba)}</p> : null}
      <ZoznamHlasok nadpis="Chyby zo Sociálnej poisťovne" hlasky={chyby} druh="chyba" />
      <ZoznamHlasok nadpis="Varovania zo Sociálnej poisťovne" hlasky={varovania} druh="varovanie" />

      {r.stav === "neiste" ? (
        <p className={varovanie}>
          {t(
            "Nie je isté, či Sociálna poisťovňa dokument prijala. Pozrite v portáli SP, či je medzi podaniami. Ak nie je, odošlite ho znova z formulára alebo nahrajte súbor ešte raz — Faktero sa pred odoslaním opýta, či ste to overili.",
          )}
        </p>
      ) : r.stav === "chyba" ? (
        <p className={info}>
          {t(
            "Dokument SP nedostala. Odoslať znova ho treba z formulára alebo nahratím súboru — obsah sa z tohto zoznamu znova neposiela.",
          )}
        </p>
      ) : null}

      {stavSp ? (
        <div className="space-y-2">
          <div className="text-xs font-semibold text-muted-foreground">
            {t("Stav v SP (zistený {kedy})", { kedy: datum(stavSpAt) })}
          </div>
          {!stavSp.chyby?.length && !stavSp.varovania?.length && !stavSp.knr?.length ? (
            <p className={info}>
              {t("Sociálna poisťovňa k dokumentu neeviduje chyby ani varovania.")}
            </p>
          ) : null}
          <ZoznamHlasok nadpis="Chyby pri spracovaní v SP" hlasky={stavSp.chyby} druh="chyba" />
          <ZoznamHlasok
            nadpis="Varovania pri spracovaní v SP"
            hlasky={stavSp.varovania}
            druh="varovanie"
          />
          {stavSp.knr?.length ? (
            <div className={varovanie}>
              <div className="font-semibold">
                {t("Chyby voči registru (KNR): {n}", { n: stavSp.knr.length })}
              </div>
              <pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap text-xs">
                {JSON.stringify(stavSp.knr, null, 1)}
              </pre>
            </div>
          ) : null}
        </div>
      ) : null}

      {chyba ? <p className={chybaBox}>{t(chyba)}</p> : null}

      <div className="flex flex-wrap gap-2">
        {r.cislo_dokumentu_ezu ? (
          <button
            type="button"
            className={`${tlacidloObrys} px-2.5 py-1.5 text-xs`}
            onClick={skontroluj}
            disabled={kontrolujem}
          >
            {kontrolujem ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <SearchCheck className="h-3.5 w-3.5" />
            )}
            {t("Skontrolovať stav v SP")}
          </button>
        ) : null}
        {obsah === null ? (
          <button
            type="button"
            className={`${tlacidloObrys} px-2.5 py-1.5 text-xs`}
            onClick={ukazObsah}
            disabled={nacitavamObsah}
          >
            {nacitavamObsah ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <FileCode className="h-3.5 w-3.5" />
            )}
            {jeOznamenie ? t("Zobraziť obsah") : t("Zobraziť XML")}
          </button>
        ) : null}
      </div>
      {obsah !== null ? (
        <div>
          <p className="mb-2 text-xs text-muted-foreground">
            {t("Obsah môže obsahovať rodné čísla — nezdieľajte ho.")}
          </p>
          <NahladXml
            xml={obsah}
            nazovSuboru={`${r.druh}-${r.obdobie ?? r.id.slice(0, 8)}.${jeOznamenie ? "json" : "xml"}`}
            otvorene
          />
        </div>
      ) : null}
    </div>
  );
}

function Polozka({ nazov, children }: { nazov: string; children: React.ReactNode }) {
  const { t } = useT();
  return (
    <div className="flex min-w-0 flex-wrap gap-x-2">
      <dt className="text-muted-foreground">{t(nazov)}:</dt>
      <dd className="min-w-0 break-words font-medium">{children}</dd>
    </div>
  );
}
