import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { preloz, lokalJazyka } from "@/lib/i18n/jazyk";
import { useT } from "@/lib/i18n/useT";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { PageBody } from "@/components/faktero/AppShell";
import {
  DocumentDetailHeader,
  MenuAkcia,
  MenuSkupina,
  MetaRiadok,
  PoTermine,
  PrimarnaAkcia,
  SekundarnaAkcia,
} from "@/components/faktero/DocumentDetailHeader";
import { StavOdznak, tonStavu, type TonStavu } from "@/components/faktero/web/Stav";
import { PrilohyFaktury } from "@/components/faktero/PrilohyFaktury";
import { PonukaDetailKompaktna } from "@/components/faktero/PonukaDetailKompaktna";
import { BEZ_RAMU, type SuborKompaktny } from "@/components/faktero/KompaktnyDetail";
import { useDizajn } from "@/hooks/useDizajn";
import { useVystupPovoleny } from "@/hooks/useVystupPovoleny";
import { useServerFn } from "@tanstack/react-start";
import { generateQuotePdf, getQuotePdfSignedUrl } from "@/lib/faktero/quote-pdf.functions";
import { convertQuoteToInvoice, duplicateQuote } from "@/lib/faktero/quote.functions";
import { createSalesOrderFromQuote } from "@/lib/faktero/sales-orders.functions";
import { sendQuoteEmailFn } from "@/lib/faktero/quote-email.functions";
import { getActiveCompanyId } from "@/lib/faktero/active-company";
import {
  Download,
  FileText,
  RefreshCw,
  Mail,
  Copy,
  ArrowRightLeft,
  CheckCircle2,
  ClipboardList,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { useZatvorNaEscape } from "@/hooks/useZatvorNaEscape";
import { potvrd } from "@/lib/potvrdenie";
import { datumNaDoklade, predvolenyJazykFirmy } from "@/lib/faktero/faktura-jazyk";
import { hodnotyPremennych } from "@/lib/faktero/email-sablony";
import { VyberEmailSablony } from "@/components/faktero/VyberEmailSablony";
import { formatujCislo, formatujJednotkovuCenu, formatujMnozstvo } from "@/lib/faktero/mena";
import { Kopirovatelne, TlacidloKopirovat } from "@/components/faktero/Kopirovat";
import { adresaRiadky } from "@/lib/faktero/adresa";

export const Route = createFileRoute("/_authenticated/ponuky/$id")({
  head: ({ match }) => ({ meta: [{ title: preloz(match.context.jazyk, "Detail ponuky — Faktero") }] }),
  component: QuoteDetail,
});

const STATUS_LABEL: Record<string, string> = {
  draft: "Koncept",
  sent: "Odoslaná",
  accepted: "Akceptovaná",
  rejected: "Zamietnutá",
  expired: "Expirovaná",
  converted: "Konvertovaná",
};
/* Tón odznaku stavu ponuky (Stav.tsx nemá mapu pre ponuky). */
const TON_PONUKY: Record<string, TonStavu> = {
  draft: "neutralny",
  sent: "priebeh",
  accepted: "uspech",
  rejected: "chyba",
  expired: "neutralny",
  converted: "uspech",
};

function QuoteDetail() {
  const { t, jazyk } = useT();
  const { id } = Route.useParams();
  const navigate = useNavigate();
  const [q, setQ] = useState<any>(null);
  const [items, setItems] = useState<any[]>([]);
  const [company, setCompany] = useState<any>(null);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [emailOpen, setEmailOpen] = useState(false);
  /* Koľko príloh ponuka má — podľa toho sa v maile ponúkne, či ich priložiť. */
  const [pocetPriloh, setPocetPriloh] = useState(0);
  const [posielatPrilohy, setPosielatPrilohy] = useState(true);
  useZatvorNaEscape(emailOpen ? () => setEmailOpen(false) : null);
  const [emailForm, setEmailForm] = useState({ recipient_email: "", subject: "", message: "" });
  const [emailPredvolene, setEmailPredvolene] = useState<{ predmet: string; text: string } | null>(null);

  const genPdf = useServerFn(generateQuotePdf);
  const getPdf = useServerFn(getQuotePdfSignedUrl);
  // Po skončení predplatného: ponuka sa dá upravovať aj stiahnuť, ale nie odoslať.
  const vystup = useVystupPovoleny(q?.company_id);
  const convert = useServerFn(convertQuoteToInvoice);
  const naObjednavku = useServerFn(createSalesOrderFromQuote);
  const [nenajdena, setNenajdena] = useState(false);
  const dup = useServerFn(duplicateQuote);
  const send = useServerFn(sendQuoteEmailFn);
  // Kompaktné rozloženie: náhľad PDF ponuky a panel ako pri faktúre (KompaktnyDetail).
  const kompaktne = useDizajn() === "kompaktny";
  const [pdfNahlad, setPdfNahlad] = useState<SuborKompaktny | null | undefined>(undefined);

  async function load() {
    // Ponuka sa načítava v rámci aktívnej firmy. Bez toho sa dala otvoriť
    // ponuka inej firmy používateľa a stránka ukazovala jej hlavičku, kým
    // tlačidlá pracovali s aktívnou firmou — akcia potom spadla na
    // „Ponuka sa nenašla" bez toho, aby bolo vidieť prečo.
    const cid = getActiveCompanyId();
    let q = supabase.from("quotes").select("*").eq("id", id);
    if (cid) q = q.eq("company_id", cid);
    const { data: quote } = await q.maybeSingle();
    setQ(quote);
    setNenajdena(!quote);
    if (quote) {
      const [{ data: its }, { data: comp }] = await Promise.all([
        supabase.from("quote_items").select("*").eq("quote_id", id).order("position"),
        supabase.from("companies").select("*").eq("id", quote.company_id).single(),
      ]);
      setItems(its ?? []);
      setCompany(comp);
    }
  }
  useEffect(() => {
    load();
  }, [id]);
  useEffect(() => {
    if (!kompaktne || !q) return;
    if (!q.pdf_url) {
      setPdfNahlad(null);
      return;
    }
    let zruseny = false;
    getPdf({ data: { quoteId: q.id } })
      .then((r: any) => {
        if (!zruseny)
          setPdfNahlad(
            r?.signedUrl
              ? { url: r.signedUrl, nazov: `${q.quote_number ?? "ponuka"}.pdf`, mime: "application/pdf" }
              : null,
          );
      })
      .catch(() => !zruseny && setPdfNahlad(null));
    return () => {
      zruseny = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kompaktne, q?.id, q?.pdf_url]);

  async function setStatus(status: string) {
    setBusy(status);
    try {
      const { error } = await supabase
        .from("quotes")
        .update({ status: status as any })
        .eq("id", id);
      if (error) throw error;
      toast.success(t("Stav aktualizovaný"));
      load();
    } catch (e: any) {
      toast.error(e?.message ?? t("Chyba"));
    } finally {
      setBusy(null);
    }
  }

  async function handleGenerate() {
    setPdfBusy(true);
    try {
      const r = await genPdf({ data: { quoteId: id } });
      toast.success(t("PDF vygenerované"));
      if (r.signedUrl) window.open(r.signedUrl, "_blank");
      load();
    } catch (e: any) {
      toast.error(e?.message ?? t("Chyba"));
    } finally {
      setPdfBusy(false);
    }
  }
  async function handleDownload() {
    try {
      const r = await getPdf({ data: { quoteId: id } });
      window.open(r.signedUrl, "_blank");
    } catch (e: any) {
      toast.error(e?.message ?? t("Chyba"));
    }
  }
  async function handleDuplicate() {
    setBusy("dup");
    try {
      const r = await dup({ data: { quoteId: id } });
      toast.success(t("Ponuka duplikovaná"));
      navigate({ to: "/ponuky/$id", params: { id: r.quote_id } });
    } catch (e: any) {
      toast.error(e?.message ?? t("Chyba"));
    } finally {
      setBusy(null);
    }
  }
  async function handleConvert() {
    if (!(await potvrd(t("Konvertovať ponuku na faktúru?")))) return;
    setBusy("conv");
    try {
      const r = await convert({ data: { quoteId: id } });
      toast.success(r.already ? t("Ponuka už bola konvertovaná") : t("Faktúra vytvorená"));
      navigate({ to: "/faktury/$id", params: { id: r.invoice_id } });
    } catch (e: any) {
      toast.error(e?.message ?? t("Chyba"));
    } finally {
      setBusy(null);
    }
  }
  function openEmail() {
    if (!vystup.over()) return;
    if (!q.customer_email)
      return toast.error(t("Odberateľ nemá e-mail. Doplňte ho v karte odberateľa."));
    const predvolene = {
      predmet: t("Cenová ponuka {cislo}", { cislo: q.quote_number }),
      text: t("Dobrý deň,\n\nv prílohe Vám posielame cenovú ponuku {cislo} platnú do {datum}.\n\nS pozdravom,\n{firma}", { cislo: q.quote_number, datum: datumNaDoklade(q.valid_until), firma: company?.name ?? "" }),
    };
    setEmailPredvolene(predvolene);
    setEmailForm({
      recipient_email: q.customer_email,
      subject: predvolene.predmet,
      message: predvolene.text,
    });
    setEmailOpen(true);
  }
  async function submitEmail() {
    setBusy("mail");
    try {
      const r: any = await send({
        data: { quoteId: id, ...emailForm, s_prilohami: pocetPriloh > 0 && posielatPrilohy },
      });
      toast.success(t("E-mail odoslaný"));
      if (r?.vynechane?.length) {
        /* Mail odišiel, ale nie celý — to sa musí povedať nahlas. */
        toast.warning((r as any).odkaz_prilohy
          ? t("Do mailu sa nezmestili: {subory} — príjemca ich dostal ako odkaz na stiahnutie (platí 30 dní).", {
              subory: r.vynechane.join(", "),
            })
          : t("Do mailu sa nezmestili: {subory}", { subory: r.vynechane.join(", ") }), { duration: 12000 });
      }
      setEmailOpen(false);
      load();
    } catch (e: any) {
      toast.error(e?.message ? t(e.message) : t("Chyba"));
    } finally {
      setBusy(null);
    }
  }

  if (!q && nenajdena)
    return (
      <PageBody>
        <div className="rounded-xl border border-border bg-card p-6 text-sm">
          {t("Táto ponuka v aktívnej firme neexistuje. Ak patrí inej vašej firme, prepnite sa na ňu hore v lište.")}{" "}
          <Link to="/ponuky" className="text-primary underline">
            {t("Späť na ponuky")}
          </Link>
        </div>
      </PageBody>
    );
  if (!q) return <PageBody>{t("Načítavam…")}</PageBody>;

  const converted = q.status === "converted";
  const primarnaKonverzia = q.status === "accepted";
  const propadla =
    !!q.valid_until &&
    !["accepted", "converted", "rejected"].includes(q.status) &&
    new Date(q.valid_until) < new Date(new Date().toDateString());

  return (
    <>
      <DocumentDetailHeader
        title={t("Ponuka")}
        number={q.quote_number}
        status={
          <StavOdznak ton={tonStavu(TON_PONUKY, q.status)}>
            {STATUS_LABEL[q.status] ? t(STATUS_LABEL[q.status]) : q.status}
          </StavOdznak>
        }
        meta={
          <MetaRiadok
            polozky={[
              q.status === "draft"
                ? t("Koncept, dátum vystavenia {datum}", { datum: datumNaDoklade(q.issue_date) })
                : t("Vystavená {datum}", { datum: datumNaDoklade(q.issue_date) }),
              <PoTermine aktivne={propadla}>
                {t("platná do {platnost}", { platnost: datumNaDoklade(q.valid_until) })}
              </PoTermine>,
            ]}
          />
        }
        primaryAction={
          /* Akceptovaná ponuka čaká na faktúru, inak sa ponuka posiela odberateľovi. */
          primarnaKonverzia ? (
            <PrimarnaAkcia onClick={handleConvert} disabled={converted || busy === "conv"}>
              <ArrowRightLeft /> {converted ? t("Konvertovaná") : t("Konvertovať na faktúru")}
            </PrimarnaAkcia>
          ) : (
            <PrimarnaAkcia onClick={openEmail} disabled={converted || !vystup.povoleny} title={vystup.dovod}>
              <Mail /> {t("Poslať e-mailom")}
            </PrimarnaAkcia>
          )
        }
        secondaryActions={
          !q.pdf_url ? (
            <SekundarnaAkcia
              ikona={FileText}
              label={pdfBusy ? t("Generujem…") : t("Vygenerovať PDF")}
              onClick={handleGenerate}
              disabled={pdfBusy}
            />
          ) : (
            <SekundarnaAkcia ikona={Download} label={t("Stiahnuť PDF")} onClick={handleDownload} />
          )
        }
        menuActions={
          <>
            <MenuSkupina label={t("Stav ponuky")}>
              {!converted && q.status !== "accepted" && (
                <MenuAkcia ikona={CheckCircle2} onClick={() => setStatus("accepted")}>
                  {t("Akceptovaná")}
                </MenuAkcia>
              )}
              {!converted && q.status !== "rejected" && (
                <MenuAkcia ikona={XCircle} onClick={() => setStatus("rejected")} nebezpecna>
                  {t("Zamietnutá")}
                </MenuAkcia>
              )}
            </MenuSkupina>
            <MenuSkupina label={t("Nadväzné doklady")}>
              {!primarnaKonverzia && (
                <MenuAkcia ikona={ArrowRightLeft} onClick={handleConvert} disabled={converted || busy === "conv"}>
                  {converted ? t("Konvertovaná") : t("Konvertovať na faktúru")}
                </MenuAkcia>
              )}
              <MenuAkcia
                ikona={ClipboardList}
                onClick={async () => {
                  const cid = getActiveCompanyId();
                  if (!cid) return;
                  if (!(await potvrd(t("Vytvoriť z ponuky prijatú objednávku?")))) return;
                  setBusy("obj");
                  try {
                    const r: any = await naObjednavku({ data: { company_id: cid, quote_id: id } });
                    navigate({ to: "/objednavky/$id", params: { id: r.id } });
                  } catch (e: any) {
                    toast.error(e?.message ?? t("Objednávku sa nepodarilo vytvoriť"));
                  } finally {
                    setBusy(null);
                  }
                }}
                disabled={busy === "obj"}
              >
                {t("Vytvoriť objednávku")}
              </MenuAkcia>
              <MenuAkcia ikona={Copy} onClick={handleDuplicate} disabled={busy === "dup"}>
                {t("Duplikovať")}
              </MenuAkcia>
            </MenuSkupina>
            <MenuSkupina label={t("Ostatné")}>
              {primarnaKonverzia && (
                <MenuAkcia ikona={Mail} onClick={openEmail} disabled={converted || !vystup.povoleny} title={vystup.dovod}>
                  {t("Poslať e-mailom")}
                </MenuAkcia>
              )}
              {q.pdf_url && (
                <MenuAkcia ikona={RefreshCw} onClick={handleGenerate} disabled={pdfBusy}>
                  {pdfBusy ? "…" : t("Pregenerovať PDF")}
                </MenuAkcia>
              )}
            </MenuSkupina>
          </>
        }
      />
      <PageBody>
        {kompaktne ? (
          <PonukaDetailKompaktna
            q={q}
            polozky={items}
            stav={
              <StavOdznak ton={tonStavu(TON_PONUKY, q.status)}>
                {STATUS_LABEL[q.status] ? t(STATUS_LABEL[q.status]) : q.status}
              </StavOdznak>
            }
            subor={pdfNahlad}
            hore={
              q.responded_at && (q.status === "accepted" || q.status === "rejected") ? (
                <>
                  {/* Ako odberateľ odpovedal cez odkaz v e-maile. Dôvod zamietnutia sa
                      inak stratí v pošte a pri ďalšej ponuke nikto nevie, čo mu vadilo. */}
                  {q.responded_at && (q.status === "accepted" || q.status === "rejected") && (
                    <div
                      className={`fk-oznam rounded-xl p-5 text-sm ${
                        q.status === "accepted" ? "fk-oznam-uspech" : "fk-oznam-chyba"
                      }`}
                    >
                      <div className="font-medium">
                        {q.status === "accepted" ? t("Odberateľ ponuku prijal {kedy}", { kedy: new Date(q.responded_at).toLocaleString(lokalJazyka(jazyk), { timeZone: "Europe/Bratislava" }) }) : t("Odberateľ ponuku zamietol {kedy}", { kedy: new Date(q.responded_at).toLocaleString(lokalJazyka(jazyk), { timeZone: "Europe/Bratislava" }) })}
                      </div>
                      {q.response_note && (
                        <div className="group/kop mt-2 whitespace-pre-wrap">
                          {t("Dôvod:")} {q.response_note}
                          <TlacidloKopirovat hodnota={q.response_note} popis={t("Dôvod")} />
                        </div>
                      )}
                    </div>
                  )}
                </>
              ) : null
            }
            prilohy={
              <div className={`border-b border-border px-4 py-4 sm:[&_ul]:grid-cols-3! ${BEZ_RAMU}`}>
                <PrilohyFaktury
                  druh="quote"
                  dokladId={q.id}
                  mozeMenit={!converted}
                  onZmena={setPocetPriloh}
                  kompaktne
                />
              </div>
            }
          />
        ) : (
          <>
            {converted && q.converted_invoice_id && (
              <div className="fk-oznam fk-oznam-uspech mb-6 flex items-center justify-between gap-3 rounded-xl p-4 text-sm">
                <span>{t("Táto ponuka bola konvertovaná na faktúru.")}</span>
                <Link
                  to="/faktury/$id"
                  params={{ id: q.converted_invoice_id }}
                  className="shrink-0 whitespace-nowrap rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground no-underline hover:bg-primary-hover"
                >
                  {/* Šípka za textom tlačidla preč; kľúč prekladu ostáva rovnaký. */}
                  {t("Otvoriť faktúru →").replace(/\s*→$/, "")}
                </Link>
              </div>
            )}
            <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
              <div className="min-w-0 space-y-6">
                <div className="grid gap-6 rounded-xl border border-border bg-card p-6 sm:grid-cols-2">
                  <div>
                    <div className="text-sm font-semibold text-muted-foreground">
                      {t("Dodávateľ")}
                    </div>
                    <div className="mt-1 font-medium">
                      <Kopirovatelne hodnota={company?.name} popis={t("Dodávateľ")} />
                    </div>
                    <div className="text-sm text-muted-foreground">
                      <Kopirovatelne
                        hodnota={adresaRiadky(company?.street, company?.zip, company?.city, company?.country).join(", ")}
                        popis={t("Adresa")}
                      >
                        {company?.street}
                        <br />
                        {company?.zip} {company?.city}, {company?.country}
                      </Kopirovatelne>
                    </div>
                    <div className="mt-2 text-sm">
                      {t("IČO")}: <Kopirovatelne hodnota={company?.ico ?? "—"} popis={t("IČO")} /> · {t("DIČ")}:{" "}
                      <Kopirovatelne hodnota={company?.dic ?? "—"} popis={t("DIČ")} />
                    </div>
                  </div>
                  <div>
                    <div className="text-sm font-semibold text-muted-foreground">
                      {t("Odberateľ")}
                    </div>
                    <div className="mt-1 font-medium">
                      <Kopirovatelne hodnota={q.customer_name} popis={t("Odberateľ")} />
                    </div>
                    <div className="text-sm text-muted-foreground">
                      <Kopirovatelne
                        hodnota={adresaRiadky(q.customer_street, q.customer_zip, q.customer_city, q.customer_country).join(", ")}
                        popis={t("Adresa")}
                      >
                        {q.customer_street}
                        <br />
                        {q.customer_zip} {q.customer_city}, {q.customer_country}
                      </Kopirovatelne>
                    </div>
                    <div className="mt-2 text-sm">
                      {t("IČO")}: <Kopirovatelne hodnota={q.customer_ico ?? "—"} popis={t("IČO")} /> · {t("DIČ")}:{" "}
                      <Kopirovatelne hodnota={q.customer_dic ?? "—"} popis={t("DIČ")} />
                    </div>
                  </div>
                </div>

                {/* Položky podľa šírky karty: úzko karty, od 560 px tabuľka — bez vodorovného posúvania. */}
                <div className="@container min-w-0 rounded-xl border border-border bg-card">
                  <ul className="divide-y divide-border text-sm @min-[560px]:hidden">
                    {items.length === 0 && (
                      <li className="p-6 text-center text-muted-foreground">{t("Žiadne položky.")}</li>
                    )}
                    {items.map((it) => (
                      <li key={it.id} className="min-w-0 p-3">
                        <div className="flex min-w-0 items-start justify-between gap-3">
                          <div className="min-w-0 break-words font-medium">{it.name}</div>
                          <div className="suma shrink-0 whitespace-nowrap text-right font-medium">
                            {formatujCislo(it.total, 2)}
                          </div>
                        </div>
                        {it.description && (
                          <div className="break-words text-xs text-muted-foreground">{it.description}</div>
                        )}
                        {Number(it.discount_percent ?? 0) > 0 && (
                          <div className="text-xs text-muted-foreground">
                            {t("Zľava {n} %", { n: formatujMnozstvo(Number(it.discount_percent), lokalJazyka(jazyk)) })}
                          </div>
                        )}
                        <div className="mt-1 flex flex-wrap gap-x-3 text-xs text-muted-foreground tabular-nums">
                          <span>
                            {formatujMnozstvo(it.quantity, lokalJazyka(jazyk))} {it.unit} ×{" "}
                            <span className="suma">{formatujJednotkovuCenu(it.unit_price)}</span>
                          </span>
                          <span>
                            {t("DPH")} {it.vat_rate}%
                          </span>
                        </div>
                      </li>
                    ))}
                  </ul>
                  <table className="hidden w-full text-sm @min-[560px]:table">
                    <thead className="bg-muted/40 text-left text-xs font-semibold text-muted-foreground [&_th]:whitespace-nowrap">
                      <tr>
                        <th className="p-3">{t("Položka")}</th>
                        <th className="p-3 text-right">{t("Mn.")}</th>
                        <th className="p-3">{t("MJ")}</th>
                        <th className="p-3 text-right">{t("Cena")}</th>
                        <th className="p-3 text-right">{t("DPH")}</th>
                        <th className="p-3 text-right">{t("Spolu")}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {items.length === 0 && (
                        <tr>
                          <td colSpan={6} className="p-6 text-center text-muted-foreground">
                            {t("Žiadne položky.")}
                          </td>
                        </tr>
                      )}
                      {items.map((it) => (
                        <tr key={it.id}>
                          <td className="p-3">
                            <div className="font-medium">{it.name}</div>
                            {it.description && (
                              <div className="text-xs text-muted-foreground">{it.description}</div>
                            )}
                            {Number(it.discount_percent ?? 0) > 0 && (
                              <div className="text-xs text-muted-foreground">
                                {t("Zľava {n} %", { n: formatujMnozstvo(Number(it.discount_percent), lokalJazyka(jazyk)) })}
                              </div>
                            )}
                          </td>
                          <td className="whitespace-nowrap p-3 text-right tabular-nums">{formatujMnozstvo(it.quantity, lokalJazyka(jazyk))}</td>
                          <td className="p-3">{it.unit}</td>
                          <td className="suma whitespace-nowrap p-3 text-right">{formatujJednotkovuCenu(it.unit_price)}</td>
                          <td className="whitespace-nowrap p-3 text-right tabular-nums">{it.vat_rate}%</td>
                          <td className="suma whitespace-nowrap p-3 text-right">{formatujCislo(it.total, 2)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {q.notes && (
                  <div className="group/kop flex items-start gap-2 rounded-xl border border-border bg-card p-5 text-sm">
                    <div className="min-w-0 flex-1 whitespace-pre-wrap">{q.notes}</div>
                    <TlacidloKopirovat hodnota={q.notes} popis={t("Poznámka")} />
                  </div>
                )}

                {/* Ako odberateľ odpovedal cez odkaz v e-maile. Dôvod zamietnutia sa
                    inak stratí v pošte a pri ďalšej ponuke nikto nevie, čo mu vadilo. */}
                {q.responded_at && (q.status === "accepted" || q.status === "rejected") && (
                  <div
                    className={`fk-oznam rounded-xl p-5 text-sm ${
                      q.status === "accepted" ? "fk-oznam-uspech" : "fk-oznam-chyba"
                    }`}
                  >
                    <div className="font-medium">
                      {q.status === "accepted" ? t("Odberateľ ponuku prijal {kedy}", { kedy: new Date(q.responded_at).toLocaleString(lokalJazyka(jazyk), { timeZone: "Europe/Bratislava" }) }) : t("Odberateľ ponuku zamietol {kedy}", { kedy: new Date(q.responded_at).toLocaleString(lokalJazyka(jazyk), { timeZone: "Europe/Bratislava" }) })}
                    </div>
                    {q.response_note && (
                      <div className="group/kop mt-2 whitespace-pre-wrap">
                        {t("Dôvod:")} {q.response_note}
                        <TlacidloKopirovat hodnota={q.response_note} popis={t("Dôvod")} />
                      </div>
                    )}
                  </div>
                )}

                <PrilohyFaktury
                  druh="quote"
                  dokladId={q.id}
                  mozeMenit={!converted}
                  onZmena={setPocetPriloh}
                />
              </div>

              <aside className="min-w-0 space-y-4">
                <div className="rounded-xl border border-border bg-card p-5">
                  <div className="text-sm font-semibold text-foreground">{t("Sumár")}</div>
                  <div className="mt-3 space-y-1 text-sm">
                    {Number(q.discount_total ?? 0) > 0 && (
                      <>
                        <div className="flex justify-between">
                          <span className="text-muted-foreground">{t("Medzisúčet")}</span>
                          <span className="suma whitespace-nowrap">
                            {formatujCislo(Number(q.subtotal) + Number(q.discount_total), 2)} <span className="suma-mena">{q.currency}</span>
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-muted-foreground">{t("Zľava")}</span>
                          <span className="suma whitespace-nowrap">
                            −{formatujCislo(Number(q.discount_total), 2)} <span className="suma-mena">{q.currency}</span>
                          </span>
                        </div>
                      </>
                    )}
                    <div className="group/kop flex items-center justify-between">
                      <span className="text-muted-foreground">{t("Bez DPH")}</span>
                      <span className="flex items-center">
                        <TlacidloKopirovat hodnota={formatujCislo(Number(q.subtotal), 2)} popis={t("Bez DPH")} className="mr-1" />
                        <span className="suma whitespace-nowrap">
                          {formatujCislo(Number(q.subtotal), 2)} <span className="suma-mena">{q.currency}</span>
                        </span>
                      </span>
                    </div>
                    <div className="group/kop flex items-center justify-between">
                      <span className="text-muted-foreground">{t("DPH")}</span>
                      <span className="flex items-center">
                        <TlacidloKopirovat hodnota={formatujCislo(Number(q.vat_total), 2)} popis={t("DPH")} className="mr-1" />
                        <span className="suma whitespace-nowrap">
                          {formatujCislo(Number(q.vat_total), 2)} <span className="suma-mena">{q.currency}</span>
                        </span>
                      </span>
                    </div>
                  </div>
                  <div className="group/kop mt-3 flex items-center border-t border-border pt-3">
                    <span className="suma text-lg font-semibold">
                      {formatujCislo(Number(q.total), 2)} <span className="suma-mena">{q.currency}</span>
                    </span>
                    <TlacidloKopirovat hodnota={formatujCislo(Number(q.total), 2)} popis={t("Celkom")} />
                  </div>
                </div>
                <div className="rounded-xl border border-border bg-card p-5 text-sm">
                  <div className="text-sm font-semibold text-foreground">{t("Údaje")}</div>
                  <div className="mt-2">
                    {t("Číslo:")}{" "}
                    <Kopirovatelne hodnota={q.quote_number} popis={t("Číslo ponuky")}>
                      <span className="cislo-dokladu">{q.quote_number}</span>
                    </Kopirovatelne>
                  </div>
                  <div>{t("Mena:")} {q.currency}</div>
                  <div>
                    {t("Platnosť do:")}{" "}
                    <Kopirovatelne hodnota={datumNaDoklade(q.valid_until)} popis={t("Platnosť do")} />
                  </div>
                </div>
              </aside>
            </div>
          </>
        )}
      </PageBody>

      {emailOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          onClick={() => setEmailOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={t("Odoslať ponuku e-mailom")}
            className="w-full max-w-lg space-y-3 rounded-xl border border-border bg-card p-5 max-h-[calc(100dvh-2rem)] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-lg font-semibold">{t("Odoslať ponuku e-mailom")}</h3>
            <label className="block text-sm">
              <span className="font-medium">{t("Príjemca")}</span>
              <input
                value={emailForm.recipient_email}
                onChange={(e) => setEmailForm({ ...emailForm, recipient_email: e.target.value })}
                className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              />
            </label>
            {emailPredvolene && (
              <VyberEmailSablony
                companyId={q.company_id}
                typ="ponuka"
                jazyk={predvolenyJazykFirmy((company as any)?.country)}
                hodnoty={hodnotyPremennych({
                  doklad: {
                    invoice_number: q.quote_number,
                    total: q.total,
                    currency: q.currency,
                    due_date: q.valid_until,
                    issue_date: q.issue_date,
                    customer_name: q.customer_name,
                  },
                  typ: "ponuka",
                  jazyk: predvolenyJazykFirmy((company as any)?.country),
                  firma: company?.name ?? "",
                  iban: (company as any)?.iban ?? "",
                })}
                predvolene={emailPredvolene}
                onPouzi={(m) => setEmailForm((f) => ({ ...f, subject: m.predmet, message: m.text }))}
              />
            )}
            <label className="block text-sm">
              <span className="font-medium">{t("Predmet")}</span>
              <input
                value={emailForm.subject}
                onChange={(e) => setEmailForm({ ...emailForm, subject: e.target.value })}
                className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              />
            </label>
            <label className="block text-sm">
              <span className="font-medium">{t("Správa")}</span>
              <textarea
                rows={6}
                value={emailForm.message}
                onChange={(e) => setEmailForm({ ...emailForm, message: e.target.value })}
                className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              />
            </label>
            {pocetPriloh > 0 && (
              <label className="flex items-start gap-2 rounded-md border border-border bg-secondary/30 p-3 text-sm">
                <input
                  type="checkbox"
                  checked={posielatPrilohy}
                  onChange={(e) => setPosielatPrilohy(e.target.checked)}
                  className="mt-0.5"
                />
                <span>
                  <span className="font-medium">{t("Odoslať aj prílohy ponuky")}</span>
                  <span className="block text-xs text-muted-foreground">
                    {pocetPriloh === 1
                      ? t("K ponuke visí 1 príloha")
                      : t("K ponuke visia prílohy: {n}", { n: pocetPriloh })}
                    {t(". Pôjdu v tom istom maile.")}
                  </span>
                </span>
              </label>
            )}
            <p className="text-xs text-muted-foreground">{t("PDF ponuky sa pripojí automaticky.")}</p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => setEmailOpen(false)}
                className="rounded-md border border-border px-4 py-2 text-sm hover:bg-secondary"
              >
                {t("Zrušiť")}
              </button>
              <button
                onClick={submitEmail}
                disabled={busy === "mail"}
                className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50"
              >
                {busy === "mail" ? t("Odosielam…") : t("Odoslať")}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
