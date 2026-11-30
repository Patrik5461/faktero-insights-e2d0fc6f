import { dnesBratislava } from "@/lib/faktero/datum-vystavenia";

/**
 * Vianočná čiapka na logo — od 30. 11. do 6. 1. (Traja králi).
 * Dátum podľa Bratislavy, takže server aj prehliadač rozhodnú rovnako.
 */
export function jeVianocneObdobie(dnes: string = dnesBratislava()): boolean {
  const md = dnes.slice(5); // "MM-DD"
  return md >= "11-30" || md <= "01-06";
}

/**
 * Čiapka sedí na ľavom hornom rohu štvorcovej ikony loga. Rozmery sú v % od
 * šírky obalu (`velkost`), takže pasuje na h-8 aj h-10. Rodič musí mať
 * `position: relative`.
 */
export function VianocnaCiapka({ velkost }: { velkost: "logo" | "ikona" }) {
  // Pri celom logu je ikona prvých ~24 % šírky; pri samotnej ikone celá šírka.
  const sirka = velkost === "logo" ? "22%" : "92%";
  const vlavo = velkost === "logo" ? "-5%" : "-22%";
  return (
    <svg
      viewBox="0 0 100 80"
      aria-hidden
      className="pointer-events-none absolute select-none"
      // posun hore v % vlastnej výšky — nezávisí od okrajov (mb-6) na obrázku
      style={{ width: sirka, left: vlavo, top: 0, transform: "translateY(-62%) rotate(-16deg)", overflow: "visible" }}
    >
      {/* telo čiapky so špičkou ovisnutou doprava */}
      <path
        d="M12 62 C 16 36 36 12 60 9 C 79 7 92 18 95 36 C 86 29 76 28 68 32 C 76 42 80 52 82 62 Z"
        fill="#d62839"
      />
      <path d="M60 9 C 79 7 92 18 95 36 C 86 29 76 28 68 32 C 64 22 62 14 60 9 Z" fill="#a91d2c" />
      {/* brmbolec */}
      <circle cx="94" cy="37" r="8.5" fill="#fff" stroke="#e5e7eb" strokeWidth="1.5" />
      {/* biely lem */}
      <rect x="3" y="55" width="88" height="19" rx="9.5" fill="#fff" stroke="#e5e7eb" strokeWidth="1.5" />
    </svg>
  );
}
