import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Loader2, UserPlus, X } from "lucide-react";
import { toast } from "sonner";
import { useZatvorNaEscape } from "@/hooks/useZatvorNaEscape";
import { supabase } from "@/integrations/supabase/client";
import { getActiveCompanyId } from "@/lib/faktero/active-company";
import { IcoLookupButton } from "@/components/faktero/IcoLookupButton";
import { CompanyNameAutocomplete } from "@/components/faktero/CompanyNameAutocomplete";
import { mergeCompanyAutofill } from "@/lib/faktero/company-autofill";
import { findCustomerByIcoFn } from "@/lib/faktero/company-lookup.functions";
import { useServerFn } from "@tanstack/react-start";
import { useDohladaniePartnera } from "@/hooks/useDohladaniePartnera";
import { StavDohladaniaPartnera } from "@/components/faktero/StavDohladaniaPartnera";
import { predvyplnZVstupu } from "@/lib/faktero/partner-zo-vstupu";
import { useT } from "@/lib/i18n/useT";
import { DalsieEmailyEditor } from "@/components/faktero/DalsieEmaily";
import {
  chybyDalsichEmailov,
  dalsieEmailyNaZapis,
  type DalsiEmail,
} from "@/lib/faktero/dalsie-emaily";

type Props = {
  /**
   * Text z hľadania. IČO / DIČ / IČ DPH ide do svojho poľa a firma sa hneď
   * dohľadá v registri; iný text sa predvyplní ako názov.
   */
  defaultName?: string;
  onClose: () => void;
  onCreated: (customer: any) => void;
};

