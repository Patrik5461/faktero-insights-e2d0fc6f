/*
  Odpoveď na prijatú eFaktúru (FAK-689): Schváliť / Odmietnuť s dôvodom /
  Označiť ako zaplatenú u dodávateľa. Odpoveď ide dodávateľovi cez sieť
  Peppol (ePošták). Pravidlá v `lib/faktero/efaktura/odpoved-efaktury.ts`,
  zápis len cez server (`odpovedzNaEfakturuFn`) — tabuľku `efaktura_odpovede`
  prehliadač len číta.

  - `PanelOdpovedeEfaktury` — detail prijatej faktúry (bežný aj kompaktný),
  - `AkcieOdpovedeEfaktury` — tlačidlá a stav (aj v zozname prijatých eFaktúr),
  - `StitokSchvaleniaEfaktury` — štítok „Odmietnutá“ / „Čaká na schválenie“.
*/
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { CheckCircle2, Loader2, Mail, RotateCcw, XCircle, Banknote } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useT } from "@/lib/i18n/useT";
import { useZatvorNaEscape } from "@/hooks/useZatvorNaEscape";
import { odpovedzNaEfakturuFn } from "@/lib/faktero/efaktura/efaktura.functions";
import {
  MAX_DOVOD,
  MIN_DOVOD,
  NAZOV_DORUCENIA,
  NAZOV_STAVU,
  NEDA_SA_ODMIETNUT,
  RYCHLE_DOVODY,
  jeOdoslana,
  jeUzZauctovana,
  type DorucenieOdpovede,
  type StavOdpovede,
} from "@/lib/faktero/efaktura/odpoved-efaktury";
import { StavOdznak } from "@/components/faktero/web/Stav";

export type OdpovedRiadok = {
  received_id: string;
  stav: StavOdpovede;
  dovod: string | null;
  odoslat: boolean;
  dorucenie: DorucenieOdpovede;
  chyba: string | null;
  odoslana_at: string | null;
  updated_at: string | null;
};

const STLPCE_ODPOVEDE =
  "received_id, stav, dovod, odoslat, dorucenie, chyba, odoslana_at, updated_at";

/** Odpovede k zoznamu prijatých eFaktúr (posledných 200) — mapa podľa received_id. */
export function useOdpovedeEfaktur(companyId: string | null) {
  return useQuery({
    queryKey: ["efaktura-odpovede", companyId],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("efaktura_odpovede")
        .select(STLPCE_ODPOVEDE)
        .eq("company_id", companyId!)
        .order("updated_at", { ascending: false })
        .limit(500);
      // Bez tabuľky (migrácia ešte nie je) zoznam funguje ďalej bez odpovedí.
      if (error) return new Map<string, OdpovedRiadok>();
      return new Map<string, OdpovedRiadok>(
        ((data ?? []) as OdpovedRiadok[]).map((o) => [o.received_id, o]),
      );
    },
    enabled: !!companyId,
  });
}

