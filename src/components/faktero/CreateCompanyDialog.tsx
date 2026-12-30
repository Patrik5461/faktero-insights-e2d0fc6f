import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { setActiveCompanyId } from "@/lib/faktero/active-company";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { IcoLookupButton } from "@/components/faktero/IcoLookupButton";
import { CompanyNameAutocomplete } from "@/components/faktero/CompanyNameAutocomplete";
import { mergeCompanyAutofill } from "@/lib/faktero/company-autofill";

import { VyberKrajiny } from "@/components/faktero/VyberKrajiny";
import { VyberRezimuDph } from "@/components/faktero/VyberRezimuDph";
import { zosuladSchemu, type SchemaDph } from "@/lib/faktero/dph-rezim";
import { krajinaDane } from "@/lib/faktero/vat-rates";
import { jeUstIdNr, popiskyIdentifikatorov } from "@/lib/faktero/firma-de";
import { domacaMena } from "@/lib/faktero/kurzy";
import { useT } from "@/lib/i18n/useT";
import { uplatniKodPartnera } from "@/lib/faktero/partner-odkaz";
import { priradPartneraFirmeFn } from "@/lib/faktero/partner-program.functions";
type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated?: (companyId: string) => void;
};

const EMPTY = {
  name: "",
  ico: "",
  dic: "",
  ic_dph: "",
  email: "",
  phone: "",
  street: "",
  city: "",
  zip: "",
  country: "SK",
  vat_payer: false,
  vat_scheme: "sk_neplatitel" as SchemaDph,
};

