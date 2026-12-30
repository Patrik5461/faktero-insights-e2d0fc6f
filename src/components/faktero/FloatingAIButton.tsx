"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useZatvorNaEscape } from "@/hooks/useZatvorNaEscape";
import type { MouseEvent as ReactMouseEvent, RefObject } from "react";
import { useRouterState } from "@tanstack/react-router";
import { useOtvoreneOkno } from "@/hooks/useOtvoreneOkno";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { MarkdownAi } from "@/components/faktero/MarkdownAi";
import { Sparkles, X, Minus, Send, Loader2, Plus, RotateCcw, ImagePlus } from "lucide-react";
import { getActiveCompanyId } from "@/lib/faktero/active-company";
import {
  listConversationsFn,
  createConversationFn,
  getMessagesFn,
  sendChatFn,
} from "@/lib/faktero/ai-assistant.functions";
import { getAiAvailabilityFn } from "@/lib/faktero/ai-availability.functions";
import { useT } from "@/lib/i18n/useT";
import { usePresuvanie } from "@/hooks/usePresuvanie";
import { useMiestoAiTlacidla } from "@/hooks/useMiestoAiTlacidla";
import {
  KLUC_OKNO,
  KLUC_TLACIDLO,
  SIROKA_OBRAZOVKA,
  polohaOknaPriTlacidle,
  type Poloha,
} from "@/lib/faktero/ai-okno-poloha";
import {
  MAX_OBRAZKOV,
  chybaSuboru,
  nahladyZMetadat,
  type ObrazokPreAi,
} from "@/lib/faktero/ai-obrazky";
import { obrazkyZPrenosu, pripravObrazok, schrankaMaText } from "@/lib/faktero/ai-obrazky-klient";
import { AiObrazkySpravy, AiPrilozeneObrazky } from "@/components/faktero/AiPrilozeneObrazky";

const SUGGESTED = [
  "Ktoré faktúry sú po splatnosti?",
  "Kto mi dlží najviac?",
  "Navrhni opakované faktúry",
  "Skontroluj eFaktúru pripravenosť",
  "Vysvetli chyby API/webhookov",
  "Čo mám poslať účtovníčke?",
];

/**
 * Vrstva plávajúceho asistenta: nad lepiacou hlavičkou stránky (z-40), ale pod
 * všetkým, čo Radix kreslí do portálu — ponuky (DropdownMenu, Popover, Select),
 * tooltipy aj dialógy majú z-50. Predtým bolo tlačidlo na z-[60] a prekrývalo
 * napríklad rozbalenú ponuku účtu pod avatarom vpravo hore.
 */
const VRSTVA_AI = "z-[45]";

function useSirokaObrazovka(): boolean {
  const [siroka, setSiroka] = useState(false);
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mql = window.matchMedia(`(min-width: ${SIROKA_OBRAZOVKA}px)`);
    const zmena = () => setSiroka(mql.matches);
    zmena();
    mql.addEventListener("change", zmena);
    return () => mql.removeEventListener("change", zmena);
  }, []);
  return siroka;
}

