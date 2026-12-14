import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { FileUp, Loader2 } from "lucide-react";
import { citajZmluvuZDokladuFn, spustiCitanieZmluvyFn, stavCitaniaZmluvyFn } from "@/lib/faktero/financovanie.functions";
import { spojPrecitane, type PrecitanaZmluva } from "@/lib/faktero/financovanie-citanie";
import type { SplatkaZoZmluvy, ZmluvaNaUpravu } from "./FormularZmluvy";
import { useT } from "@/lib/i18n/useT";
import { Button } from "@/components/ui/button";

/**
 * Nahratie zmluvy alebo splátkového kalendára a jeho vyčítanie.
 *
 * Cieľom nie je ušetriť pár klikov — je to jediný spôsob, ako dostať do
 * Faktera **presné** riadky kalendára. Dopočítaný kalendár sa od predpisu
 * banky vždy o pár centov líši a v účtovníctve ten rozdiel visí navždy.
 *
 * Nahrať sa dá viac súborov naraz: zmluva a splátkový kalendár chodia od banky
 * ako dve samostatné PDF a ani jedno z nich nemá všetko. Prečítané sa spoja.
 *
 * Čítanie beží na serveri a stránka sa naň pýta, kým nie je hotové. Držať
 * otvorenú požiadavku sa nedá — dlhý kalendár číta model aj 40 sekúnd a taká
 * požiadavka sa po ceste zavrie.
 *
 * Prečítané údaje sa nikam neukladajú samy: naplnia formulár a človek ich
 * potvrdí. Model sa mýli a zmluva je záväzný dokument.
 */
export type PrecitanyDokument = {
  document_path: string | null;
  predvyplnene: Partial<ZmluvaNaUpravu>;
  splatky: SplatkaZoZmluvy[];
  vyhrady: string[];
};

/** Ako dlho sa oplatí čakať, kým to vzdáme. */
const STROP_MS = 240_000;
const KROK_MS = 2000;

async function naDataUrl(f: File): Promise<string> {
  return await new Promise((hotovo, chyba) => {
    const r = new FileReader();
    r.onload = () => hotovo(String(r.result));
    r.onerror = () => chyba(new Error("Súbor sa nepodarilo načítať."));
    r.readAsDataURL(f);
  });
}

