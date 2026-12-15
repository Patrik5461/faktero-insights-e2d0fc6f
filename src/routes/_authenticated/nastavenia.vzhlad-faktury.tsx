import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { getActiveCompanyId } from "@/lib/faktero/active-company";
import { PageHeader, PageBody } from "@/components/faktero/AppShell";
import { PoleSKopirovanim } from "@/components/faktero/Kopirovat";
import { toast } from "sonner";
import { AlertTriangle, CheckCircle2, ImageUp, Loader2, Save, Trash2 } from "lucide-react";
import { krajinaDane, zakladnaSadzba } from "@/lib/faktero/vat-rates";
import { formatujMenu, formatujCislo } from "@/lib/faktero/mena";
import { useT } from "@/lib/i18n/useT";
import { preloz } from "@/lib/i18n/jazyk";
import { PataDokladu } from "@/components/faktero/PataDokladu";
import { polozkyPaty, vlastnyTextPaty } from "@/lib/faktero/pata-dokladu";
import { textZapisuVRegistri } from "@/lib/faktero/zapis-v-registri";
import {
  VZHLADY_FAKTURY,
  jeVzorSRozlozenim,
  PREDVOLENA_FARBA_AKCENTU,
  farbaZPixelov,
  parametreVzhladu,
  vzhladFaktury,
  type VzhladFaktury,
} from "@/lib/faktero/vzhlad-faktury";
import { JAZYKY_DOKLADU, jeJazykDokladu, predvolenyJazykFirmy } from "@/lib/faktero/faktura-jazyk";
import { getCompanyPlan } from "@/lib/faktero/plan-enforcement";
import { jePlatiaci } from "@/lib/faktero/platiaci";
import { Pipette } from "lucide-react";
import { chybajuceUdajeFaktury } from "@/lib/faktero/chybajuce-udaje-faktury";
import { obrazokVzoru } from "@/components/faktero/VyberVzoruPdf";

