/*
  PDF a odoslanie objednávky e-mailom (ako v POHODE) — pre hlavičku detailu
  objednávky (`DocumentDetailHeader` → `secondaryActions`).

  - druh "prijata": PDF „Potvrdenie objednávky“, e-mail odberateľovi.
  - druh "vydana": PDF „Objednávka“, e-mail dodávateľovi; rozpracovaná sa
    odoslaním sama označí ako odoslaná (`onOdoslane` → obnoviť detail).

  Stiahnutie PDF sa po skončení predplatného nestráži, odoslanie áno
  (useVystupPovoleny + server). Testovaciu firmu zastaví strážca na serveri.
*/
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Download, Mail } from "lucide-react";
import { toast } from "sonner";
import { SekundarnaAkcia } from "@/components/faktero/DocumentDetailHeader";
import { useVystupPovoleny } from "@/hooks/useVystupPovoleny";
import { useZatvorNaEscape } from "@/hooks/useZatvorNaEscape";
import { useT } from "@/lib/i18n/useT";
import {
  pdfObjednavkyFn,
  poslatObjednavkuFn,
  predvolenyMailObjednavkyFn,
} from "@/lib/faktero/objednavky-doklad.functions";

export function TlacObjednavky({
  companyId,
  druh,
  id,
  zrusena,
  onOdoslane,
}: {
  companyId: string;
  druh: "prijata" | "vydana";
  id: string;
  /** Zrušenú objednávku nemá zmysel posielať — tlačidlo e-mailu sa vypne. */
  zrusena?: boolean;
  /** Po odoslaní (vydaná objednávka mohla zmeniť stav na Odoslaná). */
  onOdoslane?: () => void;
}) {
  const { t } = useT();
  const pdf = useServerFn(pdfObjednavkyFn);
  const predvolene = useServerFn(predvolenyMailObjednavkyFn);
  const poslat = useServerFn(poslatObjednavkuFn);
  const vystup = useVystupPovoleny(companyId);
  const [busy, setBusy] = useState<null | "pdf" | "mail" | "okno">(null);
  const [okno, setOkno] = useState(false);
  const [form, setForm] = useState({ recipient_email: "", subject: "", message: "" });
  useZatvorNaEscape(okno ? () => setOkno(false) : null);

  const nadpisOkna =
    druh === "prijata" ? t("Poslať potvrdenie objednávky") : t("Poslať objednávku dodávateľovi");

  async function stiahni() {
    setBusy("pdf");
    try {
      const r = await pdf({ data: { company_id: companyId, druh, id } });
      window.open(r.signedUrl, "_blank");
    } catch (e: any) {
      toast.error(e?.message ? t(e.message) : t("PDF sa nepodarilo vytvoriť"));
    } finally {
      setBusy(null);
    }
  }

  async function otvorOkno() {
    if (!vystup.over()) return;
    setBusy("okno");
    try {
      const r = await predvolene({ data: { company_id: companyId, druh, id } });
      setForm({ recipient_email: r.recipient_email, subject: r.subject, message: r.message });
      setOkno(true);
    } catch (e: any) {
      toast.error(e?.message ? t(e.message) : t("Chyba"));
    } finally {
      setBusy(null);
    }
  }

  async function odosli() {
    if (!form.recipient_email.trim()) {
      toast.error(t("Zadajte e-mail príjemcu."));
      return;
    }
    setBusy("mail");
    try {
      const r = await poslat({ data: { company_id: companyId, druh, id, ...form } });
      toast.success(
        r.oznacena_odoslana
          ? t("Objednávka je odoslaná — od teraz sa počíta ako tovar na ceste.")
          : t("E-mail odoslaný"),
      );
      setOkno(false);
      onOdoslane?.();
    } catch (e: any) {
      toast.error(e?.message ? t(e.message) : t("Chyba"));
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <SekundarnaAkcia
        ikona={Download}
        label={busy === "pdf" ? t("Generujem…") : t("Stiahnuť PDF")}
        onClick={stiahni}
        disabled={busy !== null}
      />
      <SekundarnaAkcia
        ikona={Mail}
        label={t("Poslať e-mailom")}
        title={zrusena ? t("Zrušenú objednávku nemožno odoslať.") : (vystup.dovod ?? nadpisOkna)}
        onClick={otvorOkno}
        disabled={busy !== null || zrusena || !vystup.povoleny}
      />
      {okno && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          onClick={() => setOkno(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={nadpisOkna}
            className="w-full max-w-lg space-y-3 rounded-xl border border-border bg-card p-5 max-h-[calc(100dvh-2rem)] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-lg font-semibold">{nadpisOkna}</h3>
            <label className="block text-sm">
              <span className="font-medium">{t("Príjemca")}</span>
              <input
                type="email"
                value={form.recipient_email}
                onChange={(e) => setForm({ ...form, recipient_email: e.target.value })}
                className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              />
            </label>
            <label className="block text-sm">
              <span className="font-medium">{t("Predmet")}</span>
              <input
                value={form.subject}
                onChange={(e) => setForm({ ...form, subject: e.target.value })}
                className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              />
            </label>
            <label className="block text-sm">
              <span className="font-medium">{t("Správa")}</span>
              <textarea
                rows={6}
                value={form.message}
                onChange={(e) => setForm({ ...form, message: e.target.value })}
                className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              />
            </label>
            <p className="text-xs text-muted-foreground">
              {druh === "prijata"
                ? t("PDF potvrdenia objednávky sa pripojí automaticky.")
                : t("PDF objednávky sa pripojí automaticky. Rozpracovaná objednávka sa odoslaním označí ako odoslaná.")}
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setOkno(false)}
                className="rounded-md border border-border px-3 py-2 text-sm"
              >
                {t("Zrušiť")}
              </button>
              <button
                type="button"
                onClick={odosli}
                disabled={busy === "mail"}
                className="rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground disabled:opacity-60"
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
