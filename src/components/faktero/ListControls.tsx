import {
  AlertTriangle,
  CalendarRange,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Inbox,
  RotateCcw,
  Search,
  Trash2,
  X,
  ArrowDownUp,
} from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useZatvorNaEscape } from "@/hooks/useZatvorNaEscape";
import { useT } from "@/lib/i18n/useT";
import {
  KROK_DOKRESLENIA,
  SkokZoznamu,
  ZarazkaDokreslenia,
  type Kreslenie,
} from "@/hooks/usePostupneVsetky";
import {
  PREDVOLENA_VELKOST_STRANY,
  VELKOSTI_STRANY,
  VSETKY_NA_STRANU,
  platnaVelkostStrany,
} from "@/lib/faktero/velkosti-strany";

/**
 * Voľby počtu na stranu (15, 50, 200, Všetky). `bezVsetkych` — zoznam, ktorého
 * server vráti naraz najviac 200 riadkov (admin stránky so serverovou funkciou).
 */
function MoznostiVelkosti({ bezVsetkych }: { bezVsetkych?: boolean }) {
  const { t } = useT();
  return (
    <>
      {VELKOSTI_STRANY.filter((n) => !bezVsetkych || n !== VSETKY_NA_STRANU).map((n) => (
        <option key={n} value={n}>
          {n === VSETKY_NA_STRANU ? t("Všetky") : n}
        </option>
      ))}
    </>
  );
}

/** Pri „Všetky“ a viac ako 5 000 riadkoch — ďalšie sú na ďalšej strane. */
function UpozornenieVsetky({ pageSize, total }: { pageSize: number; total: number }) {
  const { t } = useT();
  if (pageSize !== VSETKY_NA_STRANU || total <= VSETKY_NA_STRANU) return null;
  return (
    <span className="text-xs text-muted-foreground">
      {t("Naraz sa zobrazí najviac {n} riadkov, ďalšie sú na ďalšej strane.", {
        n: VSETKY_NA_STRANU.toLocaleString("sk-SK"),
      })}
    </span>
  );
}

export function PageSizeSelect({
  value,
  onChange,
  bezVsetkych,
}: {
  value: number;
  onChange: (v: number) => void;
  bezVsetkych?: boolean;
}) {
  const { t } = useT();
  return (
    <label className="inline-flex items-center gap-2 text-xs text-muted-foreground">
      {t("Zobraziť na stranu:")}
      <select
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="rounded-md border border-input bg-background px-2 py-1 text-sm text-foreground"
      >
        <MoznostiVelkosti bezVsetkych={bezVsetkych} />
      </select>
    </label>
  );
}

export function Pagination({
  page,
  pageSize,
  total,
  onPageChange,
  zarazka = true,
  kreslenie,
}: {
  page: number;
  pageSize: number;
  total: number;
  onPageChange: (p: number) => void;
  /** Zarážka dokresľovania pri „Všetky“ — `ListPagination` ju kreslí sám nad pätičkou. */
  zarazka?: boolean;
  /** Postupné kreslenie tohto zoznamu pri „Všetky“ (`usePostupneVsetky`). */
  kreslenie?: Kreslenie;
}) {
  const { t } = useT();
  const kotva = useRef<HTMLDivElement | null>(null);
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);

  const pages: (number | "…")[] = [];
  const push = (n: number | "…") => {
    if (pages[pages.length - 1] !== n) pages.push(n);
  };
  for (let i = 1; i <= totalPages; i++) {
    if (i === 1 || i === totalPages || Math.abs(i - page) <= 1) push(i);
    else if (i < page) push("…");
    else if (i > page) {
      push("…");
      break;
    }
  }

  return (
    <div ref={kotva} className="flex flex-wrap items-center justify-between gap-3 px-3 py-2 text-sm">
      {zarazka && kreslenie && <ZarazkaDokreslenia kreslenie={kreslenie} />}
      {zarazka && pageSize === VSETKY_NA_STRANU && total > KROK_DOKRESLENIA && (
        <SkokZoznamu kotva={kotva} kreslenie={kreslenie} />
      )}
      {zarazka && <UpozornenieVsetky pageSize={pageSize} total={total} />}
      <span className="text-muted-foreground">
        {total === 0
          ? t("Žiadne výsledky")
          : t("Zobrazuje sa {from}–{to} z {total}", { from, to, total })}
      </span>
      <div className="flex flex-wrap items-center gap-1">
        <button
          type="button"
          onClick={() => onPageChange(1)}
          disabled={page <= 1}
          title={t("Prvá strana")}
          aria-label={t("Prvá strana")}
          className="inline-flex items-center rounded-md border border-border px-1.5 py-1 text-xs hover:bg-secondary disabled:opacity-40"
        >
          <ChevronsLeft className="h-3 w-3" />
        </button>
        <button
          onClick={() => onPageChange(page - 1)}
          disabled={page <= 1}
          className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-xs hover:bg-secondary disabled:opacity-40"
        >
          <ChevronLeft className="h-3 w-3" /> {t("Predošlá")}
        </button>
        {pages.map((p, i) =>
          p === "…" ? (
            <span key={`e${i}`} className="px-1 text-muted-foreground">
              …
            </span>
          ) : (
            <button
              key={p}
              onClick={() => onPageChange(p)}
              className={`min-w-7 rounded-md px-2 py-1 text-xs ${p === page ? "bg-primary text-primary-foreground" : "border border-border hover:bg-secondary"}`}
            >
              {p}
            </button>
          ),
        )}
        <button
          onClick={() => onPageChange(page + 1)}
          disabled={page >= totalPages}
          className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-xs hover:bg-secondary disabled:opacity-40"
        >
          {t("Ďalšia")} <ChevronRight className="h-3 w-3" />
        </button>
        <button
          type="button"
          onClick={() => onPageChange(totalPages)}
          disabled={page >= totalPages}
          title={t("Posledná strana")}
          aria-label={t("Posledná strana")}
          className="inline-flex items-center rounded-md border border-border px-1.5 py-1 text-xs hover:bg-secondary disabled:opacity-40"
        >
          <ChevronsRight className="h-3 w-3" />
        </button>
      </div>
    </div>
  );
}