export const Route = createFileRoute("/_authenticated/nastavenia/vzhlad-faktury")({
  head: ({ match }) => {
    const j = match.context.jazyk ?? "sk";
    return {
    meta: [
      { title: preloz(j, "Vzhľad faktúry — Faktero") },
      {
        name: "description",
        content: preloz(
          j,
          "Nastavte logo, pečiatku, farbu akcentu a pätičku, ktoré sa použijú na PDF faktúrach a cenových ponukách.",
        ),
      },
      { property: "og:title", content: preloz(j, "Vzhľad faktúry — Faktero") },
      {
        property: "og:description",
        content: preloz(j, "Logo, farba a pätička na faktúrach vašej firmy."),
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
    };
  },
  component: InvoiceAppearancePage,
});

type Obrazok = "logo" | "stamp";

const OBRAZKY: Record<
  Obrazok,
  { nazov: string; predpona: string; stlpec: string; nahrate: string; odstranene: string }
> = {
  logo: {
    nazov: "Logo",
    predpona: "logo",
    stlpec: "logo_url",
    nahrate: "Logo nahraté",
    odstranene: "Logo odstránené",
  },
  stamp: {
    nazov: "Pečiatka",
    predpona: "stamp",
    stlpec: "stamp_url",
    nahrate: "Pečiatka nahratá",
    odstranene: "Pečiatka odstránená",
  },
};

const PRESETS = [
  { label: "Faktero zelená", value: "#0F7A4D" },
  { label: "Tmavomodrá", value: "#1E3A8A" },
  { label: "Petrolová", value: "#0E7490" },
  { label: "Grafitová", value: "#334155" },
  { label: "Bordová", value: "#9F1239" },
  { label: "Fialová", value: "#6D28D9" },
  { label: "Oranžová", value: "#C2410C" },
];

function InvoiceAppearancePage() {
  const { t } = useT();
  const [companyId] = useState<string | null>(() => getActiveCompanyId());
  const [c, setC] = useState<any>(null);
  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  const [stampPreview, setStampPreview] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState<Obrazok | null>(null);
  // Platiaca firma nemá na dokladoch „Vystavené cez Faktero“ — náhľad to ukáže.
  const [platiaci, setPlatiaci] = useState(false);
  // Bankový účet môže byť aj len v zozname účtov firmy (nie v companies.iban).
  const [maBankovyUcet, setMaBankovyUcet] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const stampRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!companyId) return;
    supabase
      .from("companies")
      .select("*")
      .eq("id", companyId!)
      .single()
      .then(({ data }) => setC(data));
  }, [companyId]);

  useEffect(() => {
    if (!companyId) return;
    supabase
      .from("company_bank_accounts")
      .select("id", { count: "exact", head: true })
      .eq("company_id", companyId)
      .then(({ count }) => setMaBankovyUcet((count ?? 0) > 0));
  }, [companyId]);

  useEffect(() => {
    if (!companyId) return;
    getCompanyPlan(supabase, companyId)
      .then((p) =>
        setPlatiaci(
          jePlatiaci(
            p && {
              status: p.status,
              plan: p.plan_slug,
              is_post_trial_free: p.is_post_trial_free,
              free_forever: p.zdarma,
            },
          ),
        ),
      )
      .catch(() => setPlatiaci(false));
  }, [companyId]);

  useEffect(() => {
    const path = (c as any)?.logo_url;
    if (!path) return setLogoPreview(null);
    supabase.storage
      .from("company-logos")
      .createSignedUrl(path, 600)
      .then(({ data }) => setLogoPreview(data?.signedUrl ?? null));
  }, [c?.logo_url]);

  useEffect(() => {
    const path = (c as any)?.stamp_url;
    if (!path) return setStampPreview(null);
    supabase.storage
      .from("company-logos")
      .createSignedUrl(path, 600)
      .then(({ data }) => setStampPreview(data?.signedUrl ?? null));
  }, [c?.stamp_url]);

  if (!companyId) return <PageBody>{t("Chýba aktívna firma.")}</PageBody>;
  if (!c) return <PageBody>{t("Načítavam…")}</PageBody>;

  // Náhľad počíta so základnou sadzbou krajiny firmy, nie s pevným číslom.
  const krajinaNahladu = krajinaDane(c.country);
  const sadzbaNahladu = zakladnaSadzba(krajinaNahladu);
  const menaNahladu = krajinaNahladu === "CZ" ? "CZK" : "EUR";

  const accent: string = c.invoice_accent_color ?? "#0F7A4D";
  const vzhlad: VzhladFaktury = vzhladFaktury(c.invoice_vzhlad);
  const V = parametreVzhladu(vzhlad);
  // Klasický vzhľad je čierno-biely — náhľad kreslí čiernou namiesto akcentu.
  const farbaNahladu = V.farebny ? accent : "#111827";
  const jazykPodlaKrajiny = predvolenyJazykFirmy(c.country);
  const chybajuce = chybajuceUdajeFaktury(c, maBankovyUcet);

  /** Farba akcentu z loga — najčastejší sýty odtieň (biele pozadie a text sa preskočia). */
  async function farbaZLoga() {
    if (!logoPreview) return;
    try {
      const img = new Image();
      img.crossOrigin = "anonymous";
      await new Promise<void>((ok, chyba) => {
        img.onload = () => ok();
        img.onerror = () => chyba(new Error("obrazok"));
        img.src = logoPreview;
      });
      const w = Math.min(200, img.naturalWidth || 200);
      const h = Math.max(1, Math.round(((img.naturalHeight || 100) / (img.naturalWidth || 200)) * w));
      const platno = document.createElement("canvas");
      platno.width = w;
      platno.height = h;
      const ctx = platno.getContext("2d");
      if (!ctx) throw new Error("canvas");
      ctx.drawImage(img, 0, 0, w, h);
      const farba = farbaZPixelov(ctx.getImageData(0, 0, w, h).data);
      if (!farba) return toast.info(t("V logu sme nenašli výraznú farbu — vyberte ju ručne."));
      setC({ ...c, invoice_accent_color: farba });
      toast.success(t("Farba prevzatá z loga — nezabudnite uložiť."));
    } catch {
      toast.error(t("Farbu z loga sa nepodarilo zistiť."));
    }
  }

  async function onUpload(file: File, druh: Obrazok) {
    const o = OBRAZKY[druh];
    if (!/^image\/(png|jpeg)$/.test(file.type)) {
      toast.error(t("Podporované sú len PNG alebo JPG obrázky."));
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      toast.error(t(druh === "logo" ? "Logo môže mať najviac 2 MB." : "Pečiatka môže mať najviac 2 MB."));
      return;
    }
    setUploading(druh);
    const ext = file.type === "image/png" ? "png" : "jpg";
    // Nové meno pri každom nahratí: zmení sa odtlačok firmy a staré PDF sa pregenerujú.
    const path = `${companyId}/${o.predpona}-${Date.now()}.${ext}`;
    const { error } = await supabase.storage
      .from("company-logos")
      .upload(path, file, { contentType: file.type, upsert: true });
    if (error) {
      setUploading(null);
      return toast.error(error.message);
    }
    const old = c[o.stlpec] as string | null;
    const { error: upErr } = await supabase
      .from("companies")
      .update({ [o.stlpec]: path } as any)
      .eq("id", companyId!);
    setUploading(null);
    if (upErr) return toast.error(upErr.message);
    if (old && old !== path) await supabase.storage.from("company-logos").remove([old]);
    setC({ ...c, [o.stlpec]: path });
    toast.success(t(o.nahrate));
  }

  async function removeImage(druh: Obrazok) {
    const o = OBRAZKY[druh];
    const old = c[o.stlpec] as string | null;
    const { error } = await supabase
      .from("companies")
      .update({ [o.stlpec]: null } as any)
      .eq("id", companyId!);
    if (error) return toast.error(error.message);
    if (old) await supabase.storage.from("company-logos").remove([old]);
    setC({ ...c, [o.stlpec]: null });
    toast.success(t(o.odstranene));
  }

  async function save() {
    setSaving(true);
    const { error } = await supabase
      .from("companies")
      .update({
        invoice_accent_color: accent,
        invoice_vzhlad: vzhlad,
        invoice_language: jeJazykDokladu(c.invoice_language) ? c.invoice_language : null,
        invoice_show_logo: c.invoice_show_logo ?? true,
        invoice_show_stamp: c.invoice_show_stamp ?? true,
        invoice_footer: c.invoice_footer ?? null,
        invoice_intro_default: String(c.invoice_intro_default ?? "").trim() || null,
      } as any)
      .eq("id", companyId!);
    setSaving(false);
    if (error) return toast.error(error.message);
    toast.success(t("Uložené — nové PDF sa vygenerujú s týmto vzhľadom."));
  }

  return (
    <>
      <PageHeader
        title={t("Vzhľad faktúry")}
        description={t("Vzhľad, logo, pečiatka, farba akcentu, jazyk a pätička na PDF faktúrach a cenových ponukách.")}
      />
      <PageBody>
        <div className="grid items-start gap-6 lg:grid-cols-[1fr_minmax(0,320px)]">
          <div className="grid gap-6">
            {/* Vzhľad dokladu */}
            <section className="rounded-xl border border-border bg-card p-5 sm:p-6">
              <h2 className="text-base font-semibold">{t("Vzhľad dokladov")}</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                {t(
                  "Platí pre faktúry, zálohové faktúry, dobropisy, daňové doklady k platbe, cenové ponuky a dodacie listy.",
                )}
              </p>
              <div
                role="radiogroup"
                aria-label={t("Vzhľad dokladov")}
                className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4"
              >
                {VZHLADY_FAKTURY.map((v) => {
                  const vybrany = vzhlad === v.kod;
                  return (
                    <button
                      key={v.kod}
                      type="button"
                      role="radio"
                      aria-checked={vybrany}
                      data-vzhlad={v.kod}
                      onClick={() => setC({ ...c, invoice_vzhlad: v.kod })}
                      className={`min-w-0 rounded-lg border p-3 text-left transition-colors hover:bg-accent ${
                        vybrany ? "border-primary ring-2 ring-primary/30" : "border-border"
                      }`}
                    >
                      <MiniaturaVzhladu vzhlad={v.kod} farba={accent} />
                      <div className="mt-2 text-sm font-semibold">{t(v.nazov)}</div>
                      <div className="mt-0.5 text-xs text-muted-foreground">{t(v.popis)}</div>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Chýbajúce údaje firmy, ktoré by na faktúre mali byť. */}
            <section
              data-chybajuce-udaje
              className="rounded-xl border border-border bg-card p-5 sm:p-6"
            >
              <h2 className="text-base font-semibold">{t("Chýbajúce údaje na faktúre")}</h2>
              {chybajuce.length ? (
                <>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {t("Tieto údaje firmy nie sú vyplnené a na faktúre by mali byť.")}
                  </p>
                  <ul className="mt-3 divide-y divide-border rounded-lg border border-border">
                    {chybajuce.map((u) => (
                      <li
                        key={u.kod}
                        data-chybajuci-udaj={u.kod}
                        className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm"
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <AlertTriangle className="h-4 w-4 shrink-0 text-warning" aria-hidden />
                          <span className="min-w-0">{t(u.nazov)}</span>
                        </span>
                        {"to" in u.kde ? (
                          <Link
                            to={u.kde.to}
                            hash={u.kde.hash}
                            className="text-sm font-semibold text-primary underline-offset-2 hover:underline"
                          >
                            {t(u.odkaz)}
                          </Link>
                        ) : (
                          <a
                            href={`#${u.kde.kotva}`}
                            className="text-sm font-semibold text-primary underline-offset-2 hover:underline"
                          >
                            {t(u.odkaz)}
                          </a>
                        )}
                      </li>
                    ))}
                  </ul>
                </>
              ) : (
                <p className="mt-2 flex items-center gap-2 text-sm font-medium text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden />
                  {t("Všetky údaje pre faktúru sú vyplnené.")}
                </p>
              )}
            </section>

            {/* Logo */}
            <section id="logo-firmy" className="scroll-mt-24 rounded-xl border border-border bg-card p-5 sm:p-6">
              <h2 className="text-base font-semibold">{t("Logo firmy")}</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                {t("PNG alebo JPG, max. 2 MB. Zobrazí sa v ľavom hornom rohu dokladu.")}
              </p>
              <div className="mt-4 flex flex-wrap items-center gap-4">
                <div className="flex h-20 w-40 items-center justify-center rounded-lg border border-dashed border-border bg-muted/40 p-2">
                  {logoPreview ? (
                    <img
                      src={logoPreview}
                      alt={t("Logo firmy na faktúre")}
                      className="max-h-full max-w-full object-contain"
                    />
                  ) : (
                    <span className="text-xs text-muted-foreground">{t("Bez loga")}</span>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  <input
                    ref={fileRef}
                    type="file"
                    accept="image/png,image/jpeg"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) onUpload(f, "logo");
                      e.target.value = "";
                    }}
                  />
                  <button
                    onClick={() => fileRef.current?.click()}
                    disabled={uploading !== null}
                    className="inline-flex h-9 items-center gap-2 rounded-md bg-primary px-3 text-sm font-semibold text-primary-foreground hover:bg-primary-hover disabled:opacity-60"
                  >
                    {uploading === "logo" ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <ImageUp className="h-4 w-4" />
                    )}
                    {t("Nahrať logo")}
                  </button>
                  {c.logo_url && (
                    <button
                      onClick={() => removeImage("logo")}
                      className="inline-flex h-9 items-center gap-2 rounded-md border border-input bg-card px-3 text-sm font-semibold hover:bg-accent"
                    >
                      <Trash2 className="h-4 w-4" /> {t("Odstrániť")}
                    </button>
                  )}
                </div>
              </div>
              <label className="mt-4 flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={c.invoice_show_logo ?? true}
                  onChange={(e) => setC({ ...c, invoice_show_logo: e.target.checked })}
                  className="h-4 w-4 rounded border-input accent-primary"
                />
                {t("Zobrazovať logo na dokladoch")}
              </label>
            </section>

            {/* Pečiatka */}
            <section id="peciatka-firmy" className="scroll-mt-24 rounded-xl border border-border bg-card p-5 sm:p-6">
              <h2 className="text-base font-semibold">{t("Pečiatka a podpis")}</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                {t(
                  "Najlepšie PNG s priehľadným pozadím, max. 2 MB. Zobrazí sa na faktúre a cenovej ponuke vedľa súm, kde sa doklad podpisuje.",
                )}
              </p>
              <div className="mt-4 flex flex-wrap items-center gap-4">
                <div className="flex h-24 w-40 items-center justify-center rounded-lg border border-dashed border-border bg-muted/40 p-2">
                  {stampPreview ? (
                    <img
                      src={stampPreview}
                      alt={t("Pečiatka firmy na faktúre")}
                      className="max-h-full max-w-full object-contain"
                    />
                  ) : (
                    <span className="text-xs text-muted-foreground">{t("Bez pečiatky")}</span>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  <input
                    ref={stampRef}
                    type="file"
                    accept="image/png,image/jpeg"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) onUpload(f, "stamp");
                      e.target.value = "";
                    }}
                  />
                  <button
                    onClick={() => stampRef.current?.click()}
                    disabled={uploading !== null}
                    className="inline-flex h-9 items-center gap-2 rounded-md bg-primary px-3 text-sm font-semibold text-primary-foreground hover:bg-primary-hover disabled:opacity-60"
                  >
                    {uploading === "stamp" ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <ImageUp className="h-4 w-4" />
                    )}
                    {t("Nahrať pečiatku")}
                  </button>
                  {c.stamp_url && (
                    <button
                      onClick={() => removeImage("stamp")}
                      className="inline-flex h-9 items-center gap-2 rounded-md border border-input bg-card px-3 text-sm font-semibold hover:bg-accent"
                    >
                      <Trash2 className="h-4 w-4" /> {t("Odstrániť")}
                    </button>
                  )}
                </div>
              </div>
              <label className="mt-4 flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={c.invoice_show_stamp ?? true}
                  onChange={(e) => setC({ ...c, invoice_show_stamp: e.target.checked })}
                  className="h-4 w-4 rounded border-input accent-primary"
                />
                {t("Zobrazovať pečiatku na dokladoch")}
              </label>
            </section>

            {/* Farba */}
            <section className="rounded-xl border border-border bg-card p-5 sm:p-6">
              <h2 className="text-base font-semibold">{t("Farba akcentu")}</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                {t("Používa sa na linky, hlavičku tabuľky a sumu k úhrade.")}
              </p>
              {V.farebny && jeVzorSRozlozenim(vzhlad) && accent.toUpperCase() === PREDVOLENA_FARBA_AKCENTU && (
                <p className="mt-2 rounded-md bg-muted px-3 py-2 text-xs text-muted-foreground">
                  {t("Kým farbu nezmeníte, tento vzor použije svoju farbu z predlohy.")}
                </p>
              )}
              {!V.farebny && (
                <p className="mt-2 rounded-md bg-muted px-3 py-2 text-xs text-muted-foreground">
                  {t("Tento vzhľad je čierno-biely — farba sa použije pri farebných vzhľadoch (Moderný, Kompaktný, Minimalistický s pásom, Farebný s bočnými popismi, Farebné pásy, Klasický s prevzatím).")}
                </p>
              )}
              <div className="mt-4 flex flex-wrap items-center gap-3">
                <input
                  type="color"
                  value={accent}
                  onChange={(e) => setC({ ...c, invoice_accent_color: e.target.value })}
                  className="h-9 w-14 cursor-pointer rounded-md border border-input bg-background p-1"
                  aria-label={t("Farba akcentu")}
                />
                <PoleSKopirovanim hodnota={accent} popis={t("Farba akcentu (HEX)")}>
                  <input aria-label={t("Farba akcentu (HEX)")}
                    value={accent}
                    onChange={(e) => setC({ ...c, invoice_accent_color: e.target.value })}
                    className="h-9 w-32 rounded-md border border-input bg-background px-3 pr-9 font-mono text-sm"
                  />
                </PoleSKopirovanim>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                {logoPreview && (
                  <button
                    type="button"
                    onClick={farbaZLoga}
                    className="inline-flex items-center gap-2 rounded-full border border-input bg-card px-3 py-1 text-xs font-semibold hover:bg-accent"
                  >
                    <Pipette className="h-3 w-3" aria-hidden />
                    {t("Farba z loga")}
                  </button>
                )}
                {PRESETS.map((p) => (
                  <button
                    key={p.value}
                    onClick={() => setC({ ...c, invoice_accent_color: p.value })}
                    className="inline-flex items-center gap-2 rounded-full border border-input bg-card px-3 py-1 text-xs font-semibold hover:bg-accent"
                  >
                    <span
                      className="h-3 w-3 rounded-full"
                      style={{ backgroundColor: p.value }}
                      aria-hidden
                    />
                    {t(p.label)}
                  </button>
                ))}
              </div>
            </section>

            {/* Predvolený jazyk dokladov firmy */}
            <section className="rounded-xl border border-border bg-card p-5 sm:p-6">
              <h2 className="text-base font-semibold">{t("Jazyk dokladov")}</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                {t(
                  "Predvolený jazyk nových dokladov. Odberateľ môže mať v adresári vlastný jazyk a na doklade ho viete zmeniť ručne.",
                )}
              </p>
              <select
                value={jeJazykDokladu(c.invoice_language) ? c.invoice_language : ""}
                onChange={(e) => setC({ ...c, invoice_language: e.target.value || null })}
                aria-label={t("Jazyk dokladov")}
                className="mt-3 h-9 w-full max-w-xs rounded-md border border-input bg-background px-3 text-sm"
              >
                <option value="">
                  {t("Podľa krajiny firmy")} ({JAZYKY_DOKLADU.find((j) => j.kod === jazykPodlaKrajiny)?.nazov})
                </option>
                {JAZYKY_DOKLADU.map((j) => (
                  <option key={j.kod} value={j.kod}>
                    {j.nazov}
                  </option>
                ))}
              </select>
            </section>

            {/* Predvolený text nad položkami novej faktúry */}
            <section className="rounded-xl border border-border bg-card p-5 sm:p-6">
              <h2 className="text-base font-semibold">{t("Text nad položkami")}</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                {t("Predvyplní sa do každej novej faktúry, napr. „Fakturujeme vám:“. Prázdne = „Fakturujeme Vám“ v jazyku faktúry.")}
              </p>
              <PoleSKopirovanim
                hodnota={c.invoice_intro_default}
                popis={t("Predvolený text nad položkami")}
                className="mt-3"
              >
                <input
                  value={c.invoice_intro_default ?? ""}
                  onChange={(e) => setC({ ...c, invoice_intro_default: e.target.value })}
                  maxLength={500}
                  placeholder={t("Fakturujeme Vám")}
                  aria-label={t("Predvolený text nad položkami")}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 pr-9 text-sm"
                />
              </PoleSKopirovanim>
            </section>

            {/* Pätička */}
            <section className="rounded-xl border border-border bg-card p-5 sm:p-6">
              <h2 className="text-base font-semibold">{t("Pätička dokladu")}</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                {t(
                  "Krátky text pod pätičkou, napr. ďakovná veta. Zápis v obchodnom registri sa vypĺňa v údajoch firmy a tlačí sa v rámiku dodávateľa.",
                )}
              </p>
              <PoleSKopirovanim hodnota={c.invoice_footer} popis={t("Pätička dokladu")} className="mt-3">
                <textarea aria-label={t("Pätička dokladu")}
                  value={c.invoice_footer ?? ""}
                  onChange={(e) => setC({ ...c, invoice_footer: e.target.value })}
                  rows={3}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 pr-9 text-sm"
                />
              </PoleSKopirovanim>
            </section>

            <div>
              <button
                onClick={save}
                disabled={saving}
                className="inline-flex h-9 items-center gap-2 rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary-hover disabled:opacity-60"
              >
                {saving ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Save className="h-4 w-4" />
                )}
                {t("Uložiť vzhľad")}
              </button>
              <p className="mt-2 text-xs text-muted-foreground">
                {t(
                  "Už vygenerované PDF sa prepíšu pri ďalšom otvorení alebo cez „Pregenerovať PDF“ v detaile faktúry.",
                )}
              </p>
            </div>
          </div>

          {/* Live náhľad — rovnaké pravidlá ako PDF (pdf-generator.server.ts). */}
          <aside className="min-w-0 rounded-xl border border-border bg-card p-4 lg:sticky lg:top-[calc(var(--vyska-hlavicky)+1.5rem)]">
            <div className="text-sm font-semibold text-foreground">
              {t("Náhľad")} · {t(VZHLADY_FAKTURY.find((v) => v.kod === vzhlad)!.nazov)}
            </div>
            <div
              data-nahlad-vzhlad={vzhlad}
              className={`mt-3 rounded-lg border border-border bg-white p-4 text-slate-900 ${
                V.hlavickaVPasiku
                  ? "text-[9px] leading-snug"
                  : "text-[10px] leading-relaxed"
              }`}
            >
              {!jeVzorSRozlozenim(vzhlad) ? (
                <>
              {/* Bez loga ostáva vľavo hore prázdno — názov firmy je v rámiku Dodávateľ. */}
              <div
                className={`flex justify-between gap-3 ${V.hlavickaVPasiku ? "items-center" : "items-start"}`}
              >
                {(c.invoice_show_logo ?? true) && logoPreview ? (
                  <img
                    src={logoPreview}
                    alt={t("Náhľad loga")}
                    className={`${V.hlavickaVPasiku ? "h-5" : "h-8"} object-contain`}
                  />
                ) : (
                  <span data-nahlad-bez-loga aria-hidden />
                )}
                {V.hlavickaVPasiku ? (
                  <div className="flex items-baseline gap-2">
                    <span className="text-[12px] font-bold">FAKTÚRA</span>
                    <span className="text-slate-500">č. 2026001</span>
                  </div>
                ) : (
                  <div className="text-right">
                    <div className="text-sm font-bold">FAKTÚRA</div>
                    <div className="text-slate-500">č. 2026001</div>
                  </div>
                )}
              </div>
              <div className={`${V.hlavickaVPasiku ? "mt-2" : "mt-3"} grid grid-cols-2 gap-2`}>
                {[
                  ["Dodávateľ", c.name],
                  ["Odberateľ", "Odberateľ s. r. o."],
                ].map(([k, v]) => (
                  <div key={k} className="min-w-0 rounded border border-slate-200 px-2 py-1">
                    <div
                      className="text-[8px] font-semibold uppercase"
                      style={{ color: farbaNahladu }}
                    >
                      {k}
                    </div>
                    <div className="truncate font-semibold">{v}</div>
                  </div>
                ))}
              </div>
              <div className={`${V.hlavickaVPasiku ? "mt-2" : "mt-4"} overflow-hidden rounded`}>
                <div
                  className="px-2 py-1 text-[9px] font-semibold uppercase"
                  style={
                    V.tabulkaVoFarbe
                      ? { backgroundColor: `color-mix(in srgb, ${accent} 10%, white)`, color: accent }
                      : { backgroundColor: "#f3f4f6", color: "#4b5563" }
                  }
                >
                  Položka
                </div>
                {[
                  ["Konzultácia · 1 ks", 120],
                  ["Vývoj · 4 h", 400],
                ].map(([n, v]) => (
                  <div
                    key={n as string}
                    className={`border-b border-slate-200 px-2 ${V.hlavickaVPasiku ? "py-0.5" : "py-1"}`}
                  >
                    {n} · {formatujMenu(v as number, menaNahladu)}
                  </div>
                ))}
              </div>
              <div className="mt-2 flex justify-between px-2 text-slate-500">
                <span>DPH {formatujCislo(sadzbaNahladu, 0, 0)} %</span>
                <span>{formatujMenu(520 * (sadzbaNahladu / 100), menaNahladu)}</span>
              </div>
              <div
                className="mt-3 flex items-center justify-between rounded px-2 py-1.5"
                style={
                  V.sumaPlnyRamik
                    ? { backgroundColor: accent, color: "white" }
                    : { border: "1px solid #111827", color: "#111827" }
                }
              >
                <span className="font-semibold">SPOLU K ÚHRADE</span>
                <span
                  className="font-bold"
                  style={{ fontSize: vzhlad === "moderny" ? 14 : vzhlad === "kompaktny" ? 10 : 12 }}
                >
                  {formatujMenu(520 * (1 + sadzbaNahladu / 100), menaNahladu)}
                </span>
              </div>
              {(c.invoice_show_stamp ?? true) && stampPreview && (
                <div className="mt-3">
                  <img src={stampPreview} alt={t("Náhľad pečiatky")} className="h-12 object-contain" />
                </div>
              )}
                </>
              ) : (
                /*
                  Vzory s vlastným rozložením: ukážka z ozajstného PDF (vymyslená
                  firma). Vaše logo, farba a údaje sa doplnia do skutočného PDF.
                */
                <figure data-nahlad-vzor={vzhlad} className="-m-2">
                  <img
                    src={obrazokVzoru(vzhlad)}
                    alt={t(VZHLADY_FAKTURY.find((v) => v.kod === vzhlad)!.nazov)}
                    className="w-full rounded border border-slate-200"
                  />
                  <figcaption className="mt-1 text-[10px] text-slate-500">
                    {t("Ukážka s vymyslenými údajmi — na faktúre budú vaše údaje, logo a farba.")}
                  </figcaption>
                </figure>
              )}
              {/* Pätička ako v PDF: Vystavil · Telefón · E-mail · Web pod čiarou (v klasickom sivou). */}
              {!jeVzorSRozlozenim(vzhlad) && <PataDokladu
                className="mt-3"
                male
                farba={V.farebny ? accent : "#d1d5db"}
                polozky={polozkyPaty({
                  vystavil: c.name,
                  phone: c.phone,
                  email: c.email,
                  website: c.website,
                }).map((p) => ({ ...p, popis: t(p.popis) }))}
              />}
              {vlastnyTextPaty(c.invoice_footer, textZapisuVRegistri(c)) ? (
                <div className="mt-1 text-[8px] text-slate-500">
                  {vlastnyTextPaty(c.invoice_footer, textZapisuVRegistri(c))}
                </div>
              ) : (
                !platiaci && (
                  <div data-nahlad-znacka className="mt-1 text-[8px] text-slate-500">
                    Vystavené cez Faktero — faktero.sk
                  </div>
                )
              )}
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              {platiaci
                ? t("Máte platené predplatné — doklady sú bez značky Faktero.")
                : t("Vo verzii zadarmo je pod dokladom „Vystavené cez Faktero“. S plateným predplatným zmizne.")}
            </p>
          </aside>
        </div>
      </PageBody>
    </>
  );
}