function datumCas(v: string | null | undefined, jazyk: string): string {
  if (!v) return "";
  const d = new Date(v);
  if (!Number.isFinite(d.getTime())) return "";
  const loc = jazyk === "de" ? "de-DE" : jazyk === "cs" ? "cs-CZ" : "sk-SK";
  return d.toLocaleString(loc, { day: "numeric", month: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

/** Štítok v zozname prijatých faktúr podľa `purchase_invoices.efaktura_schvalenie`. */
export function StitokSchvaleniaEfaktury({
  schvalenie,
  className,
}: {
  schvalenie: string | null | undefined;
  className?: string;
}) {
  const { t } = useT();
  if (schvalenie === "odmietnuta")
    return (
      <StavOdznak
        ton="chyba"
        maly
        className={className}
        title={t("eFaktúra je odmietnutá dodávateľovi — nezaúčtuje sa, čakajte na dobropis")}
      >
        {t("Odmietnutá")}
      </StavOdznak>
    );
  if (schvalenie === "caka")
    return (
      <StavOdznak
        ton="pozor"
        maly
        className={className}
        title={t("eFaktúra čaká na schválenie — najprv ju schváľte")}
      >
        {t("Čaká na schválenie")}
      </StavOdznak>
    );
  return null;
}

/** Štítok odpovede v zozname prijatých eFaktúr (podľa uloženej odpovede). */
export function StitokOdpovede({ odpoved }: { odpoved: OdpovedRiadok | null | undefined }) {
  const { t } = useT();
  if (!odpoved) return null;
  const ton =
    odpoved.dorucenie === "failed"
      ? "chyba"
      : odpoved.stav === "rejected"
        ? "chyba"
        : odpoved.dorucenie === "queued"
          ? "priebeh"
          : "uspech";
  return (
    <StavOdznak
      ton={ton}
      maly
      title={[t(NAZOV_DORUCENIA[odpoved.dorucenie]), odpoved.dovod ?? "", odpoved.chyba ?? ""]
        .filter(Boolean)
        .join(" · ")}
    >
      {t(NAZOV_STAVU[odpoved.stav])}
      {odpoved.dorucenie === "failed" ? " !" : ""}
    </StavOdznak>
  );
}

type Okno = { stav: StavOdpovede } | null;

/**
 * Tlačidlá Schváliť / Odmietnuť (/ Zaplatená) a stav poslednej odpovede.
 * `prijata` = zaevidovaná prijatá faktúra (null = eFaktúra ešte len v zozname).
 */
export function AkcieOdpovedeEfaktury({
  companyId,
  receivedId,
  odpoved,
  prijata,
  maly,
  onZmena,
}: {
  companyId: string;
  receivedId: string;
  odpoved: OdpovedRiadok | null | undefined;
  prijata?: {
    status?: string | null;
    zauctovane_at?: string | null;
    exported_at?: string | null;
    locked_at?: string | null;
    efaktura_schvalenie?: string | null;
  } | null;
  maly?: boolean;
  onZmena?: () => void;
}) {
  const { t, jazyk } = useT();
  const fn = useServerFn(odpovedzNaEfakturuFn);
  const qc = useQueryClient();
  const [okno, setOkno] = useState<Okno>(null);
  const [pracujem, setPracujem] = useState(false);

  const odoslana = jeOdoslana(odpoved);
  const zauctovana = jeUzZauctovana(prijata);
  const uhradena = prijata?.status === "paid";
  const zlyhala = odpoved?.dorucenie === "failed";
  // Pri zlyhanej odpovedi jej stav ponúka „Skúsiť znova“, ostatné tlačidlá ostávajú.
  const ine = (s: StavOdpovede) => !zlyhala || odpoved?.stav !== s;
  // Schválená len vo Fakteri (nič neodišlo) — dá sa ešte poslať Zaplatená/Odmietnuť.
  const mozeSchvalit =
    (!odpoved || zlyhala || (!odoslana && odpoved.stav !== "accepted")) && ine("accepted");
  const mozeOdmietnut = !odoslana && !zauctovana && ine("rejected");
  const mozeZaplatena = uhradena && !odoslana && ine("paid");
  const cakaNaSchvalenie = prijata?.efaktura_schvalenie === "caka";

  async function posli(stav: StavOdpovede, dovod: string | null, odoslat: boolean) {
    setPracujem(true);
    try {
      const r = await fn({
        data: { company_id: companyId, dokument_id: receivedId, stav, dovod, odoslat },
      });
      if (r.dorucenie === "failed")
        toast.error(t("Odpoveď sa dodávateľovi nepodarilo odoslať: {chyba}", { chyba: r.chyba ?? "" }));
      else if (r.dorucenie === "neodoslane") toast.success(t("eFaktúra je schválená."));
      else if (r.dorucenie === "queued")
        toast.success(t("Odpoveď je vo fronte — ePošták ju dodávateľovi odošle sám."));
      else toast.success(t("Odpoveď odišla dodávateľovi cez sieť Peppol."));
      setOkno(null);
      await qc.invalidateQueries({ queryKey: ["efaktura-odpovede"] });
      await qc.invalidateQueries({ queryKey: ["efaktura-odpoved-prijatej"] });
      onZmena?.();
    } catch (e) {
      toast.error(t((e as Error).message || "Odpoveď sa nepodarilo odoslať."));
    } finally {
      setPracujem(false);
    }
  }

  const tl = maly
    ? "inline-flex items-center gap-1 rounded-md border border-input px-2 py-1 text-xs hover:bg-secondary disabled:opacity-50"
    : "inline-flex h-8 items-center gap-1.5 rounded-md border border-input bg-background px-3 text-xs font-medium hover:bg-secondary disabled:opacity-50";

  return (
    <>
      {/* V zozname stav ukazuje štítok v stĺpci Stav. */}
      {odpoved && !maly ? (
        <div className="text-sm" data-testid="efaktura-odpoved-stav">
          <span className="font-medium">
            {t(NAZOV_STAVU[odpoved.stav])}
          </span>
          {odpoved.odoslana_at || odpoved.updated_at ? (
            <span className="text-muted-foreground"> · {datumCas(odpoved.odoslana_at ?? odpoved.updated_at, jazyk)}</span>
          ) : null}
          <span
            className={
              odpoved.dorucenie === "failed" ? " text-destructive" : " text-muted-foreground"
            }
          >
            {" "}· {t(NAZOV_DORUCENIA[odpoved.dorucenie])}
          </span>
          {odpoved.dovod ? (
            <div className="mt-0.5 break-words text-xs text-muted-foreground">
              {t("Dôvod")}: {odpoved.dovod}
            </div>
          ) : null}
          {odpoved.dorucenie === "failed" && odpoved.chyba ? (
            <div className="mt-0.5 break-words text-xs text-destructive">{odpoved.chyba}</div>
          ) : null}
        </div>
      ) : null}
      <div className="flex flex-wrap gap-1.5">
        {zlyhala && odpoved ? (
          <button
            type="button"
            disabled={pracujem}
            className={tl}
            onClick={() => void posli(odpoved.stav, odpoved.dovod, true)}
          >
            {pracujem ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RotateCcw className="h-3.5 w-3.5" />}
            {t("Skúsiť znova")}
          </button>
        ) : null}
        {mozeSchvalit ? (
          <button
            type="button"
            disabled={pracujem}
            className={
              cakaNaSchvalenie && !maly
                ? "inline-flex h-8 items-center gap-1.5 rounded-md bg-primary px-3 text-xs font-semibold text-primary-foreground hover:bg-primary-hover disabled:opacity-50"
                : tl
            }
            onClick={() => setOkno({ stav: "accepted" })}
          >
            <CheckCircle2 className="h-3.5 w-3.5" /> {t("Schváliť")}
          </button>
        ) : null}
        {mozeOdmietnut ? (
          <button
            type="button"
            disabled={pracujem}
            className={`${tl} text-destructive`}
            onClick={() => setOkno({ stav: "rejected" })}
          >
            <XCircle className="h-3.5 w-3.5" /> {t("Odmietnuť")}
          </button>
        ) : null}
        {mozeZaplatena ? (
          <button
            type="button"
            disabled={pracujem}
            className={tl}
            onClick={() => setOkno({ stav: "paid" })}
          >
            <Banknote className="h-3.5 w-3.5" /> {t("Označiť ako zaplatenú u dodávateľa")}
          </button>
        ) : null}
      </div>
      {!odoslana && zauctovana && !maly ? (
        <p className="text-xs text-muted-foreground">{t(NEDA_SA_ODMIETNUT)}</p>
      ) : null}
      {okno ? (
        <OknoOdpovede
          stav={okno.stav}
          pracujem={pracujem}
          onZrus={() => !pracujem && setOkno(null)}
          onPotvrd={(dovod, odoslat) => void posli(okno.stav, dovod, odoslat)}
        />
      ) : null}
    </>
  );
}

/** Okno odpovede: odmietnutie s povinným dôvodom, schválenie s voľbou odoslania, zaplatená. */
export function OknoOdpovede({
  stav,
  pracujem,
  onZrus,
  onPotvrd,
}: {
  stav: StavOdpovede;
  pracujem: boolean;
  onZrus: () => void;
  onPotvrd: (dovod: string | null, odoslat: boolean) => void;
}) {
  const { t } = useT();
  useZatvorNaEscape(onZrus);
  const [volba, setVolba] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [odoslat, setOdoslat] = useState(true);
  const ine = volba === "ine";
  const dovod =
    stav === "rejected"
      ? ine || !volba
        ? text.trim()
        : [t(volba), text.trim()].filter(Boolean).join(" — ")
      : text.trim();
  const dovodOk = stav !== "rejected" || dovod.length >= MIN_DOVOD;
  const nadpis =
    stav === "rejected"
      ? t("Odmietnuť eFaktúru")
      : stav === "paid"
        ? t("Označiť ako zaplatenú u dodávateľa")
        : t("Schváliť eFaktúru");

  return (
    <div
      data-neotvarat
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 p-4"
      onClick={(e) => {
        // V zozname je okno vnútri klikateľného riadku — klik ho nesmie otvoriť.
        e.stopPropagation();
        onZrus();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={nadpis}
        className="w-full max-w-lg space-y-4 rounded-xl border border-border bg-card p-5 max-h-[calc(100dvh-2rem)] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 className="text-lg font-semibold">{nadpis}</h3>

        {stav === "rejected" ? (
          <>
            <fieldset className="space-y-1.5 text-sm">
              <legend className="mb-1 text-xs text-muted-foreground">{t("Dôvod odmietnutia")}</legend>
              {[...RYCHLE_DOVODY, "ine"].map((d) => (
                <label key={d} className="flex items-center gap-2">
                  <input
                    type="radio"
                    name="dovod-odmietnutia"
                    checked={volba === d}
                    onChange={() => setVolba(d)}
                  />
                  <span>{d === "ine" ? t("Iný dôvod") : t(d)}</span>
                </label>
              ))}
            </fieldset>
            <label className="block text-sm">
              <span className="mb-1 block text-xs text-muted-foreground">
                {ine || !volba ? t("Dôvod (povinný)") : t("Doplnenie (nepovinné)")}
              </span>
              <textarea
                value={text}
                maxLength={MAX_DOVOD}
                rows={3}
                onChange={(e) => setText(e.target.value)}
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                placeholder={t("Napr. faktúra má iné číslo objednávky")}
              />
            </label>
            <div role="note" className="flex items-start gap-2 rounded-lg border dk-pozor p-3 text-xs">
              <Mail className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                {t(
                  "Dodávateľ dostane odmietnutie cez sieť Peppol aj s dôvodom. Odmietnutie sa už nedá vrátiť — opravu musí poslať dodávateľ (dobropis alebo novú faktúru). Faktúra sa vo Fakteri nezaúčtuje.",
                )}
              </span>
            </div>
            {dovod.length > MAX_DOVOD ? (
              <p className="text-xs text-destructive">
                {t("Dôvod môže mať najviac {n} znakov.", { n: MAX_DOVOD })}
              </p>
            ) : null}
          </>
        ) : stav === "accepted" ? (
          <>
            <p className="text-sm text-muted-foreground">
              {t("Schválená faktúra pôjde do účtovníctva (zaúčtovanie a export ako zvyčajne).")}
            </p>
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" className="mt-1" checked={odoslat} onChange={(e) => setOdoslat(e.target.checked)} />
              <span className="min-w-0">
                {t("Poslať dodávateľovi potvrdenie cez sieť Peppol")}
                <span className="block text-xs text-muted-foreground">
                  {t(
                    "Po odoslaní sa odpoveď už nedá zmeniť — dodávateľovi potom nepošlete ani „Zaplatená“. Bez odoslania sa faktúra schváli len vo Fakteri.",
                  )}
                </span>
              </span>
            </label>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">
            {t(
              "Dodávateľ dostane cez sieť Peppol správu, že faktúru máte zaplatenú. Odpoveď sa potom už nedá zmeniť.",
            )}
          </p>
        )}

        <div className="flex flex-wrap justify-end gap-2">
          <button
            type="button"
            onClick={onZrus}
            disabled={pracujem}
            className="inline-flex h-9 items-center rounded-md border border-input px-3 text-sm hover:bg-secondary disabled:opacity-50"
          >
            {t("Zrušiť")}
          </button>
          <button
            type="button"
            disabled={pracujem || !dovodOk || dovod.length > MAX_DOVOD}
            onClick={() => onPotvrd(dovod || null, stav === "accepted" ? odoslat : true)}
            className={
              stav === "rejected"
                ? "inline-flex h-9 items-center gap-1.5 rounded-md bg-destructive px-3 text-sm font-semibold text-destructive-foreground hover:opacity-90 disabled:opacity-50"
                : "inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-3 text-sm font-semibold text-primary-foreground hover:bg-primary-hover disabled:opacity-50"
            }
          >
            {pracujem && <Loader2 className="h-4 w-4 animate-spin" />}
            {stav === "rejected"
              ? t("Odmietnuť a poslať dodávateľovi")
              : stav === "paid"
                ? t("Poslať dodávateľovi")
                : odoslat
                  ? t("Schváliť a poslať dodávateľovi")
                  : t("Schváliť")}
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * Panel „eFaktúra od dodávateľa“ v detaile prijatej faktúry. Nič sa
 * nezobrazí, keď faktúra neprišla ako eFaktúra cez Peppol.
 */
export function PanelOdpovedeEfaktury({
  invoiceId,
  companyId,
  prijata,
  onZmena,
}: {
  invoiceId: string;
  companyId: string;
  prijata: {
    status?: string | null;
    zauctovane_at?: string | null;
    exported_at?: string | null;
    locked_at?: string | null;
    efaktura_schvalenie?: string | null;
  };
  onZmena?: () => void;
}) {
  const { t } = useT();
  const q = useQuery({
    queryKey: ["efaktura-odpoved-prijatej", invoiceId],
    queryFn: async () => {
      const { data: ef } = await supabase
        .from("efaktura_received_documents")
        .select("id, channel, sender_name, received_at")
        .eq("matched_supplier_invoice_id", invoiceId)
        .eq("channel", "peppol")
        .order("received_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (!ef) return null;
      const { data: o, error } = await (supabase as any)
        .from("efaktura_odpovede")
        .select(STLPCE_ODPOVEDE)
        .eq("received_id", ef.id)
        .maybeSingle();
      return { ef, odpoved: (error ? null : (o as OdpovedRiadok | null)) ?? null };
    },
  });
  if (!q.data) return null;
  const caka = prijata.efaktura_schvalenie === "caka";
  const odmietnuta = prijata.efaktura_schvalenie === "odmietnuta";
  return (
    <section
      aria-label={t("eFaktúra od dodávateľa")}
      data-testid="panel-odpovede-efaktury"
      className={`space-y-2 rounded-lg border p-3 text-sm ${caka ? "dk-pozor" : odmietnuta ? "border-destructive/40 bg-destructive/5" : "border-border"}`}
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold">{t("eFaktúra od dodávateľa")}</span>
        <StitokSchvaleniaEfaktury schvalenie={prijata.efaktura_schvalenie} />
      </div>
      {!q.data.odpoved ? (
        <p className="text-xs text-muted-foreground">
          {caka
            ? t("Firma má zapnuté schvaľovanie prijatých eFaktúr — kým ju neschválite, nezaúčtuje sa (ani automaticky).")
            : t("Faktúru môžete schváliť alebo odmietnuť. Odmietnutie s dôvodom dostane dodávateľ cez sieť Peppol.")}
        </p>
      ) : null}
      <AkcieOdpovedeEfaktury
        companyId={companyId}
        receivedId={q.data.ef.id}
        odpoved={q.data.odpoved}
        prijata={prijata}
        onZmena={() => {
          void q.refetch();
          onZmena?.();
        }}
      />
    </section>
  );
}