export function FloatingAIButton() {
  const { t } = useT();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const oknoOtvorene = useOtvoreneOkno();
  const [open, setOpen] = useState(false);
  const [companyId, setCompanyId] = useState<string | null>(null);
  const siroka = useSirokaObrazovka();
  // Tlačidlo sa dá odtiahnuť z cesty (len na širokej obrazovke).
  const tlacidlo = usePresuvanie({ kluc: KLUC_TLACIDLO, povolene: siroka });
  const availabilityFn = useServerFn(getAiAvailabilityFn);
  const availability = useQuery({
    queryKey: ["ai-availability"],
    queryFn: () => availabilityFn(),
    staleTime: 5 * 60 * 1000,
  });

  useEffect(() => {
    setCompanyId(getActiveCompanyId());
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const pt = tlacidlo.poloha;
  const zobrazene =
    !(oknoOtvorene && !open) &&
    !pathname.startsWith("/ai-asistent") &&
    !(availability.data && !availability.data.available);
  // Na telefóne: úzka záložka pri pravom okraji (nekryje sumy v kartách), rezerva na
  // spodku stránky, zdvih nad pevné lišty, skrytie pri písaní.
  const miesto = useMiestoAiTlacidla(zobrazene && !siroka && !pt);

  // Na menšej obrazovke sedí tlačidlo presne na tlačidlách v päte okna a klik
  // chytá ono. Kým je okno otvorené, uhne.
  if (!zobrazene) return null;
  if (miesto.skryte && !open) return null;

  return (
    <>
      {open && (
        <CompactChat
          companyId={companyId}
          onClose={() => setOpen(false)}
          presuvatelne={siroka}
          tlacidloPoloha={pt}
          tlacidloPrvok={tlacidlo.prvok}
          vratitTlacidlo={tlacidlo.vratit}
          zdvih={miesto.zdvih}
        />
      )}
      <div
        ref={tlacidlo.nastavPrvok}
        data-plavajuce=""
        className={`fixed ${VRSTVA_AI} ${pt ? "" : "bottom-4 right-0 sm:bottom-6 sm:right-6"}`}
        style={
          pt
            ? { left: pt.x, top: pt.y }
            : miesto.zdvih
              ? { transform: `translateY(-${miesto.zdvih}px)` }
              : undefined
        }
      >
        <button
          type="button"
          onClick={() => {
            // Pustenie po ťahaní nie je klik.
            if (tlacidlo.boloTahanie()) return;
            setOpen((v) => !v);
          }}
          {...tlacidlo.uchyt}
          data-ai-prepinac=""
          aria-label={t("Faktero AI asistent")}
          title={
            siroka ? t("Faktero AI asistent — potiahnutím ho presuniete") : t("Faktero AI asistent")
          }
          className="inline-flex h-11 w-8 items-center justify-center gap-2 rounded-l-xl bg-primary text-sm font-semibold text-primary-foreground shadow-lg ring-1 ring-primary-hover/40 transition-colors hover:bg-primary-hover sm:h-auto sm:w-auto sm:touch-none sm:rounded-full sm:p-3 sm:px-4"
        >
          {open ? <X className="h-4 w-4" /> : <Sparkles className="h-4 w-4" />}
          <span className="sr-only sm:not-sr-only">{open ? t("Zavrieť") : "AI"}</span>
        </button>
      </div>
    </>
  );
}

function CompactChat({
  companyId,
  onClose,
  presuvatelne,
  tlacidloPoloha,
  tlacidloPrvok,
  vratitTlacidlo,
  zdvih,
}: {
  companyId: string | null;
  onClose: () => void;
  presuvatelne: boolean;
  tlacidloPoloha: Poloha | null;
  tlacidloPrvok: RefObject<HTMLElement | null>;
  vratitTlacidlo: () => void;
  /** Zdvih tlačidla nad spodnú lištu (telefón) — okno ide s ním. */
  zdvih: number;
}) {
  const { t } = useT();
  const okno = usePresuvanie({ kluc: KLUC_OKNO, povolene: presuvatelne, ignorujTlacidla: true });
  // Ručne kreslené okno — Esc ho zatvára ako ostatné okná (Radix to robí sám, toto nie je Radix).
  useZatvorNaEscape(onClose);
  // Odkaz z odpovede otvorí stránku pod oknom — na telefóne okno zakrýva celú obrazovku, tak sa zavrie.
  const zavrietNaTelefone = () => {
    if (typeof window !== "undefined" && window.matchMedia("(max-width: 767px)").matches) onClose();
  };
  // Pôvodné miesto okna, keď je tlačidlo odtiahnuté inam: pri tlačidle, nie vpravo dole.
  const [priTlacidle, setPriTlacidle] = useState<Poloha | null>(null);

  useLayoutEffect(() => {
    if (okno.poloha || !tlacidloPoloha) {
      setPriTlacidle(null);
      return;
    }
    const o = okno.prvok.current?.getBoundingClientRect();
    const b = tlacidloPrvok.current?.getBoundingClientRect();
    if (!o || !b) return;
    setPriTlacidle(
      polohaOknaPriTlacidle(
        { x: b.left, y: b.top, sirka: b.width, vyska: b.height },
        { sirka: o.width, vyska: o.height },
        { sirka: window.innerWidth, vyska: window.innerHeight },
      ),
    );
  }, [okno.poloha, okno.prvok, tlacidloPoloha, tlacidloPrvok]);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const el = okno.prvok.current;
      if (!el) return;
      const target = e.target as Node;
      if (!el.contains(target)) {
        // Don't close when clicking the toggle button itself (parent handles toggle)
        const btn = (target as HTMLElement).closest?.("[data-ai-prepinac]");
        if (!btn) onClose();
      }
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, [onClose, okno.prvok]);

  const p = okno.poloha ?? priTlacidle;
  const presunute = presuvatelne && (okno.poloha !== null || tlacidloPoloha !== null);

  return (
    <div
      ref={okno.nastavPrvok}
      data-plavajuce=""
      role="dialog"
      aria-label={t("Faktero AI asistent")}
      className={`fixed ${VRSTVA_AI} flex w-[calc(100vw-1.5rem)] max-w-[380px] flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-2xl ${
        p ? "" : "bottom-[4.25rem] right-4 sm:bottom-[4.75rem] sm:right-6"
      }`}
      style={{
        maxHeight: "min(560px, 70vh)",
        ...(p ? { left: p.x, top: p.y } : zdvih ? { transform: `translateY(-${zdvih}px)` } : {}),
      }}
    >
      <Header
        onClose={onClose}
        presuvatelne={presuvatelne}
        uchyt={okno.uchyt}
        onDoubleClick={(e) => {
          if ((e.target as HTMLElement).closest("button")) return;
          okno.vratit();
        }}
        onVratit={
          presunute
            ? () => {
                okno.vratit();
                vratitTlacidlo();
              }
            : undefined
        }
      />
      {companyId ? (
        <ChatBody companyId={companyId} onNavigate={zavrietNaTelefone} />
      ) : (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center text-sm text-muted-foreground">
          <Sparkles className="h-8 w-8 text-muted-foreground" />
          <p>{t("Vyberte aktívnu firmu, aby ste mohli používať Faktero AI.")}</p>
        </div>
      )}
    </div>
  );
}

function Header({
  onClose,
  presuvatelne,
  uchyt,
  onDoubleClick,
  onVratit,
}: {
  onClose: () => void;
  presuvatelne: boolean;
  uchyt: ReturnType<typeof usePresuvanie>["uchyt"];
  onDoubleClick: (e: ReactMouseEvent<HTMLDivElement>) => void;
  onVratit?: () => void;
}) {
  const { t } = useT();
  return (
    <div
      {...(presuvatelne
        ? {
            ...uchyt,
            onDoubleClick,
            role: "group",
            "aria-label": t("Presunúť okno"),
            title: t("Presunúť okno — dvojklikom ho vrátite na pôvodné miesto"),
          }
        : {})}
      className={`flex items-center justify-between gap-2 border-b border-border bg-muted/50 px-4 py-3 ${
        presuvatelne ? "cursor-move touch-none select-none" : ""
      }`}
    >
      <div className="flex min-w-0 items-center gap-2">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
          <Sparkles className="h-4 w-4" />
        </div>
        <div className="min-w-0 leading-tight">
          <div className="text-sm font-semibold">{t("Faktero AI asistent")}</div>
          <div className="text-xs text-muted-foreground">{t("Pomocník pre vašu firmu")}</div>
        </div>
      </div>
      <div className="flex items-center gap-1">
        {onVratit && (
          <button
            type="button"
            aria-label={t("Vrátiť na pôvodné miesto")}
            title={t("Vrátiť na pôvodné miesto")}
            onClick={onVratit}
            className="grid h-7 w-7 cursor-pointer place-items-center rounded-md text-muted-foreground hover:bg-card hover:text-foreground"
          >
            <RotateCcw className="h-4 w-4" />
          </button>
        )}
        <button
          type="button"
          aria-label={t("Minimalizovať")}
          onClick={onClose}
          className="grid h-7 w-7 cursor-pointer place-items-center rounded-md text-muted-foreground hover:bg-card hover:text-foreground"
        >
          <Minus className="h-4 w-4" />
        </button>
        <button
          type="button"
          aria-label={t("Zatvoriť")}
          onClick={onClose}
          className="grid h-7 w-7 cursor-pointer place-items-center rounded-md text-muted-foreground hover:bg-card hover:text-foreground"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}

function ChatBody({
  companyId,
  onNavigate,
}: {
  companyId: string;
  /** Klik na odkaz aplikácie v odpovedi. */
  onNavigate?: () => void;
}) {
  const { t, jazyk } = useT();
  const qc = useQueryClient();
  const listFn = useServerFn(listConversationsFn);
  const createFn = useServerFn(createConversationFn);
  const messagesFn = useServerFn(getMessagesFn);
  const sendFn = useServerFn(sendChatFn);

  const [activeId, setActiveId] = useState<string | null>(null);
  const [input, setInput] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);
  // Obrázky vložené cez Ctrl+V, pretiahnutím alebo výberom súboru — čakajú nad poľom.
  const [obrazky, setObrazky] = useState<ObrazokPreAi[]>([]);
  const [spracuvam, setSpracuvam] = useState(0);
  const [chybaObrazka, setChybaObrazka] = useState<string | null>(null);
  const [tahanie, setTahanie] = useState(false);
  // dragenter/dragleave chodia aj z vnorených prvkov — počítadlo, aby rámček neblikal (Safari).
  const tahanieRef = useRef(0);
  const vyberRef = useRef<HTMLInputElement>(null);
  const pocetRef = useRef(0);
  pocetRef.current = obrazky.length + spracuvam;

  async function pridajObrazky(subory: File[]) {
    setChybaObrazka(null);
    for (const subor of subory) {
      const chyba = chybaSuboru(subor, pocetRef.current);
      if (chyba) {
        setChybaObrazka(chyba);
        if (pocetRef.current >= MAX_OBRAZKOV) break;
        continue;
      }
      pocetRef.current += 1;
      setSpracuvam((n) => n + 1);
      try {
        const o = await pripravObrazok(subor);
        setObrazky((z) => [...z, o].slice(0, MAX_OBRAZKOV));
      } catch (e) {
        setChybaObrazka((e as Error).message);
      } finally {
        setSpracuvam((n) => n - 1);
      }
    }
  }

  const conversations = useQuery({
    queryKey: ["ai-conv", companyId],
    queryFn: () => listFn({ data: { companyId } }),
  });

  useEffect(() => {
    if (!activeId && conversations.data && conversations.data.length > 0) {
      setActiveId(conversations.data[0].id);
    }
  }, [conversations.data, activeId]);

  const messages = useQuery({
    queryKey: ["ai-msgs", activeId],
    queryFn: () =>
      activeId ? messagesFn({ data: { conversationId: activeId } }) : Promise.resolve([]),
    enabled: !!activeId,
  });

  const sendMut = useMutation({
    mutationFn: async ({ content, prilozene }: { content: string; prilozene: ObrazokPreAi[] }) => {
      let convId = activeId;
      if (!convId) {
        const conv = await createFn({
          data: { companyId, title: (content || t("Obrázok")).slice(0, 60) },
        });
        convId = conv.id;
        setActiveId(convId);
      }
      return sendFn({
        data: {
          conversationId: convId!,
          companyId,
          content,
          // Jazyk ide len s obrázkami (predvolená otázka pri obrázku bez textu).
          ...(prilozene.length > 0 ? { obrazky: prilozene, jazyk } : {}),
        },
      });
    },
    onMutate: () => {
      setInput("");
      setObrazky([]);
      setChybaObrazka(null);
    },
    // Pri chybe sa obrázky vrátia nad pole, aby sa nemuseli vkladať znova.
    onError: (_e, { prilozene }) => setObrazky((z) => (z.length === 0 ? prilozene : z)),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["ai-msgs", activeId] });
      qc.invalidateQueries({ queryKey: ["ai-conv", companyId] });
    },
  });

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages.data, sendMut.isPending]);

  function send(text: string, prilozene: ObrazokPreAi[] = []) {
    const v = text.trim();
    if ((!v && prilozene.length === 0) || sendMut.isPending || spracuvam > 0) return;
    sendMut.mutate({ content: v, prilozene });
  }

  function newChat() {
    setActiveId(null);
    setObrazky([]);
    setChybaObrazka(null);
  }

  const msgs = (messages.data ?? []) as Array<{
    id: string;
    role: string;
    content: string;
    metadata?: unknown;
  }>;

  return (
    <div
      className="relative flex min-h-0 flex-1 flex-col"
      onDragEnter={(e) => {
        if (!Array.from(e.dataTransfer.types).includes("Files")) return;
        tahanieRef.current += 1;
        if (!tahanie) setTahanie(true);
      }}
      onDragOver={(e) => {
        if (!Array.from(e.dataTransfer.types).includes("Files")) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "copy";
      }}
      onDragLeave={(e) => {
        if (!Array.from(e.dataTransfer.types).includes("Files")) return;
        tahanieRef.current = Math.max(0, tahanieRef.current - 1);
        if (tahanieRef.current === 0 && tahanie) setTahanie(false);
      }}
      onDrop={(e) => {
        const subory = obrazkyZPrenosu(e.dataTransfer);
        tahanieRef.current = 0;
        if (tahanie) setTahanie(false);
        if (subory.length === 0) return;
        e.preventDefault();
        void pridajObrazky(subory);
      }}
    >
      {tahanie && (
        <div className="pointer-events-none absolute inset-2 z-10 grid place-items-center rounded-xl border-2 border-dashed border-primary bg-card/90 text-sm font-medium text-primary">
          {t("Pustite obrázok sem")}
        </div>
      )}
      <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto px-3 py-3">
        {msgs.length === 0 && !sendMut.isPending && (
          <div className="space-y-2">
            <div className="rounded-2xl rounded-tl-md border border-border bg-muted/60 px-3 py-2 text-sm leading-relaxed text-foreground">
              {t("Ahoj! 👋 Som")} <strong>{t("Faktero AI asistent")}</strong>
              {t(". Pomôžem vám s faktúrami, odberateľmi, eFaktúrou a vašou administratívou.")}
            </div>
            <div className="px-1 pt-1 text-xs font-semibold text-muted-foreground">
              {t("Časté otázky")}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {SUGGESTED.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => send(t(q))}
                  className="rounded-full border border-input bg-card px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:border-primary/50 hover:bg-accent"
                >
                  {t(q)}
                </button>
              ))}
            </div>
          </div>
        )}

        {msgs.map((m) => (
          <div key={m.id} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
            <div
              className={`max-w-[85%] rounded-2xl px-3 py-2 text-sm leading-relaxed ${
                m.role === "user"
                  ? "bg-primary text-primary-foreground"
                  : "border border-border bg-muted/60 text-foreground"
              }`}
            >
              {m.role === "assistant" ? (
                <div className="prose prose-sm max-w-none dark:prose-invert [&_p]:my-1 [&_ul]:my-1 [&_a]:text-primary">
                  <MarkdownAi onNavigate={onNavigate}>{m.content}</MarkdownAi>
                </div>
              ) : (
                <>
                  <AiObrazkySpravy nahlady={nahladyZMetadat(m.metadata)} />
                  <p className="whitespace-pre-wrap">{m.content}</p>
                </>
              )}
            </div>
          </div>
        ))}

        {sendMut.isPending && (
          <div className="flex justify-start">
            <div className="rounded-2xl bg-muted px-3 py-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
            </div>
          </div>
        )}

        {sendMut.isError && (
          <div className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive">
            {(sendMut.error as Error)?.message ?? t("Chyba pri odosielaní")}
          </div>
        )}
      </div>

      <div className="border-t border-border bg-muted/40">
        <AiPrilozeneObrazky
          nahlady={obrazky.map((o) => o.nahlad)}
          spracuvam={spracuvam > 0}
          onOdober={(i) => setObrazky((z) => z.filter((_, j) => j !== i))}
        />
        {chybaObrazka && (
          <div role="alert" className="px-3 pt-1.5 text-xs text-destructive">
            {t(chybaObrazka)}
          </div>
        )}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            send(input, obrazky);
          }}
          className="flex items-end gap-2 p-2"
        >
          <button
            type="button"
            onClick={newChat}
            title={t("Nová konverzácia")}
            aria-label={t("Nová konverzácia")}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-input bg-card text-muted-foreground hover:bg-accent hover:text-foreground"
          >
            <Plus className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => vyberRef.current?.click()}
            disabled={obrazky.length + spracuvam >= MAX_OBRAZKOV}
            title={t("Vložiť obrázok (aj Ctrl+V alebo pretiahnutím)")}
            aria-label={t("Vložiť obrázok")}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-input bg-card text-muted-foreground hover:bg-accent hover:text-foreground disabled:opacity-50"
          >
            <ImagePlus className="h-4 w-4" />
          </button>
          <input
            ref={vyberRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/heic,image/heif,.heic,.heif"
            multiple
            hidden
            onChange={(e) => {
              const subory = Array.from(e.target.files ?? []);
              e.target.value = "";
              if (subory.length > 0) void pridajObrazky(subory);
            }}
          />
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onPaste={(e) => {
              // Excel a Word dávajú do schránky k textu aj bitmapu — vtedy sa vloží len text.
              if (schrankaMaText(e.clipboardData)) return;
              const subory = obrazkyZPrenosu(e.clipboardData);
              if (subory.length === 0) return;
              e.preventDefault();
              void pridajObrazky(subory);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                send(input, obrazky);
              }
            }}
            placeholder={t("Napíšte správu pre Faktero AI…")}
            rows={1}
            className="max-h-24 min-w-0 flex-1 resize-none rounded-lg border border-input bg-background px-3 py-2 text-sm outline-none focus:border-primary focus:ring-[3px] focus:ring-primary/20"
          />
          <button
            type="submit"
            disabled={sendMut.isPending || spracuvam > 0 || (!input.trim() && obrazky.length === 0)}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground transition-colors hover:bg-primary-hover disabled:opacity-50"
            aria-label={t("Odoslať")}
          >
            <Send className="h-4 w-4" />
          </button>
        </form>
      </div>
      <div className="border-t border-border bg-muted/40 px-3 py-1.5 text-center text-[11px] text-muted-foreground">
        {t("Faktero AI · firemné dáta · neposkytuje právne ani daňové poradenstvo")}
      </div>
    </div>
  );
}
