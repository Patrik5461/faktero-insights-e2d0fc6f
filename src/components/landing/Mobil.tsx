/**
 * Sekcia Mobil — telefón (CSS mock) vľavo, text, funkcie a karty appiek
 * s oficiálnymi odznakmi obchodov vpravo. Texty a odkazy 1:1 so súčasným webom.
 */
import type { ReactNode } from "react";
import {
  MOBIL,
  MOBIL_APPKA_FAKTERO,
  MOBIL_APPKA_KNIHA_JAZD,
  MOBIL_FUNKCIE,
  MOBIL_TELEFON,
} from "@/content/landing";
import { APP_STORE_ODZNAK, GOOGLE_PLAY_ODZNAK } from "@/lib/faktero/obchody";
import { useT } from "@/lib/i18n/useT";
import { Glow, Mono, Section } from "./ui";

type T = ReturnType<typeof useT>["t"];

/** Odznaky App Store a Google Play (obrázky sa podľa pravidiel obchodov nemenia). */
function Odznaky({
  t,
  appStore,
  googlePlay,
  ariaAppStore,
  ariaGooglePlay,
}: {
  t: T;
  appStore: string;
  googlePlay: string;
  ariaAppStore: string;
  ariaGooglePlay: string;
}) {
  const trieda = "inline-block rounded-lg transition hover:opacity-90";
  return (
    <div className="flex flex-wrap items-center gap-2">
      <a
        href={appStore}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={t(ariaAppStore)}
        className={trieda}
      >
        <img src={APP_STORE_ODZNAK} alt={t(MOBIL.altAppStore)} className="h-10 w-auto" />
      </a>
      <a
        href={googlePlay}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={t(ariaGooglePlay)}
        className={trieda}
      >
        <img src={GOOGLE_PLAY_ODZNAK} alt={t(MOBIL.altGooglePlay)} className="h-10 w-auto" />
      </a>
    </div>
  );
}

/** Karta appky: ikona, názov, popis a odznaky pod nimi. */
function KartaAppky({
  obrazok,
  nazov,
  popis,
  odznaky,
}: {
  obrazok: string;
  nazov: string;
  popis: ReactNode;
  odznaky: ReactNode;
}) {
  return (
    <div className="lm-card flex min-w-0 flex-col gap-4 rounded-2xl p-[18px]">
      <div className="flex items-start gap-3">
        <img src={obrazok} alt="" className="h-11 w-11 shrink-0 rounded-[22%]" />
        <div className="min-w-0">
          <div className="font-semibold">{nazov}</div>
          <div className="mt-0.5 text-[13px] text-lm-muted-2">{popis}</div>
        </div>
      </div>
      {odznaky}
    </div>
  );
}

/** Telefón s ukážkou dňa — čisto CSS, dekorácia s čitateľným obsahom. */
function Telefon({ t }: { t: T }) {
  // „3 nové platby · +2 340 €“ — návrh ukazuje sumu zvlášť a väčšie písmo.
  const [platby, suma] = t(MOBIL_TELEFON.platby).split(" · ");
  return (
    <div className="relative flex justify-center">
      <Glow
        width={420}
        height={420}
        color="rgba(67, 224, 140, 0.25)"
        className="left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2"
      />
      <div
        className="lm-tmave relative w-[300px] max-w-full rounded-[46px] p-2.5 shadow-[0_40px_90px_var(--lm-device-shadow)]"
        style={{ background: "linear-gradient(160deg, var(--lm-dot), var(--lm-surface-2))" }}
      >
        <div className="flex min-h-[540px] flex-col gap-2.5 rounded-[37px] bg-lm-surface-2 px-3.5 pb-5 pt-[30px]">
          {/* Výrez displeja */}
          <div
            aria-hidden="true"
            className="mx-auto -mt-4 mb-2 h-1.5 w-16 rounded-full bg-lm-ink/15"
          />
          <Mono className="px-1.5 text-[11px] uppercase tracking-[0.08em] text-lm-faint">
            {t(MOBIL_TELEFON.dnes)}
          </Mono>
          <div
            className="rounded-[18px] p-4 text-lm-on-accent"
            style={{ background: "linear-gradient(135deg, var(--lm-mint), #1fae66)" }}
          >
            {suma ? (
              <>
                <div className="text-[13px] font-medium">{platby}</div>
                <Mono className="block text-[28px] font-medium leading-tight">{suma}</Mono>
              </>
            ) : (
              <div className="text-[15px] font-semibold">{platby}</div>
            )}
          </div>
          {MOBIL_TELEFON.karty.map(({ ikona: Ikona, nazov, text }) => (
            <div key={nazov} className="lm-card rounded-2xl p-3.5">
              <div className="flex items-center gap-2">
                <Ikona aria-hidden="true" className="h-4 w-4 shrink-0 text-lm-accent" />
                <div className="text-[13px] font-semibold">{t(nazov)}</div>
              </div>
              <Mono className="mt-0.5 block text-xs text-lm-muted-2">{t(text)}</Mono>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function Mobil() {
  const { t } = useT();
  const fk = MOBIL_APPKA_FAKTERO;
  const kj = MOBIL_APPKA_KNIHA_JAZD;
  return (
    <Section
      id="mobil"
      className="pt-0 md:pt-0"
      containerClassName="grid items-center gap-14 [grid-template-columns:repeat(auto-fit,minmax(min(100%,440px),1fr))]"
    >
      <Telefon t={t} />
      <div className="flex min-w-0 flex-col gap-5">
        <span className="lm-eyebrow">{t(MOBIL.eyebrow)}</span>
        <h2 className="lm-h2">
          {/* Medzera pred <br/>, aby čítačka nespojila slová; druhý riadok má gradient H2. */}
          {t(MOBIL.titleA)} <br />
          {t(MOBIL.titleB)}
        </h2>
        <p className="text-[17px] text-lm-muted">{t(MOBIL.text)}</p>
        <ul className="grid gap-x-6 gap-y-[18px] text-sm sm:grid-cols-2">
          {MOBIL_FUNKCIE.map(({ ikona: Ikona, nazov, text }) => (
            <li key={nazov} className="flex gap-3">
              <span
                aria-hidden="true"
                className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-lm-mint/10 text-lm-accent"
              >
                <Ikona className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <div className="text-[15px] font-semibold">{t(nazov)}</div>
                <div className="text-lm-muted-2">{t(text)}</div>
              </div>
            </li>
          ))}
        </ul>
        {/* Faktero a Kniha jázd rovnakou kartou: ikona, popis, oficiálne odznaky obchodov. */}
        <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr))]">
          <KartaAppky
            obrazok={fk.obrazok}
            nazov={t(fk.nazov)}
            popis={t(fk.text)}
            odznaky={
              <Odznaky
                t={t}
                appStore={fk.appStore}
                googlePlay={fk.googlePlay}
                ariaAppStore={fk.ariaAppStore}
                ariaGooglePlay={fk.ariaGooglePlay}
              />
            }
          />
          {/* Samostatná appka Kniha jázd — pre vodiča, ktorý s faktúrami nerobí. */}
          <KartaAppky
            obrazok={kj.obrazok}
            nazov={t(kj.nazov)}
            popis={
              <>
                {t(kj.textA)} <strong className="text-lm-text">{t(kj.textB)}</strong> {t(kj.textC)}
              </>
            }
            odznaky={
              <Odznaky
                t={t}
                appStore={kj.appStore}
                googlePlay={kj.googlePlay}
                ariaAppStore={kj.ariaAppStore}
                ariaGooglePlay={kj.ariaGooglePlay}
              />
            }
          />
        </div>
      </div>
    </Section>
  );
}
