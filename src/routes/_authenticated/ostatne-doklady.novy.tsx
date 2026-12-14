import { preloz } from "@/lib/i18n/jazyk";
import { useT } from "@/lib/i18n/useT";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { PageHeader, PageBody } from "@/components/faktero/AppShell";
import { supabase } from "@/integrations/supabase/client";
import { getActiveCompanyId } from "@/lib/faktero/active-company";
import {
  detailOstatnehoFn,
  nastavStavOstatnychFn,
  odkazPrilohyOstatnehoFn,
  odoberPrilohuOstatnehoFn,
  spustiRozpoznanieOstatnehoFn,
  stavRozpoznaniaOstatnehoFn,
  ulozOstatnyFn,
  vazbyOstatnychFn,
} from "@/lib/faktero/ostatne-doklady.functions";
import {
  DRUHY_NA_UHRADU,
  DRUHY_OSTATNYCH,
  MAX_VELKOST_PRILOHY,
  POVOLENE_TYPY_PRILOH,
  bezpecneMeno,
  jeRozpoznaniePouzitelne,
  nazovDruhu,
  navrhniZamestnanca,
  navrhniZmluvu,
  type DruhOstatneho,
  type RozpoznanyOstatny,
} from "@/lib/faktero/ostatne-doklady";
import { STAV_DOKLADU_NAZOV } from "@/lib/faktero/doklad-stav";
import { MENY } from "@/lib/faktero/mena";
import { CheckCircle2, Loader2, Paperclip, Save, Sparkles, Trash2, Upload, X } from "lucide-react";
import { toast } from "sonner";
import { potvrd } from "@/lib/potvrdenie";
import { ostatnyDoNespracovanychFn } from "@/lib/faktero/nespracovane.functions";
import { StitkyDokladu } from "@/components/faktero/StitkyDokladu";
import { KtoKedyDokladu } from "@/components/faktero/KtoKedyDokladu";
import { HistoriaDokladu } from "@/components/faktero/HistoriaDokladu";
import { PlatbaOstatneho } from "@/components/faktero/ostatne/PlatbaOstatneho";

import { dnesBratislava } from "@/lib/faktero/datum-vystavenia";
export const Route = createFileRoute("/_authenticated/ostatne-doklady/novy")({
  head: ({ match }) => ({ meta: [{ title: preloz(match.context.jazyk, "Iný doklad — Faktero") }] }),
  /*
    `zamestnanec`, `zmluva` a `druh` predvyplnia nový doklad — z karty
    zamestnanca („Pridať exekúciu“) alebo z detailu leasingu.
  */
  validateSearch: (
    s: Record<string, unknown>,
  ): { id?: string; zamestnanec?: string; zmluva?: string; druh?: DruhOstatneho } => {
    const uuid = (v: unknown) =>
      typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v) ? v : undefined;
    const druh = DRUHY_OSTATNYCH.find((d) => d.kluc === s.druh)?.kluc;
    return {
      ...(typeof s.id === "string" && s.id ? { id: s.id } : {}),
      ...(uuid(s.zamestnanec) ? { zamestnanec: uuid(s.zamestnanec) } : {}),
      ...(uuid(s.zmluva) ? { zmluva: uuid(s.zmluva) } : {}),
      ...(druh ? { druh } : {}),
    };
  },
  component: OstatnyDokladPage,
});

type Form = {
  kind: DruhOstatneho;
  sender: string;
  subject: string;
  received_date: string;
  amount: string;
  currency: string;
  due_date: string;
  note: string;
  employee_id: string;
  financing_contract_id: string;
  variable_symbol: string;
  iban: string;
};

const PRAZDNY: Form = {
  kind: "ine",
  sender: "",
  subject: "",
  received_date: dnesBratislava(),
  amount: "",
  currency: "EUR",
  due_date: "",
  note: "",
  employee_id: "",
  financing_contract_id: "",
  variable_symbol: "",
  iban: "",
};

