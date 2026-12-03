import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { Building2, CheckCircle2, Loader2, Mail, MapPin, MessageSquare, Phone, Send } from "lucide-react";
import { TELEGRAM_PODPORA_BOT, odkazNaTelegram } from "@/lib/faktero/telegram-podpora";
import { WhatsAppIkona } from "@/components/faktero/WhatsAppIkona";
import { useWhatsAppVerejne } from "@/hooks/useWhatsAppPodpora";
import { cisloNaZobrazenie, odkazNaWhatsApp } from "@/lib/faktero/whatsapp";
import { Card, CardGrid, IconBadge, PageHero, Section } from "@/components/landing/web";
import { MarketingShell } from "@/components/faktero/MarketingShell";
import { LEGAL_COMPANY } from "@/components/faktero/LegalShell";
import { z } from "zod";
import { useT } from "@/lib/i18n/useT";
import { preloz } from "@/lib/i18n/jazyk";

export const Route = createFileRoute("/kontakt")({
  head: ({ match }) => {
    const j = match.context.jazyk;
    return {
      meta: [
        { title: preloz(j, "Kontakt — Faktero") },
        {
          name: "description",
          content: preloz(
            j,
            "Kontaktujte prevádzkovateľa Faktera — Tobify s. r. o. E-mail, telefón, sídlo a fakturačné údaje.",
          ),
        },
        { property: "og:title", content: preloz(j, "Kontakt — Faktero") },
        {
          property: "og:description",
          content: preloz(j, "Kontaktné údaje prevádzkovateľa Faktera."),
        },
        { property: "og:url", content: "https://www.faktero.sk/kontakt" },
      ],
      links: [{ rel: "canonical", href: "https://www.faktero.sk/kontakt" }],
    };
  },
  component: KontaktPage,
});

const schema = z.object({
  name: z.string().trim().min(2, "Zadajte meno").max(100),
  email: z.string().trim().email("Neplatný e-mail").max(255),
  // Server žiada aspoň desať znakov; nech to používateľ zistí hneď v poli,
  // nie až po odoslaní.
  message: z.string().trim().min(10, "Napíšte aspoň pár viet").max(2000),
});

