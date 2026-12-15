import type { Ref } from "react";
import { Loader2 } from "lucide-react";
import { PomerEditor, type PomerHodnota } from "@/components/faktero/PomerEditor";
import { KATEGORIE_VYDAVKOV } from "@/lib/mobile/kategorie-vydavkov";
import {
  AGENDY,
  PREDVOLENE,
  ponuka,
  ponukaClenenia,
  TYPY_DOKLADU_POLOZKY,
  TYPY_PLATBY_POLOZKY,
  type DruhCiselnika,
  type TypDokladuPolozky,
  type TypPlatbyPolozky,
} from "@/lib/faktero/predkontacie";
import { useT } from "@/lib/i18n/useT";

/*
  Formulár jedného kódu číselníka (predkontácia, členenie DPH, stredisko…).

  Jeden pre stránku Predkontácie a členenie DPH/KV aj pre okno „Pridať
  predkontáciu“ pri doklade (PridatPredkontaciuOkno) — oba ukladajú cez
  `ulozPredkontaciuFn` a nesmú sa rozísť.
*/

export type FormularKodu = {
  id: string | null;
  kod: string;
  popis: string;
  agenda: string;
  ucet_md: string;
  ucet_d: string;
  aktivne: boolean;
  druhy_dokladov: string[];
  kategoria: string;
  pomer: PomerHodnota;
  typ_dokladu: TypDokladuPolozky | "vydane" | "prijate" | null;
  typ_platby: TypPlatbyPolozky | null;
};

export const PRAZDNY_KOD: FormularKodu = {
  id: null,
  kod: "",
  popis: "",
  agenda: "",
  ucet_md: "",
  ucet_d: "",
  aktivne: true,
  druhy_dokladov: [],
  kategoria: "",
  pomer: null,
  typ_dokladu: null,
  typ_platby: null,
};

/** Záznamy číselníka firmy — pre ponuku predkontácií a členení pri pomere. */
export type ZaznamPreFormular = Parameters<typeof ponuka>[0][number];

const vstup = "w-full rounded-md border border-input bg-background px-3 py-2 text-sm";