function velkost(b: number | null | undefined): string {
  if (!b) return "";
  return b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} kB` : `${(b / 1024 / 1024).toFixed(1)} MB`;
}

/** Súbor ako data URL — tak ho berie čítanie na serveri. */
function naDataUrl(f: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(new Error("Súbor sa nepodarilo načítať."));
    r.readAsDataURL(f);
  });
}

const cakaj = (ms: number) => new Promise((r) => setTimeout(r, ms));

function OstatnyDokladPage() {
  const { t } = useT();
  const navigate = useNavigate();
  const search = Route.useSearch();
  const doNespracovanych = useServerFn(ostatnyDoNespracovanychFn);
  async function vratDoNespracovanych() {
    if (!search.id) return;
    if (
      !(await potvrd(
        t("Vrátiť doklad do Nespracovaných dokladov? Zmizne z Iných dokladov a Faktero ho prečíta znova."),
        { potvrdit: t("Vrátiť do Nespracovaných"), zrusit: t("Späť") },
      ))
    )
      return;
    try {
      const r = await doNespracovanych({ data: { id: search.id } });
      toast.success(t("Doklad je v Nespracovaných dokladoch"));
      navigate({ to: "/nespracovane/$id", params: { id: r.id } });
    } catch (e: any) {
      toast.error(e?.message ?? t("Chyba"));
    }
  }
  const detailFn = useServerFn(detailOstatnehoFn);
  const ulozFn = useServerFn(ulozOstatnyFn);
  const stavFn = useServerFn(nastavStavOstatnychFn);
  const odkazFn = useServerFn(odkazPrilohyOstatnehoFn);
  const odoberFn = useServerFn(odoberPrilohuOstatnehoFn);
  const citajFn = useServerFn(spustiRozpoznanieOstatnehoFn);
  const stavCitaniaFn = useServerFn(stavRozpoznaniaOstatnehoFn);
  /** Čítanie prílohy cez AI: čo práve beží a čím skončilo. */
  const [citanie, setCitanie] = useState<
    | { stav: "bezi"; subor: string }
    | { stav: "hotovo"; subor: string; doplnene: string[] }
    | { stav: "chyba"; subor: string; chyba: string }
    | null
  >(null);
  const formRef = useRef<Form>(PRAZDNY);
  const cid = getActiveCompanyId();

  /*
    Id nového dokladu vzniká hneď v prehliadači: prílohy sa nahrávajú do
    priečinka `firma/doklad/` a server overí, že tam naozaj ležia.
  */
  const [id] = useState<string>(() => search.id ?? crypto.randomUUID());
  const novy = !search.id;
  const [form, setForm] = useState<Form>(() => ({
    ...PRAZDNY,
    kind: search.druh ?? PRAZDNY.kind,
    employee_id: search.zamestnanec ?? "",
    financing_contract_id: search.zmluva ?? "",
  }));
  const vazbyFn = useServerFn(vazbyOstatnychFn);
  const [vazby, setVazby] = useState<{
    zamestnanci: { id: string; first_name: string | null; last_name: string | null; meno: string }[];
    zmluvy: { id: string; contract_number: string | null; nazov: string }[];
  }>({ zamestnanci: [], zmluvy: [] });
  useEffect(() => {
    if (!cid) return;
    vazbyFn({ data: { company_id: cid } })
      .then(setVazby)
      .catch(() => {
        /* bez zoznamov sa doklad uloží aj tak, len bez väzby */
      });
    // eslint-disable-next-line
  }, [cid]);
  const [stav, setStav] = useState<string | null>(null);
  const [ulozene, setUlozene] = useState<any[]>([]);
  const [nove, setNove] = useState<File[]>([]);
  const [nacitavam, setNacitavam] = useState(!novy);
  const [stitky, setStitky] = useState<string[]>([]);
  // Uložený riadok — kto doklad nahral a spracoval.
  const [riadok, setRiadok] = useState<Record<string, any> | null>(null);
  const [ukladam, setUkladam] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (novy) return;
    (async () => {
      try {
        const d: any = await detailFn({ data: { id } });
        setForm({
          kind: d.kind,
          sender: d.sender ?? "",
          subject: d.subject ?? "",
          received_date: d.received_date,
          amount: d.amount != null ? String(d.amount) : "",
          currency: d.currency ?? "EUR",
          due_date: d.due_date ?? "",
          note: d.note ?? "",
          employee_id: d.employee_id ?? "",
          financing_contract_id: d.financing_contract_id ?? "",
          variable_symbol: d.variable_symbol ?? "",
          iban: d.iban ?? "",
        });
        setStav(d.status);
        setStitky(d.stitky ?? []);
        setRiadok(d);
        setUlozene(
          [...(d.other_document_files ?? [])].sort((a: any, b: any) => a.position - b.position),
        );
      } catch (e: any) {
        toast.error(e?.message ?? t("Doklad sa nepodarilo načítať."));
      } finally {
        setNacitavam(false);
      }
    })();
    // eslint-disable-next-line
  }, [id]);

  function nastav<K extends keyof Form>(k: K, v: Form[K]) {
    setForm((f) => ({ ...f, [k]: v }));
  }
  formRef.current = form;

  /*
    Vyplní z prílohy len prázdne polia. Čo človek medzitým napísal, sa
    neprepisuje — čítanie trvá pár sekúnd a formulár ostáva otvorený.
  */
  function doplnZRozpoznania(r: RozpoznanyOstatny): string[] {
    const f = formRef.current;
    const zmeny: Partial<Form> = {};
    const doplnene: string[] = [];
    if (f.kind === "ine" && r.kind !== "ine") {
      zmeny.kind = r.kind;
      doplnene.push(t("druh ({nazov})", { nazov: t(nazovDruhu(r.kind)) }));
    }
    if (!f.sender.trim() && r.sender) {
      zmeny.sender = r.sender;
      doplnene.push(t("odosielateľ"));
    }
    if (!f.subject.trim() && r.subject) {
      zmeny.subject = r.subject;
      doplnene.push(t("predmet"));
    }
    if (!f.amount.trim() && r.amount != null) {
      zmeny.amount = String(r.amount);
      if (r.currency) zmeny.currency = r.currency;
      doplnene.push(t("suma"));
    }
    if (!f.due_date && r.due_date) {
      zmeny.due_date = r.due_date;
      doplnene.push(t("lehota"));
    }
    if (!f.variable_symbol.trim() && r.variable_symbol) {
      zmeny.variable_symbol = r.variable_symbol;
      doplnene.push(t("variabilný symbol"));
    }
    if (!f.iban.trim() && r.iban) {
      zmeny.iban = r.iban;
      doplnene.push(t("IBAN"));
    }
    if (!f.note.trim() && r.summary) {
      zmeny.note = r.summary;
      doplnene.push(t("poznámka"));
    }
    // Exekúcia k zamestnancovi, leasing k zmluve — len pri jednoznačnej zhode.
    const druh = zmeny.kind ?? f.kind;
    const text = [r.subject, r.summary, r.sender].filter(Boolean).join(" ");
    if (druh === "exekucia" && !f.employee_id) {
      const idZ = navrhniZamestnanca(text, vazby.zamestnanci);
      if (idZ) {
        zmeny.employee_id = idZ;
        doplnene.push(t("zamestnanec"));
      }
    }
    if ((druh === "leasing_uver" || druh === "poistovna") && !f.financing_contract_id) {
      const idM = navrhniZmluvu(text, vazby.zmluvy);
      if (idM) {
        zmeny.financing_contract_id = idM;
        doplnene.push(t("zmluva"));
      }
    }
    setForm((x) => ({ ...x, ...zmeny }));
    return doplnene;
  }

  async function precitaj(f: File) {
    if (!cid) return;
    setCitanie({ stav: "bezi", subor: f.name });
    try {
      const { kluc } = await citajFn({
        data: { company_id: cid, document_id: id, subor: await naDataUrl(f) },
      });
      // Čítanie trvá zvyčajne 5–20 sekúnd; po dvoch minútach to vzdáme.
      for (let i = 0; i < 60; i++) {
        await cakaj(2000);
        const v: any = await stavCitaniaFn({ data: { company_id: cid, document_id: id, kluc } });
        if (!v.hotovo) continue;
        if (!v.ok) throw new Error(v.chyba);
        if (!jeRozpoznaniePouzitelne(v.rozpoznanie)) {
          throw new Error(t("V dokumente sa nenašiel odosielateľ ani predmet."));
        }
        setCitanie({ stav: "hotovo", subor: f.name, doplnene: doplnZRozpoznania(v.rozpoznanie) });
        return;
      }
      throw new Error(t("Čítanie trvá príliš dlho."));
    } catch (e: any) {
      setCitanie({ stav: "chyba", subor: f.name, chyba: e?.message ?? t("Dokument sa nepodarilo prečítať.") });
    }
  }

  function pridajSubory(zoznam: FileList | File[]) {
    const ok: File[] = [];
    for (const f of Array.from(zoznam)) {
      if (!POVOLENE_TYPY_PRILOH.includes(f.type)) {
        toast.error(
          t("{subor}: podporované sú PDF a obrázky (JPG, PNG, WEBP, HEIC).", { subor: f.name }),
        );
        continue;
      }
      if (f.size > MAX_VELKOST_PRILOHY) {
        toast.error(t("{subor}: súbor môže mať najviac 20 MB.", { subor: f.name }));
        continue;
      }
      ok.push(f);
    }
    if (ok.length) {
      setNove((n) => [...n, ...ok]);
      // Prvú prílohu prečíta AI sama, kým sú údaje prázdne — nech človek
      // nemusí prepisovať odosielateľa a predmet z papiera.
      const f = formRef.current;
      if (!f.sender.trim() && !f.subject.trim() && citanie?.stav !== "bezi") void precitaj(ok[0]);
    }
  }

  async function otvor(fileId: string) {
    try {
      const { url } = await odkazFn({ data: { id: fileId } });
      window.open(url, "_blank");
    } catch (e: any) {
      toast.error(e?.message ?? t("Prílohu sa nepodarilo otvoriť."));
    }
  }

  async function odober(fileId: string) {
    if (!(await potvrd(t("Odstrániť prílohu?")))) return;
    try {
      await odoberFn({ data: { id: fileId } });
      setUlozene((u) => u.filter((p) => p.id !== fileId));
    } catch (e: any) {
      toast.error(e?.message ?? t("Prílohu sa nepodarilo odstrániť."));
    }
  }

  async function uloz(spracovat: boolean) {
    if (!cid) {
      toast.error(t("Vyberte firmu"));
      return;
    }
    if (!form.received_date) {
      toast.error(t("Vyplňte dátum doručenia."));
      return;
    }
    const suma = form.amount.trim() ? Number(form.amount.replace(",", ".")) : null;
    if (suma != null && !Number.isFinite(suma)) {
      toast.error(t("Suma nie je číslo."));
      return;
    }
    setUkladam(true);
    const nahrate: { path: string; name: string; mime: string; size: number }[] = [];
    try {
      for (const [i, f] of nove.entries()) {
        const path = `${cid}/${id}/${Date.now()}-${i}-${bezpecneMeno(f.name)}`;
        const { error } = await supabase.storage
          .from("other-docs")
          .upload(path, f, { contentType: f.type, upsert: false });
        if (error) throw new Error(`${f.name}: ${error.message}`);
        nahrate.push({ path, name: f.name, mime: f.type, size: f.size });
      }
      await ulozFn({
        data: {
          company_id: cid,
          id,
          novy,
          udaje: {
            kind: form.kind,
            sender: form.sender || null,
            subject: form.subject || null,
            received_date: form.received_date,
            amount: suma,
            currency: form.currency,
            due_date: form.due_date || null,
            note: form.note || null,
            employee_id: form.employee_id || null,
            financing_contract_id: form.financing_contract_id || null,
            variable_symbol: form.variable_symbol.trim() || null,
            iban: form.iban.trim() || null,
          },
          prilohy: nahrate,
        },
      });
      let vysledok = novy ? "new" : stav;
      if (spracovat) {
        const v = await stavFn({ data: { company_id: cid, ids: [id], stav: "processed" } });
        if (v.zmenene) vysledok = "processed";
      }
      toast.success(
        vysledok === "processed" && spracovat
          ? t("Doklad uložený a spracovaný")
          : novy
            ? t("Doklad uložený medzi nespracované")
            : t("Doklad uložený"),
      );
      navigate({
        to: "/ostatne-doklady",
        search: {
          stav:
            vysledok === "processed" ? "spracovane" : vysledok === "exported" ? "odovzdane" : "nespracovane",
        },
      });
    } catch (e: any) {
      // Súbory, ku ktorým sa nezapísal doklad, by v úložisku ostali visieť.
      if (nahrate.length) {
        await supabase.storage
          .from("other-docs")
          .remove(nahrate.map((n) => n.path))
          .catch(() => {});
      }
      toast.error(e?.message ?? t("Uloženie zlyhalo."));
    } finally {
      setUkladam(false);
    }
  }

  const pole = "w-full rounded-md border border-border bg-background px-3 py-2 text-sm";
  const naUhradu = DRUHY_NA_UHRADU.includes(form.kind);

  /** Uložená príloha → súbor na prečítanie AI (napr. dočítať VS a IBAN). */
  async function precitajUlozenu(fileId: string, meno: string, mime: string | null) {
    try {
      const { url } = await odkazFn({ data: { id: fileId } });
      const blob = await (await fetch(url)).blob();
      await precitaj(new File([blob], meno, { type: mime || blob.type || "application/pdf" }));
    } catch (e: any) {
      toast.error(e?.message ?? t("Prílohu sa nepodarilo otvoriť."));
    }
  }

  return (
    <>
      <PageHeader
        title={novy ? t("Pridať iný doklad") : t("Iný doklad")}
        description={t("List, predpis, exekúcia, zmluva alebo iný podklad pre účtovníka.")}
      />
      <PageBody>
        {nacitavam ? (
          <div className="p-12 text-center text-sm text-muted-foreground">{t("Načítavam…")}</div>
        ) : (
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,360px)]">
            <div className="min-w-0 rounded-xl border border-border bg-card p-5">
              {stav && (
                <div className="mb-4 text-sm">
                  {t("Stav:")}{" "}
                  <strong>{t(STAV_DOKLADU_NAZOV[stav as keyof typeof STAV_DOKLADU_NAZOV] ?? stav)}</strong>
                </div>
              )}
              {!novy && riadok ? (
                <div className="mb-4">
                  <KtoKedyDokladu companyId={cid} agenda="ostatny" row={riadok} />
                </div>
              ) : null}
              {!novy ? (
                <div className="mb-4">
                  <StitkyDokladu
                    tabulka="other_documents"
                    id={id}
                    stitky={stitky}
                    companyId={cid}
                    onZmena={setStitky}
                  />
                </div>
              ) : null}
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block text-sm">
                  <span className="mb-1 block text-xs text-muted-foreground">{t("Druh dokladu")}</span>
                  <select
                    value={form.kind}
                    onChange={(e) => nastav("kind", e.target.value as DruhOstatneho)}
                    className={pole}
                  >
                    {DRUHY_OSTATNYCH.map((d) => (
                      <option key={d.kluc} value={d.kluc}>
                        {t(d.nazov)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block text-sm">
                  <span className="mb-1 block text-xs text-muted-foreground">{t("Dátum doručenia")}</span>
                  <input
                    type="date"
                    value={form.received_date}
                    onChange={(e) => nastav("received_date", e.target.value)}
                    className={pole}
                  />
                </label>
                <label className="block text-sm sm:col-span-2">
                  <span className="mb-1 block text-xs text-muted-foreground">{t("Odosielateľ")}</span>
                  <input
                    value={form.sender}
                    onChange={(e) => nastav("sender", e.target.value)}
                    placeholder={t("napr. exekútor, poisťovňa, daňový úrad")}
                    className={pole}
                  />
                </label>
                <label className="block text-sm sm:col-span-2">
                  <span className="mb-1 block text-xs text-muted-foreground">{t("Predmet")}</span>
                  <input
                    value={form.subject}
                    onChange={(e) => nastav("subject", e.target.value)}
                    placeholder={t("napr. exekučný príkaz, predpis poistného")}
                    className={pole}
                  />
                </label>
                {/* Suma a mena ako dve polia — v kompaktnom rozložení má tak aj suma popis v rámčeku. */}
                <div className="flex gap-2">
                  <label className="block min-w-0 flex-1 text-sm">
                    <span className="mb-1 block text-xs text-muted-foreground">{t("Suma (nepovinné)")}</span>
                    <input
                      inputMode="decimal"
                      value={form.amount}
                      onChange={(e) => nastav("amount", e.target.value)}
                      className={`${pole} min-w-0`}
                    />
                  </label>
                  <label className="block w-24 shrink-0 text-sm">
                    <span className="mb-1 block text-xs text-muted-foreground">{t("Mena")}</span>
                    <select
                      value={form.currency}
                      onChange={(e) => nastav("currency", e.target.value)}
                      className={pole}
                    >
                      {MENY.map((m) => (
                        <option key={m.code} value={m.code}>
                          {m.code}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <label className="block text-sm">
                  <span className="mb-1 block text-xs text-muted-foreground">
                    {t("Lehota / splatnosť (nepovinné)")}
                  </span>
                  <input
                    type="date"
                    value={form.due_date}
                    onChange={(e) => nastav("due_date", e.target.value)}
                    className={pole}
                  />
                </label>
                {/* Platobné údaje predpisu či výmeru — podľa nich sa hľadá platba v banke. */}
                {(naUhradu || form.variable_symbol || form.iban) && (
                  <>
                    <label className="block text-sm">
                      <span className="mb-1 block text-xs text-muted-foreground">
                        {t("Variabilný symbol (nepovinné)")}
                      </span>
                      <input
                        inputMode="numeric"
                        maxLength={10}
                        value={form.variable_symbol}
                        onChange={(e) => nastav("variable_symbol", e.target.value.replace(/\D/g, ""))}
                        className={`${pole} font-mono`}
                      />
                    </label>
                    <label className="block text-sm">
                      <span className="mb-1 block text-xs text-muted-foreground">
                        {t("IBAN na úhradu (nepovinné)")}
                      </span>
                      <input
                        value={form.iban}
                        maxLength={42}
                        onChange={(e) => nastav("iban", e.target.value.toUpperCase())}
                        placeholder="SK00 0000 0000 0000 0000 0000"
                        className={`${pole} font-mono`}
                      />
                    </label>
                  </>
                )}
                {(form.kind === "exekucia" || form.employee_id) && vazby.zamestnanci.length > 0 && (
                  <label className="block text-sm sm:col-span-2">
                    <span className="mb-1 block text-xs text-muted-foreground">
                      {t("Zamestnanec, ktorému sa zráža zo mzdy")}
                    </span>
                    <select
                      value={form.employee_id}
                      onChange={(e) => nastav("employee_id", e.target.value)}
                      className={pole}
                    >
                      <option value="">{t("— nepriradený —")}</option>
                      {vazby.zamestnanci.map((z) => (
                        <option key={z.id} value={z.id}>
                          {z.meno}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {(form.kind === "leasing_uver" || form.kind === "poistovna" || form.financing_contract_id) &&
                  vazby.zmluvy.length > 0 && (
                    <label className="block text-sm sm:col-span-2">
                      <span className="mb-1 block text-xs text-muted-foreground">
                        {t("Zmluva o leasingu alebo úvere")}
                      </span>
                      <select
                        value={form.financing_contract_id}
                        onChange={(e) => nastav("financing_contract_id", e.target.value)}
                        className={pole}
                      >
                        <option value="">{t("— nepriradená —")}</option>
                        {vazby.zmluvy.map((z) => (
                          <option key={z.id} value={z.id}>
                            {z.nazov}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                <label className="block text-sm sm:col-span-2">
                  <span className="mb-1 block text-xs text-muted-foreground">{t("Poznámka pre účtovníka")}</span>
                  <textarea
                    value={form.note}
                    onChange={(e) => nastav("note", e.target.value)}
                    rows={3}
                    className={pole}
                  />
                </label>
              </div>
            </div>

            <div className="flex min-w-0 flex-col gap-6">
            {!novy && riadok && cid ? (
              <PlatbaOstatneho
                companyId={cid}
                doklad={{
                  id,
                  kind: riadok.kind,
                  amount: riadok.amount,
                  currency: riadok.currency,
                  due_date: riadok.due_date,
                  status: riadok.status,
                  paid_at: riadok.paid_at ?? null,
                }}
                onZmena={async () => {
                  const d: any = await detailFn({ data: { id } });
                  setRiadok(d);
                }}
              />
            ) : null}
            <div className="min-w-0 rounded-xl border border-border bg-card p-5">
              <h2 className="text-sm font-semibold">{t("Prílohy")}</h2>
              <p className="mt-1 text-xs text-muted-foreground">
                {t("PDF alebo fotky, aj viac strán naraz. Najviac 20 MB na súbor. Prvú prílohu prečíta AI a vyplní druh, odosielateľa, predmet, sumu a lehotu.")}
              </p>
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOver(true);
                }}
                onDragLeave={() => setDragOver(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOver(false);
                  pridajSubory(e.dataTransfer.files);
                }}
                className={`mt-3 flex flex-col items-center justify-center rounded-lg border-2 border-dashed p-6 text-center text-sm ${
                  dragOver ? "border-primary bg-primary/5" : "border-border"
                }`}
              >
                <Upload className="mb-2 h-6 w-6 text-muted-foreground" />
                {t("Pretiahnite súbory sem alebo")}
                <button
                  type="button"
                  onClick={() => inputRef.current?.click()}
                  className="mt-2 rounded-md border border-border bg-secondary px-3 py-1.5 text-sm hover:bg-secondary/70"
                >
                  {t("Vybrať súbory")}
                </button>
                <input
                  ref={inputRef}
                  type="file"
                  multiple
                  accept={POVOLENE_TYPY_PRILOH.join(",")}
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files) pridajSubory(e.target.files);
                    e.target.value = "";
                  }}
                />
              </div>

              {citanie && (
                <div
                  role="status"
                  className={`mt-3 rounded-lg border px-3 py-2 text-sm ${
                    citanie.stav === "chyba"
                      ? "dk-pozor"
                      : "border-primary/30 bg-primary/5"
                  }`}
                >
                  {citanie.stav === "bezi" && (
                    <span className="inline-flex items-center gap-2">
                      <Loader2 className="h-4 w-4 animate-spin" />{" "}
                      {t("Čítam {subor}…", { subor: citanie.subor })}
                    </span>
                  )}
                  {citanie.stav === "hotovo" &&
                    (citanie.doplnene.length
                      ? t("Z prílohy som doplnil: {polia}. Skontrolujte to.", {
                          polia: citanie.doplnene.join(", "),
                        })
                      : t("Príloha je prečítaná, všetky polia už boli vyplnené."))}
                  {citanie.stav === "chyba" &&
                    t("Prílohu sa nepodarilo prečítať: {chyba} Vyplňte údaje ručne.", {
                      chyba: t(citanie.chyba),
                    })}
                </div>
              )}

              {(ulozene.length > 0 || nove.length > 0) && (
                <ul className="mt-4 space-y-2">
                  {ulozene.map((p) => (
                    <li key={p.id} className="flex items-center gap-2 text-sm">
                      <Paperclip className="h-4 w-4 shrink-0 text-muted-foreground" />
                      <button
                        onClick={() => otvor(p.id)}
                        className="min-w-0 flex-1 truncate text-left hover:underline"
                        title={p.name}
                      >
                        {p.name}
                      </button>
                      <span className="shrink-0 text-xs text-muted-foreground">{velkost(p.size)}</span>
                      <button
                        onClick={() => void precitajUlozenu(p.id, p.name, p.mime)}
                        disabled={citanie?.stav === "bezi"}
                        title={t("Doplniť prázdne polia z tejto prílohy (aj VS a IBAN)")}
                        aria-label={t("Prečítať {nazov}", { nazov: p.name })}
                        className="rounded p-1 text-primary hover:bg-primary/10 disabled:opacity-40"
                      >
                        <Sparkles className="h-4 w-4" />
                      </button>
                      <button
                        onClick={() => odober(p.id)}
                        aria-label={t("Odstrániť {nazov}", { nazov: p.name })}
                        className="rounded p-1 hover:bg-destructive/10"
                      >
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </button>
                    </li>
                  ))}
                  {nove.map((f, i) => (
                    <li key={`${f.name}-${i}`} className="flex items-center gap-2 text-sm">
                      <Paperclip className="h-4 w-4 shrink-0 text-primary" />
                      <span className="min-w-0 flex-1 truncate" title={f.name}>
                        {f.name}
                      </span>
                      <span className="shrink-0 text-xs text-muted-foreground">
                        {velkost(f.size)} · {t("nahrá sa pri uložení")}
                      </span>
                      <button
                        onClick={() => precitaj(f)}
                        disabled={citanie?.stav === "bezi"}
                        title={t("Vyplniť údaje z tejto prílohy")}
                        aria-label={t("Prečítať {nazov}", { nazov: f.name })}
                        className="rounded p-1 text-primary hover:bg-primary/10 disabled:opacity-40"
                      >
                        <Sparkles className="h-4 w-4" />
                      </button>
                      <button
                        onClick={() => setNove((n) => n.filter((_, j) => j !== i))}
                        aria-label={t("Nepridávať {nazov}", { nazov: f.name })}
                        className="rounded p-1 hover:bg-secondary"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            </div>

            {/* Tlačidlá až za prílohami — na mobile je karta Prílohy pod formulárom a patrí pred uloženie.
                Na mobile pod sebou na celú šírku, hlavné tlačidlo hore. */}
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end lg:col-span-2">
              <button
                onClick={() => navigate({ to: "/ostatne-doklady" })}
                className="rounded-md border border-border px-4 py-2 text-sm hover:bg-secondary"
              >
                {t("Zrušiť")}
              </button>
              {!novy && search.id && stav === "new" && (
                <button
                  onClick={() => void vratDoNespracovanych()}
                  disabled={ukladam}
                  title={t("Doklad sa presunie do Nespracovaných a prečíta znova — napr. keď je to bloček alebo faktúra")}
                  className="rounded-md border border-border px-4 py-2 text-sm hover:bg-secondary disabled:opacity-50"
                >
                  {t("Vrátiť do Nespracovaných")}
                </button>
              )}
              {(novy || stav === "new") && (
                <button
                  onClick={() => uloz(true)}
                  disabled={ukladam}
                  className="inline-flex items-center justify-center gap-1.5 rounded-md border border-primary/40 bg-primary/10 px-4 py-2 text-sm font-semibold text-primary-hover hover:bg-primary/15 disabled:opacity-50"
                >
                  <CheckCircle2 className="h-4 w-4" /> {t("Uložiť a spracovať")}
                </button>
              )}
              <button
                onClick={() => uloz(false)}
                disabled={ukladam}
                className="inline-flex items-center justify-center gap-1.5 rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary-hover disabled:opacity-50"
              >
                {ukladam ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                {t("Uložiť")}
              </button>
            </div>
            {!novy && riadok && cid ? (
              <div className="min-w-0 lg:col-span-2">
                <HistoriaDokladu companyId={cid} agenda="ostatny" id={id} row={riadok} />
              </div>
            ) : null}
          </div>
        )}
      </PageBody>
    </>
  );
}
