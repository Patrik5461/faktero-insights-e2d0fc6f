/*
  Sekcia „Sociálna poisťovňa“ na karte zamestnanca: prihlásenie, odhlásenie,
  zmena (registračné listy), registračné listy a poistné vzťahy zo SP
  a dokumenty odoslané z Faktera. Len slovenská firma s pripojenou SP.
*/
import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { CloudDownload, Loader2, LogIn, LogOut, PencilLine } from "lucide-react";
import { useT } from "@/lib/i18n/useT";
import { lokalJazyka } from "@/lib/i18n/jazyk";
import { useKrajinaDane } from "@/lib/faktero/krajina-firmy";
import { rlfoZamestnancaSpFn, stavSpFn } from "@/lib/faktero/socialna-poistovna.functions";
import { TYPY_RL, type TypRl } from "@/lib/faktero/socpoist/rlfo";
import { CESTA_NASTAVENI } from "@/lib/faktero/socpoist/upozornenia";
import type { IcpvItemDTO, PrehladRlfoDTO } from "@/lib/faktero/socpoist/typy";
import { OdoslaneZoznam } from "./OdoslaneZoznam";
import { chybaBox, info, karta, nadpisKarty, tlacidlo, tlacidloObrys } from "./spolocne";

type DataSp = { maRc: boolean; listy: PrehladRlfoDTO[]; icpv: IcpvItemDTO[] };

export function KartaZamestnancaSp({
  companyId,
  employeeId,
}: {
  companyId: string;
  employeeId: string;
}) {
  const krajina = useKrajinaDane();
  if (krajina !== "SK") return null;
  return <Sekcia companyId={companyId} employeeId={employeeId} />;
}

