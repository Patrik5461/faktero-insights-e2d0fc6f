import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { useServerFn } from "@tanstack/react-start";
import { X } from "lucide-react";
import { toast } from "sonner";
import { predkontacieFn, ulozPredkontaciuFn } from "@/lib/faktero/predkontacie.functions";
import type { MoznostKodu, TypDokladuPolozky, TypPlatbyPolozky } from "@/lib/faktero/predkontacie";
import { agendaNovej, predvyplnZTextu, spojSNovymi } from "@/lib/faktero/predkontacia-rychla";
import { getActiveCompanyId } from "@/lib/faktero/active-company";
import { mozeUpravovat, vidiOblast } from "@/lib/faktero/opravnenia";
import { useClenstvoFirmy } from "@/lib/faktero/use-opravnenia";
import { zabudniKodyFirmy } from "@/hooks/useCiselnikyDokladov";
import { useT } from "@/lib/i18n/useT";
import {
  FormularKoduCiselnika,
  PRAZDNY_KOD,
  type FormularKodu,
  type ZaznamPreFormular,
} from "./uctovnictvo/FormularKoduCiselnika";

/*
  „+ Pridať predkontáciu“ priamo z výberu pri doklade — keď ju účtovníčka
  v číselníku ešte nemá. Okno má ten istý formulár ako stránka Predkontácie
  (FormularKoduCiselnika) a ukladá cez ten istý `ulozPredkontaciuFn`.

  Ponuky kódov sa vo Fakteri načítavajú pri otvorení dokladu (navrhyKodovFn
  cez useServerFn, v zoznamoch cache v useCiselnikyDokladov) — nie cez
  react-query. Nová predkontácia sa preto drží aj tu v pamäti stránky
  a každý výber predkontácie ju pridá do svojej ponuky hneď; cache zoznamov
  sa zahodí, takže ďalšie načítanie ju už má z databázy.
*/

/* ------------------------------------------------- nové v pamäti stránky */

type Nova = MoznostKodu & { firma: string };
let nove: Nova[] = [];
const odberatelia = new Set<() => void>();

function pridajNovu(m: Nova) {
  nove = [...nove.filter((x) => !(x.firma === m.firma && x.kod === m.kod)), m];
  odberatelia.forEach((f) => f());
}

function odober(f: () => void) {
  odberatelia.add(f);
  return () => {
    odberatelia.delete(f);
  };
}

const ziadne: Nova[] = [];

/** Predkontácie pridané v tejto relácii (aktívna firma) — doplnia ponuku výberu. */
export function useNovePredkontacie(): MoznostKodu[] {
  const vsetky = useSyncExternalStore(
    odober,
    () => nove,
    () => ziadne,
  );
  const firma = getActiveCompanyId();
  return firma ? vsetky.filter((x) => x.firma === firma) : ziadne;
}

/** Ponuka predkontácií doplnená o práve pridané (bez zdvojenia). */
export function useSNovymiPredkontaciami(moznosti: MoznostKodu[], zapnute = true): MoznostKodu[] {
  const n = useNovePredkontacie();
  return zapnute ? spojSNovymi(moznosti, n) : moznosti;
}

/**
 * Smie človek pridať predkontáciu do číselníka? Rovnaké právo ako na stránke
 * Predkontácie: vidí účtovníctvo a smie zapisovať doklady — číselník
 * `predkontacie` stráži v databáze `firmy_s_pravom('doklady', true)` (custom
 * rola), ostatné roly smú všetci členovia (účtovník od 2. 11. plne).
 */
export function useSmiePridatPredkontaciu(): boolean {
  const c = useClenstvoFirmy();
  return (
    c.nacitane &&
    mozeUpravovat(c.rola, c.opravnenia, "doklady") &&
    vidiOblast(c.rola, c.opravnenia, "uctovnictvo")
  );
}

/**
 * Nastavenie „Pridať predkontáciu“ pre výber: `agenda` = agenda Pohody
 * dokladu, z ktorého sa okno otvára (receivedInvoice, issuedInvoice…).
 */
export type PridatPredkontaciu = { agenda?: string | null };

/**
 * Stav okna pre jeden výber: `pridat(text)` ho otvorí (alebo `undefined`,
 * keď človek nesmie), `okno` sa vykreslí vedľa výberu. Po uložení sa nový
 * kód hneď odovzdá do `onVybrana`.
 */
export function usePridaniePredkontacie(
  nastavenie: PridatPredkontaciu | null | undefined,
  onVybrana: (kod: string) => void,
  /** Z `useSmiePridatPredkontaciu` — v zozname ho volá stránka raz, nie každý riadok. */
  smieUpravovat: boolean,
) {
  const smie = !!nastavenie && smieUpravovat;
  const [text, setText] = useState<string | null>(null);
  const pridat = useCallback((t: string) => setText(t), []);
  const okno =
    text !== null && nastavenie ? (
      <PridatPredkontaciuOkno
        text={text}
        agenda={nastavenie.agenda}
        onClose={() => setText(null)}
        onUlozene={onVybrana}
      />
    ) : null;
  return { pridat: smie ? pridat : undefined, okno };
}

