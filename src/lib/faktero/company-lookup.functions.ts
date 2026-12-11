import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const lookupCompanyByIcoFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: { ico: string; krajina?: string | null }) => {
    if (!input || typeof input.ico !== "string") throw new Error("invalid_input");
    const k = String(input.krajina ?? "").trim().toUpperCase();
    return { ico: input.ico, krajina: k === "CZ" || k === "SK" ? (k as "CZ" | "SK") : null };
  })
  .handler(async ({ data, context }) => {
    const { lookupCompanyByIco } = await import("./company-lookup.server");
    return lookupCompanyByIco(data.ico, {
      supabase: context.supabase,
      userId: context.userId,
      krajina: data.krajina,
    });
  });

export const companyLookupConfiguredFn = createServerFn({ method: "GET" }).handler(async () => {
  const { isCompanyLookupConfigured } = await import("./company-lookup.server");
  return { enabled: isCompanyLookupConfigured() };
});

export const searchCompaniesByNameFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: { query: string }) => {
    if (!input || typeof input.query !== "string") throw new Error("invalid_input");
    const q = input.query.trim();
    if (q.length > 100) throw new Error("query_too_long");
    return { query: q };
  })
  .handler(async ({ data }) => {
    const { searchCompaniesByName } = await import("./company-registry.server");
    const res = await searchCompaniesByName(data.query);
    return res;
  });

export const findCustomerByIcoFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: { ico: string; companyId: string }) => {
    if (!input || typeof input.ico !== "string" || typeof input.companyId !== "string") {
      throw new Error("invalid_input");
    }
    return { ico: input.ico.replace(/\s+/g, "").trim(), companyId: input.companyId };
  })
  .handler(async ({ data, context }) => {
    if (!data.ico || !/^\d{6,8}$/.test(data.ico)) return { match: null };
    const padded = data.ico.padStart(8, "0");
    const { data: rows } = await context.supabase
      .from("customers")
      .select("id, name, ico, email")
      .eq("company_id", data.companyId)
      .is("deleted_at", null)
      .or(`ico.eq.${data.ico},ico.eq.${padded}`)
      .limit(1);
    const m = rows?.[0];
    return { match: m ? { id: m.id, name: m.name, ico: m.ico, email: m.email } : null };
  });

/**
 * Nový partner podľa IČO / DIČ / IČ DPH (hľadanie odberateľa na faktúre,
 * Adresár): register + zverejnené účty z FS. Pozri `partner-dohladanie.server`.
 */
export const dohladajPartneraFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    (input: { ico?: string | null; dic?: string | null; ic_dph?: string | null; krajina?: string | null }) => {
      if (!input || typeof input !== "object") throw new Error("invalid_input");
      const str = (v: unknown) => (typeof v === "string" ? v.trim().slice(0, 40) : null);
      const k = String(input.krajina ?? "").trim().toUpperCase();
      return {
        ico: str(input.ico),
        dic: str(input.dic),
        ic_dph: str(input.ic_dph),
        krajina: k === "CZ" || k === "SK" ? (k as "CZ" | "SK") : null,
      };
    },
  )
  .handler(async ({ data, context }) => {
    const { dohladajPartnera } = await import("./partner-dohladanie.server");
    return dohladajPartnera({ supabase: context.supabase, userId: context.userId }, data);
  });