export function CreateCompanyDialog({ open, onOpenChange, onCreated }: Props) {
  const { t } = useT();
  const priradPartnera = useServerFn(priradPartneraFirmeFn);
  const [form, setForm] = useState(EMPTY);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  function set<K extends keyof typeof EMPTY>(k: K, v: string) {
    setForm((f) => {
      const n = { ...f, [k]: v };
      // Krajina prepína, ktoré paragrafy pripadajú do úvahy.
      if (k === "country") n.vat_scheme = zosuladSchemu(f.vat_scheme, krajinaDane(v), f.vat_payer);
      return n;
    });
  }

  function reset() {
    setForm(EMPTY);
    setErrorMsg(null);
    setLoading(false);
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (loading) return;
    setErrorMsg(null);
    if (!form.name.trim()) {
      setErrorMsg(t("Zadajte názov firmy."));
      return;
    }
    if (krajinaDane(form.country) === "DE" && form.ic_dph.trim() && !jeUstIdNr(form.ic_dph)) {
      setErrorMsg(t("USt-IdNr. má tvar DE a 9 číslic, napríklad DE123456789."));
      return;
    }
    setLoading(true);
    try {
      const { data: companyId, error } = await supabase.rpc("create_company_with_owner", {
        _name: form.name,
        _ico: form.ico || undefined,
        _dic: form.dic || undefined,
        _ic_dph: form.ic_dph || undefined,
        _street: form.street || undefined,
        _city: form.city || undefined,
        _zip: form.zip || undefined,
        // Do databázy kód krajiny, nie názov z registra („Česká republika“).
        _country: krajinaDane(form.country),
        _email: form.email || undefined,
        _phone: form.phone || undefined,
        // Domáca mena podľa krajiny — česká firma fakturuje predvolene v korunách.
        _default_currency: domacaMena(form.country),
        _vat_payer: form.vat_payer,
        _vat_scheme: zosuladSchemu(form.vat_scheme, krajinaDane(form.country), form.vat_payer),
      });
      if (error || !companyId) {
        console.error("[create_company]", error);
        throw new Error(error?.message ?? t("Nepodarilo sa vytvoriť firmu."));
      }
      const id = companyId as string;
      setActiveCompanyId(id);
      // Odkaz na odporúčanie účtovníka (?partner=) — chyba onboarding nezastaví.
      await uplatniKodPartnera(id, priradPartnera);
      toast.success(t("Firma bola vytvorená."));
      onCreated?.(id);
      reset();
      onOpenChange(false);
      // Hard reload so all company-scoped data and context refresh.
      window.location.assign("/dashboard");
    } catch (err: any) {
      const msg = err?.message ?? t("Nepodarilo sa vytvoriť firmu.");
      setErrorMsg(msg);
      setLoading(false);
    }
  }

  // Nemecká firma: Steuernummer a USt-IdNr. namiesto DIČ a IČ DPH, IČO nepovinné.
  const jeDe = krajinaDane(form.country) === "DE";
  const popisky = popiskyIdentifikatorov(form.country);

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!loading) {
          onOpenChange(o);
          if (!o) reset();
        }
      }}
    >
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t("Pridať firmu")}</DialogTitle>
          <DialogDescription>
            {t("Vytvorte ďalšiu firmu, ku ktorej budete mať prístup ako vlastník.")}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} className="space-y-4">
          {errorMsg && (
            <div
              role="alert"
              className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
            >
              {errorMsg}
            </div>
          )}
          <label className="block">
            <span className="text-sm font-semibold">{t("Názov firmy *")}</span>
            <div className="mt-1">
              <CompanyNameAutocomplete
                value={form.name}
                onChange={(v) => set("name", v)}
                onPick={(d, { auto }) =>
                  setForm((f) =>
                    mergeCompanyAutofill(f, d, { mode: auto ? "fill-empty" : "overwrite" }),
                  )
                }
              />
            </div>
          </label>
          {/* IČO s tlačidlom na celom riadku, DIČ a IČ DPH pod ním; políčko
              najmenej 14 rem — tlačidlo a hlášky z registra ho nesmú stlačiť
              (Tony 29.–30. 12. 2026); keď sa nezmestia, tlačidlo prejde pod políčko. */}
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="col-span-full block min-w-0">
              <span className="text-sm font-semibold">{t(popisky.ico)}</span>
              <div className="mt-1 flex max-w-xl flex-wrap -space-x-px items-start">
                <input
                  value={form.ico}
                  onChange={(e) => set("ico", e.target.value)}
                  inputMode={jeDe ? undefined : "numeric"}
                  className={`min-w-[min(14rem,100%)] flex-1 border border-input bg-background px-3 py-2 text-sm focus:z-10 ${jeDe ? "rounded-md" : "rounded-l-md"}`}
                />
                {!jeDe && (
                  <IcoLookupButton
                    ico={form.ico}
                    aktualne={{ name: form.name, dic: form.dic, ic_dph: form.ic_dph, street: form.street, city: form.city, zip: form.zip }}
                    krajina={form.country}
                    onResult={(d, { auto }) =>
                      setForm((f) =>
                        mergeCompanyAutofill(f, d, { mode: auto ? "fill-empty" : "overwrite" }),
                      )
                    }
                  />
                )}
              </div>
            </label>
            <Field label={popisky.dic} value={form.dic} onChange={(v) => set("dic", v)} />
            <Field label={popisky.icDph} value={form.ic_dph} onChange={(v) => set("ic_dph", v)} />
          </div>
          <VyberRezimuDph
            krajina={form.country}
            platitel={form.vat_payer}
            schema={form.vat_scheme}
            icDph={form.ic_dph}
            onZmena={({ platitel, schema }) =>
              setForm((f) => ({ ...f, vat_payer: platitel, vat_scheme: schema }))
            }
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Email" value={form.email} onChange={(v) => set("email", v)} />
            <Field label="Telefón" value={form.phone} onChange={(v) => set("phone", v)} />
          </div>
          <Field label="Ulica" value={form.street} onChange={(v) => set("street", v)} />
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Mesto" value={form.city} onChange={(v) => set("city", v)} />
            <Field label="PSČ" value={form.zip} onChange={(v) => set("zip", v)} />
            <VyberKrajiny hodnota={form.country} onZmena={(v) => set("country", v)} />
          </div>
          <DialogFooter>
            <button
              type="button"
              onClick={() => {
                if (!loading) {
                  onOpenChange(false);
                  reset();
                }
              }}
              className="rounded-md border border-input px-4 py-2 text-sm font-semibold hover:bg-accent"
            >
              {t("Zrušiť")}
            </button>
            <button
              type="submit"
              disabled={loading}
              className="rounded-md bg-primary px-5 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary-hover disabled:opacity-60"
            >
              {loading ? t("Vytváram…") : t("Vytvoriť firmu")}
            </button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function Field({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  const { t } = useT();
  return (
    <label className="block">
      <span className="text-sm font-semibold">{t(label)}</span>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
      />
    </label>
  );
}
