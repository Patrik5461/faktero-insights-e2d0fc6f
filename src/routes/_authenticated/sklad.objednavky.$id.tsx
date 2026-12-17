import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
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
import { TlacObjednavky } from "@/components/faktero/TlacObjednavky";
import { getActiveCompanyId } from "@/lib/faktero/active-company";
import { listWarehousesForCompany } from "@/lib/faktero/stock.functions";
import {
  cancelPurchaseOrder,
  deletePurchaseOrder,
  getPurchaseOrder,
  receivePurchaseOrder,
  sendPurchaseOrder,
} from "@/lib/faktero/purchase-orders.functions";
import {
  listPrijateZObjednavky,
  vytvorPrijatuZObjednavky,
} from "@/lib/faktero/prijata-z-objednavky.functions";
import { prijemNadObjednane } from "@/lib/faktero/prijata-z-objednavky";
import { STAV_POPIS, type StavObjednavky } from "@/lib/faktero/objednavky-dodavatel";
import { FileInput, PackageCheck, Pencil, Send, Trash2, Truck, X } from "lucide-react";
import { formatovacMeny, formatujCislo, formatujJednotkovuCenu } from "@/lib/faktero/mena";
import { InfoKurzuSkladu, useKurzSkladu } from "@/components/faktero/KurzSkladu";
import { bankaZoZdroja, datumKurzu, popisKurzu } from "@/lib/faktero/sklad-mena";
import { potvrd } from "@/lib/potvrdenie";
import { Kopirovatelne, TlacidloKopirovat } from "@/components/faktero/Kopirovat";
import { datumNaDoklade } from "@/lib/faktero/faktura-jazyk";
import { useT } from "@/lib/i18n/useT";
import { preloz } from "@/lib/i18n/jazyk";
import { StavOdznak as StavWeb, tonStavu, type TonStavu } from "@/components/faktero/web/Stav";
import { NacitavanieStav } from "@/components/faktero/web/StavyObsahu";
import { EmptyState } from "@/components/faktero/ListControls";
import {
  BunkaPolozky,
  PolozkyHlavicka,
  PolozkyKontajner,
  RiadokPolozky,
} from "@/components/faktero/PolozkyResponzivne";

export const Route = createFileRoute("/_authenticated/sklad/objednavky/$id")({
  head: ({ match }) => ({ meta: [{ title: preloz(match.context.jazyk, "Objednávka — Faktero") }] }),
  component: PurchaseOrderDetail,
});

/** Tón stavu objednávky (texty ostávajú zo `STAV_POPIS`). */
const TON_OBJEDNAVKY: Record<StavObjednavky, TonStavu> = {
  draft: "neutralny",
  sent: "priebeh",
  partially_received: "pozor",
  received: "uspech",
  cancelled: "zruseny",
};

/** Dnešok v miestnom čase (RRRR-MM-DD) — deň prijatia. */
function dnesIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function suma(n: number, mena = "EUR") {
  return formatovacMeny(mena, "sk-SK")(n || 0);
}

