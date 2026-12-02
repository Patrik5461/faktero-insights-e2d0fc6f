/**
 * Plávajúce CTA po odrolovaní (> 800 px): na desktope pill vpravo dole,
 * na mobile lišta pri spodnom okraji. Na serveri je skryté (show = false).
 * Vpravo dole je bublina „Pomoc“ (PublicSupportWidget: bottom/right 16 px,
 * od sm 24 px, výška ~44 px) — desktop pill sedí nad ňou, mobilná lišta
 * nechá vpravo miesto pre bublinu.
 */
import { useEffect, useState } from "react";
import { ArrowRight, UserPlus } from "lucide-react";
import { useT } from "@/lib/i18n/useT";
import { track } from "@/lib/faktero/track";
import { PLAVAJUCE_CTA } from "@/content/landing";
import { ButtonLink } from "./ui";
import { cn } from "@/lib/utils";

export function PlavajuceCta() {
  const { t } = useT();
  const [show, setShow] = useState(false);
  useEffect(() => {
    const onScroll = () => setShow(window.scrollY > 800);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <>
      {/* Desktop: tlačidlo vpravo dole */}
      <div
        aria-hidden={!show}
        className={cn(
          "pointer-events-none fixed bottom-[84px] right-6 z-40 hidden transition-all duration-300 md:block",
          show ? "translate-y-0 opacity-100" : "translate-y-4 opacity-0",
        )}
      >
        <ButtonLink
          to={PLAVAJUCE_CTA.to}
          tabIndex={show ? undefined : -1}
          onClick={() => {
            track("floating_cta_click", { device: "desktop" });
            track("registration_click", { source: "floating_cta" });
          }}
          className={cn(show && "pointer-events-auto")}
        >
          <UserPlus className="h-4 w-4" aria-hidden="true" /> {t(PLAVAJUCE_CTA.label)}
        </ButtonLink>
      </div>
      {/* Mobil: lišta pri spodnom okraji */}
      <div
        aria-hidden={!show}
        className={cn(
          "fixed inset-x-0 bottom-0 z-40 border-t border-lm-border bg-lm-bg/90 py-3 pl-3 pr-[68px] backdrop-blur-md transition-transform md:hidden",
          show ? "translate-y-0" : "translate-y-full",
        )}
        style={{ paddingBottom: "calc(env(safe-area-inset-bottom) + 0.75rem)" }}
      >
        <ButtonLink
          to={PLAVAJUCE_CTA.to}
          tabIndex={show ? undefined : -1}
          onClick={() => {
            track("floating_cta_click", { device: "mobile" });
            track("registration_click", { source: "floating_cta" });
          }}
          className="w-full"
        >
          {t(PLAVAJUCE_CTA.label)} <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </ButtonLink>
      </div>
    </>
  );
}