export function ConfirmDialog({
  open,
  title,
  message,
  warning,
  confirmLabel,
  danger = true,
  onCancel,
  onConfirm,
  busy,
}: {
  open: boolean;
  title: string;
  message: string;
  warning?: string;
  /**
   * Text potvrdzovacieho tlačidla. Bez neho sa použije „Vymazať" pri
   * nebezpečnej akcii a „Potvrdiť" pri ostatných — dialóg na označenie faktúr
   * ako zaplatených mal predtým červené tlačidlo „Vymazať", takže sa zdalo,
   * že sa akcia nedá potvrdiť vôbec.
   */
  confirmLabel?: string;
  /** `false` pre akcie, ktoré nič nemažú — tlačidlo nebude červené. */
  danger?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
  busy?: boolean;
}) {
  const { t } = useT();
  // Hook musí bežať aj pri zavretom dialógu — inak by sa poradie hookov menilo.
  useZatvorNaEscape(open ? onCancel : null);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4" onClick={onCancel}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="w-full max-w-md rounded-xl border border-border bg-card p-6 max-h-[calc(100dvh-2rem)] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 className="text-lg font-semibold">{title}</h3>
        <p className="mt-2 text-sm text-muted-foreground">{message}</p>
        {warning && (
          <div className="mt-3 flex gap-2 rounded-md border border-amber-300/50 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-700/40 dark:bg-amber-950/40 dark:text-amber-200">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{warning}</span>
          </div>
        )}
        <div className="mt-5 flex justify-end gap-2">
          <button
            onClick={onCancel}
            className="rounded-md border border-border bg-card px-4 py-2 text-sm hover:bg-secondary"
          >
            {t("Zrušiť")}
          </button>
          <button
            onClick={onConfirm}
            disabled={busy}
            className={`rounded-md px-4 py-2 text-sm font-medium ${danger ? "bg-destructive text-destructive-foreground hover:opacity-90" : "bg-primary text-primary-foreground hover:opacity-90"} disabled:opacity-50`}
          >
            {busy ? "…" : (confirmLabel ?? (danger ? t("Vymazať") : t("Potvrdiť")))}
          </button>
        </div>
      </div>
    </div>
  );
}

