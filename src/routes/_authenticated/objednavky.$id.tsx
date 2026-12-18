import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useKlikNaRiadok } from "@/hooks/useKlikNaRiadok";
import { cn } from "@/lib/utils";
import { preloz, lokalJazyka } from "@/lib/i18n/jazyk";
import { useT } from "@/lib/i18n/useT";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { PageBody } from "@/components/faktero/AppShell";
import {
  DocumentDetailHeader,
  MenuAkcia,
  MenuSkupina,
  MetaRiadok,
  PoTermine,
  PrimarnaAkcia,
} from "@/components/faktero/DocumentDetailHeader";
import { StavOdznak, tonStavu, type TonStavu } from "@/components/faktero/web/Stav";
import { ChybovyStav, NacitavanieStav } from "@/components/faktero/web/StavyObsahu";
import { PrilohyFaktury } from "@/components/faktero/PrilohyFaktury";
import { getActiveCompanyId } from "@/lib/faktero/active-company";
import {
  deleteSalesOrder,
  getSalesOrder,
  setSalesOrderStatus,
} from "@/lib/faktero/sales-orders.functions";
import {
  STAV_POPIS,
  jePoTermine,
  percentoVybavenia,
  saDaZmazat,
  zadanieZalohy,
  zostavaVybavit,
  type StavPrijatejObjednavky,
} from "@/lib/faktero/objednavky-odberatel";
import { FileText, Pencil, Trash2, Ban, Check, Receipt } from "lucide-react";
import { toast } from "sonner";
import { formatujCislo, formatujMnozstvo } from "@/lib/faktero/mena";
import { Kopirovatelne, TlacidloKopirovat } from "@/components/faktero/Kopirovat";
import { useFormatMenyFirmy } from "@/components/faktero/SuctyPoMenach";
import { potvrd, zadaj } from "@/lib/potvrdenie";
import { TlacObjednavky } from "@/components/faktero/TlacObjednavky";
import { DoobjednatZObjednavky } from "@/components/faktero/DoobjednatZObjednavky";
import { VydatTovarZObjednavky } from "@/components/faktero/VydatTovarZObjednavky";
import { VYDANIE_POPIS, stavVydania } from "@/lib/faktero/dodaci-list";
import { pdfDodaciehoListuFn, stornujDodaciListFn } from "@/lib/faktero/dodacie-listy.functions";

export const Route = createFileRoute("/_authenticated/objednavky/$id")({
  head: ({ match }) => ({ meta: [{ title: preloz(match.context.jazyk, "Objednávka — Faktero") }] }),
  component: OrderDetail,
});

/* Tón odznaku stavu prijatej objednávky (Stav.tsx nemá mapu pre objednávky). */
const TON_OBJEDNAVKY: Record<StavPrijatejObjednavky, TonStavu> = {
  draft: "neutralny",
  confirmed: "informacia",
  partially_invoiced: "pozor",
  completed: "uspech",
  cancelled: "zruseny",
};