function PurchaseOrderDetail() {
  const { t } = useT();
  const { id } = Route.useParams();
  const nav = useNavigate();
  const fetchOrder = useServerFn(getPurchaseOrder);
  const fetchWarehouses = useServerFn(listWarehousesForCompany);
  const doSend = useServerFn(sendPurchaseOrder);
  const doCancel = useServerFn(cancelPurchaseOrder);
  const doDelete = useServerFn(deletePurchaseOrder);
  const doReceive = useServerFn(receivePurchaseOrder);
  const fetchFaktury = useServerFn(listPrijateZObjednavky);
  const doFaktura = useServerFn(vytvorPrijatuZObjednavky);
  /* Prijaté faktúry vytvorené z tejto objednávky (väzba na položkách). */
  const [faktury, setFaktury] = useState<{
    faktury: any[];
    fakturovane: Record<string, number>;
    zostavaFakturovat: boolean;
  } | null>(null);

  const [data, setData] = useState<any>(null);
  const [warehouses, setWarehouses] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sprava, setSprava] = useState<string | null>(null);
  const [prijemSklad, setPrijemSklad] = useState("");
  const [prijem, setPrijem] = useState<Record<string, number>>({});
  /* Dátum dodacieho listu pri prijatí — k nemu kurz cudzej meny; prázdny = dnes. */
  const [datumDl, setDatumDl] = useState("");
  const kurzPrijmu = useKurzSkladu(data?.order?.currency ?? null, datumDl || dnesIso());

  const cid = useMemo(() => getActiveCompanyId(), []);

  const nacitaj = useCallback(() => {
    if (!cid) {
      setLoading(false);
      return;
    }
    return (
      fetchOrder({ data: { company_id: cid, id } })
        .then((d: any) => {
          setData(d);
          setPrijemSklad((s) => s || d?.order?.warehouse_id || "");
          // Predvyplní sa to, čo ešte neprišlo — najčastejší prípad je, že dorazí
          // celý zvyšok objednávky.
          const predvolba: Record<string, number> = {};
          (d?.items ?? []).forEach((it: any) => {
            if (it.zostava > 0) predvolba[it.id] = it.zostava;
          });
          setPrijem(predvolba);
          // Zoznam faktúr je doplnok — jeho chyba detail nezhodí.
          fetchFaktury({ data: { company_id: cid, id } })
            .then((f: any) => setFaktury(f))
            .catch(() => setFaktury(null));
        })
        /* Neexistujúca alebo cudzia objednávka: server ju odmietne a stránka
         ukáže „Objednávka sa nenašla". Bez zachytenia odišla chyba ako
         neošetrená výnimka do konzoly. */
        .catch(() => setData(null))
        .finally(() => setLoading(false))
    );
  }, [cid, id, fetchOrder, fetchFaktury]);

  useEffect(() => {
    nacitaj();
    if (cid)
      fetchWarehouses({ data: { company_id: cid } }).then((w: any) => setWarehouses(w ?? []));
  }, [nacitaj, cid, fetchWarehouses]);

  async function akcia(fn: () => Promise<any>, hlaska?: string) {
    setBusy(true);
    setError(null);
    setSprava(null);
    try {
      await fn();
      if (hlaska) setSprava(hlaska);
      await nacitaj();
    } catch (e: any) {
      setError(e?.message ?? t("Akcia zlyhala"));
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return (
      <PageBody>
        <NacitavanieStav />
      </PageBody>
    );
  }
  if (!data) {
    return (
      <PageBody>
        <div className="rounded-xl border border-border bg-card">
          <EmptyState icon={Truck} title="Objednávka sa nenašla." />
        </div>
      </PageBody>
    );
  }

  const o = data.order;
  const stav = o.status as StavObjednavky;
  const otvorena = stav === "sent" || stav === "partially_received";
  const meskaDodanie =
    otvorena &&
    !!o.expected_date &&
    new Date(o.expected_date) < new Date(new Date().toDateString());
  const riadkyNaPrijem = (data.items ?? []).filter((it: any) => it.zostava > 0);
  /* Cudzia mena: kurz na prijatie musí byť stiahnutý, inak sa nenaskladní. */
  const cudziaMena = kurzPrijmu.cudzia;
  const prijemBezKurzu = cudziaMena && kurzPrijmu.stav !== "ok";

  return (
    <>
      <DocumentDetailHeader
        title={t("Objednávka")}
        number={o.order_number}
        status={
          <StavWeb ton={tonStavu(TON_OBJEDNAVKY, stav)}>{t(STAV_POPIS[stav] ?? stav)}</StavWeb>
        }
        meta={
          <MetaRiadok
            polozky={[
              o.supplier_name ? (
                <Kopirovatelne hodnota={o.supplier_name} popis={t("Dodávateľ")} />
              ) : (
                t("Bez dodávateľa")
              ),
              t("Vystavená {datum}", { datum: datumNaDoklade(o.order_date) }),
              o.expected_date ? (
                <PoTermine aktivne={meskaDodanie}>
                  {t("dodanie {datum}", { datum: datumNaDoklade(o.expected_date) })}
                </PoTermine>
              ) : null,
            ]}
          />
        }
        primaryAction={
          stav !== "draft" && stav !== "cancelled" && faktury?.zostavaFakturovat ? (
            <PrimarnaAkcia
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setError(null);
                try {
                  const r: any = await doFaktura({ data: { company_id: cid!, id } });
                  nav({ to: "/prijate-faktury/$id/upravit", params: { id: r.id } });
                } catch (e: any) {
                  setError(e?.message ?? t("Akcia zlyhala"));
                  setBusy(false);
                }
              }}
            >
              <FileInput /> {t("Vytvoriť prijatú faktúru")}
            </PrimarnaAkcia>
          ) : stav === "draft" ? (
            <PrimarnaAkcia
              disabled={busy}
              onClick={() =>
                akcia(
                  () => doSend({ data: { company_id: cid!, id } }),
                  t("Objednávka je odoslaná — od teraz sa počíta ako tovar na ceste."),
                )
              }
            >
              <Send /> {t("Označiť ako odoslanú")}
            </PrimarnaAkcia>
          ) : null
        }
        secondaryActions={
          <TlacObjednavky companyId={cid!} druh="vydana" id={id} zrusena={stav === "cancelled"} onOdoslane={nacitaj} />
        }
        menuActions={
          <MenuSkupina>
            {stav === "draft" && (
              <MenuAkcia
                ikona={Pencil}
                disabled={busy}
                onClick={() => nav({ to: "/sklad/objednavky/nova", search: { id } })}
              >
                {t("Upraviť")}
              </MenuAkcia>
            )}
            {otvorena && (
              <MenuAkcia
                ikona={X}
                disabled={busy}
                onClick={() =>
                  akcia(
                    () => doCancel({ data: { company_id: cid!, id } }),
                    t("Objednávka je zrušená."),
                  )
                }
              >
                {t("Zrušiť objednávku")}
              </MenuAkcia>
            )}
            {/* Zrušená objednávka je len riadok v zozname — nech sa dá upratať.
                Či z nej neprišiel tovar, dozerá server. */}
            {(stav === "draft" || stav === "cancelled") && (
              <MenuAkcia
                ikona={Trash2}
                nebezpecna
                disabled={busy}
                onClick={async () => {
                  if (!(await potvrd(t("Naozaj zmazať objednávku?")))) return;
                  akcia(async () => {
                    await doDelete({ data: { company_id: cid!, id } });
                    nav({ to: "/sklad/objednavky" });
                  });
                }}
              >
                {t("Zmazať")}
              </MenuAkcia>
            )}
          </MenuSkupina>
        }
      />
      <PageBody>
        <div className="space-y-6">
          {error && (
            <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
              {error}
            </div>
          )}
          {sprava && (
            <div className="rounded-md border border-primary/30 bg-primary/10 p-3 text-sm text-primary-hover">
              {sprava}
            </div>
          )}

          <div className="grid grid-cols-2 gap-4 rounded-xl border border-border bg-card p-4 text-sm sm:grid-cols-3 sm:p-5 lg:grid-cols-5">
            <div>
              <div className="text-xs font-semibold text-muted-foreground">{t("Vystavená")}</div>
              <div className="mt-0.5 whitespace-nowrap">
                <Kopirovatelne hodnota={datumNaDoklade(o.order_date)} popis={t("Vystavená")} />
              </div>
            </div>
            <div>
              <div className="text-xs font-semibold text-muted-foreground">
                {t("Očakávané dodanie")}
              </div>
              <div className="mt-0.5 whitespace-nowrap">
                <Kopirovatelne
                  hodnota={o.expected_date ? datumNaDoklade(o.expected_date) : "—"}
                  popis={t("Očakávané dodanie")}
                />
              </div>
            </div>
            <div>
              <div className="text-xs font-semibold text-muted-foreground">{t("Sklad")}</div>
              <div className="mt-0.5 break-words">{data.warehouse?.name ?? "—"}</div>
            </div>
            <div>
              <div className="text-xs font-semibold text-muted-foreground">{t("Spolu")}</div>
              <div className="mt-0.5 text-base">
                <Kopirovatelne hodnota={formatujCislo(Number(data.total) || 0, 2)} popis={t("Spolu")}>
                  <span className="suma">{suma(data.total, o.currency)}</span>
                </Kopirovatelne>
              </div>
              {data.total_home != null && data.home_rate && (
                <div
                  className="mt-0.5 text-xs text-muted-foreground"
                  title={t("Kurz {banka} k {datum}: {kurz}", {
                    banka: bankaZoZdroja(data.home_rate.zdroj),
                    datum: datumKurzu(data.home_rate.den),
                    kurz: popisKurzu(o.currency, data.home_rate.kurz, kurzPrijmu.krajina),
                  })}
                >
                  {t("≈ {suma} podľa kurzu k {datum}", {
                    suma: suma(data.total_home, data.home_currency),
                    datum: datumKurzu(data.home_rate.den),
                  })}
                </div>
              )}
            </div>
            <div>
              <div className="text-xs font-semibold text-muted-foreground">{t("Mena")}</div>
              <div className="mt-0.5">
                {o.currency}
                {o.currency === kurzPrijmu.menaFirmy && (
                  <span className="text-muted-foreground"> — {t("mena firmy")}</span>
                )}
              </div>
            </div>
            {data.job && (
              <div className="col-span-2 sm:col-span-3 lg:col-span-5">
                <div className="text-xs font-semibold text-muted-foreground">{t("Zákazka")}</div>
                <span className="group/kop inline-flex max-w-full items-center">
                  <Link
                    to="/zakazky/$id"
                    params={{ id: data.job.id }}
                    className="min-w-0 text-primary hover:underline"
                  >
                    {data.job.job_number} — {data.job.name}
                  </Link>
                  <TlacidloKopirovat hodnota={data.job.job_number} popis={t("Číslo zákazky")} />
                </span>
              </div>
            )}
            {o.note && (
              <div className="col-span-2 sm:col-span-3 lg:col-span-5">
                <div className="text-xs font-semibold text-muted-foreground">{t("Poznámka")}</div>
                <div className="mt-0.5 break-words">
                  <Kopirovatelne hodnota={o.note} popis={t("Poznámka")} />
                </div>
              </div>
            )}
          </div>

          {/* Položky podľa šírky kontajnera (PolozkyResponzivne): úzko karta, široko riadok — bez vodorovného posúvania. */}
          <div className="rounded-xl border border-border bg-card px-4 py-2 sm:px-5">
            <PolozkyKontajner
              stlpce={`minmax(0,1fr) minmax(5rem,auto) minmax(4.5rem,auto) minmax(4.5rem,auto) minmax(6rem,auto)${cudziaMena && otvorena ? " minmax(6rem,auto)" : ""}${otvorena ? " minmax(6.5rem,auto)" : ""}`}
              className="text-sm"
            >
              <PolozkyHlavicka
                stlpce={[
                  { text: t("Položka") },
                  { text: t("Objednané"), vpravo: true },
                  { text: t("sklad::Prijaté"), vpravo: true },
                  { text: t("Zostáva"), vpravo: true },
                  {
                    text: cudziaMena
                      ? t("Cena / MJ v {mena}", { mena: o.currency })
                      : t("Cena / MJ"),
                    vpravo: true,
                  },
                  ...(cudziaMena && otvorena
                    ? [{ text: t("Cena v {mena}", { mena: kurzPrijmu.menaFirmy }), vpravo: true }]
                    : []),
                  ...(otvorena ? [{ text: t("Prijať teraz"), vpravo: true }] : []),
                ]}
              />
              {(data.items ?? []).map((it: any) => (
                <RiadokPolozky key={it.id} className="items-start @min-[560px]:items-center">
                  <BunkaPolozky popis={t("Položka")} skrytyPopis>
                    <span className="min-w-0 font-medium [overflow-wrap:anywhere]">
                      {it.name}
                      {!it.stock_item_id && (
                        <StavWeb ton="pozor" maly className="ml-2 align-middle">
                          {t("bez skladovej karty")}
                        </StavWeb>
                      )}
                    </span>
                  </BunkaPolozky>
                  <BunkaPolozky popis={t("Objednané")} uzky={4} vpravo>
                    <span className="tabular-nums [overflow-wrap:anywhere]">
                      {formatujCislo(it.quantity, 0, 2)} {it.unit ?? ""}
                    </span>
                  </BunkaPolozky>
                  <BunkaPolozky popis={t("sklad::Prijaté")} uzky={4} vpravo>
                    <span className="tabular-nums">
                      {formatujCislo(it.received_quantity, 0, 2)}
                    </span>
                  </BunkaPolozky>
                  <BunkaPolozky popis={t("Zostáva")} uzky={4} vpravo>
                    <span className="font-semibold tabular-nums">
                      {formatujCislo(it.zostava, 0, 2)}
                    </span>
                  </BunkaPolozky>
                  <BunkaPolozky popis={t("Cena / MJ")} uzky={otvorena ? 6 : 12} vpravo>
                    <span className="suma font-normal [overflow-wrap:anywhere]">
                      {suma(Number(it.unit_price), o.currency)}
                    </span>
                  </BunkaPolozky>
                  {cudziaMena && otvorena && (
                    <BunkaPolozky
                      popis={t("Cena v {mena}", { mena: kurzPrijmu.menaFirmy })}
                      uzky={6}
                      vpravo
                    >
                      <span className="tabular-nums text-muted-foreground">
                        {(() => {
                          const c = kurzPrijmu.naDomacu(Number(it.unit_price));
                          return c == null ? "—" : formatujJednotkovuCenu(c, kurzPrijmu.menaFirmy);
                        })()}
                      </span>
                    </BunkaPolozky>
                  )}
                  {otvorena && (
                    <BunkaPolozky popis={t("Prijať teraz")} uzky={6} vpravo ako="label">
                      {it.zostava > 0 ? (
                        <input
                          type="number"
                          step="any"
                          min="0"
                          value={prijem[it.id] ?? 0}
                          onChange={(e) =>
                            setPrijem((p) => ({ ...p, [it.id]: Number(e.target.value) }))
                          }
                          className="input w-full max-w-28 text-right"
                        />
                      ) : (
                        <span className="text-xs text-muted-foreground">{t("vybavené")}</span>
                      )}
                    </BunkaPolozky>
                  )}
                </RiadokPolozky>
              ))}
            </PolozkyKontajner>
          </div>

          {faktury && faktury.faktury.length > 0 && (
            <div className="rounded-xl border border-border bg-card p-4 sm:p-5">
              <h2 className="mb-1 text-base font-semibold">{t("Prijaté faktúry")}</h2>
              <p className="mb-3 max-w-prose text-sm text-muted-foreground">
                {t(
                  "Faktúra naskladní len tovar, ktorý ešte neprišiel príjemkou z tejto objednávky — nič sa nezapočíta dvakrát.",
                )}
              </p>
              <ul className="divide-y divide-border text-sm">
                {faktury.faktury.map((f: any) => (
                  <li key={f.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                    <Link
                      to="/prijate-faktury/$id"
                      params={{ id: f.id }}
                      className="min-w-0 font-medium text-primary hover:underline [overflow-wrap:anywhere]"
                    >
                      {f.invoice_number || t("Koncept bez čísla")}
                    </Link>
                    {f.status === "draft" && (
                      <StavWeb ton="neutralny" maly>
                        {t("Koncept")}
                      </StavWeb>
                    )}
                    {f.naskladnene_at && (
                      <StavWeb ton="uspech" maly>
                        {t("naskladnené")}
                      </StavWeb>
                    )}
                    <span className="ml-auto suma tabular-nums">
                      {suma(f.amount_total, f.currency ?? o.currency)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {otvorena && riadkyNaPrijem.length > 0 && (
            <div className="rounded-xl border border-border bg-card p-4 sm:p-5">
              <h2 className="mb-1 text-base font-semibold">{t("Príjem na sklad")}</h2>
              <p className="mb-4 max-w-prose text-sm text-muted-foreground">
                {t(
                  "Príjem vytvorí skladový pohyb s cenou z objednávky, takže sa premietne do váženej nákupnej ceny zásoby. Keď dodávateľ poslal viac, než zostáva, prijme sa to po potvrdení.",
                )}
              </p>
              {cudziaMena && (
                <p className="mb-4 max-w-prose text-sm text-muted-foreground">
                  {t(
                    "Objednávka je v {mena}. Ceny sa na sklad prepočítajú na {domaca} kurzom k dátumu dodacieho listu, bez neho k dnešku.",
                    { mena: o.currency, domaca: kurzPrijmu.menaFirmy },
                  )}
                </p>
              )}
              <div className="flex flex-wrap items-end gap-3">
                {cudziaMena && (
                  <label className="block">
                    <span className="mb-1 block text-xs font-semibold text-muted-foreground">
                      {t("Dátum dodacieho listu")}
                    </span>
                    <input
                      type="date"
                      value={datumDl}
                      onChange={(e) => setDatumDl(e.target.value)}
                      className="input"
                    />
                  </label>
                )}
                <label className="block">
                  <span className="mb-1 block text-xs font-semibold text-muted-foreground">
                    {t("Sklad")}
                  </span>
                  <select
                    value={prijemSklad}
                    onChange={(e) => setPrijemSklad(e.target.value)}
                    className="input"
                  >
                    <option value="">{t("— vyberte —")}</option>
                    {warehouses.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  disabled={busy || !prijemSklad || prijemBezKurzu}
                  onClick={async () => {
                    const lines = Object.entries(prijem)
                      .map(([item_id, quantity]) => ({ item_id, quantity: Number(quantity) }))
                      .filter((l) => l.quantity > 0);
                    if (lines.length === 0) {
                      setError(t("Zadajte aspoň jedno množstvo na príjem."));
                      return;
                    }
                    /* Viac, než zostáva: neorezáva sa ticho — prijme sa po potvrdení. */
                    const navyse = prijemNadObjednane(
                      (data.items ?? []).map((it: any) => ({
                        id: it.id,
                        name: it.name,
                        quantity: Number(it.quantity ?? 0),
                        received_quantity: Number(it.received_quantity ?? 0),
                      })),
                      lines,
                    );
                    if (
                      navyse.length &&
                      !(await potvrd(
                        t(
                          "Prijímate viac, než zostáva z objednávky: {riadky}. Naskladní sa celé zadané množstvo.",
                          {
                            riadky: navyse
                              .map((n) =>
                                t("„{nazov}“ o {navyse} viac", {
                                  nazov: n.name,
                                  navyse: formatujCislo(n.navyse, 0, 4),
                                }),
                              )
                              .join(", "),
                          },
                        ),
                        { potvrdit: t("Prijať aj nad objednané"), zrusit: t("Späť") },
                      ))
                    )
                      return;
                    akcia(
                      () =>
                        doReceive({
                          data: {
                            company_id: cid!,
                            id,
                            warehouse_id: prijemSklad,
                            lines,
                            delivery_date: datumDl || null,
                            nad_objednane: navyse.length > 0,
                          },
                        }),
                      t("Tovar je naskladnený."),
                    );
                  }}
                  className="inline-flex items-center gap-1.5 rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary-hover disabled:opacity-50"
                >
                  <PackageCheck className="h-4 w-4" /> {t("Prijať na sklad")}
                </button>
              </div>
              {cudziaMena && (
                <InfoKurzuSkladu
                  className="mt-3"
                  mena={o.currency}
                  den={datumDl || dnesIso()}
                  stav={kurzPrijmu.stav}
                  kurz={kurzPrijmu.kurz}
                  menaFirmy={kurzPrijmu.menaFirmy}
                  krajina={kurzPrijmu.krajina}
                />
              )}
            </div>
          )}
        </div>
      </PageBody>
    </>
  );
}
