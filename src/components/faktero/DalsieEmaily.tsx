/*
  Viac e-mailov pri odberateľovi — editor v karte kontaktu a pole adresátov
  v okne odoslania. Logika (kontrola, predvyplnenie) je v `lib/faktero/dalsie-emaily.ts`.
*/
import { useState } from "react";
import { Plus, X } from "lucide-react";
import { useT } from "@/lib/i18n/useT";
import {
  chybyDalsichEmailov,
  jePlatnyEmail,
  MAX_ADRESATOV,
  MAX_DALSICH_EMAILOV,
  MAX_POZNAMKA,
  rozdelEmaily,
  textChybyEmailu,
  type DalsiEmail,
} from "@/lib/faktero/dalsie-emaily";

/**
 * „+ Pridať e-mail“ pod hlavným e-mailom: každá ďalšia adresa má poznámku
 * a políčko „Uviesť na faktúre“. Hlavný e-mail sa edituje zvlášť.
 */
export function DalsieEmailyEditor({
  hodnota,
  hlavny,
  onChange,
  className,
}: {
  hodnota: DalsiEmail[];
  hlavny?: string | null;
  onChange: (v: DalsiEmail[]) => void;
  className?: string;
}) {
  const { t } = useT();
  const chyby = chybyDalsichEmailov(hodnota, hlavny);
  const zmen = (i: number, z: Partial<DalsiEmail>) =>
    onChange(hodnota.map((r, j) => (j === i ? { ...r, ...z } : r)));
  return (
    <div className={className} data-dalsie-emaily="">
      {hodnota.length > 0 && (
        <div className="space-y-2">
          <span className="block text-sm font-semibold">{t("Ďalšie e-maily")}</span>
          {hodnota.map((r, i) => {
            const chyba = textChybyEmailu(chyby[i]);
            return (
              <div key={i} className="rounded-md border border-border p-2">
                <div className="flex flex-wrap items-start gap-2">
                  <input
                    type="email"
                    value={r.email}
                    aria-label={t("Ďalší e-mail {n}", { n: i + 1 })}
                    aria-invalid={chyba ? true : undefined}
                    placeholder="uctaren@firma.sk"
                    onChange={(e) => zmen(i, { email: e.target.value })}
                    className="min-w-0 flex-[2_1_12rem] rounded-md border border-input bg-background px-3 py-1.5 text-sm"
                  />
                  <input
                    value={r.poznamka ?? ""}
                    maxLength={MAX_POZNAMKA}
                    aria-label={t("Poznámka k e-mailu {n}", { n: i + 1 })}
                    placeholder={t("Poznámka, napr. účtovníctvo")}
                    onChange={(e) => zmen(i, { poznamka: e.target.value })}
                    className="min-w-0 flex-[1_1_8rem] rounded-md border border-input bg-background px-3 py-1.5 text-sm"
                  />
                  <button
                    type="button"
                    aria-label={t("Odobrať e-mail")}
                    title={t("Odobrať e-mail")}
                    onClick={() => onChange(hodnota.filter((_, j) => j !== i))}
                    className="shrink-0 rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-destructive"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <label className="mt-1.5 inline-flex items-center gap-2 text-xs">
                  <input
                    type="checkbox"
                    checked={r.na_fakture}
                    onChange={(e) => zmen(i, { na_fakture: e.target.checked })}
                  />
                  {t("Uviesť na faktúre")}
                </label>
                {chyba && <span className="mt-1 block text-xs text-destructive">{t(chyba)}</span>}
              </div>
            );
          })}
        </div>
      )}
      {hodnota.length < MAX_DALSICH_EMAILOV && (
        <button
          type="button"
          onClick={() => onChange([...hodnota, { email: "", poznamka: "", na_fakture: false }])}
          className="mt-1 inline-flex items-center gap-1 text-sm text-primary hover:underline"
        >
          <Plus className="h-3.5 w-3.5" /> {t("Pridať e-mail")}
        </button>
      )}
      {hodnota.length > 0 && (
        <span className="mt-1 block text-xs text-muted-foreground">
          {t("Faktúra e-mailom ide na hlavný aj všetky ďalšie adresy. Na faktúre sú len tie s „Uviesť na faktúre“.")}
        </span>
      )}
    </div>
  );
}

