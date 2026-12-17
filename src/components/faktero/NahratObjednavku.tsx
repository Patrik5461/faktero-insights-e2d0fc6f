import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { AlertTriangle, CheckCircle2, Download, FileUp, Loader2, Trash2, Upload, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useZatvorNaEscape } from "@/hooks/useZatvorNaEscape";
import { useT } from "@/lib/i18n/useT";
import { vsetkyRiadky } from "@/lib/faktero/strankovanie";
import { getActiveCompanyId } from "@/lib/faktero/active-company";
import { useRezimDph } from "@/lib/faktero/krajina-firmy";
import { sadzbyRezimu, zakladnaSadzbaRezimu } from "@/lib/faktero/dph-rezim";
import { getPriceContext } from "@/lib/faktero/ceny.functions";
import { cenaZPodkladov, type Podklady } from "@/lib/faktero/ceny";
import { saveSalesOrder } from "@/lib/faktero/sales-orders.functions";
import { nahrajPrilohuFn } from "@/lib/faktero/faktura-prilohy.functions";
import { MAX_PRILOHA, typSuboru } from "@/lib/faktero/faktura-prilohy";
import {
  sparujObjednavkuFn,
  spustiCitanieObjednavkyFn,
  stavCitaniaObjednavkyFn,
  zalozOdberatelaZObjednavkyFn,
} from "@/lib/faktero/objednavka-import.functions";
import {
  MAX_SUBOR_OBJEDNAVKY,
  doplnCenyZCennika,
  druhSuboru,
  navrhNaUlozenie,
  polozkyZTabulky,
  riadkyZCsv,
  sablonaVzoru,
  vzorDoCsv,
  type NavrhObjednavky,
  type ProduktKatalogu,
  type SparovanyRiadok,
} from "@/lib/faktero/objednavka-import";

/**
 * „Nahrať objednávku“ v Prijatých objednávkach.
 *
 * PDF alebo fotku prečíta AI, Excel/CSV podľa vzoru sa prečíta v prehliadači.
 * Návrh sa spáruje s adresárom a katalógom a ukáže na kontrolu. Do databázy
 * nejde nič, kým človek nestlačí „Vytvoriť koncept“ — vtedy vznikne koncept
 * objednávky (`draft`), súbor sa k nemu priloží a otvorí sa formulár na úpravu.
 */

type Stav = "vyber" | "citam" | "nahlad" | "ukladam";
type Volba = "sparovany" | "novy" | "existujuci" | "bez";

function dnesLokalne(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function naBase64(subor: File): Promise<string> {
  return new Promise((ok, chyba) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result).replace(/^data:[^,]*,/, ""));
    r.onerror = () => chyba(r.error);
    r.readAsDataURL(subor);
  });
}