function Sekcia({ companyId, employeeId }: { companyId: string; employeeId: string }) {
  const { t, jazyk } = useT();
  const stavFn = useServerFn(stavSpFn);
  const rlfoFn = useServerFn(rlfoZamestnancaSpFn);
  const [stav, setStav] = useState<{ pripojene: boolean; mozeOdosielat: boolean } | null>(null);
  const [chybaStavu, setChybaStavu] = useState<string | null>(null);
  const [dataSp, setDataSp] = useState<DataSp | null>(null);
  const [nacitavam, setNacitavam] = useState(false);
  const [chybaSp, setChybaSp] = useState<string | null>(null);

  useEffect(() => {
    stavFn({ data: { company_id: companyId } })
      .then((s: any) =>
        setStav({
          pripojene: Boolean(s?.pripojenie?.token_koniec),
          mozeOdosielat: Boolean(s?.mozeOdosielat),
        }),
      )
      .catch((e) => setChybaStavu((e as Error)?.message ?? "Stav sa nepodarilo zistiť."));
  }, [stavFn, companyId]);

  async function nacitajZoSp() {
    setNacitavam(true);
    setChybaSp(null);
    try {
      setDataSp(
        (await rlfoFn({ data: { company_id: companyId, employee_id: employeeId } })) as DataSp,
      );
    } catch (e) {
      setChybaSp((e as Error)?.message ?? "Údaje zo Sociálnej poisťovne sa nepodarilo načítať.");
    } finally {
      setNacitavam(false);
    }
  }

  const datum = (s: string | null | undefined) =>
    s ? new Date(s).toLocaleDateString(lokalJazyka(jazyk)) : "—";

  // Modul Zamestnanci bez práva čítať SP (alebo iná chyba) — sekcia sa radšej neukáže.
  if (chybaStavu) return null;
  if (!stav) return null;

  const odkaz = (typ: TypRl) => ({
    to: "/socialna-poistovna/rlfo" as const,
    search: { employee: employeeId, typ },
  });

  return (
    <section className={`${karta} mt-4 max-w-3xl space-y-4`} aria-label={t("Sociálna poisťovňa")}>
      <div>
        <h2 className={nadpisKarty}>{t("Sociálna poisťovňa")}</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {t("Prihláška, odhláška a zmeny zamestnanca priamo do Sociálnej poisťovne.")}
        </p>
      </div>

      {!stav.pripojene ? (
        <p className={info}>
          {t("Sociálna poisťovňa nie je pripojená.")}{" "}
          <Link to={CESTA_NASTAVENI as any} className="font-semibold text-primary hover:underline">
            {t("Pripojiť v Nastaveniach")}
          </Link>
        </p>
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            <Link {...(odkaz("PA") as any)} className={tlacidlo}>
              <LogIn className="h-4 w-4" /> {t("Prihlásiť do SP")}
            </Link>
            <Link {...(odkaz("OD") as any)} className={tlacidloObrys}>
              <LogOut className="h-4 w-4" /> {t("Odhlásiť")}
            </Link>
            <Link {...(odkaz("ZM") as any)} className={tlacidloObrys}>
              <PencilLine className="h-4 w-4" /> {t("Zmena")}
            </Link>
            <Link {...(odkaz("PE") as any)} className={tlacidloObrys}>
              {t(TYPY_RL.PE)}
            </Link>
            <Link {...(odkaz("ZP") as any)} className={tlacidloObrys}>
              {t(TYPY_RL.ZP)}
            </Link>
          </div>
          {!stav.mozeOdosielat ? (
            <p className="text-xs text-muted-foreground">
              {t(
                "Formulár si môžete pripraviť a skontrolovať, odoslať ho môže správca firmy alebo používateľ s právom upravovať Zamestnancov.",
              )}
            </p>
          ) : null}

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                {t("Záznamy v Sociálnej poisťovni")}
              </h3>
              <button
                type="button"
                className={`${tlacidloObrys} px-2.5 py-1.5 text-xs`}
                onClick={nacitajZoSp}
                disabled={nacitavam}
              >
                {nacitavam ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <CloudDownload className="h-3.5 w-3.5" />
                )}
                {dataSp ? t("Načítať znova") : t("Načítať zo SP")}
              </button>
            </div>
            {chybaSp ? <p className={chybaBox}>{t(chybaSp)}</p> : null}
            {dataSp && !dataSp.maRc ? (
              <p className={info}>
                {t(
                  "Zamestnanec nemá v karte rodné číslo — Sociálna poisťovňa ho podľa neho hľadá. Doplňte ho v časti Citlivé údaje.",
                )}
              </p>
            ) : null}
            {dataSp?.maRc ? (
              <div className="space-y-3">
                <div>
                  <div className="mb-1 text-xs font-semibold text-muted-foreground">
                    {t("Poistné vzťahy (IČPV)")}
                  </div>
                  {dataSp.icpv.length ? (
                    <ul className="divide-y divide-border rounded-lg border border-border text-sm">
                      {dataSp.icpv.map((v, i) => (
                        <li key={v.id ?? i} className="flex flex-wrap gap-x-3 gap-y-0.5 px-3 py-2">
                          <span className="font-semibold">{v.typ_roly ?? "—"}</span>
                          <span className="text-muted-foreground">
                            {datum(v.datum_zaciatku)} –{" "}
                            {v.datum_ukoncenia ? datum(v.datum_ukoncenia) : t("trvá")}
                          </span>
                          {v.icpv ? (
                            <span className="break-all text-xs text-muted-foreground">
                              {t("IČPV {c}", { c: v.icpv })}
                            </span>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-sm text-muted-foreground">
                      {t("SP neeviduje u vášho VS žiadny poistný vzťah zamestnanca.")}
                    </p>
                  )}
                </div>
                <div>
                  <div className="mb-1 text-xs font-semibold text-muted-foreground">
                    {t("Registračné listy v SP")}
                  </div>
                  {dataSp.listy.length ? (
                    <ul className="divide-y divide-border rounded-lg border border-border text-sm">
                      {dataSp.listy.map((l, i) => (
                        <li
                          key={l.cislo_dokumentu_ezu ?? i}
                          className="flex flex-wrap gap-x-3 gap-y-0.5 px-3 py-2"
                        >
                          <span className="break-all font-semibold">
                            {l.cislo_dokumentu_ezu ?? "—"}
                          </span>
                          <span className="text-muted-foreground">{datum(l.cas_prijatia_ezu)}</span>
                          <span className="text-xs text-muted-foreground">
                            {t("stav akceptovania {a}, spracovania {s}", {
                              a: l.stav_akceptovania ?? "—",
                              s: l.stav_spracovania ?? "—",
                            })}
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-sm text-muted-foreground">
                      {t("SP neeviduje žiadny registračný list.")}
                    </p>
                  )}
                  <p className="mt-1 text-xs text-muted-foreground">
                    {t(
                      "Čísla stavov Sociálna poisťovňa nezverejňuje — uvádzame ich tak, ako prišli.",
                    )}
                  </p>
                </div>
              </div>
            ) : null}
          </div>

          <div className="space-y-2">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              {t("Odoslané z Faktera")}
            </h3>
            <OdoslaneZoznam companyId={companyId} employeeId={employeeId} />
          </div>
        </>
      )}
    </section>
  );
}
