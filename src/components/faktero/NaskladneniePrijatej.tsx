import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, PackageCheck } from "lucide-react";
import { toast } from "sonner";
import {
  naskladnitPrijatu,
  planNaskladneniaPrijatej,
} from "@/lib/faktero/prijata-z-objednavky.functions";
import { listWarehousesForCompany } from "@/lib/faktero/stock.functions";
import { formatujCislo, formatujJednotkovuCenu } from "@/lib/faktero/mena";
import { potvrd } from "@/lib/potvrdenie";
import { useT } from "@/lib/i18n/useT";

/**
 * Naskladnenie tovaru z prijatej faktúry (položky so skladovou kartou —
 * typicky faktúra vytvorená z objednávky u dodávateľa).
 *
 * Tovar, ktorý už prišiel príjemkou z objednávky, sa druhýkrát nenaskladní;
 * tabuľka to ukáže po riadkoch. Samofaktúra má vlastný panel.
 */
export function NaskladneniePrijatej({ row, onZmena }: { row: any; onZmena: () => void }) {
  const { t, jazyk } = useT();
  const nacitajPlan = useServerFn(planNaskladneniaPrijatej);
  const naskladni = useServerFn(naskladnitPrijatu);
  const nacitajSklady = useServerFn(listWarehousesForCompany);

  const skladove =
    !row?.samofakturacia &&
    (Array.isArray(row?.items) ? row.items : []).some(
      (p: any) => p?.stock_item_id && Number(p?.quantity) > 0,
    );

  const [plan, setPlan] = useState<any>(null);
  const [sklady, setSklady] = useState<any[]>([]);
  const [sklad, setSklad] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!skladove || row.naskladnene_at) return;
    let zive = true;
    nacitajPlan({ data: { company_id: row.company_id, id: row.id } })
      .then((p: any) => {
        if (!zive) return;
        setPlan(p);
        if (p?.predvolenySklad) setSklad((s) => s || p.predvolenySklad);
      })
      .catch(() => zive && setPlan(null));
    nacitajSklady({ data: { company_id: row.company_id } })
      .then((w: any) => {
        if (!zive) return;
        setSklady(w ?? []);
        if (w?.length === 1) setSklad((s) => s || w[0].id);
      })
      .catch(() => {});
    return () => {
      zive = false;
    };
  }, [skladove, row.id, row.company_id, row.naskladnene_at, row.status, row.updated_at]);

  if (!skladove) return null;

  const loc = jazyk === "cs" ? "cs-CZ" : jazyk === "de" ? "de-DE" : "sk-SK";
  if (row.naskladnene_at) {
    return (
      <div className="rounded-xl border border-border bg-card p-3 text-sm text-muted-foreground">
        <PackageCheck className="mr-1.5 inline h-4 w-4 align-[-3px] text-success" />
        {t("Tovar z faktúry je na sklade ({kedy}).", {
          kedy: new Date(row.naskladnene_at).toLocaleString(loc, {
            dateStyle: "short",
            timeStyle: "short",
          }),
        })}
      </div>
    );
  }
  if (!plan) return null;

  const naskladnit = (plan.plan ?? []).filter((r: any) => r.naskladnit > 0);
  const ajPokryte = (plan.plan ?? []).some((r: any) => r.pokryte_prijemkou > 0);

  async function spusti() {
    if (!sklad) return;
    if (
      naskladnit.length === 0 &&
      !(await potvrd(
        t(
          "Všetok tovar z faktúry už prišiel príjemkou z objednávky. Faktúra sa len označí ako naskladnená, nový pohyb nevznikne.",
        ),
        { potvrdit: t("Označiť"), zrusit: t("Späť") },
      ))
    )
      return;
    setBusy(true);
    try {
      const r: any = await naskladni({
        data: { company_id: row.company_id, id: row.id, warehouse_id: sklad },
      });
      toast.success(
        r.pohybov > 0
          ? t("Tovar je naskladnený — riadkov: {n}.", { n: r.pohybov })
          : t("Faktúra je označená ako naskladnená."),
      );
      if (r.chybyObjednavky?.length) {
        toast.warning(t("Objednávku sa nepodarilo celú aktualizovať: {chyby}", {
          chyby: r.chybyObjednavky.join("; "),
        }));
      }
      onZmena();
    } catch (e: any) {
      toast.error(t(e?.message ?? "Naskladnenie zlyhalo"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-xl border border-border bg-card p-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold">{t("Naskladnenie tovaru")}</h2>
        {plan.objednavky?.length > 0 && (
          <span className="text-xs text-muted-foreground">
            {t("Z objednávky")}{" "}
            {plan.objednavky.map((o: any, i: number) => (
              <span key={o.id}>
                {i > 0 && ", "}
                <Link
                  to="/sklad/objednavky/$id"
                  params={{ id: o.id }}
                  className="text-primary hover:underline"
                >
                  {o.order_number}
                </Link>
              </span>
            ))}
          </span>
        )}
      </div>
      {ajPokryte && (
        <p className="mt-1 max-w-prose text-muted-foreground">
          {t(
            "Tovar, ktorý už prišiel príjemkou z objednávky, sa druhýkrát nenaskladní — naskladní sa len zvyšok.",
          )}
        </p>
      )}

      {/* Zoznam namiesto tabuľky — v kompaktnom detaile je panel úzky. */}
      <ul className="mt-3 divide-y divide-border">
        {(plan.plan ?? []).map((r: any) => (
          <li key={r.index} className="py-2">
            <div className="font-medium [overflow-wrap:anywhere]">{r.name}</div>
            <dl className="mt-1 grid grid-cols-3 gap-2 text-xs">
              <div>
                <dt className="text-muted-foreground">{t("Na faktúre")}</dt>
                <dd className="tabular-nums">
                  {formatujCislo(r.na_fakture, 0, 4)} {r.unit ?? ""}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">{t("Už prijaté")}</dt>
                <dd className="tabular-nums">
                  {r.pokryte_prijemkou > 0 ? formatujCislo(r.pokryte_prijemkou, 0, 4) : "—"}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">{t("Naskladní sa")}</dt>
                <dd className="font-semibold tabular-nums">{formatujCislo(r.naskladnit, 0, 4)}</dd>
              </div>
            </dl>
          </li>
        ))}
      </ul>

      {plan.rozdielneCeny?.length > 0 && (
        <p className="mt-3 max-w-prose rounded-md border border-warning/40 bg-warning/10 p-2 text-foreground">
          {t(
            "Cena na faktúre sa líši od objednávky pri tovare, ktorý už prišiel príjemkou: {riadky}. Sklad ostáva ocenený cenou z objednávky — pohyby sa nedajú meniť, rozdiel treba riešiť precenením.",
            {
              riadky: plan.rozdielneCeny
                .map(
                  (r: any) =>
                    `${r.name} (${formatujJednotkovuCenu(r.cena_objednavky, plan.currency ?? "EUR")} → ${formatujJednotkovuCenu(r.cena, plan.currency ?? "EUR")})`,
                )
                .join(", "),
            },
          )}
        </p>
      )}

      {plan.prekazka ? (
        <p className="mt-3 text-muted-foreground">{t(plan.prekazka)}</p>
      ) : (
        <div className="mt-3 flex flex-wrap items-end gap-3">
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-muted-foreground">
              {t("Sklad")}
            </span>
            <select value={sklad} onChange={(e) => setSklad(e.target.value)} className="input">
              <option value="">{t("— vyberte —")}</option>
              {sklady.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            onClick={spusti}
            disabled={busy || !sklad}
            className="inline-flex items-center gap-1.5 rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary-hover disabled:opacity-50"
          >
            {busy ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <PackageCheck className="h-4 w-4" />
            )}
            {t("Naskladniť tovar")}
          </button>
          {plan.cudzia && (
            <span className="text-xs text-muted-foreground">
              {t("Ceny sa na sklad prepočítajú kurzom faktúry.")}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
