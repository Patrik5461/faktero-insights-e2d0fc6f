import type { TonStavu } from "@/components/faktero/web/Stav";
import { mnozne } from "@/lib/faktero/mnozne";

/*
  Stav OFFLINE tokenu SP (`stavSpFn().token.stav`) → tón odznaku a text.
  Spoločné pre Nastavenia → Sociálna poisťovňa a kartu na Prehľade.
  Texty sú slovenské kľúče — prekladá ich volajúci cez `t(text, params)`.
*/
export type StavTokenuSp = "ok" | "konci" | "vyprsal" | "nefunguje" | "ziadny";

export function tonStavuTokenu(stav: StavTokenuSp): TonStavu {
  if (stav === "ok") return "uspech";
  if (stav === "konci") return "pozor";
  if (stav === "ziadny") return "neutralny";
  return "chyba";
}

export function popisStavuTokenu(
  stav: StavTokenuSp,
  dni: number | null,
): { text: string; params?: Record<string, number> } {
  if (stav === "ok") return { text: "token platný" };
  if (stav === "konci") {
    const n = Math.max(0, dni ?? 0);
    return {
      text: mnozne(n, ["token končí o {n} deň", "token končí o {n} dni", "token končí o {n} dní"]),
      params: { n },
    };
  }
  if (stav === "vyprsal") return { text: "token vypršal" };
  if (stav === "nefunguje") return { text: "token nefunguje" };
  return { text: "nepripojené" };
}