export function BulkBar({
  count,
  showDeleted,
  onDelete,
  onRestore,
  onHardDelete,
  onClear,
  akcie,
}: {
  count: number;
  showDeleted: boolean;
  onDelete: () => void;
  onRestore: () => void;
  /** Nenávratné zmazanie z koša. Bez neho sa tlačidlo nezobrazí. */
  onHardDelete?: () => void;
  onClear: () => void;
  /**
   * Ďalšie hromadné akcie zoznamu — stoja pred mazaním, lebo mazanie má byť
   * to posledné, čoho sa ruka dotkne. Kniha jázd sem dáva prepnutie
   * služobná/súkromná.
   */
  akcie?: ReactNode;
}) {
  const { t } = useT();
  if (count === 0) return null;
  return (
    <div className="flex items-center justify-between gap-2 rounded-md border border-primary/40 bg-primary/10 px-3 py-2 text-sm">
      <span className="font-medium text-primary">{t("Vybraté: {n}", { n: count })}</span>
      <div className="flex flex-wrap gap-2">
        {!showDeleted && akcie}
        {showDeleted ? (
          <>
            <button
              onClick={onRestore}
              className="inline-flex items-center gap-1 rounded-md border border-border bg-card px-3 py-1.5 text-xs hover:bg-secondary"
            >
              <RotateCcw className="h-3.5 w-3.5" /> {t("Obnoviť")}
            </button>
            {onHardDelete && (
              <button
                onClick={onHardDelete}
                className="inline-flex items-center gap-1 rounded-md bg-destructive px-3 py-1.5 text-xs font-medium text-destructive-foreground hover:opacity-90"
              >
                <Trash2 className="h-3.5 w-3.5" /> {t("Vymazať natrvalo")}
              </button>
            )}
          </>
        ) : (
          <button
            onClick={onDelete}
            className="inline-flex items-center gap-1 rounded-md bg-destructive px-3 py-1.5 text-xs font-medium text-destructive-foreground hover:opacity-90"
          >
            <Trash2 className="h-3.5 w-3.5" /> {t("Vymazať vybraté")}
          </button>
        )}
        <button
          onClick={onClear}
          className="rounded-md border border-border bg-card px-3 py-1.5 text-xs hover:bg-secondary"
        >
          {t("Zrušiť výber")}
        </button>
      </div>
    </div>
  );
}

export function DeletedToggle({
  value,
  onChange,
  onEmptyTrash,
  trashCount,
}: {
  value: boolean;
  onChange: (v: boolean) => void;
  /** Vyprázdnenie koša. Bez neho sa tlačidlo nezobrazí. */
  onEmptyTrash?: () => void;
  trashCount?: number;
}) {
  const { t } = useT();
  return (
    <span className="inline-flex items-center gap-3">
      <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
        <input type="checkbox" checked={value} onChange={(e) => onChange(e.target.checked)} />
        {t("Zobraziť vymazané")}
      </label>
      {/*
        Trvalé mazanie bolo dovtedy len v hromadnej lište, ktorá sa objaví až po
        označení riadkov — kto nič neoznačil, možnosť vyprázdniť kôš nenašiel.
      */}
      {value && onEmptyTrash && (trashCount ?? 0) > 0 && (
        <button
          type="button"
          onClick={onEmptyTrash}
          className="inline-flex items-center gap-1 rounded-md border border-destructive/40 px-2 py-1 text-xs text-destructive hover:bg-destructive/10"
        >
          <Trash2 className="h-3.5 w-3.5" /> {t("Vyprázdniť kôš ({n})", { n: trashCount ?? 0 })}
        </button>
      )}
    </span>
  );
}

/**
 * Zapamätaný počet na stranu. Staršie voľby (10/20/100) sa premapujú na
 * najbližšiu platnú (`platnaVelkostStrany`) a hneď sa tak aj uložia.
 * `bezVsetkych` — zoznam bez voľby „Všetky“ (uložené „Všetky“ → 200).
 */
export function useStoredPageSize(
  key: string,
  fallback: number = PREDVOLENA_VELKOST_STRANY,
  bezVsetkych = false,
) {
  const [value, setValue] = useState<number>(() => {
    const vychodzie = platnaVelkostStrany(fallback);
    let n = vychodzie;
    if (typeof window !== "undefined") {
      try {
        const raw = window.localStorage.getItem(`faktero.pageSize.${key}`);
        if (raw) n = platnaVelkostStrany(raw, vychodzie);
      } catch {
        /* súkromný režim — ostane predvolená */
      }
    }
    return bezVsetkych && n === VSETKY_NA_STRANU ? 200 : n;
  });
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.setItem(`faktero.pageSize.${key}`, String(value));
    } catch {
      /* súkromný režim — voľba sa nezapamätá */
    }
  }, [key, value]);
  return [value, setValue] as const;
}

/* ------------------------------------------------------------------ */
/* Log/list toolbar — search + status/type selects + date range       */
/* ------------------------------------------------------------------ */

export type LogsToolbarSelect = {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: ReadonlyArray<{ value: string; label: string }>;
};

