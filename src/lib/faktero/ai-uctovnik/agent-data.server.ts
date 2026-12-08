/*
  Dáta firmy pre AI účtovníka — LEN ČÍTANIE, klientom prihláseného (RLS).

  Hľadanie dokladov a súčet DPH berie hotové vykonávače hlasového ovládania
  (`hlas.server.ts` — tie isté dotazy, ktoré už prešli auditom oddelenia firiem).
  Každý dotaz je navyše zúžený na `companyId`, ktorý predtým overil
  `overPristupAiUctovnika`.
*/
import type { DatoveNastroje, TypDokladu } from "./agent.server";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Klient = any;

const TABULKY: Record<TypDokladu, string> = {
  vystavena: "invoices",
  prijata: "purchase_invoices",
  blocek: "expense_documents",
  nespracovany: "nespracovane_doklady",
};

/** Stĺpce, ktoré do modelu nepatria (tajomstvá, odkazy na súbory, veľké bloby). */
const VYNECHAJ =
  /token|secret|password|heslo|signature|podpis|base64|_path$|^file_|storage|pdf_url|public_url|hash/i;

/** Riadok bez citlivých a dlhých polí, aby sa zmestil do kontextu. */
export function ocistiRiadok(r: Record<string, unknown>, maxDlzka = 400): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(r ?? {})) {
    if (VYNECHAJ.test(k) || v === null || v === undefined || v === "") continue;
    if (typeof v === "string") out[k] = v.length > maxDlzka ? `${v.slice(0, maxDlzka)}…` : v;
    else if (typeof v === "object") {
      const s = JSON.stringify(v);
      out[k] = s.length > 3000 ? `${s.slice(0, 3000)}…` : v;
    } else out[k] = v;
  }
  return out;
}

export function datoveNastroje(
  sb: Klient,
  companyId: string,
  userId: string,
  dnes: string,
): DatoveNastroje {
  // Lenivo — `hlas.server.ts` ťahá veľa modulov a pri otázke bez dát netreba.
  const hlas = async () => {
    const srv = await import("../hlas.server");
    return srv.vykonavace(sb, companyId, userId, dnes);
  };
  return {
    async firma() {
      const { data, error } = await sb
        .from("companies")
        .select(
          "name, country, ico, dic, ic_dph, vat_payer, vat_scheme, dan_z_prijatej_platby, locked_until, city",
        )
        .eq("id", companyId)
        .maybeSingle();
      if (error) throw new Error(error.message);
      return data;
    },
    async najdiDoklady(f) {
      const v = await hlas();
      const r = await v.hladaj({
        druh: f.druh,
        partner: f.partner,
        cislo: f.cislo,
        suma: f.suma,
        datumOd: f.datum_od,
        datumDo: f.datum_do,
        stav: f.stav,
      });
      return r.slice(0, 20);
    },
    async detailDokladu(typ, id) {
      const tab = TABULKY[typ];
      const { data, error } = await sb
        .from(tab)
        .select("*")
        .eq("company_id", companyId)
        .eq("id", id)
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (!data) return { vysledok: "Doklad sa nenašiel." };
      const out: Record<string, unknown> = { doklad: ocistiRiadok(data) };
      if (typ === "vystavena") {
        const { data: polozky } = await sb
          .from("invoice_items")
          .select("*")
          .eq("invoice_id", id)
          .limit(50);
        out.polozky = (polozky ?? []).map((p: Record<string, unknown>) => ocistiRiadok(p, 200));
      }
      return out;
    },
    async sumarDph(rok, mesiac) {
      const v = await hlas();
      return v.dph(rok, mesiac);
    },
  };
}