function stiahni(obsah: BlobPart, nazov: string, typ: string) {
  const url = URL.createObjectURL(new Blob([obsah], { type: typ }));
  const a = document.createElement("a");
  a.href = url;
  a.download = nazov;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const cakaj = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function NahratObjednavku({ onClose }: { onClose: () => void }) {
  const { t } = useT();
  useZatvorNaEscape(onClose);
  const nav = useNavigate();
  const cid = useMemo(() => getActiveCompanyId(), []);
  const rezim = useRezimDph();

  const spusti = useServerFn(spustiCitanieObjednavkyFn);
  const stavCitania = useServerFn(stavCitaniaObjednavkyFn);
  const sparuj = useServerFn(sparujObjednavkuFn);
  const zalozOdberatela = useServerFn(zalozOdberatelaZObjednavkyFn);
  const cennik = useServerFn(getPriceContext);
  const uloz = useServerFn(saveSalesOrder);
  const nahrajPrilohu = useServerFn(nahrajPrilohuFn);

  const [stav, setStav] = useState<Stav>("vyber");
  const [chyba, setChyba] = useState<string | null>(null);
  const [subor, setSubor] = useState<File | null>(null);
  const [navrh, setNavrh] = useState<NavrhObjednavky | null>(null);
  const [riadky, setRiadky] = useState<SparovanyRiadok[]>([]);
  const [produkty, setProdukty] = useState<ProduktKatalogu[]>([]);
  const [chybyVzoru, setChybyVzoru] = useState<{ riadok: number; chyba: string }[]>([]);
  const [sparovany, setSparovany] = useState<{ id: string; name: string; podla: string | null } | null>(null);
  const [volba, setVolba] = useState<Volba>("bez");
  const [existujuciId, setExistujuciId] = useState("");
  const [odberatelia, setOdberatelia] = useState<{ id: string; name: string }[]>([]);
  const [podklady, setPodklady] = useState<Podklady | null>(null);
  const zrusene = useRef(false);

  useEffect(() => () => void (zrusene.current = true), []);

  useEffect(() => {
    if (!cid) return;
    vsetkyRiadky((od, po) =>
      supabase
        .from("customers")
        .select("id, name")
        .eq("company_id", cid)
        .eq("odberatel", true)
        .is("deleted_at", null)
        .order("name")
        .order("id")
        .range(od, po),
    )
      .then((d) => setOdberatelia(d as any))
      .catch(() => setOdberatelia([]));
  }, [cid]);

  const customerId =
    volba === "sparovany" ? sparovany?.id ?? null : volba === "existujuci" ? existujuciId || null : null;
  const datum = navrh?.datum ?? dnesLokalne();

  // Cenník odberateľa — len pre položky, ktorých cena prišla z katalógu.
  useEffect(() => {
    if (!cid || stav !== "nahlad") return;
    let zrus = false;
    cennik({ data: { company_id: cid, customer_id: customerId, datum } })
      .then((p: any) => !zrus && setPodklady(p))
      .catch(() => !zrus && setPodklady(null));
    return () => {
      zrus = true;
    };
  }, [cid, stav, customerId, datum, cennik]);

  const riadkyCennik = useMemo(
    () =>
      podklady
        ? doplnCenyZCennika(riadky, produkty, (p, m) => cenaZPodkladov(podklady, p, m).cena)
        : riadky,
    [riadky, produkty, podklady],
  );

  async function stiahniVzor(format: "xlsx" | "csv") {
    if (format === "csv") {
      stiahni(vzorDoCsv(), "vzor-objednavky.csv", "text/csv;charset=utf-8");
      return;
    }
    const XLSX = await import("xlsx");
    const ws = XLSX.utils.aoa_to_sheet(sablonaVzoru());
    // Kód ako text — Excel by zjedol úvodné nuly.
    ws["!cols"] = [{ wch: 14 }, { wch: 40 }, { wch: 10 }, { wch: 10 }, { wch: 14 }, { wch: 8 }, { wch: 30 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Objednávka");
    const out = XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
    stiahni(out, "vzor-objednavky.xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  }

  async function nacitaj(f: File) {
    if (!cid) return;
    setChyba(null);
    setChybyVzoru([]);
    const druh = druhSuboru(f.name, f.type);
    if (!druh) {
      setChyba(t("Nahrajte PDF, fotku (JPG, PNG, HEIC) alebo Excel/CSV podľa vzoru."));
      return;
    }
    if (f.size > MAX_SUBOR_OBJEDNAVKY) {
      setChyba(t("Súbor je väčší než 15 MB."));
      return;
    }
    setSubor(f);
    setStav("citam");
    try {
      let n: NavrhObjednavky;
      if (druh === "tabulka") {
        const bajty = new Uint8Array(await f.arrayBuffer());
        // CSV sami (oddeľovač aj pod nadpisom, UTF-8 / Windows-1250), Excel cez SheetJS.
        const tab = /\.(csv|txt|tsv)$/i.test(f.name)
          ? riadkyZCsv((await import("@/lib/faktero/import-odberatelov")).dekoduj(bajty))
          : await (await import("@/lib/faktero/cennik-import")).citajTabulku(bajty, f.name);
        const r = polozkyZTabulky(tab);
        if (r.chybaHlavicky)
          throw new Error(t("V súbore chýba hlavička so stĺpcami Kód alebo Názov. Použite vzor."));
        setChybyVzoru(r.chyby);
        n = {
          odberatel: null,
          cislo_objednavky: null,
          datum: null,
          termin_dodania: null,
          mena: null,
          poznamka: null,
          polozky: r.polozky,
        };
      } else {
        const { cesta } = await spusti({
          data: { company_id: cid, nazov: f.name, mime: f.type, base64: await naBase64(f) },
        });
        // Čítanie beží na serveri na pozadí; pýtame sa každé 2 s, najviac 4 minúty.
        let v: any = null;
        for (let i = 0; i < 120 && !zrusene.current; i++) {
          await cakaj(2000);
          v = await stavCitania({ data: { company_id: cid, cesta } });
          if (v.hotovo) break;
        }
        if (zrusene.current) return;
        if (!v?.hotovo) throw new Error(t("Čítanie trvá príliš dlho. Skúste to znova."));
        if (!v.ok || !v.navrh) throw new Error(v.chyba ?? t("Objednávku sa nepodarilo prečítať."));
        n = v.navrh as NavrhObjednavky;
      }
      if (!n.polozky.length) throw new Error(t("V objednávke sa nenašla žiadna položka."));

      const s: any = await sparuj({
        data: { company_id: cid, odberatel: n.odberatel, polozky: n.polozky },
      });
      if (zrusene.current) return;
      setNavrh(n);
      setRiadky(s.riadky);
      setProdukty(s.produkty);
      setSparovany(s.odberatel);
      setVolba(s.odberatel ? "sparovany" : n.odberatel?.name ? "novy" : "bez");
      setStav("nahlad");
    } catch (e: any) {
      if (zrusene.current) return;
      setChyba(e?.message ?? t("Objednávku sa nepodarilo prečítať."));
      setStav("vyber");
    }
  }

  async function vytvorKoncept() {
    if (!cid || !navrh) return;
    if (!riadkyCennik.length) return;
    setStav("ukladam");
    setChyba(null);
    try {
      let odberatelId = customerId;
      if (volba === "novy" && navrh.odberatel?.name) {
        const r = await zalozOdberatela({
          data: { company_id: cid, odberatel: { ...navrh.odberatel, name: navrh.odberatel.name } },
        });
        odberatelId = r.id;
      }
      const dataUlozenia = navrhNaUlozenie(
        navrh,
        riadkyCennik,
        { sadzby: sadzbyRezimu(rezim, datum), zakladna: zakladnaSadzbaRezimu(rezim, datum) },
        dnesLokalne(),
      );
      const r: any = await uloz({
        data: {
          company_id: cid,
          customer_id: odberatelId,
          ...dataUlozenia,
          reserve_stock: false,
        },
      });
      // Pôvodný súbor k objednávke ako príloha (ak sa dá priložiť).
      if (subor && subor.size <= MAX_PRILOHA && typSuboru(subor.type, subor.name)) {
        try {
          await nahrajPrilohu({
            data: {
              druh: "sales_order",
              dokladId: r.id,
              name: subor.name.slice(0, 200),
              mime: subor.type,
              base64: await naBase64(subor),
            },
          });
        } catch (e: any) {
          toast.error(t("Koncept je uložený, ale súbor sa nepodarilo priložiť: {chyba}", { chyba: e?.message ?? "" }));
        }
      }
      toast.success(t("Koncept objednávky je uložený — skontrolujte ho a uložte."));
      onClose();
      nav({ to: "/objednavky/nova", search: { id: r.id } });
    } catch (e: any) {
      setChyba(e?.message ?? t("Objednávku sa nepodarilo uložiť"));
      setStav("nahlad");
    }
  }

  const nesparovane = riadkyCennik.filter((r) => !r.product_id).length;
  const bezCeny = riadkyCennik.filter((r) => r.zdroj_ceny === "ziadna").length;
  const terminSkor =
    navrh?.termin_dodania && navrh.termin_dodania < (navrh.datum ?? dnesLokalne());

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-2 sm:p-4"
      onClick={stav === "citam" || stav === "ukladam" ? undefined : onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t("Nahrať objednávku")}
        className="flex max-h-full w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-[var(--w-tien-okno)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 border-b border-border px-4 py-3 sm:px-5">
          <h2 className="flex-1 text-lg font-semibold">{t("Nahrať objednávku")}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("Zavrieť")}
            className="rounded p-1.5 text-muted-foreground hover:bg-muted"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4 sm:px-5">
          {chyba && (
            <div className="fk-oznam fk-oznam-chyba whitespace-pre-line rounded-lg px-3 py-2 text-sm">
              {chyba}
            </div>
          )}

          {stav === "vyber" && (
            <>
              <p className="text-sm text-muted-foreground">
                {t(
                  "Nahrajte objednávku od odberateľa. PDF alebo fotku prečíta AI, Excel alebo CSV vyplnený podľa vzoru sa načíta priamo. Pred uložením všetko skontrolujete.",
                )}
              </p>
              <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-border px-4 py-8 text-center hover:border-primary/50">
                <FileUp className="h-8 w-8 text-muted-foreground" />
                <span className="text-sm font-medium">{t("Vybrať súbor objednávky")}</span>
                <span className="text-xs text-muted-foreground">
                  {t("PDF, JPG, PNG, HEIC, XLSX, CSV — najviac 15 MB")}
                </span>
                <input
                  type="file"
                  className="sr-only"
                  accept=".pdf,.jpg,.jpeg,.png,.webp,.heic,.xlsx,.xls,.ods,.csv,.txt"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = "";
                    if (f) void nacitaj(f);
                  }}
                />
              </label>
              <div className="rounded-lg border border-border p-3 text-sm">
                <div className="mb-1 font-semibold">{t("Vzor na vyplnenie")}</div>
                <p className="mb-2 text-muted-foreground">
                  {t("Stĺpce: Kód, Názov, Množstvo, Jednotka, Cena bez DPH, DPH %, Poznámka. Stačí kód alebo názov a množstvo — cenu doplní cenník.")}
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void stiahniVzor("xlsx")}
                    className="inline-flex items-center gap-1 rounded-md border border-input px-3 py-1.5 hover:bg-muted"
                  >
                    <Download className="h-4 w-4" /> {t("Stiahnuť vzor (Excel)")}
                  </button>
                  <button
                    type="button"
                    onClick={() => void stiahniVzor("csv")}
                    className="inline-flex items-center gap-1 rounded-md border border-input px-3 py-1.5 hover:bg-muted"
                  >
                    <Download className="h-4 w-4" /> {t("Stiahnuť vzor (CSV)")}
                  </button>
                </div>
              </div>
            </>
          )}

          {stav === "citam" && (
            <div className="flex flex-col items-center gap-2 py-10 text-sm text-muted-foreground">
              <Loader2 className="h-6 w-6 animate-spin" />
              {subor && druhSuboru(subor.name, subor.type) === "ai"
                ? t("AI číta objednávku — pri dlhej objednávke to trvá aj minútu…")
                : t("Načítavam súbor…")}
            </div>
          )}

          {(stav === "nahlad" || stav === "ukladam") && navrh && (
            <>
              <section className="space-y-2 rounded-lg border border-border p-3 text-sm">
                <div className="font-semibold">{t("Odberateľ")}</div>
                {navrh.odberatel && (
                  <div className="text-muted-foreground">
                    {[
                      navrh.odberatel.name,
                      navrh.odberatel.ico && `${t("IČO")} ${navrh.odberatel.ico}`,
                      navrh.odberatel.ic_dph && `${t("IČ DPH")} ${navrh.odberatel.ic_dph}`,
                      [navrh.odberatel.street, navrh.odberatel.zip, navrh.odberatel.city]
                        .filter(Boolean)
                        .join(" "),
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </div>
                )}
                <div className="space-y-1">
                  {sparovany && (
                    <label className="flex items-center gap-2">
                      <input
                        type="radio"
                        name="odberatel"
                        checked={volba === "sparovany"}
                        onChange={() => setVolba("sparovany")}
                      />
                      <span>
                        {t("Z adresára: {nazov}", { nazov: sparovany.name })}{" "}
                        <span className="text-xs text-muted-foreground">
                          ({sparovany.podla === "ico"
                            ? t("podľa IČO")
                            : sparovany.podla === "ic_dph"
                              ? t("podľa IČ DPH")
                              : t("podľa názvu")})
                        </span>
                      </span>
                    </label>
                  )}
                  {!sparovany && navrh.odberatel?.name && (
                    <label className="flex items-center gap-2">
                      <input
                        type="radio"
                        name="odberatel"
                        checked={volba === "novy"}
                        onChange={() => setVolba("novy")}
                      />
                      {t("Pridať do adresára ako nového odberateľa")}
                    </label>
                  )}
                  <label className="flex flex-wrap items-center gap-2">
                    <input
                      type="radio"
                      name="odberatel"
                      checked={volba === "existujuci"}
                      onChange={() => setVolba("existujuci")}
                    />
                    {t("Vybrať iného z adresára")}
                    {volba === "existujuci" && (
                      <select
                        aria-label={t("Odberateľ")}
                        className="min-w-0 max-w-full rounded-md border border-input bg-background px-2 py-1 text-sm"
                        value={existujuciId}
                        onChange={(e) => setExistujuciId(e.target.value)}
                      >
                        <option value="">{t("— vyberte —")}</option>
                        {odberatelia.map((o) => (
                          <option key={o.id} value={o.id}>
                            {o.name}
                          </option>
                        ))}
                      </select>
                    )}
                  </label>
                  <label className="flex items-center gap-2">
                    <input
                      type="radio"
                      name="odberatel"
                      checked={volba === "bez"}
                      onChange={() => setVolba("bez")}
                    />
                    {t("Bez odberateľa (doplním vo formulári)")}
                  </label>
                </div>
              </section>

              <section className="grid gap-2 rounded-lg border border-border p-3 text-sm sm:grid-cols-2">
                <div>
                  <span className="text-muted-foreground">{t("Číslo objednávky u odberateľa")}: </span>
                  {navrh.cislo_objednavky ?? "—"}
                </div>
                <div>
                  <span className="text-muted-foreground">{t("Dátum objednávky")}: </span>
                  {navrh.datum ?? t("dnes")}
                </div>
                <div>
                  <span className="text-muted-foreground">{t("Požadovaný termín dodania")}: </span>
                  {navrh.termin_dodania ?? "—"}
                  {terminSkor && (
                    <span className="ml-1 text-xs text-amber-600">
                      {t("(skôr ako dátum objednávky — vynechá sa)")}
                    </span>
                  )}
                </div>
                <div>
                  <span className="text-muted-foreground">{t("Mena")}: </span>
                  {navrh.mena ?? t("mena firmy")}
                </div>
                {navrh.poznamka && (
                  <div className="sm:col-span-2">
                    <span className="text-muted-foreground">{t("Poznámka")}: </span>
                    {navrh.poznamka}
                  </div>
                )}
              </section>

              {(nesparovane > 0 || bezCeny > 0 || chybyVzoru.length > 0) && (
                <div className="fk-oznam rounded-lg px-3 py-2 text-sm">
                  {nesparovane > 0 && (
                    <div>
                      {t("{n} položiek sa nespárovalo s katalógom — uložia sa ako text.", { n: nesparovane })}
                    </div>
                  )}
                  {bezCeny > 0 && (
                    <div>{t("{n} položiek nemá cenu — doplňte ju vo formulári.", { n: bezCeny })}</div>
                  )}
                  {chybyVzoru.map((c) => (
                    <div key={c.riadok}>
                      {t("Riadok {r} vynechaný: {chyba}", { r: c.riadok, chyba: t(c.chyba) })}
                    </div>
                  ))}
                </div>
              )}

              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] text-sm">
                  <thead className="text-xs text-muted-foreground">
                    <tr className="border-b border-border">
                      <th className="py-2 text-left font-semibold">{t("Kód")}</th>
                      <th className="py-2 pl-2 text-left font-semibold">{t("Názov")}</th>
                      <th className="py-2 pl-2 text-right font-semibold">{t("Množstvo")}</th>
                      <th className="py-2 pl-2 text-left font-semibold">{t("MJ")}</th>
                      <th className="py-2 pl-2 text-right font-semibold">{t("Cena bez DPH")}</th>
                      <th className="py-2 pl-2 text-right font-semibold">{t("DPH")}</th>
                      <th className="py-2 pl-2 text-left font-semibold">{t("Katalóg")}</th>
                      <th>
                        <span className="sr-only">{t("Akcie")}</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {riadkyCennik.map((r, i) => (
                      <tr key={i} className="border-b border-border align-top last:border-0">
                        <td className="py-2">{r.kod ?? "—"}</td>
                        <td className="py-2 pl-2">
                          {r.nazov}
                          {r.poznamka && (
                            <div className="text-xs text-muted-foreground">{r.poznamka}</div>
                          )}
                        </td>
                        <td className="suma py-2 pl-2 text-right">{r.mnozstvo}</td>
                        <td className="py-2 pl-2">{r.jednotka ?? "ks"}</td>
                        <td className="suma py-2 pl-2 text-right">
                          {r.cena == null ? "—" : r.cena.toLocaleString("sk-SK", { maximumFractionDigits: 4 })}
                          {r.zdroj_ceny === "katalog" && (
                            <div className="text-[10px] text-muted-foreground">{t("z cenníka")}</div>
                          )}
                        </td>
                        <td className="py-2 pl-2 text-right">{r.dph == null ? "—" : `${r.dph} %`}</td>
                        <td className="py-2 pl-2">
                          {r.product_id ? (
                            <span className="fk-text-uspech inline-flex items-center gap-1 text-xs">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              {r.zhoda === "kod" ? t("podľa kódu") : t("podľa názvu")}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-xs text-amber-600">
                              <AlertTriangle className="h-3.5 w-3.5" />
                              {r.upozornenie ? t(r.upozornenie) : t("nespárované")}
                            </span>
                          )}
                        </td>
                        <td className="py-2 pl-2 text-right">
                          <button
                            type="button"
                            aria-label={t("Odobrať položku")}
                            onClick={() => setRiadky(riadky.filter((_, j) => j !== i))}
                            className="rounded p-1 text-muted-foreground hover:bg-muted"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="text-xs text-muted-foreground">
                {t("Vznikne koncept objednávky s pôvodným súborom v prílohách. Otvorí sa vo formulári, kde ho môžete upraviť a uložiť; potvrdenie a rezervácia skladu sa robia až potom.")}
              </p>
            </>
          )}
        </div>

        <div className="flex flex-wrap justify-end gap-2 border-t border-border px-4 py-3 sm:px-5">
          {(stav === "nahlad" || stav === "ukladam") && (
            <button
              type="button"
              disabled={stav === "ukladam"}
              onClick={() => {
                setStav("vyber");
                setNavrh(null);
                setRiadky([]);
                setChyba(null);
              }}
              className="rounded-md border border-input px-3 py-2 text-sm hover:bg-muted disabled:opacity-50"
            >
              {t("Nahrať iný súbor")}
            </button>
          )}
          {(stav === "nahlad" || stav === "ukladam") && (
            <button
              type="button"
              disabled={
                stav === "ukladam" || !riadky.length || (volba === "existujuci" && !existujuciId)
              }
              onClick={() => void vytvorKoncept()}
              className="inline-flex items-center gap-1 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50"
            >
              {stav === "ukladam" ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Upload className="h-4 w-4" />
              )}
              {stav === "ukladam" ? t("Ukladám…") : t("Vytvoriť koncept objednávky")}
            </button>
          )}
          {stav === "vyber" && (
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-input px-3 py-2 text-sm hover:bg-muted"
            >
              {t("Zrušiť")}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/** Tlačidlo do hlavičky Prijatých objednávok — otvorí okno. */
export function TlacidloNahratObjednavku() {
  const { t } = useT();
  const [otvorene, setOtvorene] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOtvorene(true)}
        className="inline-flex items-center gap-1 rounded-md border border-input bg-background px-3 py-2 text-sm font-medium hover:bg-muted"
      >
        <Upload className="h-4 w-4" /> {t("Nahrať objednávku")}
      </button>
      {otvorene && <NahratObjednavku onClose={() => setOtvorene(false)} />}
    </>
  );
}