export function LogsToolbar({
  search,
  onSearchChange,
  searchPlaceholder,
  selects = [],
  dateFrom,
  dateTo,
  onDateFromChange,
  onDateToChange,
  onReset,
  right,
}: {
  search: string;
  onSearchChange: (v: string) => void;
  searchPlaceholder?: string;
  selects?: LogsToolbarSelect[];
  dateFrom?: string;
  dateTo?: string;
  onDateFromChange?: (v: string) => void;
  onDateToChange?: (v: string) => void;
  onReset?: () => void;
  right?: React.ReactNode;
}) {
  const { t } = useT();
  const showDates = !!(onDateFromChange || onDateToChange);
  const dirty =
    !!search ||
    !!dateFrom ||
    !!dateTo ||
    selects.some((s) => s.value && s.value !== "all" && s.value !== "");

  return (
    <div className="flex flex-wrap items-end gap-2 rounded-xl border border-border bg-card/60 p-3">
      {/* Search */}
      <label className="relative min-w-[200px] flex-1">
        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
        <input
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder={t(searchPlaceholder ?? "Hľadať…")}
          className="h-9 w-full rounded-md border border-input bg-background pl-8 pr-3 text-sm"
        />
      </label>

      {/* Selects */}
      {selects.map((s) => (
        <label
          key={s.label}
          className="flex min-w-[140px] flex-1 flex-col text-[11px] font-medium text-muted-foreground sm:flex-none"
        >
          <span className="mb-1 uppercase tracking-wider">{t(s.label)}</span>
          <select
            value={s.value}
            onChange={(e) => s.onChange(e.target.value)}
            className="h-9 w-full min-w-[140px] rounded-md border border-input bg-background px-2 text-sm text-foreground"
          >
            {s.options.map((o) => (
              <option key={o.value} value={o.value}>
                {t(o.label)}
              </option>
            ))}
          </select>
        </label>
      ))}

      {showDates && (
        <>
          <label className="flex flex-col text-[11px] font-medium text-muted-foreground">
            <span className="mb-1 inline-flex items-center gap-1 uppercase tracking-wider">
              <CalendarRange className="inline-block h-3 w-3" /> {t("Od")}
            </span>
            <input
              type="date"
              value={dateFrom ?? ""}
              onChange={(e) => onDateFromChange?.(e.target.value)}
              className="h-9 rounded-md border border-input bg-background px-2 text-sm"
            />
          </label>
          <label className="flex flex-col text-[11px] font-medium text-muted-foreground">
            <span className="mb-1 inline-flex items-center gap-1 uppercase tracking-wider">
              <CalendarRange className="inline-block h-3 w-3" /> {t("Do")}
            </span>
            <input
              type="date"
              value={dateTo ?? ""}
              onChange={(e) => onDateToChange?.(e.target.value)}
              className="h-9 rounded-md border border-input bg-background px-2 text-sm"
            />
          </label>
        </>
      )}

      {dirty && onReset && (
        <button
          onClick={onReset}
          className="inline-flex h-9 items-center gap-1 rounded-md border border-border bg-card px-2.5 text-xs text-muted-foreground hover:bg-secondary"
        >
          <X className="h-3 w-3" /> {t("Vyčistiť")}
        </button>
      )}

      {right && <div className="ml-auto flex items-center gap-2">{right}</div>}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Footer combining page size + pagination                            */
/* ------------------------------------------------------------------ */

export function ListFooter({
  page,
  pageSize,
  total,
  onPageChange,
  onPageSizeChange,
  kreslenie,
}: {
  page: number;
  pageSize: number;
  total: number;
  onPageChange: (p: number) => void;
  onPageSizeChange: (n: number) => void;
  /** Postupné kreslenie tohto zoznamu pri „Všetky“ (`usePostupneVsetky`). */
  kreslenie?: Kreslenie;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border bg-card/40 px-3 py-2">
      <PageSizeSelect value={pageSize} onChange={onPageSizeChange} />
      <Pagination
        page={page}
        pageSize={pageSize}
        total={total}
        onPageChange={onPageChange}
        kreslenie={kreslenie}
      />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Elegant empty state                                                */
/* ------------------------------------------------------------------ */

export function EmptyState({
  title,
  description,
  icon: Icon = Inbox,
  action,
}: {
  title: string;
  description?: string;
  icon?: React.ComponentType<{ className?: string }>;
  action?: React.ReactNode;
}) {
  const { t } = useT();
  return (
    <div data-w-prazdny-stav className="flex flex-col items-center justify-center px-6 py-14 text-center">
      <div className="grid h-12 w-12 place-items-center rounded-xl border border-border bg-card text-primary shadow-sm">
        <Icon className="h-5 w-5" />
      </div>
      <div className="mt-4 text-[15px] font-semibold text-foreground">{t(title)}</div>
      {description && (
        <div className="mt-1 max-w-sm text-sm text-muted-foreground">{t(description)}</div>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export type MoznostZoradenia = {
  label: string;
  column: string;
  ascending?: boolean;
};

/**
 * Výber zoradenia zoznamu. Voľba sa pamätá (`sortKey` v `usePagedList`), takže
 * si ju klient nemusí prestavovať pri každom otvorení.
 */
export function SortSelect({
  moznosti,
  hodnota,
  onChange,
  className = "",
}: {
  moznosti: MoznostZoradenia[];
  hodnota: { column: string; ascending?: boolean };
  onChange: (z: { column: string; ascending?: boolean }) => void;
  className?: string;
}) {
  const { t } = useT();
  const kluc = (m: { column: string; ascending?: boolean }) =>
    `${m.column}:${m.ascending ? "asc" : "desc"}`;
  const aktualny = kluc(hodnota);
  // Zoradenie, ktoré v ponuke nie je (napr. zapamätané zo staršej verzie),
  // by inak vyzeralo ako prvá položka a mýlilo.
  const zname = moznosti.some((m) => kluc(m) === aktualny);

  return (
    <label className={`flex items-center gap-1.5 text-sm ${className}`}>
      <ArrowDownUp className="h-4 w-4 shrink-0 text-muted-foreground" />
      <span className="sr-only">{t("Zoradenie")}</span>
      <select
        value={zname ? aktualny : ""}
        onChange={(e) => {
          const m = moznosti.find((x) => kluc(x) === e.target.value);
          if (m) onChange({ column: m.column, ascending: m.ascending });
        }}
        className="rounded-md border border-border bg-background px-2 py-1.5 text-sm"
        aria-label={t("Zoradenie")}
      >
        {!zname && <option value="">{t("Vlastné zoradenie")}</option>}
        {moznosti.map((m) => (
          <option key={kluc(m)} value={kluc(m)}>
            {t(m.label)}
          </option>
        ))}
      </select>
    </label>
  );
}

/**
 * Pätička zoznamu — „Zobraziť na stranu“ vedľa stránkovania. Rovnaká na
 * všetkých zoznamoch dokladov; počet na stranu drží `useListFilters` v adrese.
 */
export function ListPagination({
  page,
  pageSize,
  total,
  onPageChange,
  onPageSizeChange,
  bezVsetkych,
  kreslenie,
}: {
  page: number;
  pageSize: number;
  total: number;
  onPageChange: (p: number) => void;
  onPageSizeChange: (n: number) => void;
  /** Postupné kreslenie tohto zoznamu pri „Všetky“ (`usePostupneVsetky`). */
  kreslenie?: Kreslenie;
  /** Bez voľby „Všetky“ — server vráti naraz najviac 200 riadkov. */
  bezVsetkych?: boolean;
}) {
  const { t } = useT();
  const kotva = useRef<HTMLDivElement | null>(null);
  return (
    <>
      {kreslenie && <ZarazkaDokreslenia kreslenie={kreslenie} />}
      {pageSize === VSETKY_NA_STRANU && total > KROK_DOKRESLENIA && (
        <SkokZoznamu kotva={kotva} kreslenie={kreslenie} />
      )}
      <div
        ref={kotva}
        className="mt-2 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-3 py-1.5"
      >
        <label className="inline-flex items-center gap-2 text-xs text-muted-foreground">
          {t("Zobraziť na stranu:")}
          <select
            value={pageSize}
            onChange={(e) => onPageSizeChange(Number(e.target.value))}
            className="h-9 rounded-md border border-input bg-background px-2 text-sm text-foreground"
          >
            <MoznostiVelkosti bezVsetkych={bezVsetkych} />
          </select>
        </label>
        <UpozornenieVsetky pageSize={pageSize} total={total} />
        {/*
        Bez spodnej hranice šírky sa stránkovanie na telefóne natlačilo vedľa
        výberu počtu do ~130 px a tlačidlo „Ďalšia“ ostalo za okrajom obrazovky
        (html má overflow-x: clip, takže sa k nemu nedalo ani posunúť). Takto sa
        radšej zalomí na vlastný riadok.
      */}
        <div className="min-w-[16rem] flex-1">
          <Pagination
            page={page}
            pageSize={pageSize}
            total={total}
            onPageChange={onPageChange}
            zarazka={false}
          />
        </div>
      </div>
    </>
  );
}