/** Malá schéma vzhľadu na výberovej karte — farby a hustota ako v PDF. */
function MiniaturaVzhladu({ vzhlad, farba }: { vzhlad: VzhladFaktury; farba: string }) {
  const V = parametreVzhladu(vzhlad);
  const f = V.farebny ? farba : "#111827";
  const riadkov = V.hlavickaVPasiku ? 7 : 4;
  if (jeVzorSRozlozenim(vzhlad)) {
    // Vzory s vlastným rozložením — horná časť ukážky z ozajstného PDF.
    return (
      <div aria-hidden className="h-24 overflow-hidden rounded border border-slate-200 bg-white">
        <img src={obrazokVzoru(vzhlad)} alt="" loading="lazy" className="w-full object-cover object-top" />
      </div>
    );
  }
  return (
    <div aria-hidden className="h-24 overflow-hidden rounded border border-slate-200 bg-white p-1.5">
      <div className={`flex justify-end ${V.hlavickaVPasiku ? "" : "pb-1"}`}>
        <div className={`${V.hlavickaVPasiku ? "h-1.5 w-10" : "h-2.5 w-8"} rounded-sm bg-slate-800`} />
      </div>
      <div className="mt-1 grid grid-cols-2 gap-1">
        <div className="h-3 rounded-sm border border-slate-200" />
        <div className="h-3 rounded-sm border border-slate-200" />
      </div>
      <div
        className="mt-1 h-1.5 rounded-sm"
        style={{ backgroundColor: V.tabulkaVoFarbe ? `color-mix(in srgb, ${f} 18%, white)` : "#e5e7eb" }}
      />
      {Array.from({ length: riadkov }).map((_, i) => (
        <div
          key={i}
          className={`${V.hlavickaVPasiku ? "mt-[2px] h-[2px]" : "mt-1 h-[3px]"} rounded-sm bg-slate-200`}
        />
      ))}
      <div className="mt-1 flex justify-end">
        <div
          className={`${vzhlad === "moderny" ? "h-3.5 w-14" : "h-2.5 w-12"} rounded-sm`}
          style={V.sumaPlnyRamik ? { backgroundColor: f } : { border: `1px solid ${f}` }}
        />
      </div>
    </div>
  );
}