function KontaktPage() {
  const { t } = useT();
  const [busy, setBusy] = useState(false);
  const [odoslane, setOdoslane] = useState(false);
  const [form, setForm] = useState({ name: "", email: "", message: "" });
  /** Chyby pri poliach — ukážu sa priamo pod nimi, nie len v toaste. */
  const [chyby, setChyby] = useState<Partial<Record<Pole, string>>>({});
  /** Pasca na roboty. Pole je skryté, človek doň nič nenapíše. */
  const [website, setWebsite] = useState("");
  const whatsapp = useWhatsAppVerejne();

  function zmen(pole: Pole, hodnota: string) {
    setForm((f) => ({ ...f, [pole]: hodnota }));
    if (chyby[pole]) setChyby((c) => ({ ...c, [pole]: undefined }));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const parsed = schema.safeParse(form);
    if (!parsed.success) {
      const nove: Partial<Record<Pole, string>> = {};
      for (const i of parsed.error.issues) {
        const pole = i.path[0] as Pole;
        if (!nove[pole]) nove[pole] = i.message;
      }
      setChyby(nove);
      // Kurzor do prvého zlého poľa, nech čítačka hneď prečíta chybu.
      const prve = POLIA.find((p) => nove[p]);
      if (prve) document.getElementById(prve)?.focus();
      return;
    }
    setChyby({});
    setBusy(true);
    try {
      // Správa ide priamo cez Resend. Predtým sa len otváral poštový klient
      // cez `mailto:` — kto ho nemá nastavený, správu nikdy neodoslal.
      const res = await fetch("/api/public/kontakt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...parsed.data, website }),
      });
      const data = await res.json().catch(() => ({}));

      if (res.ok) {
        setOdoslane(true);
        setForm({ name: "", email: "", message: "" });
        toast.success(t("Správa odoslaná. Ozveme sa vám čo najskôr."));
        return;
      }
      if (res.status === 429) {
        toast.error(t("Skúste to prosím o chvíľu — z tejto adresy prišlo priveľa správ."));
        return;
      }
      if (res.status === 400) {
        toast.error(data?.message ?? t("Skontrolujte vyplnené údaje."));
        return;
      }
      // Keď odoslanie zlyhá, nech používateľ neostane bez možnosti ozvať sa.
      toast.error(
        t("Správu sa nepodarilo odoslať. Napíšte nám prosím na {email}.", {
          email: LEGAL_COMPANY.email,
        }),
      );
    } catch {
      toast.error(
        t("Správu sa nepodarilo odoslať. Napíšte nám prosím na {email}.", {
          email: LEGAL_COMPANY.email,
        }),
      );
    } finally {
      setBusy(false);
    }
  }

  const kanaly: Kanal[] = [
    {
      href: `mailto:${LEGAL_COMPANY.email}`,
      ikona: <Mail className="h-5 w-5" />,
      nazov: t("E-mail"),
      hodnota: LEGAL_COMPANY.email,
    },
    {
      href: `tel:${LEGAL_COMPANY.phone.replace(/\s/g, "")}`,
      ikona: <Phone className="h-5 w-5" />,
      nazov: t("Telefón"),
      hodnota: LEGAL_COMPANY.phone,
    },
    {
      href: odkazNaTelegram(),
      ikona: <Send className="h-5 w-5" />,
      nazov: "Telegram",
      hodnota: `@${TELEGRAM_PODPORA_BOT}`,
      externy: true,
    },
  ];
  // WhatsApp len keď je integrácia zapnutá (rozhodne verejná serverová funkcia).
  if (whatsapp) {
    kanaly.push({
      href: odkazNaWhatsApp(whatsapp, t("Dobrý deň, potrebujem pomoc s Fakterom.")),
      ikona: <WhatsAppIkona className="h-5 w-5" />,
      nazov: "WhatsApp",
      hodnota: cisloNaZobrazenie(whatsapp),
      externy: true,
    });
  }

  return (
    <MarketingShell>
      <PageHero
        eyebrow={t("Kontakt")}
        title={t("Ozvite sa nám")}
        lead={t(
          "Radi vám pomôžeme s Fakterom, fakturáciou aj integráciami. Odpovedáme obvykle do 24 hodín.",
        )}
      />

      <Section padding="none" className="pb-20 md:pb-[120px]" containerClassName="max-w-[1040px]">
        <h2 className="sr-only">{t("Priamy kontakt")}</h2>
        <CardGrid cols={kanaly.length === 4 ? 4 : 3} center as="ul">
          {kanaly.map((k) => (
            <li key={k.nazov} className="flex min-w-0">
              <a
                href={k.href}
                {...(k.externy ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                className="lm-card group flex w-full min-w-0 items-center gap-4 rounded-2xl p-5 sm:flex-col sm:items-start sm:gap-3 transition-[border-color,transform] duration-150 hover:-translate-y-0.5 hover:border-lm-mint/40 motion-reduce:transition-none motion-reduce:hover:translate-y-0"
              >
                <span
                  aria-hidden="true"
                  className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-lm-mint/[0.12] text-lm-accent"
                >
                  {k.ikona}
                </span>
                <span className="flex min-w-0 flex-col gap-1.5 sm:gap-3">
                  <span className="lm-mono text-[11px] uppercase tracking-[0.1em] text-lm-muted-2">
                    {k.nazov}
                  </span>
                  <span className="break-words text-[15px] font-semibold text-lm-strong group-hover:text-lm-accent">
                    {k.hodnota}
                  </span>
                </span>
              </a>
            </li>
          ))}
        </CardGrid>

        <div className="mt-10 grid gap-4 md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          <Card className="flex min-w-0 flex-col gap-5 rounded-2xl p-6">
            <div className="flex items-center gap-3">
              <IconBadge icon={Building2} size="sm" />
              <h2 className="lm-plain text-[17px] leading-snug tracking-[-0.01em] text-lm-strong">
                {t("Prevádzkovateľ")}
              </h2>
            </div>
            <div className="text-[15px] font-semibold text-lm-strong">{LEGAL_COMPANY.name}</div>
            <div className="flex items-start gap-2 text-sm text-lm-muted">
              <MapPin aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-lm-accent" />
              <span>{LEGAL_COMPANY.address}</span>
            </div>
            <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 border-t border-lm-border pt-4 text-sm">
              {[
                [t("IČO:"), LEGAL_COMPANY.ico],
                [t("DIČ:"), LEGAL_COMPANY.dic],
                [t("IČ DPH:"), LEGAL_COMPANY.icDph],
                [t("Štatutár:"), LEGAL_COMPANY.statutar],
              ].map(([k, v]) => (
                <div key={k} className="contents">
                  <dt className="text-lm-muted">{k}</dt>
                  <dd className="min-w-0 break-words tabular-nums text-lm-text">{v}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-auto border-t border-lm-border pt-4 text-[13px] text-lm-muted">
              {t("Fakturačné a právne otázky:")}{" "}
              <a
                className="text-lm-accent underline underline-offset-2 hover:text-lm-text"
                href={`mailto:${LEGAL_COMPANY.email}`}
              >
                {LEGAL_COMPANY.email}
              </a>
            </p>
          </Card>

          <Card as="div" className="min-w-0 rounded-2xl p-6">
            <form onSubmit={submit} noValidate className="flex flex-col gap-4" aria-labelledby="kontakt-formular">
              <div className="flex items-center gap-3">
                <IconBadge icon={MessageSquare} size="sm" />
                <h2
                  id="kontakt-formular"
                  className="lm-plain text-[17px] leading-snug tracking-[-0.01em] text-lm-strong"
                >
                  {t("Napíšte nám")}
                </h2>
              </div>
              {odoslane && (
                <div
                  role="status"
                  className="flex items-start gap-2 rounded-xl border border-lm-mint/30 bg-lm-mint/[0.08] px-4 py-3 text-sm text-lm-accent"
                >
                  <CheckCircle2 aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
                  {t("Správu sme dostali. Odpovieme na e-mail, ktorý ste uviedli.")}
                </div>
              )}
              {/* Pasca na roboty — pre človeka neviditeľná, preto ani pre čítačku. */}
              <input
                type="text"
                name="website"
                value={website}
                onChange={(e) => setWebsite(e.target.value)}
                tabIndex={-1}
                autoComplete="off"
                aria-hidden="true"
                className="hidden"
              />
              <div className="grid gap-4 sm:grid-cols-2">
                <PoleFormulara id="name" label={t("Meno")} chyba={chyby.name && t(chyby.name)}>
                  <input
                    id="name"
                    name="name"
                    autoComplete="name"
                    required
                    value={form.name}
                    onChange={(e) => zmen("name", e.target.value)}
                    aria-invalid={chyby.name ? true : undefined}
                    aria-describedby={chyby.name ? "name-chyba" : undefined}
                    className="lm-input"
                    maxLength={100}
                  />
                </PoleFormulara>
                <PoleFormulara id="email" label={t("E-mail")} chyba={chyby.email && t(chyby.email)}>
                  <input
                    id="email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    required
                    value={form.email}
                    onChange={(e) => zmen("email", e.target.value)}
                    aria-invalid={chyby.email ? true : undefined}
                    aria-describedby={chyby.email ? "email-chyba" : undefined}
                    className="lm-input"
                    maxLength={255}
                  />
                </PoleFormulara>
              </div>
              <PoleFormulara id="message" label={t("Správa")} chyba={chyby.message && t(chyby.message)}>
                <textarea
                  id="message"
                  name="message"
                  required
                  rows={6}
                  value={form.message}
                  onChange={(e) => zmen("message", e.target.value)}
                  aria-invalid={chyby.message ? true : undefined}
                  aria-describedby={chyby.message ? "message-chyba" : undefined}
                  className="lm-input min-h-[140px] resize-y"
                  maxLength={2000}
                />
              </PoleFormulara>
              <button type="submit" disabled={busy} className="lm-btn-primary w-full justify-center disabled:opacity-60">
                {busy ? (
                  <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
                ) : (
                  <Send aria-hidden="true" className="h-4 w-4" />
                )}
                {t("Odoslať správu")}
              </button>
              <p className="text-xs text-lm-muted">
                {t("Odoslaním súhlasíte so spracovaním údajov podľa")}{" "}
                <a href="/pravne/gdpr" className="text-lm-accent underline underline-offset-2 hover:text-lm-text">
                  {t("GDPR")}
                </a>
                .
              </p>
            </form>
          </Card>
        </div>
      </Section>
    </MarketingShell>
  );
}

type Pole = "name" | "email" | "message";
const POLIA: Pole[] = ["name", "email", "message"];

type Kanal = {
  href: string;
  ikona: React.ReactNode;
  nazov: string;
  hodnota: string;
  externy?: boolean;
};

function PoleFormulara({
  id,
  label,
  chyba,
  children,
}: {
  id: Pole;
  label: string;
  chyba?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium text-lm-text">
        {label}
      </label>
      {children}
      {chyba ? (
        <p id={`${id}-chyba`} className="text-[13px] text-lm-warn">
          {chyba}
        </p>
      ) : null}
    </div>
  );
}
