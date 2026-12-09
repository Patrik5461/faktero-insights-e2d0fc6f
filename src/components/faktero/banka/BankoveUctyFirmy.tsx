import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Landmark, Link2, Loader2, Mail, Pencil, Plus, Star, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { formatujIban, upravIban } from "@/lib/faktero/platobny-ucet";
import { bicZIban } from "@/lib/faktero/bic-z-iban";
import { nazovBanky } from "@/lib/faktero/banka-z-iban";
import { MENY } from "@/lib/faktero/mena";
import { useUctyFirmy } from "./VyberUctu";
import { potvrd } from "@/lib/potvrdenie";
import { useT } from "@/lib/i18n/useT";
import { Kopirovatelne } from "@/components/faktero/Kopirovat";
import { kodBankyZIban } from "@/lib/faktero/pripojit-banku";
import { fsUctyFirmyFn } from "@/lib/faktero/fs-zoznamy.functions";
import { FsStitokUctu, FsVarovanieUctu, otazkaFsUctu, useFsUcty } from "./FsStavUctu";

/**
 * Bankové účty firmy, na ktoré môžu prísť peniaze za faktúry. Predvolený sa
 * dáva na nové faktúry a drží ho aj `companies.iban` (číta ho množstvo
 * starších miest). Na faktúre sa dá vybrať iný.
 */
