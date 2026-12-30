import { useEffect, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, Download, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { useServerFn } from "@tanstack/react-start";
import {
  lookupCompanyByIcoFn,
  companyLookupConfiguredFn,
} from "@/lib/faktero/company-lookup.functions";
import type { NormalizedCompany } from "@/lib/faktero/company-registry.server";
import { useT } from "@/lib/i18n/useT";

type Props = {
  ico: string;
  onResult: (data: NormalizedCompany, opts: { auto: boolean }) => void;
  className?: string;
  /** Enable automatic debounced lookup when user types 8 digits. Default: true. */
  autoLookup?: boolean;
  /**
   * Krajina vo formulári (SK/CZ). Slovenské a české IČO sa prekrývajú — keď
   * firma s tým istým číslom existuje v oboch, načíta sa táto a druhá sa ponúkne.
   */
  krajina?: string | null;
  /** Optional callback after a duplicate-customer check fires (caller wires findCustomerByIcoFn). */
  /**
   * Čo je teraz vo formulári — kvôli upozorneniu, keď register hovorí niečo
   * iné. Register vyplnené polia nikdy neprepíše (Tony 18. 12. 2026), len
   * ponúkne „Prevziať z registra“.
   */
  aktualne?: Partial<Record<"name" | "dic" | "ic_dph" | "street" | "city" | "zip", string | null | undefined>>;
};

const POLIA_ROZDIELU: { kluc: "name" | "dic" | "ic_dph" | "street" | "city" | "zip"; popis: string }[] = [
  { kluc: "name", popis: "Názov" },
  { kluc: "dic", popis: "DIČ" },
  { kluc: "ic_dph", popis: "IČ DPH" },
  { kluc: "street", popis: "Ulica" },
  { kluc: "city", popis: "Mesto" },
  { kluc: "zip", popis: "PSČ" },
];
const norm = (v: unknown) => String(v ?? "").replace(/\s+/g, " ").trim().toLowerCase();

/** Polia, ktoré sú vyplnené vo formulári aj v registri, ale líšia sa. */
export function rozdielyOdRegistra(
  aktualne: Props["aktualne"],
  d: NormalizedCompany,
): { popis: string; register: string }[] {
  if (!aktualne) return [];
  return POLIA_ROZDIELU.flatMap(({ kluc, popis }) => {
    const ja = norm(aktualne[kluc]);
    const reg = String((d as any)[kluc] ?? "").trim();
    if (!ja || !reg) return [];
    const a = kluc === "zip" || kluc === "dic" || kluc === "ic_dph" ? ja.replace(/\s/g, "") : ja;
    const b = kluc === "zip" || kluc === "dic" || kluc === "ic_dph" ? norm(reg).replace(/\s/g, "") : norm(reg);
    return a === b ? [] : [{ popis, register: reg }];
  });
}

export function IcoLookupButton({ ico, onResult, className, autoLookup = true, krajina, aktualne }: Props) {
  // Optimistic default: show the button immediately. Server config check
  // only downgrades to `false` if FinStat is confirmed missing.
  const { t } = useT();
  const [enabled, setEnabled] = useState(true);
  const [loading, setLoading] = useState(false);
  const [missing, setMissing] = useState<null | { dic: boolean; ic_dph: boolean }>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Register IČO nepozná — len upozornenie, uložiť sa dá (Tony 29. 12. 2026).
  const [nenajdene, setNenajdene] = useState(false);
  // Tá istá IČO aj v druhej krajine (SK ↔ CZ) — ponuka jedným klikom.
  const [alternativa, setAlternativa] = useState<NormalizedCompany | null>(null);
  // Register hovorí niečo iné, než je vyplnené — ponuka prevziať (nič sa neprepíše samo).
  const [rozdiel, setRozdiel] = useState<{ data: NormalizedCompany; polia: { popis: string; register: string }[] } | null>(null);
  const lookup = useServerFn(lookupCompanyByIcoFn);
  const cfg = useServerFn(companyLookupConfiguredFn);
  const lastAutoIcoRef = useRef<string>("");
  // Aktuálne IČO — neskorá odpoveď pre staré IČO nesmie hlásiť „nenašli“ pri novom.
  const aktualneIcoRef = useRef<string>("");
  aktualneIcoRef.current = (ico ?? "").trim().replace(/\s+/g, "");
  const successTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  function showSuccess(msg: string) {
    setError(null);
    setSuccess(msg);
    if (successTimerRef.current) clearTimeout(successTimerRef.current);
    successTimerRef.current = setTimeout(() => setSuccess(null), 3000);
  }

  useEffect(
    () => () => {
      if (successTimerRef.current) clearTimeout(successTimerRef.current);
    },
    [],
  );

  // Nové IČO — stará hláška „nenašli“ už neplatí.
  useEffect(() => setNenajdene(false), [ico]);

  useEffect(() => {
    cfg()
      .then((r) => setEnabled(!!r?.enabled))
      .catch(() => setEnabled(false));
  }, []);

  async function run(auto = false) {
    const v = (ico ?? "").trim().replace(/\s+/g, "");
    if (!v) return toast.error(t("Zadajte IČO"));
    if (!/^\d+$/.test(v)) return toast.error(t("IČO môže obsahovať len číslice"));
    if (v.length < 6 || v.length > 8) return toast.error(t("Neplatné IČO"));
    setLoading(true);
    setMissing(null);
    // Clear any previous success/error before issuing a new lookup.
    setError(null);
    setSuccess(null);
    setNenajdene(false);
    setAlternativa(null);
    setRozdiel(null);
    try {
      const res = await lookup({ data: { ico: v, krajina: krajina ?? null } });
      if (res.status === "ok") {
        // Vždy len dopĺňa prázdne polia — aj po kliknutí (Tony 18. 12. 2026).
        onResult(res.data, { auto: true });
        const polia = rozdielyOdRegistra(aktualne, res.data);
        setRozdiel(polia.length ? { data: res.data, polia } : null);
        setAlternativa(res.alternativa ?? null);
        const dicMissing = !res.data.dic;
        const icDphMissing = !res.data.ic_dph;
        if (dicMissing || icDphMissing) setMissing({ dic: dicMissing, ic_dph: icDphMissing });
        // Data populated successfully — guarantee no error state remains visible.
        setError(null);
        const msg =
          res.zdroj === "ares"
            ? t("Údaje boli načítané z českého registra ARES.")
            : res.cached
              ? t("Údaje boli načítané z FinStat (cache).")
              : t("Údaje boli načítané z FinStat.");
        showSuccess(msg);
        if (!auto) toast.success(msg);
      } else if (res.status === "not_found") {
        // Nie chyba: IČO môže byť pridelené a register ho ešte nemá
        // (organizačná zložka). Vyplnené polia ostávajú, uložiť sa dá.
        if (aktualneIcoRef.current === v) setNenajdene(true);
        if (!auto) toast.info(t("V registri sme ho nenašli — IČO môžete aj tak uložiť."));
      } else {
        const m = String(res.message ?? "");
        let label = t("FinStat: {sprava}", { sprava: m });
        if (m.startsWith("auth_") || m.startsWith("Autorizácia FinStat")) {
          label =
            t("Autorizácia FinStat API zlyhala. Skontrolujte API kľúče alebo spôsob generovania hash.");
        } else if (m === "FinStat API nie je nakonfigurované." || m === "not_configured") {
          label = t("FinStat API nie je nakonfigurované.");
        } else if (m === "network" || m.startsWith("http_") || m === "invalid_response") {
          label = t("FinStat momentálne neodpovedá.");
        }
        if (!auto) {
          setError(label);
          toast.error(label);
        }
      }
    } catch (e: any) {
      if (!auto) {
        const label = e?.message ?? t("Nepodarilo sa načítať údaje.");
        setError(label);
        toast.error(label);
      }
    } finally {
      setLoading(false);
    }
  }

  // Debounced auto-lookup when user types exactly 8 digits.
  useEffect(() => {
    if (!enabled || !autoLookup) return;
    const v = (ico ?? "").trim().replace(/\s+/g, "");
    if (!/^\d{8}$/.test(v)) return;
    if (lastAutoIcoRef.current === v) return;
    const handle = setTimeout(() => {
      lastAutoIcoRef.current = v;
      run(true);
    }, 600);
    return () => clearTimeout(handle);
  }, [ico, enabled, autoLookup]);

  const icoCisla = (ico ?? "").replace(/\s+/g, "");
  const kodKrajiny = String(krajina ?? "").trim().toUpperCase();
  /*
    Slovenské a české IČO má 6–8 číslic — len upozornenie, nič neblokuje.
    Kratšie sa ukáže až po opustení políčka (počas písania by blikalo),
    písmená alebo viac ako 8 číslic hneď.
  */
  const [opustene, setOpustene] = useState(false);
  useEffect(() => setOpustene(false), [ico]);
  const icoNaSkCz = !kodKrajiny || kodKrajiny === "SK" || kodKrajiny === "CZ";
  const podozriveIco =
    icoNaSkCz &&
    icoCisla !== "" &&
    (!/^\d*$/.test(icoCisla) || icoCisla.length > 8 || (opustene && icoCisla.length < 6));
  // Opustenie políčka IČO (je hneď pred obalom) — focusout prebuble k rodičovi.
  const obalRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const pole = obalRef.current?.parentElement;
    if (!pole) return;
    const naOdchod = (e: FocusEvent) => {
      if (e.target instanceof HTMLInputElement) setOpustene(true);
    };
    pole.addEventListener("focusout", naOdchod);
    return () => pole.removeEventListener("focusout", naOdchod);
  }, []);

  /*
    Hlášky pod tlačidlom zalomia text radšej, než by roztiahli obal: obal má
    najviac 60 % riadku, aby políčko IČO vedľa neho nikdy nezmizlo (Tony
    29. 12. 2026 — dlhá hláška „FinStat nevrátil…“ ho stlačila na pár pixelov).
    Obal sa nesmie zmenšiť (shrink-0) a text sa nesmie lámať — česky je
    „Načíst / podle IČO“ dlhšie a tlačidlo sa vedľa políčka IČO stláčalo
    do dvoch-troch riadkov. Políčko u volajúceho má min. 14 rem a celý riadok
    mriežky (Tony 30. 12. 2026); keď sa vedľa nezmestí, tlačidlo prejde pod neho.
  */
  return (
    <div ref={obalRef} className="flex max-w-[60%] shrink-0 flex-col items-start gap-1">
      <button
        type="button"
        onClick={() => run(false)}
        disabled={loading || !enabled}
        title={!enabled ? t("FinStat API nie je nakonfigurované na serveri.") : undefined}
        className={
          className ??
          "relative h-10 inline-flex shrink-0 items-center gap-2 rounded-r-md border border-input bg-secondary px-3 py-2 text-sm font-medium text-foreground hover:bg-secondary/80 focus:z-20 focus:outline-none focus:ring-2 focus:ring-ring/20 disabled:cursor-not-allowed disabled:opacity-50 transition-all"
        }
      >
        {loading ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <Download className="h-4 w-4 text-muted-foreground" />
        )}
        <span className="whitespace-nowrap text-left leading-tight">
          {loading ? t("Vyhľadávam...") : t("Načítať")}
          {!loading && (
            <span className="block whitespace-nowrap text-[10px] uppercase tracking-wider text-muted-foreground">
              {t("podľa IČO")}
            </span>
          )}
        </span>
      </button>
      {!enabled && (
        <p className="flex items-start gap-1 text-[11px] text-muted-foreground">
          <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
          {t("FinStat API nie je nakonfigurované.")}
        </p>
      )}
      {success && !error && (
        <p className="flex items-center gap-1 text-[11px] text-emerald-700 dark:text-emerald-400">
          <CheckCircle2 className="h-3 w-3 shrink-0" />
          {success}
        </p>
      )}
      {error && !success && (
        <p className="flex items-start gap-1 text-[11px] text-destructive">
          <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
          {error}
        </p>
      )}
      {nenajdene && !error && (
        <p className="flex items-start gap-1 text-[11px] text-amber-700 dark:text-amber-400">
          <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
          {t("V registri sme ho nenašli — IČO môžete aj tak uložiť.")}
        </p>
      )}
      {podozriveIco && (
        <p className="flex items-start gap-1 text-[11px] text-amber-700 dark:text-amber-400">
          <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
          {t("Skontrolujte IČO — má mať 6 až 8 číslic.")}
        </p>
      )}
      {alternativa && (
        <div className="max-w-xs rounded-md border border-amber-500/40 bg-amber-500/10 p-2 text-[11px] text-foreground">
          {t("Pod týmto IČO je aj firma v krajine {krajina}:", {
            krajina: /^(CZ|ČESK|CESK)/i.test(String(alternativa.country ?? "")) ? t("Česko") : t("Slovensko"),
          })}{" "}
          <strong>{alternativa.name}</strong>
          {alternativa.city ? ` (${alternativa.city})` : ""}.{" "}
          <button
            type="button"
            className="font-semibold text-primary underline"
            onClick={() => {
              onResult(alternativa, { auto: false });
              setAlternativa(null);
              showSuccess(t("Načítaná druhá firma s týmto IČO."));
            }}
          >
            {t("Použiť túto")}
          </button>
        </div>
      )}
      {rozdiel && (
        <div className="max-w-xs rounded-md border border-amber-500/40 bg-amber-500/10 p-2 text-[11px] text-foreground">
          <p className="font-semibold">{t("V registri je iné (vaše údaje ostali):")}</p>
          <ul className="mt-1 space-y-0.5">
            {rozdiel.polia.map((x) => (
              <li key={x.popis}>
                {t(x.popis)}: <strong>{x.register}</strong>
              </li>
            ))}
          </ul>
          <button
            type="button"
            className="mt-1 font-semibold text-primary underline"
            onClick={() => {
              onResult(rozdiel.data, { auto: false });
              setRozdiel(null);
              showSuccess(t("Údaje z registra prevzaté."));
            }}
          >
            {t("Prevziať z registra")}
          </button>
        </div>
      )}
            {missing && !error && (
        <p className="flex items-start gap-1 text-[11px] text-amber-700 dark:text-amber-400">
          <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
          {t(
            missing.dic && missing.ic_dph
              ? "FinStat nevrátil DIČ ani IČ DPH pre túto firmu."
              : missing.dic
                ? "FinStat nevrátil DIČ pre túto firmu."
                : "FinStat nevrátil IČ DPH pre túto firmu.",
          )}
        </p>
      )}
    </div>
  );
}