export function NahratieZmluvy({
  companyId,
  onPrecitane,
  zDokladu,
}: {
  companyId: string;
  onPrecitane: (d: PrecitanyDokument) => void;
  /** Id dokladu z Ostatných dokladov — zmluva sa prečíta z jeho súboru hneď po otvorení. */
  zDokladu?: string;
}) {
  const { t } = useT();
  const spusti = useServerFn(spustiCitanieZmluvyFn);
  const zDokladuFn = useServerFn(citajZmluvuZDokladuFn);
  const stav = useServerFn(stavCitaniaZmluvyFn);
  const vstup = useRef<HTMLInputElement>(null);
  const [pracujem, setPracujem] = useState(false);
  const [sekundy, setSekundy] = useState(0);
  const [kolko, setKolko] = useState({ hotovych: 0, spolu: 0 });

  useEffect(() => {
    if (!pracujem) return;
    const casovac = setInterval(() => setSekundy((s) => s + 1), 1000);
    return () => clearInterval(casovac);
  }, [pracujem]);

  /** Pýta sa servera, kým výsledok nie je na svete. */
  async function pockajNaVysledok(cesta: string): Promise<PrecitanaZmluva> {
    const koniec = Date.now() + STROP_MS;
    while (Date.now() < koniec) {
      await new Promise((r) => setTimeout(r, KROK_MS));
      const s: any = await stav({ data: { company_id: companyId, document_path: cesta } });
      if (!s?.hotovo) continue;
      if (!s.ok) throw new Error(s.chyba ? t(s.chyba) : t("Dokument sa nepodarilo prečítať."));
      return s.zmluva as PrecitanaZmluva;
    }
    throw new Error(t("Čítanie trvá príliš dlho. Súbor je uložený, údaje vyplňte ručne."));
  }

  async function spracuj(subory: File[]) {
    return spracujZdroje(
      subory.map((f) => ({
        nazov: f.name,
        spusti: async () =>
          (await spusti({ data: { company_id: companyId, subor: await naDataUrl(f), nazov: f.name } })) as any,
      })),
    );
  }

  /* Doklad z Ostatných dokladov: prečíta sa raz, hneď po otvorení stránky. */
  const spustenyDoklad = useRef<string | null>(null);
  useEffect(() => {
    if (!zDokladu || spustenyDoklad.current === zDokladu) return;
    spustenyDoklad.current = zDokladu;
    void spracujZdroje([
      {
        nazov: t("doklad z Ostatných dokladov"),
        spusti: async () => (await zDokladuFn({ data: { company_id: companyId, document_id: zDokladu } })) as any,
      },
    ]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zDokladu, companyId]);

  async function spracujZdroje(subory: { nazov: string; spusti: () => Promise<{ document_path: string }> }[]) {
    if (!subory.length) return;
    setPracujem(true);
    setSekundy(0);
    setKolko({ hotovych: 0, spolu: subory.length });
    try {
      const precitane: { zmluva: PrecitanaZmluva; cesta: string | null }[] = [];
      const zlyhane: string[] = [];
      for (const f of subory) {
        try {
          const zaciatok = await f.spusti();
          const zmluva = await pockajNaVysledok(zaciatok.document_path);
          precitane.push({ zmluva, cesta: zaciatok.document_path });
        } catch (e: unknown) {
          // Jeden nečitateľný dokument nesmie zahodiť aj ten, ktorý sa
          // prečítal — kalendár býva ten druhý a je z nich cennejší.
          zlyhane.push(
            `${f.nazov}: ${e instanceof Error ? t(e.message) : t("nepodarilo sa prečítať")}`,
          );
        }
        setKolko((k) => ({ ...k, hotovych: k.hotovych + 1 }));
      }
      if (precitane.length === 0) {
        throw new Error(zlyhane[0] ?? t("Dokument sa nepodarilo prečítať."));
      }

      const r = spojPrecitane(precitane.map((p) => p.zmluva));
      if (zlyhane.length) r.vyhrady = [...r.vyhrady, ...zlyhane];
      // Do zmluvy sa ukladá jeden dokument — nech je to ten s kalendárom.
      const sKalendarom = precitane.reduce((a, b) =>
        b.zmluva.splatky.length > a.zmluva.splatky.length ? b : a,
      );

      onPrecitane({
        document_path: sKalendarom.cesta,
        splatky: r.splatky,
        vyhrady: r.vyhrady,
        predvyplnene: {
          kind: r.kind ?? "leasing",
          // Názov v zmluve nebýva — nech je aspoň podľa čoho ju v zozname spoznať.
          name:
            [r.provider_name, r.contract_number].filter(Boolean).join(" ") || subory[0]?.nazov || "",
          provider_name: r.provider_name,
          // Veriteľ (leasingovka/banka) — server ho už doplnil z registra podľa IČO.
          provider_ico: r.provider_ico,
          provider_dic: r.provider_dic,
          provider_ic_dph: r.provider_ic_dph,
          provider_street: r.provider_street,
          provider_city: r.provider_city,
          provider_zip: r.provider_zip,
          provider_country: r.provider_country,
          contract_number: r.contract_number,
          variable_symbol: r.variable_symbol,
          principal: r.principal ?? "",
          interest_rate: r.interest_rate ?? "",
          term_months: r.term_months ?? r.splatky.length,
          /*
           * Žiadny dnešok. Keď sa splatnosť v dokumente nenájde, pole ostane
           * prázdne a človek ho doplní — dosadený dnešok vyzeral ako údaj zo
           * zmluvy a pri spätne zapísanej zmluve posunul celý kalendár.
           */
          first_due_date: r.first_due_date ?? "",
          payment_amount: r.payment_amount,
          vat_rate: r.vat_rate ?? 0,
          down_payment: r.down_payment ?? 0,
          residual_value: r.residual_value ?? 0,
          interest_from: r.interest_from,
          // Kontokorent — rámec na účte; účet sa vo formulári priradí podľa IBAN.
          credit_limit: r.credit_limit ?? "",
          account_iban: r.account_iban,
          limit_fee_yearly: r.limit_fee_yearly ?? "",
          valid_until: r.valid_until,
          interest_period: r.interest_period,
          note: r.note,
          // Pohyblivá sadzba — index + marža; výslednú dopočíta Faktero z ECB/ČNB.
          rate_type: r.rate_type,
          reference_index: r.reference_index,
          rate_margin: r.rate_margin,
          index_floor: r.index_floor,
          fixing_rule: r.fixing_rule,
          fixing_offset_days: r.fixing_offset_days,
          rate_reset: r.rate_reset,
          ...(r.day_count ? { day_count: r.day_count } : {}),
        },
      });
      toast.success(
        r.kind === "kontokorent"
          ? t(
              "Prečítané — je to kontokorentný úver (rámec na účte, bez splátkového kalendára). Skontrolujte údaje a uložte.",
            )
          : r.splatky.length
            ? t("Prečítané, kalendár má {n} splátok. Skontrolujte údaje a uložte.", {
                n: r.splatky.length,
              })
            : t("Údaje sú prečítané. Kalendár v dokumente nebol — Faktero ho dopočíta."),
      );
    } catch (e: unknown) {
      toast.error(e instanceof Error ? t(e.message) : t("Dokument sa nepodarilo prečítať."));
    } finally {
      setPracujem(false);
      if (vstup.current) vstup.current.value = "";
    }
  }

  return (
    <div className="mb-6 max-w-6xl rounded-xl border border-dashed border-input bg-card p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0 flex-1 basis-80">
          <h2 className="text-base font-semibold">{t("Máte zmluvu v PDF?")}</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {t(
              "Nahrajte zmluvu aj splátkový kalendár — pokojne naraz, aj keď sú to dva súbory. Faktero z nich vyčíta údaje a kalendár prevezme riadok po riadku, presne tak, ako ho predpísala banka. Zmluvu o kontokorente spozná samo — tá kalendár nemá.",
            )}
          </p>
        </div>
        <Button
          type="button"
          onClick={() => vstup.current?.click()}
          disabled={pracujem}
          className="shrink-0"
        >
          {pracujem ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileUp className="h-4 w-4" />}
          {pracujem ? t("Čítam dokument…") : t("Nahrať zmluvu")}
        </Button>
        <input
          ref={vstup}
          type="file"
          multiple
          accept="application/pdf,image/*"
          className="hidden"
          onChange={(e) => void spracuj(Array.from(e.target.files ?? []))}
        />
      </div>
      {pracujem && (
        <p role="status" className="mt-3 text-xs text-muted-foreground">
          {kolko.spolu > 1
            ? `${t("Dokument {n} z {spolu}.", { n: kolko.hotovych + 1, spolu: kolko.spolu })} `
            : ""}
          {t("Čítam už {s} s — viacstranový kalendár trvá aj minútu. Stránku nezatvárajte.", {
            s: sekundy,
          })}
        </p>
      )}
    </div>
  );
}