export function BankoveUctyFirmy({ companyId }: { companyId: string }) {
  const { t } = useT();
  const { ucty, obnov } = useUctyFirmy(companyId);
  const [novy, setNovy] = useState({
    name: "",
    iban: "",
    swift: "",
    bank_name: "",
    currency: "EUR",
  });
  const [pridavam, setPridavam] = useState(false);
  const [pracujem, setPracujem] = useState(false);
  /*
    IBAN-y účtov pripojených v Banke. Pripojený účet sa sem pridá sám
    (spúšťač bank_accounts_do_firmy) — tu ho len označíme. Odpojenie banky
    účet firmy neodstráni.
  */
  // IBAN → poskytovateľ pripojenia („email“ = len e-mailové notifikácie, inak API/PSD2).
  const [pripojene, setPripojene] = useState<Map<string, string>>(new Map());
  useEffect(() => {
    let zive = true;
    supabase
      .from("bank_accounts")
      .select("iban, bank_connections(provider)")
      .eq("company_id", companyId)
      .not("iban", "is", null)
      .then(({ data }) => {
        if (!zive) return;
        setPripojene(
          new Map(
            (data ?? []).map((r: any) => [
              String(r.iban ?? "")
                .replace(/\s+/g, "")
                .toUpperCase(),
              String(r.bank_connections?.provider ?? ""),
            ]),
          ),
        );
      });
    return () => {
      zive = false;
    };
  }, [companyId, ucty]);

  /*
    Overenie vo FS: komu je účet zverejnený (ds_dph_iban). Štítky pri účtoch
    a varovanie pod práve písaným IBAN-om; pred uložením cudzieho účtu sa
    pýtame (prípad: CZ firma s IBAN-om, ktorý FS eviduje pri inom DIČ).
  */
  const fsZoznam = useFsUcty(companyId, ucty?.map((u) => u.iban) ?? []);
  const platnyNovy = upravIban(novy.iban);
  const fsNovy = useFsUcty(companyId, platnyNovy ? [platnyNovy] : []);
  const dotazFs = useServerFn(fsUctyFirmyFn);

  async function pridaj(e: React.FormEvent) {
    e.preventDefault();
    const iban = upravIban(novy.iban);
    if (!iban) return toast.error(t("IBAN nie je platný — skontrolujte ho, prosím."));
    setPracujem(true);
    // Overiť priamo — výsledok pod poľom ešte nemusí byť načítaný.
    const fs = await dotazFs({ data: { company_id: companyId, ibany: [iban] } }).catch(() => null);
    const otazka = otazkaFsUctu(fs, iban, t);
    if (otazka && !(await potvrd(otazka, { potvrdit: t("Áno, pridať účet") }))) {
      setPracujem(false);
      return;
    }
    const { error } = await supabase.from("company_bank_accounts").insert({
      company_id: companyId,
      name: novy.name.trim() || null,
      iban,
      swift: novy.swift.trim().toUpperCase() || null,
      bank_name: novy.bank_name.trim() || null,
      currency: novy.currency,
      // Prvý účet je predvolený — inak by faktúry nemali kam ukázať.
      is_default: !ucty?.length,
      position: ucty?.length ?? 0,
    });
    setPracujem(false);
    if (error) {
      return toast.error(
        error.message.includes("company_bank_accounts_iban_uq")
          ? t("Tento účet už je pridaný.")
          : error.message,
      );
    }
    setNovy({ name: "", iban: "", swift: "", bank_name: "", currency: "EUR" });
    setPridavam(false);
    toast.success(t("Účet pridaný."));
    obnov();
  }

  async function nastavPredvoleny(id: string) {
    const otazka = otazkaFsUctu(fsZoznam, ucty?.find((u) => u.id === id)?.iban, t);
    if (otazka && !(await potvrd(otazka, { potvrdit: t("Áno, nastaviť ako predvolený") }))) return;
    setPracujem(true);
    // Najprv zrušiť starý predvolený — jedinečný index nepustí dva naraz.
    const e1 = await supabase
      .from("company_bank_accounts")
      .update({ is_default: false })
      .eq("company_id", companyId)
      .eq("is_default", true);
    const e2 = e1.error
      ? e1
      : await supabase.from("company_bank_accounts").update({ is_default: true }).eq("id", id);
    setPracujem(false);
    if (e2.error) return toast.error(e2.error.message);
    toast.success(t("Predvolený účet zmenený. Nové faktúry ho dostanú automaticky."));
    obnov();
  }

  /*
    Skratka účtu v Pohode — faktúra s týmto účtom ide do Pohody s ňou (inak so
    spoločnou skratkou z Prepojenia s Pohodou). Ukladá sa pri opustení poľa.
  */
  async function ulozSkratku(id: string, povodna: string | null | undefined, nova: string) {
    const v = nova.trim().slice(0, 19) || null;
    if ((povodna ?? null) === v) return;
    const { error } = await supabase
      .from("company_bank_accounts")
      .update({ pohoda_skratka: v })
      .eq("id", id);
    if (error) return toast.error(error.message);
    toast.success(t("Skratka účtu uložená."));
    obnov();
  }

  /*
    Premenovanie účtu (aj pripojeného — „Fio 2603448575/8330“ → „Fio EUR SK“).
    Názov sa ukazuje vo výbere účtu na faktúre. Uloží sa Enterom alebo
    opustením poľa, Escape úpravu zahodí.
  */
  const [premenuvam, setPremenuvam] = useState<string | null>(null);
  async function ulozNazov(id: string, povodny: string | null | undefined, novyNazov: string) {
    setPremenuvam(null);
    const v = novyNazov.trim().slice(0, 120) || null;
    if ((povodny ?? null) === v) return;
    const { error } = await supabase.from("company_bank_accounts").update({ name: v }).eq("id", id);
    if (error) return toast.error(error.message);
    toast.success(t("Názov účtu uložený."));
    obnov();
  }

  async function zmaz(id: string, predvoleny: boolean) {
    if (predvoleny && (ucty?.length ?? 0) > 1) {
      return toast.error(t("Najprv nastavte ako predvolený iný účet."));
    }
    if (!(await potvrd(t("Odstrániť účet? Vystavené faktúry si ho ponechajú.")))) return;
    const { error } = await supabase.from("company_bank_accounts").delete().eq("id", id);
    if (error) return toast.error(error.message);
    toast.success(t("Účet odstránený."));
    obnov();
  }

  const pole = "mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm";
  return (
    <section className="rounded-xl border border-border bg-card p-6" data-bankove-ucty-firmy="">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h2 className="text-base font-semibold">{t("Bankové účty")}</h2>
        <Link
          to="/bankove-ucty/pripojit"
          data-pripojit-psd2=""
          className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground hover:bg-primary/90"
        >
          <Link2 className="h-4 w-4" /> {t("Pripojiť cez banku (PSD2)")}
        </Link>
      </div>
      <p className="mt-1 text-sm text-muted-foreground">
        {t(
          "Na ktorý účet majú odberatelia platiť. Predvolený dostane každá nová faktúra; pri vystavení aj na hotovej faktúre sa dá zvoliť iný.",
        )}{" "}
        {t("Účty pripojené v Banke sa sem pridajú samy.")}
      </p>

      {ucty === null ? (
        <p className="mt-4 text-sm text-muted-foreground">{t("Načítavam…")}</p>
      ) : ucty.length === 0 ? (
        <p className="mt-4 rounded-md border border-warning/40 bg-warning/5 p-3 text-sm text-warning">
          {t("Zatiaľ žiadny účet — faktúry nebudú mať číslo účtu ani QR platbu.")}
        </p>
      ) : (
        <ul className="mt-4 divide-y divide-border rounded-lg border border-border">
          {ucty.map((u) => (
            <li key={u.id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
              <div className="min-w-0 flex-1">
                <div className="font-medium">
                  {premenuvam === u.id ? (
                    <input
                      autoFocus
                      defaultValue={u.name ?? ""}
                      placeholder={u.bank_name || t("Účet")}
                      maxLength={120}
                      aria-label={t("Názov účtu {iban}", { iban: u.iban })}
                      data-nazov-uctu=""
                      onBlur={(e) => ulozNazov(u.id, u.name, e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          (e.target as HTMLInputElement).blur();
                        } else if (e.key === "Escape") {
                          e.stopPropagation();
                          setPremenuvam(null);
                        }
                      }}
                      className="w-full max-w-xs rounded-md border border-input bg-background px-2 py-1 text-sm font-medium"
                    />
                  ) : (
                    <>
                      {u.name || u.bank_name || t("Účet")}
                      <button
                        type="button"
                        onClick={() => setPremenuvam(u.id)}
                        aria-label={t("Premenovať účet {iban}", { iban: u.iban })}
                        title={t("Premenovať účet")}
                        data-premenovat-ucet=""
                        className="ml-1 inline-flex rounded p-1 align-middle text-muted-foreground hover:bg-secondary hover:text-foreground"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                    </>
                  )}
                  {u.currency !== "EUR" && (
                    <span className="ml-2 text-xs text-muted-foreground">{u.currency}</span>
                  )}
                  {(() => {
                    const provider = pripojene.get(u.iban.replace(/\s+/g, "").toUpperCase());
                    if (provider === undefined) return null;
                    return provider === "email" ? (
                      <span
                        title={t("Pohyby chodia z e-mailových notifikácií banky. Cez API by prišli aj zostatky.")}
                        className="ml-2 inline-flex items-center gap-1 rounded-full bg-secondary px-2 py-0.5 text-xs text-muted-foreground"
                      >
                        <Mail className="h-3 w-3" /> {t("pripojený cez e-mail")}
                      </span>
                    ) : (
                      <span
                        data-pripojeny-api=""
                        title={t("Účet je pripojený v Banke a pridal sa sem automaticky.")}
                        className="ml-2 inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-xs font-medium text-emerald-700 dark:text-emerald-400"
                      >
                        <Landmark className="h-3 w-3" /> {t("Pripojený cez API")}
                      </span>
                    );
                  })()}
                  <FsStitokUctu fs={fsZoznam} iban={u.iban} />
                  {u.is_default && (
                    <span className="ml-2 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary-hover">
                      {t("predvolený")}
                    </span>
                  )}
                </div>
                <div className="font-mono text-xs text-muted-foreground">
                  <Kopirovatelne hodnota={u.iban.replace(/\s+/g, "")} popis="IBAN">
                    {formatujIban(u.iban)}
                  </Kopirovatelne>
                  {u.swift && (
                    <>
                      {" · "}
                      <Kopirovatelne hodnota={u.swift} popis="SWIFT/BIC" />
                    </>
                  )}
                </div>
              </div>
              {!pripojene.has(u.iban.replace(/\s+/g, "").toUpperCase()) && (
                <Link
                  to="/bankove-ucty/pripojit"
                  search={{ banka: kodBankyZIban(u.iban) }}
                  title={t("Pohyby a zostatky sa načítajú automaticky, keď účet pripojíte cez banku.")}
                  className="inline-flex items-center gap-1 rounded-md border border-primary/40 px-2 py-1 text-xs font-medium text-primary hover:bg-primary/5"
                >
                  <Link2 className="h-3.5 w-3.5" /> {t("Pripojiť cez banku")}
                </Link>
              )}
              <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
                {t("Skratka pre účtovníctvo")}
                <input
                  key={`${u.id}-${u.pohoda_skratka ?? ""}`}
                  defaultValue={u.pohoda_skratka ?? ""}
                  maxLength={19}
                  placeholder={t("napr. {x}", { x: "TB" })}
                  aria-label={t("Skratka účtu {iban} v Pohode", { iban: u.iban })}
                  onBlur={(e) => ulozSkratku(u.id, u.pohoda_skratka, e.target.value)}
                  className="w-20 rounded-md border border-input bg-background px-2 py-1 text-xs text-foreground"
                />
              </label>
              {!u.is_default && (
                <button
                  onClick={() => nastavPredvoleny(u.id)}
                  disabled={pracujem}
                  className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-xs hover:bg-secondary disabled:opacity-50"
                >
                  <Star className="h-3.5 w-3.5" /> {t("Nastaviť ako predvolený")}
                </button>
              )}
              <button
                onClick={() => zmaz(u.id, u.is_default)}
                aria-label={t("Odstrániť účet {iban}", { iban: u.iban })}
                className="rounded-md p-1.5 hover:bg-destructive/10"
              >
                <Trash2 className="h-4 w-4 text-destructive" />
              </button>
            </li>
          ))}
        </ul>
      )}

      {pridavam ? (
        <form
          onSubmit={pridaj}
          className="mt-4 grid gap-3 rounded-lg border border-border p-4 sm:grid-cols-2"
        >
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground sm:col-span-2">
            {t("Pohyby a zostatky sa načítajú automaticky, keď účet pripojíte cez banku.")}
            <Link
              to="/bankove-ucty/pripojit"
              search={platnyNovy ? { banka: kodBankyZIban(platnyNovy) } : {}}
              className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
            >
              <Link2 className="h-3.5 w-3.5" /> {t("Pripojiť cez banku (PSD2)")}
            </Link>
          </p>
          <label className="block text-sm">
            <span className="font-medium">{t("Názov (napr. „Tatra banka EUR“)")}</span>
            <input
              value={novy.name}
              onChange={(e) => setNovy({ ...novy, name: e.target.value })}
              className={pole}
            />
          </label>
          <label className="block text-sm">
            <span className="font-medium">IBAN *</span>
            <input
              required
              value={novy.iban}
              onChange={(e) => {
                const iban = e.target.value;
                const platny = upravIban(iban);
                // Platný IBAN doplní SWIFT a banku (ak ich používateľ ešte nezadal).
                setNovy((n) => ({
                  ...n,
                  iban,
                  swift: platny && !n.swift.trim() ? (bicZIban(platny) ?? n.swift) : n.swift,
                  bank_name: platny && !n.bank_name.trim() ? (nazovBanky(platny) ?? n.bank_name) : n.bank_name,
                }));
              }}
              aria-invalid={novy.iban.replace(/\s+/g, "").length >= 15 && !upravIban(novy.iban)}
              className={`${pole} font-mono`}
            />
            {novy.iban.replace(/\s+/g, "").length >= 15 &&
              (upravIban(novy.iban) ? (
                <span className="mt-1 block text-xs text-emerald-700 dark:text-emerald-400">
                  {t("IBAN je platný.")}
                </span>
              ) : (
                <span className="mt-1 block text-xs text-destructive">
                  {t("IBAN nie je platný — nesedí kontrolný súčet alebo dĺžka. Skontrolujte ho.")}
                </span>
              ))}
          </label>
          {platnyNovy && (
            <FsVarovanieUctu fs={fsNovy} iban={platnyNovy} className="sm:col-span-2" />
          )}
          <label className="block text-sm">
            <span className="font-medium">SWIFT/BIC</span>
            <input
              value={novy.swift}
              onChange={(e) => setNovy({ ...novy, swift: e.target.value })}
              className={`${pole} font-mono`}
            />
          </label>
          <label className="block text-sm">
            <span className="font-medium">{t("Banka")}</span>
            <input
              value={novy.bank_name}
              onChange={(e) => setNovy({ ...novy, bank_name: e.target.value })}
              className={pole}
            />
          </label>
          <label className="block text-sm">
            <span className="font-medium">{t("Mena účtu")}</span>
            <select
              value={novy.currency}
              onChange={(e) => setNovy({ ...novy, currency: e.target.value })}
              className={pole}
            >
              {MENY.map((m) => (
                <option key={m.code} value={m.code}>
                  {m.code}
                </option>
              ))}
            </select>
          </label>
          <div className="flex items-end gap-2">
            <button
              type="submit"
              disabled={pracujem}
              className="inline-flex items-center gap-1.5 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50"
            >
              {pracujem && <Loader2 className="h-4 w-4 animate-spin" />} {t("Pridať účet")}
            </button>
            <button
              type="button"
              onClick={() => setPridavam(false)}
              className="rounded-md border border-border px-3 py-2 text-sm"
            >
              {t("Zrušiť")}
            </button>
          </div>
        </form>
      ) : (
        <button
          onClick={() => setPridavam(true)}
          className="mt-4 inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-1.5 text-sm hover:bg-secondary"
        >
          <Plus className="h-4 w-4" /> {t("Pridať účet")}
        </button>
      )}
    </section>
  );
}
