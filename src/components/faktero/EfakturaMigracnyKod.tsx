import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { KeyRound, Loader2, RefreshCw, X } from "lucide-react";
import { useT } from "@/lib/i18n/useT";
import { potvrd } from "@/lib/potvrdenie";
import { TlacidloKopirovat } from "@/components/faktero/Kopirovat";
import { migracnyKodMoznostiFn, vydajMigracnyKodFn } from "@/lib/faktero/efaktura/efaktura.functions";
import type { VysledokMigracnehoKodu } from "@/lib/faktero/efaktura/migracny-kod-von";

/**
 * eFaktúra → Prechod k inému poskytovateľovi. Firma, ktorú pre eFaktúru
 * zaregistrovalo Faktero, si tu vyžiada migračný kód (ePošták ho vydá hneď).
 * Vidí to len majiteľ a admin firmy. Kód sa nikde neukladá — ukáže sa len
 * v tomto paneli; opätovné vyžiadanie vráti ten istý kód.
 */
export function EfakturaMigracnyKod({ companyId }: { companyId: string | null }) {
  const { t } = useT();
  const moznostiFn = useServerFn(migracnyKodMoznostiFn);
  const vydajFn = useServerFn(vydajMigracnyKodFn);
  const q = useQuery({
    queryKey: ["efaktura-migracny-kod-moznosti", companyId],
    queryFn: () => moznostiFn({ data: { company_id: companyId! } }),
    enabled: !!companyId,
    staleTime: 60_000,
  });
  const [bezi, setBezi] = useState(false);
  const [vysledok, setVysledok] = useState<VysledokMigracnehoKodu | null>(null);
  const [chyba, setChyba] = useState<string | null>(null);

  if (!companyId || !q.data?.mozne) return null;

  async function vyziadaj(sPotvrdenim: boolean) {
    if (!companyId || bezi) return;
    if (
      sPotvrdenim &&
      !(await potvrd(
        t("Pozor — firma okamžite prestane prijímať eFaktúry") +
          "\n" +
          t("Hneď po vyžiadaní migračného kódu sa firma stiahne z adresára Peppol. Kým ju nový poskytovateľ neprevezme, odberatelia ani dodávatelia jej eFaktúru nedoručia a odoslanie na ňu zlyhá.") +
          "\n" +
          t("Pokračujte, len ak firma naozaj prechádza k inému poskytovateľovi. Omylom vyžiadaný kód treba zrušiť cez Pomoc a podporu."),
        { potvrdit: t("Áno, firma prechádza k inému poskytovateľovi"), nebezpecne: true },
      ))
    )
      return;
    setBezi(true);
    setChyba(null);
    try {
      const r = await vydajFn({ data: { company_id: companyId } });
      setVysledok(r);
      if (r.stav === "vydany") toast.success(t("Migračný kód je vydaný."));
    } catch (e) {
      setVysledok(null);
      setChyba((e as Error).message);
    } finally {
      setBezi(false);
    }
  }

  const textStavu = (s: VysledokMigracnehoKodu): string | null => {
    switch (s.stav) {
      case "zamietnuty":
        return t("ePošták žiadosť o migračný kód zamietol.");
      case "na_kontrole":
        return t("Žiadosť o migračný kód čaká na ručnú kontrolu u ePoštáka. Skúste to neskôr alebo nám napíšte cez Pomoc a podporu.");
      case "uvolneny":
        return t("Firma už bola uvoľnená k inému poskytovateľovi — migračný kód bol použitý.");
      case "nedostupny":
        return t("Migračný kód už nie je k dispozícii. Napíšte nám cez Pomoc a podporu.");
      default:
        return null;
    }
  };

  return (
    <div id="migracny-kod" className="mb-6 scroll-mt-20 rounded-xl border border-border bg-card p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-semibold">{t("Prechod k inému poskytovateľovi")}</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {t("Ak chcete eFaktúru prijímať a odosielať cez iného poskytovateľa (Peppol), vyžiadajte si migračný kód a zadajte ho u nového poskytovateľa.")}{" "}
            <strong className="text-destructive">
              {t("Po vyžiadaní kódu firma hneď prestane prijímať eFaktúry, kým ju nový poskytovateľ neprevezme.")}
            </strong>
          </p>
        </div>
        <button
          type="button"
          onClick={() => void vyziadaj(true)}
          disabled={bezi}
          className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-md border border-input bg-background px-3 text-sm font-semibold hover:bg-muted/50 disabled:opacity-50"
        >
          {bezi ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}
          {bezi ? t("Žiadam…") : t("Požiadať o migračný kód")}
        </button>
      </div>

      {vysledok?.stav === "vydany" && (
        <div
          role="region"
          aria-label={t("Migračný kód")}
          className="fk-oznam fk-oznam-uspech mt-4 rounded-lg p-4 text-sm"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs font-medium uppercase tracking-wide opacity-80">{t("Migračný kód")}</div>
              <div className="mt-1 flex min-w-0 items-center">
                <code className="min-w-0 break-all font-mono text-base font-semibold" data-migracny-kod="">
                  {vysledok.kod}
                </code>
                <TlacidloKopirovat hodnota={vysledok.kod} popis={t("Migračný kód")} vzdyViditelne />
              </div>
            </div>
            <button
              type="button"
              onClick={() => setVysledok(null)}
              aria-label={t("Skryť kód")}
              title={t("Skryť kód")}
              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md hover:bg-black/5 dark:hover:bg-white/10"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <p className="mt-2 text-xs">
            {t("Kód zadajte u nového poskytovateľa eFaktúry. Nikomu inému ho nedávajte. Faktero si ho neukladá — pri ďalšom vyžiadaní dostanete ten istý kód, kým platí.")}
          </p>
          <p className="mt-1 text-xs opacity-80">
            {t("Stav operácie:")} {vysledok.operaciaStav}
          </p>
        </div>
      )}

      {vysledok?.stav === "pripravuje_sa" && (
        <div className="fk-oznam fk-oznam-pozor mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg p-4 text-sm">
          <span className="min-w-0">{t("Kód sa pripravuje, skúste o chvíľu znova.")}</span>
          <button
            type="button"
            onClick={() => void vyziadaj(false)}
            disabled={bezi}
            className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md border border-input bg-background px-3 text-xs font-semibold hover:bg-muted/50 disabled:opacity-50"
          >
            <RefreshCw className={bezi ? "h-3.5 w-3.5 animate-spin" : "h-3.5 w-3.5"} />
            {t("Skúsiť znova")}
          </button>
        </div>
      )}

      {vysledok && vysledok.stav !== "vydany" && vysledok.stav !== "pripravuje_sa" && (
        <div className="fk-oznam fk-oznam-chyba mt-4 rounded-lg p-4 text-sm" role="alert">
          {textStavu(vysledok)}
          {vysledok.detail && (
            <div className="mt-1 text-xs opacity-90">
              {t("Správa od ePoštáka:")} {vysledok.detail}
            </div>
          )}
        </div>
      )}

      {chyba && (
        <div className="fk-oznam fk-oznam-chyba mt-4 rounded-lg p-4 text-sm" role="alert">
          {t("Migračný kód sa nepodarilo vyžiadať:")} {chyba}
        </div>
      )}
    </div>
  );
}
