import { useEffect } from "react";
import { getActiveCompanyId } from "@/lib/faktero/active-company";
import { ulozPoradieZoznamu, type AgendaPoradia } from "@/lib/faktero/poradie-zoznamu";

/**
 * Zoznam si zapíše poradie svojich riadkov (všetky strany, po filtroch
 * a zoradení) — šípky ‹ › v detaile (`DokladPoradie`) potom idú presne po ňom.
 */
export function usePoradieZoznamu(
  agenda: AgendaPoradia,
  riadky: readonly { id?: unknown }[] | null | undefined,
) {
  const kluc = (riadky ?? []).map((r) => String(r.id ?? "")).join(",");
  useEffect(() => {
    if (!riadky) return;
    ulozPoradieZoznamu(
      agenda,
      getActiveCompanyId(),
      riadky.map((r) => String(r.id ?? "")).filter(Boolean),
    );
    // Zapisuje sa len pri zmene poradia, nie pri každom prekreslení.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [agenda, kluc]);
}
