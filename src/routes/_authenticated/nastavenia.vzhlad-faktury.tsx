import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { getActiveCompanyId } from "@/lib/faktero/active-company";
import { PageHeader, PageBody } from "@/components/faktero/AppShell";
import { PoleSKopirovanim } from "@/components/faktero/Kopirovat";
import { toast } from "sonner";
import { ImageUp, Loader2, Save, Trash2 } from "lucide-react";
import { krajinaDane, zakladnaSadzba } from "@/lib/faktero/vat-rates";
import { formatujMenu, formatujCislo } from "@/lib/faktero/mena";
import { useT } from "@/lib/i18n/useT";
import { preloz } from "@/lib/i18n/jazyk";
import { PataDokladu } from "@/components/faktero/PataDokladu";
import { polozkyPaty, vlastnyTextPaty } from "@/lib/faktero/pata-dokladu";
import { textZapisuVRegistri } from "@/lib/faktero/zapis-v-registri";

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
        description={t("Logo, pečiatka, farba akcentu a pätička na PDF faktúrach a cenových ponukách.")}
      />
      <PageBody>
        <div className="grid items-start gap-6 lg:grid-cols-[1fr_minmax(0,320px)]">
          <div className="grid gap-6">
            {/* Logo */}
            <section className="rounded-xl border border-border bg-card p-5 sm:p-6">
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
            <section className="rounded-xl border border-border bg-card p-5 sm:p-6">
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

          {/* Live náhľad */}
          <aside className="rounded-xl border border-border bg-card p-4 lg:sticky lg:top-[calc(var(--vyska-hlavicky)+1.5rem)]">
            <div className="text-sm font-semibold text-foreground">
              {t("Náhľad")}
            </div>
            <div className="mt-3 rounded-lg border border-border bg-background p-4 text-[10px] leading-relaxed">
              <div className="h-[3px] w-12 rounded-full" style={{ backgroundColor: accent }} />
              <div className="mt-3 flex items-start justify-between gap-3">
                {(c.invoice_show_logo ?? true) && logoPreview ? (
                  <img src={logoPreview} alt={t("Náhľad loga")} className="h-8 object-contain" />
                ) : (
                  <span className="text-[11px] font-semibold">{c.name}</span>
                )}
                <div className="text-right">
                  <div className="text-sm font-bold">FAKTÚRA</div>
                  <div className="text-muted-foreground">č. 2026001</div>
                </div>
              </div>
              <div className="mt-4 overflow-hidden rounded">
                <div
                  className="px-2 py-1 text-[9px] font-semibold uppercase text-white"
                  style={{ backgroundColor: accent }}
                >
                  Položka
                </div>
                <div className="border-b border-border px-2 py-1">
                  Konzultácia · 1 ks · {formatujMenu(120, menaNahladu)}
                </div>
                <div className="px-2 py-1">Vývoj · 4 h · {formatujMenu(400, menaNahladu)}</div>
              </div>
              <div className="mt-2 flex justify-between px-2 text-muted-foreground">
                <span>DPH {formatujCislo(sadzbaNahladu, 0, 0)} %</span>
                <span>{formatujMenu(520 * (sadzbaNahladu / 100), menaNahladu)}</span>
              </div>
              <div
                className="mt-3 flex items-center justify-between rounded px-2 py-1.5 text-white"
                style={{ backgroundColor: accent }}
              >
                <span className="font-semibold">SPOLU K ÚHRADE</span>
                <span className="font-bold">
                  {formatujMenu(520 * (1 + sadzbaNahladu / 100), menaNahladu)}
                </span>
              </div>
              {(c.invoice_show_stamp ?? true) && stampPreview && (
                <div className="mt-3">
                  <img src={stampPreview} alt={t("Náhľad pečiatky")} className="h-12 object-contain" />
                </div>
              )}
              {/* Pätička ako v PDF: Vystavil · Telefón · E-mail · Web pod čiarou v akcentovej farbe. */}
              <PataDokladu
                className="mt-3"
                male
                farba={accent}
                polozky={polozkyPaty({
                  vystavil: c.name,
                  phone: c.phone,
                  email: c.email,
                  website: c.website,
                }).map((p) => ({ ...p, popis: t(p.popis) }))}
              />
              {vlastnyTextPaty(c.invoice_footer, textZapisuVRegistri(c)) && (
                <div className="mt-1 text-[8px] text-muted-foreground">
                  {vlastnyTextPaty(c.invoice_footer, textZapisuVRegistri(c))}
                </div>
              )}
            </div>
          </aside>
        </div>
      </PageBody>
    </>
  );
}