/* --------------------------------------------------------------- okno */

const stop = (e: { stopPropagation: () => void }) => e.stopPropagation();

export function PridatPredkontaciuOkno({
  text,
  agenda,
  onClose,
  onUlozene,
}: {
  /** Napísaný text z hľadania — účty idú do MD/D, inak do popisu. */
  text: string;
  agenda?: string | null;
  onClose: () => void;
  onUlozene: (kod: string) => void;
}) {
  const { t } = useT();
  const companyId = getActiveCompanyId();
  const nacitaj = useServerFn(predkontacieFn);
  const uloz = useServerFn(ulozPredkontaciuFn);
  const [form, setForm] = useState<FormularKodu>(() => ({
    ...PRAZDNY_KOD,
    ...predvyplnZTextu(text),
    agenda: agendaNovej(agenda),
  }));
  const [zaznamy, setZaznamy] = useState<ZaznamPreFormular[]>([]);
  const [busy, setBusy] = useState(false);

  // Číselník firmy — ponuka predkontácií a členení pre účtovanie pomerom.
  useEffect(() => {
    if (!companyId) return;
    let zive = true;
    nacitaj({ data: { company_id: companyId } })
      .then((r) => zive && setZaznamy(r.zaznamy as ZaznamPreFormular[]))
      .catch(() => {
        /* bez ponuky pomer len nevyberie z číselníka */
      });
    return () => {
      zive = false;
    };
  }, [companyId, nacitaj]);

  async function ulozit() {
    if (!companyId || !form.kod.trim()) return;
    setBusy(true);
    try {
      await uloz({ data: { company_id: companyId, druh: "predkontacia", ...form } });
      const kod = form.kod.trim();
      const md = form.ucet_md.trim();
      const d = form.ucet_d.trim();
      pridajNovu({
        firma: companyId,
        kod,
        popis: form.popis.trim() || null,
        agenda: form.agenda,
        ucty: md || d ? `${md || "—"}/${d || "—"}` : null,
        ...(form.typ_dokladu === "faktura" || form.typ_dokladu === "blocek"
          ? { typDokladu: form.typ_dokladu as TypDokladuPolozky }
          : {}),
        ...(form.typ_platby ? { typPlatby: form.typ_platby as TypPlatbyPolozky } : {}),
      });
      zabudniKodyFirmy(companyId);
      toast.success(t("Predkontácia {kod} je v číselníku", { kod }));
      onClose();
      onUlozene(kod);
    } catch (e: any) {
      toast.error(e?.message ?? t("Nepodarilo sa uložiť"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <DialogPrimitive.Root open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogPrimitive.Portal>
        {/* z-[85]: nad ručne kreslenými oknami (z-50 až z-80), pod zoznamom výberu (z-[90]). */}
        <DialogPrimitive.Overlay
          className="fixed inset-0 z-[85] bg-black/50 dk-prekrytie"
          onClick={stop}
          onMouseDown={stop}
        />
        <DialogPrimitive.Content
          // aria-modal: ručne kreslené okno pod týmto (useZatvorNaEscape) tak vie, že nie je navrchu, a nechá Tab tomuto.
          aria-modal="true"
          data-pridat-predkontaciu=""
          onEscapeKeyDown={(e) => {
            // Escape zavrie len toto okno — nie okno, z ktorého sa otvorilo (počúva na window).
            e.stopPropagation();
          }}
          // Okno je v portáli, ale udalosti Reactu bublajú k rodičom — klik ani Enter
          // nesmie otvoriť detail riadku zoznamu (KlikatelnyRiadok), z ktorého sa okno otvorilo.
          onClick={stop}
          onMouseDown={stop}
          onAuxClick={stop}
          onKeyDown={stop}
          className="fixed left-1/2 top-1/2 z-[85] flex max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] max-w-3xl -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-xl border border-border bg-card shadow-xl"
        >
          <div className="flex items-start justify-between gap-3 border-b border-border px-4 py-3">
            <div className="min-w-0">
              <DialogPrimitive.Title className="text-base font-semibold">
                {t("Nová predkontácia")}
              </DialogPrimitive.Title>
              <DialogPrimitive.Description className="mt-0.5 text-xs text-muted-foreground">
                {t(
                  "Uloží sa do číselníka firmy (Predkontácie a členenie DPH/KV) a hneď sa vyberie pri tomto doklade.",
                )}
              </DialogPrimitive.Description>
            </div>
            <DialogPrimitive.Close
              className="rounded-md p-1 text-muted-foreground hover:bg-secondary hover:text-foreground"
              aria-label={t("Zavrieť")}
            >
              <X className="h-4 w-4" />
            </DialogPrimitive.Close>
          </div>
          <div className="min-h-0 overflow-y-auto p-4">
            <FormularKoduCiselnika
              druh="predkontacia"
              form={form}
              setForm={setForm}
              zaznamy={zaznamy}
              busy={busy}
              onZrus={onClose}
              onUloz={() => void ulozit()}
              className="grid gap-3 sm:grid-cols-6"
            />
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
