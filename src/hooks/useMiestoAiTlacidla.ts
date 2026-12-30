import { useEffect, useState } from "react";
import {
  REZERVA_VPRAVO,
  TELEFON,
  pisaciePole,
  zdvihTlacidla,
  type Prekazka,
  type RozmeryTlacidla,
} from "@/lib/faktero/ai-tlacidlo-miesto";

/**
 * Plávajúce tlačidlo AI na svojom mieste (bez odtiahnutia), telefón aj široká
 * obrazovka (`rozmery` = `TELEFON` / `DESKTOP`, konštanty — nemeniť za behu):
 * - `main` dostane rezervu na spodku (`html[data-ai-tlacidlo]`), takže
 *   posledné ovládače stránky sa dajú odrolovať nad tlačidlo, a vpravo
 *   (`--ai-rezerva-vpravo`), takže obsah končí pred záložkou;
 * - nad pevnú/prilepenú lištu pri spodku sa tlačidlo zdvihne (`zdvih` v px);
 * - kým sa píše do poľa (otvorená klávesnica), je skryté (`skryte`) — len keď
 *   `skryvatPriPisani` (telefón; na počítači klávesnica nič nezakrýva).
 * Rezervy v styles.css podľa šírky: telefón spodok + vpravo, počítač len spodok.
 */
export function useMiestoAiTlacidla(
  aktivne: boolean,
  rozmery: RozmeryTlacidla = TELEFON,
  skryvatPriPisani = true,
): { zdvih: number; skryte: boolean } {
  const [zdvih, setZdvih] = useState(0);
  const [skryte, setSkryte] = useState(false);

  useEffect(() => {
    if (!aktivne || typeof window === "undefined") {
      setZdvih(0);
      setSkryte(false);
      return;
    }
    const html = document.documentElement;
    html.dataset.aiTlacidlo = "";
    html.style.setProperty("--ai-rezerva-vpravo", `${REZERVA_VPRAVO}px`);

    let ramec = 0;
    const prepocitaj = () => {
      ramec = 0;
      const w = window.innerWidth;
      const h = window.innerHeight;
      const { sirka: S, vyska: V, odstup, vpravo } = rozmery;
      const l = w - vpravo - S;
      const t = h - odstup - V;
      const body: Array<[number, number]> = [
        [l + S / 2, t + V / 2],
        [l + 4, t + 4],
        [l + S - 4, t + 4],
        [l + 4, t + V - 4],
        [l + S - 4, t + V - 4],
      ];
      const videne = new Set<Element>();
      const prekazky: Prekazka[] = [];
      for (const [x, y] of body) {
        for (const el of document.elementsFromPoint(x, y)) {
          // Vlastné okno AI a oznámenia (toasty) nie sú lišta — tlačidlo kvôli nim neskáče.
          if (el.closest("[data-plavajuce], [data-sonner-toaster]")) continue;
          for (
            let a: Element | null = el;
            a && a !== document.body && a !== html;
            a = a.parentElement
          ) {
            if (videne.has(a)) break;
            videne.add(a);
            // Len lišty prilepené k spodku: `sticky` s `bottom`, `fixed` pri spodnom okraji.
            // Prilepená hlavička tabuľky alebo karta s `sticky top-…` nie je prekážka.
            const st = getComputedStyle(a);
            const kSpodku = st.bottom !== "auto";
            if (st.position === "sticky" || st.position === "fixed") {
              const r = a.getBoundingClientRect();
              if (kSpodku || (st.position === "fixed" && r.bottom >= h - 2))
                prekazky.push({ top: r.top, bottom: r.bottom, left: r.left, right: r.right });
            }
          }
        }
      }
      setZdvih(zdvihTlacidla(prekazky, { sirka: w, vyska: h }, rozmery));
    };
    const naplanuj = () => {
      if (!ramec) ramec = requestAnimationFrame(prepocitaj);
    };
    const fokus = () => setSkryte(skryvatPriPisani && pisaciePole(document.activeElement));
    // Pri presune fokusu medzi poliami je activeElement chvíľu body — počká sa.
    const odchod = () => setTimeout(fokus, 0);

    prepocitaj();
    fokus();
    window.addEventListener("scroll", naplanuj, { capture: true, passive: true });
    window.addEventListener("resize", naplanuj);
    document.addEventListener("focusin", fokus);
    document.addEventListener("focusout", odchod);
    const sledovac = new MutationObserver(naplanuj);
    sledovac.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["class", "style"],
    });
    return () => {
      delete html.dataset.aiTlacidlo;
      html.style.removeProperty("--ai-rezerva-vpravo");
      if (ramec) cancelAnimationFrame(ramec);
      window.removeEventListener("scroll", naplanuj, { capture: true });
      window.removeEventListener("resize", naplanuj);
      document.removeEventListener("focusin", fokus);
      document.removeEventListener("focusout", odchod);
      sledovac.disconnect();
    };
  }, [aktivne, rozmery, skryvatPriPisani]);

  return { zdvih, skryte };
}
