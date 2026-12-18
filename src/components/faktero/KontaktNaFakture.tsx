import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { ChevronDown, ChevronUp, UserRound } from "lucide-react";
import { useT } from "@/lib/i18n/useT";
import { predvolenyKontaktFakturyFn } from "@/lib/faktero/vystavil-kontakt.functions";
import {
  kontaktNaUlozenie,
  MAX_DLZKA_KONTAKTU,
  type KontaktNaFakture as UlozenyKontakt,
} from "@/lib/faktero/pata-dokladu";
import { MriezkaDokladu, PoleDokladu, VSTUP_DOKLADU, bunka } from "@/components/faktero/PoleDokladu";

/*
  „Vystavil a kontakt na faktúre“ (Tony 18. 12. 2026): správca firmy (owner,
  admin, účtovník) pri vystavení aj oprave zmení meno, telefón a e-mail
  v pätičke PDF. Polia sú predvyplnené tým, čo by sa vytlačilo bez zmeny;
  uloží sa len to, čo sa od toho líši (inak null — zmena profilu či firmy
  sa ďalej premietne). Bežný člen sekciu nevidí a nič z nej neposiela.
*/

type Hodnoty = { vystavil: string; phone: string; email: string };
const PRAZDNE: Hodnoty = { vystavil: "", phone: "", email: "" };

export function useKontaktNaFakture(companyId: string | null | undefined, invoiceId?: string | null) {
  const nacitaj = useServerFn(predvolenyKontaktFakturyFn);
  const [spravca, setSpravca] = useState(false);
  const [predvolene, setPredvolene] = useState<Hodnoty | null>(null);
  const [hodnoty, setHodnoty] = useState<Hodnoty>(PRAZDNE);
  /* Uložené na faktúre (pri oprave) — prídu z načítania faktúry, často skôr než predvolené. */
  const ulozeneRef = useRef<UlozenyKontakt | null>(null);
  const zmenene = useRef(false);

  useEffect(() => {
    if (!companyId) return;
    let zruseny = false;
    nacitaj({ data: { company_id: companyId, invoice_id: invoiceId ?? null } })
      .then((r) => {
        if (zruseny) return;
        setSpravca(Boolean(r.spravca));
        setPredvolene(r.predvolene);
        if (!zmenene.current) {
          const u = ulozeneRef.current;
          setHodnoty({
            vystavil: String(u?.vystavil_meno ?? "").trim() || r.predvolene.vystavil,
            phone: String(u?.vystavil_telefon ?? "").trim() || r.predvolene.phone,
            email: String(u?.vystavil_email ?? "").trim() || r.predvolene.email,
          });
        }
      })
      .catch(() => {
        /* Bez predvolených sa sekcia neukáže a nič sa neuloží — faktúra ostáva ako doteraz. */
      });
    return () => {
      zruseny = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [companyId, invoiceId]);

  /** Pri oprave: hodnoty uložené na faktúre (riadok `invoices`). */
  function nastavUlozene(riadok: UlozenyKontakt | null | undefined) {
    ulozeneRef.current = riadok ?? null;
    if (zmenene.current || !predvolene) return;
    setHodnoty({
      vystavil: String(riadok?.vystavil_meno ?? "").trim() || predvolene.vystavil,
      phone: String(riadok?.vystavil_telefon ?? "").trim() || predvolene.phone,
      email: String(riadok?.vystavil_email ?? "").trim() || predvolene.email,
    });
  }

  function zmen(pole: keyof Hodnoty, v: string) {
    zmenene.current = true;
    setHodnoty((h) => ({ ...h, [pole]: v }));
  }

  const aktivne = spravca && Boolean(predvolene);

  /**
   * Stĺpce na zápis. Nesprávca alebo nenačítané predvolené → nič (stĺpce sa
   * nemenia). `lenVyplnene`: pri novej faktúre sa null neposiela vôbec.
   */
  function naUlozenie(lenVyplnene = false): Partial<Required<UlozenyKontakt>> {
    if (!aktivne || !predvolene) return {};
    const z = kontaktNaUlozenie(hodnoty, predvolene);
    if (!lenVyplnene) return z;
    return Object.fromEntries(Object.entries(z).filter(([, v]) => v != null));
  }

  return { aktivne, predvolene, hodnoty, zmen, nastavUlozene, naUlozenie };
}

export function KontaktNaFaktureSekcia({ kontakt }: { kontakt: ReturnType<typeof useKontaktNaFakture> }) {
  const { t } = useT();
  const [otvorene, setOtvorene] = useState(false);
  if (!kontakt.aktivne) return null;
  const p = kontakt.predvolene ?? PRAZDNE;
  /* Bez type="email": prehliadač by pri preklepe potichu zastavil vystavenie faktúry. */
  const pole = (kluc: keyof Hodnoty, id: string, label: string, mod: "text" | "tel" | "email", trieda: string, predvolene: string) => (
    <PoleDokladu label={label} htmlFor={id} className={trieda}>
      <input
        id={id}
        type="text"
        inputMode={mod}
        autoComplete="off"
        value={kontakt.hodnoty[kluc]}
        maxLength={MAX_DLZKA_KONTAKTU}
        onChange={(e) => kontakt.zmen(kluc, e.target.value)}
        placeholder={predvolene}
        className={VSTUP_DOKLADU}
      />
    </PoleDokladu>
  );
  return (
    <section className="rounded-xl border border-border bg-card" data-sekcia="kontakt-na-fakture">
      <button
        type="button"
        onClick={() => setOtvorene((v) => !v)}
        aria-expanded={otvorene}
        className="flex w-full items-center justify-between p-5 text-left"
      >
        <span className="flex min-w-0 items-center gap-2">
          <UserRound className="h-4 w-4 shrink-0 text-primary" />
          <span className="text-sm font-semibold text-foreground">{t("Vystavil a kontakt na faktúre")}</span>
        </span>
        {otvorene ? (
          <ChevronUp className="h-4 w-4 text-muted-foreground" />
        ) : (
          <ChevronDown className="h-4 w-4 text-muted-foreground" />
        )}
      </button>
      {otvorene && (
        <div className="grid gap-3 p-5 pt-0">
          <p className="text-xs text-muted-foreground">
            {t("Meno, telefón a e-mail v pätičke tejto faktúry. Prázdne pole = predvolené z profilu a firmy.")}
          </p>
          <MriezkaDokladu>
            {pole("vystavil", "kontakt-vystavil", t("Vystavil"), "text", bunka.tretina, p.vystavil)}
            {pole("phone", "kontakt-telefon", t("Telefón"), "tel", bunka.tretina, p.phone)}
            {pole("email", "kontakt-email", t("E-mail"), "email", bunka.tretinaPosledna, p.email)}
          </MriezkaDokladu>
        </div>
      )}
    </section>
  );
}