/** Ďalšie e-maily v zozname/detaile — len na čítanie. */
export function DalsieEmailyZoznam({
  emaily,
  className,
}: {
  emaily: { email: string; poznamka?: string | null }[];
  className?: string;
}) {
  if (!emaily.length) return null;
  return (
    <span className={className}>
      {emaily.map((e) => (
        <span key={e.email} className="block break-all">
          {e.email}
          {e.poznamka ? <span className="text-muted-foreground"> ({e.poznamka})</span> : null}
        </span>
      ))}
    </span>
  );
}

/**
 * Pole „Komu“ s viacerými adresami: štítky s krížikom a políčko na ďalšiu
 * adresu (Enter, čiarka alebo bodkočiarka ju pridá; vložený zoznam sa rozdelí).
 */
export function PoleAdresatov({
  hodnota,
  onChange,
  id,
}: {
  hodnota: string[];
  onChange: (v: string[]) => void;
  id?: string;
}) {
  const { t } = useT();
  const [text, setText] = useState("");
  const [chyba, setChyba] = useState<string | null>(null);
  const pridaj = (vstup: string) => {
    const nove = rozdelEmaily(vstup);
    if (!nove.length) return true;
    const zle = nove.filter((e) => !jePlatnyEmail(e));
    if (zle.length) {
      setChyba(t("Neplatná e-mailová adresa: {adresa}", { adresa: zle.join(", ") }));
      return false;
    }
    const mam = new Set(hodnota.map((h) => h.toLowerCase()));
    const spolu = [...hodnota, ...nove.filter((e) => !mam.has(e.toLowerCase()))];
    if (spolu.length > MAX_ADRESATOV) {
      setChyba(t("Najviac {n} adresátov v jednom e-maile.", { n: MAX_ADRESATOV }));
      return false;
    }
    setChyba(null);
    onChange(spolu);
    return true;
  };
  return (
    <div data-pole-adresatov="">
      <div className="mt-1 flex flex-wrap items-center gap-1.5 rounded-md border border-input bg-background px-2 py-1.5 focus-within:ring-1 focus-within:ring-ring">
        {hodnota.map((a) => (
          <span
            key={a}
            className="inline-flex max-w-full items-center gap-1 rounded-full bg-secondary px-2 py-0.5 text-xs"
          >
            <span className="min-w-0 break-all">{a}</span>
            <button
              type="button"
              aria-label={t("Odobrať adresáta {adresa}", { adresa: a })}
              title={t("Odobrať")}
              onClick={() => onChange(hodnota.filter((h) => h !== a))}
              className="rounded-full p-0.5 text-muted-foreground hover:text-destructive"
            >
              <X className="h-3 w-3" />
            </button>
          </span>
        ))}
        <input
          id={id}
          type="email"
          multiple
          value={text}
          aria-label={t("Pridať adresáta")}
          placeholder={hodnota.length ? t("+ ďalšia adresa") : "odberatel@firma.sk"}
          onChange={(e) => {
            const v = e.target.value;
            if (/[,;]\s*$/.test(v)) {
              if (pridaj(v)) setText("");
              else setText(v.replace(/[,;]\s*$/, ""));
            } else setText(v);
          }}
          onPaste={(e) => {
            const v = e.clipboardData.getData("text");
            if (rozdelEmaily(v).length > 1) {
              e.preventDefault();
              if (pridaj(v)) setText("");
            }
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              if (pridaj(text)) setText("");
            } else if (e.key === "Backspace" && !text && hodnota.length) {
              onChange(hodnota.slice(0, -1));
            }
          }}
          onBlur={() => {
            if (text.trim() && pridaj(text)) setText("");
          }}
          className="min-w-[10rem] flex-1 border-0 bg-transparent px-1 py-0.5 text-sm shadow-none outline-none ring-0 focus:border-0 focus:outline-none focus:ring-0 focus-visible:ring-0"
        />
      </div>
      {chyba && <span className="mt-1 block text-xs text-destructive">{chyba}</span>}
    </div>
  );
}

