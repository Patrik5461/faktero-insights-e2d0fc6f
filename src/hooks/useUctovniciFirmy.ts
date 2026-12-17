import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { uctovniciFirmy } from "@/lib/faktero/nezauctovane-menu";

/*
  Id ľudí v roli účtovníka vo firme — pre filter Zaúčtovanie →
  „nezaúčtované účtovníkom“ (`?f[zauct]=uctovnik`, nezauctovane-menu.ts).
  Načíta sa len keď treba (`zapnute`) a raz za firmu na stránku.
  `null` = ešte sa načítava.
*/
const pamat = new Map<string, Promise<string[]>>();

export function useUctovniciFirmy(cid: string | null | undefined, zapnute = true): string[] | null {
  const [ids, setIds] = useState<string[] | null>(null);
  useEffect(() => {
    if (!cid || !zapnute) return;
    setIds(null);
    let p = pamat.get(cid);
    if (!p) {
      p = uctovniciFirmy(supabase, cid);
      pamat.set(cid, p);
      // Pamätá sa krátko — pridaný/odobratý účtovník sa prejaví po chvíli aj bez obnovenia.
      setTimeout(() => pamat.delete(cid), 60_000);
    }
    let zrusene = false;
    void p.then((r) => {
      if (!zrusene) setIds(r);
    });
    return () => {
      zrusene = true;
    };
  }, [cid, zapnute]);
  return cid && zapnute ? ids : null;
}
