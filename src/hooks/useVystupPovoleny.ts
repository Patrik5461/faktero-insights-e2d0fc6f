import { useCallback } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { jeOdoslaniePovoleneFn } from "@/lib/faktero/vystup.functions";
import { getActiveCompanyId } from "@/lib/faktero/active-company";
import { stavVystupu, VYSTUP_HLASKA } from "@/lib/faktero/vystup";
import { useT } from "@/lib/i18n/useT";

/**
 * Smie aktívna (alebo zadaná) firma doklady ODOSLAŤ (e-mail, eFaktúra,
 * upomienka, žiadosť o schválenie…)? Po skončení predplatného nie — zápisy
 * aj sťahovanie (PDF, ISDOC, XML, exporty) idú ďalej a nestrážia sa.
 * Názov ostal z DB druhu 'vystup' = odoslanie.
 *
 * Použitie:
 *   const vystup = useVystupPovoleny(companyId);
 *   <Button disabled={!vystup.povoleny} title={vystup.dovod} onClick={() => vystup.over() && posli()} />
 *
 * `over()` vráti false a ukáže hlášku, keď odoslanie povolené nie je — hodí sa
 * do položiek menu, ktoré sa vypnúť nedajú. Stiahnutie ani náhľad neblokovať.
 */
export function useVystupPovoleny(companyId?: string | null) {
  const id = companyId ?? getActiveCompanyId();
  const fn = useServerFn(jeOdoslaniePovoleneFn);
  const { data } = useQuery({
    queryKey: ["vystup-povoleny", id],
    queryFn: () => fn({ data: { companyId: id as string } }),
    enabled: !!id,
    staleTime: 60_000,
    retry: false,
  });
  const { t } = useT();
  const stav = stavVystupu(data);
  const dovod = stav.dovod ? t(VYSTUP_HLASKA) : undefined;
  const over = useCallback(() => {
    if (stav.povoleny) return true;
    toast.error(t(VYSTUP_HLASKA));
    return false;
  }, [stav.povoleny, t]);
  return { povoleny: stav.povoleny, dovod, over };
}