export function NewCustomerModal({ defaultName, onClose, onCreated }: Props) {
  const { t } = useT();
  useZatvorNaEscape(onClose);
  const [saving, setSaving] = useState(false);
  const [dup, setDup] = useState<null | {
    id: string;
    name: string;
    ico: string | null;
    email: string | null;
  }>(null);
  const findDup = useServerFn(findCustomerByIcoFn);
  const [vstup] = useState(() => predvyplnZVstupu(defaultName, { nazov: true }));
  const [f, setF] = useState(() => ({
    name: vstup.name ?? "",
    ico: vstup.ico ?? "",
    typ: "firma",
    dic: vstup.dic ?? "",
    ic_dph: vstup.ic_dph ?? "",
    email: "",
    phone: "",
    iban: "",
    street: "",
    city: "",
    zip: "",
    country: (vstup.country ?? "SK") as string,
  }));
  const startDohladania = vstup.name === undefined && (vstup.ico || vstup.dic) ? vstup : null;
  const dohladanie = useDohladaniePartnera(startDohladania, setF);
  const [dalsie, setDalsie] = useState<DalsiEmail[]>([]);

  useEffect(() => {
    const cid = getActiveCompanyId();
    const ico = f.ico.replace(/\s+/g, "");
    // Fyzická osoba IČO nemá, takže sa ani nekontroluje duplicita podľa neho.
    if (f.typ === "fyzicka" || !cid || !/^\d{6,8}$/.test(ico)) {
      setDup(null);
      return;
    }
    const h = setTimeout(async () => {
      try {
        const r = await findDup({ data: { ico, companyId: cid } });
        if (r.match) setDup(r.match);
        else setDup(null);
      } catch {
        setDup(null);
      }
    }, 500);
    return () => clearTimeout(h);
  }, [f.ico, f.typ]);

  const fyzicka = f.typ === "fyzicka";

  async function save() {
    if (!f.name.trim())
      return toast.error(fyzicka ? t("Zadajte meno a priezvisko") : t("Zadajte názov firmy"));
    const cid = getActiveCompanyId();
    if (!cid) return toast.error(t("Nie je vybraná firma"));
    if (dup) {
      toast.error(t("Odberateľ s týmto IČO už existuje: {nazov}", { nazov: dup.name }));
      return;
    }
    if (chybyDalsichEmailov(dalsie, f.email).some(Boolean))
      return toast.error(t("Opravte ďalšie e-maily — niektorá adresa nie je platná."));
    const dalsieNaZapis = dalsieEmailyNaZapis(dalsie, f.email);
    setSaving(true);
    const { data, error } = await supabase
      .from("customers")
      .insert({
        company_id: cid,
        name: f.name.trim(),
        typ: f.typ,
        // Fyzická osoba IČO ani daňové čísla nemá — nech tam nezostanú
        // po prepnutí typu.
        ico: fyzicka ? null : f.ico.trim() || null,
        dic: fyzicka ? null : f.dic.trim() || null,
        ic_dph: fyzicka ? null : f.ic_dph.trim() || null,
        email: f.email.trim() || null,
        phone: f.phone.trim() || null,
        iban: f.iban.replace(/\s+/g, "").toUpperCase() || null,
        street: f.street.trim() || null,
        city: f.city.trim() || null,
        zip: f.zip.trim() || null,
        country: f.country.trim() || "SK",
        // Kľúč len s adresami — bez nich zápis funguje aj pred migráciou stĺpca.
        ...(dalsieNaZapis.length ? { dalsie_emaily: dalsieNaZapis } : {}),
      })
      .select("id, name, ico, dic, ic_dph, street, city, zip, country, email")
      .single();
    setSaving(false);
    if (error || !data)
      return toast.error(error?.message ?? t("Nepodarilo sa vytvoriť odberateľa"));
    toast.success(t("Odberateľ bol vytvorený."));
    onCreated(data);
  }

  if (typeof document === "undefined") return null;
  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t("Nový odberateľ")}
        className="w-full max-w-2xl rounded-2xl border border-border bg-card shadow-xl max-h-[calc(100dvh-2rem)] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-border px-5 py-3">
          <div className="flex items-center gap-2">
            <UserPlus className="h-4 w-4 text-primary" />
            <h3 className="text-sm font-semibold">{t("Nový odberateľ")}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("Zavrieť")}
            className="rounded-md p-1 hover:bg-muted"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="space-y-4 p-5">
          {dup && (
            <div className="fk-oznam fk-oznam-pozor rounded-md px-3 py-2 text-xs">
              {t("Odberateľ s týmto IČO už existuje:")} <strong>{dup.name}</strong>.{" "}
              {t("Použite existujúceho odberateľa namiesto vytvárania duplikátu.")}
              <button
                type="button"
                onClick={() => onCreated(dup)}
                className="ml-2 underline hover:no-underline"
              >
                {t("Použiť existujúceho")}
              </button>
            </div>
          )}
          <div className="mb-3 flex flex-wrap gap-2">
            {[
              { kod: "firma", popis: "Firma alebo živnostník" },
              { kod: "fyzicka", popis: "Fyzická osoba (nepodnikateľ)" },
            ].map((volba) => (
              <button
                key={volba.kod}
                type="button"
                onClick={() => setF((p) => ({ ...p, typ: volba.kod }))}
                className={`rounded-md border px-3 py-1.5 text-sm ${
                  f.typ === volba.kod
                    ? "border-primary bg-primary/10 font-medium text-primary-hover"
                    : "border-border hover:bg-secondary"
                }`}
              >
                {t(volba.popis)}
              </button>
            ))}
          </div>
          <StavDohladaniaPartnera s={dohladanie} className="-mt-1 mb-1" />
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={fyzicka ? "Meno a priezvisko *" : "Názov firmy *"} className="col-span-full">
              {fyzicka ? (
                <input
                  autoFocus
                  value={f.name}
                  onChange={(e) => setF((p) => ({ ...p, name: e.target.value }))}
                  placeholder={t("Ján Novák")}
                  className={input}
                />
              ) : (
                <CompanyNameAutocomplete
                  autoFocus
                  value={f.name}
                  onChange={(v) => setF((p) => ({ ...p, name: v }))}
                  onPick={(d, { auto }) =>
                    setF((p) =>
                      mergeCompanyAutofill(p, d, { mode: auto ? "fill-empty" : "overwrite" }),
                    )
                  }
                  className={input}
                />
              )}
            </Field>
            {!fyzicka && (
              // IČO s tlačidlom na celom riadku, DIČ a IČ DPH pod ním (Tony 30. 12. 2026).
              <Field label="IČO" className="col-span-full">
                <div className="flex max-w-xl flex-wrap -space-x-px items-start">
                  <input
                    value={f.ico}
                    onChange={(e) => setF({ ...f, ico: e.target.value })}
                    className={`${input} min-w-[min(14rem,100%)] flex-1 rounded-l-md focus:z-10`}
                  />
                  <IcoLookupButton
                    ico={f.ico}
                    aktualne={{ name: f.name, dic: f.dic, ic_dph: f.ic_dph, street: f.street, city: f.city, zip: f.zip }}
                    // Prvé dohľadanie robí okno samo (aj účet z FS) — tlačidlo
                    // sa automaticky ozve až po zmene IČO.
                    autoLookup={!startDohladania || f.ico !== (startDohladania.ico ?? "")}
                    krajina={f.country}
                    onResult={(d, { auto }) =>
                      setF((prev) =>
                        mergeCompanyAutofill(prev, d, { mode: auto ? "fill-empty" : "overwrite" }),
                      )
                    }
                  />
                </div>
              </Field>
            )}
            {!fyzicka && (
              <Field label="DIČ">
                <input
                  value={f.dic}
                  onChange={(e) => setF({ ...f, dic: e.target.value })}
                  className={input}
                />
              </Field>
            )}
            {!fyzicka && (
              <Field label="IČ DPH">
                <input
                  value={f.ic_dph}
                  onChange={(e) => setF({ ...f, ic_dph: e.target.value })}
                  className={input}
                />
              </Field>
            )}
            <Field label="Email">
              <input
                type="email"
                value={f.email}
                onChange={(e) => setF({ ...f, email: e.target.value })}
                className={input}
              />
              <DalsieEmailyEditor
                className="mt-1"
                hlavny={f.email}
                hodnota={dalsie}
                onChange={setDalsie}
              />
            </Field>
            <Field label="Telefón">
              <input
                value={f.phone}
                onChange={(e) => setF({ ...f, phone: e.target.value })}
                className={input}
              />
            </Field>
            <Field label="IBAN" className="sm:col-span-2">
              <input
                value={f.iban}
                onChange={(e) => setF({ ...f, iban: e.target.value.toUpperCase() })}
                placeholder="SK.."
                className={input}
              />
            </Field>
            <Field label="Ulica" className="sm:col-span-2">
              <input
                value={f.street}
                onChange={(e) => setF({ ...f, street: e.target.value })}
                className={input}
              />
            </Field>
            <Field label="Mesto">
              <input
                value={f.city}
                onChange={(e) => setF({ ...f, city: e.target.value })}
                className={input}
              />
            </Field>
            <Field label="PSČ">
              <input
                value={f.zip}
                onChange={(e) => setF({ ...f, zip: e.target.value })}
                className={input}
              />
            </Field>
            <Field label="Krajina">
              <input
                value={f.country}
                onChange={(e) => setF({ ...f, country: e.target.value })}
                className={input}
              />
            </Field>
          </div>
          <div className="flex justify-end gap-2 border-t border-border pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-border px-3 py-2 text-sm hover:bg-secondary"
            >
              {t("Zrušiť")}
            </button>
            <button
              type="button"
              onClick={save}
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
            >
              {saving ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <UserPlus className="h-4 w-4" />
              )}
              {t("Vytvoriť odberateľa")}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}

const input =
  "w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:border-primary focus:outline-none";

function Field({
  label,
  children,
  className,
}: {
  label: string;
  children: React.ReactNode;
  className?: string;
}) {
  const { t } = useT();
  return (
    <div className={className}>
      <label className="text-xs font-medium text-muted-foreground">{t(label)}</label>
      <div className="mt-1">{children}</div>
    </div>
  );
}