export function FormularKoduCiselnika({
  druh,
  form,
  setForm,
  upravujemSystemovy = false,
  zaznamy,
  busy,
  onZrus,
  onUloz,
  refObal,
  className,
}: {
  druh: DruhCiselnika;
  form: FormularKodu;
  setForm: (f: FormularKodu) => void;
  /** Systémový kód — skratka sa nedá meniť, len popis a ostatné. */
  upravujemSystemovy?: boolean;
  zaznamy: ZaznamPreFormular[];
  busy: boolean;
  onZrus: () => void;
  onUloz: () => void;
  refObal?: Ref<HTMLDivElement>;
  /** Trieda obalu (mriežka so 6 stĺpcami); predvolene rámček na stránke číselníka. */
  className?: string;
}) {
  const { t } = useT();
  return (
      <div ref={refObal} className={className ?? "mt-4 grid gap-3 rounded-lg border border-primary/30 bg-primary/5 p-3 sm:grid-cols-6 sm:p-4"}>
        <label className="block sm:col-span-1">
          <span className="text-xs font-medium text-muted-foreground">{t("Kód")}</span>
          <input
            value={form.kod}
            onChange={(e) => setForm({ ...form, kod: e.target.value })}
            // Systémový kód je spoločný pre všetky firmy — meniť sa dá popis, nie skratka.
            readOnly={upravujemSystemovy}
            title={upravujemSystemovy ? t("Systémový kód sa nedá premenovať — pridajte vlastný.") : undefined}
            className={`${vstup} ${upravujemSystemovy ? "bg-muted text-muted-foreground" : ""}`}
            placeholder={
              druh === "predkontacia"
                ? "1Fp"
                : druh === "clenenie_dph"
                  ? "PD"
                  : druh === "ciselny_rad"
                    ? "26FP"
                    : druh === "pokladna"
                      ? "HP"
                      : "BA"
            }
            autoFocus
          />
        </label>
        <label className="block sm:col-span-2">
          <span className="text-xs font-medium text-muted-foreground">{t("Popis")}</span>
          <input
            value={form.popis}
            onChange={(e) => setForm({ ...form, popis: e.target.value })}
            className={vstup}
            placeholder={druh === "predkontacia" ? t("Nákup materiálu") : t("Tuzemské plnenie")}
          />
        </label>
        <label className="block sm:col-span-1">
          <span className="text-xs text-muted-foreground">
            {druh === "predkontacia" ? t("Agenda") : t("Typ")}
          </span>
          {druh === "predkontacia" ? (
            <select
              value={form.agenda}
              onChange={(e) => setForm({ ...form, agenda: e.target.value })}
              className={vstup}
            >
              <option value="">{t("všetky")}</option>
              {AGENDY.map((a) => (
                <option key={a.kod} value={a.kod}>
                  {t(a.nazov)}
                </option>
              ))}
            </select>
          ) : (
            <input
              value={form.agenda}
              onChange={(e) => setForm({ ...form, agenda: e.target.value })}
              className={vstup}
              placeholder={t("napr. prijaté plnenia")}
            />
          )}
        </label>
        {druh === "predkontacia" ? (
          <>
            <label className="block">
              <span className="text-xs font-medium text-muted-foreground">MD</span>
              <input
                value={form.ucet_md}
                onChange={(e) => setForm({ ...form, ucet_md: e.target.value })}
                className={vstup}
                placeholder="501"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-muted-foreground">D</span>
              <input
                value={form.ucet_d}
                onChange={(e) => setForm({ ...form, ucet_d: e.target.value })}
                className={vstup}
                placeholder="321"
              />
            </label>
          </>
        ) : (
          <div className="sm:col-span-2" />
        )}
        <div className="sm:col-span-4">
          <span className="text-xs text-muted-foreground">
            {t("Ponúkať pri dokladoch (nič nezaškrtnuté = všade)")}
          </span>
          <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1">
            {PREDVOLENE.filter((p) =>
              druh === "clenenie_dph" ? p.clenenie : p.predkontacia,
            ).map((p) => (
              <label key={p.kluc} className="flex items-center gap-1.5 text-xs">
                <input
                  type="checkbox"
                  checked={form.druhy_dokladov.includes(p.kluc)}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      druhy_dokladov: e.target.checked
                        ? [...form.druhy_dokladov, p.kluc]
                        : form.druhy_dokladov.filter((k) => k !== p.kluc),
                    })
                  }
                />
                {t(p.nazov)}
              </label>
            ))}
          </div>
        </div>
        {druh === "predkontacia" && (
          <>
            <label className="block">
              <span className="text-xs font-medium text-muted-foreground">{t("Typ dokladu")}</span>
              <select
                value={form.typ_dokladu ?? ""}
                onChange={(e) =>
                  setForm({ ...form, typ_dokladu: (e.target.value || null) as TypDokladuPolozky | null })
                }
                className={vstup}
              >
                <option value="">{t("Všetky doklady")}</option>
                {TYPY_DOKLADU_POLOZKY.map((x) => (
                  <option key={x.kod} value={x.kod}>
                    {t(x.nazov)}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="text-xs font-medium text-muted-foreground">{t("Typ platby")}</span>
              <select
                value={form.typ_platby ?? ""}
                onChange={(e) =>
                  setForm({ ...form, typ_platby: (e.target.value || null) as TypPlatbyPolozky | null })
                }
                className={vstup}
              >
                <option value="">{t("Všetky platby")}</option>
                {TYPY_PLATBY_POLOZKY.map((x) => (
                  <option key={x.kod} value={x.kod}>
                    {t(x.nazov)}
                  </option>
                ))}
              </select>
            </label>
            <p className="text-xs text-muted-foreground sm:col-span-4 sm:self-end">
              {t(
                "Pri doklade s rovnakým typom a platbou sa táto položka ponúkne medzi prvými — napr. „Nákup PHM – platba kartou“ len pri bločku platenom kartou.",
              )}
            </p>
          </>
        )}
        <label className="block sm:col-span-2">
          <span className="text-xs font-medium text-muted-foreground">{t("Použiť sám pre kategóriu nákladu")}</span>
          <select
            value={form.kategoria}
            onChange={(e) => setForm({ ...form, kategoria: e.target.value })}
            className={vstup}
          >
            <option value="">—</option>
            {KATEGORIE_VYDAVKOV.map((k) => (
              <option key={k.kod} value={k.kod}>
                {t(k.nazov)}
              </option>
            ))}
          </select>
        </label>
        {druh === "predkontacia" && (
          <div className="sm:col-span-6">
            <PomerEditor
              value={form.pomer}
              onChange={(pomer) => setForm({ ...form, pomer })}
              predkontacie={ponuka(zaznamy, "predkontacia")}
              clenenia={ponukaClenenia(ponuka(zaznamy, "clenenie_dph"), "prijata")}
              agenda={form.agenda}
            />
          </div>
        )}
        <div className="flex flex-wrap items-center justify-end gap-2 sm:col-span-6">
          <p className="mr-auto text-xs text-muted-foreground">
            {t("Kód musí byť rovnaký ako v Pohode, inak ho Pohoda pri importe nenájde.")}
          </p>
          <button
            onClick={onZrus}
            className="rounded-md border border-input bg-card px-3 py-1.5 text-sm font-semibold hover:bg-secondary"
          >
            {t("Zrušiť")}
          </button>
          <button
            onClick={onUloz}
            disabled={busy || !form.kod.trim()}
            className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-sm font-semibold text-primary-foreground hover:bg-primary-hover disabled:opacity-50"
          >
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            {t("Uložiť")}
          </button>
        </div>
      </div>
  );
}
