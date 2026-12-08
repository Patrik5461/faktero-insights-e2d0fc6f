import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { BookOpen } from "lucide-react";
import { getActiveCompanyId } from "@/lib/faktero/active-company";
import { aiUctovnikPristupFn } from "@/lib/faktero/ai-uctovnik.functions";
import { useT } from "@/lib/i18n/useT";

/**
 * Nenápadný odkaz na internú stránku AI účtovníka (FAK-691) v administrácii.
 * Ukáže sa len vtedy, keď server potvrdí prístup (admin platformy + aktívna
 * firma na zozname `AI_UCTOVNIK_FIRMY`); inak sa nevykreslí nič.
 */
export function OdkazAiUctovnik() {
  const { t } = useT();
  const over = useServerFn(aiUctovnikPristupFn);
  const [smie, setSmie] = useState(false);
  useEffect(() => {
    const id = getActiveCompanyId();
    if (!id) return;
    over({ data: { company_id: id } })
      .then((r) => setSmie(r.smie))
      .catch(() => setSmie(false));
  }, [over]);
  if (!smie) return null;
  return (
    <div className="pt-2 text-xs text-muted-foreground">
      <Link
        to="/ai-uctovnik"
        className="inline-flex items-center gap-1 underline-offset-2 hover:text-foreground hover:underline"
      >
        <BookOpen className="h-3.5 w-3.5" />
        {t("AI účtovník (interné)")}
      </Link>
    </div>
  );
}
