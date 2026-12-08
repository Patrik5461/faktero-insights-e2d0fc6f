import type { ReactNode } from "react";
import { ExternalLink, KeyRound } from "lucide-react";
import { useT } from "@/lib/i18n/useT";
import { cn } from "@/lib/utils";

/*
  Návod, ako si firma vydá OFFLINE token pre B2B služby Sociálnej poisťovne.
  Používa ho Nastavenia → Sociálna poisťovňa aj manuál v Pomoci — preto
  samostatný komponent. Názvy krokov len tak, ako ich píše dokumentácia API
  SP („B2B služby – Správa subjektu“); nič nevymýšľať.
*/

export const PORTAL_SP = "https://esluzby.socpoist.sk";
export const PORTAL_SP_B2B = "https://esluzby.socpoist.sk/portal";

const odkaz =
  "inline-flex items-center gap-1 font-medium text-primary hover:text-primary-hover hover:underline";

export function NavodToken({
  className,
  bezNadpisu,
}: {
  className?: string;
  /** Manuál má vlastný nadpis — vtedy sa vlastný nekreslí. */
  bezNadpisu?: boolean;
}) {
  const { t } = useT();
  const kroky: { nadpis: string; text: ReactNode }[] = [
    {
      nadpis: t("Prihláste sa do portálu Sociálnej poisťovne"),
      text: (
        <>
          <a href={PORTAL_SP} target="_blank" rel="noopener noreferrer" className={odkaz}>
            esluzby.socpoist.sk
            <ExternalLink className="h-3 w-3" aria-hidden />
          </a>{" "}
          —{" "}
          {t(
            "elektronickou identitou (eID) alebo prihlasovacími údajmi štatutára či osoby, ktorá má oprávnenie konať za firmu.",
          )}
        </>
      ),
    },
    {
      nadpis: t("Otvorte B2B služby – Správa subjektu"),
      text: t(
        "V Mojom portáli nájdite časť B2B služby – Správa subjektu a vyberte subjekt, za ktorý chcete komunikovať — zamestnávateľa (odvádzateľa poistného).",
      ),
    },
    {
      nadpis: t("Vydajte OFFLINE token"),
      text: t(
        "Vygenerujte nový OFFLINE token. Portál ho ukáže len raz — skopírujte ho celý hneď, kým stránku nezavriete.",
      ),
    },
    {
      nadpis: t("Vložte token do Faktera"),
      text: t(
        "Token vložte do poľa OFFLINE token nižšie, doplňte variabilný symbol zamestnávateľa a uložte. Faktero pripojenie hneď overí.",
      ),
    },
  ];
  return (
    <section
      className={cn("rounded-xl border border-border bg-card p-4 shadow-sm sm:p-6", className)}
    >
      {bezNadpisu ? null : (
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          <KeyRound className="h-5 w-5 shrink-0 text-primary" aria-hidden />
          {t("Ako získať OFFLINE token")}
        </h2>
      )}
      <ol className={cn("space-y-3", !bezNadpisu && "mt-4")}>
        {kroky.map((k, i) => (
          <li key={i} className="flex gap-3">
            <span
              aria-hidden
              className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-primary/10 text-xs font-semibold text-primary"
            >
              {i + 1}
            </span>
            <div className="min-w-0 text-sm">
              <div className="font-semibold">{k.nadpis}</div>
              <div className="mt-0.5 break-words text-muted-foreground">{k.text}</div>
            </div>
          </li>
        ))}
      </ol>

      <div className="mt-5 grid gap-3 text-sm md:grid-cols-2">
        <div className="min-w-0 rounded-lg border border-border bg-muted/40 p-3">
          <div className="font-semibold">{t("Ako dlho token platí")}</div>
          <p className="mt-1 text-muted-foreground">
            {t(
              "Token platí 360 dní od vydania a zároveň len 30 dní od posledného použitia. Faktero ho používa každý deň, takže 30-dňová lehota neprepadne, kým je zapnutá automatická synchronizácia. Mesiac pred koncom 360 dní vás upozorníme — potom vydajte nový.",
            )}
          </p>
        </div>
        <div className="min-w-0 rounded-lg border border-border bg-muted/40 p-3">
          <div className="font-semibold">{t("Oprávnenia")}</div>
          <p className="mt-1 text-muted-foreground">
            {t(
              "Čo smie Faktero v SP vidieť a odosielať, určujú oprávnenia používateľa, ktorý token vydal. Musí mať oprávnenie pre daný variabilný symbol zamestnávateľa (odvádzateľa) — inak SP odpovie chybou 401.",
            )}
          </p>
        </div>
        <div className="min-w-0 rounded-lg border border-border bg-muted/40 p-3">
          <div className="font-semibold">{t("Variabilný symbol zamestnávateľa")}</div>
          <p className="mt-1 text-muted-foreground">
            {t(
              "10-miestne číslo, ktoré firme pridelila Sociálna poisťovňa. Nájdete ho na výpise či listoch zo SP alebo v portáli SP.",
            )}
          </p>
        </div>
        <div className="min-w-0 rounded-lg border border-border bg-muted/40 p-3">
          <div className="font-semibold">{t("Bezpečnosť")}</div>
          <p className="mt-1 text-muted-foreground">
            {t(
              "Token sa ukladá zašifrovaný a po uložení sa už nikomu nezobrazí — ani vám. Technické údaje prihlásenia (client_id „b2b“) Faktero dopĺňa samo.",
            )}
          </p>
        </div>
      </div>

      <p className="mt-4 text-xs text-muted-foreground">
        {t(
          "Podmienky používania B2B služieb nájdete v portáli Sociálnej poisťovne v časti B2B služby.",
        )}{" "}
        <a href={PORTAL_SP_B2B} target="_blank" rel="noopener noreferrer" className={odkaz}>
          {t("Otvoriť portál SP")}
          <ExternalLink className="h-3 w-3" aria-hidden />
        </a>
      </p>
    </section>
  );
}