function dnesLokalne(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function datum(s?: string | null) {
  if (!s) return "—";
  const [r, m, d] = s.split("-");
  return `${Number(d)}. ${Number(m)}. ${r}`;
}

function OrderDetail() {
  const { t, jazyk } = useT();
  const klik = useKlikNaRiadok();
  const { id } = Route.useParams();
  const nav = useNavigate();
  const nacitaj = useServerFn(getSalesOrder);
  const zmenStav = useServerFn(setSalesOrderStatus);
  const zmaz = useServerFn(deleteSalesOrder);
  const pdfDl = useServerFn(pdfDodaciehoListuFn);
  const stornoDl = useServerFn(stornujDodaciListFn);
  const [dlBusy, setDlBusy] = useState<string | null>(null);

  const [o, setO] = useState<any>(null);
  // Sumy v mene objednávky, faktúry v ich vlastnej (D-02) — nie natvrdo EUR.
  const menyFirmy = useFormatMenyFirmy();
  const suma = (n: unknown, mena: unknown = o?.currency) => menyFirmy.suma(Number(n) || 0, mena);
  const [loading, setLoading] = useState(true);
  const [chyba, setChyba] = useState<string | null>(null);
  const cid = useMemo(() => getActiveCompanyId(), []);
  const dnes = useMemo(dnesLokalne, []);

  const nacitajDetail = useCallback(() => {
    if (!cid) {
      setLoading(false);
      return;
    }
    setLoading(true);
    nacitaj({ data: { company_id: cid, id } })
      .then((d: any) => setO(d))
      .catch((e: any) => setChyba(e?.message ?? t("Objednávku sa nepodarilo načítať")))
      .finally(() => setLoading(false));
  }, [cid, id, nacitaj]);

  useEffect(nacitajDetail, [nacitajDetail]);

  if (loading) {
    return (
      <PageBody>
        <NacitavanieStav />
      </PageBody>
    );
  }
  if (chyba || !o) {
    return (
      <PageBody>
        <ChybovyStav
          className="rounded-xl border border-border bg-card"
          nadpis={chyba ?? "Objednávka sa nenašla."}
          akcia={
            <Link to="/objednavky" className="text-sm text-primary underline">
              {t("Späť na zoznam")}
            </Link>
          }
        />
      </PageBody>
    );
  }

  const stav = (o.stav_vypocitany ?? o.status) as StavPrijatejObjednavky;
  const polozky = o.sales_order_items ?? [];
  const percento = percentoVybavenia(polozky);
  const meska = jePoTermine(o.requested_date, stav, dnes);
  const zostavaNieco = polozky.some((p: any) => zostavaVybavit(p) > 0);
  const daSaFakturovat = zostavaNieco && stav !== "cancelled" && stav !== "draft";
  /* Vydanie zo skladu je samostatná informácia — stav objednávky sa riadi fakturáciou. */
  const vydanie = stavVydania(polozky);
  const daSaVydat = stav !== "cancelled" && stav !== "draft";

  async function stiahniDodaciList(dlId: string) {
    setDlBusy(dlId);
    try {
      const r = await pdfDl({ data: { company_id: cid!, id: dlId } });
      window.open(r.signedUrl, "_blank");
    } catch (e: any) {
      toast.error(e?.message ? t(e.message) : t("PDF sa nepodarilo vytvoriť"));
    } finally {
      setDlBusy(null);
    }
  }

  async function stornujDodaciList(dlId: string, cislo: string) {
    if (
      !(await potvrd(
        t("Stornovať dodací list {cislo}? Tovar sa vráti na sklad a vydané množstvo sa zníži.", { cislo }),
      ))
    )
      return;
    setDlBusy(dlId);
    try {
      await stornoDl({ data: { company_id: cid!, id: dlId } });
      toast.success(t("Dodací list stornovaný, tovar je späť na sklade."));
      nacitajDetail();
    } catch (e: any) {
      toast.error(e?.message ? t(e.message) : t("Dodací list sa nepodarilo stornovať."));
    } finally {
      setDlBusy(null);
    }
  }

  /**
   * Zálohová faktúra z objednávky — percento alebo suma s DPH zo zostatku.
   * Nie je daňový doklad a vybavenie objednávky neposúva; ostrú faktúru z
   * objednávky potom Faktero ponúkne s odpočtom tejto zálohy (keď je uhradená).
   */
  async function vystavZalohu() {
    const text = await zadaj(
      t("Výška zálohy — percento zo zostatku objednávky (napr. 30 %) alebo suma s DPH (napr. 500):"),
      { predvolene: "30 %", placeholder: "30 %" },
      { potvrdit: t("Pokračovať") },
    );
    if (text === null) return;
    const zadanie = zadanieZalohy(text);
    if (!zadanie) {
      toast.error(t("Zadajte percento do 100 % alebo kladnú sumu."));
      return;
    }
    nav({
      to: "/faktury/nova",
      search: {
        type: "proforma",
        sales_order: id,
        zaloha: "percento" in zadanie ? `${zadanie.percento}%` : String(zadanie.suma),
      },
    });
  }

  async function nastav(novy: "draft" | "confirmed" | "cancelled", otazka?: string) {
    if (otazka && !(await potvrd(otazka))) return;
    try {
      await zmenStav({ data: { company_id: cid!, id, status: novy } });
      nacitajDetail();
      toast.success(t("Stav objednávky zmenený"));
    } catch (e: any) {
      toast.error(e?.message ?? t("Stav sa nepodarilo zmeniť"));
    }
  }

  return (
    <>
      <DocumentDetailHeader
        title={t("Objednávka")}
        number={o.order_number}
        status={<StavOdznak ton={tonStavu(TON_OBJEDNAVKY, stav)}>{t(STAV_POPIS[stav])}</StavOdznak>}
        meta={
          <MetaRiadok
            polozky={[
              o.customers?.name ?? o.customer_name ? (
                <Kopirovatelne hodnota={o.customers?.name ?? o.customer_name} popis={t("Odberateľ")} />
              ) : (
                t("bez odberateľa")
              ),
              o.customer_order_number ? (
                <Kopirovatelne hodnota={o.customer_order_number} popis={t("Číslo objednávky")}>
                  {t("Objednávka odberateľa č. {cislo}", { cislo: o.customer_order_number })}
                </Kopirovatelne>
              ) : (
                t("Prijatá objednávka od odberateľa")
              ),
              o.order_date ? t("Objednané {datum}", { datum: datum(o.order_date) }) : null,
              o.requested_date ? (
                <PoTermine aktivne={meska}>{t("termín {datum}", { datum: datum(o.requested_date) })}</PoTermine>
              ) : null,
            ]}
          />
        }
        primaryAction={
          /* Potvrdenie a fakturácia sa nikdy neukazujú naraz (fakturovať sa dá až potvrdenú). */
          stav === "draft" ? (
            <PrimarnaAkcia onClick={() => nastav("confirmed")}>
              <Check /> {t("Potvrdiť")}
            </PrimarnaAkcia>
          ) : daSaFakturovat ? (
            <PrimarnaAkcia asChild>
              <Link to="/faktury/nova" search={{ sales_order: id }}>
                <FileText /> {t("Vyfakturovať")}
              </Link>
            </PrimarnaAkcia>
          ) : null
        }
        secondaryActions={
          <>
            <TlacObjednavky companyId={cid!} druh="prijata" id={id} zrusena={stav === "cancelled"} onOdoslane={nacitajDetail} />
            {daSaVydat && cid ? (
              <VydatTovarZObjednavky
                key={polozky.map((p: any) => `${p.id}:${p.delivered_quantity ?? 0}`).join("|")}
                companyId={cid}
                salesOrderId={id}
                polozky={polozky}
                onVystavene={nacitajDetail}
              />
            ) : null}
            {stav !== "draft" && stav !== "completed" && stav !== "cancelled" && cid ? (
              <DoobjednatZObjednavky companyId={cid} salesOrderId={id} />
            ) : null}
          </>
        }
        menuActions={
          <>
            {daSaFakturovat && (
              <MenuSkupina label={t("Fakturácia")}>
                <MenuAkcia ikona={Receipt} onClick={vystavZalohu}>
                  {t("Vystaviť zálohovú faktúru")}
                </MenuAkcia>
              </MenuSkupina>
            )}
            {stav !== "completed" && stav !== "cancelled" && (
              <MenuSkupina label={t("Úpravy")}>
                <MenuAkcia asChild>
                  <Link to="/objednavky/nova" search={{ id }}>
                    <Pencil className="h-4 w-4" /> {t("Upraviť")}
                  </Link>
                </MenuAkcia>
              </MenuSkupina>
            )}
            <MenuSkupina>
              {stav !== "cancelled" && stav !== "completed" && (
                <MenuAkcia
                  ikona={Ban}
                  onClick={() =>
                    nastav(
                      "cancelled",
                      t("Zrušiť objednávku? Rezervácie tovaru sa uvoľnia, objednávka ostane v zozname."),
                    )
                  }
                >
                  {t("Zrušiť objednávku")}
                </MenuAkcia>
              )}
              {saDaZmazat(stav) && (
                <MenuAkcia
                  ikona={Trash2}
                  nebezpecna
                  onClick={async () => {
                    if (!(await potvrd(t("Zmazať rozpracovanú objednávku?")))) return;
                    try {
                      await zmaz({ data: { company_id: cid!, id } });
                      nav({ to: "/objednavky" });
                    } catch (e: any) {
                      toast.error(e?.message ?? t("Objednávku sa nepodarilo zmazať"));
                    }
                  }}
                >
                  {t("Zmazať")}
                </MenuAkcia>
              )}
            </MenuSkupina>
          </>
        }
      />
      <PageBody>
        <div className="space-y-4">
          {/* Prehľad */}
          <div className="grid gap-3 sm:grid-cols-4">
            <Karta popis={t("Stav")}>
              <StavOdznak ton={tonStavu(TON_OBJEDNAVKY, stav)}>{t(STAV_POPIS[stav])}</StavOdznak>
              {vydanie !== "nevydane" && (
                <div className="mt-1 text-xs font-normal text-muted-foreground">{t(VYDANIE_POPIS[vydanie])}</div>
              )}
            </Karta>
            <Karta popis={t("Hodnota objednávky")}>
              <Kopirovatelne hodnota={formatujCislo(Number(o.total) || 0, 2)} popis={t("Hodnota objednávky")}>
                <span className="suma">{suma(o.total)}</span>
              </Kopirovatelne>
            </Karta>
            <Karta popis={t("Zostáva vyfakturovať (s DPH)")}>
              <Kopirovatelne
                hodnota={formatujCislo(Number(o.zostava_s_dph ?? o.zostava) || 0, 2)}
                popis={t("Zostáva vyfakturovať (s DPH)")}
              >
                <span className={o.zostava > 0 ? "suma" : "suma fk-text-uspech"}>
                  {suma(o.zostava_s_dph ?? o.zostava)}
                </span>
              </Kopirovatelne>
            </Karta>
            <Karta popis={t("Vybavené")}>
              <div className="flex items-center gap-2">
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full rounded-full bg-primary"
                    style={{ width: `${percento}%` }}
                  />
                </div>
                <span className="text-sm tabular-nums">{percento} %</span>
              </div>
            </Karta>
          </div>

          {meska && (
            <div className="fk-oznam fk-oznam-chyba rounded-lg px-3 py-2 text-sm">
              {t("Požadovaný termín {datum} už uplynul a objednávka nie je vybavená.", { datum: datum(o.requested_date) })}
            </div>
          )}

          {/* Údaje */}
          <div className="rounded-xl border border-border bg-card p-4 text-sm">
            <dl className="grid gap-3 sm:grid-cols-3">
              <Udaj popis={t("Objednané")}>
                <Kopirovatelne hodnota={datum(o.order_date)} popis={t("Objednané")} />
              </Udaj>
              <Udaj popis={t("Požadovaný termín")}>
                <Kopirovatelne hodnota={datum(o.requested_date)} popis={t("Požadovaný termín")} />
              </Udaj>
              <Udaj popis={t("Zákazka")}>
                {o.jobs ? (
                  <span className="group/kop inline-flex max-w-full items-center">
                    <Link
                      to="/zakazky/$id"
                      params={{ id: o.job_id }}
                      className="min-w-0 text-primary hover:underline"
                    >
                      {o.jobs.job_number} — {o.jobs.name}
                    </Link>
                    <TlacidloKopirovat hodnota={o.jobs.job_number} popis={t("Číslo zákazky")} />
                  </span>
                ) : (
                  "—"
                )}
              </Udaj>
              {o.quote_id && (
                <Udaj popis={t("Vznikla z ponuky")}>
                  <Link
                    to="/ponuky/$id"
                    params={{ id: o.quote_id }}
                    className="text-primary hover:underline"
                  >
                    {t("zobraziť ponuku")}
                  </Link>
                </Udaj>
              )}
              {o.reserve_stock && <Udaj popis={t("Sklad")}>{t("tovar sa rezervuje")}</Udaj>}
            </dl>
            {o.note && (
              <div className="group/kop mt-3 flex items-start gap-2">
                <p className="min-w-0 flex-1 whitespace-pre-wrap text-muted-foreground">{o.note}</p>
                <TlacidloKopirovat hodnota={o.note} popis={t("Poznámka")} />
              </div>
            )}
          </div>

          {/* Položky — v úzkom kontajneri karty, od 560 px tabuľka (bez vodorovného posúvania). */}
          <div className="@container min-w-0 rounded-xl border border-border bg-card">
            <ul className="divide-y divide-border text-sm @min-[560px]:hidden">
              {polozky.map((p: any) => {
                const zostava = zostavaVybavit(p);
                return (
                  <li key={p.id} className="min-w-0 px-4 py-3">
                    <div className="flex min-w-0 items-start justify-between gap-3">
                      <div className="min-w-0 break-words font-medium">{p.name}</div>
                      <div className="suma shrink-0 whitespace-nowrap text-right font-medium">
                        {suma(Number(p.quantity) * Number(p.unit_price))}
                      </div>
                    </div>
                    {p.description && (
                      <div className="break-words text-xs text-muted-foreground">{p.description}</div>
                    )}
                    <dl className="mt-1.5 grid grid-cols-4 gap-2 text-xs">
                      <div className="min-w-0">
                        <dt className="text-muted-foreground">{t("Objednané")}</dt>
                        <dd className="tabular-nums">
                          {formatujMnozstvo(p.quantity, lokalJazyka(jazyk))} {p.unit}
                        </dd>
                      </div>
                      <div className="min-w-0">
                        <dt className="text-muted-foreground">{t("Vydané")}</dt>
                        <dd className="tabular-nums">{formatujMnozstvo(p.delivered_quantity ?? 0, lokalJazyka(jazyk))}</dd>
                      </div>
                      <div className="min-w-0">
                        <dt className="text-muted-foreground">{t("Vyfakturované")}</dt>
                        <dd className="tabular-nums">{formatujMnozstvo(p.invoiced_quantity, lokalJazyka(jazyk))}</dd>
                      </div>
                      <div className="min-w-0">
                        <dt className="text-muted-foreground">{t("Zostáva")}</dt>
                        <dd className={`tabular-nums ${zostava > 0 ? "font-medium" : "fk-text-uspech"}`}>
                          {zostava > 0 ? formatujMnozstvo(zostava, lokalJazyka(jazyk)) : t("vybavené")}
                        </dd>
                      </div>
                    </dl>
                    <div className="mt-1 text-xs text-muted-foreground">
                      {t("Cena")} <span className="suma">{suma(p.unit_price)}</span>
                    </div>
                  </li>
                );
              })}
            </ul>
            <table className="hidden w-full text-sm @min-[560px]:table">
              <thead className="bg-muted/40 text-xs text-muted-foreground [&_th]:whitespace-nowrap">
                <tr className="border-b border-border">
                  <th className="px-4 py-2 text-left font-semibold">{t("Položka")}</th>
                  <th className="px-4 py-2 text-right font-semibold">{t("Objednané")}</th>
                  <th className="px-4 py-2 text-right font-semibold">{t("Vydané")}</th>
                  <th className="px-4 py-2 text-right font-semibold">{t("Vyfakturované")}</th>
                  <th className="px-4 py-2 text-right font-semibold">{t("Zostáva")}</th>
                  <th className="px-4 py-2 text-right font-semibold">{t("Cena")}</th>
                  <th className="px-4 py-2 text-right font-semibold">{t("Spolu")}</th>
                </tr>
              </thead>
              <tbody>
                {polozky.map((p: any) => {
                  const zostava = zostavaVybavit(p);
                  return (
                    <tr key={p.id} className="border-b border-border last:border-0">
                      <td className="px-4 py-2">
                        {p.name}
                        {p.description && (
                          <div className="text-xs text-muted-foreground">{p.description}</div>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2 text-right tabular-nums">
                        {formatujMnozstvo(p.quantity, lokalJazyka(jazyk))} {p.unit}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2 text-right tabular-nums">
                        {formatujMnozstvo(p.delivered_quantity ?? 0, lokalJazyka(jazyk))}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2 text-right tabular-nums">
                        {formatujMnozstvo(p.invoiced_quantity, lokalJazyka(jazyk))}
                      </td>
                      <td
                        className={`whitespace-nowrap px-4 py-2 text-right tabular-nums ${zostava > 0 ? "font-medium" : "fk-text-uspech"}`}
                      >
                        {zostava > 0 ? formatujMnozstvo(zostava, lokalJazyka(jazyk)) : t("vybavené")}
                      </td>
                      <td className="suma px-4 py-2 text-right">{suma(p.unit_price)}</td>
                      <td className="suma px-4 py-2 text-right">
                        {suma(Number(p.quantity) * Number(p.unit_price))}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Faktúry z objednávky */}
          <div className="rounded-xl border border-border bg-card p-4">
            <div className="mb-2 text-sm font-semibold">{t("Faktúry z tejto objednávky")}</div>
            {(o.faktury ?? []).length === 0 ? (
              <p className="text-sm text-muted-foreground">
                {t("Zatiaľ žiadna. Tlačidlo „Vyfakturovať\" prenesie do novej faktúry to, čo ešte zostáva.")}
              </p>
            ) : (
              <ul className="space-y-1 text-sm">
                {o.faktury.map((f: any) => {
                  const p = klik({ to: "/faktury/$id", params: { id: f.id } }, { klavesnica: false });
                  return (
                  <li key={f.id} {...p} className={cn("group/kop flex items-center justify-between gap-3", p.className)}>
                    <span className="inline-flex min-w-0 items-center">
                      <Link
                        to="/faktury/$id"
                        params={{ id: f.id }}
                        className="cislo-dokladu text-primary hover:underline"
                      >
                        {f.invoice_number}
                      </Link>
                      <TlacidloKopirovat hodnota={f.invoice_number} popis={t("Číslo faktúry")} />
                      {f.type === "proforma" && (
                        <span className="ml-2 text-xs text-muted-foreground">{t("zálohová")}</span>
                      )}
                      {f.status === "cancelled" && (
                        <span className="ml-2 text-xs text-muted-foreground">{t("stornovaná")}</span>
                      )}
                    </span>
                    <span className="whitespace-nowrap text-muted-foreground">
                      {datum(f.issue_date)} ·{" "}
                      <span className="suma text-foreground">{suma(f.total, f.currency ?? o.currency)}</span>
                    </span>
                  </li>
                  );
                })}
              </ul>
            )}
          </div>

          {/* Dodacie listy (výdajky) z objednávky */}
          <div className="rounded-xl border border-border bg-card p-4">
            <div className="mb-2 text-sm font-semibold">{t("Dodacie listy z tejto objednávky")}</div>
            {(o.dodacie_listy ?? []).length === 0 ? (
              <p className="text-sm text-muted-foreground">
                {t("Zatiaľ žiadny. „Vydať tovar (dodací list)\" vydá tovar zo skladu a vystaví dodací list.")}
              </p>
            ) : (
              <ul className="space-y-1 text-sm">
                {o.dodacie_listy.map((d: any) => {
                  const stornovany = d.status === "cancelled";
                  return (
                    <li key={d.id} className="group/kop flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                      <span className="inline-flex min-w-0 items-center">
                        <span className={cn("cislo-dokladu", stornovany && "text-muted-foreground line-through")}>
                          {d.delivery_note_number}
                        </span>
                        <TlacidloKopirovat hodnota={d.delivery_note_number} popis={t("Číslo dodacieho listu")} />
                        {stornovany && <span className="ml-2 text-xs text-muted-foreground">{t("stornovaný")}</span>}
                      </span>
                      <span className="flex flex-wrap items-center gap-3 text-muted-foreground">
                        <span className="whitespace-nowrap">
                          {datum(d.issue_date)} · {t("Položiek: {n}", { n: (d.delivery_note_items ?? []).length })}
                          {d.s_cenami ? ` · ${t("s cenami")}` : ""}
                        </span>
                        <button
                          type="button"
                          className="text-primary hover:underline disabled:opacity-60"
                          disabled={dlBusy !== null}
                          onClick={() => stiahniDodaciList(d.id)}
                        >
                          {dlBusy === d.id ? t("Generujem…") : t("PDF")}
                        </button>
                        {!stornovany && (
                          <button
                            type="button"
                            className="fk-text-chyba hover:underline disabled:opacity-60"
                            disabled={dlBusy !== null}
                            onClick={() => stornujDodaciList(d.id, d.delivery_note_number)}
                          >
                            {t("Stornovať")}
                          </button>
                        )}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <PrilohyFaktury druh="sales_order" dokladId={id} mozeMenit={stav !== "cancelled"} />

        </div>
      </PageBody>
    </>
  );
}

function Karta({ popis, children }: { popis: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <div className="text-sm font-semibold text-muted-foreground">{popis}</div>
      <div className="mt-1 text-lg font-medium tabular-nums">{children}</div>
    </div>
  );
}

function Udaj({ popis, children }: { popis: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{popis}</dt>
      <dd className="mt-0.5">{children}</dd>
    </div>
  );
}
